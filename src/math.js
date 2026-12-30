/**
 * Color space arithmetic. Matrices are the ones published in CSS Color Module Level 4, section 18
 * (https://www.w3.org/TR/css-color-4/#color-conversion-code). All channels are fractions, where
 * 0 to 1 is the sRGB gamut, and hues are degrees.
 *
 * @typedef {[number, number, number]} Triple
 * @typedef {[Triple, Triple, Triple]} Matrix
 */

/** @type {Matrix} */
const LINEAR_SRGB_TO_XYZ = [
  [506752 / 1228815, 87881 / 245763, 12673 / 70218],
  [87098 / 409605, 175762 / 245763, 12673 / 175545],
  [7918 / 409605, 87881 / 737289, 1001167 / 1053270],
];
/** @type {Matrix} */
const XYZ_TO_LINEAR_SRGB = [
  [12831 / 3959, -329 / 214, -1974 / 3959],
  [-851781 / 878810, 1648619 / 878810, 36519 / 878810],
  [705 / 12673, -2585 / 12673, 705 / 667],
];
/** @type {Matrix} */
const XYZ_TO_LMS = [
  [0.819022437996703, 0.3619062600528904, -0.1288737815209879],
  [0.0329836539323885, 0.9292868615863434, 0.0361446663506424],
  [0.0481771893596242, 0.2642395317527308, 0.6335478284694309],
];
/** @type {Matrix} */
const LMS_TO_OKLAB = [
  [0.210454268309314, 0.7936177747023054, -0.0040720430116193],
  [1.9779985324311684, -2.4285922420485799, 0.450593709617411],
  [0.0259040424655478, 0.7827717124575296, -0.8086757549230774],
];
/** @type {Matrix} */
const OKLAB_TO_LMS = [
  [1, 0.3963377773761749, 0.2158037573099136],
  [1, -0.1055613458156586, -0.0638541728258133],
  [1, -0.0894841775298119, -1.2914855480194092],
];
/** @type {Matrix} */
const LMS_TO_XYZ = [
  [1.2268798758459243, -0.5578149944602171, 0.2813910456659647],
  [-0.0405757452148008, 1.112286803280317, -0.0717110580655164],
  [-0.0763729366746601, -0.4214933324022432, 1.5869240198367816],
];

/** @param {Matrix} m @param {Triple} v @returns {Triple} */
function multiply(m, [x, y, z]) {
  const row = (/** @type {Triple} */ [a, b, c]) => a * x + b * y + c * z;
  return [row(m[0]), row(m[1]), row(m[2])];
}

/** Undoes the sRGB transfer curve. @param {number} value */
export function toLinear(value) {
  const size = Math.abs(value);
  return size <= 0.04045 ? value / 12.92 : Math.sign(value) * ((size + 0.055) / 1.055) ** 2.4;
}

/** Applies the sRGB transfer curve. @param {number} value */
function fromLinear(value) {
  const size = Math.abs(value);
  return size <= 0.0031308 ? value * 12.92 : Math.sign(value) * (1.055 * size ** (1 / 2.4) - 0.055);
}

/** @param {number} degrees a hue, brought into the range 0 (inclusive) to 360 (exclusive) */
export function wrapHue(degrees) {
  const hue = degrees % 360;
  const positive = hue < 0 ? hue + 360 : hue;
  // Adding 360 to a tiny negative number rounds to 360; adding 0 turns -0 into 0.
  return positive === 360 ? 0 : positive + 0;
}

/** @param {Triple} rgb @returns {Triple} */
export function rgbToOklch([r, g, b]) {
  const lms = multiply(
    XYZ_TO_LMS,
    multiply(LINEAR_SRGB_TO_XYZ, [toLinear(r), toLinear(g), toLinear(b)]),
  );
  const [lightness, a, bAxis] = multiply(LMS_TO_OKLAB, [
    Math.cbrt(lms[0]),
    Math.cbrt(lms[1]),
    Math.cbrt(lms[2]),
  ]);
  const chroma = Math.hypot(a, bAxis);
  // Grays have no hue; what is left here is rounding noise. The threshold is the specification's.
  if (chroma <= 0.000004) return [lightness, 0, 0];
  return [lightness, chroma, wrapHue((Math.atan2(bAxis, a) * 180) / Math.PI)];
}

/** @param {Triple} oklch @returns {Triple} channels outside 0 to 1 are outside the sRGB gamut */
export function oklchToRgb([lightness, chroma, hue]) {
  const angle = (hue * Math.PI) / 180;
  const lms = multiply(OKLAB_TO_LMS, [
    lightness,
    chroma * Math.cos(angle),
    chroma * Math.sin(angle),
  ]);
  const [r, g, b] = multiply(
    XYZ_TO_LINEAR_SRGB,
    multiply(LMS_TO_XYZ, [lms[0] ** 3, lms[1] ** 3, lms[2] ** 3]),
  );
  return [fromLinear(r), fromLinear(g), fromLinear(b)];
}

/** @param {Triple} hsl hue in degrees, then saturation and lightness as fractions @returns {Triple} */
export function hslToRgb([hue, saturation, lightness]) {
  const chroma = (1 - Math.abs(2 * lightness - 1)) * saturation;
  const channel = (/** @type {number} */ offset) => {
    // Distance around the color wheel, in sixths, from this channel's peak.
    const sixth = wrapHue(hue + offset) / 60;
    const height = Math.min(1, Math.max(0, Math.abs(sixth - 3) - 1));
    return lightness + chroma * (height - 0.5);
  };
  return [channel(0), channel(240), channel(120)];
}

/** @param {Triple} rgb channels within 0 to 1 @returns {Triple} */
export function rgbToHsl([r, g, b]) {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const range = max - min;
  const lightness = (max + min) / 2;
  if (range < 1e-9) return [0, 0, lightness];
  const saturation = range / (1 - Math.abs(2 * lightness - 1));
  let sixth = (r - g) / range + 4;
  if (max === r) sixth = (g - b) / range;
  else if (max === g) sixth = (b - r) / range + 2;
  return [wrapHue(sixth * 60), saturation, lightness];
}
