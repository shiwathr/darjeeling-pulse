import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const STATUS_HEX = {
  smooth: 0x0f7652,
  slow: 0xb4690e,
  jam: 0xc94e16,
  blocked: 0xbe2626
};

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
    const dist2 = dLat * dLat + dLng * dLng + 0.00018;
    const w = 1 / (dist2 * dist2);
    num += elev * w;
    den += w;
  }
  const base = den > 0 ? num / den : 1200;
  const ridge = Math.sin(lat * 42) * Math.cos(lng * 38) * 95 + Math.sin(lat * 88 + lng * 60) * 35;
  return Math.max(80, Math.min(2650, base + ridge));
}

function elevToY(meters) {
  return ((meters - 80) / 2570) * MAX_H;
}

function getWorstStatus(a, b) {
  const rank = { smooth: 1, slow: 2, jam: 3, blocked: 4 };
  const sa = a?.status || 'smooth';
  const sb = b?.status || 'smooth';
  return (rank[sa] || 1) >= (rank[sb] || 1) ? sa : sb;
}

function buildTerrainMesh(nodes) {
  const geom = new THREE.PlaneGeometry(WORLD_W, WORLD_D, 80, 80);
  geom.rotateX(-Math.PI / 2);

  const pos = geom.attributes.position;
  const colors = [];
  const cPlain = new THREE.Color(0xdbe3d4);
  const cTea = new THREE.Color(0x9cb698);
  const cRidge = new THREE.Color(0x4a7054);
  const cPeak = new THREE.Color(0x274d34);
  const tmp = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const lng = BOUNDS.minLng + (x / WORLD_W + 0.5) * (BOUNDS.maxLng - BOUNDS.minLng);
    const lat = BOUNDS.minLat + (0.5 - z / WORLD_D) * (BOUNDS.maxLat - BOUNDS.minLat);
    const meters = sampleElevationMeters(lat, lng, nodes);
    pos.setY(i, elevToY(meters));

    const t = Math.max(0, Math.min(1, (meters - 120) / 2200));
    if (t < 0.35) tmp.lerpColors(cPlain, cTea, t / 0.35);
    else if (t < 0.72) tmp.lerpColors(cTea, cRidge, (t - 0.35) / 0.37);
    else tmp.lerpColors(cRidge, cPeak, (t - 0.72) / 0.28);
    colors.push(tmp.r, tmp.g, tmp.b);
  }

  geom.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geom.computeVertexNormals();

  scene.add(new THREE.Mesh(geom, new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.92,
    metalness: 0.02
  })));

  const wire = new THREE.Mesh(geom, new THREE.MeshBasicMaterial({
    color: 0x174a2c,
    wireframe: true,
    transparent: true,
    opacity: 0.045
  }));
  wire.position.y = 0.015;
  scene.add(wire);

  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(48, 48),
    new THREE.MeshStandardMaterial({ color: 0xe1e8de, roughness: 1.0 })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.05;
  scene.add(ground);
}

function buildFogLayer(nodes) {
  while (fogGroup.children.length) fogGroup.remove(fogGroup.children[0]);
  const ghoom = nodes.find((n) => n.id === 'ghoom') || { lat: 27.0086, lng: 88.2471 };
  const p = geoToWorld(ghoom.lat, ghoom.lng);
  const baseY = elevToY(2250) + 0.6;

  const mistMat = new THREE.MeshStandardMaterial({
    color: 0xf4f7f4,
    transparent: true,
    opacity: 0.34,
    roughness: 1.0,
    depthWrite: false
  });

  [
    [0, 0, 3.0, 0.45, 2.3],
    [-2.0, 0.16, 2.3, 0.4, 1.9],
    [1.9, -0.08, 2.1, 0.36, 1.8],
    [-0.4, 0.3, 3.2, 0.35, 2.6]
  ].forEach(([ox, oy, rx, ry, rz]) => {
    const puff = new THREE.Mesh(new THREE.SphereGeometry(1, 18, 12), mistMat);
    puff.scale.set(rx, ry, rz);
    puff.position.set(p.x + ox, baseY + oy, p.z + ox * 0.4);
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

    const step = Math.max(1, Math.floor(coords.length / 44));
    const pts = [];
    for (let i = 0; i < coords.length; i += step) {
      const [lng, lat] = coords[i];
      const w = geoToWorld(lat, lng);
      pts.push(new THREE.Vector3(w.x, elevToY(sampleElevationMeters(lat, lng, nodes)) + 0.15, w.z));
    }
    const last = coords[coords.length - 1];
    const lastW = geoToWorld(last[1], last[0]);
    pts.push(new THREE.Vector3(lastW.x, elevToY(sampleElevationMeters(last[1], last[0], nodes)) + 0.15, lastW.z));

    if (pts.length < 2) return;
    const curve = new THREE.CatmullRomCurve3(pts);
    const radius = status === 'blocked' ? 0.145 : status === 'jam' ? 0.13 : 0.105;
    roadsGroup.add(new THREE.Mesh(
      new THREE.TubeGeometry(curve, Math.min(72, pts.length * 2), radius, 6, false),
      new THREE.MeshStandardMaterial({
        color,
        roughness: 0.34,
        metalness: 0.1,
        emissive: status === 'blocked' || status === 'jam' ? color : 0x000000,
        emissiveIntensity: status === 'blocked' ? 0.38 : status === 'jam' ? 0.22 : 0
      })
    ));
  });

  (nodes || []).forEach((node) => {
    const w = geoToWorld(node.lat, node.lng);
    const groundY = elevToY(Number(node.elevation) || sampleElevationMeters(node.lat, node.lng, nodes));
    const color = STATUS_HEX[node.status] || STATUS_HEX.smooth;
    const stemH = node.status === 'blocked' ? 1.45 : node.status === 'jam' ? 1.2 : 0.9;

    const stem = new THREE.Mesh(
      new THREE.CylinderGeometry(0.035, 0.035, stemH, 8),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85 })
    );
    stem.position.set(w.x, groundY + stemH / 2, w.z);
    pinsGroup.add(stem);

    const head = new THREE.Mesh(
      new THREE.SphereGeometry(node.status === 'blocked' ? 0.34 : 0.25, 16, 12),
      new THREE.MeshStandardMaterial({
        color,
        roughness: 0.25,
        emissive: node.status === 'blocked' || node.status === 'jam' ? color : 0x000000,
        emissiveIntensity: node.status === 'blocked' ? 0.42 : 0.18
      })
    );
    head.position.set(w.x, groundY + stemH, w.z);
    pinsGroup.add(head);
  });
}

function animate() {
  animId = requestAnimationFrame(animate);
  if (paused) return;
  if (controls) controls.update();
  if (fogGroup) {
    const t = Date.now() * 0.00045;
    fogGroup.children.forEach((puff, idx) => {
      puff.position.x += Math.sin(t + idx) * 0.0022;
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
  scene.background = new THREE.Color(0xe5ece5);
  scene.fog = new THREE.FogExp2(0xe5ece5, 0.013);

  const w = host.clientWidth || window.innerWidth;
  const h = host.clientHeight || window.innerHeight;
  camera = new THREE.PerspectiveCamera(38, w / h, 0.1, 200);
  camera.position.set(22, 18, 32);

  renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(w, h);
  host.innerHTML = '';
  host.appendChild(renderer.domElement);

  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.05;
  controls.enablePan = false;
  controls.maxPolarAngle = Math.PI / 2.2;
  controls.minDistance = 14;
  controls.maxDistance = 60;
  controls.target.set(0, -1.2, -1);
  controls.autoRotate = true;
  controls.autoRotateSpeed = 0.5;

  scene.add(new THREE.HemisphereLight(0xf8fbf6, 0x8ea08d, 1.2));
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
