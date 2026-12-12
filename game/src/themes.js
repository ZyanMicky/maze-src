// The three depths of Lantern Depths. Each depth is a palette plus the
// dressing the renderer sprinkles on its walls and floor, so descending
// feels like entering a different ruin, not the same maze recoloured.
// Floors stay dark and walls stay raised and pale, so corridors read as
// carved channels at a glance — in the world and on the minimap alike.
export const THEMES = [
  {
    name: 'Verdant Ruins',
    subtitle: 'Depth I — moss, rain-stone and old gold',
    floorA: '#14261d', floorB: '#101f18', floorEdge: '#2c4a3a',
    wallTop: '#6da37e', wallFace: '#40634c', wallDark: '#2a4634', wallLine: '#16261c',
    mapWall: '#1c3326', mapFloor: '#7fc79a',
    accent: '#ffd76a', accentSoft: '#ffe9a8', glow: 'rgba(255,205,90,',
    decor: 'moss', fog: '4,14,10',
  },
  {
    name: 'Ember Vault',
    subtitle: 'Depth II — basalt, cinders and a furnace heart',
    floorA: '#241311', floorB: '#1d0f0d', floorEdge: '#4a2c24',
    wallTop: '#a05f47', wallFace: '#6e3d2c', wallDark: '#4a281c', wallLine: '#281410',
    mapWall: '#331a12', mapFloor: '#e09a6d',
    accent: '#ffb347', accentSoft: '#ffd9a0', glow: 'rgba(255,150,60,',
    decor: 'ember', fog: '16,6,4',
  },
  {
    name: 'Frost Observatory',
    subtitle: 'Depth III — ice, star-charts and thin blue light',
    floorA: '#101c30', floorB: '#0d1728', floorEdge: '#2a3f61',
    wallTop: '#84a8d4', wallFace: '#52719c', wallDark: '#374f70', wallLine: '#1a2942',
    mapWall: '#1a2c48', mapFloor: '#9fc4ee',
    accent: '#9fe8ff', accentSoft: '#d8f6ff', glow: 'rgba(120,220,255,',
    decor: 'crystal', fog: '4,8,20',
  },
];

export const DIFFICULTIES = [
  { id: 'story', label: 'STORY', blurb: 'Slow wraiths, 6 hearts', hearts: 6, wraithSpeed: 0.72, wraithBonus: 0, scoreMul: 1 },
  { id: 'explorer', label: 'EXPLORER', blurb: 'The intended descent', hearts: 5, wraithSpeed: 1.0, wraithBonus: 1, scoreMul: 1.5 },
  { id: 'depthrunner', label: 'DEPTHRUNNER', blurb: 'Fast wraiths · 4 hearts · 2.5× score', hearts: 4, wraithSpeed: 1.28, wraithBonus: 2, scoreMul: 2.5 },
];
