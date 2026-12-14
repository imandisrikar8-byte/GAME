import * as THREE from 'three';

const TRACER_COUNT = 16;
const BLOOD_POOL_COUNT = 12;
const PARTICLES_PER_BURST = 6;
const BLOOD_LIFETIME = 12;
const PARTICLE_LIFETIME = 0.72;

export class CombatEffects {
  private readonly dummy = new THREE.Object3D();
  private readonly tracerDirection = new THREE.Vector3();
  private readonly tracerAxis = new THREE.Vector3(0, 0, 1);
  private readonly tracerLife = new Float32Array(TRACER_COUNT);
  private readonly poolLife = new Float32Array(BLOOD_POOL_COUNT);
  private readonly particleLife = new Float32Array(BLOOD_POOL_COUNT * PARTICLES_PER_BURST);
  private readonly particlePositions = new Float32Array(BLOOD_POOL_COUNT * PARTICLES_PER_BURST * 3);
  private readonly particleVelocities = new Float32Array(BLOOD_POOL_COUNT * PARTICLES_PER_BURST * 3);
  private readonly tracers: THREE.InstancedMesh;
  private readonly pools: THREE.InstancedMesh;
  private readonly particles: THREE.InstancedMesh;
  private nextTracer = 0;
  private nextBloodPool = 0;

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
    this.tracers.frustumCulled = false;
    this.pools.frustumCulled = false;
    this.particles.frustumCulled = false;
    this.hideAllInstances(this.tracers, TRACER_COUNT);
    this.hideAllInstances(this.pools, BLOOD_POOL_COUNT);
    this.hideAllInstances(this.particles, BLOOD_POOL_COUNT * PARTICLES_PER_BURST);
    scene.add(this.tracers, this.pools, this.particles);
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

    this.tracers.instanceMatrix.needsUpdate = true;
    this.pools.instanceMatrix.needsUpdate = true;
    this.particles.instanceMatrix.needsUpdate = true;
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
