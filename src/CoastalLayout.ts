export const COASTAL_CITY_EDGE_Z = 440;
export const COASTAL_BOARDWALK_Z = 505;
export const COASTAL_BEACH_START_Z = 548;
export const COASTAL_SHORELINE_Z = 732;
export const COASTAL_WATERLINE_Z = COASTAL_SHORELINE_Z;
export const COASTAL_WORLD_LIMIT_X = 880;
export const COASTAL_WORLD_LIMIT_Z = 1720;
export const COASTAL_RENDER_RADIUS = 1120;

export function isCoastalWater(x: number, z: number): boolean {
  return Math.abs(x) <= COASTAL_WORLD_LIMIT_X && z >= COASTAL_WATERLINE_Z;
}

export function isCoastalDistrict(x: number, z: number): boolean {
  return Math.abs(x) <= COASTAL_WORLD_LIMIT_X
    && z >= COASTAL_CITY_EDGE_Z
    && z <= COASTAL_WORLD_LIMIT_Z;
}
