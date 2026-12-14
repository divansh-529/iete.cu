"""Phone and desktop notifications through Web Push (the Android app and installed web app).

notify() queues a push on the session next to each notification row. Once that session commits,
the pushes go out on a background thread, so the request doesn't wait for them; if it rolls back,
nothing is sent. Each push carries {kind, payload}, and the service worker writes the same text
the portal's notification list shows (frontend/src/features/notifications/describe.ts).
Without VAPID keys (tests, local runs) push is off and nothing else changes.
"""
import json
import logging
from concurrent.futures import ThreadPoolExecutor

from sqlalchemy import delete, event, select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.time import utcnow
from app.notifications.models import PushSubscription

log = logging.getLogger(__name__)
QUEUE = "push_queue"
_pool = ThreadPoolExecutor(max_workers=2, thread_name_prefix="push")


def enabled() -> bool:
    return bool(settings.vapid_public_key and settings.vapid_private_key)


def queue(db: Session, user_ids, kind: str, payload: dict) -> None:
    if enabled():
        db.info.setdefault(QUEUE, []).extend((uid, kind, payload) for uid in user_ids)


def run(job) -> None:
    """Where the pushes run; tests replace this to run them at once."""
    _pool.submit(job)


@event.listens_for(Session, "after_commit")
def _after_commit(db: Session) -> None:
    items = db.info.pop(QUEUE, None)
    if items:
        run(lambda: deliver(items))


@event.listens_for(Session, "after_rollback")
def _after_rollback(db: Session) -> None:
    db.info.pop(QUEUE, None)


def _send(sub: PushSubscription, data: dict) -> bool:
    """False when the push service says this subscription is gone."""
    from pywebpush import WebPushException, webpush

    try:
        webpush(subscription_info={"endpoint": sub.endpoint, "keys": {"p256dh": sub.p256dh, "auth": sub.auth}},
                data=json.dumps(data), vapid_private_key=settings.vapid_private_key,
                vapid_claims={"sub": settings.vapid_subject}, ttl=86_400, timeout=10)
        return True
    except WebPushException as e:
        status = getattr(e.response, "status_code", None)
        if status in (404, 410):
            return False
        log.warning("push to user %s failed: %s", sub.user_id, e)
        return True
    except Exception as e:  # noqa: BLE001 - a push must never break anything else
        log.warning("push to user %s failed: %s", sub.user_id, e)
        return True


def deliver(items: list[tuple[int, str, dict]]) -> None:
    from app.core.db import SessionLocal

    try:
        with SessionLocal() as db:
            ids = {uid for uid, _, _ in items}
            subs = list(db.scalars(select(PushSubscription).where(PushSubscription.user_id.in_(ids))))
            gone = []
            for uid, kind, payload in items:
                for sub in (s for s in subs if s.user_id == uid):
                    if _send(sub, {"kind": kind, "payload": payload}):
                        sub.last_used_at = utcnow()
                    else:
                        gone.append(sub.id)
            if gone:
                db.execute(delete(PushSubscription).where(PushSubscription.id.in_(gone)))
            db.commit()
    except Exception:  # noqa: BLE001
        log.exception("sending pushes failed")


# ---------------------------------------------------------------- devices

def subscribe(db: Session, user_id: int, endpoint: str, p256dh: str, auth: str, user_agent: str | None) -> None:
    sub = db.scalar(select(PushSubscription).where(PushSubscription.endpoint == endpoint))
    if sub is None:
        sub = PushSubscription(endpoint=endpoint)
        db.add(sub)
    sub.user_id, sub.p256dh, sub.auth, sub.user_agent = user_id, p256dh, auth, (user_agent or "")[:300] or None
    db.commit()


def unsubscribe(db: Session, user_id: int, endpoint: str) -> None:
    db.execute(delete(PushSubscription).where(PushSubscription.endpoint == endpoint, PushSubscription.user_id == user_id))
    db.commit()


def devices(db: Session, user_id: int) -> int:
    return len(db.scalars(select(PushSubscription.id).where(PushSubscription.user_id == user_id)).all())
