import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const threeUrl = pathToFileURL(path.join(root, 'three/build/three.module.js')).href;

async function loadBundledAddon(relativePath) {
  const source = fs.readFileSync(path.join(root, relativePath), 'utf8');
  const rewritten = source.replace(/from\s+(['"])three\1/g, "from '" + threeUrl + "'");
  assert.notEqual(rewritten, source, relativePath + ' must import the bundled Three.js runtime');
  return import('data:text/javascript;base64,' + Buffer.from(rewritten).toString('base64'));
}

const THREE = await import(threeUrl);
const [{ OBJLoader }, { MTLLoader }, { STLLoader }, { OBJExporter }, { STLExporter }] = await Promise.all([
  loadBundledAddon('three/examples/jsm/loaders/OBJLoader.js'),
  loadBundledAddon('three/examples/jsm/loaders/MTLLoader.js'),
  loadBundledAddon('three/examples/jsm/loaders/STLLoader.js'),
  loadBundledAddon('three/examples/jsm/exporters/OBJExporter.js'),
  loadBundledAddon('three/examples/jsm/exporters/STLExporter.js')
]);

const triangleObj = [
  'o triangle',
  'v 0 0 0',
  'v 1 0 0',
  'v 0 1 0',
  'vt 0 0',
  'vt 1 0',
  'vt 0 1',
  'vn 0 0 1',
  'usemtl Red',
  'f 1/1/1 2/2/1 3/3/1'
].join('\n');

const asciiStl = [
  'solid triangle',
  'facet normal 0 0 1',
  'outer loop',
  'vertex 0 0 0',
  'vertex 1 0 0',
  'vertex 0 1 0',
  'endloop',
  'endfacet',
  'endsolid triangle'
].join('\n');

function makeBinaryStl() {
  const buffer = new ArrayBuffer(134);
  const view = new DataView(buffer);
  view.setUint32(80, 1, true);
  const values = [0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0];
  values.forEach((value, index) => view.setFloat32(84 + index * 4, value, true));
  view.setUint16(132, 0, true);
  return buffer;
}

test('OBJLoader parses a triangle and applies a companion MTL material', () => {
  const materials = new MTLLoader().parse([
    'newmtl Red',
    'Kd 1.0 0.0 0.0',
    'd 0.5'
  ].join('\n'), '');
  const loader = new OBJLoader().setMaterials(materials);
  const object = loader.parse(triangleObj);
  const mesh = object.children.find(child => child.isMesh);
  assert.ok(mesh, 'OBJ produces a mesh');
  assert.equal(mesh.geometry.getAttribute('position').count, 3);
  assert.equal(mesh.geometry.getAttribute('uv').count, 3);
  assert.equal(mesh.material.name, 'Red');
  assert.equal(mesh.material.opacity, 0.5);
});

test('STLLoader parses both ASCII and binary STL geometry', () => {
  const loader = new STLLoader();
  const ascii = loader.parse(asciiStl);
  const binary = loader.parse(makeBinaryStl());
  assert.equal(ascii.getAttribute('position').count, 3);
  assert.equal(binary.getAttribute('position').count, 3);
  assert.equal(binary.getAttribute('normal').count, 3);
});

test('OBJ export preserves current world-space transforms and can be parsed again', () => {
  const object = new OBJLoader().parse(triangleObj);
  object.position.set(4, 0, 0);
  object.children[0].position.set(1, 0, 0);
  object.updateWorldMatrix(true, true);

  const exported = new OBJExporter().parse(object);
  assert.match(exported, /^v 5 0 0$/m);
  assert.match(exported, /^f 1\/1\/1 2\/2\/2 3\/3\/3$/m);

  const roundTrip = new OBJLoader().parse(exported);
  assert.equal(roundTrip.children[0].geometry.getAttribute('position').count, 3);
});

test('binary STL export is valid and retains transformed triangle coordinates', () => {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([
    0, 0, 0,
    1, 0, 0,
    0, 1, 0
  ], 3));
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial());
  const rootObject = new THREE.Group();
  rootObject.position.set(4, 0, 0);
  mesh.position.set(1, 0, 0);
  rootObject.add(mesh);
  rootObject.updateWorldMatrix(true, true);

  const exported = new STLExporter().parse(rootObject, { binary: true });
  assert.ok(exported instanceof DataView);
  assert.equal(exported.byteLength, 134);
  assert.equal(exported.getUint32(80, true), 1);
  assert.equal(exported.getFloat32(96, true), 5);

  const roundTrip = new STLLoader().parse(exported.buffer);
  assert.equal(roundTrip.getAttribute('position').count, 3);
});
