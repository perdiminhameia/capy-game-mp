// 2D pictures of the beach for the atlas (sprites.js), each on a field of 128 x 128: (g, tools) => void with
// tools = { pen, oval, poly, box, shine, heart, face, INK }.
const coconut = (g, { oval, shine }) => { oval(g, 64, 71, 44, 47, '#78ba4e'); shine(g, 47, 50, 8, 14, 0.5); };
const head = (g, { oval, face }, color) => { oval(g, 64, 71, 44, 43, color); face(g, 64, 67, 0.9); };
// The açaí bowl, half a coconut; `rim` is where its purple surface lies.
const bowl = (g, { oval, pen, shine }) => {
  g.beginPath(); g.moveTo(10, 62); g.bezierCurveTo(12, 130, 116, 130, 118, 62); g.closePath(); pen(g, '#8c5433');
  oval(g, 64, 62, 54, 25, '#fff0d0'); oval(g, 64, 62, 43, 17, '#6a237c', 4); shine(g, 32, 93, 5, 13, 0.7);
};
// A bar of cheese on a stick, from the lower left up to the right.
const skewer = (g, { box, pen, INK }, cheese, marks, width) => {
  g.save(); g.translate(64, 64); g.rotate(0.72);
  box(g, -6, 6, 12, 62, 5, '#c58c54', 5); g.beginPath(); g.moveTo(-6, -44); g.lineTo(0, -66); g.lineTo(6, -44); g.closePath(); pen(g, '#c58c54', 5);
  box(g, -23, -50, 46, 78, 13, cheese);
  g.strokeStyle = marks; g.lineWidth = width; g.lineCap = 'round';
  for (const y of [-33, -11, 11]) { g.beginPath(); g.moveTo(-15, y + 6); g.lineTo(15, y - 6); g.stroke(); }
  g.restore();
};
// A curled shrimp, head at the lower right, tail fan at the top: a thick outlined arc with its rings.
const shrimp = (g, { pen, oval, INK }, color, ring, tail) => {
  const arc = (w, c) => { g.beginPath(); g.arc(62, 70, 32, 0.15, 4.55); g.lineWidth = w; g.strokeStyle = c; g.stroke(); };
  g.lineCap = 'round';
  g.beginPath(); g.moveTo(58, 38); g.quadraticCurveTo(72, 4, 92, 12); g.lineTo(80, 27); g.lineTo(100, 36); g.quadraticCurveTo(80, 52, 60, 40); g.closePath(); pen(g, tail);
  arc(44, INK); oval(g, 93, 76, 21, 22, color); arc(32, color);
  g.strokeStyle = ring; g.lineWidth = 5;
  for (const a of [1.15, 1.95, 2.75, 3.55, 4.25]) { g.beginPath(); g.moveTo(62 + Math.cos(a) * 19, 70 + Math.sin(a) * 19); g.lineTo(62 + Math.cos(a) * 45, 70 + Math.sin(a) * 45); g.stroke(); }
};
const eye = (g, { oval, INK }, x, y) => { oval(g, x, y, 6, 7, INK, 0); oval(g, x + 2, y - 2, 2, 2, '#fff', 0); };
export const BEACH_PAINT = {
  coco: coconut,
  aguaCoco(g, t) {
    const { oval, poly, shine, INK } = t;
    g.lineCap = 'round'; g.beginPath(); g.moveTo(72, 49); g.lineTo(81, 13); g.lineTo(95, 9); g.lineWidth = 12; g.strokeStyle = INK; g.stroke(); g.lineWidth = 6; g.strokeStyle = '#ef6658'; g.stroke();
    poly(g, [[23, 54], [32, 39], [96, 39], [105, 54], [99, 94], [84, 112], [44, 112], [29, 94]], '#79b94d');
    oval(g, 64, 49, 34, 12, '#fff7df', 5); oval(g, 64, 49, 23, 6, '#dceec7', 0); shine(g, 43, 78, 6, 15, 0.2);
  },
  biscoito(g, { poly, oval, shine }) {
    poly(g, [[25, 19], [103, 19], [97, 31], [104, 109], [24, 109], [31, 31]], '#d7eef0');
    for (const [x, y] of [[45, 48], [72, 46], [57, 73], [83, 74], [42, 94], [72, 96]]) { oval(g, x, y, 13, 12, '#fff9e9', 4); oval(g, x, y, 5, 4, '#c3e0df', 0); }
    poly(g, [[25, 19], [103, 19], [97, 31], [31, 31]], '#f9cf68', 5); shine(g, 35, 61, 4, 22, 0.1);
  },
  picole(g, { box, oval, shine }) {
    box(g, 55, 88, 18, 32, 6, '#dba66b'); box(g, 29, 12, 70, 87, 31, '#fff8e8');
    for (const [x, y] of [[47, 39], [70, 29], [81, 57], [53, 70], [72, 82]]) oval(g, x, y, 3, 2, '#c6b49b', 0);
    shine(g, 43, 44, 5, 15, 0.2);
  },
  palm(g, { box, poly, oval }) {
    poly(g, [[53, 114], [71, 114], [77, 50], [64, 46]], '#a76d3d');
    for (const p of [[[68, 51], [18, 38], [8, 57], [32, 47]], [[68, 51], [23, 15], [14, 31], [40, 33]], [[68, 51], [66, 7], [82, 14], [80, 37]], [[68, 51], [103, 15], [115, 28], [91, 38]], [[68, 51], [116, 42], [120, 61], [94, 49]]]) poly(g, p, '#5eae50', 5);
    oval(g, 60, 53, 9, 9, '#78ba4e', 4); oval(g, 77, 54, 9, 9, '#78ba4e', 4);
  },
  tide(g, { oval, shine }) { oval(g, 64, 72, 55, 37, '#d5bc89'); oval(g, 64, 70, 43, 25, '#4ac2ca', 5); shine(g, 48, 62, 15, 4, 0); shine(g, 78, 78, 12, 3, 0); },
  vendor(g, t) {
    const { oval, box, face, poly } = t; oval(g, 64, 83, 45, 33, '#b99a79'); box(g, 35, 80, 58, 34, 12, '#ed6f62');
    oval(g, 64, 58, 38, 32, '#bb9a78'); face(g, 64, 58, 0.85); oval(g, 64, 72, 10, 7, '#f3ddc1', 4);
    poly(g, [[20, 42], [108, 42], [98, 50], [30, 50]], '#e8c77f', 5); oval(g, 64, 37, 30, 15, '#e8c77f', 5);
  },
  macaw(g, t) {
    const { oval, poly, face } = t; head(g, t, '#2454ad');
    for (const x of [47, 81]) { oval(g, x, 66, 12, 13, '#f4d43e', 0); oval(g, x, 66, 5, 6, '#33241f', 0); }
    poly(g, [[52, 78], [76, 78], [81, 93], [65, 109], [48, 93]], '#394351', 5); oval(g, 54, 81, 5, 4, '#f4d43e', 0);
  },
  tamarin(g, t) {
    const { oval, pen, poly, heart, INK } = t;
    poly(g, [[44, 93], [82, 93], [85, 104], [64, 119], [45, 110]], '#4ea796', 5);
    g.lineJoin = 'round'; g.beginPath(); g.moveTo(61, 20);
    g.quadraticCurveTo(71, 12, 88, 11); g.quadraticCurveTo(86, 17, 80, 21);
    g.quadraticCurveTo(106, 19, 113, 50); g.quadraticCurveTo(106, 46, 103, 46);
    g.quadraticCurveTo(115, 59, 112, 81); g.quadraticCurveTo(106, 74, 102, 73);
    g.quadraticCurveTo(103, 95, 86, 105); g.quadraticCurveTo(88, 100, 86, 94);
    g.quadraticCurveTo(76, 108, 62, 108); g.quadraticCurveTo(49, 108, 41, 96);
    g.quadraticCurveTo(39, 101, 40, 104); g.quadraticCurveTo(24, 93, 25, 76);
    g.quadraticCurveTo(20, 80, 16, 81); g.quadraticCurveTo(17, 65, 24, 55);
    g.quadraticCurveTo(19, 57, 14, 57); g.quadraticCurveTo(23, 22, 58, 17); g.closePath();
    const mane = g.createLinearGradient(30, 18, 85, 108);
    mane.addColorStop(0, '#ffd36a'); mane.addColorStop(0.49, '#f7a831'); mane.addColorStop(1, '#e57b20');
    pen(g, mane, 5);
    g.beginPath(); g.moveTo(31, 60); g.quadraticCurveTo(35, 36, 55, 30);
    g.moveTo(88, 38); g.quadraticCurveTo(99, 48, 100, 64);
    g.moveTo(37, 81); g.quadraticCurveTo(41, 92, 47, 95);
    g.lineWidth = 3; g.lineCap = 'round'; g.strokeStyle = '#ffcc5d'; g.stroke();
    heart(g, 64, 67, 31); pen(g, '#69453b', 4);
    for (const x of [51, 77]) { oval(g, x, 62, 5, 6, INK, 0); oval(g, x + 1, 60, 1.6, 1.6, '#fff2d8', 0); }
    oval(g, 64, 77, 13, 8, '#a57660', 0); oval(g, 64, 73, 4, 2.8, INK, 0);
    g.beginPath(); g.arc(64, 76, 6, 0.25, Math.PI - 0.25); g.lineWidth = 2; g.strokeStyle = INK; g.stroke();
  },
  dog(g, t) {
    const { oval, face } = t; oval(g, 29, 62, 16, 29, '#b4773f', 6, 0.25); oval(g, 99, 62, 16, 29, '#b4773f', 6, -0.25);
    head(g, t, '#d99b55'); oval(g, 64, 84, 23, 16, '#f2cf9e', 0); oval(g, 64, 79, 9, 6, '#33241f', 0); oval(g, 64, 99, 8, 11, '#ee7d80', 4);
  },
  tigela(g, t) {
    bowl(g, t);
    g.beginPath(); g.ellipse(64, 62, 22, 8, 0, 0.3, 5.3); g.lineWidth = 6; g.lineCap = 'round'; g.strokeStyle = '#c47bd3'; g.stroke();
  },
  acai(g, t) {
    const { oval, box } = t; bowl(g, t);
    for (const [x, y, r] of [[78, 56, 0.4], [96, 62, -0.3], [72, 70, -0.5], [90, 45, 0.8]]) { g.save(); g.translate(x, y); g.rotate(r); box(g, -8, -7, 16, 14, 4, '#d8933c', 4); g.restore(); }
    for (const [x, y] of [[34, 56], [47, 40], [55, 62]]) { oval(g, x, y, 17, 15, '#ffe58a', 5); oval(g, x, y, 5, 4, '#c99a45', 0); }
  },
  queijo(g, { poly, box, oval }) {
    box(g, 8, 88, 112, 28, 9, '#c58c54');
    poly(g, [[20, 46], [46, 24], [110, 24], [110, 74], [84, 96], [20, 96]], '#fff5d2');
    poly(g, [[20, 46], [46, 24], [110, 24], [84, 46]], '#fffdf0', 5); poly(g, [[84, 46], [110, 24], [110, 74], [84, 96]], '#f2dfa0', 5);
    for (const [x, y, r] of [[38, 64, 6], [63, 78, 8], [66, 58, 4], [58, 34, 5], [97, 58, 4]]) oval(g, x, y, r, r * 0.8, '#ecd48c', 0);
  },
  espetinho(g, t) { skewer(g, t, '#fffaea', '#e5d29c', 5); },
  queijoCoalho(g, t) { skewer(g, t, '#f4a72f', '#7c3511', 10); },
  camaraoCru(g, t) {
    const { pen } = t;
    g.lineCap = 'round'; g.strokeStyle = t.INK; g.lineWidth = 4; g.beginPath(); g.moveTo(104, 66); g.quadraticCurveTo(122, 36, 112, 12); g.moveTo(96, 62); g.quadraticCurveTo(104, 46, 100, 30); g.stroke();
    shrimp(g, t, '#d8b7c0', '#9c7888', '#ee8f96'); eye(g, t, 100, 72);
  },
  empanado(g, t) {
    const { oval } = t;
    shrimp(g, t, '#ffe4a0', '#eabd62', '#f58a7c');
    for (const [x, y, c] of [[33, 58, '#d99a3c'], [31, 80, '#fff8da'], [46, 97, '#d99a3c'], [68, 101, '#fff8da'], [88, 87, '#d99a3c'], [99, 72, '#fff8da'], [45, 46, '#fff8da'], [80, 98, '#fff8da'], [55, 90, '#d99a3c']]) oval(g, x, y, 4.5, 4, c, 0);
  },
  camarao(g, { poly, pen, oval }) {
    // three golden ones standing in a paper cone, tails up
    const one = (x, y, r) => {
      g.save(); g.translate(x, y); g.rotate(r);
      g.beginPath(); g.moveTo(0, -18); g.quadraticCurveTo(-20, -38, -11, -48); g.lineTo(0, -36); g.lineTo(11, -48); g.quadraticCurveTo(20, -38, 0, -18); pen(g, '#ee4a33', 5);
      oval(g, 0, 4, 18, 29, '#ffad33');
      g.strokeStyle = '#e07b17'; g.lineWidth = 4; g.lineCap = 'round'; for (const h of [-11, 2, 15]) { g.beginPath(); g.moveTo(-11, h); g.quadraticCurveTo(0, h + 7, 11, h); g.stroke(); }
      g.restore();
    };
    one(36, 58, -0.45); one(92, 58, 0.45); one(64, 52, 0);
    poly(g, [[22, 64], [106, 64], [82, 119], [46, 119]], '#e9483f');
    poly(g, [[45, 67], [58, 67], [59, 116], [52, 116]], '#fff6e4', 0); poly(g, [[70, 67], [83, 67], [76, 116], [69, 116]], '#fff6e4', 0);
    poly(g, [[22, 64], [106, 64], [82, 119], [46, 119]], null);
  },
  // pads: the açaí stall, the chairs' parasol, the cheese truck, the net, the sandcastle and the jaguar
  acaiBar(g, { box, poly, oval, pen }) {
    box(g, 22, 50, 10, 46, 3, '#9a6640', 5); box(g, 96, 50, 10, 46, 3, '#9a6640', 5);
    box(g, 14, 84, 100, 36, 8, '#c58c54'); box(g, 10, 78, 108, 14, 6, '#e6bd86', 5);
    g.beginPath(); g.moveTo(48, 62); g.bezierCurveTo(48, 84, 80, 84, 80, 62); g.closePath(); pen(g, '#8c5433', 5); oval(g, 64, 62, 17, 8, '#6a237c', 4); oval(g, 58, 58, 7, 6, '#ffe58a', 3);
    poly(g, [[24, 14], [104, 14], [120, 42], [8, 42]], '#7a2e90');
    poly(g, [[45, 16], [63, 16], [62, 40], [36, 40]], '#fff0d0', 0); poly(g, [[82, 16], [95, 16], [104, 40], [86, 40]], '#fff0d0', 0);
    poly(g, [[24, 14], [104, 14], [120, 42], [8, 42]], null);
    g.beginPath(); g.moveTo(8, 42); for (let i = 0; i < 4; i++) g.arc(22 + i * 28, 42, 14, Math.PI, 0, true); g.closePath(); pen(g, '#a44bb8', 5);
  },
  chairs(g, { box, pen, poly, oval, INK }) {
    g.lineCap = 'round';
    const rod = (a, b, c, d, w, color) => { g.beginPath(); g.moveTo(a, b); g.lineTo(c, d); g.lineWidth = w + 8; g.strokeStyle = INK; g.stroke(); g.lineWidth = w; g.strokeStyle = color; g.stroke(); };
    rod(46, 38, 52, 118, 5, '#e6c08a');
    g.beginPath(); g.moveTo(6, 56); g.bezierCurveTo(8, -4, 86, -8, 98, 42); g.quadraticCurveTo(82, 36, 75, 48); g.quadraticCurveTo(62, 40, 52, 52); g.quadraticCurveTo(42, 42, 29, 57); g.quadraticCurveTo(20, 48, 6, 56); pen(g, '#ef5f4f');
    g.beginPath(); g.moveTo(29, 57); g.quadraticCurveTo(26, 22, 48, 9); g.quadraticCurveTo(76, 18, 75, 48); g.quadraticCurveTo(62, 40, 52, 52); g.quadraticCurveTo(42, 42, 29, 57); pen(g, '#fff6e4', 4);
    oval(g, 48, 9, 5, 5, '#ffd257', 4);
    // a beach chair with a striped seat
    rod(70, 104, 62, 119, 5, '#c58c54'); rod(106, 104, 116, 119, 5, '#c58c54');
    poly(g, [[96, 62], [119, 60], [110, 104], [88, 104]], '#31a9b0'); poly(g, [[60, 94], [108, 94], [112, 108], [58, 108]], '#31a9b0');
    rod(68, 85, 94, 85, 6, '#e6c08a'); poly(g, [[103, 65], [110, 64], [102, 101], [96, 101]], '#fff6e4', 0);
  },
  truck(g, { box, oval, poly, shine, INK }) {
    // a little yellow van, a wedge of cheese on its roof
    g.beginPath(); g.roundRect(8, 40, 112, 66, [38, 14, 12, 14]); g.fillStyle = '#ffd04a'; g.fill(); g.lineWidth = 6; g.strokeStyle = INK; g.stroke();
    box(g, 18, 50, 28, 28, [18, 6, 6, 6], '#bfe7f2', 5); box(g, 54, 50, 56, 28, 6, '#8a5433', 5); box(g, 50, 44, 64, 11, 4, '#fff6e4', 4);
    oval(g, 68, 71, 9, 7, '#fffdf0', 3); oval(g, 90, 71, 9, 7, '#f4a72f', 3);
    g.fillStyle = '#fff6e4'; g.fillRect(12, 87, 104, 8);
    for (const x of [33, 94]) { oval(g, x, 106, 15, 15, '#55433f'); oval(g, x, 106, 5, 5, '#e8ddd0', 0); }
    oval(g, 13, 88, 4, 6, '#fff7c2', 3);
    poly(g, [[50, 36], [98, 36], [98, 13]], '#ffe07a', 5); oval(g, 85, 29, 5, 4, '#e8ad2f', 0); oval(g, 70, 33, 3, 2.5, '#e8ad2f', 0); shine(g, 62, 98, 14, 2, 0);
  },
  net(g, t) {
    const { pen, oval, INK } = t; g.lineCap = 'round';
    g.beginPath(); g.moveTo(62, 56); g.lineTo(115, 12); g.lineWidth = 16; g.strokeStyle = INK; g.stroke(); g.lineWidth = 8; g.strokeStyle = '#c58c54'; g.stroke();
    g.beginPath(); g.moveTo(10, 58); g.bezierCurveTo(14, 104, 30, 122, 48, 120); g.bezierCurveTo(70, 118, 82, 92, 86, 58); g.closePath(); pen(g, '#d5f1f4');
    g.save(); g.clip(); g.strokeStyle = '#6fb7c4'; g.lineWidth = 3;
    for (let x = -60; x < 130; x += 17) { g.beginPath(); g.moveTo(x, 50); g.lineTo(x + 70, 125); g.moveTo(x + 70, 50); g.lineTo(x, 125); g.stroke(); }
    g.restore();
    g.save(); g.translate(48, 84); g.scale(0.52, 0.52); g.translate(-66, -68); shrimp(g, t, '#f7a3a0', '#d9716f', '#ee6f6a'); eye(g, t, 98, 74); g.restore();
    oval(g, 48, 58, 38, 14, null, 14); g.beginPath(); g.ellipse(48, 58, 38, 14, 0, 0, Math.PI * 2); g.lineWidth = 6; g.strokeStyle = '#ffb53c'; g.stroke();
  },
  castle(g, { box, poly, oval, pen, face, INK }) {
    // a capybara of sand with a castle's battlements and a flag
    g.beginPath(); g.moveTo(64, 30); g.lineTo(64, 6); g.lineWidth = 6; g.strokeStyle = INK; g.stroke(); poly(g, [[66, 6], [92, 13], [66, 21]], '#ef5f4f', 5);
    for (const x of [10, 96]) { box(g, x, 68, 22, 48, 4, '#e9c47c', 5); poly(g, [[x - 4, 70], [x + 11, 46], [x + 26, 70]], '#d29f55', 5); }
    for (const x of [33, 86]) oval(g, x, 40, 10, 11, '#d9ab62', 5);
    for (const x of [40, 58, 76]) box(g, x, 26, 12, 16, 2, '#f7dc9a', 5);
    box(g, 28, 36, 72, 66, 24, '#f7dc9a');
    face(g, 64, 57, 0.95); box(g, 43, 66, 42, 32, 14, '#e9c47c', 5); oval(g, 55, 76, 3, 3, INK, 0); oval(g, 73, 76, 3, 3, INK, 0);
    g.beginPath(); g.moveTo(64, 80); g.lineTo(64, 87); g.moveTo(55, 89); g.quadraticCurveTo(64, 84, 73, 89); g.lineWidth = 4; g.stroke();
    box(g, 20, 100, 88, 20, 7, '#e9c47c');
    for (const x of [44, 64, 84]) oval(g, x, 110, 5, 5, '#ffaea2', 3);
  },
  jaguar(g, { oval, pen, INK }) {
    for (const [x, r] of [[27, -0.4], [101, 0.4]]) { oval(g, x, 34, 17, 17, '#4d3937', 6, r); oval(g, x, 35, 8, 8, '#e0968f', 0); }
    g.beginPath(); g.moveTo(64, 24); g.bezierCurveTo(100, 24, 108, 46, 112, 72); g.bezierCurveTo(124, 98, 96, 116, 64, 116); g.bezierCurveTo(32, 116, 4, 98, 16, 72); g.bezierCurveTo(20, 46, 28, 24, 64, 24); pen(g, '#4d3937');
    g.strokeStyle = '#221519'; g.lineWidth = 5; g.lineCap = 'round';
    for (const [x, y, a] of [[49, 39, 0.8], [66, 33, 2.2], [82, 41, 3.8], [26, 82, 5], [103, 80, 1.6]]) { g.beginPath(); g.arc(x, y, 6, a, a + 4.4); g.stroke(); }
    for (const x of [42, 86]) { oval(g, x, 64, 13, 14, '#d5df52', 5); oval(g, x, 65, 6, 9, INK, 0); oval(g, x + 3, 60, 3, 3, '#fff', 0); }
    oval(g, 52, 92, 17, 14, '#bd9e88', 0); oval(g, 76, 92, 17, 14, '#bd9e88', 0);
    g.beginPath(); g.moveTo(52, 78); g.quadraticCurveTo(64, 74, 76, 78); g.quadraticCurveTo(72, 90, 64, 90); g.quadraticCurveTo(56, 90, 52, 78); pen(g, '#ec918c', 4);
    g.beginPath(); g.moveTo(52, 98); g.quadraticCurveTo(58, 104, 64, 96); g.quadraticCurveTo(70, 104, 76, 98); g.lineWidth = 4; g.strokeStyle = INK; g.stroke();
  },
};
