// Farm kitchen counters. All coordinates are local, with the customer at +z.
import * as THREE from 'three';
import { Builder, box, rbox, blob, cyl, disc, torus, BONE as B } from './kit.js';

const W = 0xaa7046, DARK = 0x70452f, LIGHT = 0xe1b47e, CREAM = 0xf5e6c8, STONE = 0xa9a397, IRON = 0x393b3c, RED = 0xb85f45;
const small = { w: 8, h: 5 };
const finish = (b, rig = false) => b.build({ ao: 0.24, y0: 0, y1: 0.65, rig });
const block = (b, w, h, d, x, y, z, c = W) => b.add(box(w, h, d), c, { p: [x, y, z] });
function table(b, width, depth, height = 0.7, top = W) {
  for (const x of [-width / 2 + 0.1, width / 2 - 0.1]) for (const z of [-depth / 2 + 0.1, depth / 2 - 0.1]) block(b, 0.14, height - 0.08, 0.14, x, (height - 0.08) / 2, z, DARK);
  b.add(rbox(width, 0.08, depth, 0.035), top, { p: [0, height - 0.04, 0] });
  for (const z of [-0.36, 0, 0.36]) block(b, width - 0.05, 0.006, 0.012, 0, height + 0.003, z, DARK);
  block(b, width - 0.24, 0.09, 0.09, 0, 0.24, depth / 2 - 0.11, DARK);
  block(b, width - 0.24, 0.09, 0.09, 0, 0.24, -depth / 2 + 0.11, DARK);
}
function machineBase(b, front, top) {
  block(b, 1.76, 0.57, 1.36, 0, 0.285, 0, front);
  block(b, 1.8, 0.06, 1.4, 0, 0.6, 0, top);
  b.details();
  for (const x of [-0.58, -0.19, 0.19, 0.58]) {
    block(b, 0.015, 0.4, 0.015, x, 0.28, 0.685, DARK);
    b.add(cyl(0.025, 0.025, 0.014, 6), CREAM, { p: [x + 0.12, 0.35, 0.69], r: [Math.PI / 2, 0, 0] });
  }
  block(b, 0.7, 0.02, 0.76, -0.53, 0.64, 0.25, 0xe4d3bb);
  block(b, 0.7, 0.01, 0.76, 0.53, 0.63, 0.25, CREAM);
}
function press() {
  const b = new Builder(); machineBase(b, 0x713d77, CREAM);
  b.add(cyl(0.24, 0.22, 0.48, 10), W, { p: [0, 0.89, -0.44] });
  for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; block(b, 0.035, 0.43, 0.035, Math.sin(a) * 0.23, 0.89, -0.44 + Math.cos(a) * 0.23, LIGHT); }
  for (const y of [0.72, 1.05]) b.add(cyl(0.255, 0.255, 0.035, 10, true), IRON, { p: [0, y, -0.44] });
  for (const x of [-0.44, 0.37]) block(b, 0.09, 1.1, 0.09, x, 1.17, -0.52, DARK);
  block(b, 0.82, 0.1, 0.1, 0, 1.7, -0.52, DARK);
  b.add(cyl(0.045, 0.045, 0.65, 8), IRON, { p: [0, 1.43, -0.44], b: B.spinY, v: [0, 1.43, -0.44] });
  b.add(box(0.58, 0.07, 0.07), LIGHT, { p: [0, 1.77, -0.44], b: B.spinY, v: [0, 1.43, -0.44] });
  b.add(cyl(0.04, 0.04, 0.12, 6), DARK, { p: [0.22, 0.72, -0.23], r: [Math.PI / 2, 0, 0] });
  b.add(cyl(0.215, 0.215, 0.015, 10), 0x6c315f, { p: [0, 1.137, -0.44] });
  for (const [x,z] of [[-.1,-.44],[.08,-.46],[0,-.36],[-.03,-.54]]) b.add(blob(0.045,0.045,0.045,{w:6,h:4}), 0x733c83, { p:[x,1.16,z] });
  b.add(blob(.035,.06,.035,{w:6,h:4}), 0x8b3e83, { p:[.22,.62,-.17] });
  for (const y of [.77,1.0]) b.add(torus(.25,.018,10,3), IRON, {p:[0,y,-.44],r:[Math.PI/2,0,0]});
  return finish(b, true);
}
function pot() {
  const b = new Builder(); machineBase(b, 0x913f39, 0xc9c8c0);
  block(b, 0.65, 0.16, 0.38, 0, 0.7, -0.44, STONE);
  b.add(cyl(0.24, 0.2, 0.35, 10), IRON, { p: [0, 0.94, -0.44] });
  b.add(blob(0.24, 0.1, 0.23, small), IRON, { p: [0, 1.13, -0.44], b: B.piston });
  b.add(blob(0.065, 0.06, 0.065, small), LIGHT, { p: [0, 1.24, -0.44], b: B.piston });
  block(b, 0.2, 0.09, 0.02, 0, 0.72, -0.235, 0xf39b39);
  for (const x of [-0.31, 0.31]) b.add(blob(0.12, 0.1, 0.1, small), STONE, { p: [x, 0.73, -0.24] });
  for (const x of [-0.21, 0, 0.21]) b.add(cyl(.04,.04,.44,6), DARK, { p:[x,.15,.65], r:[0,0,Math.PI/2] });
  for (const x of [-.13,0,.13]) b.add(blob(.05,.035,.025,{w:5,h:3}), 0xe7c18e, { p:[x,1.205,-.22] });
  for (const x of [-.09,.09]) b.add(cyl(.018,.018,.012,6), CREAM, { p:[x,1.225,-.4] });
  for (const x of [-.25,.25]) block(b,.15,.04,.08,x,.8,-.42,IRON);
  return finish(b, true);
}
export const COUNTER_SLOTS = {
  smokehouse: [[-0.65,0.75,0.65],[0,0.75,0.65],[0.65,0.75,0.65],[-0.65,0.75,0.2],[0,0.75,0.2],[0.65,0.75,0.2]],
  dough: [[-0.65,0.7,0.4],[0,0.7,0.4],[0.65,0.7,0.4],[-0.65,0.7,-0.05],[0,0.7,-0.05],[0.65,0.7,-0.05]],
  dairy: [[-0.8,0.75,0.55],[0,0.75,0.55],[0.8,0.75,0.55],[-0.8,0.75,0.1],[0,0.75,0.1],[0.8,0.75,0.1]],
  bed: [[-0.7,0.31,0.38],[0,0.31,0.38],[0.7,0.31,0.38],[-0.7,0.31,-0.12],[0,0.31,-0.12],[0.7,0.31,-0.12]],
};
function dough() {
  const b = new Builder(); table(b, 2, 1.4, 0.7, CREAM);
  block(b,1.72,.4,.06,0,.36,.58,0x79a7ba); b.details();
  b.add(cyl(0.22, 0.14, 0.18, 9), CREAM, { p: [-0.65, 0.79, -0.4] });
  b.add(cyl(0.055, 0.055, 0.55, 8), LIGHT, { p: [0, 0.76, -0.43], r: [0, 0, Math.PI / 2] });
  b.add(blob(0.19, 0.24, 0.17, { n: 3, w: 8, h: 5 }), CREAM, { p: [0.67, 0.92, -0.42] });
  block(b, 0.3, 0.025, 0.23, 0, 0.713, -0.08, 0xf6ead5);
  // Flour, cloth, handles and the open mouth of the sack sit behind the goods.
  b.add(blob(.29,.008,.12,{w:8,h:4}), CREAM, { p:[0,.71,-.3] });
  for (const x of [-.34,.34]) b.add(cyl(.025,.025,.14,6), DARK, { p:[x,.76,-.43], r:[0,0,Math.PI/2] });
  b.add(cyl(.14,.14,.012,8), 0x9d7856, { p:[.67,1.15,-.42] });
  b.add(cyl(.105,.105,.014,8), CREAM, { p:[.67,1.159,-.42] });
  block(b,.25,.02,.13,-.65,.89,-.4,0xf9f2df);
  b.add(cyl(.09,.075,.2,7), RED, {p:[-.9,.8,-.48]});
  for (const x of [-.93,-.87]) b.add(cyl(.014,.014,.3,5), DARK, {p:[x,1.02,-.48],r:[0,0,x+.9]});
  // A checked towel hangs clear of the work surface and the ingredients.
  block(b,.65,.29,.018,0,.48,.69,CREAM);
  for (const x of [-.23,0,.23]) block(b,.025,.27,.02,x,.48,.682,RED);
  for (const y of [.39,.51,.6]) block(b,.64,.018,.02,0,y,.682,RED);
  for (const x of [-.7,.7]) {
    block(b,.38,.31,.03,x,.35,.61,0x91bdcb);
    block(b,.018,.28,.035,x,.35,.63,DARK);
    b.add(cyl(.022,.022,.025,6),IRON,{p:[x+.1,.37,.64],r:[Math.PI/2,0,0]});
  }
  return finish(b);
}
function dairy() {
  const b = new Builder(); block(b, 2.3, 0.7, 1.7, 0, 0.35, 0, CREAM); block(b, 2.4, 0.05, 1.8, 0, 0.725, 0, CREAM);
  b.details();
  for (const x of [-1.05, 0, 1.05]) block(b, 0.1, 0.7, 0.04, x, 0.35, 0.86, 0x68aacb);
  block(b, 2.25, 0.08, 0.04, 0, 0.12, 0.86, 0x68aacb);
  for (const x of [-0.55, 0.55]) b.add(box(0.75, 0.07, 0.04), 0x68aacb, { p: [x, 0.36, 0.87], r: [0, 0, x < 0 ? 0.65 : -0.65] });
  // A small barn half-door at the back frames the cow.
  for (const x of [-1.08,1.08]) block(b,.1,.7,.1,x,1.08,-.8,0x68aacb);
  block(b,2.2,.1,.12,0,1.43,-.8,0x68aacb);
  for (const x of [-.75,.75]) block(b,.5,.12,.15,x,1.5,-.78,0x68aacb);
  const rig = { b: B.sway, v: [0, 0.75, -0.55] };
  b.add(blob(.43,.3,.18,{w:8,h:5}), (x,y,z) => x < -.1 && y > .82 && z > -.7 ? 0x8d583e : CREAM, {p:[0,.89,-.66],...rig});
  b.add(blob(0.35, 0.36, 0.25, small), CREAM, { p: [0, 1.06, -0.56], ...rig });
  b.add(blob(.14,.14,.035,{w:6,h:4}), 0x8d583e, {p:[-.19,1.15,-.33],...rig});
  b.add(blob(0.25, 0.15, 0.1, small), 0xeaa69a, { p: [0, 0.96, -0.29], ...rig });
  for (const x of [-0.19, 0.19]) {
    b.add(blob(0.07, 0.09, 0.11, small), DARK, { p: [x * 1.9, 1.24, -0.55], ...rig });
    b.add(blob(0.035, 0.04, 0.025, small), IRON, { p: [x, 1.15, -0.32], ...rig });
  }
  for (const x of [-.25,.25]) b.add(cyl(.012,.045,.13,6), CREAM, {p:[x,1.4,-.56],r:[0,0,x],...rig});
  b.add(cyl(.065,.08,.1,7), 0xe5b94b, {p:[.27,.93,-.36],...rig});
  for (const x of [-.08,.08]) b.add(blob(.025,.018,.015,{w:5,h:3}), DARK, {p:[x,.98,-.19],...rig});
  for (const x of [-0.8, 0.8]) b.add(cyl(0.16, 0.16, 0.1, 8), 0xf0c95a, { p: [x, 0.8, -0.55] });
  b.add(cyl(.09,.1,.23,7), STONE, {p:[.99,.87,-.57]});
  b.add(cyl(.055,.055,.04,7), IRON, {p:[.99,1,-.57]});
  return finish(b, true);
}
function bed(onions = false) {
  const b = new Builder(); block(b, 2.2, 0.3, 1.4, 0, 0.15, 0, W); block(b, 2.05, 0.03, 1.25, 0, 0.305, 0, DARK); b.details();
  if (onions) {
    // Cut leek-green blades, no stakes or tomato leaves. The same bed holds the violet bulbs.
    for (const x of [-0.76, -0.38, 0, 0.38, 0.76]) for (let i = 0; i < 4; i++) {
      const dx = (i - 1.5) * 0.063, y = 0.22 + 0.044 * Math.sin(x * 9 + i);
      b.add(blob(0.026, y, 0.029, { w: 4, h: 3 }), i % 2 ? 0x828f53 : 0x53804c,
        { p: [x + dx * 0.9, 0.32 + y * 0.77, -0.43 + (i % 2) * 0.094], r: [i % 2 ? 0.26 : -0.23, 0, -dx * 4] });
    }
  } else for (const x of [-0.7, 0, 0.7]) {
    b.add(cyl(0.025, 0.025, 0.85, 5), LIGHT, { p: [x, 0.72, -0.47] });
    for (const dx of [-0.16, 0.16]) b.add(blob(0.2, 0.12, 0.14, small), 0x5b9b49, { p: [x + dx, 0.62, -0.44], r: [0, 0, dx * 2] });
  }
  for (const z of [-.3,.15,.57]) block(b,1.95,.012,.025,0,.328,z,0x9e7048);
  if (!onions) for (const x of [-.7,0,.7]) {
    b.add(blob(.18,.1,.1,{w:7,h:4}), 0x75b453, {p:[x,.86,-.47]});
    block(b,.11,.025,.025,x,.66,-.34,CREAM);
  }
  block(b,.22,.18,.035,.93,.52,-.53,CREAM);
  for (const z of [-.57,.57]) block(b,2.05,.055,.065,0,.22,z,LIGHT);
  for (const x of [-.96,.96]) block(b,.06,.055,1.2,x,.22,0,LIGHT);
  return finish(b);
}
export const BENCH_BOARD = [0, 0.76, 0.08, 0.42];
function bench() {
  const b = new Builder(); table(b, 2.2, 1.4, 0.7, LIGHT); b.details();
  b.add(cyl(0.42, 0.42, 0.06, 16), LIGHT, { p: [0, 0.73, 0.08] });
  b.add(cyl(0.16, 0.13, 0.2, 9), RED, { p: [0.8, 0.8, -0.35] });
  b.add(cyl(0.13, 0.13, 0.01, 9), 0xaa3325, { p: [0.8, 0.905, -0.35] });
  b.add(cyl(0.022, 0.022, 0.4, 5), DARK, { p: [0.7, 1.02, -0.35], r: [0, 0, 0.5] });
  b.add(torus(.385,.018,16,3), CREAM, {p:[0,.766,.08],r:[Math.PI/2,0,0]});
  b.add(cyl(.12,.09,.16,7), RED, {p:[-.86,.78,-.43]});
  for (const [x,y] of [[-.91,.97],[-.84,1.02],[-.8,.95]]) b.add(blob(.085,.09,.07,{w:6,h:4}), 0x5c9e47, {p:[x,y,-.43]});
  for (const x of [-1.02,1.02]) block(b,.055,.55,.055,x,.97,-.63,DARK);
  for (let i=0;i<8;i++) block(b,.25,.045,.17,-.875+i*.25,1.25,-.6,i%2?CREAM:RED);
  for (let row=0;row<2;row++) for (let i=0;i<8;i++)
    block(b,.23,.14,.018,-.805+i*.23,.37+row*.14,.68,(i+row)%2 ? CREAM : 0xb94d43);
  return finish(b);
}
export const OVEN_SPOTS = { mouth: [0, 0.82, 0.66], in: [[-0.87,0.71,-0.35],[-0.87,0.71,0.35],[-0.87,0.79,-0.35],[-0.87,0.79,0.35]], out: [[0.87,0.71,-0.35],[0.87,0.71,0.35],[0.87,0.79,-0.35],[0.87,0.79,0.35]] };
function oven() {
  const b = new Builder(); block(b, 1.2, 0.65, 1.7, 0, 0.325, 0, RED);
  for (const x of [-0.9, 0.9]) { block(b, 0.5, 0.62, 0.14, x, 0.31, -0.55, RED); block(b, 0.58, 0.09, 1.65, x, 0.665, 0, STONE); }
  // The dome ends behind the front wall; the wall is extruded around an actual opening.
  b.add(blob(0.6, 0.66, 0.43, { w: 12, h: 6 }), RED, { p: [0, 0.8, -0.32] });
  const wall = new THREE.Shape();
  wall.moveTo(-.6,.65); wall.lineTo(.6,.65); wall.lineTo(.6,1.02); wall.quadraticCurveTo(.6,1.43,0,1.43); wall.quadraticCurveTo(-.6,1.43,-.6,1.02); wall.closePath();
  const hole = new THREE.Path(); hole.moveTo(-.4,.65); hole.lineTo(-.4,.94); hole.quadraticCurveTo(-.4,1.19,0,1.19); hole.quadraticCurveTo(.4,1.19,.4,.94); hole.lineTo(.4,.65); hole.closePath(); wall.holes.push(hole);
  b.add(new THREE.ExtrudeGeometry(wall,{depth:.54,bevelEnabled:false,curveSegments:5}), RED, {p:[0,0,.13]});
  b.details();
  block(b,.79,.53,.02,0,.9,.15,0x211c20);
  block(b,.76,.025,.48,0,.67,.4,0x241a1d);
  for (const x of [-.16,0,.16]) b.add(blob(.07,.035,.065,{w:6,h:3}), 0xff7619, {p:[x,.72,.46],k:2});
  // Individual pale bricks surround the opening, with seams on the masonry below.
  for (const x of [-.47,.47]) for (const y of [.74,.9]) block(b,.12,.13,.045,x,y,.685,CREAM);
  for (let i=0;i<5;i++) { const a=Math.PI*(i+.5)/5; b.add(box(.16,.11,.045),CREAM,{p:[Math.cos(a)*.45,1.0+Math.sin(a)*.27,.685],r:[0,0,a-Math.PI/2]}); }
  for (let i=0;i<4;i++) block(b,.15,.035,.026,-.48+i*.32,.43,.855,0xe19a70);
  for (const y of [.16,.32,.48]) for (const x of [-.4,0,.4]) block(b,.28,.018,.025,x,y,.854,0x8f4f3b);
  block(b,.25,.45,.25,0,1.48,-.3,RED); block(b,.34,.07,.34,0,1.73,-.3,STONE);
  for (const y of [.11,.2,.29,.38]) b.add(cyl(.045,.045,.43,6),LIGHT,{p:[-.87,y,.48],r:[Math.PI/2,0,0]});
  b.add(box(.08,.64,.035),LIGHT,{p:[1.1,.34,-.1],r:[0,0,-.13]});
  b.add(blob(.12,.13,.025,{w:7,h:4}),LIGHT,{p:[1.06,.14,-.1]});
  return finish(b);
}
// The shelter and its goods face the customer, towards +z.
function smokehouse() {
  const b = new Builder();
  block(b,1.9,.55,1.7,0,.275,0,0x995943);
  block(b,1.8,1.08,.82,0,1.09,-.45,W);
  // The gabled roof is carried only over the rear half.
  for (const k of [-1,1]) b.add(box(1.02,.1,.88),0x684637,{p:[k*.47,1.85,-.43],r:[0,0,-k*.43]});
  for (const x of [-.85,.85]) block(b,.1,1.15,.1,x,1.23,.05,DARK);
  block(b,1.9,.08,.68,0,.71,.49,LIGHT);
  b.details();
  for (const k of [-1,1]) for (const t of [.24,.5,.76]) b.add(box(.018,.016,.84),0x9a6b50,{p:[k*t,2.08-t*.46,-.43],r:[0,0,-k*.43]});
  for (const k of [-1,1]) for (const z of [-.68,-.28]) b.add(box(.95,.018,.018),0x9a6b50,{p:[k*.47,1.91,z],r:[0,0,-k*.43]});
  for (const x of [-.68,-.34,0,.34,.68]) block(b,.018,1.02,.018,x,1.09,-.027,DARK);
  for (const y of [.14,.32,.49]) for(const x of [-.68,-.23,.23,.68]) block(b,.36,.014,.015,x,y,.85,0xc58467);
  for (const x of [-.31,.31]) block(b,.08,.39,.025,x,.28,.86,0xe0a17a);
  block(b,.7,.07,.025,0,.49,.86,0xe0a17a);
  block(b,.52,.32,.02,0,.28,.85,0x30231f);
  block(b,.36,.13,.025,0,.22,.86,0xf07c2e);
  block(b,.18,.08,.03,0,.23,.87,0xffc04c);
  // Crooked chimney stays inside the roof's footprint.
  b.add(box(.18,.4,.18),0x704538,{p:[-.63,2.05,-.57],r:[0,0,-.14]});
  block(b,.25,.06,.25,-.66,2.24,-.57,0x4d3932);
  block(b,1.58,.045,.045,0,1.66,.04,DARK);
  const rig = { b:B.sway, v:[0,1.64,.04] };
  for (const x of [-.57,-.25,.07,.39]) {
    b.add(torus(.105,.035,8,3),0x88372f,{p:[x,1.47,.08],s:[.78,1.65,1],...rig});
    b.add(cyl(.012,.012,.08,4),CREAM,{p:[x,1.61,.08],...rig});
  }
  for (const x of [.59,.68,.77]) b.add(blob(.045,.13,.035,{w:5,h:3}),0x669450,{p:[x,1.47,.08],r:[0,0,(x-.68)*2],...rig});
  return finish(b,true);
}
// Close, deliberately flat slices for the pie on a counter. The whole parts still fly in from trays.
const UP = [-Math.PI / 2, 0, 0];
export function benchTopping(item) {
  const b = new Builder();
  if (item === 'cebola') {
    b.add(new THREE.RingGeometry(0.040, 0.062, 8), 0xb96eab, { r: UP });
    b.add(new THREE.RingGeometry(0.035, 0.051, 8), 0xffecfa, { r: UP, p: [0, 0.003, 0] });
  } else if (item === 'calabresa') {
    b.add(disc(0.070, 9), 0x7f3730, { r: UP });
    b.add(disc(0.055, 8), 0xb74e42, { r: UP, p: [0, 0.002, 0] });
    b.add(disc(0.009, 4), 0xe4a180, { r: UP, p: [0.023, 0.005, -0.012] });
    b.add(disc(0.008, 4), 0xf0ad8e, { r: UP, p: [-0.019, 0.004, 0.015] });
  } else {
    b.add(disc(1, 8), 0xd99c32, { r: UP, s: [0.064, 0.105, 1] });
    b.add(disc(1, 8), 0xffdf73, { r: UP, p: [0, 0.002, 0], s: [0.055, 0.091, 1] });
    for (const z of [-0.035, 0.035]) b.add(disc(1, 4), 0xb27a39, { r: UP, p: [0, 0.005, z], s: [0.043, 0.011, 1] });
  }
  return finish(b);
}
export const onionBed = () => bed(true);
export const AUTUMN_COUNTERS = { smokehouse: [smokehouse, true], press: [press, true], pot: [pot, true], dough: [dough, false], dairy: [dairy, true], bed: [bed, false], bench: [bench, false], oven: [oven, false] };
