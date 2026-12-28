// 2D pictures of the beach for the atlas (sprites.js), each on a field of 128 x 128: (g, tools) => void with
// tools = { pen, oval, poly, box, shine, heart, face, INK }.
const coconut = (g, { oval, shine }) => { oval(g, 64, 71, 44, 47, '#78ba4e'); shine(g, 47, 50, 8, 14, 0.5); };
const head = (g, { oval, face }, color) => { oval(g, 64, 71, 44, 43, color); face(g, 64, 67, 0.9); };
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
};
// Placeholders for now: goods in guests' bubbles, then pads (stations' models and the jaguar).
for (const [id, color] of [['tigela', '#7a4a86'], ['acai', '#5b2a6b'], ['queijo', '#ffe9a8'], ['espetinho', '#f5dc8c'], ['queijoCoalho', '#e0a24a'], ['camaraoCru', '#f7a08a'], ['empanado', '#f0cf8f'], ['camarao', '#e98a4a'],
  ['acaiBar', '#5b2a6b'], ['chairs', '#ef6b5a'], ['truck', '#ffd257'], ['net', '#f7a08a'], ['castle', '#e9c98a'], ['jaguar', '#3b3540']]) BEACH_PAINT[id] ??= (g, { oval }) => oval(g, 64, 64, 46, 46, color);
