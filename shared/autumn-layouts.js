// Where the farm stands: back garden and front. Found by scripts/arrange.mjs and
// checked with the same solo practice player as the original farm.
// Room numbers are permanent: append only.
export const AUTUMN_LAYOUTS = [
  [ // Back garden: vines, pinhões and the first pizza kitchen, with three groups of seats.
    {},
    { vine1: [2.4, -6], vine2: [-5.8, -15.9], press: [-2, -4.8], araucaria1: [7.4, -14.1], araucaria2: [-0.8, -16.3], pot: [6.7, -6.7], dough: [2.9, -11.3], dairy: [-2.3, -11.7], tomatoes: [-7.3, -7.1], benchA: [-7.1, -11.5], tableB: [4.7, -17.1, 4.7, -14.8], tubC: [7.6, -10.5, 7.6, -8.2], tableC: [-3.4, -8.2, -1, -8.2] },
    { vine1: [6.8, -10.7], vine2: [-7.6, -8.4], press: [5.9, -7], araucaria1: [3.7, -17.1], araucaria2: [1.1, -16.8], pot: [1.9, -12.4], dough: [-4.5, -18.5], dairy: [-3.7, -14.5], tomatoes: [-8.3, -12.1], benchA: [-2.5, -10.3], tableB: [1.1, -7.2, 1.1, -5.3], tubC: [6.2, -13.9, 8.9, -13.9], tableC: [-3.9, -6.6, -1.4, -6.6] },
    { vine1: [3.4, -10], vine2: [-4.1, -17], press: [4.1, -6.3], araucaria1: [6.4, -13.5], araucaria2: [-5.2, -6.7], pot: [8.3, -6.3], dough: [-8.2, -14.5], dairy: [-8.3, -10.5], tomatoes: [-0.8, -6.8], benchA: [-3.3, -10.6], tableB: [2.7, -13.7, 0, -13.7], tubC: [7.6, -9.8, 4.9, -9.8], tableC: [-4.1, -13.8, -6.7, -13.8] },
    { vine1: [2.3, -9.7], vine2: [-2.1, -17.5], press: [2, -6], araucaria1: [-6.8, -7.9], araucaria2: [6.9, -5.7], pot: [-2, -10.5], dough: [2.2, -18.4], dairy: [2.3, -13.9], tomatoes: [-6.2, -13.3], benchA: [-2.6, -6.7], tableB: [6, -9.3, 6, -7.1], tubC: [-1.9, -13.7, -4.5, -13.7], tableC: [-6.7, -16.7, -4.1, -16.7] },
    { vine1: [-1.1, -5.9], vine2: [-5.1, -6.6], press: [3.2, -6.1], araucaria1: [8.5, -5.5], araucaria2: [8.5, -14.2], pot: [8.4, -10.4], dough: [-1.4, -16.5], dairy: [-6.6, -14.6], tomatoes: [-0.9, -10.2], benchA: [-5.9, -10.5], tableB: [-2.5, -13.5, -2.5, -11.6], tubC: [3.3, -12.8, 3.3, -10.4], tableC: [3, -16.6, 0.3, -16.6] },
    { vine1: [5.5, -10], vine2: [7.6, -15.9], press: [5.9, -6.1], araucaria1: [2.1, -14.9], araucaria2: [-8.6, -11], pot: [1.5, -5.9], dough: [-2.7, -8.3], dairy: [-2.9, -12.5], tomatoes: [-7.3, -17], benchA: [-7.2, -6.7], tableB: [-2.6, -17.1, -5.4, -17.1], tubC: [1.2, -9.1, 3.7, -9.1], tableC: [6, -12.9, 6, -14.8] },
    { vine1: [6.1, -8.9], vine2: [-7.4, -14.4], press: [2.3, -6.1], araucaria1: [5, -18.6], araucaria2: [-3.2, -12.4], pot: [5.5, -12.6], dough: [-2.9, -16.2], dairy: [-2.6, -8.2], tomatoes: [-7.4, -10.6], benchA: [-8.1, -6.6], tableB: [1.7, -9.2, 4.3, -9.2], tubC: [1.7, -15.1, -0.8, -15.1], tableC: [6.7, -15.6, 4.3, -15.6] },
    { vine1: [1.9, -10.3], vine2: [7.4, -5.4], press: [2.7, -6.6], araucaria1: [6.2, -16.1], araucaria2: [-7.8, -16.3], pot: [6.8, -12.3], dough: [1.8, -14.5], dairy: [-4.3, -11.3], tomatoes: [-2, -4.9], benchA: [-8.2, -6.7], tableB: [-2.9, -7.9, -5.4, -7.9], tubC: [7.5, -8.9, 7.5, -11], tableC: [-3.5, -16.9, -3.5, -14.7] },
    { vine1: [8.5, -9.7], vine2: [3.9, -5.2], press: [8.3, -6], araucaria1: [-1.7, -5.2], araucaria2: [-0.5, -13.8], pot: [-0.5, -9.6], dough: [3.6, -16.2], dairy: [3.8, -12.2], tomatoes: [-4.9, -13.8], benchA: [-5, -8.9], tableB: [7.4, -15.4, 7.4, -13.3], tubC: [3.3, -8.8, 3.3, -6.5], tableC: [-5.3, -5.7, -2.9, -5.7] },
    { vine1: [1.8, -10.1], vine2: [-6.5, -16.2], press: [1.3, -6], araucaria1: [2.3, -18.4], araucaria2: [-0.3, -15.9], pot: [4.2, -14.2], dough: [5.7, -7.1], dairy: [-2.8, -9.4], tomatoes: [-8.1, -10.8], benchA: [-7.2, -6.5], tableB: [-2.8, -5.9, -0.1, -5.9], tubC: [-4.1, -12.9, -4.1, -10.8], tableC: [5.5, -10.3, 8, -10.3] },
  ],
  [ // Front: the first places to sit, the later pizza ingredients and the second bench.
    {},
    { tubA: [0.7, 3.7, -2, 3.7], tubB: [6.5, 6.7, 6.5, 9.1], tableA: [-6.5, 3.9, -6.5, 6], bananas: [-2.9, 2.3], smokehouse: [-6.4, 7.8], onions: [5.8, 12.1], dairy2: [7.1, 3], benchB: [2.2, 7.2], pads: { luzes: [0.1, 11.4] } },
    { tubA: [2.5, 3.1, 5, 3.1], tubB: [-2.8, 5, 0, 5], tableA: [-7.5, 6.2, -7.5, 8.4], bananas: [2.2, 11.3], smokehouse: [-6.7, 2.6], onions: [8.2, 4.4], dairy2: [8.1, 10], benchB: [2.2, 6.7], pads: { luzes: [0.7, 11.7] } },
    { tubA: [-7.3, 6.4, -7.3, 8.7], tubB: [5.5, 4, 2.9, 4], tableA: [0.6, 2.9, 3.1, 2.9], bananas: [1.2, 6], smokehouse: [-7.3, 2.9], onions: [-5, 12], dairy2: [5.5, 8.3], benchB: [-3.1, 5.8], pads: { luzes: [0.5, 11.6] } },
    { tubA: [3.9, 5, 6.8, 5], tubB: [-7.3, 3.7, -7.3, 5.9], tableA: [-1.1, 4.3, -1.1, 6.2], bananas: [8.5, 11.2], smokehouse: [8.4, 4.1], onions: [3, 12.1], dairy2: [-6.6, 8.2], benchB: [4.8, 8.3], pads: { luzes: [0.2, 11.3] } },
    { tubA: [5.8, 3.7, 8.4, 3.7], tubB: [0.9, 3.3, 0.9, 5.6], tableA: [-5.3, 4.8, -2.9, 4.8], bananas: [7.5, 11.3], smokehouse: [-7.3, 8.3], onions: [2.6, 12.3], dairy2: [7, 7.1], benchB: [2.1, 7.9], pads: { luzes: [0.3, 11.2] } },
    { tubA: [-2.4, 4.8, -2.4, 2.7], tubB: [7.6, 5.5, 7.6, 3], tableA: [-7.5, 5.4, -7.5, 3.2], bananas: [3.9, 4.7], smokehouse: [8.3, 10.6], onions: [2.3, 12.3], dairy2: [-8, 8.7], benchB: [2.6, 8.5], pads: { luzes: [-0.3, 11.9] } },
    { tubA: [-7.6, 3.1, -7.6, 5.3], tubB: [4.5, 4.2, 1.9, 4.2], tableA: [-2.9, 4.6, -2.9, 2.6], bananas: [0.6, 2.4], smokehouse: [7.1, 7.6], onions: [5.9, 12], dairy2: [-8.2, 6.8], benchB: [2.5, 7.4], pads: { luzes: [0.3, 11.9] } },
    { tubA: [-7.6, 5.8, -7.6, 3.7], tubB: [4.3, 3.2, 4.3, 5.6], tableA: [-0.5, 4.3, -0.5, 2.3], bananas: [-4, 4.7], smokehouse: [-8.2, 9.3], onions: [2.3, 12.1], dairy2: [7.2, 7.5], benchB: [2.2, 7.3], pads: { luzes: [0, 11.7] } },
    { tubA: [-7.4, 3.4, -7.4, 5.8], tubB: [7.5, 6.6, 7.5, 4.5], tableA: [1.1, 3.2, -1.6, 3.2], bananas: [4.6, 2.4], smokehouse: [-2.8, 5.6], onions: [5.7, 12.2], dairy2: [-8, 7.3], benchB: [3.5, 8.4], pads: { luzes: [-0.3, 11.2] } },
    { tubA: [4.2, 4.2, 1.3, 4.2], tubB: [-6, 3.3, -8.9, 3.3], tableA: [-7.4, 7.1, -4.8, 7.1], bananas: [8.8, 3.7], smokehouse: [-1.9, 5], onions: [5.7, 12.1], dairy2: [2.3, 8.2], benchB: [7.1, 7.9], pads: { luzes: [0.3, 11.8] } },
  ],
];
