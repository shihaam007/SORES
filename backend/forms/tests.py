"""Forms: ownership, builder saves, settings, public submission rules, files, quota and export."""

import shutil
import tempfile
import uuid

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings
from django.utils import timezone

from accounts.testing import API, RBACBase
from billing.models import Plan, Subscription
from core.models import SystemSetting

from .models import Form, FormResponse
from .results import safe_cell

MEDIA = tempfile.mkdtemp(prefix="sores-forms-test-")
TOKEN = "respondent-token-abcdefghijklmnop"


def uid():
    return str(uuid.uuid4())


@override_settings(MEDIA_ROOT=MEDIA)
class FormsBase(RBACBase):
    @classmethod
    def tearDownClass(cls):
        super().tearDownClass()
        shutil.rmtree(MEDIA, ignore_errors=True)

    def setUp(self):
        super().setUp()
        self.owner = self.researcher
        self.other = self.uni["a"]["student"]

    def put(self, path, data):
        return self.client.put(API + path, data, format="json")

    def new_form(self, user=None):
        self.as_(user or self.owner)
        res = self.post("forms", {"title": "Water survey"})
        self.assertEqual(res.status_code, 201, res.data)
        return res.data

    def save(self, form, sections, title="Water survey"):
        res = self.put(f"forms/{form['id']}/content", {"revision": form["revision"], "title": title, "sections": sections})
        return res

    def build(self, sections):
        """Create, save the given sections and publish. Returns the saved form."""
        form = self.new_form()
        res = self.save(form, sections)
        self.assertEqual(res.status_code, 200, res.data)
        res = self.patch(f"forms/{form['id']}", {"status": "published"})
        self.assertEqual(res.status_code, 200, res.data)
        return res.data

    def submit(self, form, answers, *, email=None, token=TOKEN, anon=True, files=None):
        if anon:
            self.client.credentials()
        headers = {"HTTP_X_RESPONDENT_TOKEN": token} if token else {}
        url = f"{API}public/forms/{form['share_slug']}/responses"
        if files:
            import json

            data = {"answers": json.dumps(answers), **{f"file:{k}": v for k, v in files.items()}}
            if email is not None:
                data["email"] = email
            return self.client.post(url, data, format="multipart", **headers)
        body = {"answers": answers}
        if email is not None:
            body["email"] = email
        return self.client.post(url, body, format="json", **headers)


def text_q(qid=None, **kw):
    return {"id": qid or uid(), "type": "short_text", "label": "Name", **kw}


def choice_q(qid, choices, qtype="multiple_choice", **kw):
    return {"id": qid, "type": qtype, "label": "Pick", "options": {"choices": [{"id": c, "label": c.upper()} for c in choices]}, **kw}


class OwnershipTests(FormsBase):
    def test_only_people_with_access_see_a_form(self):
        form = self.new_form()
        self.as_(self.other)
        self.assertEqual(self.get(f"forms/{form['id']}").status_code, 404)
        self.assertEqual(self.get(f"forms/{form['id']}/responses").status_code, 404)
        self.assertEqual(self.get(f"forms/{form['id']}/summary").status_code, 404)
        self.assertEqual(self.client.get(f"{API}forms/{form['id']}/export.csv").status_code, 404)
        self.assertEqual(self.get("forms").data["results"], [])

    def test_collaborator_roles(self):
        form = self.new_form()
        self.assertEqual(self.post(f"forms/{form['id']}/collaborators", {"email": "nobody@x.test"}).status_code, 400)
        res = self.post(f"forms/{form['id']}/collaborators", {"email": self.other.email, "role": "viewer"})
        self.assertEqual(res.status_code, 201, res.data)
        share_id = res.data["id"]

        self.as_(self.other)
        self.assertEqual(self.get(f"forms/{form['id']}").data["role"], "viewer")
        self.assertEqual(self.patch(f"forms/{form['id']}", {"title": "Mine now"}).status_code, 403)
        self.assertEqual(self.save(form, form["sections"]).status_code, 403)

        self.as_(self.owner)
        self.patch(f"forms/{form['id']}/collaborators/{share_id}", {"role": "editor"})
        self.as_(self.other)
        self.assertEqual(self.save(form, form["sections"]).status_code, 200)
        self.assertEqual(self.client.delete(f"{API}forms/{form['id']}").status_code, 403)
        self.assertEqual(self.post(f"forms/{form['id']}/link").status_code, 403)
        # A collaborator may leave
        self.assertEqual(self.client.delete(f"{API}forms/{form['id']}/collaborators/{share_id}").status_code, 204)
        self.assertEqual(self.get(f"forms/{form['id']}").status_code, 404)

    def test_plan_form_limit(self):
        plan = Plan.objects.create(name="Free", slug="free-t", price=0, limits={"max_forms": 1})
        now = timezone.now()
        Subscription.objects.create(plan=plan, user=self.owner, started_at=now, current_period_start=now)
        self.new_form()
        res = self.post("forms", {"title": "Second"})
        self.assertEqual(res.status_code, 403)
        self.assertEqual(res.data["code"], "form_limit")


class BuilderTests(FormsBase):
    def test_save_conflict_and_validation(self):
        form = self.new_form()
        s = {"id": uid(), "questions": [text_q()]}
        self.assertEqual(self.save(form, [s]).status_code, 200)
        stale = self.save(form, [s])  # same old revision
        self.assertEqual(stale.status_code, 409)

        fresh = self.get(f"forms/{form['id']}").data
        bad_regex = text_q(validation={"kind": "regex", "pattern": "(a+)+$"})
        self.assertEqual(self.save(fresh, [{"id": uid(), "questions": [bad_regex]}]).status_code, 400)
        bad_route = choice_q(uid(), ["a"], logic={"routes": {"a": uid()}})
        self.assertEqual(self.save(fresh, [{"id": uid(), "questions": [bad_route]}]).status_code, 400)
        dupes = choice_q(uid(), ["a", "b"])
        dupes["options"]["choices"][1]["label"] = "A"
        self.assertEqual(self.save(fresh, [{"id": uid(), "questions": [dupes]}]).status_code, 400)

    def test_moving_a_question_out_of_a_removed_section_keeps_it(self):
        form = self.new_form()
        q = text_q()
        s1, s2 = {"id": uid(), "questions": []}, {"id": uid(), "questions": [q]}
        saved = self.save(form, [s1, s2]).data
        # Delete section 2 but keep its question by moving it into section 1.
        res = self.save(saved, [{"id": s1["id"], "questions": [q]}])
        self.assertEqual(res.status_code, 200, res.data)
        self.assertEqual([x["id"] for x in res.data["sections"][0]["questions"]], [q["id"]])
        self.assertEqual(len(res.data["sections"]), 1)

    def test_ids_of_another_form_are_refused(self):
        other = self.new_form()
        mine = self.new_form()
        stolen = other["sections"][0]["id"]
        self.assertEqual(self.save(mine, [{"id": stolen, "questions": []}]).status_code, 400)

    def test_publish_rules_and_settings(self):
        form = self.new_form()
        empty = self.save(form, [{"id": uid(), "questions": []}]).data
        self.assertEqual(self.patch(f"forms/{form['id']}", {"status": "published"}).status_code, 400)
        self.save(empty, [{"id": uid(), "questions": [text_q()]}])
        self.assertEqual(self.patch(f"forms/{form['id']}", {"status": "published"}).status_code, 200)
        self.assertEqual(self.patch(f"forms/{form['id']}", {"status": "draft"}).status_code, 400)
        res = self.patch(f"forms/{form['id']}", {"settings": {"collect_emails": "verified", "theme": {"accent": "#FF0000"}}})
        self.assertEqual(res.status_code, 200)
        self.assertTrue(res.data["settings"]["require_sign_in"])
        self.assertEqual(res.data["settings"]["theme"]["accent"], "#ff0000")
        self.assertEqual(self.patch(f"forms/{form['id']}", {"settings": {"nope": True}}).status_code, 400)
        self.assertEqual(self.patch(f"forms/{form['id']}", {"settings": {"theme": {"accent": "red"}}}).status_code, 400)

    def test_regenerate_link(self):
        form = self.build([{"id": uid(), "questions": [text_q()]}])
        old = form["share_slug"]
        new = self.post(f"forms/{form['id']}/link").data["share_slug"]
        self.assertNotEqual(old, new)
        self.client.credentials()
        self.assertEqual(self.client.get(f"{API}public/forms/{old}").status_code, 404)
        self.assertEqual(self.client.get(f"{API}public/forms/{new}").status_code, 200)


class PublicTests(FormsBase):
    def test_visibility_states(self):
        form = self.new_form()
        self.client.credentials()
        self.assertEqual(self.client.get(f"{API}public/forms/{form['share_slug']}").status_code, 404)  # draft
        self.as_(self.owner)
        self.assertTrue(self.client.get(f"{API}public/forms/{form['share_slug']}").data["preview"])
        self.assertEqual(self.submit(form, {}, anon=False).status_code, 409)  # cannot submit a draft

        self.patch(f"forms/{form['id']}", {"status": "published"})
        self.patch(f"forms/{form['id']}", {"status": "closed", "settings": {"closed_message": "Thanks, all done"}})
        self.client.credentials()
        res = self.client.get(f"{API}public/forms/{form['share_slug']}")
        self.assertEqual((res.data["state"], res.data["closed_message"]), ("closed", "Thanks, all done"))
        self.assertEqual(self.submit(form, {}).status_code, 409)

        self.as_(self.owner)
        self.patch(f"forms/{form['id']}", {"status": "published", "settings": {"public_link": False}})
        self.client.credentials()
        self.assertEqual(self.client.get(f"{API}public/forms/{form['share_slug']}").status_code, 404)

    def test_required_validation_and_routing(self):
        route, name, email, picks = uid(), uid(), uid(), uid()
        s1, s2, s3 = uid(), uid(), uid()
        form = self.build(
            [
                {"id": s1, "questions": [choice_q(route, ["yes", "no"], required=True, logic={"routes": {"no": s3}})]},
                {"id": s2, "questions": [text_q(name, required=True)]},
                {
                    "id": s3,
                    "questions": [
                        text_q(email, validation={"kind": "email"}),
                        choice_q(picks, ["a", "b", "c"], "checkboxes", validation={"min": 2}),
                    ],
                },
            ]
        )
        res = self.submit(form, {})
        self.assertEqual(res.status_code, 400)
        self.assertIn(route, res.data["answers"])
        # "yes" goes through section 2, whose question is required.
        res = self.submit(form, {route: "yes"})
        self.assertIn(name, res.data["answers"])
        res = self.submit(form, {route: "no", email: "not-an-email", picks: ["a"]})
        self.assertEqual(set(res.data["answers"]), {email, picks})
        # "no" skips section 2: its required question is not needed and its answer is dropped.
        res = self.submit(form, {route: "no", name: "ignored", email: "a@b.so", picks: ["c", "a"]})
        self.assertEqual(res.status_code, 201, res.data)
        resp = FormResponse.objects.get(pk=res.data["id"])
        values = {str(a.question_id): a.value_json for a in resp.answers.all()}
        self.assertNotIn(name, values)
        self.assertEqual(values[picks], ["a", "c"])

    def test_scale_grid_date_time(self):
        scale, grid, d, t = uid(), uid(), uid(), uid()
        form = self.build(
            [
                {
                    "id": uid(),
                    "questions": [
                        {"id": scale, "type": "linear_scale", "label": "Rate", "options": {"min": 1, "max": 5}},
                        {
                            "id": grid,
                            "type": "grid",
                            "label": "Grid",
                            "required": True,
                            "options": {"rows": [{"id": "r1", "label": "R1"}, {"id": "r2", "label": "R2"}], "columns": [{"id": "c1", "label": "C1"}]},
                        },
                        {"id": d, "type": "date", "label": "When"},
                        {"id": t, "type": "time", "label": "Time"},
                    ],
                }
            ]
        )
        res = self.submit(form, {scale: 9, grid: {"r1": "c1"}, d: "2026-02-30", t: "25:00"})
        self.assertEqual(set(res.data["answers"]), {scale, grid, d, t})
        res = self.submit(form, {scale: 4, grid: {"r1": "c1", "r2": "c1"}, d: "2026-12-21", t: "09:30"})
        self.assertEqual(res.status_code, 201, res.data)

    def test_limit_one_response(self):
        form = self.build([{"id": uid(), "questions": [text_q()]}])
        self.as_(self.owner)
        self.patch(f"forms/{form['id']}", {"settings": {"limit_one_response": True}})
        self.assertEqual(self.submit(form, {}, token="").status_code, 400)
        self.assertEqual(self.submit(form, {}).status_code, 201)
        self.assertEqual(self.submit(form, {}).status_code, 409)
        self.client.credentials(HTTP_X_RESPONDENT_TOKEN=TOKEN)
        self.assertEqual(self.client.get(f"{API}public/forms/{form['share_slug']}").data["state"], "responded")
        self.assertEqual(self.submit(form, {}, token="another-browser-token-123456").status_code, 201)

    def test_sign_in_and_verified_email(self):
        form = self.build([{"id": uid(), "questions": [text_q()]}])
        self.as_(self.owner)
        self.patch(f"forms/{form['id']}", {"settings": {"collect_emails": "verified", "limit_one_response": True}})
        self.client.credentials()
        self.assertEqual(self.client.get(f"{API}public/forms/{form['share_slug']}").data["state"], "sign_in")
        self.assertEqual(self.submit(form, {}).status_code, 401)
        self.as_(self.other)
        res = self.submit(form, {}, anon=False, email="spoof@x.so")
        self.assertEqual(res.status_code, 201, res.data)
        self.assertEqual(FormResponse.objects.get(pk=res.data["id"]).respondent_email, self.other.email)
        self.assertEqual(self.submit(form, {}, anon=False, token="different-token-1234567890").status_code, 409)

    def test_responder_input_email(self):
        form = self.build([{"id": uid(), "questions": [text_q()]}])
        self.as_(self.owner)
        self.patch(f"forms/{form['id']}", {"settings": {"collect_emails": "input"}})
        self.assertEqual(self.submit(form, {}, email="nope").status_code, 400)
        self.assertEqual(self.submit(form, {}, email="Amina@Example.so").status_code, 201)

    def test_stale_token_is_treated_as_anonymous(self):
        form = self.build([{"id": uid(), "questions": [text_q()]}])
        self.client.credentials(HTTP_AUTHORIZATION="Bearer not-a-real-token")
        self.assertEqual(self.client.get(f"{API}public/forms/{form['share_slug']}").status_code, 200)

    def test_edit_after_submit(self):
        q = uid()
        form = self.build([{"id": uid(), "questions": [text_q(q, required=True)]}])
        self.as_(self.owner)
        self.patch(f"forms/{form['id']}", {"settings": {"allow_edit": True}})
        res = self.submit(form, {q: "First"})
        token = res.data["edit_token"]
        url = f"{API}public/forms/{form['share_slug']}/responses/{token}"
        self.assertEqual(self.client.get(url).data["answers"][q], "First")
        self.assertEqual(self.client.put(url, {"answers": {q: ""}}, format="json").status_code, 400)
        self.assertEqual(self.client.put(url, {"answers": {q: "Second"}}, format="json").status_code, 200)
        self.assertEqual(FormResponse.objects.get(pk=res.data["id"]).answers.get().value_json, "Second")
        self.assertEqual(self.client.get(f"{API}public/forms/{form['share_slug']}/responses/wrong-token-0000000000").status_code, 404)
        self.as_(self.owner)
        self.patch(f"forms/{form['id']}", {"settings": {"allow_edit": False}})
        self.client.credentials()
        self.assertEqual(self.client.put(url, {"answers": {q: "Third"}}, format="json").status_code, 403)


class EditWithLimitTests(FormsBase):
    def test_edit_link_opens_past_the_one_response_gate(self):
        q = uid()
        form = self.build([{"id": uid(), "questions": [text_q(q)]}])
        self.as_(self.owner)
        self.patch(f"forms/{form['id']}", {"settings": {"allow_edit": True, "limit_one_response": True}})
        token = self.submit(form, {q: "First"}).data["edit_token"]
        self.client.credentials(HTTP_X_RESPONDENT_TOKEN=TOKEN)
        base = f"{API}public/forms/{form['share_slug']}"
        self.assertEqual(self.client.get(base).data["state"], "responded")
        self.assertEqual(self.client.get(base, {"edit": token}).data["state"], "open")
        self.assertEqual(self.client.get(base, {"edit": "wrong-token-000000000000"}).data["state"], "responded")
        # The edit token never allows a second new response.
        self.assertEqual(self.submit(form, {q: "Again"}).status_code, 409)


class FileTests(FormsBase):
    def form_with_file(self):
        self.fq = uid()
        return self.build([{"id": uid(), "questions": [{"id": self.fq, "type": "file_upload", "label": "CV", "required": True, "options": {"types": ["pdf"], "max_size_mb": 1}}]}])

    def test_genuine_files_only(self):
        form = self.form_with_file()
        fake = SimpleUploadedFile("cv.pdf", b"<html>not a pdf</html>", content_type="application/pdf")
        res = self.submit(form, {}, files={self.fq: fake})
        self.assertEqual(res.status_code, 400)
        self.assertIn("do not match", res.data["answers"][self.fq])
        exe = SimpleUploadedFile("cv.exe", b"MZ....", content_type="application/pdf")
        self.assertEqual(self.submit(form, {}, files={self.fq: exe}).status_code, 400)
        big = SimpleUploadedFile("cv.pdf", b"%PDF-1.4" + b"0" * (1024 * 1024 + 1))
        self.assertEqual(self.submit(form, {}, files={self.fq: big}).status_code, 400)
        self.assertEqual(self.submit(form, {}).status_code, 400)  # required

        good = SimpleUploadedFile("My CV.pdf", b"%PDF-1.4 hello", content_type="application/pdf")
        res = self.submit(form, {}, files={self.fq: good})
        self.assertEqual(res.status_code, 201, res.data)

        self.as_(self.owner)
        listing = self.get(f"forms/{form['id']}/responses").data["results"][0]
        file_entry = listing["answers"][self.fq][0]
        self.assertEqual(file_entry["name"], "My CV.pdf")
        dl = self.client.get(API + file_entry["url"].lstrip("/"))
        self.assertEqual(dl.status_code, 200)
        self.assertIn("attachment", dl["Content-Disposition"])
        self.assertEqual(b"".join(dl.streaming_content), b"%PDF-1.4 hello")
        self.as_(self.other)
        self.assertEqual(self.client.get(API + file_entry["url"].lstrip("/")).status_code, 404)

    def test_theme_images(self):
        form = self.new_form()
        png = b"\x89PNG\r\n\x1a\n" + b"0" * 20
        res = self.client.post(f"{API}forms/{form['id']}/theme/banner", {"file": SimpleUploadedFile("b.png", png)}, format="multipart")
        self.assertEqual(res.status_code, 200, res.data)
        url = res.data["theme"]["banner_url"]
        self.client.credentials()
        img = self.client.get(API + url.lstrip("/"))
        self.assertEqual((img.status_code, img["Content-Type"]), (200, "image/png"))
        self.as_(self.owner)
        svg = SimpleUploadedFile("x.svg", b"<svg onload=alert(1)>")
        self.assertEqual(self.client.post(f"{API}forms/{form['id']}/theme/logo", {"file": svg}, format="multipart").status_code, 400)


class ResultsTests(FormsBase):
    def test_quota_holds_and_releases(self):
        SystemSetting.objects.create(key="default_form_response_quota", value=2)
        form = self.build([{"id": uid(), "questions": [text_q()]}])
        for _ in range(3):
            self.assertEqual(self.submit(form, {}).status_code, 201)
        self.assertEqual(FormResponse.objects.filter(status="held").count(), 1)
        self.as_(self.owner)
        data = self.get(f"forms/{form['id']}/summary").data
        self.assertEqual((data["total"], data["held"], data["quota"]), (2, 1, 2))
        self.assertEqual(self.get(f"forms/{form['id']}/responses").data["count"], 2)
        SystemSetting.objects.filter(key="default_form_response_quota").update(value=5)
        data = self.get(f"forms/{form['id']}/summary").data
        self.assertEqual((data["total"], data["held"]), (3, 0))

    def test_summary_and_csv(self):
        q, c, g = uid(), uid(), uid()
        form = self.build(
            [
                {
                    "id": uid(),
                    "questions": [
                        text_q(q),
                        choice_q(c, ["a", "b"]),
                        {
                            "id": g,
                            "type": "grid",
                            "label": "Grid",
                            "options": {"rows": [{"id": "r1", "label": "Taste"}], "columns": [{"id": "c1", "label": "Good"}]},
                        },
                    ],
                }
            ]
        )
        self.submit(form, {q: "=HYPERLINK(\"http://evil\")", c: "a", g: {"r1": "c1"}})
        self.submit(form, {q: "Caano, \"fresh\"\nmilk", c: "a"})
        self.submit(form, {q: "شكراً", c: "b"})
        self.as_(self.owner)
        summary = self.get(f"forms/{form['id']}/summary").data
        choices = next(x for x in summary["questions"] if x["question_id"] == c)["choices"]
        self.assertEqual([x["count"] for x in choices], [2, 1])
        self.assertEqual(summary["timeline"][-1]["count"], 3)

        res = self.client.get(f"{API}forms/{form['id']}/export.csv")
        self.assertEqual(res.status_code, 200)
        body = res.content.decode("utf-8")
        self.assertTrue(body.startswith("\ufeff"))
        self.assertIn("Grid [Taste]", body)
        self.assertIn("'=HYPERLINK", body)
        self.assertIn('"Caano, ""fresh""\nmilk"', body)
        self.assertIn("شكراً", body)
        self.assertIn(",A,Good", body)

    def test_safe_cell(self):
        self.assertEqual(safe_cell("-1+2"), "'-1+2")
        self.assertEqual(safe_cell("@SUM(A1)"), "'@SUM(A1)")
        self.assertEqual(safe_cell("plain"), "plain")
        self.assertEqual(safe_cell(None), "")

    def test_delete_response_and_form(self):
        form = self.build([{"id": uid(), "questions": [text_q()]}])
        rid = self.submit(form, {}).data["id"]
        self.as_(self.owner)
        self.assertEqual(self.client.delete(f"{API}forms/{form['id']}/responses/{rid}").status_code, 204)
        self.assertEqual(self.client.delete(f"{API}forms/{form['id']}").status_code, 204)
        self.assertFalse(Form.objects.filter(pk=form["id"]).exists())
