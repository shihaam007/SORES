"""
Payment gateways. Today: WaafiPay's Hosted Payment Page (EVC Plus, ZAAD, SAHAL, and cards when WaafiPay
enables them for the merchant). Docs: https://docs.waafipay.com (api-introduction, hpp-api, webhooks).

Rules this module keeps:
- Credentials come only from settings.WAAFIPAY (environment). Nothing is faked: without them
  `configured` is False and checkout shows the methods as unavailable.
- A payment is "paid" only from the server's own check: HPP_GETTRANINFO, or a webhook whose
  HMAC-SHA256 signature is valid. The browser redirect back from the payment page proves nothing.
- responseCode "2001" only means WaafiPay processed the request, not that money moved (its docs say so):
  the transaction's own status decides.
"""

import hashlib
import hmac
import json
import time
import urllib.error
import urllib.request
import uuid
from dataclasses import dataclass, field

from django.conf import settings
from django.utils import timezone

ENDPOINTS = {"sandbox": "https://sandbox.waafipay.com/asm", "production": "https://api.waafipay.net/asm"}
OK = "2001"
# HPP codes from the docs that mean the person stopped or ran out of time.
CANCELLED_CODES = {"5306"}  # RCS_HPP_USERACTION_CANCELLED
TIMEOUT_CODES = {"5309", "5307"}  # RCS_HPP_USERACTION_TIMEOUT, RCS_HPPTOKEN_EXPIRED
WEBHOOK_MAX_AGE = 300  # seconds (docs: reject timestamps older than 5 minutes)

# Our outcome for a gateway status (compared upper-case: WaafiPay mixes APPROVED / approved).
PAID, FAILED, CANCELLED, PENDING = "paid", "failed", "cancelled", "pending"
_STATUS = {"APPROVED": PAID, "DECLINED": FAILED, "FAILED": FAILED, "CANCELLED": CANCELLED, "CANCELED": CANCELLED}


class GatewayError(Exception):
    """The gateway refused the request or could not be reached. Message is safe to show."""


class NotConfigured(GatewayError):
    pass


@dataclass
class Started:
    redirect_url: str
    order_id: str = ""


@dataclass
class Result:
    status: str  # paid | failed | cancelled | pending
    transaction_id: str = ""
    amount: str = ""
    currency: str = ""
    gateway_status: str = ""
    message: str = ""
    raw: dict = field(default_factory=dict)


def _post_json(url, body, timeout=20):
    data = json.dumps(body).encode()
    req = urllib.request.Request(url, data=data, headers={"Content-Type": "application/json"}, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=timeout) as res:  # noqa: S310 (fixed https endpoints)
            return json.loads(res.read().decode() or "{}")
    except (urllib.error.URLError, TimeoutError, ValueError) as exc:
        raise GatewayError("The payment service could not be reached. Please try again.") from exc


class WaafiPay:
    name = "waafipay"

    def __init__(self, conf=None, transport=None):
        self.conf = conf if conf is not None else settings.WAAFIPAY
        # transport(url, body) -> dict. Tests pass a fake; production posts JSON over HTTPS.
        self.transport = transport or _post_json

    @property
    def configured(self):
        c = self.conf
        return bool(c.get("MERCHANT_UID") and c.get("STORE_ID") and c.get("HPP_KEY"))

    @property
    def cards_enabled(self):
        return self.configured and bool(self.conf.get("CARD_METHOD"))

    @property
    def url(self):
        return ENDPOINTS["production" if self.conf.get("ENV") == "production" else "sandbox"]

    def _call(self, service, params):
        if not self.configured:
            raise NotConfigured("Online payment is not available yet.")
        body = {
            "schemaVersion": "1.0",
            "requestId": str(uuid.uuid4()),
            "timestamp": timezone.now().strftime("%Y-%m-%d %H:%M:%S"),
            "channelName": "WEB",
            "serviceName": service,
            "serviceParams": {
                "merchantUid": self.conf["MERCHANT_UID"],
                "storeId": self.conf["STORE_ID"],
                "hppKey": self.conf["HPP_KEY"],
                **params,
            },
        }
        res = self.transport(self.url, body)
        return res if isinstance(res, dict) else {}

    # ----------------------------------------------------------------- start a payment
    def start(self, *, reference, amount, currency, description, method, phone, success_url, failure_url):
        """HPP_PURCHASE: returns the hosted page to send the person to. Nothing is paid yet."""
        if method == "card":
            if not self.cards_enabled:
                raise NotConfigured("Card payments are not available yet.")
            payment_method, payer = self.conf["CARD_METHOD"], {}
        else:
            payment_method, payer = "MWALLET_ACCOUNT", {"subscriptionId": phone}
        res = self._call("HPP_PURCHASE", {
            "paymentMethod": payment_method,
            "hppSuccessCallbackUrl": success_url,
            "hppFailureCallbackUrl": failure_url,
            "hppRespDataFormat": 2,  # GET: we only read our own reference from the URL, then ask WaafiPay
            **({"payerInfo": payer} if payer else {}),
            "transactionInfo": {
                "referenceId": reference,
                "invoiceId": reference,
                "amount": f"{amount:.2f}",
                "currency": currency,
                "description": description[:100],
            },
        })
        params = res.get("params") or {}
        if str(res.get("responseCode")) != OK or not params.get("hppUrl"):
            raise GatewayError(_message(res, "The payment could not be started."))
        return Started(redirect_url=params["hppUrl"], order_id=str(params.get("orderId") or ""))

    # ----------------------------------------------------------------- confirm a payment
    def lookup(self, reference):
        """HPP_GETTRANINFO: the transaction's real status, asked by the server."""
        res = self._call("HPP_GETTRANINFO", {"referenceId": reference})
        code = str(res.get("responseCode") or "")
        params = res.get("params") or {}
        if code in CANCELLED_CODES:
            return Result(CANCELLED, gateway_status=code, message=_message(res, ""), raw=res)
        if code in TIMEOUT_CODES:
            return Result(FAILED, gateway_status=code, message="The payment was not completed in time.", raw=res)
        if code != OK:
            # Unknown reference (the person has not paid yet) or a temporary problem: still pending.
            return Result(PENDING, gateway_status=code, message=_message(res, ""), raw=res)
        state = str(params.get("status") or params.get("tranStatusDesc") or params.get("state") or "")
        return Result(
            _STATUS.get(state.upper(), PENDING),
            transaction_id=str(params.get("transactionId") or ""),
            amount=str(params.get("tranAmount") or params.get("amount") or ""),
            currency=str(params.get("currency") or ""),
            gateway_status=state,
            raw=res,
        )

    # ----------------------------------------------------------------- webhooks
    def verify_webhook(self, headers, raw_body, now=None):
        """
        The parsed body if the request really comes from WaafiPay, else None.
        Signing string: "{X-Webhook-Timestamp}.{X-Webhook-Event-Id}.{raw body}", HMAC-SHA256 with the
        webhook secret, lower-case hex in X-Webhook-Signature. Old timestamps are refused (replays).
        """
        secret = self.conf.get("WEBHOOK_SECRET") or ""
        ts = headers.get("X-Webhook-Timestamp", "")
        event_id = headers.get("X-Webhook-Event-Id", "")
        signature = headers.get("X-Webhook-Signature", "")
        if not (secret and ts and event_id and signature):
            return None
        if headers.get("X-Webhook-Signature-Alg", "HMAC-SHA256").upper() != "HMAC-SHA256":
            return None
        try:
            age = abs((now or time.time()) - int(ts))
        except ValueError:
            return None
        if age > WEBHOOK_MAX_AGE:
            return None
        expected = hmac.new(secret.encode(), f"{ts}.{event_id}.".encode() + raw_body, hashlib.sha256).hexdigest()
        if not hmac.compare_digest(expected, signature.strip().lower()):
            return None
        try:
            body = json.loads(raw_body.decode() or "{}")
        except ValueError:
            return None
        return body if isinstance(body, dict) else None


def webhook_result(body):
    """A verified webhook body -> (our reference, Result)."""
    p = body.get("payment") or {}
    event = str(body.get("event") or "")
    status = str(p.get("status") or "")
    outcome = _STATUS.get(status.upper(), PENDING)
    if event == "refund":
        outcome = PENDING  # refunds are handled by the SORES team, never as a new payment
    return str(p.get("reference_id") or ""), Result(
        outcome,
        transaction_id=str(p.get("transaction_id") or ""),
        amount=str(p.get("amount") if p.get("amount") is not None else ""),
        currency=str(p.get("currency") or ""),
        gateway_status=status,
        raw=body,
    )


def _message(res, default):
    msg = str(res.get("responseMsg") or "").strip()
    return msg if msg and not msg.startswith("RCS_") else (default or msg)


def waafipay():
    return WaafiPay()
