"""Real-world geocoding and turn-by-turn route safety analyzer using Nominatim + OSRM.

Zero paid API keys required: converts any origin/destination anywhere on Earth into
real road polylines and VeloGuard dynamic safe-speed / stop / go-fast zones.
"""

from __future__ import annotations

import math
from typing import Any

import httpx

from risk_engine import (
    CurveSeverity,
    EvaluationRequest,
    LightingCondition,
    WeatherCondition,
    ZoneType,
    evaluate_risk,
)

USER_AGENT = "VeloGuardAI/1.0 (hackathon rural road safety prototype)"


def _haversine_m(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    r = 6371000.0
    p1 = math.radians(lat1)
    p2 = math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lng2 - lng1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return r * 2.0 * math.atan2(math.sqrt(a), math.sqrt(1.0 - a))


def _bearing_deg(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    p1 = math.radians(lat1)
    p2 = math.radians(lat2)
    dl = math.radians(lng2 - lng1)
    y = math.sin(dl) * math.cos(p2)
    x = math.cos(p1) * math.sin(p2) - math.sin(p1) * math.cos(p2) * math.cos(dl)
    return (math.degrees(math.atan2(y, x)) + 360.0) % 360.0


def _angle_diff_deg(a: float, b: float) -> float:
    d = abs(a - b) % 360.0
    return d if d <= 180.0 else 360.0 - d


def _max_deflection_deg(coords: list[tuple[float, float]]) -> float:
    if len(coords) < 3:
        return 0.0
    max_turn = 0.0
    # Sample meaningfully spaced pairs to ignore GPS micro-jitter
    filtered: list[tuple[float, float]] = [coords[0]]
    for pt in coords[1:]:
        if _haversine_m(filtered[-1][0], filtered[-1][1], pt[0], pt[1]) >= 18.0:
            filtered.append(pt)
    if len(filtered) >= 2 and filtered[-1] != coords[-1]:
        filtered.append(coords[-1])
    for i in range(len(filtered) - 2):
        b1 = _bearing_deg(filtered[i][0], filtered[i][1], filtered[i + 1][0], filtered[i + 1][1])
        b2 = _bearing_deg(filtered[i + 1][0], filtered[i + 1][1], filtered[i + 2][0], filtered[i + 2][1])
        max_turn = max(max_turn, _angle_diff_deg(b1, b2))
    return max_turn


def _estimate_posted_limit_kmh(distance_m: float, duration_s: float, action: str) -> int:
    if action == "PREPARE_TO_STOP":
        return 40
    avg_kmh = (distance_m / max(duration_s, 1.0)) * 3.6
    # Road speed limit is typically slightly above congested average routing speed
    estimated = max(30.0, min(100.0, avg_kmh * 1.18))
    return int(max(30, min(100, round(estimated / 10.0) * 10)))


def _project_to_svg(
    all_geo: list[tuple[float, float]],
    seg_geos: list[list[tuple[float, float]]],
) -> list[list[list[float]]]:
    lats = [p[0] for p in all_geo]
    lngs = [p[1] for p in all_geo]
    min_lat, max_lat = min(lats), max(lats)
    min_lng, max_lng = min(lngs), max(lngs)
    span_lat = max(max_lat - min_lat, 1e-4)
    span_lng = max(max_lng - min_lng, 1e-4)

    def to_xy(lat: float, lng: float) -> list[float]:
        x = 65.0 + ((lng - min_lng) / span_lng) * 870.0
        y = 265.0 - ((lat - min_lat) / span_lat) * 205.0
        return [round(x, 1), round(y, 1)]

    projected: list[list[list[float]]] = []
    for pts in seg_geos:
        # Downsample very dense polylines for crisp SVG rendering
        if len(pts) > 10:
            step = max(1, len(pts) // 8)
            sampled = pts[::step]
            if sampled[-1] != pts[-1]:
                sampled.append(pts[-1])
        else:
            sampled = pts
        projected.append([to_xy(p[0], p[1]) for p in sampled])
    return projected


def geocode_place(query: str, limit: int = 5) -> list[dict[str, Any]]:
    q = query.strip()
    if not q:
        return []
    with httpx.Client(timeout=8.0, headers={"User-Agent": USER_AGENT}) as client:
        resp = client.get(
            "https://nominatim.openstreetmap.org/search",
            params={"format": "json", "limit": limit, "q": q},
        )
        resp.raise_for_status()
        items = resp.json()

    results = []
    for item in items:
        display = str(item.get("display_name", q))
        short = display.split(",")[0].strip()
        results.append(
            {
                "label": display,
                "short_name": short[:28],
                "lat": float(item["lat"]),
                "lng": float(item["lon"]),
            }
        )
    return results


def reverse_geocode(lat: float, lng: float) -> dict[str, Any]:
    try:
        with httpx.Client(timeout=6.0, headers={"User-Agent": USER_AGENT}) as client:
            resp = client.get(
                "https://nominatim.openstreetmap.org/reverse",
                params={"format": "json", "lat": lat, "lon": lng, "zoom": 14},
            )
            resp.raise_for_status()
            data = resp.json()
            display = str(data.get("display_name", f"{lat:.4f}, {lng:.4f}"))
            short = display.split(",")[0].strip()
            return {"label": display, "short_name": short[:28], "lat": lat, "lng": lng}
    except Exception:
        return {
            "label": f"Current location ({lat:.4f}, {lng:.4f})",
            "short_name": "My location",
            "lat": lat,
            "lng": lng,
        }


def _short_label(raw: str) -> str:
    clean = raw.strip() or "Road stretch"
    words = clean.split()
    short = " ".join(words[:2])
    return short[:15] if len(short) > 15 else short


def plan_route(
    *,
    from_lat: float,
    from_lng: float,
    to_lat: float,
    to_lng: float,
    from_label: str | None = None,
    to_label: str | None = None,
    weather: WeatherCondition = "clear",
    lighting: LightingCondition = "day",
) -> dict[str, Any]:
    """Fetch real driving route from OSRM and partition it into safe-speed / stop / go zones."""
    osrm_url = (
        f"https://router.project-osrm.org/route/v1/driving/"
        f"{from_lng},{from_lat};{to_lng},{to_lat}"
    )
    with httpx.Client(timeout=12.0, headers={"User-Agent": USER_AGENT}) as client:
        resp = client.get(
            osrm_url,
            params={
                "overview": "full",
                "geometries": "geojson",
                "steps": "true",
            },
        )
        resp.raise_for_status()
        payload = resp.json()

    if payload.get("code") != "Ok" or not payload.get("routes"):
        raise ValueError("No driving route found between these two locations")

    route = payload["routes"][0]
    total_distance_m = float(route["distance"])
    total_duration_s = float(route["duration"])
    total_km = max(0.2, round(total_distance_m / 1000.0, 2))
    raw_steps: list[dict[str, Any]] = route["legs"][0].get("steps", [])

    # Convert step geometries into candidate chunks
    chunks: list[dict[str, Any]] = []
    for st in raw_steps:
        dist_m = float(st.get("distance", 0.0))
        dur_s = float(st.get("duration", 0.0))
        geom = st.get("geometry", {}).get("coordinates", [])
        coords = [(float(c[1]), float(c[0])) for c in geom] if geom else []
        if not coords:
            continue
        maneuver = st.get("maneuver", {}) or {}
        m_type = str(maneuver.get("type", ""))
        m_mod = str(maneuver.get("modifier", ""))
        road_name = str(st.get("name") or st.get("ref") or "").strip()

        if m_type == "arrive" and dist_m < 20 and chunks:
            continue

        chunks.append(
            {
                "distance_m": dist_m,
                "duration_s": dur_s,
                "coords": coords,
                "m_type": m_type,
                "m_mod": m_mod,
                "road_name": road_name,
                "turn_deg": _max_deflection_deg(coords),
            }
        )

    if not chunks:
        raise ValueError("Route returned insufficient road geometry")

    # Group chunks down to at most 8 readable zones while preserving sharp turns & roundabouts
    while len(chunks) > 8:
        # Merge the shortest pair of adjacent chunks
        min_idx = min(
            range(len(chunks) - 1),
            key=lambda i: chunks[i]["distance_m"] + chunks[i + 1]["distance_m"],
        )
        a = chunks[min_idx]
        b = chunks[min_idx + 1]
        merged_coords = a["coords"] + (b["coords"][1:] if len(b["coords"]) > 1 else b["coords"])
        # Keep the more urgent maneuver info
        urgent_a = a["m_type"] in ("roundabout", "rotary", "end of road", "fork") or "sharp" in a["m_mod"]
        urgent_b = b["m_type"] in ("roundabout", "rotary", "end of road", "fork") or "sharp" in b["m_mod"]
        keep = b if (urgent_b and not urgent_a) or (b["turn_deg"] > a["turn_deg"] and not urgent_a) else a
        chunks[min_idx : min_idx + 2] = [
            {
                "distance_m": a["distance_m"] + b["distance_m"],
                "duration_s": a["duration_s"] + b["duration_s"],
                "coords": merged_coords,
                "m_type": keep["m_type"],
                "m_mod": keep["m_mod"],
                "road_name": keep["road_name"] or a["road_name"] or b["road_name"],
                "turn_deg": max(a["turn_deg"], b["turn_deg"], _max_deflection_deg(merged_coords)),
            }
        ]

    all_geo: list[tuple[float, float]] = [
        pt for ch in chunks for pt in ch["coords"]
    ]
    svg_sets = _project_to_svg(all_geo, [ch["coords"] for ch in chunks])

    segments: list[dict[str, Any]] = []
    running_km = 0.0
    for idx, ch in enumerate(chunks, start=1):
        seg_km = ch["distance_m"] / 1000.0
        start_km = round(running_km, 2)
        end_km = round(running_km + seg_km, 2) if idx < len(chunks) else total_km
        running_km += seg_km

        m_type = ch["m_type"]
        m_mod = ch["m_mod"]
        turn_deg = ch["turn_deg"]

        is_stop_zone = (
            m_type in ("roundabout", "rotary", "end of road")
            or "sharp" in m_mod
            or "uturn" in m_mod
            or turn_deg >= 72.0
            or (idx == len(chunks) and ch["distance_m"] < 260)
        )
        is_reduce_zone = (
            not is_stop_zone
            and (
                m_type in ("turn", "fork", "merge", "on ramp", "off ramp")
                or turn_deg >= 28.0
                or ch["distance_m"] < 350
            )
        )

        if is_stop_zone:
            driver_action = "PREPARE_TO_STOP"
            curve: CurveSeverity = "blind" if turn_deg >= 75.0 else "moderate"
            zone_type: ZoneType = "blackspot" if turn_deg >= 100.0 else "village_crossing"
            hazard_type: str | None = "junction"
            action_note = (
                "Roundabout or rotary ahead; slow and be ready to stop for cross traffic"
                if m_type in ("roundabout", "rotary")
                else "Sharp bend or endpoint ahead; cover the brake and prepare to stop"
            )
        elif is_reduce_zone:
            driver_action = "REDUCE_SPEED"
            curve = "moderate"
            zone_type = "open_highway"
            hazard_type = "curve"
            turn_hint = f"{m_mod} {m_type}".strip() or "curved geometry"
            action_note = f"Slow down for {turn_hint} ({int(round(turn_deg))} deg road bend)"
        else:
            driver_action = "GO_FAST"
            curve = "straight"
            zone_type = "open_highway"
            hazard_type = None
            action_note = "Relatively straight stretch; safe to cruise up to the dynamic limit"

        posted_limit = _estimate_posted_limit_kmh(ch["distance_m"], ch["duration_s"], driver_action)
        eval_res = evaluate_risk(
            EvaluationRequest(
                current_speed_kmh=posted_limit,
                posted_limit_kmh=posted_limit,
                curve_severity=curve,
                weather=weather,
                lighting=lighting,
                zone_type=zone_type,
                hazard_distance_m=220 if hazard_type else None,
                segment_id=f"RT-{idx}",
                hazard_label=ch["road_name"] or f"Zone {idx}",
            )
        )
        safe = eval_res.recommended_safe_speed_kmh

        if driver_action == "GO_FAST":
            action_label = f"Go up to {safe} km/h"
            typical_speed = max(20, safe - 4)
        elif driver_action == "REDUCE_SPEED":
            action_label = f"Reduce to {safe} km/h"
            typical_speed = min(110, safe + 18)
        else:
            action_label = f"Prepare to stop, max {safe} km/h"
            typical_speed = min(100, safe + 22)

        road = ch["road_name"] or (
            "Origin sector" if idx == 1 else "Destination approach" if idx == len(chunks) else f"Road segment {idx}"
        )
        if m_type in ("roundabout", "rotary"):
            display_name = f"{road} roundabout"
        elif idx == len(chunks):
            display_name = f"Approach to {to_label or road}"
        elif m_type == "turn" and m_mod:
            display_name = f"{road} ({m_mod})"
        else:
            display_name = road

        # Re-evaluate at typical observed speed so polyline coloring highlights real risks clearly
        baseline = evaluate_risk(
            EvaluationRequest(
                current_speed_kmh=typical_speed,
                posted_limit_kmh=posted_limit,
                curve_severity=curve,
                weather=weather,
                lighting=lighting,
                zone_type=zone_type,
                hazard_distance_m=200 if hazard_type else None,
                segment_id=f"RT-{idx}",
                hazard_label=display_name,
            )
        )

        segments.append(
            {
                "id": f"RT-{idx}",
                "name": display_name,
                "short_name": _short_label(road),
                "start_km": start_km,
                "end_km": end_km,
                "posted_limit_kmh": posted_limit,
                "typical_speed_kmh": typical_speed,
                "curve_severity": curve,
                "weather": weather,
                "lighting": lighting,
                "zone_type": zone_type,
                "hazard_type": hazard_type,
                "hazard_label": display_name,
                "is_blackspot": driver_action == "PREPARE_TO_STOP",
                "historical_incidents": 0,
                "base_near_misses": 0,
                "base_events_prevented": 0,
                "base_avg_reduction_kmh": 0.0,
                "base_distance_saved_m": 0.0,
                "waypoints": svg_sets[idx - 1],
                "geo_waypoints": [[round(p[0], 6), round(p[1], 6)] for p in ch["coords"]],
                "driver_action": driver_action,
                "action_label": action_label,
                "action_note": action_note,
                "baseline_evaluation": baseline.model_dump(),
            }
        )

    origin_short = from_label or f"{from_lat:.3f}, {from_lng:.3f}"
    dest_short = to_label or f"{to_lat:.3f}, {to_lng:.3f}"
    center_lat = (min(p[0] for p in all_geo) + max(p[0] for p in all_geo)) / 2.0
    center_lng = (min(p[1] for p in all_geo) + max(p[1] for p in all_geo)) / 2.0

    return {
        "corridor": {
            "id": "custom-live-route",
            "name": f"{origin_short} to {dest_short}",
            "subtitle": f"{total_km:.1f} km · {max(1, round(total_duration_s / 60))} min driving route",
            "total_length_km": total_km,
            "duration_min": max(1, round(total_duration_s / 60)),
            "viewbox": {"width": 1000, "height": 380},
            "geo": {
                "center": {"lat": center_lat, "lng": center_lng},
                "origin": {"lat": from_lat, "lng": from_lng},
                "destination": {"lat": to_lat, "lng": to_lng},
            },
            "landmarks": [],
        },
        "segments": segments,
        "summary": {
            "distance_km": total_km,
            "duration_min": max(1, round(total_duration_s / 60)),
            "go_fast_zones": sum(1 for s in segments if s["driver_action"] == "GO_FAST"),
            "reduce_zones": sum(1 for s in segments if s["driver_action"] == "REDUCE_SPEED"),
            "stop_zones": sum(1 for s in segments if s["driver_action"] == "PREPARE_TO_STOP"),
        },
    }
