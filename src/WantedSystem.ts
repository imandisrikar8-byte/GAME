import * as THREE from 'three';
import { Audio } from './Audio';
import { TrafficManager } from './TrafficManager';
import { Vehicle } from './Vehicle';

export class WantedSystem {
  stars = 0;
  getawayRemaining = 0;
  getawayComplete = false;

  private readonly audio: Audio;
  private readonly policeVehicles: Vehicle[] = [];
  private readonly syndicateVehicles: Vehicle[] = [];
  private sirenTimer = 0;

  constructor(audio: Audio) {
    this.audio = audio;
  }

  activate(traffic: TrafficManager, playerPosition: THREE.Vector3, syndicateVehicles: readonly Vehicle[]): void {
    this.clear(traffic);
    this.stars = 3;
    this.getawayRemaining = 45;
    this.getawayComplete = false;
    this.sirenTimer = 0;
    this.syndicateVehicles.push(...syndicateVehicles);
    for (const vehicle of this.syndicateVehicles) vehicle.setPursuitTarget(true);
    this.policeVehicles.push(...traffic.spawnPursuitVehicles(3, playerPosition));
  }

  update(deltaTime: number): void {
    if (this.stars === 0 || this.getawayComplete) return;
    const dt = Math.min(deltaTime, 0.05);
    this.getawayRemaining = Math.max(0, this.getawayRemaining - dt);
    this.sirenTimer -= dt;
    if (this.sirenTimer <= 0) {
      this.audio.playSiren();
      this.sirenTimer = 1.05;
    }
    if (this.getawayRemaining === 0) {
      this.getawayComplete = true;
      for (const vehicle of this.syndicateVehicles) vehicle.setPursuitTarget(false);
      for (const vehicle of this.policeVehicles) vehicle.setPursuitTarget(false);
    }
  }

  clear(traffic: TrafficManager): void {
    for (const vehicle of this.policeVehicles) traffic.removeMissionVehicle(vehicle);
    for (const vehicle of this.syndicateVehicles) vehicle.setPursuitTarget(false);
    this.policeVehicles.length = 0;
    this.syndicateVehicles.length = 0;
    this.stars = 0;
    this.getawayRemaining = 0;
    this.getawayComplete = false;
    this.sirenTimer = 0;
  }
}
