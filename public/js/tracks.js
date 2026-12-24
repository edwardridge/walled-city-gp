// The four tracks: where the road goes, what the land is like, and where the ramps, boost pads and power-ups are.
// Coordinates are metres. x runs east, z runs south (so north is -z), y is up.
// A waypoint is [x, z, height, road width, zone, place name shown when you pass]. The zone sets the road surface and what's at its edges.

export const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export const lerp = (a, b, t) => a + (b - a) * t;

// ---------- Derry ----------
export const DIAMOND = { x: -184, z: 95 };
export const WALL = { x: -170, z: 106, rx: 66, rz: 77 };
export function riverX(z) { return 5 * Math.sin(z / 160) + 3 * Math.sin(z / 61 + 1); }
export const RIVER_HALF = 36;
// 0 at the middle of the walled city, 1 on the line of the walls
export function wallE(x, z) { const dx = (x - WALL.x) / WALL.rx, dz = (z - WALL.z) / WALL.rz; return Math.sqrt(dx * dx + dz * dz); }

const derry = {
  name: 'Walled City', blurb: 'Over both bridges, through the Walls and round the Diamond', mood: 'day', scenery: 'derry',
  waypoints: [
    [-86, 22, 2.2, 28, 'square', 'Guildhall Square'], [-72, 0, 2.2, 22, 'square'], [-56, -16, 2.8, 12, 'street'],
    [-34, -30, 4.4, 9, 'street', 'Peace Bridge'], [-4, -20, 5.6, 9, 'street'], [24, -36, 4.4, 9, 'street'], [50, -50, 3.0, 12, 'street'],
    [86, -64, 3.2, 22, 'ebrington', 'Ebrington Square'], [128, -52, 3.4, 22, 'ebrington'], [144, -12, 3.4, 22, 'ebrington'], [114, 22, 3.0, 14, 'street'],
    [76, 62, 2.4, 14, 'riverside', 'The Waterside'], [66, 130, 2.4, 14, 'riverside'], [80, 196, 4.0, 14, 'riverside'], [58, 250, 7.0, 15, 'street'],
    [22, 268, 8.4, 15, 'street', 'Craigavon Bridge'], [-20, 268, 8.4, 15, 'street'], [-56, 262, 8.0, 14, 'street'],
    [-86, 238, 8.6, 14, 'street', 'Carlisle Road'], [-108, 202, 10.0, 13, 'street'], [-124, 168, 11.6, 12, 'street', 'Ferryquay Gate'],
    [-140, 144, 12.8, 12, 'walls'], [-160, 122, 13.0, 13, 'walls'], [-184, 117, 13.0, 13, 'diamond', 'The Diamond'], [-203, 96, 13.0, 13, 'diamond'],
    [-187, 74, 13.0, 13, 'diamond'], [-164, 76, 12.8, 13, 'walls', 'Shipquay Street'], [-144, 68, 11.0, 12, 'walls'], [-123, 59, 7.2, 12, 'walls'], [-104, 46, 3.4, 24, 'square'],
  ],
  zones: { square: ['paving', 'barrier'], ebrington: ['paving', 'barrier'], diamond: ['paving', 'barrier'], walls: ['cobbles', 'kerb'], street: ['asphalt', 'kerb'], riverside: ['asphalt', 'kerb'] },
  crowd: ['square', 'ebrington', 'diamond'],
  base(x, z) {
    const rd = Math.abs(x - riverX(z)), land = smooth(RIVER_HALF - 6, RIVER_HALF + 16, rd);
    let h = lerp(-4, 2.2, land);
    // Waterside rises to the east, Creggan rises to the west
    if (x > 0) h += Math.max(0, x - 165) * 0.075 + Math.max(0, x - 420) * 0.06;
    else h += Math.max(0, -x - 245) * 0.09 + Math.max(0, -x - 460) * 0.05;
    if (land > 0.5) h += (Math.sin(x / 47) * Math.cos(z / 39) + Math.sin(x / 113 + z / 91)) * 1.2 * land * Math.min(1, Math.abs(x) / 150);
    h = lerp(13, h, smooth(1.0, 1.6, wallE(x, z)));                                  // the walled city sits on its hill
    if (z < -420) h = lerp(h, -4, smooth(-420, -700, z) * (1 - smooth(80, 260, Math.abs(x - riverX(z)))));      // far north, the Foyle opens out
    return h;
  },
  water: (x, z) => Math.abs(x - riverX(z)) < RIVER_HALF + 4,
  ramps: [[-114, 52, 1.4]],
  pads: [[70, 100, -3], [74, 170, 3], [0, 268, 0], [-150, 70, 0], [118, -60, -4]],
  boxes: [[128, -44, [-7, -2.4, 2.4, 7]], ['lower', 0, [-2, 2]], [-100, 214, [-4, 0, 4]]],
  lower: true, parade: { x: 135.5, z: -42, kind: 'band' }, center: [-40, 110], view: [280, 120],
};

// ---------- the Causeway Coast: along the cliffs, down on to the strand, past the stones and over the rope bridge ----------
export const NOTCH = { z: 62, half: 17, x: -205 };           // the chasm the rope bridge crosses
const coastEdge = (x) => -48 + 7 * Math.sin(x / 55) + 4 * Math.sin(x / 23 + 2);
const causeway = {
  name: 'Causeway Coast', blurb: 'Cliff tops, a race along the strand, and a rope bridge', mood: 'sunset', scenery: 'causeway',
  waypoints: [
    [-30, 22, 22, 20, 'castle', 'Dunluce Castle'], [10, 16, 22, 19, 'castle'], [52, 6, 22.6, 14, 'cliff'], [92, 4, 21.4, 13, 'cliff'], [132, 14, 20.4, 13, 'cliff', 'The cliff road'],
    [176, 14, 18.6, 13, 'cliff'], [210, -14, 14.5, 13, 'cliff'], [212, -56, 9.4, 14, 'cliff'], [180, -86, 4.8, 15, 'cliff'], [138, -98, 2.5, 18, 'sand', 'White Rocks strand'],
    [84, -104, 1.9, 20, 'sand'], [28, -94, 1.9, 20, 'sand'], [-28, -102, 1.9, 19, 'sand'], [-78, -112, 2.6, 15, 'stones', "The Giant's Causeway"], [-124, -106, 4.4, 14, 'stones'],
    [-160, -80, 8.4, 13, 'cliff'], [-190, -44, 13, 13, 'cliff'], [-222, -14, 17.4, 13, 'cliff'], [-250, 20, 20.4, 12, 'cliff', 'The rope bridge'],
    [-256, 62, 20.6, 9, 'rope'], [-250, 104, 20.8, 12, 'cliff'], [-216, 138, 21, 13, 'village', 'The village'], [-166, 142, 21, 13, 'village'], [-126, 116, 21, 13, 'village'], [-100, 72, 21.6, 14, 'cliff'], [-72, 34, 22, 18, 'castle'],
  ],
  zones: { castle: ['asphalt', 'barrier'], cliff: ['lane', 'stone'], sand: ['sand', 'bales'], stones: ['lane', 'stone'], rope: ['planks', 'rail'], village: ['asphalt', 'kerb'] },
  crowd: ['castle', 'sand'], grip: { sand: .86 },
  base(x, z) {
    const e = coastEdge(x), top = 21 + 1.5 * Math.sin(x / 61 + z / 47) + Math.max(0, z - 170) * .05;
    let h = z > e + 26 ? top : lerp(1.6, top, smooth(e - 14, e + 26, z));
    h = z < e - 14 ? lerp(-5, 1.6, smooth(-168, -118, z)) : h;
    // the notch in the cliffs, open to the sea on the west
    const n = (1 - smooth(NOTCH.half - 9, NOTCH.half + 3, Math.abs(z - NOTCH.z))) * smooth(NOTCH.x, NOTCH.x - 22, x); h = lerp(h, -5, n);
    return lerp(h, -5, smooth(-300, -345, x) * (1 - smooth(120, 200, z)));
  },
  water: (x, z) => x < NOTCH.x - 14 && Math.abs(z - NOTCH.z) < NOTCH.half - 1,
  ramps: [[40, -95, 1.7], [-214, -21, 1.2]],
  pads: [[150, 14, 0], [110, -101, 5], [-60, -108, -4], [-256, 62, 0], [-150, 134, 0]],
  boxes: [[72, 4, [-4, 0, 4]], [2, -96, [-6.5, -2.2, 2.2, 6.5]], [-190, 142, [-4, 0, 4]]],
  center: [-20, 10], view: [300, 130], openSea: (x, z) => z < -200 && Math.abs(x) < 1300,
};

// ---------- Foyle Docks: tight turns between the containers, up over the flyover and straight through the big shed ----------
const docks = {
  name: 'Foyle Docks', blurb: 'Containers, cranes, a flyover and straight through the big shed', mood: 'halloween', scenery: 'docks',
  waypoints: [
    [-60, 44, 3, 20, 'quay', 'Lisahally quay'], [-60, -6, 3, 20, 'quay'], [-60, -80, 3, 18, 'quay'], [-46, -134, 3, 15, 'yard', 'Container yard'], [-6, -156, 3, 14, 'yard'],
    [34, -140, 3, 14, 'yard'], [48, -98, 3, 14, 'yard'], [82, -66, 4.4, 14, 'yard'], [124, -84, 8, 13, 'flyover', 'The flyover'], [158, -122, 10.4, 13, 'flyover'],
    [206, -132, 10.4, 13, 'flyover'], [242, -98, 9.4, 13, 'flyover'], [244, -48, 5.4, 14, 'yard'], [216, -4, 3, 15, 'yard'], [172, 14, 3, 17, 'shed', 'The big shed'],
    [122, 14, 3, 17, 'shed'], [72, 20, 3, 14, 'yard'], [44, 56, 3, 14, 'yard', 'Timber stacks'], [70, 102, 3, 14, 'yard'], [68, 150, 3, 14, 'yard'], [22, 176, 3, 14, 'yard'], [-34, 156, 3, 16, 'yard'], [-58, 104, 3, 20, 'quay'],
  ],
  zones: { quay: ['concrete', 'jersey'], yard: ['asphalt', 'jersey'], flyover: ['asphalt', 'rail'], shed: ['concrete', 'jersey'] },
  crowd: ['quay'], bridgeZones: ['flyover'],
  base(x, z) {
    let h = lerp(-5, 2.8, smooth(-90, -84, x));
    h += Math.max(0, x - 330) * .07 + Math.max(0, z - 280) * .04;
    return lerp(h, 6 + 3 * Math.sin(z / 90), smooth(-430, -500, x));             // the far bank
  },
  water: () => false,
  ramps: [[-60, 12, 1.5], [70, 126, 1.3]],
  pads: [[-60, -50, 5], [18, -152, 0], [184, -130, 0], [140, 14, -4], [-46, 136, 3]],
  boxes: [[-60, -100, [-6, -2, 2, 6]], [147, 14, [-5.5, 0, 5.5]], [71, 142, [-4, 0, 4]]],
  center: [70, 20], view: [250, 120],
};

// ---------- Inishowen: up the mountain, through the ring fort and down through the woods ----------
export const FORT = { x: -45, z: -115, r: 27 };
const inishowen = {
  name: 'Inishowen', blurb: 'Up the mountain, through Grianán fort and down through the woods', mood: 'christmas', scenery: 'inishowen',
  waypoints: [
    [2, 180, 6.6, 18, 'village', 'Burt village'], [-52, 184, 6.8, 16, 'village'], [-110, 170, 9, 14, 'lane', 'The back road'], [-152, 130, 13.6, 14, 'lane'], [-146, 82, 18.6, 14, 'lane'],
    [-104, 58, 23, 14, 'lane'], [-54, 58, 27, 14, 'moor', 'Sheep country'], [-22, 28, 31, 14, 'moor'], [-46, -10, 35.4, 14, 'moor'], [-96, -26, 39.4, 14, 'moor'], [-124, -64, 43, 14, 'moor'],
    [-96, -106, 46.4, 14, 'moor'], [-45, -115, 47.6, 14, 'fort', 'Grianán of Aileach'], [6, -110, 46, 14, 'moor'], [54, -126, 42, 14, 'moor', 'The long way down'], [98, -102, 36.6, 14, 'moor'],
    [104, -54, 30.4, 14, 'moor'], [74, -14, 25.4, 14, 'forest', 'Inch woods'], [90, 28, 20, 14, 'forest'], [134, 52, 15.4, 14, 'forest'], [142, 100, 11, 14, 'forest'], [106, 138, 8.6, 14, 'lane'], [56, 168, 7, 17, 'village'],
  ],
  zones: { village: ['asphalt', 'kerb'], lane: ['lane', 'stone'], moor: ['lane', 'stone'], fort: ['cobbles', 'kerbless'], forest: ['lane', 'stone'] },
  crowd: ['fort', 'village'],
  base(x, z) {
    const d = Math.hypot(x + 40, z + 95);
    let h = 5.2 + 42.5 * Math.exp(-((d / 190) ** 2)) + (Math.sin(x / 41) * Math.cos(z / 37) + Math.sin(x / 17 + z / 23) * .35) * 1.3;
    h = lerp(h, -5, Math.max(smooth(-300, -350, x + z * .15), smooth(290, 350, x - z * .1)));                  // Lough Swilly on one side, Lough Foyle on the other
    return h + Math.max(0, -z - 330) * .1;
  },
  water: () => false,
  ramps: [[74, -121, 1.3], [110, 42, 1.4]],
  pads: [[-132, 104, 0], [-36, -2, 3], [-108, -36, -3], [104, -66, 0], [122, 126, 0]],
  boxes: [[-80, 58, [-4, 0, 4]], [-45, -115, [-4.5, 0, 4.5]], [138, 74, [-4, 0, 4]]],
  parade: { x: -72, z: 57, kind: 'sheep' }, center: [-10, 20], view: [310, 150],
};

export const TRACKS = { derry, causeway, docks, inishowen };
export const TRACK_KEYS = Object.keys(TRACKS);
