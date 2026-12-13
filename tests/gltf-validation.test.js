import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { validateGltfDocument } from '../src/core/GltfValidation.js';

const validDocument = () => ({
  asset: { version: '2.0', generator: 'GLB Viewer test' },
  buffers: [{ byteLength: 36 }],
  bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: 36 }],
  accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: 'VEC3' }],
  meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
  nodes: [{ mesh: 0 }], scenes: [{ nodes: [0] }], scene: 0,
  extensionsUsed: ['KHR_draco_mesh_compression', 'EXT_meshopt_compression', 'KHR_texture_basisu'],
  extensionsRequired: ['KHR_draco_mesh_compression']
});

test('accepts a structurally valid glTF 2.0 document and reports its generator', () => {
  const report = validateGltfDocument(validDocument());
  assert.equal(report.valid, true);
  assert.equal(report.errors, 0);
  assert.equal(report.findings.some((finding) => finding.code === 'GENERATOR'), true);
});

test('reports invalid asset version and out-of-range references with actionable pointers', () => {
  const doc = validDocument();
  doc.asset.version = '1.0';
  doc.nodes[0].mesh = 8;
  const report = validateGltfDocument(doc);
  assert.equal(report.valid, false);
  assert.ok(report.findings.some((finding) => finding.code === 'ASSET_VERSION' && finding.pointer === '/asset/version'));
  assert.ok(report.findings.some((finding) => finding.code === 'REFERENCE_OUT_OF_RANGE' && finding.pointer === '/nodes/0/mesh'));
});

test('warns when a required extension is not supported by the viewer', () => {
  const doc = validDocument();
  doc.extensionsUsed.push('VENDOR_unknown_feature');
  doc.extensionsRequired.push('VENDOR_unknown_feature');
  const report = validateGltfDocument(doc);
  assert.ok(report.findings.some((finding) => finding.code === 'REQUIRED_EXTENSION_UNSUPPORTED'));
});

test('viewer wires Draco, KTX2 and Meshopt decoders into every GLTFLoader instance', () => {
  const viewer = readFileSync(new URL('../viewer.html', import.meta.url), 'utf8');
  assert.match(viewer, /setDRACOLoader\(dracoLoader\)/);
  assert.match(viewer, /setKTX2Loader\(ktx2Loader\)/);
  assert.match(viewer, /setMeshoptDecoder\(MeshoptDecoder\)/);
  assert.match(viewer, /three\/examples\/jsm\/libs\/draco\/gltf\//);
  assert.match(viewer, /three\/examples\/jsm\/libs\/basis\//);
});

test('offline decoder assets are present and non-empty', () => {
  const root = new URL('../', import.meta.url);
  for (const path of [
    'three/examples/jsm/libs/draco/gltf/draco_decoder.wasm',
    'three/examples/jsm/libs/draco/gltf/draco_wasm_wrapper.js',
    'three/examples/jsm/libs/basis/basis_transcoder.wasm',
    'three/examples/jsm/libs/basis/basis_transcoder.js',
    'three/examples/jsm/libs/meshopt_decoder.module.js'
  ]) assert.ok(statSync(new URL(path, root)).size > 1000, path + ' must be packaged locally');
});
