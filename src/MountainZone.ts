import * as THREE from 'three';

export type MountainInteraction = {
  action: string;
  name: string;
};

export type MountainEvent = {
  message: string;
  cashReward?: number;
  vipBoostSeconds?: number;
};

type PathSample = {
  x: number;
  y: number;
  z: number;
  t: number;
};

type LaunchRamp = {
  x: number;
  z: number;
  directionX: number;
  directionZ: number;
  progress: number;
  startProgress: number;
  endProgress: number;
};

type MountainCache = {
  x: number;
  z: number;
  cash: number;
  name: string;
  mesh: THREE.Group;
  collected: boolean;
};

type BreakableRock = {
  x: number;
  z: number;
  mesh: THREE.Mesh;
  cleared: boolean;
};

const MOUNTAIN_BOUNDS = {
  minX: -500,
  maxX: 500,
  minZ: -1450,
  maxZ: -438,
};
const ROAD_HALF_WIDTH = 5.8;
const ROAD_SAMPLE_COUNT = 220;
const MOUNTAIN_RENDER_RADIUS = 1750;
const SUMMIT = { x: -8, z: -1120 };
const MOUNTAIN_AIRSTRIP = { x: 248, z: -843 };
const PEAKS = [
  { x: 0, z: -1080, radiusX: 390, radiusZ: 510, height: 285 },
  { x: -300, z: -850, radiusX: 255, radiusZ: 315, height: 165 },
  { x: 305, z: -915, radiusX: 270, radiusZ: 340, height: 205 },
  { x: 25, z: -690, radiusX: 180, radiusZ: 210, height: 90 },
];
const ROAD_CONTROLS: Array<[number, number]> = [
  [0, -444],
  [0, -478],
  [12, -518],
  [-58, -562],
  [-158, -592],
  [-202, -656],
  [-154, -718],
  [-34, -748],
  [115, -790],
  [205, -843],
  [158, -895],
  [24, -929],
  [-150, -967],
  [-190, -1025],
  [-115, -1075],
  [-8, -1120],
];

function mountainHeight(x: number, z: number): number {
  let height = 0;
  for (const peak of PEAKS) {
    const distance = Math.hypot((x - peak.x) / peak.radiusX, (z - peak.z) / peak.radiusZ);
    if (distance >= 1) continue;
    const ridges = 1 + Math.sin(x * 0.026 + z * 0.014) * 0.055
      + Math.sin(x * 0.011 - z * 0.023) * 0.035;
    height = Math.max(height, peak.height * Math.pow(1 - distance, 1.32) * ridges);
  }
  return Math.max(0, height);
}

function inBounds(x: number, z: number): boolean {
  return x >= MOUNTAIN_BOUNDS.minX
    && x <= MOUNTAIN_BOUNDS.maxX
    && z >= MOUNTAIN_BOUNDS.minZ
    && z <= MOUNTAIN_BOUNDS.maxZ;
}

function seeded(seed: number): () => number {
  let value = seed >>> 0;
  return () => {
    value = (value * 1664525 + 1013904223) >>> 0;
    return value / 0x100000000;
  };
}

export class MountainZone {
  readonly root = new THREE.Group();
  private readonly path: THREE.CatmullRomCurve3;
  private readonly samples: PathSample[] = [];
  private readonly ramps: LaunchRamp[] = [];
  private readonly caches: MountainCache[] = [];
  private readonly breakableRocks: BreakableRock[] = [];
  private readonly summitHeight: number;
  private readonly summitDeckHeight: number;
  private raceActive = false;
  private raceElapsed = 0;
  private raceCheckpoint = 0;
  private raceStatus = '';
  private raceStatusTimer = 0;

  constructor(scene: THREE.Scene) {
    this.root.name = 'mountain-range';
    const controls = ROAD_CONTROLS.map(([x, z]) =>
      new THREE.Vector3(x, mountainHeight(x, z) + 0.38, z));
    this.path = new THREE.CatmullRomCurve3(controls, false, 'centripetal');
    this.createRoadSamples();
    this.summitHeight = mountainHeight(SUMMIT.x, SUMMIT.z);
    this.summitDeckHeight = this.summitHeight + 2.2;

    this.buildTerrain();
    this.buildMountainRoad();
    this.buildOffRoadTrail();
    this.buildLaunchRamps();
    this.buildScenery();
    this.buildLandmarks();
    this.buildCaches();
    this.buildBreakableRocks();
    this.buildRaceGates();
    scene.add(this.root);
  }

  getDistrictName(x: number, z: number): string | null {
    return this.isInZone(x, z) ? 'MOUNTAIN RANGE' : null;
  }

  isAtElevation(x: number, z: number): boolean {
    return inBounds(x, z) && mountainHeight(x, z) > 20;
  }

  getGroundHeight(x: number, z: number): number | null {
    if (!inBounds(x, z)) return null;
    const terrain = mountainHeight(x, z);
    const summitDx = Math.abs(x - SUMMIT.x);
    const summitDz = Math.abs(z - SUMMIT.z);
    if (summitDx <= 10 && summitDz <= 9) return this.summitDeckHeight;

    const nearest = this.nearestRoad(x, z);
    if (nearest.distanceSquared > ROAD_HALF_WIDTH * ROAD_HALF_WIDTH) return terrain;
    let roadHeight = nearest.y + 0.18;
    for (const ramp of this.ramps) {
      if (nearest.progress < ramp.startProgress || nearest.progress > ramp.endProgress) continue;
      const progress = (nearest.progress - ramp.startProgress) / (ramp.endProgress - ramp.startProgress);
      roadHeight += 2.25 * THREE.MathUtils.clamp(progress, 0, 1);
      break;
    }
    return roadHeight;
  }

  getRampLaunch(
    x: number,
    z: number,
    forwardX: number,
    forwardZ: number,
  ): LaunchRamp | null {
    for (const ramp of this.ramps) {
      const dx = x - ramp.x;
      const dz = z - ramp.z;
      const aligned = Math.abs(forwardX * ramp.directionX + forwardZ * ramp.directionZ);
      if (dx * dx + dz * dz <= 4.6 * 4.6 && aligned >= 0.58) return ramp;
    }
    return null;
  }

  getInteraction(position: THREE.Vector3): MountainInteraction | null {
    for (const cache of this.caches) {
      if (cache.collected) continue;
      const dx = position.x - cache.x;
      const dz = position.z - cache.z;
      if (dx * dx + dz * dz <= 3.7 * 3.7) {
        return { name: cache.name, action: 'COLLECT CACHE' };
      }
    }
    for (const rock of this.breakableRocks) {
      if (rock.cleared) continue;
      const dx = position.x - rock.x;
      const dz = position.z - rock.z;
      if (dx * dx + dz * dz <= 3.3 * 3.3) {
        return { name: 'SLOPE BOULDER', action: 'CLEAR ROCK' };
      }
    }
    if (!this.raceActive
      && position.distanceToSquared(new THREE.Vector3(SUMMIT.x, position.y, SUMMIT.z)) <= 9 * 9) {
      return { name: 'SUMMIT DOWNHILL RUN', action: 'START RACE' };
    }
    return null;
  }

  interact(position: THREE.Vector3): MountainEvent | null {
    for (const cache of this.caches) {
      const dx = position.x - cache.x;
      const dz = position.z - cache.z;
      if (cache.collected || dx * dx + dz * dz > 3.7 * 3.7) continue;
      cache.collected = true;
      cache.mesh.visible = false;
      return {
        message: `${cache.name} · +$${cache.cash.toLocaleString('en-US')}`,
        cashReward: cache.cash,
        vipBoostSeconds: cache.cash > 1000 ? 20 : 10,
      };
    }
    for (const rock of this.breakableRocks) {
      const dx = position.x - rock.x;
      const dz = position.z - rock.z;
      if (rock.cleared || dx * dx + dz * dz > 3.3 * 3.3) continue;
      rock.cleared = true;
      rock.mesh.visible = false;
      return { message: 'BOULDER CLEARED · +$150', cashReward: 150 };
    }
    if (!this.raceActive
      && position.distanceToSquared(new THREE.Vector3(SUMMIT.x, position.y, SUMMIT.z)) <= 9 * 9) {
      this.raceActive = true;
      this.raceElapsed = 0;
      this.raceCheckpoint = 0;
      this.raceStatus = 'DOWNHILL RUN · CHECKPOINT 1/3';
      this.raceStatusTimer = 2;
      return { message: 'DOWNHILL RUN STARTED · HIT EVERY CHECKPOINT' };
    }
    return null;
  }

  update(deltaTime: number, position: THREE.Vector3): MountainEvent | null {
    const dx = position.x;
    const dz = position.z + 960;
    this.root.visible = dx * dx + dz * dz <= MOUNTAIN_RENDER_RADIUS * MOUNTAIN_RENDER_RADIUS;
    this.raceStatusTimer = Math.max(0, this.raceStatusTimer - deltaTime);
    if (!this.raceActive) return null;

    this.raceElapsed += deltaTime;
    const checkpoints = [0.76, 0.53, 0.29, 0.04];
    const target = this.path.getPoint(checkpoints[this.raceCheckpoint]);
    if (position.distanceToSquared(target) > 16 * 16) return null;
    this.raceCheckpoint++;
    if (this.raceCheckpoint >= checkpoints.length) {
      this.raceActive = false;
      this.raceStatus = '';
      this.raceStatusTimer = 4;
      const seconds = this.raceElapsed.toFixed(1);
      return {
        message: `DOWNHILL RUN COMPLETE · ${seconds}s · +$2,500`,
        cashReward: 2500,
        vipBoostSeconds: 30,
      };
    }
    this.raceStatus = `DOWNHILL RUN · CHECKPOINT ${this.raceCheckpoint}/3 · ${this.raceElapsed.toFixed(1)}s`;
    this.raceStatusTimer = 2;
    return { message: `CHECKPOINT ${this.raceCheckpoint}/3 · ${this.raceElapsed.toFixed(1)}s` };
  }

  get hudStatus(): string {
    if (this.raceActive) {
      return `DOWNHILL RUN · ${this.raceCheckpoint}/3 · ${this.raceElapsed.toFixed(1)}s`;
    }
    return this.raceStatusTimer > 0 ? this.raceStatus : '';
  }

  private isInZone(x: number, z: number): boolean {
    return inBounds(x, z) && (mountainHeight(x, z) > 8 || z < -510);
  }

  private createRoadSamples(): void {
    for (let index = 0; index <= ROAD_SAMPLE_COUNT; index++) {
      const t = index / ROAD_SAMPLE_COUNT;
      const point = this.path.getPoint(t);
      this.samples.push({ x: point.x, y: point.y, z: point.z, t });
    }
  }

  private nearestRoad(x: number, z: number): { distanceSquared: number; y: number; progress: number } {
    let distanceSquared = Infinity;
    let y = 0;
    let progress = 0;
    for (let index = 0; index < this.samples.length - 1; index++) {
      const start = this.samples[index];
      const end = this.samples[index + 1];
      const dx = end.x - start.x;
      const dz = end.z - start.z;
      const lengthSquared = dx * dx + dz * dz;
      const segmentProgress = lengthSquared > 0
        ? THREE.MathUtils.clamp(((x - start.x) * dx + (z - start.z) * dz) / lengthSquared, 0, 1)
        : 0;
      const nearestX = start.x + dx * segmentProgress;
      const nearestZ = start.z + dz * segmentProgress;
      const offsetX = x - nearestX;
      const offsetZ = z - nearestZ;
      const candidateDistance = offsetX * offsetX + offsetZ * offsetZ;
      if (candidateDistance >= distanceSquared) continue;
      distanceSquared = candidateDistance;
      y = THREE.MathUtils.lerp(start.y, end.y, segmentProgress);
      progress = THREE.MathUtils.lerp(start.t, end.t, segmentProgress);
    }
    return { distanceSquared, y, progress };
  }

  private buildTerrain(): void {
    const columns = 34;
    const rows = 34;
    const positions: number[] = [];
    const colors: number[] = [];
    const indices: number[] = [];
    const lowColor = new THREE.Color(0x465b43);
    const rockColor = new THREE.Color(0x777d7c);
    const snowColor = new THREE.Color(0xd7e3e7);
    for (let row = 0; row <= rows; row++) {
      const z = THREE.MathUtils.lerp(MOUNTAIN_BOUNDS.minZ, MOUNTAIN_BOUNDS.maxZ, row / rows);
      for (let column = 0; column <= columns; column++) {
        const x = THREE.MathUtils.lerp(MOUNTAIN_BOUNDS.minX, MOUNTAIN_BOUNDS.maxX, column / columns);
        const height = mountainHeight(x, z);
        positions.push(x, height, z);
        const color = height < 55
          ? lowColor.clone().lerp(rockColor, height / 55)
          : rockColor.clone().lerp(snowColor, THREE.MathUtils.clamp((height - 145) / 115, 0, 1));
        colors.push(color.r, color.g, color.b);
      }
    }
    const stride = columns + 1;
    for (let row = 0; row < rows; row++) {
      for (let column = 0; column < columns; column++) {
        const a = row * stride + column;
        const b = a + 1;
        const c = a + stride;
        const d = c + 1;
        indices.push(a, c, b, b, c, d);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    const terrain = new THREE.Mesh(
      geometry,
      new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true, flatShading: true }),
    );
    terrain.frustumCulled = true;
    this.root.add(terrain);
  }

  private buildMountainRoad(): void {
    const vertices: number[] = [];
    const indices: number[] = [];
    const edgeVertices: number[] = [];
    const sampleCount = this.samples.length;
    for (let index = 0; index < sampleCount; index++) {
      const point = this.samples[index];
      const previous = this.samples[Math.max(0, index - 1)];
      const next = this.samples[Math.min(sampleCount - 1, index + 1)];
      const forwardX = next.x - previous.x;
      const forwardZ = next.z - previous.z;
      const length = Math.hypot(forwardX, forwardZ) || 1;
      const sideX = -forwardZ / length;
      const sideZ = forwardX / length;
      for (const edge of [-1, 1]) {
        vertices.push(
          point.x + sideX * edge * ROAD_HALF_WIDTH,
          point.y + 0.18,
          point.z + sideZ * edge * ROAD_HALF_WIDTH,
        );
        edgeVertices.push(
          point.x + sideX * edge * (ROAD_HALF_WIDTH - 0.42),
          point.y + 0.205,
          point.z + sideZ * edge * (ROAD_HALF_WIDTH - 0.42),
          point.x + sideX * edge * (ROAD_HALF_WIDTH - 0.2),
          point.y + 0.205,
          point.z + sideZ * edge * (ROAD_HALF_WIDTH - 0.2),
        );
      }
    }
    for (let index = 0; index < sampleCount - 1; index++) {
      const start = index * 2;
      const end = start + 2;
      indices.push(start, start + 1, end, start + 1, end + 1, end);
    }
    const roadGeometry = new THREE.BufferGeometry();
    roadGeometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    roadGeometry.setIndex(indices);
    roadGeometry.computeVertexNormals();
    this.root.add(new THREE.Mesh(
      roadGeometry,
      new THREE.MeshStandardMaterial({
        color: 0x40474c,
        roughness: 0.93,
        metalness: 0.02,
        side: THREE.DoubleSide,
      }),
    ));

    const lineGeometry = new THREE.BufferGeometry();
    lineGeometry.setAttribute('position', new THREE.Float32BufferAttribute(edgeVertices, 3));
    const edgeMaterial = new THREE.LineBasicMaterial({ color: 0xf0d879 });
    this.root.add(new THREE.LineSegments(lineGeometry, edgeMaterial));
  }

  private buildOffRoadTrail(): void {
    const controls = [
      [-34, -748],
      [-82, -764],
      [-132, -785],
      [-180, -803],
      [-220, -814],
      [-255, -820],
    ].map(([x, z]) => new THREE.Vector3(x, mountainHeight(x, z) + 0.12, z));
    const trail = new THREE.CatmullRomCurve3(controls, false, 'centripetal');
    const sampleCount = 72;
    const vertices: number[] = [];
    const indices: number[] = [];
    for (let index = 0; index <= sampleCount; index++) {
      const progress = index / sampleCount;
      const point = trail.getPoint(progress);
      const tangent = trail.getTangent(progress);
      const length = Math.hypot(tangent.x, tangent.z) || 1;
      const sideX = -tangent.z / length;
      const sideZ = tangent.x / length;
      vertices.push(
        point.x - sideX * 2.2, point.y, point.z - sideZ * 2.2,
        point.x + sideX * 2.2, point.y, point.z + sideZ * 2.2,
      );
    }
    for (let index = 0; index < sampleCount; index++) {
      const start = index * 2;
      const end = start + 2;
      indices.push(start, start + 1, end, start + 1, end + 1, end);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    this.root.add(new THREE.Mesh(
      geometry,
      new THREE.MeshStandardMaterial({ color: 0x665341, roughness: 0.98, side: THREE.DoubleSide }),
    ));
  }

  private buildLaunchRamps(): void {
    const positions: number[] = [];
    const indices: number[] = [];
    for (const progress of [0.28, 0.54, 0.78]) {
      const start = this.path.getPoint(Math.max(0, progress - 0.018));
      const end = this.path.getPoint(Math.min(1, progress + 0.018));
      const tangentX = end.x - start.x;
      const tangentZ = end.z - start.z;
      const length = Math.hypot(tangentX, tangentZ) || 1;
      const directionX = tangentX / length;
      const directionZ = tangentZ / length;
      const sideX = -directionZ;
      const sideZ = directionX;
      const base = positions.length / 3;
      const rampHeight = 2.25;
      for (const edge of [-1, 1]) {
        positions.push(
          start.x + sideX * edge * 4.8, start.y + 0.22, start.z + sideZ * edge * 4.8,
          end.x + sideX * edge * 4.8, end.y + rampHeight, end.z + sideZ * edge * 4.8,
        );
      }
      indices.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
      this.ramps.push({
        x: end.x,
        z: end.z,
        directionX,
        directionZ,
        progress,
        startProgress: Math.max(0, progress - 0.018),
        endProgress: Math.min(1, progress + 0.018),
      });
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    this.root.add(new THREE.Mesh(
      geometry,
      new THREE.MeshStandardMaterial({ color: 0x59636a, roughness: 0.86, side: THREE.DoubleSide }),
    ));
  }

  private buildScenery(): void {
    const random = seeded(441109);
    const trees: Array<{ x: number; y: number; z: number; scale: number }> = [];
    const rocks: Array<{ x: number; y: number; z: number; scale: number; rotation: number }> = [];
    for (let attempt = 0; attempt < 900 && trees.length < 285; attempt++) {
      const x = THREE.MathUtils.lerp(MOUNTAIN_BOUNDS.minX + 16, MOUNTAIN_BOUNDS.maxX - 16, random());
      const z = THREE.MathUtils.lerp(MOUNTAIN_BOUNDS.minZ + 20, MOUNTAIN_BOUNDS.maxZ - 30, random());
      const height = mountainHeight(x, z);
      if (height < 14 || height > 175 || this.nearestRoad(x, z).distanceSquared < 21 * 21) continue;
      if (Math.hypot(x - SUMMIT.x, z - SUMMIT.z) < 38) continue;
      if (Math.hypot(x - MOUNTAIN_AIRSTRIP.x, z - MOUNTAIN_AIRSTRIP.z) < 23) continue;
      trees.push({ x, y: height, z, scale: 0.65 + random() * 1.25 });
    }
    for (let attempt = 0; attempt < 700 && rocks.length < 190; attempt++) {
      const x = THREE.MathUtils.lerp(MOUNTAIN_BOUNDS.minX + 8, MOUNTAIN_BOUNDS.maxX - 8, random());
      const z = THREE.MathUtils.lerp(MOUNTAIN_BOUNDS.minZ + 14, MOUNTAIN_BOUNDS.maxZ - 10, random());
      const height = mountainHeight(x, z);
      if (height < 8 || this.nearestRoad(x, z).distanceSquared < 13 * 13) continue;
      if (Math.hypot(x - MOUNTAIN_AIRSTRIP.x, z - MOUNTAIN_AIRSTRIP.z) < 23) continue;
      rocks.push({ x, y: height, z, scale: 0.55 + random() * 2.2, rotation: random() * Math.PI });
    }

    const trunkGeometry = new THREE.CylinderGeometry(0.13, 0.22, 2.5, 6);
    const foliageGeometry = new THREE.ConeGeometry(1, 2.8, 7);
    const trunkMesh = new THREE.InstancedMesh(
      trunkGeometry,
      new THREE.MeshLambertMaterial({ color: 0x594634 }),
      trees.length,
    );
    const foliageMesh = new THREE.InstancedMesh(
      foliageGeometry,
      new THREE.MeshLambertMaterial({ color: 0x29483e }),
      trees.length * 2,
    );
    const rockMesh = new THREE.InstancedMesh(
      new THREE.DodecahedronGeometry(1, 0),
      new THREE.MeshLambertMaterial({ color: 0x777e81, flatShading: true }),
      rocks.length,
    );
    const dummy = new THREE.Object3D();
    let foliageIndex = 0;
    for (let index = 0; index < trees.length; index++) {
      const tree = trees[index];
      dummy.position.set(tree.x, tree.y + tree.scale * 1.25, tree.z);
      dummy.scale.set(tree.scale, tree.scale, tree.scale);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      trunkMesh.setMatrixAt(index, dummy.matrix);
      for (const tier of [0.5, 1.2]) {
        dummy.position.set(tree.x, tree.y + tree.scale * (1.25 + tier), tree.z);
        dummy.scale.set(tree.scale * (tier < 1 ? 1 : 0.68), tree.scale, tree.scale * (tier < 1 ? 1 : 0.68));
        dummy.updateMatrix();
        foliageMesh.setMatrixAt(foliageIndex++, dummy.matrix);
      }
    }
    for (let index = 0; index < rocks.length; index++) {
      const rock = rocks[index];
      dummy.position.set(rock.x, rock.y + rock.scale * 0.34, rock.z);
      dummy.scale.set(rock.scale, rock.scale * 0.7, rock.scale * 0.9);
      dummy.rotation.set(rock.rotation * 0.3, rock.rotation, rock.rotation * 0.16);
      dummy.updateMatrix();
      rockMesh.setMatrixAt(index, dummy.matrix);
    }
    trunkMesh.instanceMatrix.needsUpdate = true;
    foliageMesh.instanceMatrix.needsUpdate = true;
    rockMesh.instanceMatrix.needsUpdate = true;
    this.root.add(trunkMesh, foliageMesh, rockMesh);
  }

  private buildLandmarks(): void {
    const summitDeck = new THREE.Mesh(
      new THREE.BoxGeometry(22, 0.55, 19),
      new THREE.MeshStandardMaterial({ color: 0x514b43, roughness: 0.76 }),
    );
    summitDeck.position.set(SUMMIT.x, this.summitDeckHeight - 0.28, SUMMIT.z);
    this.root.add(summitDeck);

    const dummy = new THREE.Object3D();
    const towerY = this.summitDeckHeight + 3;
    const placements: Array<{ x: number; y: number; z: number; width: number; height: number; depth: number }> = [];
    for (const x of [-7.8, 7.8]) {
      for (const z of [-6.2, 6.2]) placements.push({ x, y: towerY, z, width: 0.4, height: 6, depth: 0.4 });
    }
    for (const x of [-9.5, 9.5]) {
      placements.push({ x, y: this.summitDeckHeight + 1.05, z: SUMMIT.z, width: 0.22, height: 1.7, depth: 0.22 });
      placements.push({ x: SUMMIT.x, y: this.summitDeckHeight + 1.05, z: SUMMIT.z + x * 0.67, width: 0.22, height: 1.7, depth: 0.22 });
    }
    placements.push(
      { x: SUMMIT.x, y: towerY + 3.2, z: SUMMIT.z, width: 1.1, height: 0.22, depth: 1.1 },
      { x: SUMMIT.x, y: towerY + 5.4, z: SUMMIT.z, width: 0.65, height: 4.2, depth: 0.65 },
    );
    const towerParts = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshStandardMaterial({ color: 0x55646a, metalness: 0.45, roughness: 0.55 }),
      placements.length,
    );
    for (const placement of placements) {
      dummy.position.set(placement.x, placement.y, placement.z);
      dummy.scale.set(placement.width, placement.height, placement.depth);
      dummy.updateMatrix();
      towerParts.setMatrixAt(placements.indexOf(placement), dummy.matrix);
    }
    towerParts.instanceMatrix.needsUpdate = true;
    this.root.add(towerParts);

    const bridgeT = 0.54;
    const bridgePoint = this.path.getPoint(bridgeT);
    const tangent = this.path.getTangent(bridgeT);
    const bridge = new THREE.Group();
    bridge.position.set(bridgePoint.x, bridgePoint.y + 0.4, bridgePoint.z);
    bridge.rotation.y = Math.atan2(-tangent.x, -tangent.z);
    const deck = new THREE.Mesh(
      new THREE.BoxGeometry(ROAD_HALF_WIDTH * 2.4, 0.45, 28),
      new THREE.MeshStandardMaterial({ color: 0x6d6a5e, roughness: 0.83 }),
    );
    bridge.add(deck);
    const bridgeRails = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshStandardMaterial({ color: 0x4e5e62, metalness: 0.3, roughness: 0.62 }),
      4,
    );
    for (let index = 0; index < 4; index++) {
      dummy.position.set(
        index < 2 ? (index === 0 ? -ROAD_HALF_WIDTH * 1.15 : ROAD_HALF_WIDTH * 1.15) : 0,
        index < 2 ? 1.1 : 0.82,
        index < 2 ? 0 : (index === 2 ? -13.6 : 13.6),
      );
      dummy.scale.set(index < 2 ? 0.18 : ROAD_HALF_WIDTH * 2.4, index < 2 ? 1.5 : 0.14, index < 2 ? 28 : 0.18);
      dummy.updateMatrix();
      bridgeRails.setMatrixAt(index, dummy.matrix);
    }
    bridgeRails.instanceMatrix.needsUpdate = true;
    bridge.add(bridgeRails);
    this.root.add(bridge);

    const tunnelMaterial = new THREE.MeshLambertMaterial({ color: 0x646a67, flatShading: true });
    for (const progress of [0.63, 0.67]) {
      const point = this.path.getPoint(progress);
      const tangentAtTunnel = this.path.getTangent(progress);
      const tunnel = new THREE.Group();
      tunnel.position.set(point.x, point.y + 0.2, point.z);
      tunnel.rotation.y = Math.atan2(-tangentAtTunnel.x, -tangentAtTunnel.z);
      const arch = new THREE.Mesh(new THREE.TorusGeometry(6.6, 0.75, 6, 18, Math.PI), tunnelMaterial);
      tunnel.add(arch);
      const supports = new THREE.InstancedMesh(
        new THREE.BoxGeometry(1, 1, 1),
        tunnelMaterial,
        2,
      );
      for (let index = 0; index < 2; index++) {
        dummy.position.set(index === 0 ? -6.4 : 6.4, 3.2, 0);
        dummy.scale.set(1.05, 6.4, 1.5);
        dummy.updateMatrix();
        supports.setMatrixAt(index, dummy.matrix);
      }
      supports.instanceMatrix.needsUpdate = true;
      tunnel.add(supports);
      this.root.add(tunnel);
    }

    const caveZ = -830;
    const caveX = -255;
    const caveHeight = mountainHeight(caveX, caveZ);
    const caveFace = new THREE.Mesh(
      new THREE.SphereGeometry(3.2, 12, 8),
      new THREE.MeshBasicMaterial({ color: 0x111820 }),
    );
    caveFace.position.set(caveX, caveHeight + 2.4, caveZ);
    caveFace.scale.set(1.25, 1, 0.12);
    this.root.add(caveFace);
    const caveArch = new THREE.Mesh(
      new THREE.TorusGeometry(3.2, 0.62, 6, 14, Math.PI),
      new THREE.MeshLambertMaterial({ color: 0x555d5b }),
    );
    caveArch.position.set(caveX, caveHeight + 2.4, caveZ + 0.2);
    this.root.add(caveArch);

    const signCanvas = document.createElement('canvas');
    signCanvas.width = 512;
    signCanvas.height = 144;
    const context = signCanvas.getContext('2d');
    if (!context) throw new Error('The mountain pass sign could not be initialized.');
    context.fillStyle = '#172831';
    context.fillRect(0, 0, signCanvas.width, signCanvas.height);
    context.strokeStyle = '#56e8df';
    context.lineWidth = 8;
    context.strokeRect(5, 5, signCanvas.width - 10, signCanvas.height - 10);
    context.textAlign = 'center';
    context.fillStyle = '#f2f4e9';
    context.font = 'bold 42px Arial';
    context.fillText('MOUNTAIN PASS', 256, 64);
    context.fillStyle = '#61e9e3';
    context.font = 'bold 20px Arial';
    context.fillText('SWITCHBACKS  ·  SUMMIT ROUTE', 256, 106);
    const signTexture = new THREE.CanvasTexture(signCanvas);
    signTexture.colorSpace = THREE.SRGBColorSpace;
    const entranceSign = new THREE.Group();
    entranceSign.position.set(-11, 5, -493);
    const signBoard = new THREE.Mesh(
      new THREE.PlaneGeometry(10, 2.8),
      new THREE.MeshBasicMaterial({ map: signTexture, toneMapped: false }),
    );
    entranceSign.add(signBoard);
    for (const x of [-4.7, 4.7]) {
      const post = new THREE.Mesh(
        new THREE.BoxGeometry(0.35, 4.2, 0.35),
        new THREE.MeshStandardMaterial({ color: 0x445159, metalness: 0.35, roughness: 0.6 }),
      );
      post.position.set(x, -0.5, 0);
      entranceSign.add(post);
    }
    this.root.add(entranceSign);
  }

  private buildCaches(): void {
    const locations = [
      { x: -255, z: -820, cash: 850, name: 'CAVE CACHE' },
      { x: 12, z: -1104, cash: 1600, name: 'SUMMIT CACHE' },
    ];
    const chestMaterial = new THREE.MeshStandardMaterial({ color: 0x956127, metalness: 0.42, roughness: 0.48 });
    const goldMaterial = new THREE.MeshStandardMaterial({ color: 0xf0c567, metalness: 0.78, roughness: 0.26 });
    for (const location of locations) {
      const y = mountainHeight(location.x, location.z);
      const chest = new THREE.Group();
      const body = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.78, 0.78), chestMaterial);
      body.position.y = 0.42;
      const lid = new THREE.Mesh(new THREE.BoxGeometry(1.34, 0.22, 0.84), goldMaterial);
      lid.position.y = 0.91;
      const clasp = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.34, 0.09), goldMaterial);
      clasp.position.set(0, 0.62, -0.42);
      chest.add(body, lid, clasp);
      chest.position.set(location.x, y, location.z);
      this.root.add(chest);
      this.caches.push({ ...location, mesh: chest, collected: false });
    }
  }

  private buildBreakableRocks(): void {
    for (const [x, z] of [[-216, -648], [220, -838], [-166, -962], [129, -784]]) {
      const rock = new THREE.Mesh(
        new THREE.DodecahedronGeometry(1.25, 0),
        new THREE.MeshLambertMaterial({ color: 0x8c8172, flatShading: true }),
      );
      rock.position.set(x, mountainHeight(x, z) + 0.85, z);
      rock.scale.set(1.2, 0.9, 1);
      rock.rotation.set(0.2, x * 0.01, 0.18);
      this.root.add(rock);
      this.breakableRocks.push({ x, z, mesh: rock, cleared: false });
    }
  }

  private buildRaceGates(): void {
    const gates = [0.76, 0.53, 0.29, 0.04];
    const gateMesh = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshStandardMaterial({
        color: 0x42e6df,
        emissive: 0x146e75,
        emissiveIntensity: 0.72,
        metalness: 0.28,
        roughness: 0.42,
      }),
      gates.length * 3,
    );
    const dummy = new THREE.Object3D();
    for (let index = 0; index < gates.length; index++) {
      const point = this.path.getPoint(gates[index]);
      const tangent = this.path.getTangent(gates[index]);
      const yaw = Math.atan2(-tangent.x, -tangent.z);
      for (let part = 0; part < 3; part++) {
        dummy.position.set(
          point.x + (part < 2 ? (part === 0 ? -6 : 6) : 0) * Math.cos(yaw),
          point.y + (part < 2 ? 3 : 6),
          point.z + (part < 2 ? (part === 0 ? -6 : 6) * Math.sin(yaw) : 0),
        );
        dummy.rotation.set(0, yaw, 0);
        dummy.scale.set(part < 2 ? 0.22 : 12.2, part < 2 ? 6 : 0.22, 0.22);
        dummy.updateMatrix();
        gateMesh.setMatrixAt(index * 3 + part, dummy.matrix);
      }
    }
    gateMesh.instanceMatrix.needsUpdate = true;
    this.root.add(gateMesh);
  }
}
