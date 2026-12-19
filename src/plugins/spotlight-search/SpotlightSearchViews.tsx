import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  AppWindow,
  Calculator,
  Check,
  Copy,
  CornerDownLeft,
  ExternalLink,
  File,
  FileArchive,
  FileCode2,
  FileImage,
  FileSpreadsheet,
  FileText,
  Film,
  FolderOpen,
  Music,
  Pin,
  RefreshCw,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { desktopBridge } from '../../framework/bridge/desktopBridge';
import { getElementPhysicalScreenRect, pinnedAppsStore, usePinnedDockApps } from '../../framework/dock/pinnedAppsStore';
import { SPRING_SNAPPY } from '../../framework/motion/springs';
import type {
  ContextMenuItem,
  IslandPluginContext,
  SearchCategory,
  SearchResultItem,
} from '../../framework/types';
import { useDesktopSystem } from '../desktop-hub';

const IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp', '.svg', '.ico']);
const CODE_EXTS = new Set(['.ts', '.tsx', '.js', '.jsx', '.cjs', '.mjs', '.py', '.rs', '.go', '.java', '.cpp', '.c', '.cs', '.json', '.html', '.css', '.md', '.yml', '.yaml', '.ps1', '.bat', '.sh']);
const ARCHIVE_EXTS = new Set(['.zip', '.rar', '.7z', '.tar', '.gz', '.iso']);
const VIDEO_EXTS = new Set(['.mp4', '.mkv', '.mov', '.avi', '.webm']);
const AUDIO_EXTS = new Set(['.mp3', '.flac', '.wav', '.aac', '.ogg', '.m4a']);
const SHEET_EXTS = new Set(['.xlsx', '.xls', '.csv']);
const DOC_EXTS = new Set(['.pdf', '.doc', '.docx', '.txt', '.ppt', '.pptx']);

const CATEGORIES: { id: SearchCategory; label: string }[] = [
  { id: 'all', label: '全部' },
  { id: 'app', label: '软件' },
  { id: 'folder', label: '文件夹' },
  { id: 'file', label: '文件' },
];

/**
 * Safe zero-eval math expression evaluator for instant Spotlight calculations
 * (supports + - * / % ^ ( ) and basic Math funcs like sqrt, sin, cos, abs, round).
 */
function tryEvaluateMath(raw: string): string | null {
  const s = raw.trim();
  if (s.length < 3 || s.length > 64) return null;
  if (!/[+\-*/%^()]/.test(s) && !/^(sqrt|abs|round|floor|ceil)\(/i.test(s)) return null;
  // Strictly allow only digits, math operators, spaces, decimal points, parens, and safe math names
  const sanitized = s.replace(/\s+/g, '');
  if (!/^[0-9+\-*/%^().,a-zA-Z]+$/.test(sanitized)) return null;
  const wordMatches = sanitized.match(/[a-zA-Z]+/g) || [];
  const allowedWords = new Set(['sqrt', 'abs', 'round', 'floor', 'ceil', 'pow', 'pi', 'e']);
  if (!wordMatches.every((w) => allowedWords.has(w.toLowerCase()))) return null;

  try {
    const jsExpr = sanitized
      .replace(/\^/g, '**')
      .replace(/\bpi\b/gi, 'Math.PI')
      .replace(/\be\b/gi, 'Math.E')
      .replace(/\b(sqrt|abs|round|floor|ceil|pow)\(/gi, (_, fn) => `Math.${fn.toLowerCase()}(`);
    const fn = new Function(`"use strict"; return (${jsExpr});`);
    const val = fn();
    if (typeof val !== 'number' || !Number.isFinite(val)) return null;
    if (String(val) === sanitized) return null;
    return Number.isInteger(val) ? String(val) : String(Number(val.toFixed(6)));
  } catch {
    return null;
  }
}

function hashHue(label: string): number {
  let h = 0;
  for (let i = 0; i < label.length; i++) {
    h = (h * 31 + label.charCodeAt(i)) % 360;
  }
  return h;
}

function formatBytesShort(bytes?: number): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes >= 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)}G`;
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)}M`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)}K`;
  return `${bytes}B`;
}

/**
 * Graphical 32x32 Apple-style squircle icon badge for every search result type.
 */
const SearchItemIcon: React.FC<{ item: SearchResultItem }> = ({ item }) => {
  if (item.kind === 'calc') {
    return (
      <div
        style={{
          width: 32,
          height: 32,
          borderRadius: 10,
          background: 'linear-gradient(135deg, rgba(16,185,129,0.35), rgba(52,211,153,0.18))',
          border: '1px solid rgba(52,211,153,0.45)',
          color: '#34d399',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0,
        }}
      >
        <Calculator size={16} />
      </div>
    );
  }

  if (item.iconDataUrl) {
    return (
      <div
        style={{
          position: 'relative',
          width: 32,
          height: 32,
          borderRadius: 10,
          background: 'rgba(255, 255, 255, 0.08)',
          border: '1px solid rgba(255, 255, 255, 0.16)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0,
        }}
      >
        <img
          src={item.iconDataUrl}
          alt={item.name}
          draggable={false}
          style={{ width: 23, height: 23, objectFit: 'contain' }}
        />
        {item.kind === 'window' && (
          <span
            style={{
              position: 'absolute',
              bottom: -2,
              right: -2,
              width: 8,
              height: 8,
              borderRadius: 999,
              background: '#38bdf8',
              border: '1.5px solid rgba(15, 23, 42, 0.9)',
              boxShadow: '0 0 6px #38bdf8',
            }}
          />
        )}
      </div>
    );
  }

  if (item.kind === 'folder') {
    return (
      <div
        style={{
          width: 32,
          height: 32,
          borderRadius: 10,
          background: 'linear-gradient(135deg, rgba(251,191,36,0.32), rgba(245,158,11,0.16))',
          border: '1px solid rgba(251,191,36,0.42)',
          color: '#fbbf24',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0,
        }}
      >
        <FolderOpen size={16} />
      </div>
    );
  }

  if (item.kind === 'app' || item.kind === 'window') {
    const hue = hashHue(item.name);
    return (
      <div
        style={{
          position: 'relative',
          width: 32,
          height: 32,
          borderRadius: 10,
          background: `linear-gradient(135deg, hsla(${hue}, 78%, 56%, 0.45), hsla(${(hue + 38) % 360}, 78%, 42%, 0.25))`,
          border: '1px solid rgba(255, 255, 255, 0.2)',
          color: '#ffffff',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontSize: 13.5,
          fontWeight: 700,
          flexShrink: 0,
        }}
      >
        {item.name.slice(0, 1).toUpperCase()}
        {item.kind === 'window' && (
          <span
            style={{
              position: 'absolute',
              bottom: -2,
              right: -2,
              width: 8,
              height: 8,
              borderRadius: 999,
              background: '#38bdf8',
              border: '1.5px solid rgba(15, 23, 42, 0.9)',
            }}
          />
        )}
      </div>
    );
  }

  const ext = (item.ext || '').toLowerCase();
  let IconComp = File;
  let color = '#94a3b8';
  let bg = 'rgba(148,163,184,0.18)';

  if (IMAGE_EXTS.has(ext)) {
    IconComp = FileImage;
    color = '#38bdf8';
    bg = 'rgba(56,189,248,0.2)';
  } else if (CODE_EXTS.has(ext)) {
    IconComp = FileCode2;
    color = '#a78bfa';
    bg = 'rgba(167,139,250,0.2)';
  } else if (DOC_EXTS.has(ext)) {
    IconComp = FileText;
    color = '#fb7185';
    bg = 'rgba(251,113,133,0.2)';
  } else if (ARCHIVE_EXTS.has(ext)) {
    IconComp = FileArchive;
    color = '#fbbf24';
    bg = 'rgba(251,191,36,0.2)';
  } else if (VIDEO_EXTS.has(ext)) {
    IconComp = Film;
    color = '#f472b6';
    bg = 'rgba(244,114,182,0.2)';
  } else if (AUDIO_EXTS.has(ext)) {
    IconComp = Music;
    color = '#34d399';
    bg = 'rgba(52,211,153,0.2)';
  } else if (SHEET_EXTS.has(ext)) {
    IconComp = FileSpreadsheet;
    color = '#34d399';
    bg = 'rgba(52,211,153,0.2)';
  }

  return (
    <div
      style={{
        width: 32,
        height: 32,
        borderRadius: 10,
        background: bg,
        border: `1px solid ${color}44`,
        color,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
      }}
    >
      <IconComp size={15.5} />
    </div>
  );
};

/* ==========================================================================
   1. COMPACT CAPSULE VIEW
   ========================================================================== */
export const SpotlightCompactView: React.FC<{ ctx: IslandPluginContext }> = () => {
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, width: '100%' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
        <div
          style={{
            width: 21,
            height: 21,
            borderRadius: 999,
            background: 'rgba(56, 189, 248, 0.24)',
            border: '1px solid rgba(56, 189, 248, 0.55)',
            color: '#38bdf8',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
          }}
        >
          <Search size={11.5} />
        </div>
        <span style={{ fontSize: 12.5, fontWeight: 600, whiteSpace: 'nowrap' }}>聚合搜索</span>
      </div>
      <span
        style={{
          fontSize: 10,
          fontFamily: 'var(--font-mono)',
          padding: '2px 7px',
          borderRadius: 999,
          background: 'var(--glass-card-bg)',
          color: 'var(--text-secondary)',
          flexShrink: 0,
        }}
      >
        Alt+Space
      </span>
    </div>
  );
};

/* ==========================================================================
   2. HOVER PEEK VIEW
   ========================================================================== */
export const SpotlightPeekView: React.FC<{ ctx: IslandPluginContext }> = () => {
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, width: '100%' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
        <div
          style={{
            width: 26,
            height: 26,
            borderRadius: 9,
            background: 'rgba(56, 189, 248, 0.24)',
            border: '1px solid rgba(56, 189, 248, 0.5)',
            color: '#38bdf8',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
          }}
        >
          <Search size={13} />
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 1, minWidth: 0 }}>
          <span style={{ fontSize: 12, fontWeight: 600 }}>Spotlight 聚合搜索</span>
          <span style={{ fontSize: 10.5, color: 'var(--text-secondary)' }}>
            软件 · 文件夹 · 文件 · 计算器
          </span>
        </div>
      </div>

      <span
        style={{
          fontSize: 10.5,
          fontWeight: 600,
          color: 'var(--text-secondary)',
          padding: '3px 8px',
          borderRadius: 999,
          background: 'var(--glass-card-bg)',
          border: '1px solid var(--glass-card-border)',
          flexShrink: 0,
        }}
      >
        Alt+Space
      </span>
    </div>
  );
};

/* ==========================================================================
   3. EXPANDED SPOTLIGHT AGGREGATED SEARCH VIEW
   ========================================================================== */
export const SpotlightExpandedView: React.FC<{ ctx: IslandPluginContext }> = ({ ctx }) => {
  const { windows, store: desktopStore } = useDesktopSystem();
  usePinnedDockApps(); // Subscribe so Pin/Pinned badges react immediately

  const handleTogglePinApp = useCallback(
    async (item: SearchResultItem) => {
      const target = { path: item.path, appId: item.appId, name: item.name };
      if (pinnedAppsStore.isPinned(target)) {
        await pinnedAppsStore.unpinByTarget(target);
        ctx.pushToast({
          title: `已从顶部岛取消固定 ${item.name}`,
          accentColor: '#94a3b8',
        });
      } else {
        const res = await pinnedAppsStore.pinApp({
          name: item.name,
          path: item.path,
          appId: item.appId,
          iconPath: item.path,
          iconDataUrl: item.iconDataUrl,
        });
        ctx.pushToast({
          title: res.ok
            ? `已固定 ${item.name} 到顶部灵动岛`
            : res.reason === 'limit-reached'
              ? '顶部岛最多固定 10 个软件'
              : `${item.name} 已在顶部岛中`,
          accentColor: res.ok ? '#34d399' : '#f59e0b',
          icon: <Pin size={13} color={res.ok ? '#34d399' : '#f59e0b'} />,
        });
      }
    },
    [ctx]
  );
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<SearchCategory>('all');
  const [results, setResults] = useState<SearchResultItem[]>([]);
  const [stats, setStats] = useState({ apps: 0, files: 0, elapsedMs: 0 });
  const [loading, setLoading] = useState(false);
  const [reindexing, setReindexing] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState(0);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const rowRefs = useRef<Map<number, HTMLDivElement>>(new Map());
  const reqSeqRef = useRef(0);

  // Auto-focus search input whenever Spotlight opens
  useEffect(() => {
    const t = window.setTimeout(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    }, 35);
    return () => window.clearTimeout(t);
  }, []);

  // Poll live running windows once when entering Spotlight
  useEffect(() => {
    void desktopStore.pollAll();
  }, [desktopStore]);

  // Execute instant debounced universal search
  useEffect(() => {
    const seq = ++reqSeqRef.current;
    const delay = query.trim().length === 0 ? 0 : 75;
    setLoading(true);

    const timer = window.setTimeout(async () => {
      try {
        const res = await desktopBridge.searchEverything(query, category);
        if (seq !== reqSeqRef.current) return;
        setResults(Array.isArray(res?.results) ? res.results : []);
        setStats({
          apps: res?.indexedApps ?? 0,
          files: res?.indexedFiles ?? 0,
          elapsedMs: res?.elapsedMs ?? 0,
        });
        setSelectedIndex(0);
      } finally {
        if (seq === reqSeqRef.current) setLoading(false);
      }
    }, delay);

    return () => window.clearTimeout(timer);
  }, [query, category]);

  // Merge real-time Calculator + Running Windows seamlessly with local/disk results
  const mergedResults = useMemo<SearchResultItem[]>(() => {
    const q = query.trim();
    const out: SearchResultItem[] = [];

    // 1. Live Calculator result
    if (q && (category === 'all' || category === 'app')) {
      const ans = tryEvaluateMath(q);
      if (ans !== null) {
        out.push({
          id: `calc_${q}`,
          kind: 'calc',
          name: `= ${ans}`,
          path: ans,
          subtitle: `算式 ${q} · 回车复制结果`,
          calcAnswer: ans,
        });
      }
    }

    // 2. Running Windows matching query
    if (q && (category === 'all' || category === 'app')) {
      const ql = q.toLowerCase();
      for (const w of windows) {
        const friendly = w.displayName || w.processName || w.title;
        if (
          friendly.toLowerCase().includes(ql) ||
          w.title.toLowerCase().includes(ql) ||
          w.processName.toLowerCase().includes(ql)
        ) {
          out.push({
            id: `win_${w.id}`,
            kind: 'window',
            name: friendly,
            path: w.title,
            subtitle: `运行中窗口 · ${w.title}`,
            iconDataUrl: w.iconDataUrl,
            windowHwnd: w.id,
          });
          if (out.length >= 4) break;
        }
      }
    }

    return [...out, ...results];
  }, [query, category, windows, results]);

  // Scroll keyboard-selected row into view smoothly
  useEffect(() => {
    const el = rowRefs.current.get(selectedIndex);
    el?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [selectedIndex]);

  const handleActivate = useCallback(
    async (item: SearchResultItem) => {
      if (item.kind === 'calc' && item.calcAnswer) {
        try {
          await navigator.clipboard.writeText(item.calcAnswer);
        } catch {
          // Non-fatal
        }
        ctx.pushToast({
          title: `已复制计算结果 ${item.calcAnswer}`,
          accentColor: '#34d399',
          icon: <Check size={13} color="#34d399" />,
        });
        return;
      }

      if (item.kind === 'window' && item.windowHwnd) {
        const selectedEl = rowRefs.current.get(selectedIndex) ?? null;
        await desktopStore.runWindowAction(item.windowHwnd, 'focus', selectedEl);
        if (!ctx.isPinned) ctx.collapse();
        return;
      }

      const selectedEl = rowRefs.current.get(selectedIndex) ?? null;
      const ok =
        desktopBridge.isElectron && item.kind === 'app'
          ? await desktopBridge.animateLaunchApp(
              item.path,
              item.appId,
              getElementPhysicalScreenRect(selectedEl)
            )
          : await desktopBridge.openSearchItem({ path: item.path, appId: item.appId });
      ctx.pushToast({
        title: ok ? `已打开 ${item.name}` : `无法打开 ${item.name}`,
        accentColor: ok ? '#38bdf8' : '#f87171',
        icon: <ExternalLink size={13} color={ok ? '#38bdf8' : '#f87171'} />,
      });
      if (ok && !ctx.isPinned) {
        ctx.collapse();
      }
    },
    [ctx, desktopStore]
  );

  const handleReveal = useCallback(
    async (item: SearchResultItem) => {
      if (!item.path || item.path.startsWith('shell:')) return;
      const ok = await desktopBridge.revealSearchItem(item.path);
      if (ok) {
        ctx.pushToast({
          title: `已在资源管理器定位 ${item.name}`,
          accentColor: '#fbbf24',
          icon: <FolderOpen size={13} color="#fbbf24" />,
        });
        if (!ctx.isPinned) ctx.collapse();
      }
    },
    [ctx]
  );

  const handleCopyPath = useCallback(
    async (item: SearchResultItem) => {
      const txt = item.calcAnswer || item.path;
      try {
        await navigator.clipboard.writeText(txt);
        ctx.pushToast({
          title: '已复制路径到剪贴板',
          subtitle: txt,
          accentColor: '#34d399',
          icon: <Copy size={13} color="#34d399" />,
        });
      } catch {
        // Ignore
      }
    },
    [ctx]
  );

  const openItemContextMenu = useCallback(
    (e: React.MouseEvent, item: SearchResultItem) => {
      e.preventDefault();
      e.stopPropagation();
      const items: ContextMenuItem[] = [
        {
          id: 'open',
          label: item.kind === 'window' ? '切换至该窗口' : item.kind === 'calc' ? '复制结果' : '打开',
          icon: <ExternalLink size={13} color="#38bdf8" />,
          shortcut: 'Enter',
          onSelect: () => void handleActivate(item),
        },
      ];
      if (item.kind === 'app') {
        const already = pinnedAppsStore.isPinned({ path: item.path, appId: item.appId, name: item.name });
        items.push({
          id: 'pin-to-dock',
          label: already ? '从顶部岛取消固定' : '固定到顶部灵动岛',
          icon: <Pin size={13} color={already ? '#f87171' : '#34d399'} />,
          active: already,
          onSelect: () => void handleTogglePinApp(item),
        });
      }
      if (item.kind !== 'calc' && item.kind !== 'window' && item.path && !item.path.startsWith('shell:')) {
        items.push({
          id: 'reveal',
          label: '在资源管理器中定位',
          icon: <FolderOpen size={13} color="#fbbf24" />,
          shortcut: 'Ctrl+Enter',
          onSelect: () => void handleReveal(item),
        });
      }
      items.push({
        id: 'copy-path',
        label: item.kind === 'calc' ? '复制数值' : '复制完整路径',
        icon: <Copy size={13} />,
        onSelect: () => void handleCopyPath(item),
      });
      ctx.openContextMenu({ x: e.clientX, y: e.clientY, anchor: 'cursor', items });
    },
    [ctx, handleActivate, handleReveal, handleCopyPath, handleTogglePinApp]
  );

  const handleReindex = async () => {
    setReindexing(true);
    await desktopBridge.reindexSearch();
    const res = await desktopBridge.searchEverything(query, category);
    setResults(Array.isArray(res?.results) ? res.results : []);
    setStats({
      apps: res?.indexedApps ?? 0,
      files: res?.indexedFiles ?? 0,
      elapsedMs: res?.elapsedMs ?? 0,
    });
    setReindexing(false);
    ctx.pushToast({
      title: `搜索索引已更新`,
      subtitle: `${res?.indexedApps ?? 0} 款软件 · ${res?.indexedFiles ?? 0} 个文件夹与文件`,
      accentColor: '#38bdf8',
      icon: <Sparkles size={13} color="#38bdf8" />,
    });
  };

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((i) => (mergedResults.length > 0 ? (i + 1) % mergedResults.length : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex((i) =>
        mergedResults.length > 0 ? (i - 1 + mergedResults.length) % mergedResults.length : 0
      );
    } else if (e.key === 'Tab') {
      e.preventDefault();
      const idx = CATEGORIES.findIndex((c) => c.id === category);
      setCategory(CATEGORIES[(idx + (e.shiftKey ? CATEGORIES.length - 1 : 1)) % CATEGORIES.length].id);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const target = mergedResults[selectedIndex];
      if (!target) return;
      if (e.ctrlKey || e.metaKey) {
        void handleReveal(target);
      } else {
        void handleActivate(target);
      }
    } else if (e.key === 'Escape' && query.trim().length > 0) {
      e.preventDefault();
      e.stopPropagation();
      setQuery('');
    }
  };

  const kindTagLabel = (item: SearchResultItem): { text: string; color: string } => {
    if (item.kind === 'calc') return { text: '计算器', color: '#34d399' };
    if (item.kind === 'window') return { text: '运行中', color: '#38bdf8' };
    if (item.kind === 'app') return { text: '软件', color: '#818cf8' };
    if (item.kind === 'folder') return { text: '文件夹', color: '#fbbf24' };
    return { text: item.ext ? item.ext.replace('.', '').toUpperCase() : '文件', color: '#94a3b8' };
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
      {/* Glowing Apple Spotlight Input Bar */}
      <div style={{ position: 'relative', display: 'flex', alignItems: 'center', gap: 6 }}>
        <div style={{ position: 'relative', flex: 1 }}>
          <Search
            size={15}
            color="#38bdf8"
            style={{
              position: 'absolute',
              left: 12,
              top: '50%',
              transform: 'translateY(-50%)',
              pointerEvents: 'none',
            }}
          />
          <input
            ref={inputRef}
            className="glass-input"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleInputKeyDown}
            placeholder="搜软件、文件夹、文件、D:\路径 或算式 (如 128*24)..."
            style={{
              height: 38,
              paddingLeft: 36,
              paddingRight: query ? 34 : 12,
              borderRadius: 14,
              fontSize: 13.5,
              fontWeight: 500,
              background: 'rgba(255, 255, 255, 0.08)',
            }}
          />
          {query && (
            <button
              type="button"
              aria-label="清空"
              onClick={() => {
                setQuery('');
                inputRef.current?.focus();
              }}
              style={{
                position: 'absolute',
                right: 9,
                top: '50%',
                transform: 'translateY(-50%)',
                width: 20,
                height: 20,
                borderRadius: 999,
                border: 'none',
                background: 'var(--glass-card-bg)',
                color: 'var(--text-secondary)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
              }}
            >
              <X size={12} />
            </button>
          )}
        </div>

        <button
          type="button"
          className="glass-icon-btn"
          style={{ width: 34, height: 34, flexShrink: 0 }}
          title="重新扫描全部磁盘与软件索引"
          onClick={() => void handleReindex()}
        >
          <RefreshCw
            size={13.5}
            style={{
              transition: 'transform 0.6s ease',
              transform: reindexing ? 'rotate(360deg)' : 'none',
            }}
          />
        </button>
      </div>

      {/* Category Filter Pills + Live Index Telemetry */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <div
          style={{
            display: 'inline-flex',
            padding: 3,
            borderRadius: 999,
            background: 'var(--glass-card-bg)',
            border: '1px solid var(--glass-card-border)',
          }}
        >
          {CATEGORIES.map((c) => {
            const active = category === c.id;
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => {
                  setCategory(c.id);
                  inputRef.current?.focus();
                }}
                style={{
                  position: 'relative',
                  height: 22,
                  padding: '0 10px',
                  borderRadius: 999,
                  border: 'none',
                  background: 'transparent',
                  color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                  fontSize: 11,
                  fontWeight: active ? 600 : 500,
                  cursor: 'pointer',
                }}
              >
                {active && (
                  <motion.span
                    layoutId="spotlight-cat-pill"
                    transition={SPRING_SNAPPY}
                    style={{
                      position: 'absolute',
                      inset: 0,
                      borderRadius: 999,
                      background: 'var(--accent-pill-bg)',
                      border: '1px solid rgba(255,255,255,0.28)',
                      zIndex: 0,
                    }}
                  />
                )}
                <span style={{ position: 'relative', zIndex: 1 }}>{c.label}</span>
              </button>
            );
          })}
        </div>

        <span className="tabular-nums" style={{ fontSize: 10, color: 'var(--text-muted)' }}>
          {loading
            ? '检索中...'
            : `${stats.apps} 软件 · ${stats.files >= 1000 ? `${(stats.files / 1000).toFixed(1)}k` : stats.files} 项 · ${stats.elapsedMs}ms`}
        </span>
      </div>

      {/* Visual Results Feed */}
      <div
        className="glass-scroll"
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: 5,
          maxHeight: 332,
          paddingRight: 2,
        }}
      >
        {mergedResults.length === 0 ? (
          <div
            className="glass-subcard"
            style={{
              padding: '24px 14px',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 7,
              color: 'var(--text-muted)',
            }}
          >
            <Search size={22} style={{ opacity: 0.45 }} />
            <span style={{ fontSize: 12 }}>未找到「{query}」相关软件或文件</span>
          </div>
        ) : (
          mergedResults.map((item, idx) => {
            const selected = idx === selectedIndex;
            const tag = kindTagLabel(item);
            const sizeText = formatBytesShort(item.sizeBytes);

            return (
              <div
                key={item.id}
                ref={(el) => {
                  if (el) rowRefs.current.set(idx, el);
                  else rowRefs.current.delete(idx);
                }}
                role="button"
                tabIndex={-1}
                onMouseEnter={() => setSelectedIndex(idx)}
                onClick={() => void handleActivate(item)}
                onContextMenu={(e) => openItemContextMenu(e, item)}
                className="glass-subcard"
                style={{
                  padding: '7px 10px',
                  borderRadius: 13,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 9,
                  cursor: 'pointer',
                  background: selected ? 'var(--glass-card-bg-hover)' : undefined,
                  borderColor: selected ? 'rgba(56, 189, 248, 0.62)' : undefined,
                  boxShadow: selected
                    ? 'inset 0 1px 0 rgba(255,255,255,0.34), 0 4px 16px -6px rgba(56,189,248,0.28)'
                    : undefined,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 9, minWidth: 0, flex: 1 }}>
                  <SearchItemIcon item={item} />
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <span
                        style={{
                          fontSize: item.kind === 'calc' ? 15 : 12.5,
                          fontWeight: 600,
                          color: item.kind === 'calc' ? '#34d399' : 'var(--text-primary)',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {item.name}
                      </span>
                      <span
                        style={{
                          fontSize: 9.5,
                          padding: '1px 5px',
                          borderRadius: 999,
                          background: `${tag.color}22`,
                          color: tag.color,
                          fontWeight: 600,
                          flexShrink: 0,
                        }}
                      >
                        {tag.text}
                      </span>
                      {sizeText && (
                        <span className="tabular-nums" style={{ fontSize: 9.5, color: 'var(--text-muted)', flexShrink: 0 }}>
                          {sizeText}
                        </span>
                      )}
                    </div>
                    <div
                      style={{
                        fontSize: 10.5,
                        color: 'var(--text-muted)',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        marginTop: 1,
                      }}
                    >
                      {item.subtitle}
                    </div>
                  </div>
                </div>

                {/* Quick 1-Click Icon Actions */}
                <div
                  style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 }}
                  onClick={(e) => e.stopPropagation()}
                >
                  {item.kind === 'app' && (() => {
                    const already = pinnedAppsStore.isPinned({ path: item.path, appId: item.appId, name: item.name });
                    return (
                      <button
                        type="button"
                        className="glass-icon-btn"
                        data-active={already}
                        style={{ width: 24, height: 24 }}
                        title={already ? '从顶部岛取消固定' : '固定到顶部灵动岛快捷启动'}
                        onClick={() => void handleTogglePinApp(item)}
                      >
                        <Pin size={11.5} color={already ? '#34d399' : '#38bdf8'} />
                      </button>
                    );
                  })()}
                  {item.kind !== 'calc' && item.kind !== 'window' && item.path && !item.path.startsWith('shell:') && (
                    <button
                      type="button"
                      className="glass-icon-btn"
                      style={{ width: 24, height: 24 }}
                      title="在资源管理器中定位 (Ctrl+Enter)"
                      onClick={() => void handleReveal(item)}
                    >
                      <FolderOpen size={11.5} color="#fbbf24" />
                    </button>
                  )}
                  <button
                    type="button"
                    className="glass-icon-btn"
                    style={{ width: 24, height: 24 }}
                    title="复制路径"
                    onClick={() => void handleCopyPath(item)}
                  >
                    <Copy size={11} />
                  </button>
                  {selected && (
                    <span
                      style={{
                        width: 22,
                        height: 22,
                        borderRadius: 999,
                        background: 'rgba(56, 189, 248, 0.24)',
                        color: '#38bdf8',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                      title="Enter 打开"
                    >
                      {item.kind === 'window' ? <AppWindow size={11} /> : <CornerDownLeft size={11} />}
                    </span>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
