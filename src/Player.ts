import * as THREE from 'three';
import { World } from './World';

type Streak = {
  mesh: THREE.Mesh;
  material: THREE.MeshBasicMaterial;
  offset: number;
};

type OutfitPiece = {
  mesh: THREE.Mesh;
  channel: 'base' | 'accent' | 'trim';
};

type OutfitPalette = {
  base: THREE.Material;
  accent: THREE.Material;
  trim: THREE.Material;
};

const playerShadowGeometry = new THREE.CircleGeometry(1, 12);
const playerShadowMaterial = new THREE.MeshBasicMaterial({
  color: 0x080c14,
  transparent: true,
  opacity: 0.34,
  depthWrite: false,
});

export class Player {
  readonly position = new THREE.Vector3(3, 0, 4);
  readonly root = new THREE.Group();
  stamina = 100;
  health = 100;
  armor = 0;
  isSprinting = false;
  isGrounded = true;
  isDriving = false;
  isSwimming = false;
  vipBoostRemaining = 0;
  neonRushRemaining = 0;
  turboKicksRemaining = 0;
  sprintRegenBoostRemaining = 0;

  private readonly keys = new Set<string>();
  private readonly world: World;
  private readonly blobShadow = new THREE.Mesh(playerShadowGeometry, playerShadowMaterial);
  private readonly arms: THREE.Group[] = [];
  private readonly legs: THREE.Group[] = [];
  private readonly streaks: Streak[] = [];
  private readonly outfitPieces: OutfitPiece[] = [];
  private outfitPalettes: OutfitPalette[] = [];
  private readonly machineGun = new THREE.Group();
  private readonly parachute = new THREE.Group();
  private readonly muzzlePoint = new THREE.Object3D();
  private readonly muzzleFlash = new THREE.Group();
  private readonly gunParentQuaternion = new THREE.Quaternion();
  private readonly localGunAim = new THREE.Vector3();
  private machineGunEquipped = false;
  private outfitStyleIndex = 0;
  private nameplate: THREE.Sprite | null = null;
  private readonly vipAura = new THREE.Mesh(
    new THREE.TorusGeometry(0.72, 0.035, 5, 28),
    new THREE.MeshBasicMaterial({ color: 0xffd66e, transparent: true, opacity: 0.58, depthWrite: false }),
  );
  private velocityY = 0;
  private gaitTime = 0;
  private jumpQueued = false;
  private speed = 0;
  private punchTimer = 0;
  private punchSide = 0;
  private healthRegenerationDelay = 0;
  private damageFlashTimer = 0;
  private restRemaining = 0;
  private rideLocked = false;
  private cinematic = false;
  private parachuting = false;

  constructor(world: World) {
    this.world = world;
    this.createCharacter();
    this.createMachineGun();
    this.createParachute();
    this.root.position.copy(this.position);
    world.scene.add(this.root);
    this.blobShadow.rotation.x = -Math.PI / 2;
    this.blobShadow.scale.set(0.58, 0.86, 1);
    this.blobShadow.renderOrder = -1;
    world.scene.add(this.blobShadow);

    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.clearKeys);
  }

  update(deltaTime: number, cameraYaw: number, active: boolean): void {
    const dt = Math.min(deltaTime, 0.04);
    this.damageFlashTimer = Math.max(0, this.damageFlashTimer - dt);
    this.healthRegenerationDelay = Math.max(0, this.healthRegenerationDelay - dt);
    if (this.healthRegenerationDelay === 0 && this.health < 100) {
      this.health = Math.min(100, this.health + dt * 7);
    }
    this.vipBoostRemaining = Math.max(0, this.vipBoostRemaining - dt);
    this.neonRushRemaining = Math.max(0, this.neonRushRemaining - dt);
    this.turboKicksRemaining = Math.max(0, this.turboKicksRemaining - dt);
    this.sprintRegenBoostRemaining = Math.max(0, this.sprintRegenBoostRemaining - dt);
    this.punchTimer = Math.max(0, this.punchTimer - dt);
    if (this.isDriving) {
      this.isSwimming = false;
      this.machineGun.visible = false;
      this.isSprinting = false;
      this.jumpQueued = false;
      this.vipAura.visible = false;
      this.blobShadow.visible = false;
      return;
    }
    if (this.rideLocked) {
      this.isSwimming = false;
      this.machineGun.visible = false;
      this.isSprinting = false;
      this.isGrounded = false;
      this.jumpQueued = false;
      this.speed = 0;
      this.vipAura.visible = false;
      this.blobShadow.visible = false;
      this.root.position.copy(this.position);
      return;
    }
    if (this.cinematic) {
      this.isSwimming = false;
      this.machineGun.visible = false;
      this.isSprinting = false;
      this.jumpQueued = false;
      this.blobShadow.position.set(this.position.x, this.position.y + 0.025, this.position.z);
      this.blobShadow.visible = true;
      this.root.position.copy(this.position);
      return;
    }
    this.machineGun.visible = this.machineGunEquipped;
    this.isSwimming = this.world.isInCoastalWater(this.position);

    if (this.restRemaining > 0) {
      this.restRemaining = Math.max(0, this.restRemaining - dt);
      this.speed = THREE.MathUtils.damp(this.speed, 0, 12, dt);
      this.isSprinting = false;
      this.jumpQueued = false;
      this.vipAura.visible = this.vipBoostRemaining > 0;
      this.blobShadow.position.set(this.position.x, this.position.y + 0.025, this.position.z);
      this.blobShadow.visible = this.isGrounded;
      this.root.position.copy(this.position);
      this.root.rotation.y = cameraYaw;
      this.arms[0].rotation.x = -0.55;
      this.arms[1].rotation.x = -0.55;
      this.arms[0].rotation.z = 0;
      this.arms[1].rotation.z = 0;
      this.legs[0].rotation.x = -0.9;
      this.legs[1].rotation.x = -0.9;
      if (this.restRemaining === 0) {
        this.resetLimbPose();
      }
      if (this.machineGunEquipped) this.poseMachineGun();
      return;
    }

    this.vipAura.visible = this.vipBoostRemaining > 0;
    this.vipAura.scale.setScalar(1 + Math.sin(this.vipBoostRemaining * 7) * 0.08);
    const forwardInput = Number(active && this.keys.has('KeyW')) - Number(active && this.keys.has('KeyS'));
    const rightInput = Number(active && this.keys.has('KeyD')) - Number(active && this.keys.has('KeyA'));
    const inputLength = Math.hypot(forwardInput, rightInput);
    const normalizedForward = inputLength > 0 ? forwardInput / inputLength : 0;
    const normalizedRight = inputLength > 0 ? rightInput / inputLength : 0;

    const forwardX = Math.sin(cameraYaw);
    const forwardZ = -Math.cos(cameraYaw);
    const rightX = Math.cos(cameraYaw);
    const rightZ = Math.sin(cameraYaw);
    const directionX = forwardX * normalizedForward + rightX * normalizedRight;
    const directionZ = forwardZ * normalizedForward + rightZ * normalizedRight;

    this.isSprinting = active
      && inputLength > 0
      && (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight'))
      && this.stamina > 0;
    if (this.isSprinting) this.stamina = Math.max(0, this.stamina - 27 * dt);
    else {
      const regenRate = this.sprintRegenBoostRemaining > 0 ? 34 : 16;
      this.stamina = Math.min(100, this.stamina + regenRate * dt);
    }

    const vipBoosted = this.vipBoostRemaining > 0;
    const neonBoosted = this.neonRushRemaining > 0;
    const sprintSpeed = this.isSwimming ? 3.4 : Math.max(
      9.2,
      vipBoosted ? 12.2 : 0,
      this.turboKicksRemaining > 0 ? 10.8 : 0,
      neonBoosted ? 13.2 : 0,
    );
    const targetSpeed = inputLength > 0
      ? this.isSprinting
        ? sprintSpeed
        : this.isSwimming ? 2.4 : neonBoosted ? 7.1 : vipBoosted ? 6.4 : 5.2
      : 0;
    this.speed = THREE.MathUtils.damp(this.speed, targetSpeed, 11, dt);
    this.world.resolveMovement(
      this.position,
      directionX * this.speed * dt,
      directionZ * this.speed * dt,
      0.48,
    );

    if (active && this.jumpQueued && this.isGrounded && !this.isSwimming) {
      this.velocityY = this.turboKicksRemaining > 0 ? 9.2 : 7.6;
      this.isGrounded = false;
    }
    this.jumpQueued = false;

    this.velocityY = this.parachuting
      ? Math.max(-2.4, this.velocityY - 2.8 * dt)
      : this.velocityY - 19 * dt;
    this.position.y += this.velocityY * dt;
    const mallFloor = this.world.getPlayerFloorHeight(this.position, this.position.y + 0.16);
    if (mallFloor !== null && this.position.y <= mallFloor && this.velocityY <= 0) {
      this.position.y = mallFloor;
      this.velocityY = 0;
      this.isGrounded = true;
      this.parachuting = false;
      this.parachute.visible = false;
    } else if (this.position.y <= 0) {
      this.position.y = 0;
      this.velocityY = 0;
      this.isGrounded = true;
      this.parachuting = false;
      this.parachute.visible = false;
    }

    this.root.position.copy(this.position);
    this.parachute.visible = this.parachuting;
    this.parachute.position.y = 4.25 + Math.sin(this.position.y * 0.08) * 0.12;
    this.blobShadow.position.set(this.position.x, this.position.y + 0.025, this.position.z);
    this.blobShadow.visible = this.isGrounded;
    const isMoving = this.speed > 0.25;
    if (inputLength > 0) this.root.rotation.y = Math.atan2(-directionX, -directionZ);

    this.gaitTime += dt * (this.isSprinting ? 13 : 9) * Math.min(this.speed / 5.2, 1.5);
    const swing = isMoving && this.isGrounded ? Math.sin(this.gaitTime) * (this.isSprinting ? 0.82 : 0.57) : 0;
    this.arms[0].rotation.x = swing;
    this.arms[1].rotation.x = -swing;
    this.arms[0].rotation.z = 0;
    this.arms[1].rotation.z = 0;
    this.legs[0].rotation.x = -swing * 0.86;
    this.legs[1].rotation.x = swing * 0.86;
    if (this.punchTimer > 0) {
      const progress = 1 - this.punchTimer / 0.3;
      const reach = Math.sin(progress * Math.PI);
      this.arms[this.punchSide].rotation.x = 0.12 + reach * 1.48;
      this.arms[this.punchSide].rotation.z = (this.punchSide === 0 ? -1 : 1) * reach * 0.22;
    }
    if (this.machineGunEquipped) this.poseMachineGun();
    this.root.position.y += isMoving && this.isGrounded ? Math.abs(Math.sin(this.gaitTime * 2)) * 0.035 : 0;

    this.updateStreaks(dt);
  }

  dispose(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.clearKeys);
    this.world.scene.remove(this.blobShadow);
  }

  enterVehicle(
    vehicleRoot: THREE.Object3D,
    onBike = false,
    seatPosition?: THREE.Vector3,
    driverScale?: number,
  ): void {
    if (this.rideLocked) return;
    this.keys.clear();
    this.isDriving = true;
    this.machineGun.visible = false;
    this.root.visible = true;
    vehicleRoot.attach(this.root);
    if (seatPosition) this.root.position.copy(seatPosition);
    else this.root.position.set(onBike ? 0 : -0.43, onBike ? 0.5 : 0.25, onBike ? 0.1 : -0.28);
    this.root.rotation.set(0, 0, 0);
    this.root.scale.setScalar(driverScale ?? (onBike ? 0.74 : 0.5));
    this.vipAura.visible = false;
    if (this.nameplate) this.nameplate.visible = false;
    for (const streak of this.streaks) streak.mesh.visible = false;
    this.resetLimbPose();
    for (const arm of this.arms) arm.rotation.set(onBike ? 1.15 : 1.08, 0, 0);
    for (const leg of this.legs) leg.rotation.x = onBike ? 0.78 : 1.2;
  }

  exitVehicle(position: THREE.Vector3, yaw: number, launched = false): void {
    this.world.scene.attach(this.root);
    this.root.position.copy(position);
    this.root.rotation.set(0, yaw, 0);
    this.root.scale.setScalar(1);
    this.position.copy(position);
    this.velocityY = launched ? 5.8 : 0;
    this.isGrounded = !launched;
    this.isDriving = false;
    this.isSwimming = this.world.isInCoastalWater(position);
    this.rideLocked = false;
    this.root.visible = true;
    this.machineGun.visible = this.machineGunEquipped;
    this.keys.clear();
    if (this.nameplate) this.nameplate.visible = true;
    this.resetLimbPose();
  }

  updateNameplate(elapsed: number): void {
    if (this.nameplate) this.nameplate.position.y = 2.45 + Math.sin(elapsed * 1.7) * 0.055;
  }

  grantVipBoost(duration: number): void {
    this.vipBoostRemaining = Math.max(this.vipBoostRemaining, duration);
  }

  grantNeonRush(duration: number): void {
    this.neonRushRemaining = Math.max(this.neonRushRemaining, duration);
  }

  grantTurboKicks(duration: number): void {
    this.turboKicksRemaining = Math.max(this.turboKicksRemaining, duration);
  }

  grantSprintRegenBoost(duration: number): void {
    this.sprintRegenBoostRemaining = Math.max(this.sprintRegenBoostRemaining, duration);
  }

  rest(): void {
    if (this.isDriving) return;
    this.stamina = 100;
    this.restRemaining = 1.6;
  }

  punch(): void {
    if (this.isDriving || this.punchTimer > 0.06) return;
    this.punchSide = 1 - this.punchSide;
    this.punchTimer = 0.3;
  }

  get hasMachineGun(): boolean {
    return this.machineGunEquipped;
  }

  setMachineGunEquipped(equipped: boolean): void {
    this.machineGunEquipped = equipped;
    this.machineGun.visible = equipped && !this.isDriving;
    if (!equipped) this.muzzleFlash.visible = false;
  }

  toggleMachineGun(): boolean {
    this.setMachineGunEquipped(!this.machineGunEquipped);
    return this.machineGunEquipped;
  }

  takeDamage(amount: number): void {
    if (amount <= 0 || this.health <= 0) return;
    const absorbed = Math.min(this.armor, amount);
    this.armor -= absorbed;
    this.health = Math.max(0, this.health - (amount - absorbed));
    this.healthRegenerationDelay = 6;
    this.damageFlashTimer = 0.24;
  }

  restoreHealth(amount: number): number {
    if (amount <= 0 || this.health >= 100) return 0;
    const previousHealth = this.health;
    this.health = Math.min(100, this.health + amount);
    this.healthRegenerationDelay = 0;
    return this.health - previousHealth;
  }

  restoreArmor(amount: number): number {
    if (amount <= 0 || this.armor >= 100) return 0;
    const previousArmor = this.armor;
    this.armor = Math.min(100, this.armor + amount);
    return this.armor - previousArmor;
  }

  get damageFlashOpacity(): number {
    return this.damageFlashTimer > 0 ? Math.min(0.42, 0.12 + this.damageFlashTimer * 1.2) : 0;
  }

  aimMachineGun(direction: THREE.Vector3): void {
    this.root.getWorldQuaternion(this.gunParentQuaternion).invert();
    this.localGunAim.copy(direction).applyQuaternion(this.gunParentQuaternion);
    this.machineGun.rotation.set(
      Math.atan2(this.localGunAim.y, Math.hypot(this.localGunAim.x, this.localGunAim.z)),
      Math.atan2(-this.localGunAim.x, -this.localGunAim.z),
      0,
    );
  }

  getGunMuzzlePosition(target: THREE.Vector3): THREE.Vector3 {
    return this.muzzlePoint.getWorldPosition(target);
  }

  showMuzzleFlash(visible: boolean): void {
    this.muzzleFlash.visible = visible && this.machineGunEquipped && !this.isDriving;
  }

  cycleOutfit(): number {
    this.outfitStyleIndex = (this.outfitStyleIndex + 1) % this.outfitPalettes.length;
    const palette = this.outfitPalettes[this.outfitStyleIndex];
    for (const piece of this.outfitPieces) piece.mesh.material = palette[piece.channel];
    return this.outfitStyleIndex;
  }

  setPosition(position: THREE.Vector3): void {
    this.position.copy(position);
    this.root.position.copy(position);
    this.velocityY = 0;
    this.isGrounded = true;
    this.parachuting = false;
    this.parachute.visible = false;
  }

  deployParachute(): void {
    if (this.isDriving || this.position.y <= 0) return;
    this.parachuting = true;
    this.velocityY = Math.min(0, this.velocityY);
    this.parachute.visible = true;
  }

  get isCinematic(): boolean {
    return this.cinematic;
  }

  beginCinematic(): void {
    if (this.isDriving || this.rideLocked) return;
    this.keys.clear();
    this.cinematic = true;
    this.speed = 0;
    this.isSprinting = false;
    this.isGrounded = true;
    this.machineGun.visible = false;
    this.blobShadow.visible = true;
    this.resetLimbPose();
  }

  setCinematicPose(
    position: THREE.Vector3,
    yaw: number,
    action: 'dribble' | 'pass' | 'shoot' | 'celebrate',
    time: number,
  ): void {
    if (!this.cinematic) return;
    this.position.copy(position);
    this.root.position.copy(position);
    this.root.rotation.set(0, yaw, 0);
    this.blobShadow.position.set(position.x, position.y + 0.025, position.z);
    this.blobShadow.visible = true;
    const rhythm = Math.sin(time * 10);
    this.resetLimbPose();
    if (action === 'dribble') {
      this.arms[0].rotation.set(-0.2, 0, -0.28);
      this.arms[1].rotation.set(0.35 + Math.max(0, rhythm) * 0.35, 0, 0.28);
      this.legs[0].rotation.x = rhythm * 0.35;
      this.legs[1].rotation.x = -rhythm * 0.35;
    } else if (action === 'pass') {
      this.arms[0].rotation.set(-0.9, 0, -0.48);
      this.arms[1].rotation.set(-0.55, 0, 0.42);
      this.legs[0].rotation.x = -0.22;
      this.legs[1].rotation.x = 0.22;
    } else if (action === 'shoot') {
      this.arms[0].rotation.set(-1.85, 0, -0.25);
      this.arms[1].rotation.set(-0.85, 0, 0.28);
      this.legs[0].rotation.x = -0.18;
      this.legs[1].rotation.x = 0.18;
    } else {
      this.arms[0].rotation.set(-2.05, 0, -0.72);
      this.arms[1].rotation.set(-2.05, 0, 0.72);
      this.legs[0].rotation.x = Math.sin(time * 7) * 0.14;
      this.legs[1].rotation.x = -this.legs[0].rotation.x;
    }
  }

  finishCinematic(): void {
    this.cinematic = false;
    this.keys.clear();
    this.velocityY = 0;
    this.speed = 0;
    this.isGrounded = true;
    this.root.position.copy(this.position);
    this.root.rotation.x = 0;
    this.root.rotation.z = 0;
    this.machineGun.visible = this.machineGunEquipped;
    this.blobShadow.position.set(this.position.x, this.position.y + 0.025, this.position.z);
    this.blobShadow.visible = true;
    this.resetLimbPose();
  }

  beginRide(position: THREE.Vector3, yaw: number, hideCharacter = false): void {
    if (this.isDriving) return;
    this.keys.clear();
    this.rideLocked = true;
    this.root.visible = !hideCharacter;
    this.velocityY = 0;
    this.position.copy(position);
    this.root.position.copy(position);
    this.root.rotation.set(0, yaw, 0);
    this.isGrounded = false;
  }

  moveOnRide(position: THREE.Vector3, yaw: number): void {
    if (!this.rideLocked) return;
    this.position.copy(position);
    this.root.position.copy(position);
    this.root.rotation.set(0, yaw, 0);
  }

  finishRide(position: THREE.Vector3, yaw: number, boostDuration = 0): void {
    this.rideLocked = false;
    this.root.visible = true;
    this.position.copy(position);
    this.root.position.copy(position);
    this.root.rotation.set(0, yaw, 0);
    this.velocityY = 0;
    this.isGrounded = true;
    this.keys.clear();
    this.machineGun.visible = this.machineGunEquipped;
    this.blobShadow.position.set(position.x, position.y + 0.025, position.z);
    this.blobShadow.visible = true;
    if (boostDuration > 0) this.grantTurboKicks(boostDuration);
  }

  private createCharacter(): void {
    const navy = new THREE.MeshLambertMaterial({ color: 0x183248 });
    const blue = new THREE.MeshLambertMaterial({ color: 0x287a96 });
    const trim = new THREE.MeshLambertMaterial({ color: 0x51d5d0 });
    const pants = new THREE.MeshLambertMaterial({ color: 0x263346 });
    const skin = new THREE.MeshLambertMaterial({ color: 0xd8a27e });
    const hair = new THREE.MeshLambertMaterial({ color: 0x292a30 });
    const shoes = new THREE.MeshLambertMaterial({ color: 0xe9e9df });
    const dark = new THREE.MeshLambertMaterial({ color: 0x18202b });
    const burgundy = new THREE.MeshLambertMaterial({ color: 0x612d54 });
    const rose = new THREE.MeshLambertMaterial({ color: 0xd55b9e });
    const roseGold = new THREE.MeshLambertMaterial({ color: 0xf2bc73 });
    const charcoal = new THREE.MeshLambertMaterial({ color: 0x242a36 });
    const violet = new THREE.MeshLambertMaterial({ color: 0x6454a0 });
    const silver = new THREE.MeshLambertMaterial({ color: 0xc3e6ee });
    this.outfitPalettes = [
      { base: navy, accent: blue, trim },
      { base: burgundy, accent: rose, trim: roseGold },
      { base: charcoal, accent: violet, trim: silver },
    ];

    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.75, 0.43), navy);
    torso.position.y = 1.19;
    torso.castShadow = true;
    this.root.add(torso);
    this.outfitPieces.push({ mesh: torso, channel: 'base' });

    const frontPanel = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.58, 0.035), blue);
    frontPanel.position.set(0, 1.19, -0.233);
    this.root.add(frontPanel);
    this.outfitPieces.push({ mesh: frontPanel, channel: 'accent' });
    const zipper = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.53, 0.035), trim);
    zipper.position.set(0, 1.19, -0.255);
    this.root.add(zipper);
    this.outfitPieces.push({ mesh: zipper, channel: 'trim' });

    const collar = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.14, 0.35), blue);
    collar.position.set(0, 1.6, -0.055);
    this.root.add(collar);
    this.outfitPieces.push({ mesh: collar, channel: 'accent' });

    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.13, 0.19, 8), skin);
    neck.position.y = 1.62;
    this.root.add(neck);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.285, 14, 12), skin);
    head.position.y = 1.86;
    head.castShadow = true;
    this.root.add(head);

    const hairCap = new THREE.Mesh(new THREE.SphereGeometry(0.29, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.45), hair);
    hairCap.position.set(0, 1.93, 0.015);
    this.root.add(hairCap);

    const glasses = new THREE.Group();
    const lensGeometry = new THREE.BoxGeometry(0.16, 0.09, 0.035);
    for (const side of [-1, 1]) {
      const lens = new THREE.Mesh(lensGeometry, dark);
      lens.position.set(side * 0.095, 0, 0);
      glasses.add(lens);
    }

    const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.025, 0.04), dark);
    glasses.add(bridge);
    glasses.position.set(0, 1.88, -0.264);
    this.root.add(glasses);

    for (const side of [-1, 1]) {
      const arm = new THREE.Group();
      arm.position.set(side * 0.48, 1.46, 0);
      const sleeve = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.57, 0.27), blue);
      sleeve.position.y = -0.3;
      sleeve.castShadow = true;
      arm.add(sleeve);
      this.outfitPieces.push({ mesh: sleeve, channel: 'accent' });
      const cuff = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.09, 0.28), trim);
      cuff.position.y = -0.57;
      arm.add(cuff);
      this.outfitPieces.push({ mesh: cuff, channel: 'trim' });
      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.115, 8, 7), skin);
      hand.position.y = -0.68;
      arm.add(hand);
      this.root.add(arm);
      this.arms.push(arm);
    }

    for (const side of [-1, 1]) {
      const leg = new THREE.Group();
      leg.position.set(side * 0.205, 0.79, 0);
      const trouser = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.67, 0.31), pants);
      trouser.position.y = -0.32;
      trouser.castShadow = true;
      leg.add(trouser);
      const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.16, 0.47), shoes);
      shoe.position.set(0, -0.68, -0.09);
      shoe.castShadow = true;
      leg.add(shoe);
      const sole = new THREE.Mesh(new THREE.BoxGeometry(0.325, 0.035, 0.475), trim);
      sole.position.set(0, -0.765, -0.09);
      leg.add(sole);
      this.root.add(leg);
      this.legs.push(leg);
    }

    this.nameplate = this.createNameplate();
    this.nameplate.position.set(0, 2.45, 0);
    this.root.add(this.nameplate);
    this.vipAura.rotation.x = Math.PI / 2;
    this.vipAura.position.y = 0.06;
    this.vipAura.visible = false;
    this.root.add(this.vipAura);

    for (const offset of [1.1, 1.8, 2.5]) {
      const material = new THREE.MeshBasicMaterial({
        color: 0x64e4ee,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.035, 1.1), material);
      mesh.position.set(0, 0.19, offset);
      mesh.renderOrder = 2;
      this.root.add(mesh);
      this.streaks.push({ mesh, material, offset });
    }
  }

  private createMachineGun(): void {
    const bodyMaterial = new THREE.MeshLambertMaterial({ color: 0x202b36 });
    const barrelMaterial = new THREE.MeshLambertMaterial({ color: 0x414b52 });
    const accentMaterial = new THREE.MeshLambertMaterial({ color: 0x42c8c0 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.17, 0.42), bodyMaterial);
    body.position.set(0, 0, -0.15);
    this.machineGun.add(body);

    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 0.46, 7), barrelMaterial);
    barrel.rotation.x = -Math.PI / 2;
    barrel.position.set(0, 0.015, -0.52);
    this.machineGun.add(barrel);

    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.2, 0.1), bodyMaterial);
    grip.position.set(0.22, -0.14, -0.22);
    grip.rotation.x = -0.18;
    this.machineGun.add(grip);

    const foregrip = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.16, 0.11), bodyMaterial);
    foregrip.position.set(-0.18, -0.1, -0.3);
    this.machineGun.add(foregrip);

    const magazine = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.19, 0.13), bodyMaterial);
    magazine.position.set(0, -0.16, -0.2);
    this.machineGun.add(magazine);

    const sight = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.055, 0.11), accentMaterial);
    sight.position.set(0, 0.11, -0.2);
    this.machineGun.add(sight);

    this.muzzlePoint.position.set(0, 0.015, -0.77);
    this.machineGun.add(this.muzzlePoint);
    const flash = new THREE.Mesh(
      new THREE.ConeGeometry(0.095, 0.24, 5),
      new THREE.MeshBasicMaterial({ color: 0xffc857, toneMapped: false }),
    );
    flash.rotation.x = -Math.PI / 2;
    flash.position.z = -0.87;
    const flashCore = new THREE.Mesh(
      new THREE.SphereGeometry(0.065, 6, 5),
      new THREE.MeshBasicMaterial({ color: 0xfff0ac, toneMapped: false }),
    );
    flashCore.position.z = -0.78;
    this.muzzleFlash.add(flash, flashCore);
    this.muzzleFlash.visible = false;
    this.machineGun.add(this.muzzleFlash);
    this.machineGun.position.set(0.04, 1.4, -0.36);
    this.machineGun.visible = this.machineGunEquipped;
    this.root.add(this.machineGun);
  }

  private createParachute(): void {
    const canopy = new THREE.Mesh(
      new THREE.SphereGeometry(2.1, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2),
      new THREE.MeshStandardMaterial({
        color: 0xf0f6ee,
        roughness: 0.72,
        side: THREE.DoubleSide,
      }),
    );
    canopy.position.y = 1.8;
    this.parachute.add(canopy);
    const cordMaterial = new THREE.LineBasicMaterial({ color: 0x263d4a });
    for (const x of [-1.25, 1.25]) {
      for (const z of [-1.25, 1.25]) {
        const cord = new THREE.Line(
          new THREE.BufferGeometry().setFromPoints([
            new THREE.Vector3(x, 1.8, z),
            new THREE.Vector3(x * 0.16, 0.72, 0),
          ]),
          cordMaterial,
        );
        this.parachute.add(cord);
      }
    }
    this.parachute.visible = false;
    this.root.add(this.parachute);
  }

  private poseMachineGun(): void {
    this.arms[0].rotation.set(1.15, 0, 0.8);
    this.arms[1].rotation.set(1.15, 0, -0.8);
  }

  private resetLimbPose(): void {
    for (const arm of this.arms) arm.rotation.set(0, 0, 0);
    for (const leg of this.legs) leg.rotation.set(0, 0, 0);
  }

  private createNameplate(): THREE.Sprite {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 160;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Unable to create the VANCE nameplate canvas.');
    context.fillStyle = 'rgba(17, 40, 58, 0.82)';
    context.beginPath();
    context.roundRect(16, 14, 480, 132, 38);
    context.fill();
    context.strokeStyle = '#7ce5dc';
    context.lineWidth = 5;
    context.stroke();
    context.font = '800 82px Arial, sans-serif';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillStyle = '#f6ffff';
    context.fillText('VANCE', 256, 83);

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false }));
    sprite.scale.set(1.55, 0.49, 1);
    return sprite;
  }

  private updateStreaks(deltaTime: number): void {
    const targetOpacity = this.isSprinting ? 0.56 : 0;
    for (const streak of this.streaks) {
      streak.material.opacity = THREE.MathUtils.damp(streak.material.opacity, targetOpacity, 12, deltaTime);
      streak.mesh.position.z = streak.offset + Math.sin(this.gaitTime * 2 + streak.offset) * 0.12;
      streak.mesh.visible = streak.material.opacity > 0.015;
    }
  }

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (event.code === 'Space') {
      event.preventDefault();
      if (!event.repeat) this.jumpQueued = true;
    }
    if (event.code.startsWith('Arrow')) event.preventDefault();
    this.keys.add(event.code);
  };

  private readonly onKeyUp = (event: KeyboardEvent): void => {
    this.keys.delete(event.code);
  };

  private readonly clearKeys = (): void => {
    this.keys.clear();
    this.jumpQueued = false;
  };
}
