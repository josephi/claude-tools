// Pet sprites: species drawn as simple shapes on a 24×24 grid, outlined and shaded automatically,
// then dressed with eyes, a hat, rarity marks and a pose. Pure: no DOM, no Herdr, no files.

// ["e",cx,cy,rx,ry,key] ellipse · ["r",x,y,w,h,key] rect · ["p",[[x,y]...],key] polygon · key null erases.
// hatX: the column a hat sits on. eyes: centres of the 3×3 eye cells.
// shiny: a palette of its own for a species the shiny hue rotation would barely change (pale ones), every key of pal.
export const SPECIES = [
  { id: "duck", name: "Duck", hatX: 14, eyes: [[15, 9]], pal: { b: "#f6cf45", l: "#fbe58c", a: "#f08a24", d: "#d9a514" },
    shapes: [["e",10,17,7,5,"b"],["e",14.5,10,4.5,4.5,"b"],["r",18,10,3,2,"a"],["e",9,17,3.5,2.5,"d"],["r",8,22,3,1,"a"],["r",13,22,3,1,"a"]],
    quip: "Quack. Have you tried explaining it to me?" },
  { id: "goose", name: "Goose", hatX: 16, eyes: [[17, 7]], pal: { b: "#f4f1ea", l: "#d9d3c4", a: "#f08a24" },
    shiny: { pal: { b: "#4b5170", l: "#363b55", a: "#ff4d6d" }, eyeColor: "#ffffff" },
    shapes: [["e",10,18,7,4.5,"b"],["e",8,17.5,4,2.5,"l"],["r",14,8,3,9,"b"],["e",16,8,3.5,3,"b"],["r",19,8,3,2,"a"]],
    quip: "Honk! Who touched my branch?" },
  { id: "blob", name: "Blob", hatX: 12, eyes: [[9, 14],[14, 14]], pal: { b: "#7bd389", l: "#c4f3cb" },
    shapes: [["e",12,15,8.5,7,"b"],["e",12,21,9.5,1.5,"b"],["e",8,11,2,1.2,"l"],["r",11,17,2,1,"k"]],
    quip: "I'm 90% coffee and stack traces." },
  { id: "cat", name: "Cat", hatX: 12, eyes: [[9, 12],[14, 12]], pal: { b: "#f0a35a", l: "#fbd3a3", d: "#c9762f", p: "#f08a9a" },
    shapes: [["e",19.5,17,1.5,4,"b"],["e",12,18,6.5,4.5,"b"],["e",12,19,3,2.5,"l"],["e",12,12,6.5,5,"b"],["p",[[6,10],[6.5,4],[10.5,8]],"b"],["p",[[18,10],[17.5,4],[13.5,8]],"b"],["r",11,7,2,2,"d"],["r",11,14,2,1,"p"]],
    quip: "I knocked your commit off the table. On purpose." },
  { id: "dragon", name: "Dragon", hatX: 15, eyes: [[14, 10],[17, 10]], pal: { b: "#5bbf6a", l: "#f1e3a8", a: "#f3e6c4", d: "#3c8d4a" },
    shapes: [["p",[[5,20],[1,15],[3,14],[8,18]],"b"],["p",[[8,14],[4,7],[7,8],[10,6],[11,13]],"d"],["e",12,17,6,5,"b"],["e",13,18,3,3,"l"],["e",15,11,5,4,"b"],["e",19,12,2.5,2,"b"],["p",[[12,8],[11,4],[14,7]],"a"],["p",[[17,8],[18,4],[19.5,8]],"a"],["r",20,11,1,1,"k"],["r",9,21,2,2,"d"],["r",14,21,2,2,"d"]],
    quip: "I only breathe fire on flaky tests." },
  { id: "octopus", name: "Octopus", hatX: 12, eyes: [[9, 12],[14, 12]], pal: { b: "#e57bb0", l: "#f7b9d7", d: "#b84d86" },
    shapes: [["e",12,12,7,6.5,"b"],["r",5,15,2,6,"b"],["r",8,16,2,6,"b"],["r",11,16,2,6,"b"],["r",14,16,2,6,"b"],["r",17,15,2,6,"b"],["r",4,20,1,1,"b"],["r",19,20,1,1,"b"],["e",8,8,1.2,1.2,"l"],["e",15,7.5,1,1,"l"],["r",11,15,2,1,"d"]],
    quip: "Eight arms, zero merge conflicts." },
  { id: "owl", name: "Owl", hatX: 12, eyes: [[9, 12],[14, 12]], pal: { b: "#a0724a", l: "#e9d6b4", a: "#f0a830", d: "#6f4b2e" },
    shapes: [["e",5.5,16,1.5,4,"d"],["e",18.5,16,1.5,4,"d"],["e",12,15,7,7.5,"b"],["p",[[6,10],[5,5],[9,8]],"b"],["p",[[18,10],[19,5],[15,8]],"b"],["e",12,18,4,4,"l"],["r",11,17,1,1,"d"],["r",13,19,1,1,"d"],["e",9.5,12.5,2.5,2.5,"w"],["e",14.5,12.5,2.5,2.5,"w"],["p",[[11,14],[13,14],[12,16]],"a"],["r",9,22,2,1,"a"],["r",13,22,2,1,"a"]],
    quip: "Hoo… did you read the docs? No? Hoo." },
  { id: "penguin", name: "Penguin", hatX: 12, eyes: [[10, 11],[13, 11]], pal: { b: "#2c3550", l: "#ffffff", a: "#f5a623", d: "#1d2438" },
    shapes: [["e",5.5,16,1.5,4,"d"],["e",18.5,16,1.5,4,"d"],["e",12,15,6.5,7.5,"b"],["e",12,17,4.5,5,"l"],["e",12,11,4,2.5,"l"],["r",11,13,2,1,"a"],["r",8,22,3,1,"a"],["r",13,22,3,1,"a"]],
    quip: "All under control. Prod is just a bit chilly." },
  { id: "turtle", name: "Turtle", hatX: 11, eyes: [[20, 14]], pal: { b: "#9ccf6a", d: "#4f8a3c", a: "#d8c27a", s: "#6fae55" },
    shapes: [["r",5,19,3,3,"b"],["r",14,19,3,3,"b"],["r",2,18,2,1,"b"],["e",19.5,15,3,2.5,"b"],["e",11,15,7.5,6,"d"],["r",3,18,16,2,"a"],["e",11,13,2.5,2,"s"],["e",6.5,15.5,1.5,1.5,"s"],["e",15.5,15.5,1.5,1.5,"s"]],
    quip: "Slow and steady. CI is slow anyway." },
  { id: "snail", name: "Snail", hatX: 10, eyes: [[16, 8],[19, 8]], pal: { b: "#c7d48f", a: "#d98b4a", d: "#9c5a28" },
    shapes: [["e",12,20,9,2,"b"],["e",18,16,2.5,4,"b"],["r",16,8,1,5,"b"],["r",19,8,1,5,"b"],["e",10,14,6,6,"a"],["r",8,11,5,1,"d"],["r",12,11,1,5,"d"],["r",8,15,5,1,"d"],["r",8,12,1,3,"d"],["r",10,13,1,1,"d"]],
    quip: "Coming, coming. Still checking out." },
  { id: "ghost", name: "Ghost", hatX: 12, eyes: [[9, 12],[14, 12]], pal: { b: "#ecebf7", p: "#f5b0c8" },
    shiny: { pal: { b: "#b8a6ff", p: "#ff8fd0" } },
    shapes: [["e",12,12,7,6.5,"b"],["r",5,12,14,9,"b"],["e",8,20.8,1.2,1.3,null],["e",12,20.8,1.2,1.3,null],["e",16,20.8,1.2,1.3,null],["r",6,15,2,1,"p"],["r",16,15,2,1,"p"],["e",12,16,1,1.2,"k"]],
    quip: "Boo! Oh no, just a segfault." },
  { id: "axolotl", name: "Axolotl", hatX: 12, eyes: [[9, 11],[14, 11]], pal: { b: "#f7a9c4", l: "#fcd5e3", d: "#e0628f" },
    shapes: [["p",[[16,19],[21,16],[20,21]],"b"],["e",12,18,5,4,"b"],["e",12,12,7,5,"b"],["r",2,9,4,1,"d"],["r",2,11,4,1,"d"],["r",2,13,4,1,"d"],["r",18,9,4,1,"d"],["r",18,11,4,1,"d"],["r",18,13,4,1,"d"],["r",11,14,2,1,"d"],["e",12,19,2.5,2,"l"]],
    quip: "I regenerate lost code. Mostly." },
  { id: "capybara", name: "Capybara", hatX: 12, eyes: [[9, 10],[14, 10]], pal: { b: "#b07a4e", l: "#c99a6e", d: "#7a5233" },
    shapes: [["e",12,18,8.5,4.5,"b"],["e",6.5,7,1.5,1.5,"d"],["e",17.5,7,1.5,1.5,"d"],["e",12,11,6,5,"b"],["e",12,14,4,2.2,"l"],["r",10,13,1,1,"d"],["r",13,13,1,1,"d"],["r",7,22,2,1,"d"],["r",15,22,2,1,"d"]],
    quip: "Relax. Everything passes, this bug too." },
  { id: "cactus", name: "Cactus", hatX: 12, eyes: [[10, 11],[13, 11]], pal: { b: "#57a86a", a: "#c8693f", t: "#a5512d", p: "#ff7aa8", d: "#3d7d4c" },
    shapes: [["r",9,8,6,12,"b"],["e",12,8,3,2,"b"],["r",4,9,3,5,"b"],["r",6,12,3,2,"b"],["r",17,7,3,5,"b"],["r",15,10,3,2,"b"],["r",9,15,1,4,"d"],["r",14,15,1,4,"d"],["e",12,6,1.5,1,"p"],["r",7,19,10,4,"a"],["r",6,19,12,1,"t"],["r",11,13,2,1,"k"]],
    quip: "Hug me. Actually, better not." },
  { id: "robot", name: "Robot", hatX: 8, eyes: [[9, 10],[14, 10]], eyeColor: "#59e3ff", pal: { b: "#a9b4c2", d: "#6c7889", v: "#23324a", c: "#59e3ff", r: "#ff5a5a", n: "#ff5a5a" },
    shiny: { pal: { b: "#e5484d", d: "#a3262b", v: "#2a1020", c: "#59e3ff", r: "#ff5a5a", n: "#59e3ff" }, eyeColor: "#ffd36b" },
    shapes: [["r",11,3,2,3,"d"],["r",11,2,2,1,"n"],["r",6,6,12,8,"b"],["r",7,8,10,4,"v"],["r",5,8,1,3,"d"],["r",18,8,1,3,"d"],["r",10,14,4,1,"d"],["r",7,15,10,6,"b"],["r",10,16,4,3,"d"],["r",11,17,1,1,"c"],["r",12,17,1,1,"r"],["r",4,15,2,5,"d"],["r",18,15,2,5,"d"],["r",8,21,3,2,"d"],["r",13,21,3,2,"d"]],
    quip: "BEEP. Ran the tests. There were zero. All green." },
  { id: "rabbit", name: "Rabbit", hatX: 12, eyes: [[9, 12],[14, 12]], pal: { b: "#f2ede4", p: "#f5a9b8", d: "#d8d0c2" },
    shiny: { pal: { b: "#c6ec7c", p: "#ff9ec7", d: "#9cc452" } },
    shapes: [["e",9.5,5.5,1.8,4.5,"b"],["e",14.5,5.5,1.8,4.5,"b"],["e",9.5,5.5,.7,3,"p"],["e",14.5,5.5,.7,3,"p"],["e",12,19,6,3.5,"b"],["e",12,13,6,5,"b"],["r",11,15,2,1,"p"]],
    quip: "I've already dug three tunnels through your monorepo." },
  { id: "mushroom", name: "Mushroom", hatX: 12, eyes: [[10, 15],[13, 15]], pal: { b: "#d9473f", l: "#ffffff", s: "#f1e2c4", d: "#c9b48f" },
    shapes: [["e",12,12,9,6.5,"b"],["r",0,13,24,8,null],["r",5,12,14,1,"d"],["r",8,12,8,9,"s"],["e",12,20.5,4.5,1.5,"s"],["e",8,8.5,1.5,1.2,"l"],["e",15.5,7.5,1.2,1,"l"],["e",17,10.5,1,.8,"l"],["r",11,17,2,1,"k"]],
    quip: "I grow well in the dark, like your TODOs." },
  { id: "chonk", name: "Chonk", hatX: 12, eyes: [[9, 13],[14, 13]], pal: { b: "#c9b39a", l: "#efe3d2", d: "#8f7a63", p: "#f08a9a" },
    shapes: [["e",12,15.5,10,7,"b"],["p",[[5,11],[6,6],[9.5,9]],"b"],["p",[[19,11],[18,6],[14.5,9]],"b"],["e",12,18.5,6,3.5,"l"],["r",11,9,2,2,"d"],["r",11,15,2,1,"p"],["r",7,22,2,1,"d"],["r",15,22,2,1,"d"]],
    quip: "I'm not fat. I just have a lot of dependencies." },
];

// card: the pet card's colours, dark and tinted by the rarity (its own palette, whatever the theme).
export const RARITIES = [
  { id: "common", name: "Common", color: "#9aa3b4", stars: 1, weight: 50, floor: 5, outline: "#1b1d2a",
    card: { bg: "#1f222c", deep: "#15171e", hero: "#2a2e3a", light: "#3a3f4d", web: "#2a2e3a", grid: "#3d4252", ink: "#e8eaf2", label: "#a9b1c2", hi: "#e8eaf2" } },
  { id: "uncommon", name: "Uncommon", color: "#5fbf70", stars: 2, weight: 27, floor: 15, outline: "#1b1d2a",
    card: { bg: "#14251a", deep: "#0c170f", hero: "#1b3322", light: "#2f6b3b", web: "#1f3a27", grid: "#2f5238", ink: "#ecfbef", label: "#a8d4b0", hi: "#b9f5c4" } },
  { id: "rare", name: "Rare", color: "#5f9bff", stars: 3, weight: 14, floor: 25, outline: "#1a4aa8",
    card: { bg: "#141d33", deep: "#0b1224", hero: "#1a2a4d", light: "#2f5299", web: "#1f3058", grid: "#2c4170", ink: "#eef3ff", label: "#a9c2ef", hi: "#c4d9ff" } },
  { id: "epic", name: "Epic", color: "#b47bf0", stars: 4, weight: 6, floor: 35, outline: "#5a2196", aura: "#a05ae673",
    card: { bg: "#22163a", deep: "#160d27", hero: "#301f52", light: "#6a43a3", web: "#36245c", grid: "#4a3473", ink: "#f6efff", label: "#cdb3ee", hi: "#e5d0ff" } },
  { id: "legendary", name: "Legendary", color: "#f0b43a", stars: 5, weight: 3, floor: 50, outline: "#7a4f00", aura: "#ffc4288c", sparkle: "#ffe27a",
    card: { bg: "#2a1d07", deep: "#160f03", hero: "#3d2a08", light: "#8a6214", web: "#3a2a0c", grid: "#5c441a", ink: "#fff4dc", label: "#d9c29a", hi: "#ffe27a" } },
];
const RAR = Object.fromEntries(RARITIES.map((r) => [r.id, r]));
const SP = Object.fromEntries(SPECIES.map((s) => [s.id, s]));

const HAT_COL = { y: "#ffcf33", r: "#e63946", k: "#1b1d2a", b: "#3d7be0", p: "#8a4fd8", w: "#ffffff", c: "#2fb3a0", a: "#f08a24" };
export const HATS = {
  crown: { name: "Crown", rows: ["y.y.y", "yyyyy", "yryry"] },
  tophat: { name: "Top hat", rows: [".kkk.", ".kkk.", ".rrr.", "kkkkk"] },
  propeller: { name: "Propeller", rows: ["rrkbb", "..k..", ".ccc.", "ccccc"] },
  halo: { name: "Halo", rows: [".yyy.", "y...y", ".yyy.", "....."], bare: true },
  wizard: { name: "Wizard", rows: ["..p..", ".ppp.", ".pyp.", "ppppp"] },
  beanie: { name: "Beanie", rows: ["..w..", ".rrr.", "rrrrr", "wwwww"] },
  tinyduck: { name: "Tiny duck", rows: ["..yy.", "..yka", "yyyy.", ".yyy."] },
};
export const EYES = {
  dot: { glyph: "·", name: "Dot", pattern: ["...", ".k.", "..."] },
  star: { glyph: "✦", name: "Star", pattern: [".y.", "ywy", ".y."] },
  cross: { glyph: "×", name: "Cross", pattern: ["k.k", ".k.", "k.k"] },
  ring: { glyph: "◉", name: "Ring", pattern: ["kkk", "kwk", "kkk"] },
  swirl: { glyph: "@", name: "Swirl", pattern: [".kk", "kwk", "kk."] },
  round: { glyph: "°", name: "Round", pattern: ["...", ".wk", ".kk"] },
};
export const STATS = ["DEBUGGING", "PATIENCE", "CHAOS", "WISDOM", "SNARK"];
export const species = (id) => SP[id];
export const rarity = (id) => RAR[id];

// Asleep: shut eyes curved down, whatever the pet's eye style.
const SLEEP = ["...", "kkk", "..."];
const Z_BIG = ["kkkk", "..k.", ".k..", "kkkk"];
const Z_SMALL = ["kkk", "..k", ".k.", "kkk"];
const Z_COLOR = "#9fb4d8";
const HAPPY = [".k.", "k.k", "..."];
const INK = "#1b1d2a";
const N4 = [[0, -1], [0, 1], [-1, 0], [1, 0]];

const hex2rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const rgb2hex = (r) => "#" + r.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("");
const mix = (h, t, to) => { const a = hex2rgb(h), b = to === "w" ? [255, 255, 255] : [0, 0, 0]; return rgb2hex(a.map((v, i) => v + (b[i] - v) * t)); };
function hueShift(h, deg) {
  let [r, g, b] = hex2rgb(h).map((v) => v / 255);
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2; let hh = 0, s = 0;
  if (mx !== mn) { const d = mx - mn; s = l > .5 ? d / (2 - mx - mn) : d / (mx + mn);
    hh = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; hh *= 60; }
  if (s < .12) return h; // greys and whites keep their colour
  hh = (hh + deg) % 360; const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs((hh / 60) % 2 - 1)), m = l - c / 2;
  const [r1, g1, b1] = hh < 60 ? [c, x, 0] : hh < 120 ? [x, c, 0] : hh < 180 ? [0, c, x] : hh < 240 ? [0, x, c] : hh < 300 ? [x, 0, c] : [c, 0, x];
  return rgb2hex([r1 + m, g1 + m, b1 + m].map((v) => v * 255));
}

function inPoly(x, y, pts) {
  let ins = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i], [xj, yj] = pts[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) ins = !ins;
  }
  return ins;
}

const RASTER = {};
function raster(sp) {
  if (RASTER[sp.id]) return RASTER[sp.id];
  const g = Array.from({ length: 24 }, () => Array(24).fill(null));
  for (const s of sp.shapes) {
    const key = s[s.length - 1];
    for (let y = 0; y < 24; y++) for (let x = 0; x < 24; x++) {
      const px = x + .5, py = y + .5;
      const hit = s[0] === "e" ? ((px - s[1]) / s[3]) ** 2 + ((py - s[2]) / s[4]) ** 2 <= 1
        : s[0] === "r" ? x >= s[1] && x < s[1] + s[3] && y >= s[2] && y < s[2] + s[4]
        : inPoly(px, py, s[1]);
      if (hit) g[y][x] = key;
    }
  }
  let top = 0;
  for (let y = 0; y < 24; y++) if (g[y][sp.hatX]) { top = y; break; }
  return (RASTER[sp.id] = { g, top });
}

// The egg an agent shows until its first prompt: pear-shaped (narrow top, round belly), cream with
// three amber spots and a highlight, shaded on the right and the bottom, outlined in ink.
// stage: "whole", "crack" (a zigzag crack across) or "burst" (the top gone: the bottom half of the
// shell with a jagged rim, two flying pieces and sparkles), for the hatching.
export function eggGrid(stage = "whole") {
  const TOP = 3, BOTTOM = 21, W = 7.6, TAPER = 0.55, CY = (TOP + BOTTOM) / 2, RY = (BOTTOM - TOP) / 2;
  const inside = (x, y) => {
    const t = (y + 0.5 - CY) / RY;
    if (t < -1 || t > 1) return false;
    return Math.abs(x + 0.5 - 12) <= W * Math.sqrt(1 - t * t) * (1 + TAPER * 0.55 * t);
  };
  const SPOTS = [[10, 9], [11, 9], [14, 13], [15, 13], [9, 16], [10, 16]];
  const g = Array.from({ length: 24 }, (_, y) => Array.from({ length: 24 }, (_, x) => {
    if (!inside(x, y)) return [[0, 1], [1, 0], [0, -1], [-1, 0]].some(([dx, dy]) => inside(x + dx, y + dy)) ? INK : null;
    if (SPOTS.some(([sx, sy]) => sx === x && sy === y)) return "#e0a96d";
    if ((x === 9 && y >= 6 && y <= 8) || (x === 10 && y === 5)) return "#ffffff";
    return x >= 15 || y >= 20 ? "#e6d6b4" : "#fbf3e2";
  }));
  // The crack: a zigzag across the middle, rows 10 to 12.
  const CRACK = (x) => [12, 11, 10, 11][x % 4];
  if (stage === "crack") {
    for (let x = 5; x <= 18; x++) if (g[CRACK(x)][x] && g[CRACK(x)][x] !== INK) g[CRACK(x)][x] = INK;
    return g;
  }
  if (stage === "burst") {
    // Everything above the crack goes; the rim below it is drawn in ink.
    for (let y = 0; y < 24; y++) for (let x = 0; x < 24; x++) if (y < CRACK(x)) g[y][x] = null;
    for (let x = 5; x <= 18; x++) if (g[CRACK(x)][x]) g[CRACK(x)][x] = INK;
    const put = (cells, c) => cells.forEach(([x, y]) => { g[y][x] = c; });
    put([[4, 5], [5, 5], [4, 6], [5, 6]], "#fbf3e2"); put([[3, 5], [3, 6], [4, 4], [5, 4], [6, 5], [6, 6], [4, 7], [5, 7]], INK);
    put([[18, 3], [19, 3], [18, 4], [19, 4]], "#e6d6b4"); put([[17, 3], [17, 4], [18, 2], [19, 2], [20, 3], [20, 4], [18, 5], [19, 5]], INK);
    put([[11, 2], [10, 3], [11, 3], [12, 3], [11, 4], [2, 10], [21, 8]], "#ffe27a");
    return g;
  }
  return g;
}

// The pet in a pose (done and idle are one still frame), as a 24×24 grid of colours (null = transparent) and a vertical offset:
// dy is -1 on the work pose's hop frame. frame is 0 or 1.
export function compose(pet, pose, frame) {
  const sp = SP[pet.species];
  if (!sp) throw new Error(`unknown species: ${pet.species}`);
  const rar = RAR[pet.rarity] ?? RAR.common;
  const { g, top } = raster(sp);
  const pal = { k: INK, w: "#ffffff", ...sp.pal };
  if (pet.shiny && sp.shiny) Object.assign(pal, sp.shiny.pal);
  else if (pet.shiny) for (const k in pal) if (k !== "k" && k !== "w") pal[k] = hueShift(pal[k], 150);
  const eyeColor = (pet.shiny && sp.shiny?.eyeColor) || sp.eyeColor;
  const out = Array.from({ length: 24 }, () => Array(24).fill(null));
  const inside = (x, y) => y >= 0 && y < 24 && x >= 0 && x < 24;
  const filled = (x, y) => inside(x, y) && g[y][x] !== null;
  const set = (x, y, c) => { if (inside(x, y)) out[y][x] = c; };
  const put = (x, y, c) => { if (inside(x, y) && out[y][x] === null) out[y][x] = c; };
  // Aura and sparkle cells: decoration a sleeping Zz may cover (never the pet or its hat).
  const decor = new Set();
  const over = (x, y, c) => { if (inside(x, y) && (out[y][x] === null || decor.has(y * 24 + x))) out[y][x] = c; };

  for (let y = 0; y < 24; y++) for (let x = 0; x < 24; x++) {
    const key = g[y][x];
    if (key) {
      let c = pal[key] ?? INK;
      if (key === "b") { if (!filled(x, y - 1)) c = mix(c, .28, "w"); else if (!filled(x, y + 1) || !filled(x + 1, y)) c = mix(c, .18, "k"); }
      out[y][x] = c;
    } else if (N4.some(([dx, dy]) => filled(x + dx, y + dy))) out[y][x] = "O";
  }

  const pattern = pose === "idle" ? SLEEP : pose === "done" ? HAPPY : (EYES[pet.eyes] ?? EYES.dot).pattern;
  // White eyes (the shiny goose's) draw their highlight in ink, or ring, swirl and round would be a white blob.
  const eyeCol = { k: eyeColor ?? INK, w: eyeColor === "#ffffff" ? INK : "#ffffff", y: "#ffcf33" };
  for (const [ex, ey] of sp.eyes) pattern.forEach((row, j) => [...row].forEach((ch, i) => { if (ch !== ".") set(ex - 1 + i, ey - 1 + j, eyeCol[ch]); }));

  if (pet.hat && HATS[pet.hat]) {
    const h = HATS[pet.hat], y0 = top - h.rows.length, cells = [];
    h.rows.forEach((row, j) => [...row].forEach((ch, i) => {
      const x = sp.hatX - 2 + i, y = y0 + j;
      if (ch !== "." && inside(x, y)) { out[y][x] = HAT_COL[ch]; cells.push([x, y]); }
    }));
    if (!h.bare) for (const [x, y] of cells) for (const [dx, dy] of N4) put(x + dx, y + dy, "O");
  }

  for (let y = 0; y < 24; y++) for (let x = 0; x < 24; x++) if (out[y][x] === "O") out[y][x] = rar.outline;
  if (rar.aura) {
    const isO = (x, y) => inside(x, y) && out[y][x] === rar.outline;
    const ring = [];
    for (let y = 0; y < 24; y++) for (let x = 0; x < 24; x++) if (out[y][x] === null && N4.some(([dx, dy]) => isO(x + dx, y + dy))) ring.push([x, y]);
    for (const [x, y] of ring) { out[y][x] = rar.aura; decor.add(y * 24 + x); }
  }

  const deco = (x, y, c) => { if (inside(x, y) && out[y][x] === null) { out[y][x] = c; decor.add(y * 24 + x); } };
  const plus = (x, y, c, core) => { deco(x, y, core); deco(x - 1, y, c); deco(x + 1, y, c); deco(x, y - 1, c); deco(x, y + 1, c); };
  const odd = frame === 1;
  if (rar.sparkle || pet.shiny) {
    const c = pet.shiny ? "#9ff3ff" : rar.sparkle;
    if (odd) { plus(2, 3, c, "#ffffff"); plus(21, 19, c, "#ffffff"); } else { plus(21, 3, c, "#ffffff"); deco(2, 18, c); }
  }

  let dy = 0;
  if (pose === "idle") {
    // Zz to the right of the head, clear of any hat (hats span hatX-2..hatX+2).
    // Zz in the top-right corner: a big Z, a small z below-left of it.
    Z_BIG.forEach((row, j) => [...row].forEach((ch, i) => { if (ch === "k") over(20 + i, j, Z_COLOR); }));
    Z_SMALL.forEach((row, j) => [...row].forEach((ch, i) => { if (ch === "k") over(17 + i, 4 + j, Z_COLOR); }));
  } else if (pose === "work") {
    if (!odd) { dy = -1; put(sp.hatX + 5, top + 1, "#7fd3ff"); put(sp.hatX + 5, top + 2, "#7fd3ff"); }
    else for (const [x, y] of [[0, 14], [1, 14], [0, 17], [1, 17], [2, 17]]) put(x, y, "#9aa3b4");
  } else if (pose === "blocked") {
    // A red ! that bobs one pixel: it moves, it doesn't blink.
    const c = "#ff4d4d", y0 = odd ? 2 : 1;
    for (let y = y0; y < y0 + 4; y++) { set(21, y, c); set(22, y, c); }
    set(21, y0 + 5, c); set(22, y0 + 5, c);
  } else if (pose === "done") {
    plus(20, 4, "#ffcf33", "#fff6b0"); plus(3, 11, "#ffcf33", "#fff6b0");
  }
  return { grid: out, dy };
}
