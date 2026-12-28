"""Hiring for the core team: a form the leaders design, a public link students fill in, and a card
for each applicant that position holders review, interview and hire. See service.py."""
from datetime import datetime

from sqlalchemy import (BigInteger, CheckConstraint, DateTime, ForeignKey, Identity, Index, Integer, SmallInteger, Text,
                        UniqueConstraint, func, text)
from sqlalchemy.dialects.postgresql import INET, JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base

DRIVE_STATUSES = ("draft", "open", "closed")
APPLICATION_STATUSES = ("applied", "shortlisted", "interview", "selected", "rejected", "hired")
NOTE_KINDS = ("review", "status", "interview", "hired", "coordinator", "round", "preferences")
ROUND_STATUSES = ("scheduled", "passed", "failed", "cancelled")


class HiringDrive(Base):
    __tablename__ = "hiring_drives"
    __table_args__ = (CheckConstraint(f"status IN {DRIVE_STATUSES}", name="hiring_drives_status_check"),)

    id: Mapped[int] = mapped_column(BigInteger, Identity(always=True), primary_key=True)
    title: Mapped[str] = mapped_column(Text)
    slug: Mapped[str] = mapped_column(Text, unique=True)       # the public link: /apply/<slug>
    intro: Mapped[str | None] = mapped_column(Text)
    positions: Mapped[list] = mapped_column(JSONB, server_default="[]")    # ["Graphic Designer", ...]
    questions: Mapped[list] = mapped_column(JSONB, server_default="[]")    # see schemas.QuestionIn
    status: Mapped[str] = mapped_column(Text, server_default="draft")
    closes_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_by: Mapped[int] = mapped_column(ForeignKey("users.id"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class Application(Base):
    __tablename__ = "hiring_applications"
    __table_args__ = (CheckConstraint(f"status IN {APPLICATION_STATUSES}", name="hiring_applications_status_check"),)

    id: Mapped[int] = mapped_column(BigInteger, Identity(always=True), primary_key=True)
    drive_id: Mapped[int] = mapped_column(ForeignKey("hiring_drives.id"), index=True)
    full_name: Mapped[str] = mapped_column(Text)
    uid: Mapped[str] = mapped_column(Text)
    email: Mapped[str] = mapped_column(Text)
    phone: Mapped[str] = mapped_column(Text)
    course: Mapped[str] = mapped_column(Text)
    year: Mapped[str] = mapped_column(Text)
    block: Mapped[str | None] = mapped_column(Text)        # current academic block, such as C2
    positions: Mapped[list] = mapped_column(JSONB, server_default="[]")
    # The one of `positions` the student wants most, as the coordinator agreed it with them on the phone.
    # `positions` stays as the student applied (the Chairperson's request, 2026-12-28).
    preferences: Mapped[list] = mapped_column(JSONB, server_default="[]")
    # [{"id", "label", "value"}]: the label is kept as asked, so later form edits don't change old answers.
    answers: Mapped[list] = mapped_column(JSONB, server_default="[]")
    status: Mapped[str] = mapped_column(Text, server_default="applied")
    interview_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    interview_place: Mapped[str | None] = mapped_column(Text)
    interviewer_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"))
    # The team member who looks after this applicant's interview timings (see interviews.py).
    coordinator_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), index=True)
    proposal_id: Mapped[int | None] = mapped_column(ForeignKey("member_proposals.id"))
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))     # hidden everywhere; kept for the audit log
    ip: Mapped[str | None] = mapped_column(INET)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class ApplicationNote(Base):
    """A review, a status change, an interview or the hire, on the applicant's card. Never changed."""
    __tablename__ = "hiring_application_notes"
    __table_args__ = (CheckConstraint(f"kind IN {NOTE_KINDS}", name="hiring_application_notes_kind_check"),)

    id: Mapped[int] = mapped_column(BigInteger, Identity(always=True), primary_key=True)
    application_id: Mapped[int] = mapped_column(ForeignKey("hiring_applications.id"), index=True)
    kind: Mapped[str] = mapped_column(Text)
    rating: Mapped[int | None] = mapped_column(Integer)
    status: Mapped[str | None] = mapped_column(Text)
    note: Mapped[str | None] = mapped_column(Text)
    by: Mapped[int] = mapped_column(ForeignKey("users.id"))
    at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class InterviewRound(Base):
    """Round 1 is with the team Lead, the Secretary and the Joint Secretary; round 2 with the Chairperson
    and Vice Chairperson. A reschedule changes the row; a cancelled one stays for the history."""
    __tablename__ = "hiring_interview_rounds"
    __table_args__ = (
        CheckConstraint(f"status IN {ROUND_STATUSES}", name="hiring_rounds_status_check"),
        CheckConstraint("round IN (1, 2)", name="hiring_rounds_round_check"),
        CheckConstraint("ends_at > starts_at", name="hiring_rounds_times_check"),
        Index("hiring_rounds_one_live", "application_id", "round", unique=True,
              postgresql_where=text("status <> 'cancelled'")),
    )

    id: Mapped[int] = mapped_column(BigInteger, Identity(always=True), primary_key=True)
    application_id: Mapped[int] = mapped_column(ForeignKey("hiring_applications.id"), index=True)
    round: Mapped[int] = mapped_column(SmallInteger)
    # Students interviewed together each have their own row, sharing this key, the time and the interviewers.
    group_key: Mapped[str | None] = mapped_column(Text, index=True)
    starts_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)
    ends_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    place: Mapped[str] = mapped_column(Text)
    panel: Mapped[list] = mapped_column(JSONB, server_default="[]")        # user ids of the interviewers
    # The interviewer who passes or fails the applicant. Empty on rounds from before 0022: see interviews.decider_of.
    decider_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"))
    status: Mapped[str] = mapped_column(Text, server_default="scheduled")
    result_note: Mapped[str | None] = mapped_column(Text)
    scheduled_by: Mapped[int] = mapped_column(ForeignKey("users.id"))
    decided_by: Mapped[int | None] = mapped_column(ForeignKey("users.id"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class RoundRating(Base):
    """One interviewer's rating out of 10 and remarks for a round. Only some people see them all: see
    interviews.sees_ratings."""
    __tablename__ = "hiring_round_ratings"
    __table_args__ = (
        CheckConstraint("rating BETWEEN 1 AND 10", name="hiring_round_ratings_rating_check"),
        UniqueConstraint("round_id", "user_id", name="hiring_round_ratings_one_each"),
    )

    id: Mapped[int] = mapped_column(BigInteger, Identity(always=True), primary_key=True)
    round_id: Mapped[int] = mapped_column(ForeignKey("hiring_interview_rounds.id"))
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    rating: Mapped[int] = mapped_column(SmallInteger)
    remarks: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class HiringManager(Base):
    """Someone the Chairperson gave the same hiring access as the Vice Chairperson, such as the
    Secretary or Joint Secretary (the Chairperson's request, 2026-12-28). See roster.can_manage_hiring."""
    __tablename__ = "hiring_managers"

    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), primary_key=True)
    granted_by: Mapped[int] = mapped_column(ForeignKey("users.id"))
    granted_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class FreeSlot(Base):
    """A stretch of time someone can be interviewed or interview: an interviewer marks their own, and
    the coordinator marks the applicant's after talking to them."""
    __tablename__ = "hiring_free_slots"
    __table_args__ = (
        CheckConstraint("(user_id IS NULL) <> (application_id IS NULL)", name="hiring_free_slots_owner_check"),
        CheckConstraint("ends_at > starts_at", name="hiring_free_slots_times_check"),
    )

    id: Mapped[int] = mapped_column(BigInteger, Identity(always=True), primary_key=True)
    user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), index=True)
    application_id: Mapped[int | None] = mapped_column(ForeignKey("hiring_applications.id"), index=True)
    starts_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    ends_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    added_by: Mapped[int] = mapped_column(ForeignKey("users.id"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
