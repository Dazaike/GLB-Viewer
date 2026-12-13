import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { loadKhronosValidator, validateGltfAsset } from '../src/core/GltfValidation.js';

const packageAvailable = existsSync(new URL('../gltf-validator/gltf_validator.dart.js', import.meta.url));

function makeGlb(json) {
  const jsonBytes = Buffer.from(JSON.stringify(json), 'utf8');
  const paddedLength = Math.ceil(jsonBytes.length / 4) * 4;
  const totalLength = 12 + 8 + paddedLength;
  const bytes = Buffer.alloc(totalLength, 0x20);
  bytes.writeUInt32LE(0x46546c67, 0);
  bytes.writeUInt32LE(2, 4);
  bytes.writeUInt32LE(totalLength, 8);
  bytes.writeUInt32LE(paddedLength, 12);
  bytes.writeUInt32LE(0x4e4f534a, 16);
  jsonBytes.copy(bytes, 20);
  return new Uint8Array(bytes);
}

test('official Khronos validator package is staged for offline runtime use', { skip: !packageAvailable }, async () => {
  const validator = await loadKhronosValidator();
  assert.equal(typeof validator.version(), 'string');
  assert.equal(validator.version(), '2.0.0-dev.3.10');
  assert.ok(Array.isArray(validator.supportedExtensions()));
});

test('Khronos Validator accepts a valid minimal glTF JSON asset', { skip: !packageAvailable }, async () => {
  const asset = new TextEncoder().encode(JSON.stringify({ asset: { version: '2.0', generator: 'GLB Viewer tests' } }));
  const report = await validateGltfAsset(asset, { uri: 'valid.gltf', format: 'gltf' });
  assert.equal(report.issues.numErrors, 0);
  assert.equal(report.validatorVersion, '2.0.0-dev.3.10');
});

test('Khronos Validator reports invalid glTF metadata with structured issue details', { skip: !packageAvailable }, async () => {
  const asset = new TextEncoder().encode(JSON.stringify({ asset: { version: '1.0' } }));
  const report = await validateGltfAsset(asset, { uri: 'invalid.gltf', format: 'gltf' });
  assert.ok(report.issues.numErrors > 0);
  assert.ok(report.issues.messages.some((message) => message.code && message.message));
});

test('Khronos Validator accepts a valid GLB v2 container', { skip: !packageAvailable }, async () => {
  const asset = makeGlb({ asset: { version: '2.0', generator: 'GLB Viewer tests' } });
  const report = await validateGltfAsset(asset, { uri: 'valid.glb', format: 'glb' });
  assert.equal(report.issues.numErrors, 0);
});

test('Khronos Validator resolves external glTF resources through the supplied local-file callback', { skip: !packageAvailable }, async () => {
  let requested = '';
  const asset = new TextEncoder().encode(JSON.stringify({
    asset: { version: '2.0' },
    buffers: [{ uri: 'buffer.bin', byteLength: 4 }]
  }));
  const report = await validateGltfAsset(asset, {
    uri: 'external.gltf',
    format: 'gltf',
    externalResourceFunction: async (uri) => {
      requested = uri;
      return new Uint8Array([0, 0, 0, 0]);
    }
  });
  assert.equal(requested, 'buffer.bin');
  assert.equal(report.issues.messages.some((message) => message.code === 'IO_ERROR'), false);
});
