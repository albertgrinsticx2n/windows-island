const { execFileSync, spawn } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');

const IS_WIN = process.platform === 'win32';
const HOST_CS_SOURCE = path.join(__dirname, 'LiquidWinHost.cs');
const LOCAL_BIN_DIR = path.join(__dirname, 'bin');

let nativeTaskbarHidden = false;
let resolvedHostExe = '';
let cachedGameGuard = { hideOverlay: false, pauseCapture: false, process: '', updatedAt: 0 };

/**
 * Ensures the native Win32 GUI-subsystem host (`LiquidWinHost-<hash>.exe`, /target:winexe) exists.
 * Hash-versioned binary avoids Windows file-lock collisions when rebuilding while running, and
 * has ZERO `powershell.exe` anywhere -> architecturally IMPOSSIBLE to flash a console window!
 */
function ensureNativeHostExe() {
  if (!IS_WIN) return '';
  if (resolvedHostExe && fs.existsSync(resolvedHostExe)) return resolvedHostExe;

  try {
    if (!fs.existsSync(HOST_CS_SOURCE)) {
      return '';
    }

    const srcHash = crypto.createHash('sha1').update(fs.readFileSync(HOST_CS_SOURCE)).digest('hex').slice(0, 12);
    const localVersionedExe = path.join(LOCAL_BIN_DIR, `LiquidWinHost-${srcHash}.exe`);

    // Fast path: prebuilt electron/bin/LiquidWinHost-<hash>.exe already exists (0ms!)
    if (fs.existsSync(localVersionedExe)) {
      resolvedHostExe = localVersionedExe;
      return localVersionedExe;
    }

    // Fallback cache path in %TEMP% (works even if app directory is read-only)
    const cacheDir = path.join(os.tmpdir(), 'liquid-island-native');
    if (!fs.existsSync(cacheDir)) fs.mkdirSync(cacheDir, { recursive: true });
    const tempExe = path.join(cacheDir, `LiquidWinHost-${srcHash}.exe`);
    if (fs.existsSync(tempExe)) {
      resolvedHostExe = tempExe;
      return tempExe;
    }

    const windir = process.env.WINDIR || 'C:\\Windows';
    const cscBin = [
      path.join(windir, 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe'),
      path.join(windir, 'Microsoft.NET', 'Framework', 'v4.0.30319', 'csc.exe'),
    ].find((p) => fs.existsSync(p));

    if (!cscBin) {
      return '';
    }

    execFileSync(
      cscBin,
      [
        '/nologo',
        '/target:winexe',
        '/optimize+',
        '/r:System.Drawing.dll',
        '/r:System.Windows.Forms.dll',
        '/r:System.Web.Extensions.dll',
        '/r:System.Data.dll',
        `/out:${tempExe}`,
        HOST_CS_SOURCE,
      ],
      { windowsHide: true, stdio: 'ignore', timeout: 15000 }
    );

    if (fs.existsSync(tempExe)) {
      resolvedHostExe = tempExe;
      try {
        fs.mkdirSync(LOCAL_BIN_DIR, { recursive: true });
        fs.copyFileSync(tempExe, localVersionedExe);
        resolvedHostExe = localVersionedExe;
      } catch {
        // Read-only app dir: tempExe works identically
      }
      return resolvedHostExe;
    }
  } catch {
    return '';
  }
  return '';
}

// ---------------------------------------------------------------------------
// Single Persistent Native Win32 GUI Host Process (~3.4MB RAM, ZERO PowerShell!)
// ---------------------------------------------------------------------------

let workerProc = null;
let workerReady = false;
let workerStartPromise = null;
let lastWorkerCrashAt = 0;
let nextReqId = 1;
const pending = new Map();
let stdoutBuf = '';

function cleanupWorker() {
  for (const [, entry] of pending) {
    clearTimeout(entry.timer);
    entry.resolve({ ok: false, data: null });
  }
  pending.clear();
  if (workerProc) {
    try {
      workerProc.kill();
    } catch {
      // Ignore
    }
    workerProc = null;
  }
  workerReady = false;
  workerStartPromise = null;
  stdoutBuf = '';
}

function ensureWorker() {
  if (!IS_WIN) return Promise.resolve(false);
  if (workerProc && workerReady) return Promise.resolve(true);
  if (workerStartPromise) return workerStartPromise;
  if (lastWorkerCrashAt > 0 && Date.now() - lastWorkerCrashAt < 15000) {
    return Promise.resolve(false);
  }

  workerStartPromise = new Promise((resolve) => {
    try {
      const exePath = ensureNativeHostExe();
      if (!exePath) {
        workerStartPromise = null;
        resolve(false);
        return;
      }

      const child = spawn(exePath, [], {
        windowsHide: true,
        shell: false,
        stdio: ['pipe', 'pipe', 'ignore'],
      });

      workerProc = child;
      stdoutBuf = '';

      const startupTimer = setTimeout(() => {
        if (!workerReady) {
          resolve(false);
        }
      }, 6000);

      child.stdout.setEncoding('utf8');
      child.stdout.on('data', (chunk) => {
        stdoutBuf += chunk;
        let nl = stdoutBuf.indexOf('\n');
        while (nl >= 0) {
          const line = stdoutBuf.slice(0, nl).trim();
          stdoutBuf = stdoutBuf.slice(nl + 1);
          if (line) {
            try {
              const msg = JSON.parse(line);
              if (msg.ready) {
                workerReady = true;
                clearTimeout(startupTimer);
                resolve(true);
              } else if (msg.id && pending.has(msg.id)) {
                const entry = pending.get(msg.id);
                pending.delete(msg.id);
                clearTimeout(entry.timer);
                entry.resolve(msg);
              }
            } catch {
              // Ignore malformed line
            }
          }
          nl = stdoutBuf.indexOf('\n');
        }
      });

      child.on('exit', () => {
        clearTimeout(startupTimer);
        lastWorkerCrashAt = Date.now();
        if (!workerReady) resolve(false);
        cleanupWorker();
      });

      child.on('error', () => {
        clearTimeout(startupTimer);
        lastWorkerCrashAt = Date.now();
        if (!workerReady) resolve(false);
        cleanupWorker();
      });
    } catch {
      cleanupWorker();
      resolve(false);
    }
  });

  return workerStartPromise;
}

async function callWorker(cmd, payload = {}, timeoutMs = 4000) {
  if (!IS_WIN) return { ok: false, data: null };
  const ready = await ensureWorker();
  if (!ready || !workerProc || !workerProc.stdin || workerProc.stdin.destroyed) {
    return { ok: false, data: null };
  }

  return new Promise((resolve) => {
    const id = nextReqId++;
    const timer = setTimeout(() => {
      pending.delete(id);
      resolve({ ok: false, data: null, error: 'timeout' });
    }, timeoutMs);

    pending.set(id, { resolve, timer });
    try {
      workerProc.stdin.write(`${JSON.stringify({ id, cmd, ...payload })}\n`, 'utf8');
    } catch {
      pending.delete(id);
      clearTimeout(timer);
      resolve({ ok: false, data: null });
    }
  });
}

// ---------------------------------------------------------------------------
// Instant Zero-Spawn Node OS Metrics (CPU & RAM & Network)
// ---------------------------------------------------------------------------

function sampleCpuTotals() {
  const cpus = os.cpus() || [];
  let idle = 0;
  let total = 0;
  for (const cpu of cpus) {
    const t = cpu.times;
    idle += t.idle;
    total += t.user + t.nice + t.sys + t.idle + t.irq;
  }
  return { idle, total };
}

let prevCpuSample = sampleCpuTotals();
let lastCpuPercent = 8;

function getCpuPercentInstant() {
  const next = sampleCpuTotals();
  const totalDelta = next.total - prevCpuSample.total;
  const idleDelta = next.idle - prevCpuSample.idle;
  if (totalDelta > 0) {
    prevCpuSample = next;
    lastCpuPercent = Math.max(0, Math.min(100, Math.round((1 - idleDelta / totalDelta) * 100)));
  }
  return lastCpuPercent;
}

function getNetworkConnectedInstant() {
  try {
    const interfaces = os.networkInterfaces();
    for (const addrs of Object.values(interfaces)) {
      if (!addrs) continue;
      for (const addr of addrs) {
        if (addr.family === 'IPv4' && !addr.internal && addr.address && !addr.address.startsWith('169.254.')) {
          return true;
        }
      }
    }
  } catch {
    // Ignore
  }
  return false;
}

// ---------------------------------------------------------------------------
// 1. Reversible Native Windows Taskbar Hide / Show (ZERO PowerShell!)
// ---------------------------------------------------------------------------

async function setNativeTaskbarHidden(hidden) {
  const wantHidden = Boolean(hidden);
  if (!IS_WIN) {
    nativeTaskbarHidden = wantHidden;
    return true;
  }
  const res = await callWorker('taskbar', { visible: !wantHidden }, 3000);
  if (res.ok) {
    nativeTaskbarHidden = wantHidden;
    return true;
  }
  return false;
}

function isNativeTaskbarHidden() {
  return nativeTaskbarHidden;
}

function restoreNativeTaskbarSync(force = false) {
  if (!IS_WIN || (!force && !nativeTaskbarHidden)) {
    nativeTaskbarHidden = false;
    cleanupWorker();
    return true;
  }
  try {
    const exePath = ensureNativeHostExe();
    if (exePath) {
      execFileSync(exePath, ['--restore-taskbar'], {
        timeout: 2000,
        windowsHide: true,
        stdio: 'ignore',
      });
    }
  } catch {
    // Ignore
  }
  nativeTaskbarHidden = false;
  cleanupWorker();
  return true;
}

// ---------------------------------------------------------------------------
// 2. Fullscreen Game Protection & True CREATE_NO_WINDOW Hidden CLI Runner
// ---------------------------------------------------------------------------

async function getGameGuardState() {
  if (!IS_WIN) return { hideOverlay: false, pauseCapture: false, process: '' };
  const now = Date.now();
  if (now - cachedGameGuard.updatedAt < 1500) {
    return cachedGameGuard;
  }
  const res = await callWorker('game_guard_state', { excludePid: process.pid }, 1500);
  const d = res.ok && res.data && typeof res.data === 'object' ? res.data : {};
  cachedGameGuard = {
    hideOverlay: Boolean(d.hideOverlay),
    pauseCapture: Boolean(d.pauseCapture),
    process: String(d.process || ''),
    updatedAt: Date.now(),
  };
  return cachedGameGuard;
}

async function isFullscreenGame() {
  const st = await getGameGuardState();
  return st.hideOverlay || st.pauseCapture;
}

async function runHiddenCli(bin, args = [], timeoutMs = 15000) {
  if (!IS_WIN) return { ok: false, error: 'win32 only' };
  // Never spawn any CLI while a game or game lobby (LoL/Vanguard) is active!
  const guard = await getGameGuardState();
  if (guard.hideOverlay || guard.pauseCapture) {
    return { ok: false, error: 'paused-during-game' };
  }
  const res = await callWorker('run_hidden_cli', { bin, args, timeoutMs }, timeoutMs + 2500);
  if (res.ok && res.data && typeof res.data === 'object') {
    return res.data;
  }
  return { ok: false, error: res.error || 'cli failed' };
}

// ---------------------------------------------------------------------------
// 3. Safe Apple Top-Down Window Unfold / Upward Collapse (Game & Anti-Cheat Safe!)
// ---------------------------------------------------------------------------

function normalizeOrigin(origin) {
  if (!origin || typeof origin !== 'object') return { ox: 0, oy: 0, ow: 0, oh: 0 };
  return {
    ox: Math.round(Number(origin.x) || 0),
    oy: Math.round(Number(origin.y) || 0),
    ow: Math.round(Number(origin.width) || 0),
    oh: Math.round(Number(origin.height) || 0),
  };
}

async function animateFocusWindow(hwnd, origin) {
  const num = Number(hwnd);
  if (!IS_WIN || !Number.isFinite(num) || num <= 0) return false;
  const o = normalizeOrigin(origin);
  const res = await callWorker('animate_focus', { hwnd: Math.trunc(num), ...o }, 2500);
  windowsCache.updatedAt = 0;
  if (res.ok && res.data) return true;
  return windowAction(num, 'focus');
}

async function animateMinimizeWindow(hwnd, origin) {
  const num = Number(hwnd);
  if (!IS_WIN || !Number.isFinite(num) || num <= 0) return false;
  const o = normalizeOrigin(origin);
  const res = await callWorker('animate_minimize', { hwnd: Math.trunc(num), ...o }, 2500);
  windowsCache.updatedAt = 0;
  if (res.ok && res.data) return true;
  return windowAction(num, 'minimize');
}

async function animateLaunchApp(targetPath, appId, origin, shell) {
  if (IS_WIN) {
    const o = normalizeOrigin(origin);
    // Start pre-launch watcher right before launching so the new app unfolds downward from the clicked Top Dock icon
    await callWorker('animate_launch_watch', { excludePid: process.pid, ...o }, 800);
  }
  if (appId) {
    try {
      spawn('explorer.exe', [`shell:AppsFolder\\${appId}`], {
        detached: true,
        stdio: 'ignore',
        windowsHide: true,
      }).unref();
      return true;
    } catch {
      return false;
    }
  }
  return launchApp(targetPath, shell);
}

// ---------------------------------------------------------------------------
// 4. Visible Desktop Windows, Focus & Processes
// ---------------------------------------------------------------------------

let windowsCache = { data: [], updatedAt: 0 };

async function getRunningWindows() {
  if (!IS_WIN) return [];
  const now = Date.now();
  if (now - windowsCache.updatedAt < 2500) {
    return windowsCache.data;
  }
  const res = await callWorker('windows', { excludePid: process.pid }, 3500);
  if (res.ok && Array.isArray(res.data)) {
    windowsCache = { data: res.data, updatedAt: Date.now() };
  }
  return windowsCache.data;
}

async function focusWindow(hwnd) {
  const num = Number(hwnd);
  if (!IS_WIN || !Number.isFinite(num) || num <= 0) return false;
  const res = await callWorker('focus', { hwnd: Math.trunc(num) }, 2500);
  windowsCache.updatedAt = 0;
  return Boolean(res.ok);
}

async function windowAction(hwnd, action) {
  const num = Number(hwnd);
  if (!IS_WIN || !Number.isFinite(num) || num <= 0) return false;
  const res = await callWorker('window_action', { hwnd: Math.trunc(num), action: String(action || '') }, 2500);
  windowsCache.updatedAt = 0;
  return Boolean(res.ok && res.data);
}

let procsCache = { data: [], updatedAt: 0 };

async function getTopProcesses() {
  if (!IS_WIN) return [];
  const now = Date.now();
  if (now - procsCache.updatedAt < 3000) {
    return procsCache.data;
  }
  const res = await callWorker('processes', { excludePid: process.pid }, 3500);
  if (res.ok && Array.isArray(res.data)) {
    procsCache = { data: res.data, updatedAt: Date.now() };
  }
  return procsCache.data;
}

async function killProcess(pid, processName) {
  if (!IS_WIN) return false;
  if (typeof processName === 'string' && processName.trim()) {
    const res = await callWorker(
      'kill_process_group',
      { name: processName.trim(), excludePid: process.pid },
      3000
    );
    windowsCache.updatedAt = 0;
    procsCache.updatedAt = 0;
    if (res.ok && res.data) return true;
  }
  const num = Number(pid);
  if (!Number.isFinite(num) || num <= 4) return false;
  const res = await callWorker('kill_process', { pid: Math.trunc(num) }, 2500);
  windowsCache.updatedAt = 0;
  procsCache.updatedAt = 0;
  return Boolean(res.ok && res.data);
}

// ---------------------------------------------------------------------------
// 5. System Stats (Node OS instant CPU/RAM + 5s cached Battery/Audio)
// ---------------------------------------------------------------------------

let batAudioCache = {
  batteryPercent: null,
  isCharging: true,
  volumePercent: 50,
  isMuted: false,
  updatedAt: 0,
};

async function getSystemStats() {
  const totalBytes = os.totalmem();
  const freeBytes = os.freemem();
  const usedBytes = Math.max(0, totalBytes - freeBytes);
  const memoryTotalGb = Math.round((totalBytes / 1024 ** 3) * 10) / 10;
  const memoryUsedGb = Math.round((usedBytes / 1024 ** 3) * 10) / 10;
  const memoryPercent = totalBytes > 0 ? Math.round((usedBytes / totalBytes) * 100) : 0;

  const now = Date.now();
  if (IS_WIN && now - batAudioCache.updatedAt > 5000) {
    const res = await callWorker('battery_audio', {}, 3000);
    if (res.ok && res.data) {
      batAudioCache = {
        batteryPercent: typeof res.data.batteryPercent === 'number' ? res.data.batteryPercent : null,
        isCharging: Boolean(res.data.isCharging),
        volumePercent: typeof res.data.volumePercent === 'number' ? res.data.volumePercent : batAudioCache.volumePercent,
        isMuted: Boolean(res.data.isMuted),
        updatedAt: Date.now(),
      };
    }
  }

  return {
    cpuPercent: getCpuPercentInstant(),
    memoryPercent,
    memoryUsedGb,
    memoryTotalGb,
    batteryPercent: batAudioCache.batteryPercent,
    isCharging: batAudioCache.isCharging,
    volumePercent: batAudioCache.volumePercent,
    isMuted: batAudioCache.isMuted,
    wifiConnected: getNetworkConnectedInstant(),
  };
}

async function setSystemVolume(percent) {
  const clamped = Math.max(0, Math.min(100, Math.round(Number(percent) || 0)));
  batAudioCache.volumePercent = clamped;
  if (clamped > 0) batAudioCache.isMuted = false;
  if (!IS_WIN) return true;
  const res = await callWorker('set_volume', { percent: clamped }, 2000);
  return Boolean(res.ok);
}

async function toggleSystemMute() {
  if (!IS_WIN) {
    batAudioCache.isMuted = !batAudioCache.isMuted;
    return batAudioCache.isMuted;
  }
  const res = await callWorker('toggle_mute', {}, 2000);
  if (res.ok && typeof res.data === 'boolean') {
    batAudioCache.isMuted = res.data;
  }
  return batAudioCache.isMuted;
}

async function showDesktop() {
  if (!IS_WIN) return true;
  const res = await callWorker('show_desktop', {}, 2500);
  return Boolean(res.ok);
}

async function systemPower(action) {
  if (!IS_WIN) return false;
  if (action !== 'lock' && action !== 'sleep') return false;
  const res = await callWorker('power', { action }, 2500);
  return Boolean(res.ok);
}

// ---------------------------------------------------------------------------
// 6. App Launcher (Direct Spawn / Shell Open — Zero PowerShell)
// ---------------------------------------------------------------------------

const APP_MAP = {
  explorer: { cmd: 'explorer.exe', args: [] },
  edge: { cmd: 'msedge.exe', args: [] },
  terminal: { cmd: 'wt.exe', args: [] },
  wt: { cmd: 'wt.exe', args: [] },
  vscode: { cmd: 'code.cmd', args: [] },
  code: { cmd: 'code.cmd', args: [] },
  notepad: { cmd: 'notepad.exe', args: [] },
  calc: { cmd: 'calc.exe', args: [] },
  taskmgr: { cmd: 'taskmgr.exe', args: [] },
  settings: { uri: 'ms-settings:' },
  paint: { cmd: 'mspaint.exe', args: [] },
  control: { cmd: 'control.exe', args: [] },
};

async function launchApp(target, shell) {
  const raw = String(target || '').trim();
  if (!raw) return false;
  const key = raw.toLowerCase();
  const mapped = APP_MAP[key];

  try {
    if (mapped?.uri && shell) {
      await shell.openExternal(mapped.uri);
      return true;
    }
    if (mapped?.cmd) {
      const isBatch = mapped.cmd.endsWith('.cmd') || mapped.cmd.endsWith('.bat');
      const child = spawn(mapped.cmd, mapped.args, {
        detached: true,
        stdio: 'ignore',
        windowsHide: isBatch,
        shell: isBatch,
      });
      child.unref();
      return true;
    }
    if (raw.startsWith('ms-settings:') && shell) {
      await shell.openExternal(raw);
      return true;
    }
    if (fs.existsSync(raw) && shell) {
      await shell.openPath(raw);
      return true;
    }
  } catch {
    return false;
  }
  return false;
}

// ---------------------------------------------------------------------------
// 7. Media Session (Zero-PowerShell Window-Title Music Detector, 3s Cached)
// ---------------------------------------------------------------------------

let mediaCache = { data: null, updatedAt: 0 };
const MUSIC_PROCESSES = new Set(['qqmusic', 'cloudmusic', 'spotify', 'kugou', 'kwmusic', 'applemusic']);

async function getMediaSession() {
  if (!IS_WIN) return null;
  const now = Date.now();
  if (now - mediaCache.updatedAt < 3000) {
    return mediaCache.data;
  }

  const wins = await getRunningWindows();
  for (const w of wins) {
    const proc = String(w.processName || '').toLowerCase();
    if (!MUSIC_PROCESSES.has(proc)) continue;
    const rawTitle = String(w.title || '').trim();
    if (!rawTitle || rawTitle === 'QQ音乐' || rawTitle === '网易云音乐' || rawTitle === 'Spotify') continue;
    const parts = rawTitle.split(/\s+[-–—]\s+/);
    const info = {
      title: (parts[0] || rawTitle).trim(),
      artist: (parts[1] || w.processName).trim(),
      album: '',
      isPlaying: true,
      positionSec: 0,
      durationSec: 0,
      sourceApp: w.processName,
    };
    mediaCache = { data: info, updatedAt: Date.now() };
    return info;
  }

  mediaCache = { data: null, updatedAt: Date.now() };
  return null;
}

async function sendMediaControl(action) {
  if (!IS_WIN) return false;
  const res = await callWorker('media_control', { action }, 2500);
  mediaCache.updatedAt = 0;
  return Boolean(res.ok);
}

// ---------------------------------------------------------------------------
// 8. Lightweight Real Windows Downloads Folder Monitor (Pure Node fs — <0.5ms)
// ---------------------------------------------------------------------------

const DOWNLOAD_EXTS = ['.crdownload', '.part', '.tmp', '.downloading', '.fdmdownload', '.opdownload'];
const downloadPrevMap = new Map();

function getActiveDownloads() {
  const downloadsDir = path.join(os.homedir(), 'Downloads');
  const now = Date.now();
  const active = [];
  if (!fs.existsSync(downloadsDir)) return active;

  let names = [];
  try {
    names = fs.readdirSync(downloadsDir);
  } catch {
    return active;
  }

  const seen = new Set();
  for (const name of names) {
    const lower = name.toLowerCase();
    const matchedExt = DOWNLOAD_EXTS.find((ext) => lower.endsWith(ext));
    if (!matchedExt) continue;
    const fullPath = path.join(downloadsDir, name);
    try {
      const st = fs.statSync(fullPath);
      if (!st.isFile() || now - st.mtimeMs > 10 * 60 * 1000) continue;
      seen.add(name);
      const prev = downloadPrevMap.get(name);
      let speedBytesPerSec = 0;
      if (prev && now > prev.ts) {
        const dtSec = (now - prev.ts) / 1000;
        speedBytesPerSec = dtSec > 0 ? Math.round(Math.max(0, st.size - prev.size) / dtSec) : 0;
      }
      downloadPrevMap.set(name, { size: st.size, ts: now });
      active.push({
        id: `dl_${name}`,
        fileName: name.slice(0, name.length - matchedExt.length) || name,
        bytesDownloaded: st.size,
        speedBytesPerSec,
        updatedAt: new Date(st.mtimeMs).toISOString(),
      });
    } catch {
      // File may have just completed
    }
  }
  for (const k of downloadPrevMap.keys()) {
    if (!seen.has(k)) downloadPrevMap.delete(k);
  }
  return active;
}

// ---------------------------------------------------------------------------
// 9. Start Apps, Icons & Windows SystemIndex (via Native LiquidWinHost.exe)
// ---------------------------------------------------------------------------

async function getStartApps() {
  if (!IS_WIN) return [];
  const res = await callWorker('start_apps', {}, 5000);
  return res.ok && Array.isArray(res.data) ? res.data : [];
}

async function extractIconsForPaths(paths) {
  if (!IS_WIN || !Array.isArray(paths) || paths.length === 0) return {};
  const res = await callWorker('extract_icons', { paths: paths.slice(0, 24) }, 2800);
  return res.ok && res.data && typeof res.data === 'object' ? res.data : {};
}

async function queryWindowsSystemIndex(query, limit = 18) {
  if (!IS_WIN || !query || String(query).trim().length < 2) return [];
  const res = await callWorker('system_search', { query: String(query).trim(), limit }, 2500);
  return res.ok && Array.isArray(res.data) ? res.data : [];
}

async function startMagFeed(excludeHwnd, x, y, w, h) {
  if (!IS_WIN || w < 16 || h < 16) return { ok: false, hostHwnd: '' };
  const res = await callWorker(
    'start_mag_feed',
    {
      excludeHwnd: Number(excludeHwnd) || 0,
      x: Math.round(x),
      y: Math.round(y),
      w: Math.round(w),
      h: Math.round(h),
    },
    3000
  );
  return res.ok && res.data && typeof res.data === 'object' ? res.data : { ok: false, hostHwnd: '' };
}

async function stopMagFeed() {
  if (!IS_WIN) return true;
  await callWorker('stop_mag_feed', {}, 1500);
  return true;
}

async function checkBackdropDirty(x, y, w, h) {
  if (!IS_WIN || w < 16 || h < 16) return { dirty: false, skipped: false };
  const res = await callWorker(
    'check_backdrop_dirty',
    { x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h) },
    800
  );
  return res.ok && res.data && typeof res.data === 'object' ? res.data : { dirty: false, skipped: false };
}

async function captureScreenRegion(x, y, w, h, outW, outH, prevHash = '') {
  if (!IS_WIN || w < 16 || h < 16) return { changed: false };
  const res = await callWorker(
    'capture_region',
    {
      x: Math.round(x),
      y: Math.round(y),
      w: Math.round(w),
      h: Math.round(h),
      outW: Math.round(outW || w),
      outH: Math.round(outH || h),
      prevHash: String(prevHash || ''),
    },
    1800
  );
  return res.ok && res.data && typeof res.data === 'object' ? res.data : { changed: false };
}

function getWallpaperBackdrop() {
  return null;
}

module.exports = {
  setNativeTaskbarHidden,
  isNativeTaskbarHidden,
  restoreNativeTaskbarSync,
  cleanupWorker,
  getGameGuardState,
  isFullscreenGame,
  runHiddenCli,
  animateFocusWindow,
  animateMinimizeWindow,
  animateLaunchApp,
  getRunningWindows,
  focusWindow,
  windowAction,
  getTopProcesses,
  killProcess,
  getSystemStats,
  setSystemVolume,
  toggleSystemMute,
  showDesktop,
  launchApp,
  systemPower,
  getMediaSession,
  sendMediaControl,
  getActiveDownloads,
  startMagFeed,
  stopMagFeed,
  checkBackdropDirty,
  captureScreenRegion,
  getWallpaperBackdrop,
  getStartApps,
  extractIconsForPaths,
  queryWindowsSystemIndex,
};
