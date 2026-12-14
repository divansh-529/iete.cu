"""Hiring for the core team: a form the leaders design, a public link students fill in, and a card
for each applicant that position holders review, interview and hire. See service.py."""
from datetime import datetime

from sqlalchemy import (BigInteger, CheckConstraint, DateTime, ForeignKey, Identity, Integer, Text, func)
from sqlalchemy.dialects.postgresql import INET, JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base

DRIVE_STATUSES = ("draft", "open", "closed")
APPLICATION_STATUSES = ("applied", "shortlisted", "interview", "selected", "rejected", "hired")
NOTE_KINDS = ("review", "status", "interview", "hired")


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
    # [{"id", "label", "value"}]: the label is kept as asked, so later form edits don't change old answers.
    answers: Mapped[list] = mapped_column(JSONB, server_default="[]")
    status: Mapped[str] = mapped_column(Text, server_default="applied")
    interview_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    interview_place: Mapped[str | None] = mapped_column(Text)
    interviewer_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"))
    proposal_id: Mapped[int | None] = mapped_column(ForeignKey("member_proposals.id"))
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
