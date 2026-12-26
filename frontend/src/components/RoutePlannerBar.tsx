import React, { useRef, useState } from 'react';
import { ExternalLink, LocateFixed, Navigation } from 'lucide-react';
import {
  geocodePlace,
  planCustomRoute,
  reverseGeocode,
  type PlaceCandidate,
  type PlannedRouteResponse,
} from '../lib/api';
import type { LightingCondition, WeatherCondition } from '../types/veloguard';

interface RoutePlannerBarProps {
  weather: WeatherCondition;
  lighting: LightingCondition;
  isCustomRoute: boolean;
  activeRouteSummary: {
    name: string;
    distanceKm: number;
    durationMin?: number;
    goFast: number;
    reduce: number;
    stop: number;
    origin: { lat: number; lng: number };
    destination: { lat: number; lng: number };
  } | null;
  onRoutePlanned: (route: PlannedRouteResponse) => void;
  onResetToDemoCorridor: () => void;
}

export const RoutePlannerBar: React.FC<RoutePlannerBarProps> = ({
  weather,
  lighting,
  isCustomRoute,
  activeRouteSummary,
  onRoutePlanned,
  onResetToDemoCorridor,
}) => {
  const [fromQuery, setFromQuery] = useState('');
  const [toQuery, setToQuery] = useState('');
  const [fromPlace, setFromPlace] = useState<PlaceCandidate | null>(null);
  const [toPlace, setToPlace] = useState<PlaceCandidate | null>(null);
  const [fromMatches, setFromMatches] = useState<PlaceCandidate[]>([]);
  const [toMatches, setToMatches] = useState<PlaceCandidate[]>([]);
  const [locating, setLocating] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const blurTimerRef = useRef<number | null>(null);

  const clearBlurTimer = () => {
    if (blurTimerRef.current !== null) {
      window.clearTimeout(blurTimerRef.current);
      blurTimerRef.current = null;
    }
  };

  const handleUseMyLocation = () => {
    if (!('geolocation' in navigator)) {
      setError('Location services are unavailable in this browser — type a starting place instead');
      return;
    }
    setLocating(true);
    setError(null);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const place = await reverseGeocode(pos.coords.latitude, pos.coords.longitude);
          setFromPlace(place);
          setFromQuery(place.short_name);
          setFromMatches([]);
        } catch {
          const fallback: PlaceCandidate = {
            label: 'Current location',
            short_name: 'My location',
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
          };
          setFromPlace(fallback);
          setFromQuery('My location');
        } finally {
          setLocating(false);
        }
      },
      () => {
        setLocating(false);
        setError('Could not read browser location — allow permission or type your starting place');
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const resolvePlace = async (
    query: string,
    selected: PlaceCandidate | null,
    setMatches: (items: PlaceCandidate[]) => void
  ): Promise<PlaceCandidate | null> => {
    if (selected && selected.short_name.toLowerCase() === query.trim().toLowerCase()) {
      return selected;
    }
    const clean = query.trim();
    if (clean.length < 2) return null;
    const results = await geocodePlace(clean);
    if (results.length === 0) return null;
    setMatches([]);
    return results[0];
  };

  const handlePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    clearBlurTimer();
    setFromMatches([]);
    setToMatches([]);
    setError(null);
    setLoading(true);
    try {
      const origin = await resolvePlace(fromQuery, fromPlace, setFromMatches);
      if (!origin) {
        setError('Enter a valid starting place or click Use my location');
        setLoading(false);
        return;
      }
      const dest = await resolvePlace(toQuery, toPlace, setToMatches);
      if (!dest) {
        setError('Enter a destination place to route to');
        setLoading(false);
        return;
      }
      setFromPlace(origin);
      setToPlace(dest);
      setFromQuery(origin.short_name);
      setToQuery(dest.short_name);

      const planned = await planCustomRoute({
        from: origin,
        to: dest,
        weather,
        lighting,
      });
      setFromMatches([]);
      setToMatches([]);
      onRoutePlanned(planned);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to calculate driving route right now'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleSearchSuggestions = async (
    value: string,
    kind: 'from' | 'to'
  ) => {
    if (kind === 'from') {
      setFromQuery(value);
      setFromPlace(null);
      if (value.trim().length < 3) {
        setFromMatches([]);
        return;
      }
    } else {
      setToQuery(value);
      setToPlace(null);
      if (value.trim().length < 3) {
        setToMatches([]);
        return;
      }
    }
  };

  const handleBlurLookup = async (kind: 'from' | 'to') => {
    const q = kind === 'from' ? fromQuery : toQuery;
    const chosen = kind === 'from' ? fromPlace : toPlace;
    if (chosen || q.trim().length < 3) return;
    try {
      const results = await geocodePlace(q.trim());
      if (kind === 'from') setFromMatches(results.slice(0, 4));
      else setToMatches(results.slice(0, 4));
    } catch {
      // ignore autocomplete network error
    }
  };

  const appleFullUrl = activeRouteSummary
    ? `https://maps.apple.com/?saddr=${activeRouteSummary.origin.lat},${activeRouteSummary.origin.lng}&daddr=${activeRouteSummary.destination.lat},${activeRouteSummary.destination.lng}&dirflg=d`
    : '';
  const googleFullUrl = activeRouteSummary
    ? `https://www.google.com/maps/dir/?api=1&origin=${activeRouteSummary.origin.lat},${activeRouteSummary.origin.lng}&destination=${activeRouteSummary.destination.lat},${activeRouteSummary.destination.lng}&travelmode=driving`
    : '';

  return (
    <section className="flat-surface space-y-4 p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-[#f3f5f8]">Plan your route</h2>
          <p className="mt-0.5 text-sm text-[#9ba4b5]">
            Start from your location and enter where to go to map real speed, slowdown, and stop zones
          </p>
        </div>

        {isCustomRoute && (
          <button
            type="button"
            onClick={onResetToDemoCorridor}
            className="text-xs font-medium text-[#9ba4b5] hover:text-[#f3f5f8] hover:underline"
          >
            Back to NH-44 demo corridor
          </button>
        )}
      </div>

      <form onSubmit={(e) => void handlePlan(e)} className="grid gap-3 md:grid-cols-12">
        {/* From location */}
        <div className="relative md:col-span-5">
          <div className="flex items-center gap-2 rounded bg-[#1a2130] px-3 py-2">
            <input
              type="text"
              value={fromQuery}
              onChange={(e) => void handleSearchSuggestions(e.target.value, 'from')}
              onFocus={clearBlurTimer}
              onBlur={() => {
                clearBlurTimer();
                blurTimerRef.current = window.setTimeout(() => void handleBlurLookup('from'), 180);
              }}
              placeholder="From: your location or city"
              aria-label="Starting location"
              className="w-full bg-transparent text-sm text-[#f3f5f8] placeholder-[#6c7689] outline-none"
            />
            <button
              type="button"
              onClick={handleUseMyLocation}
              disabled={locating}
              className="flex shrink-0 items-center gap-1 text-xs font-medium text-[#38bdf8] hover:underline disabled:opacity-60"
              title="Use device GPS as starting point"
            >
              <LocateFixed className="h-3.5 w-3.5" />
              <span>{locating ? 'Locating' : 'Use GPS'}</span>
            </button>
          </div>
          {fromMatches.length > 0 && (
            <div className="absolute inset-x-0 top-full z-[1200] mt-1 bg-[#121722] shadow-lg">
              {fromMatches.map((m) => (
                <button
                  key={`${m.lat}-${m.lng}-${m.short_name}`}
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    setFromPlace(m);
                    setFromQuery(m.short_name);
                    setFromMatches([]);
                  }}
                  className="block w-full px-3 py-2 text-left text-xs text-[#c6cedc] hover:bg-[#1a2130] hover:text-[#f3f5f8]"
                >
                  {m.label}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* To destination */}
        <div className="relative md:col-span-5">
          <div className="rounded bg-[#1a2130] px-3 py-2">
            <input
              type="text"
              value={toQuery}
              onChange={(e) => void handleSearchSuggestions(e.target.value, 'to')}
              onFocus={clearBlurTimer}
              onBlur={() => {
                clearBlurTimer();
                blurTimerRef.current = window.setTimeout(() => void handleBlurLookup('to'), 180);
              }}
              placeholder="To: where do you want to go"
              aria-label="Destination location"
              className="w-full bg-transparent text-sm text-[#f3f5f8] placeholder-[#6c7689] outline-none"
            />
          </div>
          {toMatches.length > 0 && (
            <div className="absolute inset-x-0 top-full z-[1200] mt-1 bg-[#121722] shadow-lg">
              {toMatches.map((m) => (
                <button
                  key={`${m.lat}-${m.lng}-${m.short_name}`}
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    setToPlace(m);
                    setToQuery(m.short_name);
                    setToMatches([]);
                  }}
                  className="block w-full px-3 py-2 text-left text-xs text-[#c6cedc] hover:bg-[#1a2130] hover:text-[#f3f5f8]"
                >
                  {m.label}
                </button>
              ))}
            </div>
          )}
        </div>

        <button
          type="submit"
          disabled={loading}
          className="flex items-center justify-center gap-2 rounded bg-[#38bdf8] px-4 py-2 text-sm font-semibold text-[#0b0e14] transition-colors hover:bg-[#5ecbff] disabled:opacity-60 md:col-span-2"
        >
          <Navigation className="h-3.5 w-3.5" />
          <span>{loading ? 'Mapping' : 'Show route'}</span>
        </button>
      </form>

      {error && <p className="text-sm text-[#e54d58]">{error}</p>}

      {activeRouteSummary && (
        <div className="flex flex-wrap items-baseline justify-between gap-4 text-sm tabular-nums">
          <div className="flex flex-wrap items-baseline gap-4">
            <span className="font-medium text-[#f3f5f8]">{activeRouteSummary.name}</span>
            <span className="font-mono text-xs text-[#9ba4b5]">
              {activeRouteSummary.distanceKm.toFixed(1)} km
              {activeRouteSummary.durationMin ? ` · ${activeRouteSummary.durationMin} min` : ''}
            </span>
            <span className="text-xs text-[#1fb47f]">{activeRouteSummary.goFast} go fast</span>
            <span className="text-xs text-[#ea7832]">{activeRouteSummary.reduce} reduce speed</span>
            <span className="text-xs text-[#e54d58]">{activeRouteSummary.stop} stop zones</span>
          </div>

          <div className="flex items-center gap-4 text-xs">
            <a
              href={appleFullUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-medium text-[#f3f5f8] hover:text-[#38bdf8]"
            >
              <span>Apple Maps</span>
              <ExternalLink className="h-3 w-3" />
            </a>
            <a
              href={googleFullUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-medium text-[#38bdf8] hover:underline"
            >
              <span>Google Maps</span>
              <ExternalLink className="h-3 w-3" />
            </a>
          </div>
        </div>
      )}
    </section>
  );
};
