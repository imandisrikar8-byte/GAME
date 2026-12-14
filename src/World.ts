import * as THREE from 'three';
import { AirportDistrict } from './AirportDistrict';
import { BANK_CENTER_X, BANK_CENTER_Z } from './BankLayout';
import {
  CITY_GROUND_SIZE,
  CITY_LIMIT,
  EAST_DISTRICT_MAX_X,
  EAST_DISTRICT_MAX_Z,
  EAST_DISTRICT_MIN_X,
  EAST_DISTRICT_MIN_Z,
  EAST_DISTRICT_ROAD_CENTERS_X,
  EAST_DISTRICT_ROAD_CENTERS_Z,
  HIGHWAY_CENTERS,
  HIGHWAY_WIDTH,
  isHighwayCenter,
  ROAD_CENTER_LIMIT,
  ROAD_CENTERS,
  ROAD_SPACING,
  ROAD_SURFACE_TEXTURE_TILE_SIZE,
} from './CityLayout';
import { getMallFloorHeight } from './MallLayout';
import { MountainEvent, MountainInteraction, MountainZone } from './MountainZone';
import { isWithinWaterpark, overlapsWaterpark } from './WaterparkLayout';
import { CoastalZone } from './CoastalZone';
import { COASTAL_WATERLINE_Z, isCoastalWater } from './CoastalLayout';
import { MetroSystem } from './MetroSystem';
import { SUNNY_SIDE_LANDMARK_PLOTS, SunnySideLandmarks } from './SunnySideLandmarks';
import { PLAYABLE_COURTS } from './PlayableCourtLayout';
import { TwinCity, isTwinCityPosition, TWIN_CITY_HUD_NAME, TWIN_CITY_OFFSET_X } from './TwinCity';

type Collider = {
  x: number;
  z: number;
  halfX: number;
  halfZ: number;
  minY: number;
  maxY: number;
  queryStamp: number;
};

export type VehicleCollisionResult = {
  collided: boolean;
  normalX: number;
  normalZ: number;
  penetration: number;
};

type WindowTransform = {
  x: number;
  y: number;
  z: number;
  width: number;
  height: number;
  rotation: number;
};

type FlatBoxTransform = {
  x: number;
  y: number;
  z: number;
  width: number;
  height: number;
  depth: number;
  color?: number;
};

type PlaygroundBoxTransform = FlatBoxTransform & {
  rotationX?: number;
  rotationZ?: number;
};

type GroundRectangle = {
  x: number;
  z: number;
  width: number;
  depth: number;
  color?: number;
};

type ClubSparkle = {
  mesh: THREE.Mesh;
  velocity: THREE.Vector3;
  life: number;
};

type NightMaterial = {
  material: THREE.MeshLambertMaterial | THREE.MeshStandardMaterial;
  dayIntensity: number;
  nightIntensity: number;
};

type AtmosphereKeyframe = {
  seconds: number;
  skyColor: THREE.Color;
  fogColor: THREE.Color;
  sunColor: THREE.Color;
  hemisphereColor: THREE.Color;
  groundColor: THREE.Color;
  sunIntensity: number;
  hemisphereIntensity: number;
  fogNear: number;
  fogFar: number;
  sunAzimuth: number;
  sunElevation: number;
  nightFactor: number;
};

const DAY_NIGHT_CYCLE_SECONDS = 900;
const DAY_PHASE_SECONDS = 600;
const NIGHT_PHASE_SECONDS = 300;
const NIGHT_SEEK_DURATION_SECONDS = 10;
const RAIN_DROP_COUNT = 150;
const ATMOSPHERE_KEYFRAMES: AtmosphereKeyframe[] = [
  {
    seconds: 0,
    skyColor: new THREE.Color(0x7299b5),
    fogColor: new THREE.Color(0x476b84),
    sunColor: new THREE.Color(0xfff0cf),
    hemisphereColor: new THREE.Color(0xe1f6ff),
    groundColor: new THREE.Color(0x718264),
    sunIntensity: 1.55,
    hemisphereIntensity: 0.52,
    fogNear: 60,
    fogFar: 220,
    sunAzimuth: 0.8,
    sunElevation: 0.48,
    nightFactor: 0,
  },
  {
    seconds: 480,
    skyColor: new THREE.Color(0x7299b5),
    fogColor: new THREE.Color(0x476b84),
    sunColor: new THREE.Color(0xfff0cf),
    hemisphereColor: new THREE.Color(0xe1f6ff),
    groundColor: new THREE.Color(0x718264),
    sunIntensity: 1.7,
    hemisphereIntensity: 0.55,
    fogNear: 60,
    fogFar: 220,
    sunAzimuth: 1.7,
    sunElevation: 0.78,
    nightFactor: 0,
  },
  {
    seconds: 540,
    skyColor: new THREE.Color(0xf0a16c),
    fogColor: new THREE.Color(0x89584f),
    sunColor: new THREE.Color(0xff9a5c),
    hemisphereColor: new THREE.Color(0xffc49b),
    groundColor: new THREE.Color(0x8e514b),
    sunIntensity: 1.65,
    hemisphereIntensity: 0.55,
    fogNear: 60,
    fogFar: 220,
    sunAzimuth: 2.45,
    sunElevation: 0.16,
    nightFactor: 0,
  },
  {
    seconds: DAY_PHASE_SECONDS,
    skyColor: new THREE.Color(0x57445f),
    fogColor: new THREE.Color(0x503b51),
    sunColor: new THREE.Color(0xff8767),
    hemisphereColor: new THREE.Color(0xff9f88),
    groundColor: new THREE.Color(0x43304b),
    sunIntensity: 0.55,
    hemisphereIntensity: 0.38,
    fogNear: 55,
    fogFar: 200,
    sunAzimuth: 2.8,
    sunElevation: 0.02,
    nightFactor: 0.42,
  },
  {
    seconds: DAY_PHASE_SECONDS + 60,
    skyColor: new THREE.Color(0x11192e),
    fogColor: new THREE.Color(0x0b1325),
    sunColor: new THREE.Color(0x7197ff),
    hemisphereColor: new THREE.Color(0x91a9ff),
    groundColor: new THREE.Color(0x17233b),
    sunIntensity: 0.12,
    hemisphereIntensity: 0.28,
    fogNear: 45,
    fogFar: 190,
    sunAzimuth: 4.0,
    sunElevation: 0.22,
    nightFactor: 1,
  },
  {
    seconds: DAY_PHASE_SECONDS + 240,
    skyColor: new THREE.Color(0x11192e),
    fogColor: new THREE.Color(0x0b1325),
    sunColor: new THREE.Color(0x7197ff),
    hemisphereColor: new THREE.Color(0x91a9ff),
    groundColor: new THREE.Color(0x17233b),
    sunIntensity: 0.12,
    hemisphereIntensity: 0.28,
    fogNear: 45,
    fogFar: 190,
    sunAzimuth: 5.4,
    sunElevation: 0.28,
    nightFactor: 1,
  },
  {
    seconds: DAY_PHASE_SECONDS + NIGHT_PHASE_SECONDS - 30,
    skyColor: new THREE.Color(0xc27c78),
    fogColor: new THREE.Color(0x784f60),
    sunColor: new THREE.Color(0xff9c71),
    hemisphereColor: new THREE.Color(0xffb18d),
    groundColor: new THREE.Color(0x624358),
    sunIntensity: 0.7,
    hemisphereIntensity: 0.42,
    fogNear: 50,
    fogFar: 200,
    sunAzimuth: 5.8,
    sunElevation: 0.08,
    nightFactor: 0.45,
  },
];

export type HouseInteraction = {
  kind: 'rest' | 'fridge' | 'safehouse' | 'enter' | 'exit';
  name: string;
  action: string;
  destination?: THREE.Vector3;
};

export type ClubElevatorInteraction = {
  action: string;
  name: string;
};

type HouseInteractionPoint = HouseInteraction & {
  x: number;
  z: number;
  fridgeDoor?: THREE.Mesh;
};

type HouseRecord = {
  x: number;
  z: number;
  interior: THREE.Group;
  roof: THREE.Mesh;
  safehouse: boolean;
  interactions: HouseInteractionPoint[];
};

type BuildingPortal = {
  x: number;
  z: number;
  width: number;
  depth: number;
  name: string;
  interior: THREE.Group;
  marker: THREE.Group;
  interiorX: number;
  interiorZ: number;
  mansion: boolean;
};

const ROAD_WIDTH = 12;
const COLLISION_CELL_SIZE = 16;
const CLUB_X = 20;
const CLUB_Z = -20;
const CLUB_UPPER_FLOOR_Y = 4.2;
const CLUB_ELEVATOR_X = CLUB_X + 4.55;
const CLUB_ELEVATOR_Z = CLUB_Z - 2.4;
const BUILDING_CHUNK_SIZE = 160;
const BUILDING_CULL_DISTANCE = 150;
const ROAD_CULL_DISTANCE = 650;
const EAST_HOME_LOTS = [
  { x: 500, z: -380 },
  { x: 580, z: -300 },
  { x: 740, z: -380 },
  { x: 620, z: -260 },
  { x: 780, z: -220 },
  { x: 500, z: -100 },
  { x: 700, z: -100 },
  { x: 580, z: 20 },
  { x: 760, z: 140 },
  { x: 620, z: 220 },
  { x: 780, z: 300 },
  { x: 500, z: 340 },
];
const EAST_PARKS = [
  { x: 540, z: -180 },
  { x: 700, z: 60 },
  { x: 540, z: 300 },
];

function createFacadeTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Unable to create the procedural building facade texture.');

  context.fillStyle = '#e7e5df';
  context.fillRect(0, 0, canvas.width, canvas.height);
  for (let row = 0; row < 8; row++) {
    for (let column = 0; column < 4; column++) {
      const shade = 224 + (row * 7 + column * 11) % 18;
      context.fillStyle = `rgb(${shade}, ${shade}, ${shade - 4})`;
      context.fillRect(column * 64 + 2, row * 32 + 2, 60, 28);
    }
  }
  context.strokeStyle = 'rgba(58, 72, 81, 0.28)';
  context.lineWidth = 2;
  for (let x = 0; x <= 256; x += 64) {
    context.beginPath();
    context.moveTo(x, 0);
    context.lineTo(x, 256);
    context.stroke();
  }
  for (let y = 0; y <= 256; y += 32) {
    context.beginPath();
    context.moveTo(0, y);
    context.lineTo(256, y);
    context.stroke();
  }
  context.fillStyle = 'rgba(49, 62, 70, 0.3)';
  for (let row = 0; row < 8; row++) {
    for (let column = 0; column < 4; column++) {
      context.fillRect(column * 64 + 5, row * 32 + 5, 2, 2);
    }
  }
  context.globalAlpha = 0.075;
  for (let speckle = 0; speckle < 900; speckle++) {
    const shade = Math.random() < 0.5 ? '#53636a' : '#ffffff';
    context.fillStyle = shade;
    context.fillRect(Math.random() * 256, Math.random() * 256, 1, 1);
  }
  context.globalAlpha = 1;
    const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(2, 2);
  return texture;
}

function createSurfaceDetailTexture(base: number, spread: number, seed: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Unable to create the procedural surface detail texture.');
  const image = context.createImageData(canvas.width, canvas.height);
  let state = seed >>> 0;
  for (let index = 0; index < image.data.length; index += 4) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    const noise = ((state >>> 16) / 65535 - 0.5) * spread;
    const value = THREE.MathUtils.clamp(base + noise, 0, 255);
    image.data[index] = value;
    image.data[index + 1] = value;
    image.data[index + 2] = value;
    image.data[index + 3] = 255;
  }
  context.putImageData(image, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.NoColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  return texture;
}

function createWindowGridTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Unable to create the procedural window texture.');

  context.fillStyle = '#263d4a';
  context.fillRect(0, 0, 128, 128);
  const glass = context.createLinearGradient(0, 0, 128, 128);
  glass.addColorStop(0, '#9ed3dd');
  glass.addColorStop(0.42, '#447487');
  glass.addColorStop(1, '#24475a');
  context.fillStyle = glass;
  context.fillRect(10, 10, 108, 108);
  context.fillStyle = 'rgba(224, 250, 250, 0.24)';
  context.beginPath();
  context.moveTo(15, 16);
  context.lineTo(70, 16);
  context.lineTo(42, 110);
  context.lineTo(15, 110);
  context.fill();
  context.fillStyle = '#243c49';
  context.fillRect(62, 10, 5, 108);
  context.fillRect(10, 62, 108, 5);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function createStorefrontSignTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Unable to create the procedural storefront sign texture.');

  context.fillStyle = '#142635';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.strokeStyle = '#55e8e4';
  context.lineWidth = 6;
  context.strokeRect(4, 4, canvas.width - 8, canvas.height - 8);
  context.shadowColor = '#40e9e8';
  context.shadowBlur = 16;
  context.fillStyle = '#f3ffff';
  context.font = '900 52px Arial, sans-serif';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText('NEON CITY', 256, 52);
  context.shadowBlur = 0;
  context.fillStyle = '#f5cb73';
  context.font = '700 19px Arial, sans-serif';
  context.fillText('MARKET  -  CAFE  -  RETAIL', 256, 98);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export class World {
  readonly scene = new THREE.Scene();
  private readonly sunLight = new THREE.DirectionalLight(0xfff0cf, 3.2);
  private readonly hemisphereLight = new THREE.HemisphereLight(0xe1f6ff, 0x718264, 2.1);
  private readonly sunDirection = new THREE.Vector3(-0.49, 0.81, 0.32).normalize();
  private readonly nightMaterials: NightMaterial[] = [];
  private readonly rivalAsphaltMaterials: THREE.MeshStandardMaterial[] = [];
  private readonly mountainZone: MountainZone;
  readonly coastalZone: CoastalZone;
  readonly airportDistrict: AirportDistrict;
  readonly metroSystem: MetroSystem;
  readonly sunnySideLandmarks: SunnySideLandmarks;
  readonly rivalLandmarks: SunnySideLandmarks;
  private readonly twinCity: TwinCity;
  private cycleElapsed = 0;
  private nightSeek: { start: number; elapsed: number; distance: number; target: number } | null = null;
  private manualTimeSeek = false;
  private nightFactor = 0;
  private autoRain = false;
  private rainOverride: boolean | null = null;
  private weatherTimer = 58;
  private rainApplied = false;
  private readonly rainGroup = new THREE.Group();
  private readonly rainPositions = new Float32Array(RAIN_DROP_COUNT * 6);
  private readonly rainHeights = new Float32Array(RAIN_DROP_COUNT);
  private readonly rainOffsets = new Float32Array(RAIN_DROP_COUNT * 2);
  private readonly rainGeometry = new THREE.BufferGeometry();
  private readonly rainMaterial = new THREE.LineBasicMaterial({
    color: 0x80eaff,
    transparent: true,
    opacity: 0.62,
    depthWrite: false,
    toneMapped: false,
  });
  private readonly wetRoadColor = new THREE.Color(0x8999ad);
  private readonly dryRoadColor = new THREE.Color(0xffffff);
  private readonly colliders: Collider[] = [];
  private readonly colliderGrid = new Map<number, Collider[]>();
  private collisionQueryStamp = 0;
  private readonly windowTransforms: WindowTransform[][] = [[], [], []];
  private readonly buildingTransforms: FlatBoxTransform[][] = [[], [], [], [], [], []];
  private readonly foundationTransforms: FlatBoxTransform[] = [];
  private readonly buildingDetailTransforms: FlatBoxTransform[] = [];
  private readonly buildingNeonTransforms: FlatBoxTransform[] = [];
  private readonly rooftopSpireTransforms: FlatBoxTransform[] = [];
  private readonly helipadTransforms: FlatBoxTransform[] = [];
  private readonly storefrontSigns: Array<WindowTransform & { color: number }> = [];
  private readonly buildingChunks: Array<{
    root: THREE.Group;
    x: number;
    z: number;
  }> = [];
  private readonly roadNetworkRoot = new THREE.Group();
  private readonly eastDistrictRoot = new THREE.Group();
  private readonly clubRoot = new THREE.Group();
  private readonly clubInteriorRoot = new THREE.Group();
  private readonly clubEffectsRoot = new THREE.Group();
  private readonly buildingMaterials: THREE.MeshStandardMaterial[];
  private readonly foundationMaterial = new THREE.MeshStandardMaterial({
    color: 0xaaa99f,
    roughness: 0.88,
    metalness: 0.04,
  });
  private readonly roadDetailMap = createSurfaceDetailTexture(220, 48, 0x9a6c45);
  private readonly roadSurfaceMap = this.createRoadTexture();
  private readonly asphaltMaterial = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: this.roadSurfaceMap,
    roughnessMap: this.roadDetailMap,
    roughness: 0.94,
    metalness: 0.03,
  });
  private readonly clubBoxGeometry = new THREE.BoxGeometry(1, 1, 1);
  private readonly flatBoxGeometry = new THREE.BoxGeometry(1, 1, 1);
  private readonly signGeometry = new THREE.PlaneGeometry(1, 1);
  private readonly facadeMaterial = new THREE.MeshStandardMaterial({
    map: createFacadeTexture(),
    roughness: 0.78,
    metalness: 0.08,
    emissive: 0x101b2c,
    emissiveIntensity: 0,
  });
  private readonly buildingDetailMaterial = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.68,
    metalness: 0.12,
    emissive: 0x123443,
    emissiveIntensity: 0,
  });
  private readonly buildingNeonMaterial = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    toneMapped: false,
  });
  private readonly storefrontSignMaterial = new THREE.MeshBasicMaterial({
    map: createStorefrontSignTexture(),
    toneMapped: false,
  });
  private readonly windowFacadeMaterial = new THREE.MeshStandardMaterial({
    map: createWindowGridTexture(),
    roughness: 0.15,
    metalness: 0.8,
    envMapIntensity: 0.9,
    emissive: 0x8c633a,
    emissiveIntensity: 0.12,
  });
  private readonly buildingDetailColors = [
    0x3c4b57,
    0xe0d4c0,
    0x29495a,
    0x59666c,
  ];
  private readonly parkBenchGeometry = new THREE.BoxGeometry(2.4, 0.18, 0.48);
  private readonly playgroundMetalMaterial = new THREE.MeshLambertMaterial({ color: 0x637b8a });
  private readonly playgroundSlideMaterial = new THREE.MeshLambertMaterial({
    color: 0x42c8e3,
    emissive: 0x116c83,
    emissiveIntensity: 0.2,
  });
  private readonly playgroundSeatMaterial = new THREE.MeshLambertMaterial({ color: 0xffc763 });
  private readonly parkPathMaterial = new THREE.MeshLambertMaterial({ color: 0xe2d6bb });
  private readonly parkGroundMaterial = new THREE.MeshLambertMaterial({ color: 0x79a76d });
  private readonly eastBenchMaterial = new THREE.MeshLambertMaterial({ color: 0x9b6946 });
  private readonly eastStreetlightMaterial = new THREE.MeshLambertMaterial({
    color: 0xffedbb,
    emissive: 0xffc763,
    emissiveIntensity: 0.42,
  });
  private readonly playgroundSwings: Array<{ x: number; z: number; phase: number }> = [];
  private playgroundSwingSeats: THREE.InstancedMesh | null = null;
  private playgroundSwingCables: THREE.InstancedMesh | null = null;
  private eastDistrictAnimationElapsed = 0;
  private readonly clubFloorMaterials: THREE.MeshLambertMaterial[] = [];
  private readonly clubSparkles: ClubSparkle[] = [];
  private clubAnimationTime = 0;
  private mountainStatus = '';
  private mountainStatusTimer = 0;
  private pendingMountainEvent: MountainEvent | null = null;
  private nextClubSparkle = 0;
  private readonly treeTrunkGeometry = new THREE.CylinderGeometry(0.28, 0.36, 2.5, 7);
  private readonly foliageGeometry = new THREE.ConeGeometry(1.35, 2.35, 8);
  private readonly treePlacements: Array<{ x: number; z: number }> = [];
  private readonly treeTrunkMaterial = new THREE.MeshLambertMaterial({ color: 0x8c5a3c });
  private readonly foliageMaterial = new THREE.MeshLambertMaterial({ color: 0xffffff });
  private readonly windowGeometry = new THREE.BoxGeometry(1, 1, 0.08);
  private readonly houses: HouseRecord[] = [];
  private readonly buildingPortals: BuildingPortal[] = [];
  private activeBuildingPortal: BuildingPortal | null = null;
  private nextInteriorIndex = 0;
  private readonly portalFrameMaterial = new THREE.MeshBasicMaterial({
    color: 0x55f4ee,
    toneMapped: false,
  });
  private readonly portalFrameGeometry = new THREE.BoxGeometry(1, 1, 1);
  private readonly villeMaterials = {
    wall: new THREE.MeshLambertMaterial({
      color: 0xe9dfca,
      emissive: 0x30271c,
      emissiveIntensity: 0,
    }),
    trim: new THREE.MeshLambertMaterial({
      color: 0x8c684b,
      emissive: 0x33231a,
      emissiveIntensity: 0,
    }),
    gate: new THREE.MeshLambertMaterial({ color: 0x3c4650 }),
    drive: new THREE.MeshLambertMaterial({ color: 0x9a9991 }),
    hedge: new THREE.MeshLambertMaterial({ color: 0x3b7955 }),
    water: new THREE.MeshLambertMaterial({
      color: 0x4bd4e4,
      emissive: 0x168ca9,
      emissiveIntensity: 0.4,
      transparent: true,
      opacity: 0.82,
    }),
    sign: new THREE.MeshBasicMaterial({ color: 0x54f5ec, toneMapped: false }),
  };
  private safehouse: HouseRecord | null = null;
  private safehouseClaimed = false;
  private readonly houseMaterials = [
    new THREE.MeshLambertMaterial({ color: 0xf1dfc7 }),
    new THREE.MeshLambertMaterial({ color: 0xb9c9d2 }),
    new THREE.MeshLambertMaterial({ color: 0xe7b89a }),
    new THREE.MeshLambertMaterial({ color: 0xe4d6bb }),
    new THREE.MeshLambertMaterial({ color: 0x9eb7a2 }),
    new THREE.MeshLambertMaterial({ color: 0xe8c785 }),
  ];
  private readonly interiorMaterials = {
    wall: new THREE.MeshLambertMaterial({ color: 0xe9e3d5 }),
    wood: new THREE.MeshLambertMaterial({ color: 0x785442 }),
    darkWood: new THREE.MeshLambertMaterial({ color: 0x423e42 }),
    fabric: new THREE.MeshLambertMaterial({ color: 0x4c8791 }),
    fabricAlt: new THREE.MeshLambertMaterial({ color: 0xc36d5f }),
    rug: new THREE.MeshLambertMaterial({ color: 0xd9b878 }),
    metal: new THREE.MeshLambertMaterial({ color: 0x73808a }),
    appliance: new THREE.MeshLambertMaterial({ color: 0xc7d0cf }),
    screen: new THREE.MeshBasicMaterial({ color: 0x49d9e8, toneMapped: false }),
    light: new THREE.MeshLambertMaterial({ color: 0xffe6a8, emissive: 0xffc763, emissiveIntensity: 0.8 }),
    bed: new THREE.MeshLambertMaterial({ color: 0x7383b0 }),
    white: new THREE.MeshLambertMaterial({ color: 0xf2eee3 }),
  };
  private interiorCullDistance = 85;
  private skyMaterial: THREE.ShaderMaterial | null = null;
  private skyDome: THREE.Mesh | null = null;
  private skyEnvironmentTarget: THREE.WebGLRenderTarget | null = null;

  constructor() {
    this.scene.background = new THREE.Color(0xf0a16c);
    this.scene.fog = new THREE.FogExp2(0x89584f, 1.5 / 220);
    this.buildingMaterials = [
      0xe7b89a, 0xf0d4a9, 0xc3d1c9, 0xd4b2a1, 0xf1dfc7, 0xb7c7d7,
    ].map((color) => new THREE.MeshStandardMaterial({
      color,
      roughness: 0.76,
      metalness: 0.06,
    }));
    this.registerNightMaterial(this.facadeMaterial, 0, 0.18);
    this.registerNightMaterial(this.buildingDetailMaterial, 0, 0.48);
    this.registerNightMaterial(this.windowFacadeMaterial, 0.12, 1.15);
    this.registerNightMaterial(this.villeMaterials.wall, 0, 0.12);
    this.registerNightMaterial(this.villeMaterials.trim, 0, 0.22);
    for (const material of this.houseMaterials) {
      material.emissive.copy(material.color).multiplyScalar(0.18);
      this.registerNightMaterial(material, 0, 0.2);
    }

    this.addLighting();
    this.buildGround();
    this.roadNetworkRoot.name = 'main-city-road-network';
    this.scene.add(this.roadNetworkRoot);
    this.buildRoads();
    this.buildBuildingsAndParks();
    this.buildHouses();
    this.buildVilleDistrict();
    this.buildStreetlights();
    this.buildEastDistrict();
    this.addWindows();
    this.twinCity = new TwinCity(
      this.scene,
      this.roadNetworkRoot,
      this.buildingChunks,
      this.eastDistrictRoot,
      this.buildingTransforms,
      (x, z, halfX, halfZ) => this.addCollider(x, z, halfX, halfZ),
      (source, clone) => this.registerNightMaterialClone(source, clone),
    );
    this.mountainZone = new MountainZone(this.scene);
    this.coastalZone = new CoastalZone(this.scene);
    this.airportDistrict = new AirportDistrict(
      this.scene,
      (x, z, halfX, halfZ, minY, maxY) => this.addCollider(x, z, halfX, halfZ, minY, maxY),
      (x, z) => this.mountainZone.getGroundHeight(x, z),
      (position, deltaX, deltaZ, yaw, halfWidth, halfLength, result, blockWater) => {
        this.resolveVehicleMovement(position, deltaX, deltaZ, yaw, halfWidth, halfLength, result, blockWater);
      },
    );
    this.metroSystem = new MetroSystem(
      this.scene,
      (x, z, halfX, halfZ, minY, maxY) => this.addCollider(x, z, halfX, halfZ, minY, maxY),
    );
    this.sunnySideLandmarks = new SunnySideLandmarks(
      this.scene,
      (x, z, halfX, halfZ) => this.addCollider(x, z, halfX, halfZ),
    );
    this.rivalLandmarks = new SunnySideLandmarks(
      this.scene,
      (x, z, halfX, halfZ) => this.addCollider(x, z, halfX, halfZ),
      TWIN_CITY_OFFSET_X,
      true,
    );
    this.createRainEffect();
  }

  isInsideClub(position: THREE.Vector3): boolean {
    return position.x > CLUB_X - 6.75
      && position.x < CLUB_X + 6.75
      && position.z > CLUB_Z - 6.75
      && position.z < CLUB_Z + 6.75;
  }

  getClubElevatorInteraction(position: THREE.Vector3): ClubElevatorInteraction | null {
    if (!this.isInsideClub(position)) return null;
    const dx = position.x - CLUB_ELEVATOR_X;
    const dz = position.z - CLUB_ELEVATOR_Z;
    if (dx * dx + dz * dz > 2.2 * 2.2) return null;
    const upstairs = position.y > CLUB_UPPER_FLOOR_Y / 2;
    return {
      action: upstairs ? 'RIDE TO FLOOR 1' : 'RIDE TO VIP FLOOR',
      name: 'NEON CLUB LIFT',
    };
  }

  useClubElevator(position: THREE.Vector3): THREE.Vector3 | null {
    const interaction = this.getClubElevatorInteraction(position);
    if (!interaction) return null;
    const floorY = interaction.action === 'RIDE TO VIP FLOOR' ? CLUB_UPPER_FLOOR_Y : 0;
    return new THREE.Vector3(CLUB_ELEVATOR_X, floorY, CLUB_ELEVATOR_Z);
  }

  get isNeonNight(): boolean {
    return this.nightFactor >= 0.65;
  }

  get isRaining(): boolean {
    return this.rainOverride ?? this.autoRain;
  }

  advanceTimeOfDay(): void {
    const label = this.timeOfDayLabel;
    const target = label === 'DAY' ? 550
      : label === 'GOLDEN SUNSET' ? 690
        : label === 'MIDNIGHT NEON' ? 850
          : 0;
    const distance = (target - this.cycleElapsed + DAY_NIGHT_CYCLE_SECONDS)
      % DAY_NIGHT_CYCLE_SECONDS;
    if (distance > 0) {
      this.manualTimeSeek = true;
      this.nightSeek = {
        start: this.cycleElapsed,
        elapsed: 0,
        distance,
        target,
      };
    }
  }

  toggleRain(): void {
    this.rainOverride = !this.isRaining;
  }

  transitionToNight(): void {
    const nightPhaseInProgress = this.cycleElapsed >= DAY_PHASE_SECONDS
      && this.cycleElapsed < DAY_PHASE_SECONDS + NIGHT_PHASE_SECONDS - 60;
    if (this.isNeonNight || nightPhaseInProgress) return;
    const distance = (DAY_PHASE_SECONDS - this.cycleElapsed + DAY_NIGHT_CYCLE_SECONDS)
      % DAY_NIGHT_CYCLE_SECONDS;
    if (distance === 0) return;
    this.manualTimeSeek = false;
    this.nightSeek = { start: this.cycleElapsed, elapsed: 0, distance, target: DAY_PHASE_SECONDS };
  }

  get timeOfDayLabel(): string {
    const time = this.manualTimeSeek && this.nightSeek ? this.nightSeek.target : this.cycleElapsed;
    if (time < 540) return 'DAY';
    if (time < DAY_PHASE_SECONDS + 60) return 'GOLDEN SUNSET';
    if (time < DAY_PHASE_SECONDS + NIGHT_PHASE_SECONDS - 60) return 'MIDNIGHT NEON';
    return 'DAWN';
  }

  isNearClubBar(position: THREE.Vector3): boolean {
    if (!this.isInsideClub(position)) return false;
    const dx = position.x - CLUB_X;
    const dz = position.z - (CLUB_Z - 2.5);
    return dx * dx + dz * dz <= 4.1 * 4.1;
  }

  getHouseInteraction(position: THREE.Vector3): HouseInteraction | null {
    const portalInteraction = this.findBuildingPortalInteraction(position);
    if (portalInteraction) {
      return {
        kind: portalInteraction.inside ? 'exit' : 'enter',
        name: portalInteraction.portal.name,
        action: portalInteraction.inside ? 'EXIT BUILDING' : 'ENTER BUILDING',
      };
    }
    const point = this.findHouseInteraction(position);
    if (!point) return null;
    return {
      kind: point.kind,
      name: point.name,
      action: point.kind === 'safehouse' && this.safehouseClaimed
        ? 'SPAWN SAVED · H TO RETURN'
        : point.action,
      destination: point.destination,
    };
  }

  useHouseInteraction(position: THREE.Vector3): HouseInteraction | null {
    const portalInteraction = this.findBuildingPortalInteraction(position);
    if (portalInteraction) {
      const { portal, inside } = portalInteraction;
      if (inside) {
        this.activeBuildingPortal = null;
        return {
          kind: 'exit',
          name: portal.name,
          action: 'EXIT BUILDING',
          destination: new THREE.Vector3(portal.x, 0, portal.z + portal.depth / 2 + 2.3),
        };
      }
      this.activeBuildingPortal = portal;
      return {
        kind: 'enter',
        name: portal.name,
        action: 'ENTER BUILDING',
        destination: new THREE.Vector3(portal.interiorX, 0, portal.interiorZ + (portal.mansion ? 8.5 : 5.2)),
      };
    }
    const point = this.findHouseInteraction(position);
    if (!point) return null;
    if (point.kind === 'enter' || point.kind === 'exit') {
      return {
        kind: point.kind,
        name: point.name,
        action: point.action,
        destination: point.destination,
      };
    }
    if (point.kind === 'fridge' && point.fridgeDoor) {
      point.fridgeDoor.rotation.y = Math.abs(point.fridgeDoor.rotation.y) > 0.1 ? 0 : -1.18;
    } else if (point.kind === 'safehouse') {
      this.safehouseClaimed = true;
    }
    return this.getHouseInteraction(position);
  }

  get isSafehouseClaimed(): boolean {
    return this.safehouseClaimed;
  }

  getSafehouseSpawn(target: THREE.Vector3): THREE.Vector3 | null {
    if (!this.safehouseClaimed || !this.safehouse) return null;
    return target.set(this.safehouse.x, 0, this.safehouse.z + 4.2);
  }

  getPlayerFloorHeight(position: THREE.Vector3, maximumY: number): number | null {
    const metroFloor = this.metroSystem.getFloorHeight(position, maximumY);
    if (metroFloor !== null) return metroFloor;
    if (isCoastalWater(position.x, position.z)) {
      return this.coastalZone.getWaterHeight(position.x, position.z);
    }
    const airportFloor = this.airportDistrict.getFloorHeight(position, maximumY);
    if (airportFloor !== null) return airportFloor;
    const mallFloor = getMallFloorHeight(position.x, position.z, maximumY);
    const x = Math.abs(position.x - CLUB_X);
    const z = Math.abs(position.z - CLUB_Z);
    const onClubBalcony = x <= 6.35 && z <= 6.35 && !(x < 2.7 && z < 2.7);
    if (onClubBalcony && maximumY >= CLUB_UPPER_FLOOR_Y) return CLUB_UPPER_FLOOR_Y;
    if (mallFloor !== null) return mallFloor;
    return this.mountainZone.getGroundHeight(position.x, position.z);
  }

  getGroundHeight(x: number, z: number): number | null {
    return this.mountainZone.getGroundHeight(x, z);
  }

  getMountainRampLaunch(position: THREE.Vector3, forward: THREE.Vector3): boolean {
    return this.sunnySideLandmarks.getRampLaunch(position, forward)
      || this.rivalLandmarks.getRampLaunch(position, forward)
      || this.twinCity.isOnBridgeBoostPad(position, forward)
      || this.mountainZone.getRampLaunch(position.x, position.z, forward.x, forward.z) !== null;
  }

  getMountainInteraction(position: THREE.Vector3): MountainInteraction | null {
    return this.mountainZone.getInteraction(position);
  }

  useMountainInteraction(position: THREE.Vector3): MountainEvent | null {
    const event = this.mountainZone.interact(position);
    if (event) {
      this.mountainStatus = event.message;
      this.mountainStatusTimer = 4;
    }
    return event;
  }

  get mountainStatusLabel(): string {
    return this.mountainZone.hudStatus || (this.mountainStatusTimer > 0 ? this.mountainStatus : '');
  }

  consumeMountainEvent(): MountainEvent | null {
    const event = this.pendingMountainEvent;
    this.pendingMountainEvent = null;
    return event;
  }

  getDistrictName(position: THREE.Vector3): string {
    if (isTwinCityPosition(position)) return TWIN_CITY_HUD_NAME;
    return this.metroSystem.getDistrictName(position.x, position.z)
      ?? this.airportDistrict.getDistrictName(position.x, position.z)
      ?? this.coastalZone.getDistrictName(position.x, position.z)
      ?? this.mountainZone.getDistrictName(position.x, position.z)
      ?? 'SUNNY SIDE DISTRICT';
  }

  isInCoastalWater(position: THREE.Vector3): boolean {
    return this.coastalZone.isWater(position.x, position.z);
  }

  isAtMountainElevation(position: THREE.Vector3): boolean {
    return this.mountainZone.isAtElevation(position.x, position.z);
  }

  addStaticCollider(x: number, z: number, halfX: number, halfZ: number): void {
    this.addCollider(x, z, halfX, halfZ);
  }

  initializeAtmosphere(renderer: THREE.WebGLRenderer): void {
    this.cycleElapsed = 0;
    this.updateAtmosphere();
    this.createSkyDome(renderer);
  }

  private createSkyDome(renderer: THREE.WebGLRenderer): void {
    const shader = {
      vertexShader: `
        varying vec3 vSkyDirection;
        void main() {
          vSkyDirection = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 skyColor;
        uniform vec3 sunColor;
        uniform vec3 sunDirection;
        uniform float nightFactor;
        varying vec3 vSkyDirection;
        void main() {
          vec3 direction = normalize(vSkyDirection);
          float height = max(direction.y, 0.0);
          vec3 horizon = mix(skyColor, sunColor, 0.24 * (1.0 - nightFactor));
          vec3 zenith = mix(skyColor * 0.55, vec3(0.10, 0.27, 0.49), 0.62 * (1.0 - nightFactor));
          vec3 color = mix(horizon, zenith, smoothstep(0.0, 0.86, height));
          color = mix(color, horizon, pow(1.0 - height, 3.0) * 0.12);
          float sunAmount = max(dot(direction, normalize(sunDirection)), 0.0);
          color += sunColor * (pow(sunAmount, 260.0) * (1.0 - nightFactor)
            + pow(sunAmount, 18.0) * 0.12 * (1.0 - nightFactor));
          gl_FragColor = vec4(color, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    };
    const uniforms = {
      skyColor: { value: new THREE.Color(0x7299b5) },
      sunColor: { value: new THREE.Color(0xfff0cf) },
      sunDirection: { value: this.sunDirection.clone() },
      nightFactor: { value: 0 },
    };
    this.skyMaterial = new THREE.ShaderMaterial({
      uniforms,
      vertexShader: shader.vertexShader,
      fragmentShader: shader.fragmentShader,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      toneMapped: false,
    });

    const sky = new THREE.Mesh(new THREE.SphereGeometry(280, 32, 16), this.skyMaterial);
    sky.name = 'procedural-gradient-sky';
    sky.frustumCulled = false;
    sky.renderOrder = -1000;
    this.skyDome = sky;
    this.scene.add(sky);

    const environmentScene = new THREE.Scene();
    const environmentSky = new THREE.Mesh(
      new THREE.SphereGeometry(100, 32, 16),
      this.skyMaterial.clone(),
    );
    environmentScene.add(environmentSky);
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    this.skyEnvironmentTarget = pmremGenerator.fromScene(environmentScene, 0.04, 0.1, 1000);
    this.scene.environment = this.skyEnvironmentTarget.texture;
    this.scene.environmentIntensity = 0.72;
    environmentSky.geometry.dispose();
    (environmentSky.material as THREE.Material).dispose();
    pmremGenerator.dispose();
  }

  private updateAtmosphere(): void {
    let keyframeIndex = 0;
    while (
      keyframeIndex < ATMOSPHERE_KEYFRAMES.length - 1
      && this.cycleElapsed >= ATMOSPHERE_KEYFRAMES[keyframeIndex + 1].seconds
    ) {
      keyframeIndex++;
    }

    const current = ATMOSPHERE_KEYFRAMES[keyframeIndex];
    const next = ATMOSPHERE_KEYFRAMES[(keyframeIndex + 1) % ATMOSPHERE_KEYFRAMES.length];
    const endTime = next.seconds > current.seconds
      ? next.seconds
      : next.seconds + DAY_NIGHT_CYCLE_SECONDS;
    const progress = (this.cycleElapsed - current.seconds) / (endTime - current.seconds);
    const blend = THREE.MathUtils.smoothstep(progress, 0, 1);
    const lerp = (start: number, end: number): number => THREE.MathUtils.lerp(start, end, blend);
    const background = this.scene.background;
    if (!(background instanceof THREE.Color)) throw new Error('The city background must be a color.');
    background.lerpColors(current.skyColor, next.skyColor, blend);

    const fog = this.scene.fog;
    if (!(fog instanceof THREE.FogExp2)) throw new Error('The city atmosphere requires exponential fog.');
    fog.color.lerpColors(current.fogColor, next.fogColor, blend);
    fog.density = 1.5 / lerp(current.fogFar, next.fogFar);

    this.sunLight.color.lerpColors(current.sunColor, next.sunColor, blend);
    this.sunLight.intensity = lerp(current.sunIntensity, next.sunIntensity);
    this.sunLight.visible = true;
    const nextAzimuth = next.sunAzimuth + (next.seconds <= current.seconds ? Math.PI * 2 : 0);
    const azimuth = lerp(current.sunAzimuth, nextAzimuth);
    const elevation = lerp(current.sunElevation, next.sunElevation);
    this.sunDirection.set(
      Math.cos(azimuth) * Math.cos(elevation),
      Math.sin(elevation),
      Math.sin(azimuth) * Math.cos(elevation),
    ).normalize();
    this.sunLight.position.copy(this.sunDirection).multiplyScalar(110);

    this.hemisphereLight.color.lerpColors(current.hemisphereColor, next.hemisphereColor, blend);
    this.hemisphereLight.groundColor.lerpColors(current.groundColor, next.groundColor, blend);
    this.hemisphereLight.intensity = lerp(current.hemisphereIntensity, next.hemisphereIntensity);
    this.nightFactor = lerp(current.nightFactor, next.nightFactor);
    for (const entry of this.nightMaterials) {
      entry.material.emissiveIntensity = THREE.MathUtils.lerp(
        entry.dayIntensity,
        entry.nightIntensity,
        this.nightFactor,
      );
    }
    this.buildingNeonMaterial.color.setRGB(
      THREE.MathUtils.lerp(0.58, 1, this.nightFactor),
      THREE.MathUtils.lerp(0.64, 1, this.nightFactor),
      THREE.MathUtils.lerp(0.76, 1, this.nightFactor),
    );
    if (this.skyMaterial) {
      this.skyMaterial.uniforms.skyColor.value.copy(background);
      this.skyMaterial.uniforms.sunColor.value.copy(this.sunLight.color);
      this.skyMaterial.uniforms.sunDirection.value.copy(this.sunDirection);
      this.skyMaterial.uniforms.nightFactor.value = this.nightFactor;
    }
  }

  private registerNightMaterialClone(source: THREE.Material, clone: THREE.Material): void {
    if (source === this.asphaltMaterial && clone instanceof THREE.MeshStandardMaterial) {
      this.rivalAsphaltMaterials.push(clone);
    }
    if (!(clone instanceof THREE.MeshLambertMaterial)
      && !(clone instanceof THREE.MeshStandardMaterial)) return;
    const sourceEntry = this.nightMaterials.find((entry) => entry.material === source);
    if (sourceEntry) {
      this.registerNightMaterial(clone, sourceEntry.dayIntensity, sourceEntry.nightIntensity);
    }
  }

  private registerNightMaterial(
    material: THREE.MeshLambertMaterial | THREE.MeshStandardMaterial,
    dayIntensity: number,
    nightIntensity: number,
  ): void {
    this.nightMaterials.push({ material, dayIntensity, nightIntensity });
  }

  private createRainEffect(): void {
    for (let index = 0; index < RAIN_DROP_COUNT; index++) {
      this.rainHeights[index] = 8 + Math.random() * 24;
      this.rainOffsets[index * 2] = (Math.random() - 0.5) * 70;
      this.rainOffsets[index * 2 + 1] = (Math.random() - 0.5) * 70;
    }
    this.rainGeometry.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(this.rainPositions, 3).setUsage(THREE.DynamicDrawUsage),
    );
    this.rainGroup.name = 'neon-rain-particles';
    this.rainGroup.add(new THREE.LineSegments(this.rainGeometry, this.rainMaterial));
    this.rainGroup.visible = false;
    this.scene.add(this.rainGroup);
  }

  private updateWeather(deltaTime: number, playerPosition?: THREE.Vector3): void {
    if (this.rainOverride === null) {
      this.weatherTimer -= deltaTime;
      if (this.weatherTimer <= 0) {
        this.autoRain = !this.autoRain;
        this.weatherTimer = this.autoRain
          ? 24 + Math.random() * 28
          : 75 + Math.random() * 90;
      }
    }

    const raining = this.isRaining;
    if (raining !== this.rainApplied) {
      this.rainApplied = raining;
      this.rainGroup.visible = raining;
      this.asphaltMaterial.color.copy(raining ? this.wetRoadColor : this.dryRoadColor);
      this.asphaltMaterial.roughness = raining ? 0.24 : 0.94;
      this.asphaltMaterial.metalness = raining ? 0.22 : 0.03;
      for (const material of this.rivalAsphaltMaterials) {
        material.color.copy(raining ? this.wetRoadColor : this.dryRoadColor);
        material.roughness = raining ? 0.24 : 0.94;
        material.metalness = raining ? 0.22 : 0.03;
      }
    }
    if (!raining || !playerPosition) return;

    this.rainGroup.position.set(playerPosition.x, playerPosition.y, playerPosition.z);
    for (let index = 0; index < RAIN_DROP_COUNT; index++) {
      let height = this.rainHeights[index]! - deltaTime * 25;
      if (height <= 0) height = 10 + Math.random() * 24;
      this.rainHeights[index] = height;
      const offsetX = this.rainOffsets[index * 2]!;
      const offsetZ = this.rainOffsets[index * 2 + 1]!;
      const vertex = index * 6;
      this.rainPositions[vertex] = offsetX;
      this.rainPositions[vertex + 1] = height;
      this.rainPositions[vertex + 2] = offsetZ;
      this.rainPositions[vertex + 3] = offsetX - 0.17;
      this.rainPositions[vertex + 4] = height - 0.65;
      this.rainPositions[vertex + 5] = offsetZ + 0.08;
    }
    this.rainGeometry.attributes.position.needsUpdate = true;
  }

  setInteriorCullDistance(distance: number): void {
    this.interiorCullDistance = Math.max(0, distance);
  }


  update(deltaTime: number, playerPosition?: THREE.Vector3): void {
    const dt = Math.min(deltaTime, 0.05);
    this.sunnySideLandmarks.update(dt, playerPosition);
    this.rivalLandmarks.update(dt, playerPosition);
    this.mountainStatusTimer = Math.max(0, this.mountainStatusTimer - dt);
    this.updateWeather(deltaTime, playerPosition);
    if (deltaTime > 0) {
      if (this.nightSeek) {
        this.nightSeek.elapsed = Math.min(
          NIGHT_SEEK_DURATION_SECONDS,
          this.nightSeek.elapsed + deltaTime,
        );
        const progress = THREE.MathUtils.smoothstep(
          this.nightSeek.elapsed / NIGHT_SEEK_DURATION_SECONDS,
          0,
          1,
        );
        this.cycleElapsed = (
          this.nightSeek.start + this.nightSeek.distance * progress
        ) % DAY_NIGHT_CYCLE_SECONDS;
        if (this.nightSeek.elapsed >= NIGHT_SEEK_DURATION_SECONDS) {
          this.cycleElapsed = this.nightSeek.target;
          this.nightSeek = null;
          this.manualTimeSeek = false;
        }
      } else {
        this.cycleElapsed = (this.cycleElapsed + deltaTime) % DAY_NIGHT_CYCLE_SECONDS;
      }
      this.updateAtmosphere();
    }
    if (playerPosition) {
      this.sunLight.target.position.set(playerPosition.x, 0, playerPosition.z);
      this.sunLight.position.copy(playerPosition).addScaledVector(this.sunDirection, 110);
      this.skyDome?.position.set(playerPosition.x, playerPosition.y, playerPosition.z);
    }
    const mountainView = playerPosition
      ? this.mountainZone.isAtElevation(playerPosition.x, playerPosition.z)
      : false;
    const buildingCullDistance = mountainView ? 1720 : BUILDING_CULL_DISTANCE;
    if (playerPosition) {
      const event = this.mountainZone.update(dt, playerPosition);
      if (event) {
        this.pendingMountainEvent = event;
        this.mountainStatus = event.message;
        this.mountainStatusTimer = 4;
      }
      const fog = this.scene.fog;
      if (!(fog instanceof THREE.FogExp2)) throw new Error('The city atmosphere requires exponential fog.');
      if (mountainView) fog.density = Math.min(fog.density, 1.5 / 1500);
    }
    if (playerPosition) {
      this.twinCity.update(playerPosition);
      const roadDx = Math.max(-CITY_LIMIT - playerPosition.x, 0, playerPosition.x - CITY_LIMIT);
      const roadDz = Math.max(Math.abs(playerPosition.z) - CITY_LIMIT, 0);
      this.roadNetworkRoot.visible = roadDx * roadDx + roadDz * roadDz
        <= ROAD_CULL_DISTANCE * ROAD_CULL_DISTANCE;
      for (const chunk of this.buildingChunks) {
        const dx = Math.max(Math.abs(playerPosition.x - chunk.x) - BUILDING_CHUNK_SIZE / 2, 0);
        const dz = Math.max(Math.abs(playerPosition.z - chunk.z) - BUILDING_CHUNK_SIZE / 2, 0);
        const distanceSq = dx * dx + dz * dz;
        chunk.root.visible = distanceSq <= buildingCullDistance * buildingCullDistance;
      }
      for (const house of this.houses) {
        const dx = playerPosition.x - house.x;
        const dz = playerPosition.z - house.z;
        const distanceSq = dx * dx + dz * dz;
        house.interior.visible = distanceSq <= 35 * 35;
        house.roof.visible = !(Math.abs(dx) < 7.5 && Math.abs(dz) < 6.5);
      }
      for (const portal of this.buildingPortals) {
        const dx = playerPosition.x - portal.x;
        const dz = playerPosition.z - portal.z;
        portal.marker.visible = dx * dx + dz * dz <= 55 * 55;
        const interiorDx = playerPosition.x - portal.interiorX;
        const interiorDz = playerPosition.z - portal.interiorZ;
        portal.interior.visible = portal === this.activeBuildingPortal
          && interiorDx * interiorDx + interiorDz * interiorDz <= 38 * 38;
      }
      const districtDx = Math.max(
        EAST_DISTRICT_MIN_X - playerPosition.x,
        0,
        playerPosition.x - EAST_DISTRICT_MAX_X,
      );
      const districtDz = Math.max(
        EAST_DISTRICT_MIN_Z - playerPosition.z,
        0,
        playerPosition.z - EAST_DISTRICT_MAX_Z,
      );
      this.eastDistrictRoot.visible = districtDx * districtDx + districtDz * districtDz
        <= BUILDING_CULL_DISTANCE * BUILDING_CULL_DISTANCE;
    }
    if (this.eastDistrictRoot.visible) this.updatePlaygroundSwings(dt);
    for (const sparkle of this.clubSparkles) {
      if (sparkle.life <= 0) continue;
      sparkle.life = Math.max(0, sparkle.life - dt);
      sparkle.mesh.position.addScaledVector(sparkle.velocity, dt);
      sparkle.velocity.y -= 2.8 * dt;
      sparkle.mesh.visible = sparkle.life > 0;
      sparkle.mesh.scale.setScalar(Math.max(0.01, sparkle.life / 0.72));
    }
    if (playerPosition) {
      const dx = playerPosition.x - CLUB_X;
      const dz = playerPosition.z - CLUB_Z;
      const distanceSq = dx * dx + dz * dz;
      const interiorActive = distanceSq <= this.interiorCullDistance * this.interiorCullDistance;
      this.clubRoot.visible = distanceSq <= 160 * 160;
      this.clubInteriorRoot.visible = interiorActive;
      if (!interiorActive) return;
    }
    this.clubAnimationTime += dt;
    for (const material of this.clubFloorMaterials) {
      const hue = 0.78 + Math.sin(this.clubAnimationTime * 1.8) * 0.16;
      material.color.setHSL(hue, 0.88, 0.46);
      material.emissive.setHSL(hue, 0.95, 0.34);
      material.emissiveIntensity = 0.82 + Math.sin(this.clubAnimationTime * 4) * 0.22;
    }
  }

  spawnClubSparkles(position: THREE.Vector3): void {
    for (let i = 0; i < 12; i++) {
      const sparkle = this.clubSparkles[this.nextClubSparkle];
      this.nextClubSparkle = (this.nextClubSparkle + 1) % this.clubSparkles.length;
      sparkle.life = 0.72;
      sparkle.mesh.visible = true;
      sparkle.mesh.position.set(
        position.x + (Math.random() - 0.5) * 1.25,
        position.y + 0.75 + Math.random() * 1.15,
        position.z + (Math.random() - 0.5) * 1.25,
      );
      sparkle.velocity.set((Math.random() - 0.5) * 2.8, 1.8 + Math.random() * 2.4, (Math.random() - 0.5) * 2.8);
    }
  }

  resolveMovement(position: THREE.Vector3, deltaX: number, deltaZ: number, radius: number): void {
    const nextX = position.x + deltaX;
    if (!this.isBlocked(nextX, position.z, radius, position.y)) position.x = nextX;

    const nextZ = position.z + deltaZ;
    if (!this.isBlocked(position.x, nextZ, radius, position.y)) position.z = nextZ;
  }

  resolvePlayerVehicleCollision(
    position: THREE.Vector3,
    vehiclePosition: THREE.Vector3,
    yaw: number,
    halfWidth: number,
    halfLength: number,
    radius: number,
  ): boolean {
    const forwardX = -Math.sin(yaw);
    const forwardZ = -Math.cos(yaw);
    const rightX = -forwardZ;
    const rightZ = forwardX;
    const offsetX = position.x - vehiclePosition.x;
    const offsetZ = position.z - vehiclePosition.z;
    const localX = offsetX * rightX + offsetZ * rightZ;
    const localZ = offsetX * forwardX + offsetZ * forwardZ;
    const closestX = THREE.MathUtils.clamp(localX, -halfWidth, halfWidth);
    const closestZ = THREE.MathUtils.clamp(localZ, -halfLength, halfLength);
    let normalX = localX - closestX;
    let normalZ = localZ - closestZ;
    const distanceSq = normalX * normalX + normalZ * normalZ;

    if (distanceSq >= radius * radius) return false;
    if (distanceSq > 1e-8) {
      const distance = Math.sqrt(distanceSq);
      const correction = (radius - distance) / distance;
      normalX *= correction;
      normalZ *= correction;
    } else {
      const overlapX = halfWidth + radius - Math.abs(localX);
      const overlapZ = halfLength + radius - Math.abs(localZ);
      if (overlapX < overlapZ) {
        normalX = (localX < 0 ? -1 : 1) * overlapX;
        normalZ = 0;
      } else {
        normalX = 0;
        normalZ = (localZ < 0 ? -1 : 1) * overlapZ;
      }
    }

    position.x += rightX * normalX + forwardX * normalZ;
    position.z += rightZ * normalX + forwardZ * normalZ;
    return true;
  }

  resolveVehicleMovement(
    position: THREE.Vector3,
    deltaX: number,
    deltaZ: number,
    yaw: number,
    halfWidth: number,
    halfLength: number,
    result: VehicleCollisionResult,
    blockWater = true,
  ): void {
    result.collided = false;
    result.normalX = 0;
    result.normalZ = 0;
    result.penetration = 0;

    const distance = Math.hypot(deltaX, deltaZ);
    const steps = Math.max(1, Math.ceil(distance / 0.4));
    const stepX = deltaX / steps;
    const stepZ = deltaZ / steps;
    const forwardX = -Math.sin(yaw);
    const forwardZ = -Math.cos(yaw);
    const rightX = -forwardZ;
    const rightZ = forwardX;

    for (let step = 0; step < steps; step++) {
      const nextX = position.x + stepX;
      const nextZ = position.z + stepZ;
      const enteringOcean = blockWater
        && position.z < COASTAL_WATERLINE_Z
        && nextZ + halfLength >= COASTAL_WATERLINE_Z
        && Math.abs(nextX) <= 880 + halfWidth;
      if (enteringOcean) {
        result.collided = true;
        result.normalZ = -1;
        result.penetration = Math.max(result.penetration, nextZ + halfLength - COASTAL_WATERLINE_Z);
        continue;
      }
      position.x = nextX;
      position.z = nextZ;
      for (let attempt = 0; attempt < 4; attempt++) {
        if (!this.resolveVehiclePenetration(
          position,
          forwardX,
          forwardZ,
          rightX,
          rightZ,
          halfWidth,
          halfLength,
          result,
        )) break;
      }
    }
  }

  private isBlocked(x: number, z: number, radius: number, playerY: number): boolean {
    const minCellX = Math.floor((x - radius) / COLLISION_CELL_SIZE);
    const maxCellX = Math.floor((x + radius) / COLLISION_CELL_SIZE);
    const minCellZ = Math.floor((z - radius) / COLLISION_CELL_SIZE);
    const maxCellZ = Math.floor((z + radius) / COLLISION_CELL_SIZE);
    const stamp = ++this.collisionQueryStamp;
    for (let cellX = minCellX; cellX <= maxCellX; cellX++) {
      for (let cellZ = minCellZ; cellZ <= maxCellZ; cellZ++) {
        const bucket = this.colliderGrid.get(cellX * 10000 + cellZ);
        if (!bucket) continue;
        for (const collider of bucket) {
          if (collider.queryStamp === stamp) continue;
          collider.queryStamp = stamp;
          if (playerY >= collider.maxY || playerY + 2.1 <= collider.minY) continue;
          const closestX = THREE.MathUtils.clamp(x, collider.x - collider.halfX, collider.x + collider.halfX);
          const closestZ = THREE.MathUtils.clamp(z, collider.z - collider.halfZ, collider.z + collider.halfZ);
          const dx = x - closestX;
          const dz = z - closestZ;
          if (dx * dx + dz * dz < radius * radius) return true;
        }
      }
    }
    return false;
  }

  private resolveVehiclePenetration(
    position: THREE.Vector3,
    forwardX: number,
    forwardZ: number,
    rightX: number,
    rightZ: number,
    halfWidth: number,
    halfLength: number,
    result: VehicleCollisionResult,
  ): boolean {
    const extentX = Math.abs(forwardX) * halfLength + Math.abs(rightX) * halfWidth;
    const extentZ = Math.abs(forwardZ) * halfLength + Math.abs(rightZ) * halfWidth;
    const minCellX = Math.floor((position.x - extentX) / COLLISION_CELL_SIZE);
    const maxCellX = Math.floor((position.x + extentX) / COLLISION_CELL_SIZE);
    const minCellZ = Math.floor((position.z - extentZ) / COLLISION_CELL_SIZE);
    const maxCellZ = Math.floor((position.z + extentZ) / COLLISION_CELL_SIZE);
    const stamp = ++this.collisionQueryStamp;
    let smallestOverlap = Infinity;
    let normalX = 0;
    let normalZ = 0;

    for (let cellX = minCellX; cellX <= maxCellX; cellX++) {
      for (let cellZ = minCellZ; cellZ <= maxCellZ; cellZ++) {
        const bucket = this.colliderGrid.get(cellX * 10000 + cellZ);
        if (!bucket) continue;
        for (const collider of bucket) {
          if (collider.queryStamp === stamp) continue;
          collider.queryStamp = stamp;
          if (position.y >= collider.maxY || position.y + 1.8 <= collider.minY) continue;
          const centerX = position.x - collider.x;
          const centerZ = position.z - collider.z;
          const overlapX = this.getVehicleAxisOverlap(
            centerX, centerZ, 1, 0, collider, forwardX, forwardZ, rightX, rightZ, halfWidth, halfLength,
          );
          if (overlapX <= 0) continue;
          const overlapZ = this.getVehicleAxisOverlap(
            centerX, centerZ, 0, 1, collider, forwardX, forwardZ, rightX, rightZ, halfWidth, halfLength,
          );
          if (overlapZ <= 0) continue;
          const overlapForward = this.getVehicleAxisOverlap(
            centerX, centerZ, forwardX, forwardZ, collider, forwardX, forwardZ, rightX, rightZ, halfWidth, halfLength,
          );
          if (overlapForward <= 0) continue;
          const overlapRight = this.getVehicleAxisOverlap(
            centerX, centerZ, rightX, rightZ, collider, forwardX, forwardZ, rightX, rightZ, halfWidth, halfLength,
          );
          if (overlapRight <= 0) continue;

          if (overlapX < smallestOverlap) {
            smallestOverlap = overlapX;
            normalX = centerX < 0 ? -1 : 1;
            normalZ = 0;
          }
          if (overlapZ < smallestOverlap) {
            smallestOverlap = overlapZ;
            normalX = 0;
            normalZ = centerZ < 0 ? -1 : 1;
          }
          if (overlapForward < smallestOverlap) {
            smallestOverlap = overlapForward;
            const sign = centerX * forwardX + centerZ * forwardZ < 0 ? -1 : 1;
            normalX = forwardX * sign;
            normalZ = forwardZ * sign;
          }
          if (overlapRight < smallestOverlap) {
            smallestOverlap = overlapRight;
            const sign = centerX * rightX + centerZ * rightZ < 0 ? -1 : 1;
            normalX = rightX * sign;
            normalZ = rightZ * sign;
          }
        }
      }
    }

    if (!Number.isFinite(smallestOverlap)) return false;
    position.x += normalX * (smallestOverlap + 0.001);
    position.z += normalZ * (smallestOverlap + 0.001);
    result.collided = true;
    result.normalX = normalX;
    result.normalZ = normalZ;
    result.penetration = Math.max(result.penetration, smallestOverlap);
    return true;
  }

  private getVehicleAxisOverlap(
    centerX: number,
    centerZ: number,
    axisX: number,
    axisZ: number,
    collider: Collider,
    forwardX: number,
    forwardZ: number,
    rightX: number,
    rightZ: number,
    halfWidth: number,
    halfLength: number,
  ): number {
    const colliderRadius = collider.halfX * Math.abs(axisX) + collider.halfZ * Math.abs(axisZ);
    const vehicleRadius = halfLength * Math.abs(forwardX * axisX + forwardZ * axisZ)
      + halfWidth * Math.abs(rightX * axisX + rightZ * axisZ);
    return colliderRadius + vehicleRadius - Math.abs(centerX * axisX + centerZ * axisZ);
  }

  private addCollider(
    x: number,
    z: number,
    halfX: number,
    halfZ: number,
    minY = 0,
    maxY = Infinity,
  ): void {
    const collider: Collider = { x, z, halfX, halfZ, minY, maxY, queryStamp: 0 };
    this.colliders.push(collider);
    const minCellX = Math.floor((x - halfX) / COLLISION_CELL_SIZE);
    const maxCellX = Math.floor((x + halfX) / COLLISION_CELL_SIZE);
    const minCellZ = Math.floor((z - halfZ) / COLLISION_CELL_SIZE);
    const maxCellZ = Math.floor((z + halfZ) / COLLISION_CELL_SIZE);
    for (let cellX = minCellX; cellX <= maxCellX; cellX++) {
      for (let cellZ = minCellZ; cellZ <= maxCellZ; cellZ++) {
        const key = cellX * 10000 + cellZ;
        const bucket = this.colliderGrid.get(key);
        if (bucket) bucket.push(collider);
        else this.colliderGrid.set(key, [collider]);
      }
    }
  }

  private addLighting(): void {
    this.scene.add(this.hemisphereLight);
    this.sunLight.position.set(-65, 110, 50);
    this.sunLight.castShadow = false;
    this.sunLight.shadow.needsUpdate = true;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);
  }

  private createRoadTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Unable to create the road surface texture.');
    context.fillStyle = '#293137';
    context.fillRect(0, 0, canvas.width, canvas.height);
    const image = context.createImageData(canvas.width, canvas.height);
    for (let i = 0; i < image.data.length; i += 4) {
      const noise = Math.random() * 14;
      image.data[i] = 38 + noise;
      image.data[i + 1] = 46 + noise;
      image.data[i + 2] = 53 + noise;
      image.data[i + 3] = 255;
    }
    context.putImageData(image, 0, 0);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.magFilter = THREE.LinearFilter;
    return texture;
  }

  private createGroundMesh(
    rectangles: GroundRectangle[],
    y: number,
    material: THREE.Material,
    textureTileSize = 1,
  ): THREE.Mesh {
    const positions: number[] = [];
    const uvs: number[] = [];
    const colors: number[] = [];
    const indices: number[] = [];
    const colorCache = new Map<number, THREE.Color>();

    for (const rectangle of rectangles) {
      const halfWidth = rectangle.width / 2;
      const halfDepth = rectangle.depth / 2;
      const left = rectangle.x - halfWidth;
      const right = rectangle.x + halfWidth;
      const near = rectangle.z - halfDepth;
      const far = rectangle.z + halfDepth;
      const vertex = positions.length / 3;
      positions.push(
        left, y, near,
        right, y, near,
        right, y, far,
        left, y, far,
      );
      uvs.push(
        left / textureTileSize, near / textureTileSize,
        right / textureTileSize, near / textureTileSize,
        right / textureTileSize, far / textureTileSize,
        left / textureTileSize, far / textureTileSize,
      );
      indices.push(vertex, vertex + 2, vertex + 1, vertex, vertex + 3, vertex + 2);

      if (rectangle.color !== undefined) {
        let color = colorCache.get(rectangle.color);
        if (!color) {
          color = new THREE.Color(rectangle.color);
          colorCache.set(rectangle.color, color);
        }
        for (let corner = 0; corner < 4; corner++) colors.push(color.r, color.g, color.b);
      }
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    if (colors.length > 0) geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    const mesh = new THREE.Mesh(geometry, material);
    mesh.receiveShadow = false;
    return mesh;
  }

  private createMergedBoxMesh(boxes: FlatBoxTransform[], material: THREE.Material): THREE.Mesh {
    const basePositions = this.flatBoxGeometry.getAttribute('position');
    const baseNormals = this.flatBoxGeometry.getAttribute('normal');
    const baseIndices = this.flatBoxGeometry.getIndex();
    if (!basePositions || !baseNormals || !baseIndices) {
      throw new Error('The shared box geometry is missing vertex data.');
    }

    const verticesPerBox = basePositions.count;
    const indicesPerBox = baseIndices.count;
    const positions = new Float32Array(boxes.length * verticesPerBox * 3);
    const normals = new Float32Array(boxes.length * verticesPerBox * 3);
    const indices = new Uint32Array(boxes.length * indicesPerBox);
    for (let boxIndex = 0; boxIndex < boxes.length; boxIndex++) {
      const box = boxes[boxIndex];
      const vertexOffset = boxIndex * verticesPerBox;
      for (let vertexIndex = 0; vertexIndex < verticesPerBox; vertexIndex++) {
        const attributeIndex = (vertexOffset + vertexIndex) * 3;
        positions[attributeIndex] = box.x + basePositions.getX(vertexIndex) * box.width;
        positions[attributeIndex + 1] = box.y + basePositions.getY(vertexIndex) * box.height;
        positions[attributeIndex + 2] = box.z + basePositions.getZ(vertexIndex) * box.depth;
        normals[attributeIndex] = baseNormals.getX(vertexIndex);
        normals[attributeIndex + 1] = baseNormals.getY(vertexIndex);
        normals[attributeIndex + 2] = baseNormals.getZ(vertexIndex);
      }

      const indexOffset = boxIndex * indicesPerBox;
      for (let index = 0; index < indicesPerBox; index++) {
        indices[indexOffset + index] = vertexOffset + baseIndices.getX(index);
      }
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    geometry.setIndex(new THREE.BufferAttribute(indices, 1));
    return new THREE.Mesh(geometry, material);
  }

  private addWetPuddles(roadCenters: number[]): void {
    const transforms: Array<{ x: number; z: number; width: number; depth: number }> = [];
    for (const center of roadCenters) {
      for (let along = -ROAD_CENTER_LIMIT; along <= ROAD_CENTER_LIMIT; along += 35) {
        if (Math.abs(along - center) < 11) continue;
        const horizontal = {
          x: along + (Math.random() - 0.5) * 12,
          z: center + (Math.random() - 0.5) * 3.5,
          width: 2 + Math.random() * 4.5,
          depth: 0.35 + Math.random() * 1.15,
        };
        const vertical = {
          x: center + (Math.random() - 0.5) * 3.5,
          z: along + (Math.random() - 0.5) * 12,
          width: 0.35 + Math.random() * 1.15,
          depth: 2 + Math.random() * 4.5,
        };
        if (!overlapsWaterpark(horizontal.x, horizontal.z, horizontal.width / 2, horizontal.depth / 2)) {
          transforms.push(horizontal);
        }
        if (!overlapsWaterpark(vertical.x, vertical.z, vertical.width / 2, vertical.depth / 2)) {
          transforms.push(vertical);
        }
      }
    }
    const geometry = new THREE.PlaneGeometry(1, 1);
    const material = new THREE.MeshLambertMaterial({
      color: 0x7d9eaa,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const puddles = new THREE.InstancedMesh(geometry, material, transforms.length);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < transforms.length; i++) {
      const puddle = transforms[i];
      dummy.position.set(puddle.x, 0.025, puddle.z);
      dummy.rotation.set(-Math.PI / 2, 0, 0);
      dummy.scale.set(puddle.width, puddle.depth, 1);
      dummy.updateMatrix();
      puddles.setMatrixAt(i, dummy.matrix);
    }
    puddles.instanceMatrix.needsUpdate = true;
    puddles.receiveShadow = false;
    puddles.renderOrder = 2;
    this.roadNetworkRoot.add(puddles);
  }

  private buildGround(): void {
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(CITY_GROUND_SIZE, CITY_GROUND_SIZE),
      new THREE.MeshStandardMaterial({ color: 0x91bd83, roughness: 0.96, metalness: 0.02 }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = false;
    this.scene.add(ground);
  }

  private buildRoads(): void {
    const asphalt = this.asphaltMaterial;
    const sidewalk = new THREE.MeshStandardMaterial({
      color: 0xb7b5ad,
      roughness: 0.9,
      metalness: 0.03,
    });
    const curb = new THREE.MeshStandardMaterial({
      color: 0xe0dccc,
      roughness: 0.86,
      metalness: 0.02,
    });
    const highwayShoulderMaterial = new THREE.MeshStandardMaterial({ color: 0x596168, roughness: 0.91 });
    const highwayBarrierMaterial = new THREE.MeshStandardMaterial({
      color: 0x53616a,
      emissive: 0x10232d,
      emissiveIntensity: 0.18,
    });
    this.registerNightMaterial(highwayBarrierMaterial, 0.18, 0.42);
    const markings = new THREE.MeshBasicMaterial({
      vertexColors: true,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      toneMapped: false,
    });
    const sidewalkBoxes: FlatBoxTransform[] = [];
    const curbBoxes: FlatBoxTransform[] = [];
    const roadRectangles: GroundRectangle[] = [];
    const markingRectangles: GroundRectangle[] = [];
    const highwayShoulders: GroundRectangle[] = [];
    const highwayDetailBoxes: FlatBoxTransform[] = [];
    const highwayRampPositions: number[] = [];
    const highwayRampUvs: number[] = [];
    const highwayRampIndices: number[] = [];
    const roadCenters = ROAD_CENTERS;
    const addHighwayRamp = (points: Array<{ x: number; z: number }>, reverseWinding: boolean): void => {
      if (overlapsWaterpark(
        points.reduce((sum, point) => sum + point.x, 0) / points.length,
        points.reduce((sum, point) => sum + point.z, 0) / points.length,
        8,
        16,
      )) return;
      const vertex = highwayRampPositions.length / 3;
      for (const point of points) {
        highwayRampPositions.push(point.x, 0.03, point.z);
        highwayRampUvs.push(
          point.x / ROAD_SURFACE_TEXTURE_TILE_SIZE,
          point.z / ROAD_SURFACE_TEXTURE_TILE_SIZE,
        );
      }
      if (reverseWinding) {
        highwayRampIndices.push(vertex, vertex + 1, vertex + 2, vertex, vertex + 2, vertex + 3);
      } else {
        highwayRampIndices.push(vertex, vertex + 2, vertex + 1, vertex, vertex + 3, vertex + 2);
      }
    };

    const splitSegments = (
      clearance: number,
      highwayClearance = clearance,
    ): Array<{ start: number; end: number }> => {
      const segments: Array<{ start: number; end: number }> = [];
      let start = -CITY_LIMIT;
      for (const intersection of roadCenters) {
        const intersectionClearance = isHighwayCenter(intersection) ? highwayClearance : clearance;
        const end = intersection - intersectionClearance;
        if (end > start) segments.push({ start, end });
        start = intersection + intersectionClearance;
      }
      if (start < CITY_LIMIT) segments.push({ start, end: CITY_LIMIT });
      return segments;
    };
    const roadSegments = splitSegments(ROAD_WIDTH / 2);
    const sidewalkOffset = ROAD_WIDTH / 2 + 0.26 + 1.6;
    const sidewalkSegments = splitSegments(sidewalkOffset + 1.6, HIGHWAY_WIDTH / 2 + 3.2);
    const curbOffset = ROAD_WIDTH / 2 + 0.13;
    const curbSegments = splitSegments(ROAD_WIDTH / 2 + 0.26, HIGHWAY_WIDTH / 2 + 1.2);
    const markSegments = splitSegments(ROAD_WIDTH / 2 + 3.2, HIGHWAY_WIDTH / 2 + 3.2);

    for (const center of roadCenters) {
      for (const segment of roadSegments) {
        const length = segment.end - segment.start;
        const along = (segment.start + segment.end) / 2;
        roadRectangles.push(
          { x: along, z: center, width: length, depth: ROAD_WIDTH },
          { x: center, z: along, width: ROAD_WIDTH, depth: length },
        );
      }
      for (const intersection of roadCenters) {
        roadRectangles.push({ x: center, z: intersection, width: ROAD_WIDTH, depth: ROAD_WIDTH });
      }

      if (!isHighwayCenter(center)) {
        for (const edge of [-1, 1]) {
          for (const segment of sidewalkSegments) {
            const length = segment.end - segment.start;
            const along = (segment.start + segment.end) / 2;
            sidewalkBoxes.push(
              { x: along, y: 0.07, z: center + edge * sidewalkOffset, width: length, height: 0.14, depth: 3.2 },
              { x: center + edge * sidewalkOffset, y: 0.07, z: along, width: 3.2, height: 0.14, depth: length },
            );
          }
          for (const segment of curbSegments) {
            const length = segment.end - segment.start;
            const along = (segment.start + segment.end) / 2;
            curbBoxes.push(
              { x: along, y: 0.07, z: center + edge * curbOffset, width: length, height: 0.14, depth: 0.26 },
              { x: center + edge * curbOffset, y: 0.07, z: along, width: 0.26, height: 0.14, depth: length },
            );
          }
        }
      }

      if (!isHighwayCenter(center)) {
        for (const segment of markSegments) {
          const start = segment.start;
          const end = segment.end;
          for (const edge of [-1, 1]) {
            markingRectangles.push(
              { x: (start + end) / 2, z: center + edge * 0.13, width: end - start, depth: 0.12, color: 0xe7bf43 },
              { x: center + edge * 0.13, z: (start + end) / 2, width: 0.12, depth: end - start, color: 0xe7bf43 },
            );
            for (let along = start + 3; along + 6 < end; along += 12) {
              markingRectangles.push(
                { x: along + 3, z: center + edge * 3, width: 6, depth: 0.12, color: 0xe9edf0 },
                { x: center + edge * 3, z: along + 3, width: 0.12, depth: 6, color: 0xe9edf0 },
              );
            }
          }
        }
      }

      if (isHighwayCenter(center)) continue;
      const crosswalkOffset = ROAD_WIDTH / 2 + 1.6;
      for (const intersection of roadCenters) {
        if (isHighwayCenter(intersection)) continue;
        for (let stripe = 0; stripe < 8; stripe++) {
          const stripeOffset = (stripe - 3.5) * 0.4;
          for (const edge of [-1, 1]) {
            markingRectangles.push(
              {
                x: intersection + edge * crosswalkOffset + stripeOffset,
                z: center,
                width: 0.22,
                depth: ROAD_WIDTH,
                color: 0xf3f4f3,
              },
              {
                x: center,
                z: intersection + edge * crosswalkOffset + stripeOffset,
                width: ROAD_WIDTH,
                depth: 0.22,
                color: 0xf3f4f3,
              },
            );
          }
        }
      }
    }

    for (const xIntersection of roadCenters) {
      for (const zIntersection of roadCenters) {
        if (isHighwayCenter(xIntersection) || isHighwayCenter(zIntersection)) continue;
        for (const xEdge of [-1, 1]) {
          for (const zEdge of [-1, 1]) {
            sidewalkBoxes.push({
              x: xIntersection + xEdge * sidewalkOffset,
              y: 0.07,
              z: zIntersection + zEdge * sidewalkOffset,
              width: 3.2,
              height: 0.14,
              depth: 3.2,
            });
            curbBoxes.push({
              x: xIntersection + xEdge * curbOffset,
              y: 0.07,
              z: zIntersection + zEdge * curbOffset,
              width: 0.26,
              height: 0.14,
              depth: 0.26,
            });
          }
        }
      }
    }

    const highwaySegments = splitSegments(HIGHWAY_WIDTH / 2 + 1.5);
    for (const center of HIGHWAY_CENTERS) {
      for (const segment of highwaySegments) {
        const length = segment.end - segment.start;
        const along = (segment.start + segment.end) / 2;
        roadRectangles.push(
          { x: along, z: center, width: length, depth: HIGHWAY_WIDTH },
          { x: center, z: along, width: HIGHWAY_WIDTH, depth: length },
        );
        for (const edge of [-1, 1]) {
          highwayShoulders.push(
            { x: along, z: center + edge * (HIGHWAY_WIDTH / 2 - 0.7), width: length, depth: 1.1 },
            { x: center + edge * (HIGHWAY_WIDTH / 2 - 0.7), z: along, width: 1.1, depth: length },
          );
          markingRectangles.push(
            { x: along, z: center + edge * (HIGHWAY_WIDTH / 2 - 1.45), width: length, depth: 0.16, color: 0xf0d879 },
            { x: center + edge * (HIGHWAY_WIDTH / 2 - 1.45), z: along, width: 0.16, depth: length, color: 0xf0d879 },
          );
        }
        for (let position = segment.start + 4; position + 7 < segment.end; position += 14) {
          for (const laneOffset of [-6.5, 6.5]) {
            markingRectangles.push(
              { x: position + 3.5, z: center + laneOffset, width: 7, depth: 0.13, color: 0xe9edf0 },
              { x: center + laneOffset, z: position + 3.5, width: 0.13, depth: 7, color: 0xe9edf0 },
            );
          }
        }
        for (const edge of [-1, 1]) {
          const barrierOffset = edge * (HIGHWAY_WIDTH / 2 + 1.3);
          highwayDetailBoxes.push(
            { x: along, y: 0.55, z: center + barrierOffset, width: length, height: 1.1, depth: 0.28 },
            { x: center + barrierOffset, y: 0.55, z: along, width: 0.28, height: 1.1, depth: length },
          );
          this.addCollider(along, center + barrierOffset, length / 2, 0.16);
          this.addCollider(center + barrierOffset, along, 0.16, length / 2);
        }
        highwayDetailBoxes.push(
          { x: along, y: 0.3, z: center, width: length, height: 0.6, depth: 0.7 },
          { x: center, y: 0.3, z: along, width: 0.7, height: 0.6, depth: length },
        );
        this.addCollider(along, center, length / 2, 0.36);
        this.addCollider(center, along, 0.36, length / 2);
      }

      for (const intersection of roadCenters) {
        roadRectangles.push(
          { x: intersection, z: center, width: ROAD_WIDTH, depth: HIGHWAY_WIDTH },
          { x: center, z: intersection, width: HIGHWAY_WIDTH, depth: ROAD_WIDTH },
        );
        if (Math.abs(intersection) === 200) {
          for (const edge of [-1, 1]) {
            const inner = center + edge * (HIGHWAY_WIDTH / 2);
            const outer = center + edge * ROAD_SPACING;
            const halfInner = ROAD_WIDTH / 2;
            const halfOuter = 6.3;
            addHighwayRamp([
              { x: intersection - halfInner, z: inner },
              { x: intersection + halfInner, z: inner },
              { x: intersection + halfOuter, z: outer },
              { x: intersection - halfOuter, z: outer },
            ], edge < 0);
            addHighwayRamp([
              { x: inner, z: intersection - halfInner },
              { x: inner, z: intersection + halfInner },
              { x: outer, z: intersection + halfOuter },
              { x: outer, z: intersection - halfOuter },
            ], edge > 0);
          }
        }
      }
    }

    if (highwayRampPositions.length > 0) {
      const rampGeometry = new THREE.BufferGeometry();
      rampGeometry.setAttribute('position', new THREE.Float32BufferAttribute(highwayRampPositions, 3));
      rampGeometry.setAttribute('uv', new THREE.Float32BufferAttribute(highwayRampUvs, 2));
      rampGeometry.setIndex(highwayRampIndices);
      rampGeometry.computeVertexNormals();
      const rampMaterial = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: this.roadSurfaceMap,
        roughnessMap: this.roadDetailMap,
        roughness: 0.94,
        metalness: 0.03,
        side: THREE.DoubleSide,
      });
      this.roadNetworkRoot.add(new THREE.Mesh(rampGeometry, rampMaterial));
    }

    const outsideWaterpark = <T extends { x: number; z: number; width: number; depth: number }>(rectangles: T[]): T[] =>
      rectangles.filter((rect) => !overlapsWaterpark(rect.x, rect.z, rect.width / 2, rect.depth / 2));
    this.roadNetworkRoot.add(this.createGroundMesh(
      outsideWaterpark(roadRectangles),
      0.02,
      asphalt,
      ROAD_SURFACE_TEXTURE_TILE_SIZE,
    ));
    this.roadNetworkRoot.add(this.createGroundMesh(outsideWaterpark(highwayShoulders), 0.035, highwayShoulderMaterial));
    this.roadNetworkRoot.add(this.createMergedBoxMesh(outsideWaterpark(sidewalkBoxes), sidewalk));
    this.roadNetworkRoot.add(this.createMergedBoxMesh(outsideWaterpark(curbBoxes), curb));
    this.roadNetworkRoot.add(this.createGroundMesh(outsideWaterpark(markingRectangles), 0.045, markings));
    this.roadNetworkRoot.add(this.createMergedBoxMesh(outsideWaterpark(highwayDetailBoxes), highwayBarrierMaterial));
    this.addWetPuddles(roadCenters);
  }

  private buildEastDistrict(): void {
    const roadRectangles: GroundRectangle[] = [];
    const markingRectangles: GroundRectangle[] = [];
    const sidewalkBoxes: FlatBoxTransform[] = [];
    const curbBoxes: FlatBoxTransform[] = [];
    const roadCentersX = EAST_DISTRICT_ROAD_CENTERS_X;
    const roadCentersZ = EAST_DISTRICT_ROAD_CENTERS_Z;
    const roadStartX = EAST_DISTRICT_MIN_X;
    const roadEndX = EAST_DISTRICT_MAX_X;
    const roadStartZ = EAST_DISTRICT_MIN_Z;
    const roadEndZ = EAST_DISTRICT_MAX_Z;
    const sidewalkOffset = ROAD_WIDTH / 2 + 0.26 + 1.6;
    const curbOffset = ROAD_WIDTH / 2 + 0.13;
    const splitSegments = (
      start: number,
      end: number,
      intersections: readonly number[],
      clearance: number,
    ): Array<{ start: number; end: number }> => {
      const segments: Array<{ start: number; end: number }> = [];
      let segmentStart = start;
      for (const intersection of intersections) {
        const segmentEnd = intersection - clearance;
        if (segmentEnd > segmentStart) segments.push({ start: segmentStart, end: segmentEnd });
        segmentStart = intersection + clearance;
      }
      if (segmentStart < end) segments.push({ start: segmentStart, end });
      return segments;
    };

    for (const x of roadCentersX) {
      roadRectangles.push({ x, z: 0, width: ROAD_WIDTH, depth: roadEndZ - roadStartZ });
      for (const edge of [-1, 1]) {
        const sidewalkX = x + edge * sidewalkOffset;
        for (const segment of splitSegments(roadStartZ, roadEndZ, roadCentersZ, sidewalkOffset + 1.6)) {
          sidewalkBoxes.push({
            x: sidewalkX,
            y: 0.07,
            z: (segment.start + segment.end) / 2,
            width: 3.2,
            height: 0.14,
            depth: segment.end - segment.start,
          });
        }
        const curbX = x + edge * curbOffset;
        for (const segment of splitSegments(roadStartZ, roadEndZ, roadCentersZ, ROAD_WIDTH / 2 + 0.26)) {
          curbBoxes.push({
            x: curbX,
            y: 0.07,
            z: (segment.start + segment.end) / 2,
            width: 0.26,
            height: 0.14,
            depth: segment.end - segment.start,
          });
        }
      }
    }

    for (const z of roadCentersZ) {
      roadRectangles.push({
        x: (roadStartX + roadEndX) / 2,
        z,
        width: roadEndX - roadStartX,
        depth: ROAD_WIDTH,
      });
      for (const edge of [-1, 1]) {
        const sidewalkZ = z + edge * sidewalkOffset;
        for (const segment of splitSegments(roadStartX, roadEndX, roadCentersX, sidewalkOffset + 1.6)) {
          sidewalkBoxes.push({
            x: (segment.start + segment.end) / 2,
            y: 0.07,
            z: sidewalkZ,
            width: segment.end - segment.start,
            height: 0.14,
            depth: 3.2,
          });
        }
        const curbZ = z + edge * curbOffset;
        for (const segment of splitSegments(roadStartX, roadEndX, roadCentersX, ROAD_WIDTH / 2 + 0.26)) {
          curbBoxes.push({
            x: (segment.start + segment.end) / 2,
            y: 0.07,
            z: curbZ,
            width: segment.end - segment.start,
            height: 0.14,
            depth: 0.26,
          });
        }
      }

      for (let along = roadStartX + 4; along + 7 < roadEndX; along += 12) {
        if (roadCentersX.some((intersection) => Math.abs(along - intersection) < ROAD_WIDTH)) continue;
        markingRectangles.push(
          { x: along + 3, z: z - 3, width: 6, depth: 0.12, color: 0xe9edf0 },
          { x: along + 3, z: z + 3, width: 6, depth: 0.12, color: 0xe9edf0 },
        );
      }
    }

    for (const x of roadCentersX) {
      for (let along = roadStartZ + 4; along + 7 < roadEndZ; along += 12) {
        if (roadCentersZ.some((intersection) => Math.abs(along - intersection) < ROAD_WIDTH)) continue;
        markingRectangles.push(
          { x: x - 3, z: along + 3, width: 0.12, depth: 6, color: 0xe9edf0 },
          { x: x + 3, z: along + 3, width: 0.12, depth: 6, color: 0xe9edf0 },
        );
      }
    }

    const asphaltMaterial = this.asphaltMaterial;
    const curbMaterial = new THREE.MeshStandardMaterial({
      color: 0xe0dccc,
      roughness: 0.86,
      metalness: 0.02,
    });
    const sidewalkMaterial = new THREE.MeshStandardMaterial({
      color: 0xb7b5ad,
      roughness: 0.9,
      metalness: 0.03,
    });
    const markingMaterial = new THREE.MeshBasicMaterial({
      vertexColors: true,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      toneMapped: false,
    });
    this.eastDistrictRoot.add(
      this.createGroundMesh(roadRectangles, 0.02, asphaltMaterial, ROAD_SURFACE_TEXTURE_TILE_SIZE),
      this.createGroundMesh(markingRectangles, 0.045, markingMaterial),
    );
    this.addBoxInstances(sidewalkBoxes, sidewalkMaterial, false, this.eastDistrictRoot);
    this.addBoxInstances(curbBoxes, curbMaterial, false, this.eastDistrictRoot);

    this.buildEastBuildings();
    this.buildEastParks();
    this.buildEastStreetlights();
    this.eastDistrictRoot.name = 'eastside-residential-expansion';
    this.scene.add(this.eastDistrictRoot);
  }

  private buildEastBuildings(): void {
    const facades: FlatBoxTransform[] = [];
    const foundations: FlatBoxTransform[] = [];
    const details: FlatBoxTransform[] = [];
    const windows: FlatBoxTransform[] = [];
    const homeCenters = new Set(EAST_HOME_LOTS.map(({ x, z }) => `${x},${z}`));
    const parkCenters = new Set(EAST_PARKS.map(({ x, z }) => `${x},${z}`));
    const landmarkCenters = new Set(SUNNY_SIDE_LANDMARK_PLOTS.map(({ x, z }) => `${x},${z}`));
    const courtCenters = new Set(PLAYABLE_COURTS
      .filter(({ batch }) => batch === 'sunny-side')
      .map(({ x, z }) => `${x},${z}`));
    const cellsX = EAST_DISTRICT_ROAD_CENTERS_X.slice(0, -1).map((center) => center + ROAD_SPACING / 2);
    const cellsZ = EAST_DISTRICT_ROAD_CENTERS_Z.slice(0, -1).map((center) => center + ROAD_SPACING / 2);
    let lotIndex = 0;

    for (let cellX = 0; cellX < cellsX.length; cellX++) {
      for (let cellZ = 0; cellZ < cellsZ.length; cellZ++) {
        const x = cellsX[cellX];
        const z = cellsZ[cellZ];
        if (homeCenters.has(`${x},${z}`)
          || parkCenters.has(`${x},${z}`)
          || landmarkCenters.has(`${x},${z}`)
          || courtCenters.has(`${x},${z}`)
          || (x === 540 && z === -220)
          || (x === 780 && z === 340)) continue;
        const random = this.seeded(6500 + lotIndex * 31);
        lotIndex++;
        if (random() > 0.27) continue;

        const width = 15 + random() * 3;
        const depth = 15 + random() * 3;
        const floors = 2 + Math.floor(random() * 4);
        const height = 3.15 * floors;
        const color = this.buildingMaterials[Math.floor(random() * this.buildingMaterials.length)].color.getHex();
        facades.push({ x, y: height / 2 + 0.15, z, width, height, depth, color });
        foundations.push({
          x,
          y: 0.22,
          z,
          width: width + 0.8,
          height: 0.22,
          depth: depth + 0.8,
          color: 0xaaa99f,
        });
        details.push(
          { x, y: 0.95, z: z + depth / 2 + 0.08, width: 2.1, height: 1.9, depth: 0.16, color: 0x183744 },
          { x, y: height + 0.2, z, width: width + 0.5, height: 0.3, depth: depth + 0.5, color: 0x3c4b57 },
        );
        for (let floor = 0; floor < floors; floor++) {
          const windowY = 2.25 + floor * 3.15;
          for (const windowX of [-width * 0.28, width * 0.28]) {
            windows.push({
              x: x + windowX,
              y: windowY,
              z: z + depth / 2 + 0.08,
              width: 2.15,
              height: 1.45,
              depth: 0.12,
              color: floor % 2 === 0 ? 0x9bdde3 : 0x496f82,
            });
          }
        }
        this.addCollider(x, z, width / 2 + 0.2, depth / 2 + 0.2);
      }
    }

    this.addColoredBoxInstances(this.eastDistrictRoot, facades, this.facadeMaterial, false, true);
    this.addColoredBoxInstances(this.eastDistrictRoot, foundations, this.foundationMaterial);
    this.addColoredBoxInstances(this.eastDistrictRoot, details, this.buildingDetailMaterial);
    this.addColoredBoxInstances(this.eastDistrictRoot, windows, this.buildingNeonMaterial);
  }

  private buildEastParks(): void {
    const parkGround: GroundRectangle[] = [];
    const paths: GroundRectangle[] = [];
    const trees: Array<{ x: number; z: number }> = [];
    const benches: FlatBoxTransform[] = [];
    const playgroundParts: PlaygroundBoxTransform[] = [];
    const swingFrames: FlatBoxTransform[] = [];

    for (const park of EAST_PARKS) {
      parkGround.push({ x: park.x, z: park.z, width: 34, depth: 34 });
      paths.push(
        { x: park.x, z: park.z, width: 3.1, depth: 34 },
        { x: park.x, z: park.z, width: 34, depth: 3.1 },
      );
      for (const offsetX of [-13, 13]) {
        for (const offsetZ of [-13, 13]) {
          trees.push({ x: park.x + offsetX, z: park.z + offsetZ });
          this.addCollider(park.x + offsetX, park.z + offsetZ, 0.52, 0.52);
        }
      }
      for (const offsetX of [-9, 0, 9]) {
        benches.push(
          { x: park.x + offsetX, y: 0.58, z: park.z + 11, width: 2.4, height: 0.18, depth: 0.48 },
          { x: park.x + offsetX - 0.9, y: 0.3, z: park.z + 11, width: 0.12, height: 0.5, depth: 0.42 },
          { x: park.x + offsetX + 0.9, y: 0.3, z: park.z + 11, width: 0.12, height: 0.5, depth: 0.42 },
        );
        this.addCollider(park.x + offsetX, park.z + 11, 1.2, 0.3);
      }

      const slideX = park.x - 7;
      const slideZ = park.z - 3.2;
      playgroundParts.push(
        { x: slideX, y: 1.7, z: slideZ - 2.3, width: 3, height: 0.26, depth: 2.1 },
        { x: slideX - 1.25, y: 0.88, z: slideZ - 2.3, width: 0.16, height: 1.7, depth: 0.16 },
        { x: slideX + 1.25, y: 0.88, z: slideZ - 2.3, width: 0.16, height: 1.7, depth: 0.16 },
        { x: slideX - 1.25, y: 0.94, z: slideZ + 2.1, width: 0.14, height: 0.7, depth: 4.6, rotationX: 0.38 },
        { x: slideX + 1.25, y: 0.94, z: slideZ + 2.1, width: 0.14, height: 0.7, depth: 4.6, rotationX: 0.38 },
        { x: slideX, y: 0.82, z: slideZ + 2.1, width: 2.1, height: 0.18, depth: 4.6, rotationX: 0.38 },
        { x: slideX - 1.15, y: 0.95, z: slideZ - 3.65, width: 0.14, height: 1.8, depth: 0.14 },
        { x: slideX + 1.15, y: 0.95, z: slideZ - 3.65, width: 0.14, height: 1.8, depth: 0.14 },
      );
      for (let step = 0; step < 5; step++) {
        playgroundParts.push({
          x: slideX,
          y: 0.35 + step * 0.28,
          z: slideZ - 3.65,
          width: 2.2,
          height: 0.08,
          depth: 0.16,
        });
      }

      const swingX = park.x + 7;
      const swingZ = park.z - 2;
      swingFrames.push(
        { x: swingX - 1.8, y: 1.4, z: swingZ, width: 0.18, height: 2.8, depth: 0.18 },
        { x: swingX + 1.8, y: 1.4, z: swingZ, width: 0.18, height: 2.8, depth: 0.18 },
        { x: swingX, y: 2.75, z: swingZ, width: 3.8, height: 0.18, depth: 0.18 },
      );
      this.addCollider(swingX - 1.8, swingZ, 0.15, 0.15);
      this.addCollider(swingX + 1.8, swingZ, 0.15, 0.15);
      this.playgroundSwings.push({ x: swingX, z: swingZ, phase: this.playgroundSwings.length * 1.7 });
    }

    this.eastDistrictRoot.add(
      this.createGroundMesh(parkGround, 0.035, this.parkGroundMaterial),
      this.createGroundMesh(paths, 0.05, this.parkPathMaterial),
    );
    this.addTreeInstances(trees, this.eastDistrictRoot);
    this.addBoxInstances(benches, this.eastBenchMaterial, false, this.eastDistrictRoot);
    this.addBoxInstances(swingFrames, this.playgroundMetalMaterial, false, this.eastDistrictRoot);
    this.addRotatedBoxInstances(playgroundParts, this.playgroundSlideMaterial, this.eastDistrictRoot);

    this.playgroundSwingSeats = new THREE.InstancedMesh(
      this.flatBoxGeometry,
      this.playgroundSeatMaterial,
      this.playgroundSwings.length,
    );
    this.playgroundSwingCables = new THREE.InstancedMesh(
      this.flatBoxGeometry,
      this.playgroundMetalMaterial,
      this.playgroundSwings.length * 2,
    );
    this.eastDistrictRoot.add(this.playgroundSwingSeats, this.playgroundSwingCables);
    this.updatePlaygroundSwings(0);
  }

  private buildEastStreetlights(): void {
    const poles: FlatBoxTransform[] = [];
    const lamps: FlatBoxTransform[] = [];
    const sidewalkOffset = ROAD_WIDTH / 2 + 2.2;
    const poleMaterial = new THREE.MeshLambertMaterial({ color: 0x52636a });
    this.registerNightMaterial(this.eastStreetlightMaterial, 0.42, 2.8);

    for (const x of EAST_DISTRICT_ROAD_CENTERS_X) {
      for (const z of EAST_DISTRICT_ROAD_CENTERS_Z) {
        if (Math.abs(z) % 80 !== 0) continue;
        const lightX = x + sidewalkOffset;
        const lightZ = z + sidewalkOffset;
        poles.push({ x: lightX, y: 2.75, z: lightZ, width: 0.18, height: 5.5, depth: 0.18 });
        poles.push({ x: lightX - 0.55, y: 5.25, z: lightZ, width: 1.2, height: 0.12, depth: 0.12 });
        lamps.push({ x: lightX - 1, y: 5.02, z: lightZ, width: 0.48, height: 0.3, depth: 0.38 });
        this.addCollider(lightX, lightZ, 0.14, 0.14);
      }
    }
    this.addBoxInstances(poles, poleMaterial, false, this.eastDistrictRoot);
    this.addBoxInstances(lamps, this.eastStreetlightMaterial, false, this.eastDistrictRoot);
  }

  private addRotatedBoxInstances(
    transforms: PlaygroundBoxTransform[],
    material: THREE.Material,
    parent: THREE.Object3D,
  ): void {
    if (transforms.length === 0) return;
    const instances = new THREE.InstancedMesh(this.flatBoxGeometry, material, transforms.length);
    const dummy = new THREE.Object3D();
    for (let index = 0; index < transforms.length; index++) {
      const box = transforms[index];
      dummy.position.set(box.x, box.y, box.z);
      dummy.rotation.set(box.rotationX ?? 0, 0, box.rotationZ ?? 0);
      dummy.scale.set(box.width, box.height, box.depth);
      dummy.updateMatrix();
      instances.setMatrixAt(index, dummy.matrix);
    }
    instances.instanceMatrix.needsUpdate = true;
    instances.castShadow = false;
    instances.receiveShadow = false;
    parent.add(instances);
  }

  private updatePlaygroundSwings(deltaTime: number): void {
    if (!this.playgroundSwingSeats || !this.playgroundSwingCables) return;
    this.eastDistrictAnimationElapsed += deltaTime;
    const dummy = new THREE.Object3D();
    const chainLength = 1.35;

    for (let index = 0; index < this.playgroundSwings.length; index++) {
      const swing = this.playgroundSwings[index];
      const angle = Math.sin(this.eastDistrictAnimationElapsed * 1.8 + swing.phase) * 0.44;
      const seatZ = swing.z + Math.sin(angle) * chainLength;
      const seatY = 2.75 - Math.cos(angle) * chainLength;
      dummy.position.set(swing.x, seatY, seatZ);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1.05, 0.16, 0.34);
      dummy.updateMatrix();
      this.playgroundSwingSeats.setMatrixAt(index, dummy.matrix);

      for (let chain = 0; chain < 2; chain++) {
        dummy.position.set(
          swing.x + (chain === 0 ? -0.36 : 0.36),
          (2.75 + seatY) / 2,
          (swing.z + seatZ) / 2,
        );
        dummy.rotation.set(-angle, 0, 0);
        dummy.scale.set(0.055, chainLength, 0.055);
        dummy.updateMatrix();
        this.playgroundSwingCables.setMatrixAt(index * 2 + chain, dummy.matrix);
      }
    }
    this.playgroundSwingSeats.instanceMatrix.needsUpdate = true;
    this.playgroundSwingCables.instanceMatrix.needsUpdate = true;
  }

  private buildBuildingsAndParks(): void {
    let lotIndex = 0;
    for (let x = -ROAD_CENTER_LIMIT + ROAD_SPACING / 2; x <= ROAD_CENTER_LIMIT - ROAD_SPACING / 2; x += ROAD_SPACING) {
      for (let z = -ROAD_CENTER_LIMIT + ROAD_SPACING / 2; z <= ROAD_CENTER_LIMIT - ROAD_SPACING / 2; z += ROAD_SPACING) {
        if (isWithinWaterpark(x, z)) {
          lotIndex++;
          continue;
        }
        if ((x === 20 && z === -60)
          || (x === 140 && z === 300)
          || (x === -20 && z === 20)
          || (x === 20 && z === 20)) {
          lotIndex++;
          continue;
        }
        const park = this.isPark(x, z);
        if (park) {
          this.addPark(x, z);
          continue;
        }
        if (x === CLUB_X && z === CLUB_Z) {
          const firstClubChild = this.scene.children.length;
          this.buildClub();
          for (const child of this.scene.children.slice(firstClubChild)) {
            if (child.position.z > CLUB_Z + 6.9) this.clubRoot.add(child);
            else this.clubInteriorRoot.add(child);
          }
          this.clubRoot.add(this.clubInteriorRoot);
          this.scene.add(this.clubRoot, this.clubEffectsRoot);
          lotIndex++;
          continue;
        }

        if (x === BANK_CENTER_X && z === BANK_CENTER_Z) {
          lotIndex++;
          continue;
        }

        if (this.isDowntownLot(x, z) || this.isHouseLot(x, z) || this.isVilleLot(x, z)) {
          lotIndex++;
          continue;
        }
        if (this.isNearRoadCenterline(x, z, 14)) {
          lotIndex++;
          continue;
        }

        const random = this.seeded(lotIndex * 17 + 3);
        const width = 11 + random() * 5;
        const depth = 11 + random() * 5;
        const floors = 2 + Math.floor(random() * 7);
        const height = 3.1 * floors;
        const materialIndex = Math.floor(random() * this.buildingMaterials.length);
        const upperTierHeight = floors >= 5 ? Math.min(4.2, height * 0.22) : 0;
        const lowerTierHeight = height - upperTierHeight;
        const upperTierWidth = width * 0.76;
        const upperTierDepth = depth * 0.76;
        this.buildingTransforms[materialIndex].push({
          x, y: lowerTierHeight / 2 + 0.18, z, width, height: lowerTierHeight, depth,
        });
        if (upperTierHeight > 0) {
          this.buildingTransforms[materialIndex].push({
            x, y: lowerTierHeight + upperTierHeight / 2 + 0.18, z,
            width: upperTierWidth, height: upperTierHeight, depth: upperTierDepth,
          });
        }
        this.foundationTransforms.push({
          x, y: 0.35, z, width: width + 0.8, height: 0.25, depth: depth + 0.8,
          color: this.foundationMaterial.color.getHex(),
        });
        this.addCollider(x, z, width / 2 + 0.4, depth / 2 + 0.4);
        this.addBuildingPortal(x, z, width, depth, floors >= 5 ? 'SKYLINE TOWER' : 'NEON CITY STOREFRONT', false);
        this.createBuildingWindows(x, z, width, depth, lowerTierHeight, lotIndex);
        if (upperTierHeight > 0) {
          this.createBuildingWindows(
            x, z, upperTierWidth, upperTierDepth, upperTierHeight, lotIndex + 1, lowerTierHeight,
          );
        }
        this.addNeighborhoodArchitecture(
          x,
          z,
          width,
          depth,
          upperTierWidth,
          upperTierDepth,
          height,
          lowerTierHeight,
          upperTierHeight,
          lotIndex,
          materialIndex,
        );
        lotIndex++;
      }
    }
    this.addTreeInstances();
    this.addDowntownSkyline();
    this.addBuildingChunks();
  }

  private addNeighborhoodArchitecture(
    x: number,
    z: number,
    width: number,
    depth: number,
    upperWidth: number,
    upperDepth: number,
    height: number,
    lowerHeight: number,
    upperHeight: number,
    lotIndex: number,
    materialIndex: number,
  ): void {
    const frontZ = z + depth / 2;
    const structureColor = this.buildingDetailColors[0];
    const ledgeColor = this.buildingDetailColors[1];
    const glassColor = this.buildingDetailColors[2];
    const roofColor = this.buildingDetailColors[3];
    const columnWidth = 0.16;
    const baseWidth = upperHeight > 0 ? width : upperWidth;
    const baseDepth = upperHeight > 0 ? depth : upperDepth;

    for (const sideX of [-1, 1]) {
      for (const sideZ of [-1, 1]) {
        this.buildingDetailTransforms.push({
          x: x + sideX * (baseWidth / 2 - columnWidth / 2),
          y: lowerHeight / 2 + 0.18,
          z: z + sideZ * (baseDepth / 2 + 0.04),
          width: columnWidth,
          height: lowerHeight,
          depth: 0.12,
          color: structureColor,
        });
      }
    }

    const floorCount = Math.floor(lowerHeight / 3.1);
    for (let floor = 1; floor < floorCount; floor++) {
      const y = 0.18 + floor * 3.1;
      this.buildingDetailTransforms.push(
        { x, y, z: z + baseDepth / 2 + 0.06, width: baseWidth + 0.24, height: 0.12, depth: 0.16, color: ledgeColor },
        { x, y, z: z - baseDepth / 2 - 0.06, width: baseWidth + 0.24, height: 0.12, depth: 0.16, color: ledgeColor },
        { x: x + baseWidth / 2 + 0.06, y, z, width: 0.16, height: 0.12, depth: baseDepth, color: ledgeColor },
        { x: x - baseWidth / 2 - 0.06, y, z, width: 0.16, height: 0.12, depth: baseDepth, color: ledgeColor },
      );
    }

    const bayWidth = Math.min(3.8, (width - 1.8) / 2);
    const bayOffset = bayWidth * 0.58;
    for (const sideX of [-1, 1]) {
      this.buildingDetailTransforms.push({
        x: x + sideX * bayOffset,
        y: 1.42,
        z: frontZ + 0.1,
        width: bayWidth,
        height: 1.95,
        depth: 0.08,
        color: glassColor,
      });
    }
    this.buildingDetailTransforms.push(
      { x, y: 1.16, z: frontZ + 0.12, width: 1.08, height: 2.24, depth: 0.12, color: structureColor },
      { x: x - 0.64, y: 1.2, z: frontZ + 0.19, width: 0.12, height: 2.4, depth: 0.12, color: ledgeColor },
      { x: x + 0.64, y: 1.2, z: frontZ + 0.19, width: 0.12, height: 2.4, depth: 0.12, color: ledgeColor },
      { x, y: 2.54, z: frontZ + 0.18, width: 1.38, height: 0.12, depth: 0.12, color: ledgeColor },
    );
    this.storefrontSigns.push({
      x,
      y: 2.94,
      z: frontZ + 0.2,
      width: Math.min(width - 1.2, 4.5),
      height: 0.58,
      rotation: 0,
      color: [0x53e6e2, 0xff70c8, 0xffcb71][lotIndex % 3],
    });

    const roofWidth = upperHeight > 0 ? upperWidth : width;
    const roofDepth = upperHeight > 0 ? upperDepth : depth;
    this.buildingDetailTransforms.push(
      { x, y: height + 0.22, z, width: roofWidth + 0.28, height: 0.2, depth: roofDepth + 0.28, color: ledgeColor },
      { x, y: height + 0.58, z: z + roofDepth / 2 - 0.08, width: roofWidth, height: 0.66, depth: 0.16, color: structureColor },
      { x, y: height + 0.58, z: z - roofDepth / 2 + 0.08, width: roofWidth, height: 0.66, depth: 0.16, color: structureColor },
      { x: x + roofWidth / 2 - 0.08, y: height + 0.58, z, width: 0.16, height: 0.66, depth: roofDepth, color: structureColor },
      { x: x - roofWidth / 2 + 0.08, y: height + 0.58, z, width: 0.16, height: 0.66, depth: roofDepth, color: structureColor },
    );
    for (const offset of [-0.2, 0.2]) {
      this.buildingDetailTransforms.push(
        { x: x + offset * roofWidth, y: height + 0.72, z: z - roofDepth * 0.16, width: 1.55, height: 0.72, depth: 1.1, color: roofColor },
        { x: x + offset * roofWidth, y: height + 1.1, z: z - roofDepth * 0.16, width: 0.24, height: 0.12, depth: 0.74, color: ledgeColor },
      );
    }

    if (upperHeight > 0) {
      for (const sideX of [-1, 1]) {
        for (const sideZ of [-1, 1]) {
          this.buildingDetailTransforms.push({
            x: x + sideX * (upperWidth / 2 - columnWidth / 2),
            y: lowerHeight + upperHeight / 2 + 0.18,
            z: z + sideZ * (upperDepth / 2 + 0.04),
            width: columnWidth,
            height: upperHeight,
            depth: 0.12,
            color: structureColor,
          });
        }
      }
      this.buildingDetailTransforms.push({
        x, y: lowerHeight + 0.18, z,
        width: width + 0.3, height: 0.14, depth: depth + 0.3, color: ledgeColor,
      });
    }

    if (lotIndex % 5 === 0) {
      const neonColor = [0x3ee9e4, 0xff57c3, 0xffc15d][materialIndex % 3];
      this.buildingNeonTransforms.push({
        x: x - baseWidth / 2 + 0.28,
        y: Math.min(lowerHeight / 2 + 0.18, 12),
        z: frontZ + 0.1,
        width: 0.08,
        height: Math.min(lowerHeight - 0.8, 24),
        depth: 0.06,
        color: neonColor,
      });
    }
  }

  private addBuildingChunks(): void {
    const chunkCount = Math.ceil((CITY_LIMIT * 2) / BUILDING_CHUNK_SIZE);
    for (let chunkZ = 0; chunkZ < chunkCount; chunkZ++) {
      for (let chunkX = 0; chunkX < chunkCount; chunkX++) {
        const chunkIndex = chunkZ * chunkCount + chunkX;
        const root = new THREE.Group();
        root.name = `building-chunk-${chunkX}-${chunkZ}`;
        const x = -CITY_LIMIT + BUILDING_CHUNK_SIZE * (chunkX + 0.5);
        const z = -CITY_LIMIT + BUILDING_CHUNK_SIZE * (chunkZ + 0.5);
        const buildings: FlatBoxTransform[] = [];
        for (let materialIndex = 0; materialIndex < this.buildingTransforms.length; materialIndex++) {
          for (const building of this.buildingTransforms[materialIndex]) {
            if (this.getBuildingChunkIndex(building.x, building.z) !== chunkIndex) continue;
            buildings.push({ ...building, color: this.buildingMaterials[materialIndex].color.getHex() });
          }
        }

        const details: FlatBoxTransform[] = [];
        for (const transform of [
          ...this.foundationTransforms,
          ...this.buildingDetailTransforms,
          ...this.rooftopSpireTransforms,
        ]) {
          if (this.getBuildingChunkIndex(transform.x, transform.z) === chunkIndex) details.push(transform);
        }
        const neon: FlatBoxTransform[] = [];
        for (const transform of [...this.buildingNeonTransforms, ...this.helipadTransforms]) {
          if (this.getBuildingChunkIndex(transform.x, transform.z) === chunkIndex) neon.push(transform);
        }
        const signs = this.storefrontSigns.filter(
          (sign) => this.getBuildingChunkIndex(sign.x, sign.z) === chunkIndex,
        );

        this.addColoredBoxInstances(root, buildings, this.facadeMaterial, true, true);
        this.addColoredBoxInstances(root, details, this.buildingDetailMaterial, false, true);
        this.addColoredBoxInstances(root, neon, this.buildingNeonMaterial);
        this.addStorefrontSignInstances(root, signs);
        if (root.children.length === 0) continue;
        this.scene.add(root);
        this.buildingChunks.push({ root, x, z });
      }
    }
  }

  private addColoredBoxInstances(
    parent: THREE.Group,
    transforms: FlatBoxTransform[],
    material: THREE.Material,
    castShadow = false,
    receiveShadow = false,
  ): void {
    if (transforms.length === 0) return;
    const instances = new THREE.InstancedMesh(this.flatBoxGeometry, material, transforms.length);
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    for (let index = 0; index < transforms.length; index++) {
      const box = transforms[index];
      dummy.position.set(box.x, box.y, box.z);
      dummy.scale.set(box.width, box.height, box.depth);
      dummy.updateMatrix();
      instances.setMatrixAt(index, dummy.matrix);
      if (box.color !== undefined) {
        color.setHex(box.color);
        instances.setColorAt(index, color);
      }
    }
    instances.instanceMatrix.needsUpdate = true;
    if (instances.instanceColor) instances.instanceColor.needsUpdate = true;
    instances.castShadow = castShadow;
    instances.receiveShadow = receiveShadow;
    parent.add(instances);
  }

  private addStorefrontSignInstances(
    parent: THREE.Group,
    transforms: Array<WindowTransform & { color: number }>,
  ): void {
    if (transforms.length === 0) return;
    const instances = new THREE.InstancedMesh(this.signGeometry, this.storefrontSignMaterial, transforms.length);
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    for (let index = 0; index < transforms.length; index++) {
      const sign = transforms[index];
      dummy.position.set(sign.x, sign.y, sign.z);
      dummy.rotation.set(0, sign.rotation, 0);
      dummy.scale.set(sign.width, sign.height, 1);
      dummy.updateMatrix();
      instances.setMatrixAt(index, dummy.matrix);
      color.setHex(sign.color);
      instances.setColorAt(index, color);
    }
    instances.instanceMatrix.needsUpdate = true;
    if (instances.instanceColor) instances.instanceColor.needsUpdate = true;
    parent.add(instances);
  }

  private getBuildingChunkIndex(x: number, z: number): number {
    const chunkCount = Math.ceil((CITY_LIMIT * 2) / BUILDING_CHUNK_SIZE);
    const chunkX = THREE.MathUtils.clamp(
      Math.floor((x + CITY_LIMIT) / BUILDING_CHUNK_SIZE),
      0,
      chunkCount - 1,
    );
    const chunkZ = THREE.MathUtils.clamp(
      Math.floor((z + CITY_LIMIT) / BUILDING_CHUNK_SIZE),
      0,
      chunkCount - 1,
    );
    return chunkZ * chunkCount + chunkX;
  }

  private buildClub(): void {
    const wall = new THREE.MeshLambertMaterial({
      color: 0x241c30,
      emissive: 0x301128,
      emissiveIntensity: 0,
    });
    const interior = new THREE.MeshLambertMaterial({
      color: 0x182331,
      emissive: 0x0b2433,
      emissiveIntensity: 0,
    });
    const magenta = new THREE.MeshLambertMaterial({
      color: 0xff4cbf,
      emissive: 0xec128c,
      emissiveIntensity: 1.4,
    });
    const cyan = new THREE.MeshLambertMaterial({
      color: 0x50f7ed,
      emissive: 0x12d8d0,
      emissiveIntensity: 1.35,
    });
    const bar = new THREE.MeshLambertMaterial({
      color: 0x182b3a,
      emissive: 0x092e42,
      emissiveIntensity: 0.42,
    });
    const upperGlass = new THREE.MeshLambertMaterial({
      color: 0x23505b,
      emissive: 0x0b3848,
      emissiveIntensity: 0,
      transparent: true,
      opacity: 0.72,
    });
    this.registerNightMaterial(wall, 0, 0.34);
    this.registerNightMaterial(interior, 0, 0.22);
    this.registerNightMaterial(magenta, 1.4, 1.9);
    this.registerNightMaterial(cyan, 1.35, 1.85);
    this.registerNightMaterial(bar, 0.42, 0.8);
    this.registerNightMaterial(upperGlass, 0.35, 0.9);

    const wallHeight = 8.8;
    const wallCenterY = wallHeight / 2;
    this.addClubBox(CLUB_X - 6.75, wallCenterY, CLUB_Z, 0.5, wallHeight, 14, wall, true);
    this.addClubBox(CLUB_X + 6.75, wallCenterY, CLUB_Z, 0.5, wallHeight, 14, wall, true);
    this.addClubBox(CLUB_X, wallCenterY, CLUB_Z - 6.75, 14, wallHeight, 0.5, wall, true);
    this.addClubBox(CLUB_X - 4.9, wallCenterY, CLUB_Z + 6.75, 4.2, wallHeight, 0.5, wall, true);
    this.addClubBox(CLUB_X + 4.9, wallCenterY, CLUB_Z + 6.75, 4.2, wallHeight, 0.5, wall, true);
    this.addClubBox(CLUB_X, 0.12, CLUB_Z, 13.5, 0.22, 13.5, interior);
    this.addClubBox(CLUB_X, 8.94, CLUB_Z, 14.4, 0.28, 14.4, wall);

    const upperFloorY = CLUB_UPPER_FLOOR_Y - 0.12;
    const balconyHalf = 6.35;
    const atriumHalf = 2.7;
    const balconyStrip = balconyHalf - atriumHalf;
    const balconyMiddle = (balconyHalf + atriumHalf) / 2;
    for (const side of [-1, 1]) {
      this.addClubBox(
        CLUB_X,
        upperFloorY,
        CLUB_Z + side * balconyMiddle,
        balconyHalf * 2,
        0.24,
        balconyStrip,
        interior,
      );
      this.addClubBox(
        CLUB_X + side * balconyMiddle,
        upperFloorY,
        CLUB_Z,
        balconyStrip,
        0.24,
        atriumHalf * 2,
        interior,
      );
      this.addClubBox(
        CLUB_X + side * atriumHalf,
        CLUB_UPPER_FLOOR_Y + 0.55,
        CLUB_Z,
        0.14,
        1.1,
        atriumHalf * 2,
        side < 0 ? magenta : cyan,
      );
      this.addCollider(
        CLUB_X + side * atriumHalf,
        CLUB_Z,
        0.12,
        atriumHalf,
        CLUB_UPPER_FLOOR_Y,
        CLUB_UPPER_FLOOR_Y + 1.8,
      );
    }
    for (const side of [-1, 1]) {
      this.addClubBox(
        CLUB_X,
        CLUB_UPPER_FLOOR_Y + 0.55,
        CLUB_Z + side * atriumHalf,
        atriumHalf * 2,
        1.1,
        0.14,
        side < 0 ? cyan : magenta,
      );
      this.addCollider(
        CLUB_X,
        CLUB_Z + side * atriumHalf,
        atriumHalf,
        0.12,
        CLUB_UPPER_FLOOR_Y,
        CLUB_UPPER_FLOOR_Y + 1.8,
      );
    }
    this.addClubBox(CLUB_X, 6.35, CLUB_Z + 6.42, 12.9, 4.1, 0.18, wall);
    this.addClubBox(CLUB_X, 6.3, CLUB_Z + 6.3, 10.8, 2.25, 0.08, upperGlass);
    this.addCollider(
      CLUB_X,
      CLUB_Z + 6.42,
      6.45,
      0.16,
      CLUB_UPPER_FLOOR_Y,
      wallHeight,
    );
    this.addClubBox(CLUB_X, upperFloorY + 0.14, CLUB_Z - 4.55, 11.8, 0.06, 0.08, cyan);
    this.addClubBox(CLUB_X, upperFloorY + 0.14, CLUB_Z + 4.55, 11.8, 0.06, 0.08, magenta);
    this.addClubBox(CLUB_X - 4.55, upperFloorY + 0.14, CLUB_Z, 0.08, 0.06, 5.2, magenta);
    this.addClubBox(CLUB_X + 4.55, upperFloorY + 0.14, CLUB_Z, 0.08, 0.06, 5.2, cyan);

    for (const side of [-1, 1]) {
      this.addClubBox(CLUB_X + side * 4.65, 4.72, CLUB_Z + 0.45, 2.5, 0.72, 0.88, side < 0 ? magenta : cyan);
      this.addClubBox(CLUB_X + side * 4.65, 5.18, CLUB_Z + 0.12, 2.5, 0.24, 0.18, wall);
      this.addClubBox(CLUB_X + side * 4.65, 4.53, CLUB_Z - 2.0, 1.15, 0.38, 0.82, bar);
    }
    this.addClubBox(CLUB_X, 4.65, CLUB_Z - 5.0, 3.8, 0.85, 0.82, bar);
    this.addClubBox(CLUB_X, 5.12, CLUB_Z - 5.0, 4.0, 0.12, 0.92, cyan);
    for (const side of [-1, 1]) {
      this.addClubBox(CLUB_X + side * 5.8, 6.6, CLUB_Z - 5.4, 0.48, 1.5, 0.42, magenta);
    }

    const elevatorPadGeometry = new THREE.CylinderGeometry(1.12, 1.12, 0.1, 12);
    const elevatorPadMaterial = new THREE.MeshLambertMaterial({
      color: 0x42e9e9,
      emissive: 0x18b9ce,
      emissiveIntensity: 1.1,
    });
    const elevatorRingGeometry = new THREE.TorusGeometry(1.2, 0.055, 6, 24);
    for (const floorY of [0, CLUB_UPPER_FLOOR_Y]) {
      const pad = new THREE.Mesh(elevatorPadGeometry, elevatorPadMaterial);
      pad.position.set(CLUB_ELEVATOR_X, floorY + 0.025, CLUB_ELEVATOR_Z);
      this.scene.add(pad);
      const ring = new THREE.Mesh(elevatorRingGeometry, cyan);
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(CLUB_ELEVATOR_X, floorY + 0.055, CLUB_ELEVATOR_Z);
      this.scene.add(ring);
      for (const side of [-1, 1]) {
        this.addClubBox(
          CLUB_ELEVATOR_X + side * 0.88,
          floorY + 1.35,
          CLUB_ELEVATOR_Z + 1.1,
          0.12,
          2.7,
          0.12,
          side < 0 ? cyan : magenta,
        );
      }
      this.addClubBox(
        CLUB_ELEVATOR_X,
        floorY + 2.68,
        CLUB_ELEVATOR_Z + 1.1,
        1.9,
        0.14,
        0.12,
        cyan,
      );
    }

    const exteriorZ = CLUB_Z + 7.18;
    for (const side of [-1, 1]) {
      this.addClubBox(CLUB_X + side * 6.35, 4.4, exteriorZ, 0.48, 8.6, 0.58, magenta);
      this.addClubBox(CLUB_X + side * 5.85, 4.4, exteriorZ + 0.04, 0.08, 8.2, 0.62, cyan);
    }
    this.addClubBox(CLUB_X, 4.42, exteriorZ, 12.7, 0.32, 0.58, wall);
    this.addClubBox(CLUB_X, 5.34, exteriorZ, 13.4, 0.2, 0.58, cyan);
    this.addClubBox(CLUB_X, 0.38, exteriorZ, 12.7, 0.22, 0.58, magenta);
    this.addClubBox(CLUB_X, 8.68, exteriorZ, 13.4, 0.18, 0.58, cyan);
    this.addClubBox(CLUB_X, 3.46, CLUB_Z + 7.9, 12.8, 0.18, 1.65, wall);
    this.addClubBox(CLUB_X, 3.34, CLUB_Z + 7.9, 12.9, 0.07, 1.68, cyan);
    this.addClubBox(CLUB_X, 3.8, CLUB_Z + 6.78, 5.2, 0.12, 0.08, cyan);
    const signCanvas = document.createElement('canvas');
    signCanvas.width = 512;
    signCanvas.height = 128;
    const signContext = signCanvas.getContext('2d');
    if (!signContext) throw new Error('Unable to create the NEON CLUB sign.');
    signContext.fillStyle = '#21142d';
    signContext.fillRect(0, 0, signCanvas.width, signCanvas.height);
    signContext.fillStyle = '#fff0fa';
    signContext.font = '900 72px Arial, sans-serif';
    signContext.textAlign = 'center';
    signContext.textBaseline = 'middle';
    signContext.fillText('NEON CLUB', 256, 66);
    const signTexture = new THREE.CanvasTexture(signCanvas);
    signTexture.colorSpace = THREE.SRGBColorSpace;
    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(5.8, 1.45),
      new THREE.MeshBasicMaterial({ map: signTexture, transparent: true, toneMapped: false }),
    );
    sign.position.set(CLUB_X, 7.2, CLUB_Z + 7.08);
    this.scene.add(sign);
    this.addNeonGlow(CLUB_X, 7.2, CLUB_Z + 7.04, 7, 1.8, 0xff38b8);

    const floorPad = new THREE.MeshLambertMaterial({
      color: 0x45e9e9,
      emissive: 0x12d8d0,
      emissiveIntensity: 0.85,
    });
    this.clubFloorMaterials.push(floorPad);
    this.addClubBox(CLUB_X, 0.24, CLUB_Z, 4.8, 0.08, 4.8, floorPad);
    this.addClubBox(CLUB_X, 0.58, CLUB_Z - 3.65, 6.2, 1.16, 1.25, bar, true, 0, 1.2);
    this.addClubBox(CLUB_X, 1.2, CLUB_Z - 3.65, 6.4, 0.12, 1.45, cyan);
    const glassGeometry = new THREE.CylinderGeometry(0.13, 0.1, 0.34, 8);
    for (let i = 0; i < 3; i++) {
      const glass = new THREE.Mesh(glassGeometry, i % 2 === 0 ? magenta : cyan);
      glass.position.set(CLUB_X - 1.8 + i * 1.8, 1.43, CLUB_Z - 3.65);
      this.scene.add(glass);
    }

    const sparkleGeometry = new THREE.OctahedronGeometry(0.075, 0);
    const sparkleMaterials = [
      new THREE.MeshBasicMaterial({ color: 0xff6fcf, toneMapped: false }),
      new THREE.MeshBasicMaterial({ color: 0x55fff4, toneMapped: false }),
      new THREE.MeshBasicMaterial({ color: 0xffe6a2, toneMapped: false }),
    ];
    for (let i = 0; i < 12; i++) {
      const mesh = new THREE.Mesh(sparkleGeometry, sparkleMaterials[i % sparkleMaterials.length]);
      mesh.visible = false;
      this.clubEffectsRoot.add(mesh);
      this.clubSparkles.push({ mesh, velocity: new THREE.Vector3(), life: 0 });
    }
  }

  private addClubBox(
    x: number,
    y: number,
    z: number,
    width: number,
    height: number,
    depth: number,
    material: THREE.Material,
    blocksMovement = false,
    minY = 0,
    maxY = Infinity,
  ): void {
    const mesh = new THREE.Mesh(this.clubBoxGeometry, material);
    mesh.position.set(x, y, z);
    mesh.scale.set(width, height, depth);
    mesh.receiveShadow = false;
    this.scene.add(mesh);
    if (blocksMovement) this.addCollider(x, z, width / 2, depth / 2, minY, maxY);
  }

  private addNeonGlow(x: number, y: number, z: number, width: number, height: number, color: number): void {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Unable to create a neon glow texture.');
    const gradient = context.createRadialGradient(64, 64, 5, 64, 64, 62);
    gradient.addColorStop(0, 'rgba(255,255,255,0.82)');
    gradient.addColorStop(0.25, 'rgba(255,255,255,0.38)');
    gradient.addColorStop(1, 'rgba(255,255,255,0)');
    context.fillStyle = gradient;
    context.fillRect(0, 0, 128, 128);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: texture,
      color,
      transparent: true,
      opacity: 0.34,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    }));
    glow.position.set(x, y, z);
    glow.scale.set(width, height, 1);
    this.scene.add(glow);
  }

  private isPark(x: number, z: number): boolean {
    return (x === 20 && z === 20) || (x === -60 && z === 60) || (x === 60 && z === -60);
  }

  private isNearRoadCenterline(x: number, z: number, clearance: number): boolean {
    const distanceToRoad = (coordinate: number): number =>
      Math.abs(coordinate - Math.round(coordinate / ROAD_SPACING) * ROAD_SPACING);
    return distanceToRoad(x) < clearance || distanceToRoad(z) < clearance;
  }

  private isDowntownLot(x: number, z: number): boolean {
    return [140, 180, 220, 260].includes(x) && [-180, -100, -20, 60, 140].includes(z);
  }

  private isHouseLot(x: number, z: number): boolean {
    return [-220, -180, -140].includes(x) && [180, 220].includes(z);
  }

  private isVilleLot(x: number, z: number): boolean {
    return [-260, -220].includes(x) && [-260, -220].includes(z);
  }

  private addDowntownSkyline(): void {
    const towerZPositions = [-180, -100, -20, 60, 140];
    let towerIndex = 0;
    for (const x of [140, 180, 220, 260]) {
      for (const z of towerZPositions) {
        if (isWithinWaterpark(x, z) || this.isNearRoadCenterline(x, z, 14)) {
          towerIndex++;
          continue;
        }
        const random = this.seeded(9107 + towerIndex * 131);
        const width = 15.5 + random() * 3;
        const depth = 15.5 + random() * 3;
        const height = 58 + random() * 52;
        const materialIndex = Math.floor(random() * this.buildingMaterials.length);
        const podiumHeight = 7;
        const shaftHeight = height * 0.65;
        const setbackHeight = height * 0.22;
        const penthouseHeight = height * 0.12;
        const shaftTop = podiumHeight + shaftHeight;
        const setbackTop = shaftTop + setbackHeight;
        const overallTop = setbackTop + penthouseHeight;

        this.buildingTransforms[materialIndex].push(
          { x, y: podiumHeight / 2 + 0.2, z, width: width + 2, height: podiumHeight, depth: depth + 2 },
          { x, y: podiumHeight + shaftHeight / 2, z, width, height: shaftHeight, depth },
          { x, y: shaftTop + setbackHeight / 2, z, width: width * 0.78, height: setbackHeight, depth: depth * 0.78 },
          { x, y: setbackTop + penthouseHeight / 2, z, width: width * 0.42, height: penthouseHeight, depth: depth * 0.42 },
        );
        this.foundationTransforms.push({
          x, y: 0.35, z, width: width + 2.4, height: 0.25, depth: depth + 2.4,
        });
        this.addCollider(x, z, width / 2 + 1, depth / 2 + 1);
        this.addBuildingPortal(x, z, width, depth, 'DOWNTOWN TOWER LOBBY', false);
        this.createBuildingWindows(x, z, width, depth, height, 100 + towerIndex);
        this.rooftopSpireTransforms.push({
          x: x + width * (random() - 0.5) * 0.32,
          y: overallTop + 4.5,
          z: z + depth * (random() - 0.5) * 0.32,
          width: 0.28 + random() * 0.34,
          height: 9,
          depth: 0.28 + random() * 0.34,
          color: 0x52636a,
        });
        this.helipadTransforms.push(
          { x: x + width * 0.2, y: overallTop + 0.04, z, width: 5.2, height: 0.08, depth: 0.16, color: 0x67e1e9 },
          { x: x + width * 0.2, y: overallTop + 0.04, z, width: 0.16, height: 0.08, depth: 5.2, color: 0x67e1e9 },
          { x: x + width * 0.2, y: overallTop + 0.04, z, width: 2.7, height: 0.08, depth: 0.16, color: 0x67e1e9 },
        );
        const towerAccent = [0x43e7e1, 0xff59c7, 0xffc15d][towerIndex % 3];
        const towerTopWidth = width * 0.42;
        const towerTopDepth = depth * 0.42;
        for (const side of [-1, 1]) {
          this.buildingNeonTransforms.push({
            x: x + side * (width / 2 - 0.14),
            y: podiumHeight + shaftHeight / 2,
            z: z + depth / 2 + 0.06,
            width: 0.09,
            height: shaftHeight - 1,
            depth: 0.08,
            color: towerAccent,
          });
        }
        for (let bandY = 12; bandY < overallTop; bandY += 12.4) {
          this.buildingDetailTransforms.push(
            { x, y: bandY, z: z + depth / 2 + 0.04, width: width + 0.08, height: 0.13, depth: 0.12, color: 0x8c9ca3 },
            { x, y: bandY, z: z - depth / 2 - 0.04, width: width + 0.08, height: 0.13, depth: 0.12, color: 0x8c9ca3 },
          );
        }
        this.buildingDetailTransforms.push(
          { x, y: overallTop + 0.05, z, width: towerTopWidth + 0.3, height: 0.2, depth: towerTopDepth + 0.3, color: 0xe0d4c0 },
          { x: x + width * 0.28, y: overallTop + 0.48, z: z - depth * 0.1, width: 1.7, height: 0.74, depth: 1.3, color: 0x59666c },
          { x: x - width * 0.2, y: overallTop + 0.48, z: z - depth * 0.1, width: 1.7, height: 0.74, depth: 1.3, color: 0x59666c },
        );
        towerIndex++;
      }
    }
  }

  private addBuildingPortal(
    x: number,
    z: number,
    width: number,
    depth: number,
    name: string,
    mansion: boolean,
  ): void {
    const index = this.nextInteriorIndex++;
    const interiorX = 620 + index * 34;
    const interiorZ = 620;
    const interior = new THREE.Group();
    interior.name = `${name} Interior`;
    interior.position.set(interiorX, 0, interiorZ);
    this.buildPortalInterior(interior, interiorX, interiorZ, mansion, index);
    interior.visible = false;
    this.scene.add(interior);

    const marker = new THREE.Group();
    const frontZ = z + depth / 2 + 0.08;
    for (const side of [-1, 1]) {
      const post = new THREE.Mesh(this.portalFrameGeometry, this.portalFrameMaterial);
      post.position.set(x + side * 1.65, 1.42, frontZ);
      post.scale.set(0.13, 2.85, 0.16);
      marker.add(post);
    }
    const lintel = new THREE.Mesh(this.portalFrameGeometry, this.portalFrameMaterial);
    lintel.position.set(x, 2.84, frontZ);
    lintel.scale.set(3.42, 0.14, 0.16);
    marker.add(lintel);
    const threshold = new THREE.Mesh(this.portalFrameGeometry, this.portalFrameMaterial);
    threshold.position.set(x, 0.055, frontZ + 0.8);
    threshold.scale.set(3.2, 0.08, 1.25);
    marker.add(threshold);
    this.scene.add(marker);

    this.buildingPortals.push({
      x,
      z,
      width,
      depth,
      name,
      interior,
      marker,
      interiorX,
      interiorZ,
      mansion,
    });
  }

  private buildPortalInterior(
    interior: THREE.Group,
    centerX: number,
    centerZ: number,
    mansion: boolean,
    styleIndex: number,
  ): void {
    const materials = [
      this.interiorMaterials.wall,
      this.interiorMaterials.wood,
      this.interiorMaterials.darkWood,
      this.interiorMaterials.fabric,
      this.interiorMaterials.fabricAlt,
      this.interiorMaterials.rug,
      this.interiorMaterials.metal,
      this.interiorMaterials.light,
      this.interiorMaterials.white,
      this.interiorMaterials.bed,
      this.interiorMaterials.screen,
      this.villeMaterials.water,
    ];
    const batches = new Map<THREE.Material, FlatBoxTransform[]>(
      materials.map((material) => [material, []]),
    );
    const add = (
      x: number,
      y: number,
      z: number,
      width: number,
      height: number,
      depth: number,
      material: THREE.Material,
    ): void => {
      batches.get(material)?.push({ x, y, z, width, height, depth });
    };

    if (mansion) {
      add(0, 0.08, 2, 27, 0.16, 38, this.interiorMaterials.wall);
      add(-13.5, 2, 4, 0.3, 4, 32, this.interiorMaterials.wall);
      add(13.5, 2, 4, 0.3, 4, 32, this.interiorMaterials.wall);
      add(0, 2, -11.8, 27, 4, 0.3, this.interiorMaterials.wall);
      add(-8.8, 2, 11.6, 9.4, 4, 0.3, this.interiorMaterials.wall);
      add(8.8, 2, 11.6, 9.4, 4, 0.3, this.interiorMaterials.wall);
      for (const x of [-8.5, 0, 8.5]) {
        add(x, 1.8, 2.4, x === 0 ? 2 : 9, 3.6, 0.24, this.interiorMaterials.wall);
      }
      for (const x of [-8.5, 8.5]) {
        add(x, 1.8, -3.6, 9, 3.6, 0.24, this.interiorMaterials.wall);
      }
      add(0, 3.95, 2.4, 21, 0.12, 18.8, this.interiorMaterials.wood);
      add(0, 0.14, 5.2, 7.8, 0.08, 5.4, this.interiorMaterials.rug);
      add(-4.4, 0.52, 5.4, 5.2, 0.72, 1.2, styleIndex % 2 ? this.interiorMaterials.fabricAlt : this.interiorMaterials.fabric);
      add(-4.4, 1.02, 4.9, 5.1, 0.22, 0.35, this.interiorMaterials.white);
      add(-7.0, 0.72, 5.4, 0.42, 0.95, 1.2, this.interiorMaterials.fabric);
      add(-1.8, 0.72, 5.4, 0.42, 0.95, 1.2, this.interiorMaterials.fabric);
      add(-4.2, 0.44, 1.8, 2.6, 0.22, 1.35, this.interiorMaterials.wood);
      add(-4.2, 0.58, 1.8, 2.72, 0.08, 1.45, this.interiorMaterials.darkWood);
      add(5.1, 0.16, 4.3, 7.4, 0.08, 5.2, this.interiorMaterials.rug);
      add(5.1, 0.56, 4.1, 3.9, 0.18, 2.4, this.interiorMaterials.darkWood);
      for (const x of [3.2, 7.0]) {
        add(x, 0.42, 4.1, 0.62, 0.72, 0.62, this.interiorMaterials.wood);
        add(x, 0.42, 6.2, 0.62, 0.72, 0.62, this.interiorMaterials.wood);
      }
      add(0, 0.12, -1.7, 7.8, 0.08, 4.2, this.interiorMaterials.rug);
      add(0, 0.58, -1.7, 3.5, 0.92, 1.3, this.interiorMaterials.wood);
      add(0, 1.08, -1.7, 3.8, 0.12, 1.5, this.interiorMaterials.white);
      for (const x of [-1.6, 1.6]) {
        add(x, 0.43, -4.5, 0.65, 0.72, 0.65, this.interiorMaterials.fabricAlt);
      }
      for (const x of [-8.0, 8.0]) {
        add(x, 0.32, -6.9, 3.4, 0.48, 4.1, this.interiorMaterials.darkWood);
        add(x, 0.72, -6.9, 3.2, 0.28, 3.9, this.interiorMaterials.bed);
        add(x - 0.62, 0.88, -8.0, 0.9, 0.18, 0.72, this.interiorMaterials.white);
        add(x + 0.62, 0.88, -8.0, 0.9, 0.18, 0.72, this.interiorMaterials.white);
      }
      add(0, 0.12, 17.4, 25.8, 0.08, 9.2, this.interiorMaterials.wood);
      add(0, 0.24, 17.4, 7.2, 0.18, 4.2, this.villeMaterials.water);
      for (const x of [-11.2, 11.2]) {
        add(x, 1.65, 14.5, 0.18, 3.3, 0.18, this.interiorMaterials.wood);
        add(x, 3.28, 17.2, 0.18, 0.18, 5.6, this.interiorMaterials.darkWood);
      }
      add(0, 3.28, 14.5, 22.4, 0.18, 0.18, this.interiorMaterials.darkWood);
      for (const x of [-10.8, -8.1, 8.1, 10.8]) {
        add(x, 0.58, 15.1, 1.8, 0.16, 0.72, this.interiorMaterials.white);
        add(x, 0.92, 15.1, 1.8, 0.72, 0.16, this.interiorMaterials.white);
      }
      add(0, 2.9, 10.4, 7.6, 0.12, 0.18, this.interiorMaterials.light);
      this.addCollider(centerX - 13.25, centerZ + 4, 0.25, 16);
      this.addCollider(centerX + 13.25, centerZ + 4, 0.25, 16);
      this.addCollider(centerX, centerZ - 11.55, 13.25, 0.25);
      this.addCollider(centerX - 8.6, centerZ + 11.4, 4.6, 0.25);
      this.addCollider(centerX + 8.6, centerZ + 11.4, 4.6, 0.25);
      this.addCollider(centerX, centerZ + 11.4, 3.8, 0.25);
      this.addCollider(centerX - 8.5, centerZ + 2.4, 4.5, 0.15);
      this.addCollider(centerX, centerZ + 2.4, 1, 0.15);
      this.addCollider(centerX + 8.5, centerZ + 2.4, 4.5, 0.15);
      this.addCollider(centerX - 8.5, centerZ - 3.6, 4.5, 0.15);
      this.addCollider(centerX + 8.5, centerZ - 3.6, 4.5, 0.15);
      this.addCollider(centerX - 13.25, centerZ + 22, 5, 0.25);
      this.addCollider(centerX + 13.25, centerZ + 22, 5, 0.25);
      this.addCollider(centerX, centerZ + 22, 3.5, 0.25);
    } else {
      add(0, 0.08, 0, 14.5, 0.16, 14.5, this.interiorMaterials.wall);
      add(-7.15, 2, 0, 0.3, 4, 14.5, this.interiorMaterials.wall);
      add(7.15, 2, 0, 0.3, 4, 14.5, this.interiorMaterials.wall);
      add(0, 2, -7.15, 14.5, 4, 0.3, this.interiorMaterials.wall);
      add(-4.7, 2, 7.15, 4.9, 4, 0.3, this.interiorMaterials.wall);
      add(4.7, 2, 7.15, 4.9, 4, 0.3, this.interiorMaterials.wall);
      add(0, 3.95, 0, 13.8, 0.12, 13.8, this.interiorMaterials.light);
      add(0, 0.13, 0.5, 6.8, 0.08, 4.4, this.interiorMaterials.rug);
      add(-3.2, 0.54, 1.5, 4.1, 0.72, 1.2, this.interiorMaterials.fabric);
      add(-3.2, 1.04, 1.0, 4.0, 0.22, 0.34, this.interiorMaterials.white);
      add(0.2, 0.43, 0.3, 1.8, 0.22, 1.1, this.interiorMaterials.wood);
      add(3.6, 0.68, -3.2, 4.6, 1.3, 0.72, this.interiorMaterials.darkWood);
      add(3.6, 1.42, -3.2, 4.5, 0.16, 0.82, this.interiorMaterials.wood);
      for (const x of [-5.0, 5.0]) {
        add(x, 1.25, -5.8, 1.0, 2.4, 0.62, this.interiorMaterials.wood);
        add(x, 2.52, -5.8, 1.15, 0.12, 0.7, this.interiorMaterials.darkWood);
      }
      add(4.8, 0.6, 3.2, 2.6, 1.0, 1.3, this.interiorMaterials.wood);
      add(4.8, 1.14, 3.2, 2.8, 0.12, 1.5, this.interiorMaterials.white);
      add(-5.3, 1.2, -2.0, 0.65, 2.3, 0.75, this.interiorMaterials.metal);
      add(-5.3, 2.45, -2.0, 0.78, 0.2, 0.84, this.interiorMaterials.light);
      if (styleIndex % 3 === 0) {
        add(0, 0.65, -2.0, 2.6, 1.2, 1.1, this.interiorMaterials.fabricAlt);
        add(0, 1.32, -2.0, 2.7, 0.12, 1.2, this.interiorMaterials.white);
      } else {
        add(0, 0.52, -1.9, 3.0, 0.9, 1.2, this.interiorMaterials.wood);
        add(0, 1.02, -1.9, 3.1, 0.12, 1.3, this.interiorMaterials.darkWood);
      }
      this.addCollider(centerX - 7.0, centerZ, 0.25, 7.0);
      this.addCollider(centerX + 7.0, centerZ, 0.25, 7.0);
      this.addCollider(centerX, centerZ - 7.0, 7.0, 0.25);
      this.addCollider(centerX - 4.7, centerZ + 7.0, 2.4, 0.25);
      this.addCollider(centerX + 4.7, centerZ + 7.0, 2.4, 0.25);
      this.addCollider(centerX, centerZ + 7.0, 1.7, 0.25);
    }

    for (const [material, transforms] of batches) {
      if (transforms.length === 0) continue;
      const instances = new THREE.InstancedMesh(this.flatBoxGeometry, material, transforms.length);
      const dummy = new THREE.Object3D();
      for (let index = 0; index < transforms.length; index++) {
        const box = transforms[index];
        dummy.position.set(box.x, box.y, box.z);
        dummy.scale.set(box.width, box.height, box.depth);
        dummy.updateMatrix();
        instances.setMatrixAt(index, dummy.matrix);
      }
      instances.instanceMatrix.needsUpdate = true;
      instances.computeBoundingBox();
      instances.computeBoundingSphere();
      instances.castShadow = false;
      instances.receiveShadow = false;
      interior.add(instances);
    }
  }

  private findBuildingPortalInteraction(
    position: THREE.Vector3,
  ): { portal: BuildingPortal; inside: boolean } | null {
    const portals = this.activeBuildingPortal
      ? [this.activeBuildingPortal]
      : this.buildingPortals;
    for (const portal of portals) {
      const inside = portal === this.activeBuildingPortal;
      const centerX = inside ? portal.interiorX : portal.x;
      const centerZ = inside
        ? portal.interiorZ + (portal.mansion ? 8.5 : 5.2)
        : portal.z + portal.depth / 2 + 2.3;
      const dx = position.x - centerX;
      const dz = position.z - centerZ;
      if (dx * dx + dz * dz <= 3.1 * 3.1) return { portal, inside };
    }
    return null;
  }

  private buildVilleDistrict(): void {
    const mansions = [
      { x: -260, z: -260 },
      { x: -220, z: -260 },
      { x: -260, z: -220 },
      { x: -220, z: -220 },
    ];
    const walls: FlatBoxTransform[] = [];
    for (let index = 0; index < mansions.length; index++) {
      const { x, z } = mansions[index];
      const doorWidth = 4;
      const sideWidth = (22 - doorWidth) / 2;
      const sideCenter = (doorWidth + 22) / 4;
      walls.push(
        { x: x - sideCenter, y: 3.5, z: z + 8.8, width: sideWidth, height: 7, depth: 0.42 },
        { x: x + sideCenter, y: 3.5, z: z + 8.8, width: sideWidth, height: 7, depth: 0.42 },
        { x, y: 3.5, z: z - 8.8, width: 22, height: 7, depth: 0.42 },
        { x: x - 10.8, y: 3.5, z, width: 0.42, height: 7, depth: 18 },
        { x: x + 10.8, y: 3.5, z, width: 0.42, height: 7, depth: 18 },
        { x: x - 2.1, y: 2.0, z: z + 9.06, width: 0.18, height: 4, depth: 0.16 },
        { x: x + 2.1, y: 2.0, z: z + 9.06, width: 0.18, height: 4, depth: 0.16 },
        { x, y: 4.12, z: z + 9.06, width: 4.4, height: 0.2, depth: 0.16 },
      );
      for (const y of [1.8, 5.1]) {
        for (const windowX of [-6.5, 6.5]) {
          this.pushWindow(160 + index, {
            x: x + windowX,
            y,
            z: z + 9.06,
            width: 2.4,
            height: 1.9,
            rotation: 0,
          });
        }
        for (const side of [-1, 1]) {
          for (const windowZ of [-3.6, 3.6]) {
            this.pushWindow(160 + index, {
              x: x + side * 11.02,
              y,
              z: z + windowZ,
              width: 2.3,
              height: 1.9,
              rotation: Math.PI / 2,
            });
          }
        }
      }
      this.addFlatBox(x, 7.12, z, 22.8, 0.24, 18.8, this.villeMaterials.trim);
      this.addFlatBox(x, 0.13, z + 8, 6.2, 0.24, 3.4, this.villeMaterials.trim);
      this.addFlatBox(x, 0.045, z + 17, 7.2, 0.09, 15, this.villeMaterials.drive);
      for (const side of [-1, 1]) {
        this.addFlatBox(x + side * 12.2, 0.56, z + 14, 0.38, 1.12, 8, this.villeMaterials.gate);
        this.addFlatBox(x + side * 12.2, 0.65, z + 3, 0.38, 1.3, 11, this.villeMaterials.gate);
        this.addFlatBox(x + side * 8.2, 0.6, z + 14.5, 3.2, 1.1, 0.5, this.villeMaterials.hedge);
      }
      for (const side of [-1, 1]) {
        const gatePost = new THREE.Mesh(this.portalFrameGeometry, this.villeMaterials.gate);
        gatePost.position.set(x + side * 2.6, 1.1, z + 18.8);
        gatePost.scale.set(0.4, 2.2, 0.42);
        this.scene.add(gatePost);
      }
      this.addFlatBox(x, 0.82, z + 18.8, 4.5, 0.12, 0.24, this.villeMaterials.gate);
      this.addFlatBox(x - 7.2, 0.62, z + 6.2, 0.42, 0.12, 0.42, this.villeMaterials.sign);
      this.addFlatBox(x + 7.2, 0.62, z + 6.2, 0.42, 0.12, 0.42, this.villeMaterials.sign);

      this.addCollider(x - 10.8, z, 0.21, 9);
      this.addCollider(x + 10.8, z, 0.21, 9);
      this.addCollider(x, z - 8.8, 11, 0.21);
      this.addCollider(x - 6.5, z + 8.8, 4.5, 0.21);
      this.addCollider(x + 6.5, z + 8.8, 4.5, 0.21);
      this.addBuildingPortal(x, z, 22, 18, `VILLE MANSION ${index + 1}`, true);
    }
    this.addBoxInstances(walls, this.villeMaterials.wall);

    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 160;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Unable to create the VILLE district sign.');
    context.fillStyle = '#101d29';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.strokeStyle = '#54f5ec';
    context.lineWidth = 8;
    context.strokeRect(5, 5, canvas.width - 10, canvas.height - 10);
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillStyle = '#f0ffff';
    context.font = '900 76px Arial, sans-serif';
    context.fillText('VILLE', 256, 65);
    context.fillStyle = '#f5cb73';
    context.font = '700 22px Arial, sans-serif';
    context.fillText('MANSION DISTRICT', 256, 124);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(10, 3.1),
      new THREE.MeshBasicMaterial({ map: texture, toneMapped: false }),
    );
    sign.position.set(-240, 4.2, -205);
    this.scene.add(sign);
    this.addFlatBox(-246, 2.05, -205, 0.32, 4.1, 0.32, this.villeMaterials.gate);
    this.addFlatBox(-234, 2.05, -205, 0.32, 4.1, 0.32, this.villeMaterials.gate);
    this.addFlatBox(-240, 4.15, -205, 12.4, 0.24, 0.4, this.villeMaterials.gate);
  }

  private buildHouses(): void {
    const houses: Array<{ x: number; z: number; safehouse?: boolean; expansion?: boolean }> = [
      { x: -220, z: 220 },
      { x: -180, z: 220 },
      { x: -140, z: 220 },
      { x: -220, z: 180 },
      { x: -180, z: 180 },
      { x: -140, z: 180, safehouse: true },
      ...EAST_HOME_LOTS.map(({ x, z }) => ({ x, z, expansion: true })),
    ];
    const wallTransforms = this.houseMaterials.map((): FlatBoxTransform[] => []);
    const eastWallTransforms = this.houseMaterials.map((): FlatBoxTransform[] => []);
    const porchTransforms: FlatBoxTransform[] = [];
    const eastPorchTransforms: FlatBoxTransform[] = [];
    const drivewayTransforms: FlatBoxTransform[] = [];
    const eastDrivewayTransforms: FlatBoxTransform[] = [];
    const palmPositions: Array<{ x: number; z: number }> = [];
    const eastPalmPositions: Array<{ x: number; z: number }> = [];
    const roofMaterial = new THREE.MeshLambertMaterial({
      color: 0x4c5054,
      emissive: 0x151b29,
      emissiveIntensity: 0,
    });
    this.registerNightMaterial(roofMaterial, 0, 0.18);

    for (let index = 0; index < houses.length; index++) {
      const { x, z, safehouse = false, expansion = false } = houses[index];
      const upperFloor = safehouse;
      const materialIndex = index % this.houseMaterials.length;
      const houseWallTransforms = expansion
        ? eastWallTransforms[materialIndex]
        : wallTransforms[materialIndex];
      const wallY = 1.45;
      const wallDepth = 0.35;
      const doorwayWidth = safehouse ? 4.4 : 2.56;
      const doorwaySegmentWidth = (14 - doorwayWidth) / 2;
      const doorwaySegmentCenter = (doorwayWidth + 14) / 4;
      houseWallTransforms.push(
        { x: x - doorwaySegmentCenter, y: wallY, z: z + 6, width: doorwaySegmentWidth, height: 2.9, depth: wallDepth },
        { x: x + doorwaySegmentCenter, y: wallY, z: z + 6, width: doorwaySegmentWidth, height: 2.9, depth: wallDepth },
        { x, y: wallY, z: z - 6, width: 14, height: 2.9, depth: wallDepth },
        { x: x - 7, y: wallY, z, width: wallDepth, height: 2.9, depth: 12 },
        { x: x + 7, y: wallY, z, width: wallDepth, height: 2.9, depth: 12 },
        { x: x - doorwayWidth / 2, y: 1.25, z: z + 6.03, width: 0.14, height: 2.5, depth: 0.16 },
        { x: x + doorwayWidth / 2, y: 1.25, z: z + 6.03, width: 0.14, height: 2.5, depth: 0.16 },
        { x, y: 2.76, z: z + 6.03, width: doorwayWidth + 0.14, height: 0.18, depth: 0.16 },
      );
      for (const windowX of [-4.7, 4.7]) {
        this.pushWindow(50 + index, {
          x: x + windowX,
          y: 1.55,
          z: z + 6.23,
          width: 1.45,
          height: 1.05,
          rotation: 0,
        });
      }
      if (upperFloor) {
        houseWallTransforms.push(
          { x, y: 4.75, z: z + 5.15, width: 9.5, height: 2.5, depth: wallDepth },
          { x, y: 4.75, z: z - 5.15, width: 9.5, height: 2.5, depth: wallDepth },
          { x: x - 5.15, y: 4.75, z, width: wallDepth, height: 2.5, depth: 10 },
          { x: x + 5.15, y: 4.75, z, width: wallDepth, height: 2.5, depth: 10 },
        );
        this.pushWindow(50 + index, {
          x: x - 2.4, y: 4.85, z: z + 5.34, width: 1.5, height: 1.1, rotation: 0,
        });
        this.pushWindow(50 + index, {
          x: x + 2.4, y: 4.85, z: z + 5.34, width: 1.5, height: 1.1, rotation: 0,
        });
      }

      (expansion ? eastPorchTransforms : porchTransforms).push(
        { x, y: 0.11, z: z + 7.5, width: 6.2, height: 0.22, depth: 3 },
      );
      (expansion ? eastDrivewayTransforms : drivewayTransforms).push(
        { x, y: 0.045, z: z + 13.5, width: 8.5, height: 0.09, depth: 9 },
      );
      (expansion ? eastPalmPositions : palmPositions).push(
        { x: x - 8.5, z: z + 6 },
        { x: x + 8.5, z: z + 6 },
      );

      const roof = new THREE.Mesh(this.flatBoxGeometry, roofMaterial);
      roof.scale.set(14.4, 0.28, 12.4);
      roof.position.set(x, upperFloor ? 6.05 : 3.08, z);
      roof.castShadow = false;
      roof.receiveShadow = false;
      (expansion ? this.eastDistrictRoot : this.scene).add(roof);

      this.addCollider(x - doorwaySegmentCenter, z + 6, doorwaySegmentWidth / 2, 0.2);
      this.addCollider(x + doorwaySegmentCenter, z + 6, doorwaySegmentWidth / 2, 0.2);
      this.addCollider(x, z - 6, 7, 0.2);
      this.addCollider(x - 7, z, 0.2, 6);
      this.addCollider(x + 7, z, 0.2, 6);

      const interior = new THREE.Group();
      interior.name = safehouse ? 'Vance Safehouse Interior' : `Villa Interior ${index + 1}`;
      interior.position.set(x, 0, z);
      this.scene.add(interior);
      const interactions = this.buildHouseInterior(interior, safehouse);
      if (expansion) {
        const homeName = `EASTSIDE HOME ${index - 5}`;
        interactions.push(
          {
            kind: 'enter',
            name: homeName,
            action: 'ENTER HOUSE',
            x: 0,
            z: 8.8,
            destination: new THREE.Vector3(x, 0, z + 4.4),
          },
          {
            kind: 'exit',
            name: homeName,
            action: 'EXIT HOUSE',
            x: 0,
            z: 4.4,
            destination: new THREE.Vector3(x, 0, z + 8.8),
          },
        );
      }
      const record: HouseRecord = { x, z, interior, roof, safehouse, interactions };
      this.houses.push(record);
      if (safehouse) this.safehouse = record;
    }

    for (let index = 0; index < wallTransforms.length; index++) {
      this.addBoxInstances(wallTransforms[index], this.houseMaterials[index]);
      this.addBoxInstances(eastWallTransforms[index], this.houseMaterials[index], false, this.eastDistrictRoot);
    }
    this.addBoxInstances(porchTransforms, this.houseMaterials[0]);
    this.addBoxInstances(eastPorchTransforms, this.houseMaterials[0], false, this.eastDistrictRoot);
    this.addBoxInstances(drivewayTransforms, new THREE.MeshLambertMaterial({ color: 0x9c9b95 }));
    this.addBoxInstances(
      eastDrivewayTransforms,
      new THREE.MeshLambertMaterial({ color: 0x9c9b95 }),
      false,
      this.eastDistrictRoot,
    );
    this.addHousePalms(palmPositions);
    this.addHousePalms(eastPalmPositions, this.eastDistrictRoot);
  }

  private buildHouseInterior(interior: THREE.Group, safehouse: boolean): HouseInteractionPoint[] {
    const materials = Object.values(this.interiorMaterials);
    const transforms = new Map<THREE.Material, FlatBoxTransform[]>(
      materials.map((material) => [material, []]),
    );
    const add = (
      x: number,
      y: number,
      z: number,
      width: number,
      height: number,
      depth: number,
      material: THREE.Material,
    ): void => {
      transforms.get(material)?.push({ x, y, z, width, height, depth });
    };
    const mat = this.interiorMaterials;

    add(0, 0.1, 0, 13.6, 0.2, 11.6, mat.wall);
    add(-3.2, 0.45, 2.2, 3.7, 0.65, 1.15, mat.fabric);
    add(-3.2, 0.94, 1.65, 3.7, 0.65, 0.3, mat.fabric);
    add(-5.05, 0.62, 2.2, 0.35, 0.82, 1.15, mat.fabric);
    add(-1.35, 0.62, 2.2, 0.35, 0.82, 1.15, mat.fabric);
    add(0, 0.13, 2.6, 5.8, 0.06, 3.5, mat.rug);
    add(0.1, 0.45, 2.6, 2.2, 0.28, 1.15, mat.wood);
    add(0.1, 0.62, 2.6, 2.35, 0.08, 1.25, mat.darkWood);
    add(0, 1.9, -5.46, 2.4, 1.4, 0.16, mat.darkWood);
    add(0, 1.9, -5.35, 2.1, 1.12, 0.04, mat.screen);
    add(-5.9, 1.25, 2.2, 0.16, 2.4, 0.16, mat.metal);
    add(-5.9, 2.45, 2.2, 0.72, 0.22, 0.72, mat.light);
    add(5.95, 1.15, -4.55, 1.25, 2.2, 0.42, mat.wood);
    add(5.95, 0.75, -4.28, 1.28, 0.12, 0.12, mat.darkWood);
    add(5.95, 1.4, -4.28, 1.28, 0.12, 0.12, mat.darkWood);
    add(1.35, 0.58, -3.2, 2.5, 0.95, 1.35, mat.wood);
    add(1.35, 1.08, -3.2, 2.8, 0.12, 1.55, mat.white);
    add(1.35, 0.37, -4.5, 0.75, 0.65, 0.75, mat.metal);
    add(1.35, 0.76, -4.5, 0.58, 0.08, 0.58, mat.darkWood);
    add(4.5, 0.58, -3.7, 2.3, 0.95, 1.35, mat.wood);
    add(4.5, 1.08, -3.7, 2.5, 0.12, 1.55, mat.white);
    add(4.5, 0.65, -3.7, 0.85, 0.08, 0.68, mat.appliance);
    add(3.2, 0.55, -0.5, 2.3, 0.14, 1.45, mat.darkWood);
    for (const [x, z] of [[2.25, -0.5], [4.15, -0.5], [3.2, 0.5]]) {
      add(x, 0.42, z, 0.62, 0.75, 0.62, mat.wood);
    }

    add(-4.3, 0.32, -1.4, 2.6, 0.48, 3.3, mat.darkWood);
    add(-4.3, 0.68, -1.35, 2.45, 0.35, 3.05, mat.bed);
    add(-4.9, 0.9, -2.45, 0.9, 0.2, 0.72, mat.white);
    add(-3.7, 0.9, -2.45, 0.9, 0.2, 0.72, mat.white);
    add(-6.1, 1.15, -4.55, 1.2, 2.2, 0.72, mat.wood);
    add(-4.7, 0.65, 2.9, 2.2, 0.12, 0.8, mat.wood);
    add(-4.7, 1.18, 2.9, 1.1, 0.82, 0.12, mat.darkWood);
    add(-4.7, 1.22, 2.8, 0.86, 0.58, 0.06, mat.screen);
    add(5.65, 0.58, 2.6, 1.75, 0.95, 0.75, mat.white);
    add(5.65, 1.08, 2.6, 1.9, 0.12, 0.86, mat.appliance);
    add(5.65, 1.25, 4.45, 1.35, 2.25, 0.72, mat.appliance);
    add(-2.2, 1.2, -3.9, 0.68, 2.25, 0.78, mat.appliance);
    if (safehouse) add(0, 3.08, 0, 10.4, 0.18, 10.4, mat.wood);

    const fridgePivot = new THREE.Group();
    fridgePivot.position.set(-1.86, 1.2, -3.48);
    const fridgeDoor = new THREE.Mesh(this.flatBoxGeometry, mat.appliance);
    fridgeDoor.scale.set(0.65, 1.8, 0.08);
    fridgeDoor.position.x = -0.34;
    fridgePivot.add(fridgeDoor);
    interior.add(fridgePivot);

    for (const material of materials) {
      const boxes = transforms.get(material);
      if (!boxes || boxes.length === 0) continue;
      const instances = new THREE.InstancedMesh(this.flatBoxGeometry, material, boxes.length);
      const dummy = new THREE.Object3D();
      for (let i = 0; i < boxes.length; i++) {
        const box = boxes[i];
        dummy.position.set(box.x, box.y, box.z);
        dummy.scale.set(box.width, box.height, box.depth);
        dummy.updateMatrix();
        instances.setMatrixAt(i, dummy.matrix);
      }
      instances.instanceMatrix.needsUpdate = true;
      instances.computeBoundingBox();
      instances.computeBoundingSphere();
      instances.castShadow = false;
      instances.receiveShadow = false;
      interior.add(instances);
    }

    if (safehouse) {
      const stairs = new THREE.Mesh(this.flatBoxGeometry, mat.darkWood);
      stairs.scale.set(2.2, 0.2, 0.65);
      stairs.position.set(3.9, 0.18, 4.25);
      interior.add(stairs);
    }

    return [
      { kind: 'rest', name: 'SOFA', action: 'REST', x: -3.2, z: 2.2 },
      { kind: 'rest', name: 'BED', action: 'REST', x: -4.3, z: -1.4 },
      { kind: 'fridge', name: 'FRIDGE', action: 'GET A SNACK', x: -2.2, z: -3.9, fridgeDoor: fridgeDoor },
      ...(safehouse
        ? [{ kind: 'safehouse' as const, name: "VANCE'S SAFEHOUSE", action: 'SAVE / SET SPAWN', x: 0, z: 4.5 }]
        : []),
    ];
  }

  private addHousePalms(
    positions: Array<{ x: number; z: number }>,
    parent: THREE.Object3D = this.scene,
  ): void {
    if (positions.length === 0) return;
    const trunkGeometry = new THREE.CylinderGeometry(0.2, 0.28, 5.2, 6);
    const trunkMaterial = new THREE.MeshLambertMaterial({ color: 0x8c6349 });
    const frondGeometry = new THREE.BoxGeometry(2.8, 0.1, 0.36);
    const frondMaterial = new THREE.MeshLambertMaterial({ color: 0x44875b });
    const trunks = new THREE.InstancedMesh(trunkGeometry, trunkMaterial, positions.length);
    const fronds = new THREE.InstancedMesh(frondGeometry, frondMaterial, positions.length * 5);
    const dummy = new THREE.Object3D();
    let frondIndex = 0;
    for (let index = 0; index < positions.length; index++) {
      const position = positions[index];
      dummy.position.set(position.x, 2.6, position.z);
      dummy.updateMatrix();
      trunks.setMatrixAt(index, dummy.matrix);
      for (let angle = 0; angle < 5; angle++) {
        dummy.position.set(position.x, 5.1, position.z);
        dummy.rotation.set(0.18, angle * Math.PI * 2 / 5, (angle % 2 === 0 ? 1 : -1) * 0.16);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        fronds.setMatrixAt(frondIndex++, dummy.matrix);
      }
      this.addCollider(position.x, position.z, 0.36, 0.36);
    }
    trunks.instanceMatrix.needsUpdate = true;
    fronds.instanceMatrix.needsUpdate = true;
    parent.add(trunks, fronds);
  }

  private addPark(x: number, z: number): void {
    const path = new THREE.MeshLambertMaterial({ color: 0xe2d6bb });
    this.addFlatBox(x, 0.01, z, 3.2, 0.02, 20.5, path);
    this.addFlatBox(x, 0.01, z, 20.5, 0.02, 3.2, path);

    for (const offsetX of [-8, -5, 5, 8]) {
      for (const offsetZ of [-8, 8]) this.addTree(x + offsetX, z + offsetZ);
    }
    for (const offsetX of [-8, 8]) {
      for (const offsetZ of [-5, 5]) this.addTree(x + offsetX, z + offsetZ);
    }

    const benchMaterial = new THREE.MeshLambertMaterial({ color: 0x9b6946 });
    for (const offset of [-6, 6]) {
      const bench = new THREE.Mesh(this.parkBenchGeometry, benchMaterial);
      bench.position.set(x + offset, 0.68, z + 5.1);
      bench.castShadow = false;
      this.scene.add(bench);
      this.addCollider(x + offset, z + 5.1, 1.2, 0.24);
    }
  }

  private addTree(x: number, z: number): void {
    this.treePlacements.push({ x, z });
    this.addCollider(x, z, 0.52, 0.52);
  }

  private addTreeInstances(
    positions: Array<{ x: number; z: number }> = this.treePlacements,
    parent: THREE.Object3D = this.scene,
  ): void {
    if (positions.length === 0) return;
    const trunks = new THREE.InstancedMesh(this.treeTrunkGeometry, this.treeTrunkMaterial, positions.length);
    const foliage = new THREE.InstancedMesh(
      this.foliageGeometry,
      this.foliageMaterial,
      positions.length * 3,
    );
    const foliageColors = [
      new THREE.Color(0x4ea862),
      new THREE.Color(0x68bb68),
      new THREE.Color(0x347e58),
    ];
    const dummy = new THREE.Object3D();
    for (let index = 0; index < positions.length; index++) {
      const { x, z } = positions[index];
      dummy.position.set(x, 1.25, z);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      trunks.setMatrixAt(index, dummy.matrix);
      for (let tier = 0; tier < foliageColors.length; tier++) {
        dummy.position.set(x, 2.65 + tier * 0.72, z);
        dummy.scale.setScalar(1 - tier * 0.12);
        dummy.updateMatrix();
        const foliageIndex = index * foliageColors.length + tier;
        foliage.setMatrixAt(foliageIndex, dummy.matrix);
        foliage.setColorAt(foliageIndex, foliageColors[tier]);
      }
    }
    trunks.instanceMatrix.needsUpdate = true;
    foliage.instanceMatrix.needsUpdate = true;
    if (foliage.instanceColor) foliage.instanceColor.needsUpdate = true;
    parent.add(trunks, foliage);
  }

  private createBuildingWindows(
    x: number,
    z: number,
    width: number,
    depth: number,
    height: number,
    index: number,
    bottomY = 0,
  ): void {
    const floorCount = Math.floor(height / 3.1);
    const highRise = height > 20;
    const floorStep = highRise ? 2 : 1;
    const columnsFront = Math.max(2, Math.floor(width / (highRise ? 5.2 : 2.7)));
    const columnsSide = Math.max(2, Math.floor(depth / (highRise ? 5.2 : 2.7)));
    const windowSize = highRise ? 1.8 : 1.05;
    for (let floor = bottomY > 0 ? 0 : 1; floor < floorCount; floor += floorStep) {
      const y = bottomY + 0.18 + floor * 3.1 + 1.85;
      for (let column = 0; column < columnsFront; column++) {
        const windowX = x - width / 2 + (column + 0.5) * (width / columnsFront);
        for (const side of [-1, 1]) {
          this.pushWindow(index, {
            x: windowX, y, z: z + side * (depth / 2 + 0.045),
            width: Math.min(windowSize, width / columnsFront - 0.45), height: windowSize, rotation: 0,
          });
        }
      }
      for (let column = 0; column < columnsSide; column++) {
        const windowZ = z - depth / 2 + (column + 0.5) * (depth / columnsSide);
        for (const side of [-1, 1]) {
          this.pushWindow(index, {
            x: x + side * (width / 2 + 0.045), y, z: windowZ,
            width: Math.min(windowSize, depth / columnsSide - 0.45), height: windowSize, rotation: Math.PI / 2,
          });
        }
      }
    }
  }

  private pushWindow(index: number, transform: WindowTransform): void {
    const materialGroup = (index + Math.floor(transform.y / 3.1)) % 5 === 0 ? 2 : index % 4 === 0 ? 1 : 0;
    this.windowTransforms[materialGroup].push(transform);
  }

  private addWindows(): void {
    const dummy = new THREE.Object3D();
    const windowColors = [0xffe6a8, 0xb8e6f4, 0x657d89];
    const chunkCount = Math.ceil((CITY_LIMIT * 2) / BUILDING_CHUNK_SIZE);
    const chunks = new Map<number, {
      root: THREE.Group;
      x: number;
      z: number;
    }>();
    for (const chunk of this.buildingChunks) {
      chunks.set(this.getBuildingChunkIndex(chunk.x, chunk.z), chunk);
    }

    const windowsByChunk = new Map<number, Array<{ transform: WindowTransform; color: number }>>();
    for (let group = 0; group < this.windowTransforms.length; group++) {
      for (const transform of this.windowTransforms[group]) {
        const chunkIndex = this.getBuildingChunkIndex(transform.x, transform.z);
        const windows = windowsByChunk.get(chunkIndex);
        if (windows) windows.push({ transform, color: windowColors[group] });
        else windowsByChunk.set(chunkIndex, [{ transform, color: windowColors[group] }]);
      }
    }

    for (const [chunkIndex, windows] of windowsByChunk) {
      let chunk = chunks.get(chunkIndex);
      if (!chunk) {
        const chunkX = chunkIndex % chunkCount;
        const chunkZ = Math.floor(chunkIndex / chunkCount);
        chunk = {
          root: new THREE.Group(),
          x: -CITY_LIMIT + BUILDING_CHUNK_SIZE * (chunkX + 0.5),
          z: -CITY_LIMIT + BUILDING_CHUNK_SIZE * (chunkZ + 0.5),
        };
        this.scene.add(chunk.root);
        this.buildingChunks.push(chunk);
        chunks.set(chunkIndex, chunk);
      }

      const instances = new THREE.InstancedMesh(this.windowGeometry, this.windowFacadeMaterial, windows.length);
      const color = new THREE.Color();
      for (let index = 0; index < windows.length; index++) {
        const { transform, color: tint } = windows[index];
        dummy.position.set(transform.x, transform.y, transform.z);
        dummy.rotation.set(0, transform.rotation, 0);
        dummy.scale.set(transform.width, transform.height, 1);
        dummy.updateMatrix();
        instances.setMatrixAt(index, dummy.matrix);
        color.setHex(tint);
        instances.setColorAt(index, color);
      }
      instances.instanceMatrix.needsUpdate = true;
      if (instances.instanceColor) instances.instanceColor.needsUpdate = true;
      chunk.root.add(instances);
    }
  }

  private buildStreetlights(): void {
    const poleMaterial = new THREE.MeshLambertMaterial({ color: 0x52636a });
    const lampMaterial = new THREE.MeshLambertMaterial({
      color: 0xffedbb,
      emissive: 0xffc763,
      emissiveIntensity: 0.42,
    });
    this.registerNightMaterial(lampMaterial, 0.42, 2.8);
    const poleGeometry = new THREE.CylinderGeometry(0.09, 0.13, 5.5, 8);
    const armGeometry = new THREE.BoxGeometry(1.35, 0.12, 0.12);
    const lampGeometry = new THREE.SphereGeometry(0.27, 8, 6);
    const positions: Array<{ x: number; z: number; offsetX: number; offsetZ: number }> = [];
    for (let x = -ROAD_CENTER_LIMIT; x <= ROAD_CENTER_LIMIT; x += 80) {
      for (let z = -ROAD_CENTER_LIMIT; z <= ROAD_CENTER_LIMIT; z += 80) {
        for (const offset of [-8.2, 8.2]) positions.push({ x, z, offsetX: offset, offsetZ: offset });
      }
    }
    for (const center of HIGHWAY_CENTERS) {
      for (let along = -ROAD_CENTER_LIMIT + 40; along < ROAD_CENTER_LIMIT; along += 120) {
        for (const edge of [-1, 1]) {
          const offset = edge * (HIGHWAY_WIDTH / 2 + 5);
          positions.push({ x: along, z: center, offsetX: 0, offsetZ: offset });
          positions.push({ x: center, z: along, offsetX: offset, offsetZ: 0 });
        }
      }
    }

    const poles = new THREE.InstancedMesh(poleGeometry, poleMaterial, positions.length);
    const arms = new THREE.InstancedMesh(armGeometry, poleMaterial, positions.length);
    const lamps = new THREE.InstancedMesh(lampGeometry, lampMaterial, positions.length);
    const dummy = new THREE.Object3D();
    for (let index = 0; index < positions.length; index++) {
      const { x, z, offsetX, offsetZ } = positions[index];
      dummy.position.set(x + offsetX, 2.75, z + offsetZ);
      dummy.scale.set(1, 1, 1);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      poles.setMatrixAt(index, dummy.matrix);

      dummy.position.set(x + offsetX + (offsetX < 0 ? 0.48 : -0.48), 5.32, z + offsetZ);
      dummy.updateMatrix();
      arms.setMatrixAt(index, dummy.matrix);

      dummy.position.set(x + offsetX + (offsetX < 0 ? 1.05 : -1.05), 5.15, z + offsetZ);
      dummy.scale.set(1.1, 0.6, 0.75);
      dummy.updateMatrix();
      lamps.setMatrixAt(index, dummy.matrix);
      this.addCollider(x + offsetX, z + offsetZ, 0.28, 0.28);
    }
    poles.instanceMatrix.needsUpdate = true;
    arms.instanceMatrix.needsUpdate = true;
    lamps.instanceMatrix.needsUpdate = true;
    this.scene.add(poles, arms, lamps);
  }

  private addFlatBox(
    x: number,
    y: number,
    z: number,
    width: number,
    height: number,
    depth: number,
    material: THREE.Material,
  ): void {
    const mesh = new THREE.Mesh(this.flatBoxGeometry, material);
    mesh.position.set(x, y, z);
    mesh.scale.set(width, height, depth);
    mesh.receiveShadow = false;
    this.scene.add(mesh);
  }

  private addBoxInstances(
    transforms: FlatBoxTransform[],
    material: THREE.Material,
    receiveShadow = false,
    parent: THREE.Object3D = this.scene,
  ): void {
    if (transforms.length === 0) return;
    const instances = new THREE.InstancedMesh(this.flatBoxGeometry, material, transforms.length);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < transforms.length; i++) {
      const box = transforms[i];
      dummy.position.set(box.x, box.y, box.z);
      dummy.scale.set(box.width, box.height, box.depth);
      dummy.updateMatrix();
      instances.setMatrixAt(i, dummy.matrix);
    }
    instances.instanceMatrix.needsUpdate = true;
    instances.receiveShadow = receiveShadow;
    parent.add(instances);
  }

  private findHouseInteraction(position: THREE.Vector3): HouseInteractionPoint | null {
    let nearest: HouseInteractionPoint | null = null;
    let nearestDistanceSq = 3.1 * 3.1;
    for (const house of this.houses) {
      for (const interaction of house.interactions) {
        const dx = interaction.x + house.x - position.x;
        const dz = interaction.z + house.z - position.z;
        const distanceSq = dx * dx + dz * dz;
        if (distanceSq < nearestDistanceSq) {
          nearest = interaction;
          nearestDistanceSq = distanceSq;
        }
      }
    }
    return nearest;
  }

  private seeded(seed: number): () => number {
    let state = seed >>> 0;
    return () => {
      state = (state * 1664525 + 1013904223) >>> 0;
      return state / 0x100000000;
    };
  }
}
