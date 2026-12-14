import * as THREE from 'three';
import { ROAD_SPACING } from './CityLayout';
import { TrafficManager } from './TrafficManager';
import { Vehicle } from './Vehicle';
import { World } from './World';

type EventKind = 'cash-truck' | 'street-race' | 'supply-drop';

type ActiveStreetEvent = {
  kind: EventKind;
  remaining: number;
  position: THREE.Vector3;
  vehicle: Vehicle | null;
  root: THREE.Group | null;
  raceTarget: THREE.Vector3 | null;
  started: boolean;
  rewardDropped: boolean;
};

const EVENT_DARK = new THREE.MeshStandardMaterial({ color: 0x202c38, metalness: 0.55, roughness: 0.42 });
const EVENT_METAL = new THREE.MeshStandardMaterial({ color: 0x74828a, metalness: 0.76, roughness: 0.3 });
const EVENT_GOLD = new THREE.MeshStandardMaterial({
  color: 0xffd26b,
  emissive: 0xc07713,
  emissiveIntensity: 0.7,
  metalness: 0.58,
  roughness: 0.32,
});
const EVENT_CYAN = new THREE.MeshBasicMaterial({ color: 0x56f3ed, toneMapped: false });
const EVENT_PINK = new THREE.MeshBasicMaterial({ color: 0xff68d2, toneMapped: false });
const EVENT_FLARE = new THREE.MeshBasicMaterial({
  color: 0xff7048,
  transparent: true,
  opacity: 0.24,
  depthWrite: false,
  side: THREE.DoubleSide,
});
const EVENT_BOX = new THREE.BoxGeometry(1, 1, 1);
const EVENT_CYLINDER = new THREE.CylinderGeometry(0.1, 0.1, 1, 8);
const EVENT_TORUS = new THREE.TorusGeometry(3.2, 0.13, 6, 20);
const EVENT_FLARE_GEOMETRY = new THREE.ConeGeometry(2.4, 9, 10, 1, true);

export class StreetEvents {
  private readonly world: World;
  private readonly traffic: TrafficManager;
  private readonly reportCrime: (heat: number, position: THREE.Vector3, label: string) => void;
  private readonly awardCash: (amount: number, label: string) => void;
  private readonly restoreSupplies: () => void;
  private readonly showNotice: (message: string) => void;
  private readonly eventOrder: EventKind[] = ['cash-truck', 'street-race', 'supply-drop'];
  private readonly gridPosition = new THREE.Vector3();
  private activeEvent: ActiveStreetEvent | null = null;
  private eventOrderIndex = 0;
  private nextEventTimer = 18;
  private elapsed = 0;

  constructor(
    world: World,
    traffic: TrafficManager,
    reportCrime: (heat: number, position: THREE.Vector3, label: string) => void,
    awardCash: (amount: number, label: string) => void,
    restoreSupplies: () => void,
    showNotice: (message: string) => void,
  ) {
    this.world = world;
    this.traffic = traffic;
    this.reportCrime = reportCrime;
    this.awardCash = awardCash;
    this.restoreSupplies = restoreSupplies;
    this.showNotice = showNotice;
    for (let index = this.eventOrder.length - 1; index > 0; index--) {
      const swapIndex = Math.floor(Math.random() * (index + 1));
      [this.eventOrder[index], this.eventOrder[swapIndex]] = [this.eventOrder[swapIndex]!, this.eventOrder[index]!];
    }
  }

  get hudVisible(): boolean {
    return this.activeEvent !== null;
  }

  get hudMessage(): string {
    const event = this.activeEvent;
    if (!event) return '';
    if (event.kind === 'cash-truck') return 'ARMORED CASH TRUCK · BLAST REAR DOORS FOR $300';
    if (event.kind === 'supply-drop') return 'ROOFTOP SUPPLY DROP · E TO CLAIM $100 + AMMO + ARMOR';
    if (event.started) return 'STREET RACE LIVE · REACH THE NEON GATE FIRST · $150';
    return 'STREET RACE CHALLENGE · DRIVE UP AND HONK OR PRESS E · $150';
  }

  get radarPosition(): THREE.Vector3 | null {
    if (!this.activeEvent) return null;
    return this.activeEvent.kind === 'street-race' && this.activeEvent.raceTarget
      ? this.activeEvent.raceTarget
      : this.activeEvent.position;
  }

  update(deltaTime: number, playerPosition: THREE.Vector3, playerVehicle: Vehicle | null): void {
    const dt = Math.min(deltaTime, 0.05);
    this.elapsed += dt;
    if (!this.activeEvent) {
      this.nextEventTimer -= dt;
      if (this.nextEventTimer <= 0) this.spawnNextEvent(playerPosition);
      return;
    }

    const event = this.activeEvent;
    event.remaining -= dt;
    if (event.root) {
      event.root.rotation.y += dt * (event.kind === 'street-race' ? 0.45 : 0.24);
      const flare = event.root.getObjectByName('street-event-flare');
      if (flare) {
        flare.visible = Math.sin(this.elapsed * 6) > -0.35;
      }
    }

    if (event.kind === 'cash-truck' && event.rewardDropped && event.root
      && event.position.distanceToSquared(playerPosition) < 4.5 * 4.5) {
      this.awardCash(300, 'ARMORED TRUCK CASH');
      this.showNotice('CASH SECURED · +$300');
      this.endEvent();
      return;
    }
    if (event.kind === 'street-race' && event.started && event.raceTarget) {
      const finishDistanceSq = event.raceTarget.distanceToSquared(playerPosition);
      if (playerVehicle && finishDistanceSq < 8 * 8) {
        this.awardCash(150, 'STREET RACE');
        this.showNotice('STREET RACE WON · +$150');
        this.endEvent();
        return;
      }
      if (event.vehicle && event.vehicle.position.distanceToSquared(event.raceTarget) < 8 * 8) {
        this.showNotice('STREET RACE LOST · RIVAL REACHED THE GATE');
        this.endEvent();
        return;
      }
    }
    if (event.remaining <= 0) this.endEvent();
  }

  handleInteraction(position: THREE.Vector3, playerVehicle: Vehicle | null): string | null {
    const event = this.activeEvent;
    if (!event) return null;
    if (event.kind === 'street-race' && !event.started) {
      if (event.position.distanceToSquared(position) > 14 * 14) return null;
      if (!playerVehicle) return 'GET IN A VEHICLE TO START THE STREET RACE';
      this.startRace(event);
      return 'STREET RACE STARTED · REACH THE NEON GATE';
    }
    if (event.kind === 'supply-drop'
      && event.position.distanceToSquared(position) <= 4.5 * 4.5) {
      this.awardCash(100, 'ROOFTOP SUPPLY DROP');
      this.restoreSupplies();
      this.showNotice('SUPPLY DROP SECURED · +$100 · AMMO + ARMOR RESTORED');
      this.endEvent();
      return 'SUPPLY DROP SECURED · +$100 · AMMO + ARMOR RESTORED';
    }
    return null;
  }

  hitArmoredTruck(vehicle: Vehicle, hitPosition: THREE.Vector3): boolean {
    const event = this.activeEvent;
    if (!event || event.kind !== 'cash-truck' || event.vehicle !== vehicle
      || event.rewardDropped || !vehicle.isRearDoorHit(hitPosition)) return false;
    vehicle.blastCashTruckRearDoors();
    event.position.copy(vehicle.position);
    event.rewardDropped = true;
    event.root = this.createCashDrop(event.position);
    this.showNotice('ARMORED TRUCK REAR DOORS BREACHED · CASH DROPPED');
    this.reportCrime(66, event.position, 'ARMORED CASH TRUCK ROBBERY');
    return true;
  }

  private spawnNextEvent(playerPosition: THREE.Vector3): void {
    this.getNearbyIntersection(playerPosition, this.gridPosition);
    if (this.gridPosition.distanceToSquared(playerPosition) > 150 * 150) {
      this.nextEventTimer = 12;
      return;
    }
    const kind = this.eventOrder[this.eventOrderIndex] ?? 'cash-truck';
    this.eventOrderIndex = (this.eventOrderIndex + 1) % this.eventOrder.length;
    if (this.eventOrderIndex === 0) {
      for (let index = this.eventOrder.length - 1; index > 0; index--) {
        const swapIndex = Math.floor(Math.random() * (index + 1));
        [this.eventOrder[index], this.eventOrder[swapIndex]] = [this.eventOrder[swapIndex]!, this.eventOrder[index]!];
      }
    }
    if (kind === 'cash-truck') this.spawnCashTruck();
    else if (kind === 'street-race') this.spawnStreetRace();
    else if (!this.spawnSupplyDrop(playerPosition)) {
      this.nextEventTimer = 12;
      return;
    }
    this.nextEventTimer = 52 + Math.random() * 18;
  }

  private spawnCashTruck(): void {
    const position = this.gridPosition;
    const axis = Math.random() < 0.5 ? 'x' : 'z';
    const direction = Math.random() < 0.5 ? -1 : 1;
    const vehicle = this.traffic.addMissionVehicle({
      type: 'van',
      color: 0x555f68,
      axis,
      roadCenter: axis === 'x' ? position.z : position.x,
      direction,
      laneSide: direction,
      along: axis === 'x' ? position.x : position.z,
      missionRole: 'cash-truck',
    });
    this.activeEvent = {
      kind: 'cash-truck',
      remaining: 100,
      position: vehicle.position.clone(),
      vehicle,
      root: null,
      raceTarget: null,
      started: false,
      rewardDropped: false,
    };
  }

  private spawnStreetRace(): void {
    const position = this.gridPosition;
    const axis = Math.random() < 0.5 ? 'x' : 'z';
    const direction = Math.random() < 0.5 ? -1 : 1;
    const laneSide = direction;
    const along = axis === 'x' ? position.x : position.z;
    const roadCenter = axis === 'x' ? position.z : position.x;
    const vehicle = this.traffic.addMissionVehicle({
      type: 'supercar',
      color: 0x08dfe0,
      supercarModel: 'LAMBORGHINI AVENTADOR',
      axis,
      roadCenter,
      direction,
      laneSide,
      along,
      missionRole: 'street-race',
      state: 'parked',
      routeLocked: true,
    });
    const finishAlong = THREE.MathUtils.clamp(along + direction * 160, -400, 800);
    const raceTarget = axis === 'x'
      ? new THREE.Vector3(finishAlong, 0, roadCenter + laneSide * 2.2)
      : new THREE.Vector3(roadCenter - laneSide * 2.2, 0, finishAlong);
    this.activeEvent = {
      kind: 'street-race',
      remaining: 90,
      position: vehicle.position.clone(),
      vehicle,
      root: this.createRaceFinish(raceTarget),
      raceTarget,
      started: false,
      rewardDropped: false,
    };
  }

  private spawnSupplyDrop(playerPosition: THREE.Vector3): boolean {
    const position = this.gridPosition;
    const groundY = this.world.getGroundHeight(position.x, position.z) ?? 0;
    const towardPlayerX = playerPosition.x - position.x;
    const towardPlayerZ = playerPosition.z - position.z;
    const distance = Math.hypot(towardPlayerX, towardPlayerZ);
    const offsetX = distance > 0.001 ? towardPlayerX / distance * 5 : 5;
    const offsetZ = distance > 0.001 ? towardPlayerZ / distance * 5 : 0;
    const dropPosition = new THREE.Vector3(position.x + offsetX, groundY, position.z + offsetZ);
    if (dropPosition.distanceToSquared(playerPosition) > 150 * 150) return false;
    const pickupPosition = dropPosition.clone();
    pickupPosition.y += 1.83;
    const root = this.createSupplyCrate(dropPosition);
    root.rotation.y = Math.atan2(towardPlayerX, towardPlayerZ);
    this.activeEvent = {
      kind: 'supply-drop',
      remaining: 100,
      position: pickupPosition,
      vehicle: null,
      root,
      raceTarget: null,
      started: false,
      rewardDropped: false,
    };
    return true;
  }

  private getNearbyIntersection(position: THREE.Vector3, target: THREE.Vector3): THREE.Vector3 {
    const nearestRoad = (value: number, minimum: number, maximum: number): number =>
      THREE.MathUtils.clamp(Math.round(value / ROAD_SPACING) * ROAD_SPACING, minimum, maximum);
    return target.set(
      nearestRoad(position.x, -440, 800),
      0,
      nearestRoad(position.z, -400, 520),
    );
  }

  private startRace(event: ActiveStreetEvent): void {
    if (!event.vehicle || !event.raceTarget) return;
    event.started = true;
    event.vehicle.startStreetRace(event.raceTarget);
    this.showNotice('RACE START · FOLLOW THE NEON GATE');
  }

  private createCashDrop(position: THREE.Vector3): THREE.Group {
    const root = new THREE.Group();
    root.position.copy(position);
    const stack = new THREE.Mesh(EVENT_BOX, EVENT_GOLD);
    stack.position.y = 0.52;
    stack.scale.set(0.8, 0.22, 0.52);
    root.add(stack);
    const ring = new THREE.Mesh(EVENT_TORUS, EVENT_GOLD);
    ring.position.y = 0.08;
    ring.rotation.x = Math.PI / 2;
    ring.scale.setScalar(0.42);
    root.add(ring);
    this.world.scene.add(root);
    return root;
  }

  private createSupplyCrate(position: THREE.Vector3): THREE.Group {
    const root = new THREE.Group();
    root.position.copy(position);
    const platform = new THREE.Mesh(EVENT_BOX, EVENT_DARK);
    platform.position.set(0, 0.85, 0);
    platform.scale.set(3.2, 1.2, 2.8);
    root.add(platform);
    const ramp = new THREE.Mesh(EVENT_BOX, EVENT_METAL);
    ramp.position.set(0, 0.65, 2.1);
    ramp.rotation.x = -0.35;
    ramp.scale.set(3.1, 0.18, 4.2);
    root.add(ramp);
    const crate = new THREE.Mesh(EVENT_BOX, EVENT_GOLD);
    crate.position.set(0, 1.83, -0.1);
    crate.scale.set(1.05, 0.78, 0.9);
    root.add(crate);
    const crateBand = new THREE.Mesh(EVENT_BOX, EVENT_METAL);
    crateBand.position.set(0, 1.84, -0.1);
    crateBand.scale.set(1.1, 0.1, 0.94);
    root.add(crateBand);
    const flare = new THREE.Mesh(EVENT_FLARE_GEOMETRY, EVENT_FLARE);
    flare.name = 'street-event-flare';
    flare.position.y = 5.2;
    flare.rotation.x = Math.PI;
    root.add(flare);
    const flareCore = new THREE.Mesh(EVENT_CYLINDER, EVENT_PINK);
    flareCore.position.y = 3.2;
    flareCore.scale.set(0.08, 3.8, 0.08);
    root.add(flareCore);
    this.world.scene.add(root);
    return root;
  }

  private createRaceFinish(position: THREE.Vector3): THREE.Group {
    const root = new THREE.Group();
    root.position.copy(position);
    const ring = new THREE.Mesh(EVENT_TORUS, EVENT_CYAN);
    ring.position.y = 1.5;
    ring.rotation.x = Math.PI / 2;
    ring.scale.setScalar(1.2);
    root.add(ring);
    const marker = new THREE.Mesh(EVENT_CYLINDER, EVENT_PINK);
    marker.position.y = 2.2;
    marker.scale.set(0.12, 4.2, 0.12);
    root.add(marker);
    this.world.scene.add(root);
    return root;
  }

  private endEvent(): void {
    const event = this.activeEvent;
    if (!event) return;
    if (event.vehicle) {
      event.vehicle.stopStreetRace();
      this.traffic.removeMissionVehicle(event.vehicle);
    }
    event.root?.removeFromParent();
    this.activeEvent = null;
    this.nextEventTimer = 24;
  }
}
