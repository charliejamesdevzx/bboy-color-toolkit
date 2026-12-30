import { oklchToRgb, rgbToHsl, rgbToOklch, toLinear, wrapHue } from './math.js';
import { parse } from './parse.js';

export { NAMED_COLORS } from './names.js';
export { ColorError, MAX_LENGTH, parse } from './parse.js';

/**
 * @typedef {import('./math.js').Triple} Triple
 * @typedef {import('./parse.js').Color} Color
 * @typedef {'reduce' | 'clip' | 'reject'} Gamut
 *   What to do with an OKLCH color that sRGB cannot show. `reduce` lowers chroma until it fits,
 *   keeping lightness and hue. `clip` cuts each RGB channel off at its limit. `reject` throws.
 * @typedef {'hex' | 'rgb' | 'hsl' | 'oklch'} Format
 * @typedef {'complementary' | 'analogous' | 'triadic' | 'tetradic'} Scheme
 */

/** @type {readonly Format[]} */
export const FORMATS = ['hex', 'rgb', 'hsl', 'oklch'];
/** @type {readonly Gamut[]} */
export const GAMUTS = ['reduce', 'clip', 'reject'];

/** Hue offsets, in OKLCH degrees, of each palette. @type {ReadonlyMap<Scheme, readonly number[]>} */
const OFFSETS = new Map([
  ['complementary', [0, 180]],
  ['analogous', [-30, 0, 30]],
  ['triadic', [0, 120, 240]],
  ['tetradic', [0, 90, 180, 270]],
]);
/** @type {readonly Scheme[]} */
export const SCHEMES = [...OFFSETS.keys()];

export const MAX_SCALE_STEPS = 100;
const SCALE_LIGHTEST = 0.97;
const SCALE_DARKEST = 0.25;

/**
 * How far past 0 or 1 a channel may stray and still count as inside sRGB: an eighth of an 8-bit
 * step, enough to absorb the rounding in a printed oklch() value.
 */
const TOLERANCE = 1 / 255 / 8;

/** @param {Triple} rgb @param {number} [tolerance] */
const fits = (rgb, tolerance = 0) =>
  rgb.every((channel) => channel >= -tolerance && channel <= 1 + tolerance);

/** @param {Triple} rgb @returns {Triple} */
const clip = ([r, g, b]) => {
  const limit = (/** @type {number} */ channel) => Math.min(1, Math.max(0, channel));
  return [limit(r), limit(g), limit(b)];
};

/** @param {string | Color} color @returns {Color} */
const resolve = (color) => (typeof color === 'string' ? parse(color) : color);

/** Whether sRGB can show the color without changing it. @param {string | Color} color */
export function inSrgbGamut(color) {
  const { space, coords } = resolve(color);
  return space === 'srgb' || fits(oklchToRgb(coords), TOLERANCE);
}

/**
 * @param {string | Color} color
 * @param {{ gamut?: Gamut }} [options]
 * @returns {Triple} red, green and blue, each from 0 to 1
 */
export function toRgb(color, { gamut = 'reduce' } = {}) {
  if (!GAMUTS.includes(gamut)) throw new RangeError(`Gamut must be one of: ${GAMUTS.join(', ')}`);
  const { space, coords } = resolve(color);
  if (space === 'srgb') return clip(coords);
  const rgb = oklchToRgb(coords);
  if (gamut === 'clip' || fits(rgb, TOLERANCE)) return clip(rgb);
  if (gamut === 'reject') throw new RangeError('Color is outside the sRGB gamut');

  const [lightness, chroma, hue] = coords;
  let inside = 0;
  let outside = chroma;
  // Halving 40 times narrows any accepted chroma to about 1e-12, far below an 8-bit step.
  for (let i = 0; i < 40; i++) {
    const middle = (inside + outside) / 2;
    if (fits(oklchToRgb([lightness, middle, hue]))) inside = middle;
    else outside = middle;
  }
  return clip(oklchToRgb([lightness, inside, hue]));
}

/** @param {string | Color} color @returns {Triple} lightness (0 to 1), chroma, hue in degrees */
export function toOklch(color) {
  const { space, coords } = resolve(color);
  return space === 'oklch' ? coords : rgbToOklch(coords);
}

/** @param {number} value @param {number} places */
const round = (value, places) => Number(value.toFixed(places)) + 0;

/** @param {number} value a fraction */
const toByte = (value) => Math.round(value * 255);

/**
 * Writes a color as CSS. Alpha appears only when the color is not opaque.
 * @param {string | Color} color
 * @param {Format} format
 * @param {{ gamut?: Gamut }} [options] ignored for `oklch`, which needs no gamut mapping
 * @returns {string}
 */
export function convert(color, format, options) {
  if (!FORMATS.includes(format)) {
    throw new RangeError(`Format must be one of: ${FORMATS.join(', ')}`);
  }
  const source = resolve(color);
  const suffix = source.alpha < 1 ? ` / ${round(source.alpha, 3)}` : '';
  if (format === 'oklch') {
    const [lightness, chroma, hue] = toOklch(source);
    const degrees = wrapHue(round(hue, 3));
    return `oklch(${round(lightness * 100, 3)}% ${round(chroma, 5)} ${degrees}${suffix})`;
  }
  const rgb = toRgb(source, options);
  if (format === 'hsl') {
    const [hue, saturation, lightness] = rgbToHsl(rgb);
    const degrees = wrapHue(round(hue, 2));
    return `hsl(${degrees} ${round(saturation * 100, 2)}% ${round(lightness * 100, 2)}%${suffix})`;
  }
  const bytes = rgb.map(toByte);
  if (format === 'rgb') return `rgb(${bytes.join(' ')}${suffix})`;
  if (source.alpha < 1) bytes.push(toByte(source.alpha));
  return `#${bytes.map((byte) => byte.toString(16).padStart(2, '0')).join('')}`;
}

/**
 * Rotates the hue in OKLCH, so every color keeps the same perceived lightness. Results can lie
 * outside sRGB; they are mapped into it when converted.
 * @param {string | Color} color
 * @param {Scheme} scheme
 * @returns {Color[]}
 */
export function palette(color, scheme) {
  const offsets = OFFSETS.get(scheme);
  if (!offsets) throw new RangeError(`Palette must be one of: ${SCHEMES.join(', ')}`);
  const source = resolve(color);
  const [lightness, chroma, hue] = toOklch(source);
  return offsets.map((offset) => ({
    space: 'oklch',
    coords: [lightness, chroma, wrapHue(hue + offset)],
    alpha: source.alpha,
  }));
}

/**
 * A light-to-dark scale with the color's hue and chroma, and evenly spaced OKLCH lightness from
 * 97% to 25%. The input color itself is not usually one of the steps.
 * @param {string | Color} color
 * @param {number} [steps]
 * @returns {Color[]}
 */
export function scale(color, steps = 10) {
  if (!Number.isInteger(steps) || steps < 2 || steps > MAX_SCALE_STEPS) {
    throw new RangeError(`Steps must be a whole number from 2 to ${MAX_SCALE_STEPS}`);
  }
  const source = resolve(color);
  const [, chroma, hue] = toOklch(source);
  const gap = (SCALE_LIGHTEST - SCALE_DARKEST) / (steps - 1);
  return Array.from({ length: steps }, (_, i) => ({
    space: 'oklch',
    coords: [SCALE_LIGHTEST - gap * i, chroma, hue],
    alpha: source.alpha,
  }));
}

/** @param {readonly number[]} bytes red, green and blue from 0 to 255 */
function luminance([r = 0, g = 0, b = 0]) {
  return 0.2126 * toLinear(r / 255) + 0.7152 * toLinear(g / 255) + 0.0722 * toLinear(b / 255);
}

/**
 * WCAG 2.x contrast between two colors as displayed, in 8-bit sRGB. A translucent foreground is
 * blended onto the background first; the background must be opaque.
 * @param {string | Color} foreground
 * @param {string | Color} background
 * @param {{ gamut?: Gamut }} [options]
 */
export function contrast(foreground, background, options) {
  const front = resolve(foreground);
  const back = resolve(background);
  if (back.alpha < 1) {
    throw new RangeError(
      'The background must be opaque, or its contrast depends on what is behind',
    );
  }
  const behind = toRgb(back, options);
  const blended = toRgb(front, options).map(
    (channel, i) => channel * front.alpha + (behind[i] ?? 0) * (1 - front.alpha),
  );
  const a = luminance(blended.map(toByte));
  const b = luminance(behind.map(toByte));
  const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  // Thresholds from WCAG 2.2 success criteria 1.4.3 and 1.4.6. The ratio is never rounded first.
  return {
    ratio,
    normal: { AA: ratio >= 4.5, AAA: ratio >= 7 },
    large: { AA: ratio >= 3, AAA: ratio >= 4.5 },
  };
}
