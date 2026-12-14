import * as THREE from 'three';
import type { Player } from './Player';
import { TWIN_CITY_HUD_NAME, TWIN_CITY_OFFSET_X } from './TwinCity';

type MetroStopSpec = {
  id: string;
  name: string;
  district: string;
  x: number;
  z: number;
};

type MetroStop = MetroStopSpec & {
  root: THREE.Group;
  train: THREE.Group;
  commuterBodies: THREE.InstancedMesh;
  commuterHeads: THREE.InstancedMesh;
  commuterPhases: number[];
  arrivalRemaining: number;
  arrived: boolean;
  trainX: number;
};

type MetroCollider = (
  x: number,
  z: number,
  halfX: number,
  halfZ: number,
  minY?: number,
  maxY?: number,
) => void;

export type MetroInteraction = {
  action: string;
  name: string;
};

export const METRO_PLATFORM_HEIGHT = 6.4;

const STOPS: MetroStopSpec[] = [
  { id: 'central', name: 'NEON CENTRAL METRO', district: 'CITY CENTER · NEON CLUB', x: 20, z: -60 },
  { id: 'waterpark', name: 'WATERPARK STATION', district: "LET US GO DIVEEE' WATERPARK", x: 140, z: 300 },
  { id: 'mountain', name: 'MOUNTAIN PASS STATION', district: 'MOUNTAIN PASS BASE', x: 80, z: -470 },
  { id: 'beach', name: 'NEON BEACH STATION', district: 'NEON BEACH & MARINA', x: 32, z: 480 },
  { id: 'east', name: 'EASTSIDE PARK STATION', district: 'EXPANDED CITY & PARKS', x: 540, z: -220 },
  { id: 'sunny-side', name: 'SUNNY SIDE METRO', district: 'SUNNY SIDE DISTRICT', x: 780, z: 60 },
  { id: 'airport', name: 'AIRPORT STATION', district: 'NEON CITY INTERNATIONAL AIRPORT', x: -660, z: 25 },
  {
    id: 'rival-city',
    name: 'RIVAL CITY METRO',
    district: TWIN_CITY_HUD_NAME,
    x: TWIN_CITY_OFFSET_X + 780,
    z: 60,
  },
];

const BOX = new THREE.BoxGeometry(1, 1, 1);
const BODY = new THREE.CylinderGeometry(0.27, 0.31, 1, 6);
const HEAD = new THREE.SphereGeometry(0.22, 6, 5);
const TRAIN_BODY = new THREE.MeshStandardMaterial({ color: 0xc3d7dc, metalness: 0.46, roughness: 0.3 });
const TRAIN_WINDOW = new THREE.MeshBasicMaterial({ color: 0x55dff3, transparent: true, opacity: 0.76, toneMapped: false });
const PINK = new THREE.MeshBasicMaterial({ color: 0xff4dc8, toneMapped: false });
const CYAN = new THREE.MeshBasicMaterial({ color: 0x50f1f0, toneMapped: false });
const GLASS = new THREE.MeshStandardMaterial({
  color: 0x67d9e8,
  roughness: 0.22,
  metalness: 0.24,
  transparent: true,
  opacity: 0.2,
  depthWrite: false,
});
const WALL = new THREE.MeshStandardMaterial({ color: 0x253c4a, roughness: 0.58, metalness: 0.22 });
const FLOOR = new THREE.MeshStandardMaterial({ color: 0x52636c, roughness: 0.82 });
const PLATFORM = new THREE.MeshStandardMaterial({ color: 0x36464e, roughness: 0.83 });
const METAL = new THREE.MeshStandardMaterial({ color: 0x738a92, roughness: 0.44, metalness: 0.52 });
const SEAT = new THREE.MeshStandardMaterial({ color: 0x286a76, roughness: 0.62 });
const DARK = new THREE.MeshStandardMaterial({ color: 0x182b38, roughness: 0.7, metalness: 0.16 });
const WARM = new THREE.MeshBasicMaterial({ color: 0xffd77b, toneMapped: false });
const CABIN_ORIGIN = new THREE.Vector3(9000, 0, 9000);
const FLOOR_HALF_EXTENT = 9.65;
const INSTANCE_TRANSFORM = new THREE.Object3D();
const COMMUTER_POSITIONS: ReadonlyArray<readonly [number, number]> = [
  [-5.8, -5.1],
  [-2.4, 2.2],
  [3.1, -3.4],
  [5.4, 2.7],
];

function setInstance(
  mesh: THREE.InstancedMesh,
  index: number,
  x: number,
  y: number,
  z: number,
  sx: number,
  sy: number,
  sz: number,
  rotationY = 0,
): void {
  INSTANCE_TRANSFORM.position.set(x, y, z);
  INSTANCE_TRANSFORM.rotation.set(0, rotationY, 0);
  INSTANCE_TRANSFORM.scale.set(sx, sy, sz);
  INSTANCE_TRANSFORM.updateMatrix();
  mesh.setMatrixAt(index, INSTANCE_TRANSFORM.matrix);
}

function addBox(
  parent: THREE.Object3D,
  material: THREE.Material,
  x: number,
  y: number,
  z: number,
  width: number,
  height: number,
  depth: number,
): THREE.Mesh {
  const mesh = new THREE.Mesh(BOX, material);
  mesh.position.set(x, y, z);
  mesh.scale.set(width, height, depth);
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  parent.add(mesh);
  return mesh;
}
function createStationSign(name: string): THREE.MeshBasicMaterial {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 192;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Unable to build a metro station sign.');
  context.fillStyle = '#081a28';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.strokeStyle = '#4be9ee';
  context.lineWidth = 8;
  context.strokeRect(7, 7, canvas.width - 14, canvas.height - 14);
  context.shadowColor = '#47e9f2';
  context.shadowBlur = 24;
  context.fillStyle = '#f2ffff';
  context.font = '900 57px Arial, sans-serif';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText(name, canvas.width / 2, canvas.height / 2);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshBasicMaterial({ map: texture, toneMapped: false, side: THREE.DoubleSide });
}

function createMetroMarker(): THREE.MeshBasicMaterial {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Unable to build the Sunny Side Metro marker.');
  context.fillStyle = '#081a28';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.strokeStyle = '#4be9ee';
  context.lineWidth = 12;
  context.strokeRect(7, 7, canvas.width - 14, canvas.height - 14);
  context.shadowColor = '#47e9f2';
  context.shadowBlur = 28;
  context.fillStyle = '#f2ffff';
  context.font = '900 190px Arial, sans-serif';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText('M', canvas.width / 2, canvas.height / 2 + 8);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshBasicMaterial({ map: texture, toneMapped: false, side: THREE.DoubleSide });
}

export class MetroSystem {
  private readonly stops: MetroStop[];
  private readonly cabin = new THREE.Group();
  private readonly collider: MetroCollider;
  private currentStopIndex = 0;
  private onboard = false;
  private elevatorTravel: { stopIndex: number; elapsed: number; fromY: number; toY: number } | null = null;
  private transit: { from: number; to: number; elapsed: number; duration: number } | null = null;
  private cameraResetPending = false;
  private elapsed = 0;

  constructor(scene: THREE.Scene, addCollider: MetroCollider) {
    this.collider = addCollider;
    this.stops = STOPS.map((spec) => this.buildStop(spec));
    this.buildCabin();
    scene.add(...this.stops.map((stop) => stop.root), this.cabin);
    this.cabin.visible = false;
  }

  get selectorOpen(): boolean {
    return this.onboard;
  }

  get currentStopId(): string {
    return STOPS[this.currentStopIndex].id;
  }

  get destinationStops(): ReadonlyArray<MetroStopSpec> {
    return STOPS;
  }

  get transitionOpacity(): number {
    if (!this.transit) return 0;
    const fadeTime = 0.55;
    const remaining = this.transit.duration - this.transit.elapsed;
    return THREE.MathUtils.clamp(Math.min(this.transit.elapsed / fadeTime, remaining / fadeTime), 0, 0.86);
  }

  getInteractionPrompt(position: THREE.Vector3, driving: boolean): MetroInteraction | null {
    if (this.onboard) return { action: 'EXIT METRO TRAIN', name: 'ONBOARD DESTINATION SELECTOR' };
    if (driving || this.elevatorTravel || this.transit) return null;
    const stopIndex = this.nearStopIndex(position, 15);
    if (stopIndex < 0) return null;
    const stop = this.stops[stopIndex];
    const platform = position.y > METRO_PLATFORM_HEIGHT * 0.55;
    if (this.isNearElevator(stop, position)) {
      return { action: 'USE ELEVATOR', name: stop.name };
    }
    if (platform && stop.arrived && this.isNearTrainDoor(stop, position)) {
      return { action: 'BOARD METRO', name: 'SIX-DISTRICT METRO NETWORK' };
    }
    return null;
  }

  handleKey(code: string, player: Player, position: THREE.Vector3, driving: boolean): boolean {
    if (this.onboard) {
      if (code === 'Escape' || code === 'KeyE') {
        this.exitTrain(player);
        return true;
      }
      const digit = Number(code.replace('Digit', '').replace('Numpad', ''));
      if (Number.isInteger(digit) && digit >= 1 && digit <= STOPS.length) {
        this.selectDestination(STOPS[digit - 1].id, player);
        return true;
      }
      return false;
    }
    if (code !== 'KeyE' || driving || player.isDriving || player.isCinematic) return false;
    const interaction = this.getInteractionPrompt(position, false);
    if (!interaction) return false;
    const stopIndex = this.nearStopIndex(position, 15);
    if (stopIndex < 0) return false;
    const stop = this.stops[stopIndex];
    if (interaction.action === 'USE ELEVATOR') {
      this.beginElevator(stopIndex, player, position);
    } else if (interaction.action === 'BOARD METRO') {
      this.boardTrain(stopIndex, player);
    }
    return true;
  }

  selectDestination(id: string, player: Player): boolean {
    if (!this.onboard || this.transit) return false;
    const destinationIndex = STOPS.findIndex((stop) => stop.id === id);
    if (destinationIndex < 0 || destinationIndex === this.currentStopIndex) return false;
    this.transit = { from: this.currentStopIndex, to: destinationIndex, elapsed: 0, duration: 3.1 };
    this.cameraResetPending = true;
    return true;
  }

  update(deltaTime: number, position: THREE.Vector3, player: Player): void {
    const dt = Math.min(deltaTime, 0.05);
    this.elapsed += dt;
    this.updateVisibility(position);
    this.updateElevator(dt, player);
    this.updateTransit(dt, player);
    if (this.onboard || this.elevatorTravel || this.transit) return;

    const nearest = this.closestStopIndex(position.x, position.z);
    for (let index = 0; index < this.stops.length; index++) {
      const stop = this.stops[index];
      const dx = position.x - stop.x;
      const dz = position.z - stop.z;
      const distanceSq = dx * dx + dz * dz;
      if (index !== nearest) {
        if (distanceSq > 58 * 58) this.resetArrival(stop);
        continue;
      }
      if (distanceSq > 95 * 95) continue;
      this.animateCommuters(stop, dt);
      const onPlatform = Math.abs(dx) <= FLOOR_HALF_EXTENT
        && Math.abs(dz) <= FLOOR_HALF_EXTENT
        && position.y >= METRO_PLATFORM_HEIGHT - 0.2;
      if (!onPlatform) {
        if (distanceSq > 58 * 58) this.resetArrival(stop);
        continue;
      }
      if (!stop.arrived && stop.arrivalRemaining < 0) stop.arrivalRemaining = 3;
      if (!stop.arrived && stop.arrivalRemaining >= 0) {
        stop.arrivalRemaining = Math.max(0, stop.arrivalRemaining - dt);
        if (stop.arrivalRemaining <= 0) {
          stop.arrived = true;
          stop.trainX = 0;
        } else if (stop.arrivalRemaining <= 1.2) {
          const progress = 1 - stop.arrivalRemaining / 1.2;
          stop.trainX = THREE.MathUtils.lerp(-25, 0, THREE.MathUtils.smoothstep(progress, 0, 1));
        }
      }
      stop.train.position.x = stop.trainX;
    }
  }

  updateVisibility(position: THREE.Vector3): void {
    const nearestIndex = this.closestStopIndex(position.x, position.z);
    for (let index = 0; index < this.stops.length; index++) {
      const stop = this.stops[index];
      const dx = position.x - stop.x;
      const dz = position.z - stop.z;
      stop.root.visible = index === nearestIndex && dx * dx + dz * dz <= 265 * 265;
    }
    this.cabin.visible = this.onboard;
  }

  getFloorHeight(position: THREE.Vector3, maximumY: number): number | null {
    if (this.onboard
      && Math.abs(position.x - CABIN_ORIGIN.x) <= 5
      && Math.abs(position.z - CABIN_ORIGIN.z) <= 2.2
      && maximumY >= 0) return 0;
    for (const stop of this.stops) {
      const dx = position.x - stop.x;
      const dz = position.z - stop.z;
      if (Math.abs(dx) > FLOOR_HALF_EXTENT || Math.abs(dz) > FLOOR_HALF_EXTENT) continue;
      if (maximumY >= METRO_PLATFORM_HEIGHT) return METRO_PLATFORM_HEIGHT;
      return 0;
    }
    return null;
  }

  getDistrictName(x: number, z: number): string | null {
    if (this.onboard && Math.abs(x - CABIN_ORIGIN.x) <= 10 && Math.abs(z - CABIN_ORIGIN.z) <= 4) {
      return 'NEON CITY METRO · ONBOARD';
    }
    const stopIndex = this.closestStopIndex(x, z);
    const stop = this.stops[stopIndex];
    return stop && Math.abs(x - stop.x) <= 16 && Math.abs(z - stop.z) <= 16
      ? stop.name
      : null;
  }

  getArrivalText(position: THREE.Vector3): string {
    if (this.transit) return `IN TRANSIT TO ${STOPS[this.transit.to].name}`;
    if (this.onboard) return `ONBOARD · CURRENT STOP ${STOPS[this.currentStopIndex].name}`;
    const stopIndex = this.closestStopIndex(position.x, position.z);
    const stop = this.stops[stopIndex];
    if (!stop) return '';
    const distance = Math.hypot(position.x - stop.x, position.z - stop.z);
    if (distance > 42) return '';
    if (stop.arrived) return `${stop.name} · TRAIN AT PLATFORM`;
    if (stop.arrivalRemaining >= 0) return `TRAIN ARRIVING · ${stop.arrivalRemaining.toFixed(1)}s`;
    return distance <= 18 ? `${stop.name} · TAKE ELEVATOR TO PLATFORM` : '';
  }

  consumeCameraReset(): boolean {
    const pending = this.cameraResetPending;
    this.cameraResetPending = false;
    return pending;
  }

  private buildStop(spec: MetroStopSpec): MetroStop {
    const root = new THREE.Group();
    root.name = `metro-station-${spec.id}`;
    root.position.set(spec.x, 0, spec.z);

    addBox(root, FLOOR, 0, 0.02, 0, 19.8, 0.08, 19.8);
    addBox(root, WALL, 0, 4.12, 0, 20, 0.34, 20);
    addBox(root, PLATFORM, 0, METRO_PLATFORM_HEIGHT - 0.16, 0, 20, 0.32, 20);

    const pillars = new THREE.InstancedMesh(BOX, METAL, 8);
    const pillarPositions = [
      [-9.2, 2, -9.2], [9.2, 2, -9.2], [-9.2, 2, 9.2], [9.2, 2, 9.2],
      [-9.2, 8.4, -9.2], [9.2, 8.4, -9.2], [-9.2, 8.4, 9.2], [9.2, 8.4, 9.2],
    ];
    for (let index = 0; index < pillarPositions.length; index++) {
      const [x, y, z] = pillarPositions[index];
      setInstance(pillars, index, x, y, z, 0.48, index < 4 ? 4 : 4, 0.48);
      this.collider(spec.x + x, spec.z + z, 0.28, 0.28, index < 4 ? 0 : METRO_PLATFORM_HEIGHT, index < 4 ? 4.2 : 10.4);
    }
    pillars.instanceMatrix.needsUpdate = true;
    root.add(pillars);

    addBox(root, GLASS, -9.85, 2.05, 0, 0.14, 3.55, 17.4);
    addBox(root, GLASS, 9.85, 2.05, 0, 0.14, 3.55, 17.4);
    addBox(root, WALL, -7.1, 2.05, -9.85, 5.4, 3.55, 0.18);
    addBox(root, WALL, 7.1, 2.05, -9.85, 5.4, 3.55, 0.18);
    addBox(root, WALL, -7.1, 2.05, 9.85, 5.4, 3.55, 0.18);
    addBox(root, WALL, 7.1, 2.05, 9.85, 5.4, 3.55, 0.18);
    this.collider(spec.x - 9.85, spec.z, 0.14, 8.8, 0, 4.1);
    this.collider(spec.x + 9.85, spec.z, 0.14, 8.8, 0, 4.1);
    this.collider(spec.x - 7.1, spec.z - 9.85, 2.7, 0.18, 0, 4.1);
    this.collider(spec.x + 7.1, spec.z - 9.85, 2.7, 0.18, 0, 4.1);
    this.collider(spec.x - 7.1, spec.z + 9.85, 2.7, 0.18, 0, 4.1);
    this.collider(spec.x + 7.1, spec.z + 9.85, 2.7, 0.18, 0, 4.1);

    addBox(root, WALL, 0, 10.65, 0, 20, 0.34, 12.5);
    addBox(root, CYAN, 0, 10.46, 0, 16, 0.08, 10.5);
    addBox(root, DARK, 0, 0.48, -5.9, 5.4, 0.75, 0.95);
    addBox(root, PINK, 0, 1.12, -5.9, 4.8, 0.08, 0.12);
    addBox(root, DARK, 0, 2.9, -6.3, 5.2, 1.2, 0.18);
    addBox(root, CYAN, 0, 2.9, -6.19, 4.4, 0.06, 0.06);

    const gateGeometry = new THREE.InstancedMesh(BOX, METAL, 6);
    for (let index = 0; index < 6; index++) {
      const x = -6.25 + index * 2.5;
      setInstance(gateGeometry, index, x, 0.65, 0.9, 0.6, 1.3, 1.4);
    }
    gateGeometry.instanceMatrix.needsUpdate = true;
    root.add(gateGeometry);
    const gateLights = new THREE.InstancedMesh(BOX, CYAN, 6);
    for (let index = 0; index < 6; index++) {
      setInstance(gateLights, index, -6.25 + index * 2.5, 1.34, 0.9, 0.42, 0.08, 0.12);
    }
    gateLights.instanceMatrix.needsUpdate = true;
    root.add(gateLights);

    const benches = new THREE.InstancedMesh(BOX, SEAT, 8);
    for (let index = 0; index < 8; index++) {
      const x = (index % 4) * 2.1 - 3.15;
      const z = index < 4 ? -3.2 : 4.3;
      setInstance(benches, index, x, 0.72, z, 1.75, 0.26, 0.62);
    }
    benches.instanceMatrix.needsUpdate = true;
    root.add(benches);

    const platformLights = new THREE.InstancedMesh(BOX, WARM, 10);
    for (let index = 0; index < 10; index++) {
      setInstance(platformLights, index, -8.5 + index * 1.9, 10.25, 0, 0.8, 0.08, 0.3);
    }
    platformLights.instanceMatrix.needsUpdate = true;
    root.add(platformLights);
    for (const z of [-5.8, 5.8]) {
      addBox(root, PINK, 0, METRO_PLATFORM_HEIGHT + 0.02, z, 19.5, 0.045, 0.16);
    }

    const ties = new THREE.InstancedMesh(BOX, METAL, 13);
    for (let index = 0; index < 13; index++) {
      setInstance(ties, index, -9 + index * 1.5, METRO_PLATFORM_HEIGHT + 0.1, 0, 0.34, 0.18, 3.8);
    }
    ties.instanceMatrix.needsUpdate = true;
    root.add(ties);
    for (const z of [-1.25, 1.25]) {
      addBox(root, METAL, 0, METRO_PLATFORM_HEIGHT + 0.21, z, 20, 0.15, 0.16);
    }

    const sign = new THREE.Mesh(new THREE.PlaneGeometry(15, 2.8), createStationSign(spec.name));
    sign.position.set(0, 5.2, 10.08);
    root.add(sign);

    if (spec.id === 'sunny-side') {
      const stairwell = new THREE.InstancedMesh(BOX, PLATFORM, 6);
      for (let index = 0; index < 6; index++) {
        setInstance(
          stairwell,
          index,
          -6.1,
          0.26 + (5 - index) * 0.13,
          -8.6 + index * 0.72,
          3.8,
          0.22,
          0.76,
        );
      }
      stairwell.instanceMatrix.needsUpdate = true;
      root.add(stairwell);
      addBox(root, WALL, -8.25, 0.95, -6.5, 0.22, 1.9, 4.7);
      addBox(root, WALL, -3.95, 0.95, -6.5, 0.22, 1.9, 4.7);
      addBox(root, CYAN, -6.1, 2.25, -8.85, 4.8, 0.12, 0.18);
      const marker = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 2.4), createMetroMarker());
      marker.position.set(-6.1, 4.45, -9.45);
      root.add(marker);
    }

    const elevator = new THREE.Group();
    elevator.position.set(-6.1, 0, -4.4);
    addBox(elevator, GLASS, -0.95, 1.45, 0, 0.1, 2.9, 2.3);
    addBox(elevator, GLASS, 0.95, 1.45, 0, 0.1, 2.9, 2.3);
    addBox(elevator, GLASS, 0, 1.45, -1.1, 1.9, 2.9, 0.1);
    addBox(elevator, METAL, 0, 0.08, 0, 1.85, 0.16, 2.2);
    addBox(elevator, CYAN, 0, 2.94, 0, 0.1, 0.08, 2.25);
    root.add(elevator);
    (root.userData as { elevator?: THREE.Group }).elevator = elevator;

    const commuterBodies = new THREE.InstancedMesh(BODY, SEAT, 4);
    const commuterHeads = new THREE.InstancedMesh(HEAD, WARM, 4);
    const commuterPositions = [[-5.8, -5.1], [-2.4, 2.2], [3.1, -3.4], [5.4, 2.7]];
    for (let index = 0; index < commuterPositions.length; index++) {
      const [x, z] = commuterPositions[index];
      setInstance(commuterBodies, index, x, 0.88, z, 0.78, 1.2, 0.78, index * 0.7);
      setInstance(commuterHeads, index, x, 1.68, z, 1, 1, 1);
    }
    commuterBodies.instanceMatrix.needsUpdate = true;
    commuterHeads.instanceMatrix.needsUpdate = true;
    root.add(commuterBodies, commuterHeads);

    const train = this.buildTrain();
    root.add(train);
    train.position.set(-25, METRO_PLATFORM_HEIGHT, 0);

    return {
      ...spec,
      root,
      train,
      commuterBodies,
      commuterHeads,
      commuterPhases: [0, 1.7, 3.1, 4.5],
      arrivalRemaining: -1,
      arrived: false,
      trainX: -25,
    };
  }

  private buildTrain(): THREE.Group {
    const train = new THREE.Group();
    train.name = 'three-car-neon-metro-train';
    const cars = new THREE.InstancedMesh(BOX, TRAIN_BODY, 3);
    const roofLines = new THREE.InstancedMesh(BOX, CYAN, 3);
    const windows = new THREE.InstancedMesh(BOX, TRAIN_WINDOW, 12);
    const doors = new THREE.InstancedMesh(BOX, PINK, 12);
    for (let car = 0; car < 3; car++) {
      const x = (car - 1) * 6.4;
      setInstance(cars, car, x, 1.38, 0, 6.15, 2.45, 3.15);
      setInstance(roofLines, car, x, 2.65, 0, 5.9, 0.08, 2.84);
      for (let side = 0; side < 2; side++) {
        const z = side === 0 ? -1.6 : 1.6;
        for (let pane = 0; pane < 2; pane++) {
          setInstance(windows, car * 4 + side * 2 + pane, x + (pane === 0 ? -1.65 : 1.65), 1.72, z, 1.25, 0.82, 0.07);
        }
        for (let door = 0; door < 2; door++) {
          setInstance(doors, car * 4 + side * 2 + door, x + (door === 0 ? -0.56 : 0.56), 1.2, z * 1.01, 0.09, 1.8, 0.04);
        }
      }
    }
    cars.instanceMatrix.needsUpdate = true;
    roofLines.instanceMatrix.needsUpdate = true;
    windows.instanceMatrix.needsUpdate = true;
    doors.instanceMatrix.needsUpdate = true;
    train.add(cars, roofLines, windows, doors);
    return train;
  }

  private buildCabin(): void {
    this.cabin.name = 'metro-train-interior';
    this.cabin.position.copy(CABIN_ORIGIN);
    addBox(this.cabin, FLOOR, 0, 0.04, 0, 6.1, 0.08, 3.1);
    addBox(this.cabin, WALL, 0, 1.45, -1.52, 6.1, 2.8, 0.12);
    addBox(this.cabin, WALL, 0, 1.45, 1.52, 6.1, 2.8, 0.12);
    addBox(this.cabin, DARK, 0, 2.86, 0, 6.1, 0.16, 3.1);
    for (const z of [-1.43, 1.43]) {
      addBox(this.cabin, TRAIN_WINDOW, 0, 1.85, z, 5.15, 0.82, 0.08);
    }
    const seats = new THREE.InstancedMesh(BOX, SEAT, 8);
    for (let index = 0; index < 8; index++) {
      const x = (index % 4) * 1.32 - 1.98;
      const z = index < 4 ? -0.95 : 0.95;
      setInstance(seats, index, x, 0.58, z, 1.05, 0.3, 0.72);
    }
    seats.instanceMatrix.needsUpdate = true;
    this.cabin.add(seats);
    const poles = new THREE.InstancedMesh(BOX, METAL, 6);
    for (let index = 0; index < 6; index++) {
      setInstance(poles, index, -2.35 + index * 0.94, 1.55, 0, 0.07, 2.7, 0.07);
    }
    poles.instanceMatrix.needsUpdate = true;
    this.cabin.add(poles);
    addBox(this.cabin, DARK, 0, 2.62, 0, 2.4, 0.28, 0.08);
    addBox(this.cabin, CYAN, 0, 2.62, 0.06, 2.0, 0.06, 0.04);
  }

  private beginElevator(stopIndex: number, player: Player, position: THREE.Vector3): void {
    const fromY = position.y > METRO_PLATFORM_HEIGHT * 0.55 ? METRO_PLATFORM_HEIGHT : 0;
    const toY = fromY === 0 ? METRO_PLATFORM_HEIGHT : 0;
    player.beginCinematic();
    this.elevatorTravel = { stopIndex, elapsed: 0, fromY, toY };
  }

  private updateElevator(deltaTime: number, player: Player): void {
    if (!this.elevatorTravel) return;
    const travel = this.elevatorTravel;
    const stop = this.stops[travel.stopIndex];
    travel.elapsed = Math.min(0.85, travel.elapsed + deltaTime);
    const progress = THREE.MathUtils.smoothstep(travel.elapsed / 0.85, 0, 1);
    const y = THREE.MathUtils.lerp(travel.fromY, travel.toY, progress);
    const elevator = stop.root.userData.elevator as THREE.Group | undefined;
    if (elevator) elevator.position.y = y;
    player.setPosition(new THREE.Vector3(stop.x - 6.1, y, stop.z - 4.4));
    if (travel.elapsed >= 0.85) {
      this.elevatorTravel = null;
      player.finishCinematic();
      player.root.rotation.y = 0;
      this.cameraResetPending = true;
    }
  }

  private boardTrain(stopIndex: number, player: Player): void {
    this.currentStopIndex = stopIndex;
    this.onboard = true;
    this.cabin.visible = true;
    player.beginCinematic();
    player.setPosition(CABIN_ORIGIN);
    player.root.rotation.set(0, 0, 0);
    this.cameraResetPending = true;
  }

  private exitTrain(player: Player): void {
    const stop = this.stops[this.currentStopIndex];
    const platformPosition = new THREE.Vector3(stop.x, METRO_PLATFORM_HEIGHT, stop.z + 4.4);
    this.onboard = false;
    this.transit = null;
    this.cabin.visible = false;
    player.setPosition(platformPosition);
    player.finishCinematic();
    player.root.rotation.set(0, 0, 0);
    this.cameraResetPending = true;
  }

  private updateTransit(deltaTime: number, player: Player): void {
    if (!this.transit) return;
    const transit = this.transit;
    transit.elapsed = Math.min(transit.duration, transit.elapsed + deltaTime);
    const source = this.stops[transit.from];
    source.trainX = THREE.MathUtils.lerp(0, -25, THREE.MathUtils.smoothstep(transit.elapsed / 1.1, 0, 1));
    source.train.position.x = source.trainX;
    if (transit.elapsed + 1e-6 < transit.duration) return;
    const destination = this.stops[transit.to];
    this.currentStopIndex = transit.to;
    destination.arrived = true;
    destination.arrivalRemaining = 0;
    destination.trainX = 0;
    destination.train.position.x = 0;
    this.onboard = false;
    this.cabin.visible = false;
    player.setPosition(new THREE.Vector3(destination.x, METRO_PLATFORM_HEIGHT, destination.z + 4.4));
    player.finishCinematic();
    player.root.rotation.set(0, 0, 0);
    this.transit = null;
    this.cameraResetPending = true;
  }

  private animateCommuters(stop: MetroStop, deltaTime: number): void {
    const bodies = stop.commuterBodies;
    const heads = stop.commuterHeads;
    for (let index = 0; index < COMMUTER_POSITIONS.length; index++) {
      const [x, z] = COMMUTER_POSITIONS[index];
      stop.commuterPhases[index] += deltaTime * (0.65 + index * 0.08);
      const bob = Math.sin(this.elapsed * 1.1 + stop.commuterPhases[index]) * 0.035;
      setInstance(bodies, index, x, 0.88 + bob, z, 0.78, 1.2, 0.78, index * 0.7);
      setInstance(heads, index, x, 1.68 + bob, z, 1, 1, 1);
    }
    bodies.instanceMatrix.needsUpdate = true;
    heads.instanceMatrix.needsUpdate = true;
  }

  private isNearElevator(stop: MetroStop, position: THREE.Vector3): boolean {
    return Math.hypot(position.x - (stop.x - 6.1), position.z - (stop.z - 4.4)) <= 2.8
      && Math.abs(position.y - (position.y > METRO_PLATFORM_HEIGHT * 0.55 ? METRO_PLATFORM_HEIGHT : 0)) <= 1.5;
  }

  private isNearTrainDoor(stop: MetroStop, position: THREE.Vector3): boolean {
    return Math.abs(position.x - stop.x) <= 8.5
      && Math.abs(position.z - (stop.z + 4.4)) <= 4.2;
  }

  private nearStopIndex(position: THREE.Vector3, radius: number): number {
    let bestIndex = -1;
    let bestDistance = radius;
    for (let index = 0; index < this.stops.length; index++) {
      const stop = this.stops[index];
      const distance = Math.hypot(position.x - stop.x, position.z - stop.z);
      if (distance <= bestDistance) {
        bestDistance = distance;
        bestIndex = index;
      }
    }
    return bestIndex;
  }

  private closestStopIndex(x: number, z: number): number {
    let bestIndex = 0;
    let bestDistanceSq = Infinity;
    for (let index = 0; index < this.stops.length; index++) {
      const stop = this.stops[index];
      const dx = x - stop.x;
      const dz = z - stop.z;
      const distanceSq = dx * dx + dz * dz;
      if (distanceSq < bestDistanceSq) {
        bestDistanceSq = distanceSq;
        bestIndex = index;
      }
    }
    return bestIndex;
  }

  private resetArrival(stop: MetroStop): void {
    stop.arrivalRemaining = -1;
    stop.arrived = false;
    stop.trainX = -25;
    stop.train.position.x = -25;
  }
}
