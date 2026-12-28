// 2D pictures of the beach for the atlas (sprites.js), each on a field of 128 x 128: (g, tools) => void with
// tools = { pen, oval, poly, box, shine, heart, face, INK }. Placeholders for now.
const dot = (color) => (g, { oval }) => oval(g, 64, 64, 46, 46, color);
export const BEACH_PAINT = {
  coco: dot('#6fb552'), aguaCoco: dot('#8fd070'), biscoito: dot('#f4e2b0'), picole: dot('#fff8ee'),   // goods, in guests' bubbles
  palm: dot('#4f9e4a'), tide: dot('#4cc3d9'), vendor: dot('#ffd257'), macaw: dot('#2f6fd6'), tamarin: dot('#f08a2c'), dog: dot('#d9954f'),   // pads
};
