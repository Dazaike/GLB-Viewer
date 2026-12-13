import test from 'node:test';
import assert from 'node:assert/strict';
import { EnvironmentManager } from '../src/core/EnvironmentManager.js';

function createHarness({ failHDR = false } = {}) {
  const state = { targets: [], sources: [], rooms: [], generators: [], failHDR };
  class Texture {
    constructor(kind) { this.kind = kind; this.disposed = false; state.sources.push(this); }
    dispose() { this.disposed = true; }
  }
  class RoomEnvironment {
    constructor() { this.disposed = false; state.rooms.push(this); }
    dispose() { this.disposed = true; }
  }
  class RGBELoader {
    parse(bytes) {
      assert.ok(bytes instanceof ArrayBuffer);
      return new Texture('hdr');
    }
  }
  class PMREMGenerator {
    constructor() { this.disposed = false; state.generators.push(this); }
    fromScene(room) { return this.makeTarget('room', room); }
    fromEquirectangular(texture) {
      if (state.failHDR) throw new Error('bad HDR data');
      return this.makeTarget('hdr', texture);
    }
    makeTarget(kind, source) {
      const target = { kind, source, texture: { kind }, disposed: false, dispose() { this.disposed = true; } };
      state.targets.push(target);
      return target;
    }
    dispose() { this.disposed = true; }
  }
  const defaultBackground = { color: 'dark' };
  const scene = { environment: null, background: defaultBackground };
  const manager = new EnvironmentManager({
    THREE: { PMREMGenerator, EquirectangularReflectionMapping: 303 },
    renderer: {}, scene, RoomEnvironment, RGBELoader
  });
  return { manager, scene, state, defaultBackground };
}

test('builds the procedural room environment through PMREM and disposes generator resources', () => {
  const { manager, scene, state } = createHarness();
  manager.rebuild();
  assert.equal(scene.environment.kind, 'room');
  assert.equal(manager.environmentName, 'Room');
  assert.equal(state.rooms[0].disposed, true);
  assert.equal(state.generators[0].disposed, true);
  assert.equal(state.targets[0].disposed, false);
});

test('loads HDRI for both lighting and background and preserves it for context rebuild', () => {
  const { manager, scene, state } = createHarness();
  manager.rebuild();
  const previousTarget = manager.target;
  manager.loadHDRI(new Uint8Array([1, 2, 3, 4]), 'studio.hdr');
  const firstHDRTarget = manager.target;
  const firstSource = manager.sourceTexture;
  assert.equal(manager.environmentName, 'studio.hdr');
  assert.equal(scene.environment.kind, 'hdr');
  assert.equal(scene.background, firstSource);
  assert.equal(firstSource.mapping, 303);
  assert.equal(previousTarget.disposed, true);
  manager.rebuild();
  assert.equal(manager.hdriBytes.byteLength, 4);
  assert.equal(manager.environmentName, 'studio.hdr');
  assert.equal(firstHDRTarget.disposed, true);
  assert.equal(firstSource.disposed, true);
  assert.equal(scene.background, manager.sourceTexture);
  assert.equal(state.targets.filter(target => target.kind === 'hdr').length, 2);
});

test('reset restores the procedural environment and disposes the uploaded HDR texture', () => {
  const { manager, scene, state, defaultBackground } = createHarness();
  manager.rebuild();
  manager.loadHDRI(new Uint8Array([1, 2]), 'test.hdr');
  const hdrSource = manager.sourceTexture;
  manager.reset();
  assert.equal(manager.environmentName, 'Room');
  assert.equal(manager.hdriBytes, null);
  assert.equal(scene.background, defaultBackground);
  assert.equal(scene.environment.kind, 'room');
  assert.equal(hdrSource.disposed, true);
});

test('failed HDRI replacement preserves the currently active environment', () => {
  const { manager, scene, state } = createHarness();
  manager.rebuild();
  const target = manager.target;
  const environment = scene.environment;
  state.failHDR = true;
  assert.throws(() => manager.loadHDRI(new Uint8Array([9, 9]), 'broken.hdr'), /bad HDR data/);
  assert.equal(manager.target, target);
  assert.equal(scene.environment, environment);
  assert.equal(manager.hdriBytes, null);
  assert.equal(target.disposed, false);
});

test('dispose releases the PMREM target and HDR source texture', () => {
  const { manager, scene } = createHarness();
  manager.rebuild();
  manager.loadHDRI(new Uint8Array([1]), 'custom.hdr');
  const target = manager.target;
  const source = manager.sourceTexture;
  manager.dispose();
  assert.equal(target.disposed, true);
  assert.equal(source.disposed, true);
  assert.equal(scene.environment, null);
});

test('background preference changes made during HDRI mode are restored after reset', () => {
  const { manager, scene } = createHarness();
  manager.rebuild();
  manager.loadHDRI(new Uint8Array([1]), 'studio.hdr');
  const lightBackground = { color: 'light' };
  manager.setDefaultBackground(lightBackground);
  assert.notEqual(scene.background, lightBackground);
  manager.reset();
  assert.equal(scene.background, lightBackground);
});

test('HDRI background visibility is independent from environment lighting', () => {
  const { manager, scene, defaultBackground } = createHarness();
  manager.rebuild();
  manager.loadHDRI(new Uint8Array([1, 2]), 'studio.hdr');
  const hdrSource = manager.sourceTexture;
  manager.setBackgroundVisible(false);
  assert.equal(scene.background, defaultBackground);
  assert.equal(scene.environment.kind, 'hdr');
  const lightBackground = { color: 'light' };
  manager.setDefaultBackground(lightBackground);
  assert.equal(scene.background, lightBackground);
  manager.setBackgroundVisible(true);
  assert.equal(scene.background, hdrSource);
  manager.setBackgroundVisible(false);
  assert.equal(scene.background, lightBackground);
});
