import { useCallback, useEffect, useRef, useState } from 'react';
import type { CorridorSegment } from '../types/veloguard';

export interface LiveGpsFix {
  lat: number;
  lng: number;
  speedKmh: number;
  headingDeg: number | null;
  accuracyM: number | null;
  speedSource: 'sensor' | 'haversine' | 'none';
  timestamp: number;
}

export interface LiveGpsState {
  supported: boolean;
  active: boolean;
  fix: LiveGpsFix | null;
  error: string | null;
  statusText: string;
  start: () => void;
  stop: () => void;
  toggle: () => void;
}

export function haversineMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function findNearestHazard(
  lat: number,
  lng: number,
  segments: CorridorSegment[]
): { segment: CorridorSegment; distanceM: number } | null {
  let best: { segment: CorridorSegment; distanceM: number } | null = null;
  for (const seg of segments) {
    if (!seg.geo_waypoints || seg.geo_waypoints.length === 0) continue;
    for (const [ptLat, ptLng] of seg.geo_waypoints) {
      const dist = haversineMeters(lat, lng, ptLat, ptLng);
      if (!best || dist < best.distanceM) {
        best = { segment: seg, distanceM: dist };
      }
    }
  }
  return best;
}

interface UseLiveGpsOptions {
  onFix: (fix: LiveGpsFix) => void;
}

export function useLiveGps({ onFix }: UseLiveGpsOptions): LiveGpsState {
  const supported = typeof window !== 'undefined' && 'geolocation' in navigator;
  const [active, setActive] = useState(false);
  const [fix, setFix] = useState<LiveGpsFix | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [statusText, setStatusText] = useState('GPS idle');

  const watchIdRef = useRef<number | null>(null);
  const prevFixRef = useRef<{ lat: number; lng: number; ts: number } | null>(null);
  const onFixRef = useRef(onFix);
  onFixRef.current = onFix;

  const stop = useCallback(() => {
    if (watchIdRef.current !== null && supported) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    prevFixRef.current = null;
    setActive(false);
    setStatusText('GPS idle');
  }, [supported]);

  useEffect(() => {
    return () => stop();
  }, [stop]);

  const start = useCallback(() => {
    if (!supported) {
      setError('Geolocation is not supported in this browser');
      return;
    }
    stop();
    setError(null);
    setActive(true);
    setStatusText('Waiting for GPS fix');

    watchIdRef.current = navigator.geolocation.watchPosition(
      (position) => {
        const { latitude, longitude, speed, heading, accuracy } = position.coords;
        const ts = position.timestamp || Date.now();

        let speedKmh = 0;
        let speedSource: 'sensor' | 'haversine' | 'none' = 'none';

        if (typeof speed === 'number' && Number.isFinite(speed) && speed >= 0) {
          speedKmh = Math.min(180, speed * 3.6);
          speedSource = 'sensor';
        } else if (prevFixRef.current) {
          const dtSec = (ts - prevFixRef.current.ts) / 1000;
          if (dtSec >= 0.6) {
            const distM = haversineMeters(
              prevFixRef.current.lat,
              prevFixRef.current.lng,
              latitude,
              longitude
            );
            // Ignore stationary GPS drift under 1.5m
            if (distM >= 1.5) {
              const computed = (distM / dtSec) * 3.6;
              if (computed <= 180) {
                speedKmh = computed;
                speedSource = 'haversine';
              }
            } else {
              speedKmh = 0;
              speedSource = 'haversine';
            }
          }
        }

        prevFixRef.current = { lat: latitude, lng: longitude, ts };

        const nextFix: LiveGpsFix = {
          lat: latitude,
          lng: longitude,
          speedKmh: Math.round(speedKmh * 10) / 10,
          headingDeg: typeof heading === 'number' && Number.isFinite(heading) ? heading : null,
          accuracyM: typeof accuracy === 'number' && Number.isFinite(accuracy) ? Math.round(accuracy) : null,
          speedSource,
          timestamp: ts,
        };

        setFix(nextFix);
        setError(null);
        setStatusText(
          speedSource === 'none'
            ? 'GPS locked, waiting for movement'
            : `GPS live (${speedSource === 'sensor' ? 'direct speed' : 'computed speed'})`
        );
        onFixRef.current(nextFix);
      },
      (geoErr) => {
        if (geoErr.code === geoErr.PERMISSION_DENIED) {
          setError('Location permission denied — allow access in browser settings or drag the speed dial');
        } else if (geoErr.code === geoErr.POSITION_UNAVAILABLE) {
          setError('GPS position unavailable on this device right now');
        } else {
          setError('GPS signal timed out — move outdoors or simulate speed with the dial');
        }
        stop();
      },
      {
        enableHighAccuracy: true,
        maximumAge: 1000,
        timeout: 12000,
      }
    );
  }, [supported, stop]);

  const toggle = useCallback(() => {
    if (active) stop();
    else start();
  }, [active, start, stop]);

  return {
    supported,
    active,
    fix,
    error,
    statusText,
    start,
    stop,
    toggle,
  };
}
