import assert from 'node:assert/strict';
import { fusionCamera } from '../src/lib/server/render.ts';
import { themedStyle } from '../src/lib/server/map-style.ts';

const camera = (frame, lon, lat, zoom, rot = 0) => ({ frame, lon, lat, zoom, rot });
const close = (actual, expected, epsilon = 1e-9) => assert.ok(Math.abs(actual - expected) <= epsilon, `${actual} != ${expected}`);

const identity = fusionCamera([camera(0, 115.85, -31.95, 12)], 1920, 1080).transforms[0];
assert.deepEqual(identity, { frame: 0, center: [0.5, 0.5], size: 1, angle: 0 });

const zoom = fusionCamera([camera(0, 0, 0, 10), camera(1, 0, 0, 11)], 1920, 1080).transforms[1];
assert.deepEqual(zoom.center, [0.5, 0.5]);
assert.equal(zoom.size, 2);

const east = fusionCamera([camera(0, 0, 0, 10), camera(1, 1, 0, 10)], 512, 512).transforms[1];
close(east.center[0], 0.5 - (512 * 2 ** 10 / 360) / 512);
close(east.center[1], 0.5);

const portrait = fusionCamera([camera(0, 0, 0, 4), camera(1, 0, 1, 4)], 1080, 1920).transforms[1];
assert.ok(portrait.center[1] < 0.5, 'northward camera move should move the reference plane down in Fusion coordinates');

const wrap = fusionCamera([camera(0, 179.9, 0, 2), camera(1, -179.9, 0, 2)], 1920, 1080).transforms[1];
assert.ok(Math.abs(wrap.center[0] - 0.5) < 0.01, 'antimeridian should use the shortest wrapped longitude delta');

const fixedReference = camera(12, 20, 10, 8);
const changedFirstFrame = fusionCamera([camera(0, 40, 20, 7)], 1920, 1080, fixedReference).transforms[0];
assert.notDeepEqual(changedFirstFrame.center, [0.5, 0.5], 'a bound plane reference must survive a changed first frame');
assert.equal(changedFirstFrame.size, 0.5);

const light = await themedStyle('filip-light');
const midnight = await themedStyle('midnight');
assert.deepEqual(light.sources, midnight.sources, 'themes must not change map sources');
assert.deepEqual(light.layers.map((layer) => layer.layout), midnight.layers.map((layer) => layer.layout), 'themes must not change labels or layout');
assert.notDeepEqual(light.layers.map((layer) => layer.paint), midnight.layers.map((layer) => layer.paint), 'alternate themes must change paint colors');

console.log('Fusion camera and map-theme tests passed');
