import * as THREE from 'three';
import { Audio } from './Audio';
import {
  getMallRampSurface,
  MALL_ATRIUM_HALF_EXTENT,
  MALL_CENTER_X,
  MALL_CENTER_Z,
  MALL_FLOORS,
  MALL_FLOOR_HEIGHT,
  MALL_HALF_EXTENT,
  MALL_RAMP_END_X,
  MALL_RAMP_START_X,
} from './MallLayout';
import { Player } from './Player';
import { World } from './World';

type MallAction = 'elevator' | 'snack' | 'kicks' | 'outfit' | 'food' | 'popcorn';

export type MallInteractionPrompt = {
  key: 'E';
  action: string;
  name: string;
};

const FLOOR_NAMES = [
  'Supermarket & Lobby',
  'Sneaker & Shoe Vault',
  'Designer Fashion',
  'Food Court & Restaurants',
  'IMAX Movie Theater',
];

export class MallManager {
  private readonly world: World;
  private readonly audio: Audio;
  private readonly root = new THREE.Group();
  private readonly interiorProps = new THREE.Group();
  private readonly boxGeometry = new THREE.BoxGeometry(1, 1, 1);
  private readonly floorMaterial = new THREE.MeshLambertMaterial({ color: 0x3a414c });
  private readonly glassMaterial = new THREE.MeshStandardMaterial({
    color: 0x9de8f1,
    roughness: 0.22,
    metalness: 0.42,
    transparent: true,
    opacity: 0.24,
    depthWrite: false,
  });
  private readonly railMaterial = new THREE.MeshStandardMaterial({
    color: 0xb9f9ff,
    roughness: 0.16,
    metalness: 0.3,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
  });
  private readonly steelMaterial = new THREE.MeshLambertMaterial({ color: 0x93a4b8 });
  private readonly darkMaterial = new THREE.MeshLambertMaterial({ color: 0x192331 });
  private readonly warmLightMaterial = new THREE.MeshLambertMaterial({
    color: 0xffe6ad,
    emissive: 0xffbf6c,
    emissiveIntensity: 0.55,
  });
  private readonly pinkNeon = new THREE.MeshLambertMaterial({
    color: 0xff6ec8,
    emissive: 0xf12da5,
    emissiveIntensity: 1.2,
  });
  private readonly cyanNeon = new THREE.MeshLambertMaterial({
    color: 0x78fbf4,
    emissive: 0x25dce2,
    emissiveIntensity: 1.2,
  });
  private readonly escalatorMaterials = [
    new THREE.MeshLambertMaterial({ color: 0x586579 }),
    new THREE.MeshLambertMaterial({ color: 0x42d8dc, emissive: 0x12aeb8, emissiveIntensity: 0.72 }),
  ];
  private readonly displayMaterials = [
    new THREE.MeshLambertMaterial({ color: 0xe9a84a }),
    new THREE.MeshLambertMaterial({ color: 0x79c4e7 }),
    new THREE.MeshLambertMaterial({ color: 0xe56b83 }),
    new THREE.MeshLambertMaterial({ color: 0x8bc46a }),
  ];
  private readonly seatMaterial = new THREE.MeshLambertMaterial({
    color: 0x9c254b,
    emissive: 0x290510,
    emissiveIntensity: 0.18,
  });
  private readonly screenMaterial = new THREE.MeshBasicMaterial({ color: 0x15162f, toneMapped: false });
  private readonly screenArt: THREE.Mesh[] = [];
  private readonly screenArtMaterials: THREE.MeshLambertMaterial[] = [];
  private readonly elevatorPanelPosition = new THREE.Vector3(MALL_CENTER_X + 6.1, 0, MALL_CENTER_Z);
  private elevatorSelectorOpen = false;
  private bannerRemaining = 0;
  private banner = '';
  private animationTime = 0;
  private selectedFloor = 0;
  private interiorCullDistance = 85;

  constructor(world: World, audio: Audio) {
    this.world = world;
    this.audio = audio;
    this.buildArchitecture();
    const architectureChildCount = this.root.children.length;
    this.buildElevators();
    this.buildVerticalTravel();
    this.buildFloorOne();
    this.buildFloorTwo();
    this.buildFloorThree();
    this.buildFloorFour();
    this.buildFloorFive();
    for (const child of this.root.children.slice(architectureChildCount)) this.interiorProps.add(child);
    this.root.add(this.interiorProps);
    this.interiorProps.visible = false;
    this.world.scene.add(this.root);
  }

  get floorSelectorIsOpen(): boolean {
    return this.elevatorSelectorOpen;
  }

  get bannerVisible(): boolean {
    return this.bannerRemaining > 0;
  }

  get bannerText(): string {
    return this.banner;
  }

  get currentFloor(): number {
    return this.selectedFloor;
  }

  get currentFloorName(): string {
    return FLOOR_NAMES[this.selectedFloor] ?? FLOOR_NAMES[0];
  }

  isInsideMall(position: THREE.Vector3): boolean {
    return Math.abs(position.x - MALL_CENTER_X) < MALL_HALF_EXTENT
      && Math.abs(position.z - MALL_CENTER_Z) < MALL_HALF_EXTENT
      && position.y < MALL_FLOORS * MALL_FLOOR_HEIGHT;
  }

  getInteractionPrompt(position: THREE.Vector3, driving: boolean): MallInteractionPrompt | null {
    if (driving || this.elevatorSelectorOpen) return null;
    const floor = this.floorAtHeight(position.y);
    if (this.isNear(position, this.elevatorPanelPosition.x, this.elevatorPanelPosition.z, 2.3)
      && Math.abs(position.y - floor * MALL_FLOOR_HEIGHT) < 1.5) {
      return { key: 'E', action: 'USE ELEVATOR', name: 'FLOOR SELECTOR' };
    }

    const zone = this.getFloorZone(floor);
    if (!zone || Math.abs(position.y - floor * MALL_FLOOR_HEIGHT) > 1.4) return null;
    if (this.isNear(position, zone.x, zone.z, 2.4)) {
      return { key: 'E', action: zone.action, name: zone.name };
    }
    return null;
  }

  handleKey(code: string, player: Player, position: THREE.Vector3): boolean {
    if (this.elevatorSelectorOpen) {
      if (code === 'Escape') {
        this.elevatorSelectorOpen = false;
        return true;
      }
      const floorDigit = Number(code.replace('Digit', ''));
      if (Number.isInteger(floorDigit) && floorDigit >= 1 && floorDigit <= MALL_FLOORS) {
        this.selectFloor(floorDigit, player);
      }
      return true;
    }
    if (code !== 'KeyE' || player.isDriving) return false;

    const prompt = this.getInteractionPrompt(position, false);
    if (!prompt) return false;
    if (prompt.action === 'USE ELEVATOR') {
      this.elevatorSelectorOpen = true;
      return true;
    }

    const floor = this.floorAtHeight(position.y);
    const zone = this.getFloorZone(floor);
    if (!zone || !this.isNear(position, zone.x, zone.z, 2.4)) return false;
    this.performAction(zone.kind, player);
    return true;
  }

  selectFloor(floor: number, player: Player): void {
    if (!Number.isInteger(floor) || floor < 1 || floor > MALL_FLOORS) return;
    this.selectedFloor = floor - 1;
    const position = new THREE.Vector3(
      MALL_CENTER_X + 5.6,
      this.selectedFloor * MALL_FLOOR_HEIGHT,
      MALL_CENTER_Z,
    );
    player.setPosition(position);
    this.elevatorSelectorOpen = false;
    this.audio.playElevatorDing();
    this.showBanner(`FLOOR ${floor} · ${FLOOR_NAMES[this.selectedFloor].toUpperCase()}`);
  }

  closeFloorSelector(): void {
    this.elevatorSelectorOpen = false;
  }

  setInteriorCullDistance(distance: number): void {
    this.interiorCullDistance = Math.max(0, distance);
  }

  update(deltaTime: number, player: Player, playerPosition = player.position): void {
    const dt = Math.min(deltaTime, 0.05);
    this.bannerRemaining = Math.max(0, this.bannerRemaining - dt);
    const dx = playerPosition.x - MALL_CENTER_X;
    const dz = playerPosition.z - MALL_CENTER_Z;
    const entranceZ = MALL_CENTER_Z + MALL_HALF_EXTENT;
    const entranceDx = playerPosition.x - MALL_CENTER_X;
    const entranceDz = playerPosition.z - entranceZ;
    const insideMall = Math.abs(dx) <= MALL_HALF_EXTENT && Math.abs(dz) <= MALL_HALF_EXTENT;
    const nearMall = insideMall
      || entranceDx * entranceDx + entranceDz * entranceDz <= this.interiorCullDistance * this.interiorCullDistance;
    this.root.visible = insideMall || dx * dx + dz * dz <= 260 * 260;
    this.interiorProps.visible = nearMall;
    this.selectedFloor = this.floorAtHeight(playerPosition.y);
    if (!nearMall) return;
    this.animationTime += dt;
    if (!player.isDriving) this.updateEscalator(player, dt);

    const hue = 0.62 + Math.sin(this.animationTime * 1.1) * 0.12;
    for (let i = 0; i < this.screenArtMaterials.length; i++) {
      const material = this.screenArtMaterials[i];
      material.color.setHSL((hue + i * 0.24) % 1, 0.92, 0.54);
      material.emissive.setHSL((hue + i * 0.24) % 1, 1, 0.43);
      material.emissiveIntensity = 0.8 + Math.sin(this.animationTime * 2.3 + i) * 0.3;
    }
    for (const [index, art] of this.screenArt.entries()) {
      art.rotation.z = Math.sin(this.animationTime * 0.5 + index) * 0.16;
      art.rotation.y = Math.sin(this.animationTime * 0.4 + index) * 0.18;
    }
  }

  isInsideTheater(position: THREE.Vector3): boolean {
    return this.floorAtHeight(position.y) === MALL_FLOORS - 1
      && Math.abs(position.x - MALL_CENTER_X) < 5.2
      && Math.abs(position.z - (MALL_CENTER_Z - 8.5)) < 3.2;
  }

  private buildArchitecture(): void {
    const half = MALL_HALF_EXTENT;
    const height = MALL_FLOORS * MALL_FLOOR_HEIGHT + 0.8;
    const frontZ = MALL_CENTER_Z + half;
    const backZ = MALL_CENTER_Z - half;
    const glassHeight = height;
    this.addBox(MALL_CENTER_X, 0.04, MALL_CENTER_Z, half * 2, 0.12, half * 2, this.floorMaterial);

    for (let floor = 1; floor < MALL_FLOORS; floor++) this.addAtriumRingFloor(floor * MALL_FLOOR_HEIGHT);
    this.addAtriumRingFloor(MALL_FLOORS * MALL_FLOOR_HEIGHT);

    this.addBox(MALL_CENTER_X - half, glassHeight / 2, MALL_CENTER_Z, 0.3, glassHeight, half * 2, this.glassMaterial);
    this.addBox(MALL_CENTER_X + half, glassHeight / 2, MALL_CENTER_Z, 0.3, glassHeight, half * 2, this.glassMaterial);
    this.addBox(MALL_CENTER_X, glassHeight / 2, backZ, half * 2, glassHeight, 0.3, this.glassMaterial);

    const openingWidth = 6.8;
    const frontSegmentWidth = (half * 2 - openingWidth) / 2;
    const frontSegmentOffset = (openingWidth + frontSegmentWidth) / 2;
    for (const side of [-1, 1]) {
      this.addBox(
        MALL_CENTER_X + side * frontSegmentOffset,
        glassHeight / 2,
        frontZ,
        frontSegmentWidth,
        glassHeight,
        0.3,
        this.glassMaterial,
      );
    }

    this.world.addStaticCollider(MALL_CENTER_X - half, MALL_CENTER_Z, 0.24, half);
    this.world.addStaticCollider(MALL_CENTER_X + half, MALL_CENTER_Z, 0.24, half);
    this.world.addStaticCollider(MALL_CENTER_X, backZ, half, 0.24);
    for (const side of [-1, 1]) {
      this.world.addStaticCollider(
        MALL_CENTER_X + side * frontSegmentOffset,
        frontZ,
        frontSegmentWidth / 2,
        0.24,
      );
    }

    const mullionMaterial = new THREE.MeshLambertMaterial({ color: 0x8cc4d3 });
    for (let index = 0; index <= 6; index++) {
      const x = MALL_CENTER_X - half + (half * 2 / 6) * index;
      const z = MALL_CENTER_Z - half + (half * 2 / 6) * index;
      this.addBox(x, glassHeight / 2, frontZ - 0.18, 0.16, glassHeight, 0.18, mullionMaterial);
      this.addBox(x, glassHeight / 2, backZ + 0.18, 0.16, glassHeight, 0.18, mullionMaterial);
      this.addBox(MALL_CENTER_X - half + 0.18, glassHeight / 2, z, 0.18, glassHeight, 0.16, mullionMaterial);
      this.addBox(MALL_CENTER_X + half - 0.18, glassHeight / 2, z, 0.18, glassHeight, 0.16, mullionMaterial);
    }
    for (let floor = 0; floor <= MALL_FLOORS; floor++) {
      const y = floor * MALL_FLOOR_HEIGHT + 0.08;
      this.addBox(MALL_CENTER_X, y, frontZ - 0.12, half * 2, 0.2, 0.28, this.cyanNeon);
      this.addBox(MALL_CENTER_X, y, backZ + 0.12, half * 2, 0.2, 0.28, this.cyanNeon);
      this.addBox(MALL_CENTER_X - half + 0.12, y, MALL_CENTER_Z, 0.28, 0.2, half * 2, this.pinkNeon);
      this.addBox(MALL_CENTER_X + half - 0.12, y, MALL_CENTER_Z, 0.28, 0.2, half * 2, this.pinkNeon);
    }

    this.addMallSign();
    this.addOpenEntranceDoors(frontZ);
    this.addAtriumRailings();
    this.addFloorLighting();
    this.addPottedPlantsAndBenches();
    this.addRoofDetails();
  }

  private addRoofDetails(): void {
    const half = MALL_HALF_EXTENT;
    const roofY = MALL_FLOORS * MALL_FLOOR_HEIGHT + 0.8;
    const frontZ = MALL_CENTER_Z + half;
    const backZ = MALL_CENTER_Z - half;
    this.addBox(MALL_CENTER_X, roofY + 0.38, frontZ, half * 2, 0.76, 0.34, this.steelMaterial);
    this.addBox(MALL_CENTER_X, roofY + 0.38, backZ, half * 2, 0.76, 0.34, this.steelMaterial);
    this.addBox(MALL_CENTER_X - half, roofY + 0.38, MALL_CENTER_Z, 0.34, 0.76, half * 2, this.steelMaterial);
    this.addBox(MALL_CENTER_X + half, roofY + 0.38, MALL_CENTER_Z, 0.34, 0.76, half * 2, this.steelMaterial);
    this.addBox(MALL_CENTER_X, roofY + 1.1, MALL_CENTER_Z, 7.2, 1.5, 6.4, this.darkMaterial);
    this.addBox(MALL_CENTER_X, roofY + 1.88, MALL_CENTER_Z, 7.8, 0.14, 7, this.pinkNeon);

    const vents = new THREE.InstancedMesh(this.boxGeometry, this.steelMaterial, 6);
    const ventPositions = [
      [-7.2, -6.2], [-3.6, -6.2], [3.6, -6.2],
      [7.2, 6.2], [3.6, 6.2], [-3.6, 6.2],
    ];
    const dummy = new THREE.Object3D();
    for (let index = 0; index < ventPositions.length; index++) {
      const [offsetX, offsetZ] = ventPositions[index];
      dummy.position.set(MALL_CENTER_X + offsetX, roofY + 0.58, MALL_CENTER_Z + offsetZ);
      dummy.scale.set(2.2, 0.92, 1.6);
      dummy.updateMatrix();
      vents.setMatrixAt(index, dummy.matrix);
    }
    vents.instanceMatrix.needsUpdate = true;
    vents.castShadow = false;
    vents.receiveShadow = false;
    this.root.add(vents);
  }

  private addAtriumRingFloor(y: number): void {
    const outer = MALL_HALF_EXTENT - 0.3;
    const inner = MALL_ATRIUM_HALF_EXTENT;
    const strip = outer - inner;
    const middle = (outer + inner) / 2;
    const thickness = 0.2;
    this.addBox(MALL_CENTER_X, y - thickness / 2, MALL_CENTER_Z - middle, outer * 2, thickness, strip, this.floorMaterial);
    this.addBox(MALL_CENTER_X, y - thickness / 2, MALL_CENTER_Z + middle, outer * 2, thickness, strip, this.floorMaterial);
    this.addBox(MALL_CENTER_X - middle, y - thickness / 2, MALL_CENTER_Z, strip, thickness, inner * 2, this.floorMaterial);
    this.addBox(MALL_CENTER_X + middle, y - thickness / 2, MALL_CENTER_Z, strip, thickness, inner * 2, this.floorMaterial);
  }

  private addAtriumRailings(): void {
    const centerOffset = MALL_ATRIUM_HALF_EXTENT + 0.18;
    const length = MALL_ATRIUM_HALF_EXTENT * 2 + 0.2;
    for (let floor = 1; floor < MALL_FLOORS; floor++) {
      const y = floor * MALL_FLOOR_HEIGHT + 0.72;
      for (const side of [-1, 1]) {
        const x = MALL_CENTER_X + side * centerOffset;
        const z = MALL_CENTER_Z + side * centerOffset;
        this.addBox(x, y, MALL_CENTER_Z, 0.16, 1.2, length, this.railMaterial);
        this.addBox(MALL_CENTER_X, y, z, length, 1.2, 0.16, this.railMaterial);
        this.world.addStaticCollider(x, MALL_CENTER_Z, 0.16, length / 2);
        this.world.addStaticCollider(MALL_CENTER_X, z, length / 2, 0.16);
      }
    }
  }

  private addOpenEntranceDoors(frontZ: number): void {
    const doorGeometry = new THREE.BoxGeometry(0.13, 2.7, 1.05);
    for (const side of [-1, 1]) {
      const door = new THREE.Mesh(doorGeometry, this.glassMaterial);
      door.position.set(MALL_CENTER_X + side * 3.15, 1.38, frontZ - 0.4);
      door.rotation.y = side * Math.PI / 3;
      this.root.add(door);
    }
    for (const x of [MALL_CENTER_X - 3.48, MALL_CENTER_X + 3.48]) {
      this.addBox(x, 1.5, frontZ - 0.35, 0.12, 3.05, 0.14, this.warmLightMaterial);
    }
  }

  private addMallSign(): void {
    const canvas = document.createElement('canvas');
    canvas.width = 1200;
    canvas.height = 240;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Unable to create the Sunny Side Grand Mall sign.');
    context.fillStyle = 'rgba(17, 29, 43, 0.92)';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.shadowColor = '#5bf3ff';
    context.shadowBlur = 28;
    context.fillStyle = '#e9ffff';
    context.font = '900 86px Arial, sans-serif';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText('SUNNY SIDE GRAND MALL', canvas.width / 2, canvas.height / 2, 1140);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(17, 3.35),
      new THREE.MeshBasicMaterial({ map: texture, toneMapped: false }),
    );
    sign.position.set(MALL_CENTER_X, MALL_FLOORS * MALL_FLOOR_HEIGHT - 0.5, MALL_CENTER_Z + MALL_HALF_EXTENT + 0.17);
    this.root.add(sign);
  }

  private addFloorLighting(): void {
    for (let floor = 0; floor < MALL_FLOORS; floor++) {
      const height = floor * MALL_FLOOR_HEIGHT;
      this.addBox(MALL_CENTER_X, height + 3.88, MALL_CENTER_Z, 5.4, 0.1, 0.34, this.warmLightMaterial);
    }
  }

  private addPottedPlantsAndBenches(): void {
    const potMaterial = new THREE.MeshLambertMaterial({ color: 0x4b5560 });
    const leafMaterial = new THREE.MeshLambertMaterial({ color: 0x4f9d68 });
    const potGeometry = new THREE.CylinderGeometry(0.36, 0.29, 0.62, 9);
    const trunkGeometry = new THREE.CylinderGeometry(0.1, 0.14, 1.7, 7);
    const leafGeometry = new THREE.ConeGeometry(0.76, 1.0, 8);
    const benchMaterial = new THREE.MeshLambertMaterial({ color: 0x86664e });

    for (let floor = 0; floor < MALL_FLOORS; floor++) {
      const y = floor * MALL_FLOOR_HEIGHT;
      for (const side of [-1, 1]) {
        const x = MALL_CENTER_X + side * 9.0;
        const z = MALL_CENTER_Z + (floor % 2 === 0 ? -6.1 : 6.1);
        const pot = new THREE.Mesh(potGeometry, potMaterial);
        pot.position.set(x, y + 0.31, z);
        this.root.add(pot);
        const trunk = new THREE.Mesh(trunkGeometry, leafMaterial);
        trunk.position.set(x, y + 1.42, z);
        this.root.add(trunk);
        for (let leaf = 0; leaf < 3; leaf++) {
          const foliage = new THREE.Mesh(leafGeometry, leafMaterial);
          foliage.position.set(x + (leaf - 1) * 0.38, y + 2.1, z);
          foliage.rotation.z = (leaf - 1) * 0.24;
          foliage.scale.set(0.72, 0.7, 0.72);
          this.root.add(foliage);
        }

        const benchZ = MALL_CENTER_Z + (floor % 2 === 0 ? 6.1 : -6.1);
        this.addBox(x, y + 0.55, benchZ, 2.3, 0.18, 0.55, benchMaterial);
        this.addBox(x, y + 0.9, benchZ + 0.18, 2.3, 0.62, 0.15, benchMaterial);
      }
    }
  }

  private buildElevators(): void {
    const elevatorX = MALL_CENTER_X + 8.6;
    const elevatorZ = MALL_CENTER_Z;
    const shaftHeight = MALL_FLOORS * MALL_FLOOR_HEIGHT;
    const elevatorGlass = new THREE.MeshStandardMaterial({
      color: 0x73d9ef,
      roughness: 0.18,
      metalness: 0.36,
      transparent: true,
      opacity: 0.17,
      depthWrite: false,
    });
    this.addBox(elevatorX - 1.05, shaftHeight / 2, elevatorZ, 0.12, shaftHeight, 2.1, elevatorGlass);
    this.addBox(elevatorX + 1.05, shaftHeight / 2, elevatorZ, 0.12, shaftHeight, 2.1, elevatorGlass);
    this.addBox(elevatorX, shaftHeight / 2, elevatorZ - 1.05, 2.1, shaftHeight, 0.12, elevatorGlass);
    this.addBox(elevatorX, shaftHeight / 2, elevatorZ + 1.05, 2.1, shaftHeight, 0.12, elevatorGlass);
    for (const side of [-1, 1]) {
      this.addBox(elevatorX + side * 1.05, shaftHeight / 2, elevatorZ, 0.14, shaftHeight, 0.14, this.cyanNeon);
    }

    for (let floor = 0; floor < MALL_FLOORS; floor++) {
      const y = floor * MALL_FLOOR_HEIGHT;
      const panel = this.addBox(elevatorX - 1.6, y + 1.25, elevatorZ, 0.12, 1.0, 0.62, this.darkMaterial);
      panel.rotation.y = Math.PI / 2;
      this.addBox(elevatorX - 1.68, y + 1.25, elevatorZ, 0.08, 0.64, 0.22, floor % 2 === 0 ? this.pinkNeon : this.cyanNeon);
      for (let button = 0; button < MALL_FLOORS; button++) {
        const indicator = new THREE.Mesh(new THREE.SphereGeometry(0.07, 6, 5), button === floor ? this.warmLightMaterial : this.cyanNeon);
        indicator.position.set(elevatorX - 1.77, y + 1.5 - button * 0.13, elevatorZ);
        this.root.add(indicator);
      }
    }
    this.elevatorPanelPosition.set(elevatorX - 2.1, 0, elevatorZ);
  }

  private buildVerticalTravel(): void {
    const rampLength = MALL_RAMP_END_X - MALL_RAMP_START_X;
    const rampAngle = Math.atan2(MALL_FLOOR_HEIGHT, rampLength);
    const rampCenterX = (MALL_RAMP_START_X + MALL_RAMP_END_X) / 2;
    const rampRiseCenter = MALL_FLOOR_HEIGHT / 2;
    const laneZ = [MALL_CENTER_Z - 8.6, MALL_CENTER_Z - 9.8];
    for (let floor = 0; floor < MALL_FLOORS - 1; floor++) {
      const baseY = floor * MALL_FLOOR_HEIGHT;
      for (let directionIndex = 0; directionIndex < 2; directionIndex++) {
        const isDown = directionIndex === 1;
        const angle = rampAngle;
        const z = laneZ[directionIndex];
        const deck = this.addBox(
          rampCenterX,
          baseY + rampRiseCenter,
          z,
          rampLength + 0.6,
          0.22,
          1.08,
          this.escalatorMaterials[0],
        );
        deck.rotation.z = angle;
        for (const side of [-1, 1]) {
          const rail = this.addBox(
            rampCenterX,
            baseY + rampRiseCenter + 0.56,
            z + side * 0.58,
            rampLength + 0.45,
            0.1,
            0.12,
            this.escalatorMaterials[1],
          );
          rail.rotation.z = angle;
        }
        for (let step = 0; step < 12; step++) {
          const progress = (step + 0.5) / 12;
          const x = MALL_RAMP_START_X + progress * rampLength;
          const y = baseY + progress * MALL_FLOOR_HEIGHT;
          this.addBox(x, y + 0.12, z, 0.22, 0.08, 0.94, this.escalatorMaterials[1]);
        }
      }

      const stairZ = MALL_CENTER_Z - 5.5;
      for (let step = 0; step < 12; step++) {
        const progress = (step + 0.5) / 12;
        this.addBox(
          MALL_RAMP_START_X + progress * rampLength,
          baseY + progress * MALL_FLOOR_HEIGHT,
          stairZ,
          0.42,
          0.17,
          1.72,
          this.steelMaterial,
        );
      }
      for (const side of [-1, 1]) {
        const rail = this.addBox(
          rampCenterX,
          baseY + rampRiseCenter + 0.9,
          stairZ + side * 0.95,
          rampLength,
          0.1,
          0.12,
          this.warmLightMaterial,
        );
        rail.rotation.z = rampAngle;
      }
    }
  }

  private buildFloorOne(): void {
    const shelfMaterial = new THREE.MeshLambertMaterial({ color: 0x596573 });
    for (let aisle = 0; aisle < 3; aisle++) {
      const x = MALL_CENTER_X - 8.5 + aisle * 2.15;
      this.addBox(x, 1.0, MALL_CENTER_Z - 0.8, 0.62, 1.9, 6.2, shelfMaterial);
      this.addBox(x, 1.95, MALL_CENTER_Z - 0.8, 0.72, 0.12, 6.4, this.warmLightMaterial);
      for (let shelf = 0; shelf < 3; shelf++) {
        for (let product = 0; product < 5; product++) {
          const material = this.displayMaterials[(aisle + shelf + product) % this.displayMaterials.length];
          this.addBox(
            x,
            0.55 + shelf * 0.55,
            MALL_CENTER_Z - 3 + product * 1.05,
            0.34,
            0.36,
            0.42,
            material,
          );
        }
      }
    }
    const fridgeMaterial = new THREE.MeshLambertMaterial({
      color: 0x234454,
      emissive: 0x1686a1,
      emissiveIntensity: 0.75,
    });
    for (let fridge = 0; fridge < 4; fridge++) {
      this.addBox(MALL_CENTER_X - 9.7 + fridge * 0.76, 1.35, MALL_CENTER_Z + 6.8, 0.7, 2.7, 1.0, fridgeMaterial);
    }
    this.addBox(MALL_CENTER_X - 7.3, 0.62, MALL_CENTER_Z + 8.4, 4.8, 1.24, 1.15, this.darkMaterial);
    this.addBox(MALL_CENTER_X - 7.3, 1.27, MALL_CENTER_Z + 7.78, 4.8, 0.12, 1.35, this.cyanNeon);
    this.addStoreSign('HYPER MARKET', MALL_CENTER_X - 7.4, 2.8, MALL_CENTER_Z + 9.2, '#fff0b0');
    this.addShoppingCarts();
    this.addFloorMarker(this.floorMaterial, 0);
  }

  private addShoppingCarts(): void {
    const cartMaterial = new THREE.MeshLambertMaterial({ color: 0xc2d0d5 });
    for (let cart = 0; cart < 2; cart++) {
      const x = MALL_CENTER_X - 3.4 + cart * 1.1;
      const z = MALL_CENTER_Z + 8.9;
      this.addBox(x, 0.9, z, 0.76, 0.58, 0.9, cartMaterial);
      this.addBox(x, 1.25, z + 0.5, 0.06, 0.06, 0.9, cartMaterial);
      for (const side of [-1, 1]) {
        const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.08, 7), this.darkMaterial);
        wheel.position.set(x + side * 0.3, 0.42, z + 0.25);
        wheel.rotation.z = Math.PI / 2;
        this.root.add(wheel);
      }
    }
  }

  private buildFloorTwo(): void {
    const shelf = new THREE.MeshLambertMaterial({ color: 0x314454 });
    const shoeColors = [0xff4b78, 0x4bc9ff, 0xf2d35d, 0xa579ff, 0x72e0a2, 0xf4f5f7];
    for (let row = 0; row < 2; row++) {
      const z = MALL_CENTER_Z - 1.8 + row * 4.2;
      this.addBox(MALL_CENTER_X - 8.7, 4.2 + 1.75, z, 0.5, 3.5, 6.2, shelf);
      for (let shoe = 0; shoe < 5; shoe++) {
        const y = 4.2 + 0.55 + (shoe % 3) * 0.92;
        const shoeX = MALL_CENTER_X - 8.3;
        const shoeZ = z - 2.2 + shoe * 0.92;
        const color = shoeColors[(shoe + row * 2) % shoeColors.length];
        const material = new THREE.MeshLambertMaterial({ color });
        this.addBox(shoeX, y, shoeZ, 0.82, 0.35, 0.4, material);
        this.addBox(shoeX + 0.05, y - 0.16, shoeZ, 0.94, 0.1, 0.43, this.warmLightMaterial);
        this.addBox(shoeX, y + 0.12, shoeZ - 0.12, 0.3, 0.15, 0.18, material);
      }
    }
    this.addStoreSign('SNEAKER VAULT', MALL_CENTER_X - 7.8, 6.6, MALL_CENTER_Z + 9.1, '#82f7ff');
    this.addBox(MALL_CENTER_X - 7.6, 4.2 + 0.65, MALL_CENTER_Z + 7.4, 4.4, 1.3, 0.8, shelf);
    this.addFloorMarker(this.cyanNeon, 1);
  }

  private buildFloorThree(): void {
    const rackMaterial = new THREE.MeshLambertMaterial({ color: 0xa4aebb });
    this.addStoreSign('NEON LUXE', MALL_CENTER_X - 7.6, 10.8, MALL_CENTER_Z + 9.1, '#ffe4ad');
    this.addStoreSign('URBAN DRIP', MALL_CENTER_X + 7.2, 10.8, MALL_CENTER_Z + 9.1, '#91f8ff');
    for (const x of [MALL_CENTER_X - 8.8, MALL_CENTER_X - 6.2, MALL_CENTER_X + 6.2, MALL_CENTER_X + 8.8]) {
      this.addBox(x, 8.4 + 1.55, MALL_CENTER_Z - 0.4, 0.09, 3.1, 5.6, rackMaterial);
      this.addBox(x, 8.4 + 2.9, MALL_CENTER_Z - 0.4, 1.35, 0.08, 5.6, rackMaterial);
      for (let hanger = 0; hanger < 5; hanger++) {
        const fabric = this.displayMaterials[hanger % this.displayMaterials.length];
        this.addBox(x, 8.4 + 1.75, MALL_CENTER_Z - 2.5 + hanger * 1.0, 0.78, 1.1, 0.12, fabric);
      }
    }
    this.addMannequin(MALL_CENTER_X - 6.6, 8.4, MALL_CENTER_Z + 5.2, this.pinkNeon);
    this.addMannequin(MALL_CENTER_X + 6.6, 8.4, MALL_CENTER_Z + 5.2, this.cyanNeon);
    this.addFloorMarker(this.pinkNeon, 2);
  }

  private addMannequin(x: number, floorY: number, z: number, material: THREE.Material): void {
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.25, 8, 7), this.warmLightMaterial);
    head.position.set(x, floorY + 1.76, z);
    this.root.add(head);
    this.addBox(x, floorY + 1.15, z, 0.75, 0.88, 0.38, material);
    for (const side of [-1, 1]) {
      this.addBox(x + side * 0.25, floorY + 0.49, z, 0.2, 0.9, 0.22, this.darkMaterial);
      this.addBox(x + side * 0.52, floorY + 1.2, z, 0.2, 0.76, 0.2, this.steelMaterial);
    }
  }

  private buildFloorFour(): void {
    const tableMaterial = new THREE.MeshLambertMaterial({ color: 0x674a43 });
    const counterMaterial = new THREE.MeshLambertMaterial({
      color: 0x253442,
      emissive: 0x1b2b4a,
      emissiveIntensity: 0.32,
    });
    for (let table = 0; table < 5; table++) {
      const x = MALL_CENTER_X - 8.3 + (table % 3) * 4.0;
      const z = MALL_CENTER_Z - 1.5 + Math.floor(table / 3) * 4.2;
      this.addBox(x, 12.6 + 0.82, z, 1.8, 0.12, 1.45, tableMaterial);
      for (const side of [-1, 1]) {
        this.addBox(x + side * 1.22, 12.6 + 0.48, z, 0.72, 0.14, 0.72, this.steelMaterial);
        this.addBox(x + side * 1.22, 12.6 + 0.23, z, 0.12, 0.5, 0.12, this.steelMaterial);
      }
    }
    for (let counter = 0; counter < 3; counter++) {
      const x = MALL_CENTER_X - 8.0 + counter * 7.5;
      this.addBox(x, 12.6 + 0.7, MALL_CENTER_Z + 8.0, 5.6, 1.4, 1.1, counterMaterial);
      this.addBox(x, 12.6 + 1.45, MALL_CENTER_Z + 7.42, 5.4, 0.08, 0.08, this.pinkNeon);
      this.addStoreSign(['NOODLE HOUSE', 'SUNSET GRILL', 'JUICE BAR'][counter], x, 15.1, MALL_CENTER_Z + 8.8, '#ffe4ad');
    }
    this.addFloorMarker(this.warmLightMaterial, 3);
  }

  private buildFloorFive(): void {
    const floorY = (MALL_FLOORS - 1) * MALL_FLOOR_HEIGHT;
    this.addStoreSign('IMAX · NOW SHOWING', MALL_CENTER_X, floorY + 3.0, MALL_CENTER_Z + 9.2, '#ffb2ed');
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(9.4, 4.7), this.screenMaterial);
    screen.position.set(MALL_CENTER_X, floorY + 3.0, MALL_CENTER_Z - 11.15);
    this.root.add(screen);
    const artColors = [0xf044c9, 0x38d9f3, 0xffcf5a];
    for (let i = 0; i < 3; i++) {
      const material = new THREE.MeshLambertMaterial({
        color: artColors[i],
        emissive: artColors[i],
        emissiveIntensity: 1,
      });
      this.screenArtMaterials.push(material);
      const art = new THREE.Mesh(
        i === 1 ? new THREE.TorusGeometry(0.82, 0.12, 6, 18) : new THREE.IcosahedronGeometry(0.75, 0),
        material,
      );
      art.position.set(MALL_CENTER_X + (i - 1) * 1.8, floorY + 3.1, MALL_CENTER_Z - 11.0);
      this.root.add(art);
      this.screenArt.push(art);
    }
    for (let row = 0; row < 4; row++) {
      const z = MALL_CENTER_Z - 9.6 + row * 1.15;
      for (let column = 0; column < 7; column++) {
        const x = MALL_CENTER_X - 4.8 + column * 1.6;
        this.addBox(x, floorY + 0.55, z, 0.95, 0.72, 0.72, this.seatMaterial);
        this.addBox(x, floorY + 1.08, z + 0.28, 0.95, 0.7, 0.18, this.seatMaterial);
      }
    }
    this.addStoreSign('POPCORN & TREATS', MALL_CENTER_X - 8.0, floorY + 2.8, MALL_CENTER_Z + 8.8, '#ffe4ad');
    this.addBox(MALL_CENTER_X - 8, floorY + 0.65, MALL_CENTER_Z + 7.2, 4.8, 1.3, 1.2, this.darkMaterial);
    this.addBox(MALL_CENTER_X - 8, floorY + 1.34, MALL_CENTER_Z + 6.58, 4.8, 0.12, 1.35, this.warmLightMaterial);
    this.addFloorMarker(this.pinkNeon, 4);
  }

  private addFloorMarker(material: THREE.Material, floor: number): void {
    const y = floor * MALL_FLOOR_HEIGHT + 0.16;
    const marker = new THREE.Mesh(new THREE.TorusGeometry(0.72, 0.045, 5, 20), material);
    marker.rotation.x = Math.PI / 2;
    marker.position.set(MALL_CENTER_X - 8.0, y, MALL_CENTER_Z - 2.0);
    this.root.add(marker);
  }

  private addStoreSign(text: string, x: number, y: number, z: number, color: string): void {
    const canvas = document.createElement('canvas');
    canvas.width = 640;
    canvas.height = 160;
    const context = canvas.getContext('2d');
    if (!context) throw new Error(`Unable to create the ${text} mall sign.`);
    context.fillStyle = 'rgba(20, 29, 42, 0.92)';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.shadowColor = color;
    context.shadowBlur = 20;
    context.fillStyle = color;
    context.font = '800 56px Arial, sans-serif';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(text, canvas.width / 2, canvas.height / 2, 610);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(4.5, 1.12),
      new THREE.MeshBasicMaterial({ map: texture, toneMapped: false }),
    );
    sign.position.set(x, y, z);
    this.root.add(sign);
  }

  private getFloorZone(floor: number): { kind: MallAction; action: string; name: string; x: number; z: number } | null {
    switch (floor) {
      case 0: return {
        kind: 'snack', action: 'GRAB A SNACK', name: 'SUPERMARKET CHECKOUT',
        x: MALL_CENTER_X - 7.3, z: MALL_CENTER_Z + 8.4,
      };
      case 1: return {
        kind: 'kicks', action: 'EQUIP TURBO KICKS', name: 'SNEAKER VAULT',
        x: MALL_CENTER_X - 8.0, z: MALL_CENTER_Z,
      };
      case 2: return {
        kind: 'outfit', action: 'CHANGE OUTFIT', name: 'DESIGNER BOUTIQUE',
        x: MALL_CENTER_X - 8.0, z: MALL_CENTER_Z,
      };
      case 3: return {
        kind: 'food', action: 'ORDER FOOD', name: 'FOOD COURT',
        x: MALL_CENTER_X - 8.0, z: MALL_CENTER_Z + 8.0,
      };
      case 4: return {
        kind: 'popcorn', action: 'GET POPCORN', name: 'CINEMA CONCESSION',
        x: MALL_CENTER_X - 8.0, z: MALL_CENTER_Z + 7.2,
      };
      default: return null;
    }
  }

  private performAction(kind: MallAction, player: Player): void {
    switch (kind) {
      case 'snack':
        player.stamina = 100;
        this.showBanner('ENERGY SNACK · SPRINT ENERGY REFILLED');
        break;
      case 'kicks':
        player.grantTurboKicks(90);
        this.showBanner('TURBO KICKS EQUIPPED · JUMP & SPRINT BOOST');
        break;
      case 'outfit': {
        const style = player.cycleOutfit();
        this.showBanner(`LOOK UPDATED · DESIGNER STYLE ${style + 1}`);
        break;
      }
      case 'food':
        this.showBanner('FOOD ORDERED · ENJOY THE VIEW');
        break;
      case 'popcorn':
        this.showBanner('POPCORN READY · ENJOY THE SHOW');
        break;
      case 'elevator':
        return;
    }
    this.audio.playMallChime();
  }

  private updateEscalator(player: Player, deltaTime: number): void {
    if (player.isDriving) return;
    const surface = getMallRampSurface(player.position.x, player.position.z, player.position.y);
    if (!surface || surface.lane === 'stairs' || Math.abs(player.position.y - surface.height) > 0.55) return;
    const nextX = THREE.MathUtils.clamp(
      player.position.x + surface.direction * 1.65 * deltaTime,
      MALL_RAMP_START_X,
      MALL_RAMP_END_X,
    );
    const nextSurface = getMallRampSurface(nextX, surface.z, player.position.y);
    if (!nextSurface || nextSurface.lane !== surface.lane || nextSurface.floor !== surface.floor) return;
    player.setPosition(new THREE.Vector3(nextX, nextSurface.height, player.position.z));
  }

  private floorAtHeight(y: number): number {
    return THREE.MathUtils.clamp(Math.round(y / MALL_FLOOR_HEIGHT), 0, MALL_FLOORS - 1);
  }

  private isNear(position: THREE.Vector3, x: number, z: number, range: number): boolean {
    const dx = position.x - x;
    const dz = position.z - z;
    return dx * dx + dz * dz <= range * range;
  }

  private showBanner(message: string): void {
    this.banner = message;
    this.bannerRemaining = 3.2;
  }

  private addBox(
    x: number,
    y: number,
    z: number,
    width: number,
    height: number,
    depth: number,
    material: THREE.Material,
  ): THREE.Mesh {
    const mesh = new THREE.Mesh(this.boxGeometry, material);
    mesh.position.set(x, y, z);
    mesh.scale.set(width, height, depth);
    mesh.receiveShadow = false;
    this.root.add(mesh);
    return mesh;
  }
}
