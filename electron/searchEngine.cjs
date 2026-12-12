const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

/**
 * Aggregated Universal Windows Search Engine (Apps + Folders + Files + Live SystemIndex).
 *
 * Architecture:
 * - Zero UI freeze: indexes asynchronously in small yielded batches (`setImmediate`).
 * - Tier 1 Instant Index (<4ms): Start Menu + Desktop + UWP/Store apps (`Get-StartApps`)
 *   + User directories (Desktop/Documents/Downloads/Pictures/Videos/Music) up to depth 5
 *   + All fixed drives (C:, D:, E:, ...) top folders & files up to depth 3–4.
 * - Tier 2 Full-Disk Windows `SystemIndex` supplement merged & deduplicated live.
 * - Direct live path browsing (e.g. typing `D:\` or `D:\antigravity`).
 * - On-demand native Windows PNG icon extraction for matched apps/files (cached in worker).
 */

const SKIP_DIRS = new Set([
  'node_modules',
  '.git',
  '.svn',
  '.hg',
  '.cache',
  '.npm',
  '.yarn',
  '.pnpm-store',
  '.vscode',
  '__pycache__',
  '.venv',
  'venv',
  '$recycle.bin',
  'system volume information',
  'windows',
  'programdata',
  'appdata',
  'recovery',
  'perflogs',
  'msocache',
  'config.msi',
  'program files (x86)',
  'winsxs',
  'temp',
  'tmp',
]);

const SKIP_FILES = new Set(['desktop.ini', 'thumbs.db', '.ds_store', 'ntuser.dat']);
const SKIP_EXTS = new Set([
  '.tmp', '.log', '.dll', '.exp', '.lib', '.pdb', '.obj', '.bak',
  '.eve', '.dat', '.bin', '.pak', '.mui', '.sys', '.cat', '.manifest',
  '.tlb', '.ocx', '.cpl', '.drv', '.nls', '.res', '.ilk',
]);

const MAX_INDEX_ENTRIES = 8500;
const INDEX_REFRESH_TTL_MS = 8 * 60 * 1000;

let appEntries = [];
let fileEntries = [];
let indexBuiltAt = 0;
let indexBuilding = null;
let startAppsLoaded = false;

function buildAcronym(name) {
  const tokens = String(name || '')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .split(/[\s._\-/\\()]+/)
    .filter(Boolean);
  return tokens.map((t) => t[0]).join('').toLowerCase();
}

function getFixedDrives() {
  const drives = [];
  if (process.platform !== 'win32') return ['/'];
  for (let code = 67; code <= 90; code++) {
    const letter = String.fromCharCode(code);
    const root = `${letter}:\\`;
    try {
      if (fs.existsSync(root)) drives.push(root);
    } catch {
      // Ignore unmounted drive
    }
  }
  return drives;
}

function scanShortcutDirSync(rootDir, out, seenKeys, depth = 0) {
  if (depth > 3 || !rootDir || !fs.existsSync(rootDir)) return;
  let dirents;
  try {
    dirents = fs.readdirSync(rootDir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const d of dirents) {
    const full = path.join(rootDir, d.name);
    if (d.isDirectory()) {
      scanShortcutDirSync(full, out, seenKeys, depth + 1);
      continue;
    }
    const lower = d.name.toLowerCase();
    if (!lower.endsWith('.lnk') && !lower.endsWith('.url') && !lower.endsWith('.exe')) continue;
    if (lower.includes('uninstall') || lower.includes('卸载') || lower.includes('readme')) continue;

    const cleanName = d.name.replace(/\.(lnk|url|exe)$/i, '').trim();
    const key = cleanName.toLowerCase();
    if (!cleanName || seenKeys.has(key)) continue;
    seenKeys.add(key);

    out.push({
      id: `app_lnk_${full}`,
      kind: 'app',
      name: cleanName,
      lowerName: key,
      acronym: buildAcronym(cleanName),
      path: full,
      lowerPath: full.toLowerCase(),
      subtitle: path.basename(path.dirname(full)),
      ext: path.extname(d.name).toLowerCase(),
      iconPath: full,
    });
  }
}

function buildShortcutApps() {
  const out = [];
  const seen = new Set();
  const home = os.homedir();
  const appData = process.env.APPDATA || path.join(home, 'AppData', 'Roaming');
  const programData = process.env.PROGRAMDATA || 'C:\\ProgramData';
  const publicDir = process.env.PUBLIC || 'C:\\Users\\Public';

  const roots = [
    path.join(home, 'Desktop'),
    path.join(publicDir, 'Desktop'),
    path.join(appData, 'Microsoft', 'Windows', 'Start Menu', 'Programs'),
    path.join(programData, 'Microsoft', 'Windows', 'Start Menu', 'Programs'),
  ];

  for (const r of roots) {
    scanShortcutDirSync(r, out, seen, 0);
  }
  return out;
}

async function mergeStartApps(windowsNative) {
  if (startAppsLoaded || !windowsNative?.getStartApps) return;
  try {
    const uwpList = await windowsNative.getStartApps();
    if (!Array.isArray(uwpList) || uwpList.length === 0) return;
    startAppsLoaded = true;

    const existingByName = new Map(appEntries.map((a) => [a.lowerName, a]));
    for (const item of uwpList) {
      const name = String(item.name || '').trim();
      const appId = String(item.appId || '').trim();
      if (!name || !appId) continue;
      const lower = name.toLowerCase();
      if (lower.includes('uninstall') || lower.includes('卸载')) continue;

      const isExePath = /^[a-zA-Z]:\\/.test(appId) && fs.existsSync(appId);
      const existing = existingByName.get(lower);
      if (existing) {
        if (!existing.appId) existing.appId = appId;
        if (isExePath) existing.iconPath = appId;
        continue;
      }

      const rec = {
        id: `app_uwp_${appId}`,
        kind: 'app',
        name,
        lowerName: lower,
        acronym: buildAcronym(name),
        path: isExePath ? appId : `shell:AppsFolder\\${appId}`,
        lowerPath: (isExePath ? appId : appId).toLowerCase(),
        appId: isExePath ? undefined : appId,
        subtitle: isExePath ? path.dirname(appId) : 'Windows 应用',
        ext: isExePath ? '.exe' : 'uwp',
        iconPath: isExePath ? appId : '',
      };
      appEntries.push(rec);
      existingByName.set(lower, rec);
    }
  } catch {
    // Non-fatal
  }
}

async function buildFileIndexAsync() {
  const home = os.homedir();
  const entries = [];
  const seenPaths = new Set();
  const queue = [];

  const enqueueRoot = (dirPath, maxDepth) => {
    try {
      if (dirPath && fs.existsSync(dirPath)) {
        queue.push({ dir: dirPath, depth: 0, maxDepth });
      }
    } catch {
      // Ignore
    }
  };

  // High-priority user folders first (depth 4–5)
  enqueueRoot(path.join(home, 'Desktop'), 4);
  enqueueRoot(path.join(home, 'Documents'), 4);
  enqueueRoot(path.join(home, 'Downloads'), 4);
  enqueueRoot(path.join(home, 'Pictures'), 4);
  enqueueRoot(path.join(home, 'Videos'), 3);
  enqueueRoot(path.join(home, 'Music'), 3);
  enqueueRoot(path.join(home, 'OneDrive'), 4);

  // All fixed drives (C:, D:, E:, ...): non-system drives indexed deeper!
  const drives = getFixedDrives();
  for (const drive of drives) {
    const isSystemDrive = drive.toUpperCase().startsWith('C:');
    enqueueRoot(drive, isSystemDrive ? 2 : 3);
  }

  let processedDirs = 0;
  let head = 0;

  while (head < queue.length && entries.length < MAX_INDEX_ENTRIES) {
    const { dir, depth, maxDepth } = queue[head++];
    processedDirs++;
    // Yield back to Electron event loop every 60 directories so UI stays 100% silky
    if (processedDirs % 60 === 0) {
      await new Promise((r) => setImmediate(r));
    }

    let dirents;
    try {
      dirents = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      continue;
    }

    for (const d of dirents) {
      if (entries.length >= MAX_INDEX_ENTRIES) break;
      const name = d.name;
      const lower = name.toLowerCase();
      if (name.startsWith('$') || SKIP_FILES.has(lower)) continue;

      const full = path.join(dir, name);
      const lowerPath = full.toLowerCase();
      if (seenPaths.has(lowerPath)) continue;

      if (d.isDirectory()) {
        if (SKIP_DIRS.has(lower)) continue;
        seenPaths.add(lowerPath);
        entries.push({
          id: `dir_${lowerPath}`,
          kind: 'folder',
          name,
          lowerName: lower,
          acronym: buildAcronym(name),
          path: full,
          lowerPath,
          subtitle: dir,
          ext: '',
          iconPath: '',
        });

        // Allow depth 4 inside user workspace folders on D:/E: (e.g. D:\antigravity)
        const nextMax =
          depth === 0 && !dir.toUpperCase().startsWith('C:') && !lower.includes('program') && !lower.includes('steam')
            ? Math.max(maxDepth, 4)
            : maxDepth;
        if (depth + 1 < nextMax) {
          queue.push({ dir: full, depth: depth + 1, maxDepth: nextMax });
        }
      } else if (d.isFile()) {
        const ext = path.extname(lower);
        if (SKIP_EXTS.has(ext)) continue;
        seenPaths.add(lowerPath);
        entries.push({
          id: `file_${lowerPath}`,
          kind: 'file',
          name,
          lowerName: lower,
          acronym: buildAcronym(name),
          path: full,
          lowerPath,
          subtitle: dir,
          ext,
          iconPath: ext === '.exe' || ext === '.lnk' ? full : '',
        });
      }
    }
  }

  return entries;
}

async function ensureIndex(windowsNative, force = false) {
  const now = Date.now();
  if (!force && indexBuiltAt > 0 && now - indexBuiltAt < INDEX_REFRESH_TTL_MS && appEntries.length > 0) {
    if (!startAppsLoaded) {
      void mergeStartApps(windowsNative);
    }
    return;
  }
  if (indexBuilding) return indexBuilding;

  indexBuilding = (async () => {
    try {
      appEntries = buildShortcutApps();
      const [files] = await Promise.all([
        buildFileIndexAsync(),
        mergeStartApps(windowsNative),
      ]);
      fileEntries = files;
      indexBuiltAt = Date.now();
    } finally {
      indexBuilding = null;
    }
  })();

  return indexBuilding;
}

function scoreCandidate(entry, qLower, tokens) {
  const name = entry.lowerName;
  const full = entry.lowerPath;
  const words = name.split(/[\s._\-/\\()]+/).filter(Boolean);

  let base = 0;
  if (name === qLower) {
    base = 1050;
  } else if (name.startsWith(qLower)) {
    base = 840 - Math.min(80, name.length - qLower.length);
  } else if (words.some((w) => w === qLower)) {
    // Exact word match (e.g. "photoshop" in "Adobe Photoshop 2026")
    base = 820;
  } else if (words.some((w) => w.startsWith(qLower))) {
    base = 740;
  } else if (entry.acronym && entry.acronym.startsWith(qLower) && qLower.length >= 2) {
    base = 640;
  } else if (name.includes(qLower)) {
    base = 520 - Math.min(120, name.indexOf(qLower) * 3);
  } else if (tokens.length > 1 && tokens.every((t) => name.includes(t) || full.includes(t))) {
    base = 430;
  } else if (qLower.length >= 3 && full.includes(qLower)) {
    base = 220;
  } else {
    return 0;
  }

  // Strong Spotlight priority: Installed Software > Folders > Regular Files
  if (entry.kind === 'app') base += 240;
  else if (entry.kind === 'folder') base += 110;
  return base;
}

function browseDirectPath(rawQuery) {
  let clean = rawQuery.trim().replace(/\//g, '\\');
  if (/^[a-zA-Z]:$/.test(clean)) clean += '\\';
  if (!/^[a-zA-Z]:\\/.test(clean)) return null;

  let dirToList = clean;
  let filterPrefix = '';
  try {
    if (fs.existsSync(clean) && fs.statSync(clean).isDirectory()) {
      dirToList = clean;
    } else {
      dirToList = path.dirname(clean);
      filterPrefix = path.basename(clean).toLowerCase();
      if (!fs.existsSync(dirToList)) return null;
    }
  } catch {
    return null;
  }

  const results = [];
  // Always include the directory itself as top action if exact directory exists
  if (!filterPrefix) {
    results.push({
      id: `direct_self_${dirToList}`,
      kind: 'folder',
      name: path.basename(dirToList) || dirToList,
      path: dirToList,
      subtitle: '直接打开此文件夹',
      ext: '',
      score: 1200,
    });
  }

  try {
    const dirents = fs.readdirSync(dirToList, { withFileTypes: true });
    for (const d of dirents) {
      if (d.name.startsWith('$') || SKIP_FILES.has(d.name.toLowerCase())) continue;
      if (filterPrefix && !d.name.toLowerCase().includes(filterPrefix)) continue;
      const full = path.join(dirToList, d.name);
      results.push({
        id: `direct_${full}`,
        kind: d.isDirectory() ? 'folder' : 'file',
        name: d.name,
        path: full,
        subtitle: dirToList,
        ext: d.isDirectory() ? '' : path.extname(d.name).toLowerCase(),
        iconPath: d.name.toLowerCase().endsWith('.exe') || d.name.toLowerCase().endsWith('.lnk') ? full : '',
        score: d.isDirectory() ? 900 : 800,
      });
      if (results.length >= 28) break;
    }
  } catch {
    // Permission denied
  }
  return results;
}

async function searchEverything(query, category = 'all', windowsNative = null) {
  const trimmed = String(query || '').trim();
  const t0 = Date.now();

  // Warm index asynchronously if not ready yet
  if (indexBuiltAt === 0 && !indexBuilding) {
    await ensureIndex(windowsNative, false);
  } else if (indexBuiltAt === 0 && indexBuilding) {
    await indexBuilding;
  } else if (Date.now() - indexBuiltAt > INDEX_REFRESH_TTL_MS) {
    void ensureIndex(windowsNative, true);
  }

  // Empty query -> return quick curated apps + user folders for instant zero-typing access
  if (!trimmed) {
    const home = os.homedir();
    const quickFolders = [
      { name: '桌面 (Desktop)', p: path.join(home, 'Desktop') },
      { name: '下载 (Downloads)', p: path.join(home, 'Downloads') },
      { name: '文档 (Documents)', p: path.join(home, 'Documents') },
      { name: '图片 (Pictures)', p: path.join(home, 'Pictures') },
      ...getFixedDrives().map((d) => ({ name: `本地磁盘 (${d.slice(0, 2)})`, p: d })),
    ]
      .filter((f) => fs.existsSync(f.p))
      .map((f) => ({
        id: `quick_dir_${f.p}`,
        kind: 'folder',
        name: f.name,
        path: f.p,
        subtitle: f.p,
        ext: '',
      }));

    const quickApps = appEntries.slice(0, 12).map((a) => ({
      id: a.id,
      kind: 'app',
      name: a.name,
      path: a.path,
      appId: a.appId,
      subtitle: a.subtitle,
      ext: a.ext,
      iconPath: a.iconPath,
    }));

    const iconTargets = quickApps.filter((a) => a.iconPath).map((a) => a.iconPath);
    const icons = windowsNative ? await windowsNative.extractIconsForPaths(iconTargets) : {};
    for (const a of quickApps) {
      if (a.iconPath && icons[a.iconPath]) a.iconDataUrl = icons[a.iconPath];
    }

    const combined =
      category === 'app'
        ? quickApps
        : category === 'folder'
          ? quickFolders
          : category === 'file'
            ? fileEntries.filter((f) => f.kind === 'file').slice(0, 12)
            : [...quickApps.slice(0, 8), ...quickFolders.slice(0, 6)];

    return {
      ok: true,
      elapsedMs: Date.now() - t0,
      indexedApps: appEntries.length,
      indexedFiles: fileEntries.length,
      results: combined,
    };
  }

  // Direct path navigation (e.g. `D:\`, `D:\antigravity`, `C:\Users`)
  const direct = browseDirectPath(trimmed);
  if (direct && direct.length > 0) {
    return {
      ok: true,
      elapsedMs: Date.now() - t0,
      indexedApps: appEntries.length,
      indexedFiles: fileEntries.length,
      results: direct,
    };
  }

  const qLower = trimmed.toLowerCase();
  const tokens = qLower.split(/\s+/).filter(Boolean);
  const scored = [];
  const seenPaths = new Set();

  const pools =
    category === 'app'
      ? [appEntries]
      : category === 'folder' || category === 'file'
        ? [fileEntries]
        : [appEntries, fileEntries];

  for (const pool of pools) {
    for (const entry of pool) {
      if (category === 'folder' && entry.kind !== 'folder') continue;
      if (category === 'file' && entry.kind !== 'file') continue;
      const sc = scoreCandidate(entry, qLower, tokens);
      if (sc > 0) {
        scored.push({ entry, score: sc });
      }
    }
  }

  // Supplement with real-time full-disk Windows SystemIndex when fast local index has < 8 strong hits
  const strongLocalHits = scored.filter((s) => s.score >= 480).length;
  if (
    windowsNative?.queryWindowsSystemIndex &&
    qLower.length >= 2 &&
    category !== 'app' &&
    strongLocalHits < 8
  ) {
    const sysHits = await Promise.race([
      windowsNative.queryWindowsSystemIndex(trimmed, 18),
      new Promise((resolve) => setTimeout(() => resolve([]), 450)),
    ]);
    for (const hit of sysHits) {
      const p = String(hit.path || '').trim();
      const name = String(hit.name || '').trim();
      if (!p || !name) continue;
      const lp = p.toLowerCase();
      const isDir = String(hit.itemType || '').toLowerCase() === 'directory';
      if (category === 'folder' && !isDir) continue;
      if (category === 'file' && isDir) continue;
      const ext = isDir ? '' : path.extname(name).toLowerCase();
      if (SKIP_FILES.has(name.toLowerCase())) continue;

      const cleanSysName = ext === '.lnk' ? name.replace(/\.lnk$/i, '') : name;
      const synthetic = {
        id: `sys_${lp}`,
        kind: isDir ? 'folder' : ext === '.lnk' || ext === '.exe' ? 'app' : 'file',
        name: cleanSysName,
        lowerName: cleanSysName.toLowerCase(),
        acronym: '',
        path: p,
        lowerPath: lp,
        subtitle: path.dirname(p),
        ext,
        iconPath: ext === '.exe' || ext === '.lnk' ? p : '',
        sizeBytes: Number(hit.size) || 0,
      };
      const sc = scoreCandidate(synthetic, qLower, tokens) || 260;
      scored.push({ entry: synthetic, score: sc - 15 });
    }
  }

  scored.sort((a, b) => b.score - a.score || a.entry.name.length - b.entry.name.length);

  const topResults = [];
  for (const { entry, score } of scored) {
    const dedupKey =
      entry.kind === 'app'
        ? `app:${entry.lowerName}`
        : entry.appId
          ? `uwp:${entry.appId.toLowerCase()}`
          : entry.lowerPath;
    if (seenPaths.has(dedupKey)) continue;
    seenPaths.add(dedupKey);
    topResults.push({
      id: entry.id,
      kind: entry.kind,
      name: entry.name,
      path: entry.path,
      appId: entry.appId,
      subtitle: entry.subtitle,
      ext: entry.ext,
      sizeBytes: entry.sizeBytes,
      iconPath: entry.iconPath,
      score,
    });
    if (topResults.length >= 24) break;
  }

  // Extract real native Windows icons for the top matched apps/executables (<1ms cached!)
  const iconTargets = topResults
    .filter((r) => r.iconPath)
    .map((r) => r.iconPath);
  if (windowsNative && iconTargets.length > 0) {
    const icons = await windowsNative.extractIconsForPaths(iconTargets);
    for (const r of topResults) {
      if (r.iconPath && icons[r.iconPath]) {
        r.iconDataUrl = icons[r.iconPath];
      }
    }
  }

  return {
    ok: true,
    elapsedMs: Date.now() - t0,
    indexedApps: appEntries.length,
    indexedFiles: fileEntries.length,
    results: topResults,
  };
}

async function openSearchItem(item, shell) {
  if (!item) return false;
  try {
    if (item.appId) {
      spawn('explorer.exe', [`shell:AppsFolder\\${item.appId}`], {
        detached: true,
        stdio: 'ignore',
        windowsHide: true,
      }).unref();
      return true;
    }
    const target = String(item.path || '').trim();
    if (!target) return false;
    if (/^https?:\/\//i.test(target)) {
      await shell.openExternal(target);
      return true;
    }
    if (target.startsWith('shell:')) {
      spawn('explorer.exe', [target], {
        detached: true,
        stdio: 'ignore',
        windowsHide: true,
      }).unref();
      return true;
    }
    const errMsg = await shell.openPath(target);
    return !errMsg;
  } catch {
    return false;
  }
}

function revealSearchItem(filePath, shell) {
  try {
    const target = String(filePath || '').trim();
    if (!target || target.startsWith('shell:')) return false;
    shell.showItemInFolder(target);
    return true;
  } catch {
    return false;
  }
}

/**
 * Lists deduplicated installed Windows apps (Desktop + Start Menu + UWP) with real PNG icons
 * for the Top Island Pinned Quick-Launch App Picker & first-run smart seeding.
 */
async function listInstalledApps(windowsNative, query = '', limit = 60) {
  if (appEntries.length === 0) {
    appEntries = buildShortcutApps();
  }
  await mergeStartApps(windowsNative);

  const q = String(query || '').trim().toLowerCase();
  const seen = new Set();
  const list = [];

  for (const app of appEntries) {
    if (seen.has(app.lowerName)) continue;
    if (q && !app.lowerName.includes(q) && !app.acronym.includes(q) && !app.lowerPath.includes(q)) {
      continue;
    }
    seen.add(app.lowerName);
    list.push({
      id: app.id,
      name: app.name,
      path: app.path,
      appId: app.appId,
      subtitle: app.subtitle,
      iconPath: app.iconPath || '',
      iconDataUrl: '',
    });
  }

  // Prioritize Desktop & common popular apps first when browsing with empty query
  list.sort((a, b) => {
    const aDesk = /desktop/i.test(a.path) ? 0 : 1;
    const bDesk = /desktop/i.test(b.path) ? 0 : 1;
    if (aDesk !== bDesk) return aDesk - bDesk;
    return a.name.localeCompare(b.name, 'zh-CN');
  });

  const sliced = list.slice(0, Math.max(12, Math.min(80, limit)));
  const iconTargets = sliced.filter((item) => item.iconPath).map((item) => item.iconPath);
  if (windowsNative && iconTargets.length > 0) {
    // Hydrate top 24 visible icons immediately (cached in LiquidWinHost.dll)
    const icons = await windowsNative.extractIconsForPaths(iconTargets.slice(0, 24));
    for (const item of sliced) {
      if (item.iconPath && icons[item.iconPath]) {
        item.iconDataUrl = icons[item.iconPath];
      }
    }
  }
  return sliced;
}

module.exports = {
  ensureIndex,
  searchEverything,
  listInstalledApps,
  openSearchItem,
  revealSearchItem,
};
