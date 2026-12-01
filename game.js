import * as THREE from 'three';

// ---------- Core ----------
const canvas = document.getElementById('game');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x8ecae6);
scene.fog = new THREE.Fog(0x9fd4ea, 45, 110);

const camera = new THREE.PerspectiveCamera(52, innerWidth / innerHeight, 0.1, 400);
camera.position.set(0, 20, 40);

const hemi = new THREE.HemisphereLight(0xbfe3ff, 0x5a7a4a, 0.9);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff2d8, 1.6);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -45;
sun.shadow.camera.right = 45;
sun.shadow.camera.top = 45;
sun.shadow.camera.bottom = -45;
sun.shadow.camera.near = 1;
sun.shadow.camera.far = 160;
sun.shadow.bias = -0.0005;
scene.add(sun);
scene.add(sun.target);

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

// ---------- Helpers ----------
const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const easeOut = (t) => 1 - Math.pow(1 - t, 3);

function hash(x, z) {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return s - Math.floor(s);
}
function vnoise(x, z) {
  const xi = Math.floor(x), zi = Math.floor(z);
  const xf = x - xi, zf = z - zi;
  const a = hash(xi, zi), b = hash(xi + 1, zi), c = hash(xi, zi + 1), d = hash(xi + 1, zi + 1);
  const u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

const tweens = [];
function tween(dur, fn) {
  return new Promise((res) => tweens.push({ t: 0, dur, fn, res }));
}
function updateTweens(dt) {
  for (let i = tweens.length - 1; i >= 0; i--) {
    const tw = tweens[i];
    tw.t += dt;
    const k = Math.min(tw.t / tw.dur, 1);
    tw.fn(k);
    if (k >= 1) { tweens.splice(i, 1); tw.res(); }
  }
}

// ---------- Audio ----------
let audioCtx = null, muted = false;
function beep(freq, dur = 0.08, type = 'square', vol = 0.04, slide = 0) {
  if (muted) return;
  try {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    const o = audioCtx.createOscillator(), g = audioCtx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, audioCtx.currentTime);
    if (slide) o.frequency.linearRampToValueAtTime(freq + slide, audioCtx.currentTime + dur);
    g.gain.setValueAtTime(vol, audioCtx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + dur);
    o.connect(g); g.connect(audioCtx.destination);
    o.start(); o.stop(audioCtx.currentTime + dur);
  } catch (e) { /* audio unavailable */ }
}
const sfx = {
  select: () => beep(660, 0.06, 'square', 0.03),
  hit: () => beep(180, 0.12, 'sawtooth', 0.06, -80),
  crit: () => beep(120, 0.18, 'sawtooth', 0.08, -60),
  heal: () => beep(720, 0.15, 'triangle', 0.05, 240),
  fire: () => beep(300, 0.22, 'sawtooth', 0.05, -200),
  levelup: () => [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => beep(f, 0.13, 'triangle', 0.05), i * 90)),
  victory: () => [659, 659, 784, 1047].forEach((f, i) => setTimeout(() => beep(f, 0.14, 'square', 0.04), i * 120)),
  flee: () => beep(500, 0.2, 'sine', 0.04, -300),
  gold: () => { beep(988, 0.07, 'square', 0.04); setTimeout(() => beep(1319, 0.1, 'square', 0.04), 70); },
};

// ---------- World layout ----------
const PATHS = [
  [0, 30, 0, -46],
  [0, 8, 36, 8],
  [0, 18, -34, 18],
];
const POND = { x: -26, z: 24, r: 7.4 };
const RUINS = { x: 0, z: -40 };
const SPAWN = { x: 0, z: 26 };
const ARENA = new THREE.Vector3(500, 0, 500);

function distToSeg(px, pz, seg) {
  const [x1, z1, x2, z2] = seg;
  const dx = x2 - x1, dz = z2 - z1;
  const len2 = dx * dx + dz * dz || 1;
  let t = ((px - x1) * dx + (pz - z1) * dz) / len2;
  t = clamp(t, 0, 1);
  const cx = x1 + dx * t, cz = z1 + dz * t;
  return Math.hypot(px - cx, pz - cz);
}
function pathFactor(x, z) {
  let d = 1e9;
  for (const s of PATHS) d = Math.min(d, distToSeg(x, z, s));
  return clamp((3.4 - d) / 1.8, 0, 1);
}

const colliders = [];
const interactables = [];
const npcs = [];
const monsters = [];
const chests = [];

// ---------- Model factories ----------
const mat = (color, opts = {}) => new THREE.MeshLambertMaterial({ color, ...opts });

function makeHuman({ skin = 0xf0c8a0, shirt = 0x3a6fd8, pants = 0x33415c, hair = 0x4a3020 } = {}) {
  const g = new THREE.Group();
  const mSkin = mat(skin), mShirt = mat(shirt), mPants = mat(pants), mHair = mat(hair);
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.72, 0.36), mShirt);
  body.position.y = 0.98;
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.48, 0.48), mSkin);
  head.position.y = 1.6;
  const hairMesh = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.2, 0.54), mHair);
  hairMesh.position.y = 1.86;
  const armL = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.66, 0.22), mShirt);
  armL.geometry.translate(0, -0.26, 0);
  armL.position.set(-0.44, 1.28, 0);
  const armR = armL.clone();
  armR.position.x = 0.44;
  const legL = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.64, 0.26), mPants);
  legL.geometry.translate(0, -0.32, 0);
  legL.position.set(-0.16, 0.64, 0);
  const legR = legL.clone();
  legR.position.x = 0.16;
  g.add(body, head, hairMesh, armL, armR, legL, legR);
  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; } });
  g.userData.limbs = { armL, armR, legL, legR };
  return g;
}

function makeSlime(color = 0x57c15a) {
  const g = new THREE.Group();
  const m = new THREE.MeshStandardMaterial({ color, roughness: 0.35, metalness: 0.05 });
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.75, 20, 16), m);
  body.scale.set(1, 0.75, 1);
  body.position.y = 0.58;
  body.castShadow = true;
  const eyeG = new THREE.SphereGeometry(0.09, 8, 8);
  const eyeM = new THREE.MeshBasicMaterial({ color: 0x101418 });
  const e1 = new THREE.Mesh(eyeG, eyeM); e1.position.set(-0.24, 0.72, 0.6);
  const e2 = new THREE.Mesh(eyeG, eyeM); e2.position.set(0.24, 0.72, 0.6);
  g.add(body, e1, e2);
  g.userData.body = body;
  return g;
}

function makeBat(color = 0x6a4f9a) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.4, 14, 12), mat(color));
  body.position.y = 1.1;
  body.castShadow = true;
  const wingG = new THREE.BoxGeometry(0.9, 0.06, 0.5);
  const wingM = mat(0x4a3570, { side: THREE.DoubleSide });
  const wL = new THREE.Mesh(wingG, wingM);
  wL.geometry.translate(-0.45, 0, 0);
  wL.position.set(-0.35, 1.15, 0);
  const wR = new THREE.Mesh(wingG, wingM);
  wR.geometry.translate(0.45, 0, 0);
  wR.position.set(0.35, 1.15, 0);
  const eyeM = new THREE.MeshBasicMaterial({ color: 0xffdd44 });
  const eyeG = new THREE.SphereGeometry(0.07, 8, 8);
  const e1 = new THREE.Mesh(eyeG, eyeM); e1.position.set(-0.14, 1.2, 0.34);
  const e2 = new THREE.Mesh(eyeG, eyeM); e2.position.set(0.14, 1.2, 0.34);
  g.add(body, wL, wR, e1, e2);
  g.userData.wings = [wL, wR];
  return g;
}

function makeWolf(color = 0x8d99a6) {
  const g = new THREE.Group();
  const m = mat(color);
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.55, 1.3), m);
  body.position.y = 0.75;
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.42, 0.5), m);
  head.position.set(0, 0.95, 0.82);
  const snout = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.2, 0.3), mat(0x6a7480));
  snout.position.set(0, 0.86, 1.14);
  const earG = new THREE.BoxGeometry(0.1, 0.2, 0.06);
  const e1 = new THREE.Mesh(earG, m); e1.position.set(-0.14, 1.24, 0.75);
  const e2 = new THREE.Mesh(earG, m); e2.position.set(0.14, 1.24, 0.75);
  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 0.55), m);
  tail.geometry.translate(0, 0, -0.25);
  tail.position.set(0, 0.9, -0.6);
  const legG = new THREE.BoxGeometry(0.15, 0.5, 0.15);
  legG.translate(0, -0.25, 0);
  const legs = [];
  [[-0.22, 0.5], [0.22, 0.5], [-0.22, -0.5], [0.22, -0.5]].forEach(([x, z]) => {
    const l = new THREE.Mesh(legG, m);
    l.position.set(x, 0.5, z);
    legs.push(l);
    g.add(l);
  });
  const eyeM = new THREE.MeshBasicMaterial({ color: 0xffcc33 });
  const eyeG = new THREE.SphereGeometry(0.05, 8, 8);
  const ey1 = new THREE.Mesh(eyeG, eyeM); ey1.position.set(-0.13, 1.0, 1.05);
  const ey2 = new THREE.Mesh(eyeG, eyeM); ey2.position.set(0.13, 1.0, 1.05);
  g.add(body, head, snout, e1, e2, tail, ey1, ey2);
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  g.userData.legs = legs;
  g.userData.tail = tail;
  return g;
}

function makeGolem() {
  const g = new THREE.Group();
  const m = mat(0x8f8578);
  const mDark = mat(0x6e6558);
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.9, 1.2), m);
  body.position.y = 1.85;
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.8, 0.85), mDark);
  head.position.y = 3.2;
  const armG = new THREE.BoxGeometry(0.55, 1.6, 0.55);
  armG.translate(0, -0.7, 0);
  const armL = new THREE.Mesh(armG, m); armL.position.set(-1.25, 2.6, 0);
  const armR = new THREE.Mesh(armG, m); armR.position.set(1.25, 2.6, 0);
  const legL = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.95, 0.7), mDark);
  legL.position.set(-0.45, 0.48, 0);
  const legR = legL.clone(); legR.position.x = 0.45;
  const eyeM = new THREE.MeshBasicMaterial({ color: 0xff5522 });
  const eyeG = new THREE.SphereGeometry(0.09, 8, 8);
  const e1 = new THREE.Mesh(eyeG, eyeM); e1.position.set(-0.2, 3.25, 0.44);
  const e2 = new THREE.Mesh(eyeG, eyeM); e2.position.set(0.2, 3.25, 0.44);
  const shoulderL = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.4, 0.7), mDark);
  shoulderL.position.set(-1.25, 2.85, 0);
  const shoulderR = shoulderL.clone(); shoulderR.position.x = 1.25;
  g.add(body, head, armL, armR, legL, legR, e1, e2, shoulderL, shoulderR);
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  g.userData.limbs = { armL, armR, legL, legR };
  return g;
}

const MONSTER_FACTORIES = { slime: makeSlime, bat: makeBat, wolf: makeWolf, golem: makeGolem };

// ---------- Terrain ----------
let water = null;
function buildGround() {
  const geo = new THREE.PlaneGeometry(150, 150, 110, 110);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const cGrass1 = new THREE.Color(0x4d8f3f);
  const cGrass2 = new THREE.Color(0x6fae4b);
  const cPath = new THREE.Color(0xc9a96e);
  const cSand = new THREE.Color(0xd9c48c);
  const cBed = new THREE.Color(0x8a7350);
  const tmp = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const n = vnoise(x * 0.14, z * 0.14);
    const n2 = vnoise(x * 0.5 + 40, z * 0.5 + 40);
    tmp.copy(cGrass1).lerp(cGrass2, n * 0.75 + n2 * 0.25);
    const pd = pathFactor(x, z);
    if (pd > 0) tmp.lerp(cPath, pd * 0.9);
    const dp = Math.hypot(x - POND.x, z - POND.z);
    if (dp < POND.r + 1.6) {
      if (dp < POND.r - 0.4) tmp.copy(cBed);
      else tmp.lerp(cSand, 0.85);
    }
    colors[i * 3] = tmp.r; colors[i * 3 + 1] = tmp.g; colors[i * 3 + 2] = tmp.b;
    pos.setY(i, n * 0.35 * (1 - pd) * (dp > POND.r ? 1 : 0.15));
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true }));
  mesh.receiveShadow = true;
  scene.add(mesh);
}

function buildWater() {
  const geo = new THREE.CircleGeometry(POND.r, 40);
  geo.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geo, new THREE.MeshPhongMaterial({
    color: 0x3f86c9, transparent: true, opacity: 0.82, shininess: 90,
  }));
  mesh.position.set(POND.x, 0.3, POND.z);
  scene.add(mesh);
  water = mesh;
  colliders.push({ x: POND.x, z: POND.z, r: POND.r + 0.2 });
}

const houseSpots = [[14, 2], [-16, 4]];

function treeSpotOk(x, z) {
  if (pathFactor(x, z) > 0.12) return false;
  if (Math.hypot(x - POND.x, z - POND.z) < POND.r + 2.4) return false;
  if (Math.hypot(x - SPAWN.x, z - SPAWN.z) < 6) return false;
  if (Math.hypot(x - RUINS.x, z - RUINS.z) < 14) return false;
  for (const h of houseSpots) if (Math.hypot(x - h[0], z - h[1]) < 7.5) return false;
  return Math.abs(x) < 68 && Math.abs(z) < 68;
}

function buildTrees() {
  const pines = [], leafy = [];
  let tries = 0;
  while (pines.length + leafy.length < 95 && tries < 900) {
    tries++;
    const x = rand(-66, 66), z = rand(-66, 66);
    if (!treeSpotOk(x, z)) continue;
    const inForest = x < -12 && z > -6;
    if (inForest || Math.random() < 0.45) pines.push([x, z, rand(0.85, 1.4)]);
    else leafy.push([x, z, rand(0.85, 1.3)]);
  }
  const trunkG = new THREE.CylinderGeometry(0.22, 0.32, 1.6, 6);
  const trunkM = mat(0x6e4a2c);
  const pineG = new THREE.ConeGeometry(1.15, 2.9, 7);
  const pineM = mat(0x2f6b34);
  const leafG = new THREE.IcosahedronGeometry(1.15, 0);
  const leafM = mat(0x4e9440);
  const trunks = new THREE.InstancedMesh(trunkG, trunkM, pines.length + leafy.length);
  const pinesM = new THREE.InstancedMesh(pineG, pineM, Math.max(1, pines.length));
  const leafsM = new THREE.InstancedMesh(leafG, leafM, Math.max(1, leafy.length));
  const dummy = new THREE.Object3D();
  let ti = 0;
  pines.forEach(([x, z, s], i) => {
    dummy.position.set(x, 0.8, z); dummy.scale.setScalar(s); dummy.rotation.y = hash(x, z) * 6.28;
    dummy.updateMatrix(); trunks.setMatrixAt(ti++, dummy.matrix);
    dummy.position.set(x, 3.0 * s, z); dummy.updateMatrix(); pinesM.setMatrixAt(i, dummy.matrix);
    colliders.push({ x, z, r: 0.55 * s });
  });
  leafy.forEach(([x, z, s], i) => {
    dummy.position.set(x, 0.8, z); dummy.scale.setScalar(s); dummy.rotation.y = hash(z, x) * 6.28;
    dummy.updateMatrix(); trunks.setMatrixAt(ti++, dummy.matrix);
    dummy.position.set(x, 2.4 * s, z); dummy.updateMatrix(); leafsM.setMatrixAt(i, dummy.matrix);
    colliders.push({ x, z, r: 0.55 * s });
  });
  pinesM.count = pines.length;
  leafsM.count = leafy.length;
  [trunks, pinesM, leafsM].forEach((m) => { m.castShadow = true; m.receiveShadow = true; scene.add(m); });
}

function buildGrassAndRocks() {
  const tuftG = new THREE.ConeGeometry(0.16, 0.55, 4);
  const tuftM = mat(0x5da44a);
  const tufts = new THREE.InstancedMesh(tuftG, tuftM, 380);
  const rockG = new THREE.DodecahedronGeometry(0.55, 0);
  const rockM = mat(0x8b8d90);
  const rocks = new THREE.InstancedMesh(rockG, rockM, 40);
  const dummy = new THREE.Object3D();
  let ti = 0, guard = 0;
  while (ti < 380 && guard < 3000) {
    guard++;
    const x = rand(-66, 66), z = rand(-66, 66);
    if (pathFactor(x, z) > 0.25) continue;
    if (Math.hypot(x - POND.x, z - POND.z) < POND.r + 1) continue;
    dummy.position.set(x, 0.22, z);
    dummy.scale.setScalar(rand(0.6, 1.5));
    dummy.rotation.y = hash(x, z) * 6.28;
    dummy.updateMatrix();
    tufts.setMatrixAt(ti++, dummy.matrix);
  }
  tufts.count = ti;
  for (let i = 0; i < 40; i++) {
    let x = 0, z = 0, ok = false, g2 = 0;
    while (!ok && g2 < 60) {
      g2++;
      x = rand(-64, 64); z = rand(-64, 64);
      ok = pathFactor(x, z) < 0.15 && Math.hypot(x - POND.x, z - POND.z) > POND.r + 2;
    }
    dummy.position.set(x, 0.25, z);
    dummy.scale.set(rand(0.5, 1.3), rand(0.4, 0.9), rand(0.5, 1.3));
    dummy.rotation.set(hash(x, z) * 3, hash(z, x) * 6.28, 0);
    dummy.updateMatrix();
    rocks.setMatrixAt(i, dummy.matrix);
    if (Math.hypot(x - SPAWN.x, z - SPAWN.z) > 4) colliders.push({ x, z, r: 0.8 });
  }
  tufts.receiveShadow = true;
  rocks.castShadow = true; rocks.receiveShadow = true;
  scene.add(tufts, rocks);
}

function makeHouse(x, z, rotY) {
  const g = new THREE.Group();
  const walls = new THREE.Mesh(new THREE.BoxGeometry(6, 3, 5), mat(0xe8dcc0));
  walls.position.y = 1.5;
  const roofM = mat(0xa84a3a);
  const roofL = new THREE.Mesh(new THREE.BoxGeometry(4.0, 0.24, 5.8), roofM);
  roofL.position.set(-1.35, 3.6, 0);
  roofL.rotation.z = 0.62;
  const roofR = roofL.clone();
  roofR.position.x = 1.35;
  roofR.rotation.z = -0.62;
  const door = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.6, 0.12), mat(0x6e4a2c));
  door.position.set(0, 0.8, 2.53);
  const winM = mat(0x9fd4ea);
  const w1 = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.8, 0.1), winM);
  w1.position.set(-1.8, 1.7, 2.53);
  const w2 = w1.clone(); w2.position.x = 1.8;
  g.add(walls, roofL, roofR, door, w1, w2);
  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  g.position.set(x, 0, z);
  g.rotation.y = rotY;
  scene.add(g);
  colliders.push({ x, z, r: 4.2 });
}

function buildRuins() {
  const pillarG = new THREE.CylinderGeometry(0.55, 0.65, 1, 8);
  pillarG.translate(0, 0.5, 0);
  const stoneM = mat(0xb5b0a4);
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    const x = RUINS.x + Math.cos(a) * 9.5;
    const z = RUINS.z + Math.sin(a) * 9.5;
    const h = 1.2 + hash(x, z) * 3.2;
    const p = new THREE.Mesh(pillarG, stoneM);
    p.position.set(x, 0, z);
    p.scale.y = h;
    p.rotation.z = (hash(z, x) - 0.5) * 0.14;
    p.castShadow = true; p.receiveShadow = true;
    scene.add(p);
    colliders.push({ x, z, r: 0.8 });
  }
  const arch = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.6, 0.9), stoneM);
  arch.position.set(RUINS.x, 4.6, RUINS.z + 9.5);
  arch.castShadow = true;
  scene.add(arch);
  const capL = new THREE.Mesh(new THREE.BoxGeometry(0.9, 4.8, 0.9), stoneM);
  capL.position.set(RUINS.x - 1.8, 2.4, RUINS.z + 9.5);
  const capR = capL.clone(); capR.position.x = RUINS.x + 1.8;
  capL.castShadow = capR.castShadow = true;
  scene.add(capL, capR);
  colliders.push({ x: RUINS.x - 1.8, z: RUINS.z + 9.5, r: 0.8 });
  colliders.push({ x: RUINS.x + 1.8, z: RUINS.z + 9.5, r: 0.8 });
}

function buildArena() {
  const g = new THREE.Group();
  const platform = new THREE.Mesh(
    new THREE.CylinderGeometry(15, 16.5, 1.2, 36),
    mat(0x6b7d9e)
  );
  platform.position.y = -0.6;
  platform.receiveShadow = true;
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(13.4, 0.22, 8, 48),
    new THREE.MeshBasicMaterial({ color: 0x7fe3ff })
  );
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.06;
  const crystalM = new THREE.MeshStandardMaterial({
    color: 0x7fe3ff, emissive: 0x2a7f9f, emissiveIntensity: 0.8, roughness: 0.2,
  });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const c = new THREE.Mesh(new THREE.OctahedronGeometry(rand(0.5, 0.9), 0), crystalM);
    c.position.set(Math.cos(a) * 14.2, rand(0.6, 1.4), Math.sin(a) * 14.2);
    c.rotation.y = rand(0, 3);
    c.castShadow = true;
    g.add(c);
  }
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(60, 24, 16),
    new THREE.MeshBasicMaterial({ color: 0x121a30, side: THREE.BackSide })
  );
  g.add(platform, ring, sky);
  g.position.copy(ARENA);
  scene.add(g);
}

function buildClouds() {
  const cloudG = new THREE.SphereGeometry(1, 10, 8);
  const cloudM = new THREE.MeshLambertMaterial({ color: 0xffffff, transparent: true, opacity: 0.85 });
  const clouds = new THREE.InstancedMesh(cloudG, cloudM, 32);
  const dummy = new THREE.Object3D();
  let idx = 0;
  for (let i = 0; i < 8; i++) {
    const x = rand(-70, 70), y = rand(30, 44), z = rand(-70, 70), s = rand(1.6, 3.2);
    for (let j = 0; j < 4; j++) {
      dummy.position.set(x + rand(-2.4, 2.4) * s, y + rand(-0.4, 0.4), z + rand(-1.6, 1.6) * s);
      dummy.scale.setScalar(s * rand(0.55, 1.0));
      dummy.scale.y *= 0.55;
      dummy.updateMatrix();
      clouds.setMatrixAt(idx++, dummy.matrix);
    }
  }
  scene.add(clouds);
  cloudMesh = clouds;
}
let cloudMesh = null;

// ---------- NPC dialogs ----------
let flags = { elderGift: false, bossDown: false };

function addNpc(name, x, z, colors, dialogFn) {
  const model = makeHuman(colors);
  model.position.set(x, 0, z);
  scene.add(model);
  const npc = {
    name, model, home: { x, z },
    wanderR: 3, speed: 0.8,
    dir: rand(0, Math.PI * 2), timer: rand(1, 3),
    talk: dialogFn,
  };
  npcs.push(npc);
  interactables.push({ kind: 'npc', npc, x, z, label: `Falar com ${name}`, r: 2.4 });
  return npc;
}

function buildNpcs() {
  addNpc('Ancião Rowan', 2.5, 22, { shirt: 0x7a5c9e, pants: 0x4a4055, hair: 0xd8d8d8 }, (npc) => {
    if (!flags.elderGift) {
      flags.elderGift = true;
      inv.potion += 2;
      sfx.gold();
      openDialog('Ancião Rowan', [
        'Ah, o jovem aventureiro despertou!',
        'As ruínas ao norte escondem o Guardião de Pedra... algo o despertou.',
        'Leve estas 2 poções. Você vai precisar delas.',
        'Derrote monstros para ganhar experiência, e volte à Lyra quando estiver ferido.',
      ]);
    } else {
      openDialog('Ancião Rowan', [
        flags.bossDown
          ? 'Você o fez! Aetheria voltou a respirar em paz. Obrigado, herói.'
          : 'O Guardião é forte. Suba de nível e sempre tenha poções no bolso!',
      ]);
    }
  });

  addNpc('Curandeira Lyra', -12, 12, { shirt: 0xe8e4ee, pants: 0xc9b8d8, hair: 0xe0b050 }, () => {
    if (player.hp >= player.maxHp && player.mp >= player.maxMp) {
      openDialog('Lyra', ['Você está em plena forma! Vá com cuidado.', 'A floresta a oeste é cheia de morcegos... e do lago, dizem, emana um canto.']);
    } else {
      player.hp = player.maxHp;
      player.mp = player.maxMp;
      sfx.heal();
      popupAt(playerModel.position, 'CURADA!', '#7dff9b');
      openDialog('Lyra', ['Que as águas curem seu corpo...', 'Pronta! Cuide-se, aventureiro.']);
    }
  });

  addNpc('Mercador Finn', 12, 6, { shirt: 0xd8a012, pants: 0x5c4a2c, hair: 0x2c1e10 }, (npc) => {
    if (npc._cool && performance.now() - npc._cool < 800) return;
    npc._cool = performance.now();
    if (player.gold >= 20) {
      player.gold -= 20;
      inv.potion++;
      sfx.gold();
      toast('Comprou 1 Poção (-20 gold)');
      openDialog('Finn', ['Poção fresquinha! Volte sempre.', '(Pressione E de novo para comprar outra por 20 gold)']);
    } else {
      openDialog('Finn', ['Poções por apenas 20 gold, amigo!', 'Hmm... você está sem gold. Derrote alguns monstros!']);
    }
  });

  addNpc('Luna', -4, 16, { shirt: 0xd85c8a, pants: 0x8a4a6a, hair: 0x3a2c50 }, () => {
    openDialog('Luna', [
      'Dizem que o Guardião de Pedra guarda um tesouro antigo...',
      'Mas ninguém que entrou nas ruínas voltou igual.',
      'Se você tem level 4 ou mais, talvez tenha uma chance!',
    ]);
  });
}

// ---------- Chests ----------
function addChest(x, z, contents) {
  const g = new THREE.Group();
  const base = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.6, 0.7), mat(0x8a5c2c));
  base.position.y = 0.3;
  const lid = new THREE.Mesh(new THREE.BoxGeometry(1.04, 0.35, 0.74), mat(0x6e4a20));
  lid.geometry.translate(0, 0.1, -0.35);
  lid.position.set(0, 0.6, 0.35);
  const lock = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.24, 0.08), mat(0xffd76a));
  lock.position.set(0, 0.45, 0.38);
  g.add(base, lid, lock);
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  g.position.set(x, 0, z);
  scene.add(g);
  colliders.push({ x, z, r: 0.7 });
  const chest = { x, z, group: g, lid, contents, opened: false };
  chests.push(chest);
  interactables.push({ kind: 'chest', chest, x, z, label: 'Abrir baú', r: 2.0 });
}

function buildChests() {
  addChest(34, 6, { gold: 35 });
  addChest(-35, 20, { potion: 2 });
  addChest(6, -36, { ether: 2, potion: 1 });
  addChest(RUINS.x + 3, RUINS.z - 2, { gold: 60, ether: 1 });
}

// ---------- Monsters ----------
const MONSTER_TYPES = {
  slime: { name: 'Slime', hp: 30, atk: 8, def: 2, xp: 18, gold: 8, color: 0x57c15a },
  bat: { name: 'Morcego Sombrio', hp: 26, atk: 11, def: 1, xp: 22, gold: 11, color: 0x6a4f9a },
  wolf: { name: 'Lobo da Névoa', hp: 48, atk: 14, def: 4, xp: 38, gold: 18, color: 0x8d99a6 },
  golem: { name: 'Guardião de Pedra', hp: 170, atk: 20, def: 8, xp: 200, gold: 150, color: 0x8f8578, boss: true, modelScale: 1.15 },
};

let monsterSeq = 0;
function spawnMonster(type, x, z, wanderR = 6) {
  const t = MONSTER_TYPES[type];
  const model = MONSTER_FACTORIES[type](t.color);
  model.position.set(x, 0, z);
  model.scale.setScalar(t.modelScale || 1);
  scene.add(model);
  const m = {
    id: monsterSeq++, type, model,
    home: { x, z }, wanderR,
    dir: rand(0, Math.PI * 2), timer: rand(1, 4),
    cool: 0, dead: false,
  };
  monsters.push(m);
  return m;
}

function buildMonsters() {
  for (let i = 0; i < 4; i++) spawnMonster('slime', rand(-16, 16), rand(12, 30), 5);
  for (let i = 0; i < 3; i++) spawnMonster('bat', rand(-40, -22), rand(-2, 16), 7);
  for (let i = 0; i < 3; i++) spawnMonster('wolf', rand(20, 38), rand(0, 18), 8);
  spawnMonster('golem', RUINS.x, RUINS.z - 3, 2.5);
}

// ---------- Player ----------
const player = {
  level: 1, xp: 0,
  maxHp: 60, hp: 60,
  maxMp: 30, mp: 30,
  atk: 12, def: 5,
  gold: 30,
};
const inv = { potion: 1, ether: 0 };

const playerModel = makeHuman({ shirt: 0x2f9e5f, pants: 0x35507a, hair: 0x3a2c1a });
playerModel.position.set(SPAWN.x, 0, SPAWN.z);
scene.add(playerModel);

function xpNeeded(lv) { return 40 + lv * 35; }

function gainXp(amount) {
  player.xp += amount;
  let leveled = false;
  while (player.xp >= xpNeeded(player.level)) {
    player.xp -= xpNeeded(player.level);
    player.level++;
    player.maxHp += 12; player.maxMp += 6;
    player.atk += 3; player.def += 2;
    player.hp = player.maxHp; player.mp = player.maxMp;
    leveled = true;
    const skills = [];
    if (player.level === 3) skills.push('Cura');
    if (player.level === 5) skills.push('Relâmpago');
    toast(`Level ${player.level}! Atributos aumentaram${skills.length ? ' · Nova habilidade: ' + skills.join(', ') : ''}`, 3400);
  }
  if (leveled) sfx.levelup();
  updateHud();
}

// ---------- Input ----------
const keys = {};
let state = 'title';

addEventListener('keydown', (e) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault();
  keys[e.key.toLowerCase()] = true;
  onKeyPress(e.key.toLowerCase());
});
addEventListener('keyup', (e) => { keys[e.key.toLowerCase()] = false; });

function onKeyPress(k) {
  if (state === 'title') return;
  if (state === 'dialog') {
    if (k === 'e' || k === ' ' || k === 'enter') advanceDialog();
    return;
  }
  if (state === 'battle') {
    if (!battle.awaitingInput) return;
    if (battle.submenu === 'skill') {
      if (k === 'escape') { closeSubmenu(); setActionsEnabled(true); }
      const idx = '1234'.indexOf(k);
      if (idx >= 0 && battle.subItems && battle.subItems[idx]) battle.subItems[idx].click();
    } else if (battle.submenu === 'item') {
      if (k === 'escape') { closeSubmenu(); setActionsEnabled(true); }
      const idx = '12'.indexOf(k);
      if (idx >= 0 && battle.subItems && battle.subItems[idx]) battle.subItems[idx].click();
    } else {
      if (k === '1') doAction('attack');
      if (k === '4') doAction('flee');
      if (k === '2') { openSubmenu('skill'); actionsEl.querySelectorAll('button').forEach((b) => (b.disabled = true)); }
      if (k === '3') { openSubmenu('item'); actionsEl.querySelectorAll('button').forEach((b) => (b.disabled = true)); }
    }
    return;
  }
  if (state === 'menu') {
    if (k === 'escape' || k === 'm') closeMenu();
    return;
  }
  if (state === 'world') {
    if (k === 'escape' || k === 'm') openMenu();
    if (k === 'e') tryInteract();
  }
}

// ---------- Dialog ----------
const dialogEl = document.getElementById('dialog');
const dialogNameEl = document.getElementById('dialog-name');
const dialogTextEl = document.getElementById('dialog-text');
let dialogQueue = [], dialogFull = '', dialogChar = 0, dialogTimer = null, dialogDone = null;

function openDialog(name, lines, onDone) {
  state = 'dialog';
  dialogQueue = [...lines];
  dialogDone = onDone || null;
  dialogNameEl.textContent = name;
  dialogEl.classList.remove('hidden');
  hintEl.classList.add('hidden');
  nextDialogLine();
}

function nextDialogLine() {
  if (!dialogQueue.length) {
    dialogEl.classList.add('hidden');
    const cb = dialogDone; dialogDone = null;
    state = 'world';
    if (cb) cb();
    return;
  }
  dialogFull = dialogQueue.shift();
  dialogChar = 0;
  dialogTextEl.textContent = '';
  clearInterval(dialogTimer);
  dialogTimer = setInterval(() => {
    dialogChar++;
    dialogTextEl.textContent = dialogFull.slice(0, dialogChar);
    if (dialogChar >= dialogFull.length) clearInterval(dialogTimer);
  }, 18);
}

function advanceDialog() {
  if (dialogChar < dialogFull.length) {
    clearInterval(dialogTimer);
    dialogChar = dialogFull.length;
    dialogTextEl.textContent = dialogFull;
  } else {
    nextDialogLine();
  }
}

// ---------- Toast / popup ----------
const toastEl = document.getElementById('toast');
let toastTimer = null;
function toast(text, dur = 2400) {
  toastEl.textContent = text;
  toastEl.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.add('hidden'), dur);
}

function worldToScreen(v) {
  const p = v.clone().project(camera);
  return { x: (p.x * 0.5 + 0.5) * innerWidth, y: (-p.y * 0.5 + 0.5) * innerHeight };
}
function popupAt(worldPos, text, color = '#ffffff') {
  const s = worldToScreen(worldPos.clone().add(new THREE.Vector3(0, 2, 0)));
  const el = document.createElement('div');
  el.className = 'dmg-pop';
  el.style.left = s.x + 'px';
  el.style.top = s.y + 'px';
  el.style.color = color;
  el.textContent = text;
  document.getElementById('popups').appendChild(el);
  setTimeout(() => el.remove(), 1050);
}

// ---------- HUD ----------
const hpFill = document.getElementById('hp-fill');
const mpFill = document.getElementById('mp-fill');
const xpFill = document.getElementById('xp-fill');
const hpText = document.getElementById('hp-text');
const mpText = document.getElementById('mp-text');
const lvlEl = document.getElementById('lvl');
const goldEl = document.getElementById('gold');
const hintEl = document.getElementById('hint');

function updateHud() {
  hpFill.style.width = (player.hp / player.maxHp) * 100 + '%';
  mpFill.style.width = (player.mp / player.maxMp) * 100 + '%';
  xpFill.style.width = (player.xp / xpNeeded(player.level)) * 100 + '%';
  hpText.textContent = `${Math.ceil(player.hp)}/${player.maxHp}`;
  mpText.textContent = `${Math.ceil(player.mp)}/${player.maxMp}`;
  lvlEl.textContent = 'Nv ' + player.level;
  goldEl.textContent = 'Gold ' + player.gold;
}

const minimap = document.getElementById('minimap');
const mmCtx = minimap.getContext('2d');
function drawMinimap() {
  const W = minimap.width, S = W / 150;
  const cx = (wx) => (wx + 75) * S;
  const cz = (wz) => (wz + 75) * S;
  mmCtx.clearRect(0, 0, W, W);
  mmCtx.fillStyle = '#2f5c2a';
  mmCtx.fillRect(0, 0, W, W);
  mmCtx.fillStyle = '#c9a96e';
  for (const s of PATHS) {
    const x = Math.min(cx(s[0]), cx(s[2])), z = Math.min(cz(s[1]), cz(s[3]));
    const w = Math.max(3, Math.abs(cx(s[0]) - cx(s[2])));
    const h = Math.max(3, Math.abs(cz(s[1]) - cz(s[3])));
    mmCtx.fillRect(x, z, w, h);
  }
  mmCtx.fillStyle = '#3f86c9';
  mmCtx.beginPath();
  mmCtx.arc(cx(POND.x), cz(POND.z), POND.r * S, 0, 7);
  mmCtx.fill();
  mmCtx.fillStyle = '#b5b0a4';
  mmCtx.fillRect(cx(RUINS.x) - 8, cz(RUINS.z) - 8, 16, 16);
  mmCtx.fillStyle = '#e8dcc0';
  for (const [hx, hz] of houseSpots) mmCtx.fillRect(cx(hx) - 3, cz(hz) - 3, 6, 6);
  mmCtx.fillStyle = '#ffd76a';
  for (const c of chests) if (!c.opened) mmCtx.fillRect(cx(c.x) - 2, cz(c.z) - 2, 4, 4);
  mmCtx.fillStyle = '#ffdd55';
  for (const n of npcs) mmCtx.fillRect(cx(n.model.position.x) - 2, cz(n.model.position.z) - 2, 4, 4);
  for (const m of monsters) {
    if (m.dead) continue;
    mmCtx.fillStyle = MONSTER_TYPES[m.type].boss ? '#c84aff' : '#ff5544';
    mmCtx.beginPath();
    mmCtx.arc(cx(m.model.position.x), cz(m.model.position.z), MONSTER_TYPES[m.type].boss ? 4 : 2.5, 0, 7);
    mmCtx.fill();
  }
  mmCtx.fillStyle = '#ffffff';
  mmCtx.beginPath();
  mmCtx.arc(cx(playerModel.position.x), cz(playerModel.position.z), 3.2, 0, 7);
  mmCtx.fill();
}

// ---------- Menu ----------
const menuEl = document.getElementById('menu');
function openMenu() {
  state = 'menu';
  renderMenu();
  menuEl.classList.remove('hidden');
  sfx.select();
}
function closeMenu() {
  menuEl.classList.add('hidden');
  state = 'world';
}
function renderMenu() {
  document.getElementById('menu-stats').innerHTML = [
    ['Nível', player.level],
    ['HP', `${Math.ceil(player.hp)} / ${player.maxHp}`],
    ['MP', `${Math.ceil(player.mp)} / ${player.maxMp}`],
    ['Ataque', player.atk],
    ['Defesa', player.def],
    ['XP', `${player.xp} / ${xpNeeded(player.level)}`],
    ['Gold', player.gold],
  ].map(([k, v]) => `<div><span>${k}</span><span>${v}</span></div>`).join('');
  document.getElementById('menu-items').innerHTML = `
    <div class="item-row"><span>🧪 Poção <small style="color:#9fb4d8">(cura 50 HP)</small></span>
      <span>x${inv.potion} <button data-use="potion">Usar</button></span></div>
    <div class="item-row"><span>🔮 Éter <small style="color:#9fb4d8">(+20 MP)</small></span>
      <span>x${inv.ether} <button data-use="ether">Usar</button></span></div>`;
  document.querySelectorAll('#menu-items button').forEach((b) => {
    b.onclick = () => useItemOverworld(b.dataset.use);
  });
}
function useItemOverworld(kind) {
  if (kind === 'potion') {
    if (inv.potion < 1) return toast('Sem poções!', 1400);
    if (player.hp >= player.maxHp) return toast('HP já está cheio', 1400);
    inv.potion--;
    player.hp = Math.min(player.maxHp, player.hp + 50);
    sfx.heal();
    popupAt(playerModel.position, '+50', '#7dff9b');
  } else if (kind === 'ether') {
    if (inv.ether < 1) return toast('Sem éteres!', 1400);
    if (player.mp >= player.maxMp) return toast('MP já está cheio', 1400);
    inv.ether--;
    player.mp = Math.min(player.maxMp, player.mp + 20);
    sfx.heal();
    popupAt(playerModel.position, '+20 MP', '#7db4ff');
  }
  updateHud();
  renderMenu();
}
document.getElementById('btn-save').onclick = () => { saveGame(); toast('Jogo salvo!', 1600); };
document.getElementById('btn-mute').onclick = (e) => {
  muted = !muted;
  e.target.textContent = 'Som: ' + (muted ? 'OFF' : 'ON');
};
document.getElementById('btn-close').onclick = closeMenu;

// ---------- Skills ----------
const SKILLS = [
  { id: 'fire', name: 'Bola de Fogo', mp: 8, minLvl: 1, desc: 'Dano mágico forte' },
  { id: 'heal', name: 'Cura', mp: 6, minLvl: 3, desc: 'Recupera 45% do HP' },
  { id: 'bolt', name: 'Relâmpago', mp: 12, minLvl: 5, desc: 'Dano elétrico brutal' },
];
function knownSkills() { return SKILLS.filter((s) => player.level >= s.minLvl); }

// ---------- Battle ----------
const battleUi = document.getElementById('battle-ui');
const battleMsg = document.getElementById('battle-msg');
const actionsEl = document.getElementById('actions');
const submenuEl = document.getElementById('submenu');
const battle = {
  active: false, enemy: null, enemyModel: null,
  awaitingInput: false, submenu: null, subItems: null,
  worldReturn: null, monsterRef: null,
};

function setBattleMsg(t) { battleMsg.textContent = t; }

function setActionsEnabled(on) {
  actionsEl.querySelectorAll('button').forEach((b) => (b.disabled = !on));
}

function startBattle(monsterRef) {
  const type = MONSTER_TYPES[monsterRef.type];
  state = 'battle';
  battle.monsterRef = monsterRef;
  battle.submenu = null;
  submenuEl.classList.add('hidden');
  battle.enemy = {
    name: type.name, hp: type.hp, maxHp: type.hp,
    atk: type.atk, def: type.def, xp: type.xp, gold: type.gold, boss: !!type.boss,
  };
  battle.worldReturn = playerModel.position.clone();

  playerModel.position.set(ARENA.x - 4.5, 0, ARENA.z);
  playerModel.rotation.set(0, Math.PI / 2, 0);
  if (battle.enemyModel) scene.remove(battle.enemyModel);
  battle.enemyModel = MONSTER_FACTORIES[monsterRef.type](type.color);
  battle.enemyModel.scale.setScalar(type.modelScale || 1);
  battle.enemyModel.position.set(ARENA.x + 4.5, 0, ARENA.z);
  battle.enemyModel.rotation.set(0, -Math.PI / 2, 0);
  scene.add(battle.enemyModel);

  document.getElementById('enemy-name').textContent = type.name;
  hintEl.classList.add('hidden');
  battleUi.classList.remove('hidden');
  updateEnemyBar();
  setActionsEnabled(false);

  setBattleMsg(type.boss
    ? 'O Guardião de Pedra desperta com um rugido ensurdecedor!'
    : `Um ${type.name} selvagem apareceu!`);
  sfx.hit();
  setTimeout(() => { if (state === 'battle') playerTurn(); }, 1100);
}

function updateEnemyBar() {
  const e = battle.enemy;
  document.getElementById('ehp-fill').style.width = Math.max(0, e.hp / e.maxHp) * 100 + '%';
  document.getElementById('ehp-text').textContent = `${Math.max(0, Math.ceil(e.hp))}/${e.maxHp}`;
}

function playerTurn() {
  battle.awaitingInput = true;
  setActionsEnabled(true);
  setBattleMsg('O que você vai fazer?');
}

function openSubmenu(kind) {
  battle.submenu = kind;
  battle.subItems = [];
  submenuEl.innerHTML = '';
  if (kind === 'skill') {
    const skills = knownSkills();
    if (!skills.length) return;
    skills.forEach((s) => {
      const b = document.createElement('button');
      b.innerHTML = `${s.name} <small>${s.mp} MP · ${s.desc}</small>`;
      b.disabled = player.mp < s.mp;
      b.onclick = () => { closeSubmenu(); useSkill(s); };
      submenuEl.appendChild(b);
      battle.subItems.push(b);
    });
  } else if (kind === 'item') {
    [['potion', '🧪 Poção', 'Cura 50 HP'], ['ether', '🔮 Éter', '+20 MP']].forEach(([id, label, desc]) => {
      const b = document.createElement('button');
      b.innerHTML = `${label} x${inv[id]} <small>${desc}</small>`;
      b.disabled = inv[id] < 1;
      b.onclick = () => { closeSubmenu(); useItemBattle(id); };
      submenuEl.appendChild(b);
      battle.subItems.push(b);
    });
  }
  submenuEl.classList.remove('hidden');
  sfx.select();
}
function closeSubmenu() {
  battle.submenu = null;
  battle.subItems = null;
  submenuEl.classList.add('hidden');
}

async function lunge(model, targetPos, dist) {
  const start = model.position.clone();
  const dir = targetPos.clone().sub(start).setY(0).normalize();
  await tween(0.18, (k) => model.position.copy(start).addScaledVector(dir, dist * easeOut(k)));
  await tween(0.2, (k) => model.position.copy(start).addScaledVector(dir, dist * (1 - k)));
  model.position.copy(start);
}

function flashModel(model, color = 0xff2222) {
  const meshes = [];
  model.traverse((o) => {
    if (o.isMesh && o.material && o.material.emissive) {
      meshes.push([o.material, o.material.emissive.getHex(), o.material.emissiveIntensity]);
      o.material.emissive.setHex(color);
      o.material.emissiveIntensity = 0.9;
    }
  });
  setTimeout(() => meshes.forEach(([m, c, i]) => { m.emissive.setHex(c); m.emissiveIntensity = i; }), 180);
}

function shakeModel(model) {
  const start = model.position.clone();
  tween(0.28, (k) => {
    model.position.x = start.x + Math.sin(k * 40) * 0.12 * (1 - k);
  }).then(() => { model.position.copy(start); });
}

function calcDamage(atk, def, mult = 1) {
  const base = atk * mult * rand(0.85, 1.15) - def * 0.5;
  return Math.max(1, Math.round(base));
}

async function playerBasicAttack() {
  setBattleMsg('Você ataca!');
  await lunge(playerModel, battle.enemyModel.position, 3.2);
  const crit = Math.random() < 0.1;
  const dmg = Math.round(calcDamage(player.atk, battle.enemy.def) * (crit ? 1.6 : 1));
  battle.enemy.hp -= dmg;
  sfx[crit ? 'crit' : 'hit']();
  flashModel(battle.enemyModel);
  shakeModel(battle.enemyModel);
  popupAt(battle.enemyModel.position, (crit ? 'CRIT ' : '') + '-' + dmg, crit ? '#ffd76a' : '#ff7a6b');
  updateEnemyBar();
  await sleep(650);
  await afterPlayerAction();
}

async function useSkill(s) {
  battle.awaitingInput = false;
  setActionsEnabled(false);
  player.mp -= s.mp;
  updateHud();
  if (s.id === 'heal') {
    const amount = Math.round(player.maxHp * 0.45);
    player.hp = Math.min(player.maxHp, player.hp + amount);
    sfx.heal();
    popupAt(playerModel.position, '+' + amount, '#7dff9b');
    setBattleMsg(`Você usou ${s.name}! Recuperou ${amount} HP.`);
    updateHud();
    await sleep(900);
  } else {
    setBattleMsg(`Você conjura ${s.name}!`);
    const color = s.id === 'fire' ? 0xff5522 : 0x77aaff;
    const light = new THREE.PointLight(color, 30, 18);
    light.position.copy(battle.enemyModel.position).add(new THREE.Vector3(0, 2.5, 0));
    scene.add(light);
    if (s.id === 'fire') sfx.fire(); else sfx.crit();
    await sleep(350);
    const dmg = calcDamage(player.atk + 4, battle.enemy.def, s.id === 'bolt' ? 2.4 : 1.6);
    battle.enemy.hp -= dmg;
    flashModel(battle.enemyModel, color);
    shakeModel(battle.enemyModel);
    popupAt(battle.enemyModel.position, '-' + dmg, s.id === 'fire' ? '#ff9a4a' : '#7db4ff');
    scene.remove(light);
    updateEnemyBar();
    await sleep(700);
  }
  await afterPlayerAction();
}

async function useItemBattle(id) {
  battle.awaitingInput = false;
  setActionsEnabled(false);
  if (id === 'potion' && inv.potion > 0) {
    inv.potion--;
    player.hp = Math.min(player.maxHp, player.hp + 50);
    sfx.heal();
    popupAt(playerModel.position, '+50', '#7dff9b');
    setBattleMsg('Você bebeu uma Poção!');
  } else if (id === 'ether' && inv.ether > 0) {
    inv.ether--;
    player.mp = Math.min(player.maxMp, player.mp + 20);
    sfx.heal();
    popupAt(playerModel.position, '+20 MP', '#7db4ff');
    setBattleMsg('Você usou um Éter!');
  }
  updateHud();
  await sleep(800);
  await afterPlayerAction();
}

async function afterPlayerAction() {
  if (battle.enemy.hp <= 0) { await victory(); return; }
  await enemyTurn();
}

async function enemyTurn() {
  const e = battle.enemy;
  const special = e.boss && Math.random() < 0.35;
  if (special) {
    setBattleMsg(`${e.name} usa Investida Terrena!`);
    await tween(0.3, (k) => { battle.enemyModel.position.y = Math.sin(k * Math.PI) * 2.2; });
    const dmg = Math.round(calcDamage(e.atk, player.def, 1.5));
    hurtPlayer(dmg);
    sfx.crit();
    popupAt(playerModel.position, '-' + dmg, '#ff5544');
    battle.enemyModel.position.y = 0;
    await sleep(500);
  } else {
    setBattleMsg(`${e.name} ataca!`);
    await lunge(battle.enemyModel, playerModel.position, 3.2);
    const dmg = calcDamage(e.atk, player.def);
    hurtPlayer(dmg);
    sfx.hit();
    popupAt(playerModel.position, '-' + dmg, '#ff7a6b');
    await sleep(600);
  }
  if (player.hp <= 0) { await defeat(); return; }
  playerTurn();
}

function hurtPlayer(dmg) {
  player.hp = Math.max(0, player.hp - dmg);
  const flash = document.getElementById('flash');
  flash.style.opacity = 0.28;
  setTimeout(() => (flash.style.opacity = 0), 120);
  updateHud();
}

async function doAction(act) {
  if (!battle.awaitingInput || state !== 'battle') return;
  battle.awaitingInput = false;
  setActionsEnabled(false);
  closeSubmenu();
  if (act === 'attack') { await playerBasicAttack(); return; }
  if (act === 'skill') { openSubmenu('skill'); battle.awaitingInput = true; return; }
  if (act === 'item') { openSubmenu('item'); battle.awaitingInput = true; return; }
  if (act === 'flee') { await tryFlee(); return; }
}

async function tryFlee() {
  if (battle.enemy.boss) {
    setBattleMsg('O Guardião bloqueia sua fuga!');
    await sleep(900);
    await enemyTurn();
    return;
  }
  if (Math.random() < 0.6) {
    setBattleMsg('Você fugiu com sucesso!');
    sfx.flee();
    await sleep(800);
    endBattle(false);
  } else {
    setBattleMsg('A fuga falhou!');
    await sleep(800);
    await enemyTurn();
  }
}

async function victory() {
  const e = battle.enemy;
  const ref = battle.monsterRef;
  setBattleMsg(`${e.name} foi derrotado!`);
  sfx.victory();
  await tween(0.6, (k) => {
    battle.enemyModel.rotation.z = k * Math.PI * 0.5;
    battle.enemyModel.position.y = -k * 0.4;
    battle.enemyModel.scale.setScalar((MONSTER_TYPES[ref.type].modelScale || 1) * (1 - k * 0.4));
  });
  battle.enemyModel.visible = false;
  player.gold += e.gold;
  toast(`+${e.xp} XP · +${e.gold} gold`, 2600);
  sfx.gold();
  updateHud();
  await sleep(900);
  gainXp(e.xp);
  if (ref) {
    ref.dead = true;
    scene.remove(ref.model);
    if (e.boss) {
      flags.bossDown = true;
      document.getElementById('objective').textContent = 'Aetheria está em paz. Explore e faça o que quiser, herói!';
      setTimeout(() => toast('O Guardião de Pedra caiu! Você completou a missão de Aetheria!', 6000), 1000);
    }
  }
  await sleep(600);
  endBattle(true);
}

async function defeat() {
  setBattleMsg('Você foi derrotado... tudo escurece.');
  await sleep(1600);
  player.hp = Math.ceil(player.maxHp / 2);
  player.mp = player.maxMp;
  player.gold = Math.floor(player.gold * 0.9);
  for (const m of monsters) {
    if (!m.dead) { m.model.position.set(m.home.x, 0, m.home.z); m.cool = 2; }
  }
  playerModel.position.set(SPAWN.x, 0, SPAWN.z);
  playerModel.rotation.set(0, Math.PI, 0);
  battle.worldReturn = new THREE.Vector3(SPAWN.x, 0, SPAWN.z);
  await sleep(200);
  endBattle(false);
  toast('Você acorda na vila, ferido mas vivo...', 3200);
  updateHud();
}

function endBattle(won = true) {
  battle.active = false;
  battle.awaitingInput = false;
  if (!won && battle.monsterRef && !battle.monsterRef.dead) {
    const m = battle.monsterRef;
    m.model.position.set(m.home.x, 0, m.home.z);
    m.cool = 3;
  }
  if (battle.enemyModel) { scene.remove(battle.enemyModel); battle.enemyModel = null; }
  if (battle.worldReturn) playerModel.position.copy(battle.worldReturn);
  playerModel.rotation.set(0, playerModel.rotation.y, 0);
  battleUi.classList.add('hidden');
  closeSubmenu();
  state = 'world';
  encounterCool = 1.2;
  updateHud();
}

actionsEl.querySelectorAll('button').forEach((b) => {
  b.addEventListener('click', () => doAction(b.dataset.act));
});

// ---------- Interaction ----------
let nearestInteract = null;
function updateInteractHint() {
  nearestInteract = null;
  let best = 1e9;
  for (const it of interactables) {
    if (it.kind === 'chest' && it.chest.opened) continue;
    const ix = it.kind === 'npc' ? it.npc.model.position.x : it.x;
    const iz = it.kind === 'npc' ? it.npc.model.position.z : it.z;
    const d = Math.hypot(playerModel.position.x - ix, playerModel.position.z - iz);
    if (d < it.r && d < best) { best = d; nearestInteract = it; }
  }
  if (nearestInteract && state === 'world') {
    hintEl.innerHTML = `<b>[E]</b> ${nearestInteract.label}`;
    hintEl.classList.remove('hidden');
  } else {
    hintEl.classList.add('hidden');
  }
}

function tryInteract() {
  if (!nearestInteract) return;
  const it = nearestInteract;
  if (it.kind === 'npc') {
    it.npc.model.rotation.y = Math.atan2(
      playerModel.position.x - it.npc.model.position.x,
      playerModel.position.z - it.npc.model.position.z
    );
    it.npc.talk(it.npc);
  } else if (it.kind === 'chest') {
    const c = it.chest;
    c.opened = true;
    tween(0.4, (k) => { c.lid.rotation.x = -k * 1.9; });
    sfx.gold();
    const parts = [];
    if (c.contents.gold) { player.gold += c.contents.gold; parts.push(`${c.contents.gold} gold`); }
    if (c.contents.potion) { inv.potion += c.contents.potion; parts.push(`${c.contents.potion}x Poção`); }
    if (c.contents.ether) { inv.ether += c.contents.ether; parts.push(`${c.contents.ether}x Éter`); }
    updateHud();
    openDialog('Baú', [`Você encontrou: ${parts.join(', ')}!`]);
  }
}

// ---------- Save / Load ----------
const SAVE_KEY = 'aetheria-save-v1';
function saveGame() {
  const data = {
    player, inv, flags,
    pos: { x: playerModel.position.x, z: playerModel.position.z },
    chests: chests.map((c) => c.opened),
    deadMonsters: monsters.filter((m) => m.dead).map((m) => m.id),
  };
  localStorage.setItem(SAVE_KEY, JSON.stringify(data));
}
function hasSave() { return !!localStorage.getItem(SAVE_KEY); }
function loadGame() {
  const raw = localStorage.getItem(SAVE_KEY);
  if (!raw) return false;
  try {
    const d = JSON.parse(raw);
    Object.assign(player, d.player);
    Object.assign(inv, d.inv);
    Object.assign(flags, d.flags);
    playerModel.position.set(d.pos.x, 0, d.pos.z);
    d.chests.forEach((opened, i) => {
      if (opened && chests[i]) {
        chests[i].opened = true;
        chests[i].lid.rotation.x = -1.9;
      }
    });
    d.deadMonsters.forEach((id) => {
      const m = monsters.find((mm) => mm.id === id);
      if (m && !m.dead) { m.dead = true; scene.remove(m.model); }
    });
    updateHud();
    return true;
  } catch (e) {
    return false;
  }
}

// ---------- Movement & collision ----------
let encounterCool = 0;
let walkTime = 0;

function collide(pos, radius) {
  for (const c of colliders) {
    const dx = pos.x - c.x, dz = pos.z - c.z;
    const d = Math.hypot(dx, dz);
    const min = c.r + radius;
    if (d < min && d > 0.0001) {
      pos.x = c.x + (dx / d) * min;
      pos.z = c.z + (dz / d) * min;
    }
  }
  pos.x = clamp(pos.x, -72, 72);
  pos.z = clamp(pos.z, -72, 72);
}

function updatePlayer(dt) {
  const mv = new THREE.Vector3();
  if (keys['w'] || keys['arrowup']) mv.z -= 1;
  if (keys['s'] || keys['arrowdown']) mv.z += 1;
  if (keys['a'] || keys['arrowleft']) mv.x -= 1;
  if (keys['d'] || keys['arrowright']) mv.x += 1;
  const moving = mv.lengthSq() > 0;
  if (moving) {
    mv.normalize();
    const speed = keys['shift'] ? 9 : 5.6;
    playerModel.position.addScaledVector(mv, speed * dt);
    collide(playerModel.position, 0.5);
    const target = Math.atan2(mv.x, mv.z);
    const cur = playerModel.rotation.y;
    let diff = target - cur;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    playerModel.rotation.y = cur + diff * Math.min(1, dt * 12);
  }
  const limbs = playerModel.userData.limbs;
  walkTime += moving ? dt * (keys['shift'] ? 13 : 9) : 0;
  const swing = moving ? Math.sin(walkTime) * 0.55 : 0;
  limbs.armL.rotation.x = swing;
  limbs.armR.rotation.x = -swing;
  limbs.legL.rotation.x = -swing;
  limbs.legR.rotation.x = swing;
  playerModel.position.y = moving ? Math.abs(Math.sin(walkTime)) * 0.08 : 0;
}

function updateEntities(dt) {
  for (const npc of npcs) {
    npc.timer -= dt;
    if (npc.timer <= 0) {
      npc.timer = rand(1.5, 4);
      npc.dir = rand(0, Math.PI * 2);
      npc.walking = Math.random() < 0.6;
    }
    if (npc.walking && state !== 'dialog') {
      const p = npc.model.position;
      p.x += Math.sin(npc.dir) * npc.speed * dt;
      p.z += Math.cos(npc.dir) * npc.speed * dt;
      if (Math.hypot(p.x - npc.home.x, p.z - npc.home.z) > npc.wanderR) {
        npc.dir = Math.atan2(npc.home.x - p.x, npc.home.z - p.z);
      }
      collide(p, 0.5);
      const l = npc.model.userData.limbs;
      const s = Math.sin(performance.now() * 0.008) * 0.4;
      l.armL.rotation.x = s; l.armR.rotation.x = -s;
      l.legL.rotation.x = -s; l.legR.rotation.x = s;
    }
  }

  for (const m of monsters) {
    if (m.dead) continue;
    m.cool = Math.max(0, m.cool - dt);
    const t = MONSTER_TYPES[m.type];
    const dist = Math.hypot(playerModel.position.x - m.model.position.x, playerModel.position.z - m.model.position.z);
    const aggro = t.boss ? 3.2 : 5.5;

    if (state === 'world' && dist < aggro && m.cool <= 0) {
      const dir = Math.atan2(
        playerModel.position.x - m.model.position.x,
        playerModel.position.z - m.model.position.z
      );
      const speed = t.boss ? 2.2 : 3.4;
      m.model.position.x += Math.sin(dir) * speed * dt;
      m.model.position.z += Math.cos(dir) * speed * dt;
      m.model.rotation.y = dir;
    } else {
      m.timer -= dt;
      if (m.timer <= 0) {
        m.timer = rand(1.5, 4);
        m.dir = rand(0, Math.PI * 2);
        m.walking = !t.boss && Math.random() < 0.55;
      }
      if (m.walking) {
        const p = m.model.position;
        p.x += Math.sin(m.dir) * 0.9 * dt;
        p.z += Math.cos(m.dir) * 0.9 * dt;
        if (Math.hypot(p.x - m.home.x, p.z - m.home.z) > m.wanderR) {
          m.dir = Math.atan2(m.home.x - p.x, m.home.z - p.z);
        }
        m.model.rotation.y = m.dir;
      }
    }
    collide(m.model.position, 0.5);

    if (m.type === 'slime') {
      const body = m.model.userData.body;
      const sq = 1 + Math.sin(performance.now() * 0.006 + m.id) * 0.12;
      body.scale.set(sq, 1.5 - sq * 0.5, sq);
    } else if (m.type === 'bat') {
      const f = Math.sin(performance.now() * 0.02) * 0.6;
      m.model.userData.wings[0].rotation.z = f;
      m.model.userData.wings[1].rotation.z = -f;
      m.model.position.y = Math.abs(Math.sin(performance.now() * 0.003 + m.id)) * 0.4;
    } else if (m.type === 'wolf') {
      m.model.userData.tail.rotation.x = Math.sin(performance.now() * 0.01) * 0.3;
    }

    if (state === 'world' && encounterCool <= 0 && dist < 1.5 && m.cool <= 0) {
      startBattle(m);
    }
  }
}

function updateCamera(dt) {
  let desired, look;
  if (state === 'battle') {
    desired = new THREE.Vector3(ARENA.x, 6.8, ARENA.z + 13.5);
    look = new THREE.Vector3(ARENA.x, 1.4, ARENA.z);
  } else {
    desired = new THREE.Vector3(
      playerModel.position.x,
      playerModel.position.y + 13,
      playerModel.position.z + 11
    );
    look = playerModel.position.clone().add(new THREE.Vector3(0, 1.2, 0));
  }
  const k = 1 - Math.exp(-dt * 4.5);
  camera.position.lerp(desired, k);
  camLook.lerp(look, k);
  camera.lookAt(camLook);
  const focus = state === 'battle' ? ARENA : playerModel.position;
  sun.position.set(focus.x + 22, 32, focus.z + 14);
  sun.target.position.set(focus.x, 0, focus.z);
}
const camLook = new THREE.Vector3(0, 0, 20);

function updateAmbient() {
  const t = performance.now() * 0.001;
  if (water) water.position.y = 0.3 + Math.sin(t * 1.4) * 0.04;
  if (cloudMesh) cloudMesh.position.x = Math.sin(t * 0.02) * 6;
}

// ---------- Main loop ----------
const clock = new THREE.Clock();
function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  updateTweens(dt);
  updateAmbient();

  if (state === 'world') {
    encounterCool = Math.max(0, encounterCool - dt);
    updatePlayer(dt);
    updateEntities(dt);
    updateInteractHint();
    drawMinimap();
  } else if (state === 'battle') {
    updateEntities(dt);
  } else if (state === 'dialog') {
    updateEntities(dt);
    drawMinimap();
  }

  updateCamera(dt);
  renderer.render(scene, camera);
}

// ---------- Boot ----------
buildGround();
buildWater();
buildTrees();
buildGrassAndRocks();
makeHouse(14, 2, -0.5);
makeHouse(-16, 4, 0.6);
buildRuins();
buildArena();
buildClouds();
buildChests();
buildNpcs();
buildMonsters();
updateHud();

document.getElementById('btn-continue').disabled = !hasSave();
document.getElementById('btn-new').onclick = () => {
  sfx.select();
  document.getElementById('title-screen').classList.add('hidden');
  document.getElementById('hud').classList.remove('hidden');
  state = 'world';
  setTimeout(() => openDialog('Aetheria', [
    'Bem-vindo a Aetheria, jovem aventureiro!',
    'Monstros vagam pelos campos, florestas e ruínas.',
    'Fale com os aldeões (E), abra baús e fique mais forte...',
    '...e enfrente o Guardião de Pedra nas ruínas ao norte. Boa sorte!',
  ]), 400);
};
document.getElementById('btn-continue').onclick = () => {
  sfx.select();
  if (loadGame()) {
    document.getElementById('title-screen').classList.add('hidden');
    document.getElementById('hud').classList.remove('hidden');
    state = 'world';
    toast('Jogo carregado!', 1800);
  }
};

animate();
