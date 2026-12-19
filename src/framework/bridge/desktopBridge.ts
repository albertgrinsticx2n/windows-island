import type {
  ElectronIslandBridge,
  MediaControlAction,
  MediaSessionInfo,
  RunningWindowInfo,
  SystemPowerAction,
  SystemStats,
  TopProcessInfo,
  WindowActionKind,
} from '../types';

const STORAGE_PREFIX = 'liquid_island::';

// ---------------------------------------------------------------------------
// Interactive Browser Preview Mock State (used when !isElectron)
// ---------------------------------------------------------------------------

const mockState = {
  nativeTaskbarHidden: false,
  volumePercent: 68,
  isMuted: false,
  cpuBase: 22,
  memoryTotalGb: 32,
  memoryUsedGb: 13.4,
  batteryPercent: 86,
  isCharging: true,
  windows: [
    {
      id: 1001,
      title: 'liquid-island — Visual Studio Code',
      processName: 'Code',
      isActive: true,
    },
    {
      id: 1002,
      title: 'Antigravity Workspace — Microsoft Edge',
      processName: 'msedge',
      isActive: false,
    },
    {
      id: 1003,
      title: 'PowerShell 7 — Windows Terminal',
      processName: 'WindowsTerminal',
      isActive: false,
    },
    {
      id: 1004,
      title: '文件资源管理器 — 项目与下载',
      processName: 'explorer',
      isActive: false,
    },
    {
      id: 1005,
      title: 'Liquid Focus Playlist — 音乐播放器',
      processName: 'Spotify',
      isActive: false,
    },
  ] as RunningWindowInfo[],
  nextMockWindowId: 1100,
};

const MOCK_LAUNCH_LABELS: Record<string, { title: string; processName: string }> = {
  explorer: { title: '文件资源管理器 — 此电脑', processName: 'explorer' },
  files: { title: '文件资源管理器 — 此电脑', processName: 'explorer' },
  edge: { title: '新建标签页 — Microsoft Edge', processName: 'msedge' },
  msedge: { title: '新建标签页 — Microsoft Edge', processName: 'msedge' },
  terminal: { title: 'PowerShell — Windows Terminal', processName: 'WindowsTerminal' },
  wt: { title: 'PowerShell — Windows Terminal', processName: 'WindowsTerminal' },
  vscode: { title: 'liquid-island — Visual Studio Code', processName: 'Code' },
  code: { title: 'liquid-island — Visual Studio Code', processName: 'Code' },
  notepad: { title: '无标题 — 记事本', processName: 'notepad' },
  calc: { title: '计算器', processName: 'CalculatorApp' },
  calculator: { title: '计算器', processName: 'CalculatorApp' },
  taskmgr: { title: '任务管理器', processName: 'Taskmgr' },
  taskmanager: { title: '任务管理器', processName: 'Taskmgr' },
  settings: { title: '设置', processName: 'SystemSettings' },
};

/**
 * Unified bridge that uses Electron IPC when running as a native desktop overlay,
 * and falls back seamlessly to localStorage + interactive mock desktop state in browser preview.
 */
export const desktopBridge: ElectronIslandBridge = {
  get isElectron() {
    return Boolean(typeof window !== 'undefined' && window.islandBridge?.isElectron);
  },

  setIgnoreMouseEvents(ignore: boolean) {
    window.islandBridge?.setIgnoreMouseEvents(ignore);
  },

  setFocusable(focusable: boolean) {
    window.islandBridge?.setFocusable?.(focusable);
  },

  setWindowLayout(layout) {
    window.islandBridge?.setWindowLayout?.(layout);
  },

  async readConfig(key: string): Promise<unknown> {
    if (window.islandBridge?.readConfig) {
      return window.islandBridge.readConfig(key);
    }
    try {
      const raw = localStorage.getItem(`${STORAGE_PREFIX}${key}`);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  },

  async writeConfig(key: string, value: unknown): Promise<boolean> {
    if (window.islandBridge?.writeConfig) {
      return window.islandBridge.writeConfig(key, value);
    }
    try {
      localStorage.setItem(`${STORAGE_PREFIX}${key}`, JSON.stringify(value));
      return true;
    } catch {
      return false;
    }
  },

  async fetchJson(url: string, headers?: Record<string, string>) {
    if (window.islandBridge?.fetchJson) {
      return window.islandBridge.fetchJson(url, headers);
    }
    try {
      const res = await fetch(url, { headers });
      const data = await res.json();
      return { ok: res.ok, status: res.status, data };
    } catch (err) {
      return {
        ok: false,
        status: 0,
        error: err instanceof Error ? err.message : 'Network error',
      };
    }
  },

  openDataFolder() {
    window.islandBridge?.openDataFolder();
  },

  hideWindow() {
    window.islandBridge?.hideWindow();
  },

  quitApp() {
    window.islandBridge?.quitApp();
  },

  onTrayCommand(listener) {
    if (window.islandBridge?.onTrayCommand) {
      return window.islandBridge.onTrayCommand(listener);
    }
    return () => {};
  },

  onQuotaFeedUpdate(listener) {
    if (window.islandBridge?.onQuotaFeedUpdate) {
      return window.islandBridge.onQuotaFeedUpdate(listener);
    }
    return () => {};
  },

  onCodexSessionChanged(listener) {
    if (window.islandBridge?.onCodexSessionChanged) {
      return window.islandBridge.onCodexSessionChanged(listener);
    }
    return () => {};
  },

  onWindowBlur(listener) {
    if (window.islandBridge?.onWindowBlur) {
      return window.islandBridge.onWindowBlur(listener);
    }
    return () => {};
  },

  onGameMode(listener) {
    if (window.islandBridge?.onGameMode) {
      return window.islandBridge.onGameMode(listener);
    }
    return () => {};
  },

  async setNativeTaskbarHidden(hidden: boolean): Promise<boolean> {
    if (window.islandBridge?.setNativeTaskbarHidden) {
      return window.islandBridge.setNativeTaskbarHidden(Boolean(hidden));
    }
    mockState.nativeTaskbarHidden = Boolean(hidden);
    return true;
  },

  async getRunningWindows(): Promise<RunningWindowInfo[]> {
    if (window.islandBridge?.getRunningWindows) {
      return window.islandBridge.getRunningWindows();
    }
    return mockState.windows.map((w) => ({ ...w }));
  },

  async focusWindow(hwnd: number): Promise<boolean> {
    if (window.islandBridge?.focusWindow) {
      return window.islandBridge.focusWindow(hwnd);
    }
    let found = false;
    mockState.windows = mockState.windows.map((w) => {
      const match = w.id === hwnd;
      if (match) found = true;
      return { ...w, isActive: match };
    });
    return found;
  },

  async animateFocusWindow(hwnd, origin) {
    if (window.islandBridge?.animateFocusWindow) {
      return window.islandBridge.animateFocusWindow(hwnd, origin);
    }
    return desktopBridge.focusWindow(hwnd);
  },

  async animateMinimizeWindow(hwnd, origin) {
    if (window.islandBridge?.animateMinimizeWindow) {
      return window.islandBridge.animateMinimizeWindow(hwnd, origin);
    }
    return desktopBridge.windowAction(hwnd, 'minimize');
  },

  async animateLaunchApp(targetPath, appId, origin) {
    if (window.islandBridge?.animateLaunchApp) {
      return window.islandBridge.animateLaunchApp(targetPath, appId, origin);
    }
    if (appId) return desktopBridge.openSearchItem({ path: targetPath, appId });
    return desktopBridge.launchApp(targetPath);
  },

  async windowAction(hwnd: number, action: WindowActionKind): Promise<boolean> {
    if (window.islandBridge?.windowAction) {
      return window.islandBridge.windowAction(hwnd, action);
    }
    if (action === 'close') {
      mockState.windows = mockState.windows.filter((w) => w.id !== hwnd);
      return true;
    }
    if (action === 'minimize') {
      mockState.windows = mockState.windows.map((w) =>
        w.id === hwnd ? { ...w, isActive: false, isMinimized: true } : w
      );
      return true;
    }
    if (action === 'maximize') {
      mockState.windows = mockState.windows.map((w) =>
        w.id === hwnd ? { ...w, isMaximized: !w.isMaximized, isMinimized: false } : w
      );
      return true;
    }
    if (action === 'toggle_topmost') {
      mockState.windows = mockState.windows.map((w) =>
        w.id === hwnd ? { ...w, isTopMost: !w.isTopMost } : w
      );
      return true;
    }
    return desktopBridge.focusWindow(hwnd);
  },

  async getTopProcesses(): Promise<TopProcessInfo[]> {
    if (window.islandBridge?.getTopProcesses) {
      return window.islandBridge.getTopProcesses();
    }
    return mockState.windows.map((w, idx) => ({
      pid: 4000 + idx * 111,
      name: w.processName,
      windowTitle: w.title,
      memoryMb: 280 - idx * 35,
      hasWindow: true,
    }));
  },

  async killProcess(pid: number, processName?: string): Promise<boolean> {
    if (window.islandBridge?.killProcess) {
      return window.islandBridge.killProcess(pid, processName);
    }
    mockState.windows = mockState.windows.filter((w) => w.pid !== pid);
    return true;
  },

  async getSystemStats(): Promise<SystemStats> {
    if (window.islandBridge?.getSystemStats) {
      return window.islandBridge.getSystemStats();
    }
    const wave = Math.sin(Date.now() / 4500) * 6 + Math.cos(Date.now() / 1900) * 3;
    const cpuPercent = Math.max(4, Math.min(95, Math.round(mockState.cpuBase + wave)));
    const memWave = Math.sin(Date.now() / 9000) * 0.4;
    const memoryUsedGb = Math.round((mockState.memoryUsedGb + memWave) * 10) / 10;
    const memoryPercent = Math.round((memoryUsedGb / mockState.memoryTotalGb) * 100);
    return {
      cpuPercent,
      memoryPercent,
      memoryUsedGb,
      memoryTotalGb: mockState.memoryTotalGb,
      batteryPercent: mockState.batteryPercent,
      isCharging: mockState.isCharging,
      volumePercent: mockState.volumePercent,
      isMuted: mockState.isMuted,
      wifiConnected: typeof navigator !== 'undefined' ? navigator.onLine : true,
    };
  },

  async setSystemVolume(percent: number): Promise<boolean> {
    const clamped = Math.max(0, Math.min(100, Math.round(percent)));
    if (window.islandBridge?.setSystemVolume) {
      return window.islandBridge.setSystemVolume(clamped);
    }
    mockState.volumePercent = clamped;
    if (clamped > 0) {
      mockState.isMuted = false;
    }
    return true;
  },

  async toggleSystemMute(): Promise<boolean> {
    if (window.islandBridge?.toggleSystemMute) {
      return window.islandBridge.toggleSystemMute();
    }
    mockState.isMuted = !mockState.isMuted;
    return mockState.isMuted;
  },

  async showDesktop(): Promise<boolean> {
    if (window.islandBridge?.showDesktop) {
      return window.islandBridge.showDesktop();
    }
    mockState.windows = mockState.windows.map((w) => ({ ...w, isActive: false }));
    return true;
  },

  async launchApp(target: string): Promise<boolean> {
    if (window.islandBridge?.launchApp) {
      return window.islandBridge.launchApp(target);
    }
    const key = target.trim().toLowerCase();
    const meta = MOCK_LAUNCH_LABELS[key];
    if (meta) {
      const existing = mockState.windows.find(
        (w) => w.processName.toLowerCase() === meta.processName.toLowerCase()
      );
      if (existing) {
        return desktopBridge.focusWindow(existing.id);
      }
      const id = ++mockState.nextMockWindowId;
      mockState.windows = [
        ...mockState.windows.map((w) => ({ ...w, isActive: false })),
        { id, title: meta.title, processName: meta.processName, isActive: true },
      ];
    }
    return true;
  },

  async systemPower(action: SystemPowerAction): Promise<boolean> {
    if (window.islandBridge?.systemPower) {
      return window.islandBridge.systemPower(action);
    }
    return action === 'lock' || action === 'sleep';
  },

  async getMediaSession(): Promise<MediaSessionInfo | null> {
    if (window.islandBridge?.getMediaSession) {
      return window.islandBridge.getMediaSession();
    }
    // Return null in browser preview so the Lyrics plugin's built-in synced demo player drives playback cleanly
    return null;
  },

  async sendMediaControl(action: MediaControlAction): Promise<boolean> {
    if (window.islandBridge?.sendMediaControl) {
      return window.islandBridge.sendMediaControl(action);
    }
    return action === 'playPause' || action === 'next' || action === 'previous';
  },

  async getAntigravityUsage(forceRefresh = false) {
    if (window.islandBridge?.getAntigravityUsage) {
      return window.islandBridge.getAntigravityUsage(forceRefresh);
    }
    return null;
  },

  async getCodexUsage() {
    if (window.islandBridge?.getCodexUsage) {
      return window.islandBridge.getCodexUsage();
    }
    return null;
  },

  async getDetectedEnvProviders() {
    if (window.islandBridge?.getDetectedEnvProviders) {
      return window.islandBridge.getDetectedEnvProviders();
    }
    return { deepseek: false, openrouter: false, moonshot: false, siliconflow: false };
  },

  async fetchOfficialProviderBalance(mode: string, apiKey?: string, url?: string) {
    if (window.islandBridge?.fetchOfficialProviderBalance) {
      return window.islandBridge.fetchOfficialProviderBalance(mode, apiKey, url);
    }
    if (!url) return { ok: false, error: '浏览器预览模式暂不支持跨域拉取官方余额，请在桌面端使用' };
    try {
      const res = await fetch(url, {
        headers: apiKey ? { Authorization: `Bearer ${apiKey}` } : undefined,
      });
      const data = await res.json();
      return { ok: res.ok, status: res.status, data };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'Network error' };
    }
  },

  async getActiveDownloads() {
    if (window.islandBridge?.getActiveDownloads) {
      return window.islandBridge.getActiveDownloads();
    }
    return [];
  },

  async getWallpaperBackdrop() {
    if (window.islandBridge?.getWallpaperBackdrop) {
      return window.islandBridge.getWallpaperBackdrop();
    }
    return null;
  },

  async getWindowBounds() {
    if (window.islandBridge?.getWindowBounds) {
      return window.islandBridge.getWindowBounds();
    }
    return null;
  },

  async setContentProtection(enabled: boolean) {
    if (window.islandBridge?.setContentProtection) {
      return window.islandBridge.setContentProtection(Boolean(enabled));
    }
    return false;
  },

  async captureBackdropRegion(force = false) {
    if (window.islandBridge?.captureBackdropRegion) {
      return window.islandBridge.captureBackdropRegion(Boolean(force));
    }
    return null;
  },

  onWindowBounds(listener) {
    if (window.islandBridge?.onWindowBounds) {
      return window.islandBridge.onWindowBounds(listener);
    }
    return () => {};
  },

  async searchEverything(query, category = 'all') {
    if (window.islandBridge?.searchEverything) {
      return window.islandBridge.searchEverything(query, category);
    }
    // Browser preview mock items
    const q = query.trim().toLowerCase();
    const mockItems = [
      { id: 'm1', kind: 'app' as const, name: 'Visual Studio Code', path: 'C:\\Program Files\\VSCode\\Code.exe', subtitle: '桌面快捷方式', ext: '.exe' },
      { id: 'm2', kind: 'app' as const, name: 'Google Chrome', path: 'C:\\Program Files\\Google\\Chrome\\chrome.exe', subtitle: '浏览器', ext: '.exe' },
      { id: 'm3', kind: 'folder' as const, name: 'liquid-island', path: 'D:\\antigravity\\liquid-island', subtitle: 'D:\\antigravity', ext: '' },
      { id: 'm4', kind: 'folder' as const, name: 'Downloads', path: 'C:\\Users\\Demo\\Downloads', subtitle: 'C:\\Users\\Demo', ext: '' },
      { id: 'm5', kind: 'file' as const, name: 'README.md', path: 'D:\\antigravity\\liquid-island\\README.md', subtitle: 'D:\\antigravity\\liquid-island', ext: '.md' },
    ];
    const filtered = mockItems.filter((it) => {
      if (category !== 'all' && it.kind !== category) return false;
      return !q || it.name.toLowerCase().includes(q) || it.path.toLowerCase().includes(q);
    });
    return {
      ok: true,
      elapsedMs: 1,
      indexedApps: 2,
      indexedFiles: 3,
      results: filtered,
    };
  },

  async listInstalledApps(query = '', limit = 60) {
    if (window.islandBridge?.listInstalledApps) {
      return window.islandBridge.listInstalledApps(query, limit);
    }
    const q = query.trim().toLowerCase();
    const mocks = [
      { id: 'app_explorer', name: '文件资源管理器', path: 'explorer', subtitle: 'Windows 系统' },
      { id: 'app_edge', name: 'Microsoft Edge', path: 'edge', subtitle: '浏览器' },
      { id: 'app_vscode', name: 'Visual Studio Code', path: 'vscode', subtitle: '开发工具' },
      { id: 'app_terminal', name: 'Windows Terminal', path: 'terminal', subtitle: '终端' },
      { id: 'app_calc', name: '计算器', path: 'calc', subtitle: '系统工具' },
      { id: 'app_notepad', name: '记事本', path: 'notepad', subtitle: '文本编辑' },
    ];
    return mocks.filter((m) => !q || m.name.toLowerCase().includes(q) || m.path.toLowerCase().includes(q)).slice(0, limit);
  },

  async extractIconsForPaths(paths: string[]) {
    if (window.islandBridge?.extractIconsForPaths) {
      return window.islandBridge.extractIconsForPaths(paths);
    }
    return {};
  },

  async reindexSearch() {
    if (window.islandBridge?.reindexSearch) {
      return window.islandBridge.reindexSearch();
    }
    return true;
  },

  async openSearchItem(item) {
    if (window.islandBridge?.openSearchItem) {
      return window.islandBridge.openSearchItem(item);
    }
    return true;
  },

  async revealSearchItem(filePath) {
    if (window.islandBridge?.revealSearchItem) {
      return window.islandBridge.revealSearchItem(filePath);
    }
    return true;
  },
};
