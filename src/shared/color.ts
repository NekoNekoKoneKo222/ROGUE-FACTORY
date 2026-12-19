import type { ColorStage } from './types.ts';

export function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

export function getColorStage(colorLevel: number, overcolor: boolean): ColorStage {
  if (overcolor) return 'OVERCOLOR';
  if (colorLevel >= 100) return 'FULL COLOR';
  if (colorLevel >= 75) return 'COLOR CHAOS';
  if (colorLevel >= 50) return 'AWAKENING';
  if (colorLevel >= 25) return 'FIRST COLOR';
  return 'MONOCHROME';
}

export interface ColorMixes {
  weaponAura: number; // glows softly around weapons starting at 12%
  weapon: number; // 25% FIRST COLOR
  ink: number; // 25% FIRST COLOR
  fighter: number; // 50% AWAKENING
  terrain: number; // 50% -> 75%
  background: number; // 75% COLOR CHAOS
  full: number; // 100% FULL COLOR
}

export function computeColorMixes(colorLevel: number): ColorMixes {
  return {
    weaponAura: smoothstep(10, 32, colorLevel) * (1 - 0.55 * smoothstep(75, 100, colorLevel)),
    weapon: smoothstep(18, 34, colorLevel),
    ink: smoothstep(20, 38, colorLevel),
    fighter: smoothstep(42, 60, colorLevel),
    terrain: smoothstep(46, 72, colorLevel),
    background: smoothstep(68, 90, colorLevel),
    full: smoothstep(94, 100, colorLevel),
  };
}

export function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  const num = Number.parseInt(full, 16);
  if (Number.isNaN(num)) return [17, 17, 19];
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

export function rgbToHex(r: number, g: number, b: number): string {
  const to = (n: number) => clamp(Math.round(n), 0, 255).toString(16).padStart(2, '0');
  return `#${to(r)}${to(g)}${to(b)}`;
}

export function lerpHex(hexA: string, hexB: string, t: number): string {
  const k = clamp(t, 0, 1);
  if (k <= 0.001) return hexA;
  if (k >= 0.999) return hexB;
  const [r1, g1, b1] = hexToRgb(hexA);
  const [r2, g2, b2] = hexToRgb(hexB);
  return rgbToHex(r1 + (r2 - r1) * k, g1 + (g2 - g1) * k, b1 + (b2 - b1) * k);
}

export function mixInkHex(hexA: string, hexB: string, ratio = 0.5): string {
  // Subtractive-ish pigment blend for authentic risograph ink mixing
  const [r1, g1, b1] = hexToRgb(hexA);
  const [r2, g2, b2] = hexToRgb(hexB);
  const t = clamp(ratio, 0, 1);
  const linR = r1 * (1 - t) + r2 * t;
  const linG = g1 * (1 - t) + g2 * t;
  const linB = b1 * (1 - t) + b2 * t;
  const mulR = (r1 * r2) / 255;
  const mulG = (g1 * g2) / 255;
  const mulB = (b1 * b2) / 255;
  return rgbToHex(linR * 0.72 + mulR * 0.28, linG * 0.72 + mulG * 0.28, linB * 0.72 + mulB * 0.28);
}

export function getHudAccent(colorLevel: number, overcolor: boolean): string {
  if (overcolor) return '#D92638';
  if (colorLevel >= 95) return '#D93829';
  if (colorLevel >= 75) return lerpHex('#1D56B8', '#D93829', (colorLevel - 75) / 20);
  if (colorLevel >= 50) return lerpHex('#14805A', '#1D56B8', (colorLevel - 50) / 25);
  if (colorLevel >= 25) return lerpHex('#111113', '#14805A', (colorLevel - 25) / 25);
  return '#111113';
}
