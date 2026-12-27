"""
Chapter Three helpers (spec FR-020): the sample size is *calculated*, not left to the AI.

Cochran's formula for a proportion at 95 % confidence, a 5 % margin of error and p = 0.5:
    n0 = z^2 * p * (1 - p) / e^2 = 384.16
with the finite-population correction when the student gave the population size N:
    n = n0 / (1 + (n0 - 1) / N)
The result (rounded up) is recorded as an agent Decision, so the writer uses the same figure in the
sampling section and every later chapter, and the student can see and change it.
"""

import math
import re

from thesis.models import Decision

Z, P, E = 1.96, 0.5, 0.05
NUMBER = re.compile(r"\d[\d,\s.]*")


def cochran(population=None, z=Z, p=P, e=E):
    """(n0, n): the infinite-population size and the corrected size (both rounded up)."""
    n0 = z * z * p * (1 - p) / (e * e)
    if population and population > 0:
        n = n0 / (1 + (n0 - 1) / population)
        return math.ceil(n0), min(math.ceil(n), int(population))
    return math.ceil(n0), math.ceil(n0)


def population_size(details):
    """The population size the student gave, as an int, or None ("about 2,400 teachers" -> 2400)."""
    if not isinstance(details, dict):
        return None
    for key in ("population_size", "population"):
        raw = details.get(key)
        if isinstance(raw, (int, float)) and not isinstance(raw, bool):
            return int(raw) if raw > 0 else None
        m = NUMBER.search(str(raw or ""))
        if m:
            digits = re.sub(r"[,\s]", "", m.group(0)).split(".")[0]
            if digits.isdigit() and int(digits) > 0:
                return int(digits)
    return None


def sample_size_text(details):
    n_pop = population_size(details)
    n0, n = cochran(n_pop)
    if n_pop:
        return (f"Sample size: {n} respondents, from Cochran's formula (95% confidence, 5% margin of error, "
                f"p = 0.5; n0 = 384.16) with the finite-population correction for a population of {n_pop:,}.")
    return (f"Sample size: {n} respondents, from Cochran's formula (95% confidence, 5% margin of error, p = 0.5). "
            "The population size was not given: add it to the thesis details to apply the finite-population "
            "correction.")


def record_sample_size(thesis):
    """Record the calculated sample size once; an existing sample-size decision (the student's) wins."""
    if thesis.decisions.filter(text__icontains="sample size").exists():
        return None
    return Decision.objects.create(thesis=thesis, stage=thesis.stage, kind=Decision.Kind.CHOICE,
                                   source=Decision.Source.AGENT, text=sample_size_text(thesis.details),
                                   code="sample_size", args={"n": cochran(population_size(thesis.details))[1],
                                                             "population": population_size(thesis.details) or 0})
