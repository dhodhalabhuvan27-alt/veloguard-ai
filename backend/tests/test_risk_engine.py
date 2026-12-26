"""Unit and API contract tests for VeloGuard AI."""

from __future__ import annotations

import sys
from pathlib import Path

from fastapi.testclient import TestClient

BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from main import app  # noqa: E402
from risk_engine import EvaluationRequest, compute_stopping_distance, evaluate_risk  # noqa: E402
from scenarios import DEMO_DURATION_S, analytics_store, interpolate_demo_frame  # noqa: E402

client = TestClient(app)


def test_clear_highway_is_safe() -> None:
    res = evaluate_risk(
        EvaluationRequest(
            current_speed_kmh=84,
            posted_limit_kmh=90,
            curve_severity="straight",
            weather="clear",
            lighting="day",
            zone_type="open_highway",
        )
    )
    assert res.recommended_safe_speed_kmh == 90
    assert res.risk_level == "SAFE"
    assert res.risk_score < 25
    assert res.speed_excess_kmh < 0


def test_rainy_blind_curve_night_high_risk() -> None:
    res = evaluate_risk(
        EvaluationRequest(
            current_speed_kmh=68,
            posted_limit_kmh=80,
            curve_severity="blind",
            weather="rain",
            lighting="unlit_night",
            zone_type="open_highway",
            hazard_distance_m=280,
        )
    )
    assert res.recommended_safe_speed_kmh == 35
    assert res.risk_level == "HIGH"
    assert 50 <= res.risk_score < 75
    assert res.braking_distance_saved_m > 30
    assert "35" in res.voice_prompt


def test_village_crossing_blackspot_is_critical() -> None:
    res = evaluate_risk(
        EvaluationRequest(
            current_speed_kmh=76,
            posted_limit_kmh=70,
            curve_severity="moderate",
            weather="rain",
            lighting="unlit_night",
            zone_type="village_crossing",
            hazard_distance_m=180,
        )
    )
    assert res.recommended_safe_speed_kmh == 25
    assert res.risk_level == "CRITICAL"
    assert res.risk_score >= 75
    assert res.braking_distance_saved_m > 50


def test_monotonic_safe_speed_and_braking_physics() -> None:
    dry_curve = evaluate_risk(
        EvaluationRequest(current_speed_kmh=70, posted_limit_kmh=80, weather="clear")
    )
    wet_curve = evaluate_risk(
        EvaluationRequest(current_speed_kmh=70, posted_limit_kmh=80, weather="rain")
    )
    fog_curve = evaluate_risk(
        EvaluationRequest(current_speed_kmh=70, posted_limit_kmh=80, weather="fog")
    )
    assert dry_curve.recommended_safe_speed_kmh >= wet_curve.recommended_safe_speed_kmh
    assert wet_curve.recommended_safe_speed_kmh >= fog_curve.recommended_safe_speed_kmh

    _, _, dry_dist = compute_stopping_distance(80, 0.75, 1.0)
    _, _, wet_dist = compute_stopping_distance(80, 0.45, 1.0)
    assert wet_dist > dry_dist

    assert evaluate_risk(
        EvaluationRequest(current_speed_kmh=0, posted_limit_kmh=80)
    ).risk_score == 0


def test_demo_timeline_stages_progress_correctly() -> None:
    stage1 = interpolate_demo_frame(8.0)
    stage2_peak = interpolate_demo_frame(30.0)
    stage2_safe = interpolate_demo_frame(44.5)
    stage3_crit = interpolate_demo_frame(55.0)
    stage3_saved = interpolate_demo_frame(70.0)

    assert stage1["evaluation"]["risk_level"] == "SAFE"
    assert stage2_peak["evaluation"]["risk_level"] == "HIGH"
    assert stage2_safe["evaluation"]["risk_level"] in ("SAFE", "CAUTION")
    assert stage3_crit["evaluation"]["risk_level"] == "CRITICAL"
    assert stage3_saved["evaluation"]["risk_level"] in ("SAFE", "CAUTION")
    assert interpolate_demo_frame(DEMO_DURATION_S)["progress_pct"] == 100.0


def test_api_endpoints_and_analytics_recording() -> None:
    analytics_store.reset()

    h = client.get("/api/health")
    assert h.status_code == 200
    assert h.json()["status"] == "ok"

    sc = client.get("/api/scenarios")
    assert sc.status_code == 200
    sc_data = sc.json()
    assert len(sc_data["segments"]) == 8
    assert len(sc_data["presets"]) == 3

    before = client.get("/api/analytics").json()["kpis"]["high_risk_events_prevented"]

    ev = client.post(
        "/api/evaluate",
        json={
            "current_speed_kmh": 78,
            "posted_limit_kmh": 70,
            "curve_severity": "moderate",
            "weather": "rain",
            "lighting": "unlit_night",
            "zone_type": "village_crossing",
            "hazard_distance_m": 150,
            "segment_id": "SEG-6",
            "record_event": True,
        },
    )
    assert ev.status_code == 200
    assert ev.json()["risk_level"] == "CRITICAL"

    after = client.get("/api/analytics").json()["kpis"]["high_risk_events_prevented"]
    assert after == before + 1

    # SSE stream emits valid JSON telemetry frames and terminates cleanly on max_ticks
    with client.stream("GET", "/api/telemetry/stream?mode=demo&interval_ms=150&max_ticks=2") as r:
        assert r.status_code == 200
        body = "".join(r.iter_text())
        assert "data: " in body
        assert "risk_score" in body

    reset_res = client.post("/api/analytics/reset")
    assert reset_res.status_code == 200
    assert reset_res.json()["analytics"]["kpis"]["high_risk_events_prevented"] == before
