"""
The $30 purchase (spec US1, FR-002): unlocked only when the gateway, a signed webhook or a Super Admin
confirms it, exactly once, for the server's price. Plan payments keep working as before.
"""

from unittest import mock

from django.test import override_settings

from accounts.models import AuditLog
from billing.models import Payment, PaymentEvent
from billing.test_checkout import WAAFI, CheckoutTests, FakeWaafi
from thesis import access
from thesis.models import ThesisAccess

from .base import ThesisBase


@override_settings(WAAFIPAY=WAAFI, PUBLIC_API_URL="https://api.sores.test/api/v1", FRONTEND_URL="https://app.sores.test")
class ThesisCheckoutTests(ThesisBase):
    webhook = CheckoutTests.webhook
    approved = CheckoutTests.approved

    def setUp(self):
        super().setUp()
        self.fake = FakeWaafi()
        patcher = mock.patch("billing.gateways._post_json", self.fake)
        patcher.start()
        self.addCleanup(patcher.stop)
        self.as_(self.student)

    def pay(self, method="evc_plus", phone="0612345678", **extra):
        return self.post("thesis/checkout/pay", {"method": method, "phone": phone, **extra})

    def test_summary_shows_the_server_price(self):
        res = self.get("thesis/checkout")
        self.assertEqual(res.status_code, 200, res.data)
        self.assertEqual((res.data["price"], res.data["currency"]), ("30.00", "USD"))
        self.assertTrue(any(m["key"] == "evc_plus" for m in res.data["methods"]))
        self.assertIsNone(res.data["latest_payment"])

    def test_pay_opens_the_gateway_once_for_30_dollars(self):
        res = self.pay()
        self.assertEqual(res.status_code, 200, res.data)
        self.assertEqual(res.data["status"], "redirect")
        p = Payment.objects.get()
        self.assertEqual((p.product, p.user, p.subscription, p.amount), ("thesis_agent", self.student, None, 30))
        self.assertEqual(self.fake.calls[0]["serviceParams"]["transactionInfo"]["amount"], "30.00")
        self.assertEqual(self.pay().data["redirect_url"], res.data["redirect_url"])  # double click
        self.assertEqual(Payment.objects.count(), 1)
        self.assertFalse(access.has_access(self.student))

    def test_amount_in_the_request_is_ignored(self):
        self.pay(amount="1.00")
        self.assertEqual(Payment.objects.get().amount, 30)

    def test_gateway_confirmation_unlocks_once(self):
        ref = self.pay().data["payment"]["reference"]
        res = self.client.get(f"/api/v1/billing/return/waafipay/{ref}", {"outcome": "success"})
        self.assertEqual(res["Location"], f"https://app.sores.test/thesis/checkout?ref={ref}&returned=success")
        self.assertFalse(access.has_access(self.student))  # coming back proves nothing
        self.fake.status, self.fake.amount = "Approved", "30"
        self.client.get(f"/api/v1/billing/return/waafipay/{ref}", {"outcome": "success"})  # asks the gateway again
        status = self.get(f"thesis/checkout/status/{Payment.objects.get().pk}")
        self.assertEqual(status.status_code, 200, status.data)
        self.assertEqual(status.data["payment"]["status"], "paid")
        self.assertTrue(status.data["access"]["has_access"])
        row = ThesisAccess.objects.get(user=self.student)
        self.assertEqual((row.source, row.payment), ("purchase", Payment.objects.get()))
        self.get(f"thesis/checkout/status/{Payment.objects.get().pk}")  # asking again changes nothing
        self.assertEqual(AuditLog.objects.filter(action="thesis.access.purchase").count(), 1)

    def test_signed_webhook_unlocks(self):
        ref = self.pay().data["payment"]["reference"]
        self.client.credentials()
        self.assertEqual(self.webhook(self.approved(ref, amount="30.00")).status_code, 200)
        self.assertTrue(access.has_access(self.student))
        self.assertTrue(self.webhook(self.approved(ref, amount="30.00")).data["duplicate"])
        self.assertEqual(PaymentEvent.objects.count(), 1)

    def test_wrong_amount_does_not_unlock(self):
        ref = self.pay().data["payment"]["reference"]
        self.client.credentials()
        self.webhook(self.approved(ref, amount="3.00"))
        self.assertEqual(Payment.objects.get().status, "failed")
        self.assertFalse(access.has_access(self.student))

    def test_bank_transfer_waits_for_a_super_admin(self):
        res = self.pay(method="bank", phone="", reference="USSD-614")
        self.assertEqual(res.data["status"], "awaiting_confirmation")
        p = Payment.objects.get()
        self.assertEqual((p.provider, p.reference, p.gateway), ("cash", "USSD-614", ""))
        self.as_(self.root)
        listed = self.get("admin/payments").data["results"][0]
        self.assertEqual((listed["product"], listed["subscription_label"]["plan"]), ("thesis_agent", "AI Thesis Agent"))
        self.assertEqual(self.post(f"admin/payments/{p.id}/approve").status_code, 200)
        self.assertTrue(access.has_access(self.student))

    def test_admin_rejects_bank_transfer(self):
        p_id = self.pay(method="bank", phone="", reference="X").data["payment"]["id"]
        self.as_(self.root)
        self.assertEqual(self.post(f"admin/payments/{p_id}/reject", {"reason": "Not received"}).status_code, 200)
        self.assertFalse(access.has_access(self.student))

    def test_admin_marks_bank_transfer_paid_by_status(self):
        p_id = self.pay(method="bank", phone="", reference="X").data["payment"]["id"]
        self.as_(self.root)
        res = self.patch(f"admin/payments/{p_id}/status", {"status": "paid", "note": "Seen"})
        self.assertEqual(res.status_code, 200, res.data)
        self.assertTrue(access.has_access(self.student))

    def test_already_unlocked_cannot_pay_again(self):
        self.give_access(self.student)
        res = self.pay()
        self.assertEqual(res.status_code, 400)
        self.assertEqual(Payment.objects.count(), 0)

    def test_status_of_someone_elses_payment_is_hidden(self):
        p_id = self.pay().data["payment"]["id"]
        self.as_(self.other)
        self.assertEqual(self.get(f"thesis/checkout/status/{p_id}").status_code, 404)

    def test_granted_then_paid_keeps_access_and_remembers_the_payment(self):
        access.grant(self.student, actor=self.root)
        p = Payment.objects.create(product="thesis_agent", user=self.student, amount=30, status="paid")
        row = access.grant_from_payment(p)
        self.assertEqual((row.source, row.payment), ("grant", p))

    def test_plan_checkout_regression(self):
        self.as_(self.root)
        self.assertEqual(self.get("admin/payments").status_code, 200)
