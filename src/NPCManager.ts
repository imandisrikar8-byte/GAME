import * as THREE from 'three';
import { Audio } from './Audio';
import { ADVAI_BEGGAR_SPAWNS, BeggarCrowd } from './BeggarCrowd';
import { CharacterMesh, type CharacterLook } from './CharacterMesh';
import { CombatEffects } from './CombatEffects';
import {
  MALL_CENTER_X,
  MALL_CENTER_Z,
  MALL_FLOOR_HEIGHT,
  MALL_HALF_EXTENT,
  MALL_RAMP_END_X,
  MALL_RAMP_START_X,
} from './MallLayout';
import {
  EAST_DISTRICT_ROAD_CENTERS_X,
  EAST_DISTRICT_ROAD_CENTERS_Z,
} from './CityLayout';
import { BANK_CENTER_X, BANK_CENTER_Z, BANK_HALF_DEPTH, BANK_HALF_WIDTH } from './BankLayout';
import { Player } from './Player';
import { TrafficManager } from './TrafficManager';
import { Vehicle } from './Vehicle';
import { WATERPARK_CENTER_X, WATERPARK_CENTER_Z, WATERPARK_HALF_EXTENT } from './WaterparkLayout';
import { COASTAL_BEACH_START_Z, COASTAL_BOARDWALK_Z } from './CoastalLayout';
import { World } from './World';
import { TWIN_CITY_OFFSET_X } from './TwinCity';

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

type CrowdBehavior = 'walk' | 'chat' | 'eat' | 'dance' | 'spectate' | 'cheer' | 'guard' | 'swim' | 'hangout';
type SunnySideArchetype = 'skater' | 'musician' | 'courier';

type Pedestrian = {
  character: CharacterMesh;
  plan: PatrolPlan;
  panicTimer: number;
  panicDirection: THREE.Vector3;
  floorY: number;
  kind: 'street' | 'mall' | 'club' | 'waterpark' | 'court' | 'bank';
  behavior: CrowdBehavior;
  interiorOnly: boolean;
  activityTimer: number;
  threatScanTimer: number;
  animationElapsed: number;
  lowDetail: boolean;
  hits: number;
  dead: boolean;
  knockback: THREE.Vector3;
  knockbackTimer: number;
  knockoutTimer: number;
  respawnTimer: number;
  verticalVelocity: number;
  spinVelocity: number;
  vehicleHitCooldown: number;
  archetype?: SunnySideArchetype;
  visualRoot?: THREE.Group;
  rideVisual?: THREE.Group;
  routePoints?: THREE.Vector3[];
  routeIndex: number;
  hopCooldown: number;
  hopRemaining: number;
  scooterToggleTimer: number;
  scooterRiding: boolean;
  courierDropCooldown: number;
};

type CashDrop = {
  sprite: THREE.Sprite;
  material: THREE.SpriteMaterial;
  amount: number;
  life: number;
};

type PoliceOfficer = {
  character: CharacterMesh;
  muzzleFlash: THREE.Mesh;
  cruiser: Vehicle | null;
  active: boolean;
  returning: boolean;
  health: number;
  fireTimer: number;
  flashTimer: number;
  escapeTimer: number;
};

type RoadblockSpike = {
  vehicle: Vehicle;
  root: THREE.Group;
  cooldown: number;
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
const WANTED_THRESHOLDS = [22, 44, 66, 88, 98];
const POLICE_OFFICER_COUNT = 6;
const POLICE_OFFICER_HEALTH = 72;
const POLICE_GUN_GEOMETRY = new THREE.BoxGeometry(0.08, 0.08, 0.58);
const POLICE_GUN_MATERIAL = new THREE.MeshStandardMaterial({ color: 0x202832, metalness: 0.5, roughness: 0.42 });
const POLICE_MUZZLE_GEOMETRY = new THREE.SphereGeometry(0.11, 6, 5);
const POLICE_MUZZLE_MATERIAL = new THREE.MeshBasicMaterial({ color: 0xffe07a, toneMapped: false });
const SPIKE_BASE_MATERIAL = new THREE.MeshStandardMaterial({ color: 0x242a31, metalness: 0.62, roughness: 0.5 });
const SPIKE_TIP_MATERIAL = new THREE.MeshStandardMaterial({ color: 0xd7e1e4, metalness: 0.84, roughness: 0.22 });
const HELICOPTER_BODY_MATERIAL = new THREE.MeshStandardMaterial({ color: 0x202832, metalness: 0.58, roughness: 0.38 });
const HELICOPTER_GLASS_MATERIAL = new THREE.MeshStandardMaterial({ color: 0x54d8e6, emissive: 0x167a94, emissiveIntensity: 0.8 });
const HELICOPTER_BEAM_MATERIAL = new THREE.MeshBasicMaterial({
  color: 0xfff0a8,
  transparent: true,
  opacity: 0.11,
  depthWrite: false,
  side: THREE.DoubleSide,
});
const SPIKE_BASE_GEOMETRY = new THREE.BoxGeometry(8, 0.12, 0.42);
const SPIKE_TIP_GEOMETRY = new THREE.ConeGeometry(0.13, 0.46, 5);
const HELICOPTER_BEAM_GEOMETRY = new THREE.ConeGeometry(7.5, 17, 12, 1, true);
const HELICOPTER_UNIT_GEOMETRY = new THREE.BoxGeometry(1, 1, 1);
const VOXEL_PROP_GEOMETRY = new THREE.BoxGeometry(1, 1, 1);
const VOXEL_WHEEL_GEOMETRY = new THREE.CylinderGeometry(0.12, 0.12, 0.14, 6);
const PROP_DARK_MATERIAL = new THREE.MeshStandardMaterial({ color: 0x273342, roughness: 0.78 });
const PROP_BOARD_MATERIAL = new THREE.MeshStandardMaterial({ color: 0xffa64a, roughness: 0.56 });
const PROP_WHEEL_MATERIAL = new THREE.MeshStandardMaterial({ color: 0x20262d, roughness: 0.9 });
const PROP_GUITAR_MATERIAL = new THREE.MeshStandardMaterial({ color: 0xc07b43, roughness: 0.68 });
const PROP_TIP_JAR_MATERIAL = new THREE.MeshBasicMaterial({ color: 0x67f2c4, toneMapped: false });
const PROP_COURIER_MATERIAL = new THREE.MeshStandardMaterial({
  color: 0x165b68,
  emissive: 0x0b929b,
  emissiveIntensity: 0.8,
  roughness: 0.48,
});
const BASKETBALL_COURT = { x: WATERPARK_CENTER_X - 74, z: WATERPARK_CENTER_Z + 92 };
const SOCCER_COURT = { x: WATERPARK_CENTER_X + 72, z: WATERPARK_CENTER_Z + 101 };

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

export function getWantedStarLevel(heat: number): number {
  const clampedHeat = THREE.MathUtils.clamp(heat, 0, 100);
  let stars = 0;
  for (const threshold of WANTED_THRESHOLDS) {
    if (clampedHeat < threshold) break;
    stars++;
  }
  return stars;
}

export class NPCManager {
  readonly squad: SquadMember[] = [];
  readonly pedestrians: Pedestrian[] = [];
  readonly srikar: CharacterMesh;
  dialogueOpen = false;
  dialogueLine = '';
  cashTotal = 0;
  cashToast = '';
  wantedStars = 0;
  wantedHeat = 0;
  heatToast = '';
  interactionMessage = '';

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
  private readonly officerForward = new THREE.Vector3();
  private readonly officerRight = new THREE.Vector3();
  private readonly officerMuzzle = new THREE.Vector3();
  private readonly lastPlayerForward = new THREE.Vector3(0, 0, -1);
  private readonly cashDrops: CashDrop[] = [];
  private readonly policeOfficers: PoliceOfficer[] = [];
  private readonly streetMusicians: Pedestrian[] = [];
  private readonly roadblockVehicles: Vehicle[] = [];
  private readonly roadblockSpikes: RoadblockSpike[] = [];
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
  private heatToastTimer = 0;
  private wantedDecayTimer = 0;
  private backupWaveTimer = 0;
  private roadblockWaveTimer = 0;
  private sustainedChaseTimer = 0;
  private vehicleSmokeTimer = 0;
  private crowdPanicTimer = 0;
  private readonly pursuitVehicles: Vehicle[] = [];
  private readonly aggressiveDrivers: Vehicle[] = [];
  private currentScreenShake = 0;
  private dialogueTimer = 0;
  private dialogueIndex = 0;
  private crowdCullDistance = 130;
  private crowdSimulationFrame = 0;
  private crowdSimulationElapsed = 0;
  private readonly helicopterRoot = new THREE.Group();
  private readonly helicopterBeam = new THREE.Mesh(HELICOPTER_BEAM_GEOMETRY, HELICOPTER_BEAM_MATERIAL);
  private readonly helicopterSearchOrigin = new THREE.Vector3();
  private helicopterElapsed = 0;
  private helicopterEscapeTimer = 0;

  constructor(world: World, audio: Audio) {
    this.world = world;
    this.audio = audio;
    this.createPoliceHelicopter();
    this.combatEffects = new CombatEffects(world.scene);
    this.beggars = new BeggarCrowd(world.scene);
    this.createPoliceOfficerPool();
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
    this.addEastsideCrowd();
    this.addSunnySideCrowd();
    this.addMountainAndBeachCrowd();
    this.addMallCrowd();
    this.addClubCrowd();
    this.addWaterparkCrowd();
    this.addCourtCrowd();
    this.addBankCrowd();
    this.addSunnySideArchetypes(TWIN_CITY_OFFSET_X);
    this.createCashPool();
  }

  get screenShake(): number {
    return this.currentScreenShake;
  }

  get radarHelicopterPosition(): THREE.Vector3 | null {
    return this.helicopterRoot.visible && this.wantedStars >= 5
      ? this.helicopterRoot.position
      : null;
  }

  get cashToastVisible(): boolean {
    return this.cashToastTimer > 0;
  }

  get heatToastVisible(): boolean {
    return this.heatToastTimer > 0;
  }

  showHeatNotice(message: string): void {
    this.heatToast = message;
    this.heatToastTimer = 2.4;
  }

  triggerCrowdPanic(position: THREE.Vector3, radius: number, duration = 3.2, includeSecurity = true): void {
    const radiusSq = radius * radius;
    for (const pedestrian of this.pedestrians) {
      if (pedestrian.dead || pedestrian.knockoutTimer > 0 || pedestrian.respawnTimer > 0) continue;
      if (!includeSecurity && pedestrian.behavior === 'guard') continue;
      this.moveDirection.copy(pedestrian.character.root.position).sub(position).setY(0);
      if (this.moveDirection.lengthSq() > radiusSq) continue;
      if (this.moveDirection.lengthSq() < 0.04) this.moveDirection.set(1, 0, 0);
      pedestrian.panicDirection.copy(this.moveDirection).normalize();
      pedestrian.panicTimer = Math.max(pedestrian.panicTimer, duration);
    }
  }

  reportCrime(heat: number, position: THREE.Vector3, traffic: TrafficManager, label: string): void {
    if (heat <= 0) return;
    const oldStars = this.wantedStars;
    this.wantedHeat = THREE.MathUtils.clamp(this.wantedHeat + heat, 0, 100);
    this.wantedStars = getWantedStarLevel(this.wantedHeat);
    this.wantedDecayTimer = this.getWantedDecayDelay();
    this.heatToast = `${label} · POLICE HEAT ${Math.round(this.wantedHeat)}%`;
    this.heatToastTimer = 2.4;
    const disturbance = /GUNFIRE|ASSAULT|BARREL BLAST|ROADKILL|BANK ROBBERY|VAULT BREACH|STREET BRAWL/.test(label);
    if (disturbance || this.wantedStars > oldStars || this.wantedStars >= 3) {
      const bankIncident = /BANK ROBBERY|VAULT BREACH/.test(label);
      this.triggerCrowdPanic(position, bankIncident ? 58 : 40, bankIncident ? 5 : 3.2, !bankIncident);
    }
    if (this.wantedStars !== oldStars) this.syncWantedResponse(position, traffic);
  }

  coolWantedHeat(amount: number, position: THREE.Vector3, traffic: TrafficManager): void {
    if (amount <= 0 || this.wantedHeat <= 0) return;
    const oldStars = this.wantedStars;
    this.wantedHeat = Math.max(0, this.wantedHeat - amount);
    this.wantedStars = getWantedStarLevel(this.wantedHeat);
    this.wantedDecayTimer = this.wantedStars > 0 ? Math.max(8, this.getWantedDecayDelay()) : 0;
    this.heatToast = `HEAT REDUCED · ${Math.round(this.wantedHeat)}%`;
    this.heatToastTimer = 2.4;
    if (this.wantedStars !== oldStars) this.syncWantedResponse(position, traffic);
  }

  clearWantedHeat(position: THREE.Vector3, traffic: TrafficManager): void {
    this.wantedHeat = 0;
    this.wantedStars = 0;
    this.wantedDecayTimer = 0;
    this.backupWaveTimer = 0;
    this.sustainedChaseTimer = 0;
    this.heatToast = 'SAFEHOUSE · POLICE HEAT CLEARED';
    this.heatToastTimer = 2.8;
    this.syncWantedResponse(position, traffic);
  }

  get bribeCost(): number {
    return this.wantedStars >= 5 ? 1000 : this.wantedStars >= 4 ? 500 : 100;
  }

  setMissionWantedTier(stars: number, position: THREE.Vector3, traffic: TrafficManager, holdSeconds: number): void {
    const wantedStars = THREE.MathUtils.clamp(Math.floor(stars), 0, WANTED_THRESHOLDS.length);
    const oldStars = this.wantedStars;
    this.wantedStars = wantedStars;
    this.wantedHeat = wantedStars === 0
      ? 0
      : Math.min(100, (WANTED_THRESHOLDS[wantedStars - 1] ?? 0) + 11);
    this.wantedDecayTimer = Math.max(0, holdSeconds);
    this.heatToast = `MISSION PURSUIT · WANTED TIER ${wantedStars}`;
    this.heatToastTimer = 2.4;
    if (wantedStars > oldStars) this.triggerCrowdPanic(position, 40, 3.2);
    this.syncWantedResponse(position, traffic);
  }

  spendCash(amount: number, label: string): boolean {
    if (amount <= 0 || this.cashTotal < amount) return false;
    this.cashTotal -= amount;
    this.cashToast = `-$${amount} · ${label}`;
    this.cashToastTimer = 2.4;
    return true;
  }

  awardCash(amount: number, label: string): void {
    if (amount <= 0) return;
    this.cashTotal += amount;
    this.cashToast = `+$${amount} · ${label}`;
    this.cashToastTimer = 2.4;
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
    const musician = driving ? null : this.findNearestMusician(position);
    if (musician && this.distanceSquared(musician.character.root.position, position) <= 3.8 * 3.8) {
      return {
        key: 'E',
        action: 'TIP $5 · BOOST SPRINT REGEN',
        name: 'STREET MUSICIAN',
      };
    }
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
    this.interactionMessage = '';
    const position = traffic.getPlayerPosition(player);
    if (code === 'KeyE' && !traffic.isDriving) {
      const musician = this.findNearestMusician(position);
      if (musician && this.distanceSquared(musician.character.root.position, position) <= 3.8 * 3.8) {
        if (this.cashTotal < 5) {
          this.heatToast = 'A $5 TIP IS NEEDED';
          this.heatToastTimer = 2.4;
          this.interactionMessage = 'YOU NEED $5 TO TIP THE MUSICIAN';
          return true;
        }
        this.cashTotal -= 5;
        this.cashToast = '-$5 · STREET MUSICIAN';
        this.cashToastTimer = 2.4;
        player.grantSprintRegenBoost(24);
        this.audio.playMallChime();
        this.interactionMessage = 'TIP PAID · SPRINT ENERGY REGEN BOOSTED';
        return true;
      }
      if (this.advait) {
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

  getStreetMusicDistanceSquared(position: THREE.Vector3): number {
    let closestDistance = Infinity;
    for (const pedestrian of this.streetMusicians) {
      closestDistance = Math.min(
        closestDistance,
        this.distanceSquared(pedestrian.character.root.position, position),
      );
    }
    return closestDistance;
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

  shootAt(origin: THREE.Vector3, direction: THREE.Vector3, hitPoint: THREE.Vector3, maxDistance = 90): boolean {
    this.gunForward.copy(direction);
    if (this.gunForward.lengthSq() < 0.0001) return false;
    this.gunForward.normalize();
    let closest: Pedestrian | null = null;
    let closestOfficer: PoliceOfficer | null = null;
    let closestAlong = maxDistance;

    for (const officer of this.policeOfficers) {
      if (!officer.active || !officer.character.root.visible) continue;
      this.targetPosition.copy(officer.character.root.position);
      this.targetPosition.y += 1.05;
      this.punchRelative.copy(this.targetPosition).sub(origin);
      const along = this.punchRelative.dot(this.gunForward);
      if (along <= 0 || along >= closestAlong) continue;
      const perpendicularSq = this.punchRelative.lengthSq() - along * along;
      if (perpendicularSq > 0.62 * 0.62) continue;
      closestOfficer = officer;
      closest = null;
      closestAlong = along;
    }

    for (const pedestrian of this.pedestrians) {
      if (!pedestrian.character.root.visible
        || pedestrian.dead
        || pedestrian.knockoutTimer > 0
        || pedestrian.respawnTimer > 0) continue;
      this.targetPosition.copy(pedestrian.character.root.position);
      this.targetPosition.y += 1.05;
      this.punchRelative.copy(this.targetPosition).sub(origin);
      const along = this.punchRelative.dot(this.gunForward);
      if (along <= 0 || along >= closestAlong) continue;
      const perpendicularSq = this.punchRelative.lengthSq() - along * along;
      if (perpendicularSq > 0.62 * 0.62) continue;
      closest = pedestrian;
      closestOfficer = null;
      closestAlong = along;
    }

    hitPoint.copy(origin).addScaledVector(this.gunForward, closestAlong);
    if (closestOfficer) {
      const position = closestOfficer.character.root.position;
      closestOfficer.health -= 36;
      closestOfficer.character.flashOnHit();
      if (closestOfficer.health <= 0) {
        this.combatEffects.spawnBlood(position.x, 0.16, position.z);
        this.dismissOfficer(closestOfficer);
      }
      this.currentScreenShake = Math.max(this.currentScreenShake, 0.32);
      this.audio.playPedestrianImpact(3);
      return true;
    }
    if (!closest) return false;
    this.knockOutPedestrian(closest, this.gunForward, 2.8, 8);
    this.dropCash(closest.character.root.position);
    this.spawnBloodForPedestrian(closest);
    this.currentScreenShake = Math.max(this.currentScreenShake, 0.32);
    this.audio.playPedestrianImpact(3);
    return true;
  }

  update(
    deltaTime: number,
    player: Player,
    traffic: TrafficManager,
    playerCullBounds?: THREE.Box3,
    playerPositionOverride?: THREE.Vector3,
    targetIsVehicle = false,
    damageTarget?: (amount: number, impact: THREE.Vector3) => number | void,
    playerForward?: THREE.Vector3,
  ): void {
    const dt = Math.min(deltaTime, 0.04);
    this.crowdSimulationFrame++;
    this.crowdSimulationElapsed += dt;
    const distantCrowdDt = this.crowdSimulationFrame % 3 === 0
      ? this.crowdSimulationElapsed
      : 0;
    if (distantCrowdDt > 0) this.crowdSimulationElapsed = 0;
    const playerPosition = traffic.getPlayerPosition(player, playerPositionOverride);
    const activeDistanceSquared = Math.min(130, this.crowdCullDistance) ** 2;
    const responseForward = this.lastPlayerForward;
    if (playerForward) responseForward.copy(playerForward);
    responseForward.setY(0);
    if (responseForward.lengthSq() < 0.001) responseForward.set(0, 0, -1);
    responseForward.normalize();
    this.updateDialogue(dt);
    this.updatePassengers(player, traffic);
    this.currentScreenShake = Math.max(0, this.currentScreenShake - dt * 3.8);
    this.cashToastTimer = Math.max(0, this.cashToastTimer - dt);
    this.heatToastTimer = Math.max(0, this.heatToastTimer - dt);
    this.vehicleSmokeTimer = Math.max(0, this.vehicleSmokeTimer - dt);
    this.wantedDecayTimer = Math.max(0, this.wantedDecayTimer - dt);
    this.updateDisabledPoliceVehicle(playerPosition, traffic);
    this.updateHelicopter(dt, playerPosition, traffic);
    const policeNearby = this.pursuitVehicles.some((vehicle) => {
      const dx = vehicle.position.x - playerPosition.x;
      const dz = vehicle.position.z - playerPosition.z;
      return dx * dx + dz * dz < 56 * 56;
    });
    if (this.wantedStars >= 2 && policeNearby) {
      this.sustainedChaseTimer += dt;
      if (this.sustainedChaseTimer >= 9) {
        this.sustainedChaseTimer -= 9;
        const oldStars = this.wantedStars;
        this.wantedHeat = Math.min(100, this.wantedHeat + 2.5);
        this.wantedStars = getWantedStarLevel(this.wantedHeat);
        if (this.wantedStars !== oldStars) this.syncWantedResponse(playerPosition, traffic);
      }
    } else {
      this.sustainedChaseTimer = Math.max(0, this.sustainedChaseTimer - dt * 1.4);
    }
    if (this.wantedDecayTimer === 0 && this.wantedHeat > 0) {
      const oldStars = this.wantedStars;
      const decayRate = this.wantedStars >= 5
        ? policeNearby ? 0.12 : 1.2
        : this.wantedStars === 4
          ? policeNearby ? 0.24 : 1.8
          : policeNearby ? 0.45 : 4.5;
      this.wantedHeat = Math.max(0, this.wantedHeat - dt * decayRate);
      this.wantedStars = getWantedStarLevel(this.wantedHeat);
      if (this.wantedStars !== oldStars) this.syncWantedResponse(playerPosition, traffic);
    }
    if (this.wantedStars >= 4) {
      this.backupWaveTimer = Math.max(0, this.backupWaveTimer - dt);
      if (this.backupWaveTimer === 0) {
        this.syncWantedResponse(playerPosition, traffic);
        this.backupWaveTimer = this.wantedStars >= 5 ? 7 : 12;
      }
    } else {
      this.backupWaveTimer = 0;
    }
    this.updateRoadblocks(dt, playerPosition, traffic, responseForward);
    this.updatePoliceOfficers(dt, playerPosition, targetIsVehicle, damageTarget, player, traffic);
    if (this.wantedStars >= 3) {
      this.crowdPanicTimer -= dt;
      if (this.crowdPanicTimer <= 0) {
        this.triggerCrowdPanic(playerPosition, 28, 2.4, false);
        this.crowdPanicTimer = 2.8;
      }
    } else {
      this.crowdPanicTimer = 0;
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
          <= activeDistanceSquared;
      member.character.root.visible = inRange;
      if (!inRange) continue;
      const memberDistanceSq = this.distanceSquared(member.character.root.position, playerPosition);
      if (!member.recruited && memberDistanceSq > 55 * 55 && distantCrowdDt === 0) continue;
      const memberDt = member.recruited || memberDistanceSq <= 55 * 55 ? dt : distantCrowdDt;
      member.character.setLowDetail(
        memberDistanceSq > 18 * 18,
      );
      if (member.recruited) this.followMember(member, player, playerPosition, dt);
      else if (member.character === this.advait) member.character.update(memberDt, 0);
      else if (member.danceOnSpot) member.character.update(memberDt, 0, false, false, true);
      else this.patrol(member.character, member.plan, memberDt, false);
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
    const parkDx = playerPosition.x - WATERPARK_CENTER_X;
    const parkDz = playerPosition.z - WATERPARK_CENTER_Z;
    const nearWaterpark = Math.abs(parkDx) <= WATERPARK_HALF_EXTENT + 35
      && Math.abs(parkDz) <= WATERPARK_HALF_EXTENT + 35;
    const basketballDistanceSq = (playerPosition.x - BASKETBALL_COURT.x) ** 2
      + (playerPosition.z - BASKETBALL_COURT.z) ** 2;
    const soccerDistanceSq = (playerPosition.x - SOCCER_COURT.x) ** 2
      + (playerPosition.z - SOCCER_COURT.z) ** 2;
    const nearCourt = Math.min(basketballDistanceSq, soccerDistanceSq) <= 48 * 48;
    const bankDx = playerPosition.x - BANK_CENTER_X;
    const bankDz = playerPosition.z - BANK_CENTER_Z;
    const nearBank = bankDx * bankDx + bankDz * bankDz <= 58 * 58;
    const insideBank = Math.abs(bankDx) < BANK_HALF_WIDTH - 0.3
      && Math.abs(bankDz) < BANK_HALF_DEPTH - 0.4
      && playerPosition.y < 4;
    for (const pedestrian of this.pedestrians) {
      const position = pedestrian.character.root.position;
      if (pedestrian.dead && pedestrian.knockoutTimer <= 0) {
        pedestrian.respawnTimer = Math.max(0, pedestrian.respawnTimer - dt);
        if (pedestrian.respawnTimer === 0) this.respawnPedestrian(pedestrian, playerPosition);
        pedestrian.character.root.visible = false;
        if (pedestrian.dead) continue;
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
          : pedestrian.kind === 'waterpark'
            ? nearWaterpark
            : pedestrian.kind === 'court'
              ? nearCourt
              : pedestrian.kind === 'bank'
                ? nearBank && (!pedestrian.interiorOnly || insideBank)
                : true;
      const inRange = sceneActive && nearby <= activeDistanceSquared;
      pedestrian.character.root.visible = inRange;
      if (!inRange) continue;
      if (nearby > 55 * 55 && distantCrowdDt === 0) continue;
      const pedestrianDt = nearby <= 55 * 55 ? dt : distantCrowdDt;
      pedestrian.lowDetail = pedestrian.archetype !== undefined || nearby > 16 * 16;
      pedestrian.character.setLowDetail(pedestrian.lowDetail);
      pedestrian.threatScanTimer -= pedestrianDt;
      const scanThreats = pedestrian.threatScanTimer <= 0;
      if (scanThreats) pedestrian.threatScanTimer = nearby > 30 * 30 ? 0.36 : 0.18;
      this.updatePedestrian(pedestrian, traffic, pedestrianDt, playerPosition, scanThreats);
      pedestrian.character.root.visible = inRange;
    }

    const srikarDistanceSq = this.distanceSquared(this.srikar.root.position, playerPosition);
    const srikarInRange = srikarDistanceSq <= activeDistanceSquared;
    this.srikar.root.visible = srikarInRange;
    this.vipCar.visible = srikarInRange;
    if (srikarInRange && (srikarDistanceSq <= 55 * 55 || distantCrowdDt > 0)) {
      const srikarDt = srikarDistanceSq <= 55 * 55 ? dt : distantCrowdDt;
      this.srikar.setLowDetail(srikarDistanceSq > 18 * 18);
      this.srikar.update(srikarDt, 0, this.srikarReactionTimer > 0);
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
    for (let i = 0; i < 96; i++) {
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
      const behavior: CrowdBehavior = i % 19 === 0 ? 'chat' : 'walk';
      this.spawnCrowdMember(
        `Walker ${i + 1}`,
        position,
        plan,
        'street',
        behavior,
        { outfit: palette[0], accent: palette[1], pants: i % 2 === 0 ? 0x374151 : 0x55464c },
      );
    }
  }

  private addEastsideCrowd(): void {
    for (let index = 0; index < 14; index++) {
      const axis = index % 2 === 0 ? 'x' : 'z';
      const side = index % 4 < 2 ? 1 : -1;
      const plan: PatrolPlan = axis === 'x'
        ? {
          axis,
          line: EAST_DISTRICT_ROAD_CENTERS_Z[(index * 3) % EAST_DISTRICT_ROAD_CENTERS_Z.length] + side * WALKWAY_OFFSET,
          along: 460 + ((index * 53) % 360),
          low: 450,
          high: 830,
          direction: index % 3 === 0 ? -1 : 1,
          speed: 0.82 + (index % 5) * 0.13,
        }
        : {
          axis,
          line: EAST_DISTRICT_ROAD_CENTERS_X[(index * 2 + 1) % EAST_DISTRICT_ROAD_CENTERS_X.length] + side * WALKWAY_OFFSET,
          along: -380 + ((index * 97) % 760),
          low: -410,
          high: 410,
          direction: index % 3 === 0 ? -1 : 1,
          speed: 0.78 + (index % 5) * 0.15,
        };
      const position = axis === 'x'
        ? new THREE.Vector3(plan.along, 0, plan.line)
        : new THREE.Vector3(plan.line, 0, plan.along);
      const palette = PEDESTRIAN_COLORS[(index * 5 + 3) % PEDESTRIAN_COLORS.length];
      this.spawnCrowdMember(
        `Eastside resident ${index + 1}`,
        position,
        plan,
        'street',
        index % 7 === 0 ? 'chat' : 'walk',
        {
          outfit: palette[0],
          accent: palette[1],
          pants: PEDESTRIAN_COLORS[(index + 7) % PEDESTRIAN_COLORS.length][0],
        },
      );
    }

    const parkVisitors = [
      { x: 540, z: -180 },
      { x: 700, z: 60 },
      { x: 540, z: 300 },
    ];
    for (let parkIndex = 0; parkIndex < parkVisitors.length; parkIndex++) {
      const park = parkVisitors[parkIndex];
      for (let visitor = 0; visitor < 2; visitor++) {
        const position = new THREE.Vector3(
          park.x + (visitor === 0 ? -3.2 : 3.2),
          0,
          park.z + 8.5,
        );
        const palette = PEDESTRIAN_COLORS[(parkIndex * 4 + visitor + 5) % PEDESTRIAN_COLORS.length];
        this.spawnCrowdMember(
          `Eastside park visitor ${parkIndex * 2 + visitor + 1}`,
          position,
          this.stationaryPlan(position, 1.2),
          'street',
          visitor === 0 ? 'hangout' : 'chat',
          { outfit: palette[0], accent: palette[1], pants: 0x384554 },
        );
      }
    }
  }

  private addSunnySideCrowd(): void {
    const shopkeepers = [
      {
        name: 'Vance Customs attendant',
        position: new THREE.Vector3(620, 0, -137.4),
        outfit: 0x263e50,
        accent: 0xf2bd55,
      },
      {
        name: 'Ramen bar cook',
        position: new THREE.Vector3(695.6, 0, -18.3),
        outfit: 0x7d344f,
        accent: 0xffc15c,
      },
      {
        name: 'Neon Mart clerk',
        position: new THREE.Vector3(704.4, 0, -18.3),
        outfit: 0x226675,
        accent: 0x58ede7,
      },
    ];
    for (const shopkeeper of shopkeepers) {
      this.spawnCrowdMember(
        shopkeeper.name,
        shopkeeper.position,
        this.stationaryPlan(shopkeeper.position, 0.2),
        'street',
        'guard',
        { outfit: shopkeeper.outfit, accent: shopkeeper.accent, pants: 0x303744 },
        false,
        Math.PI,
      );
    }

    const hangouts: Array<{
      name: string;
      position: THREE.Vector3;
      behavior: CrowdBehavior;
      facingYaw?: number;
      look: CharacterLook;
    }> = [
      {
        name: 'Ramen bar regular',
        position: new THREE.Vector3(694.2, 0, -9.7),
        behavior: 'chat',
        look: { outfit: 0x5d536b, accent: 0xf0b556, pants: 0x394252 },
      },
      {
        name: 'Cafe guest',
        position: new THREE.Vector3(697, 0, -9.7),
        behavior: 'eat',
        look: { outfit: 0x467c73, accent: 0xd9b7a3, pants: 0x353c49 },
      },
      {
        name: 'Food truck diner 1',
        position: new THREE.Vector3(611.6, 0, 104.1),
        behavior: 'eat',
        look: { outfit: 0x8b4857, accent: 0x9bd1db, pants: 0x41404b },
      },
      {
        name: 'Food truck diner 2',
        position: new THREE.Vector3(628.4, 0, 105.9),
        behavior: 'chat',
        look: { outfit: 0x3c7581, accent: 0xd3c58d, pants: 0x394252 },
      },
      {
        name: 'Zen plaza visitor 1',
        position: new THREE.Vector3(775.3, 0, 340),
        behavior: 'hangout',
        facingYaw: -Math.PI / 2,
        look: { outfit: 0x6a8b63, accent: 0xead8a8, pants: 0x39463d },
      },
      {
        name: 'Zen plaza visitor 2',
        position: new THREE.Vector3(784.7, 0, 340),
        behavior: 'chat',
        facingYaw: Math.PI / 2,
        look: { outfit: 0x685e95, accent: 0xe2a878, pants: 0x384554 },
      },
      {
        name: 'Fountain watcher',
        position: new THREE.Vector3(780, 0, 331.5),
        behavior: 'hangout',
        facingYaw: Math.PI,
        look: { outfit: 0x4f7c91, accent: 0xe9b756, pants: 0x374151 },
      },
      {
        name: 'Court spectator 1',
        position: new THREE.Vector3(734.2, 0.48, 223.4),
        behavior: 'spectate',
        facingYaw: -Math.PI / 2,
        look: { outfit: 0x354c82, accent: 0xe89c66, pants: 0x29354b },
      },
      {
        name: 'Court spectator 2',
        position: new THREE.Vector3(734.2, 0.86, 222.88),
        behavior: 'cheer',
        facingYaw: -Math.PI / 2,
        look: { outfit: 0x9a607d, accent: 0xd3a675, pants: 0x29354b },
      },
      {
        name: 'Court spectator 3',
        position: new THREE.Vector3(734.2, 1.24, 222.36),
        behavior: 'spectate',
        facingYaw: -Math.PI / 2,
        look: { outfit: 0x62527b, accent: 0xf0bc77, pants: 0x29354b },
      },
      {
        name: 'Metro commuter 1',
        position: new THREE.Vector3(772.14, 0, 64),
        behavior: 'walk',
        look: { outfit: 0x467c73, accent: 0xd9b7a3, pants: 0x303744 },
      },
      {
        name: 'Metro commuter 2',
        position: new THREE.Vector3(787.86, 0, 70),
        behavior: 'walk',
        look: { outfit: 0x9b6557, accent: 0xf0d4b8, pants: 0x3e4655 },
      },
    ];
    for (let index = 0; index < hangouts.length; index++) {
      const visitor = hangouts[index];
      this.spawnCrowdMember(
        visitor.name,
        visitor.position,
        this.stationaryPlan(visitor.position, 0.35),
        'street',
        visitor.behavior,
        visitor.look,
        false,
        visitor.facingYaw,
      );
    }

    const crossings = [
      { x: 720, z: -280 },
      { x: 640, z: 80 },
      { x: 760, z: 240 },
      { x: 800, z: 360 },
    ];
    for (let index = 0; index < crossings.length; index++) {
      const crossing = crossings[index];
      const palette = PEDESTRIAN_COLORS[(index * 3 + 4) % PEDESTRIAN_COLORS.length];
      const acrossX: PatrolPlan = {
        axis: 'x',
        line: crossing.z,
        along: crossing.x - 13,
        low: crossing.x - 13,
        high: crossing.x + 13,
        direction: index % 2 === 0 ? 1 : -1,
        speed: 0.95,
      };
      this.spawnCrowdMember(
        `Crosswalk pedestrian ${index * 2 + 1}`,
        new THREE.Vector3(acrossX.along, 0, acrossX.line),
        acrossX,
        'street',
        'walk',
        { outfit: palette[0], accent: palette[1], pants: 0x374151 },
      );
      const acrossZ: PatrolPlan = {
        axis: 'z',
        line: crossing.x,
        along: crossing.z - 13,
        low: crossing.z - 13,
        high: crossing.z + 13,
        direction: index % 2 === 0 ? -1 : 1,
        speed: 0.9,
      };
      this.spawnCrowdMember(
        `Crosswalk pedestrian ${index * 2 + 2}`,
        new THREE.Vector3(acrossZ.line, 0, acrossZ.along),
        acrossZ,
        'street',
        'walk',
        { outfit: palette[1], accent: palette[0], pants: 0x454451 },
      );
    }
    this.addSunnySideArchetypes();
  }

  private addSunnySideArchetypes(offsetX = 0): void {
    const skaters = [
      { name: 'Sunny Side skater 1', x: 735, z: 216, axis: 'x' as const, line: 216, low: 733, high: 747, speed: 2.15 },
      { name: 'Sunny Side skater 2', x: 743, z: 224, axis: 'z' as const, line: 743, low: 213, high: 227, speed: 1.9 },
      { name: 'Plaza walkway skater', x: 758, z: 208, axis: 'x' as const, line: 208, low: 751, high: 770, speed: 1.8 },
    ];
    for (const [index, skater] of skaters.entries()) {
      const position = new THREE.Vector3(skater.x + offsetX, 0, skater.z);
      const pedestrian = this.spawnCrowdMember(
        skater.name,
        position,
        {
          axis: skater.axis,
          line: skater.axis === 'x' ? skater.line : skater.line + offsetX,
          along: skater.axis === 'x' ? skater.x + offsetX : skater.z,
          low: skater.axis === 'x' ? skater.low + offsetX : skater.low,
          high: skater.axis === 'x' ? skater.high + offsetX : skater.high,
          direction: index % 2 === 0 ? 1 : -1,
          speed: skater.speed,
        },
        'street',
        'walk',
        {
          outfit: index === 1 ? 0x9a607d : 0x354c82,
          accent: index === 1 ? 0xd3a675 : 0xe89c66,
          pants: 0x29354b,
          scale: 1.04,
        },
      );
      pedestrian.archetype = 'skater';
      pedestrian.lowDetail = true;
      pedestrian.character.setLowDetail(true);
      this.addSkaterVisuals(pedestrian);
    }

    const musicians = [
      { name: 'Park street musician', x: 775.5, z: 334.2, yaw: Math.PI },
      { name: 'Metro plaza musician', x: 793.2, z: 63.5, yaw: -Math.PI / 2 },
    ];
    for (const musician of musicians) {
      const position = new THREE.Vector3(musician.x + offsetX, 0, musician.z);
      const pedestrian = this.spawnCrowdMember(
        musician.name,
        position,
        this.stationaryPlan(position, 0.18),
        'street',
        'hangout',
        {
          outfit: 0x4f7c91,
          accent: 0xe9b756,
          pants: 0x374151,
          scale: 1.04,
        },
        false,
        musician.yaw,
      );
      pedestrian.archetype = 'musician';
      pedestrian.lowDetail = true;
      pedestrian.character.setLowDetail(true);
      this.addMusicianVisuals(pedestrian);
      this.streetMusicians.push(pedestrian);
    }

    const courierRoute = [
      [704, -28], [712, -28], [712, 32], [672, 32], [672, 72], [632, 72],
      [632, 92], [620, 108], [632, 92], [648, 72], [672, 72], [672, 32],
      [712, 32], [712, -28],
    ].map(([x, z]) => new THREE.Vector3(x! + offsetX, 0, z!));
    for (const [index, routeIndex] of [0, 5, 9].entries()) {
      const position = courierRoute[routeIndex];
      if (!position) continue;
      const pedestrian = this.spawnCrowdMember(
        `Sunny Side delivery courier ${index + 1}`,
        position.clone(),
        this.stationaryPlan(position, 0.4),
        'street',
        'walk',
        {
          outfit: 0x467c73,
          accent: 0xd9b7a3,
          pants: 0x303744,
          scale: 1.04,
        },
      );
      pedestrian.archetype = 'courier';
      pedestrian.routePoints = courierRoute;
      pedestrian.routeIndex = routeIndex + 1;
      pedestrian.lowDetail = true;
      pedestrian.character.setLowDetail(true);
      this.addCourierVisuals(pedestrian);
    }
  }

  private addSkaterVisuals(pedestrian: Pedestrian): void {
    const board = new THREE.Group();
    const deck = new THREE.Mesh(VOXEL_PROP_GEOMETRY, PROP_BOARD_MATERIAL);
    deck.scale.set(1.34, 0.1, 0.42);
    deck.position.set(0, 0.14, 0.12);
    const wheels = new THREE.InstancedMesh(VOXEL_WHEEL_GEOMETRY, PROP_WHEEL_MATERIAL, 4);
    const dummy = new THREE.Object3D();
    let index = 0;
    for (const x of [-0.39, 0.39]) {
      for (const z of [-0.27, 0.27]) {
        dummy.position.set(x, 0.075, z + 0.12);
        dummy.rotation.set(0, 0, Math.PI / 2);
        dummy.updateMatrix();
        wheels.setMatrixAt(index++, dummy.matrix);
      }
    }
    wheels.instanceMatrix.needsUpdate = true;
    board.add(deck, wheels);
    pedestrian.character.root.add(board);
    pedestrian.visualRoot = board;
  }

  private addMusicianVisuals(pedestrian: Pedestrian): void {
    const props = new THREE.Group();
    const guitar = new THREE.Group();
    const body = new THREE.Mesh(VOXEL_PROP_GEOMETRY, PROP_GUITAR_MATERIAL);
    body.scale.set(0.34, 0.48, 0.14);
    body.position.set(0.32, 0.95, -0.28);
    const neck = new THREE.Mesh(VOXEL_PROP_GEOMETRY, PROP_DARK_MATERIAL);
    neck.scale.set(0.11, 0.68, 0.1);
    neck.position.set(0.32, 1.42, -0.28);
    guitar.add(body, neck);
    guitar.rotation.z = -0.18;
    props.add(guitar);

    const tipJar = new THREE.Mesh(VOXEL_WHEEL_GEOMETRY, PROP_TIP_JAR_MATERIAL);
    tipJar.scale.set(1.25, 1.2, 1.25);
    tipJar.position.set(-0.68, 0.22, -0.16);
    props.add(tipJar);
    pedestrian.character.root.add(props);
    pedestrian.visualRoot = props;
  }

  private addCourierVisuals(pedestrian: Pedestrian): void {
    const props = new THREE.Group();
    const backpack = new THREE.Mesh(VOXEL_PROP_GEOMETRY, PROP_COURIER_MATERIAL);
    backpack.scale.set(0.57, 0.65, 0.32);
    backpack.position.set(0, 1.24, 0.28);
    const bagPanel = new THREE.Mesh(VOXEL_PROP_GEOMETRY, PROP_TIP_JAR_MATERIAL);
    bagPanel.scale.set(0.28, 0.12, 0.035);
    bagPanel.position.set(0, 1.34, 0.45);
    props.add(backpack, bagPanel);

    const scooter = new THREE.Group();
    const deck = new THREE.Mesh(VOXEL_PROP_GEOMETRY, PROP_DARK_MATERIAL);
    deck.scale.set(0.32, 0.12, 1.15);
    deck.position.set(0, 0.24, -0.05);
    const stem = new THREE.Mesh(VOXEL_PROP_GEOMETRY, PROP_DARK_MATERIAL);
    stem.scale.set(0.11, 0.8, 0.12);
    stem.position.set(0, 0.62, -0.5);
    const handle = new THREE.Mesh(VOXEL_PROP_GEOMETRY, PROP_COURIER_MATERIAL);
    handle.scale.set(0.62, 0.08, 0.1);
    handle.position.set(0, 1.03, -0.5);
    const wheels = new THREE.InstancedMesh(VOXEL_WHEEL_GEOMETRY, PROP_WHEEL_MATERIAL, 2);
    const dummy = new THREE.Object3D();
    for (let index = 0; index < 2; index++) {
      dummy.position.set(0, 0.2, index === 0 ? -0.53 : 0.54);
      dummy.rotation.set(0, 0, Math.PI / 2);
      dummy.updateMatrix();
      wheels.setMatrixAt(index, dummy.matrix);
    }
    wheels.instanceMatrix.needsUpdate = true;
    scooter.add(deck, stem, handle, wheels);
    scooter.visible = false;
    props.add(scooter);
    pedestrian.character.root.add(props);
    pedestrian.visualRoot = props;
    pedestrian.rideVisual = scooter;
  }

  private addMountainAndBeachCrowd(): void {
    const mountainStops: Array<[number, number]> = [
      [12, -518],
      [-58, -562],
      [-158, -592],
      [-202, -656],
      [-154, -718],
      [-34, -748],
      [115, -790],
      [158, -895],
    ];
    for (const [index, [x, z]] of mountainStops.entries()) {
      const position = new THREE.Vector3(x, this.world.getGroundHeight(x, z) ?? 0, z);
      const palette = PEDESTRIAN_COLORS[(index * 3 + 2) % PEDESTRIAN_COLORS.length];
      this.spawnCrowdMember(
        `Mountain pass hiker ${index + 1}`,
        position,
        this.stationaryPlan(position, 0.8),
        'street',
        index % 3 === 0 ? 'chat' : 'hangout',
        { outfit: palette[0], accent: palette[1], pants: 0x39463d },
      );
    }

    const beachVisitors = [
      { x: -315, z: COASTAL_BOARDWALK_Z, name: 'Boardwalk visitor 1', swimwear: false },
      { x: -105, z: COASTAL_BOARDWALK_Z, name: 'Boardwalk visitor 2', swimwear: false },
      { x: 105, z: COASTAL_BOARDWALK_Z, name: 'Boardwalk visitor 3', swimwear: false },
      { x: 315, z: COASTAL_BOARDWALK_Z, name: 'Boardwalk visitor 4', swimwear: false },
      { x: -72, z: COASTAL_BEACH_START_Z + 24, name: 'Beachgoer 1', swimwear: true },
      { x: -24, z: COASTAL_BEACH_START_Z + 54, name: 'Beachgoer 2', swimwear: true },
      { x: 24, z: COASTAL_BEACH_START_Z + 24, name: 'Beachgoer 3', swimwear: true },
      { x: 72, z: COASTAL_BEACH_START_Z + 54, name: 'Beachgoer 4', swimwear: true },
    ];
    for (const [index, visitor] of beachVisitors.entries()) {
      const onBoardwalk = !visitor.swimwear;
      const position = new THREE.Vector3(visitor.x, onBoardwalk ? 0.33 : 0, visitor.z);
      const palette = PEDESTRIAN_COLORS[(index * 5 + 4) % PEDESTRIAN_COLORS.length];
      this.spawnCrowdMember(
        visitor.name,
        position,
        this.stationaryPlan(position, 0.9),
        'street',
        index % 2 === 0 ? 'hangout' : 'chat',
        {
          outfit: palette[0],
          accent: palette[1],
          pants: onBoardwalk ? 0x394653 : 0xf2bd61,
          swimwear: visitor.swimwear,
        },
      );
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
      for (let i = 0; i < 7; i++) {
        const route = routes[i % routes.length];
        const routeSlot = Math.floor(i / routes.length);
        const along = route.low + (route.high - route.low) * ((routeSlot + floor) % 3) / 2;
        const plan: PatrolPlan = {
          ...route,
          direction: (floor + i) % 2 === 0 ? 1 : -1,
          speed: 0.62 + ((floor + i) % 4) * 0.12,
          along,
        };
        const position = plan.axis === 'x'
          ? new THREE.Vector3(along, floorY, plan.line)
          : new THREE.Vector3(plan.line, floorY, along);
        const palette = PEDESTRIAN_COLORS[(floor * 3 + i + 2) % PEDESTRIAN_COLORS.length];
        this.spawnCrowdMember(
          `Mall shopper ${floor * 7 + i + 1}`,
          position,
          plan,
          'mall',
          i % 6 === 0 ? 'chat' : 'walk',
          {
            outfit: palette[0],
            accent: palette[1],
            pants: PEDESTRIAN_COLORS[(floor + i + 5) % PEDESTRIAN_COLORS.length][0],
            partyDress: (floor + i) % 9 === 0,
          },
        );
      }
    }
  }

  private addClubCrowd(): void {
    for (let i = 0; i < 9; i++) {
      const position = new THREE.Vector3(15 + (i % 5) * 2.4, 0, -24 + Math.floor(i / 5) * 7.5);
      const palette = PEDESTRIAN_COLORS[(i * 5 + 3) % PEDESTRIAN_COLORS.length];
      this.spawnCrowdMember(
        `Clubgoer ${i + 1}`,
        position,
        this.stationaryPlan(position, 0.3),
        'club',
        i % 4 === 0 ? 'hangout' : 'dance',
        { outfit: palette[0], accent: palette[1], partyDress: i % 3 === 0 },
      );
    }
    for (let index = 0; index < 4; index++) {
      const side = index % 2 === 0 ? -1 : 1;
      const position = new THREE.Vector3(20 + side * (7.5 + Math.floor(index / 2) * 1.4), 0, -11.5);
      this.spawnCrowdMember(
        `Neon Club security ${index + 1}`,
        position,
        this.stationaryPlan(position, 0.2),
        'club',
        'guard',
        { outfit: 0x172b3b, accent: 0x55cddd, pants: 0x202c36 },
      );
    }
  }

  private addWaterparkCrowd(): void {
    const visitors: Array<{
      name: string;
      x: number;
      z: number;
      behavior: CrowdBehavior;
      swimwear?: boolean;
      lifeguard?: boolean;
    }> = [
      { name: 'Wave pool swimmer 1', x: -24, z: -102, behavior: 'swim', swimwear: true },
      { name: 'Wave pool swimmer 2', x: -13, z: -91, behavior: 'swim', swimwear: true },
      { name: 'Wave pool swimmer 3', x: -2, z: -108, behavior: 'swim', swimwear: true },
      { name: 'Wave pool swimmer 4', x: 12, z: -94, behavior: 'swim', swimwear: true },
      { name: 'Wave pool swimmer 5', x: 24, z: -104, behavior: 'swim', swimwear: true },
      { name: 'Wave pool swimmer 6', x: 1, z: -88, behavior: 'swim', swimwear: true },
      { name: 'Arcade guest 1', x: -93, z: 31, behavior: 'hangout' },
      { name: 'Arcade guest 2', x: -84, z: 38, behavior: 'chat' },
      { name: 'Arcade guest 3', x: -67, z: 31, behavior: 'hangout' },
      { name: 'Arcade guest 4', x: -82, z: 40, behavior: 'chat' },
      { name: 'Arcade guest 5', x: -91, z: 46, behavior: 'walk' },
      { name: 'Arcade guest 6', x: -62, z: 23, behavior: 'walk' },
      { name: 'Patio guest 1', x: 60, z: 42, behavior: 'chat' },
      { name: 'Patio guest 2', x: 62, z: 44, behavior: 'hangout' },
      { name: 'Patio guest 3', x: 84, z: 42, behavior: 'chat' },
      { name: 'Patio guest 4', x: 86, z: 44, behavior: 'hangout' },
      { name: 'Patio guest 5', x: 72, z: 68, behavior: 'walk' },
      { name: 'Patio guest 6', x: 52, z: 55, behavior: 'walk' },
      { name: 'Waterpark lifeguard 1', x: -43, z: -79, behavior: 'guard', lifeguard: true },
      { name: 'Waterpark lifeguard 2', x: 43, z: -79, behavior: 'guard', lifeguard: true },
      { name: 'Waterpark visitor 1', x: -7, z: 98, behavior: 'walk', swimwear: true },
      { name: 'Waterpark visitor 2', x: 5, z: 100, behavior: 'chat', swimwear: true },
      { name: 'Waterpark visitor 3', x: -20, z: 103, behavior: 'hangout', swimwear: true },
      { name: 'Waterpark visitor 4', x: 20, z: 103, behavior: 'hangout', swimwear: true },
    ];
    for (const [index, visitor] of visitors.entries()) {
      const position = new THREE.Vector3(
        WATERPARK_CENTER_X + visitor.x,
        visitor.behavior === 'swim' ? 0.28 : visitor.lifeguard ? 2.45 : 0,
        WATERPARK_CENTER_Z + visitor.z,
      );
      const palette = visitor.lifeguard
        ? [0xf3f0e2, 0xf04452]
        : visitor.swimwear
          ? PEDESTRIAN_COLORS[(index + 4) % PEDESTRIAN_COLORS.length]
          : PEDESTRIAN_COLORS[(index * 3 + 1) % PEDESTRIAN_COLORS.length];
      const plan = visitor.behavior === 'walk'
        ? this.stationaryPlan(position, 1.3)
        : this.stationaryPlan(position, 0.35);
      this.spawnCrowdMember(
        visitor.name,
        position,
        plan,
        'waterpark',
        visitor.behavior,
        {
          outfit: palette[0],
          accent: palette[1],
          pants: visitor.lifeguard ? 0x273342 : visitor.swimwear ? 0xf5a239 : PEDESTRIAN_COLORS[(index + 8) % PEDESTRIAN_COLORS.length][0],
          swimwear: visitor.swimwear,
        },
      );
    }
  }

  private addCourtCrowd(): void {
    const basketballSpectators = [
      [-20, -7], [-20, 1], [-20, 8], [20, -8], [20, 0], [20, 8],
    ];
    for (let index = 0; index < basketballSpectators.length; index++) {
      const [offsetX, offsetZ] = basketballSpectators[index];
      const position = new THREE.Vector3(
        BASKETBALL_COURT.x + offsetX,
        0,
        BASKETBALL_COURT.z + offsetZ,
      );
      const palette = PEDESTRIAN_COLORS[(index * 2 + 5) % PEDESTRIAN_COLORS.length];
      this.spawnCrowdMember(
        `Basketball spectator ${index + 1}`,
        position,
        this.stationaryPlan(position, 0.45),
        'court',
        index % 3 === 0 ? 'cheer' : 'spectate',
        { outfit: palette[0], accent: palette[1], pants: 0x29354b },
        false,
        index < 3 ? Math.PI / 2 : -Math.PI / 2,
      );
    }

    const soccerSpectators = [
      [-36, -16], [-36, -8], [-36, 0], [-36, 8], [-36, 16],
      [36, -16], [36, -8], [36, 0], [36, 8], [36, 16],
    ];
    for (let index = 0; index < soccerSpectators.length; index++) {
      const [offsetX, offsetZ] = soccerSpectators[index];
      const position = new THREE.Vector3(
        SOCCER_COURT.x + offsetX,
        0,
        SOCCER_COURT.z + offsetZ,
      );
      const palette = PEDESTRIAN_COLORS[(index * 5 + 2) % PEDESTRIAN_COLORS.length];
      this.spawnCrowdMember(
        `Football spectator ${index + 1}`,
        position,
        this.stationaryPlan(position, 0.5),
        'court',
        index % 4 === 0 ? 'cheer' : 'spectate',
        { outfit: palette[0], accent: palette[1], pants: index % 2 === 0 ? 0x32443a : 0x34394d },
        false,
        index < 6 ? Math.PI / 2 : 0,
      );
    }
  }

  private addBankCrowd(): void {
    const customers = [
      { name: 'Bank customer 1', x: -3.2, z: BANK_HALF_DEPTH - 1.2 },
      { name: 'Bank customer 2', x: 3.2, z: BANK_HALF_DEPTH - 1.2 },
      { name: 'Bank customer 3', x: -3.5, z: 6.1 },
      { name: 'Bank customer 4', x: 3.5, z: 6.1 },
    ];
    for (const customer of customers) {
      const position = new THREE.Vector3(BANK_CENTER_X + customer.x, 0, BANK_CENTER_Z + customer.z);
      this.spawnCrowdMember(
        customer.name,
        position,
        this.stationaryPlan(position, 0.25),
        'bank',
        'hangout',
        { outfit: 0x4c758e, accent: 0xd8bc76, pants: 0x354151 },
        true,
      );
    }

    for (let index = 0; index < 4; index++) {
      const position = new THREE.Vector3(
        BANK_CENTER_X + [-7, -2.6, 2.6, 7][index],
        0,
        BANK_CENTER_Z + 2.3,
      );
      this.spawnCrowdMember(
        `Bank teller ${index + 1}`,
        position,
        this.stationaryPlan(position, 0.2),
        'bank',
        'hangout',
        { outfit: 0x293a57, accent: 0xdcc27b, pants: 0x202b3b },
        true,
      );
    }

    for (const side of [-1, 1]) {
      const security = new THREE.Vector3(BANK_CENTER_X + side * 14.5, 0, BANK_CENTER_Z);
      this.spawnCrowdMember(
        side < 0 ? 'Bank security west' : 'Bank security east',
        security,
        this.stationaryPlan(security, 0.25),
        'bank',
        'guard',
        { outfit: 0x182b3f, accent: 0xcbb876, pants: 0x202b36 },
      );
      const exteriorCustomer = new THREE.Vector3(BANK_CENTER_X + side * 2.4, 0, BANK_CENTER_Z + BANK_HALF_DEPTH + 3.1);
      this.spawnCrowdMember(
        `Bank visitor ${side < 0 ? 'west' : 'east'}`,
        exteriorCustomer,
        this.stationaryPlan(exteriorCustomer, 0.8),
        'bank',
        'walk',
        { outfit: 0x7d5f73, accent: 0xd6ac6f, pants: 0x3e4655 },
      );
    }
  }

  private spawnCrowdMember(
    name: string,
    position: THREE.Vector3,
    plan: PatrolPlan,
    kind: Pedestrian['kind'],
    behavior: CrowdBehavior,
    look: CharacterLook,
    interiorOnly = false,
    facingYaw?: number,
  ): Pedestrian {
    const character = new CharacterMesh(this.world.scene, name, look, position);
    character.root.rotation.y = facingYaw ?? (plan.axis === 'x'
      ? plan.direction > 0 ? -Math.PI / 2 : Math.PI / 2
      : plan.direction > 0 ? Math.PI : 0);
    const pedestrian = this.createPedestrian(character, plan, position.y, kind, behavior, interiorOnly);
    this.pedestrians.push(pedestrian);
    return pedestrian;
  }

  private stationaryPlan(position: THREE.Vector3, span: number): PatrolPlan {
    return {
      axis: 'x',
      line: position.z,
      along: position.x,
      low: position.x - span,
      high: position.x + span,
      direction: 1,
      speed: 0.35,
    };
  }

  private createPedestrian(
    character: CharacterMesh,
    plan: PatrolPlan,
    floorY: number,
    kind: Pedestrian['kind'],
    behavior: CrowdBehavior,
    interiorOnly = false,
  ): Pedestrian {
    character.setGroundY(floorY);
    return {
      character,
      plan,
      panicTimer: 0,
      panicDirection: new THREE.Vector3(),
      floorY,
      kind,
      behavior,
      interiorOnly,
      activityTimer: 0.8 + Math.random() * 2.5,
      threatScanTimer: Math.random() * 0.08,
      animationElapsed: 0,
      lowDetail: false,
      hits: 0,
      dead: false,
      knockback: new THREE.Vector3(),
      knockbackTimer: 0,
      knockoutTimer: 0,
      respawnTimer: 0,
      verticalVelocity: 0,
      spinVelocity: 0,
      vehicleHitCooldown: 0,
      routeIndex: 0,
      hopCooldown: 1.2 + Math.random() * 1.8,
      hopRemaining: 0,
      scooterToggleTimer: 4 + Math.random() * 5,
      scooterRiding: false,
      courierDropCooldown: 0,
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

  private patrol(
    character: CharacterMesh,
    plan: PatrolPlan,
    deltaTime: number,
    panicking: boolean,
    pedestrian?: Pedestrian,
  ): void {
    const along = plan.axis === 'x' ? character.root.position.x : character.root.position.z;
    if (along <= plan.low || along >= plan.high) plan.direction *= -1;
    const speed = panicking ? 4.6 : plan.speed;
    const dx = plan.axis === 'x' ? plan.direction * speed * deltaTime : 0;
    const dz = plan.axis === 'z' ? plan.direction * speed * deltaTime : 0;
    this.world.resolveMovement(character.root.position, dx, dz, 0.34);
    character.root.rotation.y = plan.axis === 'x'
      ? plan.direction > 0 ? -Math.PI / 2 : Math.PI / 2
      : plan.direction > 0 ? Math.PI : 0;
    if (pedestrian) this.updateCrowdCharacter(pedestrian, deltaTime, speed, false, panicking);
    else character.update(deltaTime, speed, false, panicking);
  }

  private updateSkaterOllie(pedestrian: Pedestrian, deltaTime: number): void {
    pedestrian.hopCooldown = Math.max(0, pedestrian.hopCooldown - deltaTime);
    if (pedestrian.hopRemaining <= 0 && pedestrian.hopCooldown === 0) {
      pedestrian.hopRemaining = 0.3;
      pedestrian.hopCooldown = 2.4 + Math.random() * 1.8;
    }
    pedestrian.hopRemaining = Math.max(0, pedestrian.hopRemaining - deltaTime);
    const progress = 1 - pedestrian.hopRemaining / 0.3;
    const height = pedestrian.hopRemaining > 0 ? Math.sin(progress * Math.PI) * 0.34 : 0;
    pedestrian.character.setGroundY(pedestrian.floorY);
    pedestrian.character.root.position.y = pedestrian.floorY + height;
    if (pedestrian.visualRoot) pedestrian.visualRoot.rotation.x = height * 0.75;
  }

  private updateCourier(pedestrian: Pedestrian, deltaTime: number): void {
    const route = pedestrian.routePoints;
    if (!route || route.length === 0) return;
    pedestrian.scooterToggleTimer -= deltaTime;
    if (pedestrian.scooterToggleTimer <= 0) {
      pedestrian.scooterRiding = !pedestrian.scooterRiding;
      pedestrian.scooterToggleTimer = pedestrian.scooterRiding
        ? 5 + Math.random() * 3
        : 8 + Math.random() * 5;
    }
    if (pedestrian.rideVisual) pedestrian.rideVisual.visible = pedestrian.scooterRiding;

    let target = route[pedestrian.routeIndex % route.length];
    if (!target) return;
    let dx = target.x - pedestrian.character.root.position.x;
    let dz = target.z - pedestrian.character.root.position.z;
    let distance = Math.hypot(dx, dz);
    if (distance < 0.72) {
      pedestrian.routeIndex = (pedestrian.routeIndex + 1) % route.length;
      target = route[pedestrian.routeIndex];
      if (!target) return;
      dx = target.x - pedestrian.character.root.position.x;
      dz = target.z - pedestrian.character.root.position.z;
      distance = Math.hypot(dx, dz);
    }
    const speed = pedestrian.scooterRiding ? 2.75 : 1.65;
    if (distance > 0.01) {
      this.world.resolveMovement(
        pedestrian.character.root.position,
        dx / distance * speed * deltaTime,
        dz / distance * speed * deltaTime,
        0.34,
      );
      pedestrian.character.root.rotation.y = Math.atan2(-dx, -dz);
    }
    this.updateCrowdCharacter(pedestrian, deltaTime, speed);
  }

  private updateCrowdCharacter(
    pedestrian: Pedestrian,
    deltaTime: number,
    speed: number,
    waving = false,
    panicking = false,
    dancing = false,
  ): void {
    if (!pedestrian.lowDetail) {
      pedestrian.animationElapsed = 0;
      pedestrian.character.update(deltaTime, speed, waving, panicking, dancing);
      return;
    }
    pedestrian.animationElapsed += deltaTime;
    if (pedestrian.animationElapsed < 0.1) return;
    const elapsed = pedestrian.animationElapsed;
    pedestrian.animationElapsed = 0;
    pedestrian.character.update(elapsed, speed, waving, panicking, dancing);
  }

  private updatePedestrian(
    pedestrian: Pedestrian,
    traffic: TrafficManager,
    deltaTime: number,
    playerPosition: THREE.Vector3,
    scanThreats: boolean,
  ): void {
    pedestrian.vehicleHitCooldown = Math.max(0, pedestrian.vehicleHitCooldown - deltaTime);
    if (pedestrian.archetype === 'courier') {
      pedestrian.courierDropCooldown = Math.max(0, pedestrian.courierDropCooldown - deltaTime);
    }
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

    if (scanThreats) {
      this.checkVehicleImpact(pedestrian, traffic);
      if (pedestrian.knockoutTimer > 0) return;
      this.findTrafficThreat(pedestrian, traffic);
    }
    pedestrian.panicTimer = Math.max(0, pedestrian.panicTimer - deltaTime);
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
      this.updateCrowdCharacter(pedestrian, deltaTime, pedestrian.knockback.length());
      return;
    }
    if (pedestrian.panicTimer > 0) {
      if (pedestrian.archetype === 'courier' && pedestrian.courierDropCooldown === 0) {
        this.dropCash(pedestrian.character.root.position);
        pedestrian.courierDropCooldown = 12;
      }
      if (pedestrian.rideVisual) pedestrian.rideVisual.visible = false;
      const speed = 4.6;
      this.world.resolveMovement(
        pedestrian.character.root.position,
        pedestrian.panicDirection.x * speed * deltaTime,
        pedestrian.panicDirection.z * speed * deltaTime,
        0.34,
      );
      pedestrian.character.root.rotation.y = Math.atan2(-pedestrian.panicDirection.x, -pedestrian.panicDirection.z);
      this.updateCrowdCharacter(pedestrian, deltaTime, speed, false, true);
      return;
    }
    if (pedestrian.archetype === 'skater') {
      this.patrol(pedestrian.character, pedestrian.plan, deltaTime, false, pedestrian);
      this.updateSkaterOllie(pedestrian, deltaTime);
      return;
    }
    if (pedestrian.archetype === 'musician') {
      this.updateCrowdCharacter(pedestrian, deltaTime, 0);
      if (pedestrian.visualRoot) {
        pedestrian.visualRoot.rotation.z = Math.sin(performance.now() * 0.0028) * 0.065;
      }
      return;
    }
    if (pedestrian.archetype === 'courier') {
      this.updateCourier(pedestrian, deltaTime);
      return;
    }
    if (pedestrian.behavior === 'dance' || pedestrian.behavior === 'swim') {
      this.updateCrowdCharacter(pedestrian, deltaTime, 0, false, false, true);
      return;
    }
    if (pedestrian.behavior === 'eat') {
      pedestrian.activityTimer -= deltaTime;
      const takingBite = pedestrian.activityTimer <= 0.3;
      if (pedestrian.activityTimer <= 0) pedestrian.activityTimer = 3.2 + Math.random() * 2.4;
      this.updateCrowdCharacter(pedestrian, deltaTime, 0, takingBite);
      return;
    }
    if (pedestrian.behavior === 'spectate' || pedestrian.behavior === 'cheer') {
      pedestrian.activityTimer -= deltaTime;
      const cheering = pedestrian.behavior === 'cheer' || pedestrian.activityTimer <= 1.1;
      if (pedestrian.activityTimer <= 0) pedestrian.activityTimer = 3.2 + Math.random() * 2.8;
      this.updateCrowdCharacter(pedestrian, deltaTime, 0, cheering);
      return;
    }
    if (pedestrian.behavior === 'chat' || pedestrian.behavior === 'guard' || pedestrian.behavior === 'hangout') {
      pedestrian.activityTimer -= deltaTime;
      if (pedestrian.activityTimer <= 0) {
        const turn = (Math.random() - 0.5) * (pedestrian.behavior === 'guard' ? 0.75 : 1.1);
        pedestrian.character.root.rotation.y += turn;
        pedestrian.activityTimer = pedestrian.behavior === 'guard'
          ? 1.8 + Math.random() * 1.5
          : 2.2 + Math.random() * 3.4;
      }
      this.updateCrowdCharacter(pedestrian, deltaTime, 0);
      return;
    }
    this.patrol(pedestrian.character, pedestrian.plan, deltaTime, false, pedestrian);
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
    pedestrian.respawnTimer = 8;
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
    if (pedestrian.routePoints?.length) {
      pedestrian.routeIndex = Math.floor(Math.random() * pedestrian.routePoints.length);
      const routePosition = pedestrian.routePoints[pedestrian.routeIndex];
      if (routePosition) {
        targetX = routePosition.x;
        targetZ = routePosition.z;
      }
    } else {
      for (let attempt = 0; attempt < 10; attempt++) {
        const along = pedestrian.plan.low + Math.random() * (pedestrian.plan.high - pedestrian.plan.low);
        targetX = pedestrian.plan.axis === 'x' ? along : pedestrian.plan.line;
        targetZ = pedestrian.plan.axis === 'z' ? along : pedestrian.plan.line;
        if ((targetX - playerPosition.x) ** 2 + (targetZ - playerPosition.z) ** 2 > 18 * 18) break;
      }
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
    this.reportCrime(18, position, traffic, 'ROADKILL');
  }

  private createPoliceOfficerPool(): void {
    for (let index = 0; index < POLICE_OFFICER_COUNT; index++) {
      const character = new CharacterMesh(this.world.scene, 'POLICE', {
        outfit: 0x233d59,
        accent: 0x4ab7d7,
        pants: 0x182b40,
      }, new THREE.Vector3(0, -100, 0));
      character.root.visible = false;
      const gun = new THREE.Mesh(POLICE_GUN_GEOMETRY, POLICE_GUN_MATERIAL);
      gun.position.set(0.35, 1.28, -0.42);
      character.root.add(gun);
      const muzzleFlash = new THREE.Mesh(POLICE_MUZZLE_GEOMETRY, POLICE_MUZZLE_MATERIAL);
      muzzleFlash.position.set(0.36, 1.28, -0.79);
      muzzleFlash.visible = false;
      character.root.add(muzzleFlash);
      this.policeOfficers.push({
        character,
        muzzleFlash,
        cruiser: null,
        active: false,
        returning: false,
        health: POLICE_OFFICER_HEALTH,
        fireTimer: 0,
        flashTimer: 0,
        escapeTimer: 0,
      });
    }
  }

  private getWantedDecayDelay(): number {
    return this.wantedStars >= 5 ? 45 : this.wantedStars === 4 ? 30 : 18;
  }

  private dismissOfficer(officer: PoliceOfficer): void {
    const cruiser = officer.cruiser;
    if (cruiser) cruiser.setPursuitDeploymentActive(false);
    officer.character.root.visible = false;
    officer.muzzleFlash.visible = false;
    officer.cruiser = null;
    officer.active = false;
    officer.returning = false;
    officer.health = POLICE_OFFICER_HEALTH;
    officer.fireTimer = 0;
    officer.flashTimer = 0;
    officer.escapeTimer = 0;
  }

  private dismissAllOfficers(): void {
    for (const officer of this.policeOfficers) {
      if (officer.active) this.dismissOfficer(officer);
    }
  }

  private dismissOfficersForVehicle(vehicle: Vehicle): void {
    for (const officer of this.policeOfficers) {
      if (officer.cruiser === vehicle) this.dismissOfficer(officer);
    }
  }

  private updateDisabledPoliceVehicle(position: THREE.Vector3, traffic: TrafficManager): void {
    let disabled = this.pursuitVehicles.find((vehicle) => vehicle.isDisabled);
    if (disabled) {
      const index = this.pursuitVehicles.indexOf(disabled);
      this.dismissOfficersForVehicle(disabled);
      this.pursuitVehicles.splice(index, 1);
    } else {
      disabled = traffic.vehicles.find((vehicle) =>
        vehicle !== traffic.getDrivingVehicle()
        && vehicle.isDisabled
        && (vehicle.type === 'police' || vehicle.missionRole === 'police')
        && !this.roadblockVehicles.includes(vehicle));
    }
    if (!disabled) return;
    traffic.removeMissionVehicle(disabled);
    this.reportCrime(12, position, traffic, 'POLICE CRUISER DISABLED');
  }

  private updatePoliceOfficers(
    deltaTime: number,
    playerPosition: THREE.Vector3,
    targetIsVehicle: boolean,
    damageTarget: ((amount: number, impact: THREE.Vector3) => number | void) | undefined,
    player: Player,
    traffic: TrafficManager,
  ): void {
    if (this.wantedStars < 1) {
      this.dismissAllOfficers();
      return;
    }

    const maxActive = this.wantedStars >= 5 ? 5 : this.wantedStars >= 4 ? 3 : this.wantedStars >= 3 ? 2 : this.wantedStars;
    let activeCount = 0;
    for (const officer of this.policeOfficers) {
      if (!officer.active) continue;
      if (activeCount >= maxActive) {
        this.dismissOfficer(officer);
        continue;
      }
      activeCount++;
      const cruiser = officer.cruiser;
      if (!cruiser || !traffic.vehicles.includes(cruiser) || cruiser.isDisabled) {
        this.dismissOfficer(officer);
        activeCount--;
        continue;
      }

      const root = officer.character.root;
      officer.flashTimer = Math.max(0, officer.flashTimer - deltaTime);
      officer.muzzleFlash.visible = officer.flashTimer > 0;
      const dx = playerPosition.x - root.position.x;
      const dz = playerPosition.z - root.position.z;
      const distanceSq = dx * dx + dz * dz;
      const engagementDy = playerPosition.y - root.position.y;
      const engagementDistanceSq = distanceSq + engagementDy * engagementDy;
      officer.escapeTimer = distanceSq > 100 * 100
        ? officer.escapeTimer + deltaTime
        : Math.max(0, officer.escapeTimer - deltaTime * 2);
      if (officer.escapeTimer > 4) officer.returning = true;
      if (officer.returning) {
        const toCruiserX = cruiser.position.x - root.position.x;
        const toCruiserZ = cruiser.position.z - root.position.z;
        const cruiserDistanceSq = toCruiserX * toCruiserX + toCruiserZ * toCruiserZ;
        if (cruiserDistanceSq < 3.2 * 3.2 || cruiserDistanceSq > 52 * 52) {
          this.dismissOfficer(officer);
          activeCount--;
          continue;
        }
        this.moveDirection.set(toCruiserX, 0, toCruiserZ).normalize();
        const step = Math.min(3.8 * deltaTime, Math.sqrt(cruiserDistanceSq));
        this.world.resolveMovement(root.position, this.moveDirection.x * step, this.moveDirection.z * step, 0.34);
        root.rotation.y = Math.atan2(-this.moveDirection.x, -this.moveDirection.z);
        officer.character.update(deltaTime, 3.8);
        continue;
      }

      root.visible = distanceSq <= 72 * 72;
      if (!root.visible) continue;
      officer.character.setLowDetail(distanceSq > 27 * 27);
      let movementSpeed = 0;
      if (distanceSq > 10 * 10) {
        this.moveDirection.set(dx, 0, dz).normalize();
        movementSpeed = this.wantedStars >= 5 ? 4.1 : 3.1;
        const step = Math.min(movementSpeed * deltaTime, Math.sqrt(distanceSq) - 3.1);
        if (step > 0) {
          this.world.resolveMovement(
            root.position,
            this.moveDirection.x * step,
            this.moveDirection.z * step,
            0.34,
          );
        }
      }
      if (distanceSq > 0.01) root.rotation.y = Math.atan2(-dx, -dz);
      officer.character.update(deltaTime, movementSpeed);
      officer.fireTimer -= deltaTime;
      if (engagementDistanceSq <= 60 * 60 && officer.fireTimer <= 0) {
        this.firePoliceWeapon(officer, playerPosition, targetIsVehicle, damageTarget, player);
        officer.fireTimer = this.wantedStars >= 5 ? 0.7 : this.wantedStars >= 4 ? 0.92 : 1.3;
      }
    }

    for (const officer of this.policeOfficers) {
      if (activeCount >= maxActive) break;
      if (officer.active) continue;
      let nearestCruiser: Vehicle | null = null;
      let nearestDistanceSq = 36 * 36;
      for (const cruiser of this.pursuitVehicles) {
        if (!traffic.vehicles.includes(cruiser)
          || cruiser.isDisabled
          || this.policeOfficers.some((other) => other.active && other.cruiser === cruiser)) continue;
        const dx = cruiser.position.x - playerPosition.x;
        const dz = cruiser.position.z - playerPosition.z;
        const distanceSq = dx * dx + dz * dz;
        if (distanceSq < nearestDistanceSq) {
          nearestCruiser = cruiser;
          nearestDistanceSq = distanceSq;
        }
      }
      if (!nearestCruiser) continue;
      officer.cruiser = nearestCruiser;
      officer.active = true;
      officer.returning = false;
      officer.health = POLICE_OFFICER_HEALTH;
      officer.fireTimer = 1;
      officer.flashTimer = 0;
      officer.escapeTimer = 0;
      const yaw = nearestCruiser.yaw;
      officer.character.root.position.set(
        nearestCruiser.position.x + Math.cos(yaw) * 2.1,
        0,
        nearestCruiser.position.z - Math.sin(yaw) * 2.1,
      );
      officer.character.root.rotation.y = yaw;
      officer.character.root.visible = true;
      nearestCruiser.setPursuitDeploymentActive(true);
      activeCount++;
    }
  }

  private firePoliceWeapon(
    officer: PoliceOfficer,
    playerPosition: THREE.Vector3,
    targetIsVehicle: boolean,
    damageTarget: ((amount: number, impact: THREE.Vector3) => number | void) | undefined,
    player: Player,
  ): void {
    const root = officer.character.root;
    this.officerForward.set(-Math.sin(root.rotation.y), 0, -Math.cos(root.rotation.y));
    this.officerRight.set(-this.officerForward.z, 0, this.officerForward.x);
    this.officerMuzzle.copy(root.position)
      .addScaledVector(this.officerForward, 0.78)
      .addScaledVector(this.officerRight, 0.35);
    this.officerMuzzle.y += 1.3;
    this.targetPosition.copy(playerPosition);
    this.targetPosition.y += targetIsVehicle
      ? playerPosition.y > 5 ? 0.2 : 0.82
      : 1.12;

    const stars = this.wantedStars;
    const hitChance = stars >= 5 ? 0.78 : stars >= 4 ? 0.68 : 0.52;
    const hit = Math.random() < hitChance;
    const spread = hit ? 0.16 : stars >= 5 ? 1.15 : 1.8;
    this.targetPosition.x += (Math.random() - 0.5) * spread;
    this.targetPosition.z += (Math.random() - 0.5) * spread;
    officer.flashTimer = 0.075;
    officer.muzzleFlash.visible = true;
    this.combatEffects.spawnTracer(this.officerMuzzle, this.targetPosition);
    if (!hit) return;

    const impact = this.targetPosition;
    if (targetIsVehicle) {
      const durability = damageTarget?.(stars >= 5 ? 10 : stars >= 4 ? 8 : 6, impact);
      this.combatEffects.spawnVehicleImpact(impact);
      if (durability !== undefined && durability <= 30 && this.vehicleSmokeTimer === 0) {
        this.officerMuzzle.copy(playerPosition);
        this.officerMuzzle.y += 1.1;
        this.combatEffects.spawnVehicleSmoke(this.officerMuzzle);
        this.vehicleSmokeTimer = 1.1;
      }
    } else {
      player.takeDamage(stars >= 5 ? 10 : stars >= 4 ? 8 : 6);
      this.currentScreenShake = Math.max(this.currentScreenShake, 0.16);
    }
  }

  private syncWantedResponse(position: THREE.Vector3, traffic: TrafficManager): void {
    const wantedPoliceCount = Math.min(5, this.wantedStars);
    const responseVehicleType = this.wantedStars >= 4 ? 'van' : 'police';
    for (let index = this.pursuitVehicles.length - 1; index >= 0; index--) {
      const vehicle = this.pursuitVehicles[index];
      if (traffic.vehicles.includes(vehicle)
        && !vehicle.isDisabled
        && vehicle.type === responseVehicleType
        && index < wantedPoliceCount) {
        vehicle.setPursuitIntensity(this.wantedStars);
        continue;
      }
      this.dismissOfficersForVehicle(vehicle);
      vehicle.setPursuitTarget(false);
      traffic.removeMissionVehicle(vehicle);
      this.pursuitVehicles.splice(index, 1);
    }
    if (this.pursuitVehicles.length < wantedPoliceCount) {
      const additional = traffic.spawnPursuitVehicles(
        wantedPoliceCount - this.pursuitVehicles.length,
        position,
        this.wantedStars,
      );
      this.pursuitVehicles.push(...additional);
    }
    for (const vehicle of this.pursuitVehicles) vehicle.setPursuitIntensity(this.wantedStars);

    if (this.wantedStars < 1) this.dismissAllOfficers();
    if (this.wantedStars < 3) this.clearRoadblocks(traffic);
    else this.updateRoadblocks(0, position, traffic, this.lastPlayerForward);
    if (this.wantedStars >= 5) {
      if (!this.helicopterRoot.visible) {
        this.helicopterSearchOrigin.copy(position);
        this.helicopterEscapeTimer = 0;
      }
      this.helicopterRoot.visible = true;
    } else {
      this.helicopterRoot.visible = false;
      this.helicopterEscapeTimer = 0;
    }

    for (const vehicle of this.aggressiveDrivers) vehicle.setPursuitTarget(false);
    this.aggressiveDrivers.length = 0;
    const aggressiveCount = Math.min(4, Math.max(0, this.wantedStars - 1));
    if (aggressiveCount === 0) return;
    const candidates = traffic.vehicles
      .filter((vehicle) => vehicle.state === 'ai'
        && vehicle.type !== 'police'
        && vehicle.missionRole === null
        && vehicle.position.distanceToSquared(position) < 58 * 58)
      .sort((first, second) =>
        first.position.distanceToSquared(position) - second.position.distanceToSquared(position));
    for (const vehicle of candidates.slice(0, aggressiveCount)) {
      vehicle.setPursuitTarget(true);
      vehicle.setPursuitIntensity(this.wantedStars);
      this.aggressiveDrivers.push(vehicle);
    }
  }

  private clearRoadblocks(traffic: TrafficManager): void {
    for (const vehicle of this.roadblockVehicles) {
      vehicle.setPursuitTarget(false);
      traffic.removeMissionVehicle(vehicle);
    }
    this.roadblockVehicles.length = 0;
    for (const spike of this.roadblockSpikes) this.world.scene.remove(spike.root);
    this.roadblockSpikes.length = 0;
    this.roadblockWaveTimer = 0;
  }

  private updateRoadblocks(
    deltaTime: number,
    position: THREE.Vector3,
    traffic: TrafficManager,
    forward: THREE.Vector3,
  ): void {
    if (this.wantedStars < 3) {
      if (this.roadblockVehicles.length > 0) this.clearRoadblocks(traffic);
      return;
    }
    for (let index = this.roadblockVehicles.length - 1; index >= 0; index--) {
      const vehicle = this.roadblockVehicles[index];
      if (traffic.vehicles.includes(vehicle)
        && !vehicle.isDisabled
        && vehicle.position.distanceToSquared(position) <= 150 * 150) continue;
      traffic.removeMissionVehicle(vehicle);
      this.roadblockVehicles.splice(index, 1);
      const spikeIndex = this.roadblockSpikes.findIndex((spike) => spike.vehicle === vehicle);
      if (spikeIndex >= 0) {
        const spike = this.roadblockSpikes.splice(spikeIndex, 1)[0];
        if (spike) this.world.scene.remove(spike.root);
      }
    }
    const drivingVehicle = traffic.getDrivingVehicle();
    for (const spike of this.roadblockSpikes) {
      spike.cooldown = Math.max(0, spike.cooldown - deltaTime);
      spike.root.position.copy(spike.vehicle.position);
      spike.root.position.addScaledVector(spike.vehicle.getForward(), -3.2);
      spike.root.position.y = 0.12;
      if (!drivingVehicle || spike.cooldown > 0
        || drivingVehicle.position.distanceToSquared(spike.root.position) > 4.2 * 4.2) continue;
      drivingVehicle.applySpikeStrip();
      spike.cooldown = 9;
      this.showHeatNotice('SPIKE STRIP HIT · VEHICLE HANDLING DAMAGED');
    }
    this.roadblockWaveTimer = Math.max(0, this.roadblockWaveTimer - deltaTime);
    if (this.roadblockVehicles.length > 0 || this.roadblockWaveTimer > 0) return;
    const newRoadblocks = traffic.spawnRoadblockVehicles(2, position, forward, this.wantedStars);
    this.roadblockVehicles.push(...newRoadblocks);
    for (const vehicle of newRoadblocks) this.createRoadblockSpike(vehicle);
    this.roadblockWaveTimer = 15;
  }

  private createRoadblockSpike(vehicle: Vehicle): void {
    const root = new THREE.Group();
    root.position.copy(vehicle.position);
    root.position.addScaledVector(vehicle.getForward(), -3.2);
    root.position.y = 0.12;
    root.rotation.y = vehicle.yaw + Math.PI / 2;
    const base = new THREE.Mesh(SPIKE_BASE_GEOMETRY, SPIKE_BASE_MATERIAL);
    root.add(base);
    for (let index = 0; index < 8; index++) {
      const spike = new THREE.Mesh(SPIKE_TIP_GEOMETRY, SPIKE_TIP_MATERIAL);
      spike.position.set(-3.35 + index * 0.96, 0.29, 0);
      root.add(spike);
    }
    this.world.scene.add(root);
    this.roadblockSpikes.push({ vehicle, root, cooldown: 0 });
  }

  private createPoliceHelicopter(): void {
    const body = new THREE.Mesh(HELICOPTER_UNIT_GEOMETRY, HELICOPTER_BODY_MATERIAL);
    body.scale.set(2.5, 0.9, 3.8);
    this.helicopterRoot.add(body);
    const cockpit = new THREE.Mesh(HELICOPTER_UNIT_GEOMETRY, HELICOPTER_GLASS_MATERIAL);
    cockpit.position.set(0, 0.12, -1.45);
    cockpit.scale.set(1.7, 0.62, 1.2);
    this.helicopterRoot.add(cockpit);
    const tail = new THREE.Mesh(HELICOPTER_UNIT_GEOMETRY, HELICOPTER_BODY_MATERIAL);
    tail.position.set(0, 0.1, 3.1);
    tail.scale.set(0.28, 0.3, 3.2);
    this.helicopterRoot.add(tail);
    const rotor = new THREE.Mesh(HELICOPTER_UNIT_GEOMETRY, HELICOPTER_BODY_MATERIAL);
    rotor.position.y = 0.65;
    rotor.scale.set(8.5, 0.055, 0.24);
    rotor.name = 'helicopter-main-rotor';
    this.helicopterRoot.add(rotor);
    const tailRotor = new THREE.Mesh(HELICOPTER_UNIT_GEOMETRY, HELICOPTER_GLASS_MATERIAL);
    tailRotor.position.set(0.26, 0.25, 4.55);
    tailRotor.scale.set(0.08, 1.3, 0.12);
    this.helicopterRoot.add(tailRotor);
    this.helicopterBeam.position.y = -8.7;
    this.helicopterBeam.rotation.x = Math.PI;
    this.helicopterRoot.add(this.helicopterBeam);
    this.helicopterRoot.visible = false;
    this.world.scene.add(this.helicopterRoot);
  }

  private updateHelicopter(deltaTime: number, position: THREE.Vector3, traffic: TrafficManager): void {
    if (!this.helicopterRoot.visible || this.wantedStars < 5) return;
    this.helicopterElapsed += deltaTime;
    const distanceFromSearchOrigin = this.helicopterSearchOrigin.distanceTo(position);
    this.helicopterEscapeTimer = distanceFromSearchOrigin > 150
      ? this.helicopterEscapeTimer + deltaTime
      : Math.max(0, this.helicopterEscapeTimer - deltaTime * 2);
    if (this.helicopterEscapeTimer >= 7) {
      this.clearWantedHeat(position, traffic);
      this.showHeatNotice('SEARCH AREA CLEARED · POLICE PURSUIT LOST');
      return;
    }

    const targetX = position.x + Math.sin(this.helicopterElapsed * 0.42) * 13;
    const targetZ = position.z + Math.cos(this.helicopterElapsed * 0.42) * 13;
    const blend = 1 - Math.exp(-1.6 * deltaTime);
    this.helicopterRoot.position.x = THREE.MathUtils.lerp(this.helicopterRoot.position.x, targetX, blend);
    this.helicopterRoot.position.y = position.y + 19 + Math.sin(this.helicopterElapsed * 1.8) * 0.7;
    this.helicopterRoot.position.z = THREE.MathUtils.lerp(this.helicopterRoot.position.z, targetZ, blend);
    this.helicopterRoot.rotation.y = Math.atan2(position.x - this.helicopterRoot.position.x, position.z - this.helicopterRoot.position.z);
    this.helicopterBeam.rotation.z = Math.sin(this.helicopterElapsed * 1.3) * 0.42;
    const rotor = this.helicopterRoot.getObjectByName('helicopter-main-rotor');
    if (rotor) rotor.rotation.y += deltaTime * 26;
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

  private findNearestMusician(position: THREE.Vector3): Pedestrian | null {
    let closest: Pedestrian | null = null;
    let closestDistance = Infinity;
    for (const pedestrian of this.streetMusicians) {
      const distance = this.distanceSquared(pedestrian.character.root.position, position);
      if (distance < closestDistance) {
        closest = pedestrian;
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
