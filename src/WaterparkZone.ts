import * as THREE from 'three';
import {
  WATERPARK_CENTER_X,
  WATERPARK_CENTER_Z,
  WATERPARK_HALF_EXTENT,
} from './WaterparkLayout';
import { Player } from './Player';
import { World } from './World';

type RidePath = {
  name: string;
  curve: THREE.CatmullRomCurve3;
  entry: THREE.Vector3;
  duration: number;
  frames?: RideFrames;
};

type RideFrames = {
  tangents: THREE.Vector3[];
  normals: THREE.Vector3[];
  binormals: THREE.Vector3[];
};

type ActiveRide = {
  path: RidePath;
  progress: number;
  lazyRiver: boolean;
};

export type WaterparkInteractionPrompt = {
  action: string;
  name: string;
};

const SLIDE_DURATION = 7.5;
const RIVER_LAP_DURATION = 42;
const ARCADE_CHALLENGE_DURATION = 8;
const SLIDE_SEGMENTS = 160;
const SLIDE_RING_COUNT = 18;

function createNeonSignTexture(title: string, subtitle: string, color: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 256;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Unable to create waterpark sign texture');
  const background = context.createLinearGradient(0, 0, canvas.width, canvas.height);
  background.addColorStop(0, '#071728');
  background.addColorStop(0.55, '#102440');
  background.addColorStop(1, '#281237');
  context.fillStyle = background;
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.strokeStyle = color;
  context.lineWidth = 12;
  context.strokeRect(12, 12, canvas.width - 24, canvas.height - 24);
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.font = 'bold 82px Arial, sans-serif';
  context.shadowColor = color;
  context.shadowBlur = 24;
  context.fillStyle = '#ffffff';
  context.fillText(title, canvas.width / 2, 112, 950);
  context.shadowBlur = 8;
  context.font = 'bold 30px Arial, sans-serif';
  context.fillStyle = color;
  context.fillText(subtitle, canvas.width / 2, 204, 950);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export class WaterparkZone {
  readonly root = new THREE.Group();
  private readonly world: World;
  private readonly rideZone = new THREE.Group();
  private readonly arcadeZone = new THREE.Group();
  private readonly patioZone = new THREE.Group();
  private readonly perimeterZone = new THREE.Group();
  private readonly entranceZone = new THREE.Group();
  private readonly amenitiesZone = new THREE.Group();
  private readonly perimeterSegments: Array<{ group: THREE.Group; x: number; z: number }> = [];
  private readonly boxGeometry = new THREE.BoxGeometry(1, 1, 1);
  private readonly groundMaterial = new THREE.MeshLambertMaterial({ color: 0xe9d2a0 });
  private readonly boardwalkMaterial = new THREE.MeshLambertMaterial({ color: 0x805b49 });
  private readonly plankMaterial = new THREE.MeshLambertMaterial({ color: 0xb8875d });
  private readonly trimMaterial = new THREE.MeshLambertMaterial({ color: 0xf2eee1 });
  private readonly darkMaterial = new THREE.MeshLambertMaterial({ color: 0x18283c });
  private readonly steelMaterial = new THREE.MeshLambertMaterial({ color: 0x71879a });
  private readonly wallMaterial = new THREE.MeshLambertMaterial({ color: 0x566879 });
  private readonly palmTrunkMaterial = new THREE.MeshLambertMaterial({ color: 0x8d6140 });
  private readonly palmLeafMaterial = new THREE.MeshLambertMaterial({ color: 0x368a68 });
  private readonly planterMaterial = new THREE.MeshLambertMaterial({ color: 0x736b65 });
  private readonly loungerMaterial = new THREE.MeshLambertMaterial({ color: 0x38b8cf });
  private readonly shadeMaterial = new THREE.MeshLambertMaterial({ color: 0xf6e8cd });
  private readonly lockerMaterial = new THREE.MeshLambertMaterial({ color: 0x7d91a7 });
  private readonly entranceSignMaterial = new THREE.MeshBasicMaterial({
    map: createNeonSignTexture("LET US GO DIVEEE'", 'NEON CITY WATERPARK  ·  TICKETS HERE', '#44eaff'),
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  private readonly arcadeSignMaterial = new THREE.MeshBasicMaterial({
    map: createNeonSignTexture('NEON ARCADE', 'PLAY  ·  WIN  ·  REPEAT', '#ff56d7'),
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  private readonly palmTrunkGeometry = new THREE.CylinderGeometry(0.34, 0.48, 1, 7);
  private readonly palmLeafGeometry = new THREE.ConeGeometry(0.42, 3.8, 6);
  private readonly slideRingGeometry = new THREE.TorusGeometry(1, 0.045, 5, 16);
  private readonly slideRingAxis = new THREE.Vector3(0, 0, 1);
  private readonly frameMatrix = new THREE.Matrix4();
  private readonly slideWaterMaterial = new THREE.MeshLambertMaterial({
    color: 0x8cf5ff,
    emissive: 0x20bbdc,
    emissiveIntensity: 0.36,
    transparent: true,
    opacity: 0.78,
    side: THREE.DoubleSide,
  });
  private readonly pinkMaterial = new THREE.MeshLambertMaterial({
    color: 0xff61c5,
    emissive: 0xe32a9f,
    emissiveIntensity: 0.72,
  });
  private readonly cyanMaterial = new THREE.MeshLambertMaterial({
    color: 0x61e8f4,
    emissive: 0x19bddd,
    emissiveIntensity: 0.65,
  });
  private readonly yellowMaterial = new THREE.MeshLambertMaterial({
    color: 0xffdc78,
    emissive: 0xeaa83d,
    emissiveIntensity: 0.45,
  });
  private readonly slideMaterials = [
    new THREE.MeshLambertMaterial({ color: 0xff58c1, emissive: 0xe523a2, emissiveIntensity: 0.48, side: THREE.DoubleSide }),
    new THREE.MeshLambertMaterial({ color: 0x43d7f0, emissive: 0x169ab8, emissiveIntensity: 0.4, side: THREE.DoubleSide }),
    new THREE.MeshLambertMaterial({ color: 0xffc64d, emissive: 0xe58a22, emissiveIntensity: 0.35, side: THREE.DoubleSide }),
  ];
  private readonly waterMaterial = new THREE.MeshLambertMaterial({
    color: 0x39bfdd,
    emissive: 0x087895,
    emissiveIntensity: 0.18,
    transparent: true,
    opacity: 0.88,
    side: THREE.DoubleSide,
  });
  private readonly riverMaterial = new THREE.MeshLambertMaterial({
    color: 0x42c8e0,
    emissive: 0x087f9d,
    emissiveIntensity: 0.28,
    transparent: true,
    opacity: 0.88,
  });
  private readonly foamMaterial = new THREE.MeshBasicMaterial({
    color: 0xd9ffff,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
  });
  private readonly arcadeScreenMaterial = new THREE.MeshBasicMaterial({
    color: 0x63efff,
    toneMapped: false,
  });
  private readonly waveGeometry: THREE.PlaneGeometry;
  private readonly wavePool: THREE.Mesh;
  private readonly waveFoam: THREE.Mesh[] = [];
  private readonly slidePaths: RidePath[] = [];
  private readonly riverPath: RidePath;
  private readonly ridePosition = new THREE.Vector3();
  private readonly rideTangent = new THREE.Vector3();
  private readonly cameraUp = new THREE.Vector3();
  private readonly waterStripDown = new THREE.Vector3();
  private readonly waterStripSide = new THREE.Vector3();
  private readonly nearestPoint = new THREE.Vector3();
  private readonly worldPosition = new THREE.Vector3();
  private readonly dummy = new THREE.Object3D();
  private activeRide: ActiveRide | null = null;
  private rootCullDistance = 350;
  private subZoneCullDistance = 150;
  private waveElapsed = 0;
  private animationTime = 0;
  private arcadeChallengeRemaining = 0;
  private arcadeChallengeElapsed = 0;
  private arcadeScore = 0;
  private arcadeHighScore = 0;
  private arcadeMessage = '';
  private arcadeMessageRemaining = 0;

  constructor(world: World) {
    this.world = world;
    this.root.position.set(WATERPARK_CENTER_X, 0, WATERPARK_CENTER_Z);

    const footprint = new THREE.Mesh(
      new THREE.BoxGeometry(WATERPARK_HALF_EXTENT * 2, 0.2, WATERPARK_HALF_EXTENT * 2),
      this.groundMaterial,
    );
    footprint.position.y = 0.04;
    footprint.receiveShadow = true;
    this.root.add(footprint);
    this.buildBoardwalks();
    this.buildPerimeter();
    this.buildEntrance();

    this.waveGeometry = new THREE.PlaneGeometry(72, 42, 28, 18);
    this.waveGeometry.rotateX(-Math.PI / 2);
    this.wavePool = new THREE.Mesh(this.waveGeometry, this.waterMaterial);
    this.wavePool.position.set(0, 0.58, -98);
    this.wavePool.frustumCulled = false;

    this.riverPath = this.createRiverPath();
    this.buildAmenities();
    this.buildRideZone();
    this.buildArcadeWing();
    this.buildPatioDeck();
    this.buildAmenityClusters();
    this.root.add(
      this.rideZone,
      this.arcadeZone,
      this.patioZone,
      this.perimeterZone,
      this.entranceZone,
      this.amenitiesZone,
    );
    this.world.scene.add(this.root);
  }

  get isRiding(): boolean {
    return this.activeRide !== null;
  }

  get isArcadeChallengeActive(): boolean {
    return this.arcadeChallengeRemaining > 0;
  }

  get rideLabel(): string | null {
    return this.activeRide?.path.name ?? null;
  }

  getSlideCameraPose(position: THREE.Vector3, target: THREE.Vector3, up: THREE.Vector3): boolean {
    const ride = this.activeRide;
    const frames = ride?.path.frames;
    if (!ride || ride.lazyRiver || !frames) return false;
    const progress = THREE.MathUtils.clamp(ride.progress, 0, 1);
    ride.path.curve.getPointAt(progress, this.ridePosition);
    ride.path.curve.getTangentAt(progress, this.rideTangent);
    const framePosition = progress * (frames.normals.length - 1);
    const lowerFrame = Math.floor(framePosition);
    const upperFrame = Math.min(lowerFrame + 1, frames.normals.length - 1);
    this.cameraUp.copy(frames.normals[lowerFrame])
      .lerp(frames.normals[upperFrame], framePosition - lowerFrame)
      .normalize();
    position.set(
      this.ridePosition.x + WATERPARK_CENTER_X,
      this.ridePosition.y,
      this.ridePosition.z + WATERPARK_CENTER_Z,
    );
    target.copy(position).add(this.rideTangent);
    up.copy(this.cameraUp);
    return true;
  }

  get arcadeHudText(): string {
    if (this.isArcadeChallengeActive) {
      return `ARCADE RUN · ${this.arcadeScore} PTS · ${this.arcadeChallengeRemaining.toFixed(1)}s · SPACE TO SCORE`;
    }
    return this.arcadeMessage;
  }

  getInteractionPrompt(position: THREE.Vector3, driving: boolean): WaterparkInteractionPrompt | null {
    if (driving) return null;
    if (this.activeRide) return { action: 'EXIT RIDE', name: this.activeRide.path.name };
    if (this.isArcadeChallengeActive) return { action: 'END ARCADE RUN', name: 'NEON ARCADE' };

    const localX = position.x - WATERPARK_CENTER_X;
    const localZ = position.z - WATERPARK_CENTER_Z;
    for (const slide of this.slidePaths) {
      if (this.isNear(localX, localZ, slide.entry, 3.4)) {
        return { action: `RIDE ${slide.name}`, name: 'SLIDE TOWER' };
      }
    }
    if (this.isNear(localX, localZ, this.riverPath.entry, 3.7)) {
      return { action: 'FLOAT LAZY RIVER', name: 'LAZY RIVER' };
    }
    if (this.isNear(localX, localZ, new THREE.Vector3(-76, 0, 34), 5.2)) {
      return { action: 'PLAY ARCADE', name: 'NEON ARCADE' };
    }
    if (this.isNear(localX, localZ, new THREE.Vector3(76, 0, 51), 5.5)) {
      return { action: 'REST & REFUEL', name: 'SUNSET PATIO' };
    }
    return null;
  }

  handleKey(code: string, player: Player, position: THREE.Vector3, driving: boolean): boolean {
    if (this.activeRide) {
      if (code !== 'KeyE') return false;
      this.exitRide(player);
      return true;
    }
    if (this.isArcadeChallengeActive) {
      if (code === 'Space') {
        this.arcadeScore += Math.sin(this.arcadeChallengeElapsed * 3.2) > 0.45 ? 250 : 100;
        return true;
      }
      if (code === 'KeyE' || code === 'Escape') {
        this.finishArcadeChallenge();
        return true;
      }
      return true;
    }
    if (code !== 'KeyE' || driving || player.isDriving) return false;

    const prompt = this.getInteractionPrompt(position, false);
    if (!prompt) return false;
    if (prompt.action.startsWith('RIDE ')) {
      const slide = this.slidePaths.find((path) => `RIDE ${path.name}` === prompt.action);
      if (slide) this.beginRide(slide, player, false);
    } else if (prompt.action === 'FLOAT LAZY RIVER') {
      this.beginRide(this.riverPath, player, true);
    } else if (prompt.action === 'PLAY ARCADE') {
      this.arcadeScore = 0;
      this.arcadeChallengeElapsed = 0;
      this.arcadeChallengeRemaining = ARCADE_CHALLENGE_DURATION;
      this.arcadeMessage = '';
    } else if (prompt.action === 'REST & REFUEL') {
      player.stamina = 100;
      player.rest();
      player.grantTurboKicks(18);
      this.arcadeMessage = 'PATIO PERK · FULL STAMINA + TURBO KICKS';
      this.arcadeMessageRemaining = 3.2;
    }
    return true;
  }

  setDistanceCulling(rootDistance: number, subZoneDistance = rootDistance * 0.43): void {
    this.rootCullDistance = Math.max(0, rootDistance);
    this.subZoneCullDistance = Math.max(0, subZoneDistance);
  }

  update(deltaTime: number, player: Player, playerPosition = player.position): void {
    const dt = Math.min(deltaTime, 0.05);
    const dx = playerPosition.x - WATERPARK_CENTER_X;
    const dz = playerPosition.z - WATERPARK_CENTER_Z;
    const distanceSq = dx * dx + dz * dz;
    const rideActive = this.activeRide !== null;
    const arcadeActive = this.isArcadeChallengeActive;
    this.arcadeMessageRemaining = Math.max(0, this.arcadeMessageRemaining - dt);
    if (this.arcadeMessageRemaining === 0 && !arcadeActive) this.arcadeMessage = '';
    this.root.visible = rideActive || arcadeActive || distanceSq <= this.rootCullDistance * this.rootCullDistance;
    if (!this.root.visible) return;

    const rideX = playerPosition.x - (WATERPARK_CENTER_X);
    const rideZ = playerPosition.z - (WATERPARK_CENTER_Z - 62);
    const arcadeX = playerPosition.x - (WATERPARK_CENTER_X - 76);
    const arcadeZ = playerPosition.z - (WATERPARK_CENTER_Z + 34);
    const patioX = playerPosition.x - (WATERPARK_CENTER_X + 76);
    const patioZ = playerPosition.z - (WATERPARK_CENTER_Z + 51);
    const cullSq = this.subZoneCullDistance * this.subZoneCullDistance;
    this.rideZone.visible = rideActive || rideX * rideX + rideZ * rideZ <= cullSq;
    this.arcadeZone.visible = arcadeActive || arcadeX * arcadeX + arcadeZ * arcadeZ <= cullSq;
    this.patioZone.visible = patioX * patioX + patioZ * patioZ <= cullSq;
    const entranceZ = playerPosition.z - (WATERPARK_CENTER_Z + 108);
    this.entranceZone.visible = dx * dx + entranceZ * entranceZ <= cullSq;
    this.amenitiesZone.visible = distanceSq <= cullSq;
    for (const segment of this.perimeterSegments) {
      const segmentX = playerPosition.x - (WATERPARK_CENTER_X + segment.x);
      const segmentZ = playerPosition.z - (WATERPARK_CENTER_Z + segment.z);
      segment.group.visible = segmentX * segmentX + segmentZ * segmentZ <= cullSq;
    }

    this.animationTime += dt;

    if (this.rideZone.visible) {
      this.updateWaves(dt);
      this.animateFoam();
    }
    if (this.arcadeZone.visible) {
      this.arcadeScreenMaterial.color.setHSL(
        (0.52 + Math.sin(this.animationTime * 0.23) * 0.13 + 1) % 1,
        0.9,
        0.62,
      );
    }
    if (this.activeRide) this.updateRide(dt, player);
    if (this.isArcadeChallengeActive) {
      this.arcadeChallengeElapsed += dt;
      this.arcadeChallengeRemaining = Math.max(0, this.arcadeChallengeRemaining - dt);
      if (this.arcadeChallengeRemaining === 0) this.finishArcadeChallenge();
    }
  }

  dispose(): void {
    this.world.scene.remove(this.root);
    this.waveGeometry.dispose();
    this.root.traverse((object) => {
      if (object instanceof THREE.Mesh && object.geometry !== this.boxGeometry) object.geometry.dispose();
    });
  }

  private buildBoardwalks(): void {
    const promenade = this.addBox(this.amenitiesZone, this.boardwalkMaterial, 0, 0.13, 9, 118, 0.24, 9);
    promenade.receiveShadow = true;
    this.addBox(this.amenitiesZone, this.boardwalkMaterial, 0, 0.13, 9, 9, 0.24, 94);
    this.addBox(this.amenitiesZone, this.boardwalkMaterial, -45, 0.13, 28, 55, 0.24, 8);
    this.addBox(this.amenitiesZone, this.boardwalkMaterial, 45, 0.13, 31, 55, 0.24, 8);
    this.addBox(this.amenitiesZone, this.boardwalkMaterial, 0, 0.13, -49, 9, 0.24, 24);
    this.addBox(this.amenitiesZone, this.boardwalkMaterial, -42, 0.13, 3, 8, 0.24, 49);
    this.addBox(this.amenitiesZone, this.boardwalkMaterial, 42, 0.13, 4, 8, 0.24, 49);
    this.addBox(this.amenitiesZone, this.trimMaterial, 0, 0.27, 9, 4, 0.04, 100);
    this.addBox(this.amenitiesZone, this.cyanMaterial, -18, 0.38, 8, 0.55, 0.08, 86);
    this.addBox(this.amenitiesZone, this.pinkMaterial, 18, 0.38, 8, 0.55, 0.08, 86);
  }

  private createSlideWaterGeometry(curve: THREE.CatmullRomCurve3, frames: RideFrames): THREE.BufferGeometry {
    const positions = new Float32Array((SLIDE_SEGMENTS + 1) * 6);
    const indices: number[] = [];
    for (let index = 0; index <= SLIDE_SEGMENTS; index++) {
      curve.getPointAt(index / SLIDE_SEGMENTS, this.ridePosition);
      const tangent = frames.tangents[index];
      this.waterStripDown.set(0, -1, 0).addScaledVector(tangent, tangent.y);
      if (this.waterStripDown.lengthSq() < 0.025) {
        this.waterStripDown.copy(frames.normals[index]).multiplyScalar(-1);
      }
      this.waterStripDown.normalize();
      this.waterStripSide.crossVectors(tangent, this.waterStripDown);
      if (this.waterStripSide.lengthSq() < 0.025) {
        this.waterStripSide.copy(frames.binormals[index]);
      } else {
        this.waterStripSide.normalize();
      }
      const offset = index * 6;
      const centerX = this.ridePosition.x + this.waterStripDown.x * 0.96;
      const centerY = this.ridePosition.y + this.waterStripDown.y * 0.96;
      const centerZ = this.ridePosition.z + this.waterStripDown.z * 0.96;
      positions[offset] = centerX - this.waterStripSide.x * 0.36;
      positions[offset + 1] = centerY - this.waterStripSide.y * 0.36;
      positions[offset + 2] = centerZ - this.waterStripSide.z * 0.36;
      positions[offset + 3] = centerX + this.waterStripSide.x * 0.36;
      positions[offset + 4] = centerY + this.waterStripSide.y * 0.36;
      positions[offset + 5] = centerZ + this.waterStripSide.z * 0.36;
      if (index < SLIDE_SEGMENTS) {
        const vertex = index * 2;
        indices.push(vertex, vertex + 1, vertex + 2, vertex + 1, vertex + 3, vertex + 2);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    return geometry;
  }

  private buildRideZone(): void {
    this.rideZone.add(this.wavePool);
    const poolDeck = this.addBox(this.rideZone, this.trimMaterial, 0, 0.19, -98, 80, 0.26, 48.6);
    poolDeck.receiveShadow = true;
    this.addBox(this.rideZone, this.waterMaterial, 0, 0.36, -98, 72, 0.08, 42);
    this.wavePool.position.set(0, 0.58, -98);

    const towerPositions = [
      { x: -30, z: -64, height: 23, color: this.pinkMaterial },
      { x: 0, z: -65, height: 31, color: this.cyanMaterial },
      { x: 30, z: -62, height: 25, color: this.yellowMaterial },
    ];
    const starts = [
      new THREE.Vector3(-30, 23, -64),
      new THREE.Vector3(0, 31, -65),
      new THREE.Vector3(30, 25, -62),
    ];

    towerPositions.forEach((tower, index) => {
      const column = new THREE.Mesh(
        new THREE.CylinderGeometry(1.05, 1.45, tower.height, 8),
        this.steelMaterial,
      );
      column.position.set(tower.x, tower.height / 2, tower.z);
      column.castShadow = true;
      this.rideZone.add(column);
      this.addBox(
        this.rideZone,
        this.boardwalkMaterial,
        tower.x,
        0.25,
        tower.z + 5.2,
        8,
        0.22,
        7,
      );
      this.addBox(this.rideZone, tower.color, tower.x, tower.height, tower.z, 7.2, 0.55, 6);
      this.addBox(this.rideZone, this.darkMaterial, tower.x, 0.22, tower.z, 3.3, 0.44, 3.3);
      for (let step = 0; step < 9; step++) {
        const stepY = 0.4 + (tower.height - 1) * (step / 9);
        this.addBox(
          this.rideZone,
          this.steelMaterial,
          tower.x - 4.1 + (step % 2) * 0.9,
          stepY,
          tower.z + 2.4 - step * 0.48,
          2.4,
          0.18,
          0.68,
        );
      }

      const endX = index === 0 ? -1 : index === 1 ? 2 : 1;
      const endZ = index === 0 ? -92 : index === 1 ? -100 : -106;
      const points = [
        starts[index],
        new THREE.Vector3(tower.x + (index === 0 ? -7 : 6), tower.height - 2, tower.z + 3),
        new THREE.Vector3(tower.x + (index === 1 ? 13 : -12), tower.height - 5, tower.z + 11),
        new THREE.Vector3(tower.x + (index === 2 ? -13 : 11), tower.height - 9, tower.z + 18),
        new THREE.Vector3(tower.x + (index === 0 ? 14 : -9), 10, -82 + index * 3),
        new THREE.Vector3(endX + (index - 1) * 9, 5, endZ + 3),
        new THREE.Vector3(endX, 1.15, endZ),
      ];
      const curve = new THREE.CatmullRomCurve3(points, false, 'centripetal');
      const frames = curve.computeFrenetFrames(SLIDE_SEGMENTS, false);
      const chute = new THREE.Mesh(
        new THREE.TubeGeometry(curve, SLIDE_SEGMENTS, 1.16, 8, false),
        this.slideMaterials[index],
      );
      chute.castShadow = true;
      const waterLine = new THREE.Mesh(this.createSlideWaterGeometry(curve, frames), this.slideWaterMaterial);
      const neonRings = new THREE.InstancedMesh(this.slideRingGeometry, this.slideMaterials[index], SLIDE_RING_COUNT);
      for (let ringIndex = 0; ringIndex < SLIDE_RING_COUNT; ringIndex++) {
        const progress = (ringIndex + 1) / (SLIDE_RING_COUNT + 1);
        const frameIndex = Math.round(progress * SLIDE_SEGMENTS);
        curve.getPointAt(progress, this.ridePosition);
        this.frameMatrix.makeBasis(
          frames.normals[frameIndex],
          frames.binormals[frameIndex],
          frames.tangents[frameIndex],
        );
        this.dummy.position.copy(this.ridePosition);
        this.dummy.quaternion.setFromRotationMatrix(this.frameMatrix);
        this.dummy.scale.setScalar(1.02);
        this.dummy.updateMatrix();
        neonRings.setMatrixAt(ringIndex, this.dummy.matrix);
      }
      neonRings.instanceMatrix.needsUpdate = true;
      this.rideZone.add(chute, waterLine, neonRings);

      const entry = new THREE.Vector3(tower.x, 0, tower.z + 5.2);
      this.slidePaths.push({
        name: ['PINK COMET', 'CYBER SPIRAL', 'GOLDEN DROP'][index],
        curve,
        entry,
        duration: SLIDE_DURATION + index * 0.6,
        frames,
      });
    });

    this.addBox(this.rideZone, this.boardwalkMaterial, 0, 0.13, -58, 74, 0.24, 7.6);
    this.addPatternedPath(this.rideZone, 0, -58, 74, 7.6, true);

    const riverOuter = new THREE.Mesh(new THREE.TubeGeometry(this.riverPath.curve, 256, 3.2, 8, true), this.boardwalkMaterial);
    const riverWater = new THREE.Mesh(new THREE.TubeGeometry(this.riverPath.curve, 256, 2.35, 8, true), this.riverMaterial);
    riverOuter.scale.y = 0.15;
    riverWater.scale.y = 0.15;
    this.rideZone.add(riverOuter, riverWater);
    for (let index = 0; index < 10; index++) {
      const foam = new THREE.Mesh(new THREE.TorusGeometry(1.2, 0.12, 5, 14), this.foamMaterial);
      foam.rotation.x = Math.PI / 2;
      foam.position.set(-31 + (index % 5) * 14, 0.62, -53 + Math.floor(index / 5) * 15);
      this.waveFoam.push(foam);
      this.rideZone.add(foam);
    }
  }

  private buildArcadeWing(): void {
    const x = -76;
    const z = 34;
    this.addBox(this.arcadeZone, this.darkMaterial, x, 0.14, z, 60, 0.28, 38);
    this.addBox(this.arcadeZone, this.darkMaterial, x, 4.3, z - 18.2, 60, 8.6, 1.6);
    this.addBox(this.arcadeZone, this.darkMaterial, x - 29.2, 4.3, z, 1.6, 8.6, 38);
    this.addBox(this.arcadeZone, this.darkMaterial, x + 29.2, 4.3, z, 1.6, 8.6, 38);
    this.addBox(this.arcadeZone, this.pinkMaterial, x, 8.7, z - 18.1, 60, 0.22, 1.8);
    this.addBox(this.arcadeZone, this.cyanMaterial, x - 29.1, 4.3, z, 0.24, 8.6, 38);
    this.addBox(this.arcadeZone, this.yellowMaterial, x + 29.1, 4.3, z, 0.24, 8.6, 38);
    this.addBox(this.arcadeZone, this.trimMaterial, x, 0.37, z, 58, 0.12, 35);

    const cabinetGeometry = new THREE.BoxGeometry(1.55, 2, 0.92);
    const screenGeometry = new THREE.BoxGeometry(0.94, 0.7, 0.08);
    const cabinets = new THREE.InstancedMesh(cabinetGeometry, this.pinkMaterial, 20);
    const screens = new THREE.InstancedMesh(screenGeometry, this.arcadeScreenMaterial, 20);
    cabinets.frustumCulled = false;
    screens.frustumCulled = false;
    let index = 0;
    for (const rowZ of [z - 11.5, z + 11.5]) {
      const face = rowZ < z ? -1 : 1;
      for (let column = 0; column < 10; column++) {
        const cabinetX = x - 24.5 + column * 5.45;
        this.dummy.position.set(cabinetX, 1.38, rowZ);
        this.dummy.rotation.set(0, face < 0 ? Math.PI : 0, 0);
        this.dummy.updateMatrix();
        cabinets.setMatrixAt(index, this.dummy.matrix);
        this.dummy.position.set(cabinetX, 1.78, rowZ + face * 0.51);
        this.dummy.rotation.set(0, face < 0 ? Math.PI : 0, 0);
        this.dummy.updateMatrix();
        screens.setMatrixAt(index, this.dummy.matrix);
        index++;
      }
    }
    cabinets.instanceMatrix.needsUpdate = true;
    screens.instanceMatrix.needsUpdate = true;
    this.arcadeZone.add(cabinets, screens);

    const controls = new THREE.InstancedMesh(new THREE.BoxGeometry(0.82, 0.12, 0.3), this.yellowMaterial, 20);
    for (let control = 0; control < 20; control++) {
      const row = control < 10 ? 0 : 1;
      const column = control % 10;
      const rowZ = row === 0 ? z - 11.5 : z + 11.5;
      const face = rowZ < z ? -1 : 1;
      this.dummy.position.set(x - 24.5 + column * 5.45, 0.72, rowZ + face * 0.52);
      this.dummy.rotation.set(0, face < 0 ? Math.PI : 0, 0);
      this.dummy.updateMatrix();
      controls.setMatrixAt(control, this.dummy.matrix);
    }
    controls.instanceMatrix.needsUpdate = true;
    this.arcadeZone.add(controls);

    const sign = new THREE.Mesh(new THREE.PlaneGeometry(22, 3.2), this.arcadeSignMaterial);
    sign.position.set(x, 6.4, z - 17.32);
    this.arcadeZone.add(sign);
    this.addBox(this.arcadeZone, this.pinkMaterial, x, 7.9, z + 18.5, 60, 0.35, 1.2);
    const entrySign = new THREE.Mesh(new THREE.PlaneGeometry(24, 2.4), this.arcadeSignMaterial);
    entrySign.position.set(x, 7.35, z + 17.85);
    entrySign.rotation.y = Math.PI;
    this.arcadeZone.add(entrySign);

    const prizeCounter = this.addBox(this.arcadeZone, this.boardwalkMaterial, x, 0.82, z + 14.2, 24, 1.3, 2.4);
    prizeCounter.castShadow = false;
    this.addBox(this.arcadeZone, this.yellowMaterial, x, 1.54, z + 14.2, 24.4, 0.18, 2.7);
    this.addBox(this.arcadeZone, this.cyanMaterial, x, 2.15, z + 12.95, 10, 0.5, 0.12);
    this.addBox(this.arcadeZone, this.pinkMaterial, x, 2.52, z + 12.95, 16, 0.12, 0.12);

    const clawPositions = [z - 9, z - 3, z + 3, z + 9];
    const clawBodies = new THREE.InstancedMesh(this.boxGeometry, this.yellowMaterial, clawPositions.length);
    const clawGlassMaterial = new THREE.MeshLambertMaterial({
      color: 0xb9f9ff,
      transparent: true,
      opacity: 0.45,
      side: THREE.DoubleSide,
    });
    const clawGlass = new THREE.InstancedMesh(this.boxGeometry, clawGlassMaterial, clawPositions.length);
    const clawScreens = new THREE.InstancedMesh(new THREE.BoxGeometry(1.35, 0.35, 0.1), this.arcadeScreenMaterial, clawPositions.length);
    for (let index = 0; index < clawPositions.length; index++) {
      const machineZ = clawPositions[index];
      this.dummy.position.set(x + 24.6, 1.35, machineZ);
      this.dummy.scale.set(2.1, 2.7, 2.1);
      this.dummy.updateMatrix();
      clawBodies.setMatrixAt(index, this.dummy.matrix);
      this.dummy.position.set(x + 24.6, 1.85, machineZ + 0.02);
      this.dummy.scale.set(1.78, 1.48, 1.72);
      this.dummy.updateMatrix();
      clawGlass.setMatrixAt(index, this.dummy.matrix);
      this.dummy.position.set(x + 24.6, 0.68, machineZ + 1.08);
      this.dummy.scale.set(1, 1, 1);
      this.dummy.updateMatrix();
      clawScreens.setMatrixAt(index, this.dummy.matrix);
    }
    clawBodies.instanceMatrix.needsUpdate = true;
    clawGlass.instanceMatrix.needsUpdate = true;
    clawScreens.instanceMatrix.needsUpdate = true;
    this.arcadeZone.add(clawBodies, clawGlass, clawScreens);

    const prizes = new THREE.InstancedMesh(this.boxGeometry, this.pinkMaterial, 12);
    for (let prize = 0; prize < 12; prize++) {
      const machineZ = clawPositions[Math.floor(prize / 3)];
      const column = prize % 3;
      this.dummy.position.set(x + 24.6 + (column - 1) * 0.48, 1.25 + (column % 2) * 0.22, machineZ);
      this.dummy.scale.set(0.32, 0.32, 0.32);
      this.dummy.updateMatrix();
      prizes.setMatrixAt(prize, this.dummy.matrix);
    }
    prizes.instanceMatrix.needsUpdate = true;
    this.arcadeZone.add(prizes);

    this.addBox(this.arcadeZone, this.boardwalkMaterial, x, 0.8, z - 15.8, 15, 1.2, 2.2);
    this.addBox(this.arcadeZone, this.yellowMaterial, x - 4.2, 1.7, z - 15.8, 4, 0.45, 0.15);
    this.addBox(this.arcadeZone, this.pinkMaterial, x + 4.2, 1.7, z - 15.8, 4, 0.45, 0.15);
    this.addBox(this.arcadeZone, this.cyanMaterial, x, 2.8, z + 17.4, 22, 0.16, 0.3);
  }

  private buildPatioDeck(): void {
    const x = 76;
    const z = 51;
    this.addBox(this.patioZone, this.boardwalkMaterial, x, 0.16, z, 66, 0.32, 54);
    this.addBox(this.patioZone, this.trimMaterial, x, 0.34, z, 63, 0.08, 51);
    this.addBox(this.patioZone, this.darkMaterial, x, 0.9, z - 23.2, 18, 1.2, 2.4);
    this.addBox(this.patioZone, this.yellowMaterial, x, 1.6, z - 23.3, 12, 0.18, 0.25);
    this.addBox(this.patioZone, this.cyanMaterial, x - 6, 1.25, z - 21.8, 0.28, 0.45, 0.08);
    this.addBox(this.patioZone, this.pinkMaterial, x, 1.25, z - 21.8, 0.28, 0.45, 0.08);
    this.addBox(this.patioZone, this.cyanMaterial, x + 6, 1.25, z - 21.8, 0.28, 0.45, 0.08);

    const tableGeometry = new THREE.CylinderGeometry(1.45, 1.45, 0.18, 10);
    const umbrellaGeometry = new THREE.CylinderGeometry(2.2, 2.2, 0.2, 12);
    const tableTops = new THREE.InstancedMesh(tableGeometry, this.trimMaterial, 10);
    const umbrellaTops = new THREE.InstancedMesh(umbrellaGeometry, this.cyanMaterial, 10);
    const umbrellaPoles = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.08, 0.1, 3.72, 6), this.steelMaterial, 10);
    let index = 0;
    for (const row of [-1, 1]) {
      for (let column = 0; column < 5; column++) {
        const tableX = x - 24 + column * 12;
        const tableZ = z + row * 12;
        this.dummy.position.set(tableX, 1.1, tableZ);
        this.dummy.rotation.set(0, 0, 0);
        this.dummy.scale.set(1, 1, 1);
        this.dummy.updateMatrix();
        tableTops.setMatrixAt(index, this.dummy.matrix);
        this.dummy.position.set(tableX, 4.1, tableZ);
        this.dummy.scale.set(1, 1, 1);
        this.dummy.updateMatrix();
        umbrellaTops.setMatrixAt(index, this.dummy.matrix);
        this.dummy.position.set(tableX, 2.24, tableZ);
        this.dummy.scale.set(1, 1, 1);
        this.dummy.updateMatrix();
        umbrellaPoles.setMatrixAt(index, this.dummy.matrix);
        index++;
      }
    }
    tableTops.instanceMatrix.needsUpdate = true;
    umbrellaTops.instanceMatrix.needsUpdate = true;
    umbrellaPoles.instanceMatrix.needsUpdate = true;
    this.patioZone.add(tableTops, umbrellaTops, umbrellaPoles);

    const benches = new THREE.InstancedMesh(this.boxGeometry, this.boardwalkMaterial, 8);
    for (let bench = 0; bench < 8; bench++) {
      const angle = (bench / 8) * Math.PI * 2;
      this.dummy.position.set(x + Math.cos(angle) * 28, 0.78, z + Math.sin(angle) * 22);
      this.dummy.rotation.set(0, -angle, 0);
      this.dummy.scale.set(3.2, 0.26, 0.62);
      this.dummy.updateMatrix();
      benches.setMatrixAt(bench, this.dummy.matrix);
    }
    benches.instanceMatrix.needsUpdate = true;
    this.patioZone.add(benches);

    const patioLoungerXs = [50, 67, 84, 101];
    const patioLoungers = new THREE.InstancedMesh(
      new THREE.BoxGeometry(2.8, 0.22, 1),
      this.loungerMaterial,
      patioLoungerXs.length,
    );
    const patioLoungerFrames = new THREE.InstancedMesh(this.boxGeometry, this.steelMaterial, patioLoungerXs.length);
    for (let index = 0; index < patioLoungerXs.length; index++) {
      const loungerX = patioLoungerXs[index];
      this.dummy.position.set(loungerX, 0.66, 73);
      this.dummy.rotation.set(0, Math.PI / 2, 0);
      this.dummy.scale.set(1, 1, 1);
      this.dummy.updateMatrix();
      patioLoungers.setMatrixAt(index, this.dummy.matrix);
      this.dummy.position.set(loungerX, 0.46, 73);
      this.dummy.scale.set(2.8, 0.16, 1.08);
      this.dummy.updateMatrix();
      patioLoungerFrames.setMatrixAt(index, this.dummy.matrix);
    }
    patioLoungers.instanceMatrix.needsUpdate = true;
    patioLoungerFrames.instanceMatrix.needsUpdate = true;
    this.patioZone.add(patioLoungers, patioLoungerFrames);
  }

  private createRiverPath(): RidePath {
    const points = [
      new THREE.Vector3(-61, 0.62, -60),
      new THREE.Vector3(-72, 0.62, -38),
      new THREE.Vector3(-68, 0.62, -12),
      new THREE.Vector3(-49, 0.62, 4),
      new THREE.Vector3(-22, 0.62, 9),
      new THREE.Vector3(10, 0.62, 7),
      new THREE.Vector3(42, 0.62, 1),
      new THREE.Vector3(65, 0.62, -16),
      new THREE.Vector3(67, 0.62, -42),
      new THREE.Vector3(50, 0.62, -65),
      new THREE.Vector3(22, 0.62, -75),
      new THREE.Vector3(-11, 0.62, -73),
      new THREE.Vector3(-43, 0.62, -70),
    ];
    return {
      name: 'LAZY RIVER',
      curve: new THREE.CatmullRomCurve3(points, true, 'centripetal'),
      entry: new THREE.Vector3(-61, 0.62, -60),
      duration: RIVER_LAP_DURATION,
    };
  }

  private updateRide(deltaTime: number, player: Player): void {
    if (!this.activeRide) return;
    const ride = this.activeRide;
    ride.progress += deltaTime / ride.path.duration;
    if (!ride.lazyRiver && ride.progress >= 1) {
      ride.path.curve.getPointAt(1, this.ridePosition);
      ride.path.curve.getTangentAt(1, this.rideTangent);
      const yaw = Math.atan2(-this.rideTangent.x, -this.rideTangent.z);
      const splashX = this.ridePosition.x + this.rideTangent.x * 2.2;
      const splashZ = this.ridePosition.z + this.rideTangent.z * 2.2;
      this.worldPosition.set(
        splashX + WATERPARK_CENTER_X,
        0.38,
        splashZ + WATERPARK_CENTER_Z,
      );
      this.activeRide = null;
      player.finishRide(this.worldPosition, yaw, 4.5);
      this.spawnSplash(splashX, splashZ);
      return;
    }
    ride.progress %= 1;
    ride.path.curve.getPointAt(ride.progress, this.ridePosition);
    ride.path.curve.getTangentAt(ride.progress, this.rideTangent);
    const yaw = Math.atan2(-this.rideTangent.x, -this.rideTangent.z);
    this.worldPosition.set(
      this.ridePosition.x + WATERPARK_CENTER_X,
      this.ridePosition.y,
      this.ridePosition.z + WATERPARK_CENTER_Z,
    );
    player.moveOnRide(this.worldPosition, yaw);
  }

  private beginRide(path: RidePath, player: Player, lazyRiver: boolean): void {
    let progress = 0;
    if (lazyRiver) {
      let closestDistanceSq = Number.POSITIVE_INFINITY;
      for (let index = 0; index < 96; index++) {
        const candidateProgress = index / 96;
        path.curve.getPointAt(candidateProgress, this.nearestPoint);
        const dx = this.nearestPoint.x - path.entry.x;
        const dz = this.nearestPoint.z - path.entry.z;
        const distanceSq = dx * dx + dz * dz;
        if (distanceSq < closestDistanceSq) {
          closestDistanceSq = distanceSq;
          progress = candidateProgress;
        }
      }
    }
    this.activeRide = { path, progress, lazyRiver };
    path.curve.getPointAt(progress, this.ridePosition);
    path.curve.getTangentAt(progress, this.rideTangent);
    this.worldPosition.set(
      this.ridePosition.x + WATERPARK_CENTER_X,
      this.ridePosition.y,
      this.ridePosition.z + WATERPARK_CENTER_Z,
    );
    player.beginRide(
      this.worldPosition,
      Math.atan2(-this.rideTangent.x, -this.rideTangent.z),
      !lazyRiver,
    );
  }

  private exitRide(player: Player): void {
    const ride = this.activeRide;
    if (!ride) return;
    const progress = ride.lazyRiver ? ride.progress % 1 : 1;
    ride.path.curve.getPointAt(progress, this.ridePosition);
    ride.path.curve.getTangentAt(progress, this.rideTangent);
    const exitX = this.ridePosition.x + (ride.lazyRiver ? 0 : this.rideTangent.x * 2.2);
    const exitZ = this.ridePosition.z + (ride.lazyRiver ? 0 : this.rideTangent.z * 2.2);
    this.worldPosition.set(
      exitX + WATERPARK_CENTER_X,
      ride.lazyRiver ? Math.max(0.38, this.ridePosition.y) : 0.38,
      exitZ + WATERPARK_CENTER_Z,
    );
    this.activeRide = null;
    player.finishRide(this.worldPosition, Math.atan2(-this.rideTangent.x, -this.rideTangent.z), 2.5);
    this.spawnSplash(exitX, exitZ);
  }

  private updateWaves(deltaTime: number): void {
    this.waveElapsed += deltaTime;
    if (this.waveElapsed < 0.12) return;
    this.waveElapsed = 0;
    const position = this.waveGeometry.getAttribute('position') as THREE.BufferAttribute;
    for (let index = 0; index < position.count; index++) {
      const x = position.getX(index);
      const z = position.getZ(index);
      const waveA = Math.sin(x * 0.24 + this.animationTime * 1.9);
      const waveB = Math.cos(z * 0.31 - this.animationTime * 1.4);
      const waveC = Math.sin((x + z) * 0.15 + this.animationTime * 1.2);
      position.setY(index, 0.12 + (waveA + waveB + waveC) * 0.055);
    }
    position.needsUpdate = true;
    this.waveGeometry.computeVertexNormals();
  }

  private animateFoam(): void {
    for (let index = 0; index < this.waveFoam.length; index++) {
      const foam = this.waveFoam[index];
      const pulse = 0.78 + (Math.sin(this.animationTime * 1.8 + index * 1.4) + 1) * 0.22;
      foam.scale.setScalar(pulse);
      foam.position.y = 0.63 + Math.sin(this.animationTime * 1.6 + index) * 0.05;
    }
  }

  private spawnSplash(x: number, z: number): void {
    for (let index = 0; index < this.waveFoam.length; index++) {
      const foam = this.waveFoam[index];
      foam.position.set(x + Math.sin(index * 2.4) * 2.2, 0.66, z + Math.cos(index * 1.7) * 2.2);
      foam.scale.setScalar(1.35);
    }
  }

  private finishArcadeChallenge(): void {
    this.arcadeChallengeRemaining = 0;
    this.arcadeHighScore = Math.max(this.arcadeHighScore, this.arcadeScore);
    this.arcadeMessage = `ARCADE SCORE ${this.arcadeScore} · BEST ${this.arcadeHighScore}`;
    this.arcadeMessageRemaining = 4;
  }

  private buildPerimeter(): void {
    const edge = WATERPARK_HALF_EXTENT - 1.2;
    this.addFenceSegment(0, -edge, edge * 2, true);
    this.addFenceSegment(-edge, 0, edge * 2, false);
    this.addFenceSegment(edge, 0, edge * 2, false);
    const gateHalfWidth = 15;
    const sideLength = edge - gateHalfWidth;
    this.addFenceSegment(-(gateHalfWidth + sideLength / 2), edge, sideLength, true);
    this.addFenceSegment(gateHalfWidth + sideLength / 2, edge, sideLength, true);
  }

  private addFenceSegment(x: number, z: number, length: number, alongX: boolean): void {
    const group = new THREE.Group();
    const horizontalWidth = alongX ? length : 0.62;
    const horizontalDepth = alongX ? 0.62 : length;
    this.addBox(group, this.wallMaterial, x, 0.68, z, horizontalWidth, 1.36, horizontalDepth);
    this.addBox(group, this.steelMaterial, x, 1.55, z, horizontalWidth, 0.22, horizontalDepth);
    this.addBox(group, this.steelMaterial, x, 4.85, z, horizontalWidth, 0.24, horizontalDepth);
    this.addBox(group, this.cyanMaterial, x, 5.02, z, horizontalWidth, 0.08, horizontalDepth * 0.7);

    const postCount = Math.max(2, Math.ceil(length / 8) + 1);
    const posts = new THREE.InstancedMesh(this.boxGeometry, this.steelMaterial, postCount);
    for (let index = 0; index < postCount; index++) {
      const offset = -length / 2 + (length * index) / (postCount - 1);
      this.dummy.position.set(x + (alongX ? offset : 0), 3.2, z + (alongX ? 0 : offset));
      this.dummy.scale.set(0.24, 3.3, 0.24);
      this.dummy.updateMatrix();
      posts.setMatrixAt(index, this.dummy.matrix);
    }
    posts.instanceMatrix.needsUpdate = true;
    group.add(posts);
    this.perimeterZone.add(group);
    this.perimeterSegments.push({ group, x, z });
    this.world.addStaticCollider(
      WATERPARK_CENTER_X + x,
      WATERPARK_CENTER_Z + z,
      alongX ? length / 2 : 0.62,
      alongX ? 0.62 : length / 2,
    );
  }

  private buildEntrance(): void {
    this.addBox(this.entranceZone, this.groundMaterial, 0, 0.14, 98, 58, 0.28, 44);
    this.addBox(this.entranceZone, this.trimMaterial, 0, 0.3, 98, 52, 0.08, 39);
    this.addBox(this.entranceZone, this.darkMaterial, 0, 0.37, 98, 45, 0.08, 32);
    this.addBox(this.entranceZone, this.pinkMaterial, 0, 0.43, 82, 0.5, 0.08, 29);
    this.addBox(this.entranceZone, this.cyanMaterial, 0, 0.43, 114, 0.5, 0.08, 12);

    for (const side of [-1, 1]) {
      const boothX = side * 21;
      this.addBox(this.entranceZone, this.darkMaterial, boothX, 1.55, 108, 6.5, 3.1, 5);
      this.addBox(this.entranceZone, this.yellowMaterial, boothX, 3.22, 108, 7.1, 0.28, 5.5);
      this.addBox(this.entranceZone, this.cyanMaterial, boothX, 2.1, 110.56, 4.2, 0.82, 0.12);
      this.addBox(this.entranceZone, this.pinkMaterial, boothX, 2.78, 110.62, 4.2, 0.12, 0.12);
      this.addBox(this.entranceZone, this.trimMaterial, boothX, 0.22, 108, 7.4, 0.44, 5.8);
    }

    for (const side of [-1, 1]) {
      this.addBox(this.entranceZone, this.pinkMaterial, side * 15, 4.1, 122.6, 2.6, 8.2, 2.8);
      this.addBox(this.entranceZone, this.cyanMaterial, side * 15, 4.1, 124.05, 0.24, 7.5, 0.12);
      this.world.addStaticCollider(WATERPARK_CENTER_X + side * 15, WATERPARK_CENTER_Z + 122.6, 1.3, 1.4);
    }
    this.addBox(this.entranceZone, this.darkMaterial, 0, 8.05, 122.6, 33, 2.1, 2.8);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(27, 2.3), this.entranceSignMaterial);
    sign.position.set(0, 8.05, 124.08);
    this.entranceZone.add(sign);
    this.addBox(this.entranceZone, this.yellowMaterial, 0, 6.94, 124.08, 28, 0.12, 0.18);
  }

  private buildAmenities(): void {
    this.addBox(this.amenitiesZone, this.boardwalkMaterial, 0, 0.13, 84, 10, 0.24, 56);
    this.addPatternedPath(this.amenitiesZone, 0, 83, 56, 10, false);
    this.addPatternedPath(this.amenitiesZone, -45, 28, 55, 8, true);
    this.addPatternedPath(this.amenitiesZone, 45, 31, 55, 8, true);
    this.addPatternedPath(this.amenitiesZone, 0, 9, 94, 9, false);
    this.addPatternedPath(this.amenitiesZone, 0, 9, 118, 9, true);
    this.addPatternedPath(this.amenitiesZone, -42, 3, 49, 8, false);
    this.addPatternedPath(this.amenitiesZone, 42, 4, 49, 8, false);

    const changingX = -43;
    this.addBox(this.amenitiesZone, this.wallMaterial, changingX, 2.1, 86, 22, 4.2, 11);
    this.addBox(this.amenitiesZone, this.pinkMaterial, changingX, 4.35, 86, 23, 0.3, 12);
    this.addBox(this.amenitiesZone, this.cyanMaterial, changingX, 2.9, 91.58, 12, 0.55, 0.12);
    const lockers = new THREE.InstancedMesh(this.boxGeometry, this.lockerMaterial, 14);
    for (let index = 0; index < 14; index++) {
      const row = index < 7 ? -1 : 1;
      const column = index % 7;
      this.dummy.position.set(changingX - 8.4 + column * 2.8, 1.48, 86 + row * 4.4);
      this.dummy.scale.set(1.05, 2.5, 0.28);
      this.dummy.updateMatrix();
      lockers.setMatrixAt(index, this.dummy.matrix);
    }
    lockers.instanceMatrix.needsUpdate = true;
    this.amenitiesZone.add(lockers);

    const palmPositions = [
      [-103, 70], [-80, 77], [-55, 72], [-25, 72], [25, 72], [55, 72], [82, 77], [104, 68],
      [-104, 20], [104, 18], [-105, -27], [104, -31], [-94, -74], [96, -72],
      [-88, 56], [-26, 48], [26, 48], [88, 83], [-70, -96], [70, -96], [-92, -49], [92, -49],
    ];
    const trunks = new THREE.InstancedMesh(this.palmTrunkGeometry, this.palmTrunkMaterial, palmPositions.length);
    const leaves = new THREE.InstancedMesh(this.palmLeafGeometry, this.palmLeafMaterial, palmPositions.length * 6);
    const planters = new THREE.InstancedMesh(this.boxGeometry, this.planterMaterial, palmPositions.length);
    let leafIndex = 0;
    for (let index = 0; index < palmPositions.length; index++) {
      const [x, z] = palmPositions[index];
      this.dummy.position.set(x, 3.05, z);
      this.dummy.scale.set(0.85, 5.8, 0.85);
      this.dummy.updateMatrix();
      trunks.setMatrixAt(index, this.dummy.matrix);
      this.dummy.position.set(x, 0.56, z);
      this.dummy.scale.set(2.6, 0.84, 2.6);
      this.dummy.updateMatrix();
      planters.setMatrixAt(index, this.dummy.matrix);
      for (let frond = 0; frond < 6; frond++) {
        const angle = (frond / 6) * Math.PI * 2;
        const direction = new THREE.Vector3(Math.cos(angle), -0.5, Math.sin(angle)).normalize();
        this.dummy.position.set(x, 5.35, z);
        this.dummy.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction);
        this.dummy.scale.setScalar(1);
        this.dummy.updateMatrix();
        leaves.setMatrixAt(leafIndex++, this.dummy.matrix);
      }
    }
    trunks.instanceMatrix.needsUpdate = true;
    leaves.instanceMatrix.needsUpdate = true;
    planters.instanceMatrix.needsUpdate = true;
    this.amenitiesZone.add(trunks, leaves, planters);

    const loungerPositions = [
      [-30, -75.2], [-22, -75.2], [-14, -75.2], [-6, -75.2], [6, -75.2], [14, -75.2], [22, -75.2], [30, -75.2],
      [-30, -120.6], [-22, -120.6], [-14, -120.6], [-6, -120.6], [6, -120.6], [14, -120.6], [22, -120.6], [30, -120.6],
      [-34, -75.2], [34, -75.2], [-34, -120.6], [34, -120.6],
    ];
    const loungers = new THREE.InstancedMesh(new THREE.BoxGeometry(2.8, 0.22, 1), this.loungerMaterial, loungerPositions.length);
    const loungerFrames = new THREE.InstancedMesh(this.boxGeometry, this.steelMaterial, loungerPositions.length);
    for (let index = 0; index < loungerPositions.length; index++) {
      const [x, z] = loungerPositions[index];
      this.dummy.position.set(x, 0.58, z);
      this.dummy.rotation.set(0, Math.PI / 2, 0);
      this.dummy.scale.set(1, 1, 1);
      this.dummy.updateMatrix();
      loungers.setMatrixAt(index, this.dummy.matrix);
      this.dummy.position.set(x, 0.38, z);
      this.dummy.rotation.set(0, Math.PI / 2, 0);
      this.dummy.scale.set(2.8, 0.16, 1.08);
      this.dummy.updateMatrix();
      loungerFrames.setMatrixAt(index, this.dummy.matrix);
    }
    loungers.instanceMatrix.needsUpdate = true;
    loungerFrames.instanceMatrix.needsUpdate = true;
    this.amenitiesZone.add(loungers, loungerFrames);

    const umbrellaIndices = [1, 3, 5, 7, 9, 11, 13, 15, 17, 19];
    const umbrellas = new THREE.InstancedMesh(new THREE.CylinderGeometry(1.8, 1.8, 0.2, 10), this.shadeMaterial, umbrellaIndices.length);
    const umbrellaPoles = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.07, 0.09, 3, 6), this.steelMaterial, umbrellaIndices.length);
    for (let index = 0; index < umbrellaIndices.length; index++) {
      const [x, z] = loungerPositions[umbrellaIndices[index]];
      const umbrellaZ = z < -100 ? z + 0.7 : z - 1.7;
      this.dummy.position.set(x, 3.2, umbrellaZ);
      this.dummy.rotation.set(0, 0, 0);
      this.dummy.scale.set(1, 1, 1);
      this.dummy.updateMatrix();
      umbrellas.setMatrixAt(index, this.dummy.matrix);
      this.dummy.position.set(x, 1.82, umbrellaZ);
      this.dummy.scale.set(1, 1, 1);
      this.dummy.updateMatrix();
      umbrellaPoles.setMatrixAt(index, this.dummy.matrix);
    }
    umbrellas.instanceMatrix.needsUpdate = true;
    umbrellaPoles.instanceMatrix.needsUpdate = true;
    this.amenitiesZone.add(umbrellas, umbrellaPoles);

    const cabanaPositions = [[-103, 48], [103, 48], [-103, -51], [103, -51]];
    const cabanaPosts = new THREE.InstancedMesh(this.boxGeometry, this.steelMaterial, cabanaPositions.length * 4);
    const cabanaRoofs = new THREE.InstancedMesh(this.boxGeometry, this.shadeMaterial, cabanaPositions.length);
    let postIndex = 0;
    for (let cabanaIndex = 0; cabanaIndex < cabanaPositions.length; cabanaIndex++) {
      const [x, z] = cabanaPositions[cabanaIndex];
      for (const sideX of [-1, 1]) {
        for (const sideZ of [-1, 1]) {
          this.dummy.position.set(x + sideX * 3.1, 1.65, z + sideZ * 2.3);
          this.dummy.scale.set(0.18, 3.3, 0.18);
          this.dummy.updateMatrix();
          cabanaPosts.setMatrixAt(postIndex++, this.dummy.matrix);
        }
      }
      this.dummy.position.set(x, 3.4, z);
      this.dummy.scale.set(6.6, 0.36, 5.1);
      this.dummy.updateMatrix();
      cabanaRoofs.setMatrixAt(cabanaIndex, this.dummy.matrix);
    }
    cabanaPosts.instanceMatrix.needsUpdate = true;
    cabanaRoofs.instanceMatrix.needsUpdate = true;
    this.amenitiesZone.add(cabanaPosts, cabanaRoofs);

    const showerCount = 12;
    const showerPipes = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.09, 0.12, 3.5, 6), this.steelMaterial, showerCount);
    const showerHeads = new THREE.InstancedMesh(new THREE.BoxGeometry(0.7, 0.12, 0.5), this.cyanMaterial, showerCount);
    for (let index = 0; index < showerCount; index++) {
      const side = index < 6 ? -1 : 1;
      const localIndex = index % 6;
      const x = side * (11 + (localIndex % 3) * 6);
      const z = 68 + Math.floor(localIndex / 3) * 5;
      this.dummy.position.set(x, 1.89, z);
      this.dummy.rotation.set(0, 0, 0);
      this.dummy.scale.set(1, 1, 1);
      this.dummy.updateMatrix();
      showerPipes.setMatrixAt(index, this.dummy.matrix);
      this.dummy.position.set(x, 3.64, z - 0.22);
      this.dummy.scale.set(1, 1, 1);
      this.dummy.updateMatrix();
      showerHeads.setMatrixAt(index, this.dummy.matrix);
    }
    showerPipes.instanceMatrix.needsUpdate = true;
    showerHeads.instanceMatrix.needsUpdate = true;
    this.amenitiesZone.add(showerPipes, showerHeads);

    for (const side of [-1, 1]) {
      const chairX = side * 43;
      this.addBox(this.amenitiesZone, this.steelMaterial, chairX, 2.3, -79, 0.22, 4.6, 0.22);
      this.addBox(this.amenitiesZone, this.steelMaterial, chairX, 2.3, -82, 0.22, 4.6, 0.22);
      this.addBox(this.amenitiesZone, this.pinkMaterial, chairX, 4.1, -80.5, 2.2, 0.28, 3.2);
      this.addBox(this.amenitiesZone, this.boardwalkMaterial, chairX, 1.2, -80.5, 2.8, 0.24, 3.5);
      this.addBox(this.amenitiesZone, this.trimMaterial, chairX, 2.6, -80.5, 2.2, 0.18, 1.1);
    }

    for (const kioskX of [-51, 51]) {
      const kioskZ = 63;
      this.addBox(this.amenitiesZone, this.darkMaterial, kioskX, 1.55, kioskZ, 8, 3.1, 5.6);
      this.addBox(this.amenitiesZone, this.yellowMaterial, kioskX, 3.2, kioskZ, 8.6, 0.25, 6);
      this.addBox(this.amenitiesZone, this.cyanMaterial, kioskX, 2.2, kioskZ + 2.86, 5.2, 0.8, 0.12);
      this.addBox(this.amenitiesZone, this.pinkMaterial, kioskX, 2.82, kioskZ + 2.92, 5.2, 0.12, 0.12);
    }

    const floatingRings = new THREE.InstancedMesh(
      new THREE.TorusGeometry(0.72, 0.12, 6, 14),
      this.yellowMaterial,
      18,
    );
    for (let index = 0; index < 18; index++) {
      if (index < 12) {
        const angle = (index / 12) * Math.PI * 2;
        this.dummy.position.set(Math.cos(angle) * 48, 0.7, -15 + Math.sin(angle) * 46);
      } else {
        const poolIndex = index - 12;
        this.dummy.position.set(-25 + poolIndex * 12.5, 0.72, poolIndex % 2 === 0 ? -104 : -90);
      }
      this.dummy.rotation.set(Math.PI / 2, 0, 0);
      this.dummy.scale.setScalar(1);
      this.dummy.updateMatrix();
      floatingRings.setMatrixAt(index, this.dummy.matrix);
    }
    floatingRings.instanceMatrix.needsUpdate = true;
    this.amenitiesZone.add(floatingRings);
  }

  private buildAmenityClusters(): void {
    const amenityTiles: Array<{ x: number; y: number; z: number }> = [];
    const rideTiles: Array<{ x: number; y: number; z: number }> = [];
    const addTilePatch = (
      tiles: Array<{ x: number; y: number; z: number }>,
      x: number,
      y: number,
      z: number,
      columns: number,
      rows: number,
      spacing: number,
    ): void => {
      for (let row = 0; row < rows; row++) {
        for (let column = 0; column < columns; column++) {
          tiles.push({
            x: x + (column - (columns - 1) / 2) * spacing,
            y,
            z: z + (row - (rows - 1) / 2) * spacing,
          });
        }
      }
    };
    addTilePatch(amenityTiles, 17, 0.45, 91, 5, 5, 2.1);
    addTilePatch(amenityTiles, -76, 0.18, 59, 5, 3, 2.1);
    addTilePatch(rideTiles, -49, 0.18, -84, 6, 5, 2.5);
    addTilePatch(rideTiles, 49, 0.18, -84, 6, 5, 2.5);

    const tileColors = [
      new THREE.Color(0x42c8e0),
      new THREE.Color(0xff70c8),
      new THREE.Color(0xffd66e),
      new THREE.Color(0xece7dc),
    ];
    const makeTiles = (parent: THREE.Group, positions: Array<{ x: number; y: number; z: number }>): void => {
      const tiles = new THREE.InstancedMesh(new THREE.BoxGeometry(2.05, 0.06, 2.05), this.trimMaterial, positions.length);
      for (let index = 0; index < positions.length; index++) {
        const tile = positions[index];
        this.dummy.position.set(tile.x, tile.y, tile.z);
        this.dummy.rotation.set(0, ((index % 3) - 1) * 0.035, 0);
        this.dummy.scale.set(1, 1, 1);
        this.dummy.updateMatrix();
        tiles.setMatrixAt(index, this.dummy.matrix);
        tiles.setColorAt(index, tileColors[(index + Math.floor(index / 5)) % tileColors.length]);
      }
      tiles.instanceMatrix.needsUpdate = true;
      if (tiles.instanceColor) tiles.instanceColor.needsUpdate = true;
      tiles.castShadow = false;
      tiles.receiveShadow = true;
      parent.add(tiles);
    };
    makeTiles(this.amenitiesZone, amenityTiles);
    makeTiles(this.rideZone, rideTiles);

    const fountainPositions: Array<{ x: number; z: number; height: number }> = [];
    for (const centerX of [-49, 49]) {
      for (const offsetX of [-4, 0, 4]) {
        for (const offsetZ of [-3, 0, 3]) {
          const height = offsetX === 0 && offsetZ === 0 ? 1.8 : 1.1 + ((Math.abs(offsetX) + Math.abs(offsetZ)) % 3) * 0.2;
          fountainPositions.push({ x: centerX + offsetX, z: -84 + offsetZ, height });
        }
      }
    }
    const fountains = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.1, 0.18, 1, 6),
      this.waterMaterial,
      fountainPositions.length,
    );
    for (let index = 0; index < fountainPositions.length; index++) {
      const fountain = fountainPositions[index];
      this.dummy.position.set(fountain.x, 0.14 + fountain.height / 2, fountain.z);
      this.dummy.scale.set(1, fountain.height, 1);
      this.dummy.rotation.set(0, 0, 0);
      this.dummy.updateMatrix();
      fountains.setMatrixAt(index, this.dummy.matrix);
    }
    fountains.instanceMatrix.needsUpdate = true;
    this.rideZone.add(fountains);

    const ballPositions = [
      [-24, -98], [-16, -106], [-8, -94], [8, -106], [16, -94], [24, -100],
    ];
    const beachballs = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.58, 8, 6),
      new THREE.MeshLambertMaterial({ color: 0xffffff }),
      ballPositions.length,
    );
    const ballColors = [0xff68c6, 0x54dff2, 0xffd66e];
    for (let index = 0; index < ballPositions.length; index++) {
      const [x, z] = ballPositions[index];
      this.dummy.position.set(x, 1.05, z);
      this.dummy.scale.set(1, 1, 1);
      this.dummy.rotation.set(0, index * 0.3, 0);
      this.dummy.updateMatrix();
      beachballs.setMatrixAt(index, this.dummy.matrix);
      beachballs.setColorAt(index, new THREE.Color(ballColors[index % ballColors.length]));
    }
    beachballs.instanceMatrix.needsUpdate = true;
    if (beachballs.instanceColor) beachballs.instanceColor.needsUpdate = true;
    this.rideZone.add(beachballs);

    const bollardPositions: Array<{ x: number; z: number }> = [];
    for (let z = 62; z <= 110; z += 8) {
      bollardPositions.push({ x: -6.4, z }, { x: 6.4, z });
    }
    for (let z = -32; z <= 54; z += 11) {
      if (Math.abs(z - 9) < 7) continue;
      bollardPositions.push({ x: -5.5, z }, { x: 5.5, z });
    }
    const bollards = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.16, 0.22, 1.3, 6),
      this.cyanMaterial,
      bollardPositions.length,
    );
    for (let index = 0; index < bollardPositions.length; index++) {
      const bollard = bollardPositions[index];
      this.dummy.position.set(bollard.x, 0.79, bollard.z);
      this.dummy.scale.set(1, 1, 1);
      this.dummy.rotation.set(0, 0, 0);
      this.dummy.updateMatrix();
      bollards.setMatrixAt(index, this.dummy.matrix);
    }
    bollards.instanceMatrix.needsUpdate = true;
    this.amenitiesZone.add(bollards);

    const lampPoints = [
      [-9.5, 68], [9.5, 68], [-9.5, 92], [9.5, 92], [-9.5, 108], [9.5, 108],
      [-54, 9], [54, 9], [-48, -38], [48, -38],
    ];
    const lampPosts = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.12, 0.18, 4.6, 6),
      this.steelMaterial,
      lampPoints.length,
    );
    const lampHeads = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.28, 6, 5),
      this.pinkMaterial,
      lampPoints.length,
    );
    for (let index = 0; index < lampPoints.length; index++) {
      const [x, z] = lampPoints[index];
      this.dummy.position.set(x, 2.44, z);
      this.dummy.scale.set(1, 1, 1);
      this.dummy.rotation.set(0, 0, 0);
      this.dummy.updateMatrix();
      lampPosts.setMatrixAt(index, this.dummy.matrix);
      this.dummy.position.set(x, 4.86, z);
      this.dummy.updateMatrix();
      lampHeads.setMatrixAt(index, this.dummy.matrix);
    }
    lampPosts.instanceMatrix.needsUpdate = true;
    lampHeads.instanceMatrix.needsUpdate = true;
    this.amenitiesZone.add(lampPosts, lampHeads);

    type RailRoute = { alongX: boolean; fixed: number; start: number; end: number };
    const buildRailings = (parent: THREE.Group, routes: RailRoute[]): void => {
      const posts: Array<{ x: number; z: number }> = [];
      const bars: Array<{ x: number; z: number; length: number; alongX: boolean }> = [];
      for (const route of routes) {
        const segmentCount = Math.ceil((route.end - route.start) / 6);
        for (let segment = 0; segment <= segmentCount; segment++) {
          const offset = route.start + ((route.end - route.start) * segment) / segmentCount;
          posts.push({
            x: route.alongX ? offset : route.fixed,
            z: route.alongX ? route.fixed : offset,
          });
          if (segment < segmentCount) {
            const nextOffset = route.start + ((route.end - route.start) * (segment + 1)) / segmentCount;
            bars.push({
              x: route.alongX ? (offset + nextOffset) / 2 : route.fixed,
              z: route.alongX ? route.fixed : (offset + nextOffset) / 2,
              length: nextOffset - offset,
              alongX: route.alongX,
            });
          }
        }
      }
      const postMesh = new THREE.InstancedMesh(this.boxGeometry, this.steelMaterial, posts.length);
      const railMesh = new THREE.InstancedMesh(this.boxGeometry, this.boardwalkMaterial, bars.length);
      for (let index = 0; index < posts.length; index++) {
        const post = posts[index];
        this.dummy.position.set(post.x, 0.65, post.z);
        this.dummy.scale.set(0.14, 0.9, 0.14);
        this.dummy.rotation.set(0, 0, 0);
        this.dummy.updateMatrix();
        postMesh.setMatrixAt(index, this.dummy.matrix);
      }
      for (let index = 0; index < bars.length; index++) {
        const bar = bars[index];
        this.dummy.position.set(bar.x, 1.08, bar.z);
        this.dummy.scale.set(bar.alongX ? bar.length : 0.14, 0.14, bar.alongX ? 0.14 : bar.length);
        this.dummy.rotation.set(0, 0, 0);
        this.dummy.updateMatrix();
        railMesh.setMatrixAt(index, this.dummy.matrix);
      }
      postMesh.instanceMatrix.needsUpdate = true;
      railMesh.instanceMatrix.needsUpdate = true;
      parent.add(postMesh, railMesh);
    };
    buildRailings(this.amenitiesZone, [
      { alongX: false, fixed: -5.8, start: 58, end: 110 },
      { alongX: false, fixed: 5.8, start: 58, end: 110 },
    ]);
    buildRailings(this.rideZone, [
      { alongX: true, fixed: -62.3, start: -35, end: -6 },
      { alongX: true, fixed: -62.3, start: 6, end: 35 },
      { alongX: true, fixed: -53.7, start: -35, end: -6 },
      { alongX: true, fixed: -53.7, start: 6, end: 35 },
    ]);

    const cartPositions = [{ x: -100, z: 61 }, { x: 104, z: 86 }];
    const carts = new THREE.InstancedMesh(this.boxGeometry, this.boardwalkMaterial, cartPositions.length);
    const cartCounters = new THREE.InstancedMesh(this.boxGeometry, this.yellowMaterial, cartPositions.length);
    const cartCanopies = new THREE.InstancedMesh(this.boxGeometry, this.cyanMaterial, cartPositions.length);
    const cartWheels = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.28, 0.28, 0.18, 8),
      this.darkMaterial,
      cartPositions.length * 4,
    );
    for (let index = 0; index < cartPositions.length; index++) {
      const cart = cartPositions[index];
      this.dummy.position.set(cart.x, 0.74, cart.z);
      this.dummy.scale.set(3.2, 1.2, 2.1);
      this.dummy.rotation.set(0, 0, 0);
      this.dummy.updateMatrix();
      carts.setMatrixAt(index, this.dummy.matrix);
      this.dummy.position.set(cart.x, 1.4, cart.z);
      this.dummy.scale.set(3.4, 0.12, 2.3);
      this.dummy.updateMatrix();
      cartCounters.setMatrixAt(index, this.dummy.matrix);
      this.dummy.position.set(cart.x, 2.05, cart.z);
      this.dummy.scale.set(3.5, 0.16, 2.4);
      this.dummy.updateMatrix();
      cartCanopies.setMatrixAt(index, this.dummy.matrix);
      for (let wheel = 0; wheel < 4; wheel++) {
        const sideX = wheel < 2 ? -1 : 1;
        const sideZ = wheel % 2 === 0 ? -1 : 1;
        this.dummy.position.set(cart.x + sideX * 1.25, 0.42, cart.z + sideZ * 0.9);
        this.dummy.rotation.set(0, 0, Math.PI / 2);
        this.dummy.scale.set(1, 1, 1);
        this.dummy.updateMatrix();
        cartWheels.setMatrixAt(index * 4 + wheel, this.dummy.matrix);
      }
    }
    carts.instanceMatrix.needsUpdate = true;
    cartCounters.instanceMatrix.needsUpdate = true;
    cartCanopies.instanceMatrix.needsUpdate = true;
    cartWheels.instanceMatrix.needsUpdate = true;
    this.amenitiesZone.add(carts, cartCounters, cartCanopies, cartWheels);
  }

  private addPatternedPath(
    parent: THREE.Group,
    x: number,
    z: number,
    length: number,
    width: number,
    alongX: boolean,
  ): void {
    const plankSpacing = 2.2;
    const plankCount = Math.max(1, Math.floor(length / plankSpacing));
    const planks = new THREE.InstancedMesh(this.boxGeometry, this.plankMaterial, plankCount);
    for (let index = 0; index < plankCount; index++) {
      const offset = -length / 2 + (index + 0.5) * (length / plankCount);
      this.dummy.position.set(x + (alongX ? offset : 0), 0.3, z + (alongX ? 0 : offset));
      this.dummy.scale.set(alongX ? plankSpacing * 0.88 : width, 0.08, alongX ? width : plankSpacing * 0.88);
      this.dummy.updateMatrix();
      planks.setMatrixAt(index, this.dummy.matrix);
    }
    planks.instanceMatrix.needsUpdate = true;
    parent.add(planks);
  }

  private addBox(
    parent: THREE.Group,
    material: THREE.Material,
    x: number,
    y: number,
    z: number,
    width: number,
    height: number,
    depth: number,
  ): THREE.Mesh {
    const mesh = new THREE.Mesh(this.boxGeometry, material);
    mesh.position.set(x, y, z);
    mesh.scale.set(width, height, depth);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }

  private isNear(x: number, z: number, point: THREE.Vector3, radius: number): boolean {
    const dx = x - point.x;
    const dz = z - point.z;
    return dx * dx + dz * dz <= radius * radius;
  }
}
