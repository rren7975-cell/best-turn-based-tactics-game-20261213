// data.js — every static table of Emberline Command: terrain, unit classes,
// abilities and the three campaign maps. Pure data, no DOM, so the Node
// tests import the same tables the browser game plays with.
//
// The fiction: five lantern-wardens walk the Emberline, a chain of shrine
// beacons that keep the ash-wraiths out of the valley. Each map is one
// night's stand on a 13x9 grid.

// ---------------------------------------------------------------- terrain
// cost: movement points to enter (Infinity = impassable)
// cover: hit-chance penalty for anyone shooting INTO this tile
// def: bonus defence for a unit standing here
// blocksSight: ranged attacks and abilities cannot pass through
export const TERRAIN = {
  '.': { id: 'plain',  name: 'Lantern Grass', cost: 1, cover: 0,  def: 0, blocksSight: false },
  'B': { id: 'bridge', name: 'Old Bridge',    cost: 1, cover: 0,  def: 0, blocksSight: false },
  'F': { id: 'forest', name: 'Pine Thicket',  cost: 2, cover: 20, def: 1, blocksSight: false },
  'R': { id: 'ridge',  name: 'Ember Ridge',   cost: 2, cover: 0,  def: 1, blocksSight: false, highGround: true },
  'M': { id: 'marsh',  name: 'Cinder Marsh',  cost: 3, cover: 0,  def: 0, blocksSight: false, unsteady: true },
  'W': { id: 'water',  name: 'Coldwater',     cost: Infinity, cover: 0, def: 0, blocksSight: false },
  '#': { id: 'ruin',   name: 'Broken Ruin',   cost: Infinity, cover: 0, def: 0, blocksSight: true },
  'S': { id: 'shrine', name: 'Ember Shrine',  cost: Infinity, cover: 0, def: 0, blocksSight: false },
  'A': { id: 'ash',    name: 'Ashfield',      cost: 1, cover: 0,  def: 0, blocksSight: false },
};

// ---------------------------------------------------------------- abilities
// kind: damage | aoe | line | sweep | heal | shield | dash
// target: enemy | ally | tile | self | around (all adjacent enemies)
// range is [min, max] in Manhattan tiles from the user.
export const ABILITIES = {
  cinderSlash: {
    id: 'cinderSlash', name: 'Cinder Slash', icon: 'flame', cd: 3,
    kind: 'damage', target: 'enemy', range: [1, 1], power: 1.25,
    applies: { burn: 2 },
    desc: 'A burning cut: +25% damage and sets the target ablaze (3/turn).',
  },
  bulwark: {
    id: 'bulwark', name: 'Lantern Bulwark', icon: 'shield', cd: 4,
    kind: 'shield', target: 'self', range: [0, 0], power: 8, radius: 1,
    desc: 'Raise a ward: you and adjacent allies gain an 8-point shield.',
  },
  piercingVolley: {
    id: 'piercingVolley', name: 'Piercing Volley', icon: 'arrow', cd: 3,
    kind: 'line', target: 'tile', range: [2, 4], power: 0.9,
    desc: 'A shot that pierces every enemy in a straight line to the tile.',
  },
  windstep: {
    id: 'windstep', name: 'Windstep', icon: 'wind', cd: 3,
    kind: 'dash', target: 'self', range: [0, 0], power: 4,
    desc: 'Slip away: gain 4 extra movement this activation.',
  },
  sunburst: {
    id: 'sunburst', name: 'Sunburst', icon: 'sun', cd: 3,
    kind: 'aoe', target: 'tile', range: [1, 3], radius: 1, power: 0.85,
    applies: { burn: 2 },
    desc: 'Hurl a small sun: blast damage + burn in a 3x3 area.',
  },
  kindle: {
    id: 'kindle', name: 'Kindle', icon: 'ember', cd: 2,
    kind: 'damage', target: 'enemy', range: [1, 3], power: 0.55,
    applies: { burn: 2, slow: 1 },
    desc: 'Sparks that cling: light damage, burn, and slow (-2 move).',
  },
  mend: {
    id: 'mend', name: 'Mend', icon: 'cross', cd: 2,
    kind: 'heal', target: 'ally', range: [1, 3], power: 13,
    desc: 'Restore 13 HP to an ally (or the shrine) within 3 tiles.',
  },
  aegis: {
    id: 'aegis', name: 'Aegis Lantern', icon: 'lantern', cd: 4,
    kind: 'shield', target: 'ally', range: [1, 3], power: 10, cleanse: true,
    desc: 'Shield an ally for 10 and cleanse burn and slow.',
  },
  skewer: {
    id: 'skewer', name: 'Skewering Charge', icon: 'lance', cd: 3,
    kind: 'damage', target: 'enemy', range: [1, 1], power: 1.1, knockback: 1,
    desc: 'A driving thrust that knocks the target back a tile.',
  },
  sweep: {
    id: 'sweep', name: 'Ember Sweep', icon: 'arc', cd: 3,
    kind: 'sweep', target: 'around', range: [1, 1], power: 0.75,
    desc: 'Spin the lance: hit every adjacent enemy.',
  },
  // Enemy-only specials, so the wraiths play by the same rules.
  ashSpit: {
    id: 'ashSpit', name: 'Ash Spit', icon: 'ember', cd: 2,
    kind: 'damage', target: 'enemy', range: [2, 3], power: 0.8,
    applies: { burn: 2 },
    desc: 'Burning ash that keeps smouldering.',
  },
  pyreSlam: {
    id: 'pyreSlam', name: 'Pyre Slam', icon: 'sun', cd: 3,
    kind: 'aoe', target: 'tile', range: [1, 2], radius: 1, power: 0.8,
    applies: { burn: 2 },
    desc: 'The Tyrant brings the pyre down on a 3x3 area.',
  },
  graveChill: {
    id: 'graveChill', name: 'Grave Chill', icon: 'wind', cd: 3,
    kind: 'damage', target: 'enemy', range: [1, 1], power: 0.8,
    applies: { slow: 1 },
    desc: 'A touch that numbs the legs (-2 move).',
  },
};

// ---------------------------------------------------------------- classes
// range is [min, max] Manhattan distance for the basic attack.
export const CLASSES = {
  blade: {
    id: 'blade', name: 'Blade Warden', short: 'Blade', side: 'player',
    hp: 32, move: 5, atk: 10, def: 3, spd: 7, range: [1, 1], crit: 10,
    abilities: ['cinderSlash', 'bulwark'], color: '#f2a541', cloak: '#b84a2b',
    blurb: 'Front-line warden. Holds the line, burns what crosses it.',
  },
  archer: {
    id: 'archer', name: 'Longbow Scout', short: 'Scout', side: 'player',
    hp: 23, move: 6, atk: 9, def: 1, spd: 9, range: [2, 3], crit: 15,
    abilities: ['piercingVolley', 'windstep'], color: '#7fd08a', cloak: '#2e6b4f',
    blurb: 'Fast eyes, long reach. Deadly from a ridge, fragile up close.',
  },
  pyro: {
    id: 'pyro', name: 'Pyromancer', short: 'Pyro', side: 'player',
    hp: 21, move: 4, atk: 11, def: 1, spd: 5, range: [1, 2], crit: 10,
    abilities: ['sunburst', 'kindle'], color: '#ff7a3c', cloak: '#7a2d5e',
    blurb: 'Carries a caged sun. Slow, but whole packs burn at once.',
  },
  mender: {
    id: 'mender', name: 'Lantern Mender', short: 'Mender', side: 'player',
    hp: 25, move: 5, atk: 6, def: 2, spd: 6, range: [1, 2], crit: 5,
    abilities: ['mend', 'aegis'], color: '#ffe9a8', cloak: '#3c6e91',
    blurb: 'Keeps the light — and everyone under it — alive.',
  },
  lancer: {
    id: 'lancer', name: 'Ember Lancer', short: 'Lancer', side: 'player',
    hp: 28, move: 7, atk: 9, def: 2, spd: 8, range: [1, 1], crit: 12,
    abilities: ['skewer', 'sweep'], color: '#5ec8d8', cloak: '#31517d',
    blurb: 'Rides the gaps. Knocks wraiths off bridges and into rivers.',
  },
  brute: {
    id: 'brute', name: 'Ash Brute', short: 'Brute', side: 'enemy',
    hp: 36, move: 4, atk: 12, def: 3, spd: 4, range: [1, 1], crit: 8,
    abilities: [], color: '#9b7ede', cloak: '#3a2b52',
    blurb: 'A furnace with fists. Slow, and it does not care.',
  },
  spitter: {
    id: 'spitter', name: 'Cinder Spitter', short: 'Spitter', side: 'enemy',
    hp: 19, move: 5, atk: 8, def: 1, spd: 6, range: [2, 3], crit: 8,
    abilities: ['ashSpit'], color: '#c86dd7', cloak: '#4a2b52',
    blurb: 'Lobs burning ash from behind the pack.',
  },
  flanker: {
    id: 'flanker', name: 'Shade Flanker', short: 'Shade', side: 'enemy',
    hp: 21, move: 7, atk: 9, def: 1, spd: 10, range: [1, 1], crit: 22,
    abilities: ['graveChill'], color: '#6e7fd7', cloak: '#232946',
    blurb: 'It is behind your mender before you finish reading this.',
  },
  tyrant: {
    id: 'tyrant', name: 'The Pyre Tyrant', short: 'Tyrant', side: 'enemy',
    hp: 62, move: 4, atk: 13, def: 3, spd: 5, range: [1, 1], crit: 12,
    abilities: ['pyreSlam'], color: '#ff5252', cloak: '#571f2e', boss: true,
    blurb: 'The fire the Emberline was built to keep out.',
  },
  shrine: {
    id: 'shrine', name: 'Ember Shrine', short: 'Shrine', side: 'shrine',
    hp: 46, move: 0, atk: 0, def: 2, spd: 0, range: [0, 0], crit: 0,
    abilities: [], color: '#ffd166', cloak: '#8a5a2b',
    blurb: 'If the bell goes dark, the valley follows.',
  },
};

export const SQUAD = ['blade', 'archer', 'pyro', 'mender', 'lancer'];

// ---------------------------------------------------------------- maps
// 13 wide, 9 tall. Spawns are [classId, x, y].
export const MAPS = [
  {
    id: 'first-lanterns',
    name: 'I. First Lanterns',
    objective: 'rout',
    objectiveText: 'Rout the ash-wraiths',
    intro: 'Dusk on the Coldwater. Wraiths are testing the bridge — hold the far bank and put them out.',
    rows: [
      '..F....W..F..',
      '....RR.W.....',
      '.F.....W..#..',
      '....F..B...F.',
      '..R....B..A..',
      '....F..B.....',
      '.F.....W...#.',
      '....MM.W.F...',
      '..F....W....F',
    ],
    playerSpawns: [['blade', 3, 4], ['archer', 1, 3], ['pyro', 2, 5], ['mender', 1, 5], ['lancer', 4, 3]],
    enemySpawns: [['brute', 9, 4], ['spitter', 11, 2], ['flanker', 10, 6], ['brute', 10, 3], ['spitter', 11, 5], ['flanker', 9, 7]],
    reinforcements: [{ round: 4, spawns: [['flanker', 12, 4]] }],
  },
  {
    id: 'ninth-bell',
    name: 'II. Shrine of the Ninth Bell',
    objective: 'defend',
    defendRounds: 6,
    objectiveText: 'Keep the shrine lit for 6 rounds',
    intro: 'The Ninth Bell must ring at dawn. The wraiths know it too — they will come for the shrine, not for you.',
    rows: [
      '..F...A...F..',
      '.R....A......',
      '...##....F...',
      '..F......A...',
      '.F.S..F......',
      '......F...M..',
      '..#.....MM...',
      '.R....A......',
      '..F......F...',
    ],
    playerSpawns: [['blade', 4, 4], ['archer', 2, 2], ['pyro', 4, 6], ['mender', 3, 5], ['lancer', 5, 4]],
    enemySpawns: [['brute', 10, 4], ['spitter', 11, 1], ['flanker', 11, 7], ['brute', 9, 2], ['flanker', 10, 6]],
    reinforcements: [
      { round: 3, spawns: [['spitter', 12, 4], ['flanker', 12, 0]] },
      { round: 5, spawns: [['brute', 12, 8], ['spitter', 12, 3]] },
    ],
  },
  {
    id: 'pyre-tyrant',
    name: 'III. The Pyre Tyrant',
    objective: 'boss',
    objectiveText: 'Slay the Pyre Tyrant',
    intro: 'The ash has a king, and tonight he walks the Emberline himself. Break the Tyrant and the night breaks with him.',
    rows: [
      '..F..A.A...F.',
      '....#...#....',
      '.R....A....R.',
      '...F.....F...',
      '..M...A......',
      '...F.....F...',
      '.R....A....R.',
      '....#...#....',
      '..F..A.A...F.',
    ],
    playerSpawns: [['blade', 2, 4], ['archer', 1, 2], ['pyro', 1, 6], ['mender', 0, 4], ['lancer', 3, 5]],
    enemySpawns: [['tyrant', 10, 4], ['brute', 8, 3], ['brute', 8, 5], ['spitter', 11, 1], ['flanker', 9, 8]],
    reinforcements: [
      { round: 4, spawns: [['flanker', 12, 4], ['spitter', 12, 2]] },
    ],
  },
];

export const GRID_W = 13;
export const GRID_H = 9;
