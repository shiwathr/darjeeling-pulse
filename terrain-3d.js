import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const STATUS_HEX = {
  smooth: 0x0f7652,
  slow: 0xb4690e,
  jam: 0xc94e16,
  blocked: 0xbe2626
};

const STATUS_LABEL = {
  smooth: 'Smooth',
  slow: 'Slow',
  jam: 'Heavy Jam',
  blocked: 'Blocked / Fog'
};

// Geographic bounding box covering Siliguri -> Darjeeling -> Mirik -> Lebong
const BOUNDS = {
  minLat: 26.69,
  maxLat: 27.10,
  minLng: 88.12,
  maxLng: 88.44
};

const WORLD_W = 28;
const WORLD_D = 32;
const MAX_H = 7.4;

let scene = null;
let camera = null;
let renderer = null;
let controls = null;
let roadsGroup = null;
let pinsGroup = null;
let fogGroup = null;
let raycaster = null;
let pointer = null;
let initialized = false;
let animId = null;
let autoRotate = true;
let showFog = true;
let cachedNodes = [];
let cachedRoutes = [];
let pinMeshes = [];
let onSelectNodeCb = null;

function geoToWorld(lat, lng) {
  const x = ((lng - BOUNDS.minLng) / (BOUNDS.maxLng - BOUNDS.minLng) - 0.5) * WORLD_W;
  const z = (0.5 - (lat - BOUNDS.minLat) / (BOUNDS.maxLat - BOUNDS.minLat)) * WORLD_D;
  return { x, z };
}

// Smooth IDW elevation interpolated from real Darjeeling corridor stations + gentle ridge shaping
function sampleElevationMeters(lat, lng, nodes) {
  let num = 0;
  let den = 0;
  for (const n of nodes) {
    if (!n || typeof n.lat !== 'number' || typeof n.lng !== 'number') continue;
    const elev = Number(n.elevation) || 1600;
    const dLat = lat - n.lat;
    const dLng = lng - n.lng;
    const dist2 = dLat * dLat + dLng * dLng + 0.00018;
    const w = 1 / (dist2 * dist2);
    num += elev * w;
    den += w;
  }
  const base = den > 0 ? num / den : 1200;
  // Subtle natural Himalayan ridge micro-relief
  const ridge = Math.sin(lat * 42) * Math.cos(lng * 38) * 95 + Math.sin(lat * 88 + lng * 60) * 35;
  return Math.max(80, Math.min(2650, base + ridge));
}

function elevToY(meters) {
  return ((meters - 80) / 2570) * MAX_H;
}

function buildTerrainMesh(nodes) {
  const segX = 84;
  const segZ = 84;
  const geom = new THREE.PlaneGeometry(WORLD_W, WORLD_D, segX, segZ);
  geom.rotateX(-Math.PI / 2);

  const pos = geom.attributes.position;
  const colors = [];
  const cPlain = new THREE.Color(0xdbe3d4);
  const cTea = new THREE.Color(0x9fb89b);
  const cRidge = new THREE.Color(0x4c7356);
  const cPeak = new THREE.Color(0x284e35);
  const tmp = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const lng = BOUNDS.minLng + (x / WORLD_W + 0.5) * (BOUNDS.maxLng - BOUNDS.minLng);
    const lat = BOUNDS.minLat + (0.5 - z / WORLD_D) * (BOUNDS.maxLat - BOUNDS.minLat);
    const meters = sampleElevationMeters(lat, lng, nodes);
    const y = elevToY(meters);
    pos.setY(i, y);

    const t = Math.max(0, Math.min(1, (meters - 120) / 2200));
    if (t < 0.35) tmp.lerpColors(cPlain, cTea, t / 0.35);
    else if (t < 0.72) tmp.lerpColors(cTea, cRidge, (t - 0.35) / 0.37);
    else tmp.lerpColors(cRidge, cPeak, (t - 0.72) / 0.28);
    colors.push(tmp.r, tmp.g, tmp.b);
  }

  geom.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geom.computeVertexNormals();

  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.92,
    metalness: 0.02,
    flatShading: false
  });
  const mesh = new THREE.Mesh(geom, mat);
  mesh.receiveShadow = true;
  scene.add(mesh);

  // Subtle topographic wireframe overlay
  const wireMat = new THREE.MeshBasicMaterial({
    color: 0x174a2c,
    wireframe: true,
    transparent: true,
    opacity: 0.045
  });
  const wire = new THREE.Mesh(geom, wireMat);
  wire.position.y = 0.015;
  scene.add(wire);

  // Solid base skirt plinth for a crisp editorial relief-model look
  const skirtMat = new THREE.MeshStandardMaterial({
    color: 0xd5dcd0,
    roughness: 0.96,
    metalness: 0.0
  });
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(WORLD_W, 0.8, WORLD_D), skirtMat);
  plinth.position.y = -0.4;
  scene.add(plinth);
}

function buildFogLayer(nodes) {
  if (!fogGroup) return;
  while (fogGroup.children.length) fogGroup.remove(fogGroup.children[0]);

  const ghoom = nodes.find((n) => n.id === 'ghoom') || { lat: 27.0086, lng: 88.2471 };
  const p = geoToWorld(ghoom.lat, ghoom.lng);
  const baseY = elevToY(2250) + 0.55;

  const mistMat = new THREE.MeshStandardMaterial({
    color: 0xf4f7f5,
    transparent: true,
    opacity: 0.34,
    roughness: 1.0,
    depthWrite: false
  });

  const offsets = [
    [0, 0, 2.8, 0.45, 2.2],
    [-1.9, 0.15, 2.2, 0.4, 1.8],
    [1.8, -0.1, 2.1, 0.38, 1.9],
    [-0.5, 0.28, 3.2, 0.35, 2.6],
    [2.6, 0.22, 1.8, 0.32, 1.6]
  ];
  offsets.forEach(([ox, oy, rx, ry, rz]) => {
    const puff = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), mistMat);
    puff.scale.set(rx, ry, rz);
    puff.position.set(p.x + ox, baseY + oy, p.z + (ox * 0.4));
    fogGroup.add(puff);
  });

  fogGroup.visible = showFog;
}

function getWorstStatus(a, b) {
  const rank = { smooth: 1, slow: 2, jam: 3, blocked: 4 };
  const sa = a?.status || 'smooth';
  const sb = b?.status || 'smooth';
  return (rank[sa] || 1) >= (rank[sb] || 1) ? sa : sb;
}

function updateRoadsAndPins(nodes, routes) {
  if (!roadsGroup || !pinsGroup) return;
  cachedNodes = nodes || [];
  cachedRoutes = routes || [];

  while (roadsGroup.children.length) roadsGroup.remove(roadsGroup.children[0]);
  while (pinsGroup.children.length) pinsGroup.remove(pinsGroup.children[0]);
  pinMeshes = [];

  // Project real curved GeoJSON road paths onto the 3D terrain
  cachedRoutes.forEach((ft) => {
    const coords = ft?.geometry?.coordinates;
    if (!Array.isArray(coords) || coords.length < 2) return;
    const nodeA = cachedNodes.find((n) => n.id === ft.properties?.from);
    const nodeB = cachedNodes.find((n) => n.id === ft.properties?.to);
    const status = getWorstStatus(nodeA, nodeB);
    const color = STATUS_HEX[status] || STATUS_HEX.smooth;

    // Decimate smoothly for fast WebGL tube rendering
    const step = Math.max(1, Math.floor(coords.length / 48));
    const pts = [];
    for (let i = 0; i < coords.length; i += step) {
      const [lng, lat] = coords[i];
      const w = geoToWorld(lat, lng);
      const y = elevToY(sampleElevationMeters(lat, lng, cachedNodes)) + 0.14;
      pts.push(new THREE.Vector3(w.x, y, w.z));
    }
    const last = coords[coords.length - 1];
    const lastW = geoToWorld(last[1], last[0]);
    pts.push(new THREE.Vector3(lastW.x, elevToY(sampleElevationMeters(last[1], last[0], cachedNodes)) + 0.14, lastW.z));

    if (pts.length < 2) return;
    const curve = new THREE.CatmullRomCurve3(pts);
    const tubeRadius = status === 'blocked' ? 0.14 : status === 'jam' ? 0.125 : 0.1;
    const tubeGeom = new THREE.TubeGeometry(curve, Math.min(80, pts.length * 2), tubeRadius, 6, false);
    const tubeMat = new THREE.MeshStandardMaterial({
      color,
      roughness: 0.35,
      metalness: 0.1,
      emissive: status === 'blocked' || status === 'jam' ? color : 0x000000,
      emissiveIntensity: status === 'blocked' ? 0.35 : status === 'jam' ? 0.2 : 0
    });
    roadsGroup.add(new THREE.Mesh(tubeGeom, tubeMat));
  });

  // Floating 3D junction pins
  cachedNodes.forEach((node) => {
    const w = geoToWorld(node.lat, node.lng);
    const groundY = elevToY(Number(node.elevation) || sampleElevationMeters(node.lat, node.lng, cachedNodes));
    const color = STATUS_HEX[node.status] || STATUS_HEX.smooth;
    const stemH = node.status === 'blocked' ? 1.35 : node.status === 'jam' ? 1.15 : 0.85;

    const stemGeom = new THREE.CylinderGeometry(0.035, 0.035, stemH, 8);
    const stemMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85 });
    const stem = new THREE.Mesh(stemGeom, stemMat);
    stem.position.set(w.x, groundY + stemH / 2, w.z);
    pinsGroup.add(stem);

    const headR = node.status === 'blocked' ? 0.32 : node.status === 'jam' ? 0.27 : 0.22;
    const headGeom = new THREE.SphereGeometry(headR, 18, 14);
    const headMat = new THREE.MeshStandardMaterial({
      color,
      roughness: 0.28,
      metalness: 0.12,
      emissive: node.status === 'blocked' || node.status === 'jam' ? color : 0x000000,
      emissiveIntensity: node.status === 'blocked' ? 0.4 : 0.15
    });
    const head = new THREE.Mesh(headGeom, headMat);
    head.position.set(w.x, groundY + stemH, w.z);
    head.userData = { node };
    pinsGroup.add(head);
    pinMeshes.push(head);
  });

  renderElevationProfile(cachedNodes);
}

function renderElevationProfile(nodes) {
  const el = document.getElementById('elevation-profile');
  if (!el) return;
  const order = ['siliguri', 'tindharia', 'kurseong', 'sonada', 'ghoom', 'batasia-loop', 'kakjhora', 'hill-cart-darj'];
  const pts = order.map((id) => nodes.find((n) => n.id === id)).filter(Boolean);
  if (pts.length < 2) return;

  const w = 780;
  const h = 112;
  const padX = 36;
  const padTop = 18;
  const padBot = 28;
  const maxE = 2400;

  const xy = pts.map((n, i) => {
    const x = padX + (i / (pts.length - 1)) * (w - padX * 2);
    const y = h - padBot - ((Number(n.elevation) || 1200) / maxE) * (h - padTop - padBot);
    return { x, y, n };
  });

  const linePts = xy.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const areaPts = `${xy[0].x.toFixed(1)},${h - padBot} ${linePts} ${xy[xy.length - 1].x.toFixed(1)},${h - padBot}`;

  const colorMap = { smooth: '#0f7652', slow: '#b4690e', jam: '#c94e16', blocked: '#be2626' };

  const dots = xy.map((p) => `
    <circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="5" fill="${colorMap[p.n.status] || '#0f7652'}" stroke="#fff" stroke-width="2" />
    <text x="${p.x.toFixed(1)}" y="${h - 10}" text-anchor="middle" font-size="10.5" font-weight="600" fill="#4e5b50">${p.n.name.split(' ')[0]}</text>
    <text x="${p.x.toFixed(1)}" y="${(p.y - 9).toFixed(1)}" text-anchor="middle" font-size="9.5" fill="#738075">${p.n.elevation}m</text>
  `).join('');

  el.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;font-size:11.5px;color:var(--text-muted);">
      <strong style="color:var(--text);font-family:'Newsreader',Georgia,serif;font-size:14px;">NH-110 Climb Profile (Siliguri → Darjeeling)</strong>
      <span>+2,136 m peak gain at Ghoom</span>
    </div>
    <svg viewBox="0 0 ${w} ${h}" style="width:100%;height:auto;display:block;">
      <polygon points="${areaPts}" fill="rgba(23,74,44,0.10)" />
      <polyline points="${linePts}" fill="none" stroke="#174a2c" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round" />
      ${dots}
    </svg>
  `;
}

function showTooltipForNode(node) {
  const tip = document.getElementById('terrain-tooltip');
  if (!tip || !node) return;
  const label = STATUS_LABEL[node.status] || 'Smooth';
  tip.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:4px;">
      <span class="badge badge-${node.status}">${label}</span>
      <span style="font-size:11px;color:var(--text-faint);">${node.elevation || '—'} m</span>
    </div>
    <div style="font-family:'Newsreader',Georgia,serif;font-size:16px;font-weight:600;color:var(--text);">${node.name}</div>
    <p style="margin:4px 0 8px;font-size:11.5px;color:var(--text-muted);line-height:1.4;">${node.alt || ''}</p>
    <button id="btn-3d-update" type="button" class="btn btn-primary btn-sm" style="width:100%;">Update Status</button>
  `;
  tip.classList.add('open');
  document.getElementById('btn-3d-update')?.addEventListener('click', () => {
    onSelectNodeCb?.(node.id);
  });
}

function animate() {
  animId = requestAnimationFrame(animate);
  if (controls) controls.update();
  if (fogGroup && fogGroup.visible) {
    const t = Date.now() * 0.00045;
    fogGroup.children.forEach((puff, idx) => {
      puff.position.x += Math.sin(t + idx) * 0.0025;
    });
  }
  if (renderer && scene && camera) {
    renderer.render(scene, camera);
  }
}

function resize() {
  const host = document.getElementById('terrain-canvas-host');
  if (!host || !renderer || !camera) return;
  const w = host.clientWidth || 800;
  const h = host.clientHeight || 420;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
}

function resetCamera() {
  if (!camera || !controls) return;
  camera.position.set(17, 15, 22);
  controls.target.set(0, 2.1, -1);
  controls.update();
}

function init3D({ nodes, routes, onSelectNode }) {
  const host = document.getElementById('terrain-canvas-host');
  if (!host) return;
  onSelectNodeCb = onSelectNode;

  if (initialized) {
    updateRoadsAndPins(nodes, routes);
    resize();
    return;
  }

  scene = new THREE.Scene();
  scene.background = new THREE.Color(0xe7ede6);
  scene.fog = new THREE.FogExp2(0xe7ede6, 0.012);

  const w = host.clientWidth || 800;
  const h = host.clientHeight || 420;
  camera = new THREE.PerspectiveCamera(42, w / h, 0.1, 160);
  camera.position.set(17, 15, 22);

  renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(w, h);
  host.innerHTML = '';
  host.appendChild(renderer.domElement);

  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.06;
  controls.maxPolarAngle = Math.PI / 2.12;
  controls.minDistance = 10;
  controls.maxDistance = 52;
  controls.target.set(0, 2.1, -1);
  controls.autoRotate = autoRotate;
  controls.autoRotateSpeed = 0.45;

  // Soft Himalayan daylight illumination
  const hemi = new THREE.HemisphereLight(0xf8fbf6, 0x8ea08d, 1.15);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfffdf6, 1.15);
  sun.position.set(18, 28, 16);
  scene.add(sun);
  const fill = new THREE.DirectionalLight(0xc9ddd3, 0.45);
  fill.position.set(-16, 12, -14);
  scene.add(fill);

  roadsGroup = new THREE.Group();
  pinsGroup = new THREE.Group();
  fogGroup = new THREE.Group();
  scene.add(roadsGroup, pinsGroup, fogGroup);

  buildTerrainMesh(nodes || []);
  buildFogLayer(nodes || []);
  updateRoadsAndPins(nodes || [], routes || []);

  raycaster = new THREE.Raycaster();
  pointer = new THREE.Vector2();
  renderer.domElement.addEventListener('pointerdown', (e) => {
    const rect = renderer.domElement.getBoundingClientRect();
    pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects(pinMeshes, false);
    if (hits.length > 0 && hits[0].object.userData?.node) {
      showTooltipForNode(hits[0].object.userData.node);
    }
  });

  window.addEventListener('resize', resize);

  document.getElementById('btn-3d-reset')?.addEventListener('click', resetCamera);
  document.getElementById('btn-3d-rotate')?.addEventListener('click', (e) => {
    autoRotate = !autoRotate;
    if (controls) controls.autoRotate = autoRotate;
    e.currentTarget.textContent = `Orbit: ${autoRotate ? 'ON' : 'OFF'}`;
  });
  document.getElementById('btn-3d-fog')?.addEventListener('click', (e) => {
    showFog = !showFog;
    if (fogGroup) fogGroup.visible = showFog;
    e.currentTarget.textContent = `Fog: ${showFog ? 'ON' : 'OFF'}`;
  });

  initialized = true;
  if (!animId) animate();
}

function update3D(nodes, routes) {
  if (!initialized) return;
  updateRoadsAndPins(nodes, routes);
}

window.darjeeling3D = {
  init3D,
  update3D,
  resize
};
