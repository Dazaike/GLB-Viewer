#!/usr/bin/env bash
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJ="$(cd "$HERE/.." && pwd)"
cd "$PROJ"
VERSION="${VERSION:-0.1.0}"
ARCH="${ARCH:-amd64}"
cargo build --release --locked
BIN="$PROJ/target/release/glb-viewer"
STAGE="$PROJ/dist/deb/glb-viewer_${VERSION}_${ARCH}"
rm -rf "$PROJ/dist/deb"
mkdir -p "$STAGE/DEBIAN" "$STAGE/usr/bin" "$STAGE/usr/share/applications" "$STAGE/usr/share/icons/hicolor/256x256/apps"
install -m 0755 "$BIN" "$STAGE/usr/bin/glb-viewer"
install -m 0644 "$HERE/glb-viewer.desktop" "$STAGE/usr/share/applications/glb-viewer.desktop"
install -m 0644 "$HERE/glb-viewer.png" "$STAGE/usr/share/icons/hicolor/256x256/apps/glb-viewer.png"
cat > "$STAGE/DEBIAN/control" <<CTRL
Package: glb-viewer
Version: ${VERSION}
Section: graphics
Priority: optional
Architecture: ${ARCH}
Depends: libc6, libx11-6
Maintainer: VeloraTech <opensource@veloratech.dev>
Installed-Size: $(du -sk "$STAGE/usr" | cut -f1)
Description: Lightweight native GLB/glTF 3D viewer
 Fast-starting Rust/X11 model previewer with orbit, pan, zoom and wireframe.
 Uses a CPU zbuffer renderer, no browser/WebView or GPU stack required.
CTRL
dpkg-deb --build --root-owner-group "$STAGE" "$PROJ/dist/glb-viewer_${VERSION}_${ARCH}.deb"
echo "built $PROJ/dist/glb-viewer_${VERSION}_${ARCH}.deb"
