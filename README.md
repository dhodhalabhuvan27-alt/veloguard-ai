# VeloGuard AI

**Live Public Demo:** [https://veloguard-ai.netlify.app](https://veloguard-ai.netlify.app)  
**License:** [MIT](./LICENSE)  
**Challenge Theme:** Safer Speeds on Rural Roads and Highways

Real-time dynamic safe-speed guidance, live **From → To** route hazard mapping, proactive audio/visual alerts, corridor blackspot analytics, and a secured owner-only Admin Portal — hosted publicly on Netlify with zero paid API keys required.

---

## Live Application

Open **[https://veloguard-ai.netlify.app](https://veloguard-ai.netlify.app)** directly in any desktop or mobile browser (no sign-in required for public viewing):

- **Driver HUD:** Live speedometer (drag the dial or click **Use GPS**), stopping runway visualizer, instant driver command (**Clear to go fast**, **Reduce speed**, **Prepare to stop**, **Stop now or crawl**), inline road condition toggles, and voice/chime/popup alerts.
- **From → To Route Planner:** Click **Use GPS** or type any starting point and destination to fetch the real driving route via OpenStreetMap **Nominatim + OSRM**, automatically split into **Go fast**, **Reduce speed**, and **Prepare to stop** zones with direct **Apple Maps** and **Google Maps** directions links.
- **Stress-Tester & Judge Demo:** One-click 75-second automated drive across 3 stages, 3 preset scenarios, manual condition sliders, and a side-by-side static sign vs. VeloGuard impact comparison.
- **Analytics:** KPIs, segment risk & observed-vs-safe speed charts (Recharts), clickable linear corridor heatmap, filterable event log, and CSV export.
- **Admin Portal:** Owner-only login portal gating zone edits, risk multipliers, API key status, and analytics reset via server-side auth.

---

## Problem Statement

Static metal speed-limit signs on rural roads and highways assume ideal conditions: dry asphalt, bright daylight, straight sightlines, and predictable cross-traffic. When conditions deteriorate — unlit night stretches, heavy rain, dense fog, blind curves, or unguarded village crossings — the posted limit becomes dangerously misleading. Drivers react too late, stopping distances more than double on wet pavement, and highway authorities lack granular near-miss visibility to prioritize interventions.

## Solution

**VeloGuard AI** replaces static speed guidance with a transparent, physics-grounded **Dynamic Safe Speed Engine**:

1. **Deterministic Safe-Speed & Stopping-Distance Engine:** Computes dynamic safe speed, dry/wet/damp stopping distance, Newtonian overshoot/impact speed, and a `0–100` risk score (`SAFE`, `CAUTION`, `HIGH`, `CRITICAL`) with zero black-box ML claims.
2. **Real Maps with Zero Required Keys:** Renders dark-styled **OpenStreetMap** streets via Leaflet out of the box (with **Apple Maps** and **Google Maps** turn-by-turn deep links for the full route and every individual zone), plus an offline SVG schematic mode and optional server-managed Google Maps JS SDK mode.
3. **Real-Time Speed & Proactive Alerts:** Reads live device speed via `navigator.geolocation.watchPosition` (with Haversine fallback) and triggers browser-native **Web Speech API** prompts, Web Audio chimes, optional desktop notifications, and a live alerts stream.
4. **Secured Admin Controls:** Keeps all edit routes and secrets strictly server-side behind HMAC-SHA256 signed `HttpOnly; Secure; SameSite=Lax` cookies, CSRF origin checks, brute-force rate limiting, and **Netlify Blobs** persistence.

---

## Screenshots

### Driver HUD & Real-Time Live Map (`Clear to go fast`)
![Driver HUD Safe](./screenshots/01-driver-hud-safe.png)

### Active Critical Warning & Stopping Runway (`Stop now or crawl`)
![Critical Warning](./screenshots/02-critical-warning.png)

### Live From → To Route Planner (`Kolar` to `Bengaluru`)
![Custom Route Live Map](./screenshots/05-custom-route-live-map.png)

### Scenario Stress-Tester & Static-Sign Consequence Comparison
![Stress-Tester Demo](./screenshots/03-stress-tester-demo.png)

### Highway Authority Analytics & Clickable Corridor Heatmap
![Authority Analytics](./screenshots/04-authority-analytics.png)

### Owner-Only Admin Login Portal
![Admin Login Portal](./screenshots/06-admin-login.png)

---

## Architecture Diagram

```mermaid
flowchart LR
    subgraph Frontend ["React + Vite + Tailwind + Leaflet UI"]
        HUD["Driver HUD\nLive Map, GPS Speedometer\n& Zone Action Guide"]
        PLAN["From -> To\nRoute Planner"]
        DEMO["Stress-Tester &\n75s Judge Demo"]
        AUTH["Authority Analytics\n& Heatmap (Recharts)"]
        ADMIN["Owner Login &\nAdmin Portal"]
        VOICE["Web Speech API +\nAudio Chime + Alerts"]
    end

    subgraph Serverless ["Netlify Functions (/api/*) or FastAPI (:8000)"]
        API["REST + SSE API"]
        RISK["Risk & Braking\nPhysics Engine"]
        ROUTE["Nominatim + OSRM\nRoute Analyzer"]
        SEC["HMAC Cookie Auth +\nCSRF + Rate Limiter"]
        BLOBS["Netlify Blobs\n(Persisted Admin Config)"]
    end

    HUD <--> API
    PLAN <--> API
    DEMO <--> API
    AUTH <--> API
    ADMIN <--> SEC
    SEC --> BLOBS
    HUD --> VOICE
    API --> RISK
    API --> ROUTE
```

---

## Deterministic Risk & Stopping-Distance Formula

### Dynamic Safe Speed
$$\text{SafeSpeed}_{\text{raw}} = \text{PostedLimit} \times m_{\text{curve}} \times m_{\text{weather}} \times m_{\text{lighting}} \times m_{\text{zone}}$$

| Factor | Levels | Multipliers |
|---|---|---|
| **Curve Severity** | `straight` / `moderate` / `blind` | `1.00` / `0.84` / `0.68` |
| **Weather & Surface** | `clear` / `rain` / `fog` | `1.00` / `0.84` / `0.72` |
| **Lighting** | `day` / `dusk` / `unlit_night` | `1.00` / `0.90` / `0.82` |
| **Zone Type** | `open_highway` / `village_crossing` / `blackspot` / `school_zone` | `1.00` / `0.72` / `0.66` / `0.60` |

Safety-first rounding applies `floor` to the nearest `5 km/h` (clamped between `20 km/h` and `posted_limit_kmh`).

### Total Stopping Distance (Reaction + Braking)
$$d_{\text{total}} = v \cdot t_r + \frac{v^2}{2 g \mu}, \quad v = \frac{\text{speed\_kmh}}{3.6}, \quad g = 9.81\ \text{m/s}^2$$

- Friction coefficient $\mu$: **`0.75`** (clear/dry), **`0.45`** (rain/wet), **`0.55`** (fog/damp).
- Reaction time $t_r$: **`1.00 s`** (day), **`1.20 s`** (dusk), **`1.40 s`** (unlit night), plus **`+0.05 s`** in rain and **`+0.15 s`** in fog.

### Corridor Risk Score (`0–100`)
- **Condition Severity (0–38 pts):** Scales with `(1 - combined_multiplier)`.
- **Speed Excess (0–52 pts):** Increases progressively as `current_speed - recommended_safe_speed` rises above zero.
- **Hazard Proximity Bonus (0–10 pts):** Activates within `450 m` of an upcoming hazard when speeding.
- Bands: **`SAFE`** (`0–24`), **`CAUTION`** (`25–49`), **`HIGH`** (`50–74`), **`CRITICAL`** (`75–100`).

---

## API Endpoints

| Method | Endpoint | Access | Purpose |
|---|---|---|---|
| `GET` | `/api/health` | Public | Liveness & version check |
| `POST` | `/api/evaluate` | Public | Compute safe speed, risk score, stopping distance & voice prompt |
| `GET` | `/api/scenarios` | Public | Corridor geometry, 3 presets & 75s demo keyframes |
| `GET` | `/api/telemetry/stream` | Public | Server-Sent Events stream for live demo/preset telemetry |
| `GET` | `/api/analytics` | Public | KPI totals, segment risk chart data & event log |
| `POST` | `/api/analytics/record` | Public | Record a demo or manual intervention event |
| `GET` | `/api/route/geocode` | Public | Nominatim place search |
| `GET` | `/api/route/reverse` | Public | Reverse-geocode browser GPS coordinates |
| `GET` | `/api/route/plan` | Public | OSRM driving route partitioned into Go/Reduce/Stop zones |
| `GET` | `/api/maps/config` | Public | Returns Google Maps browser key only when permitted by Admin |
| `GET` | `/api/auth/me` | Public | Check current admin session status |
| `POST` | `/api/auth/login` | Public | Authenticate admin and issue signed `HttpOnly` cookie |
| `POST` | `/api/auth/logout` | Public | Clear admin session cookie |
| `GET` | `/api/admin/state` | Admin (`401`) | Editable segments, multipliers, audit log & masked key status |
| `PUT` | `/api/admin/segments/:id` | Admin (`401`) | Update corridor zone rules (persisted in Netlify Blobs) |
| `PUT` | `/api/admin/multipliers` | Admin (`401`) | Update safe-speed multipliers & map policy |
| `POST` | `/api/admin/reset-config` | Admin (`401`) | Restore factory corridor zones and multipliers |
| `POST` | `/api/analytics/reset` | Admin (`401`) | Reset analytics log back to baseline |

---

## Local Development

### Prerequisites
- Python 3.11+ (`uv` optional)
- Node.js 18+ and `npm`

### Single-Command Startup
```bash
chmod +x start.sh
./start.sh
```

- **UI:** http://127.0.0.1:5173
- **FastAPI Docs:** http://127.0.0.1:8000/docs

### Run Backend Tests
```bash
.venv/bin/pytest -v backend/tests/test_risk_engine.py
```

### Build Frontend
```bash
cd frontend && npm ci && npm run build
```

---

## Securing API Keys & Admin Portal on Netlify

The public deployment at **[https://veloguard-ai.netlify.app](https://veloguard-ai.netlify.app)** is configured via `netlify.toml` and `netlify/functions/api.mts`.

Never place secrets in `VITE_*` variables (Vite embeds those publicly in the browser bundle). Set these server-side **Environment Variables** in **Netlify Dashboard → Project configuration → Environment variables** (scope: **Functions**), then redeploy:

- `ADMIN_EMAIL` — `<your-owner-email>`
- `ADMIN_SESSION_SECRET` — random 64-character hex string (`openssl rand -hex 32`)
- `ADMIN_PASSWORD_HASH` *(recommended)* — `scrypt:<salt_hex>:<hash_hex>` or `ADMIN_PASSWORD`:
  ```bash
  node -e "const c=require('crypto'),pw='YOUR_STRONG_PASSWORD',s=c.randomBytes(16);console.log('scrypt:'+s.toString('hex')+':'+c.scryptSync(pw,s,64).toString('hex'))"
  ```
- `GOOGLE_MAPS_API_KEY` *(optional)* — store only server-side and restrict in Google Cloud Console to HTTP referrer `https://veloguard-ai.netlify.app/*` and `Maps JavaScript API`.

---

## Packaging a Clean Archive

```bash
chmod +x package_submission.sh
./package_submission.sh
```

Outputs `veloguard-ai-submission.zip` excluding `node_modules`, `.venv`, `__pycache__`, `.git`, `dist`, `.netlify`, and prior zips.

---

## License

This project is released under the [MIT License](./LICENSE).
