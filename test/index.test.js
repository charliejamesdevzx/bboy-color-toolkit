import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  ColorError,
  contrast,
  convert,
  inSrgbGamut,
  NAMED_COLORS,
  palette,
  parse,
  SCHEMES,
  scale,
  toOklch,
  toRgb,
} from '../src/index.js';
import { showsColor, swatch } from '../src/swatch.js';

/** @param {readonly number[]} actual @param {readonly number[]} expected @param {number} within */
function close(actual, expected, within) {
  assert.equal(actual.length, expected.length);
  actual.forEach((value, i) => {
    assert.ok(Math.abs(value - (expected[i] ?? Number.NaN)) <= within, `${actual} != ${expected}`);
  });
}

/** A spread of 8-bit colors that includes black, white, grays and every gamut corner. */
function* sampleHex() {
  const levels = [0, 1, 2, 9, 10, 11, 51, 90, 127, 128, 200, 254, 255];
  const hex = (/** @type {number} */ n) => n.toString(16).padStart(2, '0');
  for (const r of levels) {
    for (const g of levels) for (const b of levels) yield `#${hex(r)}${hex(g)}${hex(b)}`;
  }
}

test('matches the OKLCH reference values of the Web Platform Tests', () => {
  // css/css-color/oklch-001.html to oklch-007.html
  assert.equal(convert('green', 'oklch'), 'oklch(51.975% 0.17686 142.495)');
  assert.equal(convert('white', 'oklch'), 'oklch(100% 0 0)');
  assert.equal(convert('black', 'oklch'), 'oklch(0% 0 0)');
  close(toRgb('oklch(50% 0.2 0)'), [0.70492, 0.02351, 0.37073], 1e-5);
  close(toRgb('oklch(50% 0.2 270)'), [0.23056, 0.3173, 0.82628], 1e-5);
  close(toRgb('oklch(80% 0.15 160)'), [0.32022, 0.85805, 0.61147], 1e-5);
  close(toRgb('oklch(55% 0.15 345)'), [0.67293, 0.27791, 0.5228], 1e-5);
});

test('converts well-known colors', () => {
  const expected = [
    // name, hex, rgb, hsl
    ['red', '#ff0000', 'rgb(255 0 0)', 'hsl(0 100% 50%)'],
    ['lime', '#00ff00', 'rgb(0 255 0)', 'hsl(120 100% 50%)'],
    ['blue', '#0000ff', 'rgb(0 0 255)', 'hsl(240 100% 50%)'],
    ['fuchsia', '#ff00ff', 'rgb(255 0 255)', 'hsl(300 100% 50%)'],
    ['RebeccaPurple', '#663399', 'rgb(102 51 153)', 'hsl(270 50% 40%)'],
    ['white', '#ffffff', 'rgb(255 255 255)', 'hsl(0 0% 100%)'],
    ['transparent', '#00000000', 'rgb(0 0 0 / 0)', 'hsl(0 0% 0% / 0)'],
  ];
  for (const [name = '', hex, rgb, hsl] of expected) {
    assert.equal(convert(name, 'hex'), hex);
    assert.equal(convert(name, 'rgb'), rgb);
    assert.equal(convert(name, 'hsl'), hsl);
  }
  assert.equal(NAMED_COLORS.size, 148);
});

test('every written format reads back as the same 8-bit color', () => {
  for (const hex of sampleHex()) {
    for (const format of /** @type {const} */ (['rgb', 'hsl', 'oklch'])) {
      const text = convert(hex, format);
      assert.equal(convert(text, 'hex', { gamut: 'reject' }), hex, text);
    }
  }
  for (let alpha = 0; alpha < 255; alpha++) {
    const hex = `#336699${alpha.toString(16).padStart(2, '0')}`;
    for (const format of /** @type {const} */ (['rgb', 'hsl', 'oklch'])) {
      assert.equal(convert(convert(hex, format), 'hex'), hex);
    }
  }
});

test('reads equivalent spellings', () => {
  const groups = {
    '#ff8000': ['#FF8000', ' #ff8000\n', 'rgb(255,128,0)'],
    '#aabbccdd': ['#abcd', '#AABBCCDD'],
    '#ff000080': [
      'rgb(255 0 0 / 50%)',
      'rgb(255 0 0/.5)',
      'rgba(255, 0, 0, 0.5)',
      'rgb(100%,0%,0%,50%)',
      'RGBA( 100%\t0 none / 5e-1 )',
      'hsl(0 100% 50% / 0.5)',
      'hsla(360, 100%, 50%, 0.5)',
      'hsl(-1turn 100 50 / 50%)',
    ],
    '#00ffff': [
      'hsl(180 100% 50%)',
      'hsl(180deg,100%,50%)',
      'hsl(200grad 100% 50%)',
      'hsl(0.5turn 100% 50%)',
      'hsl(3.14159265rad 100% 50%)',
      'hsl(-180 100% 50%)',
      'aqua',
    ],
  };
  for (const [hex, spellings] of Object.entries(groups)) {
    for (const text of spellings) assert.equal(convert(text, 'hex'), hex, text);
  }
  assert.deepEqual(parse('oklch(50% 50% 90)'), parse('oklch(0.5 0.2 0.25turn / 1)'));
});

test('rejects anything else', () => {
  const invalid = [
    '',
    '   ',
    '#',
    '#12',
    '#12345',
    '#1234567',
    '#ggg',
    '# fff',
    'fff',
    'notacolor',
    '__proto__',
    'constructor',
    'currentcolor',
    'blac\u212a', // Kelvin sign, which lower-cases to "k"
    'rgb(1 2 3',
    'rgb (1 2 3)',
    'rgb(1 2)',
    'rgb(1 2 3 4)',
    'rgb(1,2)',
    'rgb(1,2,3,)',
    'rgb(1,2,3,4,5)',
    'rgb(1,2 3)',
    'rgb(1,2,3 / 0.5)',
    'rgb(1 2 3 /)',
    'rgb(1 2 3 / 0.5 / 0.5)',
    'rgb(1%, 2, 3)',
    'rgb(none, 0, 0)',
    'rgb(256 0 0)',
    'rgb(-1 0 0)',
    'rgb(1deg 0 0)',
    'rgb(1. 0 0)',
    'rgb(0x10 0 0)',
    'rgb(NaN 0 0)',
    'rgb(1 2 3 / 1.1)',
    'rgb(1 2 3) red',
    'hsl(0, 50, 50)',
    'hsl(50% 50% 50%)',
    'hsl(0 101% 50%)',
    'hsl(1e999 50% 50%)',
    'oklch(50 0.1 20)',
    'oklch(0.5 -0.1 20)',
    'oklch(0.5, 0.1, 20)',
    'oklch(0.5 1e999 20)',
    'lab(50% 0 0)',
  ];
  for (const text of invalid) assert.throws(() => parse(text), ColorError, `accepted ${text}`);
  assert.throws(() => parse(`rgb(${'('.repeat(1_000_000)}`), ColorError);
  // @ts-expect-error deliberately the wrong type
  assert.throws(() => parse(null), TypeError);
});

test('colors outside sRGB follow the chosen gamut method', () => {
  const p3Green = 'oklch(84.883% 0.36853 145.645)'; // display-p3 0 1 0, from oklch-008.html
  assert.equal(inSrgbGamut(p3Green), false);
  assert.equal(inSrgbGamut('oklch(62.796% 0.25768 29.234)'), true); // red, rounded
  assert.throws(() => toRgb(p3Green, { gamut: 'reject' }), RangeError);

  const reduced = toRgb(p3Green);
  assert.ok(reduced.every((channel) => channel >= 0 && channel <= 1));
  const [lightness, chroma, hue] = toOklch({ space: 'srgb', coords: reduced, alpha: 1 });
  close([lightness, hue / 100], [0.84883, 1.45645], 1e-4);
  assert.ok(chroma < 0.36853);
  // It must be the most chroma that fits: slightly more no longer does.
  assert.equal(inSrgbGamut(`oklch(84.883% ${(chroma + 0.002).toFixed(5)} 145.645)`), false);

  // Clipping keeps the channels that were in range, and moves the hue.
  const clipped = toRgb(p3Green, { gamut: 'clip' });
  assert.equal(clipped[0], 0);
  assert.equal(clipped[1], 1);
  assert.equal(convert('oklch(100% 0.4 30)', 'hex'), '#ffffff');
  assert.equal(convert('oklch(0% 0.4 30)', 'hex'), '#000000');
  // @ts-expect-error deliberately an unknown method
  assert.throws(() => toRgb('red', { gamut: 'x' }), RangeError);
});

test('palettes rotate hue and keep lightness, chroma and alpha', () => {
  const hues = { complementary: [100, 280], analogous: [70, 100, 130] };
  assert.deepEqual(
    palette('oklch(60% 0.1 100)', 'complementary').map((color) => color.coords[2]),
    hues.complementary,
  );
  assert.deepEqual(
    palette('oklch(60% 0.1 100)', 'analogous').map((color) => color.coords[2]),
    hues.analogous,
  );
  assert.deepEqual(
    palette('oklch(60% 0.1 300)', 'triadic').map((color) => color.coords[2]),
    [300, 60, 180],
  );
  assert.deepEqual(
    palette('oklch(60% 0.1 300 / 0.5)', 'tetradic').map((color) => color.coords[2]),
    [300, 30, 120, 210],
  );
  for (const scheme of SCHEMES) {
    for (const color of palette('#3366cc80', scheme)) {
      assert.equal(color.alpha, 128 / 255);
      close(color.coords.slice(0, 2), toOklch('#3366cc').slice(0, 2), 1e-12);
    }
  }
  assert.ok(palette('#808080', 'triadic').every((color) => convert(color, 'hex') === '#808080'));
  // @ts-expect-error deliberately an unknown scheme
  assert.throws(() => palette('red', 'constructor'), RangeError);
});

test('scales run evenly from light to dark, also after gamut mapping', () => {
  for (const base of ['#3366cc', 'yellow', 'gray', 'black', 'red']) {
    const colors = scale(base, 9);
    assert.equal(colors.length, 9);
    const shown = colors.map((color) => toOklch(convert(color, 'hex'))[0]);
    shown.forEach((lightness, i) => {
      close([lightness], [0.97 - 0.09 * i], 0.003);
    });
  }
  for (const steps of [0, 1, 1.5, 101, Number.NaN]) {
    assert.throws(() => scale('red', steps), RangeError);
  }
});

test('matches published WCAG contrast ratios', () => {
  assert.equal(contrast('black', 'white').ratio, 21);
  assert.equal(contrast('#abc', '#abc').ratio, 1);
  // Values shown by the WebAIM contrast checker, which truncates to two decimals.
  const published = /** @type {const} */ ([
    ['#777777', 4.47],
    ['#767676', 4.54],
    ['#949494', 3.03],
    ['#0000ff', 8.59],
    ['#ff0000', 3.99],
  ]);
  for (const [color, ratio] of published) {
    assert.equal(Math.floor(contrast(color, 'white').ratio * 100) / 100, ratio, color);
    assert.equal(contrast('white', color).ratio, contrast(color, 'white').ratio);
  }
  assert.deepEqual(contrast('#777', '#fff').normal, { AA: false, AAA: false });
  assert.deepEqual(contrast('#777', '#fff').large, { AA: true, AAA: false });
  assert.deepEqual(contrast('#767676', '#fff').normal, { AA: true, AAA: false });
});

test('blends a translucent foreground and refuses a translucent background', () => {
  assert.equal(contrast('rgb(0 0 0 / 50%)', 'white').ratio, contrast('#808080', 'white').ratio);
  assert.equal(contrast('transparent', 'white').ratio, 1);
  assert.throws(() => contrast('black', '#ffffff80'), RangeError);
});

test('swatches need a terminal and respect NO_COLOR', () => {
  assert.equal(showsColor({ isTTY: true }, {}), true);
  assert.equal(showsColor({ isTTY: true }, { NO_COLOR: '' }), true);
  assert.equal(showsColor({ isTTY: true }, { NO_COLOR: '1' }), false);
  assert.equal(showsColor({ isTTY: true }, { TERM: 'dumb' }), false);
  assert.equal(showsColor({}, {}), false);
  assert.equal(swatch(parse('#0a141e')), '\u001b[48;2;10;20;30m  \u001b[0m');
});
