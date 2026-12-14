export const MALL_CENTER_X = -20;
export const MALL_CENTER_Z = -20;
export const MALL_FLOORS = 5;
export const MALL_FLOOR_HEIGHT = 4.2;
export const MALL_HALF_EXTENT = 11.5;
export const MALL_ATRIUM_HALF_EXTENT = 4.5;
export const MALL_RAMP_START_X = MALL_CENTER_X - 9.2;
export const MALL_RAMP_END_X = MALL_CENTER_X - 1.2;

export type MallRampLane = 'up' | 'down' | 'stairs';

export type MallRampSurface = {
  floor: number;
  lane: MallRampLane;
  height: number;
  direction: 1 | -1;
  startX: number;
  endX: number;
  z: number;
};

export function getMallRampSurfaces(x: number, z: number): MallRampSurface[] {
  if (x < MALL_RAMP_START_X || x > MALL_RAMP_END_X) return [];
  const rampProgress = (x - MALL_RAMP_START_X) / (MALL_RAMP_END_X - MALL_RAMP_START_X);
  const lanes: Array<{ lane: MallRampLane; z: number; direction: 1 | -1; width: number }> = [
    { lane: 'up', z: MALL_CENTER_Z - 8.6, direction: 1, width: 0.52 },
    { lane: 'down', z: MALL_CENTER_Z - 9.8, direction: -1, width: 0.52 },
    { lane: 'stairs', z: MALL_CENTER_Z - 5.5, direction: 1, width: 0.88 },
  ];

  const surfaces: MallRampSurface[] = [];
  for (const ramp of lanes) {
    if (Math.abs(z - ramp.z) > ramp.width) continue;
    for (let floor = 0; floor < MALL_FLOORS - 1; floor++) {
      const progress = rampProgress;
      surfaces.push({
        floor,
        lane: ramp.lane,
        height: (floor + progress) * MALL_FLOOR_HEIGHT,
        direction: ramp.direction,
        startX: ramp.lane === 'down' ? MALL_RAMP_END_X : MALL_RAMP_START_X,
        endX: ramp.lane === 'down' ? MALL_RAMP_START_X : MALL_RAMP_END_X,
        z: ramp.z,
      });
    }
  }
  return surfaces;
}

export function getMallRampSurface(x: number, z: number, nearY: number): MallRampSurface | null {
  let closest: MallRampSurface | null = null;
  let closestDistance = 0.65;
  for (const surface of getMallRampSurfaces(x, z)) {
    const distance = Math.abs(surface.height - nearY);
    if (distance < closestDistance) {
      closest = surface;
      closestDistance = distance;
    }
  }
  return closest;
}

export function getMallFloorHeight(x: number, z: number, maximumY: number): number | null {
  if (Math.abs(x - MALL_CENTER_X) > MALL_HALF_EXTENT - 0.25
    || Math.abs(z - MALL_CENTER_Z) > MALL_HALF_EXTENT - 0.25) return null;

  let floorHeight: number | null = 0;
  const inAtrium = Math.abs(x - MALL_CENTER_X) < MALL_ATRIUM_HALF_EXTENT
    && Math.abs(z - MALL_CENTER_Z) < MALL_ATRIUM_HALF_EXTENT;

  for (let floor = 1; floor < MALL_FLOORS; floor++) {
    const height = floor * MALL_FLOOR_HEIGHT;
    if (!inAtrium && height <= maximumY + 0.16 && (floorHeight === null || height > floorHeight)) {
      floorHeight = height;
    }
  }

  for (const ramp of getMallRampSurfaces(x, z)) {
    if (ramp.height <= maximumY + 0.16 && (floorHeight === null || ramp.height > floorHeight)) {
      floorHeight = ramp.height;
    }
  }
  return floorHeight;
}
