import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';

// ---------- Core ----------
const canvas = document.getElementById('game');
const IS_TOUCH = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, IS_TOUCH ? 1.1 : 1.75));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = IS_TOUCH ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap; // v3.17: PCF simples no touch (mais leve)
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x8ecae6);
scene.fog = new THREE.Fog(0x9fd4ea, 60, 175);

const camera = new THREE.PerspectiveCamera(52, innerWidth / innerHeight, 0.1, 400);
camera.position.set(0, 20, 40);

const hemi = new THREE.HemisphereLight(0xcfe8ff, 0x6a8a56, 0.85);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff2d8, 2.3);
sun.castShadow = true;
const shadowRes = IS_TOUCH ? 1024 : 2048;
sun.shadow.mapSize.set(shadowRes, shadowRes);
sun.shadow.camera.left = -38;
sun.shadow.camera.right = 38;
sun.shadow.camera.top = 38;
sun.shadow.camera.bottom = -38;
sun.shadow.camera.near = 1;
sun.shadow.camera.far = 130;
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.045;
scene.add(sun);
scene.add(sun.target);
// luz de preenchimento fria (da volume nas faces na sombra, estilo shader)
const fillLight = new THREE.DirectionalLight(0x88aaff, 0.55);
fillLight.position.set(-30, 42, -24);
scene.add(fillLight);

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
const easeInOut = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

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

// ---------- Partículas / FX ----------
const particleSprite = (() => {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.4, 'rgba(255,255,255,0.6)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
})();

const particles = [];
function spawnBurst(pos, { count = 30, color = 0xffffff, speed = 5, size = 0.35, life = 0.7, gravity = 4 } = {}) {
  const geo = new THREE.BufferGeometry();
  const arr = new Float32Array(count * 3);
  const vels = [];
  for (let i = 0; i < count; i++) {
    arr[i * 3] = pos.x; arr[i * 3 + 1] = pos.y; arr[i * 3 + 2] = pos.z;
    vels.push(new THREE.Vector3(rand(-1, 1), rand(-1, 1), rand(-1, 1)).normalize().multiplyScalar(speed * rand(0.3, 1)));
  }
  geo.setAttribute('position', new THREE.BufferAttribute(arr, 3));
  const mtl = new THREE.PointsMaterial({
    size, map: particleSprite, color, transparent: true, opacity: 1,
    depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const pts = new THREE.Points(geo, mtl);
  scene.add(pts);
  particles.push({ pts, vels, t: 0, life, gravity, size });
}
function updateParticles(dt) {
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.t += dt;
    const k = p.t / p.life;
    const attr = p.pts.geometry.attributes.position;
    for (let j = 0; j < p.vels.length; j++) {
      const v = p.vels[j];
      attr.setXYZ(j, attr.getX(j) + v.x * dt, attr.getY(j) + v.y * dt, attr.getZ(j) + v.z * dt);
      v.y -= p.gravity * dt;
      if (attr.getY(j) < 0.05) { attr.setY(j, 0.05); if (v.y < 0) v.y = -v.y * 0.35; }
    }
    attr.needsUpdate = true;
    p.pts.material.opacity = Math.max(0, 1 - k);
    p.pts.material.size = p.size * (1 + k * 0.6);
    if (k >= 1) {
      scene.remove(p.pts);
      p.pts.geometry.dispose();
      p.pts.material.dispose();
      particles.splice(i, 1);
    }
  }
}

let shakeAmt = 0;
function addShake(a) { shakeAmt = Math.min(1.4, shakeAmt + a); }

const windUniform = { value: 0 };
function addWind(material, strength = 0.05) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = windUniform;
    shader.vertexShader = 'uniform float uTime;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      #ifdef USE_INSTANCING
        vec3 wip = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
      #else
        vec3 wip = vec3(0.0);
      #endif
      float windPhase = uTime * 1.5 + wip.x * 0.35 + wip.z * 0.45;
      float windAmt = max(transformed.y, 0.0) * ${strength.toFixed(3)};
      transformed.x += sin(windPhase) * windAmt;
      transformed.z += cos(windPhase * 0.9 + 1.3) * windAmt * 0.6;`
    );
  };
}

function slashArc(pos, color = 0xfff3c8, size = 1.7) {
  const g = new THREE.Group();
  const mk = (c, o) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false });
  // crescente em arco (anel parcial) que varre o golpe
  const arc = new THREE.Mesh(new THREE.RingGeometry(size * 0.38, size * 0.58, 26, 1, 0, 1.9), mk(color, 0.8));
  const edge = new THREE.Mesh(new THREE.RingGeometry(size * 0.56, size * 0.7, 26, 1, 0, 1.9), mk(0xffffff, 0.9));
  arc.add(edge);
  g.add(arc);
  g.position.copy(pos);
  g.rotation.set(rand(-0.55, 0.55), rand(0, Math.PI * 2), 0.95);
  g.scale.setScalar(0.45);
  scene.add(g);
  tween(0.28, (k) => {
    g.scale.setScalar(0.45 + k * 0.85);
    g.rotation.z = 0.95 - k * 1.9;
    arc.material.opacity = 0.8 * (1 - k * k);
    edge.material.opacity = 0.9 * (1 - k);
  }).then(() => scene.remove(g));
  spawnBurst(pos, { count: 12, color, speed: 4.5, size: 0.22, life: 0.32, gravity: 3 });
  spawnBurst(
    pos.clone().add(new THREE.Vector3(rand(-0.5, 0.5), rand(-0.1, 0.6), rand(-0.5, 0.5))),
    { count: 6, color: 0xffffff, speed: 5.5, size: 0.14, life: 0.25, gravity: 1 }
  );
}

const fadeEl = document.getElementById('fade');
async function fadeOut(dur = 300) {
  fadeEl.style.transition = `opacity ${dur}ms ease`;
  fadeEl.style.opacity = 1;
  await sleep(dur + 50);
}
function fadeIn(dur = 420) {
  fadeEl.style.transition = `opacity ${dur}ms ease`;
  fadeEl.style.opacity = 0;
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
  [0, 122, 0, 30],
  [0, 30, 0, -120],
  [0, -120, 40, -290],
  [0, -120, 150, -80],
  [150, -80, 290, -190],
  [290, -190, 400, -320],
  [0, 76, 120, 76],
  [120, 76, 280, 150],
  [120, 76, 60, 420],
  [0, 92, -110, 96],
  [-110, 96, -150, 30],
  [-150, 30, -260, 140],
  [-260, 140, -330, 230],
  [-330, 230, -430, 320],
  [-150, 30, -148, -150],
  [-110, 80, -210, 20],
  [-210, 20, -60, 20],
  [-60, 20, -130, -172],
  [-148, -150, -124, -184],
  [-124, -184, -128, -190],
];
const POND = { x: -150, z: -190, r: 20 };
const RUINS = { x: 40, z: -300 };
const SPAWN = { x: 0, z: 118 };
const VILLAGE = { x: 0, z: 80, r: 40 };
const SWAMP = { x: -430, z: 320, rx: 85, rz: 60 };
const DEEPFOREST = { x: -370, z: -170, rx: 115, rz: 90 };
const MOUNTAIN = { x: 400, z: -320, rx: 115, rz: 90 };
const FARM = { x: -150, z: 30 };
const GRAVEYARD = { x: -330, z: 230 };
const CAMP = { x: 280, z: 150 };
const MINE = { x: 330, z: -280 };
const TOWER = { x: 150, z: -80 };
const HORSE_SPOT = { x: -16, z: 104 };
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
const camBlockers = [];
const interactables = [];
const npcs = [];
const monsters = [];
const chests = [];

// ---------- Model factories ----------
const mat = (color, opts = {}) => new THREE.MeshLambertMaterial({ color, ...opts });

function pixelTex(n, painter, repeat = 1) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = n;
  const ctx = cv.getContext('2d');
  painter(ctx, n);
  const t = new THREE.CanvasTexture(cv);
  t.magFilter = THREE.NearestFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.anisotropy = 4;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function pxNoise(ctx, n, cols) {
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    ctx.fillStyle = cols[Math.floor(Math.random() * cols.length)];
    ctx.fillRect(x, y, 1, 1);
  }
}
const TEX = {
  grass: pixelTex(256, (ctx, n) => {
    const u = n / 16;
    pxNoise(ctx, n, ['#4d8f3f', '#4d8f3f', '#559a46', '#468539', '#5fa24c', '#3f7a34', '#6aae52', '#428237', '#579948', '#4a8a3c']);
    // manchas grandes de tom (variedade de campo, menos sensacao de repeticao)
    for (let i = 0; i < 60; i++) {
      ctx.fillStyle = ['#3c7a31', '#63a848', '#6fb554', '#417f36'][Math.floor(Math.random() * 4)];
      ctx.globalAlpha = 0.25;
      ctx.beginPath();
      ctx.arc(Math.random() * n, Math.random() * n, n * (0.06 + Math.random() * 0.16), 0, 6.28);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    for (let i = 0; i < 5200; i++) {
      ctx.fillStyle = Math.random() < 0.5 ? '#79bb5e' : '#386e2e';
      ctx.fillRect(Math.floor(Math.random() * n), Math.floor(Math.random() * n), 1, 2 * u);
    }
    for (let i = 0; i < 700; i++) {
      const x = Math.floor(Math.random() * (n - 3 * u)), y = Math.floor(Math.random() * (n - 3 * u));
      ctx.fillStyle = Math.random() < 0.5 ? '#2f662a' : '#83c465';
      ctx.fillRect(x, y, 2 * u, u);
      ctx.fillRect(x + u, y - u, u, 2 * u);
    }
    for (let i = 0; i < 260; i++) {
      ctx.fillStyle = Math.random() < 0.6 ? '#e8e07a' : '#f2f2e0';
      ctx.fillRect(Math.floor(Math.random() * n), Math.floor(Math.random() * n), u, u);
    }
    // pontinhos de terra
    for (let i = 0; i < 160; i++) {
      ctx.fillStyle = Math.random() < 0.5 ? '#8a7a54' : '#6e6044';
      ctx.fillRect(Math.floor(Math.random() * n), Math.floor(Math.random() * n), u, u * 2);
    }
    // quebra de tiling: manchas suaves + grao fino
    for (let i = 0; i < 40; i++) {
      const g = Math.random() < 0.5 ? 255 : 0;
      ctx.fillStyle = 'rgba(' + g + ',' + g + ',' + g + ',0.045)';
      ctx.beginPath();
      ctx.arc(Math.random() * n, Math.random() * n, n * (0.1 + Math.random() * 0.22), 0, 6.28);
      ctx.fill();
    }
    for (let i = 0; i < 5200; i++) {
      const g = 140 + Math.floor(Math.random() * 115);
      ctx.fillStyle = 'rgba(' + g + ',' + g + ',' + g + ',0.08)';
      ctx.fillRect(Math.floor(Math.random() * n), Math.floor(Math.random() * n), 1, 1);
    }
  }, 120),
  // lâminas de grama com alpha (para a grama de verdade estilo Minecraft)
  grassBlade: pixelTex(64, (ctx, n) => {
    const u = n / 16;
    const cols = ['#5da44a', '#6fbf55', '#4d8f3f', '#7fce63', '#3f7a34'];
    for (let i = 0; i < 24; i++) {
      const x = Math.floor(Math.random() * n);
      const h = Math.floor(n * (0.45 + Math.random() * 0.5));
      const w = Math.max(1, Math.floor(u * (0.5 + Math.random())));
      const c1 = cols[Math.floor(Math.random() * cols.length)];
      for (let y = 0; y < h; y++) {
        const t = y / h;
        const sway = Math.floor(Math.sin(t * 1.2 + i) * u * 0.8);
        const ww = Math.max(1, Math.round(w * (1 - t * 0.7)));
        ctx.fillStyle = y > h * 0.75 && Math.random() < 0.3 ? '#8fd874' : c1;
        ctx.fillRect(x + sway, n - 1 - y, ww, 1);
      }
    }
  }),
  bark: pixelTex(128, (ctx, n) => {
    pxNoise(ctx, n, ['#7a5230', '#6e4a2c', '#6b4426', '#825a36', '#5f3f24', '#7a5230', '#7a5230', '#75502f']);
    const u = n / 16;
    for (let x = 0; x < n; x += 3 * u + Math.floor(Math.random() * 2 * u)) {
      ctx.fillStyle = Math.random() < 0.5 ? '#4e3319' : '#573a1e';
      ctx.fillRect(x, 0, u, n);
      ctx.fillStyle = '#8f6640';
      ctx.fillRect(x + u, 0, Math.max(1, u / 2), n);
    }
    for (let i = 0; i < 10; i++) {
      const x = Math.floor(Math.random() * (n - 4 * u)), y = Math.floor(Math.random() * (n - 4 * u));
      ctx.fillStyle = '#42300f';
      ctx.fillRect(x, y, 2 * u, 2 * u);
      ctx.fillStyle = '#33250a';
      ctx.fillRect(x + u / 2, y + u / 2, u, u);
    }
    for (let i = 0; i < 60; i++) {
      ctx.fillStyle = '#5c7a3a';
      ctx.fillRect(Math.floor(Math.random() * n), Math.floor(Math.random() * n), u, u);
    }
  }),
  leaf: pixelTex(128, (ctx, n) => {
    pxNoise(ctx, n, ['#4e9440', '#4e9440', '#5aa348', '#3f8238', '#63b04f', '#356f2e', '#4e9440', '#6dbd58', '#58a846']);
    const u = n / 16;
    for (let i = 0; i < 512; i++) {
      ctx.fillStyle = '#2c5a26';
      ctx.fillRect(Math.floor(Math.random() * n), Math.floor(Math.random() * n), u, u);
    }
    for (let i = 0; i < 260; i++) {
      ctx.fillStyle = '#79c963';
      ctx.fillRect(Math.floor(Math.random() * n), Math.floor(Math.random() * n), Math.max(1, u / 2), Math.max(1, u / 2));
    }
  }, 2),
  wall: pixelTex(128, (ctx, n) => {
    pxNoise(ctx, n, ['#e8dcc0', '#e8dcc0', '#e0d2b4', '#efe4cc', '#d8c9ab', '#e8dcc0', '#e3d6ba', '#eadec4']);
    const u = n / 16;
    for (let row = 0; row < 2; row++) {
      const y0 = row * (n / 2);
      ctx.fillStyle = '#c9b896';
      ctx.fillRect(0, y0, n, u);
      ctx.fillStyle = '#f4ecd8';
      ctx.fillRect(0, y0 + u, n, Math.max(1, u / 2));
      const off = row % 2 ? 0 : n / 2;
      for (let x = off; x < n; x += n / 2) {
        ctx.fillStyle = '#c9b896';
        ctx.fillRect(x, y0, u, n / 2);
        ctx.fillStyle = '#bda887';
        ctx.fillRect(x + u, y0 + u, Math.max(1, u / 2), n / 2 - u);
      }
    }
    for (let i = 0; i < 80; i++) {
      ctx.fillStyle = Math.random() < 0.5 ? '#d0bf9e' : '#efe2c6';
      ctx.fillRect(Math.floor(Math.random() * n), Math.floor(Math.random() * n), Math.max(1, u / 2), Math.max(1, u / 2));
    }
  }, 2),
  roof: pixelTex(128, (ctx, n) => {
    pxNoise(ctx, n, ['#a84a3a', '#a84a3a', '#b05444', '#9c4232', '#af5138', '#a84a3a', '#a34536']);
    const u = n / 16;
    const rowH = n / 4;
    for (let row = 0; row < 4; row++) {
      const y = row * rowH;
      ctx.fillStyle = '#7e352a';
      ctx.fillRect(0, y, n, u);
      ctx.fillStyle = '#c46a52';
      ctx.fillRect(0, y + u, n, Math.max(1, u / 2));
      const off = row % 2 ? 0 : n / 4;
      for (let x = off; x < n; x += n / 2) ctx.fillRect(x, y, u, rowH);
    }
  }, 3),
  rock: pixelTex(128, (ctx, n) => {
    pxNoise(ctx, n, ['#8f8578', '#8f8578', '#847a6c', '#9a9084', '#7a7264', '#8f8578', '#7f766a', '#948a7c']);
    const u = n / 16;
    for (let i = 0; i < 40; i++) {
      const x = Math.floor(Math.random() * n), y = Math.floor(Math.random() * n);
      ctx.fillStyle = '#645c50';
      ctx.fillRect(x, y, 2 * u + Math.floor(Math.random() * 2 * u), Math.max(1, u / 2));
    }
    for (let i = 0; i < 30; i++) {
      const x = Math.floor(Math.random() * (n - 3 * u)), y = Math.floor(Math.random() * (n - 3 * u));
      ctx.fillStyle = '#5f9440';
      ctx.fillRect(x, y, 2 * u + Math.floor(Math.random() * 2 * u), 2 * u);
      ctx.fillStyle = '#74ab52';
      ctx.fillRect(x, y, u, u);
    }
    for (let i = 0; i < 60; i++) {
      ctx.fillStyle = '#a8a094';
      ctx.fillRect(Math.floor(Math.random() * n), Math.floor(Math.random() * n), Math.max(1, u / 2), Math.max(1, u / 2));
    }
  }),
  skin: pixelTex(128, (ctx, n) => {
    pxNoise(ctx, n, ['#7a8f5a', '#7a8f5a', '#718550', '#84a063', '#6c7f4c', '#7a8f5a', '#768a57']);
    const u = n / 16;
    for (let i = 0; i < 90; i++) {
      const x = Math.floor(Math.random() * n), y = Math.floor(Math.random() * n);
      ctx.fillStyle = '#5c7044';
      ctx.fillRect(x, y, u, u);
      ctx.fillStyle = '#4d6138';
      ctx.fillRect(x, y + u, u, Math.max(1, u / 2));
    }
    for (let i = 0; i < 40; i++) {
      ctx.fillStyle = '#95ac74';
      ctx.fillRect(Math.floor(Math.random() * n), Math.floor(Math.random() * n), 2 * u, u);
    }
  }),
  wood: pixelTex(128, (ctx, n) => {
    pxNoise(ctx, n, ['#8a6a45', '#8a6a45', '#81613e', '#93724c', '#7c5c3a', '#8a6a45', '#876642']);
    const u = n / 16;
    for (let y = 0; y < n; y += 5 * u) {
      ctx.fillStyle = '#5f4527';
      ctx.fillRect(0, y, n, u);
      ctx.fillStyle = '#a07c54';
      ctx.fillRect(0, y + u, n, Math.max(1, u / 2));
      for (let i = 0; i < 14; i++) {
        ctx.fillStyle = '#6e5230';
        ctx.fillRect(Math.floor(Math.random() * n), y + u + Math.floor(Math.random() * (5 * u - u)), 2 * u, Math.max(1, u / 2));
      }
      ctx.fillStyle = '#4e3a1e';
      ctx.fillRect(u, y + 2 * u, Math.max(1, u / 2), Math.max(1, u / 2));
      ctx.fillRect(n - 2 * u, y + 3 * u, Math.max(1, u / 2), Math.max(1, u / 2));
    }
  }, 2),
};

const toonGradient = (() => {
  const c = new Uint8Array([70, 140, 210, 255]);
  const t = new THREE.DataTexture(c, c.length, 1, THREE.RedFormat);
  t.minFilter = t.magFilter = THREE.NearestFilter;
  t.needsUpdate = true;
  return t;
})();
const toon = (color) => new THREE.MeshToonMaterial({ color, gradientMap: toonGradient });

function makeSword() {
  const g = new THREE.Group();
  const mBlade = new THREE.MeshStandardMaterial({ color: 0xe8eef8, metalness: 0.75, roughness: 0.25 });
  const mGold = toon(0xd8a83a);
  const blade = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.8, 0.045), mBlade);
  blade.position.y = 0.52;
  const ridge = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.76, 0.056), mBlade);
  ridge.position.y = 0.52;
  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.15, 4), mBlade);
  tip.position.y = 1.0;
  tip.rotation.y = Math.PI / 4;
  const guard = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.05, 0.07), mGold);
  guard.position.y = 0.1;
  const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.034, 0.18, 8), toon(0x5a3a22));
  const pommel = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 6), mGold);
  pommel.position.y = -0.11;
  g.add(blade, ridge, tip, guard, grip, pommel);
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return g;
}

function makeHuman({ skin = 0xffdcc0, shirt = 0x3a6fd8, pants = 0x33415c, hair = 0x4a3020, hat = null, longHair = false, beard = false, sword = false, scarf = null, iris = 0x2f6f8f, body = 'normal' } = {}) {
  const g = new THREE.Group();
  const mSkin = toon(skin), mShirt = toon(shirt), mPants = toon(pants), mHair = toon(hair);
  const mWhite = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const mBlack = new THREE.MeshBasicMaterial({ color: 0x1a1a24 });
  const mShoe = toon(0x453a32);

  const presets = {
    normal:   { chestW: 0.6,  bellyR: 0.24, armR: 0.075, armLen: 0.24, legR: 0.105, hipW: 0.5,  shX: 0.33 },
    skinny:   { chestW: 0.46, bellyR: 0.18, armR: 0.055, armLen: 0.25, legR: 0.085, hipW: 0.4,  shX: 0.28 },
    fat:      { chestW: 0.72, bellyR: 0.33, armR: 0.095, armLen: 0.22, legR: 0.13,  hipW: 0.64, shX: 0.38 },
    muscular: { chestW: 0.76, bellyR: 0.25, armR: 0.11,  armLen: 0.27, legR: 0.135, hipW: 0.52, shX: 0.39 },
  };
  const F = presets[body] || presets.normal;
  const box = (w, h, d, m) => new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);

  const mkLeg = (sx) => {
    const hip = new THREE.Group();
    hip.position.set(0.14 * sx, 0.58, 0);
    const thigh = box(F.legR * 1.9, 0.3, F.legR * 1.9, mPants);
    thigh.position.y = -0.14;
    hip.add(thigh);
    const knee = new THREE.Group();
    knee.position.y = -0.26;
    const shin = box(F.legR * 1.6, 0.24, F.legR * 1.6, mPants);
    shin.position.y = -0.12;
    knee.add(shin);
    const shoe = box(F.legR * 1.9, 0.13, F.legR * 2.7, mShoe);
    shoe.position.set(0, -0.27, 0.08);
    knee.add(shoe);
    hip.add(knee);
    return hip;
  };
  const legL = mkLeg(-1), legR = mkLeg(1);

  const hips = box(F.hipW, 0.22, 0.36, mPants);
  hips.position.y = 0.52;
  const belt = box(F.hipW + 0.06, 0.1, 0.38, toon(0x4a3524));
  belt.position.y = 0.6;
  const buckle = box(0.1, 0.08, 0.05, toon(0xd8a83a));
  buckle.position.set(0, 0.6, 0.2);
  const belly = box(F.bellyR * 1.9, 0.3, 0.34, mShirt);
  belly.position.y = 0.8;
  const chest = box(F.chestW, 0.34, 0.4, mShirt);
  chest.position.y = 1.0;
  if (body === 'muscular') {
    [-1, 1].forEach((s2) => {
      const pec = box(0.2, 0.15, 0.09, mShirt);
      pec.position.set(0.15 * s2, 1.1, 0.21);
      g.add(pec);
    });
  }

  const mkArm = (sx) => {
    const sh = new THREE.Group();
    sh.position.set(F.shX * sx, 1.08, 0);
    sh.rotation.z = -0.15 * sx;
    const shoulder = box(F.armR * 2.4, 0.15, F.armR * 2.4, mShirt);
    sh.add(shoulder);
    const upper = box(F.armR * 1.9, F.armLen + 0.08, F.armR * 1.9, mShirt);
    upper.position.y = -(F.armLen / 2 + 0.06);
    sh.add(upper);
    const elbow = new THREE.Group();
    elbow.position.y = -(F.armLen + 0.04);
    const fore = box(F.armR * 1.7, F.armLen * 0.8, F.armR * 1.7, mSkin);
    fore.position.y = -(F.armLen * 0.4 + 0.02);
    elbow.add(fore);
    const hand = box(0.14, 0.13, 0.14, mSkin);
    hand.position.y = -(F.armLen * 0.8 + 0.1);
    elbow.add(hand);
    sh.add(elbow);
    return sh;
  };
  const armL = mkArm(-1), armR = mkArm(1);
  if (sword) {
    const scab = box(0.1, 0.98, 0.08, toon(0x5a3a6e));
    scab.position.set(0.04, 0.78, -0.34);
    scab.rotation.set(0.08, 0, 0.5);
    g.add(scab);
    const cap = box(0.09, 0.09, 0.09, toon(0xd8a83a));
    cap.position.set(0.27, 0.36, -0.34);
    g.add(cap);
    const hilt = new THREE.Group();
    const hGrip = box(0.07, 0.24, 0.07, toon(0x5a3a22));
    hGrip.position.y = 0.13;
    const hGuard = box(0.24, 0.05, 0.08, toon(0xd8a83a));
    const hPom = box(0.08, 0.08, 0.08, toon(0xd8a83a));
    hPom.position.y = -0.15;
    hilt.add(hGrip, hGuard, hPom);
    hilt.position.set(-0.2, 1.26, -0.34);
    hilt.rotation.z = 0.5;
    g.add(hilt);
    g.userData.swordBack = { scab, cap, hilt, guard: hGuard, pom: hPom };
  }

  const neck = box(0.15, 0.14, 0.15, mSkin);
  neck.position.y = 1.13;
  g.add(neck);
  const head = box(0.54, 0.46, 0.46, mSkin);
  head.position.y = 1.35;

  const irisM = new THREE.MeshBasicMaterial({ color: iris });
  [-1, 1].forEach((s2) => {
    const e = box(0.11, 0.08, 0.02, mWhite); e.position.set(0.12 * s2, 0.03, 0.24);
    const ir = box(0.055, 0.055, 0.015, irisM); ir.position.set(0.125 * s2, 0.03, 0.252);
    const pp = box(0.028, 0.03, 0.01, mBlack); pp.position.set(0.13 * s2, 0.028, 0.262);
    const h = box(0.015, 0.015, 0.008, mWhite); h.position.set(0.15 * s2, 0.05, 0.266);
    const br = box(0.13, 0.03, 0.02, mHair); br.position.set(0.12 * s2, 0.13, 0.245);
    br.rotation.z = -0.18 * s2;
    head.add(e, ir, pp, h, br);
  });
  const nose = box(0.05, 0.06, 0.04, mSkin);
  nose.position.set(0, -0.04, 0.25);
  head.add(nose);
  const mouth = box(0.09, 0.03, 0.02, mBlack);
  mouth.position.set(0, -0.13, 0.24);
  head.add(mouth);
  const blushM = new THREE.MeshBasicMaterial({ color: 0xff9e9e, transparent: true, opacity: 0.5 });
  [-1, 1].forEach((s2) => {
    const b = box(0.06, 0.035, 0.01, blushM);
    b.position.set(0.2 * s2, -0.08, 0.235);
    head.add(b);
  });

  const hairTop = box(0.58, 0.16, 0.5, mHair);
  hairTop.position.set(0, 0.25, -0.02);
  head.add(hairTop);
  const hairBack = box(0.58, 0.3, 0.08, mHair);
  hairBack.position.set(0, 0.1, -0.21);
  head.add(hairBack);
  [-0.15, 0, 0.15].forEach((bx, i) => {
    const bang = box(0.15, 0.08, 0.06, mHair);
    bang.position.set(bx, i === 1 ? 0.21 : 0.2, 0.22);
    head.add(bang);
  });
  [-1, 1].forEach((s2) => {
    const side = box(0.06, 0.28, 0.4, mHair);
    side.position.set(0.29 * s2, 0.02, -0.03);
    head.add(side);
  });
  if (longHair) {
    const back = box(0.5, 0.55, 0.1, mHair);
    back.position.set(0, -0.18, -0.26);
    head.add(back);
  }
  if (beard) {
    const bd = box(0.4, 0.18, 0.08, mHair);
    bd.position.set(0, -0.2, 0.21);
    head.add(bd);
  }

  if (hat === 'cap') {
    const hm = toon(0xb03a3a);
    const crown = box(0.6, 0.16, 0.54, hm);
    crown.position.set(0, 0.31, 0);
    const brim = box(0.34, 0.04, 0.2, hm);
    brim.position.set(0, 0.25, 0.33);
    head.add(crown, brim);
  } else if (hat === 'wizard') {
    const hm = toon(0x4a3a8a);
    const brim = box(0.76, 0.05, 0.76, hm);
    brim.position.set(0, 0.28, 0);
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.6, 4), hm);
    cone.position.set(0.03, 0.6, 0);
    cone.rotation.z = -0.08;
    cone.rotation.y = Math.PI / 4;
    head.add(brim, cone);
  } else if (hat === 'hood') {
    const hm = toon(0xe8e4ee);
    const top = box(0.62, 0.1, 0.6, hm);
    top.position.set(0, 0.26, -0.02);
    const back = box(0.62, 0.44, 0.08, hm);
    back.position.set(0, 0.04, -0.25);
    const sideL = box(0.08, 0.44, 0.6, hm);
    sideL.position.set(-0.29, 0.04, -0.02);
    const sideR = sideL.clone();
    sideR.position.x = 0.29;
    head.add(top, back, sideL, sideR);
  } else if (hat === 'bandana') {
    const hm = toon(0xd84545);
    const band = box(0.58, 0.12, 0.56, hm);
    band.position.set(0, 0.17, 0);
    const knot = box(0.09, 0.09, 0.09, hm);
    knot.position.set(-0.26, 0.16, -0.26);
    head.add(band, knot);
  }
  g.add(head);

  if (scarf != null) {
    const sm = toon(scarf);
    const ring = box(0.44, 0.14, 0.38, sm);
    ring.position.set(0, 1.1, 0);
    const tail = box(0.15, 0.44, 0.07, sm);
    tail.position.set(0.15, 0.84, 0.25);
    tail.rotation.z = 0.18;
    g.add(ring, tail);
  }
  g.add(legL, legR, hips, belt, buckle, belly, chest, armL, armR);
  g.traverse((o) => { if (o.isMesh && o.material !== mWhite) o.castShadow = true; });
  if (body === 'child') g.scale.setScalar(0.78);
  g.userData.bodyMesh = chest;
  g.userData.headMesh = head;
  g.userData.limbs = { armL, armR, legL, legR };
  g.userData.torso = { hips, belly, chest };
  g.userData.dims = F;
  return g;
}

function applyWeaponVisual(model, key) {
  const sw = model.userData.swordBack;
  if (!sw) return;
  if (sw.userData && sw.userData.blade) {
    const styles = {
      none: { metal: 0x9a8a72, grip: 0x5a4632, guard: 0x6e5a3a },
      iron: { metal: 0xd8a83a, grip: 0x5a3a6e, guard: 0x8a6a2a },
      steel: { metal: 0xc8ccd4, grip: 0x3a4a6e, guard: 0x8a6a2a },
      rune: { metal: 0x8ad8ff, grip: 0x2c4a5e, guard: 0x6a8ab0 },
    };
    const st = styles[key] || styles.iron;
    sw.userData.blade.material.color.setHex(st.metal);
    sw.userData.tip.material.color.setHex(st.metal);
    sw.userData.hilt.material.color.setHex(st.grip);
    sw.userData.guard.material.color.setHex(st.guard);
    sw.userData.pom.material.color.setHex(st.guard);
    return;
  }
  const styles = {
    none: null,
    iron: { scab: 0x5a3a6e, metal: 0xd8a83a },
    steel: { scab: 0x3a4a6e, metal: 0xc8ccd4 },
    rune: { scab: 0x2c4a5e, metal: 0x8ad8ff },
  };
  const st = styles[key] === undefined ? styles.iron : styles[key];
  const hide = !st;
  sw.scab.visible = sw.cap.visible = sw.hilt.visible = !hide;
  if (!hide) {
    sw.scab.material.color.setHex(st.scab);
    sw.cap.material.color.setHex(st.metal);
    sw.guard.material.color.setHex(st.metal);
    sw.pom.material.color.setHex(st.metal);
  }
}

function applyArmorVisual(model, key) {
  if (model.userData.armorParts) {
    const on = !!(key && key !== 'none');
    model.userData.armorParts.forEach((a) => { a.visible = on; });
    if (model.userData.hairMats) model.userData.hairMats.forEach((h) => { h.visible = !on; });
    if (on && model.userData.armorPlateMat) {
      const tints = { leather: 0xc08a50, chain: 0xb8c2cc, plate: 0xffffff };
      model.userData.armorPlateMat.color.setHex(tints[key] === undefined ? 0xffffff : tints[key]);
    }
    model.userData.armorKey = key;
    return;
  }
  if (!model.userData.limbs) return;
  if (model.userData.armorNodes) {
    model.userData.armorNodes.forEach((n) => { if (n.parent) n.parent.remove(n); });
  }
  model.userData.armorNodes = [];
  model.userData.armorKey = key;
  if (!key || key === 'none') return;
  const F = model.userData.dims || { chestW: 0.6, bellyR: 0.24, armR: 0.075, armLen: 0.24, legR: 0.105, hipW: 0.5, shX: 0.33 };
  const nodes = model.userData.armorNodes;
  const put = (parent, mesh) => { mesh.castShadow = true; parent.add(mesh); nodes.push(mesh); return mesh; };
  const limbs = model.userData.limbs;
  const w = F.chestW;
  if (key === 'leather') {
    const mLea = toon(0x7a5230), mDark = toon(0x5a3a22);
    const vest = new THREE.Mesh(new THREE.BoxGeometry(w + 0.1, 0.36, 0.48), mLea);
    vest.position.y = 1.0; put(model, vest);
    const strap = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.52, 0.5), mDark);
    strap.position.y = 0.98; strap.rotation.z = 0.5; put(model, strap);
    const belt2 = new THREE.Mesh(new THREE.BoxGeometry(F.hipW + 0.12, 0.12, 0.42), mDark);
    belt2.position.y = 0.56; put(model, belt2);
    [limbs.armL, limbs.armR].forEach((arm) => {
      const pad = new THREE.Mesh(new THREE.SphereGeometry(F.armR * 1.9, 8, 6), mLea);
      pad.scale.set(1.2, 0.75, 1.2); pad.position.y = 0.04; put(arm, pad);
    });
  } else if (key === 'chain') {
    const mM = toon(0x9aa2ac), mM2 = toon(0x848c96);
    const mail = new THREE.Mesh(new THREE.BoxGeometry(w + 0.12, 0.4, 0.46), mM);
    mail.position.y = 0.98; put(model, mail);
    const skirt = new THREE.Mesh(new THREE.CylinderGeometry(F.hipW * 0.56, F.hipW * 0.66, 0.3, 10, 1, true), mM2);
    skirt.position.y = 0.42; put(model, skirt);
    [limbs.armL, limbs.armR].forEach((arm) => {
      const pad = new THREE.Mesh(new THREE.SphereGeometry(F.armR * 1.8, 8, 6), mM2);
      pad.scale.set(1.15, 0.7, 1.15); pad.position.y = 0.03; put(arm, pad);
    });
  } else if (key === 'plate') {
    const mPl = toon(0xb8c2cc), mPl2 = toon(0x94a0ac), mGold = toon(0xd8a83a);
    const cuirass = new THREE.Mesh(new THREE.BoxGeometry(w + 0.14, 0.4, 0.5), mPl);
    cuirass.position.y = 1.0; put(model, cuirass);
    const bellyPlate = new THREE.Mesh(new THREE.BoxGeometry(w * 0.8, 0.22, 0.44), mPl2);
    bellyPlate.position.y = 0.76; put(model, bellyPlate);
    const emblem = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.14, 0.05), mGold);
    emblem.position.set(0, 1.04, 0.27); put(model, emblem);
    [limbs.armL, limbs.armR].forEach((arm, i) => {
      const pad = new THREE.Mesh(new THREE.SphereGeometry(F.armR * 2.3, 8, 6), mPl);
      pad.scale.set(1.25, 0.8, 1.25); pad.position.set(0.02 * (i ? 1 : -1), 0.05, 0);
      put(arm, pad);
      const cuff = new THREE.Mesh(new THREE.CylinderGeometry(F.armR * 1.5, F.armR * 1.35, 0.16, 8), mPl2);
      cuff.position.y = -(F.armLen + 0.1); put(arm, cuff);
    });
    [limbs.legL, limbs.legR].forEach((leg) => {
      const greave = new THREE.Mesh(new THREE.BoxGeometry(F.legR * 2.6, 0.2, F.legR * 2.8), mPl2);
      greave.position.y = -0.3; put(leg, greave);
    });
  }
}

function makeSlime(color = 0x4fc65e) {
  const g = new THREE.Group();
  const m = new THREE.MeshStandardMaterial({ color, roughness: 0.18, metalness: 0, transparent: true, opacity: 0.9 });
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.72, 24, 20), m);
  body.scale.set(1.05, 0.72, 1.05);
  body.position.y = 0.52;
  body.castShadow = true;

  const inner = new THREE.Mesh(new THREE.SphereGeometry(0.5, 14, 12), new THREE.MeshBasicMaterial({ color: 0x2e7a3a, transparent: true, opacity: 0.3 }));
  inner.position.y = 0.02;
  inner.scale.set(0.9, 0.7, 0.9);
  body.add(inner);
  const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.16, 1), new THREE.MeshBasicMaterial({ color: 0xbdf5c8, transparent: true, opacity: 0.8 }));
  core.position.set(0, 0.05, 0.3);
  body.add(core);
  const bubbleM = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.3 });
  [[0.2, 0.05, 0.24, 0.09], [-0.17, -0.05, 0.2, 0.06], [0.02, 0.14, -0.18, 0.07]].forEach(([x, y, z, r]) => {
    const bub = new THREE.Mesh(new THREE.SphereGeometry(r, 8, 6), bubbleM);
    bub.position.set(x, y, z);
    body.add(bub);
  });
  const mWhite = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const mBlack = new THREE.MeshBasicMaterial({ color: 0x1a1a24 });
  [-1, 1].forEach((s) => {
    const e = new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 10), mWhite);
    e.position.set(0.2 * s, 0.12, 0.56);
    e.scale.set(1, 1.2, 0.65);
    body.add(e);
    const p = new THREE.Mesh(new THREE.SphereGeometry(0.048, 10, 8), mBlack);
    p.position.set(0.21 * s, 0.115, 0.63);
    body.add(p);
    const h = new THREE.Mesh(new THREE.SphereGeometry(0.017, 6, 6), mWhite);
    h.position.set(0.23 * s, 0.16, 0.655);
    body.add(h);
  });
  const mouth = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), mBlack);
  mouth.scale.set(1.5, 0.6, 0.5);
  mouth.position.set(0, -0.06, 0.62);
  body.add(mouth);
  const mDark = new THREE.MeshStandardMaterial({ color, roughness: 0.3, transparent: true, opacity: 0.75 });
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + 0.5;
    const drip = new THREE.Mesh(new THREE.SphereGeometry(0.13 + (i % 2) * 0.05, 8, 6), mDark);
    drip.position.set(Math.cos(a) * 0.6, 0.16, Math.sin(a) * 0.6);
    drip.scale.y = 1.35;
    g.add(drip);
    g.userData['drip' + i] = drip;
  }

  g.add(body);
  g.userData.body = body;
  g.userData.core = core;
  g.userData.mouth = mouth;
  return g;
}

function makeBat(color = 0x6a4f9a) {
  const g = new THREE.Group();
  const mBody = toon(color);
  const mBelly = toon(0x9a82c8);
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.42, 16, 12), mBody);
  body.position.y = 1.05;
  body.castShadow = true;
  const belly = new THREE.Mesh(new THREE.SphereGeometry(0.3, 12, 10), mBelly);
  belly.scale.set(1, 0.85, 0.55);
  belly.position.set(0, 0.98, 0.26);
  const earG = new THREE.ConeGeometry(0.13, 0.32, 6);
  const earL = new THREE.Mesh(earG, mBody); earL.position.set(-0.19, 1.5, 0); earL.rotation.z = 0.3;
  const earR = new THREE.Mesh(earG, mBody); earR.position.set(0.19, 1.5, 0); earR.rotation.z = -0.3;
  const eyeM = new THREE.MeshBasicMaterial({ color: 0xff5555 });
  const eyeG = new THREE.SphereGeometry(0.06, 8, 8);
  const ey1 = new THREE.Mesh(eyeG, eyeM); ey1.position.set(-0.14, 1.14, 0.33);
  const ey2 = new THREE.Mesh(eyeG, eyeM); ey2.position.set(0.14, 1.14, 0.33);
  const pupM = new THREE.MeshBasicMaterial({ color: 0x1a1a24 });
  const pupG = new THREE.SphereGeometry(0.028, 6, 6);
  const p1 = new THREE.Mesh(pupG, pupM); p1.position.set(-0.145, 1.135, 0.375);
  const p2 = new THREE.Mesh(pupG, pupM); p2.position.set(0.135, 1.135, 0.375);
  const fangG = new THREE.ConeGeometry(0.035, 0.09, 6);
  const f1 = new THREE.Mesh(fangG, new THREE.MeshBasicMaterial({ color: 0xffffff })); f1.position.set(-0.08, 0.9, 0.36); f1.rotation.x = Math.PI;
  const f2 = new THREE.Mesh(fangG, new THREE.MeshBasicMaterial({ color: 0xffffff })); f2.position.set(0.08, 0.9, 0.36); f2.rotation.x = Math.PI;
  const innerEarM = new THREE.MeshBasicMaterial({ color: 0xd88aa8 });
  const ieG = new THREE.ConeGeometry(0.06, 0.18, 5);
  const ie1 = new THREE.Mesh(ieG, innerEarM); ie1.position.set(-0.19, 1.53, 0.05);
  const ie2 = new THREE.Mesh(ieG, innerEarM); ie2.position.set(0.19, 1.53, 0.05);
  const clawG = new THREE.ConeGeometry(0.03, 0.1, 5);
  const cl1 = new THREE.Mesh(clawG, new THREE.MeshBasicMaterial({ color: 0xe8e0d0 })); cl1.position.set(-0.12, 0.68, 0.08); cl1.rotation.x = Math.PI;
  const cl2 = new THREE.Mesh(clawG, new THREE.MeshBasicMaterial({ color: 0xe8e0d0 })); cl2.position.set(0.12, 0.68, 0.08); cl2.rotation.x = Math.PI;

  const shape = new THREE.Shape();
  shape.moveTo(0, 0.18);
  shape.quadraticCurveTo(0.45, 0.5, 0.95, 0.12);
  shape.quadraticCurveTo(0.75, -0.1, 0.6, 0.02);
  shape.quadraticCurveTo(0.45, -0.28, 0.28, -0.06);
  shape.quadraticCurveTo(0.16, -0.18, 0, 0.18);
  const wingGR = new THREE.ShapeGeometry(shape, 6);
  wingGR.rotateX(Math.PI / 2);
  const wingGL = wingGR.clone();
  wingGL.scale(-1, 1, 1);
  const wingM = toon(0x4a3570);
  wingM.side = THREE.DoubleSide;
  const wR = new THREE.Mesh(wingGR, wingM);
  wR.position.set(0.3, 1.15, -0.05);
  const wL = new THREE.Mesh(wingGL, wingM);
  wL.position.set(-0.3, 1.15, -0.05);
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.23, 0.075, 8, 14), mBelly);
  collar.rotation.x = Math.PI / 2;
  collar.position.y = 0.78;
  g.add(body, belly, collar, earL, earR, ey1, ey2, p1, p2, f1, f2, ie1, ie2, cl1, cl2, wR, wL);
  g.userData.wings = [wR, wL];
  return g;
}

const activeMixers = [];
function gltfComp(attr, i, k) {
  if (attr.getComponent) return attr.getComponent(i, k);
  if (attr.data && attr.data.array) return attr.data.array[i * attr.data.stride + attr.offset + k];
  return attr.array[i * attr.itemSize + k];
}
// Peso de skin decodificado: alguns GLBs salvam skinWeight como Uint8/Uint16 NORMALIZADO
// (valor cru 0-65535). A GPU divide sozinha, mas na CPU precisamos decodificar,
// senao o bbox explode e o modelo fica com escala ~0 (invisivel).
function gltfWeight(attr, i, k) {
  let v = gltfComp(attr, i, k);
  if (attr.normalized) {
    const arr = attr.array || (attr.data && attr.data.array);
    if (arr instanceof Uint16Array) v /= 65535;
    else if (arr instanceof Uint8Array) v /= 255;
  }
  return v;
}
function computeGltfBox(root) {
  root.updateMatrixWorld(true);
  const box = new THREE.Box3();
  const v4 = new THREE.Vector4(), sv = new THREE.Vector3();
  const boneM = new THREE.Matrix4(), acc = new THREE.Vector4(), pv = new THREE.Vector4();
  let found = false;
  root.traverse((o) => {
    if (!o.isSkinnedMesh || !o.skeleton || !o.geometry.attributes.skinIndex) return;
    found = true;
    const pos = o.geometry.attributes.position;
    const si = o.geometry.attributes.skinIndex;
    const sw = o.geometry.attributes.skinWeight;
    const bones = o.skeleton.bones;
    const inv = o.skeleton.boneInverses;
    const bm = o.bindMatrix || new THREE.Matrix4();
    const bmi = o.bindMatrixInverse || o.skeleton.bindMatrixInverse || new THREE.Matrix4();
    for (let i = 0; i < pos.count; i++) {
      pv.set(pos.getX(i), pos.getY(i), pos.getZ(i), 1).applyMatrix4(bm);
      acc.set(0, 0, 0, 0);
      for (let k = 0; k < 4; k++) {
        const w = gltfWeight(sw, i, k);
        if (w <= 0.001) continue;
        const bi = Math.min(gltfComp(si, i, k) | 0, bones.length - 1);
        boneM.multiplyMatrices(bones[bi].matrixWorld, inv[bi]);
        v4.copy(pv).applyMatrix4(boneM).multiplyScalar(w);
        acc.add(v4);
      }
      sv.set(acc.x, acc.y, acc.z).applyMatrix4(bmi).applyMatrix4(o.matrixWorld);
      box.expandByPoint(sv);
    }
  });
  if (!found || box.isEmpty()) return new THREE.Box3().setFromObject(root);
  const chk = new THREE.Vector3();
  box.getSize(chk);
  if (Math.max(chk.x, chk.y, chk.z) > 40) return new THREE.Box3().setFromObject(root); // sanidade
  return box;
}

function bindGltfModel(g, gltf, targetSize, opts = {}) {
  const holder = new THREE.Group();
  const m = gltf.scene;
  const clips0 = gltf.animations || [];
  let mixer0 = null;
  if (clips0.length) {
    mixer0 = new THREE.AnimationMixer(m);
    g.userData.gltfClips = clips0.map((c) => {
      const action = mixer0.clipAction(c);
      if (/attack|die|roar|hit/i.test(c.name)) {
        action.loop = THREE.LoopOnce;
        action.clampWhenFinished = true;
      }
      return { name: c.name, action };
    });
    const clip0 = clips0.find((a) => /idle|idel/i.test(a.name)) || clips0.find((a) => /fly|hover|glide|swim/i.test(a.name)) || clips0[0];
    g.userData.gltfCur = g.userData.gltfClips.find((c) => c.action.getClip() === clip0) || g.userData.gltfClips[0];
    g.userData.gltfCur.action.play();
    g.userData.mixer = mixer0;
    activeMixers.push(mixer0);
    mixer0.update(0);
  }
  const box = computeGltfBox(m);
  const size = new THREE.Vector3();
  box.getSize(size);
  const sc = targetSize ? targetSize / Math.max(size.x, size.y, size.z, 0.001) : 1;
  if (targetSize) m.scale.setScalar(sc);
  m.position.y = -box.min.y * sc;
  if (opts.zOffset) m.position.z = size.z * sc * 0.5;
  m.traverse((o) => {
    if (o.isLight) { o.visible = false; return; }
    if (!o.isMesh) return;
    if (opts.hideNames && o.name && opts.hideNames.some((rx) => rx.test(o.name))) { o.visible = false; return; }
    if (opts.hideMats && o.material && o.material.name && opts.hideMats.some((rx) => rx.test(o.material.name))) { o.visible = false; return; }
    o.castShadow = true;
    o.frustumCulled = false;
    const mt = o.material;
    if (opts.raw) return;
    if (mt && !mt.map) {
      const c = mt.color;
      const lum = c ? c.r + c.g + c.b : 1;
      const paint = opts.paintAll && !/eye/i.test(mt.name || '');
      if (mt.opacity < 0.6 || lum < 0.12 || paint) {
        o.material = mt.clone();
        o.material.transparent = false;
        o.material.opacity = 1;
        if (lum < 0.5 || paint) o.material.color.setHex(opts.fallbackColor || 0x8d99a6);
      } else if (mt.transparent) {
        o.material = mt.clone();
        o.material.transparent = false;
        o.material.opacity = 1;
      }
    }
  });
  holder.add(m);
  g.add(holder);
  g.userData.gltfHolder = holder;
  return holder;
}

function setGltfClip(model, pattern) {
  const uc = model.userData;
  if (!uc.gltfClips || !uc.gltfHolder || !uc.gltfHolder.visible) return;
  const next = uc.gltfClips.find((c) => pattern.test(c.name));
  if (!next) return;
  if (next === uc.gltfCur) {
    // one-shots (Attack/Die/Roar) podem ser re-disparados sob demanda
    if (/attack|die|roar/i.test(next.name)) next.action.reset().play();
    return;
  }
  next.action.reset().fadeIn(0.22).play();
  if (uc.gltfCur) uc.gltfCur.action.fadeOut(0.22);
  uc.gltfCur = next;
}

function gltfActive(model) {
  const h = model.userData.gltfHolder;
  return !!(h && h.visible);
}

function gltfBone(model, name) {
  let found = null;
  model.traverse((o) => { if (o.isBone && o.name === name) found = o; });
  return found;
}

// Posa ossos do GLB manualmente. Precisa dar fadeOut no clipe atual ANTES,
// senao o mixer sobrescreve as rotacoes que o tween escreve.
async function castPose(model, specs) {
  const uc = model.userData;
  const names = Object.keys(specs);
  if (!names.length || !uc.gltfHolder || !uc.gltfHolder.visible) return null;
  if (uc.gltfCur) {
    uc.gltfCur.action.fadeOut(0.12);
    uc.gltfCur = null;
    await sleep(140);
  }
  const bones = [];
  for (const name of names) {
    const b = gltfBone(model, name);
    if (!b) continue;
    const to = specs[name];
    bones.push({ bone: b, from: b.rotation.clone(), to: { x: to.x || 0, y: to.y || 0, z: to.z || 0 } });
  }
  if (!bones.length) return null;
  await tween(0.22, (k) => {
    for (const pb of bones) {
      pb.bone.rotation.x = pb.from.x + (pb.to.x - pb.from.x) * k;
      pb.bone.rotation.y = pb.from.y + (pb.to.y - pb.from.y) * k;
      pb.bone.rotation.z = pb.from.z + (pb.to.z - pb.from.z) * k;
    }
  });
  return bones;
}

async function castRestore(model, bones) {
  if (!bones || !bones.length) return;
  // FIX do "braco levanta super rapido no fim": parte da rotacao ATUAL do osso
  // (que pode ter sido sobrescrita por outro tween, ex. o swing) ate o repouso.
  const cur = bones.map((pb) => pb.bone.rotation.clone());
  await tween(0.3, (k) => {
    const e = k * k * (3 - 2 * k); // smoothstep: chegada suave
    for (let i = 0; i < bones.length; i++) {
      const pb = bones[i], c = cur[i];
      pb.bone.rotation.x = c.x + (pb.from.x - c.x) * e;
      pb.bone.rotation.y = c.y + (pb.from.y - c.y) * e;
      pb.bone.rotation.z = c.z + (pb.from.z - c.z) * e;
    }
  });
  setGltfClip(model, /idle/i);
}


function makeWolf(color = 0x7d8ba0) {
  const g = new THREE.Group();
  const mFur = toon(color);
  const mCream = toon(0xded8c8);
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.32, 0.7, 6, 12), mFur);
  body.rotation.x = Math.PI / 2;
  body.position.set(0, 0.78, -0.05);
  const mane = new THREE.Mesh(new THREE.SphereGeometry(0.36, 12, 10), mFur);
  mane.scale.set(1.1, 0.95, 0.85);
  mane.position.set(0, 0.92, 0.42);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.27, 14, 12), mFur);
  head.position.set(0, 1.0, 0.78);
  const snout = new THREE.Mesh(new THREE.CapsuleGeometry(0.085, 0.18, 4, 8), mCream);
  snout.rotation.x = Math.PI / 2;
  snout.position.set(0, 0.93, 1.06);
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 8), new THREE.MeshBasicMaterial({ color: 0x23232e }));
  nose.position.set(0, 0.94, 1.2);
  const earG = new THREE.ConeGeometry(0.09, 0.24, 6);
  const e1 = new THREE.Mesh(earG, mFur); e1.position.set(-0.13, 1.28, 0.72);
  const e2 = new THREE.Mesh(earG, mFur); e2.position.set(0.13, 1.28, 0.72);
  const eyeM = new THREE.MeshBasicMaterial({ color: 0x1a1a24 });
  const eyeG = new THREE.SphereGeometry(0.045, 8, 8);
  const ey1 = new THREE.Mesh(eyeG, eyeM); ey1.position.set(-0.11, 1.05, 0.97);
  const ey2 = new THREE.Mesh(eyeG, eyeM); ey2.position.set(0.11, 1.05, 0.97);
  const fangW = new THREE.ConeGeometry(0.03, 0.08, 5);
  const wf1 = new THREE.Mesh(fangW, new THREE.MeshBasicMaterial({ color: 0xffffff }));
  wf1.position.set(-0.05, 0.85, 1.14);
  wf1.rotation.x = Math.PI;
  const wf2 = new THREE.Mesh(fangW, new THREE.MeshBasicMaterial({ color: 0xffffff }));
  wf2.position.set(0.05, 0.85, 1.14);
  wf2.rotation.x = Math.PI;
  [[0.25, 0.14], [0, 0.16], [-0.28, 0.13]].forEach(([z, r]) => {
    const sp = new THREE.Mesh(new THREE.ConeGeometry(r, r * 2.4, 5), mFur);
    sp.position.set(0, 1.12, z);
    sp.rotation.x = -0.5;
    g.add(sp);
  });
  const tail = new THREE.Mesh(new THREE.CapsuleGeometry(0.09, 0.5, 4, 8), mFur);
  tail.geometry.translate(0, -0.32, 0);
  tail.position.set(0, 0.95, -0.75);
  tail.rotation.x = 2.1;
  const tailTip = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), mCream);
  tailTip.position.set(0, -0.6, 0);
  tail.add(tailTip);
  const ruff = new THREE.Mesh(new THREE.IcosahedronGeometry(0.3, 0), mCream);
  ruff.scale.set(1.15, 0.9, 0.95);
  ruff.position.set(0, 0.82, 0.5);
  const clawG = new THREE.ConeGeometry(0.028, 0.09, 5);
  const clawM = new THREE.MeshBasicMaterial({ color: 0x2a2a34 });
  const legG = new THREE.CapsuleGeometry(0.08, 0.28, 4, 8);
  legG.translate(0, -0.2, 0);
  const legs = [];
  [[-0.18, 0.42], [0.18, 0.42], [-0.18, -0.42], [0.18, -0.42]].forEach(([x, z]) => {
    const l = new THREE.Mesh(legG, mFur);
    l.position.set(x, 0.52, z);
    const paw = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), mCream);
    paw.scale.set(1, 0.7, 1.3);
    paw.position.set(0, -0.3, 0.04);
    l.add(paw);
    for (let ci = -1; ci <= 1; ci++) {
      const claw = new THREE.Mesh(clawG, clawM);
      claw.position.set(ci * 0.05, -0.31, 0.15);
      claw.rotation.x = Math.PI / 2;
      l.add(claw);
    }
    legs.push(l);
    g.add(l);
  });
  g.add(body, mane, ruff, head, snout, nose, e1, e2, ey1, ey2, wf1, wf2, tail);
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  g.userData.legs = legs;
  g.userData.tail = tail;
  return g;
}

function makeDragon(color = 0x2c2620) {
  const g = new THREE.Group();
  const mBody = mat(color);
  const mBelly = mat(0x4a4038);
  const mMem = mat(0x382c22);
  const mHorn = mat(0xd8d0c0);
  const mEye = new THREE.MeshBasicMaterial({ color: 0xffb020 });
  const parts = [];
  const add = (mesh, parent) => { (parent || g).add(mesh); parts.push(mesh); return mesh; };

  const body = add(new THREE.Mesh(new THREE.BoxGeometry(1.3, 1.1, 2.6), mBody));
  body.position.set(0, 1.5, -0.3);
  const chest = add(new THREE.Mesh(new THREE.BoxGeometry(1.55, 1.3, 1.5), mBody));
  chest.position.set(0, 1.6, 0.95);
  const belly = add(new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.65, 2.3), mBelly));
  belly.position.set(0, 1.0, 0.3);
  const neck = add(new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.72, 1.2), mBody));
  neck.position.set(0, 2.15, 1.95);
  neck.rotation.x = 0.45;
  const head = add(new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.78, 1.55), mBody));
  head.position.set(0, 2.8, 2.7);
  const snout = add(new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.42, 0.75), mBody));
  snout.position.set(0, 2.66, 3.7);
  const jaw = add(new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.18, 0.7), mBelly));
  jaw.position.set(0, 2.42, 3.65);
  [-0.32, 0.32].forEach((x) => {
    const horn = add(new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.55, 0.15), mHorn));
    horn.position.set(x, 3.3, 2.45);
    horn.rotation.x = -0.55;
  });
  [-0.3, 0.3].forEach((x) => {
    const eye = add(new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.1, 0.1), mEye));
    eye.position.set(x, 2.92, 3.28);
  });
  [1.3, 0.7, 0.1, -0.5, -1.1].forEach((z, i) => {
    const sp = add(new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.34 + (i < 2 ? 0.14 : 0), 0.28), mHorn));
    sp.position.set(0, i < 2 ? 2.45 : 2.2, z);
  });
  const wings = [];
  [-1, 1].forEach((sx) => {
    const piv = new THREE.Group();
    piv.position.set(sx * 0.75, 2.35, 0.9);
    g.add(piv);
    parts.push(piv);
    const arm1 = add(new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.12, 0.7), mBody), piv);
    arm1.position.set(sx * 0.8, 0.08, 0);
    const mem1 = add(new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.05, 1.5), mMem), piv);
    mem1.position.set(sx * 0.8, 0, -0.75);
    const arm2 = add(new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.1, 0.5), mBody), piv);
    arm2.position.set(sx * 2.05, 0.3, 0.15);
    arm2.rotation.z = sx * -0.4;
    const mem2 = add(new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.05, 1.9), mMem), piv);
    mem2.position.set(sx * 2.0, 0.2, -0.95);
    wings.push(piv);
  });
  const tailPiv = new THREE.Group();
  tailPiv.position.set(0, 1.7, -1.5);
  g.add(tailPiv);
  parts.push(tailPiv);
  let parent = tailPiv;
  [1.2, 1.0, 0.85].forEach((L, i) => {
    const piv = new THREE.Group();
    piv.position.z = i === 0 ? 0 : -[1.2, 1.0][i - 1];
    parent.add(piv);
    parts.push(piv);
    const seg = add(new THREE.Mesh(new THREE.BoxGeometry(0.52 - i * 0.13, 0.48 - i * 0.1, L), mBody), piv);
    seg.position.z = -L / 2;
    if (i < 2) {
      const sp = add(new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.3, 0.2), mHorn), piv);
      sp.position.set(0, 0.34, -L / 2);
    }
    parent = piv;
  });
  [[-0.55, 0.95], [0.55, 0.95], [-0.5, -0.85], [0.5, -0.85]].forEach(([x, z]) => {
    const leg = add(new THREE.Mesh(new THREE.BoxGeometry(0.4, 1.2, 0.48), mBody));
    leg.position.set(x, 0.62, z);
    const foot = add(new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.26, 0.72), mBelly), leg);
    foot.position.set(0, -0.52, 0.12);
  });
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  g.userData.wings = wings;
  g.userData.tail = tailPiv;
  g.userData.body = chest;
  return g;
}

function makeGolem() {
  const g = new THREE.Group();
  const fallback = () => {
    const fb = new THREE.Group();
    const body = new THREE.Mesh(new THREE.DodecahedronGeometry(1.15, 0), toon(0x7f8a6a));
    body.position.y = 1.75; body.scale.set(1.05, 1.15, 0.85);
    const head = new THREE.Mesh(new THREE.IcosahedronGeometry(0.55, 0), toon(0x5f6a50));
    head.position.set(0, 2.9, 0.35);
    const armL = new THREE.Mesh(new THREE.BoxGeometry(0.55, 1.6, 0.55), toon(0x5f6a50));
    armL.position.set(-1.4, 2.0, 0);
    const armR = armL.clone(); armR.position.x = 1.4;
    const legL = new THREE.Mesh(new THREE.BoxGeometry(0.6, 1.0, 0.65), toon(0x7f8a6a));
    legL.position.set(-0.45, 0.5, 0);
    const legR = legL.clone(); legR.position.x = 0.45;
    fb.add(body, head, armL, armR, legL, legR);
    fb.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    return fb;
  };
  const fail = (err) => {
    console.error('[modelos] falha no golem.glb:', err);
    modelStatus = '\u2716 golem.glb FALHOU: ' + ((err && err.message) || 'erro') + ' \u2014 reserva ativo';
    if (!g.userData.gltfHolder) g.add(fallback());
  };
  new GLTFLoader().load('models/golem.glb', (gltf) => {
    try {
      bindGltfModel(g, gltf, 3.2, { raw: true });
      if (!gltfCache['golem_ok']) {
        gltfCache['golem_ok'] = true;
        console.log('[modelos] golem.glb OK');
      }
    } catch (err) { fail(err); }
  }, undefined, fail);
  return g;
}

function makeKraken() {
  const g = new THREE.Group();
  const mBody = new THREE.MeshStandardMaterial({ color: 0x8a4468, roughness: 0.5, metalness: 0.05 });
  const mTent = toon(0x6e3a5c);
  const mSucker = toon(0xd8a8c0);
  const mFin = toon(0x5c2f4a);
  const mDark = toon(0x4a2440);

  const puddleM = new THREE.MeshStandardMaterial({ color: 0x3f97d8, transparent: true, opacity: 0.55, roughness: 0.1, metalness: 0.2 });
  const puddle = new THREE.Mesh(new THREE.CircleGeometry(3.4, 42), puddleM);
  puddle.rotation.x = -Math.PI / 2;
  puddle.position.y = 0.02;
  puddle.receiveShadow = false;
  g.add(puddle);

  const ripples = [];
  for (let i = 0; i < 3; i++) {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.9, 1.0, 42),
      new THREE.MeshBasicMaterial({ color: 0xaee2ff, transparent: true, opacity: 0.4, side: THREE.DoubleSide, depthWrite: false })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.06;
    ring.userData.off = i / 3;
    g.add(ring);
    ripples.push(ring);
  }

  const head = new THREE.Mesh(new THREE.SphereGeometry(1.5, 22, 16), mBody);
  head.position.set(0, 1.42, -0.35);
  head.scale.set(1.12, 0.92, 1.28);

  const crestG = new THREE.ConeGeometry(0.42, 1.1, 4);
  const crest1 = new THREE.Mesh(crestG, mFin);
  crest1.position.set(0, 2.7, -0.5);
  crest1.rotation.x = -0.5;
  const crest2 = new THREE.Mesh(crestG, mFin);
  crest2.position.set(0, 2.45, -1.15);
  crest2.rotation.x = -1.1;
  crest2.scale.setScalar(0.7);

  const eyeM = new THREE.MeshBasicMaterial({ color: 0xffd23a });
  const pupM = new THREE.MeshBasicMaterial({ color: 0x1a1a24 });
  const eye = new THREE.Mesh(new THREE.SphereGeometry(0.4, 14, 12), eyeM);
  eye.position.set(0, 1.85, 1.18);
  const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.15, 8, 6), pupM);
  pupil.scale.set(0.5, 1.9, 0.5);
  pupil.position.set(0, 1.85, 1.5);
  const brow = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.18, 0.22), mDark);
  brow.position.set(0, 2.28, 1.12);
  brow.rotation.z = -0.12;
  g.add(eye, pupil, brow);

  const beak = new THREE.Mesh(new THREE.SphereGeometry(0.34, 10, 8), toon(0x2a1a3a));
  beak.scale.set(1.15, 0.75, 0.9);
  beak.position.set(0, 0.95, 0.95);

  const toothM = new THREE.MeshBasicMaterial({ color: 0xe8e4ee });
  [-0.14, 0, 0.14].forEach((x) => {
    const th = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.16, 5), toothM);
    th.position.set(x, 0.72, 1.16);
    th.rotation.x = Math.PI;
    g.add(th);
  });

  const tentacles = [];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.22;
    const root = new THREE.Group();
    root.rotation.order = 'YXZ';
    root.position.set(Math.cos(a) * 1.05, 0.55, Math.sin(a) * 1.05);
    root.rotation.y = Math.PI / 2 - a;
    let parent = root;
    const segs = [];
    for (let sgi = 0; sgi < 5; sgi++) {
      const r = 0.34 - sgi * 0.052;
      const len = 1.02 - sgi * 0.13;
      const seg = new THREE.Group();
      const mesh = new THREE.Mesh(new THREE.CapsuleGeometry(r, len, 4, 10), mTent);
      mesh.rotation.x = Math.PI / 2;
      mesh.position.z = len / 2;
      seg.add(mesh);
      for (let si = 0; si < 2; si++) {
        const su = new THREE.Mesh(new THREE.SphereGeometry(r * 0.22, 6, 6), mSucker);
        su.position.set(0, r * 0.92, len * (0.3 + si * 0.4));
        seg.add(su);
      }
      const next = new THREE.Group();
      next.position.z = len + r * 0.35;
      seg.add(next);
      parent.add(seg);
      segs.push(seg);
      parent = next;
    }
    segs.forEach((sg, j) => {
      sg.userData.baseX = j === 0 ? 0.06 : (j % 2 ? -0.14 : 0.1);
      sg.rotation.x = sg.userData.baseX;
    });
    g.add(root);
    tentacles.push({ root, segs });
  }

  g.add(head, crest1, crest2, beak);
  g.traverse((o) => { if (o.isMesh && o.material !== puddleM) o.castShadow = true; });
  g.userData.tentacles = tentacles;
  g.userData.head = head;
  g.userData.ripples = ripples;
  return g;
}

let goblinVariantReq = null; // v3.17: variante pedida (batalha usa a MESMA variante do mundo)
function makeGoblin(color = 0x6aa84f) {
  const g = new THREE.Group();
  const variant = goblinVariantReq !== null ? goblinVariantReq : Math.floor(Math.random() * 3);
  g.userData.goblinVariant = variant; // registro pra sincronizar mundo <-> batalha
  const legacy = new THREE.Group();
  loadGltfCached('models/goblins.glb').then((gltf) => {
    const names = ['Goblin_Bomber', 'Goblin_Spear', 'Goblin_WolfRider'];
    let src = null;
    gltf.scene.traverse((o) => { if (o.name === names[variant]) src = o; });
    if (!src) return;
    const clone = src.clone(true);
    clone.position.set(0, 0, 0);
    const box = new THREE.Box3().setFromObject(clone);
    const size = new THREE.Vector3();
    box.getSize(size);
    const sc = (variant === 2 ? 2.2 : 1.65) / Math.max(size.y, 0.001);
    clone.scale.setScalar(sc);
    const holder = new THREE.Group();
    holder.add(clone);
    holder.position.y = -box.min.y * sc;
    g.add(holder);
    legacy.visible = false;
    g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    if (!gltfCache['goblins_ok']) {
      gltfCache['goblins_ok'] = true;
      console.log('[modelos] goblins.glb OK');
    }
  }).catch((err) => {
    if (!gltfCache['goblins_err']) {
      gltfCache['goblins_err'] = true;
      console.error('[modelos] falha no goblins.glb:', err);
      modelStatus = '✖ Goblins novos FALHARAM: ' + ((err && err.message) || 'erro');
    }
  });
  const mSkin = toon(color);
  const mCloth = toon(0x8a5a30);
  const mDark = toon(0x3f5a2f);
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.24, 0.22, 6, 10), mSkin);
  body.position.y = 0.66;
  const loincloth = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.3, 0.22, 10), mCloth);
  loincloth.position.y = 0.42;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.3, 14, 12), mSkin);
  head.position.y = 1.18;
  head.scale.set(1, 0.92, 0.95);
  const earG = new THREE.ConeGeometry(0.1, 0.34, 5);
  const earL = new THREE.Mesh(earG, mSkin); earL.position.set(-0.3, 1.3, 0); earL.rotation.z = 1.35;
  const earR = new THREE.Mesh(earG, mSkin); earR.position.set(0.3, 1.3, 0); earR.rotation.z = -1.35;
  const eyeM = new THREE.MeshBasicMaterial({ color: 0xffd23a });
  const pupM = new THREE.MeshBasicMaterial({ color: 0x1a1a24 });
  [-1, 1].forEach((s) => {
    const e = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 8), eyeM);
    e.position.set(0.11 * s, 1.2, 0.25);
    const pr = new THREE.Mesh(new THREE.SphereGeometry(0.024, 6, 6), pupM);
    pr.position.set(0.115 * s, 1.2, 0.285);
    legacy.add(e, pr);
  });
  const mouth = new THREE.Mesh(new THREE.SphereGeometry(0.05, 6, 6), new THREE.MeshBasicMaterial({ color: 0x3a1a1a }));
  mouth.scale.set(1.5, 0.5, 0.5);
  mouth.position.set(0, 1.05, 0.26);
  const toothM = new THREE.MeshBasicMaterial({ color: 0xffffff });
  [-0.05, 0.05].forEach((x) => {
    const t = new THREE.Mesh(new THREE.ConeGeometry(0.02, 0.07, 5), toothM);
    t.position.set(x, 1.0, 0.27);
    legacy.add(t);
  });
  const armG = new THREE.CapsuleGeometry(0.055, 0.22, 4, 8);
  armG.translate(0, -0.13, 0);
  const armL = new THREE.Mesh(armG, mSkin); armL.position.set(-0.27, 0.82, 0); armL.rotation.z = 0.25;
  const armR = new THREE.Mesh(armG, mSkin); armR.position.set(0.27, 0.82, 0); armR.rotation.z = -0.25;
  const dagger = new THREE.Group();
  const dBlade = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.3, 0.02), new THREE.MeshStandardMaterial({ color: 0xc8d0dc, metalness: 0.7, roughness: 0.3 }));
  dBlade.position.y = -0.2;
  const dGuard = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.03, 0.04), toon(0x8a6a2a));
  dGuard.position.y = -0.05;
  dagger.add(dBlade, dGuard);
  dagger.position.set(0, -0.26, 0.05);
  armR.add(dagger);
  const legG = new THREE.CapsuleGeometry(0.07, 0.16, 4, 8);
  legG.translate(0, -0.12, 0);
  const legL = new THREE.Mesh(legG, mDark); legL.position.set(-0.11, 0.32, 0);
  const legR = new THREE.Mesh(legG, mDark); legR.position.set(0.11, 0.32, 0);
  const footG = new THREE.SphereGeometry(0.085, 8, 6);
  const footL = new THREE.Mesh(footG, mDark); footL.scale.set(1, 0.6, 1.45); footL.position.set(0, -0.24, 0.04); legL.add(footL);
  const footR = new THREE.Mesh(footG, mDark); footR.scale.set(1, 0.6, 1.45); footR.position.set(0, -0.24, 0.04); legR.add(footR);
  legacy.add(body, loincloth, head, earL, earR, mouth, armL, armR, legL, legR);
  g.add(legacy);
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  g.userData.limbs = { armL, armR, legL, legR };
  return g;
}

function makeWraith(color = 0x8ad8d8) {
  const g = new THREE.Group();
  const mBody = new THREE.MeshStandardMaterial({ color: 0xbfe8ee, transparent: true, opacity: 0.72, roughness: 0.6, emissive: 0x1a3a40, emissiveIntensity: 0.4 });
  const mHood = toon(0x37475a);
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.5, 16, 12), mBody);
  body.position.y = 1.15;
  body.scale.set(1, 1.25, 0.85);
  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.42, 1.1, 10, 1, true), mBody);
  tail.position.y = 0.5;
  tail.rotation.x = Math.PI;
  const hood = new THREE.Mesh(new THREE.SphereGeometry(0.36, 14, 12, 0, Math.PI * 2, 0, Math.PI * 0.62), mHood);
  hood.position.set(0, 1.72, 0);
  const face = new THREE.Mesh(new THREE.SphereGeometry(0.27, 12, 10), new THREE.MeshBasicMaterial({ color: 0x0a1418 }));
  face.position.set(0, 1.66, 0.1);
  face.scale.set(1, 1.1, 0.7);
  const eyeM = new THREE.MeshBasicMaterial({ color: 0x7af0ff });
  [-1, 1].forEach((s) => {
    const e = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 8), eyeM);
    e.position.set(0.09 * s, 1.68, 0.3);
    g.add(e);
  });
  const armG = new THREE.CapsuleGeometry(0.06, 0.3, 4, 8);
  armG.translate(0, -0.18, 0);
  const armL = new THREE.Mesh(armG, mBody); armL.position.set(-0.42, 1.45, 0.05); armL.rotation.z = 0.5; armL.rotation.x = -0.4;
  const armR = new THREE.Mesh(armG, mBody); armR.position.set(0.42, 1.45, 0.05); armR.rotation.z = -0.5; armR.rotation.x = -0.4;
  const clasp = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), toon(0x7af0ff));
  clasp.position.set(0, 1.32, 0.3);
  g.add(body, tail, hood, face, armL, armR, clasp);
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  g.userData.body = body;
  g.userData.tail = tail;
  g.userData.limbs = { armL, armR, legL: armL, legR: armR };
  return g;
}

function makeSlimeKing() {
  // Rei dos Slimes v3.15: gelatina escura translucida redonda, poça + saia de gosma na base,
  // cara medonha (soquetes + olhos acesos + presas), coroa de ferro/ouro e a ESPADA ANTIGA
  // QUEBRADA NO MEIO fincada no topo (trofeu — referência ao boss gigante futuro).
  // Sem ombreiras (pedido do dono). Tudo cubico/facetado (estilo Minecraft add-on).
  const g = new THREE.Group();
  const mBody = new THREE.MeshLambertMaterial({ color: 0x2f6b3a, transparent: true, opacity: 0.86, flatShading: true });
  const mGoo = new THREE.MeshLambertMaterial({ color: 0x1c4226, flatShading: true });
  const mIron = new THREE.MeshLambertMaterial({ color: 0x4a4f58, flatShading: true });
  const mGold = toon(0xd8a83a);
  const mGlow = (c) => new THREE.MeshBasicMaterial({ color: c });

  // poça de gosma na base + saia facetada (ancora o corpo no chao, visual de slime pesado)
  const puddle = new THREE.Mesh(new THREE.CylinderGeometry(1.62, 1.85, 0.14, 10), mBody);
  puddle.position.y = 0.07;
  const skirt = new THREE.Mesh(new THREE.CylinderGeometry(1.12, 1.6, 0.62, 8), mGoo);
  skirt.position.y = 0.42;
  skirt.rotation.y = Math.PI / 8;
  // corpo GOSMA redondo (icosaedro facetado: silhueta redonda, cara cubica)
  const body = new THREE.Mesh(new THREE.IcosahedronGeometry(1.42, 1), mBody);
  body.scale.set(1, 0.95, 1);
  body.position.y = 1.3;
  // nucleo vermelho pulsante dentro da gelatina
  const core = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.62, 0.62), mGlow(0xff3b2f));
  core.position.set(0, 0.15, 0.6);
  body.add(core);
  g.add(puddle, skirt);

  // rosto medonho: soquetes escuros + olhos acesos + sobrancelhas bravas + boca com presas
  [-1, 1].forEach((s) => {
    const socket = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.3, 0.06), mGoo);
    socket.position.set(0.52 * s, 0.44, 1.14);
    body.add(socket);
    const eye = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.15, 0.06), mGlow(0xffb43a));
    eye.position.set(0.52 * s, 0.44, 1.2);
    body.add(eye);
    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.1, 0.08), mGoo);
    brow.position.set(0.54 * s, 0.7, 1.16);
    brow.rotation.z = -0.5 * s;
    body.add(brow);
  });
  const mouth = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.26, 0.07), mGlow(0x12080a));
  mouth.position.set(0, -0.46, 1.16);
  body.add(mouth);
  for (let i = 0; i < 5; i++) { // presas de cima (pra baixo)
    const tooth = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.19, 4), new THREE.MeshLambertMaterial({ color: 0xe8e4d8, flatShading: true }));
    tooth.rotation.x = Math.PI;
    tooth.position.set(-0.42 + i * 0.21, -0.6, 1.18);
    body.add(tooth);
  }
  [-0.32, 0.32].forEach((tx) => { // presas de baixo (pra cima) — sorriso de caçador
    const fang = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.16, 4), new THREE.MeshLambertMaterial({ color: 0xe8e4d8, flatShading: true }));
    fang.position.set(tx, -0.56, 1.19);
    body.add(fang);
  });

  // coroa medieval: aro octogonal + espinos cubicos + gema vermelha
  const crown = new THREE.Group();
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.56, 0.24, 8), mIron);
  crown.add(band);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const spike = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.34, 0.13), mGold);
    spike.position.set(Math.cos(a) * 0.46, 0.28, Math.sin(a) * 0.46);
    spike.rotation.y = a;
    crown.add(spike);
  }
  const midSpike = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.5, 0.16), mGold);
  midSpike.position.y = 0.36;
  const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 0), mGlow(0xff3b2f));
  gem.position.set(0, 0.52, 0);
  crown.add(midSpike, gem);
  crown.position.y = 1.44;
  crown.rotation.z = 0.12;
  body.add(crown);

  // ESPADA ANTIGA QUEBRADA NO MEIO: cabo + guarda + meia-lamina reta + corte irregular +
  // ponta torta deslocada (o dia em que um boss gigante partiu ela — historia no cenario)
  const sword = new THREE.Group();
  const mM = new THREE.MeshLambertMaterial({ color: 0xb8bec8, flatShading: true });
  const mG = new THREE.MeshLambertMaterial({ color: 0x8a6a2a, flatShading: true });
  const mH = new THREE.MeshLambertMaterial({ color: 0x5a3a6e, flatShading: true });
  const hilt = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.34, 0.09), mH);
  hilt.position.y = -0.06;
  const pom = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.08, 0.1), mG);
  pom.position.y = -0.26;
  const guard = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.07, 0.09), mG);
  guard.position.y = 0.13;
  const bladeA = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.9, 0.045), mM);
  bladeA.position.y = 0.62;
  const nick = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.16, 3), mGoo); // lasca do corte
  nick.position.y = 1.12;
  nick.rotation.z = 0.35;
  const bladeB = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.66, 0.04), mM); // metade de cima, torta
  bladeB.position.set(0.11, 1.44, 0);
  bladeB.rotation.z = -0.42;
  sword.add(hilt, pom, guard, bladeA, nick, bladeB);
  sword.scale.setScalar(2.2);
  sword.position.set(-0.55, 1.66, 0.25);
  sword.rotation.set(0.45, 0, 2.55);
  body.add(sword);

  g.add(body); // FIX v3.13.2: o corpo SEMPRE vai pro grupo (rei invisivel no passado)
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  g.userData.body = body;
  g.userData.crown = crown;
  g.userData.core = core;
  g.userData.drips = []; // mantido por compatibilidade com o idle que pulsa userData.drips
  g.userData.mouth = mouth;
  return g;
}

function makeSpiderQueen() {
  const g = new THREE.Group();
  const mBody = new THREE.MeshLambertMaterial({ color: 0x3a2c4e, flatShading: true });
  const mDark = new THREE.MeshLambertMaterial({ color: 0x241a33, flatShading: true });
  const mRed = new THREE.MeshBasicMaterial({ color: 0xff4444 });
  const mFang = new THREE.MeshLambertMaterial({ color: 0xd8cfa8, flatShading: true });
  const mEgg = new THREE.MeshStandardMaterial({ color: 0x9fd85a, roughness: 0.4, transparent: true, opacity: 0.55 });
  const mSpine = new THREE.MeshLambertMaterial({ color: 0x1a1226, flatShading: true });

  const abdomen = new THREE.Mesh(new THREE.SphereGeometry(1.5, 14, 12), mBody);
  abdomen.scale.set(1.12, 0.98, 1.32);
  abdomen.position.set(0, 1.28, -1.7);
  const hourglass = new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.66, 4), mRed);
  hourglass.rotation.x = -0.5;
  hourglass.position.set(0, 0.55, -0.9);
  abdomen.add(hourglass);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.3;
    const spine = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.55, 5), mSpine);
    spine.position.set(Math.cos(a) * 1.35, 0.5 + Math.sin(i * 2.1) * 0.5, Math.sin(a) * 1.5 - 0.2);
    spine.rotation.set(Math.sin(a) * 1.1, 0, -Math.cos(a) * 1.1);
    abdomen.add(spine);
  }
  for (let i = 0; i < 4; i++) {
    const egg = new THREE.Mesh(new THREE.SphereGeometry(0.34 - i * 0.04, 10, 8), mEgg);
    egg.position.set(-0.55 + i * 0.36, -1.3 - (i % 2) * 0.1, -0.2 + (i % 2) * 0.55);
    abdomen.add(egg);
  }
  const spinneret = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.6, 6), mDark);
  spinneret.rotation.x = Math.PI / 1.7;
  spinneret.position.set(0, -0.45, -1.78);
  abdomen.add(spinneret);
  const silk = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.01, 1.3, 5), new THREE.MeshBasicMaterial({ color: 0xe8e8f2, transparent: true, opacity: 0.5 }));
  silk.position.set(0, -1.1, -2.32);
  abdomen.add(silk);

  const thorax = new THREE.Mesh(new THREE.SphereGeometry(0.95, 12, 10), mDark);
  thorax.position.set(0, 1.12, 0.15);
  thorax.scale.set(1.05, 0.9, 1.1);
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 0.35, 8), mDark);
  neck.position.set(0, 1.2, 0.75);
  neck.rotation.x = 0.5;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.62, 12, 10), mBody);
  head.position.set(0, 1.25, 1.1);
  head.scale.set(1.12, 0.9, 0.95);
  const jaw = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.18, 0.3), mDark);
  jaw.position.set(0, -0.42, 0.42);
  head.add(jaw);
  const fangs = [];
  [-1, 1].forEach((s) => {
    const fang = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.52, 6), mFang);
    fang.position.set(0.2 * s, -0.5, 0.5);
    fang.rotation.x = 0.55;
    head.add(fang);
    fangs.push(fang);
    const eBig = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), mRed);
    eBig.position.set(0.24 * s, 0.14, 0.5);
    head.add(eBig);
    const pBig = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), new THREE.MeshBasicMaterial({ color: 0x1a1a24 }));
    pBig.position.set(0.26 * s, 0.13, 0.58);
    head.add(pBig);
    for (let i = 0; i < 2; i++) {
      const eSm = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), mRed);
      eSm.position.set((0.42 + i * 0.14) * s, 0.02 - i * 0.09, 0.42 + i * 0.06);
      head.add(eSm);
    }
  });
  const veinM = new THREE.MeshLambertMaterial({ color: 0x6a4a8a, flatShading: true });
  for (let i = 0; i < 5; i++) {
    const vein = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.05, 0.9, 5), veinM);
    const a = (i / 5) * Math.PI * 2 + 0.6;
    vein.position.set(Math.cos(a) * 0.95, 0.15, Math.sin(a) * 1.1);
    vein.rotation.set(Math.sin(a) * 1.2, 0, -Math.cos(a) * 1.2);
    abdomen.add(vein);
  }
  const dripM = new THREE.MeshStandardMaterial({ color: 0x9fd85a, roughness: 0.3, transparent: true, opacity: 0.6 });
  const eggDrips = [];
  for (let i = 0; i < 3; i++) {
    const dp = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), dripM);
    dp.position.set(-0.45 + i * 0.45, -1.52 - i * 0.06, 0.05);
    dp.scale.y = 2.1;
    abdomen.add(dp);
    eggDrips.push(dp);
  }
  abdomen.userData.eggDrips = eggDrips;

  const pedipalps = [];
  [-1, 1].forEach((s) => {
    const pp = new THREE.Group();
    pp.position.set(0.4 * s, 0.95, 0.95);
    const seg = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.05, 0.6, 6), mDark);
    seg.position.y = -0.3;
    pp.add(seg);
    const claw = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.24, 5), mFang);
    claw.position.y = -0.68;
    claw.rotation.x = Math.PI;
    pp.add(claw);
    pp.rotation.x = 0.7;
    pp.userData.baseX = 0.7;
    g.add(pp);
    pedipalps.push(pp);
  });

  const legs = [];
  for (let i = 0; i < 8; i++) {
    const sx = i % 2 ? 1 : -1;
    const row = Math.floor(i / 2);
    const hip = new THREE.Group();
    hip.position.set(0.75 * sx, 1.15, 0.75 - row * 0.75);
    hip.rotation.set(0, sx * (0.75 - row * 0.22), sx * -0.35);
    const upG = new THREE.CylinderGeometry(0.155, 0.11, 1.6, 7);
    upG.translate(0, 0.74, 0);
    hip.add(new THREE.Mesh(upG, mDark));
    for (let sp = 0; sp < 4; sp++) {
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.3, 4), mSpine);
      spike.position.set(0, 0.28 + sp * 0.46, 0.12);
      spike.rotation.x = -0.5;
      hip.add(spike);
    }
    const knee = new THREE.Group();
    knee.position.y = 1.6;
    knee.rotation.z = sx * 1.45;
    const loG = new THREE.CylinderGeometry(0.105, 0.068, 2.2, 7);
    loG.translate(0, -1.06, 0);
    knee.add(new THREE.Mesh(loG, mBody));
    const ankle = new THREE.Group();
    ankle.position.y = -2.2;
    ankle.rotation.z = sx * -1.75;
    const tarG = new THREE.CylinderGeometry(0.062, 0.036, 1.3, 6);
    tarG.translate(0, -0.61, 0);
    ankle.add(new THREE.Mesh(tarG, mDark));
    const foot = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.3, 5), mSpine);
    foot.position.y = -1.32;
    foot.rotation.x = Math.PI;
    ankle.add(foot);
    knee.add(ankle);
    hip.add(knee);
    hip.userData.knee = knee;
    knee.userData.ankle = ankle;
    knee.userData.baseZ = sx * 1.45;
    ankle.userData.baseZ = sx * -1.75;
    hip.userData.baseY = sx * (0.75 - row * 0.22);
    hip.userData.baseZ = sx * -0.35;
    g.add(hip);
    legs.push(hip);
  }

  g.add(abdomen, thorax, neck, head);

  try {
    new GLTFLoader().load('models/spider.glb', (gltf) => {
      g.userData.gltfHolder = bindGltfModel(g, gltf, 3.4, { zOffset: true, fallbackColor: 0x3a2c4e });
      [abdomen, thorax, neck, head, ...pedipalps, ...legs].forEach((o) => { o.visible = false; });
    }, undefined, () => {});
  } catch (err) { /* fallback: modelo procedural */ }

  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  g.userData.legs = legs;
  g.userData.body = abdomen;
  g.userData.thorax = thorax;
  g.userData.head = head;
  g.userData.fangs = fangs;
  g.userData.pedipalps = pedipalps;
  g.userData.silk = silk;
  return g;
}

function makeLich() {
  const g = new THREE.Group();
  const mRobe = new THREE.MeshLambertMaterial({ color: 0x2c2440, flatShading: true });
  const mTrim = new THREE.MeshLambertMaterial({ color: 0x4a3f6e, flatShading: true });
  const mBone = new THREE.MeshLambertMaterial({ color: 0xe8e2d0, flatShading: true });
  const mGlow = new THREE.MeshBasicMaterial({ color: 0x66e8ff });

  const robe = new THREE.Mesh(new THREE.ConeGeometry(0.85, 2.0, 10), mRobe);
  robe.position.y = 1.0;
  const trim = new THREE.Mesh(new THREE.TorusGeometry(0.72, 0.06, 6, 12), mTrim);
  trim.rotation.x = Math.PI / 2;
  trim.position.y = 0.35;
  const chest = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.55, 0.7, 8), mRobe);
  chest.position.y = 1.6;
  [-1, 1].forEach((s) => {
    const p = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 6), mTrim);
    p.scale.set(1.2, 0.8, 1);
    p.position.set(0.5 * s, 1.9, 0);
    g.add(p);
  });
  g.add(robe, trim, chest);

  const skull = new THREE.Group();
  const skullMesh = new THREE.Mesh(new THREE.SphereGeometry(0.3, 10, 8), mBone);
  skullMesh.scale.set(1, 1.05, 0.95);
  skull.add(skullMesh);
  const jaw = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.12, 0.24), mBone);
  jaw.position.set(0, -0.22, 0.08);
  skull.add(jaw);
  [-1, 1].forEach((s) => {
    const socket = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 8), new THREE.MeshBasicMaterial({ color: 0x101018 }));
    socket.position.set(0.13 * s, 0.05, 0.24);
    skull.add(socket);
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.055, 6, 6), mGlow);
    pupil.position.set(0.13 * s, 0.05, 0.3);
    skull.add(pupil);
    const horn = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.42, 5), mTrim);
    horn.position.set(0.24 * s, 0.32, -0.05);
    horn.rotation.z = -0.7 * s;
    skull.add(horn);
  });
  skull.position.y = 2.28;
  g.add(skull);

  const staff = new THREE.Group();
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.06, 2.6, 6), mTrim);
  shaft.position.y = 1.3;
  staff.add(shaft);
  const cradle = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.04, 6, 10), mTrim);
  cradle.position.y = 2.68;
  cradle.rotation.x = Math.PI / 2.4;
  staff.add(cradle);
  const orb = new THREE.Mesh(new THREE.IcosahedronGeometry(0.17, 1), mGlow);
  orb.position.y = 2.68;
  staff.add(orb);
  staff.position.set(0.85, 0, 0.15);
  staff.rotation.z = -0.12;
  g.add(staff);

  const aura = new THREE.Mesh(new THREE.SphereGeometry(1.0, 10, 8), new THREE.MeshBasicMaterial({ color: 0x66e8ff, transparent: true, opacity: 0.07 }));
  aura.position.y = 1.5;
  g.add(aura);

  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  g.userData.orb = orb;
  g.userData.staff = staff;
  g.userData.skull = skull;
  g.userData.jaw = jaw;
  g.userData.aura = aura;
  return g;
}

function makeTroll() {
  const g = new THREE.Group();
  const fallback = () => {
    const fb = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.9, 1.2, 6, 10), toon(0x7a8f5a));
    body.position.y = 1.85;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.5, 10, 8), toon(0x7a8f5a));
    head.position.set(0, 2.9, 0.35);
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 8), new THREE.MeshBasicMaterial({ color: 0xffaa33 }));
    eye.position.set(0, 2.95, 0.8);
    const armL = new THREE.Mesh(new THREE.CapsuleGeometry(0.3, 1.2, 4, 8), toon(0x7a8f5a));
    armL.position.set(-1.1, 2.3, 0);
    const armR = armL.clone(); armR.position.x = 1.1;
    const legL = new THREE.Mesh(new THREE.CapsuleGeometry(0.3, 0.7, 4, 8), toon(0x5c7044));
    legL.position.set(-0.45, 0.7, 0);
    const legR = legL.clone(); legR.position.x = 0.45;
    fb.add(body, head, eye, armL, armR, legL, legR);
    fb.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    return fb;
  };
  const fail = (err) => {
    console.error('[modelos] falha no cyclop.glb:', err);
    modelStatus = '\u2716 cyclop.glb FALHOU: ' + ((err && err.message) || 'erro') + ' \u2014 reserva ativo';
    if (!g.userData.gltfHolder) g.add(fallback());
  };
  new GLTFLoader().load('models/cyclop.glb', (gltf) => {
    try {
      bindGltfModel(g, gltf, 3.6, { raw: true });
      if (!gltfCache['cyclop_ok']) {
        gltfCache['cyclop_ok'] = true;
        console.log('[modelos] cyclop.glb OK');
      }
    } catch (err) { fail(err); }
  }, undefined, fail);
  return g;
}

const MONSTER_FACTORIES = { slime: makeSlime, bat: makeBat, wolf: makeWolf, golem: makeGolem, kraken: makeKraken, goblin: makeGoblin, wraith: makeWraith, slimeking: makeSlimeKing, spider: makeSpiderQueen, lich: makeLich, troll: makeTroll, dragon: makeDragon };

// ---------- Terrain ----------
// Altura do terreno em qualquer ponto (MESMA formula do buildGround) —
// usada pra pe do player/NPC/monstro acompanhar o chao em vez de afundar.
function terrainY(x, z) {
  // v3.15 (autorizacao do dono): CHAO 100% PLANO — o terreno com noise custava FPS caro
  // (63k vertices + normals + tdas as entidades consultando terrainY). Retorna 0 e todos
  // os sistemas (decos, entidades, arena) continuam funcionando sem alteracao.
  return 0;
}

let water = null;
function buildGround() {
  // v3.15 (pedido do dono: "Deixa so um chao plano, verde"): UM plano, UMA quad (4 vertices
  // em vez de 63k), textura pixel verde repetida. Estradas viram faixas de terra em
  // buildPaths (1 draw call) pra manter a navegacao do mapa.
  const geo = new THREE.PlaneGeometry(1080, 1080, 1, 1);
  geo.rotateX(-Math.PI / 2);
  // v3.16 (dono): "um unico bloco pintado de verde, grande, que pega o mapa todo. Sem textura"
  const mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color: 0x4d8f3f }));
  mesh.receiveShadow = true;
  scene.add(mesh);
}

// estradas de terra (faixas planas mescladas em UM mesh — barato e mantem a orientacao)
function buildPaths() {
  const geos = [];
  for (const [x1, z1, x2, z2] of PATHS) {
    const dx = x2 - x1, dz = z2 - z1;
    const len = Math.hypot(dx, dz);
    if (len < 2) continue;
    const g = new THREE.PlaneGeometry(4.6, len + 2.5, 1, 1);
    g.rotateX(-Math.PI / 2);
    g.rotateY(Math.atan2(dx, dz));
    g.translate((x1 + x2) / 2, 0.05, (z1 + z2) / 2);
    geos.push(g);
  }
  const mesh = new THREE.Mesh(mergeGeometries(geos), new THREE.MeshLambertMaterial({ color: 0xc2a06e }));
  mesh.receiveShadow = true;
  scene.add(mesh);
}

function buildWater() {
  // v3.15: leito de areia embaixo da agua (o chao plano ficou verde em todo o mapa)
  const bedGeo = new THREE.CircleGeometry(POND.r + 1.8, 32);
  bedGeo.rotateX(-Math.PI / 2);
  const bed = new THREE.Mesh(bedGeo, new THREE.MeshLambertMaterial({ color: 0x8a7350 }));
  bed.position.set(POND.x, 0.02, POND.z);
  bed.receiveShadow = true;
  scene.add(bed);
  const geo = new THREE.CircleGeometry(POND.r, 40);
  geo.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geo, new THREE.MeshPhongMaterial({
    color: 0x3f86c9, transparent: true, opacity: 0.82, shininess: 90,
  }));
  mesh.position.set(POND.x, 0.3, POND.z);
  scene.add(mesh);
  water = mesh;
  colliders.push({ x: POND.x, z: POND.z, r: POND.r + 0.2, pond: true });
}

// ======================================================================
// PLANO DE MAPA (v3.18) — o mapa INTEIRO declarado num lugar so.
// Zonas -> layout automatico (anel / pontos exatos). Nada aleatorio, nada
// espalhado pelo codigo: pra mover/organizar, mexe AQUI (ou usa o modo
// construcao dentro do jogo, que aplica as posicoes do dono por cima).
// IMPORTANTE: a ORDEM de registro das construcoes NAO muda — o modo
// construcao e as posicoes do dono (BUILD_DEFAULTS) dependem dela.
// ======================================================================
// Layout ANEL: n itens igualmente espacados num circulo de raio r.
const ringPts = (cx, cz, r, n, a0 = 0) => {
  const out = [];
  for (let i = 0; i < n; i++) {
    const a = a0 + (i / n) * Math.PI * 2;
    out.push([Math.round(cx + Math.sin(a) * r), Math.round(cz + Math.cos(a) * r)]);
  }
  return out;
};

const MAP_PLAN = {
  // ---------- VILA (0, 80): poco no centro, casas em anel de frente pro centro ----------
  casasAnel: { centro: VILLAGE, r: 26, n: 8, a0: 0.35 },
  casasInternas: [[12, 89], [-11, 100], [17, 63], [-17, 60], [-20, 72], [21, 84]], // becos
  // Construcoes da vila (dx/dz relativos ao centro da vila) — ORDEM FIXA:
  construcoesVila: [
    // v3.19: 'build' = builder de CUBOS (proc.: leve, poucos draw calls). Mesmos
    // dx/dz/rot e MESMOS NOMES de registro — saves do dono continuam valendo.
    { build: 'bell_tower', dx: 10, dz: -14, h: 10, rot: -0.62, r: 2.2, note: 'torre do sino, face +Z pro poco' },
    { build: 'inn', dx: -15, dz: 2, h: 8.0, rot: 1.7, collide: true, camBlocker: true, hw: 4.3, hd: 3.4 },
    { build: 'barracks', dx: 15, dz: -6, h: 6.5, rot: -1.19, collide: true, camBlocker: true, hw: 4.7, hd: 3.0 },
    { build: 'market', dx: 6, dz: 5, h: 2.6, rot: -2.27, r: 1.2, noShadow: true, c1: 0xc94a3a, note: 'banca do centro (lado L)' },
    { build: 'market', dx: -6, dz: 5, h: 2.6, rot: 2.27, r: 1.2, noShadow: true, c1: 0x3a7dc9, note: 'banca do centro (lado O)' },
    { build: 'bench', dx: 4, dz: 8, h: 0.75, rot: -2.68, r: 0.5, noShadow: true },
    { build: 'bench', dx: -4, dz: 8, h: 0.75, rot: 2.68, r: 0.5, noShadow: true },
    { build: 'cart', dx: 19, dz: 12, h: 1.6, rot: -2.13, r: 0.8, noShadow: true },
    // lojas nos portoes (entrada norte e leste) — comerciante recebendo gente da estrada
    { build: 'market', dx: -6, dz: 32, h: 2.6, rot: 2.5, r: 1.2, noShadow: true, c1: 0x3a9a6a },
    { build: 'market', dx: 7, dz: 31, h: 2.6, rot: -2.19, r: 1.2, noShadow: true, c1: 0xc97a2a },
    { build: 'market', dx: 31, dz: 2, h: 2.6, rot: -2.68, r: 1.2, noShadow: true, c1: 0x8a5ac9 },
  ],
  // ---------- FAZENDA: moinho/estabulo FORA do nucleo (celeiro, silo, plantacao e fardos ja ocupam o centro) ----------
  construcoesFazenda: [
    { model: 'mill', dx: 26, dz: -14, h: 9.5, rot: -1.08, collide: true, camBlocker: true },
    { model: 'stable', dx: -24, dz: 18, h: 6.0, rot: 2.21, collide: true, camBlocker: true },
  ],
  // ---------- LAGOA ----------
  construcoesLagoa: [
    { model: 'gazebo', dx: POND.r + 5, dz: 4, h: 3.6, rot: 0.8, r: 1.2, noShadow: true },
  ],
  // ---------- cargas da vila: 2 barris + 2 caixotes ----------
  cargasVila: [[8, 74], [14, 70], [-13, 76], [-19, 72]],
};

const houseSpots = ringPts(MAP_PLAN.casasAnel.centro.x, MAP_PLAN.casasAnel.centro.z,
  MAP_PLAN.casasAnel.r, MAP_PLAN.casasAnel.n, MAP_PLAN.casasAnel.a0);
MAP_PLAN.casasInternas.forEach(([hx, hz]) => houseSpots.push([hx, hz]));

function treeSpotOk(x, z) {
  if (pathFactor(x, z) > 0.12) return false;
  if (Math.hypot(x - ARENA.x, z - ARENA.z) < 46) return false; // arena espacial limpa
  if (Math.hypot(x - POND.x, z - POND.z) < POND.r + 2.4) return false;
  if (Math.hypot(x - SPAWN.x, z - SPAWN.z) < 6) return false;
  if (Math.hypot(x - RUINS.x, z - RUINS.z) < 14) return false;
  for (const p of [FARM, GRAVEYARD, CAMP, MINE, TOWER, HORSE_SPOT]) if (Math.hypot(x - p.x, z - p.z) < 16) return false;
  for (const h of houseSpots) if (Math.hypot(x - h[0], z - h[1]) < 9) return false;
  if (Math.hypot(x - VILLAGE.x, z - VILLAGE.z) < VILLAGE.r + 6) return false; // FASE 2: nada colado na muralha
  return Math.abs(x) < 500 && Math.abs(z) < 500;
}

function buildTrees() {
  // ARVORES GLB do dono (Kay Kit): 4 variantes mergeadas por material (poucos draw calls)
  // + vento nas copas. Arvores antigas de cones REMOVIDAS.
  const spots = [];
  let tries = 0;
  while (spots.length < 300 && tries < 28000) {
    tries++;
    const x = rand(-500, 500), z = rand(-500, 500);
    if (!treeSpotOk(x, z)) continue;
    const inForest = Math.max(Math.abs(x - DEEPFOREST.x) / DEEPFOREST.rx, Math.abs(z - DEEPFOREST.z) / DEEPFOREST.rz) < 1;
    spots.push([x, z, inForest]);
    colliders.push({ x, z, r: 0.5 });
  }
  const norm = [], oak = [], twisted = [], dead = [];
  spots.forEach(([x, z, inForest], i) => {
    const rotY = hash(x, z) * 6.28;
    if (inForest && i % 4 === 0) twisted.push([x, z, rand(0.42, 0.58), rotY]);
    else if (inForest && i % 7 === 0) dead.push([x, z, rand(0.45, 0.62), rotY]);
    else if (i % 2 === 0) norm.push([x, z, rand(0.55, 0.85), rotY]);
    else oak.push([x, z, rand(0.55, 0.85), rotY]);
  });
  scatterGltf('models/tree1.glb', norm, { wind: 0.022, sink: 0.12 });
  scatterGltf('models/tree2.glb', oak, { wind: 0.022, sink: 0.12 });
  scatterGltf('models/tree3.glb', twisted, { wind: 0.026, sink: 0.1 });
  scatterGltf('models/deadtree.glb', dead, { wind: 0.014, sink: 0.1 });
  return;
  const trunkG = new THREE.CylinderGeometry(0.24, 0.4, 1.9, 8);
  trunkG.translate(0, 0.95, 0);
  const trunkM = mat(0x7a5230, { map: TEX.bark });
  const layerG = new THREE.ConeGeometry(1.15, 1.7, 8);
  const pineMats = [mat(0x2f6b34, { map: TEX.leaf }), mat(0x3a7d3e, { map: TEX.leaf }), mat(0x2a5f30, { map: TEX.leaf })];
  const clumpG = new THREE.IcosahedronGeometry(1.1, 1);
  const leafMats = [mat(0x4e9440, { map: TEX.leaf }), mat(0x5aa348, { map: TEX.leaf }), mat(0x3f8238, { map: TEX.leaf })];
  if (false) {
  const trunks = new THREE.InstancedMesh(trunkG, trunkM, pines.length + leafy.length);
  const pineLayers = pineMats.map((m) => new THREE.InstancedMesh(layerG, m, Math.max(1, pines.length)));
  const leafClumps = leafMats.map((m) => new THREE.InstancedMesh(clumpG, m, Math.max(1, leafy.length)));
  pineMats.forEach((m) => addWind(m, 0.045));
  leafMats.forEach((m) => addWind(m, 0.06));
  const dummy = new THREE.Object3D();
  let ti = 0;
  pines.forEach(([x, z, s], i) => {
    dummy.rotation.set(0, hash(x, z) * 6.28, 0);
    dummy.position.set(x, 0, z); dummy.scale.setScalar(s);
    dummy.updateMatrix(); trunks.setMatrixAt(ti++, dummy.matrix);
    [[1.35, 2.0, 1.0], [1.05, 2.9, 0.8], [0.75, 3.7, 0.6]].forEach(([r, y, sc], li) => {
      dummy.position.set(x, y * s, z);
      dummy.scale.set(r * s, sc * 1.5 * s, r * s);
      dummy.updateMatrix();
      pineLayers[li].setMatrixAt(i, dummy.matrix);
    });
    colliders.push({ x, z, r: 0.55 * s });
  });
  leafy.forEach(([x, z, s], i) => {
    dummy.rotation.set(0, hash(z, x) * 6.28, 0);
    dummy.position.set(x, 0, z); dummy.scale.setScalar(s);
    dummy.updateMatrix(); trunks.setMatrixAt(ti++, dummy.matrix);
    [[0, 2.7, 0, 1.15], [0.55, 2.25, 0.3, 0.7], [-0.5, 2.35, -0.25, 0.65]].forEach(([ox, oy, oz, sc], ci) => {
      dummy.position.set(x + ox * s, oy * s, z + oz * s);
      dummy.scale.setScalar(sc * s);
      dummy.updateMatrix();
      leafClumps[ci].setMatrixAt(i, dummy.matrix);
    });
    colliders.push({ x, z, r: 0.55 * s });
  });
  pineLayers.forEach((m) => (m.count = pines.length));
  leafClumps.forEach((m) => (m.count = leafy.length));
  [trunks, ...pineLayers, ...leafClumps].forEach((m) => { m.castShadow = true; m.receiveShadow = true; scene.add(m); });
  }
}

function buildGrassAndRocks() {
  const grassOk2 = (x, z) => pathFactor(x, z) <= 0.25
    && Math.hypot(x - POND.x, z - POND.z) >= POND.r + 1
    && Math.hypot(x - ARENA.x, z - ARENA.z) >= 46
    && Math.hypot(x - VILLAGE.x, z - VILLAGE.z) >= VILLAGE.r - 6;
  // VEGETACAO GLB do dono: grama real, grama alta, arbustos, fernas, pedras.
  // Tudo mergeado por material (pouquissimos draw calls) e com vento.
  // (os tufos de plano e dodecaedros antigos foram REMOVIDOS)
  const grassSpots = [], tallSpots = [], bushSpots = [], bushFSpots = [], fernSpots = [], rockSpots = [], pebbleSpots = [];
  {
    let tries = 0;
    while (grassSpots.length < 4300 && tries < 120000) {
      tries++;
      const x = rand(-500, 500), z = rand(-500, 500);
      if (!grassOk2(x, z)) continue;
      const rotY = hash(x, z) * 6.28;
      // tufos: um monte de grama junta
      for (let j = 0; j < 3 && grassSpots.length < 4300; j++) {
        const bx = x + rand(-1.2, 1.2), bz = z + rand(-1.2, 1.2);
        if (!grassOk2(bx, bz)) continue;
        grassSpots.push([bx, bz, rand(0.8, 1.5), rotY]);
      }
      const r = Math.random();
      if (r < 0.12) tallSpots.push([x + rand(-2, 2), z + rand(-2, 2), rand(0.7, 1.2), rand(0, 6.28)]);
      else if (r < 0.20) (r < 0.15 ? bushSpots : bushFSpots).push([x + rand(-3, 3), z + rand(-3, 3), rand(0.8, 1.6), rand(0, 6.28)]);
      else if (r < 0.30) fernSpots.push([x + rand(-2.5, 2.5), z + rand(-2.5, 2.5), rand(0.16, 0.3), rand(0, 6.28)]);
      else if (r < 0.36) rockSpots.push([x + rand(-3, 3), z + rand(-3, 3), rand(0.45, 0.8), rand(0, 6.28)]);
      else if (r < 0.44) pebbleSpots.push([x + rand(-1.5, 1.5), z + rand(-1.5, 1.5), rand(0.8, 1.8), rand(0, 6.28)]);
    }
  }
  rockSpots.forEach(([x, z]) => { if (Math.hypot(x - SPAWN.x, z - SPAWN.z) > 4) colliders.push({ x, z, r: 1.1 }); });
  scatterGltf('models/grass.glb', grassSpots, { wind: 0.05, sink: 0.04, shadow: false });
  scatterGltf('models/tallgrass.glb', tallSpots, { wind: 0.06, sink: 0.04, shadow: false });
  scatterGltf('models/bush.glb', bushSpots, { wind: 0.03, sink: 0.1, shadow: false });
  scatterGltf('models/bush_flowers.glb', bushFSpots, { wind: 0.03, sink: 0.1, shadow: false });
  scatterGltf('models/fern.glb', fernSpots, { wind: 0.05, sink: 0.06, shadow: false });
  scatterGltf('models/rock_big.glb', rockSpots, { sink: 0.16 });
  scatterGltf('models/pebble.glb', pebbleSpots, { sink: 0.05, shadow: false });

  if (false) {
  // grama de verdade (estilo Minecraft): 2 planos cruzados com textura alpha + vento
  const tuftG = (() => {
    const p1 = new THREE.PlaneGeometry(0.9, 0.9);
    p1.translate(0, 0.45, 0);
    const p2 = p1.clone();
    p2.rotateY(Math.PI / 2);
    const g1 = p1.toNonIndexed(), g2 = p2.toNonIndexed();
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([...g1.attributes.position.array, ...g2.attributes.position.array]), 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([...g1.attributes.uv.array, ...g2.attributes.uv.array]), 2));
    geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array([...g1.attributes.normal.array, ...g2.attributes.normal.array]), 3));
    return geo;
  })();
  const tuftM = new THREE.MeshLambertMaterial({ map: TEX.grassBlade, alphaTest: 0.5, side: THREE.DoubleSide });
  addWind(tuftM, 0.14);
  const tufts = new THREE.InstancedMesh(tuftG, tuftM, 12000);
  const rockG = new THREE.DodecahedronGeometry(0.7, 0);
  const rockM = mat(0x8b8d90, { map: TEX.rock });
  const rocks = new THREE.InstancedMesh(rockG, rockM, 400);
  const dummy = new THREE.Object3D();
  let ti = 0, guard = 0;
  const TUFT_N = 12000;
  const grassOk2 = (x, z) => grassOk(x, z);
  const grassOk = (x, z) => pathFactor(x, z) <= 0.25
    && Math.hypot(x - POND.x, z - POND.z) >= POND.r + 1
    && Math.hypot(x - ARENA.x, z - ARENA.z) >= 19
    && Math.hypot(x - VILLAGE.x, z - VILLAGE.z) >= VILLAGE.r - 6;
  const gtint = [0xffffff, 0xe6ffd8, 0xd2f2be, 0xf2ffe0].map((c) => new THREE.Color(c));
  while (ti < TUFT_N && guard < 160000) {
    guard++;
    const x = rand(-500, 500), z = rand(-500, 500);
    if (!grassOk(x, z)) continue;
    // tufo: varias lâminas juntas (grama densa estilo Minecraft)
    for (let j = 0; j < 6 && ti < TUFT_N; j++) {
      const bx = x + rand(-1.5, 1.5), bz = z + rand(-1.5, 1.5);
      if (!grassOk(bx, bz)) continue;
      const gy = terrainY(bx, bz); // v3.15: chao plano (era formula de noise duplicada)
      dummy.position.set(bx, gy - 0.06, bz);
      dummy.scale.set(rand(0.7, 1.6), rand(0.75, 2.0), rand(0.7, 1.6));
      dummy.rotation.y = hash(bx, bz) * 6.28;
      dummy.updateMatrix();
      tufts.setMatrixAt(ti, dummy.matrix);
      tufts.setColorAt(ti, gtint[Math.floor(hash(bx, bz) * gtint.length) % gtint.length]);
      ti++;
    }
  }
  tufts.count = ti;
  if (tufts.instanceColor) tufts.instanceColor.needsUpdate = true;
  tufts.receiveShadow = true;
  scene.add(tufts);
  }

  const dummy = new THREE.Object3D(); // usado pelas flores/arbustos abaixo
  const flowerG = new THREE.SphereGeometry(0.09, 6, 5);
  const flowers = new THREE.InstancedMesh(flowerG, new THREE.MeshLambertMaterial({ color: 0xffffff }), 1200);
  const palette = [0xffffff, 0xffd76a, 0xff8ab0, 0xff5a5a, 0xb08aff].map((c) => new THREE.Color(c));
  let fi = 0, fg = 0;
  while (fi < 1200 && fg < 20000) {
    fg++;
    const x = rand(-500, 500), z = rand(-500, 500);
    if (pathFactor(x, z) > 0.15) continue;
    if (Math.hypot(x - POND.x, z - POND.z) < POND.r + 1.5) continue;
    if (Math.hypot(x - ARENA.x, z - ARENA.z) < 46) continue;
    dummy.position.set(x, 0.26, z);
    dummy.scale.setScalar(rand(0.7, 1.3));
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    flowers.setMatrixAt(fi, dummy.matrix);
    flowers.setColorAt(fi, palette[Math.floor(hash(x, z) * palette.length) % palette.length]);
    fi++;
  }
  flowers.count = fi;
  if (flowers.instanceColor) flowers.instanceColor.needsUpdate = true;
  scene.add(flowers);

  const bushG = new THREE.IcosahedronGeometry(0.55, 1);
  const bushM = mat(0x3f8238);
  addWind(bushM, 0.05);
  const bushes = new THREE.InstancedMesh(bushG, bushM, 500);
  let bi = 0, bg = 0;
  while (bi < 500 && bg < 14000) {
    bg++;
    const x = rand(-500, 500), z = rand(-500, 500);
    if (pathFactor(x, z) > 0.12) continue;
    if (Math.hypot(x - POND.x, z - POND.z) < POND.r + 2) continue;
    if (Math.hypot(x - VILLAGE.x, z - VILLAGE.z) < VILLAGE.r - 4) continue;
    if (Math.hypot(x - ARENA.x, z - ARENA.z) < 46) continue; // arena espacial limpa
    dummy.position.set(x, 0.3, z);
    dummy.scale.set(rand(0.8, 1.6), rand(0.6, 1.1), rand(0.8, 1.6));
    dummy.rotation.set(0, hash(x, z) * 6.28, 0);
    dummy.updateMatrix();
    bushes.setMatrixAt(bi++, dummy.matrix);
  }
  bushes.count = bi;
  bushes.castShadow = true; bushes.receiveShadow = true;
  scene.add(bushes);
}


// ======================================================================
// CONSTRUCOES EM CUBOS (v3.19) — pedido do dono: "do jeito antigo, com o
// minimo de blocos possiveis, mas bonitas, pixels detalhadas". Cada builder
// devolve um Group de meshes; mergeGroup junta tudo por material (1-4 draw
// calls por construcao) e placeCube usa o MESMO contrato do placeGltf
// (registro SINCRONO no BUILD_ITEMS, colisor, camBlocker) com os MESMOS
// NOMES — os saves do modo construcao do dono continuam valendo.
// ======================================================================
const cubeMatCache = new Map();
const cmat = (color, tex) => {
  const key = color + '|' + (tex ? tex.uuid : '');
  if (!cubeMatCache.has(key)) cubeMatCache.set(key, mat(color, tex ? { map: tex } : {}));
  return cubeMatCache.get(key);
};

function mergeGroup(g) {
  g.updateMatrixWorld(true);
  const groups = new Map();
  g.traverse((o) => {
    if (!o.isMesh) return;
    const geo = o.geometry.clone();
    geo.applyMatrix4(o.matrixWorld);
    const id = o.material.uuid;
    if (!groups.has(id)) groups.set(id, { mat: o.material, geos: [] });
    groups.get(id).geos.push(geo);
  });
  const out = new THREE.Group();
  for (const [, grp] of groups) {
    const merged = mergeGeometries(grp.geos, false);
    if (!merged) continue;
    const mesh = new THREE.Mesh(merged, grp.mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    out.add(mesh);
  }
  return out;
}

function placeCube(builder, name, x, z, rotY = 0, opts = {}) {
  // Mesmo contrato do placeGltf: registro SINCRONO na chamada (a ordem do array
  // e a ordem do codigo, igual em qualquer dispositivo).
  const wantsItem = !!(opts.collide || opts.r || opts.camBlocker);
  const item = wantsItem ? { id: BUILD_ITEMS.length, name, url: null, x, z, rotY, targetH: opts.h || 0, holder: null, moved: false, collider: null } : null;
  if (item) BUILD_ITEMS.push(item);
  try {
    const g = mergeGroup(builder(opts || {}));
    if (opts.noShadow) g.traverse((o) => { if (o.isMesh) o.castShadow = false; });
    const holder = new THREE.Group();
    holder.add(g);
    holder.position.set(x, terrainY(x, z), z);
    holder.rotation.y = rotY;
    scene.add(holder);
    if (opts.camBlocker) camBlockers.push(holder);
    if (opts.collide) colliders.push({ x, z, hw: opts.hw || 3.6, hd: opts.hd || 3.1, rot: rotY });
    else if (opts.r) colliders.push({ x, z, r: opts.r });
    if (item) {
      item.holder = holder;
      item.collider = (opts.collide || opts.r) ? colliders[colliders.length - 1] : null;
    }
    return holder;
  } catch (e) { console.error('[cubos] place falhou', name, e); return null; }
}

// ---------- builders (base sempre em y=0, frente sempre +Z) ----------
function makeBarrelCube() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.3, 0.78, 12), cmat(0x8a6a45, TEX.wood));
  body.position.y = 0.39;
  const bandG = new THREE.TorusGeometry(0.375, 0.03, 6, 14);
  bandG.rotateX(Math.PI / 2);
  const b1 = new THREE.Mesh(bandG, cmat(0x4a3524)); b1.position.y = 0.2;
  const b2 = new THREE.Mesh(bandG, cmat(0x4a3524)); b2.position.y = 0.6;
  const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.06, 12), cmat(0x6e4a2c, TEX.wood));
  lid.position.y = 0.79;
  g.add(body, b1, b2, lid);
  return g;
}

function makeCrateCube() {
  const g = new THREE.Group();
  const box = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.82, 0.82), cmat(0x8a6a45, TEX.wood));
  box.position.y = 0.41;
  g.add(box);
  const eM = cmat(0x5a3e26, TEX.wood);
  const mk = (w, h, d, x, y, z) => { const e = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), eM); e.position.set(x, y, z); g.add(e); };
  mk(0.9, 0.09, 0.9, 0, 0.86, 0);
  mk(0.9, 0.09, 0.09, 0, 0.04, 0.42); mk(0.9, 0.09, 0.09, 0, 0.04, -0.42);
  mk(0.09, 0.86, 0.09, 0.42, 0.43, 0.42); mk(0.09, 0.86, 0.09, -0.42, 0.43, 0.42);
  mk(0.09, 0.86, 0.09, 0.42, 0.43, -0.42); mk(0.09, 0.86, 0.09, -0.42, 0.43, -0.42);
  mk(0.92, 0.06, 0.06, 0, 0.43, 0.44); mk(0.92, 0.06, 0.06, 0, 0.43, -0.44);
  mk(0.06, 0.06, 0.92, 0.44, 0.43, 0); mk(0.06, 0.06, 0.92, -0.44, 0.43, 0);
  return g;
}

function makeBenchCube() {
  const g = new THREE.Group();
  const seat = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.1, 0.5), cmat(0x8a6a45, TEX.wood));
  seat.position.y = 0.45;
  const back = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.45, 0.08), cmat(0x8a6a45, TEX.wood));
  back.position.set(0, 0.68, -0.24);
  const legG = new THREE.BoxGeometry(0.12, 0.45, 0.45);
  const l1 = new THREE.Mesh(legG, cmat(0x6e4a2c, TEX.wood)); l1.position.set(-0.6, 0.22, 0);
  const l2 = new THREE.Mesh(legG, cmat(0x6e4a2c, TEX.wood)); l2.position.set(0.6, 0.22, 0);
  g.add(seat, back, l1, l2);
  return g;
}

function makeCartCube() {
  const g = new THREE.Group();
  const bed = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.18, 2.1), cmat(0x8a6a45, TEX.wood));
  bed.position.y = 0.62;
  const sideL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.3, 2.1), cmat(0x6e4a2c, TEX.wood));
  sideL.position.set(-0.55, 0.82, 0);
  const sideR = sideL.clone(); sideR.position.x = 0.55;
  const railB = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.3, 0.08), cmat(0x6e4a2c, TEX.wood));
  railB.position.set(0, 0.82, -1.05);
  const railF = railB.clone(); railF.position.z = 1.05;
  const wheelG = new THREE.CylinderGeometry(0.38, 0.38, 0.1, 10);
  wheelG.rotateZ(Math.PI / 2);
  const wheelM = cmat(0x4a3524, TEX.wood);
  const w1 = new THREE.Mesh(wheelG, wheelM); w1.position.set(-0.62, 0.38, 0.7);
  const w2 = new THREE.Mesh(wheelG, wheelM); w2.position.set(0.62, 0.38, 0.7);
  const w3 = new THREE.Mesh(wheelG, wheelM); w3.position.set(-0.62, 0.38, -0.7);
  const w4 = new THREE.Mesh(wheelG, wheelM); w4.position.set(0.62, 0.38, -0.7);
  const pole = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 1.0), cmat(0x6e4a2c, TEX.wood));
  pole.position.set(0, 0.5, 1.5);
  g.add(bed, sideL, sideR, railB, railF, w1, w2, w3, w4, pole);
  return g;
}

function makeMarketCube(o = {}) {
  const g = new THREE.Group();
  const counter = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.95, 0.95), cmat(0x8a6a45, TEX.wood));
  counter.position.y = 0.48;
  const front = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.35, 0.1), cmat(0x6e4a2c, TEX.wood));
  front.position.set(0, 0.18, 0.5);
  const poleG = new THREE.CylinderGeometry(0.06, 0.06, 2.4, 6);
  const pM = cmat(0x6e4a2c, TEX.wood);
  const p1 = new THREE.Mesh(poleG, pM); p1.position.set(-1.05, 1.2, -0.35);
  const p2 = new THREE.Mesh(poleG, pM); p2.position.set(1.05, 1.2, -0.35);
  const c1 = o.c1 || 0xc94a3a, c2 = o.c2 || 0xe8e2d4;
  const stripeG = new THREE.BoxGeometry(0.36, 0.07, 1.5);
  for (let i = 0; i < 7; i++) {
    const st = new THREE.Mesh(stripeG, cmat(i % 2 ? c2 : c1));
    st.position.set(-1.08 + i * 0.36, 2.25, 0.2);
    st.rotation.x = 0.16;
    g.add(st);
  }
  const item1 = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), cmat(0xc94a3a));
  item1.position.set(-0.55, 1.05, 0.05);
  const item2 = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.22, 0.3), cmat(0xd8a83a));
  item2.position.set(0.45, 1.06, 0);
  g.add(counter, front, p1, p2, item1, item2);
  return g;
}

function makeHouseCube(o = {}) {
  const v = o.variant || 0;
  const g = new THREE.Group();
  const wallM = cmat(v === 0 ? 0xe8dcc0 : 0xdcc8a8, TEX.wall);
  const roofM = cmat(v === 0 ? 0xa84a3a : 0x5a7a9a, TEX.roof);
  const woodM = cmat(0x6e4a2c, TEX.wood);
  const walls = new THREE.Mesh(new THREE.BoxGeometry(6, 3, 5), wallM);
  walls.position.y = 1.5;
  const roofL = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.24, 5.8), roofM);
  roofL.position.set(-1.65, 3.8, 0);
  roofL.rotation.z = 0.427;
  const roofR = roofL.clone();
  roofR.position.x = 1.65;
  roofR.rotation.z = -0.427;
  const door = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.6, 0.12), woodM);
  door.position.set(0, 0.8, 2.53);
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.05, 6, 6), woodM);
  knob.position.set(0.3, 0.8, 2.62);
  const winM = cmat(0x9fd4ea);
  const w1 = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.8, 0.1), winM);
  w1.position.set(-1.8, 1.7, 2.53);
  const w2 = w1.clone(); w2.position.x = 1.8;
  const f1 = new THREE.Mesh(new THREE.BoxGeometry(1.0, 1.0, 0.06), woodM); f1.position.set(-1.8, 1.7, 2.56);
  const f2 = f1.clone(); f2.position.x = 1.8;
  const cross1 = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.05, 0.07), woodM); cross1.position.set(-1.8, 1.7, 2.57);
  const cross2 = cross1.clone(); cross2.position.x = 1.8;
  const sill1 = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.08, 0.14), woodM); sill1.position.set(-1.8, 1.26, 2.56);
  const sill2 = sill1.clone(); sill2.position.x = 1.8;
  const rockM = cmat(0x8b8d90, TEX.rock);
  const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.7, 1.7, 0.7), rockM);
  chimney.position.set(1.7, 4.4, -1.2);
  const chimneyCap = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.15, 0.9), rockM);
  chimneyCap.position.set(1.7, 5.3, -1.2);
  const foundation = new THREE.Mesh(new THREE.BoxGeometry(6.3, 0.5, 5.3), rockM);
  foundation.position.y = 0.22;
  // v3.21: cumeeira maior — as duas aguas deixavam uma fresta de 0.5 aberta no pico
  const ridge = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.3, 5.9), roofM);
  ridge.position.y = 4.72;
  const gableShape = new THREE.Shape();
  gableShape.moveTo(-3, 0);
  gableShape.lineTo(3, 0);
  gableShape.lineTo(0, 1.6);
  gableShape.closePath();
  const gableGeo = new THREE.ShapeGeometry(gableShape);
  const gableF = new THREE.Mesh(gableGeo, wallM);
  gableF.position.set(0, 3, 2.52);
  const gableB = new THREE.Mesh(gableGeo, wallM);
  gableB.position.set(0, 3, -2.52);
  gableB.rotation.y = Math.PI;
  const beam = new THREE.Mesh(new THREE.BoxGeometry(6, 0.18, 0.3), woodM);
  beam.position.set(0, 3.05, 0);
  g.add(walls, foundation, roofL, roofR, ridge, gableF, gableB, beam, door, knob, w1, w2, f1, f2, cross1, cross2, sill1, sill2, chimney, chimneyCap);
  g.scale.setScalar(1.5);
  return g;
}

function makeInnCube() {
  const g = new THREE.Group();
  const wallM = cmat(0xdcc8a8, TEX.wall);
  const woodM = cmat(0x6e4a2c, TEX.wood);
  const roofM = cmat(0x8a5a34, TEX.roof);
  const glassM = cmat(0x9fd4ea);
  const f1 = new THREE.Mesh(new THREE.BoxGeometry(8, 2.7, 6), wallM); f1.position.y = 1.35;
  const f2 = new THREE.Mesh(new THREE.BoxGeometry(7.5, 2.4, 5.5), wallM); f2.position.y = 3.9;
  const beamL = new THREE.Mesh(new THREE.BoxGeometry(8.1, 0.22, 6.1), woodM); beamL.position.y = 2.7;
  const roofL = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.24, 6.3), roofM);
  roofL.position.set(-1.95, 6.0, 0); roofL.rotation.z = 0.49;
  const roofR = roofL.clone(); roofR.position.x = 1.95; roofR.rotation.z = -0.49;
  // v3.21: cumeeira maior — faltava o MEIO do telhado (fresta de 0.7 no pico)
  const ridge = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.34, 6.4), roofM); ridge.position.y = 7.1;
  const door = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.9, 0.14), woodM); door.position.set(-1.6, 0.95, 3.04);
  const win = (x, y, z) => {
    const grp = new THREE.Group();
    grp.add(new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.8, 0.1), glassM));
    const fr = new THREE.Mesh(new THREE.BoxGeometry(1.01, 0.96, 0.06), woodM); fr.position.z = -0.03;
    grp.add(fr);
    grp.position.set(x, y, z);
    return grp;
  };
  [[-0.4, 1.6], [1.4, 1.6], [2.9, 1.6], [-0.4, 4.0], [1.2, 4.0], [-2.4, 4.0]].forEach(([x, y]) => g.add(win(x, y, 3.06)));
  g.add(win(0, 1.6, -3.06), win(0, 4.0, -3.06));
  const signPole = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.7), woodM); signPole.position.set(3.0, 3.4, 3.3);
  const sign = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.65, 0.07), cmat(0xd8a83a)); sign.position.set(3.0, 3.0, 3.6);
  const rockM = cmat(0x8b8d90, TEX.rock);
  const chim = new THREE.Mesh(new THREE.BoxGeometry(0.75, 1.8, 0.75), rockM); chim.position.set(2.4, 6.3, -1.6);
  const chimCap = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.16, 0.95), rockM); chimCap.position.set(2.4, 7.25, -1.6);
  const found = new THREE.Mesh(new THREE.BoxGeometry(8.3, 0.5, 6.3), rockM); found.position.y = 0.22;
  const inGShape = new THREE.Shape();
  inGShape.moveTo(-3.75, 0); inGShape.lineTo(3.75, 0); inGShape.lineTo(0, 1.95); inGShape.closePath(); // v3.21: oitao encosta no telhado
  const inGGeo = new THREE.ShapeGeometry(inGShape);
  const inG1 = new THREE.Mesh(inGGeo, wallM); inG1.position.set(0, 5.05, 2.7);
  const inG2 = new THREE.Mesh(inGGeo, wallM); inG2.position.set(0, 5.05, -2.7); inG2.rotation.y = Math.PI;
  g.add(f1, f2, beamL, roofL, roofR, ridge, door, signPole, sign, chim, chimCap, found, inG1, inG2);
  return g;
}

function makeBarracksCube() {
  const g = new THREE.Group();
  const wallM = cmat(0xc8b898, TEX.wall);
  const woodM = cmat(0x6e4a2c, TEX.wood);
  const body = new THREE.Mesh(new THREE.BoxGeometry(9, 3.2, 5), wallM); body.position.y = 1.6;
  const found = new THREE.Mesh(new THREE.BoxGeometry(9.3, 0.5, 5.3), cmat(0x8b8d90, TEX.rock)); found.position.y = 0.22;
  const roofM2 = cmat(0x5a5a66, TEX.roof);
  const roofL = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.24, 5.8), roofM2);
  roofL.position.set(-2.3, 4.2, 0); roofL.rotation.z = 0.47;
  const roofR = roofL.clone(); roofR.position.x = 2.3; roofR.rotation.z = -0.47;
  // v3.21: cumeeira maior + mais alta (fresta no pico)
  const ridge = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.32, 5.9), roofM2); ridge.position.y = 5.18;
  const door = new THREE.Mesh(new THREE.BoxGeometry(1.4, 2.0, 0.14), woodM); door.position.set(-2.6, 1.0, 2.52);
  const doorTop = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.2, 0.2), woodM); doorTop.position.set(-2.6, 2.1, 2.52);
  [-0.4, 1.2, 2.8].forEach((x) => {
    const w = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.7, 0.1), cmat(0x9fd4ea)); w.position.set(x, 1.9, 2.52);
    const fr = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.86, 0.06), woodM); fr.position.set(x, 1.9, 2.5);
    g.add(w, fr);
  });
  const bannerM = mat(0xb5432f); addWind(bannerM, 0.035); // v3.21: 0.12 fazia a bandeira "voar" (placa vermelha entrando/saindo)
  const banner = new THREE.Mesh(new THREE.BoxGeometry(0.8, 1.6, 0.06), bannerM); banner.position.set(1.6, 3.0, 2.55);
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.4, 6), woodM); pole.position.set(1.6, 4.4, 2.55);
  const gShape = new THREE.Shape();
  gShape.moveTo(-4.5, 0); gShape.lineTo(4.5, 0); gShape.lineTo(0, 1.9); gShape.closePath(); // v3.21: oitao encosta no telhado
  const gGeo = new THREE.ShapeGeometry(gShape);
  const gab1 = new THREE.Mesh(gGeo, wallM); gab1.position.set(0, 3.2, 2.51);
  const gab2 = new THREE.Mesh(gGeo, wallM); gab2.position.set(0, 3.2, -2.51); gab2.rotation.y = Math.PI;
  g.add(body, found, roofL, roofR, ridge, door, doorTop, banner, pole, gab1, gab2);
  return g;
}

function makeBellTowerCube() {
  const g = new THREE.Group();
  const stoneM = cmat(0xa8a094, TEX.rock);
  const stoneD = cmat(0x8a8276, TEX.rock);
  const body = new THREE.Mesh(new THREE.BoxGeometry(3, 6.5, 3), stoneM); body.position.y = 3.25;
  const base = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.5, 3.4), stoneD); base.position.y = 0.25;
  const door = new THREE.Mesh(new THREE.BoxGeometry(1.0, 1.8, 0.14), cmat(0x6e4a2c, TEX.wood)); door.position.set(0, 0.9, 1.52);
  const win = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.9, 0.12), cmat(0x2a2622)); win.position.set(0, 4.6, 1.52);
  const deck = new THREE.Mesh(new THREE.BoxGeometry(3.3, 0.25, 3.3), stoneD); deck.position.y = 6.62;
  const pG = new THREE.BoxGeometry(0.28, 1.6, 0.28);
  [[-1.1, -1.1], [1.1, -1.1], [-1.1, 1.1], [1.1, 1.1]].forEach(([x, z]) => {
    const p = new THREE.Mesh(pG, stoneD); p.position.set(x, 7.3, z); g.add(p);
  });
  const bell = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.55, 0.7, 10), cmat(0xd8a83a)); bell.position.y = 7.6;
  const spire = new THREE.Mesh(new THREE.ConeGeometry(1.9, 2.2, 4), cmat(0x5a7a9a, TEX.roof));
  spire.position.y = 9.2; spire.rotation.y = Math.PI / 4;
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 6), cmat(0xd8a83a)); ball.position.y = 10.4;
  g.add(body, base, door, win, deck, bell, spire, ball);
  return g;
}

function makeHunterCampCube() {
  const g = new THREE.Group();
  const roof = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.12, 2.4), cmat(0x8a6a45, TEX.wood));
  roof.position.set(0, 1.35, -0.5); roof.rotation.x = -0.5;
  const postG = new THREE.BoxGeometry(0.14, 1.7, 0.14);
  const pM = cmat(0x6e4a2c, TEX.wood);
  [[-1.2, 0.45], [1.2, 0.45], [-1.2, -1.4], [1.2, -1.4]].forEach(([x, z]) => {
    const p = new THREE.Mesh(postG, pM); p.position.set(x, 0.85, z); g.add(p);
  });
  const logG = new THREE.CylinderGeometry(0.12, 0.12, 2.2, 7);
  logG.rotateZ(Math.PI / 2);
  const l1 = new THREE.Mesh(logG, pM); l1.position.set(0, 0.12, -1.8);
  const l2 = new THREE.Mesh(logG, pM); l2.position.set(0.1, 0.35, -1.8); l2.rotation.z = 0.05;
  const l3 = new THREE.Mesh(logG, pM); l3.position.set(-0.05, 0.57, -1.8); l3.rotation.z = -0.04;
  const stoneM = cmat(0x777268, TEX.rock);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * 6.28;
    const st = new THREE.Mesh(new THREE.DodecahedronGeometry(0.16, 0), stoneM);
    st.position.set(Math.cos(a) * 0.5, 0.08, 1.1 + Math.sin(a) * 0.5);
    g.add(st);
  }
  g.add(roof, l1, l2, l3);
  return g;
}

function buildHunterCamps() {
  // v3.19: abrigos de cacador em cubos (preenchem o mapa sem GLB pesado);
  // registrados como 'abrigo' = moveis no modo construcao.
  const spots = [[180, 340, 0.7], [-280, 10, 2.4], [60, -180, 5.1]];
  spots.forEach(([x, z, rot]) => placeCube(makeHunterCampCube, 'abrigo', x, z, rot, { r: 1.6, h: 1.8 }));
}

function makeHouse(x, z, rotY, variant = 0) {
  // v3.19: casa PROCEDURAL em cubos (pedido do dono: esquecer os GLB pesados).
  // Mesma assinatura; nomes 'house1'/'house2' mantidos pros saves do dono.
  placeCube(makeHouseCube, variant === 0 ? 'house1' : 'house2', x, z, rotY,
    { collide: true, camBlocker: true, hw: 4.7, hd: 3.95, variant, h: 7.5 });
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
    new THREE.CylinderGeometry(17.2, 18.2, 1.4, 40),
    mat(0x6b7d9e)
  );
  platform.position.y = -0.62; // topo em +0.08: acima do terreno, sem z-fighting
  platform.receiveShadow = true;
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(13.4, 0.22, 8, 48),
    new THREE.MeshBasicMaterial({ color: 0x7fe3ff })
  );
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.06;
  const crystalM = new THREE.MeshStandardMaterial({
    color: 0x7fe3ff, emissive: 0x35a8d8, emissiveIntensity: 1.7, roughness: 0.15, metalness: 0.1,
  });
  const crystalM2 = new THREE.MeshStandardMaterial({
    color: 0xb08aff, emissive: 0x6a4ad8, emissiveIntensity: 1.5, roughness: 0.15, metalness: 0.1,
  });
  for (let i = 0; i < 14; i++) {
    const inner = i < 8;
    const a = (i / (inner ? 8 : 6)) * Math.PI * 2 + (inner ? 0 : 0.5);
    const r = inner ? 14.2 : 16.4;
    const cr = inner ? rand(0.5, 0.9) : rand(0.9, 1.5);
    const sy = rand(1.2, 2.0);
    const c = new THREE.Mesh(new THREE.OctahedronGeometry(cr, 0), inner ? crystalM : crystalM2);
    // FIX "cristais enterrados": a base fica sempre ACIMA da ponta inferior
    const baseY = cr * sy + rand(0.5, 1.6);
    c.position.set(Math.cos(a) * r, baseY, Math.sin(a) * r);
    c.rotation.y = rand(0, 3);
    c.scale.y = sy;
    c.castShadow = true;
    c.userData.baseY = baseY;
    arenaCrystals.push(c);
    g.add(c);
  }
  // luz das cristais (2 point lights de alcance curto, custo baixo no mobile)
  const cl1 = new THREE.PointLight(0x7fe3ff, 14, 30, 1.6);
  cl1.position.set(10, 4, 6);
  const cl2 = new THREE.PointLight(0xb08aff, 12, 30, 1.6);
  cl2.position.set(-10, 4, -6);
  g.add(cl1, cl2);
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(60, 24, 16),
    new THREE.MeshBasicMaterial({ color: 0x121a30, side: THREE.BackSide, fog: false })
  );
  const starCount = 800;
  const starPos = new Float32Array(starCount * 3);
  for (let i = 0; i < starCount; i++) {
    const v = new THREE.Vector3(rand(-1, 1), rand(0.08, 1), rand(-1, 1)).normalize().multiplyScalar(rand(46, 56));
    starPos[i * 3] = v.x; starPos[i * 3 + 1] = v.y; starPos[i * 3 + 2] = v.z;
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({
    color: 0xcfe4ff, size: 0.35, map: particleSprite, transparent: true, opacity: 0.9,
    depthWrite: false, fog: false,
  }));
  // lua + halo (fundo espacial)
  const moon = new THREE.Mesh(new THREE.SphereGeometry(3.6, 18, 14), new THREE.MeshBasicMaterial({ color: 0xdfe8f2, fog: false }));
  moon.position.set(20, 30, -38);
  const halo = new THREE.Mesh(new THREE.CircleGeometry(6.2, 24), new THREE.MeshBasicMaterial({
    color: 0x9fc0e8, transparent: true, opacity: 0.18, blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
  }));
  halo.position.set(20, 30, -37.8);
  halo.lookAt(0, 6, 13.5);
  g.add(platform, ring, sky, stars, moon, halo);
  g.position.copy(ARENA);
  scene.add(g);
}
let arenaCrystals = [];

let skyDome = null;
function buildSky() {
  const geo = new THREE.SphereGeometry(180, 20, 14);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const top = new THREE.Color(0x4f9fe0);
  const bottom = new THREE.Color(0xd8ecf5);
  const tmp = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i) / 180;
    tmp.copy(bottom).lerp(top, clamp((y + 0.1) / 1.05, 0, 1));
    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const dome = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
    vertexColors: true, side: THREE.BackSide, fog: false,
  }));
  skyDome = dome;
  scene.add(dome);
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

// ---------- Ambientação ----------
let fireflies = null, fireflyBase = null;
function buildFireflies() {
  const count = 150;
  const positions = new Float32Array(count * 3);
  fireflyBase = new Float32Array(count * 3);
  let i = 0, guard = 0;
  while (i < count && guard < 8000) {
    guard++;
    const x = rand(-480, 480), z = rand(-480, 480);
    if (pathFactor(x, z) > 0.3) continue;
    if (Math.hypot(x - ARENA.x, z - ARENA.z) < 46) continue; // sem vaga-lume no espaco
    if (Math.hypot(x - SPAWN.x, z - SPAWN.z) < 8) continue;
    if (Math.hypot(x - POND.x, z - POND.z) < POND.r) continue;
    fireflyBase[i * 3] = x; fireflyBase[i * 3 + 1] = rand(0.5, 2.6); fireflyBase[i * 3 + 2] = z;
    positions[i * 3] = x; positions[i * 3 + 1] = fireflyBase[i * 3 + 1]; positions[i * 3 + 2] = z;
    i++;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  fireflies = new THREE.Points(geo, new THREE.PointsMaterial({
    color: 0xd7ff8a, size: 0.22, map: particleSprite, transparent: true, opacity: 0.8,
    depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  scene.add(fireflies);
}

let wellWater = null;
function buildWell() {
  const g = new THREE.Group();
  const stoneM = mat(0x9a958a);
  const woodM = mat(0x6e4a2c);
  const wall = new THREE.Mesh(
    new THREE.CylinderGeometry(1.0, 1.1, 0.9, 12, 1, true),
    new THREE.MeshLambertMaterial({ color: 0x9a958a, side: THREE.DoubleSide })
  );
  wall.position.y = 0.45;
  const innerWall = new THREE.Mesh(
    new THREE.CylinderGeometry(0.86, 0.9, 0.85, 12, 1, true),
    new THREE.MeshLambertMaterial({ color: 0x5c564c, side: THREE.BackSide })
  );
  innerWall.position.y = 0.43;
  const waterDisc = new THREE.Mesh(new THREE.CircleGeometry(0.84, 16), new THREE.MeshLambertMaterial({ color: 0x2a5a78 }));
  waterDisc.rotation.x = -Math.PI / 2;
  waterDisc.position.y = 0.5;
  wellWater = waterDisc;
  const rim = new THREE.Mesh(new THREE.TorusGeometry(1.0, 0.12, 8, 16), stoneM);
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 0.92;
  const p1 = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.7, 0.14), woodM);
  p1.position.set(-0.9, 1.6, 0);
  const p2 = p1.clone(); p2.position.x = 0.9;
  const roof = new THREE.Mesh(new THREE.ConeGeometry(1.5, 0.8, 4), mat(0xa84a3a));
  roof.position.y = 2.85;
  roof.rotation.y = Math.PI / 4;
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.8, 6), woodM);
  bar.rotation.z = Math.PI / 2;
  bar.position.y = 2.15;
  const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.8, 4), mat(0xc9b088));
  rope.position.set(0, 1.75, 0);
  const bucket = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.13, 0.22, 8), woodM);
  bucket.position.set(0, 1.3, 0);
  g.add(wall, innerWall, waterDisc, rim, p1, p2, roof, bar, rope, bucket);
  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  const wellHolder = new THREE.Group();
  wellHolder.add(mergeGroup(g)); // v3.21: merge por material (menos draw calls)
  wellHolder.position.set(0, 0, 80);
  scene.add(wellHolder);
  colliders.push({ x: 0, z: 80, r: 1.35 });
  interactables.push({
    kind: 'sign', x: 0, z: 80, label: 'Olhar o poço', r: 2.2,
    lines: ['A água do poço reflete o céu...', 'Por um instante, você jura ter visto algo brilhar lá no fundo.'],
  });
  // v3.21: poco (fonte) movivel no modo construcao
  const wItem = { id: BUILD_ITEMS.length, name: 'well', url: null, x: 0, z: 80, rotY: 0, targetH: 0, holder: wellHolder, moved: false, collider: colliders[colliders.length - 1] };
  wItem.interact = interactables[interactables.length - 1];
  BUILD_ITEMS.push(wItem);
}

function buildSignposts() {
  const postM = mat(0x6e4a2c);
  const boardM = mat(0x8a6238);
  const mk = (x, z, rot, lines) => {
    const g = new THREE.Group();
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.4, 0.12), postM);
    post.position.y = 0.7;
    const board = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.5, 0.08), boardM);
    board.position.y = 1.3;
    g.add(post, board);
    g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    g.position.set(x, 0, z);
    g.rotation.y = rot;
    scene.add(g);
    colliders.push({ x, z, r: 0.3 });
    interactables.push({ kind: 'sign', x, z, label: 'Ler placa', r: 1.9, lines });
  };
  mk(2, 108, 0.3, ['↑ Vila de Aetheria — a praça fica ao norte', '↓ Pradaria do Rei Slime — perigo!', 'Cuidado com monstros no caminho!']);
  mk(14, 74, -0.4, ['→ Planícies do Leste', 'Território de lobos. Não entre sem espada!']);
  mk(-14, 74, 0.5, ['← Floresta Ocidental e Pântano', 'Morcegos sombrios... e algo pior no pântano.']);
  mk(-30, 116, 0.2, ['← Fazenda do Oeste e Lago Nebuloso', 'O cavalo dorme aqui perto. Ele leva você longe!']);
  mk(112, 70, -0.9, ['→ Acampamento Goblin e Montanhas Rochosas', 'Território perigoso. Lobos e goblins à espreita.']);
  mk(-104, 86, 1.5, ['← Fazenda, Cemitério e Pântano Sombrio', 'Dizem que um Lich ronda as névoas do pântano...']);
  mk(-16, 34, 2.6, ['↑ Ruínas Antigas ao norte', '↓ Pradaria do Rei Slime ao sul', 'Um Guardião de Pedra dorme entre as colunas...']);
  mk(146, -72, -0.5, ['→ Nordeste', 'Montanhas Rochosas. Um Cíclope das Pedras vive lá.']);
  mk(-262, 146, 2.2, ['→ Cemitério abandonado', 'Além: o Pântano Sombrio. Espectros e algo pior na névoa.']);
  mk(128, 96, 0.4, ['→ Acampamento Goblin', '↓ Pradaria do Rei Slime ao sul']);
}

function buildLanterns() {
  // v3.21: cada poste e um item INDEPENDENTE e movivel no modo construcao
  const spots = [[4, 118], [-4, 98], [4, 60], [-8, 88], [18, 96], [-16, 66]];
  const postM = mat(0x3a3430);
  const glassM = new THREE.MeshBasicMaterial({ color: 0xffd98a });
  const capM = mat(0x23201d);
  spots.forEach(([x, z]) => {
    const g = new THREE.Group();
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.1, 2.3, 6), postM);
    post.position.set(0, 1.15, 0);
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.42, 0.36), glassM);
    box.position.set(0, 2.5, 0);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.24, 4), capM);
    cap.position.set(0, 2.82, 0);
    cap.rotation.y = Math.PI / 4;
    g.add(post, box, cap);
    g.traverse((o) => { if (o.isMesh && o.material === postM) o.castShadow = true; });
    const holder = new THREE.Group();
    holder.add(g);
    holder.position.set(x, terrainY(x, z), z);
    scene.add(holder);
    colliders.push({ x, z, r: 0.25 });
    BUILD_ITEMS.push({ id: BUILD_ITEMS.length, name: 'lamp', url: null, x, z, rotY: 0, targetH: 0, holder, moved: false, collider: colliders[colliders.length - 1] });
  });
}

function buildProps() {
  // v3.19: barris/caixotes em CUBOS procedurais — aneis/arestas fazem parte do
  // mesmo grupo mergeado (movem juntos no modo construcao, fim do barril separado).
  const spots = MAP_PLAN.cargasVila;
  spots.forEach(([x, z], i) => {
    if (i < 2) placeCube(makeBarrelCube, 'barrel', x, z, hash(x, z) * 6.28, { r: 0.6 });
    else placeCube(makeCrateCube, 'crate', x, z, hash(x, z) * 6.28, { r: 0.6 });
  });
}

// ---------- POIs do mapa ----------
const poiFlames = [];

function buildPOIs() {
  buildFarm();
  buildGraveyard();
  buildGoblinCamp();
  // Mina e Torre de Vigia REMOVIDAS pelo dono: construcoes de pedra sem utilidade
  // atrapalhando a estrada do Ciclope (a mina ficava em MINE 330,-280 c/ sawmill do lado).
}

function buildFarm() {
  const g = new THREE.Group();
  const woodD = mat(0x6e4a2c);
  const redM = mat(0xb5432f);
  const redD = mat(0x93331f);
  const whiteM = mat(0xe8e2d4);

  // Celeiro + silo PROCEDURAIS antigos REMOVIDOS (as construcoes novas do dono,
  // moinho e estabulo GLB, substituem tudo — nada velho por cima do novo)
  const field = new THREE.Mesh(new THREE.BoxGeometry(12, 0.12, 9), mat(0x6e5233));
  field.position.set(FARM.x + 2, 0.06, FARM.z + 5);
  field.receiveShadow = true;
  g.add(field);
  const crops = new THREE.InstancedMesh(new THREE.SphereGeometry(0.22, 6, 5), mat(0x4f9a3c), 54);
  const pumpkins = new THREE.InstancedMesh(new THREE.SphereGeometry(0.36, 8, 6), mat(0xe07830), 5);
  const dummy = new THREE.Object3D();
  let ci = 0;
  for (let row = 0; row < 6; row++) {
    for (let col = 0; col < 9; col++) {
      const px = FARM.x + 2 - 5.4 + col * 1.35;
      const pz = FARM.z + 5 - 3.6 + row * 1.45;
      dummy.position.set(px, 0.28, pz);
      dummy.scale.set(1, rand(0.8, 1.5), 1);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      crops.setMatrixAt(ci++, dummy.matrix);
      if (row === 5 && col % 2 === 0 && col / 2 < 5) {
        dummy.position.set(px, 0.34, pz + 0.5);
        dummy.scale.set(1, 0.8, 1);
        dummy.updateMatrix();
        pumpkins.setMatrixAt(col / 2, dummy.matrix);
      }
    }
  }
  crops.castShadow = true;
  pumpkins.castShadow = true;
  g.add(crops, pumpkins);

  const fenceRail = new THREE.BoxGeometry(1.6, 0.08, 0.08);
  const railM = mat(0x9a7a4a);
  const fx = FARM.x + 2, fz = FARM.z + 5;
  for (let i = 0; i <= 8; i++) {
    const px = fx - 6.4 + i * 1.6;
    if (i !== 4) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.0, 0.14), woodD);
      p.position.set(px, 0.5, fz - 5);
      p.castShadow = true;
      g.add(p);
      colliders.push({ x: px, z: fz - 5, r: 0.5 });
    }
    if (i < 8) {
      const r = new THREE.Mesh(fenceRail, railM);
      r.position.set(px + 0.8, 0.78, fz - 5);
      g.add(r);
    }
  }

  const hayM = mat(0xd8b35a);
  [[-9, 3, 1.4], [-10.2, 5, 0.5], [9, 6, -0.8]].forEach(([ox, oz, rot]) => {
    const hay = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.75, 1.2, 10), hayM);
    hay.rotation.z = Math.PI / 2;
    hay.rotation.y = rot;
    hay.position.set(FARM.x + ox, 0.75, FARM.z + oz);
    hay.castShadow = true;
    g.add(hay);
    colliders.push({ x: FARM.x + ox, z: FARM.z + oz, r: 1.0 });
  });

  const trough = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.5, 0.8), woodD);
  trough.position.set(FARM.x + 8, 0.35, FARM.z + 9);
  g.add(trough);
  colliders.push({ x: FARM.x + 8, z: FARM.z + 9, r: 1.2 });

  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  scene.add(g);
}

function buildGraveyard() {
  // CEMITERIO ANTIGO REMOVIDO (pedido do dono: lapides/cripta estranhas sem utilidade).
  // A area virou um clareira tranquila; o bau que existia aqui continua no lugar.
  return;
  const g = new THREE.Group();
  const stoneM = mat(0x8f8d88);
  const stoneD = mat(0x6f6d68);

  const crypt = new THREE.Group();
  const base = new THREE.Mesh(new THREE.BoxGeometry(5, 2.6, 4), stoneM);
  base.position.y = 1.3;
  crypt.add(base);
  [-1.6, 1.6].forEach((ox) => {
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.4, 2.2, 8), stoneD);
    col.position.set(ox, 3.0, 1.6);
    crypt.add(col);
  });
  const roof = new THREE.Mesh(new THREE.ConeGeometry(3.4, 1.6, 4), stoneD);
  roof.position.y = 4.2;
  roof.rotation.y = Math.PI / 4;
  crypt.add(roof);
  const door = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.8, 0.2), mat(0x2a2622));
  door.position.set(0, 0.9, 2.05);
  crypt.add(door);
  crypt.position.set(GRAVEYARD.x, 0, GRAVEYARD.z - 6);
  crypt.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  g.add(crypt);
  colliders.push({ x: crypt.position.x, z: crypt.position.z, r: 3.2 });
  camBlockers.push(crypt);

  const stones = new THREE.InstancedMesh(new THREE.BoxGeometry(0.8, 1.1, 0.22), stoneM, 14);
  const crosses = new THREE.InstancedMesh(new THREE.BoxGeometry(0.16, 1.5, 0.16), stoneD, 4);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < 14; i++) {
    const a = hash(i * 3.7, i * 1.3) * 6.28;
    const rr = 4 + hash(i, 7) * 8;
    const px = GRAVEYARD.x + Math.cos(a) * rr;
    const pz = GRAVEYARD.z + 3 + Math.sin(a) * rr * 0.7;
    dummy.position.set(px, 0.5, pz);
    dummy.rotation.set((hash(px, pz) - 0.5) * 0.16, a, (hash(pz, px) - 0.5) * 0.16);
    dummy.scale.setScalar(rand(0.8, 1.25));
    dummy.updateMatrix();
    stones.setMatrixAt(i, dummy.matrix);
  }
  for (let i = 0; i < 4; i++) {
    const px = GRAVEYARD.x - 6 + i * 4;
    const pz = GRAVEYARD.z + 8;
    dummy.position.set(px, 0.75, pz);
    dummy.rotation.set((hash(px, pz) - 0.5) * 0.2, 0, (hash(pz, px) - 0.5) * 0.2);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    crosses.setMatrixAt(i, dummy.matrix);
    colliders.push({ x: px, z: pz, r: 0.4 });
  }
  stones.castShadow = crosses.castShadow = true;
  g.add(stones, crosses);

  for (let i = 0; i < 5; i++) {
    const t = new THREE.Group();
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.3, 3.2, 6), mat(0x4a3a30));
    trunk.position.y = 1.6;
    trunk.rotation.z = (hash(i, 2) - 0.5) * 0.3;
    t.add(trunk);
    for (let b = 0; b < 3; b++) {
      const br = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.09, 1.4, 5), mat(0x4a3a30));
      br.position.set((b - 1) * 0.5, 2.4 + b * 0.4, 0);
      br.rotation.z = (b % 2 ? 1 : -1) * (0.9 + hash(i, b) * 0.4);
      t.add(br);
    }
    const a = hash(i * 5, i) * 6.28;
    t.position.set(GRAVEYARD.x + Math.cos(a) * 12, 0, GRAVEYARD.z + 3 + Math.sin(a) * 9);
    t.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    g.add(t);
    colliders.push({ x: t.position.x, z: t.position.z, r: 0.5 });
  }

  scene.add(g);
}

function buildGoblinCamp() {
  const g = new THREE.Group();
  const clothM = mat(0x9a7a4a);
  const clothD = mat(0x7a5c38);

  [[-6, 2, 0.4], [5, 4, -0.7], [1, -7, 2.2]].forEach(([ox, oz, rot]) => {
    const tent = new THREE.Group();
    const cloth = new THREE.Mesh(new THREE.ConeGeometry(2.0, 2.6, 5), clothM);
    cloth.position.y = 1.3;
    tent.add(cloth);
    const flap = new THREE.Mesh(new THREE.BoxGeometry(0.7, 1.4, 0.1), clothD);
    flap.position.set(0, 0.7, 1.85);
    flap.rotation.x = 0.3;
    tent.add(flap);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 3.0, 6), mat(0x5a4328));
    pole.position.y = 1.5;
    tent.add(pole);
    tent.position.set(CAMP.x + ox, 0, CAMP.z + oz);
    tent.rotation.y = rot;
    tent.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    g.add(tent);
    colliders.push({ x: CAMP.x + ox, z: CAMP.z + oz, r: 1.8 });
  });

  const fire = new THREE.Group();
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    const st = new THREE.Mesh(new THREE.DodecahedronGeometry(0.24, 0), mat(0x6f6d68));
    st.position.set(Math.cos(a) * 0.75, 0.12, Math.sin(a) * 0.75);
    fire.add(st);
  }
  const log1 = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 1.1, 6), mat(0x5a4328));
  log1.rotation.z = Math.PI / 2;
  log1.rotation.y = 0.5;
  log1.position.y = 0.12;
  const log2 = log1.clone();
  log2.rotation.y = -0.7;
  fire.add(log1, log2);
  const flame = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.85, 7), new THREE.MeshBasicMaterial({ color: 0xff9a3a, transparent: true, opacity: 0.9 }));
  flame.position.y = 0.55;
  flame.userData.ph = rand(0, 6.28);
  poiFlames.push(flame);
  fire.add(flame);
  const fLight = new THREE.PointLight(0xff9a4a, 14, 9);
  fLight.position.y = 1.2;
  fire.add(fLight);
  fire.position.set(CAMP.x, 0, CAMP.z);
  g.add(fire);
  colliders.push({ x: CAMP.x, z: CAMP.z, r: 1.0 });

  const totem = new THREE.Group();
  let ty = 0;
  [[0x8a6238, 1.1], [0x6e4a2c, 0.9], [0x8a6238, 0.7]].forEach(([c, s]) => {
    const seg = new THREE.Mesh(new THREE.BoxGeometry(s, 0.9, s), mat(c));
    seg.position.y = ty + 0.45;
    totem.add(seg);
    ty += 0.9;
  });
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.3, 8, 6), mat(0xd8cfb8));
  skull.position.y = ty + 0.25;
  skull.scale.set(1, 0.85, 0.9);
  totem.add(skull);
  [-1, 1].forEach((sx) => {
    const e = new THREE.Mesh(new THREE.SphereGeometry(0.07, 6, 6), new THREE.MeshBasicMaterial({ color: 0x30241c }));
    e.position.set(0.12 * sx, ty + 0.3, 0.24);
    totem.add(e);
  });
  totem.position.set(CAMP.x - 8, 0, CAMP.z - 3);
  totem.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  g.add(totem);
  colliders.push({ x: CAMP.x - 8, z: CAMP.z - 3, r: 0.8 });

  const rack = new THREE.Group();
  [-0.6, 0.6].forEach((ox) => {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.5, 0.12), mat(0x5a4328));
    post.position.set(ox, 0.75, 0);
    rack.add(post);
  });
  const bar = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.1, 0.1), mat(0x5a4328));
  bar.position.y = 1.45;
  rack.add(bar);
  [0, 1, 2].forEach((i) => {
    const w = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.7, 0.2), mat(0xb8b8c0));
    w.position.set(-0.4 + i * 0.4, 1.05, 0);
    w.rotation.z = (i - 1) * 0.15;
    rack.add(w);
  });
  rack.position.set(CAMP.x + 8, 0, CAMP.z + 2);
  rack.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  g.add(rack);
  colliders.push({ x: CAMP.x + 8, z: CAMP.z + 2, r: 0.8 });

  const sackM = mat(0xb59a68);
  [[6, -4, 0.5], [6.8, -3.4, -0.4], [6.2, -2.8, 0.9]].forEach(([ox, oz, rot]) => {
    const sack = new THREE.Mesh(new THREE.SphereGeometry(0.42, 8, 6), sackM);
    sack.scale.set(1, 1.1, 0.9);
    sack.position.set(CAMP.x + ox, 0.4, CAMP.z + oz);
    sack.rotation.y = rot;
    sack.castShadow = true;
    g.add(sack);
  });

  scene.add(g);
}

function buildMine() {
  const g = new THREE.Group();
  const rockM = mat(0x7d7a72);
  const woodM = mat(0x6e4a2c);
  const woodD = mat(0x54371e);

  const mound = new THREE.Group();
  for (let i = 0; i < 12; i++) {
    const a = hash(i * 2.1, i) * 6.28;
    const rr = 2.6 + hash(i, 3) * 2.2;
    const r = new THREE.Mesh(new THREE.DodecahedronGeometry(0.9 + hash(i, 9) * 1.1, 0), rockM);
    r.position.set(Math.cos(a) * rr, 0.4 + hash(i, 4) * 1.4, Math.sin(a) * rr * 0.8);
    r.rotation.set(hash(i, 1) * 3, hash(i, 2) * 3, 0);
    r.castShadow = true;
    mound.add(r);
  }
  const opening = new THREE.Mesh(new THREE.SphereGeometry(1.6, 12, 10), new THREE.MeshBasicMaterial({ color: 0x0c0a10 }));
  opening.position.set(0, 1.2, 0.4);
  opening.scale.set(1.3, 1.1, 0.5);
  mound.add(opening);
  const lintel = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.4, 0.5), woodD);
  lintel.position.set(0, 2.7, 1.0);
  mound.add(lintel);
  [-1.5, 1.5].forEach((ox) => {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(0.4, 2.8, 0.5), woodM);
    beam.position.set(ox, 1.3, 1.0);
    mound.add(beam);
  });
  mound.position.set(MINE.x, 0, MINE.z);
  mound.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  g.add(mound);
  colliders.push({ x: MINE.x, z: MINE.z, r: 3.4 });
  camBlockers.push(mound);

  const railM = mat(0x55565c);
  for (let i = 0; i < 8; i++) {
    const rz = MINE.z + 2 + i * 1.2;
    [-0.4, 0.4].forEach((ox) => {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.08, 1.2), railM);
      rail.position.set(MINE.x + ox, 0.1, rz);
      g.add(rail);
    });
    const tie = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.08, 0.25), woodD);
    tie.position.set(MINE.x, 0.05, rz);
    g.add(tie);
  }
  const cart = new THREE.Group();
  const cb = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.7, 1.5), woodM);
  cb.position.y = 0.55;
  cart.add(cb);
  [[-0.45, 0.5], [0.45, 0.5], [-0.45, -0.5], [0.45, -0.5]].forEach(([ox, oz]) => {
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.1, 10), woodD);
    wheel.rotation.z = Math.PI / 2;
    wheel.position.set(ox, 0.22, oz);
    cart.add(wheel);
  });
  const ore = new THREE.Mesh(new THREE.DodecahedronGeometry(0.3, 0), mat(0x8a8578));
  ore.position.y = 1.0;
  cart.add(ore);
  cart.position.set(MINE.x + 0.1, 0, MINE.z + 5.5);
  cart.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  g.add(cart);
  colliders.push({ x: cart.position.x, z: cart.position.z, r: 0.9 });

  const pick = new THREE.Group();
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 1.0, 6), woodM);
  shaft.rotation.z = 0.9;
  pick.add(shaft);
  const pickHead = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.09, 0.09), mat(0x8a8c92));
  pickHead.position.set(-0.4, 0.42, 0);
  pickHead.rotation.z = 0.35;
  pick.add(pickHead);
  pick.position.set(MINE.x - 3, 0.3, MINE.z + 2);
  pick.rotation.y = 0.8;
  g.add(pick);

  scene.add(g);
}

function buildWatchtower() {
  const g = new THREE.Group();
  const stoneM = mat(0x9a958c);
  const stoneD = mat(0x7a756c);
  const woodM = mat(0x6e4a2c);

  const tower = new THREE.Group();
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(2.0, 2.5, 8, 10), stoneM);
  shaft.position.y = 4;
  tower.add(shaft);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const mer = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.8, 0.45), stoneD);
    mer.position.set(Math.cos(a) * 1.95, 8.35, Math.sin(a) * 1.95);
    mer.rotation.y = -a + Math.PI / 2;
    tower.add(mer);
  }
  const deck = new THREE.Mesh(new THREE.CylinderGeometry(2.15, 2.15, 0.3, 10), stoneD);
  deck.position.y = 7.95;
  tower.add(deck);
  const door = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.9, 0.25), woodM);
  door.position.set(0, 0.95, 2.42);
  tower.add(door);
  [4.4, 6.2].forEach((oy) => {
    const win = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.8, 0.2), mat(0x2a2622));
    win.position.set(0, oy, 2.35);
    tower.add(win);
  });
  const flagPole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.2, 6), woodM);
  flagPole.position.y = 9.8;
  tower.add(flagPole);
  const flagM = mat(0x3a6fd8);
  addWind(flagM, 0.35);
  const flag = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.8, 0.06), flagM);
  flag.position.set(0.75, 10.4, 0);
  tower.add(flag);
  tower.position.set(TOWER.x, 0, TOWER.z);
  tower.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  g.add(tower);
  colliders.push({ x: TOWER.x, z: TOWER.z, r: 2.8 });
  camBlockers.push(tower);

  for (let i = 0; i < 5; i++) {
    const a = hash(i * 3, 7) * 6.28;
    const rr = 4.5 + hash(i, 5) * 2.5;
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.5 + hash(i, 2) * 0.5, 0), stoneD);
    rock.position.set(TOWER.x + Math.cos(a) * rr, 0.3, TOWER.z + Math.sin(a) * rr);
    rock.rotation.set(hash(i, 1) * 3, hash(i, 4) * 3, 0);
    rock.castShadow = true;
    g.add(rock);
  }
  scene.add(g);
}

// ---------- NPC dialogs ----------
let campfireFlame = null;
let campfireLight = null;
let boatU = null;

function buildVillageProps() {
  const postG = new THREE.BoxGeometry(0.16, 1.0, 0.16);
  const postM = mat(0x7a5a38);
  const railG = new THREE.BoxGeometry(1.6, 0.1, 0.08);
  const railM = mat(0x8a6a45);

  function fenceLine(x1, z1, x2, z2) {
    const dx = x2 - x1, dz = z2 - z1;
    const len = Math.hypot(dx, dz);
    const n = Math.max(2, Math.round(len / 1.6));
    for (let i = 0; i <= n; i++) {
      const px = x1 + (dx / n) * i, pz = z1 + (dz / n) * i;
      const post = new THREE.Mesh(postG, postM);
      post.position.set(px, 0.5, pz);
      post.castShadow = true;
      villageInteriorAdd(post);
      colliders.push({ x: px, z: pz, r: 0.3 });
      if (i < n) {
        const mx = x1 + (dx / n) * (i + 0.5), mz = z1 + (dz / n) * (i + 0.5);
        colliders.push({ x: mx, z: mz, r: 0.55 });
      }
    }
    for (let r = 0; r < 2; r++) {
      const rail = new THREE.Mesh(railG, railM);
      rail.position.set((x1 + x2) / 2, 0.38 + r * 0.34, (z1 + z2) / 2);
      rail.rotation.y = Math.atan2(dx, dz) + Math.PI / 2;
      rail.scale.x = len / 1.6;
      rail.castShadow = true;
      villageInteriorAdd(rail);
    }
  }
  fenceLine(16, 88, 16, 98);
  fenceLine(16, 98, 26, 98);
  fenceLine(-18, 92, -18, 102);
  fenceLine(-18, 92, -26, 92);

  function stall(x, z, rot, c1) {
    const g = new THREE.Group();
    const counter = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.9, 0.9), mat(0x8a6a45));
    counter.position.y = 0.45;
    const poleG = new THREE.CylinderGeometry(0.06, 0.06, 2.3, 6);
    const p1 = new THREE.Mesh(poleG, postM); p1.position.set(-1, 1.15, -0.3);
    const p2 = new THREE.Mesh(poleG, postM); p2.position.set(1, 1.15, -0.3);
    const awning = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.08, 1.4), mat(c1));
    awning.position.set(0, 2.2, 0.15);
    awning.rotation.x = 0.18;
    const item1 = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), mat(0xc94a3a));
    item1.position.set(-0.5, 1.0, 0.1);
    const item2 = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.2, 0.3), mat(0xd8a83a));
    item2.position.set(0.4, 1.0, 0.05);
    g.add(counter, p1, p2, awning, item1, item2);
    g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    g.position.set(x, 0, z);
    g.rotation.y = rot;
    villageInteriorAdd(g);
    colliders.push({ x, z, r: 1.4 });
  }
  stall(-15, 70, 0.4, 0xc94a3a);
  stall(11, 72, -1.2, 0x3a7dc9);

  const fireG = new THREE.Group();
  for (let i = 0; i < 6; i++) {
    const st = new THREE.Mesh(new THREE.DodecahedronGeometry(0.16, 0), mat(0x777268));
    const a = (i / 6) * Math.PI * 2;
    st.position.set(Math.cos(a) * 0.55, 0.08, Math.sin(a) * 0.55);
    fireG.add(st);
  }
  for (let i = 0; i < 3; i++) {
    const log = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.9, 6), mat(0x5a3a22));
    log.rotation.set(Math.PI / 2 - 0.3, (i / 3) * Math.PI * 2, 0);
    log.position.y = 0.18;
    fireG.add(log);
  }
  const flame = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.85, 8), new THREE.MeshBasicMaterial({ color: 0xff9a2a, transparent: true, opacity: 0.9 }));
  flame.position.y = 0.62;
  const flame2 = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.55, 8), new THREE.MeshBasicMaterial({ color: 0xffd76a, transparent: true, opacity: 0.9 }));
  flame2.position.y = 0.72;
  flame.add(flame2);
  campfireFlame = flame;
  campfireLight = new THREE.PointLight(0xff9a3a, 26, 14);
  campfireLight.position.set(0, 1.2, 0);
  fireG.add(flame, campfireLight);
  fireG.position.set(-9, 0, 91);
  fireG.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  villageInteriorAdd(fireG);
  colliders.push({ x: -9, z: 91, r: 0.8 });

  const scare = new THREE.Group();
  const spost = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 1.9, 6), mat(0x6e4a2c));
  spost.position.y = 0.95;
  const scross = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.09, 0.09), mat(0x6e4a2c));
  scross.position.y = 1.5;
  const shead = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), mat(0xd8b06a));
  shead.position.y = 1.95;
  const shat = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.35, 8), mat(0x8a6a30));
  shat.position.y = 2.2;
  const sshirt = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.6, 0.3), mat(0x9a4a3a));
  sshirt.position.set(0, 1.45, 0);
  scare.add(spost, scross, shead, shat, sshirt);
  scare.position.set(30, 0, 104);
  scare.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  villageInteriorAdd(scare);
  colliders.push({ x: 30, z: 104, r: 0.5 });

  const dockX = POND.x + POND.r - 1.2;
  const dock = new THREE.Group();
  const pierStart = POND.x + POND.r - 0.5;
  const pierEnd = POND.x + 6;
  const pierLen = pierStart - pierEnd;
  const plankN = Math.round(pierLen / 1.0);
  for (let i = 0; i < plankN; i++) {
    const plank = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.12, 2.0), mat(0x8a6a45, { map: TEX.wood }));
    plank.position.set(pierStart - i * 1.02, 0.34, POND.z);
    plank.rotation.y = rand(-0.02, 0.02);
    dock.add(plank);
  }
  const vigas = Math.floor(pierLen / 2.3);
  for (let i = 0; i <= vigas; i++) {
    const vx = pierStart - i * 2.3;
    [-0.85, 0.85].forEach((zoff) => {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 2.2, 6), postM);
      post.position.set(vx, -0.7, POND.z + zoff);
      post.rotation.z = rand(-0.04, 0.04);
      dock.add(post);
    });
  }
  for (let i = 0; i < vigas; i += 2) {
    const vx = pierStart - i * 2.3 - 1.15;
    [0.85, -0.85].forEach((zoff) => {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.09, 0.09), mat(0x7a5a38));
      rail.position.set(vx, 0.85, POND.z + zoff);
      dock.add(rail);
      const rp = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.6, 5), mat(0x7a5a38));
      rp.position.set(vx - 2.3, 0.6, POND.z + zoff);
      dock.add(rp);
    });
  }
  const lampPost = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 1.7, 6), mat(0x4a3a2c));
  lampPost.position.set(pierEnd + 0.4, 1.2, POND.z - 0.85);
  dock.add(lampPost);
  const lampGlass = new THREE.Mesh(new THREE.OctahedronGeometry(0.22, 0), new THREE.MeshBasicMaterial({ color: 0xffd88a }));
  lampGlass.position.set(pierEnd + 0.4, 2.1, POND.z - 0.85);
  dock.add(lampGlass);
  const lampLight = new THREE.PointLight(0xffc978, 1.2, 9);
  lampLight.position.copy(lampGlass.position);
  dock.add(lampLight);
  const pierSign = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.5, 0.06), mat(0x8a6a45));
  pierSign.position.set(dockX + 1.4, 1.35, POND.z + 0.95);
  pierSign.rotation.y = -0.4;
  const pierBar = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.07, 0.02), mat(0x3a2c1e));
  pierBar.position.set(dockX + 1.4, 1.42, POND.z + 0.98);
  pierBar.rotation.y = -0.4;
  dock.add(pierSign, pierBar);
  dock.position.set(0, 0, 0);
  dock.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  scene.add(dock);

  const boat = new THREE.Group();
  const hull = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.3, 1.6, 8), mat(0x6e4a2c));
  hull.rotation.set(Math.PI / 2, 0, Math.PI / 2);
  hull.scale.set(1, 1, 0.6);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.07, 6, 12), mat(0x5a3a22));
  rim.rotation.x = Math.PI / 2;
  rim.scale.set(1.6, 1, 1);
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.4, 6), mat(0x7a5a38));
  mast.position.y = 0.7;
  boat.add(hull, rim, mast);
  boat.position.set(POND.x + 2.5, 0.32, POND.z + 2.5);
  boat.rotation.y = 0.7;
  boat.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  scene.add(boat);
  boatU = boat;
}

function buildDecor() {
  const stemG = new THREE.CylinderGeometry(0.05, 0.07, 0.24, 6);
  const stemM = mat(0xe8e0d0);
  const capG = new THREE.SphereGeometry(0.16, 8, 6, 0, Math.PI * 2, 0, Math.PI / 2);
  const capMats = [mat(0xc94a3a), mat(0xd88a3a), mat(0xe8d8c8)];
  const stumpG = new THREE.CylinderGeometry(0.3, 0.38, 0.4, 8);
  const stumpM = mat(0x6e4a2c);
  const stumpTopG = new THREE.CylinderGeometry(0.26, 0.26, 0.04, 8);
  const stumpTopM = mat(0xb89a6a);
  let placed = 0, tries = 0;
  while (placed < 90 && tries < 3600) {
    tries++;
    const x = rand(-500, 500), z = rand(-500, 500);
    if (Math.hypot(x - VILLAGE.x, z - VILLAGE.z) < VILLAGE.r - 4) continue;
    if (Math.hypot(x - POND.x, z - POND.z) < POND.r + 1.5) continue;
    if (Math.hypot(x - ARENA.x, z - ARENA.z) < 46) continue;
    if (pathFactor(x, z) > 0.1) continue;
    const n = 2 + Math.floor(Math.random() * 3);
    for (let i = 0; i < n; i++) {
      const mx = x + rand(-0.6, 0.6), mz = z + rand(-0.6, 0.6);
      const stem = new THREE.Mesh(stemG, stemM);
      stem.position.set(mx, 0.12, mz);
      const cap = new THREE.Mesh(capG, capMats[Math.floor(Math.random() * capMats.length)]);
      cap.position.set(mx, 0.24, mz);
      cap.scale.setScalar(rand(0.7, 1.4));
      scene.add(stem, cap);
    }
    placed++;
  }
  for (let i = 0; i < 24; i++) {
    const x = rand(-460, 460), z = rand(-460, 460);
    if (Math.hypot(x - POND.x, z - POND.z) < POND.r + 2) continue;
    if (Math.hypot(x - ARENA.x, z - ARENA.z) < 46) continue;
    if (pathFactor(x, z) > 0.12) continue;
    const stump = new THREE.Mesh(stumpG, stumpM);
    stump.position.set(x, 0.2, z);
    stump.castShadow = true;
    const top = new THREE.Mesh(stumpTopG, stumpTopM);
    top.position.y = 0.22;
    stump.add(top);
    scene.add(stump);
    colliders.push({ x, z, r: 0.45 });
  }
}

let flags = { elderGift: false, bossDown: false, krakenDown: false };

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
  addNpc('Ancião Rowan', 2, 96, { shirt: 0x7a5c9e, pants: 0x4a4055, hair: 0xd8d8d8, beard: true, longHair: true, body: 'fat' }, (npc) => {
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
        flags.krakenDown
          ? 'Você o fez! Aetheria voltou a respirar em paz. Obrigado, herói.'
          : flags.bossDown
            ? 'O Guardião caiu, mas o Kraken tomou o lago! Enfrente-o, herói.'
            : 'O Guardião é forte. Suba de nível e sempre tenha poções no bolso!',
      ]);
    }
  });

  addNpc('Curandeira Lyra', -10, 74, { shirt: 0xe8e4ee, pants: 0xc9b8d8, hair: 0xe0b050, hat: 'hood', longHair: true, body: 'skinny' }, () => {
    if (player.hp >= player.maxHp && player.mp >= player.maxMp) {
      openDialog('Lyra', [
        'Você está em plena forma! Vá com cuidado.',
        flags.bossDown && !flags.krakenDown
          ? 'O lago está fervendo... algo enorme acordou lá dentro. Leve poções!'
          : 'A floresta a oeste é cheia de morcegos... e do lago, dizem, emana um canto.',
      ]);
    } else {
      player.hp = player.maxHp;
      player.mp = player.maxMp;
      sfx.heal();
      popupAt(playerModel.position, 'CURADA!', '#7dff9b');
      openDialog('Lyra', ['Que as águas curem seu corpo...', 'Pronta! Cuide-se, aventureiro.']);
    }
  });

  addNpc('Mercador Finn', 8, 68, { shirt: 0xd8a012, pants: 0x5c4a2c, hair: 0x2c1e10, hat: 'cap', body: 'fat' }, () => {
    openShop('potion');
  });

  addNpc('Ferreira Mira', 5, 88, { shirt: 0x8a4a2c, pants: 0x4a3a30, hair: 0x6a2c1a, iris: 0x8a4a2a, body: 'muscular' }, () => {
    openShop('gear');
  });

  addNpc('Pescador Tom', POND.x + POND.r + 1.2, POND.z, { shirt: 0x4a7a9e, pants: 0x3a4a5c, hair: 0x2c2c34, hat: 'cap', body: 'skinny' }, () => {
    openDialog('Pescador Tom', [
      flags.krakenDown
        ? 'O lago tá em paz de novo! Olha o tamanho do peixe que peguei hoje!'
        : 'Nem pesco mais nesse lago, amigo...',
      flags.krakenDown ? 'Passe aqui depois que a Lyra te consertar!' : 'Tem uma coisa ENORME dormindo lá no fundo. Eu vi os olhos dele. AMARELOS.',
      'Se for enfrentá-lo, vá preparado: armadura da Mira e poções do Finn.',
    ]);
  });

  addNpc('Aventureiro Kael', 14, 90, { shirt: 0x7a3a3a, pants: 0x3a3a44, hair: 0x8a6a3a, scarf: 0x4a7a9e, body: 'muscular' }, () => {
    openDialog('Kael', [
      'Novato! Dica de veterano: quando subir de nível, distribua os pontos no menu (Esc).',
      'Eu sou da época em que todo mundo ficava tanque... e morria igual. hahaha',
      'Armas da Mira fazem MUITA diferença. A Lâmina Rúnica é um sonho caro.',
    ]);
  });

  addNpc('Pip', -4, 98, { shirt: 0x5cb89e, pants: 0x4a5a6a, hair: 0xc9a03a, iris: 0x6a4a2a, body: 'child' }, () => {
    openDialog('Pip', [
      'Eu já vi o Golem de pertinho! Ele é DO TAMANHO de duas casas!',
      'Mentira não! E o Kraken tem um olho só, bem grande, assim!',
      'Quando eu crescer, vou ser aventureiro igual a você!',
    ]);
  });

  addNpc('Luna', -8, 90, { shirt: 0xd85c8a, pants: 0x8a4a6a, hair: 0x3a2c50, longHair: true }, () => {
    openDialog('Luna', [
      'Dizem que o Guardião de Pedra guarda um tesouro antigo...',
      'Mas ninguém que entrou nas ruínas voltou igual.',
      flags.bossDown && !flags.krakenDown
        ? 'O Guardião caiu?! Então ouvi direito: o KRAKEN despertou no lago. Nem o resto da vila se atreve a pescar ali!'
        : 'Se você tem level 4 ou mais, talvez tenha uma chance!',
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
  addChest(70, 120, { gold: 35 });
  addChest(-70, 110, { potion: 2 });
  addChest(30, -40, { ether: 2, potion: 1 });
  addChest(RUINS.x + 3, RUINS.z - 2, { gold: 60, ether: 1 });
  addChest(GRAVEYARD.x + 4, GRAVEYARD.z - 3, { ether: 2, gold: 40 });
  addChest(MINE.x + 5, MINE.z + 2, { gold: 80, potion: 1 });
  addChest(CAMP.x - 5, CAMP.z + 3, { potion: 2, gold: 30 });
  addChest(TOWER.x + 3, TOWER.z + 4, { ether: 1, gold: 45 });
  addChest(FARM.x + 8, FARM.z - 5, { potion: 1, gold: 25 });
  addChest(400, 380, { gold: 70, ether: 1 });
  addChest(-430, -400, { ether: 2, potion: 2 });
  addChest(420, 200, { gold: 55, potion: 1 });
  addChest(-420, -60, { potion: 2, gold: 50 });
}

// ---------- Monsters ----------
const MONSTER_TYPES = {
  slime: { name: 'Slime', hp: 30, atk: 8, def: 2, xp: 18, gold: 8, color: 0x57c15a },
  bat: { name: 'Morcego Sombrio', hp: 26, atk: 11, def: 1, xp: 22, gold: 11, color: 0x6a4f9a },
  wolf: { name: 'Lobo da Névoa', hp: 48, atk: 14, def: 4, xp: 38, gold: 18, color: 0x8d99a6 },
  goblin: { name: 'Goblin Saqueador', hp: 50, atk: 11, def: 3, xp: 34, gold: 26, color: 0x6aa84f, modelScale: 0.95 },
  wraith: { name: 'Espectro do Pântano', hp: 66, atk: 15, def: 5, xp: 58, gold: 44, color: 0x8ad8d8, modelScale: 1.05 },
  slimeking: { name: 'Rei dos Slimes', hp: 220, atk: 18, def: 7, xp: 260, gold: 200, color: 0x5fbf6e, boss: true, modelScale: 1.5 },
  spider: { name: 'Rainha Aranha', hp: 240, atk: 19, def: 6, xp: 300, gold: 230, color: 0x3a2c4e, boss: true, modelScale: 1.35 },
  lich: { name: 'Lich do Pântano', hp: 260, atk: 21, def: 7, xp: 340, gold: 270, color: 0x2c2440, boss: true, modelScale: 1.25 },
  troll: { name: 'Cíclope das Pedras', hp: 300, atk: 23, def: 9, xp: 380, gold: 320, color: 0x8a7a5a, boss: true, modelScale: 1.25 },
  golem: { name: 'Guardião de Pedra', hp: 170, atk: 20, def: 8, xp: 200, gold: 150, color: 0x8f8578, boss: true, modelScale: 1.15 },
  kraken: { name: 'Kraken do Lago', hp: 280, atk: 25, def: 9, xp: 340, gold: 280, color: 0x5a3a8a, boss: true, modelScale: 1.15 },
  dragon: { name: 'Dragão', hp: 110, atk: 16, def: 6, xp: 110, gold: 80, color: 0x8a4a28, modelScale: 0.9 },
};

let monsterSeq = 0;
function spawnMonster(type, x, z, wanderR = 6) {
  if (Math.hypot(x - VILLAGE.x, z - VILLAGE.z) < VILLAGE.r + 4) {
    x = VILLAGE.x + (x >= VILLAGE.x ? 1 : -1) * (VILLAGE.r + 8);
    z = VILLAGE.z + (z >= VILLAGE.z ? 1 : -1) * (VILLAGE.r + 8);
  }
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
  for (let i = 0; i < 8; i++) spawnMonster('slime', rand(-90, 130), rand(200, 490), 8);
  for (let i = 0; i < 7; i++) spawnMonster('bat', rand(-480, -240), rand(-300, -40), 8);
  for (let i = 0; i < 7; i++) spawnMonster('wolf', rand(150, 430), rand(-180, 40), 9);
  for (let i = 0; i < 7; i++) spawnMonster('goblin', rand(210, 390), rand(70, 270), 8);
  for (let i = 0; i < 7; i++) spawnMonster('wraith', rand(-510, -350), rand(230, 420), 9);
  spawnMonster('golem', RUINS.x, RUINS.z - 3, 7);
  spawnMonster('kraken', POND.x, POND.z, 0);
  spawnMonster('slimeking', 60, 420, 3);
  spawnMonster('spider', DEEPFOREST.x, DEEPFOREST.z, 3);
  spawnMonster('lich', SWAMP.x, SWAMP.z, 3);
  spawnMonster('troll', MOUNTAIN.x + 6, MOUNTAIN.z + 26, 9);
  buildDragonLair();
}

function buildDragonLair() {
  const lx = 445, lz = -140;
  spawnMonster('dragon', lx, lz, 4);
  spawnMonster('dragon', lx - 12, lz + 10, 5);
  const rockM = mat(0x3d3630);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.3;
    const x = lx + Math.cos(a) * 9.5;
    const z = lz + Math.sin(a) * 9.5;
    const h = 2.2 + hash(x, z) * 3.6;
    const sp = new THREE.Mesh(new THREE.ConeGeometry(1.0, h, 5), rockM);
    sp.position.set(x, h / 2, z);
    sp.rotation.y = hash(z, x) * 3;
    sp.castShadow = true;
    sp.receiveShadow = true;
    scene.add(sp);
    colliders.push({ x, z, r: 1.2 });
  }
  const boneM = mat(0xd8d0c0);
  [[-3, 4, 0.5], [2.5, 5, -0.3], [-4, 6.5, 1.1]].forEach(([bx, bz, br]) => {
    const bone = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.18, 2.6, 6), boneM);
    bone.position.set(lx + bx, 0.16, lz + bz);
    bone.rotation.set(Math.PI / 2, 0, br);
    bone.castShadow = true;
    scene.add(bone);
  });
  const postM = mat(0x6e4a2c);
  const boardM = mat(0x8a6238);
  const sg = new THREE.Group();
  const post = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.4, 0.12), postM);
  post.position.y = 0.7;
  const board = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.5, 0.08), boardM);
  board.position.y = 1.3;
  sg.add(post, board);
  sg.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  sg.position.set(lx - 7, 0, lz + 7);
  sg.rotation.y = 0.8;
  scene.add(sg);
  interactables.push({ kind: 'sign', x: lx - 7, z: lz + 7, label: 'Ler placa', r: 1.9,
    lines: ['⚠ Encosta dos Dragões — eles atacam quem se aproxima.', 'Dizem que um Cíclope vive nas pedras ao lado.'] });
}

// ---------- Player ----------
const player = {
  level: 1, xp: 0,
  maxHp: 60, hp: 60,
  maxMp: 30, mp: 30,
  maxEn: 40, en: 40,
  atk: 12, def: 5,
  pts: 0,
  equip: { weapon: 'iron', armor: 'none' },
  gold: 30,
};
const inv = { potion: 1, ether: 0, weapons: ['iron'], armors: [] };

const WEAPONS = {
  none: { name: 'Espada Velha', atk: 0 },
  iron: { name: 'Espada de Ferro', atk: 4, price: 60, desc: '+4 de ataque' },
  steel: { name: 'Espada de Aço', atk: 9, price: 150, desc: '+9 de ataque' },
  rune: { name: 'Lâmina Rúnica', atk: 15, price: 320, desc: '+15 de ataque' },
};
const ARMORS = {
  none: { name: 'Roupas de Viajante', def: 0 },
  leather: { name: 'Túnica de Couro', def: 3, price: 50, desc: '+3 de defesa' },
  chain: { name: 'Cota de Malha', def: 7, price: 140, desc: '+7 de defesa' },
  plate: { name: 'Armadura de Placas', def: 12, price: 300, desc: '+12 de defesa' },
};
function effAtk() { return player.atk + ((WEAPONS[player.equip.weapon] || {}).atk || 0); }
function effDef() { return player.def + ((ARMORS[player.equip.armor] || {}).def || 0); }

const playerModel = new THREE.Group();
let modelStatus = '';
const gltfCache = {};
function loadGltfCached(url) {
  if (!gltfCache[url]) gltfCache[url] = new Promise((res, rej) => new GLTFLoader().load(url, res, undefined, rej));
  return gltfCache[url];
}

// ---------- Props GLB do dono (casas, arvores, pedras, grama) ----------
let scatterSeq = 0;
// Converte atributos interleaved em normais (mergeGeometries exige consistencia)
function deinterleaveGeo(geo) {
  for (const key of Object.keys(geo.attributes)) {
    const a = geo.attributes[key];
    if (a.isInterleavedBufferAttribute) {
      const arr = new Float32Array(geo.attributes.position.count * a.itemSize);
      for (let i = 0; i < geo.attributes.position.count; i++) {
        for (let k = 0; k < a.itemSize; k++) arr[i * a.itemSize + k] = a.getComponent(i, k);
      }
      geo.setAttribute(key, new THREE.BufferAttribute(arr, a.itemSize));
    }
  }
  return geo;
}
// Espalha um GLB estatico em N posicoes, mergeando tudo em 1 mesh por material.
// placements: [x, z, escala, rotY]. opts: {wind, sink, shadow, noTint}
async function scatterGltf(url, placements, opts = {}) {
  const tag = url + '|scatter|' + (scatterSeq++);
  const done = (async () => {
    try {
      const gltf = await loadGltfCached(url);
      const src = gltf.scene;
      src.updateMatrixWorld(true);
      const srcBox = new THREE.Box3().setFromObject(src);
      const baseParts = [];
      src.traverse((o) => {
        if (!o.isMesh || !o.geometry) return;
        const g = deinterleaveGeo(o.geometry.clone());
        g.applyMatrix4(o.matrixWorld);
        if (!g.attributes.normal) g.computeVertexNormals();
        baseParts.push({ geo: g, mat: o.material });
      });
      if (!baseParts.length) return;
      const groups = new Map();
      for (const [x, z, sc, rotY] of placements) {
        const y = terrainY(x, z) - (opts.sink || 0) * sc - Math.max(0, -srcBox.min.y) * sc * 0.4;
        const m = new THREE.Matrix4().compose(
          new THREE.Vector3(x, y, z),
          new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rotY || 0),
          new THREE.Vector3(sc, sc, sc)
        );
        for (const bp of baseParts) {
          const g = bp.geo.clone();
          g.applyMatrix4(m);
          if (!groups.has(bp.mat.uuid)) groups.set(bp.mat.uuid, { mat: bp.mat, geos: [] });
          groups.get(bp.mat.uuid).geos.push(g);
        }
      }
      const out = new THREE.Group();
      for (const [, grp] of groups) {
        try {
          const merged = mergeGeometries(grp.geos, false);
          if (!merged) continue;
          if (opts.wind) addWind(grp.mat, opts.wind);
          const mesh = new THREE.Mesh(merged, grp.mat);
          mesh.castShadow = opts.shadow !== false;
          mesh.receiveShadow = true;
          out.add(mesh);
        } catch (e) { console.error('[props] merge falhou', url, e); }
      }
      scene.add(out);
    } catch (e) { console.error('[props] scatter falhou', url, e); }
  })();
  gltfCache[tag] = done; // tela de carregamento espera o merge terminar
  return done;
}
// Coloca UM GLB estatico (casa, moinho etc.) com escala por altura alvo.
const BUILD_ITEMS = []; // registro pro MODO CONSTRUCAO (mover/girar/salvar no proprio jogo)

async function placeGltf(url, x, z, targetH, rotY = 0, opts = {}) {
  // v3.18: registro do BUILD_ITEM na HORA DA CHAMADA (sincrono). A ordem do array
  // passa a ser a ordem do codigo, sempre igual em qualquer dispositivo — os
  // BUILD_DEFAULTS do dono sempre caem na construcao certa.
  const wantsItem = !!(opts.collide || opts.r || opts.camBlocker || opts.item);
  const item = wantsItem ? { id: BUILD_ITEMS.length, name: opts.name || url.split('/').pop().replace('.glb', ''), url, x, z, rotY, targetH, holder: null, moved: false, collider: null } : null;
  if (item) BUILD_ITEMS.push(item);
  try {
    const gltf = await loadGltfCached(url);
    const m = SkeletonUtils.clone(gltf.scene); // NUNCA reusar a cena cacheada direto
    // bbox com SKINNING na CPU: modelos cuja pose do esqueleto difere da bind pose
    // (mago: 6.99 skinnado vs 1.94 na geometria) estouravam a escala = GIGANTE.
    const box = computeGltfBox(m);
    const size = new THREE.Vector3(); box.getSize(size);
    const sc = targetH / Math.max(size.y, 0.001);
    const holder = new THREE.Group();
    m.traverse((o) => { if (o.isMesh) { o.castShadow = !opts.noShadow; o.receiveShadow = true; } });
    m.scale.setScalar(sc);
    m.position.y = -box.min.y * sc;
    holder.add(m);
    holder.position.set(x, terrainY(x, z), z);
    holder.rotation.y = rotY;
    scene.add(holder);
    if (opts.camBlocker) camBlockers.push(holder);
    if (opts.collide) colliders.push({ x, z, hw: size.x * sc * 0.55, hd: size.z * sc * 0.55, rot: rotY });
    else if (opts.r) colliders.push({ x, z, r: opts.r });
    if (item) {
      item.holder = holder;
      item.collider = (opts.collide || opts.r) ? colliders[colliders.length - 1] : null;
    }
    return holder;
  } catch (e) { console.error('[props] place falhou', url, e); }
  return null;
}
// Props e construcoes dos packs 3D (Kay Kit) + Mago NPC
// Mapa organizado: poco no centro da vila (0,80), estrada norte-sul em x=0,
// casas no anel r26. Nada no meio do caminho, nada em cima de plantacao/celeiro.
function buildPropsGlb() {
  // v3.18: TUDO vem do PLANO DE MAPA (MAP_PLAN) — mesmas posicoes e MESMA ordem de
  // antes, so que declarativo. Pra mover construcao: MAP_PLAN (codigo) ou o modo
  // construcao dentro do jogo (salva por cima).
  // v3.19: VILA em cubos procedurais (CUBE_BUILDERS); fazenda/lagoa seguem GLB.
  const CUBE_BUILDERS = { bell_tower: makeBellTowerCube, inn: makeInnCube, barracks: makeBarracksCube, market: makeMarketCube, bench: makeBenchCube, cart: makeCartCube };
  const put = (c, x, z) => placeGltf('models/' + c.model + '.glb', x, z, c.h, c.rot, c);
  const putCube = (c, x, z) => placeCube(CUBE_BUILDERS[c.build], c.build, x, z, c.rot, c);
  for (const c of MAP_PLAN.construcoesVila) putCube(c, VILLAGE.x + c.dx, VILLAGE.z + c.dz);
  for (const c of MAP_PLAN.construcoesFazenda) put(c, FARM.x + c.dx, FARM.z + c.dz);
  for (const c of MAP_PLAN.construcoesLagoa) put(c, POND.x + c.dx, POND.z + c.dz);
  // Mago Eldrin (NPC pra uso futuro): estatico, interativo na vila, ao lado do caminho
  placeGltf('models/mage.glb', VILLAGE.x + 5, VILLAGE.z - 8, 1.85, 2.8, {}).then((holder) => {
    if (!holder) return;
    const npc = {
      name: 'Mago Eldrin',
      model: holder,
      talk: () => openDialog('Mago Eldrin', [
        'Hmm... sinto uma magia antiga em ti, jovem.',
        'Em breve terei feitiços novos pra te ensinar...',
        'Volte mais tarde, o quanto antes. Aehuehue.',
      ]),
    };
    // FASE 2: o mago carrega DEPOIS do boot (GLB async) — entra direto na regiao
    // da vila: some fora dela e o interact nasce desligado se estivermos no mundo
    villageInteriorAdd(holder);
    interactables.push({ kind: 'npc', npc, x: VILLAGE.x + 5, z: VILLAGE.z - 8, label: 'Falar com o Mago', r: 2.6, reg: 'vila' });
    applyRegion(); // mago chegou DEPOIS do boot: entra no borrao/visibilidade da regiao atual
  });
}

function buildSwordModel() {
  const sw = new THREE.Group();
  const mM = new THREE.MeshLambertMaterial({ color: 0xc8ccd4 });
  const mG = new THREE.MeshLambertMaterial({ color: 0x8a6a2a });
  const mH = new THREE.MeshLambertMaterial({ color: 0x5a3a6e });
  const blade = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.78, 0.025), mM);
  blade.position.y = 0.5;
  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.036, 0.12, 4), mM);
  tip.position.y = 0.95;
  tip.rotation.y = Math.PI / 4;
  const guard = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.045, 0.05), mG);
  guard.position.y = 0.1;
  const hilt = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.22, 0.05), mH);
  hilt.position.y = -0.03;
  const pom = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.05, 0.07), mG);
  pom.position.y = -0.16;
  sw.add(blade, tip, guard, hilt, pom);
  sw.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  sw.userData = { blade, tip, guard, hilt, pom };
  return sw;
}
function buildPlayerPlaceholder() {
  const g = new THREE.Group();
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.24, 0.5, 6, 10), toon(0x2f9e5f));
  torso.position.y = 1.05;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 10), toon(0xffdcc0));
  head.position.y = 1.55;
  const mkLimb = (r, len, c) => {
    const geo = new THREE.CapsuleGeometry(r, len, 4, 8);
    geo.translate(0, -len / 2 - r * 0.4, 0);
    return new THREE.Mesh(geo, toon(c));
  };
  const armL = mkLimb(0.06, 0.5, 0x2f9e5f); armL.position.set(-0.3, 1.35, 0);
  const armR = mkLimb(0.06, 0.5, 0x2f9e5f); armR.position.set(0.3, 1.35, 0);
  const legL = mkLimb(0.08, 0.5, 0x35507a); legL.position.set(-0.12, 0.72, 0);
  const legR = mkLimb(0.08, 0.5, 0x35507a); legR.position.set(0.12, 0.72, 0);
  const sw = buildSwordModel();
  sw.position.set(0.18, 0.95, -0.2);
  sw.rotation.z = -0.5;
  g.add(torso, head, armL, armR, legL, legR, sw);
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  g.userData.limbs = { armL, armR, legL, legR };
  g.userData.swordBack = sw;
  return g;
}
playerModel.position.set(SPAWN.x, 0, SPAWN.z);
scene.add(playerModel);
loadGltfCached('models/player.glb').then((gltf) => {
  const holder = bindGltfModel(playerModel, gltf, null, { raw: true, hideMats: [/^plate$/i, /^gilt$/i, /^slit$/i] });
  playerModel.userData.hairMats = [];
  holder.traverse((o) => { if (o.isMesh && o.material && /^hair/i.test(o.material.name)) playerModel.userData.hairMats.push(o); });
  let skel = null;
  holder.traverse((o) => { if (o.isSkinnedMesh && o.skeleton && !skel) skel = o.skeleton; });
  playerModel.userData.skeleton = skel;
  const sword = buildSwordModel();
  let chest = null;
  holder.traverse((o) => { if (o.isBone && o.name === 'Chest') chest = o; });
  if (chest) {
    holder.updateMatrixWorld(true);
    const mount = new THREE.Object3D();
    // v3.19 (fix anotado): quaternion/posicao MUNDIAIS do osso Chest. O quaternion
    // LOCAL ignorava a pose da animacao = espada torta nas costas. Com o mount
    // alinhado ao mundo, a espada pende reta no meio das costas (lamina pra baixo).
    mount.quaternion.copy(chest.getWorldQuaternion(new THREE.Quaternion())).invert();
    mount.position.copy(chest.getWorldPosition(new THREE.Vector3()));
    chest.add(mount);
    sword.position.set(0, 0.15, -0.12);
    sword.rotation.set(Math.PI, 0, 0);
    mount.add(sword);
    playerModel.userData.swordBackTransform = { parent: mount, pos: sword.position.clone(), rot: sword.rotation.clone() };
  } else {
    sword.position.set(0.15, 1.2, -0.18);
    sword.rotation.z = -0.5;
    playerModel.add(sword);
  }
  playerModel.userData.swordBack = sword;
  applyWeaponVisual(playerModel, player.equip.weapon);
  return loadGltfCached('models/knight.glb').then((kg) => {
    const armorParts = [];
    const helmetParts = []; // capacete fica guardado (futuros itens de cabeca separados)
    kg.scene.updateMatrixWorld(true);
    const neckNode = kg.scene.getObjectByName('Neck') || kg.scene.getObjectByName('neck');
    const neckY = neckNode ? neckNode.getWorldPosition(new THREE.Vector3()).y : 1.45;
    const skinAttr = (geo, list, name, size) => {
      const src = geo.getAttribute(name);
      if (!src) return null;
      const arr = new Float32Array(list.length * size);
      list.forEach((vi, i) => { for (let c = 0; c < size; c++) arr[i * size + c] = gltfComp(src, vi, c); });
      const out = new THREE.BufferAttribute(arr, size);
      if (src.normalized) out.normalized = true;
      return out;
    };
    const buildPart = (o, list) => {
      const g2 = new THREE.BufferGeometry();
      const pa = o.geometry.attributes.position;
      const na = o.geometry.attributes.normal, ua = o.geometry.attributes.uv;
      const pos = new Float32Array(list.length * 3);
      const nor = na ? new Float32Array(list.length * 3) : null;
      const uv = ua ? new Float32Array(list.length * 2) : null;
      list.forEach((vi, i) => {
        pos[i * 3] = pa.getX(vi); pos[i * 3 + 1] = pa.getY(vi); pos[i * 3 + 2] = pa.getZ(vi);
        if (nor) { nor[i * 3] = na.getX(vi); nor[i * 3 + 1] = na.getY(vi); nor[i * 3 + 2] = na.getZ(vi); }
        if (uv) { uv[i * 2] = ua.getX(vi); uv[i * 2 + 1] = ua.getY(vi); }
      });
      g2.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      if (nor) g2.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
      if (uv) g2.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      const si = skinAttr(o.geometry, list, 'skinIndex', 4);
      const swt = skinAttr(o.geometry, list, 'skinWeight', 4);
      if (si) g2.setAttribute('skinIndex', si);
      if (swt) g2.setAttribute('skinWeight', swt);
      const nm = new THREE.SkinnedMesh(g2, o.material.clone());
      nm.castShadow = true;
      nm.frustumCulled = false;
      nm.bind(skel, o.bindMatrix);
      return nm;
    };
    kg.scene.traverse((o) => {
      if (!o.isSkinnedMesh || !o.skeleton || !skel) return;
      const matName = (o.material && o.material.name) || '';
      if (!/^plate$|^gilt$|^mail$|^slit$|^plume/i.test(matName)) return;
      if (/^slit$|^plume/i.test(matName)) {
        // elmo fechado + pluma: material inteiro = capacete
        const nm = new THREE.SkinnedMesh(o.geometry, o.material.clone());
        nm.castShadow = true;
        nm.frustumCulled = false;
        nm.bind(skel, o.bindMatrix);
        nm.visible = false;
        holder.add(nm);
        helmetParts.push(nm);
        return;
      }
      // Plate/Gilt misturam corpo e elmo no MESMO material: separa por altura (acima do pescoco = elmo)
      const pa = o.geometry.attributes.position;
      const idx = o.geometry.index ? o.geometry.index.array : null;
      const triCount = idx ? idx.length / 3 : pa.count / 3;
      const v3 = new THREE.Vector3();
      const triMinY = (t) => {
        let minY = Infinity;
        for (let c = 0; c < 3; c++) {
          const vi = idx ? idx[t * 3 + c] : t * 3 + c;
          v3.fromBufferAttribute(pa, vi).applyMatrix4(o.bindMatrix);
          if (v3.y < minY) minY = v3.y;
        }
        return minY;
      };
      const bodyList = [], helmList = [];
      for (let t = 0; t < triCount; t++) {
        const a0 = idx ? idx[t * 3] : t * 3;
        const a1 = idx ? idx[t * 3 + 1] : t * 3 + 1;
        const a2 = idx ? idx[t * 3 + 2] : t * 3 + 2;
        (triMinY(t) > neckY ? helmList : bodyList).push(a0, a1, a2);
      }
      if (bodyList.length) { const nm = buildPart(o, bodyList); nm.visible = false; holder.add(nm); armorParts.push(nm); }
      if (helmList.length) { const nm = buildPart(o, helmList); nm.visible = false; holder.add(nm); helmetParts.push(nm); }
    });
    playerModel.userData.armorParts = armorParts;
    playerModel.userData.helmetParts = helmetParts;
    const platePart = armorParts.find((a) => /^plate$/i.test((a.material && a.material.name) || ''));
    playerModel.userData.armorPlateMat = platePart ? platePart.material : null;
    applyArmorVisual(playerModel, player.equip.armor);
    modelStatus = '✔ Player novo + armadura carregados!';
    console.log('[modelos] player.glb + knight.glb OK');
  });
}).catch((err) => {
  modelStatus = '✖ Player novo FALHOU: ' + ((err && err.message) || 'erro') + ' — usando o antigo';
  console.error('[modelos] falha no player/knight:', err);
  if (!playerModel.userData.limbs) {
    const ph = buildPlayerPlaceholder();
    playerModel.add(ph);
    playerModel.userData.limbs = ph.userData.limbs;
    playerModel.userData.swordBack = ph.userData.swordBack;
    applyWeaponVisual(playerModel, player.equip.weapon);
    applyArmorVisual(playerModel, player.equip.armor);
  }
});

function xpNeeded(lv) { return 40 + lv * 35; }

function gainXp(amount) {
  player.xp += amount;
  let leveled = false;
  while (player.xp >= xpNeeded(player.level)) {
    player.xp -= xpNeeded(player.level);
    player.level++;
    player.pts += 3;
    player.hp = player.maxHp; player.mp = player.maxMp; player.en = player.maxEn;
    leveled = true;
    const skills = [];
    if (player.level === 3) skills.push('Cura');
    if (player.level === 5) skills.push('Relâmpago');
    if (player.level === 7) skills.push('Lança de Gelo');
    if (player.level === 9) skills.push('Tempestade');
    toast(`Level ${player.level}! +3 pontos de atributo — abra o menu (Esc) para usar${skills.length ? ' · Nova habilidade: ' + skills.join(', ') : ''}`, 3800);
  }
  if (leveled) sfx.levelup();
  updateHud();
}

// ---------- Input ----------
const keys = {};
let state = 'title';
let testFast = false;

addEventListener('keydown', (e) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault();
  keys[e.key.toLowerCase()] = true;
  unlockAudio();
  onKeyPress(e.key.toLowerCase());
});
addEventListener('keyup', (e) => { keys[e.key.toLowerCase()] = false; });

function onKeyPress(k) {
  if (state === 'title') return;
  if (state === 'dialog') {
    if (k === 'e' || k === ' ' || k === 'enter') advanceDialog();
    return;
  }
  if (state === 'shop') {
    if (k === 'escape' || k === 'e' || k === 'enter') closeShop();
    return;
  }
  if (state === 'battle') {
    if (battle.submenu) {
      if (k === 'escape' || k === 'e') { closeSubmenu(); setActionsEnabled(true); }
      else {
        const idx = '12345'.indexOf(k);
        if (idx >= 0 && battle.subItems && battle.subItems[idx]) battle.subItems[idx].click();
      }
      return;
    }
    if (!battle.awaitingInput) return;
    if (k === '1') doAction('attack');
    else if (k === '2') doAction('skill');
    else if (k === '3') doAction('item');
    else if (k === '4') doAction('meditate');
    else if (k === '5') doAction('flee');
    return;
  }
  if (state === 'map') {
    if (k === 'escape' || k === 'm') closeBigmap();
    return;
  }
  if (state === 'menu') {
    if (k === 'escape' || k === 'm') closeMenu();
    return;
  }
  if (state === 'world') {
    if (k === 'escape') openMenu();
    if (k === 'm') openBigmap();
    if (k === 'e') tryInteract();
    if (k === 'g') toggleBuildMode(); // modo construtor
    if (buildMode) {
      if (k === 'f') buildPick();
      else if (k === 'r') buildRotate(-1);
      else if (k === 't') buildRotate(1);
      else if (k === 'c') buildCopyPositions();
    }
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
const enFill = document.getElementById('en-fill');
const xpFill = document.getElementById('xp-fill');
const hpText = document.getElementById('hp-text');
const mpText = document.getElementById('mp-text');
const enText = document.getElementById('en-text');
const lvlEl = document.getElementById('lvl');
const goldEl = document.getElementById('gold');
const hintEl = document.getElementById('hint');

function updateHud() {
  hpFill.style.width = (player.hp / player.maxHp) * 100 + '%';
  mpFill.style.width = (player.mp / player.maxMp) * 100 + '%';
  enFill.style.width = (player.en / player.maxEn) * 100 + '%';
  xpFill.style.width = (player.xp / xpNeeded(player.level)) * 100 + '%';
  hpText.textContent = `${Math.ceil(player.hp)}/${player.maxHp}`;
  mpText.textContent = `${Math.ceil(player.mp)}/${player.maxMp}`;
  enText.textContent = `${Math.floor(player.en)}/${player.maxEn}`;
  lvlEl.textContent = 'Nv ' + player.level;
  goldEl.textContent = 'Gold ' + player.gold;
}

const minimap = document.getElementById('minimap');
const mmCtx = minimap.getContext('2d');
function drawMinimap() {
  const W = minimap.width, S = W / 1080;
  const cx = (wx) => (wx + 540) * S;
  const cz = (wz) => (wz + 540) * S;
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
  mmCtx.strokeStyle = '#9a958c';
  mmCtx.lineWidth = Math.max(2, 3 * S);
  mmCtx.beginPath();
  mmCtx.arc(cx(VILLAGE.x), cz(VILLAGE.z), 36 * S, 0, 7);
  mmCtx.stroke();
  mmCtx.fillStyle = '#3f86c9';
  mmCtx.beginPath();
  mmCtx.arc(cx(POND.x), cz(POND.z), POND.r * S, 0, 7);
  mmCtx.fill();
  mmCtx.fillStyle = '#b5b0a4';
  mmCtx.fillRect(cx(RUINS.x) - 8, cz(RUINS.z) - 8, 16, 16);
  mmCtx.fillStyle = '#d8b35a';
  [FARM, CAMP].forEach((p) => mmCtx.fillRect(cx(p.x) - 2, cz(p.z) - 2, 4, 4));
  mmCtx.fillStyle = '#9a958c';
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

// ---------- Mapa grande ----------
const bigmapEl = document.getElementById('bigmap');
const bigmapCanvas = document.getElementById('bigmap-canvas');
const bigmapCtx = bigmapCanvas ? bigmapCanvas.getContext('2d') : null;
function drawBigmap() {
  if (!bigmapCtx) return;
  const c = bigmapCtx;
  const W = bigmapCanvas.width, S = W / 1080;
  const cx = (wx) => (wx + 540) * S;
  const cz = (wz) => (wz + 540) * S;
  c.clearRect(0, 0, W, W);
  c.fillStyle = '#2f5c2a';
  c.fillRect(0, 0, W, W);
  c.fillStyle = '#27513b';
  c.beginPath(); c.ellipse(cx(DEEPFOREST.x), cz(DEEPFOREST.z), 78 * S, 78 * S, 0, 0, 7); c.fill();
  c.fillStyle = '#55603a';
  c.beginPath(); c.ellipse(cx(SWAMP.x), cz(SWAMP.z), 62 * S, 56 * S, 0, 0, 7); c.fill();
  c.fillStyle = '#8a8578';
  c.beginPath(); c.ellipse(cx(MOUNTAIN.x), cz(MOUNTAIN.z), MOUNTAIN.rx * S, MOUNTAIN.rz * S, 0, 0, 7); c.fill();
  c.fillStyle = '#c9a96e';
  for (const st of PATHS) {
    const x = Math.min(cx(st[0]), cx(st[2])), z = Math.min(cz(st[1]), cz(st[3]));
    const w = Math.max(4, Math.abs(cx(st[0]) - cx(st[2])));
    const h = Math.max(4, Math.abs(cz(st[1]) - cz(st[3])));
    c.fillRect(x, z, w, h);
  }
  c.strokeStyle = '#9a958c';
  c.lineWidth = 4;
  c.beginPath(); c.arc(cx(VILLAGE.x), cz(VILLAGE.z), 36 * S, 0, 7); c.stroke();
  c.fillStyle = '#3f86c9';
  c.beginPath(); c.arc(cx(POND.x), cz(POND.z), POND.r * S, 0, 7); c.fill();
  c.fillStyle = '#b5b0a4';
  c.fillRect(cx(RUINS.x) - 11, cz(RUINS.z) - 11, 22, 22);
  c.fillStyle = '#d8b35a';
  [FARM, CAMP].forEach((pt) => c.fillRect(cx(pt.x) - 5, cz(pt.z) - 5, 10, 10));
  c.fillStyle = '#e8dcc0';
  for (const [hx, hz] of houseSpots) c.fillRect(cx(hx) - 5, cz(hz) - 5, 10, 10);
  c.fillStyle = '#ffd76a';
  for (const ch of chests) if (!ch.opened) c.fillRect(cx(ch.x) - 4, cz(ch.z) - 4, 8, 8);
  for (const m of monsters) {
    if (m.dead) continue;
    c.fillStyle = MONSTER_TYPES[m.type].boss ? '#c84aff' : '#ff5544';
    c.beginPath();
    c.arc(cx(m.model.position.x), cz(m.model.position.z), MONSTER_TYPES[m.type].boss ? 8 : 5, 0, 7);
    c.fill();
  }
  c.fillStyle = '#ffffff';
  c.beginPath(); c.arc(cx(playerModel.position.x), cz(playerModel.position.z), 7, 0, 7); c.fill();
  c.strokeStyle = '#ffffff';
  c.lineWidth = 3;
  c.beginPath();
  c.moveTo(cx(playerModel.position.x), cz(playerModel.position.z));
  c.lineTo(cx(playerModel.position.x + Math.sin(playerModel.rotation.y) * 22), cz(playerModel.position.z + Math.cos(playerModel.rotation.y) * 22));
  c.stroke();
  c.fillStyle = '#ffffff';
  c.font = `bold ${Math.round(14 * (W / 720))}px monospace`;
  c.fillText('Vila', cx(VILLAGE.x) - 14, cz(VILLAGE.z) + 5);
  c.fillText('Ruínas', cx(RUINS.x) - 20, cz(RUINS.z) - 16);
  c.fillText('Lago', cx(POND.x) - 16, cz(POND.z) + 5);
  c.fillText('Pântano', cx(SWAMP.x) - 24, cz(SWAMP.z) + 5);
  c.fillText('Floresta', cx(DEEPFOREST.x) - 26, cz(DEEPFOREST.z) + 5);
  c.fillText('Montanhas', cx(MOUNTAIN.x) - 32, cz(MOUNTAIN.z) + 5);
  c.fillText('Encosta dos Dragões', cx(445) - 60, cz(-140) - 12);
}
function openBigmap() {
  if (state !== 'world') return;
  state = 'map';
  drawBigmap();
  bigmapEl.classList.remove('hidden');
  sfx.select();
}
function closeBigmap() {
  bigmapEl.classList.add('hidden');
  state = 'world';
}
const bigmapX = document.getElementById('bigmap-x');
if (bigmapX) bigmapX.addEventListener('click', closeBigmap);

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
document.querySelectorAll('#menu-tabs .mtab').forEach((b) => {
  b.onclick = () => setMenuTab(b.dataset.tab);
});
let menuTab = 'status';
function setMenuTab(t) {
  menuTab = t;
  sfx.select();
  renderMenu();
}
function renderMenu() {
  document.querySelectorAll('#menu-tabs .mtab').forEach((b) => b.classList.toggle('active', b.dataset.tab === menuTab));
  document.getElementById('menu-status').classList.toggle('hidden', menuTab !== 'status');
  document.getElementById('menu-items').classList.toggle('hidden', menuTab !== 'inv');
  document.getElementById('menu-sys').classList.toggle('hidden', menuTab !== 'sys');

  if (menuTab === 'status') {
    const statRows = [
      ['for', 'For\u00e7a (+2 ATK)'],
      ['def', 'Resist\u00eancia (+2 DEF)'],
      ['hp', 'Vida (+12 HP m\u00e1x)'],
      ['mp', 'Mana (+6 MP m\u00e1x)'],
      ['en', 'Energia (+6 EN m\u00e1x)'],
    ].map(([id, label]) =>
      `<div class="item-row"><span>${label}</span><span><button data-stat="${id}" ${player.pts < 1 ? 'disabled' : ''}>+</button></span></div>`).join('');
    document.getElementById('menu-status').innerHTML = `
      <div class="menu-section">Status</div>
      <div id="menu-stats">${[
        ['N\u00edvel', player.level],
        ['HP', `${Math.ceil(player.hp)} / ${player.maxHp}`],
        ['Mana', `${Math.ceil(player.mp)} / ${player.maxMp}`],
        ['Energia', `${Math.floor(player.en)} / ${player.maxEn}`],
        ['Ataque', effAtk()],
        ['Defesa', effDef()],
        ['XP', `${player.xp} / ${xpNeeded(player.level)}`],
        ['Gold', player.gold],
      ].map(([k, v]) => `<div><span>${k}</span><span>${v}</span></div>`).join('')}</div>
      <div class="menu-section">Pontos de Atributo ${player.pts > 0 ? `<b style="color:#ffd76a">\u2014 ${player.pts} ponto(s)!</b>` : ''}</div>
      ${statRows}
      <div class="menu-section">Equipamento</div>
      <div class="item-row"><span>\u2694 ${WEAPONS[player.equip.weapon].name} <small style="color:#9fb4d8">(ataque total ${effAtk()})</small></span><span></span></div>
      <div class="item-row"><span>\u{1F6E1} ${ARMORS[player.equip.armor].name} <small style="color:#9fb4d8">(defesa total ${effDef()})</small></span><span></span></div>`;
    document.querySelectorAll('#menu-status button[data-stat]').forEach((b) => {
      b.onclick = () => spendStat(b.dataset.stat);
    });
  } else if (menuTab === 'inv') {
    const wepRows = inv.weapons.map((k) =>
      `<div class="item-row"><span>\u2694 ${WEAPONS[k].name} <small style="color:#9fb4d8">${WEAPONS[k].desc}</small></span><span>${player.equip.weapon === k ? '<b style="color:#ffd76a">Equipada</b>' : `<button data-wep="${k}">Equipar</button>`}</span></div>`).join('');
    const armRows = inv.armors.map((k) =>
      `<div class="item-row"><span>\u{1F6E1} ${ARMORS[k].name} <small style="color:#9fb4d8">${ARMORS[k].desc}</small></span><span>${player.equip.armor === k ? '<b style="color:#ffd76a">Equipada</b>' : `<button data-arm="${k}">Equipar</button>`}</span></div>`).join('');
    document.getElementById('menu-items').innerHTML = `
      <div class="menu-section">Armas</div>
      ${wepRows || '<div class="item-row"><small style="color:#9fb4d8">Nenhuma arma. Compre na forja da Mira!</small></div>'}
      <div class="menu-section">Armaduras</div>
      ${armRows || '<div class="item-row"><small style="color:#9fb4d8">Nenhuma armadura. Compre na forja da Mira!</small></div>'}
      <div class="menu-section">Consum\u00edveis</div>
      <div class="item-row"><span>\u{1F9D8} Meditar <small style="color:#9fb4d8">(recupera metade da Mana)</small></span>
        <span><button data-use="meditate">Meditar</button></span></div>
      <div class="item-row"><span>\u{1F9EA} Po\u00e7\u00e3o <small style="color:#9fb4d8">(cura 50 HP)</small></span>
        <span>x${inv.potion} <button data-use="potion" ${inv.potion < 1 ? 'disabled' : ''}>Usar</button></span></div>
      <div class="item-row"><span>\u{1F52E} \u00c9ter <small style="color:#9fb4d8">(+20 MP)</small></span>
        <span>x${inv.ether} <button data-use="ether" ${inv.ether < 1 ? 'disabled' : ''}>Usar</button></span></div>`;
    document.querySelectorAll('#menu-items button').forEach((b) => {
      b.onclick = () => {
        if (b.dataset.wep) equipGear('weapon', b.dataset.wep);
        else if (b.dataset.arm) equipGear('armor', b.dataset.arm);
        else useItemOverworld(b.dataset.use);
      };
    });
  }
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
  } else if (kind === 'meditate') {
    if (player.mp >= player.maxMp) return toast('Mana já está cheia', 1400);
    const amount = Math.round(player.maxMp * 0.5);
    player.mp = Math.min(player.maxMp, player.mp + amount);
    sfx.heal();
    popupAt(playerModel.position, `+${amount} MP`, '#7db4ff');
  }
  updateHud();
  renderMenu();
}
function spendStat(kind) {
  if (player.pts < 1) return toast('Sem pontos de atributo!', 1400);
  player.pts--;
  if (kind === 'for') player.atk += 2;
  else if (kind === 'def') player.def += 2;
  else if (kind === 'hp') { player.maxHp += 12; player.hp += 12; }
  else if (kind === 'mp') { player.maxMp += 6; player.mp += 6; }
  else if (kind === 'en') { player.maxEn += 6; player.en += 6; }
  sfx.levelup();
  toast('Atributo melhorado!', 1200);
  updateHud();
  renderMenu();
}
function equipGear(slot, key) {
  player.equip[slot] = key;
  if (slot === 'weapon') applyWeaponVisual(playerModel, key);
  else applyArmorVisual(playerModel, key);
  sfx.select();
  toast(`Equipou ${slot === 'weapon' ? WEAPONS[key].name : ARMORS[key].name}!`, 1600);
  renderMenu();
}

const shopEl = document.getElementById('shop');
const shopItemsEl = document.getElementById('shop-items');
let shopKind = null;
function openShop(kind) {
  shopKind = kind;
  state = 'shop';
  hintEl.classList.add('hidden');
  renderShop();
  shopEl.classList.remove('hidden');
  sfx.select();
}
function closeShop() {
  shopEl.classList.add('hidden');
  state = 'world';
}
function renderShop() {
  document.getElementById('shop-title').textContent = shopKind === 'gear' ? '\u2694 Forja da Mira' : '\u{1F9EA} Mercador Finn';
  const entries = shopKind === 'gear'
    ? [...Object.keys(WEAPONS).filter((k) => k !== 'none').map((k) => ['weapon', k, WEAPONS[k]]),
       ...Object.keys(ARMORS).filter((k) => k !== 'none').map((k) => ['armor', k, ARMORS[k]])]
    : [['potion', 'potion', { name: 'Po\u00e7\u00e3o', desc: 'Cura 50 HP', price: 20 }],
       ['ether', 'ether', { name: '\u00c9ter', desc: '+20 MP', price: 15 }]];
  shopItemsEl.innerHTML = entries.map(([slot, key, v]) => {
    const owned = slot === 'weapon' ? inv.weapons.includes(key) : slot === 'armor' ? inv.armors.includes(key) : false;
    return `<div class="shop-row"><span>${v.name} <small>${v.desc}</small></span>
      <button ${owned || player.gold < v.price ? 'disabled' : ''} data-buy="${slot}:${key}">${owned ? 'Comprado' : v.price + ' gold'}</button></div>`;
  }).join('');
  shopItemsEl.querySelectorAll('button[data-buy]').forEach((b) => {
    b.onclick = () => {
      const [slot, key] = b.dataset.buy.split(':');
      if (slot === 'weapon' || slot === 'armor') {
        const v = slot === 'weapon' ? WEAPONS[key] : ARMORS[key];
        if (player.gold < v.price) return;
        player.gold -= v.price;
        if (slot === 'weapon') { inv.weapons.push(key); toast(`${v.name} comprada! Equipe no menu.`, 2400); }
        else { inv.armors.push(key); toast(`${v.name} comprada! Equipe no menu.`, 2400); }
      } else if (key === 'potion') {
        if (player.gold < 20) return;
        player.gold -= 20;
        inv.potion++;
        toast('Po\u00e7\u00e3o comprada!', 1600);
      } else {
        if (player.gold < 15) return;
        player.gold -= 15;
        inv.ether++;
        toast('\u00c9ter comprado!', 1600);
      }
      sfx.gold();
      updateHud();
      renderShop();
    };
  });
}
document.getElementById('shop-close').onclick = closeShop;

document.getElementById('btn-save').onclick = () => { saveGame(); toast('Jogo salvo!', 1600); };
document.getElementById('btn-mute').onclick = (e) => {
  muted = !muted;
  e.target.textContent = 'Som: ' + (muted ? 'OFF' : 'ON');
  if (rainSrc && rainGain) { try { rainGain.gain.value = muted ? 0 : 0.05; } catch (err) {} }
};
document.getElementById('btn-max').onclick = (e) => {
  const lvls = Math.max(0, 15 - player.level);
  if (lvls > 0) { player.pts += lvls * 3; player.level = 15; }
  player.xp = 0;
  player.gold += 900;
  player.hp = player.maxHp;
  player.mp = player.maxMp;
  player.en = player.maxEn;
  testFast = !testFast;
  e.target.textContent = testFast ? 'Teste: ON (Nv15 · veloz)' : 'Teste: Nível 15 + 900 gold';
  sfx.levelup();
  updateHud();
  renderMenu();
  toast(testFast ? 'Modo teste ATIVO: nivel 15, +900 gold e velocidade alta!' : 'Modo teste desligado.', 2400);
};
document.getElementById('btn-close').onclick = closeMenu;
document.getElementById('menu-x').onclick = closeMenu;

// ---------- Skills ----------
const SKILLS = [
  { id: 'fire', name: 'Bola de Fogo', mp: 8, minLvl: 1, desc: 'Dano mágico forte' },
  { id: 'heal', name: 'Cura', mp: 6, minLvl: 3, desc: 'Recupera 45% do HP' },
  { id: 'bolt', name: 'Relâmpago', mp: 12, minLvl: 5, desc: 'Dano elétrico brutal' },
  { id: 'ice', name: 'Lança de Gelo', mp: 10, minLvl: 7, desc: 'Estacas congelantes' },
  { id: 'storm', name: 'Tempestade', mp: 16, minLvl: 9, desc: 'Raios em série, dano brutal' },
];
function knownSkills() { return SKILLS.filter((s) => player.level >= s.minLvl); }

const ATTACKS = [
  { id: 'golpe', name: 'Golpe', en: 8, mult: 1.0, acc: 0.95, crit: 0.1, desc: 'Rápido e confiável' },
  { id: 'corte', name: 'Corte', en: 14, mult: 1.45, acc: 0.9, crit: 0.2, desc: 'Golpe cruzado forte' },
  { id: 'pesado', name: 'Ataque Pesado', en: 22, mult: 2.1, acc: 0.75, crit: 0.15, desc: 'Devastador, mas pode errar' },
];

// ---------- Battle ----------
const battleUi = document.getElementById('battle-ui');
const battleMsg = document.getElementById('battle-msg');
const actionsEl = document.getElementById('actions');
const submenuEl = document.getElementById('submenu');
const battle = {
  active: false, enemy: null, enemyModel: null,
  awaitingInput: false, submenu: null, subItems: null,
  worldReturn: null, monsterRef: null, enemyType: null, busy: false,
  poisonTurns: 0, poisonDmg: 0,
};

function setBattleMsg(t) { battleMsg.textContent = t; }

function setActionsEnabled(on) {
  actionsEl.querySelectorAll('button').forEach((b) => (b.disabled = !on));
}

async function startBattle(monsterRef) {
  if (battle.active || state !== 'world') return;
  battle.active = true;
  if (horseState && horseState.mounted) dismountHorse(true);
  battle.busy = true;
  const type = MONSTER_TYPES[monsterRef.type];
  state = 'battle';
  document.body.classList.add('battle');
  battle.monsterRef = monsterRef;
  battle.enemyType = monsterRef.type;
  battle.submenu = null;
  battle.poisonTurns = 0;
  battle.poisonDmg = 0;
  submenuEl.classList.add('hidden');
  battle.enemy = {
    name: type.name, hp: type.hp, maxHp: type.hp,
    atk: type.atk, def: type.def, xp: type.xp, gold: type.gold, boss: !!type.boss,
  };
  battle.worldReturn = playerModel.position.clone();

  await fadeOut(300);

  playerModel.position.set(ARENA.x - 4.5, 0, ARENA.z);
  playerModel.rotation.set(0, Math.PI / 2, 0);
  setGltfClip(playerModel, /idle/i);
  if (battle.enemyModel) scene.remove(battle.enemyModel);
  // v3.17: batalha espelha a variante do goblin que o dono viu no mundo (antes: random de novo)
  goblinVariantReq = monsterRef.model && monsterRef.model.userData.goblinVariant != null ? monsterRef.model.userData.goblinVariant : null;
  battle.enemyModel = MONSTER_FACTORIES[monsterRef.type](type.color);
  goblinVariantReq = null;
  battle.enemyModel.scale.setScalar(type.modelScale || 1);
  battle.enemyModel.position.set(ARENA.x + 4.5, 8, ARENA.z);
  battle.enemyModel.rotation.set(0, -Math.PI / 2, 0);
  battle.enemyModel.userData.battleSpot = new THREE.Vector3(ARENA.x + 4.5, 0, ARENA.z);
  battle.enemyModel.userData.awake = false;
  scene.add(battle.enemyModel);

  document.getElementById('enemy-name').textContent = type.name;
  hintEl.classList.add('hidden');
  camera.position.set(ARENA.x, 6.8, ARENA.z + 13.5);
  camLook.set(ARENA.x, 1.4, ARENA.z);
  updateEnemyBar();
  setActionsEnabled(false);
  battleUi.classList.remove('hidden');
  fadeIn(450);

  setBattleMsg(type.boss
    ? (battle.enemyType === 'kraken'
        ? 'As águas fervem... o Kraken do Lago emerge!'
        : 'O Guardião de Pedra desperta com um rugido ensurdecedor!')
    : `Um ${type.name} selvagem apareceu!`);
  sfx.hit();
  await sleep(450);
  await tween(0.4, (k) => { battle.enemyModel.position.y = 8 * (1 - k) * (1 - k); });
  battle.enemyModel.position.y = 0;
  spawnBurst(battle.enemyModel.position.clone().add(new THREE.Vector3(0, 0.4, 0)), {
    count: battle.enemyType === 'kraken' ? 40 : 22,
    color: battle.enemyType === 'kraken' ? 0x7ec8f2 : 0xaab4c8,
    speed: battle.enemyType === 'kraken' ? 5.5 : 4, size: 0.45, life: 0.6, gravity: 6,
  });
  addShake(0.5);
  await sleep(300);
  if (state === 'battle') await playerTurn();
}

function updateEnemyBar() {
  const e = battle.enemy;
  document.getElementById('ehp-fill').style.width = Math.max(0, e.hp / e.maxHp) * 100 + '%';
  document.getElementById('ehp-text').textContent = `${Math.max(0, Math.ceil(e.hp))}/${e.maxHp}`;
}

async function playerTurn() {
  if (battle.poisonTurns > 0) {
    battle.poisonTurns--;
    const pd = battle.poisonDmg;
    player.hp = Math.max(0, player.hp - pd);
    updateHud();
    setBattleMsg(`☠ O veneno queima suas veias! -${pd} HP`);
    popupAt(playerModel.position, '-' + pd, '#9fff4a');
    spawnBurst(playerModel.position.clone().add(new THREE.Vector3(0, 1.1, 0)), {
      count: 12, color: 0x9fff4a, speed: 2.6, size: 0.24, life: 0.55, gravity: 1.5,
    });
    sfx.hit();
    await sleep(750);
    if (player.hp <= 0) { await defeat(); return; }
  }
  battle.awaitingInput = true;
  battle.busy = false;
  setActionsEnabled(true);
  setBattleMsg('O que você vai fazer?');
}

let battleChipAt = 0;
function golemIdleAnim(model, t, awake = true) {
  const l = model.userData.limbs;
  if (l) {
    l.armL.rotation.x = Math.sin(t * 0.9) * 0.11;
    l.armR.rotation.x = Math.sin(t * 0.9 + 2.1) * 0.11;
    l.legL.rotation.x = Math.sin(t * 0.7) * 0.035;
    l.legR.rotation.x = -Math.sin(t * 0.7) * 0.035;
  }
  const core = model.userData.core;
  if (core) core.visible = awake;
  if (core && core.visible) core.scale.setScalar(1 + Math.sin(t * 3) * 0.14);
  const eye = model.userData.eye;
  if (eye) eye.scale.setScalar(awake ? 1 + Math.sin(t * 2.6) * 0.14 : 0.05);
  const hd = model.userData.head;
  if (hd) hd.rotation.y = 0.4 + Math.sin(t * 0.35) * 0.2;
  const bd = model.userData.body;
  if (bd) {
    const br = 1 + Math.sin(t * 1.6) * 0.015;
    bd.scale.set(1.05 * br, 1.15, 0.85 * br);
  }
}

function slimekingIdleAnim(model, t) {
  const b = model.userData.body;
  if (b) {
    const sq = 1 + Math.sin(t * 2.6) * 0.09;
    b.scale.set(1.15 * sq, 0.9 * (2 - sq), 1.15 * sq);
  }
  const cr = model.userData.crown;
  if (cr) cr.rotation.y = t * 0.6;
  const co = model.userData.core;
  if (co) co.scale.setScalar(1 + Math.sin(t * 3) * 0.12);
  const mo = model.userData.mouth;
  if (mo) mo.scale.y = 0.55 + Math.max(0, Math.sin(t * 1.3)) * 0.6;
  model.position.y = (state === 'world' ? terrainY(model.position.x, model.position.z) : 0)
    + Math.abs(Math.sin(t * 2.6)) * 0.06;
  (model.userData.drips || []).forEach((dp, i) => {
    dp.scale.y = 1.5 + Math.sin(t * 2.2 + i * 2) * 0.3;
  });
}

function spiderIdleAnim(model, t) {
  if (model.userData.gltfHolder) {
    const h = model.userData.gltfHolder;
    h.position.y = Math.sin(t * 1.7) * 0.1;
    h.rotation.y = Math.sin(t * 0.7) * 0.12;
    h.rotation.z = Math.sin(t * 1.1) * 0.03;
    return;
  }
  (model.userData.legs || []).forEach((lg, i) => {
    lg.rotation.y = lg.userData.baseY + Math.sin(t * 1.4 + i * 0.8) * 0.13;
    lg.rotation.z = lg.userData.baseZ + Math.sin(t * 1.9 + i * 1.3) * 0.1;
    const kn = lg.userData.knee;
    if (kn) {
      kn.rotation.z = kn.userData.baseZ + Math.sin(t * 1.9 + i * 1.3 + 0.9) * 0.2;
      const an = kn.userData.ankle;
      if (an) an.rotation.z = an.userData.baseZ + Math.sin(t * 1.9 + i * 1.3 + 1.7) * 0.16;
    }
  });
  const ab = model.userData.body;
  if (ab) {
    ab.position.y = 1.28 + Math.sin(t * 1.7) * 0.1;
    const puf = 1 + Math.sin(t * 1.7 + 0.6) * 0.035;
    ab.scale.set(1.12 * puf, 0.98 * (2 - puf), 1.32);
  }
  (model.userData.pedipalps || []).forEach((pp, i) => {
    pp.rotation.x = pp.userData.baseX + Math.sin(t * 3.1 + i * 2.4) * 0.22;
  });
  (model.userData.fangs || []).forEach((fg, i) => {
    fg.rotation.x = 0.55 + Math.max(0, Math.sin(t * 2.3 + i * Math.PI)) * 0.3;
  });
  const sk = model.userData.silk;
  if (sk) sk.scale.y = 1 + Math.sin(t * 2.6) * 0.2;
  const ed = model.userData.body && model.userData.body.userData.eggDrips;
  if (ed) ed.forEach((dp, i) => { dp.scale.y = 1.7 + Math.sin(t * 2.1 + i * 2.2) * 0.4; });
  const hd = model.userData.head;
  if (hd) {
    hd.rotation.y = Math.sin(t * 0.7) * 0.3;
    hd.position.y = 1.25 + Math.sin(t * 1.7 + 0.4) * 0.05;
  }
  const th = model.userData.thorax;
  if (th) th.position.y = 1.12 + Math.sin(t * 1.7 + 0.2) * 0.05;
}

function lichIdleAnim(model, t) {
  model.position.y = 0.18 + Math.sin(t * 1.4) * 0.16;
  model.rotation.z = Math.sin(t * 0.9) * 0.035;
  const orb = model.userData.orb;
  if (orb) {
    orb.scale.setScalar(1 + Math.sin(t * 2.6) * 0.18);
    orb.rotation.y = t * 1.2;
  }
  const st = model.userData.staff;
  if (st) st.rotation.z = -0.12 + Math.sin(t * 1.1) * 0.06;
  const sk = model.userData.skull;
  if (sk) {
    sk.rotation.y = Math.sin(t * 0.55) * 0.38;
    sk.rotation.z = Math.sin(t * 0.9) * 0.06;
  }
  const jaw = model.userData.jaw;
  if (jaw) jaw.position.y = -0.22 + Math.max(0, Math.sin(t * 1.7)) * 0.08;
  const au = model.userData.aura;
  if (au) au.material.opacity = 0.06 + Math.sin(t * 2.2) * 0.03;
}

function trollIdleAnim(model, t) {
  const l = model.userData.limbs;
  if (l) {
    l.armL.rotation.x = Math.sin(t * 0.8) * 0.13;
    l.armR.rotation.x = Math.sin(t * 0.8 + 2) * 0.13;
    l.legL.rotation.x = Math.sin(t * 0.8) * 0.06;
    l.legR.rotation.x = -Math.sin(t * 0.8) * 0.06;
  }
  model.position.y = Math.abs(Math.sin(t * 1.6)) * 0.04;
  const club = model.userData.club;
  if (club) club.rotation.x = (club.userData.baseX || 0.5) + Math.sin(t * 0.8 + 2) * 0.1;
  const bd = model.userData.body;
  if (bd) bd.scale.set(1.1 * (1 + Math.sin(t * 1.9) * 0.02), 1, 0.85);
  const hd = model.userData.head;
  if (hd) hd.rotation.z = Math.sin(t * 0.6) * 0.08;
  (model.userData.rocks || []).forEach((rk, i) => {
    rk.rotation.x = Math.sin(t * 0.9 + i) * 0.3;
  });
}

function updateBattleIdle() {
  if (!battle.enemyModel || !battle.enemy || battle.enemy.hp <= 0) return;
  const t = performance.now() * 0.001;
  const model = battle.enemyModel;
  const type = battle.enemyType;
  if (model.userData.gltfCur && /attack|roar/i.test(model.userData.gltfCur.name) && model.userData.gltfCur.action.paused) {
    setGltfClip(model, /idle/i);
  }
  if (!battle.busy && ['golem', 'kraken', 'slimeking', 'troll', 'lich', 'spider', 'dragon'].includes(type) && t > battleChipAt) {
    battleChipAt = t + rand(1.0, 2.4);
    const chipSpec = {
      golem: [new THREE.Vector3(rand(-1.2, 1.2), rand(1.5, 3), rand(-0.8, 0.8)), { count: 3, color: 0x8f8578, speed: 1.4, size: 0.24, life: 0.8, gravity: 5 }],
      kraken: [new THREE.Vector3(rand(-2.5, 2.5), 0.4, rand(-2.5, 2.5)), { count: 4, color: 0x6fb8e8, speed: 2, size: 0.3, life: 0.6, gravity: 6 }],
      slimeking: [new THREE.Vector3(rand(-1.4, 1.4), rand(0.4, 2), rand(-1.4, 1.4)), { count: 4, color: 0x7ee8a0, speed: 1.4, size: 0.26, life: 0.7, gravity: 4 }],
      troll: [new THREE.Vector3(rand(-1, 1), rand(2, 3.4), rand(-1, 0.6)), { count: 3, color: 0x9a958c, speed: 1.2, size: 0.22, life: 0.8, gravity: 5 }],
      lich: [new THREE.Vector3(rand(-1, 1), rand(0.6, 2.4), rand(-1, 1)), { count: 3, color: 0x66e8ff, speed: 0.8, size: 0.3, life: 1, gravity: -1.2 }],
      spider: [new THREE.Vector3(rand(-1.6, 1.6), rand(0.4, 1.6), rand(-1.6, 1.6)), { count: 3, color: 0x5a4a7a, speed: 1.2, size: 0.22, life: 0.8, gravity: 2 }],
      dragon: [new THREE.Vector3(rand(-1.5, 1.5), rand(2.4, 4.2), rand(-1.5, 1.5)), { count: 4, color: 0xff7a2a, speed: 1.2, size: 0.26, life: 0.9, gravity: -1.5 }],
    }[type];
    spawnBurst(model.position.clone().add(chipSpec[0]), chipSpec[1]);
  }
  if (!battle.busy) {
    if (type === 'slime') {
      const body = model.userData.body;
      if (body) {
        const sq = 1 + Math.sin(t * 3.2) * 0.1;
        body.scale.set(1.05 * sq, 0.72 * (2 - sq), 1.05 * sq);
      }
    } else if (type === 'bat') {
      const f = Math.sin(t * 14) * 0.6;
      if (model.userData.wings) {
        model.userData.wings[0].rotation.z = f;
        model.userData.wings[1].rotation.z = -f;
      }
      model.position.y = Math.abs(Math.sin(t * 2.2)) * 0.5;
    } else if (type === 'wolf') {
      if (model.userData.gltfHolder) {
        model.userData.gltfHolder.position.y = Math.sin(t * 2.2) * 0.06;
        model.userData.gltfHolder.rotation.z = Math.sin(t * 1.1) * 0.03;
        return;
      }
      if (model.userData.tail) model.userData.tail.rotation.x = Math.sin(t * 2.5) * 0.3 - 0.15;
      const legs = model.userData.legs;
      if (legs) legs.forEach((leg, i) => { leg.rotation.x = Math.sin(t * 3 + i * 1.6) * 0.05; });
    } else if (type === 'golem') {
      if (gltfActive(model)) {
        setGltfClip(model, /idle/i);
      } else {
        golemIdleAnim(model, t, model.userData.awake !== false);
        model.rotation.z = Math.sin(t * 0.7) * 0.03;
      }
    } else if (type === 'goblin') {
      const l = model.userData.limbs;
      if (l) {
        l.armL.rotation.x = Math.sin(t * 9) * 0.07;
        l.armR.rotation.x = -Math.sin(t * 9) * 0.07;
        l.legL.rotation.x = -Math.sin(t * 9) * 0.06;
        l.legR.rotation.x = Math.sin(t * 9) * 0.06;
      }
      model.position.y = Math.abs(Math.sin(t * 2.4)) * 0.03;
    } else if (type === 'wraith') {
      model.position.y = 0.35 + Math.sin(t * 1.7) * 0.18;
      if (model.userData.tail) {
        model.userData.tail.rotation.y = Math.sin(t * 2.2) * 0.35;
        model.userData.tail.scale.x = 1 + Math.sin(t * 3.1) * 0.12;
      }
      const l = model.userData.limbs;
      if (l) {
        l.armL.rotation.x = -0.4 + Math.sin(t * 1.9) * 0.12;
        l.armR.rotation.x = -0.4 + Math.sin(t * 1.9 + 2) * 0.12;
      }
    } else if (type === 'kraken') {
      const tents = model.userData.tentacles;
      if (tents) tents.forEach((tn, i) => {
        tn.root.rotation.x = Math.sin(t * 1.2 + i * 0.9) * 0.08;
        tn.segs.forEach((sg, j) => { sg.rotation.x = sg.userData.baseX + Math.sin(t * 1.8 + i * 1.3 + j * 0.8) * 0.05; });
      });
      const hd = model.userData.head;
      if (hd) hd.position.y = 1.42 + Math.sin(t * 1.5) * 0.07;
      (model.userData.ripples || []).forEach((rp) => {
        const k = (t * 0.4 + rp.userData.off) % 1;
        rp.scale.setScalar(0.5 + k * 3.1);
        rp.material.opacity = 0.42 * (1 - k);
      });
      model.position.y = 0;
    } else if (type === 'slimeking') {
      slimekingIdleAnim(model, t);
    } else if (type === 'spider') {
      spiderIdleAnim(model, t);
    } else if (type === 'lich') {
      lichIdleAnim(model, t);
    } else if (type === 'troll') {
      if (gltfActive(model)) setGltfClip(model, /idle/i);
      else trollIdleAnim(model, t);
    } else if (type === 'dragon') {
      if (model.userData.gltfHolder) {
        model.userData.gltfHolder.position.y = Math.sin(t * 1.6) * 0.1;
        model.userData.gltfHolder.rotation.x = Math.sin(t * 1.1) * 0.02;
      }
      if (model.userData.wings) {
        const f = Math.sin(t * 2.2) * 0.3;
        model.userData.wings[0].rotation.z = 0.12 + f;
        model.userData.wings[1].rotation.z = -0.12 - f;
      }
      if (model.userData.tail) model.userData.tail.rotation.y = Math.sin(t * 1.4) * 0.22;
    }
  }
  if (battle.awaitingInput) {
    humanIdle(playerModel, t, 1.3);
  }
}

function humanIdle(model, t, amp = 1) {
  const l = model.userData.limbs;
  if (l) {
    const s = Math.sin(t * 2.1) * 0.05 * amp;
    l.armL.rotation.x = s;
    l.armR.rotation.x = -s;
  }
  const body = model.userData.bodyMesh;
  if (body) {
    const br = 1 + Math.sin(t * 2.4) * 0.018 * amp;
    body.scale.set(br, 1, 1);
  }
  const head = model.userData.headMesh;
  if (head) head.position.y = 1.35 + Math.sin(t * 1.7) * 0.016 * amp;
}

function openSubmenu(kind) {
  battle.submenu = kind;
  battle.subItems = [];
  submenuEl.innerHTML = '';
  if (kind === 'attack') {
    ATTACKS.forEach((a) => {
      const b = document.createElement('button');
      b.innerHTML = `${a.name} <small>${a.en} Energia · ${a.desc}</small>`;
      b.disabled = player.en < a.en;
      b.onclick = () => { closeSubmenu(); useAttack(a); };
      submenuEl.appendChild(b);
      battle.subItems.push(b);
    });
  } else if (kind === 'skill') {
    const skills = knownSkills();
    if (!skills.length) {
      const b = document.createElement('button');
      b.innerHTML = 'Nenhuma habilidade aprendida';
      b.disabled = true;
      submenuEl.appendChild(b);
    }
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
  const back = document.createElement('button');
  back.className = 'back-btn';
  back.innerHTML = '◀ Voltar';
  back.onclick = () => { closeSubmenu(); setActionsEnabled(true); };
  submenuEl.appendChild(back);
  battle.subItems.push(back);
  submenuEl.classList.remove('hidden');
  actionsEl.classList.add('hidden');
  sfx.select();
}
function closeSubmenu() {
  battle.submenu = null;
  battle.subItems = null;
  submenuEl.classList.add('hidden');
  actionsEl.classList.remove('hidden');
}

async function advance(model, targetPos, dist, hop = 0.5) {
  const start = model.position.clone();
  const dir = targetPos.clone().sub(start).setY(0).normalize();
  await tween(0.2, (k) => {
    model.position.copy(start).addScaledVector(dir, dist * easeInOut(k));
    model.position.y = start.y + Math.sin(k * Math.PI) * hop;
  });
}

async function retreat(model, start, dist, hop = 0.3) {
  const cur = model.position.clone();
  const dir = start.clone().sub(cur).setY(0).normalize();
  await tween(0.26, (k) => {
    model.position.copy(cur).addScaledVector(dir, dist * easeInOut(k));
    model.position.y = start.y + Math.sin(k * Math.PI) * hop;
  });
  model.position.copy(start);
}

async function lunge(model, targetPos, dist, hop = 0.5) {
  const start = model.position.clone();
  await advance(model, targetPos, dist, hop);
  await retreat(model, start, dist, hop * 0.6);
}

function flashModel(model, color = 0xff2222) {
  const mats = new Map();
  model.traverse((o) => {
    if (o.isMesh && o.material && o.material.emissive && !mats.has(o.material)) {
      mats.set(o.material, [o.material.emissive.getHex(), o.material.emissiveIntensity]);
      o.material.emissive.setHex(color);
      o.material.emissiveIntensity = 0.9;
    }
  });
  setTimeout(() => mats.forEach(([c, i], m) => { m.emissive.setHex(c); m.emissiveIntensity = i; }), 180);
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

async function useAttack(a) {
  battle.awaitingInput = false;
  setActionsEnabled(false);
  player.en = Math.max(0, player.en - a.en);
  updateHud();
  const armR = playerModel.userData.limbs ? playerModel.userData.limbs.armR : null;
  const start = playerModel.position.clone();
  const dir = battle.enemyModel.position.clone().sub(start).setY(0).normalize();
  // desembainha a espada das costas para a mao
  const meleeSword = playerModel.userData.swordBack;
  const meleeBack = playerModel.userData.swordBackTransform;
  const meleeHand = gltfBone(playerModel, 'Hand_R');
  let meleeBackPos = null, meleeBackRot = null;
  if (meleeSword && meleeBack && meleeHand) {
    meleeBackPos = meleeSword.position.clone();
    meleeBackRot = meleeSword.rotation.clone();
    meleeHand.add(meleeSword);
    meleeSword.position.set(0.02, -0.02, 0.08);
    // lamea PRA FRENTE: rotacao X positiva gira a lamea (+Y) na direcao +Z (frente do golpe)
    meleeSword.rotation.set(1.35, 0, 0.1);
  }
  setBattleMsg(`Você prepara ${a.name}...`);
  const poseBones = await castPose(playerModel, { UpperArm_R: { x: -2.2 }, LowerArm_R: { x: -0.5 } });
  if (!poseBones) await tween(0.18, (k) => { if (armR) armR.rotation.x = -2.4 * easeOut(k); });
  setBattleMsg(`Você usa ${a.name}!`);
  // antecipacao: recua o braco/corpo antes de golpear (movimento fluido, nao robotico)
  await tween(0.13, (k) => {
    if (poseBones) for (const pb of poseBones) {
      const tgt = pb.bone.name.indexOf('Upper') === 0 ? -2.65 : -0.85;
      pb.bone.rotation.x = pb.to.x + (tgt - pb.to.x) * easeOut(k);
    } else if (armR) armR.rotation.x = -2.4 - 0.25 * easeOut(k);
  });
  await tween(0.2, (k) => {
    playerModel.position.copy(start).addScaledVector(dir, 3.6 * easeInOut(k));
    playerModel.position.y = Math.sin(k * Math.PI) * 0.5;
  });
  // golpe: acelera no fim (easeIn) com overshoot e assentada suave
  await tween(0.17, (k) => {
    const s = Math.min(1, k / 0.72);
    const e = s * s; // easeIn cubico-ish
    const over = Math.max(0, (k - 0.72) / 0.28);
    if (armR) armR.rotation.x = -2.65 + 3.45 * e - over * 0.15;
    if (poseBones) for (const pb of poseBones) {
      const tgt = pb.bone.name.indexOf('Upper') === 0 ? 0.8 : 0.45;
      pb.bone.rotation.x = pb.to.x + (tgt - pb.to.x) * e - over * 0.15;
    }
  });
  const hitPos = battle.enemyModel.position.clone().add(new THREE.Vector3(0, 1.4, 0));
  slashArc(hitPos, a.id === 'pesado' ? 0xffd28a : 0xfff3c8, a.id === 'pesado' ? 2.1 : 1.7);
  if (a.id === 'corte') {
    await sleep(90);
    slashArc(hitPos.clone().add(new THREE.Vector3(0, 0.3, 0)), 0xc8e8ff, 1.5);
  }
  if (a.id === 'pesado') {
    await sleep(90);
    slashArc(hitPos.clone().add(new THREE.Vector3(0, 0.35, 0)), 0xff8844, 2.4);
    const footPos = battle.enemyModel.position.clone().add(new THREE.Vector3(0, 0.12, 0));
    const shock = new THREE.Mesh(
      new THREE.RingGeometry(0.5, 0.9, 30),
      new THREE.MeshBasicMaterial({ color: 0xffbb55, transparent: true, opacity: 0.85, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    shock.rotation.x = -Math.PI / 2;
    shock.position.copy(footPos);
    scene.add(shock);
    tween(0.45, (k) => {
      shock.scale.setScalar(1 + k * 5);
      shock.material.opacity = 0.85 * (1 - k);
    }).then(() => scene.remove(shock));
    spawnBurst(footPos.clone().add(new THREE.Vector3(0, 0.3, 0)), {
      count: 16, color: 0x9a9084, speed: 4.5, size: 0.3, life: 0.55, gravity: 7,
    });
    addShake(0.55);
  }
  if (Math.random() > a.acc) {
    popupAt(hitPos, 'ERROU!', '#dfe6f2');
    setBattleMsg('Você errou o golpe!');
    beep(220, 0.1, 'sine', 0.04, -100);
  } else {
    const crit = Math.random() < a.crit;
    const dmg = Math.round(calcDamage(effAtk(), battle.enemy.def, a.mult) * (crit ? 1.6 : 1));
    battle.enemy.hp -= dmg;
    sfx[crit ? 'crit' : 'hit']();
    flashModel(battle.enemyModel);
    shakeModel(battle.enemyModel);
    spawnBurst(hitPos, { count: 18, color: 0xffe9a8, speed: 4.5, size: 0.26, life: 0.45, gravity: 6 });
    if (a.id === 'pesado') addShake(0.4);
    popupAt(battle.enemyModel.position, (crit ? 'CRIT! ' : '') + '-' + dmg, crit ? '#ffd76a' : '#ff7a6b');
    updateEnemyBar();
  }
  await sleep(180);
  await tween(0.26, (k) => {
    playerModel.position.copy(start).addScaledVector(dir, 3.6 * (1 - easeInOut(k)));
    playerModel.position.y = Math.sin(k * Math.PI) * 0.35;
  });
  playerModel.position.copy(start);
  await tween(0.3, (k) => { if (armR) armR.rotation.x = 0.6 * (1 - k); });
  if (poseBones) await castRestore(playerModel, poseBones);
  if (meleeSword && meleeBack && meleeBackPos) {
    meleeBack.parent.add(meleeSword);
    meleeSword.position.copy(meleeBackPos);
    meleeSword.rotation.copy(meleeBackRot);
  }
  await sleep(280);
  await afterPlayerAction();
}

async function doMeditate() {
  battle.awaitingInput = false;
  setActionsEnabled(false);
  const amount = Math.max(1, Math.round(player.maxMp * 0.4));
  player.mp = Math.min(player.maxMp, player.mp + amount);
  sfx.heal();
  spawnBurst(playerModel.position.clone().add(new THREE.Vector3(0, 1.1, 0)), {
    count: 26, color: 0x7db4ff, speed: 1.6, size: 0.3, life: 1.0, gravity: -2.5,
  });
  popupAt(playerModel.position, `+${amount} MP`, '#7db4ff');
  setBattleMsg('Você medita, restaurando sua mana...');
  updateHud();
  await sleep(1200);
  await afterPlayerAction();
}

function makeBoltMesh() {
  const g = new THREE.Group();
  const m = new THREE.MeshBasicMaterial({
    color: 0x9fd0ff, transparent: true, opacity: 0.95,
    blending: THREE.AdditiveBlending, depthWrite: false,
  });
  let y = 6.4;
  for (let i = 0; i < 5; i++) {
    const seg = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.35, 0.1), m);
    seg.position.set(rand(-0.35, 0.35), y, rand(-0.35, 0.35));
    seg.rotation.z = rand(-0.4, 0.4);
    g.add(seg);
    y -= 1.3;
  }
  return g;
}

// Pool de PointLights pros FX de batalha: criar luz nova em tempo real
// recompila shaders e congela o frame (o "travao" da bola de fogo). Com o
// pool, as luzes ja existem na cena e so trocamos cor/intensidade.
const fxLights = [0, 1].map(() => { const l = new THREE.PointLight(0xffffff, 0, 24); scene.add(l); return l; });
let fxLightIdx = 0;
function takeFxLight(color, intensity, dist) {
  const l = fxLights[fxLightIdx++ % 2];
  l.color.setHex(color); l.intensity = intensity; l.distance = dist;
  return l;
}

async function castFireball() {
  const castBones = await castPose(playerModel, { UpperArm_R: { x: -1.45, z: -0.25 }, LowerArm_R: { x: -0.35 } });
  const castHand = gltfBone(playerModel, 'Hand_R');
  const from = castHand
    ? castHand.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, 0.1, 0))
    : playerModel.position.clone().add(new THREE.Vector3(0.6, 1.5, 0.6));
  const to = battle.enemyModel.position.clone().add(new THREE.Vector3(0, 1.7, 0));
  const orb = new THREE.Mesh(
    new THREE.SphereGeometry(0.22, 14, 12),
    new THREE.MeshBasicMaterial({
      color: 0xff8833, transparent: true, opacity: 0.95,
      blending: THREE.AdditiveBlending, depthWrite: false,
    })
  );
  const halo = new THREE.Mesh(
    new THREE.SphereGeometry(0.4, 14, 12),
    new THREE.MeshBasicMaterial({
      color: 0xff4400, transparent: true, opacity: 0.4,
      blending: THREE.AdditiveBlending, depthWrite: false,
    })
  );
  orb.add(halo);
  const light = takeFxLight(0xff6622, 0, 22);
  scene.add(orb);
  sfx.fire();
  await tween(0.5, (k) => {
    orb.position.copy(from);
    orb.scale.setScalar(0.15 + k * 1.2);
    light.intensity = k * 24;
    light.position.copy(orb.position);
    if (Math.random() < 0.7) {
      spawnBurst(orb.position, { count: 2, color: 0xff7722, speed: 1.4, size: 0.3, life: 0.4, gravity: -1 });
    }
  });
  const ctrl = from.clone().lerp(to, 0.5).add(new THREE.Vector3(0, 2.4, 0));
  await tween(0.42, (k) => {
    const a = from.clone().lerp(ctrl, k);
    const b = ctrl.clone().lerp(to, k);
    orb.position.copy(a.lerp(b, k));
    light.position.copy(orb.position);
    spawnBurst(orb.position, { count: 3, color: 0xff6622, speed: 1.1, size: 0.34, life: 0.5, gravity: -0.5 });
  });
  scene.remove(orb);
  spawnBurst(to, { count: 60, color: 0xff8833, speed: 8, size: 0.5, life: 0.75, gravity: 5 });
  spawnBurst(to, { count: 25, color: 0xffdd66, speed: 4.5, size: 0.38, life: 0.55, gravity: 3 });
  spawnBurst(to, { count: 14, color: 0x666666, speed: 2, size: 0.5, life: 1.0, gravity: -2 });
  const pillar = new THREE.Mesh(
    new THREE.ConeGeometry(0.7, 2.2, 10),
    new THREE.MeshBasicMaterial({ color: 0xff9933, transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false })
  );
  pillar.position.set(to.x, 1.1, to.z);
  scene.add(pillar);
  tween(0.5, (k) => {
    pillar.scale.set(1 + k * 0.6, 1 - k * 0.55, 1 + k * 0.6);
    pillar.material.opacity = 0.75 * (1 - k);
  }).then(() => scene.remove(pillar));
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.25, 0.5, 32),
    new THREE.MeshBasicMaterial({
      color: 0xffbb55, transparent: true, opacity: 0.85, side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending, depthWrite: false,
    })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(to.x, 0.12, to.z);
  scene.add(ring);
  tween(0.5, (k) => {
    ring.scale.setScalar(1 + k * 10);
    ring.material.opacity = 0.85 * (1 - k);
  }).then(() => scene.remove(ring));
  light.position.copy(to);
  light.intensity = 70;
  tween(0.55, (k) => (light.intensity = 70 * (1 - k))).then(() => (light.intensity = 0));
  addShake(1.0);
  sfx.crit();
  const dmg = calcDamage(effAtk() + 4, battle.enemy.def, 1.6);
  battle.enemy.hp -= dmg;
  flashModel(battle.enemyModel, 0xff5522);
  shakeModel(battle.enemyModel);
  popupAt(battle.enemyModel.position, '-' + dmg, '#ff9a4a');
  updateEnemyBar();
  await sleep(750);
  if (castBones) await castRestore(playerModel, castBones);
}

async function castBolt() {
  const castBones = await castPose(playerModel, { UpperArm_R: { x: -2.6 } });
  const to = battle.enemyModel.position.clone().add(new THREE.Vector3(0, 1.5, 0));
  const light = takeFxLight(0x88bbff, 0, 26);
  light.position.set(to.x, 4, to.z);
  sfx.crit();
  // 4 raios de verdade, em posicoes variadas ao redor do inimigo
  for (let b = 0; b < 4; b++) {
    const bx = to.x + rand(-1.1, 1.1), bz = to.z + rand(-1.1, 1.1);
    const bolt = makeBoltMesh();
    bolt.position.set(bx, 0.4, bz);
    scene.add(bolt);
    for (let f = 0; f < 3; f++) {
      bolt.visible = f % 2 === 0;
      light.intensity = f % 2 ? 25 : 60;
      addShake(0.28);
      await sleep(55);
    }
    bolt.visible = true;
    spawnBurst(new THREE.Vector3(bx, 1, bz), { count: 16, color: 0x88bbff, speed: 5, size: 0.3, life: 0.4, gravity: 2 });
    addShake(0.35);
    await sleep(70);
    scene.remove(bolt);
  }
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.3, 0.55, 30),
    new THREE.MeshBasicMaterial({
      color: 0x9fc8ff, transparent: true, opacity: 0.85, side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending, depthWrite: false,
    })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(to.x, 0.12, to.z);
  scene.add(ring);
  tween(0.5, (k) => {
    ring.scale.setScalar(1 + k * 7);
    ring.material.opacity = 0.85 * (1 - k);
  }).then(() => scene.remove(ring));
  spawnBurst(new THREE.Vector3(to.x, 0.4, to.z), { count: 20, color: 0xbfdcff, speed: 5, size: 0.28, life: 0.5, gravity: 5 });
  const dmg = calcDamage(effAtk() + 5, battle.enemy.def, 2.4);
  battle.enemy.hp -= dmg;
  flashModel(battle.enemyModel, 0x77aaff);
  shakeModel(battle.enemyModel);
  popupAt(battle.enemyModel.position, '-' + dmg, '#7db4ff');
  updateEnemyBar();
  addShake(0.5);
  await tween(0.4, (k) => (light.intensity = 55 * (1 - k)));
  light.intensity = 0;
  await sleep(500);
  if (castBones) await castRestore(playerModel, castBones);
}

async function castIce() {
  const e = battle.enemy;
  const castBones = await castPose(playerModel, { UpperArm_R: { x: -1.55 } });
  setBattleMsg('Estacas de gelo despencam sobre o inimigo!');
  const to = battle.enemyModel.position;
  for (let i = 0; i < 7; i++) {
    const shard = new THREE.Mesh(
      new THREE.ConeGeometry(0.34, 1.6, 6),
      new THREE.MeshStandardMaterial({ color: 0xbfe8ff, emissive: 0x66c8ff, emissiveIntensity: 0.6, roughness: 0.2 })
    );
    const tx = to.x + rand(-1.3, 1.3), tz = to.z + rand(-1.3, 1.3);
    shard.position.set(tx, 6, tz);
    shard.rotation.z = rand(-0.2, 0.2);
    scene.add(shard);
    sfx.fire();
    await tween(0.13, (k) => { shard.position.y = 6 * (1 - k) + 0.4 * k; });
    scene.remove(shard);
    spawnBurst(new THREE.Vector3(tx, 1, tz), { count: 18, color: 0xbfe8ff, speed: 4, size: 0.32, life: 0.5, gravity: 5 });
    addShake(0.4);
  }
  const dmg = Math.round(calcDamage(effAtk() + 3, e.def, 1.9));
  e.hp -= dmg;
  flashModel(battle.enemyModel, 0x88ddff);
  shakeModel(battle.enemyModel);
  popupAt(battle.enemyModel.position, '-' + dmg, '#9fe8ff');
  updateEnemyBar();
  addShake(0.6);
  sfx.crit();
  await sleep(500);
  if (castBones) await castRestore(playerModel, castBones);
}

async function castStorm() {
  const castBones = await castPose(playerModel, { UpperArm_R: { x: -2.6 }, UpperArm_L: { x: -2.6 } });
  setBattleMsg('Uma tempestade de raios cai do céu!');
  const to = battle.enemyModel.position;
  const light = takeFxLight(0xaaddff, 70, 30);
  light.position.set(to.x, 6, to.z);
  for (let i = 0; i < 9; i++) {
    const bolt = makeBoltMesh();
    bolt.position.set(to.x + rand(-1.7, 1.7), 0.4, to.z + rand(-1.7, 1.7));
    scene.add(bolt);
    spawnBurst(bolt.position.clone().setY(1), { count: 14, color: 0xaaddff, speed: 5, size: 0.3, life: 0.4, gravity: 2 });
    addShake(0.4);
    sfx.crit();
    await sleep(80);
    scene.remove(bolt);
  }
  const dmg = Math.round(calcDamage(effAtk() + 5, battle.enemy.def, 2.5));
  battle.enemy.hp -= dmg;
  flashModel(battle.enemyModel, 0x77aaff);
  shakeModel(battle.enemyModel);
  popupAt(battle.enemyModel.position, '-' + dmg, '#7db4ff');
  updateEnemyBar();
  addShake(0.7);
  await tween(0.4, (k) => (light.intensity = 70 * (1 - k)));
  light.intensity = 0;
  await sleep(500);
  if (castBones) await castRestore(playerModel, castBones);
}

async function useSkill(s) {
  battle.awaitingInput = false;
  setActionsEnabled(false);
  player.mp -= s.mp;
  updateHud();
  if (s.id === 'heal') {
    const amount = Math.round(player.maxHp * 0.45);
    player.hp = Math.min(player.maxHp, player.hp + amount);
    const castBones = await castPose(playerModel, { UpperArm_R: { x: -0.95, z: 0.85 }, LowerArm_R: { x: -1.45 } });
    const chestB = gltfBone(playerModel, 'Chest');
    const glowPos = chestB
      ? chestB.getWorldPosition(new THREE.Vector3())
      : playerModel.position.clone().add(new THREE.Vector3(0, 1.2, 0));
    sfx.heal();
    const glow = new THREE.Mesh(
      new THREE.SphereGeometry(0.32, 12, 10),
      new THREE.MeshBasicMaterial({ color: 0x66ff8a, transparent: true, opacity: 0.65, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    const glowLight = takeFxLight(0x50ff70, 0, 10);
    glow.position.copy(glowPos);
    glowLight.position.copy(glowPos).add(new THREE.Vector3(0, 0.2, 0));
    scene.add(glow, glowLight);
    tween(0.9, (k) => {
      glow.scale.setScalar(0.6 + Math.sin(k * Math.PI) * 0.9);
      glow.material.opacity = 0.65 * Math.sin(k * Math.PI);
      glowLight.intensity = Math.sin(k * Math.PI) * 14;
    }).then(() => { scene.remove(glow); glowLight.intensity = 0; });
    spawnBurst(playerModel.position.clone().add(new THREE.Vector3(0, 1.1, 0)), {
      count: 26, color: 0x7dff9b, speed: 1.8, size: 0.3, life: 1.0, gravity: -2.5,
    });
    popupAt(playerModel.position, '+' + amount, '#7dff9b');
    setBattleMsg(`Você usou ${s.name}! Recuperou ${amount} HP.`);
    updateHud();
    if (castBones) await castRestore(playerModel, castBones);
    await sleep(900);
  } else {
    if (s.id === 'fire') await castFireball();
    else if (s.id === 'ice') await castIce();
    else if (s.id === 'storm') await castStorm();
    else await castBolt();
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

async function returnToSpot(hop = 0.25) {
  const model = battle.enemyModel;
  const spot = model.userData.battleSpot;
  if (!spot) return;
  const d = model.position.distanceTo(spot);
  if (d > 0.05) await retreat(model, spot.clone(), d, hop);
}

async function dragonBreath() {
  const e = battle.enemy;
  setBattleMsg('O Dragão Negro inspira fundo e lança uma baforada de fogo!');
  const m = battle.enemyModel;
  const mouth = m.position.clone().add(new THREE.Vector3(0, 2.6, 1.5));
  await tween(0.45, (k) => { m.rotation.x = -0.15 * Math.sin(k * Math.PI); });
  sfx.fire();
  const target = playerModel.position.clone().add(new THREE.Vector3(0, 1.2, 0));
  for (let i = 0; i < 7; i++) {
    const p = mouth.clone().lerp(target, (i + 1) / 7);
    spawnBurst(p, { count: 14, color: i % 2 ? 0xff8a2a : 0xffb040, speed: 2.6, size: 0.42, life: 0.5, gravity: -3 });
    await sleep(70);
  }
  const dmg = Math.round(calcDamage(e.atk, effDef(), 1.25));
  hurtPlayer(dmg);
  sfx.crit();
  spawnBurst(target, { count: 30, color: 0xff7a2a, speed: 6, size: 0.42, life: 0.6, gravity: 2 });
  addShake(0.9);
  popupAt(playerModel.position, '-' + dmg, '#ff7a2a');
  await sleep(500);
}

async function dragonTail() {
  const e = battle.enemy;
  setBattleMsg('O Dragão gira e chicoteia com a cauda espinhosa!');
  const m = battle.enemyModel;
  await tween(0.3, (k) => { m.rotation.y = easeOut(k) * 0.9; });
  await tween(0.18, (k) => { m.rotation.y = 0.9 - 1.8 * easeOut(k); });
  const hit = playerModel.position.clone().add(new THREE.Vector3(0, 1.2, 0));
  slashArc(hit, 0xffc46b, 2.2);
  const dmg = Math.round(calcDamage(e.atk, effDef(), 1.1));
  hurtPlayer(dmg);
  sfx.hit();
  spawnBurst(hit, { count: 24, color: 0xffc46b, speed: 5, size: 0.36, life: 0.5, gravity: 6 });
  addShake(0.7);
  popupAt(playerModel.position, '-' + dmg, '#ffb35a');
  await tween(0.4, (k) => { m.rotation.y = -0.9 * (1 - k); });
  await sleep(450);
}

async function dragonSwoop() {
  const e = battle.enemy;
  setBattleMsg('O Dragão alça voo e mergulha sobre você!');
  const m = battle.enemyModel;
  const base = m.position.clone();
  const target = playerModel.position.clone();
  target.y = 0;
  await tween(0.55, (k) => {
    m.position.y = base.y + easeInOut(k) * 4.4;
    m.rotation.x = -0.25 * easeInOut(k);
  });
  sfx.fire();
  await advance(m, target, 2.4, 0);
  const hit = playerModel.position.clone().add(new THREE.Vector3(0, 1.3, 0));
  const dmg = Math.round(calcDamage(e.atk, effDef(), 1.4));
  hurtPlayer(dmg);
  sfx.crit();
  spawnBurst(hit, { count: 34, color: 0xff6a2a, speed: 6.5, size: 0.45, life: 0.6, gravity: 4 });
  slashArc(hit, 0xffd28a, 2.6);
  addShake(1.1);
  popupAt(playerModel.position, '-' + dmg, '#ff7a2a');
  await returnToSpot(0.3);
  await tween(0.35, (k) => { m.rotation.x = -0.25 * (1 - k); });
  await sleep(450);
}

async function golemPunch() {
  const e = battle.enemy;
  setBattleMsg('O Guardião ergue o punho de pedra!');
  const m = battle.enemyModel;
  // pose MANUAL (sem clipe Attack): o osso obedece o tween, entao o soco
  // acontece EXATAMENTE junto com o dano (fim da dessincronia do clipe)
  const wind = await castPose(m, { Arm_R: { x: -2.2, z: -0.3 }, Spine: { x: -0.18 } });
  await sleep(140); // antecipacao legivel
  await advance(m, playerModel.position, 3.8, 0.25);
  const armB = gltfBone(m, 'Arm_R');
  const swingFrom = armB ? armB.rotation.x : -2.2;
  await tween(0.09, (k) => { if (armB) armB.rotation.x = swingFrom + (0.7 - swingFrom) * easeOut(k); });
  const hit = playerModel.position.clone().add(new THREE.Vector3(0, 1.4, 0));
  const dmg = Math.round(calcDamage(e.atk, effDef(), 1.25));
  hurtPlayer(dmg);
  sfx.crit();
  spawnBurst(hit, { count: 24, color: 0xb0a898, speed: 5.5, size: 0.4, life: 0.5, gravity: 7 });
  addShake(0.9);
  popupAt(playerModel.position, '-' + dmg, '#ffb35a');
  if (armB) await tween(0.3, (k) => { armB.rotation.x = 0.7 * (1 - k); });
  if (wind) await castRestore(m, wind);
  else setGltfClip(m, /idle/i);
  await returnToSpot();
  await sleep(450);
}

async function golemThrow() {
  const e = battle.enemy;
  setBattleMsg('O Guardião ergue o braço... uma pedra se FORMA na mão dele!');
  const model = battle.enemyModel;
  // v3.15 (pedido do dono): ergue o braco DIREITO devagar, a pedra se FORMA PRESA NA MAO
  // (segue o osso por frame = sincronizacao perfeita) com graos cinzas subindo do chao.
  const specs = { Arm_R: { x: -2.7, z: -0.3 }, Forearm_R: { x: -0.4 }, Spine: { x: -0.18 } };
  const windup = [];
  for (const name of Object.keys(specs)) {
    const b = gltfBone(model, name);
    if (!b) continue;
    const to = specs[name];
    windup.push({ bone: b, from: b.rotation.clone(), to });
  }
  if (model.userData.gltfCur) { model.userData.gltfCur.action.fadeOut(0.12); model.userData.gltfCur = null; await sleep(140); }
  await tween(0.75, (k) => {
    const kk = easeInOut(k);
    for (const pb of windup) {
      pb.bone.rotation.x = pb.from.x + ((pb.to.x || 0) - pb.from.x) * kk;
      pb.bone.rotation.y = pb.from.y + ((pb.to.y || 0) - pb.from.y) * kk;
      pb.bone.rotation.z = pb.from.z + ((pb.to.z || 0) - pb.from.z) * kk;
    }
  });
  const hand = gltfBone(model, 'Hand_R');
  const handPos = () => (hand ? hand.getWorldPosition(new THREE.Vector3()) : model.position.clone().add(new THREE.Vector3(1.2, 4.4, 0.2)));
  const rockM = new THREE.MeshLambertMaterial({ color: 0x8f8578, flatShading: true });
  const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.55, 0), rockM);
  rock.castShadow = true;
  rock.position.copy(handPos());
  rock.scale.setScalar(0.06);
  scene.add(rock);
  // graos cinzas sobem DO CHAO e convergem pra mao (feed visual da formacao)
  const gritM = new THREE.MeshBasicMaterial({ color: 0x9a958c, transparent: true, opacity: 0.95 });
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2 + Math.random() * 0.5;
    const rr = 2.2 + Math.random() * 1.6;
    const gp = new THREE.Mesh(new THREE.DodecahedronGeometry(0.1 + Math.random() * 0.08, 0), gritM);
    gp.position.set(model.position.x + Math.cos(a) * rr, 0.12, model.position.z + Math.sin(a) * rr);
    scene.add(gp);
    const from = gp.position.clone();
    sleep(i * 0.05).then(async () => {
      await tween(0.85, (k) => {
        gp.position.lerpVectors(from, handPos(), easeInOut(k));
        gp.position.y += Math.sin(k * Math.PI) * 0.5;
        gp.rotation.x += 0.15;
      });
      scene.remove(gp);
    });
  }
  sfx.select();
  // pedra CRESCE GRUDADA NA MAO (nunca se separa do braco)
  await tween(1.15, (k) => {
    const kk = easeInOut(k);
    rock.position.copy(handPos());
    rock.scale.setScalar(0.06 + kk * 0.94);
    rock.rotation.set(kk * 1.2, kk * 1.8, 0);
  });
  await sleep(200); // pausa de mira: leitura do arremesso antes do swing
  // swing: a pedra continua GRUDADA na mao ate soltar a 70% do movimento
  const armB = gltfBone(model, 'Arm_R');
  const swingFrom = armB ? armB.rotation.x : -2.7;
  const to = playerModel.position.clone().add(new THREE.Vector3(0, 1.2, 0));
  await new Promise((done) => {
    let released = false;
    tween(0.6, (k) => {
      if (armB) armB.rotation.x = swingFrom + (0.75 - swingFrom) * easeOut(k);
      if (!released && k >= 0.7) {
        released = true;
        const arcFrom = rock.position.clone();
        const ctrl = arcFrom.clone().lerp(to, 0.5).add(new THREE.Vector3(0, 3.4, 0));
        tween(0.75, (k2) => {
          const a = arcFrom.clone().lerp(ctrl, k2);
          const b = ctrl.clone().lerp(to, k2);
          rock.position.copy(a.lerp(b, k2));
          rock.rotation.x += 0.2;
          rock.rotation.z += 0.12;
        }).then(done);
      } else if (!released) rock.position.copy(handPos());
    });
  });
  scene.remove(rock);
  const ground = playerModel.position.clone().add(new THREE.Vector3(0, 0.3, 0));
  spawnBurst(ground, { count: 34, color: 0x9a9084, speed: 6.5, size: 0.45, life: 0.65, gravity: 8 });
  spawnBurst(ground, { count: 14, color: 0x6a6156, speed: 3.4, size: 0.3, life: 0.9, gravity: 9 });
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.25, 0.5, 28),
    new THREE.MeshBasicMaterial({
      color: 0xcabfa8, transparent: true, opacity: 0.8, side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending, depthWrite: false,
    })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(ground.x, 0.12, ground.z);
  scene.add(ring);
  tween(0.45, (k) => {
    ring.scale.setScalar(1 + k * 8);
    ring.material.opacity = 0.8 * (1 - k);
  }).then(() => scene.remove(ring));
  addShake(1.1);
  sfx.crit();
  const dmg = Math.round(calcDamage(e.atk, effDef(), 1.2));
  hurtPlayer(dmg);
  popupAt(playerModel.position, '-' + dmg, '#ffb35a');
  if (windup) await castRestore(model, windup);
  else setGltfClip(model, /idle/i);
  await sleep(550);
}

async function golemCrystal() {
  const e = battle.enemy;
  setBattleMsg('O Guardião ergue os braços... cristais convergem!');
  const model = battle.enemyModel;
  const poseBones = await castPose(model, {
    Arm_R: { x: -1.35, z: -0.45 }, Arm_L: { x: -1.35, z: 0.45 },
    Forearm_R: { x: -0.3 }, Forearm_L: { x: -0.3 },
  });
  const dir = playerModel.position.clone().sub(model.position).setY(0).normalize();
  const focus = model.position.clone().addScaledVector(dir, 2.2).add(new THREE.Vector3(0, 3.2, 0));
  const crystalM = new THREE.MeshBasicMaterial({ color: 0x7fe3ff, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
  const crystals = [];
  for (let i = 0; i < 6; i++) {
    const c = new THREE.Mesh(new THREE.OctahedronGeometry(0.22, 0), crystalM);
    c.userData.a = (i / 6) * Math.PI * 2;
    scene.add(c);
    crystals.push(c);
  }
  sfx.select();
  // espiral convergindo pro ponto de foco
  await tween(0.6, (k) => {
    for (const c of crystals) {
      const a = c.userData.a + k * 5;
      const r = 2.6 * (1 - k);
      c.position.set(
        focus.x + Math.cos(a) * r,
        focus.y + Math.sin(k * Math.PI) * 1.4 - 0.7,
        focus.z + Math.sin(a) * r
      );
      c.rotation.set(k * 4, a, 0);
      c.scale.setScalar(0.3 + k * 0.9);
    }
    if (Math.random() < 0.5) spawnBurst(focus, { count: 2, color: 0x7fe3ff, speed: 1.6, size: 0.22, life: 0.4, gravity: -1 });
  });
  // rajada: feixe de cristal ate o player
  const to = playerModel.position.clone().add(new THREE.Vector3(0, 1.3, 0));
  const beamLen = focus.distanceTo(to);
  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.34, 0.5, beamLen, 10, 1, true),
    new THREE.MeshBasicMaterial({ color: 0x9ff0ff, transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })
  );
  beam.position.copy(focus.clone().lerp(to, 0.5));
  beam.lookAt(to);
  beam.rotateX(Math.PI / 2);
  scene.add(beam);
  const light = takeFxLight(0x7fe3ff, 55, 24);
  light.position.copy(focus);
  sfx.crit();
  await tween(0.32, (k) => {
    beam.scale.set(1 - k * 0.45, 1, 1 - k * 0.45);
    beam.material.opacity = 0.75 * (1 - k);
    light.intensity = 55 * (1 - k);
    for (const c of crystals) {
      c.position.lerp(to, 0.22);
      c.scale.multiplyScalar(0.94);
    }
  });
  scene.remove(beam);
  crystals.forEach((c) => scene.remove(c));
  light.intensity = 0;
  spawnBurst(to, { count: 40, color: 0x7fe3ff, speed: 6, size: 0.34, life: 0.6, gravity: 2 });
  spawnBurst(to, { count: 18, color: 0xd8f8ff, speed: 3.4, size: 0.26, life: 0.7, gravity: 1 });
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.25, 0.5, 30),
    new THREE.MeshBasicMaterial({ color: 0x9ff0ff, transparent: true, opacity: 0.8, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(to.x, 0.12, to.z);
  scene.add(ring);
  tween(0.45, (k) => { ring.scale.setScalar(1 + k * 8); ring.material.opacity = 0.8 * (1 - k); }).then(() => scene.remove(ring));
  addShake(1.0);
  const dmg = Math.round(calcDamage(e.atk, effDef(), 1.3));
  hurtPlayer(dmg);
  popupAt(playerModel.position, '-' + dmg, '#8fe8ff');
  if (poseBones) await castRestore(model, poseBones);
  else setGltfClip(model, /idle/i);
  await sleep(550);
}

async function golemSlam() {
  const e = battle.enemy;
  setBattleMsg('O Guardião se agacha... e salta para o alto!');
  const model = battle.enemyModel;
  const s = model.scale.x;
  await tween(0.24, (k) => {
    const q = Math.sin(k * Math.PI);
    model.scale.set(s * (1 + 0.12 * q), s * (1 - 0.18 * q), s * (1 + 0.12 * q));
  });
  const start = model.position.clone();
  const target = playerModel.position.clone().add(new THREE.Vector3(1.6, 0, 0));
  await tween(0.5, (k) => {
    model.position.lerpVectors(start, target, easeInOut(k));
    model.position.y = Math.sin(k * Math.PI) * 5;
    const q = Math.sin(k * Math.PI);
    model.scale.set(s * (1 - 0.1 * q), s * (1 + 0.16 * q), s * (1 - 0.1 * q));
  });
  model.position.y = 0;
  model.scale.set(s, s, s);
  const landed = model.position.clone().add(new THREE.Vector3(0, 0.4, 0));
  spawnBurst(landed, {
    count: 46, color: 0xaab4c8, speed: 7, size: 0.5, life: 0.7, gravity: 8,
  });
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.3, 0.6, 30),
    new THREE.MeshBasicMaterial({
      color: 0xffbb55, transparent: true, opacity: 0.9, side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending, depthWrite: false,
    })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(target.x, 0.12, target.z);
  scene.add(ring);
  tween(0.5, (k) => {
    ring.scale.setScalar(1 + k * 12);
    ring.material.opacity = 0.9 * (1 - k);
  }).then(() => scene.remove(ring));
  addShake(1.3);
  returnToSpot(0.35);
  sfx.crit();
  const dmg = Math.round(calcDamage(e.atk, effDef(), 1.5));
  hurtPlayer(dmg);
  popupAt(playerModel.position, '-' + dmg, '#ff5544');
  await sleep(600);
}

async function krakenWhip() {
  const e = battle.enemy;
  setBattleMsg('O Kraken lança um jato de água fervente!');
  const from = battle.enemyModel.position.clone().add(new THREE.Vector3(0, 1.6, 0));
  const to = playerModel.position.clone().add(new THREE.Vector3(0, 1.1, 0));
  const jetM = new THREE.MeshBasicMaterial({ color: 0x7ec8f2, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false });
  const blobs = [];
  for (let i = 0; i < 5; i++) {
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.34 - i * 0.045, 10, 8), jetM);
    b.scale.set(1, 1.7, 1);
    b.visible = false;
    scene.add(b);
    blobs.push(b);
  }
  sfx.fire();
  const ctrl = from.clone().lerp(to, 0.45).add(new THREE.Vector3(0, 2.4, 0));
  await tween(0.5, (k) => {
    blobs.forEach((b, i) => {
      let kk = (k - i * 0.08) / 0.68;
      kk = Math.max(0, Math.min(1, kk));
      const a = from.clone().lerp(ctrl, kk);
      const c = ctrl.clone().lerp(to, kk);
      b.position.copy(a.lerp(c, kk));
      b.visible = kk > 0.01;
    });
    if (Math.random() < 0.7) spawnBurst(blobs[0].position, { count: 2, color: 0x9adcf8, speed: 1.5, size: 0.35, life: 0.4, gravity: 3 });
  });
  blobs.forEach((b) => scene.remove(b));
  spawnBurst(to, { count: 34, color: 0x7ec8f2, speed: 5.5, size: 0.45, life: 0.6, gravity: 5 });
  spawnBurst(to, { count: 14, color: 0xd8f2ff, speed: 3, size: 0.5, life: 0.8, gravity: 2 });
  addShake(0.85);
  sfx.crit();
  const dmg = Math.round(calcDamage(e.atk, effDef(), 1.25));
  hurtPlayer(dmg);
  popupAt(playerModel.position, '-' + dmg, '#7db4ff');
  await sleep(520);
}

async function krakenSlaps() {
  const e = battle.enemy;
  setBattleMsg('O Kraken desce uma saraivada de patadas!');
  const tents = battle.enemyModel.userData.tentacles || [];
  const hit = playerModel.position.clone().add(new THREE.Vector3(0, 1.2, 0));
  for (let s = 0; s < 3; s++) {
    const tn = tents[(s * 2 + 1) % tents.length];
    if (!tn) break;
    await tween(0.18, (k) => { tn.root.rotation.x = -1.5 * easeOut(k); });
    await tween(0.12, (k) => { tn.root.rotation.x = -1.5 + 1.6 * k; });
    const dmg = Math.round(calcDamage(e.atk, effDef(), 0.5));
    hurtPlayer(dmg);
    sfx.hit();
    spawnBurst(hit, { count: 16, color: 0x9adcf8, speed: 4, size: 0.35, life: 0.45, gravity: 5 });
    addShake(0.5);
    popupAt(playerModel.position, '-' + dmg, '#7db4ff');
    await tween(0.32, (k) => { tn.root.rotation.x = 0.1 * (1 - k); });
  }
  await sleep(400);
}

async function krakenCrush() {
  const e = battle.enemy;
  setBattleMsg('O Kraken faz a \u00e1gua jorrar do ch\u00e3o!');
  const to = playerModel.position.clone();
  const geysers = [];
  for (let i = 0; i < 3; i++) {
    const gx = to.x + (i === 2 ? 0 : rand(-1.6, 1.6));
    const gz = to.z + (i === 2 ? 0 : rand(-1.6, 1.6));
    const col = new THREE.Mesh(
      new THREE.CylinderGeometry(0.42, 0.62, 3.6, 10),
      new THREE.MeshBasicMaterial({ color: 0x7ec8f2, transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    col.position.set(gx, 0, gz);
    col.scale.y = 0.01;
    scene.add(col);
    geysers.push(col);
    sfx.fire();
    await tween(0.22, (k) => {
      const h = easeOut(k);
      col.scale.y = Math.max(0.01, h);
      col.position.y = 1.8 * h;
    });
    spawnBurst(new THREE.Vector3(gx, 0.4, gz), { count: 16, color: 0x9adcf8, speed: 4, size: 0.35, life: 0.5, gravity: 6 });
    if (i === 2) {
      const dmg = Math.round(calcDamage(e.atk, effDef(), 1.45));
      hurtPlayer(dmg);
      sfx.crit();
      addShake(0.9);
      popupAt(playerModel.position, '-' + dmg, '#7db4ff');
    }
  }
  await sleep(250);
  geysers.forEach((c) => scene.remove(c));
  await sleep(350);
}

async function slimeSlam() {
  const e = battle.enemy;
  setBattleMsg('O Rei dos Slimes salta alto... e desaba em cima de voc\u00ea!');
  const m = battle.enemyModel;
  const spot = (m.userData.battleSpot || m.position.clone()).clone();
  const from = m.position.clone();
  const to = playerModel.position.clone();
  to.y = 0;
  await tween(0.38, (k) => {
    m.position.lerpVectors(from, to, k);
    m.position.y = Math.sin(k * Math.PI) * 5.5;
    m.scale.setScalar(1.5 * (1 - Math.sin(k * Math.PI) * 0.08));
  });
  spawnBurst(to.clone().add(new THREE.Vector3(0, 0.4, 0)), { count: 30, color: 0x7ee8a0, speed: 6, size: 0.34, life: 0.6, gravity: 7 });
  addShake(1.0);
  sfx.crit();
  const dmg = Math.round(calcDamage(e.atk, effDef(), 1.25));
  hurtPlayer(dmg);
  popupAt(playerModel.position, '-' + dmg, '#8ae86a');
  await sleep(350);
  await tween(0.4, (k) => {
    m.position.lerpVectors(to, spot, k);
    m.scale.setScalar(1.5);
  });
  m.position.copy(spot);
  await sleep(300);
}

async function spiderPounce() {
  const e = battle.enemy;
  setBattleMsg('A Rainha Aranha salta com as presas \u00e0 frente!');
  const m = battle.enemyModel;
  const spot = (m.userData.battleSpot || m.position.clone()).clone();
  const from = m.position.clone();
  const to = playerModel.position.clone();
  to.y = 0;
  await tween(0.3, (k) => {
    m.position.lerpVectors(from, to, k);
    m.position.y = Math.sin(k * Math.PI) * 2.2;
  });
  const hit = playerModel.position.clone().add(new THREE.Vector3(0, 1.2, 0));
  const dmg = Math.round(calcDamage(e.atk, effDef(), 1.15));
  hurtPlayer(dmg);
  sfx.hit();
  spawnBurst(hit, { count: 22, color: 0x8aff6a, speed: 5, size: 0.3, life: 0.55, gravity: 5 });
  popupAt(playerModel.position, '-' + dmg, '#a8ff8a');
  addShake(0.7);
  await sleep(300);
  await tween(0.3, (k) => {
    m.position.lerpVectors(to, spot, k);
    m.position.y = Math.sin(k * Math.PI) * 1.6;
  });
  m.position.copy(spot);
  await sleep(300);
}

async function lichBolt() {
  const e = battle.enemy;
  setBattleMsg('O Lich ergue o cajado... e uma lan\u00e7a arcana dispara!');
  const m = battle.enemyModel;
  await tween(0.35, (k) => {
    if (m.userData.staff) m.userData.staff.rotation.z = -0.12 - k * 0.5;
    m.position.y = 0.15 + k * 0.5;
  });
  const orb = m.userData.orb;
  const from = orb
    ? orb.getWorldPosition(new THREE.Vector3())
    : m.position.clone().add(new THREE.Vector3(0.8, 2.6, 0));
  const bolt = new THREE.Mesh(new THREE.IcosahedronGeometry(0.22, 1), new THREE.MeshBasicMaterial({ color: 0x66e8ff }));
  bolt.position.copy(from);
  scene.add(bolt);
  const to = playerModel.position.clone().add(new THREE.Vector3(0, 1.2, 0));
  await tween(0.42, (k) => {
    bolt.position.lerpVectors(from, to, k);
    bolt.rotation.y += 0.3;
    bolt.scale.setScalar(1 + Math.sin(k * Math.PI) * 0.5);
  });
  scene.remove(bolt);
  spawnBurst(to, { count: 26, color: 0x66e8ff, speed: 5, size: 0.32, life: 0.6, gravity: 2 });
  const dmg = Math.round(calcDamage(e.atk, effDef(), 1.3));
  hurtPlayer(dmg);
  sfx.crit();
  popupAt(playerModel.position, '-' + dmg, '#8ae8ff');
  addShake(0.8);
  await tween(0.3, (k) => {
    if (m.userData.staff) m.userData.staff.rotation.z = -0.62 + 0.5 * k;
    m.position.y = 0.65 - 0.5 * k;
  });
  await sleep(300);
}

async function trollSmash() {
  const e = battle.enemy;
  setBattleMsg('O Ciclope avanca e desce o soco!');
  const m = battle.enemyModel;
  // pose MANUAL (sem clipe): soco sincronizado com o dano
  const wind = await castPose(m, { Arm_R: { x: -2.4, z: -0.3 }, Spine: { x: -0.2 } });
  await sleep(140);
  await advance(m, playerModel.position, 3.8, 0.25);
  const armB = gltfBone(m, 'Arm_R');
  const swingFrom = armB ? armB.rotation.x : -2.4;
  await tween(0.09, (k) => { if (armB) armB.rotation.x = swingFrom + (0.75 - swingFrom) * easeOut(k); });
  const hit = playerModel.position.clone().add(new THREE.Vector3(0, 1.4, 0));
  const dmg = Math.round(calcDamage(e.atk, effDef(), 1.3));
  hurtPlayer(dmg);
  sfx.crit();
  spawnBurst(hit, { count: 26, color: 0x9a9084, speed: 5.5, size: 0.4, life: 0.55, gravity: 7 });
  addShake(1.0);
  popupAt(playerModel.position, '-' + dmg, '#ffb35a');
  if (armB) await tween(0.3, (k) => { armB.rotation.x = 0.75 * (1 - k); });
  if (wind) await castRestore(m, wind);
  else setGltfClip(m, /idle/i);
  await returnToSpot();
  await sleep(450);
}

async function spiderVenomSpit() {
  const e = battle.enemy;
  setBattleMsg('A Rainha Aranha cospe veneno corrosivo!');
  const m = battle.enemyModel;
  const s = m.scale.x;
  await tween(0.22, (k) => {
    const q = Math.sin(k * Math.PI);
    m.scale.setScalar(s * (1 - 0.09 * q));
  });
  m.scale.setScalar(s);
  const from = m.position.clone().add(new THREE.Vector3(0, 1.6, 0));
  for (let i = 0; i < 3; i++) {
    const glob = new THREE.Mesh(new THREE.SphereGeometry(0.26, 10, 8), new THREE.MeshBasicMaterial({ color: 0x9fff4a }));
    glob.position.copy(from);
    scene.add(glob);
    const to = playerModel.position.clone().add(new THREE.Vector3(rand(-0.6, 0.6), rand(0.8, 1.5), 0));
    tween(0.34, (k) => {
      glob.position.lerpVectors(from, to, k);
      glob.position.y += Math.sin(k * Math.PI) * 1.3;
      glob.scale.setScalar(1 - k * 0.35);
    }).then(() => {
      spawnBurst(glob.position, { count: 12, color: 0x9fff4a, speed: 3.2, size: 0.24, life: 0.5, gravity: 3 });
      scene.remove(glob);
    });
    await sleep(150);
  }
  await sleep(220);
  const dmg = Math.round(calcDamage(e.atk, effDef(), 1.05));
  hurtPlayer(dmg);
  sfx.crit();
  popupAt(playerModel.position, '-' + dmg, '#b8ff6a');
  addShake(0.5);
  battle.poisonTurns = 3;
  battle.poisonDmg = Math.max(4, Math.round(e.atk * 0.35));
  setBattleMsg('\u2620 Você foi ENVENENADO! (3 turnos)');
  await sleep(650);
}

async function spiderWebShot() {
  const e = battle.enemy;
  setBattleMsg('A Rainha Aranha arremessa uma teia pegajosa!');
  const m = battle.enemyModel;
  const web = new THREE.Mesh(new THREE.IcosahedronGeometry(0.42, 0), new THREE.MeshBasicMaterial({ color: 0xe8e8f2, transparent: true, opacity: 0.85 }));
  web.scale.set(1.3, 0.6, 1.3);
  const from = m.position.clone().add(new THREE.Vector3(0, 1.2, -0.5));
  web.position.copy(from);
  scene.add(web);
  const to = playerModel.position.clone().add(new THREE.Vector3(0, 1.1, 0));
  await tween(0.5, (k) => {
    web.position.lerpVectors(from, to, k);
    web.position.y += Math.sin(k * Math.PI) * 1.8;
    web.rotation.x += 0.22;
    web.rotation.y += 0.13;
  });
  scene.remove(web);
  spawnBurst(to, { count: 22, color: 0xe8e8f2, speed: 3.6, size: 0.3, life: 0.6, gravity: 2.5 });
  for (let i = 0; i < 4; i++) {
    const th = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, rand(0.7, 1.2), 4), new THREE.MeshBasicMaterial({ color: 0xf2f2fa, transparent: true, opacity: 0.7 }));
    th.position.set(to.x + rand(-0.5, 0.5), to.y - 0.4, to.z + rand(-0.5, 0.5));
    th.rotation.set(rand(-1, 1), rand(-1, 1), rand(-1, 1));
    scene.add(th);
    tween(0.6, (k) => { th.material.opacity = 0.7 * (1 - k); }).then(() => scene.remove(th));
  }
  const dmg = Math.round(calcDamage(e.atk, effDef(), 0.9));
  hurtPlayer(dmg);
  sfx.hit();
  popupAt(playerModel.position, '-' + dmg, '#e8e8f2');
  setBattleMsg('Fios grudentos prendem seus braços!');
  await sleep(650);
}

async function lichBarrage() {
  const e = battle.enemy;
  setBattleMsg('O Lich canaliza uma saraivada arcana!');
  const m = battle.enemyModel;
  const orb = m.userData.orb;
  await tween(0.3, (k) => { if (orb) orb.scale.setScalar(1 + k * 0.9); });
  for (let i = 0; i < 3; i++) {
    const from = orb ? orb.getWorldPosition(new THREE.Vector3()) : m.position.clone().add(new THREE.Vector3(0.8, 2.6, 0));
    const bolt = new THREE.Mesh(new THREE.OctahedronGeometry(0.2, 1), new THREE.MeshBasicMaterial({ color: 0x66e8ff }));
    bolt.position.copy(from);
    scene.add(bolt);
    const to = playerModel.position.clone().add(new THREE.Vector3(rand(-0.4, 0.4), rand(0.7, 1.5), rand(-0.4, 0.4)));
    tween(0.3, (k) => {
      bolt.position.lerpVectors(from, to, k);
      bolt.rotation.y += 0.4;
      bolt.rotation.x += 0.25;
      bolt.scale.setScalar(1 + Math.sin(k * Math.PI) * 0.6);
    }).then(() => {
      spawnBurst(bolt.position, { count: 12, color: 0x66e8ff, speed: 3.4, size: 0.26, life: 0.45, gravity: 1.5 });
      scene.remove(bolt);
    });
    await sleep(300);
    const dmg = Math.round(calcDamage(e.atk, effDef(), 0.55));
    hurtPlayer(dmg);
    popupAt(playerModel.position, '-' + dmg, '#8ae8ff');
    sfx.hit();
    addShake(0.35);
  }
  await tween(0.25, (k) => { if (orb) orb.scale.setScalar(1.9 - k * 0.9); });
  if (orb) orb.scale.setScalar(1);
  await sleep(400);
}

async function lichNova() {
  const e = battle.enemy;
  setBattleMsg('O Lich ergue o cajado ao céu... NOVA PROFANA!');
  const m = battle.enemyModel;
  const orb = m.userData.orb;
  await tween(0.4, (k) => {
    m.position.y = 0.18 + k * 1.1;
    if (orb) { orb.scale.setScalar(1 + k * 1.4); orb.rotation.y += 0.3; }
  });
  await tween(0.14, (k) => { m.position.y = 1.28 - k * 1.1; });
  m.position.y = 0.18;
  if (orb) orb.scale.setScalar(1);
  for (let i = 0; i < 2; i++) {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.4, 0.7, 36),
      new THREE.MeshBasicMaterial({ color: i ? 0x66e8ff : 0xb08cff, transparent: true, opacity: 0.9, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(m.position.x, 0.15, m.position.z);
    scene.add(ring);
    tween(0.55, (k) => {
      ring.scale.setScalar(1 + k * 9);
      ring.material.opacity = 0.9 * (1 - k);
    }).then(() => scene.remove(ring));
  }
  spawnBurst(playerModel.position.clone().add(new THREE.Vector3(0, 1, 0)), {
    count: 30, color: 0xb08cff, speed: 5.5, size: 0.34, life: 0.6, gravity: 2,
  });
  addShake(1.2);
  sfx.crit();
  const dmg = Math.round(calcDamage(e.atk, effDef(), 1.45));
  hurtPlayer(dmg);
  popupAt(playerModel.position, '-' + dmg, '#c8a8ff');
  await sleep(600);
}

async function trollBoulder() {
  const e = battle.enemy;
  setBattleMsg('O Cíclope ergue o braço esquerdo... uma pedra se FORMA na mão dele!');
  const m = battle.enemyModel;
  const rocks = m.userData.rocks || [];
  const donor = rocks.length ? rocks[0] : null;
  if (donor) donor.visible = false;
  // v3.15 (pedido do dono): ergue SÓ o braço ESQUERDO (o livre), a pedra se FORMA PRESA
  // NA MÃO (segue o osso por frame) com graos cinzas subindo do chao, e ele lança.
  const specs = { Arm_L: { x: -2.75, z: 0.3 }, Forearm_L: { x: -0.4 }, Spine: { x: -0.2 } };
  const windup = [];
  for (const name of Object.keys(specs)) {
    const b = gltfBone(m, name);
    if (!b) continue;
    const to = specs[name];
    windup.push({ bone: b, from: b.rotation.clone(), to });
  }
  if (m.userData.gltfCur) { m.userData.gltfCur.action.fadeOut(0.12); m.userData.gltfCur = null; await sleep(140); }
  await tween(0.8, (k) => {
    const kk = easeInOut(k);
    for (const pb of windup) {
      pb.bone.rotation.x = pb.from.x + ((pb.to.x || 0) - pb.from.x) * kk;
      pb.bone.rotation.y = pb.from.y + ((pb.to.y || 0) - pb.from.y) * kk;
      pb.bone.rotation.z = pb.from.z + ((pb.to.z || 0) - pb.from.z) * kk;
    }
  });
  const hand = gltfBone(m, 'Hand_L');
  const handPos = () => (hand ? hand.getWorldPosition(new THREE.Vector3()) : m.position.clone().add(new THREE.Vector3(-1.3, 4.6, 0.2)));
  const rockM = new THREE.MeshLambertMaterial({ color: 0x8a8578, flatShading: true });
  const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.6, 0), rockM);
  rock.castShadow = true;
  rock.position.copy(handPos());
  rock.scale.setScalar(0.05);
  scene.add(rock);
  // graos cinzas sobem do chao e convergem pra mao enquanto a pedra se forma
  const gritM = new THREE.MeshBasicMaterial({ color: 0x8f8a80, transparent: true, opacity: 0.95 });
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2 + Math.random() * 0.5;
    const rr = 2.4 + Math.random() * 1.8;
    const gp = new THREE.Mesh(new THREE.DodecahedronGeometry(0.11 + Math.random() * 0.09, 0), gritM);
    gp.position.set(m.position.x + Math.cos(a) * rr, 0.12, m.position.z + Math.sin(a) * rr);
    scene.add(gp);
    const from = gp.position.clone();
    sleep(i * 0.05).then(async () => {
      await tween(0.9, (k) => {
        gp.position.lerpVectors(from, handPos(), easeInOut(k));
        gp.position.y += Math.sin(k * Math.PI) * 0.55;
        gp.rotation.x += 0.15;
      });
      scene.remove(gp);
    });
  }
  sfx.select();
  // pedra CRESCE GRUDADA NA MAO
  await tween(1.2, (k) => {
    const kk = easeInOut(k);
    rock.position.copy(handPos());
    rock.scale.setScalar(0.05 + kk * 0.95);
    rock.rotation.set(kk * 1.1, kk * 1.7, 0);
  });
  await sleep(200); // pausa de mira
  // swing SÓ do braço esquerdo; pedra grudada até soltar a 70%
  const armB = gltfBone(m, 'Arm_L');
  const swingFrom = armB ? armB.rotation.x : -2.75;
  const to = playerModel.position.clone().add(new THREE.Vector3(0, 1.2, 0));
  await new Promise((done) => {
    let released = false;
    tween(0.6, (k) => {
      if (armB) armB.rotation.x = swingFrom + (0.75 - swingFrom) * easeOut(k);
      if (!released && k >= 0.7) {
        released = true;
        const arcFrom = rock.position.clone();
        const ctrl = arcFrom.clone().lerp(to, 0.5).add(new THREE.Vector3(0, 3.6, 0));
        tween(0.75, (k2) => {
          const a = arcFrom.clone().lerp(ctrl, k2);
          const b = ctrl.clone().lerp(to, k2);
          rock.position.copy(a.lerp(b, k2));
          rock.rotation.x += 0.19;
          rock.rotation.z += 0.11;
        }).then(done);
      } else if (!released) rock.position.copy(handPos());
    });
  });
  scene.remove(rock);
  spawnBurst(to, { count: 30, color: 0x9a9084, speed: 6, size: 0.42, life: 0.6, gravity: 7 });
  spawnBurst(new THREE.Vector3(to.x, 0.3, to.z), { count: 16, color: 0x6a6156, speed: 3.6, size: 0.3, life: 0.8, gravity: 8 });
  addShake(1.0);
  sfx.crit();
  const dmg = Math.round(calcDamage(e.atk, effDef(), 1.25));
  hurtPlayer(dmg);
  popupAt(playerModel.position, '-' + dmg, '#ffb35a');
  if (windup) await castRestore(m, windup);
  else setGltfClip(m, /idle/i);
  await sleep(400);
  if (donor) donor.visible = true;
  await sleep(250);
}

async function trollQuake() {
  const e = battle.enemy;
  setBattleMsg('O Troll ergue os dois braços... e ESMAGA O CHÃO!');
  const m = battle.enemyModel;
  const l = m.userData.limbs;
  await tween(0.4, (k) => {
    if (l) { l.armL.rotation.x = -2.6 * easeOut(k); l.armR.rotation.x = -2.6 * easeOut(k); }
    m.position.y = Math.sin(k * Math.PI) * 1.2;
  });
  await tween(0.12, (k) => {
    if (l) { l.armL.rotation.x = -2.6 + 3.3 * k; l.armR.rotation.x = -2.6 + 3.3 * k; }
  });
  if (l) { l.armL.rotation.x = 0.7; l.armR.rotation.x = 0.7; }
  for (let i = 0; i < 3; i++) {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.4, 0.75, 30),
      new THREE.MeshBasicMaterial({ color: i === 0 ? 0xffbb55 : 0x9a9084, transparent: true, opacity: 0.85, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(m.position.x, 0.12 + i * 0.02, m.position.z);
    scene.add(ring);
    tween(0.6, (k) => {
      ring.scale.setScalar(1 + k * (8 + i * 3));
      ring.material.opacity = 0.85 * (1 - k);
    }).then(() => scene.remove(ring));
  }
  spawnBurst(m.position.clone().add(new THREE.Vector3(0, 0.4, 0)), {
    count: 40, color: 0x9a9084, speed: 7, size: 0.45, life: 0.65, gravity: 8,
  });
  addShake(1.4);
  sfx.crit();
  const dmg = Math.round(calcDamage(e.atk, effDef(), 1.5));
  hurtPlayer(dmg);
  popupAt(playerModel.position, '-' + dmg, '#ff5544');
  await tween(0.45, (k) => {
    if (l) { l.armL.rotation.x = 0.7 * (1 - k); l.armR.rotation.x = 0.7 * (1 - k); }
  });
  await sleep(500);
}

async function enemyTurn() {
  const e = battle.enemy;
  battle.busy = true;
  if (battle.enemyType === 'kraken') {
    const roll = Math.random();
    if (roll < 0.36) await krakenWhip();
    else if (roll < 0.72) await krakenSlaps();
    else await krakenCrush();
  } else if (battle.enemyType === 'golem') {
    const roll = Math.random();
    if (roll < 0.3) await golemPunch();
    else if (roll < 0.55) await golemThrow();
    else if (roll < 0.8) await golemCrystal();
    else await golemSlam();
  } else if (battle.enemyType === 'slimeking') {
    await slimeSlam();
  } else if (battle.enemyType === 'spider') {
    const roll = Math.random();
    if (roll < 0.34) await spiderPounce();
    else if (roll < 0.66) await spiderVenomSpit();
    else await spiderWebShot();
  } else if (battle.enemyType === 'lich') {
    const roll = Math.random();
    if (roll < 0.4) await lichBolt();
    else if (roll < 0.72) await lichBarrage();
    else await lichNova();
  } else if (battle.enemyType === 'troll') {
    const roll = Math.random();
    if (roll < 0.38) await trollSmash();
    else if (roll < 0.7) await trollBoulder();
    else await trollQuake();
  } else if (battle.enemyType === 'dragon') {
    const roll = Math.random();
    if (roll < 0.36) await dragonBreath();
    else if (roll < 0.7) await dragonTail();
    else await dragonSwoop();
  } else if (e.boss) {
    setBattleMsg(`${e.name} desfere um golpe brutal!`);
    await lunge(battle.enemyModel, playerModel.position, 3.6);
    const dmg = Math.round(calcDamage(e.atk, effDef()) * 1.3);
    hurtPlayer(dmg);
    sfx.hit();
    spawnBurst(playerModel.position.clone().add(new THREE.Vector3(0, 1.3, 0)), {
      count: 22, color: 0xffaa44, speed: 5, size: 0.34, life: 0.5, gravity: 6,
    });
    popupAt(playerModel.position, '-' + dmg, '#ff7a6b');
    await sleep(650);
  } else {
    setBattleMsg(`${e.name} ataca!`);
    await lunge(battle.enemyModel, playerModel.position, 3.2);
    const dmg = calcDamage(e.atk, effDef());
    hurtPlayer(dmg);
    sfx.hit();
    spawnBurst(playerModel.position.clone().add(new THREE.Vector3(0, 1.3, 0)), {
      count: 14, color: 0xff6644, speed: 4, size: 0.3, life: 0.45, gravity: 5,
    });
    popupAt(playerModel.position, '-' + dmg, '#ff7a6b');
    await sleep(600);
  }
  setGltfClip(battle.enemyModel, /idle/i);
  battle.busy = false;
  if (player.hp <= 0) { await defeat(); return; }
  const regen = Math.min(player.maxEn, player.en + 9);
  if (regen !== player.en) { player.en = regen; updateHud(); }
  await playerTurn();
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
  if (act === 'attack') { openSubmenu('attack'); battle.awaitingInput = true; return; }
  if (act === 'skill') { openSubmenu('skill'); battle.awaitingInput = true; return; }
  if (act === 'item') { openSubmenu('item'); battle.awaitingInput = true; return; }
  if (act === 'meditate') { await doMeditate(); return; }
  if (act === 'flee') { await tryFlee(); return; }
}

async function tryFlee() {
  if (battle.enemy.boss) {
    setBattleMsg(battle.enemyType === 'kraken' ? 'Os tentáculos bloqueiam sua fuga!' : 'O Guardião bloqueia sua fuga!');
    await sleep(900);
    await enemyTurn();
    return;
  }
  if (Math.random() < 0.6) {
    setBattleMsg('Você fugiu com sucesso!');
    sfx.flee();
    await sleep(800);
    await endBattle(false);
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
  setGltfClip(battle.enemyModel, /die/i);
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
      if (battle.enemyType === 'kraken') {
        flags.krakenDown = true;
        document.getElementById('objective').textContent = 'Aetheria está em paz. Explore e faça o que quiser, herói!';
        setTimeout(() => toast('O Kraken afundou de volta ao lago! Você é a lenda de Aetheria!', 6000), 1000);
      } else {
        flags.bossDown = true;
        document.getElementById('objective').textContent = 'O Kraken emergiu no lago! Derrote-o, herói.';
        setTimeout(() => toast('O Guardião de Pedra caiu... mas o lago começa a ferver!', 6000), 1000);
      }
    }
  }
  await sleep(600);
  await endBattle(true);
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
  await endBattle(false);
  toast('Você acorda na vila, ferido mas vivo...', 3200);
  updateHud();
}

async function endBattle(won = true) {
  battle.active = false;
  battle.awaitingInput = false;
  battle.poisonTurns = 0;
  if (!won && battle.monsterRef && !battle.monsterRef.dead) {
    const m = battle.monsterRef;
    m.model.position.set(m.home.x, 0, m.home.z);
    m.cool = 3;
  }
  await fadeOut(280);
  if (battle.enemyModel) { scene.remove(battle.enemyModel); battle.enemyModel = null; }
  if (battle.worldReturn) playerModel.position.copy(battle.worldReturn);
  playerModel.rotation.set(0, playerModel.rotation.y, 0);
  if (playerModel.userData.limbs) playerModel.userData.limbs.armR.rotation.x = 0;
  battleUi.classList.add('hidden');
  closeSubmenu();
  state = 'world';
  document.body.classList.remove('battle');
  encounterCool = 1.2;
  camera.position.copy(camWorldPos(playerModel.position));
  camLook.copy(playerModel.position).add(new THREE.Vector3(0, 1.4, 0));
  player.en = player.maxEn;
  updateHud();
  fadeIn(420);
  await sleep(320);
}

actionsEl.querySelectorAll('button').forEach((b) => {
  b.addEventListener('click', () => doAction(b.dataset.act));
});

// ---------- Interaction ----------
let nearestInteract = null;
// ---------- Cavalo ----------
let horseState = null;
let horseInteract = null;

function makeHorse() {
  const g = new THREE.Group();
  const mBody = toon(0x8a5a34);
  const mDark = toon(0x5c3a1e);
  const mMane = toon(0x3a2512);
  const mSock = toon(0xe8e2d4);
  const mSaddle = toon(0xc23b2e);
  const mBlanket = toon(0x3a6fd8);

  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.5, 0.95, 6, 12), mBody);
  body.rotation.x = Math.PI / 2;
  body.position.y = 1.3;
  g.add(body);
  const chest = new THREE.Mesh(new THREE.SphereGeometry(0.48, 10, 8), mBody);
  chest.position.set(0, 1.32, 0.62);
  const rump = new THREE.Mesh(new THREE.SphereGeometry(0.5, 10, 8), mBody);
  rump.position.set(0, 1.32, -0.72);
  g.add(chest, rump);

  const neck = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 0.6, 6, 10), mBody);
  neck.position.set(0, 1.85, 0.75);
  neck.rotation.x = 0.55;
  g.add(neck);
  const head = new THREE.Group();
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), mBody);
  skull.scale.set(0.85, 0.9, 1.35);
  head.add(skull);
  const muzzle = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 6), mDark);
  muzzle.scale.set(0.9, 0.8, 1.1);
  muzzle.position.set(0, -0.05, 0.3);
  head.add(muzzle);
  g.userData.ears = [];
  [-1, 1].forEach((s) => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.045, 6, 6), new THREE.MeshBasicMaterial({ color: 0x1a1a24 }));
    eye.position.set(0.15 * s, 0.06, 0.14);
    head.add(eye);
    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.22, 5), mBody);
    ear.position.set(0.1 * s, 0.22, -0.05);
    head.add(ear);
    g.userData.ears.push(ear);
  });
  const forelock = new THREE.Mesh(new THREE.SphereGeometry(0.09, 6, 6), mMane);
  forelock.position.set(0, 0.04, 0.1);
  head.add(forelock);
  head.position.set(0, 2.12, 1.08);
  g.add(head);
  for (let i = 0; i < 4; i++) {
    const mn = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.16, 0.42), mMane);
    mn.position.set(0, 1.62 + i * 0.16, 0.62 + i * 0.16);
    mn.rotation.x = 0.55;
    g.add(mn);
  }

  const mkLeg = (sx, oz, front) => {
    const hip = new THREE.Group();
    hip.position.set(0.3 * sx, 1.1, oz);
    const upG = new THREE.CapsuleGeometry(0.13, 0.45, 4, 8);
    upG.translate(0, -0.25, 0);
    hip.add(new THREE.Mesh(upG, mBody));
    const knee = new THREE.Group();
    knee.position.y = -0.5;
    const loG = new THREE.CapsuleGeometry(0.09, 0.4, 4, 8);
    loG.translate(0, -0.22, 0);
    knee.add(new THREE.Mesh(loG, front ? mSock : mDark));
    const hoof = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.12, 8), mDark);
    hoof.position.y = -0.48;
    knee.add(hoof);
    hip.add(knee);
    return hip;
  };
  const fl = mkLeg(-1, 0.62, true), fr = mkLeg(1, 0.62, true);
  const bl = mkLeg(-1, -0.62, false), br = mkLeg(1, -0.62, false);
  g.add(fl, fr, bl, br);

  const tailRoot = new THREE.Group();
  tailRoot.position.set(0, 1.55, -1.0);
  tailRoot.rotation.x = -0.7;
  let tp = tailRoot;
  for (let i = 0; i < 3; i++) {
    const seg = new THREE.Group();
    const m = new THREE.Mesh(new THREE.CapsuleGeometry(0.11 - i * 0.02, 0.3, 4, 8), mMane);
    m.position.y = -0.18;
    seg.add(m);
    seg.position.y = i ? -0.34 : 0;
    tp.add(seg);
    tp = seg;
  }
  g.add(tailRoot);

  const blanket = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.06, 1.0), mBlanket);
  blanket.position.set(0, 1.78, -0.05);
  const saddle = new THREE.Mesh(new THREE.SphereGeometry(0.34, 10, 8), mSaddle);
  saddle.scale.set(1.1, 0.55, 1.0);
  saddle.position.set(0, 1.86, -0.05);
  g.add(blanket, saddle);
  const strap = new THREE.Mesh(new THREE.TorusGeometry(0.52, 0.035, 6, 16), mSaddle);
  strap.rotation.y = Math.PI / 2;
  strap.position.set(0, 1.32, 0.05);
  g.add(strap);

  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  g.userData.limbs = { fl, fr, bl, br };
  g.userData.tail = tailRoot;
  g.userData.head = head;
  return g;
}

function buildHorse() {
  const postM = mat(0x6e4a2c);
  [-0.9, 0.9].forEach((ox) => {
    const p = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.3, 0.16), postM);
    p.position.set(HORSE_SPOT.x + ox, 0.65, HORSE_SPOT.z);
    p.castShadow = true;
    scene.add(p);
    colliders.push({ x: HORSE_SPOT.x + ox, z: HORSE_SPOT.z, r: 0.25 });
  });
  const rail = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.1, 0.12), mat(0x8a6a45));
  rail.position.set(HORSE_SPOT.x, 1.15, HORSE_SPOT.z);
  scene.add(rail);

  const model = makeHorse();
  model.position.set(HORSE_SPOT.x, 0, HORSE_SPOT.z + 1.6);
  model.rotation.y = Math.PI;
  scene.add(model);
  horseState = { model, mounted: false, walk: 0 };
  horseInteract = { kind: 'horse', x: 0, z: 0, label: 'Montar o cavalo', r: 3.2 };
  interactables.push(horseInteract);
}

function mountHorse() {
  horseState.mounted = true;
  horseInteract.label = 'Desmontar do cavalo';
  sfx.select();
  toast('Cavalgando! Voc\u00ea se move muito mais r\u00e1pido.', 1800);
}

function dismountHorse(silent = false) {
  horseState.mounted = false;
  horseInteract.label = 'Montar o cavalo';
  const p = playerModel.position;
  horseState.model.position.set(p.x, 0, p.z);
  p.x += 1.3;
  collide(p, 0.5);
  p.y = 0;
  const pl = playerModel.userData.limbs;
  if (pl) {
    pl.legL.rotation.set(0, 0, 0);
    pl.legR.rotation.set(0, 0, 0);
  }
  if (!silent) {
    sfx.select();
    toast('Voc\u00ea desmontou.', 1400);
  }
}

function updateHorse(dt) {
  if (!horseState) return;
  const t = performance.now() * 0.001;
  const h = horseState.model;
  if (h.userData.tail) h.userData.tail.rotation.x = -0.7 + Math.sin(t * 1.8) * 0.22;
  if (h.userData.head) h.userData.head.rotation.x = Math.sin(t * 1.1) * 0.06 + (Math.sin(t * 0.13) > 0.94 ? -0.22 : 0);
  (h.userData.ears || []).forEach((e, i) => {
    e.rotation.z = (i ? -1 : 1) * (0.12 + Math.max(0, Math.sin(t * 0.9 + i * 2)) * 0.28);
  });
  if (!horseState.mounted) {
    const l = h.userData.limbs;
    l.fl.rotation.x = Math.sin(t * 1.4) * 0.03;
    l.br.rotation.x = Math.sin(t * 1.4) * 0.03;
    l.fr.rotation.x = -Math.sin(t * 1.4) * 0.03;
    l.bl.rotation.x = -Math.sin(t * 1.4) * 0.03;
  }
}

function updateInteractHint() {
  nearestInteract = null;
  let best = 1e9;
  for (const it of interactables) {
    if (it.off) continue; // FASE 2: regiao descarregada
    if (it.kind === 'chest' && it.chest.opened) continue;
    if (it.kind === 'golem' && it.monster && it.monster.dead) continue;
    const ix = it.kind === 'npc' ? it.npc.model.position.x : it.kind === 'horse' ? horseState.model.position.x : it.x;
    const iz = it.kind === 'npc' ? it.npc.model.position.z : it.kind === 'horse' ? horseState.model.position.z : it.z;
    const d = Math.hypot(playerModel.position.x - ix, playerModel.position.z - iz);
    if (d < it.r && d < best) { best = d; nearestInteract = it; }
  }
  const ready = !!(nearestInteract && state === 'world');
  if (ready) {
    hintEl.innerHTML = `<b>[E]</b> ${nearestInteract.label}`;
    hintEl.classList.remove('hidden');
  } else {
    hintEl.classList.add('hidden');
  }
  const mbE = document.getElementById('mb-e');
  if (mbE) mbE.classList.toggle('ready', ready);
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
  } else if (it.kind === 'sign') {
    openDialog('Placa', it.lines);
  } else if (it.kind === 'gate') {
    travelToVillage(curRegion !== 'vila'); // FASE 2: entrar/sair da vila
  } else if (it.kind === 'horse') {
    if (horseState.mounted) dismountHorse();
    else mountHorse();
  } else if (it.kind === 'golem') {
    if (it.monster && !it.monster.dead) startBattle(it.monster);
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
    // v3.21 (ideia do dono): "se salvar e continuar mantem tudo, pq nao o modo
    // construcao?" — posicoes vao DENTRO do save do jogo.
    build: BUILD_ITEMS.filter((it) => it.moved).map((it) => ({ i: it.id, n: it.name, x: it.x, z: it.z, r: it.rotY })),
    region: curRegion, // FASE 2: vila/mundo vai junto no save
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
    if (!player.equip) player.equip = { weapon: 'none', armor: 'none' };
    if (!player.pts) player.pts = 0;
    if (!inv.weapons) inv.weapons = [];
    if (!inv.armors) inv.armors = [];
    Object.assign(flags, d.flags);
    playerModel.position.set(d.pos.x, 0, d.pos.z);
    // FASE 2: restaura a regiao; save ANTIGO sem regiao = deduz (dentro da muralha = vila)
    curRegion = (d.region === 'vila' || (!d.region && Math.hypot(d.pos.x - VILLAGE.x, d.pos.z - VILLAGE.z) < 35)) ? 'vila' : 'mundo';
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
    applyWeaponVisual(playerModel, player.equip.weapon);
    applyArmorVisual(playerModel, player.equip.armor);
    // v3.21: restaura as posicoes do modo construcao salvas junto do jogo
    if (Array.isArray(d.build)) {
      try { localStorage.setItem('aetheriaBuild', JSON.stringify(d.build)); } catch (e) {}
      loadBuildOverrides();
    }
    applyRegion(); // FASE 2: liga/desliga a vila conforme a regiao restaurada
    updateHud();
    return true;
  } catch (e) {
    return false;
  }
}

// ---------- Movement & collision ----------
let encounterCool = 0;
let walkTime = 0;

const LAKE_PIER = { x1: POND.x + 6.3, x2: POND.x + POND.r + 2.5, z: POND.z, hw: 1.15 };
function onLakePier(pos) {
  return pos.x > LAKE_PIER.x1 && pos.x < LAKE_PIER.x2 && Math.abs(pos.z - LAKE_PIER.z) < LAKE_PIER.hw;
}
function collide(pos, radius) {
  const pier = onLakePier(pos);
  for (const c of colliders) {
    if (c.off) continue; // FASE 2: regiao da vila descarregada
    if (c.pond && pier) continue;
    const dx = pos.x - c.x, dz = pos.z - c.z;
    if (c.hw !== undefined) {
      const ca = Math.cos(c.rot), sa = Math.sin(c.rot);
      const lx = dx * ca - dz * sa;
      const lz = dx * sa + dz * ca;
      const ox = c.hw + radius - Math.abs(lx);
      const oz = c.hd + radius - Math.abs(lz);
      if (ox > 0 && oz > 0) {
        let px = 0, pz = 0;
        if (ox < oz) px = (lx >= 0 ? 1 : -1) * ox;
        else pz = (lz >= 0 ? 1 : -1) * oz;
        pos.x += px * ca + pz * sa;
        pos.z += -px * sa + pz * ca;
      }
      continue;
    }
    const d = Math.hypot(dx, dz);
    const min = c.r + radius;
    if (d < min && d > 0.0001) {
      pos.x = c.x + (dx / d) * min;
      pos.z = c.z + (dz / d) * min;
    }
  }
  if (pier) pos.z = clamp(pos.z, LAKE_PIER.z - 0.95, LAKE_PIER.z + 0.95);
  pos.x = clamp(pos.x, -510, 510);
  pos.z = clamp(pos.z, -510, 510);
}

let touchVec = null;
let moveLatch = false; // v3.19: histerese do joystick (fim do flicker walk<->idle)
let dbgMove = '';
let playerMovedNow = false; // v3.20: sombra acompanha o player em movimento (frame a frame) // v3.19.1: diagnostico do "piscando" (clipe + mag) na linha do FPS
function updatePlayer(dt) {
  const mv = new THREE.Vector3();
  if (buildMode && state === 'world') {
    // v3.16: modo construcao = player PARADO (quem navega e a camera livre); WASD move o foco
  } else {
  if (keys['w'] || keys['arrowup']) mv.z -= 1;
  if (keys['s'] || keys['arrowdown']) mv.z += 1;
  if (keys['a'] || keys['arrowleft']) mv.x -= 1;
  if (keys['d'] || keys['arrowright']) mv.x += 1;
  if (touchVec) { mv.x += touchVec.x; mv.z += touchVec.y; }
  }
  if (mv.lengthSq() > 0.0001) {
    const cs = Math.cos(camYaw), sn = Math.sin(camYaw);
    const nx = mv.x * cs + mv.z * sn;
    const nz = -mv.x * sn + mv.z * cs;
    mv.x = nx; mv.z = nz;
  }
  const mag = Math.min(1, mv.length());
  // v3.19 (fix anotado): HISTERESE do joystick — entra "andando" so com entrada
  // firme (0.22) e so solta quase no zero (0.10). O mag saltava em volta de 0.05
  // perto do deadzone = alternancia walk<->idle a cada frame (piscada).
  const moving = mag > (moveLatch ? 0.10 : 0.22);
  if (mag > 0.22) moveLatch = true;
  else if (mag < 0.02) moveLatch = false;
  const riding = horseState && horseState.mounted;
  if (moving) {
    mv.normalize();
    const base = testFast ? 26 : (keys['shift'] ? 9 : 5.6);
    const speed = (riding ? Math.min(base * 1.9, 36) : base) * mag;
    const actor = riding ? horseState.model : playerModel;
    actor.position.addScaledVector(mv, speed * dt);
    collide(actor.position, 0.6);
    const target = Math.atan2(mv.x, mv.z);
    const cur = actor.rotation.y;
    let diff = target - cur;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    actor.rotation.y = cur + diff * Math.min(1, dt * 12);
  }
  const limbs = playerModel.userData.limbs;
  if (riding) {
    const h = horseState.model;
    horseState.walk += moving ? dt * (keys['shift'] ? 13 : 9) * (0.5 + 0.5 * mag) : 0;
    const sw = moving ? Math.sin(horseState.walk * 1.7) * 0.55 : 0;
    const l = h.userData.limbs;
    l.fl.rotation.x = sw;
    l.fr.rotation.x = -sw;
    l.bl.rotation.x = -sw;
    l.br.rotation.x = sw;
    h.position.y = terrainY(h.position.x, h.position.z)
      + (moving ? Math.abs(Math.sin(horseState.walk * 1.7)) * 0.07 : 0);
    const fwd = new THREE.Vector3(Math.sin(h.rotation.y), 0, Math.cos(h.rotation.y));
    playerModel.position.copy(h.position).addScaledVector(fwd, -0.1);
    playerModel.position.y += 1.62;
    playerModel.rotation.y = h.rotation.y;
    if (limbs) {
      limbs.legL.rotation.set(-0.5, 0, 0.55);
      limbs.legR.rotation.set(-0.5, 0, -0.55);
      limbs.armL.rotation.set(-0.55, 0, 0.25);
      limbs.armR.rotation.set(-0.55, 0, -0.25);
    }
    setGltfClip(playerModel, /idle/i);
  } else if (playerModel.userData.gltfHolder) {
    walkTime += moving ? dt * (keys['shift'] || testFast ? 13 : 9) * (0.5 + 0.5 * mag) : 0;
    setGltfClip(playerModel, moving ? (keys['shift'] || testFast ? /run/i : /walk/i) : /idle/i);
    // v3.19.1: SEM pulo manual — o clipe Walk do GLB ja tem o bob embutido. O
    // |sin(walkTime)| tinha cuspide seca em y=0 (velocidade descontinua) = tranco
    // repetido ao andar (candidato real do "player piscando").
    // v3.19.2: +0.02 = sola do pe nunca coplanar com o plano do chao (z-fight)
    playerModel.position.y = terrainY(playerModel.position.x, playerModel.position.z) + 0.02;
    dbgMove = (playerModel.userData.gltfCur ? playerModel.userData.gltfCur.name : '-')
      + ' m' + mag.toFixed(2) + (moving ? ' ANDA' : ' PARA');
    playerMovedNow = moving;
  } else if (limbs) {
    walkTime += moving ? dt * (keys['shift'] ? 13 : 9) * (0.5 + 0.5 * mag) : 0;
    const swing = moving ? Math.sin(walkTime) * 0.55 : 0;
    const idleSway = moving ? 0 : Math.sin(performance.now() * 0.0016) * 0.07;
    limbs.armL.rotation.x = moving ? swing : idleSway;
    limbs.armR.rotation.x = moving ? -swing : idleSway;
    limbs.legL.rotation.x = -swing;
    limbs.legR.rotation.x = swing;
    playerModel.position.y = terrainY(playerModel.position.x, playerModel.position.z)
      + (moving ? Math.abs(Math.sin(walkTime)) * 0.08 : 0);
  }
}

function updateEntities(dt) {
  updateHorse(dt);
  for (const npc of npcs) {
    if (npc.vreg === 'vila' && curRegion !== 'vila') continue; // FASE 2: fora da vila nem pensa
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
      p.y = terrainY(p.x, p.z);
      let rd = npc.dir - npc.model.rotation.y;
      while (rd > Math.PI) rd -= Math.PI * 2;
      while (rd < -Math.PI) rd += Math.PI * 2;
      npc.model.rotation.y += rd * Math.min(1, dt * 8);
      const l = npc.model.userData.limbs;
      const s = Math.sin(performance.now() * 0.008) * 0.4;
      l.armL.rotation.x = s; l.armR.rotation.x = -s;
      l.legL.rotation.x = -s; l.legR.rotation.x = s;
    } else if (state !== 'dialog') {
      humanIdle(npc.model, performance.now() * 0.001, 0.9);
    }
  }

  for (const m of monsters) {
    if (m.dead) continue;
    m.cool = Math.max(0, m.cool - dt);
    const t = MONSTER_TYPES[m.type];
    const dist = Math.hypot(playerModel.position.x - m.model.position.x, playerModel.position.z - m.model.position.z);
    const big = m.type === 'golem' || m.type === 'troll';
    const aggro = m.type === 'kraken' ? 10.5 : big ? 9.5 : (t.boss ? 3.2 : 5.5);

    if (state === 'world' && dist < aggro && m.cool <= 0) {
      const dir = Math.atan2(
        playerModel.position.x - m.model.position.x,
        playerModel.position.z - m.model.position.z
      );
      const speed = m.type === 'kraken' ? 3.6 : big ? 4.3 : (t.boss ? 2.2 : 3.4);
      m.model.position.x += Math.sin(dir) * speed * dt;
      m.model.position.z += Math.cos(dir) * speed * dt;
      m.model.rotation.y = dir;
      setGltfClip(m.model, /run|walk/i);
    } else if (state === 'world') {
      m.timer -= dt;
      if (m.timer <= 0) {
        m.timer = rand(1.5, 4);
        m.dir = rand(0, Math.PI * 2);
        m.walking = (!t.boss || big) && Math.random() < 0.6;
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
      setGltfClip(m.model, m.walking ? /walk/i : /idle/i);
    }
    if (m.type === 'kraken') {
      const dx = m.model.position.x - POND.x, dz = m.model.position.z - POND.z;
      const dd = Math.hypot(dx, dz) || 1;
      const maxR = POND.r * 0.5;
      if (dd > maxR) {
        m.model.position.x = POND.x + (dx / dd) * maxR;
        m.model.position.z = POND.z + (dz / dd) * maxR;
      }
    } else {
      collide(m.model.position, 0.5);
    }
    if (state === 'world' && m.type !== 'bat' && m.type !== 'kraken' && m.type !== 'dragon'
        && m.type !== 'slimeking' && !(m.type === 'wolf' && m.model.userData.gltfHolder)) {
      m.model.position.y = terrainY(m.model.position.x, m.model.position.z);
    }

    if (dist > 55) {
    } else if (m.type === 'slime') {
      const body = m.model.userData.body;
      const sq = 1 + Math.sin(performance.now() * 0.006 + m.id) * 0.12;
      body.scale.set(1.05 * sq, 0.72 * (2 - sq), 1.05 * sq);
    } else if (m.type === 'bat') {
      const f = Math.sin(performance.now() * 0.02) * 0.6;
      m.model.userData.wings[0].rotation.z = f;
      m.model.userData.wings[1].rotation.z = -f;
      m.model.position.y = Math.abs(Math.sin(performance.now() * 0.003 + m.id)) * 0.4;
    } else if (m.type === 'wolf') {
      const tt = performance.now() * 0.001;
      if (m.model.userData.gltfHolder) {
        m.model.userData.gltfHolder.position.y = m.walking ? Math.abs(Math.sin(tt * 9)) * 0.08 : Math.sin(tt * 2.2) * 0.04;
        m.model.userData.gltfHolder.rotation.z = Math.sin(tt * 1.3) * 0.03;
      } else {
        m.model.userData.tail.rotation.x = Math.sin(tt * 2.5) * 0.3 - 0.15;
      const legs = m.model.userData.legs;
      if (legs) {
        const amp = m.walking ? 0.45 : 0.03;
        legs.forEach((leg, i) => { leg.rotation.x = Math.sin(tt * 9 + i * Math.PI * 0.5) * amp; });
      }
      m.model.position.y = m.walking ? Math.abs(Math.sin(tt * 9)) * 0.06 : 0;
      }
    } else if (m.type === 'golem') {
      const tt = performance.now() * 0.001 + m.id;
      if (!gltfActive(m.model)) golemIdleAnim(m.model, tt, false);
      m.chipT = (m.chipT || rand(2, 5)) - dt;
      if (m.chipT <= 0) {
        m.chipT = rand(3, 6);
        spawnBurst(m.model.position.clone().add(new THREE.Vector3(rand(-1.2, 1.2), rand(1.5, 3), rand(-0.8, 0.8))), {
          count: 2, color: 0x8f8578, speed: 1.1, size: 0.2, life: 0.8, gravity: 5,
        });
      }
    } else if (m.type === 'dragon') {
      const tt = performance.now() * 0.001 + m.id;
      const ws = m.model.userData.wings;
      if (ws) {
        ws[0].rotation.z = 0.15 + Math.sin(tt * 2.2) * 0.32;
        ws[1].rotation.z = -0.15 - Math.sin(tt * 2.2) * 0.32;
      }
      if (m.model.userData.tail) m.model.userData.tail.rotation.y = Math.sin(tt * 1.4) * 0.25;
      m.model.position.y = Math.abs(Math.sin(tt * 2.2)) * 0.05;
    } else if (m.type === 'goblin') {
      const tt = performance.now() * 0.001;
      const l = m.model.userData.limbs;
      if (l) {
        const amp = m.walking ? 0.5 : 0.06;
        l.armL.rotation.x = Math.sin(tt * 10 + m.id) * amp;
        l.armR.rotation.x = -Math.sin(tt * 10 + m.id) * amp;
        l.legL.rotation.x = -Math.sin(tt * 10 + m.id) * amp;
        l.legR.rotation.x = Math.sin(tt * 10 + m.id) * amp;
      }
      m.model.position.y = Math.abs(Math.sin(tt * 10)) * (m.walking ? 0.08 : 0.02);
    } else if (m.type === 'wraith') {
      const tt = performance.now() * 0.001;
      m.model.position.y = 0.35 + Math.sin(tt * 1.7 + m.id) * 0.18;
      if (m.model.userData.tail) {
        m.model.userData.tail.rotation.y = Math.sin(tt * 2.2 + m.id) * 0.35;
        m.model.userData.tail.scale.x = 1 + Math.sin(tt * 3.1) * 0.12;
      }
      const l = m.model.userData.limbs;
      if (l) {
        l.armL.rotation.x = -0.4 + Math.sin(tt * 1.9) * 0.12;
        l.armR.rotation.x = -0.4 + Math.sin(tt * 1.9 + 2) * 0.12;
      }
    } else if (m.type === 'kraken') {
      const tt = performance.now() * 0.001;
      const tents = m.model.userData.tentacles;
      if (tents) tents.forEach((tn, i) => {
        tn.root.rotation.x = Math.sin(tt * 1.2 + i * 0.9) * 0.08;
        tn.segs.forEach((sg, j) => { sg.rotation.x = sg.userData.baseX + Math.sin(tt * 1.8 + i * 1.3 + j * 0.8) * 0.05; });
      });
      const hd = m.model.userData.head;
      if (hd) hd.position.y = 1.42 + Math.sin(tt * 1.5) * 0.07;
      (m.model.userData.ripples || []).forEach((rp) => {
        const k = (tt * 0.4 + rp.userData.off) % 1;
        rp.scale.setScalar(0.5 + k * 3.1);
        rp.material.opacity = 0.42 * (1 - k);
      });
      m.model.position.y = 0;
      m.chipT = (m.chipT || rand(1, 3)) - dt;
      if (m.chipT <= 0) {
        m.chipT = rand(0.8, 2);
        spawnBurst(m.model.position.clone().add(new THREE.Vector3(rand(-2.2, 2.2), 0.3, rand(-2.2, 2.2))), {
          count: 4, color: 0x7ec8f2, speed: 1.6, size: 0.28, life: 0.5, gravity: 4,
        });
      }
    } else if (m.type === 'slimeking') {
      const tt = performance.now() * 0.001;
      slimekingIdleAnim(m.model, tt);
      m.chipT = (m.chipT || rand(1, 3)) - dt;
      if (m.chipT <= 0) {
        m.chipT = rand(1, 2.5);
        spawnBurst(m.model.position.clone().add(new THREE.Vector3(rand(-1.2, 1.2), 0.4, rand(-1.2, 1.2))), {
          count: 3, color: 0x7ee8a0, speed: 1.2, size: 0.2, life: 0.6, gravity: 4,
        });
      }
    } else if (m.type === 'spider') {
      spiderIdleAnim(m.model, performance.now() * 0.001);
    } else if (m.type === 'lich') {
      lichIdleAnim(m.model, performance.now() * 0.001);
    } else if (m.type === 'troll') {
      const tt = performance.now() * 0.001;
      if (!gltfActive(m.model)) trollIdleAnim(m.model, tt);
      m.chipT = (m.chipT || rand(1, 3)) - dt;
      if (m.chipT <= 0) {
        m.chipT = rand(1.2, 2.6);
        spawnBurst(m.model.position.clone().add(new THREE.Vector3(rand(-0.8, 0.8), 2.4, rand(-1, 0))), {
          count: 3, color: 0x9a958c, speed: 1.1, size: 0.2, life: 0.7, gravity: 4,
        });
      }
    }

    if (state === 'world' && encounterCool <= 0 && dist < (m.type === 'kraken' || m.type === 'dragon' ? 3.4 : 1.5) && m.cool <= 0) {
      startBattle(m);
    }
  }
}

function updateCamera(dt) {
  let desired, look;
  if (state === 'battle') {
    const t = performance.now() * 0.001;
    desired = new THREE.Vector3(ARENA.x + Math.sin(t * 0.25) * 1.4, 6.8, ARENA.z + 13.5);
    look = new THREE.Vector3(ARENA.x, 1.6, ARENA.z);
  } else if (buildMode && state === 'world') {
    // v3.16: CAMERA LIVRE do modo construcao (orbita o foco, nao depende do player)
    const bc = buildCam;
    look = new THREE.Vector3(bc.fx, 1.2, bc.fz);
    const cp = Math.cos(bc.pitch);
    desired = new THREE.Vector3(
      bc.fx + Math.sin(bc.yaw) * cp * bc.dist,
      1.2 + Math.sin(bc.pitch) * bc.dist,
      bc.fz + Math.cos(bc.yaw) * cp * bc.dist
    );
  } else {
    look = playerModel.position.clone().add(new THREE.Vector3(0, 1.4, 0));
    desired = camWorldPos(playerModel.position);
    const cdir = desired.clone().sub(look);
    const clen = cdir.length();
    if (clen > 0.5 && camBlockers.length) {
      camRay.set(look, cdir.clone().normalize());
      camRay.far = clen;
      const hits = camRay.intersectObjects(camBlockers, true);
      if (hits.length && hits[0].distance < clen) {
        desired = look.clone().add(cdir.normalize().multiplyScalar(Math.max(1.8, hits[0].distance - 1.4)));
        if (desired.y < 0.8) desired.y = 0.8;
      }
    }
  }
  const k = 1 - Math.exp(-dt * 4.5);
  camera.position.lerp(desired, k);
  camLook.lerp(look, k);
  camera.lookAt(camLook);
  if (shakeAmt > 0) {
    camera.position.x += rand(-1, 1) * 0.35 * shakeAmt;
    camera.position.y += rand(-1, 1) * 0.25 * shakeAmt;
  }
  const focus = state === 'battle' ? ARENA : (buildMode && state === 'world' ? new THREE.Vector3(buildCam.fx, 0, buildCam.fz) : playerModel.position);
  // v3.19.2 (fix REAL do piscar): o sol seguia o player TODO frame, mas no touch o
  // shadow map so atualizava a cada 2 frames (gFrameN & 1) = nos frames impares a
  // sombra ficava "atrasada" uma posicao do sol = TODAS as sombras vibravam 1x sim
  // 1x nao (pior no player, que esta colado na camera). Agora o sol anda em DEGRAUS
  // discretos de 4 unidades; no frame do degrau forcamos o shadow pass (zero
  // mismatch, e o custo medio da sombra fica IGUAL ou MENOR que antes).
  const SH_SNAP = 4;
  const sxx = Math.round(focus.x / SH_SNAP) * SH_SNAP;
  const szz = Math.round(focus.z / SH_SNAP) * SH_SNAP;
  if (sxx !== sunSnapX || szz !== sunSnapZ) { sunSnapX = sxx; sunSnapZ = szz; shadowDirty = true; }
  sun.position.set(sxx + 22, 32, szz + 14);
  sun.target.position.set(sxx, 0, szz);
  if (skyDome) skyDome.position.copy(camera.position);
}
const camLook = new THREE.Vector3(0, 0, 20);
// v3.19.2: controle do snap da sombra (fix do "player piscando ao andar")
let sunSnapX = 1e9, sunSnapZ = 1e9, shadowDirty = false;
const camRay = new THREE.Raycaster();
let camYaw = 0, camPitch = 0.87, camDist = 17;

function camWorldPos(focus) {
  const cp = Math.cos(camPitch);
  return new THREE.Vector3(
    focus.x + Math.sin(camYaw) * cp * camDist,
    focus.y + Math.sin(camPitch) * camDist,
    focus.z + Math.cos(camYaw) * cp * camDist
  );
}

function updateAmbient() {
  const t = performance.now() * 0.001;
  if (water) water.position.y = 0.3 + Math.sin(t * 1.4) * 0.04;
  if (wellWater) {
    wellWater.position.y = 0.5 + Math.sin(t * 2.1) * 0.015;
    wellWater.scale.setScalar(1 + Math.sin(t * 2.1) * 0.008);
  }
  windUniform.value = t;
  if (cloudMesh) {
    cloudMesh.position.x = playerModel.position.x * 0.92 + Math.sin(t * 0.02) * 6;
    cloudMesh.position.z = playerModel.position.z * 0.92;
  }
  if (campfireFlame) {
    const f = Math.sin(t * 9) * 0.5 + Math.sin(t * 23) * 0.2;
    campfireFlame.scale.set(1 + f * 0.15, 1 + f * 0.25, 1 + f * 0.15);
    if (campfireLight) campfireLight.intensity = 26 + f * 6;
    if (Math.random() < 0.1) spawnBurst(campfireFlame.getWorldPosition(new THREE.Vector3()), { count: 1, color: 0xffb040, speed: 1.1, size: 0.2, life: 0.7, gravity: -2.5 });
  }
  for (const fl of poiFlames) {
    const f = Math.sin(t * 10 + fl.userData.ph) * 0.5 + Math.sin(t * 21 + fl.userData.ph) * 0.2;
    fl.scale.set(1 + f * 0.18, 1 + f * 0.3, 1 + f * 0.18);
  }
  if (boatU) {
    boatU.position.y = 0.32 + Math.sin(t * 1.3) * 0.06;
    boatU.rotation.z = Math.sin(t * 0.9) * 0.05;
  }
  if (fireflies) {
    const attr = fireflies.geometry.attributes.position;
    for (let i = 0; i < attr.count; i++) {
      attr.setY(i, fireflyBase[i * 3 + 1] + Math.sin(t * 1.3 + i * 1.7) * 0.35);
      attr.setX(i, fireflyBase[i * 3] + Math.sin(t * 0.7 + i) * 0.3);
    }
    attr.needsUpdate = true;
  }
  for (let i = 0; i < arenaCrystals.length; i++) {
    const c = arenaCrystals[i];
    c.rotation.y = t * (0.4 + i * 0.06);
    c.position.y = c.userData.baseY + Math.sin(t * 1.2 + i * 2) * 0.25;
  }
}

// ---------- Main loop ----------
const clock = new THREE.Clock();
let fpsFrames = 0, fpsTime = 0;
const fpsEl = document.getElementById('fps');
// v3.20: TOQUE no contador de FPS cicla o modo de isolamento visual:
// 0 normal | 1 sem sombras | 2 sem armadura graft | 3 sem espada
// Se a vibracao para num modo, o culpado esta identificado na hora.
let dbgIso = 0;
let dbgIsoTxt = '';
function applyIsoMode() {
  if (typeof sun !== 'undefined' && sun) sun.castShadow = (dbgIso !== 1) && !buildMode;
  if (dbgIso === 2) {
    (playerModel.userData.armorParts || []).forEach((a) => { a.visible = false; });
    (playerModel.userData.helmetParts || []).forEach((h) => { h.visible = false; });
  } else if (typeof applyArmorVisual === 'function') {
    applyArmorVisual(playerModel, player.equip.armor); // restaura estado do equipamento
  }
  const sw = playerModel.userData.swordBack;
  if (sw) sw.visible = dbgIso !== 3;
  dbgIsoTxt = ['', ' [SEM-SOMBRA]', ' [SEM-ARMADURA]', ' [SEM-ESPADA]'][dbgIso] || '';
  if (typeof toast === 'function') toast(dbgIsoTxt ? 'Isolamento:' + dbgIsoTxt : 'Isolamento: normal', 2200);
}
if (fpsEl) fpsEl.addEventListener('pointerdown', () => { dbgIso = (dbgIso + 1) % 4; applyIsoMode(); });
// v3.13.2: resolucao adaptativa — se o FPS fica cronicamente baixo, o pixelRatio
// desce aos poucos (nunca abaixo de 0.55) e sobe de volta quando sobra folga.
const PIX_CAP = IS_TOUCH ? 1.1 : 1.75; // v3.18: cap do touch acompanha o inicial (1.1)
const PIX_MIN = 0.55;
let dynPix = Math.min(devicePixelRatio || 1, PIX_CAP);
let fpsAvg = 60, adaptTimer = 0;
let gFrameN = 0; // v3.17: contador de frames pro shadow-skip
// ---------- Modo construtor (G / botao 📐): mostra coordenadas exatas + grade ----------
// O dono liga, anda ate o lugar errado, manda print — e a gente corrige no ponto exato.
let buildMode = false;
let buildGrid = null;
let buildCarry = false, buildSel = null, buildRing = null;
// ============ v3.20 FASE 1: MARCADORES NUMERADOS ============
// No modo construcao cada construcao/objeto ganha um feixe de luz + numero flutuante
// (visivel ATRAVES das coisas) = todo mundo sabe exatamente o que e o que e onde esta.
// Cores: ciano = posicao padrao | ambar = posicao movida (pelo dono/override).
const buildMarkerGroup = new THREE.Group();
buildMarkerGroup.visible = false;
scene.add(buildMarkerGroup);
let buildMarkers = [];
function buildMarkerTex(n, color) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 96;
  const c = cv.getContext('2d');
  c.fillStyle = 'rgba(10,16,28,0.85)';
  c.beginPath(); c.arc(48, 48, 42, 0, Math.PI * 2); c.fill();
  c.lineWidth = 6; c.strokeStyle = color;
  c.beginPath(); c.arc(48, 48, 38, 0, Math.PI * 2); c.stroke();
  c.fillStyle = '#ffffff'; c.font = 'bold 46px monospace';
  c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillText(String(n), 48, 51);
  return new THREE.CanvasTexture(cv);
}
function rebuildBuildMarkers() {
  for (const m of buildMarkers) {
    buildMarkerGroup.remove(m.spr); buildMarkerGroup.remove(m.beam);
    if (m.spr.material.map) m.spr.material.map.dispose();
    m.spr.material.dispose(); m.beam.geometry.dispose(); m.beam.material.dispose();
  }
  buildMarkers = [];
  BUILD_ITEMS.forEach((it, i) => {
    const col = it.moved ? 0xffd75a : 0x7fe3ff;
    const spr = new THREE.Sprite(new THREE.SpriteMaterial({ map: buildMarkerTex(i + 1, it.moved ? '#ffd75a' : '#7fe3ff'), depthTest: false, transparent: true }));
    spr.scale.set(2.4, 2.4, 1); spr.renderOrder = 999;
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.07, 0.07, 8, 6),
      new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.38, depthWrite: false })
    );
    beam.renderOrder = 998;
    buildMarkerGroup.add(spr); buildMarkerGroup.add(beam);
    buildMarkers.push({ it, spr, beam });
  });
  syncBuildMarkers();
  console.log('[mapa] BUILD_ITEMS (' + BUILD_ITEMS.length + '):');
  BUILD_ITEMS.forEach((it, i) => console.log('  #' + (i + 1) + ' ' + it.name
    + ' x=' + Math.round(it.x) + ' z=' + Math.round(it.z) + ' rot=' + it.rotY.toFixed(2)
    + (it.moved ? ' [movida]' : '')));
}
function syncBuildMarkers() {
  for (const m of buildMarkers) {
    if (!m.it.holder) { m.spr.visible = false; m.beam.visible = false; continue; }
    m.spr.visible = true; m.beam.visible = true;
    m.spr.position.set(m.it.holder.position.x, 9.4, m.it.holder.position.z);
    m.beam.position.set(m.it.holder.position.x, 4.0, m.it.holder.position.z);
  }
}
// v3.16: MODO CONSTRUCAO com CAMERA LIVRE (pedido do dono) — quem navega e a camera,
// arrastando o dedo; o player fica parado. buildFocus e o "cursor" de selecao.
const buildCam = { fx: SPAWN.x, fz: SPAWN.z, yaw: 0, dist: 26, pitch: 0.72 };
let buildCursor = null;
function buildFocusPt() {
  return buildMode ? new THREE.Vector3(buildCam.fx, 0, buildCam.fz) : playerModel.position.clone();
}
const buildHud = document.getElementById('build-hud');
const buildInfo = document.getElementById('build-info');
function buildNearest() {
  const p = buildFocusPt();
  let best = null, bd = 30;
  for (const it of BUILD_ITEMS) {
    if (!it.holder) continue; // ainda carregando
    const d = Math.hypot(it.holder.position.x - p.x, it.holder.position.z - p.z);
    if (d < bd) { bd = d; best = it; }
  }
  return best;
}
// v3.17: pega o objeto que esta DEBAIXO do cursor azul (raycast camera->foco) em vez
// do mais perto por distancia. Antes: carregando A e apertando sobre B parecido, ele
// soltava A (parecia duplicar) e re-pegava A (distancia 0) em vez de B.
const buildRay = new THREE.Raycaster();
function buildPickTarget() {
  const fp = buildFocusPt();
  const dir = new THREE.Vector3(fp.x - camera.position.x, 1.6 - camera.position.y, fp.z - camera.position.z).normalize();
  buildRay.set(camera.position, dir);
  buildRay.far = 400;
  const holders = [];
  for (const it of BUILD_ITEMS) if (it.holder) holders.push(it.holder);
  const hits = buildRay.intersectObjects(holders, true);
  for (const h of hits) {
    let o = h.object;
    while (o) {
      for (const it of BUILD_ITEMS) if (it.holder === o) return it;
      o = o.parent;
    }
  }
  return null;
}
function applyBuildItem(it) {
  if (!it || !it.holder) return; // item ainda carregando: o retry do loadBuildOverrides volta
  it.holder.position.set(it.x, terrainY(it.x, it.z), it.z);
  it.holder.rotation.y = it.rotY;
  if (it.collider) { it.collider.x = it.x; it.collider.z = it.z; it.collider.rot = it.rotY; }
  if (it.interact) { it.interact.x = it.x; it.interact.z = it.z; }
}
function buildPick() {
  if (buildCarry && buildSel) {
    buildCarry = false;
    saveBuildOverrides();
    toast('Solto! ' + buildSel.name + ' em x=' + buildSel.x + ' z=' + buildSel.z + ' rot=' + Math.round(buildSel.rotY * 180 / Math.PI) + '\u00b0', 3000);
    return;
  }
  buildSel = buildPickTarget() || buildNearest();
  if (buildSel) { buildCarry = true; toast('Levantou: ' + buildSel.name + ' \u2014 ande ate o lugar e aperte F/botao de novo pra soltar', 3200); }
  else toast('Nenhuma construcao num raio de 30m', 2200);
}
function buildRotate(dir) {
  if (!buildSel) buildSel = buildNearest();
  if (!buildSel) { toast('Chegue perto de uma construcao (30m)', 2200); return; }
  buildSel.rotY += dir * Math.PI / 36; // v3.21: 5 graus por toque (dono: "ta virando muito")
  buildSel.moved = true;
  applyBuildItem(buildSel);
  saveBuildOverrides();
}
function buildCopyPositions() {
  const lines = BUILD_ITEMS.filter((it) => it.moved).map((it) => it.name + '#' + it.id + ' x=' + it.x + ' z=' + it.z + ' rot=' + it.rotY.toFixed(2));
  if (!lines.length) { toast('Nada movido ainda \u2014 pegue algo com F primeiro', 2400); return; }
  const txt = 'AETHERIA-BUILD v1 | ' + lines.join(' | ');
  try { navigator.clipboard.writeText(txt); } catch (e) {}
  toast('Copiado! Cola e me manda: ' + txt, 6000);
}
function saveBuildOverrides() {
  // v3.21: salva POR ID (indice fixo do registro, ordem deterministica) = cada entrada
  // cai SEMPRE na construcao certa. Antes era por NOME e havia 8 'house1' no registro:
  // sessoes antigas acumulavam entradas repetidas = varias casas empilhadas no mesmo
  // ponto ("casa 17/18 duplicando toda vez que seleciono").
  try {
    localStorage.setItem('aetheriaBuild', JSON.stringify(BUILD_ITEMS.filter((it) => it.moved).map((it) => ({ i: it.id, n: it.name, x: it.x, z: it.z, r: it.rotY }))));
  } catch (e) {}
}
// v3.21: entradas legadas (por nome) com coords ~iguais = lixo de sessoes antigas
// (era isso que empilhava as casas). Colapsa antes de aplicar.
function dedupeBuildData(data) {
  const out = [];
  for (const d of data) {
    if (d.i != null) { out.push(d); continue; }
    const dup = out.find((o) => o.i == null && o.n === d.n && Math.hypot(o.x - d.x, o.z - d.z) < 2.5);
    if (!dup) out.push(d);
  }
  return out;
}
// v3.15.1: posicoes corrigidas PELO PROPRIO DONO com o modo construcao (codigo AETHERIA-BUILD
// v1 mandado no chat) — viram PADRAO do jogo: todo mundo ve a vila organizada igual.
const BUILD_DEFAULTS = [
  { n: 'market', x: 31, z: 82, r: -0.32 },
  { n: 'barracks', x: 19, z: 71, r: -6.43 },
  { n: 'barrel', x: -3, z: 73, r: 5.51 },
  { n: 'barrel', x: -6, z: 75, r: 0.98 },
  { n: 'house1', x: 25, z: 72, r: -6.19 },
  { n: 'house2', x: 19, z: 82, r: 0.07 },
  { n: 'bell_tower', x: 12, z: 70, r: 0.17 },
];
function loadBuildOverrides(attempt) {
  attempt = attempt || 0;
  let data = [];
  try { data = JSON.parse(localStorage.getItem('aetheriaBuild') || '[]'); } catch (e) { return; }
  if (!data.length) data = BUILD_DEFAULTS; // sem save local: aplica as posicoes fixas do dono
  data = dedupeBuildData(data);
  let applied = 0;
  for (const d of data) {
    if (d.i != null) {
      // v3.21: formato novo — ID EXATO da construcao (nunca mais cai na errada)
      const it = BUILD_ITEMS.find((i2) => i2.id === d.i);
      if (!it || !it.holder) continue; // ainda carregando: o retry volta
      if (Math.hypot(it.x - d.x, it.z - d.z) < 0.01 && Math.abs(it.rotY - d.r) < 0.001) { applied++; continue; }
      it.x = d.x; it.z = d.z; it.rotY = d.r; it.moved = true; applyBuildItem(it); applied++;
    } else {
      // legado (so nome): entra com esse nome AINDA NAO movida mais PROXIMA das
      // coords salvas (reconstroi a intencao do dono) + sem duplicar
      let best = null, bd = 250;
      for (const i2 of BUILD_ITEMS) {
        if (i2.name !== d.n || i2.moved || !i2.holder) continue;
        const dd = Math.hypot(i2.x - d.x, i2.z - d.z);
        if (dd < bd) { bd = dd; best = i2; }
      }
      if (best) { best.x = d.x; best.z = d.z; best.rotY = d.r; best.moved = true; applyBuildItem(best); applied++; }
    }
  }
  if (applied < data.length && attempt < 30) setTimeout(() => loadBuildOverrides(attempt + 1), 600);
}
function toggleBuildMode() {
  buildMode = !buildMode;
  // v3.20 FASE 1: marcadores numerados ligados/desligados junto com o modo
  if (buildMode) { rebuildBuildMarkers(); buildMarkerGroup.visible = true; }
  else buildMarkerGroup.visible = false;
  if (buildMode && !buildGrid) {
    buildGrid = new THREE.GridHelper(1080, 54, 0x9fd4ea, 0x3a5a7a); // celas de 20m
    buildGrid.material.transparent = true;
    buildGrid.material.opacity = 0.22;
    buildGrid.material.depthWrite = false;
    buildGrid.position.y = 0.06;
    scene.add(buildGrid);
  }
  if (buildGrid) buildGrid.visible = buildMode;
  if (buildMode && !buildRing) {
    buildRing = new THREE.Mesh(new THREE.RingGeometry(2.7, 3.2, 26), new THREE.MeshBasicMaterial({ color: 0xffd75a, transparent: true, opacity: 0.75, side: THREE.DoubleSide, depthWrite: false }));
    buildRing.rotation.x = -Math.PI / 2;
    buildRing.visible = false;
    scene.add(buildRing);
  }
  if (buildRing) buildRing.visible = false;
  if (buildMode && !buildCursor) {
    buildCursor = new THREE.Mesh(new THREE.RingGeometry(1.1, 1.45, 24), new THREE.MeshBasicMaterial({ color: 0x7fe3ff, transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false }));
    buildCursor.rotation.x = -Math.PI / 2;
    scene.add(buildCursor);
  }
  if (buildCursor) buildCursor.visible = buildMode;
  if (buildMode) { // camera livre comeca no player
    buildCam.fx = playerModel.position.x;
    buildCam.fz = playerModel.position.z;
    buildCam.yaw = camYaw;
    buildCam.dist = 26;
  }
  if (!buildMode && buildCarry) buildCarry = false; // desligou o modo: solta o que estava carregando
  // v3.18: dentro do editor o visual entra em "modo leve" (sem sombra dinamica e
  // resolucao 0.85) — posicionar objeto nao precisa de sombra, precisa de FPS.
  if (typeof sun !== 'undefined' && sun) sun.castShadow = !buildMode;
  applyRegion(); // FASE 2: editor mostra a vila inteira independente da regiao
  if (buildMode) renderer.setPixelRatio(Math.min(dynPix || 1, 0.85));
  else renderer.setPixelRatio(dynPix || 1);
  if (buildHud) buildHud.classList.toggle('hidden', !buildMode);
  document.body.classList.toggle('buildcam', buildMode); // esconde joystick/barras/botoes (só HUD de construcao)
  if (buildMode && typeof toast === 'function') toast('MODO CONSTRUCAO! Arrasta pra navegar, pinça pra zoom. 📍 pega/solta, ↺↻ gira, 📋 copia. ✕ sai', 5000);
}
function updateBuildHud() {
  if (!buildMode || !buildHud) return;
  // pan fino por teclado (desktop): WASD/setas movem o FOCO da camera livre
  const panK = 26 * lastDt;
  let px = 0, pz = 0;
  if (keys['w'] || keys['arrowup']) pz -= 1;
  if (keys['s'] || keys['arrowdown']) pz += 1;
  if (keys['a'] || keys['arrowleft']) px -= 1;
  if (keys['d'] || keys['arrowright']) px += 1;
  if (px || pz) {
    const cs = Math.cos(buildCam.yaw), sn = Math.sin(buildCam.yaw);
    buildCam.fx = clamp(buildCam.fx + (px * cs + pz * sn) * panK, -520, 520);
    buildCam.fz = clamp(buildCam.fz + (-px * sn + pz * cs) * panK, -520, 520);
  }
  const p = buildFocusPt();
  const zones = [
    ['Vila', VILLAGE], ['Fazenda', FARM], ['Ruinas', RUINS], ['Cemiterio', GRAVEYARD],
    ['Acampamento goblin', CAMP], ['Lago', POND], ['Pantano', SWAMP], ['Floresta', DEEPFOREST],
    ['Montanha do Ciclope', MOUNTAIN], ['Arena', ARENA], ['Fonte/Horse', HORSE_SPOT],
  ];
  let best = ['meio do mapa', 1e9];
  for (const [nm, c] of zones) {
    const d = Math.hypot(p.x - c.x, p.z - c.z);
    if (d < best[1]) best = [nm, d];
  }
  let extra = '';
  if (buildCarry && buildSel) {
    buildSel.moved = true;
    buildSel.x = Math.round(p.x); // v3.16: solta no FOCO da camera livre (cursor azul)
    buildSel.z = Math.round(p.z);
    applyBuildItem(buildSel);
    extra = ' | 📍 levando: ' + buildSel.name + ' x=' + buildSel.x + ' z=' + buildSel.z +
      ' rot=' + Math.round(buildSel.rotY * 180 / Math.PI) + '\u00b0 (F solta)';
  } else if (buildSel) {
    const d = Math.hypot(buildSel.holder.position.x - p.x, buildSel.holder.position.z - p.z);
    if (d > 34) buildSel = null;
    else extra = ' | ' + buildSel.name + ' (F pega, R/T gira)';
  }
  if (!extra) {
    const n = buildNearest();
    if (n) extra = ' | construcao perto: ' + n.name;
  }
  if (buildInfo) buildInfo.textContent = '📐 x: ' + Math.round(p.x) + '   z: ' + Math.round(p.z) +
    '   |   perto de: ' + best[0] + ' (' + Math.round(best[1]) + 'm)' + extra;
  syncBuildMarkers(); // v3.20: marcador acompanha o objeto sendo carregado
  if (buildRing) {
    if (buildSel) {
      buildRing.visible = true;
      buildRing.position.set(buildSel.holder.position.x, terrainY(buildSel.holder.position.x, buildSel.holder.position.z) + 0.15, buildSel.holder.position.z);
    } else buildRing.visible = false;
  }
  if (buildCursor) {
    buildCursor.visible = true;
    buildCursor.position.set(buildCam.fx, 0.12, buildCam.fz);
  }
}

let mmThrottle = 0;
let lastDt = 0.016; // dt do ultimo frame (pro pan do modo construcao)
function animate() {
  requestAnimationFrame(animate);
  const rawDt = clock.getDelta();
  const dt = Math.min(rawDt, 0.05);
  lastDt = dt;
  mmThrottle -= dt;
  if (fpsEl) {
    fpsFrames++;
    fpsTime += rawDt;
    if (fpsTime >= 0.5) {
      const fps = fpsFrames / fpsTime;
      // v3.19.1: dono consegue VER se o clipe oscila (logic) ou fica fixo (visual)
      fpsEl.textContent = Math.min(120, Math.round(fps)) + ' FPS' + (dbgMove ? ' | ' + dbgMove : '') + (dbgIsoTxt || '');
      fpsAvg = fpsAvg * 0.6 + fps * 0.4;
      adaptTimer += fpsTime;
      if (adaptTimer >= 2) {
        adaptTimer = 0;
        const cap = Math.min(devicePixelRatio || 1, PIX_CAP);
        if (fpsAvg < 27 && dynPix > PIX_MIN) {
          dynPix = Math.max(PIX_MIN, dynPix - 0.15);
          renderer.setPixelRatio(dynPix);
        } else if (fpsAvg > 45 && dynPix < cap) {
          dynPix = Math.min(cap, dynPix + 0.1);
          renderer.setPixelRatio(dynPix);
        }
      }
      fpsFrames = 0;
      fpsTime = 0;
    }
  }
  updateTweens(dt);
  updateAmbient();
  updateParticles(dt);
  for (const mx of activeMixers) mx.update(dt);
  shakeAmt = Math.max(0, shakeAmt - dt * 2.4);
  if (titleFxOn) tickTitleFx(dt);

  if (state === 'world') {
    encounterCool = Math.max(0, encounterCool - dt);
    const beforeEn = Math.floor(player.en);
    player.en = Math.min(player.maxEn, player.en + dt * 3.5);
    if (Math.floor(player.en) !== beforeEn) updateHud();
    updatePlayer(dt);
    // v3.18: no MODO CONSTRUCAO o mundo congela (monstros/particulas/interacao/minimapa
    // nao atualizam) — o processamento todo sobra pra camera/edicao = FPS alto no editor
    if (!buildMode) { updateEntities(dt); updateInteractHint(); }
    if (!buildMode && mmThrottle <= 0) { drawMinimap(); mmThrottle = 0.12; }
  } else if (state === 'battle') {
    updateEntities(dt);
    updateBattleIdle();
  } else if (state === 'dialog') {
    updateEntities(dt);
    if (mmThrottle <= 0) { drawMinimap(); mmThrottle = 0.12; }
  }

  updateBuildHud();
  updateCamera(dt);
  // v3.17: no touch o mapa de sombra atualiza a cada 2 frames (metade do custo do
  // shadow pass, o olho nao percebe sombra a 30Hz)
  gFrameN++;
  if (IS_TOUCH) {
    renderer.shadowMap.autoUpdate = false;
    // v3.19.2: atualiza NA HORA quando o sol anda um degrau
    // v3.20: e TODO frame enquanto o player anda (a sombra do proprio player
    // defasada 1 frame = vibracao embaixo dos pes; parado volta pro ritmo economico)
    renderer.shadowMap.needsUpdate = shadowDirty || playerMovedNow || ((gFrameN & 1) === 0);
    shadowDirty = false;
    playerMovedNow = false;
  }
  renderer.render(scene, camera);
}

// ---------- Touch controls ----------
function unlockAudio() {
  try {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();
  } catch (e) { /* audio unavailable */ }
}

if (IS_TOUCH) document.body.classList.add('touch');

const joyZone = document.getElementById('joystick');
const joyStick = document.getElementById('stick');
if (joyZone) {
  let joyId = null;
  const setJoy = (e) => {
    const r = joyZone.getBoundingClientRect();
    let dx = e.clientX - (r.left + r.width / 2);
    let dy = e.clientY - (r.top + r.height / 2);
    const max = r.width / 2 - 16;
    const len = Math.hypot(dx, dy);
    if (len > max) { dx = (dx / len) * max; dy = (dy / len) * max; }
    joyStick.style.transform = `translate(${dx}px, ${dy}px)`;
    touchVec = Math.hypot(dx, dy) < 7 ? null : { x: dx / max, y: dy / max };
  };
  joyZone.addEventListener('pointerdown', (e) => {
    joyId = e.pointerId;
    joyZone.setPointerCapture(e.pointerId);
    unlockAudio();
    setJoy(e);
    e.preventDefault();
  });
  joyZone.addEventListener('pointermove', (e) => { if (e.pointerId === joyId) setJoy(e); });
  const endJoy = (e) => {
    if (e.pointerId !== joyId) return;
    joyId = null;
    touchVec = null;
    joyStick.style.transform = 'translate(0px, 0px)';
  };
  joyZone.addEventListener('pointerup', endJoy);
  joyZone.addEventListener('pointercancel', endJoy);
}

const camPointers = new Map();
let pinchD0 = 0, pinchDist0 = 0, twistLast = null, pinchLast = 0, panLast = null;
canvas.addEventListener('pointerdown', (e) => {
  if (state !== 'world') return;
  canvas.setPointerCapture(e.pointerId);
  camPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (camPointers.size === 2) {
    const [a, b] = [...camPointers.values()];
    pinchD0 = Math.hypot(a.x - b.x, a.y - b.y);
    pinchDist0 = buildMode ? buildCam.dist : camDist; // v3.17: no build a pinca controla o zoom do buildCam
    twistLast = Math.atan2(b.y - a.y, b.x - a.x);
    pinchLast = pinchD0;
    panLast = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  }
});
canvas.addEventListener('pointermove', (e) => {
  const p = camPointers.get(e.pointerId);
  if (!p) return;
  const dx = e.clientX - p.x, dy = e.clientY - p.y;
  p.x = e.clientX; p.y = e.clientY;
  if (buildMode && state === 'world') {
    // v3.16: no modo construcao o ARRASTO NAVEGA (estilo mapa): 1 dedo = pan do foco,
    // 2 dedos = pinca zoom + girar. O player fica parado.
    if (camPointers.size === 1) {
      const s = buildCam.dist * 0.0013;
      const fx = -Math.sin(buildCam.yaw), fz = -Math.cos(buildCam.yaw); // pra onde a camera olha
      const rx = Math.cos(buildCam.yaw), rz = -Math.sin(buildCam.yaw);  // direita da tela
      buildCam.fx = clamp(buildCam.fx + (-rx * dx + fx * dy) * s, -520, 520);
      buildCam.fz = clamp(buildCam.fz + (-rz * dx + fz * dy) * s, -520, 520);
    } else if (camPointers.size === 2) {
      // v3.17: pinca ZOOM absoluta (antes multiplicava toda hora = disparada), TWIST
      // (girar os 2 dedos) roda a camera e arrastar os 2 juntos da pan. Fix do
      // "nao consigo virar a camera".
      const [a, b] = [...camPointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinchD0 > 4 && d > 4) buildCam.dist = clamp(pinchDist0 * (pinchD0 / d), 9, 70);
      const ang = Math.atan2(b.y - a.y, b.x - a.x);
      if (twistLast !== null) {
        let da = ang - twistLast;
        if (da > Math.PI) da -= Math.PI * 2;
        if (da < -Math.PI) da += Math.PI * 2;
        buildCam.yaw -= da;
      }
      twistLast = ang;
      if (panLast) {
        const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
        const pdx = mx - panLast.x, pdy = my - panLast.y;
        const s = buildCam.dist * 0.0013;
        const fx = -Math.sin(buildCam.yaw), fz = -Math.cos(buildCam.yaw);
        const rx = Math.cos(buildCam.yaw), rz = -Math.sin(buildCam.yaw);
        buildCam.fx = clamp(buildCam.fx + (-rx * pdx + fx * pdy) * s, -520, 520);
        buildCam.fz = clamp(buildCam.fz + (-rz * pdx + fz * pdy) * s, -520, 520);
        panLast = { x: mx, y: my };
      }
    }
    return;
  }
  if (camPointers.size === 1) {
    camYaw -= dx * 0.0052;
    camPitch = clamp(camPitch + dy * 0.0042, 0.2, 1.32);
  } else if (camPointers.size === 2) {
    const [a, b] = [...camPointers.values()];
    const d = Math.hypot(a.x - b.x, a.y - b.y);
    if (pinchD0 > 4) camDist = clamp(pinchDist0 * (pinchD0 / d), 5.5, 34);
  }
});
const endCamPointer = (e) => {
  if (camPointers.delete(e.pointerId)) { pinchD0 = 0; twistLast = null; panLast = null; }
};
canvas.addEventListener('pointerup', endCamPointer);
canvas.addEventListener('pointercancel', endCamPointer);
addEventListener('wheel', (e) => {
  if (state !== 'world') return;
  if (buildMode) { buildCam.dist = clamp(buildCam.dist + e.deltaY * 0.03, 9, 70); return; }
  camDist = clamp(camDist + e.deltaY * 0.02, 5.5, 34);
}, { passive: true });

const mbE = document.getElementById('mb-e');
const mbMenu = document.getElementById('mb-menu');
if (mbE) mbE.addEventListener('pointerdown', (e) => { e.preventDefault(); unlockAudio(); onKeyPress('e'); });
if (mbMenu) mbMenu.addEventListener('pointerdown', (e) => { e.preventDefault(); unlockAudio(); onKeyPress('escape'); });
const mbMap = document.getElementById('mb-map');
if (mbMap) mbMap.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  unlockAudio();
  if (state === 'map') closeBigmap();
  else openBigmap();
});
const mbBuild = document.getElementById('mb-build');
if (mbBuild) mbBuild.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  unlockAudio();
  toggleBuildMode();
});
const bbPick = document.getElementById('bb-pick');
const bbRotl = document.getElementById('bb-rotl');
const bbRotr = document.getElementById('bb-rotr');
const bbCopy = document.getElementById('bb-copy');
if (bbPick) bbPick.addEventListener('pointerdown', (e) => { e.preventDefault(); buildPick(); });
if (bbRotl) bbRotl.addEventListener('pointerdown', (e) => { e.preventDefault(); buildRotate(-1); });
if (bbRotr) bbRotr.addEventListener('pointerdown', (e) => { e.preventDefault(); buildRotate(1); });
if (bbCopy) bbCopy.addEventListener('pointerdown', (e) => { e.preventDefault(); buildCopyPositions(); });
const bbExit = document.getElementById('bb-exit');
if (bbExit) bbExit.addEventListener('pointerdown', (e) => { e.preventDefault(); unlockAudio(); toggleBuildMode(); });
const bbCaml = document.getElementById('bb-caml');
const bbCamr = document.getElementById('bb-camr');
if (bbCaml) bbCaml.addEventListener('pointerdown', (e) => { e.preventDefault(); buildCam.yaw += Math.PI / 8; });
if (bbCamr) bbCamr.addEventListener('pointerdown', (e) => { e.preventDefault(); buildCam.yaw -= Math.PI / 8; });
setTimeout(() => loadBuildOverrides(), 1500); // aplica posicoes salvas no celular do dono

dialogEl.addEventListener('click', () => { if (state === 'dialog') advanceDialog(); });

// ---------- Muralha da vila (estilo AoT: muralha alta, 4 portoes, torres de esquina) ----------
function buildVillageWall() {
  const R = 36, H = 9, TH = 2.6, SEG = 60;
  const VZ = VILLAGE.z;
  const gates = [Math.PI / 2, -Math.PI / 2, -0.111, 2.763]; // N, S, Oeste (z~93), Leste (z~76)
  const wallM = mat(0x8f887a);
  const darkM = mat(0x6e675c);
  const geos = [];
  // FIX v3.15 (buraco enorme): antes a grade fixa de 60 segmentos com skip por distancia
  // NAO garantia fechamento contra os pilares (vao de ate ~1.5m dependendo do alinhamento).
  // Agora cada arco ENTRE portoes e preenchido por segmentos distribuidos exatamente
  // da face interna de um pilar a face interna do outro -> fecha sempre dos dois lados.
  const OPEN = (7.5 - 1.6) / R; // ate a face interna do pilar (pilar a 7.5/R, meia-largura 1.6)
  const segLen = 2 * Math.PI * R / SEG;
  const gs = [...gates].sort((a, b) => a - b);
  for (let gi = 0; gi < gs.length; gi++) {
    const a0 = gs[gi] + OPEN;
    const a1 = (gi + 1 < gs.length ? gs[gi + 1] : gs[0] + Math.PI * 2) - OPEN;
    const span = a1 - a0;
    if (span <= 0.02) continue;
    const n = Math.max(1, Math.round((span * R) / segLen));
    const w = span / n; // largura angular de cada segmento
    for (let j = 0; j < n; j++) {
      const am = a0 + w * (j + 0.5);
      const x = Math.cos(am) * R, z = VZ + Math.sin(am) * R;
      const len = w * R + 0.25; // pequena sobreposicao pra nao ter fresta
      const ry = -(am + Math.PI / 2);
      const g = new THREE.BoxGeometry(len, H, TH);
      g.rotateY(ry);
      g.translate(x, H / 2, z);
      geos.push(g);
      for (const s of [-1, 1]) { // ameias no topo
        const da = (s * (len / 2 - 1.1)) / R;
        const mg = new THREE.BoxGeometry(1.4, 1.15, TH);
        mg.rotateY(ry);
        mg.translate(Math.cos(am + da) * R, H + 0.57, VZ + Math.sin(am + da) * R);
        geos.push(mg);
      }
      colliders.push({ x, z, hw: len / 2 + 0.2, hd: TH / 2 + 0.2, rot: ry });
    }
  }
  const wallMesh = new THREE.Mesh(mergeGeometries(geos), wallM);
  wallMesh.castShadow = wallMesh.receiveShadow = true;
  villageAdd(wallMesh);
  // torres de portao + verga sobre o vao
  const gateM = mat(0x7a7368);
  for (const ga of gates) {
    const lx = Math.cos(ga) * R, lz = VZ + Math.sin(ga) * R;
    for (const s of [-1, 1]) {
      const pa = ga + s * (7.5 / R);
      const px = Math.cos(pa) * R, pz = VZ + Math.sin(pa) * R;
      const pil = new THREE.Mesh(new THREE.BoxGeometry(3.2, H + 4, 3.2), gateM);
      pil.position.set(px, (H + 4) / 2, pz);
      pil.castShadow = pil.receiveShadow = true;
      villageAdd(pil);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(4.1, 0.9, 4.1), darkM);
      cap.position.set(px, H + 4.4, pz);
      cap.castShadow = true;
      villageAdd(cap);
      colliders.push({ x: px, z: pz, hw: 1.85, hd: 1.85, rot: 0 });
    }
    // FIX v3.15 (retangulos voando): a verga ficava com rotation.y=-ga -> apontava RADIAL
    // pra fora da muralha, atravessando o portao. Correto: tangencial, -(ga+PI/2), apoiada
    // nos pilares (vao centro-a-centro ~14.9m -> viga 15.8) logo acima do topo da muralha.
    const beam = new THREE.Mesh(new THREE.BoxGeometry(15.8, 1.5, TH), darkM);
    beam.position.set(lx, H + 0.75, lz);
    beam.rotation.y = -(ga + Math.PI / 2);
    beam.castShadow = true;
    villageAdd(beam);
  }
  // 4 torres de esquina com telhado
  const twM = mat(0x857e70);
  for (let k = 0; k < 4; k++) {
    const a = Math.PI / 4 + k * Math.PI / 2;
    const tx = Math.cos(a) * (R + 0.8), tz = VZ + Math.sin(a) * (R + 0.8);
    const tw = new THREE.Mesh(new THREE.CylinderGeometry(3.1, 3.5, 12.5, 10), twM);
    tw.position.set(tx, 6.25, tz);
    tw.castShadow = tw.receiveShadow = true;
    villageAdd(tw);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(4.1, 2.6, 10), darkM);
    roof.position.set(tx, 13.8, tz);
    roof.castShadow = true;
    villageAdd(roof);
    colliders.push({ x: tx, z: tz, r: 3.5 });
  }
}

// ---------- Decoracao interna da vila ampliada (becos, arvores, matos) ----------
function buildVillageDeco() {
  // becos de terra circulos colados no chao
  const alleys = [[0, 96, 7], [-9, 102, 5], [10, 100, 5], [0, 60, 6], [13, 76, 5], [-14, 76, 5], [26, 80, 5], [-26, 84, 5], [16, 97, 4], [-22, 92, 4]];
  const geos = [];
  for (const [x, z, r] of alleys) {
    const g = new THREE.CircleGeometry(r, 16);
    g.rotateX(-Math.PI / 2);
    g.translate(x, terrainY(x, z) + 0.07, z); // acima das estradas (0.05) pra nao piscar
    geos.push(g);
  }
  const alleysMesh = new THREE.Mesh(mergeGeometries(geos), new THREE.MeshLambertMaterial({ color: 0xc2a06e }));
  alleysMesh.receiveShadow = true;
  villageInteriorAdd(alleysMesh);
  // v3.21 (pedido do dono): vegetacao da vila MOVEVEL no modo construcao.
  // Antes era tudo mergiado em 1 mesh (imovel); agora cada arvore/arbusto/ferna/
  // mato e um item individual no BUILD_ITEMS. O material vem do cache compartilhado
  // (ja com vento do scatter global) = animacao de vento preservada.
  // arvores dentro da muralha (cantos e becos) — altura nativa tree1 = 9.44
  const vTrees = [[-28, 64, 0.75, 1], [27, 99, 0.7, 2], [-25, 96, 0.65, 0], [30, 68, 0.7, 3], [-9, 108, 0.6, 1], [12, 107, 0.65, 2], [-34, 84, 0.72, 1], [34, 86, 0.7, 3], [-6, 52, 0.68, 0], [8, 112, 0.66, 2]];
  vTrees.forEach(([x, z, sc, rot]) => placeGltf('models/tree1.glb', x, z, 9.44 * sc, rot, { r: 0.5, item: true, name: 'tree_v' }));
  // matos/baixos espalhados — altura nativa bush = 1.58
  const vBush = [[-24, 88, 1.1, 0.5], [24, 88, 1.2, 2.1], [-8, 58, 1, 1.2], [8, 58, 1.1, 3], [-28, 76, 1.2, 0.8], [28, 84, 1, 2], [-16, 56, 1, 1], [18, 106, 1.1, 2.4], [-26, 100, 1.2, 0.3], [12, 54, 1, 1.7]];
  vBush.forEach(([x, z, sc, rot]) => placeGltf('models/bush.glb', x, z, 1.58 * sc, rot, { item: true, noShadow: true, name: 'bush_v' }));
  // fernas e grama alta GLB com vento, nos becos e cantos da vila — nat: fern 2.69 / tall 1.87
  const vFern = [[-20, 84, 0.26, 1.1], [22, 90, 0.28, 4.2], [-14, 62, 0.22, 2.8], [14, 60, 0.24, 0.6], [26, 104, 0.3, 5.5], [-26, 108, 0.25, 2.2], [24, 58, 0.24, 3.1]];
  vFern.forEach(([x, z, sc, rot]) => placeGltf('models/fern.glb', x, z, 2.69 * sc, rot, { item: true, noShadow: true, name: 'fern_v' }));
  const vTall = [[-10, 96, 1.0, 0.4], [10, 92, 1.1, 3.3], [-22, 92, 0.9, 1.9], [20, 78, 1.0, 5.1], [-4, 110, 1.1, 2.6], [6, 56, 0.95, 4.4], [-16, 106, 1.0, 0.9], [24, 60, 1.05, 3.7]];
  vTall.forEach(([x, z, sc, rot]) => placeGltf('models/tallgrass.glb', x, z, 1.87 * sc, rot, { item: true, noShadow: true, name: 'tall_v' }));
}

// ======================================================================
// FASE 2 (v3.22, ajustes v3.23/v3.24): VILA COMO REGIAO SEPARADA — estilo Ocarina of Time.
// Fora da vila TUDO dela some (muralha, casas, NPCs, colisores) = o peso
// sai do mapa principal (perf). MESMA grade de coordenadas: save, minimapa
// e modo construcao intactos. Portoes FECHADOS: so entra/sai interagindo,
// com fade escuro. Nada de cair no vazio: o teleport e sempre do lado
// certo do portao mais proximo, 4.5m alem da barreira.
// ======================================================================
const villageStatics = []; // CASCA da vila (muralha, torres, vergas) — sempre visivel e com textura
const villageInterior = []; // INTERIOR da vila (becos, cercas, barracas, fogueira) — vira borrao de fora
let curRegion = 'mundo';   // 'mundo' | 'vila'
const gateList = [];       // interactables dos 4 portoes
const VILLAGE_GATES = [Math.PI / 2, -Math.PI / 2, -0.111, 2.763]; // N, S, Oeste, Leste (idem buildVillageWall)
const GATE_R = 36;         // raio da muralha
function villageAdd(o) { scene.add(o); villageStatics.push(o); }
function villageInteriorAdd(o) { scene.add(o); villageInterior.push(o); }

function applyRegion() {
  // v3.23 (dono): a vila NAO fica invisivel — muralha/casas/NPCs continuam visiveis
  // de fora (ela existe no mundo, da pra ver tudo de longe). O que separa os
  // ambientes e o PORTAO DE MADEIRA fechado: so entra/sai interagindo (E).
  // NPCs continuam sem pensar enquanto o player esta fora (perf, tudo dentro da
  // muralha mesmo). Colisores ficam SEMPRE ligados = nada de entrar no invisivel.
  const inV = curRegion === 'vila' || (typeof buildMode !== 'undefined' && buildMode);
  for (const it of gateList) it.label = inV ? 'Sair da vila' : 'Entrar na vila';
  for (const b of BUILD_ITEMS) {
    if (!b.holder) continue;
    b.vreg = Math.hypot(b.holder.position.x - VILLAGE.x, b.holder.position.z - VILLAGE.z) < 44 ? 'vila' : 'mundo';
  }
  for (const npc of npcs) {
    if (npc.vreg === 'vila') npc.model.visible = true;
  }
  setVillageBlur(!inV); // v3.24: de fora o interior vira borrao (muralha continua normal)
}

// ---------- MODO BORRAO (v3.24): de fora, o interior da vira "um borrao sem textura" ----------
// A muralha/portoes continuam normais (a vila existe no horizonte), mas casas, NPCs,
// vegetacao e props perdem textura (1 material liso compartilhado = menos troca de
// textura/shader na GPU) e saem do shadow pass (castShadow off). Ao entrar, tudo
// volta ao original (material guardado por mesh).
const blurMat = new THREE.MeshLambertMaterial({ color: 0xa89a86 });
function swapBlur(root, on) {
  root.traverse((o) => {
    if (!o.isMesh || o.isSkinnedMesh) return;
    if (on) {
      if (!o.userData._oMat) {
        o.userData._oMat = o.material;
        o.userData._oCast = o.castShadow;
        o.userData._oRecv = o.receiveShadow;
      }
      o.material = blurMat;
      o.castShadow = false;
      o.receiveShadow = false;
    } else if (o.userData._oMat) {
      o.material = o.userData._oMat;
      o.castShadow = o.userData._oCast;
      o.receiveShadow = o.userData._oRecv;
    }
  });
}
function setVillageBlur(on) {
  for (const o of villageInterior) swapBlur(o, on);
  for (const b of BUILD_ITEMS) {
    if (b.vreg === 'vila' && b.holder) swapBlur(b.holder, on);
  }
  for (const npc of npcs) {
    if (npc.vreg === 'vila') swapBlur(npc.model, on);
  }
}

// ---------- Portoes de madeira (visiveis, fechados, sem atravessar nada) ----------
const gateDoors = [];
function buildGateDoors() {
  const doorM = mat(0x7a5230, { map: TEX.bark });
  const bandM = mat(0x4a3423);
  for (const ga of VILLAGE_GATES) {
    const gx = Math.cos(ga) * GATE_R, gz = VILLAGE.z + Math.sin(ga) * GATE_R;
    const grp = new THREE.Group();
    grp.position.set(gx, 0, gz);
    grp.rotation.y = -(ga + Math.PI / 2); // X = tangencial (mesmo eixo da verga)
    const doors = [];
    for (const s of [-1, 1]) {
      const dg = new THREE.BoxGeometry(5.9, 9.0, 0.45); // v3.25: 9.0 de altura = mesma da muralha (antes 8.0 deixava fresta de 1m no topo do vao)
      dg.translate(-s * 2.95, 4.5, 0); // FIX v3.24: a folha cresce PRO CENTRO (antes crescia pra fora = portao 'aberto'); v3.25: y 4.5 = base no chao, topo em 9.0
      const d = new THREE.Mesh(dg, doorM);
      d.position.set(s * 5.9, 0, 0);
      d.castShadow = d.receiveShadow = true;
      for (const by of [2.3, 5.6]) { // travessas de ferro
        const band = new THREE.Mesh(new THREE.BoxGeometry(5.9, 0.26, 0.56), bandM);
        band.position.set(-s * 2.95, by, 0);
        d.add(band);
      }
      grp.add(d);
      doors.push(d);
    }
    scene.add(grp);
    const it = gateList.find((g) => g.ga === ga);
    if (it) it.doors = doors; // o travel abre/fecha as folhas do portao certo
    gateDoors.push({ ga, doors });
  }
}

function initVillageGates() {
  for (const ga of VILLAGE_GATES) {
    const gx = Math.cos(ga) * GATE_R, gz = VILLAGE.z + Math.sin(ga) * GATE_R;
    // barreira invisivel no vao: portao FECHADO dos dois lados; so interagindo passa
    colliders.push({ x: gx, z: gz, hw: 6.4, hd: 0.9, rot: -(ga + Math.PI / 2), reg: 'gate' });
    const it = { kind: 'gate', x: gx, z: gz, label: 'Entrar na vila', r: 4.2, reg: 'gate', ga };
    interactables.push(it);
    gateList.push(it);
  }
}

function initVillageRegion() {
  initVillageGates();
  buildGateDoors();
  for (const c of colliders) {
    if (c.reg) continue;
    if (Math.hypot(c.x - VILLAGE.x, c.z - VILLAGE.z) < 44) c.reg = 'vila';
  }
  for (const it of interactables) {
    if (it.reg) continue;
    const ix = it.kind === 'npc' ? it.npc.home.x : it.x;
    const iz = it.kind === 'npc' ? it.npc.home.z : it.z;
    if (Math.hypot(ix - VILLAGE.x, iz - VILLAGE.z) < 44) it.reg = 'vila';
  }
  for (const npc of npcs) {
    npc.vreg = Math.hypot(npc.home.x - VILLAGE.x, npc.home.z - VILLAGE.z) < 44 ? 'vila' : 'mundo';
  }
  applyRegion();
}

let travelLock = false;
async function travelToVillage(inside) {
  if (travelLock || state !== 'world') return;
  travelLock = true;
  state = 'travel'; // congela updates (igual 'map'/'menu')
  sfx.select();
  // v3.23: portao de madeira ABRE durante o fade (folhas giram na dobradica)
  const bgd = gateList.find((g) => Math.hypot(playerModel.position.x - g.x, playerModel.position.z - g.z) < 8 && g.doors);
  if (bgd) tween(0.45, (k) => { for (const d of bgd.doors) d.rotation.y = 1.5 * k; });
  await fadeOut(420);
  curRegion = inside ? 'vila' : 'mundo';
  applyRegion();
  // aparece do lado certo do portao mais proximo
  let bg = null, bd = 1e9;
  for (const it of gateList) {
    const d = Math.hypot(playerModel.position.x - it.x, playerModel.position.z - it.z);
    if (d < bd) { bd = d; bg = it; }
  }
  if (bg) {
    const rr = inside ? GATE_R - 4.5 : GATE_R + 4.5;
    playerModel.position.set(Math.cos(bg.ga) * rr, 0, VILLAGE.z + Math.sin(bg.ga) * rr);
    // v3.23: o cavalo atravessa o portao JUNTO (montado ou esperando do lado de fora)
    if (horseState && horseState.model) {
      horseState.model.position.set(
        playerModel.position.x - Math.sin(bg.ga) * 2.4,
        0,
        playerModel.position.z + Math.cos(bg.ga) * 2.4
      );
    }
    // portao fecha atras do player (folhas voltam pra dobradica)
    if (bg.doors) tween(0.55, (k) => { for (const d of bg.doors) d.rotation.y = 1.5 * (1 - k); })
      .then(() => { for (const d of bg.doors) d.rotation.y = 0; }); // v3.25 cinto de seguranca: porta FECHADA de verdade no fim, sempre
  }
  updateHud();
  await sleep(60);
  fadeIn(450);
  state = 'world';
  travelLock = false;
  toast(inside ? 'Vila de Aetheria' : 'Campos de Aetheria', 1700);
}

// ---------- Boot ----------
buildGround();
buildPaths();
buildWater();
buildSky();
buildTrees();
buildGrassAndRocks();
buildWell();
buildSignposts();
buildLanterns();
buildProps();
buildFireflies();
buildVillageWall();
buildVillageDeco();
houseSpots.forEach(([hx, hz], hi) => makeHouse(hx, hz, Math.atan2(-hx, VILLAGE.z - hz), hi % 2));
buildVillageProps();
buildPropsGlb();
buildDecor();
buildRuins();
buildHunterCamps();
buildPOIs();
buildHorse();
buildArena();
buildClouds();
buildChests();
buildNpcs();
buildMonsters();
updateHud();
initVillageRegion(); // FASE 2: portoes + tag vila + vila comeca descarregada

// ---------- Tempestade do menu inicial (chuva + raios + dragao) ----------
const titleScreenEl = document.getElementById('title-screen');
const tfxCanvas = document.getElementById('title-fx');
const tfx = tfxCanvas ? tfxCanvas.getContext('2d') : null;
let titleFxOn = false;
function tfxResize() { if (tfxCanvas) { tfxCanvas.width = innerWidth; tfxCanvas.height = innerHeight; } }
tfxResize();
addEventListener('resize', tfxResize);
const rainDrops = [];
for (let i = 0; i < 150; i++) rainDrops.push({ x: Math.random(), y: Math.random(), l: 0.02 + Math.random() * 0.05, s: 0.9 + Math.random() * 0.7 });
let tfxBolt = null, tfxNextBolt = 2.2, tfxFlash = 0, tfxTime = 0;
let rainSrc = null, rainGain = null;
function ensureRainSound() {
  if (muted || rainSrc || !titleFxOn) return; // sem isso a chuva do menu voltava DURANTE o jogo (chiado infinito)
  try {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    const ac = audioCtx;
    if (ac.state === 'suspended') ac.resume();
    const buf = ac.createBuffer(1, ac.sampleRate * 2.5, ac.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    rainSrc = ac.createBufferSource();
    rainSrc.buffer = buf;
    rainSrc.loop = true;
    const f = ac.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 3200;
    f.Q.value = 0.6;
    rainGain = ac.createGain();
    rainGain.gain.value = 0.05;
    rainSrc.connect(f); f.connect(rainGain); rainGain.connect(ac.destination);
    rainSrc.start();
  } catch (e) { rainSrc = null; }
}
['pointerdown', 'keydown', 'touchstart'].forEach((ev) => addEventListener(ev, ensureRainSound));
function titleThunder() {
  if (muted) return;
  try {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    const ac = audioCtx;
    if (ac.state === 'suspended') ac.resume();
    const dur = 1.7;
    const buf = ac.createBuffer(1, ac.sampleRate * dur, ac.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) {
      const t = i / d.length;
      d[i] = (Math.random() * 2 - 1) * Math.pow(1 - t, 2.1) * (0.6 + 0.4 * Math.sin(t * 42));
    }
    const src = ac.createBufferSource();
    src.buffer = buf;
    const f = ac.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(420, ac.currentTime);
    f.frequency.exponentialRampToValueAtTime(60, ac.currentTime + dur);
    const g = ac.createGain();
    g.gain.setValueAtTime(0.5, ac.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + dur);
    src.connect(f); f.connect(g); g.connect(ac.destination);
    src.start();
  } catch (e) {}
}
function drawTitleDragon(g, x, y, sc, flap, lit) {
  g.save();
  g.translate(x, y);
  g.scale(sc, sc);
  g.fillStyle = lit ? '#2c3242' : '#171b28';
  const w = Math.sin(flap);
  for (const side of [-1, 1]) {
    g.beginPath();
    g.moveTo(0, 0);
    g.quadraticCurveTo(side * 52, -62 - w * 36, side * 104, -16 - w * 46);
    g.quadraticCurveTo(side * 68, -4 - w * 14, side * 28, 6);
    g.closePath();
    g.fill();
  }
  g.beginPath();
  g.ellipse(0, 4, 30, 10, 0, 0, 6.28);
  g.fill();
  g.beginPath();
  g.moveTo(-26, 2);
  g.quadraticCurveTo(-70, 10 - w * 10, -98, -10 - w * 20);
  g.quadraticCurveTo(-64, 14, -24, 12);
  g.closePath();
  g.fill();
  g.beginPath();
  g.ellipse(30, -4, 12, 7, 0.25, 0, 6.28);
  g.fill();
  g.beginPath();
  g.moveTo(24, -12);
  g.lineTo(30, -22);
  g.lineTo(34, -12);
  g.closePath();
  g.fill();
  g.fillStyle = lit ? '#ffd76a' : '#ff9a3a';
  g.beginPath();
  g.arc(37, -6, 1.8, 0, 6.28);
  g.fill();
  g.restore();
}
function tickTitleFx(dt) {
  if (!tfx || !titleFxOn) return;
  tfxTime += dt;
  const W = tfxCanvas.width, H = tfxCanvas.height;
  // chuva
  tfx.clearRect(0, 0, W, H);
  tfx.strokeStyle = 'rgba(170, 200, 255, 0.34)';
  tfx.lineWidth = 1.4;
  tfx.beginPath();
  for (const d of rainDrops) {
    d.y += dt * d.s * 1.5;
    d.x += dt * 0.06 * d.s;
    if (d.y > 1.05) { d.y = -0.08; d.x = Math.random() * 1.1 - 0.05; }
    const px = d.x * W, py = d.y * H, len = d.l * H;
    tfx.moveTo(px, py);
    tfx.lineTo(px - len * 0.16, py + len);
  }
  tfx.stroke();
  // raios
  tfxNextBolt -= dt;
  if (tfxNextBolt <= 0) {
    tfxNextBolt = 3.5 + Math.random() * 5.5;
    tfxFlash = 1;
    const pts = [];
    let bx = (0.15 + Math.random() * 0.7) * W, by = 0;
    while (by < H * 0.62) {
      pts.push([bx, by]);
      by += H * (0.04 + Math.random() * 0.06);
      bx += (Math.random() - 0.5) * W * 0.07;
    }
    tfxBolt = pts;
    setTimeout(titleThunder, 250 + Math.random() * 500);
  }
  if (tfxFlash > 0) {
    tfxFlash -= dt * 2.2;
    const f = Math.max(0, tfxFlash);
    tfx.fillStyle = 'rgba(190, 210, 255,' + (f * 0.16).toFixed(3) + ')';
    tfx.fillRect(0, 0, W, H);
    if (tfxBolt && f > 0.45) {
      tfx.strokeStyle = 'rgba(230, 240, 255,' + Math.min(1, (f - 0.45) * 4).toFixed(3) + ')';
      tfx.lineWidth = 2.6;
      tfx.beginPath();
      tfxBolt.forEach((pt, i) => (i ? tfx.lineTo(pt[0], pt[1]) : tfx.moveTo(pt[0], pt[1])));
      tfx.stroke();
      tfx.strokeStyle = 'rgba(150, 180, 255, 0.25)';
      tfx.lineWidth = 6;
      tfx.stroke();
    }
  }
  // dragao voando na tempestade (cruza o ceu, sem se aproximar)
  const t = tfxTime;
  const dx = ((t * 0.055) % 1.25) * (W + 320) - 160;
  const dy = H * (0.16 + Math.sin(t * 0.4) * 0.05);
  const ds = (0.85 + Math.sin(t * 0.4 + 1.2) * 0.18) * (W / 800);
  drawTitleDragon(tfx, dx, dy, ds, t * 5.2, tfxFlash > 0.55);
}
function stopTitleFx() {
  titleFxOn = false;
  if (rainSrc) { try { rainSrc.stop(); } catch (e) {} rainSrc = null; }
  if (tfxCanvas) tfxCanvas.style.opacity = 0;
}

document.getElementById('btn-continue').disabled = !hasSave();
document.getElementById('btn-new').onclick = () => {
  sfx.select();
  stopTitleFx();
  document.getElementById('title-screen').classList.add('hidden');
  document.getElementById('hud').classList.remove('hidden');
  curRegion = 'mundo'; // FASE 2: novo jogo comeca sempre no campo
  applyRegion();
  state = 'world';
  if (modelStatus) setTimeout(() => toast(modelStatus, 4500), 1200);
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
    stopTitleFx();
    document.getElementById('title-screen').classList.add('hidden');
    document.getElementById('hud').classList.remove('hidden');
    state = 'world';
    toast('Jogo carregado!', 1800);
  }
};

// ---------- Tela de carregamento ----------
const loadingEl = document.getElementById('loading');
const loadingBarEl = document.getElementById('loading-bar-fill');
const loadingTipEl = document.getElementById('loading-tip');
const loadingPctEl = document.getElementById('loading-pct');
function setLoading(pct, label) {
  const p = Math.max(0, Math.min(1, pct));
  if (loadingBarEl) loadingBarEl.style.width = Math.round(p * 100) + '%';
  if (loadingPctEl) loadingPctEl.textContent = Math.round(p * 100) + '%';
  if (label && loadingTipEl) loadingTipEl.textContent = label;
}
(async () => {
  setLoading(0.12, 'Pintando texturas pixel art...');
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  setLoading(0.3, 'Construindo o mundo de Aetheria...');
  await new Promise((r) => setTimeout(r, 30));
  const gltfKeys = Object.keys(gltfCache);
  if (gltfKeys.length) {
    // v3.16 (dono: "travando em 42%"): a barra ficava PARADA enquanto 29MB de GLB baixavam
    // e decodificavam. Agora: progresso a cada modelo resolvido + timeout de seguranca
    // (nenhum GLB preso trava o boot) + golem/ciclope (7.2MB, so em batalha distante)
    // carregam em BACKGROUND — o jogo abre sem eles e eles chegam em seguida.
    const bgLoad = ['models/golem.glb', 'models/cyclop.glb'];
    // so promessas de verdade (gltfCache tambem guarda flags booleans de diagnostico!)
    const front = gltfKeys.filter((k) => !bgLoad.includes(k) && gltfCache[k] && typeof gltfCache[k].catch === 'function');
    let done = 0;
    const withTimeout = (p) => Promise.race([p.catch(() => {}), new Promise((r) => setTimeout(r, 20000))]);
    await Promise.all(front.map((k) => withTimeout(gltfCache[k]).then(() => {
      done++;
      setLoading(0.42 + 0.28 * (done / front.length), 'Invocando as criaturas (' + done + '/' + front.length + ')...');
    })));
  }
  setLoading(0.72, 'Aquecendo shaders (evita engasgos no jogo)...');
  if (renderer.compile) {
    try { renderer.compile(scene, camera); } catch (e) {}
  }
  await new Promise((r) => setTimeout(r, 20));
  for (let i = 0; i < 3; i++) {
    try { renderer.render(scene, camera); } catch (e) {}
    await new Promise((r) => setTimeout(r, 10));
  }
  setLoading(1, 'Pronto!');
  await new Promise((r) => setTimeout(r, 250));
  if (loadingEl) {
    loadingEl.style.opacity = 0;
    setTimeout(() => loadingEl.classList.add('hidden'), 550);
  }
  if (titleScreenEl) titleScreenEl.classList.remove('hidden');
  titleFxOn = true;
})();

animate();
