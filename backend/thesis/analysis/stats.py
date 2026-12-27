"""
Statistics for Chapter Four in pure Python (research.md R7): no numpy/scipy, so the tests run on every
machine and the numbers are reproducible.

p-values come from the regularized incomplete gamma and beta functions (Numerical Recipes, ch. 6):
    chi-square  Q(df/2, x/2)
    Student t   I_{df/(df+t^2)}(df/2, 1/2)          (two-sided)
    F           I_{d2/(d2+d1 F)}(d2/2, d1/2)

Every test checks its minimum conditions first. When they fail it returns the same shape with
`skipped_reason` set and no statistic, so Chapter Four can say why a test was not run.
"""

import math
import statistics
from collections import Counter

ALPHA = 0.05
EPS = 3e-14
ITMAX = 400


# ------------------------------------------------------------------ special functions
def _betacf(a, b, x):
    qab, qap, qam = a + b, a + 1.0, a - 1.0
    c, d = 1.0, 1.0 - qab * x / qap
    d = 1.0 / (d if abs(d) > 1e-300 else 1e-300)
    h = d
    for m in range(1, ITMAX + 1):
        m2 = 2 * m
        aa = m * (b - m) * x / ((qam + m2) * (a + m2))
        d = 1.0 + aa * d
        d = 1.0 / (d if abs(d) > 1e-300 else 1e-300)
        c = 1.0 + aa / c if abs(1.0 + aa / c) > 1e-300 else 1e-300
        h *= d * c
        aa = -(a + m) * (qab + m) * x / ((a + m2) * (qap + m2))
        d = 1.0 + aa * d
        d = 1.0 / (d if abs(d) > 1e-300 else 1e-300)
        c = 1.0 + aa / c if abs(1.0 + aa / c) > 1e-300 else 1e-300
        delta = d * c
        h *= delta
        if abs(delta - 1.0) < EPS:
            break
    return h


def betai(a, b, x):
    """Regularized incomplete beta I_x(a, b)."""
    if x <= 0:
        return 0.0
    if x >= 1:
        return 1.0
    bt = math.exp(math.lgamma(a + b) - math.lgamma(a) - math.lgamma(b) + a * math.log(x) + b * math.log1p(-x))
    if x < (a + 1.0) / (a + b + 2.0):
        return bt * _betacf(a, b, x) / a
    return 1.0 - bt * _betacf(b, a, 1.0 - x) / b


def gammaq(a, x):
    """Regularized upper incomplete gamma Q(a, x) = 1 - P(a, x)."""
    if x <= 0:
        return 1.0
    gln = math.lgamma(a)
    if x < a + 1.0:  # series for P
        ap, total = a, 1.0 / a
        delta = total
        for _ in range(ITMAX):
            ap += 1.0
            delta *= x / ap
            total += delta
            if abs(delta) < abs(total) * EPS:
                break
        return max(0.0, 1.0 - total * math.exp(-x + a * math.log(x) - gln))
    b = x + 1.0 - a  # continued fraction for Q
    c, d = 1.0 / 1e-300, 1.0 / b
    h = d
    for i in range(1, ITMAX + 1):
        an = -i * (i - a)
        b += 2.0
        d = an * d + b
        d = 1.0 / (d if abs(d) > 1e-300 else 1e-300)
        c = b + an / c
        c = c if abs(c) > 1e-300 else 1e-300
        delta = d * c
        h *= delta
        if abs(delta - 1.0) < EPS:
            break
    return min(1.0, math.exp(-x + a * math.log(x) - gln) * h)


def chi2_sf(x, df):
    return gammaq(df / 2.0, x / 2.0)


def t_p_two_sided(t, df):
    return betai(df / 2.0, 0.5, df / (df + t * t))


def f_sf(f, d1, d2):
    if f <= 0:
        return 1.0
    return betai(d2 / 2.0, d1 / 2.0, d2 / (d2 + d1 * f))


# ------------------------------------------------------------------ descriptive
def descriptives(values):
    """n, mean, sd (sample), median, min, max of the numbers in `values` (None/blank skipped)."""
    xs = [float(v) for v in values if v is not None]
    if not xs:
        return {"n": 0, "mean": None, "sd": None, "median": None, "min": None, "max": None}
    return {"n": len(xs), "mean": statistics.fmean(xs), "sd": statistics.stdev(xs) if len(xs) > 1 else None,
            "median": statistics.median(xs), "min": min(xs), "max": max(xs)}


def frequencies(values, order=None):
    """[(category, count, percent)] of non-blank values; `order` fixes the category order (else by count)."""
    counts = Counter(v for v in values if v not in (None, ""))
    total = sum(counts.values())
    cats = [c for c in (order or []) if c in counts] + sorted(
        (c for c in counts if c not in (order or [])), key=lambda c: (-counts[c], str(c)))
    return [(c, counts[c], 100.0 * counts[c] / total if total else 0.0) for c in cats]


def _test(name, variables, n, **extra):
    return {"name": name, "variables": list(variables), "n": n, "statistic": None, "df": None, "p": None,
            "result": "", "skipped_reason": "", **extra}


def _skip(out, code, reason, **args):
    """Mark a test as not run: the English reason, plus a code and values for other languages (words.py)."""
    out["skipped_reason"], out["skip"] = reason, {"code": code, **args}
    return out


def _decide(out):
    out["result"] = "significant" if out["p"] is not None and out["p"] < ALPHA else "not significant"
    return out


# ------------------------------------------------------------------ tests
def chi_square(x, y, names=("x", "y")):
    """Chi-square test of independence on paired categorical values (pairs with a blank are dropped)."""
    pairs = [(a, b) for a, b in zip(x, y) if a not in (None, "") and b not in (None, "")]
    out = _test("Chi-square test of independence", names, len(pairs))
    rows = sorted({a for a, _ in pairs}, key=str)
    cols = sorted({b for _, b in pairs}, key=str)
    out["crosstab"] = {"rows": rows, "columns": cols,
                       "counts": [[sum(1 for a, b in pairs if a == r and b == c) for c in cols] for r in rows]}
    if len(rows) < 2 or len(cols) < 2:
        _skip(out, "two_answers", "Each variable needs at least two different answers.")
        return out
    n = len(pairs)
    row_tot = [sum(r) for r in out["crosstab"]["counts"]]
    col_tot = [sum(out["crosstab"]["counts"][i][j] for i in range(len(rows))) for j in range(len(cols))]
    expected = [[row_tot[i] * col_tot[j] / n for j in range(len(cols))] for i in range(len(rows))]
    cells = len(rows) * len(cols)
    small = sum(1 for r in expected for e in r if e < 5)
    if any(e < 1 for r in expected for e in r) or small / cells > 0.2:
        _skip(out, "small_expected", (f"Too few answers for a chi-square test: {small} of {cells} cells have an expected "
                                 "count below 5."), small=small, cells=cells)
        return out
    stat = sum((out["crosstab"]["counts"][i][j] - expected[i][j]) ** 2 / expected[i][j]
               for i in range(len(rows)) for j in range(len(cols)))
    df = (len(rows) - 1) * (len(cols) - 1)
    out.update(statistic=stat, df=df, p=chi2_sf(stat, df),
               cramers_v=math.sqrt(stat / (n * min(len(rows) - 1, len(cols) - 1))))
    return _decide(out)


def _groups(groups_values, numbers):
    by = {}
    for g, v in zip(groups_values, numbers):
        if g in (None, "") or v is None:
            continue
        by.setdefault(g, []).append(float(v))
    return dict(sorted(by.items(), key=lambda kv: str(kv[0])))


def t_test(groups_values, numbers, names=("group", "value")):
    """Independent-samples t-test (Welch, unequal variances) of `numbers` between the two groups."""
    by = _groups(groups_values, numbers)
    n = sum(len(v) for v in by.values())
    out = _test("Independent samples t-test (Welch)", names, n)
    out["groups"] = [{"group": g, **descriptives(v)} for g, v in by.items()]
    if len(by) != 2:
        _skip(out, "two_groups", f"A t-test compares exactly two groups; the data have {len(by)}.", k=len(by))
        return out
    (a, b) = by.values()
    if len(a) < 2 or len(b) < 2:
        _skip(out, "group_size", "Each group needs at least two answers.")
        return out
    va, vb = statistics.variance(a), statistics.variance(b)
    se2 = va / len(a) + vb / len(b)
    if se2 == 0:
        _skip(out, "no_variation", "All answers are the same, so there is no variation to test.")
        return out
    t = (statistics.fmean(a) - statistics.fmean(b)) / math.sqrt(se2)
    df = se2 ** 2 / ((va / len(a)) ** 2 / (len(a) - 1) + (vb / len(b)) ** 2 / (len(b) - 1))
    out.update(statistic=t, df=df, p=t_p_two_sided(t, df))
    return _decide(out)


def anova(groups_values, numbers, names=("group", "value")):
    """One-way ANOVA of `numbers` across three or more groups."""
    by = _groups(groups_values, numbers)
    n = sum(len(v) for v in by.values())
    out = _test("One-way ANOVA", names, n)
    out["groups"] = [{"group": g, **descriptives(v)} for g, v in by.items()]
    k = len(by)
    if k < 3:
        _skip(out, "three_groups", f"ANOVA compares three or more groups; the data have {k}.", k=k)
        return out
    if any(len(v) < 2 for v in by.values()) or n - k < 1:
        _skip(out, "group_size", "Each group needs at least two answers.")
        return out
    grand = statistics.fmean(x for v in by.values() for x in v)
    ssb = sum(len(v) * (statistics.fmean(v) - grand) ** 2 for v in by.values())
    ssw = sum((x - statistics.fmean(v)) ** 2 for v in by.values() for x in v)
    if ssw == 0:
        _skip(out, "no_within", "There is no variation inside the groups, so the test cannot be computed.")
        return out
    d1, d2 = k - 1, n - k
    f = (ssb / d1) / (ssw / d2)
    out.update(statistic=f, df=[d1, d2], p=f_sf(f, d1, d2), eta_squared=ssb / (ssb + ssw))
    return _decide(out)


def _pairs(x, y):
    return [(float(a), float(b)) for a, b in zip(x, y) if a is not None and b is not None]


def pearson(x, y, names=("x", "y")):
    """Pearson correlation with its two-sided p-value (t with n - 2 df)."""
    pairs = _pairs(x, y)
    n = len(pairs)
    out = _test("Pearson correlation", names, n)
    if n < 5:
        _skip(out, "five_pairs", "A correlation needs at least five complete pairs of answers.")
        return out
    xs, ys = [a for a, _ in pairs], [b for _, b in pairs]
    mx, my = statistics.fmean(xs), statistics.fmean(ys)
    sxy = sum((a - mx) * (b - my) for a, b in pairs)
    sxx, syy = sum((a - mx) ** 2 for a in xs), sum((b - my) ** 2 for b in ys)
    if sxx == 0 or syy == 0:
        _skip(out, "same_value", "One of the variables has the same value for everyone.")
        return out
    r = max(-1.0, min(1.0, sxy / math.sqrt(sxx * syy)))
    df = n - 2
    p = 0.0 if abs(r) >= 1 else t_p_two_sided(r * math.sqrt(df / (1 - r * r)), df)
    out.update(statistic=r, df=df, p=p, r=r)
    return _decide(out)


def regression(x, y, names=("x", "y")):
    """Simple linear regression y = a + b x: slope, intercept, R squared, F test."""
    pairs = _pairs(x, y)
    n = len(pairs)
    out = _test("Simple linear regression", names, n)
    if n < 5:
        _skip(out, "five_pairs", "A regression needs at least five complete pairs of answers.")
        return out
    xs, ys = [a for a, _ in pairs], [b for _, b in pairs]
    mx, my = statistics.fmean(xs), statistics.fmean(ys)
    sxx = sum((a - mx) ** 2 for a in xs)
    syy = sum((b - my) ** 2 for b in ys)
    if sxx == 0 or syy == 0:
        _skip(out, "same_value", "One of the variables has the same value for everyone.")
        return out
    slope = sum((a - mx) * (b - my) for a, b in pairs) / sxx
    intercept = my - slope * mx
    sse = sum((b - (intercept + slope * a)) ** 2 for a, b in pairs)
    ssr = syy - sse
    df = n - 2
    r2 = ssr / syy
    if sse <= 0:
        out.update(statistic=None, df=[1, df], p=0.0, slope=slope, intercept=intercept, r_squared=1.0, se_slope=0.0)
        out["result"] = "significant"
        return out
    f = ssr / (sse / df)
    out.update(statistic=f, df=[1, df], p=f_sf(f, 1, df), slope=slope, intercept=intercept, r_squared=r2,
               se_slope=math.sqrt(sse / df / sxx))
    return _decide(out)


def cronbach_alpha(items, names=()):
    """Cronbach's alpha of a scale: `items` is a list of columns; rows with any blank are dropped."""
    rows = [r for r in zip(*items) if all(v is not None for v in r)]
    k, n = len(items), len(rows)
    out = _test("Cronbach's alpha", names, n)
    out["items"] = k
    if k < 2:
        _skip(out, "two_items", "Reliability needs at least two items in the scale.")
        return out
    if n < 5:
        _skip(out, "five_respondents", "Reliability needs at least five respondents who answered every item.")
        return out
    item_vars = [statistics.variance([float(r[i]) for r in rows]) for i in range(k)]
    total_var = statistics.variance([sum(float(v) for v in r) for r in rows])
    if total_var == 0:
        _skip(out, "same_total", "Every respondent has the same total score.")
        return out
    alpha = k / (k - 1) * (1 - sum(item_vars) / total_var)
    out.update(statistic=alpha, alpha=alpha, result=reliability_label(alpha))
    return out


def reliability_label(alpha):
    for limit, label in ((0.9, "excellent"), (0.8, "good"), (0.7, "acceptable"), (0.6, "questionable"),
                         (0.5, "poor")):
        if alpha >= limit:
            return label
    return "unacceptable"
