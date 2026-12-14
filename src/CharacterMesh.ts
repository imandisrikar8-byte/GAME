import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { gremlinGeometry, gremlinMaterial } from './GremlinAssets';
import type { Vehicle } from './Vehicle';

export type CharacterLook = {
  outfit: number;
  accent: number;
  pants?: number;
  nameplate?: 'crew' | 'vip';
  sunglasses?: boolean;
  trenchCoat?: boolean;
  signaturePose?: boolean;
  scale?: number;
  partyDress?: boolean;
  swimwear?: boolean;
  speechBubble?: string;
  gremlinMonster?: boolean;
};

const shared = {
  torsoGeometry: new THREE.BoxGeometry(0.78, 0.78, 0.42),
  jacketGeometry: new THREE.BoxGeometry(0.2, 0.58, 0.25),
  legGeometry: new THREE.BoxGeometry(0.27, 0.67, 0.3),
  shortsGeometry: new THREE.BoxGeometry(0.64, 0.36, 0.34),
  calfGeometry: new THREE.BoxGeometry(0.22, 0.38, 0.22),
  bareArmGeometry: new THREE.BoxGeometry(0.2, 0.48, 0.2),
  shoeGeometry: new THREE.BoxGeometry(0.3, 0.15, 0.41),
  headGeometry: new THREE.SphereGeometry(0.255, 10, 8),
  hairGeometry: new THREE.SphereGeometry(0.265, 10, 7, 0, Math.PI * 2, 0, Math.PI * 0.48),
  handGeometry: new THREE.SphereGeometry(0.095, 7, 6),
  panelGeometry: new THREE.BoxGeometry(0.13, 0.58, 0.035),
  lapelGeometry: new THREE.BoxGeometry(0.12, 0.52, 0.035),
  glassesGeometry: new THREE.BoxGeometry(0.16, 0.09, 0.035),
  chainGeometry: new THREE.TorusGeometry(0.16, 0.018, 5, 18),
  dressGeometry: new THREE.CylinderGeometry(0.29, 0.54, 0.72, 12),
  dressBandGeometry: new THREE.TorusGeometry(0.36, 0.045, 5, 18),
  sparkleGeometry: new THREE.OctahedronGeometry(0.075, 0),
  earringGeometry: new THREE.SphereGeometry(0.045, 7, 6),
  hairAccessoryGeometry: new THREE.SphereGeometry(0.12, 8, 6),
  hitFlashGeometry: new THREE.SphereGeometry(0.54, 8, 6),
  skin: new THREE.MeshLambertMaterial({ color: 0xd5a181 }),
  hair: new THREE.MeshLambertMaterial({ color: 0x272a30 }),
  glasses: new THREE.MeshLambertMaterial({ color: 0x151d27 }),
  pants: new THREE.MeshLambertMaterial({ color: 0x273342 }),
  shoes: new THREE.MeshLambertMaterial({ color: 0xe9e9df }),
  gold: new THREE.MeshLambertMaterial({ color: 0xffd26b, emissive: 0x8c5412, emissiveIntensity: 0.48 }),
  partySparkle: new THREE.MeshLambertMaterial({
    color: 0xffe6f4,
    emissive: 0xff45b3,
    emissiveIntensity: 1.25,
  }),
  materialCache: new Map<number, THREE.MeshLambertMaterial>(),
  lowDetailMaterial: new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }),
  lowDetailGeometryCache: new Map<string, THREE.BufferGeometry>(),
};

function getLowDetailGeometry(
  outfit: THREE.MeshLambertMaterial,
  pants: THREE.MeshLambertMaterial,
  swimwear = false,
): THREE.BufferGeometry {
  const key = `${outfit.color.getHex()}:${pants.color.getHex()}:${swimwear ? 1 : 0}`;
  const cached = shared.lowDetailGeometryCache.get(key);
  if (cached) return cached;

  const parts: THREE.BufferGeometry[] = [];
  const addPart = (source: THREE.BufferGeometry, color: THREE.Color, x: number, y: number, z: number): void => {
    const geometry = source.clone();
    geometry.translate(x, y, z);
    const vertexColor = new Float32Array(geometry.getAttribute('position').count * 3);
    for (let vertex = 0; vertex < vertexColor.length / 3; vertex++) {
      vertexColor[vertex * 3] = color.r;
      vertexColor[vertex * 3 + 1] = color.g;
      vertexColor[vertex * 3 + 2] = color.b;
    }
    geometry.setAttribute('color', new THREE.BufferAttribute(vertexColor, 3));
    parts.push(geometry);
  };

  addPart(shared.torsoGeometry, outfit.color, 0, 1.15, 0);
  addPart(shared.headGeometry, shared.skin.color, 0, 1.84, 0);
  if (swimwear) addPart(shared.shortsGeometry, pants.color, 0, 0.63, 0);
  for (const side of [-1, 1]) {
    addPart(swimwear ? shared.bareArmGeometry : shared.jacketGeometry,
      swimwear ? shared.skin.color : outfit.color, side * 0.47, 1.15, 0);
    if (swimwear) addPart(shared.calfGeometry, shared.skin.color, side * 0.2, 0.28, 0);
    else addPart(shared.legGeometry, pants.color, side * 0.2, 0.47, 0);
  }

  const geometry = mergeGeometries(parts, false);
  if (!geometry) throw new Error('Unable to build a low-detail pedestrian mesh.');
  geometry.computeBoundingSphere();
  for (const part of parts) part.dispose();
  shared.lowDetailGeometryCache.set(key, geometry);
  return geometry;
}

export class CharacterMesh {
  readonly root = new THREE.Group();
  readonly name: string;
  private readonly detailedBody = new THREE.Group();
  private readonly lowDetailBody = new THREE.Group();
  private readonly arms: THREE.Group[] = [];
  private readonly legs: THREE.Group[] = [];
  private readonly lowDetailArms: THREE.Group[] = [];
  private readonly lowDetailLegs: THREE.Group[] = [];
  private readonly nameplate: THREE.Sprite | null;
  private readonly signaturePose: boolean;
  private readonly gremlinMonster: boolean;
  private readonly baseScale: number;
  private readonly speechBubble: THREE.Sprite | null;
  private hitFlashMesh: THREE.Mesh | null = null;
  private hitFlashMaterial: THREE.MeshBasicMaterial | null = null;
  private hitFlashTimer = 0;
  private groundY = 0;
  private walkTime = 0;
  private celebrationTimer = 0;
  private boarded = false;

  constructor(
    scene: THREE.Scene,
    name: string,
    look: CharacterLook,
    position: THREE.Vector3,
  ) {
    this.name = name;
    this.signaturePose = look.signaturePose ?? false;
    this.gremlinMonster = look.gremlinMonster ?? false;
    this.baseScale = look.scale ?? 1;
    this.groundY = position.y;
    const outfit = this.getMaterial(look.outfit);
    const accent = this.getMaterial(look.accent);
    const pants = look.pants === undefined ? shared.pants : this.getMaterial(look.pants);
    this.root.position.copy(position);
    this.root.scale.setScalar(this.baseScale);
    this.buildBody(outfit, accent, pants, look);
    for (const child of this.root.children.slice()) this.detailedBody.add(child);
    this.root.add(this.detailedBody);
    if (!this.gremlinMonster) {
      this.createLowDetailBody(outfit, pants, look.swimwear ?? false);
      this.root.add(this.lowDetailBody);
      this.lowDetailBody.visible = false;
    }
    this.nameplate = look.nameplate ? this.createNameplate(name, look.nameplate) : null;
    if (this.nameplate) {
      this.nameplate.position.set(0, 2.42, 0);
      this.root.add(this.nameplate);
    }
    this.speechBubble = look.speechBubble ? this.createSpeechBubble(look.speechBubble) : null;
    if (this.speechBubble) {
      this.speechBubble.position.set(0, 3.12, 0);
      this.root.add(this.speechBubble);
    }
    scene.add(this.root);
  }

  get isBoarded(): boolean {
    return this.boarded;
  }

  update(deltaTime: number, movementSpeed: number, waving = false, panicking = false, dancing = false): void {
    if (this.boarded) return;
    const dt = Math.min(deltaTime, 0.12);
    this.hitFlashTimer = Math.max(0, this.hitFlashTimer - dt);
    if (this.hitFlashMesh && this.hitFlashMaterial) {
      this.hitFlashMesh.visible = this.hitFlashTimer > 0 && Math.floor(this.hitFlashTimer * 32) % 2 === 0;
      this.hitFlashMaterial.opacity = 0.25 + Math.min(0.45, this.hitFlashTimer * 1.8);
    }
    if (this.gremlinMonster) {
      this.walkTime += dt * (movementSpeed > 0.15 ? 7 + movementSpeed * 1.2 : 1.7);
      this.celebrationTimer = Math.max(0, this.celebrationTimer - dt);
      const progress = 1 - this.celebrationTimer / 1.15;
      this.root.rotation.x = this.celebrationTimer > 0
        ? Math.sin(Math.min(1, progress * 3) * Math.PI * 0.5) * 1.3
        : 0;
      this.root.rotation.z = this.celebrationTimer > 0.3
        ? Math.sin(this.walkTime * 15) * 0.18
        : 0;
      this.root.position.y = this.groundY + (this.celebrationTimer > 0
        ? 0.04 + Math.sin(this.walkTime * 20) * 0.025
        : Math.sin(this.walkTime) * 0.008);
      return;
    }
    const moving = movementSpeed > 0.15;
    this.walkTime += dt * (moving ? 7 + movementSpeed * 1.2 : 1.7);
    const swing = moving ? Math.sin(this.walkTime) * Math.min(0.9, movementSpeed * 0.16) : 0;
    this.legs[0].rotation.x = -swing;
    this.legs[1].rotation.x = swing;

    if (dancing) {
      const beat = this.walkTime * 2.7;
      this.arms[0].rotation.z = 0.72 + Math.sin(beat) * 0.62;
      this.arms[1].rotation.z = -0.72 - Math.sin(beat + 0.8) * 0.62;
      this.arms[0].rotation.x = Math.sin(beat + 1.2) * 0.34;
      this.arms[1].rotation.x = Math.sin(beat) * 0.34;
      this.legs[0].rotation.x = Math.sin(beat) * 0.2;
      this.legs[1].rotation.x = -Math.sin(beat) * 0.2;
    } else if (panicking) {
      this.arms[0].rotation.z = 0.62;
      this.arms[1].rotation.z = -0.62;
      this.arms[0].rotation.x = -0.5;
      this.arms[1].rotation.x = 0.5;
    } else if (waving) {
      this.arms[0].rotation.z = 2.15 + Math.sin(this.walkTime * 2) * 0.24;
      this.arms[0].rotation.x = Math.sin(this.walkTime * 3) * 0.25;
      this.arms[1].rotation.z = 0;
      this.arms[1].rotation.x = -swing;
    } else if (this.signaturePose) {
      this.arms[0].rotation.z = -0.34;
      this.arms[0].rotation.x = -0.12 + Math.sin(this.walkTime * 0.7) * 0.04;
      this.arms[1].rotation.z = 0.12;
      this.arms[1].rotation.x = 0.08;
    } else {
      this.arms[0].rotation.z = 0;
      this.arms[1].rotation.z = 0;
      this.arms[0].rotation.x = swing;
      this.arms[1].rotation.x = -swing;
    }
    for (let i = 0; i < this.lowDetailArms.length; i++) {
      this.lowDetailArms[i].rotation.copy(this.arms[i].rotation);
      this.lowDetailLegs[i].rotation.copy(this.legs[i].rotation);
    }

    this.root.position.y = this.groundY + (dancing
      ? Math.abs(Math.sin(this.walkTime * 2.7)) * 0.055
      : moving
        ? Math.abs(Math.sin(this.walkTime * 2)) * 0.025
        : Math.sin(this.walkTime) * 0.008);
  }

  setGroundY(y: number): void {
    this.groundY = y;
    this.root.position.y = y;
  }

  setLowDetail(enabled: boolean): void {
    if (this.gremlinMonster) return;
    if (this.lowDetailBody.visible === enabled) return;
    this.lowDetailBody.visible = enabled;
    this.detailedBody.visible = !enabled;
  }

  flashOnHit(): void {
    if (!this.hitFlashMesh) {
      this.hitFlashMaterial = new THREE.MeshBasicMaterial({
        color: 0xfff3d9,
        transparent: true,
        opacity: 0.65,
        depthWrite: false,
        toneMapped: false,
      });
      this.hitFlashMesh = new THREE.Mesh(shared.hitFlashGeometry, this.hitFlashMaterial);
      this.hitFlashMesh.position.y = 1.15;
      this.hitFlashMesh.scale.set(0.88, 1.25, 0.8);
      this.hitFlashMesh.visible = false;
      this.root.add(this.hitFlashMesh);
    }
    this.hitFlashTimer = 0.28;
    this.hitFlashMesh.visible = true;
  }

  celebrate(): void {
    if (this.gremlinMonster) this.celebrationTimer = 1.15;
  }

  setNameplateVisible(visible: boolean): void {
    if (this.nameplate) this.nameplate.visible = visible;
  }

  board(vehicle: Vehicle, seatIndex: number): boolean {
    if (this.boarded || !vehicle.attachPassenger(this.root, seatIndex)) return false;
    this.boarded = true;
    this.setLowDetail(false);
    this.root.visible = true;
    this.root.scale.setScalar(0.4);
    for (const arm of this.arms) arm.rotation.set(1.05, 0, 0);
    for (const leg of this.legs) leg.rotation.set(0.85, 0, 0);
    this.setNameplateVisible(false);
    return true;
  }

  unboard(scene: THREE.Scene, position: THREE.Vector3, yaw: number): void {
    if (!this.boarded) return;
    scene.attach(this.root);
    this.root.position.copy(position);
    this.root.rotation.set(0, yaw, 0);
    this.root.scale.setScalar(this.baseScale);
    this.setLowDetail(false);
    this.root.visible = true;
    for (const arm of this.arms) arm.rotation.set(0, 0, 0);
    for (const leg of this.legs) leg.rotation.set(0, 0, 0);
    this.root.position.y = 0;
    this.groundY = 0;
    this.boarded = false;
    this.setNameplateVisible(true);
  }

  private createLowDetailBody(outfit: THREE.MeshLambertMaterial, pants: THREE.MeshLambertMaterial, swimwear: boolean): void {
    const body = new THREE.Mesh(getLowDetailGeometry(outfit, pants, swimwear), shared.lowDetailMaterial);
    this.lowDetailBody.add(body);
  }

  private buildBody(
    outfit: THREE.MeshLambertMaterial,
    accent: THREE.MeshLambertMaterial,
    pants: THREE.MeshLambertMaterial,
    look: CharacterLook,
  ): void {
    if (look.gremlinMonster) {
      this.root.add(new THREE.Mesh(gremlinGeometry, gremlinMaterial));
      return;
    }

    const torso = new THREE.Mesh(shared.torsoGeometry, outfit);
    torso.position.y = look.swimwear ? 1.24 : 1.15;
    torso.scale.set(
      look.trenchCoat ? 1.08 : look.swimwear ? 0.94 : 1,
      look.trenchCoat ? 1.16 : look.swimwear ? 0.78 : 1,
      look.swimwear ? 0.9 : 1.08,
    );
    torso.castShadow = false;
    this.root.add(torso);

    if (look.partyDress) {
      const skirt = new THREE.Mesh(shared.dressGeometry, outfit);
      skirt.position.set(0, 0.79, 0);
      skirt.castShadow = false;
      this.root.add(skirt);

      const waistBand = new THREE.Mesh(shared.dressBandGeometry, accent);
      waistBand.position.set(0, 1.08, 0);
      waistBand.rotation.x = Math.PI / 2;
      waistBand.scale.set(1, 0.9, 1);
      this.root.add(waistBand);

      for (const [x, y] of [[-0.18, 0.72], [0.17, 0.91], [0, 0.56]] as const) {
        const sparkle = new THREE.Mesh(shared.sparkleGeometry, shared.partySparkle);
        sparkle.position.set(x, y, -0.43);
        sparkle.scale.setScalar(y === 0.56 ? 0.8 : 1);
        this.root.add(sparkle);
      }

      for (const side of [-1, 1]) {
        const bun = new THREE.Mesh(shared.hairAccessoryGeometry, shared.hair);
        bun.position.set(side * 0.19, 2.01, 0.01);
        this.root.add(bun);
        const earring = new THREE.Mesh(shared.earringGeometry, shared.partySparkle);
        earring.position.set(side * 0.245, 1.72, -0.04);
        this.root.add(earring);
      }

      const hairClip = new THREE.Mesh(shared.sparkleGeometry, shared.gold);
      hairClip.position.set(0.08, 2.13, -0.17);
      hairClip.scale.setScalar(0.78);
      this.root.add(hairClip);
    }

    const shirt = new THREE.Mesh(shared.panelGeometry, accent);
    shirt.position.set(0, 1.16, -0.232);
    this.root.add(shirt);

    const neck = new THREE.Mesh(shared.handGeometry, shared.skin);
    neck.scale.set(1.05, 1.2, 1.05);
    neck.position.y = 1.59;
    this.root.add(neck);
    const head = new THREE.Mesh(shared.headGeometry, shared.skin);
    head.position.y = 1.84;
    head.castShadow = false;
    this.root.add(head);
    const hair = new THREE.Mesh(shared.hairGeometry, shared.hair);
    hair.position.set(0, 1.92, 0.015);
    this.root.add(hair);

    for (const side of [-1, 1]) {
      const arm = new THREE.Group();
      arm.position.set(side * 0.47, 1.44, 0);
      const sleeve = new THREE.Mesh(
        look.swimwear ? shared.bareArmGeometry : shared.jacketGeometry,
        look.swimwear ? shared.skin : outfit,
      );
      sleeve.position.y = -0.29;
      const hand = new THREE.Mesh(shared.handGeometry, shared.skin);
      hand.position.y = -0.65;
      arm.add(sleeve, hand);
      this.root.add(arm);
      this.arms.push(arm);
    }

    for (const side of [-1, 1]) {
      const leg = new THREE.Group();
      leg.position.set(side * 0.2, 0.78, 0);
      const trouser = new THREE.Mesh(
        look.swimwear ? shared.calfGeometry : shared.legGeometry,
        look.swimwear ? shared.skin : pants,
      );
      trouser.position.y = look.swimwear ? -0.5 : -0.31;
      const shoe = new THREE.Mesh(shared.shoeGeometry, shared.shoes);
      shoe.position.set(0, -0.67, -0.08);
      leg.add(trouser, shoe);
      this.root.add(leg);
      this.legs.push(leg);
    }
    if (look.swimwear) {
      const shorts = new THREE.Mesh(shared.shortsGeometry, pants);
      shorts.position.y = 0.63;
      shorts.castShadow = false;
      this.root.add(shorts);
    }

    if (look.sunglasses) this.addSunglasses();
    if (look.trenchCoat) this.addTrenchDetails();
  }

  private addSunglasses(): void {
    const glasses = new THREE.InstancedMesh(shared.glassesGeometry, shared.glasses, 2);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < 2; i++) {
      dummy.position.set(i === 0 ? -0.095 : 0.095, 1.86, -0.245);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      glasses.setMatrixAt(i, dummy.matrix);
    }
    glasses.instanceMatrix.needsUpdate = true;
    this.root.add(glasses);
  }

  private addTrenchDetails(): void {
    for (const side of [-1, 1]) {
      const lapel = new THREE.Mesh(shared.lapelGeometry, shared.gold);
      lapel.position.set(side * 0.13, 1.38, -0.24);
      lapel.rotation.z = side * -0.17;
      this.root.add(lapel);
    }
    const chain = new THREE.Mesh(shared.chainGeometry, shared.gold);
    chain.position.set(0, 1.57, -0.218);
    chain.rotation.x = Math.PI / 2;
    chain.scale.set(0.78, 0.52, 0.72);
    this.root.add(chain);
  }

  private createNameplate(name: string, style: 'crew' | 'vip'): THREE.Sprite {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 144;
    const context = canvas.getContext('2d');
    if (!context) throw new Error(`Unable to create the ${name} nameplate.`);

    if (style === 'vip') {
      context.shadowColor = '#ffc846';
      context.shadowBlur = 22;
      context.fillStyle = 'rgba(27, 22, 12, 0.93)';
      context.beginPath();
      context.roundRect(16, 12, 480, 120, 35);
      context.fill();
      context.shadowBlur = 0;
      context.strokeStyle = '#ffd66e';
      context.lineWidth = 5;
      context.stroke();
      context.fillStyle = '#ffe29a';
    } else {
      context.fillStyle = 'rgba(17, 40, 58, 0.84)';
      context.beginPath();
      context.roundRect(16, 12, 480, 120, 35);
      context.fill();
      context.strokeStyle = '#7ce5dc';
      context.lineWidth = 4;
      context.stroke();
      context.fillStyle = '#f5ffff';
    }
    context.font = '800 66px Arial, sans-serif';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(name.toUpperCase(), 256, 74, 448);

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
      map: texture,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      toneMapped: style !== 'vip',
    }));
    sprite.scale.set(style === 'vip' ? 1.8 : 1.65, 0.48, 1);
    return sprite;
  }

  private createSpeechBubble(text: string): THREE.Sprite {
    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = 192;
    const context = canvas.getContext('2d');
    if (!context) throw new Error(`Unable to create the ${this.name} speech bubble.`);
    context.shadowColor = '#ff4ab8';
    context.shadowBlur = 24;
    context.fillStyle = 'rgba(42, 12, 39, 0.94)';
    context.beginPath();
    context.roundRect(16, 12, 992, 164, 40);
    context.fill();
    context.shadowBlur = 0;
    context.strokeStyle = '#ff79c8';
    context.lineWidth = 6;
    context.stroke();
    context.font = '800 56px Arial, sans-serif';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillStyle = '#fff2fa';
    context.fillText(text, 512, 96, 940);

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
      map: texture,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    }));
    sprite.scale.set(3.35, 0.64, 1);
    return sprite;
  }

  private getMaterial(color: number): THREE.MeshLambertMaterial {
    let material = shared.materialCache.get(color);
    if (!material) {
      material = new THREE.MeshLambertMaterial({ color });
      shared.materialCache.set(color, material);
    }
    return material;
  }
}
