import { useRef } from "react";
import {
  Box, Camera, Clipboard, Command, Download, FileDown, FolderOpen, History, Keyboard, Monitor, Moon,
  PanelRight, RefreshCw, Sun, Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel,
  DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuSub,
  DropdownMenuSubContent, DropdownMenuSubTrigger, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { IconButton } from "@/components/controls";
import { useViewer, useViewerState } from "@/lib/viewer-context";
import type { Theme } from "@/lib/viewer-types";
import { LAUNCHED } from "@/engine/settings.js";

export const MODEL_ACCEPT = ".glb,.gltf,.obj,.stl,.mtl,.bin,.png,.jpg,.jpeg,.webp,.ktx2";

/** Run an engine action and surface failures as a toast. */
export function attempt(action: () => unknown) {
  Promise.resolve()
    .then(action)
    .catch((error: Error) => toast.error(error.message));
}

export function Header({ sidebarOpen, onToggleSidebar, onCommands, onShortcuts, browseRef }:
  { sidebarOpen: boolean; onToggleSidebar: () => void; onCommands: () => void; onShortcuts: () => void; browseRef: React.RefObject<(() => void) | null> }) {
  const viewer = useViewer();
  const model = useViewerState(state => state.model);
  const dirty = useViewerState(state => state.dirty);
  const recent = useViewerState(state => state.recent);
  const watch = useViewerState(state => state.watch);
  const theme = useViewerState(state => state.theme);
  const input = useRef<HTMLInputElement>(null);

  const open = () => attempt(async () => {
    // The desktop app uses the native dialog so the file gets a path (recents, reload, watch).
    if (!await viewer.openDialog()) input.current?.click();
  });
  browseRef.current = open;

  return (
    <header className="flex h-12 shrink-0 items-center gap-1 border-b bg-card px-2">
      <div className="mr-1 flex size-7 items-center justify-center rounded-md bg-primary text-primary-foreground">
        <Box className="size-4" aria-hidden />
        <span className="sr-only">GLB Viewer</span>
      </div>
      <Button size="sm" onClick={open}><FolderOpen />Open</Button>
      <input ref={input} type="file" className="hidden" multiple accept={MODEL_ACCEPT} aria-hidden tabIndex={-1}
        onChange={event => {
          const files = Array.from(event.target.files || []);
          event.target.value = "";
          if (files.length) attempt(() => viewer.openFiles(files));
        }} />
      <DropdownMenu onOpenChange={next => { if (next && LAUNCHED) void viewer.refreshSession(); }}>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon-sm" aria-label="Recent files and more"><History /></Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-80">
          <DropdownMenuLabel>Recent files</DropdownMenuLabel>
          {recent.map(file => (
            <DropdownMenuItem key={file.path} title={file.path}
              onSelect={() => attempt(async () => { if (await viewer.confirmDiscard()) await viewer.openPath(file.path); })}>
              <span className="min-w-0 flex-1">
                <span className="block truncate">{file.name}</span>
                <span className="block truncate text-xs text-muted-foreground" dir="rtl">{file.path}</span>
              </span>
            </DropdownMenuItem>
          ))}
          {!recent.length && (
            <p className="px-2 py-1.5 text-xs text-muted-foreground">
              {LAUNCHED
                ? "Files opened with Open, Open With or an agent appear here. Dropped files have no path, so they are not listed."
                : "Recent files are available in the desktop app."}
            </p>
          )}
          {recent.length > 0 && (
            <DropdownMenuItem onSelect={() => attempt(() => viewer.clearRecent())}><Trash2 />Clear recent files</DropdownMenuItem>
          )}
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => attempt(() => viewer.loadSample())}><Box />Open sample ring</DropdownMenuItem>
          {LAUNCHED && (
            <DropdownMenuCheckboxItem checked={watch} onCheckedChange={value => viewer.setViewOption("watch", value)}>
              Reload when the file changes
            </DropdownMenuCheckboxItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      <IconButton label="Reload file" disabled={!model} onClick={() => attempt(() => viewer.reload())}><RefreshCw /></IconButton>

      <div className="min-w-0 flex-1 px-2 text-center">
        <span className="inline-flex max-w-full items-center gap-2" title={model?.path || model?.name}>
          <span className="truncate font-medium">{model?.name ?? "No model"}</span>
          {dirty && <span className="size-2 shrink-0 rounded-full bg-primary" role="status" aria-label="Unsaved edits" />}
        </span>
      </div>

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="sm" disabled={!model}><Download /><span className="hidden md:inline">Export</span></Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          <DropdownMenuLabel>Export a copy</DropdownMenuLabel>
          <DropdownMenuItem onSelect={() => attempt(() => viewer.exportModel("glb"))}><FileDown />GLB</DropdownMenuItem>
          <DropdownMenuItem onSelect={() => attempt(async () => {
            const { compressionStats } = await viewer.exportModel("glb", "meshopt");
            if (!compressionStats?.compressedViews) toast.info("Exported. No geometry stream got smaller with Meshopt, so none was compressed.");
            else if (compressionStats.savedBytes <= 0) toast.info("Exported. The file did not shrink because uncompressed resources dominate it.");
            else toast.success(`Meshopt saved ${(100 * compressionStats.savedBytes / compressionStats.originalBytes).toFixed(1)}%.`);
          })}><FileDown />GLB with Meshopt compression</DropdownMenuItem>
          <DropdownMenuItem onSelect={() => attempt(() => viewer.exportModel("obj"))}><FileDown />OBJ (geometry)</DropdownMenuItem>
          <DropdownMenuItem onSelect={() => attempt(() => viewer.exportModel("stl"))}><FileDown />STL (geometry)</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon-sm" aria-label="Screenshot"><Camera /></Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={() => attempt(() => viewer.screenshot("file"))}><Download />Save PNG</DropdownMenuItem>
          <DropdownMenuItem onSelect={() => attempt(async () => { await viewer.screenshot("clipboard"); toast.success("Screenshot copied."); })}>
            <Clipboard />Copy to clipboard
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <IconButton label="Command search" shortcut="Ctrl K" onClick={onCommands}><Command /></IconButton>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon-sm" aria-label="Appearance and help">{theme === "light" ? <Sun /> : theme === "system" ? <Monitor /> : <Moon />}</Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-48">
          <DropdownMenuSub>
            <DropdownMenuSubTrigger>Theme</DropdownMenuSubTrigger>
            <DropdownMenuSubContent>
              <DropdownMenuRadioGroup value={theme} onValueChange={value => viewer.setTheme(value as Theme)}>
                <DropdownMenuRadioItem value="dark">Dark</DropdownMenuRadioItem>
                <DropdownMenuRadioItem value="light">Light</DropdownMenuRadioItem>
                <DropdownMenuRadioItem value="system">System</DropdownMenuRadioItem>
              </DropdownMenuRadioGroup>
            </DropdownMenuSubContent>
          </DropdownMenuSub>
          <DropdownMenuItem onSelect={onShortcuts}><Keyboard />Keyboard shortcuts</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <IconButton label={sidebarOpen ? "Hide panel" : "Show panel"} shortcut="N" active={sidebarOpen} onClick={onToggleSidebar}><PanelRight /></IconButton>
    </header>
  );
}
