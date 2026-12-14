import * as THREE from 'three';
import { applyRivalPalette } from './TwinCity';

export const SUNNY_SIDE_LANDMARK_PLOTS = [
  { id: 'customs', x: 620, z: -140 },
  { id: 'shops', x: 700, z: -20 },
  { id: 'fuel', x: 780, z: -140 },
  { id: 'metro', x: 780, z: 60 },
  { id: 'construction', x: 700, z: -300 },
  { id: 'food-plaza', x: 620, z: 100 },
  { id: 'court', x: 740, z: 220 },
  { id: 'zen-plaza', x: 780, z: 340 },
] as const;

export type SunnySideInteraction = {
  kind: 'cafe' | 'mart' | 'atm';
  name: string;
  action: string;
};

export type SunnySideAction = {
  kind: 'purchase' | 'cash' | 'health' | 'pump';
  message: string;
  cost?: number;
  healthRestore?: number;
  cashReward?: number;
  rewardLabel?: string;
};

export type SunnySideRayHit = {
  distance: number;
  point: THREE.Vector3;
  kind: 'atm' | 'pump';
  pumpIndex?: number;
};

type BoxTransform = {
  x: number;
  y: number;
  z: number;
  width: number;
  height: number;
  depth: number;
};

type VehiclePartTransform = BoxTransform & {
  color: number;
  rotationZ?: number;
};

type CashBill = {
  mesh: THREE.Mesh;
  velocity: THREE.Vector3;
};

type FuelPump = {
  root: THREE.Group;
  exploded: boolean;
  effect: THREE.Group;
  effectMaterial: THREE.MeshBasicMaterial;
  effectAge: number;
};

type AlleyPickup = {
  kind: 'cash' | 'health';
  x: number;
  z: number;
  amount: number;
  cooldown: number;
};

type InstanceTransform = {
  x: number;
  y: number;
  z: number;
  scaleX?: number;
  scaleY?: number;
  scaleZ?: number;
  rotationY?: number;
};

type StaticCollider = (x: number, z: number, halfX: number, halfZ: number) => void;

const BOX = new THREE.BoxGeometry(1, 1, 1);
const GRASS = new THREE.MeshStandardMaterial({ color: 0x54835b, roughness: 0.92 });
const STONE = new THREE.MeshStandardMaterial({ color: 0x747b7b, roughness: 0.86 });
const WOOD = new THREE.MeshStandardMaterial({ color: 0x9a7046, roughness: 0.8 });
const METAL = new THREE.MeshStandardMaterial({ color: 0x647783, roughness: 0.54, metalness: 0.5 });
const FENCE = new THREE.MeshStandardMaterial({ color: 0x536d78, roughness: 0.68, metalness: 0.35 });
const RED = new THREE.MeshStandardMaterial({ color: 0xf05e57, emissive: 0x7d1815, emissiveIntensity: 0.35 });
const ORANGE = new THREE.MeshStandardMaterial({ color: 0xe7a74f, roughness: 0.74 });
const ROAD_WHITE = new THREE.MeshBasicMaterial({ color: 0xf0f0e5, toneMapped: false });
const CASH_PICKUP = new THREE.MeshStandardMaterial({
  color: 0x73f0a2,
  emissive: 0x16783c,
  emissiveIntensity: 0.7,
  roughness: 0.48,
});
const HEALTH_PICKUP = new THREE.MeshStandardMaterial({
  color: 0xf5f2e9,
  emissive: 0x6b203b,
  emissiveIntensity: 0.5,
  roughness: 0.48,
});
const HEALTH_CROSS = new THREE.MeshBasicMaterial({ color: 0xff4c78, toneMapped: false });
const CYAN = new THREE.MeshStandardMaterial({
  color: 0x62f5f0,
  emissive: 0x12cfd0,
  emissiveIntensity: 1.4,
  roughness: 0.38,
  metalness: 0.2,
});
const MAGENTA = new THREE.MeshStandardMaterial({
  color: 0xff70d1,
  emissive: 0xd91c9f,
  emissiveIntensity: 1.25,
  roughness: 0.42,
  metalness: 0.12,
});
const DARK = new THREE.MeshStandardMaterial({ color: 0x172b38, roughness: 0.72, metalness: 0.18 });
const GLASS = new THREE.MeshStandardMaterial({
  color: 0x8be4e9,
  roughness: 0.2,
  metalness: 0.15,
  transparent: true,
  opacity: 0.34,
  depthWrite: false,
});
const WHITE = new THREE.MeshStandardMaterial({ color: 0xe7e8df, roughness: 0.7 });
const GOLD = new THREE.MeshStandardMaterial({ color: 0xf2bd55, emissive: 0x604014, emissiveIntensity: 0.3 });
const PUMP_RED = new THREE.MeshStandardMaterial({
  color: 0xff6859,
  emissive: 0xc9221b,
  emissiveIntensity: 0.55,
});
const GREEN = new THREE.MeshBasicMaterial({ color: 0x65ef9c, toneMapped: false });
const DISPLAY_WHEEL = new THREE.CylinderGeometry(0.38, 0.38, 0.18, 8);
const CAR_WHEEL = new THREE.CylinderGeometry(0.32, 0.32, 0.16, 8);
const INSTANCED_TREE_TRUNK = new THREE.CylinderGeometry(0.2, 0.3, 2.4, 6);
const INSTANCED_TREE_CROWN = new THREE.ConeGeometry(1.25, 2.5, 7);
const ATM_REWARD = 50;

function createSignMaterial(text: string, accent: string): THREE.MeshBasicMaterial {
  const canvas = document.createElement('canvas');
  canvas.width = 768;
  canvas.height = 192;
  const context = canvas.getContext('2d');
  if (!context) throw new Error(`Unable to create the ${text} sign.`);
  context.fillStyle = '#091923';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.strokeStyle = accent;
  context.lineWidth = 9;
  context.strokeRect(5, 5, canvas.width - 10, canvas.height - 10);
  context.shadowColor = accent;
  context.shadowBlur = 22;
  context.fillStyle = '#f5ffff';
  context.font = '900 70px Arial, sans-serif';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText(text, canvas.width / 2, canvas.height / 2);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshBasicMaterial({ map: texture, toneMapped: false, side: THREE.DoubleSide });
}

function createBox(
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

export class SunnySideLandmarks {
  private readonly root = new THREE.Group();
  private readonly boxes = new Map<THREE.Material, BoxTransform[]>();
  private readonly colliders: StaticCollider;
  private readonly offsetX: number;
  private readonly hitTargets: THREE.Mesh[] = [];
  private readonly raycaster = new THREE.Raycaster();
  private readonly atmPosition = new THREE.Vector3(708.9, 0, -11.8);
  private readonly shopInteractions: Array<{
    x: number;
    z: number;
    kind: 'cafe' | 'mart';
    name: string;
    cost: number;
  }> = [
    { x: 695.6, z: -8.5, kind: 'cafe', name: 'NEON RAMEN BAR', cost: 18 },
    { x: 704.4, z: -8.5, kind: 'mart', name: '24/7 NEON MART', cost: 12 },
  ];
  private readonly displayPlatforms: THREE.Group[] = [];
  private readonly pumps: FuelPump[] = [];
  private readonly cashBills: CashBill[] = [];
  private readonly treePositions: Array<{ x: number; z: number }> = [];
  private readonly alleyPickups: AlleyPickup[] = [
    { kind: 'cash', x: 702, z: -292, amount: 35, cooldown: 0 },
    { kind: 'health', x: 699, z: -308, amount: 20, cooldown: 0 },
    { kind: 'cash', x: 612, z: 108, amount: 50, cooldown: 0 },
    { kind: 'health', x: 745, z: 224, amount: 25, cooldown: 0 },
    { kind: 'cash', x: 786, z: 340, amount: 35, cooldown: 0 },
  ];
  private readonly pickupMeshes = new Map<'cash' | 'health', THREE.InstancedMesh>();
  private readonly pickupCrosses: THREE.InstancedMesh[] = [];
  private readonly pickupDummy = new THREE.Object3D();
  private atmRestockTimer = 0;
  private animationTime = 0;

  constructor(
    scene: THREE.Scene,
    addCollider: StaticCollider,
    offsetX = 0,
    rivalPalette = false,
  ) {
    this.offsetX = offsetX;
    this.colliders = offsetX === 0
      ? addCollider
      : (x, z, halfX, halfZ) => addCollider(x + offsetX, z, halfX, halfZ);
    this.root.position.x = offsetX;
    this.root.name = rivalPalette
      ? 'rival-city-commercial-landmarks'
      : 'sunny-side-commercial-landmarks';
    this.root.visible = false;
    this.buildShowroom();
    this.buildShops();
    this.buildGasStation();
    this.buildConstructionYard();
    this.buildFoodTruckPlaza();
    this.buildSkateCourt();
    this.buildZenPlaza();
    this.buildStreetProps();
    this.buildParkedVehicles();
    this.flushBoxes();
    this.buildTreeInstances();
    this.buildPickupInstances();
    if (rivalPalette) applyRivalPalette(this.root);
    scene.add(this.root);
  }

  getRampLaunch(position: THREE.Vector3, forward: THREE.Vector3): boolean {
    if (!this.root.visible) return false;
    const localX = position.x - this.offsetX;
    const ramps = [
      { x: 708.3, z: -299, halfX: 1.8, halfZ: 1.8, forwardX: 1, forwardZ: 0 },
      { x: 705, z: -309.2, halfX: 1.8, halfZ: 1.4, forwardX: 0, forwardZ: -1 },
    ];
    return ramps.some((ramp) => {
      const dx = localX - ramp.x;
      const dz = position.z - ramp.z;
      return Math.abs(dx) <= ramp.halfX
        && Math.abs(dz) <= ramp.halfZ
        && forward.x * ramp.forwardX + forward.z * ramp.forwardZ >= 0.55;
    });
  }

  collectNearbyPickup(position: THREE.Vector3, health: number): SunnySideAction | null {
    const localX = position.x - this.offsetX;
    for (const pickup of this.alleyPickups) {
      if (pickup.cooldown > 0) continue;
      const dx = localX - pickup.x;
      const dz = position.z - pickup.z;
      if (dx * dx + dz * dz > 2.1 * 2.1) continue;
      if (pickup.kind === 'health' && health >= 100) continue;
      pickup.cooldown = 32;
      return pickup.kind === 'cash'
        ? {
          kind: 'cash',
          message: `ALLEY CASH PICKUP · +$${pickup.amount}`,
          cashReward: pickup.amount,
          rewardLabel: 'ALLEY CASH PICKUP',
        }
        : {
          kind: 'health',
          message: 'FIRST AID PICKUP',
          healthRestore: pickup.amount,
        };
    }
    return null;
  }

  getInteractionPrompt(position: THREE.Vector3, driving: boolean): SunnySideInteraction | null {
    if (driving) return null;
    const localX = position.x - this.offsetX;
    let closest: SunnySideInteraction | null = null;
    let closestDistanceSq = 3.8 * 3.8;
    for (const shop of this.shopInteractions) {
      const dx = localX - shop.x;
      const dz = position.z - shop.z;
      const distanceSq = dx * dx + dz * dz;
      if (distanceSq < closestDistanceSq) {
        closestDistanceSq = distanceSq;
        closest = {
          kind: shop.kind,
          name: shop.name,
          action: `BUY SNACK · $${shop.cost}`,
        };
      }
    }

    const atmDx = localX - this.atmPosition.x;
    const atmDz = position.z - this.atmPosition.z;
    const atmDistanceSq = atmDx * atmDx + atmDz * atmDz;
    if (atmDistanceSq < closestDistanceSq) {
      closest = {
        kind: 'atm',
        name: 'OUTSIDE ATM',
        action: this.atmRestockTimer > 0 ? 'ATM RESTOCKING' : `COLLECT $${ATM_REWARD}`,
      };
    }
    return closest;
  }

  useInteraction(position: THREE.Vector3, driving = false): SunnySideAction | null {
    const interaction = this.getInteractionPrompt(position, driving);
    if (!interaction) return null;
    if (interaction.kind === 'atm') return this.dispenseAtm();
    const shop = this.shopInteractions.find((candidate) => candidate.kind === interaction.kind);
    if (!shop) return null;
    return {
      kind: 'purchase',
      message: `${shop.name} · HEALTH RESTORED`,
      cost: shop.cost,
      healthRestore: 35,
    };
  }

  getRayHit(origin: THREE.Vector3, direction: THREE.Vector3, maxDistance = 90): SunnySideRayHit | null {
    if (!this.root.visible) return null;
    this.raycaster.set(origin, direction);
    this.raycaster.far = maxDistance;
    const activeTargets = this.hitTargets.filter((target) => {
      if (!target.visible || target.parent?.visible === false) return false;
      const data = target.userData as { landmark?: 'atm' | 'pump'; pumpIndex?: number };
      return data.landmark !== 'pump' || !this.pumps[data.pumpIndex ?? -1]?.exploded;
    });
    const hit = this.raycaster.intersectObjects(activeTargets, false)[0];
    if (!hit) return null;
    const data = hit.object.userData as { landmark?: 'atm' | 'pump'; pumpIndex?: number };
    if (!data.landmark) return null;
    return {
      distance: hit.distance,
      point: hit.point,
      kind: data.landmark,
      pumpIndex: data.pumpIndex,
    };
  }

  hitTarget(hit: SunnySideRayHit): SunnySideAction | null {
    if (hit.kind === 'atm') return this.dispenseAtm();
    const pumpIndex = hit.pumpIndex;
    const pump = pumpIndex === undefined ? undefined : this.pumps[pumpIndex];
    if (!pump || pump.exploded) return null;
    this.explodePump(pump);
    return { kind: 'pump', message: 'FUEL PUMP EXPLODED' };
  }

  punchAt(position: THREE.Vector3, yaw: number): SunnySideAction | null {
    const localX = position.x - this.offsetX;
    const dx = this.atmPosition.x - localX;
    const dz = this.atmPosition.z - position.z;
    if (dx * dx + dz * dz > 2.8 * 2.8) return null;
    const facingX = -Math.sin(yaw);
    const facingZ = -Math.cos(yaw);
    if (dx * facingX + dz * facingZ < 0.1) return null;
    return this.dispenseAtm();
  }

  update(deltaTime: number, playerPosition?: THREE.Vector3): void {
    const dt = Math.min(deltaTime, 0.05);
    this.animationTime += dt;
    this.atmRestockTimer = Math.max(0, this.atmRestockTimer - dt);
    if (playerPosition) {
      const localX = playerPosition.x - this.offsetX;
      const dx = Math.max(600 - localX, 0, localX - 800);
      const dz = Math.max(-160 - playerPosition.z, 0, playerPosition.z - 80);
      this.root.visible = dx * dx + dz * dz <= 160 * 160;
    }
    this.updatePickupInstances(dt);
    if (this.root.visible) {
      for (let index = 0; index < this.displayPlatforms.length; index++) {
        this.displayPlatforms[index].rotation.y = this.animationTime * (index % 2 === 0 ? 0.25 : -0.2);
      }
    }
    for (const pump of this.pumps) {
      if (pump.effectAge <= 0) continue;
      pump.effectAge = Math.max(0, pump.effectAge - dt);
      const progress = 1 - pump.effectAge / 0.8;
      pump.effect.scale.setScalar(0.45 + progress * 2.5);
      pump.effectMaterial.opacity = Math.max(0, 0.8 * (1 - progress));
      pump.effect.visible = pump.effectAge > 0;
    }
    for (const bill of this.cashBills) {
      if (!bill.mesh.visible) continue;
      bill.mesh.position.addScaledVector(bill.velocity, dt);
      bill.velocity.y -= 2.8 * dt;
      bill.mesh.rotation.y += dt * 2.5;
      bill.mesh.rotation.z += dt * 1.6;
      const remaining = bill.mesh.userData.life as number;
      const life = Math.max(0, remaining - dt);
      bill.mesh.userData.life = life;
      bill.mesh.visible = life > 0;
    }
  }

  private buildConstructionYard(): void {
    const { x, z } = SUNNY_SIDE_LANDMARK_PLOTS[4];
    this.addBox(x, 0.08, z, 17.5, 0.16, 17.5, GRASS);
    this.addBox(x, 0.16, z - 7.5, 17, 0.12, 1.2, STONE);

    for (const [containerX, containerZ, width, depth, material] of [
      [693, -296, 5.5, 3.2, METAL],
      [693, -305.5, 5.2, 2.8, ORANGE],
    ] as const) {
      this.addBox(containerX, 1.35, containerZ, width, 2.7, depth, material);
      this.addBox(containerX, 2.78, containerZ, width, 0.16, depth, FENCE);
      for (let rib = -2; rib <= 2; rib++) {
        this.addBox(containerX + rib * 0.88, 1.35, containerZ + depth / 2 + 0.04, 0.08, 2.35, 0.08, FENCE);
      }
      this.colliders(containerX, containerZ, width / 2, depth / 2);
    }

    const scaffoldX = 698;
    const scaffoldZ = -304;
    for (const offsetX of [-2.4, 2.4]) {
      for (const offsetZ of [-2.4, 2.4]) {
        this.addBox(scaffoldX + offsetX, 2.2, scaffoldZ + offsetZ, 0.2, 4.4, 0.2, METAL);
        this.colliders(scaffoldX + offsetX, scaffoldZ + offsetZ, 0.18, 0.18);
      }
      for (const levelY of [1.5, 3.1, 4.25]) {
        this.addBox(scaffoldX, levelY, scaffoldZ + offsetX, 5, 0.14, 0.14, METAL);
        this.addBox(scaffoldX + offsetX, levelY, scaffoldZ, 0.14, 0.14, 5, METAL);
      }
    }
    this.addBox(scaffoldX, 3.25, scaffoldZ, 4.8, 0.18, 4.8, WOOD);
    this.addBox(scaffoldX, 4.45, scaffoldZ, 3.4, 0.2, 3.8, WOOD);

    const firstRamp = createBox(this.root, WOOD, 705, 0.85, -299, 6.2, 0.5, 3.1);
    firstRamp.rotation.z = 0.28;
    firstRamp.name = 'stunt-ramp-east';
    const secondRamp = createBox(this.root, METAL, 705, 0.85, -305, 3.1, 0.5, 6.2);
    secondRamp.rotation.x = 0.28;
    secondRamp.name = 'stunt-ramp-south';
    this.addTextSign('STUNT YARD', x, 5.2, z + 8.45, 6.4, 1.1, '#ffc15c');
  }

  private buildFoodTruckPlaza(): void {
    const { x, z } = SUNNY_SIDE_LANDMARK_PLOTS[5];
    this.addBox(x, 0.08, z, 17.5, 0.16, 17.5, STONE);
    const truckMaterials = [
      new THREE.MeshStandardMaterial({ color: 0x28aeb3, roughness: 0.55, metalness: 0.12 }),
      new THREE.MeshStandardMaterial({ color: 0xe35b83, roughness: 0.55, metalness: 0.12 }),
      new THREE.MeshStandardMaterial({ color: 0xe5a34b, roughness: 0.55, metalness: 0.12 }),
    ];
    const truckXs = [614, 620, 626];
    const truckNames = ['RAMEN VAN', 'TACO BYTE', 'MOCHI STOP'];
    const accents = ['#56f1ed', '#ff73c9', '#ffc15c'];
    for (let index = 0; index < truckXs.length; index++) {
      const truckX = truckXs[index];
      const truckZ = 97;
      this.addBox(truckX, 1.15, truckZ, 3.8, 1.8, 4.2, truckMaterials[index]);
      this.addBox(truckX, 2.15, truckZ + 0.25, 3.1, 0.22, 3.3, WHITE);
      this.addBox(truckX, 2.15, truckZ + 2.15, 3.5, 0.16, 0.16, CYAN);
      this.addBox(truckX, 1.85, truckZ + 2.16, 2.3, 0.65, 0.12, GLASS);
      for (const wheelX of [-1.25, 1.25]) {
        this.addBox(truckX + wheelX, 0.45, truckZ - 1.2, 0.6, 0.62, 0.38, DARK);
        this.addBox(truckX + wheelX, 0.45, truckZ + 1.2, 0.6, 0.62, 0.38, DARK);
      }
      this.colliders(truckX, truckZ, 2, 2.25);
      this.addTextSign(truckNames[index], truckX, 2.65, truckZ + 2.2, 3.5, 0.62, accents[index]);
    }

    for (const tableX of [613, 627]) {
      this.addBox(tableX, 0.9, 105, 2.8, 0.16, 1.25, WOOD);
      this.addBox(tableX, 0.46, 105, 0.18, 0.8, 0.18, METAL);
      for (const side of [-1, 1]) {
        this.addBox(tableX + side * 0.62, 0.52, 104.1, 1.1, 0.14, 0.25, WOOD);
        this.addBox(tableX + side * 0.62, 0.52, 105.9, 1.1, 0.14, 0.25, WOOD);
      }
      this.colliders(tableX, 105, 1.55, 1.2);
    }
    this.addBox(620, 0.16, 109, 15, 0.12, 0.4, DARK);
    this.addBox(612, 4.1, 108, 0.12, 4.1, 0.12, METAL);
    this.addBox(628, 4.1, 108, 0.12, 4.1, 0.12, METAL);
    this.addBox(620, 4.1, 108, 16, 0.08, 0.08, DARK);

    const bulbs: InstanceTransform[] = [];
    for (let index = 0; index < 15; index++) {
      bulbs.push({
        x: 612.5 + index * 1.08,
        y: 3.65 + Math.sin((index / 14) * Math.PI) * 0.32,
        z: 108,
        scaleX: 0.12,
        scaleY: 0.12,
        scaleZ: 0.12,
      });
    }
    this.root.add(this.createInstances(new THREE.SphereGeometry(0.5, 6, 5), CYAN, bulbs));
    this.addTextSign('FOOD TRUCK PLAZA', x, 3.3, z + 8.5, 9.5, 1, '#47f1ed');
  }

  private buildSkateCourt(): void {
    const { x, z } = SUNNY_SIDE_LANDMARK_PLOTS[6];
    this.addBox(x, 0.08, z, 17.5, 0.16, 17.5, DARK);
    this.addBox(x, 0.17, z, 15.6, 0.04, 15.6, new THREE.MeshStandardMaterial({ color: 0x394550, roughness: 0.9 }));
    this.addBox(x, 0.205, z - 7.2, 13.8, 0.04, 0.12, ROAD_WHITE);
    this.addBox(x, 0.205, z + 7.2, 13.8, 0.04, 0.12, ROAD_WHITE);
    this.addBox(x - 7.2, 0.205, z, 0.12, 0.04, 13.8, ROAD_WHITE);
    this.addBox(x + 7.2, 0.205, z, 0.12, 0.04, 13.8, ROAD_WHITE);
    const centerCircle = new THREE.Mesh(
      new THREE.TorusGeometry(2.1, 0.045, 4, 28),
      new THREE.MeshBasicMaterial({ color: 0x56e5e9, toneMapped: false }),
    );
    centerCircle.rotation.x = -Math.PI / 2;
    centerCircle.position.set(x, 0.25, z);
    this.root.add(centerCircle);

    for (const side of [-1, 1]) {
      const fenceX = x + side * 8.25;
      this.addBox(fenceX, 0.08, z, 0.16, 0.16, 16.5, FENCE);
      this.addBox(fenceX, 1.25, z, 0.12, 0.14, 16.5, METAL);
      this.addBox(fenceX, 2.15, z, 0.12, 0.14, 16.5, METAL);
      this.colliders(fenceX, z, 0.14, 8.25);
      for (let post = -3; post <= 3; post++) {
        this.addBox(fenceX, 1.15, z + post * 2.3, 0.12, 2.1, 0.12, FENCE);
      }
    }
    const backFenceZ = z - 8.25;
    this.addBox(x, 0.08, backFenceZ, 16.5, 0.16, 0.16, FENCE);
    this.addBox(x, 1.25, backFenceZ, 16.5, 0.14, 0.12, METAL);
    this.addBox(x, 2.15, backFenceZ, 16.5, 0.14, 0.12, METAL);
    this.colliders(x, backFenceZ, 8.25, 0.14);
    for (let post = -3; post <= 3; post++) {
      this.addBox(x + post * 2.3, 1.15, backFenceZ, 0.12, 2.1, 0.12, FENCE);
    }
    const entryZ = z + 8.25;
    for (const side of [-1, 1]) {
      const segmentX = x + side * 5.1;
      this.addBox(segmentX, 0.08, entryZ, 6.3, 0.16, 0.16, FENCE);
      this.addBox(segmentX, 1.25, entryZ, 6.3, 0.14, 0.12, METAL);
      this.addBox(segmentX, 2.15, entryZ, 6.3, 0.14, 0.12, METAL);
      this.colliders(segmentX, entryZ, 3.15, 0.14);
      for (const postX of [segmentX - 3.05, segmentX + 3.05]) {
        this.addBox(postX, 1.15, entryZ, 0.12, 2.1, 0.12, FENCE);
      }
    }

    for (const hoopZ of [z - 6.6, z + 6.6]) {
      this.addBox(x, 2.35, hoopZ, 0.16, 4.5, 0.16, METAL);
      const backboardZ = hoopZ + (hoopZ < z ? 0.75 : -0.75);
      this.addBox(x, 3.8, backboardZ, 2.2, 1.25, 0.18, GLASS);
      this.colliders(x, hoopZ, 0.2, 0.2);
      this.colliders(x, backboardZ, 1.15, 0.14);
      const rim = new THREE.Mesh(
        new THREE.TorusGeometry(0.48, 0.055, 5, 16),
        new THREE.MeshStandardMaterial({ color: 0xff815c, emissive: 0x8e261d, emissiveIntensity: 0.35 }),
      );
      rim.rotation.x = -Math.PI / 2;
      rim.position.set(x, 3.12, hoopZ + (hoopZ < z ? 0.05 : -0.05));
      this.root.add(rim);
    }

    for (const side of [-1, 1]) {
      const ramp = createBox(this.root, WOOD, x + side * 5, 0.55, z - 0.2, 3.3, 0.65, 3.2);
      ramp.rotation.z = side * 0.14;
      this.colliders(x + side * 5, z - 0.2, 1.7, 1.7);
    }
    for (let row = 0; row < 3; row++) {
      this.addBox(x - 5.8, 0.38 + row * 0.38, z + 3.4 - row * 0.52, 4.2, 0.22, 0.72, METAL);
    }
    this.colliders(x - 5.8, z + 3.1, 2.2, 1.5);

    for (const lightX of [x - 7.2, x + 7.2]) {
      for (const lightZ of [z - 7.2, z + 7.2]) {
        this.addBox(lightX, 3.2, lightZ, 0.16, 6.2, 0.16, METAL);
        this.addBox(lightX, 6.2, lightZ, 0.9, 0.15, 0.9, GOLD);
        this.colliders(lightX, lightZ, 0.18, 0.18);
      }
    }
    this.addTextSign('SUNNY SIDE · PLAY', x, 2.5, z - 8.35, 8.4, 1.1, '#ff70d1');
  }

  private buildZenPlaza(): void {
    const { x, z } = SUNNY_SIDE_LANDMARK_PLOTS[7];
    this.addBox(x, 0.08, z, 17.5, 0.16, 17.5, GRASS);
    for (const side of [-1, 1]) {
      this.addBox(x, 0.17, z + side * 5.8, 1.4, 0.06, 4.2, STONE);
      this.addBox(x + side * 5.8, 0.17, z, 4.2, 0.06, 1.4, STONE);
    }
    this.addBox(x, 0.16, z - 7.8, 6.8, 0.08, 1.4, STONE);
    this.addBox(x, 0.16, z + 7.8, 6.8, 0.08, 1.4, STONE);

    const basin = new THREE.Mesh(
      new THREE.CylinderGeometry(2.2, 2.45, 0.72, 12),
      new THREE.MeshStandardMaterial({ color: 0x657980, roughness: 0.42, metalness: 0.38 }),
    );
    basin.position.set(x, 0.38, z);
    this.root.add(basin);
    const water = new THREE.Mesh(
      new THREE.CylinderGeometry(1.82, 1.82, 0.09, 12),
      new THREE.MeshBasicMaterial({ color: 0x28cbd4, transparent: true, opacity: 0.82, toneMapped: false }),
    );
    water.position.set(x, 0.78, z);
    this.root.add(water);
    const fountainRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.92, 0.07, 5, 28),
      new THREE.MeshBasicMaterial({ color: 0x60f7f0, toneMapped: false }),
    );
    fountainRing.rotation.x = -Math.PI / 2;
    fountainRing.position.set(x, 0.84, z);
    this.root.add(fountainRing);
    const spout = new THREE.Mesh(
      new THREE.CylinderGeometry(0.3, 0.48, 1.35, 8),
      new THREE.MeshStandardMaterial({ color: 0x9ca9a5, roughness: 0.4, metalness: 0.55 }),
    );
    spout.position.set(x, 1.15, z);
    this.root.add(spout);
    this.colliders(x, z, 2.35, 2.35);

    for (const side of [-1, 1]) {
      const benchX = x + side * 4.7;
      this.addBox(benchX, 0.65, z, 2.2, 0.18, 0.65, WOOD);
      this.addBox(benchX, 1.05, z - 0.24, 2.2, 0.62, 0.12, WOOD);
      for (const legSide of [-1, 1]) {
        this.addBox(benchX + legSide * 0.8, 0.35, z, 0.14, 0.62, 0.5, METAL);
      }
      this.colliders(benchX, z, 1.2, 0.48);
    }
    for (const sideX of [-1, 1]) {
      for (const sideZ of [-1, 1]) {
        const treeX = x + sideX * 6.6;
        const treeZ = z + sideZ * 6.6;
        this.treePositions.push({ x: treeX, z: treeZ });
        this.colliders(treeX, treeZ, 0.42, 0.42);
      }
    }
    this.addTextSign('ZEN PLAZA', x, 3, z + 8.55, 6.8, 1, '#67f5dd');
  }

  private buildStreetProps(): void {
    const busShelters = [
      { x: 689.46, z: -300, label: 'STUNT YARD' },
      { x: 649.46, z: 100, label: 'FOOD PLAZA' },
      { x: 729.46, z: 220, label: 'SKATE COURT' },
    ];
    for (const shelter of busShelters) this.buildBusShelter(shelter.x, shelter.z, shelter.label);

    for (const [x, z] of [
      [720, -280],
      [640, 80],
      [760, 240],
      [800, 360],
    ]) {
      this.buildCrosswalk(x, z);
      this.buildTrafficLightIntersection(x, z);
    }

    const trees = [
      [649.46, -240], [729.46, -80], [809.46, 0], [569.46, 120],
      [769.46, 180], [649.46, 280], [809.46, -240], [689.46, 40],
      [729.46, 300], [769.46, -360],
    ];
    const hydrants = [
      [672, -272], [648, 88], [792, 232], [792, 352],
      [608, -112], [752, -72], [832, 152], [568, 312],
    ];
    for (const [x, z] of trees) {
      this.treePositions.push({ x, z });
      this.colliders(x, z, 0.42, 0.42);
    }
    const hydrantGeometry = new THREE.CylinderGeometry(0.18, 0.24, 0.78, 6);
    this.root.add(this.createInstances(hydrantGeometry, RED, hydrants.map(([x, z]) => ({
      x,
      y: 0.42,
      z,
    }))));
    for (const [x, z] of hydrants) this.colliders(x, z, 0.3, 0.3);
  }

  private buildBusShelter(x: number, z: number, label: string): void {
    for (const sideX of [-1, 1]) {
      for (const sideZ of [-1, 1]) {
        const postX = x + sideX * 1.25;
        const postZ = z + sideZ * 2.2;
        this.addBox(postX, 1.35, postZ, 0.14, 2.7, 0.14, METAL);
        this.colliders(postX, postZ, 0.16, 0.16);
      }
    }
    this.addBox(x, 2.8, z, 2.8, 0.18, 5.1, DARK);
    this.addBox(x, 2.25, z - 2.15, 2.5, 1.05, 0.1, GLASS);
    this.addBox(x - 1.25, 2.25, z, 0.1, 1.05, 4.2, GLASS);
    this.addBox(x + 1.25, 2.25, z, 0.1, 1.05, 4.2, GLASS);
    this.colliders(x, z - 2.15, 1.3, 0.12);
    this.colliders(x - 1.25, z, 0.12, 2.1);
    this.colliders(x + 1.25, z, 0.12, 2.1);
    this.addBox(x, 0.62, z + 0.65, 1.8, 0.16, 0.62, WOOD);
    this.colliders(x, z + 0.65, 1, 0.42);
    this.addTextSign(`BUS · ${label}`, x, 2.25, z + 2.22, 2.3, 0.55, '#56e5e9');
  }

  private buildCrosswalk(x: number, z: number): void {
    for (const side of [-1, 1]) {
      for (let stripe = 0; stripe < 5; stripe++) {
        const offset = side * (7.2 + stripe * 0.48);
        this.addBox(x + offset, 0.035, z, 0.27, 0.045, 11.6, ROAD_WHITE);
        this.addBox(x, 0.035, z + offset, 11.6, 0.045, 0.27, ROAD_WHITE);
      }
    }
  }

  private buildTrafficLightIntersection(x: number, z: number): void {
    for (const sideX of [-1, 1]) {
      for (const sideZ of [-1, 1]) {
        const poleX = x + sideX * 8.1;
        const poleZ = z + sideZ * 8.1;
        this.addBox(poleX, 2, poleZ, 0.16, 4, 0.16, METAL);
        this.addBox(poleX, 4.05, poleZ, 0.55, 1.35, 0.38, DARK);
        this.addBox(poleX, 4.48, poleZ + 0.21, 0.22, 0.22, 0.08, RED);
        this.addBox(poleX, 4.06, poleZ + 0.21, 0.22, 0.22, 0.08, ORANGE);
        this.addBox(poleX, 3.64, poleZ + 0.21, 0.22, 0.22, 0.08, GREEN);
        this.colliders(poleX, poleZ, 0.2, 0.2);
      }
    }
  }

  private buildTreeInstances(): void {
    const trunkTransforms = this.treePositions.map(({ x, z }) => ({ x, y: 1.2, z }));
    const crownTransforms = this.treePositions.map(({ x, z }) => ({ x, y: 3.45, z }));
    const trunkMaterial = new THREE.MeshStandardMaterial({ color: 0x73563d, roughness: 0.94 });
    const crownMaterial = new THREE.MeshStandardMaterial({ color: 0x3f8156, roughness: 0.92 });
    this.root.add(this.createInstances(INSTANCED_TREE_TRUNK, trunkMaterial, trunkTransforms));
    this.root.add(this.createInstances(INSTANCED_TREE_CROWN, crownMaterial, crownTransforms));
  }

  private buildParkedVehicles(): void {
    const parked = [
      { x: 700, z: -287.5, color: 0x4c8795 },
      { x: 620, z: 87.5, color: 0xc87c48 },
      { x: 740, z: 232.5, color: 0x657a9d },
      { x: 780, z: 352.5, color: 0x65775b },
    ];
    const bodyMaterial = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.54, metalness: 0.12 });
    const bodies = this.createInstances(BOX, bodyMaterial, parked.map(({ x, z }) => ({
      x,
      y: 0.68,
      z,
      scaleX: 4.4,
      scaleY: 0.8,
      scaleZ: 1.9,
    })));
    for (let index = 0; index < parked.length; index++) {
      bodies.setColorAt(index, new THREE.Color(parked[index].color));
      this.colliders(parked[index].x, parked[index].z, 2.3, 1.05);
    }
    if (bodies.instanceColor) bodies.instanceColor.needsUpdate = true;
    this.root.add(bodies);

    this.root.add(this.createInstances(BOX, DARK, parked.map(({ x, z }) => ({
      x,
      y: 1.34,
      z,
      scaleX: 2.35,
      scaleY: 0.62,
      scaleZ: 1.55,
    }))));
    const glass = parked.flatMap(({ x, z }) => [
      { x: x - 0.55, y: 1.39, z: z - 0.79, scaleX: 0.92, scaleY: 0.34, scaleZ: 0.06 },
      { x: x + 0.55, y: 1.39, z: z - 0.79, scaleX: 0.92, scaleY: 0.34, scaleZ: 0.06 },
      { x: x - 0.55, y: 1.39, z: z + 0.79, scaleX: 0.92, scaleY: 0.34, scaleZ: 0.06 },
      { x: x + 0.55, y: 1.39, z: z + 0.79, scaleX: 0.92, scaleY: 0.34, scaleZ: 0.06 },
    ]);
    this.root.add(this.createInstances(BOX, GLASS, glass));
    const wheels = parked.flatMap(({ x, z }) => [
      { x: x - 1.35, y: 0.35, z: z - 0.98, scaleX: 0.62, scaleY: 0.56, scaleZ: 0.2 },
      { x: x + 1.35, y: 0.35, z: z - 0.98, scaleX: 0.62, scaleY: 0.56, scaleZ: 0.2 },
      { x: x - 1.35, y: 0.35, z: z + 0.98, scaleX: 0.62, scaleY: 0.56, scaleZ: 0.2 },
      { x: x + 1.35, y: 0.35, z: z + 0.98, scaleX: 0.62, scaleY: 0.56, scaleZ: 0.2 },
    ]);
    this.root.add(this.createInstances(BOX, DARK, wheels));
  }

  private buildPickupInstances(): void {
    const dummy = new THREE.Object3D();
    for (const kind of ['cash', 'health'] as const) {
      const pickups = this.alleyPickups.filter((pickup) => pickup.kind === kind);
      const instances = new THREE.InstancedMesh(
        kind === 'cash' ? new THREE.BoxGeometry(0.72, 0.12, 0.46) : new THREE.BoxGeometry(0.76, 0.56, 0.2),
        kind === 'cash' ? CASH_PICKUP : HEALTH_PICKUP,
        pickups.length,
      );
      for (let index = 0; index < pickups.length; index++) {
        const pickup = pickups[index];
        dummy.position.set(pickup.x, 0.7, pickup.z);
        dummy.rotation.set(0, 0, 0);
        dummy.updateMatrix();
        instances.setMatrixAt(index, dummy.matrix);
      }
      instances.instanceMatrix.needsUpdate = true;
      instances.computeBoundingSphere();
      this.root.add(instances);
      this.pickupMeshes.set(kind, instances);
      if (kind === 'health') {
        const crosses = new THREE.InstancedMesh(BOX, HEALTH_CROSS, pickups.length * 2);
        for (let index = 0; index < pickups.length; index++) {
          const pickup = pickups[index];
          dummy.position.set(pickup.x, 0.7, pickup.z + 0.12);
          dummy.scale.set(0.44, 0.1, 0.05);
          dummy.updateMatrix();
          crosses.setMatrixAt(index * 2, dummy.matrix);
          dummy.scale.set(0.1, 0.44, 0.05);
          dummy.updateMatrix();
          crosses.setMatrixAt(index * 2 + 1, dummy.matrix);
        }
        crosses.instanceMatrix.needsUpdate = true;
        crosses.computeBoundingSphere();
        this.root.add(crosses);
        this.pickupCrosses.push(crosses);
      }
    }
  }

  private updatePickupInstances(deltaTime: number): void {
    let cashIndex = 0;
    let healthIndex = 0;
    const activeTime = this.animationTime;
    for (const pickup of this.alleyPickups) {
      pickup.cooldown = Math.max(0, pickup.cooldown - deltaTime);
      const index = pickup.kind === 'cash' ? cashIndex++ : healthIndex++;
      if (!this.root.visible) continue;
      const bob = Math.sin(activeTime * 2.8 + index * 1.7) * 0.12;
      this.pickupDummy.position.set(pickup.x, pickup.cooldown > 0 ? -10 : 0.72 + bob, pickup.z);
      this.pickupDummy.rotation.set(0, activeTime * 0.65, 0);
      this.pickupDummy.scale.setScalar(1);
      this.pickupDummy.updateMatrix();
      this.pickupMeshes.get(pickup.kind)?.setMatrixAt(index, this.pickupDummy.matrix);
      if (pickup.kind === 'health') {
        for (let cross = 0; cross < 2; cross++) {
          this.pickupDummy.position.set(
            pickup.x,
            pickup.cooldown > 0 ? -10 : 0.72 + bob,
            pickup.z + 0.12,
          );
          this.pickupDummy.rotation.set(0, activeTime * 0.65, 0);
          this.pickupDummy.scale.set(cross === 0 ? 0.44 : 0.1, cross === 0 ? 0.1 : 0.44, 0.05);
          this.pickupDummy.updateMatrix();
          this.pickupCrosses[0]?.setMatrixAt(index * 2 + cross, this.pickupDummy.matrix);
        }
      }
    }
    for (const mesh of this.pickupMeshes.values()) mesh.instanceMatrix.needsUpdate = true;
    for (const mesh of this.pickupCrosses) mesh.instanceMatrix.needsUpdate = true;
  }

  private createInstances(
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    transforms: InstanceTransform[],
  ): THREE.InstancedMesh {
    const instances = new THREE.InstancedMesh(geometry, material, transforms.length);
    const dummy = new THREE.Object3D();
    for (let index = 0; index < transforms.length; index++) {
      const transform = transforms[index];
      dummy.position.set(transform.x, transform.y, transform.z);
      dummy.rotation.set(0, transform.rotationY ?? 0, 0);
      dummy.scale.set(transform.scaleX ?? 1, transform.scaleY ?? 1, transform.scaleZ ?? 1);
      dummy.updateMatrix();
      instances.setMatrixAt(index, dummy.matrix);
    }
    instances.instanceMatrix.needsUpdate = true;
    instances.computeBoundingSphere();
    instances.castShadow = false;
    instances.receiveShadow = false;
    return instances;
  }

  private buildShowroom(): void {
    const { x, z } = SUNNY_SIDE_LANDMARK_PLOTS[0];
    const wall = new THREE.MeshStandardMaterial({ color: 0x263e4d, roughness: 0.66, metalness: 0.18 });
    const trim = new THREE.MeshStandardMaterial({ color: 0x354854, roughness: 0.56, metalness: 0.35 });
    const floor = new THREE.MeshStandardMaterial({ color: 0x343d46, roughness: 0.82 });
    this.addBox(x, 0.09, z, 17.5, 0.18, 17.5, floor);
    this.addBox(x, 3.8, z - 8.55, 17.2, 7.6, 0.5, wall);
    this.addBox(x - 8.55, 3.8, z, 0.5, 7.6, 16.7, wall);
    this.addBox(x + 8.55, 3.8, z, 0.5, 7.6, 16.7, wall);
    this.addBox(x, 7.55, z, 17.6, 0.38, 17.4, trim);
    this.colliders(x, z - 8.55, 8.6, 0.26);
    this.colliders(x - 8.55, z, 0.26, 8.35);
    this.colliders(x + 8.55, z, 0.26, 8.35);

    for (const side of [-1, 1]) {
      const glassPane = createBox(this.root, GLASS, x + side * 4.25, 2.7, z + 8.55, 7.5, 5.2, 0.2);
      this.colliders(glassPane.position.x, glassPane.position.z, 3.75, 0.14);
      this.addBox(x + side * 8.35, 3.8, z + 8.6, 0.35, 7.4, 0.42, trim);
    }
    this.addBox(x, 0.35, z + 8.25, 5.4, 0.18, 1.1, CYAN);
    this.addTextSign('VANCE CUSTOMS', x, 6.6, z + 8.95, 12.4, 2.6, '#47f1ed');
    this.addTextSign('NEON VIPERS · SPORTS CARS', x, 5.35, z + 8.99, 12, 0.8, '#ff6aca');

    this.addBox(x, 0.9, z + 4.7, 5.5, 1.5, 0.95, DARK);
    this.addBox(x, 1.68, z + 4.7, 5.7, 0.12, 1.08, GOLD);
    this.colliders(x, z + 4.7, 2.8, 0.55);

    const podiumMaterial = new THREE.MeshStandardMaterial({ color: 0x51616a, metalness: 0.35, roughness: 0.52 });
    const podiumRing = new THREE.MeshBasicMaterial({ color: 0x3ce7e9, toneMapped: false });
    for (let index = 0; index < 4; index++) {
      const display = new THREE.Group();
      display.position.set(x - 5.8 + index * 3.86, 0.23, z - 1.3);
      const platform = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 1.85, 0.28, 12), podiumMaterial);
      platform.position.y = 0.14;
      display.add(platform);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(1.55, 0.055, 5, 24), podiumRing);
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.31;
      display.add(ring);
      if (index < 2) this.createDisplayBike(display, index === 0 ? 0xff3e83 : 0x38dbe0);
      else this.createDisplayCar(display, index === 2 ? 0xf3bd59 : 0x45dce6);
      this.root.add(display);
      this.displayPlatforms.push(display);

      const lamp = createBox(this.root, GOLD, display.position.x, 7.05, display.position.z, 0.72, 0.16, 0.72);
      const beam = new THREE.Mesh(
        new THREE.ConeGeometry(1.15, 3.3, 10, 1, true),
        new THREE.MeshBasicMaterial({
          color: index % 2 === 0 ? 0x55eaff : 0xff72cf,
          transparent: true,
          opacity: 0.12,
          side: THREE.DoubleSide,
          depthWrite: false,
          toneMapped: false,
        }),
      );
      beam.position.set(display.position.x, 5.25, display.position.z);
      beam.rotation.x = Math.PI;
      this.root.add(beam, lamp);
    }
  }

  private buildShops(): void {
    const { x, z } = SUNNY_SIDE_LANDMARK_PLOTS[1];
    const shopWall = new THREE.MeshStandardMaterial({ color: 0x243b48, roughness: 0.7, metalness: 0.12 });
    const interior = new THREE.MeshStandardMaterial({ color: 0x76513f, roughness: 0.85 });
    const cyanAccent = new THREE.MeshStandardMaterial({
      color: 0x58ede7,
      emissive: 0x0b9a9d,
      emissiveIntensity: 0.7,
    });
    const magentaAccent = new THREE.MeshStandardMaterial({
      color: 0xff75ce,
      emissive: 0xb51f7b,
      emissiveIntensity: 0.65,
    });
    const unitCenters = [x - 4.4, x + 4.4];
    const frontZ = z + 8.3;
    for (let index = 0; index < unitCenters.length; index++) {
      const centerX = unitCenters[index];
      const accent = index === 0 ? magentaAccent : cyanAccent;
      this.addBox(centerX, 0.08, z, 8.4, 0.16, 17.3, interior);
      this.addBox(centerX, 3.1, z - 8.25, 8.4, 6.2, 0.35, shopWall);
      this.addBox(centerX - 4.1, 3.1, z, 0.35, 6.2, 16.4, shopWall);
      this.addBox(centerX + 4.1, 3.1, z, 0.35, 6.2, 16.4, shopWall);
      this.addBox(centerX, 6.2, z, 8.4, 0.35, 17.3, shopWall);
      this.addBox(centerX, 0.45, frontZ, 8.3, 0.5, 0.4, accent);
      const windowMesh = createBox(this.root, GLASS, centerX, 2.35, frontZ, 6.7, 3.5, 0.18);
      this.colliders(windowMesh.position.x, windowMesh.position.z, 3.35, 0.12);
      this.addBox(centerX, 4.6, frontZ + 0.05, 8.3, 0.28, 0.5, accent);
      this.addBox(centerX, 0.95, z + 3.1, 4.8, 0.95, 1.0, index === 0 ? interior : shopWall);
      this.colliders(centerX, z - 8.25, 4.2, 0.2);
      this.colliders(centerX - 4.1, z, 0.2, 8.2);
      this.colliders(centerX + 4.1, z, 0.2, 8.2);

      const label = index === 0 ? 'CYBER CAFE · RAMEN' : 'NEON MART 24/7';
      this.addTextSign(label, centerX, 5.35, frontZ + 0.34, 7.2, 1.5, index === 0 ? '#ff63c8' : '#52f0eb');
    }

    this.addVendingMachine(x - 9.4, z + 8.2, magentaAccent);
    this.addAtm();
    this.addOutdoorSeating(x - 4.4, z + 10.3, magentaAccent);
    this.addOutdoorSeating(x + 4.4, z + 10.3, cyanAccent);
  }

  private buildGasStation(): void {
    const { x, z } = SUNNY_SIDE_LANDMARK_PLOTS[2];
    const canopy = new THREE.MeshStandardMaterial({ color: 0x283b48, roughness: 0.55, metalness: 0.25 });
    const stripe = new THREE.MeshStandardMaterial({
      color: 0xff654f,
      emissive: 0xa6221a,
      emissiveIntensity: 0.9,
    });
    const asphalt = new THREE.MeshStandardMaterial({ color: 0x40474c, roughness: 0.9 });
    this.addBox(x, 0.08, z, 17.3, 0.16, 17.3, asphalt);
    this.addBox(x, 5.45, z - 3.4, 16.1, 0.42, 9.8, canopy);
    this.addBox(x, 5.2, z - 3.4, 16.2, 0.16, 9.9, stripe);
    this.addBox(x, 5.15, z + 1.35, 15.6, 0.18, 0.3, CYAN);
    this.addTextSign('NEON FUEL', x, 5.8, z + 1.55, 7.2, 1.35, '#54f1ed');
    for (const offsetX of [-7.3, 7.3]) {
      for (const offsetZ of [-7.2, 0.4]) {
        this.addBox(x + offsetX, 2.62, z + offsetZ, 0.36, 5.1, 0.36, canopy);
        this.colliders(x + offsetX, z + offsetZ, 0.25, 0.25);
      }
    }

    for (let index = 0; index < 3; index++) {
      this.addFuelPump(x - 5 + index * 5, z - 4.2, index);
    }

    const tunnelX = x + 1.8;
    const tunnelZ = z + 4.9;
    const wash = new THREE.MeshStandardMaterial({ color: 0x183541, roughness: 0.58, metalness: 0.22 });
    this.addBox(tunnelX, 3.35, tunnelZ, 8.8, 0.45, 5.8, wash);
    this.addBox(tunnelX - 4.1, 1.75, tunnelZ, 0.5, 3.5, 5.8, wash);
    this.addBox(tunnelX + 4.1, 1.75, tunnelZ, 0.5, 3.5, 5.8, wash);
    this.addBox(tunnelX, 0.2, tunnelZ, 7.8, 0.35, 5.8, DARK);
    this.addBox(tunnelX, 3.08, tunnelZ + 2.92, 8.2, 0.14, 0.16, MAGENTA);
    this.addBox(tunnelX, 3.08, tunnelZ - 2.92, 8.2, 0.14, 0.16, CYAN);
    this.addTextSign('NEON WASH', tunnelX, 3.35, tunnelZ + 3.02, 6.5, 0.9, '#ff62c6');
    this.colliders(tunnelX - 4.1, tunnelZ, 0.25, 2.8);
    this.colliders(tunnelX + 4.1, tunnelZ, 0.25, 2.8);
    const brushMaterial = new THREE.MeshStandardMaterial({
      color: 0x4bdce1,
      emissive: 0x167a8a,
      emissiveIntensity: 0.55,
    });
    for (const offsetX of [-2.4, 2.4]) {
      const brush = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 2.4, 8), brushMaterial);
      brush.position.set(tunnelX + offsetX, 1.7, tunnelZ);
      brush.rotation.z = Math.PI / 2;
      this.root.add(brush);
    }
  }

  private addFuelPump(x: number, z: number, index: number): void {
    const root = new THREE.Group();
    root.position.set(x, 0, z);
    this.root.add(root);
    const base = createBox(root, PUMP_RED, 0, 0.72, 0, 0.92, 1.44, 0.76);
    base.userData = { landmark: 'pump', pumpIndex: index };
    this.hitTargets.push(base);
    this.addInstancedVehicleParts(root, BOX, [
      { x: 0, y: 1.63, z: 0, width: 1.1, height: 0.46, depth: 0.9, color: 0xe6e5dc },
      { x: 0, y: 1.73, z: 0.47, width: 0.54, height: 0.28, depth: 0.04, color: 0x172b38 },
      { x: 0, y: 1.74, z: 0.5, width: 0.36, height: 0.08, depth: 0.05, color: 0x62f5f0 },
      { x: 0.63, y: 1.15, z: -0.03, width: 0.18, height: 0.1, depth: 0.7, color: 0xff6859 },
    ]);
    const hose = new THREE.Mesh(new THREE.TorusGeometry(0.33, 0.055, 5, 14, Math.PI), DARK);
    hose.position.set(0.58, 0.92, 0.22);
    hose.rotation.y = Math.PI / 2;
    root.add(hose);
    this.colliders(x, z, 0.64, 0.58);

    const effect = new THREE.Group();
    const effectMaterial = new THREE.MeshBasicMaterial({
      color: 0xffa144,
      transparent: true,
      opacity: 0,
      toneMapped: false,
    });
    const flash = new THREE.Mesh(
      new THREE.SphereGeometry(0.85, 8, 6),
      effectMaterial,
    );
    flash.position.y = 1.5;
    effect.add(flash);
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.62, 0.08, 5, 14),
      new THREE.MeshBasicMaterial({ color: 0xff4a32, transparent: true, opacity: 0.85, toneMapped: false }),
    );
    ring.position.y = 1.5;
    effect.add(ring);
    effect.position.copy(root.position);
    effect.visible = false;
    this.root.add(effect);
    this.pumps.push({ root, exploded: false, effect, effectMaterial, effectAge: 0 });
  }

  private addAtm(): void {
    const atm = new THREE.Group();
    atm.position.copy(this.atmPosition);
    const caseMesh = createBox(atm, DARK, 0, 1.12, 0, 1.15, 2.2, 0.76);
    caseMesh.userData = { landmark: 'atm' };
    this.hitTargets.push(caseMesh);
    createBox(atm, CYAN, 0, 2.3, 0, 1.35, 0.18, 0.86);
    createBox(atm, WHITE, 0, 1.57, 0.4, 0.77, 0.47, 0.04);
    createBox(atm, MAGENTA, 0, 0.38, 0.02, 1.2, 0.12, 0.82);
    this.root.add(atm);
    this.colliders(this.atmPosition.x, this.atmPosition.z, 0.7, 0.52);
    this.addTextSign('CASH', this.atmPosition.x, 2.55, this.atmPosition.z + 0.43, 0.92, 0.38, '#55f4ed');

    for (let index = 0; index < 5; index++) {
      const mesh = createBox(this.root, GREEN, 0, -20, 0, 0.35, 0.025, 0.22);
      mesh.visible = false;
      this.cashBills.push({
        mesh,
        velocity: new THREE.Vector3(),
      });
    }
  }

  private addVendingMachine(x: number, z: number, accent: THREE.Material): void {
    this.addBox(x, 1.05, z, 1.25, 2.1, 0.9, DARK);
    this.addBox(x, 1.45, z + 0.48, 0.86, 0.88, 0.06, GLASS);
    this.addBox(x, 2.05, z + 0.5, 0.9, 0.12, 0.08, accent);
    this.addBox(x + 0.5, 1, z + 0.51, 0.08, 0.25, 0.08, GOLD);
    this.colliders(x, z, 0.7, 0.5);
  }

  private addOutdoorSeating(x: number, z: number, accent: THREE.Material): void {
    const table = new THREE.MeshStandardMaterial({ color: 0xd4c59f, roughness: 0.78 });
    this.addBox(x, 0.82, z, 1.6, 0.16, 1.2, table);
    this.addBox(x, 0.42, z, 0.15, 0.8, 0.15, DARK);
    for (const offsetX of [-1.25, 1.25]) {
      this.addBox(x + offsetX, 0.45, z + 0.1, 0.62, 0.12, 0.62, accent);
      this.addBox(x + offsetX, 0.25, z + 0.1, 0.09, 0.5, 0.09, DARK);
    }
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 2.5, 6), DARK);
    pole.position.set(x, 2.05, z - 0.15);
    this.root.add(pole);
    const umbrella = new THREE.Mesh(new THREE.ConeGeometry(1.35, 0.48, 8), accent);
    umbrella.position.set(x, 3.35, z - 0.15);
    umbrella.rotation.x = Math.PI;
    this.root.add(umbrella);
  }

  private createDisplayBike(parent: THREE.Object3D, color: number): void {
    const bike = new THREE.Group();
    this.addInstancedVehicleParts(bike, BOX, [
      { x: 0, y: 0.94, z: 0.05, width: 0.52, height: 0.44, depth: 1.1, color },
      { x: 0, y: 1.02, z: -0.62, width: 0.12, height: 0.7, depth: 0.12, color: 0xd9e3df },
      { x: 0, y: 1.36, z: 0.18, width: 0.56, height: 0.42, depth: 0.74, color },
      { x: 0, y: 1.53, z: 0.86, width: 0.62, height: 0.18, depth: 0.34, color: 0x172b38 },
      { x: 0, y: 1.72, z: -0.86, width: 0.88, height: 0.08, depth: 0.12, color: 0xd9e3df },
      { x: 0, y: 1.28, z: -0.79, width: 0.24, height: 0.18, depth: 0.12, color: 0xf2bd55 },
    ]);
    this.addInstancedVehicleParts(bike, DISPLAY_WHEEL, [
      { x: 0, y: 0.68, z: -0.95, width: 1, height: 1, depth: 1, color: 0x13181d, rotationZ: Math.PI / 2 },
      { x: 0, y: 0.68, z: 0.95, width: 1, height: 1, depth: 1, color: 0x13181d, rotationZ: Math.PI / 2 },
    ]);
    bike.scale.setScalar(0.82);
    parent.add(bike);
  }

  private createDisplayCar(parent: THREE.Object3D, color: number): void {
    const car = new THREE.Group();
    this.addInstancedVehicleParts(car, BOX, [
      { x: 0, y: 0.78, z: 0, width: 1.5, height: 0.42, depth: 2.75, color },
      { x: 0, y: 1.1, z: -0.1, width: 1.14, height: 0.5, depth: 1.32, color },
      { x: 0, y: 0.78, z: 1.39, width: 0.92, height: 0.12, depth: 0.05, color: 0xf2bd55 },
    ]);
    const glass = new THREE.MeshStandardMaterial({
      color: 0x88dce4,
      roughness: 0.2,
      metalness: 0.1,
      transparent: true,
      opacity: 0.52,
    });
    createBox(car, glass, 0, 1.15, 0.03, 1.05, 0.37, 1.12);
    this.addInstancedVehicleParts(car, CAR_WHEEL, [
      { x: -0.78, y: 0.48, z: -0.9, width: 1, height: 1, depth: 1, color: 0x13181d, rotationZ: Math.PI / 2 },
      { x: -0.78, y: 0.48, z: 0.9, width: 1, height: 1, depth: 1, color: 0x13181d, rotationZ: Math.PI / 2 },
      { x: 0.78, y: 0.48, z: -0.9, width: 1, height: 1, depth: 1, color: 0x13181d, rotationZ: Math.PI / 2 },
      { x: 0.78, y: 0.48, z: 0.9, width: 1, height: 1, depth: 1, color: 0x13181d, rotationZ: Math.PI / 2 },
    ]);
    car.scale.setScalar(0.86);
    parent.add(car);
  }

  private addInstancedVehicleParts(
    parent: THREE.Object3D,
    geometry: THREE.BufferGeometry,
    parts: VehiclePartTransform[],
  ): void {
    const instances = new THREE.InstancedMesh(
      geometry,
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.48, metalness: 0.2 }),
      parts.length,
    );
    const transform = new THREE.Object3D();
    const color = new THREE.Color();
    for (let index = 0; index < parts.length; index++) {
      const part = parts[index];
      transform.position.set(part.x, part.y, part.z);
      transform.rotation.set(0, 0, part.rotationZ ?? 0);
      transform.scale.set(part.width, part.height, part.depth);
      transform.updateMatrix();
      instances.setMatrixAt(index, transform.matrix);
      instances.setColorAt(index, color.setHex(part.color));
    }
    instances.instanceMatrix.needsUpdate = true;
    if (instances.instanceColor) instances.instanceColor.needsUpdate = true;
    instances.computeBoundingSphere();
    instances.castShadow = false;
    instances.receiveShadow = false;
    parent.add(instances);
  }

  private addTextSign(
    text: string,
    x: number,
    y: number,
    z: number,
    width: number,
    height: number,
    accent: string,
    rotationY = 0,
  ): void {
    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(width, height),
      createSignMaterial(text, accent),
    );
    sign.position.set(x, y, z);
    sign.rotation.y = rotationY;
    this.root.add(sign);
  }

  private addBox(
    x: number,
    y: number,
    z: number,
    width: number,
    height: number,
    depth: number,
    material: THREE.Material,
  ): void {
    const transforms = this.boxes.get(material);
    const transform = { x, y, z, width, height, depth };
    if (transforms) transforms.push(transform);
    else this.boxes.set(material, [transform]);
  }

  private flushBoxes(): void {
    const instanceTransform = new THREE.Object3D();
    for (const [material, transforms] of this.boxes) {
      const instances = new THREE.InstancedMesh(BOX, material, transforms.length);
      for (let index = 0; index < transforms.length; index++) {
        const box = transforms[index];
        instanceTransform.position.set(box.x, box.y, box.z);
        instanceTransform.scale.set(box.width, box.height, box.depth);
        instanceTransform.updateMatrix();
        instances.setMatrixAt(index, instanceTransform.matrix);
      }
      instances.instanceMatrix.needsUpdate = true;
      instances.computeBoundingSphere();
      instances.castShadow = false;
      instances.receiveShadow = false;
      this.root.add(instances);
    }
  }

  private explodePump(pump: FuelPump): void {
    pump.exploded = true;
    pump.root.visible = false;
    pump.effect.visible = true;
    pump.effectAge = 0.8;
    pump.effect.scale.setScalar(0.45);
  }

  private dispenseAtm(): SunnySideAction {
    if (this.atmRestockTimer > 0) {
      return { kind: 'cash', message: 'ATM RESTOCKING · TRY AGAIN SOON' };
    }
    this.atmRestockTimer = 22;
    for (let index = 0; index < this.cashBills.length; index++) {
      const bill = this.cashBills[index];
      bill.mesh.position.set(
        this.atmPosition.x + (Math.random() - 0.5) * 0.7,
        1.8 + Math.random() * 0.45,
        this.atmPosition.z + 0.65,
      );
      bill.mesh.userData.life = 1.15 + Math.random() * 0.3;
      bill.mesh.visible = true;
      bill.velocity.set((Math.random() - 0.5) * 2, 2 + Math.random() * 1.3, (Math.random() - 0.5) * 1.8);
    }
    return { kind: 'cash', message: `ATM CASH DROP · +$${ATM_REWARD}`, cashReward: ATM_REWARD };
  }
}
