"""Corridor geometry, preset scenarios, 75-second Judge Demo timeline, and analytics store."""

from __future__ import annotations

from copy import deepcopy
from datetime import datetime, timedelta, timezone
import math
from threading import Lock
from typing import Any

from risk_engine import (
    CurveSeverity,
    EvaluationRequest,
    LightingCondition,
    WeatherCondition,
    ZoneType,
    evaluate_risk,
)

# 12.0 km NH-44 Rural Connector modeled as 8 linked SVG corridor segments
# ViewBox coordinates: 1000 x 380 for clean 16:6 landscape mission-control rendering
CORRIDOR_METADATA: dict[str, Any] = {
    "id": "nh44-rural-connector",
    "name": "NH-44 Rural Connector",
    "subtitle": "Kolar Bypass to Kaveri Valley Junction",
    "total_length_km": 12.0,
    "viewbox": {"width": 1000, "height": 380},
    "geo": {
        "center": {"lat": 13.176, "lng": 78.169},
        "origin": {"lat": 13.1365, "lng": 78.1292},
        "destination": {"lat": 13.2145, "lng": 78.2080},
    },
    "landmarks": [
        {"id": "lm-town", "label": "Kolar Bypass", "x": 64, "y": 286, "kind": "town"},
        {"id": "lm-ridge", "label": "Pine Ridge", "x": 380, "y": 90, "kind": "forest"},
        {"id": "lm-river", "label": "Kaveri Creek", "x": 790, "y": 250, "kind": "river"},
        {"id": "lm-school", "label": "Govt. High School", "x": 584, "y": 292, "kind": "school"},
        {"id": "lm-village", "label": "Kaveri Village", "x": 698, "y": 120, "kind": "village"},
        {"id": "lm-jct", "label": "Valley Junction", "x": 930, "y": 136, "kind": "town"},
    ],
}

CORRIDOR_SEGMENTS: list[dict[str, Any]] = [
    {
        "id": "SEG-1",
        "name": "Clear Open Highway",
        "short_name": "Open Hwy",
        "start_km": 0.0,
        "end_km": 2.0,
        "posted_limit_kmh": 90,
        "typical_speed_kmh": 84,
        "curve_severity": "straight",
        "weather": "clear",
        "lighting": "day",
        "zone_type": "open_highway",
        "hazard_type": None,
        "hazard_label": "Clear Highway Sector",
        "is_blackspot": False,
        "historical_incidents": 1,
        "base_near_misses": 2,
        "base_events_prevented": 4,
        "base_avg_reduction_kmh": 5.0,
        "base_distance_saved_m": 42.0,
        "waypoints": [[65, 240], [140, 232], [205, 212]],
        "geo_waypoints": [[13.1365, 78.1292], [13.1445, 78.1355], [13.1515, 78.1415]],
        "driver_action": "GO_FAST",
        "action_label": "Go up to 90 km/h",
        "action_note": "Clear straight road with full sightline; safe to cruise at posted limit",
    },
    {
        "id": "SEG-2",
        "name": "Gentle Valley Curve",
        "short_name": "Valley Curve",
        "start_km": 2.0,
        "end_km": 3.5,
        "posted_limit_kmh": 80,
        "typical_speed_kmh": 74,
        "curve_severity": "moderate",
        "weather": "clear",
        "lighting": "dusk",
        "zone_type": "open_highway",
        "hazard_type": "curve",
        "hazard_label": "Moderate Curve",
        "is_blackspot": False,
        "historical_incidents": 3,
        "base_near_misses": 6,
        "base_events_prevented": 8,
        "base_avg_reduction_kmh": 14.2,
        "base_distance_saved_m": 168.0,
        "waypoints": [[205, 212], [260, 188], [312, 152]],
        "geo_waypoints": [[13.1515, 78.1415], [13.1578, 78.1476], [13.1642, 78.1512]],
        "driver_action": "REDUCE_SPEED",
        "action_label": "Reduce to 60 km/h",
        "action_note": "Ease off before dusk curve to preserve lateral grip margin",
    },
    {
        "id": "SEG-3",
        "name": "Unlit Pine Stretch",
        "short_name": "Unlit Stretch",
        "start_km": 3.5,
        "end_km": 5.2,
        "posted_limit_kmh": 80,
        "typical_speed_kmh": 76,
        "curve_severity": "moderate",
        "weather": "clear",
        "lighting": "unlit_night",
        "zone_type": "open_highway",
        "hazard_type": "unlit",
        "hazard_label": "Unlit Night Stretch",
        "is_blackspot": False,
        "historical_incidents": 5,
        "base_near_misses": 9,
        "base_events_prevented": 12,
        "base_avg_reduction_kmh": 19.6,
        "base_distance_saved_m": 294.0,
        "waypoints": [[312, 152], [362, 128], [418, 134]],
        "geo_waypoints": [[13.1642, 78.1512], [13.1704, 78.1570], [13.1752, 78.1636]],
        "driver_action": "REDUCE_SPEED",
        "action_label": "Reduce to 55 km/h",
        "action_note": "No street lighting ahead; stay inside headlight stopping range",
    },
    {
        "id": "SEG-4",
        "name": "Rainy Blind Curve",
        "short_name": "Blind Curve",
        "start_km": 5.2,
        "end_km": 6.8,
        "posted_limit_kmh": 80,
        "typical_speed_kmh": 68,
        "curve_severity": "blind",
        "weather": "rain",
        "lighting": "unlit_night",
        "zone_type": "open_highway",
        "hazard_type": "blind_curve",
        "hazard_label": "Blind Curve (Rain)",
        "is_blackspot": True,
        "historical_incidents": 14,
        "base_near_misses": 18,
        "base_events_prevented": 23,
        "base_avg_reduction_kmh": 28.4,
        "base_distance_saved_m": 742.0,
        "waypoints": [[418, 134], [472, 148], [488, 212], [520, 246]],
        "geo_waypoints": [[13.1752, 78.1636], [13.1795, 78.1682], [13.1778, 78.1745], [13.1822, 78.1788]],
        "driver_action": "REDUCE_SPEED",
        "action_label": "Brake to 35 km/h",
        "action_note": "Wet blind curve at night; brake 280 m before entry",
    },
    {
        "id": "SEG-5",
        "name": "Rural School Approach",
        "short_name": "School Zone",
        "start_km": 6.8,
        "end_km": 8.1,
        "posted_limit_kmh": 60,
        "typical_speed_kmh": 54,
        "curve_severity": "straight",
        "weather": "rain",
        "lighting": "dusk",
        "zone_type": "school_zone",
        "hazard_type": "school_zone",
        "hazard_label": "Rural School Zone",
        "is_blackspot": False,
        "historical_incidents": 7,
        "base_near_misses": 11,
        "base_events_prevented": 17,
        "base_avg_reduction_kmh": 24.8,
        "base_distance_saved_m": 428.0,
        "waypoints": [[520, 246], [575, 250], [634, 242]],
        "geo_waypoints": [[13.1822, 78.1788], [13.1880, 78.1815], [13.1932, 78.1852]],
        "driver_action": "PREPARE_TO_STOP",
        "action_label": "Slow to 25 km/h, ready to stop",
        "action_note": "School crossing corridor in rain; cover the brake for pedestrians",
    },
    {
        "id": "SEG-6",
        "name": "Kaveri Village Crossing",
        "short_name": "Village X-ing",
        "start_km": 8.1,
        "end_km": 9.5,
        "posted_limit_kmh": 70,
        "typical_speed_kmh": 74,
        "curve_severity": "moderate",
        "weather": "rain",
        "lighting": "unlit_night",
        "zone_type": "village_crossing",
        "hazard_type": "village_crossing",
        "hazard_label": "Village Crossing Blackspot",
        "is_blackspot": True,
        "historical_incidents": 19,
        "base_near_misses": 24,
        "base_events_prevented": 31,
        "base_avg_reduction_kmh": 36.2,
        "base_distance_saved_m": 1185.0,
        "waypoints": [[634, 242], [678, 210], [704, 168], [734, 150]],
        "geo_waypoints": [[13.1932, 78.1852], [13.1972, 78.1890], [13.2015, 78.1904], [13.2040, 78.1945]],
        "driver_action": "PREPARE_TO_STOP",
        "action_label": "Prepare to stop, max 25 km/h",
        "action_note": "Unguarded village crossing blackspot; expect people and livestock",
    },
    {
        "id": "SEG-7",
        "name": "Foggy Bridge Hairpin",
        "short_name": "Bridge Hairpin",
        "start_km": 9.5,
        "end_km": 10.8,
        "posted_limit_kmh": 70,
        "typical_speed_kmh": 62,
        "curve_severity": "blind",
        "weather": "fog",
        "lighting": "unlit_night",
        "zone_type": "blackspot",
        "hazard_type": "blackspot",
        "hazard_label": "Foggy Bridge Blackspot",
        "is_blackspot": True,
        "historical_incidents": 16,
        "base_near_misses": 19,
        "base_events_prevented": 22,
        "base_avg_reduction_kmh": 34.0,
        "base_distance_saved_m": 884.0,
        "waypoints": [[734, 150], [786, 158], [810, 206], [856, 208]],
        "geo_waypoints": [[13.2040, 78.1945], [13.2062, 78.1995], [13.2038, 78.2032], [13.2082, 78.2046]],
        "driver_action": "PREPARE_TO_STOP",
        "action_label": "Stop or crawl at 20 km/h",
        "action_note": "Foggy blind hairpin blackspot with near-zero sight distance",
    },
    {
        "id": "SEG-8",
        "name": "Recovery Bypass",
        "short_name": "Bypass Exit",
        "start_km": 10.8,
        "end_km": 12.0,
        "posted_limit_kmh": 90,
        "typical_speed_kmh": 78,
        "curve_severity": "straight",
        "weather": "clear",
        "lighting": "day",
        "zone_type": "open_highway",
        "hazard_type": None,
        "hazard_label": "Recovery Highway",
        "is_blackspot": False,
        "historical_incidents": 1,
        "base_near_misses": 3,
        "base_events_prevented": 3,
        "base_avg_reduction_kmh": 8.0,
        "base_distance_saved_m": 38.0,
        "waypoints": [[856, 208], [900, 184], [935, 166]],
        "geo_waypoints": [[13.2082, 78.2046], [13.2118, 78.2062], [13.2145, 78.2080]],
        "driver_action": "GO_FAST",
        "action_label": "Accelerate up to 90 km/h",
        "action_note": "Clear bypass exit with daylight visibility and dry asphalt",
    },
]

PRESET_SCENARIOS: list[dict[str, Any]] = [
    {
        "id": "clear_highway",
        "name": "Clear Open Highway",
        "badge": "SAFE BASELINE",
        "description": "Dry daylight cruising along straight rural highway inside dynamic speed envelope.",
        "segment_id": "SEG-1",
        "distance_km": 0.9,
        "hazard_distance_m": 850,
        "current_speed_kmh": 84,
        "posted_limit_kmh": 90,
        "curve_severity": "straight",
        "weather": "clear",
        "lighting": "day",
        "zone_type": "open_highway",
        "hazard_label": "Clear Highway Sector",
    },
    {
        "id": "rainy_blind_curve",
        "name": "Unlit Rainy Blind Curve",
        "badge": "HIGH RISK",
        "description": "Approaching a wet blind curve at night without street lighting; static 80 sign is dangerously misleading.",
        "segment_id": "SEG-4",
        "distance_km": 5.05,
        "hazard_distance_m": 260,
        "current_speed_kmh": 68,
        "posted_limit_kmh": 80,
        "curve_severity": "blind",
        "weather": "rain",
        "lighting": "unlit_night",
        "zone_type": "open_highway",
        "hazard_label": "Blind Curve (Rain)",
    },
    {
        "id": "village_blackspot",
        "name": "Village Crossing Blackspot",
        "badge": "CRITICAL",
        "description": "High-speed approach to unguarded Kaveri Village crossing on wet unlit asphalt.",
        "segment_id": "SEG-6",
        "distance_km": 7.98,
        "hazard_distance_m": 180,
        "current_speed_kmh": 76,
        "posted_limit_kmh": 70,
        "curve_severity": "moderate",
        "weather": "rain",
        "lighting": "unlit_night",
        "zone_type": "village_crossing",
        "hazard_label": "Village Crossing Blackspot",
    },
]

# 75-second automated Judge Demo Mode keyframes (3 distinct 25-second stages)
DEMO_DURATION_S = 75.0

DEMO_STAGES: list[dict[str, Any]] = [
    {
        "id": 1,
        "title": "Clear Open Highway",
        "subtitle": "Nominal daylight cruising — dynamic limit matches posted 90 km/h sign",
        "start_s": 0,
        "end_s": 25,
        "target_level": "SAFE",
    },
    {
        "id": 2,
        "title": "Unlit Rainy Blind Curve",
        "subtitle": "High-risk warning fires 300m prior → voice alert triggers → smooth deceleration",
        "start_s": 25,
        "end_s": 50,
        "target_level": "HIGH",
    },
    {
        "id": 3,
        "title": "Village Crossing Blackspot",
        "subtitle": "Critical blackspot alert → emergency braking → stopping distance saved & logged",
        "start_s": 50,
        "end_s": 75,
        "target_level": "CRITICAL",
    },
]

DEMO_KEYFRAMES: list[dict[str, Any]] = [
    # Stage 1: Clear Open Highway (0..25s) -> SAFE
    {
        "t": 0.0,
        "stage": 1,
        "distance_km": 0.2,
        "speed": 82.0,
        "posted": 90,
        "curve": "straight",
        "weather": "clear",
        "lighting": "day",
        "zone": "open_highway",
        "segment_id": "SEG-1",
        "hazard_distance_m": 1200,
        "hazard_label": "Gentle Valley Curve",
        "phase_label": "Nominal daylight cruising",
        "narrative": "Dry straight highway where posted limit and dynamic safe speed align",
    },
    {
        "t": 14.0,
        "stage": 1,
        "distance_km": 1.6,
        "speed": 86.0,
        "posted": 90,
        "curve": "straight",
        "weather": "clear",
        "lighting": "day",
        "zone": "open_highway",
        "segment_id": "SEG-1",
        "hazard_distance_m": 780,
        "hazard_label": "Gentle Valley Curve",
        "phase_label": "Safe envelope verified",
        "narrative": "Monitoring traction, sightline, and zone risk continuously with zero false alarms",
    },
    {
        "t": 22.0,
        "stage": 1,
        "distance_km": 2.9,
        "speed": 70.0,
        "posted": 80,
        "curve": "moderate",
        "weather": "clear",
        "lighting": "dusk",
        "zone": "open_highway",
        "segment_id": "SEG-2",
        "hazard_distance_m": 520,
        "hazard_label": "Unlit Night Stretch",
        "phase_label": "Twilight transition",
        "narrative": "Light drops to dusk on valley curve and recommended speed eases to 60 km/h",
    },
    {
        "t": 25.0,
        "stage": 2,
        "distance_km": 4.2,
        "speed": 68.0,
        "posted": 80,
        "curve": "moderate",
        "weather": "clear",
        "lighting": "unlit_night",
        "zone": "open_highway",
        "segment_id": "SEG-3",
        "hazard_distance_m": 380,
        "hazard_label": "Blind Curve (Rain)",
        "phase_label": "Entering unlit night sector",
        "narrative": "Street lighting ends and rain cells approach ahead while dynamic safe speed drops below the posted sign",
    },
    # Stage 2: Unlit Rainy Blind Curve (25..50s) -> HIGH -> Voice Warning -> Speed Adjusted
    {
        "t": 30.0,
        "stage": 2,
        "distance_km": 4.92,
        "speed": 68.0,
        "posted": 80,
        "curve": "blind",
        "weather": "rain",
        "lighting": "unlit_night",
        "zone": "open_highway",
        "segment_id": "SEG-4",
        "hazard_distance_m": 280,
        "hazard_label": "Blind Curve (Rain)",
        "phase_label": "Proactive voice warning fired",
        "narrative": "Blind curve, rain, and unlit night cut safe speed from 80 to 35 km/h with driver warned 280 m early",
        "event_key": "stage2-high-warning",
        "event_action": "Voice Warning + Visual Banner",
        "event_prevented": False,
    },
    {
        "t": 37.0,
        "stage": 2,
        "distance_km": 5.32,
        "speed": 64.0,
        "posted": 80,
        "curve": "blind",
        "weather": "rain",
        "lighting": "unlit_night",
        "zone": "open_highway",
        "segment_id": "SEG-4",
        "hazard_distance_m": 160,
        "hazard_label": "Blind Curve (Rain)",
        "phase_label": "Driver reacting and decelerating",
        "narrative": "Wet asphalt raises braking distance steeply while the audio countdown prompts smooth deceleration",
    },
    {
        "t": 44.0,
        "stage": 2,
        "distance_km": 5.95,
        "speed": 35.0,
        "posted": 80,
        "curve": "blind",
        "weather": "rain",
        "lighting": "unlit_night",
        "zone": "open_highway",
        "segment_id": "SEG-4",
        "hazard_distance_m": 80,
        "hazard_label": "Blind Curve (Rain)",
        "phase_label": "Speed adjusted, risk stabilized",
        "narrative": "Driver matches 35 km/h safe speed inside the apex and risk drops from high to caution",
        "event_key": "stage2-speed-adjusted",
        "event_action": "Speed Adjusted to Safe Limit",
        "event_prevented": True,
        "event_from_speed": 68.0,
    },
    {
        "t": 50.0,
        "stage": 3,
        "distance_km": 7.55,
        "speed": 58.0,
        "posted": 60,
        "curve": "straight",
        "weather": "rain",
        "lighting": "dusk",
        "zone": "school_zone",
        "segment_id": "SEG-5",
        "hazard_distance_m": 320,
        "hazard_label": "Village Crossing Blackspot",
        "phase_label": "Approaching village crossing",
        "narrative": "Driver accelerates past school exit toward Kaveri Village unguarded crossing in rain",
    },
    # Stage 3: Village Crossing Blackspot (50..75s) -> CRITICAL -> Braking Distance Saved
    {
        "t": 55.0,
        "stage": 3,
        "distance_km": 7.96,
        "speed": 76.0,
        "posted": 70,
        "curve": "moderate",
        "weather": "rain",
        "lighting": "unlit_night",
        "zone": "village_crossing",
        "segment_id": "SEG-6",
        "hazard_distance_m": 180,
        "hazard_label": "Village Crossing Blackspot",
        "phase_label": "Critical alert at unguarded crossing",
        "narrative": "76 km/h against a 25 km/h dynamic safe speed triggers an immediate critical voice alert",
        "event_key": "stage3-critical-alert",
        "event_action": "Critical Chime + Voice Warning",
        "event_prevented": False,
    },
    {
        "t": 62.0,
        "stage": 3,
        "distance_km": 8.28,
        "speed": 72.0,
        "posted": 70,
        "curve": "moderate",
        "weather": "rain",
        "lighting": "unlit_night",
        "zone": "village_crossing",
        "segment_id": "SEG-6",
        "hazard_distance_m": 75,
        "hazard_label": "Village Crossing Blackspot",
        "phase_label": "Active braking intervention",
        "narrative": "Emergency deceleration engaged before crosswalk as stopping distance shrinks rapidly",
    },
    {
        "t": 69.0,
        "stage": 3,
        "distance_km": 8.85,
        "speed": 25.0,
        "posted": 70,
        "curve": "moderate",
        "weather": "rain",
        "lighting": "unlit_night",
        "zone": "village_crossing",
        "segment_id": "SEG-6",
        "hazard_distance_m": 25,
        "hazard_label": "Village Crossing Blackspot",
        "phase_label": "Braking distance saved and logged",
        "narrative": "Vehicle clears Kaveri Village crossing at 25 km/h, saving 64 m of stopping distance",
        "event_key": "stage3-prevented",
        "event_action": "Emergency Braking — Event Prevented",
        "event_prevented": True,
        "event_from_speed": 76.0,
    },
    {
        "t": 75.0,
        "stage": 3,
        "distance_km": 9.35,
        "speed": 25.0,
        "posted": 70,
        "curve": "moderate",
        "weather": "rain",
        "lighting": "unlit_night",
        "zone": "village_crossing",
        "segment_id": "SEG-6",
        "hazard_distance_m": 0,
        "hazard_label": "Village Crossing Blackspot",
        "phase_label": "Demo complete",
        "narrative": "Automated drive complete — open Analytics to inspect the newly logged corridor events",
    },
]


def _segment_by_id(segment_id: str) -> dict[str, Any]:
    for seg in CORRIDOR_SEGMENTS:
        if seg["id"] == segment_id:
            return seg
    return CORRIDOR_SEGMENTS[0]


def _segment_for_distance(distance_km: float) -> dict[str, Any]:
    clamped = max(0.0, min(CORRIDOR_METADATA["total_length_km"], distance_km))
    for seg in CORRIDOR_SEGMENTS:
        if seg["start_km"] <= clamped <= seg["end_km"]:
            return seg
    return CORRIDOR_SEGMENTS[-1]


def interpolate_demo_frame(elapsed_s: float) -> dict[str, Any]:
    """Interpolate a single telemetry tick along the 75-second Judge Demo timeline."""
    t = max(0.0, min(DEMO_DURATION_S, elapsed_s))
    prev_kf = DEMO_KEYFRAMES[0]
    next_kf = DEMO_KEYFRAMES[-1]
    for idx in range(len(DEMO_KEYFRAMES) - 1):
        a = DEMO_KEYFRAMES[idx]
        b = DEMO_KEYFRAMES[idx + 1]
        if a["t"] <= t <= b["t"]:
            prev_kf = a
            next_kf = b
            break

    span = max(next_kf["t"] - prev_kf["t"], 1e-6)
    alpha = max(0.0, min(1.0, (t - prev_kf["t"]) / span))
    # Smoothstep for realistic vehicle acceleration/deceleration
    smooth = alpha * alpha * (3.0 - 2.0 * alpha)

    distance_km = prev_kf["distance_km"] + (next_kf["distance_km"] - prev_kf["distance_km"]) * smooth
    speed_kmh = prev_kf["speed"] + (next_kf["speed"] - prev_kf["speed"]) * smooth
    hazard_dist_m = (
        prev_kf["hazard_distance_m"]
        + (next_kf["hazard_distance_m"] - prev_kf["hazard_distance_m"]) * alpha
    )

    # Discrete road/environment state transitions take effect at prev_kf
    active = prev_kf if t < next_kf["t"] else next_kf
    curve: CurveSeverity = active["curve"]
    weather: WeatherCondition = active["weather"]
    lighting: LightingCondition = active["lighting"]
    zone: ZoneType = active["zone"]

    eval_req = EvaluationRequest(
        current_speed_kmh=round(speed_kmh, 1),
        posted_limit_kmh=active["posted"],
        curve_severity=curve,
        weather=weather,
        lighting=lighting,
        zone_type=zone,
        hazard_distance_m=round(hazard_dist_m, 0),
        segment_id=active["segment_id"],
        hazard_label=active["hazard_label"],
    )
    evaluation = evaluate_risk(eval_req)

    return {
        "mode": "demo",
        "elapsed_s": round(t, 2),
        "duration_s": DEMO_DURATION_S,
        "progress_pct": round((t / DEMO_DURATION_S) * 100.0, 1),
        "stage": active["stage"],
        "phase_label": active["phase_label"],
        "narrative": active["narrative"],
        "distance_km": round(distance_km, 3),
        "segment_id": active["segment_id"],
        "hazard_distance_m": int(round(hazard_dist_m)),
        "hazard_label": active["hazard_label"],
        "input": eval_req.model_dump(),
        "evaluation": evaluation.model_dump(),
    }


def _build_seed_events() -> list[dict[str, Any]]:
    now = datetime.now(timezone.utc)
    seeds = [
        {
            "offset_min": 58,
            "segment_id": "SEG-6",
            "current_speed_kmh": 76.0,
            "posted_limit_kmh": 70.0,
            "recommended_safe_speed_kmh": 25,
            "speed_reduction_kmh": 51.0,
            "braking_distance_saved_m": 65.4,
            "risk_score": 89,
            "risk_level": "CRITICAL",
            "weather": "rain",
            "lighting": "unlit_night",
            "curve_severity": "moderate",
            "zone_type": "village_crossing",
            "action_taken": "Critical Voice Alert + Braking",
            "prevented": True,
            "source": "baseline",
        },
        {
            "offset_min": 44,
            "segment_id": "SEG-4",
            "current_speed_kmh": 72.0,
            "posted_limit_kmh": 80.0,
            "recommended_safe_speed_kmh": 35,
            "speed_reduction_kmh": 37.0,
            "braking_distance_saved_m": 49.8,
            "risk_score": 73,
            "risk_level": "HIGH",
            "weather": "rain",
            "lighting": "unlit_night",
            "curve_severity": "blind",
            "zone_type": "open_highway",
            "action_taken": "Proactive Voice Warning",
            "prevented": True,
            "source": "baseline",
        },
        {
            "offset_min": 36,
            "segment_id": "SEG-7",
            "current_speed_kmh": 64.0,
            "posted_limit_kmh": 70.0,
            "recommended_safe_speed_kmh": 20,
            "speed_reduction_kmh": 44.0,
            "braking_distance_saved_m": 45.2,
            "risk_score": 91,
            "risk_level": "CRITICAL",
            "weather": "fog",
            "lighting": "unlit_night",
            "curve_severity": "blind",
            "zone_type": "blackspot",
            "action_taken": "Emergency Audio + HUD Flash",
            "prevented": True,
            "source": "baseline",
        },
        {
            "offset_min": 29,
            "segment_id": "SEG-5",
            "current_speed_kmh": 58.0,
            "posted_limit_kmh": 60.0,
            "recommended_safe_speed_kmh": 25,
            "speed_reduction_kmh": 33.0,
            "braking_distance_saved_m": 34.7,
            "risk_score": 72,
            "risk_level": "HIGH",
            "weather": "rain",
            "lighting": "dusk",
            "curve_severity": "straight",
            "zone_type": "school_zone",
            "action_taken": "Zone Countdown Advisory",
            "prevented": True,
            "source": "baseline",
        },
        {
            "offset_min": 21,
            "segment_id": "SEG-3",
            "current_speed_kmh": 78.0,
            "posted_limit_kmh": 80.0,
            "recommended_safe_speed_kmh": 55,
            "speed_reduction_kmh": 23.0,
            "braking_distance_saved_m": 24.6,
            "risk_score": 44,
            "risk_level": "CAUTION",
            "weather": "clear",
            "lighting": "unlit_night",
            "curve_severity": "moderate",
            "zone_type": "open_highway",
            "action_taken": "Unlit Stretch Advisory",
            "prevented": True,
            "source": "baseline",
        },
        {
            "offset_min": 14,
            "segment_id": "SEG-6",
            "current_speed_kmh": 69.0,
            "posted_limit_kmh": 70.0,
            "recommended_safe_speed_kmh": 25,
            "speed_reduction_kmh": 44.0,
            "braking_distance_saved_m": 54.1,
            "risk_score": 86,
            "risk_level": "CRITICAL",
            "weather": "rain",
            "lighting": "unlit_night",
            "curve_severity": "moderate",
            "zone_type": "village_crossing",
            "action_taken": "Critical Voice Alert + Braking",
            "prevented": True,
            "source": "baseline",
        },
        {
            "offset_min": 9,
            "segment_id": "SEG-4",
            "current_speed_kmh": 66.0,
            "posted_limit_kmh": 80.0,
            "recommended_safe_speed_kmh": 35,
            "speed_reduction_kmh": 31.0,
            "braking_distance_saved_m": 39.2,
            "risk_score": 69,
            "risk_level": "HIGH",
            "weather": "rain",
            "lighting": "unlit_night",
            "curve_severity": "blind",
            "zone_type": "open_highway",
            "action_taken": "Proactive Voice Warning",
            "prevented": True,
            "source": "baseline",
        },
        {
            "offset_min": 4,
            "segment_id": "SEG-2",
            "current_speed_kmh": 74.0,
            "posted_limit_kmh": 80.0,
            "recommended_safe_speed_kmh": 60,
            "speed_reduction_kmh": 14.0,
            "braking_distance_saved_m": 12.8,
            "risk_score": 31,
            "risk_level": "CAUTION",
            "weather": "clear",
            "lighting": "dusk",
            "curve_severity": "moderate",
            "zone_type": "open_highway",
            "action_taken": "Visual Curve Prompt",
            "prevented": False,
            "source": "baseline",
        },
    ]

    events = []
    for idx, item in enumerate(seeds, start=1):
        seg = _segment_by_id(item["segment_id"])
        ts = now - timedelta(minutes=item["offset_min"])
        events.append(
            {
                "id": f"EVT-BASE-{idx:03d}",
                "timestamp": ts.isoformat(),
                "segment_id": item["segment_id"],
                "segment_name": seg["name"],
                "current_speed_kmh": item["current_speed_kmh"],
                "posted_limit_kmh": item["posted_limit_kmh"],
                "recommended_safe_speed_kmh": item["recommended_safe_speed_kmh"],
                "speed_reduction_kmh": item["speed_reduction_kmh"],
                "braking_distance_saved_m": item["braking_distance_saved_m"],
                "risk_score": item["risk_score"],
                "risk_level": item["risk_level"],
                "weather": item["weather"],
                "lighting": item["lighting"],
                "curve_severity": item["curve_severity"],
                "zone_type": item["zone_type"],
                "action_taken": item["action_taken"],
                "prevented": item["prevented"],
                "source": item["source"],
            }
        )
    return events


class CorridorAnalyticsStore:
    """Thread-safe in-memory telemetry event store backing the Authority Analytics tab."""

    def __init__(self) -> None:
        self._lock = Lock()
        self._events: list[dict[str, Any]] = []
        self._live_counter = 0
        self._seen_keys: set[str] = set()
        self.reset()

    def reset(self) -> None:
        with self._lock:
            self._events = _build_seed_events()
            self._live_counter = 0
            self._seen_keys.clear()

    def record(
        self,
        *,
        segment_id: str | None,
        current_speed_kmh: float,
        posted_limit_kmh: float,
        recommended_safe_speed_kmh: int,
        braking_distance_saved_m: float,
        risk_score: int,
        risk_level: str,
        weather: str,
        lighting: str,
        curve_severity: str,
        zone_type: str,
        action_taken: str,
        prevented: bool = True,
        source: str = "live",
        dedupe_key: str | None = None,
    ) -> dict[str, Any] | None:
        with self._lock:
            if dedupe_key and dedupe_key in self._seen_keys:
                return None
            if dedupe_key:
                self._seen_keys.add(dedupe_key)

            self._live_counter += 1
            seg = _segment_by_id(segment_id) if segment_id else _segment_for_distance(0.0)
            entry = {
                "id": f"EVT-LIVE-{self._live_counter:03d}",
                "timestamp": datetime.now(timezone.utc).isoformat(),
                "segment_id": seg["id"],
                "segment_name": seg["name"],
                "current_speed_kmh": round(current_speed_kmh, 1),
                "posted_limit_kmh": round(posted_limit_kmh, 1),
                "recommended_safe_speed_kmh": int(recommended_safe_speed_kmh),
                "speed_reduction_kmh": round(max(0.0, current_speed_kmh - recommended_safe_speed_kmh), 1),
                "braking_distance_saved_m": round(max(0.0, braking_distance_saved_m), 1),
                "risk_score": int(risk_score),
                "risk_level": risk_level,
                "weather": weather,
                "lighting": lighting,
                "curve_severity": curve_severity,
                "zone_type": zone_type,
                "action_taken": action_taken,
                "prevented": prevented,
                "source": source,
            }
            self._events.insert(0, entry)
            # Cap log to most recent 100 entries for clean UI performance
            self._events = self._events[:100]
            return deepcopy(entry)

    def get_snapshot(self) -> dict[str, Any]:
        with self._lock:
            events = deepcopy(self._events)

        live_events = [e for e in events if e["source"] != "baseline"]
        live_by_seg: dict[str, list[dict[str, Any]]] = {}
        for ev in live_events:
            live_by_seg.setdefault(ev["segment_id"], []).append(ev)

        segment_metrics = []
        total_prevented = 0
        total_saved_m = 0.0
        weighted_reduction_sum = 0.0
        reduction_weight = 0
        active_blackspots = 0

        for seg in CORRIDOR_SEGMENTS:
            typical_eval = evaluate_risk(
                EvaluationRequest(
                    current_speed_kmh=seg["typical_speed_kmh"],
                    posted_limit_kmh=seg["posted_limit_kmh"],
                    curve_severity=seg["curve_severity"],
                    weather=seg["weather"],
                    lighting=seg["lighting"],
                    zone_type=seg["zone_type"],
                    hazard_distance_m=220 if seg["hazard_type"] else None,
                    segment_id=seg["id"],
                    hazard_label=seg["hazard_label"],
                )
            )
            seg_live = live_by_seg.get(seg["id"], [])
            live_prevented = sum(1 for e in seg_live if e["prevented"])
            live_saved = sum(e["braking_distance_saved_m"] for e in seg_live if e["prevented"])
            live_reduction_vals = [e["speed_reduction_kmh"] for e in seg_live if e["speed_reduction_kmh"] > 0]

            events_prevented = seg["base_events_prevented"] + live_prevented
            near_misses = seg["base_near_misses"] + len(seg_live)
            distance_saved = seg["base_distance_saved_m"] + live_saved

            if live_reduction_vals:
                avg_red = (
                    seg["base_avg_reduction_kmh"] * seg["base_events_prevented"]
                    + sum(live_reduction_vals)
                ) / max(1, seg["base_events_prevented"] + len(live_reduction_vals))
            else:
                avg_red = seg["base_avg_reduction_kmh"]

            peak_risk = max(
                [typical_eval.risk_score] + [e["risk_score"] for e in seg_live]
            )

            total_prevented += events_prevented
            total_saved_m += distance_saved
            if seg["hazard_type"]:
                weighted_reduction_sum += avg_red * events_prevented
                reduction_weight += events_prevented
            if seg["is_blackspot"]:
                active_blackspots += 1

            segment_metrics.append(
                {
                    "segment_id": seg["id"],
                    "name": seg["name"],
                    "short_name": seg["short_name"],
                    "start_km": seg["start_km"],
                    "end_km": seg["end_km"],
                    "posted_limit_kmh": seg["posted_limit_kmh"],
                    "recommended_safe_speed_kmh": typical_eval.recommended_safe_speed_kmh,
                    "avg_observed_speed_kmh": seg["typical_speed_kmh"],
                    "risk_score": peak_risk,
                    "risk_level": typical_eval.risk_level,
                    "is_blackspot": seg["is_blackspot"],
                    "historical_incidents": seg["historical_incidents"],
                    "near_misses": near_misses,
                    "events_prevented": events_prevented,
                    "avg_speed_reduction_kmh": round(avg_red, 1),
                    "braking_distance_saved_m": round(distance_saved, 1),
                    "hazard_type": seg["hazard_type"],
                }
            )

        risk_distribution = {"SAFE": 0, "CAUTION": 0, "HIGH": 0, "CRITICAL": 0}
        for seg_m in segment_metrics:
            risk_distribution[seg_m["risk_level"]] += 1

        event_distribution = {"SAFE": 0, "CAUTION": 0, "HIGH": 0, "CRITICAL": 0}
        for ev in events:
            if ev["risk_level"] in event_distribution:
                event_distribution[ev["risk_level"]] += 1

        avg_hazard_reduction = (
            weighted_reduction_sum / reduction_weight if reduction_weight else 0.0
        )

        return {
            "kpis": {
                "high_risk_events_prevented": total_prevented,
                "avg_speed_reduction_kmh": round(avg_hazard_reduction, 1),
                "total_braking_distance_saved_m": round(total_saved_m, 0),
                "active_blackspots": active_blackspots,
                "live_session_events": len(live_events),
                "total_logged_events": len(events),
            },
            "segments": segment_metrics,
            "risk_distribution": risk_distribution,
            "event_distribution": event_distribution,
            "events": events,
        }


def get_scenarios_payload() -> dict[str, Any]:
    """Return corridor geometry with baseline evaluation per segment, presets, and demo script."""
    enriched_segments = []
    for seg in CORRIDOR_SEGMENTS:
        baseline = evaluate_risk(
            EvaluationRequest(
                current_speed_kmh=seg["typical_speed_kmh"],
                posted_limit_kmh=seg["posted_limit_kmh"],
                curve_severity=seg["curve_severity"],
                weather=seg["weather"],
                lighting=seg["lighting"],
                zone_type=seg["zone_type"],
                hazard_distance_m=220 if seg["hazard_type"] else None,
                segment_id=seg["id"],
                hazard_label=seg["hazard_label"],
            )
        )
        enriched_segments.append(
            {
                **seg,
                "baseline_evaluation": baseline.model_dump(),
            }
        )

    return {
        "corridor": CORRIDOR_METADATA,
        "segments": enriched_segments,
        "presets": PRESET_SCENARIOS,
        "demo": {
            "duration_s": DEMO_DURATION_S,
            "stages": DEMO_STAGES,
            "keyframes": DEMO_KEYFRAMES,
        },
    }


def compute_waypoint_position(distance_km: float) -> tuple[float, float]:
    """Unused helper kept for deterministic backend tests."""
    seg = _segment_for_distance(distance_km)
    pts = seg["waypoints"]
    seg_len = max(seg["end_km"] - seg["start_km"], 1e-6)
    frac = max(0.0, min(1.0, (distance_km - seg["start_km"]) / seg_len))
    # Polyline interpolation
    lengths = [
        math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1])
        for i in range(len(pts) - 1)
    ]
    target = frac * sum(lengths)
    acc = 0.0
    for i, length in enumerate(lengths):
        if acc + length >= target or i == len(lengths) - 1:
            local = (target - acc) / max(length, 1e-6)
            x = pts[i][0] + (pts[i + 1][0] - pts[i][0]) * local
            y = pts[i][1] + (pts[i + 1][1] - pts[i][1]) * local
            return (x, y)
        acc += length
    return (pts[-1][0], pts[-1][1])


analytics_store = CorridorAnalyticsStore()
