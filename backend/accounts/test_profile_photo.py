"""PATCH /me: change or remove the profile photo from the My Account page."""

import shutil
import tempfile
from pathlib import Path

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings
from rest_framework.test import APIClient, APITestCase

from .models import AuditLog, User

PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 64
GIF = b"GIF89a" + b"\x00" * 64


class ProfilePhotoTests(APITestCase):
    def setUp(self):
        self.media = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.media, ignore_errors=True)
        override = override_settings(MEDIA_ROOT=Path(self.media))
        override.enable()
        self.addCleanup(override.disable)
        self.user = User.objects.create_user("me@sores.test", "Str0ng-pass!", full_name="Amina Ali", onboarding_completed=True)
        self.client.force_authenticate(self.user)

    def patch(self, **body):
        with self.captureOnCommitCallbacks(execute=True):
            return self.client.patch("/api/v1/me", body, format="multipart")

    def photo_path(self, url):
        return Path(self.media) / "avatars" / url.rsplit("/", 1)[-1]

    def test_upload_replace_and_remove(self):
        res = self.patch(avatar=SimpleUploadedFile("me.png", PNG, content_type="image/png"), bio="Hello")
        self.assertEqual(res.status_code, 200, res.data)
        first = res.data["avatar_url"]
        self.assertRegex(first, r"^public/avatars/[0-9a-f]{32}\.png$")
        self.assertEqual(res.data["bio"], "Hello")  # other fields still save in the same request
        self.assertTrue(self.photo_path(first).is_file())
        served = APIClient().get(f"/api/v1/{first}")
        self.assertEqual(served.status_code, 200)
        served.close()  # FileResponse keeps the photo open; Windows cannot delete an open file

        res = self.patch(avatar=SimpleUploadedFile("new.png", PNG, content_type="image/png"))
        second = res.data["avatar_url"]
        self.assertNotEqual(first, second)
        self.assertFalse(self.photo_path(first).exists())  # the old file is removed

        res = self.patch(remove_avatar="true")
        self.assertEqual(res.status_code, 200, res.data)
        self.assertIsNone(res.data["avatar_url"])
        self.assertFalse(self.photo_path(second).exists())
        log = AuditLog.objects.filter(action="user.profile_updated").order_by("-created_at").first()
        self.assertEqual(log.meta["changes"]["avatar"], "removed")

    def test_only_real_jpg_png_webp(self):
        fake = SimpleUploadedFile("me.png", b"<html>not an image</html>", content_type="image/png")
        self.assertEqual(self.patch(avatar=fake).status_code, 400)
        gif = SimpleUploadedFile("me.gif", GIF, content_type="image/gif")
        res = self.patch(avatar=gif)
        self.assertEqual(res.status_code, 400)
        self.assertIn("avatar", res.data)
        big = SimpleUploadedFile("big.png", PNG + b"\x00" * (2 * 1024 * 1024), content_type="image/png")
        self.assertEqual(self.patch(avatar=big).status_code, 400)
        self.user.refresh_from_db()
        self.assertFalse(self.user.avatar)

    def test_json_updates_still_work(self):
        res = self.client.patch("/api/v1/me", {"bio": "Plain JSON"}, format="json")
        self.assertEqual((res.status_code, res.data["bio"]), (200, "Plain JSON"))
