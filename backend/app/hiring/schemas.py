from datetime import datetime
from typing import Literal

from pydantic import BaseModel, EmailStr, Field

from app.org.schemas import PersonRef

QuestionKind = Literal["short", "long", "choice", "multi", "link"]


class QuestionIn(BaseModel):
    id: str = Field(min_length=1, max_length=40)
    label: str = Field(min_length=2, max_length=300)
    kind: QuestionKind = "short"
    required: bool = True
    help: str | None = Field(default=None, max_length=300)
    options: list[str] = Field(default_factory=list, max_length=20)     # for choice and multi


class DriveIn(BaseModel):
    title: str = Field(min_length=3, max_length=120)
    intro: str | None = Field(default=None, max_length=4000)
    positions: list[str] = Field(default_factory=list, max_length=30)
    questions: list[QuestionIn] = Field(default_factory=list, max_length=30)
    closes_at: datetime | None = None


class DriveStatusIn(BaseModel):
    status: Literal["draft", "open", "closed"]


class DriveOut(BaseModel):
    id: int
    title: str
    slug: str
    intro: str | None
    positions: list[str]
    questions: list[QuestionIn]
    status: str
    closes_at: datetime | None
    created_by: PersonRef
    created_at: datetime
    counts: dict[str, int]          # applications by status, and "total"


class AccessOut(BaseModel):
    can_manage: bool                # design forms, open and close them: the Chairperson and Vice Chairperson
    can_review: bool                # see applicants and review them: anyone holding a position


class AnswerOut(BaseModel):
    id: str
    label: str
    value: str | list[str] | None


class ApplicationSummary(BaseModel):
    id: int
    full_name: str
    uid: str
    email: str
    phone: str
    course: str
    year: str
    block: str | None
    positions: list[str]
    status: str
    interview_at: datetime | None
    created_at: datetime
    reviews: int
    rating: float | None            # average of the reviews that gave one


class NoteOut(BaseModel):
    id: int
    kind: str
    rating: int | None
    status: str | None
    note: str | None
    by: PersonRef
    at: datetime


class ApplicationDetail(ApplicationSummary):
    drive_id: int
    drive_title: str
    answers: list[AnswerOut]
    interview_place: str | None
    interviewer: PersonRef | None
    proposal_id: int | None
    notes: list[NoteOut]
    can_hire: bool


class ReviewIn(BaseModel):
    note: str = Field(min_length=2, max_length=2000)
    rating: int | None = Field(default=None, ge=1, le=5)


class StatusIn(BaseModel):
    status: Literal["applied", "shortlisted", "interview", "selected", "rejected"]
    note: str | None = Field(default=None, max_length=1000)


class InterviewIn(BaseModel):
    at: datetime
    place: str = Field(min_length=2, max_length=200)
    interviewer_id: int | None = None
    note: str | None = Field(default=None, max_length=1000)


class HireIn(BaseModel):
    department_id: int
    position_id: int | None = None
    note: str | None = Field(default=None, max_length=500)


# ---------------------------------------------------------------- public

class PublicDriveOut(BaseModel):
    slug: str
    title: str
    intro: str | None
    positions: list[str]
    questions: list[QuestionIn]
    open: bool
    closes_at: datetime | None


class PublicDriveCard(BaseModel):
    slug: str
    title: str
    positions: list[str]
    closes_at: datetime | None


class ApplyIn(BaseModel):
    full_name: str = Field(min_length=2, max_length=120)
    uid: str = Field(min_length=1, max_length=30)
    email: EmailStr
    phone: str = Field(min_length=1, max_length=20)
    course: str = Field(min_length=2, max_length=120)
    year: str = Field(min_length=1, max_length=20)
    block: str = Field(min_length=1, max_length=20)
    positions: list[str] = Field(default_factory=list, max_length=10)
    answers: dict[str, str | list[str]] = Field(default_factory=dict)
    website: str | None = None          # left empty by people; bots fill it in


class ApplyOut(BaseModel):
    reference: str
