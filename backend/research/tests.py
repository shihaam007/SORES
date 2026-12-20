from accounts.models import AuditLog
from accounts.testing import RBACBase
from notifications.models import Notification

from .models import PublicationRequest, ResearchProject


class ResearchBase(RBACBase):
    def setUp(self):
        super().setUp()
        self.a, self.b = self.uni["a"], self.uni["b"]

    def create_project(self, owner, **data):
        self.as_(owner)
        body = {"title": "Malaria in Banadir", "abstract": "A study.", **data}
        res = self.post("research/projects", body)
        self.assertEqual(res.status_code, 201, res.data)
        return res.data


class ProjectOwnershipTests(ResearchBase):
    def test_institution_is_set_by_server(self):
        p = self.create_project(self.a["student"], institution=str(self.b["inst"].pk))
        self.assertEqual(p["institution"]["name"], "Uni A")
        indie = self.create_project(self.researcher)
        self.assertIsNone(indie["institution"])

    def test_supervisor_must_be_lecturer_of_same_university(self):
        self.as_(self.a["student"])
        bad = self.post("research/projects", {"title": "X study", "supervisor": str(self.b["lecturer"].pk)})
        self.assertEqual(bad.status_code, 400)
        not_lecturer = self.post("research/projects", {"title": "X study", "supervisor": str(self.a["admin"].pk)})
        self.assertEqual(not_lecturer.status_code, 400)
        ok = self.post("research/projects", {"title": "X study", "supervisor": str(self.a["lecturer"].pk)})
        self.assertEqual(ok.status_code, 201, ok.data)

    def test_private_projects_are_hidden_and_owner_only_edits(self):
        p = self.create_project(self.a["student"])
        pid = p["id"]
        # Arday kale, macallin aan kormeerin, jaamacad kale -> 404 (xitaa jiritaanka lama muujiyo).
        for user in (self.b["student"], self.a["lecturer"], self.b["admin"], self.researcher):
            self.as_(user)
            self.assertEqual(self.get(f"research/projects/{pid}").status_code, 404, user.email)
            self.assertEqual(self.patch(f"research/projects/{pid}", {"title": "Hijack"}).status_code, 404)
            self.assertEqual(self.delete(f"research/projects/{pid}").status_code, 404)
        # Admin-ka jaamacadda A wuu arki karaa laakiin ma beddeli karo.
        self.as_(self.a["admin"])
        self.assertEqual(self.get(f"research/projects/{pid}").status_code, 200)
        self.assertEqual(self.patch(f"research/projects/{pid}", {"title": "Hijack"}).status_code, 403)
        self.assertEqual(ResearchProject.objects.get(pk=pid).title, "Malaria in Banadir")

    def test_list_scopes(self):
        self.create_project(self.a["student"], supervisor=str(self.a["lecturer"].pk))
        self.create_project(self.b["student"])
        self.as_(self.a["lecturer"])
        self.assertEqual(self.get("research/projects").data["count"], 0)  # mine
        self.assertEqual(self.get("research/projects", scope="supervising").data["count"], 1)
        self.as_(self.a["admin"])
        self.assertEqual(self.get("research/projects", scope="institution").data["count"], 1)
        self.assertEqual(self.get("research/projects", scope="all").data["count"], 0)  # super admin oo keliya
        self.as_(self.root)
        self.assertEqual(self.get("research/projects", scope="all").data["count"], 2)


class PublicationFlowTests(ResearchBase):
    def submit(self, owner, **project):
        p = self.create_project(owner, **project)
        res = self.post(f"research/projects/{p['id']}/submit", {"note": "Ready"})
        self.assertEqual(res.status_code, 201, res.data)
        return p["id"], PublicationRequest.objects.get(project_id=p["id"])

    def test_full_flow_with_supervisor_and_institution_admin(self):
        pid, req = self.submit(self.a["student"], supervisor=str(self.a["lecturer"].pk))
        self.assertEqual(req.status, "pending_supervisor")
        self.assertTrue(Notification.objects.filter(recipient=self.a["lecturer"]).exists())

        # Admin-ku kama boodi karo kormeeraha.
        self.as_(self.a["admin"])
        self.assertEqual(self.post(f"research/reviews/{req.pk}/approve").status_code, 400)
        # Macallin kale / jaamacad kale ma arkaan codsiga.
        for user in (self.b["lecturer"], self.b["admin"], self.b["student"]):
            self.as_(user)
            self.assertEqual(self.post(f"research/reviews/{req.pk}/endorse").status_code, 404, user.email)
        # Ardaygu ma taageeri karo / ma ansixin karo codsigiisa.
        self.as_(self.a["student"])
        self.assertEqual(self.post(f"research/reviews/{req.pk}/endorse").status_code, 403)
        self.assertEqual(self.post(f"research/reviews/{req.pk}/approve").status_code, 403)

        self.as_(self.a["lecturer"])
        self.assertEqual(self.get("research/reviews", scope="to_review").data["count"], 1)
        res = self.post(f"research/reviews/{req.pk}/endorse", {"comment": "Good"})
        self.assertEqual(res.data["status"], "pending_approval")
        self.assertEqual(self.post(f"research/reviews/{req.pk}/approve").status_code, 403)

        self.as_(self.a["admin"])
        self.assertEqual(self.get("research/reviews", scope="to_review").data["count"], 1)
        res = self.post(f"research/reviews/{req.pk}/approve", {"comment": "Published"})
        self.assertEqual(res.status_code, 200, res.data)
        project = ResearchProject.objects.get(pk=pid)
        self.assertEqual(project.visibility, "published")
        self.assertTrue(Notification.objects.filter(recipient=self.a["student"], title__contains="published").exists())
        self.assertTrue(AuditLog.objects.filter(action="research.publication_approved", actor=self.a["admin"]).exists())

        # La daabacay: qof kasta wuu arki karaa (email-ka qoraaga la'aan), laakiin ma beddeli karo.
        self.as_(self.b["student"])
        public = self.get(f"research/projects/{pid}")
        self.assertEqual(public.status_code, 200)
        self.assertEqual(public.data["owner"]["email"], "")
        self.assertEqual(public.data["owner"]["full_name"], self.a["student"].full_name)
        self.assertEqual(self.patch(f"research/projects/{pid}", {"title": "Nope"}).status_code, 403)

    def test_other_university_admin_cannot_approve(self):
        _, req = self.submit(self.a["student"])
        self.assertEqual(req.status, "pending_approval")
        self.as_(self.b["admin"])
        self.assertEqual(self.post(f"research/reviews/{req.pk}/approve").status_code, 404)
        self.as_(self.root)
        self.assertEqual(self.post(f"research/reviews/{req.pk}/approve").status_code, 200)

    def test_independent_researcher_needs_super_admin(self):
        _, req = self.submit(self.researcher)
        self.assertEqual(req.status, "pending_approval")
        self.assertIsNone(req.institution_id)
        self.as_(self.a["admin"])
        self.assertEqual(self.post(f"research/reviews/{req.pk}/approve").status_code, 404)
        self.as_(self.root)
        self.assertEqual(self.post(f"research/reviews/{req.pk}/reject").status_code, 400)  # sabab ayaa loo baahan yahay
        res = self.post(f"research/reviews/{req.pk}/reject", {"comment": "Out of scope"})
        self.assertEqual(res.data["status"], "rejected")

    def test_admin_cannot_approve_own_research(self):
        _, req = self.submit(self.a["admin"])
        self.as_(self.a["admin"])
        self.assertEqual(self.post(f"research/reviews/{req.pk}/approve").status_code, 403)

    def test_one_open_request_and_no_edits_while_pending(self):
        pid, req = self.submit(self.a["student"])
        self.assertEqual(self.post(f"research/projects/{pid}/submit").status_code, 400)
        self.assertEqual(self.patch(f"research/projects/{pid}", {"title": "Changed title"}).status_code, 400)
        self.assertEqual(self.delete(f"research/projects/{pid}").status_code, 400)
        self.assertEqual(self.post(f"research/projects/{pid}/withdraw").status_code, 200)
        self.assertEqual(self.patch(f"research/projects/{pid}", {"title": "Changed title"}).status_code, 200)

    def test_changes_requested_by_supervisor(self):
        pid, req = self.submit(self.a["student"], supervisor=str(self.a["lecturer"].pk))
        self.as_(self.a["lecturer"])
        res = self.post(f"research/reviews/{req.pk}/request-changes", {"comment": "Fix the method section"})
        self.assertEqual(res.data["status"], "changes_requested")
        self.as_(self.a["student"])
        self.assertEqual(self.post(f"research/projects/{pid}/submit").status_code, 201)

    def test_supervisor_choices_are_own_university_lecturers(self):
        self.as_(self.a["student"])
        self.assertEqual([x["email"] for x in self.get("research/projects/supervisors").data], [self.a["lecturer"].email])
        self.as_(self.researcher)
        self.assertEqual(self.get("research/projects/supervisors").data, [])

    def test_overview_counts_research(self):
        self.submit(self.a["student"])
        self.as_(self.root)
        data = self.get("admin/overview").data
        self.assertEqual(data["totals"]["research_projects"], 1)
        self.assertEqual(data["pending_approvals"]["research_publications"], 1)
