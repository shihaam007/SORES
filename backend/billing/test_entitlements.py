"""Plan limits are enforced by the server: Free by default, paid plans only once they are paid for."""

from accounts.testing import RBACBase

from . import catalog, entitlements
from .models import Subscription
from .testing import give_plan


class EntitlementTests(RBACBase):
    def test_free_by_default(self):
        ent = entitlements.for_user(self.researcher)
        self.assertEqual(ent.tier, "free")
        self.assertEqual(ent.limits, catalog.LIMITS["free"])
        self.assertFalse(ent.has("ai_assistant"))

    def test_unpaid_plan_unlocks_nothing(self):
        give_plan(self.researcher, "pro")
        self.assertEqual(entitlements.for_user(self.researcher).tier, "pro")
        Subscription.objects.filter(user=self.researcher, status="active").update(status="pending_payment")
        self.assertEqual(entitlements.for_user(self.researcher).tier, "free")

    def test_institution_admins_and_staff_are_unlimited_members_keep_their_own_plan(self):
        for user in (self.uni["a"]["admin"], self.root):
            ent = entitlements.for_user(user)
            self.assertIsNone(ent.limit("max_projects"))
            self.assertTrue(ent.has("csv_export"))
        # Students and lecturers: their personal plan (Free here), even inside a university.
        for user in (self.uni["a"]["student"], self.uni["a"]["lecturer"]):
            ent = entitlements.for_user(user)
            self.assertEqual((ent.tier, ent.limit("max_projects")), ("free", 2))
        give_plan(self.uni["a"]["student"], "pro")
        self.assertEqual(entitlements.for_user(self.uni["a"]["student"]).tier, "pro")

    def test_admin_edited_limits_win(self):
        give_plan(self.researcher, "plus", limits={**catalog.LIMITS["plus"], "max_projects": 7})
        self.assertEqual(entitlements.for_user(self.researcher).limit("max_projects"), 7)

    def test_project_limit(self):
        self.as_(self.researcher)
        for title in ("First study", "Second study"):  # Free: 2 projects
            self.assertEqual(self.post("research/projects", {"title": title}).status_code, 201)
        res = self.post("research/projects", {"title": "Third study"})
        self.assertEqual((res.status_code, res.data["code"]), (403, "plan_limit"))
        give_plan(self.researcher, "pro")
        self.assertEqual(self.post("research/projects", {"title": "Third study"}).status_code, 201)

    def test_me_reports_usage(self):
        self.as_(self.researcher)
        usage = self.get("me").data["plan_usage"]
        self.assertEqual((usage["tier"], usage["used"]["max_projects"]), ("free", 0))

    def test_public_catalog(self):
        data = self.client.get("/api/v1/public/plans").data["catalog"]
        self.assertEqual(data["free"]["limits"], catalog.LIMITS["free"])
        self.assertEqual({p["key"] for p in data["plans"]["academic"]}, {"plus", "pro", "scale"})
        self.assertTrue(data["compare"])
