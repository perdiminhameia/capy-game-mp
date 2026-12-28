// Other ways for the beach to stand, see LAYOUTS in shared/config.js. Found by chance and chosen by hand: what tests/places-layouts.test.js asks for (room to walk
// everywhere, free marks, coins and pads, counters one can tell apart), and practice players take about as long in each combination as in the first (docs/SPEC.md).
// Rooms remember the numbers: add at the end, never change or remove one.
export const SUMMER_LAYOUTS = [
  [ // the pools with their coins, the beach chairs, and the breading table by the pier
    {},   // as in shared/summer.js
    { tideA: [-0.7, -7.9, 0.7, -5.4], tideB: [6.4, -7.7, 5, -5.2], tideC: [0.9, -12.5, 2.8, -10], chairsA: [-7, -7.1, -5.6, -5.2], chairsB: [-4.9, -12, -6.8, -10.1], breading: [6.2, -13.4] },
    { tideA: [-5.2, -7.7, -3.3, -5.2], tideB: [-3.6, -12.4, -1.7, -9.9], tideC: [2.8, -11.7, 4.2, -9.2], chairsA: [1.2, -7.2, 2.6, -5.3], chairsB: [6.9, -7.1, 5, -5.2], breading: [8, -13.4] },
    { tideA: [0.7, -7.7, 0.7, -5.2], tideB: [-0.3, -12.7, -1.7, -10.2], tideC: [-6.4, -11.8, -7.8, -9.3], chairsA: [6.8, -7.4, 4.9, -5.5], chairsB: [-5.1, -7.3, -6.5, -5.4], breading: [5.2, -12.8] },
    { tideA: [-6.5, -7.6, -5.1, -5.1], tideB: [6.5, -9.3, 6.5, -6.8], tideC: [-5.3, -12.6, -6.7, -10.1], chairsA: [0.4, -12.1, 2.3, -10.2], chairsB: [-0.2, -7.6, 1.7, -5.7], breading: [5.5, -13.5] },
    { tideA: [1.1, -7.9, 2.5, -5.4], tideB: [-5.3, -7.6, -3.4, -5.1], tideC: [-4.6, -12.6, -3.2, -10.1], chairsA: [5.4, -12.6, 4, -10.7], chairsB: [6.9, -8.7, 5.5, -6.8], breading: [0.8, -13.5] },
    { tideA: [5.3, -7.7, 3.9, -5.2], tideB: [-0.8, -7.8, 0.6, -5.3], tideC: [0.4, -12.4, 2.3, -9.9], chairsA: [-5.2, -12.4, -3.8, -10.5], chairsB: [-7, -7.5, -5.6, -5.6], breading: [6.7, -12.3] },
    { tideA: [4.8, -7.8, 6.2, -5.3], tideB: [-4, -12.4, -4, -9.9], tideC: [6.6, -12.5, 8, -10], chairsA: [-6.8, -7.6, -5.4, -5.7], chairsB: [-1.4, -7.2, -2.8, -5.3], breading: [1.3, -12.9] },
    { tideA: [1.7, -7.6, 3.6, -5.1], tideB: [5.2, -12.2, 6.6, -9.7], tideC: [-6.4, -11.6, -7.8, -9.1], chairsA: [-3.9, -7.2, -2, -5.3], chairsB: [-0.5, -12, 1.4, -10.1], breading: [8.1, -8] },
    { tideA: [-6.6, -7.6, -5.2, -5.1], tideB: [-5.2, -12.2, -3.3, -9.7], tideC: [0.9, -8.3, 2.8, -5.8], chairsA: [6.9, -8, 5.5, -6.1], chairsB: [5.7, -12.4, 4.3, -10.5], breading: [-0.1, -12.6] },
    { tideA: [-4.4, -7.6, -3, -5.1], tideB: [0.4, -12.4, -1.5, -9.9], tideC: [6.4, -11.5, 4.5, -9], chairsA: [-6.9, -12.3, -5, -10.4], chairsB: [1.3, -7.6, -0.1, -5.7], breading: [6.4, -7.3] },
    { tideA: [-4.8, -8.1, -6.7, -5.6], tideB: [6.4, -12.2, 4.5, -9.7], tideC: [0.1, -12.7, -1.3, -10.2], chairsA: [7, -7.1, 5.6, -5.2], chairsB: [1.5, -7.2, 2.9, -5.3], breading: [-5.1, -12.7] },
  ],
  [ // the coconut trees and the kitchen, and where the vendor's pad lies
    {},
    { palm1: [-7, 2.5], palm2: [-7, 5.5], palm3: [-7, -0.5], opener: [-2.7, -0.8], freezer: [-2.9, 4.3], acaiBar: [2.4, 3.4], toppings: [1.8, -0.8], skewer: [6.1, 7.4], grill: [1.2, 7.7], fryer: [6.1, -0.8], pads: { vendor: [-0.8, 2.6] } },
    { palm1: [0.9, 7.9], palm2: [-6.8, 0.6], palm3: [-6.8, 3.6], opener: [1.9, -0.4], freezer: [-2.4, -0.7], acaiBar: [-2.3, 3.9], toppings: [-6.5, 7.6], skewer: [4.9, 8.1], grill: [5.4, 4], fryer: [6.2, -0.3], pads: { vendor: [2, 2.6] } },
    { palm1: [-7, 5.1], palm2: [-7, -0.9], palm3: [-7, 2.1], opener: [-2.3, -0.6], freezer: [2.2, 0], acaiBar: [2, 7.9], toppings: [3.8, 3.9], skewer: [6.7, 8], grill: [-2.6, 3.8], fryer: [6.5, -0.5], pads: { vendor: [-0.4, 1.8] } },
    { palm1: [-6.8, 1.4], palm2: [-6.8, 7.4], palm3: [-6.8, 4.4], opener: [-2.8, 4.8], freezer: [-2.9, -0.9], acaiBar: [2.1, 2.2], toppings: [2, 6.2], skewer: [6.5, 8], grill: [6.8, 4.1], fryer: [6.2, -0.7], pads: { vendor: [-1.3, 2.4] } },
    { palm1: [-7.2, 7.2], palm2: [-7.2, 4.2], palm3: [-4.6, 4.8], opener: [0.9, 3.4], freezer: [-4.3, -0.9], acaiBar: [1.8, 7.9], toppings: [0.1, -0.6], skewer: [6.4, 7.5], grill: [6.7, 3.5], fryer: [4.9, -0.6], pads: { vendor: [-1.8, 2.3] } },
    { palm1: [2.6, -1], palm2: [-6.8, 0], palm3: [-6.8, 3], opener: [-2, -0.9], freezer: [-6.8, 6.9], acaiBar: [1.5, 7.7], toppings: [-2.7, 4.5], skewer: [6.5, 7.7], grill: [6.7, 3.4], fryer: [1.8, 2.9], pads: { vendor: [4.9, 1.1] } },
    { palm1: [-7.1, 4.8], palm2: [-4.1, 4.8], palm3: [-7.1, 7.8], opener: [-0.1, -0.5], freezer: [-6.6, -0.6], acaiBar: [6.2, 3.9], toppings: [0, 3.9], skewer: [6.6, 7.9], grill: [2.1, 7.8], fryer: [5.7, -0.4], pads: { vendor: [3.5, 1.2] } },
    { palm1: [-7, 2.1], palm2: [-7, -0.9], palm3: [-7, 5.1], opener: [-2.7, -0.8], freezer: [-1.7, 3.8], acaiBar: [3, 3.1], toppings: [0.7, 7.9], skewer: [6.6, 8], grill: [6.7, -0.3], fryer: [2.4, -0.9], pads: { vendor: [0, 1.4] } },
    { palm1: [-6.9, 2.7], palm2: [-6.9, -0.3], palm3: [-6.9, 5.7], opener: [-2.7, -0.8], freezer: [2.4, 3.6], acaiBar: [-2.5, 3.5], toppings: [2.5, -0.4], skewer: [4.7, 7.6], grill: [0.4, 7.7], fryer: [6.8, 2.3], pads: { vendor: [6.5, -1.1] } },
    { palm1: [-6.7, 1], palm2: [-6.7, 4], palm3: [-6.7, 7], opener: [2.4, -0.8], freezer: [2.1, 3.1], acaiBar: [1.3, 7.6], toppings: [-2.7, 3.4], skewer: [6.4, 7.3], grill: [6.8, 3.2], fryer: [6.8, -0.7], pads: { vendor: [-4.6, -1] } },
    { palm1: [-6.1, 6.1], palm2: [-6.1, 3.1], palm3: [-6.7, -0.2], opener: [-2.5, -0.7], freezer: [0.8, 7.6], acaiBar: [-1, 3.5], toppings: [6.3, -0.5], skewer: [5.6, 7.9], grill: [6.3, 3.6], fryer: [1.9, -0.5], pads: { vendor: [2.6, 2.1] } },
    { palm1: [-3.4, 4.8], palm2: [-6.4, 7.8], palm3: [-6.4, 4.8], opener: [0.9, -0.7], freezer: [1.5, 8], acaiBar: [1.7, 3.4], toppings: [-4.1, -0.7], skewer: [6.4, 7.6], grill: [6.8, 3.7], fryer: [6.3, -0.4], pads: { vendor: [3.6, -1] } },
    { palm1: [-6.7, 1.6], palm2: [-6.7, 7.6], palm3: [-6.7, 4.6], opener: [2.1, -0.6], freezer: [-2.3, -0.8], acaiBar: [-2.3, 3.9], toppings: [2.2, 3.3], skewer: [5.9, 6.6], grill: [1.3, 7.5], fryer: [6.7, -0.4], pads: { vendor: [4.3, 1.4] } },
    { palm1: [-7.1, 1.3], palm2: [-4, 4.7], palm3: [-7, 4.7], opener: [0.6, 7.6], freezer: [-3.2, -0.7], acaiBar: [1.2, 3.6], toppings: [1.7, -0.8], skewer: [5.8, 8.1], grill: [5.9, 4.2], fryer: [6.4, -0.1], pads: { vendor: [-6.6, -1.2] } },
    { palm1: [-6.9, -0.8], palm2: [-6.9, 7.3], palm3: [-6.9, 2.2], opener: [-2.3, -0.9], freezer: [-2.9, 3.7], acaiBar: [2.7, 3.6], toppings: [6.6, -0.8], skewer: [5.8, 7.5], grill: [1.5, 7.9], fryer: [2.3, -0.8], pads: { vendor: [5.5, 2.7] } },
  ],
];
