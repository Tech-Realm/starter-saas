"""The sizing engine. Pure Python, no I/O, no third-party calls, deterministic.

How a recommendation is made (the README has the long version):

1. A size chart lists, for every size, the BODY range it is cut for, per area:
   {"label": "M", "chest": [92, 98], "waist": [80, 86], "shoulder": [43.5, 45], "height": [170, 180]}
   All numbers are centimetres. `height` drives the length area, `inseam` the leg length.
2. For each size and each area we compare the body to the middle of the range:
       slack = middle_of_range - body          (cm; positive = room to spare)
       z     = slack / tolerance - fit_shift   (tolerance is per area, see AREAS)
   `fit_shift` moves the target: a slim fit wants half a tolerance less room,
   a relaxed fit half a tolerance more (FIT_SHIFT). Length areas ignore it.
3. z is turned into a penalty: z*z when the size is loose, (1.5*z)^2 when it is
   tight (too small is worse than too big), capped at 16.
4. The size score is 100 - 25 * weighted mean penalty (weights per garment in
   GARMENTS), shown clamped to 0..100. The lowest mean penalty wins; on a tie
   the larger size wins.
5. Confidence comes from the winner's score, its lead over the runner-up and
   how much of the garment was judged on measured (not estimated) numbers.

To use your own charts, edit data/charts.json. To change behaviour, change the
tables below: nothing else in the app knows how sizes are chosen.
"""
from __future__ import annotations

from typing import Iterable

# Body areas. `measure` is the profile field, `chart` the key in a chart size,
# `tol` the tolerance in cm: how far from the middle of a size still feels fine
# (about two thirds of a typical step between sizes for girths).
AREAS = {
    "chest":    {"label": "Chest",      "measure": "chest",    "chart": "chest",    "tol": 4.0, "kind": "girth"},
    "waist":    {"label": "Waist",      "measure": "waist",    "chart": "waist",    "tol": 4.0, "kind": "girth"},
    "hips":     {"label": "Hips",       "measure": "hips",     "chart": "hips",     "tol": 4.0, "kind": "girth"},
    "shoulder": {"label": "Shoulders",  "measure": "shoulder", "chart": "shoulder", "tol": 2.5, "kind": "girth"},
    "length":   {"label": "Length",     "measure": "height",   "chart": "height",   "tol": 8.0, "kind": "length"},
    "inseam":   {"label": "Leg length", "measure": "inseam",   "chart": "inseam",   "tol": 4.0, "kind": "length"},
}

# Garment types: which areas matter, how much (weight), and the design ease in
# cm (how much bigger than the body the garment is cut at the middle of a size).
# Ease is only used to print a friendly "about 8 cm ease" figure.
GARMENTS = {
    "tee":    {"label": "T-shirt", "areas": {"chest": (0.45, 8.0),  "waist": (0.15, 10.0), "shoulder": (0.20, 1.0), "length": (0.20, 0.0)}},
    "shirt":  {"label": "Shirt",   "areas": {"chest": (0.40, 10.0), "waist": (0.20, 10.0), "shoulder": (0.20, 1.5), "length": (0.20, 0.0)}},
    "jacket": {"label": "Jacket",  "areas": {"chest": (0.40, 14.0), "shoulder": (0.30, 2.0), "waist": (0.10, 14.0), "length": (0.20, 0.0)}},
    "jeans":  {"label": "Jeans",   "areas": {"waist": (0.45, 2.0),  "hips": (0.35, 4.0),  "inseam": (0.20, 0.0)}},
    "dress":  {"label": "Dress",   "areas": {"chest": (0.35, 6.0),  "waist": (0.30, 5.0),  "hips": (0.25, 7.0),  "length": (0.10, 0.0)}},
}

# Fit preference, in tolerances. slim = wants less room than the chart's middle.
FIT_SHIFT = {"slim": -0.5, "regular": 0.0, "relaxed": 0.5}

TIGHT_FACTOR = 1.5      # being too small counts 1.5x as much as being too big
PENALTY_CAP = 16.0
SCORE_SLOPE = 25.0      # score = 100 - SCORE_SLOPE * weighted mean penalty (shown clamped to 0..100)

MEASURES = ("chest", "waist", "hips", "inseam", "shoulder")
RANGES = ("mens", "womens")
BUILDS = ("slim", "average", "athletic", "broad")

# "Help me estimate": rough rules of thumb, NOT measurements.
# girth = height * (a + b * BMI); inseam and shoulder width = height * ratio.
ESTIMATE = {
    "mens":   {"chest": (0.330, 0.0088), "waist": (0.280, 0.0085), "hips": (0.400, 0.0065), "inseam": 0.450, "shoulder": 0.245},
    "womens": {"chest": (0.330, 0.0095), "waist": (0.250, 0.0085), "hips": (0.390, 0.0095), "inseam": 0.455, "shoulder": 0.235},
}
# Build nudges the estimate (multipliers).
BUILD_FACTOR = {
    "slim":     {"chest": 0.98, "waist": 0.96, "hips": 0.98},
    "average":  {},
    "athletic": {"chest": 1.04, "waist": 0.96, "shoulder": 1.03},
    "broad":    {"chest": 1.03, "waist": 1.05, "hips": 1.03, "shoulder": 1.02},
}

GIRTH_WORDS = {-2: "tight", -1: "snug", 0: "comfortable", 1: "roomy", 2: "loose"}
LENGTH_WORDS = {-2: "short", -1: "slightly short", 0: "good", 1: "slightly long", 2: "long"}


class SizingError(ValueError):
    """Bad input for the engine (unknown garment, unusable chart, no measurements)."""


def _round(value: float, step: float = 0.5) -> float:
    return round(round(value / step) * step, 1)


def estimate_measurements(height_cm: float, weight_kg: float, range_: str = "mens", build: str = "average") -> dict:
    """Estimate chest, waist, hips, inseam and shoulder width from height, weight and build."""
    if range_ not in ESTIMATE:
        raise SizingError("range must be one of: " + ", ".join(RANGES))
    if build not in BUILD_FACTOR:
        raise SizingError("build must be one of: " + ", ".join(BUILDS))
    if not (100 <= height_cm <= 250) or not (25 <= weight_kg <= 300):
        raise SizingError("height or weight is out of range")
    bmi = max(15.0, min(45.0, weight_kg / (height_cm / 100) ** 2))
    out = {}
    for name in MEASURES:
        rule = ESTIMATE[range_][name]
        value = height_cm * (rule[0] + rule[1] * bmi) if isinstance(rule, tuple) else height_cm * rule
        out[name] = _round(value * BUILD_FACTOR[build].get(name, 1.0))
    return out


def complete_body(profile: dict) -> tuple[dict, list]:
    """Return (body, estimated): the profile's measurements in cm with gaps filled by
    estimates when height and weight are known. `estimated` lists the fields that are
    not real measurements (filled here, or flagged as estimates on the profile)."""
    body = {"height": profile.get("height")}
    estimated = set(profile.get("estimated") or [])
    guess = None
    if profile.get("height") and profile.get("weight"):
        guess = estimate_measurements(profile["height"], profile["weight"],
                                      profile.get("range") or "mens", profile.get("build") or "average")
    for name in MEASURES:
        value = profile.get(name)
        if value is None and guess:
            value = guess[name]
            estimated.add(name)
        body[name] = value
    return body, sorted(name for name in estimated if body.get(name) is not None)


def validate_chart(garment: str, sizes: list) -> list:
    """Check a chart for one garment and return it normalised. Raises SizingError."""
    if garment not in GARMENTS:
        raise SizingError("unknown garment type")
    if not isinstance(sizes, list) or not (2 <= len(sizes) <= 12):
        raise SizingError("a chart needs between 2 and 12 sizes")
    areas = list(GARMENTS[garment]["areas"])
    primary = AREAS[areas[0]]["chart"]
    seen, clean, previous = set(), [], None
    for size in sizes:
        label = str(size.get("label", "")).strip()
        if not label or len(label) > 8:
            raise SizingError("every size needs a label of 1 to 8 characters")
        if label.lower() in seen:
            raise SizingError(f"size label {label} is used twice")
        seen.add(label.lower())
        row = {"label": label}
        for area in areas:
            key = AREAS[area]["chart"]
            pair = size.get(key)
            if not (isinstance(pair, (list, tuple)) and len(pair) == 2
                    and all(isinstance(v, (int, float)) and not isinstance(v, bool) for v in pair)):
                raise SizingError(f"size {label}: {AREAS[area]['label'].lower()} needs a min and a max")
            lo, hi = float(pair[0]), float(pair[1])
            if not (20 <= lo <= hi <= 250):
                raise SizingError(f"size {label}: {AREAS[area]['label'].lower()} must be between 20 and 250 cm, min before max")
            row[key] = [lo, hi]
        middle = sum(row[primary]) / 2
        if previous is not None and middle <= previous:
            raise SizingError("sizes must go from smallest to largest")
        previous = middle
        clean.append(row)
    return clean


def assess_area(area: str, body_cm: float, lo: float, hi: float, design_ease: float, fit: str) -> dict:
    """Judge one area of one size. z < 0 means tighter (or shorter) than wanted."""
    spec = AREAS[area]
    slack = (lo + hi) / 2 - body_cm
    shift = FIT_SHIFT[fit] if spec["kind"] == "girth" else 0.0
    z = slack / spec["tol"] - shift
    level = 0 if abs(z) <= 0.5 else 1 if abs(z) <= 1.0 else 2
    signed = level if z > 0 else -level
    penalty = min(PENALTY_CAP, z * z if z >= 0 else (TIGHT_FACTOR * z) ** 2)
    ease = round(slack + design_ease, 1)
    if spec["kind"] == "girth":
        word = GIRTH_WORDS[signed]
        if abs(ease) < 0.5:
            note = f"{spec['label']}: {word}"
        elif ease > 0:
            note = f"{spec['label']}: about {ease:g} cm ease, {word}"
        else:
            note = f"{spec['label']}: about {-ease:g} cm smaller than you, {word}"
    else:
        word = LENGTH_WORDS[signed]
        note = f"{spec['label']}: {word}"
    return {
        "area": area, "label": spec["label"], "kind": spec["kind"],
        "body_cm": body_cm, "range_cm": [lo, hi], "ease_cm": ease,
        "z": round(z, 2), "penalty": round(penalty, 3),
        "band": "good" if level == 0 else ("loose" if z > 0 else "tight"),
        "level": level, "word": word, "note": note,
    }


def score_size(garment: str, size: dict, body: dict, fit: str) -> dict:
    """Score one size of a chart for a body. Areas with no measurement are skipped."""
    areas, total, weight_sum = [], 0.0, 0.0
    for area, (weight, ease) in GARMENTS[garment]["areas"].items():
        spec = AREAS[area]
        value = body.get(spec["measure"])
        if value is None:
            continue
        lo, hi = size[spec["chart"]]
        judged = assess_area(area, float(value), lo, hi, ease, fit)
        judged["weight"] = weight
        areas.append(judged)
        total += weight * judged["penalty"]
        weight_sum += weight
    mean = total / weight_sum if weight_sum else PENALTY_CAP
    score = max(0.0, 100.0 - SCORE_SLOPE * mean)
    return {"label": size["label"], "score": round(score, 1), "penalty": round(mean, 4), "areas": areas}


def _confidence(best: dict, runner: dict | None, garment: str, estimated: Iterable[str]) -> dict:
    estimated = set(estimated)
    weights = GARMENTS[garment]["areas"]
    measured = sum(a["weight"] for a in best["areas"] if AREAS[a["area"]]["measure"] not in estimated)
    measured_share = measured / sum(w for w, _ in weights.values())
    lead = best["score"] - runner["score"] if runner else 15.0
    value = (0.35 * best["score"] / 100 + 0.50 * min(lead / 15.0, 1.0) + 0.15) * (0.55 + 0.45 * measured_share)
    value = round(max(0.05, min(0.99, value)), 2)
    reasons = []
    if runner and lead < 8:
        reasons.append(f"You are between {best['label']} and {runner['label']}: only {lead:.0f} points apart.")
    elif runner and lead < 15:
        reasons.append(f"{best['label']} edges out {runner['label']} by {lead:.0f} points.")
    elif runner:
        reasons.append(f"{best['label']} is a clear winner: {runner['label']} scores {lead:.0f} points lower.")
    guessed = [a["label"].lower() for a in best["areas"] if AREAS[a["area"]]["measure"] in estimated]
    if guessed:
        reasons.append("Estimated, not measured: " + ", ".join(guessed) + ".")
    missing = [AREAS[a]["label"].lower() for a in weights if a not in {x["area"] for x in best["areas"]}]
    if missing:
        reasons.append("Not checked (no measurement): " + ", ".join(missing) + ".")
    off = [a["label"].lower() for a in best["areas"] if a["level"] == 2]
    if off:
        reasons.append("Even the best size is off at: " + ", ".join(off) + ".")
    if best["score"] < 60:       # a poor best match is never a confident one
        value = min(value, 0.7 if best["score"] >= 40 else 0.45)
    level = "high" if value >= 0.75 else "medium" if value >= 0.5 else "low"
    return {"level": level, "value": value, "reasons": reasons}


def _summary(best: dict) -> str:
    good = [a["label"].lower() for a in best["areas"] if a["level"] == 0]
    rest = [f"{a['label'].lower()} {a['word']}" for a in best["areas"] if a["level"] != 0]
    parts = []
    if good:
        names = " and ".join([", ".join(good[:-1]), good[-1]] if len(good) > 1 else good)
        parts.append(names + (" fit well" if len(good) > 1 or good[0] in ("shoulders", "hips") else " fits well"))
    if rest:
        parts.append(", ".join(rest))
    return f"{best['label']}: " + "; ".join(parts) + "."


def recommend(body: dict, garment: str, sizes: list, fit: str = "regular", estimated: Iterable[str] = ()) -> dict:
    """Pick the best size of `sizes` (a validated chart for `garment`) for `body` (cm)."""
    if garment not in GARMENTS:
        raise SizingError("unknown garment type")
    if fit not in FIT_SHIFT:
        raise SizingError("fit must be slim, regular or relaxed")
    if not sizes:
        raise SizingError("this chart has no sizes")
    areas = list(GARMENTS[garment]["areas"])
    primary = areas[0]
    if body.get(AREAS[primary]["measure"]) is None:
        raise SizingError(f"this garment needs a {AREAS[primary]['label'].lower()} measurement")

    scored = [score_size(garment, size, body, fit) for size in sizes]
    order = sorted(range(len(scored)), key=lambda i: (-scored[i]["penalty"], i), reverse=True)
    best = scored[order[0]]
    runner = scored[order[1]] if len(order) > 1 else None
    primary_z = next(a["z"] for a in best["areas"] if a["area"] == primary)
    last = len(scored) - 1
    outside = (order[0] == 0 and primary_z > 1.0) or (order[0] == last and primary_z < -1.0)
    confidence = _confidence(best, runner, garment, estimated)
    if outside:
        confidence["level"] = "low"
        confidence["value"] = min(confidence["value"], 0.3)
        confidence["reasons"].insert(0, "Your measurements fall outside this chart.")
    key = AREAS[primary]["chart"]
    estimated = set(estimated)
    for entry in scored:
        for a in entry["areas"]:
            a["estimated"] = AREAS[a["area"]]["measure"] in estimated
    return {
        "garment": garment,
        "fit": fit,
        "size": best["label"],
        "runner_up": runner["label"] if runner else None,
        "score": best["score"],
        "confidence": confidence,
        "outside_chart": outside,
        "summary": _summary(best),
        "areas": best["areas"],
        "skipped": [a for a in areas if a not in {x["area"] for x in best["areas"]}],
        "sizes": scored,
        "ladder": {
            "area": primary,
            "label": AREAS[primary]["label"],
            "body_cm": body[AREAS[primary]["measure"]],
            "sizes": [{"label": s["label"], "lo": s[key][0], "hi": s[key][1], "score": e["score"]}
                      for s, e in zip(sizes, scored)],
        },
    }


def describe() -> dict:
    """The tables above as JSON, for the UI (labels, areas per garment, fits)."""
    return {
        "garments": [{"id": g, "label": spec["label"],
                      "areas": [{"id": a, "label": AREAS[a]["label"], "chart": AREAS[a]["chart"], "kind": AREAS[a]["kind"]}
                                for a in spec["areas"]]}
                     for g, spec in GARMENTS.items()],
        "fits": list(FIT_SHIFT),
        "ranges": list(RANGES),
        "builds": list(BUILDS),
        "measures": list(MEASURES),
    }
