export type PlayableCourtSport = 'basketball' | 'football';

export type PlayableCourtDefinition = {
  id: string;
  name: string;
  sport: PlayableCourtSport;
  x: number;
  z: number;
  halfWidth: number;
  halfDepth: number;
  batch: 'spawn' | 'park' | 'sunny-side';
};

export const PLAYABLE_COURTS: PlayableCourtDefinition[] = [
  {
    id: 'spawn-basketball',
    name: 'SPAWN HOOPS',
    sport: 'basketball',
    x: -20,
    z: 20,
    halfWidth: 11.5,
    halfDepth: 11.5,
    batch: 'spawn',
  },
  {
    id: 'spawn-football',
    name: 'SPAWN FIVE-A-SIDE',
    sport: 'football',
    x: 20,
    z: 20,
    halfWidth: 11.5,
    halfDepth: 11.5,
    batch: 'spawn',
  },
  {
    id: 'park-basketball',
    name: 'CITY PARK HOOPS',
    sport: 'basketball',
    x: 580,
    z: -180,
    halfWidth: 11.5,
    halfDepth: 11.5,
    batch: 'park',
  },
  {
    id: 'plaza-basketball',
    name: 'FOOD PLAZA HOOPS',
    sport: 'basketball',
    x: 660,
    z: 100,
    halfWidth: 11.5,
    halfDepth: 11.5,
    batch: 'sunny-side',
  },
  {
    id: 'west-football',
    name: 'SUNNY SIDE FIVE-A-SIDE',
    sport: 'football',
    x: 740,
    z: -20,
    halfWidth: 11.5,
    halfDepth: 11.5,
    batch: 'sunny-side',
  },
  {
    id: 'east-football',
    name: 'EAST BLOCK FIVE-A-SIDE',
    sport: 'football',
    x: 820,
    z: 180,
    halfWidth: 11.5,
    halfDepth: 11.5,
    batch: 'sunny-side',
  },
];
