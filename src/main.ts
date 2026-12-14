import * as THREE from 'three';
import { Audio } from './Audio';
import { BankHeistZone } from './BankHeistZone';
import { EAST_DISTRICT_ROAD_CENTERS_X, EAST_DISTRICT_ROAD_CENTERS_Z, ROAD_CENTERS } from './CityLayout';
import { MallManager } from './MallManager';
import { NPCManager } from './NPCManager';
import { Player } from './Player';
import { PlayableCourtsZone } from './PlayableCourtsZone';
import { SportsCourtsZone } from './SportsCourtsZone';
import { StreetChaos } from './StreetChaos';
import { StreetEvents } from './StreetEvents';
import { SunnySideMissions } from './SunnySideMissions';
import { TrafficManager } from './TrafficManager';
import { WaterparkZone } from './WaterparkZone';
import { World } from './World';
import { SUNNY_SIDE_LANDMARK_PLOTS } from './SunnySideLandmarks';
import type { SunnySideAction } from './SunnySideLandmarks';
import { TWIN_CITY_HUD_NAME, TWIN_CITY_OFFSET_X } from './TwinCity';
import './style.css';

function requireElement<T extends HTMLElement>(selector: string): T {
  const element = document.querySelector<T>(selector);
  if (!element) throw new Error(`The game UI element "${selector}" could not be initialized.`);
  return element;
}

function createContactShadow(): THREE.Mesh {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Unable to create the player contact shadow texture.');
  const gradient = context.createRadialGradient(32, 32, 3, 32, 32, 32);
  gradient.addColorStop(0, 'rgba(7, 12, 21, 0.42)');
  gradient.addColorStop(0.42, 'rgba(7, 12, 21, 0.22)');
  gradient.addColorStop(1, 'rgba(7, 12, 21, 0)');
  context.fillStyle = gradient;
  context.fillRect(0, 0, canvas.width, canvas.height);
  const texture = new THREE.CanvasTexture(canvas);
  const material = new THREE.MeshBasicMaterial({
    map: texture,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
    toneMapped: false,
  });
  const shadow = new THREE.Mesh(new THREE.CircleGeometry(1, 24), material);
  shadow.rotation.x = -Math.PI / 2;
  shadow.scale.set(0.58, 0.86, 1);
  shadow.renderOrder = 1;
  shadow.frustumCulled = false;
  return shadow;
}

const game = requireElement<HTMLDivElement>('#game');
const titleScreen = requireElement<HTMLElement>('#title-screen');
const playButton = requireElement<HTMLButtonElement>('#play-button');
const coordinates = requireElement<HTMLElement>('#coordinates');
const staminaFill = requireElement<HTMLDivElement>('#stamina-fill');
const staminaValue = requireElement<HTMLElement>('#stamina-value');
const timeOfDayLabel = requireElement<HTMLButtonElement>('#time-of-day');
const weatherToggle = requireElement<HTMLButtonElement>('#weather-toggle');
const radioHud = requireElement<HTMLElement>('#radio-hud');
const radioStation = requireElement<HTMLElement>('#radio-station');
const minimap = requireElement<HTMLElement>('#minimap');
const minimapCanvas = requireElement<HTMLCanvasElement>('#minimap-canvas');
const radarContext = (() => {
  const context = minimapCanvas.getContext('2d');
  if (!context) throw new Error('Unable to create the city radar canvas.');
  return context;
})();
const districtName = requireElement<HTMLElement>('#district-name');
const fpsCounter = requireElement<HTMLElement>('#fps-counter');
const weaponHud = requireElement<HTMLDivElement>('#weapon-hud');
const weaponAmmo = requireElement<HTMLElement>('#weapon-ammo');
const weaponState = requireElement<HTMLElement>('#weapon-state');
const weaponToast = requireElement<HTMLDivElement>('#weapon-toast');
const cashTotal = requireElement<HTMLElement>('#cash-total');
const cashToast = requireElement<HTMLElement>('#cash-toast');
const wantedLevel = requireElement<HTMLElement>('#wanted-level');
const wantedTier = requireElement<HTMLElement>('#wanted-tier');
const wantedHeatValue = requireElement<HTMLElement>('#wanted-heat-value');
const wantedHeatFill = requireElement<HTMLDivElement>('#wanted-heat-fill');
const bribeHint = requireElement<HTMLElement>('#bribe-hint');
const healthValue = requireElement<HTMLElement>('#health-value');
const healthFill = requireElement<HTMLDivElement>('#health-fill');
const armorValue = requireElement<HTMLElement>('#armor-value');
const armorFill = requireElement<HTMLDivElement>('#armor-fill');
const damageFlash = requireElement<HTMLDivElement>('#damage-flash');
const crosshair = requireElement<HTMLDivElement>('#crosshair');
const heatToast = requireElement<HTMLDivElement>('#heat-toast');
const streetEventAlert = requireElement<HTMLDivElement>('#street-event-alert');
const status = requireElement<HTMLElement>('#status');
const districtMissionHud = requireElement<HTMLElement>('#district-mission-hud');
const districtMissionName = requireElement<HTMLElement>('#district-mission-name');
const districtMissionObjective = requireElement<HTMLElement>('#district-mission-objective');
const districtMissionReward = requireElement<HTMLElement>('#district-mission-reward');
const districtMissionTimer = requireElement<HTMLElement>('#district-mission-timer');
const vehiclePrompt = requireElement<HTMLDivElement>('#vehicle-prompt');
const vehiclePromptAction = requireElement<HTMLElement>('#vehicle-prompt-action');
const nearbyVehicle = requireElement<HTMLElement>('#nearby-vehicle');
const drinkPrompt = requireElement<HTMLDivElement>('#drink-prompt');
const advaitShout = requireElement<HTMLDivElement>('#advait-shout');
const neonTint = requireElement<HTMLDivElement>('#neon-tint');
const mallPrompt = requireElement<HTMLDivElement>('#mall-prompt');
const mallPromptAction = requireElement<HTMLElement>('#mall-prompt-action');
const mallPromptName = requireElement<HTMLElement>('#mall-prompt-name');
const metroPrompt = requireElement<HTMLDivElement>('#metro-prompt');
const metroPromptAction = requireElement<HTMLElement>('#metro-prompt-action');
const metroPromptName = requireElement<HTMLElement>('#metro-prompt-name');
const metroHud = requireElement<HTMLElement>('#metro-hud');
const metroHudText = requireElement<HTMLElement>('#metro-hud-text');
const metroTransition = requireElement<HTMLDivElement>('#metro-transition');
const metroSelector = requireElement<HTMLElement>('#metro-selector');
const metroCurrentStop = requireElement<HTMLElement>('#metro-current-stop');
const airportPrompt = requireElement<HTMLDivElement>('#airport-prompt');
const airportPromptAction = requireElement<HTMLElement>('#airport-prompt-action');
const airportPromptName = requireElement<HTMLElement>('#airport-prompt-name');
const bankPrompt = requireElement<HTMLDivElement>('#bank-prompt');
const bankPromptAction = requireElement<HTMLElement>('#bank-prompt-action');
const bankPromptName = requireElement<HTMLElement>('#bank-prompt-name');
const bankHeistHud = requireElement<HTMLDivElement>('#bank-heist-hud');
const bankHeistTitle = requireElement<HTMLElement>('#bank-heist-title');
const bankHeistText = requireElement<HTMLElement>('#bank-heist-text');
const bankHeistFill = requireElement<HTMLDivElement>('#bank-heist-fill');
const bankHeistProgress = requireElement<HTMLDivElement>('#bank-heist-progress');
const waterparkPrompt = requireElement<HTMLDivElement>('#waterpark-prompt');
const waterparkPromptAction = requireElement<HTMLElement>('#waterpark-prompt-action');
const waterparkPromptName = requireElement<HTMLElement>('#waterpark-prompt-name');
const waterparkArcadeHud = requireElement<HTMLDivElement>('#waterpark-arcade-hud');
const waterparkArcadeText = requireElement<HTMLElement>('#waterpark-arcade-text');
const mallFloorLabel = requireElement<HTMLElement>('#mall-floor-label');
const mallBanner = requireElement<HTMLDivElement>('#mall-banner');
const mallElevator = requireElement<HTMLElement>('#mall-elevator');
const mallElevatorClose = requireElement<HTMLButtonElement>('#mall-elevator-close');
const driveHud = requireElement<HTMLElement>('#drive-hud');
const footControls = requireElement<HTMLElement>('#foot-controls');
const driveControls = requireElement<HTMLElement>('#drive-controls');
const vehicleSpeed = requireElement<HTMLElement>('#vehicle-speed');
const vehicleAltitude = requireElement<HTMLElement>('#vehicle-altitude');
const vehicleKind = requireElement<HTMLElement>('#vehicle-kind');
const vehicleDurabilityValue = requireElement<HTMLElement>('#vehicle-durability-value');
const vehicleDurabilityFill = requireElement<HTMLDivElement>('#vehicle-durability-fill');
const driveStatus = requireElement<HTMLElement>('#drive-status');
const driveMainKey = requireElement<HTMLElement>('#drive-main-key');
const driveSpaceLabel = requireElement<HTMLElement>('#drive-space-label');
const driveBoostLabel = requireElement<HTMLElement>('#drive-boost-label');
const coastalPrompt = requireElement<HTMLDivElement>('#coastal-prompt');
const coastalPromptKey = requireElement<HTMLElement>('#coastal-prompt-key');
const coastalPromptAction = requireElement<HTMLElement>('#coastal-prompt-action');
const coastalPromptName = requireElement<HTMLElement>('#coastal-prompt-name');
const coastalHud = requireElement<HTMLElement>('#coastal-hud');
const coastalFishCount = requireElement<HTMLElement>('#coastal-fish-count');
const coastalFishEarnings = requireElement<HTMLElement>('#coastal-fish-earnings');
const coastalFishLog = requireElement<HTMLElement>('#coastal-fish-log');
const coastalBanner = requireElement<HTMLDivElement>('#coastal-banner');
const npcPrompt = requireElement<HTMLDivElement>('#npc-prompt');
const npcPromptKey = requireElement<HTMLElement>('#npc-prompt-key');
const npcPromptAction = requireElement<HTMLElement>('#npc-prompt-action');
const npcPromptName = requireElement<HTMLElement>('#npc-prompt-name');
const vipDialogue = requireElement<HTMLElement>('#vip-dialogue');
const vipDialogueLine = requireElement<HTMLElement>('#vip-dialogue-line');
const vipBoostTime = requireElement<HTMLElement>('#vip-boost-time');
const vipDialogueClose = requireElement<HTMLButtonElement>('#vip-dialogue-close');

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(1);
renderer.setSize(window.innerWidth, window.innerHeight);
Object.defineProperty(window, '__modiRenderStats', {
  configurable: true,
  get: () => renderer.info.render,
});
renderer.shadowMap.enabled = false;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.9;
game.appendChild(renderer.domElement);

const world = new World();
Object.defineProperty(window, '__modiSceneDiagnostics', {
  configurable: true,
  get: () => {
    const roots = new Map<string, number>();
    world.scene.traverseVisible((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      let root: THREE.Object3D = object;
      while (root.parent && root.parent !== world.scene) root = root.parent;
      const name = root.name || root.type;
      roots.set(name, (roots.get(name) ?? 0) + 1);
    });
    return Array.from(roots.entries()).sort((first, second) => second[1] - first[1]);
  },
});
world.initializeAtmosphere(renderer);
timeOfDayLabel.textContent = world.timeOfDayLabel;
const player = new Player(world);
player.setMachineGunEquipped(true);
const playerContactShadow = createContactShadow();
world.scene.add(playerContactShadow);
const audio = new Audio();
const traffic = new TrafficManager(world, audio);
const npcManager = new NPCManager(world, audio);
const sunnySideMissions = new SunnySideMissions(world);
const rivalCityMissions = new SunnySideMissions(world, TWIN_CITY_OFFSET_X);
const mallManager = new MallManager(world, audio);
const waterpark = new WaterparkZone(world);
const sportsCourts = new SportsCourtsZone(
  world,
  audio,
  (amount, label) => npcManager.awardCash(amount, label),
);
const playableCourts = new PlayableCourtsZone(
  world,
  audio,
  (amount, label) => npcManager.awardCash(amount, label),
);
const rivalPlayableCourts = new PlayableCourtsZone(
  world,
  audio,
  (amount, label) => npcManager.awardCash(amount, label),
  TWIN_CITY_OFFSET_X,
);
const bankHeist = new BankHeistZone(
  world,
  audio,
  (heat, position, label) => npcManager.reportCrime(heat, position, traffic, label),
  (amount, label) => npcManager.awardCash(amount, label),
);
const streetChaos = new StreetChaos(
  world,
  audio,
  (heat, position, label) => npcManager.reportCrime(heat, position, traffic, label),
  (amount, label) => npcManager.awardCash(amount, label),
);
const camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.1, 350);
camera.updateProjectionMatrix();
const clock = new THREE.Clock();
const targetFrameInterval = 1000 / 60;
const cameraTarget = new THREE.Vector3();
const desiredCameraPosition = new THREE.Vector3();
const lookTarget = new THREE.Vector3();
const slideCameraPosition = new THREE.Vector3();
const slideCameraTarget = new THREE.Vector3();
const slideCameraUp = new THREE.Vector3(0, 1, 0);
const safehouseSpawn = new THREE.Vector3();
const airportPlayerPosition = new THREE.Vector3();
const playerCullBounds = new THREE.Box3();
const playerCullBoundsSize = new THREE.Vector3(360, 40, 360);
const gunDirection = new THREE.Vector3();
const gunMuzzlePosition = new THREE.Vector3();
const gunHitPoint = new THREE.Vector3();
const gunTracerEnd = new THREE.Vector3();
const policeResponseForward = new THREE.Vector3();
const gunMagazineSize = 30;
let gunAmmo = gunMagazineSize;
let gunReserve = 270;
let gunCooldown = 0;
let gunMuzzleFlashTimer = 0;
let gunToastTimer = 4;
let gunToastMessage = 'MACHINE GUN EQUIPPED (PRESS G)';
let hitStopTimer = 0;
let crosshairHitTimer = 0;
let crosshairSpread = -1;
let firing = false;
let cameraYaw = 0;
let cameraPitch = 0.22;
let pointerLocked = false;
let vehicleCameraOffset = 0;
let lastDrivingYaw = 0;
let wasDriving = false;
let wasSlideCameraActive = false;
let elapsed = 0;
let nextFrameTimestamp = 0;
let fpsElapsed = 0;
let fpsFrames = 0;
let hudElapsed = 0;

world.setInteriorCullDistance(35);
mallManager.setInteriorCullDistance(35);
npcManager.setCrowdCullDistance(130);
waterpark.setDistanceCulling(160, 130);
sportsCourts.setDistanceCulling(160, 130);

const streetEvents = new StreetEvents(
  world,
  traffic,
  (heat, position, label) => {
    if (npcManager.wantedStars < 3) npcManager.setMissionWantedTier(3, position, traffic, 45);
    else npcManager.reportCrime(heat, position, traffic, label);
  },
  (amount, label) => npcManager.awardCash(amount, label),
  () => {
    gunAmmo = gunMagazineSize;
    gunReserve = 270;
    player.restoreArmor(100);
    gunToastMessage = 'SUPPLY DROP · AMMO + ARMOR RESTORED';
    gunToastTimer = 3;
  },
  (message) => {
    status.textContent = message;
  },
);

function isDrivingAnyVehicle(): boolean {
  return traffic.isDriving || world.coastalZone.isDrivingBoat || world.airportDistrict.isDriving;
}

function getPlayerWorldPosition(): THREE.Vector3 {
  const airportPosition = world.airportDistrict.getPlayerPosition(player.position, airportPlayerPosition);
  return world.coastalZone.getPlayerPosition(traffic.getPlayerPosition(player, airportPosition));
}

function applyPoliceDamage(amount: number, impact: THREE.Vector3): number | void {
  const drivingVehicle = traffic.getDrivingVehicle();
  if (drivingVehicle) return traffic.damageDrivenVehicle(amount, impact);
  if (world.coastalZone.drivingBoat) return world.coastalZone.damageDrivingBoat(amount);
  if (world.airportDistrict.isDriving) return world.airportDistrict.damageDrivenVehicle(amount);
  player.takeDamage(amount);
}

function applySunnySideAction(action: SunnySideAction): void {
  if (action.kind === 'purchase') {
    if (player.health >= 100) {
      status.textContent = 'HEALTH IS ALREADY FULL';
      return;
    }
    const cost = action.cost ?? 0;
    if (!npcManager.spendCash(cost, 'SNACK')) {
      npcManager.showHeatNotice(`SNACKS COST $${cost} · USE THE OUTSIDE ATM`);
      status.textContent = `NOT ENOUGH CASH · $${cost} REQUIRED`;
      return;
    }
    const restored = player.restoreHealth(action.healthRestore ?? 0);
    audio.playMallChime();
    status.textContent = `${action.message} · +${Math.round(restored)} HEALTH`;
    return;
  }
  if (action.kind === 'cash') {
    if (action.cashReward) npcManager.awardCash(action.cashReward, action.rewardLabel ?? 'ATM CASH DROP');
    status.textContent = action.message;
    return;
  }
  if (action.kind === 'health') {
    const restored = player.restoreHealth(action.healthRestore ?? 0);
    audio.playMallChime();
    status.textContent = `${action.message} · +${Math.round(restored)} HEALTH`;
    return;
  }
  status.textContent = action.message;
}

type RadarLandmarkMarker = { x: number; z: number; kind: 'garage' | 'court' | 'shop' };
const radarLandmarkMarkers: RadarLandmarkMarker[] = [];
for (const plot of SUNNY_SIDE_LANDMARK_PLOTS) {
  if (plot.id === 'customs') radarLandmarkMarkers.push({ x: plot.x, z: plot.z, kind: 'garage' });
  else if (plot.id === 'court') radarLandmarkMarkers.push({ x: plot.x, z: plot.z, kind: 'court' });
  else if (plot.id === 'shops' || plot.id === 'fuel' || plot.id === 'metro'
    || plot.id === 'food-plaza' || plot.id === 'zen-plaza') {
    radarLandmarkMarkers.push({ x: plot.x, z: plot.z, kind: 'shop' });
  }
}
const radarMissionGivers = [
  { x: 620, z: -130 },
  { x: 699, z: -11 },
  { x: 620, z: 109 },
  { x: 740, z: 229 },
  { x: 700, z: -292 },
];

function drawMinimap(position: THREE.Vector3, heading: number, timestamp: number): void {
  const canvas = minimapCanvas;
  const context = radarContext;
  const size = canvas.clientWidth || 176;
  const pixelRatio = Math.min(window.devicePixelRatio || 1, 1.5);
  const backingSize = Math.round(size * pixelRatio);
  if (canvas.width !== backingSize || canvas.height !== backingSize) {
    canvas.width = backingSize;
    canvas.height = backingSize;
  }
  context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
  context.clearRect(0, 0, size, size);

  const center = size / 2;
  const radius = center - 5;
  const mapScale = radius / 170;
  const sinHeading = Math.sin(heading);
  const cosHeading = Math.cos(heading);
  const project = (x: number, z: number): [number, number] => {
    const dx = x - position.x;
    const dz = z - position.z;
    return [
      center + (dx * cosHeading - dz * sinHeading) * mapScale,
      center + (dx * sinHeading + dz * cosHeading) * mapScale,
    ];
  };
  const drawRoad = (x1: number, z1: number, x2: number, z2: number, width: number): void => {
    const start = project(x1, z1);
    const end = project(x2, z2);
    context.lineWidth = width;
    context.beginPath();
    context.moveTo(start[0], start[1]);
    context.lineTo(end[0], end[1]);
    context.stroke();
  };
  const drawBlip = (x: number, z: number, color: string, sizePx = 2.8): void => {
    const point = project(x, z);
    if (Math.hypot(point[0] - center, point[1] - center) > radius - 5) return;
    context.fillStyle = color;
    context.beginPath();
    context.arc(point[0], point[1], sizePx, 0, Math.PI * 2);
    context.fill();
  };
  const drawDiamond = (x: number, z: number, color: string, sizePx: number): void => {
    const point = project(x, z);
    if (Math.hypot(point[0] - center, point[1] - center) > radius - 5) return;
    context.fillStyle = color;
    context.beginPath();
    context.moveTo(point[0], point[1] - sizePx);
    context.lineTo(point[0] + sizePx, point[1]);
    context.lineTo(point[0], point[1] + sizePx);
    context.lineTo(point[0] - sizePx, point[1]);
    context.closePath();
    context.fill();
  };

  context.beginPath();
  context.arc(center, center, radius, 0, Math.PI * 2);
  context.fillStyle = 'rgba(7, 23, 37, .82)';
  context.fill();
  context.save();
  context.clip();
  context.strokeStyle = 'rgba(112, 220, 226, .24)';
  for (const roadX of ROAD_CENTERS) drawRoad(roadX, -440, roadX, 440, 2.1);
  for (const roadZ of ROAD_CENTERS) drawRoad(-440, roadZ, 440, roadZ, 2.1);
  for (const roadX of EAST_DISTRICT_ROAD_CENTERS_X) drawRoad(roadX, -400, roadX, 400, 2.1);
  for (const roadZ of EAST_DISTRICT_ROAD_CENTERS_Z) drawRoad(440, roadZ, 840, roadZ, 2.1);
  for (const roadX of ROAD_CENTERS) drawRoad(roadX + TWIN_CITY_OFFSET_X, -440, roadX + TWIN_CITY_OFFSET_X, 440, 2.1);
  for (const roadZ of ROAD_CENTERS) drawRoad(
    TWIN_CITY_OFFSET_X - 440,
    roadZ,
    TWIN_CITY_OFFSET_X + 440,
    roadZ,
    2.1,
  );
  for (const roadX of EAST_DISTRICT_ROAD_CENTERS_X) {
    drawRoad(roadX + TWIN_CITY_OFFSET_X, -400, roadX + TWIN_CITY_OFFSET_X, 400, 2.1);
  }
  for (const roadZ of EAST_DISTRICT_ROAD_CENTERS_Z) {
    drawRoad(TWIN_CITY_OFFSET_X + 440, roadZ, TWIN_CITY_OFFSET_X + 840, roadZ, 2.1);
  }
  drawRoad(820, 0, 1060, 0, 3.2);
  context.strokeStyle = 'rgba(241, 200, 125, .5)';
  for (const highway of [-400, 400]) {
    drawRoad(highway, -440, highway, 440, 3.2);
    drawRoad(-440, highway, 440, highway, 3.2);
  }
  context.restore();

  for (const marker of radarLandmarkMarkers) {
    const color = marker.kind === 'garage' ? '#ffd06f' : marker.kind === 'court' ? '#d38bff' : '#72f1e4';
    drawBlip(marker.x, marker.z, color, 3);
    drawBlip(marker.x + TWIN_CITY_OFFSET_X, marker.z, color, 3);
  }
  for (const marker of radarMissionGivers) {
    drawBlip(marker.x, marker.z, '#f4d774', 2.2);
    drawBlip(marker.x + TWIN_CITY_OFFSET_X, marker.z, '#f4d774', 2.2);
  }

  const policeColor = Math.floor(timestamp / 260) % 2 === 0 ? '#ff4a66' : '#56a8ff';
  for (const vehicle of traffic.vehicles) {
    if (vehicle.missionRole !== 'police' || !vehicle.root.visible) continue;
    if (vehicle.position.distanceToSquared(position) <= 170 * 170) {
      drawBlip(vehicle.position.x, vehicle.position.z, policeColor, 3.6);
    }
  }
  const helicopterPosition = npcManager.radarHelicopterPosition;
  if (helicopterPosition) drawBlip(helicopterPosition.x, helicopterPosition.z, policeColor, 4);

  const eventPosition = streetEvents.radarPosition;
  if (eventPosition) drawDiamond(eventPosition.x, eventPosition.z, '#ff9c55', 4.7);
  const missionPosition = sunnySideMissions.radarPosition ?? rivalCityMissions.radarPosition;
  if (missionPosition) drawDiamond(missionPosition.x, missionPosition.z, '#fff08a', 4);

  context.strokeStyle = 'rgba(123, 241, 235, .76)';
  context.lineWidth = 1;
  context.beginPath();
  context.arc(center, center, radius, 0, Math.PI * 2);
  context.stroke();
  context.strokeStyle = 'rgba(123, 241, 235, .18)';
  context.beginPath();
  context.arc(center, center, radius * 0.53, 0, Math.PI * 2);
  context.stroke();
  context.fillStyle = '#f5ffff';
  context.beginPath();
  context.moveTo(center, center - 7);
  context.lineTo(center + 4.5, center + 5);
  context.lineTo(center, center + 2.5);
  context.lineTo(center - 4.5, center + 5);
  context.closePath();
  context.fill();
}

playButton.addEventListener('click', () => {
  audio.unlock();
  renderer.domElement.requestPointerLock();
});

timeOfDayLabel.addEventListener('click', () => world.advanceTimeOfDay());
weatherToggle.addEventListener('click', () => world.toggleRain());

vipDialogueClose.addEventListener('click', () => npcManager.closeDialogue());
mallElevatorClose.addEventListener('click', () => mallManager.closeFloorSelector());
for (const button of document.querySelectorAll<HTMLButtonElement>('[data-metro-stop]')) {
  button.addEventListener('click', () => {
    const stopId = button.dataset.metroStop;
    if (stopId) world.metroSystem.selectDestination(stopId, player);
  });
}
for (const button of document.querySelectorAll<HTMLButtonElement>('[data-mall-floor]')) {
  button.addEventListener('click', () => {
    mallManager.selectFloor(Number(button.dataset.mallFloor), player);
  });
}

document.addEventListener('pointerlockchange', () => {
  pointerLocked = document.pointerLockElement === renderer.domElement;
  if (!pointerLocked) firing = false;
  else if (player.hasMachineGun) {
    gunToastMessage = 'MACHINE GUN EQUIPPED (PRESS G)';
    gunToastTimer = 3;
  }
  titleScreen.classList.toggle('hidden', pointerLocked);
  minimap.classList.toggle('hidden', !pointerLocked);
  status.textContent = !pointerLocked
    ? 'Click to continue'
    : isDrivingAnyVehicle()
      ? 'Behind the wheel'
      : 'Ready to explore';
});

document.addEventListener('mousemove', (event) => {
  if (!pointerLocked || world.metroSystem.selectorOpen || player.isCinematic) return;
  if (isDrivingAnyVehicle()) vehicleCameraOffset += event.movementX * 0.0025;
  else cameraYaw += event.movementX * 0.0025;
  cameraPitch = THREE.MathUtils.clamp(cameraPitch + event.movementY * 0.0018, -0.08, 0.72);
});

function fireMachineGun(): void {
  if (!pointerLocked || isDrivingAnyVehicle() || player.isCinematic
    || npcManager.dialogueOpen || !player.hasMachineGun || gunCooldown > 0) return;
  if (gunAmmo <= 0) {
    firing = false;
    gunToastMessage = gunReserve > 0 ? 'PRESS R TO RELOAD' : 'OUT OF AMMO';
    gunToastTimer = 1.8;
    return;
  }

  gunCooldown = 0.095;
  gunAmmo--;
  camera.getWorldDirection(gunDirection);
  player.aimMachineGun(gunDirection);
  player.getGunMuzzlePosition(gunMuzzlePosition);
  const propHit = streetChaos.getRayHit(gunMuzzlePosition, gunDirection);
  const primaryCityHit = world.sunnySideLandmarks.getRayHit(gunMuzzlePosition, gunDirection);
  const rivalCityHit = world.rivalLandmarks.getRayHit(gunMuzzlePosition, gunDirection);
  const cityHit = !primaryCityHit ? rivalCityHit
    : !rivalCityHit ? primaryCityHit
      : primaryCityHit.distance <= rivalCityHit.distance ? primaryCityHit : rivalCityHit;
  const hitRivalLandmark = cityHit === rivalCityHit;
  const staticHitDistance = Math.min(propHit?.distance ?? 90, cityHit?.distance ?? 90);
  const vehicleHit = traffic.getVehicleGunHit(
    gunMuzzlePosition,
    gunDirection,
    staticHitDistance,
  );
  const nearestBlocker = Math.min(staticHitDistance, vehicleHit?.distance ?? 90);
  const hitNpc = npcManager.shootAt(
    gunMuzzlePosition,
    gunDirection,
    gunHitPoint,
    Math.max(0.01, nearestBlocker - 0.02),
  );
  const hitVehicle = !hitNpc && vehicleHit !== null
    && vehicleHit.distance < staticHitDistance;
  const hitCityLandmark = cityHit !== null && !hitNpc && !hitVehicle
    && cityHit.distance <= (propHit?.distance ?? Infinity);
  const hitProp = propHit !== null && !hitNpc && !hitVehicle
    && (!cityHit || propHit.distance < cityHit.distance);
  const hit = hitNpc || hitVehicle || hitProp || hitCityLandmark;
  if (hitNpc || hitVehicle) crosshairHitTimer = 0.2;
  if (hitCityLandmark && cityHit) {
    const action = hitRivalLandmark
      ? world.rivalLandmarks.hitTarget(cityHit)
      : world.sunnySideLandmarks.hitTarget(cityHit);
    if (action) applySunnySideAction(action);
    gunTracerEnd.copy(cityHit.point);
  } else if (hitProp && propHit) {
    streetChaos.damageByShot(propHit, traffic);
    gunTracerEnd.copy(propHit.point);
  } else if (hitVehicle && vehicleHit) {
    traffic.damageVehicleFromGunfire(vehicleHit.vehicle, 22, vehicleHit.point);
    streetEvents.hitArmoredTruck(vehicleHit.vehicle, vehicleHit.point);
    gunTracerEnd.copy(vehicleHit.point);
  } else if (hitNpc) gunTracerEnd.copy(gunHitPoint);
  else gunTracerEnd.copy(gunMuzzlePosition).addScaledVector(gunDirection, 90);
  const policeVehicleHit = hitVehicle && vehicleHit
    && (vehicleHit.vehicle.type === 'police' || vehicleHit.vehicle.missionRole === 'police');
  npcManager.reportCrime(
    hitNpc ? 16 : policeVehicleHit ? 5.5 : 0.7,
    player.position,
    traffic,
    hitNpc ? 'ASSAULT' : policeVehicleHit ? 'POLICE VEHICLE ATTACK' : 'GUNFIRE',
  );
  npcManager.spawnTracer(gunMuzzlePosition, gunTracerEnd);
  player.showMuzzleFlash(true);
  gunMuzzleFlashTimer = 0.055;
  audio.playMachineGunShot();
  if (hit) hitStopTimer = Math.max(hitStopTimer, 0.04);
}

window.addEventListener('keydown', (event) => {
  if (event.repeat) return;
  const activeElement = document.activeElement;
  if (
    activeElement instanceof HTMLElement
    && (activeElement.isContentEditable || activeElement.matches('input, textarea, select'))
  ) return;
  const isNightShortcut = event.code === 'KeyN' || event.key.toLowerCase() === 'n';
  if (
    isNightShortcut
    && !event.ctrlKey
    && !event.altKey
    && !event.metaKey
  ) {
    world.transitionToNight();
    return;
  }
  const position = getPlayerWorldPosition();
  if (world.metroSystem.handleKey(event.code, player, position, isDrivingAnyVehicle())) {
    event.preventDefault();
    return;
  }
  if (mallManager.floorSelectorIsOpen) {
    event.preventDefault();
    mallManager.handleKey(event.code, player, position);
    return;
  }
  if (!pointerLocked) return;
  if (event.code === 'KeyQ') {
    audio.cycleRadioStation();
    return;
  }
  if (event.code === 'KeyG' && !isDrivingAnyVehicle() && !npcManager.dialogueOpen) {
    const equipped = player.toggleMachineGun();
    firing = false;
    gunToastMessage = equipped ? 'MACHINE GUN EQUIPPED (PRESS G)' : 'MACHINE GUN STOWED (PRESS G)';
    gunToastTimer = 2.8;
    return;
  }
  if (event.code === 'KeyR' && player.hasMachineGun) {
    const rounds = Math.min(gunMagazineSize - gunAmmo, gunReserve);
    if (rounds > 0) {
      gunAmmo += rounds;
      gunReserve -= rounds;
      gunToastMessage = 'MAGAZINE RELOADED';
    } else {
      gunToastMessage = 'NO RESERVE AMMO';
    }
    gunToastTimer = 1.8;
    return;
  }
  if (event.code === 'KeyB' && npcManager.wantedStars > 0) {
    const cost = npcManager.bribeCost;
    if (npcManager.spendCash(cost, 'BRIBE')) {
      npcManager.clearWantedHeat(position, traffic);
      status.textContent = 'Bribe paid · active police response cleared';
    } else {
      npcManager.showHeatNotice(`BRIBE COSTS $${cost.toLocaleString('en-US')} · EARN CASH OR ESCAPE`);
    }
    return;
  }
  if (mallManager.handleKey(event.code, player, position)) return;
  if (playableCourts.handleKey(event.code, position, cameraYaw, isDrivingAnyVehicle())
    || rivalPlayableCourts.handleKey(event.code, position, cameraYaw, isDrivingAnyVehicle())) {
    event.preventDefault();
    return;
  }
  if (sportsCourts.handleKey(event.code, player, position, isDrivingAnyVehicle())) {
    event.preventDefault();
    return;
  }
  if (waterpark.handleKey(event.code, player, position, isDrivingAnyVehicle())) {
    event.preventDefault();
    return;
  }
  if (waterpark.isRiding) {
    event.preventDefault();
    return;
  }
  if (event.code === 'KeyF') {
    const fishingAction = world.coastalZone.handleFishingKey(position);
    if (fishingAction.handled) {
      event.preventDefault();
      status.textContent = fishingAction.message;
      return;
    }
  }
  if (bankHeist.handleKey(event.code, player, position, isDrivingAnyVehicle())) return;
  if (event.code === 'KeyE') {
    const eventAction = streetEvents.handleInteraction(position, traffic.getDrivingVehicle());
    if (eventAction) {
      status.textContent = eventAction;
      event.preventDefault();
      return;
    }
    const missionAction = sunnySideMissions.handleInteraction(
      position,
      player,
      traffic,
      npcManager,
      isDrivingAnyVehicle(),
    ) ?? rivalCityMissions.handleInteraction(
      position,
      player,
      traffic,
      npcManager,
      isDrivingAnyVehicle(),
    );
    if (missionAction) {
      audio.playMallChime();
      status.textContent = missionAction;
      event.preventDefault();
      return;
    }
    const cityAction = world.sunnySideLandmarks.useInteraction(position, isDrivingAnyVehicle())
      ?? world.rivalLandmarks.useInteraction(position, isDrivingAnyVehicle());
    if (cityAction) {
      applySunnySideAction(cityAction);
      event.preventDefault();
      return;
    }
    const coastalPrompt = world.coastalZone.getInteractionPrompt(position);
    if (
      world.coastalZone.isDrivingBoat
      || world.coastalZone.fishingPrompt?.key === 'E'
      || (coastalPrompt?.action === 'BOARD BOAT' && !traffic.isHijacking)
    ) {
      const coastalAction = world.coastalZone.handleInteraction(position, player);
      if (coastalAction.cashReward) npcManager.awardCash(coastalAction.cashReward, 'FISHING REWARD');
      if (coastalAction.handled) {
        event.preventDefault();
        status.textContent = coastalAction.message;
        return;
      }
    }
    const airportInteraction = world.airportDistrict.getInteractionPrompt(position);
    if (airportInteraction) {
      const message = world.airportDistrict.useInteraction(position, player);
      if (message) {
        event.preventDefault();
        audio.playMallChime();
        status.textContent = message;
        return;
      }
    }
    const mountainInteraction = world.getMountainInteraction(position);
    if (mountainInteraction) {
      const eventResult = world.useMountainInteraction(position);
      if (eventResult?.cashReward) npcManager.awardCash(eventResult.cashReward, 'MOUNTAIN REWARD');
      if (eventResult?.vipBoostSeconds) player.grantVipBoost(eventResult.vipBoostSeconds);
      if (eventResult) {
        audio.playMallChime();
        status.textContent = eventResult.message;
      }
      return;
    }
    const clubElevatorDestination = !isDrivingAnyVehicle() ? world.useClubElevator(position) : null;
    if (clubElevatorDestination) {
      player.setPosition(clubElevatorDestination);
      audio.playElevatorDing();
      status.textContent = clubElevatorDestination.y > 0
        ? 'NEON CLUB · VIP FLOOR'
        : 'NEON CLUB · DANCE FLOOR';
      return;
    }
    const houseInteraction = !isDrivingAnyVehicle() ? world.getHouseInteraction(position) : null;
    if (houseInteraction) {
      const used = world.useHouseInteraction(position);
      if (used?.kind === 'enter' || used?.kind === 'exit') {
        if (used.destination) player.setPosition(used.destination);
        audio.playMallChime();
        status.textContent = used.kind === 'enter'
          ? `Exploring ${used.name.toLowerCase()}`
          : `Exited ${used.name.toLowerCase()}`;
      } else if (used?.kind === 'rest') {
        player.rest();
        audio.playMallChime();
      } else if (used?.kind === 'fridge') {
        player.stamina = 100;
        audio.playMallChime();
      } else if (used?.kind === 'safehouse') {
        audio.playMallChime();
        status.textContent = 'Safehouse spawn saved · press H to return';
      }
    } else if (!isDrivingAnyVehicle() && world.isNearClubBar(position)) {
      player.stamina = 100;
      player.grantNeonRush(20);
      audio.playNeonDrink();
      world.spawnClubSparkles(position);
    } else if (npcManager.handleInteractionKey(event.code, player, traffic, pointerLocked)) {
      if (npcManager.interactionMessage) status.textContent = npcManager.interactionMessage;
      return;
    } else {
      traffic.toggleVehicle(player);
    }
  }
  if (event.code === 'KeyH') {
    if (world.coastalZone.isDrivingBoat) {
      status.textContent = 'BOAT CONTROLS · W THROTTLE · A/D STEER · E EXIT';
    } else if (traffic.isDriving) {
      const drivingVehicle = traffic.getDrivingVehicle();
      drivingVehicle?.honk();
      const raceAction = streetEvents.handleInteraction(position, drivingVehicle);
      if (raceAction) status.textContent = raceAction;
    } else {
      const spawn = world.getSafehouseSpawn(safehouseSpawn);
      if (spawn) {
        player.setPosition(spawn);
        cameraYaw = 0;
        npcManager.clearWantedHeat(spawn, traffic);
        status.textContent = 'Returned to the safehouse';
      }
    }
  }
  if (event.code !== 'KeyE') npcManager.handleInteractionKey(event.code, player, traffic, pointerLocked);
});

renderer.domElement.addEventListener('click', () => {
  if (!pointerLocked) {
    audio.unlock();
    renderer.domElement.requestPointerLock();
  }
});

renderer.domElement.addEventListener('pointerdown', (event) => {
  if (event.button === 2) {
    if (pointerLocked && !isDrivingAnyVehicle()
      && (playableCourts.beginPrimaryAction(player.position, cameraYaw, false)
        || rivalPlayableCourts.beginPrimaryAction(player.position, cameraYaw, false)
        || sportsCourts.beginShot(player.position, cameraYaw))) event.preventDefault();
    return;
  }
  if (event.button !== 0 || !pointerLocked || isDrivingAnyVehicle() || player.isCinematic || npcManager.dialogueOpen) return;
  if (player.hasMachineGun) {
    firing = true;
    fireMachineGun();
    return;
  }
  if (playableCourts.beginPrimaryAction(player.position, cameraYaw, false)
    || rivalPlayableCourts.beginPrimaryAction(player.position, cameraYaw, false)
    || sportsCourts.beginShot(player.position, cameraYaw)) {
    event.preventDefault();
    return;
  }
  player.punch();
  const hit = npcManager.punchNearby(player.position, cameraYaw);
  const cityAction = hit ? null
    : world.sunnySideLandmarks.punchAt(player.position, cameraYaw)
      ?? world.rivalLandmarks.punchAt(player.position, cameraYaw);
  if (cityAction) applySunnySideAction(cityAction);
  const hitProp = !cityAction && streetChaos.hitNear(player.position, cameraYaw, traffic);
  if (hit) npcManager.reportCrime(8, player.position, traffic, 'STREET BRAWL');
  else if (hitProp || cityAction) npcManager.reportCrime(3, player.position, traffic, 'PROPERTY DAMAGE');
  audio.playPunch(hit || Boolean(cityAction));
});

document.addEventListener('pointerup', (event) => {
  if (event.button === 0) firing = false;
  if (event.button === 0 && !player.hasMachineGun) {
    playableCourts.releaseChargedShot(cameraYaw);
    rivalPlayableCourts.releaseChargedShot(cameraYaw);
    if (sportsCourts.isChargingShot) {
      camera.getWorldDirection(gunDirection);
      sportsCourts.releaseShot(gunDirection);
    }
  }
  if (event.button === 2 && sportsCourts.isChargingShot) {
    camera.getWorldDirection(gunDirection);
    sportsCourts.releaseShot(gunDirection);
  }
  if (event.button === 2) {
    playableCourts.releaseChargedShot(cameraYaw);
    rivalPlayableCourts.releaseChargedShot(cameraYaw);
  }
});

window.addEventListener('keyup', (event) => {
  if (event.code !== 'KeyF') return;
  playableCourts.releaseChargedShot(cameraYaw);
  rivalPlayableCourts.releaseChargedShot(cameraYaw);
  if (sportsCourts.isChargingShot) {
    camera.getWorldDirection(gunDirection);
    sportsCourts.releaseShot(gunDirection);
  }
});
renderer.domElement.addEventListener('contextmenu', (event) => {
  if (pointerLocked) event.preventDefault();
});

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(1);
  renderer.setSize(window.innerWidth, window.innerHeight);
});

function updateCamera(deltaTime: number): void {
  if (waterpark.getSlideCameraPose(slideCameraPosition, slideCameraTarget, slideCameraUp)) {
    camera.position.copy(slideCameraPosition);
    camera.up.copy(slideCameraUp);
    camera.lookAt(slideCameraTarget);
    wasSlideCameraActive = true;
    return;
  }

  const drivingVehicle = traffic.getDrivingVehicle();
  const drivingBoat = world.coastalZone.drivingBoat;
  const airportVehicle = world.airportDistrict.vehicleStatus;
  const isDriving = Boolean(drivingVehicle || drivingBoat || airportVehicle);
  const playerPosition = getPlayerWorldPosition();
  const vehicleYaw = drivingVehicle?.yaw ?? drivingBoat?.yaw ?? airportVehicle?.yaw;
  const viewYaw = vehicleYaw !== undefined ? vehicleYaw + vehicleCameraOffset : cameraYaw;
  cameraTarget.set(
    playerPosition.x,
    playerPosition.y + (airportVehicle
      ? airportVehicle.kind === 'jet' || airportVehicle.kind === 'prop' || airportVehicle.kind === 'executive' ? 3.2 : 2.5
      : drivingBoat ? 2.1 : drivingVehicle ? 1.08 : 1.23),
    playerPosition.z,
  );
  const distance = airportVehicle
    ? airportVehicle.kind === 'jet' || airportVehicle.kind === 'prop'
      || airportVehicle.kind === 'executive' || airportVehicle.kind === 'helicopter' ? 18 : 10
    : world.metroSystem.selectorOpen ? 1.3
    : drivingBoat ? 13 : drivingVehicle ? 9.2 : 6.6;
  const horizontalDistance = Math.cos(cameraPitch) * distance;
  desiredCameraPosition.set(
    cameraTarget.x - Math.sin(viewYaw) * horizontalDistance,
    cameraTarget.y + Math.sin(cameraPitch) * distance + 0.45,
    cameraTarget.z + Math.cos(viewYaw) * horizontalDistance,
  );
  const shake = Math.max(traffic.cameraShake * 0.28, npcManager.screenShake);
  desiredCameraPosition.x += Math.sin(elapsed * 38) * shake;
  desiredCameraPosition.y += Math.cos(elapsed * 47) * shake * 0.62;
  desiredCameraPosition.z += Math.sin(elapsed * 31) * shake * 0.74;
  const smoothing = 1 - Math.exp(-(isDriving ? 5.4 : 7.5) * Math.min(deltaTime, 0.1));
  camera.up.set(0, 1, 0);
  if (wasSlideCameraActive) {
    camera.position.copy(desiredCameraPosition);
    wasSlideCameraActive = false;
  } else {
    camera.position.lerp(desiredCameraPosition, smoothing);
  }
  lookTarget.copy(cameraTarget);
  camera.lookAt(lookTarget);
}

function animate(timestamp = performance.now()): void {
  requestAnimationFrame(animate);
  if (timestamp < nextFrameTimestamp) return;
  nextFrameTimestamp += targetFrameInterval;
  if (nextFrameTimestamp < timestamp - targetFrameInterval) nextFrameTimestamp = timestamp;

  const frameTime = Math.min(clock.getDelta(), 0.25);
  crosshairHitTimer = Math.max(0, crosshairHitTimer - frameTime);
  const hitStopped = hitStopTimer > 0;
  if (hitStopped) hitStopTimer = Math.max(0, hitStopTimer - frameTime);
  const deltaTime = hitStopped ? 0 : Math.min(frameTime, 0.05);
  gunCooldown = Math.max(0, gunCooldown - frameTime);
  gunMuzzleFlashTimer = Math.max(0, gunMuzzleFlashTimer - frameTime);
  player.showMuzzleFlash(gunMuzzleFlashTimer > 0);
  gunToastTimer = Math.max(0, gunToastTimer - frameTime);
  elapsed += deltaTime;
  fpsElapsed += frameTime;
  fpsFrames++;
  if (fpsElapsed >= 0.25) {
    const measuredFPS = fpsFrames / fpsElapsed;
    fpsCounter.textContent = `${Math.round(measuredFPS)} FPS`;
    fpsElapsed = 0;
    fpsFrames = 0;
  }
  player.update(
    deltaTime,
    cameraYaw,
    pointerLocked
      && !isDrivingAnyVehicle()
      && !mallManager.floorSelectorIsOpen
      && !world.metroSystem.selectorOpen
      && !waterpark.isArcadeChallengeActive,
  );
  world.metroSystem.update(deltaTime, getPlayerWorldPosition(), player);
  if (world.metroSystem.consumeCameraReset()) {
    cameraYaw = 0;
    cameraPitch = 0.16;
    vehicleCameraOffset = 0;
  }
  world.airportDistrict.update(deltaTime, player.position);
  world.coastalZone.setControlsActive(pointerLocked);
  world.coastalZone.update(deltaTime, getPlayerWorldPosition());
  const approachPosition = getPlayerWorldPosition();
  const mountainView = world.isAtMountainElevation(approachPosition);
  waterpark.setDistanceCulling(mountainView ? 1700 : 160, mountainView ? 1450 : 130);
  waterpark.update(deltaTime, player, approachPosition);
  sportsCourts.update(deltaTime, player, approachPosition);
  playableCourts.update(deltaTime, approachPosition, cameraYaw);
  rivalPlayableCourts.update(deltaTime, approachPosition, cameraYaw);
  playerCullBounds.setFromCenterAndSize(approachPosition, playerCullBoundsSize);
  traffic.update(deltaTime, player, pointerLocked, playerCullBounds, approachPosition);
  const playerPosition = getPlayerWorldPosition();
  const playerGroundY = world.getGroundHeight(playerPosition.x, playerPosition.z) ?? 0;
  playerContactShadow.visible = !isDrivingAnyVehicle() && !player.isCinematic;
  playerContactShadow.position.set(playerPosition.x, playerGroundY + 0.035, playerPosition.z);
  const stuntReward = traffic.consumeStuntReward();
  if (stuntReward > 0) {
    npcManager.awardCash(stuntReward, 'MOUNTAIN AIRTIME');
    status.textContent = `AIRTIME BONUS · +$${stuntReward.toLocaleString('en-US')}`;
  }
  streetChaos.update(deltaTime, playerPosition, traffic);
  if (pointerLocked) streetEvents.update(deltaTime, playerPosition, traffic.getDrivingVehicle());
  const drivingImpact = traffic.getDrivingVehicle();
  if (drivingImpact?.impactThisFrame && drivingImpact.impactIntensity >= 6) {
    npcManager.reportCrime(7, playerPosition, traffic, 'VEHICLE SMASH');
  }
  playerCullBounds.setFromCenterAndSize(playerPosition, playerCullBoundsSize);
  const drivingPoliceTarget = traffic.getDrivingVehicle();
  if (drivingPoliceTarget) {
    drivingPoliceTarget.getForward(policeResponseForward);
  } else {
    const heading = world.coastalZone.drivingBoat?.yaw ?? cameraYaw;
    policeResponseForward.set(-Math.sin(heading), 0, -Math.cos(heading));
  }
  npcManager.update(
    deltaTime,
    player,
    traffic,
    playerCullBounds,
    playerPosition,
    isDrivingAnyVehicle(),
    applyPoliceDamage,
    policeResponseForward,
  );
  sunnySideMissions.update(
    deltaTime,
    playerPosition,
    player,
    traffic,
    npcManager,
    isDrivingAnyVehicle(),
  );
  rivalCityMissions.update(
    deltaTime,
    playerPosition,
    player,
    traffic,
    npcManager,
    isDrivingAnyVehicle(),
  );
  bankHeist.update(deltaTime, playerPosition, npcManager.wantedHeat, pointerLocked);
  mallManager.update(deltaTime, player, playerPosition);
  world.update(frameTime, playerPosition);
  const alleyPickup = world.sunnySideLandmarks.collectNearbyPickup(playerPosition, player.health)
    ?? world.rivalLandmarks.collectNearbyPickup(playerPosition, player.health);
  if (alleyPickup) applySunnySideAction(alleyPickup);
  const mountainEvent = world.consumeMountainEvent();
  if (mountainEvent?.cashReward) npcManager.awardCash(mountainEvent.cashReward, 'DOWNHILL RUN');
  if (mountainEvent?.vipBoostSeconds) player.grantVipBoost(mountainEvent.vipBoostSeconds);
  if (mountainEvent) status.textContent = mountainEvent.message;
  const coastalRaceReward = world.coastalZone.consumeReward();
  if (coastalRaceReward > 0) npcManager.awardCash(coastalRaceReward, 'BUOY RACE');
  const currentTimeOfDay = world.timeOfDayLabel;
  if (timeOfDayLabel.textContent !== currentTimeOfDay) {
    timeOfDayLabel.textContent = currentTimeOfDay;
  }
  audio.updateClubMusic(world.isInsideClub(playerPosition));
  audio.updateCinemaAudio(mallManager.isInsideTheater(playerPosition));
  audio.updateStreetMusic(npcManager.getStreetMusicDistanceSquared(playerPosition));
  audio.updateRadio();
  const drivingVehicle = traffic.getDrivingVehicle();
  const drivingBoat = world.coastalZone.drivingBoat;
  const airportVehicle = world.airportDistrict.vehicleStatus;
  const isDriving = Boolean(drivingVehicle || drivingBoat || airportVehicle);

  if (!wasDriving && isDriving) {
    vehicleCameraOffset = 0;
    cameraPitch = 0.13;
  } else if (wasDriving && !isDriving) {
    cameraYaw = lastDrivingYaw + vehicleCameraOffset;
    vehicleCameraOffset = 0;
  }
  wasDriving = isDriving;

  updateCamera(deltaTime);
  if (firing && !hitStopped) fireMachineGun();

  if (drivingVehicle) lastDrivingYaw = drivingVehicle.yaw;
  else if (drivingBoat) lastDrivingYaw = drivingBoat.yaw;
  else if (airportVehicle) lastDrivingYaw = airportVehicle.yaw;
  hudElapsed += deltaTime;
  if (hudElapsed >= 0.1) {
    hudElapsed = 0;
    coordinates.innerHTML = `X ${playerPosition.x.toFixed(1)}&nbsp;&nbsp; Z ${playerPosition.z.toFixed(1)}`;
    const currentDistrictName = world.getDistrictName(playerPosition);
    districtName.textContent = currentDistrictName;
    districtName.classList.toggle('rival-district', currentDistrictName === TWIN_CITY_HUD_NAME);
    timeOfDayLabel.textContent = world.timeOfDayLabel;
    weatherToggle.textContent = world.isRaining ? 'RAIN' : 'DRY';
    weatherToggle.classList.toggle('raining', world.isRaining);
    weatherToggle.setAttribute('aria-label', world.isRaining ? 'Turn rain off' : 'Turn rain on');
    radioStation.textContent = audio.radioStationName;
    radioHud.classList.toggle('active', audio.radioStationName !== 'OFF');
    radioHud.setAttribute('aria-label', `Radio ${audio.radioStationName}`);
    if (pointerLocked) {
      const radarHeading = (drivingVehicle?.yaw
        ?? drivingBoat?.yaw
        ?? airportVehicle?.yaw
        ?? cameraYaw) + (isDriving ? vehicleCameraOffset : 0);
      drawMinimap(playerPosition, radarHeading, timestamp);
    }
    cashTotal.textContent = `$${npcManager.cashTotal.toLocaleString('en-US')}`;
    cashToast.textContent = npcManager.cashToast;
    cashToast.classList.toggle('hidden', !npcManager.cashToastVisible);
    wantedLevel.classList.toggle('hidden', npcManager.wantedStars === 0);
    wantedLevel.classList.toggle('active', npcManager.wantedStars > 0);
    wantedLevel.textContent = `${'★'.repeat(npcManager.wantedStars)}${'☆'.repeat(5 - npcManager.wantedStars)}`;
    wantedTier.classList.toggle('hidden', npcManager.wantedStars === 0);
    wantedTier.textContent = `WANTED TIER ${npcManager.wantedStars} / 5`;
    wantedHeatValue.textContent = `${Math.round(npcManager.wantedHeat)}%`;
    wantedHeatFill.style.width = `${npcManager.wantedHeat}%`;
    wantedHeatFill.parentElement?.classList.toggle('active', npcManager.wantedStars > 0);
    bribeHint.textContent = `LOSE PURSUIT TO COOL · B BRIBE $${npcManager.bribeCost.toLocaleString('en-US')}`;
    const health = Math.round(player.health);
    healthValue.textContent = `${health}%`;
    healthFill.style.width = `${health}%`;
    healthFill.classList.toggle('low', health < 30);
    const armor = Math.round(player.armor);
    armorValue.textContent = `${armor}%`;
    armorFill.style.width = `${armor}%`;
    damageFlash.style.opacity = String(player.damageFlashOpacity);
    heatToast.textContent = npcManager.heatToast;
    heatToast.classList.toggle('hidden', !pointerLocked || !npcManager.heatToastVisible);
    streetEventAlert.textContent = streetEvents.hudMessage;
    streetEventAlert.classList.toggle('hidden', !pointerLocked || !streetEvents.hudVisible);
    bankHeistHud.classList.toggle('hidden', !pointerLocked || !bankHeist.hudVisible);
    bankHeistTitle.textContent = bankHeist.hudTitle;
    bankHeistText.textContent = bankHeist.hudText;
    bankHeistFill.style.width = `${bankHeist.progress * 100}%`;
    bankHeistProgress.classList.toggle('hidden', !bankHeist.hasProgress);
    const stamina = Math.round(player.stamina);
    staminaFill.style.width = `${stamina}%`;
    staminaFill.classList.toggle('low', stamina < 25);
    staminaFill.classList.toggle('neon-rush', player.neonRushRemaining > 0);
    staminaFill.classList.toggle('sprint-regen', player.sprintRegenBoostRemaining > 0);
    staminaValue.textContent = `${stamina}%`;
    const missionHud = sunnySideMissions.getHudState() ?? rivalCityMissions.getHudState();
    districtMissionHud.classList.toggle('hidden', missionHud === null);
    if (missionHud) {
      districtMissionName.textContent = missionHud.name;
      districtMissionObjective.textContent = missionHud.objective;
      districtMissionReward.textContent = missionHud.reward;
      districtMissionTimer.textContent = `${Math.ceil(missionHud.remainingSeconds)}s REMAINING`;
    }
    weaponAmmo.textContent = `${gunAmmo} / ${gunReserve}`;
    weaponState.textContent = player.hasMachineGun ? 'ACTIVE' : 'STOWED';
    weaponHud.classList.toggle('stowed', !player.hasMachineGun);
    weaponToast.textContent = gunToastMessage;
    weaponToast.classList.toggle('hidden', !pointerLocked || gunToastTimer <= 0);
    neonTint.classList.toggle('active', player.neonRushRemaining > 0);
    const hideCrosshair = isDrivingAnyVehicle()
      || world.metroSystem.selectorOpen
      || mallManager.floorSelectorIsOpen
      || npcManager.dialogueOpen
      || player.isCinematic
      || waterpark.isRiding;
    crosshair.classList.toggle('visible', pointerLocked && !hideCrosshair);
    crosshair.classList.toggle('unarmed', !player.hasMachineGun);
    crosshair.classList.toggle('hit', crosshairHitTimer > 0);
    const spread = 7
      + (player.isSprinting ? 5 : 0)
      + (!player.isGrounded ? 4 : 0)
      + (firing ? 3 + Math.sin(elapsed * 58) * 1.5 : 0);
    if (Math.abs(spread - crosshairSpread) > 0.2) {
      crosshair.style.setProperty('--spread', `${spread.toFixed(1)}px`);
      crosshairSpread = spread;
    }

    driveHud.classList.toggle('hidden', !isDriving);
    footControls.classList.toggle('hidden', isDriving);
    driveControls.classList.toggle('hidden', !isDriving);
    const mallInteraction = mallManager.getInteractionPrompt(playerPosition, isDriving);
    const metroInteraction = world.metroSystem.getInteractionPrompt(playerPosition, isDriving);
    const sunnySideInteraction = world.sunnySideLandmarks.getInteractionPrompt(playerPosition, isDriving)
      ?? world.rivalLandmarks.getInteractionPrompt(playerPosition, isDriving);
    const missionInteraction = sunnySideMissions.getInteractionPrompt(playerPosition, isDriving)
      ?? rivalCityMissions.getInteractionPrompt(playerPosition, isDriving);
    const clubElevatorInteraction = !isDriving
      ? world.getClubElevatorInteraction(playerPosition)
      : null;
    const bankInteraction = bankHeist.getInteractionPrompt(playerPosition, isDriving);
    const houseInteraction = !isDriving ? world.getHouseInteraction(playerPosition) : null;
    const airportInteraction = world.airportDistrict.getInteractionPrompt(playerPosition);
    const mountainInteraction = world.getMountainInteraction(playerPosition);
    const waterparkInteraction = waterpark.getInteractionPrompt(playerPosition, isDriving);
    const sportsInteraction = playableCourts.getInteractionPrompt(playerPosition, isDriving)
      ?? rivalPlayableCourts.getInteractionPrompt(playerPosition, isDriving)
      ?? sportsCourts.getInteractionPrompt(playerPosition, isDriving);
    const coastalActionPrompt = world.coastalZone.fishingPrompt
      ?? world.coastalZone.getInteractionPrompt(playerPosition);
    const showCoastalPrompt = pointerLocked
      && coastalActionPrompt !== null
      && metroInteraction === null
      && !(traffic.isHijacking && coastalActionPrompt.action === 'BOARD BOAT');
    const showMetroPrompt = pointerLocked && metroInteraction !== null;
    const showMissionPrompt = pointerLocked
      && missionInteraction !== null
      && metroInteraction === null
      && mountainInteraction === null
      && !bankInteraction
      && !waterparkInteraction
      && !sportsInteraction
      && airportInteraction === null;
    const showLandmarkPrompt = pointerLocked
      && sunnySideInteraction !== null
      && !showMissionPrompt
      && metroInteraction === null
      && mallInteraction === null
      && mountainInteraction === null
      && clubElevatorInteraction === null
      && bankInteraction === null
      && houseInteraction === null
      && airportInteraction === null
      && waterparkInteraction === null
      && sportsInteraction === null
      && coastalActionPrompt?.key !== 'E';
    const showAirportPrompt = pointerLocked
      && airportInteraction !== null
      && !showCoastalPrompt
      && !showMetroPrompt;
    const sportsHudText = playableCourts.getHudText()
      || rivalPlayableCourts.getHudText()
      || sportsCourts.getHudText(playerPosition);
    const showBankPrompt = pointerLocked && bankInteraction !== null && !showMetroPrompt;
    const showSportsPrompt = pointerLocked
      && sportsInteraction !== null
      && !bankInteraction
      && !waterparkInteraction
      && !showMetroPrompt;
    const showWaterparkPrompt = pointerLocked
      && waterparkInteraction !== null
      && !bankInteraction
      && !sportsInteraction
      && !showMetroPrompt;
    const showMallPrompt = pointerLocked
      && mallInteraction !== null
      && metroInteraction === null
      && mountainInteraction === null
      && clubElevatorInteraction === null
      && !waterparkInteraction
      && !sportsInteraction
      && !bankInteraction
      && airportInteraction === null
      && sunnySideInteraction === null;
    const showClubPrompt = pointerLocked
      && clubElevatorInteraction !== null
      && metroInteraction === null
      && mountainInteraction === null
      && !waterparkInteraction
      && !sportsInteraction
      && !bankInteraction
      && airportInteraction === null
      && sunnySideInteraction === null;
    const showHousePrompt = pointerLocked
      && houseInteraction !== null
      && metroInteraction === null
      && mallInteraction === null
      && mountainInteraction === null
      && clubElevatorInteraction === null
      && !waterparkInteraction
      && !sportsInteraction
      && !bankInteraction
      && airportInteraction === null
      && sunnySideInteraction === null;
    const showMountainPrompt = pointerLocked
      && mountainInteraction !== null
      && metroInteraction === null
      && !bankInteraction
      && !waterparkInteraction
      && !sportsInteraction
      && airportInteraction === null
      && sunnySideInteraction === null;
    mallPrompt.classList.toggle(
      'hidden',
      !showMallPrompt
        && !showClubPrompt
        && !showHousePrompt
        && !showMountainPrompt
        && !showLandmarkPrompt
        && !showMissionPrompt,
    );
    mallPromptAction.textContent = showMissionPrompt && missionInteraction
      ? `PRESS E TO ${missionInteraction.action}`
      : showLandmarkPrompt && sunnySideInteraction
        ? `PRESS E TO ${sunnySideInteraction.action}`
      : mountainInteraction
      ? `PRESS E TO ${mountainInteraction.action}`
      : mallInteraction
      ? `PRESS E TO ${mallInteraction.action}`
      : clubElevatorInteraction
        ? `PRESS E TO ${clubElevatorInteraction.action}`
        : houseInteraction ? `PRESS E TO ${houseInteraction.action}` : 'PRESS E';
    mallPromptName.textContent = (showMissionPrompt ? missionInteraction?.name : null)
      ?? (showLandmarkPrompt ? sunnySideInteraction?.name : null)
      ?? mountainInteraction?.name
      ?? mallInteraction?.name
      ?? clubElevatorInteraction?.name
      ?? houseInteraction?.name
      ?? 'GRAND MALL';
    metroPrompt.classList.toggle('hidden', !showMetroPrompt);
    metroPromptAction.textContent = metroInteraction
      ? `PRESS E TO ${metroInteraction.action}`
      : 'PRESS E';
    metroPromptName.textContent = metroInteraction?.name ?? 'NEON CITY METRO';
    const metroArrivalText = world.metroSystem.getArrivalText(playerPosition);
    metroHudText.textContent = metroArrivalText;
    metroHud.classList.toggle('hidden', !pointerLocked || metroArrivalText.length === 0);
    metroTransition.style.opacity = String(world.metroSystem.transitionOpacity);
    metroTransition.classList.toggle('hidden', world.metroSystem.transitionOpacity <= 0.01);
    metroSelector.classList.toggle(
      'hidden',
      !world.metroSystem.selectorOpen || world.metroSystem.transitionOpacity > 0.01,
    );
    metroCurrentStop.textContent = `CURRENT · ${world.metroSystem.destinationStops.find(
      (stop) => stop.id === world.metroSystem.currentStopId,
    )?.name ?? 'NEON CENTRAL METRO'}`;
    for (const button of document.querySelectorAll<HTMLButtonElement>('[data-metro-stop]')) {
      button.disabled = button.dataset.metroStop === world.metroSystem.currentStopId;
    }
    airportPrompt.classList.toggle('hidden', !showAirportPrompt);
    airportPromptAction.textContent = airportInteraction
      ? `PRESS E TO ${airportInteraction.action}`
      : 'PRESS E';
    airportPromptName.textContent = airportInteraction?.name ?? 'NEON CITY INTERNATIONAL AIRPORT';
    bankPrompt.classList.toggle('hidden', !showBankPrompt);
    bankPromptAction.textContent = bankInteraction ? `PRESS E TO ${bankInteraction.action}` : 'PRESS E';
    bankPromptName.textContent = bankInteraction?.name ?? 'NEON CITY BANK';
    waterparkPrompt.classList.toggle('hidden', !showWaterparkPrompt && !showSportsPrompt);
    waterparkPromptAction.textContent = sportsInteraction
      ? `PRESS ${sportsInteraction.key} TO ${sportsInteraction.action}`
      : waterparkInteraction
        ? `PRESS E TO ${waterparkInteraction.action}`
      : 'PRESS E';
    waterparkPromptName.textContent = sportsInteraction?.name ?? waterparkInteraction?.name ?? 'WATERPARK';
    waterparkArcadeText.textContent = waterpark.arcadeHudText;
    waterparkArcadeHud.classList.toggle(
      'hidden',
      !pointerLocked || waterpark.arcadeHudText.length === 0,
    );
    mallElevator.classList.toggle('hidden', !mallManager.floorSelectorIsOpen);
    mallBanner.classList.toggle('hidden', !mallManager.bannerVisible);
    mallBanner.textContent = mallManager.bannerText;
    const inMall = mallManager.isInsideMall(playerPosition);
    mallFloorLabel.classList.toggle('hidden', !inMall);
    mallFloorLabel.textContent = `FLOOR ${mallManager.currentFloor + 1} · ${mallManager.currentFloorName.toUpperCase()}`;

    const nearby = traffic.getNearbyVehicle(playerPosition);
    const interaction = npcManager.getInteractionPrompt(playerPosition, isDriving);
    const priorityEInteraction = mallInteraction !== null
      || metroInteraction !== null
      || missionInteraction !== null
      || sunnySideInteraction !== null
      || mountainInteraction !== null
      || clubElevatorInteraction !== null
      || bankInteraction !== null
      || houseInteraction !== null
      || airportInteraction !== null
      || waterparkInteraction !== null
      || sportsInteraction !== null
      || (coastalActionPrompt?.key === 'E')
      || (!isDriving && world.isNearClubBar(playerPosition));
    const showVehiclePrompt = pointerLocked
      && !isDriving
      && !traffic.isHijacking
      && !showCoastalPrompt
      && mallInteraction === null
      && metroInteraction === null
      && missionInteraction === null
      && sunnySideInteraction === null
      && mountainInteraction === null
      && clubElevatorInteraction === null
      && houseInteraction === null
      && airportInteraction === null
      && bankInteraction === null
      && waterparkInteraction === null
      && sportsInteraction === null
      && !world.isNearClubBar(playerPosition)
      && interaction?.key !== 'E'
      && nearby !== null;
    vehiclePrompt.classList.toggle('hidden', !showVehiclePrompt);
    vehiclePromptAction.textContent = nearby?.type === 'bike' ? 'PRESS E TO HIJACK SUPERBIKE' : 'PRESS E TO HIJACK';
    nearbyVehicle.textContent = nearby?.displayName ?? 'TRAFFIC';
    const showDrinkPrompt = pointerLocked
      && !isDriving
      && metroInteraction === null
      && mallInteraction === null
      && missionInteraction === null
      && sunnySideInteraction === null
      && mountainInteraction === null
      && clubElevatorInteraction === null
      && houseInteraction === null
      && airportInteraction === null
      && bankInteraction === null
      && world.isNearClubBar(playerPosition);
    drinkPrompt.classList.toggle('hidden', !showDrinkPrompt);
    const showNPCPrompt = pointerLocked
      && interaction !== null
      && !showCoastalPrompt
      && !(interaction.key === 'E' && priorityEInteraction);
    npcPrompt.classList.toggle('hidden', !showNPCPrompt);
    npcPromptKey.textContent = interaction?.key ?? 'F';
    npcPromptAction.textContent = interaction ? `PRESS TO ${interaction.action}` : 'PRESS TO RECRUIT';
    npcPromptName.textContent = interaction?.name ?? '';
    npcPrompt.style.bottom = (showVehiclePrompt || showDrinkPrompt || showMallPrompt || showClubPrompt || showHousePrompt || showMountainPrompt || showLandmarkPrompt || showMissionPrompt || showWaterparkPrompt || showSportsPrompt || showBankPrompt || showCoastalPrompt || showAirportPrompt || showMetroPrompt) && showNPCPrompt
      ? '164px'
      : '112px';
    coastalPrompt.classList.toggle('hidden', !showCoastalPrompt);
    coastalPromptKey.textContent = coastalActionPrompt?.key ?? 'E';
    coastalPromptAction.textContent = coastalActionPrompt
      ? `PRESS ${coastalActionPrompt.key} TO ${coastalActionPrompt.action}`
      : 'PRESS E';
    coastalPromptName.textContent = coastalActionPrompt?.name ?? 'NEON MARINA';
    const showCoastalHud = pointerLocked
      && (world.coastalZone.isDistrict(playerPosition.x, playerPosition.z) || world.coastalZone.fishCount > 0);
    coastalHud.classList.toggle('hidden', !showCoastalHud);
    coastalFishCount.textContent = String(world.coastalZone.fishCount);
    coastalFishEarnings.textContent = `$${world.coastalZone.fishingEarnings.toLocaleString('en-US')}`;
    coastalFishLog.textContent = world.coastalZone.recentFishLog || 'Cast a line for a surprise.';
    coastalBanner.textContent = world.coastalZone.fishBannerText;
    coastalBanner.classList.toggle('hidden', !pointerLocked || world.coastalZone.fishBannerText.length === 0);
    advaitShout.classList.toggle('hidden', !pointerLocked || !npcManager.advaitShoutVisible);
    advaitShout.textContent = npcManager.advaitShoutText;

    vipDialogue.classList.toggle('hidden', !npcManager.dialogueOpen);
    vipDialogueLine.textContent = npcManager.dialogueLine;
    vipBoostTime.textContent = `${Math.ceil(player.vipBoostRemaining)}s`;

    if (drivingVehicle || drivingBoat || airportVehicle) {
      vehicleSpeed.textContent = String(drivingVehicle?.speedKmh ?? drivingBoat?.speedKmh ?? airportVehicle?.speedKmh ?? 0);
      vehicleKind.textContent = drivingBoat?.name ?? drivingVehicle?.displayName ?? airportVehicle?.name ?? 'VEHICLE';
      const pilotingAircraft = airportVehicle !== null
        && (airportVehicle.kind === 'jet' || airportVehicle.kind === 'prop' || airportVehicle.kind === 'executive');
      vehicleAltitude.classList.toggle('hidden', !pilotingAircraft);
      vehicleAltitude.textContent = `ALT ${Math.round(airportVehicle?.altitude ?? 0)} M`;
      const durability = drivingVehicle?.durability ?? drivingBoat?.durability ?? airportVehicle?.durability ?? 100;
      vehicleDurabilityValue.textContent = `${Math.round(durability)}%`;
      vehicleDurabilityFill.style.width = `${durability}%`;
      vehicleDurabilityFill.classList.toggle('low', durability < 30);
      if (airportVehicle) {
        const fixedWing = airportVehicle.kind === 'jet' || airportVehicle.kind === 'prop' || airportVehicle.kind === 'executive';
        driveMainKey.textContent = fixedWing ? 'U' : 'SPACE';
        driveSpaceLabel.textContent = fixedWing ? 'CLIMB' : airportVehicle.kind === 'helicopter' ? 'LIFT' : 'BRAKE';
        driveBoostLabel.textContent = fixedWing
          ? 'AFTERBURNER'
          : airportVehicle.kind === 'helicopter'
            ? 'LOWER'
          : 'BRAKE';
        driveStatus.textContent = fixedWing
          ? 'W/S THROTTLE · A RIGHT · D LEFT · U CLIMB · SHIFT BOOST · E EXIT/EJECT'
          : airportVehicle.kind === 'helicopter'
            ? 'W/S THROTTLE · A/D YAW · SPACE LIFT · SHIFT LOWER · E EXIT'
            : 'W/S DRIVE · A/D STEER · E EXIT';
      } else if (drivingBoat) {
        driveMainKey.textContent = 'SPACE';
        driveSpaceLabel.textContent = 'FISH';
        driveBoostLabel.textContent = 'EXIT';
        driveStatus.textContent = 'W THROTTLE · A/D STEER · F FISH · E EXIT';
      } else if (drivingVehicle) {
      driveMainKey.textContent = 'SPACE';
      driveSpaceLabel.textContent = drivingVehicle.type === 'bike' ? 'WHEELIE' : 'DRIFT';
      driveBoostLabel.textContent = drivingVehicle.type === 'bike' ? 'TURBO' : 'NITRO';
      driveStatus.textContent = drivingVehicle.type === 'bike'
        ? 'SPACE WHEELIE · SHIFT TURBO · H HONK · E EXIT'
        : drivingVehicle.speedKmh > 70 ? 'SPACE DRIFT · H HONK · E EXIT' : 'SHIFT NITRO · H HONK · E EXIT';
      }
    }

    if (pointerLocked) {
      status.textContent = traffic.isHijacking
        ? 'Taking the wheel'
        : metroArrivalText
          ? metroArrivalText
        : bankHeist.statusLabel
          ? bankHeist.statusLabel
        : npcManager.wantedStars > 0
          ? `WANTED ${npcManager.wantedStars}★ · B $${npcManager.bribeCost.toLocaleString('en-US')} BRIBE · BREAK PURSUIT`
        : world.mountainStatusLabel
          ? world.mountainStatusLabel
        : sportsHudText
          ? sportsHudText
        : world.isInsideClub(playerPosition)
          ? playerPosition.y > 0.5 ? 'NEON CLUB · VIP FLOOR' : 'NEON CLUB · DANCE FLOOR'
        : world.coastalZone.hudStatus
          ? world.coastalZone.hudStatus
        : drivingBoat
          ? `BOATING · ${drivingBoat.speedKmh} KM/H`
        : drivingVehicle
          ? drivingVehicle.speedKmh > 0 ? 'Cruising' : 'At a standstill'
          : player.isSwimming
            ? 'Swimming · head toward the beach'
          : waterpark.rideLabel
            ? `Riding ${waterpark.rideLabel}`
          : player.neonRushRemaining > 0
            ? `Neon Rush · ${Math.ceil(player.neonRushRemaining)}s`
          : player.turboKicksRemaining > 0
            ? `Turbo Kicks · ${Math.ceil(player.turboKicksRemaining)}s`
          : player.vipBoostRemaining > 0
            ? `VIP boost · ${Math.ceil(player.vipBoostRemaining)}s`
          : player.isSprinting
            ? 'Sprinting'
            : player.isGrounded
              ? 'Ready to explore'
              : 'In the air';
    }
  }

  player.updateNameplate(elapsed);

  renderer.render(world.scene, camera);
}

updateCamera(1);
animate();
