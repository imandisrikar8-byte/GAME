import * as THREE from 'three';
import { Audio } from './Audio';
import { CharacterMesh } from './CharacterMesh';
import { Player } from './Player';
import { WATERPARK_CENTER_X, WATERPARK_CENTER_Z } from './WaterparkLayout';
import { World } from './World';

type Hoop = {
  x: number;
  y: number;
  z: number;
  backboardZ: number;
  rim: THREE.Mesh;
};

type SportPrompt = {
  key: 'E' | 'F' | 'M' | 'RMB' | 'LMB';
  action: string;
  name: string;
};

type MatchSport = 'basketball' | 'football';
type MatchPhase = 'idle' | 'playing' | 'cutscene' | 'victory';
type MatchAgent = {
  character: CharacterMesh;
  team: 0 | 1;
  lane: -1 | 1;
};

type BurstParticle = {
  mesh: THREE.Mesh;
  velocity: THREE.Vector3;
  remaining: number;
};

type StaticBoxTransform = {
  x: number;
  y: number;
  z: number;
  width: number;
  height: number;
  depth: number;
  rotationY: number;
};

type ShotMode = 'basketball' | 'football' | null;

const BASKETBALL_CENTER = new THREE.Vector3(-74, 0, 92);
const SOCCER_CENTER = new THREE.Vector3(72, 0, 101);
const BASKETBALL_HALF_WIDTH = 17;
const BASKETBALL_HALF_LENGTH = 10;
const SOCCER_HALF_WIDTH = 34;
const SOCCER_HALF_LENGTH = 21;
const SOCCER_GOAL_HALF_WIDTH = 4;
const SOCCER_GOAL_HEIGHT = 2.8;
const MATCH_PLAY_DURATION = 16;
const MATCH_CUTSCENE_DURATION = 8;
const MATCH_VICTORY_DURATION = 4.8;
const MATCH_REWARD = 500;

export class SportsCourtsZone {
  readonly root = new THREE.Group();
  private readonly world: World;
  private readonly audio: Audio;
  private readonly basketballCourt = new THREE.Group();
  private readonly soccerCourt = new THREE.Group();
  private readonly boxGeometry = new THREE.BoxGeometry(1, 1, 1);
  private readonly staticBoxes = new Map<THREE.Group, Map<THREE.Material, StaticBoxTransform[]>>();
  private readonly boxDummy = new THREE.Object3D();
  private readonly lineMaterial = new THREE.LineBasicMaterial({ color: 0xf3f7ed });
  private readonly courtMaterial = new THREE.MeshLambertMaterial({ color: 0x285765 });
  private readonly courtAccentMaterial = new THREE.MeshLambertMaterial({ color: 0xf1ba57 });
  private readonly soccerGrassMaterial = new THREE.MeshLambertMaterial({ color: 0x39794e });
  private readonly fenceMaterial = new THREE.MeshLambertMaterial({ color: 0x354c56 });
  private readonly goalMaterial = new THREE.MeshLambertMaterial({
    color: 0xf1eee2,
    emissive: 0x152428,
    emissiveIntensity: 0.12,
  });
  private readonly rimMaterial = new THREE.MeshLambertMaterial({
    color: 0xf07846,
    emissive: 0x9b2b16,
    emissiveIntensity: 0.35,
  });
  private readonly basketballBall = new THREE.Group();
  private readonly football = new THREE.Group();
  private readonly basketballVelocity = new THREE.Vector3();
  private readonly footballVelocity = new THREE.Vector3();
  private readonly previousBallPosition = new THREE.Vector3();
  private readonly localPlayerPosition = new THREE.Vector3();
  private readonly playerDelta = new THREE.Vector3();
  private readonly shotDirection = new THREE.Vector3();
  private readonly normal = new THREE.Vector3();
  private readonly burstParticles: BurstParticle[] = [];
  private readonly hoops: Hoop[] = [];
  private readonly goalPosts: THREE.Vector3[] = [];
  private readonly previousPlayerPosition = new THREE.Vector3();
  private readonly matchActors: MatchAgent[] = [];
  private readonly matchSpectators: CharacterMesh[] = [];
  private readonly matchCameraFocus = new THREE.Vector3();
  private readonly matchWorldPosition = new THREE.Vector3();
  private readonly matchShotStart = new THREE.Vector3();
  private readonly matchShotEnd = new THREE.Vector3();
  private readonly matchPassStart = new THREE.Vector3();
  private readonly matchPassEnd = new THREE.Vector3();
  private readonly matchPlayerLocal = new THREE.Vector3();
  private readonly ballRadiusBasketball = 0.31;
  private readonly ballRadiusFootball = 0.25;
  private readonly burstGeometry = new THREE.SphereGeometry(0.095, 6, 5);
  private readonly burstMaterial = new THREE.MeshBasicMaterial({
    color: 0xffe98a,
    transparent: true,
    depthWrite: false,
  });
  private readonly ballSpawn = new THREE.Vector3(
    BASKETBALL_CENTER.x - 2.8,
    0.34 + 0.31,
    BASKETBALL_CENTER.z,
  );
  private readonly onMatchWin: (amount: number, label: string) => void;
  private rootCullDistance = 160;
  private courtCullDistance = 130;
  private basketballHeld = false;
  private shotMode: ShotMode = null;
  private shotCharge = 0;
  private basketballScoredThisShot = false;
  private basketballResetRemaining = 0;
  private basketballScore = 0;
  private basketballStreak = 0;
  private bestBasketballStreak = 0;
  private matchActive = false;
  private matchRemaining = 0;
  private matchElapsed = 0;
  private cutsceneElapsed = 0;
  private victoryRemaining = 0;
  private matchPhase: MatchPhase = 'idle';
  private matchSport: MatchSport | null = null;
  private matchPlayerScore = 0;
  private matchOpponentScore = 0;
  private opponentScored = false;
  private winningPlayScored = false;
  private soccerScore = 0;
  private kickoffRemaining = 0;
  private playerKickCooldown = 0;
  private scoreToast = '';
  private scoreToastRemaining = 0;
  private rimFlashRemaining = 0;
  private animationTime = 0;
  private hasPreviousPlayerPosition = false;
  private simulationFrame = 0;
  private distantSimulationElapsed = 0;

  constructor(world: World, audio: Audio, onMatchWin: (amount: number, label: string) => void) {
    this.world = world;
    this.audio = audio;
    this.onMatchWin = onMatchWin;
    this.root.position.set(WATERPARK_CENTER_X, 0, WATERPARK_CENTER_Z);
    this.buildWalkways();
    this.buildBasketballCourt();
    this.buildSoccerCourt();
    this.flushStaticBoxes();
    this.createEffectPool();
    this.createMatchRoster();
    this.root.add(this.basketballCourt, this.soccerCourt);
    this.world.scene.add(this.root);
  }

  get matchIsActive(): boolean {
    return this.matchActive;
  }

  get isCutsceneActive(): boolean {
    return this.matchPhase === 'cutscene';
  }

  get isChargingShot(): boolean {
    return this.shotMode !== null;
  }

  getInteractionPrompt(position: THREE.Vector3, driving: boolean): SportPrompt | null {
    if (driving) return null;
    this.toLocal(position, this.localPlayerPosition);

    if (this.matchPhase === 'cutscene' || this.matchPhase === 'victory') return null;
    if (this.matchPhase === 'playing') {
      return {
        key: 'M',
        action: 'CANCEL MATCH',
        name: this.matchSport === 'basketball' ? 'STREET BASKETBALL' : 'STREET FOOTBALL',
      };
    }

    if (this.basketballHeld) {
      return { key: 'F', action: 'SHOOT HOOP · LEFT CLICK · E DROP · M MATCH', name: 'STREET BASKETBALL' };
    }
    const basketDistanceSq = this.basketballBall.position.distanceToSquared(this.localPlayerPosition);
    if (basketDistanceSq <= 3.2 * 3.2) {
      return { key: 'E', action: 'PICK UP BALL · M START MATCH', name: 'STREET BASKETBALL' };
    }
    if (this.isNearBasketballCourt(this.localPlayerPosition.x, this.localPlayerPosition.z, 7)) {
      return { key: 'M', action: 'START MATCH', name: 'STREET BASKETBALL' };
    }

    const soccerDistanceSq = this.football.position.distanceToSquared(this.localPlayerPosition);
    if (this.isInsideSoccerPitch(this.localPlayerPosition.x, this.localPlayerPosition.z, 5)) {
      return soccerDistanceSq <= 4.2 * 4.2
        ? { key: 'M', action: 'START MATCH · E KICK OFF', name: 'STREET FOOTBALL' }
        : { key: 'M', action: 'START MATCH', name: 'STREET FOOTBALL' };
    }
    return null;
  }

  get matchHudText(): string {
    if (this.matchPhase === 'idle') return '';
    const sportName = this.matchSport === 'basketball' ? 'BASKETBALL' : 'FOOTBALL';
    const clockText = `${Math.floor(this.matchRemaining / 60)}:${Math.ceil(this.matchRemaining % 60)
      .toString()
      .padStart(2, '0')}`;
    if (this.matchPhase === 'playing') {
      return `${sportName} · HOME ${this.matchPlayerScore} — ${this.matchOpponentScore} AWAY · ${clockText}`;
    }
    if (this.matchPhase === 'cutscene') {
      return `${sportName} · FINAL PLAY · HOME ${this.matchPlayerScore} — ${this.matchOpponentScore} AWAY`;
    }
    return `${sportName} · FINAL ${this.matchPlayerScore} — ${this.matchOpponentScore}`;
  }

  get victoryBannerText(): string {
    return this.matchPhase === 'victory' ? `VICTORY · ${this.matchSport?.toUpperCase()} MATCH WON` : '';
  }

  get victoryRewardText(): string {
    return this.matchPhase === 'victory' ? `+$${MATCH_REWARD} · SCORE ${this.matchPlayerScore}–${this.matchOpponentScore}` : '';
  }

  getHudText(position: THREE.Vector3): string {
    if (this.matchPhase !== 'idle') return this.matchHudText;
    if (this.scoreToastRemaining > 0) return this.scoreToast;
    this.toLocal(position, this.localPlayerPosition);
    const basketDistance = this.localPlayerPosition.distanceToSquared(BASKETBALL_CENTER);
    const soccerDistance = this.localPlayerPosition.distanceToSquared(SOCCER_CENTER);
    if (soccerDistance <= this.courtCullDistance * this.courtCullDistance) {
      const minutes = Math.floor(this.matchRemaining / 60);
      const seconds = Math.ceil(this.matchRemaining % 60).toString().padStart(2, '0');
      return `STREET FOOTBALL · ${this.soccerScore} GOALS · ${minutes}:${seconds}`;
    }
    if (basketDistance <= this.courtCullDistance * this.courtCullDistance) {
      return `BASKETBALL · ${this.basketballScore} MADE · STREAK ${this.basketballStreak} · BEST ${this.bestBasketballStreak}`;
    }
    return '';
  }

  handleKey(code: string, player: Player, position: THREE.Vector3, driving: boolean): boolean {
    if (this.matchPhase === 'cutscene') {
      if (code === 'Space' || code === 'Escape') this.finishMatchVictory(player);
      return true;
    }
    if (driving || player.isDriving) return false;
    this.toLocal(position, this.localPlayerPosition);

    if (code === 'KeyM') {
      if (this.matchPhase === 'playing') {
        this.cancelMatch(player, 'MATCH CANCELLED');
        return true;
      }
      if (this.matchPhase === 'victory') return true;
      if (this.isNearBasketballCourt(this.localPlayerPosition.x, this.localPlayerPosition.z, 7)) {
        this.startMatch('basketball');
        return true;
      }
      if (this.isInsideSoccerPitch(this.localPlayerPosition.x, this.localPlayerPosition.z, 5)) {
        this.startMatch('football');
        return true;
      }
      return false;
    }
    if (code === 'KeyF') {
      if (this.basketballHeld
        && this.localPlayerPosition.distanceToSquared(BASKETBALL_CENTER) <= 28 * 28) {
        this.beginShot(position, player.root.rotation.y);
        this.releaseShot(new THREE.Vector3());
        return true;
      }
      if (this.isInsideSoccerPitch(this.localPlayerPosition.x, this.localPlayerPosition.z, 3)
        && this.football.position.distanceToSquared(this.localPlayerPosition) <= 4.5 * 4.5) {
        this.shotMode = 'football';
        this.shotCharge = 0;
        return true;
      }
      return false;
    }

    if (code !== 'KeyE') return false;

    if (this.basketballHeld && this.localPlayerPosition.distanceToSquared(BASKETBALL_CENTER) <= 28 * 28) {
      this.basketballHeld = false;
      this.basketballBall.position.set(
        this.localPlayerPosition.x + Math.sin(player.root.rotation.y) * 0.7,
        this.ballRadiusBasketball + 0.34,
        this.localPlayerPosition.z - Math.cos(player.root.rotation.y) * 0.7,
      );
      this.basketballVelocity.set(0, 0, 0);
      return true;
    }

    if (!this.basketballHeld
      && this.basketballBall.position.distanceToSquared(this.localPlayerPosition) <= 3.2 * 3.2) {
      this.basketballHeld = true;
      this.basketballVelocity.set(0, 0, 0);
      return true;
    }

    if (this.football.position.distanceToSquared(this.localPlayerPosition) <= 4.2 * 4.2) {
      if (this.matchPhase === 'playing') {
        this.cancelMatch(player, 'MATCH CANCELLED');
      } else if (this.matchPhase === 'idle') {
        this.startMatch('football');
      } else {
        return false;
      }
      return true;
    }
    return false;
  }

  beginShot(position: THREE.Vector3, cameraYaw: number): boolean {
    if (this.matchPhase === 'cutscene') return false;
    if (this.basketballHeld) {
      this.shotMode = 'basketball';
      this.shotCharge = 0;
      this.localPlayerPosition.set(
        position.x - WATERPARK_CENTER_X,
        position.y,
        position.z - WATERPARK_CENTER_Z,
      );
      const frontX = Math.sin(cameraYaw);
      const frontZ = -Math.cos(cameraYaw);
      this.basketballBall.position.set(
        this.localPlayerPosition.x + frontX * 0.58,
        this.localPlayerPosition.y + 1.36,
        this.localPlayerPosition.z + frontZ * 0.58,
      );
      return true;
    }

    this.toLocal(position, this.localPlayerPosition);
    const soccerDistanceSq = this.football.position.distanceToSquared(this.localPlayerPosition);
    if (soccerDistanceSq > 4.5 * 4.5
      || !this.isInsideSoccerPitch(this.localPlayerPosition.x, this.localPlayerPosition.z, 3)) {
      return false;
    }
    this.shotMode = 'football';
    this.shotCharge = 0;
    return true;
  }

  releaseShot(direction: THREE.Vector3): boolean {
    if (!this.shotMode) return false;
    this.shotDirection.copy(direction).normalize();
    const charge = Math.min(1.25, this.shotCharge);
    if (this.shotMode === 'basketball') {
      let target: Hoop | null = null;
      let closestDistance = Infinity;
      for (const hoop of this.hoops) {
        const dx = hoop.x - this.basketballBall.position.x;
        const dz = hoop.z - this.basketballBall.position.z;
        const distance = dx * dx + dz * dz;
        if (distance < closestDistance) {
          target = hoop;
          closestDistance = distance;
        }
      }
      if (target) {
        const dx = target.x - this.basketballBall.position.x;
        const dz = target.z - this.basketballBall.position.z;
        const distance = Math.sqrt(dx * dx + dz * dz);
        const flightTime = THREE.MathUtils.clamp(distance / 8.5, 0.8, 2.2);
        this.basketballVelocity.set(
          dx / flightTime,
          (target.y - this.basketballBall.position.y + 4.905 * flightTime * flightTime) / flightTime,
          dz / flightTime,
        ).clampLength(0, 18);
      }
      this.basketballHeld = false;
      this.basketballScoredThisShot = false;
      this.basketballResetRemaining = 0;
    } else {
      const power = 12 + charge * 9;
      this.footballVelocity.copy(this.shotDirection).multiplyScalar(power);
      if (this.footballVelocity.y < 0.8) this.footballVelocity.y = 0.8;
      this.playerKickCooldown = 0.36;
    }
    this.shotMode = null;
    this.shotCharge = 0;
    return true;
  }

  setDistanceCulling(rootDistance: number, courtDistance = rootDistance * 0.61): void {
    this.rootCullDistance = Math.max(0, rootDistance);
    this.courtCullDistance = Math.max(0, courtDistance);
  }

  update(deltaTime: number, player: Player, playerPosition = player.position): void {
    const dt = Math.min(deltaTime, 0.05);
    this.simulationFrame++;
    this.toLocal(playerPosition, this.localPlayerPosition);
    if (this.matchPhase === 'victory') {
      this.victoryRemaining = Math.max(0, this.victoryRemaining - dt);
      if (this.victoryRemaining === 0) {
        this.matchPhase = 'idle';
        this.matchSport = null;
      }
    }

    if (this.matchPhase === 'playing' && this.matchSport) {
      const activeCenter = this.matchSport === 'basketball' ? BASKETBALL_CENTER : SOCCER_CENTER;
      const leaveRadius = this.matchSport === 'basketball' ? 42 : 54;
      if (this.localPlayerPosition.distanceToSquared(activeCenter) > leaveRadius * leaveRadius) {
        this.cancelMatch(player, 'MATCH ABANDONED');
      }
    }

    const basketballDistanceSq = this.localPlayerPosition.distanceToSquared(BASKETBALL_CENTER);
    const soccerDistanceSq = this.localPlayerPosition.distanceToSquared(SOCCER_CENTER);
    const closestDistanceSq = Math.min(basketballDistanceSq, soccerDistanceSq);
    const activeMatch = this.matchPhase === 'playing' || this.matchPhase === 'cutscene';
    const fullSimulation = activeMatch
      || closestDistanceSq <= 55 * 55
      || this.basketballHeld
      || this.shotMode !== null;
    let physicsDelta = 0;
    if (fullSimulation) {
      physicsDelta = dt;
      this.distantSimulationElapsed = 0;
    } else if (closestDistanceSq <= 130 * 130) {
      this.distantSimulationElapsed += dt;
      if (this.simulationFrame % 3 === 0) {
        physicsDelta = this.distantSimulationElapsed;
        this.distantSimulationElapsed = 0;
      }
    } else {
      this.distantSimulationElapsed = 0;
    }
    const nearCourts = activeMatch || closestDistanceSq <= this.rootCullDistance * this.rootCullDistance;
    this.root.visible = nearCourts;
    if (!nearCourts) {
      this.animationTime += dt;
      this.scoreToastRemaining = Math.max(0, this.scoreToastRemaining - dt);
      if (this.scoreToastRemaining === 0) this.scoreToast = '';
      this.playerKickCooldown = Math.max(0, this.playerKickCooldown - dt);
      if (physicsDelta > 0) {
        this.updateBasketball(physicsDelta, this.localPlayerPosition, cameraYawOf(player));
        this.updateFootball(physicsDelta, player, playerPosition);
      }
      this.hasPreviousPlayerPosition = false;
      return;
    }

    this.basketballCourt.visible = (activeMatch && this.matchSport === 'basketball')
      || basketballDistanceSq <= this.courtCullDistance * this.courtCullDistance;
    this.soccerCourt.visible = (activeMatch && this.matchSport === 'football')
      || soccerDistanceSq <= this.courtCullDistance * this.courtCullDistance;
    this.animationTime += dt;
    this.scoreToastRemaining = Math.max(0, this.scoreToastRemaining - dt);
    if (this.scoreToastRemaining === 0) this.scoreToast = '';
    this.rimFlashRemaining = Math.max(0, this.rimFlashRemaining - dt);
    this.rimMaterial.emissiveIntensity = this.rimFlashRemaining > 0
      ? 0.35 + Math.sin(this.animationTime * 32) * 0.65
      : 0.35;
    this.playerKickCooldown = Math.max(0, this.playerKickCooldown - dt);

    if (this.shotMode) this.shotCharge = Math.min(1.25, this.shotCharge + dt);
    if (this.matchPhase === 'cutscene') {
      this.updateMatchCutscene(dt, player);
      this.updateMatchActors(dt);
      this.updateBurstParticles(dt);
      return;
    }
    if (physicsDelta > 0) {
      if (this.basketballCourt.visible) {
        this.updateBasketball(physicsDelta, this.localPlayerPosition, cameraYawOf(player));
      }
      if (this.soccerCourt.visible) this.updateFootball(physicsDelta, player, playerPosition);
    }
    if (activeMatch) this.updateMatchActors(dt);
    this.updateBurstParticles(dt);
    this.previousPlayerPosition.copy(this.localPlayerPosition);
    this.hasPreviousPlayerPosition = true;

    if (this.matchPhase === 'playing') this.updateMatchClock(dt, player);
  }

  getCinematicCameraPose(position: THREE.Vector3, target: THREE.Vector3, up: THREE.Vector3): boolean {
    if (this.matchPhase !== 'cutscene' || !this.matchSport) return false;
    const center = this.matchSport === 'basketball' ? BASKETBALL_CENTER : SOCCER_CENTER;
    const ball = this.matchSport === 'basketball' ? this.basketballBall : this.football;
    const time = this.cutsceneElapsed;
    if (time < 1.6) {
      this.matchCameraFocus.copy(this.matchPlayerLocal).setY(1.15);
    } else if (time < 5.2) {
      this.matchCameraFocus.copy(ball.position);
    } else {
      this.matchCameraFocus.copy(this.matchShotEnd);
    }

    let offsetX = -6;
    let offsetY = 3.6;
    let offsetZ = 7.5;
    if (time >= 1.6 && time < 5.2) {
      offsetX = -5.2;
      offsetY = 2.8;
      offsetZ = 4.6;
    } else if (time >= 5.2) {
      offsetX = -3;
      offsetY = 5.2;
      offsetZ = 9;
    }
    position.set(
      WATERPARK_CENTER_X + this.matchCameraFocus.x + offsetX,
      this.matchCameraFocus.y + offsetY,
      WATERPARK_CENTER_Z + this.matchCameraFocus.z + offsetZ,
    );
    target.set(
      WATERPARK_CENTER_X + this.matchCameraFocus.x,
      this.matchCameraFocus.y + 0.35,
      WATERPARK_CENTER_Z + this.matchCameraFocus.z,
    );
    up.set(0, 1, 0);
    return true;
  }

  private createMatchRoster(): void {
    const playerLooks = [
      { outfit: 0x287a96, accent: 0x51d5d0, pants: 0x263346 },
      { outfit: 0x397d91, accent: 0xf1ba57, pants: 0x28384a },
    ];
    const opponentLooks = [
      { outfit: 0x9a3e59, accent: 0xf2bc73, pants: 0x392c42 },
      { outfit: 0x5b4b92, accent: 0x68d4ed, pants: 0x292a42 },
    ];
    for (let index = 0; index < 4; index++) {
      const team = index < 2 ? 0 : 1;
      const character = new CharacterMesh(
        this.world.scene,
        `${team === 0 ? 'Home' : 'Away'} court player ${index % 2 + 1}`,
        team === 0 ? playerLooks[index] : opponentLooks[index - 2],
        new THREE.Vector3(),
      );
      character.root.visible = false;
      this.basketballCourt.add(character.root);
      this.matchActors.push({ character, team: team as 0 | 1, lane: index % 2 === 0 ? -1 : 1 });
    }

    for (let index = 0; index < 2; index++) {
      const spectator = new CharacterMesh(
        this.world.scene,
        `Match supporter ${index + 1}`,
        {
          outfit: index === 0 ? 0x423e7c : 0x9a5570,
          accent: index === 0 ? 0x65d6e8 : 0xffc267,
          pants: 0x29354b,
        },
        new THREE.Vector3(),
      );
      spectator.root.visible = false;
      this.basketballCourt.add(spectator.root);
      this.matchSpectators.push(spectator);
    }
  }

  private startMatch(sport: MatchSport): void {
    this.matchSport = sport;
    this.matchPhase = 'playing';
    this.matchActive = true;
    this.matchRemaining = MATCH_PLAY_DURATION;
    this.matchElapsed = 0;
    this.cutsceneElapsed = 0;
    this.victoryRemaining = 0;
    this.matchPlayerScore = 0;
    this.matchOpponentScore = 0;
    this.opponentScored = false;
    this.winningPlayScored = false;
    this.scoreToast = `${sport === 'basketball' ? 'BASKETBALL' : 'FOOTBALL'} MATCH · 16 SECONDS`;
    this.scoreToastRemaining = 3;
    this.shotMode = null;
    this.shotCharge = 0;
    this.basketballHeld = false;
    this.basketballVelocity.set(0, 0, 0);
    this.footballVelocity.set(0, 0, 0);
    this.kickoffRemaining = 0;
    this.resetBasketball();
    this.resetFootball();
    this.hasPreviousPlayerPosition = false;
    this.positionMatchRoster(sport);
  }

  private positionMatchRoster(sport: MatchSport): void {
    const center = sport === 'basketball' ? BASKETBALL_CENTER : SOCCER_CENTER;
    const court = sport === 'basketball' ? this.basketballCourt : this.soccerCourt;
    for (let index = 0; index < this.matchActors.length; index++) {
      const actor = this.matchActors[index];
      court.add(actor.character.root);
      const homeSide = actor.team === 0 ? -1 : 1;
      const xOffset = sport === 'basketball' ? 8.5 : 12;
      const zOffset = sport === 'basketball' ? 4.2 : 7.5;
      actor.character.root.position.set(
        center.x + homeSide * xOffset,
        0,
        center.z + actor.lane * zOffset,
      );
      actor.character.root.rotation.set(0, actor.team === 0 ? -Math.PI / 2 : Math.PI / 2, 0);
      actor.character.setLowDetail(false);
      actor.character.root.visible = true;
    }

    for (let index = 0; index < this.matchSpectators.length; index++) {
      const spectator = this.matchSpectators[index];
      court.add(spectator.root);
      const sideline = sport === 'basketball' ? 20 : 36;
      spectator.root.position.set(center.x + (index === 0 ? -sideline : sideline), 0, center.z + (index === 0 ? -5 : 5));
      spectator.root.rotation.set(0, index === 0 ? Math.PI / 2 : -Math.PI / 2, 0);
      spectator.setLowDetail(false);
      spectator.root.visible = true;
    }
  }

  private updateMatchClock(deltaTime: number, player: Player): void {
    this.matchElapsed += deltaTime;
    this.matchRemaining = Math.max(0, this.matchRemaining - deltaTime);
    if (!this.opponentScored && this.matchElapsed >= 5.5) {
      this.opponentScored = true;
      this.matchOpponentScore++;
      this.scoreToast = 'AWAY TEAM SCORES · LAST PLAY COMING UP';
      this.scoreToastRemaining = 2.4;
    }
    if (this.matchRemaining === 0) this.beginMatchCutscene(player);
  }

  private beginMatchCutscene(player: Player): void {
    if (!this.matchSport || this.matchPhase !== 'playing') return;
    this.matchPhase = 'cutscene';
    this.matchActive = true;
    this.matchRemaining = 0;
    this.cutsceneElapsed = 0;
    this.matchOpponentScore = Math.max(this.matchOpponentScore, this.matchPlayerScore);
    this.winningPlayScored = false;
    this.shotMode = null;
    this.shotCharge = 0;
    this.basketballHeld = false;
    this.basketballVelocity.set(0, 0, 0);
    this.footballVelocity.set(0, 0, 0);

    const center = this.matchSport === 'basketball' ? BASKETBALL_CENTER : SOCCER_CENTER;
    const footballMatch = this.matchSport === 'football';
    this.matchShotStart.set(
      center.x - (footballMatch ? 4.5 : 4),
      footballMatch ? 0.9 : 1.3,
      center.z + (footballMatch ? 4.5 : 1.8),
    );
    if (footballMatch) {
      this.matchShotEnd.set(
        center.x + 2.35,
        1.6,
        center.z - SOCCER_HALF_LENGTH - 0.7,
      );
      this.matchPassStart.set(center.x - 17, 0.9, center.z + 7);
    } else {
      const hoop = this.hoops[0];
      this.matchShotEnd.set(hoop.x, hoop.y, hoop.z);
      this.matchPassStart.set(center.x - 13, 1.25, center.z + 5.5);
    }
    this.matchPassEnd.copy(this.matchShotStart);
    player.beginCinematic();
  }

  private updateMatchCutscene(deltaTime: number, player: Player): void {
    if (!this.matchSport) return;
    this.cutsceneElapsed += deltaTime;
    const time = this.cutsceneElapsed;
    const center = this.matchSport === 'basketball' ? BASKETBALL_CENTER : SOCCER_CENTER;
    const footballMatch = this.matchSport === 'football';
    const playerStartX = center.x - (footballMatch ? 8 : 7);
    const playerStartZ = center.z + (footballMatch ? 8 : 5);
    const runProgress = THREE.MathUtils.smoothstep(time, 0, 1.2);
    if (time < 1.6) {
      this.matchPlayerLocal.set(
        THREE.MathUtils.lerp(playerStartX, this.matchShotStart.x, runProgress),
        0,
        THREE.MathUtils.lerp(playerStartZ, this.matchShotStart.z, runProgress),
      );
    } else {
      this.matchPlayerLocal.set(this.matchShotStart.x, 0, this.matchShotStart.z + 0.35);
    }
    const action = time < 0.85 ? 'dribble' : time < 1.65 ? 'pass' : time < 5.2 ? 'shoot' : 'celebrate';
    this.toWorld(this.matchPlayerLocal, this.matchWorldPosition);
    player.setCinematicPose(this.matchWorldPosition, 0, action, time);

    const ball = footballMatch ? this.football : this.basketballBall;
    if (time < 0.85) {
      const bounce = Math.abs(Math.sin(time * 10)) * (footballMatch ? 0.28 : 0.48);
      ball.position.set(
        this.matchPlayerLocal.x + 0.55,
        (footballMatch ? 0.28 + this.ballRadiusFootball : 0.34 + this.ballRadiusBasketball) + bounce,
        this.matchPlayerLocal.z - 0.35,
      );
    } else if (time < 1.65) {
      const passProgress = THREE.MathUtils.smoothstep(time, 0.85, 1.65);
      ball.position.lerpVectors(this.matchPassStart, this.matchPassEnd, passProgress);
      ball.position.y += Math.sin(passProgress * Math.PI) * (footballMatch ? 1.2 : 1.45);
    } else if (time < 5.2) {
      const shotProgress = THREE.MathUtils.smoothstep(time, 1.65, 5.2);
      ball.position.lerpVectors(this.matchShotStart, this.matchShotEnd, shotProgress);
      ball.position.y += Math.sin(shotProgress * Math.PI) * (footballMatch ? 2.4 : 2.65);
    } else {
      ball.position.copy(this.matchShotEnd);
      if (!this.winningPlayScored) {
        this.winningPlayScored = true;
        this.matchPlayerScore = this.matchOpponentScore + 1;
        if (footballMatch) this.soccerScore++;
        else this.basketballScore++;
        this.rimFlashRemaining = footballMatch ? this.rimFlashRemaining : 0.9;
        this.spawnBurst(ball.position, this.burstParticles.length);
        this.audio.playMallChime();
        this.scoreToast = footballMatch ? 'TOP CORNER · MATCH WINNER!' : 'BUZZER BEATER · MATCH WINNER!';
        this.scoreToastRemaining = 3;
      }
    }
    if (time >= MATCH_CUTSCENE_DURATION) this.finishMatchVictory(player);
  }

  private updateMatchActors(deltaTime: number): void {
    if (!this.matchSport || (this.matchPhase !== 'playing' && this.matchPhase !== 'cutscene')) return;
    const center = this.matchSport === 'basketball' ? BASKETBALL_CENTER : SOCCER_CENTER;
    const footballMatch = this.matchSport === 'football';
    const ball = footballMatch ? this.football.position : this.basketballBall.position;
    const maxX = center.x + (footballMatch ? SOCCER_HALF_WIDTH - 2 : BASKETBALL_HALF_WIDTH - 2);
    const minX = center.x - (footballMatch ? SOCCER_HALF_WIDTH - 2 : BASKETBALL_HALF_WIDTH - 2);
    const maxZ = center.z + (footballMatch ? SOCCER_HALF_LENGTH - 2 : BASKETBALL_HALF_LENGTH - 2);
    const minZ = center.z - (footballMatch ? SOCCER_HALF_LENGTH - 2 : BASKETBALL_HALF_LENGTH - 2);
    const celebrating = this.matchPhase === 'cutscene' && this.cutsceneElapsed >= 5.2;

    for (const actor of this.matchActors) {
      const position = actor.character.root.position;
      let targetX = THREE.MathUtils.clamp(
        center.x + (actor.team === 0 ? -7 : 7) + (ball.x - center.x) * 0.2,
        minX,
        maxX,
      );
      let targetZ = THREE.MathUtils.clamp(ball.z + actor.lane * (footballMatch ? 4 : 3), minZ, maxZ);
      if (this.matchPhase === 'cutscene' && actor.team === 0 && this.cutsceneElapsed < 1.65) {
        targetX = this.matchPassStart.x;
        targetZ = this.matchPassStart.z + actor.lane * 1.2;
      } else if (celebrating && actor.team === 0) {
        targetX = center.x + actor.lane * 5;
        targetZ = center.z + 1;
      }

      const dx = targetX - position.x;
      const dz = targetZ - position.z;
      const distance = Math.hypot(dx, dz);
      const speed = this.matchPhase === 'playing' ? 3.4 : 2.2;
      if (distance > 0.06) {
        const step = Math.min(distance, speed * deltaTime);
        position.x += (dx / distance) * step;
        position.z += (dz / distance) * step;
        actor.character.root.rotation.y = Math.atan2(-dx, -dz);
      }
      actor.character.update(
        deltaTime,
        distance > 0.06 ? speed : 0,
        false,
        false,
        celebrating && actor.team === 0,
      );
    }

    for (let index = 0; index < this.matchSpectators.length; index++) {
      this.matchSpectators[index].update(deltaTime, 0, celebrating, false, celebrating);
    }
  }

  private finishMatchVictory(player: Player): void {
    if (!this.matchSport || this.matchPhase !== 'cutscene') return;
    const sportName = this.matchSport === 'basketball' ? 'BASKETBALL' : 'FOOTBALL';
    if (!this.winningPlayScored) {
      this.matchPlayerScore = Math.max(this.matchPlayerScore, this.matchOpponentScore + 1);
      this.winningPlayScored = true;
    }
    player.finishCinematic();
    this.matchActive = false;
    this.matchPhase = 'victory';
    this.victoryRemaining = MATCH_VICTORY_DURATION;
    this.hideMatchRoster();
    this.basketballHeld = false;
    this.shotMode = null;
    this.shotCharge = 0;
    this.resetBasketball();
    this.resetFootball();
    this.onMatchWin(MATCH_REWARD, `${sportName} MATCH WON`);
    this.scoreToast = `VICTORY · ${sportName} MATCH WON`;
    this.scoreToastRemaining = MATCH_VICTORY_DURATION;
    this.audio.playMallChime();
  }

  private cancelMatch(player: Player, message: string): void {
    if (this.matchPhase === 'cutscene') player.finishCinematic();
    this.matchPhase = 'idle';
    this.matchSport = null;
    this.matchActive = false;
    this.matchRemaining = 0;
    this.matchElapsed = 0;
    this.victoryRemaining = 0;
    this.hideMatchRoster();
    this.basketballHeld = false;
    this.shotMode = null;
    this.shotCharge = 0;
    this.resetBasketball();
    this.resetFootball();
    this.scoreToast = message;
    this.scoreToastRemaining = 2.6;
  }

  private hideMatchRoster(): void {
    for (const actor of this.matchActors) actor.character.root.visible = false;
    for (const spectator of this.matchSpectators) spectator.root.visible = false;
  }

  private isNearBasketballCourt(x: number, z: number, padding: number): boolean {
    return Math.abs(x - BASKETBALL_CENTER.x) <= BASKETBALL_HALF_WIDTH + padding
      && Math.abs(z - BASKETBALL_CENTER.z) <= BASKETBALL_HALF_LENGTH + padding;
  }

  private toWorld(local: THREE.Vector3, target: THREE.Vector3): THREE.Vector3 {
    return target.set(
      local.x + WATERPARK_CENTER_X,
      local.y,
      local.z + WATERPARK_CENTER_Z,
    );
  }

  private buildWalkways(): void {
    this.addWalkway(new THREE.Vector3(0, 0.16, 49), new THREE.Vector3(-69, 0.16, 77));
    this.addWalkway(new THREE.Vector3(0, 0.16, 49), new THREE.Vector3(67, 0.16, 77));
  }

  private buildBasketballCourt(): void {
    const cx = BASKETBALL_CENTER.x;
    const cz = BASKETBALL_CENTER.z;
    const floorTop = 0.34;
    this.addBox(
      this.basketballCourt,
      this.courtMaterial,
      cx,
      floorTop - 0.1,
      cz,
      BASKETBALL_HALF_WIDTH * 2,
      0.2,
      BASKETBALL_HALF_LENGTH * 2,
    );
    const lineY = floorTop + 0.015;
    this.addBox(this.basketballCourt, this.lineMaterial, cx, lineY, cz - BASKETBALL_HALF_LENGTH, 34, 0.035, 0.12);
    this.addBox(this.basketballCourt, this.lineMaterial, cx, lineY, cz + BASKETBALL_HALF_LENGTH, 34, 0.035, 0.12);
    this.addBox(this.basketballCourt, this.lineMaterial, cx - BASKETBALL_HALF_WIDTH, lineY, cz, 0.12, 0.035, 20);
    this.addBox(this.basketballCourt, this.lineMaterial, cx + BASKETBALL_HALF_WIDTH, lineY, cz, 0.12, 0.035, 20);
    this.addBox(this.basketballCourt, this.lineMaterial, cx, lineY, cz, 0.12, 0.035, 20);
    this.addCircle(this.basketballCourt, cx, lineY, cz, 2.1, 48);
    for (const sign of [-1, 1]) {
      const baselineZ = cz + sign * BASKETBALL_HALF_LENGTH;
      const hoopZ = cz + sign * (BASKETBALL_HALF_LENGTH - 2.8);
      const boardZ = cz + sign * (BASKETBALL_HALF_LENGTH - 0.65);
      this.addBox(this.basketballCourt, this.lineMaterial, cx, lineY, cz + sign * 6.1, 7.4, 0.035, 0.12);
      this.addBox(this.basketballCourt, this.lineMaterial, cx - 3.65, lineY, cz + sign * 8.05, 0.12, 0.035, 3.9);
      this.addBox(this.basketballCourt, this.lineMaterial, cx + 3.65, lineY, cz + sign * 8.05, 0.12, 0.035, 3.9);

      this.addBox(this.basketballCourt, this.fenceMaterial, cx, 1.9, baselineZ - sign * 0.38, 0.16, 3.8, 0.18);
      this.addBox(this.basketballCourt, this.goalMaterial, cx, 3.92, boardZ, 2.5, 1.45, 0.16);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.045, 6, 28), this.rimMaterial);
      rim.rotation.x = Math.PI / 2;
      rim.position.set(cx, 3.05, hoopZ);
      this.basketballCourt.add(rim);
      this.hoops.push({ x: cx, y: 3.05, z: hoopZ, backboardZ: boardZ, rim });
    }

    const sphere = new THREE.Mesh(
      new THREE.SphereGeometry(this.ballRadiusBasketball, 16, 12),
      new THREE.MeshLambertMaterial({ color: 0xe87529 }),
    );
    const seamMaterial = new THREE.MeshBasicMaterial({ color: 0x291e1a });
    const seamA = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.012, 4, 24), seamMaterial);
    seamA.rotation.x = Math.PI / 2;
    const seamB = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.012, 4, 24), seamMaterial);
    const seamC = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.012, 4, 24), seamMaterial);
    seamC.rotation.y = Math.PI / 2;
    this.basketballBall.add(sphere, seamA, seamB, seamC);
    this.basketballBall.position.copy(this.ballSpawn);
    this.basketballCourt.add(this.basketballBall);
  }

  private buildSoccerCourt(): void {
    const cx = SOCCER_CENTER.x;
    const cz = SOCCER_CENTER.z;
    const floorTop = 0.28;
    this.addBox(
      this.soccerCourt,
      this.soccerGrassMaterial,
      cx,
      floorTop - 0.1,
      cz,
      SOCCER_HALF_WIDTH * 2,
      0.2,
      SOCCER_HALF_LENGTH * 2,
    );
    const lineY = floorTop + 0.018;
    this.addBox(this.soccerCourt, this.lineMaterial, cx, lineY, cz - SOCCER_HALF_LENGTH, 68, 0.035, 0.12);
    this.addBox(this.soccerCourt, this.lineMaterial, cx, lineY, cz + SOCCER_HALF_LENGTH, 68, 0.035, 0.12);
    this.addBox(this.soccerCourt, this.lineMaterial, cx - SOCCER_HALF_WIDTH, lineY, cz, 0.12, 0.035, 42);
    this.addBox(this.soccerCourt, this.lineMaterial, cx + SOCCER_HALF_WIDTH, lineY, cz, 0.12, 0.035, 42);
    this.addBox(this.soccerCourt, this.lineMaterial, cx, lineY, cz, 0.12, 0.035, 42);
    this.addCircle(this.soccerCourt, cx, lineY, cz, 4.5, 48);

    for (let postIndex = 0; postIndex <= 12; postIndex++) {
      const z = cz - SOCCER_HALF_LENGTH + postIndex * 3.5;
      for (const side of [-1, 1]) {
        this.addBox(this.soccerCourt, this.fenceMaterial, cx + side * (SOCCER_HALF_WIDTH + 0.35), 1.65, z, 0.16, 3.3, 0.16);
      }
    }
    for (const side of [-1, 1]) {
      this.addBox(this.soccerCourt, this.fenceMaterial, cx + side * 17, 1.65, cz - SOCCER_HALF_LENGTH - 0.28, 34, 3.3, 0.16);
      this.addBox(this.soccerCourt, this.fenceMaterial, cx + side * 17, 1.65, cz + SOCCER_HALF_LENGTH + 0.28, 34, 3.3, 0.16);
      this.buildGoal(cx, cz + side * SOCCER_HALF_LENGTH, side);
    }

    this.football.add(new THREE.Mesh(
      new THREE.SphereGeometry(this.ballRadiusFootball, 14, 10),
      new THREE.MeshLambertMaterial({ color: 0xf1eee5 }),
    ));
    const patchGeometry = new THREE.SphereGeometry(0.052, 6, 5);
    const patchMaterial = new THREE.MeshLambertMaterial({ color: 0x20262c });
    for (let index = 0; index < 8; index++) {
      const angle = (index / 8) * Math.PI * 2;
      const patch = new THREE.Mesh(patchGeometry, patchMaterial);
      patch.position.set(Math.cos(angle) * 0.18, Math.sin(angle * 2) * 0.12, Math.sin(angle) * 0.18);
      this.football.add(patch);
    }
    this.resetFootball();
    this.soccerCourt.add(this.football);
  }

  private buildGoal(cx: number, lineZ: number, side: number): void {
    const netZ = lineZ + side * 2.6;
    for (const xSign of [-1, 1]) {
      const postX = cx + xSign * SOCCER_GOAL_HALF_WIDTH;
      this.addBox(this.soccerCourt, this.goalMaterial, postX, SOCCER_GOAL_HEIGHT / 2, lineZ, 0.16, SOCCER_GOAL_HEIGHT, 0.16);
      this.goalPosts.push(new THREE.Vector3(postX, 0, lineZ));
    }
    this.addBox(this.soccerCourt, this.goalMaterial, cx, SOCCER_GOAL_HEIGHT, lineZ, SOCCER_GOAL_HALF_WIDTH * 2 + 0.16, 0.16, 0.16);
    this.addBox(this.soccerCourt, this.fenceMaterial, cx, 1.35, netZ, SOCCER_GOAL_HALF_WIDTH * 2, 2.7, 0.12);
    this.addBox(this.soccerCourt, this.fenceMaterial, cx - SOCCER_GOAL_HALF_WIDTH, 1.35, lineZ + side * 1.3, 0.12, 2.7, 2.6);
    this.addBox(this.soccerCourt, this.fenceMaterial, cx + SOCCER_GOAL_HALF_WIDTH, 1.35, lineZ + side * 1.3, 0.12, 2.7, 2.6);
  }

  private createEffectPool(): void {
    for (let index = 0; index < 20; index++) {
      const mesh = new THREE.Mesh(this.burstGeometry, this.burstMaterial);
      mesh.visible = false;
      this.root.add(mesh);
      this.burstParticles.push({
        mesh,
        velocity: new THREE.Vector3(),
        remaining: 0,
      });
    }
  }

  private updateBasketball(deltaTime: number, playerPosition: THREE.Vector3, cameraYaw: number): void {
    if (this.basketballHeld) {
      const frontX = Math.sin(cameraYaw);
      const frontZ = -Math.cos(cameraYaw);
      this.basketballBall.position.set(
        playerPosition.x + frontX * 0.58,
        playerPosition.y + 1.28 + Math.abs(Math.sin(this.animationTime * 8)) * 0.38,
        playerPosition.z + frontZ * 0.58,
      );
      return;
    }
    if (this.basketballResetRemaining > 0) {
      this.basketballResetRemaining = Math.max(0, this.basketballResetRemaining - deltaTime);
      if (this.basketballResetRemaining === 0) this.resetBasketball();
      return;
    }

    if (this.hasPreviousPlayerPosition && deltaTime > 0) {
      this.playerDelta.subVectors(playerPosition, this.previousPlayerPosition);
      const movementLengthSq = this.playerDelta.x * this.playerDelta.x + this.playerDelta.z * this.playerDelta.z;
      if (movementLengthSq > 0.0004
        && this.basketballBall.position.distanceToSquared(playerPosition) < 0.92 * 0.92) {
        const movementLength = Math.sqrt(movementLengthSq);
        this.playerDelta.x /= movementLength;
        this.playerDelta.z /= movementLength;
        const pushSpeed = THREE.MathUtils.clamp(movementLength / deltaTime * 0.82, 1.4, 8);
        this.basketballBall.position.set(
          playerPosition.x + this.playerDelta.x * 0.88,
          0.34 + this.ballRadiusBasketball,
          playerPosition.z + this.playerDelta.z * 0.88,
        );
        this.basketballVelocity.x = THREE.MathUtils.lerp(this.basketballVelocity.x, this.playerDelta.x * pushSpeed, 0.52);
        this.basketballVelocity.z = THREE.MathUtils.lerp(this.basketballVelocity.z, this.playerDelta.z * pushSpeed, 0.52);
        this.basketballVelocity.y = Math.max(0, this.basketballVelocity.y * 0.35);
      }
    }

    this.previousBallPosition.copy(this.basketballBall.position);
    this.basketballVelocity.y -= 9.8 * deltaTime;
    this.basketballBall.position.addScaledVector(this.basketballVelocity, deltaTime);
    this.basketballVelocity.x *= Math.exp(-0.16 * deltaTime);
    this.basketballVelocity.z *= Math.exp(-0.16 * deltaTime);

    for (const hoop of this.hoops) {
      if (!this.basketballScoredThisShot
        && this.previousBallPosition.y > hoop.y
        && this.basketballBall.position.y <= hoop.y
        && this.basketballVelocity.y < 0
        && Math.hypot(this.basketballBall.position.x - hoop.x, this.basketballBall.position.z - hoop.z) < 0.38) {
        this.basketballScoredThisShot = true;
        this.basketballScore++;
        this.basketballStreak++;
        this.bestBasketballStreak = Math.max(this.bestBasketballStreak, this.basketballStreak);
        if (this.matchPhase === 'playing' && this.matchSport === 'basketball') this.matchPlayerScore++;
        this.scoreToast = `SWISH · ${this.basketballScore} MADE · STREAK ${this.basketballStreak}`;
        this.scoreToastRemaining = 3;
        this.rimFlashRemaining = 0.65;
        this.basketballResetRemaining = 0.85;
        this.spawnBurst(this.basketballBall.position, 12);
        this.onMatchWin(10, 'BASKETBALL HOOP');
        this.audio.playCourtScore();
        break;
      }
      const hoopDx = this.basketballBall.position.x - hoop.x;
      const hoopDz = this.basketballBall.position.z - hoop.z;
      const rimDistance = Math.hypot(hoopDx, hoopDz);
      const rimPenetration = this.ballRadiusBasketball + 0.075 - Math.abs(rimDistance - 0.58);
      if (rimDistance > 0.001
        && rimPenetration > 0
        && Math.abs(this.basketballBall.position.y - hoop.y) < this.ballRadiusBasketball + 0.075) {
        const radialSign = rimDistance < 0.58 ? -1 : 1;
        this.normal.set(
          hoopDx / rimDistance * radialSign,
          0,
          hoopDz / rimDistance * radialSign,
        );
        this.basketballBall.position.addScaledVector(this.normal, rimPenetration);
        const impactSpeed = this.basketballVelocity.dot(this.normal);
        if (impactSpeed < 0) {
          this.basketballVelocity.addScaledVector(this.normal, -1.55 * impactSpeed);
          this.basketballVelocity.y = Math.max(this.basketballVelocity.y, 0.45);
        }
      }
      const crossedBoard = (
        this.previousBallPosition.z - hoop.backboardZ
      ) * (this.basketballBall.position.z - hoop.backboardZ) <= 0;
      if (crossedBoard
        && Math.abs(this.basketballBall.position.x - hoop.x) < 1.35
        && this.basketballBall.position.y > 2.35
        && this.basketballBall.position.y < 4.8) {
        this.basketballVelocity.z *= -0.55;
        this.basketballBall.position.z = hoop.backboardZ - Math.sign(this.basketballVelocity.z || 1) * 0.12;
      }
    }

    const minX = BASKETBALL_CENTER.x - BASKETBALL_HALF_WIDTH + this.ballRadiusBasketball;
    const maxX = BASKETBALL_CENTER.x + BASKETBALL_HALF_WIDTH - this.ballRadiusBasketball;
    const minZ = BASKETBALL_CENTER.z - BASKETBALL_HALF_LENGTH + this.ballRadiusBasketball;
    const maxZ = BASKETBALL_CENTER.z + BASKETBALL_HALF_LENGTH - this.ballRadiusBasketball;
    if (this.basketballBall.position.x < minX || this.basketballBall.position.x > maxX) {
      this.basketballBall.position.x = THREE.MathUtils.clamp(this.basketballBall.position.x, minX, maxX);
      this.basketballVelocity.x *= -0.56;
    }
    if (this.basketballBall.position.z < minZ || this.basketballBall.position.z > maxZ) {
      this.basketballBall.position.z = THREE.MathUtils.clamp(this.basketballBall.position.z, minZ, maxZ);
      this.basketballVelocity.z *= -0.56;
    }
    const floorY = 0.34 + this.ballRadiusBasketball;
    if (this.basketballBall.position.y < floorY) {
      this.basketballBall.position.y = floorY;
      this.basketballVelocity.y = Math.abs(this.basketballVelocity.y) * 0.48;
      this.basketballVelocity.x *= 0.8;
      this.basketballVelocity.z *= 0.8;
      if (this.basketballVelocity.lengthSq() < 0.12) {
        this.basketballVelocity.set(0, 0, 0);
        if (!this.basketballScoredThisShot) this.basketballStreak = 0;
      }
    }
    this.basketballBall.rotation.x += this.basketballVelocity.z * deltaTime;
    this.basketballBall.rotation.z -= this.basketballVelocity.x * deltaTime;
  }

  private updateFootball(deltaTime: number, player: Player, playerPosition: THREE.Vector3): void {
    if (this.kickoffRemaining > 0) {
      this.kickoffRemaining = Math.max(0, this.kickoffRemaining - deltaTime);
      if (this.kickoffRemaining === 0) this.resetFootball();
      return;
    }

    this.toLocal(playerPosition, this.localPlayerPosition);
    if (this.hasPreviousPlayerPosition && this.playerKickCooldown === 0) {
      this.playerDelta.subVectors(this.localPlayerPosition, this.previousPlayerPosition);
      const playerSpeedSq = this.playerDelta.lengthSq();
      const distanceSq = this.football.position.distanceToSquared(this.localPlayerPosition);
      if (playerSpeedSq > 0.0004 && distanceSq < 0.68 * 0.68) {
        this.playerDelta.normalize();
        const strength = player.isSprinting ? 4.1 : 2.4;
        this.footballVelocity.addScaledVector(this.playerDelta, strength);
        this.footballVelocity.y = Math.max(this.footballVelocity.y, 0.8);
        this.playerKickCooldown = 0.32;
      }
    }

    this.previousBallPosition.copy(this.football.position);
    this.footballVelocity.y -= 9.8 * deltaTime;
    this.football.position.addScaledVector(this.footballVelocity, deltaTime);
    this.footballVelocity.x *= Math.exp(-0.24 * deltaTime);
    this.footballVelocity.z *= Math.exp(-0.24 * deltaTime);

    const northLine = SOCCER_CENTER.z - SOCCER_HALF_LENGTH;
    const southLine = SOCCER_CENTER.z + SOCCER_HALF_LENGTH;
    const goalMouth = Math.abs(this.football.position.x - SOCCER_CENTER.x) < SOCCER_GOAL_HALF_WIDTH - this.ballRadiusFootball * 0.35;
    const belowCrossbar = this.football.position.y < SOCCER_GOAL_HEIGHT - this.ballRadiusFootball * 0.3;
    const northGoal = this.previousBallPosition.z > northLine
      && this.football.position.z <= northLine
      && goalMouth
      && belowCrossbar;
    const southGoal = this.previousBallPosition.z < southLine
      && this.football.position.z >= southLine
      && goalMouth
      && belowCrossbar;
    if (northGoal || southGoal) {
      if (this.matchPhase === 'playing' && this.matchSport === 'football') {
        this.soccerScore++;
        this.matchPlayerScore++;
        this.scoreToast = `GOAL! STREET FOOTBALL · ${this.soccerScore}`;
        this.scoreToastRemaining = 3.5;
        this.spawnBurst(this.football.position, 18);
        this.kickoffRemaining = 0.9;
      } else {
        this.football.position.z = northGoal ? northLine - 0.3 : southLine + 0.3;
      }
      this.onMatchWin(10, 'FOOTBALL GOAL');
      this.audio.playCourtScore();
    }

    this.collideWithGoalPosts();
    const floorY = 0.28 + this.ballRadiusFootball;
    if (this.football.position.y < floorY) {
      this.football.position.y = floorY;
      this.footballVelocity.y = Math.abs(this.footballVelocity.y) * 0.46;
      this.footballVelocity.x *= 0.82;
      this.footballVelocity.z *= 0.82;
      if (this.footballVelocity.lengthSq() < 0.16) this.footballVelocity.set(0, 0, 0);
    }
    this.collideWithPitchBounds();
    this.football.rotation.x += this.footballVelocity.z * deltaTime * 2;
    this.football.rotation.z -= this.footballVelocity.x * deltaTime * 2;
  }

  private collideWithGoalPosts(): void {
    for (const post of this.goalPosts) {
      if (this.football.position.y > SOCCER_GOAL_HEIGHT + this.ballRadiusFootball) continue;
      this.normal.set(
        this.football.position.x - post.x,
        0,
        this.football.position.z - post.z,
      );
      const distanceSq = this.normal.lengthSq();
      const minimumDistance = this.ballRadiusFootball + 0.11;
      if (distanceSq <= 0 || distanceSq >= minimumDistance * minimumDistance) continue;
      this.normal.normalize();
      this.football.position.x = post.x + this.normal.x * minimumDistance;
      this.football.position.z = post.z + this.normal.z * minimumDistance;
      const towardPost = this.footballVelocity.dot(this.normal);
      if (towardPost < 0) this.footballVelocity.addScaledVector(this.normal, -1.6 * towardPost);
    }

    const nearCrossbar = Math.abs(this.football.position.y - SOCCER_GOAL_HEIGHT) < this.ballRadiusFootball + 0.1;
    const acrossGoal = Math.abs(this.football.position.x - SOCCER_CENTER.x) < SOCCER_GOAL_HALF_WIDTH;
    const nearEitherLine = this.goalPosts.some((post) => Math.abs(this.football.position.z - post.z) < this.ballRadiusFootball + 0.12);
    if (nearCrossbar && acrossGoal && nearEitherLine && this.footballVelocity.y > 0) {
      this.football.position.y = SOCCER_GOAL_HEIGHT - this.ballRadiusFootball - 0.1;
      this.footballVelocity.y *= -0.48;
    }
  }

  private collideWithPitchBounds(): void {
    const radius = this.ballRadiusFootball;
    const minX = SOCCER_CENTER.x - SOCCER_HALF_WIDTH + radius;
    const maxX = SOCCER_CENTER.x + SOCCER_HALF_WIDTH - radius;
    if (this.football.position.x < minX || this.football.position.x > maxX) {
      this.football.position.x = THREE.MathUtils.clamp(this.football.position.x, minX, maxX);
      this.footballVelocity.x *= -0.62;
    }

    const northLine = SOCCER_CENTER.z - SOCCER_HALF_LENGTH;
    const southLine = SOCCER_CENTER.z + SOCCER_HALF_LENGTH;
    const inGoalMouth = Math.abs(this.football.position.x - SOCCER_CENTER.x) < SOCCER_GOAL_HALF_WIDTH - radius * 0.3
      && this.football.position.y < SOCCER_GOAL_HEIGHT - radius * 0.3;
    if (this.football.position.z < northLine + radius && !(inGoalMouth && this.football.position.z > northLine - 3)) {
      this.football.position.z = northLine + radius;
      this.footballVelocity.z = Math.abs(this.footballVelocity.z) * 0.62;
    }
    if (this.football.position.z > southLine - radius && !(inGoalMouth && this.football.position.z < southLine + 3)) {
      this.football.position.z = southLine - radius;
      this.footballVelocity.z = -Math.abs(this.footballVelocity.z) * 0.62;
    }
    if (inGoalMouth && this.football.position.z < northLine - 3) {
      this.football.position.z = northLine - 3;
      this.footballVelocity.z = Math.abs(this.footballVelocity.z) * 0.55;
    }
    if (inGoalMouth && this.football.position.z > southLine + 3) {
      this.football.position.z = southLine + 3;
      this.footballVelocity.z = -Math.abs(this.footballVelocity.z) * 0.55;
    }
  }

  private spawnBurst(position: THREE.Vector3, count: number): void {
    let spawned = 0;
    for (const particle of this.burstParticles) {
      if (particle.remaining > 0) continue;
      particle.remaining = 0.62 + Math.random() * 0.25;
      particle.mesh.visible = true;
      particle.mesh.position.copy(position);
      particle.velocity.set(
        (Math.random() - 0.5) * 5,
        1.6 + Math.random() * 4.4,
        (Math.random() - 0.5) * 5,
      );
      spawned++;
      if (spawned >= count) break;
    }
  }

  private updateBurstParticles(deltaTime: number): void {
    for (const particle of this.burstParticles) {
      if (particle.remaining <= 0) continue;
      particle.remaining = Math.max(0, particle.remaining - deltaTime);
      particle.velocity.y -= 7 * deltaTime;
      particle.mesh.position.addScaledVector(particle.velocity, deltaTime);
      particle.mesh.scale.setScalar(Math.max(0.01, particle.remaining));
      particle.mesh.visible = particle.remaining > 0;
    }
  }

  private resetBasketball(): void {
    this.basketballBall.position.copy(this.ballSpawn);
    this.basketballBall.rotation.set(0, 0, 0);
    this.basketballVelocity.set(0, 0, 0);
    this.basketballScoredThisShot = false;
    this.basketballResetRemaining = 0;
  }

  private resetFootball(): void {
    this.football.position.set(SOCCER_CENTER.x, 0.28 + this.ballRadiusFootball, SOCCER_CENTER.z);
    this.football.rotation.set(0, 0, 0);
    this.footballVelocity.set(0, 0, 0);
  }

  private addWalkway(start: THREE.Vector3, end: THREE.Vector3): void {
    const deltaX = end.x - start.x;
    const deltaZ = end.z - start.z;
    const length = Math.hypot(deltaX, deltaZ);
    this.addBox(
      this.root,
      this.courtAccentMaterial,
      (start.x + end.x) / 2,
      0.18,
      (start.z + end.z) / 2,
      length,
      0.2,
      4.6,
      -Math.atan2(deltaZ, deltaX),
    );
  }

  private addCircle(parent: THREE.Group, x: number, y: number, z: number, radius: number, segments: number): void {
    const points: THREE.Vector3[] = [];
    for (let index = 0; index < segments; index++) {
      const angle = (index / segments) * Math.PI * 2;
      points.push(new THREE.Vector3(x + Math.cos(angle) * radius, y, z + Math.sin(angle) * radius));
    }
    const geometry = new THREE.BufferGeometry().setFromPoints(points);
    parent.add(new THREE.LineLoop(geometry, this.lineMaterial));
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
    rotationY = 0,
  ): void {
    let materialBatches = this.staticBoxes.get(parent);
    if (!materialBatches) {
      materialBatches = new Map();
      this.staticBoxes.set(parent, materialBatches);
    }
    let transforms = materialBatches.get(material);
    if (!transforms) {
      transforms = [];
      materialBatches.set(material, transforms);
    }
    transforms.push({ x, y, z, width, height, depth, rotationY });
  }

  private flushStaticBoxes(): void {
    for (const [parent, materialBatches] of this.staticBoxes) {
      for (const [material, transforms] of materialBatches) {
        const mesh = new THREE.InstancedMesh(this.boxGeometry, material, transforms.length);
        mesh.instanceMatrix.setUsage(THREE.StaticDrawUsage);
        transforms.forEach((transform, index) => {
          this.boxDummy.position.set(transform.x, transform.y, transform.z);
          this.boxDummy.rotation.set(0, transform.rotationY, 0);
          this.boxDummy.scale.set(transform.width, transform.height, transform.depth);
          this.boxDummy.updateMatrix();
          mesh.setMatrixAt(index, this.boxDummy.matrix);
        });
        mesh.computeBoundingSphere();
        mesh.castShadow = false;
        mesh.receiveShadow = false;
        parent.add(mesh);
      }
    }
    this.staticBoxes.clear();
  }

  private isInsideSoccerPitch(x: number, z: number, padding = 0): boolean {
    return Math.abs(x - SOCCER_CENTER.x) <= SOCCER_HALF_WIDTH + padding
      && Math.abs(z - SOCCER_CENTER.z) <= SOCCER_HALF_LENGTH + padding;
  }

  private toLocal(position: THREE.Vector3, target: THREE.Vector3): THREE.Vector3 {
    return target.set(
      position.x - WATERPARK_CENTER_X,
      position.y,
      position.z - WATERPARK_CENTER_Z,
    );
  }
}

function cameraYawOf(player: Player): number {
  return player.root.rotation.y;
}
