import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const CLI = fileURLToPath(new URL('../bin/cli.js', import.meta.url));

/** @param {string[]} args */
const run = (...args) =>
  spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8', timeout: 10_000 });

test('convert prints every format, or one, without escape codes when piped', () => {
  assert.equal(
    run('convert', 'rebeccapurple').stdout,
    '#663399\nrgb(102 51 153)\nhsl(270 50% 40%)\noklch(44.027% 0.1603 303.373)\n',
  );
  assert.equal(run('convert', '#f008', '--to', 'rgb').stdout, 'rgb(255 0 0 / 0.533)\n');
});

test('convert says when a color does not fit in sRGB', () => {
  const wide = 'oklch(84.883% 0.36853 145.645)';
  const reduced = run('convert', wide, '--to', 'hex');
  assert.equal(reduced.status, 0);
  assert.match(reduced.stderr, /outside sRGB, shown with less chroma/);
  assert.match(run('convert', wide, '--gamut', 'clip').stderr, /clipped/);
  const rejected = run('convert', wide, '--gamut', 'reject');
  assert.equal(rejected.status, 2);
  assert.equal(rejected.stdout, '');
  assert.equal(run('convert', wide, '--to', 'oklch').stderr, '');
});

test('palette prints one color per line', () => {
  assert.equal(run('palette', '#3366cc', '--steps', '5').stdout.trim().split('\n').length, 5);
  const pair = run('palette', '#3366cc', '--type', 'complementary').stdout.trim().split('\n');
  assert.equal(pair.length, 2);
  assert.equal(pair[0], '#3366cc');
});

test('contrast exits with 1 only below the requested level', () => {
  const report = run('contrast', '#777', 'white');
  assert.equal(report.status, 0);
  assert.equal(
    report.stdout,
    'Contrast 4.47:1\nnormal text  AA fail  AAA fail\nlarge  text  AA pass  AAA fail\n',
  );
  assert.equal(run('contrast', '#777', 'white', '--level', 'AA').status, 1);
  assert.equal(run('contrast', '#777', 'white', '--level', 'aa', '--large').status, 0);
  assert.equal(run('contrast', '#777', 'white', '--level', 'AAA', '--large').status, 1);
  assert.equal(run('contrast', 'black', 'white', '--level', 'AAA').status, 0);
});

test('usage errors exit with 2', () => {
  const mistakes = [
    [],
    ['explode', 'red'],
    ['constructor', 'red'],
    ['convert'],
    ['convert', 'red', 'blue'],
    ['convert', 'nope'],
    ['convert', 'red', '--to', 'cmyk'],
    ['convert', 'red', '--steps', '3'],
    ['palette', 'red', '--steps', '1'],
    ['palette', 'red', '--steps', '3x'],
    ['palette', 'red', '--steps', '3', '--type', 'triadic'],
    ['contrast', 'red'],
    ['contrast', 'red', '#fff8'],
    ['contrast', 'red', 'blue', '--large'],
    ['contrast', 'red', 'blue', '--level', 'A'],
  ];
  for (const args of mistakes) assert.equal(run(...args).status, 2, args.join(' '));
  assert.equal(run('--help').status, 0);
});
