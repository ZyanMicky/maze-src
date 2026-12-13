// The three depths of Lantern Depths. Each depth is a palette plus the
// dressing the renderer sprinkles on its walls and floor, so descending
// feels like entering a different ruin, not the same maze recoloured.
// v2 contrast pass: corridor floors are warm and pale, walls are dark and
// saturated, so the walkable network pops as bright channels between dark
// blocks — in the world and on the minimap alike, even shrunk to a thumb.
export const THEMES = [
  {
    name: 'Verdant Ruins',
    subtitle: 'Depth I — moss, rain-stone and old gold',
    floorA: '#2a3d2c', floorB: '#233627', floorEdge: '#16261c',
    wallTop: '#3d6a4c', wallFace: '#2a4d36', wallDark: '#1b3524', wallLine: '#0d1f13',
    mapWall: '#21402c', mapFloor: '#e9dcb2',
    accent: '#ffd76a', accentSoft: '#ffe9a8', glow: 'rgba(255,205,90,',
    decor: 'moss', fog: '4,14,10',
  },
  {
    name: 'Ember Vault',
    subtitle: 'Depth II — basalt, cinders and a furnace heart',
    floorA: '#38231b', floorB: '#2f1d16', floorEdge: '#1f110b',
    wallTop: '#7c4630', wallFace: '#552d1f', wallDark: '#391e13', wallLine: '#200f08',
    mapWall: '#402216', mapFloor: '#f0d2a8',
    accent: '#ffb347', accentSoft: '#ffd9a0', glow: 'rgba(255,150,60,',
    decor: 'ember', fog: '16,6,4',
  },
  {
    name: 'Frost Observatory',
    subtitle: 'Depth III — ice, star-charts and thin blue light',
    floorA: '#1d2c44', floorB: '#18263c', floorEdge: '#101b2c',
    wallTop: '#5d7fa8', wallFace: '#3f5c82', wallDark: '#2a4060', wallLine: '#142238',
    mapWall: '#22385a', mapFloor: '#d6e8f8',
    accent: '#9fe8ff', accentSoft: '#d8f6ff', glow: 'rgba(120,220,255,',
    decor: 'crystal', fog: '4,8,20',
  },
];

export const DIFFICULTIES = [
  { id: 'story', label: 'STORY', blurb: 'Slow wraiths, 6 hearts', hearts: 6, wraithSpeed: 0.72, wraithBonus: 0, scoreMul: 1 },
  { id: 'explorer', label: 'EXPLORER', blurb: 'The intended descent', hearts: 5, wraithSpeed: 1.0, wraithBonus: 1, scoreMul: 1.5 },
  { id: 'depthrunner', label: 'DEPTHRUNNER', blurb: 'Fast wraiths · 4 hearts · 2.5× score', hearts: 4, wraithSpeed: 1.28, wraithBonus: 2, scoreMul: 2.5 },
];
