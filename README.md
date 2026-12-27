# AEROVISION | Airfoil

Track a flight from any seat and explore the airflow around a wing. This open-source browser project combines recent aircraft observations, an upper-air forecast and an interactive engineering lab. No camera, location permission or account is required to run the local app.

## Run locally

Use Node.js 22.12 or newer. The 3D views require WebGL 2.

```sh
git clone https://github.com/Jhoncho517/airfoil.git
cd airfoil
npm ci
npm run dev
```

Open http://localhost:5173. For a local release build run `npm run build`, then `npm start` and open http://localhost:8787. Run `npm test` for the offline numerical and provider tests.

## Follow an aircraft

1. The default view selects a recently observed aircraft. Pick another plane on the map, browse **Flights**, or enter an active flight number in **Track flight**. Search examples include `DL123` and `DAL123`. Availability changes throughout the day.
2. If a marketing number fails, try the operating callsign, a registration or `hex:` followed by the six-digit ICAO24 address. A number alone cannot uniquely identify an airline. Shareable queries include `?flight=DL123` and `?hex=abcdef`.
3. The tracker polls the selected aircraft every 20 seconds while active and visible. The map samples up to 950 flights every 90 seconds. If worldwide coverage is unavailable, the map shows a labeled Northeast US sample and periodically retries. Flight search runs independently of this sample. The timestamp and source identify each position. Reports reaching two minutes old are marked stale.
4. Drag to pan or rotate. Use **Profile** to see altitude reports collected since selection. The solid trail joins observed fixes. The dashed line indicates direction. Select **Demo flight** or open `?demo=1` for simulated playback.

Search depends on active broadcasts, network coverage, quotas and callsign mapping. Scheduled flights, blocked aircraft and codeshares may be missing. Internet access is required for current data. Searches and coordinates are sent through the local server to the applicable providers. The project has no passenger accounts or persistent track database.

## If a feed is unavailable

Use **Retry live data** or open **Live data settings** to enter an optional [adsb.lol key](https://www.adsb.lol/mmb). Use a trusted deployment over HTTPS or localhost. The key stays in browser memory and is sent in the request body through this server to adsb.lol. Reload or disconnect to clear it. Personal mode uses adsb.lol alone for traffic and positions. Regional traffic defaults to Northeast US in this mode. Worldwide callsign search remains available within that provider’s coverage. Automatic updates count toward your allowance.

For a private self-hosted instance, set `ADSB_LOL_API_KEY` in the server environment. Anyone with access can consume that quota. If all feeds are down, an external map link is available. The app never labels simulated positions as live.

## Experiment with the wing

The 2D lab calculates potential flow, surface pressure coefficients and section lift for a symmetric Joukowski airfoil. Change angle, shape and speed, then export the pressure curves as CSV. With forecast winds the lab links to estimated horizontal airspeed by default. Use **Manual speed** to run a controlled experiment. Without winds the lab uses a manual speed and labels it.

The generic 3D airframe, airflow and pressure colors are illustrative. Shape and angle are assumptions. The low-speed model omits viscosity, stall, compressibility and shock waves. Treat cruise-speed results as illustrations only. This educational project is unsuitable for flight operations or safety decisions.

## Data and configuration

- [OpenSky Network](https://openskynetwork.github.io/opensky-api/rest.html), [adsb.lol](https://www.adsb.lol/) and [adsb.fi](https://adsb.fi/) supply aircraft states. The adsb.fi open data service is for personal, non-commercial use. [adsbdb](https://www.adsbdb.com/) provides optional airline and aircraft metadata.
- [Open-Meteo](https://open-meteo.com/en/docs) supplies forecast pressure levels. Terrain includes modified Copernicus DEM GLO-90 data (2021) from the [Copernicus Programme](https://doi.org/10.5270/ESA-c5d3d65) via the [Elevation API](https://open-meteo.com/en/docs/elevation-api).
- [Natural Earth](https://www.naturalearthdata.com/) outlines from [World Atlas](https://github.com/topojson/world-atlas) are bundled for the map and globe.

Copy `.env.example` to `.env` to configure optional server-side OpenSky OAuth credentials, a licensed Open-Meteo key or a custom API port. Keep credentials out of commits. Review each provider's access, attribution, redistribution and commercial-use terms before hosting. The [MIT license](LICENSE) covers the project source. Third-party data and services retain their own terms.

See [data and physics](docs/data-and-physics.md), [roadmap](docs/roadmap.md) and [contributing](CONTRIBUTING.md).
