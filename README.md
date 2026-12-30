# bboy-color-toolkit

Convert colors between HEX, RGB, HSL and OKLCH, build palettes, and check WCAG contrast, from the command line or JavaScript. Everything runs locally and there are no runtime dependencies.

## Install

Requires Node.js 22 or later.

```bash
npm install --global github:charliejamesdevzx/bboy-color-toolkit#v1.0.0
```

## Command line

Quote colors, because `#` and parentheses mean something to the shell.

```console
$ bboy-color-toolkit convert rebeccapurple
#663399
rgb(102 51 153)
hsl(270 50% 40%)
oklch(44.027% 0.1603 303.373)

$ bboy-color-toolkit palette '#3366cc' --steps 5
#f0f5ff
#96bbff
#497ee6
#1646aa
#001959

$ bboy-color-toolkit palette '#3366cc' --type triadic
#3366cc
#ba363d
#1b8316

$ bboy-color-toolkit contrast '#777' white --level AA
Contrast 4.47:1
normal text  AA fail  AAA fail
large  text  AA pass  AAA fail
```

`palette` makes a light-to-dark scale by default; `--type` also takes `complementary`, `analogous`, `triadic` and `tetradic`. In a terminal, each line starts with a color swatch, unless `NO_COLOR` is set.

Exit codes are `0` for success, `1` when `contrast` is below the requested `--level`, and `2` for a usage error or invalid color. The last command above exits with `1`. Add `--large` to judge the level by the large-text threshold.

## Accepted colors

- Hex with 3, 4, 6 or 8 digits
- `rgb()`, `rgba()`, `hsl()` and `hsla()`, with commas or with spaces
- `oklch()`
- The 148 CSS color names, and `transparent`

Parsing is stricter than CSS: a value out of range, such as `rgb(300 0 0)` or `oklch(50 0.1 20)`, is an error rather than being clamped. `currentcolor`, `calc()`, relative colors and other color spaces are not supported.

## Colors outside sRGB

OKLCH can describe colors that hex, RGB and HSL cannot. By default (`--gamut reduce`) such a color loses chroma, at the same lightness and hue, until it just fits. `--gamut clip` cuts off each RGB channel instead, and `--gamut reject` stops with an error. `convert` and `contrast` print a note when this happens.

```console
$ bboy-color-toolkit convert 'oklch(84.883% 0.36853 145.645)' --to hex
Note: outside sRGB, shown with less chroma except in oklch()
#00f74f
```

Palettes are computed in OKLCH and fitted in the same way, without a note.

## Library

```js
import { contrast, convert, palette, parse, scale } from 'bboy-color-toolkit';

convert('#ff000080', 'rgb'); // 'rgb(255 0 0 / 0.502)'
convert('oklch(50% 0.2 270)', 'hex', { gamut: 'reject' }); // '#3b51d3'
palette('#3366cc', 'complementary').map((color) => convert(color, 'hex')); // ['#3366cc', '#8c6500']
scale('#3366cc', 5); // five colors, light to dark
contrast('#767676', 'white').normal; // { AA: true, AAA: false }
parse('nope'); // throws ColorError
```

## Limits

- Hex and `rgb()` output is rounded to 8 bits per channel, and contrast is computed from those rounded colors.
- Contrast needs an opaque background. A translucent foreground is blended onto it first.
- The displayed ratio is cut to two decimals, not rounded, so a failing 4.499 never reads as 4.50.
- Reducing chroma is simpler than the gamut mapping in CSS Color 4, so browsers can show slightly different colors for the same out-of-range `oklch()`.
- A scale has evenly spaced lightness, so the color you start from is not usually one of its steps.
- Meeting a contrast ratio does not by itself make a page accessible.

See [SECURITY.md](SECURITY.md) to report a vulnerability and [CONTRIBUTING.md](CONTRIBUTING.md) to contribute.

## License

[MIT](LICENSE)
