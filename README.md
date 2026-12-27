# AEROVISION | Airfoil

**Explore your flight, beyond the window.**

An open-source passenger flight visualization and atmospheric explorer. Enter an operating flight number, callsign, aircraft registration or ICAO24 identifier and explore a real aircraft's geographic position alongside model-based wind, pressure and terrain. Anyone on board can use it, regardless of seat location. No camera, account or GPS permission is required.

> Version 0.1 is an educational engineering prototype, not a flight instrument, validated CFD solver, or turbulence / safety warning system. Demonstration, tracked, forecast and illustrative data are labeled separately.

![AEROVISION aerodynamic explorer in demo mode](docs/preview.png)

## Features

| View | What it does |
| --- | --- |
| Earth navigation | Interactive 3D globe with real Natural Earth land and country boundaries; simulated great-circle route or observed session trail |
| Aerodynamic view | Rotatable parametric 3D airframe with animated illustrative streamlines |
| Pressure view | Qualitative relative surface-pressure colors; separately calculated ambient pressure |
| Atmospheric view | Upper-air pressure-level wind arrows and a numerical vertical profile |
| Terrain | 3D relief mesh built from Copernicus DEM elevation samples around the aircraft |
| Flight profile | Simulated climb/cruise/descent or actual altitude observations collected during the current session |
| Aircraft explorer | Reference geometry for Boeing 737-800, Airbus A320, Boeing 787-9 and a generic twinjet |
| Dynamic flight | Demo timeline scrubbing/playback and opt-in live telemetry refresh every 120 seconds |

The aircraft models are procedural approximations, not CAD copies or exact airfoils. The interface supports desktop and mobile gestures (drag, scroll, pinch).

## Quick start

Requirements: Node.js **22.12+** (or a supported newer LTS) and a WebGL-capable browser.

```bash
git clone https://github.com/Jhoncho517/airfoil.git
cd airfoil
npm ci
npm run dev
```

Open **http://localhost:5173**. The API runs on localhost port 8787.

A demo flight is included and starts without API credentials. The globe and its geographic data are bundled. The default terrain view uses a real, attributed DEM sample from the region near the demo flight. When the flight moves outside that sample, fetch terrain for the new position. Internet access is required for fresh data.

For a production-style local build:

```bash
npm run build
npm start
# Open http://localhost:8787
```

Run unit tests:

```bash
npm test
```

## Using real flight and atmospheric data

Use **Track live aircraft** to immediately select a currently airborne commercial flight in the northeastern United States (no location permission required). The app starts automatic tracking of that aircraft. A direct link with `?live=1` performs the same discovery. Add `?flight=ICAO24` to open a specific currently tracked aircraft.

1. Enter a flight number such as `DL123` or the operating callsign (e.g. `DAL123`), an aircraft registration, or a six-character ICAO24 hexadecimal identifier.
2. Select **Find flight**. OpenSky supplies available position, altitude, speed, track and vertical rate. Aircraft metadata is queried separately when available. A successful lookup also requests the upper-air forecast.
3. Switch to Earth, Atmospheric or Terrain views. Select **Fetch weather** or **Fetch terrain here** to update current-position data.
4. Start **Dynamic flight** to refresh the tracked state every 120 seconds, or use **Refresh live**. Refresh is subject to provider rate limits and coverage.
5. If no match exists, verify the operating callsign/ICAO24 identifier. Marketing codeshares, airline callsign variations, ground aircraft and flights outside the receiver network may not resolve. The software will not substitute fake live values.

### Configuration (optional)

Copy the environment template to `.env` and supply credentials only when necessary. Never commit credentials.

```bash
cp .env.example .env
```

- `OPENSKY_CLIENT_ID` and `OPENSKY_CLIENT_SECRET`: optional OpenSky OAuth client credentials for authenticated access. They remain server-side.
- `OPENSKY_BBOX`: optional geographic bounds as south,west,north,east, e.g. `35,-125,50,-65`. This reduces OpenSky credit usage for callsign searches, but excludes aircraft outside the box.
- `OPEN_METEO_API_KEY`: optional licensed customer endpoint key.
- `PORT`: local API server port; defaults to 8787.

OpenSky lookup is for current observed states, not a schedule or future-flight search. There is no guaranteed global coverage, flight route prediction, or always-on feed. No paid plans are required by the code; provider access terms still apply.

## Data provenance

| Source | Use | Attribution / notes |
| --- | --- | --- |
| [OpenSky Network REST API](https://openskynetwork.github.io/opensky-api/rest.html) | Tracked aircraft state vectors | Position timestamp shown, stale after 120 seconds. Observe usage limits and obtain permission for commercial use. |
| [adsbdb](https://www.adsbdb.com/) | Optional aircraft registration, ICAO type and airframe identification | Lookup only; not a redistributable aircraft database. Metadata may be unavailable or incorrect. |
| [Open-Meteo pressure-level forecast](https://open-meteo.com/en/docs) | Hourly temperature, wind, geopotential height | Forecast, not onboard measurements. Free API intended for noncommercial use subject to terms. |
| [Copernicus DEM GLO-90 via Open-Meteo](https://open-meteo.com/en/docs/elevation-api) | Real surface elevations | 90 m source DEM sampled on a coarse 9 × 9 grid; see [Copernicus DEM DOI](https://doi.org/10.5270/ESA-c5d3d65). |
| [Natural Earth](https://www.naturalearthdata.com/) / [World Atlas](https://github.com/topojson/world-atlas) | Geographic country and land geometry | Bundled 1:110m Natural Earth v4.1.0 geometry. |

The included sample contains modified Copernicus DEM GLO-90 data (2021 release), retrieved via Open-Meteo. Data is not collected from passengers; the application makes requests only when a user searches or elects to refresh. No credentials or API response histories are checked into Git.

See [Data & physics](docs/data-and-physics.md) for equations and limitations and [Development roadmap](docs/roadmap.md) for the scientific milestones.

## Project structure

```
airfoil/
├── src/
│   ├── main.js          # Dashboard state, interactions and API requests
│   ├── scene.js         # Three.js globe, terrain, aircraft and streamlines
│   ├── physics.js       # Atmospheric and vector calculations
│   ├── demo.js          # Reference airframes and flight replay
│   ├── data/            # Attributed demo elevation sample
│   └── style.css
├── server/
│   ├── index.js         # Local HTTP API and static file server
│   ├── providers.js     # OpenSky, adsbdb and Open-Meteo adapters
│   └── dev.js
├── tests/               # Numerical and data mapping tests
└── docs/                # Architecture, data and roadmap
```

## Contributing

Issues, reproducible bug reports, scientific corrections, documentation and pull requests are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md). The priority is to improve scientific validity and data transparency, not to present unvalidated results as real.

## License

The project source is released under the [MIT License](LICENSE). Third-party datasets and API services retain their own attribution, access and licensing requirements. No right to redistribute proprietary aircraft geometry or provider datasets is granted by the source license.
