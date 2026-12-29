# Darjeeling Pulse — Open-Source Traffic Tracker & Contributor

A community-powered, zero-API-key traffic tracker and contributor app for **Darjeeling Town**, **NH-110 (Hill Cart Rd)**, **Kurseong**, **Mirik**, and **Siliguri**.

Built strictly on **open-source maps, weather, and data standards** — no build step, no paid API keys, and offline-friendly via `localStorage`.

## Features

- **Interactive Open-Source Map** (`Leaflet.js` + `OpenStreetMap`, `OpenTopoMap` terrain contours, and `HOT Humanitarian` tiles)
- **Town / District / All Views** covering 13 hill junctions with color-coded corridor route overlays
- **Live Multi-Elevation Weather & Fog Watch** (`Open-Meteo` API across Ghoom, Darjeeling, Kurseong & Siliguri)
- **Community Traffic Reporting** with status (`Smooth`, `Slow`, `Heavy Jam`, `Blocked / Fog`), hill hazard tags (`Dense Fog`, `Landslide`, `DHR Toy Train`, `School/Tourist Rush`, `Parking Full`), and optional live GPS coordinates
- **Crowd Verification**: Confirm reports (`👍`), mark cleared jams (`✓ Clear`), and filter updates by traffic status
- **Contributor Hub**: Local display name profile, live contributor leaderboard with badges (*Trail Scout*, *Hill Guide*, *NH-110 Guardian*), and **Propose a New Junction** form (click anywhere on the map to prefill lat/lng)
- **Open Data Export**: One-click download of **GeoJSON** (RFC 7946), **JSON**, and **CSV** for QGIS, `geojson.io`, research, or GitHub pull requests

## Open Source Resources Used

| Resource | License | Purpose |
| --- | --- | --- |
| [OpenStreetMap](https://www.openstreetmap.org) | ODbL | Base street map & deep links |
| [Leaflet.js](https://leafletjs.com) | BSD-2 | Interactive web mapping |
| [OpenTopoMap](https://opentopomap.org) | CC-BY-SA | Himalayan terrain & elevation contours |
| [HOT OSM](https://www.hotosm.org) | ODbL | High-contrast emergency/landslide tiles |
| [Open-Meteo](https://open-meteo.com) | AGPL-3.0 | Free, keyless weather & fog risk API |
| [OSRM](https://project-osrm.org) | BSD-2 | Open-source routing reference |
| [GeoJSON](https://geojson.org) | RFC 7946 | Open junction dataset export |

## Quick Start

No build step required! Serve the directory with any static server:

```bash
cd darjeeling-pulse
python3 -m http.server 8080
```

Then open `http://localhost:8080` in your browser, or deploy directly to **GitHub Pages**, **Cloudflare Pages**, **Netlify**, or **Vercel**.

## Contributing a Junction

1. Open the **Contribute & Leaderboard** tab.
2. Add the missing junction (name, elevation, coordinates, bypass tip).
3. Go to **Open Source & Data** and click **Download GeoJSON**.
4. Open a pull request updating `data/nodes.geojson`.

## License

MIT License. Map data © OpenStreetMap contributors.
