import * as THREE from 'three';

export type BoatType = 'speedboat' | 'skiff' | 'yacht';

export type BoatSpawn = {
  type: BoatType;
  name: string;
  color: number;
  position: [number, number];
  yaw: number;
};

const hullSections = [
  { z: -5.2, width: 0.12, keel: 0.48, deck: 0.82 },
  { z: -3.8, width: 0.92, keel: 0.2, deck: 0.88 },
  { z: -1.2, width: 1.48, keel: 0.16, deck: 0.94 },
  { z: 2.4, width: 1.62, keel: 0.24, deck: 0.93 },
  { z: 4.5, width: 1.35, keel: 0.42, deck: 0.86 },
];

function createHullGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const indices: number[] = [];
  for (const section of hullSections) {
    positions.push(
      -section.width, section.keel, section.z,
      section.width, section.keel, section.z,
      -section.width, section.deck, section.z,
      section.width, section.deck, section.z,
    );
  }
  for (let section = 0; section < hullSections.length - 1; section++) {
    const a = section * 4;
    const b = a + 4;
    indices.push(
      a, b, a + 1, a + 1, b, b + 1,
      a + 2, a + 3, b + 2, a + 3, b + 3, b + 2,
      a, a + 2, b, a + 2, b + 2, b,
      a + 1, b + 1, a + 3, a + 3, b + 1, b + 3,
    );
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

const hullGeometry = createHullGeometry();
const boxGeometry = new THREE.BoxGeometry(1, 1, 1);
const sphereGeometry = new THREE.SphereGeometry(0.12, 6, 5);
const deckMaterial = new THREE.MeshStandardMaterial({ color: 0xe7d9bb, roughness: 0.82 });
const windowMaterial = new THREE.MeshStandardMaterial({
  color: 0x9fe5ec,
  metalness: 0.35,
  roughness: 0.2,
  transparent: true,
  opacity: 0.72,
});
const chromeMaterial = new THREE.MeshStandardMaterial({ color: 0xc3d0d0, metalness: 0.82, roughness: 0.28 });
const darkMaterial = new THREE.MeshStandardMaterial({ color: 0x253a43, metalness: 0.45, roughness: 0.48 });
const whiteMaterial = new THREE.MeshStandardMaterial({ color: 0xf3eee1, roughness: 0.54 });
const wakeGeometry = new THREE.PlaneGeometry(2.2, 8);
const wakeMaterial = new THREE.MeshBasicMaterial({
  color: 0xaaf7f1,
  transparent: true,
  opacity: 0.27,
  depthWrite: false,
  side: THREE.DoubleSide,
});

type SplashParticle = {
  mesh: THREE.Mesh;
  life: number;
  velocity: THREE.Vector3;
};

export class Boat {
  readonly root = new THREE.Group();
  readonly type: BoatType;
  readonly name: string;
  readonly maxSpeed: number;
  speed = 0;
  durability = 100;
  private readonly wake: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private readonly splashParticles: SplashParticle[] = [];
  private readonly forward = new THREE.Vector3();
  private throttle = 0;
  private wavePhase = Math.random() * Math.PI * 2;
  private verticalVelocity = 0;
  private jumpHeight = 0;
  private rampCooldown = 0;
  private splashTimer = 0;

  constructor(spawn: BoatSpawn) {
    this.type = spawn.type;
    this.name = spawn.name;
    this.maxSpeed = spawn.type === 'speedboat' ? 26 : spawn.type === 'yacht' ? 16 : 12;
    this.root.name = `boat-${spawn.type}`;
    this.root.position.set(spawn.position[0], 0.1, spawn.position[1]);
    this.root.rotation.y = spawn.yaw;
    this.buildModel(spawn.color);
    this.wake = new THREE.Mesh(wakeGeometry, wakeMaterial.clone());
    this.wake.rotation.x = -Math.PI / 2;
    this.wake.position.y = -0.07;
    this.wake.visible = false;
    this.root.add(this.wake);
    this.buildSplashPool();
  }

  get position(): THREE.Vector3 {
    return this.root.position;
  }

  get yaw(): number {
    return this.root.rotation.y;
  }

  get speedKmh(): number {
    return Math.round(Math.abs(this.speed) * 3.6);
  }

  damageFromGunfire(amount: number): number {
    if (amount > 0) this.durability = Math.max(0, this.durability - amount);
    return this.durability;
  }

  getDriverSeat(target: THREE.Vector3): THREE.Vector3 {
    return target.set(0, this.type === 'yacht' ? 0.98 : 0.88, -0.38);
  }

  getExitPosition(target: THREE.Vector3): THREE.Vector3 {
    const sideX = Math.cos(this.yaw);
    const sideZ = -Math.sin(this.yaw);
    return target.set(
      this.position.x + sideX * 3.6,
      Math.max(0.24, this.position.y + 0.15),
      this.position.z + sideZ * 3.6,
    );
  }

  update(
    deltaTime: number,
    keys: ReadonlySet<string>,
    elapsed: number,
    waterHeight: (x: number, z: number) => number,
    launchRamp: (x: number, z: number, yaw: number, speed: number) => boolean,
    active: boolean,
  ): void {
    const dt = Math.min(deltaTime, 0.06);
    this.rampCooldown = Math.max(0, this.rampCooldown - dt);
    const throttleInput = active
      ? Number(keys.has('KeyW')) - Number(keys.has('KeyS')) * 0.62
      : 0;
    this.throttle = THREE.MathUtils.damp(this.throttle, throttleInput, throttleInput ? 1.65 : 2.4, dt);
    const damageFactor = 0.45 + this.durability / 100 * 0.55;
    const targetSpeed = this.throttle * this.maxSpeed * damageFactor;
    this.speed = THREE.MathUtils.damp(this.speed, targetSpeed, Math.abs(targetSpeed) > Math.abs(this.speed) ? 1.25 : 2.6, dt);
    const steering = active ? Number(keys.has('KeyA')) - Number(keys.has('KeyD')) : 0;
    const speedFactor = THREE.MathUtils.clamp(Math.abs(this.speed) / this.maxSpeed, 0.12, 1);
    this.root.rotation.y += steering * speedFactor * (this.type === 'speedboat' ? 0.78 : 0.48)
      * Math.sign(this.speed || 1) * dt;
    this.forward.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));

    if (active && this.rampCooldown <= 0 && Math.abs(this.speed) > 7
      && launchRamp(this.position.x, this.position.z, this.yaw, this.speed)) {
      this.verticalVelocity = 4.8 + Math.min(Math.abs(this.speed), 24) * 0.16;
      this.rampCooldown = 1.8;
    }

    const nextX = this.position.x + this.forward.x * this.speed * dt;
    const nextZ = this.position.z + this.forward.z * this.speed * dt;
    const boundedX = THREE.MathUtils.clamp(nextX, -825, 825);
    const boundedZ = THREE.MathUtils.clamp(nextZ, 741, 1660);
    if (boundedX !== nextX || boundedZ !== nextZ) {
      this.speed *= 0.45;
      this.throttle = 0;
    } else {
      this.position.x = nextX;
      this.position.z = nextZ;
    }

    const surface = waterHeight(this.position.x, this.position.z);
    const bob = Math.sin(elapsed * 1.35 + this.wavePhase) * 0.13
      + Math.sin(elapsed * 0.82 + this.wavePhase * 1.7) * 0.08;
    this.jumpHeight += this.verticalVelocity * dt;
    this.verticalVelocity -= 11.5 * dt;
    if (this.jumpHeight <= 0) {
      if (this.verticalVelocity < -2.2) this.emitSplash();
      this.jumpHeight = 0;
      this.verticalVelocity = 0;
    }
    this.root.position.y = surface - 0.2 + bob + this.jumpHeight;
    this.root.rotation.x = Math.sin(elapsed * 1.15 + this.wavePhase) * 0.035
      - THREE.MathUtils.clamp(this.throttle * 0.045, -0.06, 0.1)
      + Math.min(0, this.verticalVelocity) * 0.004;
    this.root.rotation.z = Math.sin(elapsed * 0.92 + this.wavePhase * 2) * 0.045
      - steering * speedFactor * 0.055;

    this.wake.visible = Math.abs(this.speed) > 1.2;
    this.wake.position.x = 0;
    this.wake.position.z = 3.4;
    this.wake.scale.set(0.55 + speedFactor * 0.75, 0.55 + speedFactor * 0.65, 1);
    this.wake.material.opacity = 0.12 + speedFactor * 0.22;
    this.updateSplashes(dt, active && Math.abs(this.speed) > 2);
  }

  private buildModel(color: number): void {
    const hullMaterial = new THREE.MeshStandardMaterial({
      color,
      metalness: 0.26,
      roughness: 0.42,
      flatShading: true,
      side: THREE.DoubleSide,
    });
    const hull = new THREE.Mesh(hullGeometry, hullMaterial);
    const scale = this.type === 'yacht' ? 1.48 : this.type === 'skiff' ? 0.82 : 1;
    hull.scale.set(scale, 1, scale);
    hull.castShadow = false;
    this.root.add(hull);

    const deck = new THREE.Mesh(new THREE.BoxGeometry(2.7, 0.12, 5.2), deckMaterial);
    deck.scale.set(scale, 1, scale);
    deck.position.set(0, 0.82, 0.05);
    this.root.add(deck);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.035, 4.8), whiteMaterial);
    stripe.scale.set(scale, 1, scale);
    stripe.position.set(0, 0.9, -0.05);
    this.root.add(stripe);

    const model = new THREE.Group();
    model.scale.setScalar(scale);
    this.root.add(model);
    if (this.type === 'yacht') {
      const cabin = new THREE.Mesh(new THREE.BoxGeometry(2.35, 1.42, 2.4), whiteMaterial);
      cabin.position.set(0, 1.55, 0.35);
      model.add(cabin);
      const glazing = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.68, 0.1), windowMaterial);
      glazing.position.set(0, 1.82, -0.9);
      model.add(glazing);
      const upperDeck = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.14, 1.45), deckMaterial);
      upperDeck.position.set(0, 2.33, 1.05);
      model.add(upperDeck);
      const canopy = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.14, 1.5), hullMaterial);
      canopy.position.set(0, 2.58, 1.05);
      model.add(canopy);
    } else if (this.type === 'skiff') {
      const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.72, 0.12), windowMaterial);
      windshield.position.set(0, 1.2, -1.5);
      windshield.rotation.x = -0.18;
      model.add(windshield);
      for (const z of [-0.8, 1.1]) {
        const seat = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.24, 0.58), darkMaterial);
        seat.position.set(0, 1.03, z);
        model.add(seat);
      }
    } else {
      const console = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.85, 0.78), whiteMaterial);
      console.position.set(0, 1.14, -0.85);
      model.add(console);
      const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.82, 0.1), windowMaterial);
      windshield.position.set(0, 1.62, -1.05);
      windshield.rotation.x = -0.2;
      model.add(windshield);
      const seat = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.24, 0.6), darkMaterial);
      seat.position.set(0, 1.03, 0.08);
      model.add(seat);
      const rail = new THREE.InstancedMesh(
        new THREE.CylinderGeometry(0.045, 0.045, 1, 6),
        chromeMaterial,
        8,
      );
      const dummy = new THREE.Object3D();
      const railPositions = [
        [-1.25, 1.2, -2.8], [1.25, 1.2, -2.8],
        [-1.45, 1.2, 1.6], [1.45, 1.2, 1.6],
        [-1.25, 1.2, 2.8], [1.25, 1.2, 2.8],
        [0, 1.2, 3.7], [0, 1.2, -3.7],
      ];
      for (let index = 0; index < railPositions.length; index++) {
        const [x, y, z] = railPositions[index];
        dummy.position.set(x, y, z);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        rail.setMatrixAt(index, dummy.matrix);
      }
      rail.instanceMatrix.needsUpdate = true;
      model.add(rail);
    }

    const engines = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.16, 0.2, 0.85, 8),
      chromeMaterial,
      this.type === 'speedboat' ? 2 : 1,
    );
    const engineCount = this.type === 'speedboat' ? 2 : 1;
    const dummy = new THREE.Object3D();
    for (let index = 0; index < engineCount; index++) {
      dummy.position.set(engineCount === 1 ? 0 : (index === 0 ? -0.48 : 0.48), 0.5, 3.75);
      dummy.rotation.x = Math.PI / 2;
      dummy.updateMatrix();
      engines.setMatrixAt(index, dummy.matrix);
    }
    engines.instanceMatrix.needsUpdate = true;
    this.root.add(engines);

    const headlights = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.18, 8, 6),
      new THREE.MeshBasicMaterial({ color: 0xfff0bd, toneMapped: false }),
      2,
    );
    for (let index = 0; index < 2; index++) {
      dummy.position.set(index === 0 ? -0.9 : 0.9, 0.7, -4.55);
      dummy.scale.set(1, 0.68, 0.5);
      dummy.updateMatrix();
      headlights.setMatrixAt(index, dummy.matrix);
    }
    headlights.instanceMatrix.needsUpdate = true;
    this.root.add(headlights);
  }

  private buildSplashPool(): void {
    const splashMaterial = new THREE.MeshBasicMaterial({
      color: 0xb5fbff,
      transparent: true,
      opacity: 0.75,
      depthWrite: false,
    });
    for (let index = 0; index < 8; index++) {
      const mesh = new THREE.Mesh(sphereGeometry, splashMaterial);
      mesh.visible = false;
      this.root.add(mesh);
      this.splashParticles.push({
        mesh,
        life: 0,
        velocity: new THREE.Vector3(),
      });
    }
  }

  private emitSplash(): void {
    const particle = this.splashParticles.find((entry) => entry.life <= 0);
    if (!particle) return;
    particle.life = 0.48;
    particle.mesh.visible = true;
    particle.mesh.position.set((Math.random() - 0.5) * 1.5, 0.22, 3.2 + Math.random() * 1.4);
    particle.velocity.set((Math.random() - 0.5) * 2.8, 1.4 + Math.random() * 2.2, 1.3 + Math.random() * 2.2);
  }

  private updateSplashes(deltaTime: number, createWake: boolean): void {
    this.splashTimer -= deltaTime;
    if (createWake && this.splashTimer <= 0) {
      this.splashTimer = 0.11;
      this.emitSplash();
    }
    for (const particle of this.splashParticles) {
      if (particle.life <= 0) continue;
      particle.life = Math.max(0, particle.life - deltaTime);
      particle.mesh.position.addScaledVector(particle.velocity, deltaTime);
      particle.velocity.y -= 5 * deltaTime;
      particle.mesh.scale.setScalar(Math.max(0.04, particle.life * 0.32));
      particle.mesh.visible = particle.life > 0;
    }
  }
}
