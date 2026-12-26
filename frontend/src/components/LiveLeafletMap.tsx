import React, { useEffect, useMemo, useRef } from 'react';
import L from 'leaflet';
import { ExternalLink } from 'lucide-react';
import { RISK_STYLES, type CorridorSegment, type RiskLevel } from '../types/veloguard';
import type { LiveGpsFix } from '../hooks/useLiveGps';

function interpolateGeoPose(
  segments: CorridorSegment[],
  distanceKm: number
): { lat: number; lng: number } {
  const seg =
    segments.find((s) => distanceKm >= s.start_km && distanceKm <= s.end_km) ||
    segments[segments.length - 1];
  const pts = seg?.geo_waypoints || [];
  if (pts.length === 0) return { lat: 13.176, lng: 78.169 };
  if (pts.length === 1) return { lat: pts[0][0], lng: pts[0][1] };

  const frac = Math.max(
    0,
    Math.min(1, (distanceKm - seg.start_km) / Math.max(seg.end_km - seg.start_km, 1e-6))
  );
  const scaled = frac * (pts.length - 1);
  const idx = Math.min(pts.length - 2, Math.floor(scaled));
  const local = scaled - idx;
  return {
    lat: pts[idx][0] + (pts[idx + 1][0] - pts[idx][0]) * local,
    lng: pts[idx][1] + (pts[idx + 1][1] - pts[idx][1]) * local,
  };
}

function shortActionLabel(seg: CorridorSegment): string {
  const safe = seg.baseline_evaluation.recommended_safe_speed_kmh;
  if (seg.driver_action === 'GO_FAST') return `Go ${safe}`;
  if (seg.driver_action === 'PREPARE_TO_STOP') return `Stop ${safe}`;
  return `Slow ${safe}`;
}

const MARKER_ANCHORS: Record<string, [number, number]> = {
  'SEG-1': [-10, 8],
  'SEG-2': [-10, 12],
  'SEG-3': [-10, 12],
  'SEG-4': [-10, 10],
  'SEG-5': [64, 4],
  'SEG-6': [68, 12],
  'SEG-7': [-10, 16],
  'SEG-8': [-10, 22],
};

interface LiveLeafletMapProps {
  geo: {
    center: { lat: number; lng: number };
    origin: { lat: number; lng: number };
    destination: { lat: number; lng: number };
  };
  segments: CorridorSegment[];
  distanceKm: number;
  currentRiskLevel: RiskLevel;
  currentSpeed: number;
  activeSegmentId: string;
  gpsFix: LiveGpsFix | null;
  onSelectSegment?: (segment: CorridorSegment) => void;
}

export const LiveLeafletMap: React.FC<LiveLeafletMapProps> = ({
  geo,
  segments,
  distanceKm,
  currentRiskLevel,
  currentSpeed,
  activeSegmentId,
  gpsFix,
  onSelectSegment,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const overlaysRef = useRef<L.LayerGroup | null>(null);
  const vehicleRef = useRef<L.Marker | null>(null);
  const onSelectRef = useRef(onSelectSegment);
  onSelectRef.current = onSelectSegment;

  const activePos = useMemo(
    () => (gpsFix ? { lat: gpsFix.lat, lng: gpsFix.lng } : interpolateGeoPose(segments, distanceKm)),
    [gpsFix, segments, distanceKm]
  );

  const googleUrl = useMemo(() => {
    const orig = gpsFix
      ? `${gpsFix.lat},${gpsFix.lng}`
      : `${geo.origin.lat},${geo.origin.lng}`;
    return `https://www.google.com/maps/dir/?api=1&origin=${orig}&destination=${geo.destination.lat},${geo.destination.lng}&travelmode=driving`;
  }, [geo, gpsFix]);

  const appleUrl = useMemo(() => {
    const orig = gpsFix
      ? `saddr=${gpsFix.lat},${gpsFix.lng}&`
      : `saddr=${geo.origin.lat},${geo.origin.lng}&`;
    return `https://maps.apple.com/?${orig}daddr=${geo.destination.lat},${geo.destination.lng}&dirflg=d`;
  }, [geo, gpsFix]);

  // Initialize Leaflet map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [geo.center.lat, geo.center.lng],
      zoom: 13,
      zoomControl: true,
      scrollWheelZoom: true,
    });

    // Real watermark-free OpenStreetMap street tiles styled flat dark (zero API key required)
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
      className: 'vg-osm-tiles',
    }).addTo(map);

    overlaysRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    const bounds = L.latLngBounds([]);
    segments.forEach((seg) => {
      seg.geo_waypoints.forEach(([lat, lng]) => bounds.extend([lat, lng]));
    });
    if (bounds.isValid()) {
      map.fitBounds(bounds, { padding: [36, 36] });
    }

    return () => {
      map.remove();
      mapRef.current = null;
      overlaysRef.current = null;
      vehicleRef.current = null;
    };
  }, [geo.center.lat, geo.center.lng, segments]);

  // Render corridor polylines and zone action labels whenever activeSegmentId changes
  useEffect(() => {
    const map = mapRef.current;
    const layer = overlaysRef.current;
    if (!map || !layer) return;

    layer.clearLayers();

    // Render real origin and destination pins
    const startPin = L.circleMarker([geo.origin.lat, geo.origin.lng], {
      radius: 6,
      color: '#0b0e14',
      weight: 2,
      fillColor: '#38bdf8',
      fillOpacity: 1,
    })
      .addTo(layer)
      .bindTooltip('Start', { direction: 'top', className: 'vg-tooltip' });

    const endPin = L.circleMarker([geo.destination.lat, geo.destination.lng], {
      radius: 6,
      color: '#0b0e14',
      weight: 2,
      fillColor: '#f3f5f8',
      fillOpacity: 1,
    })
      .addTo(layer)
      .bindTooltip('Destination', { direction: 'top', className: 'vg-tooltip' });

    void startPin;
    void endPin;

    for (const seg of segments) {
      const latlngs: L.LatLngExpression[] = seg.geo_waypoints.map(([lat, lng]) => [lat, lng]);
      const color = RISK_STYLES[seg.baseline_evaluation.risk_level].color;
      const isActive = seg.id === activeSegmentId;

      const poly = L.polyline(latlngs, {
        color,
        weight: isActive ? 9 : 6,
        opacity: isActive ? 1 : 0.88,
        lineCap: 'round',
        lineJoin: 'round',
      }).addTo(layer);

      poly.on('click', () => onSelectRef.current?.(seg));

      if (latlngs.length > 0) {
        const mid = seg.geo_waypoints[Math.floor(seg.geo_waypoints.length / 2)];
        const label = shortActionLabel(seg);
        const anchor = MARKER_ANCHORS[seg.id] || [-8, 10];
        const icon = L.divIcon({
          className: 'vg-zone-marker',
          html: `<div style="background:#0b0e14;color:${color};font-family:'JetBrains Mono',monospace;font-size:10px;font-weight:600;padding:2px 5px;border-left:2px solid ${color};white-space:nowrap;">${label}</div>`,
          iconSize: [0, 0],
          iconAnchor: anchor,
        });
        const pin = L.marker([mid[0], mid[1]], { icon }).addTo(layer);
        pin.on('click', () => onSelectRef.current?.(seg));
        pin.bindTooltip(`${seg.name} — ${seg.action_label}`, {
          direction: 'top',
          offset: [0, -10],
          className: 'vg-tooltip',
        });

        if (seg.is_blackspot) {
          L.circle([mid[0], mid[1]], {
            radius: 170,
            color,
            weight: 1.5,
            fillColor: color,
            fillOpacity: 0.14,
          }).addTo(layer);
        }
      }
    }
  }, [segments, activeSegmentId, geo.origin.lat, geo.origin.lng, geo.destination.lat, geo.destination.lng]);

  // Refit map bounds strictly when the route origin/destination changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map || gpsFix) return;
    const bounds = L.latLngBounds([]);
    segments.forEach((seg) => {
      seg.geo_waypoints.forEach(([lat, lng]) => bounds.extend([lat, lng]));
    });
    if (bounds.isValid()) {
      map.fitBounds(bounds, { padding: [36, 36] });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [geo.origin.lat, geo.origin.lng, geo.destination.lat, geo.destination.lng]);

  // Move live vehicle marker smoothly for GPS or demo drive
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const color = RISK_STYLES[currentRiskLevel].color;
    const html = `<div style="display:flex;flex-direction:column;align-items:center;transform:translate(-50%,-50%);">
      <div style="background:#0b0e14;color:#f3f5f8;font-family:'JetBrains Mono',monospace;font-size:10px;font-weight:600;padding:1px 5px;margin-bottom:3px;white-space:nowrap;">${Math.round(currentSpeed)} km/h</div>
      <div style="width:14px;height:14px;border-radius:9999px;background:${color};border:3px solid #0b0e14;"></div>
    </div>`;

    const icon = L.divIcon({
      className: 'vg-vehicle-marker',
      html,
      iconSize: [0, 0],
    });

    if (!vehicleRef.current) {
      vehicleRef.current = L.marker([activePos.lat, activePos.lng], {
        icon,
        zIndexOffset: 1000,
      }).addTo(map);
    } else {
      vehicleRef.current.setLatLng([activePos.lat, activePos.lng]);
      vehicleRef.current.setIcon(icon);
    }

    if (gpsFix) {
      map.panTo([activePos.lat, activePos.lng], { animate: true, duration: 0.4 });
    }
  }, [activePos.lat, activePos.lng, currentRiskLevel, currentSpeed, gpsFix]);

  return (
    <div className="overflow-hidden rounded">
      <div ref={containerRef} className="h-[340px] w-full bg-[#0f141e]" />
      <div className="flex flex-wrap items-center justify-between gap-3 bg-[#121722] px-4 py-2.5 text-xs">
        <span className="font-mono text-[#9ba4b5] tabular-nums">
          {gpsFix
            ? `Live GPS ${gpsFix.lat.toFixed(5)}, ${gpsFix.lng.toFixed(5)}`
            : `Route position ${activePos.lat.toFixed(5)}, ${activePos.lng.toFixed(5)}`}
        </span>
        <div className="flex flex-wrap items-center gap-4">
          <a
            href={appleUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 font-medium text-[#f3f5f8] hover:text-[#38bdf8]"
          >
            <span>Open in Apple Maps</span>
            <ExternalLink className="h-3 w-3" />
          </a>
          <a
            href={googleUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 font-medium text-[#38bdf8] hover:underline"
          >
            <span>Open in Google Maps</span>
            <ExternalLink className="h-3 w-3" />
          </a>
        </div>
      </div>
    </div>
  );
};
