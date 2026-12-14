import * as THREE from 'three';
import {
  CITY_GROUND_SIZE,
  CITY_LIMIT,
  EAST_DISTRICT_MAX_X,
  EAST_DISTRICT_MAX_Z,
  EAST_DISTRICT_MIN_X,
  EAST_DISTRICT_MIN_Z,
} from './CityLayout';

export const TWIN_CITY_OFFSET_X = 1480;
export const TWIN_CITY_NAME = 'BETTER THAN ADVAITS GAME';
export const TWIN_CITY_HUD_NAME = `★ ${TWIN_CITY_NAME}`;
export const TWIN_CITY_RENDER_DISTANCE = 650;

const BUILDING_CHUNK_SIZE = 160;
const BRIDGE_START_X = 820;
const BRIDGE_END_X = 1060;
const BRIDGE_CENTER_X = (BRIDGE_START_X + BRIDGE_END_X) / 2;
const BRIDGE_WIDTH = 56;
const METRO_START_X = 780;
const METRO_END_X = TWIN_CITY_OFFSET_X + 780;
const METRO_LENGTH = METRO_END_X - METRO_START_X;
const BOX = new THREE.BoxGeometry(1, 1, 1);
const VOXEL_SIZE = 0.62;

type BuildingChunk = {
  root: THREE.Group;
  x: number;
  z: number;
};

type BuildingTransform = {
  x: number;
  z: number;
  width: number;
  depth: number;
};

type ColliderAdder = (x: number, z: number, halfX: number, halfZ: number) => void;
type NightMaterialCloneRegistrar = (source: THREE.Material, clone: THREE.Material) => void;

const GLYPHS: Record<string, readonly string[]> = {
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  G: ['01111', '10000', '10000', '10111', '10001', '10001', '01110'],
  H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  I: ['11111', '00100', '00100', '00100', '00100', '00100', '11111'],
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
};

function createBillboardTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 2048;
  canvas.height = 384;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Unable to create the rival-city bridge sign.');
  context.fillStyle = '#100a21';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.strokeStyle = '#ffc54b';
  context.lineWidth = 12;
  context.strokeRect(8, 8, canvas.width - 16, canvas.height - 16);
  context.shadowColor = '#aa5bff';
  context.shadowBlur = 30;
  context.fillStyle = '#fff4d2';
  context.font = '900 126px Arial, sans-serif';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText(TWIN_CITY_NAME, canvas.width / 2, canvas.height / 2, 1900);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function tintRivalColor(color: THREE.Color): boolean {
  const hsl = color.getHSL({ h: 0, s: 0, l: 0 });
  if (hsl.s < 0.2) return false;
  if (hsl.h >= 0.43 && hsl.h <= 0.62) {
    color.set(0xffbd3f);
    return true;
  }
  if (hsl.h >= 0.78 && hsl.h <= 0.98) {
    color.set(0xa65aff);
    return true;
  }
  return false;
}

function createVoxelTitle(): THREE.Group {
  const title = new THREE.Group();
  title.name = 'rival-city-voxel-rooftop-title';
  const letters = TWIN_CITY_NAME.replace(/ /g, '  ');
  let column = 0;
  const goldMatrices: THREE.Matrix4[] = [];
  const purpleMatrices: THREE.Matrix4[] = [];
  const dummy = new THREE.Object3D();
  for (const [letterIndex, character] of Array.from(letters).entries()) {
    if (character === ' ') {
      column += 2;
      continue;
    }
    const glyph = GLYPHS[character];
    if (!glyph) throw new Error(`Missing voxel glyph for "${character}".`);
    for (let row = 0; row < glyph.length; row++) {
      for (let cell = 0; cell < 5; cell++) {
        if (glyph[row]?.[cell] !== '1') continue;
        dummy.position.set(
          TWIN_CITY_OFFSET_X - 360,
          48 + (3 - row) * VOXEL_SIZE,
          (column + cell) * VOXEL_SIZE - 42,
        );
        dummy.scale.set(0.28, VOXEL_SIZE * 0.82, VOXEL_SIZE * 0.82);
        dummy.updateMatrix();
        (letterIndex % 2 === 0 ? goldMatrices : purpleMatrices).push(dummy.matrix.clone());
      }
    }
    column += 6;
  }

  const width = column * VOXEL_SIZE;
  const backing = new THREE.Mesh(
    new THREE.PlaneGeometry(width + 2, 7 * VOXEL_SIZE + 1.8),
    new THREE.MeshBasicMaterial({ color: 0x100a21, toneMapped: false, side: THREE.DoubleSide }),
  );
  backing.rotation.y = -Math.PI / 2;
  backing.position.set(TWIN_CITY_OFFSET_X - 360.3, 50, 0);
  title.add(backing);

  const gold = new THREE.InstancedMesh(
    BOX,
    new THREE.MeshBasicMaterial({ color: 0xffc342, toneMapped: false }),
    goldMatrices.length,
  );
  const purple = new THREE.InstancedMesh(
    BOX,
    new THREE.MeshBasicMaterial({ color: 0xb65cff, toneMapped: false }),
    purpleMatrices.length,
  );
  for (let index = 0; index < goldMatrices.length; index++) gold.setMatrixAt(index, goldMatrices[index]!);
  for (let index = 0; index < purpleMatrices.length; index++) purple.setMatrixAt(index, purpleMatrices[index]!);
  gold.instanceMatrix.needsUpdate = true;
  purple.instanceMatrix.needsUpdate = true;
  gold.castShadow = false;
  purple.castShadow = false;
  title.add(gold, purple);
  return title;
}

export function applyRivalPalette(
  root: THREE.Object3D,
  registerNightMaterialClone?: NightMaterialCloneRegistrar,
): void {
  const materials = new Map<THREE.Material, THREE.Material>();
  root.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    const cloneMaterial = (sourceMaterial: THREE.Material): THREE.Material => {
      const existing = materials.get(sourceMaterial);
      if (existing) return existing;
      const material = sourceMaterial.clone();
      registerNightMaterialClone?.(sourceMaterial, material);
      const coloredMaterial = material as THREE.Material & {
        color?: THREE.Color;
        emissive?: THREE.Color;
      };
      if (coloredMaterial.color) tintRivalColor(coloredMaterial.color);
      if (coloredMaterial.emissive) tintRivalColor(coloredMaterial.emissive);
      materials.set(sourceMaterial, material);
      return material;
    };
    object.material = Array.isArray(object.material)
      ? object.material.map(cloneMaterial)
      : cloneMaterial(object.material);
    object.castShadow = false;
    object.receiveShadow = false;
    if (object instanceof THREE.InstancedMesh && object.instanceColor) {
      const color = new THREE.Color();
      for (let index = 0; index < object.count; index++) {
        object.getColorAt(index, color);
        if (tintRivalColor(color)) object.setColorAt(index, color);
      }
      object.instanceColor.needsUpdate = true;
    }
  });
}

function cloneWithRivalPalette(
  source: THREE.Object3D,
  registerNightMaterialClone?: NightMaterialCloneRegistrar,
): THREE.Object3D {
  const clone = source.clone(true);
  applyRivalPalette(clone, registerNightMaterialClone);
  return clone;
}

export function isTwinCityPosition(position: THREE.Vector3): boolean {
  return position.x >= TWIN_CITY_OFFSET_X - CITY_LIMIT
    && position.x <= TWIN_CITY_OFFSET_X + EAST_DISTRICT_MAX_X
    && Math.abs(position.z) <= CITY_LIMIT;
}

export class TwinCity {
  private readonly root = new THREE.Group();
  private readonly roadRoot: THREE.Object3D;
  private readonly eastDistrictRoot: THREE.Object3D;
  private readonly bridgeRoot = new THREE.Group();
  private readonly metroLinkRoot = new THREE.Group();
  private readonly buildingChunks: Array<{ root: THREE.Group; x: number; z: number }> = [];

  constructor(
    scene: THREE.Scene,
    roadNetworkRoot: THREE.Group,
    buildingChunks: readonly BuildingChunk[],
    eastDistrictRoot: THREE.Group,
    buildingTransforms: ReadonlyArray<ReadonlyArray<BuildingTransform>>,
    addCollider: ColliderAdder,
    registerNightMaterialClone?: NightMaterialCloneRegistrar,
  ) {
    this.root.name = 'better-than-advaits-game-city';
    this.root.visible = false;

    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(CITY_GROUND_SIZE, CITY_GROUND_SIZE),
      new THREE.MeshStandardMaterial({ color: 0x292c3c, roughness: 0.96, metalness: 0.04 }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.x = TWIN_CITY_OFFSET_X;
    ground.position.y = -0.035;
    ground.receiveShadow = true;
    this.root.add(ground);

    this.roadRoot = cloneWithRivalPalette(roadNetworkRoot, registerNightMaterialClone);
    this.roadRoot.name = 'rival-city-road-grid';
    this.roadRoot.position.x += TWIN_CITY_OFFSET_X;
    this.root.add(this.roadRoot);

    for (const chunk of buildingChunks) {
      const root = cloneWithRivalPalette(chunk.root, registerNightMaterialClone) as THREE.Group;
      root.name = `rival-${chunk.root.name}`;
      root.position.x += TWIN_CITY_OFFSET_X;
      root.visible = false;
      this.root.add(root);
      this.buildingChunks.push({ root, x: chunk.x + TWIN_CITY_OFFSET_X, z: chunk.z });
    }

    this.eastDistrictRoot = cloneWithRivalPalette(eastDistrictRoot, registerNightMaterialClone);
    this.eastDistrictRoot.name = 'rival-city-eastside-expansion';
    this.eastDistrictRoot.position.x += TWIN_CITY_OFFSET_X;
    this.root.add(this.eastDistrictRoot);

    const colliders = new Set<string>();
    for (const transforms of buildingTransforms) {
      for (const building of transforms) {
        const key = `${building.x},${building.z}`;
        if (colliders.has(key)) continue;
        colliders.add(key);
        addCollider(
          building.x + TWIN_CITY_OFFSET_X,
          building.z,
          building.width / 2 + 0.4,
          building.depth / 2 + 0.4,
        );
      }
    }

    this.buildBridge(addCollider);
    this.buildMetroLink();
    this.root.add(this.buildRooftopSignage());
    scene.add(this.root);
  }

  update(position: THREE.Vector3): void {
    const cityDistanceSq = this.distanceToCitySquared(position);
    const bridgeDistanceSq = this.distanceToBridgeSquared(position);
    this.root.visible = Math.min(cityDistanceSq, bridgeDistanceSq) <= TWIN_CITY_RENDER_DISTANCE ** 2;
    this.roadRoot.visible = cityDistanceSq <= TWIN_CITY_RENDER_DISTANCE ** 2;
    this.eastDistrictRoot.visible = this.distanceToEastDistrictSquared(position) <= 180 ** 2;
    this.bridgeRoot.visible = bridgeDistanceSq <= TWIN_CITY_RENDER_DISTANCE ** 2;
    this.metroLinkRoot.visible = Math.min(cityDistanceSq, bridgeDistanceSq) <= TWIN_CITY_RENDER_DISTANCE ** 2;

    for (const chunk of this.buildingChunks) {
      const dx = Math.max(Math.abs(position.x - chunk.x) - BUILDING_CHUNK_SIZE / 2, 0);
      const dz = Math.max(Math.abs(position.z - chunk.z) - BUILDING_CHUNK_SIZE / 2, 0);
      chunk.root.visible = dx * dx + dz * dz <= 150 ** 2;
    }
  }

  isOnBridgeBoostPad(position: THREE.Vector3, forward: THREE.Vector3): boolean {
    if (Math.abs(forward.x) < 0.55
      || ![860, 910, 960, 1010].some((padX) => Math.abs(position.x - padX) <= 6)) return false;
    return [-2.2, 2.2].some((lane) => Math.abs(position.z - lane) <= 1.8);
  }

  private buildBridge(addCollider: ColliderAdder): void {
    const bridge = new THREE.Group();
    bridge.name = 'neon-suspension-bridge';
    const deck = new THREE.Mesh(
      new THREE.BoxGeometry(BRIDGE_END_X - BRIDGE_START_X, 0.4, BRIDGE_WIDTH),
      new THREE.MeshStandardMaterial({
        color: 0x242735,
        roughness: 0.72,
        metalness: 0.34,
        emissive: 0x17102b,
        emissiveIntensity: 0.38,
      }),
    );
    deck.position.set(BRIDGE_CENTER_X, 0.02, 0);
    deck.receiveShadow = true;
    bridge.add(deck);

    const gold = new THREE.MeshBasicMaterial({ color: 0xffc342, toneMapped: false });
    const purple = new THREE.MeshBasicMaterial({ color: 0xb65cff, toneMapped: false });
    const lineGeometry = new THREE.BoxGeometry(1, 0.055, 0.22);
    const laneLines = new THREE.InstancedMesh(lineGeometry, gold, 4);
    const dummy = new THREE.Object3D();
    let lineIndex = 0;
    for (const z of [-18, -6, 6, 18]) {
      dummy.position.set(BRIDGE_CENTER_X, 0.25, z);
      dummy.scale.set(BRIDGE_END_X - BRIDGE_START_X - 20, 1, 1);
      dummy.updateMatrix();
      laneLines.setMatrixAt(lineIndex++, dummy.matrix);
    }
    laneLines.instanceMatrix.needsUpdate = true;
    bridge.add(laneLines);

    const pads = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), purple, 8);
    let padIndex = 0;
    for (const x of [860, 910, 960, 1010]) {
      for (const z of [-2.2, 2.2]) {
        dummy.position.set(x, 0.29, z);
        dummy.scale.set(12, 0.12, 3.8);
        dummy.rotation.set(0, 0, 0);
        dummy.updateMatrix();
        pads.setMatrixAt(padIndex++, dummy.matrix);
      }
    }
    pads.instanceMatrix.needsUpdate = true;
    bridge.add(pads);

    const pylons = new THREE.InstancedMesh(BOX, gold, 8);
    let pylonIndex = 0;
    for (const x of [880, 1000]) {
      for (const z of [-24, 24]) {
        dummy.position.set(x, 12, z);
        dummy.scale.set(1.2, 24, 1.2);
        dummy.updateMatrix();
        pylons.setMatrixAt(pylonIndex++, dummy.matrix);
      }
    }
    pylons.instanceMatrix.needsUpdate = true;
    bridge.add(pylons);

    for (const z of [-24, 24]) {
      const cable = new THREE.CatmullRomCurve3([
        new THREE.Vector3(BRIDGE_START_X, 20, z),
        new THREE.Vector3(880, 15, z),
        new THREE.Vector3(BRIDGE_CENTER_X, 7, z),
        new THREE.Vector3(1000, 15, z),
        new THREE.Vector3(BRIDGE_END_X, 20, z),
      ]);
      bridge.add(new THREE.Mesh(
        new THREE.TubeGeometry(cable, 40, 0.16, 5, false),
        z < 0 ? purple : gold,
      ));
    }

    const lights = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), purple, 40);
    for (let index = 0; index < 20; index++) {
      const x = BRIDGE_START_X + 6 + index * 12;
      for (let side = 0; side < 2; side++) {
        dummy.position.set(x, 1.15, side === 0 ? -26 : 26);
        dummy.scale.set(0.34, 1.5, 0.34);
        dummy.updateMatrix();
        lights.setMatrixAt(index * 2 + side, dummy.matrix);
      }
    }
    lights.instanceMatrix.needsUpdate = true;
    bridge.add(lights);

    const arch = new THREE.Group();
    arch.name = 'rival-city-bridge-billboard-arch';
    for (const z of [-30, 30]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(1.2, 18, 1.2), gold);
      post.position.set(BRIDGE_START_X + 4, 9, z);
      arch.add(post);
      addCollider(BRIDGE_START_X + 4, z, 0.8, 0.8);
    }
    const top = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.2, 62), purple);
    top.position.set(BRIDGE_START_X + 4, 18, 0);
    arch.add(top);
    const panel = new THREE.Mesh(
      new THREE.PlaneGeometry(54, 7.5),
      new THREE.MeshBasicMaterial({ map: createBillboardTexture(), toneMapped: false, side: THREE.DoubleSide }),
    );
    panel.rotation.y = -Math.PI / 2;
    panel.position.set(BRIDGE_START_X + 4, 13.2, 0);
    arch.add(panel);
    bridge.add(arch);

    this.bridgeRoot.add(bridge);
    this.root.add(this.bridgeRoot);
  }

  private buildMetroLink(): void {
    const rails = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshStandardMaterial({ color: 0xb65cff, emissive: 0x6928a8, emissiveIntensity: 1.1, metalness: 0.62 }),
      2,
    );
    const dummy = new THREE.Object3D();
    for (let index = 0; index < 2; index++) {
      dummy.position.set(
        (METRO_START_X + METRO_END_X) / 2,
        6.75,
        60 + (index === 0 ? -1.25 : 1.25),
      );
      dummy.scale.set(METRO_LENGTH, 0.18, 0.18);
      dummy.updateMatrix();
      rails.setMatrixAt(index, dummy.matrix);
    }
    rails.instanceMatrix.needsUpdate = true;
    this.metroLinkRoot.add(rails);

    const ties = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshStandardMaterial({ color: 0xffc342, metalness: 0.55, roughness: 0.42 }),
      Math.floor(METRO_LENGTH / 8),
    );
    for (let index = 0; index < ties.count; index++) {
      dummy.position.set(METRO_START_X + index * 8, 6.58, 60);
      dummy.scale.set(0.35, 0.16, 4.1);
      dummy.updateMatrix();
      ties.setMatrixAt(index, dummy.matrix);
    }
    ties.instanceMatrix.needsUpdate = true;
    this.metroLinkRoot.add(ties);
    this.root.add(this.metroLinkRoot);
  }

  private buildRooftopSignage(): THREE.Group {
    const signage = new THREE.Group();
    signage.name = 'rival-city-rooftop-signage';
    const title = createVoxelTitle();
    signage.add(title);

    const support = new THREE.InstancedMesh(
      BOX,
      new THREE.MeshStandardMaterial({ color: 0x272537, metalness: 0.54, roughness: 0.36 }),
      2,
    );
    const dummy = new THREE.Object3D();
    for (let index = 0; index < 2; index++) {
      dummy.position.set(TWIN_CITY_OFFSET_X - 360, 28, index === 0 ? -42 : 42);
      dummy.scale.set(0.5, 40, 0.5);
      dummy.updateMatrix();
      support.setMatrixAt(index, dummy.matrix);
    }
    support.instanceMatrix.needsUpdate = true;
    signage.add(support);
    return signage;
  }

  private distanceToCitySquared(position: THREE.Vector3): number {
    const dx = Math.max(
      TWIN_CITY_OFFSET_X - CITY_LIMIT - position.x,
      0,
      position.x - (TWIN_CITY_OFFSET_X + EAST_DISTRICT_MAX_X),
    );
    const dz = Math.max(Math.abs(position.z) - CITY_LIMIT, 0);
    return dx * dx + dz * dz;
  }

  private distanceToEastDistrictSquared(position: THREE.Vector3): number {
    const minX = TWIN_CITY_OFFSET_X + EAST_DISTRICT_MIN_X;
    const maxX = TWIN_CITY_OFFSET_X + EAST_DISTRICT_MAX_X;
    const dx = Math.max(minX - position.x, 0, position.x - maxX);
    const dz = Math.max(EAST_DISTRICT_MIN_Z - position.z, 0, position.z - EAST_DISTRICT_MAX_Z);
    return dx * dx + dz * dz;
  }

  private distanceToBridgeSquared(position: THREE.Vector3): number {
    const dx = Math.max(BRIDGE_START_X - position.x, 0, position.x - BRIDGE_END_X);
    const dz = Math.max(Math.abs(position.z) - BRIDGE_WIDTH / 2, 0);
    return dx * dx + dz * dz;
  }
}
