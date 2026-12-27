"""T083: the Super Admin usage and cost page."""

from datetime import timedelta

from django.test import override_settings
from django.utils import timezone

from thesis.models import GenerationJob

from .base import ThesisBase

PRICES = {"openai": (1.0, 4.0), "gemini": (0.5, 2.0)}


class UsageTests(ThesisBase):
    def setUp(self):
        super().setUp()
        self.a = self.new_thesis(title="Thesis A")
        self.b = self.new_thesis(owner=self.other, title="Thesis B")
        J = GenerationJob
        J.objects.create(thesis=self.a, kind=J.Kind.CHAPTER, status=J.Status.DONE, provider="openai",
                         input_tokens=1_000_000, output_tokens=100_000)
        J.objects.create(thesis=self.a, kind=J.Kind.RESEARCH, status=J.Status.DONE, provider="gemini",
                         input_tokens=200_000, output_tokens=50_000)
        J.objects.create(thesis=self.a, kind=J.Kind.DOCUMENT, status=J.Status.DONE, provider="none")
        J.objects.create(thesis=self.b, kind=J.Kind.CHAPTER, status=J.Status.FAILED, provider="openai",
                         input_tokens=10_000, output_tokens=0)
        old = J.objects.create(thesis=self.b, kind=J.Kind.CHAPTER, status=J.Status.DONE, provider="openai",
                               input_tokens=9_000_000, output_tokens=0)
        J.objects.filter(pk=old.pk).update(created_at=timezone.now() - timedelta(days=90))

    def test_super_admin_only(self):
        self.as_(self.student)
        self.assertEqual(self.get("admin/thesis/usage").status_code, 403)

    @override_settings(THESIS_COST=PRICES)
    def test_totals_per_user_and_thesis_with_cost(self):
        self.as_(self.root)
        res = self.get("admin/thesis/usage", days=30)
        self.assertEqual(res.status_code, 200)
        d = res.data
        self.assertTrue(d["priced"])
        self.assertEqual(d["total"]["jobs"], 4)  # the 90-day-old job is outside the window
        self.assertEqual(d["total"]["failed"], 1)
        self.assertEqual(d["total"]["input_tokens"], 1_210_000)
        # openai: 1.01M in x $1 + 0.1M out x $4 = 1.41; gemini: 0.2M x 0.5 + 0.05M x 2 = 0.2
        self.assertAlmostEqual(d["total"]["cost"], 1.61, places=4)
        first = d["users"][0]
        self.assertEqual(first["user"]["email"], self.student.email)
        self.assertEqual(first["jobs"], 3)
        self.assertAlmostEqual(first["cost"], 1.6, places=4)
        self.assertEqual(d["theses"][0]["title"], "Thesis A")
        kinds = {k["kind"]: k for k in d["kinds"]}
        self.assertEqual(kinds["chapter"]["jobs"], 2)
        self.assertIn("writer", d["models"])
        # a wider window includes the old job
        self.assertEqual(self.get("admin/thesis/usage", days=120).data["total"]["jobs"], 5)

    @override_settings(THESIS_COST={"openai": (0, 0), "gemini": (0, 0)})
    def test_no_prices_means_tokens_only(self):
        self.as_(self.root)
        d = self.get("admin/thesis/usage").data
        self.assertFalse(d["priced"])
        self.assertIsNone(d["total"]["cost"])
        self.assertEqual(d["total"]["output_tokens"], 150_000)
