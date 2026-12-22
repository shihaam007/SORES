"""Checkout: Free at once; paid plans open only after the server confirms the payment with the gateway."""

import hashlib
import hmac
import json
import time
from unittest import mock

from django.test import override_settings

from accounts.testing import RBACBase

from django.utils import timezone

from . import entitlements
from .models import AcademicVerification, Payment, PaymentEvent, Subscription

WAAFI = {"ENV": "sandbox", "MERCHANT_UID": "M-test", "STORE_ID": "S-test", "HPP_KEY": "K-test",
         "WEBHOOK_SECRET": "whsec-test", "CARD_METHOD": ""}
NO_WAAFI = {"ENV": "sandbox", "MERCHANT_UID": "", "STORE_ID": "", "HPP_KEY": "", "WEBHOOK_SECRET": "", "CARD_METHOD": ""}


def verify(user):
    AcademicVerification.objects.create(user=user, institutional_email=f"{user.pk}@uni.edu.so", institution_name="Uni",
                                        status="verified", submitted_at=timezone.now())


class FakeWaafi:
    """Stands in for WaafiPay's /asm endpoint in tests: records requests, answers what the test sets."""

    def __init__(self):
        self.calls = []
        self.status = None  # HPP_GETTRANINFO answer: None = unknown reference (not paid yet)
        self.amount = None
        self.transaction = "T-1"

    def __call__(self, url, body):
        self.calls.append(body)
        p = body["serviceParams"]
        if body["serviceName"] == "HPP_PURCHASE":
            ref = p["transactionInfo"]["referenceId"]
            return {"responseCode": "2001", "params": {"hppUrl": f"https://sandbox.waafipay.test/hpp/{ref}",
                                                       "orderId": "O-1", "referenceId": ref}}
        if body["serviceName"] == "HPP_GETTRANINFO":
            if self.status is None:
                return {"responseCode": "5310", "responseMsg": "RCS_NO_TRANSACTION"}
            if self.status == "user_cancelled":
                return {"responseCode": "5306", "responseMsg": "RCS_HPP_USERACTION_CANCELLED"}
            return {"responseCode": "2001", "params": {
                "status": self.status, "transactionId": self.transaction, "referenceId": p["referenceId"],
                "tranAmount": self.amount, "currency": "USD"}}
        return {"responseCode": "5000"}


@override_settings(WAAFIPAY=WAAFI, PUBLIC_API_URL="https://api.sores.test/api/v1", FRONTEND_URL="https://app.sores.test")
class CheckoutTests(RBACBase):
    def setUp(self):
        super().setUp()
        self.fake = FakeWaafi()
        patcher = mock.patch("billing.gateways._post_json", self.fake)
        patcher.start()
        self.addCleanup(patcher.stop)
        self.user = self.researcher
        self.user.account_type = "academic"
        self.user.save(update_fields=["account_type"])
        # These tests are about payments: the person's academic status is already verified.
        verify(self.user)
        self.as_(self.user)

    def start(self, plan="pro", period="year", seats=1):
        return self.post("billing/checkout/start", {"plan": plan, "billing_period": period, "seats": seats})

    def pay(self, method="evc_plus", phone="0612345678", **extra):
        return self.post("billing/checkout/pay", {"method": method, "phone": phone, **extra})

    def sub(self):
        return Subscription.objects.exclude(status="cancelled").get(user=self.user)

    def returned(self, ref, outcome="success"):
        return self.client.get(f"/api/v1/billing/return/waafipay/{ref}", {"outcome": outcome})

    # -------------------------------------------------------------- free / start
    def test_free_is_active_at_once_without_payment(self):
        res = self.start("free")
        self.assertEqual((res.status_code, res.data["next"]), (201, "/dashboard"))
        self.assertEqual(self.sub().status, "active")
        self.assertFalse(Payment.objects.exists())
        self.assertEqual(self.get("billing/checkout").status_code, 404)

    def test_paid_plan_waits_with_the_server_price(self):
        res = self.start("pro", "year")
        self.assertEqual((res.status_code, res.data["next"]), (201, "/checkout"))
        self.assertEqual(self.sub().status, "pending_payment")
        data = self.get("billing/checkout").data
        self.assertEqual((data["plan"]["key"], data["billing_period"], data["total"]), ("pro", "year", "360.00"))
        self.assertEqual(entitlements.for_user(self.user).tier, "free")  # nothing unlocked before payment

    def test_scale_is_priced_per_user(self):
        self.start("scale", "year", seats=3)
        self.assertEqual(self.get("billing/checkout").data["total"], "2520.00")  # 70 x 12 x 3
        self.pay(seats=5)
        self.assertEqual(Payment.objects.get().amount, 4200)

    def test_upgrade_from_free(self):
        self.start("free")
        self.start("plus", "month")
        self.assertEqual((self.sub().plan.slug, self.sub().status), ("plus-academic", "pending_payment"))
        self.assertEqual(self.start("free").status_code, 201)  # changed their mind: back on Free
        self.assertEqual(self.sub().status, "active")

    # -------------------------------------------------------------- pay
    def test_pay_opens_the_gateway_page_once(self):
        self.start()
        res = self.pay()
        self.assertEqual(res.status_code, 200, res.data)
        self.assertEqual(res.data["status"], "redirect")
        p = Payment.objects.get()
        self.assertTrue(res.data["redirect_url"].endswith(p.merchant_reference))
        sent = self.fake.calls[0]["serviceParams"]
        self.assertEqual(sent["payerInfo"]["subscriptionId"], "252612345678")
        self.assertEqual(sent["transactionInfo"]["amount"], "360.00")
        self.assertIn("/billing/return/waafipay/", sent["hppSuccessCallbackUrl"])
        # Double click: the same page again, no second payment.
        again = self.pay()
        self.assertEqual(again.data["redirect_url"], res.data["redirect_url"])
        self.assertEqual(Payment.objects.count(), 1)
        self.assertEqual(self.sub().status, "pending_payment")

    def test_successful_payment_is_confirmed_by_the_server(self):
        self.start()
        ref = self.pay().data["payment"]["reference"]
        # Coming back from the page proves nothing while WaafiPay has no approved transaction.
        res = self.returned(ref)
        self.assertEqual(res.status_code, 302)
        self.assertEqual(res["Location"], f"https://app.sores.test/checkout/result?ref={ref}&returned=success")
        self.assertEqual(Payment.objects.get().status, "pending")
        self.assertEqual(self.sub().status, "pending_payment")
        self.fake.status, self.fake.amount = "Approved", "360"
        self.returned(ref)
        p = Payment.objects.get()
        self.assertEqual((p.status, p.gateway_transaction_id), ("paid", "T-1"))
        sub = self.sub()
        self.assertEqual(sub.status, "active")
        self.assertEqual((sub.current_period_end - sub.current_period_start).days, 365)
        self.assertEqual(entitlements.for_user(self.user).tier, "pro")
        status = self.get(f"billing/payments/{ref}").data
        self.assertEqual((status["payment"]["status"], status["subscription_status"]), ("paid", "active"))

    def test_declined_payment_keeps_the_plan_locked_and_can_be_retried(self):
        self.start()
        ref = self.pay().data["payment"]["reference"]
        self.fake.status = "Declined"
        self.returned(ref, "failure")
        self.assertEqual(Payment.objects.get().status, "failed")
        self.assertEqual(self.sub().status, "pending_payment")
        self.assertEqual(self.get("billing/checkout").data["latest_payment"]["status"], "failed")
        self.fake.status = None
        retry = self.pay(method="zaad", phone="252634567890")
        self.assertEqual(retry.data["status"], "redirect")
        self.assertEqual(Payment.objects.filter(status="pending").count(), 1)

    def test_cancelled_on_the_page_or_at_checkout(self):
        self.start()
        ref = self.pay().data["payment"]["reference"]
        self.fake.status = "user_cancelled"
        self.returned(ref, "failure")
        self.assertEqual(Payment.objects.get().status, "cancelled")
        self.fake.status = None
        self.pay(phone="0619999999")
        self.assertEqual(self.post("billing/checkout/cancel").status_code, 200)
        self.assertEqual(Payment.objects.filter(status="pending").count(), 0)
        self.assertEqual(self.sub().status, "pending_payment")

    def test_wrong_amount_is_not_accepted(self):
        self.start()
        ref = self.pay().data["payment"]["reference"]
        self.fake.status, self.fake.amount = "APPROVED", "1"
        self.returned(ref)
        self.assertEqual(Payment.objects.get().status, "failed")
        self.assertEqual(self.sub().status, "pending_payment")

    def test_one_gateway_transaction_pays_once(self):
        self.start()
        ref1 = self.pay().data["payment"]["reference"]
        self.fake.status, self.fake.amount = "APPROVED", "360"
        self.returned(ref1)
        other = self.make("other@sores.test", "researcher")
        other.account_type = "academic"
        other.save(update_fields=["account_type"])
        verify(other)
        self.as_(other)
        self.fake.status = None
        self.start()
        ref2 = self.pay().data["payment"]["reference"]
        self.fake.status = "APPROVED"  # same transaction id T-1 again
        self.returned(ref2)
        self.assertEqual(Payment.objects.get(merchant_reference=ref2).status, "pending")
        self.assertEqual(Subscription.objects.get(user=other).status, "pending_payment")

    def test_wallet_number_is_checked(self):
        self.start()
        res = self.pay(phone="12")
        self.assertEqual(res.status_code, 400)
        self.assertIn("phone", res.data)

    # -------------------------------------------------------------- webhooks
    def webhook(self, body, *, secret="whsec-test", event_id="evt-1", ts=None, signature=None):
        raw = json.dumps(body).encode()
        ts = str(ts or int(time.time()))
        sig = signature or hmac.new(secret.encode(), f"{ts}.{event_id}.".encode() + raw, hashlib.sha256).hexdigest()
        return self.client.post("/api/v1/billing/webhooks/waafipay", raw, content_type="application/json",
                                HTTP_X_WEBHOOK_TIMESTAMP=ts, HTTP_X_WEBHOOK_EVENT_ID=event_id,
                                HTTP_X_WEBHOOK_SIGNATURE_ALG="HMAC-SHA256", HTTP_X_WEBHOOK_SIGNATURE=sig)

    def approved(self, ref, amount="360.00", tx="T-9"):
        return {"event": "authorization", "merchant_uid": "M-test", "payment": {
            "transaction_id": tx, "reference_id": ref, "amount": amount, "currency": "USD", "status": "APPROVED",
            "payment_method": "MWALLET_ACCOUNT"}}

    def test_signed_webhook_activates_once(self):
        self.start()
        ref = self.pay().data["payment"]["reference"]
        self.client.credentials()
        self.assertEqual(self.webhook(self.approved(ref)).status_code, 200)
        self.assertEqual(self.sub().status, "active")
        self.assertEqual(Payment.objects.get().gateway_transaction_id, "T-9")
        again = self.webhook(self.approved(ref))  # WaafiPay retries with the same event id
        self.assertTrue(again.data["duplicate"])
        self.assertEqual(PaymentEvent.objects.count(), 1)

    def test_forged_or_old_webhooks_are_refused(self):
        self.start()
        ref = self.pay().data["payment"]["reference"]
        self.client.credentials()
        self.assertEqual(self.webhook(self.approved(ref), secret="wrong").status_code, 401)
        self.assertEqual(self.webhook(self.approved(ref), ts=int(time.time()) - 3600).status_code, 401)
        self.assertEqual(self.client.post("/api/v1/billing/webhooks/waafipay", self.approved(ref),
                                          format="json").status_code, 401)
        ping = self.client.post("/api/v1/billing/webhooks/waafipay", {"event": "webhook.test"}, format="json")
        self.assertEqual(ping.status_code, 200)
        self.assertEqual(self.sub().status, "pending_payment")
        self.assertFalse(PaymentEvent.objects.exists())

    def test_declined_webhook(self):
        self.start()
        ref = self.pay().data["payment"]["reference"]
        body = self.approved(ref)
        body["event"], body["payment"]["status"] = "declined", "CANCELLED"
        self.client.credentials()
        self.webhook(body)
        self.assertEqual(Payment.objects.get().status, "cancelled")
        self.assertEqual(self.sub().status, "pending_payment")

    # -------------------------------------------------------------- bank transfer and admin
    def test_bank_transfer_waits_for_the_sores_team(self):
        self.start("plus", "month")
        res = self.pay(method="bank", phone="", reference="TRX-77")
        self.assertEqual(res.data["status"], "awaiting_confirmation")
        p = Payment.objects.get()
        self.assertEqual((p.provider, p.reference, p.gateway), ("cash", "TRX-77", ""))
        self.as_(self.root)
        self.assertEqual(self.post(f"admin/payments/{p.id}/approve").status_code, 200)
        self.assertEqual(self.sub().status, "active")

    def test_admin_cannot_mark_online_payments_paid(self):
        self.start()
        self.pay()
        p = Payment.objects.get()
        self.as_(self.root)
        self.assertEqual(self.post(f"admin/payments/{p.id}/approve").status_code, 400)
        self.assertEqual(self.patch(f"admin/payments/{p.id}/status", {"status": "paid"}).status_code, 400)
        self.fake.status, self.fake.amount = "APPROVED", "360"
        self.assertEqual(self.post(f"admin/payments/{p.id}/check").data["status"], "paid")
        self.assertEqual(self.sub().status, "active")

    def test_admin_switches_methods_off(self):
        self.as_(self.root)
        res = self.client.put("/api/v1/admin/billing/payment-methods", {"disabled": ["zaad", "card"]}, format="json")
        self.assertEqual(res.status_code, 200)
        states = {m["key"]: m for m in res.data["methods"]}
        self.assertEqual((states["zaad"]["reason"], states["evc_plus"]["available"]), ("disabled", True))
        self.as_(self.user)
        self.start()
        self.assertEqual(self.pay(method="zaad", phone="252634567890").status_code, 400)


@override_settings(WAAFIPAY=NO_WAAFI)
class NoGatewayTests(RBACBase):
    def test_without_credentials_nothing_is_simulated(self):
        u = self.researcher
        u.account_type = "academic"
        u.save(update_fields=["account_type"])
        self.as_(u)
        self.post("billing/checkout/start", {"plan": "pro", "billing_period": "month"})
        methods = {m["key"]: m for m in self.get("billing/checkout").data["methods"]}
        self.assertEqual(methods["evc_plus"]["reason"], "not_configured")
        self.assertTrue(methods["bank"]["available"])
        res = self.post("billing/checkout/pay", {"method": "evc_plus", "phone": "0612345678"})
        self.assertEqual(res.status_code, 400)
        self.assertFalse(Payment.objects.exists())
