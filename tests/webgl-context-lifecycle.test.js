import test from 'node:test';
import assert from 'node:assert/strict';
import { WebGLContextLifecycle } from '../src/core/WebGLContextLifecycle.js';

class FakeCanvas {
  constructor() { this.listeners = new Map(); }
  addEventListener(name, callback) {
    const set = this.listeners.get(name) || new Set();
    set.add(callback);
    this.listeners.set(name, set);
  }
  removeEventListener(name, callback) { this.listeners.get(name)?.delete(callback); }
  dispatch(name, event = {}) {
    for (const callback of [...(this.listeners.get(name) || [])]) callback(event);
  }
}

test('context loss is prevented and reported once until restoration', () => {
  const canvas = new FakeCanvas();
  const events = [];
  const lifecycle = new WebGLContextLifecycle({
    canvas,
    onLost: () => events.push('lost'),
    onRestored: () => events.push('restored')
  });
  let prevented = 0;
  canvas.dispatch('webglcontextlost', { preventDefault() { prevented++; } });
  canvas.dispatch('webglcontextlost', { preventDefault() { prevented++; } });
  assert.equal(prevented, 1);
  assert.equal(lifecycle.lost, true);
  assert.deepEqual(events, ['lost']);

  canvas.dispatch('webglcontextrestored');
  assert.equal(lifecycle.lost, false);
  assert.deepEqual(events, ['lost', 'restored']);
  lifecycle.dispose();
});

test('restoration without a prior loss is ignored and dispose removes listeners', () => {
  const canvas = new FakeCanvas();
  let restored = 0;
  const lifecycle = new WebGLContextLifecycle({ canvas, onRestored: () => restored++ });
  canvas.dispatch('webglcontextrestored');
  assert.equal(restored, 0);
  lifecycle.dispose();
  canvas.dispatch('webglcontextlost', { preventDefault() {} });
  canvas.dispatch('webglcontextrestored');
  assert.equal(restored, 0);
  assert.equal(lifecycle.disposed, true);
});

test('requires an event target with listener methods', () => {
  assert.throws(() => new WebGLContextLifecycle(), /canvas-like event target/);
});
