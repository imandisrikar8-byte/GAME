import * as THREE from 'three';
import { NPCManager } from './NPCManager';
import { TrafficManager } from './TrafficManager';
import { Player } from './Player';
import { WantedSystem } from './WantedSystem';
import { World } from './World';
import type { Vehicle } from './Vehicle';

type MissionPhase = 'inactive' | 'crew' | 'convoy' | 'getaway' | 'return' | 'passed';
type MissionWaypoint = 'crew' | 'vehicle' | 'safehouse';

const MISSION_ENTRY = new THREE.Vector3(24.4, 0.14, 18.5);
const ENTRY_RANGE_SQ = 5.2 * 5.2;
const SAFEHOUSE_RANGE_SQ = 5.8 * 5.8;

const markerGeometry = new THREE.TorusGeometry(1.05, 0.065, 7, 28);
const entryMaterial = new THREE.MeshBasicMaterial({
  color: 0xffd365,
  transparent: true,
  opacity: 0.88,
  side: THREE.DoubleSide,
  depthWrite: false,
  toneMapped: false,
});
const targetMaterial = new THREE.MeshBasicMaterial({
  color: 0xffd365,
  transparent: true,
  opacity: 0.86,
  side: THREE.DoubleSide,
  depthWrite: false,
  toneMapped: false,
});
const crewMaterial = new THREE.MeshBasicMaterial({
  color: 0x63f2ec,
  transparent: true,
  opacity: 0.78,
  side: THREE.DoubleSide,
  depthWrite: false,
  toneMapped: false,
});

export class MissionManager {
  private readonly world: World;
  private readonly npcs: NPCManager;
  private readonly wanted: WantedSystem;
  private readonly traffic: TrafficManager;
  private readonly entryMarker: THREE.Mesh;
  private readonly targetMarker: THREE.Mesh;
  private readonly crewMarkers: THREE.Mesh[] = [];
  private readonly waypointScratch = new THREE.Vector3();
  private readonly currentPlayerPosition = new THREE.Vector3();
  private readonly distanceScratch = new THREE.Vector3();
  private readonly convoyVehicles: Vehicle[] = [];
  private readonly escorts: Vehicle[] = [];
  private phase: MissionPhase = 'inactive';
  private waypoint: MissionWaypoint = 'crew';
  private valkyrie: Vehicle | null = null;
  private unlockedValkyrie: Vehicle | null = null;
  private bannerTimer = 0;
  private bannerMessage = '';
  private animationTime = 0;

  constructor(world: World, npcs: NPCManager, wanted: WantedSystem, traffic: TrafficManager) {
    this.world = world;
    this.npcs = npcs;
    this.wanted = wanted;
    this.traffic = traffic;
    this.entryMarker = this.createMarker(entryMaterial, 1.18);
    this.entryMarker.position.copy(MISSION_ENTRY);
    this.world.scene.add(this.entryMarker);
    this.targetMarker = this.createMarker(targetMaterial, 1.32);
    this.targetMarker.visible = false;
    this.world.scene.add(this.targetMarker);

    for (let i = 0; i < 4; i++) {
      const marker = this.createMarker(crewMaterial, 0.94);
      marker.visible = false;
      this.crewMarkers.push(marker);
      this.world.scene.add(marker);
    }
  }

  get hudVisible(): boolean {
    return this.phase !== 'inactive';
  }

  get bannerVisible(): boolean {
    return this.bannerTimer > 0;
  }

  get bannerText(): string {
    return this.bannerMessage;
  }

  get actLabel(): string {
    switch (this.phase) {
      case 'crew': return 'ACT 1 · RALLY THE CREW';
      case 'convoy': return 'ACT 2 · THE VALKYRIE X CONVOY';
      case 'getaway': return 'ACT 3 · THREE-STAR GETAWAY';
      case 'return': return 'FINALE · RETURN TO SRIKAR';
      case 'passed': return 'MISSION COMPLETE';
      default: return '';
    }
  }

  get objective(): string {
    const crew = this.npcs.getMissionCrewState();
    switch (this.phase) {
      case 'crew':
        return crew.recruited < crew.total
          ? `Recruit the squad · ${crew.recruited}/${crew.total}`
          : crew.allBoarded
            ? 'Crew aboard · hijack a 4-door vehicle'
            : 'Get all four crew members into a 4-door vehicle';
      case 'convoy':
        return 'Catch the gold prototype and press E to hijack VALKYRIE X';
      case 'getaway':
        return `Evade the pursuit · ${Math.ceil(this.wanted.getawayRemaining)}s`;
      case 'return':
        return 'Return to Srikar’s safehouse marker';
      case 'passed':
        return 'Valkyrie X unlocked · free roam';
      default:
        return '';
    }
  }

  get timerText(): string {
    return this.phase === 'getaway' ? `${Math.ceil(this.wanted.getawayRemaining)}s` : '';
  }

  handleKey(code: string, player: Player, traffic: TrafficManager): boolean {
    if (code === 'KeyM') {
      this.startMission(traffic);
      return true;
    }
    if (code === 'KeyT' && this.phase === 'inactive') {
      const playerPosition = traffic.getPlayerPosition(player);
      this.currentPlayerPosition.copy(playerPosition);
      if (this.distanceSquared(playerPosition, MISSION_ENTRY) <= ENTRY_RANGE_SQ) {
        this.startMission(traffic);
        return true;
      }
    }
    return false;
  }

  update(deltaTime: number, player: Player, traffic: TrafficManager): void {
    const dt = Math.min(deltaTime, 0.05);
    this.animationTime += dt;
    this.bannerTimer = Math.max(0, this.bannerTimer - dt);
    const playerPosition = traffic.getPlayerPosition(player);
    this.currentPlayerPosition.copy(playerPosition);

    if (this.phase === 'crew') {
      const crew = this.npcs.getMissionCrewState();
      const vehicle = traffic.getDrivingVehicle();
      if (crew.recruited === crew.total && crew.allBoarded && vehicle?.hasFourDoors) {
        this.spawnConvoy(traffic);
      }
    } else if (this.phase === 'convoy' && this.valkyrie && traffic.getDrivingVehicle() === this.valkyrie) {
      this.phase = 'getaway';
      this.wanted.activate(traffic, playerPosition, this.escorts);
      this.showBanner('3-STAR WANTED · ESCAPE THE PURSUIT', 3.2);
    } else if (this.phase === 'getaway') {
      this.wanted.update(dt);
      if (this.wanted.getawayComplete) {
        this.phase = 'return';
        this.waypoint = 'safehouse';
        this.showBanner('GETAWAY COMPLETE · RETURN TO SRIKAR', 3.2);
      }
    } else if (this.phase === 'return') {
      const safehouse = this.npcs.srikar.root.position;
      if (this.distanceSquared(playerPosition, safehouse) <= SAFEHOUSE_RANGE_SQ) {
        this.completeMission(traffic);
      }
    }

    this.updateWaypoint();
  }

  getWaypoint(target: THREE.Vector3): string | null {
    if (this.phase === 'inactive' || this.phase === 'passed') return null;
    if (this.waypoint === 'crew') {
      const crew = this.npcs.getMissionCrewState();
      if (crew.recruited < crew.total) {
        let closest: THREE.Vector3 | null = null;
        let closestDistance = Infinity;
        for (let i = 0; i < 4; i++) {
          const member = this.npcs.getSquadTarget(i);
          if (!member || member.recruited || member.boarded) continue;
          const distance = this.distanceSquared(member.position, this.currentPlayerPosition);
          if (distance < closestDistance) {
            closest = member.position;
            closestDistance = distance;
          }
        }
        if (closest) {
          target.copy(closest);
          return 'RECRUIT CREW';
        }
      }

      let nearestVehicle: Vehicle | null = null;
      let nearestDistance = Infinity;
      for (const vehicle of this.traffic.vehicles) {
        if (vehicle.state !== 'ai' || !vehicle.hasFourDoors) continue;
        const distance = this.distanceSquared(vehicle.position, this.currentPlayerPosition);
        if (distance < nearestDistance) {
          nearestDistance = distance;
          nearestVehicle = vehicle;
        }
      }
      if (nearestVehicle) {
        target.copy(nearestVehicle.position);
        return '4-DOOR VEHICLE';
      }
      return null;
    }

    if (this.waypoint === 'vehicle' && this.valkyrie) {
      target.copy(this.valkyrie.position);
      return 'VALKYRIE X';
    }
    if (this.waypoint === 'safehouse') {
      target.copy(this.npcs.srikar.root.position);
      return 'SRIKAR SAFEHOUSE';
    }
    return null;
  }

  dispose(traffic: TrafficManager): void {
    this.wanted.clear(traffic);
    this.clearConvoy(traffic);
    this.entryMarker.removeFromParent();
    this.targetMarker.removeFromParent();
    for (const marker of this.crewMarkers) marker.removeFromParent();
  }

  private startMission(traffic: TrafficManager): void {
    this.wanted.clear(traffic);
    this.clearConvoy(traffic);
    this.phase = 'crew';
    this.waypoint = 'crew';
    this.showBanner('MISSION 1: NEON MIDNIGHT — THE GOLDEN DRIVE', 4.8);
  }

  private spawnConvoy(traffic: TrafficManager): void {
    this.phase = 'convoy';
    this.waypoint = 'vehicle';
    const route = {
      axis: 'x' as const,
      roadCenter: 40,
      direction: 1,
      laneSide: 1,
      routeLocked: true,
    };
    const front = traffic.addMissionVehicle({
      ...route,
      type: 'muscle',
      color: 0x11151a,
      missionRole: 'syndicate',
      along: -78,
    });
    this.valkyrie = traffic.addMissionVehicle({
      ...route,
      type: 'supercar',
      color: 0xe7b42f,
      missionRole: 'valkyrie',
      along: -84,
    });
    const rear = traffic.addMissionVehicle({
      ...route,
      type: 'muscle',
      color: 0x0d1116,
      missionRole: 'syndicate',
      along: -90,
    });
    this.escorts.push(front, rear);
    this.convoyVehicles.push(front, this.valkyrie, rear);
    this.showBanner('ACT 2: HIJACK THE VALKYRIE X', 3.4);
  }

  private completeMission(traffic: TrafficManager): void {
    this.phase = 'passed';
    this.waypoint = 'safehouse';
    this.unlockedValkyrie = this.valkyrie;
    this.wanted.clear(traffic);
    for (const escort of this.escorts) {
      if (escort !== traffic.getDrivingVehicle()) traffic.removeMissionVehicle(escort);
    }
    this.escorts.length = 0;
    this.convoyVehicles.length = 0;
    this.showBanner('MISSION PASSED! +$50,000 & VALKYRIE X UNLOCKED', 7);
  }

  private clearConvoy(traffic: TrafficManager): void {
    const activeVehicle = traffic.getDrivingVehicle();
    if (this.valkyrie === activeVehicle) this.unlockedValkyrie = this.valkyrie;
    for (const vehicle of this.convoyVehicles) {
      if (vehicle === this.unlockedValkyrie || vehicle === activeVehicle) continue;
      traffic.removeMissionVehicle(vehicle);
    }
    this.convoyVehicles.length = 0;
    this.escorts.length = 0;
    this.valkyrie = null;
    this.waypoint = 'crew';
  }

  private updateWaypoint(): void {
    if (this.phase === 'crew') {
      this.waypoint = 'crew';
    } else if (this.phase === 'convoy') {
      this.waypoint = 'vehicle';
    } else if (this.phase === 'getaway' || this.phase === 'return') {
      this.waypoint = 'safehouse';
    }

    this.entryMarker.scale.setScalar(1 + Math.sin(this.animationTime * 3.2) * 0.08);
    const entryGlow = 0.66 + (Math.sin(this.animationTime * 4.4) * 0.5 + 0.5) * 0.26;
    entryMaterial.opacity = entryGlow;

    const showCrew = this.phase === 'crew';
    for (let i = 0; i < this.crewMarkers.length; i++) {
      const marker = this.crewMarkers[i];
      const member = this.npcs.getSquadTarget(i);
      if (!member || !showCrew || member.recruited || member.boarded) {
        marker.visible = false;
        continue;
      }
      marker.visible = true;
      marker.position.set(member.position.x, 0.14, member.position.z);
      marker.rotation.z = this.animationTime * 0.55 + i * 0.7;
      marker.scale.setScalar(1 + Math.sin(this.animationTime * 3 + i) * 0.07);
    }

    const waypointLabel = this.getWaypoint(this.waypointScratch);
    this.targetMarker.visible = waypointLabel !== null
      && (this.phase === 'convoy' || this.phase === 'getaway' || this.phase === 'return');
    if (this.targetMarker.visible) {
      this.targetMarker.position.set(this.waypointScratch.x, 0.14, this.waypointScratch.z);
      this.targetMarker.rotation.z = this.animationTime * 0.8;
      this.targetMarker.scale.setScalar(1 + Math.sin(this.animationTime * 3.5) * 0.09);
    }
  }

  private createMarker(material: THREE.MeshBasicMaterial, scale: number): THREE.Mesh {
    const marker = new THREE.Mesh(markerGeometry, material);
    marker.rotation.x = Math.PI / 2;
    marker.scale.setScalar(scale);
    marker.renderOrder = 4;
    return marker;
  }

  private showBanner(message: string, duration: number): void {
    this.bannerMessage = message;
    this.bannerTimer = duration;
  }

  private distanceSquared(first: THREE.Vector3, second: THREE.Vector3): number {
    const dx = first.x - second.x;
    const dz = first.z - second.z;
    return dx * dx + dz * dz;
  }

}
