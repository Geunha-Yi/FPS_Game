import * as THREE from 'three';

const ARENA_SIZE = 48;
const SPAWN_RADIUS = 22;
const MONSTER_SPEED = 4;
const BULLET_SPEED = 42;
const FIRE_COOLDOWN = 0.12;
const MONSTER_SPAWN_INTERVAL = 1.8;
const MONSTER_HP = 2;
const BULLET_DAMAGE = 1;
const PLAYER_MAX_HP = 100;
const CONTACT_DAMAGE = 15;
const CONTACT_COOLDOWN = 0.6;

const scoreEl = document.getElementById('score');
const healthEl = document.getElementById('health');
const gameoverEl = document.getElementById('gameover');
const finalScoreEl = document.getElementById('final-score');
const restartBtn = document.getElementById('restart');

let score = 0;
let playerHp = PLAYER_MAX_HP;
let gameActive = true;
let fireTimer = 0;
let spawnTimer = 0;
let contactTimer = 0;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0c0c18);
scene.fog = new THREE.Fog(0x0c0c18, 35, 65);

const camera = new THREE.PerspectiveCamera(
  50,
  window.innerWidth / window.innerHeight,
  0.1,
  200
);
camera.position.set(0, 28, 28);
camera.lookAt(0, 0, 0);

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.appendChild(renderer.domElement);

const ambient = new THREE.AmbientLight(0x6688cc, 0.45);
scene.add(ambient);

const sun = new THREE.DirectionalLight(0xffeedd, 1.1);
sun.position.set(12, 32, 10);
sun.castShadow = true;
sun.shadow.mapSize.setScalar(2048);
sun.shadow.camera.near = 0.5;
sun.shadow.camera.far = 80;
sun.shadow.camera.left = -35;
sun.shadow.camera.right = 35;
sun.shadow.camera.top = 35;
sun.shadow.camera.bottom = -35;
scene.add(sun);

const fill = new THREE.DirectionalLight(0x4466aa, 0.35);
fill.position.set(-18, 14, -12);
scene.add(fill);

const groundGeo = new THREE.PlaneGeometry(ARENA_SIZE * 2, ARENA_SIZE * 2);
const groundMat = new THREE.MeshStandardMaterial({
  color: 0x1e2438,
  roughness: 0.85,
  metalness: 0.1,
});
const ground = new THREE.Mesh(groundGeo, groundMat);
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

const grid = new THREE.GridHelper(ARENA_SIZE * 1.6, 32, 0x334466, 0x223344);
grid.position.y = 0.02;
scene.add(grid);

const playerGeo = new THREE.CylinderGeometry(0.45, 0.55, 1.2, 16);
const playerMat = new THREE.MeshStandardMaterial({
  color: 0x44aaff,
  roughness: 0.4,
  metalness: 0.3,
});
const playerMesh = new THREE.Mesh(playerGeo, playerMat);
playerMesh.position.y = 0.6;
playerMesh.castShadow = true;
scene.add(playerMesh);

const aimRingGeo = new THREE.RingGeometry(0.65, 0.75, 32);
const aimRingMat = new THREE.MeshBasicMaterial({
  color: 0x88ccff,
  transparent: true,
  opacity: 0.5,
  side: THREE.DoubleSide,
});
const aimRing = new THREE.Mesh(aimRingGeo, aimRingMat);
aimRing.rotation.x = -Math.PI / 2;
aimRing.position.y = 0.03;
scene.add(aimRing);

const raycaster = new THREE.Raycaster();
const mouse = new THREE.Vector2();
let aimPoint = new THREE.Vector3(0, 0, -8);

function updateAim(clientX, clientY) {
  mouse.x = (clientX / window.innerWidth) * 2 - 1;
  mouse.y = -(clientY / window.innerHeight) * 2 + 1;
  raycaster.setFromCamera(mouse, camera);
  const hit = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const target = new THREE.Vector3();
  raycaster.ray.intersectPlane(hit, target);
  if (target) {
    aimPoint.copy(target);
    const dx = aimPoint.x - playerMesh.position.x;
    const dz = aimPoint.z - playerMesh.position.z;
    const ang = Math.atan2(dz, dx);
    playerMesh.rotation.y = -ang + Math.PI / 2;
    aimRing.position.x = aimPoint.x;
    aimRing.position.z = aimPoint.z;
  }
}

window.addEventListener('pointermove', (e) => {
  updateAim(e.clientX, e.clientY);
});

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

const bullets = [];
const monsters = [];

const bulletGeo = new THREE.SphereGeometry(0.12, 8, 8);
const bulletMat = new THREE.MeshStandardMaterial({
  color: 0xffdd44,
  emissive: 0xaa6600,
  emissiveIntensity: 0.6,
});

const monsterGeo = new THREE.CapsuleGeometry(0.5, 1.1, 6, 12);
const monsterMat = new THREE.MeshStandardMaterial({
  color: 0xcc3344,
  roughness: 0.55,
});

function spawnMonster() {
  const angle = Math.random() * Math.PI * 2;
  const mesh = new THREE.Mesh(monsterGeo, monsterMat);
  mesh.position.set(
    Math.cos(angle) * SPAWN_RADIUS,
    0.85,
    Math.sin(angle) * SPAWN_RADIUS
  );
  mesh.castShadow = true;
  scene.add(mesh);
  monsters.push({
    mesh,
    hp: MONSTER_HP,
  });
}

function fire() {
  if (!gameActive) return;
  const origin = new THREE.Vector3(
    playerMesh.position.x,
    0.9,
    playerMesh.position.z
  );
  const dir = new THREE.Vector3(
    aimPoint.x - origin.x,
    0,
    aimPoint.z - origin.z
  );
  if (dir.lengthSq() < 0.01) {
    dir.set(0, 0, -1);
  }
  dir.normalize();

  const bullet = new THREE.Mesh(bulletGeo, bulletMat);
  bullet.position.copy(origin);
  bullet.castShadow = true;
  scene.add(bullet);
  bullets.push({
    mesh: bullet,
    velocity: dir.clone().multiplyScalar(BULLET_SPEED),
  });
}

let firing = false;

window.addEventListener('pointerdown', (e) => {
  if (e.button === 0) {
    firing = true;
    fire();
    fireTimer = FIRE_COOLDOWN;
  }
});

window.addEventListener('pointerup', (e) => {
  if (e.button === 0) firing = false;
});

window.addEventListener('keydown', (e) => {
  if (e.code === 'Space') {
    e.preventDefault();
    firing = true;
    fire();
    fireTimer = FIRE_COOLDOWN;
  }
});

window.addEventListener('keyup', (e) => {
  if (e.code === 'Space') firing = false;
});

function updateHud() {
  scoreEl.textContent = `점수: ${score}`;
  healthEl.textContent = `체력: ${Math.max(0, Math.floor(playerHp))}`;
}

function gameOver() {
  gameActive = false;
  gameoverEl.classList.remove('hidden');
  finalScoreEl.textContent = `최종 점수: ${score}`;
}

restartBtn.addEventListener('click', () => {
  score = 0;
  playerHp = PLAYER_MAX_HP;
  gameActive = true;
  fireTimer = 0;
  spawnTimer = 0;
  contactTimer = 0;
  gameoverEl.classList.add('hidden');

  for (const b of bullets) {
    scene.remove(b.mesh);
  }
  bullets.length = 0;
  for (const m of monsters) {
    scene.remove(m.mesh);
  }
  monsters.length = 0;

  updateHud();
});

const clock = new THREE.Clock();

function tick() {
  const dt = Math.min(clock.getDelta(), 0.1);

  if (gameActive) {
    fireTimer -= dt;
    if (firing && fireTimer <= 0) {
      fire();
      fireTimer = FIRE_COOLDOWN;
    }

    spawnTimer -= dt;
    if (spawnTimer <= 0) {
      spawnMonster();
      spawnTimer = MONSTER_SPAWN_INTERVAL;
    }

    for (let i = bullets.length - 1; i >= 0; i--) {
      const b = bullets[i];
      b.mesh.position.addScaledVector(b.velocity, dt);
      if (
        Math.abs(b.mesh.position.x) > ARENA_SIZE ||
        Math.abs(b.mesh.position.z) > ARENA_SIZE
      ) {
        scene.remove(b.mesh);
        bullets.splice(i, 1);
        continue;
      }

      for (let j = monsters.length - 1; j >= 0; j--) {
        const m = monsters[j];
        const dx = b.mesh.position.x - m.mesh.position.x;
        const dz = b.mesh.position.z - m.mesh.position.z;
        if (dx * dx + dz * dz < 0.65) {
          m.hp -= BULLET_DAMAGE;
          scene.remove(b.mesh);
          bullets.splice(i, 1);
          if (m.hp <= 0) {
            scene.remove(m.mesh);
            monsters.splice(j, 1);
            score += 10;
            updateHud();
          }
          break;
        }
      }
    }

    let playerHit = false;
    for (const m of monsters) {
      const dx = m.mesh.position.x - playerMesh.position.x;
      const dz = m.mesh.position.z - playerMesh.position.z;
      const dist = Math.sqrt(dx * dx + dz * dz);
      const toPlayer = new THREE.Vector3(-dx, 0, -dz);
      if (toPlayer.lengthSq() > 0.001) {
        toPlayer.normalize();
        m.mesh.position.addScaledVector(toPlayer, MONSTER_SPEED * dt);
      }
      if (dist < 1.1) playerHit = true;
    }

    if (playerHit) {
      contactTimer -= dt;
      if (contactTimer <= 0) {
        playerHp -= CONTACT_DAMAGE;
        contactTimer = CONTACT_COOLDOWN;
        updateHud();
        if (playerHp <= 0) gameOver();
      }
    } else {
      contactTimer = 0;
    }
  }

  renderer.render(scene, camera);
  requestAnimationFrame(tick);
}

updateAim(window.innerWidth / 2, window.innerHeight / 2);
updateHud();
requestAnimationFrame(tick);
