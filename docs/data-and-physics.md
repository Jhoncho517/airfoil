# Data and physics

## Architecture

Browser (Vite + Three.js) → same-origin local Node HTTP API → OpenSky, adsb.lol, [adsb.fi](https://adsb.fi/), adsbdb and Open-Meteo. API credentials stay on the server. The server uses short in-memory provider response caches, input validation, request timeouts and a basic local rate limiter. It is bound to loopback intentionally. A public multi-user deployment needs additional infrastructure, distributed quotas, secure credential storage, monitoring and provider agreements.

### API routes

- `GET /api/health`: local health status.
- `GET /api/live-sample`: one recent airborne observation.
- `GET /api/traffic?region=World` samples up to 950 geographically distributed airline-style callsigns above 2,400 m and faster than 90 m/s. Worldwide discovery tries OpenSky first. If unavailable, discovery switches to a labeled Northeast US sample via adsb.fi or adsb.lol. Regional discovery starts with these feeds and falls back to a bounded OpenSky query. The server caches regional queries for 45 seconds and honors Retry-After responses per provider instance. Search is independent of these display filters.
- `GET /api/aircraft?id=abcdef` queries optional type and registration information.
- `GET /api/flight?q=DAL123`: latest matching state from adsb.lol with adsb.fi and OpenSky fallbacks. Use `kind=hex` for unambiguous aircraft lookup. The tracker follows that aircraft ID after selection. Duplicate IDs for one callsign require clarification. Both position and altitude are required.
- `GET /api/weather?lat=41.1&lon=-105.55&alt=10668`: forecast pressure levels, nearest UTC forecast hour, and altitude-interpolated atmospheric sample.
- `GET /api/terrain?lat=41.1&lon=-105.55`: 81 DEM samples, centered at rounded coordinates.

All fields use SI internally except pressure in hPa and directions in degrees true. The frontend converts to ft, km/h and ft/min. Weather time is a forecast valid time, not a measurement. Weather forecasts use model-grid coordinates and approximate geopotential heights. Geometric and barometric aircraft altitudes differ: pressure-level interpolation using a reported altitude is an approximation, especially when only barometric altitude is available.

## Relative air velocity

Subtract horizontal meteorological wind from ground velocity. For velocity magnitude V and true track θ:

    V_ground = (V sin θ, V cos θ)  [east, north]

For wind magnitude W and meteorological direction φ (from):

    V_wind = (-W sin φ, -W cos φ)
    V_air = V_ground - V_wind

This estimates horizontal true airspeed, not indicated airspeed. It assumes the reported track is usable and ignores vertical wind; heading and angle of attack are not available. Forecast wind vectors are interpolated between levels to avoid wraparound artifacts.

## Atmosphere and aerodynamic estimates

Pressure-level forecasts supply temperature, wind, pressure and geopotential height. We interpolate temperature and the east/north wind components linearly in height, and pressure logarithmically. We do not extrapolate beyond valid levels. In that case the ISA standard atmosphere is used for temperature and pressure, while wind-dependent estimates remain unavailable.

    density = pressure / (R * T)
    Mach = true_airspeed / sqrt(gamma * R * T)
    dynamic_pressure = 0.5 * density * true_airspeed^2

Use pressure in Pa, absolute temperature in K, R = 287.05 J/(kg·K), gamma = 1.4. These quantities are educational estimates. The baseline ISA model uses the tropospheric lapse rate to 11 km and a constant-temperature layer above it, within its indicated bounds.

## Two-dimensional airfoil lab

The solver in `src/solver.js` maps a circle of radius R = 1 + ε centered at −ε through w = z + 1/z. Its trailing edge lies at w = 2. The leading edge lies at −1 − 2ε − 1/(1 + 2ε). The chord c is their separation. The circulation satisfies the Kutta condition.

    Cp = 1 − (local speed / free-stream speed)²
    Cl = 8π R sin(α) / c
    q  = ρ V² / 2

We invert the map to evaluate the exterior velocity field and sample 181 points per surface. The plot uses the conventional inverted Cp axis. The CSV preserves unclipped values. The flow animation uses rescaled time. At constant shape and incidence, changing speed changes q while the nondimensional coefficients remain constant. The airspeed estimate uses horizontal velocity and forecast wind. A manual speed is available independently. Results assume steady, inviscid, incompressible flow and become unreliable at high Mach or near stall.

## Three-dimensional aircraft, streamlines and pressure

The reference models are procedurally generated with a lofted fuselage, approximate swept wing and tail surfaces, and illustrative twin turbofans. A symmetric NACA 0012-style thickness function defines the wing cross-sections; actual sweep, camber, twist, structural details and proprietary supercritical wing profiles are not reconstructed. Dimensions are approximate reference figures.

The displayed airflow curves use a heuristic deflection around the body and wing, with simplified tip/wake motion. The particle velocity is visual, not a spatially accurate unit of time. No Navier–Stokes equations, turbulence closure, conservation-law solver or compressibility/shock model are used. Pressure colors are qualitative and do not represent measured pressure or a pressure-coefficient solution. An actual CFD workflow is a later milestone.

## Geography and terrain

The flat map uses Natural Earth 1:50m outlines. Natural Earth 1:110m boundaries are projected onto a sphere using D3 and TopoJSON; these are global geographic outlines for orientation, not surveyed high-resolution maps. Route demo follows great-circle interpolation between real airports; live view displays only observations obtained during that session.

Terrain is a 9 × 9 array from the Copernicus DEM GLO-90 (2021) via Open-Meteo, with a 100 km nominal square footprint and ~12.5 km nominal grid spacing. The DEM source resolution is 90 m, but the rendered sampling resolution is much coarser. Relief and the aircraft marker height are exaggerated for visual clarity. The terrain is not an obstacle or clearance database; its vertical datum is not guaranteed to match aircraft altitude datum. There is no terrain avoidance, turbulence forecast or navigation certification.

Contains modified Copernicus DEM GLO-90 data, 2021 release. Source: Copernicus Programme, [DOI 10.5270/ESA-c5d3d65](https://doi.org/10.5270/ESA-c5d3d65), accessed through [Open-Meteo Elevation API](https://open-meteo.com/en/docs/elevation-api).

## Offline behavior

While the local server and installed dependencies remain available, the demo and globe do not require an Internet connection. Fresh real flight, forecasts and elevation samples require connectivity. If a request fails, the interface preserves the prior view and reports the failure rather than substituting unlabeled fictional live data. This version does not include a PWA/service worker, scheduled-flight download, onboard avionics integration, or persisted tracks.
