from django.utils import timezone
from accounts.testing import RBACBase
from billing.models import Plan, Subscription
from billing.test_university import body
from forms.models import Form
from repositories.models import Repository
from research.models import ResearchProject
from .models import Department, Membership, Institution


class WorkspaceTests(RBACBase):
    def select(self, ident):
        self.client.credentials(HTTP_AUTHORIZATION="Bearer "+self.token, HTTP_X_WORKSPACE=str(ident))

    def test_private_data_and_scoped_roles(self):
        a,b = self.uni["a"]["inst"],self.uni["b"]["inst"]
        user = self.uni["a"]["student"]
        self.token = self.as_(user)["access"]
        self.select(b.id)
        self.assertEqual(self.get("me").status_code,403)
        Membership.objects.create(user=user,institution=b,role="lecturer")
        for inst in [a,b,None]:
            Form.objects.create(owner=user,institution=inst,title="test")
            Repository.objects.create(owner=user,institution=inst,name="test")
            ResearchProject.objects.create(owner=user,institution=inst,title="test")
        for inst,role in [(a,"student"),(b,"lecturer"),(None,"student")]:
            self.select(inst.id if inst else "personal")
            self.assertEqual(self.get("me").data["role"],role)
            self.assertEqual(len(self.get("forms").data["results"]),1)
            self.assertEqual(self.get("research/projects").data["count"],1)
            self.assertEqual(self.get("repositories/stats").data["total"],1)
            self.assertEqual(self.get("me").data["plan_usage"]["used"]["max_forms"],1)
        self.select(a.id)
        self.assertEqual(self.get("forms/"+str(Form.objects.get(institution=b).pk)).status_code,404)
        self.assertEqual(self.post("research/projects",{"title":"My project","repository":str(Repository.objects.get(institution=b).pk)}).status_code,400)

    def test_invitation_and_seats(self):
        a,b = self.uni["a"],self.uni["b"]
        self.as_(b["admin"])
        data = {"action":"invite","email":a["student"].email,"role":"lecturer","department":"Research"}
        self.assertEqual(self.post("workspaces",data).status_code,200)
        self.token = self.as_(a["student"])["access"]
        self.select(b["inst"].id)
        self.assertEqual(self.get("me").status_code,403)
        self.select("personal")
        self.assertEqual(self.post("workspaces",{"action":"accept","id":str(b["inst"].id)}).status_code,200)
        self.select(b["inst"].id)
        self.assertEqual(self.get("me").data["role"],"lecturer")
        own = self.get("me").data["plan_usage"]["limits"]["max_forms"]
        Subscription.objects.filter(institution=b["inst"]).update(status="cancelled")
        plan = Plan.objects.create(name="Team",slug="team-test",audience="institution",price=20,limits={"max_members":3,"max_forms":2})
        Subscription.objects.create(plan=plan,institution=b["inst"],status="active",started_at=timezone.now(),current_period_start=timezone.now())
        # Members keep their own plan; the institution's plan is what its admin works on.
        self.assertEqual(self.get("me").data["plan_usage"]["limits"]["max_forms"],own)
        self.as_(b["admin"])
        self.assertEqual(self.get("me").data["plan_usage"]["limits"]["max_forms"],2)
        self.assertEqual(self.post("workspaces",{**data,"email":self.researcher.email}).status_code,400)

    def test_quote_does_not_grant_access(self):
        Plan.objects.update_or_create(slug="institution",defaults={"name":"Institution","audience":"institution","price":None})
        data = body(name="Institute",plan="institution",kind="organization", start_trial=False)
        self.assertEqual(self.post("public/institutions/register",{**data,"kind":"university"}).status_code,400)
        self.assertEqual(self.post("public/institutions/register",{**data,"start_trial":True}).status_code,400)
        res = self.post("public/institutions/register",data)
        self.assertEqual(res.status_code,201,res.data)
        self.assertEqual(Institution.objects.get(name="Institute").kind,"organization")
        self.assertEqual(res.data["subscription"]["status"],"pending_payment")

        from billing.test_university import ADMIN_PW
        admin = Institution.objects.get(name="Institute").memberships.get(role="admin").user
        token = self.tokens(admin,ADMIN_PW)["access"]
        self.client.credentials(HTTP_AUTHORIZATION="Bearer "+token)
        self.assertEqual(self.get("institution/billing").status_code,200)
        for path in ["forms","repositories","research/projects"]:
            self.assertEqual(self.post(path,{"name":"Test","title":"Test project"}).status_code,403)
        self.token = token
        self.select("personal")
        self.assertEqual(self.post("forms",{"title":"Personal"}).status_code,201)
        self.assertEqual(self.get("institution/billing").status_code,403)

    def test_team_member_changes_stay_local(self):
        a,b = self.uni["a"],self.uni["b"]
        person = a["student"]
        outreach = Department.objects.create(institution=b["inst"],name="Outreach")
        m = Membership.objects.create(user=person,institution=b["inst"],role="student",department=outreach)
        self.as_(b["admin"])
        self.assertEqual(self.get("institution/members",search="Outreach").data["count"],1)
        self.assertEqual(self.patch("institution/members/"+str(m.id),{"role":"lecturer"}).status_code,200)
        person.refresh_from_db()
        self.assertEqual(person.role,"student")
        self.assertEqual(self.delete("institution/members/"+str(m.id)).status_code,204)
        self.token = self.as_(person)["access"]
        self.select(b["inst"].id)
        self.assertEqual(self.get("me").status_code,403)
        self.select(a["inst"].id)
        self.assertEqual(self.get("me").data["role"],"student")
