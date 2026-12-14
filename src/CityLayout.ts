export const CITY_LIMIT = 478;
export const ROAD_CENTER_LIMIT = 440;
export const ROAD_SPACING = 40;
export const ROAD_SURFACE_TEXTURE_TILE_SIZE = 8;
export const EAST_DISTRICT_MIN_X = 440;
export const EAST_DISTRICT_MAX_X = 840;
export const EAST_DISTRICT_MIN_Z = -420;
export const EAST_DISTRICT_MAX_Z = 420;
export const EAST_DISTRICT_ROAD_CENTERS_X = Array.from({ length: 9 }, (_, index) => 480 + index * ROAD_SPACING);
export const EAST_DISTRICT_ROAD_CENTERS_Z = Array.from({ length: 21 }, (_, index) => -400 + index * ROAD_SPACING);
export const ROAD_CENTERS = Array.from(
  { length: ROAD_CENTER_LIMIT / ROAD_SPACING * 2 + 1 },
  (_, index) => -ROAD_CENTER_LIMIT + index * ROAD_SPACING,
);
export const HIGHWAY_CENTER_OFFSET = ROAD_CENTER_LIMIT - ROAD_SPACING;
export const HIGHWAY_CENTERS = [-HIGHWAY_CENTER_OFFSET, HIGHWAY_CENTER_OFFSET] as const;
export const HIGHWAY_WIDTH = 28;
export const CITY_GROUND_SIZE = 1680;

export function isHighwayCenter(center: number): boolean {
  return center === -HIGHWAY_CENTER_OFFSET || center === HIGHWAY_CENTER_OFFSET;
}
