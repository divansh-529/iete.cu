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
    can_assign: bool                # assign interview coordinators: the Chair, Vice Chair, Secretary, Joint Secretary
    can_delete: bool                # delete applications: the Chairperson
    can_export: bool                # download all hiring data to Excel: the Chairperson
    can_grant: bool                 # give others the Vice Chairperson's hiring access: the Chairperson
    is_coordinator: bool            # coordinates at least one applicant's interviews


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
    preferences: list[str]          # the top 2 the coordinator set, in order; empty until then
    status: str
    interview_at: datetime | None
    created_at: datetime
    reviews: int
    rating: float | None            # average of the reviews that gave one
    coordinator: PersonRef | None
    rounds: list["RoundBrief"]


class RoundBrief(BaseModel):
    id: int
    round: int
    status: str
    starts_at: datetime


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
    interview_rounds: list["RoundOut"]
    can_assign_coordinator: bool
    can_schedule: bool              # the coordinator, and the leaders
    can_change_status: bool         # shortlist, turn down, reconsider; only the Chair and Vice Chair once there are rounds
    can_select: bool                # select without the rounds: the Chair and Vice Chair


class PanelPerson(PersonRef):
    role: str | None


class MyRating(BaseModel):
    rating: int
    remarks: str


class RoundRatingOut(MyRating):
    person: PanelPerson
    at: datetime


class RoundOut(BaseModel):
    id: int
    round: int
    status: str
    starts_at: datetime
    ends_at: datetime
    place: str
    result_note: str | None
    panel: list[PanelPerson]
    scheduled_by: PersonRef | None
    decided_by: PersonRef | None
    decider: PersonRef | None       # in charge of pass or fail
    rated_by: list[int]             # the interviewers who have given their rating
    my_rating: MyRating | None
    ratings: list[RoundRatingOut] | None    # None when this person may not see them
    average: float | None
    can_rate: bool
    can_decide: bool
    can_set_decider: bool
    can_select_now: bool            # select in round 1, with no round 2: the Chair or Vice Chair in charge
    can_sit_in: bool                # the Chair or Vice Chair joins round 1 as an interviewer
    group_key: str | None
    group_size: int                 # 1 when interviewed alone


class ScheduledRound(RoundOut):
    application_id: int
    name: str
    uid: str
    phone: str
    positions: list[str]
    preferences: list[str]
    drive_title: str
    coordinator: PersonRef | None


class PlannerApplicant(BaseModel):
    id: int
    full_name: str
    phone: str
    positions: list[str]
    preferences: list[str]
    interview_place: str | None


class PlannerOut(BaseModel):
    round: int
    applicants: list[PlannerApplicant]
    positions: list[str]            # applied for; in a group, the ones they share
    group_key: str | None
    panel: list[PanelPerson]        # the suggested interviewers, or those of the round already scheduled
    current: RoundOut | None
    default_deciders: list[int]     # the first of these on the panel is in charge unless someone else is chosen
    can_set_decider: bool


class AssignCoordinatorIn(BaseModel):
    application_ids: list[int] = Field(min_length=1, max_length=500)
    coordinator_id: int | None


class PreferencesIn(BaseModel):
    preferences: list[str] = Field(max_length=5)        # at most 2: checked in interviews.py; empty clears


class HiringAccessIn(BaseModel):
    user_id: int


class HiringManagerOut(BaseModel):
    person: "PanelPerson"
    granted_by: PersonRef | None
    granted_at: datetime


class HiringAccessListOut(BaseModel):
    managers: list[HiringManagerOut]        # given by the Chairperson
    by_position: list["PanelPerson"]        # the Chairperson and Vice Chairperson


class DeleteApplicationsIn(BaseModel):
    application_ids: list[int] = Field(min_length=1, max_length=500)


class RoundIn(BaseModel):
    round: Literal[1, 2]
    starts_at: datetime
    ends_at: datetime
    place: str = Field(min_length=2, max_length=200)
    panel: list[int] = Field(min_length=1, max_length=8)
    decider_id: int | None = None   # who passes or fails; the default when empty
    note: str | None = Field(default=None, max_length=500)


class GroupIn(RoundIn):
    application_ids: list[int] = Field(min_length=1, max_length=50)     # 2 to 6: checked in interviews.py


class GroupStudent(PlannerApplicant):
    uid: str
    course: str
    year: str
    block: str | None
    status: str
    round: RoundOut


class GroupOut(BaseModel):
    key: str
    round: int
    drive_id: int
    drive_title: str
    positions: list[str]
    current: RoundOut               # the time, place, interviewers and person in charge
    students: list[GroupStudent]
    can_schedule: bool


class RoundResultIn(BaseModel):
    result: Literal["passed", "failed", "selected"]
    note: str | None = Field(default=None, max_length=1000)


class RoundRatingIn(BaseModel):
    rating: int = Field(ge=1, le=10)
    remarks: str = Field(max_length=2000)


class DeciderIn(BaseModel):
    user_id: int


class Stretch(BaseModel):
    start: datetime
    end: datetime


class FreeTimeIn(BaseModel):
    start: datetime                 # the days shown: everything marked inside is replaced by `slots`
    end: datetime
    slots: list[Stretch] = Field(default_factory=list)


class BusyStretch(Stretch):
    label: str
    round_id: int
    group_key: str | None


class FreeTimeOf(BaseModel):
    slots: list[Stretch]
    busy: list[BusyStretch]


class FreeTimeOut(BaseModel):
    users: dict[str, FreeTimeOf]
    applicants: dict[str, FreeTimeOf]


class MyApplicant(ApplicationSummary):
    drive_id: int
    drive_title: str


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


ApplicationSummary.model_rebuild()
ApplicationDetail.model_rebuild()
MyApplicant.model_rebuild()
