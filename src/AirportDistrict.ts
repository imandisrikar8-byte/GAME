import * as THREE from 'three';
import { CharacterMesh } from './CharacterMesh';
import type { Player } from './Player';

type AirportBuildingKind = 'terminal' | 'concourse' | 'tower' | 'hangar' | 'vip' | 'cargo' | 'garage';
type AirportVehicleKind = 'jet' | 'prop' | 'executive' | 'helicopter' | 'tug' | 'cart' | 'fuel';
type AirportCollider = (x: number, z: number, halfX: number, halfZ: number, minY?: number, maxY?: number) => void;
type AirportVehicleCollisionResult = {
  collided: boolean;
  normalX: number;
  normalZ: number;
  penetration: number;
};
type AirportVehicleCollisionResolver = (
  position: THREE.Vector3,
  deltaX: number,
  deltaZ: number,
  yaw: number,
  halfWidth: number,
  halfLength: number,
  result: AirportVehicleCollisionResult,
  blockWater?: boolean,
) => void;

type AirportBuilding = {
  id: string;
  name: string;
  kind: AirportBuildingKind;
  x: number;
  z: number;
  width: number;
  depth: number;
  height: number;
  doorWidth: number;
  root: THREE.Group;
  roof: THREE.Mesh;
  frontWall: THREE.Group;
  interior: THREE.Group;
  door: THREE.Vector3;
  entry: THREE.Vector3;
  exit: THREE.Vector3;
  elevator: THREE.Vector3;
  elevatorLevels: number[];
};

type AirportVehicle = {
  name: string;
  kind: AirportVehicleKind;
  root: THREE.Group;
  speed: number;
  maxSpeed: number;
  durability: number;
  yaw: number;
  yawSpeed: number;
  verticalSpeed: number;
  groundHeight: number;
  rotor: THREE.Group | null;
  propellers: THREE.Group[];
  afterburner: THREE.Mesh | null;
  collisionCooldown: number;
};

type FlyoverRoute = {
  root: THREE.Group;
  start: number;
  end: number;
  fixed: number;
  altitude: number;
  speed: number;
  phase: number;
  axis: 'x' | 'z';
};

type AircraftLandingPad = {
  x: number;
  z: number;
  halfWidth: number;
  halfDepth: number;
  elevation: number;
};

type AirportNpc = {
  character: CharacterMesh;
  buildingId: string | null;
  x: number;
  z: number;
  phase: number;
  radius: number;
  speed: number;
};

type FurnitureBox = {
  x: number;
  y: number;
  z: number;
  width: number;
  height: number;
  depth: number;
  material: THREE.Material;
  rotation?: number;
};

export type AirportInteraction = {
  kind: 'building' | 'elevator' | 'vehicle';
  action: string;
  name: string;
};

export type AirportVehicleStatus = {
  name: string;
  kind: AirportVehicleKind;
  speedKmh: number;
  durability: number;
  yaw: number;
  altitude: number;
};

const BOX = new THREE.BoxGeometry(1, 1, 1);
const FLOOR = new THREE.PlaneGeometry(1, 1);
const AIRCRAFT_ENGINE = new THREE.CylinderGeometry(0.8, 0.8, 2.2, 10);
const AIRCRAFT_FUSELAGE = new THREE.CylinderGeometry(0.34, 0.54, 9.2, 10, 1);
const AIRCRAFT_NOSE = new THREE.ConeGeometry(0.43, 2.2, 10);
const AIRCRAFT_CANOPY = new THREE.SphereGeometry(1, 10, 8);
const AIRCRAFT_ENGINE_RING = new THREE.TorusGeometry(0.42, 0.07, 5, 12);
const AIRCRAFT_AFTERBURNER = new THREE.ConeGeometry(0.38, 2.6, 8);
const AIRCRAFT_WING = (() => {
  const shape = new THREE.Shape();
  shape.moveTo(-0.5, -0.8);
  shape.lineTo(-5.5, 1.4);
  shape.lineTo(-5.5, 2.35);
  shape.lineTo(-0.5, 1.15);
  shape.lineTo(0.5, 1.15);
  shape.lineTo(5.5, 2.35);
  shape.lineTo(5.5, 1.4);
  shape.lineTo(0.5, -0.8);
  shape.closePath();
  return new THREE.ExtrudeGeometry(shape, {
    depth: 0.12,
    bevelEnabled: true,
    bevelSegments: 1,
    steps: 1,
    bevelSize: 0.035,
    bevelThickness: 0.035,
  });
})();
const AIRPORT_GROUND = new THREE.MeshLambertMaterial({ color: 0x77836d });
const ASPHALT = new THREE.MeshLambertMaterial({ color: 0x343b43 });
const TAXIWAY = new THREE.MeshLambertMaterial({ color: 0x4a5054 });
const MARKING = new THREE.MeshBasicMaterial({ color: 0xf3edc4 });
const WALL = new THREE.MeshStandardMaterial({ color: 0xc5cbd0, roughness: 0.72, metalness: 0.12 });
const TERMINAL_WALL = new THREE.MeshStandardMaterial({ color: 0xb9cbd1, roughness: 0.42, metalness: 0.3 });
const HANGAR_WALL = new THREE.MeshStandardMaterial({ color: 0x7d8b94, roughness: 0.8, metalness: 0.18 });
const FLOOR_MATERIAL = new THREE.MeshLambertMaterial({ color: 0x8e9694 });
const DARK_FLOOR = new THREE.MeshLambertMaterial({ color: 0x41494c });
const COUNTER = new THREE.MeshLambertMaterial({ color: 0x353d49 });
const SEAT = new THREE.MeshLambertMaterial({ color: 0x38677a });
const SEAT_ALT = new THREE.MeshLambertMaterial({ color: 0x765573 });
const METAL = new THREE.MeshLambertMaterial({ color: 0x84939a });
const WOOD = new THREE.MeshLambertMaterial({ color: 0x795b43 });
const CRATE = new THREE.MeshLambertMaterial({ color: 0x94734e });
const SCREEN = new THREE.MeshBasicMaterial({ color: 0x40e9e9, toneMapped: false });
const WARM_LIGHT = new THREE.MeshBasicMaterial({ color: 0xffc96a, toneMapped: false });
const GLASS = new THREE.MeshBasicMaterial({ color: 0x78d8e8, transparent: true, opacity: 0.24, side: THREE.DoubleSide });
const RUNWAY_LIGHT = new THREE.MeshBasicMaterial({ color: 0xbfe9ff, toneMapped: false });
const TAXI_LIGHT = new THREE.MeshBasicMaterial({ color: 0x45ffb3, toneMapped: false });
const RED_LIGHT = new THREE.MeshBasicMaterial({ color: 0xff455d, toneMapped: false });
const CONTRAIL = new THREE.MeshBasicMaterial({
  color: 0xd7f2ff,
  transparent: true,
  opacity: 0.12,
  depthWrite: false,
  toneMapped: false,
});
const NAV_LIGHT_GEOMETRY = new THREE.SphereGeometry(0.34, 6, 5);
const VEHICLE_WHITE = new THREE.MeshLambertMaterial({ color: 0xe7e6dd });
const VEHICLE_BLUE = new THREE.MeshLambertMaterial({ color: 0x2d83ad });
const VEHICLE_RED = new THREE.MeshLambertMaterial({ color: 0xbd4941 });
const JET_BODY = new THREE.MeshLambertMaterial({ color: 0xd8dfe3 });
const JET_WING = new THREE.MeshLambertMaterial({ color: 0x929fa7 });
const STUNT_BODY = new THREE.MeshStandardMaterial({ color: 0x252c44, metalness: 0.62, roughness: 0.28 });
const STUNT_TRIM = new THREE.MeshBasicMaterial({ color: 0x38f2ed, toneMapped: false });
const AIRCRAFT_CANOPY_MATERIAL = new THREE.MeshStandardMaterial({
  color: 0x247895,
  metalness: 0.42,
  roughness: 0.14,
  transparent: true,
  opacity: 0.82,
});
const AIRCRAFT_METAL = new THREE.MeshStandardMaterial({
  color: 0x28344c,
  metalness: 0.76,
  roughness: 0.24,
});
const AIRCRAFT_NEON = new THREE.MeshBasicMaterial({ color: 0x52fff1, toneMapped: false });
const AIRCRAFT_ENGINE_GLOW = new THREE.MeshBasicMaterial({
  color: 0x7ceeff,
  transparent: true,
  opacity: 0.8,
  blending: THREE.AdditiveBlending,
  depthWrite: false,
  toneMapped: false,
});
const AIRCRAFT_FLAME = new THREE.MeshBasicMaterial({
  color: 0xff8a36,
  transparent: true,
  opacity: 0.9,
  blending: THREE.AdditiveBlending,
  depthWrite: false,
  toneMapped: false,
});
const AIRCRAFT_NAV_RED = new THREE.MeshBasicMaterial({ color: 0xff435f, toneMapped: false });
const AIRCRAFT_NAV_GREEN = new THREE.MeshBasicMaterial({ color: 0x4cffbd, toneMapped: false });
const EXEC_BODY = new THREE.MeshStandardMaterial({ color: 0xd9e1e4, metalness: 0.52, roughness: 0.3 });
const COCKPIT = new THREE.MeshStandardMaterial({ color: 0x153b55, metalness: 0.35, roughness: 0.2 });
const COLLIDER_WALL_HEIGHT = 52;
const MAX_AIRCRAFT_ALTITUDE = 180;
const AIRPORT_MIN_X = -2020;
const AIRPORT_MAX_X = -520;
const AIRPORT_MIN_Z = -420;
const AIRPORT_MAX_Z = 420;
const FLIGHT_KEYS = [
  'KeyW', 'KeyS', 'KeyA', 'KeyD', 'KeyU', 'Space', 'ControlLeft', 'ControlRight', 'ShiftLeft', 'ShiftRight',
];
const AIRPORT_STUNT_RAMPS = [
  { start: -1880, peak: -1850, end: -1820, z: -320 },
  { start: -1230, peak: -1200, end: -1170, z: 320 },
];

function addBox(
  root: THREE.Group,
  x: number,
  y: number,
  z: number,
  width: number,
  height: number,
  depth: number,
  material: THREE.Material,
  rotationY = 0,
): THREE.Mesh {
  const mesh = new THREE.Mesh(BOX, material);
  mesh.position.set(x, y, z);
  mesh.scale.set(width, height, depth);
  mesh.rotation.y = rotationY;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  root.add(mesh);
  return mesh;
}

function setInstanceTransform(mesh: THREE.InstancedMesh, index: number, box: FurnitureBox): void {
  const position = new THREE.Vector3(box.x, box.y, box.z);
  const rotation = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, box.rotation ?? 0, 0));
  const scale = new THREE.Vector3(box.width, box.height, box.depth);
  mesh.setMatrixAt(index, new THREE.Matrix4().compose(position, rotation, scale));
}

export class AirportDistrict {
  private readonly buildings: AirportBuilding[] = [];
  private readonly vehicles: AirportVehicle[] = [];
  private readonly pedestrians: AirportNpc[] = [];
  private readonly keys = new Set<string>();
  private readonly groundRoot = new THREE.Group();
  private readonly runwayRoot = new THREE.Group();
  private readonly streetRoot = new THREE.Group();
  private readonly startPadRoot = new THREE.Group();
  private readonly landingPadRoot = new THREE.Group();
  private readonly flyoverRoot = new THREE.Group();
  private readonly currentPosition = new THREE.Vector3();
  private readonly playerPositionScratch = new THREE.Vector3();
  private activeBuilding: AirportBuilding | null = null;
  private activeVehicle: AirportVehicle | null = null;
  private frameTime = 0;
  private readonly flyoverJets: FlyoverRoute[] = [];
  private readonly aircraftLandingPads: AircraftLandingPad[] = [];
  private readonly collider: AirportCollider;
  private readonly mountainGroundHeight: (x: number, z: number) => number | null;
  private readonly resolveAircraftMovement: AirportVehicleCollisionResolver;
  private readonly collisionPosition = new THREE.Vector3();
  private readonly collisionResult: AirportVehicleCollisionResult = {
    collided: false,
    normalX: 0,
    normalZ: 0,
    penetration: 0,
  };

  constructor(
    scene: THREE.Scene,
    addCollider: AirportCollider,
    mountainGroundHeight: (x: number, z: number) => number | null,
    resolveAircraftMovement: AirportVehicleCollisionResolver,
  ) {
    this.collider = addCollider;
    this.mountainGroundHeight = mountainGroundHeight;
    this.resolveAircraftMovement = resolveAircraftMovement;
    this.buildAirportGround();
    this.buildRoadNetwork();
    this.buildRunways();
    this.buildBuildings();
    this.buildJetBridgesAndAirliners();
    this.buildStartPad();
    this.buildCityLandingPads();
    this.buildVehicles(scene);
    this.buildFlyovers();
    this.buildPedestrians(scene);
    scene.add(this.groundRoot, this.runwayRoot, this.streetRoot, this.startPadRoot, this.landingPadRoot, this.flyoverRoot);
    for (const building of this.buildings) {
      scene.add(building.root, building.interior);
    }

    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.clearKeys);
  }

  get isDriving(): boolean {
    return this.activeVehicle !== null;
  }

  get vehicleStatus(): AirportVehicleStatus | null {
    if (!this.activeVehicle) return null;
    return {
      name: this.activeVehicle.name,
      kind: this.activeVehicle.kind,
      speedKmh: Math.round(Math.abs(this.activeVehicle.speed) * 3.6),
      durability: this.activeVehicle.durability,
      yaw: this.activeVehicle.yaw,
      altitude: Math.max(0, this.activeVehicle.root.position.y - this.activeVehicle.groundHeight),
    };
  }

  damageDrivenVehicle(amount: number): number {
    if (!this.activeVehicle) return 100;
    if (amount > 0) {
      this.activeVehicle.durability = Math.max(0, this.activeVehicle.durability - amount);
    }
    return this.activeVehicle.durability;
  }

  getPlayerPosition(fallback: THREE.Vector3, target: THREE.Vector3): THREE.Vector3 {
    if (!this.activeVehicle) return target.copy(fallback);
    this.activeVehicle.root.updateMatrixWorld(true);
    return this.activeVehicle.root.getWorldPosition(target);
  }

  getDistrictName(x: number, z: number): string | null {
    return x >= AIRPORT_MIN_X && x <= AIRPORT_MAX_X && z >= AIRPORT_MIN_Z && z <= AIRPORT_MAX_Z
      ? 'NEON CITY INTERNATIONAL AIRPORT'
      : null;
  }

  getInteractionPrompt(position: THREE.Vector3): AirportInteraction | null {
    if (this.activeVehicle) {
      const vehicle = this.activeVehicle;
      const aircraft = vehicle.kind === 'jet' || vehicle.kind === 'prop'
        || vehicle.kind === 'executive' || vehicle.kind === 'helicopter';
      const safeExit = aircraft && vehicle.root.position.y > vehicle.groundHeight + 5
        ? true
        : vehicle.root.position.y <= vehicle.groundHeight + 5
        || (vehicle.kind === 'helicopter'
          && Math.abs(vehicle.root.position.x + 860) < 20
          && Math.abs(vehicle.root.position.z + 250) < 20
          && vehicle.root.position.y <= 15);
      return {
        kind: 'vehicle',
        action: safeExit
          ? aircraft && vehicle.root.position.y > vehicle.groundHeight + 5
            ? 'EJECT / PARACHUTE'
            : `EXIT ${aircraft ? 'AIRCRAFT' : 'VEHICLE'}`
          : 'LAND BEFORE EXITING',
        name: vehicle.name,
      };
    }

    if (this.activeBuilding && this.isInsideBuilding(this.activeBuilding, position)) {
      const building = this.activeBuilding;
      if (building.elevatorLevels.length > 1 && this.isNearPoint(position, building.elevator, 3.2)) {
        const nextLevel = this.getNextElevatorLevel(building, position.y);
        return {
          kind: 'elevator',
          action: nextLevel > position.y ? `ELEVATOR TO LEVEL ${building.elevatorLevels.indexOf(nextLevel) + 1}` : 'ELEVATOR TO LOBBY',
          name: building.kind === 'tower' ? 'ATC OBSERVATION DECK' : building.kind === 'vip' ? 'VIP ROOFTOP HELIPAD' : 'PARKING GARAGE',
        };
      }
      if (this.isNearPoint(position, building.exit, 4.2)) {
        return { kind: 'building', action: 'EXIT BUILDING', name: building.name };
      }
    }

    for (const building of this.buildings) {
      if (!this.activeBuilding && this.isNearPoint(position, building.door, 4.1)) {
        return { kind: 'building', action: 'ENTER BUILDING', name: building.name };
      }
    }

    let nearest: AirportVehicle | null = null;
    let nearestDistanceSq = 5.2 * 5.2;
    for (const vehicle of this.vehicles) {
      const distanceSq = vehicle.root.position.distanceToSquared(position);
      if (distanceSq < nearestDistanceSq) {
        nearest = vehicle;
        nearestDistanceSq = distanceSq;
      }
    }
    if (nearest) {
      return {
        kind: 'vehicle',
        action: nearest.kind === 'jet' || nearest.kind === 'prop' || nearest.kind === 'executive'
          ? 'FLY AIRCRAFT'
          : nearest.kind === 'helicopter' ? 'BOARD HELICOPTER' : 'DRIVE VEHICLE',
        name: nearest.name,
      };
    }
    return null;
  }

  useInteraction(position: THREE.Vector3, player: Player): string | null {
    const interaction = this.getInteractionPrompt(position);
    if (!interaction) return null;

    if (interaction.kind === 'vehicle' && this.activeVehicle) {
      if (interaction.action === 'LAND BEFORE EXITING') return 'LAND THE AIRCRAFT BEFORE EXITING';
      const vehicle = this.activeVehicle;
      const exitPosition = vehicle.root.position.clone();
      exitPosition.x += Math.cos(vehicle.yaw) * 2.4;
      exitPosition.z += Math.sin(vehicle.yaw) * 2.4;
      const parachuting = exitPosition.y > vehicle.groundHeight + 5
        && (vehicle.kind === 'jet' || vehicle.kind === 'prop'
          || vehicle.kind === 'executive' || vehicle.kind === 'helicopter');
      exitPosition.y = parachuting ? exitPosition.y : Math.max(0, exitPosition.y);
      this.activeVehicle = null;
      player.exitVehicle(exitPosition, vehicle.yaw, parachuting);
      if (parachuting) player.deployParachute();
      this.clearKeys();
      return `Exited ${vehicle.name.toLowerCase()}`;
    }

    if (interaction.kind === 'vehicle') {
      const vehicle = this.vehicles.find((candidate) => candidate.name === interaction.name);
      if (!vehicle) return null;
      this.activeVehicle = vehicle;
      this.keys.clear();
      const seatPosition = new THREE.Vector3(0, vehicle.kind === 'helicopter' ? 1.4 : 1, 0);
      player.enterVehicle(vehicle.root, false, seatPosition, 0.62);
      return `Operating ${vehicle.name.toLowerCase()}`;
    }

    if (interaction.kind === 'elevator' && this.activeBuilding) {
      const level = this.getNextElevatorLevel(this.activeBuilding, position.y);
      player.setPosition(new THREE.Vector3(
        this.activeBuilding.elevator.x,
        level,
        this.activeBuilding.elevator.z,
      ));
      return level > 0 ? `Arrived at ${interaction.name.toLowerCase()}` : 'Arrived at the lobby';
    }

    if (interaction.kind === 'building') {
      if (interaction.action === 'EXIT BUILDING' && this.activeBuilding) {
        const building = this.activeBuilding;
        this.activeBuilding = null;
        player.setPosition(building.door.clone().setY(0));
        return `Exited ${building.name.toLowerCase()}`;
      }
      const building = this.buildings.find((candidate) => candidate.name === interaction.name);
      if (!building) return null;
      this.activeBuilding = building;
      player.setPosition(building.entry);
      return `Exploring ${building.name.toLowerCase()}`;
    }
    return null;
  }

  getFloorHeight(position: THREE.Vector3, maximumY: number): number | null {
    if (position.z >= 78 && position.z <= 104 && position.x >= -700 && position.x <= -500) {
      if (position.x < -640) return THREE.MathUtils.clamp((position.x + 700) / 60 * 5, 0, 5);
      if (position.x < -560) return 5;
      return THREE.MathUtils.clamp((-500 - position.x) / 60 * 5, 0, 5);
    }
    const stuntRampHeight = this.getStuntRampHeight(position.x, position.z);
    if (stuntRampHeight !== null) return stuntRampHeight;
    for (const building of this.buildings) {
      const insideX = Math.abs(position.x - building.x) < building.width / 2 - 1;
      const insideZ = Math.abs(position.z - building.z) < building.depth / 2 - 1;
      if (!insideX || !insideZ) continue;
      if (building.kind === 'tower' && maximumY >= 33.9 && position.y >= 31) return 34;
      if (building.kind === 'vip' && maximumY >= 12 && position.y >= 10) return 13;
      if (building.kind === 'garage') {
        for (const level of building.elevatorLevels.slice(1)) {
          if (maximumY >= level - 0.1 && position.y >= level - 0.6) return level;
        }
      }
    }
    return null;
  }

  update(deltaTime: number, playerPosition: THREE.Vector3): void {
    const dt = Math.min(deltaTime, 0.05);
    this.frameTime += dt;
    if (this.activeVehicle) this.updateActiveVehicle(dt);
    this.currentPosition.copy(this.activeVehicle?.root.position ?? playerPosition);

    const nearAirport = this.distanceToRectangleSq(this.currentPosition, -2020, -520, -420, 420) <= 520 * 520;
    this.groundRoot.visible = this.distanceToRectangleSq(this.currentPosition, -2020, -520, -420, 420) <= 360 * 360;
    this.runwayRoot.visible = this.distanceToRectangleSq(this.currentPosition, -1970, -1080, -380, 380) <= 500 * 500;
    this.streetRoot.visible = this.distanceToRectangleSq(this.currentPosition, -1110, -500, -25, 130) <= 420 * 420;
    const startPadX = this.currentPosition.x + 20;
    const startPadZ = this.currentPosition.z - 20;
    this.startPadRoot.visible = startPadX * startPadX + startPadZ * startPadZ <= 110 * 110;
    for (const pad of this.landingPadRoot.children) {
      const dx = this.currentPosition.x - pad.position.x;
      const dz = this.currentPosition.z - pad.position.z;
      pad.visible = dx * dx + dz * dz <= 130 * 130;
    }
    this.flyoverRoot.visible = true;
    for (const route of this.flyoverJets) {
      const span = route.end - route.start;
      const position = route.start + ((this.frameTime * route.speed + route.phase) % span);
      if (route.axis === 'x') {
        route.root.position.set(position, route.altitude, route.fixed);
      } else {
        route.root.position.set(route.fixed, route.altitude, position);
      }
      const dx = route.root.position.x - this.currentPosition.x;
      const dz = route.root.position.z - this.currentPosition.z;
      route.root.visible = dx * dx + dz * dz <= 900 * 900;
    }

    for (const building of this.buildings) {
      const dx = this.currentPosition.x - building.x;
      const dz = this.currentPosition.z - building.z;
      const distanceSq = dx * dx + dz * dz;
      const nearby = distanceSq <= 420 * 420;
      const connectedPair = this.activeBuilding !== null
        && (this.activeBuilding.id === 'terminal' || this.activeBuilding.id === 'concourse')
        && (building.id === 'terminal' || building.id === 'concourse');
      const connectedVisible = connectedPair && distanceSq <= 180 * 180 && Math.abs(this.currentPosition.z) <= 60;
      building.root.visible = nearby;
      building.interior.visible = connectedPair
        ? connectedVisible && distanceSq <= 125 * 125
        : building === this.activeBuilding && distanceSq <= 100 * 100;
      const connectorZone = Math.abs(this.currentPosition.z) <= 60
        && this.currentPosition.x >= -1020
        && this.currentPosition.x <= -680;
      if (building === this.activeBuilding
        && (connectedPair
          ? !connectorZone
          : Math.abs(dx) > building.width / 2 + 14 || Math.abs(dz) > building.depth / 2 + 14)) {
        this.activeBuilding = null;
        building.interior.visible = false;
      }
      building.roof.visible = !connectedVisible && (building !== this.activeBuilding || this.currentPosition.y > building.height + 1);
      building.frontWall.visible = !connectedVisible && building !== this.activeBuilding;
    }

    for (const pedestrian of this.pedestrians) {
      const dx = this.currentPosition.x - pedestrian.x;
      const dz = this.currentPosition.z - pedestrian.z;
      const distanceSq = dx * dx + dz * dz;
      const inside = pedestrian.buildingId !== null && pedestrian.buildingId === this.activeBuilding?.id;
      const visible = distanceSq <= 85 * 85 && (inside || pedestrian.buildingId === null || distanceSq <= 34 * 34);
      pedestrian.character.root.visible = visible;
      if (!visible) continue;
      pedestrian.character.setLowDetail(distanceSq > 22 * 22);
      const angle = this.frameTime * pedestrian.speed + pedestrian.phase;
      pedestrian.character.root.position.set(
        pedestrian.x + Math.cos(angle) * pedestrian.radius,
        0,
        pedestrian.z + Math.sin(angle) * pedestrian.radius,
      );
      pedestrian.character.root.rotation.y = -angle;
      pedestrian.character.update(dt, pedestrian.radius > 0 ? pedestrian.speed * pedestrian.radius : 0.3, false, false, false);
    }

    for (const vehicle of this.vehicles) {
      const dx = this.currentPosition.x - vehicle.root.position.x;
      const dz = this.currentPosition.z - vehicle.root.position.z;
      vehicle.root.visible = vehicle === this.activeVehicle || dx * dx + dz * dz <= 130 * 130;
      if (vehicle.rotor) vehicle.rotor.rotation.y += dt * (vehicle === this.activeVehicle ? 28 : 7);
      const propellerSpeed = Math.max(5, Math.abs(vehicle.speed) * 5);
      for (const propeller of vehicle.propellers) propeller.rotation.z += dt * propellerSpeed;
      if (vehicle.afterburner) {
        vehicle.afterburner.visible = vehicle === this.activeVehicle
          && (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight'));
      }
    }
  }

  private onKeyDown = (event: KeyboardEvent): void => {
    if (!this.activeVehicle || !FLIGHT_KEYS.includes(event.code)) return;
    this.keys.add(event.code);
    event.preventDefault();
  };

  private onKeyUp = (event: KeyboardEvent): void => {
    this.keys.delete(event.code);
  };

  private clearKeys = (): void => {
    this.keys.clear();
  };

  private updateActiveVehicle(dt: number): void {
    const vehicle = this.activeVehicle;
    if (!vehicle) return;
    const aircraft = vehicle.kind === 'jet' || vehicle.kind === 'prop'
      || vehicle.kind === 'executive' || vehicle.kind === 'helicopter';
    const fixedWing = vehicle.kind === 'jet' || vehicle.kind === 'prop' || vehicle.kind === 'executive';
    const forwardInput = Number(this.keys.has('KeyW')) - Number(this.keys.has('KeyS'));
    const steerInput = Number(this.keys.has('KeyD')) - Number(this.keys.has('KeyA'));
    const flightSteerInput = Number(this.keys.has('KeyA')) - Number(this.keys.has('KeyD'));
    const boost = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');

    const damageFactor = 0.45 + vehicle.durability / 100 * 0.55;
    vehicle.collisionCooldown = Math.max(0, vehicle.collisionCooldown - dt);
    const acceleration = (vehicle.kind === 'jet' ? 25
      : vehicle.kind === 'prop' ? 15
        : vehicle.kind === 'executive' ? 17 : aircraft ? 10 : 9) * damageFactor;
    if (fixedWing) {
      const targetSpeed = forwardInput > 0
        ? vehicle.maxSpeed * (boost ? 1.12 : 1) * damageFactor
        : forwardInput < 0 ? -vehicle.maxSpeed * 0.22 * damageFactor : 0;
      vehicle.speed = THREE.MathUtils.damp(
        vehicle.speed,
        targetSpeed,
        acceleration / vehicle.maxSpeed * 2.8,
        dt,
      );
    } else {
      vehicle.speed += forwardInput * acceleration * (boost && aircraft ? 1.45 : 1) * dt;
      if (forwardInput === 0) vehicle.speed = THREE.MathUtils.damp(vehicle.speed, 0, 1.1, dt);
    }
    vehicle.speed = THREE.MathUtils.clamp(vehicle.speed, -vehicle.maxSpeed * 0.22 * damageFactor, vehicle.maxSpeed * (boost && aircraft ? 1.12 : 1) * damageFactor);
    const steering = vehicle.kind === 'jet' ? 0.82
      : vehicle.kind === 'prop' ? 0.52
        : vehicle.kind === 'executive' ? 0.34 : aircraft ? 0.58 : 1.45;
    if (fixedWing) {
      const targetYawSpeed = flightSteerInput * steering
        * (0.24 + Math.min(Math.abs(vehicle.speed) / vehicle.maxSpeed, 1)) * 1.4;
      vehicle.yawSpeed = THREE.MathUtils.damp(vehicle.yawSpeed, targetYawSpeed, 4.5, dt);
      vehicle.yaw += vehicle.yawSpeed * dt;
    } else {
      vehicle.yaw += steerInput * steering * (0.24 + Math.min(Math.abs(vehicle.speed) / vehicle.maxSpeed, 1)) * 1.4 * dt
        * (vehicle.speed < 0 ? -1 : 1);
    }

    const root = vehicle.root;
    const deltaX = Math.sin(vehicle.yaw) * vehicle.speed * dt;
    const deltaZ = -Math.cos(vehicle.yaw) * vehicle.speed * dt;
    if (vehicle.kind === 'jet' || vehicle.kind === 'prop' || vehicle.kind === 'executive') {
      this.collisionPosition.copy(root.position);
      this.resolveAircraftMovement(
        this.collisionPosition,
        deltaX,
        deltaZ,
        vehicle.yaw,
        4.1,
        5,
        this.collisionResult,
        false,
      );
      root.position.x = this.collisionPosition.x;
      root.position.z = this.collisionPosition.z;
      if (this.collisionResult.collided) {
        if (vehicle.collisionCooldown === 0) {
          vehicle.durability = Math.max(0, vehicle.durability - THREE.MathUtils.clamp(Math.abs(vehicle.speed) * 0.12, 2, 14));
          vehicle.collisionCooldown = 0.55;
        }
        vehicle.speed = 0;
        vehicle.verticalSpeed *= 0.2;
      }
    } else {
      root.position.x += deltaX;
      root.position.z += deltaZ;
    }
    const minX = aircraft ? -2300 : AIRPORT_MIN_X + 12;
    const maxX = aircraft ? 1600 : AIRPORT_MAX_X - 12;
    const minZ = aircraft ? -1700 : AIRPORT_MIN_Z + 12;
    const maxZ = aircraft ? 1700 : AIRPORT_MAX_Z - 12;
    const clampedX = THREE.MathUtils.clamp(root.position.x, minX, maxX);
    const clampedZ = THREE.MathUtils.clamp(root.position.z, minZ, maxZ);
    if (clampedX !== root.position.x || clampedZ !== root.position.z) vehicle.speed = 0;
    root.position.x = clampedX;
    root.position.z = clampedZ;
    root.rotation.y = vehicle.yaw;

    if (vehicle.kind === 'helicopter') {
      const verticalInput = Number(this.keys.has('Space'))
        - Number(this.keys.has('ControlLeft') || this.keys.has('ControlRight'));
      vehicle.verticalSpeed = THREE.MathUtils.damp(vehicle.verticalSpeed, verticalInput * 7.5, 3.2, dt);
      root.position.y = Math.max(0, root.position.y + vehicle.verticalSpeed * dt);
      root.rotation.x = THREE.MathUtils.damp(root.rotation.x, -vehicle.speed * 0.004, 3, dt);
    } else if (fixedWing) {
      vehicle.groundHeight = this.getAircraftGroundHeight(root.position.x, root.position.z);
      const climbInput = Number(this.keys.has('KeyU'));
      const takeoffSpeed = vehicle.kind === 'prop' ? 14 : 18;
      const lift = THREE.MathUtils.clamp((vehicle.speed - takeoffSpeed) / 18, 0, 1);
      const airborne = root.position.y > vehicle.groundHeight + 1;
      const targetVerticalSpeed = climbInput > 0 ? 5.5 : airborne ? -0.45 : lift * 4.5;
      vehicle.verticalSpeed = THREE.MathUtils.damp(vehicle.verticalSpeed, targetVerticalSpeed, 2.8, dt);
      root.position.y = THREE.MathUtils.clamp(
        root.position.y + vehicle.verticalSpeed * dt,
        vehicle.groundHeight,
        MAX_AIRCRAFT_ALTITUDE,
      );
      if (root.position.y >= MAX_AIRCRAFT_ALTITUDE && vehicle.verticalSpeed > 0) vehicle.verticalSpeed = 0;
      if (root.position.y <= vehicle.groundHeight && vehicle.verticalSpeed < 0) vehicle.verticalSpeed = 0;
      root.rotation.x = THREE.MathUtils.damp(
        root.rotation.x,
        THREE.MathUtils.clamp(climbInput * 0.2 + vehicle.verticalSpeed * 0.018, -0.32, 0.32),
        3.8,
        dt,
      );
      root.rotation.z = THREE.MathUtils.damp(
        root.rotation.z,
        -flightSteerInput * (vehicle.kind === 'jet' ? 0.38 : 0.3),
        4.5,
        dt,
      );
      if (vehicle.afterburner) vehicle.afterburner.visible = boost;
    } else {
      const rampHeight = this.getStuntRampHeight(root.position.x, root.position.z);
      if (rampHeight !== null) {
        root.position.y = rampHeight;
        vehicle.verticalSpeed = 0;
      } else if (root.position.y > 0) {
        if (vehicle.verticalSpeed <= 0) vehicle.verticalSpeed = Math.min(8, Math.abs(vehicle.speed) * 0.14);
        vehicle.verticalSpeed -= 9.8 * dt;
        root.position.y += vehicle.verticalSpeed * dt;
        if (root.position.y <= 0) {
          root.position.y = 0;
          vehicle.verticalSpeed = 0;
        }
      }
    }
  }

  private buildAirportGround(): void {
    const turf = new THREE.Mesh(FLOOR, AIRPORT_GROUND);
    turf.rotation.x = -Math.PI / 2;
    turf.position.set(-1270, -0.06, 0);
    turf.scale.set(1500, 850, 1);
    turf.receiveShadow = false;
    this.groundRoot.add(turf);
    this.buildAirportSign();
  }

  private buildAirportSign(): void {
    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = 192;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Unable to build the airport sign texture.');
    context.fillStyle = '#091d2b';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.strokeStyle = '#38f1ee';
    context.lineWidth = 9;
    context.strokeRect(7, 7, canvas.width - 14, canvas.height - 14);
    context.shadowColor = '#2de9ff';
    context.shadowBlur = 28;
    context.fillStyle = '#f3ffff';
    context.font = '900 76px Arial, sans-serif';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText('NEON CITY INTERNATIONAL AIRPORT', 512, 96);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(34, 6.4), new THREE.MeshBasicMaterial({
      map: texture,
      toneMapped: false,
      side: THREE.DoubleSide,
    }));
    sign.position.set(-535, 10, 8);
    sign.rotation.y = Math.PI / 2;
    this.groundRoot.add(sign);
    addBox(this.groundRoot, -535, 5, 8, 1.1, 10, 1.1, METAL);
    addBox(this.groundRoot, -535, 5, -8, 1.1, 10, 1.1, METAL);
  }

  private buildRoadNetwork(): void {
    const expressway = new THREE.Mesh(FLOOR, ASPHALT);
    expressway.rotation.x = -Math.PI / 2;
    expressway.position.set(-620, 0.015, 87);
    expressway.scale.set(240, 26, 1);
    this.streetRoot.add(expressway);
    for (let x = -730; x < -500; x += 16) {
      addBox(this.streetRoot, x, 0.04, 87, 6, 0.035, 0.22, MARKING);
    }
    const cityLink = new THREE.Mesh(FLOOR, ASPHALT);
    cityLink.rotation.x = -Math.PI / 2;
    cityLink.position.set(-488, 0.015, 87);
    cityLink.scale.set(24, 26, 1);
    this.streetRoot.add(cityLink);
    addBox(this.streetRoot, -488, 0.04, 87, 0.22, 0.035, 20, MARKING);

    const elevated = addBox(this.streetRoot, -600, 5, 91, 80, 0.7, 24, ASPHALT);
    elevated.rotation.z = 0;
    const westRamp = addBox(this.streetRoot, -670, 2.5, 91, 60, 0.7, 24, ASPHALT);
    westRamp.rotation.z = Math.atan(5 / 60);
    const eastRamp = addBox(this.streetRoot, -530, 2.5, 91, 60, 0.7, 24, ASPHALT);
    eastRamp.rotation.z = -Math.atan(5 / 60);
    this.collider(-640, 91, 0.5, 12, 0, 6);
    this.collider(-560, 91, 0.5, 12, 0, 6);

    const dropoff = new THREE.Mesh(FLOOR, TAXIWAY);
    dropoff.rotation.x = -Math.PI / 2;
    dropoff.position.set(-745, 0.035, 46);
    dropoff.scale.set(112, 22, 1);
    this.streetRoot.add(dropoff);
    for (const z of [40, 52]) {
      addBox(this.streetRoot, -745, 0.05, z, 102, 0.05, 0.22, MARKING);
    }
    const feeder = new THREE.Mesh(FLOOR, TAXIWAY);
    feeder.rotation.x = -Math.PI / 2;
    feeder.position.set(-720, 0.025, 68);
    feeder.scale.set(18, 36, 1);
    this.streetRoot.add(feeder);
    for (const x of [-724, -716]) addBox(this.streetRoot, x, 0.05, 68, 0.18, 0.04, 30, MARKING);
    for (let x = -700; x >= -780; x -= 20) {
      const post = addBox(this.streetRoot, x, 3.4, 33, 0.38, 6.8, 0.38, METAL);
      addBox(this.streetRoot, x, 6.8, 33, 4, 0.2, 0.7, WARM_LIGHT);
      post.visible = true;
    }
    for (let index = 0; index < 12; index++) {
      const x = -710 - (index % 6) * 22;
      const z = index < 6 ? -105 : 125;
      addBox(this.streetRoot, x, 0.18, z, 0.7, 0.36, 0.7, METAL);
      addBox(this.streetRoot, x, 0.43, z, 0.8, 0.08, 0.8, WARM_LIGHT);
    }
  }

  private buildRunways(): void {
    for (const z of [-82, 82]) {
      const runwayMarkings: FurnitureBox[] = [];
      const runway = new THREE.Mesh(FLOOR, ASPHALT);
      runway.rotation.x = -Math.PI / 2;
      runway.position.set(-1530, 0.005, z);
      runway.scale.set(830, 34, 1);
      this.runwayRoot.add(runway);

      const taxi = new THREE.Mesh(FLOOR, TAXIWAY);
      taxi.rotation.x = -Math.PI / 2;
      taxi.position.set(-1530, 0.012, z + (z < 0 ? 44 : -44));
      taxi.scale.set(830, 18, 1);
      this.runwayRoot.add(taxi);
      for (let index = 0; index < 85; index++) {
        const x = -1940 + index * 9.7;
        runwayMarkings.push({ x, y: 0.035, z, width: 4.8, height: 0.025, depth: 0.34, material: MARKING });
      }

      const lights: Array<{ x: number; y: number; z: number; scale: THREE.Vector3; material: THREE.Material }> = [];
      for (let index = 0; index < 168; index++) {
        const x = -1940 + index * 4.9;
        for (const side of [-1, 1]) {
          lights.push({ x, y: 0.16, z: z + side * 16.7, scale: new THREE.Vector3(0.18, 0.16, 0.18), material: RUNWAY_LIGHT });
        }
        if (index % 4 === 0) {
          lights.push({ x, y: 0.07, z, scale: new THREE.Vector3(0.15, 0.08, 0.15), material: WARM_LIGHT });
        }
      }
      this.addLightInstances(lights);
      for (const end of [-1, 1]) {
        for (let index = 0; index < 7; index++) {
          runwayMarkings.push({
            x: -1530 + end * (415 + index * 4),
            y: 0.1,
            z,
            width: 1.8,
            height: 0.06,
            depth: 0.3,
            material: MARKING,
          });
        }
      }
      this.addBoxInstances(this.runwayRoot, runwayMarkings);
    }

    for (let index = 0; index < 13; index++) {
      const x = -1090 - index * 24;
      addBox(this.runwayRoot, x, 0.025, -7, 1.2, 0.03, 14, MARKING);
    }
    const approachLights: Array<{ x: number; y: number; z: number; scale: THREE.Vector3; material: THREE.Material }> = [];
    for (const end of [-1, 1]) {
      for (let index = 0; index < 70; index++) {
        const x = -1530 + end * (425 + index * 5.5);
        for (const z of [-82, 82]) {
          approachLights.push({ x, y: 0.12, z, scale: new THREE.Vector3(0.24, 0.14, 0.24), material: index % 4 === 0 ? RED_LIGHT : RUNWAY_LIGHT });
        }
      }
    }
    this.addLightInstances(approachLights);
    for (const x of [-1580, -1460, -1260, -1120]) {
      addBox(this.runwayRoot, x, 0.025, 0, 2, 0.03, 128, TAXIWAY);
      for (const z of [-60, 60]) addBox(this.runwayRoot, x, 0.05, z, 0.22, 0.08, 0.22, TAXI_LIGHT);
    }
    for (const ramp of AIRPORT_STUNT_RAMPS) {
      const angle = Math.atan(4 / 30);
      const up = addBox(this.runwayRoot, (ramp.start + ramp.peak) / 2, 2, ramp.z, 30, 0.8, 18, TAXIWAY);
      up.rotation.z = angle;
      addBox(this.runwayRoot, ramp.peak, 4.4, ramp.z, 6, 0.8, 20, TAXIWAY);
      const down = addBox(this.runwayRoot, (ramp.peak + ramp.end) / 2, 2, ramp.z, 30, 0.8, 18, TAXIWAY);
      down.rotation.z = -angle;
      addBox(this.runwayRoot, ramp.peak, 4.85, ramp.z, 2.8, 0.12, 12, WARM_LIGHT);
    }
  }

  private addLightInstances(
    transforms: Array<{ x: number; y: number; z: number; scale: THREE.Vector3; material: THREE.Material }>,
  ): void {
    const batches = new Map<THREE.Material, typeof transforms>();
    for (const transform of transforms) {
      const batch = batches.get(transform.material);
      if (batch) batch.push(transform);
      else batches.set(transform.material, [transform]);
    }

    for (const [material, batch] of batches) {
      if (batch.length === 0) continue;
      const mesh = new THREE.InstancedMesh(BOX, material, batch.length);
      const matrix = new THREE.Matrix4();
      for (let index = 0; index < batch.length; index++) {
        const item = batch[index];
        matrix.compose(new THREE.Vector3(item.x, item.y, item.z), new THREE.Quaternion(), item.scale);
        mesh.setMatrixAt(index, matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
      this.runwayRoot.add(mesh);
    }
  }

  private addBoxInstances(target: THREE.Group, boxes: FurnitureBox[]): void {
    if (boxes.length === 0) return;
    const material = boxes[0].material;
    const mesh = new THREE.InstancedMesh(BOX, material, boxes.length);
    for (let index = 0; index < boxes.length; index++) setInstanceTransform(mesh, index, boxes[index]);
    mesh.instanceMatrix.needsUpdate = true;
    target.add(mesh);
  }

  private buildBuildings(): void {
    const specs: Array<{
      id: string; name: string; kind: AirportBuildingKind; x: number; z: number;
      width: number; depth: number; height: number; doorWidth: number; elevatorLevels?: number[];
    }> = [
      { id: 'terminal', name: 'DEPARTURE & ARRIVAL TERMINAL', kind: 'terminal', x: -770, z: 0, width: 148, depth: 70, height: 15, doorWidth: 12 },
      { id: 'concourse', name: 'CONCOURSE WING', kind: 'concourse', x: -940, z: 0, width: 130, depth: 48, height: 12, doorWidth: 10 },
      { id: 'tower', name: 'AIR TRAFFIC CONTROL TOWER', kind: 'tower', x: -1070, z: 185, width: 42, depth: 42, height: 49, doorWidth: 7, elevatorLevels: [0, 34] },
      { id: 'hangar-a', name: 'AIRCRAFT MAINTENANCE HANGAR 01', kind: 'hangar', x: -1370, z: -250, width: 100, depth: 82, height: 19, doorWidth: 38 },
      { id: 'hangar-b', name: 'AIRCRAFT MAINTENANCE HANGAR 02', kind: 'hangar', x: -1550, z: 250, width: 96, depth: 82, height: 19, doorWidth: 36 },
      { id: 'hangar-c', name: 'AIRCRAFT MAINTENANCE HANGAR 03', kind: 'hangar', x: -1770, z: -250, width: 92, depth: 78, height: 18, doorWidth: 34 },
      { id: 'vip', name: 'VIP PRIVATE JET TERMINAL', kind: 'vip', x: -860, z: -250, width: 74, depth: 56, height: 13, doorWidth: 10, elevatorLevels: [0, 13] },
      { id: 'cargo', name: 'CARGO & LOGISTICS WAREHOUSE', kind: 'cargo', x: -660, z: 275, width: 94, depth: 68, height: 14, doorWidth: 14 },
      { id: 'garage', name: 'MULTI-LEVEL AIRPORT PARKING', kind: 'garage', x: -610, z: 155, width: 64, depth: 68, height: 12, doorWidth: 10, elevatorLevels: [0, 4, 8] },
    ];
    for (const spec of specs) this.addBuilding(spec);
  }

  private addBuilding(spec: {
    id: string; name: string; kind: AirportBuildingKind; x: number; z: number;
    width: number; depth: number; height: number; doorWidth: number; elevatorLevels?: number[];
  }): void {
    const root = new THREE.Group();
    root.position.set(spec.x, 0, spec.z);
    const frontWall = new THREE.Group();
    const wallMaterial = spec.kind === 'terminal' || spec.kind === 'concourse' || spec.kind === 'vip'
      ? TERMINAL_WALL
      : spec.kind === 'hangar' || spec.kind === 'cargo'
        ? HANGAR_WALL
        : WALL;
    const wallDepth = 0.65;
    const tall = spec.height;
    const halfWidth = spec.width / 2;
    const halfDepth = spec.depth / 2;
    const towerOpaqueHeight = spec.kind === 'tower' ? 34 : tall;
    const connectorSide = spec.id === 'terminal' ? -1 : spec.id === 'concourse' ? 1 : 0;
    for (const side of [-1, 1]) {
      const sideX = side * halfWidth;
      if (side !== connectorSide) {
        addBox(root, sideX, towerOpaqueHeight / 2, 0, wallDepth, towerOpaqueHeight, spec.depth, wallMaterial);
        if (spec.kind === 'tower') {
          addBox(root, sideX, 41.5, 0, 0.18, 15, spec.depth, GLASS);
        }
        continue;
      }
      const openingDepth = 14;
      const segmentDepth = (spec.depth - openingDepth) / 2;
      const segmentOffset = (openingDepth + segmentDepth) / 2;
      addBox(root, sideX, tall / 2, -segmentOffset, wallDepth, tall, segmentDepth, wallMaterial);
      addBox(root, sideX, tall / 2, segmentOffset, wallDepth, tall, segmentDepth, wallMaterial);
      addBox(root, sideX, tall - 0.35, 0, wallDepth, 0.7, openingDepth, wallMaterial);
    }
    addBox(root, 0, towerOpaqueHeight / 2, -halfDepth, spec.width, towerOpaqueHeight, wallDepth, wallMaterial);
    if (spec.kind === 'tower') {
      addBox(root, 0, 41.5, -halfDepth, spec.width, 15, 0.18, GLASS);
    }

    const sideWidth = Math.max(0.4, (spec.width - spec.doorWidth) / 2);
    addBox(frontWall, -(spec.doorWidth + sideWidth) / 2, towerOpaqueHeight / 2, halfDepth, sideWidth, towerOpaqueHeight, wallDepth, wallMaterial);
    addBox(frontWall, (spec.doorWidth + sideWidth) / 2, towerOpaqueHeight / 2, halfDepth, sideWidth, towerOpaqueHeight, wallDepth, wallMaterial);
    addBox(frontWall, 0, tall - 0.35, halfDepth, spec.doorWidth, 0.7, wallDepth, wallMaterial);
    if (spec.kind === 'tower') addBox(frontWall, 0, 41.5, halfDepth, spec.width, 15, 0.18, GLASS);
    root.add(frontWall);

    const roof = addBox(root, 0, tall + 0.35, 0, spec.width + 2, 0.7, spec.depth + 2, spec.kind === 'tower' ? TERMINAL_WALL : WALL);
    roof.name = `${spec.id}-roof`;
    addBox(root, 0, 0.1, 0, spec.width, 0.2, spec.depth, DARK_FLOOR);
    addBox(root, 0, 0.22, halfDepth + 0.8, spec.doorWidth + 2.2, 0.12, 0.55, WARM_LIGHT);

    if (spec.kind === 'terminal' || spec.kind === 'concourse' || spec.kind === 'vip') {
      const glass = addBox(root, -halfWidth + 0.42, 5.4, 0, 0.12, 7.5, spec.depth - 12, GLASS);
      glass.material = GLASS;
      addBox(root, 0, tall + 0.82, 0, spec.width * 0.46, 0.12, spec.depth + 0.4, SCREEN);
    }
    if (spec.kind === 'tower') {
      for (let level = 0; level < 8; level++) {
        addBox(root, 0, 8 + level * 4.2, 0, spec.width + 1, 0.26, spec.depth + 1, METAL);
      }
      addBox(root, 0, tall + 1, 0, 9, 0.3, 9, RED_LIGHT);
    }
    if (spec.kind === 'hangar') {
      for (let x = -spec.doorWidth / 2 + 3; x <= spec.doorWidth / 2 - 3; x += 6) {
        addBox(root, x, tall - 1, halfDepth + 0.5, 0.22, 2.5, 0.8, METAL);
      }
    }
    if (spec.kind === 'vip') {
      addBox(root, 0, spec.height + 0.82, 0, 15, 0.12, 15, RED_LIGHT);
      addBox(root, 0, spec.height + 0.92, 0, 8, 0.08, 8, WARM_LIGHT);
    }

    const interior = new THREE.Group();
    interior.position.set(spec.x, 0, spec.z);
    const floor = new THREE.Mesh(FLOOR, spec.kind === 'hangar' || spec.kind === 'cargo' ? DARK_FLOOR : FLOOR_MATERIAL);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, 0.28, 0);
    floor.scale.set(spec.width - 1.4, spec.depth - 1.4, 1);
    interior.add(floor);

    const building: AirportBuilding = {
      ...spec,
      door: new THREE.Vector3(spec.x, 0, spec.z + halfDepth + 2.4),
      entry: new THREE.Vector3(spec.x, 0, spec.z + halfDepth - 8),
      exit: new THREE.Vector3(spec.x, 0, spec.z + halfDepth - 8),
      elevator: new THREE.Vector3(spec.x + halfWidth - 8, 0, spec.z - halfDepth + 9),
      root,
      roof,
      frontWall,
      interior,
      elevatorLevels: spec.elevatorLevels ?? [0],
    };

    this.addInteriorFurniture(building);
    this.buildingColliders(building, wallDepth);
    this.addBuildingLandscaping(building);
    this.buildings.push(building);
  }

  private buildingColliders(building: AirportBuilding, wallDepth: number): void {
    const { x, z, width, depth, doorWidth, height } = building;
    const halfX = width / 2;
    const halfZ = depth / 2;
    const connectorSide = building.id === 'terminal' ? -1 : building.id === 'concourse' ? 1 : 0;
    for (const side of [-1, 1]) {
      const wallX = x + side * halfX;
      if (side !== connectorSide) {
        this.collider(wallX, z, wallDepth / 2, halfZ, 0, Math.min(height, COLLIDER_WALL_HEIGHT));
        continue;
      }
      const openingDepth = 14;
      const segmentHalfDepth = (depth - openingDepth) / 4;
      const segmentOffset = (depth + openingDepth) / 4;
      this.collider(wallX, z - segmentOffset, wallDepth / 2, segmentHalfDepth, 0, Math.min(height, COLLIDER_WALL_HEIGHT));
      this.collider(wallX, z + segmentOffset, wallDepth / 2, segmentHalfDepth, 0, Math.min(height, COLLIDER_WALL_HEIGHT));
    }
    this.collider(x, z - halfZ, halfX, wallDepth / 2, 0, Math.min(height, COLLIDER_WALL_HEIGHT));
    if (building.kind === 'tower') {
      this.collider(x, z + halfZ, halfX, wallDepth / 2, 34, height);
    }
    const sideHalfWidth = (width - doorWidth) / 4;
    const sideOffset = (doorWidth + width) / 4;
    this.collider(x - sideOffset, z + halfZ, sideHalfWidth, wallDepth / 2, 0, Math.min(height, COLLIDER_WALL_HEIGHT));
    this.collider(x + sideOffset, z + halfZ, sideHalfWidth, wallDepth / 2, 0, Math.min(height, COLLIDER_WALL_HEIGHT));
  }

  private addBuildingLandscaping(building: AirportBuilding): void {
    const sign = addBox(building.root, 0, 3.6, building.depth / 2 + 0.55, Math.min(20, building.width * 0.65), 1.05, 0.28, SCREEN);
    sign.name = `${building.id}-wayfinding`;
    for (const side of [-1, 1]) {
      addBox(building.root, side * (building.width / 2 + 2), 0.46, building.depth / 2 - 4, 1.1, 0.9, 1.1, WOOD);
      addBox(building.root, side * (building.width / 2 + 2), 1.1, building.depth / 2 - 4, 1.35, 0.45, 1.35, SEAT);
    }
  }

  private addInteriorFurniture(building: AirportBuilding): void {
    const boxes: FurnitureBox[] = [];
    const add = (
      x: number, y: number, z: number, width: number, height: number, depth: number,
      material: THREE.Material, rotation = 0,
    ): void => {
      boxes.push({ x, y, z, width, height, depth, material, rotation });
    };
    const { width, depth, kind } = building;
    const zLimit = depth / 2 - 5;

    if (kind === 'terminal') {
      for (let index = -4; index <= 4; index++) {
        const x = index * 12;
        add(x, 0.9, zLimit - 2, 8, 1.4, 2.6, COUNTER);
        add(x, 2.1, zLimit - 2, 1.8, 0.85, 0.18, SCREEN);
        add(x, 0.45, zLimit - 9, 12, 0.7, 2, METAL);
      }
      for (let row = 0; row < 3; row++) {
        for (let seat = 0; seat < 16; seat++) {
          add(-54 + seat * 7.1, 0.65, -12 - row * 5, 2.2, 0.9, 1.25, seat % 5 === 0 ? SEAT_ALT : SEAT);
        }
      }
      for (let index = 0; index < 5; index++) {
        add(-42 + index * 20, 1.15, -29, 13, 1.7, 2.6, COUNTER);
        add(-42 + index * 20, 2.25, -29, 4, 0.6, 0.16, WARM_LIGHT);
      }
      for (let index = -2; index <= 2; index++) {
        add(index * 16, 1, 1, 8, 1.4, 1.4, METAL);
        add(index * 16, 0.32, 1, 2.4, 0.1, 2.4, SEAT_ALT);
      }
      this.addCabinetAndNeon(building, boxes, 0, -depth / 2 + 3, width - 18);
    } else if (kind === 'concourse') {
      for (let gate = 0; gate < 7; gate++) {
        const x = -52 + gate * 17;
        add(x, 1.5, -depth / 2 + 4, 10, 2.6, 0.45, COUNTER);
        add(x, 3.4, -depth / 2 + 4, 6.5, 1.2, 0.18, SCREEN);
        for (let seat = 0; seat < 4; seat++) {
          add(x - 5 + seat * 3.2, 0.65, -6, 2.1, 0.85, 1, SEAT);
          add(x - 5 + seat * 3.2, 0.65, -12, 2.1, 0.85, 1, seat % 2 ? SEAT : SEAT_ALT);
        }
      }
      for (let index = 0; index < 10; index++) {
        add(-53 + index * 11.8, 0.9, 13, 7.5, 1.4, 2.4, COUNTER);
      }
    } else if (kind === 'tower') {
      for (let index = 0; index < 4; index++) {
        const x = -12 + index * 8;
        add(x, 35.2, -10, 5.5, 1.25, 2, COUNTER);
        add(x, 36.1, -10, 2.3, 0.55, 0.15, SCREEN);
        add(x, 0.9, 0, 5.5, 1.3, 2.2, COUNTER);
        add(x, 1.8, 0, 2.2, 0.5, 0.15, SCREEN);
      }
      add(0, 35.25, 5, 11, 0.35, 11, METAL);
      add(0, 36, 5, 7.5, 0.12, 7.5, WARM_LIGHT);
    } else if (kind === 'hangar') {
      for (let side = -1; side <= 1; side += 2) {
        add(side * 28, 1.1, -12, 13, 1.8, 5, METAL);
        add(side * 28, 2.4, -12, 4, 0.7, 0.18, SCREEN);
        for (let tool = 0; tool < 4; tool++) {
          add(side * 27 + (tool - 1.5) * 2.7, 1.1, -5, 1.2, 1.6, 1.2, CRATE);
        }
      }
      add(0, 0.75, 12, 18, 1.1, 3.8, METAL);
      add(0, 1.35, 12, 8, 0.3, 0.2, WARM_LIGHT);
      for (const x of [-22, 22]) {
        add(x, 0.8, 21, 2.1, 1.6, 2.2, CRATE);
        add(x, 1.7, 21, 1.8, 0.2, 1.8, METAL);
      }
      for (const side of [-1, 1]) {
        add(side * 40, 2.4, -23, 0.35, 4.8, 0.35, METAL);
        add(side * 31, 2.4, -23, 0.35, 4.8, 0.35, METAL);
        add(side * 35.5, 4.7, -23, 9.3, 0.35, 0.35, METAL);
        add(side * 35.5, 0.35, -23, 9.3, 0.35, 0.35, METAL);
        const drum = new THREE.Mesh(AIRCRAFT_ENGINE, side > 0 ? VEHICLE_RED : METAL);
        drum.position.set(side * 39, 1.1, 12);
        building.interior.add(drum);
        const spareEngine = new THREE.Mesh(AIRCRAFT_ENGINE, METAL);
        spareEngine.position.set(side * 28, 1.4, 17);
        spareEngine.rotation.z = Math.PI / 2;
        building.interior.add(spareEngine);
      }
      this.addAircraftDisplay(building, boxes, -3, -10);
    } else if (kind === 'vip') {
      for (const x of [-18, 0, 18]) {
        add(x, 0.8, 5, 11, 1.2, 4, SEAT);
        add(x, 1.65, 5, 2.2, 0.4, 0.2, WARM_LIGHT);
      }
      add(0, 1.1, -15, 25, 1.5, 3.4, COUNTER);
      add(0, 2.2, -15, 5, 0.8, 0.18, SCREEN);
      for (const x of [-21, 21]) {
        add(x, 0.65, -5, 5, 0.8, 4, WOOD);
        add(x, 1.3, -5, 0.25, 0.5, 0.25, WARM_LIGHT);
      }
      this.addCabinetAndNeon(building, boxes, 0, -24, 38);
    } else if (kind === 'cargo') {
      for (let row = 0; row < 4; row++) {
        for (let column = 0; column < 6; column++) {
          const x = -32 + column * 12.5;
          const z = -20 + row * 11;
          const height = 2.6 + ((row + column) % 3) * 0.8;
          add(x, height / 2 + 0.35, z, 7.2, height, 7.2, (row + column) % 3 === 0 ? WOOD : CRATE);
        }
      }
      add(0, 0.7, 22, 22, 1.2, 3.4, METAL);
      add(-20, 0.9, 22, 8, 1.7, 4, VEHICLE_BLUE);
      add(-20, 1.95, 22, 3.8, 1.1, 3.6, GLASS);
    } else if (kind === 'garage') {
      for (const level of [0, 4, 8]) {
        add(0, level + 0.14, 0, width - 3, 0.28, depth - 3, METAL);
        for (const side of [-1, 1]) {
          for (let stall = 0; stall < 3; stall++) {
            const x = side * (13 + stall * 7);
            add(x, level + 1.25, -17 + stall * 17, 4.4, 1.25, 7.4, stall % 2 ? VEHICLE_BLUE : VEHICLE_WHITE);
            add(x, level + 2.05, -17 + stall * 17, 2.4, 0.55, 3.1, GLASS);
          }
        }
      }
      for (const level of [2, 6]) {
        const ramp = addBox(building.interior, -22, level, 0, 17, 0.3, 12, DARK_FLOOR);
        ramp.rotation.z = -0.18;
      }
      add(0, 10, -depth / 2 + 3, width - 10, 0.2, 0.2, SCREEN);
    }

    const batches = new Map<THREE.Material, FurnitureBox[]>();
    for (const box of boxes) {
      const list = batches.get(box.material);
      if (list) list.push(box);
      else batches.set(box.material, [box]);
    }
    for (const [material, items] of batches) {
      const mesh = new THREE.InstancedMesh(BOX, material, items.length);
      for (let index = 0; index < items.length; index++) setInstanceTransform(mesh, index, items[index]);
      mesh.instanceMatrix.needsUpdate = true;
      mesh.frustumCulled = true;
      building.interior.add(mesh);
    }
    if (kind === 'tower' || kind === 'vip' || kind === 'garage') {
      const marker = addBox(building.interior, building.elevator.x - building.x, 1.7, building.elevator.z - building.z, 3, 3.4, 3, SCREEN);
      marker.material = SCREEN;
      if (kind === 'tower' || kind === 'vip') {
        const upper = addBox(building.interior, building.elevator.x - building.x, building.elevatorLevels[1] + 1.7, building.elevator.z - building.z, 3, 3.4, 3, SCREEN);
        upper.material = SCREEN;
      }
    }
  }

  private addCabinetAndNeon(building: AirportBuilding, boxes: FurnitureBox[], x: number, z: number, width: number): void {
    boxes.push({ x, y: 0.85, z, width, height: 1.4, depth: 1.6, material: COUNTER });
    boxes.push({ x, y: 1.75, z, width: width * 0.52, height: 0.4, depth: 0.15, material: SCREEN });
  }

  private addAircraftDisplay(building: AirportBuilding, boxes: FurnitureBox[], x: number, z: number): void {
    boxes.push({ x, y: 1.4, z, width: 32, height: 2.3, depth: 14, material: JET_BODY });
    boxes.push({ x, y: 1.8, z, width: 48, height: 0.4, depth: 4, material: JET_WING });
    boxes.push({ x, y: 2.4, z: z - 6, width: 10, height: 1.1, depth: 0.3, material: COCKPIT });
    void building;
  }

  private buildJetBridgesAndAirliners(): void {
    addBox(this.streetRoot, -859.5, 0.3, 0, 31, 0.6, 14, DARK_FLOOR);
    addBox(this.streetRoot, -859.5, 5.3, 0, 31, 0.3, 14, WALL);
    for (const z of [-7, 7]) addBox(this.streetRoot, -859.5, 2.7, z, 31, 4.8, 0.28, GLASS);
    addBox(this.streetRoot, -859.5, 4.9, 0, 27, 0.14, 0.18, SCREEN);
    for (const z of [-14, 0, 14]) {
      addBox(this.streetRoot, -1036, 4.2, z, 54, 1.8, 4.2, TERMINAL_WALL);
      addBox(this.streetRoot, -1062, 5.2, z, 7, 0.16, 5.4, SCREEN);
      const airliner = new THREE.Group();
      airliner.position.set(-1088, 0.4, z);
      airliner.rotation.y = -Math.PI / 2;
      airliner.scale.setScalar(0.62);
      this.addParkedAirliner(airliner);
      this.streetRoot.add(airliner);
    }
    for (const [x, z, yaw] of [
      [-1370, -250, Math.PI / 2],
      [-1550, 250, -Math.PI / 2],
      [-1770, -250, Math.PI / 2],
    ]) {
      const airliner = new THREE.Group();
      airliner.position.set(x, 0.2, z);
      airliner.rotation.y = yaw;
      airliner.scale.setScalar(0.62);
      this.addParkedAirliner(airliner);
      this.streetRoot.add(airliner);
    }
  }

  private addParkedAirliner(parent: THREE.Group): void {
    addBox(parent, 0, 1.8, 0, 4.6, 3.1, 58, JET_BODY);
    addBox(parent, 0, 3, -23, 1.8, 1.2, 11, COCKPIT);
    addBox(parent, 0, 1.72, 1, 45, 0.55, 9.2, JET_WING);
    addBox(parent, 0, 3.1, 25, 14, 0.5, 4.6, JET_WING);
    addBox(parent, 0, 4.5, 26, 0.42, 3.1, 3.2, JET_WING);

    const windows = new THREE.InstancedMesh(BOX, GLASS, 32);
    for (let index = 0; index < 32; index++) {
      const side = index < 16 ? -1 : 1;
      const pane = index % 16;
      const z = -18 + pane * 2.35;
      setInstanceTransform(windows, index, {
        x: side * 2.32, y: 2.25, z,
        width: 0.08, height: 0.32, depth: 0.82, material: GLASS,
      });
    }
    windows.instanceMatrix.needsUpdate = true;
    parent.add(windows);

    const engines = new THREE.InstancedMesh(AIRCRAFT_ENGINE, METAL, 4);
    const engineTransform = new THREE.Object3D();
    for (let index = 0; index < 4; index++) {
      engineTransform.position.set(index < 2 ? -7.5 : 7.5, 0.95, index % 2 === 0 ? -1 : 8);
      engineTransform.rotation.set(Math.PI / 2, 0, 0);
      engineTransform.scale.setScalar(index < 2 ? 0.75 : 0.82);
      engineTransform.updateMatrix();
      engines.setMatrixAt(index, engineTransform.matrix);
    }
    engines.instanceMatrix.needsUpdate = true;
    parent.add(engines);

    const wheels = new THREE.InstancedMesh(BOX, METAL, 6);
    const wheelSpots = [
      [-1.4, 0.42, -20], [1.4, 0.42, -20],
      [-1.4, 0.42, 17], [1.4, 0.42, 17],
      [-1.4, 0.42, 22], [1.4, 0.42, 22],
    ];
    for (let index = 0; index < wheelSpots.length; index++) {
      const [x, y, z] = wheelSpots[index];
      setInstanceTransform(wheels, index, {
        x, y, z, width: 0.42, height: 0.7, depth: 0.45, material: METAL,
      });
    }
    wheels.instanceMatrix.needsUpdate = true;
    parent.add(wheels);
  }

  private buildStartPad(): void {
    this.startPadRoot.name = 'sunny-side-aircraft-launch-pad';
    this.startPadRoot.position.set(-20, 0, 20);
    addBox(this.startPadRoot, 0, 0.035, 0, 19, 0.07, 20, TAXIWAY);
    addBox(this.startPadRoot, 0, 0.085, 0, 10, 0.03, 0.18, MARKING);
    for (const x of [-8.7, 8.7]) {
      addBox(this.startPadRoot, x, 0.12, -8.7, 0.38, 0.24, 0.38, TAXI_LIGHT);
      addBox(this.startPadRoot, x, 0.12, 8.7, 0.38, 0.24, 0.38, RUNWAY_LIGHT);
    }
    addBox(this.startPadRoot, 0, 0.18, 8.4, 5.5, 0.26, 0.22, WARM_LIGHT);
  }

  private buildCityLandingPads(): void {
    const pads = [
      { x: 780, z: 340 },
      { x: 280, z: 640 },
      { x: 248, z: -843 },
    ];
    for (const [index, pad] of pads.entries()) {
      const root = new THREE.Group();
      const terrainHeight = this.mountainGroundHeight(pad.x, pad.z);
      let elevation = terrainHeight ?? 0;
      if (terrainHeight !== null) {
        for (const offsetX of [-10, 10]) {
          for (const offsetZ of [-8, 8]) {
            elevation = Math.max(
              elevation,
              this.mountainGroundHeight(pad.x + offsetX, pad.z + offsetZ) ?? terrainHeight,
            );
          }
        }
        elevation += 1;
      }
      root.position.set(pad.x, elevation + 0.035, pad.z);
      if (terrainHeight !== null) {
        for (const offsetX of [-10, 10]) {
          for (const offsetZ of [-8, 8]) {
            const footing = this.mountainGroundHeight(pad.x + offsetX, pad.z + offsetZ) ?? terrainHeight;
            const supportHeight = elevation - footing;
            addBox(root, offsetX, -supportHeight / 2, offsetZ, 0.55, supportHeight, 0.55, METAL);
          }
        }
      }
      addBox(root, 0, 0, 0, 24, 0.08, 20, TAXIWAY);
      addBox(root, 0, 0.055, 0, 10, 0.025, 0.18, MARKING);
      for (const offset of [-8.7, 8.7]) {
        addBox(root, offset, 0.085, -7, 0.32, 0.18, 0.32, index === 1 ? WARM_LIGHT : TAXI_LIGHT);
        addBox(root, offset, 0.085, 7, 0.32, 0.18, 0.32, RUNWAY_LIGHT);
      }
      this.landingPadRoot.add(root);
      this.aircraftLandingPads.push({
        ...pad,
        halfWidth: 12,
        halfDepth: 10,
        elevation,
      });
    }
  }

  private getAircraftGroundHeight(x: number, z: number): number {
    for (const pad of this.aircraftLandingPads) {
      if (Math.abs(x - pad.x) <= pad.halfWidth && Math.abs(z - pad.z) <= pad.halfDepth) {
        return pad.elevation;
      }
    }
    return this.mountainGroundHeight(x, z) ?? 0;
  }

  private buildVehicles(scene: THREE.Scene): void {
    const configs: Array<{ name: string; kind: AirportVehicleKind; x: number; y: number; z: number; yaw: number; maxSpeed: number }> = [
      { name: 'NEON STUNT JET · SUNNY SIDE', kind: 'jet', x: -20, y: 0, z: 20, yaw: 0, maxSpeed: 92 },
      { name: 'EASTSIDE PLAZA · EXECUTIVE JET', kind: 'executive', x: 780, y: 0, z: 340, yaw: Math.PI, maxSpeed: 74 },
      { name: 'NEON BEACH · ISLAND HOPPER', kind: 'prop', x: 280, y: 0, z: 640, yaw: Math.PI / 2, maxSpeed: 58 },
      { name: 'MOUNTAIN OVERLOOK · STUNT JET', kind: 'jet', x: 248, y: 0, z: -843, yaw: Math.PI / 2, maxSpeed: 92 },
      { name: 'NEON STUNT JET · RUNWAY 01', kind: 'jet', x: -1320, y: 0, z: -82, yaw: -Math.PI / 2, maxSpeed: 92 },
      { name: 'TWIN-PROP ISLAND HOPPER', kind: 'prop', x: -1650, y: 0, z: 82, yaw: -Math.PI / 2, maxSpeed: 58 },
      { name: 'EXECUTIVE PRIVATE JET', kind: 'executive', x: -1810, y: 0, z: -82, yaw: -Math.PI / 2, maxSpeed: 74 },
      { name: 'VIP HELICOPTER', kind: 'helicopter', x: -860, y: 13.2, z: -250, yaw: 0, maxSpeed: 30 },
      { name: 'AIRPORT TUG', kind: 'tug', x: -805, y: 0, z: 54, yaw: Math.PI, maxSpeed: 16 },
      { name: 'BAGGAGE CART', kind: 'cart', x: -785, y: 0, z: 66, yaw: Math.PI, maxSpeed: 12 },
      { name: 'FUEL TRUCK', kind: 'fuel', x: -824, y: 0, z: 70, yaw: Math.PI, maxSpeed: 19 },
    ];
    for (const config of configs) {
      const root = new THREE.Group();
      const fixedWing = config.kind === 'jet' || config.kind === 'prop' || config.kind === 'executive';
      const groundHeight = fixedWing ? this.getAircraftGroundHeight(config.x, config.z) : 0;
      root.position.set(config.x, config.y + groundHeight, config.z);
      const vehicle: AirportVehicle = {
        name: config.name,
        kind: config.kind,
        root,
        speed: 0,
        maxSpeed: config.maxSpeed,
        durability: 100,
        yaw: config.yaw,
        yawSpeed: 0,
        verticalSpeed: 0,
        groundHeight,
        rotor: null,
        propellers: [],
        afterburner: null,
        collisionCooldown: 0,
      };
      root.rotation.y = config.yaw;
      if (fixedWing) root.scale.setScalar(0.62);
      this.makeVehicleModel(vehicle);
      scene.add(root);
      this.vehicles.push(vehicle);
    }
  }

  private buildFlyovers(): void {
    const routes: Array<Omit<FlyoverRoute, 'root'>> = [
      { start: -2250, end: 1450, fixed: -1240, altitude: 540, speed: 54, phase: 0, axis: 'x' },
      { start: -2250, end: 1450, fixed: -690, altitude: 420, speed: 42, phase: 730, axis: 'x' },
      { start: -2250, end: 1450, fixed: -80, altitude: 330, speed: 49, phase: 1510, axis: 'x' },
      { start: -2250, end: 1450, fixed: 520, altitude: 385, speed: 46, phase: 2190, axis: 'x' },
      { start: -2250, end: 1450, fixed: 1210, altitude: 485, speed: 58, phase: 940, axis: 'x' },
      { start: -1600, end: 1700, fixed: 400, altitude: 590, speed: 47, phase: 1830, axis: 'z' },
    ];
    for (let index = 0; index < routes.length; index++) {
      const route = routes[index];
      const root = new THREE.Group();
      const airliner = index % 3 === 0;
      root.scale.setScalar(0.62);
      if (airliner) this.addParkedAirliner(root);
      else this.addAmbientJet(root);
      const span = airliner ? 22 : 8;
      for (const side of [-1, 1]) {
        const nav = new THREE.Mesh(NAV_LIGHT_GEOMETRY, side < 0 ? RED_LIGHT : TAXI_LIGHT);
        nav.position.set(side * span, airliner ? 3.2 : 1.1, airliner ? 0 : 1);
        nav.scale.setScalar(0.65);
        root.add(nav);
      }
      const contrail = new THREE.Mesh(BOX, CONTRAIL);
      contrail.position.set(0, airliner ? 2 : 1.2, airliner ? 39 : 15);
      contrail.scale.set(airliner ? 0.12 : 0.075, 0.1, airliner ? 24 : 18);
      root.add(contrail);
      root.rotation.y = route.axis === 'x' ? -Math.PI / 2 : Math.PI;
      this.flyoverJets.push({ ...route, root });
      this.flyoverRoot.add(root);
    }
  }

  private addAmbientJet(root: THREE.Group): void {
    const fuselage = new THREE.Mesh(AIRCRAFT_FUSELAGE, AIRCRAFT_METAL);
    fuselage.rotation.x = Math.PI / 2;
    fuselage.position.y = 0.72;
    root.add(fuselage);

    const nose = new THREE.Mesh(AIRCRAFT_NOSE, AIRCRAFT_METAL);
    nose.rotation.x = -Math.PI / 2;
    nose.position.set(0, 0.72, -5.55);
    root.add(nose);

    const wings = new THREE.Mesh(AIRCRAFT_WING, STUNT_BODY);
    wings.rotation.x = -Math.PI / 2;
    wings.position.y = 0.48;
    root.add(wings);
    const tailplanes = new THREE.Mesh(AIRCRAFT_WING, STUNT_BODY);
    tailplanes.rotation.x = -Math.PI / 2;
    tailplanes.scale.set(0.34, 0.34, 0.85);
    tailplanes.position.set(0, 0.74, 3.9);
    root.add(tailplanes);

    const canopy = new THREE.Mesh(AIRCRAFT_CANOPY, AIRCRAFT_CANOPY_MATERIAL);
    canopy.scale.set(0.62, 0.38, 1.55);
    canopy.position.set(0, 1.02, -2.35);
    root.add(canopy);

    const fins = new THREE.InstancedMesh(BOX, AIRCRAFT_METAL, 2);
    const finTransform = new THREE.Object3D();
    for (let index = 0; index < 2; index++) {
      const side = index === 0 ? -1 : 1;
      finTransform.position.set(side * 0.68, 1.12, 4.15);
      finTransform.rotation.set(0, side * 0.15, side * -0.12);
      finTransform.scale.set(0.2, 1.12, 1.55);
      finTransform.updateMatrix();
      fins.setMatrixAt(index, finTransform.matrix);
    }
    fins.instanceMatrix.needsUpdate = true;
    root.add(fins);

    const wingtipTrim = new THREE.InstancedMesh(BOX, AIRCRAFT_NEON, 2);
    for (let index = 0; index < 2; index++) {
      const side = index === 0 ? -1 : 1;
      finTransform.position.set(side * 5.1, 0.58, 2.05);
      finTransform.rotation.set(0, 0, 0);
      finTransform.scale.set(0.11, 0.07, 1.1);
      finTransform.updateMatrix();
      wingtipTrim.setMatrixAt(index, finTransform.matrix);
    }
    wingtipTrim.instanceMatrix.needsUpdate = true;
    root.add(wingtipTrim);

    for (const side of [-1, 1]) {
      const navLight = new THREE.Mesh(NAV_LIGHT_GEOMETRY, side < 0 ? AIRCRAFT_NAV_RED : AIRCRAFT_NAV_GREEN);
      navLight.position.set(side * 5.15, 0.62, 2.15);
      navLight.scale.setScalar(0.44);
      root.add(navLight);
    }
    const exhaust = new THREE.Mesh(AIRCRAFT_ENGINE_RING, AIRCRAFT_ENGINE_GLOW);
    exhaust.position.set(0, 0.56, 5.05);
    exhaust.scale.setScalar(0.8);
    root.add(exhaust);
  }

  private makeVehicleModel(vehicle: AirportVehicle): void {
    const root = vehicle.root;
    if (vehicle.kind === 'jet' || vehicle.kind === 'prop' || vehicle.kind === 'executive') {
      vehicle.afterburner = this.addFixedWingModel(root, vehicle.kind, vehicle.propellers, vehicle);
      return;
    }
    if (vehicle.kind === 'helicopter') {
      addBox(root, 0, 1.25, 0, 3.2, 2, 5.3, VEHICLE_WHITE);
      addBox(root, 0, 2, -1.05, 2.7, 1.2, 2.8, COCKPIT);
      addBox(root, 0, 1.35, 3.6, 0.7, 0.75, 3.3, VEHICLE_WHITE);
      addBox(root, 0, 2.1, 5.3, 3.2, 0.25, 0.45, METAL);
      const rotor = new THREE.Group();
      addBox(rotor, 0, 0, 0, 0.35, 0.12, 11, METAL);
      addBox(rotor, 0, 0, 0, 11, 0.12, 0.35, METAL);
      rotor.position.set(0, 2.65, -0.2);
      root.add(rotor);
      vehicle.rotor = rotor;
      for (const side of [-1, 1]) addBox(root, side * 1.7, 0.25, 0.3, 0.18, 0.22, 4, METAL);
      return;
    }
    const bodyMaterial = vehicle.kind === 'fuel' ? VEHICLE_WHITE : vehicle.kind === 'cart' ? VEHICLE_RED : VEHICLE_BLUE;
    addBox(root, 0, 0.85, 0, vehicle.kind === 'cart' ? 2.3 : 3.1, 1.35, vehicle.kind === 'fuel' ? 5.8 : 3.9, bodyMaterial);
    addBox(root, 0, 1.68, -0.65, 2.35, 0.9, 2.3, vehicle.kind === 'fuel' ? METAL : GLASS);
    if (vehicle.kind === 'fuel') addBox(root, 0, 1.1, 2.7, 2.9, 1.7, 2.1, METAL);
    if (vehicle.kind === 'cart') addBox(root, 0, 0.5, 2.7, 2, 0.85, 2.2, CRATE);
    for (const x of [-1.25, 1.25]) {
      for (const z of [-1.4, 1.4]) {
        const wheel = new THREE.Mesh(BOX, METAL);
        wheel.position.set(x, 0.35, z);
        wheel.scale.set(0.35, 0.7, 0.7);
        root.add(wheel);
      }
    }
  }

  private addFixedWingModel(
    root: THREE.Group,
    kind: 'jet' | 'prop' | 'executive',
    propellers: THREE.Group[],
    vehicle: AirportVehicle | null,
  ): THREE.Mesh {
    const bodyMaterial = kind === 'jet' ? AIRCRAFT_METAL : kind === 'executive' ? EXEC_BODY : JET_BODY;
    const wingMaterial = kind === 'jet' ? STUNT_BODY : JET_WING;
    const fuselage = new THREE.Mesh(AIRCRAFT_FUSELAGE, bodyMaterial);
    fuselage.rotation.x = Math.PI / 2;
    fuselage.position.y = 0.72;
    root.add(fuselage);

    const nose = new THREE.Mesh(AIRCRAFT_NOSE, bodyMaterial);
    nose.rotation.x = -Math.PI / 2;
    nose.position.set(0, 0.72, -5.55);
    root.add(nose);

    const wings = new THREE.Mesh(AIRCRAFT_WING, wingMaterial);
    wings.rotation.x = -Math.PI / 2;
    wings.position.y = 0.48;
    root.add(wings);
    const tailplanes = new THREE.Mesh(AIRCRAFT_WING, wingMaterial);
    tailplanes.rotation.x = -Math.PI / 2;
    tailplanes.scale.set(0.34, 0.34, 0.85);
    tailplanes.position.set(0, 0.74, 3.9);
    root.add(tailplanes);

    const canopy = new THREE.Mesh(AIRCRAFT_CANOPY, AIRCRAFT_CANOPY_MATERIAL);
    canopy.scale.set(0.62, 0.38, 1.55);
    canopy.position.set(0, 1.02, -2.35);
    root.add(canopy);

    for (const side of [-1, 1]) {
      const fin = addBox(root, side * 0.68, 1.12, 4.15, 0.2, 1.12, 1.55, AIRCRAFT_METAL, side * 0.15);
      fin.rotation.z = side * -0.12;
      addBox(root, side * 5.1, 0.58, 2.05, 0.11, 0.07, 1.1, AIRCRAFT_NEON);
      const navLight = new THREE.Mesh(NAV_LIGHT_GEOMETRY, side < 0 ? AIRCRAFT_NAV_RED : AIRCRAFT_NAV_GREEN);
      navLight.position.set(side * 5.15, 0.62, 2.15);
      navLight.scale.setScalar(0.44);
      root.add(navLight);
    }

    if (kind === 'prop') {
      for (const side of [-1, 1]) {
        const engineX = side * 2.55;
        const engine = new THREE.Mesh(AIRCRAFT_ENGINE, METAL);
        engine.rotation.x = Math.PI / 2;
        engine.scale.setScalar(0.31);
        engine.position.set(engineX, 0.45, 0.1);
        root.add(engine);
        propellers.push(this.createAircraftFan(root, engineX, 0.48, -1.05, 0.72));
      }
    } else {
      for (const side of [-1, 1]) {
        const engineX = side * 0.62;
        const engine = new THREE.Mesh(AIRCRAFT_ENGINE, METAL);
        engine.rotation.x = Math.PI / 2;
        engine.scale.setScalar(0.3);
        engine.position.set(engineX, 0.56, 4.35);
        root.add(engine);
        const turbine = new THREE.Mesh(AIRCRAFT_ENGINE_RING, AIRCRAFT_ENGINE_GLOW);
        turbine.position.set(engineX, 0.56, 5.05);
        turbine.scale.setScalar(0.65);
        root.add(turbine);
        propellers.push(this.createAircraftFan(root, engineX, 0.56, 5.1, 0.3));
      }
    }

    const afterburner = new THREE.Mesh(AIRCRAFT_AFTERBURNER, AIRCRAFT_FLAME);
    afterburner.rotation.x = Math.PI / 2;
    afterburner.position.set(0, 0.56, 5.55);
    afterburner.scale.set(0.55, 0.55, 0.8);
    afterburner.visible = false;
    root.add(afterburner);
    if (vehicle) vehicle.afterburner = afterburner;
    return afterburner;
  }

  private createAircraftFan(
    root: THREE.Group,
    x: number,
    y: number,
    z: number,
    bladeScale: number,
  ): THREE.Group {
    const fan = new THREE.Group();
    addBox(fan, 0, 0, 0, 0.12 * bladeScale, 1.55 * bladeScale, 0.1, METAL);
    addBox(fan, 0, 0, 0, 1.55 * bladeScale, 0.12 * bladeScale, 0.1, METAL);
    const hub = new THREE.Mesh(NAV_LIGHT_GEOMETRY, AIRCRAFT_NEON);
    hub.scale.setScalar(0.22 * bladeScale);
    fan.add(hub);
    fan.position.set(x, y, z);
    root.add(fan);
    return fan;
  }

  private buildPedestrians(scene: THREE.Scene): void {
    const entries: Array<{ buildingId: string | null; x: number; z: number; outfit: number; accent: number }> = [];
    const addGroup = (buildingId: string, count: number, x: number, z: number, dx: number, dz: number): void => {
      for (let index = 0; index < count; index++) {
        entries.push({
          buildingId,
          x: x + ((index % 4) - 1.5) * dx,
          z: z + (Math.floor(index / 4) - 1) * dz,
          outfit: 2 + (index % 8),
          accent: 10 + (index % 10),
        });
      }
    };
    addGroup('terminal', 12, -770, 2, 7, 8);
    addGroup('concourse', 8, -940, -4, 7, 7);
    addGroup('tower', 2, -1070, 185, 5, 4);
    addGroup('hangar-a', 4, -1370, -250, 11, 8);
    addGroup('hangar-b', 4, -1550, 250, 11, 8);
    addGroup('vip', 4, -860, -250, 9, 7);
    addGroup('cargo', 4, -660, 275, 10, 8);
    addGroup('garage', 3, -610, 155, 9, 8);
    for (let index = 0; index < 12; index++) {
      entries.push({
        buildingId: null,
        x: -750 - (index % 4) * 12,
        z: 37 + Math.floor(index / 4) * 12,
        outfit: 1 + (index % 9),
        accent: 10 + (index % 8),
      });
    }
    for (let index = 0; index < entries.length; index++) {
      const item = entries[index];
      const building = this.buildings.find((candidate) => candidate.id === item.buildingId);
      const position = new THREE.Vector3(item.x, 0, item.z);
      const role = item.buildingId === 'tower'
        ? 'Airport controller'
        : item.buildingId?.startsWith('hangar') || item.buildingId === 'cargo'
          ? 'Ground crew'
          : item.buildingId === 'vip'
            ? 'VIP staff'
            : index % 5 === 0 ? 'Airport pilot' : 'Airport traveler';
      const character = new CharacterMesh(scene, `${role} ${index + 1}`, {
        outfit: item.outfit,
        accent: item.accent,
        scale: 0.78,
        nameplate: item.buildingId === 'tower' || item.buildingId?.startsWith('hangar') ? 'crew' : undefined,
      }, position);
      if ((item.buildingId === 'terminal' || item.buildingId === 'concourse') && index % 3 === 0) {
        addBox(character.root, -0.7, 0.48, 0.24, 0.58, 0.82, 0.42, VEHICLE_BLUE);
        addBox(character.root, -0.7, 0.95, 0.24, 0.08, 0.48, 0.08, METAL);
      }
      this.pedestrians.push({
        character,
        buildingId: item.buildingId,
        x: item.x,
        z: item.z,
        phase: index * 2.399,
        radius: building ? 1.1 + (index % 3) * 0.55 : 2 + (index % 3),
        speed: 0.35 + (index % 5) * 0.08,
      });
    }
  }

  private getNextElevatorLevel(building: AirportBuilding, currentY: number): number {
    let currentIndex = 0;
    for (let index = 0; index < building.elevatorLevels.length; index++) {
      if (Math.abs(currentY - building.elevatorLevels[index]) < Math.abs(currentY - building.elevatorLevels[currentIndex])) {
        currentIndex = index;
      }
    }
    return building.elevatorLevels[(currentIndex + 1) % building.elevatorLevels.length];
  }

  private isInsideBuilding(building: AirportBuilding, position: THREE.Vector3): boolean {
    return Math.abs(position.x - building.x) <= building.width / 2 + 1
      && Math.abs(position.z - building.z) <= building.depth / 2 + 1;
  }

  private isNearPoint(position: THREE.Vector3, point: THREE.Vector3, range: number): boolean {
    const dx = position.x - point.x;
    const dz = position.z - point.z;
    return dx * dx + dz * dz <= range * range;
  }

  private distanceToRectangleSq(
    position: THREE.Vector3,
    minX: number,
    maxX: number,
    minZ: number,
    maxZ: number,
  ): number {
    const dx = Math.max(minX - position.x, 0, position.x - maxX);
    const dz = Math.max(minZ - position.z, 0, position.z - maxZ);
    return dx * dx + dz * dz;
  }

  private getStuntRampHeight(x: number, z: number): number | null {
    for (const ramp of AIRPORT_STUNT_RAMPS) {
      if (Math.abs(z - ramp.z) > 9 || x < ramp.start || x > ramp.end) continue;
      if (x <= ramp.peak) return THREE.MathUtils.clamp((x - ramp.start) / 30 * 4, 0, 4);
      return THREE.MathUtils.clamp((ramp.end - x) / 30 * 4, 0, 4);
    }
    return null;
  }
}
