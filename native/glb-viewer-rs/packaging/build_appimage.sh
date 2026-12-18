#!/usr/bin/env bash
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJ="$(cd "$HERE/.." && pwd)"
cd "$PROJ"
VERSION="${VERSION:-0.1.0}"
ARCH="${ARCH:-x86_64}"
cargo build --release --locked
BIN="$PROJ/target/release/glb-viewer"
APPDIR="$PROJ/dist/AppDir"
rm -rf "$APPDIR" "$PROJ/dist"/*.AppImage
mkdir -p "$APPDIR/usr/bin" "$APPDIR/usr/share/applications" "$APPDIR/usr/share/icons/hicolor/256x256/apps"
install -m 0755 "$BIN" "$APPDIR/usr/bin/glb-viewer"
install -m 0644 "$HERE/glb-viewer.desktop" "$APPDIR/glb-viewer.desktop"
install -m 0644 "$HERE/glb-viewer.desktop" "$APPDIR/usr/share/applications/glb-viewer.desktop"
install -m 0644 "$HERE/glb-viewer.png" "$APPDIR/glb-viewer.png"
install -m 0644 "$HERE/glb-viewer.png" "$APPDIR/usr/share/icons/hicolor/256x256/apps/glb-viewer.png"
cat > "$APPDIR/AppRun" <<'APPRUN'
#!/usr/bin/env bash
HERE="$(dirname "$(readlink -f "$0")")"
exec "$HERE/usr/bin/glb-viewer" "$@"
APPRUN
chmod +x "$APPDIR/AppRun"
TOOLS="$PROJ/dist/tools"
mkdir -p "$TOOLS"
TOOL="$TOOLS/appimagetool.AppImage"
if [ ! -x "$TOOL" ]; then
  curl -fsSL -o "$TOOL" "https://github.com/AppImage/appimagetool/releases/download/continuous/appimagetool-x86_64.AppImage"
  chmod +x "$TOOL"
fi
rm -rf "$TOOLS/squashfs-root"
( cd "$TOOLS" && "$TOOL" --appimage-extract >/dev/null )
ARCH="$ARCH" "$TOOLS/squashfs-root/AppRun" "$APPDIR" "$PROJ/dist/glb-viewer-${VERSION}-${ARCH}.AppImage"
echo "built $PROJ/dist/glb-viewer-${VERSION}-${ARCH}.AppImage"
