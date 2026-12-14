export const WATERPARK_CENTER_X = 160;
export const WATERPARK_CENTER_Z = 160;
export const WATERPARK_HALF_EXTENT = 124;

export function isWithinWaterpark(x: number, z: number, padding = 0): boolean {
  return Math.abs(x - WATERPARK_CENTER_X) <= WATERPARK_HALF_EXTENT + padding
    && Math.abs(z - WATERPARK_CENTER_Z) <= WATERPARK_HALF_EXTENT + padding;
}

export function overlapsWaterpark(
  x: number,
  z: number,
  halfWidth: number,
  halfDepth: number,
): boolean {
  return Math.abs(x - WATERPARK_CENTER_X) <= WATERPARK_HALF_EXTENT + halfWidth
    && Math.abs(z - WATERPARK_CENTER_Z) <= WATERPARK_HALF_EXTENT + halfDepth;
}
