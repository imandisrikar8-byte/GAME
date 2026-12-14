import * as THREE from 'three';
import { Audio } from './Audio';
import { EAST_DISTRICT_ROAD_CENTERS_X, ROAD_CENTERS } from './CityLayout';
import { Player } from './Player';
import { isWithinWaterpark } from './WaterparkLayout';
import {
  createRoadLaneGraph,
  Vehicle,
  type LaneGraph,
  type RoadAxis,
  type VehicleSpawn,
  type VehicleType,
  type SupercarModel,
} from './Vehicle';
import { World } from './World';
import { TWIN_CITY_OFFSET_X } from './TwinCity';

type Spark = {
  mesh: THREE.Mesh;
  velocity: THREE.Vector3;
  life: number;
};

type SmokeParticle = {
  mesh: THREE.Mesh;
  material: THREE.MeshBasicMaterial;
  velocity: THREE.Vector3;
  life: number;
  maxLife: number;
};

type RecoveryLane = {
  axis: RoadAxis;
  roadCenter: number;
  direction: number;
  laneSide: number;
  along: number;
  routeLocked?: boolean;
};

export type VehicleGunHit = {
  vehicle: Vehicle;
  distance: number;
  point: THREE.Vector3;
};

const FLEET: VehicleType[] = [
  'supercar', 'muscle', 'suv', 'taxi', 'police',
  'muscle', 'supercar', 'taxi', 'suv', 'police',
  'taxi', 'supercar', 'muscle', 'police', 'suv',
  'supercar', 'taxi', 'police', 'muscle', 'suv',
  'police', 'supercar', 'taxi', 'muscle', 'suv',
  'taxi', 'police', 'supercar',
  'sedan', 'van', 'truck', 'sedan', 'van', 'truck',
];

const TRAFFIC_ROAD_CENTERS_X = Array.from(new Set([
  ...ROAD_CENTERS,
  ...EAST_DISTRICT_ROAD_CENTERS_X,
  840, 880, 920, 960, 1000, 1040,
  ...ROAD_CENTERS.map((center) => center + TWIN_CITY_OFFSET_X),
  ...EAST_DISTRICT_ROAD_CENTERS_X.map((center) => center + TWIN_CITY_OFFSET_X),
])).sort((first, second) => first - second);
const TRAFFIC_ROAD_CENTERS_Z = Array.from(new Set([
  ...ROAD_CENTERS,
  480,
  520,
])).sort((first, second) => first - second);
const RIVAL_BRIDGE_TRAFFIC_START_X = 880;
const RIVAL_BRIDGE_TRAFFIC_END_X = 1000;
const TRAFFIC_STREAM_RADIUS = 150;
const TRAFFIC_SIMULATION_RADIUS = 130;
const TRAFFIC_FULL_SIMULATION_RADIUS = 55;
const TRAFFIC_STREAM_TARGET = 10;

function isValidTrafficRoadPoint(x: number, z: number, axis?: RoadAxis): boolean {
  const isBridgeConnector = x >= RIVAL_BRIDGE_TRAFFIC_START_X && x <= RIVAL_BRIDGE_TRAFFIC_END_X;
  return !isBridgeConnector || (Math.abs(z) < 0.01 && (axis === undefined || axis === 'x'));
}

const COLORS: Record<VehicleType, number[]> = {
  supercar: [0x13bfc8, 0xeb3652, 0xe9a52d, 0x855de3, 0xf2f1e7],
  muscle: [0xb62f36, 0x293d5c, 0xe39335, 0x40525e, 0x4c263f],
  suv: [0x364b4b, 0x8c7657, 0x596a76, 0x31343b, 0x9ca6a1],
  taxi: [0xf4c438, 0xf4c438, 0xf4c438, 0xf4c438, 0xf4c438],
  police: [0xe8ece8, 0xe8ece8, 0xe8ece8, 0xe8ece8, 0xe8ece8],
  sedan: [0x537a91, 0x9a6c58, 0x586354, 0x57506d, 0x8a8b86],
  van: [0xf1eee2, 0xd8d5ca, 0x4b7f91, 0xe2ba49],
  truck: [0xb65a43, 0x71818b, 0x788352, 0x9b7646],
  bike: [0x1ac4ca, 0xe244a8],
};

export class TrafficManager {
  readonly vehicles: Vehicle[] = [];
  private readonly world: World;
  private readonly audio: Audio;
  private readonly keys = new Set<string>();
  private readonly sparks: Spark[] = [];
  private readonly sparkGeometry = new THREE.SphereGeometry(0.055, 5, 4);
  private readonly sparkMaterial = new THREE.MeshBasicMaterial({ color: 0xffc15c });
  private readonly smokeParticles: SmokeParticle[] = [];
  private readonly smokeGeometry = new THREE.SphereGeometry(0.18, 6, 5);
  private readonly recoveryLanes: RecoveryLane[] = [];
  private readonly pursuitPool: Vehicle[] = [];
  private readonly laneGraph: LaneGraph;
  private activeVehicle: Vehicle | null = null;
  private hijackingVehicle: Vehicle | null = null;
  private currentCameraShake = 0;
  private collisionOverlap = Infinity;
  private readonly firstForward = new THREE.Vector3();
  private readonly firstRight = new THREE.Vector3();
  private readonly secondForward = new THREE.Vector3();
  private readonly secondRight = new THREE.Vector3();
  private readonly collisionNormal = new THREE.Vector3();
  private readonly velocityFirst = new THREE.Vector3();
  private readonly velocitySecond = new THREE.Vector3();
  private readonly impulseScratch = new THREE.Vector3();
  private readonly contactScratch = new THREE.Vector3();
  private readonly candidatePosition = new THREE.Vector3();
  private readonly hoodScratch = new THREE.Vector3();
  private readonly gunRelative = new THREE.Vector3();
  private readonly gunTarget = new THREE.Vector3();
  private readonly streamForward = new THREE.Vector3();
  private readonly streamOffset = new THREE.Vector3();
  private streamTimer = 0;
  private simulationFrame = 0;
  private distantSimulationElapsed = 0;

  constructor(world: World, audio: Audio) {
    this.world = world;
    this.audio = audio;
    this.laneGraph = createRoadLaneGraph(
      TRAFFIC_ROAD_CENTERS_X,
      TRAFFIC_ROAD_CENTERS_Z,
      isValidTrafficRoadPoint,
    );
    this.createRecoveryLanes();
    this.spawnFleet();
    this.createPursuitPool();
    this.createSparkPool(26);
    this.createSmokePool(36);

    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.clearKeys);
  }

  get isDriving(): boolean {
    return this.activeVehicle !== null;
  }

  get isHijacking(): boolean {
    return this.hijackingVehicle !== null;
  }

  get cameraShake(): number {
    return this.currentCameraShake;
  }

  getDrivingVehicle(): Vehicle | null {
    return this.activeVehicle;
  }

  consumeStuntReward(): number {
    return this.activeVehicle?.consumeStuntReward() ?? 0;
  }

  addMissionVehicle(spawn: VehicleSpawn): Vehicle {
    const vehicle = new Vehicle(this.world, this.audio, spawn, this.laneGraph);
    this.vehicles.push(vehicle);
    return vehicle;
  }

  spawnPursuitVehicles(count: number, playerPosition: THREE.Vector3, wantedStars = 1): Vehicle[] {
    const spawned: Vehicle[] = [];
    for (let index = 0; index < count; index++) {
      let selected: RecoveryLane | null = null;
      let bestScore = Infinity;
      for (const lane of this.recoveryLanes) {
        this.getLanePosition(lane, this.candidatePosition);
        const playerDx = this.candidatePosition.x - playerPosition.x;
        const playerDz = this.candidatePosition.z - playerPosition.z;
        const playerDistanceSq = playerDx * playerDx + playerDz * playerDz;
        if (playerDistanceSq < 13 * 13 || playerDistanceSq > 42 * 42) continue;
        let nearestSq = Infinity;
        for (const other of this.vehicles) {
          nearestSq = Math.min(nearestSq, this.candidatePosition.distanceToSquared(other.position));
        }
        if (nearestSq < 7.5 * 7.5) continue;
        const score = Math.abs(Math.sqrt(playerDistanceSq) - 25) - Math.min(Math.sqrt(nearestSq), 25) * 0.3;
        if (score < bestScore) {
          bestScore = score;
          selected = lane;
        }
      }
      if (!selected) break;
      const vehicle = this.pursuitPool.find((candidate) =>
        !this.vehicles.includes(candidate)
        && candidate.type === (wantedStars >= 4 ? 'van' : 'police'));
      if (!vehicle) break;
      vehicle.resetForPursuit({
        type: vehicle.type,
        color: wantedStars >= 4 ? 0x141820 : 0xe8ece8,
        missionRole: 'police',
        ...selected,
      }, wantedStars);
      this.vehicles.push(vehicle);
      vehicle.setPursuitTarget(true);
      spawned.push(vehicle);
    }
    return spawned;
  }

  spawnRoadblockVehicles(
    count: number,
    playerPosition: THREE.Vector3,
    forward: THREE.Vector3,
    wantedStars: number,
  ): Vehicle[] {
    const candidates: Array<{ lane: RecoveryLane; position: THREE.Vector3; score: number }> = [];
    for (const lane of this.recoveryLanes) {
      this.getLanePosition(lane, this.candidatePosition);
      this.gunRelative.copy(this.candidatePosition).sub(playerPosition);
      const ahead = this.gunRelative.dot(forward);
      const across = Math.abs(this.gunRelative.x * forward.z - this.gunRelative.z * forward.x);
      if (ahead < 16 || ahead > 48 || across > 9) continue;
      let nearestSq = Infinity;
      for (const other of this.vehicles) {
        nearestSq = Math.min(nearestSq, this.candidatePosition.distanceToSquared(other.position));
      }
      if (nearestSq < 8 * 8) continue;
      candidates.push({
        lane,
        position: this.candidatePosition.clone(),
        score: Math.abs(ahead - 29) + across * 0.8,
      });
    }
    candidates.sort((first, second) => first.score - second.score);
    const spawned: Vehicle[] = [];
    for (const candidate of candidates) {
      if (spawned.length >= count) break;
      if (spawned.some((vehicle) => vehicle.position.distanceToSquared(candidate.position) < 8 * 8)) continue;
      const vehicle = this.pursuitPool.find((unit) =>
        unit.type === 'police' && !this.vehicles.includes(unit))
        ?? this.pursuitPool.find((unit) => !this.vehicles.includes(unit));
      if (!vehicle) break;
      vehicle.resetForPursuit({
        type: vehicle.type,
        color: wantedStars >= 4 ? 0x141820 : 0xe8ece8,
        missionRole: 'police',
        ...candidate.lane,
      }, wantedStars, true);
      this.vehicles.push(vehicle);
      spawned.push(vehicle);
    }
    return spawned;
  }

  removeMissionVehicle(vehicle: Vehicle): void {
    if (vehicle === this.activeVehicle) return;
    const index = this.vehicles.indexOf(vehicle);
    if (index < 0) return;
    this.vehicles.splice(index, 1);
    if (this.pursuitPool.includes(vehicle)) vehicle.resetForPursuitPool();
    else vehicle.dispose();
  }

  getVehicleGunHit(origin: THREE.Vector3, direction: THREE.Vector3, maxDistance = 90): VehicleGunHit | null {
    let closest: Vehicle | null = null;
    let closestAlong = maxDistance;
    for (const vehicle of this.vehicles) {
      if (!vehicle.root.visible || vehicle === this.activeVehicle) continue;
      this.gunTarget.copy(vehicle.position);
      this.gunTarget.y += 0.72;
      this.gunRelative.copy(this.gunTarget).sub(origin);
      const along = this.gunRelative.dot(direction);
      if (along <= 0 || along >= closestAlong) continue;
      const perpendicularSq = this.gunRelative.lengthSq() - along * along;
      const radius = vehicle.type === 'bike' ? 0.72 : 1.28;
      if (perpendicularSq > radius * radius) continue;
      closest = vehicle;
      closestAlong = along;
    }
    if (!closest) return null;
    const point = new THREE.Vector3().copy(origin).addScaledVector(direction, closestAlong);
    return { vehicle: closest, distance: closestAlong, point };
  }

  damageVehicleFromGunfire(vehicle: Vehicle, amount: number, point: THREE.Vector3): number {
    if (!this.vehicles.includes(vehicle)) return vehicle.durability;
    const durability = vehicle.damageFromGunfire(amount);
    this.emitSparks(point.x, point.y, point.z, 6);
    if (vehicle.consumeSmokeBurst()) this.emitSmoke(vehicle);
    if (vehicle === this.activeVehicle) this.currentCameraShake = Math.max(this.currentCameraShake, 0.18);
    return durability;
  }

  damageDrivenVehicle(amount: number, point?: THREE.Vector3): number {
    if (!this.activeVehicle) return 100;
    const impact = point ?? this.activeVehicle.getHoodPosition(this.hoodScratch);
    return this.damageVehicleFromGunfire(this.activeVehicle, amount, impact);
  }

  getPlayerPosition(player: Player, worldPositionOverride?: THREE.Vector3): THREE.Vector3 {
    return this.activeVehicle?.position ?? worldPositionOverride ?? player.position;
  }

  getNearbyVehicle(position: THREE.Vector3, range = 4.8): Vehicle | null {
    let nearest: Vehicle | null = null;
    let nearestDistanceSq = range * range;
    for (const vehicle of this.vehicles) {
      if (vehicle.state !== 'ai' && !(vehicle.type === 'bike' && vehicle.state === 'parked')) continue;
      const distanceSq = vehicle.position.distanceToSquared(position);
      if (distanceSq < nearestDistanceSq) {
        nearest = vehicle;
        nearestDistanceSq = distanceSq;
      }
    }
    return nearest;
  }

  toggleVehicle(player: Player): boolean {
    if (this.activeVehicle) {
      const vehicle = this.activeVehicle;
      const exitPosition = vehicle.leaveByPlayer();
      this.activeVehicle = null;
      player.exitVehicle(exitPosition, vehicle.root.rotation.y);
      this.clearKeys();
      return true;
    }

    if (this.hijackingVehicle) return false;
    const nearby = this.getNearbyVehicle(player.position);
    if (!nearby || !nearby.beginHijack()) return false;
    this.hijackingVehicle = nearby;
    return true;
  }

  update(
    deltaTime: number,
    player: Player,
    active: boolean,
    playerCullBounds?: THREE.Box3,
    worldPositionOverride?: THREE.Vector3,
  ): void {
    const dt = Math.min(deltaTime, 0.04);
    this.simulationFrame++;
    this.distantSimulationElapsed += dt;
    const distantVehicleDt = this.simulationFrame % 3 === 0
      ? this.distantSimulationElapsed
      : 0;
    if (distantVehicleDt > 0) this.distantSimulationElapsed = 0;
    this.currentCameraShake = Math.max(0, this.currentCameraShake - dt * 3.6);
    if (!active) this.keys.clear();
    const playerPosition = this.getPlayerPosition(player, worldPositionOverride);
    if (active) this.streamTraffic(dt, player, playerPosition, playerCullBounds);
    else this.streamTimer = 0;
    for (const vehicle of this.vehicles) {
      const withinCullBounds = playerCullBounds?.containsPoint(vehicle.position) ?? true;
      const distanceSq = vehicle.position.distanceToSquared(playerPosition);
      const forcedActive = vehicle === this.activeVehicle || vehicle === this.hijackingVehicle;
      const missionCritical = vehicle.missionRole !== null || vehicle.state === 'player'
        || vehicle.state === 'hijacking';
      const inVisibleRange = withinCullBounds
        && distanceSq <= TRAFFIC_SIMULATION_RADIUS * TRAFFIC_SIMULATION_RADIUS;
      const vehicleInRange = forcedActive || missionCritical || inVisibleRange;
      vehicle.root.visible = vehicleInRange;
      vehicle.impactThisFrame = false;
      vehicle.impactIntensity = 0;
      vehicle.setLightGlowEnabled(
        this.world.isNeonNight && vehicleInRange,
      );
      if (!vehicleInRange) {
        vehicle.impactThisFrame = false;
        vehicle.impactIntensity = 0;
        continue;
      }
      let vehicleDelta = 0;
      if (missionCritical || distanceSq <= TRAFFIC_FULL_SIMULATION_RADIUS * TRAFFIC_FULL_SIMULATION_RADIUS) {
        vehicleDelta = dt;
      } else if (withinCullBounds
        && distanceSq <= TRAFFIC_SIMULATION_RADIUS * TRAFFIC_SIMULATION_RADIUS) {
        vehicleDelta = distantVehicleDt;
      }
      if (vehicleDelta === 0) continue;
      vehicle.update(
        vehicleDelta,
        this.vehicles,
        playerPosition,
        this.keys,
        active && vehicle === this.activeVehicle,
      );
      if (vehicle === this.activeVehicle && vehicle.consumeBikeCrashEjection()) {
        const exitPosition = vehicle.leaveByPlayer(true);
        this.activeVehicle = null;
        player.exitVehicle(exitPosition, vehicle.root.rotation.y, true);
        this.currentCameraShake = 1;
      }
    }

    if (this.hijackingVehicle?.isHijackReady) {
      const vehicle = this.hijackingVehicle;
      vehicle.claimByPlayer();
      this.activeVehicle = vehicle;
      this.hijackingVehicle = null;
      player.enterVehicle(vehicle.root, vehicle.type === 'bike');
      if (vehicle.type === 'bike') this.audio.playBikeRev();
    }

    this.resolveCollisions(player, playerCullBounds, worldPositionOverride);
    this.processImpactEffects();
    this.recoverStuckVehicles(playerPosition);
    this.updateSparks(dt);
    this.updateSmoke(dt);
  }

  dispose(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.clearKeys);
  }

  private streamTraffic(
    deltaTime: number,
    player: Player,
    playerPosition: THREE.Vector3,
    playerCullBounds?: THREE.Box3,
  ): void {
    this.streamTimer += deltaTime;
    if (this.streamTimer < 1) return;
    this.streamTimer = 0;

    const activeRadiusSq = TRAFFIC_STREAM_RADIUS * TRAFFIC_STREAM_RADIUS;
    let activeCount = 0;
    for (const vehicle of this.vehicles) {
      if (vehicle.state === 'ai'
        && vehicle.missionRole === null
        && vehicle.position.distanceToSquared(playerPosition) <= activeRadiusSq) activeCount++;
    }
    if (activeCount >= TRAFFIC_STREAM_TARGET) return;

    if (this.activeVehicle) this.activeVehicle.getForward(this.streamForward);
    else this.streamForward.set(
      -Math.sin(player.root.rotation.y),
      0,
      -Math.cos(player.root.rotation.y),
    );

    while (activeCount < TRAFFIC_STREAM_TARGET) {
      let recyclable: Vehicle | null = null;
      let recyclableDistanceSq = activeRadiusSq * 1.25;
      for (const vehicle of this.vehicles) {
        if (vehicle === this.activeVehicle || vehicle === this.hijackingVehicle
          || vehicle.state !== 'ai' || vehicle.missionRole !== null) continue;
        const distanceSq = vehicle.position.distanceToSquared(playerPosition);
        if (distanceSq > recyclableDistanceSq) {
          recyclable = vehicle;
          recyclableDistanceSq = distanceSq;
        }
      }
      if (!recyclable) break;

      let selected: RecoveryLane | null = null;
      let bestScore = -Infinity;
      for (const lane of this.recoveryLanes) {
        this.getLanePosition(lane, this.candidatePosition);
        const distanceSq = this.candidatePosition.distanceToSquared(playerPosition);
        if (distanceSq < 42 * 42 || distanceSq > 148 * 148) continue;
        if (playerCullBounds && !playerCullBounds.containsPoint(this.candidatePosition)) continue;
        this.streamOffset.subVectors(this.candidatePosition, playerPosition);
        const ahead = this.streamOffset.dot(this.streamForward);
        if (ahead < 0) continue;

        let nearestSq = Infinity;
        for (const other of this.vehicles) {
          if (other !== recyclable) {
            nearestSq = Math.min(nearestSq, this.candidatePosition.distanceToSquared(other.position));
          }
        }
        if (nearestSq < 13 * 13) continue;
        const distance = Math.sqrt(distanceSq);
        const score = ahead * 0.18 - Math.abs(distance - 105) * 0.5
          + Math.min(Math.sqrt(nearestSq), 40) * 0.12;
        if (score > bestScore) {
          bestScore = score;
          selected = lane;
        }
      }
      if (!selected) break;

      recyclable.respawn({
        type: recyclable.type,
        color: 0xffffff,
        ...selected,
      });
      activeCount++;
    }
  }

  private createPursuitPool(): void {
    for (let index = 0; index < 10; index++) {
      const type: VehicleType = index < 5 ? 'police' : 'van';
      const vehicle = new Vehicle(this.world, this.audio, {
        type,
        color: 0xe8ece8,
        axis: 'x',
        roadCenter: ROAD_CENTERS[0],
        direction: 1,
        laneSide: 1,
        along: ROAD_CENTERS[0],
        missionRole: 'police',
        state: 'parked',
      }, this.laneGraph);
      vehicle.resetForPursuitPool();
      this.pursuitPool.push(vehicle);
    }
  }

  private spawnFleet(): void {
    for (let index = 0; index < FLEET.length; index++) {
      const axis: RoadAxis = index % 2 === 0 ? 'x' : 'z';
      const roadCenters = axis === 'x' ? TRAFFIC_ROAD_CENTERS_Z : TRAFFIC_ROAD_CENTERS_X;
      const alongCenters = axis === 'x' ? TRAFFIC_ROAD_CENTERS_X : TRAFFIC_ROAD_CENTERS_Z;
      const roadIndex = (index * 7 + 113) % roadCenters.length;
      const segment = (index * 197 + 113) % (alongCenters.length - 1);
      const type = FLEET[index];
      const supercarModel: SupercarModel | undefined = type === 'supercar'
        ? index % 2 === 0 ? 'BUGATTI CHIRON' : 'LAMBORGHINI AVENTADOR'
        : undefined;
      const spawn: VehicleSpawn = {
        type,
        supercarModel,
        color: COLORS[type][Math.floor(index / 5) % COLORS[type].length],
        axis,
        roadCenter: roadCenters[roadIndex],
        direction: Math.floor(index / 2) % 2 === 0 ? 1 : -1,
        laneSide: 1,
        along: (alongCenters[segment] + alongCenters[segment + 1]) / 2,
      };
      const spawnX = axis === 'x' ? spawn.along : spawn.roadCenter;
      const spawnZ = axis === 'z' ? spawn.along : spawn.roadCenter;
      if (!isValidTrafficRoadPoint(spawnX, spawnZ, axis) || isWithinWaterpark(spawnX, spawnZ, 5)) continue;
      this.vehicles.push(new Vehicle(this.world, this.audio, spawn, this.laneGraph));
    }
    this.spawnBikes();
  }

  private spawnBikes(): void {
    const parked = [
      { position: [-34, -12] as [number, number], yaw: 0 },
      { position: [-6, -12] as [number, number], yaw: Math.PI },
      { position: [10, -10] as [number, number], yaw: 0 },
      { position: [30, -10] as [number, number], yaw: Math.PI },
    ];
    for (let index = 0; index < parked.length; index++) {
      const bikeModel = index % 2 === 0 ? 'APEX R1' : 'NEON VIPER';
      this.vehicles.push(new Vehicle(this.world, this.audio, {
        type: 'bike',
        bikeModel,
        state: 'parked',
        position: parked[index].position,
        yaw: parked[index].yaw,
        color: COLORS.bike[index % COLORS.bike.length],
        axis: 'x',
        roadCenter: 0,
        direction: 1,
        laneSide: 1,
        along: 0,
      }, this.laneGraph));
    }

    for (let index = 0; index < 4; index++) {
      const axis: RoadAxis = index % 2 === 0 ? 'x' : 'z';
      const segment = (index * 5 + 2) % (ROAD_CENTERS.length - 1);
      const roadCenter = ROAD_CENTERS[(index * 3 + 6) % ROAD_CENTERS.length];
      const along = (ROAD_CENTERS[segment] + ROAD_CENTERS[segment + 1]) / 2;
      const spawnX = axis === 'x' ? along : roadCenter;
      const spawnZ = axis === 'z' ? along : roadCenter;
      if (isWithinWaterpark(spawnX, spawnZ, 5)) continue;
      this.vehicles.push(new Vehicle(this.world, this.audio, {
        type: 'bike',
        bikeModel: index % 2 === 0 ? 'APEX R1' : 'NEON VIPER',
        color: COLORS.bike[index % COLORS.bike.length],
        axis,
        roadCenter,
        direction: index % 3 === 0 ? -1 : 1,
        laneSide: 1,
        along,
      }, this.laneGraph));
    }
  }

  private resolveCollisions(
    player: Player,
    playerCullBounds?: THREE.Box3,
    worldPositionOverride?: THREE.Vector3,
  ): void {
    const playerPosition = this.getPlayerPosition(player, worldPositionOverride);
    for (let i = 0; i < this.vehicles.length; i++) {
      const first = this.vehicles[i];
      const firstInBounds = playerCullBounds?.containsPoint(first.position) ?? true;
      const firstNearPlayer = firstInBounds
        && first.position.distanceToSquared(playerPosition) <= 60 * 60;
      for (let j = i + 1; j < this.vehicles.length; j++) {
        const second = this.vehicles[j];
        const secondInBounds = playerCullBounds?.containsPoint(second.position) ?? true;
        const secondNearPlayer = secondInBounds
          && second.position.distanceToSquared(playerPosition) <= 60 * 60;
        if (!firstNearPlayer && !secondNearPlayer) continue;
        const dx = second.position.x - first.position.x;
        const dz = second.position.z - first.position.z;
        const distanceSq = dx * dx + dz * dz;
        const broadPhaseRadius = first.collisionRadius + second.collisionRadius;
        if (distanceSq > broadPhaseRadius * broadPhaseRadius
          || !this.getVehicleOverlap(first, second, dx, dz)) continue;

        const inverseFirstMass = 1 / first.mass;
        const inverseSecondMass = 1 / second.mass;
        const inverseMassSum = inverseFirstMass + inverseSecondMass;
        const correction = (this.collisionOverlap + 0.001) / inverseMassSum;
        first.position.addScaledVector(this.collisionNormal, -correction * inverseFirstMass);
        second.position.addScaledVector(this.collisionNormal, correction * inverseSecondMass);

        first.getVelocity(this.velocityFirst);
        second.getVelocity(this.velocitySecond);
        const closingSpeed = this.velocityFirst.sub(this.velocitySecond).dot(this.collisionNormal);
        if (closingSpeed <= 0.45) continue;

        const impulseMagnitude = (1 + 0.28) * closingSpeed / inverseMassSum;
        this.impulseScratch.copy(this.collisionNormal).multiplyScalar(-impulseMagnitude);
        const firstSupport = first.halfLength * Math.abs(this.firstForward.dot(this.collisionNormal))
          + first.halfWidth * Math.abs(this.firstRight.dot(this.collisionNormal));
        this.contactScratch.copy(first.position).addScaledVector(this.collisionNormal, firstSupport);
        this.contactScratch.y = 0.82;
        first.applyImpactImpulse(this.impulseScratch, closingSpeed, this.contactScratch);

        this.impulseScratch.copy(this.collisionNormal).multiplyScalar(impulseMagnitude);
        const secondSupport = second.halfLength * Math.abs(this.secondForward.dot(this.collisionNormal))
          + second.halfWidth * Math.abs(this.secondRight.dot(this.collisionNormal));
        this.contactScratch.copy(second.position).addScaledVector(this.collisionNormal, -secondSupport);
        this.contactScratch.y = 0.82;
        second.applyImpactImpulse(this.impulseScratch, closingSpeed, this.contactScratch);
      }
    }
    for (const vehicle of this.vehicles) {
      const withinCullBounds = playerCullBounds?.containsPoint(vehicle.position) ?? true;
      if (withinCullBounds && vehicle.position.distanceToSquared(playerPosition) <= 60 * 60) {
        vehicle.resolveStaticPenetration();
      }
    }

    if (this.activeVehicle || this.hijackingVehicle || player.isDriving) return;
    let playerWasCorrected = false;
    for (let pass = 0; pass < 2; pass++) {
      let corrected = false;
      for (const vehicle of this.vehicles) {
        const collisionRange = vehicle.collisionRadius + 0.48 + 0.75;
        const withinCullBounds = playerCullBounds?.containsPoint(vehicle.position) ?? true;
        const offsetX = vehicle.position.x - player.position.x;
        const offsetZ = vehicle.position.z - player.position.z;
        if (!withinCullBounds
          || offsetX * offsetX + offsetZ * offsetZ > collisionRange * collisionRange) continue;
        corrected = this.world.resolvePlayerVehicleCollision(
          player.position,
          vehicle.position,
          vehicle.yaw,
          vehicle.halfWidth,
          vehicle.halfLength,
          0.48,
        ) || corrected;
      }
      playerWasCorrected = playerWasCorrected || corrected;
      if (!corrected) break;
    }
    if (playerWasCorrected) {
      player.root.position.x = player.position.x;
      player.root.position.z = player.position.z;
    }
  }

  private getVehicleOverlap(first: Vehicle, second: Vehicle, dx: number, dz: number): boolean {
    first.getForward(this.firstForward);
    this.firstRight.set(-this.firstForward.z, 0, this.firstForward.x);
    second.getForward(this.secondForward);
    this.secondRight.set(-this.secondForward.z, 0, this.secondForward.x);
    this.collisionOverlap = Infinity;

    if (!this.testCollisionAxis(first, second, dx, dz, this.firstForward.x, this.firstForward.z)
      || !this.testCollisionAxis(first, second, dx, dz, this.firstRight.x, this.firstRight.z)
      || !this.testCollisionAxis(first, second, dx, dz, this.secondForward.x, this.secondForward.z)
      || !this.testCollisionAxis(first, second, dx, dz, this.secondRight.x, this.secondRight.z)) {
      return false;
    }

    return true;
  }

  private testCollisionAxis(
    first: Vehicle,
    second: Vehicle,
    dx: number,
    dz: number,
    axisX: number,
    axisZ: number,
  ): boolean {
    const firstRadius = first.halfLength * Math.abs(this.firstForward.x * axisX + this.firstForward.z * axisZ)
      + first.halfWidth * Math.abs(this.firstRight.x * axisX + this.firstRight.z * axisZ);
    const secondRadius = second.halfLength * Math.abs(this.secondForward.x * axisX + this.secondForward.z * axisZ)
      + second.halfWidth * Math.abs(this.secondRight.x * axisX + this.secondRight.z * axisZ);
    const projectedDistance = dx * axisX + dz * axisZ;
    const overlap = firstRadius + secondRadius - Math.abs(projectedDistance);
    if (overlap <= 0) return false;
    if (overlap < this.collisionOverlap) {
      this.collisionOverlap = overlap;
      const sign = projectedDistance < 0 ? -1 : 1;
      this.collisionNormal.set(axisX * sign, 0, axisZ * sign);
    }
    return true;
  }

  private processImpactEffects(): void {
    for (const vehicle of this.vehicles) {
      if (!vehicle.impactThisFrame) continue;
      const intensity = vehicle.impactIntensity;
      this.audio.playImpact(intensity);
      this.emitSparks(
        vehicle.impactPoint.x,
        vehicle.impactPoint.y,
        vehicle.impactPoint.z,
        Math.min(9, 3 + Math.floor(intensity / 4)),
      );
      if (vehicle.consumeSmokeBurst()) this.emitSmoke(vehicle);
      if (vehicle === this.activeVehicle) {
        this.currentCameraShake = Math.max(this.currentCameraShake, Math.min(1, intensity / 20));
      }
    }
  }

  private createSparkPool(count: number): void {
    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(this.sparkGeometry, this.sparkMaterial);
      mesh.visible = false;
      this.world.scene.add(mesh);
      this.sparks.push({ mesh, velocity: new THREE.Vector3(), life: 0 });
    }
  }

  private createSmokePool(count: number): void {
    for (let i = 0; i < count; i++) {
      const material = new THREE.MeshBasicMaterial({
        color: 0x202328,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this.smokeGeometry, material);
      mesh.visible = false;
      this.world.scene.add(mesh);
      this.smokeParticles.push({
        mesh,
        material,
        velocity: new THREE.Vector3(),
        life: 0,
        maxLife: 1,
      });
    }
  }

  private emitSmoke(vehicle: Vehicle): void {
    vehicle.getHoodPosition(this.hoodScratch);
    for (let i = 0; i < 5; i++) {
      const particle = this.smokeParticles.find((candidate) => candidate.life <= 0);
      if (!particle) return;
      particle.mesh.position.copy(this.hoodScratch);
      particle.mesh.position.x += (Math.random() - 0.5) * 0.45;
      particle.mesh.position.z += (Math.random() - 0.5) * 0.45;
      particle.velocity.set((Math.random() - 0.5) * 0.55, 0.65 + Math.random() * 0.5, (Math.random() - 0.5) * 0.55);
      particle.maxLife = 1.3 + Math.random() * 0.65;
      particle.life = particle.maxLife;
      particle.material.opacity = 0.58;
      particle.mesh.scale.setScalar(0.55 + Math.random() * 0.3);
      particle.mesh.visible = true;
    }
  }

  private updateSmoke(deltaTime: number): void {
    for (const particle of this.smokeParticles) {
      if (particle.life <= 0) continue;
      particle.life -= deltaTime;
      particle.velocity.y = Math.min(1.7, particle.velocity.y + deltaTime * 0.34);
      particle.mesh.position.addScaledVector(particle.velocity, deltaTime);
      const age = 1 - Math.max(0, particle.life) / particle.maxLife;
      particle.mesh.scale.setScalar(0.65 + age * 1.6);
      particle.material.opacity = Math.max(0, (1 - age) * 0.58);
      if (particle.life <= 0) particle.mesh.visible = false;
    }
  }

  private createRecoveryLanes(): void {
    for (const axis of ['x', 'z'] as const) {
      const roadCenters = axis === 'x' ? TRAFFIC_ROAD_CENTERS_Z : TRAFFIC_ROAD_CENTERS_X;
      const alongCenters = axis === 'x' ? TRAFFIC_ROAD_CENTERS_X : TRAFFIC_ROAD_CENTERS_Z;
      for (const roadCenter of roadCenters) {
        for (let segment = 0; segment < alongCenters.length - 1; segment++) {
          const along = (alongCenters[segment] + alongCenters[segment + 1]) / 2;
          const x = axis === 'x' ? along : roadCenter;
          const z = axis === 'z' ? along : roadCenter;
          if (!isValidTrafficRoadPoint(x, z, axis)) continue;
          for (const direction of [-1, 1]) {
            const lane = { axis, roadCenter, direction, laneSide: 1, along };
            this.getLanePosition(lane, this.candidatePosition);
            if (!isWithinWaterpark(this.candidatePosition.x, this.candidatePosition.z, 6)) {
              this.recoveryLanes.push(lane);
            }
          }
          for (const road of [
            { start: -800, end: -680, center: 46 },
            { start: -720, end: -520, center: 87 },
          ]) {
            for (let along = road.start; along <= road.end; along += 20) {
              for (const direction of [-1, 1]) {
                this.recoveryLanes.push({
                  axis: 'x',
                  roadCenter: road.center,
                  direction,
                  laneSide: 1,
                  along,
                  routeLocked: true,
                });
              }
            }
          }
        }
      }
    }
  }

  private recoverStuckVehicles(playerPosition: THREE.Vector3): void {
    for (const vehicle of this.vehicles) {
      if (!vehicle.needsRecovery || vehicle.position.distanceToSquared(playerPosition) > 60 * 60) continue;
      let selected: RecoveryLane | null = null;
      let bestScore = -Infinity;
      for (const lane of this.recoveryLanes) {
        this.getLanePosition(lane, this.candidatePosition);
        const distanceFromStuck = this.candidatePosition.distanceToSquared(vehicle.position);
        if (distanceFromStuck < 55 * 55 || this.candidatePosition.distanceToSquared(playerPosition) < 9 * 9) continue;
        let nearestSq = Infinity;
        for (const other of this.vehicles) {
          if (other === vehicle) continue;
          nearestSq = Math.min(nearestSq, this.candidatePosition.distanceToSquared(other.position));
        }
        if (nearestSq < 8.5 * 8.5) continue;
        const score = Math.min(nearestSq, 45 * 45) + Math.min(distanceFromStuck, 180 * 180) * 0.02;
        if (score > bestScore) {
          bestScore = score;
          selected = lane;
        }
      }
      if (selected) {
        vehicle.respawn({
          type: vehicle.type,
          color: 0xffffff,
          ...selected,
        });
      }
    }
  }

  private getLanePosition(lane: RecoveryLane, target: THREE.Vector3): THREE.Vector3 {
    if (lane.axis === 'x') {
      const rightZ = lane.direction;
      return target.set(lane.along, 0, lane.roadCenter + rightZ * 2.2 * lane.laneSide);
    }
    const rightX = -lane.direction;
    return target.set(lane.roadCenter + rightX * 2.2 * lane.laneSide, 0, lane.along);
  }

  private emitSparks(x: number, y: number, z: number, count: number): void {
    for (let i = 0; i < count; i++) {
      const spark = this.sparks.find((candidate) => candidate.life <= 0);
      if (!spark) return;
      spark.mesh.position.set(x, y, z);
      spark.velocity.set(
        (Math.random() - 0.5) * 8,
        2 + Math.random() * 5,
        (Math.random() - 0.5) * 8,
      );
      spark.life = 0.22 + Math.random() * 0.32;
      spark.mesh.visible = true;
      spark.mesh.scale.setScalar(0.55 + Math.random() * 0.9);
    }
  }

  private updateSparks(deltaTime: number): void {
    for (const spark of this.sparks) {
      if (spark.life <= 0) continue;
      spark.life -= deltaTime;
      spark.velocity.y -= 16 * deltaTime;
      spark.mesh.position.addScaledVector(spark.velocity, deltaTime);
      if (spark.life <= 0) spark.mesh.visible = false;
    }
  }

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    this.keys.add(event.code);
  };

  private readonly onKeyUp = (event: KeyboardEvent): void => {
    this.keys.delete(event.code);
  };

  private readonly clearKeys = (): void => {
    this.keys.clear();
  };
}
