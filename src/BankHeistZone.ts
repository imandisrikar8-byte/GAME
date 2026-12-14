import * as THREE from 'three';
import { Audio } from './Audio';
import {
  BANK_CENTER_X,
  BANK_CENTER_Z,
  BANK_HALF_DEPTH,
  BANK_HALF_WIDTH,
} from './BankLayout';
import { Player } from './Player';
import { World } from './World';

type BankAction = 'ENTER BANK' | 'EXIT BANK' | 'EXIT WITH CASH' | 'START VAULT TIMER' | 'GRAB CASH';
type HeistPhase = 'idle' | 'cracking' | 'looting' | 'carrying';

export type BankInteractionPrompt = {
  action: BankAction;
  name: string;
};

const CRACK_DURATION = 7;
const LOOT_DURATION = 3;
const LOOT_VALUE = 2500;
const ENTRY_RADIUS_SQ = 2.8 * 2.8;
const EXIT_RADIUS_SQ = 2.8 * 2.8;
const VAULT_RADIUS_SQ = 3.3 * 3.3;
const LOOT_RADIUS_SQ = 3.4 * 3.4;

const BOX = new THREE.BoxGeometry(1, 1, 1);
const CYLINDER = new THREE.CylinderGeometry(0.5, 0.5, 1, 12);
const SPHERE = new THREE.SphereGeometry(0.5, 10, 8);
const SIGN_PLANE = new THREE.PlaneGeometry(1, 1);
const BANK_STONE = new THREE.MeshStandardMaterial({
  color: 0xc9c6ba,
  map: createBankStoneTexture(),
  roughness: 0.78,
});
const BANK_LIGHT_STONE = new THREE.MeshStandardMaterial({ color: 0xede8d7, roughness: 0.72 });
const BANK_TRIM = new THREE.MeshStandardMaterial({ color: 0x95764c, metalness: 0.38, roughness: 0.46 });
const BANK_GLASS = new THREE.MeshStandardMaterial({
  color: 0x72d9e8,
  map: createBankGlassTexture(),
  emissive: 0x176477,
  emissiveIntensity: 0.55,
  metalness: 0.18,
  roughness: 0.23,
});
const BANK_GOLD = new THREE.MeshStandardMaterial({
  color: 0xf1c96b,
  emissive: 0x735012,
  emissiveIntensity: 0.45,
  metalness: 0.67,
  roughness: 0.32,
});
const BANK_DARK = new THREE.MeshStandardMaterial({ color: 0x282e36, metalness: 0.56, roughness: 0.45 });
const BANK_FLOOR = new THREE.MeshStandardMaterial({ color: 0x9b988e, roughness: 0.82 });
const BANK_WOOD = new THREE.MeshStandardMaterial({ color: 0x705038, roughness: 0.73 });
const BANK_CASH = new THREE.MeshStandardMaterial({
  color: 0x69c88a,
  emissive: 0x16492b,
  emissiveIntensity: 0.23,
  roughness: 0.66,
});
const BANK_CASH_BAND = new THREE.MeshStandardMaterial({ color: 0xffe6a3, roughness: 0.75 });
const BANK_SIGN_MATERIAL = new THREE.MeshBasicMaterial({ map: createBankSignTexture(), toneMapped: false });

export class BankHeistZone {
  private readonly world: World;
  private readonly audio: Audio;
  private readonly reportCrime: (heat: number, position: THREE.Vector3, label: string) => void;
  private readonly awardCash: (amount: number, label: string) => void;
  private readonly exterior = new THREE.Group();
  private readonly interior = new THREE.Group();
  private readonly entryDoor = new THREE.Group();
  private readonly vaultDoor = new THREE.Group();
  private readonly vaultWheel = new THREE.Mesh(CYLINDER, BANK_GOLD);
  private readonly lootStacks = new THREE.Group();
  private readonly playerLocal = new THREE.Vector3();
  private readonly reusableBox = new THREE.Object3D();
  private readonly boxBatches = new Map<THREE.Group, Map<THREE.Material, THREE.Matrix4[]>>();
  private phase: HeistPhase = 'idle';
  private operationRemaining = 0;
  private pendingLoot = 0;
  private vaultOpen = false;
  private wasInside = false;
  private message = '';
  private messageRemaining = 0;

  constructor(
    world: World,
    audio: Audio,
    reportCrime: (heat: number, position: THREE.Vector3, label: string) => void,
    awardCash: (amount: number, label: string) => void,
  ) {
    this.world = world;
    this.audio = audio;
    this.reportCrime = reportCrime;
    this.awardCash = awardCash;
    this.buildExterior();
    this.buildInterior();
    this.addBankColliders();
    this.exterior.position.set(BANK_CENTER_X, 0, BANK_CENTER_Z);
    this.interior.position.set(BANK_CENTER_X, 0, BANK_CENTER_Z);
    world.scene.add(this.exterior, this.interior);
  }

  get hudVisible(): boolean {
    return this.phase === 'cracking'
      || this.phase === 'looting'
      || this.pendingLoot > 0
      || this.messageRemaining > 0;
  }

  get hudTitle(): string {
    if (this.phase === 'cracking') return 'VAULT OVERRIDE';
    if (this.phase === 'looting') return 'CASH COLLECTION';
    if (this.pendingLoot > 0) return 'UNSECURED BANK CASH';
    return 'BANK HEIST';
  }

  get hudText(): string {
    if (this.phase === 'cracking') return 'KEEP CLOSE · DO NOT LEAVE THE KEYPAD';
    if (this.phase === 'looting') return 'COLLECTING CASH · STAY INSIDE THE VAULT';
    if (this.pendingLoot > 0) return `$${this.pendingLoot.toLocaleString('en-US')} CARRIED · EXIT AND LOSE THE POLICE`;
    return this.message;
  }

  get progress(): number {
    if (this.phase === 'cracking') return THREE.MathUtils.clamp(1 - this.operationRemaining / CRACK_DURATION, 0, 1);
    if (this.phase === 'looting') return THREE.MathUtils.clamp(1 - this.operationRemaining / LOOT_DURATION, 0, 1);
    return 0;
  }

  get hasProgress(): boolean {
    return this.phase === 'cracking' || this.phase === 'looting';
  }

  get statusLabel(): string {
    if (this.phase === 'cracking') return 'Cracking bank vault';
    if (this.phase === 'looting') return 'Collecting bank cash';
    if (this.pendingLoot > 0) return `Carrying $${this.pendingLoot.toLocaleString('en-US')} · lose police to bank it`;
    if (this.messageRemaining > 0) return this.message;
    return '';
  }

  getInteractionPrompt(position: THREE.Vector3, driving: boolean): BankInteractionPrompt | null {
    if (driving) return null;
    this.playerLocal.set(position.x - BANK_CENTER_X, 0, position.z - BANK_CENTER_Z);
    if (this.isInsideBank(position)) {
      if (this.isNear(this.playerLocal, 0, BANK_HALF_DEPTH - 1.8, EXIT_RADIUS_SQ)) {
        return { action: this.pendingLoot > 0 ? 'EXIT WITH CASH' : 'EXIT BANK', name: 'NEON CITY BANK' };
      }
      if (this.phase !== 'idle' || this.pendingLoot > 0) return null;
      if (!this.vaultOpen && this.isNear(this.playerLocal, 0, 0.7, VAULT_RADIUS_SQ)) {
        return { action: 'START VAULT TIMER', name: 'SECURE VAULT' };
      }
      if (this.vaultOpen && this.isNear(this.playerLocal, 0, -5, LOOT_RADIUS_SQ)) {
        return { action: 'GRAB CASH', name: 'VAULT CASH STACKS' };
      }
      return null;
    }
    if (this.pendingLoot > 0) return null;
    return this.isNear(this.playerLocal, 0, BANK_HALF_DEPTH + 3.1, ENTRY_RADIUS_SQ)
      ? { action: 'ENTER BANK', name: 'NEON CITY BANK' }
      : null;
  }

  handleKey(code: string, player: Player, position: THREE.Vector3, driving: boolean): boolean {
    if (code !== 'KeyE' || driving) return false;
    const prompt = this.getInteractionPrompt(position, false);
    if (!prompt) return false;

    if (prompt.action === 'ENTER BANK') {
      this.entryDoor.rotation.y = -1.35;
      player.setPosition(new THREE.Vector3(BANK_CENTER_X, 0, BANK_CENTER_Z + BANK_HALF_DEPTH - 1.4));
      this.audio.playMallChime();
    } else if (prompt.action === 'EXIT BANK' || prompt.action === 'EXIT WITH CASH') {
      if (this.pendingLoot === 0) this.resetVault();
      this.entryDoor.rotation.y = 0;
      player.setPosition(new THREE.Vector3(BANK_CENTER_X, 0, BANK_CENTER_Z + BANK_HALF_DEPTH + 3.2));
      this.audio.playMallChime();
    } else if (prompt.action === 'START VAULT TIMER') {
      this.phase = 'cracking';
      this.operationRemaining = CRACK_DURATION;
      this.message = '';
      this.messageRemaining = 0;
      this.audio.playImpact(2.8);
    } else if (prompt.action === 'GRAB CASH') {
      this.phase = 'looting';
      this.operationRemaining = LOOT_DURATION;
      this.message = '';
      this.messageRemaining = 0;
      this.audio.playImpact(2.2);
    }
    return true;
  }

  update(deltaTime: number, position: THREE.Vector3, wantedHeat: number, active = true): void {
    const dt = Math.min(deltaTime, 0.05);
    const inside = this.isInsideBank(position);
    const dx = position.x - BANK_CENTER_X;
    const dz = position.z - BANK_CENTER_Z;
    const distanceSq = dx * dx + dz * dz;
    this.exterior.visible = !inside && distanceSq < 230 * 230;
    this.interior.visible = inside;
    this.lootStacks.visible = this.vaultOpen;

    if (!active && (this.phase === 'cracking' || this.phase === 'looting')) {
      this.abortOperation('HEIST PAUSED · VAULT RESET');
    } else if (this.phase === 'cracking' || this.phase === 'looting') {
      const targetZ = this.phase === 'cracking' ? 0.7 : -5;
      const targetX = BANK_CENTER_X;
      const targetWorldZ = BANK_CENTER_Z + targetZ;
      if (!inside || (position.x - targetX) ** 2 + (position.z - targetWorldZ) ** 2 > 4.1 * 4.1) {
        this.abortOperation('HEIST INTERRUPTED · VAULT RESET');
      } else if (this.operationRemaining <= dt) {
        this.operationRemaining = 0;
        if (this.phase === 'cracking') this.finishCracking();
        else this.finishLooting();
      } else {
        this.operationRemaining -= dt;
      }
    }

    if (this.wasInside && !inside && this.pendingLoot === 0) this.resetVault();
    this.wasInside = inside;
    this.messageRemaining = Math.max(0, this.messageRemaining - dt);
    if (this.pendingLoot > 0 && !inside && wantedHeat <= 0.01) this.finishGetaway();
  }

  private finishCracking(): void {
    this.phase = 'idle';
    this.vaultOpen = true;
    this.vaultDoor.rotation.y = -1.38;
    this.vaultWheel.rotation.z = Math.PI / 3;
    this.reportCrime(22, this.bankPosition(), 'VAULT BREACH');
    this.audio.playMallChime();
    this.showMessage('VAULT OPEN · GET THE CASH');
  }

  private finishLooting(): void {
    this.phase = 'carrying';
    this.operationRemaining = 0;
    this.pendingLoot = LOOT_VALUE;
    this.reportCrime(78, this.bankPosition(), 'BANK ROBBERY');
    this.audio.playMallChime();
    this.showMessage('CASH GRABBED · GET OUT AND LOSE THE HEAT');
  }

  private finishGetaway(): void {
    const secured = this.pendingLoot;
    this.pendingLoot = 0;
    this.phase = 'idle';
    this.resetVault();
    this.awardCash(secured, 'CLEAN BANK GETAWAY');
    this.showMessage(`GETAWAY CLEAN · $${secured.toLocaleString('en-US')} BANKED`);
    this.audio.playMallChime();
  }

  private abortOperation(message: string): void {
    this.phase = 'idle';
    this.operationRemaining = 0;
    this.resetVault();
    this.showMessage(message);
  }

  private resetVault(): void {
    this.phase = 'idle';
    this.operationRemaining = 0;
    this.vaultOpen = false;
    this.vaultDoor.rotation.y = 0;
    this.vaultWheel.rotation.z = 0;
    this.lootStacks.visible = false;
  }

  private showMessage(message: string): void {
    this.message = message;
    this.messageRemaining = 4;
  }

  private isInsideBank(position: THREE.Vector3): boolean {
    return Math.abs(position.x - BANK_CENTER_X) < BANK_HALF_WIDTH - 0.3
      && Math.abs(position.z - BANK_CENTER_Z) < BANK_HALF_DEPTH - 0.4
      && position.y < 4;
  }

  private isNear(position: THREE.Vector3, x: number, z: number, radiusSq: number): boolean {
    const dx = position.x - x;
    const dz = position.z - z;
    return dx * dx + dz * dz <= radiusSq;
  }

  private bankPosition(): THREE.Vector3 {
    return new THREE.Vector3(BANK_CENTER_X, 0, BANK_CENTER_Z);
  }

  private addBankColliders(): void {
    const wall = 0.34;
    this.world.addStaticCollider(BANK_CENTER_X - BANK_HALF_WIDTH + wall / 2, BANK_CENTER_Z, wall / 2, BANK_HALF_DEPTH);
    this.world.addStaticCollider(BANK_CENTER_X + BANK_HALF_WIDTH - wall / 2, BANK_CENTER_Z, wall / 2, BANK_HALF_DEPTH);
    this.world.addStaticCollider(BANK_CENTER_X, BANK_CENTER_Z - BANK_HALF_DEPTH + wall / 2, BANK_HALF_WIDTH, wall / 2);
    const doorGap = 1.8;
    const sideWidth = BANK_HALF_WIDTH - doorGap;
    this.world.addStaticCollider(
      BANK_CENTER_X - (BANK_HALF_WIDTH + doorGap) / 2,
      BANK_CENTER_Z + BANK_HALF_DEPTH - wall / 2,
      sideWidth / 2,
      wall / 2,
    );
    this.world.addStaticCollider(
      BANK_CENTER_X + (BANK_HALF_WIDTH + doorGap) / 2,
      BANK_CENTER_Z + BANK_HALF_DEPTH - wall / 2,
      sideWidth / 2,
      wall / 2,
    );
  }

  private buildExterior(): void {
    this.addBox(this.exterior, BANK_STONE, -BANK_HALF_WIDTH + 0.18, 3.4, 0, 0.36, 6.8, BANK_HALF_DEPTH * 2);
    this.addBox(this.exterior, BANK_STONE, BANK_HALF_WIDTH - 0.18, 3.4, 0, 0.36, 6.8, BANK_HALF_DEPTH * 2);
    this.addBox(this.exterior, BANK_STONE, 0, 3.4, -BANK_HALF_DEPTH + 0.18, BANK_HALF_WIDTH * 2, 6.8, 0.36);
    this.addBox(this.exterior, BANK_STONE, -(BANK_HALF_WIDTH + 1.8) / 2, 3.4, BANK_HALF_DEPTH - 0.18, BANK_HALF_WIDTH - 1.8, 6.8, 0.36);
    this.addBox(this.exterior, BANK_STONE, (BANK_HALF_WIDTH + 1.8) / 2, 3.4, BANK_HALF_DEPTH - 0.18, BANK_HALF_WIDTH - 1.8, 6.8, 0.36);
    this.addBox(this.exterior, BANK_LIGHT_STONE, 0, 6.9, 0, BANK_HALF_WIDTH * 2 + 1.2, 0.35, BANK_HALF_DEPTH * 2 + 1.2);
    this.addBox(this.exterior, BANK_TRIM, 0, 6.4, BANK_HALF_DEPTH - 0.18, 24.5, 0.35, 0.42);
    for (const x of [-1.8, 1.8]) {
      this.addBox(this.exterior, BANK_LIGHT_STONE, x, 3.25, BANK_HALF_DEPTH + 0.06, 0.26, 6.5, 0.22);
    }
    for (const x of [-9.6, 9.6]) {
      this.addBox(this.exterior, BANK_LIGHT_STONE, x, 3.4, BANK_HALF_DEPTH + 0.14, 4.2, 6.8, 0.35);
      this.addBox(this.exterior, BANK_GLASS, x, 2.7, BANK_HALF_DEPTH + 0.34, 3.2, 2.6, 0.08);
      this.addBox(this.exterior, BANK_TRIM, x, 1.28, BANK_HALF_DEPTH + 0.4, 3.45, 0.14, 0.12);
      this.addBox(this.exterior, BANK_TRIM, x, 4.1, BANK_HALF_DEPTH + 0.4, 3.45, 0.14, 0.12);
    }
    for (const x of [-4.6, 4.6]) {
      this.addBox(this.exterior, BANK_TRIM, x, 2.9, BANK_HALF_DEPTH + 0.65, 0.5, 5.8, 0.5);
      this.addBox(this.exterior, BANK_GOLD, x, 6.15, BANK_HALF_DEPTH + 0.45, 0.9, 0.42, 0.65);
    }
    this.addBox(this.exterior, BANK_DARK, 0, 5.2, BANK_HALF_DEPTH + 0.4, 9.2, 1.2, 0.4);
    this.addBox(this.exterior, BANK_GOLD, 0, 5.25, BANK_HALF_DEPTH + 0.64, 7.8, 0.18, 0.08);
    const sign = new THREE.Mesh(SIGN_PLANE, BANK_SIGN_MATERIAL);
    sign.position.set(0, 5.2, BANK_HALF_DEPTH + 0.62);
    sign.scale.set(8.5, 0.72, 1);
    this.exterior.add(sign);
    this.entryDoor.position.set(-1.5, 0, BANK_HALF_DEPTH + 0.23);
    const doorPanel = new THREE.Mesh(BOX, BANK_TRIM);
    doorPanel.position.set(1.5, 1.55, 0);
    doorPanel.scale.set(2.9, 3.1, 0.16);
    this.entryDoor.add(doorPanel);
    const doorGlass = new THREE.Mesh(BOX, BANK_GLASS);
    doorGlass.position.set(1.5, 2.15, 0.1);
    doorGlass.scale.set(1.9, 1.4, 0.05);
    this.entryDoor.add(doorGlass);
    this.exterior.add(this.entryDoor);
    this.addBox(this.exterior, BANK_TRIM, 0, 0.18, BANK_HALF_DEPTH + 1.4, 8.6, 0.35, 3.1);
    this.addBox(this.exterior, BANK_LIGHT_STONE, 0, 0.38, BANK_HALF_DEPTH + 2.7, 8.6, 0.22, 0.35);
    const roofHeight = 7.08;
    this.addBox(this.exterior, BANK_LIGHT_STONE, 0, roofHeight + 0.52, -BANK_HALF_DEPTH + 0.3,
      BANK_HALF_WIDTH * 2 + 0.6, 1.04, 0.56);
    this.addBox(this.exterior, BANK_LIGHT_STONE, 0, roofHeight + 0.52, BANK_HALF_DEPTH - 0.3,
      BANK_HALF_WIDTH * 2 + 0.6, 1.04, 0.56);
    this.addBox(this.exterior, BANK_LIGHT_STONE, -BANK_HALF_WIDTH + 0.3, roofHeight + 0.52, 0,
      0.56, 1.04, BANK_HALF_DEPTH * 2 - 0.6);
    this.addBox(this.exterior, BANK_LIGHT_STONE, BANK_HALF_WIDTH - 0.3, roofHeight + 0.52, 0,
      0.56, 1.04, BANK_HALF_DEPTH * 2 - 0.6);
    this.addBox(this.exterior, BANK_DARK, 0, 7.55, -1.2, 9.2, 1.1, 7.6);
    this.addBox(this.exterior, BANK_GOLD, 0, 8.12, -1.2, 9.7, 0.18, 8.1);
    for (const [x, z] of [[-7.5, -4.8], [-3.8, -4.8], [3.8, -4.8], [7.5, -4.8]] as const) {
      this.addBox(this.exterior, BANK_DARK, x, 7.65, z, 2.1, 0.82, 1.6);
      this.addBox(this.exterior, BANK_TRIM, x, 8.08, z, 2.2, 0.12, 1.7);
    }
    this.flushBoxes(this.exterior);
  }

  private buildInterior(): void {
    this.addBox(this.interior, BANK_FLOOR, 0, -0.02, 0, BANK_HALF_WIDTH * 2 - 0.7, 0.15, BANK_HALF_DEPTH * 2 - 0.7);
    this.addBox(this.interior, BANK_LIGHT_STONE, -BANK_HALF_WIDTH + 0.15, 3.5, 0, 0.3, 7, BANK_HALF_DEPTH * 2);
    this.addBox(this.interior, BANK_LIGHT_STONE, BANK_HALF_WIDTH - 0.15, 3.5, 0, 0.3, 7, BANK_HALF_DEPTH * 2);
    this.addBox(this.interior, BANK_LIGHT_STONE, 0, 3.5, -BANK_HALF_DEPTH + 0.15, BANK_HALF_WIDTH * 2, 7, 0.3);
    this.addBox(this.interior, BANK_LIGHT_STONE, -6.9, 3.5, BANK_HALF_DEPTH - 0.15, BANK_HALF_WIDTH - 1.8, 7, 0.3);
    this.addBox(this.interior, BANK_LIGHT_STONE, 6.9, 3.5, BANK_HALF_DEPTH - 0.15, BANK_HALF_WIDTH - 1.8, 7, 0.3);
    this.addBox(this.interior, BANK_TRIM, 0, 6.7, -0.2, 22.8, 0.16, 18.8);

    for (const x of [-7, -2.6, 2.6, 7]) {
      this.addBox(this.interior, BANK_WOOD, x, 1.05, 4.1, 3.4, 1.7, 1.25);
      this.addBox(this.interior, BANK_TRIM, x, 1.98, 4.1, 3.5, 0.12, 1.3);
      this.addBox(this.interior, BANK_GLASS, x, 2.9, 3.36, 3.35, 1.45, 0.08);
      this.addBox(this.interior, BANK_DARK, x, 3.7, 2.7, 3.5, 0.13, 0.3);
    }
    for (const x of [-9, 9]) {
      const camera = new THREE.Mesh(SPHERE, BANK_DARK);
      camera.position.set(x, 5.6, 7.8);
      camera.scale.set(0.35, 0.23, 0.28);
      this.interior.add(camera);
      this.addBox(this.interior, BANK_GOLD, x, 2.5, -0.7, 0.5, 4.6, 0.55);
      this.addBox(this.interior, BANK_TRIM, x, 4.9, -0.7, 0.65, 0.3, 0.65);
    }

    this.addBox(this.interior, BANK_LIGHT_STONE, -6.9, 3.4, -1, BANK_HALF_WIDTH - 1.8, 6.8, 0.3);
    this.addBox(this.interior, BANK_LIGHT_STONE, 6.9, 3.4, -1, BANK_HALF_WIDTH - 1.8, 6.8, 0.3);
    this.vaultDoor.position.set(-1.7, 0, -1.13);
    const door = new THREE.Mesh(BOX, BANK_DARK);
    door.position.set(1.7, 2.3, 0);
    door.scale.set(3.2, 4.6, 0.48);
    this.vaultDoor.add(door);
    const innerRing = new THREE.Mesh(CYLINDER, BANK_GOLD);
    innerRing.position.set(1.7, 2.3, 0.31);
    innerRing.rotation.x = Math.PI / 2;
    innerRing.scale.set(1.15, 0.1, 1.15);
    this.vaultDoor.add(innerRing);
    this.vaultWheel.position.set(1.7, 2.3, 0.43);
    this.vaultWheel.rotation.x = Math.PI / 2;
    this.vaultWheel.scale.set(0.48, 0.12, 0.48);
    this.vaultDoor.add(this.vaultWheel);
    this.interior.add(this.vaultDoor);

    const lootGeometry = new THREE.InstancedMesh(BOX, BANK_CASH, 12);
    const cashBand = new THREE.InstancedMesh(BOX, BANK_CASH_BAND, 12);
    let index = 0;
    for (const x of [-3.6, -1.2, 1.2, 3.6]) {
      for (const z of [-7.3, -5.4, -3.5]) {
        this.reusableBox.position.set(x, 0.24 + (index % 2) * 0.08, z);
        this.reusableBox.scale.set(1.3, 0.32, 0.8);
        this.reusableBox.updateMatrix();
        lootGeometry.setMatrixAt(index, this.reusableBox.matrix);
        this.reusableBox.position.y += 0.18;
        this.reusableBox.scale.set(1.33, 0.035, 0.82);
        this.reusableBox.updateMatrix();
        cashBand.setMatrixAt(index, this.reusableBox.matrix);
        index++;
      }
    }

    lootGeometry.instanceMatrix.needsUpdate = true;
    cashBand.instanceMatrix.needsUpdate = true;
    this.lootStacks.add(lootGeometry, cashBand);
    this.interior.add(this.lootStacks);
    this.flushBoxes(this.interior);
  }

  private addBox(
    parent: THREE.Group,
    material: THREE.Material,
    x: number,
    y: number,
    z: number,
    width: number,
    height: number,
    depth: number,
  ): void {
    let materialBatches = this.boxBatches.get(parent);
    if (!materialBatches) {
      materialBatches = new Map();
      this.boxBatches.set(parent, materialBatches);
    }
    let transforms = materialBatches.get(material);
    if (!transforms) {
      transforms = [];
      materialBatches.set(material, transforms);
    }
    this.reusableBox.position.set(x, y, z);
    this.reusableBox.rotation.set(0, 0, 0);
    this.reusableBox.scale.set(width, height, depth);
    this.reusableBox.updateMatrix();
    transforms.push(this.reusableBox.matrix.clone());
  }

  private flushBoxes(parent: THREE.Group): void {
    const materialBatches = this.boxBatches.get(parent);
    if (!materialBatches) return;
    for (const [material, transforms] of materialBatches) {
      const instances = new THREE.InstancedMesh(BOX, material, transforms.length);
      for (let index = 0; index < transforms.length; index++) {
        instances.setMatrixAt(index, transforms[index]);
      }
      instances.instanceMatrix.needsUpdate = true;
      instances.castShadow = false;
      instances.receiveShadow = false;
      parent.add(instances);
    }
    this.boxBatches.delete(parent);
  }
}

function createBankStoneTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Bank facade texture could not be initialized.');
  context.fillStyle = '#d7d2c7';
  context.fillRect(0, 0, canvas.width, canvas.height);
  for (let row = 0; row < 4; row++) {
    const offset = row % 2 === 0 ? 0 : 64;
    for (let column = -1; column < 4; column++) {
      const shade = 204 + (row * 9 + column * 5 + 32) % 18;
      context.fillStyle = `rgb(${shade}, ${shade - 2}, ${shade - 8})`;
      context.fillRect(column * 128 + offset + 2, row * 64 + 2, 124, 60);
    }
  }
  context.strokeStyle = 'rgba(86, 79, 68, 0.34)';
  context.lineWidth = 3;
  for (let y = 0; y <= 256; y += 64) {
    context.beginPath();
    context.moveTo(0, y);
    context.lineTo(256, y);
    context.stroke();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(2, 2);
  return texture;
}

function createBankGlassTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Bank glass texture could not be initialized.');
  const gradient = context.createLinearGradient(0, 0, 128, 128);
  gradient.addColorStop(0, '#b7edf0');
  gradient.addColorStop(0.35, '#4b98a9');
  gradient.addColorStop(1, '#1e4b60');
  context.fillStyle = gradient;
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = 'rgba(231, 255, 255, 0.3)';
  context.beginPath();
  context.moveTo(0, 0);
  context.lineTo(54, 0);
  context.lineTo(20, 128);
  context.lineTo(0, 128);
  context.fill();
  context.fillStyle = 'rgba(20, 47, 60, 0.55)';
  context.fillRect(62, 0, 3, 128);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function createBankSignTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 96;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Bank sign texture could not be initialized.');
  context.fillStyle = '#182431';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = '#ffe3a0';
  context.font = 'bold 52px Arial, sans-serif';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText('NEON CITY BANK', canvas.width / 2, canvas.height / 2);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}
