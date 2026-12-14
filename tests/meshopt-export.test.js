import test from 'node:test';
import assert from 'node:assert/strict';
import { compressMeshoptWriter, compressMeshoptGlb } from '../src/core/MeshoptCompression.js';
import { MeshoptEncoder } from '../three/examples/jsm/libs/meshopt_encoder.module.js';
import { MeshoptDecoder } from '../three/examples/jsm/libs/meshopt_decoder.module.js';
import { validateBytes } from '../gltf-validator/module.mjs';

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

test('Meshopt compresses animation input/output accessors as lossless attribute streams', async () => {
  const bytes = new Uint8Array(48);
  const writer = {
    json: {
      buffers: [{ byteLength: bytes.length }],
      bufferViews: [
        { buffer: 0, byteOffset: 0, byteLength: 16 },
        { buffer: 0, byteOffset: 16, byteLength: 32 }
      ],
      accessors: [
        { bufferView: 0, componentType: 5126, count: 4, type: 'SCALAR' },
        { bufferView: 1, componentType: 5126, count: 2, type: 'VEC4' }
      ],
      animations: [{ samplers: [{ input: 0, output: 1 }] }]
    },
    buffers: [bytes.buffer], byteOffset: bytes.length,
    extensionsUsed: {}, extensionsRequired: {}
  };
  const calls = [];
  const stats = await compressMeshoptWriter(writer, {
    ready: Promise.resolve(),
    encodeGltfBuffer(source, count, stride, mode) {
      calls.push({ count, stride, mode });
      return new Uint8Array([1, 2, 3, 4]);
    }
  });
  assert.equal(stats.compressedViews, 2);
  assert.deepEqual(calls, [
    { count: 4, stride: 4, mode: 'ATTRIBUTES' },
    { count: 2, stride: 16, mode: 'ATTRIBUTES' }
  ]);
  assert.equal(writer.json.bufferViews[0].extensions.EXT_meshopt_compression.mode, 'ATTRIBUTES');
  assert.equal(writer.json.bufferViews[1].extensions.EXT_meshopt_compression.mode, 'ATTRIBUTES');
});

test('a complete compressed GLB passes the Khronos validator and decodes back to the original vertex stream', async () => {
  await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready]);
  const positions = new Float32Array([
    0,0,0, 0,0,0, 0,0,0, 0,0,0,
    0,0,0, 0,0,0, 0,0,0, 0,0,0
  ]);
  const source = new Uint8Array(positions.buffer);
  const writer = {
    json: {
      asset: { version: '2.0', generator: 'GLB Viewer Meshopt export test' },
      scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }],
      meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
      accessors: [{ bufferView: 0, componentType: 5126, count: 8, type: 'VEC3', min: [0,0,0], max: [0,0,0] }],
      bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: source.byteLength, target: 34962 }],
      buffers: [{ byteLength: source.byteLength }]
    },
    buffers: [source.buffer], byteOffset: source.byteLength,
    extensionsUsed: {}, extensionsRequired: {}
  };
  const stats = await compressMeshoptWriter(writer);
  assert.equal(stats.compressedViews, 1);
  writer.json.extensionsUsed = Object.keys(writer.extensionsUsed);
  writer.json.extensionsRequired = Object.keys(writer.extensionsRequired);
  const binary = new Uint8Array(writer.buffers[0]);
  const extension = writer.json.bufferViews[0].extensions.EXT_meshopt_compression;
  const decoded = new Uint8Array(source.byteLength);
  MeshoptDecoder.decodeGltfBuffer(
    decoded, extension.count, extension.byteStride,
    binary.subarray(extension.byteOffset, extension.byteOffset + extension.byteLength),
    extension.mode, extension.filter
  );
  assert.deepEqual(decoded, source);

  const align = value => (value + 3) & ~3;
  const jsonBytes = new TextEncoder().encode(JSON.stringify(writer.json));
  const jsonLength = align(jsonBytes.byteLength);
  const binLength = align(binary.byteLength);
  const totalLength = 12 + 8 + jsonLength + 8 + binLength;
  const glb = new Uint8Array(totalLength);
  const header = new DataView(glb.buffer);
  header.setUint32(0, 0x46546c67, true);
  header.setUint32(4, 2, true);
  header.setUint32(8, totalLength, true);
  header.setUint32(12, jsonLength, true);
  header.setUint32(16, 0x4e4f534a, true);
  glb.fill(0x20, 20, 20 + jsonLength);
  glb.set(jsonBytes, 20);
  const binHeader = 20 + jsonLength;
  header.setUint32(binHeader, binLength, true);
  header.setUint32(binHeader + 4, 0x004e4942, true);
  glb.set(binary, binHeader + 8);
  const report = await validateBytes(glb, { format: 'glb', uri: 'meshopt-roundtrip.glb', writeTimestamp: false });
  assert.equal(report.issues.numErrors, 0, JSON.stringify(report.issues.messages, null, 2));
});

function makeGlb(json, binary) {
  const align = value => (value + 3) & ~3;
  json.buffers[0].byteLength = binary.byteLength;
  const jsonBytes = new TextEncoder().encode(JSON.stringify(json));
  const jsonLength = align(jsonBytes.byteLength);
  const binLength = align(binary.byteLength);
  const totalLength = 12 + 8 + jsonLength + 8 + binLength;
  const output = new Uint8Array(totalLength);
  const header = new DataView(output.buffer);
  header.setUint32(0, 0x46546c67, true);
  header.setUint32(4, 2, true);
  header.setUint32(8, totalLength, true);
  header.setUint32(12, jsonLength, true);
  header.setUint32(16, 0x4e4f534a, true);
  output.fill(0x20, 20, 20 + jsonLength);
  output.set(jsonBytes, 20);
  const binHeader = 20 + jsonLength;
  header.setUint32(binHeader, binLength, true);
  header.setUint32(binHeader + 4, 0x004e4942, true);
  output.set(binary, binHeader + 8);
  return output.buffer;
}

function readGlb(buffer) {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  const jsonLength = view.getUint32(12, true);
  const json = JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + jsonLength)).trim());
  const binHeader = 20 + jsonLength;
  const binLength = view.getUint32(binHeader, true);
  return { json, binary: bytes.slice(binHeader + 8, binHeader + 8 + binLength) };
}

test('post-export Meshopt GLB transformation awaits compression, rebuilds the container and validates', async () => {
  await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready]);
  const positions = new Float32Array(63 * 3);
  for (let i = 0; i < positions.length; i++) positions[i] = (i % 3) * 0.25;
  const source = new Uint8Array(positions.buffer);
  const original = makeGlb({
    asset: { version: '2.0', generator: 'GLB Viewer Meshopt export test' },
    scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
    accessors: [{ bufferView: 0, componentType: 5126, count: 63, type: 'VEC3', min: [0,0,0], max: [0.5,0.5,0.5] }],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: source.byteLength, byteStride: 12, target: 34962 }],
    buffers: [{ byteLength: source.byteLength }]
  }, source);
  const result = await compressMeshoptGlb(original, { useWorker: false });
  assert.ok(result.stats.compressedViews > 0, 'eligible position data should compress');
  const { json, binary } = readGlb(result.buffer);
  assert.ok(json.extensionsRequired.includes('EXT_meshopt_compression'));
  assert.equal(json.buffers.length, 2);
  const view = json.bufferViews[0];
  const extension = view.extensions.EXT_meshopt_compression;
  const decoded = new Uint8Array(source.byteLength);
  MeshoptDecoder.decodeGltfBuffer(
    decoded, extension.count, extension.byteStride,
    binary.subarray(extension.byteOffset, extension.byteOffset + extension.byteLength),
    extension.mode, extension.filter
  );
  assert.deepEqual(decoded, source);
  const report = await validateBytes(new Uint8Array(result.buffer), {
    format: 'glb', uri: 'meshopt-post-export.glb', writeTimestamp: false
  });
  assert.equal(report.issues.numErrors, 0, JSON.stringify(report.issues.messages, null, 2));
});
