#!/usr/bin/env node
import { parseArgs } from 'node:util';
import {
  contrast,
  convert,
  FORMATS,
  GAMUTS,
  inSrgbGamut,
  palette,
  parse,
  SCHEMES,
  scale,
} from '../src/index.js';
import { showsColor, swatch } from '../src/swatch.js';

const HELP = `Usage:
  bboy-color-toolkit convert <color> [--to hex|rgb|hsl|oklch]
  bboy-color-toolkit palette <color> [--type <type>] [--steps <n>] [--to <format>]
  bboy-color-toolkit contrast <foreground> <background> [--level AA|AAA] [--large]

Colors are hex, rgb(), hsl(), oklch() or CSS names. Quote them in the shell.

  --to <format>      Print one format (convert default: all; palette default: hex)
  --type <type>      complementary, analogous, triadic, tetradic or scale (default)
  --steps <2-100>    Number of steps in a scale (default 10)
  --gamut <method>   For OKLCH colors outside sRGB: reduce (default), clip or reject
  --level <AA|AAA>   Exit with 1 when the contrast is below this level
  --large            Judge --level by the large-text threshold
  -h, --help         Show this help

Exit codes: 0 success, 1 contrast below --level, 2 usage error or invalid color`;

/** @typedef {import('../src/index.js').Color} Color */

/** @param {string} message @param {number} code */
function stop(message, code) {
  console.error(message);
  process.exitCode = code;
}

/**
 * @template {string} T
 * @param {string} option
 * @param {string} value
 * @param {readonly T[]} allowed
 * @returns {T}
 */
function choose(option, value, allowed) {
  const found = allowed.find((item) => item === value);
  if (!found) throw new Error(`--${option} must be one of: ${allowed.join(', ')}`);
  return found;
}

/** @param {Color} color @param {string} line */
function print(color, line) {
  console.log(showsColor(process.stdout, process.env) ? `${swatch(color)} ${line}` : line);
}

/** @param {Color[]} colors @param {string} gamut */
function warnOutsideSrgb(colors, gamut) {
  if (colors.every((color) => inSrgbGamut(color))) return;
  const how = gamut === 'clip' ? 'clipped to fit' : 'shown with less chroma';
  console.error(`Note: outside sRGB, ${how} except in oklch()`);
}

/** Options that each command understands, besides --help. @type {Map<string, string[]>} */
const COMMANDS = new Map([
  ['convert', ['to', 'gamut']],
  ['palette', ['to', 'gamut', 'type', 'steps']],
  ['contrast', ['gamut', 'level', 'large']],
]);

function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      to: { type: 'string' },
      type: { type: 'string' },
      steps: { type: 'string' },
      gamut: { type: 'string' },
      level: { type: 'string' },
      large: { type: 'boolean' },
      help: { type: 'boolean', short: 'h' },
    },
  });
  if (values.help) return console.log(HELP);
  const [command = '', first, second, ...extra] = positionals;
  const allowed = COMMANDS.get(command);
  const wantsTwo = command === 'contrast';
  if (!allowed || !first || wantsTwo !== (second !== undefined) || extra.length > 0) {
    return stop(HELP, 2);
  }
  const unknown = Object.keys(values).find((option) => !allowed.includes(option));
  if (unknown) throw new Error(`--${unknown} does not apply to ${command}`);

  const gamut = choose('gamut', values.gamut ?? 'reduce', GAMUTS);
  const color = parse(first);

  if (command === 'contrast') {
    const level = values.level && choose('level', values.level.toUpperCase(), ['AA', 'AAA']);
    if (values.large && !level) throw new Error('--large needs --level');
    const background = parse(second ?? '');
    const result = contrast(color, background, { gamut });
    warnOutsideSrgb([color, background], gamut);
    // Truncated, not rounded, so that 4.499 is never shown as a passing 4.50.
    console.log(`Contrast ${(Math.floor(result.ratio * 100) / 100).toFixed(2)}:1`);
    const word = (/** @type {boolean} */ passed) => (passed ? 'pass' : 'fail');
    for (const size of /** @type {const} */ (['normal', 'large'])) {
      const { AA, AAA } = result[size];
      console.log(`${size.padEnd(6)} text  AA ${word(AA)}  AAA ${word(AAA)}`);
    }
    if (level && !result[values.large ? 'large' : 'normal'][level]) process.exitCode = 1;
    return;
  }

  const format = values.to === undefined ? undefined : choose('to', values.to, FORMATS);
  if (command === 'convert') {
    // Convert everything first, so that --gamut reject prints nothing.
    const lines = (format ? [format] : FORMATS).map((name) => convert(color, name, { gamut }));
    if (format !== 'oklch') warnOutsideSrgb([color], gamut);
    for (const line of lines) print(color, line);
    return;
  }

  const type = choose('type', values.type ?? 'scale', [...SCHEMES, 'scale']);
  if (values.steps !== undefined && type !== 'scale') throw new Error('--steps needs --type scale');
  if (values.steps !== undefined && !/^\d{1,3}$/.test(values.steps)) {
    throw new Error('--steps must be a whole number');
  }
  const colors = type === 'scale' ? scale(color, Number(values.steps ?? 10)) : palette(color, type);
  const lines = colors.map((item) => convert(item, format ?? 'hex', { gamut }));
  colors.forEach((item, i) => {
    print(item, lines[i] ?? '');
  });
}

try {
  main();
} catch (error) {
  stop(`Error: ${error instanceof Error ? error.message : String(error)}`, 2);
}
