from datetime import datetime

from fastapi import APIRouter, Depends, Query, Request
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy.orm import Session

from app.auth.deps import current_user
from app.core.config import settings
from app.core.db import get_db
from app.notifications import push, service
from app.users.models import User

router = APIRouter(prefix="/api/notifications", tags=["notifications"])
push_router = APIRouter(prefix="/api/push", tags=["notifications"])


class NotificationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    kind: str
    payload: dict
    read_at: datetime | None
    created_at: datetime


class NotificationPage(BaseModel):
    items: list[NotificationOut]
    unread: int


class MarkReadIn(BaseModel):
    ids: list[int] | None = None     # None = all


@router.get("", response_model=NotificationPage)
def my_notifications(limit: int = Query(30, ge=1, le=100), user: User = Depends(current_user),
                     db: Session = Depends(get_db)):
    items, unread = service.list_for(db, user.id, limit)
    return {"items": items, "unread": unread}


@router.post("/read", status_code=204)
def mark_read(body: MarkReadIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    service.mark_read(db, user.id, body.ids)


class PushKeyOut(BaseModel):
    key: str | None          # None: push isn't set up on this server
    devices: int


class SubscribeIn(BaseModel):
    endpoint: str = Field(min_length=10, max_length=1000)
    p256dh: str = Field(min_length=10, max_length=300)
    auth: str = Field(min_length=4, max_length=100)


class UnsubscribeIn(BaseModel):
    endpoint: str = Field(max_length=1000)


@push_router.get("/key", response_model=PushKeyOut)
def push_key(user: User = Depends(current_user), db: Session = Depends(get_db)):
    return {"key": settings.vapid_public_key if push.enabled() else None, "devices": push.devices(db, user.id)}


@push_router.post("/subscribe", status_code=204)
def subscribe(body: SubscribeIn, request: Request, user: User = Depends(current_user), db: Session = Depends(get_db)):
    push.subscribe(db, user.id, body.endpoint, body.p256dh, body.auth, request.headers.get("user-agent"))


@push_router.post("/unsubscribe", status_code=204)
def unsubscribe(body: UnsubscribeIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    push.unsubscribe(db, user.id, body.endpoint)


@push_router.post("/test", status_code=204)
def test(user: User = Depends(current_user), db: Session = Depends(get_db)):
    """A notification to the person's own phones, to check it works."""
    service.notify(db, [user.id], "push.test", {"name": user.full_name})
    db.commit()
