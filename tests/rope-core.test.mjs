// Run: node --test "tests/*.mjs"    Synthetic scenes only; checks the detector that ships in the page.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../jump-rope-counter.html', import.meta.url), 'utf8');
const js = html.slice(html.indexOf('<script>') + 8, html.lastIndexOf('</script>'));
const RopeCore = new Function(js.split('/*CORE-BEGIN*/')[1].split('/*CORE-END*/')[0] + 'return RopeCore')();
const profiles = new Function('return ' + js.match(/var PROFILES = (\[[\s\S]*?\n\]);/)[1])();
const FS = 48000;

function rng(s) { return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32; }; }
function noiseBurst(R, tau, lowCut, highCut) {
  const x = Float32Array.from({ length: tau * 8 * FS }, (_, i) => (R() * 2 - 1) * Math.exp(-i / FS / tau));
  for (const [f, hp] of [[lowCut, 1], [lowCut, 1], [highCut, 0], [highCut, 0]]) {
    const a = Math.exp(-2 * Math.PI * f / FS); let l = 0;
    for (let i = 0; i < x.length; i++) { l = a * l + (1 - a) * x[i]; x[i] = hp ? x[i] - l : l; }
  }
  const p = x.reduce((m, v) => Math.max(m, Math.abs(v)), 0); return x.map(v => v / p);
}
function scene({ times, amp = .15, landing = 0, landingAt = .4, seconds, lo = 2000, hi = 11000, tau = .004 }) {
  const R = rng(7), o = Float32Array.from({ length: seconds * FS }, () => (R() * 2 - 1) * 8e-4);
  const add = (x, t, g) => { const s = Math.round(t * FS); for (let i = 0; i < x.length && s + i < o.length; i++) o[s + i] += x[i] * g; };
  times.forEach((t, i) => {
    add(noiseBurst(R, tau, lo, hi), t, amp * (.7 + .6 * R()));
    if (landing) { const T = (times[i + 1] ?? t + .4) - t; add(noiseBurst(R, .03, 50, 180), t + landingAt * T, amp * landing); add(noiseBurst(R, .004, 1500, 6000), t + landingAt * T, amp * .3 * landing); }
  });
  return o;
}
function beats(n, T, jitter = .03, t = 1.5) { const R = rng(3), a = []; for (let i = 0; i < n; i++) { a.push(t); t += T * (1 + (R() * 2 - 1) * jitter); } return a; }
function run(id, x, sens = 5) { const c = new RopeCore(FS, { ...profiles.find(p => p.id === id), sens }); c.process(x); return c; }

for (const [name, T] of [['slow', .8], ['normal', .42], ['fast', .25], ['double-under speed', .165]])
  test('counts every jump: ' + name, () => assert.equal(run('jumprope', scene({ times: beats(40, T), seconds: 40 * T + 4 })).total, 40));
test('quiet rope', () => assert.equal(run('jumprope', scene({ times: beats(40, .42), amp: .02, seconds: 21 })).total, 40));
test('loud landing between beats is not a second jump', () => {
  for (const landingAt of [.35, .47]) assert.equal(run('jumprope', scene({ times: beats(40, .42), landing: 2, landingAt, seconds: 21 })).total, 40);
});
test('stop and restart keeps counting', () => assert.equal(run('jumprope', scene({ times: [...beats(20, .42), ...beats(20, .42, .03, 14)], seconds: 26 })).total, 40));
test('irregular bangs, steady noise and silence count nothing', () => {
  const times = [1.5, 2.3, 2.6, 4.4, 5.9, 6.2, 8.1, 8.9, 11.2];
  assert.equal(run('jumprope', scene({ times, seconds: 13 })).total, 0);
  assert.equal(run('jumprope', scene({ times: [], seconds: 10 })).total, 0);
  assert.equal(run('jumprope', new Float32Array(FS * 5)).total, 0);
});
test('dull regular knocking is not a rope', () => assert.equal(run('jumprope', scene({ times: beats(20, .4), lo: 80, hi: 350, tau: .02, seconds: 11 })).total, 0));
test('claps are counted one by one without a rhythm', () => assert.equal(run('clapping', scene({ times: [1.5, 1.8, 1.95, 2.9, 4, 4.13, 4.26, 6], lo: 700, hi: 5000, seconds: 8 })).total, 8));
test('sit-ups: slow thuds', () => assert.equal(run('situp', scene({ times: beats(8, 3), lo: 60, hi: 300, tau: .03, seconds: 28 })).total, 8));
