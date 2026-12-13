const COMPONENT_TYPES = new Set(['SCALAR', 'VEC2', 'VEC3', 'VEC4', 'MAT2', 'MAT3', 'MAT4']);
const COMPONENT_BYTES = new Set([5120, 5121, 5122, 5123, 5125, 5126]);
const SUPPORTED_REQUIRED_EXTENSIONS = new Set([
  'KHR_draco_mesh_compression', 'EXT_meshopt_compression', 'KHR_texture_basisu',
  'KHR_materials_unlit', 'KHR_materials_ior', 'KHR_materials_specular',
  'KHR_materials_clearcoat', 'KHR_materials_transmission', 'KHR_materials_volume',
  'KHR_materials_emissive_strength', 'KHR_materials_sheen', 'KHR_materials_iridescence',
  'KHR_materials_anisotropy', 'KHR_texture_transform', 'KHR_lights_punctual',
  'KHR_mesh_quantization', 'KHR_animation_pointer'
]);

/** Fast local structural preflight for a parsed glTF 2.0 document. */
export function validateGltfDocument(document) {
  const findings = [];
  const add = (severity, code, message, pointer = '') => findings.push({ severity, code, message, pointer });
  if (!document || typeof document !== 'object' || Array.isArray(document)) {
    add('error', 'DOCUMENT_INVALID', 'The glTF root must be a JSON object.');
    return summarize(findings);
  }
  if (!document.asset || document.asset.version !== '2.0') add('error', 'ASSET_VERSION', 'Expected asset.version to be "2.0".', '/asset/version');
  if (document.asset?.minVersion && Number.parseFloat(document.asset.minVersion) > 2) add('error', 'MIN_VERSION_UNSUPPORTED', 'The document requires a glTF version newer than 2.0.', '/asset/minVersion');
  const arrays = ['buffers', 'bufferViews', 'accessors', 'images', 'textures', 'materials', 'meshes', 'nodes', 'skins', 'animations', 'cameras', 'scenes'];
  for (const key of arrays) if (document[key] !== undefined && !Array.isArray(document[key])) add('error', 'ARRAY_EXPECTED', key + ' must be an array.', '/' + key);
  const list = (key) => Array.isArray(document[key]) ? document[key] : [];
  const ref = (array, index, pointer, label) => {
    if (!Number.isInteger(index) || index < 0 || index >= array.length) add('error', 'REFERENCE_OUT_OF_RANGE', label + ' references index ' + index + ', which does not exist.', pointer);
  };
  list('buffers').forEach((buffer, i) => {
    if (!Number.isInteger(buffer.byteLength) || buffer.byteLength < 1) add('error', 'BUFFER_LENGTH_INVALID', 'Buffer byteLength must be a positive integer.', '/buffers/' + i + '/byteLength');
    if (buffer.uri !== undefined && typeof buffer.uri !== 'string') add('error', 'BUFFER_URI_INVALID', 'Buffer URI must be a string.', '/buffers/' + i + '/uri');
  });
  list('bufferViews').forEach((view, i) => {
    ref(list('buffers'), view.buffer, '/bufferViews/' + i + '/buffer', 'Buffer view');
    if (!Number.isInteger(view.byteLength) || view.byteLength < 1) add('error', 'BUFFER_VIEW_LENGTH_INVALID', 'Buffer view byteLength must be a positive integer.', '/bufferViews/' + i + '/byteLength');
    const buffer = list('buffers')[view.buffer];
    if (buffer && (view.byteOffset || 0) + (view.byteLength || 0) > buffer.byteLength) add('error', 'BUFFER_VIEW_BOUNDS', 'Buffer view extends beyond its declared buffer length.', '/bufferViews/' + i);
    if (view.byteStride !== undefined && (!Number.isInteger(view.byteStride) || view.byteStride < 4 || view.byteStride > 252 || view.byteStride % 4 !== 0)) add('error', 'BUFFER_STRIDE_INVALID', 'byteStride must be a multiple of 4 between 4 and 252.', '/bufferViews/' + i + '/byteStride');
  });
  list('accessors').forEach((accessor, i) => {
    if (accessor.bufferView !== undefined) ref(list('bufferViews'), accessor.bufferView, '/accessors/' + i + '/bufferView', 'Accessor');
    if (!Number.isInteger(accessor.count) || accessor.count < 1) add('error', 'ACCESSOR_COUNT_INVALID', 'Accessor count must be a positive integer.', '/accessors/' + i + '/count');
    if (!COMPONENT_BYTES.has(accessor.componentType)) add('error', 'COMPONENT_TYPE_INVALID', 'Accessor componentType is not valid in glTF.', '/accessors/' + i + '/componentType');
    if (!COMPONENT_TYPES.has(accessor.type)) add('error', 'ACCESSOR_TYPE_INVALID', 'Accessor type is not a valid glTF accessor shape.', '/accessors/' + i + '/type');
    if (accessor.sparse) {
      if (!Number.isInteger(accessor.sparse.count) || accessor.sparse.count < 1 || accessor.sparse.count > accessor.count) add('error', 'SPARSE_COUNT_INVALID', 'Sparse accessor count must be positive and no greater than accessor count.', '/accessors/' + i + '/sparse/count');
      ref(list('bufferViews'), accessor.sparse.indices?.bufferView, '/accessors/' + i + '/sparse/indices/bufferView', 'Sparse indices');
      ref(list('bufferViews'), accessor.sparse.values?.bufferView, '/accessors/' + i + '/sparse/values/bufferView', 'Sparse values');
    }
  });
  list('images').forEach((image, i) => {
    if (image.bufferView !== undefined) ref(list('bufferViews'), image.bufferView, '/images/' + i + '/bufferView', 'Image');
    if (image.uri === undefined && image.bufferView === undefined) add('error', 'IMAGE_SOURCE_MISSING', 'Image must define either uri or bufferView.', '/images/' + i);
  });
  list('textures').forEach((texture, i) => {
    if (texture.source !== undefined) ref(list('images'), texture.source, '/textures/' + i + '/source', 'Texture source');
    if (texture.extensions?.KHR_texture_basisu?.source !== undefined) ref(list('images'), texture.extensions.KHR_texture_basisu.source, '/textures/' + i + '/extensions/KHR_texture_basisu/source', 'Basis texture source');
  });
  list('meshes').forEach((mesh, mi) => {
    if (!Array.isArray(mesh.primitives) || !mesh.primitives.length) add('error', 'MESH_PRIMITIVES_MISSING', 'Mesh must contain at least one primitive.', '/meshes/' + mi + '/primitives');
    (mesh.primitives || []).forEach((primitive, pi) => {
      if (primitive.indices !== undefined) ref(list('accessors'), primitive.indices, '/meshes/' + mi + '/primitives/' + pi + '/indices', 'Primitive indices');
      if (primitive.material !== undefined) ref(list('materials'), primitive.material, '/meshes/' + mi + '/primitives/' + pi + '/material', 'Primitive material');
      if (primitive.mode !== undefined && (!Number.isInteger(primitive.mode) || primitive.mode < 0 || primitive.mode > 6)) add('error', 'PRIMITIVE_MODE_INVALID', 'Primitive mode must be between 0 and 6.', '/meshes/' + mi + '/primitives/' + pi + '/mode');
      for (const [semantic, accessor] of Object.entries(primitive.attributes || {})) ref(list('accessors'), accessor, '/meshes/' + mi + '/primitives/' + pi + '/attributes/' + semantic, 'Attribute ' + semantic);
      const draco = primitive.extensions?.KHR_draco_mesh_compression;
      if (draco) ref(list('bufferViews'), draco.bufferView, '/meshes/' + mi + '/primitives/' + pi + '/extensions/KHR_draco_mesh_compression/bufferView', 'Draco buffer view');
    });
  });
  list('nodes').forEach((node, i) => {
    if (node.mesh !== undefined) ref(list('meshes'), node.mesh, '/nodes/' + i + '/mesh', 'Node mesh');
    if (node.skin !== undefined) ref(list('skins'), node.skin, '/nodes/' + i + '/skin', 'Node skin');
    (node.children || []).forEach((child, ci) => ref(list('nodes'), child, '/nodes/' + i + '/children/' + ci, 'Node child'));
  });
  list('scenes').forEach((scene, i) => (scene.nodes || []).forEach((node, ni) => ref(list('nodes'), node, '/scenes/' + i + '/nodes/' + ni, 'Scene node')));
  if (document.scene !== undefined) ref(list('scenes'), document.scene, '/scene', 'Default scene');
  const used = new Set(Array.isArray(document.extensionsUsed) ? document.extensionsUsed : []);
  const required = Array.isArray(document.extensionsRequired) ? document.extensionsRequired : [];
  required.forEach((extension, i) => {
    if (!used.has(extension)) add('warning', 'REQUIRED_EXTENSION_NOT_DECLARED_USED', 'Required extension ' + extension + ' is not listed in extensionsUsed.', '/extensionsRequired/' + i);
    if (!SUPPORTED_REQUIRED_EXTENSIONS.has(extension)) add('warning', 'REQUIRED_EXTENSION_UNSUPPORTED', 'Required extension ' + extension + ' may not be supported by this viewer; loading can fail or omit content.', '/extensionsRequired/' + i);
  });
  if (document.asset?.generator) add('info', 'GENERATOR', 'Generated by ' + document.asset.generator + '.', '/asset/generator');
  return summarize(findings);
}
function summarize(findings) {
  return {
    findings,
    errors: findings.filter((item) => item.severity === 'error').length,
    warnings: findings.filter((item) => item.severity === 'warning').length,
    infos: findings.filter((item) => item.severity === 'info').length,
    valid: !findings.some((item) => item.severity === 'error')
  };
}
