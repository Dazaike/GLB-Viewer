/**
 * Meshopt GLB export integration for Three.js r170 GLTFExporter.
 *
 * Uses meshoptimizer v0.18 to match the decoder bundled by Three.js r170.
 * The output uses the ratified EXT_meshopt_compression extension (v0 bitstream).
 * Uncompressed buffer views are retained in the GLB BIN chunk; compressed views
 * reference a required fallback buffer placeholder as specified by Khronos.
 */
import { MeshoptEncoder } from '../../three/examples/jsm/libs/meshopt_encoder.module.js';

const EXTENSION = 'EXT_meshopt_compression';
const ARRAY_BUFFER = 34962;
const ELEMENT_ARRAY_BUFFER = 34963;
const align4 = value => (value + 3) & ~3;

function accessorViewMetadata(json, accessorIndices) {
  const componentSizes = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };
  const componentCounts = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 };
  const map = new Map();
  for (const accessorIndex of accessorIndices) {
    const accessor = json.accessors?.[accessorIndex];
    if (!accessor || !Number.isInteger(accessor.bufferView) || (accessor.byteOffset || 0) !== 0) continue;
    const size = componentSizes[accessor.componentType] * componentCounts[accessor.type];
    if (!Number.isInteger(size) || size < 4 || size > 256 || size % 4 !== 0 || !Number.isInteger(accessor.count)) continue;
    const previous = map.get(accessor.bufferView);
    if (previous && (previous.count !== accessor.count || previous.size !== size)) {
      map.set(accessor.bufferView, null);
    } else if (previous !== null) {
      map.set(accessor.bufferView, { count: accessor.count, size, mode: 'ATTRIBUTES' });
    }
  }
  return map;
}

function meshAttributeViewMetadata(json) {
  const accessorIndices = [];
  for (const mesh of json.meshes || []) {
    for (const primitive of mesh.primitives || []) {
      accessorIndices.push(...Object.values(primitive.attributes || {}));
      for (const target of primitive.targets || []) accessorIndices.push(...Object.values(target));
    }
  }
  return accessorViewMetadata(json, accessorIndices);
}

function animationViewMetadata(json) {
  const componentSizes = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };
  const componentCounts = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 };
  const map = new Map();
  for (const animation of json.animations || []) {
    for (const sampler of animation.samplers || []) {
      for (const accessorIndex of [sampler.input, sampler.output]) {
        const accessor = json.accessors?.[accessorIndex];
        if (!accessor || !Number.isInteger(accessor.bufferView) || (accessor.byteOffset || 0) !== 0) continue;
        const size = componentSizes[accessor.componentType] * componentCounts[accessor.type];
        if (!Number.isInteger(size) || size < 4 || size > 256 || size % 4 !== 0 || !Number.isInteger(accessor.count)) continue;
        const previous = map.get(accessor.bufferView);
        if (previous && (previous.count !== accessor.count || previous.size !== size)) {
          map.set(accessor.bufferView, null);
        } else if (previous !== null) {
          map.set(accessor.bufferView, { count: accessor.count, size, mode: 'ATTRIBUTES' });
        }
      }
    }
  }
  return map;
}

function indexViewMetadata(json) {
  const map = new Map();
  for (const mesh of json.meshes || []) {
    for (const primitive of mesh.primitives || []) {
      if (!Number.isInteger(primitive.indices)) continue;
      const accessor = json.accessors?.[primitive.indices];
      if (!accessor || !Number.isInteger(accessor.bufferView)) continue;
      const size = accessor.componentType === 5123 ? 2 : accessor.componentType === 5125 ? 4 : 0;
      if (!size || !Number.isInteger(accessor.count)) continue;
      const mode = (primitive.mode ?? 4) === 4 ? 'TRIANGLES' : 'INDICES';
      const previous = map.get(accessor.bufferView);
      if (previous && (previous.count !== accessor.count || previous.size !== size || previous.mode !== mode)) {
        map.set(accessor.bufferView, null);
      } else if (previous !== null) {
        map.set(accessor.bufferView, { count: accessor.count, size, mode });
      }
    }
  }
  return map;
}

export async function compressMeshoptWriter(writer, encoder = MeshoptEncoder) {
  if (!writer?.json || !Array.isArray(writer.buffers)) throw new TypeError('A GLTFExporter writer is required.');
  await encoder.ready;
  const json = writer.json;
  const views = json.bufferViews || [];
  const source = new Uint8Array(await new Blob(writer.buffers).arrayBuffer());
  const indices = indexViewMetadata(json);
  const vertexViews = meshAttributeViewMetadata(json);
  const animationViews = animationViewMetadata(json);
  const plans = [];
  let compressedViews = 0;
  let originalCompressedBytes = 0;
  let compressedBytes = 0;

  for (let index = 0; index < views.length; index++) {
    const view = views[index];
    if (!view || (view.buffer ?? 0) !== 0) continue;
    let count = 0, stride = 0, mode = '';
    if (view.target === ARRAY_BUFFER) {
      if (Number.isInteger(view.byteStride)) {
        stride = view.byteStride;
        if (stride < 4 || stride > 256 || stride % 4 !== 0 || view.byteLength % stride !== 0) continue;
        count = view.byteLength / stride;
        mode = 'ATTRIBUTES';
      } else {
        const metadata = vertexViews.get(index);
        if (!metadata || view.byteLength !== metadata.count * metadata.size) continue;
        ({ count, size: stride, mode } = metadata);
      }
    } else if (view.target === ELEMENT_ARRAY_BUFFER) {
      const metadata = indices.get(index);
      if (!metadata || (metadata.mode === 'TRIANGLES' && metadata.count % 3 !== 0) || view.byteLength !== metadata.count * metadata.size) continue;
      ({ count, size: stride, mode } = metadata);
    } else {
      const metadata = animationViews.get(index);
      if (!metadata || view.byteLength !== metadata.count * metadata.size) continue;
      ({ count, size: stride, mode } = metadata);
    }
    const offset = view.byteOffset || 0;
    if (!Number.isInteger(offset) || offset < 0 || offset + view.byteLength > source.byteLength) {
      throw new Error('A GLB buffer view points outside the exporter buffer.');
    }
    const raw = source.subarray(offset, offset + view.byteLength);
    const encoded = encoder.encodeGltfBuffer(raw, count, stride, mode);
    if (!(encoded instanceof Uint8Array) || encoded.byteLength === 0) {
      throw new Error('Meshopt encoder returned an invalid buffer.');
    }
    if (encoded.byteLength >= raw.byteLength) continue;
    plans.push({ index, raw, encoded, count, stride, mode, originalOffset: offset });
    compressedViews++;
    originalCompressedBytes += raw.byteLength;
    compressedBytes += encoded.byteLength;
  }

  if (!compressedViews) {
    return {
      compressedViews: 0, originalCompressedBytes: 0, compressedBytes: 0,
      originalBytes: source.byteLength, outputBytes: source.byteLength, savedBytes: 0
    };
  }

  const pieces = [];
  let outputOffset = 0;
  const planByIndex = new Map(plans.map(plan => [plan.index, plan]));
  for (let index = 0; index < views.length; index++) {
    const view = views[index];
    if (!view || (view.buffer ?? 0) !== 0) continue;
    const plan = planByIndex.get(index);
    if (plan) {
      outputOffset = align4(outputOffset);
      view.extensions = { ...(view.extensions || {}), [EXTENSION]: {
        buffer: 0, byteOffset: outputOffset, byteLength: plan.encoded.byteLength,
        byteStride: plan.stride, count: plan.count, mode: plan.mode, filter: 'NONE'
      }};
      // Required extension: this buffer is a valid placeholder for the omitted
      // uncompressed view. Its byteLength covers the original fallback layout.
      view.buffer = 1;
      view.byteOffset = plan.originalOffset;
      pieces.push({ offset: outputOffset, bytes: plan.encoded });
      outputOffset += plan.encoded.byteLength;
    } else {
      const offset = view.byteOffset || 0;
      const raw = source.subarray(offset, offset + view.byteLength);
      outputOffset = align4(outputOffset);
      view.buffer = 0;
      view.byteOffset = outputOffset;
      pieces.push({ offset: outputOffset, bytes: raw });
      outputOffset += raw.byteLength;
    }
  }

  const binary = new Uint8Array(align4(outputOffset));
  for (const piece of pieces) binary.set(piece.bytes, piece.offset);
  json.buffers = [
    { byteLength: binary.byteLength },
    { byteLength: source.byteLength }
  ];
  writer.buffers = [binary.buffer];
  writer.byteOffset = binary.byteLength;
  writer.extensionsUsed[EXTENSION] = true;
  writer.extensionsRequired[EXTENSION] = true;

  return {
    compressedViews, originalCompressedBytes, compressedBytes,
    originalBytes: source.byteLength, outputBytes: binary.byteLength,
    savedBytes: source.byteLength - binary.byteLength
  };
}


async function compressMeshoptWriterInWorker(writer) {
  const source = await new Blob(writer.buffers).arrayBuffer();
  const worker = new Worker(new URL('./MeshoptCompressionWorker.js', import.meta.url), { type: 'module' });
  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (callback, value) => {
      if (settled) return;
      settled = true;
      worker.terminate();
      callback(value);
    };
    worker.onmessage = event => {
      const result = event.data;
      if (!result?.ok) {
        finish(reject, new Error(result?.error || 'Meshopt compression worker failed.'));
        return;
      }
      writer.json = result.json;
      writer.buffers = [result.binary];
      writer.byteOffset = result.binary.byteLength;
      Object.assign(writer.extensionsUsed, result.extensionsUsed || {});
      Object.assign(writer.extensionsRequired, result.extensionsRequired || {});
      finish(resolve, result.stats);
    };
    worker.onerror = event => finish(reject, new Error(event.message || 'Meshopt compression worker failed.'));
    worker.onmessageerror = () => finish(reject, new Error('Meshopt compression worker returned an unreadable response.'));
    try {
      worker.postMessage({ json: writer.json, source }, [source]);
    } catch (error) {
      finish(reject, error);
    }
  });
}

export function registerMeshoptCompression(exporter, options = {}) {
  if (!exporter || typeof exporter.register !== 'function') {
    throw new TypeError('A compatible GLTFExporter is required.');
  }
  const encoder = options.encoder || MeshoptEncoder;
  const useWorker = options.useWorker !== false && encoder === MeshoptEncoder && typeof Worker !== 'undefined';
  exporter.register(writer => ({
    afterParse: async () => {
      const stats = useWorker
        ? await compressMeshoptWriterInWorker(writer)
        : await compressMeshoptWriter(writer, encoder);
      options.onComplete?.(stats);
    }
  }));
  return exporter;
}
