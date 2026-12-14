"""Hiring: the leaders design a form, students apply through the public link, position holders review and hire."""
import pytest

from tests.conftest import Client
from tests.orgsetup import build_org, login, notifications
from app.main import app

FORM = {"title": "Core Team Hiring 2027", "intro": "Join the forum.", "positions": ["Graphic Designer", "Technical Team"],
        "questions": [
            {"id": "why", "label": "Why do you want to join?", "kind": "long"},
            {"id": "tool", "label": "Which tool do you use most?", "kind": "choice", "options": ["Figma", "Canva", "Other"]},
            {"id": "work", "label": "Portfolio link", "kind": "link", "required": False},
        ]}
APPLY = {"full_name": "Lavish  Kumar", "uid": "23bcs10234", "email": "Lavish@Gmail.com", "phone": "+91 98765 43210",
         "course": "BE CSE", "year": "2nd", "block": "c2", "positions": ["Graphic Designer"],
         "answers": {"why": "I love design.", "tool": "Figma", "work": "https://behance.net/lavish"}}


@pytest.fixture
def org(db, chair):
    return build_org(db, chair)


def _open_form(client):
    drive = client.post("/api/hiring/drives", json=FORM)
    assert drive.status_code == 201, drive.text
    r = client.post(f"/api/hiring/drives/{drive.json()['id']}/status", json={"status": "open"})
    assert r.status_code == 200, r.text
    return r.json()


def test_apply_review_interview_hire(make_client, org):
    chair, lead, member = (login(make_client, u) for u in (org.chair, org.ops_lead, org.ops_member))
    drive = _open_form(chair)

    public = Client(app)                                              # a student with no account
    assert [d["slug"] for d in public.get("/api/public/hiring").json()] == [drive["slug"]]
    form = public.get(f"/api/public/hiring/{drive['slug']}").json()
    assert form["open"] and [q["id"] for q in form["questions"]] == ["why", "tool", "work"]
    r = public.post(f"/api/public/hiring/{drive['slug']}/apply", json=APPLY)
    assert r.status_code == 201, r.text
    assert r.json()["reference"].startswith("ISF")
    again = public.post(f"/api/public/hiring/{drive['slug']}/apply", json={**APPLY, "email": "other@gmail.com"})
    assert again.json()["error"]["code"] == "ALREADY_APPLIED"   # same UID

    # A position holder sees the card; a member with no position doesn't.
    assert member.get("/api/hiring/drives").status_code == 403
    cards = lead.get(f"/api/hiring/drives/{drive['id']}/applications").json()
    assert len(cards) == 1
    card = cards[0]
    assert (card["full_name"], card["uid"], card["email"], card["phone"]) == ("Lavish Kumar", "23BCS10234", "lavish@gmail.com", "9876543210")
    assert card["block"] == "C2"
    assert lead.get(f"/api/hiring/drives/{drive['id']}/applications?position=Technical Team").json() == []
    assert len(lead.get(f"/api/hiring/drives/{drive['id']}/applications?q=lavish").json()) == 1

    app_id = card["id"]
    r = lead.post(f"/api/hiring/applications/{app_id}/reviews", json={"note": "Strong portfolio", "rating": 4})
    assert r.status_code == 200 and r.json()["rating"] == 4
    r = lead.post(f"/api/hiring/applications/{app_id}/interview",
                  json={"at": "2027-01-10T10:00:00+05:30", "place": "C1 Seminar Hall", "interviewer_id": org.vc.id})
    assert r.json()["status"] == "interview" and r.json()["interviewer"]["id"] == org.vc.id
    assert notifications(login(make_client, org.vc), "hiring.interview")
    assert lead.post(f"/api/hiring/applications/{app_id}/hire", json={"department_id": org.ops.id}).status_code == 409
    r = lead.post(f"/api/hiring/applications/{app_id}/status", json={"status": "selected"})
    assert r.json()["can_hire"]
    r = lead.post(f"/api/hiring/applications/{app_id}/hire", json={"department_id": org.ops.id})
    assert r.status_code == 200, r.text
    hired = r.json()
    assert hired["status"] == "hired" and hired["proposal_id"]
    assert [n["kind"] for n in hired["notes"]] == ["review", "interview", "status", "hired"]
    proposals = chair.get("/api/member-proposals?status=pending").json()
    assert [p["person"]["email"] for p in proposals] == ["lavish@gmail.com"]
    assert lead.post(f"/api/hiring/applications/{app_id}/status", json={"status": "rejected"}).status_code == 409


def test_only_chair_and_vice_chair_design_forms(make_client, org):
    vc, lead = login(make_client, org.vc), login(make_client, org.ops_lead)
    assert lead.post("/api/hiring/drives", json=FORM).status_code == 403
    drive = _open_form(vc)
    assert lead.get("/api/hiring/access").json() == {"can_manage": False, "can_review": True}
    assert lead.post(f"/api/hiring/drives/{drive['id']}/status", json={"status": "closed"}).status_code == 403
    bad = {**FORM, "questions": [{"id": "x", "label": "Pick one", "kind": "choice", "options": ["Only"]}]}
    assert vc.put(f"/api/hiring/drives/{drive['id']}", json=bad).json()["error"]["code"] == "OPTIONS_REQUIRED"


def test_public_form_checks(make_client, org):
    chair = login(make_client, org.chair)
    drive = chair.post("/api/hiring/drives", json=FORM).json()
    public = Client(app)
    assert public.get(f"/api/public/hiring/{drive['slug']}").status_code == 404           # still a draft
    chair.post(f"/api/hiring/drives/{drive['id']}/status", json={"status": "open"})
    url = f"/api/public/hiring/{drive['slug']}/apply"
    assert public.post(url, json={**APPLY, "answers": {"tool": "Figma"}}).json()["error"]["code"] == "ANSWER_REQUIRED"
    assert public.post(url, json={**APPLY, "answers": {**APPLY["answers"], "tool": "Paint"}}).status_code == 422
    assert public.post(url, json={**APPLY, "phone": "12345"}).json()["error"]["code"] == "INVALID_PHONE"
    assert public.post(url, json={**APPLY, "positions": ["Chef"]}).status_code == 422
    assert public.post(url, json={**APPLY, "website": "spam"}).status_code == 201           # a bot: nothing kept
    assert chair.get(f"/api/hiring/drives/{drive['id']}").json()["counts"]["total"] == 0
    chair.post(f"/api/hiring/drives/{drive['id']}/status", json={"status": "closed"})
    assert public.get(f"/api/public/hiring/{drive['slug']}").json()["open"] is False
    assert public.post(url, json=APPLY).json()["error"]["code"] == "CLOSED"
