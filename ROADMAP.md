# GLB Viewer Roadmap

This roadmap distinguishes what exists today from work that is still being researched. A roadmap item is not a delivery promise until it has been scoped, implemented, tested, and released.

## V1 — View and inspect

**Current stable product line: v1.0.17.**

The V1 experience provides:
- GLB model loading and viewport inspection.
- Orbit controls for rotate, zoom, and pan, with Perspective / Orthographic projection and front/right/top camera presets.
- Material inspection and preview editing for base color, metalness, roughness, opacity, and transparency, including while Wireframe or Normals shading is active.
- A browser demo with viewport controls, object selection, transforms, lighting, material editing, mesh statistics, and edited GLB export.
- Model information and supported screenshot/inspection tools.
- Windows desktop launcher and GLB **Open With** integration.
- Browser-based viewing for other supported platforms.
- A local-first model workflow and optional adaptive performance foundations.

Recent v1.x releases have also added editor foundations and workspace capabilities. See [CHANGELOG.md](CHANGELOG.md) for the complete history of every published release tag.

## V2 — The useful 20% (in progress, not complete)

**V2 is not complete.** Some editor foundations and early editing controls exist, but the broader V2 direction remains under development and validation. Do not interpret the presence of an editor panel or a partial workflow as completion of the V2 roadmap.

The intention is to identify the small set of model-adjustment workflows people repeatedly need when they inspect, present, or make a quick change to a GLB — without recreating a full 3D production suite.

### V2 workstreams

- **V2.0 — Core workspace and scene editing:** workspace foundations, scene state, selection, reversible commands, resource lifecycle, transforms, duplication, deletion, and drag-and-drop hierarchy reparenting. The current v1.1.0 candidate implements and tests the core adjustment workflows; broader editor validation continues.
- **V2.1 — Animation workflow:** animation clip/track inspection and playback controls (select, play, pause, stop, seek, speed and loop) are implemented in the current candidate. Deeper timeline editing remains future work.
- **V2.2 — Physics and simulation exploration:** investigate whether any lightweight physics or simulation workflow is genuinely useful for the product. Not committed.
- **V2.3 — Modeling and quick adjustments:** practical hierarchy operations, transforms, duplicate/delete, and supported PBR material edits are implemented. Advanced mesh sculpting/topology editing is explicitly out of scope for this focused editor.
- **V2.4 — Plugin/runtime architecture:** investigate a safe, maintainable extension boundary and the cost of loading extensions. Not complete.
- **V2.5 — Ecosystem and workflow polish:** evaluate reusable workflows, presets, interoperability, and distribution. Not complete.
- **V2.x — Advanced capabilities:** future possibilities only; no fixed scope or delivery date.

These workstreams are not all scheduled, and their ordering may change as user feedback and technical validation improve.


## Interoperability delivery track

### Phase 4A — OBJ/STL import and geometry export

The current Phase 4A implementation adds format interoperability to the full local viewer without changing the GLB-centered workflow:

- Import OBJ and STL files locally.
- Resolve OBJ companion MTL files and their selected local texture resources; external network texture references are blocked.
- Export edited geometry as OBJ or binary STL.
- Keep GLB export as the common conversion target when the source format is OBJ or STL.
- Keep animation and richer glTF material data on the GLB/glTF path; OBJ/STL exports are geometry-only.

## Phase 4B — compressed GLB export

The current v1.1.0 candidate adds:
- Opt-in, lossless `EXT_meshopt_compression` export for eligible vertex attributes, triangle/index streams, and animation accessors.
- An offline Meshopt v0.18 encoder matched to the bundled decoder, run in a module worker to avoid blocking the viewer UI.
- Round-trip decoding and Khronos glTF Validator checks for generated compressed GLBs.

Meshopt is the compressed export mode in this release. Draco and KTX2/Basis remain supported import/decode paths; compressed Draco/KTX2 export is not claimed.

## Phase 4C — local MCP and agent workflows

The current candidate expands the private local MCP surface to 20 tools:
- Read-only scene, object, animation and material inspection, plus on-demand viewport screenshots.
- View-only camera, shading, selection and animation playback controls.
- Approval-gated transforms, visibility, rename, PBR material edits, duplicate/delete, undo/redo and GLB copy export with optional Meshopt compression.
- The existing authenticated loopback bridge and optional loopback-only Streamable HTTP transport remain the security boundary. No public hosted MCP endpoint or arbitrary filesystem/shell tools are introduced.

The browser demo remains a separate same-page API; this release does not claim that it is an MCP host.

## Phase 4D — scoped V2 editor workflows

The current candidate implements and tests a focused set of V2 editor workflows:
- Undoable scene commands for transforms, visibility, rename, material edits, object duplication/deletion and hierarchy reparenting.
- Drag-and-drop scene hierarchy editing with world-transform preservation for standard TRS hierarchies.
- Animation clip inspection and playback controls.
- Workspace/editor foundations, browser smoke coverage and Windows packaged-app validation.

This does not complete all of V2. Timeline authoring, advanced mesh modeling, physics/simulation, plugin/runtime architecture and ecosystem workflows remain future work.

## Physical-device acceptance gate

The release candidate is intended to be merged and packaged as a Windows installer/EXE for the user's physical-device test. Only after that test passes should native-runtime research and cross-platform implementation begin, including macOS/Linux desktop builds and OS-level Open With/file association support. These are a separate architecture phase and are not part of v1.1.0.

## Lightweight native runtime research

Separate from the V2 editing roadmap, we are investigating whether the current browser-hosted desktop experience can be made substantially lighter at the process and runtime level.

The existing Windows launcher is written in Rust, but it hands the viewer URL to the system's default browser. That means a Rust launcher does not currently make the viewer a native Rust rendering application; browser process and memory overhead remain part of the experience.

We are inviting the community to evaluate native Rust and other architectures, GPU/CPU workload boundaries, startup and memory optimization, and a reusable adaptive performance-aware subsystem.

- [Research brief and architecture questions](docs/LIGHTWEIGHT_RUNTIME_RESEARCH.md)
- [Community issue #42 — native runtime and resource efficiency](https://github.com/VeloraTech/GLB-Viewer/issues/42)

No rewrite has been approved. A Rust implementation is one hypothesis, not a decision. Any experiment should happen on a dedicated branch while the stable viewer remains usable. Performance claims must be based on repeatable benchmarks.

## Later possibilities

These remain longer-term ideas rather than commitments:
- Native macOS and Linux file-opening integrations.
- A properly validated offline-installable browser experience.
- More capable multi-model workflows.
- Additional format support if it can be delivered without compromising the focused experience.

## How we decide what ships

Before committing to a feature, we want to understand:
1. The real user task and how frequently it occurs.
2. Whether the workflow can remain simple and discoverable.
3. Its CPU, RAM, GPU, storage, startup, and maintenance costs.
4. Whether it preserves model content and local-first behavior.
5. How it will be tested on modest hardware.

## Help shape the roadmap

Specific feedback is more useful than a feature wishlist. Describe what you were trying to do, what slowed you down, and what result you expected.

- [Open an issue](https://github.com/VeloraTech/GLB-Viewer/issues)
- [Join the lightweight runtime research](https://github.com/VeloraTech/GLB-Viewer/issues/42)
- [Contribute](CONTRIBUTING.md)

**Guiding principle:** make the common task simple, keep resource costs visible, and do not add complexity without a clear user benefit.
