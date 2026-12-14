import * as THREE from 'three';
import { Audio } from './Audio';
import { TrafficManager } from './TrafficManager';
import { World } from './World';

type PropKind = 'barrel' | 'sign' | 'stall' | 'hazard';

type StreetProp = {
  root: THREE.Group;
  kind: PropKind;
  health: number;
  maxHealth: number;
  radius: number;
  hitCooldown: number;
  respawnTimer: number;
  reward: number;
  label: string;
};

type ChaosParticle = {
  mesh: THREE.Mesh;
  velocity: THREE.Vector3;
  life: number;
};

export type StreetPropHit = {
  prop: StreetProp;
  distance: number;
  point: THREE.Vector3;
};

const PROP_BODY = new THREE.MeshStandardMaterial({ color: 0x383c46, roughness: 0.78 });
const PROP_METAL = new THREE.MeshStandardMaterial({ color: 0x92989c, metalness: 0.65, roughness: 0.4 });
const PROP_ORANGE = new THREE.MeshStandardMaterial({ color: 0xe87532, emissive: 0x8c2606, emissiveIntensity: 0.45 });
const PROP_PINK = new THREE.MeshStandardMaterial({ color: 0xff4cc9, emissive: 0xb51b8c, emissiveIntensity: 1.4 });
const PROP_CYAN = new THREE.MeshStandardMaterial({ color: 0x5df4e7, emissive: 0x16a8a2, emissiveIntensity: 1.25 });
const PROP_AWNING = new THREE.MeshStandardMaterial({ color: 0x7d4be0, emissive: 0x301b76, emissiveIntensity: 0.35 });
const PROP_DARK = new THREE.MeshStandardMaterial({ color: 0x252b32, roughness: 0.9 });
const PARTICLE_MATERIALS = [
  new THREE.MeshBasicMaterial({ color: 0xffa43c }),
  new THREE.MeshBasicMaterial({ color: 0xffe6a1 }),
  new THREE.MeshBasicMaterial({ color: 0xe94e40 }),
];
const PROP_BOX = new THREE.BoxGeometry(1, 1, 1);
const PROP_CYLINDER = new THREE.CylinderGeometry(0.42, 0.42, 1, 8);
const PARTICLE_GEOMETRY = new THREE.BoxGeometry(0.16, 0.16, 0.16);
const MAX_PARTICLES = 36;
const CULL_DISTANCE_SQ = 125 * 125;
const ACTIVE_DISTANCE_SQ = 82 * 82;

export class StreetChaos {
  private readonly world: World;
  private readonly audio: Audio;
  private readonly reportCrime: (heat: number, position: THREE.Vector3, label: string) => void;
  private readonly awardCash: (amount: number, label: string) => void;
  private readonly props: StreetProp[] = [];
  private readonly particles: ChaosParticle[] = [];
  private readonly rayRelative = new THREE.Vector3();
  private readonly meleeForward = new THREE.Vector3();
  private readonly meleeRelative = new THREE.Vector3();
  private readonly blastDirection = new THREE.Vector3();

  constructor(
    world: World,
    audio: Audio,
    reportCrime: (heat: number, position: THREE.Vector3, label: string) => void,
    awardCash: (amount: number, label: string) => void,
  ) {
    this.world = world;
    this.audio = audio;
    this.reportCrime = reportCrime;
    this.awardCash = awardCash;
    this.createStreetProps();
    this.createParticlePool();
  }

  update(deltaTime: number, playerPosition: THREE.Vector3, traffic: TrafficManager): void {
    const dt = Math.min(deltaTime, 0.04);
    this.updateParticles(dt, playerPosition);
    const drivingVehicle = traffic.getDrivingVehicle();
    const playerNearby = drivingVehicle && drivingVehicle.speedKmh >= 35;
    for (const prop of this.props) {
      const distanceSq = prop.root.position.distanceToSquared(playerPosition);
      prop.root.visible = prop.respawnTimer <= 0 && distanceSq <= CULL_DISTANCE_SQ;
      if (prop.respawnTimer > 0) {
        if (distanceSq <= CULL_DISTANCE_SQ) {
          prop.respawnTimer = Math.max(0, prop.respawnTimer - dt);
          if (prop.respawnTimer === 0) this.restoreProp(prop);
        }
        continue;
      }
      if (distanceSq > ACTIVE_DISTANCE_SQ) continue;
      prop.hitCooldown = Math.max(0, prop.hitCooldown - dt);
      if (!playerNearby || !drivingVehicle || prop.hitCooldown > 0) continue;
      const contactDistance = prop.radius + (drivingVehicle.type === 'bike' ? 1.1 : 2);
      if (drivingVehicle.position.distanceToSquared(prop.root.position) > contactDistance * contactDistance) continue;
      prop.hitCooldown = 0.85;
      this.damageProp(prop, 1, traffic);
    }
  }

  getRayHit(origin: THREE.Vector3, direction: THREE.Vector3, maxDistance = 90): StreetPropHit | null {
    let closestProp: StreetProp | null = null;
    let closestDistance = maxDistance;
    for (const prop of this.props) {
      if (prop.respawnTimer > 0 || !prop.root.visible) continue;
      this.rayRelative.copy(prop.root.position);
      this.rayRelative.y += prop.kind === 'sign' ? 2.25 : prop.kind === 'stall' ? 1.05 : prop.kind === 'barrel' ? 0.7 : 0.5;
      this.rayRelative.sub(origin);
      const along = this.rayRelative.dot(direction);
      if (along <= 0 || along >= closestDistance) continue;
      const perpendicularSq = this.rayRelative.lengthSq() - along * along;
      if (perpendicularSq > prop.radius * prop.radius) continue;
      closestDistance = along;
      closestProp = prop;
    }
    if (!closestProp) return null;
    return {
      prop: closestProp,
      distance: closestDistance,
      point: origin.clone().addScaledVector(direction, closestDistance),
    };
  }

  damageByShot(hit: StreetPropHit, traffic: TrafficManager): void {
    this.damageProp(hit.prop, 1, traffic);
  }

  hitNear(position: THREE.Vector3, yaw: number, traffic: TrafficManager): boolean {
    this.meleeForward.set(-Math.sin(yaw), 0, -Math.cos(yaw));
    let target: StreetProp | null = null;
    let nearestDistanceSq = 2.8 * 2.8;
    for (const prop of this.props) {
      if (prop.respawnTimer > 0 || !prop.root.visible) continue;
      this.meleeRelative.copy(prop.root.position).sub(position);
      const distanceSq = this.meleeRelative.x ** 2 + this.meleeRelative.z ** 2;
      if (distanceSq >= nearestDistanceSq || this.meleeRelative.dot(this.meleeForward) < 0.1) continue;
      target = prop;
      nearestDistanceSq = distanceSq;
    }
    if (!target || target.hitCooldown > 0) return false;
    target.hitCooldown = 0.35;
    this.damageProp(target, 1, traffic);
    return true;
  }

  private createStreetProps(): void {
    const layout: Array<{ kind: PropKind; x: number; z: number; yaw: number }> = [
      { kind: 'barrel', x: -18, z: -13, yaw: 0.2 },
      { kind: 'barrel', x: -25, z: -13, yaw: -0.15 },
      { kind: 'stall', x: -33, z: -5, yaw: -0.3 },
      { kind: 'sign', x: 11, z: -28, yaw: 0 },
      { kind: 'barrel', x: 27, z: -34, yaw: 0.4 },
      { kind: 'barrel', x: 20, z: -32, yaw: -0.25 },
      { kind: 'hazard', x: -80, z: 0, yaw: Math.PI / 2 },
      { kind: 'sign', x: 80, z: 0, yaw: Math.PI / 2 },
      { kind: 'barrel', x: 0, z: 80, yaw: -0.3 },
      { kind: 'stall', x: -80, z: 80, yaw: 0.8 },
      { kind: 'hazard', x: 80, z: -80, yaw: 0.1 },
      { kind: 'barrel', x: -80, z: -80, yaw: 0.5 },
      { kind: 'sign', x: 0, z: -80, yaw: 0 },
      { kind: 'stall', x: 80, z: 80, yaw: -0.6 },
    ];
    for (const entry of layout) {
      const root = new THREE.Group();
      root.position.set(entry.x, 0, entry.z);
      root.rotation.y = entry.yaw;
      this.buildPropModel(root, entry.kind);
      this.world.scene.add(root);
      const explosive = entry.kind === 'barrel';
      const health = entry.kind === 'hazard' ? 1 : entry.kind === 'stall' ? 3 : 2;
      this.props.push({
        root,
        kind: entry.kind,
        health,
        maxHealth: health,
        radius: entry.kind === 'stall' ? 1.8 : entry.kind === 'sign' ? 1.35 : 1,
        hitCooldown: 0,
        respawnTimer: 0,
        reward: explosive ? 45 : entry.kind === 'stall' ? 25 : 15,
        label: entry.kind === 'barrel'
          ? 'EXPLOSIVE BARREL'
          : entry.kind === 'sign' ? 'NEON SIGN' : entry.kind === 'stall' ? 'STREET STALL' : 'ROAD HAZARD',
      });
    }
  }

  private buildPropModel(root: THREE.Group, kind: PropKind): void {
    if (kind === 'barrel') {
      const barrel = new THREE.Mesh(PROP_CYLINDER, PROP_ORANGE);
      barrel.position.y = 0.68;
      barrel.scale.set(0.9, 1.35, 0.9);
      barrel.castShadow = false;
      root.add(barrel);
      for (const y of [0.3, 0.95]) {
        const band = new THREE.Mesh(PROP_CYLINDER, PROP_METAL);
        band.position.y = y;
        band.scale.set(1.02, 0.09, 1.02);
        root.add(band);
      }
      return;
    }
    if (kind === 'sign') {
      const post = new THREE.Mesh(PROP_BOX, PROP_DARK);
      post.position.set(0, 1.1, 0);
      post.scale.set(0.16, 2.2, 0.18);
      root.add(post);
      const panel = new THREE.Mesh(PROP_BOX, PROP_PINK);
      panel.position.set(0, 2.35, 0);
      panel.scale.set(1.8, 1.05, 0.18);
      root.add(panel);
      const center = new THREE.Mesh(PROP_BOX, PROP_CYAN);
      center.position.set(0, 2.35, 0.11);
      center.scale.set(1.2, 0.55, 0.04);
      root.add(center);
      return;
    }
    if (kind === 'stall') {
      const counter = new THREE.Mesh(PROP_BOX, PROP_BODY);
      counter.position.set(0, 0.72, 0);
      counter.scale.set(2.2, 1.25, 1.25);
      root.add(counter);
      const canopy = new THREE.Mesh(PROP_BOX, PROP_AWNING);
      canopy.position.set(0, 1.65, 0);
      canopy.scale.set(2.8, 0.2, 1.8);
      root.add(canopy);
      for (const x of [-1.15, 1.15]) {
        const support = new THREE.Mesh(PROP_BOX, PROP_METAL);
        support.position.set(x, 1.35, 0);
        support.scale.set(0.08, 0.65, 0.08);
        root.add(support);
      }
      return;
    }
    const barrier = new THREE.Mesh(PROP_BOX, PROP_ORANGE);
    barrier.position.y = 0.42;
    barrier.scale.set(2.2, 0.75, 0.38);
    root.add(barrier);
    const stripe = new THREE.Mesh(PROP_BOX, PROP_METAL);
    stripe.position.set(0, 0.44, 0.2);
    stripe.scale.set(1.65, 0.11, 0.025);
    root.add(stripe);
  }

  private createParticlePool(): void {
    for (let index = 0; index < MAX_PARTICLES; index++) {
      const mesh = new THREE.Mesh(PARTICLE_GEOMETRY, PARTICLE_MATERIALS[index % PARTICLE_MATERIALS.length]);
      mesh.visible = false;
      this.world.scene.add(mesh);
      this.particles.push({ mesh, velocity: new THREE.Vector3(), life: 0 });
    }
  }

  private damageProp(prop: StreetProp, damage: number, traffic: TrafficManager): void {
    if (prop.respawnTimer > 0) return;
    prop.health -= damage;
    this.spawnParticles(prop.root.position, prop.kind === 'barrel' ? 5 : 2);
    if (prop.health > 0) {
      this.audio.playImpact(prop.kind === 'barrel' ? 3.2 : 1.8);
      return;
    }

    const position = prop.root.position.clone();
    const explosive = prop.kind === 'barrel';
    prop.root.visible = false;
    prop.respawnTimer = 38;
    this.awardCash(prop.reward, prop.label);
    this.reportCrime(explosive ? 12 : 5, position, explosive ? 'BARREL BLAST' : `${prop.label} SMASHED`);
    if (explosive) {
      this.audio.playImpact(12);
      this.spawnParticles(position, 14);
      this.applyBlast(position, traffic);
      for (const nearby of this.props) {
        if (nearby === prop || nearby.respawnTimer > 0) continue;
        if (nearby.root.position.distanceToSquared(position) > 7.5 * 7.5) continue;
        this.damageProp(nearby, nearby.health, traffic);
      }
    } else {
      this.audio.playImpact(6.5);
      this.spawnParticles(position, 8);
    }
  }

  private applyBlast(position: THREE.Vector3, traffic: TrafficManager): void {
    const radius = 8.5;
    for (const vehicle of traffic.vehicles) {
      const distance = vehicle.position.distanceTo(position);
      if (distance >= radius) continue;
      this.blastDirection.copy(vehicle.position).sub(position).setY(0);
      if (this.blastDirection.lengthSq() < 0.001) this.blastDirection.set(1, 0, 0);
      const falloff = 1 - distance / radius;
      this.blastDirection.normalize().multiplyScalar(falloff * 5.5);
      vehicle.applyImpactImpulse(
        this.blastDirection,
        Math.max(2.5, falloff * 11),
        position,
      );
    }
  }

  private spawnParticles(position: THREE.Vector3, count: number): void {
    for (let index = 0; index < count; index++) {
      const particle = this.particles.find((candidate) => candidate.life <= 0);
      if (!particle) return;
      particle.mesh.position.set(
        position.x + (Math.random() - 0.5) * 0.7,
        position.y + 0.65 + Math.random() * 0.8,
        position.z + (Math.random() - 0.5) * 0.7,
      );
      particle.mesh.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI);
      const scale = 0.55 + Math.random() * 1.2;
      particle.mesh.scale.setScalar(scale);
      particle.mesh.visible = true;
      particle.velocity.set(
        (Math.random() - 0.5) * 8,
        2 + Math.random() * 7,
        (Math.random() - 0.5) * 8,
      );
      particle.life = 0.45 + Math.random() * 0.55;
    }
  }

  private updateParticles(deltaTime: number, playerPosition: THREE.Vector3): void {
    for (const particle of this.particles) {
      if (particle.life <= 0) continue;
      if (particle.mesh.position.distanceToSquared(playerPosition) > CULL_DISTANCE_SQ) {
        particle.life = 0;
        particle.mesh.visible = false;
        continue;
      }
      particle.life = Math.max(0, particle.life - deltaTime);
      if (particle.life <= 0) {
        particle.mesh.visible = false;
        continue;
      }
      particle.velocity.y -= 11 * deltaTime;
      particle.mesh.position.addScaledVector(particle.velocity, deltaTime);
      particle.mesh.rotation.x += deltaTime * 5;
      particle.mesh.rotation.z += deltaTime * 3;
    }
  }

  private restoreProp(prop: StreetProp): void {
    prop.health = prop.maxHealth;
    prop.hitCooldown = 0;
    prop.root.visible = true;
  }
}
