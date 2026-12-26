"""FastAPI server for VeloGuard AI — Dynamic Safe Speed & Rural Corridor Risk Platform."""

from __future__ import annotations

import asyncio
import json
from typing import AsyncGenerator, Literal

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from risk_engine import (
    CurveSeverity,
    EvaluationRequest,
    EvaluationResponse,
    LightingCondition,
    WeatherCondition,
    ZoneType,
    evaluate_risk,
)
from routing import geocode_place, plan_route, reverse_geocode
from scenarios import (
    DEMO_DURATION_S,
    PRESET_SCENARIOS,
    analytics_store,
    get_scenarios_payload,
    interpolate_demo_frame,
)

app = FastAPI(
    title="VeloGuard AI API",
    description="Deterministic dynamic safe-speed engine, rural highway corridor telemetry, and authority analytics.",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


class RecordEventRequest(BaseModel):
    segment_id: str | None = None
    current_speed_kmh: float = Field(..., ge=0, le=180)
    posted_limit_kmh: float = Field(default=80, ge=30, le=130)
    recommended_safe_speed_kmh: int = Field(..., ge=20, le=130)
    braking_distance_saved_m: float = Field(default=0.0, ge=0)
    risk_score: int = Field(..., ge=0, le=100)
    risk_level: Literal["SAFE", "CAUTION", "HIGH", "CRITICAL"]
    weather: WeatherCondition = "clear"
    lighting: LightingCondition = "day"
    curve_severity: CurveSeverity = "straight"
    zone_type: ZoneType = "open_highway"
    action_taken: str = "Proactive Advisory"
    prevented: bool = True
    source: str = "demo"
    dedupe_key: str | None = None


@app.get("/api/health")
def health() -> dict[str, str]:
    return {
        "status": "ok",
        "service": "veloguard-ai",
        "version": "1.1.0",
    }


@app.get("/api/auth/me")
def auth_me() -> dict:
    import os

    return {
        "authenticated": False,
        "email": None,
        "role": None,
        "auth_configured": bool(
            os.environ.get("ADMIN_EMAIL")
            and (os.environ.get("ADMIN_PASSWORD_HASH") or os.environ.get("ADMIN_PASSWORD"))
            and len(os.environ.get("ADMIN_SESSION_SECRET", "")) >= 24
        ),
        "admin_email_configured": bool(os.environ.get("ADMIN_EMAIL")),
        "password_configured": bool(
            os.environ.get("ADMIN_PASSWORD_HASH") or os.environ.get("ADMIN_PASSWORD")
        ),
        "session_secret_configured": len(os.environ.get("ADMIN_SESSION_SECRET", "")) >= 24,
    }


@app.get("/api/maps/config")
def maps_config() -> dict:
    import os

    return {
        "configured": bool(os.environ.get("GOOGLE_MAPS_API_KEY")),
        "public_enabled": False,
        "browser_key": None,
    }


@app.post("/api/evaluate", response_model=EvaluationResponse)
def evaluate(payload: EvaluationRequest) -> EvaluationResponse:
    result = evaluate_risk(payload)
    if payload.record_event and result.risk_level in ("CAUTION", "HIGH", "CRITICAL"):
        analytics_store.record(
            segment_id=payload.segment_id or "SEG-4",
            current_speed_kmh=result.current_speed_kmh,
            posted_limit_kmh=result.posted_limit_kmh,
            recommended_safe_speed_kmh=result.recommended_safe_speed_kmh,
            braking_distance_saved_m=result.braking_distance_saved_m,
            risk_score=result.risk_score,
            risk_level=result.risk_level,
            weather=payload.weather,
            lighting=payload.lighting,
            curve_severity=payload.curve_severity,
            zone_type=payload.zone_type,
            action_taken=(
                "Manual Stress-Test Alert"
                if result.risk_level in ("HIGH", "CRITICAL")
                else "Manual Advisory Check"
            ),
            prevented=result.risk_level in ("HIGH", "CRITICAL"),
            source="stress_test",
        )
    return result


@app.get("/api/scenarios")
def scenarios() -> dict:
    return get_scenarios_payload()


@app.get("/api/route/geocode")
def route_geocode(q: str = Query(..., min_length=2, max_length=160)) -> dict:
    try:
        return {"results": geocode_place(q)}
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Geocoding lookup failed: {exc}") from exc


@app.get("/api/route/reverse")
def route_reverse(
    lat: float = Query(..., ge=-90, le=90),
    lng: float = Query(..., ge=-180, le=180),
) -> dict:
    return reverse_geocode(lat, lng)


@app.get("/api/route/plan")
def route_plan(
    from_lat: float = Query(..., ge=-90, le=90),
    from_lng: float = Query(..., ge=-180, le=180),
    to_lat: float = Query(..., ge=-90, le=90),
    to_lng: float = Query(..., ge=-180, le=180),
    from_label: str | None = Query(default=None),
    to_label: str | None = Query(default=None),
    weather: WeatherCondition = Query(default="clear"),
    lighting: LightingCondition = Query(default="day"),
) -> dict:
    try:
        return plan_route(
            from_lat=from_lat,
            from_lng=from_lng,
            to_lat=to_lat,
            to_lng=to_lng,
            from_label=from_label,
            to_label=to_label,
            weather=weather,
            lighting=lighting,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Route service unavailable: {exc}") from exc


@app.get("/api/analytics")
def analytics() -> dict:
    return analytics_store.get_snapshot()


@app.post("/api/analytics/record")
def record_analytics_event(payload: RecordEventRequest) -> dict:
    entry = analytics_store.record(
        segment_id=payload.segment_id,
        current_speed_kmh=payload.current_speed_kmh,
        posted_limit_kmh=payload.posted_limit_kmh,
        recommended_safe_speed_kmh=payload.recommended_safe_speed_kmh,
        braking_distance_saved_m=payload.braking_distance_saved_m,
        risk_score=payload.risk_score,
        risk_level=payload.risk_level,
        weather=payload.weather,
        lighting=payload.lighting,
        curve_severity=payload.curve_severity,
        zone_type=payload.zone_type,
        action_taken=payload.action_taken,
        prevented=payload.prevented,
        source=payload.source,
        dedupe_key=payload.dedupe_key,
    )
    return {"recorded": entry is not None, "event": entry}


@app.post("/api/analytics/reset")
def reset_analytics() -> dict:
    analytics_store.reset()
    return {"status": "reset", "analytics": analytics_store.get_snapshot()}


@app.get("/api/telemetry/stream")
async def telemetry_stream(
    mode: Literal["demo", "preset"] = Query(default="demo"),
    scenario_id: str = Query(default="clear_highway"),
    start_s: float = Query(default=0.0, ge=0.0, le=DEMO_DURATION_S),
    interval_ms: int = Query(default=500, ge=150, le=2000),
    max_ticks: int = Query(default=200, ge=1, le=1000),
) -> StreamingResponse:
    """Server-Sent Events stream emitting live evaluated rural-corridor telemetry."""

    async def event_generator() -> AsyncGenerator[str, None]:
        interval_s = interval_ms / 1000.0
        preset = next(
            (p for p in PRESET_SCENARIOS if p["id"] == scenario_id),
            PRESET_SCENARIOS[0],
        )

        for tick in range(max_ticks):
            if mode == "demo":
                elapsed = min(DEMO_DURATION_S, start_s + tick * interval_s)
                frame = interpolate_demo_frame(elapsed)
                yield f"data: {json.dumps(frame)}\n\n"
                if elapsed >= DEMO_DURATION_S:
                    yield f"event: complete\ndata: {json.dumps({'elapsed_s': DEMO_DURATION_S})}\n\n"
                    break
            else:
                # Subtle realistic cruising oscillation around the chosen preset
                wave = (tick % 8 - 4) * 0.4
                eval_req = EvaluationRequest(
                    current_speed_kmh=max(0.0, round(preset["current_speed_kmh"] + wave, 1)),
                    posted_limit_kmh=preset["posted_limit_kmh"],
                    curve_severity=preset["curve_severity"],
                    weather=preset["weather"],
                    lighting=preset["lighting"],
                    zone_type=preset["zone_type"],
                    hazard_distance_m=preset["hazard_distance_m"],
                    segment_id=preset["segment_id"],
                    hazard_label=preset["hazard_label"],
                )
                frame = {
                    "mode": "preset",
                    "scenario_id": preset["id"],
                    "distance_km": preset["distance_km"],
                    "segment_id": preset["segment_id"],
                    "hazard_distance_m": preset["hazard_distance_m"],
                    "hazard_label": preset["hazard_label"],
                    "input": eval_req.model_dump(),
                    "evaluation": evaluate_risk(eval_req).model_dump(),
                }
                yield f"data: {json.dumps(frame)}\n\n"

            await asyncio.sleep(interval_s)

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )
