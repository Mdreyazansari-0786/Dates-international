// Shared motion values for the storefront. Animations are plain CSS (see the end of index.css):
// no JavaScript animation library is loaded.
//
// Curves come from the design-engineering easing table, not invented:
//   strong ease-out     cubic-bezier(0.23, 1, 0.32, 1)   entrances, reveals  (CSS token --ease-luxe)
//   strong ease-in-out  cubic-bezier(0.77, 0, 0.175, 1)  on-screen movement  (CSS token --ease-move)
export const EASE_OUT = 'cubic-bezier(0.23, 1, 0.32, 1)';
export const EASE_IN_OUT = 'cubic-bezier(0.77, 0, 0.175, 1)';

export { reducedMotion, finePointer } from './prefs';
