const { execFileSync, spawn } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');

const IS_WIN = process.platform === 'win32';
const WORKER_SCRIPT = path.join(__dirname, 'winWorker.ps1');
const HOST_CS_SOURCE = path.join(__dirname, 'LiquidWinHost.cs');

let nativeTaskbarHidden = false;
let compiledDllPath = '';

/**
 * Compiles LiquidWinHost.cs -> cached LiquidWinHost-<sha1>.dll ONCE via .NET csc.exe
 * with `windowsHide: true` (CREATE_NO_WINDOW). Subsequent starts load the DLL directly
 * via Assembly.LoadFrom — ZERO Add-Type, ZERO csc.exe console flash, ~50MB less RAM!
 */
function ensurePrecompiledHostDll() {
  if (!IS_WIN) return '';
  if (compiledDllPath && fs.existsSync(compiledDllPath)) return compiledDllPath;
  try {
    if (!fs.existsSync(HOST_CS_SOURCE)) return '';
    const src = fs.readFileSync(HOST_CS_SOURCE);
    const hash = crypto.createHash('sha1').update(src).digest('hex').slice(0, 12);
    const cacheDir = path.join(os.tmpdir(), 'liquid-island-native');
    if (!fs.existsSync(cacheDir)) fs.mkdirSync(cacheDir, { recursive: true });
    const dllFile = path.join(cacheDir, `LiquidWinHost-${hash}.dll`);

    if (fs.existsSync(dllFile)) {
      compiledDllPath = dllFile;
      return dllFile;
    }

    const windir = process.env.WINDIR || 'C:\\Windows';
    const cscCandidates = [
      path.join(windir, 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe'),
      path.join(windir, 'Microsoft.NET', 'Framework', 'v4.0.30319', 'csc.exe'),
    ];
    const cscBin = cscCandidates.find((p) => fs.existsSync(p));
    if (!cscBin) return '';

    execFileSync(
      cscBin,
      [
        '/nologo',
        '/target:library',
        '/optimize+',
        '/r:System.Drawing.dll',
        `/out:${dllFile}`,
        HOST_CS_SOURCE,
      ],
      {
        windowsHide: true,
        stdio: 'ignore',
        timeout: 12000,
      }
    );

    if (fs.existsSync(dllFile)) {
      compiledDllPath = dllFile;
      // Clean up stale older DLL builds
      try {
        for (const f of fs.readdirSync(cacheDir)) {
          if (f.startsWith('LiquidWinHost-') && f.endsWith('.dll') && f !== path.basename(dllFile)) {
            try { fs.unlinkSync(path.join(cacheDir, f)); } catch { }
          }
        }
      } catch { }
      return dllFile;
    }
  } catch {
    // Fallback gracefully to winWorker.ps1 Add-Type if csc.exe unavailable
  }
  return '';
}

// ---------------------------------------------------------------------------
// Single Persistent Zero-Recompile PowerShell Worker
// Uses pre-compiled LiquidWinHost.dll (~20MB working set, ZERO console flash!)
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
  // Backoff 15s after an unexpected exit so we NEVER spam PowerShell restarts!
  if (lastWorkerCrashAt > 0 && Date.now() - lastWorkerCrashAt < 15000) {
    return Promise.resolve(false);
  }

  workerStartPromise = new Promise((resolve) => {
    try {
      const dllPath = ensurePrecompiledHostDll();
      const child = spawn(
        'powershell.exe',
        [
          '-NoLogo',
          '-NoProfile',
          '-NonInteractive',
          '-WindowStyle',
          'Hidden',
          '-ExecutionPolicy',
          'Bypass',
          '-File',
          WORKER_SCRIPT,
        ],
        {
          windowsHide: true,
          shell: false,
          stdio: ['pipe', 'pipe', 'ignore'],
          env: {
            ...process.env,
            LIQUID_HOST_DLL: dllPath,
          },
        }
      );

      workerProc = child;
      stdoutBuf = '';

      const startupTimer = setTimeout(() => {
        if (!workerReady) {
          resolve(false);
        }
      }, 8000);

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
// 1. Reversible Native Windows Taskbar Hide / Show
// ---------------------------------------------------------------------------

async function setNativeTaskbarHidden(hidden) {
  const wantHidden = Boolean(hidden);
  if (!IS_WIN) {
    nativeTaskbarHidden = wantHidden;
    return true;
  }
  const res = await callWorker('taskbar', { visible: !wantHidden }, 4000);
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
    const script =
      'Add-Type "using System;using System.Runtime.InteropServices;public class T{[DllImport(\\"user32.dll\\")]public static extern IntPtr FindWindow(string c,string w);[DllImport(\\"user32.dll\\")]public static extern bool ShowWindow(IntPtr h,int n);}"; $h=[T]::FindWindow("Shell_TrayWnd",$null); if($h -ne [IntPtr]::Zero){[T]::ShowWindow($h,5)|Out-Null}';
    execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command', script], {
      timeout: 2500,
      windowsHide: true,
      stdio: 'ignore',
    });
  } catch {
    // Ignore
  }
  nativeTaskbarHidden = false;
  cleanupWorker();
  return true;
}

// ---------------------------------------------------------------------------
// 2. Visible Desktop Windows & Focus (Cached 2.5s, Zero Recompile!)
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
// 3. System Stats (Node OS instant CPU/RAM + 5s cached Battery/Audio)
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
  const memoryTotalGb = Math.round((totalBytes / (1024 ** 3)) * 10) / 10;
  const memoryUsedGb = Math.round((usedBytes / (1024 ** 3)) * 10) / 10;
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
// 4. App Launcher (Direct Spawn / Shell Open — Zero PowerShell)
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
// 5. Media Session (SMTC + QQMusic/CloudMusic Title Fallback, 3s Cached)
// ---------------------------------------------------------------------------

let mediaCache = { data: null, updatedAt: 0 };
const MUSIC_PROCESSES = new Set(['qqmusic', 'cloudmusic', 'spotify', 'kugou', 'kwmusic', 'applemusic']);

async function getMediaSession() {
  if (!IS_WIN) return null;
  const now = Date.now();
  if (now - mediaCache.updatedAt < 3000) {
    return mediaCache.data;
  }

  const res = await callWorker('media', {}, 3000);
  if (res.ok && res.data && res.data.title) {
    mediaCache = { data: res.data, updatedAt: Date.now() };
    return res.data;
  }

  // Lightweight window-title fallback ONLY using cached window list (no extra spawn)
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
// 6. Lightweight Real Windows Downloads Folder Monitor (Pure Node fs — <0.5ms)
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
// 7. Cached Real Windows Desktop Wallpaper Optical Backdrop (0% Idle CPU)
//    Reads TranscodedWallpaper ONCE (cached by mtime+size) so Apple Liquid Glass
//    can physically refract, blur & disperse the real desktop sky/wallpaper!
// ---------------------------------------------------------------------------

let wallpaperCache = { key: '', data: null };

function getWallpaperBackdrop(nativeImage, primaryBounds) {
  if (!IS_WIN || !nativeImage || !primaryBounds) return null;
  const appData = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
  const transcoded = path.join(appData, 'Microsoft', 'Windows', 'Themes', 'TranscodedWallpaper');

  let wpPath = fs.existsSync(transcoded) ? transcoded : '';
  if (!wpPath) {
    try {
      const reg = execFileSync(
        'reg.exe',
        ['query', 'HKCU\\Control Panel\\Desktop', '/v', 'WallPaper'],
        { encoding: 'utf8', windowsHide: true, timeout: 1500 }
      );
      const m = reg.match(/WallPaper\s+REG_SZ\s+(.+)/i);
      if (m && m[1] && fs.existsSync(m[1].trim())) {
        wpPath = m[1].trim();
      }
    } catch {
      // Non-fatal
    }
  }
  if (!wpPath) return null;

  let st;
  try {
    st = fs.statSync(wpPath);
  } catch {
    return wallpaperCache.data;
  }

  const key = `${wpPath}:${st.mtimeMs}:${st.size}:${primaryBounds.width}x${primaryBounds.height}`;
  if (wallpaperCache.key === key && wallpaperCache.data) {
    return wallpaperCache.data;
  }

  try {
    const rawBuf = fs.readFileSync(wpPath);
    const img = nativeImage.createFromBuffer(rawBuf);
    if (img.isEmpty()) return wallpaperCache.data;

    // Resize cleanly to lightweight GPU texture matching display aspect ratio (~70KB JPEG)
    const targetW = Math.min(1280, Math.max(640, Math.round(primaryBounds.width)));
    const targetH = Math.max(360, Math.round((targetW * primaryBounds.height) / Math.max(1, primaryBounds.width)));
    const resized = img.resize({ width: targetW, height: targetH, quality: 'good' });
    const jpegBuf = resized.toJPEG(84);
    const result = {
      dataUrl: `data:image/jpeg;base64,${jpegBuf.toString('base64')}`,
      screenX: primaryBounds.x,
      screenY: primaryBounds.y,
      screenWidth: primaryBounds.width,
      screenHeight: primaryBounds.height,
    };
    wallpaperCache = { key, data: result };
    return result;
  } catch {
    return wallpaperCache.data;
  }
}

async function getStartApps() {
  if (!IS_WIN) return [];
  const res = await callWorker('start_apps', {}, 6000);
  return res.ok && Array.isArray(res.data) ? res.data : [];
}

async function extractIconsForPaths(paths) {
  if (!IS_WIN || !Array.isArray(paths) || paths.length === 0) return {};
  const res = await callWorker('extract_icons', { paths: paths.slice(0, 24) }, 2800);
  return res.ok && res.data && typeof res.data === 'object' ? res.data : {};
}

async function queryWindowsSystemIndex(query, limit = 20) {
  if (!IS_WIN || !query || String(query).trim().length < 2) return [];
  const res = await callWorker('system_search', { query: String(query).trim(), limit }, 2500);
  return res.ok && Array.isArray(res.data) ? res.data : [];
}

module.exports = {
  setNativeTaskbarHidden,
  isNativeTaskbarHidden,
  restoreNativeTaskbarSync,
  cleanupWorker,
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
  getWallpaperBackdrop,
  getStartApps,
  extractIconsForPaths,
  queryWindowsSystemIndex,
};
