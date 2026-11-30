import {
  Braces,
  Calculator,
  Check,
  Command,
  Download,
  KeyRound,
  Link2,
  Menu,
  Moon,
  Regex,
  Shield,
  ShieldCheck,
  Sun,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CommandPalette } from './components/CommandPalette';
import { CryptoTool } from './tools/CryptoTool';
import { DataFormatterTool } from './tools/DataFormatterTool';
import { JwtBase64Tool } from './tools/JwtBase64Tool';
import { MarginCalculatorTool } from './tools/MarginCalculatorTool';
import { RegexLabTool } from './tools/RegexLabTool';
import { TOOLS, ToolId } from './types';
import {
  copyTextToClipboard,
  decodePresetFromHash,
  downloadTextFile,
  encodePresetToUrl,
} from './utils/presetUrl';

function getInitialTheme(): boolean {
  if (typeof document === 'undefined') return false;
  return document.documentElement.classList.contains('dark');
}

function isValidToolId(value: string): value is ToolId {
  return TOOLS.some((t) => t.id === value);
}

export default function App() {
  const initialHashPreset = useMemo(() => {
    if (typeof window === 'undefined') return null;
    return decodePresetFromHash(window.location.hash);
  }, []);

  const [activeTool, setActiveTool] = useState<ToolId>(() => {
    if (initialHashPreset && isValidToolId(initialHashPreset.tool)) {
      return initialHashPreset.tool;
    }
    return 'formatter';
  });
  const [subTabRequest, setSubTabRequest] = useState<{ tool: ToolId; subTab?: string } | null>(
    () =>
      initialHashPreset && isValidToolId(initialHashPreset.tool)
        ? { tool: initialHashPreset.tool, subTab: initialHashPreset.subTab }
        : null
  );
  const [initialToolPreset, setInitialToolPreset] = useState<Record<string, unknown> | undefined>(
    () => initialHashPreset?.data
  );

  const [isDark, setIsDark] = useState<boolean>(getInitialTheme);
  const [paletteOpen, setPaletteOpen] = useState<boolean>(false);
  const [mobileNavOpen, setMobileNavOpen] = useState<boolean>(false);
  const [shareFeedback, setShareFeedback] = useState<string | null>(null);

  // Stores the latest exportable state of the active tool for 1-click Share Preset URL
  const exportStateRef = useRef<{ subTab?: string; data?: Record<string, unknown> }>({});

  const activeToolMeta = useMemo(
    () => TOOLS.find((t) => t.id === activeTool) ?? TOOLS[0],
    [activeTool]
  );

  const toggleTheme = useCallback(() => {
    setIsDark((prev) => {
      const next = !prev;
      document.documentElement.classList.toggle('dark', next);
      try {
        localStorage.setItem('localcraft-theme', next ? 'dark' : 'light');
      } catch {
        // ignore storage restrictions
      }
      return next;
    });
  }, []);

  const handleSelectTool = useCallback((tool: ToolId, subTab?: string) => {
    setActiveTool(tool);
    setSubTabRequest({ tool, subTab });
    setInitialToolPreset(undefined);
    setMobileNavOpen(false);
    try {
      window.history.replaceState(null, '', `#tool=${tool}`);
    } catch {
      // ignore iframe history restrictions
    }
  }, []);

  const handleExportStateChange = useCallback(
    (state: { subTab: string; data: Record<string, unknown> }) => {
      exportStateRef.current = state;
    },
    []
  );

  const handleSharePresetUrl = useCallback(async () => {
    const url = encodePresetToUrl({
      tool: activeTool,
      subTab: exportStateRef.current.subTab,
      data: exportStateRef.current.data,
    });
    const ok = await copyTextToClipboard(url);
    try {
      const hashIndex = url.indexOf('#');
      if (hashIndex >= 0) {
        window.history.replaceState(null, '', url.slice(hashIndex));
      }
    } catch {
      // ignore iframe restrictions
    }
    setShareFeedback(ok ? 'Preset URL copied' : 'Updated URL hash');
    window.setTimeout(() => setShareFeedback(null), 2200);
  }, [activeTool]);

  const handleExportPresetFile = useCallback(() => {
    const payload = {
      app: 'LocalCraft DevBox',
      exportedAt: new Date().toISOString(),
      tool: activeTool,
      subTab: exportStateRef.current.subTab,
      data: exportStateRef.current.data ?? {},
    };
    downloadTextFile(
      `localcraft-${activeTool}-preset.json`,
      JSON.stringify(payload, null, 2),
      'application/json;charset=utf-8'
    );
  }, [activeTool]);

  // Global keyboard shortcuts: Cmd/Ctrl+K for Command Palette, Alt+1..5 for direct tool switch
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((open) => !open);
        return;
      }
      if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
        // e.key is a symbol on macOS (Option+1 -> '¡'), so read the physical key instead.
        const digit = /^(?:Digit|Numpad)([1-9])$/.exec(e.code)?.[1];
        const idx = digit ? Number(digit) - 1 : -1;
        if (idx >= 0 && idx < TOOLS.length) {
          e.preventDefault();
          handleSelectTool(TOOLS[idx].id);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleSelectTool]);

  // Update document title dynamically for accessibility & tab clarity
  useEffect(() => {
    document.title = `${activeToolMeta.name} · LocalCraft DevBox`;
  }, [activeToolMeta.name]);

  const renderToolIcon = (id: ToolId, isActive: boolean) => {
    const cls = `w-4 h-4 shrink-0 ${
      isActive
        ? 'text-blue-600 dark:text-blue-400'
        : 'text-zinc-400 group-hover:text-zinc-600 dark:text-zinc-500 dark:group-hover:text-zinc-300'
    }`;
    switch (id) {
      case 'formatter':
        return <Braces className={cls} />;
      case 'jwt':
        return <KeyRound className={cls} />;
      case 'regex':
        return <Regex className={cls} />;
      case 'crypto':
        return <ShieldCheck className={cls} />;
      case 'margin':
        return <Calculator className={cls} />;
    }
  };

  const sidebarContent = (
    <div className="flex flex-col h-full">
      {/* Brand Wordmark */}
      <div className="h-14 px-4 flex items-center justify-between border-b border-zinc-200 dark:border-zinc-800 shrink-0">
        <a
          href="#tool=formatter"
          onClick={(e) => {
            e.preventDefault();
            handleSelectTool('formatter');
          }}
          className="flex items-center gap-2.5 whitespace-nowrap shrink-0 focus-visible:outline-none"
        >
          <span className="w-7 h-7 rounded-md bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 flex items-center justify-center shrink-0">
            <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <rect x="1.5" y="1.5" width="5.5" height="5.5" rx="1" stroke="currentColor" strokeWidth="1.6" />
              <rect x="9" y="1.5" width="5.5" height="5.5" rx="1" fill="currentColor" />
              <rect x="1.5" y="9" width="5.5" height="5.5" rx="1" fill="currentColor" fillOpacity="0.45" />
              <rect x="9" y="9" width="5.5" height="5.5" rx="1" stroke="currentColor" strokeWidth="1.6" />
            </svg>
          </span>
          <span className="text-[15px] font-bold tracking-tight text-zinc-900 dark:text-zinc-100">
            LocalCraft DevBox
          </span>
        </a>

        <button
          type="button"
          onClick={() => setMobileNavOpen(false)}
          className="lg:hidden p-1.5 rounded-md text-zinc-500 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
          aria-label="Close sidebar"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Tool Navigation List */}
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1" aria-label="Developer tools">
        <div className="px-2.5 pb-1.5 text-xs font-medium text-zinc-400 dark:text-zinc-500">
          Workbench Tools
        </div>
        {TOOLS.map((tool) => {
          const isActive = activeTool === tool.id;
          return (
            <button
              key={tool.id}
              type="button"
              onClick={() => handleSelectTool(tool.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`group w-full flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-md text-left text-[13px] font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/70 ${
                isActive
                  ? 'bg-zinc-200/75 text-zinc-950 dark:bg-zinc-800 dark:text-zinc-50'
                  : 'text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-900 dark:hover:text-zinc-200'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                {renderToolIcon(tool.id, isActive)}
                <span className="truncate">{tool.name}</span>
              </span>
              <kbd className="font-mono text-[11px] text-zinc-400 dark:text-zinc-600 shrink-0">
                ⌥{tool.shortcut}
              </kbd>
            </button>
          );
        })}
      </nav>

      {/* Sidebar Footer: Appearance Toggle & Shortcut Guide */}
      <div className="p-3 border-t border-zinc-200 dark:border-zinc-800 space-y-2 shrink-0">
        <button
          type="button"
          onClick={toggleTheme}
          className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-md border border-zinc-200 bg-white text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800 transition-colors"
        >
          <span className="flex items-center gap-2">
            {isDark ? <Sun className="w-3.5 h-3.5 text-amber-400" /> : <Moon className="w-3.5 h-3.5 text-zinc-500" />}
            <span>{isDark ? 'Light Appearance' : 'Dark Appearance'}</span>
          </span>
          <span className="font-mono text-[11px] text-zinc-400 dark:text-zinc-500">
            {isDark ? 'Dark' : 'Light'}
          </span>
        </button>

        <div className="px-2 pt-1 flex items-center justify-between text-[11px] text-zinc-500 dark:text-zinc-500">
          <span>Quick switcher</span>
          <kbd className="font-mono text-zinc-500 dark:text-zinc-400">⌘K / Ctrl+K</kbd>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-zinc-50 text-zinc-900 dark:bg-zinc-950 dark:text-zinc-100">
      {/* Desktop Left Sidebar */}
      <aside className="hidden lg:flex lg:flex-col w-64 shrink-0 border-r border-zinc-200 bg-zinc-50/90 dark:border-zinc-800 dark:bg-zinc-950 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer Sidebar */}
      {mobileNavOpen && (
        <div
          className="fixed inset-0 z-40 lg:hidden flex bg-zinc-950/50 backdrop-blur-[1px]"
          onClick={() => setMobileNavOpen(false)}
        >
          <aside
            className="w-72 max-w-[85vw] h-full bg-zinc-50 dark:bg-zinc-950 border-r border-zinc-200 dark:border-zinc-800 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex-1 min-w-0 flex flex-col min-h-screen">
        {/* Top Workbench Bar (Breadcrumb left, 2 compact actions right) */}
        <header className="sticky top-0 z-30 h-14 px-4 sm:px-6 flex items-center justify-between gap-4 border-b border-zinc-200 bg-white/90 backdrop-blur-sm dark:border-zinc-800 dark:bg-zinc-950/90">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden p-2 -ml-1.5 rounded-md text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-900"
              aria-label="Open tool navigation"
            >
              <Menu className="w-4 h-4" />
            </button>

            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="hidden sm:inline text-zinc-400 dark:text-zinc-500 whitespace-nowrap">
                LocalCraft DevBox
              </span>
              <span className="hidden sm:inline text-zinc-300 dark:text-zinc-700" aria-hidden="true">
                /
              </span>
              <h1 className="font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                {activeToolMeta.name}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium rounded-md border border-zinc-200 bg-zinc-50 text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100 transition-colors whitespace-nowrap shrink-0"
            >
              <Command className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">Switch Tool</span>
              <kbd className="font-mono text-[11px] text-zinc-400 dark:text-zinc-500">⌘K</kbd>
            </button>

            <button
              type="button"
              onClick={handleSharePresetUrl}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-zinc-900 text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200 transition-colors whitespace-nowrap shrink-0"
            >
              {shareFeedback ? (
                <>
                  <Check className="w-3.5 h-3.5 shrink-0" />
                  <span>{shareFeedback}</span>
                </>
              ) : (
                <>
                  <Link2 className="w-3.5 h-3.5 shrink-0" />
                  <span className="hidden sm:inline">Share Preset URL</span>
                  <span className="sm:hidden">Share</span>
                </>
              )}
            </button>
          </div>
        </header>

        {/* Active Tool Viewport */}
        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 max-w-[1360px] w-full mx-auto">
          <div className="mb-5">
            <p className="text-sm text-zinc-600 dark:text-zinc-400 max-w-3xl">
              {activeToolMeta.description}
            </p>
          </div>

          {activeTool === 'formatter' && (
            <DataFormatterTool
              initialSubTab={subTabRequest?.tool === 'formatter' ? subTabRequest.subTab : undefined}
              initialPreset={initialHashPreset?.tool === 'formatter' ? initialToolPreset : undefined}
              onExportStateChange={handleExportStateChange}
            />
          )}

          {activeTool === 'jwt' && (
            <JwtBase64Tool
              initialSubTab={subTabRequest?.tool === 'jwt' ? subTabRequest.subTab : undefined}
              initialPreset={initialHashPreset?.tool === 'jwt' ? initialToolPreset : undefined}
              onExportStateChange={handleExportStateChange}
            />
          )}

          {activeTool === 'regex' && (
            <RegexLabTool
              initialPreset={initialHashPreset?.tool === 'regex' ? initialToolPreset : undefined}
              onExportStateChange={handleExportStateChange}
            />
          )}

          {activeTool === 'crypto' && (
            <CryptoTool
              initialSubTab={subTabRequest?.tool === 'crypto' ? subTabRequest.subTab : undefined}
              onExportStateChange={handleExportStateChange}
            />
          )}

          {activeTool === 'margin' && (
            <MarginCalculatorTool
              initialPreset={initialHashPreset?.tool === 'margin' ? initialToolPreset : undefined}
              onExportStateChange={handleExportStateChange}
            />
          )}
        </main>

        {/* Subtle Privacy & Preset Export Footer */}
        <footer className="border-t border-zinc-200 dark:border-zinc-800/90 px-4 sm:px-6 lg:px-8 py-4 mt-auto">
          <div className="max-w-[1360px] mx-auto flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs text-zinc-500 dark:text-zinc-400">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <Shield className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span className="font-medium text-zinc-700 dark:text-zinc-300">100% Client-Side</span>
              <span aria-hidden="true">·</span>
              <span>Zero Telemetry</span>
              <span aria-hidden="true">·</span>
              <span>Works Offline</span>
            </div>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <button
                type="button"
                onClick={handleSharePresetUrl}
                className="inline-flex items-center gap-1.5 font-medium text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100 transition-colors whitespace-nowrap"
              >
                <Link2 className="w-3.5 h-3.5" />
                <span>Copy Shareable Preset URL</span>
              </button>
              <span aria-hidden="true" className="text-zinc-300 dark:text-zinc-700">·</span>
              <button
                type="button"
                onClick={handleExportPresetFile}
                className="inline-flex items-center gap-1.5 font-medium text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100 transition-colors whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export Preset JSON</span>
              </button>
            </div>
          </div>
        </footer>
      </div>

      {/* Cmd/Ctrl+K Command Palette */}
      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        activeTool={activeTool}
        isDark={isDark}
        onSelectTool={handleSelectTool}
        onToggleTheme={toggleTheme}
        onSharePreset={handleSharePresetUrl}
      />
    </div>
  );
}
