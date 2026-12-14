import * as THREE from 'three';
import { gremlinGeometry, gremlinMaterial } from './GremlinAssets';

type BeggarSpawn = {
  x: number;
  z: number;
  sidewalkAxis: 'x' | 'z';
  signSide: -1 | 1;
};

export const ADVAI_BEGGAR_SPAWNS: readonly BeggarSpawn[] = [
  { x: -20, z: -7.86, sidewalkAxis: 'x', signSide: 1 },
  { x: -32.14, z: -20, sidewalkAxis: 'z', signSide: -1 },
  { x: -7.86, z: -20, sidewalkAxis: 'z', signSide: 1 },
  { x: -20, z: -32.14, sidewalkAxis: 'x', signSide: -1 },
  { x: 20, z: -7.86, sidewalkAxis: 'x', signSide: 1 },
  { x: 127.86, z: -180, sidewalkAxis: 'z', signSide: -1 },
  { x: 167.86, z: -112.14, sidewalkAxis: 'z', signSide: 1 },
  { x: 207.86, z: -32.14, sidewalkAxis: 'z', signSide: -1 },
  { x: 247.86, z: 72.14, sidewalkAxis: 'z', signSide: 1 },
  { x: 127.86, z: 152.14, sidewalkAxis: 'z', signSide: -1 },
  { x: 167.86, z: -192.14, sidewalkAxis: 'z', signSide: 1 },
  { x: -232.14, z: 220, sidewalkAxis: 'z', signSide: -1 },
  { x: -167.86, z: 220, sidewalkAxis: 'z', signSide: 1 },
  { x: -127.86, z: 180, sidewalkAxis: 'z', signSide: -1 },
  { x: -232.14, z: 180, sidewalkAxis: 'z', signSide: 1 },
  { x: -152.14, z: 220, sidewalkAxis: 'z', signSide: -1 },
  { x: 72.14, z: 127.86, sidewalkAxis: 'z', signSide: 1 },
  { x: -72.14, z: -127.86, sidewalkAxis: 'z', signSide: -1 },
];

const FLY_COUNT = 3;
const CULL_DISTANCE_SQUARED = 50 * 50;
const DONATION_ANIMATION_TIME = 1.15;

function createTextTexture(
  text: string,
  width: number,
  height: number,
  background: string,
  foreground: string,
  fontSize: number,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error(`Unable to create the ${text} beggar label.`);
  context.fillStyle = background;
  context.beginPath();
  context.roundRect(8, 8, width - 16, height - 16, Math.min(24, height / 5));
  context.fill();
  context.strokeStyle = foreground;
  context.lineWidth = Math.max(3, height / 32);
  context.stroke();
  context.fillStyle = foreground;
  context.font = `900 ${fontSize}px Arial, sans-serif`;
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText(text, width / 2, height / 2, width - 24);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function createInstancedPlane(
  geometry: THREE.BufferGeometry,
  texture: THREE.Texture,
  count: number,
): THREE.InstancedMesh {
  const material = new THREE.MeshBasicMaterial({
    map: texture,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  const mesh = new THREE.InstancedMesh(geometry, material, count);
  mesh.frustumCulled = false;
  return mesh;
}

export class BeggarCrowd {
  private readonly positions = ADVAI_BEGGAR_SPAWNS.map((spawn) => new THREE.Vector3(spawn.x, 0, spawn.z));
  private readonly dummy = new THREE.Object3D();
  private readonly celebrationTimers = new Float32Array(ADVAI_BEGGAR_SPAWNS.length);
  private readonly mats: THREE.InstancedMesh;
  private readonly cups: THREE.InstancedMesh;
  private readonly boards: THREE.InstancedMesh;
  private readonly signs: THREE.InstancedMesh;
  private readonly nameplates: THREE.InstancedMesh;
  private readonly speechBubbles: THREE.InstancedMesh;
  private readonly bodies: THREE.InstancedMesh;
  private readonly flies: THREE.InstancedMesh;
  private avatarIndex = 0;
  private recruitedIndex = -1;

  constructor(scene: THREE.Scene) {
    const count = ADVAI_BEGGAR_SPAWNS.length;
    const matGeometry = new THREE.BoxGeometry(1.25, 0.045, 0.85);
    const cupGeometry = new THREE.CylinderGeometry(0.095, 0.12, 0.14, 8);
    const boardGeometry = new THREE.BoxGeometry(0.92, 0.57, 0.045);
    const signGeometry = new THREE.PlaneGeometry(0.86, 0.48);
    const nameGeometry = new THREE.PlaneGeometry(1.12, 0.31);
    const bubbleGeometry = new THREE.PlaneGeometry(1.4, 0.32);
    const flyGeometry = new THREE.SphereGeometry(0.025, 5, 4);
    const matMaterial = new THREE.MeshLambertMaterial({ color: 0x80634c });
    const cupMaterial = new THREE.MeshLambertMaterial({ color: 0x929996 });
    const boardMaterial = new THREE.MeshLambertMaterial({ color: 0x98744c });
    const flyMaterial = new THREE.MeshLambertMaterial({ color: 0x171719 });
    const signTexture = createTextTexture('I AM SHORT - SPARE $1', 512, 224, '#926e48', '#fff1cb', 44);
    const nameTexture = createTextTexture('ADVAIT', 512, 144, 'rgba(40, 13, 39, 0.96)', '#ff8bd0', 72);
    const bubbleTexture = createTextTexture('I AM SHORT', 512, 128, 'rgba(42, 12, 39, 0.94)', '#fff2fa', 64);

    this.mats = new THREE.InstancedMesh(matGeometry, matMaterial, count);
    this.cups = new THREE.InstancedMesh(cupGeometry, cupMaterial, count);
    this.boards = new THREE.InstancedMesh(boardGeometry, boardMaterial, count);
    this.signs = createInstancedPlane(signGeometry, signTexture, count);
    this.nameplates = createInstancedPlane(nameGeometry, nameTexture, count);
    this.speechBubbles = createInstancedPlane(bubbleGeometry, bubbleTexture, count);
    this.bodies = new THREE.InstancedMesh(gremlinGeometry, gremlinMaterial, count);
    this.flies = new THREE.InstancedMesh(flyGeometry, flyMaterial, count * FLY_COUNT);
    for (const mesh of [
      this.mats,
      this.cups,
      this.boards,
      this.signs,
      this.nameplates,
      this.speechBubbles,
      this.bodies,
      this.flies,
    ]) {
      mesh.frustumCulled = false;
      scene.add(mesh);
    }

    for (let index = 0; index < count; index++) {
      this.writeMatrix(this.mats, index, this.positions[index].x, 0.025, this.positions[index].z, 0, 1, 1, 1);
    }
  }

  getPosition(index: number): THREE.Vector3 | null {
    return this.positions[index] ?? null;
  }

  get avatarSlot(): number {
    return this.avatarIndex;
  }

  getFacingYaw(index: number): number {
    const spawn = ADVAI_BEGGAR_SPAWNS[index];
    if (!spawn) return 0;
    const roadX = Math.round(spawn.x / 40) * 40;
    const roadZ = Math.round(spawn.z / 40) * 40;
    if (spawn.sidewalkAxis === 'z') return roadX > spawn.x ? Math.PI / 2 : -Math.PI / 2;
    return roadZ > spawn.z ? 0 : Math.PI;
  }

  findNearest(position: THREE.Vector3, range: number, avatarPosition: THREE.Vector3): number {
    let nearestIndex = -1;
    let nearestDistance = range * range;
    for (let index = 0; index < this.positions.length; index++) {
      if (index === this.recruitedIndex) continue;
      const target = index === this.avatarIndex ? avatarPosition : this.positions[index];
      const dx = target.x - position.x;
      const dz = target.z - position.z;
      const distance = dx * dx + dz * dz;
      if (distance < nearestDistance) {
        nearestDistance = distance;
        nearestIndex = index;
      }
    }
    return nearestIndex;
  }

  recruit(index: number): void {
    if (index < 0 || index >= this.positions.length) return;
    this.avatarIndex = index;
    this.recruitedIndex = index;
  }

  donate(index: number): void {
    if (index < 0 || index >= this.celebrationTimers.length) return;
    this.celebrationTimers[index] = DONATION_ANIMATION_TIME;
  }

  update(
    deltaTime: number,
    elapsed: number,
    playerPosition: THREE.Vector3,
    avatarPosition: THREE.Vector3,
    avatarBoarded: boolean,
  ): void {
    const dt = Math.min(deltaTime, 0.05);
    for (let index = 0; index < this.positions.length; index++) {
      const spawn = ADVAI_BEGGAR_SPAWNS[index];
      const position = index === this.avatarIndex ? avatarPosition : this.positions[index];
      const dx = position.x - playerPosition.x;
      const dz = position.z - playerPosition.z;
      const inRange = !(index === this.avatarIndex && avatarBoarded)
        && dx * dx + dz * dz <= CULL_DISTANCE_SQUARED;
      const yaw = this.getFacingYaw(index);
      const recruited = index === this.recruitedIndex;
      const celebration = Math.max(0, this.celebrationTimers[index] - dt);
      this.celebrationTimers[index] = celebration;

      if (index !== this.avatarIndex && inRange) {
        const progress = 1 - celebration / DONATION_ANIMATION_TIME;
        const faceplant = celebration > 0
          ? Math.sin(Math.min(1, progress * 3.2) * Math.PI * 0.5) * 1.3
          : 0;
        const scramble = celebration > 0.3 ? Math.sin(elapsed * 24 + index) * 0.18 : 0;
        const bob = celebration > 0 ? Math.sin(elapsed * 25 + index) * 0.04 : 0;
        this.writeMatrix(
          this.bodies,
          index,
          position.x,
          0.08 + bob,
          position.z,
          yaw,
          0.48,
          0.48,
          0.48,
          faceplant,
          scramble,
        );
      } else {
        this.hideInstance(this.bodies, index);
      }

      const signOffsetX = spawn.sidewalkAxis === 'z' ? spawn.signSide * 0.65 : 0;
      const signOffsetZ = spawn.sidewalkAxis === 'x' ? spawn.signSide * 0.65 : 0;
      if (inRange && !recruited) {
        this.writeMatrix(this.mats, index, position.x, 0.025, position.z, yaw, 1, 1, 1);
        this.writeMatrix(this.cups, index, position.x - signOffsetX * 0.8, 0.095, position.z - signOffsetZ * 0.8, yaw, 1, 1, 1);
        this.writeMatrix(this.boards, index, position.x + signOffsetX, 0.32, position.z + signOffsetZ, yaw, 1, 1, 1);
        this.writeMatrix(
          this.signs,
          index,
          position.x + signOffsetX + Math.sin(yaw) * 0.03,
          0.32,
          position.z + signOffsetZ + Math.cos(yaw) * 0.03,
          yaw,
          1,
          1,
          1,
        );
        const labelYaw = Math.atan2(playerPosition.x - position.x, playerPosition.z - position.z);
        this.writeMatrix(this.nameplates, index, position.x, 1.03, position.z, labelYaw, 1, 1, 1);
        this.writeMatrix(this.speechBubbles, index, position.x, 1.34, position.z, labelYaw, 1, 1, 1);
      } else if (inRange && recruited) {
        const labelYaw = Math.atan2(playerPosition.x - position.x, playerPosition.z - position.z);
        this.writeMatrix(this.nameplates, index, position.x, 1.03, position.z, labelYaw, 1, 1, 1);
        this.hideInstance(this.speechBubbles, index);
        this.hideInstance(this.mats, index);
        this.hideInstance(this.cups, index);
        this.hideInstance(this.boards, index);
        this.hideInstance(this.signs, index);
      } else {
        this.hideInstance(this.mats, index);
        this.hideInstance(this.cups, index);
        this.hideInstance(this.boards, index);
        this.hideInstance(this.signs, index);
        this.hideInstance(this.nameplates, index);
        this.hideInstance(this.speechBubbles, index);
      }

      for (let fly = 0; fly < FLY_COUNT; fly++) {
        const instance = index * FLY_COUNT + fly;
        if (!inRange) {
          this.hideInstance(this.flies, instance);
          continue;
        }
        const angle = elapsed * 2.8 + index * 1.47 + fly * (Math.PI * 2 / FLY_COUNT);
        this.writeMatrix(
          this.flies,
          instance,
          position.x + Math.cos(angle) * 0.2,
          position.y + 0.61 + Math.sin(angle * 1.7) * 0.07,
          position.z + Math.sin(angle) * 0.18,
          0,
          1,
          1,
          1,
        );
      }
    }

    for (const mesh of [
      this.mats,
      this.cups,
      this.boards,
      this.signs,
      this.nameplates,
      this.speechBubbles,
      this.bodies,
      this.flies,
    ]) {
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  private writeMatrix(
    mesh: THREE.InstancedMesh,
    index: number,
    x: number,
    y: number,
    z: number,
    yaw: number,
    scaleX: number,
    scaleY: number,
    scaleZ: number,
    pitch = 0,
    roll = 0,
  ): void {
    this.dummy.position.set(x, y, z);
    this.dummy.rotation.set(pitch, yaw, roll);
    this.dummy.scale.set(scaleX, scaleY, scaleZ);
    this.dummy.updateMatrix();
    mesh.setMatrixAt(index, this.dummy.matrix);
  }

  private hideInstance(mesh: THREE.InstancedMesh, index: number): void {
    this.writeMatrix(mesh, index, 0, -1000, 0, 0, 0, 0, 0);
  }
}
