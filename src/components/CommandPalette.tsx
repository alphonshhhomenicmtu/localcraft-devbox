import {
  ArrowRight,
  Braces,
  Calculator,
  KeyRound,
  Link2,
  Moon,
  Regex,
  Search,
  ShieldCheck,
  Sun,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { TOOLS, ToolId } from '../types';

export interface CommandAction {
  id: string;
  label: string;
  category: 'Tools' | 'Sub-Views' | 'Workspace';
  description: string;
  keywords: string;
  shortcut?: string;
  icon: 'formatter' | 'jwt' | 'regex' | 'crypto' | 'margin' | 'theme' | 'share';
  run: () => void;
}

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  activeTool: ToolId;
  isDark: boolean;
  onSelectTool: (tool: ToolId, subTab?: string) => void;
  onToggleTheme: () => void;
  onSharePreset: () => void;
}

export function CommandPalette({
  open,
  onClose,
  activeTool,
  isDark,
  onSelectTool,
  onToggleTheme,
  onSharePreset,
}: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const actions = useMemo<CommandAction[]>(() => {
    const toolItems: CommandAction[] = TOOLS.map((tool) => ({
      id: `tool-${tool.id}`,
      label: tool.name,
      category: 'Tools',
      description: tool.description,
      keywords: tool.keywords.join(' '),
      shortcut: `Alt+${tool.shortcut}`,
      icon: tool.id,
      run: () => onSelectTool(tool.id),
    }));

    const subViewItems: CommandAction[] = [
      {
        id: 'sub-diff',
        label: 'Open Schema Diff (Side-by-Side)',
        category: 'Sub-Views',
        description: 'Compare two JSON, YAML, or CSV structures key by key.',
        keywords: 'schema diff compare added removed changed json yaml',
        icon: 'formatter',
        run: () => onSelectTool('formatter', 'diff'),
      },
      {
        id: 'sub-base64',
        label: 'Open Base64 / Base64URL / Hex Converter',
        category: 'Sub-Views',
        description: 'Bidirectional UTF-8, Base64, Base64URL, and Hexadecimal encoding.',
        keywords: 'base64 base64url hex utf8 encode decode',
        icon: 'jwt',
        run: () => onSelectTool('jwt', 'encoding'),
      },
      {
        id: 'sub-hmac',
        label: 'Open HMAC-SHA256 Verifier',
        category: 'Sub-Views',
        description: 'Generate and constant-time verify HMAC-SHA256 signatures locally.',
        keywords: 'hmac sha256 verify signature secret crypto',
        icon: 'crypto',
        run: () => onSelectTool('crypto', 'hmac'),
      },
      {
        id: 'sub-uuid',
        label: 'Open UUID v4 & Entropy Passphrase Generator',
        category: 'Sub-Views',
        description: 'Bulk CSPRNG UUID v4 and Diceware / random password generator.',
        keywords: 'uuid v4 password passphrase diceware entropy',
        icon: 'crypto',
        run: () => onSelectTool('crypto', 'secrets'),
      },
    ];

    const workspaceItems: CommandAction[] = [
      {
        id: 'action-theme',
        label: isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode',
        category: 'Workspace',
        description: 'Toggle workbench color theme.',
        keywords: 'theme dark light appearance mode',
        icon: 'theme',
        run: () => onToggleTheme(),
      },
      {
        id: 'action-share',
        label: 'Copy Shareable Preset URL',
        category: 'Workspace',
        description: 'Encode the current tool state into a client-side URL hash.',
        keywords: 'share export link preset url hash bookmark',
        icon: 'share',
        run: () => onSharePreset(),
      },
    ];

    return [...toolItems, ...subViewItems, ...workspaceItems];
  }, [isDark, onSelectTool, onSharePreset, onToggleTheme]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return actions;
    return actions.filter(
      (a) =>
        a.label.toLowerCase().includes(q) ||
        a.description.toLowerCase().includes(q) ||
        a.keywords.toLowerCase().includes(q) ||
        a.category.toLowerCase().includes(q)
    );
  }, [actions, query]);

  useEffect(() => {
    if (open) {
      setQuery('');
      setSelectedIndex(0);
      setTimeout(() => inputRef.current?.focus(), 10);
    }
  }, [open]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedIndex((prev) => (filtered.length ? (prev + 1) % filtered.length : 0));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedIndex((prev) => (filtered.length ? (prev - 1 + filtered.length) % filtered.length : 0));
      } else if (e.key === 'Enter' && filtered[selectedIndex]) {
        e.preventDefault();
        filtered[selectedIndex].run();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, filtered, selectedIndex, onClose]);

  if (!open) return null;

  const renderIcon = (icon: CommandAction['icon']) => {
    const cls = 'w-4 h-4 shrink-0 text-zinc-500 dark:text-zinc-400';
    switch (icon) {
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
      case 'theme':
        return isDark ? <Sun className={cls} /> : <Moon className={cls} />;
      case 'share':
        return <Link2 className={cls} />;
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-zinc-950/50 backdrop-blur-[2px] px-4 pt-[12vh]"
      role="dialog"
      aria-modal="true"
      aria-label="Quick Tool Switcher"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl rounded-xl border border-zinc-200 bg-white shadow-2xl dark:border-zinc-800 dark:bg-zinc-900 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 border-b border-zinc-200 dark:border-zinc-800 px-4 py-3">
          <Search className="w-4 h-4 text-zinc-400 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to tool, sub-view, or workspace action…"
            className="w-full bg-transparent text-sm text-zinc-900 placeholder:text-zinc-400 focus:outline-none dark:text-zinc-100 dark:placeholder:text-zinc-500"
          />
          <kbd className="hidden sm:inline-block font-mono text-[11px] text-zinc-400 dark:text-zinc-500 border border-zinc-200 dark:border-zinc-800 rounded px-1.5 py-0.5 shrink-0">
            ESC
          </kbd>
        </div>

        <div className="max-h-[380px] overflow-y-auto py-2">
          {filtered.length === 0 ? (
            <div className="px-4 py-8 text-center text-sm text-zinc-500 dark:text-zinc-400">
              No tools or commands match “{query}”.
            </div>
          ) : (
            filtered.map((item, idx) => {
              const isSelected = idx === selectedIndex;
              const isActiveTool = item.id === `tool-${activeTool}`;
              return (
                <button
                  key={item.id}
                  type="button"
                  onMouseEnter={() => setSelectedIndex(idx)}
                  onClick={() => {
                    item.run();
                    onClose();
                  }}
                  className={`w-full flex items-center justify-between gap-4 px-4 py-2.5 text-left transition-colors ${
                    isSelected
                      ? 'bg-zinc-100 dark:bg-zinc-800/90'
                      : 'hover:bg-zinc-50 dark:hover:bg-zinc-800/40'
                  }`}
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="mt-0.5">{renderIcon(item.icon)}</div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-medium text-zinc-900 dark:text-zinc-100 truncate">
                          {item.label}
                        </span>
                        {isActiveTool && (
                          <span className="text-xs text-blue-600 dark:text-blue-400 font-medium whitespace-nowrap">
                            · Active
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate mt-0.5">
                        {item.description}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {item.shortcut && (
                      <kbd className="font-mono text-[11px] text-zinc-400 dark:text-zinc-500">
                        {item.shortcut}
                      </kbd>
                    )}
                    {isSelected && <ArrowRight className="w-3.5 h-3.5 text-zinc-400" />}
                  </div>
                </button>
              );
            })
          )}
        </div>

        <div className="flex items-center justify-between border-t border-zinc-200 dark:border-zinc-800 px-4 py-2 text-xs text-zinc-500 dark:text-zinc-400 bg-zinc-50/70 dark:bg-zinc-950/60">
          <span>Use ↑↓ to navigate · Enter to open</span>
          <span className="font-mono">LocalCraft DevBox</span>
        </div>
      </div>
    </div>
  );
}
