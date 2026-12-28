"""Hiring: the leaders design a form, students apply through the public link, position holders review and hire."""
import io
from datetime import date

import pytest
from openpyxl import load_workbook
from sqlalchemy import update

from app.hiring.models import InterviewRound
from app.org.models import Position, PositionAssignment
from tests.conftest import Client, make_user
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
    assert lead.post(f"/api/hiring/applications/{app_id}/status", json={"status": "selected"}).status_code == 403   # leaders only
    r = chair.post(f"/api/hiring/applications/{app_id}/status", json={"status": "selected"})
    assert r.json()["can_select"] and lead.get(f"/api/hiring/applications/{app_id}").json()["can_hire"]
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
    assert lead.get("/api/hiring/access").json() == {"can_manage": False, "can_review": True, "can_assign": False, "can_delete": False, "can_export": False, "can_grant": False, "is_coordinator": False}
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


def test_coordinator_two_rounds_and_free_time(make_client, org):
    chair = login(make_client, org.chair)
    drive = chair.post("/api/hiring/drives", json={**FORM, "positions": ["Graphic Designer", "Operations Volunteer"]}).json()
    chair.post(f"/api/hiring/drives/{drive['id']}/status", json={"status": "open"})
    public = Client(app)
    url = f"/api/public/hiring/{drive['slug']}/apply"
    assert public.post(url, json={**APPLY, "positions": ["Operations Volunteer"]}).status_code == 201
    assert public.post(url, json={**APPLY, "uid": "23BCS99999", "email": "ravi@gmail.com", "full_name": "Ravi Singh"}).status_code == 201
    lavish, ravi = sorted(chair.get(f"/api/hiring/drives/{drive['id']}/applications").json(), key=lambda a: a["id"])

    # The Chairperson makes a member with no position the coordinator of both; the member is told.
    coordinator = login(make_client, org.ops_member)
    assert coordinator.get("/api/auth/me").json()["can_review_hiring"] is False
    lead = login(make_client, org.ops_lead)
    assert lead.post("/api/hiring/coordinators", json={"application_ids": [lavish["id"]], "coordinator_id": org.ops_member.id}).status_code == 403
    r = chair.post("/api/hiring/coordinators", json={"application_ids": [lavish["id"], ravi["id"]], "coordinator_id": org.ops_member.id})
    assert r.status_code == 204, r.text
    assert notifications(coordinator, "hiring.coordinator")[0]["payload"]["count"] == 2
    assert coordinator.get("/api/auth/me").json()["can_review_hiring"] is True
    assert coordinator.get("/api/hiring/access").json()["is_coordinator"] is True
    mine = coordinator.get("/api/hiring/my-applicants").json()
    assert {a["id"] for a in mine} == {lavish["id"], ravi["id"]} and mine[0]["coordinator"]["id"] == org.ops_member.id
    assert coordinator.get(f"/api/hiring/drives/{drive['id']}/applications").status_code == 403     # only their own
    detail = coordinator.get(f"/api/hiring/applications/{lavish['id']}").json()
    assert detail["can_schedule"] and not detail["can_assign_coordinator"]
    assert coordinator.post(f"/api/hiring/applications/{lavish['id']}/status", json={"status": "selected"}).status_code == 403

    assert [p["id"] for p in coordinator.get("/api/hiring/people?q=secretary").json()] == [org.secretary.id]
    assert login(make_client, org.tech_member).get("/api/hiring/people?q=a").status_code == 403

    # Round 1: the Operations Lead (the team applied for) and the Secretary.
    plan = coordinator.get(f"/api/hiring/applications/{lavish['id']}/planner?round=1").json()
    assert [p["id"] for p in plan["panel"]] == [org.ops_lead.id, org.secretary.id]
    assert plan["panel"][1]["role"] == "Secretary"
    window = {"start": "2027-01-10T00:00:00+05:30", "end": "2027-01-11T00:00:00+05:30"}
    secretary = login(make_client, org.secretary)
    r = secretary.put("/api/hiring/free-time/me", json={**window, "slots": [{"start": "2027-01-10T10:00:00+05:30", "end": "2027-01-10T12:00:00+05:30"}]})
    assert r.status_code == 204, r.text
    r = coordinator.put(f"/api/hiring/applications/{lavish['id']}/free-time",
                        json={**window, "slots": [{"start": "2027-01-10T11:00:00+05:30", "end": "2027-01-10T13:00:00+05:30"}]})
    assert r.status_code == 204, r.text
    free = coordinator.get(f"/api/hiring/free-time?start=2027-01-10T00:00:00%2B05:30&end=2027-01-11T00:00:00%2B05:30"
                           f"&users={org.secretary.id},{org.ops_lead.id}&applications={lavish['id']}").json()
    assert len(free["users"][str(org.secretary.id)]["slots"]) == 1 and len(free["applicants"][str(lavish["id"])]["slots"]) == 1
    assert free["users"][str(org.ops_lead.id)]["slots"] == []

    at = {"starts_at": "2027-01-10T11:00:00+05:30", "ends_at": "2027-01-10T11:30:00+05:30", "place": "C1 Seminar Hall"}
    panel = [org.ops_lead.id, org.secretary.id]
    second = coordinator.post(f"/api/hiring/applications/{lavish['id']}/rounds", json={**at, "round": 2, "panel": [org.vc.id]})
    assert second.json()["error"]["code"] == "ROUND_ONE_FIRST"
    r = coordinator.post(f"/api/hiring/applications/{lavish['id']}/rounds", json={**at, "round": 1, "panel": panel})
    assert r.status_code == 200, r.text
    assert r.json()["status"] == "interview" and r.json()["interview_rounds"][0]["status"] == "scheduled"
    assert notifications(lead, "hiring.round") and notifications(secretary, "hiring.round")
    clash = coordinator.post(f"/api/hiring/applications/{ravi['id']}/rounds", json={**at, "round": 1, "panel": [org.secretary.id]})
    assert clash.json()["error"]["code"] == "CLASH"
    assert free_busy(coordinator, org.secretary.id) == 1

    # Everyone who interviews sees the schedule; a member who doesn't, doesn't.
    span = "start=2027-01-01T00:00:00%2B05:30&end=2027-01-31T00:00:00%2B05:30"
    assert [s["name"] for s in lead.get(f"/api/hiring/schedule?{span}").json()] == ["Lavish Kumar"]
    assert login(make_client, org.tech_member).get(f"/api/hiring/schedule?{span}").status_code == 403

    # The Secretary, on the panel, passes Lavish; round 2 is with the Chairperson and Vice Chairperson.
    round1 = r.json()["interview_rounds"][0]["id"]
    assert login(make_client, org.tech_member).post(f"/api/hiring/rounds/{round1}/result", json={"result": "passed"}).status_code == 403
    r = secretary.post(f"/api/hiring/rounds/{round1}/result", json={"result": "passed", "note": "Confident"})
    assert r.status_code == 200 and r.json()["status"] == "interview"
    assert notifications(coordinator, "hiring.round_result")
    plan = coordinator.get(f"/api/hiring/applications/{lavish['id']}/planner?round=2").json()
    assert [p["id"] for p in plan["panel"]] == [org.chair.id, org.vc.id]
    r = coordinator.post(f"/api/hiring/applications/{lavish['id']}/rounds",
                         json={**at, "starts_at": "2027-01-12T15:00:00+05:30", "ends_at": "2027-01-12T15:20:00+05:30",
                               "round": 2, "panel": [org.chair.id, org.vc.id]})
    assert r.status_code == 200, r.text
    round2 = [x for x in r.json()["interview_rounds"] if x["round"] == 2][0]["id"]
    assert secretary.post(f"/api/hiring/rounds/{round1}/result", json={"result": "failed"}).json()["error"]["code"] == "ALREADY_DECIDED"
    r = chair.post(f"/api/hiring/rounds/{round2}/result", json={"result": "passed"})
    assert r.json()["status"] == "selected"

    # Ravi: scheduled, then cancelled.
    r = coordinator.post(f"/api/hiring/applications/{ravi['id']}/rounds", json={**at, "round": 1, "panel": [org.secretary.id]})
    assert r.status_code == 200, r.text
    r = coordinator.post(f"/api/hiring/rounds/{r.json()['interview_rounds'][0]['id']}/cancel")
    assert r.status_code == 200 and r.json()["interview_rounds"] == []
    assert notifications(secretary, "hiring.round_cancelled")


def free_busy(client, user_id):
    r = client.get(f"/api/hiring/free-time?start=2027-01-10T00:00:00%2B05:30&end=2027-01-11T00:00:00%2B05:30&users={user_id}")
    return len(r.json()["users"][str(user_id)]["busy"])


def _joint_secretary(db, org):
    pos = Position(title="Joint Secretary", is_lead=True)
    db.add(pos)
    db.flush()
    js = make_user(db, "jointsec@ietecu.in")
    db.add(PositionAssignment(user_id=js.id, position_id=pos.id, valid_from=date.today(), start_reason="appointed",
                              assigned_by=org.chair.id))
    db.commit()
    return js


def test_ratings_and_the_person_in_charge(make_client, org, db):
    js_user = _joint_secretary(db, org)
    chair, vc, secretary, js, lead, coordinator, outsider = (login(make_client, u) for u in (
        org.chair, org.vc, org.secretary, js_user, org.ops_lead, org.ops_member, org.tech_member))
    drive = _open_form(chair)
    Client(app).post(f"/api/public/hiring/{drive['slug']}/apply", json=APPLY)
    app_id = chair.get(f"/api/hiring/drives/{drive['id']}/applications").json()[0]["id"]
    chair.post("/api/hiring/coordinators", json={"application_ids": [app_id], "coordinator_id": org.ops_member.id})
    url = f"/api/hiring/applications/{app_id}"
    at = {"round": 1, "starts_at": "2027-01-10T11:00:00+05:30", "ends_at": "2027-01-10T11:20:00+05:30", "place": "C1 Seminar Hall"}
    panel = [org.ops_lead.id, js_user.id, org.secretary.id]

    def one(client, n=1):
        return next(x for x in client.get(url).json()["interview_rounds"] if x["round"] == n)

    # The Joint Secretary can't schedule a round without the Secretary to end up in charge of it.
    assert js.post(f"{url}/rounds", json={**at, "panel": [org.ops_lead.id, js_user.id]}).status_code == 403
    assert coordinator.post(f"{url}/rounds", json={**at, "panel": [org.ops_lead.id]}).json()["error"]["code"] == "DECIDER_REQUIRED"
    assert coordinator.post(f"{url}/rounds", json={**at, "panel": panel, "decider_id": org.vc.id}).json()["error"]["code"] == "DECIDER_NOT_ON_PANEL"
    r = coordinator.post(f"{url}/rounds", json={**at, "panel": panel})
    assert r.status_code == 200, r.text
    rid = r.json()["interview_rounds"][0]["id"]
    assert one(chair)["decider"]["id"] == org.secretary.id                    # the Secretary unless someone else is chosen
    assert notifications(secretary, "hiring.round")[0]["payload"]["in_charge"] is True
    assert "in_charge" not in notifications(lead, "hiring.round")[0]["payload"]
    assert js.post(f"{url}/rounds", json={**at, "panel": [org.ops_lead.id, js_user.id]}).status_code == 403

    # Each interviewer rates out of 10 with remarks.
    rate = f"/api/hiring/rounds/{rid}/rating"
    assert lead.put(rate, json={"rating": 11, "remarks": "Great"}).status_code == 422
    assert lead.put(rate, json={"rating": 0, "remarks": "Great"}).status_code == 422
    assert lead.put(rate, json={"rating": 7, "remarks": "  "}).json()["error"]["code"] == "REMARKS_REQUIRED"
    assert vc.put(rate, json={"rating": 7, "remarks": "Not on the panel"}).status_code == 403
    assert lead.put(rate, json={"rating": 6, "remarks": "LEAD-REMARK first"}).status_code == 200
    assert lead.put(rate, json={"rating": 7, "remarks": "LEAD-REMARK"}).status_code == 200
    assert js.put(rate, json={"rating": 8, "remarks": "JS-REMARK"}).status_code == 200
    assert not notifications(secretary, "hiring.round_rated")
    assert secretary.put(rate, json={"rating": 9, "remarks": "SEC-REMARK"}).status_code == 200

    # Others see their own and how many are in; the person in charge and the leaders see all, the Secretary's too.
    span = "start=2027-01-01T00:00:00%2B05:30&end=2027-01-31T00:00:00%2B05:30"
    for client, own in ((lead, "LEAD-REMARK"), (js, "JS-REMARK"), (coordinator, None)):
        view = one(client)
        assert view["ratings"] is None and view["average"] is None and len(view["rated_by"]) == 3
        for body in (client.get(url).text, client.get(f"/api/hiring/schedule?{span}").text):
            assert [w for w in ("LEAD-REMARK", "JS-REMARK", "SEC-REMARK") if w in body] == ([own] if own else [])
    for client in (chair, vc, secretary):
        view = one(client)
        assert {x["person"]["id"]: x["rating"] for x in view["ratings"]} == {org.ops_lead.id: 7, js_user.id: 8, org.secretary.id: 9}
        assert view["average"] == 8.0

    # Only the person in charge decides, and the buttons for the rest don't get round it.
    result = f"/api/hiring/rounds/{rid}/result"
    for client in (lead, js, coordinator, chair, vc):
        assert not one(client)["can_decide"] and client.post(result, json={"result": "passed"}).status_code == 403
    for client in (lead, js, secretary):
        assert not client.get(url).json()["can_change_status"]
        for status in ("selected", "rejected", "shortlisted"):
            assert client.post(f"{url}/status", json={"status": status}).status_code == 403

    # The Secretary is away: the coordinator hands the charge to the Joint Secretary.
    charge = f"/api/hiring/rounds/{rid}/decider"
    for client in (lead, js, secretary, outsider):
        assert client.post(charge, json={"user_id": js_user.id}).status_code == 403
    assert coordinator.post(charge, json={"user_id": org.vc.id}).status_code == 422
    assert coordinator.post(charge, json={"user_id": js_user.id}).status_code == 200
    assert notifications(js, "hiring.round_charge")
    assert one(js)["can_decide"] and len(one(js)["ratings"]) == 3
    assert len(one(secretary)["ratings"]) == 3 and secretary.post(result, json={"result": "passed"}).status_code == 403
    assert js.post(result, json={"result": "passed"}).json()["status"] == "interview"
    assert lead.put(rate, json={"rating": 1, "remarks": "Too late"}).json()["error"]["code"] == "ALREADY_DECIDED"
    assert coordinator.post(charge, json={"user_id": org.secretary.id}).json()["error"]["code"] == "ALREADY_DECIDED"

    # Round 2: the Chairperson is in charge by default. A round from before this existed works the same.
    late = {**at, "round": 2, "starts_at": "2027-01-12T11:00:00+05:30", "ends_at": "2027-01-12T11:20:00+05:30"}
    assert coordinator.post(f"{url}/rounds", json={**late, "panel": [org.vc.id, org.chair.id]}).status_code == 200
    second = one(chair, 2)
    assert second["decider"]["id"] == org.chair.id
    db.execute(update(InterviewRound).where(InterviewRound.id == second["id"]).values(decider_id=None))
    db.commit()
    assert one(chair, 2)["can_decide"] and not one(vc, 2)["can_decide"]
    vc.put(f"/api/hiring/rounds/{second['id']}/rating", json={"rating": 10, "remarks": "VC-REMARK"})
    chair.put(f"/api/hiring/rounds/{second['id']}/rating", json={"rating": 9, "remarks": "CHAIR-REMARK"})
    assert "CHAIR-REMARK" in vc.get(url).text and "VC-REMARK" not in js.get(url).text
    assert chair.post(f"/api/hiring/rounds/{second['id']}/result", json={"result": "passed"}).json()["status"] == "selected"


def test_an_interviewer_without_a_position_can_open_and_rate(make_client, org):
    chair, member = login(make_client, org.chair), login(make_client, org.tech_member)
    drive = _open_form(chair)
    Client(app).post(f"/api/public/hiring/{drive['slug']}/apply", json=APPLY)
    app_id = chair.get(f"/api/hiring/drives/{drive['id']}/applications").json()[0]["id"]
    assert member.get(f"/api/hiring/applications/{app_id}").status_code == 403
    r = chair.post(f"/api/hiring/applications/{app_id}/rounds", json={
        "round": 1, "starts_at": "2027-01-10T11:00:00+05:30", "ends_at": "2027-01-10T11:20:00+05:30", "place": "C1",
        "panel": [org.tech_member.id, org.ops_lead.id], "decider_id": org.ops_lead.id})
    assert r.status_code == 200, r.text
    r = member.put(f"/api/hiring/rounds/{r.json()['interview_rounds'][0]['id']}/rating", json={"rating": 5, "remarks": "Fine"})
    assert r.status_code == 200 and r.json()["interview_rounds"][0]["my_rating"] == {"rating": 5, "remarks": "Fine"}


def _apply_many(drive, names, positions):
    for i, name in enumerate(names):
        r = Client(app).post(f"/api/public/hiring/{drive['slug']}/apply", json={
            **APPLY, "full_name": name, "uid": f"23BCS{name.upper()}", "email": f"{name.lower()}@gmail.com", "positions": positions})
        assert r.status_code == 201, r.text


def _ids_by_name(client, drive):
    return {a["full_name"]: a["id"] for a in client.get(f"/api/hiring/drives/{drive['id']}/applications").json()}


SLOT = {"round": 1, "starts_at": "2027-01-10T11:00:00+05:30", "ends_at": "2027-01-10T11:20:00+05:30", "place": "C1 Seminar Hall"}


def test_group_interview(make_client, org, db):
    js_user = _joint_secretary(db, org)
    chair, vc, secretary, js, lead, coordinator = (login(make_client, u) for u in (
        org.chair, org.vc, org.secretary, js_user, org.ops_lead, org.ops_member))
    drive = _open_form(chair)
    _apply_many(drive, ["Asha", "Bilal", "Chetan", "Divya", "Esha", "Farhan"], ["Graphic Designer", "Technical Team"])
    _apply_many(drive, ["Gauri", "Harsh"], ["Graphic Designer"])
    _apply_many(drive, ["Ishan"], ["Technical Team"])
    ids = _ids_by_name(chair, drive)
    six = [ids[n] for n in ("Asha", "Bilal", "Chetan", "Divya", "Esha", "Farhan")]
    chair.post("/api/hiring/coordinators", json={"application_ids": [*six, ids["Gauri"], ids["Ishan"]], "coordinator_id": org.ops_member.id})
    body = {**SLOT, "panel": [org.ops_lead.id, org.secretary.id]}

    def group(client, **extra):
        return client.post("/api/hiring/groups", json={**body, "application_ids": six, **extra})

    # Who can be in a group together; nothing is saved when someone can't.
    assert group(coordinator, application_ids=[*six, ids["Gauri"]]).json()["error"]["code"] == "GROUP_SIZE"
    assert group(coordinator, application_ids=six[:1]).json()["error"]["code"] == "GROUP_SIZE"
    assert group(coordinator, application_ids=[six[0], ids["Gauri"], ids["Ishan"]]).json()["error"]["code"] == "DIFFERENT_POSITIONS"
    assert group(coordinator, application_ids=[six[0], ids["Harsh"]]).status_code == 403          # not their applicant
    assert group(lead).status_code == 403
    other = _open_form(chair)
    _apply_many(other, ["Asha"], ["Graphic Designer"])
    assert group(chair, application_ids=[six[0], _ids_by_name(chair, other)["Asha"]]).json()["error"]["code"] == "DIFFERENT_FORMS"
    assert group(coordinator, round=2).json()["error"]["code"] == "ROUND_ONE_FIRST"
    assert chair.get(f"/api/hiring/applications/{six[0]}").json()["interview_rounds"] == []

    plan = coordinator.get(f"/api/hiring/group-planner?applications={','.join(map(str, six))}&round=1").json()
    assert len(plan["applicants"]) == 6 and plan["positions"] == ["Graphic Designer", "Technical Team"]
    r = group(coordinator)
    assert r.status_code == 201, r.text
    g, key = r.json(), r.json()["key"]
    url = f"/api/hiring/groups/{key}"
    assert len(g["students"]) == 6 and g["current"]["decider"]["id"] == org.secretary.id and g["current"]["group_size"] == 6
    told = notifications(lead, "hiring.round")
    assert len(told) == 1 and told[0]["payload"]["count"] == 6 and told[0]["payload"]["group"] == key
    assert group(coordinator).json()["error"]["code"] == "ALREADY_SCHEDULED"
    free = coordinator.get(f"/api/hiring/free-time?start=2027-01-10T00:00:00%2B05:30&end=2027-01-11T00:00:00%2B05:30"
                           f"&users={org.secretary.id}&applications={six[0]},{six[1]}").json()
    assert len(free["users"][str(org.secretary.id)]["busy"]) == 1 and len(free["applicants"]) == 2

    # Another group at the same time needs different interviewers.
    second = {**body, "application_ids": [ids["Gauri"], ids["Harsh"]]}
    assert chair.post("/api/hiring/groups", json={**second, "panel": [org.vc.id, org.secretary.id]}).json()["error"]["code"] == "CLASH"
    r = chair.post("/api/hiring/groups", json={**second, "panel": [org.vc.id, js_user.id]})
    assert r.status_code == 201 and r.json()["current"]["decider"]["id"] == org.vc.id          # sits in, so in charge
    span = "start=2027-01-01T00:00:00%2B05:30&end=2027-01-31T00:00:00%2B05:30"
    assert len({x["group_key"] for x in lead.get(f"/api/hiring/schedule?{span}").json()}) == 2

    # Each student has their own ratings, private as before, and the person in charge is told once.
    rounds = {x["id"]: x["round"]["id"] for x in g["students"]}
    for i, a in enumerate(six):
        assert lead.put(f"/api/hiring/rounds/{rounds[a]}/rating", json={"rating": i + 1, "remarks": f"LEAD-{i}"}).status_code == 200
    assert "LEAD-3" not in js.get(url).text and "LEAD-3" not in coordinator.get(url).text
    assert [x["round"]["average"] for x in secretary.get(url).json()["students"]] == [1, 2, 3, 4, 5, 6]
    # Taking one student out leaves the rest.
    assert coordinator.post(f"/api/hiring/rounds/{rounds[six[5]]}/cancel").status_code == 200
    assert len(chair.get(url).json()["students"]) == 5

    # The whole group moves and changes hands together; one student can't be moved alone.
    later = {**body, "starts_at": "2027-01-10T12:00:00+05:30", "ends_at": "2027-01-10T12:20:00+05:30"}
    assert coordinator.post(f"/api/hiring/applications/{six[0]}/rounds", json=later).json()["error"]["code"] == "IN_A_GROUP"
    assert lead.put(url, json=later).status_code == 403
    moved = coordinator.put(url, json={**later, "panel": [org.ops_lead.id, org.secretary.id, js_user.id]})
    assert moved.status_code == 200, moved.text
    assert len({x["round"]["starts_at"] for x in moved.json()["students"]}) == 1
    assert coordinator.post(f"/api/hiring/rounds/{rounds[six[0]]}/decider", json={"user_id": js_user.id}).status_code == 200
    assert {x["round"]["decider"]["id"] for x in chair.get(url).json()["students"]} == {js_user.id}
    assert len(notifications(js, "hiring.round_charge")) == 1
    for client in (secretary, js):
        for a in six[:5]:
            client.put(f"/api/hiring/rounds/{rounds[a]}/rating", json={"rating": 5, "remarks": "Fine"})
    assert not notifications(secretary, "hiring.round_rated")                                  # the Joint Secretary finished it
    assert secretary.post(f"/api/hiring/rounds/{rounds[six[0]]}/result", json={"result": "passed"}).status_code == 403
    assert js.post(f"/api/hiring/rounds/{rounds[six[0]]}/result", json={"result": "passed"}).json()["status"] == "interview"
    assert js.post(f"/api/hiring/rounds/{rounds[six[1]]}/result", json={"result": "failed"}).json()["status"] == "rejected"
    assert js.post(f"/api/hiring/rounds/{rounds[six[2]]}/result", json={"result": "selected"}).status_code == 403
    assert {x["id"]: x["round"]["status"] for x in js.get(url).json()["students"]} == {
        six[0]: "passed", six[1]: "failed", six[2]: "scheduled", six[3]: "scheduled", six[4]: "scheduled"}

    # Cancelling leaves those already decided.
    assert coordinator.post(f"{url}/cancel").status_code == 204
    assert [x["id"] for x in js.get(url).json()["students"]] == six[:2]
    assert coordinator.post(f"{url}/cancel").json()["error"]["code"] == "ALREADY_DECIDED"


def test_sit_in_and_select_without_round_two(make_client, org, db):
    js_user = _joint_secretary(db, org)
    chair, vc, secretary, js, lead = (login(make_client, u) for u in (org.chair, org.vc, org.secretary, js_user, org.ops_lead))
    drive = _open_form(chair)
    _apply_many(drive, ["Asha", "Bilal", "Chetan", "Divya"], ["Graphic Designer"])
    ids = _ids_by_name(chair, drive)
    a, b = [ids["Asha"], ids["Bilal"]], [ids["Chetan"], ids["Divya"]]
    one = chair.post("/api/hiring/groups", json={**SLOT, "application_ids": a, "panel": [org.secretary.id, org.ops_lead.id]}).json()
    two = chair.post("/api/hiring/groups", json={**SLOT, "application_ids": b, "panel": [js_user.id]}).json()
    r1, r2 = one["students"][0]["round"]["id"], two["students"][0]["round"]["id"]

    for client in (secretary, js, lead):
        assert client.post(f"/api/hiring/rounds/{r1}/sit-in").status_code == 403
        assert client.post(f"/api/hiring/rounds/{r1}/result", json={"result": "selected"}).status_code == 403
    # The Vice Chairperson sits in on one group and the Chairperson on the other, at the same time.
    assert vc.get(f"/api/hiring/groups/{one['key']}").json()["current"]["can_sit_in"]
    assert vc.post(f"/api/hiring/rounds/{r1}/sit-in").status_code == 200
    assert vc.post(f"/api/hiring/rounds/{r2}/sit-in").json()["error"]["code"] == "CLASH"
    assert chair.post(f"/api/hiring/rounds/{r2}/sit-in").status_code == 200
    seen = vc.get(f"/api/hiring/groups/{one['key']}").json()
    assert all(x["round"]["decider"]["id"] == org.vc.id and x["round"]["can_select_now"] for x in seen["students"])
    assert notifications(secretary, "hiring.round_sit_in")[0]["payload"]["in_charge"] is True
    assert secretary.post(f"/api/hiring/rounds/{r1}/result", json={"result": "passed"}).status_code == 403

    r = vc.post(f"/api/hiring/rounds/{r1}/result", json={"result": "selected"})
    assert r.status_code == 200 and r.json()["status"] == "selected" and r.json()["interview_rounds"][0]["status"] == "passed"
    late = {**SLOT, "round": 2, "starts_at": "2027-01-12T11:00:00+05:30", "ends_at": "2027-01-12T11:20:00+05:30", "panel": [org.chair.id]}
    assert chair.post(f"/api/hiring/applications/{a[0]}/rounds", json=late).json()["error"]["code"] == "INVALID_STATE"

    # The Vice Chairperson joins the Chairperson's interview without taking charge of it.
    vc.post(f"/api/hiring/rounds/{one['students'][1]['round']['id']}/cancel")
    assert vc.post(f"/api/hiring/rounds/{r2}/sit-in").status_code == 200
    current = vc.get(f"/api/hiring/groups/{two['key']}").json()["current"]
    assert current["decider"]["id"] == org.chair.id and org.vc.id in [p["id"] for p in current["panel"]] and not current["can_sit_in"]

    # Round 2 as a group, for those who passed round 1.
    for x in two["students"]:
        assert chair.post(f"/api/hiring/rounds/{x['round']['id']}/result", json={"result": "passed"}).status_code == 200
    r = chair.post("/api/hiring/groups", json={**late, "application_ids": b})
    assert r.status_code == 201, r.text
    rid = r.json()["students"][0]["round"]["id"]
    assert chair.post(f"/api/hiring/rounds/{rid}/result", json={"result": "selected"}).status_code == 403       # round 2: pass does it
    assert chair.post(f"/api/hiring/rounds/{rid}/result", json={"result": "passed"}).json()["status"] == "selected"


def test_only_the_chairperson_deletes_applications(make_client, org):
    chair, vc, secretary = (login(make_client, u) for u in (org.chair, org.vc, org.secretary))
    drive = _open_form(chair)
    _apply_many(drive, ["Asha", "Bilal", "Chetan"], ["Graphic Designer"])
    ids = _ids_by_name(chair, drive)
    asha, bilal, chetan = ids["Asha"], ids["Bilal"], ids["Chetan"]
    chair.post("/api/hiring/coordinators", json={"application_ids": [asha], "coordinator_id": org.ops_member.id})
    g = chair.post("/api/hiring/groups", json={**SLOT, "application_ids": [asha, bilal, chetan], "panel": [org.secretary.id]}).json()
    rounds = {x["id"]: x["round"]["id"] for x in g["students"]}
    secretary.post(f"/api/hiring/rounds/{rounds[bilal]}/result", json={"result": "passed"})

    url = "/api/hiring/applications/delete"
    assert not vc.get("/api/hiring/access").json()["can_delete"] and chair.get("/api/hiring/access").json()["can_delete"]
    for client in (vc, secretary):
        assert client.post(url, json={"application_ids": [asha]}).status_code == 403
    assert chair.post(url, json={"application_ids": [asha, 999999]}).status_code == 404            # all or none
    assert len(_ids_by_name(chair, drive)) == 3
    assert chair.post(url, json={"application_ids": [asha, bilal]}).status_code == 204

    # Gone from the list, the counts, the group, the schedule and the coordinator; the interviewer's time is free.
    assert list(_ids_by_name(chair, drive)) == ["Chetan"]
    assert chair.get(f"/api/hiring/drives/{drive['id']}").json()["counts"]["total"] == 1
    for a in (asha, bilal):
        assert chair.get(f"/api/hiring/applications/{a}").status_code == 404
    assert secretary.post(f"/api/hiring/rounds/{rounds[bilal]}/result", json={"result": "failed"}).status_code == 404
    group = chair.get(f"/api/hiring/groups/{g['key']}").json()
    assert [x["id"] for x in group["students"]] == [chetan] and group["current"]["group_size"] == 1
    span = "start=2027-01-01T00:00:00%2B05:30&end=2027-01-31T00:00:00%2B05:30"
    assert [x["name"] for x in chair.get(f"/api/hiring/schedule?{span}").json()] == ["Chetan"]
    assert not login(make_client, org.ops_member).get("/api/hiring/access").json()["is_coordinator"]
    assert notifications(secretary, "hiring.round_cancelled")[0]["payload"]["deleted"] is True
    _apply_many(drive, ["Asha"], ["Graphic Designer"])                                              # they can apply again


def test_the_chairperson_gives_hiring_access(make_client, org, db):
    js_user = _joint_secretary(db, org)
    chair, vc, secretary, js = (login(make_client, u) for u in (org.chair, org.vc, org.secretary, js_user))
    assert not secretary.get("/api/hiring/access").json()["can_manage"]
    assert secretary.post("/api/hiring/drives", json=FORM).status_code == 403
    for client in (vc, secretary):
        assert client.get("/api/hiring/managers").status_code == 403
        assert client.post("/api/hiring/managers", json={"user_id": org.secretary.id}).status_code == 403
    listed = chair.get("/api/hiring/managers").json()
    assert listed["managers"] == [] and {p["id"] for p in listed["by_position"]} >= {org.vc.id}
    assert chair.post("/api/hiring/managers", json={"user_id": org.vc.id}).json()["error"]["code"] == "ALREADY_HAS_ACCESS"

    r = chair.post("/api/hiring/managers", json={"user_id": org.secretary.id})
    assert r.status_code == 200 and [m["person"]["id"] for m in r.json()["managers"]] == [org.secretary.id]
    assert notifications(secretary, "hiring.access")[0]["payload"]["granted"] is True
    seen = secretary.get("/api/hiring/access").json()
    assert seen["can_manage"] and not (seen["can_delete"] or seen["can_export"] or seen["can_grant"])

    # The same as the Vice Chairperson: forms, sitting in on round 1 and taking charge from the Joint
    # Secretary, every rating, and selecting there. Not from the Vice Chairperson.
    drive = _open_form(secretary)
    _apply_many(drive, ["Asha", "Bilal", "Chetan", "Divya"], ["Graphic Designer"])
    ids = _ids_by_name(chair, drive)
    one = chair.post("/api/hiring/groups", json={**SLOT, "application_ids": [ids["Asha"], ids["Bilal"]], "panel": [js_user.id]}).json()
    r1 = one["students"][0]["round"]["id"]
    js.put(f"/api/hiring/rounds/{r1}/rating", json={"rating": 7, "remarks": "Good portfolio"})
    assert secretary.post(f"/api/hiring/rounds/{r1}/sit-in").status_code == 200
    mine = secretary.get(f"/api/hiring/applications/{ids['Asha']}").json()["interview_rounds"][0]
    assert mine["decider"]["id"] == org.secretary.id and mine["can_select_now"] and mine["ratings"][0]["rating"] == 7
    assert secretary.post(f"/api/hiring/rounds/{r1}/result", json={"result": "selected"}).json()["status"] == "selected"
    later = {**SLOT, "starts_at": "2027-01-10T12:00:00+05:30", "ends_at": "2027-01-10T12:20:00+05:30"}
    two = chair.post("/api/hiring/groups", json={**later, "application_ids": [ids["Chetan"], ids["Divya"]], "panel": [org.vc.id]}).json()
    r2 = two["students"][0]["round"]["id"]
    assert secretary.post(f"/api/hiring/rounds/{r2}/sit-in").status_code == 200
    assert secretary.get(f"/api/hiring/applications/{ids['Chetan']}").json()["interview_rounds"][0]["decider"]["id"] == org.vc.id

    # Taken back: forms and selecting are closed to them again.
    assert chair.delete(f"/api/hiring/managers/{org.secretary.id}").json()["managers"] == []
    assert chair.delete(f"/api/hiring/managers/{org.secretary.id}").status_code == 404
    assert not secretary.get("/api/hiring/access").json()["can_manage"]
    assert secretary.post("/api/hiring/drives", json=FORM).status_code == 403
    assert notifications(secretary, "hiring.access")[0]["payload"]["granted"] is False


def test_coordinator_sets_the_top_two(make_client, org):
    chair, coordinator, other = (login(make_client, u) for u in (org.chair, org.ops_member, org.tech_member))
    drive = chair.post("/api/hiring/drives", json={**FORM, "positions": ["Graphic Designer", "Technical Team", "Video Editor"]}).json()
    chair.post(f"/api/hiring/drives/{drive['id']}/status", json={"status": "open"})
    every = ["Graphic Designer", "Technical Team", "Video Editor"]
    _apply_many(drive, ["Asha", "Bilal"], every)
    ids = _ids_by_name(chair, drive)
    chair.post("/api/hiring/coordinators", json={"application_ids": list(ids.values()), "coordinator_id": org.ops_member.id})
    url = f"/api/hiring/applications/{ids['Asha']}/preferences"

    assert other.put(url, json={"preferences": ["Video Editor"]}).status_code == 403
    assert coordinator.put(url, json={"preferences": every}).json()["error"]["code"] == "TOO_MANY"
    assert coordinator.put(url, json={"preferences": ["Web Developer"]}).json()["error"]["code"] == "NOT_APPLIED"
    assert coordinator.put(url, json={"preferences": ["Video Editor", "Graphic Designer"]}).json()["error"]["code"] == "TOO_MANY"
    r = coordinator.put(url, json={"preferences": ["Graphic Designer"]}).json()
    assert r["preferences"] == ["Graphic Designer"] and r["positions"] == every      # what they applied for stays
    assert r["notes"][-1]["kind"] == "preferences" and r["notes"][-1]["note"] == "Top choice: Graphic Designer"
    listed = {a["full_name"]: a for a in chair.get(f"/api/hiring/drives/{drive['id']}/applications").json()}
    assert listed["Asha"]["preferences"] == ["Graphic Designer"] and listed["Bilal"]["preferences"] == []

    # A group goes by the top choice: Bilal's is elsewhere, so they can't sit with Asha.
    coordinator.put(f"/api/hiring/applications/{ids['Bilal']}/preferences", json={"preferences": ["Technical Team"]})
    both = {**SLOT, "application_ids": [ids["Asha"], ids["Bilal"]], "panel": [org.secretary.id]}
    assert chair.post("/api/hiring/groups", json=both).json()["error"]["code"] == "DIFFERENT_POSITIONS"
    coordinator.put(f"/api/hiring/applications/{ids['Bilal']}/preferences", json={"preferences": ["Graphic Designer"]})
    assert chair.post("/api/hiring/groups", json=both).json()["positions"] == ["Graphic Designer"]
    assert coordinator.put(url, json={"preferences": []}).json()["preferences"] == []


def test_the_chairperson_downloads_hiring_data(make_client, org):
    chair, vc, secretary = (login(make_client, u) for u in (org.chair, org.vc, org.secretary))
    drive = _open_form(chair)
    Client(app).post(f"/api/public/hiring/{drive['slug']}/apply", json={**APPLY, "answers": {**APPLY["answers"], "why": "=HYPERLINK(1)"}})
    a = chair.get(f"/api/hiring/drives/{drive['id']}/applications").json()[0]["id"]
    r = chair.post(f"/api/hiring/applications/{a}/rounds", json={**SLOT, "panel": [org.secretary.id]}).json()["interview_rounds"][0]
    secretary.put(f"/api/hiring/rounds/{r['id']}/rating", json={"rating": 8, "remarks": "Clear thinker"})
    url = f"/api/hiring/drives/{drive['id']}/export"
    for client in (vc, secretary):
        assert client.get(url).status_code == 403
    res = chair.get(url)
    assert res.status_code == 200 and "Hiring.xlsx" in res.headers["content-disposition"]
    book = load_workbook(io.BytesIO(res.content))
    assert book.sheetnames == ["Applicants", "Interview ratings", "Reviews"]
    head = [c.value for c in book["Applicants"][2]]
    row = dict(zip(head, [c.value for c in book["Applicants"][3]]))
    assert row["Name"] == "Lavish Kumar" and row["Why do you want to join?"] == "=HYPERLINK(1)"
    assert book["Applicants"].cell(row=3, column=head.index("Why do you want to join?") + 1).data_type == "s"
    assert row["Round 1 interviewers"] == org.secretary.full_name and row["Round 1 average /10"] == 8
    rating = [c.value for c in book["Interview ratings"][3]]
    assert rating[3] == org.secretary.full_name and rating[5] == 8 and rating[6] == "Clear thinker"
