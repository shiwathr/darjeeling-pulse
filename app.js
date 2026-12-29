(() => {
  'use strict';

  const STORAGE_KEY = 'darjeeling_pulse_oss_v2';

  const STATUS_META = {
    smooth: { label: 'Smooth', color: '#059669', badgeClass: 'badge-smooth', alert: false, delayMin: 0, rank: 1 },
    slow: { label: 'Slow', color: '#d97706', badgeClass: 'badge-slow', alert: false, delayMin: 8, rank: 2 },
    jam: { label: 'Heavy Jam', color: '#ea580c', badgeClass: 'badge-jam', alert: true, delayMin: 18, rank: 3 },
    blocked: { label: 'Blocked / Fog', color: '#dc2626', badgeClass: 'badge-blocked', alert: true, delayMin: 35, rank: 4 }
  };

  const DEFAULT_NODES = [
    // Town View
    { id: 'chowk-bazaar', name: 'Chowk Bazaar', view: 'town', lat: 27.0439, lng: 88.2660, elevation: 2042, status: 'jam', reporters: 7, alt: 'Take HD Lama Rd or Gandhi Rd bypass to avoid the taxi stand bottleneck.' },
    { id: 'clubside', name: 'Clubside Junction', view: 'town', lat: 27.0413, lng: 88.2683, elevation: 2060, status: 'slow', reporters: 5, alt: 'Use Judge Bazaar Rd if heading toward Mall Road or Observatory Hill.' },
    { id: 'hill-cart-darj', name: 'Darjeeling Station (NH-110)', view: 'town', lat: 27.0375, lng: 88.2627, elevation: 2076, status: 'smooth', reporters: 4, alt: 'Continue via Laden La Rd during school dispersal hours.' },
    { id: 'kakjhora', name: 'Kakjhora / Railway Crossing', view: 'town', lat: 27.0308, lng: 88.2572, elevation: 2110, status: 'slow', reporters: 3, alt: 'Allow 5–10 min buffer if the DHR Toy Train is passing through.' },
    { id: 'batasia-loop', name: 'Batasia Loop', view: 'town', lat: 27.0185, lng: 88.2484, elevation: 2190, status: 'slow', reporters: 6, alt: 'Tourist bus queue likely; use Jorebunglow upper lane if possible.' },
    { id: 'ghoom', name: 'Ghoom / Jorebunglow', view: 'town', lat: 27.0086, lng: 88.2471, elevation: 2258, status: 'blocked', reporters: 9, alt: 'Dense fog/congestion reported. Consider Lebong Cart Rd or Sukhiapokhri link.' },
    { id: 'lebong', name: 'Lebong Cart Rd', view: 'town', lat: 27.0586, lng: 88.2692, elevation: 1850, status: 'smooth', reporters: 2, alt: 'Steady flow toward Ginger & St. Joseph’s; watch narrow bends.' },
    // District View
    { id: 'sonada', name: 'Sonada Bazaar', view: 'district', lat: 26.9585, lng: 88.2647, elevation: 1995, status: 'smooth', reporters: 3, alt: 'Clear on NH-110; watch for light mist near the monastery curve.' },
    { id: 'kurseong', name: 'Kurseong Town', view: 'district', lat: 26.8821, lng: 88.2789, elevation: 1458, status: 'slow', reporters: 8, alt: 'Heavy town traffic; use Rohini Rd or Pankhabari Rd for Siliguri.' },
    { id: 'tindharia', name: 'Tindharia Workshop', view: 'district', lat: 26.8543, lng: 88.3340, elevation: 860, status: 'smooth', reporters: 2, alt: 'Good road surface; watch for hairpin bends descending toward Sukna.' },
    { id: 'siliguri', name: 'Siliguri / NJP Junction', view: 'district', lat: 26.7271, lng: 88.3953, elevation: 122, status: 'smooth', reporters: 11, alt: 'Standard flow toward Matigara and Sukna checkpost.' },
    { id: 'mirik', name: 'Mirik Lake Rd', view: 'district', lat: 26.8906, lng: 88.1870, elevation: 1495, status: 'smooth', reporters: 4, alt: 'Good scenic alternative to Darjeeling via Sukhiapokhri.' },
    { id: 'sukhiapokhri', name: 'Sukhiapokhri', view: 'district', lat: 27.0044, lng: 88.1656, elevation: 2195, status: 'slow', reporters: 3, alt: 'Mild fog near the border crossing; keep fog lamps on.' }
  ];

  const DEFAULT_REPORTS = [
    { id: 101, nodeId: 'ghoom', nodeName: 'Ghoom / Jorebunglow', status: 'blocked', hazard: 'Dense Fog', note: 'Low visibility and slow movement near Jorebunglow crossing.', author: 'Karma Sherpa', createdAt: Date.now() - 4 * 60 * 1000, votes: 8, resolved: false },
    { id: 102, nodeId: 'chowk-bazaar', nodeName: 'Chowk Bazaar', status: 'jam', hazard: 'School/Tourist Rush', note: 'Afternoon taxi queue stretching toward Hill Cart Rd.', author: 'Priya Gurung', createdAt: Date.now() - 11 * 60 * 1000, votes: 5, resolved: false },
    { id: 103, nodeId: 'kakjhora', nodeName: 'Kakjhora / Railway Crossing', status: 'slow', hazard: 'DHR Toy Train', note: 'Short hold while the steam locomotive crosses NH-110.', author: 'Tenzing Bhutia', createdAt: Date.now() - 15 * 60 * 1000, votes: 4, resolved: false },
    { id: 104, nodeId: 'kurseong', nodeName: 'Kurseong Town', status: 'slow', hazard: '', note: 'Moving slowly near railway crossing; Rohini Rd is faster.', author: 'Rohan Tamang', createdAt: Date.now() - 19 * 60 * 1000, votes: 4, resolved: false },
    { id: 105, nodeId: 'siliguri', nodeName: 'Siliguri / NJP Junction', status: 'smooth', hazard: '', note: 'Clear road up to Sukna checkpost.', author: 'Anjali Rai', createdAt: Date.now() - 26 * 60 * 1000, votes: 6, resolved: false }
  ];

  const CORRIDORS = [
    { id: 'nh110', name: 'Siliguri ↔ Darjeeling', route: 'NH-110 (Hill Cart Rd)', nodeIds: ['siliguri', 'tindharia', 'kurseong', 'sonada', 'ghoom', 'batasia-loop', 'kakjhora', 'hill-cart-darj'], baseMin: 165, distanceKm: 62 },
    { id: 'rohini', name: 'Siliguri ↔ Kurseong', route: 'Rohini Rd / Pankhabari', nodeIds: ['siliguri', 'kurseong'], baseMin: 90, distanceKm: 39 },
    { id: 'mirik', name: 'Mirik ↔ Darjeeling', route: 'Via Sukhiapokhri', nodeIds: ['mirik', 'sukhiapokhri', 'ghoom'], baseMin: 110, distanceKm: 49 },
    { id: 'town', name: 'Town Core Loop', route: 'Lebong ↔ Chowk ↔ Ghoom', nodeIds: ['lebong', 'chowk-bazaar', 'clubside', 'hill-cart-darj', 'ghoom'], baseMin: 35, distanceKm: 13 }
  ];

  const WEATHER_STATIONS = [
    { name: 'Ghoom', elev: '2,258 m', lat: 27.0086, lng: 88.2471 },
    { name: 'Darjeeling', elev: '2,042 m', lat: 27.0410, lng: 88.2660 },
    { name: 'Kurseong', elev: '1,458 m', lat: 26.8821, lng: 88.2789 },
    { name: 'Siliguri', elev: '122 m', lat: 26.7271, lng: 88.3953 }
  ];

  const OPEN_SOURCE_RESOURCES = [
    { name: 'OpenStreetMap (OSM)', license: 'ODbL', desc: 'Community-edited map data & standard tile layer for Darjeeling roads, hairpins, and landmarks.', url: 'https://www.openstreetmap.org' },
    { name: 'Leaflet.js 1.9.4', license: 'BSD-2', desc: 'Lightweight open-source JavaScript library powering the interactive map, markers, and layers.', url: 'https://leafletjs.com' },
    { name: 'OpenTopoMap', license: 'CC-BY-SA', desc: 'Topographic hill-shading & contour tiles ideal for Himalayan elevation and gradient awareness.', url: 'https://opentopomap.org' },
    { name: 'Humanitarian OSM (HOT)', license: 'ODbL', desc: 'High-contrast road & emergency infrastructure tile layer helpful during landslides and monsoon alerts.', url: 'https://www.hotosm.org' },
    { name: 'Open-Meteo API', license: 'AGPL-3.0', desc: 'Free, no-API-key weather forecast service supplying live temperature, rain, wind, and fog-risk data.', url: 'https://open-meteo.com' },
    { name: 'OSRM Routing Engine', license: 'BSD-2', desc: 'Open Source Routing Machine used for estimating road distances along real Darjeeling highway paths.', url: 'https://project-osrm.org' },
    { name: 'GeoJSON / CSV Export', license: 'RFC 7946', desc: 'Open data export of junctions and live reports ready for QGIS, geojson.io, or GitHub PRs.', url: 'https://geojson.org' }
  ];

  let nodes = structuredClone(DEFAULT_NODES);
  let reports = structuredClone(DEFAULT_REPORTS);
  let currentUser = null;
  let currentView = 'town';
  let statusFilter = 'all';
  let showRoutes = true;
  let isFullscreen = false;
  let capturedGPS = null;
  let autoDetectTimer = null;
  let map = null;
  let markersLayer = null;
  let routesLayer = null;
  let userLocationMarker = null;

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatRelativeTime(ts) {
    if (typeof ts !== 'number' || Number.isNaN(ts)) return 'Just now';
    const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
    if (diffSec < 60) return `${diffSec}s ago`;
    const diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60) return `${diffMin}m ago`;
    const diffHr = Math.floor(diffMin / 60);
    if (diffHr < 24) return `${diffHr}h ago`;
    return `${Math.floor(diffHr / 24)}d ago`;
  }

  function formatDuration(totalMin) {
    const h = Math.floor(totalMin / 60);
    const m = totalMin % 60;
    return h > 0 ? `${h}h ${m}m` : `${m}m`;
  }

  function showToast(msg) {
    const toast = document.getElementById('toast');
    if (!toast) return;
    toast.textContent = msg;
    toast.classList.add('show');
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(() => toast.classList.remove('show'), 2500);
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed.nodes) && parsed.nodes.length > 0) nodes = parsed.nodes;
      if (Array.isArray(parsed.reports) && parsed.reports.length > 0) reports = parsed.reports;
      if (parsed.currentUser && parsed.currentUser.name) currentUser = parsed.currentUser;
    } catch (err) {
      console.warn('Could not load saved state:', err);
    }
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        nodes,
        reports: reports.slice(0, 60),
        currentUser
      }));
    } catch (err) {
      console.warn('Could not save state:', err);
    }
  }

  function initMap() {
    if (typeof L === 'undefined') {
      const mapEl = document.getElementById('map');
      if (mapEl) {
        mapEl.innerHTML = '<div class="empty-state">Map tiles require an internet connection to load Leaflet &amp; OpenStreetMap.</div>';
      }
      return;
    }

    map = L.map('map', { zoomControl: true }).setView([27.030, 88.258], 13);

    const osmStandard = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 18,
      attribution: '© OpenStreetMap'
    });
    const openTopo = L.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', {
      maxZoom: 17,
      attribution: '© OpenStreetMap, OpenTopoMap'
    });
    const hotOsm = L.tileLayer('https://{s}.tile.openstreetmap.fr/hot/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '© OpenStreetMap'
    });

    osmStandard.addTo(map);
    L.control.layers(
      {
        'Street Map': osmStandard,
        'Terrain Map': openTopo,
        'High-Contrast': hotOsm
      },
      null,
      { position: 'topleft' }
    ).addTo(map);

    routesLayer = L.layerGroup().addTo(map);
    markersLayer = L.layerGroup().addTo(map);

    // Clicking on the map while Contribute tab is open pre-fills lat/lng
    map.on('click', (e) => {
      const latInput = document.getElementById('new-node-lat');
      const lngInput = document.getElementById('new-node-lng');
      if (latInput && lngInput) {
        latInput.value = e.latlng.lat.toFixed(4);
        lngInput.value = e.latlng.lng.toFixed(4);
      }
    });

    renderMapOverlays();
  }

  function getWorstStatus(nodeIds) {
    let worst = 'smooth';
    nodeIds.forEach((id) => {
      const n = nodes.find((item) => item.id === id);
      if (!n) return;
      if ((STATUS_META[n.status]?.rank || 0) > (STATUS_META[worst]?.rank || 0)) {
        worst = n.status;
      }
    });
    return worst;
  }

  const ROAD_GEOM_CACHE_KEY = 'darjeeling_pulse_osrm_geom_v1';
  let roadGeomCache = {};
  const roadGeomInFlight = new Set();

  function loadRoadGeomCache() {
    try {
      const raw = localStorage.getItem(ROAD_GEOM_CACHE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') roadGeomCache = parsed;
      }
    } catch {
      roadGeomCache = {};
    }
  }

  let bundledRouteFeatures = [];

  async function loadBundledRoadGeometries() {
    try {
      const res = await fetch('./data/routes.geojson');
      if (!res.ok) return;
      const fc = await res.json();
      if (!Array.isArray(fc?.features)) return;
      bundledRouteFeatures = fc.features;
      let loaded = 0;
      fc.features.forEach((ft) => {
        const key = ft?.properties?.key;
        const coords = ft?.geometry?.coordinates;
        if (key && Array.isArray(coords) && coords.length >= 2) {
          roadGeomCache[key] = coords.map(([lng, lat]) => [lat, lng]);
          loaded++;
        }
      });
      if (loaded > 0) {
        saveRoadGeomCache();
        if (showRoutes) renderMapOverlays();
        window.darjeeling3D?.update3D(nodes, bundledRouteFeatures);
      }
    } catch (err) {
      console.warn('Could not load bundled road geometries:', err?.message || err);
    }
  }

  function saveRoadGeomCache() {
    try {
      localStorage.setItem(ROAD_GEOM_CACHE_KEY, JSON.stringify(roadGeomCache));
    } catch {
      // Ignore quota errors
    }
  }

  function getSegmentKey(idA, idB) {
    return `${idA}__${idB}`;
  }

  function haversineKm(lat1, lng1, lat2, lng2) {
    const toRad = (v) => (v * Math.PI) / 180;
    const R = 6371;
    const dLat = toRad(lat2 - lat1);
    const dLng = toRad(lng2 - lng1);
    const a = Math.sin(dLat / 2) ** 2 +
      Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  function findNearestNode(lat, lng) {
    let best = nodes[0];
    let bestDist = Infinity;
    nodes.forEach((n) => {
      const d = haversineKm(lat, lng, n.lat, n.lng);
      if (d < bestDist) {
        bestDist = d;
        best = n;
      }
    });
    return { node: best, distanceKm: bestDist };
  }

  async function fetchRoadSegmentGeometry(nodeA, nodeB) {
    const key = getSegmentKey(nodeA.id, nodeB.id);
    if (roadGeomCache[key] || roadGeomInFlight.has(key)) return;
    roadGeomInFlight.add(key);

    try {
      const url = `https://router.project-osrm.org/route/v1/driving/${nodeA.lng},${nodeA.lat};${nodeB.lng},${nodeB.lat}?overview=full&geometries=geojson`;
      const res = await fetch(url);
      if (!res.ok) throw new Error(`OSRM ${res.status}`);
      const data = await res.json();
      const coords = data?.routes?.[0]?.geometry?.coordinates;
      if (Array.isArray(coords) && coords.length >= 2) {
        roadGeomCache[key] = coords.map(([lng, lat]) => [lat, lng]);
        saveRoadGeomCache();
        if (showRoutes) renderMapOverlays();
      }
    } catch (err) {
      console.warn(`OSRM route unavailable for ${key}:`, err?.message || err);
    } finally {
      roadGeomInFlight.delete(key);
    }
  }

  function getUniqueCorridorSegments() {
    const seen = new Set();
    const segments = [];
    CORRIDORS.forEach((c) => {
      for (let i = 0; i < c.nodeIds.length - 1; i++) {
        const a = nodes.find((n) => n.id === c.nodeIds[i]);
        const b = nodes.find((n) => n.id === c.nodeIds[i + 1]);
        if (!a || !b) continue;
        const key = getSegmentKey(a.id, b.id);
        if (seen.has(key)) continue;
        seen.add(key);
        segments.push({ a, b, key, corridorName: c.name });
      }
    });
    return segments;
  }

  function ensureRoadGeometriesLoaded() {
    const missing = getUniqueCorridorSegments().filter((s) => !roadGeomCache[s.key] && !roadGeomInFlight.has(s.key));
    if (missing.length === 0) return;

    const queue = [...missing];
    const workerCount = Math.min(3, queue.length);
    for (let i = 0; i < workerCount; i++) {
      (async () => {
        while (queue.length > 0) {
          const seg = queue.shift();
          await fetchRoadSegmentGeometry(seg.a, seg.b);
        }
      })();
    }
  }

  function renderMapOverlays() {
    if (!map || !markersLayer || !routesLayer) return;
    markersLayer.clearLayers();
    routesLayer.clearLayers();

    if (showRoutes) {
      const segments = getUniqueCorridorSegments();
      ensureRoadGeometriesLoaded();

      // Render smooth segments underneath slow/jam/blocked segments so jams always pop on top
      segments.sort((x, y) => {
        const rx = STATUS_META[getWorstStatus([x.a.id, x.b.id])]?.rank || 0;
        const ry = STATUS_META[getWorstStatus([y.a.id, y.b.id])]?.rank || 0;
        return rx - ry;
      });

      // ONLY draw real road-snapped curved geometries (never draw straight point-to-point lines)
      segments.forEach(({ a, b, key }) => {
        const geom = roadGeomCache[key];
        if (!Array.isArray(geom) || geom.length < 2) return;

        const segStatus = getWorstStatus([a.id, b.id]);
        const meta = STATUS_META[segStatus] || STATUS_META.smooth;

        // Crisp white road casing underneath so the traffic color pops on OSM & OpenTopoMap
        L.polyline(geom, {
          color: '#ffffff',
          weight: 9,
          opacity: 0.85,
          lineCap: 'round',
          lineJoin: 'round',
          interactive: false
        }).addTo(routesLayer);

        // Actual colored road status overlay
        L.polyline(geom, {
          color: meta.color,
          weight: 5.5,
          opacity: 0.94,
          lineCap: 'round',
          lineJoin: 'round',
          dashArray: segStatus === 'blocked' ? '8, 7' : null
        })
          .bindTooltip(`${a.name} ↔ ${b.name} · ${meta.label}`, { sticky: true })
          .addTo(routesLayer);
      });
    }

    // Live GPS-pinned traffic jam overlays from community reports
    reports.forEach((r) => {
      if (r.resolved) return;
      if (typeof r.lat !== 'number' || typeof r.lng !== 'number') return;
      const meta = STATUS_META[r.status] || STATUS_META.smooth;

      // Soft road-zone halo at reporter's exact GPS coordinates
      L.circle([r.lat, r.lng], {
        radius: r.status === 'blocked' ? 140 : r.status === 'jam' ? 110 : 75,
        color: meta.color,
        fillColor: meta.color,
        fillOpacity: 0.28,
        weight: 2,
        opacity: 0.8
      })
        .bindTooltip(`GPS Report · ${meta.label}: ${r.note || r.nodeName} (${r.author || 'Contributor'})`)
        .addTo(routesLayer);

      // Exact live GPS pin dot
      L.circleMarker([r.lat, r.lng], {
        radius: 6,
        color: '#ffffff',
        fillColor: meta.color,
        fillOpacity: 1,
        weight: 2
      })
        .bindPopup(`<strong>${esc(meta.label)}</strong><br>${esc(r.note || r.nodeName)}<br><small>GPS: ${r.lat.toFixed(4)}, ${r.lng.toFixed(4)} · ${esc(r.author || 'Contributor')}</small>`)
        .addTo(markersLayer);
    });

    const visibleNodes = currentView === 'all'
      ? nodes
      : nodes.filter((n) => n.view === currentView);

    visibleNodes.forEach((node) => {
      const meta = STATUS_META[node.status] || STATUS_META.smooth;
      const icon = L.divIcon({
        className: '',
        html: `<div class="pulse-marker ${meta.alert ? 'pulse-alert' : ''}" style="width:26px;height:26px;background:${meta.color};">
                 <span style="width:8px;height:8px;border-radius:999px;background:#fff;"></span>
               </div>`,
        iconSize: [26, 26],
        iconAnchor: [13, 13]
      });

      const marker = L.marker([node.lat, node.lng], { icon }).addTo(markersLayer);
      marker.bindTooltip(`${node.name} · ${meta.label}`, { direction: 'top', offset: [0, -10] });
      marker.on('click', () => openNodeDetail(node.id));
    });
  }

  function renderStats() {
    const smooth = nodes.filter((n) => n.status === 'smooth').length;
    const slow = nodes.filter((n) => n.status === 'slow' || n.status === 'jam').length;
    const blocked = nodes.filter((n) => n.status === 'blocked').length;
    const confirmations = reports.reduce((sum, r) => sum + (Number(r.votes) || 0), 0);

    document.getElementById('stat-smooth').textContent = smooth;
    document.getElementById('stat-slow').textContent = slow;
    document.getElementById('stat-blocked').textContent = blocked;
    document.getElementById('stat-reports').textContent = confirmations;
  }

  function renderCorridors() {
    const grid = document.getElementById('corridor-grid');
    if (!grid) return;

    grid.innerHTML = CORRIDORS.map((c) => {
      const worst = getWorstStatus(c.nodeIds);
      const meta = STATUS_META[worst] || STATUS_META.smooth;
      const delay = meta.delayMin;
      const etaLabel = formatDuration(c.baseMin + delay);
      const delayText = delay > 0 ? `+${delay}m delay` : 'On time';
      return `
        <article class="corridor-card" data-corridor="${esc(c.id)}" tabindex="0" role="button">
          <div>
            <h3 class="corridor-name">${esc(c.name)}</h3>
            <p class="corridor-route">${esc(c.route)} · ${c.distanceKm} km</p>
          </div>
          <div class="corridor-footer">
            <span class="badge ${meta.badgeClass}">${esc(meta.label)}</span>
            <span>${esc(etaLabel)} · ${esc(delayText)}</span>
          </div>
        </article>
      `;
    }).join('');

    grid.querySelectorAll('.corridor-card').forEach((card) => {
      const focusCorridor = () => {
        const corridor = CORRIDORS.find((c) => c.id === card.dataset.corridor);
        if (!corridor || !map) return;
        const pts = corridor.nodeIds
          .map((id) => nodes.find((n) => n.id === id))
          .filter(Boolean)
          .map((n) => [n.lat, n.lng]);
        if (pts.length) {
          switchMapView('all', false);
          map.fitBounds(pts, { padding: [36, 36] });
        }
      };
      card.addEventListener('click', focusCorridor);
      card.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          focusCorridor();
        }
      });
    });
  }

  function renderFeed() {
    const container = document.getElementById('feed-list');
    const summary = document.getElementById('feed-summary');
    if (!container) return;

    const filtered = statusFilter === 'all'
      ? reports
      : reports.filter((r) => r.status === statusFilter);

    if (summary) {
      summary.textContent = `${filtered.length} of ${reports.length} updates shown`;
    }

    if (filtered.length === 0) {
      container.innerHTML = '<div class="empty-state">No reports match this status filter yet.</div>';
      return;
    }

    container.innerHTML = filtered.map((r) => {
      const meta = STATUS_META[r.status] || STATUS_META.smooth;
      const hazardHtml = r.hazard ? `<span class="badge badge-hazard">${esc(r.hazard)}</span>` : '';
      const resolvedHtml = r.resolved ? '<span class="badge badge-resolved">Resolved</span>' : '';
      const gpsLabel = (typeof r.lat === 'number' && typeof r.lng === 'number')
        ? `GPS ${r.lat.toFixed(3)}, ${r.lng.toFixed(3)}`
        : 'View on map';

      return `
        <div class="feed-item ${r.resolved ? 'resolved' : ''}">
          <div class="feed-main">
            <div class="feed-meta-top">
              <span class="badge ${meta.badgeClass}">${esc(meta.label)}</span>
              ${hazardHtml}
              ${resolvedHtml}
              <span class="feed-node">${esc(r.nodeName)}</span>
              <span class="feed-time">· ${esc(formatRelativeTime(r.createdAt))}</span>
            </div>
            <p class="feed-note">${esc(r.note || 'Status updated by commuter.')}</p>
            <div class="feed-meta-bottom">
              <span>by <strong>${esc(r.author || 'Guest Commuter')}</strong></span>
              <button class="btn btn-ghost btn-sm" type="button" data-focus-report="${r.id}">${esc(gpsLabel)}</button>
            </div>
          </div>
          <div class="feed-actions">
            <button class="btn btn-soft btn-sm" type="button" data-confirm-report="${r.id}">👍 ${Number(r.votes) || 0}</button>
            <button class="btn btn-ghost btn-sm" type="button" data-toggle-resolve="${r.id}">${r.resolved ? 'Reopen' : '✓ Clear'}</button>
          </div>
        </div>
      `;
    }).join('');

    container.querySelectorAll('[data-confirm-report]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = Number(btn.dataset.confirmReport);
        const item = reports.find((r) => r.id === id || r.docId === btn.dataset.confirmReport);
        if (!item) return;
        if (window.darjeelingFirebase && item.docId) {
          try {
            await window.darjeelingFirebase.confirmReport(item.docId);
            showToast('Confirmation saved to live cloud.');
          } catch (err) {
            handleAuthError(err);
          }
          return;
        }
        item.votes = (Number(item.votes) || 0) + 1;
        renderFeed();
        renderStats();
        renderLeaderboard();
        saveState();
        showToast('Confirmation added.');
      });
    });

    container.querySelectorAll('[data-toggle-resolve]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = Number(btn.dataset.toggleResolve);
        const item = reports.find((r) => r.id === id || r.docId === btn.dataset.toggleResolve);
        if (!item) return;
        const nextResolved = !item.resolved;
        if (window.darjeelingFirebase && item.docId) {
          try {
            await window.darjeelingFirebase.toggleResolveReport(item.docId, nextResolved, item.nodeId);
            showToast(nextResolved ? 'Marked resolved in cloud.' : 'Report reopened.');
          } catch (err) {
            handleAuthError(err);
          }
          return;
        }
        item.resolved = nextResolved;
        if (item.resolved) {
          const node = nodes.find((n) => n.id === item.nodeId);
          if (node) node.status = 'smooth';
        }
        renderFeed();
        renderMapOverlays();
        renderCorridors();
        renderStats();
        saveState();
        showToast(item.resolved ? 'Marked resolved & junction cleared.' : 'Report reopened.');
      });
    });

    container.querySelectorAll('[data-focus-report]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = Number(btn.dataset.focusReport);
        const item = reports.find((r) => r.id === id);
        if (!item || !map) return;
        const node = nodes.find((n) => n.id === item.nodeId);
        const lat = typeof item.lat === 'number' ? item.lat : node?.lat;
        const lng = typeof item.lng === 'number' ? item.lng : node?.lng;
        if (typeof lat === 'number' && typeof lng === 'number') {
          map.setView([lat, lng], 15, { animate: true });
          if (node) openNodeDetail(node.id);
          document.getElementById('map-wrapper')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      });
    });
  }

  function renderLeaderboard() {
    const list = document.getElementById('leaderboard-list');
    if (!list) return;

    const statsByAuthor = new Map();
    reports.forEach((r) => {
      const name = (r.author || 'Guest Commuter').trim();
      if (name === 'Speed Probe') return;
      const prev = statsByAuthor.get(name) || { name, reports: 0, votes: 0 };
      prev.reports += 1;
      prev.votes += Number(r.votes) || 0;
      statsByAuthor.set(name, prev);
    });

    const ranked = Array.from(statsByAuthor.values())
      .map((item) => ({ ...item, score: item.reports * 10 + item.votes * 2 }))
      .sort((a, b) => b.score - a.score)
      .slice(0, 8);

    if (ranked.length === 0) {
      list.innerHTML = '<div class="empty-state">Submit a report to appear on the leaderboard.</div>';
      return;
    }

    list.innerHTML = ranked.map((entry, idx) => {
      const badge = entry.score >= 30 ? 'NH-110 Guardian' : entry.score >= 18 ? 'Hill Guide' : 'Trail Scout';
      return `
        <div class="leader-row">
          <div class="leader-left">
            <span class="leader-rank ${idx < 3 ? 'top' : ''}">${idx + 1}</span>
            <div>
              <p class="leader-name">${esc(entry.name)}</p>
              <p class="leader-role">${esc(badge)} · ${entry.reports} report${entry.reports === 1 ? '' : 's'}</p>
            </div>
          </div>
          <div class="leader-score">
            ${entry.score} pts
            <span>${entry.votes} confirmations</span>
          </div>
        </div>
      `;
    }).join('');
  }

  function renderOpenSourceResources() {
    const el = document.getElementById('os-resources-list');
    if (!el) return;

    el.innerHTML = OPEN_SOURCE_RESOURCES.map((res) => `
      <div class="resource-item">
        <div>
          <p class="resource-name">${esc(res.name)} <span class="badge" style="background:var(--surface-subtle);color:var(--text-muted);margin-left:4px;">${esc(res.license)}</span></p>
          <p class="resource-desc">${esc(res.desc)}</p>
        </div>
        <a class="resource-link" href="${esc(res.url)}" target="_blank" rel="noopener noreferrer">Docs ↗</a>
      </div>
    `).join('');
  }

  async function fetchWeather() {
    const grid = document.getElementById('weather-grid');
    const results = await Promise.all(WEATHER_STATIONS.map(async (st) => {
      try {
        const res = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${st.lat}&longitude=${st.lng}&current=temperature_2m,relative_humidity_2m,precipitation,wind_speed_10m,weather_code`);
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const data = await res.json();
        const c = data.current || {};
        const rain = Number(c.precipitation) || 0;
        const hum = Number(c.relative_humidity_2m) || 0;
        const code = Number(c.weather_code) || 0;

        let risk = 'Clear';
        let riskClass = 'risk-clear';
        let icon = '🌤';
        if (rain > 0.5 || (code >= 51 && code <= 99)) {
          risk = 'Wet / Rain';
          riskClass = 'risk-rain';
          icon = '🌧';
        } else if (hum >= 86 || code === 45 || code === 48) {
          risk = 'Fog Risk';
          riskClass = 'risk-fog';
          icon = '🌫';
        }

        return {
          ...st,
          temp: typeof c.temperature_2m === 'number' ? `${Math.round(c.temperature_2m)}°C` : '--°C',
          sub: `${hum}% humidity · ${Math.round(Number(c.wind_speed_10m) || 0)} km/h`,
          risk,
          riskClass,
          icon
        };
      } catch {
        return {
          ...st,
          temp: '--°C',
          sub: 'Offline / cached',
          risk: 'Unavailable',
          riskClass: 'risk-clear',
          icon: '⛅'
        };
      }
    }));

    // Top bar uses Darjeeling (index 1)
    const darj = results[1];
    if (darj) {
      document.getElementById('weather-icon').textContent = darj.icon;
      document.getElementById('weather-temp').textContent = darj.temp;
      const riskEl = document.getElementById('weather-risk');
      riskEl.textContent = darj.risk;
      riskEl.className = `weather-risk ${darj.riskClass}`;
    }

    if (grid) {
      grid.innerHTML = results.map((r) => `
        <div class="weather-card">
          <div class="weather-card-top">
            <span>${esc(r.name)}</span>
            <span aria-hidden="true">${r.icon}</span>
          </div>
          <div class="weather-temp">${esc(r.temp)}</div>
          <div class="weather-sub">${esc(r.elev)} · ${esc(r.risk)}</div>
          <div class="weather-sub">${esc(r.sub)}</div>
        </div>
      `).join('');
    }
  }

  function switchMapView(view, pan = true) {
    currentView = view;
    document.getElementById('btn-view-town').classList.toggle('active', view === 'town');
    document.getElementById('btn-view-district').classList.toggle('active', view === 'district');
    document.getElementById('btn-view-all').classList.toggle('active', view === 'all');

    if (pan && map) {
      if (view === 'town') map.setView([27.030, 88.258], 13, { animate: true });
      else if (view === 'district') map.setView([26.87, 88.28], 10, { animate: true });
      else map.setView([26.91, 88.27], 10, { animate: true });
    }
    closeNodeDetail();
    renderMapOverlays();
  }

  function openNodeDetail(nodeId) {
    const node = nodes.find((n) => n.id === nodeId);
    if (!node) return;
    const meta = STATUS_META[node.status] || STATUS_META.smooth;

    const badge = document.getElementById('detail-badge');
    badge.textContent = meta.label;
    badge.className = `badge ${meta.badgeClass}`;
    document.getElementById('detail-name').textContent = node.name;
    document.getElementById('detail-meta').textContent = `${node.elevation ? node.elevation + ' m · ' : ''}${node.reporters || 1} people reporting`;
    document.getElementById('detail-alt').textContent = node.alt || 'No alternative route noted yet.';
    document.getElementById('btn-detail-report').onclick = () => openReportModal(node.id);
    document.getElementById('node-detail').classList.add('open');
  }

  function closeNodeDetail() {
    document.getElementById('node-detail')?.classList.remove('open');
  }

  function toggleFullscreen() {
    const wrapper = document.getElementById('map-wrapper');
    isFullscreen = !isFullscreen;
    wrapper.classList.toggle('fullscreen', isFullscreen);
    document.body.style.overflow = isFullscreen ? 'hidden' : '';
    const refresh = () => map?.invalidateSize({ animate: false });
    requestAnimationFrame(refresh);
    setTimeout(refresh, 160);
  }

  function toggleAutoDetect() {
    const btn = document.getElementById('btn-auto-detect');
    if (autoDetectTimer) {
      clearInterval(autoDetectTimer);
      autoDetectTimer = null;
      btn.textContent = 'Auto Probe: OFF';
      btn.classList.remove('btn-primary');
      btn.classList.add('btn-ghost');
      showToast('Auto speed-probe simulation paused.');
      return;
    }

    btn.textContent = 'Auto Probe: ON';
    btn.classList.remove('btn-ghost');
    btn.classList.add('btn-primary');
    showToast('Simulating anonymous GPS speed probes...');

    autoDetectTimer = setInterval(() => {
      const pool = currentView === 'all' ? nodes : nodes.filter((n) => n.view === currentView);
      const target = pool[Math.floor(Math.random() * pool.length)];
      if (!target) return;
      const statuses = ['smooth', 'slow', 'jam'];
      const nextStatus = statuses[Math.floor(Math.random() * statuses.length)];
      const speed = nextStatus === 'smooth' ? 28 + Math.floor(Math.random() * 10)
        : nextStatus === 'slow' ? 12 + Math.floor(Math.random() * 6)
        : 4 + Math.floor(Math.random() * 4);

      target.status = nextStatus;
      reports.unshift({
        id: Date.now(),
        nodeId: target.id,
        nodeName: target.name,
        status: nextStatus,
        hazard: '',
        note: `Simulated probe avg speed ${speed} km/h on approach.`,
        author: 'Speed Probe',
        createdAt: Date.now(),
        votes: 0,
        resolved: false
      });
      if (reports.length > 40) reports.pop();
      renderAll();
      saveState();
    }, 5000);
  }

  function openReportModal(selectedId, presetGPS = null) {
    const select = document.getElementById('report-node');
    select.innerHTML = nodes.map((n) =>
      `<option value="${esc(n.id)}" ${n.id === selectedId ? 'selected' : ''}>${esc(n.name)} (${n.view === 'town' ? 'Town' : 'District'})</option>`
    ).join('');
    capturedGPS = presetGPS;
    const statusEl = document.getElementById('gps-status-text');
    const gpsBtn = document.getElementById('btn-capture-gps');
    if (presetGPS) {
      statusEl.textContent = `Live GPS pinned: ${presetGPS.lat.toFixed(5)}, ${presetGPS.lng.toFixed(5)}`;
      gpsBtn.textContent = '✓ GPS Ready';
    } else {
      statusEl.textContent = 'Attach your exact coordinates';
      gpsBtn.textContent = '📍 Use GPS';
    }
    document.getElementById('report-modal').classList.add('open');
  }

  function closeReportModal() {
    document.getElementById('report-modal').classList.remove('open');
  }

  function pinUserLocationOnMap(lat, lng) {
    if (!map) return;
    if (userLocationMarker) map.removeLayer(userLocationMarker);
    userLocationMarker = L.circleMarker([lat, lng], {
      radius: 8,
      color: '#0284c7',
      fillColor: '#38bdf8',
      fillOpacity: 0.95,
      weight: 3
    }).addTo(map).bindPopup('Your live GPS location');
    map.setView([lat, lng], 14, { animate: true });
  }

  function captureGPS() {
    const statusEl = document.getElementById('gps-status-text');
    const btn = document.getElementById('btn-capture-gps');
    if (!navigator.geolocation) {
      statusEl.textContent = 'Geolocation is not supported in this browser.';
      return;
    }
    statusEl.textContent = 'Reading live coordinates...';
    btn.disabled = true;

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        capturedGPS = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        const nearest = findNearestNode(capturedGPS.lat, capturedGPS.lng);
        if (nearest.node) {
          const select = document.getElementById('report-node');
          if (select) select.value = nearest.node.id;
        }
        statusEl.textContent = `Pinned: ${capturedGPS.lat.toFixed(5)}, ${capturedGPS.lng.toFixed(5)}${nearest.node ? ` · Near ${nearest.node.name}` : ''}`;
        btn.disabled = false;
        btn.textContent = '✓ GPS Ready';
        pinUserLocationOnMap(capturedGPS.lat, capturedGPS.lng);
        showToast('Live GPS attached & nearest road selected.');
      },
      () => {
        btn.disabled = false;
        btn.textContent = '📍 Retry';
        statusEl.textContent = 'Location permission denied or unavailable.';
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  }

  function reportAtLiveGPS() {
    const toolbarBtn = document.getElementById('btn-gps-report');
    if (!navigator.geolocation) {
      showToast('GPS not available — choose a junction instead.');
      openReportModal();
      return;
    }
    if (toolbarBtn) {
      toolbarBtn.disabled = true;
      toolbarBtn.textContent = 'Locating...';
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const gps = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        const nearest = findNearestNode(gps.lat, gps.lng);
        if (toolbarBtn) {
          toolbarBtn.disabled = false;
          toolbarBtn.textContent = '📍 Report at GPS';
        }
        pinUserLocationOnMap(gps.lat, gps.lng);
        openReportModal(nearest.node?.id, gps);
        showToast(nearest.node ? `GPS locked near ${nearest.node.name}` : 'GPS location locked!');
      },
      () => {
        if (toolbarBtn) {
          toolbarBtn.disabled = false;
          toolbarBtn.textContent = '📍 Report at GPS';
        }
        showToast('Could not read GPS — opening manual report.');
        openReportModal();
      },
      { enableHighAccuracy: true, timeout: 9000 }
    );
  }

  function updateAuthUI() {
    const label = document.getElementById('auth-label');
    const avatar = document.getElementById('auth-avatar');
    if (currentUser && currentUser.name) {
      label.textContent = currentUser.name.split(' ')[0];
      avatar.textContent = currentUser.name.charAt(0).toUpperCase();
      avatar.hidden = false;
    } else {
      label.textContent = 'Sign in';
      avatar.hidden = true;
    }
  }

  function buildGeoJSON() {
    return {
      type: 'FeatureCollection',
      metadata: {
        source: 'Darjeeling Pulse (Open Source Traffic Tracker)',
        license: 'ODbL-1.0 / CC0-1.0',
        exportedAt: new Date().toISOString()
      },
      features: nodes.map((n) => ({
        type: 'Feature',
        properties: {
          id: n.id,
          name: n.name,
          view: n.view,
          elevation_m: n.elevation || null,
          status: n.status,
          reporters: n.reporters,
          alternative_route: n.alt
        },
        geometry: {
          type: 'Point',
          coordinates: [n.lng, n.lat]
        }
      }))
    };
  }

  function downloadFile(filename, content, mime) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast(`Exported ${filename}`);
  }

  function exportCSV() {
    const header = 'id,nodeName,status,hazard,note,author,votes,resolved,timestamp\n';
    const rows = reports.map((r) => [
      r.id,
      r.nodeName,
      r.status,
      r.hazard || '',
      r.note || '',
      r.author || '',
      r.votes || 0,
      Boolean(r.resolved),
      new Date(r.createdAt || Date.now()).toISOString()
    ].map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
    downloadFile('darjeeling-traffic-reports.csv', header + rows, 'text/csv;charset=utf-8');
  }

  function renderAll() {
    renderMapOverlays();
    renderStats();
    renderCorridors();
    renderFeed();
    renderLeaderboard();
    window.darjeeling3D?.update3D(nodes, bundledRouteFeatures);
  }

  function bindEvents() {
    // Tabs
    document.querySelectorAll('.nav-tab').forEach((tab) => {
      tab.addEventListener('click', () => {
        const target = tab.dataset.tab;
        document.querySelectorAll('.nav-tab').forEach((t) => t.classList.toggle('active', t === tab));
        document.querySelectorAll('.tab-panel').forEach((p) => p.classList.toggle('active', p.id === `tab-${target}`));
        if (target === 'map') {
          setTimeout(() => map?.invalidateSize({ animate: false }), 120);
        } else if (target === 'terrain3d') {
          setTimeout(() => {
            window.darjeeling3D?.init3D({
              nodes,
              routes: bundledRouteFeatures,
              onSelectNode: (nodeId) => openReportModal(nodeId)
            });
          }, 80);
        }
      });
    });

    // Map view toggles
    document.getElementById('btn-view-town').addEventListener('click', () => switchMapView('town'));
    document.getElementById('btn-view-district').addEventListener('click', () => switchMapView('district'));
    document.getElementById('btn-view-all').addEventListener('click', () => switchMapView('all'));

    document.getElementById('btn-gps-report')?.addEventListener('click', reportAtLiveGPS);

    document.getElementById('btn-toggle-routes').addEventListener('click', (e) => {
      showRoutes = !showRoutes;
      e.currentTarget.textContent = `Roads: ${showRoutes ? 'ON' : 'OFF'}`;
      renderMapOverlays();
    });

    document.getElementById('btn-auto-detect').addEventListener('click', toggleAutoDetect);
    document.getElementById('btn-fullscreen').addEventListener('click', toggleFullscreen);
    document.getElementById('btn-exit-fullscreen').addEventListener('click', toggleFullscreen);
    document.getElementById('btn-close-detail').addEventListener('click', closeNodeDetail);
    document.getElementById('btn-refresh-weather').addEventListener('click', fetchWeather);

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (isFullscreen) toggleFullscreen();
        closeReportModal();
        document.getElementById('auth-modal').classList.remove('open');
      }
    });

    // Filters
    document.querySelectorAll('#status-filters .filter-pill').forEach((pill) => {
      pill.addEventListener('click', () => {
        statusFilter = pill.dataset.filter;
        document.querySelectorAll('#status-filters .filter-pill').forEach((p) => p.classList.toggle('active', p === pill));
        renderFeed();
      });
    });

    // Report Modal
    document.getElementById('btn-open-report').addEventListener('click', () => openReportModal());
    document.getElementById('btn-close-report').addEventListener('click', closeReportModal);
    document.getElementById('btn-capture-gps').addEventListener('click', captureGPS);

    function handleAuthError(err) {
      const errEl = document.getElementById('auth-error');
      const linkEl = document.getElementById('auth-browser-link');
      document.getElementById('auth-modal')?.classList.add('open');
      if (errEl) {
        errEl.style.display = 'block';
        errEl.textContent = err?.code === 'auth/unauthorized-domain'
          ? 'This domain is still authorizing Google Sign-In. Please reload in ~60s or open in a standalone browser window.'
          : err?.message || 'Sign-in was cancelled or blocked. Try again.';
      }
      if (linkEl && err?.needsBrowserLink) {
        linkEl.style.display = 'inline-flex';
        linkEl.href = err.standaloneUrl || window.location.href;
      }
    }

    document.getElementById('report-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const nodeId = document.getElementById('report-node').value;
      const status = document.querySelector('input[name="status"]:checked')?.value || 'smooth';
      const hazard = document.getElementById('report-hazard').value;
      const note = document.getElementById('report-note').value.trim();
      const node = nodes.find((n) => n.id === nodeId);
      if (!node) return;

      const reportPayload = {
        nodeId: node.id,
        nodeName: node.name,
        status,
        hazard,
        note: note || `Marked as ${STATUS_META[status].label}.`
      };
      if (capturedGPS) {
        reportPayload.lat = capturedGPS.lat;
        reportPayload.lng = capturedGPS.lng;
      }

      if (window.darjeelingFirebase) {
        try {
          await window.darjeelingFirebase.saveReportAndJunction(reportPayload, {
            ...node,
            reporters: (Number(node.reporters) || 0) + 1
          });
          document.getElementById('report-note').value = '';
          document.getElementById('report-hazard').value = '';
          closeReportModal();
          openNodeDetail(node.id);
          showToast(`Published ${node.name} update live!`);
          return;
        } catch (err) {
          handleAuthError(err);
          return;
        }
      }

      node.status = status;
      node.reporters = (Number(node.reporters) || 0) + 1;
      reports.unshift({
        id: Date.now(),
        ...reportPayload,
        author: currentUser ? currentUser.name : 'Guest Commuter',
        createdAt: Date.now(),
        votes: 1,
        resolved: false
      });
      document.getElementById('report-note').value = '';
      document.getElementById('report-hazard').value = '';
      closeReportModal();
      renderAll();
      saveState();
      openNodeDetail(node.id);
      showToast(`Updated ${node.name} to ${STATUS_META[status].label}`);
    });

    // Propose New Junction
    document.getElementById('propose-node-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const name = document.getElementById('new-node-name').value.trim();
      const view = document.getElementById('new-node-view').value;
      const elevation = Number(document.getElementById('new-node-elev').value) || 0;
      const lat = Number(document.getElementById('new-node-lat').value);
      const lng = Number(document.getElementById('new-node-lng').value);
      const alt = document.getElementById('new-node-alt').value.trim() || 'Community-contributed junction.';
      if (!name || Number.isNaN(lat) || Number.isNaN(lng)) return;

      const id = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') + '-' + Math.floor(Math.random() * 100);
      const junction = { id, name, view, lat, lng, elevation, status: 'smooth', reporters: 1, alt };

      if (window.darjeelingFirebase) {
        try {
          await window.darjeelingFirebase.addJunction(junction);
          e.target.reset();
          showToast(`Added "${name}" to the live shared map!`);
          return;
        } catch (err) {
          handleAuthError(err);
          return;
        }
      }

      nodes.push(junction);
      e.target.reset();
      saveState();
      renderAll();
      showToast(`Added "${name}" to map & GeoJSON export.`);
    });

    // Google Sign-In Modal
    document.getElementById('btn-auth').addEventListener('click', async () => {
      if (currentUser && window.darjeelingFirebase) {
        await window.darjeelingFirebase.signOutUser();
        showToast('Signed out of Google.');
      } else {
        const errEl = document.getElementById('auth-error');
        const linkEl = document.getElementById('auth-browser-link');
        if (errEl) errEl.style.display = 'none';
        if (linkEl) linkEl.style.display = 'none';
        document.getElementById('auth-modal').classList.add('open');
      }
    });
    document.getElementById('btn-close-auth').addEventListener('click', () => {
      document.getElementById('auth-modal').classList.remove('open');
    });
    document.getElementById('btn-google-signin')?.addEventListener('click', async () => {
      if (!window.darjeelingFirebase) {
        showToast('Firebase is loading — please try again.');
        return;
      }
      try {
        const user = await window.darjeelingFirebase.signInWithGoogle();
        document.getElementById('auth-modal').classList.remove('open');
        showToast(`Signed in as ${user.displayName || user.email}!`);
      } catch (err) {
        handleAuthError(err);
      }
    });

    // Open Data Export
    document.getElementById('btn-export-geojson').addEventListener('click', () => {
      downloadFile('darjeeling-traffic.geojson', JSON.stringify(buildGeoJSON(), null, 2), 'application/geo+json');
    });
    document.getElementById('btn-export-json').addEventListener('click', () => {
      downloadFile('darjeeling-traffic-backup.json', JSON.stringify({ nodes, reports }, null, 2), 'application/json');
    });
    document.getElementById('btn-export-csv').addEventListener('click', exportCSV);
    document.getElementById('btn-copy-geojson').addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(JSON.stringify(buildGeoJSON(), null, 2));
        showToast('GeoJSON copied to clipboard.');
      } catch {
        showToast('Clipboard blocked — use Download GeoJSON.');
      }
    });
    document.getElementById('btn-reset-cache').addEventListener('click', () => {
      localStorage.removeItem(STORAGE_KEY);
      nodes = structuredClone(DEFAULT_NODES);
      reports = structuredClone(DEFAULT_REPORTS);
      renderAll();
      showToast('Local cache reset to defaults.');
    });
  }

  function initFirebaseSync() {
    if (!window.darjeelingFirebase) return;
    window.darjeelingFirebase.initFirebase({
      onAuthChange: (user) => {
        currentUser = user ? { uid: user.uid, name: user.displayName || 'Contributor', email: user.email || '' } : null;
        updateAuthUI();
      },
      onJunctions: (cloudNodes) => {
        if (!Array.isArray(cloudNodes) || cloudNodes.length === 0) return;
        cloudNodes.forEach((cn) => {
          const existing = nodes.find((n) => n.id === cn.id);
          if (existing) {
            if (STATUS_META[cn.status]) existing.status = cn.status;
            if (typeof cn.reporters === 'number') existing.reporters = cn.reporters;
          } else if (typeof cn.lat === 'number' && typeof cn.lng === 'number') {
            nodes.push(cn);
          }
        });
        renderAll();
      },
      onReports: (cloudReports) => {
        if (!Array.isArray(cloudReports) || cloudReports.length === 0) return;
        reports = cloudReports.map((r) => ({
          id: r.createdAt || Date.now(),
          docId: r.docId,
          nodeId: r.nodeId,
          nodeName: r.nodeName,
          status: r.status,
          hazard: r.hazard || '',
          note: r.note || '',
          author: r.authorName || 'Contributor',
          createdAt: r.createdAt || Date.now(),
          votes: Number(r.votes) || 0,
          resolved: Boolean(r.resolved),
          lat: r.lat,
          lng: r.lng
        }));
        renderAll();
      },
      onOffline: () => {
        console.info('Running in local offline cache mode.');
      }
    });
  }

  function init() {
    loadState();
    loadRoadGeomCache();
    updateAuthUI();
    initMap();
    loadBundledRoadGeometries();
    renderOpenSourceResources();
    renderAll();
    fetchWeather();
    bindEvents();
    // Module script loads deferred; hook Firebase once ready
    if (window.darjeelingFirebase) {
      initFirebaseSync();
    } else {
      window.addEventListener('load', initFirebaseSync, { once: true });
    }
    setInterval(renderFeed, 10000);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
