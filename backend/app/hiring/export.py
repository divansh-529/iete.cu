"""Everything about one hiring form as an Excel file, for the Chairperson (the Chairperson's request,
2026-12-28): every applicant with their answers, the top 2 their coordinator set, their status and
both interview rounds; every interviewer's rating and remarks; and every review. It only reads."""
import io
import re
from datetime import datetime

from openpyxl import Workbook
from openpyxl.styles import Alignment, Font
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.audit import service as audit
from app.core.errors import forbidden
from app.hiring import interviews
from app.hiring.models import Application, ApplicationNote, HiringDrive, InterviewRound, RoundRating
from app.org.roster import BOX, HEADER_FILL, TITLE_FILL, can_delete_applicants
from app.org.service import people_by_id
from app.users.models import User

RESULTS = {"scheduled": "Scheduled", "passed": "Passed", "failed": "Not through"}


def can_export(db: Session, user: User) -> bool:
    """The Chairperson only, like deleting applications."""
    return can_delete_applicants(db, user)


def _when(at: datetime | None) -> str:
    return at.astimezone(interviews.IST).strftime("%d %b %Y, %I:%M %p") if at else ""


def _text(value) -> str:
    if value is None:
        return ""
    if isinstance(value, list):
        return ", ".join(str(v) for v in value if v not in (None, ""))
    return str(value)


def _sheet(book: Workbook, name: str, title: str, headings: list[tuple[str, int]], rows: list[list]) -> None:
    sheet = book.create_sheet(name)
    sheet.merge_cells(start_row=1, start_column=1, end_row=1, end_column=max(len(headings), 1))
    cell = sheet.cell(row=1, column=1, value=title)
    cell.font, cell.fill = Font(bold=True, size=14), TITLE_FILL
    cell.alignment = Alignment(horizontal="center", vertical="center")
    sheet.row_dimensions[1].height = 30
    for col, (heading, width) in enumerate(headings, start=1):
        sheet.cell(row=1, column=col).border = BOX
        cell = sheet.cell(row=2, column=col, value=heading)
        cell.font, cell.fill, cell.border = Font(bold=True, color="FFFFFF"), HEADER_FILL, BOX
        cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
        sheet.column_dimensions[cell.column_letter].width = width
    for r, values in enumerate(rows, start=3):
        for col, value in enumerate(values, start=1):
            cell = sheet.cell(row=r, column=col, value=value if isinstance(value, (int, float)) else _text(value))
            if not isinstance(value, (int, float)):
                cell.data_type = "s"        # always text, so an answer starting with = can't run as a formula
            cell.border = BOX
            cell.alignment = Alignment(vertical="top", wrap_text=True)
    sheet.freeze_panes = "C3"


def export(db: Session, actor: User, drive_id: int) -> tuple[bytes, str]:
    if not can_export(db, actor):
        raise forbidden("Only the Chairperson downloads hiring data.")
    from app.hiring.service import _get_drive
    drive: HiringDrive = _get_drive(db, drive_id)
    apps = list(db.scalars(select(Application).where(Application.drive_id == drive.id, Application.deleted_at.is_(None))
                           .order_by(Application.id)))
    ids = [a.id for a in apps]
    rounds = list(db.scalars(select(InterviewRound).where(InterviewRound.application_id.in_(ids or [0]),
                                                          InterviewRound.status != "cancelled").order_by(InterviewRound.id)))
    ratings = list(db.scalars(select(RoundRating).where(RoundRating.round_id.in_([r.id for r in rounds] or [0]))
                              .order_by(RoundRating.round_id, RoundRating.id)))
    reviews = list(db.scalars(select(ApplicationNote).where(ApplicationNote.application_id.in_(ids or [0]),
                                                            ApplicationNote.kind == "review").order_by(ApplicationNote.at)))
    deciders = {r.id: interviews.decider_of(db, r) for r in rounds}
    who = {a.coordinator_id for a in apps} | {p for r in rounds for p in r.panel} | set(deciders.values())
    who |= {x.user_id for x in ratings} | {n.by for n in reviews}
    people, role_of = people_by_id(db, who), interviews.roles(db, who)

    def name(uid: int | None) -> str:
        return people[uid]["full_name"] if uid in people else ""

    by_app: dict[int, dict[int, InterviewRound]] = {}
    for r in rounds:
        by_app.setdefault(r.application_id, {})[r.round] = r
    given: dict[int, list[RoundRating]] = {}
    for x in ratings:
        given.setdefault(x.round_id, []).append(x)
    reviewed: dict[int, list[ApplicationNote]] = {}
    for n in reviews:
        reviewed.setdefault(n.application_id, []).append(n)

    # The form's questions as they are now, then any asked earlier that were since taken off the form.
    questions: dict[str, str] = {q["id"]: q["label"] for q in drive.questions}
    for a in apps:
        for answer in a.answers:
            questions.setdefault(answer["id"], answer["label"])

    def round_cells(r: InterviewRound | None) -> list:
        if r is None:
            return ["", "", "", "", "", "", ""]
        xs = given.get(r.id, [])
        average = round(sum(x.rating for x in xs) / len(xs), 1) if xs else ""
        return [_when(r.starts_at), r.place, ", ".join(name(p) for p in r.panel), name(deciders[r.id]),
                RESULTS.get(r.status, r.status), average, r.result_note or ""]

    headings = [("S.No", 6), ("Name", 24), ("UID", 14), ("Email", 30), ("Mobile", 15), ("Course", 16), ("Year", 8),
                ("Block", 8), ("Applied for", 30), ("Top 2 (set by coordinator)", 30), ("Applied on", 20)]
    headings += [(label, 34) for label in questions.values()]
    headings += [("Status", 12), ("Coordinator", 20), ("Reviews", 9), ("Review rating", 9)]
    for n in (1, 2):
        headings += [(f"Round {n} time", 20), (f"Round {n} place", 16), (f"Round {n} interviewers", 30),
                     (f"Round {n} in charge", 20), (f"Round {n} result", 12), (f"Round {n} average /10", 10),
                     (f"Round {n} note", 30)]
    rows = []
    for number, a in enumerate(apps, start=1):
        answers = {x["id"]: x.get("value") for x in a.answers}
        notes = reviewed.get(a.id, [])
        scored = [n.rating for n in notes if n.rating is not None]
        row = [number, a.full_name, a.uid, a.email, a.phone, a.course, a.year, a.block, a.positions,
               " · ".join(f"{i}. {p}" for i, p in enumerate(a.preferences, start=1)), _when(a.created_at)]
        row += [answers.get(qid) for qid in questions]
        row += [a.status.capitalize(), name(a.coordinator_id), len(notes), round(sum(scored) / len(scored), 1) if scored else ""]
        mine = by_app.get(a.id, {})
        row += round_cells(mine.get(1)) + round_cells(mine.get(2))
        rows.append(row)

    names = {a.id: a for a in apps}
    rating_rows = [[names[r.application_id].full_name, names[r.application_id].uid, r.round, name(x.user_id),
                    role_of.get(x.user_id, ""), x.rating, x.remarks, "Yes" if x.user_id == deciders[r.id] else "", _when(x.updated_at)]
                   for r in rounds for x in given.get(r.id, [])]
    review_rows = [[names[n.application_id].full_name, names[n.application_id].uid, name(n.by), n.rating if n.rating is not None else "",
                    n.note or "", _when(n.at)] for n in reviews]

    book = Workbook()
    book.remove(book.active)
    _sheet(book, "Applicants", f"{drive.title} · Applicants", headings, rows)
    _sheet(book, "Interview ratings", f"{drive.title} · Interview ratings",
           [("Name", 24), ("UID", 14), ("Round", 8), ("Interviewer", 22), ("Their position", 22), ("Rating /10", 10),
            ("Remarks", 50), ("In charge", 10), ("Given", 20)], rating_rows)
    _sheet(book, "Reviews", f"{drive.title} · Reviews",
           [("Name", 24), ("UID", 14), ("By", 22), ("Rating", 8), ("Review", 60), ("At", 20)], review_rows)
    out = io.BytesIO()
    book.save(out)
    audit.record(db, actor.id, "hiring.export", "hiring_drive", drive.id,
                 after={"title": drive.title, "applicants": len(apps)})
    db.commit()
    label = re.sub(r'[\\/:*?"<>|]+', " ", drive.title).strip() or "Hiring"
    return out.getvalue(), f"{label} Hiring.xlsx"
