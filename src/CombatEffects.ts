import * as THREE from 'three';

const TRACER_COUNT = 16;
const BLOOD_POOL_COUNT = 12;
const PARTICLES_PER_BURST = 6;
const BLOOD_LIFETIME = 12;
const PARTICLE_LIFETIME = 0.72;
const VEHICLE_IMPACT_COUNT = 24;
const VEHICLE_SMOKE_COUNT = 12;

export class CombatEffects {
  private readonly dummy = new THREE.Object3D();
  private readonly smokeColor = new THREE.Color();
  private readonly tracerDirection = new THREE.Vector3();
  private readonly tracerAxis = new THREE.Vector3(0, 0, 1);
  private readonly tracerLife = new Float32Array(TRACER_COUNT);
  private readonly impactLife = new Float32Array(VEHICLE_IMPACT_COUNT);
  private readonly impactPositions = new Float32Array(VEHICLE_IMPACT_COUNT * 3);
  private readonly impactVelocities = new Float32Array(VEHICLE_IMPACT_COUNT * 3);
  private readonly smokeLife = new Float32Array(VEHICLE_SMOKE_COUNT);
  private readonly smokeMaxLife = new Float32Array(VEHICLE_SMOKE_COUNT);
  private readonly smokePositions = new Float32Array(VEHICLE_SMOKE_COUNT * 3);
  private readonly smokeVelocities = new Float32Array(VEHICLE_SMOKE_COUNT * 3);
  private readonly poolLife = new Float32Array(BLOOD_POOL_COUNT);
  private readonly particleLife = new Float32Array(BLOOD_POOL_COUNT * PARTICLES_PER_BURST);
  private readonly particlePositions = new Float32Array(BLOOD_POOL_COUNT * PARTICLES_PER_BURST * 3);
  private readonly particleVelocities = new Float32Array(BLOOD_POOL_COUNT * PARTICLES_PER_BURST * 3);
  private readonly tracers: THREE.InstancedMesh;
  private readonly pools: THREE.InstancedMesh;
  private readonly particles: THREE.InstancedMesh;
  private readonly vehicleImpacts: THREE.InstancedMesh;
  private readonly vehicleSmoke: THREE.InstancedMesh;
  private nextTracer = 0;
  private nextBloodPool = 0;
  private nextImpact = 0;
  private nextSmoke = 0;

  constructor(scene: THREE.Scene) {
    this.tracers = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.018, 0.018, 1),
      new THREE.MeshBasicMaterial({ color: 0xffe69b, toneMapped: false }),
      TRACER_COUNT,
    );
    this.pools = new THREE.InstancedMesh(
      new THREE.CircleGeometry(1, 12),
      new THREE.MeshBasicMaterial({
        color: 0x791b25,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: false,
      }),
      BLOOD_POOL_COUNT,
    );
    this.particles = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.045, 5, 4),
      new THREE.MeshBasicMaterial({
        color: 0xb6162b,
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
        toneMapped: false,
      }),
      BLOOD_POOL_COUNT * PARTICLES_PER_BURST,
    );
    this.vehicleImpacts = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.055, 5, 4),
      new THREE.MeshBasicMaterial({ color: 0xffc15c, toneMapped: false }),
      VEHICLE_IMPACT_COUNT,
    );
    this.vehicleSmoke = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.22, 6, 5),
      new THREE.MeshBasicMaterial({
        color: 0x7b858b,
        transparent: true,
        opacity: 0.54,
        depthWrite: false,
      }),
      VEHICLE_SMOKE_COUNT,
    );
    this.tracers.frustumCulled = false;
    this.pools.frustumCulled = false;
    this.particles.frustumCulled = false;
    this.vehicleImpacts.frustumCulled = false;
    this.vehicleSmoke.frustumCulled = false;
    this.hideAllInstances(this.tracers, TRACER_COUNT);
    this.hideAllInstances(this.pools, BLOOD_POOL_COUNT);
    this.hideAllInstances(this.particles, BLOOD_POOL_COUNT * PARTICLES_PER_BURST);
    this.hideAllInstances(this.vehicleImpacts, VEHICLE_IMPACT_COUNT);
    this.hideAllInstances(this.vehicleSmoke, VEHICLE_SMOKE_COUNT);
    scene.add(this.tracers, this.pools, this.particles, this.vehicleImpacts, this.vehicleSmoke);
  }

  spawnTracer(start: THREE.Vector3, end: THREE.Vector3): void {
    const index = this.nextTracer;
    this.nextTracer = (this.nextTracer + 1) % TRACER_COUNT;
    this.tracerDirection.subVectors(end, start);
    const length = this.tracerDirection.length();
    if (length <= 0.001) return;
    this.tracerDirection.multiplyScalar(1 / length);
    this.dummy.position.copy(start).add(end).multiplyScalar(0.5);
    this.dummy.quaternion.setFromUnitVectors(this.tracerAxis, this.tracerDirection);
    this.dummy.scale.set(1, 1, length);
    this.dummy.updateMatrix();
    this.tracers.setMatrixAt(index, this.dummy.matrix);
    this.tracerLife[index] = 0.09;
    this.tracers.instanceMatrix.needsUpdate = true;
  }

  spawnBlood(x: number, surfaceY: number, z: number): void {
    const poolIndex = this.nextBloodPool;
    this.nextBloodPool = (this.nextBloodPool + 1) % BLOOD_POOL_COUNT;
    this.poolLife[poolIndex] = BLOOD_LIFETIME;
    this.dummy.position.set(x, surfaceY + 0.012, z);
    this.dummy.rotation.set(-Math.PI / 2, 0, 0);
    this.dummy.scale.set(0.72, 0.58, 1);
    this.dummy.updateMatrix();
    this.pools.setMatrixAt(poolIndex, this.dummy.matrix);

    for (let particle = 0; particle < PARTICLES_PER_BURST; particle++) {
      const instance = poolIndex * PARTICLES_PER_BURST + particle;
      const offset = instance * 3;
      const angle = Math.random() * Math.PI * 2;
      const speed = 0.55 + Math.random() * 1.35;
      this.particlePositions[offset] = x;
      this.particlePositions[offset + 1] = surfaceY + 0.12;
      this.particlePositions[offset + 2] = z;
      this.particleVelocities[offset] = Math.cos(angle) * speed;
      this.particleVelocities[offset + 1] = 0.8 + Math.random() * 2.1;
      this.particleVelocities[offset + 2] = Math.sin(angle) * speed;
      this.particleLife[instance] = PARTICLE_LIFETIME * (0.72 + Math.random() * 0.28);
      this.writeParticleMatrix(instance, offset);
    }

    this.pools.instanceMatrix.needsUpdate = true;
    this.particles.instanceMatrix.needsUpdate = true;
  }

  spawnVehicleImpact(position: THREE.Vector3): void {
    for (let particle = 0; particle < 3; particle++) {
      const index = this.nextImpact;
      this.nextImpact = (this.nextImpact + 1) % VEHICLE_IMPACT_COUNT;
      const offset = index * 3;
      const angle = Math.random() * Math.PI * 2;
      const speed = 1.2 + Math.random() * 3.2;
      this.impactPositions[offset] = position.x;
      this.impactPositions[offset + 1] = position.y;
      this.impactPositions[offset + 2] = position.z;
      this.impactVelocities[offset] = Math.cos(angle) * speed;
      this.impactVelocities[offset + 1] = 0.8 + Math.random() * 2;
      this.impactVelocities[offset + 2] = Math.sin(angle) * speed;
      this.impactLife[index] = 0.16 + Math.random() * 0.16;
      this.writeVehicleImpactMatrix(index, offset);
    }
    this.vehicleImpacts.instanceMatrix.needsUpdate = true;
  }

  spawnVehicleSmoke(position: THREE.Vector3): void {
    const index = this.nextSmoke;
    this.nextSmoke = (this.nextSmoke + 1) % VEHICLE_SMOKE_COUNT;
    const offset = index * 3;
    this.smokePositions[offset] = position.x;
    this.smokePositions[offset + 1] = position.y;
    this.smokePositions[offset + 2] = position.z;
    this.smokeVelocities[offset] = (Math.random() - 0.5) * 0.35;
    this.smokeVelocities[offset + 1] = 0.5 + Math.random() * 0.25;
    this.smokeVelocities[offset + 2] = (Math.random() - 0.5) * 0.35;
    this.smokeMaxLife[index] = 1.8;
    this.smokeLife[index] = this.smokeMaxLife[index];
    this.writeVehicleSmokeMatrix(index, offset);
    this.vehicleSmoke.instanceMatrix.needsUpdate = true;
  }

  update(deltaTime: number): void {
    const dt = Math.min(deltaTime, 0.05);
    for (let index = 0; index < TRACER_COUNT; index++) {
      this.tracerLife[index] = Math.max(0, this.tracerLife[index] - dt);
      if (this.tracerLife[index] === 0) this.hideInstance(this.tracers, index);
    }

    for (let pool = 0; pool < BLOOD_POOL_COUNT; pool++) {
      this.poolLife[pool] = Math.max(0, this.poolLife[pool] - dt);
      if (this.poolLife[pool] === 0) this.hideInstance(this.pools, pool);
      const firstParticle = pool * PARTICLES_PER_BURST;
      for (let particle = 0; particle < PARTICLES_PER_BURST; particle++) {
        const instance = firstParticle + particle;
        const offset = instance * 3;
        this.particleLife[instance] = Math.max(0, this.particleLife[instance] - dt);
        if (this.particleLife[instance] === 0) {
          this.hideInstance(this.particles, instance);
          continue;
        }
        this.particlePositions[offset] += this.particleVelocities[offset] * dt;
        this.particlePositions[offset + 1] += this.particleVelocities[offset + 1] * dt;
        this.particlePositions[offset + 2] += this.particleVelocities[offset + 2] * dt;
        this.particleVelocities[offset + 1] -= 6.8 * dt;
        this.writeParticleMatrix(instance, offset);
      }
    }

    for (let index = 0; index < VEHICLE_IMPACT_COUNT; index++) {
      if (this.impactLife[index] <= 0) continue;
      this.impactLife[index] = Math.max(0, this.impactLife[index] - dt);
      if (this.impactLife[index] === 0) {
        this.hideInstance(this.vehicleImpacts, index);
        continue;
      }
      const offset = index * 3;
      this.impactPositions[offset] += this.impactVelocities[offset] * dt;
      this.impactPositions[offset + 1] += this.impactVelocities[offset + 1] * dt;
      this.impactPositions[offset + 2] += this.impactVelocities[offset + 2] * dt;
      this.impactVelocities[offset + 1] -= 8 * dt;
      this.writeVehicleImpactMatrix(index, offset);
    }

    for (let index = 0; index < VEHICLE_SMOKE_COUNT; index++) {
      if (this.smokeLife[index] <= 0) continue;
      this.smokeLife[index] = Math.max(0, this.smokeLife[index] - dt);
      if (this.smokeLife[index] === 0) {
        this.hideInstance(this.vehicleSmoke, index);
        continue;
      }
      const offset = index * 3;
      this.smokePositions[offset] += this.smokeVelocities[offset] * dt;
      this.smokePositions[offset + 1] += this.smokeVelocities[offset + 1] * dt;
      this.smokePositions[offset + 2] += this.smokeVelocities[offset + 2] * dt;
      const progress = 1 - this.smokeLife[index] / this.smokeMaxLife[index];
      this.writeVehicleSmokeMatrix(index, offset, progress);
    }

    this.tracers.instanceMatrix.needsUpdate = true;
    this.pools.instanceMatrix.needsUpdate = true;
    this.particles.instanceMatrix.needsUpdate = true;
    this.vehicleImpacts.instanceMatrix.needsUpdate = true;
    this.vehicleSmoke.instanceMatrix.needsUpdate = true;
  }

  private writeVehicleImpactMatrix(index: number, offset: number): void {
    this.dummy.position.set(
      this.impactPositions[offset],
      this.impactPositions[offset + 1],
      this.impactPositions[offset + 2],
    );
    this.dummy.scale.setScalar(Math.max(0.1, this.impactLife[index] / 0.32));
    this.dummy.rotation.set(0, 0, 0);
    this.dummy.updateMatrix();
    this.vehicleImpacts.setMatrixAt(index, this.dummy.matrix);
  }

  private writeVehicleSmokeMatrix(index: number, offset: number, progress = 0): void {
    this.dummy.position.set(
      this.smokePositions[offset],
      this.smokePositions[offset + 1],
      this.smokePositions[offset + 2],
    );
    this.dummy.scale.setScalar(0.55 + progress * 1.4);
    this.dummy.rotation.set(0, 0, 0);
    this.dummy.updateMatrix();
    this.vehicleSmoke.setMatrixAt(index, this.dummy.matrix);
    this.vehicleSmoke.setColorAt(index, this.smokeColor.setScalar(1 - progress * 0.72));
  }

  private writeParticleMatrix(instance: number, offset: number): void {
    this.dummy.position.set(
      this.particlePositions[offset],
      this.particlePositions[offset + 1],
      this.particlePositions[offset + 2],
    );
    this.dummy.scale.setScalar(Math.max(0.12, this.particleLife[instance] / PARTICLE_LIFETIME));
    this.dummy.rotation.set(0, 0, 0);
    this.dummy.updateMatrix();
    this.particles.setMatrixAt(instance, this.dummy.matrix);
  }

  private hideAllInstances(mesh: THREE.InstancedMesh, count: number): void {
    for (let index = 0; index < count; index++) this.hideInstance(mesh, index);
    mesh.instanceMatrix.needsUpdate = true;
  }

  private hideInstance(mesh: THREE.InstancedMesh, index: number): void {
    this.dummy.position.set(0, -1000, 0);
    this.dummy.rotation.set(0, 0, 0);
    this.dummy.scale.setScalar(0);
    this.dummy.updateMatrix();
    mesh.setMatrixAt(index, this.dummy.matrix);
  }
}
