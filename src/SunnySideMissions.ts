import * as THREE from 'three';
import { NPCManager } from './NPCManager';
import { Player } from './Player';
import { TrafficManager } from './TrafficManager';
import { Vehicle } from './Vehicle';
import { World } from './World';

type MissionId = 'neon-viper' | 'midnight-delivery' | 'street-king';

type MissionGiver = {
  id: MissionId;
  name: string;
  x: number;
  z: number;
};

type DeliveryStop = {
  name: string;
  x: number;
  z: number;
};

type TimeTrialCheckpoint = {
  x: number;
  z: number;
};

type ActiveMission =
  | { id: 'neon-viper'; elapsed: number; bike: Vehicle }
  | { id: 'midnight-delivery'; elapsed: number; deliveryIndex: number }
  | { id: 'street-king'; elapsed: number; checkpointIndex: number };

export type SunnySideMissionPrompt = {
  missionId: MissionId;
  name: string;
  action: string;
};

export type SunnySideMissionHud = {
  name: string;
  objective: string;
  reward: string;
  remainingSeconds: number;
};

const MISSION_GIVERS: MissionGiver[] = [
  { id: 'neon-viper', name: 'VANCE CUSTOMS', x: 620, z: -130 },
  { id: 'midnight-delivery', name: 'RAMEN BAR', x: 699, z: -10.8 },
  { id: 'midnight-delivery', name: 'FOOD TRUCK PLAZA', x: 620, z: 109 },
  { id: 'street-king', name: 'BASKETBALL COURT', x: 740, z: 229.4 },
  { id: 'street-king', name: 'STUNT SITE', x: 700, z: -291.5 },
];

const BOOST_CHECKPOINT = { x: 800, z: 80 };
const DELIVERY_STOPS: DeliveryStop[] = [
  { name: 'SUNNY PARK', x: 540, z: -171 },
  { name: 'EAST GARDEN', x: 700, z: 68 },
  { name: 'ZEN PLAZA', x: 780, z: 348 },
];
const TIME_TRIAL_CHECKPOINTS: TimeTrialCheckpoint[] = [
  { x: 708, z: -299 },
  { x: 720, z: -280 },
  { x: 760, z: -160 },
  { x: 800, z: 80 },
  { x: 780, z: 332 },
];

const CHECKPOINT_RADIUS_SQ = 5.2 * 5.2;
const INTERACTION_RADIUS_SQ = 4.8 * 4.8;
const MARKER_GEOMETRY = new THREE.TorusGeometry(1.45, 0.075, 5, 18);
const MARKER_MATERIAL = new THREE.MeshBasicMaterial({
  color: 0xffffff,
  transparent: true,
  opacity: 0.88,
  depthWrite: false,
  toneMapped: false,
});

export class SunnySideMissions {
  private readonly world: World;
  private readonly markerRoot = new THREE.Group();
  private readonly markerMesh = new THREE.InstancedMesh(MARKER_GEOMETRY, MARKER_MATERIAL, 5);
  private readonly markerDummy = new THREE.Object3D();
  private readonly localPosition = new THREE.Vector3();
  private readonly offsetX: number;
  private active: ActiveMission | null = null;

  constructor(world: World, offsetX = 0) {
    this.offsetX = offsetX;
    this.world = world;
    this.markerRoot.name = 'sunny-side-mission-markers';
    this.markerRoot.position.x = offsetX;
    this.markerRoot.visible = false;
    this.markerRoot.add(this.markerMesh);
    for (let index = 0; index < this.markerMesh.count; index++) {
      this.markerDummy.position.set(0, -20, 0);
      this.markerDummy.scale.setScalar(0.001);
      this.markerDummy.updateMatrix();
      this.markerMesh.setMatrixAt(index, this.markerDummy.matrix);
    }
    this.markerMesh.instanceMatrix.needsUpdate = true;
    this.markerMesh.computeBoundingSphere();
    world.scene.add(this.markerRoot);
  }

  getInteractionPrompt(position: THREE.Vector3, driving: boolean): SunnySideMissionPrompt | null {
    if (driving) return null;
    const localPosition = this.toLocalPosition(position);
    if (this.active?.id === 'midnight-delivery') {
      const stop = DELIVERY_STOPS[this.active.deliveryIndex];
      if (stop && this.distanceSquared(localPosition, stop.x, stop.z) <= INTERACTION_RADIUS_SQ) {
        return {
          missionId: 'midnight-delivery',
          name: stop.name,
          action: 'DELIVER HOT FOOD',
        };
      }
      return null;
    }
    if (this.active) return null;

    let closest: MissionGiver | null = null;
    let closestDistanceSq = INTERACTION_RADIUS_SQ;
    for (const giver of MISSION_GIVERS) {
      const distanceSq = this.distanceSquared(localPosition, giver.x, giver.z);
      if (distanceSq < closestDistanceSq) {
        closest = giver;
        closestDistanceSq = distanceSq;
      }
    }
    if (!closest) return null;
    return {
      missionId: closest.id,
      name: closest.name,
      action: closest.id === 'midnight-delivery'
        ? 'START MIDNIGHT DELIVERY'
        : closest.id === 'street-king'
          ? 'START STREET KING'
          : 'START NEON VIPER BOOST',
    };
  }

  handleInteraction(
    position: THREE.Vector3,
    player: Player,
    traffic: TrafficManager,
    npcManager: NPCManager,
    driving: boolean,
  ): string | null {
    const prompt = this.getInteractionPrompt(position, driving);
    if (!prompt) return null;
    if (this.active?.id === 'midnight-delivery') {
      this.active.deliveryIndex++;
      if (this.active.deliveryIndex >= DELIVERY_STOPS.length) {
        return this.finish(true, 'MIDNIGHT DELIVERY COMPLETE', player, traffic, npcManager, position);
      }
      this.syncMarkers();
      return `PACKAGE DELIVERED · ${this.active.deliveryIndex}/${DELIVERY_STOPS.length}`;
    }

    if (this.active) return null;
    if (prompt.missionId === 'neon-viper') {
      const bike = traffic.addMissionVehicle({
        type: 'bike',
        bikeModel: 'NEON VIPER',
        color: 0x1ac4ca,
        state: 'parked',
        position: [620 + this.offsetX, -127],
        yaw: Math.PI,
        axis: 'x',
        roadCenter: -120,
        direction: 1,
        laneSide: 1,
        along: 620 + this.offsetX,
      });
      this.active = { id: 'neon-viper', elapsed: 0, bike };
      npcManager.setMissionWantedTier(2, player.position, traffic, 45);
      this.syncMarkers();
      return 'NEON VIPER BOOST STARTED · STEAL THE SHOWROOM BIKE';
    }
    if (prompt.missionId === 'midnight-delivery') {
      this.active = { id: 'midnight-delivery', elapsed: 0, deliveryIndex: 0 };
      this.syncMarkers();
      return 'MIDNIGHT DELIVERY STARTED · DELIVER 3 HOT FOOD PACKAGES';
    }
    this.active = { id: 'street-king', elapsed: 0, checkpointIndex: 0 };
    this.syncMarkers();
    return 'STREET KING STARTED · HIT 5 RINGS ON FOOT OR BIKE';
  }

  update(
    deltaTime: number,
    position: THREE.Vector3,
    player: Player,
    traffic: TrafficManager,
    npcManager: NPCManager,
    driving: boolean,
  ): void {
    const mission = this.active;
    if (!mission) return;
    const localPosition = this.toLocalPosition(position);
    mission.elapsed += Math.min(deltaTime, 0.05);
    const timeLimit = this.getTimeLimit(mission.id);
    if (mission.elapsed >= timeLimit) {
      this.finish(false, 'MISSION FAILED · TIME EXPIRED', player, traffic, npcManager, position);
      return;
    }

    if (mission.id === 'neon-viper') {
      if (traffic.getDrivingVehicle() !== mission.bike) return;
      if (this.distanceSquared(localPosition, BOOST_CHECKPOINT.x, BOOST_CHECKPOINT.z) <= CHECKPOINT_RADIUS_SQ) {
        this.finish(true, 'NEON VIPER BOOST COMPLETE', player, traffic, npcManager, position);
      }
      return;
    }

    if (mission.id !== 'street-king') return;
    const drivingVehicle = traffic.getDrivingVehicle();
    const validMode = !driving || drivingVehicle?.type === 'bike';
    if (!validMode) return;
    const checkpoint = TIME_TRIAL_CHECKPOINTS[mission.checkpointIndex];
    if (!checkpoint || this.distanceSquared(localPosition, checkpoint.x, checkpoint.z) > CHECKPOINT_RADIUS_SQ) return;
    mission.checkpointIndex++;
    if (mission.checkpointIndex >= TIME_TRIAL_CHECKPOINTS.length) {
      this.finish(true, 'STREET KING COMPLETE', player, traffic, npcManager, position);
      return;
    }
    this.syncMarkers();
  }

  getHudState(): SunnySideMissionHud | null {
    const mission = this.active;
    if (!mission) return null;
    const timeLimit = this.getTimeLimit(mission.id);
    if (mission.id === 'neon-viper') {
      return {
        name: 'NEON VIPER BOOST',
        objective: mission.bike.state === 'player'
          ? 'RIDE TO THE DISTRICT CHECKPOINT'
          : 'STEAL THE SHOWROOM NEON VIPER',
        reward: '$250',
        remainingSeconds: Math.max(0, timeLimit - mission.elapsed),
      };
    }
    if (mission.id === 'midnight-delivery') {
      const stop = DELIVERY_STOPS[mission.deliveryIndex];
      return {
        name: 'MIDNIGHT DELIVERY',
        objective: `DROP-OFF ${mission.deliveryIndex + 1}/3 · ${stop?.name ?? 'SUNNY SIDE'}`,
        reward: '$150 + FULL HEALTH',
        remainingSeconds: Math.max(0, timeLimit - mission.elapsed),
      };
    }
    return {
      name: 'STREET KING',
      objective: `HIT RING ${mission.checkpointIndex + 1}/5 · FOOT OR BIKE`,
      reward: '$200',
      remainingSeconds: Math.max(0, timeLimit - mission.elapsed),
    };
  }

  get radarPosition(): { x: number; z: number } | null {
    const mission = this.active;
    if (!mission) return null;
    if (mission.id === 'neon-viper') return { ...BOOST_CHECKPOINT, x: BOOST_CHECKPOINT.x + this.offsetX };
    if (mission.id === 'midnight-delivery') {
      const stop = DELIVERY_STOPS[mission.deliveryIndex];
      return stop ? { x: stop.x + this.offsetX, z: stop.z } : null;
    }
    const checkpoint = TIME_TRIAL_CHECKPOINTS[mission.checkpointIndex];
    return checkpoint ? { x: checkpoint.x + this.offsetX, z: checkpoint.z } : null;
  }

  private finish(
    success: boolean,
    message: string,
    player: Player,
    traffic: TrafficManager,
    npcManager: NPCManager,
    position: THREE.Vector3,
  ): string {
    const mission = this.active;
    if (!mission) return message;
    if (success) {
      if (mission.id === 'neon-viper') npcManager.awardCash(250, 'NEON VIPER BOOST');
      else if (mission.id === 'midnight-delivery') {
        npcManager.awardCash(150, 'MIDNIGHT DELIVERY');
        player.restoreHealth(100);
      } else npcManager.awardCash(200, 'STREET KING');
    }
    if (mission.id === 'neon-viper') {
      npcManager.clearWantedHeat(position, traffic);
      traffic.removeMissionVehicle(mission.bike);
    }
    this.active = null;
    this.syncMarkers();
    return message;
  }

  private getTimeLimit(id: MissionId): number {
    if (id === 'neon-viper') return 45;
    if (id === 'midnight-delivery') return 100;
    return 120;
  }

  private syncMarkers(): void {
    const mission = this.active;
    if (!mission) {
      this.markerRoot.visible = false;
      return;
    }
    let markers: Array<{ x: number; z: number; color: number }>;
    if (mission.id === 'neon-viper') {
      markers = [{ ...BOOST_CHECKPOINT, color: 0x5df4ed }];
    } else if (mission.id === 'midnight-delivery') {
      markers = DELIVERY_STOPS.map((stop, index) => ({
        ...stop,
        color: index === mission.deliveryIndex ? 0xffc15c : 0x568b8c,
      }));
    } else {
      markers = TIME_TRIAL_CHECKPOINTS.map((checkpoint, index) => ({
        ...checkpoint,
        color: index === mission.checkpointIndex ? 0xff6ed1 : 0x9a6f9c,
      }));
    }
    this.markerMesh.count = markers.length;
    for (let index = 0; index < markers.length; index++) {
      const marker = markers[index];
      this.markerDummy.position.set(marker.x, 0.16, marker.z);
      this.markerDummy.rotation.set(-Math.PI / 2, 0, 0);
      this.markerDummy.scale.setScalar(1);
      this.markerDummy.updateMatrix();
      this.markerMesh.setMatrixAt(index, this.markerDummy.matrix);
      this.markerMesh.setColorAt(index, new THREE.Color(marker.color));
    }
    this.markerMesh.instanceMatrix.needsUpdate = true;
    if (this.markerMesh.instanceColor) this.markerMesh.instanceColor.needsUpdate = true;
    this.markerMesh.computeBoundingSphere();
    this.markerRoot.visible = true;
  }

  private distanceSquared(position: THREE.Vector3, x: number, z: number): number {
    const dx = position.x - x;
    const dz = position.z - z;
    return dx * dx + dz * dz;
  }

  private toLocalPosition(position: THREE.Vector3): THREE.Vector3 {
    return this.localPosition.copy(position).setX(position.x - this.offsetX);
  }
}
