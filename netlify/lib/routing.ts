import {
  evaluateRisk,
  type CurveSeverity,
  type LightingCondition,
  type WeatherCondition,
  type ZoneType,
} from './riskEngine';

const USER_AGENT = 'VeloGuardAI/1.0 (rural road safety prototype)';

function haversineM(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dp = toRad(lat2 - lat1);
  const dl = toRad(lng2 - lng1);
  const a =
    Math.sin(dp / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dl / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function bearingDeg(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const p1 = toRad(lat1);
  const p2 = toRad(lat2);
  const dl = toRad(lng2 - lng1);
  const y = Math.sin(dl) * Math.cos(p2);
  const x = Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

function angleDiffDeg(a: number, b: number): number {
  const d = Math.abs(a - b) % 360;
  return d <= 180 ? d : 360 - d;
}

function maxDeflectionDeg(coords: [number, number][]): number {
  if (coords.length < 3) return 0;
  const filtered: [number, number][] = [coords[0]];
  for (let i = 1; i < coords.length; i++) {
    const prev = filtered[filtered.length - 1];
    if (haversineM(prev[0], prev[1], coords[i][0], coords[i][1]) >= 18) {
      filtered.push(coords[i]);
    }
  }
  if (filtered.length >= 2 && filtered[filtered.length - 1] !== coords[coords.length - 1]) {
    filtered.push(coords[coords.length - 1]);
  }
  let maxTurn = 0;
  for (let i = 0; i < filtered.length - 2; i++) {
    const b1 = bearingDeg(filtered[i][0], filtered[i][1], filtered[i + 1][0], filtered[i + 1][1]);
    const b2 = bearingDeg(filtered[i + 1][0], filtered[i + 1][1], filtered[i + 2][0], filtered[i + 2][1]);
    maxTurn = Math.max(maxTurn, angleDiffDeg(b1, b2));
  }
  return maxTurn;
}

function estimatePostedLimit(distanceM: number, durationS: number, action: string): number {
  if (action === 'PREPARE_TO_STOP') return 40;
  const avgKmh = (distanceM / Math.max(durationS, 1)) * 3.6;
  const est = Math.max(30, Math.min(100, avgKmh * 1.18));
  return Math.max(30, Math.min(100, Math.round(est / 10) * 10));
}

function projectToSvg(allGeo: [number, number][], segGeos: [number, number][][]): [number, number][][] {
  const lats = allGeo.map((p) => p[0]);
  const lngs = allGeo.map((p) => p[1]);
  const minLat = Math.min(...lats);
  const maxLat = Math.max(...lats);
  const minLng = Math.min(...lngs);
  const maxLng = Math.max(...lngs);
  const spanLat = Math.max(maxLat - minLat, 1e-4);
  const spanLng = Math.max(maxLng - minLng, 1e-4);

  const toXY = (lat: number, lng: number): [number, number] => [
    Math.round((65 + ((lng - minLng) / spanLng) * 870) * 10) / 10,
    Math.round((265 - ((lat - minLat) / spanLat) * 205) * 10) / 10,
  ];

  return segGeos.map((pts) => {
    let sampled = pts;
    if (pts.length > 10) {
      const step = Math.max(1, Math.floor(pts.length / 8));
      sampled = pts.filter((_, i) => i % step === 0);
      if (sampled[sampled.length - 1] !== pts[pts.length - 1]) {
        sampled = [...sampled, pts[pts.length - 1]];
      }
    }
    return sampled.map(([lat, lng]) => toXY(lat, lng));
  });
}

export async function geocodePlace(query: string, limit = 5) {
  const q = query.trim();
  if (!q) return [];
  const url = `https://nominatim.openstreetmap.org/search?format=json&limit=${limit}&q=${encodeURIComponent(q)}`;
  const resp = await fetch(url, { headers: { 'User-Agent': USER_AGENT } });
  if (!resp.ok) throw new Error(`Geocoding error ${resp.status}`);
  const items = (await resp.json()) as Array<{ display_name?: string; lat: string; lon: string }>;
  return items.map((item) => {
    const label = String(item.display_name || q);
    return {
      label,
      short_name: label.split(',')[0].trim().slice(0, 28),
      lat: Number(item.lat),
      lng: Number(item.lon),
    };
  });
}

export async function reverseGeocode(lat: number, lng: number) {
  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}&zoom=14`;
    const resp = await fetch(url, { headers: { 'User-Agent': USER_AGENT } });
    if (!resp.ok) throw new Error('reverse failed');
    const data = (await resp.json()) as { display_name?: string };
    const label = String(data.display_name || `${lat.toFixed(4)}, ${lng.toFixed(4)}`);
    return { label, short_name: label.split(',')[0].trim().slice(0, 28), lat, lng };
  } catch {
    return { label: `Current location (${lat.toFixed(4)}, ${lng.toFixed(4)})`, short_name: 'My location', lat, lng };
  }
}

export async function planRoute(params: {
  fromLat: number;
  fromLng: number;
  toLat: number;
  toLng: number;
  fromLabel?: string | null;
  toLabel?: string | null;
  weather: WeatherCondition;
  lighting: LightingCondition;
}) {
  const url = `https://router.project-osrm.org/route/v1/driving/${params.fromLng},${params.fromLat};${params.toLng},${params.toLat}?overview=full&geometries=geojson&steps=true`;
  const resp = await fetch(url, { headers: { 'User-Agent': USER_AGENT } });
  if (!resp.ok) throw new Error(`OSRM error ${resp.status}`);
  const payload = (await resp.json()) as {
    code?: string;
    routes?: Array<{
      distance: number;
      duration: number;
      legs: Array<{
        steps: Array<{
          distance?: number;
          duration?: number;
          name?: string;
          ref?: string;
          geometry?: { coordinates?: [number, number][] };
          maneuver?: { type?: string; modifier?: string };
        }>;
      }>;
    }>;
  };

  if (payload.code !== 'Ok' || !payload.routes?.length) {
    throw new Error('No driving route found between these two locations');
  }

  const route = payload.routes[0];
  const totalKm = Math.max(0.2, Math.round((route.distance / 1000) * 100) / 100);
  const rawSteps = route.legs[0]?.steps || [];

  interface Chunk {
    distanceM: number;
    durationS: number;
    coords: [number, number][];
    mType: string;
    mMod: string;
    roadName: string;
    turnDeg: number;
  }

  const chunks: Chunk[] = [];
  for (const st of rawSteps) {
    const coords = (st.geometry?.coordinates || []).map((c) => [c[1], c[0]] as [number, number]);
    if (!coords.length) continue;
    const mType = String(st.maneuver?.type || '');
    const distM = Number(st.distance || 0);
    if (mType === 'arrive' && distM < 20 && chunks.length) continue;
    chunks.push({
      distanceM: distM,
      durationS: Number(st.duration || 0),
      coords,
      mType,
      mMod: String(st.maneuver?.modifier || ''),
      roadName: String(st.name || st.ref || '').trim(),
      turnDeg: maxDeflectionDeg(coords),
    });
  }

  while (chunks.length > 8) {
    let minIdx = 0;
    let minVal = Infinity;
    for (let i = 0; i < chunks.length - 1; i++) {
      const val = chunks[i].distanceM + chunks[i + 1].distanceM;
      if (val < minVal) {
        minVal = val;
        minIdx = i;
      }
    }
    const a = chunks[minIdx];
    const b = chunks[minIdx + 1];
    const mergedCoords = [...a.coords, ...(b.coords.length > 1 ? b.coords.slice(1) : b.coords)];
    const urgentA = ['roundabout', 'rotary', 'end of road', 'fork'].includes(a.mType) || a.mMod.includes('sharp');
    const urgentB = ['roundabout', 'rotary', 'end of road', 'fork'].includes(b.mType) || b.mMod.includes('sharp');
    const keep = (urgentB && !urgentA) || (!urgentA && b.turnDeg > a.turnDeg) ? b : a;
    chunks.splice(minIdx, 2, {
      distanceM: a.distanceM + b.distanceM,
      durationS: a.durationS + b.durationS,
      coords: mergedCoords,
      mType: keep.mType,
      mMod: keep.mMod,
      roadName: keep.roadName || a.roadName || b.roadName,
      turnDeg: Math.max(a.turnDeg, b.turnDeg, maxDeflectionDeg(mergedCoords)),
    });
  }

  const allGeo = chunks.flatMap((c) => c.coords);
  const svgSets = projectToSvg(allGeo, chunks.map((c) => c.coords));

  let runningKm = 0;
  const segments = chunks.map((ch, idx) => {
    const segKm = ch.distanceM / 1000;
    const startKm = Math.round(runningKm * 100) / 100;
    const endKm = idx === chunks.length - 1 ? totalKm : Math.round((runningKm + segKm) * 100) / 100;
    runningKm += segKm;

    const isStop =
      ['roundabout', 'rotary', 'end of road'].includes(ch.mType) ||
      ch.mMod.includes('sharp') ||
      ch.mMod.includes('uturn') ||
      ch.turnDeg >= 72 ||
      (idx === chunks.length - 1 && ch.distanceM < 260);
    const isReduce =
      !isStop &&
      (['turn', 'fork', 'merge', 'on ramp', 'off ramp'].includes(ch.mType) ||
        ch.turnDeg >= 28 ||
        ch.distanceM < 350);

    let driverAction: 'GO_FAST' | 'REDUCE_SPEED' | 'PREPARE_TO_STOP';
    let curve: CurveSeverity;
    let zoneType: ZoneType;
    let hazardType: string | null;
    let actionNote: string;

    if (isStop) {
      driverAction = 'PREPARE_TO_STOP';
      curve = ch.turnDeg >= 75 ? 'blind' : 'moderate';
      zoneType = ch.turnDeg >= 100 ? 'blackspot' : 'village_crossing';
      hazardType = 'junction';
      actionNote =
        ch.mType === 'roundabout' || ch.mType === 'rotary'
          ? 'Roundabout or rotary ahead; slow and be ready to stop for cross traffic'
          : 'Sharp bend or endpoint ahead; cover the brake and prepare to stop';
    } else if (isReduce) {
      driverAction = 'REDUCE_SPEED';
      curve = 'moderate';
      zoneType = 'open_highway';
      hazardType = 'curve';
      const hint = `${ch.mMod} ${ch.mType}`.trim() || 'curved geometry';
      actionNote = `Slow down for ${hint} (${Math.round(ch.turnDeg)} deg road bend)`;
    } else {
      driverAction = 'GO_FAST';
      curve = 'straight';
      zoneType = 'open_highway';
      hazardType = null;
      actionNote = 'Relatively straight stretch; safe to cruise up to the dynamic limit';
    }

    const postedLimit = estimatePostedLimit(ch.distanceM, ch.durationS, driverAction);
    const evalRes = evaluateRisk({
      current_speed_kmh: postedLimit,
      posted_limit_kmh: postedLimit,
      curve_severity: curve,
      weather: params.weather,
      lighting: params.lighting,
      zone_type: zoneType,
      hazard_distance_m: hazardType ? 220 : null,
      segment_id: `RT-${idx + 1}`,
      hazard_label: ch.roadName || `Zone ${idx + 1}`,
    });
    const safe = evalRes.recommended_safe_speed_kmh;
    const actionLabel =
      driverAction === 'GO_FAST'
        ? `Go up to ${safe} km/h`
        : driverAction === 'REDUCE_SPEED'
          ? `Reduce to ${safe} km/h`
          : `Prepare to stop, max ${safe} km/h`;
    const typicalSpeed =
      driverAction === 'GO_FAST'
        ? Math.max(20, safe - 4)
        : driverAction === 'REDUCE_SPEED'
          ? Math.min(110, safe + 18)
          : Math.min(100, safe + 22);

    const road =
      ch.roadName ||
      (idx === 0 ? 'Origin sector' : idx === chunks.length - 1 ? 'Destination approach' : `Road segment ${idx + 1}`);
    const displayName =
      ch.mType === 'roundabout' || ch.mType === 'rotary'
        ? `${road} roundabout`
        : idx === chunks.length - 1
          ? `Approach to ${params.toLabel || road}`
          : ch.mType === 'turn' && ch.mMod
            ? `${road} (${ch.mMod})`
            : road;

    const baseline = evaluateRisk({
      current_speed_kmh: typicalSpeed,
      posted_limit_kmh: postedLimit,
      curve_severity: curve,
      weather: params.weather,
      lighting: params.lighting,
      zone_type: zoneType,
      hazard_distance_m: hazardType ? 200 : null,
      segment_id: `RT-${idx + 1}`,
      hazard_label: displayName,
    });

    const short = road.split(/\s+/).slice(0, 2).join(' ').slice(0, 15);

    return {
      id: `RT-${idx + 1}`,
      name: displayName,
      short_name: short || 'Road stretch',
      start_km: startKm,
      end_km: endKm,
      posted_limit_kmh: postedLimit,
      typical_speed_kmh: typicalSpeed,
      curve_severity: curve,
      weather: params.weather,
      lighting: params.lighting,
      zone_type: zoneType,
      hazard_type: hazardType,
      hazard_label: displayName,
      is_blackspot: driverAction === 'PREPARE_TO_STOP',
      historical_incidents: 0,
      base_near_misses: 0,
      base_events_prevented: 0,
      base_avg_reduction_kmh: 0,
      base_distance_saved_m: 0,
      waypoints: svgSets[idx],
      geo_waypoints: ch.coords.map(([lat, lng]) => [Math.round(lat * 1e6) / 1e6, Math.round(lng * 1e6) / 1e6]),
      driver_action: driverAction,
      action_label: actionLabel,
      action_note: actionNote,
      baseline_evaluation: baseline,
    };
  });

  const lats = allGeo.map((p) => p[0]);
  const lngs = allGeo.map((p) => p[1]);
  const durationMin = Math.max(1, Math.round(route.duration / 60));

  return {
    corridor: {
      id: 'custom-live-route',
      name: `${params.fromLabel || `${params.fromLat.toFixed(3)}, ${params.fromLng.toFixed(3)}`} to ${params.toLabel || `${params.toLat.toFixed(3)}, ${params.toLng.toFixed(3)}`}`,
      subtitle: `${totalKm.toFixed(1)} km · ${durationMin} min driving route`,
      total_length_km: totalKm,
      duration_min: durationMin,
      viewbox: { width: 1000, height: 380 },
      geo: {
        center: { lat: (Math.min(...lats) + Math.max(...lats)) / 2, lng: (Math.min(...lngs) + Math.max(...lngs)) / 2 },
        origin: { lat: params.fromLat, lng: params.fromLng },
        destination: { lat: params.toLat, lng: params.toLng },
      },
      landmarks: [],
    },
    segments,
    summary: {
      distance_km: totalKm,
      duration_min: durationMin,
      go_fast_zones: segments.filter((s) => s.driver_action === 'GO_FAST').length,
      reduce_zones: segments.filter((s) => s.driver_action === 'REDUCE_SPEED').length,
      stop_zones: segments.filter((s) => s.driver_action === 'PREPARE_TO_STOP').length,
    },
  };
}
