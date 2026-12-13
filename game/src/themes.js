// The three sky gardens of Sunspire Maze (v3). v1/v2 were dark lantern
// ruins and sank in a field full of dark mazes, so v3 flips the whole
// palette: bright sky, saturated hedge walls, pale sand paths, gold and
// red accents. Each garden is a palette plus the dressing the renderer
// sprinkles on its hedges, so climbing feels like entering a new garden.
export const THEMES = [
  {
    name: 'Sunspire Gardens',
    subtitle: 'Garden I — hedges, sand & gold',
    floorA: '#f8e9bf', floorB: '#f3ddaa', floorEdge: '#d9bc7e',
    wallTop: '#46b455', wallFace: '#2f9440', wallDark: '#1f7030', wallLine: '#14532a',
    mapWall: '#2f9440', mapFloor: '#fdf3d0',
    accent: '#e8a812', accentSoft: '#7a4d00', glow: 'rgba(255,190,40,',
    decor: 'flower', fog: '170,220,255',
  },
  {
    name: 'Coral Terrace',
    subtitle: 'Garden II — coral & peach stone',
    floorA: '#ffe8cf', floorB: '#ffd9b8', floorEdge: '#e8b184',
    wallTop: '#f0764f', wallFace: '#d9532f', wallDark: '#a83a20', wallLine: '#7c2812',
    mapWall: '#d9532f', mapFloor: '#fff1dc',
    accent: '#0e9594', accentSoft: '#065a59', glow: 'rgba(20,200,195,',
    decor: 'fruit', fog: '190,230,255',
  },
  {
    name: 'Azure Sky Court',
    subtitle: 'Garden III — blue hedges, open sky',
    floorA: '#eaf4ff', floorB: '#d8eaff', floorEdge: '#a9c8e8',
    wallTop: '#3d8fd1', wallFace: '#2470b3', wallDark: '#175483', wallLine: '#0f3d63',
    mapWall: '#2470b3', mapFloor: '#f4faff',
    accent: '#f06423', accentSoft: '#8a3205', glow: 'rgba(255,140,50,',
    decor: 'crystal', fog: '200,235,255',
  },
];

export const DIFFICULTIES = [
  { id: 'story', label: 'STORY', blurb: 'Slow guardians, 6 hearts', hearts: 6, wraithSpeed: 0.72, wraithBonus: 0, scoreMul: 1 },
  { id: 'explorer', label: 'EXPLORER', blurb: 'The intended climb', hearts: 5, wraithSpeed: 1.0, wraithBonus: 1, scoreMul: 1.5 },
  { id: 'depthrunner', label: 'SKYRUNNER', blurb: 'Fast guardians · 4 hearts', hearts: 4, wraithSpeed: 1.28, wraithBonus: 2, scoreMul: 2.5 },
];
