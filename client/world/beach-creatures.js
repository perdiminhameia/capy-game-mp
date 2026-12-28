// The animals of the beach. Placeholders for now: each name borrows a model of the spring.
import { guest, helper, GUEST_TOP, HELPER_TOP } from './animals.js';

// name -> () => geometry, built like those in animals.js (same rig, faces +z, feet on y = 0)
export const BEACH_CREATURES = {
  sloth: () => guest('bear'), anteater: () => guest('fox'), wolf: () => guest('fox'), toucan: () => guest('duck'), coati: () => guest('cat'), turtle: () => guest('frog'),
  macaw: () => helper('otter'), tamarin: () => helper('monkey'), dog: () => helper('tanuki'),
  vendor: () => guest('panda'),
};
// Where a towel, a bubble or a stack rests, as GUEST_TOP and HELPER_TOP.
export const BEACH_TOP = {
  sloth: GUEST_TOP.bear, anteater: GUEST_TOP.fox, wolf: GUEST_TOP.fox, toucan: GUEST_TOP.duck, coati: GUEST_TOP.cat, turtle: GUEST_TOP.frog,
  macaw: HELPER_TOP.otter, tamarin: HELPER_TOP.monkey, dog: HELPER_TOP.tanuki, vendor: GUEST_TOP.panda,
};
