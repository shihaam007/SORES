import io
from decimal import Decimal

from django.core.management import call_command

from accounts.models import AuditLog
from accounts.tests import AdminBase
from billing.models import Payment, Plan, Subscription
from institutions.models import Institution


def mkplan(slug, audience="individual", price="4.00", **kw):
    return Plan.objects.create(
        name=slug.replace("-", " ").title(), slug=slug, audience=audience,
        price=None if price is None else Decimal(price), **kw,
    )


class BillingBase(AdminBase):
    def audit(self, action):
        return AuditLog.objects.filter(action=action).first()

    def inst(self, name="SIMAD", status="approved"):
        return Institution.objects.create(name=name, slug=Institution.unique_slug(name), status=status)

    def sub_for_user(self, user, plan):
        res = self.client.post("/api/v1/admin/subscriptions", {"owner_type": "user", "owner_id": str(user.id), "plan": str(plan.id)}, format="json")
        self.assertEqual(res.status_code, 201, res.data)
        return res.data


class PlanTests(BillingBase):
    def test_access(self):
        self.login_as(self.make("s@example.com"))
        self.assertEqual(self.client.get("/api/v1/admin/plans").status_code, 403)

    def test_create_free_and_paid_with_limits(self):
        free = self.client.post("/api/v1/admin/plans", {"name": "Free", "price": "0", "limits": {"max_forms": 3, "max_responses_per_form": 500}}, format="json")
        self.assertEqual(free.status_code, 201, free.data)
        self.assertTrue(free.data["is_free"])
        self.assertEqual(free.data["slug"], "free")
        paid = self.client.post("/api/v1/admin/plans", {"name": "Pro", "price": "4.00", "limits": {"max_forms": None, "pdf_chats": 50}, "features": {"ai_report": True}}, format="json")
        self.assertEqual((paid.status_code, paid.data["is_free"]), (201, False))
        self.assertEqual(self.client.get("/api/v1/admin/plans?free=true").data["count"], 1)
        self.assertEqual(self.client.get("/api/v1/admin/plans?free=false&audience=individual").data["count"], 1)
        self.assertTrue(AuditLog.objects.filter(action="plan.created", meta__name="Free").exists())

    def test_validation(self):
        def post(**body):
            return self.client.post("/api/v1/admin/plans", {"name": "X", "price": "1", **body}, format="json").status_code
        self.assertEqual(post(limits={"nonsense": 1}), 400)
        self.assertEqual(post(limits={"max_forms": -1}), 400)
        self.assertEqual(post(limits={"max_forms": "5"}), 400)
        self.assertEqual(post(limits={"max_forms": True}), 400)
        self.assertEqual(post(features={"ai_report": "yes"}), 400)
        self.assertEqual(post(price="-3"), 400)
        self.assertEqual(post(currency="DOLLARS"), 400)
        self.assertEqual(post(), 201)
        self.assertEqual(post(), 400)  # slug "x" mar hore ayaa la isticmaalay

    def test_update_logs_what_changed(self):
        p = mkplan("pro", limits={"max_forms": 5})
        res = self.client.patch(f"/api/v1/admin/plans/{p.id}", {"price": "5.00", "is_active": False}, format="json")
        self.assertEqual(res.status_code, 200, res.data)
        changes = self.audit("plan.updated").meta["changes"]
        self.assertEqual(changes["price"], ["4.00", "5.00"])
        self.assertEqual(changes["is_active"], ["True", "False"])
        self.assertNotIn("name", changes)

    def test_delete_rules_and_audience_lock(self):
        used, unused = mkplan("used"), mkplan("unused", price="9.00")
        self.sub_for_user(self.make("s@example.com"), used)
        self.assertEqual(self.client.delete(f"/api/v1/admin/plans/{used.id}").status_code, 400)
        self.assertEqual(self.client.patch(f"/api/v1/admin/plans/{used.id}", {"audience": "institution"}, format="json").status_code, 400)
        self.assertEqual(self.client.delete(f"/api/v1/admin/plans/{unused.id}").status_code, 204)
        self.assertIsNotNone(self.audit("plan.deleted"))

    def test_seed_is_idempotent_and_keeps_edits(self):
        call_command("seed_plans", stdout=io.StringIO())
        self.assertEqual(Plan.objects.count(), 5)  # + University Pro (migration)
        Plan.objects.filter(slug="free").update(price=Decimal("1.00"))
        call_command("seed_plans", stdout=io.StringIO())
        self.assertEqual(Plan.objects.count(), 5)  # + University Pro (migration)
        self.assertEqual(Plan.objects.get(slug="free").price, Decimal("1.00"))
        self.assertTrue(Plan.objects.get(slug="institution").price is None)
        names = [p["name"] for p in self.client.get("/api/v1/admin/plans").data["results"]]
        self.assertEqual(names, ["Free", "Student Pro", "Researcher", "Institution", "University Pro"])


class SubscriptionTests(BillingBase):
    def test_lifecycle_for_user(self):
        user, plan = self.make("s@example.com"), mkplan("pro")
        sub = self.sub_for_user(user, plan)
        self.assertEqual((sub["status"], sub["owner"]["email"], sub["plan"]["slug"]), ("active", "s@example.com", "pro"))
        self.assertIsNotNone(sub["current_period_end"])  # plan lacag leh -> muddo
        url = f"/api/v1/admin/subscriptions/{sub['id']}"
        self.assertEqual(self.client.post(f"{url}/suspend", {}, format="json").status_code, 400)
        self.assertEqual(self.client.post(f"{url}/suspend", {"reason": "chargeback"}, format="json").data["status"], "suspended")
        self.assertEqual(self.client.post(f"{url}/suspend", {"reason": "twice"}, format="json").status_code, 400)
        self.assertEqual(self.client.post(f"{url}/activate", {}, format="json").data["status"], "active")
        res = self.client.post(f"{url}/cancel", {"reason": "user left"}, format="json")
        self.assertEqual(res.data["status"], "cancelled")
        self.assertIsNotNone(res.data["cancelled_at"])
        # cancelled waa dhamaad: dib looma hawlgelin karo, mid cusub ayaa la abuuraa
        self.assertEqual(self.client.post(f"{url}/activate", {}, format="json").status_code, 400)
        self.assertEqual([a for a in ("created", "suspended", "activated", "cancelled") if self.audit(f"subscription.{a}")],
                         ["created", "suspended", "activated", "cancelled"])

    def test_one_current_subscription_per_owner(self):
        user, plan = self.make("s@example.com"), mkplan("pro")
        first = self.sub_for_user(user, plan)
        again = self.client.post("/api/v1/admin/subscriptions", {"owner_type": "user", "owner_id": str(user.id), "plan": str(plan.id)}, format="json")
        self.assertEqual(again.status_code, 400)
        self.client.post(f"/api/v1/admin/subscriptions/{first['id']}/cancel", {"reason": "switching"}, format="json")
        self.sub_for_user(user, plan)  # hadda waa la samayn karaa

    def test_owner_and_audience_rules(self):
        indiv, instp = mkplan("pro"), mkplan("uni", "institution", price=None)
        user, approved, pending = self.make("s@example.com"), self.inst("A U"), self.inst("P U", "pending")
        def post(owner_type, owner_id, plan):
            return self.client.post("/api/v1/admin/subscriptions", {"owner_type": owner_type, "owner_id": str(owner_id), "plan": str(plan.id)}, format="json").status_code
        self.assertEqual(post("user", user.id, instp), 400)  # plan jaamacad -> user
        self.assertEqual(post("institution", approved.id, indiv), 400)
        self.assertEqual(post("institution", pending.id, instp), 400)  # lama ansixin
        self.assertEqual(post("user", self.admin.id, indiv), 400)  # super admin
        import uuid
        self.assertEqual(post("user", uuid.uuid4(), indiv), 400)
        inactive = mkplan("old", price="1.00", is_active=False)
        self.assertEqual(post("user", user.id, inactive), 400)
        self.assertEqual(post("institution", approved.id, instp), 201)

    def test_change_plan(self):
        user, a, b = self.make("s@example.com"), mkplan("a"), mkplan("b", price="12.00")
        sub = self.sub_for_user(user, a)
        url = f"/api/v1/admin/subscriptions/{sub['id']}/change-plan"
        self.assertEqual(self.client.post(url, {"plan": str(a.id)}, format="json").status_code, 400)
        res = self.client.post(url, {"plan": str(b.id)}, format="json")
        self.assertEqual((res.status_code, res.data["plan"]["slug"]), (200, "b"))
        log = self.audit("subscription.plan_changed")
        self.assertEqual((log.meta["from"], log.meta["to"]), ("A", "B"))

    def test_filters_and_search(self):
        a, b = mkplan("a"), mkplan("b", "institution", price=None)
        user, inst = self.make("alice@example.com", full_name="Alice"), self.inst("SIMAD")
        self.sub_for_user(user, a)
        self.client.post("/api/v1/admin/subscriptions", {"owner_type": "institution", "owner_id": str(inst.id), "plan": str(b.id)}, format="json")
        get = lambda qs: self.client.get(f"/api/v1/admin/subscriptions{qs}").data["count"]
        self.assertEqual(get(""), 2)
        self.assertEqual(get("?owner_type=institution"), 1)
        self.assertEqual(get("?owner_type=user"), 1)
        self.assertEqual(get("?search=alice"), 1)
        self.assertEqual(get("?search=simad"), 1)
        self.assertEqual(get(f"?plan={a.id}"), 1)
        self.assertEqual(get("?status=suspended"), 0)


class PaymentTests(BillingBase):
    def setUp(self):
        super().setUp()
        self.plan = mkplan("pro", price="4.00")
        self.sub = self.sub_for_user(self.make("s@example.com"), self.plan)

    def pay(self, **body):
        return self.client.post("/api/v1/admin/payments", {"subscription": self.sub["id"], **body}, format="json")

    def test_defaults_from_plan_and_paid_sets_timestamp(self):
        res = self.pay(provider="waafi_evc", reference="EVC-1", status="paid")
        self.assertEqual(res.status_code, 201, res.data)
        self.assertEqual((res.data["amount"], res.data["currency"], res.data["status"]), ("4.00", "USD", "paid"))
        self.assertIsNotNone(res.data["paid_at"])
        self.assertEqual(res.data["recorded_by"]["full_name"], "Admin Boss")
        self.assertEqual(self.pay().data["status"], "pending")
        self.assertTrue(AuditLog.objects.filter(action="payment.recorded", meta__provider="waafi_evc").exists())

    def test_custom_priced_plan_requires_amount(self):
        inst = Institution.objects.create(name="U", slug="u", status="approved")
        custom = mkplan("uni", "institution", price=None)
        sub = self.client.post("/api/v1/admin/subscriptions", {"owner_type": "institution", "owner_id": str(inst.id), "plan": str(custom.id)}, format="json").data
        no_amount = self.client.post("/api/v1/admin/payments", {"subscription": sub["id"]}, format="json")
        self.assertEqual(no_amount.status_code, 400)
        ok = self.client.post("/api/v1/admin/payments", {"subscription": sub["id"], "amount": "1500", "provider": "cash"}, format="json")
        self.assertEqual(ok.status_code, 201, ok.data)
        self.assertEqual(self.client.post("/api/v1/admin/payments", {"subscription": sub["id"], "amount": "-5"}, format="json").status_code, 400)

    def test_status_changes_are_logged(self):
        pid = self.pay().data["id"]
        url = f"/api/v1/admin/payments/{pid}/status"
        res = self.client.patch(url, {"status": "paid", "note": "EVC confirmed"}, format="json")
        self.assertEqual((res.status_code, res.data["status"], res.data["note"]), (200, "paid", "EVC confirmed"))
        self.assertIsNotNone(res.data["paid_at"])
        self.assertEqual(self.client.patch(url, {"status": "paid"}, format="json").status_code, 400)
        self.assertEqual(self.client.patch(url, {"status": "bogus"}, format="json").status_code, 400)
        self.client.patch(url, {"status": "refunded"}, format="json")
        log = AuditLog.objects.filter(action="payment.status_changed").first()
        self.assertEqual((log.meta["from"], log.meta["to"]), ("paid", "refunded"))

    def test_filters_subscription_payment_status_and_summary(self):
        self.pay(status="paid")
        self.pay(status="failed")
        get = lambda qs: self.client.get(f"/api/v1/admin/payments{qs}").data["count"]
        self.assertEqual((get(""), get("?status=paid"), get("?status=failed"), get("?provider=manual")), (2, 1, 1, 2))
        self.assertEqual(get(f"?subscription={self.sub['id']}"), 2)
        self.assertEqual(get("?search=s@example"), 2)
        # subscription-ka: xaaladda lacagta ugu dambeysay waa "failed"
        subs = self.client.get("/api/v1/admin/subscriptions?payment_status=failed").data
        self.assertEqual(subs["count"], 1)
        self.assertEqual(subs["results"][0]["latest_payment_status"], "failed")
        self.assertEqual(self.client.get("/api/v1/admin/subscriptions?payment_status=paid").data["count"], 0)
        summary = self.client.get("/api/v1/admin/billing/summary").data
        self.assertEqual(summary["revenue_paid"], {"USD": "4.00"})
        self.assertEqual(summary["payments"]["failed"]["count"], 1)
        self.assertEqual(summary["subscriptions"]["active"], 1)
        self.assertEqual(summary["plans"][0]["subscribers"], 1)


class ClientSegmentTests(BillingBase):
    def test_rows_show_segment_and_plan_dates(self):
        industry = self.make("co@example.com", "researcher", signup_type="industry")
        self.make("st@example.com", "student", signup_type="student")
        self.inst("Uni A")
        self.sub_for_user(industry, mkplan("biz", segment="industry"))

        rows = {r["name"]: r for r in self.client.get("/api/v1/admin/clients").data["results"]}
        self.assertEqual(rows["co@example.com"]["segment"], "industry")
        self.assertEqual(rows["st@example.com"]["segment"], "academic")
        self.assertEqual(rows["Uni A"]["segment"], "academic")
        sub = rows["co@example.com"]["subscription"]
        self.assertTrue(sub["started_at"] and sub["current_period_start"])

        names = lambda q: {r["name"] for r in self.client.get(f"/api/v1/admin/clients?segment={q}").data["results"]}
        self.assertEqual(names("industry"), {"co@example.com"})
        self.assertEqual(names("academic"), {"st@example.com", "Uni A"})
        self.assertEqual(self.client.get("/api/v1/admin/clients?segment=bogus").status_code, 400)
