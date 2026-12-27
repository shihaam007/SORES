"""US5: the pure-Python statistics against textbook values (research.md R7)."""

import math
import statistics

from django.test import SimpleTestCase

from thesis.analysis import stats


class DistributionTests(SimpleTestCase):
    def test_critical_values_give_five_percent(self):
        self.assertAlmostEqual(stats.chi2_sf(3.841459, 1), 0.05, places=5)
        self.assertAlmostEqual(stats.chi2_sf(5.991465, 2), 0.05, places=5)
        self.assertAlmostEqual(stats.chi2_sf(18.307038, 10), 0.05, places=5)
        self.assertAlmostEqual(stats.t_p_two_sided(2.228139, 10), 0.05, places=5)
        self.assertAlmostEqual(stats.t_p_two_sided(12.706205, 1), 0.05, places=5)
        self.assertAlmostEqual(stats.f_sf(3.885294, 2, 12), 0.05, places=5)
        self.assertAlmostEqual(stats.f_sf(4.964603, 1, 10), 0.05, places=5)

    def test_closed_forms(self):
        # chi-square with 2 df: p = exp(-x/2); F with d1 = 2: p = (1 + 2F/d2)^(-d2/2)
        for x in (0.5, 2.0, 7.3):
            self.assertAlmostEqual(stats.chi2_sf(x, 2), math.exp(-x / 2), places=10)
        self.assertAlmostEqual(stats.f_sf(12, 2, 6), 5 ** -3, places=10)
        self.assertEqual(stats.chi2_sf(0, 3), 1.0)
        self.assertAlmostEqual(stats.t_p_two_sided(0, 5), 1.0, places=10)


class DescriptiveTests(SimpleTestCase):
    def test_descriptives(self):
        d = stats.descriptives([2, 4, 4, 4, 5, 5, 7, 9, None])
        self.assertEqual(d["n"], 8)
        self.assertEqual(d["mean"], 5)
        self.assertAlmostEqual(d["sd"], math.sqrt(32 / 7))
        self.assertEqual(d["median"], 4.5)
        self.assertEqual((d["min"], d["max"]), (2, 9))
        self.assertEqual(stats.descriptives([])["n"], 0)

    def test_frequencies(self):
        f = stats.frequencies(["a", "b", "a", "", None, "c", "a"])
        self.assertEqual(f[0], ("a", 3, 60.0))
        self.assertEqual([c for c, _, _ in f], ["a", "b", "c"])
        self.assertEqual([c for c, _, _ in stats.frequencies(["x", "y", "y"], order=["x", "y"])], ["x", "y"])


class TestTests(SimpleTestCase):
    def test_chi_square_2x2(self):
        x = ["A"] * 30 + ["B"] * 70
        y = ["yes"] * 10 + ["no"] * 20 + ["yes"] * 30 + ["no"] * 40
        r = stats.chi_square(x, y)
        self.assertAlmostEqual(r["statistic"], 4 / 12 + 4 / 18 + 4 / 28 + 4 / 42, places=10)
        self.assertEqual(r["df"], 1)
        self.assertAlmostEqual(r["p"], 0.3730, places=4)
        self.assertEqual(r["result"], "not significant")
        self.assertEqual(r["crosstab"]["counts"], [[20, 10], [40, 30]])  # columns sorted: no, yes

    def test_chi_square_skips_small_expected_counts(self):
        r = stats.chi_square(["a", "a", "b", "b"], ["x", "y", "x", "y"])
        self.assertIsNone(r["statistic"])
        self.assertIn("expected count", r["skipped_reason"])
        self.assertIn("two different", stats.chi_square(["a"] * 30, ["x", "y"] * 15)["skipped_reason"])

    def test_welch_t(self):
        r = stats.t_test(["a"] * 5 + ["b"] * 5, [1, 2, 3, 4, 5, 3, 4, 5, 6, 7])
        self.assertAlmostEqual(r["statistic"], -2.0)
        self.assertAlmostEqual(r["df"], 8.0)
        self.assertAlmostEqual(r["p"], 0.0805, places=4)
        self.assertEqual([g["mean"] for g in r["groups"]], [3, 5])
        self.assertIn("exactly two", stats.t_test(["a", "b", "c"] * 3, list(range(9)))["skipped_reason"])

    def test_anova(self):
        r = stats.anova(["a"] * 3 + ["b"] * 3 + ["c"] * 3, [1, 2, 3, 4, 5, 6, 7, 8, 9])
        # group means 2, 5, 8: SSB = 54, SSW = 6, F = (54 / 2) / (6 / 6) = 27, p = (1 + 2 * 27 / 6)^-3
        self.assertAlmostEqual(r["statistic"], 27.0)
        self.assertEqual(r["df"], [2, 6])
        self.assertAlmostEqual(r["p"], 0.001, places=10)
        self.assertAlmostEqual(r["eta_squared"], 0.9)
        self.assertEqual(r["result"], "significant")
        self.assertIn("three or more", stats.anova(["a", "b"] * 4, list(range(8)))["skipped_reason"])

    def test_pearson_and_regression(self):
        x, y = [1, 2, 3, 4, 5], [2, 4, 5, 4, 5]
        r = stats.pearson(x, y)
        self.assertAlmostEqual(r["r"], 6 / math.sqrt(60))
        self.assertAlmostEqual(r["p"], 0.1240, places=4)
        g = stats.regression(x, y)
        self.assertAlmostEqual(g["slope"], 0.6)
        self.assertAlmostEqual(g["intercept"], 2.2)
        self.assertAlmostEqual(g["r_squared"], 0.6)
        self.assertAlmostEqual(g["statistic"], 4.5)
        self.assertAlmostEqual(g["p"], r["p"], places=10)
        self.assertIn("five", stats.pearson([1, 2], [3, 4])["skipped_reason"])
        self.assertIn("same value", stats.pearson([1] * 6, list(range(6)))["skipped_reason"])

    def test_cronbach_alpha(self):
        items = [[2, 3, 3, 4, 5], [3, 3, 4, 4, 5], [2, 4, 3, 5, 5]]
        r = stats.cronbach_alpha(items)
        self.assertAlmostEqual(r["alpha"], 1.5 * (1 - 3.7 / 9.5))
        self.assertEqual(r["result"], "excellent")
        self.assertEqual(r["items"], 3)
        self.assertIn("two items", stats.cronbach_alpha([[1, 2, 3, 4, 5]])["skipped_reason"])
        self.assertEqual(stats.reliability_label(0.72), "acceptable")
        self.assertAlmostEqual(statistics.fmean([1, 2]), 1.5)
