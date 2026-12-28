"""Hiring for the core team (the Chairperson's request, 2026-12-14).

1. The Chairperson or Vice Chairperson designs a form: a title, an introduction, the positions open
   and their own questions. Every form also asks for name, UID, email, mobile, course, year and
   academic block.
2. Opening it gives a public link (/apply/<slug>). Students fill it in without an account; each
   submission becomes an applicant card.
3. Anyone holding a position on the team opens the cards, reads the answers, writes reviews with a
   rating, and shortlists or turns down. Once interviews are planned, the person in charge of each
   round passes or fails the applicant (interviews.py); past that, only the Chairperson and Vice
   Chairperson change the status.
4. A selected applicant is hired into a department (and position), which creates a member proposal:
   the account goes through Recruitment approval as usual.
"""
import re
import secrets
from datetime import timedelta

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.audit import service as audit
from app.core.errors import AppError, forbidden, not_found
from app.core.time import utcnow
from app.hiring import interviews
from app.hiring.models import APPLICATION_STATUSES, Application, ApplicationNote, HiringDrive, HiringManager
from app.hiring.schemas import ApplyIn, DriveIn, HireIn, InterviewIn, ReviewIn, StatusIn
from app.members import service as members
from app.members.schemas import ProposeMemberIn
from app.notifications.service import notify
from app.org.roster import can_delete_applicants, can_manage_hiring, holds_position
from app.org.service import people_by_id
from app.permissions.engine import has_any
from app.users.models import User

UID_RE = re.compile(r"^[A-Z0-9]{5,20}$")
URL_RE = re.compile(r"^(https?://)?[\w-]+(\.[\w-]+)+\S*$", re.I)
APPLY_LIMIT_PER_HOUR = 10       # from one network address


def _clean(text: str | None) -> str | None:
    return (text or "").strip() or None


# ---------------------------------------------------------------- access

def access(db: Session, user: User) -> dict:
    return {"can_manage": can_manage_hiring(db, user), "can_review": _reviewer(db, user),
            "can_assign": interviews.can_assign(db, user), "can_delete": can_delete_applicants(db, user),
            "can_export": can_delete_applicants(db, user), "can_grant": can_delete_applicants(db, user),
            "is_coordinator": interviews.is_coordinator(db, user)}


# ---------------------------------------------------------------- hiring access the Chairperson gives

def _ensure_chair(db: Session, user: User) -> None:
    if not can_delete_applicants(db, user):
        raise forbidden("Only the Chairperson gives hiring access.")


def hiring_access(db: Session, user: User) -> dict:
    _ensure_chair(db, user)
    rows = list(db.scalars(select(HiringManager).order_by(HiringManager.granted_at)))
    holders = [uid for uid, _ in interviews._holders(db, ("Chairperson", "Vice Chairperson"))]
    ids = {r.user_id for r in rows} | {r.granted_by for r in rows} | set(holders)
    people, role_of = people_by_id(db, ids), interviews.roles(db, ids)

    def person(uid: int) -> dict:
        return {**people[uid], "role": role_of.get(uid) or None}
    return {"managers": [{"person": person(r.user_id), "granted_by": people.get(r.granted_by), "granted_at": r.granted_at}
                         for r in rows if r.user_id in people],
            "by_position": [person(uid) for uid in dict.fromkeys(holders) if uid in people]}


def grant_hiring_access(db: Session, actor: User, user_id: int) -> None:
    """The same hiring access as the Vice Chairperson: forms, every applicant, sitting in and selecting,
    every rating, and changing a status. Deleting, downloading and giving access stay with the Chairperson."""
    _ensure_chair(db, actor)
    person = interviews._team_member(db, user_id, "person to give hiring access")
    if can_manage_hiring(db, person):
        raise AppError(409, "ALREADY_HAS_ACCESS", f"{person.full_name} already has this access.")
    db.add(HiringManager(user_id=person.id, granted_by=actor.id))
    audit.record(db, actor.id, "hiring.access_grant", "user", person.id, after={"hiring_access": True})
    notify(db, [person.id], "hiring.access", {"granted": True, "by": actor.full_name}, actor.id)
    db.commit()


def revoke_hiring_access(db: Session, actor: User, user_id: int) -> None:
    _ensure_chair(db, actor)
    row = db.get(HiringManager, user_id)
    if row is None:
        raise not_found("Hiring access")
    db.delete(row)
    audit.record(db, actor.id, "hiring.access_revoke", "user", user_id, before={"hiring_access": True})
    notify(db, [user_id], "hiring.access", {"granted": False, "by": actor.full_name}, actor.id)
    db.commit()


def _reviewer(db: Session, user: User) -> bool:
    return user.user_type == "team" and (holds_position(db, user) or can_manage_hiring(db, user))


def can_review(db: Session, user: User) -> bool:
    """Shows Hiring in the menu: position holders, and interview coordinators for their applicants."""
    return _reviewer(db, user) or (user.user_type == "team" and interviews.is_coordinator(db, user))


def _ensure_reviewer(db: Session, user: User) -> None:
    if not _reviewer(db, user):
        raise forbidden("Hiring is for people who hold a position on the team.")


def _ensure_manager(db: Session, user: User) -> None:
    if not can_manage_hiring(db, user):
        raise forbidden("Only the Chairperson and Vice Chairperson design hiring forms.")


# ---------------------------------------------------------------- forms

def _slug(title: str) -> str:
    base = re.sub(r"[^a-z0-9]+", "-", title.lower()).strip("-")[:40].strip("-") or "hiring"
    return f"{base}-{secrets.token_hex(2)}"


def _form(body: DriveIn) -> dict:
    positions = list(dict.fromkeys(p.strip() for p in body.positions if p.strip()))
    if any(len(p) > 80 for p in positions):
        raise AppError(422, "VALIDATION_ERROR", "Each position's name can be at most 80 characters.")
    questions, seen = [], set()
    for q in body.questions:
        if q.id in seen:
            raise AppError(422, "VALIDATION_ERROR", "Two questions have the same id.")
        seen.add(q.id)
        options = list(dict.fromkeys(o.strip() for o in q.options if o.strip())) if q.kind in ("choice", "multi") else []
        if q.kind in ("choice", "multi") and len(options) < 2:
            raise AppError(422, "OPTIONS_REQUIRED", f"“{q.label.strip()}” needs at least two options to choose from.")
        if any(len(o) > 120 for o in options):
            raise AppError(422, "VALIDATION_ERROR", "Each option can be at most 120 characters.")
        questions.append({"id": q.id, "label": q.label.strip(), "kind": q.kind, "required": q.required,
                          "help": _clean(q.help), "options": options})
    return {"title": body.title.strip(), "intro": _clean(body.intro), "positions": positions, "questions": questions,
            "closes_at": body.closes_at}


def _get_drive(db: Session, drive_id: int) -> HiringDrive:
    drive = db.get(HiringDrive, drive_id)
    if drive is None or drive.deleted_at is not None:
        raise not_found("Hiring form")
    return drive


def create_drive(db: Session, actor: User, body: DriveIn) -> HiringDrive:
    _ensure_manager(db, actor)
    form = _form(body)
    drive = HiringDrive(**form, slug=_slug(form["title"]), created_by=actor.id)
    db.add(drive)
    db.flush()
    audit.record(db, actor.id, "hiring.create", "hiring_drive", drive.id, after={"title": drive.title})
    db.commit()
    return drive


def update_drive(db: Session, actor: User, drive_id: int, body: DriveIn) -> HiringDrive:
    _ensure_manager(db, actor)
    drive = _get_drive(db, drive_id)
    form = _form(body)
    before = {k: getattr(drive, k) for k in ("title", "positions")}
    for key, value in form.items():
        setattr(drive, key, value)
    drive.updated_at = utcnow()
    audit.record(db, actor.id, "hiring.update", "hiring_drive", drive.id, before=before,
                 after={"title": drive.title, "positions": drive.positions, "questions": len(drive.questions)})
    db.commit()
    return drive


def set_status(db: Session, actor: User, drive_id: int, status: str) -> HiringDrive:
    _ensure_manager(db, actor)
    drive = _get_drive(db, drive_id)
    if status == "open" and drive.closes_at and drive.closes_at <= utcnow():
        raise AppError(422, "CLOSING_DATE_PASSED", "The closing date has passed. Change it or clear it first.")
    before = drive.status
    drive.status, drive.updated_at = status, utcnow()
    audit.record(db, actor.id, "hiring.status", "hiring_drive", drive.id, before={"status": before}, after={"status": status})
    db.commit()
    return drive


def delete_drive(db: Session, actor: User, drive_id: int) -> None:
    _ensure_manager(db, actor)
    drive = _get_drive(db, drive_id)
    drive.deleted_at = utcnow()
    audit.record(db, actor.id, "hiring.delete", "hiring_drive", drive.id, before={"title": drive.title})
    db.commit()


def _counts(db: Session, ids: list[int]) -> dict[int, dict[str, int]]:
    out = {i: {s: 0 for s in APPLICATION_STATUSES} | {"total": 0} for i in ids}
    if ids:
        for drive_id, status, n in db.execute(select(Application.drive_id, Application.status, func.count())
                                               .where(Application.drive_id.in_(ids), Application.deleted_at.is_(None))
                                               .group_by(Application.drive_id, Application.status)):
            out[drive_id][status] = n
            out[drive_id]["total"] += n
    return out


def drive_views(db: Session, drives: list[HiringDrive]) -> list[dict]:
    counts = _counts(db, [d.id for d in drives])
    people = people_by_id(db, {d.created_by for d in drives})
    return [{"id": d.id, "title": d.title, "slug": d.slug, "intro": d.intro, "positions": d.positions,
             "questions": d.questions, "status": d.status, "closes_at": d.closes_at, "created_by": people[d.created_by],
             "created_at": d.created_at, "counts": counts[d.id]} for d in drives]


def list_drives(db: Session, user: User) -> list[dict]:
    _ensure_reviewer(db, user)
    drives = db.scalars(select(HiringDrive).where(HiringDrive.deleted_at.is_(None)).order_by(HiringDrive.id.desc()))
    return drive_views(db, list(drives))


def get_drive(db: Session, user: User, drive_id: int) -> dict:
    _ensure_reviewer(db, user)
    return drive_views(db, [_get_drive(db, drive_id)])[0]


# ---------------------------------------------------------------- applicants

def _get_application(db: Session, user: User, application_id: int) -> Application:
    a = db.get(Application, application_id)
    if a is None or a.deleted_at is not None:
        raise not_found("Applicant")
    # A coordinator opens the applicants they look after, and an interviewer those they interview.
    if a.coordinator_id != user.id and not interviews.on_panel(db, user, a):
        _ensure_reviewer(db, user)
    _get_drive(db, a.drive_id)            # a deleted form hides its applicants
    return a


def _ratings(db: Session, ids: list[int]) -> dict[int, tuple[int, float | None]]:
    if not ids:
        return {}
    rows = db.execute(select(ApplicationNote.application_id, func.count(), func.avg(ApplicationNote.rating))
                      .where(ApplicationNote.application_id.in_(ids), ApplicationNote.kind == "review")
                      .group_by(ApplicationNote.application_id)).all()
    return {a: (n, round(float(avg), 1) if avg is not None else None) for a, n, avg in rows}


def _summary(a: Application, rating: tuple[int, float | None] | None, people: dict, rounds: dict) -> dict:
    n, avg = rating or (0, None)
    return {"id": a.id, "full_name": a.full_name, "uid": a.uid, "email": a.email, "phone": a.phone, "course": a.course,
            "year": a.year, "block": a.block, "positions": a.positions, "preferences": a.preferences, "status": a.status, "interview_at": a.interview_at,
            "created_at": a.created_at, "reviews": n, "rating": avg, "coordinator": people.get(a.coordinator_id),
            "rounds": rounds.get(a.id, [])}


def summaries(db: Session, rows: list[Application]) -> list[dict]:
    ids = [a.id for a in rows]
    ratings, rounds = _ratings(db, ids), interviews.round_briefs(db, ids)
    people = people_by_id(db, {a.coordinator_id for a in rows})
    return [_summary(a, ratings.get(a.id), people, rounds) for a in rows]


def list_applications(db: Session, user: User, drive_id: int, status: str | None, position: str | None,
                      q: str | None, coordinator: str | None = None) -> list[dict]:
    _ensure_reviewer(db, user)
    drive = _get_drive(db, drive_id)
    stmt = select(Application).where(Application.drive_id == drive.id, Application.deleted_at.is_(None))
    if status:
        stmt = stmt.where(Application.status == status)
    if position:
        stmt = stmt.where(Application.positions.contains([position]))
    if q and q.strip():
        like = f"%{q.strip()}%"
        stmt = stmt.where(or_(Application.full_name.ilike(like), Application.uid.ilike(like), Application.email.ilike(like),
                              Application.phone.ilike(like), Application.block.ilike(like)))
    if coordinator == "none":
        stmt = stmt.where(Application.coordinator_id.is_(None))
    elif coordinator and coordinator.isdigit():
        stmt = stmt.where(Application.coordinator_id == int(coordinator))
    rows = list(db.scalars(stmt.order_by(Application.id.desc()).limit(1000)))
    return summaries(db, rows)


def my_applicants(db: Session, user: User) -> list[dict]:
    rows = interviews.my_applicants(db, user)
    titles = dict(db.execute(select(HiringDrive.id, HiringDrive.title).where(HiringDrive.id.in_({a.drive_id for a in rows} or {0}))).all())
    return [{**s, "drive_id": a.drive_id, "drive_title": titles[a.drive_id]} for a, s in zip(rows, summaries(db, rows))]


def application_detail(db: Session, user: User, application_id: int) -> dict:
    a = _get_application(db, user, application_id)
    drive = db.get(HiringDrive, a.drive_id)
    notes = list(db.scalars(select(ApplicationNote).where(ApplicationNote.application_id == a.id)
                            .order_by(ApplicationNote.at, ApplicationNote.id)))
    people = people_by_id(db, {n.by for n in notes} | {a.interviewer_id})
    return {**summaries(db, [a])[0], **interviews.detail_extras(db, user, a), "drive_id": drive.id, "drive_title": drive.title,
            "answers": a.answers, "interview_place": a.interview_place, "interviewer": people.get(a.interviewer_id),
            "proposal_id": a.proposal_id,
            "notes": [{"id": n.id, "kind": n.kind, "rating": n.rating, "status": n.status, "note": n.note, "by": people[n.by],
                       "at": n.at} for n in notes],
            "can_change_status": _may_change_status(db, user, a), "can_select": can_manage_hiring(db, user),
            "can_hire": a.status == "selected" and has_any(db, user, "org.assign")}


def _may_change_status(db: Session, user: User, a: Application) -> bool:
    """Once there are interview rounds, they decide; only the Chairperson and Vice Chairperson step in."""
    return can_manage_hiring(db, user) or (_reviewer(db, user) and not interviews.has_rounds(db, a))


def _ensure_may_change_status(db: Session, user: User, a: Application) -> None:
    if not _may_change_status(db, user, a):
        raise forbidden("The interviews decide now. Only the Chairperson and Vice Chairperson change the status outside them.")


def _open_for_changes(a: Application) -> None:
    if a.status == "hired":
        raise AppError(409, "INVALID_STATE", f"{a.full_name} has already been hired.")


def review(db: Session, actor: User, application_id: int, body: ReviewIn) -> None:
    a = _get_application(db, actor, application_id)
    db.add(ApplicationNote(application_id=a.id, kind="review", rating=body.rating, note=body.note.strip(), by=actor.id))
    audit.record(db, actor.id, "hiring.review", "hiring_application", a.id, after={"rating": body.rating})
    db.commit()


def delete_applications(db: Session, actor: User, ids: list[int]) -> None:
    """All of them or none. Interviews still to come are cancelled, and the student can apply again."""
    if not can_delete_applicants(db, actor):
        raise forbidden("Only the Chairperson deletes applications.")
    items = [_get_application(db, actor, i) for i in sorted(set(ids))]
    for a in items:
        a.deleted_at = a.updated_at = utcnow()
        audit.record(db, actor.id, "hiring.application_delete", "hiring_application", a.id,
                     before={"name": a.full_name, "uid": a.uid, "status": a.status, "drive_id": a.drive_id})
    interviews.cancel_for_deleted(db, actor, items)
    db.commit()


def change_status(db: Session, actor: User, application_id: int, body: StatusIn) -> None:
    _ensure_reviewer(db, actor)            # not for coordinators who hold no position
    a = _get_application(db, actor, application_id)
    _open_for_changes(a)
    _ensure_may_change_status(db, actor, a)
    if body.status == "selected" and not can_manage_hiring(db, actor):
        raise forbidden("Only the Chairperson and Vice Chairperson select someone without the interviews.")
    if body.status == a.status:
        return
    before = a.status
    a.status, a.updated_at = body.status, utcnow()
    db.add(ApplicationNote(application_id=a.id, kind="status", status=body.status, note=_clean(body.note), by=actor.id))
    audit.record(db, actor.id, "hiring.status", "hiring_application", a.id, before={"status": before},
                 after={"status": body.status, "note": _clean(body.note)})
    db.commit()


def schedule_interview(db: Session, actor: User, application_id: int, body: InterviewIn) -> None:
    _ensure_reviewer(db, actor)            # not for coordinators who hold no position
    a = _get_application(db, actor, application_id)
    _open_for_changes(a)
    _ensure_may_change_status(db, actor, a)
    interviewer = None
    if body.interviewer_id is not None:
        interviewer = db.get(User, body.interviewer_id)
        if interviewer is None or interviewer.user_type != "team" or interviewer.status not in ("active", "invited"):
            raise AppError(422, "INVALID_PERSON", "Choose someone on the team to take the interview.")
    a.interview_at, a.interview_place = body.at, body.place.strip()
    a.interviewer_id = interviewer.id if interviewer else None
    a.status, a.updated_at = "interview", utcnow()
    when = body.at.isoformat()
    db.add(ApplicationNote(application_id=a.id, kind="interview", status="interview", by=actor.id,
                           note=" · ".join(filter(None, [a.interview_place, interviewer.full_name if interviewer else None,
                                                         _clean(body.note)]))))
    audit.record(db, actor.id, "hiring.interview", "hiring_application", a.id,
                 after={"at": when, "place": a.interview_place, "interviewer": a.interviewer_id})
    if interviewer:
        notify(db, [interviewer.id], "hiring.interview",
               {"application_id": a.id, "name": a.full_name, "at": when, "place": a.interview_place, "by": actor.full_name},
               actor.id)
    db.commit()


def hire(db: Session, actor: User, application_id: int, body: HireIn) -> None:
    """Propose the applicant as a member: Recruitment approval then creates their account."""
    _ensure_reviewer(db, actor)            # not for coordinators who hold no position
    a = _get_application(db, actor, application_id)
    _open_for_changes(a)
    if a.status != "selected":
        raise AppError(409, "INVALID_STATE", "Select the applicant before hiring them.")
    drive = db.get(HiringDrive, a.drive_id)
    note = _clean(body.note) or f"Hired through {drive.title}"
    proposal = members.propose(db, actor, body.department_id,
                               ProposeMemberIn(email=a.email, full_name=a.full_name, position_id=body.position_id, note=note))
    a.status, a.proposal_id, a.updated_at = "hired", proposal.id, utcnow()
    db.add(ApplicationNote(application_id=a.id, kind="hired", status="hired", note=note, by=actor.id))
    audit.record(db, actor.id, "hiring.hire", "hiring_application", a.id,
                 after={"proposal_id": proposal.id, "department_id": body.department_id, "position_id": body.position_id})
    db.commit()


# ---------------------------------------------------------------- public

def _accepting(drive: HiringDrive) -> bool:
    return drive.status == "open" and (drive.closes_at is None or drive.closes_at > utcnow())


def open_drives(db: Session) -> list[dict]:
    drives = db.scalars(select(HiringDrive).where(HiringDrive.deleted_at.is_(None), HiringDrive.status == "open")
                        .order_by(HiringDrive.id.desc()))
    return [{"slug": d.slug, "title": d.title, "positions": d.positions, "closes_at": d.closes_at}
            for d in drives if _accepting(d)]


def _public(db: Session, slug: str) -> HiringDrive:
    drive = db.scalar(select(HiringDrive).where(HiringDrive.slug == slug, HiringDrive.deleted_at.is_(None),
                                                HiringDrive.status != "draft"))
    if drive is None:
        raise not_found("Form")
    return drive


def public_drive(db: Session, slug: str) -> dict:
    d = _public(db, slug)
    return {"slug": d.slug, "title": d.title, "intro": d.intro, "positions": d.positions, "questions": d.questions,
            "open": _accepting(d), "closes_at": d.closes_at}


def _phone(raw: str) -> str:
    digits = re.sub(r"\D", "", raw)
    if len(digits) == 12 and digits.startswith("91"):
        digits = digits[2:]
    if not re.fullmatch(r"[6-9]\d{9}", digits):
        raise AppError(422, "INVALID_PHONE", "Enter a 10-digit Indian mobile number.")
    return digits


def _answers(drive: HiringDrive, given: dict) -> list[dict]:
    out = []
    for q in drive.questions:
        value = given.get(q["id"])
        if q["kind"] == "multi":
            values = [v.strip() for v in (value if isinstance(value, list) else []) if isinstance(v, str) and v.strip()]
            if any(v not in q["options"] for v in values):
                raise AppError(422, "VALIDATION_ERROR", f"Choose from the options for “{q['label']}”.")
            value = list(dict.fromkeys(values)) or None
        else:
            value = value.strip() if isinstance(value, str) else None
            value = value or None
            limit = 3000 if q["kind"] == "long" else 300
            if value and len(value) > limit:
                raise AppError(422, "VALIDATION_ERROR", f"The answer to “{q['label']}” is too long ({limit} characters at most).")
            if value and q["kind"] == "choice" and value not in q["options"]:
                raise AppError(422, "VALIDATION_ERROR", f"Choose one of the options for “{q['label']}”.")
            if value and q["kind"] == "link" and not URL_RE.match(value):
                raise AppError(422, "VALIDATION_ERROR", f"“{q['label']}” needs a link, such as https://…")
        if q["required"] and not value:
            raise AppError(422, "ANSWER_REQUIRED", f"Please answer “{q['label']}”.")
        out.append({"id": q["id"], "label": q["label"], "value": value})
    return out


def apply(db: Session, slug: str, body: ApplyIn, ip: str | None) -> str:
    drive = _public(db, slug)
    if not _accepting(drive):
        raise AppError(409, "CLOSED", "This form is no longer taking applications.")
    if body.website:                                   # a bot filled the hidden field: say thanks, keep nothing
        return "ISF" + secrets.token_hex(3).upper()
    if ip and db.scalar(select(func.count()).select_from(Application).where(
            Application.ip == ip, Application.created_at > utcnow() - timedelta(hours=1))) >= APPLY_LIMIT_PER_HOUR:
        raise AppError(429, "TOO_MANY", "Too many applications from this network. Please try again in an hour.")
    uid = re.sub(r"\s", "", body.uid).upper()
    if not UID_RE.match(uid):
        raise AppError(422, "INVALID_UID", "Enter your university UID, such as 23BCS10234.")
    email = body.email.strip().lower()
    positions = list(dict.fromkeys(p.strip() for p in body.positions if p.strip()))
    if drive.positions:
        if not positions:
            raise AppError(422, "POSITION_REQUIRED", "Choose at least one position to apply for.")
        if any(p not in drive.positions for p in positions):
            raise AppError(422, "VALIDATION_ERROR", "Choose positions from the list.")
    else:
        positions = []
    answers = _answers(drive, body.answers)
    phone = _phone(body.phone)
    taken = db.scalar(select(Application.id).where(Application.drive_id == drive.id, Application.deleted_at.is_(None), or_(
        func.lower(Application.email) == email, func.upper(Application.uid) == uid)))
    if taken:
        raise AppError(409, "ALREADY_APPLIED", "You have already applied with this email or UID. We'll be in touch.")
    a = Application(drive_id=drive.id, full_name=" ".join(body.full_name.split()), uid=uid, email=email, phone=phone,
                    course=body.course.strip(), year=body.year.strip(),
                    block=" ".join(body.block.split()).upper(), positions=positions, answers=answers, ip=ip)
    db.add(a)
    db.flush()
    audit.record(db, None, "hiring.apply", "hiring_application", a.id, after={"drive_id": drive.id, "positions": positions})
    db.commit()
    return f"ISF{a.id:05d}"
