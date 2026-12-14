import * as THREE from 'three';
import { Boat, type BoatSpawn } from './Boat';
import {
  COASTAL_BEACH_START_Z,
  COASTAL_BOARDWALK_Z,
  COASTAL_CITY_EDGE_Z,
  COASTAL_RENDER_RADIUS,
  COASTAL_SHORELINE_Z,
  COASTAL_WATERLINE_Z,
  isCoastalDistrict,
  isCoastalWater,
} from './CoastalLayout';
import type { Player } from './Player';

export type CoastalPrompt = {
  action: string;
  key: string;
  name: string;
};

export type CoastalAction = {
  handled: boolean;
  message: string;
  cashReward?: number;
};

type BuoyRaceTarget = {
  x: number;
  z: number;
};

type FishingState = 'idle' | 'waiting' | 'bite';

const FISH_NAMES = [
  'Sir Blubbers the Third',
  "Advait's Lost Slipper",
  'Turbo Tuna 3000',
  'Suspiciously Wide Sardine',
  'Tax-Evading Shark',
  'Neon Clout Salmon',
  'Lil Bass Drop',
  'Professor Bubbles',
  'Soggy McNugget Fish',
  "The One That Didn't Escape",
];

const BOAT_SPAWNS: BoatSpawn[] = [
  { type: 'speedboat', name: 'NEON RUNNER · SPEEDBOAT', color: 0xf05a89, position: [-27, 752], yaw: Math.PI / 2 },
  { type: 'skiff', name: 'PIER RAT · FISHING SKIFF', color: 0xe7d2a0, position: [18, 752], yaw: Math.PI / 2 },
  { type: 'yacht', name: 'VILLA MAR · COASTAL YACHT', color: 0x4abdc3, position: [69, 752], yaw: Math.PI / 2 },
];

const RACE_TARGETS: BuoyRaceTarget[] = [
  { x: 0, z: 865 },
  { x: 145, z: 1040 },
  { x: 100, z: 1280 },
  { x: -145, z: 1320 },
  { x: -215, z: 1070 },
  { x: 0, z: 865 },
];

function makeInstancedBoxes(
  parent: THREE.Object3D,
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  transforms: Array<{ position: THREE.Vector3; scale: THREE.Vector3; yaw?: number }>,
): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(geometry, material, transforms.length);
  const dummy = new THREE.Object3D();
  for (let index = 0; index < transforms.length; index++) {
    const transform = transforms[index];
    dummy.position.copy(transform.position);
    dummy.scale.copy(transform.scale);
    dummy.rotation.set(0, transform.yaw ?? 0, 0);
    dummy.updateMatrix();
    mesh.setMatrixAt(index, dummy.matrix);
  }

  mesh.instanceMatrix.needsUpdate = true;
  parent.add(mesh);
  return mesh;
}

export class CoastalZone {
  readonly root = new THREE.Group();
  readonly boats: Boat[] = [];
  private readonly ocean: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial>;
  private readonly lighthouseBeacon: THREE.Group;
  private fishingLine!: THREE.Line<THREE.BufferGeometry, THREE.LineBasicMaterial>;
  private bobber!: THREE.Mesh;
  private biteSplash!: THREE.Mesh;
  private readonly fishLog: string[] = [];
  private readonly input = new Set<string>();
  private readonly waterBasePositions: Float32Array;
  private readonly exitPosition = new THREE.Vector3();
  private readonly driverSeat = new THREE.Vector3();
  private activeBoat: Boat | null = null;
  private elapsed = 0;
  private waveUpdateTimer = 0;
  private fishingState: FishingState = 'idle';
  private fishingTimer = 0;
  private fishBiteTimer = 0;
  private catchBanner = '';
  private catchBannerTimer = 0;
  private statusMessage = '';
  private statusTimer = 0;
  private fishingAnchor = new THREE.Vector3();
  private bobberPosition = new THREE.Vector3();
  private fishCountValue = 0;
  private fishingEarningsValue = 0;
  private raceActive = false;
  private raceElapsed = 0;
  private raceCheckpoint = 0;
  private raceMessage = '';
  private raceMessageTimer = 0;
  private controlsActive = true;
  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (!this.controlsActive || event.repeat) return;
    if (['KeyW', 'KeyA', 'KeyS', 'KeyD'].includes(event.code)) this.input.add(event.code);
  };
  private readonly onKeyUp = (event: KeyboardEvent): void => {
    this.input.delete(event.code);
  };
  private readonly onBlur = (): void => {
    this.input.clear();
  };

  constructor(scene: THREE.Scene) {
    this.root.name = 'beach-and-ocean-district';
    const waterGeometry = new THREE.PlaneGeometry(1800, 1500, 72, 60);
    waterGeometry.rotateX(-Math.PI / 2);
    this.waterBasePositions = new Float32Array(waterGeometry.attributes.position.array);
    this.ocean = new THREE.Mesh(
      waterGeometry,
      new THREE.MeshStandardMaterial({
        color: 0x238da5,
        emissive: 0x064958,
        emissiveIntensity: 0.12,
        metalness: 0.12,
        roughness: 0.32,
        transparent: true,
        opacity: 0.94,
      }),
    );
    this.ocean.position.set(0, 0.16, 1450);
    this.ocean.frustumCulled = true;
    this.root.add(this.ocean);

    this.buildShoreline();
    this.buildBoardwalk();
    this.buildMarinaSign();
    this.buildBeachProps();
    this.buildLighthouse();
    this.buildBuoyCourse();
    this.spawnBoats();
    this.buildFishingProps();
    this.lighthouseBeacon = this.root.getObjectByName('lighthouse-beacon') as THREE.Group;
    scene.add(this.root);

    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
  }

  get isDrivingBoat(): boolean {
    return this.activeBoat !== null;
  }

  get drivingBoat(): Boat | null {
    return this.activeBoat;
  }

  damageDrivingBoat(amount: number): number {
    return this.activeBoat?.damageFromGunfire(amount) ?? 100;
  }

  get fishCount(): number {
    return this.fishCountValue;
  }

  get fishingEarnings(): number {
    return this.fishingEarningsValue;
  }

  get recentFishLog(): string {
    return this.fishLog.slice(-3).reverse().join('  ·  ');
  }

  get fishBannerText(): string {
    return this.catchBannerTimer > 0 ? this.catchBanner : '';
  }

  get fishingPrompt(): CoastalPrompt | null {
    if (this.fishingState === 'bite') {
      return { key: 'E', action: 'REEL IN YOUR CATCH', name: 'FISH ON THE LINE!' };
    }
    if (this.fishingState === 'waiting') {
      return { key: 'F', action: 'CANCEL FISHING', name: 'LINE IN THE WATER' };
    }
    return null;
  }

  get hudStatus(): string {
    if (this.raceActive) {
      return `BUOY RUN · CHECKPOINT ${this.raceCheckpoint + 1}/5 · ${this.raceElapsed.toFixed(1)}s`;
    }
    if (this.raceMessageTimer > 0) return this.raceMessage;
    if (this.statusTimer > 0) return this.statusMessage;
    if (this.fishingState === 'bite') return 'FISH ON THE LINE · PRESS E TO REEL';
    if (this.fishingState === 'waiting') return 'FISHING · WAIT FOR A BITE';
    return '';
  }

  setControlsActive(active: boolean): void {
    this.controlsActive = active;
    if (!active) this.input.clear();
  }

  getPlayerPosition(fallback: THREE.Vector3): THREE.Vector3 {
    return this.activeBoat?.position ?? fallback;
  }

  isWater(x: number, z: number): boolean {
    return isCoastalWater(x, z);
  }

  isDistrict(x: number, z: number): boolean {
    return isCoastalDistrict(x, z);
  }

  getDistrictName(x: number, z: number): string | null {
    return this.isDistrict(x, z) ? 'BEACH & OCEAN' : null;
  }

  getWaterHeight(x: number, z: number): number {
    return 0.2
      + Math.sin(x * 0.024 + this.elapsed * 1.15) * 0.11
      + Math.sin(z * 0.031 - this.elapsed * 0.92) * 0.075
      + Math.sin((x + z) * 0.012 + this.elapsed * 0.58) * 0.045;
  }

  getInteractionPrompt(position: THREE.Vector3): CoastalPrompt | null {
    if (this.fishingState === 'bite') {
      return { key: 'E', action: 'REEL IN YOUR CATCH', name: 'FISH ON THE LINE!' };
    }
    if (this.activeBoat) {
      if (this.raceNearStart(this.activeBoat.position) && !this.raceActive) {
        return { key: 'E', action: 'START BUOY RACE', name: 'OCEAN CHECKPOINT RUN' };
      }
      return { key: 'E', action: 'EXIT BOAT', name: this.activeBoat.name };
    }
    const nearest = this.findNearbyBoat(position);
    if (nearest) return { key: 'E', action: 'BOARD BOAT', name: nearest.name };
    if (this.isOnFishingPier(position)) {
      return { key: 'F', action: 'CAST FISHING LINE', name: 'PIER FISHING' };
    }
    return null;
  }

  handleInteraction(position: THREE.Vector3, player: Player): CoastalAction {
    if (this.fishingState === 'bite') return this.reelInCatch();
    if (this.activeBoat && this.raceNearStart(this.activeBoat.position) && !this.raceActive) {
      this.raceActive = true;
      this.raceElapsed = 0;
      this.raceCheckpoint = 0;
      this.raceMessage = 'OCEAN BUOY RUN STARTED · HIT EVERY CHECKPOINT';
      this.raceMessageTimer = 2.8;
      return { handled: true, message: this.raceMessage };
    }
    if (this.activeBoat) {
      if (this.fishingState !== 'idle') this.cancelFishing('FISHING LINE RETRIEVED');
      const boat = this.activeBoat;
      boat.getExitPosition(this.exitPosition);
      this.activeBoat = null;
      if (this.raceActive) {
        this.raceActive = false;
        this.raceMessage = 'BUOY RUN ABORTED';
        this.raceMessageTimer = 2.8;
      }
      player.exitVehicle(this.exitPosition, boat.yaw);
      this.statusMessage = 'BOAT EXITED · SWIM OR WALK BACK TO THE BEACH';
      this.statusTimer = 3;
      return { handled: true, message: this.statusMessage };
    }
    const boat = this.findNearbyBoat(position);
    if (!boat) return { handled: false, message: '' };
    this.activeBoat = boat;
    player.enterVehicle(boat.root, false, boat.getDriverSeat(this.driverSeat), boat.type === 'yacht' ? 0.7 : 0.62);
    this.statusMessage = `BOARDED ${boat.name} · W THROTTLE · A/D STEER`;
    this.statusTimer = 3;
    return { handled: true, message: this.statusMessage };
  }

  handleFishingKey(position: THREE.Vector3): CoastalAction {
    if (this.fishingState !== 'idle') {
      this.cancelFishing('FISHING LINE RETRIEVED');
      return { handled: true, message: 'FISHING LINE RETRIEVED' };
    }
    if (!this.activeBoat && !this.isOnFishingPier(position)) return { handled: false, message: '' };
    this.beginFishing(position);
    return { handled: true, message: 'LINE CAST · WAIT FOR A BITE' };
  }

  update(deltaTime: number, playerPosition: THREE.Vector3): void {
    const dt = Math.min(deltaTime, 0.05);
    this.elapsed += dt;
    this.catchBannerTimer = Math.max(0, this.catchBannerTimer - dt);
    this.statusTimer = Math.max(0, this.statusTimer - dt);
    this.raceMessageTimer = Math.max(0, this.raceMessageTimer - dt);

    const dx = playerPosition.x;
    const dz = playerPosition.z - 1030;
    const coastalApproach = playerPosition.z >= COASTAL_CITY_EDGE_Z - 120;
    this.root.visible = this.activeBoat !== null
      || (coastalApproach && dx * dx + dz * dz <= COASTAL_RENDER_RADIUS * COASTAL_RENDER_RADIUS);
    if (!this.root.visible) return;

    const nearWater = playerPosition.z >= COASTAL_WATERLINE_Z - 450
      && Math.abs(playerPosition.x) <= 1000;
    if (nearWater) {
      this.waveUpdateTimer -= dt;
      if (this.waveUpdateTimer <= 0) {
        this.waveUpdateTimer = 0.1;
        this.updateOceanWaves();
      }
    }
    const beaconDx = playerPosition.x + 360;
    const beaconDz = playerPosition.z - 805;
    if (beaconDx * beaconDx + beaconDz * beaconDz <= 1350 * 1350) {
      this.lighthouseBeacon.rotation.y += dt * 0.62;
    }

    for (const boat of this.boats) {
      const boatDx = boat.position.x - playerPosition.x;
      const boatDz = boat.position.z - playerPosition.z;
      const boatActive = boat === this.activeBoat;
      const nearBoat = boatDx * boatDx + boatDz * boatDz <= 320 * 320;
      if (boatActive || nearBoat) {
        boat.update(
          dt,
          boatActive ? this.input : new Set<string>(),
          this.elapsed,
          (x, z) => this.getWaterHeight(x, z),
          (x, z, yaw, speed) => this.isAtBoatRamp(x, z, yaw, speed),
          boatActive,
        );
      }
      boat.root.visible = boatActive || nearBoat;
    }

    this.updateFishing(dt, playerPosition);
    this.updateBuoyRace(dt, playerPosition);
  }

  dispose(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
  }

  private buildShoreline(): void {
    const sand = new THREE.Mesh(
      new THREE.PlaneGeometry(1050, COASTAL_SHORELINE_Z - COASTAL_BEACH_START_Z),
      new THREE.MeshLambertMaterial({ color: 0xd5bc83 }),
    );
    sand.rotation.x = -Math.PI / 2;
    sand.position.set(0, 0.015, (COASTAL_BEACH_START_Z + COASTAL_SHORELINE_Z) / 2);
    this.root.add(sand);

    const shallowWater = new THREE.Mesh(
      new THREE.PlaneGeometry(1050, 35),
      new THREE.MeshLambertMaterial({
        color: 0x63c7c5,
        transparent: true,
        opacity: 0.65,
        side: THREE.DoubleSide,
      }),
    );
    shallowWater.rotation.x = -Math.PI / 2;
    shallowWater.position.set(0, 0.12, COASTAL_SHORELINE_Z - 12);
    this.root.add(shallowWater);

    const foamGeometry = new THREE.TorusGeometry(1, 0.12, 4, 8);
    const foam = new THREE.InstancedMesh(
      foamGeometry,
      new THREE.MeshBasicMaterial({ color: 0xe4ffff, transparent: true, opacity: 0.58 }),
      64,
    );
    const dummy = new THREE.Object3D();
    for (let index = 0; index < 64; index++) {
      const x = -492 + index * 15.6;
      dummy.position.set(x, 0.19, COASTAL_SHORELINE_Z - 8 + Math.sin(index * 2.3) * 2.2);
      dummy.rotation.x = Math.PI / 2;
      dummy.scale.set(0.8 + (index % 4) * 0.3, 0.45, 0.55);
      dummy.updateMatrix();
      foam.setMatrixAt(index, dummy.matrix);
    }
    foam.instanceMatrix.needsUpdate = true;
    this.root.add(foam);
  }

  private buildBoardwalk(): void {
    const boulevard = new THREE.Mesh(
      new THREE.BoxGeometry(15, 0.22, 126),
      new THREE.MeshStandardMaterial({ color: 0x313d44, roughness: 0.9 }),
    );
    boulevard.position.set(0, 0.08, 500);
    this.root.add(boulevard);
    const roadStripe = new THREE.Mesh(
      new THREE.BoxGeometry(0.16, 0.025, 118),
      new THREE.MeshBasicMaterial({ color: 0xf0d476 }),
    );
    roadStripe.position.set(0, 0.2, 500);
    this.root.add(roadStripe);

    const plankGeometry = new THREE.BoxGeometry(3.5, 0.14, 17.5);
    const plankMaterial = new THREE.MeshStandardMaterial({ color: 0x8c6448, roughness: 0.88 });
    const boardwalkPlanks: Array<{ position: THREE.Vector3; scale: THREE.Vector3 }> = [];
    for (let x = -420; x <= 420; x += 3.8) {
      boardwalkPlanks.push({
        position: new THREE.Vector3(x, 0.26, COASTAL_BOARDWALK_Z),
        scale: new THREE.Vector3(1, 1, 1),
      });
    }
    makeInstancedBoxes(this.root, plankGeometry, plankMaterial, boardwalkPlanks);
    const pier = new THREE.Mesh(
      new THREE.BoxGeometry(14, 0.28, 410),
      new THREE.MeshStandardMaterial({ color: 0x72533e, roughness: 0.86 }),
    );
    pier.position.set(0, 0.23, 822);
    this.root.add(pier);
    const pierPlanks: Array<{ position: THREE.Vector3; scale: THREE.Vector3 }> = [];
    for (let z = 620; z < 1027; z += 2.6) {
      pierPlanks.push({
        position: new THREE.Vector3(0, 0.42, z),
        scale: new THREE.Vector3(1, 1, 1),
      });
    }
    makeInstancedBoxes(
      this.root,
      new THREE.BoxGeometry(13.5, 0.12, 2.25),
      new THREE.MeshStandardMaterial({ color: 0x9a7352, roughness: 0.88 }),
      pierPlanks,
    );

    const dock = new THREE.Mesh(
      new THREE.BoxGeometry(172, 0.3, 12),
      new THREE.MeshStandardMaterial({ color: 0x685141, roughness: 0.86 }),
    );
    dock.position.set(0, 0.18, 742);
    this.root.add(dock);
    const dockPlanks: Array<{ position: THREE.Vector3; scale: THREE.Vector3 }> = [];
    for (let x = -83; x < 84; x += 2.8) {
      dockPlanks.push({ position: new THREE.Vector3(x, 0.37, 742), scale: new THREE.Vector3(1, 1, 1) });
    }
    makeInstancedBoxes(
      this.root,
      new THREE.BoxGeometry(2.4, 0.12, 11.6),
      plankMaterial,
      dockPlanks,
    );

    const postPositions: Array<{ position: THREE.Vector3; scale: THREE.Vector3 }> = [];
    const railPositions: Array<{ position: THREE.Vector3; scale: THREE.Vector3 }> = [];
    for (let z = 625; z <= 1024; z += 12) {
      for (const x of [-6.9, 6.9]) {
        postPositions.push({ position: new THREE.Vector3(x, 1.12, z), scale: new THREE.Vector3(0.28, 1.75, 0.28) });
      }
    }
    for (const x of [-6.9, 6.9]) {
      railPositions.push({ position: new THREE.Vector3(x, 1.75, 822), scale: new THREE.Vector3(0.18, 0.18, 398) });
    }
    const railMaterial = new THREE.MeshStandardMaterial({ color: 0x56646a, metalness: 0.35, roughness: 0.62 });
    makeInstancedBoxes(this.root, new THREE.BoxGeometry(1, 1, 1), railMaterial, postPositions);
    makeInstancedBoxes(this.root, new THREE.BoxGeometry(1, 1, 1), railMaterial, railPositions);

    const pierLights = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.23, 7, 5),
      new THREE.MeshBasicMaterial({ color: 0x53eee5, toneMapped: false }),
      26,
    );
    const dummy = new THREE.Object3D();
    for (let index = 0; index < 26; index++) {
      dummy.position.set(index % 2 === 0 ? -6.1 : 6.1, 1.8, 632 + Math.floor(index / 2) * 30);
      dummy.updateMatrix();
      pierLights.setMatrixAt(index, dummy.matrix);
    }
    pierLights.instanceMatrix.needsUpdate = true;
    this.root.add(pierLights);
  }

  private buildMarinaSign(): void {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 128;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Unable to create the coastal district sign.');
    context.fillStyle = '#102b36';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.strokeStyle = '#65fff0';
    context.lineWidth = 5;
    context.strokeRect(8, 8, canvas.width - 16, canvas.height - 16);
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.shadowColor = '#49f4e3';
    context.shadowBlur = 18;
    context.fillStyle = '#c9fff4';
    context.font = '800 48px Arial';
    context.fillText('NEON MARINA', canvas.width / 2, 53);
    context.shadowBlur = 0;
    context.fillStyle = '#f4d991';
    context.font = '700 19px Arial';
    context.fillText('BEACH & OCEAN DISTRICT', canvas.width / 2, 96);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(19, 4.75),
      new THREE.MeshBasicMaterial({ map: texture, side: THREE.DoubleSide, toneMapped: false }),
    );
    sign.position.set(0, 5.3, 558);
    this.root.add(sign);
  }

  private buildBeachProps(): void {
    const palmPositions: Array<{ x: number; z: number; scale: number }> = [];
    for (let z = 455; z <= 610; z += 18) {
      palmPositions.push({ x: -13.5, z, scale: 0.9 + (z % 3) * 0.06 });
      palmPositions.push({ x: 13.5, z, scale: 0.92 + (z % 4) * 0.04 });
    }
    for (let x = -420; x <= 420; x += 38) {
      palmPositions.push({ x, z: 526, scale: 0.86 + (Math.abs(x) % 4) * 0.05 });
    }
    const trunks = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.24, 0.34, 6.8, 7),
      new THREE.MeshLambertMaterial({ color: 0x795435 }),
      palmPositions.length,
    );
    const leaves = new THREE.InstancedMesh(
      new THREE.ConeGeometry(1.4, 0.2, 7),
      new THREE.MeshLambertMaterial({ color: 0x3f815c }),
      palmPositions.length * 5,
    );
    const dummy = new THREE.Object3D();
    let leafIndex = 0;
    for (let index = 0; index < palmPositions.length; index++) {
      const palm = palmPositions[index];
      dummy.position.set(palm.x, 3.4, palm.z);
      dummy.scale.setScalar(palm.scale);
      dummy.rotation.z = Math.sin(index * 2.3) * 0.08;
      dummy.updateMatrix();
      trunks.setMatrixAt(index, dummy.matrix);
      for (let leaf = 0; leaf < 5; leaf++) {
        const angle = (leaf / 5) * Math.PI * 2;
        dummy.position.set(palm.x + Math.cos(angle) * 1.7 * palm.scale, 6.55 * palm.scale, palm.z + Math.sin(angle) * 1.7 * palm.scale);
        dummy.scale.set(palm.scale * 1.2, palm.scale * 3.6, palm.scale * 0.72);
        dummy.rotation.set(-0.2, angle, Math.cos(angle) * 0.2);
        dummy.updateMatrix();
        leaves.setMatrixAt(leafIndex++, dummy.matrix);
      }
    }
    trunks.instanceMatrix.needsUpdate = true;
    leaves.instanceMatrix.needsUpdate = true;
    this.root.add(trunks, leaves);

    const umbrellas = new THREE.InstancedMesh(
      new THREE.ConeGeometry(2.1, 0.48, 10),
      new THREE.MeshStandardMaterial({ color: 0xff7c9a, roughness: 0.76 }),
      16,
    );
    const poles = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.08, 0.11, 3, 6),
      new THREE.MeshStandardMaterial({ color: 0xc3b9a2, metalness: 0.4, roughness: 0.52 }),
      16,
    );
    const loungers = new THREE.InstancedMesh(
      new THREE.BoxGeometry(2.7, 0.22, 1),
      new THREE.MeshStandardMaterial({ color: 0xf1dfbb, roughness: 0.82 }),
      32,
    );
    for (let index = 0; index < 16; index++) {
      const x = -345 + (index % 8) * 96;
      const z = 578 + Math.floor(index / 8) * 87;
      dummy.position.set(x, 3.55, z);
      dummy.rotation.set(0, (index % 3) * 0.12, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      umbrellas.setMatrixAt(index, dummy.matrix);
      dummy.position.set(x, 1.85, z);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      poles.setMatrixAt(index, dummy.matrix);
      for (let side = 0; side < 2; side++) {
        dummy.position.set(x + (side === 0 ? -4 : 4), 0.43, z + 4);
        dummy.rotation.set(0, side ? 0.08 : -0.08, -0.08);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        loungers.setMatrixAt(index * 2 + side, dummy.matrix);
      }
    }
    umbrellas.instanceMatrix.needsUpdate = true;
    poles.instanceMatrix.needsUpdate = true;
    loungers.instanceMatrix.needsUpdate = true;
    this.root.add(umbrellas, poles, loungers);

    const towerPositions: Array<{ position: THREE.Vector3; scale: THREE.Vector3 }> = [];
    for (const x of [-235, 0, 235]) {
      const platform = new THREE.Mesh(
        new THREE.BoxGeometry(7.5, 0.46, 6.2),
        new THREE.MeshStandardMaterial({ color: 0xddd4c1, roughness: 0.75 }),
      );
      platform.position.set(x, 2.6, 630);
      this.root.add(platform);
      for (const dx of [-3, 3]) {
        for (const z of [-2.4, 2.4]) {
          towerPositions.push({ position: new THREE.Vector3(x + dx, 1.35, 630 + z), scale: new THREE.Vector3(0.25, 2.7, 0.25) });
        }
      }
      const roof = new THREE.Mesh(
        new THREE.BoxGeometry(9.2, 0.35, 7.4),
        new THREE.MeshStandardMaterial({ color: 0x2d6872, roughness: 0.72 }),
      );
      roof.position.set(x, 5.2, 630);
      this.root.add(roof);
      const ladder = new THREE.Mesh(
        new THREE.BoxGeometry(0.48, 3.5, 0.22),
        new THREE.MeshStandardMaterial({ color: 0x56646a, metalness: 0.4, roughness: 0.6 }),
      );
      ladder.position.set(x + 4, 1.8, 630);
      this.root.add(ladder);
    }
    makeInstancedBoxes(
      this.root,
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshStandardMaterial({ color: 0x5d665e, roughness: 0.85 }),
      towerPositions,
    );

    const partyRoot = new THREE.Group();
    partyRoot.position.set(300, 0, 612);
    const fire = new THREE.Mesh(
      new THREE.CylinderGeometry(1.8, 2.3, 0.5, 8),
      new THREE.MeshStandardMaterial({ color: 0x544538 }),
    );
    fire.position.y = 0.25;
    const flame = new THREE.Mesh(
      new THREE.ConeGeometry(1.15, 2.5, 7),
      new THREE.MeshBasicMaterial({ color: 0xff873f, toneMapped: false }),
    );
    flame.position.y = 1.55;
    const speakers = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshStandardMaterial({ color: 0x252c39, metalness: 0.2, roughness: 0.6 }),
      4,
    );
    const speakerDummy = new THREE.Object3D();
    for (let index = 0; index < 4; index++) {
      speakerDummy.position.set(index < 2 ? -4.5 : 4.5, 1.35, index % 2 ? -2.7 : 2.7);
      speakerDummy.scale.set(1.2, 2.7, 1.1);
      speakerDummy.updateMatrix();
      speakers.setMatrixAt(index, speakerDummy.matrix);
    }
    speakers.instanceMatrix.needsUpdate = true;
    const djDeck = new THREE.Mesh(
      new THREE.BoxGeometry(6.5, 1, 1.7),
      new THREE.MeshStandardMaterial({ color: 0x3f4058, emissive: 0x5c2c75, emissiveIntensity: 0.45 }),
    );
    djDeck.position.set(0, 0.65, -5.2);
    partyRoot.add(fire, flame, speakers, djDeck);
    this.root.add(partyRoot);

    const beachPeople = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.22, 0.28, 1.3, 6),
      new THREE.MeshLambertMaterial({ color: 0x3d6471 }),
      22,
    );
    const peopleHeads = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.23, 6, 5),
      new THREE.MeshLambertMaterial({ color: 0xe2ad83 }),
      22,
    );
    for (let index = 0; index < 22; index++) {
      const x = -380 + (index * 71) % 760;
      const z = 566 + (index * 29) % 138;
      dummy.position.set(x, 0.85, z);
      dummy.rotation.set(0, index * 0.8, 0);
      dummy.updateMatrix();
      beachPeople.setMatrixAt(index, dummy.matrix);
      dummy.position.set(x, 1.67, z);
      dummy.updateMatrix();
      peopleHeads.setMatrixAt(index, dummy.matrix);
    }
    beachPeople.instanceMatrix.needsUpdate = true;
    peopleHeads.instanceMatrix.needsUpdate = true;
    this.root.add(beachPeople, peopleHeads);
  }

  private buildLighthouse(): void {
    const island = new THREE.Mesh(
      new THREE.CylinderGeometry(19, 24, 1.8, 10),
      new THREE.MeshLambertMaterial({ color: 0x777a70 }),
    );
    island.position.set(-360, 0.15, 805);
    this.root.add(island);
    const tower = new THREE.Mesh(
      new THREE.CylinderGeometry(4.4, 6, 22, 9),
      new THREE.MeshStandardMaterial({ color: 0xe8e0cd, roughness: 0.7 }),
    );
    tower.position.set(-360, 11.4, 805);
    this.root.add(tower);
    const redBand = new THREE.Mesh(
      new THREE.CylinderGeometry(4.65, 5, 1.9, 9),
      new THREE.MeshStandardMaterial({ color: 0xb75254, roughness: 0.67 }),
    );
    redBand.position.set(-360, 8, 805);
    this.root.add(redBand);
    const lantern = new THREE.Mesh(
      new THREE.CylinderGeometry(4.3, 4.3, 3.8, 10),
      new THREE.MeshBasicMaterial({ color: 0xffe6a3, transparent: true, opacity: 0.55 }),
    );
    lantern.position.set(-360, 23.8, 805);
    this.root.add(lantern);
    const cap = new THREE.Mesh(
      new THREE.ConeGeometry(5.1, 3.6, 9),
      new THREE.MeshStandardMaterial({ color: 0x344c55, metalness: 0.4, roughness: 0.52 }),
    );
    cap.position.set(-360, 27.3, 805);
    this.root.add(cap);
    const beacon = new THREE.Group();
    beacon.name = 'lighthouse-beacon';
    beacon.position.set(-360, 24, 805);
    const beam = new THREE.Mesh(
      new THREE.ConeGeometry(1.2, 20, 12, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0xffedb5,
        transparent: true,
        opacity: 0.13,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    beam.rotation.z = -Math.PI / 2;
    beam.position.x = 9;
    beacon.add(beam);
    this.root.add(beacon);
  }

  private buildBuoyCourse(): void {
    const buoyGeometry = new THREE.CylinderGeometry(0.75, 1.1, 2.3, 8);
    const buoyMaterial = new THREE.MeshStandardMaterial({
      color: 0xff805f,
      emissive: 0x7d2a18,
      emissiveIntensity: 0.6,
      roughness: 0.48,
    });
    const buoys = new THREE.InstancedMesh(buoyGeometry, buoyMaterial, RACE_TARGETS.length);
    const rings = new THREE.InstancedMesh(
      new THREE.TorusGeometry(2.8, 0.16, 6, 16),
      new THREE.MeshBasicMaterial({ color: 0x5ef6e6, toneMapped: false }),
      RACE_TARGETS.length,
    );
    const dummy = new THREE.Object3D();
    for (let index = 0; index < RACE_TARGETS.length; index++) {
      const target = RACE_TARGETS[index];
      dummy.position.set(target.x, 1.15, target.z);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      buoys.setMatrixAt(index, dummy.matrix);
      dummy.position.set(target.x, 2.65, target.z);
      dummy.rotation.x = Math.PI / 2;
      dummy.updateMatrix();
      rings.setMatrixAt(index, dummy.matrix);
    }
    buoys.instanceMatrix.needsUpdate = true;
    rings.instanceMatrix.needsUpdate = true;
    this.root.add(buoys, rings);

    const rampPositions = [
      { x: -125, z: 1015 },
      { x: 0, z: 1155 },
      { x: 125, z: 1015 },
    ];
    const ramps = new THREE.InstancedMesh(
      new THREE.BoxGeometry(10, 0.65, 18),
      new THREE.MeshStandardMaterial({ color: 0x4d7180, metalness: 0.24, roughness: 0.56 }),
      rampPositions.length,
    );
    for (let index = 0; index < rampPositions.length; index++) {
      const ramp = rampPositions[index];
      dummy.position.set(ramp.x, 0.62, ramp.z);
      dummy.rotation.set(0.1, index === 1 ? 0 : index === 0 ? -0.14 : 0.14, 0);
      dummy.updateMatrix();
      ramps.setMatrixAt(index, dummy.matrix);
    }
    ramps.instanceMatrix.needsUpdate = true;
    this.root.add(ramps);
  }

  private spawnBoats(): void {
    for (const spawn of BOAT_SPAWNS) {
      const boat = new Boat(spawn);
      boat.root.position.y = 0.02;
      this.boats.push(boat);
      this.root.add(boat.root);
    }
  }

  private buildFishingProps(): void {
    const ropeGeometry = new THREE.BufferGeometry();
    const ropePositions = new Float32Array(19 * 3);
    ropeGeometry.setAttribute('position', new THREE.BufferAttribute(ropePositions, 3));
    ropeGeometry.setDrawRange(0, 19);
    this.fishingLine = new THREE.Line(
      ropeGeometry,
      new THREE.LineBasicMaterial({ color: 0xe6efe8, transparent: true, opacity: 0.9 }),
    );
    this.fishingLine.frustumCulled = false;
    this.fishingLine.visible = false;
    this.root.add(this.fishingLine);
    this.bobber = new THREE.Mesh(
      new THREE.SphereGeometry(0.26, 8, 6),
      new THREE.MeshStandardMaterial({ color: 0xff765f, emissive: 0x8d281e, emissiveIntensity: 0.4 }),
    );
    this.bobber.visible = false;
    this.root.add(this.bobber);
    this.biteSplash = new THREE.Mesh(
      new THREE.TorusGeometry(0.8, 0.11, 5, 14),
      new THREE.MeshBasicMaterial({ color: 0xe7ffff, transparent: true, opacity: 0.8 }),
    );
    this.biteSplash.rotation.x = Math.PI / 2;
    this.biteSplash.visible = false;
    this.root.add(this.biteSplash);
  }

  private updateOceanWaves(): void {
    const positions = this.ocean.geometry.attributes.position as THREE.BufferAttribute;
    for (let index = 0; index < positions.count; index++) {
      const x = this.waterBasePositions[index * 3];
      const baseZ = this.waterBasePositions[index * 3 + 2];
      const worldZ = this.ocean.position.z + baseZ;
      const wave = Math.sin(x * 0.024 + this.elapsed * 1.15) * 0.11
        + Math.sin(worldZ * 0.031 - this.elapsed * 0.92) * 0.075
        + Math.sin((x + worldZ) * 0.012 + this.elapsed * 0.58) * 0.045;
      positions.setZ(index, baseZ + wave);
    }
    positions.needsUpdate = true;
    this.ocean.geometry.computeVertexNormals();
  }

  private beginFishing(position: THREE.Vector3): void {
    this.fishingState = 'waiting';
    this.fishingTimer = 5.5 + Math.random() * 7.5;
    this.fishBiteTimer = 0;
    if (this.activeBoat) {
      this.fishingAnchor.set(
        this.activeBoat.position.x - Math.sin(this.activeBoat.yaw) * 2.6,
        this.activeBoat.position.y + 1.4,
        this.activeBoat.position.z - Math.cos(this.activeBoat.yaw) * 2.6,
      );
      this.bobberPosition.set(
        this.activeBoat.position.x - Math.sin(this.activeBoat.yaw) * 14,
        0.2,
        this.activeBoat.position.z - Math.cos(this.activeBoat.yaw) * 14,
      );
    } else {
      this.fishingAnchor.set(position.x, position.y + 1.1, position.z);
      this.bobberPosition.set(position.x, 0.2, Math.max(COASTAL_WATERLINE_Z + 8, position.z + 14));
    }
    this.fishingLine.visible = true;
    this.bobber.visible = true;
    this.biteSplash.visible = false;
  }

  private updateFishing(deltaTime: number, playerPosition: THREE.Vector3): void {
    if (this.fishingState === 'idle') return;
    if (!this.activeBoat && !this.isOnFishingPier(playerPosition)) {
      this.cancelFishing('FISHING CANCELED · RETURN TO THE PIER');
      return;
    }
    if (this.fishingState === 'waiting') {
      this.fishingTimer -= deltaTime;
      if (this.fishingTimer <= 0) {
        this.fishingState = 'bite';
        this.fishBiteTimer = 4.5;
        this.catchBanner = 'SOMETHING IS TUGGING THE LINE · PRESS E TO REEL!';
        this.catchBannerTimer = 3.2;
        this.biteSplash.visible = true;
      }
    } else if (this.fishingState === 'bite') {
      this.fishBiteTimer -= deltaTime;
      if (this.fishBiteTimer <= 0) {
        this.cancelFishing('THE FISH GOT AWAY · TRY AGAIN');
      }
    }
    const tug = this.fishingState === 'bite' ? Math.sin(this.elapsed * 24) * 0.65 : 0;
    this.bobberPosition.y = this.getWaterHeight(this.bobberPosition.x, this.bobberPosition.z) + 0.18 + tug;
    this.bobber.position.copy(this.bobberPosition);
    this.biteSplash.position.set(this.bobberPosition.x, this.bobberPosition.y - 0.1, this.bobberPosition.z);
    this.biteSplash.scale.setScalar(this.fishingState === 'bite' ? 1 + Math.sin(this.elapsed * 13) * 0.35 : 0.01);
    this.updateFishingRope();
  }

  private updateFishingRope(): void {
    const positions = this.fishingLine.geometry.attributes.position as THREE.BufferAttribute;
    for (let index = 0; index < positions.count; index++) {
      const progress = index / (positions.count - 1);
      const sag = Math.sin(progress * Math.PI) * (0.32 + Math.abs(this.bobberPosition.z - this.fishingAnchor.z) * 0.018);
      positions.setXYZ(
        index,
        THREE.MathUtils.lerp(this.fishingAnchor.x, this.bobberPosition.x, progress),
        THREE.MathUtils.lerp(this.fishingAnchor.y, this.bobberPosition.y, progress) - sag,
        THREE.MathUtils.lerp(this.fishingAnchor.z, this.bobberPosition.z, progress),
      );
    }
    positions.needsUpdate = true;
  }

  private reelInCatch(): CoastalAction {
    const name = FISH_NAMES[Math.floor(Math.random() * FISH_NAMES.length)];
    const reward = 80 + Math.floor(Math.random() * 421);
    this.fishCountValue++;
    this.fishingEarningsValue += reward;
    this.fishLog.push(name);
    if (this.fishLog.length > 10) this.fishLog.shift();
    this.fishingState = 'idle';
    this.fishingLine.visible = false;
    this.bobber.visible = false;
    this.biteSplash.visible = false;
    this.catchBanner = `CATCH OF THE DAY · ${name} · +$${reward}`;
    this.catchBannerTimer = 4.8;
    this.statusMessage = `CAUGHT ${name} · +$${reward}`;
    this.statusTimer = 4;
    return { handled: true, message: this.statusMessage, cashReward: reward };
  }

  private cancelFishing(message: string): void {
    this.fishingState = 'idle';
    this.fishingTimer = 0;
    this.fishBiteTimer = 0;
    this.fishingLine.visible = false;
    this.bobber.visible = false;
    this.biteSplash.visible = false;
    this.catchBanner = message;
    this.catchBannerTimer = 2.8;
    this.statusMessage = message;
    this.statusTimer = 3;
  }

  private isOnFishingPier(position: THREE.Vector3): boolean {
    return Math.abs(position.x) <= 7.6
      && position.z >= 615
      && position.z <= 1028;
  }

  private findNearbyBoat(position: THREE.Vector3): Boat | null {
    let nearest: Boat | null = null;
    let distanceSquared = 10.5 * 10.5;
    for (const boat of this.boats) {
      if (boat === this.activeBoat) continue;
      const candidate = boat.position.distanceToSquared(position);
      if (candidate < distanceSquared) {
        nearest = boat;
        distanceSquared = candidate;
      }
    }
    return nearest;
  }

  private raceNearStart(position: THREE.Vector3): boolean {
    const start = RACE_TARGETS[0];
    const dx = position.x - start.x;
    const dz = position.z - start.z;
    return dx * dx + dz * dz <= 28 * 28;
  }

  private updateBuoyRace(deltaTime: number, playerPosition: THREE.Vector3): void {
    if (!this.raceActive || !this.activeBoat) return;
    this.raceElapsed += deltaTime;
    const target = RACE_TARGETS[this.raceCheckpoint + 1];
    const dx = this.activeBoat.position.x - target.x;
    const dz = this.activeBoat.position.z - target.z;
    if (dx * dx + dz * dz > 24 * 24) return;
    this.raceCheckpoint++;
    if (this.raceCheckpoint >= RACE_TARGETS.length - 1) {
      this.raceActive = false;
      this.raceMessage = `BUOY RACE COMPLETE · ${this.raceElapsed.toFixed(1)}s · +$2,000`;
      this.raceMessageTimer = 5;
      this.statusMessage = this.raceMessage;
      this.statusTimer = 5;
      this.catchBanner = this.raceMessage;
      this.catchBannerTimer = 5;
      this.pendingCoastalReward = 2000;
      return;
    }
    this.raceMessage = `BUOY CHECKPOINT ${this.raceCheckpoint}/5 · ${this.raceElapsed.toFixed(1)}s`;
    this.raceMessageTimer = 1.7;
  }

  private pendingCoastalReward = 0;

  consumeReward(): number {
    const reward = this.pendingCoastalReward;
    this.pendingCoastalReward = 0;
    return reward;
  }

  private isAtBoatRamp(x: number, z: number, yaw: number, speed: number): boolean {
    if (Math.abs(speed) < 7) return false;
    const forwardX = -Math.sin(yaw);
    const forwardZ = -Math.cos(yaw);
    const ramps = [[-125, 1015], [0, 1155], [125, 1015]];
    for (const [rampX, rampZ] of ramps) {
      const dx = x - rampX;
      const dz = z - rampZ;
      if (dx * dx + dz * dz < 7.5 * 7.5 && Math.abs(forwardX) + Math.abs(forwardZ) > 0.5) return true;
    }
    return false;
  }
}
