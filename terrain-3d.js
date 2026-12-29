import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const STATUS_HEX = {
  smooth: 0x34d399,
  slow: 0xf59e0b,
  jam: 0xf97316,
  blocked: 0xef4444
};

const BOUNDS = {
  minLat: 26.69,
  maxLat: 27.10,
  minLng: 88.12,
  maxLng: 88.44
};

const WORLD_W = 36;
const WORLD_D = 40;
const MAX_H = 8.4;

let scene = null;
let camera = null;
let renderer = null;
let controls = null;
let roadsGroup = null;
let pinsGroup = null;
let fogGroup = null;
let radarRing = null;
let initialized = false;
let animId = null;
let paused = false;

function geoToWorld(lat, lng) {
  const x = ((lng - BOUNDS.minLng) / (BOUNDS.maxLng - BOUNDS.minLng) - 0.5) * WORLD_W;
  const z = (0.5 - (lat - BOUNDS.minLat) / (BOUNDS.maxLat - BOUNDS.minLat)) * WORLD_D;
  return { x, z };
}

function sampleElevationMeters(lat, lng, nodes) {
  let num = 0;
  let den = 0;
  for (const n of nodes) {
    if (!n || typeof n.lat !== 'number' || typeof n.lng !== 'number') continue;
    const elev = Number(n.elevation) || 1600;
    const dLat = lat - n.lat;
    const dLng = lng - n.lng;
    const dist2 = dLat * dLat + dLng * dLng + 0.0002;
    const w = 1 / (dist2 * dist2);
    num += elev * w;
    den += w;
  }
  const base = den > 0 ? num / den : 1200;
  // Layered Himalayan ridge & ravine micro-relief
  const r1 = Math.sin(lat * 44) * Math.cos(lng * 39) * 160;
  const r2 = Math.sin(lat * 95 + lng * 64) * 70;
  const r3 = Math.cos(lat * 160 - lng * 120) * 28;
  return Math.max(70, Math.min(2750, base + r1 + r2 + r3));
}

function elevToY(meters) {
  return ((meters - 70) / 2680) * MAX_H;
}

function getWorstStatus(a, b) {
  const rank = { smooth: 1, slow: 2, jam: 3, blocked: 4 };
  const sa = a?.status || 'smooth';
  const sb = b?.status || 'smooth';
  return (rank[sa] || 1) >= (rank[sb] || 1) ? sa : sb;
}

function buildTerrainMesh(nodes) {
  const geom = new THREE.PlaneGeometry(WORLD_W * 1.45, WORLD_D * 1.45, 112, 112);
  geom.rotateX(-Math.PI / 2);

  const pos = geom.attributes.position;
  const colors = [];

  // Reference-inspired palette: deep slate-teal valley -> forest moss -> olive ridge -> dark rocky slate
  const cValley = new THREE.Color(0x0f1b20);
  const cMossDark = new THREE.Color(0x1f3524);
  const cMoss = new THREE.Color(0x3b5d33);
  const cRidge = new THREE.Color(0x323a39);
  const cRock = new THREE.Color(0x565e60);
  const tmp = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const lng = BOUNDS.minLng + (x / WORLD_W + 0.5) * (BOUNDS.maxLng - BOUNDS.minLng);
    const lat = BOUNDS.minLat + (0.5 - z / WORLD_D) * (BOUNDS.maxLat - BOUNDS.minLat);

    // Smooth radial fade at far edges so the mesh melts seamlessly into the misty dark horizon
    const rx = x / (WORLD_W * 0.72);
    const rz = z / (WORLD_D * 0.72);
    const edgeDist = Math.sqrt(rx * rx + rz * rz);
    const fade = Math.max(0, 1 - Math.max(0, edgeDist - 0.62) / 0.55);

    const meters = sampleElevationMeters(lat, lng, nodes);
    const y = elevToY(meters) * (0.25 + 0.75 * fade);
    pos.setY(i, y);

    const t = Math.max(0, Math.min(1, (meters - 120) / 2300));
    const noisePatch = 0.5 + 0.5 * Math.sin(lat * 52 - lng * 48);

    if (edgeDist > 0.88) {
      tmp.copy(cValley);
    } else if (t < 0.25) {
      tmp.lerpColors(cValley, cMossDark, t / 0.25);
    } else if (t < 0.58) {
      tmp.lerpColors(cMossDark, cMoss, (t - 0.25) / 0.33);
    } else if (t < 0.82) {
      tmp.lerpColors(cMoss, cRidge, (t - 0.58) / 0.24 * (0.55 + 0.45 * noisePatch));
    } else {
      tmp.lerpColors(cRidge, cRock, (t - 0.82) / 0.18);
    }
    tmp.lerp(cValley, (1 - fade) * 0.85);
    colors.push(tmp.r, tmp.g, tmp.b);
  }

  geom.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geom.computeVertexNormals();

  scene.add(new THREE.Mesh(
    geom,
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.9,
      metalness: 0.08
    })
  ));

  // Delicate luminous contour mesh echoing topographic map lines
  scene.add(new THREE.Mesh(
    geom,
    new THREE.MeshBasicMaterial({
      color: 0xb7d4c0,
      wireframe: true,
      transparent: true,
      opacity: 0.045
    })
  ));
}

function buildRadarMarker(nodes) {
  const focus = nodes.find((n) => n.id === 'ghoom') || nodes.find((n) => n.id === 'hill-cart-darj') || { lat: 27.0185, lng: 88.2484, elevation: 2190 };
  const p = geoToWorld(focus.lat, focus.lng);
  const y = elevToY(Number(focus.elevation) || 2190) + 1.05;

  const group = new THREE.Group();
  group.position.set(p.x, y, p.z);

  // Dashed concentric radar ring matching reference
  const ringPts = [];
  const R = 3.2;
  const segs = 72;
  for (let i = 0; i <= segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    ringPts.push(new THREE.Vector3(Math.cos(a) * R, 0, Math.sin(a) * R));
  }
  const ringGeom = new THREE.BufferGeometry().setFromPoints(ringPts);
  const ringMat = new THREE.LineDashedMaterial({
    color: 0xe6efe9,
    dashSize: 0.34,
    gapSize: 0.24,
    transparent: true,
    opacity: 0.78
  });
  radarRing = new THREE.Line(ringGeom, ringMat);
  radarRing.computeLineDistances();
  group.add(radarRing);

  // Outer translucent smoked-glass disc
  const disc = new THREE.Mesh(
    new THREE.CylinderGeometry(1.15, 1.15, 0.14, 36),
    new THREE.MeshStandardMaterial({
      color: 0x7b8d82,
      transparent: true,
      opacity: 0.52,
      roughness: 0.25,
      metalness: 0.15
    })
  );
  group.add(disc);

  // Crisp white navigation arrow chevron
  const arrowShape = new THREE.Shape();
  arrowShape.moveTo(0, 0.48);
  arrowShape.lineTo(0.36, -0.32);
  arrowShape.lineTo(0, -0.14);
  arrowShape.lineTo(-0.36, -0.32);
  arrowShape.closePath();

  const arrowGeom = new THREE.ExtrudeGeometry(arrowShape, { depth: 0.08, bevelEnabled: false });
  arrowGeom.rotateX(-Math.PI / 2);
  const arrow = new THREE.Mesh(
    arrowGeom,
    new THREE.MeshBasicMaterial({ color: 0xffffff })
  );
  arrow.position.y = 0.09;
  group.add(arrow);

  scene.add(group);
}

function buildFogLayer(nodes) {
  while (fogGroup.children.length) fogGroup.remove(fogGroup.children[0]);
  const ghoom = nodes.find((n) => n.id === 'ghoom') || { lat: 27.0086, lng: 88.2471 };
  const p = geoToWorld(ghoom.lat, ghoom.lng);
  const baseY = elevToY(2250) + 0.5;

  const mistMat = new THREE.MeshStandardMaterial({
    color: 0xcfdcd6,
    transparent: true,
    opacity: 0.14,
    roughness: 1.0,
    depthWrite: false
  });

  [
    [0, 0, 4.2, 0.5, 3.0],
    [-2.8, 0.2, 3.2, 0.45, 2.5],
    [2.6, -0.1, 2.9, 0.42, 2.4]
  ].forEach(([ox, oy, rx, ry, rz]) => {
    const puff = new THREE.Mesh(new THREE.SphereGeometry(1, 18, 12), mistMat);
    puff.scale.set(rx, ry, rz);
    puff.position.set(p.x + ox, baseY + oy, p.z + ox * 0.35);
    fogGroup.add(puff);
  });
}

function updateRoadsAndPins(nodes, routes) {
  if (!roadsGroup || !pinsGroup) return;
  while (roadsGroup.children.length) roadsGroup.remove(roadsGroup.children[0]);
  while (pinsGroup.children.length) pinsGroup.remove(pinsGroup.children[0]);

  (routes || []).forEach((ft) => {
    const coords = ft?.geometry?.coordinates;
    if (!Array.isArray(coords) || coords.length < 2) return;
    const nodeA = nodes.find((n) => n.id === ft.properties?.from);
    const nodeB = nodes.find((n) => n.id === ft.properties?.to);
    const status = getWorstStatus(nodeA, nodeB);
    const color = STATUS_HEX[status] || STATUS_HEX.smooth;

    const step = Math.max(1, Math.floor(coords.length / 48));
    const pts = [];
    for (let i = 0; i < coords.length; i += step) {
      const [lng, lat] = coords[i];
      const w = geoToWorld(lat, lng);
      pts.push(new THREE.Vector3(w.x, elevToY(sampleElevationMeters(lat, lng, nodes)) + 0.16, w.z));
    }
    const last = coords[coords.length - 1];
    const lastW = geoToWorld(last[1], last[0]);
    pts.push(new THREE.Vector3(lastW.x, elevToY(sampleElevationMeters(last[1], last[0], nodes)) + 0.16, lastW.z));

    if (pts.length < 2) return;
    const curve = new THREE.CatmullRomCurve3(pts);

    // Reference-style glowing white core ribbon on clear/slow roads, vibrant amber/red on jams
    const isHot = status === 'jam' || status === 'blocked';
    const isSlow = status === 'slow';
    const ribbonColor = isHot ? color : isSlow ? 0xf59e0b : 0xeff7f2;
    const radius = isHot ? 0.145 : isSlow ? 0.115 : 0.085;

    roadsGroup.add(new THREE.Mesh(
      new THREE.TubeGeometry(curve, Math.min(80, pts.length * 2), radius, 6, false),
      new THREE.MeshBasicMaterial({
        color: ribbonColor,
        transparent: true,
        opacity: isHot ? 0.95 : isSlow ? 0.88 : 0.82
      })
    ));

    // Soft dashed outer highlight for main NH-110 corridor
    if (ft.properties?.corridor === 'nh110') {
      const lineGeom = new THREE.BufferGeometry().setFromPoints(curve.getPoints(70).map((v) => new THREE.Vector3(v.x, v.y + 0.09, v.z)));
      const line = new THREE.Line(
        lineGeom,
        new THREE.LineDashedMaterial({
          color: 0xffffff,
          dashSize: 0.45,
          gapSize: 0.32,
          transparent: true,
          opacity: 0.85
        })
      );
      line.computeLineDistances();
      roadsGroup.add(line);
    }
  });

  // Minimalist circular node beacons inspired by reference blue/white pin discs
  (nodes || []).forEach((node) => {
    const w = geoToWorld(node.lat, node.lng);
    const groundY = elevToY(Number(node.elevation) || sampleElevationMeters(node.lat, node.lng, nodes));
    const color = STATUS_HEX[node.status] || STATUS_HEX.smooth;

    const beacon = new THREE.Mesh(
      new THREE.SphereGeometry(node.status === 'blocked' ? 0.34 : node.status === 'jam' ? 0.28 : 0.2, 16, 12),
      new THREE.MeshBasicMaterial({ color })
    );
    beacon.position.set(w.x, groundY + 0.42, w.z);
    pinsGroup.add(beacon);

    const halo = new THREE.Mesh(
      new THREE.RingGeometry(0.32, 0.44, 24),
      new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide, transparent: true, opacity: 0.55 })
    );
    halo.rotation.x = -Math.PI / 2;
    halo.position.set(w.x, groundY + 0.4, w.z);
    pinsGroup.add(halo);
  });
}

function animate() {
  animId = requestAnimationFrame(animate);
  if (paused) return;
  if (controls) controls.update();
  if (radarRing) {
    radarRing.rotation.y += 0.0022;
  }
  if (fogGroup) {
    const t = Date.now() * 0.0004;
    fogGroup.children.forEach((puff, idx) => {
      puff.position.x += Math.sin(t + idx) * 0.002;
    });
  }
  if (renderer && scene && camera) {
    renderer.render(scene, camera);
  }
}

function resize() {
  const host = document.getElementById('welcome-3d-host');
  if (!host || !renderer || !camera) return;
  const w = host.clientWidth || window.innerWidth;
  const h = host.clientHeight || window.innerHeight;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
}

function init3D({ nodes, routes }) {
  const host = document.getElementById('welcome-3d-host');
  if (!host) return;
  if (initialized) {
    updateRoadsAndPins(nodes, routes);
    resize();
    return;
  }

  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0d171b);
  scene.fog = new THREE.FogExp2(0x0d171b, 0.022);

  const w = host.clientWidth || window.innerWidth;
  const h = host.clientHeight || window.innerHeight;
  camera = new THREE.PerspectiveCamera(40, w / h, 0.1, 180);
  camera.position.set(17, 13.5, 22);

  renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(w, h);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  host.innerHTML = '';
  host.appendChild(renderer.domElement);

  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.05;
  controls.enablePan = false;
  controls.maxPolarAngle = Math.PI / 2.25;
  controls.minDistance = 12;
  controls.maxDistance = 44;
  controls.target.set(0, 1.4, -1.2);
  controls.autoRotate = true;
  controls.autoRotateSpeed = 0.35;

  // Dramatic moody mountain lighting matching reference contrast
  scene.add(new THREE.HemisphereLight(0xa3bdb4, 0x0b1214, 0.95));
  const key = new THREE.DirectionalLight(0xeef6f0, 1.45);
  key.position.set(18, 22, 12);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0x5d8f68, 0.65);
  rim.position.set(-20, 10, -16);
  scene.add(rim);

  roadsGroup = new THREE.Group();
  pinsGroup = new THREE.Group();
  fogGroup = new THREE.Group();
  scene.add(roadsGroup, pinsGroup, fogGroup);

  buildTerrainMesh(nodes || []);
  buildRadarMarker(nodes || []);
  buildFogLayer(nodes || []);
  updateRoadsAndPins(nodes || [], routes || []);

  window.addEventListener('resize', resize);
  initialized = true;
  if (!animId) animate();
}

function update3D(nodes, routes) {
  if (!initialized) return;
  updateRoadsAndPins(nodes, routes);
}

function setPaused(val) {
  paused = Boolean(val);
}

function setFogVisible(val) {
  if (fogGroup) fogGroup.visible = Boolean(val);
}

window.darjeeling3D = {
  init3D,
  update3D,
  setPaused,
  setFogVisible,
  resize
};
