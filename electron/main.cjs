const {
  app,
  BrowserWindow,
  Menu,
  Tray,
  desktopCapturer,
  globalShortcut,
  ipcMain,
  nativeImage,
  screen,
  session,
  shell,
} = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');
const windowsNative = require('./windowsNative.cjs');
const antigravityUsage = require('./antigravityUsage.cjs');
const searchEngine = require('./searchEngine.cjs');
const { startLocalQuotaWebhook } = require('./localWebhook.cjs');

// Chromium low-memory tuning for a persistent desktop overlay (prevents lazy 350MB+ V8/cache bloat)
app.commandLine.appendSwitch('js-flags', '--max-old-space-size=160');
app.commandLine.appendSwitch('disk-cache-size', '10485760');
app.commandLine.appendSwitch('media-cache-size', '10485760');
app.commandLine.appendSwitch('disable-http-cache');
app.commandLine.appendSwitch('renderer-process-limit', '1');

let mainWindow = null;
let tray = null;
let feedWatcher = null;
let codexWatcher = null;
let webhookServer = null;
let gameGuardTimer = null;
let hiddenForGame = false;
let capturePausedForGame = false;
let magFeedHostHwnd = '';

function getMainWindowHwndNum(win) {
  if (!win || win.isDestroyed()) return 0;
  try {
    const buf = win.getNativeWindowHandle();
    if (buf.length >= 8) return Number(buf.readBigInt64LE(0));
    return buf.readInt32LE(0);
  } catch {
    return 0;
  }
}

async function ensureMagFeedSynced(win) {
  if (!win || win.isDestroyed() || capturePausedForGame || hiddenForGame) return '';
  try {
    const hwnd = getMainWindowHwndNum(win);
    const primary = screen.getPrimaryDisplay();
    const scale = primary.scaleFactor || 1;
    const b = win.getBounds();
    const phys =
      typeof screen.dipToScreenRect === 'function'
        ? screen.dipToScreenRect(win, b)
        : {
            x: Math.round(b.x * scale),
            y: Math.round(b.y * scale),
            width: Math.round(b.width * scale),
            height: Math.round(b.height * scale),
          };
    const res = await windowsNative.startMagFeed(
      hwnd,
      phys.x,
      phys.y,
      Math.max(16, phys.width),
      Math.max(16, phys.height)
    );
    if (res && res.ok && res.hostHwnd) {
      magFeedHostHwnd = String(res.hostHwnd);
      return magFeedHostHwnd;
    }
  } catch {
    // Non-fatal
  }
  return '';
}

function getDataDir() {
  const dir = path.join(app.getPath('userData'), 'liquid-island-data');
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

function getConfigPath() {
  return path.join(getDataDir(), 'config.json');
}

function readAllConfig() {
  try {
    const p = getConfigPath();
    if (!fs.existsSync(p)) return {};
    return JSON.parse(fs.readFileSync(p, 'utf8'));
  } catch {
    return {};
  }
}

function writeAllConfig(obj) {
  try {
    fs.writeFileSync(getConfigPath(), JSON.stringify(obj, null, 2), 'utf8');
    return true;
  } catch {
    return false;
  }
}

/**
 * Generates a crisp programmatic tray icon (16x16 luminous pill emblem)
 * so the app never fails due to missing external .ico/.png assets.
 */
function createTrayIcon() {
  const size = 16;
  const buf = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const inPillY = y >= 4 && y <= 11;
      const inPillX = x >= 1 && x <= 14;
      const dxLeft = x - 4.5;
      const dxRight = x - 11.5;
      const dy = y - 7.5;
      const inCaps =
        (x < 4.5 && dxLeft * dxLeft + dy * dy <= 3.8 * 3.8) ||
        (x > 11.5 && dxRight * dxRight + dy * dy <= 3.8 * 3.8) ||
        (x >= 4.5 && x <= 11.5 && inPillY);

      if (inPillX && inCaps) {
        // BGRA byte order for nativeImage.createFromBitmap on Windows
        const t = x / (size - 1);
        buf[idx] = 248; // B
        buf[idx + 1] = Math.round(189 - t * 50); // G
        buf[idx + 2] = Math.round(56 + t * 110); // R
        buf[idx + 3] = 255; // A
      } else {
        buf[idx + 3] = 0;
      }
    }
  }
  return nativeImage.createFromBitmap(buf, { width: size, height: size });
}

/**
 * Positions the transparent frameless overlay centered across the primary display.
 * IMPORTANT (Windows DWM): Never set a transparent frameless window to exact
 * full monitor bounds (`width === bounds.width && height === bounds.height`),
 * otherwise Windows DWM engages exclusive fullscreen optimization and can make
 * transparent Electron overlays invisible. Keeping width < screen.width and
 * height < screen.height guarantees crisp alpha composition & click-through.
 */
let currentLayoutState = {
  mode: 'compact',
  placement: 'top',
  needsFullHeight: false,
};
let lastAppliedRect = null;

function computeOverlayBounds(state = currentLayoutState) {
  const primary = screen.getPrimaryDisplay();
  const { x, y, width, height } = primary.bounds;
  const placement = state.placement === 'bottom' ? 'bottom' : 'top';

  const maxSafeW = Math.max(460, width - 24);
  const maxSafeH = Math.max(360, height - 8);

  // Spacious steady pre-allocated HWND centered at top (1060x620 -> comfortable macOS Dock size, 0 setBounds on click!)
  let winWidth = Math.min(1060, maxSafeW);
  let winHeight = Math.min(620, maxSafeH);

  if (state.needsFullHeight) {
    winWidth = Math.min(980, maxSafeW);
    winHeight = Math.max(360, height - 2);
  }

  const winX = Math.round(x + (width - winWidth) / 2);
  const winY =
    placement === 'bottom'
      ? Math.max(y + 1, y + height - winHeight - 1)
      : y + 1;

  return { x: winX, y: winY, width: winWidth, height: winHeight };
}

function emitWindowBounds(win) {
  if (!win || win.isDestroyed()) return;
  const primary = screen.getPrimaryDisplay();
  const b = win.getBounds();
  try {
    win.webContents.send('island:window-bounds', {
      x: b.x,
      y: b.y,
      width: b.width,
      height: b.height,
      screenX: primary.bounds.x,
      screenY: primary.bounds.y,
      screenWidth: primary.bounds.width,
      screenHeight: primary.bounds.height,
    });
  } catch {
    // Ignore if webContents not ready
  }
}

function positionWindowOverlay(win, nextState) {
  if (nextState) {
    currentLayoutState = { ...currentLayoutState, ...nextState };
  }
  const rect = computeOverlayBounds(currentLayoutState);
  if (
    lastAppliedRect &&
    lastAppliedRect.x === rect.x &&
    lastAppliedRect.y === rect.y &&
    lastAppliedRect.width === rect.width &&
    lastAppliedRect.height === rect.height
  ) {
    return;
  }
  lastAppliedRect = rect;

  // Resize directly first to avoid toggling WS_THICKFRAME on Windows DWM
  win.setBounds(rect, false);
  const after = win.getBounds();
  if (
    Math.abs(after.width - rect.width) > 4 ||
    Math.abs(after.height - rect.height) > 4
  ) {
    win.setResizable(true);
    win.setBounds(rect, false);
    win.setResizable(false);
  }
  emitWindowBounds(win);
  void ensureMagFeedSynced(win);
}

function createWindow() {
  const rect = computeOverlayBounds();
  Menu.setApplicationMenu(null);

  mainWindow = new BrowserWindow({
    x: rect.x,
    y: rect.y,
    width: rect.width,
    height: rect.height,
    title: '',
    frame: false,
    transparent: true,
    backgroundMaterial: 'none',
    roundedCorners: false,
    autoHideMenuBar: true,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    hasShadow: false,
    alwaysOnTop: true,
    focusable: false,
    show: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  mainWindow.removeMenu();
  mainWindow.on('page-title-updated', (e) => e.preventDefault());

  // Use normal 'floating' level (NEVER 'screen-saver' or visibleOnFullScreen:true!)
  // so Windows DirectFlip / MPO stays intact and fullscreen games like League of Legends NEVER crash!
  mainWindow.setAlwaysOnTop(true, 'floating');

  // Start click-through outside interactive regions; renderer toggles dynamically
  mainWindow.setIgnoreMouseEvents(true, { forward: true });

  mainWindow.webContents.once('did-finish-load', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.showInactive();
      mainWindow.setAlwaysOnTop(true, 'floating');
      mainWindow.setContentProtection(false);
      emitWindowBounds(mainWindow);
      void ensureMagFeedSynced(mainWindow);
    }
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  const distIndex = path.join(__dirname, '..', 'dist', 'index.html');

  if (devUrl) {
    mainWindow.loadURL(devUrl);
  } else if (fs.existsSync(distIndex)) {
    mainWindow.loadFile(distIndex);
  } else {
    mainWindow.loadURL('http://127.0.0.1:5178');
  }

  mainWindow.on('blur', () => {
    mainWindow?.webContents.send('island:window-blur');
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
    lastAppliedRect = null;
  });

  const syncBounds = () => {
    lastAppliedRect = null;
    if (mainWindow && !mainWindow.isDestroyed()) {
      positionWindowOverlay(mainWindow);
    }
  };
  screen.on('display-metrics-changed', syncBounds);
  screen.on('display-added', syncBounds);
  screen.on('display-removed', syncBounds);
}

function createTray() {
  tray = new Tray(createTrayIcon());
  tray.setToolTip('Liquid Island — 灵动岛与液态玻璃任务栏');

  const contextMenu = Menu.buildFromTemplate([
    {
      label: '聚合搜索 — 软件 / 文件夹 / 文件 (Alt+Space)',
      click: () => {
        if (!mainWindow) return;
        if (!mainWindow.isVisible()) mainWindow.show();
        mainWindow.setAlwaysOnTop(true, 'floating');
        mainWindow.setFocusable(true);
        mainWindow.focus();
        mainWindow.webContents.send('island:tray-command', 'open-search');
      },
    },
    {
      label: '展开 / 收起灵动岛 (Alt+Shift+I)',
      click: () => {
        if (!mainWindow) return;
        if (!mainWindow.isVisible()) mainWindow.show();
        mainWindow.webContents.send('island:tray-command', 'toggle-expand');
      },
    },
    {
      label: '锁定 / 取消锁定展开',
      click: () => mainWindow?.webContents.send('island:tray-command', 'toggle-pin'),
    },
    {
      label: '显示 / 隐藏灵动岛',
      click: () => {
        if (!mainWindow) return;
        if (mainWindow.isVisible()) {
          mainWindow.hide();
        } else {
          mainWindow.show();
          positionWindowOverlay(mainWindow);
        }
      },
    },
    { type: 'separator' },
    {
      label: '恢复 Windows 原生任务栏',
      click: () => {
        windowsNative.setNativeTaskbarHidden(false);
      },
    },
    {
      label: '打开数据与 quota-feed.json 目录',
      click: () => shell.openPath(getDataDir()),
    },
    { type: 'separator' },
    {
      label: '退出 Liquid Island',
      click: () => app.quit(),
    },
  ]);

  tray.setContextMenu(contextMenu);
  tray.on('click', () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    if (!mainWindow.isVisible()) mainWindow.show();
    mainWindow.setAlwaysOnTop(true, 'floating');
    mainWindow.focus();
    mainWindow.webContents.send('island:tray-command', 'toggle-expand');
  });
}

/**
 * Watches optional `quota-feed.json` inside user data dir so external scripts/CLIs
 * can push real-time AI usage updates directly into the Dynamic Island.
 */
function setupQuotaFeedWatcher() {
  const dir = getDataDir();
  const exampleFile = path.join(dir, 'quota-feed.example.json');
  const feedFile = path.join(dir, 'quota-feed.json');

  if (!fs.existsSync(exampleFile)) {
    const example = {
      note: 'Rename or copy to quota-feed.json to push live updates into Liquid Island.',
      providers: [
        {
          id: 'antigravity',
          models: [
            {
              id: 'ag-gemini-4-neon',
              name: 'Gemini 4 Neon',
              badge: '旗舰主力',
              remaining: 88,
              limit: 100,
              unit: 'percent',
              resetAt: new Date(Date.now() + 4 * 3600 * 1000).toISOString(),
              resetIntervalHours: 5,
              resetRuleLabel: '每5小时滚动重置',
              color: '#38bdf8',
            },
          ],
        },
      ],
    };
    fs.writeFileSync(exampleFile, JSON.stringify(example, null, 2), 'utf8');
  }

  let debounceTimer = null;
  const emitFeed = () => {
    if (!fs.existsSync(feedFile) || !mainWindow || mainWindow.isDestroyed()) return;
    try {
      const parsed = JSON.parse(fs.readFileSync(feedFile, 'utf8'));
      mainWindow.webContents.send('island:quota-feed-update', parsed);
    } catch {
      // Ignore partial writes while an external script is still writing JSON
    }
  };

  try {
    feedWatcher = fs.watch(dir, (_eventType, filename) => {
      if (filename === 'quota-feed.json') {
        if (debounceTimer) clearTimeout(debounceTimer);
        debounceTimer = setTimeout(emitFeed, 220);
      }
    });
  } catch {
    // Non-fatal if fs.watch unavailable
  }
}

/**
 * Watches `~/.codex/sessions` recursively on Windows (~0% CPU native ReadDirectoryChangesW)
 * so ChatGPT Plus / Codex rate-limit quota updates within ~1.2s of every turn!
 */
function setupCodexWatcher() {
  const sessionsDir = path.join(os.homedir(), '.codex', 'sessions');
  if (!fs.existsSync(sessionsDir)) return;
  let debounceTimer = null;
  try {
    codexWatcher = fs.watch(sessionsDir, { recursive: true }, (_eventType, filename) => {
      if (filename && !String(filename).endsWith('.jsonl')) return;
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('island:codex-session-changed');
        }
      }, 1200);
    });
  } catch {
    // Non-fatal if recursive watch unavailable
  }
}

// ---------------------------------------------------------------------------
// Existing IPC Handlers (kept intact)
// ---------------------------------------------------------------------------

ipcMain.on('island:set-ignore-mouse', (_event, ignore) => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.setIgnoreMouseEvents(Boolean(ignore), { forward: true });
  }
});

ipcMain.on('island:set-focusable', (_event, focusable) => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    const want = Boolean(focusable);
    mainWindow.setFocusable(want);
    if (want) {
      mainWindow.focus();
    }
  }
});

ipcMain.on('island:set-window-layout', (_event, payload) => {
  if (mainWindow && !mainWindow.isDestroyed() && payload && typeof payload === 'object') {
    positionWindowOverlay(mainWindow, {
      mode: payload.mode,
      placement: payload.placement,
      needsFullHeight: Boolean(payload.needsFullHeight),
    });
  }
});

ipcMain.handle('island:read-config', (_event, key) => {
  const all = readAllConfig();
  return Object.prototype.hasOwnProperty.call(all, key) ? all[key] : null;
});

ipcMain.handle('island:write-config', (_event, key, value) => {
  const all = readAllConfig();
  all[key] = value;
  return writeAllConfig(all);
});

ipcMain.handle('island:fetch-json', async (_event, { url, headers }) => {
  try {
    const parsedUrl = new URL(url);
    if (parsedUrl.protocol !== 'https:' && parsedUrl.protocol !== 'http:') {
      return { ok: false, status: 0, error: 'Unsupported URL protocol' };
    }
    const res = await fetch(url, {
      headers: headers || {},
      signal: AbortSignal.timeout(10000),
    });
    const data = await res.json();
    return { ok: res.ok, status: res.status, data };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      error: err instanceof Error ? err.message : 'Fetch failed',
    };
  }
});

ipcMain.on('island:open-data-folder', () => {
  shell.openPath(getDataDir());
});

ipcMain.on('island:hide', () => {
  mainWindow?.hide();
});

ipcMain.on('island:quit', () => {
  app.quit();
});

// ---------------------------------------------------------------------------
// Windows Native Shell & Media IPC Handlers
// ---------------------------------------------------------------------------

ipcMain.handle('island:set-native-taskbar', (_event, hidden) => {
  return windowsNative.setNativeTaskbarHidden(Boolean(hidden));
});

ipcMain.handle('island:get-running-windows', () => {
  return windowsNative.getRunningWindows();
});

ipcMain.handle('island:focus-window', (_event, hwnd) => {
  return windowsNative.focusWindow(hwnd);
});

ipcMain.handle('island:animate-focus', (_event, { hwnd, origin } = {}) => {
  return windowsNative.animateFocusWindow(hwnd, origin);
});

ipcMain.handle('island:animate-minimize', (_event, { hwnd, origin } = {}) => {
  return windowsNative.animateMinimizeWindow(hwnd, origin);
});

ipcMain.handle('island:animate-launch', (_event, { path: targetPath, appId, origin } = {}) => {
  return windowsNative.animateLaunchApp(targetPath, appId, origin, shell);
});

ipcMain.handle('island:window-action', (_event, { hwnd, action }) => {
  return windowsNative.windowAction(hwnd, action);
});

ipcMain.handle('island:get-top-processes', () => {
  return windowsNative.getTopProcesses();
});

ipcMain.handle('island:kill-process', (_event, payload) => {
  if (payload && typeof payload === 'object') {
    return windowsNative.killProcess(payload.pid, payload.processName);
  }
  return windowsNative.killProcess(payload);
});

ipcMain.handle('island:get-system-stats', () => {
  return windowsNative.getSystemStats();
});

ipcMain.handle('island:set-volume', (_event, percent) => {
  return windowsNative.setSystemVolume(percent);
});

ipcMain.handle('island:toggle-mute', () => {
  return windowsNative.toggleSystemMute();
});

ipcMain.handle('island:show-desktop', () => {
  return windowsNative.showDesktop();
});

ipcMain.handle('island:launch-app', (_event, target) => {
  return windowsNative.launchApp(target, shell);
});

ipcMain.handle('island:system-power', (_event, action) => {
  return windowsNative.systemPower(action);
});

ipcMain.handle('island:get-media-session', () => {
  return windowsNative.getMediaSession();
});

ipcMain.handle('island:media-control', (_event, action) => {
  return windowsNative.sendMediaControl(action);
});

ipcMain.handle('island:get-antigravity-usage', (_event, forceRefresh) => {
  return antigravityUsage.scanAntigravityUsage(Boolean(forceRefresh), windowsNative);
});

ipcMain.handle('island:get-codex-usage', () => {
  return antigravityUsage.scanCodexUsage();
});

ipcMain.handle('island:get-env-providers', () => {
  return antigravityUsage.getDetectedEnvProviders();
});

ipcMain.handle('island:fetch-provider-balance', (_event, { mode, apiKey, url }) => {
  return antigravityUsage.fetchOfficialProviderBalance(mode, apiKey, url);
});

ipcMain.handle('island:get-active-downloads', () => {
  return windowsNative.getActiveDownloads();
});

ipcMain.handle('island:get-wallpaper-backdrop', () => {
  const primary = screen.getPrimaryDisplay();
  const wp = windowsNative.getWallpaperBackdrop(nativeImage, primary.bounds);
  const b = mainWindow && !mainWindow.isDestroyed() ? mainWindow.getBounds() : computeOverlayBounds();
  return wp ? { ...wp, winX: b.x, winY: b.y, winWidth: b.width, winHeight: b.height } : null;
});

ipcMain.handle('island:get-window-bounds', () => {
  const primary = screen.getPrimaryDisplay();
  const b = mainWindow && !mainWindow.isDestroyed() ? mainWindow.getBounds() : computeOverlayBounds();
  return {
    x: b.x,
    y: b.y,
    width: b.width,
    height: b.height,
    screenX: primary.bounds.x,
    screenY: primary.bounds.y,
    screenWidth: primary.bounds.width,
    screenHeight: primary.bounds.height,
  };
});

// ALWAYS keep WDA_NONE (setContentProtection(false)) on Liquid Island!
// Because our live 60fps desktop backdrop comes from Windows Magnification API's
// MW_FILTERMODE_EXCLUDE host window, Liquid Island NEVER needs WDA_EXCLUDEFROMCAPTURE
// and remains 100% visible in Win+Shift+S / QQ / WeChat / OBS / PrtScn screenshots FOREVER!
ipcMain.handle('island:set-content-protection', () => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    try {
      mainWindow.setContentProtection(false);
    } catch {
      // Ignore
    }
  }
  return true;
});

ipcMain.handle('island:capture-backdrop-region', async () => {
  return { skipped: true };
});

ipcMain.handle('island:search-query', (_event, { query, category }) => {
  return searchEngine.searchEverything(query, category, windowsNative);
});

ipcMain.handle('island:list-installed-apps', (_event, { query, limit } = {}) => {
  return searchEngine.listInstalledApps(windowsNative, query || '', limit || 60);
});

ipcMain.handle('island:extract-icons', (_event, paths) => {
  return windowsNative.extractIconsForPaths(Array.isArray(paths) ? paths : []);
});

ipcMain.handle('island:search-reindex', async () => {
  await searchEngine.ensureIndex(windowsNative, true);
  return true;
});

ipcMain.handle('island:search-open', (_event, item) => {
  return searchEngine.openSearchItem(item, shell);
});

ipcMain.handle('island:search-reveal', (_event, filePath) => {
  return searchEngine.revealSearchItem(filePath, shell);
});

// ---------------------------------------------------------------------------
// Unconditional Safety Guards: ALWAYS restore Windows native taskbar on exit
// ---------------------------------------------------------------------------

process.on('SIGINT', () => {
  windowsNative.restoreNativeTaskbarSync();
  app.quit();
});

process.on('SIGTERM', () => {
  windowsNative.restoreNativeTaskbarSync();
  app.quit();
});

process.on('uncaughtException', (err) => {
  windowsNative.restoreNativeTaskbarSync();
  console.error('[Liquid Island] Uncaught exception:', err);
});

const gotSingleInstanceLock = app.requestSingleInstanceLock();

if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    if (!mainWindow.isVisible()) mainWindow.show();
    positionWindowOverlay(mainWindow);
    mainWindow.setAlwaysOnTop(true, 'floating');
    mainWindow.setFocusable(true);
    mainWindow.focus();
    mainWindow.webContents.send('island:tray-command', 'expand');
  });

  app.whenReady().then(() => {
    // Grant TRUE 60 FPS Zero-WDA live desktop backdrop capture via Windows Magnification API
    // (`LIQUID_MAG_FEED_HOST` excludes Liquid Island's HWND via DWM's private filter list,
    // so Liquid Island NEVER sets WDA_EXCLUDEFROMCAPTURE and NEVER vanishes in screenshots!)
    session.defaultSession.setDisplayMediaRequestHandler(async (_request, callback) => {
      try {
        if (!mainWindow || mainWindow.isDestroyed() || capturePausedForGame) {
          callback({});
          return;
        }
        const hostHwnd = await ensureMagFeedSynced(mainWindow);
        if (!hostHwnd) {
          callback({});
          return;
        }
        const findMagSource = async () => {
          const sources = await desktopCapturer.getSources({
            types: ['window'],
            thumbnailSize: { width: 0, height: 0 },
          });
          return (
            sources.find((s) => s.id === `window:${hostHwnd}:0`) ||
            sources.find((s) => s.name === 'LIQUID_MAG_FEED_HOST') ||
            null
          );
        };
        let match = await findMagSource();
        if (!match) {
          await new Promise((r) => setTimeout(r, 140));
          match = await findMagSource();
        }
        callback(match ? { video: match } : {});
      } catch {
        callback({});
      }
    });

    createWindow();
    createTray();
    setupQuotaFeedWatcher();
    setupCodexWatcher();
    webhookServer = startLocalQuotaWebhook((payload) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('island:quota-feed-update', payload);
      }
    });

    // Active Game Match & Anti-Cheat Protection Guard (every 2.5s via native winexe):
    // Hides overlay & pauses WGC desktop capture ONLY during an active in-game match
    // (e.g. League of Legends.exe) or exclusive/borderless D3D fullscreen — NEVER blocks
    // real-time Liquid Glass when Riot Vanguard (vgc) / RiotClientServices sit idle on desktop!
    gameGuardTimer = setInterval(async () => {
      if (!mainWindow || mainWindow.isDestroyed()) return;
      try {
        const guard = await windowsNative.getGameGuardState();
        if (guard.pauseCapture !== capturePausedForGame) {
          capturePausedForGame = guard.pauseCapture;
          if (guard.pauseCapture) {
            magFeedHostHwnd = '';
            void windowsNative.stopMagFeed();
          }
          try { mainWindow.webContents.send('island:game-mode', guard.pauseCapture); } catch {}
        }
        if (guard.hideOverlay && !hiddenForGame) {
          hiddenForGame = true;
          if (mainWindow.isVisible()) {
            mainWindow.hide();
          }
        } else if (!guard.hideOverlay && hiddenForGame) {
          hiddenForGame = false;
          mainWindow.showInactive();
          mainWindow.setAlwaysOnTop(true, 'floating');
        }
      } catch {
        // Non-fatal
      }
    }, 2500);

    // Warm universal search index quietly 2.5s after boot (zero startup impact)
    setTimeout(() => {
      void searchEngine.ensureIndex(windowsNative, false);
    }, 2500);

    globalShortcut.register('Alt+Shift+I', () => {
      if (!mainWindow || mainWindow.isDestroyed()) return;
      if (!mainWindow.isVisible()) mainWindow.show();
      mainWindow.setAlwaysOnTop(true, 'floating');
      mainWindow.setFocusable(true);
      mainWindow.focus();
      mainWindow.webContents.send('island:tray-command', 'toggle-expand');
    });

    // Global Spotlight hotkey: Alt+Space (fallback Alt+Shift+Space) opens Aggregated Search instantly!
    const triggerSearch = () => {
      if (!mainWindow || mainWindow.isDestroyed()) return;
      if (!mainWindow.isVisible()) mainWindow.show();
      mainWindow.setAlwaysOnTop(true, 'floating');
      mainWindow.setFocusable(true);
      mainWindow.focus();
      mainWindow.webContents.send('island:tray-command', 'open-search');
    };
    if (!globalShortcut.register('Alt+Space', triggerSearch)) {
      globalShortcut.register('Alt+Shift+Space', triggerSearch);
    }

    // Emergency hotkey to ALWAYS restore Windows native taskbar immediately from anywhere
    globalShortcut.register('CommandOrControl+Alt+Shift+T', () => {
      void windowsNative.setNativeTaskbarHidden(false);
    });
  });
}

app.on('will-quit', () => {
  void windowsNative.stopMagFeed();
  windowsNative.restoreNativeTaskbarSync();
  globalShortcut.unregisterAll();
  if (gameGuardTimer) {
    clearInterval(gameGuardTimer);
    gameGuardTimer = null;
  }
  if (feedWatcher) {
    feedWatcher.close();
    feedWatcher = null;
  }
  if (codexWatcher) {
    codexWatcher.close();
    codexWatcher = null;
  }
  if (webhookServer) {
    webhookServer.close();
    webhookServer = null;
  }
});

app.on('window-all-closed', () => {
  windowsNative.restoreNativeTaskbarSync();
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
