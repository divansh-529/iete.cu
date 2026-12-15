"""Interviews for hiring (the Chairperson's request, 2026-12-14).

- Each applicant gets an interview coordinator: a team member who talks to the applicant and looks
  after their timings. The Chairperson, Vice Chairperson, Secretary and Joint Secretary assign them.
- Round 1 is with the Lead of the team the applicant applied for, the Secretary and the Joint
  Secretary. Those who pass go to round 2, with the Chairperson and Vice Chairperson.
- Every interviewer gives a rating out of 10 and remarks. One of them is in charge of the round and
  passes or fails the applicant: the Secretary in round 1 (the Joint Secretary without them), the
  Chairperson in round 2, or whoever the Chairperson, Vice Chairperson or coordinator puts in charge.
  The person in charge, the Chairperson, Vice Chairperson and Secretary see every rating; the other
  interviewers see only their own (the Chairperson's request, 2026-12-15).
- Interviewers mark when they are free; the coordinator marks when the applicant is free. The
  planner shows where everyone overlaps, and the coordinator schedules the round there.
- Every scheduled round is on one schedule that all interviewers and coordinators can see.
"""
import re
from datetime import datetime, timedelta, timezone

from sqlalchemy import or_, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.audit import service as audit
from app.core.errors import AppError, forbidden, not_found
from app.core.time import utcnow
from app.hiring.models import Application, ApplicationNote, FreeSlot, HiringDrive, InterviewRound, RoundRating
from app.hiring.schemas import AssignCoordinatorIn, FreeTimeIn, RoundIn, RoundRatingIn, RoundResultIn
from app.notifications.service import notify
from app.org.models import Department, Position, PositionAssignment
from app.org.roster import can_manage_hiring, holds_position, sees_all
from app.org.service import people_by_id
from app.users.models import User

IST = timezone(timedelta(hours=5, minutes=30))
LIVE_USER = ("active", "invited")
ROUND_PANELS = {1: ("Secretary", "Joint Secretary"), 2: ("Chairperson", "Vice Chairperson")}
RATING_VIEWERS = ("Chairperson", "Vice Chairperson", "Secretary")
GENERIC_WORDS = {"team", "lead", "head", "member", "members", "core", "forum", "department", "manager", "and", "the"}
MAX_WINDOW = timedelta(days=31)


def _when(at: datetime) -> str:
    return at.astimezone(IST).strftime("%a %d %b, %I:%M %p").replace(" 0", " ")


# ---------------------------------------------------------------- who does what

def is_coordinator(db: Session, user: User) -> bool:
    return db.scalar(select(Application.id).join(HiringDrive, HiringDrive.id == Application.drive_id)
                     .where(Application.coordinator_id == user.id, HiringDrive.deleted_at.is_(None)).limit(1)) is not None


def can_assign(db: Session, user: User) -> bool:
    """The Chairperson, Vice Chairperson, Secretary and Joint Secretary assign coordinators."""
    return user.user_type == "team" and (can_manage_hiring(db, user) or sees_all(db, user))


def can_schedule(db: Session, user: User, a: Application) -> bool:
    return a.coordinator_id == user.id or can_assign(db, user)


def on_panel(db: Session, user: User, a: Application) -> bool:
    return user.user_type == "team" and db.scalar(select(InterviewRound.id).where(
        InterviewRound.application_id == a.id, InterviewRound.status != "cancelled",
        InterviewRound.panel.contains([user.id])).limit(1)) is not None


def has_rounds(db: Session, a: Application) -> bool:
    return db.scalar(select(InterviewRound.id).where(InterviewRound.application_id == a.id,
                                                     InterviewRound.status != "cancelled").limit(1)) is not None


def sees_ratings(db: Session, user: User) -> bool:
    """Every rating of every round. The person in charge of a round also sees that round's."""
    return user.user_type == "team" and (user.is_super_admin or user.id in {uid for uid, _ in _holders(db, RATING_VIEWERS)})


def can_set_decider(db: Session, user: User, a: Application) -> bool:
    return user.user_type == "team" and (a.coordinator_id == user.id or can_manage_hiring(db, user))


def _interviewer(db: Session, user: User) -> bool:
    return user.user_type == "team" and (holds_position(db, user) or is_coordinator(db, user))


def ensure_sees_schedule(db: Session, user: User) -> None:
    if not _interviewer(db, user):
        raise forbidden("The interview schedule is for interviewers and coordinators.")


def _team_member(db: Session, user_id: int, what: str) -> User:
    person = db.get(User, user_id)
    if person is None or person.user_type != "team" or person.status not in LIVE_USER:
        raise AppError(422, "INVALID_PERSON", f"Choose someone on the team as the {what}.")
    return person


def _application(db: Session, application_id: int) -> Application:
    a = db.get(Application, application_id)
    if a is None:
        raise not_found("Applicant")
    drive = db.get(HiringDrive, a.drive_id)
    if drive is None or drive.deleted_at is not None:
        raise not_found("Applicant")
    return a


# ---------------------------------------------------------------- who sits on each round

def _holders(db: Session, titles) -> list[tuple[int, str]]:
    rows = db.execute(select(PositionAssignment.user_id, Position.title)
                      .join(Position, Position.id == PositionAssignment.position_id)
                      .join(User, User.id == PositionAssignment.user_id)
                      .where(Position.title.in_(titles), Position.status == "active", PositionAssignment.valid_to.is_(None),
                             User.status.in_(LIVE_USER))
                      .order_by(Position.rank_order, Position.title)).all()
    order = {t: i for i, t in enumerate(titles)}
    return sorted(rows, key=lambda r: order.get(r[1], 99))


def roles(db: Session, ids) -> dict[int, str]:
    """The positions each person holds, such as "Secretary" or "Design Lead"."""
    wanted = {i for i in ids if i}
    out: dict[int, list[str]] = {}
    if wanted:
        for uid, title in db.execute(select(PositionAssignment.user_id, Position.title)
                                     .join(Position, Position.id == PositionAssignment.position_id)
                                     .where(PositionAssignment.user_id.in_(wanted), PositionAssignment.valid_to.is_(None),
                                            Position.status == "active").order_by(Position.rank_order)):
            out.setdefault(uid, []).append(title)
    supers = set(db.scalars(select(User.id).where(User.id.in_(wanted), User.is_super_admin))) if wanted else set()
    return {uid: ", ".join(out.get(uid) or (["Chairperson"] if uid in supers else [])) for uid in wanted}


def _words(text: str) -> set[str]:
    return {w for w in re.findall(r"[a-z]+", text.lower()) if len(w) >= 4 and w not in GENERIC_WORDS}


def _alike(a: str, b: str) -> bool:
    return a.startswith(b[:5]) or b.startswith(a[:5])


def team_leads(db: Session, applied_for: list[str]) -> list[int]:
    """The Leads of the teams that match the positions applied for, by name: "Graphic Designer" finds
    the Design team's Lead. The coordinator can change the panel if the guess is wrong."""
    wanted = set().union(*(_words(p) for p in applied_for)) if applied_for else set()
    if not wanted:
        return []
    rows = db.execute(select(PositionAssignment.user_id, Position.title, Department.name)
                      .join(Position, Position.id == PositionAssignment.position_id)
                      .join(Department, Department.id == Position.department_id)
                      .join(User, User.id == PositionAssignment.user_id)
                      .where(Position.is_lead, Position.status == "active", Department.status == "active",
                             PositionAssignment.valid_to.is_(None), User.status.in_(LIVE_USER))).all()
    found = []
    for uid, title, dept in rows:
        words = _words(f"{title} {dept}")
        if any(_alike(w, x) for w in wanted for x in words) and uid not in found:
            found.append(uid)
    return found


def suggested_panel(db: Session, a: Application, round_no: int) -> list[int]:
    ids = team_leads(db, a.positions) if round_no == 1 else []
    ids += [uid for uid, _ in _holders(db, ROUND_PANELS[round_no])]
    if round_no == 2 and not any(t == "Chairperson" for _, t in _holders(db, ("Chairperson",))):
        chair = db.scalar(select(User.id).where(User.is_super_admin, User.status.in_(LIVE_USER)))
        ids.insert(0, chair)
    return list(dict.fromkeys(i for i in ids if i))


def default_deciders(db: Session, round_no: int) -> list[int]:
    """Who is in charge of pass or fail when nobody is chosen: the first of these on the panel."""
    first, second = ROUND_PANELS[round_no]
    ids = [uid for uid, _ in _holders(db, (first,))]
    if round_no == 2 and not ids:
        ids = list(db.scalars(select(User.id).where(User.is_super_admin, User.status.in_(LIVE_USER)).order_by(User.id)))
    return list(dict.fromkeys(ids + [uid for uid, _ in _holders(db, (second,))]))


def _default_decider(db: Session, round_no: int, panel: list[int]) -> int | None:
    return next((uid for uid in default_deciders(db, round_no) if uid in panel), None)


def decider_of(db: Session, r: InterviewRound) -> int | None:
    if r.decider_id:
        return r.decider_id
    return r.decided_by or _default_decider(db, r.round, r.panel)       # a round from before anyone was put in charge


# ---------------------------------------------------------------- views

def _live_rounds(db: Session, ids: list[int]) -> dict[int, list[InterviewRound]]:
    out: dict[int, list[InterviewRound]] = {i: [] for i in ids}
    if ids:
        for r in db.scalars(select(InterviewRound).where(InterviewRound.application_id.in_(ids),
                                                         InterviewRound.status != "cancelled").order_by(InterviewRound.round)):
            out[r.application_id].append(r)
    return out


def round_briefs(db: Session, ids: list[int]) -> dict[int, list[dict]]:
    return {i: [{"id": r.id, "round": r.round, "status": r.status, "starts_at": r.starts_at} for r in rs]
            for i, rs in _live_rounds(db, ids).items()}


def _round_views(db: Session, user: User, rows: list[tuple[InterviewRound, Application]]) -> list[dict]:
    """Rounds as this person may see them: ratings they may not see are left out here, not in the browser."""
    given: dict[int, list[RoundRating]] = {r.id: [] for r, _ in rows}
    if rows:
        for x in db.scalars(select(RoundRating).where(RoundRating.round_id.in_(given)).order_by(RoundRating.id)):
            given[x.round_id].append(x)
    deciders = {r.id: decider_of(db, r) for r, _ in rows}
    ids = {p for r, _ in rows for p in (*r.panel, r.scheduled_by, r.decided_by, deciders[r.id])}
    ids |= {x.user_id for xs in given.values() for x in xs}
    people, role_of = people_by_id(db, ids), roles(db, ids)
    sees_all_ratings, manages = sees_ratings(db, user), can_manage_hiring(db, user)

    def person(uid: int) -> dict:
        return {**people[uid], "role": role_of.get(uid) or None}

    out = []
    for r, a in rows:
        xs, decider, live = given[r.id], deciders[r.id], r.status == "scheduled"
        shown = sees_all_ratings or user.id == decider
        mine = next((x for x in xs if x.user_id == user.id), None)
        out.append({
            "id": r.id, "round": r.round, "status": r.status, "starts_at": r.starts_at, "ends_at": r.ends_at, "place": r.place,
            "result_note": r.result_note, "panel": [person(p) for p in r.panel if p in people],
            "scheduled_by": people.get(r.scheduled_by), "decided_by": people.get(r.decided_by), "decider": people.get(decider),
            "rated_by": [x.user_id for x in xs if x.user_id in r.panel],
            "my_rating": {"rating": mine.rating, "remarks": mine.remarks} if mine else None,
            "ratings": [{"person": person(x.user_id), "rating": x.rating, "remarks": x.remarks, "at": x.updated_at}
                        for x in xs] if shown else None,
            "average": round(sum(x.rating for x in xs) / len(xs), 1) if shown and xs else None,
            "can_rate": live and user.id in r.panel, "can_decide": live and user.id == decider,
            "can_set_decider": live and (manages or a.coordinator_id == user.id)})
    return out


def detail_extras(db: Session, user: User, a: Application) -> dict:
    """What the applicant page shows about interviews."""
    rounds = _live_rounds(db, [a.id])[a.id]
    return {"coordinator": people_by_id(db, {a.coordinator_id}).get(a.coordinator_id),
            "interview_rounds": _round_views(db, user, [(r, a) for r in rounds]),
            "can_assign_coordinator": can_assign(db, user), "can_schedule": can_schedule(db, user, a)}


def planner(db: Session, user: User, application_id: int, round_no: int) -> dict:
    a = _application(db, application_id)
    if not can_schedule(db, user, a):
        raise forbidden("Only the applicant's coordinator and the leaders schedule interviews.")
    current = next((r for r in _live_rounds(db, [a.id])[a.id] if r.round == round_no), None)
    panel = list(current.panel) if current else suggested_panel(db, a, round_no)
    people, role_of = people_by_id(db, panel), roles(db, panel)
    return {"round": round_no, "panel": [{**people[p], "role": role_of.get(p) or None} for p in panel if p in people],
            "current": _round_views(db, user, [(current, a)])[0] if current else None,
            "default_deciders": default_deciders(db, round_no), "can_set_decider": can_set_decider(db, user, a)}


# ---------------------------------------------------------------- coordinators

def assign_coordinator(db: Session, actor: User, body: AssignCoordinatorIn) -> None:
    if not can_assign(db, actor):
        raise forbidden("The Chairperson, Vice Chairperson, Secretary and Joint Secretary assign coordinators.")
    person = _team_member(db, body.coordinator_id, "coordinator") if body.coordinator_id else None
    changed = []
    for application_id in dict.fromkeys(body.application_ids):
        a = _application(db, application_id)
        if a.coordinator_id == (person.id if person else None):
            continue
        before = a.coordinator_id
        a.coordinator_id, a.updated_at = (person.id if person else None), utcnow()
        db.add(ApplicationNote(application_id=a.id, kind="coordinator", by=actor.id,
                               note=f"{person.full_name} coordinates the interviews" if person else "No coordinator now"))
        audit.record(db, actor.id, "hiring.coordinator", "hiring_application", a.id,
                     before={"coordinator": before}, after={"coordinator": a.coordinator_id})
        changed.append(a)
    if person and changed:
        notify(db, [person.id], "hiring.coordinator",
               {"count": len(changed), "name": changed[0].full_name, "application_id": changed[0].id, "by": actor.full_name},
               actor.id)
    db.commit()


def my_applicants(db: Session, user: User) -> list[Application]:
    return list(db.scalars(select(Application).join(HiringDrive, HiringDrive.id == Application.drive_id)
                           .where(Application.coordinator_id == user.id, HiringDrive.deleted_at.is_(None))
                           .order_by(Application.id.desc())))


# ---------------------------------------------------------------- rounds

def _clash(db: Session, people: list[int], a: Application, start: datetime, end: datetime, skip: int | None) -> str | None:
    rows = list(db.scalars(select(InterviewRound).where(
        InterviewRound.status == "scheduled", InterviewRound.starts_at < end, InterviewRound.ends_at > start,
        InterviewRound.id != (skip or 0))))
    names = people_by_id(db, people)
    for r in rows:
        if r.application_id == a.id:
            return f"{a.full_name} already has round {r.round} then."
        for p in people:
            if p in r.panel:
                other = db.get(Application, r.application_id)
                return f"{names[p]['full_name']} is interviewing {other.full_name} then."
    return None


def _notify_round(db: Session, actor: User, a: Application, r: InterviewRound, kind: str, extra: dict) -> None:
    payload = {"application_id": a.id, "name": a.full_name, "round": r.round, "at": r.starts_at.isoformat(), "place": r.place,
               "by": actor.full_name, **extra}
    notify(db, {*r.panel, a.coordinator_id} - {r.decider_id}, kind, payload, actor.id)
    notify(db, [r.decider_id], kind, {**payload, "in_charge": True}, actor.id)


def _choose_decider(db: Session, actor: User, a: Application, round_no: int, panel: list[int],
                    current: InterviewRound | None, chosen: int | None) -> int:
    """Who is in charge of the round being scheduled or moved. The Secretary and Joint Secretary may also
    schedule, but can't use that to take charge themselves."""
    before = decider_of(db, current) if current else None
    default = _default_decider(db, round_no, panel)
    if can_set_decider(db, actor, a):
        decider = chosen or (before if before in panel else default)
    else:
        decider = before or default
        if chosen and chosen != decider:
            raise forbidden("Only the Chairperson, Vice Chairperson and the applicant's coordinator choose who is in charge.")
        if before and before not in panel:
            raise forbidden("Only the Chairperson, Vice Chairperson and the applicant's coordinator take the person in charge off the round.")
        first = {uid for uid, _ in _holders(db, (ROUND_PANELS[round_no][0],))}
        if not before and decider == actor.id and actor.id not in first:
            raise forbidden("This would put you in charge. The Chairperson, Vice Chairperson or the applicant's coordinator needs to schedule it.")
    if decider is None:
        raise AppError(422, "DECIDER_REQUIRED", "Choose which interviewer decides pass or fail.")
    if decider not in panel:
        raise AppError(422, "DECIDER_NOT_ON_PANEL", "The person who decides pass or fail must be one of the interviewers.")
    return decider


def schedule_round(db: Session, actor: User, application_id: int, body: RoundIn) -> None:
    a = _application(db, application_id)
    if not can_schedule(db, actor, a):
        raise forbidden("Only the applicant's coordinator and the leaders schedule interviews.")
    if a.status in ("hired", "rejected"):
        raise AppError(409, "INVALID_STATE", f"{a.full_name} is {'hired' if a.status == 'hired' else 'not selected'}.")
    if body.ends_at <= body.starts_at or body.ends_at - body.starts_at > timedelta(hours=4):
        raise AppError(422, "VALIDATION_ERROR", "An interview ends after it starts, and lasts at most 4 hours.")
    rounds = {r.round: r for r in _live_rounds(db, [a.id])[a.id]}
    if body.round == 2 and (1 not in rounds or rounds[1].status != "passed"):
        raise AppError(409, "ROUND_ONE_FIRST", f"{a.full_name} needs to pass round 1 first.")
    current = rounds.get(body.round)
    if current and current.status != "scheduled":
        raise AppError(409, "ALREADY_DECIDED", f"Round {body.round} has already been decided.")
    if body.round == 1 and 2 in rounds:
        raise AppError(409, "ALREADY_DECIDED", "Round 2 is already on the schedule.")
    panel = list(dict.fromkeys(body.panel))
    for p in panel:
        _team_member(db, p, "interviewer")
    decider = _choose_decider(db, actor, a, body.round, panel, current, body.decider_id)
    clash = _clash(db, panel, a, body.starts_at, body.ends_at, current.id if current else None)
    if clash:
        raise AppError(409, "CLASH", clash)
    place = body.place.strip()
    if current:
        before = {"at": current.starts_at.isoformat(), "place": current.place, "panel": current.panel, "in_charge": current.decider_id}
        current.starts_at, current.ends_at, current.place, current.panel = body.starts_at, body.ends_at, place, panel
        current.decider_id, current.updated_at = decider, utcnow()
        r = current
    else:
        before = None
        r = InterviewRound(application_id=a.id, round=body.round, starts_at=body.starts_at, ends_at=body.ends_at, place=place,
                           panel=panel, decider_id=decider, scheduled_by=actor.id)
        db.add(r)
        db.flush()
    a.interview_at, a.interview_place, a.updated_at = r.starts_at, place, utcnow()
    if a.status in ("applied", "shortlisted"):
        a.status = "interview"
    verb = "moved to" if before else "scheduled for"
    db.add(ApplicationNote(application_id=a.id, kind="round", status="interview", by=actor.id,
                           note=" · ".join(filter(None, [f"Round {r.round} {verb} {_when(r.starts_at)}", place,
                                                         (body.note or "").strip() or None]))))
    audit.record(db, actor.id, "hiring.round", "hiring_application", a.id, before=before,
                 after={"round": r.round, "at": r.starts_at.isoformat(), "place": place, "panel": panel, "in_charge": decider})
    _notify_round(db, actor, a, r, "hiring.round", {"rescheduled": bool(before)})
    db.commit()


def _round(db: Session, round_id: int) -> tuple[InterviewRound, Application]:
    r = db.get(InterviewRound, round_id, with_for_update=True)      # a rating and the decision never cross
    if r is None or r.status == "cancelled":
        raise not_found("Interview")
    return r, _application(db, r.application_id)


def rate_round(db: Session, actor: User, round_id: int, body: RoundRatingIn) -> int:
    r, a = _round(db, round_id)
    if actor.id not in r.panel:
        raise forbidden("Only this round's interviewers rate it.")
    if r.status != "scheduled":
        raise AppError(409, "ALREADY_DECIDED", "This round has been decided, so its ratings can't change.")
    remarks = body.remarks.strip()
    if len(remarks) < 2:
        raise AppError(422, "REMARKS_REQUIRED", "Write your remarks along with the rating.")
    rated = set(db.scalars(select(RoundRating.user_id).where(RoundRating.round_id == r.id)))
    values = {"rating": body.rating, "remarks": remarks, "updated_at": utcnow()}
    db.execute(insert(RoundRating).values(round_id=r.id, user_id=actor.id, **values)
               .on_conflict_do_update(constraint="hiring_round_ratings_one_each", set_=values))
    audit.record(db, actor.id, "hiring.rating", "hiring_application", a.id, after={"round": r.round})   # not the rating itself
    if actor.id not in rated and set(r.panel) <= rated | {actor.id}:
        notify(db, [decider_of(db, r)], "hiring.round_rated",
               {"application_id": a.id, "name": a.full_name, "round": r.round, "by": actor.full_name}, actor.id)
    db.commit()
    return a.id


def set_decider(db: Session, actor: User, round_id: int, user_id: int) -> int:
    r, a = _round(db, round_id)
    if not can_set_decider(db, actor, a):
        raise forbidden("Only the Chairperson, Vice Chairperson and the applicant's coordinator choose who is in charge.")
    if r.status != "scheduled":
        raise AppError(409, "ALREADY_DECIDED", "This round has already been decided.")
    if user_id not in r.panel:
        raise AppError(422, "DECIDER_NOT_ON_PANEL", "The person who decides pass or fail must be one of the interviewers.")
    person, before = _team_member(db, user_id, "person in charge"), decider_of(db, r)
    r.decider_id = person.id
    if person.id != before:
        r.updated_at = utcnow()
        db.add(ApplicationNote(application_id=a.id, kind="round", by=actor.id,
                               note=f"{person.full_name} is in charge of round {r.round}"))
        audit.record(db, actor.id, "hiring.round_charge", "hiring_application", a.id,
                     before={"round": r.round, "in_charge": before}, after={"round": r.round, "in_charge": person.id})
        notify(db, [person.id], "hiring.round_charge",
               {"application_id": a.id, "name": a.full_name, "round": r.round, "by": actor.full_name}, actor.id)
    db.commit()
    return a.id


def decide_round(db: Session, actor: User, round_id: int, body: RoundResultIn) -> int:
    r, a = _round(db, round_id)
    if actor.id != decider_of(db, r):
        raise forbidden("Only the person in charge of this round passes or fails the applicant.")
    if a.status == "hired":
        raise AppError(409, "INVALID_STATE", f"{a.full_name} has already been hired.")
    later = db.scalar(select(InterviewRound.id).where(InterviewRound.application_id == a.id, InterviewRound.round > r.round,
                                                      InterviewRound.status != "cancelled"))
    if later:
        raise AppError(409, "ALREADY_DECIDED", "The next round is already on the schedule. Cancel it first.")
    r.decider_id = actor.id
    r.status, r.result_note, r.decided_by, r.updated_at = body.result, (body.note or "").strip() or None, actor.id, utcnow()
    if body.result == "failed":
        a.status = "rejected"
    else:
        a.status = "selected" if r.round == 2 else "interview"
    a.interview_at, a.updated_at = None, utcnow()
    outcome = {(1, "passed"): "passed round 1 · on to round 2", (2, "passed"): "passed round 2 · selected",
               (1, "failed"): "not through round 1", (2, "failed"): "not through round 2"}[(r.round, body.result)]
    db.add(ApplicationNote(application_id=a.id, kind="round", status=a.status, by=actor.id,
                           note=" · ".join(filter(None, [f"{a.full_name.split()[0]} {outcome}", r.result_note]))))
    audit.record(db, actor.id, "hiring.round_result", "hiring_application", a.id, after={"round": r.round, "result": body.result})
    if a.coordinator_id:
        notify(db, [a.coordinator_id], "hiring.round_result",
               {"application_id": a.id, "name": a.full_name, "round": r.round, "result": body.result, "by": actor.full_name},
               actor.id)
    db.commit()
    return a.id


def cancel_round(db: Session, actor: User, round_id: int) -> int:
    r, a = _round(db, round_id)
    if not can_schedule(db, actor, a):
        raise forbidden("Only the applicant's coordinator and the leaders cancel interviews.")
    if r.status != "scheduled":
        raise AppError(409, "ALREADY_DECIDED", "This round has already been decided.")
    r.status, r.updated_at = "cancelled", utcnow()
    if a.interview_at == r.starts_at:
        a.interview_at = None
    a.updated_at = utcnow()
    db.add(ApplicationNote(application_id=a.id, kind="round", by=actor.id, note=f"Round {r.round} on {_when(r.starts_at)} cancelled"))
    audit.record(db, actor.id, "hiring.round_cancel", "hiring_application", a.id, before={"round": r.round, "at": r.starts_at.isoformat()})
    _notify_round(db, actor, a, r, "hiring.round_cancelled", {})
    db.commit()
    return a.id


# ---------------------------------------------------------------- the shared schedule

def _window(start: datetime, end: datetime) -> None:
    if end <= start or end - start > MAX_WINDOW:
        raise AppError(422, "VALIDATION_ERROR", "Choose a stretch of at most 31 days.")


def schedule(db: Session, user: User, start: datetime, end: datetime) -> list[dict]:
    ensure_sees_schedule(db, user)
    _window(start, end)
    rows = db.execute(select(InterviewRound, Application, HiringDrive.title)
                      .join(Application, Application.id == InterviewRound.application_id)
                      .join(HiringDrive, HiringDrive.id == Application.drive_id)
                      .where(InterviewRound.status != "cancelled", HiringDrive.deleted_at.is_(None),
                             InterviewRound.starts_at < end, InterviewRound.ends_at > start)
                      .order_by(InterviewRound.starts_at)).all()
    people = people_by_id(db, {a.coordinator_id for _, a, _ in rows})
    views = _round_views(db, user, [(r, a) for r, a, _ in rows])
    return [{**view, "application_id": a.id, "name": a.full_name, "uid": a.uid, "phone": a.phone,
             "positions": a.positions, "drive_title": title, "coordinator": people.get(a.coordinator_id)}
            for view, (_, a, title) in zip(views, rows)]


# ---------------------------------------------------------------- free time

def _ranges(rows) -> list[dict]:
    return [{"start": s.starts_at, "end": s.ends_at} for s in rows]


def free_time(db: Session, user: User, start: datetime, end: datetime, user_ids: list[int],
              application_id: int | None) -> dict:
    _window(start, end)
    a = None
    if application_id is None:
        ensure_sees_schedule(db, user)
    else:
        a = _application(db, application_id)
        if not (can_schedule(db, user, a) or _interviewer(db, user)):
            raise forbidden()
    user_ids = list(dict.fromkeys(user_ids))[:12]
    slots = list(db.scalars(select(FreeSlot).where(
        or_(FreeSlot.user_id.in_(user_ids or [0]), FreeSlot.application_id == (a.id if a else 0)),
        FreeSlot.starts_at < end, FreeSlot.ends_at > start).order_by(FreeSlot.starts_at)))
    busy = db.execute(select(InterviewRound, Application.full_name)
                      .join(Application, Application.id == InterviewRound.application_id)
                      .where(InterviewRound.status == "scheduled", InterviewRound.starts_at < end, InterviewRound.ends_at > start)).all()

    def busy_for(pred) -> list[dict]:
        return [{"start": r.starts_at, "end": r.ends_at, "label": f"Round {r.round} · {name}", "round_id": r.id}
                for r, name in busy if pred(r)]

    out = {"users": {str(u): {"slots": _ranges(s for s in slots if s.user_id == u), "busy": busy_for(lambda r, u=u: u in r.panel)}
                     for u in user_ids}, "applicant": None}
    if a:
        out["applicant"] = {"slots": _ranges(s for s in slots if s.application_id == a.id),
                            "busy": busy_for(lambda r: r.application_id == a.id)}
    return out


def _replace(db: Session, actor: User, body: FreeTimeIn, *, user_id: int | None = None, application_id: int | None = None) -> None:
    _window(body.start, body.end)
    if len(body.slots) > 200:
        raise AppError(422, "VALIDATION_ERROR", "Too many stretches of time at once.")
    for s in body.slots:
        if s.end <= s.start or s.start < body.start or s.end > body.end:
            raise AppError(422, "VALIDATION_ERROR", "Each free stretch must end after it starts, inside the days shown.")
    owner = FreeSlot.user_id == user_id if user_id else FreeSlot.application_id == application_id
    for old in db.scalars(select(FreeSlot).where(owner, FreeSlot.starts_at >= body.start, FreeSlot.ends_at <= body.end)):
        db.delete(old)
    for s in sorted(body.slots, key=lambda s: s.start):
        db.add(FreeSlot(user_id=user_id, application_id=application_id, starts_at=s.start, ends_at=s.end, added_by=actor.id))
    db.commit()


def set_my_free_time(db: Session, actor: User, body: FreeTimeIn) -> None:
    if not _interviewer(db, actor):
        raise forbidden("Free time is for interviewers and coordinators.")
    _replace(db, actor, body, user_id=actor.id)


def set_applicant_free_time(db: Session, actor: User, application_id: int, body: FreeTimeIn) -> None:
    a = _application(db, application_id)
    if not can_schedule(db, actor, a):
        raise forbidden("Only the applicant's coordinator and the leaders mark when the applicant is free.")
    _replace(db, actor, body, application_id=a.id)
    audit.record(db, actor.id, "hiring.applicant_free_time", "hiring_application", a.id, after={"stretches": len(body.slots)})
    db.commit()
