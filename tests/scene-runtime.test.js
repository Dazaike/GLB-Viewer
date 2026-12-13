import test from 'node:test';
import assert from 'node:assert/strict';
import { SceneStore } from '../src/core/SceneStore.js';
import { SceneRuntime } from '../src/editor/SceneRuntime.js';

class FakeNode {
  constructor(uuid) {
    this.uuid = uuid;
    this.parent = null;
    this.children = [];
  }
  add(child) {
    if (child.parent) child.parent.remove(child);
    child.parent = this;
    this.children.push(child);
  }
  remove(child) {
    const index = this.children.indexOf(child);
    if (index < 0) return;
    this.children.splice(index, 1);
    child.parent = null;
  }
  traverse(callback) {
    callback(this);
    for (const child of this.children) child.traverse(callback);
  }
}

function createRuntime() {
  const scene = new FakeNode('scene');
  const sceneStore = new SceneStore(scene);
  const disposed = [];
  const runtime = new SceneRuntime({
    scene,
    sceneStore,
    disposeResources(model) { disposed.push(model); }
  });
  return { scene, sceneStore, runtime, disposed };
}

test('replacement registers the new model before disposing the previous model', () => {
  const h = createRuntime();
  const first = new FakeNode('first');
  const firstMesh = new FakeNode('first-mesh');
  first.add(firstMesh);
  const second = new FakeNode('second');

  assert.equal(h.runtime.replaceModel(first), null);
  assert.equal(h.runtime.replaceModel(second), first);
  assert.equal(h.runtime.model, second);
  assert.equal(first.parent, null);
  assert.equal(second.parent, h.scene);
  assert.equal(h.sceneStore.getObject('first'), null);
  assert.equal(h.sceneStore.getObject('first-mesh'), null);
  assert.equal(h.sceneStore.getObject('second'), second);
  assert.deepEqual(h.disposed, [first]);
});

test('a registration collision leaves the current model and its resources intact', () => {
  const h = createRuntime();
  const current = new FakeNode('current');
  h.runtime.replaceModel(current);
  const conflicting = new FakeNode('next');
  conflicting.add(new FakeNode('current'));

  assert.throws(() => h.runtime.replaceModel(conflicting), /already registered/);
  assert.equal(h.runtime.model, current);
  assert.equal(current.parent, h.scene);
  assert.equal(conflicting.parent, null);
  assert.deepEqual(h.disposed, []);
});

test('clearModel detaches and disposes the active model exactly once', () => {
  const h = createRuntime();
  const model = new FakeNode('model');
  h.runtime.replaceModel(model);

  assert.equal(h.runtime.clearModel(), model);
  assert.equal(h.runtime.clearModel(), null);
  assert.equal(h.runtime.model, null);
  assert.equal(model.parent, null);
  assert.deepEqual(h.disposed, [model]);
});

test('dispose is idempotent and rejects later model operations', () => {
  const h = createRuntime();
  const model = new FakeNode('model');
  h.runtime.replaceModel(model);

  h.runtime.dispose();
  h.runtime.dispose();

  assert.equal(h.runtime.disposed, true);
  assert.equal(h.runtime.model, null);
  assert.equal(model.parent, null);
  assert.deepEqual(h.disposed, [model]);
  assert.throws(() => h.runtime.replaceModel(new FakeNode('later')), /disposed/);
});

test('pre-removal hook runs after candidate registration and can veto replacement', () => {
  const h = createRuntime();
  const current = new FakeNode('current');
  const candidate = new FakeNode('candidate');
  h.runtime.replaceModel(current);
  assert.throws(() => h.runtime.replaceModel(candidate, {
    beforeRemove(previous, next) {
      assert.equal(previous, current);
      assert.equal(next, candidate);
      assert.equal(h.sceneStore.getObject('candidate'), candidate);
      throw new Error('preparation failed');
    }
  }), /preparation failed/);
  assert.equal(h.runtime.model, current);
  assert.equal(current.parent, h.scene);
  assert.equal(candidate.parent, null);
  assert.deepEqual(h.disposed, []);
});

test('resource disposal failure does not make a committed replacement appear to fail', () => {
  const scene = new FakeNode('scene');
  const sceneStore = new SceneStore(scene);
  const disposalErrors = [];
  const runtime = new SceneRuntime({
    scene,
    sceneStore,
    disposeResources() { throw new Error('GPU cleanup failed'); },
    onDisposeError(error, model) { disposalErrors.push({ error, model }); }
  });
  const first = new FakeNode('first');
  const second = new FakeNode('second');
  runtime.replaceModel(first);
  assert.equal(runtime.replaceModel(second), first);
  assert.equal(runtime.model, second);
  assert.equal(first.parent, null);
  assert.equal(second.parent, scene);
  assert.equal(disposalErrors.length, 1);
  assert.match(disposalErrors[0].error.message, /GPU cleanup failed/);
  assert.equal(disposalErrors[0].model, first);
});
