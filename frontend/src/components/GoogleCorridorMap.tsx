import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ExternalLink, ShieldCheck } from 'lucide-react';
import { fetchMapsConfig } from '../lib/api';
import { RISK_STYLES, type CorridorSegment, type RiskLevel } from '../types/veloguard';
import type { LiveGpsFix } from '../hooks/useLiveGps';

declare global {
  interface Window {
    google?: {
      maps: {
        Map: new (el: HTMLElement, opts: Record<string, unknown>) => {
          panTo: (pos: { lat: number; lng: number }) => void;
          fitBounds: (bounds: unknown, padding?: number) => void;
        };
        Polyline: new (opts: Record<string, unknown>) => {
          setMap: (map: unknown) => void;
          addListener: (event: string, fn: () => void) => void;
        };
        Marker: new (opts: Record<string, unknown>) => {
          setPosition: (pos: { lat: number; lng: number }) => void;
          setIcon: (icon: Record<string, unknown>) => void;
          setMap: (map: unknown) => void;
        };
        Circle: new (opts: Record<string, unknown>) => {
          setMap: (map: unknown) => void;
        };
        LatLngBounds: new () => {
          extend: (pos: { lat: number; lng: number }) => void;
        };
        SymbolPath: { CIRCLE: unknown };
      };
    };
    gm_authFailure?: () => void;
  }
}

const DARK_MAP_STYLES = [
  { elementType: 'geometry', stylers: [{ color: '#0f141e' }] },
  { elementType: 'labels.text.fill', stylers: [{ color: '#7d889c' }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: '#0b0e14' }] },
  { featureType: 'administrative', elementType: 'geometry.stroke', stylers: [{ color: '#1e2536' }] },
  { featureType: 'poi', stylers: [{ visibility: 'off' }] },
  { featureType: 'transit', stylers: [{ visibility: 'off' }] },
  { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#1d2433' }] },
  { featureType: 'road.highway', elementType: 'geometry', stylers: [{ color: '#273147' }] },
  { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#0a1628' }] },
];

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

let loadedScriptKey: string | null = null;
let loadPromise: Promise<void> | null = null;

function loadGoogleMapsScript(apiKey: string): Promise<void> {
  if (window.google?.maps && loadedScriptKey === apiKey) return Promise.resolve();
  if (loadPromise && loadedScriptKey === apiKey) return loadPromise;
  loadedScriptKey = apiKey;
  loadPromise = new Promise((resolve, reject) => {
    const existing = document.getElementById('vg-google-maps-script');
    if (existing) existing.remove();
    const script = document.createElement('script');
    script.id = 'vg-google-maps-script';
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(apiKey)}`;
    script.async = true;
    script.defer = true;
    script.onload = () => {
      if (window.google?.maps) resolve();
      else reject(new Error('Google Maps loaded without maps API'));
    };
    script.onerror = () => reject(new Error('Failed to load Google Maps SDK'));
    document.head.appendChild(script);
  });
  return loadPromise;
}

interface GoogleCorridorMapProps {
  geo: {
    center: { lat: number; lng: number };
    origin: { lat: number; lng: number };
    destination: { lat: number; lng: number };
  };
  segments: CorridorSegment[];
  distanceKm: number;
  currentRiskLevel: RiskLevel;
  activeSegmentId: string;
  gpsFix: LiveGpsFix | null;
  onSelectSegment?: (segment: CorridorSegment) => void;
  onSwitchToSchematic: () => void;
}

export const GoogleCorridorMap: React.FC<GoogleCorridorMapProps> = ({
  geo,
  segments,
  distanceKm,
  currentRiskLevel,
  activeSegmentId,
  gpsFix,
  onSelectSegment,
  onSwitchToSchematic,
}) => {
  const [status, setStatus] = useState<'loading' | 'locked' | 'ready' | 'error'>('loading');
  const [configured, setConfigured] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [apiKey, setApiKey] = useState<string | null>(null);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<InstanceType<NonNullable<typeof window.google>['maps']['Map']> | null>(null);
  const markerRef = useRef<InstanceType<NonNullable<typeof window.google>['maps']['Marker']> | null>(null);
  const overlaysRef = useRef<Array<{ setMap: (m: unknown) => void }>>([]);
  const onSelectRef = useRef(onSelectSegment);
  onSelectRef.current = onSelectSegment;

  const directionsUrl = useMemo(() => {
    const orig = gpsFix ? `${gpsFix.lat},${gpsFix.lng}` : `${geo.origin.lat},${geo.origin.lng}`;
    return `https://www.google.com/maps/dir/?api=1&origin=${orig}&destination=${geo.destination.lat},${geo.destination.lng}&travelmode=driving`;
  }, [geo, gpsFix]);

  const appleDirectionsUrl = useMemo(() => {
    const orig = gpsFix ? `${gpsFix.lat},${gpsFix.lng}` : `${geo.origin.lat},${geo.origin.lng}`;
    return `https://maps.apple.com/?saddr=${orig}&daddr=${geo.destination.lat},${geo.destination.lng}&dirflg=d`;
  }, [geo, gpsFix]);

  const activePos = useMemo(
    () => (gpsFix ? { lat: gpsFix.lat, lng: gpsFix.lng } : interpolateGeoPose(segments, distanceKm)),
    [gpsFix, segments, distanceKm]
  );

  // Fetch key policy strictly from server (never stored in client bundle or sessionStorage)
  useEffect(() => {
    let cancelled = false;
    fetchMapsConfig()
      .then((cfg) => {
        if (cancelled) return;
        setConfigured(cfg.configured);
        if (!cfg.browser_key) {
          setStatus('locked');
          return;
        }
        setApiKey(cfg.browser_key);
      })
      .catch(() => {
        if (cancelled) return;
        setStatus('locked');
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!apiKey) return;
    let cancelled = false;
    window.gm_authFailure = () => {
      if (cancelled) return;
      setStatus('error');
      setErrorMsg('Google Maps rejected this API key — check HTTP referrer and API restrictions in Google Cloud');
    };
    loadGoogleMapsScript(apiKey)
      .then(() => {
        if (!cancelled) setStatus('ready');
      })
      .catch((err) => {
        if (cancelled) return;
        setStatus('error');
        setErrorMsg(err instanceof Error ? err.message : 'Unable to load Google Maps');
      });
    return () => {
      cancelled = true;
    };
  }, [apiKey]);

  useEffect(() => {
    if (status !== 'ready' || !containerRef.current || !window.google?.maps) return;
    const gmaps = window.google.maps;
    if (!mapRef.current) {
      mapRef.current = new gmaps.Map(containerRef.current, {
        center: activePos,
        zoom: gpsFix ? 15 : 13,
        styles: DARK_MAP_STYLES,
        disableDefaultUI: true,
        zoomControl: true,
      });
    }
    const map = mapRef.current;
    overlaysRef.current.forEach((o) => o.setMap(null));
    overlaysRef.current = [];
    const bounds = new gmaps.LatLngBounds();

    for (const seg of segments) {
      const path = seg.geo_waypoints.map(([lat, lng]) => ({ lat, lng }));
      path.forEach((pt) => bounds.extend(pt));
      const color = RISK_STYLES[seg.baseline_evaluation.risk_level].color;
      const poly = new gmaps.Polyline({
        path,
        strokeColor: color,
        strokeOpacity: 1,
        strokeWeight: seg.id === activeSegmentId ? 8 : 5,
        geodesic: true,
        map,
      });
      poly.addListener('click', () => onSelectRef.current?.(seg));
      overlaysRef.current.push(poly);

      if (seg.is_blackspot && path.length > 0) {
        const mid = path[Math.floor(path.length / 2)];
        const circle = new gmaps.Circle({
          center: mid,
          radius: 180,
          strokeColor: color,
          strokeOpacity: 0.7,
          strokeWeight: 1.5,
          fillColor: color,
          fillOpacity: 0.14,
          map,
        });
        overlaysRef.current.push(circle);
      }
    }

    if (!gpsFix) map.fitBounds(bounds, 40);

    if (!markerRef.current) {
      markerRef.current = new gmaps.Marker({
        position: activePos,
        map,
        icon: {
          path: gmaps.SymbolPath.CIRCLE,
          scale: 8,
          fillColor: RISK_STYLES[currentRiskLevel].color,
          fillOpacity: 1,
          strokeColor: '#0b0e14',
          strokeWeight: 3,
        },
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, segments, activeSegmentId]);

  useEffect(() => {
    if (status !== 'ready' || !window.google?.maps || !markerRef.current || !mapRef.current) return;
    markerRef.current.setPosition(activePos);
    markerRef.current.setIcon({
      path: window.google.maps.SymbolPath.CIRCLE,
      scale: 8,
      fillColor: RISK_STYLES[currentRiskLevel].color,
      fillOpacity: 1,
      strokeColor: '#0b0e14',
      strokeWeight: 3,
    });
    if (gpsFix) mapRef.current.panTo(activePos);
  }, [status, activePos, currentRiskLevel, gpsFix]);

  if (status !== 'ready') {
    return (
      <div className="flat-surface flex min-h-[285px] flex-col justify-between gap-6 p-6">
        <div className="max-w-xl space-y-2">
          <div className="flex items-center gap-2 text-base font-semibold text-[#f3f5f8]">
            <ShieldCheck className="h-4 w-4 text-[#1fb47f]" />
            <span>API keys are secured server-side</span>
          </div>
          <p className="text-sm leading-relaxed text-[#9ba4b5]">
            {status === 'loading'
              ? 'Checking server map configuration'
              : configured
                ? 'A Google Maps API key is configured on the server and protected from public exposure. Sign in through the Admin portal to preview it or enable public referrer-restricted access.'
                : 'No Google Maps API key is stored in the browser or frontend bundle. Set GOOGLE_MAPS_API_KEY in Netlify Environment Variables (with HTTP referrer restriction to https://veloguard-ai.netlify.app/*) and manage access in the Admin portal.'}
          </p>
          {errorMsg && <p className="text-sm text-[#e54d58]">{errorMsg}</p>}
        </div>

        <div className="flex flex-wrap items-center gap-5 text-sm">
          <a
            href={appleDirectionsUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 font-medium text-[#f3f5f8] hover:text-[#38bdf8]"
          >
            <span>Open in Apple Maps</span>
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
          <a
            href={directionsUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 font-medium text-[#38bdf8] hover:underline"
          >
            <span>Open in Google Maps</span>
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
          <button
            type="button"
            onClick={onSwitchToSchematic}
            className="text-[#9ba4b5] hover:text-[#f3f5f8] hover:underline"
          >
            Use Live OpenStreetMap map
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="relative overflow-hidden rounded">
      <div ref={containerRef} className="h-[340px] w-full bg-[#0f141e]" />
      <div className="flex flex-wrap items-center justify-between gap-3 bg-[#121722] px-4 py-2.5 text-xs">
        <span className="font-mono text-[#9ba4b5] tabular-nums">
          {gpsFix
            ? `Live GPS ${gpsFix.lat.toFixed(5)}, ${gpsFix.lng.toFixed(5)}`
            : `Route position ${activePos.lat.toFixed(5)}, ${activePos.lng.toFixed(5)}`}
        </span>
        <div className="flex items-center gap-4">
          <a href={appleDirectionsUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[#f3f5f8] hover:text-[#38bdf8]">
            <span>Open in Apple Maps</span>
            <ExternalLink className="h-3 w-3" />
          </a>
          <a href={directionsUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[#38bdf8] hover:underline">
            <span>Open in Google Maps</span>
            <ExternalLink className="h-3 w-3" />
          </a>
        </div>
      </div>
    </div>
  );
};
