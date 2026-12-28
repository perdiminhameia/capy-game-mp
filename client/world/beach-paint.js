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
    const { oval, face, poly } = t;
    for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5; oval(g, 64 + Math.sin(a) * 38, 64 + Math.cos(a) * 38, 15, 17, '#f39a28', 4); }
    oval(g, 64, 64, 32, 32, '#69463b', 5); face(g, 64, 62, 0.75); oval(g, 64, 77, 12, 8, '#a8785d', 0);
    poly(g, [[43, 98], [64, 104], [85, 98], [75, 116], [64, 108], [53, 116]], '#4ea796', 5);
  },
  dog(g, t) {
    const { oval, face } = t; oval(g, 29, 62, 16, 29, '#b4773f', 6, 0.25); oval(g, 99, 62, 16, 29, '#b4773f', 6, -0.25);
    head(g, t, '#d99b55'); oval(g, 64, 84, 23, 16, '#f2cf9e', 0); oval(g, 64, 79, 9, 6, '#33241f', 0); oval(g, 64, 99, 8, 11, '#ee7d80', 4);
  },
};
