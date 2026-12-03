// Shared motion setup for the storefront (GSAP is already a dependency).
//
// Curves come from the design-engineering easing table, not invented:
//   strong ease-out     cubic-bezier(0.23, 1, 0.32, 1)   entrances, reveals
//   strong ease-in-out  cubic-bezier(0.77, 0, 0.175, 1)  on-screen movement
// The CSS side uses the same curve through the existing --ease-luxe token.
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { CustomEase } from 'gsap/CustomEase';

gsap.registerPlugin(ScrollTrigger, CustomEase);

export const EASE_OUT = CustomEase.create('dates-out', '0.23,1,0.32,1');
export const EASE_IN_OUT = CustomEase.create('dates-in-out', '0.77,0,0.175,1');

export { gsap, ScrollTrigger };

/** prefers-reduced-motion: fewer and gentler animations (keep fades, drop movement). */
export const reducedMotion = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Pointer-following effects only on devices with a real hover-capable pointer (touch fires false hovers). */
export const finePointer = () => typeof window !== 'undefined' && window.matchMedia('(hover: hover) and (pointer: fine)').matches;
