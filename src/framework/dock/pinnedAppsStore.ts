import { useEffect, useState } from 'react';
import { desktopBridge } from '../bridge/desktopBridge';
import { desktopBackdropStore } from '../optical/desktopBackdropStore';
import type { InstalledAppInfo, PinnedDockApp, RunningWindowInfo, ScreenOriginRect } from '../types';

export function getElementPhysicalScreenRect(el?: HTMLElement | null): ScreenOriginRect {
  const opt = desktopBackdropStore.getState();
  const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
  if (el) {
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) {
      return {
        x: Math.round((opt.winX + r.left) * dpr),
        y: Math.round((opt.winY + r.top) * dpr),
        width: Math.max(28, Math.round(r.width * dpr)),
        height: Math.max(28, Math.round(r.height * dpr)),
      };
    }
  }
  return {
    x: Math.round((opt.winX + opt.winWidth / 2 - 16) * dpr),
    y: Math.round((opt.winY + 14) * dpr),
    width: Math.round(32 * dpr),
    height: Math.round(32 * dpr),
  };
}

const CONFIG_KEY = 'pinned_dock_apps_v1';
const MAX_PINNED_APPS = 10;

interface PersistedDockConfig {
  initialized: boolean;
  items: PinnedDockApp[];
}

function normalizeKey(str?: string): string {
  return String(str || '')
    .trim()
    .toLowerCase()
    .replace(/\.exe$/i, '')
    .replace(/\.lnk$/i, '');
}

function deriveProcessHint(name: string, targetPath: string): string {
  const lowerPath = targetPath.toLowerCase();
  if (lowerPath === 'explorer' || lowerPath.includes('explorer.exe')) return 'explorer';
  if (lowerPath === 'edge' || lowerPath.includes('msedge')) return 'msedge';
  if (lowerPath === 'vscode' || lowerPath === 'code' || lowerPath.includes('visual studio code')) return 'code';
  if (lowerPath === 'terminal' || lowerPath === 'wt' || lowerPath.includes('windowsterminal')) return 'windowsterminal';
  const base = targetPath.split(/[\\/]/).pop() || name;
  return normalizeKey(base);
}

const SYSTEM_QUICK_APPS: InstalledAppInfo[] = [
  {
    id: 'sys_explorer',
    name: '文件资源管理器',
    path: 'C:\\Windows\\explorer.exe',
    subtitle: 'Windows 系统',
    iconPath: 'C:\\Windows\\explorer.exe',
  },
  {
    id: 'sys_terminal',
    name: 'Windows Terminal',
    path: 'terminal',
    subtitle: '终端命令行',
  },
  {
    id: 'sys_taskmgr',
    name: '任务管理器',
    path: 'C:\\Windows\\System32\\Taskmgr.exe',
    subtitle: '系统工具',
    iconPath: 'C:\\Windows\\System32\\Taskmgr.exe',
  },
  {
    id: 'sys_calc',
    name: '计算器',
    path: 'calc',
    subtitle: '系统工具',
  },
  {
    id: 'sys_settings',
    name: '系统设置',
    path: 'settings',
    subtitle: 'Windows 设置',
  },
];

const STARTER_PATTERNS: RegExp[] = [
  /google chrome|microsoft edge/i,
  /visual studio code|antigravity/i,
  /微信|wechat|qq(?!音乐)/i,
  /windows terminal|powershell/i,
];

class PinnedAppsStore {
  private items: PinnedDockApp[] = [];
  private initialized = false;
  private loading = false;
  private listeners = new Set<() => void>();

  constructor() {
    if (typeof window !== 'undefined') {
      void this.init();
    }
  }

  private async init() {
    if (this.initialized || this.loading) return;
    this.loading = true;
    try {
      const saved = (await desktopBridge.readConfig(CONFIG_KEY)) as PersistedDockConfig | null;
      if (saved && typeof saved === 'object' && saved.initialized && Array.isArray(saved.items)) {
        this.items = saved.items.slice(0, MAX_PINNED_APPS);
        this.initialized = true;
        this.emit();
        void this.hydrateMissingIcons();
        return;
      }

      // First run: auto-seed up to 4 REAL installed apps on the user's PC (no fake dead links)
      const installed = await desktopBridge.listInstalledApps('', 80);
      const seeded: PinnedDockApp[] = [];
      const usedNames = new Set<string>();

      // Always include File Explorer first
      const explorerEntry = SYSTEM_QUICK_APPS[0];
      seeded.push({
        id: 'pin_sys_explorer',
        name: explorerEntry.name,
        path: desktopBridge.isElectron ? explorerEntry.path : 'explorer',
        processHint: 'explorer',
        iconPath: explorerEntry.iconPath,
      });
      usedNames.add(normalizeKey(explorerEntry.name));

      for (const pat of STARTER_PATTERNS) {
        if (seeded.length >= 4) break;
        const match = installed.find((a) => pat.test(a.name) && !usedNames.has(normalizeKey(a.name)));
        if (match) {
          usedNames.add(normalizeKey(match.name));
          seeded.push({
            id: `pin_${Date.now()}_${seeded.length}`,
            name: match.name,
            path: match.path,
            appId: match.appId,
            processHint: deriveProcessHint(match.name, match.path),
            iconPath: match.iconPath || match.path,
            iconDataUrl: match.iconDataUrl,
          });
        }
      }

      // Fallback in browser preview mode
      if (!desktopBridge.isElectron && seeded.length < 3) {
        for (const fallback of [
          { id: 'pin_edge', name: 'Microsoft Edge', path: 'edge', processHint: 'msedge' },
          { id: 'pin_vscode', name: 'Visual Studio Code', path: 'vscode', processHint: 'code' },
          { id: 'pin_wt', name: 'Windows Terminal', path: 'terminal', processHint: 'windowsterminal' },
        ]) {
          if (!usedNames.has(normalizeKey(fallback.name))) {
            seeded.push(fallback);
          }
        }
      }

      this.items = seeded.slice(0, MAX_PINNED_APPS);
      this.initialized = true;
      await this.persist();
      this.emit();
      void this.hydrateMissingIcons();
    } catch {
      this.initialized = true;
    } finally {
      this.loading = false;
    }
  }

  private async hydrateMissingIcons() {
    if (!desktopBridge.isElectron) return;
    const missing = this.items.filter((it) => !it.iconDataUrl && (it.iconPath || /^[a-zA-Z]:\\/.test(it.path)));
    if (missing.length === 0) return;
    const paths = missing.map((it) => it.iconPath || it.path);
    try {
      const icons = await desktopBridge.extractIconsForPaths(paths);
      let changed = false;
      this.items = this.items.map((it) => {
        const key = it.iconPath || it.path;
        if (!it.iconDataUrl && icons[key]) {
          changed = true;
          return { ...it, iconDataUrl: icons[key] };
        }
        return it;
      });
      if (changed) {
        await this.persist();
        this.emit();
      }
    } catch {
      // Non-fatal
    }
  }

  private async persist() {
    const payload: PersistedDockConfig = {
      initialized: true,
      items: this.items,
    };
    await desktopBridge.writeConfig(CONFIG_KEY, payload);
  }

  getItems(): PinnedDockApp[] {
    return this.items;
  }

  getSystemQuickApps(): InstalledAppInfo[] {
    return SYSTEM_QUICK_APPS;
  }

  isPinned(target: { path?: string; appId?: string; name?: string }): boolean {
    const p = normalizeKey(target.path);
    const aid = normalizeKey(target.appId);
    const n = normalizeKey(target.name);
    return this.items.some((it) => {
      if (aid && it.appId && normalizeKey(it.appId) === aid) return true;
      if (p && normalizeKey(it.path) === p) return true;
      if (n && normalizeKey(it.name) === n) return true;
      return false;
    });
  }

  async pinApp(input: {
    name: string;
    path: string;
    appId?: string;
    processHint?: string;
    iconPath?: string;
    iconDataUrl?: string;
  }): Promise<{ ok: boolean; reason?: string; item?: PinnedDockApp }> {
    if (this.isPinned(input)) {
      return { ok: false, reason: 'already-pinned' };
    }
    if (this.items.length >= MAX_PINNED_APPS) {
      return { ok: false, reason: 'limit-reached' };
    }

    const cleanName = input.name.trim() || '应用';
    const next: PinnedDockApp = {
      id: `pin_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: cleanName,
      path: input.path,
      appId: input.appId,
      processHint: input.processHint || deriveProcessHint(cleanName, input.path),
      iconPath: input.iconPath || (/^[a-zA-Z]:\\/.test(input.path) ? input.path : undefined),
      iconDataUrl: input.iconDataUrl,
    };

    this.items = [...this.items, next];
    await this.persist();
    this.emit();

    if (!next.iconDataUrl && next.iconPath && desktopBridge.isElectron) {
      void this.hydrateMissingIcons();
    }
    return { ok: true, item: next };
  }

  async unpinApp(id: string): Promise<void> {
    this.items = this.items.filter((it) => it.id !== id);
    await this.persist();
    this.emit();
  }

  async unpinByTarget(target: { path?: string; appId?: string; name?: string }): Promise<void> {
    const p = normalizeKey(target.path);
    const aid = normalizeKey(target.appId);
    const n = normalizeKey(target.name);
    this.items = this.items.filter((it) => {
      if (aid && it.appId && normalizeKey(it.appId) === aid) return false;
      if (p && normalizeKey(it.path) === p) return false;
      if (n && normalizeKey(it.name) === n) return false;
      return true;
    });
    await this.persist();
    this.emit();
  }

  async moveApp(id: string, delta: -1 | 1): Promise<void> {
    const idx = this.items.findIndex((it) => it.id === id);
    if (idx < 0) return;
    const nextIdx = idx + delta;
    if (nextIdx < 0 || nextIdx >= this.items.length) return;
    const copy = [...this.items];
    const [item] = copy.splice(idx, 1);
    copy.splice(nextIdx, 0, item);
    this.items = copy;
    await this.persist();
    this.emit();
  }

  findRunningWindow(app: PinnedDockApp, windows: RunningWindowInfo[]): RunningWindowInfo | null {
    const hint = normalizeKey(app.processHint);
    const appName = normalizeKey(app.name);
    const appPath = normalizeKey(app.path);

    for (const w of windows) {
      if (appPath && w.exePath && normalizeKey(w.exePath) === appPath) {
        return w;
      }
      const wp = normalizeKey(w.processName);
      const wd = normalizeKey(w.displayName);
      if (hint && wp && (wp === hint || wp.includes(hint) || hint.includes(wp))) {
        return w;
      }
      if (appName && wd && (wd === appName || wd.includes(appName) || appName.includes(wd))) {
        return w;
      }
    }
    return null;
  }

  async launchAppDirect(app: PinnedDockApp, originEl?: HTMLElement | null): Promise<boolean> {
    if (desktopBridge.isElectron) {
      const origin = getElementPhysicalScreenRect(originEl);
      const animated = await desktopBridge.animateLaunchApp(app.path, app.appId, origin);
      if (animated) return true;
    }
    if (app.appId || /^[a-zA-Z]:\\/.test(app.path) || app.path.startsWith('shell:')) {
      const ok = await desktopBridge.openSearchItem({ path: app.path, appId: app.appId });
      if (ok) return true;
    }
    return desktopBridge.launchApp(app.path);
  }

  async activateOrLaunch(
    app: PinnedDockApp,
    windows: RunningWindowInfo[],
    originEl?: HTMLElement | null
  ): Promise<'focused' | 'minimized' | 'launched' | 'failed'> {
    const origin = getElementPhysicalScreenRect(originEl);
    const running = this.findRunningWindow(app, windows);
    if (running) {
      // Apple Dock toggle behavior:
      // - Already foreground active -> genie-minimize UPWARD back into the top-island icon!
      // - Minimized / background -> spring-expand DOWNWARD out of the top-island icon into live app UI!
      if (running.isActive && !running.isMinimized) {
        const ok = await desktopBridge.animateMinimizeWindow(running.id, origin);
        if (ok) return 'minimized';
      } else {
        const ok = await desktopBridge.animateFocusWindow(running.id, origin);
        if (ok) return 'focused';
      }
    }
    const launched = await this.launchAppDirect(app, originEl);
    return launched ? 'launched' : 'failed';
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  }

  private emit() {
    for (const fn of this.listeners) fn();
  }
}

export const pinnedAppsStore = new PinnedAppsStore();

export function usePinnedDockApps(): PinnedDockApp[] {
  const [items, setItems] = useState<PinnedDockApp[]>(() => pinnedAppsStore.getItems());
  useEffect(() => {
    setItems(pinnedAppsStore.getItems());
    return pinnedAppsStore.subscribe(() => setItems(pinnedAppsStore.getItems()));
  }, []);
  return items;
}
