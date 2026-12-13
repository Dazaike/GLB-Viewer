# Third-party notices

The locally packaged Three.js loader, exporter, and utility modules are sourced from Three.js r170 (https://github.com/mrdoob/three.js/tree/r170/examples/jsm).

- Three.js loader, exporter, and utility modules: MIT License (Three.js project).
- Draco glTF decoder: Apache License 2.0 (Google Draco; https://github.com/google/draco).
- Basis Universal transcoder: Apache License 2.0 (Binomial/Basis Universal; https://github.com/BinomialLLC/basis_universal).
- meshoptimizer decoder: MIT License (https://github.com/zeux/meshoptimizer).

The corresponding upstream license texts and notices are retained in the upstream projects. These modules are vendored locally so supported model formats can be imported/exported and compressed models can be opened without downloading code at runtime.


## Khronos glTF Validator

The offline validation engine is the official Khronos Group `gltf-validator` npm package, pinned to `2.0.0-dev.3.10` and staged by the viewer updater. It is distributed under the Apache License 2.0. The package's `LICENSE` and `NOTICES` files are included in the installed validator bundle.

- Project: https://github.com/KhronosGroup/glTF-Validator
- Package: https://www.npmjs.com/package/gltf-validator
- Package version: 2.0.0-dev.3.10
