import test from 'node:test';
import assert from 'node:assert/strict';
import { createTelemetryStore } from '../src/telemetry.js';

test('initial snapshot contains four formatted demonstration cards', () => {
  const store = createTelemetryStore();
  const snapshot = store.getSnapshot();
  assert.equal(snapshot.feed.state, 'demo');
  assert.equal(snapshot.assetId, 'turbine');
  assert.equal(snapshot.cards.length, 4);
  assert.equal(snapshot.cards[0].raw, 14200);
  assert.equal(snapshot.cards[2].raw, 94.2);
  assert.ok(snapshot.cards.every(card => card.ratio >= 0 && card.ratio <= 1));
});

test('asset selection updates subscribers and ignores unknown assets', () => {
  const store = createTelemetryStore();
  const received = [];
  const unsubscribe = store.subscribe(snapshot => received.push(snapshot.assetId));
  store.setAsset('battery');
  store.setAsset('unknown');
  unsubscribe();
  store.setAsset('turbine');
  assert.deepEqual(received, ['turbine', 'battery']);
  assert.equal(store.getSnapshot().cards[0].id, 'rpm');
});

test('simulated readings update at a bounded cadence and stop cleanly', () => {
  let sample;
  let cleared = false;
  globalThis.window = {
    setInterval(fn, ms) { assert.equal(ms, 1000); sample = fn; return 1; },
    clearInterval(id) { assert.equal(id, 1); cleared = true; }
  };
  try {
    const store = createTelemetryStore();
    store.start();
    sample();
    assert.equal(store.getSnapshot().cards[0].history.length, 7);
    store.stop();
    assert.equal(cleared, true);
  } finally {
    delete globalThis.window;
  }
});
