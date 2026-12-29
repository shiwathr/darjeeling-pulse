(() => {
  'use strict';

  const STORAGE_KEY = 'darjeeling_pulse_focused_v3';

  const STATUS_META = {
    smooth: { label: 'Clear', color: '#34d399', badgeClass: 'badge-smooth', alert: false, delayMin: 0, rank: 1 },
    slow: { label: 'Slow', color: '#f59e0b', badgeClass: 'badge-slow', alert: false, delayMin: 8, rank: 2 },
    jam: { label: 'Heavy Jam', color: '#f97316', badgeClass: 'badge-jam', alert: true, delayMin: 18, rank: 3 },
    blocked: { label: 'Blocked', color: '#ef4444', badgeClass: 'badge-blocked', alert: true, delayMin: 35, rank: 4 }
  };

  const DEFAULT_NODES = [
    // Town
    { id: 'chowk-bazaar', name: 'Chowk Bazaar', view: 'town', lat: 27.0439, lng: 88.2660, elevation: 2042, status: 'jam', source: 'Peak estimate', reporters: 0, alt: 'Take HD Lama Rd or Gandhi Rd bypass to avoid the taxi stand.' },
    { id: 'clubside', name: 'Clubside Junction', view: 'town', lat: 27.0413, lng: 88.2683, elevation: 2060, status: 'slow', source: 'Peak estimate', reporters: 0, alt: 'Use Judge Bazaar Rd toward Mall Road or Observatory Hill.' },
    { id: 'hill-cart-darj', name: 'Darjeeling Station', view: 'town', lat: 27.0375, lng: 88.2627, elevation: 2076, status: 'smooth', source: 'Clear', reporters: 0, alt: 'Use Laden La Rd during school dispersal hours.' },
    { id: 'kakjhora', name: 'Kakjhora Crossing', view: 'town', lat: 27.0308, lng: 88.2572, elevation: 2110, status: 'smooth', source: 'Clear', reporters: 0, alt: 'Watch for brief DHR Toy Train crossing holds.' },
    { id: 'batasia-loop', name: 'Batasia Loop', view: 'town', lat: 27.0185, lng: 88.2484, elevation: 2190, status: 'slow', source: 'Peak estimate', reporters: 0, alt: 'Tourist bus queue likely; use Jorebunglow upper lane.' },
    { id: 'ghoom', name: 'Ghoom / Jorebunglow', view: 'town', lat: 27.0086, lng: 88.2471, elevation: 2258, status: 'slow', source: 'Fog watch', reporters: 0, alt: 'Frequent fog & crossing queue. Consider Lebong Rd or Sukhiapokhri link.' },
    { id: 'lebong', name: 'Lebong Cart Rd', view: 'town', lat: 27.0586, lng: 88.2692, elevation: 1850, status: 'smooth', source: 'Clear', reporters: 0, alt: 'Steady flow; watch narrow bends near St. Joseph’s.' },
    // District
    { id: 'sonada', name: 'Sonada Bazaar', view: 'district', lat: 26.9585, lng: 88.2647, elevation: 1995, status: 'smooth', source: 'Clear', reporters: 0, alt: 'NH-110 clear; light mist common near monastery curve.' },
    { id: 'kurseong', name: 'Kurseong Town', view: 'district', lat: 26.8821, lng: 88.2789, elevation: 1458, status: 'slow', source: 'Peak estimate', reporters: 0, alt: 'Take Rohini Rd or Pankhabari Rd to bypass town traffic.' },
    { id: 'tindharia', name: 'Tindharia', view: 'district', lat: 26.8543, lng: 88.3340, elevation: 860, status: 'smooth', source: 'Clear', reporters: 0, alt: 'Watch hairpin bends descending toward Sukna.' },
    { id: 'siliguri', name: 'Siliguri / NJP', view: 'district', lat: 26.7271, lng: 88.3953, elevation: 122, status: 'smooth', source: 'Clear', reporters: 0, alt: 'Standard flow toward Matigara and Sukna checkpost.' },
    { id: 'mirik', name: 'Mirik Lake Rd', view: 'district', lat: 26.8906, lng: 88.1870, elevation: 1495, status: 'smooth', source: 'Clear', reporters: 0, alt: 'Scenic bypass to Darjeeling via Sukhiapokhri.' },
    { id: 'sukhiapokhri', name: 'Sukhiapokhri', view: 'district', lat: 27.0044, lng: 88.1656, elevation: 2195, status: 'smooth', source: 'Clear', reporters: 0, alt: 'Keep fog lamps on near the upper ridge.' }
  ];

  const CORRIDORS = [
    { id: 'nh110', name: 'Siliguri ↔ Darjeeling', route: 'NH-110 · Hill Cart Rd', nodeIds: ['siliguri', 'tindharia', 'kurseong', 'sonada', 'ghoom', 'batasia-loop', 'kakjhora', 'hill-cart-darj'], baseMin: 165, bypass: 'Use Rohini Rd + Sukhiapokhri if Kurseong or Ghoom is jammed.' },
    { id: 'rohini', name: 'Siliguri ↔ Kurseong', route: 'Rohini / Pankhabari', nodeIds: ['siliguri', 'kurseong'], baseMin: 90, bypass: 'Rohini Rd is wider and usually faster than Pankhabari.' },
    { id: 'mirik', name: 'Mirik ↔ Darjeeling', route: 'Via Sukhiapokhri', nodeIds: ['mirik', 'sukhiapokhri', 'ghoom'], baseMin: 110, bypass: 'Strong alternative when NH-110 has heavy tourist queues.' },
    { id: 'town', name: 'Town Core Loop', route: 'Lebong ↔ Chowk ↔ Ghoom', nodeIds: ['lebong', 'chowk-bazaar', 'clubside', 'hill-cart-darj', 'ghoom'], baseMin: 35, bypass: 'Use HD Lama Rd / Gandhi Rd to skip Chowk Bazaar.' }
  ];

  // Beyond this distance a GPS fix is not on any road we track
  const MAX_GPS_DISTANCE_KM = 15;
  const TTL_DAYS_MS = 5 * 24 * 60 * 60 * 1000;

  let nodes = structuredClone(DEFAULT_NODES);
  let reports = [];
  let trips = [];
  let bundledRouteFeatures = [];
  let roadGeomCache = {};
  let segmentStats = {};
  let currentUser = null;
  let currentView = 'town';
  let statusFilter = 'all';
  let capturedGPS = null;
  let fogRiskHigh = false;
  let rainRiskHigh = false;
  let rainRiskMid = false;
  let map = null;
  let mapInitialized = false;
  let routesLayer = null;
  let markersLayer = null;
  let userLocationMarker = null;
  let driveWatchId = null;
  let lastSlowPromptAt = 0;

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatAgo(ts) {
    if (typeof ts !== 'number' || Number.isNaN(ts)) return 'Just now';
    const sec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
    if (sec < 60) return `${sec}s ago`;
    const min = Math.floor(sec / 60);
    if (min < 60) return `${min}m ago`;
    const hr = Math.floor(min / 60);
    return hr < 24 ? `${hr}h ago` : `${Math.floor(hr / 24)}d ago`;
  }

  function formatDuration(min) {
    const h = Math.floor(min / 60);
    const m = min % 60;
    return h > 0 ? `${h}h ${m}m` : `${m}m`;
  }

  function showToast(msg) {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => el.classList.remove('show'), 2600);
  }

  function getWorstStatus(nodeIds) {
    let worst = 'smooth';
    nodeIds.forEach((id) => {
      const n = nodes.find((x) => x.id === id);
      if (!n) return;
      if ((STATUS_META[n.status]?.rank || 0) > (STATUS_META[worst]?.rank || 0)) {
        worst = n.status;
      }
    });
    return worst;
  }

  function haversineKm(lat1, lng1, lat2, lng2) {
    const toRad = (v) => (v * Math.PI) / 180;
    const dLat = toRad(lat2 - lat1);
    const dLng = toRad(lng2 - lng1);
    const a = Math.sin(dLat / 2) ** 2 +
      Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
    return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  function findNearestNode(lat, lng) {
    let best = nodes[0];
    let bestDist = Infinity;
    nodes.forEach((n) => {
      const d = haversineKm(lat, lng, n.lat, n.lng);
      if (d < bestDist) { bestDist = d; best = n; }
    });
    return { node: best, distanceKm: bestDist };
  }

  // Smart fallback estimation when no recent community report exists (IST time-of-day + live fog/rain risk)
  function applySmartEstimates() {
    const istHour = Number(new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Kolkata',
      hour: 'numeric',
      hour12: false
    }).format(new Date()));

    const isMorningPeak = istHour >= 8 && istHour <= 10;
    const isSchoolRush = istHour >= 13 && istHour <= 15;
    const isEveningPeak = istHour >= 17 && istHour <= 19;
    const freshCutoff = Date.now() - 90 * 60 * 1000;

    nodes.forEach((node) => {
      // The newest report decides the status, whatever order cloud snapshots arrive in.
      // "Blocked" holds until cleared; other statuses fade after 90 minutes. A cleared block
      // still counts here so that it also retires older duplicate reports of the same block.
      const latestReport = reports
        .filter((r) => r.nodeId === node.id && STATUS_META[r.status] && (!r.resolved || r.status === 'blocked'))
        .reduce((best, r) => (!best || r.createdAt > best.createdAt ? r : best), null);
      if (latestReport && !latestReport.resolved &&
          (latestReport.status === 'blocked' || latestReport.createdAt >= freshCutoff)) {
        node.status = latestReport.status;
        node.source = 'Live report';
        return;
      }

      let est = 'smooth';
      let source = 'Clear';

      if ((isMorningPeak || isEveningPeak) && ['chowk-bazaar', 'clubside', 'kurseong'].includes(node.id)) {
        est = 'slow';
        source = 'Peak estimate';
      }
      if (isSchoolRush && ['chowk-bazaar', 'kakjhora', 'batasia-loop'].includes(node.id)) {
        est = 'slow';
        source = 'School rush est.';
      }
      if (fogRiskHigh && (Number(node.elevation) || 0) >= 2000) {
        est = node.id === 'ghoom' ? 'slow' : est;
        source = 'Fog risk';
      }
      if ((rainRiskHigh || rainRiskMid) && ['tindharia', 'sonada', 'ghoom', 'kurseong'].includes(node.id)) {
        if (est === 'smooth') est = 'slow';
        source = 'Wet road risk';
      }

      node.status = est;
      node.source = source;
    });
  }

  function isFreshWithin5Days(item) {
    const cutoff = Date.now() - TTL_DAYS_MS;
    return (Number(item?.createdAt) || 0) >= cutoff;
  }

  function loadCache() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed.reports)) reports = parsed.reports.filter(isFreshWithin5Days);
      if (Array.isArray(parsed.trips)) trips = parsed.trips.filter(isFreshWithin5Days);
    } catch {}
  }

  function saveCache() {
    try {
      reports = reports.filter(isFreshWithin5Days);
      trips = trips.filter(isFreshWithin5Days);
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        reports: reports.filter((r, i) => i < 40 || (r.status === 'blocked' && !r.resolved)),
        trips: trips.slice(0, 30)
      }));
    } catch {}
  }

  async function loadRoadGeometries() {
    try {
      const res = await fetch('./data/routes.geojson');
      if (!res.ok) return;
      const fc = await res.json();
      if (!Array.isArray(fc?.features)) return;
      bundledRouteFeatures = fc.features;
      fc.features.forEach((ft) => {
        const key = ft?.properties?.key;
        const coords = ft?.geometry?.coordinates;
        if (key && Array.isArray(coords) && coords.length >= 2) {
          roadGeomCache[key] = coords.map(([lng, lat]) => [lat, lng]);
          segmentStats[key] = {
            distanceKm: Number(ft.properties.distance_km) || 0
          };
        }
      });
      if (mapInitialized) renderMapOverlays();
      renderCorridors();
      window.darjeeling3D?.update3D(nodes, bundledRouteFeatures);
    } catch (err) {
      console.warn('Road geometry load skipped:', err?.message || err);
    }
  }

  function initMapOnce() {
    if (mapInitialized || typeof L === 'undefined') return;
    map = L.map('map', { zoomControl: false, attributionControl: false }).setView([27.030, 88.258], 13);
    L.control.zoom({ position: 'topleft' }).addTo(map);

    const street = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 18
    });
    const terrain = L.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', {
      maxZoom: 17
    });

    street.addTo(map);
    L.control.layers({ 'Street': street, 'Terrain': terrain }, null, { position: 'topleft' }).addTo(map);

    routesLayer = L.layerGroup().addTo(map);
    markersLayer = L.layerGroup().addTo(map);
    mapInitialized = true;
    renderMapOverlays();
  }

  function renderMapOverlays() {
    if (!map || !routesLayer || !markersLayer) return;
    routesLayer.clearLayers();
    markersLayer.clearLayers();

    // Real curved road overlays ONLY (zero straight point-to-point lines)
    const seen = new Set();
    const segs = [];
    CORRIDORS.forEach((c) => {
      for (let i = 0; i < c.nodeIds.length - 1; i++) {
        const a = nodes.find((n) => n.id === c.nodeIds[i]);
        const b = nodes.find((n) => n.id === c.nodeIds[i + 1]);
        if (!a || !b) continue;
        const key = `${a.id}__${b.id}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const geom = roadGeomCache[key];
        if (!Array.isArray(geom) || geom.length < 2) continue;
        const status = getWorstStatus([a.id, b.id]);
        segs.push({ a, b, geom, status, rank: STATUS_META[status]?.rank || 1 });
      }
    });

    segs.sort((x, y) => x.rank - y.rank);
    segs.forEach(({ a, b, geom, status }) => {
      const meta = STATUS_META[status] || STATUS_META.smooth;
      L.polyline(geom, {
        color: '#ffffff',
        weight: 9,
        opacity: 0.88,
        lineCap: 'round',
        lineJoin: 'round',
        interactive: false
      }).addTo(routesLayer);

      L.polyline(geom, {
        color: meta.color,
        weight: 5.5,
        opacity: 0.94,
        lineCap: 'round',
        lineJoin: 'round',
        dashArray: status === 'blocked' ? '8, 7' : null
      })
        .bindTooltip(`${a.name} ↔ ${b.name} · ${meta.label}`, { sticky: true })
        .addTo(routesLayer);
    });

    // Live GPS-pinned traffic halos from active reports
    reports.forEach((r) => {
      if (r.resolved || typeof r.lat !== 'number' || typeof r.lng !== 'number') return;
      const meta = STATUS_META[r.status] || STATUS_META.smooth;
      L.circle([r.lat, r.lng], {
        radius: r.status === 'blocked' ? 140 : r.status === 'jam' ? 110 : 75,
        color: meta.color,
        fillColor: meta.color,
        fillOpacity: 0.28,
        weight: 2
      }).addTo(routesLayer);

      L.circleMarker([r.lat, r.lng], {
        radius: 6,
        color: '#ffffff',
        fillColor: meta.color,
        fillOpacity: 1,
        weight: 2
      })
        .bindPopup(`<strong>${esc(meta.label)}</strong><br>${esc(r.note || r.nodeName)}`)
        .addTo(markersLayer);
    });

    const visible = currentView === 'all' ? nodes : nodes.filter((n) => n.view === currentView);
    visible.forEach((node) => {
      const meta = STATUS_META[node.status] || STATUS_META.smooth;
      const icon = L.divIcon({
        className: '',
        html: `<div class="pulse-marker ${meta.alert ? 'pulse-alert' : ''}" style="width:24px;height:24px;background:${meta.color};"><span style="width:7px;height:7px;border-radius:999px;background:#fff;"></span></div>`,
        iconSize: [24, 24],
        iconAnchor: [12, 12]
      });
      L.marker([node.lat, node.lng], { icon })
        .bindTooltip(`${node.name} · ${meta.label}`, { direction: 'top', offset: [0, -10] })
        .on('click', () => openNodeDetail(node.id))
        .addTo(markersLayer);
    });
  }

  function renderSummary() {
    const smooth = nodes.filter((n) => n.status === 'smooth').length;
    const slow = nodes.filter((n) => n.status === 'slow' || n.status === 'jam').length;
    const blocked = nodes.filter((n) => n.status === 'blocked').length;

    document.getElementById('w-smooth').textContent = smooth;
    document.getElementById('w-slow').textContent = slow;
    document.getElementById('w-blocked').textContent = blocked;

    // Live Traffic Load % weighted by junction severity across the hill network
    const weightMap = { smooth: 12, slow: 52, jam: 82, blocked: 100 };
    const totalW = nodes.reduce((acc, n) => acc + (weightMap[n.status] ?? 15), 0);
    const loadPct = nodes.length ? Math.round(totalW / nodes.length) : 0;
    const loadEl = document.getElementById('w-load');
    if (loadEl) loadEl.textContent = `${loadPct}%`;

    const hotspot = [...nodes].sort((a, b) => (STATUS_META[b.status]?.rank || 0) - (STATUS_META[a.status]?.rank || 0))[0];
    const nextEl = document.getElementById('welcome-next');
    if (nextEl && hotspot) {
      nextEl.textContent = `NH-110 Hills · Watch: ${hotspot.name}`;
    }

    const sumEl = document.getElementById('welcome-summary');
    const liveRow = sumEl?.closest('.welcome-live-row');
    const liveDot = liveRow?.querySelector('.live-dot');
    if (sumEl) {
      if (blocked > 0) {
        sumEl.textContent = `${blocked} blocked`;
        if (liveRow) liveRow.className = 'welcome-live-row is-blocked';
        if (liveDot) liveDot.className = 'live-dot blocked';
      } else if (slow > 0) {
        sumEl.textContent = `${slow} slow / jam`;
        if (liveRow) liveRow.className = 'welcome-live-row is-slow';
        if (liveDot) liveDot.className = 'live-dot slow';
      } else {
        sumEl.textContent = 'Smooth flow';
        if (liveRow) liveRow.className = 'welcome-live-row';
        if (liveDot) liveDot.className = 'live-dot';
      }
    }

    const activeCount = reports.filter((r) => !r.resolved).length + trips.filter((t) => (t.endTime || 0) >= Date.now() - 2 * 3600000).length;
    const badge = document.getElementById('drawer-count');
    if (badge) badge.textContent = activeCount;
  }

  function getCorridorMetrics(corridor) {
    let distKm = 0;
    for (let i = 0; i < corridor.nodeIds.length - 1; i++) {
      const st = segmentStats[`${corridor.nodeIds[i]}__${corridor.nodeIds[i + 1]}`];
      if (st) distKm += st.distanceKm;
    }
    return {
      distanceKm: distKm > 0 ? Math.round(distKm * 10) / 10 : null,
      // Routing-engine durations assume free-flow speeds far too fast for hill roads
      baseMin: corridor.baseMin
    };
  }

  function renderCorridors() {
    const el = document.getElementById('corridor-list');
    if (!el) return;
    el.innerHTML = CORRIDORS.map((c) => {
      const worst = getWorstStatus(c.nodeIds);
      const meta = STATUS_META[worst] || STATUS_META.smooth;
      const metrics = getCorridorMetrics(c);
      const eta = formatDuration(metrics.baseMin + meta.delayMin);
      const distTxt = metrics.distanceKm ? `${metrics.distanceKm} km · ` : '';
      const delayTxt = meta.delayMin > 0 ? `+${meta.delayMin}m` : 'On time';
      return `
        <article class="corridor-card" data-corridor="${esc(c.id)}">
          <div class="corridor-top">
            <h3 class="corridor-name">${esc(c.name)}</h3>
            <span class="badge ${meta.badgeClass}">${esc(meta.label)}</span>
          </div>
          <p class="corridor-meta"><strong>${esc(eta)}</strong> (${esc(delayTxt)}) · ${esc(distTxt)}${esc(c.bypass)}</p>
        </article>
      `;
    }).join('');

    el.querySelectorAll('.corridor-card').forEach((card) => {
      card.addEventListener('click', () => {
        const c = CORRIDORS.find((x) => x.id === card.dataset.corridor);
        if (!c || !map) return;
        const pts = c.nodeIds.map((id) => nodes.find((n) => n.id === id)).filter(Boolean).map((n) => [n.lat, n.lng]);
        if (pts.length) {
          switchMapView('all', false);
          map.fitBounds(pts, { padding: [36, 36] });
          document.getElementById('info-drawer')?.classList.remove('open');
        }
      });
    });
  }

  function formatTripClock(ts) {
    if (!ts || Number.isNaN(ts)) return '--:--';
    const d = new Date(ts);
    const sameDay = d.toDateString() === new Date().toDateString();
    const time = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    return sameDay ? time : `${d.toLocaleDateString([], { month: 'short', day: 'numeric' })} ${time}`;
  }

  function formatDaysLeft(createdAt) {
    const remainingMs = Math.max(0, (createdAt + TTL_DAYS_MS) - Date.now());
    const days = Math.ceil(remainingMs / (24 * 60 * 60 * 1000));
    return days <= 1 ? '<1d left' : `${days}d left`;
  }

  function renderTrips() {
    const el = document.getElementById('trips-list');
    if (!el) return;
    const active = trips.filter(isFreshWithin5Days);
    if (active.length === 0) {
      el.innerHTML = '<div class="empty-state" style="padding:14px;border:1px dashed var(--border-strong);border-radius:12px;">No travel routes logged yet. Share your start &amp; tentative arrival time to help others pass smoothly.</div>';
      return;
    }

    el.innerHTML = active.map((t) => {
      const meta = STATUS_META[t.status] || STATUS_META.smooth;
      const durMin = Math.max(1, Math.round(((t.endTime || 0) - (t.startTime || 0)) / 60000));
      const canDelete = currentUser?.uid && t.authorUid === currentUser.uid && t.docId;
      return `
        <article class="corridor-card" style="cursor:default;">
          <div class="corridor-top">
            <h3 class="corridor-name">${esc(t.fromName)} → ${esc(t.toName)}</h3>
            <span class="badge ${meta.badgeClass}">${esc(meta.label)}</span>
          </div>
          <p class="corridor-meta">
            <strong>${esc(formatTripClock(t.startTime))}</strong> → <strong>${esc(formatTripClock(t.endTime))}</strong> · ${esc(formatDuration(durMin))}
          </p>
          ${t.note ? `<p class="corridor-meta" style="color:var(--text);">${esc(t.note)}</p>` : ''}
          <div style="display:flex;justify-content:space-between;align-items:center;margin-top:6px;font-size:10.5px;color:var(--text-faint);">
            <span>${esc(t.authorName || 'Traveler')} · Auto-deletes (${esc(formatDaysLeft(t.createdAt || Date.now()))})</span>
            ${canDelete ? `<button class="link-btn" style="color:var(--blocked);" type="button" data-del-trip="${esc(t.docId)}">Delete</button>` : ''}
          </div>
        </article>
      `;
    }).join('');

    el.querySelectorAll('[data-del-trip]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const docId = btn.dataset.delTrip;
        if (!window.darjeelingFirebase || !docId) return;
        try {
          await window.darjeelingFirebase.deleteTripLog(docId);
          showToast('Trip removed.');
        } catch (err) {
          handleAuthError(err);
        }
      });
    });
  }

  function renderFeed() {
    const container = document.getElementById('feed-list');
    if (!container) return;

    const list = statusFilter === 'all'
      ? reports
      : reports.filter((r) => r.status === statusFilter);

    if (list.length === 0) {
      container.innerHTML = '<div class="empty-state">No recent reports yet. Conditions above use live weather &amp; hill rush estimates.</div>';
      return;
    }

    container.innerHTML = list.map((r) => {
      const meta = STATUS_META[r.status] || STATUS_META.smooth;
      const hazard = r.hazard ? `<span class="badge badge-hazard">${esc(r.hazard)}</span>` : '';
      return `
        <div class="feed-item ${r.resolved ? 'resolved' : ''}">
          <div class="feed-main">
            <div class="feed-top">
              <span class="badge ${meta.badgeClass}">${esc(meta.label)}</span>
              ${hazard}
              <span class="feed-node">${esc(r.nodeName)}</span>
              <span class="feed-time">· ${esc(formatAgo(r.createdAt))}</span>
            </div>
            <p class="feed-note">${esc(r.note || 'Road status updated.')}</p>
            ${typeof r.lat === 'number' ? `<button class="link-btn" type="button" data-focus="${esc(r.docId || r.id)}">View GPS spot</button>` : ''}
          </div>
          <div class="feed-actions">
            <button class="btn btn-soft btn-sm" type="button" data-confirm="${esc(r.docId || r.id)}">👍 ${Number(r.votes) || 0}</button>
            <button class="btn btn-soft btn-sm" type="button" data-clear="${esc(r.docId || r.id)}">${r.resolved ? 'Reopen' : 'Clear'}</button>
          </div>
        </div>
      `;
    }).join('');

    container.querySelectorAll('[data-confirm]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const key = btn.dataset.confirm;
        const item = reports.find((r) => String(r.docId || r.id) === key);
        if (!item) return;
        if (window.darjeelingFirebase && item.docId) {
          try {
            await window.darjeelingFirebase.confirmReport(item.docId);
            showToast('Confirmed live.');
          } catch (err) {
            handleAuthError(err);
          }
        } else {
          item.votes = (Number(item.votes) || 0) + 1;
          saveCache();
          renderFeed();
          showToast('Confirmed.');
        }
      });
    });

    container.querySelectorAll('[data-clear]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const key = btn.dataset.clear;
        const item = reports.find((r) => String(r.docId || r.id) === key);
        if (!item) return;
        const next = !item.resolved;
        if (window.darjeelingFirebase && item.docId) {
          try {
            await window.darjeelingFirebase.toggleResolveReport(item.docId, next, item.nodeId);
            showToast(next ? 'Marked road clear.' : 'Reopened.');
          } catch (err) {
            handleAuthError(err);
          }
        } else {
          item.resolved = next;
          saveCache();
          renderAll();
        }
      });
    });

    container.querySelectorAll('[data-focus]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.focus;
        const item = reports.find((r) => String(r.docId || r.id) === key);
        if (!item || !map || typeof item.lat !== 'number') return;
        map.setView([item.lat, item.lng], 15, { animate: true });
        document.getElementById('info-drawer')?.classList.remove('open');
      });
    });
  }

  function renderAll() {
    applySmartEstimates();
    renderSummary();
    renderCorridors();
    renderTrips();
    renderFeed();
    renderMapOverlays();
    window.darjeeling3D?.update3D(nodes, bundledRouteFeatures);
  }

  async function fetchWeather() {
    try {
      const [darjRes, kursRes] = await Promise.all([
        fetch('https://api.open-meteo.com/v1/forecast?latitude=27.041&longitude=88.266&current=temperature_2m,relative_humidity_2m,precipitation,weather_code'),
        fetch('https://api.open-meteo.com/v1/forecast?latitude=26.882&longitude=88.279&current=precipitation,weather_code').catch(() => null)
      ]);
      if (!darjRes.ok) return;
      const data = await darjRes.json();
      const c = data.current || {};
      const temp = typeof c.temperature_2m === 'number' ? `${Math.round(c.temperature_2m)}°C` : '--°C';
      const rain = Number(c.precipitation) || 0;
      const hum = Number(c.relative_humidity_2m) || 0;
      const code = Number(c.weather_code) || 0;

      rainRiskHigh = rain > 0.5 || (code >= 51 && code <= 99);
      fogRiskHigh = !rainRiskHigh && (hum >= 86 || code === 45 || code === 48);

      if (kursRes && kursRes.ok) {
        const kd = await kursRes.json();
        const kc = kd.current || {};
        rainRiskMid = (Number(kc.precipitation) || 0) > 0.5 || ((Number(kc.weather_code) || 0) >= 51 && (Number(kc.weather_code) || 0) <= 99);
      }

      const icon = rainRiskHigh ? '🌧' : fogRiskHigh ? '🌫' : '🌤';
      const riskText = rainRiskHigh ? 'Wet' : fogRiskHigh ? 'Fog Risk' : 'Clear';
      const riskCls = rainRiskHigh ? 'risk-rain' : fogRiskHigh ? 'risk-fog' : 'risk-clear';

      document.getElementById('weather-icon').textContent = icon;
      document.getElementById('weather-temp').textContent = temp;
      document.getElementById('welcome-weather-icon').textContent = icon;
      document.getElementById('welcome-weather-temp').textContent = temp;
      const riskEl = document.getElementById('weather-risk');
      riskEl.textContent = riskText;
      riskEl.className = `weather-risk ${riskCls}`;

      window.darjeeling3D?.setFogVisible(fogRiskHigh || rainRiskHigh);
      renderAll();
    } catch {}
  }

  function enterApp() {
    document.body.classList.remove('state-welcome');
    document.body.classList.add('state-app');
    window.darjeeling3D?.setPaused(true);
    initMapOnce();
    setTimeout(() => map?.invalidateSize({ animate: false }), 160);
  }

  function backToWelcome() {
    document.body.classList.remove('state-app');
    document.body.classList.add('state-welcome');
    window.darjeeling3D?.setPaused(false);
    window.darjeeling3D?.resize();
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
    document.getElementById('node-detail')?.classList.remove('open');
    renderMapOverlays();
  }

  function openNodeDetail(nodeId) {
    const node = nodes.find((n) => n.id === nodeId);
    if (!node) return;
    const meta = STATUS_META[node.status] || STATUS_META.smooth;
    const badge = document.getElementById('detail-badge');
    badge.textContent = meta.label;
    badge.className = `badge ${meta.badgeClass}`;
    document.getElementById('detail-source').textContent = node.source || 'Clear';
    document.getElementById('detail-name').textContent = node.name;
    document.getElementById('detail-meta').textContent = `${node.elevation || '—'} m elevation`;
    document.getElementById('detail-alt').textContent = node.alt || '';
    document.getElementById('btn-detail-report').onclick = () => openReportModal(node.id);
    document.getElementById('node-detail').classList.add('open');
  }

  function openReportModal(selectedId, presetGPS = null) {
    const select = document.getElementById('report-node');
    const placeholder = `<option value="" disabled ${selectedId ? '' : 'selected'}>Choose a junction…</option>`;
    select.innerHTML = placeholder + nodes.map((n) =>
      `<option value="${esc(n.id)}" ${n.id === selectedId ? 'selected' : ''}>${esc(n.name)}</option>`
    ).join('');
    capturedGPS = presetGPS;
    const statusEl = document.getElementById('gps-status-text');
    const btn = document.getElementById('btn-capture-gps');
    if (presetGPS) {
      statusEl.textContent = `Pinned: ${presetGPS.lat.toFixed(4)}, ${presetGPS.lng.toFixed(4)}`;
      btn.textContent = '✓ Ready';
    } else {
      statusEl.textContent = 'Optional — pin the exact spot of the jam';
      btn.textContent = 'Use GPS';
    }
    // Condition must be an explicit choice, never a leftover or default "Clear"
    document.querySelectorAll('input[name="status"]').forEach((i) => { i.checked = false; });
    document.getElementById('report-hazard').value = '';
    document.querySelectorAll('.hchip').forEach((c) => c.classList.remove('active'));
    document.getElementById('report-modal').classList.add('open');
  }

  function pinUserLocation(lat, lng) {
    if (!map) return;
    if (userLocationMarker) map.removeLayer(userLocationMarker);
    userLocationMarker = L.circleMarker([lat, lng], {
      radius: 8,
      color: '#15658c',
      fillColor: '#38bdf8',
      fillOpacity: 0.95,
      weight: 3
    }).addTo(map).bindPopup('You are here');
    map.setView([lat, lng], 14, { animate: true });
  }

  function captureGPS() {
    const statusEl = document.getElementById('gps-status-text');
    const btn = document.getElementById('btn-capture-gps');
    if (!navigator.geolocation) {
      statusEl.textContent = 'GPS unavailable on this device.';
      return;
    }
    statusEl.textContent = 'Locating…';
    btn.disabled = true;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const gps = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        const nearest = findNearestNode(gps.lat, gps.lng);
        if (nearest.distanceKm > MAX_GPS_DISTANCE_KM) {
          capturedGPS = null;
          btn.disabled = false;
          btn.textContent = 'Retry';
          statusEl.textContent = `You are ${Math.round(nearest.distanceKm)} km from the nearest tracked road — pick a junction.`;
          return;
        }
        capturedGPS = gps;
        if (nearest.node) document.getElementById('report-node').value = nearest.node.id;
        statusEl.textContent = `Pinned near ${nearest.node?.name || 'your spot'}`;
        btn.disabled = false;
        btn.textContent = '✓ Ready';
        pinUserLocation(capturedGPS.lat, capturedGPS.lng);
      },
      () => {
        btn.disabled = false;
        btn.textContent = 'Retry';
        statusEl.textContent = 'Location permission denied.';
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  }

  function reportAtGPS() {
    enterApp();
    if (!navigator.geolocation) {
      openReportModal();
      return;
    }
    showToast('Reading live GPS…');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const gps = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        const nearest = findNearestNode(gps.lat, gps.lng);
        if (nearest.distanceKm > MAX_GPS_DISTANCE_KM) {
          showToast('You are outside the tracked area — pick a junction.');
          openReportModal();
          return;
        }
        pinUserLocation(gps.lat, gps.lng);
        openReportModal(nearest.node?.id, gps);
      },
      () => {
        showToast('GPS unavailable — pick a junction.');
        openReportModal();
      },
      { enableHighAccuracy: true, timeout: 9000 }
    );
  }

  function toggleDriveGPS() {
    const btn = document.getElementById('btn-live-drive');
    if (driveWatchId !== null) {
      navigator.geolocation?.clearWatch(driveWatchId);
      driveWatchId = null;
      btn.classList.remove('active');
      btn.setAttribute('aria-pressed', 'false');
      btn.setAttribute('title', 'Toggle live GPS tracking');
      btn.setAttribute('aria-label', 'Toggle live GPS tracking');
      showToast('Live GPS paused.');
      return;
    }
    if (!navigator.geolocation) {
      showToast('GPS not supported on this browser.');
      return;
    }
    btn.classList.add('active');
    btn.setAttribute('aria-pressed', 'true');
    btn.setAttribute('title', 'GPS live — tap to pause');
    btn.setAttribute('aria-label', 'GPS live — tap to pause');
    showToast('Tracking your live position & speed.');

    driveWatchId = navigator.geolocation.watchPosition(
      (pos) => {
        const { latitude: lat, longitude: lng, speed } = pos.coords;
        pinUserLocation(lat, lng);
        // Passive jam nudge if moving slowly (< 8 km/h) on the road
        if (typeof speed === 'number' && speed > 0.3 && speed < 2.2) {
          if (Date.now() - lastSlowPromptAt > 180000) {
            lastSlowPromptAt = Date.now();
            const nearest = findNearestNode(lat, lng);
            showToast(`Slow traffic near ${nearest.node?.name || 'you'} — tap Report Jam if stuck.`);
          }
        }
      },
      () => {
        btn.classList.remove('active');
        btn.setAttribute('aria-pressed', 'false');
        btn.setAttribute('title', 'Toggle live GPS tracking');
        btn.setAttribute('aria-label', 'Toggle live GPS tracking');
        driveWatchId = null;
        showToast('Location permission needed for live GPS.');
      },
      { enableHighAccuracy: true, maximumAge: 5000 }
    );
  }

  function updateAuthUI() {
    const label = document.getElementById('auth-label');
    const avatar = document.getElementById('auth-avatar');
    if (currentUser?.name) {
      label.textContent = currentUser.name.split(' ')[0];
      avatar.textContent = currentUser.name.charAt(0).toUpperCase();
      avatar.hidden = false;
    } else {
      label.textContent = 'Sign in';
      avatar.hidden = true;
    }
  }

  function handleAuthError(err) {
    const errEl = document.getElementById('auth-error');
    const linkEl = document.getElementById('auth-browser-link');
    document.getElementById('auth-modal')?.classList.add('open');
    if (errEl) {
      errEl.style.display = 'block';
      errEl.textContent = err?.code === 'auth/unauthorized-domain'
        ? 'Domain is authorizing — please reload in a moment.'
        : err?.message || 'Sign-in cancelled or blocked.';
    }
    if (linkEl && err?.needsBrowserLink) {
      linkEl.style.display = 'inline-flex';
      linkEl.href = err.standaloneUrl || window.location.href;
    }
  }

  function bindEvents() {
    document.getElementById('btn-enter-app').addEventListener('click', enterApp);
    document.getElementById('btn-card-arrow')?.addEventListener('click', enterApp);
    document.getElementById('btn-welcome-gps').addEventListener('click', reportAtGPS);
    document.getElementById('btn-back-welcome').addEventListener('click', backToWelcome);

    document.getElementById('btn-share-app')?.addEventListener('click', async () => {
      const shareData = {
        title: 'Darjeeling Pulse',
        text: 'Live traffic, jam avoidance & GPS reporting for the Darjeeling hills.',
        url: 'https://djpulse.cloud.run'
      };
      if (navigator.share) {
        try {
          await navigator.share(shareData);
          return;
        } catch (err) {
          if (err?.name === 'AbortError') return;
        }
      }
      try {
        await navigator.clipboard.writeText(shareData.url);
        showToast('App link copied: djpulse.cloud.run');
      } catch {
        showToast(shareData.url);
      }
    });

    document.getElementById('btn-view-town').addEventListener('click', () => switchMapView('town'));
    document.getElementById('btn-view-district').addEventListener('click', () => switchMapView('district'));
    document.getElementById('btn-view-all').addEventListener('click', () => switchMapView('all'));
    document.getElementById('btn-live-drive').addEventListener('click', toggleDriveGPS);
    document.getElementById('btn-gps-report').addEventListener('click', reportAtGPS);

    const drawer = document.getElementById('info-drawer');
    document.getElementById('btn-toggle-drawer').addEventListener('click', () => drawer.classList.toggle('open'));
    document.getElementById('btn-close-drawer').addEventListener('click', () => drawer.classList.remove('open'));
    document.getElementById('btn-drawer-grab').addEventListener('click', () => drawer.classList.remove('open'));
    document.getElementById('btn-close-detail').addEventListener('click', () => document.getElementById('node-detail').classList.remove('open'));

    document.querySelectorAll('#status-filters .filter-pill').forEach((pill) => {
      pill.addEventListener('click', () => {
        statusFilter = pill.dataset.filter;
        document.querySelectorAll('#status-filters .filter-pill').forEach((p) => p.classList.toggle('active', p === pill));
        renderFeed();
      });
    });

    document.querySelectorAll('#hazard-chips .hchip').forEach((chip) => {
      chip.addEventListener('click', () => {
        const wasActive = chip.classList.contains('active');
        document.querySelectorAll('#hazard-chips .hchip').forEach((c) => c.classList.remove('active'));
        if (!wasActive) {
          chip.classList.add('active');
          document.getElementById('report-hazard').value = chip.dataset.hazard;
        } else {
          document.getElementById('report-hazard').value = '';
        }
      });
    });

    document.getElementById('btn-close-report').addEventListener('click', () => document.getElementById('report-modal').classList.remove('open'));
    document.getElementById('btn-capture-gps').addEventListener('click', captureGPS);

    document.getElementById('report-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const nodeId = document.getElementById('report-node').value;
      const status = document.querySelector('input[name="status"]:checked')?.value;
      const hazard = document.getElementById('report-hazard').value;
      const note = document.getElementById('report-note').value.trim();
      const node = nodes.find((n) => n.id === nodeId);
      if (!node || !STATUS_META[status]) {
        showToast('Choose a junction and a road condition.');
        return;
      }
      if (!navigator.onLine) {
        showToast('You are offline — reconnect to publish.');
        return;
      }

      const reportPayload = {
        nodeId: node.id,
        nodeName: node.name,
        status,
        hazard,
        note: note || `Marked ${STATUS_META[status].label}.`
      };
      if (capturedGPS) {
        reportPayload.lat = capturedGPS.lat;
        reportPayload.lng = capturedGPS.lng;
      }

      if (window.darjeelingFirebase) {
        try {
          await window.darjeelingFirebase.saveReportAndJunction(reportPayload, { ...node });
          document.getElementById('report-note').value = '';
          document.getElementById('report-modal').classList.remove('open');
          showToast(`Updated ${node.name} live.`);
          return;
        } catch (err) {
          handleAuthError(err);
          return;
        }
      }

      reports.unshift({
        id: Date.now(),
        ...reportPayload,
        author: currentUser?.name || 'Contributor',
        createdAt: Date.now(),
        votes: 1,
        resolved: false
      });
      saveCache();
      document.getElementById('report-note').value = '';
      document.getElementById('report-modal').classList.remove('open');
      renderAll();
      showToast(`Updated ${node.name}.`);
    });

    document.getElementById('btn-auth').addEventListener('click', async () => {
      if (currentUser && window.darjeelingFirebase) {
        await window.darjeelingFirebase.signOutUser();
        showToast('Signed out.');
      } else {
        document.getElementById('auth-error').style.display = 'none';
        document.getElementById('auth-browser-link').style.display = 'none';
        document.getElementById('auth-modal').classList.add('open');
      }
    });
    document.getElementById('btn-close-auth').addEventListener('click', () => document.getElementById('auth-modal').classList.remove('open'));
    document.getElementById('btn-google-signin').addEventListener('click', async () => {
      if (!window.darjeelingFirebase) return;
      try {
        const u = await window.darjeelingFirebase.signInWithGoogle();
        document.getElementById('auth-modal').classList.remove('open');
        showToast(`Signed in as ${u.displayName || u.email}`);
      } catch (err) {
        handleAuthError(err);
      }
    });

    // Travel Route Logging Modal
    const toLocalInput = (ms) => {
      const d = new Date(ms);
      const pad = (n) => String(n).padStart(2, '0');
      return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
    };

    const suggestTripEnd = () => {
      const fromNode = nodes.find((n) => n.id === document.getElementById('trip-from')?.value);
      const toNode = nodes.find((n) => n.id === document.getElementById('trip-to')?.value);
      const startVal = document.getElementById('trip-start')?.value;
      const startMs = startVal ? new Date(startVal).getTime() : Date.now();
      if (!fromNode || !toNode || Number.isNaN(startMs)) return;
      const airKm = haversineKm(fromNode.lat, fromNode.lng, toNode.lat, toNode.lng);
      const hillMin = Math.max(15, Math.round(airKm * 3.8));
      const worst = getWorstStatus([fromNode.id, toNode.id]);
      const delay = STATUS_META[worst]?.delayMin || 0;
      const endInput = document.getElementById('trip-end');
      if (endInput) endInput.value = toLocalInput(startMs + (hillMin + delay) * 60000);
    };

    document.getElementById('btn-open-trip')?.addEventListener('click', () => {
      const fromSel = document.getElementById('trip-from');
      const toSel = document.getElementById('trip-to');
      const opts = nodes.map((n) => `<option value="${esc(n.id)}">${esc(n.name)}</option>`).join('');
      if (fromSel) { fromSel.innerHTML = opts; fromSel.value = 'siliguri'; }
      if (toSel) { toSel.innerHTML = opts; toSel.value = 'hill-cart-darj'; }
      const startEl = document.getElementById('trip-start');
      if (startEl) startEl.value = toLocalInput(Date.now());
      suggestTripEnd();
      document.getElementById('trip-note').value = '';
      document.getElementById('trip-modal')?.classList.add('open');
    });

    document.getElementById('btn-close-trip')?.addEventListener('click', () => {
      document.getElementById('trip-modal')?.classList.remove('open');
    });
    document.getElementById('trip-from')?.addEventListener('change', suggestTripEnd);
    document.getElementById('trip-to')?.addEventListener('change', suggestTripEnd);
    document.getElementById('trip-start')?.addEventListener('change', suggestTripEnd);

    document.getElementById('trip-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fromNode = nodes.find((n) => n.id === document.getElementById('trip-from').value);
      const toNode = nodes.find((n) => n.id === document.getElementById('trip-to').value);
      if (!fromNode || !toNode || fromNode.id === toNode.id) {
        showToast('Pick two different junctions.');
        return;
      }
      const startTime = new Date(document.getElementById('trip-start').value).getTime();
      const endTime = new Date(document.getElementById('trip-end').value).getTime();
      if (Number.isNaN(startTime) || Number.isNaN(endTime) || endTime <= startTime) {
        showToast('Tentative end time must be after start time.');
        return;
      }
      if (endTime - startTime > 24 * 60 * 60 * 1000) {
        showToast('Trip duration must be 24 hours or less.');
        return;
      }
      if (!navigator.onLine) {
        showToast('You are offline — reconnect to share your trip.');
        return;
      }
      const status = document.querySelector('input[name="trip-status"]:checked')?.value || 'smooth';
      const note = document.getElementById('trip-note').value.trim();

      const payload = {
        fromId: fromNode.id,
        fromName: fromNode.name,
        toId: toNode.id,
        toName: toNode.name,
        startTime,
        endTime,
        status,
        note
      };

      if (window.darjeelingFirebase) {
        try {
          await window.darjeelingFirebase.saveTripLog(payload);
          document.getElementById('trip-modal')?.classList.remove('open');
          showToast('Travel route shared (auto-deletes in 5 days).');
          return;
        } catch (err) {
          handleAuthError(err);
          return;
        }
      }

      trips.unshift({
        id: Date.now(),
        ...payload,
        authorName: currentUser?.name || 'Traveler',
        createdAt: Date.now()
      });
      saveCache();
      document.getElementById('trip-modal')?.classList.remove('open');
      renderAll();
      showToast('Travel route logged (auto-deletes in 5 days).');
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        document.getElementById('report-modal').classList.remove('open');
        document.getElementById('trip-modal')?.classList.remove('open');
        document.getElementById('auth-modal').classList.remove('open');
        drawer.classList.remove('open');
      }
    });
  }

  function initFirebaseSync() {
    if (!window.darjeelingFirebase) return;
    window.darjeelingFirebase.initFirebase({
      onAuthChange: (user) => {
        currentUser = user ? { uid: user.uid, name: user.displayName || 'Contributor', email: user.email || '' } : null;
        updateAuthUI();
        renderTrips();
      },
      onJunctions: (cloudNodes) => {
        if (!Array.isArray(cloudNodes)) return;
        cloudNodes.forEach((cn) => {
          const existing = nodes.find((n) => n.id === cn.id);
          if (existing && STATUS_META[cn.status]) {
            existing.status = cn.status;
          }
        });
        renderAll();
      },
      onReports: (cloudReports) => {
        if (!Array.isArray(cloudReports)) return;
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
        saveCache();
        renderAll();
      },
      onTrips: (cloudTrips) => {
        if (!Array.isArray(cloudTrips)) return;
        trips = cloudTrips.map((t) => ({
          ...t,
          createdAt: t.createdAt || Date.now()
        }));
        saveCache();
        renderAll();
      }
    });
  }

  function initWelcome3D() {
    try {
      window.darjeeling3D?.init3D({ nodes, routes: bundledRouteFeatures });
    } catch (err) {
      // No WebGL: the 3D backdrop is decorative, so live traffic must carry on without it
      console.warn('3D welcome scene unavailable:', err?.message || err);
      const hint = document.querySelector('.welcome-hint');
      if (hint) hint.style.display = 'none';
    }
  }

  function initPWAInstall() {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('./sw.js?v=16').catch(() => {});
    }

    const banner = document.getElementById('install-banner');
    const sub = document.getElementById('install-subtitle');
    const btnNow = document.getElementById('btn-install-now');
    const btnDismiss = document.getElementById('btn-install-dismiss');

    const btnOpen = document.getElementById('btn-open-install');
    const btnDrawerOpen = document.getElementById('btn-drawer-install');
    const modal = document.getElementById('install-modal');
    const btnCloseModal = document.getElementById('btn-close-install');
    const btnModalNative = document.getElementById('btn-modal-native-install');
    const tabs = modal ? Array.from(modal.querySelectorAll('.install-tab')) : [];
    const panels = modal ? Array.from(modal.querySelectorAll('.install-panel')) : [];

    const isStandalone =
      window.matchMedia?.('(display-mode: standalone)').matches ||
      window.navigator.standalone === true;

    if (isStandalone) {
      if (btnOpen) btnOpen.style.display = 'none';
      if (btnDrawerOpen) btnDrawerOpen.style.display = 'none';
      return;
    }

    const ua = navigator.userAgent || '';
    const isIOS = /iPhone|iPad|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const isAndroid = /Android/i.test(ua);
    const isSafari = /Safari/i.test(ua) && !/CriOS|FxiOS|OPiOS|EdgiOS/i.test(ua);
    const detectedPlatform = isIOS ? 'ios' : (isAndroid ? 'android' : 'desktop');

    let deferredPrompt = null;

    function selectPlatform(platform) {
      tabs.forEach((t) => {
        const active = t.dataset.platform === platform;
        t.classList.toggle('active', active);
        t.setAttribute('aria-selected', String(active));
      });
      panels.forEach((p) => {
        p.classList.toggle('active', p.dataset.platform === platform);
      });
    }

    selectPlatform(detectedPlatform);
    tabs.forEach((t) => {
      t.addEventListener('click', () => selectPlatform(t.dataset.platform));
    });

    async function triggerNativePrompt() {
      if (!deferredPrompt) return false;
      deferredPrompt.prompt();
      try {
        await deferredPrompt.userChoice;
      } catch {}
      deferredPrompt = null;
      banner?.classList.remove('open');
      if (btnModalNative) btnModalNative.style.display = 'none';
      return true;
    }

    function openInstallModal() {
      if (!modal) return;
      selectPlatform(detectedPlatform);
      if (btnModalNative) {
        btnModalNative.style.display = deferredPrompt ? 'inline-flex' : 'none';
      }
      modal.classList.add('open');
    }

    function handleInstallClick() {
      if (deferredPrompt) {
        triggerNativePrompt();
        return;
      }
      openInstallModal();
    }

    btnOpen?.addEventListener('click', handleInstallClick);
    btnDrawerOpen?.addEventListener('click', handleInstallClick);
    btnCloseModal?.addEventListener('click', () => modal?.classList.remove('open'));
    modal?.addEventListener('click', (e) => {
      if (e.target === modal) modal.classList.remove('open');
    });
    btnModalNative?.addEventListener('click', async () => {
      await triggerNativePrompt();
      modal?.classList.remove('open');
    });

    const dismissedAt = Number(localStorage.getItem('pulse_install_dismissed_at') || 0);
    const bannerAllowed = Date.now() - dismissedAt >= 7 * 24 * 60 * 60 * 1000;

    btnDismiss?.addEventListener('click', () => {
      banner?.classList.remove('open');
      try { localStorage.setItem('pulse_install_dismissed_at', String(Date.now())); } catch {}
    });

    btnNow?.addEventListener('click', async () => {
      const used = await triggerNativePrompt();
      if (!used) {
        banner?.classList.remove('open');
        openInstallModal();
      }
    });

    // Android, Chrome, Edge, Chromebook & Desktop native install prompt
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      deferredPrompt = e;
      if (btnModalNative) btnModalNative.style.display = 'inline-flex';
      if (banner && bannerAllowed) {
        if (sub) sub.textContent = 'Install for instant, full-screen traffic access.';
        if (btnNow) btnNow.style.display = 'inline-flex';
        banner.classList.add('open');
      }
    });

    window.addEventListener('appinstalled', () => {
      banner?.classList.remove('open');
      modal?.classList.remove('open');
      if (btnOpen) btnOpen.style.display = 'none';
      if (btnDrawerOpen) btnDrawerOpen.style.display = 'none';
      deferredPrompt = null;
      showToast('PULSE installed on your device.');
    });

    // Apple iOS Safari guidance (iOS does not fire beforeinstallprompt)
    if (isIOS && isSafari && banner && bannerAllowed) {
      setTimeout(() => {
        if (deferredPrompt) return;
        if (sub) sub.textContent = 'Tap Share → Add to Home Screen to install.';
        if (btnNow) btnNow.style.display = 'none';
        banner.classList.add('open');
      }, 1200);
    }
  }

  function init() {
    loadCache();
    updateAuthUI();
    renderAll();
    fetchWeather();
    bindEvents();
    loadRoadGeometries();
    initPWAInstall();

    if (window.darjeeling3D) initWelcome3D();
    else window.addEventListener('load', initWelcome3D, { once: true });

    if (window.darjeelingFirebase) initFirebaseSync();
    else window.addEventListener('load', initFirebaseSync, { once: true });

    setInterval(renderFeed, 20000);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
