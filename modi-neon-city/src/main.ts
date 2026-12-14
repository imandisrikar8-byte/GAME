import * as THREE from 'three';
import { Audio } from './Audio';
import { MallManager } from './MallManager';
import { NPCManager } from './NPCManager';
import { Player } from './Player';
import { TrafficManager } from './TrafficManager';
import { World } from './World';
import './style.css';

function requireElement<T extends HTMLElement>(selector: string): T {
  const element = document.querySelector<T>(selector);
  if (!element) throw new Error(`The game UI element "${selector}" could not be initialized.`);
  return element;
}

const game = requireElement<HTMLDivElement>('#game');
const titleScreen = requireElement<HTMLElement>('#title-screen');
const playButton = requireElement<HTMLButtonElement>('#play-button');
const coordinates = requireElement<HTMLElement>('#coordinates');
const staminaFill = requireElement<HTMLDivElement>('#stamina-fill');
const staminaValue = requireElement<HTMLElement>('#stamina-value');
const timeOfDayLabel = requireElement<HTMLElement>('#time-of-day');
const fpsCounter = requireElement<HTMLElement>('#fps-counter');
const weaponHud = requireElement<HTMLDivElement>('#weapon-hud');
const weaponAmmo = requireElement<HTMLElement>('#weapon-ammo');
const weaponState = requireElement<HTMLElement>('#weapon-state');
const weaponToast = requireElement<HTMLDivElement>('#weapon-toast');
const cashTotal = requireElement<HTMLElement>('#cash-total');
const cashToast = requireElement<HTMLElement>('#cash-toast');
const wantedLevel = requireElement<HTMLElement>('#wanted-level');
const status = requireElement<HTMLElement>('#status');
const vehiclePrompt = requireElement<HTMLDivElement>('#vehicle-prompt');
const vehiclePromptAction = requireElement<HTMLElement>('#vehicle-prompt-action');
const nearbyVehicle = requireElement<HTMLElement>('#nearby-vehicle');
const drinkPrompt = requireElement<HTMLDivElement>('#drink-prompt');
const advaitShout = requireElement<HTMLDivElement>('#advait-shout');
const neonTint = requireElement<HTMLDivElement>('#neon-tint');
const mallPrompt = requireElement<HTMLDivElement>('#mall-prompt');
const mallPromptAction = requireElement<HTMLElement>('#mall-prompt-action');
const mallPromptName = requireElement<HTMLElement>('#mall-prompt-name');
const mallFloorLabel = requireElement<HTMLElement>('#mall-floor-label');
const mallBanner = requireElement<HTMLDivElement>('#mall-banner');
const mallElevator = requireElement<HTMLElement>('#mall-elevator');
const mallElevatorClose = requireElement<HTMLButtonElement>('#mall-elevator-close');
const driveHud = requireElement<HTMLElement>('#drive-hud');
const footControls = requireElement<HTMLElement>('#foot-controls');
const driveControls = requireElement<HTMLElement>('#drive-controls');
const vehicleSpeed = requireElement<HTMLElement>('#vehicle-speed');
const vehicleKind = requireElement<HTMLElement>('#vehicle-kind');
const driveStatus = requireElement<HTMLElement>('#drive-status');
const driveSpaceLabel = requireElement<HTMLElement>('#drive-space-label');
const driveBoostLabel = requireElement<HTMLElement>('#drive-boost-label');
const npcPrompt = requireElement<HTMLDivElement>('#npc-prompt');
const npcPromptKey = requireElement<HTMLElement>('#npc-prompt-key');
const npcPromptAction = requireElement<HTMLElement>('#npc-prompt-action');
const npcPromptName = requireElement<HTMLElement>('#npc-prompt-name');
const vipDialogue = requireElement<HTMLElement>('#vip-dialogue');
const vipDialogueLine = requireElement<HTMLElement>('#vip-dialogue-line');
const vipBoostTime = requireElement<HTMLElement>('#vip-boost-time');
const vipDialogueClose = requireElement<HTMLButtonElement>('#vip-dialogue-close');

const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(0.8);
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = false;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.9;
game.appendChild(renderer.domElement);

const world = new World();
world.initializeAtmosphere();
timeOfDayLabel.textContent = 'GOLDEN HOUR';
const player = new Player(world);
player.setMachineGunEquipped(true);
const audio = new Audio();
const traffic = new TrafficManager(world, audio);
const npcManager = new NPCManager(world, audio);
const mallManager = new MallManager(world, audio);
const camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.1, 220);
const clock = new THREE.Clock();
const cameraTarget = new THREE.Vector3();
const desiredCameraPosition = new THREE.Vector3();
const lookTarget = new THREE.Vector3();
const safehouseSpawn = new THREE.Vector3();
const playerCullBounds = new THREE.Box3();
const playerCullBoundsSize = new THREE.Vector3(120, 40, 120);
const gunDirection = new THREE.Vector3();
const gunMuzzlePosition = new THREE.Vector3();
const gunHitPoint = new THREE.Vector3();
const gunTracerEnd = new THREE.Vector3();
const gunMagazineSize = 30;
let gunAmmo = gunMagazineSize;
let gunReserve = 270;
let gunCooldown = 0;
let gunMuzzleFlashTimer = 0;
let gunToastTimer = 4;
let gunToastMessage = 'MACHINE GUN EQUIPPED (PRESS G)';
let hitStopTimer = 0;
let firing = false;
let cameraYaw = 0;
let cameraPitch = 0.22;
let pointerLocked = false;
let vehicleCameraOffset = 0;
let lastDrivingYaw = 0;
let wasDriving = false;
let elapsed = 0;
let fpsElapsed = 0;
let fpsFrames = 0;
let hudElapsed = 0;

world.setInteriorCullDistance(35);
mallManager.setInteriorCullDistance(35);
npcManager.setCrowdCullDistance(60);

playButton.addEventListener('click', () => {
  audio.unlock();
  renderer.domElement.requestPointerLock();
});

vipDialogueClose.addEventListener('click', () => npcManager.closeDialogue());
mallElevatorClose.addEventListener('click', () => mallManager.closeFloorSelector());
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
  status.textContent = !pointerLocked
    ? 'Click to continue'
    : traffic.isDriving
      ? 'Behind the wheel'
      : 'Ready to explore';
});

document.addEventListener('mousemove', (event) => {
  if (!pointerLocked) return;
  if (traffic.isDriving) vehicleCameraOffset -= event.movementX * 0.0025;
  else cameraYaw -= event.movementX * 0.0025;
  cameraPitch = THREE.MathUtils.clamp(cameraPitch + event.movementY * 0.0018, -0.08, 0.72);
});

function fireMachineGun(): void {
  if (!pointerLocked || traffic.isDriving || npcManager.dialogueOpen || !player.hasMachineGun || gunCooldown > 0) return;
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
  const hit = npcManager.shootAt(gunMuzzlePosition, gunDirection, gunHitPoint);
  if (hit) gunTracerEnd.copy(gunHitPoint);
  else gunTracerEnd.copy(gunMuzzlePosition).addScaledVector(gunDirection, 90);
  npcManager.spawnTracer(gunMuzzlePosition, gunTracerEnd);
  player.showMuzzleFlash(true);
  gunMuzzleFlashTimer = 0.055;
  audio.playMachineGunShot();
  if (hit) hitStopTimer = Math.max(hitStopTimer, 0.04);
}

window.addEventListener('keydown', (event) => {
  if (event.repeat) return;
  const position = traffic.getPlayerPosition(player);
  if (mallManager.floorSelectorIsOpen) {
    event.preventDefault();
    mallManager.handleKey(event.code, player, position);
    return;
  }
  if (!pointerLocked) return;
  if (event.code === 'KeyN') {
    timeOfDayLabel.textContent = world.cycleTimeOfDay();
    return;
  }
  if (event.code === 'KeyG' && !traffic.isDriving && !npcManager.dialogueOpen) {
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
  if (mallManager.handleKey(event.code, player, position)) return;
  if (event.code === 'KeyE') {
    const houseInteraction = !traffic.isDriving ? world.getHouseInteraction(position) : null;
    if (houseInteraction) {
      const used = world.useHouseInteraction(position);
      if (used?.kind === 'rest') {
        player.rest();
        audio.playMallChime();
      } else if (used?.kind === 'fridge') {
        player.stamina = 100;
        audio.playMallChime();
      } else if (used?.kind === 'safehouse') {
        audio.playMallChime();
        status.textContent = 'Safehouse spawn saved · press H to return';
      }
    } else if (!traffic.isDriving && world.isNearClubBar(position)) {
      player.stamina = 100;
      player.grantNeonRush(20);
      audio.playNeonDrink();
      world.spawnClubSparkles(position);
    } else if (npcManager.handleInteractionKey(event.code, player, traffic, pointerLocked)) {
      return;
    } else {
      traffic.toggleVehicle(player);
    }
  }
  if (event.code === 'KeyH') {
    if (traffic.isDriving) {
      traffic.getDrivingVehicle()?.honk();
    } else {
      const spawn = world.getSafehouseSpawn(safehouseSpawn);
      if (spawn) {
        player.setPosition(spawn);
        cameraYaw = 0;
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
  if (event.button !== 0 || !pointerLocked || traffic.isDriving || npcManager.dialogueOpen) return;
  if (player.hasMachineGun) {
    firing = true;
    fireMachineGun();
    return;
  }
  player.punch();
  const hit = npcManager.punchNearby(player.position, cameraYaw);
  audio.playPunch(hit);
});

document.addEventListener('pointerup', (event) => {
  if (event.button === 0) firing = false;
});

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(0.8);
  renderer.setSize(window.innerWidth, window.innerHeight);
});

function updateCamera(deltaTime: number): void {
  const drivingVehicle = traffic.getDrivingVehicle();
  const playerPosition = traffic.getPlayerPosition(player);
  const viewYaw = drivingVehicle ? drivingVehicle.yaw + vehicleCameraOffset : cameraYaw;
  cameraTarget.set(playerPosition.x, playerPosition.y + (drivingVehicle ? 1.08 : 1.23), playerPosition.z);
  const distance = drivingVehicle ? 9.2 : 6.6;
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
  const smoothing = 1 - Math.exp(-(drivingVehicle ? 5.4 : 7.5) * Math.min(deltaTime, 0.1));
  camera.position.lerp(desiredCameraPosition, smoothing);
  lookTarget.copy(cameraTarget);
  camera.lookAt(lookTarget);
}

function animate(): void {
  const frameTime = Math.min(clock.getDelta(), 0.25);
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
  if (fpsElapsed >= 0.5) {
    fpsCounter.textContent = `${Math.round(fpsFrames / fpsElapsed)} FPS`;
    fpsElapsed = 0;
    fpsFrames = 0;
  }
  player.update(deltaTime, cameraYaw, pointerLocked && !traffic.isDriving && !mallManager.floorSelectorIsOpen);
  playerCullBounds.setFromCenterAndSize(traffic.getPlayerPosition(player), playerCullBoundsSize);
  traffic.update(deltaTime, player, pointerLocked, playerCullBounds);
  const playerPosition = traffic.getPlayerPosition(player);
  playerCullBounds.setFromCenterAndSize(playerPosition, playerCullBoundsSize);
  npcManager.update(deltaTime, player, traffic, playerCullBounds);
  mallManager.update(deltaTime, player, playerPosition);
  world.update(deltaTime, playerPosition);
  audio.updateClubMusic(world.isInsideClub(playerPosition));
  audio.updateCinemaAudio(mallManager.isInsideTheater(playerPosition));
  const drivingVehicle = traffic.getDrivingVehicle();

  if (!wasDriving && traffic.isDriving) {
    vehicleCameraOffset = 0;
    cameraPitch = 0.13;
  } else if (wasDriving && !traffic.isDriving) {
    cameraYaw = lastDrivingYaw + vehicleCameraOffset;
    vehicleCameraOffset = 0;
  }
  wasDriving = traffic.isDriving;

  updateCamera(deltaTime);
  if (firing && !hitStopped) fireMachineGun();

  if (drivingVehicle) lastDrivingYaw = drivingVehicle.yaw;
  hudElapsed += deltaTime;
  if (hudElapsed >= 0.1) {
    hudElapsed = 0;
    coordinates.innerHTML = `X ${playerPosition.x.toFixed(1)}&nbsp;&nbsp; Z ${playerPosition.z.toFixed(1)}`;
    cashTotal.textContent = `$${npcManager.cashTotal.toLocaleString('en-US')}`;
    cashToast.textContent = npcManager.cashToast;
    cashToast.classList.toggle('hidden', !npcManager.cashToastVisible);
    wantedLevel.classList.toggle('hidden', npcManager.wantedStars === 0);
    wantedLevel.classList.toggle('active', npcManager.wantedStars > 0);
    wantedLevel.textContent = `${'★'.repeat(npcManager.wantedStars)}${'☆'.repeat(3 - npcManager.wantedStars)}`;
    const stamina = Math.round(player.stamina);
    staminaFill.style.width = `${stamina}%`;
    staminaFill.classList.toggle('low', stamina < 25);
    staminaFill.classList.toggle('neon-rush', player.neonRushRemaining > 0);
    staminaValue.textContent = `${stamina}%`;
    weaponAmmo.textContent = `${gunAmmo} / ${gunReserve}`;
    weaponState.textContent = player.hasMachineGun ? 'ACTIVE' : 'STOWED';
    weaponHud.classList.toggle('stowed', !player.hasMachineGun);
    weaponToast.textContent = gunToastMessage;
    weaponToast.classList.toggle('hidden', !pointerLocked || gunToastTimer <= 0);
    neonTint.classList.toggle('active', player.neonRushRemaining > 0);

    driveHud.classList.toggle('hidden', !drivingVehicle);
    footControls.classList.toggle('hidden', Boolean(drivingVehicle));
    driveControls.classList.toggle('hidden', !drivingVehicle);
    const mallInteraction = mallManager.getInteractionPrompt(playerPosition, Boolean(drivingVehicle));
    const houseInteraction = !drivingVehicle ? world.getHouseInteraction(playerPosition) : null;
    const showMallPrompt = pointerLocked && mallInteraction !== null;
    const showHousePrompt = pointerLocked && houseInteraction !== null && mallInteraction === null;
    mallPrompt.classList.toggle('hidden', !showMallPrompt && !showHousePrompt);
    mallPromptAction.textContent = mallInteraction
      ? `PRESS E TO ${mallInteraction.action}`
      : houseInteraction ? `PRESS E TO ${houseInteraction.action}` : 'PRESS E';
    mallPromptName.textContent = mallInteraction?.name ?? houseInteraction?.name ?? 'GRAND MALL';
    mallElevator.classList.toggle('hidden', !mallManager.floorSelectorIsOpen);
    mallBanner.classList.toggle('hidden', !mallManager.bannerVisible);
    mallBanner.textContent = mallManager.bannerText;
    const inMall = mallManager.isInsideMall(playerPosition);
    mallFloorLabel.classList.toggle('hidden', !inMall);
    mallFloorLabel.textContent = `FLOOR ${mallManager.currentFloor + 1} · ${mallManager.currentFloorName.toUpperCase()}`;

    const nearby = traffic.getNearbyVehicle(player.position);
    const interaction = npcManager.getInteractionPrompt(playerPosition, Boolean(drivingVehicle));
    const priorityEInteraction = mallInteraction !== null
      || houseInteraction !== null
      || (!drivingVehicle && world.isNearClubBar(playerPosition));
    const showVehiclePrompt = pointerLocked
      && !drivingVehicle
      && !traffic.isHijacking
      && mallInteraction === null
      && houseInteraction === null
      && !world.isNearClubBar(playerPosition)
      && interaction?.key !== 'E'
      && nearby !== null;
    vehiclePrompt.classList.toggle('hidden', !showVehiclePrompt);
    vehiclePromptAction.textContent = nearby?.type === 'bike' ? 'PRESS E TO HIJACK SUPERBIKE' : 'PRESS E TO HIJACK';
    nearbyVehicle.textContent = nearby?.displayName ?? 'TRAFFIC';
    const showDrinkPrompt = pointerLocked
      && !drivingVehicle
      && mallInteraction === null
      && houseInteraction === null
      && world.isNearClubBar(playerPosition);
    drinkPrompt.classList.toggle('hidden', !showDrinkPrompt);
    const showNPCPrompt = pointerLocked
      && interaction !== null
      && !(interaction.key === 'E' && priorityEInteraction);
    npcPrompt.classList.toggle('hidden', !showNPCPrompt);
    npcPromptKey.textContent = interaction?.key ?? 'F';
    npcPromptAction.textContent = interaction ? `PRESS TO ${interaction.action}` : 'PRESS TO RECRUIT';
    npcPromptName.textContent = interaction?.name ?? '';
    npcPrompt.style.bottom = (showVehiclePrompt || showDrinkPrompt || showMallPrompt || showHousePrompt) && showNPCPrompt
      ? '164px'
      : '112px';
    advaitShout.classList.toggle('hidden', !pointerLocked || !npcManager.advaitShoutVisible);
    advaitShout.textContent = npcManager.advaitShoutText;

    vipDialogue.classList.toggle('hidden', !npcManager.dialogueOpen);
    vipDialogueLine.textContent = npcManager.dialogueLine;
    vipBoostTime.textContent = `${Math.ceil(player.vipBoostRemaining)}s`;

    if (drivingVehicle) {
      vehicleSpeed.textContent = String(drivingVehicle.speedKmh);
      vehicleKind.textContent = drivingVehicle.displayName;
      driveSpaceLabel.textContent = drivingVehicle.type === 'bike' ? 'WHEELIE' : 'DRIFT';
      driveBoostLabel.textContent = drivingVehicle.type === 'bike' ? 'TURBO' : 'NITRO';
      driveStatus.textContent = drivingVehicle.type === 'bike'
        ? 'SPACE WHEELIE · SHIFT TURBO · H HONK · E EXIT'
        : drivingVehicle.speedKmh > 70 ? 'SPACE DRIFT · H HONK · E EXIT' : 'SHIFT NITRO · H HONK · E EXIT';
    }

    if (pointerLocked) {
      status.textContent = traffic.isHijacking
        ? 'Taking the wheel'
        : drivingVehicle
          ? drivingVehicle.speedKmh > 0 ? 'Cruising' : 'At a standstill'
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
  requestAnimationFrame(animate);
}

updateCamera(1);
animate();
