import * as THREE from 'three';
import { Audio } from './Audio';
import { World, type VehicleCollisionResult } from './World';

export type BikeModel = 'APEX R1' | 'NEON VIPER';
export type VehicleType = 'supercar' | 'muscle' | 'suv' | 'taxi' | 'police' | 'bike';
export type VehicleState = 'ai' | 'hijacking' | 'player' | 'parked';
export type RoadAxis = 'x' | 'z';
export type MissionVehicleRole = 'valkyrie' | 'syndicate' | 'police';

export type VehicleSpawn = {
  type: VehicleType;
  color: number;
  axis: RoadAxis;
  roadCenter: number;
  direction: number;
  laneSide: number;
  along: number;
  initialStopSeconds?: number;
  missionRole?: MissionVehicleRole;
  routeLocked?: boolean;
  bikeModel?: BikeModel;
  state?: VehicleState;
  position?: [number, number];
  yaw?: number;
};

export type LaneTransition = {
  axis: RoadAxis;
  roadCenter: number;
  direction: number;
  waypoint: THREE.Vector3;
  weight: number;
};

export type LaneGraph = ReadonlyMap<string, readonly LaneTransition[]>;

export function createRoadLaneGraph(roadCenters: readonly number[]): LaneGraph {
  const graph = new Map<string, LaneTransition[]>();
  const availableCenters = new Set(roadCenters);
  for (const x of roadCenters) {
    for (const z of roadCenters) {
      for (const axis of ['x', 'z'] as const) {
        for (const direction of [-1, 1]) {
          const forward = axis === 'x'
            ? new THREE.Vector3(direction, 0, 0)
            : new THREE.Vector3(0, 0, direction);
          const left = new THREE.Vector3(forward.z, 0, -forward.x);
          const right = new THREE.Vector3(-forward.z, 0, forward.x);
          const node = new THREE.Vector3(x, 0, z);
          const transitions: LaneTransition[] = [];
          for (const [heading, weight] of [[forward, 0.52], [left, 0.24], [right, 0.24]] as const) {
            const nextX = x + heading.x * ROAD_SPACING;
            const nextZ = z + heading.z * ROAD_SPACING;
            if (!availableCenters.has(nextX) || !availableCenters.has(nextZ)) continue;
            const nextAxis: RoadAxis = heading.x !== 0 ? 'x' : 'z';
            const laneRight = new THREE.Vector3(-heading.z, 0, heading.x);
            const waypoint = node.clone()
              .addScaledVector(heading, 9)
              .addScaledVector(laneRight, LANE_OFFSET);
            transitions.push({
              axis: nextAxis,
              roadCenter: nextAxis === 'x' ? nextZ : nextX,
              direction: Math.sign(heading.x || heading.z),
              waypoint,
              weight,
            });
          }
          graph.set(`${x},${z}|${axis}|${direction}`, transitions);
        }
      }
    }
  }
  return graph;
}

type SkidTrail = {
  line: THREE.Line;
  points: THREE.Vector3[];
  attribute: THREE.BufferAttribute;
};

function createRadialGlowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Unable to create the vehicle headlight glow texture.');
  const gradient = context.createRadialGradient(32, 32, 0, 32, 32, 32);
  gradient.addColorStop(0, 'rgba(255,255,235,0.9)');
  gradient.addColorStop(0.28, 'rgba(255,224,160,0.52)');
  gradient.addColorStop(1, 'rgba(255,211,130,0)');
  context.fillStyle = gradient;
  context.fillRect(0, 0, 64, 64);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

const ROAD_SPACING = 40;
const LANE_OFFSET = 2.2;

const shared = {
  unitGeometry: new THREE.BoxGeometry(1, 1, 1),
  bodyGeometry: new THREE.BoxGeometry(2, 0.62, 4.35),
  roofGeometry: new THREE.BoxGeometry(1.5, 0.14, 2.05),
  windowGeometry: new THREE.BoxGeometry(1, 1, 1),
  wheelGeometry: new THREE.CylinderGeometry(0.35, 0.35, 0.23, 10),
  rimGeometry: new THREE.CylinderGeometry(0.18, 0.18, 0.085, 8),
  wingGeometry: new THREE.BoxGeometry(1.72, 0.09, 0.3),
  stripeGeometry: new THREE.BoxGeometry(0.13, 0.025, 3.0),
  taxiSignGeometry: new THREE.BoxGeometry(0.7, 0.2, 0.34),
  policeBarGeometry: new THREE.BoxGeometry(0.28, 0.15, 0.24),
  shadowGeometry: new THREE.CircleGeometry(1, 12),
  shadowMaterial: new THREE.MeshBasicMaterial({
    color: 0x080c14,
    transparent: true,
    opacity: 0.3,
    depthWrite: false,
  }),
  headlightGlowMaterial: new THREE.SpriteMaterial({
    map: createRadialGlowTexture(),
    color: 0xffe6aa,
    transparent: true,
    opacity: 0.34,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  }),
  vipAuraGeometry: new THREE.TorusGeometry(1.35, 0.035, 5, 28),
  underglowGeometry: new THREE.PlaneGeometry(1, 1),
  wheelMaterial: new THREE.MeshStandardMaterial({ color: 0x20262d, roughness: 0.92 }),
  rimMaterial: new THREE.MeshStandardMaterial({ color: 0xa6bac0, metalness: 0.58, roughness: 0.45 }),
  glassMaterial: new THREE.MeshStandardMaterial({
    color: 0x173541,
    roughness: 0.14,
    metalness: 0.34,
    envMapIntensity: 0.85,
    transparent: true,
    opacity: 0.72,
  }),
  bumperMaterial: new THREE.MeshStandardMaterial({ color: 0x343d43, roughness: 0.65, metalness: 0.24 }),
  headlightMaterial: new THREE.MeshStandardMaterial({
    color: 0xfff1c7,
    emissive: 0xffd379,
    emissiveIntensity: 1.15,
    roughness: 0.3,
  }),
  npcSkin: new THREE.MeshLambertMaterial({ color: 0xc98e6a }),
  npcClothes: new THREE.MeshLambertMaterial({ color: 0x477c86 }),
  npcHair: new THREE.MeshLambertMaterial({ color: 0x262b30 }),
  npcGeometry: new THREE.BoxGeometry(1, 1, 1),
  npcHeadGeometry: new THREE.SphereGeometry(0.18, 8, 7),
  dummy: new THREE.Object3D(),
  supercarTrim: new THREE.MeshStandardMaterial({
    color: 0x67e9ed,
    emissive: 0x148b99,
    emissiveIntensity: 0.55,
    roughness: 0.45,
  }),
  muscleStripe: new THREE.MeshStandardMaterial({
    color: 0x67d9e3,
    emissive: 0x1e7182,
    emissiveIntensity: 0.42,
    roughness: 0.55,
  }),
  taxiSign: new THREE.MeshStandardMaterial({
    color: 0xffd847,
    emissive: 0x88601a,
    emissiveIntensity: 0.32,
    roughness: 0.55,
  }),
  policeRed: new THREE.MeshStandardMaterial({ color: 0xff5750, emissive: 0xee211b, emissiveIntensity: 1.2 }),
  policeBlue: new THREE.MeshStandardMaterial({ color: 0x68d8ff, emissive: 0x148cff, emissiveIntensity: 1.1 }),
  gold: new THREE.MeshStandardMaterial({ color: 0xffd26b, emissive: 0x8c5412, emissiveIntensity: 0.62, metalness: 0.62, roughness: 0.35 }),
  bikeFairingGeometry: new THREE.BoxGeometry(0.72, 0.56, 1.18),
  bikeTankGeometry: new THREE.BoxGeometry(0.64, 0.42, 0.72),
  bikeSeatGeometry: new THREE.BoxGeometry(0.48, 0.16, 0.66),
  bikeEngineGeometry: new THREE.BoxGeometry(0.56, 0.44, 0.54),
  bikeWheelGeometry: new THREE.TorusGeometry(0.39, 0.075, 6, 14),
  bikeRimGeometry: new THREE.TorusGeometry(0.29, 0.025, 5, 14),
  bikeForkGeometry: new THREE.BoxGeometry(0.055, 0.78, 0.06),
  bikeHandlebarGeometry: new THREE.BoxGeometry(0.78, 0.07, 0.08),
  bikeFrameMaterial: new THREE.MeshLambertMaterial({ color: 0x303b43 }),
  bikeSeatMaterial: new THREE.MeshLambertMaterial({ color: 0x191c22 }),
  bikeTireMaterial: new THREE.MeshLambertMaterial({ color: 0x202328 }),
  bikeRimMaterials: new Map<number, THREE.MeshBasicMaterial>(),
  bikeHeadlightMaterial: new THREE.MeshBasicMaterial({ color: 0xfff0c4, toneMapped: false }),
  bikeTaillightMaterial: new THREE.MeshBasicMaterial({ color: 0xff321f, toneMapped: false }),
  vipAura: new THREE.MeshBasicMaterial({ color: 0xffd56a, transparent: true, opacity: 0.35, depthWrite: false }),
  valkyrieGlow: new THREE.MeshBasicMaterial({
    color: 0x69f5e7,
    transparent: true,
    opacity: 0.38,
    side: THREE.DoubleSide,
    depthWrite: false,
    toneMapped: false,
  }),
  armorMaterial: new THREE.MeshStandardMaterial({
    color: 0x101419,
    roughness: 0.38,
    metalness: 0.58,
    envMapIntensity: 0.75,
  }),
  bodyMaterials: new Map<number, THREE.MeshStandardMaterial>(),
  bikeBodyMaterials: new Map<number, THREE.MeshLambertMaterial>(),
};

export class Vehicle {
  readonly root = new THREE.Group();
  readonly type: VehicleType;
  readonly bikeModel: BikeModel;
  readonly maxSpeed: number;
  readonly missionRole: MissionVehicleRole | null;
  state: VehicleState = 'ai';
  speed = 0;
  braking = false;
  impactCooldown = 0;
  impactThisFrame = false;
  impactIntensity = 0;
  readonly impactPoint = new THREE.Vector3();
  private readonly world: World;
  private readonly scene: THREE.Scene;
  private readonly audio: Audio;
  private readonly forward = new THREE.Vector3();
  private readonly right = new THREE.Vector3();
  private readonly brakeMaterial: THREE.MeshStandardMaterial;
  private readonly wheels: THREE.Group[] = [];
  private wheelRims!: THREE.InstancedMesh;
  private bikeFrontAssembly: THREE.Group | null = null;
  private bikeLean = 0;
  private bikeWheelie = 0;
  private bikeCrashEjection = false;
  private readonly bikeCrashNormal = new THREE.Vector3();
  private readonly driverRoot: THREE.Group;
  private readonly driverArms: THREE.Group[] = [];
  private readonly driverLegs: THREE.Group[] = [];
  private readonly streakLines: SkidTrail[] = [];
  private readonly laneGraph: LaneGraph;
  private axis: RoadAxis;
  private roadCenter: number;
  private direction: number;
  private laneSide: number;
  private nextIntersection: number;
  private routeChanging = false;
  private plannedRoute: LaneTransition | null = null;
  private hijackTimer = 0;
  private readyForHijacker = false;
  private ejectedDriver: THREE.Group | null = null;
  private ejectedAge = 0;
  private driverWalkTime = 0;
  private blockedTime = 0;
  private stuckTimer = 0;
  private stunTimer = 0;
  private spinVelocity = 0;
  private lateralSpeed = 0;
  private heavyCrashCount = 0;
  private smokeCooldown = 0;
  private pursuitTarget = false;
  private routeLocked = false;
  private policeFlashTimer = 0;
  private policeRedMaterial: THREE.MeshStandardMaterial | null = null;
  private policeBlueMaterial: THREE.MeshStandardMaterial | null = null;
  private hornTimer = 0;
  private wheelRotation = 0;
  private vipBoostTimer = 0;
  private boostAura!: THREE.Mesh;
  private handbrake = false;
  private drift = 0;
  private skidSampleTimer = 0;
  private skidAge = 100;
  private readonly skidPointLimit = 44;
  private initialStopTimer: number;
  private readonly speedScratch = new THREE.Vector3();
  private readonly targetScratch = new THREE.Vector3();
  private readonly velocityScratch = new THREE.Vector3();
  private readonly normalScratch = new THREE.Vector3();
  private readonly headlightGlows: THREE.Sprite[] = [];
  private readonly collisionResult: VehicleCollisionResult = {
    collided: false,
    normalX: 0,
    normalZ: 0,
    penetration: 0,
  };

  constructor(world: World, audio: Audio, spawn: VehicleSpawn, laneGraph: LaneGraph) {
    this.world = world;
    this.scene = world.scene;
    this.audio = audio;
    this.laneGraph = laneGraph;
    this.type = spawn.type;
    this.bikeModel = spawn.bikeModel ?? 'APEX R1';
    this.state = spawn.state ?? 'ai';
    this.missionRole = spawn.missionRole ?? null;
    this.axis = spawn.axis;
    this.roadCenter = spawn.roadCenter;
    this.direction = spawn.direction;
    this.laneSide = spawn.laneSide;
    this.routeLocked = spawn.routeLocked ?? false;
    this.initialStopTimer = spawn.initialStopSeconds ?? 0;
    this.maxSpeed = this.type === 'bike'
      ? 11.4
      : this.missionRole === 'valkyrie'
      ? 24
      : this.missionRole === 'police' || this.missionRole === 'syndicate'
        ? 15.5
        : 9.5 + Math.random() * 2.2;

    const material = this.type === 'bike' ? null : this.getBodyMaterial(spawn.color);
    this.brakeMaterial = new THREE.MeshStandardMaterial({
      color: 0xb51e1a,
      emissive: 0xff2015,
      emissiveIntensity: 0.24,
      roughness: 0.45,
    });

    const forward = this.directionVector(this.axis, this.direction);
    const right = this.rightVector(forward);
    const along = spawn.along;
    if (spawn.position) {
      this.root.position.set(spawn.position[0], 0, spawn.position[1]);
    } else {
      const x = this.axis === 'x' ? along : this.roadCenter;
      const z = this.axis === 'z' ? along : this.roadCenter;
      this.root.position.set(x + right.x * LANE_OFFSET * this.laneSide, 0, z + right.z * LANE_OFFSET * this.laneSide);
    }
    this.root.rotation.y = spawn.yaw ?? Math.atan2(-forward.x, -forward.z);
    this.scene.add(this.root);
    this.addBlobShadow();

    if (this.type === 'bike') this.buildBike(spawn.color);
    else if (material) this.buildCar(material);
    this.driverRoot = this.createDriverRig();
    if (this.type === 'bike') {
      this.driverRoot.position.set(0, 0.5, 0.1);
      this.driverRoot.scale.setScalar(0.74);
    } else {
      this.driverRoot.position.set(-0.43, 0.62, -0.28);
    }
    this.driverRoot.visible = this.state !== 'parked';
    this.root.add(this.driverRoot);
    if (this.type === 'bike' && this.driverRoot.visible) {
      for (const arm of this.driverArms) {
        arm.visible = true;
        arm.rotation.x = 1.15;
      }
      for (const leg of this.driverLegs) {
        leg.visible = true;
        leg.rotation.x = 0.8;
      }
    }
    this.nextIntersection = this.findNextIntersection(this.axis === 'x' ? this.root.position.x : this.root.position.z);
  }

  get position(): THREE.Vector3 {
    return this.root.position;
  }

  get yaw(): number {
    return this.root.rotation.y;
  }

  get halfWidth(): number {
    return this.type === 'bike' ? 0.48 : 1.05;
  }

  get halfLength(): number {
    return this.type === 'bike' ? 1.15 : 2.2;
  }

  get displayName(): string {
    return this.type === 'bike' ? this.bikeModel : this.type.replace('-', ' ').toUpperCase();
  }

  get isHijackReady(): boolean {
    return this.readyForHijacker;
  }

  getForward(target = new THREE.Vector3()): THREE.Vector3 {
    return target.set(-Math.sin(this.root.rotation.y), 0, -Math.cos(this.root.rotation.y));
  }

  get speedKmh(): number {
    return Math.round(Math.abs(this.speed) * 7.2);
  }

  get mass(): number {
    return this.type === 'bike'
      ? 0.55
      : this.type === 'suv' ? 1.45 : this.type === 'muscle' ? 1.15 : this.type === 'supercar' ? 0.9 : 1;
  }

  setLightGlowEnabled(enabled: boolean): void {
    for (const glow of this.headlightGlows) glow.visible = enabled;
  }

  private addBlobShadow(): void {
    const shadow = new THREE.Mesh(shared.shadowGeometry, shared.shadowMaterial);
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.025;
    shadow.scale.set(this.type === 'bike' ? 0.55 : 1.3, this.type === 'bike' ? 1.3 : 2.45, 1);
    shadow.renderOrder = -1;
    this.root.add(shadow);
  }

  get hasFourDoors(): boolean {
    return this.type === 'suv' || this.type === 'taxi' || this.type === 'police';
  }

  get needsRecovery(): boolean {
    return this.state === 'ai' && this.stuckTimer >= 3;
  }

  getVelocity(target = new THREE.Vector3()): THREE.Vector3 {
    this.getForward(this.forward);
    this.right.set(-this.forward.z, 0, this.forward.x);
    const sideSpeed = this.lateralSpeed + this.drift * Math.abs(this.speed);
    return target.set(
      this.forward.x * this.speed + this.right.x * sideSpeed,
      0,
      this.forward.z * this.speed + this.right.z * sideSpeed,
    );
  }

  getHoodPosition(target = new THREE.Vector3()): THREE.Vector3 {
    return target.copy(this.position).addScaledVector(this.getForward(this.forward), 1.55).setY(0.82);
  }

  consumeSmokeBurst(): boolean {
    if (this.heavyCrashCount < 3 || this.smokeCooldown > 0) return false;
    this.smokeCooldown = 1.05;
    return true;
  }

  setPursuitTarget(active: boolean): void {
    this.pursuitTarget = active;
    if (active) this.routeLocked = false;
  }

  grantVipBoost(duration: number): void {
    this.vipBoostTimer = Math.max(this.vipBoostTimer, duration);
  }

  attachPassenger(passenger: THREE.Object3D, seatIndex: number): boolean {
    if (this.type === 'bike') return false;
    const seats = [
      new THREE.Vector3(0.47, 0.36, -0.25),
      new THREE.Vector3(-0.45, 0.36, 0.78),
      new THREE.Vector3(0.45, 0.36, 0.78),
      new THREE.Vector3(0, 0.36, 1.02),
    ];
    const seat = seats[seatIndex];
    if (!seat || passenger.parent === this.root) return false;
    this.root.attach(passenger);
    passenger.position.copy(seat);
    passenger.rotation.set(0, 0, 0);
    return true;
  }

  update(
    deltaTime: number,
    traffic: readonly Vehicle[],
    playerPosition: THREE.Vector3,
    input: ReadonlySet<string>,
    playerControlsActive: boolean,
  ): void {
    const dt = Math.min(deltaTime, 0.12);
    this.impactThisFrame = false;
    this.impactIntensity = 0;
    this.vipBoostTimer = Math.max(0, this.vipBoostTimer - dt);
    this.impactCooldown = Math.max(0, this.impactCooldown - dt);
    this.hornTimer = Math.max(0, this.hornTimer - dt);
    this.smokeCooldown = Math.max(0, this.smokeCooldown - dt);

    if (this.state === 'ai') this.updateAi(dt, traffic, playerPosition);
    else if (this.state === 'hijacking') this.updateHijack(dt);
    else if (this.state === 'player') this.updatePlayerDriving(dt, input, playerControlsActive);
    else this.updateParked(dt);

    this.position.y = 0;
    this.root.rotation.y += this.spinVelocity * dt;
    this.spinVelocity = THREE.MathUtils.damp(this.spinVelocity, 0, 2.4, dt);
    this.root.rotation.y = this.normalizeAngle(this.root.rotation.y);
    this.updateWheels(dt);
    this.updateBrakeLights();
    this.updateBoostAura();
    this.updatePoliceLights(dt);
    this.updateEjectedDriver(dt);
    this.updateSkidTrails(dt);
  }

  beginHijack(): boolean {
    if (this.state !== 'ai' && !(this.type === 'bike' && this.state === 'parked')) return false;
    this.state = 'hijacking';
    this.braking = true;
    this.hijackTimer = 0;
    this.readyForHijacker = false;
    return true;
  }

  claimByPlayer(): void {
    if (!this.readyForHijacker) return;
    this.state = 'player';
    this.speed = 0;
    this.lateralSpeed = 0;
    this.drift = 0;
    this.braking = false;
    this.readyForHijacker = false;
  }

  leaveByPlayer(crashEjection = false): THREE.Vector3 {
    this.state = 'parked';
    this.speed = 0;
    this.lateralSpeed = 0;
    this.drift = 0;
    this.spinVelocity = 0;
    this.braking = true;
    if (this.type === 'bike') {
      this.bikeLean = 0;
      this.bikeWheelie = 0;
      this.root.rotation.z = 0;
      if (this.bikeFrontAssembly) this.bikeFrontAssembly.rotation.x = 0;
    }
    if (crashEjection && this.type === 'bike') {
      return this.position.clone().addScaledVector(this.bikeCrashNormal, 1.35);
    }
    const sideOffset = this.type === 'bike' ? 0.95 : 1.55;
    const exit = new THREE.Vector3(-sideOffset, 0, 0).applyAxisAngle(
      new THREE.Vector3(0, 1, 0),
      this.root.rotation.y,
    );
    return this.position.clone().add(exit);
  }

  consumeBikeCrashEjection(): boolean {
    if (!this.bikeCrashEjection) return false;
    this.bikeCrashEjection = false;
    return true;
  }

  applyImpactImpulse(impulse: THREE.Vector3, intensity: number, contactPoint: THREE.Vector3): void {
    this.getVelocity(this.velocityScratch).addScaledVector(impulse, 1 / this.mass);
    this.getForward(this.forward);
    this.right.set(-this.forward.z, 0, this.forward.x);
    this.speed = this.velocityScratch.dot(this.forward);
    this.lateralSpeed = this.velocityScratch.dot(this.right) - this.drift * Math.abs(this.speed);
    this.braking = true;

    if (this.state === 'ai') {
      this.stunTimer = Math.max(this.stunTimer, Math.min(1.7, 0.65 + intensity * 0.055));
    }
    const leverX = contactPoint.x - this.position.x;
    const leverZ = contactPoint.z - this.position.z;
    const torque = leverZ * impulse.x - leverX * impulse.z;
    const lateralImpulse = impulse.x * this.right.x + impulse.z * this.right.z;
    const spinKick = this.state === 'ai' && intensity > 7
      ? (Math.random() < 0.5 ? -1 : 1) * Math.min(0.55, intensity * 0.02)
      : 0;
    this.spinVelocity = THREE.MathUtils.clamp(
      this.spinVelocity + torque / (this.mass * 3.2) + lateralImpulse * 0.12 + spinKick,
      -3.4,
      3.4,
    );
    this.recordImpact(contactPoint, intensity);
  }

  resolveStaticPenetration(): void {
    this.world.resolveVehicleMovement(
      this.position,
      0,
      0,
      this.root.rotation.y,
      this.halfWidth,
      this.halfLength,
      this.collisionResult,
    );
    if (this.collisionResult.collided) this.handleStaticCollision(0);
  }

  respawn(spawn: VehicleSpawn): void {
    this.axis = spawn.axis;
    this.roadCenter = spawn.roadCenter;
    this.direction = spawn.direction;
    this.laneSide = spawn.laneSide;
    this.routeChanging = false;
    this.plannedRoute = null;
    this.stuckTimer = 0;
    this.blockedTime = 0;
    this.stunTimer = 0;
    this.spinVelocity = 0;
    this.lateralSpeed = 0;
    this.drift = 0;
    this.speed = 0;
    this.initialStopTimer = 0;
    this.impactCooldown = 0;
    this.braking = false;
    this.state = 'ai';
    const forward = this.directionVector(this.axis, this.direction);
    const right = this.rightVector(forward);
    const x = this.axis === 'x' ? spawn.along : this.roadCenter;
    const z = this.axis === 'z' ? spawn.along : this.roadCenter;
    this.position.set(
      x + right.x * LANE_OFFSET * this.laneSide,
      0,
      z + right.z * LANE_OFFSET * this.laneSide,
    );
    this.root.rotation.y = Math.atan2(-forward.x, -forward.z);
    this.nextIntersection = this.findNextIntersection(spawn.along);
  }

  honk(): void {
    this.audio.playHorn(this.type === 'police' ? 205 : 172);
  }

  dispose(): void {
    this.root.removeFromParent();
    this.ejectedDriver?.removeFromParent();
    for (const trail of this.streakLines) {
      trail.line.removeFromParent();
      trail.line.geometry.dispose();
      (trail.line.material as THREE.Material).dispose();
    }
    this.brakeMaterial.dispose();
    if (Array.isArray(this.boostAura.material)) {
      for (const material of this.boostAura.material) material.dispose();
    } else {
      this.boostAura.material.dispose();
    }
    this.policeRedMaterial?.dispose();
    this.policeBlueMaterial?.dispose();
  }

  private updateAi(dt: number, traffic: readonly Vehicle[], playerPosition: THREE.Vector3): void {
    if (this.initialStopTimer > 0) {
      this.initialStopTimer = Math.max(0, this.initialStopTimer - dt);
      this.speed = 0;
      this.braking = true;
      return;
    }

    if (this.stunTimer > 0) {
      this.stunTimer = Math.max(0, this.stunTimer - dt);
      this.speed = THREE.MathUtils.damp(this.speed, 0.35, 0.8, dt);
      this.lateralSpeed = THREE.MathUtils.damp(this.lateralSpeed, 0, 0.6, dt);
      this.braking = true;
      this.moveAlongForward(dt);
      this.stuckTimer = Math.abs(this.speed) < 0.45 ? this.stuckTimer + dt : 0;
      return;
    }

    if (this.pursuitTarget) {
      this.updatePursuit(dt, playerPosition);
      return;
    }

    this.updateRoute();
    this.targetScratch.copy(this.routeChanging && this.plannedRoute
      ? this.plannedRoute.waypoint
      : this.getLanePosition(this.nextIntersection));
    const toTarget = this.targetScratch.sub(this.position);
    if (toTarget.lengthSq() > 0.001) {
      const desiredYaw = Math.atan2(-toTarget.x, -toTarget.z);
      this.steerToward(desiredYaw, dt, this.routeChanging ? 2.8 : 1.8);
    }

    this.getForward(this.forward);
    this.right.set(-this.forward.z, 0, this.forward.x);
    let targetSpeed = this.routeChanging
      ? Math.min(this.maxSpeed, 6.5)
      : this.missionRole === 'valkyrie'
        ? Math.min(this.maxSpeed, 13.5)
        : this.maxSpeed;
    let blocked = false;

    for (const other of traffic) {
      if (other === this) continue;
      if (other.state === 'hijacking' && other.speed < 0.1) continue;
      const offsetX = other.position.x - this.position.x;
      const offsetZ = other.position.z - this.position.z;
      if (offsetX * offsetX + offsetZ * offsetZ > 225) continue;
      const relative = this.speedScratch.copy(other.position).sub(this.position);
      const ahead = relative.dot(this.forward);
      const side = Math.abs(relative.dot(this.right));
      if (ahead <= 0.2 || ahead > 15 || side > 2.45) continue;
      const safeSpeed = Math.max(0, other.speed + (ahead - 5.2) * 1.15);
      if (safeSpeed < targetSpeed) {
        targetSpeed = safeSpeed;
        blocked = true;
      }
    }

    const relativeToPlayer = this.speedScratch.copy(playerPosition).sub(this.position);
    const playerAhead = relativeToPlayer.dot(this.forward);
    const playerSide = Math.abs(relativeToPlayer.dot(this.right));
    if (playerAhead > 0 && playerAhead < 10 && playerSide < 2.5) {
      targetSpeed = Math.min(targetSpeed, Math.max(0, (playerAhead - 2.8) * 1.35));
      blocked = true;
    }

    if (blocked) {
      this.blockedTime += dt;
      if (this.blockedTime > 2.4 && this.hornTimer <= 0) {
        this.audio.playHorn(this.type === 'police' ? 205 : 165, true);
        this.hornTimer = 1.35;
      }
    } else {
      this.blockedTime = Math.max(0, this.blockedTime - dt * 2);
    }

    this.braking = targetSpeed < this.speed - 0.35;
    this.speed = THREE.MathUtils.damp(this.speed, targetSpeed, this.braking ? 6.2 : 2.1, dt);
    this.moveAlongForward(dt);
    if (Math.abs(this.speed) < 0.45) this.stuckTimer += dt;
    else this.stuckTimer = Math.max(0, this.stuckTimer - dt * 2);
  }

  private updatePursuit(deltaTime: number, playerPosition: THREE.Vector3): void {
    const dx = playerPosition.x - this.position.x;
    const dz = playerPosition.z - this.position.z;
    if (dx * dx + dz * dz > 0.25) {
      this.steerToward(Math.atan2(-dx, -dz), deltaTime, 2.6);
    }
    this.braking = false;
    this.speed = THREE.MathUtils.damp(this.speed, this.maxSpeed, 1.1, deltaTime);
    this.moveAlongForward(deltaTime);
    if (Math.abs(this.speed) < 0.45) this.stuckTimer += deltaTime;
    else this.stuckTimer = Math.max(0, this.stuckTimer - deltaTime * 2);
  }

  private updateRoute(): void {
    const along = this.axis === 'x' ? this.position.x : this.position.z;
    const distanceToIntersection = (this.nextIntersection - along) * this.direction;

    if (this.routeLocked) {
      if (distanceToIntersection < -2) this.nextIntersection += this.direction * ROAD_SPACING;
      return;
    }

    if (this.routeChanging && this.plannedRoute) {
      if (this.position.distanceTo(this.plannedRoute.waypoint) < 2.3) {
        this.axis = this.plannedRoute.axis;
        this.roadCenter = this.plannedRoute.roadCenter;
        this.direction = this.plannedRoute.direction;
        this.routeChanging = false;
        this.plannedRoute = null;
        const newAlong = this.axis === 'x' ? this.position.x : this.position.z;
        this.nextIntersection = this.findNextIntersection(newAlong);
      }
      return;
    }

    if (distanceToIntersection < 10) this.planIntersectionTurn();
  }

  private planIntersectionTurn(): void {
    const intersectionX = this.axis === 'x' ? this.nextIntersection : this.roadCenter;
    const intersectionZ = this.axis === 'z' ? this.nextIntersection : this.roadCenter;
    const choices = this.laneGraph.get(`${intersectionX},${intersectionZ}|${this.axis}|${this.direction}`);
    if (!choices?.length) return;

    const totalWeight = choices.reduce((sum, choice) => sum + choice.weight, 0);
    let selection = Math.random() * totalWeight;
    let chosen = choices[0];
    for (const choice of choices) {
      selection -= choice.weight;
      if (selection <= 0) {
        chosen = choice;
        break;
      }
    }

    this.plannedRoute = chosen;
    this.routeChanging = true;
  }

  private updateHijack(deltaTime: number): void {
    this.hijackTimer += deltaTime;
    this.speed = Math.max(0, this.speed - 18 * deltaTime);
    this.braking = true;
    this.moveAlongForward(deltaTime);
    if (!this.readyForHijacker && this.speed < 0.35 && this.hijackTimer > 0.22) {
      if (this.driverRoot.visible) this.ejectDriver();
      this.readyForHijacker = true;
    }
  }

  private updatePlayerDriving(deltaTime: number, input: ReadonlySet<string>, active: boolean): void {
    const forwardInput = active ? Number(input.has('KeyW')) - Number(input.has('KeyS')) : 0;
    const steerInput = active ? Number(input.has('KeyD')) - Number(input.has('KeyA')) : 0;
    const nitro = active && (input.has('ShiftLeft') || input.has('ShiftRight'));
    if (this.type === 'bike') {
      this.updateBikeDriving(deltaTime, forwardInput, steerInput, nitro, active && input.has('Space'));
      return;
    }
    const vipBoost = this.vipBoostTimer > 0;
    const valkyrie = this.missionRole === 'valkyrie';
    this.handbrake = active && input.has('Space');

    if (forwardInput > 0) {
      if (valkyrie) {
        this.speed = Math.min(
          this.speed + (nitro ? vipBoost ? 78 : 64 : vipBoost ? 60 : 48) * deltaTime,
          nitro ? vipBoost ? 43 : 38 : vipBoost ? 32 : 29,
        );
      } else {
        this.speed = Math.min(
          this.speed + (nitro ? vipBoost ? 44 : 32 : vipBoost ? 30 : 22) * deltaTime,
          nitro ? vipBoost ? 34 : 25 : vipBoost ? 21 : 17,
        );
      }
    } else if (forwardInput < 0) {
      if (this.speed > 0.7) this.speed = Math.max(0, this.speed - 34 * deltaTime);
      else this.speed = Math.max(-7, this.speed - 15 * deltaTime);
    } else {
      this.speed = THREE.MathUtils.damp(this.speed, 0, this.handbrake ? 3.8 : 0.72, deltaTime);
    }

    const movingFactor = THREE.MathUtils.clamp(Math.abs(this.speed) / 5.5, 0.15, 1.35);
    const steering = (this.handbrake ? vipBoost ? 2.8 : 2.35 : 1.45) * movingFactor * (this.speed < 0 ? -1 : 1);
    this.root.rotation.y += steerInput * steering * deltaTime;
    const targetDrift = this.handbrake ? steerInput * 0.62 : 0;
    this.drift = THREE.MathUtils.damp(this.drift, targetDrift, this.handbrake ? 4.5 : 2.6, deltaTime);
    this.braking = this.handbrake || forwardInput < 0 && this.speed > 0;
    this.moveAlongForward(deltaTime, this.drift);

    if (this.handbrake && Math.abs(this.speed) > 5 && Math.abs(steerInput) > 0.1) {
      this.skidSampleTimer -= deltaTime;
      if (this.skidSampleTimer <= 0) {
        this.skidSampleTimer = 0.075;
        this.addSkidSample();
      }
    }
  }

  private updateBikeDriving(
    deltaTime: number,
    forwardInput: number,
    steerInput: number,
    nitro: boolean,
    wheelieInput: boolean,
  ): void {
    if (forwardInput > 0) {
      this.speed = Math.min(this.speed + (nitro ? 40 : 27) * deltaTime, nitro ? 32 : 25.5);
    } else if (forwardInput < 0) {
      if (this.speed > 0.7) this.speed = Math.max(0, this.speed - 38 * deltaTime);
      else this.speed = Math.max(-6, this.speed - 13 * deltaTime);
    } else {
      this.speed = THREE.MathUtils.damp(this.speed, 0, 0.82, deltaTime);
    }

    const speedFactor = THREE.MathUtils.clamp(Math.abs(this.speed) / 25.5, 0.15, 1);
    this.root.rotation.y += steerInput * (0.8 + speedFactor * 1.15) * (this.speed < 0 ? -1 : 1) * deltaTime;
    this.bikeLean = THREE.MathUtils.damp(this.bikeLean, -steerInput * speedFactor * 0.42, 7, deltaTime);
    this.bikeWheelie = THREE.MathUtils.damp(this.bikeWheelie, wheelieInput && this.speed > 5 ? 0.31 : 0, 6, deltaTime);
    this.braking = forwardInput < 0 && this.speed > 0;
    this.drift = 0;
    this.moveAlongForward(deltaTime);
  }

  private updateParked(deltaTime: number): void {
    if (Math.abs(this.speed) > 0.08 || Math.abs(this.lateralSpeed) > 0.08) {
      this.moveAlongForward(deltaTime);
    }
    this.speed = THREE.MathUtils.damp(this.speed, 0, 3.5, deltaTime);
    this.lateralSpeed = THREE.MathUtils.damp(this.lateralSpeed, 0, 3.5, deltaTime);
    this.braking = true;
  }

  private moveAlongForward(deltaTime: number, drift = 0): void {
    this.getForward(this.forward);
    this.right.set(-this.forward.z, 0, this.forward.x);
    const sideSpeed = this.lateralSpeed + drift * Math.abs(this.speed);
    const deltaX = (this.forward.x * this.speed + this.right.x * sideSpeed) * deltaTime;
    const deltaZ = (this.forward.z * this.speed + this.right.z * sideSpeed) * deltaTime;
    this.world.resolveVehicleMovement(
      this.position,
      deltaX,
      deltaZ,
      this.root.rotation.y,
      this.halfWidth,
      this.halfLength,
      this.collisionResult,
    );

    if (this.collisionResult.collided) this.handleStaticCollision(drift);
    else {
      this.lateralSpeed = THREE.MathUtils.damp(
        this.lateralSpeed,
        0,
        this.state === 'ai' && this.stunTimer > 0 ? 0.8 : 3.2,
        deltaTime,
      );
    }
  }

  private handleStaticCollision(drift: number): void {
    this.getForward(this.forward);
    this.right.set(-this.forward.z, 0, this.forward.x);
    this.normalScratch.set(this.collisionResult.normalX, 0, this.collisionResult.normalZ);
    const sideSpeed = this.lateralSpeed + drift * Math.abs(this.speed);
    this.velocityScratch.set(
      this.forward.x * this.speed + this.right.x * sideSpeed,
      0,
      this.forward.z * this.speed + this.right.z * sideSpeed,
    );
    const impactSpeed = -this.velocityScratch.dot(this.normalScratch);
    if (impactSpeed <= 0) return;
    if (this.type === 'bike' && this.state === 'player' && impactSpeed > 12) {
      this.bikeCrashEjection = true;
      this.bikeCrashNormal.copy(this.normalScratch);
    }

    const headOn = Math.abs(this.forward.dot(this.normalScratch)) > 0.72;
    this.velocityScratch.addScaledVector(this.normalScratch, impactSpeed * (headOn ? 1 : 1.22));
    this.speed = this.velocityScratch.dot(this.forward);
    this.lateralSpeed = this.velocityScratch.dot(this.right) - this.drift * Math.abs(this.speed);
    this.braking = true;
    if (this.state === 'ai' && impactSpeed > 2.5) {
      this.stunTimer = Math.max(this.stunTimer, Math.min(1.4, 0.45 + impactSpeed * 0.04));
    }
    if (impactSpeed > 2.5) {
      const support = Math.abs(this.normalScratch.dot(this.forward)) * this.halfLength
        + Math.abs(this.normalScratch.dot(this.right)) * this.halfWidth;
      this.impactPoint.set(
        this.position.x - this.normalScratch.x * support,
        0.82,
        this.position.z - this.normalScratch.z * support,
      );
      this.recordImpact(this.impactPoint, impactSpeed);
    }
  }

  private recordImpact(point: THREE.Vector3, intensity: number): void {
    if (this.impactCooldown > 0 || intensity < 2.5) return;
    this.impactCooldown = 0.52;
    this.impactThisFrame = true;
    this.impactIntensity = Math.max(this.impactIntensity, intensity);
    this.impactPoint.copy(point);
    if (intensity >= 8.5) this.heavyCrashCount++;
  }

  private steerToward(targetYaw: number, deltaTime: number, turnRate: number): void {
    const difference = this.normalizeAngle(targetYaw - this.root.rotation.y);
    this.root.rotation.y += THREE.MathUtils.clamp(difference, -turnRate * deltaTime, turnRate * deltaTime);
  }

  private findNextIntersection(along: number): number {
    return this.direction > 0
      ? (Math.floor(along / ROAD_SPACING) + 1) * ROAD_SPACING
      : (Math.ceil(along / ROAD_SPACING) - 1) * ROAD_SPACING;
  }

  private getLanePosition(along: number): THREE.Vector3 {
    const forward = this.directionVector(this.axis, this.direction);
    const right = this.rightVector(forward);
    const x = this.axis === 'x' ? along : this.roadCenter;
    const z = this.axis === 'z' ? along : this.roadCenter;
    return new THREE.Vector3(
      x + right.x * LANE_OFFSET * this.laneSide,
      0,
      z + right.z * LANE_OFFSET * this.laneSide,
    );
  }

  private directionVector(axis: RoadAxis, direction: number): THREE.Vector3 {
    return axis === 'x'
      ? new THREE.Vector3(direction, 0, 0)
      : new THREE.Vector3(0, 0, direction);
  }

  private rightVector(forward: THREE.Vector3): THREE.Vector3 {
    return new THREE.Vector3(-forward.z, 0, forward.x);
  }

  private buildCar(bodyMaterial: THREE.MeshStandardMaterial): void {
    const chassis = new THREE.Mesh(shared.bodyGeometry, bodyMaterial);
    chassis.position.y = 0.58;
    chassis.castShadow = false;
    this.root.add(chassis);

    const roofHeight = this.type === 'suv' ? 1.52 : this.type === 'supercar' ? 1.26 : 1.36;
    const windowHeight = roofHeight - 1.02;
    const windowY = (roofHeight + 0.94) / 2;
    const roof = new THREE.Mesh(shared.roofGeometry, bodyMaterial);
    roof.position.set(0, roofHeight, 0.22);
    roof.castShadow = false;
    this.root.add(roof);

    const pillars = new THREE.InstancedMesh(shared.unitGeometry, bodyMaterial, 4);
    const dummy = shared.dummy;
    let pillarIndex = 0;
    for (const x of [-0.69, 0.69]) {
      for (const z of [-0.65, 1.08]) {
        dummy.position.set(x, (roofHeight + 0.89) / 2, z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(0.11, roofHeight - 0.89, 0.12);
        dummy.updateMatrix();
        pillars.setMatrixAt(pillarIndex++, dummy.matrix);
      }
    }
    pillars.instanceMatrix.needsUpdate = true;
    this.root.add(pillars);

    const glass = new THREE.InstancedMesh(shared.windowGeometry, shared.glassMaterial, 4);
    const windowTransforms = [
      { p: [-0.76, windowY, 0.2], s: [0.045, windowHeight, 1.18], r: 0 },
      { p: [0.76, windowY, 0.2], s: [0.045, windowHeight, 1.18], r: 0 },
      { p: [0, windowY, -0.79], s: [1.32, windowHeight, 0.045], r: -0.08 },
      { p: [0, windowY, 1.22], s: [1.3, windowHeight, 0.045], r: 0.08 },
    ];
    for (let i = 0; i < windowTransforms.length; i++) {
      const transform = windowTransforms[i];
      dummy.position.set(transform.p[0], transform.p[1], transform.p[2]);
      dummy.rotation.set(transform.r, 0, 0);
      dummy.scale.set(transform.s[0], transform.s[1], transform.s[2]);
      dummy.updateMatrix();
      glass.setMatrixAt(i, dummy.matrix);
    }
    glass.instanceMatrix.needsUpdate = true;
    this.root.add(glass);

    const bumpers = new THREE.InstancedMesh(
      shared.unitGeometry,
      shared.bumperMaterial,
      2,
    );
    for (let i = 0; i < 2; i++) {
      dummy.position.set(0, 0.42, i === 0 ? -2.13 : 2.13);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1.9, 0.15, 0.16);
      dummy.updateMatrix();
      bumpers.setMatrixAt(i, dummy.matrix);
    }
    bumpers.instanceMatrix.needsUpdate = true;
    this.root.add(bumpers);

    const headlights = new THREE.InstancedMesh(
      shared.unitGeometry,
      shared.headlightMaterial,
      2,
    );
    for (let i = 0; i < 2; i++) {
      dummy.position.set(i === 0 ? -0.64 : 0.64, 0.72, -2.17);
      dummy.scale.set(0.38, 0.18, 0.07);
      dummy.updateMatrix();
      headlights.setMatrixAt(i, dummy.matrix);
    }
    headlights.instanceMatrix.needsUpdate = true;
    this.root.add(headlights);
    for (const x of [-0.64, 0.64]) {
      const glow = new THREE.Sprite(shared.headlightGlowMaterial);
      glow.position.set(x, 0.72, -2.24);
      glow.scale.set(0.9, 0.68, 1);
      glow.visible = false;
      this.headlightGlows.push(glow);
      this.root.add(glow);
    }

    const brakeLights = new THREE.InstancedMesh(
      shared.unitGeometry,
      this.brakeMaterial,
      2,
    );
    for (let i = 0; i < 2; i++) {
      dummy.position.set(i === 0 ? -0.65 : 0.65, 0.72, 2.17);
      dummy.scale.set(0.34, 0.19, 0.07);
      dummy.updateMatrix();
      brakeLights.setMatrixAt(i, dummy.matrix);
    }
    brakeLights.instanceMatrix.needsUpdate = true;
    this.root.add(brakeLights);

    this.boostAura = new THREE.Mesh(shared.vipAuraGeometry, shared.vipAura.clone());
    this.boostAura.rotation.x = Math.PI / 2;
    this.boostAura.position.y = 0.06;
    this.boostAura.visible = false;
    this.root.add(this.boostAura);

    for (const x of [-0.99, 0.99]) {
      for (const z of [-1.4, 1.4]) {
        const wheel = new THREE.Group();
        wheel.position.set(x, 0.34, z);
        const tire = new THREE.Mesh(shared.wheelGeometry, shared.wheelMaterial);
        tire.rotation.z = Math.PI / 2;
        wheel.add(tire);
        this.root.add(wheel);
        this.wheels.push(wheel);
      }
    }
    this.wheelRims = new THREE.InstancedMesh(shared.rimGeometry, shared.rimMaterial, 4);
    this.root.add(this.wheelRims);

    if (this.type === 'supercar') this.addRearWing();
    if (this.type === 'muscle') this.addMuscleStripe();
    if (this.type === 'suv') this.addRoofRails();
    if (this.type === 'taxi') this.addTaxiSign();
    if (this.type === 'police') this.addPoliceLights();
    if (this.type === 'supercar') this.addSupercarTrim();
    if (this.missionRole === 'valkyrie') this.addValkyrieFeatures();
    if (this.missionRole === 'syndicate') this.addArmor();
  }

  private buildBike(color: number): void {
    const bodyMaterial = this.getBikeBodyMaterial(color);
    const fairing = new THREE.Mesh(shared.bikeFairingGeometry, bodyMaterial);
    fairing.position.set(0, 0.96, -0.3);
    const tank = new THREE.Mesh(shared.bikeTankGeometry, bodyMaterial);
    tank.position.set(0, 1.14, 0.18);
    const seat = new THREE.Mesh(shared.bikeSeatGeometry, shared.bikeSeatMaterial);
    seat.position.set(0, 0.91, 0.72);
    const engine = new THREE.Mesh(shared.bikeEngineGeometry, shared.bikeFrameMaterial);
    engine.position.set(0, 0.62, 0.23);
    this.root.add(fairing, tank, seat, engine);

    const wheelMaterial = this.getBikeRimMaterial(this.bikeModel === 'APEX R1' ? 0x41eef0 : 0xff4bcb);
    const frontAssembly = new THREE.Group();
    this.bikeFrontAssembly = frontAssembly;
    for (const side of [-1, 1]) {
      const fork = new THREE.Mesh(shared.bikeForkGeometry, shared.bikeFrameMaterial);
      fork.position.set(side * 0.17, 0.77, -0.67);
      fork.rotation.x = -0.12;
      frontAssembly.add(fork);
    }
    const handlebar = new THREE.Mesh(shared.bikeHandlebarGeometry, shared.bikeFrameMaterial);
    handlebar.position.set(0, 1.27, -0.63);
    frontAssembly.add(handlebar);
    const headlamps = new THREE.InstancedMesh(
      shared.unitGeometry,
      shared.bikeHeadlightMaterial,
      2,
    );
    const dummy = shared.dummy;
    for (let index = 0; index < 2; index++) {
      dummy.position.set(index === 0 ? -0.14 : 0.14, 1.06, -0.9);
      dummy.scale.set(0.18, 0.15, 0.07);
      dummy.updateMatrix();
      headlamps.setMatrixAt(index, dummy.matrix);
    }
    headlamps.instanceMatrix.needsUpdate = true;
    frontAssembly.add(headlamps);
    this.root.add(frontAssembly);

    for (const z of [-0.92, 0.88]) {
      const wheel = new THREE.Group();
      wheel.position.set(0, 0.39, z);
      const tire = new THREE.Mesh(shared.bikeWheelGeometry, shared.bikeTireMaterial);
      tire.rotation.y = Math.PI / 2;
      const rim = new THREE.Mesh(shared.bikeRimGeometry, wheelMaterial);
      rim.rotation.y = Math.PI / 2;
      wheel.add(tire, rim);
      if (z < 0) frontAssembly.add(wheel);
      else this.root.add(wheel);
      this.wheels.push(wheel);
    }

    const tailLight = new THREE.Mesh(shared.unitGeometry, this.brakeMaterial);
    tailLight.position.set(0, 1.05, 1.12);
    tailLight.scale.set(0.28, 0.13, 0.06);
    this.root.add(tailLight);

    for (const side of [-0.13, 0.13]) {
      const glow = new THREE.Sprite(shared.headlightGlowMaterial);
      glow.position.set(side, 1.06, -0.94);
      glow.scale.set(0.55, 0.42, 1);
      glow.visible = false;
      this.headlightGlows.push(glow);
      frontAssembly.add(glow);
    }

    this.boostAura = new THREE.Mesh(shared.vipAuraGeometry, shared.vipAura.clone());
    this.boostAura.rotation.x = Math.PI / 2;
    this.boostAura.position.y = 0.06;
    this.boostAura.scale.setScalar(0.72);
    this.boostAura.visible = false;
    this.root.add(this.boostAura);
  }

  private addRearWing(): void {
    const wing = new THREE.Mesh(
      shared.wingGeometry,
      shared.bumperMaterial,
    );
    wing.position.set(0, 1.11, 1.88);
    const supports = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1, 1, 1),
      shared.bumperMaterial,
      2,
    );
    const dummy = shared.dummy;
    for (let i = 0; i < 2; i++) {
      dummy.position.set(i === 0 ? -0.54 : 0.54, 1.01, 1.73);
      dummy.scale.set(0.07, 0.25, 0.08);
      dummy.updateMatrix();
      supports.setMatrixAt(i, dummy.matrix);
    }
    supports.instanceMatrix.needsUpdate = true;
    this.root.add(wing, supports);
  }

  private addMuscleStripe(): void {
    const stripe = new THREE.Mesh(shared.stripeGeometry, shared.muscleStripe);
    stripe.position.set(-0.48, 0.9, -0.22);
    this.root.add(stripe);
  }

  private addSupercarTrim(): void {
    const trim = new THREE.InstancedMesh(shared.unitGeometry, shared.supercarTrim, 2);
    const dummy = shared.dummy;
    for (let i = 0; i < 2; i++) {
      dummy.position.set(i === 0 ? -0.98 : 0.98, 0.61, 0);
      dummy.scale.set(0.045, 0.06, 2.45);
      dummy.updateMatrix();
      trim.setMatrixAt(i, dummy.matrix);
    }
    trim.instanceMatrix.needsUpdate = true;
    this.root.add(trim);
  }

  private addRoofRails(): void {
    const rails = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1, 1, 1),
      shared.rimMaterial,
      2,
    );
    const dummy = shared.dummy;
    for (let i = 0; i < 2; i++) {
      dummy.position.set(i === 0 ? -0.61 : 0.61, 1.59, 0.23);
      dummy.scale.set(0.045, 0.055, 1.5);
      dummy.updateMatrix();
      rails.setMatrixAt(i, dummy.matrix);
    }
    rails.instanceMatrix.needsUpdate = true;
    this.root.add(rails);
  }

  private addTaxiSign(): void {
    const sign = new THREE.Mesh(shared.taxiSignGeometry, shared.taxiSign);
    sign.position.set(0, 1.43, 0.22);
    this.root.add(sign);
  }

  private addPoliceLights(): void {
    this.policeRedMaterial = shared.policeRed.clone();
    this.policeBlueMaterial = shared.policeBlue.clone();
    const redLamp = new THREE.Mesh(shared.policeBarGeometry, this.policeRedMaterial);
    redLamp.position.set(-0.2, 1.43, 0.22);
    const blueLamp = new THREE.Mesh(shared.policeBarGeometry, this.policeBlueMaterial);
    blueLamp.position.set(0.2, 1.43, 0.22);
    this.root.add(redLamp, blueLamp);
  }

  private addValkyrieFeatures(): void {
    const glow = new THREE.Mesh(shared.underglowGeometry, shared.valkyrieGlow);
    glow.rotation.x = -Math.PI / 2;
    glow.position.y = 0.105;
    glow.scale.set(2.15, 4.35, 1);
    this.root.add(glow);

    const trim = new THREE.InstancedMesh(shared.unitGeometry, shared.gold, 4);
    const dummy = shared.dummy;
    for (let i = 0; i < 4; i++) {
      dummy.position.set(i < 2 ? (i === 0 ? -0.97 : 0.97) : 0, i < 2 ? 0.63 : 0.44, i < 2 ? 0 : (i === 2 ? -2.12 : 2.12));
      dummy.scale.set(i < 2 ? 0.055 : 1.75, i < 2 ? 0.07 : 0.14, i < 2 ? 2.8 : 0.09);
      dummy.updateMatrix();
      trim.setMatrixAt(i, dummy.matrix);
    }
    trim.instanceMatrix.needsUpdate = true;
    this.root.add(trim);
  }

  private addArmor(): void {
    const armor = new THREE.InstancedMesh(shared.unitGeometry, shared.armorMaterial, 4);
    const dummy = shared.dummy;
    for (let i = 0; i < 4; i++) {
      const front = i < 2;
      dummy.position.set(i % 2 === 0 ? -0.78 : 0.78, 0.48, front ? -2.2 : 2.2);
      dummy.scale.set(0.36, 0.34, 0.22);
      dummy.updateMatrix();
      armor.setMatrixAt(i, dummy.matrix);
    }
    armor.instanceMatrix.needsUpdate = true;
    this.root.add(armor);
  }

  private updatePoliceLights(deltaTime: number): void {
    if (!this.policeRedMaterial || !this.policeBlueMaterial) return;
    this.policeFlashTimer += deltaTime;
    const redOn = Math.floor(this.policeFlashTimer * 8) % 2 === 0;
    this.policeRedMaterial.emissiveIntensity = redOn ? 1.8 : 0.08;
    this.policeBlueMaterial.emissiveIntensity = redOn ? 0.08 : 1.8;
  }

  private createDriverRig(): THREE.Group {
    const driver = new THREE.Group();
    const torso = new THREE.Mesh(shared.npcGeometry, shared.npcClothes);
    torso.scale.set(0.42, 0.48, 0.31);
    torso.position.y = 0.16;
    const head = new THREE.Mesh(shared.npcHeadGeometry, shared.npcSkin);
    head.position.y = 0.5;
    const hair = new THREE.Mesh(shared.npcHeadGeometry, shared.npcHair);
    hair.scale.set(1, 0.48, 1);
    hair.position.set(0, 0.58, 0.015);
    driver.add(torso, head, hair);

    for (const side of [-1, 1]) {
      const arm = new THREE.Group();
      arm.position.set(side * 0.22, 0.31, -0.04);
      const upperArm = new THREE.Mesh(shared.npcGeometry, shared.npcClothes);
      upperArm.scale.set(0.14, 0.36, 0.14);
      upperArm.position.set(0, -0.13, -0.12);
      arm.add(upperArm);
      arm.visible = false;
      driver.add(arm);
      this.driverArms.push(arm);

      const leg = new THREE.Group();
      leg.position.set(side * 0.13, -0.04, 0.02);
      const lowerBody = new THREE.Mesh(shared.npcGeometry, shared.npcHair);
      lowerBody.scale.set(0.17, 0.3, 0.22);
      lowerBody.position.y = -0.1;
      leg.add(lowerBody);
      leg.visible = false;
      driver.add(leg);
      this.driverLegs.push(leg);
    }
    return driver;
  }

  private ejectDriver(): void {
    const driver = this.driverRoot;
    this.scene.attach(driver);
    for (const arm of this.driverArms) arm.visible = true;
    for (const leg of this.driverLegs) leg.visible = true;
    this.right.set(Math.cos(this.root.rotation.y), 0, -Math.sin(this.root.rotation.y));
    driver.position.addScaledVector(this.right, this.laneSide * 1.05);
    driver.position.y = 0;
    driver.rotation.y = this.root.rotation.y;
    this.ejectedDriver = driver;
    this.ejectedAge = 0;
  }

  private updateEjectedDriver(deltaTime: number): void {
    if (!this.ejectedDriver) return;
    this.ejectedAge += deltaTime;
    if (this.ejectedAge > 4.5) {
      this.ejectedDriver.visible = false;
      this.ejectedDriver = null;
      return;
    }

    const forward = this.getForward(this.forward);
    this.right.set(Math.cos(this.root.rotation.y), 0, -Math.sin(this.root.rotation.y));
    const runSpeed = this.ejectedAge < 0.45 ? 2.2 : 3.1;
    this.ejectedDriver.position.addScaledVector(this.right, this.laneSide * runSpeed * 0.68 * deltaTime);
    this.ejectedDriver.position.addScaledVector(forward, runSpeed * 0.55 * deltaTime);
    this.driverWalkTime += deltaTime * 12;
    const stride = Math.sin(this.driverWalkTime) * 0.62;
    this.driverLegs[0].rotation.x = stride;
    this.driverLegs[1].rotation.x = -stride;
    this.driverArms[0].rotation.x = -stride * 0.75;
    this.driverArms[1].rotation.x = stride * 0.75;
    this.ejectedDriver.rotation.z = Math.sin(this.driverWalkTime * 0.5) * 0.035;
  }

  private updateWheels(deltaTime: number): void {
    this.wheelRotation += this.speed * deltaTime / 0.35;
    for (const wheel of this.wheels) wheel.rotation.x = this.wheelRotation;
    if (this.type === 'bike') {
      this.root.rotation.z = THREE.MathUtils.damp(this.root.rotation.z, this.bikeLean, 7, deltaTime);
      if (this.bikeFrontAssembly) this.bikeFrontAssembly.rotation.x = this.bikeWheelie;
      return;
    }
    const dummy = shared.dummy;
    let instance = 0;
    for (const x of [-0.99, 0.99]) {
      for (const z of [-1.4, 1.4]) {
        dummy.position.set(x + (x < 0 ? -0.13 : 0.13), 0.34, z);
        dummy.rotation.set(this.wheelRotation, 0, Math.PI / 2);
        dummy.updateMatrix();
        this.wheelRims.setMatrixAt(instance++, dummy.matrix);
      }
    }
    this.wheelRims.instanceMatrix.needsUpdate = true;
  }

  private updateBrakeLights(): void {
    this.brakeMaterial.emissiveIntensity = this.braking ? 1.7 : 0.24;
  }

  private updateBoostAura(): void {
    this.boostAura.visible = this.vipBoostTimer > 0 && this.state === 'player';
    const material = this.boostAura.material as THREE.MeshBasicMaterial;
    material.opacity = 0.2 + (Math.sin(this.vipBoostTimer * 8) * 0.5 + 0.5) * 0.34;
  }

  private addSkidSample(): void {
    if (this.streakLines.length === 0) this.createSkidTrails();
    for (let i = 0; i < this.streakLines.length; i++) {
      const trail = this.streakLines[i];
      const local = new THREE.Vector3(i === 0 ? -0.76 : 0.76, 0.045, 1.42);
      const worldPoint = this.root.localToWorld(local);
      const previous = trail.points[trail.points.length - 1];
      if (previous && previous.distanceToSquared(worldPoint) < 0.09) continue;
      trail.points.push(worldPoint.clone());
      if (trail.points.length > this.skidPointLimit) trail.points.shift();
      for (let point = 0; point < trail.points.length; point++) {
        const value = trail.points[point];
        trail.attribute.setXYZ(point, value.x, value.y, value.z);
      }
      trail.attribute.needsUpdate = true;
      trail.line.geometry.setDrawRange(0, trail.points.length);
    }
    this.skidAge = 0;
  }

  private createSkidTrails(): void {
    const material = new THREE.LineBasicMaterial({
      color: 0x212930,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });
    for (let i = 0; i < 2; i++) {
      const points = new Float32Array(this.skidPointLimit * 3);
      const geometry = new THREE.BufferGeometry();
      const attribute = new THREE.BufferAttribute(points, 3);
      attribute.setUsage(THREE.DynamicDrawUsage);
      geometry.setAttribute('position', attribute);
      geometry.setDrawRange(0, 0);
      const line = new THREE.Line(geometry, material);
      line.frustumCulled = false;
      this.scene.add(line);
      this.streakLines.push({ line, points: [], attribute });
    }
  }

  private updateSkidTrails(deltaTime: number): void {
    if (this.streakLines.length === 0) return;
    this.skidAge += deltaTime;
    const opacity = THREE.MathUtils.clamp(1 - this.skidAge / 12, 0, 1) * 0.42;
    const material = this.streakLines[0].line.material as THREE.LineBasicMaterial;
    material.opacity = opacity;
    if (opacity === 0) {
      for (const trail of this.streakLines) trail.line.geometry.setDrawRange(0, 0);
    }
  }

  private getBodyMaterial(color: number): THREE.MeshStandardMaterial {
    let material = shared.bodyMaterials.get(color);
    if (!material) {
      material = new THREE.MeshStandardMaterial({
        color,
        roughness: 0.34,
        metalness: 0.4,
        envMapIntensity: 0.9,
      });
      shared.bodyMaterials.set(color, material);
    }
    return material;
  }

  private getBikeBodyMaterial(color: number): THREE.MeshLambertMaterial {
    let material = shared.bikeBodyMaterials.get(color);
    if (!material) {
      material = new THREE.MeshLambertMaterial({ color });
      shared.bikeBodyMaterials.set(color, material);
    }
    return material;
  }

  private getBikeRimMaterial(color: number): THREE.MeshBasicMaterial {
    let material = shared.bikeRimMaterials.get(color);
    if (!material) {
      material = new THREE.MeshBasicMaterial({ color, toneMapped: false });
      shared.bikeRimMaterials.set(color, material);
    }
    return material;
  }

  private normalizeAngle(angle: number): number {
    return Math.atan2(Math.sin(angle), Math.cos(angle));
  }
}
