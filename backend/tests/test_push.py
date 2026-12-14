"""Push notifications to phones: devices subscribe, and each notification is pushed after commit."""
import json

import pytest
from pywebpush import WebPushException

from app.core.config import settings
from app.notifications import push
from app.notifications.models import PushSubscription
from app.notifications.service import notify
from app.notifications.vapid import make
from tests.conftest import make_user

SUB = {"endpoint": "https://fcm.googleapis.com/fcm/send/abc123", "p256dh": "B" * 87, "auth": "A" * 22}


@pytest.fixture
def sent(monkeypatch):
    public, private = make()
    monkeypatch.setattr(settings, "vapid_public_key", public)
    monkeypatch.setattr(settings, "vapid_private_key", private)
    monkeypatch.setattr(push, "run", lambda job: job())          # send at once, not on a thread
    out = []

    def fake(subscription_info, data, **kw):
        out.append((subscription_info["endpoint"], json.loads(data)))
    monkeypatch.setattr("pywebpush.webpush", fake)
    return out


def test_subscribe_test_and_unsubscribe(client, db, sent):
    make_user(db, "a@ietecu.in")
    client.login("a@ietecu.in")
    assert client.get("/api/push/key").json()["devices"] == 0
    assert client.post("/api/push/subscribe", json=SUB).status_code == 204
    assert client.post("/api/push/subscribe", json=SUB).status_code == 204          # the same phone again
    assert client.get("/api/push/key").json() == {"key": push.public_key(), "devices": 1}
    assert client.post("/api/push/test").status_code == 204
    assert sent == [(SUB["endpoint"], {"kind": "push.test", "payload": {"name": "A"}})]
    assert client.post("/api/push/unsubscribe", json={"endpoint": SUB["endpoint"]}).status_code == 204
    assert client.get("/api/push/key").json()["devices"] == 0


def test_notify_pushes_after_commit_only(db, sent):
    actor, other = make_user(db, "actor@ietecu.in"), make_user(db, "other@ietecu.in")
    for user, n in ((actor, 1), (other, 2), (other, 3)):
        db.add(PushSubscription(user_id=user.id, endpoint=f"https://push.example/{n}", p256dh="x" * 20, auth="y" * 8))
    db.commit()
    notify(db, [actor.id, other.id], "task.assigned", {"title": "Poster"}, actor.id)
    assert sent == []                       # nothing until the commit
    db.commit()
    assert sorted(e for e, _ in sent) == ["https://push.example/2", "https://push.example/3"]   # never the actor
    sent.clear()
    notify(db, [other.id], "task.assigned", {"title": "Banner"})
    db.rollback()
    db.commit()
    assert sent == []


def test_gone_subscription_is_removed(db, sent, monkeypatch):
    user = make_user(db, "u@ietecu.in")
    db.add(PushSubscription(user_id=user.id, endpoint="https://push.example/old", p256dh="x" * 20, auth="y" * 8))
    db.commit()

    class Gone:
        status_code = 410

    def fail(**kw):
        raise WebPushException("gone", response=Gone())
    monkeypatch.setattr("pywebpush.webpush", fail)
    notify(db, [user.id], "task.assigned", {"title": "Poster"})
    db.commit()
    db.expire_all()
    assert db.query(PushSubscription).count() == 0


def test_push_off_without_keys(db, monkeypatch):
    monkeypatch.setattr(settings, "vapid_private_key", "")
    user = make_user(db, "v@ietecu.in")
    notify(db, [user.id], "task.assigned", {"title": "Poster"})
    assert push.QUEUE not in db.info
    db.commit()


def test_keys_survive_how_they_were_pasted(monkeypatch):
    public, private = make()
    for priv_setting, pub_setting in ((private, ""), (f"IETE_VAPID_PRIVATE_KEY={private}", f"IETE_VAPID_PUBLIC_KEY={public}"),
                                      (f' "{private}"' + chr(10), "junk"), (public, private)):          # the last two are swapped
        monkeypatch.setattr(settings, "vapid_private_key", priv_setting)
        monkeypatch.setattr(settings, "vapid_public_key", pub_setting)
        assert push.keys() == (private, public), (priv_setting, pub_setting)
    monkeypatch.setattr(settings, "vapid_private_key", "not-a-key")
    monkeypatch.setattr(settings, "vapid_public_key", "")
    assert push.enabled() is False
