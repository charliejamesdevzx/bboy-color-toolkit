import { toRgb } from './index.js';

/**
 * Whether to draw colors: only on a terminal, and never when NO_COLOR is set to anything but an
 * empty string (https://no-color.org).
 * @param {{ isTTY?: boolean }} stream
 * @param {Record<string, string | undefined>} env
 */
export const showsColor = (stream, env) =>
  stream.isTTY === true && !env.NO_COLOR && env.TERM !== 'dumb';

/** Two terminal cells filled with the color, ignoring alpha. @param {import('./parse.js').Color} color */
export function swatch(color) {
  const bytes = toRgb(color).map((channel) => Math.round(channel * 255));
  return `\u001b[48;2;${bytes.join(';')}m  \u001b[0m`;
}
