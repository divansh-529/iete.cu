from urllib.parse import quote

from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy.orm import Session

from app.auth.deps import require_in_service
from app.core.db import get_db
from app.core.request_context import client_ip
from datetime import datetime

from app.hiring import export, interviews, service
from app.org import service as org_service
from app.org.schemas import PersonRef
from app.hiring.schemas import (AccessOut, ApplicationDetail, ApplicationSummary, ApplyIn, ApplyOut, AssignCoordinatorIn,
                                DeciderIn, DeleteApplicationsIn, DriveIn, HiringAccessIn, HiringAccessListOut, PreferencesIn, DriveOut, DriveStatusIn, FreeTimeIn, FreeTimeOut, GroupIn, GroupOut, HireIn, InterviewIn, MyApplicant,
                                PlannerOut, PublicDriveCard, PublicDriveOut, ReviewIn, RoundIn, RoundRatingIn, RoundResultIn,
                                ScheduledRound, StatusIn)
from app.users.models import User

router = APIRouter(prefix="/api/hiring", tags=["hiring"])
public = APIRouter(prefix="/api/public/hiring", tags=["hiring"])

# Who designs forms and who reviews applicants goes by the position held (see service.py), not by grants.
_signed_in = require_in_service("org.view")


def _ids(text: str) -> list[int]:
    return [int(x) for x in text.split(",") if x.strip().isdigit()]


@router.get("/access", response_model=AccessOut)
def access(user: User = Depends(_signed_in), db: Session = Depends(get_db)):
    return service.access(db, user)


@router.get("/managers", response_model=HiringAccessListOut)
def hiring_access(user: User = Depends(_signed_in), db: Session = Depends(get_db)):
    return service.hiring_access(db, user)


@router.post("/managers", response_model=HiringAccessListOut)
def grant_hiring_access(body: HiringAccessIn, user: User = Depends(_signed_in), db: Session = Depends(get_db)):
    service.grant_hiring_access(db, user, body.user_id)
    return service.hiring_access(db, user)


@router.delete("/managers/{user_id}", response_model=HiringAccessListOut)
def revoke_hiring_access(user_id: int, user: User = Depends(_signed_in), db: Session = Depends(get_db)):
    service.revoke_hiring_access(db, user, user_id)
    return service.hiring_access(db, user)


@router.get("/drives", response_model=list[DriveOut])
def drives(user: User = Depends(_signed_in), db: Session = Depends(get_db)):
    return service.list_drives(db, user)


@router.post("/drives", response_model=DriveOut, status_code=201)
def create(body: DriveIn, user: User = Depends(_signed_in), db: Session = Depends(get_db)):
    return service.drive_views(db, [service.create_drive(db, user, body)])[0]


@router.get("/drives/{drive_id}", response_model=DriveOut)
def drive(drive_id: int, user: User = Depends(_signed_in), db: Session = Depends(get_db)):
    return service.get_drive(db, user, drive_id)


@router.put("/drives/{drive_id}", response_model=DriveOut)
def update(drive_id: int, body: DriveIn, user: User = Depends(_signed_in), db: Session = Depends(get_db)):
    return service.drive_views(db, [service.update_drive(db, user, drive_id, body)])[0]


@router.post("/drives/{drive_id}/status", response_model=DriveOut)
def status(drive_id: int, body: DriveStatusIn, user: User = Depends(_signed_in), db: Session = Depends(get_db)):
    return service.drive_views(db, [service.set_status(db, user, drive_id, body.status)])[0]


@router.delete("/drives/{drive_id}", status_code=204)
def delete(drive_id: int, user: User = Depends(_signed_in), db: Session = Depends(get_db)):
    service.delete_drive(db, user, drive_id)
    return Response(status_code=204)


@router.get("/drives/{drive_id}/export")
def drive_export(drive_id: int, user: User = Depends(_signed_in), db: Session = Depends(get_db)):
    content, filename = export.export(db, user, drive_id)
    return Response(content, media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                    headers={"Content-Disposition": f"attachment; filename*=UTF-8''{quote(filename)}"})


@router.get("/drives/{drive_id}/applications", response_model=list[ApplicationSummary])
def applications(drive_id: int, status: str | None = None, position: str | None = None, q: str | None = None,
                 coordinator: str | None = None, user: User = Depends(_signed_in), db: Session = Depends(get_db)):
    return service.list_applications(db, user, drive_id, status, position, q, coordinator)


@router.post("/applications/delete", status_code=204)
def delete_applications(body: DeleteApplicationsIn, user: User = Depends(_signed_in), db: Session = Depends(get_db)):
    service.delete_applications(db, user, body.application_ids)
    return Response(status_code=204)


@router.get("/applications/{application_id}", response_model=ApplicationDetail)
def application(application_id: int, user: User = Depends(_signed_in), db: Session = Depends(get_db)):
    return service.application_detail(db, user, application_id)


@router.put("/applications/{application_id}/preferences", response_model=ApplicationDetail)
def preferences(application_id: int, body: PreferencesIn, user: User = Depends(_signed_in), db: Session = Depends(get_db)):
    interviews.set_preferences(db, user, application_id, body)
    return service.application_detail(db, user, application_id)


@router.post("/applications/{application_id}/reviews", response_model=ApplicationDetail)
def review(application_id: int, body: ReviewIn, user: User = Depends(_signed_in), db: Session = Depends(get_db)):
    service.review(db, user, application_id, body)
    return service.application_detail(db, user, application_id)


@router.post("/applications/{application_id}/status", response_model=ApplicationDetail)
def change_status(application_id: int, body: StatusIn, user: User = Depends(_signed_in), db: Session = Depends(get_db)):
    service.change_status(db, user, application_id, body)
    return service.application_detail(db, user, application_id)


@router.post("/applications/{application_id}/interview", response_model=ApplicationDetail)
def interview(application_id: int, body: InterviewIn, user: User = Depends(_signed_in), db: Session = Depends(get_db)):
    service.schedule_interview(db, user, application_id, body)
    return service.application_detail(db, user, application_id)


@router.post("/applications/{application_id}/hire", response_model=ApplicationDetail)
def hire(application_id: int, body: HireIn, user: User = Depends(_signed_in), db: Session = Depends(get_db)):
    service.hire(db, user, application_id, body)
    return service.application_detail(db, user, application_id)


# ---------------------------------------------------------------- interviews: see interviews.py

@router.post("/coordinators", status_code=204)
def assign_coordinator(body: AssignCoordinatorIn, user: User = Depends(_signed_in), db: Session = Depends(get_db)):
    interviews.assign_coordinator(db, user, body)
    return Response(status_code=204)


@router.get("/people", response_model=list[PersonRef])
def people(q: str | None = None, limit: int = Query(8, ge=1, le=30), user: User = Depends(_signed_in),
           db: Session = Depends(get_db)):
    """Names to pick interviewers and coordinators from, for those who plan interviews."""
    interviews.ensure_sees_schedule(db, user)
    return [{"id": u.id, "full_name": u.full_name, "email": u.email} for u in org_service.people(db, q, limit)]


@router.get("/my-applicants", response_model=list[MyApplicant])
def my_applicants(user: User = Depends(_signed_in), db: Session = Depends(get_db)):
    return service.my_applicants(db, user)


@router.get("/applications/{application_id}/planner", response_model=PlannerOut)
def planner(application_id: int, round: int = 1, user: User = Depends(_signed_in), db: Session = Depends(get_db)):
    return interviews.planner(db, user, application_id, 2 if round == 2 else 1)


@router.post("/applications/{application_id}/rounds", response_model=ApplicationDetail)
def schedule_round(application_id: int, body: RoundIn, user: User = Depends(_signed_in), db: Session = Depends(get_db)):
    interviews.schedule_round(db, user, application_id, body)
    return service.application_detail(db, user, application_id)


@router.post("/rounds/{round_id}/result", response_model=ApplicationDetail)
def round_result(round_id: int, body: RoundResultIn, user: User = Depends(_signed_in), db: Session = Depends(get_db)):
    return service.application_detail(db, user, interviews.decide_round(db, user, round_id, body))


@router.put("/rounds/{round_id}/rating", response_model=ApplicationDetail)
def rate_round(round_id: int, body: RoundRatingIn, user: User = Depends(_signed_in), db: Session = Depends(get_db)):
    return service.application_detail(db, user, interviews.rate_round(db, user, round_id, body))


@router.post("/rounds/{round_id}/decider", response_model=ApplicationDetail)
def set_decider(round_id: int, body: DeciderIn, user: User = Depends(_signed_in), db: Session = Depends(get_db)):
    return service.application_detail(db, user, interviews.set_decider(db, user, round_id, body.user_id))


@router.post("/rounds/{round_id}/cancel", response_model=ApplicationDetail)
def cancel_round(round_id: int, user: User = Depends(_signed_in), db: Session = Depends(get_db)):
    return service.application_detail(db, user, interviews.cancel_round(db, user, round_id))


@router.post("/rounds/{round_id}/sit-in", response_model=ApplicationDetail)
def sit_in(round_id: int, user: User = Depends(_signed_in), db: Session = Depends(get_db)):
    return service.application_detail(db, user, interviews.sit_in(db, user, round_id))


@router.get("/group-planner", response_model=PlannerOut)
def new_group_planner(applications: str, round: int = 1, user: User = Depends(_signed_in), db: Session = Depends(get_db)):
    return interviews.new_group_planner(db, user, _ids(applications), 2 if round == 2 else 1)


@router.post("/groups", response_model=GroupOut, status_code=201)
def schedule_group(body: GroupIn, user: User = Depends(_signed_in), db: Session = Depends(get_db)):
    return interviews.group_detail(db, user, interviews.schedule_group(db, user, body))


@router.get("/groups/{key}", response_model=GroupOut)
def group(key: str, user: User = Depends(_signed_in), db: Session = Depends(get_db)):
    return interviews.group_detail(db, user, key)


@router.get("/groups/{key}/planner", response_model=PlannerOut)
def group_planner(key: str, user: User = Depends(_signed_in), db: Session = Depends(get_db)):
    return interviews.group_planner(db, user, key)


@router.put("/groups/{key}", response_model=GroupOut)
def move_group(key: str, body: RoundIn, user: User = Depends(_signed_in), db: Session = Depends(get_db)):
    interviews.move_group(db, user, key, body)
    return interviews.group_detail(db, user, key)


@router.post("/groups/{key}/cancel", status_code=204)
def cancel_group(key: str, user: User = Depends(_signed_in), db: Session = Depends(get_db)):
    interviews.cancel_group(db, user, key)
    return Response(status_code=204)


@router.get("/schedule", response_model=list[ScheduledRound])
def schedule(start: datetime, end: datetime, user: User = Depends(_signed_in), db: Session = Depends(get_db)):
    return interviews.schedule(db, user, start, end)


@router.get("/free-time", response_model=FreeTimeOut)
def free_time(start: datetime, end: datetime, users: str = "", applications: str = "",
              user: User = Depends(_signed_in), db: Session = Depends(get_db)):
    return interviews.free_time(db, user, start, end, _ids(users), _ids(applications))


@router.put("/free-time/me", status_code=204)
def set_my_free_time(body: FreeTimeIn, user: User = Depends(_signed_in), db: Session = Depends(get_db)):
    interviews.set_my_free_time(db, user, body)
    return Response(status_code=204)


@router.put("/applications/{application_id}/free-time", status_code=204)
def set_applicant_free_time(application_id: int, body: FreeTimeIn, user: User = Depends(_signed_in),
                            db: Session = Depends(get_db)):
    interviews.set_applicant_free_time(db, user, application_id, body)
    return Response(status_code=204)


# ---------------------------------------------------------------- public: no sign-in

@public.get("", response_model=list[PublicDriveCard])
def open_forms(db: Session = Depends(get_db)):
    return service.open_drives(db)


@public.get("/{slug}", response_model=PublicDriveOut)
def form(slug: str, db: Session = Depends(get_db)):
    return service.public_drive(db, slug)


@public.post("/{slug}/apply", response_model=ApplyOut, status_code=201)
def apply(slug: str, body: ApplyIn, db: Session = Depends(get_db)):
    return {"reference": service.apply(db, slug, body, client_ip.get())}


