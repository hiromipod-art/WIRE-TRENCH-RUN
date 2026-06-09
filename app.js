const canvas = document.querySelector("#scene");
const ctx = canvas.getContext("2d", { alpha: false });
const speedReadout = document.querySelector("#speedReadout");
const scoreReadout = document.querySelector("#scoreReadout");
const shieldReadout = document.querySelector("#shieldReadout");
const startPanel = document.querySelector("#startPanel");
const startBtn = document.querySelector("#startBtn");
const leftBtn = document.querySelector("#leftBtn");
const rightBtn = document.querySelector("#rightBtn");
const upBtn = document.querySelector("#upBtn");
const downBtn = document.querySelector("#downBtn");
const fireBtn = document.querySelector("#fireBtn");
const pauseBtn = document.querySelector("#pauseBtn");

const state = {
  width: 1,
  height: 1,
  dpr: 1,
  time: 0,
  depth: 0,
  speed: 72,
  playerX: 0,
  playerY: 0,
  playerVX: 0,
  playerVY: 0,
  running: false,
  paused: false,
  gameOver: false,
  lastShot: -999,
  nextEnemy: 600,
  score: 0,
  shields: 3,
  invulnerableUntil: 0,
  enemies: [],
  enemyBullets: [],
  shots: [],
  flashes: [],
  fragments: [],
  steeringX: 0,
  steeringY: 0,
  touchTargetX: null,
  touchTargetY: null,
};
window.trenchRunState = state;

const keys = new Set();
let audioCtx = null;
let explosionNoiseBuffer = null;
const VIEW_SPLIT = 2 / 3;

function cockpitTop() {
  return state.height * VIEW_SPLIT;
}

function forwardCenterY() {
  return state.height * 0.315 + Math.sin(state.time * 0.0016) * 3;
}

function ensureAudio() {
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextClass) return null;
  if (!audioCtx) audioCtx = new AudioContextClass();
  if (audioCtx.state === "suspended") audioCtx.resume();
  return audioCtx;
}

function getExplosionNoiseBuffer(audio) {
  if (explosionNoiseBuffer && explosionNoiseBuffer.sampleRate === audio.sampleRate) return explosionNoiseBuffer;
  const noiseLength = Math.floor(audio.sampleRate * 0.24);
  explosionNoiseBuffer = audio.createBuffer(1, noiseLength, audio.sampleRate);
  const data = explosionNoiseBuffer.getChannelData(0);
  for (let i = 0; i < noiseLength; i += 1) {
    data[i] = (Math.random() * 2 - 1) * (1 - i / noiseLength);
  }
  return explosionNoiseBuffer;
}

function primeAudio() {
  const audio = ensureAudio();
  if (!audio) return;
  getExplosionNoiseBuffer(audio);
}

function playLaserSound() {
  const audio = ensureAudio();
  if (!audio) return;
  const now = audio.currentTime;
  const osc = audio.createOscillator();
  const gain = audio.createGain();
  osc.type = "square";
  osc.frequency.setValueAtTime(980, now);
  osc.frequency.exponentialRampToValueAtTime(210, now + 0.09);
  gain.gain.setValueAtTime(0.001, now);
  gain.gain.exponentialRampToValueAtTime(0.16, now + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
  osc.connect(gain).connect(audio.destination);
  osc.start(now);
  osc.stop(now + 0.12);
}

function playExplosionSound() {
  const audio = ensureAudio();
  if (!audio) return;
  const noise = audio.createBufferSource();
  const filter = audio.createBiquadFilter();
  const gain = audio.createGain();
  const boom = audio.createOscillator();
  const boomGain = audio.createGain();
  const now = audio.currentTime;
  noise.buffer = getExplosionNoiseBuffer(audio);
  filter.type = "lowpass";
  filter.frequency.setValueAtTime(1200, now);
  filter.frequency.exponentialRampToValueAtTime(110, now + 0.3);
  gain.gain.setValueAtTime(0.34, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
  boom.type = "sawtooth";
  boom.frequency.setValueAtTime(170, now);
  boom.frequency.exponentialRampToValueAtTime(38, now + 0.24);
  boomGain.gain.setValueAtTime(0.22, now);
  boomGain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
  const crack = audio.createOscillator();
  const crackGain = audio.createGain();
  crack.type = "square";
  crack.frequency.setValueAtTime(72, now);
  crack.frequency.setValueAtTime(840, now + 0.025);
  crack.frequency.setValueAtTime(190, now + 0.055);
  crackGain.gain.setValueAtTime(0.18, now);
  crackGain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
  noise.connect(filter).connect(gain).connect(audio.destination);
  boom.connect(boomGain).connect(audio.destination);
  crack.connect(crackGain).connect(audio.destination);
  noise.start(now);
  noise.stop(now + 0.34);
  boom.start(now);
  boom.stop(now + 0.28);
  crack.start(now);
  crack.stop(now + 0.1);
}

function resize() {
  state.dpr = Math.min(window.devicePixelRatio || 1, 1.25);
  state.width = Math.floor(window.innerWidth);
  state.height = Math.floor(window.innerHeight);
  canvas.width = Math.floor(state.width * state.dpr);
  canvas.height = Math.floor(state.height * state.dpr);
  canvas.style.width = `${state.width}px`;
  canvas.style.height = `${state.height}px`;
  ctx.setTransform(state.dpr, 0, 0, state.dpr, 0, 0);
}

function resetGame() {
  primeAudio();
  state.time = 0;
  state.depth = 0;
  state.speed = 82;
  state.playerX = 0;
  state.playerY = 0;
  state.playerVX = 0;
  state.playerVY = 0;
  state.running = true;
  state.paused = false;
  state.gameOver = false;
  state.lastShot = -999;
  state.nextEnemy = 700 + Math.random() * 900;
  state.score = 0;
  state.shields = 3;
  state.invulnerableUntil = 0;
  state.enemies = [];
  state.enemyBullets = [];
  state.shots = [];
  state.flashes = [];
  state.fragments = [];
  state.steeringX = 0;
  state.steeringY = 0;
  state.touchTargetX = null;
  state.touchTargetY = null;
  startPanel.classList.add("is-hidden");
  pauseBtn.classList.remove("is-active");
}

function line(x1, y1, x2, y2, color = "#63f7ff", alpha = 1, width = 1) {
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
  ctx.globalAlpha = 1;
}

function poly(points, color = "#63f7ff", alpha = 1, width = 1) {
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  points.forEach(([x, y], index) => {
    if (index === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.closePath();
  ctx.stroke();
  ctx.globalAlpha = 1;
}

function project(x, y, z) {
  const cx = state.width * 0.5;
  const cy = forwardCenterY();
  const focal = Math.min(state.width, state.height * 0.62) * 0.66;
  const scale = focal / (z + 28);
  return [cx + x * scale, cy + y * scale, scale];
}

function playerLaneX() {
  return state.playerX * 42;
}

function playerLaneY() {
  return 6 + state.playerY * 19;
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function screenToLane(clientX, clientY, z = 58) {
  const rect = canvas.getBoundingClientRect();
  const x = clientX - rect.left;
  const y = clientY - rect.top;
  const [, , scale] = project(0, 0, z);
  const cx = state.width * 0.5;
  const cy = forwardCenterY();
  const worldX = (x - cx) / scale;
  const worldY = (y - cy) / scale;
  return {
    laneX: clamp(worldX / 42, -1, 1),
    laneY: clamp((worldY - 6) / 19, -1, 1),
    worldX,
    worldY,
  };
}

function nearestEnemyAt(clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  const touchX = clientX - rect.left;
  const touchY = clientY - rect.top;
  let nearest = null;
  let nearestDistance = 52;
  for (const enemy of state.enemies) {
    if (enemy.hit) continue;
    const wobble = Math.sin(state.time * 0.004 + enemy.phase) * 4;
    const [x, y] = project(enemy.x + wobble, enemy.y, enemy.z);
    const distance = Math.hypot(touchX - x, touchY - y);
    if (distance < nearestDistance) {
      nearest = enemy;
      nearestDistance = distance;
    }
  }
  return nearest;
}

function drawStars() {
  for (let i = 0; i < 92; i += 1) {
    const z = ((i * 97 + state.depth * 0.22) % 1200) / 1200;
    const angle = i * 2.399;
    const radius = 34 + z * Math.max(state.width, state.height) * 0.76;
    const x = state.width * 0.5 + Math.cos(angle) * radius;
    const y = state.height * 0.5 + Math.sin(angle) * radius * 0.56;
    line(x, y, x + Math.cos(angle) * (4 + z * 14), y + Math.sin(angle) * (4 + z * 14), "#e8feff", 0.1 + z * 0.52, 1);
  }
}

function drawTrench() {
  const halfW = 58;
  const floorY = 36;
  const wallY = -28;
  const segments = 24;
  const spacing = 34;
  const offset = state.depth % spacing;

  for (let i = 0; i < segments; i += 1) {
    const z = i * spacing - offset + 18;
    const nextZ = z + spacing;
    const fade = Math.max(0.06, 1 - z / (segments * spacing));
    const a = [project(-halfW, floorY, z), project(halfW, floorY, z), project(halfW, wallY, z), project(-halfW, wallY, z)];
    const b = [project(-halfW, floorY, nextZ), project(halfW, floorY, nextZ), project(halfW, wallY, nextZ), project(-halfW, wallY, nextZ)];

    line(a[0][0], a[0][1], a[1][0], a[1][1], "#63f7ff", fade * 0.8);
    line(a[0][0], a[0][1], a[3][0], a[3][1], "#6fff8f", fade * 0.72);
    line(a[1][0], a[1][1], a[2][0], a[2][1], "#6fff8f", fade * 0.72);
    for (let j = 0; j < 4; j += 1) line(a[j][0], a[j][1], b[j][0], b[j][1], "#63f7ff", fade * 0.52);

    const side = i % 2 === 0 ? -1 : 1;
    const blockX = side * (halfW + 9 + (i % 4) * 5);
    const blockW = 7 + (i % 3) * 4;
    const blockH = 8 + (i % 5) * 4;
    const p1 = project(blockX - blockW, floorY, z + 3);
    const p2 = project(blockX + blockW, floorY, z + 3);
    const p3 = project(blockX + blockW, floorY - blockH, z + 3);
    const p4 = project(blockX - blockW, floorY - blockH, z + 3);
    poly([p1, p2, p3, p4], i % 5 === 0 ? "#ffd36a" : "#63f7ff", fade * 0.7);
  }
}

function drawEnemy(enemy) {
  const wobble = Math.sin(state.time * 0.004 + enemy.phase) * 4;
  const yaw = Math.sin(state.time * 0.0018 + enemy.phase) * 0.22;
  const cos = Math.cos(yaw);
  const sin = Math.sin(yaw);
  const isInterceptor = enemy.type === "interceptor";
  const points = isInterceptor
    ? {
        nose: [0, 0, -16],
        spineFront: [0, -5, -4],
        bellyFront: [0, 5, -4],
        leftFront: [-4, 0, -4],
        rightFront: [4, 0, -4],
        spineBack: [0, -6, 14],
        bellyBack: [0, 6, 14],
        leftBack: [-5, 0, 14],
        rightBack: [5, 0, 14],
        topFinTip: [0, -18, 8],
        bottomFinTip: [0, 18, 8],
        leftStub: [-12, 2, 7],
        rightStub: [12, 2, 7],
        leftTail: [-9, 5, 18],
        rightTail: [9, 5, 18],
      }
    : {
        nose: [0, 0, -13],
        coreTop: [0, -4, -2],
        coreBottom: [0, 4, -2],
        coreLeft: [-4, 0, -2],
        coreRight: [4, 0, -2],
        tailTop: [0, -5, 12],
        tailBottom: [0, 5, 12],
        tailLeft: [-5, 0, 12],
        tailRight: [5, 0, 12],
        leftWingTip: [-20, -1, 4],
        rightWingTip: [20, -1, 4],
        leftWingBack: [-13, 5, 14],
        rightWingBack: [13, 5, 14],
        leftFinTop: [-7, -9, 9],
        rightFinTop: [7, -9, 9],
        leftFinBottom: [-7, 9, 9],
        rightFinBottom: [7, 9, 9],
      };
  const projected = {};
  for (const [name, [x, y, z]] of Object.entries(points)) {
    const rx = x * cos - z * sin;
    const rz = x * sin + z * cos;
    projected[name] = project(enemy.x + wobble + rx, enemy.y + y, enemy.z + rz);
  }
  const edges = isInterceptor
    ? [
        ["nose", "spineFront"], ["nose", "bellyFront"], ["nose", "leftFront"], ["nose", "rightFront"],
        ["spineFront", "rightFront"], ["rightFront", "bellyFront"], ["bellyFront", "leftFront"], ["leftFront", "spineFront"],
        ["spineFront", "spineBack"], ["bellyFront", "bellyBack"], ["leftFront", "leftBack"], ["rightFront", "rightBack"],
        ["spineBack", "rightBack"], ["rightBack", "bellyBack"], ["bellyBack", "leftBack"], ["leftBack", "spineBack"],
        ["spineFront", "topFinTip"], ["spineBack", "topFinTip"], ["bellyFront", "bottomFinTip"], ["bellyBack", "bottomFinTip"],
        ["leftFront", "leftStub"], ["leftBack", "leftTail"], ["leftStub", "leftTail"], ["rightFront", "rightStub"], ["rightBack", "rightTail"], ["rightStub", "rightTail"],
        ["topFinTip", "leftBack"], ["topFinTip", "rightBack"], ["bottomFinTip", "leftBack"], ["bottomFinTip", "rightBack"],
      ]
    : [
        ["nose", "coreTop"], ["nose", "coreBottom"], ["nose", "coreLeft"], ["nose", "coreRight"],
        ["coreTop", "coreRight"], ["coreRight", "coreBottom"], ["coreBottom", "coreLeft"], ["coreLeft", "coreTop"],
        ["coreTop", "tailTop"], ["coreBottom", "tailBottom"], ["coreLeft", "tailLeft"], ["coreRight", "tailRight"],
        ["tailTop", "tailRight"], ["tailRight", "tailBottom"], ["tailBottom", "tailLeft"], ["tailLeft", "tailTop"],
        ["coreLeft", "leftWingTip"], ["tailLeft", "leftWingBack"], ["leftWingTip", "leftWingBack"], ["leftWingTip", "tailTop"], ["leftWingBack", "tailBottom"],
        ["coreRight", "rightWingTip"], ["tailRight", "rightWingBack"], ["rightWingTip", "rightWingBack"], ["rightWingTip", "tailTop"], ["rightWingBack", "tailBottom"],
        ["tailLeft", "leftFinTop"], ["tailLeft", "leftFinBottom"], ["leftFinTop", "tailTop"], ["leftFinBottom", "tailBottom"],
        ["tailRight", "rightFinTop"], ["tailRight", "rightFinBottom"], ["rightFinTop", "tailTop"], ["rightFinBottom", "tailBottom"],
      ];
  const [, , scale] = projected.nose;
  const alpha = Math.min(1, Math.max(0.24, scale * 3.4));
  edges.forEach(([a, b], index) => {
    const color = index % 5 === 0 ? "#ffd36a" : "#ff5b5b";
    line(projected[a][0], projected[a][1], projected[b][0], projected[b][1], color, alpha, 1);
  });
}

function drawShot(shot) {
  const p = project(shot.x, shot.y, shot.z);
  const tail = project(shot.prevX ?? shot.x, shot.prevY ?? shot.y, shot.prevZ ?? shot.z - 28);
  line(tail[0], tail[1], p[0], p[1], "#6fff8f", 0.95, 1.4);
}

function drawEnemyBullet(bullet) {
  const p = project(bullet.x, bullet.y, bullet.z);
  const tail = project(bullet.x - bullet.vx * 54, bullet.y - bullet.vy * 54, bullet.z + 32);
  const alpha = Math.min(1, Math.max(0.22, 2.1 * p[2]));
  line(tail[0], tail[1], p[0], p[1], "#ff5b5b", alpha, 1.5);
  line(p[0] - 3, p[1], p[0] + 3, p[1], "#ffd36a", alpha * 0.68, 1);
}

function drawCrosshair() {
  const [cx, cy] = project(playerLaneX(), playerLaneY(), 58);
  const r = 9 + Math.sin(state.time * 0.01) * 1.2;
  line(cx - r, cy, cx - 3, cy, "#ffd36a", 0.9, 1);
  line(cx + 3, cy, cx + r, cy, "#ffd36a", 0.9, 1);
  line(cx, cy - r, cx, cy - 3, "#ffd36a", 0.9, 1);
  line(cx, cy + 3, cx, cy + r, "#ffd36a", 0.9, 1);
}

function drawPlayer() {
  const top = cockpitTop();
  const panelH = state.height - top;
  const cx = state.width * 0.5 + state.playerX * state.width * 0.16;
  const cy = top + panelH * 0.36 + state.playerY * panelH * 0.2;
  const w = 12;
  const h = 6;
  line(cx, cy - h, cx - w, cy + h, "#6fff8f", 0.88, 1.2);
  line(cx, cy - h, cx + w, cy + h, "#6fff8f", 0.88, 1.2);
  line(cx - w, cy + h, cx + w, cy + h, "#63f7ff", 0.68, 1);
  line(cx, cy - h, cx, cy + h * 0.7, "#ffd36a", 0.72, 1);
}

function drawCockpit() {
  const w = state.width;
  const h = state.height;
  line(w * 0.18, h + 20, w * 0.42, h * 0.78, "#6fff8f", 0.72, 1.5);
  line(w * 0.82, h + 20, w * 0.58, h * 0.78, "#6fff8f", 0.72, 1.5);
  line(w * 0.33, h * 0.92, w * 0.45, h * 0.82, "#63f7ff", 0.54);
  line(w * 0.67, h * 0.92, w * 0.55, h * 0.82, "#63f7ff", 0.54);
}

function drawFlashes() {
  state.flashes.forEach((flash) => {
    const [x, y, scale] = project(flash.x, flash.y, flash.z);
    const r = 24 * scale * flash.life;
    const angle = flash.angle || 0;
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    const drawArm = (ax, ay) => {
      const x1 = x + (-r * ax) * c - (-r * ay) * s;
      const y1 = y + (-r * ax) * s + (-r * ay) * c;
      const x2 = x + (r * ax) * c - (r * ay) * s;
      const y2 = y + (r * ax) * s + (r * ay) * c;
      line(x1, y1, x2, y2, "#ffd36a", flash.life * 0.9, 1.6);
    };
    drawArm(1, 1);
    drawArm(1, -1);
  });
}

function createWireBurst(x, y, z) {
  playExplosionSound();
  const colors = ["#ff5b5b", "#ffd36a", "#63f7ff", "#6fff8f"];
  for (let i = 0; i < 16; i += 1) {
    const angle = (Math.PI * 2 * i) / 16 + Math.random() * 0.45;
    const lift = (Math.random() * 2 - 1) * 0.85;
    const speed = 0.018 + Math.random() * 0.032;
    const length = 4 + Math.random() * 9;
    const dx = Math.cos(angle) * length;
    const dy = Math.sin(angle) * length * 0.72;
    state.fragments.push({
      x1: x - dx * 0.5,
      y1: y - dy * 0.5,
      z1: z,
      x2: x + dx * 0.5,
      y2: y + dy * 0.5,
      z2: z + (Math.random() * 2 - 1) * 8,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed * 0.8 + lift * 0.006,
      vz: (Math.random() * 2 - 1) * 0.035,
      life: 1,
      color: colors[i % colors.length],
    });
  }
  state.flashes.push({ x, y, z, life: 1, angle: Math.random() * Math.PI, spin: 0.018 + Math.random() * 0.012 });
}

function drawWireFragments() {
  state.fragments.forEach((fragment) => {
    const p1 = project(fragment.x1, fragment.y1, fragment.z1);
    const p2 = project(fragment.x2, fragment.y2, fragment.z2);
    line(p1[0], p1[1], p2[0], p2[1], fragment.color, fragment.life, 1.2);
  });
}

function drawForwardFrame() {
  const w = state.width;
  const h = state.height;
  const split = cockpitTop();
  line(0, split, w, split, "#63f7ff", 0.72, 1.5);
  line(16, 18, w - 16, 18, "#63f7ff", 0.32, 1);
  line(16, 18, 42, split - 10, "#63f7ff", 0.34, 1);
  line(w - 16, 18, w - 42, split - 10, "#63f7ff", 0.34, 1);
  line(42, split - 10, w - 42, split - 10, "#6fff8f", 0.28, 1);
}

function drawGauge(cx, cy, radius, value, color = "#63f7ff") {
  ctx.globalAlpha = 0.84;
  ctx.strokeStyle = color;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, Math.PI * 0.78, Math.PI * 2.22);
  ctx.stroke();
  for (let i = 0; i <= 6; i += 1) {
    const a = Math.PI * 0.78 + (Math.PI * 1.44 * i) / 6;
    line(cx + Math.cos(a) * (radius - 4), cy + Math.sin(a) * (radius - 4), cx + Math.cos(a) * radius, cy + Math.sin(a) * radius, color, 0.58, 1);
  }
  const needle = Math.PI * 0.78 + Math.PI * 1.44 * clamp(value, 0, 1);
  line(cx, cy, cx + Math.cos(needle) * (radius - 8), cy + Math.sin(needle) * (radius - 8), "#ffd36a", 0.95, 1.5);
  ctx.globalAlpha = 1;
}

function drawBarPanel(x, y, width, height, values, color = "#6fff8f") {
  line(x, y, x + width, y, "#63f7ff", 0.5);
  line(x + width, y, x + width, y + height, "#63f7ff", 0.5);
  line(x + width, y + height, x, y + height, "#63f7ff", 0.5);
  line(x, y + height, x, y, "#63f7ff", 0.5);
  const gap = 4;
  const barWidth = (width - gap * (values.length + 1)) / values.length;
  values.forEach((value, index) => {
    const bx = x + gap + index * (barWidth + gap);
    const bh = (height - 10) * clamp(value, 0, 1);
    line(bx, y + height - 5, bx, y + height - 5 - bh, color, 0.8, Math.max(1, barWidth * 0.45));
  });
}

function drawRadar(cx, cy, radius) {
  ctx.globalAlpha = 0.72;
  ctx.strokeStyle = "#6fff8f";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, radius * 0.55, 0, Math.PI * 2);
  ctx.stroke();
  line(cx - radius, cy, cx + radius, cy, "#6fff8f", 0.45);
  line(cx, cy - radius, cx, cy + radius, "#6fff8f", 0.45);
  const sweep = -0.62;
  line(cx, cy, cx + Math.cos(sweep) * radius, cy + Math.sin(sweep) * radius, "#ffd36a", 0.92, 1.2);
  state.enemies.slice(0, 3).forEach((enemy) => {
    const px = cx + clamp(enemy.x / 52, -1, 1) * radius * 0.78;
    const py = cy + clamp(enemy.y / 30, -1, 1) * radius * 0.78;
    line(px - 3, py, px + 3, py, "#ff5b5b", 0.9, 1.2);
    line(px, py - 3, px, py + 3, "#ff5b5b", 0.9, 1.2);
  });
  ctx.globalAlpha = 1;
}

function drawCockpitPanel() {
  const w = state.width;
  const h = state.height;
  const top = cockpitTop();
  const panelH = h - top;
  ctx.fillStyle = "#020707";
  ctx.fillRect(0, top, w, h - top);
  ctx.fillStyle = "rgba(8, 22, 20, 0.92)";
  ctx.beginPath();
  ctx.moveTo(0, h);
  ctx.lineTo(w * 0.1, top + panelH * 0.08);
  ctx.lineTo(w * 0.9, top + panelH * 0.08);
  ctx.lineTo(w, h);
  ctx.closePath();
  ctx.fill();

  line(0, top, w, top, "#63f7ff", 0.78, 1.4);
  line(w * 0.1, top + panelH * 0.08, w * 0.29, h, "#63f7ff", 0.45);
  line(w * 0.9, top + panelH * 0.08, w * 0.71, h, "#63f7ff", 0.45);
  line(w * 0.24, h, w * 0.38, top + panelH * 0.18, "#6fff8f", 0.35);
  line(w * 0.76, h, w * 0.62, top + panelH * 0.18, "#6fff8f", 0.35);

  const panelY = top + panelH * 0.1;
  drawGauge(w * 0.2, panelY + panelH * 0.34, 30, state.speed / 140, "#63f7ff");
  drawRadar(w * 0.5, panelY + panelH * 0.36, 42);
  drawGauge(w * 0.8, panelY + panelH * 0.34, 30, state.shields / 3, "#6fff8f");

  drawBarPanel(w * 0.08, top + panelH * 0.66, w * 0.24, panelH * 0.2, [0.3, state.shields / 3, state.speed / 140, 0.48], "#6fff8f");
  drawBarPanel(w * 0.68, top + panelH * 0.66, w * 0.24, panelH * 0.2, [0.62, (state.score % 500) / 500, 0.86, 0.34], "#ffd36a");

  for (let i = 0; i < 8; i += 1) {
    const x = w * 0.38 + i * (w * 0.24) / 7;
    const y = top + panelH * (0.61 + (i % 4) * 0.025);
    line(x, top + panelH * 0.78, x, y, i % 3 === 0 ? "#ff5b5b" : "#63f7ff", 0.58, 1);
  }

  for (let row = 0; row < 2; row += 1) {
    for (let col = 0; col < 6; col += 1) {
      const x = w * 0.4 + col * 24;
      const y = top + panelH * 0.84 + row * 16;
      const active = (col * 2 + row) % 5 === 0;
      line(x - 5, y - 4, x + 5, y - 4, active ? "#ffd36a" : "#63f7ff", active ? 0.9 : 0.34);
      line(x + 5, y - 4, x + 5, y + 4, active ? "#ffd36a" : "#63f7ff", active ? 0.9 : 0.34);
      line(x + 5, y + 4, x - 5, y + 4, active ? "#ffd36a" : "#63f7ff", active ? 0.9 : 0.34);
      line(x - 5, y + 4, x - 5, y - 4, active ? "#ffd36a" : "#63f7ff", active ? 0.9 : 0.34);
    }
  }
}

function drawStatusText() {
  if (state.running) return;
  ctx.fillStyle = "#ffd36a";
  ctx.font = "18px ui-monospace, monospace";
  ctx.textAlign = "center";
  ctx.fillText(state.gameOver ? "GAME OVER" : "WIRE TRENCH", state.width * 0.5, state.height * 0.42);
}

function drawScanlines() {
  ctx.globalAlpha = 0.08;
  ctx.fillStyle = "#63f7ff";
  for (let y = 0; y < state.height; y += 4) ctx.fillRect(0, y, state.width, 1);
  ctx.globalAlpha = 1;
}

function spawnEnemy() {
  state.enemies.push({
    x: (Math.random() * 2 - 1) * 42,
    y: -12 + Math.random() * 36,
    z: 920,
    phase: Math.random() * Math.PI * 2,
    type: Math.random() < 0.45 ? "interceptor" : "fighter",
    nextShot: state.time + 680 + Math.random() * 760,
  });
  const baseInterval = Math.max(780, 2400 - state.score * 8);
  state.nextEnemy = state.time + baseInterval + Math.random() * 950;
}

function fireEnemy(enemy) {
  const startX = enemy.x + Math.sin(state.time * 0.004 + enemy.phase) * 4;
  const targetX = playerLaneX() + (Math.random() * 2 - 1) * 9;
  const targetY = playerLaneY() + (Math.random() * 2 - 1) * 7;
  const travelTime = 1450;
  state.enemyBullets.push({
    x: startX,
    y: enemy.y,
    z: enemy.z,
    prevZ: enemy.z,
    vx: (targetX - startX) / travelTime,
    vy: (targetY - enemy.y) / travelTime,
    vz: (enemy.z - 24) / travelTime,
  });
  enemy.nextShot = state.time + 1900 + Math.random() * 900;
}

function damagePlayer(x, y, z) {
  if (state.time <= state.invulnerableUntil) return;
  state.shields -= 1;
  state.invulnerableUntil = state.time + 1050;
  state.flashes.push({ x, y, z, life: 1 });
  if (state.shields <= 0) {
    state.running = false;
    state.gameOver = true;
    startBtn.textContent = "RESTART";
    startPanel.classList.remove("is-hidden");
  }
}

function fireAt(targetX = playerLaneX(), targetY = playerLaneY()) {
  if (!state.running || state.paused || state.time - state.lastShot < 170) return;
  state.lastShot = state.time;
  playLaserSound();
  const startX = playerLaneX();
  const startY = playerLaneY();
  const startZ = 58;
  state.shots.push({
    x: startX,
    y: startY,
    z: startZ,
    prevX: startX,
    prevY: startY,
    prevZ: startZ,
    startX,
    startY,
    startZ,
    targetX,
    targetY,
    targetZ: 720,
  });
  fireBtn.classList.add("is-active");
  window.setTimeout(() => fireBtn.classList.remove("is-active"), 80);
}

function fire() {
  fireAt();
}

function nudgePlayer(dx, dy = 0) {
  if (!state.running || state.paused) return;
  state.playerX = Math.max(-1, Math.min(1, state.playerX + dx * 0.105));
  state.playerY = Math.max(-1, Math.min(1, state.playerY + dy * 0.1));
}

function updateInput(dt) {
  const left = keys.has("ArrowLeft") || keys.has("KeyA") || leftBtn.classList.contains("is-active");
  const right = keys.has("ArrowRight") || keys.has("KeyD") || rightBtn.classList.contains("is-active");
  const up = keys.has("ArrowUp") || keys.has("KeyW") || upBtn.classList.contains("is-active");
  const down = keys.has("ArrowDown") || keys.has("KeyS") || downBtn.classList.contains("is-active");
  let directionX = (right ? 1 : 0) - (left ? 1 : 0);
  let directionY = (down ? 1 : 0) - (up ? 1 : 0);
  if (directionX === 0 && state.touchTargetX !== null) {
    const deltaX = state.touchTargetX - state.playerX;
    directionX = Math.abs(deltaX) < 0.025 ? 0 : Math.sign(deltaX);
  }
  if (directionY === 0 && state.touchTargetY !== null) {
    const deltaY = state.touchTargetY - state.playerY;
    directionY = Math.abs(deltaY) < 0.025 ? 0 : Math.sign(deltaY);
  }
  const targetSteeringX = directionX * 0.00155;
  const targetSteeringY = directionY * 0.0013;
  state.steeringX += (targetSteeringX - state.steeringX) * 0.86;
  state.steeringY += (targetSteeringY - state.steeringY) * 0.84;
  state.playerVX = state.steeringX * dt;
  state.playerVY = state.steeringY * dt;
  state.playerX = Math.max(-1, Math.min(1, state.playerX + state.playerVX));
  state.playerY = Math.max(-1, Math.min(1, state.playerY + state.playerVY));
  if (state.touchTargetX !== null && Math.abs(state.touchTargetX - state.playerX) < 0.05) {
    state.playerX = state.touchTargetX;
  }
  if (state.touchTargetY !== null && Math.abs(state.touchTargetY - state.playerY) < 0.05) {
    state.playerY = state.touchTargetY;
  }
  state.speed += (86 - state.speed) * 0.055;
  if (keys.has("Space") || keys.has("KeyF")) fire();
}

function updateGame(dt) {
  updateInput(dt);
  state.depth += state.speed * dt * 0.019;
  if (state.time > state.nextEnemy) spawnEnemy();

  state.enemies.forEach((enemy) => {
    enemy.z -= (state.speed + 80) * dt * 0.0045;
    enemy.x += Math.sin(state.time * 0.002 + enemy.phase) * dt * 0.006;
    if (!enemy.hit && enemy.z > 210 && enemy.z < 760 && state.time > enemy.nextShot) {
      fireEnemy(enemy);
    }
  });
  state.enemyBullets.forEach((bullet) => {
    bullet.prevZ = bullet.z;
    bullet.x += bullet.vx * dt;
    bullet.y += bullet.vy * dt;
    bullet.z -= bullet.vz * dt;
  });
  state.shots.forEach((shot) => {
    shot.prevX = shot.x;
    shot.prevY = shot.y;
    shot.prevZ = shot.z;
    shot.z += (state.speed * 0.3 + 520) * dt * 0.01;
    if (shot.z < 58) {
      const aimT = clamp((shot.z - shot.startZ) / (58 - shot.startZ), 0, 1);
      shot.x = shot.startX + (shot.targetX - shot.startX) * aimT;
      shot.y = shot.startY + (shot.targetY - shot.startY) * aimT;
    } else {
      shot.x = shot.targetX;
      shot.y = shot.targetY;
    }
  });

  for (const shot of state.shots) {
    for (const enemy of state.enemies) {
      if (enemy.hit) continue;
      const dx = enemy.x - shot.x;
      const dy = enemy.y - shot.y;
      const crossed = shot.prevZ <= enemy.z && shot.z >= enemy.z;
      const zNear = Math.abs(enemy.z - shot.z) < 46;
      const hitRadius = 12 + Math.max(0, (900 - enemy.z) * 0.007);
      if ((crossed || zNear) && Math.hypot(dx, dy) < hitRadius) {
        enemy.hit = true;
        shot.hit = true;
        state.score += 100;
        createWireBurst(enemy.x, enemy.y, enemy.z);
      }
    }
  }

  state.enemies.forEach((enemy) => {
    if (!enemy.hit && enemy.z < 34) {
      enemy.hit = true;
      const danger = Math.hypot(enemy.x - playerLaneX(), enemy.y - playerLaneY());
      if (danger < 8) damagePlayer(enemy.x, enemy.y, 38);
    }
  });

  state.enemyBullets.forEach((bullet) => {
    const crossedPlayer = bullet.prevZ >= 48 && bullet.z <= 48;
    const playerX = playerLaneX();
    const playerY = playerLaneY();
    const distance = Math.hypot(bullet.x - playerX, bullet.y - playerY);
    if (!bullet.hit && crossedPlayer && distance < 8 && state.time > state.invulnerableUntil) {
      bullet.hit = true;
      damagePlayer(playerX, playerY, 42);
    }
  });

  state.enemies = state.enemies.filter((enemy) => !enemy.hit && enemy.z > 8);
  state.enemyBullets = state.enemyBullets.filter((bullet) => !bullet.hit && bullet.z > 16);
  state.shots = state.shots.filter((shot) => !shot.hit && shot.z < 980);
  state.flashes.forEach((flash) => {
    flash.life -= dt * 0.0028;
    flash.angle = (flash.angle || 0) + (flash.spin || 0) * dt;
  });
  state.flashes = state.flashes.filter((flash) => flash.life > 0);
  state.fragments.forEach((fragment) => {
    fragment.x1 += fragment.vx * dt;
    fragment.x2 += fragment.vx * dt;
    fragment.y1 += fragment.vy * dt;
    fragment.y2 += fragment.vy * dt;
    fragment.z1 += fragment.vz * dt;
    fragment.z2 += fragment.vz * dt;
    fragment.life -= dt * 0.00068;
  });
  state.fragments = state.fragments.filter((fragment) => fragment.life > 0);
}

function draw(now) {
  if (!state.last) state.last = now;
  const dt = Math.min(48, now - state.last);
  state.last = now;
  if (state.running && !state.paused) {
    state.time += dt;
    updateGame(dt);
  } else {
    state.time += dt * 0.2;
  }

  ctx.fillStyle = "#010305";
  ctx.fillRect(0, 0, state.width, state.height);
  ctx.shadowBlur = 12;
  ctx.shadowColor = "#63f7ff";
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, state.width, cockpitTop());
  ctx.clip();
  drawTrench();
  state.shots.forEach(drawShot);
  state.enemyBullets.forEach(drawEnemyBullet);
  state.enemies.forEach(drawEnemy);
  drawFlashes();
  drawWireFragments();
  drawCrosshair();
  ctx.restore();
  drawForwardFrame();
  drawCockpitPanel();
  drawPlayer();
  ctx.shadowBlur = 0;
  drawStatusText();
  drawScanlines();

  speedReadout.textContent = Math.round(state.speed).toString().padStart(3, "0");
  scoreReadout.textContent = Math.floor(state.score).toString().padStart(4, "0");
  shieldReadout.textContent = state.paused ? "HOLD" : Math.max(0, state.shields).toString();
  requestAnimationFrame(draw);
}

function bindHold(button, onDown) {
  const on = () => {
    button.classList.add("is-active");
    if (onDown) onDown();
  };
  const off = () => button.classList.remove("is-active");
  button.addEventListener("pointerdown", on);
  button.addEventListener("pointerup", off);
  button.addEventListener("pointercancel", off);
}

function handleCanvasPointer(event) {
  if (!state.running) {
    resetGame();
  }
  if (state.paused) return;
  const lane = screenToLane(event.clientX, event.clientY);
  state.touchTargetX = lane.laneX;
  state.touchTargetY = lane.laneY;
  const enemy = nearestEnemyAt(event.clientX, event.clientY);
  if (enemy) {
    fireAt(enemy.x, enemy.y);
  } else {
    fireAt(lane.laneX * 42, 6 + lane.laneY * 19);
  }
}

function setControlIndicator(button, active) {
  button.classList.toggle("is-key-active", active);
}

function syncKeyboardIndicators() {
  setControlIndicator(leftBtn, keys.has("ArrowLeft") || keys.has("KeyA"));
  setControlIndicator(rightBtn, keys.has("ArrowRight") || keys.has("KeyD"));
  setControlIndicator(upBtn, keys.has("ArrowUp") || keys.has("KeyW"));
  setControlIndicator(downBtn, keys.has("ArrowDown") || keys.has("KeyS"));
  setControlIndicator(fireBtn, keys.has("Space") || keys.has("KeyF"));
}

window.addEventListener("resize", resize);
window.addEventListener("keydown", (event) => {
  if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Space"].includes(event.code)) {
    event.preventDefault();
  }
  const wasPressed = keys.has(event.code);
  keys.add(event.code);
  if ((event.code === "Enter" || event.code === "Space") && !state.running) resetGame();
  if (!wasPressed && state.running && !state.paused) {
    if (event.code === "ArrowLeft" || event.code === "KeyA") nudgePlayer(-0.55, 0);
    if (event.code === "ArrowRight" || event.code === "KeyD") nudgePlayer(0.55, 0);
    if (event.code === "ArrowUp" || event.code === "KeyW") nudgePlayer(0, -0.55);
    if (event.code === "ArrowDown" || event.code === "KeyS") nudgePlayer(0, 0.55);
    if (event.code === "Space" || event.code === "KeyF") fire();
  }
  if (event.code === "KeyP" && state.running) {
    state.paused = !state.paused;
    pauseBtn.classList.toggle("is-active", state.paused);
  }
  syncKeyboardIndicators();
});
window.addEventListener("keyup", (event) => {
  keys.delete(event.code);
  syncKeyboardIndicators();
});
startBtn.addEventListener("click", resetGame);
pauseBtn.addEventListener("click", () => {
  if (!state.running) return;
  state.paused = !state.paused;
  pauseBtn.classList.toggle("is-active", state.paused);
});

bindHold(leftBtn, () => nudgePlayer(-1, 0));
bindHold(rightBtn, () => nudgePlayer(1, 0));
bindHold(upBtn, () => nudgePlayer(0, -1));
bindHold(downBtn, () => nudgePlayer(0, 1));
bindHold(fireBtn, fire);
leftBtn.addEventListener("click", () => nudgePlayer(-1, 0));
rightBtn.addEventListener("click", () => nudgePlayer(1, 0));
upBtn.addEventListener("click", () => nudgePlayer(0, -1));
downBtn.addEventListener("click", () => nudgePlayer(0, 1));
fireBtn.addEventListener("click", fire);
canvas.addEventListener("pointerdown", handleCanvasPointer);
canvas.addEventListener("pointermove", (event) => {
  if (!state.running || (event.buttons !== 1 && event.pointerType !== "touch")) return;
  const lane = screenToLane(event.clientX, event.clientY);
  state.touchTargetX = lane.laneX;
  state.touchTargetY = lane.laneY;
});

resize();
requestAnimationFrame(draw);
