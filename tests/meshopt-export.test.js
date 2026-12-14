import test from 'node:test';
import assert from 'node:assert/strict';
import { compressMeshoptWriter } from '../src/core/MeshoptCompression.js';
import { MeshoptEncoder } from '../three/examples/jsm/libs/meshopt_encoder.module.js';
import { MeshoptDecoder } from '../three/examples/jsm/libs/meshopt_decoder.module.js';

function makeWriter() {
  const bytes = new Uint8Array(32);
  for (let i = 0; i < bytes.length; i++) bytes[i] = i < 24 ? 0 : i;
  return {
    json: {
      buffers: [{ byteLength: bytes.length }],
      bufferViews: [
        { buffer: 0, byteOffset: 0, byteLength: 16, byteStride: 4, target: 34962 },
        { buffer: 0, byteOffset: 16, byteLength: 8 }
      ],
      accessors: [], meshes: []
    },
    buffers: [bytes.buffer],
    byteOffset: bytes.length,
    extensionsUsed: {}, extensionsRequired: {}
  };
}

test('Meshopt writer stores compressed vertex streams in a separate GLB buffer and preserves raw views', async () => {
  const writer = makeWriter();
  const encoder = {
    ready: Promise.resolve(),
    encodeGltfBuffer(source, count, stride, mode) {
      assert.equal(count, 4);
      assert.equal(stride, 4);
      assert.equal(mode, 'ATTRIBUTES');
      return new Uint8Array([1, 2, 3, 4]);
    }
  };
  const stats = await compressMeshoptWriter(writer, encoder);
  assert.equal(stats.compressedViews, 1);
  assert.equal(writer.extensionsRequired.EXT_meshopt_compression, true);
  assert.equal(writer.json.buffers.length, 2);
  assert.equal(writer.json.bufferViews[0].buffer, 1);
  assert.equal(writer.json.bufferViews[0].extensions.EXT_meshopt_compression.byteLength, 4);
  assert.equal(writer.json.bufferViews[0].extensions.EXT_meshopt_compression.count, 4);
  assert.equal(writer.json.bufferViews[1].buffer, 0);
  assert.equal(writer.json.bufferViews[1].byteOffset % 4, 0);
  assert.equal(writer.buffers.length, 1);
  assert.equal(writer.buffers[0].byteLength, stats.outputBytes);
});

test('Meshopt encoder output round-trips through the bundled Three.js decoder', async () => {
  await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready]);
  const source = new Uint8Array(256);
  for (let i = 0; i < source.length; i++) source[i] = (i % 16) * 3;
  const encoded = MeshoptEncoder.encodeGltfBuffer(source, 64, 4, 'ATTRIBUTES');
  const decoded = new Uint8Array(source.length);
  MeshoptDecoder.decodeGltfBuffer(decoded, 64, 4, encoded, 'ATTRIBUTES', 'NONE');
  assert.deepEqual(decoded, source);
});

test('Meshopt compression leaves data untouched when there are no eligible streams', async () => {
  const writer = makeWriter();
  writer.json.bufferViews = [{ buffer: 0, byteOffset: 0, byteLength: 8 }];
  const original = writer.buffers[0];
  const stats = await compressMeshoptWriter(writer, { ready: Promise.resolve(), encodeGltfBuffer() { throw new Error('must not encode'); } });
  assert.equal(stats.compressedViews, 0);
  assert.equal(writer.buffers[0], original);
  assert.equal(writer.extensionsRequired.EXT_meshopt_compression, undefined);
});

test('Meshopt compresses triangle index views with the triangle-list mode', async () => {
  const bytes = new Uint8Array(12);
  const writer = {
    json: {
      buffers: [{ byteLength: bytes.length }],
      bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: 12, target: 34963 }],
      accessors: [{ bufferView: 0, componentType: 5123, count: 6 }],
      meshes: [{ primitives: [{ indices: 0, mode: 4 }] }]
    },
    buffers: [bytes.buffer], byteOffset: bytes.length,
    extensionsUsed: {}, extensionsRequired: {}
  };
  let mode = null;
  const stats = await compressMeshoptWriter(writer, {
    ready: Promise.resolve(),
    encodeGltfBuffer(source, count, stride, selectedMode) {
      mode = selectedMode;
      assert.equal(count, 6);
      assert.equal(stride, 2);
      return new Uint8Array([9, 8, 7, 6]);
    }
  });
  assert.equal(stats.compressedViews, 1);
  assert.equal(mode, 'TRIANGLES');
  assert.equal(writer.json.bufferViews[0].extensions.EXT_meshopt_compression.mode, 'TRIANGLES');
  assert.equal(writer.json.bufferViews[0].extensions.EXT_meshopt_compression.byteStride, 2);
});

test('Meshopt skips malformed triangle index streams instead of passing invalid counts to the encoder', async () => {
  const bytes = new Uint8Array(8);
  const writer = {
    json: {
      buffers: [{ byteLength: bytes.length }],
      bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: 8, target: 34963 }],
      accessors: [{ bufferView: 0, componentType: 5123, count: 4 }],
      meshes: [{ primitives: [{ indices: 0, mode: 4 }] }]
    },
    buffers: [bytes.buffer], byteOffset: bytes.length,
    extensionsUsed: {}, extensionsRequired: {}
  };
  const stats = await compressMeshoptWriter(writer, {
    ready: Promise.resolve(),
    encodeGltfBuffer() { throw new Error('malformed triangle streams must not be encoded'); }
  });
  assert.equal(stats.compressedViews, 0);
});
