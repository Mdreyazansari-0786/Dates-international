// Motion preferences, kept apart from lib/motion.ts so components that only need these checks do not load GSAP.

/** prefers-reduced-motion: fewer and gentler animations (keep fades, drop movement). */
export const reducedMotion = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Pointer-following effects only on devices with a real hover-capable pointer (touch fires false hovers). */
export const finePointer = () => typeof window !== 'undefined' && window.matchMedia('(hover: hover) and (pointer: fine)').matches;
