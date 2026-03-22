import type { Server, Socket } from "socket.io";
import { horizontalDistance2D, rayCapsuleHit, vec3Normalize, type Vec3 } from "./math3.js";

const TICK_MS = 50;
const MAP_HALF = 120;
const GROUND_Y = 0;
const EYE_HEIGHT = 1.6;
const PLAYER_RADIUS = 0.45;
const PLAYER_CAPSULE_HEIGHT = 1.2;
const GRAVITY = -28;
const MOVE_SPEED = 9;
const SPRINT_MULT = 1.45;
const JUMP_V = 9;
const MAX_HEALTH = 100;
const ZONE_DAMAGE_PER_SEC = 8;
const MIN_ZONE_RADIUS = 18;
const ZONE_SHRINK_INTERVAL_MS = 12_000;
const ZONE_SHRINK_FACTOR = 0.88;
const MIN_PLAYERS_TO_START = 1;

export type PlayerPublic = {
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

type PlayerInternal = PlayerPublic & {
  vx: number;
  vy: number;
  vz: number;
  lastInput: InputPayload;
  prevShoot: boolean;
};

export type InputPayload = {
  forward: boolean;
  back: boolean;
  left: boolean;
  right: boolean;
  jump: boolean;
  sprint: boolean;
  yaw: number;
  pitch: number;
  shoot: boolean;
};

type GamePhase = "lobby" | "countdown" | "playing" | "ended";

export class GameRoom {
  private io: Server;
  private players = new Map<string, PlayerInternal>();
  private phase: GamePhase = "lobby";
  private zoneCenter: Vec3 = { x: 0, y: 0, z: 0 };
  private zoneRadius = MAP_HALF * 0.85;
  private nextShrinkAt = 0;
  private winnerId: string | null = null;
  private tickHandle: ReturnType<typeof setInterval> | null = null;
  private countdownEndsAt = 0;
  /** Players alive when the round began (used so solo practice does not instant-win). */
  private roundPlayersAtStart = 0;

  constructor(io: Server) {
    this.io = io;
  }

  attachSocket(socket: Socket): void {
    socket.on("join", (name: string) => {
      const display = typeof name === "string" && name.trim().length > 0 ? name.trim().slice(0, 24) : "Player";
      const spawn = this.randomSpawn();
      const p: PlayerInternal = {
        id: socket.id,
        name: display,
        ...spawn,
        yaw: Math.random() * Math.PI * 2,
        pitch: 0,
        health: MAX_HEALTH,
        alive: true,
        kills: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        lastInput: defaultInput(),
        prevShoot: false,
      };
      this.players.set(socket.id, p);
      socket.emit("joined", { id: socket.id });
      this.broadcastState();
      this.maybeStartCountdown();
    });

    socket.on("input", (payload: InputPayload) => {
      const p = this.players.get(socket.id);
      if (!p || !p.alive) return;
      p.lastInput = sanitizeInput(payload);
    });

    socket.on("disconnect", () => {
      this.players.delete(socket.id);
      this.checkWinCondition();
      this.broadcastState();
    });
  }

  start(): void {
    if (this.tickHandle) return;
    this.tickHandle = setInterval(() => this.tick(), TICK_MS);
  }

  /** Starts 5s countdown when enough players are in lobby (also after a round ends). */
  private maybeStartCountdown(): void {
    const aliveCount = [...this.players.values()].filter((p) => p.alive).length;
    if (this.phase === "lobby" && aliveCount >= MIN_PLAYERS_TO_START) {
      this.phase = "countdown";
      this.countdownEndsAt = Date.now() + 5000;
    }
  }

  private randomSpawn(): { x: number; y: number; z: number } {
    const angle = Math.random() * Math.PI * 2;
    const dist = 20 + Math.random() * (this.zoneRadius * 0.6);
    const x = Math.cos(angle) * dist;
    const z = Math.sin(angle) * dist;
    return { x, y: GROUND_Y + EYE_HEIGHT, z };
  }

  private tick(): void {
    const now = Date.now();
    if (this.phase === "countdown" && now >= this.countdownEndsAt) {
      this.phase = "playing";
      this.zoneCenter = { x: 0, y: 0, z: 0 };
      this.zoneRadius = MAP_HALF * 0.85;
      this.nextShrinkAt = now + ZONE_SHRINK_INTERVAL_MS;
      this.roundPlayersAtStart = 0;
      for (const p of this.players.values()) {
        if (p.alive) {
          this.roundPlayersAtStart += 1;
          const s = this.randomSpawn();
          p.x = s.x;
          p.y = s.y;
          p.z = s.z;
          p.health = MAX_HEALTH;
        }
      }
    }

    if (this.phase === "playing") {
      if (now >= this.nextShrinkAt) {
        this.nextShrinkAt = now + ZONE_SHRINK_INTERVAL_MS;
        this.zoneRadius = Math.max(MIN_ZONE_RADIUS, this.zoneRadius * ZONE_SHRINK_FACTOR);
      }
      const dt = TICK_MS / 1000;
      for (const p of this.players.values()) {
        if (!p.alive) continue;
        this.simulateMovement(p, dt);
        this.applyZoneDamage(p, dt);
        const inp = p.lastInput;
        const edge = inp.shoot && !p.prevShoot;
        p.prevShoot = inp.shoot;
        if (edge) {
          this.resolveShot(p);
        }
      }
      this.checkWinCondition();
    }

    this.broadcastState();
  }

  private simulateMovement(p: PlayerInternal, dt: number): void {
    const input = p.lastInput;
    p.yaw = input.yaw;
    p.pitch = Math.max(-1.45, Math.min(1.45, input.pitch));

    const sin = Math.sin(p.yaw);
    const cos = Math.cos(p.yaw);
    let mx = 0;
    let mz = 0;
    if (input.forward) {
      mx += sin;
      mz += cos;
    }
    if (input.back) {
      mx -= sin;
      mz -= cos;
    }
    if (input.left) {
      mx -= cos;
      mz += sin;
    }
    if (input.right) {
      mx += cos;
      mz -= sin;
    }
    const hLen = Math.hypot(mx, mz);
    if (hLen > 1e-6) {
      mx /= hLen;
      mz /= hLen;
    }
    const sp = MOVE_SPEED * (input.sprint ? SPRINT_MULT : 1);
    p.vx = mx * sp;
    p.vz = mz * sp;

    if (input.jump && p.y <= GROUND_Y + EYE_HEIGHT + 0.05) {
      p.vy = JUMP_V;
    }

    p.vy += GRAVITY * dt;
    p.x += p.vx * dt;
    p.z += p.vz * dt;
    p.y += p.vy * dt;

    p.x = Math.max(-MAP_HALF, Math.min(MAP_HALF, p.x));
    p.z = Math.max(-MAP_HALF, Math.min(MAP_HALF, p.z));

    const ground = GROUND_Y + EYE_HEIGHT;
    if (p.y < ground) {
      p.y = ground;
      p.vy = 0;
    }

  }

  private applyZoneDamage(p: PlayerInternal, dt: number): void {
    const dist2d = horizontalDistance2D({ x: p.x, y: 0, z: p.z }, this.zoneCenter);
    if (dist2d > this.zoneRadius) {
      p.health -= (ZONE_DAMAGE_PER_SEC * dt);
      if (p.health <= 0) {
        p.health = 0;
        p.alive = false;
      }
    }
  }

  private resolveShot(shooter: PlayerInternal): void {
    const yaw = shooter.yaw;
    const pitch = shooter.pitch;
    const dir: Vec3 = {
      x: Math.sin(yaw) * Math.cos(pitch),
      y: -Math.sin(pitch),
      z: Math.cos(yaw) * Math.cos(pitch),
    };
    const d = vec3Normalize(dir);
    const origin: Vec3 = { x: shooter.x, y: shooter.y, z: shooter.z };

    let bestT: number | null = null;
    let hitId: string | null = null;

    for (const target of this.players.values()) {
      if (!target.alive || target.id === shooter.id) continue;
      const bottom: Vec3 = { x: target.x, y: GROUND_Y, z: target.z };
      const t = rayCapsuleHit(origin, d, bottom, PLAYER_RADIUS, PLAYER_CAPSULE_HEIGHT);
      if (t !== null && t < 200 && (bestT === null || t < bestT)) {
        bestT = t;
        hitId = target.id;
      }
    }

    if (hitId) {
      const tgt = this.players.get(hitId);
      if (tgt && tgt.alive) {
        tgt.health -= 34;
        if (tgt.health <= 0) {
          tgt.health = 0;
          tgt.alive = false;
          shooter.kills += 1;
        }
      }
    }
  }

  private checkWinCondition(): void {
    if (this.phase !== "playing") return;
    const alive = [...this.players.values()].filter((p) => p.alive);
    if (this.roundPlayersAtStart < 2) {
      if (alive.length === 0) {
        this.phase = "ended";
        this.winnerId = null;
        this.scheduleNextRound();
      }
      return;
    }
    if (alive.length <= 1) {
      this.phase = "ended";
      this.winnerId = alive[0]?.id ?? null;
      this.scheduleNextRound();
    }
  }

  private scheduleNextRound(): void {
    setTimeout(() => {
      this.phase = "lobby";
      this.winnerId = null;
      this.roundPlayersAtStart = 0;
      for (const p of this.players.values()) {
        p.alive = true;
        p.health = MAX_HEALTH;
        p.kills = 0;
        const s = this.randomSpawn();
        p.x = s.x;
        p.y = s.y;
        p.z = s.z;
      }
      this.maybeStartCountdown();
    }, 8000);
  }

  private broadcastState(): void {
    const list: PlayerPublic[] = [...this.players.values()].map((p) => ({
      id: p.id,
      name: p.name,
      x: p.x,
      y: p.y,
      z: p.z,
      yaw: p.yaw,
      pitch: p.pitch,
      health: p.health,
      alive: p.alive,
      kills: p.kills,
    }));
    this.io.emit("state", {
      phase: this.phase,
      players: list,
      zone: { cx: this.zoneCenter.x, cz: this.zoneCenter.z, r: this.zoneRadius },
      winnerId: this.winnerId,
      mapHalf: MAP_HALF,
    });
  }
}

function defaultInput(): InputPayload {
  return {
    forward: false,
    back: false,
    left: false,
    right: false,
    jump: false,
    sprint: false,
    yaw: 0,
    pitch: 0,
    shoot: false,
  };
}

function sanitizeInput(p: InputPayload): InputPayload {
  return {
    forward: !!p.forward,
    back: !!p.back,
    left: !!p.left,
    right: !!p.right,
    jump: !!p.jump,
    sprint: !!p.sprint,
    yaw: Number.isFinite(p.yaw) ? p.yaw : 0,
    pitch: Number.isFinite(p.pitch) ? p.pitch : 0,
    shoot: !!p.shoot,
  };
}

// Fix: I used p.shootPending in PlayerInternal but didn't declare it - need to add to type and fix tick flow
