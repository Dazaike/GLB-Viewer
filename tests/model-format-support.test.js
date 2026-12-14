import test from 'node:test';
import assert from 'node:assert/strict';
import { detectModelFormat, isSupportedModelFile } from '../src/core/ModelFormatSupport.js';

test('recognizes supported model formats case-insensitively', () => {
  assert.equal(detectModelFormat('scene.glb'), 'glb');
  assert.equal(detectModelFormat('scene.GLTF'), 'gltf');
  assert.equal(detectModelFormat('scene.obj'), 'obj');
  assert.equal(detectModelFormat('mesh.STL'), 'stl');
});

test('does not mistake companion resources or unsupported formats for root models', () => {
  for (const file of ['materials.mtl', 'texture.png', 'buffer.bin', 'model.fbx', 'model.usdz', 'no-extension']) {
    assert.equal(detectModelFormat(file), null);
    assert.equal(isSupportedModelFile(file), false);
  }
  assert.equal(isSupportedModelFile('model.obj'), true);
});
