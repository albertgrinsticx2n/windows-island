import type { ReactNode } from 'react';

export type IslandMode = 'compact' | 'peek' | 'expanded';

export type GlassTheme = 'obsidian' | 'crystal' | 'aurora';

export type TaskbarDockPosition = 'bottom' | 'top';

export interface RunningWindowInfo {
  id: number;
  pid?: number;
  title: string;
  processName: string;
  displayName?: string;
  exePath?: string;
  iconDataUrl?: string;
  isActive?: boolean;
  isMinimized?: boolean;
  isMaximized?: boolean;
  isTopMost?: boolean;
  memoryMb?: number;
}

export type WindowActionKind =
  | 'focus'
  | 'toggle_focus'
  | 'minimize'
  | 'maximize'
  | 'close'
  | 'toggle_topmost';

export interface TopProcessInfo {
  pid: number;
  name: string;
  displayName?: string;
  exePath?: string;
  iconDataUrl?: string;
  windowTitle: string;
  memoryMb: number;
  instanceCount?: number;
  hasWindow: boolean;
}

export interface SystemStats {
  cpuPercent: number;
  memoryPercent: number;
  memoryUsedGb: number;
  memoryTotalGb: number;
  batteryPercent: number | null;
  isCharging: boolean;
  volumePercent: number;
  isMuted: boolean;
  wifiConnected: boolean;
}

export interface MediaSessionInfo {
  title: string;
  artist: string;
  album: string;
  isPlaying: boolean;
  positionSec: number;
  durationSec: number;
  sourceApp: string;
}

export type MediaControlAction = 'playPause' | 'next' | 'previous';

export type SystemPowerAction = 'lock' | 'sleep';

export type LiveActivityKind =
  | 'timer'
  | 'download'
  | 'meeting'
  | 'delivery'
  | 'system'
  | 'custom';

export interface LiveActivityItem {
  id: string;
  kind: LiveActivityKind;
  title: string;
  subtitle: string;
  accentColor: string;
  progress: number;
  statusText: string;
  endAt?: string;
  paused?: boolean;
  pinned?: boolean;
  active: boolean;
}

export interface IslandDetailRoute {
  id: string;
  title: string;
  subtitle?: string;
}

export interface IslandToast {
  id: string;
  title: string;
  subtitle?: string;
  accentColor?: string;
  icon?: ReactNode;
  durationMs?: number;
  onClick?: () => void;
}

export interface IslandSheet {
  id: string;
  title: string;
  subtitle?: string;
  render: (close: () => void) => ReactNode;
}

export interface ContextMenuItem {
  id: string;
  label: string;
  icon?: ReactNode;
  shortcut?: string;
  danger?: boolean;
  dividerBefore?: boolean;
  active?: boolean;
  disabled?: boolean;
  onSelect: () => void;
}

export interface IslandContextMenu {
  x: number;
  y: number;
  anchor?: 'cursor' | 'pill-top' | 'pill-bottom';
  items: ContextMenuItem[];
}

export interface IslandPopover {
  id: string;
  anchorRect: {
    left: number;
    top: number;
    right: number;
    bottom: number;
    width: number;
    height: number;
  };
  align?: 'left' | 'right' | 'center';
  render: (close: () => void) => ReactNode;
}

export interface IslandConfirm {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
}

export interface IslandPluginContext {
  mode: IslandMode;
  activePluginId: string;
  detailStack: IslandDetailRoute[];
  currentDetail: IslandDetailRoute | null;
  isPinned: boolean;
  glassTheme: GlassTheme;
  expand: () => void;
  collapse: () => void;
  togglePin: () => void;
  setGlassTheme: (theme: GlassTheme) => void;
  pushDetail: (route: IslandDetailRoute) => void;
  popDetail: () => void;
  clearDetails: () => void;
  openSheet: (sheet: IslandSheet) => void;
  closeSheet: () => void;
  openPopover: (popover: IslandPopover) => void;
  closePopover: () => void;
  openContextMenu: (menu: IslandContextMenu) => void;
  closeContextMenu: () => void;
  confirm: (options: IslandConfirm) => void;
  pushToast: (toast: Omit<IslandToast, 'id'>) => void;
  setActivePlugin: (pluginId: string) => void;
}

export interface IslandPlugin {
  id: string;
  name: string;
  shortName: string;
  description: string;
  version: string;
  accentColor: string;
  compactWidth?: number;
  peekWidth?: number;
  expandedWidth?: number;
  icon: (props: { size?: number; className?: string }) => ReactNode;
  renderCompact: (ctx: IslandPluginContext) => ReactNode;
  renderPeek: (ctx: IslandPluginContext) => ReactNode;
  renderExpanded: (ctx: IslandPluginContext) => ReactNode;
  renderDetail?: (route: IslandDetailRoute, ctx: IslandPluginContext) => ReactNode;
  renderSettings?: (ctx: IslandPluginContext) => ReactNode;
  getQuickActions?: (ctx: IslandPluginContext) => ContextMenuItem[];
  getBadgeDot?: () => { color: string; pulse?: boolean } | null;
}

export interface AntigravityModelTelemetry {
  id: string;
  slug: string;
  name: string;
  badge: string;
  color: string;
  suggestedCap5h: number;
  calls5h: number;
  callsToday: number;
  callsTotal: number;
  inputTokens5h: number;
  outputTokens5h: number;
  cacheTokens5h: number;
  tokens5h: number;
  tokensToday: number;
  tokensTotal: number;
  nextResetAt: string;
  lastUsedAt: string;
}

export interface AntigravityOfficialQuota {
  id: string;
  groupKey: string;
  groupLabel: string;
  windowType: '5h' | 'weekly' | 'other';
  windowLabel: string;
  name: string;
  remainingPercent: number;
  resetAt: string;
  resetIntervalHours: number;
  color: string;
}

export interface AntigravityUsageReport {
  ok: boolean;
  source?: 'official-cli' | 'local-fallback';
  sourceDir: string;
  scannedAt: string;
  scannedConversations: number;
  totalCalls5h: number;
  totalCallsToday: number;
  totalTokens5h: number;
  officialQuotas?: AntigravityOfficialQuota[];
  models: AntigravityModelTelemetry[];
}

export interface CodexWindowTelemetry {
  usedPercent: number;
  remainingPercent: number;
  windowMinutes: number;
  resetAt: string;
  alreadyReset: boolean;
}

export interface CodexUsageReport {
  ok: boolean;
  sourceDir: string;
  scannedAt: string;
  lastObservedAt?: string;
  sessionCount: number;
  planType: string;
  latestModel: string;
  primary: CodexWindowTelemetry | null;
  secondary: CodexWindowTelemetry | null;
  creditsBalance: string | null;
  recentModels: { name: string; calls: number }[];
}

export interface DetectedEnvProviders {
  deepseek: boolean;
  openrouter: boolean;
  moonshot: boolean;
  siliconflow: boolean;
}

export interface ActiveDownloadInfo {
  id: string;
  fileName: string;
  bytesDownloaded: number;
  speedBytesPerSec: number;
  updatedAt: string;
}

export type SearchCategory = 'all' | 'app' | 'folder' | 'file';

export interface SearchResultItem {
  id: string;
  kind: 'app' | 'folder' | 'file' | 'window' | 'calc';
  name: string;
  path: string;
  appId?: string;
  subtitle: string;
  ext?: string;
  sizeBytes?: number;
  iconDataUrl?: string;
  score?: number;
  windowHwnd?: number;
  calcAnswer?: string;
}

export interface InstalledAppInfo {
  id: string;
  name: string;
  path: string;
  appId?: string;
  subtitle: string;
  iconPath?: string;
  iconDataUrl?: string;
}

export interface PinnedDockApp {
  id: string;
  name: string;
  /** File path (.lnk/.exe), built-in launcher alias (explorer/wt/msedge), or shell:AppsFolder path */
  path: string;
  appId?: string;
  processHint?: string;
  iconPath?: string;
  iconDataUrl?: string;
}
export interface SearchQueryResponse {
  ok: boolean;
  elapsedMs: number;
  indexedApps: number;
  indexedFiles: number;
  results: SearchResultItem[];
}

export interface WallpaperBackdropInfo {
  dataUrl: string;
  screenX: number;
  screenY: number;
  screenWidth: number;
  screenHeight: number;
  winX: number;
  winY: number;
  winWidth: number;
  winHeight: number;
}

export interface BackdropRegionCapture {
  changed?: boolean;
  skipped?: boolean;
  hash?: string;
  width?: number;
  height?: number;
  dataUrl?: string;
  winX?: number;
  winY?: number;
  winWidth?: number;
  winHeight?: number;
}

export interface WindowBoundsInfo {
  x: number;
  y: number;
  width: number;
  height: number;
  screenX: number;
  screenY: number;
  screenWidth: number;
  screenHeight: number;
}

export interface ScreenOriginRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ElectronIslandBridge {
  isElectron: boolean;
  setIgnoreMouseEvents: (ignore: boolean) => void;
  setFocusable: (focusable: boolean) => void;
  setWindowLayout: (layout: {
    mode: IslandMode;
    placement: TaskbarDockPosition;
    needsFullHeight: boolean;
  }) => void;
  readConfig: (key: string) => Promise<unknown>;
  writeConfig: (key: string, value: unknown) => Promise<boolean>;
  fetchJson: (
    url: string,
    headers?: Record<string, string>
  ) => Promise<{ ok: boolean; status: number; data?: unknown; error?: string }>;
  openDataFolder: () => void;
  hideWindow: () => void;
  quitApp: () => void;
  onTrayCommand: (listener: (command: string) => void) => () => void;
  onQuotaFeedUpdate: (listener: (payload: unknown) => void) => () => void;
  onCodexSessionChanged: (listener: () => void) => () => void;
  onWindowBlur: (listener: () => void) => () => void;
  onGameMode: (listener: (active: boolean) => void) => () => void;

  // Windows native shell & media helpers
  setNativeTaskbarHidden: (hidden: boolean) => Promise<boolean>;
  getRunningWindows: () => Promise<RunningWindowInfo[]>;
  focusWindow: (hwnd: number) => Promise<boolean>;
  animateFocusWindow: (hwnd: number, origin?: ScreenOriginRect) => Promise<boolean>;
  animateMinimizeWindow: (hwnd: number, origin?: ScreenOriginRect) => Promise<boolean>;
  animateLaunchApp: (targetPath: string, appId?: string, origin?: ScreenOriginRect) => Promise<boolean>;
  windowAction: (hwnd: number, action: WindowActionKind) => Promise<boolean>;
  getTopProcesses: () => Promise<TopProcessInfo[]>;
  killProcess: (pid: number, processName?: string) => Promise<boolean>;
  getSystemStats: () => Promise<SystemStats>;
  setSystemVolume: (percent: number) => Promise<boolean>;
  toggleSystemMute: () => Promise<boolean>;
  showDesktop: () => Promise<boolean>;
  launchApp: (target: string) => Promise<boolean>;
  systemPower: (action: SystemPowerAction) => Promise<boolean>;
  getMediaSession: () => Promise<MediaSessionInfo | null>;
  sendMediaControl: (action: MediaControlAction) => Promise<boolean>;

  // Real local telemetry & official AI balance fetchers
  getAntigravityUsage: (forceRefresh?: boolean) => Promise<AntigravityUsageReport | null>;
  getCodexUsage: () => Promise<CodexUsageReport | null>;
  getDetectedEnvProviders: () => Promise<DetectedEnvProviders>;
  fetchOfficialProviderBalance: (
    mode: string,
    apiKey?: string,
    url?: string
  ) => Promise<{ ok: boolean; status?: number; data?: unknown; error?: string }>;
  getActiveDownloads: () => Promise<ActiveDownloadInfo[]>;
  getWallpaperBackdrop: () => Promise<WallpaperBackdropInfo | null>;
  getWindowBounds: () => Promise<WindowBoundsInfo | null>;
  setContentProtection: (enabled: boolean) => Promise<boolean>;
  captureBackdropRegion: (force?: boolean) => Promise<BackdropRegionCapture | null>;
  onWindowBounds: (listener: (bounds: WindowBoundsInfo) => void) => () => void;

  // Aggregated Universal Search (Apps + Folders + Files + SystemIndex)
  searchEverything: (query: string, category?: SearchCategory) => Promise<SearchQueryResponse>;
  listInstalledApps: (query?: string, limit?: number) => Promise<InstalledAppInfo[]>;
  extractIconsForPaths: (paths: string[]) => Promise<Record<string, string>>;
  reindexSearch: () => Promise<boolean>;
  openSearchItem: (item: Pick<SearchResultItem, 'path' | 'appId'>) => Promise<boolean>;
  revealSearchItem: (filePath: string) => Promise<boolean>;
}

declare global {
  interface Window {
    islandBridge?: ElectronIslandBridge;
  }
}
