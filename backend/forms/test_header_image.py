"""AI header image: POST forms/<id>/theme/banner/generate (only on request; saved like an uploaded banner)."""

import base64
from unittest import mock

from django.test import override_settings

from accounts.models import AuditLog
from accounts.testing import API
from billing.testing import give_plan

from . import header_image
from .models import Form
from .tests import FormsBase

PNG = b"\x89PNG\r\n\x1a\n" + b"0" * 40
LOCMEM = {"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache", "LOCATION": "header-image-tests"}}


class HeaderImageTests(FormsBase):
    def setUp(self):
        super().setUp()
        give_plan(self.owner, "pro")
        self.form = self.new_form()
        self.url = f"forms/{self.form['id']}/theme/banner/generate"

    def gen(self, data=None):
        return self.post(self.url, data or {})

    def test_saves_banner_like_an_upload(self):
        self.patch(f"forms/{self.form['id']}", {"settings": {"theme": {"cover": "waves"}}})
        with mock.patch.object(header_image, "generate", return_value=(PNG, "png")) as gen:
            res = self.gen({"hint": "blue sea, calm"})
        self.assertEqual(res.status_code, 200, res.data)
        self.assertEqual((res.data["theme"]["cover"], res.data["settings"]["theme"]["cover"]), ("", ""))
        self.assertTrue(res.data["theme"]["banner_url"])
        self.assertEqual(gen.call_args.args[1], "blue sea, calm")
        form = Form.objects.get(pk=self.form["id"])
        self.assertTrue(form.banner.name.endswith(".png"))
        self.assertTrue(AuditLog.objects.filter(action="form.banner_generated").exists())
        self.client.credentials()
        img = self.client.get(API + res.data["theme"]["banner_url"].lstrip("/"))
        self.assertEqual((img.status_code, img["Content-Type"]), (200, "image/png"))

    def test_replaces_old_banner(self):
        with mock.patch.object(header_image, "generate", return_value=(PNG, "png")):
            self.gen()
            first = Form.objects.get(pk=self.form["id"]).banner.name
            self.gen()
        self.assertNotEqual(Form.objects.get(pk=self.form["id"]).banner.name, first)

    def test_unavailable_keeps_banner(self):
        with mock.patch.object(header_image, "generate", side_effect=header_image.ImageUnavailable("gemini: 429")):
            res = self.gen()
        self.assertEqual((res.status_code, res.data["code"]), (503, "image_unavailable"))
        self.assertFalse(Form.objects.get(pk=self.form["id"]).banner)

    def test_plan_gate_and_editor_access(self):
        give_plan(self.owner, "free")
        with mock.patch.object(header_image, "generate") as gen:
            res = self.gen()
            self.assertEqual((res.status_code, res.data["code"]), (403, "plan_feature"))
            self.as_(self.other)
            self.assertIn(self.gen().status_code, (403, 404))
        gen.assert_not_called()

    def test_hint_too_long(self):
        with mock.patch.object(header_image, "generate") as gen:
            self.assertEqual(self.gen({"hint": "x" * 301}).status_code, 400)
        gen.assert_not_called()

    @override_settings(CACHES=LOCMEM, HEADER_IMAGES_PER_USER_DAY=2)
    def test_daily_limit_and_failures_are_given_back(self):
        from django.core.cache import cache
        cache.clear()
        with mock.patch.object(header_image, "generate", side_effect=header_image.ImageUnavailable("x")):
            self.assertEqual(self.gen().status_code, 503)  # a failure does not count
        with mock.patch.object(header_image, "generate", return_value=(PNG, "png")):
            self.assertEqual(self.gen().status_code, 200)
            self.assertEqual(self.gen().status_code, 200)
            res = self.gen()
        self.assertEqual((res.status_code, res.data["code"]), (429, "image_limit"))


class HeaderImageProviderTests(FormsBase):
    def setUp(self):
        super().setUp()
        self.form = Form(title="Hooyada iyo nafaqada", description="Survey on child nutrition in Hargeisa")

    def test_prompt_uses_title_description_hint_and_forbids_text(self):
        p = header_image.prompt_for(self.form, "watercolour")
        for part in ("Hooyada iyo nafaqada", "child nutrition", "watercolour", "no text"):
            self.assertIn(part, p)

    @override_settings(OPENAI_API_KEY="o", GEMINI_API_KEY="g")
    def test_openai_first_then_gemini(self):
        gem = {"candidates": [{"content": {"parts": [{"inlineData": {"data": base64.b64encode(PNG).decode()}}]}}]}
        import urllib.error
        calls = []

        def post(url, body, headers, timeout=120):
            calls.append(url)
            if "openai" in url:
                raise urllib.error.HTTPError(url, 429, "quota", {}, None)
            return gem
        with mock.patch.object(header_image, "_post", side_effect=post):
            self.assertEqual(header_image.generate(self.form), (PNG, "png"))
        self.assertIn("openai.com", calls[0])
        self.assertIn("generativelanguage", calls[1])

    @override_settings(OPENAI_API_KEY="", GEMINI_API_KEY="g")
    def test_rejects_non_images(self):
        bad = {"candidates": [{"content": {"parts": [{"inlineData": {"data": base64.b64encode(b"<svg>").decode()}}]}}]}
        with mock.patch.object(header_image, "_post", return_value=bad):
            with self.assertRaises(header_image.ImageUnavailable):
                header_image.generate(self.form)

    @override_settings(OPENAI_API_KEY="", GEMINI_API_KEY="")
    def test_no_keys(self):
        with self.assertRaises(header_image.ImageUnavailable):
            header_image.generate(self.form)
