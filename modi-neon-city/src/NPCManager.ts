import * as THREE from 'three';
import { Audio } from './Audio';
import { ADVAI_BEGGAR_SPAWNS, BeggarCrowd } from './BeggarCrowd';
import { CharacterMesh } from './CharacterMesh';
import { CombatEffects } from './CombatEffects';
import {
  MALL_CENTER_X,
  MALL_CENTER_Z,
  MALL_FLOOR_HEIGHT,
  MALL_HALF_EXTENT,
  MALL_RAMP_END_X,
  MALL_RAMP_START_X,
} from './MallLayout';
import { Player } from './Player';
import { TrafficManager } from './TrafficManager';
import { Vehicle } from './Vehicle';
import { World } from './World';

type PatrolPlan = {
  axis: 'x' | 'z';
  line: number;
  along: number;
  low: number;
  high: number;
  direction: number;
  speed: number;
};

type SquadMember = {
  character: CharacterMesh;
  plan: PatrolPlan;
  recruited: boolean;
  waveTimer: number;
  formation: THREE.Vector2;
  danceOnSpot: boolean;
};

type Pedestrian = {
  character: CharacterMesh;
  plan: PatrolPlan;
  panicTimer: number;
  panicDirection: THREE.Vector3;
  floorY: number;
  kind: 'street' | 'mall' | 'club';
  dancing: boolean;
  hits: number;
  dead: boolean;
  knockback: THREE.Vector3;
  knockbackTimer: number;
  knockoutTimer: number;
  respawnTimer: number;
  verticalVelocity: number;
  spinVelocity: number;
  vehicleHitCooldown: number;
};

type CashDrop = {
  sprite: THREE.Sprite;
  material: THREE.SpriteMaterial;
  amount: number;
  life: number;
};

export type NPCInteractionPrompt = {
  key: 'E' | 'F' | 'T';
  action: string;
  name: string;
};

export type SquadMissionTarget = {
  name: string;
  position: THREE.Vector3;
  recruited: boolean;
  boarded: boolean;
};

const ROAD_CENTERS = [-280, -240, -200, -160, -120, -80, -40, 0, 40, 80, 120, 160, 200, 240, 280];
const WALKWAY_OFFSET = 7.86;
const SQUAD_RANGE = 4.5;
const VIP_RANGE = 5.2;
const PEDESTRIAN_COLORS = [
  [0x4f7c91, 0xe9b756],
  [0x9b6557, 0xf0d4b8],
  [0x6a8b63, 0xead8a8],
  [0x685e95, 0xe2a878],
  [0x3c7581, 0xd3c58d],
  [0x9a607d, 0xd3a675],
  [0x354c82, 0xe89c66],
  [0x84633e, 0xd8d1bd],
  [0x62527b, 0xf0bc77],
  [0x467c73, 0xd9b7a3],
  [0x8b4857, 0x9bd1db],
  [0x48515d, 0xe5ca84],
];
const CASH_VALUES = [25, 50, 75, 100];

const displayCar = {
  bodyGeometry: new THREE.BoxGeometry(2.05, 0.56, 4.3),
  roofGeometry: new THREE.BoxGeometry(1.48, 0.38, 1.95),
  wheelGeometry: new THREE.CylinderGeometry(0.35, 0.35, 0.23, 10),
  trimGeometry: new THREE.BoxGeometry(0.055, 0.065, 2.7),
  bodyMaterial: new THREE.MeshStandardMaterial({ color: 0x221b36, metalness: 0.48, roughness: 0.3 }),
  roofMaterial: new THREE.MeshStandardMaterial({ color: 0x34284c, metalness: 0.46, roughness: 0.3 }),
  glassMaterial: new THREE.MeshStandardMaterial({ color: 0x0d2937, metalness: 0.3, roughness: 0.25 }),
  tireMaterial: new THREE.MeshStandardMaterial({ color: 0x20262d, roughness: 0.9 }),
  neonMaterial: new THREE.MeshStandardMaterial({ color: 0x71f4ec, emissive: 0x18a7ac, emissiveIntensity: 1.15 }),
  goldMaterial: new THREE.MeshStandardMaterial({ color: 0xffd26b, emissive: 0x8c5412, emissiveIntensity: 0.38, metalness: 0.66 }),
};

const DIALOGUE_LINES = [
  'Quiet confidence. Loud engines.',
  'Every city has a rhythm. Find yours.',
  'Make the ordinary look intentional.',
  'A little boldness goes a long way.',
  'Stay sharp. Leave a good story behind.',
];

export class NPCManager {
  readonly squad: SquadMember[] = [];
  readonly pedestrians: Pedestrian[] = [];
  readonly srikar: CharacterMesh;
  dialogueOpen = false;
  dialogueLine = '';
  cashTotal = 0;
  cashToast = '';
  wantedStars = 0;

  private readonly world: World;
  private readonly audio: Audio;
  private readonly vipCar: THREE.Group;
  private readonly beggars: BeggarCrowd;
  private readonly combatEffects: CombatEffects;
  private readonly followOffset = new THREE.Vector3();
  private readonly targetPosition = new THREE.Vector3();
  private readonly moveDirection = new THREE.Vector3();
  private readonly threatRelative = new THREE.Vector3();
  private readonly threatForward = new THREE.Vector3();
  private readonly threatRight = new THREE.Vector3();
  private readonly upAxis = new THREE.Vector3(0, 1, 0);
  private readonly punchForward = new THREE.Vector3();
  private readonly punchRelative = new THREE.Vector3();
  private readonly hitVehicleForward = new THREE.Vector3();
  private readonly hitVehicleRight = new THREE.Vector3();
  private readonly vehicleVelocity = new THREE.Vector3();
  private readonly gunForward = new THREE.Vector3();
  private readonly cashDrops: CashDrop[] = [];
  private readonly cashTextures = new Map<number, THREE.Texture>();
  private boardedVehicle: Vehicle | null = null;
  private advait: CharacterMesh | null = null;
  private lastNearbyBeggar = -1;
  private beggarElapsed = 0;
  private advaitRoastIndex = 0;
  private advaitShoutTextValue = 'I AM SHORT';
  private advaitShoutTimer = 0;
  private srikarReactionTimer = 0;
  private cashToastTimer = 0;
  private hitAndRunCount = 0;
  private wantedDecayTimer = 0;
  private currentScreenShake = 0;
  private dialogueTimer = 0;
  private dialogueIndex = 0;
  private crowdCullDistance = 60;

  constructor(world: World, audio: Audio) {
    this.world = world;
    this.audio = audio;
    this.combatEffects = new CombatEffects(world.scene);
    this.beggars = new BeggarCrowd(world.scene);
    this.addSquad();
    this.srikar = new CharacterMesh(
      world.scene,
      'Srikar',
      {
        outfit: 0x171c27,
        accent: 0x272b38,
        pants: 0x171c27,
        nameplate: 'vip',
        sunglasses: true,
        trenchCoat: true,
        signaturePose: true,
      },
      new THREE.Vector3(27.4, 0, 18.5),
    );
    this.vipCar = this.addSignatureCar(new THREE.Vector3(30.8, 0, 20.2), -0.08);
    this.addPedestrians();
    this.addMallCrowd();
    this.addClubCrowd();
    this.createCashPool();
  }

  get screenShake(): number {
    return this.currentScreenShake;
  }

  get cashToastVisible(): boolean {
    return this.cashToastTimer > 0;
  }

  get advaitShoutVisible(): boolean {
    return this.advaitShoutTimer > 0;
  }

  get advaitShoutText(): string {
    return this.advaitShoutTextValue;
  }

  spawnTracer(start: THREE.Vector3, end: THREE.Vector3): void {
    this.combatEffects.spawnTracer(start, end);
  }

  setCrowdCullDistance(distance: number): void {
    this.crowdCullDistance = Math.max(0, distance);
  }

  getMissionCrewState(): { recruited: number; boarded: number; total: number; allBoarded: boolean } {
    let recruited = 0;
    let boarded = 0;
    for (const member of this.squad) {
      if (!member.recruited) continue;
      recruited++;
      if (member.character.isBoarded) boarded++;
    }
    return {
      recruited,
      boarded,
      total: this.squad.length,
      allBoarded: boarded === this.squad.length,
    };
  }

  getSquadTarget(index: number): SquadMissionTarget | null {
    const member = this.squad[index];
    if (!member) return null;
    return {
      name: member.character.name,
      position: member.character.root.position,
      recruited: member.recruited,
      boarded: member.character.isBoarded,
    };
  }

  getInteractionPrompt(position: THREE.Vector3, driving: boolean): NPCInteractionPrompt | null {
    const squad = this.findSquadMember(position, driving ? 5.6 : SQUAD_RANGE);
    const vipDistance = this.distanceSquared(this.srikar.root.position, position);
    const vipLimit = (driving ? VIP_RANGE + 1 : VIP_RANGE) ** 2;
    const beggarIndex = driving || !this.advait
      ? -1
      : this.beggars.findNearest(position, SQUAD_RANGE, this.advait.root.position);
    const beggarPosition = beggarIndex >= 0 ? this.beggars.getPosition(beggarIndex) : null;
    const beggarDistance = beggarPosition ? this.distanceSquared(beggarPosition, position) : Infinity;
    const squadDistance = squad ? this.distanceSquared(squad.character.root.position, position) : Infinity;
    if (beggarIndex >= 0
      && beggarDistance <= squadDistance
      && (vipDistance > vipLimit || beggarDistance <= vipDistance)) {
      const advaitMember = this.squad.find((member) => member.character === this.advait);
      return {
        key: 'E',
        action: advaitMember && !advaitMember.recruited ? 'TOSS $5 · F TO RECRUIT' : 'TOSS $5',
        name: 'ADVAIT',
      };
    }
    if (vipDistance <= vipLimit && (!squad || vipDistance <= this.distanceSquared(squad.character.root.position, position))) {
      return { key: 'T', action: 'TALK TO', name: 'SRIKAR' };
    }
    if (!squad) return null;
    return {
      key: 'F',
      action: squad.recruited ? 'HANG OUT WITH' : 'RECRUIT',
      name: squad.character.name.toUpperCase(),
    };
  }

  handleInteractionKey(code: string, player: Player, traffic: TrafficManager, active: boolean): boolean {
    if (!active) return false;
    const position = traffic.getPlayerPosition(player);
    if (code === 'KeyE' && !traffic.isDriving && this.advait) {
      const beggarIndex = this.beggars.findNearest(position, SQUAD_RANGE, this.advait.root.position);
      if (beggarIndex >= 0) {
        this.beggars.donate(beggarIndex);
        if (beggarIndex === this.beggars.avatarSlot) this.advait.celebrate();
        this.cashTotal = Math.max(0, this.cashTotal - 5);
        this.cashToast = '-$5';
        this.cashToastTimer = 2.4;
        this.showNextBeggarRoast();
        return true;
      }
    }

    if (code === 'KeyF' && !traffic.isDriving && this.advait) {
      const beggarIndex = this.beggars.findNearest(position, SQUAD_RANGE, this.advait.root.position);
      const advaitMember = this.squad.find((member) => member.character === this.advait);
      if (beggarIndex >= 0 && advaitMember && !advaitMember.recruited) {
        const beggarPosition = this.beggars.getPosition(beggarIndex);
        if (beggarPosition) {
          if (beggarIndex !== this.beggars.avatarSlot) {
            this.advait.root.position.copy(beggarPosition);
            this.advait.setGroundY(beggarPosition.y);
            this.advait.root.rotation.set(0, this.beggars.getFacingYaw(beggarIndex), 0);
          }
          this.beggars.recruit(beggarIndex);
          advaitMember.recruited = true;
          advaitMember.waveTimer = 1.8;
          this.showNextBeggarRoast();
          return true;
        }
      }
    }

    const member = this.findSquadMember(position, traffic.isDriving ? 5.6 : SQUAD_RANGE);
    if (code === 'KeyF' && member) {
      member.recruited = true;
      member.waveTimer = 1.8;
      if (member.character === this.advait) this.shoutAdvait();
      return true;
    }

    if (code === 'KeyT' && this.distanceSquared(this.srikar.root.position, position) <= (VIP_RANGE + (traffic.isDriving ? 1 : 0)) ** 2) {
      if (this.dialogueOpen) {
        this.closeDialogue();
        return true;
      }
      this.openDialogue(player, traffic);
      return true;
    }
    return false;
  }

  punchNearby(position: THREE.Vector3, yaw: number): boolean {
    this.punchForward.set(-Math.sin(yaw), 0, -Math.cos(yaw));
    let closest: Pedestrian | null = null;
    let closestDistance = 2.45 * 2.45;
    for (const pedestrian of this.pedestrians) {
      if (!pedestrian.character.root.visible
        || pedestrian.dead
        || pedestrian.knockoutTimer > 0
        || pedestrian.respawnTimer > 0) continue;
      this.punchRelative.copy(pedestrian.character.root.position).sub(position);
      if (Math.abs(this.punchRelative.y) > 2.2) continue;
      const distance = this.punchRelative.x ** 2 + this.punchRelative.z ** 2;
      if (distance >= closestDistance || this.punchRelative.dot(this.punchForward) < 0.1) continue;
      closest = pedestrian;
      closestDistance = distance;
    }

    const protectedCharacter = this.findProtectedCharacter(position, this.punchForward, closestDistance);
    if (protectedCharacter) {
      this.reactToProtectedCharacter(protectedCharacter.character, protectedCharacter.member, position);
      return true;
    }
    if (!closest) return false;

    this.punchRelative.copy(closest.character.root.position).sub(position).setY(0).normalize();
    if (this.punchRelative.lengthSq() < 0.01) this.punchRelative.copy(this.punchForward);
    closest.hits++;
    closest.character.flashOnHit();
    closest.knockback.copy(this.punchRelative).multiplyScalar(3.2);
    closest.knockbackTimer = 0.24;
    this.knockOutPedestrian(closest, this.punchRelative, 2.2, 6);
    this.dropCash(closest.character.root.position);
    this.spawnBloodForPedestrian(closest);
    this.currentScreenShake = Math.max(this.currentScreenShake, 0.2);
    return true;
  }

  shootAt(origin: THREE.Vector3, direction: THREE.Vector3, hitPoint: THREE.Vector3): boolean {
    this.gunForward.copy(direction);
    if (this.gunForward.lengthSq() < 0.0001) return false;
    this.gunForward.normalize();
    let closest: Pedestrian | null = null;
    let closestAlong = 90;

    for (const pedestrian of this.pedestrians) {
      if (pedestrian.dead || pedestrian.knockoutTimer > 0 || pedestrian.respawnTimer > 0) continue;
      this.targetPosition.copy(pedestrian.character.root.position);
      this.targetPosition.y += 1.05;
      this.punchRelative.copy(this.targetPosition).sub(origin);
      const along = this.punchRelative.dot(this.gunForward);
      if (along <= 0 || along >= closestAlong) continue;
      const perpendicularSq = this.punchRelative.lengthSq() - along * along;
      if (perpendicularSq > 0.62 * 0.62) continue;
      closest = pedestrian;
      closestAlong = along;
    }

    hitPoint.copy(origin).addScaledVector(this.gunForward, closestAlong);
    if (!closest) return false;
    this.knockOutPedestrian(closest, this.gunForward, 2.8, 8);
    this.dropCash(closest.character.root.position);
    this.spawnBloodForPedestrian(closest);
    this.currentScreenShake = Math.max(this.currentScreenShake, 0.32);
    this.wantedStars = Math.min(3, Math.max(1, this.wantedStars));
    this.wantedDecayTimer = 28;
    this.audio.playPedestrianImpact(3);
    return true;
  }

  update(
    deltaTime: number,
    player: Player,
    traffic: TrafficManager,
    playerCullBounds?: THREE.Box3,
  ): void {
    const dt = Math.min(deltaTime, 0.04);
    const playerPosition = traffic.getPlayerPosition(player);
    this.updateDialogue(dt);
    this.updatePassengers(player, traffic);
    this.currentScreenShake = Math.max(0, this.currentScreenShake - dt * 3.8);
    this.cashToastTimer = Math.max(0, this.cashToastTimer - dt);
    this.wantedDecayTimer = Math.max(0, this.wantedDecayTimer - dt);
    if (this.wantedDecayTimer === 0 && this.wantedStars > 0) {
      this.wantedStars--;
      if (this.wantedStars > 0) this.wantedDecayTimer = 8;
    }
    this.updateCashDrops(dt, playerPosition);
    this.combatEffects.update(dt);
    this.advaitShoutTimer = Math.max(0, this.advaitShoutTimer - dt);
    this.srikarReactionTimer = Math.max(0, this.srikarReactionTimer - dt);
    const nearbyBeggar = this.advait
      ? this.beggars.findNearest(playerPosition, 8, this.advait.root.position)
      : -1;
    if (nearbyBeggar >= 0 && nearbyBeggar !== this.lastNearbyBeggar) this.showNextBeggarRoast();
    this.lastNearbyBeggar = nearbyBeggar;
    this.beggarElapsed += dt;

    for (const member of this.squad) {
      member.waveTimer = Math.max(0, member.waveTimer - dt);
      if (member.character.isBoarded) continue;
      const inRange = member.recruited
        || this.distanceSquared(member.character.root.position, playerPosition)
          <= (member.character === this.advait ? 50 * 50 : 60 * 60);
      member.character.root.visible = inRange;
      if (!inRange) continue;
      member.character.setLowDetail(
        this.distanceSquared(member.character.root.position, playerPosition) > 18 * 18,
      );
      if (member.recruited) this.followMember(member, player, playerPosition, dt);
      else if (member.character === this.advait) member.character.update(dt, 0);
      else if (member.danceOnSpot) member.character.update(dt, 0, false, false, true);
      else this.patrol(member.character, member.plan, dt, false);
    }
    if (this.advait) {
      this.beggars.update(dt, this.beggarElapsed, playerPosition, this.advait.root.position, this.advait.isBoarded);
    }

    const mallDx = playerPosition.x - MALL_CENTER_X;
    const mallDz = playerPosition.z - MALL_CENTER_Z;
    const mallEntranceDz = playerPosition.z - (MALL_CENTER_Z + MALL_HALF_EXTENT);
    const insideMall = Math.abs(mallDx) <= MALL_HALF_EXTENT
      && Math.abs(mallDz) <= MALL_HALF_EXTENT;
    const nearMallInterior = insideMall
      || mallDx * mallDx + mallEntranceDz * mallEntranceDz <= 35 * 35;
    const clubDx = playerPosition.x - 20;
    const clubDz = playerPosition.z + 20;
    const nearClubInterior = this.world.isInsideClub(playerPosition)
      || clubDx * clubDx + clubDz * clubDz <= 60 * 60;
    const activeDistanceSquared = Math.min(60, this.crowdCullDistance) ** 2;
    for (const pedestrian of this.pedestrians) {
      const position = pedestrian.character.root.position;
      if (pedestrian.dead && pedestrian.knockoutTimer <= 0) {
        pedestrian.character.root.visible = false;
        continue;
      }
      if (playerCullBounds && !playerCullBounds.containsPoint(position)
        && pedestrian.kind === 'street'
        && pedestrian.knockoutTimer <= 0
        && pedestrian.respawnTimer <= 0
        && pedestrian.knockbackTimer <= 0) {
        pedestrian.character.root.visible = false;
        continue;
      }
      const nearby = this.distanceSquared(pedestrian.character.root.position, playerPosition);
      const sceneActive = pedestrian.kind === 'mall'
        ? nearMallInterior
        : pedestrian.kind === 'club'
          ? nearClubInterior
          : true;
      const inRange = sceneActive && nearby <= activeDistanceSquared;
      pedestrian.character.root.visible = inRange;
      if (!inRange) continue;
      pedestrian.character.setLowDetail(nearby > 18 * 18);
      this.updatePedestrian(pedestrian, traffic, dt, playerPosition);
      pedestrian.character.root.visible = inRange;
    }

    const srikarInRange = this.distanceSquared(this.srikar.root.position, playerPosition) <= 60 * 60;
    this.srikar.root.visible = srikarInRange;
    this.vipCar.visible = srikarInRange;
    if (srikarInRange) {
      this.srikar.setLowDetail(this.distanceSquared(this.srikar.root.position, playerPosition) > 18 * 18);
      this.srikar.update(dt, 0, this.srikarReactionTimer > 0);
      this.srikar.root.rotation.y = Math.sin(performance.now() * 0.00035) * 0.12 - 0.1;
      this.vipCar.rotation.y = -0.08;
    }
  }

  closeDialogue(): void {
    this.dialogueOpen = false;
    this.dialogueTimer = 0;
  }

  private addSquad(): void {
    const members: Array<{
      name: string;
      outfit: number;
      accent: number;
      position: THREE.Vector3;
      plan: PatrolPlan;
      formation: THREE.Vector2;
      scale?: number;
      danceOnSpot?: boolean;
    }> = [
      {
        name: 'Avaneesh',
        outfit: 0x2d617d,
        accent: 0xf0b556,
        position: new THREE.Vector3(12, 0, 20),
        plan: { axis: 'x', line: 20, along: 12, low: 5, high: 35, direction: 1, speed: 1.05 },
        formation: new THREE.Vector2(-1.3, 2.2),
        scale: 1.48,
      },
      {
        name: 'Ayansh',
        outfit: 0x315eaa,
        accent: 0x8cd8dc,
        position: new THREE.Vector3(-60, 0, 52),
        plan: { axis: 'z', line: -60, along: 52, low: 45, high: 75, direction: 1, speed: 1.2 },
        formation: new THREE.Vector2(1.3, 2.2),
      },
      {
        name: 'Advait',
        outfit: 0xf04aa7,
        accent: 0xffc7ea,
        position: new THREE.Vector3(ADVAI_BEGGAR_SPAWNS[0].x, 0, ADVAI_BEGGAR_SPAWNS[0].z),
        plan: { axis: 'x', line: -7.86, along: -20, low: -30, high: -10, direction: 1, speed: 1.1 },
        formation: new THREE.Vector2(-2.2, 4.1),
        scale: 0.48,
      },
      {
        name: 'Praveer',
        outfit: 0x8b3f58,
        accent: 0xe6b1c2,
        position: new THREE.Vector3(-32.4, 0, 18),
        plan: { axis: 'z', line: -32.4, along: 18, low: -112, high: 112, direction: -1, speed: 1.25 },
        formation: new THREE.Vector2(2.2, 4.1),
      },
    ];

    for (const [index, member] of members.entries()) {
      const character = new CharacterMesh(
        this.world.scene,
        member.name,
        {
          outfit: member.outfit,
          accent: member.accent,
          nameplate: member.name === 'Advait' ? undefined : 'crew',
          scale: member.scale,
          gremlinMonster: member.name === 'Advait',
        },
        member.position,
      );
      const squadMember = {
        character,
        plan: member.plan,
        recruited: false,
        waveTimer: 0,
        formation: member.formation,
        danceOnSpot: member.danceOnSpot ?? false,
      };
      this.squad.push(squadMember);
      if (member.name === 'Advait') this.advait = character;
      character.root.rotation.y = member.name === 'Advait'
        ? this.beggars.getFacingYaw(0)
        : index % 2 === 0 ? -Math.PI / 2 : Math.PI;
    }
  }

  private addPedestrians(): void {
    for (let i = 0; i < 32; i++) {
      const axis = i % 2 === 0 ? 'x' : 'z';
      const roadCenter = ROAD_CENTERS[(i * 7 + 2) % ROAD_CENTERS.length];
      const side = i % 4 < 2 ? 1 : -1;
      const along = -280 + ((i * 173) % 560);
      const plan: PatrolPlan = {
        axis,
        line: roadCenter + side * WALKWAY_OFFSET,
        along,
        low: -285,
        high: 285,
        direction: i % 3 === 0 ? -1 : 1,
        speed: 0.85 + (i % 5) * 0.14,
      };
      const position = axis === 'x'
        ? new THREE.Vector3(along, 0, plan.line)
        : new THREE.Vector3(plan.line, 0, along);
      const palette = PEDESTRIAN_COLORS[i % PEDESTRIAN_COLORS.length];
      const character = new CharacterMesh(
        this.world.scene,
        `Walker ${i + 1}`,
        { outfit: palette[0], accent: palette[1], pants: i % 2 === 0 ? 0x374151 : 0x55464c },
        position,
      );
      character.root.rotation.y = axis === 'x'
        ? plan.direction > 0 ? -Math.PI / 2 : Math.PI / 2
        : plan.direction > 0 ? Math.PI : 0;
      this.pedestrians.push(this.createPedestrian(character, plan, 0, 'street', false));
    }
  }

  private addMallCrowd(): void {
    for (let floor = 0; floor < 5; floor++) {
      const floorY = floor * MALL_FLOOR_HEIGHT;
      const routes: Array<{ axis: 'x' | 'z'; line: number; along: number; low: number; high: number }> = [
        { axis: 'z', line: MALL_CENTER_X - 8.6, along: MALL_CENTER_Z - 5, low: MALL_CENTER_Z - 8.7, high: MALL_CENTER_Z + 6 },
        { axis: 'z', line: MALL_CENTER_X + 8.4, along: MALL_CENTER_Z - 5, low: MALL_CENTER_Z - 8.7, high: MALL_CENTER_Z + 8.2 },
        { axis: 'x', line: MALL_CENTER_Z - 8.5, along: MALL_CENTER_X - 8.4, low: MALL_CENTER_X - 9.1, high: MALL_CENTER_X - 5.0 },
        { axis: 'x', line: MALL_CENTER_Z + 8.2, along: MALL_CENTER_X + 7.4, low: MALL_CENTER_X + 5.2, high: MALL_CENTER_X + 9.0 },
      ];
      for (let i = 0; i < 3; i++) {
        const route = routes[i];
        const plan: PatrolPlan = {
          ...route,
          direction: (floor + i) % 2 === 0 ? 1 : -1,
          speed: 0.62 + ((floor + i) % 4) * 0.12,
        };
        const position = plan.axis === 'x'
          ? new THREE.Vector3(plan.along, floorY, plan.line)
          : new THREE.Vector3(plan.line, floorY, plan.along);
        const palette = PEDESTRIAN_COLORS[(floor * 3 + i + 2) % PEDESTRIAN_COLORS.length];
        const character = new CharacterMesh(
          this.world.scene,
          `Mall shopper ${floor * 3 + i + 1}`,
          { outfit: palette[0], accent: palette[1], pants: PEDESTRIAN_COLORS[(floor + i + 5) % PEDESTRIAN_COLORS.length][0] },
          position,
        );
        this.pedestrians.push(this.createPedestrian(character, plan, floorY, 'mall', false));
      }
    }
  }

  private addClubCrowd(): void {
    for (let i = 0; i < 3; i++) {
      const dancing = true;
      const position = new THREE.Vector3(18.5 + i * 1.65, 0, -19.2);
      const palette = PEDESTRIAN_COLORS[(i * 5 + 3) % PEDESTRIAN_COLORS.length];
      const character = new CharacterMesh(
        this.world.scene,
        `Clubgoer ${i + 1}`,
        { outfit: palette[0], accent: palette[1] },
        position,
      );
      const plan: PatrolPlan = {
        axis: dancing ? 'x' : 'z',
        line: dancing ? position.z : position.x,
        along: dancing ? position.x : position.z,
        low: dancing ? position.x - 0.4 : position.z - 0.4,
        high: dancing ? position.x + 0.4 : position.z + 0.4,
        direction: i % 2 === 0 ? 1 : -1,
        speed: 0.7,
      };
      this.pedestrians.push(this.createPedestrian(character, plan, 0, 'club', dancing));
    }
  }

  private createPedestrian(
    character: CharacterMesh,
    plan: PatrolPlan,
    floorY: number,
    kind: Pedestrian['kind'],
    dancing: boolean,
  ): Pedestrian {
    character.setGroundY(floorY);
    return {
      character,
      plan,
      panicTimer: 0,
      panicDirection: new THREE.Vector3(),
      floorY,
      kind,
      dancing,
      hits: 0,
      dead: false,
      knockback: new THREE.Vector3(),
      knockbackTimer: 0,
      knockoutTimer: 0,
      respawnTimer: 0,
      verticalVelocity: 0,
      spinVelocity: 0,
      vehicleHitCooldown: 0,
    };
  }

  private addSignatureCar(position: THREE.Vector3, yaw: number): THREE.Group {
    const car = new THREE.Group();
    car.position.copy(position);
    car.rotation.y = yaw;

    const body = new THREE.Mesh(displayCar.bodyGeometry, displayCar.bodyMaterial);
    body.position.y = 0.56;
    const roof = new THREE.Mesh(displayCar.roofGeometry, displayCar.roofMaterial);
    roof.position.set(0, 1, 0.2);
    const cyanTrim = new THREE.InstancedMesh(displayCar.trimGeometry, displayCar.neonMaterial, 2);
    const goldTrim = new THREE.Mesh(displayCar.trimGeometry, displayCar.goldMaterial);
    goldTrim.scale.set(0.58, 0.9, 0.5);
    goldTrim.position.set(0, 0.88, -0.3);

    const dummy = new THREE.Object3D();
    for (let i = 0; i < 2; i++) {
      dummy.position.set(i === 0 ? -1.02 : 1.02, 0.62, 0);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      cyanTrim.setMatrixAt(i, dummy.matrix);
    }
    cyanTrim.instanceMatrix.needsUpdate = true;
    car.add(body, roof, cyanTrim, goldTrim);

    for (const x of [-0.98, 0.98]) {
      for (const z of [-1.4, 1.4]) {
        const wheel = new THREE.Mesh(displayCar.wheelGeometry, displayCar.tireMaterial);
        wheel.position.set(x, 0.34, z);
        wheel.rotation.z = Math.PI / 2;
        car.add(wheel);
      }
    }
    this.world.scene.add(car);
    return car;
  }

  private updatePassengers(player: Player, traffic: TrafficManager): void {
    const vehicle = traffic.getDrivingVehicle();
    if (vehicle && player.vipBoostRemaining > 0) {
      vehicle.grantVipBoost(player.vipBoostRemaining);
    }
    if (vehicle && this.boardedVehicle !== vehicle) {
      if (this.boardedVehicle) this.unboardFollowers(player);
      this.boardedVehicle = vehicle;
    }

    if (vehicle) {
      let seat = 0;
      for (const member of this.squad) {
        if (!member.recruited) continue;
        if (member.character.isBoarded) {
          seat++;
          continue;
        }
        if (seat < 4) member.character.board(vehicle, seat++);
      }
    } else if (this.boardedVehicle) {
      this.unboardFollowers(player);
      this.boardedVehicle = null;
    }
  }

  private unboardFollowers(player: Player): void {
    const heading = player.root.rotation.y;
    let seat = 0;
    for (const member of this.squad) {
      if (!member.character.isBoarded) continue;
      this.followOffset.set(seat % 2 === 0 ? -1.4 : 1.4, 0, 0);
      const back = 1.3 + Math.floor(seat / 2) * 1.1;
      this.targetPosition.set(this.followOffset.x, 0, back).applyAxisAngle(this.upAxis, heading);
      const position = player.position.clone().add(this.targetPosition);
      member.character.unboard(this.world.scene, position, heading);
      member.waveTimer = 0.4;
      seat++;
    }
  }

  private followMember(member: SquadMember, player: Player, playerPosition: THREE.Vector3, deltaTime: number): void {
    const heading = player.isDriving
      ? this.boardedVehicle?.yaw ?? player.root.rotation.y
      : player.root.rotation.y;
    this.targetPosition.set(member.formation.x, 0, member.formation.y);
    this.targetPosition.applyAxisAngle(this.upAxis, heading);
    this.targetPosition.add(playerPosition);
    const dx = this.targetPosition.x - member.character.root.position.x;
    const dz = this.targetPosition.z - member.character.root.position.z;
    const distance = Math.hypot(dx, dz);
    let speed = 0;
    if (distance > 0.72) {
      speed = Math.min(4.4, distance * 1.65);
      this.moveDirection.set(dx / distance, 0, dz / distance);
      this.world.resolveMovement(
        member.character.root.position,
        this.moveDirection.x * speed * deltaTime,
        this.moveDirection.z * speed * deltaTime,
        0.38,
      );
      member.character.root.rotation.y = Math.atan2(-this.moveDirection.x, -this.moveDirection.z);
    }
    member.character.update(deltaTime, speed, member.waveTimer > 0);
  }

  private patrol(character: CharacterMesh, plan: PatrolPlan, deltaTime: number, panicking: boolean): void {
    const along = plan.axis === 'x' ? character.root.position.x : character.root.position.z;
    if (along <= plan.low || along >= plan.high) plan.direction *= -1;
    const speed = panicking ? 4.6 : plan.speed;
    const dx = plan.axis === 'x' ? plan.direction * speed * deltaTime : 0;
    const dz = plan.axis === 'z' ? plan.direction * speed * deltaTime : 0;
    this.world.resolveMovement(character.root.position, dx, dz, 0.34);
    character.root.rotation.y = plan.axis === 'x'
      ? plan.direction > 0 ? -Math.PI / 2 : Math.PI / 2
      : plan.direction > 0 ? Math.PI : 0;
    character.update(deltaTime, speed, false, panicking);
  }

  private updatePedestrian(
    pedestrian: Pedestrian,
    traffic: TrafficManager,
    deltaTime: number,
    playerPosition: THREE.Vector3,
  ): void {
    pedestrian.vehicleHitCooldown = Math.max(0, pedestrian.vehicleHitCooldown - deltaTime);
    if (pedestrian.dead && pedestrian.knockoutTimer <= 0) {
      pedestrian.character.root.visible = false;
      return;
    }
    if (pedestrian.respawnTimer > 0) {
      pedestrian.respawnTimer = Math.max(0, pedestrian.respawnTimer - deltaTime);
      if (pedestrian.respawnTimer === 0) this.respawnPedestrian(pedestrian, playerPosition);
      return;
    }
    if (pedestrian.knockoutTimer > 0) {
      this.updateKnockout(pedestrian, deltaTime);
      return;
    }

    this.checkVehicleImpact(pedestrian, traffic);
    if (pedestrian.knockoutTimer > 0) return;
    pedestrian.panicTimer = Math.max(0, pedestrian.panicTimer - deltaTime);
    this.findTrafficThreat(pedestrian, traffic);
    if (pedestrian.knockbackTimer > 0) {
      pedestrian.knockbackTimer = Math.max(0, pedestrian.knockbackTimer - deltaTime);
      const position = pedestrian.character.root.position;
      this.world.resolveMovement(
        position,
        pedestrian.knockback.x * deltaTime,
        pedestrian.knockback.z * deltaTime,
        0.34,
      );
      pedestrian.knockback.multiplyScalar(Math.exp(-7 * deltaTime));
      pedestrian.character.update(deltaTime, pedestrian.knockback.length(), false);
      return;
    }
    if (pedestrian.panicTimer > 0) {
      const speed = 4.6;
      this.world.resolveMovement(
        pedestrian.character.root.position,
        pedestrian.panicDirection.x * speed * deltaTime,
        pedestrian.panicDirection.z * speed * deltaTime,
        0.34,
      );
      pedestrian.character.root.rotation.y = Math.atan2(-pedestrian.panicDirection.x, -pedestrian.panicDirection.z);
      pedestrian.character.update(deltaTime, speed, false, true);
      return;
    }
    if (pedestrian.dancing) {
      pedestrian.character.update(deltaTime, 0, false, false, true);
      return;
    }
    this.patrol(pedestrian.character, pedestrian.plan, deltaTime, false);
  }

  private checkVehicleImpact(pedestrian: Pedestrian, traffic: TrafficManager): void {
    if (pedestrian.vehicleHitCooldown > 0) return;
    const person = pedestrian.character.root.position;
    for (const vehicle of traffic.vehicles) {
      if (Math.abs(vehicle.speed) < 7 || Math.abs(person.y - vehicle.position.y) > 2.2) continue;
      this.hitVehicleForward.copy(vehicle.getForward());
      this.hitVehicleRight.set(-this.hitVehicleForward.z, 0, this.hitVehicleForward.x);
      this.punchRelative.copy(person).sub(vehicle.position);
      const longitudinal = this.punchRelative.dot(this.hitVehicleForward);
      const lateral = this.punchRelative.dot(this.hitVehicleRight);
      if (Math.abs(longitudinal) > 2.7 || Math.abs(lateral) > 1.6) continue;

      vehicle.getVelocity(this.vehicleVelocity);
      const speed = this.vehicleVelocity.length();
      if (speed < 7) continue;
      this.vehicleVelocity.y = 0;
      this.vehicleVelocity.normalize();
      pedestrian.vehicleHitCooldown = 1.2;
      this.knockOutPedestrian(
        pedestrian,
        this.vehicleVelocity,
        Math.min(7.5, 2.2 + speed * 0.2),
        Math.min(15, 5 + speed * 0.55),
      );
      pedestrian.knockback.copy(this.vehicleVelocity).multiplyScalar(Math.min(12, 3.2 + speed * 0.48));
      this.dropCash(person);
      this.spawnBloodForPedestrian(pedestrian);
      this.world.spawnClubSparkles(person);
      this.currentScreenShake = Math.max(this.currentScreenShake, Math.min(0.55, speed * 0.018));
      this.audio.playPedestrianImpact(Math.min(12, speed));
      this.recordHitAndRun(person, traffic);
      return;
    }
  }

  private knockOutPedestrian(
    pedestrian: Pedestrian,
    direction: THREE.Vector3,
    verticalVelocity: number,
    spinVelocity: number,
  ): void {
    pedestrian.dead = true;
    pedestrian.knockoutTimer = 1.05;
    pedestrian.respawnTimer = 0;
    pedestrian.knockback.copy(direction).multiplyScalar(5.2);
    pedestrian.knockbackTimer = 0;
    pedestrian.verticalVelocity = verticalVelocity;
    pedestrian.spinVelocity = spinVelocity * (Math.random() < 0.5 ? -1 : 1);
    pedestrian.character.root.visible = true;
    pedestrian.character.flashOnHit();
  }

  private updateKnockout(pedestrian: Pedestrian, deltaTime: number): void {
    const root = pedestrian.character.root;
    this.world.resolveMovement(
      root.position,
      pedestrian.knockback.x * deltaTime,
      pedestrian.knockback.z * deltaTime,
      0.3,
    );
    root.position.y += pedestrian.verticalVelocity * deltaTime;
    pedestrian.verticalVelocity -= 16 * deltaTime;
    pedestrian.knockback.multiplyScalar(Math.exp(-1.5 * deltaTime));
    if (root.position.y <= pedestrian.floorY) {
      root.position.y = pedestrian.floorY;
      pedestrian.verticalVelocity = 0;
      pedestrian.spinVelocity *= 0.94;
    }
    root.rotation.z += pedestrian.spinVelocity * deltaTime;
    root.rotation.x = Math.sin(pedestrian.spinVelocity * deltaTime) * 0.16;
    pedestrian.knockoutTimer = Math.max(0, pedestrian.knockoutTimer - deltaTime);
    pedestrian.character.setGroundY(root.position.y);
    pedestrian.character.update(deltaTime, 0);
    if (pedestrian.knockoutTimer === 0) {
      root.visible = false;
      if (!pedestrian.dead) pedestrian.respawnTimer = 2.8;
    }
  }

  private spawnBloodForPedestrian(pedestrian: Pedestrian): void {
    const position = pedestrian.character.root.position;
    const surfaceY = pedestrian.floorY > 0 ? pedestrian.floorY + 0.035 : 0.16;
    this.combatEffects.spawnBlood(position.x, surfaceY, position.z);
  }

  private respawnPedestrian(pedestrian: Pedestrian, playerPosition: THREE.Vector3): void {
    const root = pedestrian.character.root;
    let targetX = root.position.x;
    let targetZ = root.position.z;
    for (let attempt = 0; attempt < 10; attempt++) {
      const along = pedestrian.plan.low + Math.random() * (pedestrian.plan.high - pedestrian.plan.low);
      targetX = pedestrian.plan.axis === 'x' ? along : pedestrian.plan.line;
      targetZ = pedestrian.plan.axis === 'z' ? along : pedestrian.plan.line;
      if ((targetX - playerPosition.x) ** 2 + (targetZ - playerPosition.z) ** 2 > 18 * 18) break;
    }
    root.position.set(targetX, pedestrian.floorY, targetZ);
    root.rotation.set(0, 0, 0);
    root.visible = true;
    pedestrian.character.setGroundY(pedestrian.floorY);
    pedestrian.hits = 0;
    pedestrian.dead = false;
    pedestrian.panicTimer = 0;
    pedestrian.knockback.set(0, 0, 0);
    pedestrian.knockbackTimer = 0;
    pedestrian.knockoutTimer = 0;
    pedestrian.verticalVelocity = 0;
    pedestrian.spinVelocity = 0;
    pedestrian.vehicleHitCooldown = 1;
    pedestrian.plan.along = pedestrian.plan.axis === 'x' ? targetX : targetZ;
  }

  private recordHitAndRun(position: THREE.Vector3, traffic: TrafficManager): void {
    this.hitAndRunCount++;
    const policeNearby = traffic.vehicles.some((vehicle) => vehicle.type === 'police'
      && this.distanceSquared(vehicle.position, position) < 30 * 30);
    if (!policeNearby && this.hitAndRunCount < 3) return;
    this.wantedStars = Math.min(3, this.wantedStars + 1);
    this.wantedDecayTimer = 28;
    this.hitAndRunCount = 0;
  }

  private findProtectedCharacter(
    position: THREE.Vector3,
    forward: THREE.Vector3,
    maxDistanceSq: number,
  ): { character: CharacterMesh; member: SquadMember | null } | null {
    let closest: CharacterMesh | null = null;
    let closestMember: SquadMember | null = null;
    let closestDistance = maxDistanceSq;
    for (const member of this.squad) {
      if (member.character.isBoarded) continue;
      const relative = member.character.root.position.clone().sub(position);
      const distance = relative.x * relative.x + relative.z * relative.z;
      if (distance >= closestDistance || relative.dot(forward) < 0.1) continue;
      closest = member.character;
      closestMember = member;
      closestDistance = distance;
    }
    const vipRelative = this.srikar.root.position.clone().sub(position);
    const vipDistance = vipRelative.x * vipRelative.x + vipRelative.z * vipRelative.z;
    if (vipDistance < closestDistance && vipRelative.dot(forward) >= 0.1) {
      closest = this.srikar;
      closestMember = null;
    }
    return closest ? { character: closest, member: closestMember } : null;
  }

  private reactToProtectedCharacter(character: CharacterMesh, member: SquadMember | null, position: THREE.Vector3): void {
    const direction = character.root.position.clone().sub(position).setY(0);
    if (direction.lengthSq() < 0.01) direction.set(0, 0, -1);
    direction.normalize();
    this.world.resolveMovement(
      character.root.position,
      direction.x * 0.36,
      direction.z * 0.36,
      0.38,
    );
    character.flashOnHit();
    if (member) {
      member.waveTimer = 1.4;
      if (character === this.advait) this.shoutAdvait();
    } else {
      this.srikarReactionTimer = 1.4;
    }
  }

  private findTrafficThreat(pedestrian: Pedestrian, traffic: TrafficManager): void {
    const person = pedestrian.character.root.position;
    for (const vehicle of traffic.vehicles) {
      if (vehicle.speed < 5) continue;
      this.threatRelative.copy(person).sub(vehicle.position);
      const distanceSq = this.threatRelative.x ** 2 + this.threatRelative.z ** 2;
      if (distanceSq > 64) continue;
      vehicle.getForward(this.threatForward);
      this.threatRight.set(-this.threatForward.z, 0, this.threatForward.x);
      const ahead = this.threatRelative.dot(this.threatForward);
      const side = this.threatRelative.dot(this.threatRight);
      if (ahead <= 0 || ahead > 8 || Math.abs(side) > 6.2) continue;
      const sideSign = Math.sign(side) || (person.x > vehicle.position.x ? 1 : -1);
      pedestrian.panicDirection.copy(this.threatRight).multiplyScalar(sideSign);
      pedestrian.panicDirection.addScaledVector(this.threatForward, 0.45).normalize();
      pedestrian.panicTimer = 1.25;
      return;
    }
  }

  private findSquadMember(position: THREE.Vector3, range: number): SquadMember | null {
    let closest: SquadMember | null = null;
    let closestDistance = range * range;
    for (const member of this.squad) {
      if (member.character.isBoarded) continue;
      const distance = this.distanceSquared(member.character.root.position, position);
      if (distance < closestDistance) {
        closest = member;
        closestDistance = distance;
      }
    }
    return closest;
  }

  private distanceSquared(first: THREE.Vector3, second: THREE.Vector3): number {
    const dx = first.x - second.x;
    const dz = first.z - second.z;
    return dx * dx + dz * dz;
  }

  private openDialogue(player: Player, traffic: TrafficManager): void {
    this.dialogueLine = DIALOGUE_LINES[this.dialogueIndex % DIALOGUE_LINES.length];
    this.dialogueIndex++;
    this.dialogueOpen = true;
    this.dialogueTimer = 7;
    player.grantVipBoost(30);
    traffic.getDrivingVehicle()?.grantVipBoost(30);
  }

  private shoutAdvait(): void {
    this.showNextBeggarRoast();
  }

  private showNextBeggarRoast(): void {
    const roasts = [
      'I AM SHORT',
      "PLEASE DON'T STEP ON ME BRO",
      "WHY IS AVANEESH 10 FEET TALL AND I'M FUN-SIZED?!",
    ];
    this.advaitShoutTextValue = roasts[this.advaitRoastIndex % roasts.length];
    this.advaitRoastIndex++;
    this.advaitShoutTimer = 3.4;
    this.audio.playGremlinGag();
  }

  private updateDialogue(deltaTime: number): void {
    if (!this.dialogueOpen) return;
    this.dialogueTimer -= deltaTime;
    if (this.dialogueTimer <= 0) this.closeDialogue();
  }

  private createCashPool(): void {
    for (const amount of CASH_VALUES) {
      const canvas = document.createElement('canvas');
      canvas.width = 320;
      canvas.height = 128;
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Unable to create a cash pickup label.');
      context.fillStyle = 'rgba(8, 39, 31, 0.9)';
      context.beginPath();
      context.roundRect(8, 8, 304, 112, 28);
      context.fill();
      context.strokeStyle = '#7fffc1';
      context.lineWidth = 6;
      context.stroke();
      context.fillStyle = '#d7ffe9';
      context.font = '900 62px Arial, sans-serif';
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      context.fillText(`+$${amount}`, 160, 66);
      const texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      this.cashTextures.set(amount, texture);
    }

    for (let i = 0; i < 24; i++) {
      const amount = CASH_VALUES[i % CASH_VALUES.length];
      const texture = this.cashTextures.get(amount);
      if (!texture) throw new Error('Cash pickup texture was not initialized.');
      const material = new THREE.SpriteMaterial({
        map: texture,
        transparent: true,
        depthTest: false,
        depthWrite: false,
        toneMapped: false,
      });
      const sprite = new THREE.Sprite(material);
      sprite.scale.set(1.05, 0.42, 1);
      sprite.visible = false;
      this.world.scene.add(sprite);
      this.cashDrops.push({ sprite, material, amount, life: 0 });
    }
  }

  private dropCash(position: THREE.Vector3): void {
    let drop = this.cashDrops.find((candidate) => candidate.life <= 0);
    if (!drop) {
      drop = this.cashDrops.reduce((oldest, candidate) => candidate.life < oldest.life ? candidate : oldest);
    }
    const amount = CASH_VALUES[Math.floor(Math.random() * CASH_VALUES.length)] ?? 25;
    const texture = this.cashTextures.get(amount);
    if (!texture) throw new Error(`Missing cash pickup texture for $${amount}.`);
    drop.amount = amount;
    drop.life = 10;
    drop.material.map = texture;
    drop.material.opacity = 1;
    drop.sprite.visible = true;
    drop.sprite.position.set(position.x, position.y + 1.65, position.z);
    drop.sprite.rotation.z = (Math.random() - 0.5) * 0.35;
  }

  private updateCashDrops(deltaTime: number, playerPosition: THREE.Vector3): void {
    for (const drop of this.cashDrops) {
      if (drop.life <= 0) continue;
      drop.life = Math.max(0, drop.life - deltaTime);
      drop.sprite.position.y += deltaTime * 0.24;
      drop.material.opacity = Math.min(1, drop.life / 0.8);
      if (this.distanceSquared(drop.sprite.position, playerPosition) < 1.7 * 1.7
        && Math.abs(drop.sprite.position.y - playerPosition.y) < 3) {
        this.cashTotal += drop.amount;
        this.cashToast = `+$${drop.amount}`;
        this.cashToastTimer = 2.4;
        drop.life = 0;
      }
      if (drop.life <= 0) drop.sprite.visible = false;
    }
  }
}
