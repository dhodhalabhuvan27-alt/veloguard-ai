"""Deterministic, inspectable risk & dynamic safe-speed engine for VeloGuard AI.

Zero black-box models: every safe-speed multiplier, stopping-distance component,
and risk-score point is returned transparently so drivers, judges, and highway
authorities can audit exactly why an advisory triggered.
"""

from __future__ import annotations

import math
from typing import Literal

from pydantic import BaseModel, Field

CurveSeverity = Literal["straight", "moderate", "blind"]
WeatherCondition = Literal["clear", "rain", "fog"]
LightingCondition = Literal["day", "dusk", "unlit_night"]
ZoneType = Literal["open_highway", "village_crossing", "school_zone", "blackspot"]
RiskLevel = Literal["SAFE", "CAUTION", "HIGH", "CRITICAL"]

GRAVITY_MS2 = 9.81
MIN_SAFE_SPEED_KMH = 20

# Transparent multiplicative speed reduction factors
CURVE_MULTIPLIERS: dict[CurveSeverity, tuple[float, str]] = {
    "straight": (1.00, "Full sightline and nominal lateral stability"),
    "moderate": (0.84, "Reduced lateral grip margin on curved geometry"),
    "blind": (0.68, "Severely restricted sight distance around curve apex"),
}

WEATHER_MULTIPLIERS: dict[WeatherCondition, tuple[float, str]] = {
    "clear": (1.00, "Dry asphalt with clear atmospheric visibility"),
    "rain": (0.84, "Wet pavement lowers tire-road friction significantly"),
    "fog": (0.72, "Dense fog cuts visibility envelope and dampens asphalt"),
}

LIGHTING_MULTIPLIERS: dict[LightingCondition, tuple[float, str]] = {
    "day": (1.00, "Ambient daylight maximizes peripheral hazard detection"),
    "dusk": (0.90, "Low-contrast twilight delays obstacle recognition"),
    "unlit_night": (0.82, "Unlit roadway restricts vision to headlight beam range"),
}

ZONE_MULTIPLIERS: dict[ZoneType, tuple[float, str]] = {
    "open_highway": (1.00, "Access-controlled rural highway segment"),
    "village_crossing": (0.72, "High pedestrian, livestock, and cross-traffic conflict"),
    "blackspot": (0.66, "Documented high-fatality rural crash cluster"),
    "school_zone": (0.60, "Active vulnerable road-user crossing corridor"),
}

# Surface friction coefficients (asphalt) and baseline driver perception-reaction times
WEATHER_FRICTION_MU: dict[WeatherCondition, float] = {
    "clear": 0.75,
    "rain": 0.45,
    "fog": 0.55,
}

WEATHER_REACTION_PENALTY_S: dict[WeatherCondition, float] = {
    "clear": 0.0,
    "rain": 0.05,
    "fog": 0.15,
}

LIGHTING_REACTION_S: dict[LightingCondition, float] = {
    "day": 1.00,
    "dusk": 1.20,
    "unlit_night": 1.40,
}

# Minimum attainable multiplier across all four dimensions (blind + fog + unlit_night + school_zone)
_MIN_COMBINED_MULTIPLIER = (
    CURVE_MULTIPLIERS["blind"][0]
    * WEATHER_MULTIPLIERS["fog"][0]
    * LIGHTING_MULTIPLIERS["unlit_night"][0]
    * ZONE_MULTIPLIERS["school_zone"][0]
)

ZONE_LABELS: dict[ZoneType, str] = {
    "open_highway": "Open Highway",
    "village_crossing": "Village Crossing",
    "school_zone": "School Zone",
    "blackspot": "Crash Blackspot",
}

CURVE_LABELS: dict[CurveSeverity, str] = {
    "straight": "Straight Road",
    "moderate": "Moderate Curve",
    "blind": "Blind Curve",
}

WEATHER_LABELS: dict[WeatherCondition, str] = {
    "clear": "Clear",
    "rain": "Heavy Rain",
    "fog": "Dense Fog",
}

LIGHTING_LABELS: dict[LightingCondition, str] = {
    "day": "Daylight",
    "dusk": "Dusk",
    "unlit_night": "Unlit Night",
}


class EvaluationRequest(BaseModel):
    current_speed_kmh: float = Field(..., ge=0, le=180)
    posted_limit_kmh: float = Field(default=80, ge=30, le=130)
    curve_severity: CurveSeverity = "straight"
    weather: WeatherCondition = "clear"
    lighting: LightingCondition = "day"
    zone_type: ZoneType = "open_highway"
    hazard_distance_m: float | None = Field(default=None, ge=0, le=2000)
    segment_id: str | None = None
    hazard_label: str | None = None
    record_event: bool = False


class FactorDetail(BaseModel):
    key: str
    label: str
    selection: str
    selection_label: str
    multiplier: float
    reduction_pct: int
    rationale: str


class EvaluationResponse(BaseModel):
    current_speed_kmh: float
    posted_limit_kmh: float
    raw_safe_speed_kmh: float
    recommended_safe_speed_kmh: int
    speed_excess_kmh: float
    speed_reduction_from_posted_pct: int
    risk_score: int
    risk_level: RiskLevel
    estimated_braking_distance_m: float
    safe_braking_distance_m: float
    braking_distance_saved_m: float
    reaction_distance_m: float
    braking_only_distance_m: float
    safe_reaction_distance_m: float
    safe_braking_only_distance_m: float
    surface_mu: float
    reaction_time_s: float
    combined_multiplier: float
    condition_score: float
    speed_excess_score: float
    proximity_bonus: float
    advisory_message: str
    voice_prompt: str
    factor_breakdown: list[FactorDetail]


def compute_stopping_distance(
    speed_kmh: float,
    mu: float,
    reaction_time_s: float,
) -> tuple[float, float, float]:
    """Return (reaction_m, braking_m, total_m) for given speed, friction, and reaction time."""
    if speed_kmh <= 0:
        return (0.0, 0.0, 0.0)
    velocity_ms = speed_kmh / 3.6
    reaction_m = velocity_ms * reaction_time_s
    braking_m = (velocity_ms * velocity_ms) / (2.0 * GRAVITY_MS2 * mu)
    return (reaction_m, braking_m, reaction_m + braking_m)


def classify_risk(risk_score: int) -> RiskLevel:
    if risk_score >= 75:
        return "CRITICAL"
    if risk_score >= 50:
        return "HIGH"
    if risk_score >= 25:
        return "CAUTION"
    return "SAFE"


def _build_primary_hazard_phrase(req: EvaluationRequest) -> str:
    if req.hazard_label:
        return req.hazard_label
    if req.zone_type == "village_crossing":
        return "Village crossing"
    if req.zone_type == "school_zone":
        return "School zone"
    if req.zone_type == "blackspot":
        return "High-risk blackspot"
    if req.curve_severity == "blind":
        return "Blind curve"
    if req.curve_severity == "moderate":
        return "Curve"
    if req.weather == "fog":
        return "Dense fog zone"
    if req.weather == "rain":
        return "Wet roadway stretch"
    if req.lighting == "unlit_night":
        return "Unlit night stretch"
    return "Open highway segment"


def _build_messages(
    req: EvaluationRequest,
    recommended: int,
    excess: float,
    risk_level: RiskLevel,
    distance_saved_m: float,
) -> tuple[str, str]:
    phrase = _build_primary_hazard_phrase(req)
    dist_clause = (
        f" in {int(round(req.hazard_distance_m))} meters"
        if req.hazard_distance_m is not None and 0 < req.hazard_distance_m <= 600
        else " ahead"
    )
    conditions = []
    if req.weather == "rain":
        conditions.append("wet road")
    elif req.weather == "fog":
        conditions.append("low visibility")
    if req.lighting == "unlit_night":
        conditions.append("unlit night")
    cond_suffix = f" ({', '.join(conditions)})" if conditions else ""

    if risk_level == "CRITICAL":
        advisory = (
            f"Slow immediately to {recommended} km/h{cond_suffix} to save "
            f"{distance_saved_m:.0f} m of stopping distance"
        )
        voice = (
            f"Critical alert. {phrase}{dist_clause}. "
            f"Brake smoothly and reduce speed to {recommended} kilometers per hour immediately."
        )
    elif risk_level == "HIGH":
        advisory = (
            f"Reduce speed by {max(0, round(excess))} km/h to {recommended} km/h{cond_suffix}"
        )
        voice = (
            f"Caution. {phrase}{dist_clause}. "
            f"Reduce speed to {recommended} kilometers per hour."
        )
    elif risk_level == "CAUTION":
        if excess > 0:
            advisory = (
                f"Ease off to {recommended} km/h{cond_suffix}"
            )
            voice = (
                f"Advisory. {phrase}{dist_clause}. "
                f"Ease speed to {recommended} kilometers per hour."
            )
        else:
            advisory = (
                f"Speed compliant for {phrase.lower()}{cond_suffix}; hold at or below {recommended} km/h"
            )
            voice = (
                f"Speed compliant. Maintain {recommended} kilometers per hour through {phrase}."
            )
    else:
        advisory = (
            f"Road conditions are clear; dynamic safe speed is {recommended} km/h"
        )
        voice = (
            f"Corridor clear. Safe speed is {recommended} kilometers per hour."
        )

    return advisory, voice


def evaluate_risk(req: EvaluationRequest) -> EvaluationResponse:
    """Compute dynamic safe speed, stopping physics, and 0-100 corridor risk score."""
    c_mult, c_rat = CURVE_MULTIPLIERS[req.curve_severity]
    w_mult, w_rat = WEATHER_MULTIPLIERS[req.weather]
    l_mult, l_rat = LIGHTING_MULTIPLIERS[req.lighting]
    z_mult, z_rat = ZONE_MULTIPLIERS[req.zone_type]

    combined = c_mult * w_mult * l_mult * z_mult
    raw_safe = req.posted_limit_kmh * combined

    # Conservative safety-first floor to nearest 5 km/h for clear road-sign readability
    floored_5 = int(math.floor(raw_safe / 5.0) * 5)
    recommended = max(MIN_SAFE_SPEED_KMH, min(int(round(req.posted_limit_kmh)), floored_5))

    excess = round(req.current_speed_kmh - recommended, 1)
    reduction_pct = int(
        round(max(0.0, (req.posted_limit_kmh - recommended) / req.posted_limit_kmh) * 100.0)
    )

    mu = WEATHER_FRICTION_MU[req.weather]
    reaction_s = round(
        LIGHTING_REACTION_S[req.lighting] + WEATHER_REACTION_PENALTY_S[req.weather], 2
    )

    curr_react, curr_brake, curr_total = compute_stopping_distance(
        req.current_speed_kmh, mu, reaction_s
    )
    safe_react, safe_brake, safe_total = compute_stopping_distance(
        recommended, mu, reaction_s
    )
    saved_m = max(0.0, curr_total - safe_total)

    # Component 1: Condition severity (0..38)
    severity_span = 1.0 - _MIN_COMBINED_MULTIPLIER
    condition_score = min(38.0, max(0.0, ((1.0 - combined) / severity_span) * 38.0))

    # Component 2: Speed excess over dynamic safe speed (0..52)
    if excess > 0:
        excess_ratio = excess / max(float(recommended), float(MIN_SAFE_SPEED_KMH))
        speed_excess_score = min(52.0, excess_ratio * 28.0 + excess * 0.45)
        # Component 3: Proximity urgency bonus (0..10) when approaching hazard over safe speed
        if req.hazard_distance_m is not None and req.hazard_distance_m < 450.0:
            proximity_bonus = max(0.0, ((450.0 - req.hazard_distance_m) / 450.0) * 10.0)
        else:
            proximity_bonus = 0.0
        raw_risk = condition_score + speed_excess_score + proximity_bonus
    else:
        speed_excess_score = 0.0
        proximity_bonus = 0.0
        if req.current_speed_kmh <= 0:
            raw_risk = 0.0
        else:
            # Compliant driving reflects moderate ambient hazard caution, never reckless high risk
            speed_share = min(4.0, (req.current_speed_kmh / max(req.posted_limit_kmh, 1.0)) * 4.0)
            raw_risk = min(34.0, condition_score * 0.88 + speed_share)

    risk_score = int(round(max(0.0, min(100.0, raw_risk))))
    risk_level = classify_risk(risk_score)

    advisory, voice = _build_messages(req, recommended, excess, risk_level, saved_m)

    factors = [
        FactorDetail(
            key="curve",
            label="Curve Severity",
            selection=req.curve_severity,
            selection_label=CURVE_LABELS[req.curve_severity],
            multiplier=c_mult,
            reduction_pct=int(round((1.0 - c_mult) * 100)),
            rationale=c_rat,
        ),
        FactorDetail(
            key="weather",
            label="Weather & Surface",
            selection=req.weather,
            selection_label=WEATHER_LABELS[req.weather],
            multiplier=w_mult,
            reduction_pct=int(round((1.0 - w_mult) * 100)),
            rationale=w_rat,
        ),
        FactorDetail(
            key="lighting",
            label="Lighting",
            selection=req.lighting,
            selection_label=LIGHTING_LABELS[req.lighting],
            multiplier=l_mult,
            reduction_pct=int(round((1.0 - l_mult) * 100)),
            rationale=l_rat,
        ),
        FactorDetail(
            key="zone",
            label="Zone Type",
            selection=req.zone_type,
            selection_label=ZONE_LABELS[req.zone_type],
            multiplier=z_mult,
            reduction_pct=int(round((1.0 - z_mult) * 100)),
            rationale=z_rat,
        ),
    ]

    return EvaluationResponse(
        current_speed_kmh=round(req.current_speed_kmh, 1),
        posted_limit_kmh=round(req.posted_limit_kmh, 1),
        raw_safe_speed_kmh=round(raw_safe, 1),
        recommended_safe_speed_kmh=recommended,
        speed_excess_kmh=excess,
        speed_reduction_from_posted_pct=reduction_pct,
        risk_score=risk_score,
        risk_level=risk_level,
        estimated_braking_distance_m=round(curr_total, 1),
        safe_braking_distance_m=round(safe_total, 1),
        braking_distance_saved_m=round(saved_m, 1),
        reaction_distance_m=round(curr_react, 1),
        braking_only_distance_m=round(curr_brake, 1),
        safe_reaction_distance_m=round(safe_react, 1),
        safe_braking_only_distance_m=round(safe_brake, 1),
        surface_mu=mu,
        reaction_time_s=reaction_s,
        combined_multiplier=round(combined, 4),
        condition_score=round(condition_score, 1),
        speed_excess_score=round(speed_excess_score, 1),
        proximity_bonus=round(proximity_bonus, 1),
        advisory_message=advisory,
        voice_prompt=voice,
        factor_breakdown=factors,
    )
