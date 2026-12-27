# Roadmap

## v0.1: Open-source proof of concept

- [x] Browser-based 3D globe and procedural aircraft models
- [x] Current OpenSky lookup with flight-number/callsign/registration/ICAO24 support
- [x] Upper-air weather and actual DEM terrain adapters
- [x] Pressure, airflow, atmosphere, terrain, altitude profile and aircraft explorer
- [x] Simulated flight replay, opt-in live refresh and explicit data provenance
- [x] Numerical tests and reproducible build

## v0.2: More useful geographic and atmospheric context

- Add licensed schedule/route and airport metadata provider with codeshare resolution.
- Include timestamped flight tracks, route progression, cities and optional satellite imagery.
- Add terrain tile streaming and geographic features at multiple levels of detail.
- Strengthen provider time interpolation, vertical datum handling and error propagation.
- Implement offline snapshots, installable PWA and connectivity-aware refresh.

## v0.3: Research-grade aerodynamic pipeline

- Begin with an independently validated public reference airfoil and flow solver.
- Generate 2D pressure-coefficient and velocity fields under documented Reynolds number, Mach number and angle of attack; benchmark against public experimental data.
- Extend to approximate 3D reference geometry, mesh convergence studies and compressible CFD.
- Precompute reference cases and interpolate only within validated envelopes.
- Provide quantitative errors, uncertainty and fail-safe unsupported-condition labels.

## v1: Passenger experience and ecosystem

- Consider optional accounts, saved flights, multilingual accessibility and flight entertainment partnerships.
- Enable route downloads before boarding and on-board data synchronization with airline authorization.
- Validate mobile power usage, WebGL behavior and network reliability across devices.
- Confirm commercial use rights for every provider and aircraft asset before public commercial operation.

Core principle: the app informs passenger curiosity, not flight control or safety decisions. Keep observed, forecast, estimated and illustrative values distinguishable.
