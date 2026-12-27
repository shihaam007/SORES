"""
The analysis plan (spec FR-023): from the confirmed column roles, compute every table, chart and test
Chapter Four presents. Nothing here uses AI.

    variable     -> a frequency table (+ chart) for categories, descriptives for numbers
    Likert items -> item means and Cronbach's alpha for the scale
    independent x dependent -> the test that fits the two types:
        category x category      chi-square (+ cross-tabulation)
        groups x number          t-test (2 groups) or one-way ANOVA (3+ groups)
        number x number          Pearson correlation and simple linear regression
    planned sample (the sample-size decision) -> response rate

All numbers in the tables are formatted here, once, and the Chapter Four writer receives these exact
strings; integrity.guard_numbers removes any number in the narrative that is not among them.
"""

import re

from . import data, stats

MAX_TESTS = 30
MAX_CROSSTABS = 10
GROUP_MAX = 8  # a numeric code with this many values or fewer can group respondents (e.g. 1 = male, 2 = female)


# ------------------------------------------------------------------ formatting
def f2(x):
    return "" if x is None else f"{x:.2f}"


def f3(x):
    return "" if x is None else f"{x:.3f}"


def pct(x):
    return f"{x:.1f}"


def pval(p):
    return "" if p is None else ("<0.001" if p < 0.001 else f"{p:.3f}")


def df_text(df):
    if df is None:
        return ""
    if isinstance(df, list):
        return ", ".join(df_text(d) for d in df)
    return str(int(df)) if float(df).is_integer() else f"{df:.2f}"


# ------------------------------------------------------------------ helpers
def planned_sample(thesis):
    """The planned sample size from the decisions ("Sample size: 278 respondents ..."), or None."""
    for text in thesis.decisions.filter(text__icontains="sample size").order_by("-created_at").values_list("text", flat=True):
        m = re.search(r"sample size[^0-9]{0,30}([\d][\d,]*)", text, re.I)
        if m:
            n = int(m.group(1).replace(",", ""))
            if n > 0:
                return n
    return None


class Column:
    def __init__(self, spec, rows):
        self.spec = spec
        self.name = spec["name"]
        self.label = (spec.get("label") or spec["name"]).strip()[:200]
        self.role = spec["role"]
        self.type = spec["type"]
        raw = [r[spec["index"]] if spec["index"] < len(r) else "" for r in rows]
        self.text = [str(v).strip() for v in raw]
        self.nums = [data.number(v) for v in raw] if self.type == "number" else None
        filled = [x for x in (self.nums or []) if x is not None]
        self.distinct = len(set(filled)) if self.nums is not None else len({v for v in self.text if v})
        self.likert = bool(spec.get("likert"))

    @property
    def categories(self):
        """Answers as category labels (numeric codes as '1', '2', ...)."""
        if self.nums is not None:
            return ["" if x is None else (str(int(x)) if x.is_integer() else str(x)) for x in self.nums]
        return self.text

    @property
    def groups_ok(self):
        return self.type == "category" or (self.nums is not None and self.likert and self.distinct <= GROUP_MAX)

    @property
    def numeric(self):
        return self.nums is not None


class Builder:
    def __init__(self):
        self.tables, self.figures, self.tests = [], [], []

    def table(self, title, columns, rows, note="", kind=""):
        t = {"id": f"t{len(self.tables) + 1}", "title": title, "columns": columns, "rows": rows, "note": note,
             "kind": kind}
        self.tables.append(t)
        return t

    def figure(self, title, kind, series, table_id):
        self.figures.append({"id": f"f{len(self.figures) + 1}", "title": title, "kind": kind, "series": series,
                             "table": table_id})


def _frequency(b, col):
    freq = stats.frequencies(col.categories)
    if not freq:
        return
    rows = [[str(c), str(n), pct(p)] for c, n, p in freq]
    total = sum(n for _, n, _ in freq)
    rows.append(["Total", str(total), "100.0"])
    note = f"{col.text.count('')} blank answers not counted." if col.text.count("") else ""
    t = b.table(f"Distribution of respondents by {col.label}", [col.label, "Frequency", "Percent (%)"], rows, note,
                kind="frequency")
    series = [{"label": str(c), "value": n, "percent": round(p, 1)} for c, n, p in freq]
    b.figure(f"{col.label}", "pie" if len(freq) <= 4 else "bar", series, t["id"])


def _record(b, result, cols):
    result["labels"] = [c.label for c in cols]
    b.tests.append(result)


# ------------------------------------------------------------------ the plan
def build(dataset, thesis=None):
    """{"tables", "figures", "tests"} for a confirmed dataset."""
    header, rows = data.load(dataset)
    cols = [Column(spec, rows) for spec in dataset.schema if spec.get("role") in ("variable", "independent", "dependent")
            and spec.get("type") in ("number", "category")]
    b = Builder()
    n = len(rows)

    planned = planned_sample(thesis) if thesis is not None else None
    if planned:
        b.table("Response rate", ["Item", "Number", "Percent (%)"],
                [["Planned sample", str(planned), "100.0"], ["Questionnaires returned", str(n), pct(100.0 * n / planned)]],
                kind="response")
    else:
        b.table("Responses received", ["Item", "Number"], [["Questionnaires returned", str(n)]],
                note="No planned sample size was recorded, so a response rate is not shown.", kind="response")

    # descriptive: categories
    for col in cols:
        if col.type == "category" or (col.numeric and col.groups_ok and col.role == "independent"):
            _frequency(b, col)

    # descriptive: numbers (non-Likert) and Likert items
    plain = [c for c in cols if c.numeric and not c.likert]
    if plain:
        rows_d = []
        for c in plain:
            d = stats.descriptives(c.nums)
            rows_d.append([c.label, str(d["n"]), f2(d["mean"]), f2(d["sd"]), f2(d["median"]), f2(d["min"]), f2(d["max"])])
        b.table("Descriptive statistics", ["Variable", "N", "Mean", "Std. deviation", "Median", "Minimum", "Maximum"],
                rows_d, kind="descriptives")
    likert = [c for c in cols if c.numeric and c.likert and not (c.role == "independent" and c.groups_ok)]
    if likert:
        rows_l = []
        for c in likert:
            d = stats.descriptives(c.nums)
            rows_l.append([c.label, str(d["n"]), f2(d["mean"]), f2(d["sd"])])
        scale = max(int(max((x for c in likert for x in c.nums if x is not None), default=5)), 2)
        b.table("Mean scores of the scale items", ["Item", "N", "Mean", "Std. deviation"], rows_l,
                note=f"Scale from {int(min((x for c in likert for x in c.nums if x is not None), default=1))} to {scale}.",
                kind="likert")
        if len(likert) >= 2:
            alpha = stats.cronbach_alpha([c.nums for c in likert], [c.name for c in likert])
            _record(b, alpha, likert)
            if not alpha["skipped_reason"]:
                b.table("Reliability of the scale", ["Scale", "Items", "N", "Cronbach's alpha", "Interpretation"],
                        [["Scale items", str(alpha["items"]), str(alpha["n"]), f3(alpha["alpha"]), alpha["result"]]],
                        kind="reliability")

    # tests: independent x dependent
    independents = [c for c in cols if c.role == "independent"]
    dependents = [c for c in cols if c.role == "dependent"]
    chi_rows, group_rows, mean_rows, corr_rows, reg_rows, skipped = [], [], [], [], [], []
    crosstabs = 0
    for i in independents:
        for d in dependents:
            if i is d or len(b.tests) >= MAX_TESTS:
                continue
            names = (i.name, d.name)
            if i.groups_ok and not d.numeric or (i.type == "category" and d.type == "category"):
                r = stats.chi_square(i.categories, d.categories, names)
                _record(b, r, [i, d])
                if r["skipped_reason"]:
                    skipped.append([f"{i.label} × {d.label}", r["name"], r["skipped_reason"]])
                    continue
                chi_rows.append([f"{i.label} × {d.label}", f3(r["statistic"]), df_text(r["df"]), pval(r["p"]),
                                 f3(r["cramers_v"]), r["result"]])
                if crosstabs < MAX_CROSSTABS:
                    crosstabs += 1
                    ct = r["crosstab"]
                    body = [[str(rv)] + [str(x) for x in counts] + [str(sum(counts))]
                            for rv, counts in zip(ct["rows"], ct["counts"])]
                    b.table(f"Cross-tabulation of {i.label} and {d.label}",
                            [i.label] + [str(c) for c in ct["columns"]] + ["Total"], body, kind="crosstab")
            elif (i.groups_ok and d.numeric) or (d.groups_ok and i.numeric and not i.groups_ok):
                g, v = (i, d) if i.groups_ok and d.numeric else (d, i)
                levels = len({x for x in g.categories if x})
                r = (stats.t_test if levels == 2 else stats.anova)(g.categories, v.nums, (g.name, v.name))
                _record(b, r, [g, v])
                if r["skipped_reason"]:
                    skipped.append([f"{v.label} by {g.label}", r["name"], r["skipped_reason"]])
                    continue
                group_rows.append([v.label, g.label, "t-test" if levels == 2 else "ANOVA", f3(r["statistic"]),
                                   df_text(r["df"]), pval(r["p"]), r["result"]])
                for grp in r["groups"]:
                    mean_rows.append([v.label, f"{g.label}: {grp['group']}", str(grp["n"]), f2(grp["mean"]), f2(grp["sd"])])
            elif i.numeric and d.numeric:
                r = stats.pearson(i.nums, d.nums, names)
                _record(b, r, [i, d])
                if r["skipped_reason"]:
                    skipped.append([f"{i.label} and {d.label}", r["name"], r["skipped_reason"]])
                    continue
                corr_rows.append([f"{i.label} and {d.label}", str(r["n"]), f3(r["r"]), pval(r["p"]), r["result"]])
                g = stats.regression(i.nums, d.nums, names)
                _record(b, g, [i, d])
                if not g["skipped_reason"]:
                    reg_rows.append([f"{i.label} → {d.label}", f3(g["slope"]), f3(g["intercept"]), f3(g["r_squared"]),
                                     f3(g["statistic"]) if g["statistic"] is not None else "", pval(g["p"]), g["result"]])
    if mean_rows:
        b.table("Group means", ["Outcome", "Group", "N", "Mean", "Std. deviation"], mean_rows, kind="means")
    if group_rows:
        b.table("Comparison of groups", ["Outcome", "Grouping variable", "Test", "Statistic", "df", "p-value", "Result"],
                group_rows, note="t-test: Welch's test for unequal variances. Significance level 0.05.", kind="groups")
    if chi_rows:
        b.table("Chi-square tests of association", ["Variables", "Chi-square", "df", "p-value", "Cramér's V", "Result"],
                chi_rows, note="Significance level 0.05.", kind="chi_square")
    if corr_rows:
        b.table("Pearson correlations", ["Variables", "N", "r", "p-value", "Result"], corr_rows,
                note="Significance level 0.05.", kind="correlation")
    if reg_rows:
        b.table("Simple linear regression", ["Model", "Slope (B)", "Intercept", "R squared", "F", "p-value", "Result"],
                reg_rows, note="Significance level 0.05.", kind="regression")
    if skipped:
        b.table("Tests that could not be run", ["Variables", "Test", "Reason"], skipped, kind="skipped")
    if not independents or not dependents:
        b.tables[0]["note"] = (b.tables[0]["note"] + " " if b.tables[0]["note"] else "") + (
            "No relationships were tested: mark at least one independent and one dependent variable to run tests.")
    for t in b.tests:  # JSON-safe and compact
        for k, v in list(t.items()):
            if isinstance(v, float):
                t[k] = round(v, 6)
    return {"tables": b.tables, "figures": b.figures, "tests": b.tests}
