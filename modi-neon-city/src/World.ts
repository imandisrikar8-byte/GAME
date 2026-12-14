import * as THREE from 'three';
import { getMallFloorHeight } from './MallLayout';

type Collider = {
  x: number;
  z: number;
  halfX: number;
  halfZ: number;
  queryStamp: number;
};

export type VehicleCollisionResult = {
  collided: boolean;
  normalX: number;
  normalZ: number;
  penetration: number;
};

type WindowTransform = {
  x: number;
  y: number;
  z: number;
  width: number;
  height: number;
  rotation: number;
};

type FlatBoxTransform = {
  x: number;
  y: number;
  z: number;
  width: number;
  height: number;
  depth: number;
};

type GroundRectangle = {
  x: number;
  z: number;
  width: number;
  depth: number;
  color?: number;
};

type ClubSparkle = {
  mesh: THREE.Mesh;
  velocity: THREE.Vector3;
  life: number;
};

type NightMaterial = {
  material: THREE.MeshLambertMaterial;
  dayIntensity: number;
  nightIntensity: number;
};

export type HouseInteraction = {
  kind: 'rest' | 'fridge' | 'safehouse';
  name: string;
  action: string;
};

type HouseInteractionPoint = HouseInteraction & {
  x: number;
  z: number;
  fridgeDoor?: THREE.Mesh;
};

type HouseRecord = {
  x: number;
  z: number;
  interior: THREE.Group;
  roof: THREE.Mesh;
  safehouse: boolean;
  interactions: HouseInteractionPoint[];
};

const CITY_LIMIT = 318;
const ROAD_CENTER_LIMIT = 280;
const ROAD_SPACING = 40;
const ROAD_WIDTH = 12;
const COLLISION_CELL_SIZE = 16;
const CLUB_X = 20;
const CLUB_Z = -20;

export class World {
  readonly scene = new THREE.Scene();
  private readonly sunLight = new THREE.DirectionalLight(0xfff0cf, 3.2);
  private readonly hemisphereLight = new THREE.HemisphereLight(0xe1f6ff, 0x718264, 2.1);
  private readonly sunDirection = new THREE.Vector3(-0.49, 0.81, 0.32).normalize();
  private readonly nightMaterials: NightMaterial[] = [];
  private readonly colliders: Collider[] = [];
  private readonly colliderGrid = new Map<number, Collider[]>();
  private collisionQueryStamp = 0;
  private readonly windowTransforms: WindowTransform[][] = [[], [], []];
  private readonly buildingTransforms: FlatBoxTransform[][] = [[], [], [], [], [], []];
  private readonly foundationTransforms: FlatBoxTransform[] = [];
  private readonly clubRoot = new THREE.Group();
  private readonly clubInteriorRoot = new THREE.Group();
  private readonly clubEffectsRoot = new THREE.Group();
  private readonly buildingMaterials: THREE.MeshLambertMaterial[];
  private readonly foundationMaterial = new THREE.MeshLambertMaterial({ color: 0xaaa99f });
  private readonly clubBoxGeometry = new THREE.BoxGeometry(1, 1, 1);
  private readonly flatBoxGeometry = new THREE.BoxGeometry(1, 1, 1);
  private readonly parkBenchGeometry = new THREE.BoxGeometry(2.4, 0.18, 0.48);
  private readonly clubFloorMaterials: THREE.MeshLambertMaterial[] = [];
  private readonly clubSparkles: ClubSparkle[] = [];
  private clubAnimationTime = 0;
  private nextClubSparkle = 0;
  private readonly treeTrunkGeometry = new THREE.CylinderGeometry(0.28, 0.36, 2.5, 7);
  private readonly foliageGeometry = new THREE.ConeGeometry(1.35, 2.35, 8);
  private readonly treePlacements: Array<{ x: number; z: number }> = [];
  private readonly treeTrunkMaterial = new THREE.MeshLambertMaterial({ color: 0x8c5a3c });
  private readonly foliageMaterial = new THREE.MeshLambertMaterial({ color: 0xffffff });
  private readonly windowGeometry = new THREE.BoxGeometry(1, 1, 0.08);
  private readonly houses: HouseRecord[] = [];
  private safehouse: HouseRecord | null = null;
  private safehouseClaimed = false;
  private readonly houseMaterials = [
    new THREE.MeshLambertMaterial({ color: 0xf1dfc7 }),
    new THREE.MeshLambertMaterial({ color: 0xb9c9d2 }),
    new THREE.MeshLambertMaterial({ color: 0xe7b89a }),
    new THREE.MeshLambertMaterial({ color: 0xe4d6bb }),
    new THREE.MeshLambertMaterial({ color: 0x9eb7a2 }),
    new THREE.MeshLambertMaterial({ color: 0xe8c785 }),
  ];
  private readonly interiorMaterials = {
    wall: new THREE.MeshLambertMaterial({ color: 0xe9e3d5 }),
    wood: new THREE.MeshLambertMaterial({ color: 0x785442 }),
    darkWood: new THREE.MeshLambertMaterial({ color: 0x423e42 }),
    fabric: new THREE.MeshLambertMaterial({ color: 0x4c8791 }),
    fabricAlt: new THREE.MeshLambertMaterial({ color: 0xc36d5f }),
    rug: new THREE.MeshLambertMaterial({ color: 0xd9b878 }),
    metal: new THREE.MeshLambertMaterial({ color: 0x73808a }),
    appliance: new THREE.MeshLambertMaterial({ color: 0xc7d0cf }),
    screen: new THREE.MeshBasicMaterial({ color: 0x49d9e8, toneMapped: false }),
    light: new THREE.MeshLambertMaterial({ color: 0xffe6a8, emissive: 0xffc763, emissiveIntensity: 0.8 }),
    bed: new THREE.MeshLambertMaterial({ color: 0x7383b0 }),
    white: new THREE.MeshLambertMaterial({ color: 0xf2eee3 }),
  };
  private timeOfDayIndex = 0;
  private interiorCullDistance = 85;

  constructor() {
    this.scene.background = new THREE.Color(0xf0a16c);
    this.scene.fog = new THREE.Fog(0x89584f, 60, 220);
    this.buildingMaterials = [
      0xe7b89a, 0xf0d4a9, 0xc3d1c9, 0xd4b2a1, 0xf1dfc7, 0xb7c7d7,
    ].map((color) => new THREE.MeshLambertMaterial({ color }));

    this.addLighting();
    this.buildGround();
    this.buildRoads();
    this.buildBuildingsAndParks();
    this.buildHouses();
    this.buildStreetlights();
    this.addWindows();
  }

  isInsideClub(position: THREE.Vector3): boolean {
    return position.x > CLUB_X - 6.75
      && position.x < CLUB_X + 6.75
      && position.z > CLUB_Z - 6.75
      && position.z < CLUB_Z + 6.75;
  }

  get isNeonNight(): boolean {
    return this.timeOfDayIndex === 2;
  }

  isNearClubBar(position: THREE.Vector3): boolean {
    if (!this.isInsideClub(position)) return false;
    const dx = position.x - CLUB_X;
    const dz = position.z - (CLUB_Z - 2.5);
    return dx * dx + dz * dz <= 4.1 * 4.1;
  }

  getHouseInteraction(position: THREE.Vector3): HouseInteraction | null {
    const point = this.findHouseInteraction(position);
    if (!point) return null;
    return {
      kind: point.kind,
      name: point.name,
      action: point.kind === 'safehouse' && this.safehouseClaimed
        ? 'SPAWN SAVED · H TO RETURN'
        : point.action,
    };
  }

  useHouseInteraction(position: THREE.Vector3): HouseInteraction | null {
    const point = this.findHouseInteraction(position);
    if (!point) return null;
    if (point.kind === 'fridge' && point.fridgeDoor) {
      point.fridgeDoor.rotation.y = Math.abs(point.fridgeDoor.rotation.y) > 0.1 ? 0 : -1.18;
    } else if (point.kind === 'safehouse') {
      this.safehouseClaimed = true;
    }
    return this.getHouseInteraction(position);
  }

  get isSafehouseClaimed(): boolean {
    return this.safehouseClaimed;
  }

  getSafehouseSpawn(target: THREE.Vector3): THREE.Vector3 | null {
    if (!this.safehouseClaimed || !this.safehouse) return null;
    return target.set(this.safehouse.x, 0, this.safehouse.z + 4.2);
  }

  getPlayerFloorHeight(position: THREE.Vector3, maximumY: number): number | null {
    return getMallFloorHeight(position.x, position.z, maximumY);
  }

  addStaticCollider(x: number, z: number, halfX: number, halfZ: number): void {
    this.addCollider(x, z, halfX, halfZ);
  }

  initializeAtmosphere(): void {
    this.timeOfDayIndex = 0;
    this.cycleTimeOfDay();
  }

  cycleTimeOfDay(): string {
    this.timeOfDayIndex = (this.timeOfDayIndex + 1) % 3;
    const modes = ['DAY', 'GOLDEN HOUR', 'NEON NIGHT'];
    const mode = this.timeOfDayIndex;
    const elevations = [0.62, 0.11, -0.075];
    const azimuth = mode === 1 ? 2.75 : 2.15;
    const colors = [0x7299b5, 0xf0a16c, 0x11192e];
    const fogColors = [0x476b84, 0x89584f, 0x0b1325];
    const sunColors = [0xfff0cf, 0xff9a5c, 0x7197ff];
    const sunIntensities = [1.55, 1.65, 0.08];
    const ambientIntensities = [0.52, 0.55, 0.28];
    const direction = this.sunDirection.set(
      Math.cos(azimuth) * Math.cos(elevations[mode]),
      Math.sin(elevations[mode]),
      Math.sin(azimuth) * Math.cos(elevations[mode]),
    ).normalize();

    this.scene.background = new THREE.Color(colors[mode]);
    const fog = this.scene.fog as THREE.Fog;
    fog.color.setHex(fogColors[mode]);
    fog.near = mode === 2 ? 45 : 60;
    fog.far = mode === 2 ? 190 : 220;
    this.sunLight.color.setHex(sunColors[mode]);
    this.sunLight.intensity = sunIntensities[mode];
    this.sunLight.visible = mode !== 2;
    this.sunLight.position.copy(direction).multiplyScalar(110);
    this.hemisphereLight.intensity = ambientIntensities[mode];
    this.hemisphereLight.color.setHex(mode === 2 ? 0x91a9ff : mode === 1 ? 0xffc49b : 0xe1f6ff);
    this.hemisphereLight.groundColor.setHex(mode === 2 ? 0x17233b : mode === 1 ? 0x8e514b : 0x718264);
    for (const entry of this.nightMaterials) {
      entry.material.emissiveIntensity = THREE.MathUtils.lerp(entry.dayIntensity, entry.nightIntensity, mode === 2 ? 1 : mode === 1 ? 0.46 : 0);
    }

    return modes[mode];
  }

  setInteriorCullDistance(distance: number): void {
    this.interiorCullDistance = Math.max(0, distance);
  }


  update(deltaTime: number, playerPosition?: THREE.Vector3): void {
    const dt = Math.min(deltaTime, 0.05);
    if (playerPosition) {
      for (const house of this.houses) {
        const dx = playerPosition.x - house.x;
        const dz = playerPosition.z - house.z;
        const distanceSq = dx * dx + dz * dz;
        house.interior.visible = distanceSq <= 35 * 35;
        house.roof.visible = !(Math.abs(dx) < 7.5 && Math.abs(dz) < 6.5);
      }
    }
    for (const sparkle of this.clubSparkles) {
      if (sparkle.life <= 0) continue;
      sparkle.life = Math.max(0, sparkle.life - dt);
      sparkle.mesh.position.addScaledVector(sparkle.velocity, dt);
      sparkle.velocity.y -= 2.8 * dt;
      sparkle.mesh.visible = sparkle.life > 0;
      sparkle.mesh.scale.setScalar(Math.max(0.01, sparkle.life / 0.72));
    }
    if (playerPosition) {
      const dx = playerPosition.x - CLUB_X;
      const dz = playerPosition.z - CLUB_Z;
      const distanceSq = dx * dx + dz * dz;
      const interiorActive = distanceSq <= this.interiorCullDistance * this.interiorCullDistance;
      this.clubInteriorRoot.visible = interiorActive;
      if (!interiorActive) return;
    }
    this.clubAnimationTime += dt;
    for (const material of this.clubFloorMaterials) {
      const hue = 0.78 + Math.sin(this.clubAnimationTime * 1.8) * 0.16;
      material.color.setHSL(hue, 0.88, 0.46);
      material.emissive.setHSL(hue, 0.95, 0.34);
      material.emissiveIntensity = 0.82 + Math.sin(this.clubAnimationTime * 4) * 0.22;
    }
  }

  spawnClubSparkles(position: THREE.Vector3): void {
    for (let i = 0; i < 12; i++) {
      const sparkle = this.clubSparkles[this.nextClubSparkle];
      this.nextClubSparkle = (this.nextClubSparkle + 1) % this.clubSparkles.length;
      sparkle.life = 0.72;
      sparkle.mesh.visible = true;
      sparkle.mesh.position.set(
        position.x + (Math.random() - 0.5) * 1.25,
        position.y + 0.75 + Math.random() * 1.15,
        position.z + (Math.random() - 0.5) * 1.25,
      );
      sparkle.velocity.set((Math.random() - 0.5) * 2.8, 1.8 + Math.random() * 2.4, (Math.random() - 0.5) * 2.8);
    }
  }

  resolveMovement(position: THREE.Vector3, deltaX: number, deltaZ: number, radius: number): void {
    const nextX = position.x + deltaX;
    if (!this.isBlocked(nextX, position.z, radius)) position.x = nextX;

    const nextZ = position.z + deltaZ;
    if (!this.isBlocked(position.x, nextZ, radius)) position.z = nextZ;
  }

  resolveVehicleMovement(
    position: THREE.Vector3,
    deltaX: number,
    deltaZ: number,
    yaw: number,
    halfWidth: number,
    halfLength: number,
    result: VehicleCollisionResult,
  ): void {
    result.collided = false;
    result.normalX = 0;
    result.normalZ = 0;
    result.penetration = 0;

    const distance = Math.hypot(deltaX, deltaZ);
    const steps = Math.max(1, Math.ceil(distance / 0.4));
    const stepX = deltaX / steps;
    const stepZ = deltaZ / steps;
    const forwardX = -Math.sin(yaw);
    const forwardZ = -Math.cos(yaw);
    const rightX = -forwardZ;
    const rightZ = forwardX;

    for (let step = 0; step < steps; step++) {
      position.x += stepX;
      position.z += stepZ;
      for (let attempt = 0; attempt < 4; attempt++) {
        if (!this.resolveVehiclePenetration(
          position,
          forwardX,
          forwardZ,
          rightX,
          rightZ,
          halfWidth,
          halfLength,
          result,
        )) break;
      }
    }
  }

  private isBlocked(x: number, z: number, radius: number): boolean {
    for (const collider of this.colliders) {
      const closestX = THREE.MathUtils.clamp(x, collider.x - collider.halfX, collider.x + collider.halfX);
      const closestZ = THREE.MathUtils.clamp(z, collider.z - collider.halfZ, collider.z + collider.halfZ);
      const dx = x - closestX;
      const dz = z - closestZ;
      if (dx * dx + dz * dz < radius * radius) return true;
    }
    return false;
  }

  private resolveVehiclePenetration(
    position: THREE.Vector3,
    forwardX: number,
    forwardZ: number,
    rightX: number,
    rightZ: number,
    halfWidth: number,
    halfLength: number,
    result: VehicleCollisionResult,
  ): boolean {
    const extentX = Math.abs(forwardX) * halfLength + Math.abs(rightX) * halfWidth;
    const extentZ = Math.abs(forwardZ) * halfLength + Math.abs(rightZ) * halfWidth;
    const minCellX = Math.floor((position.x - extentX) / COLLISION_CELL_SIZE);
    const maxCellX = Math.floor((position.x + extentX) / COLLISION_CELL_SIZE);
    const minCellZ = Math.floor((position.z - extentZ) / COLLISION_CELL_SIZE);
    const maxCellZ = Math.floor((position.z + extentZ) / COLLISION_CELL_SIZE);
    const stamp = ++this.collisionQueryStamp;
    let smallestOverlap = Infinity;
    let normalX = 0;
    let normalZ = 0;

    for (let cellX = minCellX; cellX <= maxCellX; cellX++) {
      for (let cellZ = minCellZ; cellZ <= maxCellZ; cellZ++) {
        const bucket = this.colliderGrid.get(cellX * 10000 + cellZ);
        if (!bucket) continue;
        for (const collider of bucket) {
          if (collider.queryStamp === stamp) continue;
          collider.queryStamp = stamp;
          const centerX = position.x - collider.x;
          const centerZ = position.z - collider.z;
          const overlapX = this.getVehicleAxisOverlap(
            centerX, centerZ, 1, 0, collider, forwardX, forwardZ, rightX, rightZ, halfWidth, halfLength,
          );
          if (overlapX <= 0) continue;
          const overlapZ = this.getVehicleAxisOverlap(
            centerX, centerZ, 0, 1, collider, forwardX, forwardZ, rightX, rightZ, halfWidth, halfLength,
          );
          if (overlapZ <= 0) continue;
          const overlapForward = this.getVehicleAxisOverlap(
            centerX, centerZ, forwardX, forwardZ, collider, forwardX, forwardZ, rightX, rightZ, halfWidth, halfLength,
          );
          if (overlapForward <= 0) continue;
          const overlapRight = this.getVehicleAxisOverlap(
            centerX, centerZ, rightX, rightZ, collider, forwardX, forwardZ, rightX, rightZ, halfWidth, halfLength,
          );
          if (overlapRight <= 0) continue;

          if (overlapX < smallestOverlap) {
            smallestOverlap = overlapX;
            normalX = centerX < 0 ? -1 : 1;
            normalZ = 0;
          }
          if (overlapZ < smallestOverlap) {
            smallestOverlap = overlapZ;
            normalX = 0;
            normalZ = centerZ < 0 ? -1 : 1;
          }
          if (overlapForward < smallestOverlap) {
            smallestOverlap = overlapForward;
            const sign = centerX * forwardX + centerZ * forwardZ < 0 ? -1 : 1;
            normalX = forwardX * sign;
            normalZ = forwardZ * sign;
          }
          if (overlapRight < smallestOverlap) {
            smallestOverlap = overlapRight;
            const sign = centerX * rightX + centerZ * rightZ < 0 ? -1 : 1;
            normalX = rightX * sign;
            normalZ = rightZ * sign;
          }
        }
      }
    }

    if (!Number.isFinite(smallestOverlap)) return false;
    position.x += normalX * (smallestOverlap + 0.001);
    position.z += normalZ * (smallestOverlap + 0.001);
    result.collided = true;
    result.normalX = normalX;
    result.normalZ = normalZ;
    result.penetration = Math.max(result.penetration, smallestOverlap);
    return true;
  }

  private getVehicleAxisOverlap(
    centerX: number,
    centerZ: number,
    axisX: number,
    axisZ: number,
    collider: Collider,
    forwardX: number,
    forwardZ: number,
    rightX: number,
    rightZ: number,
    halfWidth: number,
    halfLength: number,
  ): number {
    const colliderRadius = collider.halfX * Math.abs(axisX) + collider.halfZ * Math.abs(axisZ);
    const vehicleRadius = halfLength * Math.abs(forwardX * axisX + forwardZ * axisZ)
      + halfWidth * Math.abs(rightX * axisX + rightZ * axisZ);
    return colliderRadius + vehicleRadius - Math.abs(centerX * axisX + centerZ * axisZ);
  }

  private addCollider(x: number, z: number, halfX: number, halfZ: number): void {
    const collider: Collider = { x, z, halfX, halfZ, queryStamp: 0 };
    this.colliders.push(collider);
    const minCellX = Math.floor((x - halfX) / COLLISION_CELL_SIZE);
    const maxCellX = Math.floor((x + halfX) / COLLISION_CELL_SIZE);
    const minCellZ = Math.floor((z - halfZ) / COLLISION_CELL_SIZE);
    const maxCellZ = Math.floor((z + halfZ) / COLLISION_CELL_SIZE);
    for (let cellX = minCellX; cellX <= maxCellX; cellX++) {
      for (let cellZ = minCellZ; cellZ <= maxCellZ; cellZ++) {
        const key = cellX * 10000 + cellZ;
        const bucket = this.colliderGrid.get(key);
        if (bucket) bucket.push(collider);
        else this.colliderGrid.set(key, [collider]);
      }
    }
  }

  private addLighting(): void {
    this.scene.add(this.hemisphereLight);
    this.sunLight.position.set(-65, 110, 50);
    this.sunLight.castShadow = false;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);
  }

  private createRoadTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Unable to create the road surface texture.');
    context.fillStyle = '#293137';
    context.fillRect(0, 0, canvas.width, canvas.height);
    const image = context.createImageData(canvas.width, canvas.height);
    for (let i = 0; i < image.data.length; i += 4) {
      const noise = Math.random() * 14;
      image.data[i] = 38 + noise;
      image.data[i + 1] = 46 + noise;
      image.data[i + 2] = 53 + noise;
      image.data[i + 3] = 255;
    }
    context.putImageData(image, 0, 0);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.magFilter = THREE.LinearFilter;
    return texture;
  }

  private createGroundMesh(
    rectangles: GroundRectangle[],
    y: number,
    material: THREE.Material,
    textureTileSize = 1,
  ): THREE.Mesh {
    const positions: number[] = [];
    const uvs: number[] = [];
    const colors: number[] = [];
    const indices: number[] = [];
    const colorCache = new Map<number, THREE.Color>();

    for (const rectangle of rectangles) {
      const halfWidth = rectangle.width / 2;
      const halfDepth = rectangle.depth / 2;
      const left = rectangle.x - halfWidth;
      const right = rectangle.x + halfWidth;
      const near = rectangle.z - halfDepth;
      const far = rectangle.z + halfDepth;
      const vertex = positions.length / 3;
      positions.push(
        left, y, near,
        right, y, near,
        right, y, far,
        left, y, far,
      );
      uvs.push(
        left / textureTileSize, near / textureTileSize,
        right / textureTileSize, near / textureTileSize,
        right / textureTileSize, far / textureTileSize,
        left / textureTileSize, far / textureTileSize,
      );
      indices.push(vertex, vertex + 2, vertex + 1, vertex, vertex + 3, vertex + 2);

      if (rectangle.color !== undefined) {
        let color = colorCache.get(rectangle.color);
        if (!color) {
          color = new THREE.Color(rectangle.color);
          colorCache.set(rectangle.color, color);
        }
        for (let corner = 0; corner < 4; corner++) colors.push(color.r, color.g, color.b);
      }
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    if (colors.length > 0) geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    return new THREE.Mesh(geometry, material);
  }

  private createMergedBoxMesh(boxes: FlatBoxTransform[], material: THREE.Material): THREE.Mesh {
    const basePositions = this.flatBoxGeometry.getAttribute('position');
    const baseNormals = this.flatBoxGeometry.getAttribute('normal');
    const baseIndices = this.flatBoxGeometry.getIndex();
    if (!basePositions || !baseNormals || !baseIndices) {
      throw new Error('The shared box geometry is missing vertex data.');
    }

    const verticesPerBox = basePositions.count;
    const indicesPerBox = baseIndices.count;
    const positions = new Float32Array(boxes.length * verticesPerBox * 3);
    const normals = new Float32Array(boxes.length * verticesPerBox * 3);
    const indices = new Uint32Array(boxes.length * indicesPerBox);
    for (let boxIndex = 0; boxIndex < boxes.length; boxIndex++) {
      const box = boxes[boxIndex];
      const vertexOffset = boxIndex * verticesPerBox;
      for (let vertexIndex = 0; vertexIndex < verticesPerBox; vertexIndex++) {
        const attributeIndex = (vertexOffset + vertexIndex) * 3;
        positions[attributeIndex] = box.x + basePositions.getX(vertexIndex) * box.width;
        positions[attributeIndex + 1] = box.y + basePositions.getY(vertexIndex) * box.height;
        positions[attributeIndex + 2] = box.z + basePositions.getZ(vertexIndex) * box.depth;
        normals[attributeIndex] = baseNormals.getX(vertexIndex);
        normals[attributeIndex + 1] = baseNormals.getY(vertexIndex);
        normals[attributeIndex + 2] = baseNormals.getZ(vertexIndex);
      }

      const indexOffset = boxIndex * indicesPerBox;
      for (let index = 0; index < indicesPerBox; index++) {
        indices[indexOffset + index] = vertexOffset + baseIndices.getX(index);
      }
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    geometry.setIndex(new THREE.BufferAttribute(indices, 1));
    return new THREE.Mesh(geometry, material);
  }

  private addWetPuddles(roadCenters: number[]): void {
    const transforms: Array<{ x: number; z: number; width: number; depth: number }> = [];
    for (const center of roadCenters) {
      for (let along = -ROAD_CENTER_LIMIT; along <= ROAD_CENTER_LIMIT; along += 35) {
        if (Math.abs(along - center) < 11) continue;
        transforms.push(
          { x: along + (Math.random() - 0.5) * 12, z: center + (Math.random() - 0.5) * 3.5, width: 2 + Math.random() * 4.5, depth: 0.35 + Math.random() * 1.15 },
          { x: center + (Math.random() - 0.5) * 3.5, z: along + (Math.random() - 0.5) * 12, width: 0.35 + Math.random() * 1.15, depth: 2 + Math.random() * 4.5 },
        );
      }
    }
    const geometry = new THREE.PlaneGeometry(1, 1);
    const material = new THREE.MeshLambertMaterial({
      color: 0x7d9eaa,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const puddles = new THREE.InstancedMesh(geometry, material, transforms.length);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < transforms.length; i++) {
      const puddle = transforms[i];
      dummy.position.set(puddle.x, 0.025, puddle.z);
      dummy.rotation.set(-Math.PI / 2, 0, 0);
      dummy.scale.set(puddle.width, puddle.depth, 1);
      dummy.updateMatrix();
      puddles.setMatrixAt(i, dummy.matrix);
    }
    puddles.instanceMatrix.needsUpdate = true;
    puddles.receiveShadow = true;
    puddles.renderOrder = 2;
    this.scene.add(puddles);
  }

  private buildGround(): void {
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(900, 900),
      new THREE.MeshLambertMaterial({ color: 0x91bd83 }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.scene.add(ground);
  }

  private buildRoads(): void {
    const asphaltMap = this.createRoadTexture();
    const asphalt = new THREE.MeshLambertMaterial({
      color: 0xffffff,
      map: asphaltMap,
    });
    const sidewalk = new THREE.MeshLambertMaterial({ color: 0xb7b5ad });
    const curb = new THREE.MeshLambertMaterial({ color: 0xe0dccc });
    const markings = new THREE.MeshBasicMaterial({
      vertexColors: true,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      toneMapped: false,
    });
    const sidewalkBoxes: FlatBoxTransform[] = [];
    const curbBoxes: FlatBoxTransform[] = [];
    const roadRectangles: GroundRectangle[] = [];
    const markingRectangles: GroundRectangle[] = [];
    const roadCenters: number[] = [];

    for (let center = -ROAD_CENTER_LIMIT; center <= ROAD_CENTER_LIMIT; center += ROAD_SPACING) roadCenters.push(center);

    const splitSegments = (clearance: number): Array<{ start: number; end: number }> => {
      const segments: Array<{ start: number; end: number }> = [];
      let start = -CITY_LIMIT;
      for (const intersection of roadCenters) {
        const end = intersection - clearance;
        if (end > start) segments.push({ start, end });
        start = intersection + clearance;
      }
      if (start < CITY_LIMIT) segments.push({ start, end: CITY_LIMIT });
      return segments;
    };
    const roadSegments = splitSegments(ROAD_WIDTH / 2);
    const sidewalkOffset = ROAD_WIDTH / 2 + 0.26 + 1.6;
    const sidewalkSegments = splitSegments(sidewalkOffset + 1.6);
    const curbOffset = ROAD_WIDTH / 2 + 0.13;
    const curbSegments = splitSegments(ROAD_WIDTH / 2 + 0.26);
    const markSegments = splitSegments(ROAD_WIDTH / 2 + 3.2);

    for (const center of roadCenters) {
      for (const segment of roadSegments) {
        const length = segment.end - segment.start;
        const along = (segment.start + segment.end) / 2;
        roadRectangles.push(
          { x: along, z: center, width: length, depth: ROAD_WIDTH },
          { x: center, z: along, width: ROAD_WIDTH, depth: length },
        );
      }
      for (const intersection of roadCenters) {
        roadRectangles.push({ x: center, z: intersection, width: ROAD_WIDTH, depth: ROAD_WIDTH });
      }

      for (const edge of [-1, 1]) {
        for (const segment of sidewalkSegments) {
          const length = segment.end - segment.start;
          const along = (segment.start + segment.end) / 2;
          sidewalkBoxes.push(
            { x: along, y: 0.07, z: center + edge * sidewalkOffset, width: length, height: 0.14, depth: 3.2 },
            { x: center + edge * sidewalkOffset, y: 0.07, z: along, width: 3.2, height: 0.14, depth: length },
          );
        }
        for (const segment of curbSegments) {
          const length = segment.end - segment.start;
          const along = (segment.start + segment.end) / 2;
          curbBoxes.push(
            { x: along, y: 0.07, z: center + edge * curbOffset, width: length, height: 0.14, depth: 0.26 },
            { x: center + edge * curbOffset, y: 0.07, z: along, width: 0.26, height: 0.14, depth: length },
          );
        }
      }

      for (const segment of markSegments) {
        const start = segment.start;
        const end = segment.end;
        for (const edge of [-1, 1]) {
          markingRectangles.push(
            { x: (start + end) / 2, z: center + edge * 0.13, width: end - start, depth: 0.12, color: 0xe7bf43 },
            { x: center + edge * 0.13, z: (start + end) / 2, width: 0.12, depth: end - start, color: 0xe7bf43 },
          );
          for (let along = start + 3; along + 6 < end; along += 12) {
            markingRectangles.push(
              { x: along + 3, z: center + edge * 3, width: 6, depth: 0.12, color: 0xe9edf0 },
              { x: center + edge * 3, z: along + 3, width: 0.12, depth: 6, color: 0xe9edf0 },
            );
          }
        }
      }

      const crosswalkOffset = ROAD_WIDTH / 2 + 1.6;
      for (const intersection of roadCenters) {
        for (let stripe = 0; stripe < 8; stripe++) {
          const stripeOffset = (stripe - 3.5) * 0.4;
          for (const edge of [-1, 1]) {
            markingRectangles.push(
              {
                x: intersection + edge * crosswalkOffset + stripeOffset,
                z: center,
                width: 0.22,
                depth: ROAD_WIDTH,
                color: 0xf3f4f3,
              },
              {
                x: center,
                z: intersection + edge * crosswalkOffset + stripeOffset,
                width: ROAD_WIDTH,
                depth: 0.22,
                color: 0xf3f4f3,
              },
            );
          }
        }
      }
    }

    for (const xIntersection of roadCenters) {
      for (const zIntersection of roadCenters) {
        for (const xEdge of [-1, 1]) {
          for (const zEdge of [-1, 1]) {
            sidewalkBoxes.push({
              x: xIntersection + xEdge * sidewalkOffset,
              y: 0.07,
              z: zIntersection + zEdge * sidewalkOffset,
              width: 3.2,
              height: 0.14,
              depth: 3.2,
            });
            curbBoxes.push({
              x: xIntersection + xEdge * curbOffset,
              y: 0.07,
              z: zIntersection + zEdge * curbOffset,
              width: 0.26,
              height: 0.14,
              depth: 0.26,
            });
          }
        }
      }
    }

    this.scene.add(this.createGroundMesh(roadRectangles, 0.02, asphalt, 8));
    this.scene.add(this.createMergedBoxMesh(sidewalkBoxes, sidewalk));
    this.scene.add(this.createMergedBoxMesh(curbBoxes, curb));
    this.scene.add(this.createGroundMesh(markingRectangles, 0.045, markings));
    this.addWetPuddles(roadCenters);
  }

  private buildBuildingsAndParks(): void {
    let lotIndex = 0;
    for (let x = -ROAD_CENTER_LIMIT + ROAD_SPACING / 2; x <= ROAD_CENTER_LIMIT - ROAD_SPACING / 2; x += ROAD_SPACING) {
      for (let z = -ROAD_CENTER_LIMIT + ROAD_SPACING / 2; z <= ROAD_CENTER_LIMIT - ROAD_SPACING / 2; z += ROAD_SPACING) {
        const park = this.isPark(x, z);
        if (park) {
          this.addPark(x, z);
          continue;
        }
        if (x === CLUB_X && z === CLUB_Z) {
          const firstClubChild = this.scene.children.length;
          this.buildClub();
          for (const child of this.scene.children.slice(firstClubChild)) {
            if (child.position.z > CLUB_Z + 6.9) this.clubRoot.add(child);
            else this.clubInteriorRoot.add(child);
          }
          this.clubRoot.add(this.clubInteriorRoot);
          this.scene.add(this.clubRoot, this.clubEffectsRoot);
          lotIndex++;
          continue;
        }

        if (this.isDowntownLot(x, z) || this.isHouseLot(x, z)) {
          lotIndex++;
          continue;
        }
        if (this.isNearRoadCenterline(x, z, 14)) {
          lotIndex++;
          continue;
        }

        const random = this.seeded(lotIndex * 17 + 3);
        const width = 11 + random() * 5;
        const depth = 11 + random() * 5;
        const floors = 2 + Math.floor(random() * 7);
        const height = 3.1 * floors;
        const materialIndex = Math.floor(random() * this.buildingMaterials.length);
        this.buildingTransforms[materialIndex].push({
          x, y: height / 2 + 0.18, z, width, height, depth,
        });
        this.foundationTransforms.push({
          x, y: 0.35, z, width: width + 0.8, height: 0.25, depth: depth + 0.8,
        });
        this.addCollider(x, z, width / 2 + 0.4, depth / 2 + 0.4);
        this.createBuildingWindows(x, z, width, depth, height, lotIndex);
        lotIndex++;
      }
    }
    this.addTreeInstances();
    this.addDowntownSkyline();
    for (let materialIndex = 0; materialIndex < this.buildingTransforms.length; materialIndex++) {
      this.addBoxInstances(this.buildingTransforms[materialIndex], this.buildingMaterials[materialIndex]);
    }
    this.addBoxInstances(this.foundationTransforms, this.foundationMaterial);
  }

  private buildClub(): void {
    const wall = new THREE.MeshLambertMaterial({ color: 0x241c30 });
    const interior = new THREE.MeshLambertMaterial({ color: 0x182331 });
    const magenta = new THREE.MeshLambertMaterial({
      color: 0xff4cbf,
      emissive: 0xec128c,
      emissiveIntensity: 1.4,
    });
    const cyan = new THREE.MeshLambertMaterial({
      color: 0x50f7ed,
      emissive: 0x12d8d0,
      emissiveIntensity: 1.35,
    });
    const bar = new THREE.MeshLambertMaterial({
      color: 0x182b3a,
      emissive: 0x092e42,
      emissiveIntensity: 0.42,
    });

    this.addClubBox(CLUB_X - 6.75, 2.25, CLUB_Z, 0.5, 4.5, 14, wall, true);
    this.addClubBox(CLUB_X + 6.75, 2.25, CLUB_Z, 0.5, 4.5, 14, wall, true);
    this.addClubBox(CLUB_X, 2.25, CLUB_Z - 6.75, 14, 4.5, 0.5, wall, true);
    this.addClubBox(CLUB_X - 4.9, 2.25, CLUB_Z + 6.75, 4.2, 4.5, 0.5, wall, true);
    this.addClubBox(CLUB_X + 4.9, 2.25, CLUB_Z + 6.75, 4.2, 4.5, 0.5, wall, true);
    this.addClubBox(CLUB_X, 0.12, CLUB_Z, 13.5, 0.22, 13.5, interior);

    this.addClubBox(CLUB_X, 3.8, CLUB_Z + 6.78, 5.2, 0.12, 0.08, cyan);
    const signCanvas = document.createElement('canvas');
    signCanvas.width = 512;
    signCanvas.height = 128;
    const signContext = signCanvas.getContext('2d');
    if (!signContext) throw new Error('Unable to create the NEON CLUB sign.');
    signContext.fillStyle = '#21142d';
    signContext.fillRect(0, 0, signCanvas.width, signCanvas.height);
    signContext.fillStyle = '#fff0fa';
    signContext.font = '900 72px Arial, sans-serif';
    signContext.textAlign = 'center';
    signContext.textBaseline = 'middle';
    signContext.fillText('NEON CLUB', 256, 66);
    const signTexture = new THREE.CanvasTexture(signCanvas);
    signTexture.colorSpace = THREE.SRGBColorSpace;
    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(5.8, 1.45),
      new THREE.MeshBasicMaterial({ map: signTexture, transparent: true, toneMapped: false }),
    );
    sign.position.set(CLUB_X, 4.55, CLUB_Z + 7.08);
    this.scene.add(sign);
    this.addNeonGlow(CLUB_X, 4.5, CLUB_Z + 7.04, 7, 1.8, 0xff38b8);

    const floorPad = new THREE.MeshLambertMaterial({
      color: 0x45e9e9,
      emissive: 0x12d8d0,
      emissiveIntensity: 0.85,
    });
    this.clubFloorMaterials.push(floorPad);
    this.addClubBox(CLUB_X, 0.24, CLUB_Z, 4.8, 0.08, 4.8, floorPad);
    this.addClubBox(CLUB_X, 0.58, CLUB_Z - 3.65, 6.2, 1.16, 1.25, bar, true);
    this.addClubBox(CLUB_X, 1.2, CLUB_Z - 3.65, 6.4, 0.12, 1.45, cyan);
    const glassGeometry = new THREE.CylinderGeometry(0.13, 0.1, 0.34, 8);
    for (let i = 0; i < 3; i++) {
      const glass = new THREE.Mesh(glassGeometry, i % 2 === 0 ? magenta : cyan);
      glass.position.set(CLUB_X - 1.8 + i * 1.8, 1.43, CLUB_Z - 3.65);
      this.scene.add(glass);
    }

    const sparkleGeometry = new THREE.OctahedronGeometry(0.075, 0);
    const sparkleMaterials = [
      new THREE.MeshBasicMaterial({ color: 0xff6fcf, toneMapped: false }),
      new THREE.MeshBasicMaterial({ color: 0x55fff4, toneMapped: false }),
      new THREE.MeshBasicMaterial({ color: 0xffe6a2, toneMapped: false }),
    ];
    for (let i = 0; i < 12; i++) {
      const mesh = new THREE.Mesh(sparkleGeometry, sparkleMaterials[i % sparkleMaterials.length]);
      mesh.visible = false;
      this.clubEffectsRoot.add(mesh);
      this.clubSparkles.push({ mesh, velocity: new THREE.Vector3(), life: 0 });
    }
  }

  private addClubBox(
    x: number,
    y: number,
    z: number,
    width: number,
    height: number,
    depth: number,
    material: THREE.Material,
    blocksMovement = false,
  ): void {
    const mesh = new THREE.Mesh(this.clubBoxGeometry, material);
    mesh.position.set(x, y, z);
    mesh.scale.set(width, height, depth);
    mesh.receiveShadow = false;
    this.scene.add(mesh);
    if (blocksMovement) this.addCollider(x, z, width / 2, depth / 2);
  }

  private addNeonGlow(x: number, y: number, z: number, width: number, height: number, color: number): void {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Unable to create a neon glow texture.');
    const gradient = context.createRadialGradient(64, 64, 5, 64, 64, 62);
    gradient.addColorStop(0, 'rgba(255,255,255,0.82)');
    gradient.addColorStop(0.25, 'rgba(255,255,255,0.38)');
    gradient.addColorStop(1, 'rgba(255,255,255,0)');
    context.fillStyle = gradient;
    context.fillRect(0, 0, 128, 128);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: texture,
      color,
      transparent: true,
      opacity: 0.34,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    }));
    glow.position.set(x, y, z);
    glow.scale.set(width, height, 1);
    this.scene.add(glow);
  }

  private isPark(x: number, z: number): boolean {
    return (x === 20 && z === 20) || (x === -60 && z === 60) || (x === 60 && z === -60);
  }

  private isNearRoadCenterline(x: number, z: number, clearance: number): boolean {
    const distanceToRoad = (coordinate: number): number =>
      Math.abs(coordinate - Math.round(coordinate / ROAD_SPACING) * ROAD_SPACING);
    return distanceToRoad(x) < clearance || distanceToRoad(z) < clearance;
  }

  private isDowntownLot(x: number, z: number): boolean {
    return [140, 180, 220, 260].includes(x) && [-180, -100, -20, 60, 140].includes(z);
  }

  private isHouseLot(x: number, z: number): boolean {
    return [-220, -180, -140].includes(x) && [180, 220].includes(z);
  }

  private addDowntownSkyline(): void {
    const rooftopSpireTransforms: FlatBoxTransform[] = [];
    const helipadTransforms: FlatBoxTransform[] = [];
    const towerZPositions = [-180, -100, -20, 60, 140];
    let towerIndex = 0;
    for (const x of [140, 180, 220, 260]) {
      for (const z of towerZPositions) {
        if (this.isNearRoadCenterline(x, z, 14)) {
          towerIndex++;
          continue;
        }
        const random = this.seeded(9107 + towerIndex * 131);
        const width = 15.5 + random() * 3;
        const depth = 15.5 + random() * 3;
        const height = 58 + random() * 52;
        const materialIndex = Math.floor(random() * this.buildingMaterials.length);
        const podiumHeight = 7;
        const shaftHeight = height * 0.65;
        const setbackHeight = height * 0.22;
        const penthouseHeight = height * 0.12;
        const shaftTop = podiumHeight + shaftHeight;
        const setbackTop = shaftTop + setbackHeight;
        const overallTop = setbackTop + penthouseHeight;

        this.buildingTransforms[materialIndex].push(
          { x, y: podiumHeight / 2 + 0.2, z, width: width + 2, height: podiumHeight, depth: depth + 2 },
          { x, y: podiumHeight + shaftHeight / 2, z, width, height: shaftHeight, depth },
          { x, y: shaftTop + setbackHeight / 2, z, width: width * 0.78, height: setbackHeight, depth: depth * 0.78 },
          { x, y: setbackTop + penthouseHeight / 2, z, width: width * 0.42, height: penthouseHeight, depth: depth * 0.42 },
        );
        this.foundationTransforms.push({
          x, y: 0.35, z, width: width + 2.4, height: 0.25, depth: depth + 2.4,
        });
        this.addCollider(x, z, width / 2 + 1, depth / 2 + 1);
        this.createBuildingWindows(x, z, width, depth, height, 100 + towerIndex);
        rooftopSpireTransforms.push({
          x: x + width * (random() - 0.5) * 0.32,
          y: overallTop + 4.5,
          z: z + depth * (random() - 0.5) * 0.32,
          width: 0.28 + random() * 0.34,
          height: 9,
          depth: 0.28 + random() * 0.34,
        });
        helipadTransforms.push(
          { x: x + width * 0.2, y: overallTop + 0.04, z, width: 5.2, height: 0.08, depth: 0.16 },
          { x: x + width * 0.2, y: overallTop + 0.04, z, width: 0.16, height: 0.08, depth: 5.2 },
          { x: x + width * 0.2, y: overallTop + 0.04, z, width: 2.7, height: 0.08, depth: 0.16 },
        );
        towerIndex++;
      }
    }

    this.addBoxInstances(rooftopSpireTransforms, new THREE.MeshLambertMaterial({ color: 0x52636a }));
    this.addBoxInstances(
      helipadTransforms,
      new THREE.MeshBasicMaterial({ color: 0x67e1e9, toneMapped: false }),
    );
  }

  private buildHouses(): void {
    const houses: Array<{ x: number; z: number; safehouse?: boolean }> = [
      { x: -220, z: 220 },
      { x: -180, z: 220 },
      { x: -140, z: 220 },
      { x: -220, z: 180 },
      { x: -180, z: 180 },
      { x: -140, z: 180, safehouse: true },
    ];
    const wallTransforms = this.houseMaterials.map((): FlatBoxTransform[] => []);
    const porchTransforms: FlatBoxTransform[] = [];
    const drivewayTransforms: FlatBoxTransform[] = [];
    const palmPositions: Array<{ x: number; z: number }> = [];
    const roofMaterial = new THREE.MeshLambertMaterial({ color: 0x4c5054 });

    for (let index = 0; index < houses.length; index++) {
      const { x, z, safehouse = false } = houses[index];
      const upperFloor = safehouse;
      const materialIndex = index;
      const wallY = 1.45;
      const wallDepth = 0.35;
      const doorwayWidth = safehouse ? 4.4 : 2.56;
      const doorwaySegmentWidth = (14 - doorwayWidth) / 2;
      const doorwaySegmentCenter = (doorwayWidth + 14) / 4;
      wallTransforms[materialIndex].push(
        { x: x - doorwaySegmentCenter, y: wallY, z: z + 6, width: doorwaySegmentWidth, height: 2.9, depth: wallDepth },
        { x: x + doorwaySegmentCenter, y: wallY, z: z + 6, width: doorwaySegmentWidth, height: 2.9, depth: wallDepth },
        { x, y: wallY, z: z - 6, width: 14, height: 2.9, depth: wallDepth },
        { x: x - 7, y: wallY, z, width: wallDepth, height: 2.9, depth: 12 },
        { x: x + 7, y: wallY, z, width: wallDepth, height: 2.9, depth: 12 },
        { x: x - doorwayWidth / 2, y: 1.25, z: z + 6.03, width: 0.14, height: 2.5, depth: 0.16 },
        { x: x + doorwayWidth / 2, y: 1.25, z: z + 6.03, width: 0.14, height: 2.5, depth: 0.16 },
        { x, y: 2.76, z: z + 6.03, width: doorwayWidth + 0.14, height: 0.18, depth: 0.16 },
      );
      if (upperFloor) {
        wallTransforms[materialIndex].push(
          { x, y: 4.75, z: z + 5.15, width: 9.5, height: 2.5, depth: wallDepth },
          { x, y: 4.75, z: z - 5.15, width: 9.5, height: 2.5, depth: wallDepth },
          { x: x - 5.15, y: 4.75, z, width: wallDepth, height: 2.5, depth: 10 },
          { x: x + 5.15, y: 4.75, z, width: wallDepth, height: 2.5, depth: 10 },
        );
        this.pushWindow(50 + index, {
          x: x - 2.4, y: 4.85, z: z + 5.34, width: 1.5, height: 1.1, rotation: 0,
        });
        this.pushWindow(50 + index, {
          x: x + 2.4, y: 4.85, z: z + 5.34, width: 1.5, height: 1.1, rotation: 0,
        });
      }

      porchTransforms.push({ x, y: 0.11, z: z + 7.5, width: 6.2, height: 0.22, depth: 3 });
      drivewayTransforms.push({ x, y: 0.045, z: z + 13.5, width: 8.5, height: 0.09, depth: 9 });
      palmPositions.push({ x: x - 8.5, z: z + 6 }, { x: x + 8.5, z: z + 6 });

      const roof = new THREE.Mesh(this.flatBoxGeometry, roofMaterial);
      roof.scale.set(14.4, 0.28, 12.4);
      roof.position.set(x, upperFloor ? 6.05 : 3.08, z);
      roof.castShadow = false;
      roof.receiveShadow = false;
      this.scene.add(roof);

      this.addCollider(x - doorwaySegmentCenter, z + 6, doorwaySegmentWidth / 2, 0.2);
      this.addCollider(x + doorwaySegmentCenter, z + 6, doorwaySegmentWidth / 2, 0.2);
      this.addCollider(x, z - 6, 7, 0.2);
      this.addCollider(x - 7, z, 0.2, 6);
      this.addCollider(x + 7, z, 0.2, 6);

      const interior = new THREE.Group();
      interior.name = safehouse ? 'Modi Safehouse Interior' : `Villa Interior ${index + 1}`;
      interior.position.set(x, 0, z);
      this.scene.add(interior);
      const interactions = this.buildHouseInterior(interior, safehouse);
      const record: HouseRecord = { x, z, interior, roof, safehouse, interactions };
      this.houses.push(record);
      if (safehouse) this.safehouse = record;
    }

    for (let index = 0; index < wallTransforms.length; index++) {
      this.addBoxInstances(wallTransforms[index], this.houseMaterials[index]);
    }
    this.addBoxInstances(porchTransforms, this.houseMaterials[0]);
    this.addBoxInstances(drivewayTransforms, new THREE.MeshLambertMaterial({ color: 0x9c9b95 }));
    this.addHousePalms(palmPositions);
  }

  private buildHouseInterior(interior: THREE.Group, safehouse: boolean): HouseInteractionPoint[] {
    const materials = Object.values(this.interiorMaterials);
    const transforms = new Map<THREE.Material, FlatBoxTransform[]>(
      materials.map((material) => [material, []]),
    );
    const add = (
      x: number,
      y: number,
      z: number,
      width: number,
      height: number,
      depth: number,
      material: THREE.Material,
    ): void => {
      transforms.get(material)?.push({ x, y, z, width, height, depth });
    };
    const mat = this.interiorMaterials;

    add(0, 0.1, 0, 13.6, 0.2, 11.6, mat.wall);
    add(-3.2, 0.45, 2.2, 3.7, 0.65, 1.15, mat.fabric);
    add(-3.2, 0.94, 1.65, 3.7, 0.65, 0.3, mat.fabric);
    add(-5.05, 0.62, 2.2, 0.35, 0.82, 1.15, mat.fabric);
    add(-1.35, 0.62, 2.2, 0.35, 0.82, 1.15, mat.fabric);
    add(0, 0.13, 2.6, 5.8, 0.06, 3.5, mat.rug);
    add(0.1, 0.45, 2.6, 2.2, 0.28, 1.15, mat.wood);
    add(0.1, 0.62, 2.6, 2.35, 0.08, 1.25, mat.darkWood);
    add(0, 1.9, -5.46, 2.4, 1.4, 0.16, mat.darkWood);
    add(0, 1.9, -5.35, 2.1, 1.12, 0.04, mat.screen);
    add(-5.9, 1.25, 2.2, 0.16, 2.4, 0.16, mat.metal);
    add(-5.9, 2.45, 2.2, 0.72, 0.22, 0.72, mat.light);
    add(5.95, 1.15, -4.55, 1.25, 2.2, 0.42, mat.wood);
    add(5.95, 0.75, -4.28, 1.28, 0.12, 0.12, mat.darkWood);
    add(5.95, 1.4, -4.28, 1.28, 0.12, 0.12, mat.darkWood);
    add(1.35, 0.58, -3.2, 2.5, 0.95, 1.35, mat.wood);
    add(1.35, 1.08, -3.2, 2.8, 0.12, 1.55, mat.white);
    add(1.35, 0.37, -4.5, 0.75, 0.65, 0.75, mat.metal);
    add(1.35, 0.76, -4.5, 0.58, 0.08, 0.58, mat.darkWood);
    add(4.5, 0.58, -3.7, 2.3, 0.95, 1.35, mat.wood);
    add(4.5, 1.08, -3.7, 2.5, 0.12, 1.55, mat.white);
    add(4.5, 0.65, -3.7, 0.85, 0.08, 0.68, mat.appliance);
    add(3.2, 0.55, -0.5, 2.3, 0.14, 1.45, mat.darkWood);
    for (const [x, z] of [[2.25, -0.5], [4.15, -0.5], [3.2, 0.5]]) {
      add(x, 0.42, z, 0.62, 0.75, 0.62, mat.wood);
    }

    add(-4.3, 0.32, -1.4, 2.6, 0.48, 3.3, mat.darkWood);
    add(-4.3, 0.68, -1.35, 2.45, 0.35, 3.05, mat.bed);
    add(-4.9, 0.9, -2.45, 0.9, 0.2, 0.72, mat.white);
    add(-3.7, 0.9, -2.45, 0.9, 0.2, 0.72, mat.white);
    add(-6.1, 1.15, -4.55, 1.2, 2.2, 0.72, mat.wood);
    add(-4.7, 0.65, 2.9, 2.2, 0.12, 0.8, mat.wood);
    add(-4.7, 1.18, 2.9, 1.1, 0.82, 0.12, mat.darkWood);
    add(-4.7, 1.22, 2.8, 0.86, 0.58, 0.06, mat.screen);
    add(5.65, 0.58, 2.6, 1.75, 0.95, 0.75, mat.white);
    add(5.65, 1.08, 2.6, 1.9, 0.12, 0.86, mat.appliance);
    add(5.65, 1.25, 4.45, 1.35, 2.25, 0.72, mat.appliance);
    add(-2.2, 1.2, -3.9, 0.68, 2.25, 0.78, mat.appliance);
    if (safehouse) add(0, 3.08, 0, 10.4, 0.18, 10.4, mat.wood);

    const fridgePivot = new THREE.Group();
    fridgePivot.position.set(-1.86, 1.2, -3.48);
    const fridgeDoor = new THREE.Mesh(this.flatBoxGeometry, mat.appliance);
    fridgeDoor.scale.set(0.65, 1.8, 0.08);
    fridgeDoor.position.x = -0.34;
    fridgePivot.add(fridgeDoor);
    interior.add(fridgePivot);

    for (const material of materials) {
      const boxes = transforms.get(material);
      if (!boxes || boxes.length === 0) continue;
      const instances = new THREE.InstancedMesh(this.flatBoxGeometry, material, boxes.length);
      const dummy = new THREE.Object3D();
      for (let i = 0; i < boxes.length; i++) {
        const box = boxes[i];
        dummy.position.set(box.x, box.y, box.z);
        dummy.scale.set(box.width, box.height, box.depth);
        dummy.updateMatrix();
        instances.setMatrixAt(i, dummy.matrix);
      }
      instances.instanceMatrix.needsUpdate = true;
      instances.computeBoundingBox();
      instances.computeBoundingSphere();
      instances.castShadow = false;
      instances.receiveShadow = false;
      interior.add(instances);
    }

    if (safehouse) {
      const stairs = new THREE.Mesh(this.flatBoxGeometry, mat.darkWood);
      stairs.scale.set(2.2, 0.2, 0.65);
      stairs.position.set(3.9, 0.18, 4.25);
      interior.add(stairs);
    }

    return [
      { kind: 'rest', name: 'SOFA', action: 'REST', x: -3.2, z: 2.2 },
      { kind: 'rest', name: 'BED', action: 'REST', x: -4.3, z: -1.4 },
      { kind: 'fridge', name: 'FRIDGE', action: 'GET A SNACK', x: -2.2, z: -3.9, fridgeDoor: fridgeDoor },
      ...(safehouse
        ? [{ kind: 'safehouse' as const, name: "MODI'S SAFEHOUSE", action: 'SAVE / SET SPAWN', x: 0, z: 4.5 }]
        : []),
    ];
  }

  private addHousePalms(positions: Array<{ x: number; z: number }>): void {
    const trunkGeometry = new THREE.CylinderGeometry(0.2, 0.28, 5.2, 6);
    const trunkMaterial = new THREE.MeshLambertMaterial({ color: 0x8c6349 });
    const frondGeometry = new THREE.BoxGeometry(2.8, 0.1, 0.36);
    const frondMaterial = new THREE.MeshLambertMaterial({ color: 0x44875b });
    const trunks = new THREE.InstancedMesh(trunkGeometry, trunkMaterial, positions.length);
    const fronds = new THREE.InstancedMesh(frondGeometry, frondMaterial, positions.length * 5);
    const dummy = new THREE.Object3D();
    let frondIndex = 0;
    for (let index = 0; index < positions.length; index++) {
      const position = positions[index];
      dummy.position.set(position.x, 2.6, position.z);
      dummy.updateMatrix();
      trunks.setMatrixAt(index, dummy.matrix);
      for (let angle = 0; angle < 5; angle++) {
        dummy.position.set(position.x, 5.1, position.z);
        dummy.rotation.set(0.18, angle * Math.PI * 2 / 5, (angle % 2 === 0 ? 1 : -1) * 0.16);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        fronds.setMatrixAt(frondIndex++, dummy.matrix);
      }
      this.addCollider(position.x, position.z, 0.36, 0.36);
    }
    trunks.instanceMatrix.needsUpdate = true;
    fronds.instanceMatrix.needsUpdate = true;
    this.scene.add(trunks, fronds);
  }

  private addPark(x: number, z: number): void {
    const path = new THREE.MeshLambertMaterial({ color: 0xe2d6bb });
    this.addFlatBox(x, 0.01, z, 3.2, 0.02, 20.5, path);
    this.addFlatBox(x, 0.01, z, 20.5, 0.02, 3.2, path);

    for (const offsetX of [-8, -5, 5, 8]) {
      for (const offsetZ of [-8, 8]) this.addTree(x + offsetX, z + offsetZ);
    }
    for (const offsetX of [-8, 8]) {
      for (const offsetZ of [-5, 5]) this.addTree(x + offsetX, z + offsetZ);
    }

    const benchMaterial = new THREE.MeshLambertMaterial({ color: 0x9b6946 });
    for (const offset of [-6, 6]) {
      const bench = new THREE.Mesh(this.parkBenchGeometry, benchMaterial);
      bench.position.set(x + offset, 0.68, z + 5.1);
      bench.castShadow = false;
      this.scene.add(bench);
      this.addCollider(x + offset, z + 5.1, 1.2, 0.24);
    }
  }

  private addTree(x: number, z: number): void {
    this.treePlacements.push({ x, z });
    this.addCollider(x, z, 0.52, 0.52);
  }

  private addTreeInstances(): void {
    if (this.treePlacements.length === 0) return;
    const trunks = new THREE.InstancedMesh(this.treeTrunkGeometry, this.treeTrunkMaterial, this.treePlacements.length);
    const foliage = new THREE.InstancedMesh(
      this.foliageGeometry,
      this.foliageMaterial,
      this.treePlacements.length * 3,
    );
    const foliageColors = [
      new THREE.Color(0x4ea862),
      new THREE.Color(0x68bb68),
      new THREE.Color(0x347e58),
    ];
    const dummy = new THREE.Object3D();
    for (let index = 0; index < this.treePlacements.length; index++) {
      const { x, z } = this.treePlacements[index];
      dummy.position.set(x, 1.25, z);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      trunks.setMatrixAt(index, dummy.matrix);
      for (let tier = 0; tier < foliageColors.length; tier++) {
        dummy.position.set(x, 2.65 + tier * 0.72, z);
        dummy.scale.setScalar(1 - tier * 0.12);
        dummy.updateMatrix();
        const foliageIndex = index * foliageColors.length + tier;
        foliage.setMatrixAt(foliageIndex, dummy.matrix);
        foliage.setColorAt(foliageIndex, foliageColors[tier]);
      }
    }
    trunks.instanceMatrix.needsUpdate = true;
    foliage.instanceMatrix.needsUpdate = true;
    if (foliage.instanceColor) foliage.instanceColor.needsUpdate = true;
    this.scene.add(trunks, foliage);
  }

  private createBuildingWindows(x: number, z: number, width: number, depth: number, height: number, index: number): void {
    const floorCount = Math.floor(height / 3.1);
    const highRise = height > 20;
    const floorStep = highRise ? 2 : 1;
    const columnsFront = Math.max(2, Math.floor(width / (highRise ? 5.2 : 2.7)));
    const columnsSide = Math.max(2, Math.floor(depth / (highRise ? 5.2 : 2.7)));
    const windowSize = highRise ? 1.8 : 1.05;
    for (let floor = 0; floor < floorCount; floor += floorStep) {
      const y = 0.18 + floor * 3.1 + 1.85;
      for (let column = 0; column < columnsFront; column++) {
        const windowX = x - width / 2 + (column + 0.5) * (width / columnsFront);
        for (const side of [-1, 1]) {
          this.pushWindow(index, {
            x: windowX, y, z: z + side * (depth / 2 + 0.045),
            width: Math.min(windowSize, width / columnsFront - 0.45), height: windowSize, rotation: 0,
          });
        }
      }
      for (let column = 0; column < columnsSide; column++) {
        const windowZ = z - depth / 2 + (column + 0.5) * (depth / columnsSide);
        for (const side of [-1, 1]) {
          this.pushWindow(index, {
            x: x + side * (width / 2 + 0.045), y, z: windowZ,
            width: Math.min(windowSize, depth / columnsSide - 0.45), height: windowSize, rotation: Math.PI / 2,
          });
        }
      }
    }
  }

  private pushWindow(index: number, transform: WindowTransform): void {
    const materialGroup = (index + Math.floor(transform.y / 3.1)) % 5 === 0 ? 2 : index % 4 === 0 ? 1 : 0;
    this.windowTransforms[materialGroup].push(transform);
  }

  private addWindows(): void {
    const materials: THREE.MeshLambertMaterial[] = [
      new THREE.MeshLambertMaterial({ color: 0xffe6a8, emissive: 0xffa93e, emissiveIntensity: 0.14 }),
      new THREE.MeshLambertMaterial({ color: 0xb8e6f4, emissive: 0x64c9eb, emissiveIntensity: 0.12 }),
      new THREE.MeshLambertMaterial({ color: 0x394751, emissive: 0x1b2b35, emissiveIntensity: 0.05 }),
    ];
    this.nightMaterials.push(
      { material: materials[0], dayIntensity: 0.14, nightIntensity: 1.35 },
      { material: materials[1], dayIntensity: 0.12, nightIntensity: 1.05 },
      { material: materials[2], dayIntensity: 0.05, nightIntensity: 0.52 },
    );
    const dummy = new THREE.Object3D();
    for (let group = 0; group < this.windowTransforms.length; group++) {
      const windows = this.windowTransforms[group];
      const instances = new THREE.InstancedMesh(this.windowGeometry, materials[group], windows.length);
      for (let i = 0; i < windows.length; i++) {
        const window = windows[i];
        dummy.position.set(window.x, window.y, window.z);
        dummy.rotation.set(0, window.rotation, 0);
        dummy.scale.set(window.width, window.height, 1);
        dummy.updateMatrix();
        instances.setMatrixAt(i, dummy.matrix);
      }
      instances.instanceMatrix.needsUpdate = true;
      instances.frustumCulled = true;
      this.scene.add(instances);
    }
  }

  private buildStreetlights(): void {
    const poleMaterial = new THREE.MeshLambertMaterial({ color: 0x52636a });
    const lampMaterial = new THREE.MeshLambertMaterial({
      color: 0xffedbb,
      emissive: 0xffc763,
      emissiveIntensity: 0.42,
    });
    this.nightMaterials.push({ material: lampMaterial, dayIntensity: 0.42, nightIntensity: 2.8 });
    const poleGeometry = new THREE.CylinderGeometry(0.09, 0.13, 5.5, 8);
    const armGeometry = new THREE.BoxGeometry(1.35, 0.12, 0.12);
    const lampGeometry = new THREE.SphereGeometry(0.27, 8, 6);
    const positions: Array<{ x: number; z: number; offset: number }> = [];
    for (let x = -ROAD_CENTER_LIMIT; x <= ROAD_CENTER_LIMIT; x += 80) {
      for (let z = -ROAD_CENTER_LIMIT; z <= ROAD_CENTER_LIMIT; z += 80) {
        for (const offset of [-8.2, 8.2]) positions.push({ x, z, offset });
      }
    }

    const poles = new THREE.InstancedMesh(poleGeometry, poleMaterial, positions.length);
    const arms = new THREE.InstancedMesh(armGeometry, poleMaterial, positions.length);
    const lamps = new THREE.InstancedMesh(lampGeometry, lampMaterial, positions.length);
    const dummy = new THREE.Object3D();
    for (let index = 0; index < positions.length; index++) {
      const { x, z, offset } = positions[index];
      dummy.position.set(x + offset, 2.75, z + offset);
      dummy.scale.set(1, 1, 1);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      poles.setMatrixAt(index, dummy.matrix);

      dummy.position.set(x + offset + (offset < 0 ? 0.48 : -0.48), 5.32, z + offset);
      dummy.updateMatrix();
      arms.setMatrixAt(index, dummy.matrix);

      dummy.position.set(x + offset + (offset < 0 ? 1.05 : -1.05), 5.15, z + offset);
      dummy.scale.set(1.1, 0.6, 0.75);
      dummy.updateMatrix();
      lamps.setMatrixAt(index, dummy.matrix);
      this.addCollider(x + offset, z + offset, 0.28, 0.28);
    }
    poles.instanceMatrix.needsUpdate = true;
    arms.instanceMatrix.needsUpdate = true;
    lamps.instanceMatrix.needsUpdate = true;
    this.scene.add(poles, arms, lamps);
  }

  private addFlatBox(
    x: number,
    y: number,
    z: number,
    width: number,
    height: number,
    depth: number,
    material: THREE.Material,
  ): void {
    const mesh = new THREE.Mesh(this.flatBoxGeometry, material);
    mesh.position.set(x, y, z);
    mesh.scale.set(width, height, depth);
    mesh.receiveShadow = false;
    this.scene.add(mesh);
  }

  private addBoxInstances(transforms: FlatBoxTransform[], material: THREE.Material, receiveShadow = false): void {
    if (transforms.length === 0) return;
    const instances = new THREE.InstancedMesh(this.flatBoxGeometry, material, transforms.length);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < transforms.length; i++) {
      const box = transforms[i];
      dummy.position.set(box.x, box.y, box.z);
      dummy.scale.set(box.width, box.height, box.depth);
      dummy.updateMatrix();
      instances.setMatrixAt(i, dummy.matrix);
    }
    instances.instanceMatrix.needsUpdate = true;
    instances.receiveShadow = receiveShadow;
    this.scene.add(instances);
  }

  private findHouseInteraction(position: THREE.Vector3): HouseInteractionPoint | null {
    let nearest: HouseInteractionPoint | null = null;
    let nearestDistanceSq = 3.1 * 3.1;
    for (const house of this.houses) {
      for (const interaction of house.interactions) {
        const dx = interaction.x + house.x - position.x;
        const dz = interaction.z + house.z - position.z;
        const distanceSq = dx * dx + dz * dz;
        if (distanceSq < nearestDistanceSq) {
          nearest = interaction;
          nearestDistanceSq = distanceSq;
        }
      }
    }
    return nearest;
  }

  private seeded(seed: number): () => number {
    let state = seed >>> 0;
    return () => {
      state = (state * 1664525 + 1013904223) >>> 0;
      return state / 0x100000000;
    };
  }
}
