import { hslToRgb, wrapHue } from './math.js';
import { NAMED_COLORS } from './names.js';

/** Longest color text accepted. */
export const MAX_LENGTH = 200;

/**
 * @typedef {import('./math.js').Triple} Triple
 * @typedef {{ space: 'srgb' | 'oklch', coords: Triple, alpha: number }} Color
 *   `srgb` coords are red, green and blue as fractions. `oklch` coords are lightness (0 to 1),
 *   chroma and hue in degrees. OKLCH is kept as written because it can lie outside sRGB.
 * @typedef {{ value: number, unit: string }} Component
 */

/** Text that is not a color this library accepts. */
export class ColorError extends Error {
  /** @param {string} text @param {string} reason */
  constructor(text, reason) {
    super(`Invalid color ${JSON.stringify(text.slice(0, 60))}: ${reason}`);
    this.name = 'ColorError';
    this.reason = reason;
  }
}

const HEX = /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/;
const CALL = /^(rgba?|hsla?|oklch)\(([^()]*)\)$/;
const COMPONENT = /^([+-]?(?:\d+(?:\.\d+)?|\.\d+)(?:e[+-]?\d{1,3})?)(%|deg|grad|rad|turn)?$/;
const SPACE = /[ \t\n\r\f]+/;
/** Degrees in one of each angle unit. A bare number is degrees. */
const ANGLES = new Map([
  ['', 1],
  ['deg', 1],
  ['grad', 0.9],
  ['rad', 180 / Math.PI],
  ['turn', 360],
]);

/** @param {string} hex digits without the hash @returns {Color} */
function fromHex(hex) {
  const pairs =
    hex.length < 6 ? Array.from(hex, (digit) => digit + digit) : (hex.match(/../g) ?? []);
  const [r = 0, g = 0, b = 0, alpha = 1] = pairs.map((pair) => Number.parseInt(pair, 16) / 255);
  return { space: 'srgb', coords: [r, g, b], alpha };
}

/**
 * Reads a CSS color: hex, rgb(), hsl(), oklch() or a named color.
 * @param {string} text
 * @returns {Color}
 */
export function parse(text) {
  if (typeof text !== 'string') throw new TypeError('A color must be a string');
  /** @param {string} reason @returns {never} */
  const fail = (reason) => {
    throw new ColorError(text, reason);
  };
  if (text.length > MAX_LENGTH) fail(`longer than ${MAX_LENGTH} characters`);
  // Checked before lower-casing, which would turn the Kelvin sign into an ordinary "k".
  if (/[^ -~\t\n\r\f]/.test(text)) fail('contains characters that no color uses');

  const source = text.split(SPACE).filter(Boolean).join(' ').toLowerCase();
  if (source === '') fail('empty');
  if (source.startsWith('#')) {
    if (!HEX.test(source)) fail('hex colors need 3, 4, 6 or 8 hexadecimal digits');
    return fromHex(source.slice(1));
  }
  if (source === 'transparent') return { space: 'srgb', coords: [0, 0, 0], alpha: 0 };
  const named = NAMED_COLORS.get(source);
  if (named) return fromHex(named.slice(1));

  const call = CALL.exec(source);
  if (!call) return fail('not a hex color, rgb(), hsl(), oklch() or CSS color name');
  const [, name = '', body = ''] = call;
  const legacy = body.includes(',');

  /** @type {string[]} */
  let parts;
  if (legacy) {
    if (name === 'oklch') fail('oklch() does not allow commas');
    if (body.includes('/')) fail('commas and "/" cannot be mixed');
    parts = body.split(',').map((part) => part.trim());
  } else {
    const [channels = '', alpha, ...rest] = body.split('/');
    if (rest.length > 0) fail('more than one "/"');
    parts = channels.split(' ').filter(Boolean);
    if (parts.length !== 3) fail(`${name}() needs three components, then optionally "/ alpha"`);
    if (alpha !== undefined) parts.push(alpha.trim());
  }
  if (parts.length !== 3 && parts.length !== 4) fail(`${name}() needs three or four components`);

  /** @param {string | undefined} part @returns {Component} */
  const read = (part = '') => {
    // CSS treats a missing component ("none") as zero when it converts a color.
    if (part === 'none' && !legacy) return { value: 0, unit: 'none' };
    const match = COMPONENT.exec(part);
    if (!match) return fail(`${JSON.stringify(part)} is not a number, percentage or angle`);
    return { value: Number(match[1]), unit: match[2] ?? '' };
  };
  /**
   * @param {Component} component
   * @param {string} label
   * @param {{ number: number, percent: number, max?: number }} scale what 1 and 100% stand for
   */
  const amount = ({ value, unit }, label, { number, percent, max = 1 }) => {
    if (!['', '%', 'none'].includes(unit)) fail(`${label} cannot be an angle`);
    const result = unit === '%' ? (value / 100) * percent : value * number;
    if (!(result >= 0 && result <= max)) fail(`${label} is out of range`);
    return result + 0;
  };
  /** @param {Component} component */
  const angle = ({ value, unit }) => {
    if (unit === '%') fail('hue cannot be a percentage');
    const degrees = value * (ANGLES.get(unit) ?? 0);
    if (!Number.isFinite(degrees)) fail('hue is out of range');
    return wrapHue(degrees);
  };

  const [first, second, third] = [read(parts[0]), read(parts[1]), read(parts[2])];
  const alpha = parts.length === 4 ? amount(read(parts[3]), 'alpha', { number: 1, percent: 1 }) : 1;

  if (name === 'oklch') {
    const lightness = amount(first, 'lightness', { number: 1, percent: 1 });
    const chroma = amount(second, 'chroma', { number: 1, percent: 0.4 });
    return { space: 'oklch', coords: [lightness, chroma, angle(third)], alpha };
  }
  if (name.startsWith('hsl')) {
    if (legacy && (second.unit !== '%' || third.unit !== '%')) {
      fail('saturation and lightness need "%" in the comma syntax');
    }
    const scale = { number: 0.01, percent: 1 };
    const saturation = amount(second, 'saturation', scale);
    const lightness = amount(third, 'lightness', scale);
    return { space: 'srgb', coords: hslToRgb([angle(first), saturation, lightness]), alpha };
  }
  if (legacy && (first.unit !== second.unit || second.unit !== third.unit)) {
    fail('numbers and percentages cannot be mixed in the comma syntax');
  }
  const scale = { number: 1 / 255, percent: 1 };
  return {
    space: 'srgb',
    coords: [
      amount(first, 'red', scale),
      amount(second, 'green', scale),
      amount(third, 'blue', scale),
    ],
    alpha,
  };
}
