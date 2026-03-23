import "./style.css";
import { io, Socket } from "socket.io-client";
import * as THREE from "three";

type ServerPlayer = {
  id: string;
  name: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  health: number;
  alive: boolean;
  kills: number;
};

type ServerState = {
  phase: string;
  players: ServerPlayer[];
  zone: { cx: number; cz: number; r: number };
  winnerId: string | null;
  mapHalf: number;
};

const canvas = document.querySelector<HTMLCanvasElement>("#c")!;
const overlay = document.querySelector<HTMLDivElement>("#overlay")!;
const hud = document.querySelector<HTMLDivElement>("#hud")!;
const nameInput = document.querySelector<HTMLInputElement>("#name")!;
const playBtn = document.querySelector<HTMLButtonElement>("#play")!;
const healthFill = document.querySelector<HTMLSpanElement>("#health-fill")!;
const brInfo = document.querySelector<HTMLDivElement>("#br-info")!;
const phaseEl = document.querySelector<HTMLSpanElement>("#phase")!;

let socket: Socket | null = null;
let selfId: string | null = null;
let latestState: ServerState | null = null;

const keys = {
  forward: false,
  back: false,
  left: false,
  right: false,
  jump: false,
  sprint: false,
};
let yaw = 0;
let pitch = 0;
let shoot = false;
let pointerLocked = false;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x87b8e8);
scene.fog = new THREE.Fog(0x87b8e8, 80, 220);

const camera = new THREE.PerspectiveCamera(72, window.innerWidth / window.innerHeight, 0.1, 500);
camera.position.set(0, 1.6, 0);

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

const hemi = new THREE.HemisphereLight(0xffffff, 0x444466, 0.85);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffffff, 0.9);
sun.position.set(40, 80, 20);
scene.add(sun);

const groundGeo = new THREE.PlaneGeometry(400, 400);
const groundMat = new THREE.MeshStandardMaterial({ color: 0x3d6b4f, roughness: 0.9 });
const ground = new THREE.Mesh(groundGeo, groundMat);
ground.rotation.x = -Math.PI / 2;
scene.add(ground);

const grid = new THREE.GridHelper(400, 80, 0x000000, 0x1a3328);
grid.position.y = 0.01;
scene.add(grid);

const zoneRingGeo = new THREE.RingGeometry(1, 1.06, 96);
const zoneRingMat = new THREE.MeshBasicMaterial({
  color: 0xf97316,
  transparent: true,
  opacity: 0.35,
  side: THREE.DoubleSide,
});
const zoneRing = new THREE.Mesh(zoneRingGeo, zoneRingMat);
zoneRing.rotation.x = -Math.PI / 2;
zoneRing.position.y = 0.02;
scene.add(zoneRing);

const others = new Map<string, THREE.Group>();

function makePlayerMesh(isSelf: boolean): THREE.Group {
  const g = new THREE.Group();
  const bodyGeo = new THREE.CapsuleGeometry(0.45, 1.2, 4, 8);
  const bodyMat = new THREE.MeshStandardMaterial({
    color: isSelf ? 0x38bdf8 : 0xf43f5e,
    roughness: 0.5,
  });
  const body = new THREE.Mesh(bodyGeo, bodyMat);
  body.position.y = 0.6 + 0.6;
  g.add(body);
  const headGeo = new THREE.SphereGeometry(0.28, 12, 12);
  const head = new THREE.Mesh(headGeo, bodyMat);
  head.position.y = 1.6;
  g.add(head);
  return g;
}

function connectSocket(): void {
  const url = import.meta.env.VITE_SERVER_URL ?? "";
  socket = io(url, { transports: ["websocket", "polling"] });
  socket.on("connect", () => {
    socket?.emit("join", nameInput.value || "Player");
  });
  socket.on("joined", (msg: { id: string }) => {
    selfId = msg.id;
  });
  socket.on("state", (s: ServerState) => {
    latestState = s;
    syncRemotePlayers(s);
    updateHud(s);
  });
}

function syncRemotePlayers(s: ServerState): void {
  const seen = new Set<string>();
  for (const p of s.players) {
    if (p.id === selfId) continue;
    seen.add(p.id);
    let grp = others.get(p.id);
    if (!grp) {
      grp = makePlayerMesh(false);
      others.set(p.id, grp);
      scene.add(grp);
    }
    grp.visible = p.alive;
    grp.position.set(p.x, 0, p.z);
    grp.rotation.y = p.yaw + Math.PI;
  }
  for (const [id, grp] of others) {
    if (!seen.has(id)) {
      scene.remove(grp);
      others.delete(id);
    }
  }

  zoneRing.position.set(s.zone.cx, 0.02, s.zone.cz);
  zoneRing.scale.set(s.zone.r, s.zone.r, s.zone.r);
}

function updateHud(s: ServerState): void {
  const me = s.players.find((p) => p.id === selfId);
  if (me) {
    const pct = Math.max(0, Math.min(1, me.health / 100));
    healthFill.style.transform = `scaleX(${pct})`;
  }
  phaseEl.textContent =
    s.phase === "lobby"
      ? "로비"
      : s.phase === "countdown"
        ? "카운트다운"
        : s.phase === "playing"
          ? "전투"
          : "종료";
  const dist =
    me != null ? Math.hypot(me.x - s.zone.cx, me.z - s.zone.cz) : 0;
  const inZone = dist <= s.zone.r;
  brInfo.textContent = `안전지대 반경: ${Math.round(s.zone.r)}m · 중심까지 ${Math.round(dist)}m · ${inZone ? "안전" : "존 데미지"}`;
  if (s.phase === "ended" && s.winnerId) {
    const w = s.players.find((p) => p.id === s.winnerId);
    brInfo.textContent += w ? ` · 승자: ${w.name}` : "";
  }
}

window.addEventListener("keydown", (e) => {
  if (e.code === "KeyW") keys.forward = true;
  if (e.code === "KeyS") keys.back = true;
  if (e.code === "KeyA") keys.left = true;
  if (e.code === "KeyD") keys.right = true;
  if (e.code === "Space") {
    keys.jump = true;
    e.preventDefault();
  }
  if (e.code === "ShiftLeft" || e.code === "ShiftRight") keys.sprint = true;
});
window.addEventListener("keyup", (e) => {
  if (e.code === "KeyW") keys.forward = false;
  if (e.code === "KeyS") keys.back = false;
  if (e.code === "KeyA") keys.left = false;
  if (e.code === "KeyD") keys.right = false;
  if (e.code === "Space") keys.jump = false;
  if (e.code === "ShiftLeft" || e.code === "ShiftRight") keys.sprint = false;
});

canvas.addEventListener("click", () => {
  if (!overlay.classList.contains("hidden")) return;
  canvas.requestPointerLock();
});

document.addEventListener("pointerlockchange", () => {
  pointerLocked = document.pointerLockElement === canvas;
});

document.addEventListener("mousemove", (e) => {
  if (!pointerLocked) return;
  const sens = 0.0022;
  yaw -= e.movementX * sens;
  pitch -= e.movementY * sens;
  pitch = Math.max(-1.45, Math.min(1.45, pitch));
});

canvas.addEventListener("mousedown", (e) => {
  if (e.button === 0) shoot = true;
});

playBtn.addEventListener("click", () => {
  overlay.classList.add("hidden");
  hud.classList.remove("hidden");
  connectSocket();
  setTimeout(() => canvas.requestPointerLock(), 100);
});

window.addEventListener("resize", () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

let lastInput = 0;
function sendInput(): void {
  if (!socket?.connected) return;
  const now = performance.now();
  if (now - lastInput < 33) return;
  lastInput = now;
  const fire = shoot;
  shoot = false;
  socket.emit("input", {
    ...keys,
    yaw,
    pitch,
    shoot: fire,
  });
}

function animate(): void {
  requestAnimationFrame(animate);
  sendInput();

  if (latestState && selfId) {
    const me = latestState.players.find((p) => p.id === selfId);
    if (me && me.alive) {
      camera.position.set(me.x, me.y, me.z);
      camera.rotation.order = "YXZ";
      camera.rotation.y = yaw;
      camera.rotation.x = pitch;
    }
  }

  renderer.render(scene, camera);
}

animate();
