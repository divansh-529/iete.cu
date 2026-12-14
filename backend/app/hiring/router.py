from fastapi import APIRouter, Depends, Response
from sqlalchemy.orm import Session

from app.auth.deps import require_in_service
from app.core.db import get_db
from app.core.request_context import client_ip
from app.hiring import service
from app.hiring.schemas import (AccessOut, ApplicationDetail, ApplicationSummary, ApplyIn, ApplyOut, DriveIn, DriveOut,
                                DriveStatusIn, HireIn, InterviewIn, PublicDriveCard, PublicDriveOut, ReviewIn, StatusIn)
from app.users.models import User

router = APIRouter(prefix="/api/hiring", tags=["hiring"])
public = APIRouter(prefix="/api/public/hiring", tags=["hiring"])

# Who designs forms and who reviews applicants goes by the position held (see service.py), not by grants.
_signed_in = require_in_service("org.view")


@router.get("/access", response_model=AccessOut)
def access(user: User = Depends(_signed_in), db: Session = Depends(get_db)):
    return service.access(db, user)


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


@router.get("/drives/{drive_id}/applications", response_model=list[ApplicationSummary])
def applications(drive_id: int, status: str | None = None, position: str | None = None, q: str | None = None,
                 user: User = Depends(_signed_in), db: Session = Depends(get_db)):
    return service.list_applications(db, user, drive_id, status, position, q)


@router.get("/applications/{application_id}", response_model=ApplicationDetail)
def application(application_id: int, user: User = Depends(_signed_in), db: Session = Depends(get_db)):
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


