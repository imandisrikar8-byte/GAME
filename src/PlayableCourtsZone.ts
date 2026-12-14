import * as THREE from 'three';
import { Audio } from './Audio';
import { PLAYABLE_COURTS, PlayableCourtDefinition, PlayableCourtSport } from './PlayableCourtLayout';
import { World } from './World';

type BoxTransform = {
  x: number;
  y: number;
  z: number;
  width: number;
  height: number;
  depth: number;
};

type Hoop = {
  x: number;
  y: number;
  z: number;
};

type Court = PlayableCourtDefinition & {
  floorY: number;
  hoops: Hoop[];
};

type Ball = {
  court: Court;
  sport: PlayableCourtSport;
  position: THREE.Vector3;
  previous: THREE.Vector3;
  velocity: THREE.Vector3;
  spawn: THREE.Vector3;
  instanceIndex: number;
  resetRemaining: number;
  held: boolean;
};

type CourtBatch = {
  root: THREE.Group;
  courts: Court[];
  basketballs: Ball[];
  footballs: Ball[];
  basketballMesh: THREE.InstancedMesh | null;
  footballMesh: THREE.InstancedMesh | null;
  floorsBasketball: BoxTransform[];
  floorsFootball: BoxTransform[];
  markings: BoxTransform[];
  fences: BoxTransform[];
  goalFrames: BoxTransform[];
  goalNets: BoxTransform[];
  backboards: BoxTransform[];
  hoopRims: Hoop[];
};

type Particle = {
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  remaining: number;
};

type CourtPrompt = {
  key: 'E' | 'F' | 'LMB';
  action: string;
  name: string;
};

const BOX_GEOMETRY = new THREE.BoxGeometry(1, 1, 1);
const BALL_GEOMETRY = new THREE.SphereGeometry(1, 12, 8);
const RIM_GEOMETRY = new THREE.TorusGeometry(0.58, 0.075, 6, 14);
const SPARK_GEOMETRY = new THREE.SphereGeometry(0.1, 6, 5);
const BASKETBALL_MATERIAL = new THREE.MeshLambertMaterial({ color: 0xf47d32 });
const FOOTBALL_MATERIAL = new THREE.MeshLambertMaterial({ color: 0xf3eee1 });
const BASKETBALL_FLOOR_MATERIAL = new THREE.MeshLambertMaterial({ color: 0x285765 });
const FOOTBALL_FLOOR_MATERIAL = new THREE.MeshLambertMaterial({ color: 0x39794e });
const MARKING_MATERIAL = new THREE.MeshBasicMaterial({ color: 0xf2f1e4 });
const FENCE_MATERIAL = new THREE.MeshLambertMaterial({ color: 0x354c56 });
const GOAL_MATERIAL = new THREE.MeshLambertMaterial({
  color: 0xf1eee2,
  emissive: 0x152428,
  emissiveIntensity: 0.12,
});
const NET_MATERIAL = new THREE.MeshBasicMaterial({
  color: 0x36e9f2,
  transparent: true,
  opacity: 0.7,
});
const BACKBOARD_MATERIAL = new THREE.MeshLambertMaterial({
  color: 0xe9f3f1,
  emissive: 0x17444a,
  emissiveIntensity: 0.25,
});
const RIM_MATERIAL = new THREE.MeshLambertMaterial({
  color: 0xf07846,
  emissive: 0x9b2b16,
  emissiveIntensity: 0.35,
});
const SPARK_MATERIAL = new THREE.MeshBasicMaterial({
  color: 0x5cfcff,
  transparent: true,
  depthWrite: false,
});
const BALL_RADIUS: Record<PlayableCourtSport, number> = {
  basketball: 0.31,
  football: 0.25,
};
const GOAL_HALF_WIDTH = 3.35;
const GOAL_HEIGHT = 2.8;
const PHYSICS_RADIUS = 55;
const COURT_SIMULATION_RADIUS = 130;
const COURT_VISIBILITY_RADIUS = 160;

export class PlayableCourtsZone {
  readonly root = new THREE.Group();
  private readonly batches = new Map<string, CourtBatch>();
  private readonly balls: Ball[] = [];
  private readonly dummy = new THREE.Object3D();
  private readonly playerDelta = new THREE.Vector3();
  private readonly normalizedDirection = new THREE.Vector3();
  private readonly previousPlayerPosition = new THREE.Vector3();
  private readonly forward = new THREE.Vector3();
  private readonly heldOffset = new THREE.Vector3();
  private readonly sparkMesh = new THREE.InstancedMesh(SPARK_GEOMETRY, SPARK_MATERIAL, 36);
  private readonly particles: Particle[] = Array.from({ length: 36 }, () => ({
    position: new THREE.Vector3(),
    velocity: new THREE.Vector3(),
    remaining: 0,
  }));
  private readonly onScore: (amount: number, label: string) => void;
  private readonly audio: Audio;
  private heldBall: Ball | null = null;
  private chargingBall: Ball | null = null;
  private shotCharge = 0;
  private hasPreviousPlayerPosition = false;
  private simulationFrame = 0;
  private distantSimulationElapsed = 0;
  private scoreToast = '';
  private scoreToastRemaining = 0;

  constructor(
    world: World,
    audio: Audio,
    onScore: (amount: number, label: string) => void,
    offsetX = 0,
  ) {
    this.audio = audio;
    this.onScore = onScore;
    this.root.name = offsetX === 0 ? 'playable-courts' : 'rival-city-playable-courts';
    this.sparkMesh.count = 0;
    this.sparkMesh.frustumCulled = false;
    this.root.add(this.sparkMesh);

    for (const sourceDefinition of PLAYABLE_COURTS) {
      const definition = offsetX === 0
        ? sourceDefinition
        : { ...sourceDefinition, x: sourceDefinition.x + offsetX };
      let batch = this.batches.get(definition.batch);
      if (!batch) {
        batch = {
          root: new THREE.Group(),
          courts: [],
          basketballs: [],
          footballs: [],
          basketballMesh: null,
          footballMesh: null,
          floorsBasketball: [],
          floorsFootball: [],
          markings: [],
          fences: [],
          goalFrames: [],
          goalNets: [],
          backboards: [],
          hoopRims: [],
        };
        batch.root.name = `playable-courts-${definition.batch}`;
        this.batches.set(definition.batch, batch);
        this.root.add(batch.root);
      }

      const court: Court = {
        ...definition,
        floorY: definition.sport === 'basketball' ? 0.22 : 0.2,
        hoops: [],
      };
      batch.courts.push(court);
      this.addCourtGeometry(batch, court);
      this.addCourtBalls(batch, court);
    }

    for (const batch of this.batches.values()) {
      this.finishBatch(batch);
    }
    world.scene.add(this.root);
  }

  handleKey(code: string, playerPosition: THREE.Vector3, facingYaw: number, isDriving: boolean): boolean {
    if (isDriving) return false;

    if (code === 'KeyE') {
      if (this.heldBall) {
        this.dropBasketball(playerPosition, facingYaw);
        return true;
      }
      const ball = this.findNearestBall(playerPosition, 'basketball', 3.2);
      if (!ball) return false;
      ball.held = true;
      ball.velocity.set(0, 0, 0);
      this.heldBall = ball;
      return true;
    }

    if (code !== 'KeyF') return false;
    if (this.heldBall) {
      this.shootBasketball(playerPosition, facingYaw);
      return true;
    }
    return this.beginFootballCharge(playerPosition);
  }

  beginPrimaryAction(playerPosition: THREE.Vector3, facingYaw: number, isDriving: boolean): boolean {
    if (isDriving) return false;
    if (this.heldBall) {
      this.shootBasketball(playerPosition, facingYaw);
      return true;
    }
    return this.beginFootballCharge(playerPosition);
  }

  releaseChargedShot(facingYaw: number): void {
    const ball = this.chargingBall;
    this.chargingBall = null;
    if (!ball || ball.held) return;

    const power = 6.5 + Math.min(this.shotCharge, 0.9) * 3.2;
    this.shotCharge = 0;
    this.forward.set(-Math.sin(facingYaw), 0, -Math.cos(facingYaw)).normalize();
    ball.velocity.set(this.forward.x * power, 1.1 + power * 0.15, this.forward.z * power);
  }

  getInteractionPrompt(playerPosition: THREE.Vector3, isDriving: boolean): CourtPrompt | null {
    if (isDriving) return null;
    if (this.heldBall) return { key: 'F', action: 'SHOOT HOOP · LEFT CLICK', name: this.heldBall.court.name };

    const basketball = this.findNearestBall(playerPosition, 'basketball', 3.2);
    if (basketball) return { key: 'E', action: 'PICK UP BASKETBALL', name: basketball.court.name };

    const football = this.findNearestBall(playerPosition, 'football', 4.2);
    if (football) return { key: 'F', action: 'HOLD TO CHARGE KICK · LEFT CLICK', name: football.court.name };
    return null;
  }

  getHudText(): string {
    return this.scoreToastRemaining > 0 ? this.scoreToast : '';
  }

  update(delta: number, playerPosition: THREE.Vector3, facingYaw: number): void {
    const dt = Math.min(delta, 0.05);
    this.simulationFrame++;
    this.distantSimulationElapsed += dt;
    const distantDelta = this.simulationFrame % 3 === 0
      ? this.distantSimulationElapsed
      : 0;
    if (distantDelta > 0) this.distantSimulationElapsed = 0;
    if (this.hasPreviousPlayerPosition) {
      this.playerDelta.subVectors(playerPosition, this.previousPlayerPosition);
    } else {
      this.playerDelta.set(0, 0, 0);
      this.hasPreviousPlayerPosition = true;
    }
    this.previousPlayerPosition.copy(playerPosition);

    let closestCourtDistanceSq = Infinity;
    for (const batch of this.batches.values()) {
      const batchDistanceSq = this.closestCourtDistanceSquared(batch, playerPosition);
      if (batchDistanceSq < closestCourtDistanceSq) closestCourtDistanceSq = batchDistanceSq;
      batch.root.visible = batchDistanceSq <= COURT_VISIBILITY_RADIUS * COURT_VISIBILITY_RADIUS;
    }

    if (this.chargingBall) this.shotCharge = Math.min(0.9, this.shotCharge + dt);
    if (this.scoreToastRemaining > 0) this.scoreToastRemaining = Math.max(0, this.scoreToastRemaining - dt);

    let ballsChanged = false;
    for (const ball of this.balls) {
      if (ball.held) {
        this.updateHeldBall(ball, playerPosition, facingYaw);
        ballsChanged = true;
        continue;
      }

      const dx = ball.position.x - playerPosition.x;
      const dz = ball.position.z - playerPosition.z;
      const distanceSq = dx * dx + dz * dz;
      const floor = ball.court.floorY + BALL_RADIUS[ball.sport];
      const fullUpdate = distanceSq <= PHYSICS_RADIUS * PHYSICS_RADIUS
        || ball === this.chargingBall;
      const ballDelta = fullUpdate ? dt
        : distanceSq <= COURT_SIMULATION_RADIUS * COURT_SIMULATION_RADIUS ? distantDelta : 0;
      if (ballDelta <= 0) continue;
      if (distanceSq <= PHYSICS_RADIUS * PHYSICS_RADIUS) {
        this.applyPlayerDribble(ball, playerPosition, ballDelta);
      }
      if (distanceSq <= PHYSICS_RADIUS * PHYSICS_RADIUS
        || ball.velocity.lengthSq() > 0.0001
        || ball.position.y > floor + 0.02
        || ball.resetRemaining > 0) {
        this.updateBallPhysics(ball, ballDelta);
        ballsChanged = true;
      }
    }

    if (ballsChanged) this.updateBallInstances();
    const particleDelta = closestCourtDistanceSq <= PHYSICS_RADIUS * PHYSICS_RADIUS
      ? dt
      : closestCourtDistanceSq <= COURT_SIMULATION_RADIUS * COURT_SIMULATION_RADIUS
        ? distantDelta
        : 0;
    this.sparkMesh.visible = closestCourtDistanceSq <= COURT_SIMULATION_RADIUS * COURT_SIMULATION_RADIUS;
    const hasParticles = this.particles.some((particle) => particle.remaining > 0);
    if (particleDelta > 0 && hasParticles) {
      this.updateScoreParticles(particleDelta);
    } else if (!hasParticles) {
      this.sparkMesh.count = 0;
    }
  }

  private addCourtGeometry(batch: CourtBatch, court: Court): void {
    const halfWidth = court.halfWidth;
    const halfDepth = court.halfDepth;
    const floorInstances = court.sport === 'basketball' ? batch.floorsBasketball : batch.floorsFootball;
    floorInstances.push({
      x: court.x,
      y: court.floorY / 2,
      z: court.z,
      width: halfWidth * 2,
      height: court.floorY,
      depth: halfDepth * 2,
    });

    const lineY = court.floorY + 0.025;
    const lineWidth = court.sport === 'basketball' ? 0.12 : 0.14;
    this.addCourtLine(batch, court, 0, 0, halfWidth * 2, lineWidth, lineY);
    this.addCourtLine(batch, court, 0, 0, lineWidth, halfDepth * 2, lineY);
    this.addCourtLine(batch, court, -halfWidth, 0, lineWidth, halfDepth * 2, lineY);
    this.addCourtLine(batch, court, halfWidth, 0, lineWidth, halfDepth * 2, lineY);
    this.addCourtLine(batch, court, 0, -halfDepth, halfWidth * 2, lineWidth, lineY);
    this.addCourtLine(batch, court, 0, halfDepth, halfWidth * 2, lineWidth, lineY);

    const fenceY = court.sport === 'basketball' ? 1.2 : 1.3;
    const fenceHeight = court.sport === 'basketball' ? 2.4 : 2.6;
    const fenceThickness = 0.18;
    batch.fences.push(
      { x: court.x - halfWidth, y: fenceY, z: court.z, width: fenceThickness, height: fenceHeight, depth: halfDepth * 2 },
      { x: court.x + halfWidth, y: fenceY, z: court.z, width: fenceThickness, height: fenceHeight, depth: halfDepth * 2 },
    );

    if (court.sport === 'basketball') {
      for (const side of [-1, 1]) {
        const hoopZ = court.z + side * (halfDepth - 1.55);
        court.hoops.push({ x: court.x, y: 3.05, z: hoopZ });
        batch.hoopRims.push({ x: court.x, y: 3.05, z: hoopZ });
        batch.backboards.push(
          { x: court.x, y: 3.9, z: hoopZ + side * 0.9, width: 2.5, height: 1.35, depth: 0.16 },
          { x: court.x, y: 2.35, z: hoopZ + side * 0.7, width: 0.22, height: 1.4, depth: 0.22 },
        );
        batch.fences.push(
          { x: court.x - halfWidth / 2, y: fenceY, z: court.z + side * halfDepth, width: halfWidth, height: fenceHeight, depth: fenceThickness },
          { x: court.x + halfWidth / 2, y: fenceY, z: court.z + side * halfDepth, width: halfWidth, height: fenceHeight, depth: fenceThickness },
        );
      }
      return;
    }

    for (const side of [-1, 1]) {
      const goalZ = court.z + side * halfDepth;
      const postX = court.x + GOAL_HALF_WIDTH;
      const goalHalfWidth = GOAL_HALF_WIDTH;
      batch.fences.push(
        { x: court.x - halfWidth / 2 - goalHalfWidth / 2, y: fenceY, z: goalZ, width: halfWidth - goalHalfWidth, height: fenceHeight, depth: fenceThickness },
        { x: court.x + halfWidth / 2 + goalHalfWidth / 2, y: fenceY, z: goalZ, width: halfWidth - goalHalfWidth, height: fenceHeight, depth: fenceThickness },
      );
      batch.goalFrames.push(
        { x: postX, y: GOAL_HEIGHT / 2, z: goalZ, width: 0.16, height: GOAL_HEIGHT, depth: 0.16 },
        { x: court.x - goalHalfWidth, y: GOAL_HEIGHT / 2, z: goalZ, width: 0.16, height: GOAL_HEIGHT, depth: 0.16 },
        { x: court.x, y: GOAL_HEIGHT, z: goalZ, width: goalHalfWidth * 2, height: 0.16, depth: 0.16 },
      );
      batch.goalNets.push(
        { x: court.x, y: GOAL_HEIGHT / 2, z: goalZ + side * 1.8, width: goalHalfWidth * 2, height: GOAL_HEIGHT, depth: 0.08 },
        { x: court.x - goalHalfWidth, y: GOAL_HEIGHT / 2, z: goalZ + side * 0.9, width: 0.08, height: GOAL_HEIGHT, depth: 1.8 },
        { x: court.x + goalHalfWidth, y: GOAL_HEIGHT / 2, z: goalZ + side * 0.9, width: 0.08, height: GOAL_HEIGHT, depth: 1.8 },
      );
    }
    this.addCourtLine(batch, court, 0, 0, halfWidth * 2, lineWidth, lineY);
  }

  private addCourtLine(
    batch: CourtBatch,
    court: Court,
    localX: number,
    localZ: number,
    width: number,
    depth: number,
    y: number,
  ): void {
    batch.markings.push({
      x: court.x + localX,
      y,
      z: court.z + localZ,
      width,
      height: 0.035,
      depth,
    });
  }

  private addCourtBalls(batch: CourtBatch, court: Court): void {
    const target = court.sport === 'basketball' ? batch.basketballs : batch.footballs;
    for (const offset of [-1.4, 1.4]) {
      const position = new THREE.Vector3(
        court.x + offset,
        court.floorY + BALL_RADIUS[court.sport],
        court.z,
      );
      const ball: Ball = {
        court,
        sport: court.sport,
        position,
        previous: position.clone(),
        velocity: new THREE.Vector3(),
        spawn: position.clone(),
        instanceIndex: target.length,
        resetRemaining: 0,
        held: false,
      };
      target.push(ball);
      this.balls.push(ball);
    }
  }

  private finishBatch(batch: CourtBatch): void {
    this.addBoxInstances(batch.root, batch.floorsBasketball, BASKETBALL_FLOOR_MATERIAL);
    this.addBoxInstances(batch.root, batch.floorsFootball, FOOTBALL_FLOOR_MATERIAL);
    this.addBoxInstances(batch.root, batch.markings, MARKING_MATERIAL);
    this.addBoxInstances(batch.root, batch.fences, FENCE_MATERIAL);
    this.addBoxInstances(batch.root, batch.goalFrames, GOAL_MATERIAL);
    this.addBoxInstances(batch.root, batch.goalNets, NET_MATERIAL);
    this.addBoxInstances(batch.root, batch.backboards, BACKBOARD_MATERIAL);

    if (batch.hoopRims.length > 0) {
      const rims = new THREE.InstancedMesh(RIM_GEOMETRY, RIM_MATERIAL, batch.hoopRims.length);
      batch.hoopRims.forEach((hoop, index) => {
        this.dummy.position.set(hoop.x, hoop.y, hoop.z);
        this.dummy.rotation.set(Math.PI / 2, 0, 0);
        this.dummy.scale.setScalar(1);
        this.dummy.updateMatrix();
        rims.setMatrixAt(index, this.dummy.matrix);
      });
      rims.computeBoundingSphere();
      batch.root.add(rims);
    }

    batch.basketballMesh = this.createBallInstances(batch, batch.basketballs, BASKETBALL_MATERIAL);
    batch.footballMesh = this.createBallInstances(batch, batch.footballs, FOOTBALL_MATERIAL);
  }

  private addBoxInstances(
    root: THREE.Group,
    transforms: BoxTransform[],
    material: THREE.Material,
  ): void {
    if (transforms.length === 0) return;
    const mesh = new THREE.InstancedMesh(BOX_GEOMETRY, material, transforms.length);
    mesh.instanceMatrix.setUsage(THREE.StaticDrawUsage);
    transforms.forEach((transform, index) => {
      this.dummy.position.set(transform.x, transform.y, transform.z);
      this.dummy.rotation.set(0, 0, 0);
      this.dummy.scale.set(transform.width, transform.height, transform.depth);
      this.dummy.updateMatrix();
      mesh.setMatrixAt(index, this.dummy.matrix);
    });
    mesh.computeBoundingSphere();
    root.add(mesh);
  }

  private createBallInstances(
    batch: CourtBatch,
    balls: Ball[],
    material: THREE.Material,
  ): THREE.InstancedMesh | null {
    if (balls.length === 0) return null;
    const mesh = new THREE.InstancedMesh(BALL_GEOMETRY, material, balls.length);
    mesh.frustumCulled = false;
    balls.forEach((ball) => {
      this.dummy.position.copy(ball.position);
      this.dummy.rotation.set(0, 0, 0);
      this.dummy.scale.setScalar(BALL_RADIUS[ball.sport]);
      this.dummy.updateMatrix();
      mesh.setMatrixAt(ball.instanceIndex, this.dummy.matrix);
    });
    mesh.computeBoundingSphere();
    batch.root.add(mesh);
    return mesh;
  }

  private beginFootballCharge(playerPosition: THREE.Vector3): boolean {
    const ball = this.findNearestBall(playerPosition, 'football', 4.2);
    if (!ball) return false;
    this.chargingBall = ball;
    this.shotCharge = 0;
    return true;
  }

  private shootBasketball(playerPosition: THREE.Vector3, facingYaw: number): void {
    const ball = this.heldBall;
    if (!ball) return;
    ball.held = false;
    this.heldBall = null;
    ball.position.set(
      playerPosition.x - Math.sin(facingYaw) * 0.72,
      playerPosition.y + 1.35,
      playerPosition.z - Math.cos(facingYaw) * 0.72,
    );

    let target: Hoop | null = null;
    let closestDistance = Infinity;
    for (const hoop of ball.court.hoops) {
      const dx = hoop.x - ball.position.x;
      const dz = hoop.z - ball.position.z;
      const distance = dx * dx + dz * dz;
      if (distance < closestDistance) {
        target = hoop;
        closestDistance = distance;
      }
    }

    if (!target) {
      this.forward.set(-Math.sin(facingYaw), 0.5, -Math.cos(facingYaw)).normalize();
      ball.velocity.copy(this.forward).multiplyScalar(8);
      return;
    }

    const dx = target.x - ball.position.x;
    const dz = target.z - ball.position.z;
    const horizontalDistance = Math.sqrt(dx * dx + dz * dz);
    const flightTime = THREE.MathUtils.clamp(horizontalDistance / 8.5, 0.85, 2.2);
    ball.velocity.set(
      dx / flightTime,
      (target.y - ball.position.y + 4.905 * flightTime * flightTime) / flightTime,
      dz / flightTime,
    );
    ball.velocity.clampLength(0, 18);
  }

  private dropBasketball(playerPosition: THREE.Vector3, facingYaw: number): void {
    const ball = this.heldBall;
    if (!ball) return;
    ball.held = false;
    this.heldBall = null;
    ball.position.set(
      playerPosition.x - Math.sin(facingYaw) * 0.85,
      ball.court.floorY + BALL_RADIUS.basketball,
      playerPosition.z - Math.cos(facingYaw) * 0.85,
    );
    ball.velocity.set(-Math.sin(facingYaw) * 0.9, 0.15, -Math.cos(facingYaw) * 0.9);
  }

  private updateHeldBall(ball: Ball, playerPosition: THREE.Vector3, facingYaw: number): void {
    this.heldOffset.set(-Math.sin(facingYaw) * 0.72, 1.35, -Math.cos(facingYaw) * 0.72);
    ball.position.copy(playerPosition).add(this.heldOffset);
    ball.previous.copy(ball.position);
  }

  private applyPlayerDribble(ball: Ball, playerPosition: THREE.Vector3, dt: number): void {
    const movementLengthSq = this.playerDelta.x * this.playerDelta.x + this.playerDelta.z * this.playerDelta.z;
    if (movementLengthSq < 0.0004 || dt <= 0) return;
    const radius = BALL_RADIUS[ball.sport];
    const contactDistance = radius + 0.58;
    if (this.distanceSquared(ball.position, playerPosition) > contactDistance * contactDistance) return;

    const movementLength = Math.sqrt(movementLengthSq);
    this.normalizedDirection.set(this.playerDelta.x / movementLength, 0, this.playerDelta.z / movementLength);
    const playerSpeed = movementLength / dt;
    const pushSpeed = THREE.MathUtils.clamp(playerSpeed * 0.82, 1.4, 8.5);
    ball.position.set(
      playerPosition.x + this.normalizedDirection.x * contactDistance,
      ball.court.floorY + radius,
      playerPosition.z + this.normalizedDirection.z * contactDistance,
    );
    ball.velocity.x = THREE.MathUtils.lerp(ball.velocity.x, this.normalizedDirection.x * pushSpeed, 0.52);
    ball.velocity.z = THREE.MathUtils.lerp(ball.velocity.z, this.normalizedDirection.z * pushSpeed, 0.52);
    ball.velocity.y = Math.max(0, ball.velocity.y * 0.35);
  }

  private updateBallPhysics(ball: Ball, delta: number): void {
    if (ball.resetRemaining > 0) {
      ball.resetRemaining = Math.max(0, ball.resetRemaining - delta);
      if (ball.resetRemaining === 0) this.resetBall(ball);
      return;
    }

    const stepCount = Math.max(1, Math.ceil(delta / (1 / 120)));
    const step = delta / stepCount;
    for (let index = 0; index < stepCount; index++) {
      ball.previous.copy(ball.position);
      ball.velocity.y -= 9.81 * step;
      ball.position.addScaledVector(ball.velocity, step);

      const floor = ball.court.floorY + BALL_RADIUS[ball.sport];
      if (ball.position.y <= floor) {
        ball.position.y = floor;
        if (ball.velocity.y < -0.5) ball.velocity.y = -ball.velocity.y * (ball.sport === 'basketball' ? 0.72 : 0.62);
        else ball.velocity.y = 0;
        const friction = Math.exp(-2.2 * step);
        ball.velocity.x *= friction;
        ball.velocity.z *= friction;
      } else {
        const airDrag = Math.exp(-0.035 * step);
        ball.velocity.x *= airDrag;
        ball.velocity.z *= airDrag;
      }

      if (ball.sport === 'basketball') this.resolveBasketball(ball);
      else this.resolveFootball(ball);

      if (ball.resetRemaining > 0) return;
    }
  }

  private resolveBasketball(ball: Ball): void {
    const court = ball.court;
    const radius = BALL_RADIUS.basketball;
    const minX = court.x - court.halfWidth + radius;
    const maxX = court.x + court.halfWidth - radius;
    const minZ = court.z - court.halfDepth + radius;
    const maxZ = court.z + court.halfDepth - radius;
    if (ball.position.x < minX || ball.position.x > maxX) {
      ball.position.x = THREE.MathUtils.clamp(ball.position.x, minX, maxX);
      ball.velocity.x *= -0.64;
    }
    if (ball.position.z < minZ || ball.position.z > maxZ) {
      ball.position.z = THREE.MathUtils.clamp(ball.position.z, minZ, maxZ);
      ball.velocity.z *= -0.64;
    }

    for (const hoop of court.hoops) {
      const dx = ball.position.x - hoop.x;
      const dz = ball.position.z - hoop.z;
      const horizontalDistance = Math.sqrt(dx * dx + dz * dz);
      if (ball.previous.y > hoop.y && ball.position.y <= hoop.y && ball.velocity.y < 0 && horizontalDistance < 0.42) {
        this.scoreBall(ball, 'BASKETBALL SWISH');
        return;
      }

      const rimClearance = Math.abs(horizontalDistance - 0.58);
      if (horizontalDistance > 0.001
        && rimClearance < radius + 0.075
        && Math.abs(ball.position.y - hoop.y) < radius + 0.075) {
        const radialSign = horizontalDistance < 0.58 ? -1 : 1;
        const normalX = (dx / horizontalDistance) * radialSign;
        const normalZ = (dz / horizontalDistance) * radialSign;
        const penetration = radius + 0.075 - rimClearance;
        ball.position.x += normalX * penetration;
        ball.position.z += normalZ * penetration;
        const impactSpeed = ball.velocity.x * normalX + ball.velocity.z * normalZ;
        if (impactSpeed < 0) {
          ball.velocity.x -= normalX * 1.55 * impactSpeed;
          ball.velocity.z -= normalZ * 1.55 * impactSpeed;
          ball.velocity.y = Math.max(ball.velocity.y, 0.45);
        }
      }

      const backboardZ = hoop.z + Math.sign(hoop.z - court.z) * 0.9;
      if (Math.abs(ball.position.z - backboardZ) < radius + 0.08
        && Math.abs(dx) < 1.35
        && ball.position.y > 2.5
        && ball.position.y < 4.65) {
        ball.position.z = backboardZ - Math.sign(hoop.z - court.z) * (radius + 0.08);
        ball.velocity.z = -ball.velocity.z * 0.72;
      }
    }
  }

  private resolveFootball(ball: Ball): void {
    const court = ball.court;
    const radius = BALL_RADIUS.football;
    const minX = court.x - court.halfWidth + radius;
    const maxX = court.x + court.halfWidth - radius;
    const minZ = court.z - court.halfDepth + radius;
    const maxZ = court.z + court.halfDepth - radius;

    if (ball.position.x < minX || ball.position.x > maxX) {
      ball.position.x = THREE.MathUtils.clamp(ball.position.x, minX, maxX);
      ball.velocity.x *= -0.66;
    }

    const crossesGoalLine = Math.abs(ball.previous.z - court.z) <= court.halfDepth
      && Math.abs(ball.position.z - court.z) > court.halfDepth;
    const inGoalMouth = Math.abs(ball.position.x - court.x) < GOAL_HALF_WIDTH - radius
      && ball.position.y < GOAL_HEIGHT;
    if (crossesGoalLine && inGoalMouth) {
      this.scoreBall(ball, 'FOOTBALL GOAL');
      return;
    }

    const beyondEnd = ball.position.z < minZ || ball.position.z > maxZ;
    if (!beyondEnd) return;

    const side = Math.sign(ball.position.z - court.z);
    const goalDepth = court.halfDepth + 2.6;
    if (inGoalMouth && Math.abs(ball.position.z - court.z) <= goalDepth) {
      const leftPost = court.x - GOAL_HALF_WIDTH;
      const rightPost = court.x + GOAL_HALF_WIDTH;
      if (ball.position.x - radius < leftPost || ball.position.x + radius > rightPost) {
        ball.position.x = THREE.MathUtils.clamp(ball.position.x, leftPost + radius, rightPost - radius);
        ball.velocity.x *= -0.58;
      }
      return;
    }

    ball.position.z = side > 0 ? maxZ : minZ;
    ball.velocity.z *= -0.66;
  }

  private updateDistantBall(ball: Ball, delta: number): void {
    if (ball.resetRemaining > 0) {
      ball.resetRemaining = Math.max(0, ball.resetRemaining - delta);
      if (ball.resetRemaining === 0) this.resetBall(ball);
      return;
    }

    const radius = BALL_RADIUS[ball.sport];
    ball.previous.copy(ball.position);
    ball.position.addScaledVector(ball.velocity, delta);
    ball.velocity.y -= 9.81 * delta;
    ball.velocity.x *= Math.exp(-0.3 * delta);
    ball.velocity.z *= Math.exp(-0.3 * delta);
    const floor = ball.court.floorY + radius;
    if (ball.position.y < floor) {
      ball.position.y = floor;
      ball.velocity.y = Math.max(0, -ball.velocity.y * (ball.sport === 'basketball' ? 0.55 : 0.5));
      ball.velocity.x *= Math.exp(-2.2 * delta);
      ball.velocity.z *= Math.exp(-2.2 * delta);
    }

    const maxX = ball.court.x + ball.court.halfWidth + 1;
    const minX = ball.court.x - ball.court.halfWidth - 1;
    const maxZ = ball.court.z + ball.court.halfDepth + 4;
    const minZ = ball.court.z - ball.court.halfDepth - 4;
    if (ball.position.x < minX || ball.position.x > maxX || ball.position.z < minZ || ball.position.z > maxZ) {
      this.resetBall(ball);
    }
  }

  private scoreBall(ball: Ball, label: string): void {
    ball.velocity.set(0, 0, 0);
    ball.resetRemaining = 0.85;
    this.scoreToast = `${label}  +$10`;
    this.scoreToastRemaining = 2.4;
    this.onScore(10, label);
    this.audio.playCourtScore();
    this.spawnScoreBurst(ball.position);
  }

  private resetBall(ball: Ball): void {
    ball.position.copy(ball.spawn);
    ball.previous.copy(ball.spawn);
    ball.velocity.set(0, 0, 0);
    ball.resetRemaining = 0;
  }

  private findNearestBall(position: THREE.Vector3, sport: PlayableCourtSport, maxDistance: number): Ball | null {
    let nearest: Ball | null = null;
    let nearestDistance = maxDistance * maxDistance;
    for (const ball of this.balls) {
      if (ball.sport !== sport || ball.held || ball.resetRemaining > 0) continue;
      const distance = this.distanceSquared(ball.position, position);
      if (distance < nearestDistance) {
        nearest = ball;
        nearestDistance = distance;
      }
    }
    return nearest;
  }

  private updateBallInstances(): void {
    for (const batch of this.batches.values()) {
      this.updateInstances(batch.basketballMesh, batch.basketballs);
      this.updateInstances(batch.footballMesh, batch.footballs);
    }
  }

  private updateInstances(mesh: THREE.InstancedMesh | null, balls: Ball[]): void {
    if (!mesh) return;
    for (const ball of balls) {
      this.dummy.position.copy(ball.position);
      this.dummy.rotation.set(ball.velocity.z * 0.08, 0, -ball.velocity.x * 0.08);
      this.dummy.scale.setScalar(BALL_RADIUS[ball.sport]);
      this.dummy.updateMatrix();
      mesh.setMatrixAt(ball.instanceIndex, this.dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }

  private spawnScoreBurst(position: THREE.Vector3): void {
    for (const particle of this.particles) {
      if (particle.remaining > 0) continue;
      particle.position.copy(position);
      particle.position.y += 0.35;
      particle.velocity.set(
        (Math.random() - 0.5) * 5,
        1.5 + Math.random() * 3,
        (Math.random() - 0.5) * 5,
      );
      particle.remaining = 0.65 + Math.random() * 0.3;
      break;
    }
  }

  private updateScoreParticles(delta: number): void {
    this.sparkMesh.count = this.particles.length;
    this.particles.forEach((particle, index) => {
      if (particle.remaining > 0) {
        particle.remaining = Math.max(0, particle.remaining - delta);
        particle.velocity.y -= 4.5 * delta;
        particle.position.addScaledVector(particle.velocity, delta);
      }
      this.dummy.position.copy(particle.position);
      this.dummy.scale.setScalar(particle.remaining > 0 ? 0.12 : 0);
      this.dummy.updateMatrix();
      this.sparkMesh.setMatrixAt(index, this.dummy.matrix);
    });
    this.sparkMesh.instanceMatrix.needsUpdate = true;
  }

  private closestCourtDistanceSquared(batch: CourtBatch, position: THREE.Vector3): number {
    let closest = Infinity;
    for (const court of batch.courts) {
      const dx = position.x - court.x;
      const dz = position.z - court.z;
      const distance = dx * dx + dz * dz;
      if (distance < closest) closest = distance;
    }
    return closest;
  }

  private distanceSquared(first: THREE.Vector3, second: THREE.Vector3): number {
    const dx = first.x - second.x;
    const dy = first.y - second.y;
    const dz = first.z - second.z;
    return dx * dx + dy * dy + dz * dz;
  }
}
