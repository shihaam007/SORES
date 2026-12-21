"""Super Admin → Clients: every individual customer and every university, with all their data."""

from decimal import Decimal

from django.utils import timezone

from accounts.testing import RBACBase
from repositories.models import Repository
from research.models import ResearchProject

from .models import Payment, Plan, Subscription


class ClientsTests(RBACBase):
    def setUp(self):
        super().setUp()
        self.pro = Plan.objects.create(name="Student Pro", slug="student-pro", price=4, yearly_price=Decimal("36.00"))
        self.uni_plan = Plan.objects.get(slug="university-pro")
        now = timezone.now()
        self.sub = Subscription.objects.create(
            plan=self.pro, user=self.researcher, status="active", billing_period="year",
            started_at=now, current_period_start=now, current_period_end=now + timezone.timedelta(days=365),
        )
        Payment.objects.create(subscription=self.sub, amount=36, status="paid", provider="zaad", reference="Z-1", paid_at=now)
        uni_sub = Subscription.objects.create(
            plan=self.uni_plan, institution=self.uni["a"]["inst"], status="pending_verification",
            started_at=now, current_period_start=now,
        )
        Payment.objects.create(subscription=uni_sub, amount=150, status="pending", provider="waafi_evc", reference="E-9")
        repo = Repository.objects.create(owner=self.researcher, name="My data", status="active")
        ResearchProject.objects.create(owner=self.researcher, title="Water study", repository=repo)
        ResearchProject.objects.create(owner=self.uni["a"]["student"], institution=self.uni["a"]["inst"], title="Uni study")
        self.as_(self.root)

    def test_list_mixes_individuals_and_universities(self):
        res = self.get("admin/clients")
        self.assertEqual(res.status_code, 200)
        names = {(r["kind"], r["name"]) for r in res.data["results"]}
        # Self-service users and universities; university members and super admins are not clients.
        self.assertIn(("individual", self.researcher.full_name), names)
        self.assertIn(("university", "Uni A"), names)
        self.assertNotIn(("individual", self.uni["a"]["student"].full_name), names)
        self.assertNotIn(("individual", self.root.full_name), names)
        me = next(r for r in res.data["results"] if r["id"] == str(self.researcher.id))
        self.assertEqual(me["subscription"]["plan"]["slug"], "student-pro")
        self.assertEqual(me["subscription"]["billing_period"], "year")
        self.assertEqual(me["paid"], {"USD": "36.00"})
        self.assertEqual((me["research"], me["repositories"]), (1, 1))
        uni = next(r for r in res.data["results"] if r["name"] == "Uni A")
        self.assertEqual(uni["email"], "admin.a@sores.test")
        self.assertEqual(uni["members"], 3)
        self.assertTrue(uni["pending_payment"])
        s = res.data["summary"]
        self.assertEqual((s["individuals"], s["universities"]), (1, 2))
        self.assertEqual(s["revenue"], {"USD": "36.00"})
        self.assertEqual(s["awaiting_payment"], 1)

    def test_filters(self):
        self.assertEqual([r["kind"] for r in self.get("admin/clients", kind="university").data["results"]], ["university", "university"])
        self.assertEqual(self.get("admin/clients", status="active").data["count"], 1)
        self.assertEqual([r["name"] for r in self.get("admin/clients", status="none").data["results"]], ["Uni B"])
        self.assertEqual(self.get("admin/clients", plan="university-pro").data["results"][0]["name"], "Uni A")
        self.assertEqual(self.get("admin/clients", search="admin.b@").data["results"][0]["name"], "Uni B")
        self.assertEqual(self.get("admin/clients", kind="nope").status_code, 400)
        self.assertEqual(self.get("admin/clients", page_size=1).data["count"], 3)

    def test_individual_detail(self):
        res = self.get(f"admin/clients/individual/{self.researcher.id}")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.data["profile"]["email"], self.researcher.email)
        self.assertEqual(len(res.data["subscriptions"]), 1)
        self.assertEqual(res.data["payments"][0]["reference"], "Z-1")
        self.assertEqual(res.data["paid_total"], {"USD": "36.00"})
        self.assertEqual(res.data["research"]["total"], 1)
        self.assertEqual(res.data["repositories"][0]["research"], 1)
        # A university member is not an individual client.
        self.assertEqual(self.get(f"admin/clients/individual/{self.uni['a']['student'].id}").status_code, 404)

    def test_university_detail(self):
        res = self.get(f"admin/clients/university/{self.uni['a']['inst'].id}")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.data["profile"]["name"], "Uni A")
        self.assertEqual(res.data["members"]["by_role"], {"admin": 1, "lecturer": 1, "student": 1})
        self.assertEqual(res.data["payments"][0]["status"], "pending")
        self.assertEqual(res.data["research"]["total"], 1)

    def test_only_super_admin(self):
        for user in (self.researcher, self.uni["a"]["admin"]):
            self.as_(user)
            self.assertEqual(self.get("admin/clients").status_code, 403)
            self.assertEqual(self.get(f"admin/clients/individual/{self.researcher.id}").status_code, 403)
