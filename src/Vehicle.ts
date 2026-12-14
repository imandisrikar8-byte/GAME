import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Audio } from './Audio';
import { ROAD_SPACING } from './CityLayout';
import { isWithinWaterpark } from './WaterparkLayout';
import { World, type VehicleCollisionResult } from './World';

export type BikeModel = 'APEX R1' | 'NEON VIPER';
export type SupercarModel = 'BUGATTI CHIRON' | 'LAMBORGHINI AVENTADOR';
export type VehicleType = 'supercar' | 'muscle' | 'suv' | 'taxi' | 'police' | 'sedan' | 'van' | 'truck' | 'bike';
export type VehicleState = 'ai' | 'hijacking' | 'player' | 'parked';
export type RoadAxis = 'x' | 'z';
export type MissionVehicleRole = 'valkyrie' | 'syndicate' | 'police' | 'cash-truck' | 'street-race';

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
  supercarModel?: SupercarModel;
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

export function createRoadLaneGraph(
  roadCentersX: readonly number[],
  roadCentersZ: readonly number[] = roadCentersX,
  isRoadNode: (x: number, z: number, axis: RoadAxis) => boolean = () => true,
): LaneGraph {
  const graph = new Map<string, LaneTransition[]>();
  const availableCentersX = new Set(roadCentersX);
  const availableCentersZ = new Set(roadCentersZ);
  for (const x of roadCentersX) {
    for (const z of roadCentersZ) {
      if (isWithinWaterpark(x, z, 6)) {
        for (const axis of ['x', 'z'] as const) {
          for (const direction of [-1, 1]) graph.set(`${x},${z}|${axis}|${direction}`, []);
        }
        continue;
      }
      for (const axis of ['x', 'z'] as const) {
        for (const direction of [-1, 1]) {
          if (!isRoadNode(x, z, axis)) {
            graph.set(`${x},${z}|${axis}|${direction}`, []);
            continue;
          }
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
            const nextAxis: RoadAxis = heading.x !== 0 ? 'x' : 'z';
            if (!availableCentersX.has(nextX)
              || !availableCentersZ.has(nextZ)
              || !isRoadNode(nextX, nextZ, nextAxis)
              || isWithinWaterpark(nextX, nextZ, 6)) continue;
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

function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Unable to create the vehicle contact shadow texture.');
  const gradient = context.createRadialGradient(32, 32, 2, 32, 32, 32);
  gradient.addColorStop(0, 'rgba(5, 9, 15, 0.48)');
  gradient.addColorStop(0.44, 'rgba(5, 9, 15, 0.23)');
  gradient.addColorStop(1, 'rgba(5, 9, 15, 0)');
  context.fillStyle = gradient;
  context.fillRect(0, 0, canvas.width, canvas.height);
  return new THREE.CanvasTexture(canvas);
}

function createSculptedCarBody(style: 'street' | 'bugatti' | 'lamborghini'): THREE.ExtrudeGeometry {
  const profile = style === 'bugatti'
    ? { nose: 0.7, front: 0.86, middle: 0.98, rear: 0.91, tail: 0.76 }
    : style === 'lamborghini'
      ? { nose: 0.5, front: 0.78, middle: 1.02, rear: 0.91, tail: 0.68 }
      : { nose: 0.68, front: 0.9, middle: 1.02, rear: 0.94, tail: 0.74 };
  const outline = new THREE.Shape();
  outline.moveTo(-profile.nose, 2.18);
  outline.lineTo(-profile.front, 1.45);
  outline.lineTo(-profile.middle, 0.72);
  outline.lineTo(-profile.middle, -0.78);
  outline.lineTo(-profile.rear, -1.62);
  outline.lineTo(-profile.tail, -2.12);
  outline.lineTo(profile.tail, -2.12);
  outline.lineTo(profile.rear, -1.62);
  outline.lineTo(profile.middle, -0.78);
  outline.lineTo(profile.middle, 0.72);
  outline.lineTo(profile.front, 1.45);
  outline.lineTo(profile.nose, 2.18);
  outline.closePath();
  const geometry = new THREE.ExtrudeGeometry(outline, {
    depth: 0.46,
    bevelEnabled: true,
    bevelSegments: 1,
    bevelSize: 0.045,
    bevelThickness: 0.04,
    curveSegments: 2,
  });
  geometry.rotateX(-Math.PI / 2);
  geometry.translate(0, -0.23, 0);
  return geometry;
}

function createBikeBrakeAssemblyGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const disc = new THREE.CylinderGeometry(0.23, 0.23, 0.035, 12);
  disc.rotateZ(Math.PI / 2);
  parts.push(disc);
  for (let index = 0; index < 6; index++) {
    const angle = index * Math.PI / 3;
    const spoke = new THREE.CylinderGeometry(0.012, 0.012, 0.27, 5);
    spoke.applyMatrix4(new THREE.Matrix4().compose(
      new THREE.Vector3(0, Math.cos(angle) * 0.13, Math.sin(angle) * 0.13),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(angle, 0, 0)),
      new THREE.Vector3(1, 1, 1),
    ));
    parts.push(spoke);
  }
  const assembly = mergeGeometries(parts, false);
  for (const part of parts) part.dispose();
  if (!assembly) throw new Error('Unable to build the shared motorcycle brake assembly.');
  return assembly;
}

const LANE_OFFSET = 2.2;

const shared = {
  unitGeometry: new THREE.BoxGeometry(1, 1, 1),
  bodyGeometry: new THREE.BoxGeometry(2, 0.62, 4.35),
  streetBodyGeometry: createSculptedCarBody('street'),
  bugattiBodyGeometry: createSculptedCarBody('bugatti'),
  lamborghiniBodyGeometry: createSculptedCarBody('lamborghini'),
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
    map: createContactShadowTexture(),
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
    toneMapped: false,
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
  rimMaterial: new THREE.MeshStandardMaterial({
    color: 0xa6d9df,
    emissive: 0x1bc5d4,
    emissiveIntensity: 0.82,
    metalness: 0.72,
    roughness: 0.22,
  }),
  glassMaterial: new THREE.MeshStandardMaterial({
    color: 0x173541,
    roughness: 0.14,
    metalness: 0.34,
    envMapIntensity: 0.85,
    transparent: true,
    opacity: 0.72,
  }),
  bumperMaterial: new THREE.MeshStandardMaterial({ color: 0x343d43, roughness: 0.65, metalness: 0.24 }),
  grilleMaterial: new THREE.MeshStandardMaterial({ color: 0x10161b, roughness: 0.56, metalness: 0.42 }),
  supercarAccent: new THREE.MeshStandardMaterial({
    color: 0x11161c,
    roughness: 0.32,
    metalness: 0.68,
  }),
  bugattiAccent: new THREE.MeshStandardMaterial({
    color: 0xd5d9db,
    roughness: 0.27,
    metalness: 0.72,
  }),
  bugattiHorseshoeGeometry: new THREE.TorusGeometry(0.27, 0.055, 6, 18, Math.PI * 1.72),
  tailLightMaterial: new THREE.MeshBasicMaterial({ color: 0xff241b, toneMapped: false }),
  headlightMaterial: new THREE.MeshStandardMaterial({
    color: 0xfff1c7,
    emissive: 0xffd379,
    emissiveIntensity: 2,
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
  bikeFairingGeometry: new THREE.ConeGeometry(0.42, 1.3, 8),
  bikeTankGeometry: new THREE.SphereGeometry(1, 10, 7),
  bikeSeatGeometry: new THREE.BoxGeometry(0.48, 0.16, 0.66),
  bikeEngineGeometry: new THREE.BoxGeometry(0.56, 0.44, 0.54),
  bikeWheelGeometry: new THREE.TorusGeometry(0.39, 0.075, 6, 14),
  bikeRimGeometry: new THREE.TorusGeometry(0.29, 0.025, 5, 14),
  bikeForkGeometry: new THREE.BoxGeometry(0.055, 0.78, 0.06),
  bikeHandlebarGeometry: new THREE.BoxGeometry(0.78, 0.07, 0.08),
  bikeWindshieldGeometry: new THREE.SphereGeometry(1, 8, 6),
  bikeBrakeAssemblyGeometry: createBikeBrakeAssemblyGeometry(),
  bikeExhaustGeometry: new THREE.CylinderGeometry(0.075, 0.09, 0.78, 8),
  bikeFrameMaterial: new THREE.MeshStandardMaterial({
    color: 0x303b43,
    roughness: 0.42,
    metalness: 0.62,
  }),
  bikeSeatMaterial: new THREE.MeshLambertMaterial({ color: 0x191c22 }),
  bikeTireMaterial: new THREE.MeshLambertMaterial({ color: 0x202328 }),
  bikeMetalMaterial: new THREE.MeshStandardMaterial({ color: 0x8e9ba1, metalness: 0.82, roughness: 0.3 }),
  bikeGlassMaterial: new THREE.MeshStandardMaterial({
    color: 0x47808c,
    transparent: true,
    opacity: 0.62,
    roughness: 0.2,
    metalness: 0.35,
  }),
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
  bodyMaterials: new Map<number, THREE.MeshPhysicalMaterial>(),
  supercarBodyMaterials: new Map<number, THREE.MeshPhysicalMaterial>(),
  bikeBodyMaterials: new Map<number, THREE.MeshPhysicalMaterial>(),
};
const TACTICAL_OVERLAY_MATERIAL = new THREE.MeshStandardMaterial({
  color: 0x141820,
  metalness: 0.68,
  roughness: 0.42,
});
const TACTICAL_OVERLAY_ACCENT = new THREE.MeshStandardMaterial({
  color: 0x36434c,
  metalness: 0.62,
  roughness: 0.38,
});
const CASH_TRUCK_DOOR_MATERIAL = new THREE.MeshStandardMaterial({
  color: 0x343b43,
  metalness: 0.72,
  roughness: 0.4,
});
const CASH_TRUCK_LATCH_MATERIAL = new THREE.MeshStandardMaterial({
  color: 0xb9c2c8,
  metalness: 0.84,
  roughness: 0.25,
});

export class Vehicle {
  readonly root = new THREE.Group();
  readonly type: VehicleType;
  readonly bikeModel: BikeModel;
  readonly supercarModel: SupercarModel | null;
  readonly maxSpeed: number;
  readonly missionRole: MissionVehicleRole | null;
  state: VehicleState = 'ai';
  speed = 0;
  durability = 100;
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
  private vehicleBodyMaterial: THREE.Material | null = null;
  private readonly wheels: THREE.Group[] = [];
  private wheelTires: THREE.InstancedMesh | null = null;
  private wheelRims!: THREE.InstancedMesh;
  private bikeFrontAssembly: THREE.Group | null = null;
  private bikeLean = 0;
  private bikeSteer = 0;
  private bikeWheelie = 0;
  private bikeCrashEjection = false;
  private previousYaw = 0;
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
  private pursuitDeploymentActive = false;
  private pursuitIntensity = 1;
  private readonly raceTarget = new THREE.Vector3();
  private raceActive = false;
  private spikeSlowTimer = 0;
  private readonly cashTruckRearDoors: THREE.Mesh[] = [];
  private tacticalOverlay: THREE.Group | null = null;
  private routeLocked = false;
  private policeFlashTimer = 0;
  private policeRedMaterial: THREE.MeshStandardMaterial | null = null;
  private policeBlueMaterial: THREE.MeshStandardMaterial | null = null;
  private hornTimer = 0;
  private wheelRotation = 0;
  private vipBoostTimer = 0;
  private verticalVelocity = 0;
  private airborne = false;
  private stuntArmed = false;
  private airtime = 0;
  private jumpDistance = 0;
  private pendingStuntReward = 0;
  private rampLaunchCooldown = 0;
  private boostAura!: THREE.Mesh;
  private handbrake = false;
  private drift = 0;
  private skidSampleTimer = 0;
  private skidAge = 100;
  private readonly skidPointLimit = 44;
  private initialStopTimer: number;
  private readonly speedScratch = new THREE.Vector3();
  private readonly targetScratch = new THREE.Vector3();
  private readonly lanePositionScratch = new THREE.Vector3();
  private readonly velocityScratch = new THREE.Vector3();
  private readonly normalScratch = new THREE.Vector3();
  private readonly headlightGlows: THREE.Sprite[] = [];
  private activeRearWing: THREE.Group | null = null;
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
    this.supercarModel = this.type === 'supercar'
      ? spawn.supercarModel ?? (Math.random() < 0.5 ? 'BUGATTI CHIRON' : 'LAMBORGHINI AVENTADOR')
      : null;
    this.state = spawn.state ?? 'ai';
    this.missionRole = spawn.missionRole ?? null;
    this.axis = spawn.axis;
    this.roadCenter = spawn.roadCenter;
    this.direction = spawn.direction;
    this.laneSide = spawn.laneSide;
    this.routeLocked = spawn.routeLocked ?? false;
    this.initialStopTimer = spawn.initialStopSeconds ?? 0;
    this.maxSpeed = this.type === 'bike'
      ? this.bikeModel === 'APEX R1' ? 19 : 16
      : this.missionRole === 'valkyrie'
      ? 24
      : this.missionRole === 'police' || this.missionRole === 'syndicate'
        ? 19
        : this.type === 'supercar'
          ? 20
          : this.type === 'muscle'
            ? 17.5
            : this.type === 'suv'
              ? 15
              : this.type === 'van'
                ? 13
                : this.type === 'truck'
                  ? 11
              : 14;

    const material = this.type === 'bike' ? null : this.type === 'supercar'
      ? this.getSupercarBodyMaterial(spawn.color)
      : this.getBodyMaterial(spawn.color);
    this.vehicleBodyMaterial = material;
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
    this.previousYaw = this.root.rotation.y;
    this.scene.add(this.root);
    this.addBlobShadow();

    if (this.type === 'bike') this.buildBike(spawn.color);
    else if (material) this.buildCar(material);
    if ((this.type === 'suv' || this.type === 'van') && this.missionRole === 'police') {
      this.addTacticalOverlay();
    }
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

  consumeStuntReward(): number {
    const reward = this.pendingStuntReward;
    this.pendingStuntReward = 0;
    return reward;
  }

  get yaw(): number {
    return this.root.rotation.y;
  }

  get halfWidth(): number {
    return this.type === 'bike' ? 0.48 : this.type === 'truck' ? 1.2 : 1.05;
  }

  get halfLength(): number {
    return this.type === 'bike' ? 1.15 : this.type === 'truck' ? 3.1 : this.type === 'van' ? 2.65 : 2.2;
  }

  get collisionRadius(): number {
    return Math.hypot(this.halfWidth, this.halfLength);
  }

  get displayName(): string {
    return this.type === 'bike'
      ? this.bikeModel
      : this.supercarModel ?? this.type.replace('-', ' ').toUpperCase();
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
      : this.type === 'truck' ? 2.1
        : this.type === 'van' || this.type === 'suv' ? 1.45
          : this.type === 'muscle' ? 1.15 : this.type === 'supercar' ? 0.9 : 1;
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
    return this.type === 'suv' || this.type === 'taxi' || this.type === 'police'
      || this.type === 'sedan' || this.type === 'van';
  }

  get needsRecovery(): boolean {
    return this.state === 'ai' && this.stuckTimer >= 3;
  }

  get isDisabled(): boolean {
    return this.durability <= 0;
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
    if (active) {
      this.routeLocked = false;
    } else {
      this.pursuitDeploymentActive = false;
      this.pursuitIntensity = 1;
    }
  }

  setPursuitDeploymentActive(active: boolean): void {
    this.pursuitDeploymentActive = active;
    this.driverRoot.visible = !active;
  }

  setPursuitIntensity(wantedStars: number): void {
    this.pursuitIntensity = wantedStars >= 5 ? 1.38 : wantedStars >= 4 ? 1.14 : 1;
    if (this.tacticalOverlay) this.tacticalOverlay.visible = wantedStars >= 4;
  }

  startStreetRace(target: THREE.Vector3): void {
    this.raceTarget.copy(target);
    this.raceActive = true;
    this.state = 'ai';
    this.driverRoot.visible = true;
    this.routeLocked = false;
    this.speed = 0;
  }

  stopStreetRace(): void {
    this.raceActive = false;
  }

  applySpikeStrip(): void {
    if (this.state !== 'player') return;
    this.spikeSlowTimer = Math.max(this.spikeSlowTimer, 5);
    this.speed *= 0.42;
  }

  blastCashTruckRearDoors(): void {
    for (const door of this.cashTruckRearDoors) door.visible = false;
  }

  isRearDoorHit(point: THREE.Vector3): boolean {
    if (this.missionRole !== 'cash-truck' || !this.cashTruckRearDoors.some((door) => door.visible)) return false;
    this.getForward(this.forward);
    return this.speedScratch.copy(point).sub(this.position).dot(this.forward) < -0.75;
  }

  resetForPursuit(spawn: VehicleSpawn, wantedStars: number, roadblock = false): void {
    this.respawn(spawn);
    this.setBodyColor(spawn.color);
    this.durability = 100;
    this.pursuitTarget = !roadblock;
    this.pursuitDeploymentActive = false;
    this.pursuitIntensity = wantedStars >= 5 ? 1.38 : wantedStars >= 4 ? 1.14 : 1;
    if (this.tacticalOverlay) this.tacticalOverlay.visible = wantedStars >= 4;
    this.routeLocked = roadblock;
    this.initialStopTimer = roadblock ? 600 : 0;
    this.speed = 0;
    this.state = 'ai';
    this.driverRoot.visible = true;
    this.root.visible = true;
    this.braking = roadblock;
  }

  resetForPursuitPool(): void {
    this.pursuitTarget = false;
    this.pursuitDeploymentActive = false;
    this.pursuitIntensity = 1;
    this.durability = 100;
    this.speed = 0;
    this.lateralSpeed = 0;
    this.state = 'parked';
    this.routeLocked = false;
    this.initialStopTimer = 0;
    this.heavyCrashCount = 0;
    this.driverRoot.visible = false;
    if (this.tacticalOverlay) this.tacticalOverlay.visible = false;
    this.root.visible = false;
    this.braking = true;
  }

  damageFromGunfire(amount: number): number {
    if (amount > 0) this.durability = Math.max(0, this.durability - amount);
    if (this.durability <= 35) this.heavyCrashCount = Math.max(3, this.heavyCrashCount);
    if (this.durability <= 0 && this.state === 'ai') {
      this.state = 'parked';
      this.speed = 0;
      this.driverRoot.visible = false;
      this.braking = true;
      this.setPursuitTarget(false);
    }
    return this.durability;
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
    this.spikeSlowTimer = Math.max(0, this.spikeSlowTimer - dt);
    this.impactCooldown = Math.max(0, this.impactCooldown - dt);
    this.hornTimer = Math.max(0, this.hornTimer - dt);
    this.smokeCooldown = Math.max(0, this.smokeCooldown - dt);

    if (this.state === 'ai') this.updateAi(dt, traffic, playerPosition);
    else if (this.state === 'hijacking') this.updateHijack(dt);
    else if (this.state === 'player') this.updatePlayerDriving(dt, input, playerControlsActive);
    else this.updateParked(dt);

    this.updateMountainAltitude(dt);
    this.root.rotation.y += this.spinVelocity * dt;
    this.spinVelocity = THREE.MathUtils.damp(this.spinVelocity, 0, 2.4, dt);
    this.root.rotation.y = this.normalizeAngle(this.root.rotation.y);
    if (this.type === 'bike') {
      const turnRate = this.normalizeAngle(this.root.rotation.y - this.previousYaw) / Math.max(dt, 0.001);
      const cruiseSpeed = this.bikeModel === 'APEX R1' ? 37 : 31;
      const speedFactor = THREE.MathUtils.clamp(Math.abs(this.speed) / cruiseSpeed, 0.15, 1);
      const leanTarget = THREE.MathUtils.clamp(-turnRate * 0.24 * speedFactor, -0.52, 0.52);
      this.bikeLean = THREE.MathUtils.damp(this.bikeLean, leanTarget, 8, dt);
    }
    this.previousYaw = this.root.rotation.y;
    this.updateWheels(dt);
    this.updateActiveRearWing(dt);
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
      this.bikeSteer = 0;
      this.bikeWheelie = 0;
      this.root.rotation.z = 0;
      if (this.bikeFrontAssembly) {
        this.bikeFrontAssembly.rotation.x = 0;
        this.bikeFrontAssembly.rotation.y = 0;
      }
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
    if (intensity >= 4) {
      this.durability = Math.max(0, this.durability - intensity * (this.missionRole === 'police' ? 0.62 : 0.2));
      if (this.durability <= 0 && this.state === 'ai') {
        this.state = 'parked';
        this.speed = 0;
        this.driverRoot.visible = false;
        this.setPursuitTarget(false);
      }
    }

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
    this.routeLocked = spawn.routeLocked ?? false;
    this.routeChanging = false;
    this.plannedRoute = null;
    this.stuckTimer = 0;
    this.blockedTime = 0;
    this.stunTimer = 0;
    this.spinVelocity = 0;
    this.lateralSpeed = 0;
    this.drift = 0;
    this.verticalVelocity = 0;
    this.airborne = false;
    this.stuntArmed = false;
    this.airtime = 0;
    this.jumpDistance = 0;
    this.bikeLean = 0;
    this.bikeSteer = 0;
    this.bikeWheelie = 0;
    this.speed = 0;
    this.durability = 100;
    this.initialStopTimer = 0;
    this.impactCooldown = 0;
    this.braking = false;
    this.state = 'ai';
    this.pursuitTarget = false;
    this.pursuitDeploymentActive = false;
    this.pursuitIntensity = 1;
    this.heavyCrashCount = 0;
    this.pendingStuntReward = 0;
    this.bikeCrashEjection = false;
    const forward = this.directionVector(this.axis, this.direction);
    const right = this.rightVector(forward);
    const x = this.axis === 'x' ? spawn.along : this.roadCenter;
    const z = this.axis === 'z' ? spawn.along : this.roadCenter;
    this.position.set(
      x + right.x * LANE_OFFSET * this.laneSide,
      0,
      z + right.z * LANE_OFFSET * this.laneSide,
    );
    this.root.rotation.set(0, Math.atan2(-forward.x, -forward.z), 0);
    this.bikeFrontAssembly?.rotation.set(0, 0, 0);
    this.nextIntersection = this.findNextIntersection(spawn.along);
    this.driverRoot.visible = true;
    this.root.visible = true;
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

    if (this.raceActive) {
      this.updateRace(dt);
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
    const distanceSq = dx * dx + dz * dz;
    if (this.pursuitDeploymentActive && distanceSq < 36 * 36) {
      this.braking = true;
      this.speed = THREE.MathUtils.damp(this.speed, 0, 4.8, deltaTime);
      this.lateralSpeed = THREE.MathUtils.damp(this.lateralSpeed, 0, 5, deltaTime);
      if (Math.abs(this.speed) > 0.08 || Math.abs(this.lateralSpeed) > 0.08) this.moveAlongForward(deltaTime);
      return;
    }
    if (dx * dx + dz * dz > 0.25) {
      this.steerToward(Math.atan2(-dx, -dz), deltaTime, this.pursuitIntensity >= 1.3 ? 3.5 : 2.6);
    }
    this.braking = false;
    this.speed = THREE.MathUtils.damp(this.speed, this.maxSpeed * this.pursuitIntensity, 1.5, deltaTime);
    this.moveAlongForward(deltaTime);
    if (Math.abs(this.speed) < 0.45) this.stuckTimer += deltaTime;
    else this.stuckTimer = Math.max(0, this.stuckTimer - deltaTime * 2);
  }

  private updateRace(deltaTime: number): void {
    const dx = this.raceTarget.x - this.position.x;
    const dz = this.raceTarget.z - this.position.z;
    const distance = Math.hypot(dx, dz);
    if (distance > 1.5) {
      this.steerToward(Math.atan2(-dx, -dz), deltaTime, 2.4);
    }
    this.braking = distance < 3;
    this.speed = THREE.MathUtils.damp(this.speed, distance < 3 ? 0 : this.maxSpeed * 1.12, 1.7, deltaTime);
    this.moveAlongForward(deltaTime);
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
        const baseTopSpeed = this.type === 'supercar'
          ? this.supercarModel === 'BUGATTI CHIRON' ? 28 : 29
          : this.type === 'muscle' ? 24
            : this.type === 'police' ? 25
              : this.type === 'suv' ? 21
                : this.type === 'van' ? 18
                  : this.type === 'truck' ? 15
                : 20;
        const nitroTopSpeed = this.type === 'supercar'
          ? 42
          : this.type === 'muscle' ? 36
            : this.type === 'police' ? 37
              : this.type === 'suv' ? 31
                : this.type === 'van' ? 27
                  : this.type === 'truck' ? 23
                : 30;
        this.speed = Math.min(
          this.speed + (nitro ? vipBoost ? 58 : 46 : vipBoost ? 38 : 31) * deltaTime,
          (nitro ? nitroTopSpeed : baseTopSpeed) * (vipBoost ? 1.18 : 1)
            * (this.spikeSlowTimer > 0 ? 0.42 : 1),
        );
      }
    } else if (forwardInput < 0) {
      if (this.speed > 0.7) this.speed = Math.max(0, this.speed - 34 * deltaTime);
      else this.speed = Math.max(-7, this.speed - 15 * deltaTime);
    } else {
      this.speed = THREE.MathUtils.damp(this.speed, 0, this.handbrake ? 3.8 : 0.72, deltaTime);
    }

    const movingFactor = THREE.MathUtils.clamp(Math.abs(this.speed) / 5.5, 0.15, 1.35);
    const steering = (this.handbrake ? vipBoost ? 2.8 : 2.35 : 1.45)
      * (this.spikeSlowTimer > 0 ? 0.52 : 1)
      * movingFactor * (this.speed < 0 ? -1 : 1);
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
      const superbike = this.bikeModel === 'APEX R1';
      const baseTopSpeed = superbike ? 37 : 31;
      const turboTopSpeed = superbike ? 48 : 41;
      this.speed = Math.min(
        this.speed + (nitro ? superbike ? 55 : 48 : superbike ? 39 : 34) * deltaTime,
        (nitro ? turboTopSpeed : baseTopSpeed) * (this.spikeSlowTimer > 0 ? 0.42 : 1),
      );
    } else if (forwardInput < 0) {
      if (this.speed > 0.7) this.speed = Math.max(0, this.speed - 38 * deltaTime);
      else this.speed = Math.max(-6, this.speed - 13 * deltaTime);
    } else {
      this.speed = THREE.MathUtils.damp(this.speed, 0, 0.82, deltaTime);
    }

    const cruiseSpeed = this.bikeModel === 'APEX R1' ? 37 : 31;
    const speedFactor = THREE.MathUtils.clamp(Math.abs(this.speed) / cruiseSpeed, 0.15, 1);
    this.root.rotation.y += steerInput * (0.72 + speedFactor * 1.08)
      * (this.spikeSlowTimer > 0 ? 0.52 : 1)
      * (this.speed < 0 ? -1 : 1) * deltaTime;
    this.bikeSteer = THREE.MathUtils.damp(this.bikeSteer, steerInput * 0.28, 8, deltaTime);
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

  private updateMountainAltitude(deltaTime: number): void {
    this.rampLaunchCooldown = Math.max(0, this.rampLaunchCooldown - deltaTime);
    const groundHeight = this.world.getGroundHeight(this.position.x, this.position.z) ?? 0;
    if (this.airborne) {
      this.airtime += deltaTime;
      this.jumpDistance += Math.abs(this.speed) * deltaTime;
      this.verticalVelocity -= 18 * deltaTime;
      this.position.y += this.verticalVelocity * deltaTime;
      if (this.position.y <= groundHeight) {
        this.position.y = groundHeight;
        if (this.stuntArmed && this.state === 'player' && this.airtime >= 0.55) {
          this.pendingStuntReward = Math.min(1200, Math.round(this.airtime * 210 + this.jumpDistance * 3));
        }
        this.airborne = false;
        this.stuntArmed = false;
        this.verticalVelocity = 0;
        this.airtime = 0;
        this.jumpDistance = 0;
      }
      return;
    }

    this.getForward(this.forward);
    if (this.rampLaunchCooldown <= 0
      && Math.abs(this.speed) >= 13
      && this.world.getMountainRampLaunch(this.position, this.forward)) {
      this.airborne = true;
      this.stuntArmed = true;
      this.verticalVelocity = 7 + Math.min(Math.abs(this.speed), 48) * 0.22;
      this.rampLaunchCooldown = 2.2;
      this.airtime = 0;
      this.jumpDistance = 0;
    }
    this.position.y = groundHeight;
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
        this.position.y + 0.82,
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
    const offset = LANE_OFFSET * this.laneSide * this.direction;
    return this.axis === 'x'
      ? this.lanePositionScratch.set(along, 0, this.roadCenter + offset)
      : this.lanePositionScratch.set(this.roadCenter - offset, 0, along);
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
    const bodyGeometry = this.supercarModel === 'BUGATTI CHIRON'
      ? shared.bugattiBodyGeometry
      : this.supercarModel === 'LAMBORGHINI AVENTADOR'
        ? shared.lamborghiniBodyGeometry
        : this.type === 'suv' ? shared.bodyGeometry : shared.streetBodyGeometry;
    const chassis = new THREE.Mesh(bodyGeometry, bodyMaterial);
    chassis.position.y = 0.58;
    chassis.castShadow = false;
    this.root.add(chassis);

    const roofHeight = this.type === 'suv'
      ? 1.52
      : this.type === 'van'
        ? 1.58
      : this.supercarModel === 'BUGATTI CHIRON'
        ? 1.2
        : this.supercarModel === 'LAMBORGHINI AVENTADOR'
          ? 1.12
          : 1.36;
    const windowHeight = roofHeight - 1.02;
    const windowY = (roofHeight + 0.94) / 2;
    const roof = new THREE.Mesh(shared.roofGeometry, bodyMaterial);
    roof.position.set(0, roofHeight, 0.22);
    if (this.type === 'supercar') roof.scale.set(0.84, 1, 0.67);
    roof.castShadow = false;
    this.root.add(roof);

    if (this.type === 'van' || this.type === 'truck') {
      const cargo = new THREE.Mesh(shared.unitGeometry, bodyMaterial);
      cargo.position.set(0, this.type === 'van' ? 1.42 : 1.3, this.type === 'van' ? 1.35 : 2.05);
      cargo.scale.set(this.type === 'van' ? 1.72 : 2.05, this.type === 'van' ? 1.05 : 1.18, this.type === 'van' ? 2.2 : 1.9);
      cargo.castShadow = false;
      this.root.add(cargo);
    }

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
    const windowTransforms: Array<{
      p: [number, number, number];
      s: [number, number, number];
      r: number;
    }> = [
      { p: [-0.76, windowY, 0.2], s: [0.045, windowHeight, 1.18], r: 0 },
      { p: [0.76, windowY, 0.2], s: [0.045, windowHeight, 1.18], r: 0 },
      {
        p: [0, roofHeight - 0.2, -0.79],
        s: [this.type === 'supercar' ? 1.18 : 1.3, 0.045, this.type === 'supercar' ? 0.62 : 0.76],
        r: -0.47,
      },
      {
        p: [0, roofHeight - 0.2, 0.88],
        s: [this.type === 'supercar' ? 1.18 : 1.3, 0.045, this.type === 'supercar' ? 0.62 : 0.76],
        r: 0.47,
      },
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
    const tailLamps = new THREE.InstancedMesh(shared.unitGeometry, shared.tailLightMaterial, 2);
    for (let i = 0; i < 2; i++) {
      dummy.position.set(i === 0 ? -0.68 : 0.68, 0.72, 2.19);
      dummy.scale.set(this.type === 'supercar' ? 0.38 : 0.34, 0.14, 0.06);
      dummy.updateMatrix();
      tailLamps.setMatrixAt(i, dummy.matrix);
    }
    tailLamps.instanceMatrix.needsUpdate = true;
    this.root.add(tailLamps);

    this.boostAura = new THREE.Mesh(shared.vipAuraGeometry, shared.vipAura.clone());
    this.boostAura.rotation.x = Math.PI / 2;
    this.boostAura.position.y = 0.06;
    this.boostAura.visible = false;
    this.root.add(this.boostAura);

    this.addCarBodyDetails();
    if (this.type === 'supercar') this.addSupercarBodywork();
    this.wheelTires = new THREE.InstancedMesh(shared.wheelGeometry, shared.wheelMaterial, 4);
    const tireDummy = shared.dummy;
    let tireIndex = 0;
    for (const x of [-0.99, 0.99]) {
      for (const z of [-1.4, 1.4]) {
        tireDummy.position.set(x, 0.34, z);
        tireDummy.rotation.set(0, 0, Math.PI / 2);
        tireDummy.scale.set(1, 1, 1);
        tireDummy.updateMatrix();
        this.wheelTires.setMatrixAt(tireIndex++, tireDummy.matrix);
      }
    }
    this.wheelTires.instanceMatrix.needsUpdate = true;
    this.wheelTires.castShadow = false;
    this.root.add(this.wheelTires);
    this.wheelRims = new THREE.InstancedMesh(shared.rimGeometry, shared.rimMaterial, 4);
    this.root.add(this.wheelRims);

    if (this.type === 'supercar') this.addRearWing();
    if (this.type === 'muscle') this.addMuscleStripe();
    if (this.type === 'suv') this.addRoofRails();
    if (this.type === 'taxi') this.addTaxiSign();
    if (this.type === 'police' || this.missionRole === 'police') this.addPoliceLights();
    if (this.type === 'supercar') this.addSupercarTrim();
    if (this.missionRole === 'valkyrie') this.addValkyrieFeatures();
    if (this.missionRole === 'syndicate') this.addArmor();
    if ((this.type === 'suv' || this.type === 'van') && this.missionRole === 'police') this.addArmor();
    if (this.missionRole === 'cash-truck') {
      this.addArmor();
      this.addCashTruckRearDoors();
    }
  }

  private addCashTruckRearDoors(): void {
    for (const side of [-1, 1]) {
      const door = new THREE.Mesh(shared.unitGeometry, CASH_TRUCK_DOOR_MATERIAL);
      door.position.set(side * 0.43, 0.83, 2.17);
      door.scale.set(0.82, 0.84, 0.075);
      this.root.add(door);
      this.cashTruckRearDoors.push(door);
      const latch = new THREE.Mesh(shared.unitGeometry, CASH_TRUCK_LATCH_MATERIAL);
      latch.position.set(side * 0.12, 0.82, 2.22);
      latch.scale.set(0.07, 0.48, 0.035);
      this.root.add(latch);
    }
  }

  private addTacticalOverlay(): void {
    const overlay = new THREE.Group();
    const panels: Array<{ position: [number, number, number]; scale: [number, number, number]; material?: THREE.Material }> = [
      { position: [0, 0.94, 0], scale: [1.48, 0.12, 1.92] },
      { position: [-0.88, 0.67, -0.02], scale: [0.1, 0.46, 2.05] },
      { position: [0.88, 0.67, -0.02], scale: [0.1, 0.46, 2.05] },
      { position: [0, 0.62, -2.13], scale: [1.74, 0.42, 0.12], material: TACTICAL_OVERLAY_ACCENT },
      { position: [0, 0.62, 2.13], scale: [1.74, 0.42, 0.12], material: TACTICAL_OVERLAY_ACCENT },
    ];
    for (const panel of panels) {
      const mesh = new THREE.Mesh(shared.unitGeometry, panel.material ?? TACTICAL_OVERLAY_MATERIAL);
      mesh.position.set(...panel.position);
      mesh.scale.set(...panel.scale);
      overlay.add(mesh);
    }
    overlay.visible = false;
    this.root.add(overlay);
    this.tacticalOverlay = overlay;
  }

  private addCarBodyDetails(): void {
    const details = new THREE.InstancedMesh(shared.unitGeometry, shared.bumperMaterial, 9);
    const transforms: Array<{
      position: [number, number, number];
      scale: [number, number, number];
    }> = [
      { position: [0, 0.34, -2.15], scale: [1.86, 0.08, 0.28] },
      { position: [0, 0.51, -2.18], scale: [0.64, 0.22, 0.075] },
      { position: [-0.58, 0.53, -2.13], scale: [0.24, 0.16, 0.075] },
      { position: [0.58, 0.53, -2.13], scale: [0.24, 0.16, 0.075] },
      { position: [0, 0.34, 2.14], scale: [1.55, 0.14, 0.25] },
      { position: [-0.42, 0.29, 2.12], scale: [0.055, 0.18, 0.22] },
      { position: [0.42, 0.29, 2.12], scale: [0.055, 0.18, 0.22] },
      { position: [-0.98, 0.4, 0], scale: [0.08, 0.14, 2.6] },
      { position: [0.98, 0.4, 0], scale: [0.08, 0.14, 2.6] },
    ];
    for (let index = 0; index < transforms.length; index++) {
      const transform = transforms[index];
      shared.dummy.position.set(...transform.position);
      shared.dummy.scale.set(...transform.scale);
      shared.dummy.rotation.set(0, 0, 0);
      shared.dummy.updateMatrix();
      details.setMatrixAt(index, shared.dummy.matrix);
    }
    details.instanceMatrix.needsUpdate = true;
    this.root.add(details);
  }

  private addSupercarBodywork(): void {
    if (this.supercarModel === 'BUGATTI CHIRON') {
      const horseshoe = new THREE.Mesh(shared.bugattiHorseshoeGeometry, shared.bugattiAccent);
      horseshoe.position.set(0, 0.54, -2.225);
      this.root.add(horseshoe);

      const twoToneStripe = new THREE.InstancedMesh(shared.stripeGeometry, shared.bugattiAccent, 2);
      for (let index = 0; index < 2; index++) {
        shared.dummy.position.set(0, index === 0 ? 0.86 : 1.3, index === 0 ? -1.27 : 0.2);
        shared.dummy.scale.set(1, 1, index === 0 ? 0.42 : 0.48);
        shared.dummy.updateMatrix();
        twoToneStripe.setMatrixAt(index, shared.dummy.matrix);
      }
      twoToneStripe.instanceMatrix.needsUpdate = true;
      this.root.add(twoToneStripe);

      const lowerPanels = new THREE.InstancedMesh(shared.unitGeometry, shared.supercarAccent, 2);
      for (let index = 0; index < 2; index++) {
        shared.dummy.position.set(index === 0 ? -0.91 : 0.91, 0.48, 0.4);
        shared.dummy.scale.set(0.07, 0.18, 1.7);
        shared.dummy.updateMatrix();
        lowerPanels.setMatrixAt(index, shared.dummy.matrix);
      }
      lowerPanels.instanceMatrix.needsUpdate = true;
      this.root.add(lowerPanels);
    } else {
      const vents = new THREE.InstancedMesh(shared.unitGeometry, shared.supercarAccent, 4);
      for (let index = 0; index < 4; index++) {
        shared.dummy.position.set(index % 2 === 0 ? -0.25 : 0.25, 0.83, index < 2 ? -1.34 : -0.86);
        shared.dummy.scale.set(0.055, 0.025, 0.31);
        shared.dummy.updateMatrix();
        vents.setMatrixAt(index, shared.dummy.matrix);
      }
      vents.instanceMatrix.needsUpdate = true;
      this.root.add(vents);
    }
  }

  private buildBike(color: number): void {
    const superbike = this.bikeModel === 'APEX R1';
    const bodyMaterial = this.getBikeBodyMaterial(color);
    const fairing = new THREE.Mesh(shared.bikeFairingGeometry, bodyMaterial);
    fairing.position.set(0, superbike ? 0.96 : 0.91, -0.3);
    fairing.rotation.x = -Math.PI / 2;
    fairing.scale.setScalar(superbike ? 1 : 0.86);
    const tank = new THREE.Mesh(shared.bikeTankGeometry, bodyMaterial);
    tank.position.set(0, 1.14, 0.18);
    tank.scale.set(superbike ? 0.34 : 0.37, superbike ? 0.25 : 0.28, superbike ? 0.43 : 0.46);
    const seat = new THREE.Mesh(shared.bikeSeatGeometry, shared.bikeSeatMaterial);
    seat.position.set(0, 0.91, 0.72);
    const engine = new THREE.Mesh(shared.bikeEngineGeometry, shared.bikeFrameMaterial);
    engine.position.set(0, 0.62, 0.23);
    this.root.add(fairing, tank, seat, engine);

    const windscreen = new THREE.Mesh(shared.bikeWindshieldGeometry, shared.bikeGlassMaterial);
    windscreen.position.set(0, superbike ? 1.27 : 1.2, -0.65);
    windscreen.scale.set(0.29, superbike ? 0.31 : 0.21, 0.12);
    this.root.add(windscreen);
    const rearCowl = new THREE.Mesh(shared.bikeWindshieldGeometry, bodyMaterial);
    rearCowl.position.set(0, 1.03, 1.02);
    rearCowl.scale.set(0.25, 0.17, 0.42);
    this.root.add(rearCowl);

    const sideFairings = new THREE.InstancedMesh(shared.unitGeometry, bodyMaterial, 2);
    for (let index = 0; index < 2; index++) {
      shared.dummy.position.set(index === 0 ? -0.31 : 0.31, 0.84, -0.25);
      shared.dummy.rotation.set(0, 0, index === 0 ? -0.12 : 0.12);
      shared.dummy.scale.set(0.18, superbike ? 0.38 : 0.29, superbike ? 0.74 : 0.58);
      shared.dummy.updateMatrix();
      sideFairings.setMatrixAt(index, shared.dummy.matrix);
    }
    sideFairings.instanceMatrix.needsUpdate = true;
    this.root.add(sideFairings);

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

      const brakeAssembly = new THREE.Mesh(shared.bikeBrakeAssemblyGeometry, shared.bikeMetalMaterial);
      brakeAssembly.position.x = 0.11;
      wheel.add(brakeAssembly);
      if (z < 0) frontAssembly.add(wheel);
      else this.root.add(wheel);
      this.wheels.push(wheel);
    }

    const exhausts = new THREE.InstancedMesh(shared.bikeExhaustGeometry, shared.bikeMetalMaterial, 2);
    for (let index = 0; index < 2; index++) {
      shared.dummy.position.set(index === 0 ? -0.29 : 0.29, 0.55, 0.84);
      shared.dummy.rotation.set(Math.PI / 2, 0, 0);
      shared.dummy.scale.set(0.8, 1, 0.8);
      shared.dummy.updateMatrix();
      exhausts.setMatrixAt(index, shared.dummy.matrix);
    }
    exhausts.instanceMatrix.needsUpdate = true;
    this.root.add(exhausts);

    const mirrorsAndPegs = new THREE.InstancedMesh(shared.unitGeometry, shared.bikeMetalMaterial, 4);
    for (let index = 0; index < 4; index++) {
      if (index < 2) {
        shared.dummy.position.set(index === 0 ? -0.35 : 0.35, 1.28, -0.43);
        shared.dummy.rotation.set(0.18, 0, index === 0 ? -0.2 : 0.2);
        shared.dummy.scale.set(0.035, 0.31, 0.035);
      } else {
        shared.dummy.position.set(index === 2 ? -0.42 : 0.42, 0.52, 0.48);
        shared.dummy.rotation.set(0, 0, 0);
        shared.dummy.scale.set(0.22, 0.045, 0.08);
      }
      shared.dummy.updateMatrix();
      mirrorsAndPegs.setMatrixAt(index, shared.dummy.matrix);
    }
    mirrorsAndPegs.instanceMatrix.needsUpdate = true;
    this.root.add(mirrorsAndPegs);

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
    if (this.supercarModel === 'BUGATTI CHIRON') {
      const activeWing = new THREE.Group();
      activeWing.position.set(0, 0.88, 1.82);
      const blade = new THREE.Mesh(shared.wingGeometry, shared.supercarAccent);
      blade.position.set(0, 0.2, 0.12);
      blade.scale.set(1.12, 1, 0.82);
      activeWing.add(blade);
      const supports = new THREE.InstancedMesh(shared.unitGeometry, shared.bumperMaterial, 2);
      for (let index = 0; index < 2; index++) {
        shared.dummy.position.set(index === 0 ? -0.5 : 0.5, 0.08, 0);
        shared.dummy.scale.set(0.055, 0.27, 0.07);
        shared.dummy.updateMatrix();
        supports.setMatrixAt(index, shared.dummy.matrix);
      }
      supports.instanceMatrix.needsUpdate = true;
      activeWing.add(supports);
      this.root.add(activeWing);
      this.activeRearWing = activeWing;
      return;
    }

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

  private updateActiveRearWing(deltaTime: number): void {
    if (!this.activeRearWing) return;
    const deployment = THREE.MathUtils.clamp((Math.abs(this.speed) - 12) / 25, 0, 1);
    this.activeRearWing.position.y = THREE.MathUtils.damp(
      this.activeRearWing.position.y,
      0.88 + deployment * 0.4,
      5,
      deltaTime,
    );
    this.activeRearWing.rotation.x = THREE.MathUtils.damp(
      this.activeRearWing.rotation.x,
      -deployment * 0.14,
      5,
      deltaTime,
    );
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
    if (this.type === 'bike') {
      for (const wheel of this.wheels) wheel.rotation.x = this.wheelRotation;
      this.root.rotation.z = THREE.MathUtils.damp(this.root.rotation.z, this.bikeLean, 7, deltaTime);
      if (this.bikeFrontAssembly) {
        this.bikeFrontAssembly.rotation.x = this.bikeWheelie;
        this.bikeFrontAssembly.rotation.y = this.bikeSteer;
      }
      return;
    }
    const dummy = shared.dummy;
    let instance = 0;
    for (const x of [-0.99, 0.99]) {
      for (const z of [-1.4, 1.4]) {
        dummy.position.set(x, 0.34, z);
        dummy.rotation.set(this.wheelRotation, 0, Math.PI / 2);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        this.wheelTires?.setMatrixAt(instance, dummy.matrix);
        dummy.position.x += x < 0 ? -0.13 : 0.13;
        dummy.updateMatrix();
        this.wheelRims.setMatrixAt(instance++, dummy.matrix);
      }
    }
    if (this.wheelTires) this.wheelTires.instanceMatrix.needsUpdate = true;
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

  private getBodyMaterial(color: number): THREE.MeshPhysicalMaterial {
    let material = shared.bodyMaterials.get(color);
    if (!material) {
      material = new THREE.MeshPhysicalMaterial({
        color,
        roughness: 0.2,
        metalness: 0.6,
        envMapIntensity: 0.95,
        clearcoat: 0.76,
        clearcoatRoughness: 0.18,
      });
      shared.bodyMaterials.set(color, material);
    }
    return material;
  }

  private setBodyColor(color: number): void {
    const previousMaterial = this.vehicleBodyMaterial;
    if (!previousMaterial) return;
    const nextMaterial = this.type === 'supercar'
      ? this.getSupercarBodyMaterial(color)
      : this.getBodyMaterial(color);
    if (previousMaterial === nextMaterial) return;
    this.root.traverse((object) => {
      if (object instanceof THREE.Mesh && object.material === previousMaterial) {
        object.material = nextMaterial;
      }
    });
    this.vehicleBodyMaterial = nextMaterial;
  }

  private getSupercarBodyMaterial(color: number): THREE.MeshPhysicalMaterial {
    let material = shared.supercarBodyMaterials.get(color);
    if (!material) {
      material = new THREE.MeshPhysicalMaterial({
        color,
        roughness: 0.2,
        metalness: 0.6,
        envMapIntensity: 0.95,
        clearcoat: 0.88,
        clearcoatRoughness: 0.17,
      });
      shared.supercarBodyMaterials.set(color, material);
    }
    return material;
  }

  private getBikeBodyMaterial(color: number): THREE.MeshPhysicalMaterial {
    let material = shared.bikeBodyMaterials.get(color);
    if (!material) {
      material = new THREE.MeshPhysicalMaterial({
        color,
        roughness: 0.2,
        metalness: 0.6,
        clearcoat: 0.88,
        clearcoatRoughness: 0.17,
      });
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
