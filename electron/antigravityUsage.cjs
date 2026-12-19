const { execFile } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const FIVE_HOURS_MS = 5 * 3600 * 1000;
const OFFICIAL_QUOTA_TTL_MS = 45 * 1000; // 45s fresh cache for real-time accuracy without CLI spam

/**
 * Resolves any model slug into its TRUE model family — NEVER splitting by
 * reasoning effort (`-xhigh`, `-high`, `-medium`, `-low`, `-max`, `-tiered`).
 */
function resolveModelFamily(slug) {
  const raw = String(slug || '').trim().toLowerCase();
  const normalized = raw
    .replace(/-tiered-(xhigh|high|medium|low|max)$/i, '')
    .replace(/-(xhigh|high|medium|low|max)$/i, '');

  if (normalized.includes('orchestrator')) {
    return { familyId: 'gemini-orchestrator', name: 'Orchestrator', pool: 'gemini', color: '#2dd4bf', cap5h: 120 };
  }
  if (normalized.includes('neon') || normalized.includes('gemini-3.1-pro') || normalized.includes('gemini-pro')) {
    return { familyId: 'gemini-pro', name: 'Gemini Pro', pool: 'gemini', color: '#38bdf8', cap5h: 120 };
  }
  if (normalized.includes('carbon')) {
    return { familyId: 'gemini-carbon', name: 'Gemini Carbon', pool: 'gemini', color: '#60a5fa', cap5h: 150 };
  }
  if (normalized.includes('hydrogen') || normalized.includes('flash')) {
    return { familyId: 'gemini-flash', name: 'Gemini Flash', pool: 'gemini', color: '#818cf8', cap5h: 240 };
  }
  if (normalized.includes('claude-opus') || normalized.includes('opus')) {
    return { familyId: 'claude-opus', name: 'Claude Opus', pool: 'claude-gpt', color: '#f59e0b', cap5h: 60 };
  }
  if (normalized.includes('claude-sonnet') || normalized.includes('sonnet')) {
    return { familyId: 'claude-sonnet', name: 'Claude Sonnet', pool: 'claude-gpt', color: '#fb923c', cap5h: 100 };
  }
  if (normalized.includes('gpt') || normalized.includes('codex')) {
    return { familyId: 'gpt-codex', name: 'GPT / Codex', pool: 'claude-gpt', color: '#10b981', cap5h: 100 };
  }

  const pretty = normalized
    .split('-')
    .filter(Boolean)
    .map((p) => p[0].toUpperCase() + p.slice(1))
    .join(' ');
  const pool = normalized.includes('claude') || normalized.includes('gpt') ? 'claude-gpt' : 'gemini';
  return {
    familyId: normalized || 'other',
    name: pretty || 'Gemini',
    pool,
    color: pool === 'claude-gpt' ? '#fb923c' : '#38bdf8',
    cap5h: 100,
  };
}

// ---------------------------------------------------------------------------
// Official Antigravity Quota via Documented `agy -p "/usage"` CLI
// ---------------------------------------------------------------------------

let officialQuotaCache = {
  fetchedAt: 0,
  quotas: [],
  ok: false,
  error: '',
};
let officialInFlight = null;

function findAgyBinary() {
  const home = os.homedir();
  const localAppData = process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local');
  const candidates =
    process.platform === 'win32'
      ? [
          path.join(localAppData, 'agy', 'bin', 'agy.exe'),
          path.join(home, '.gemini', 'antigravity', 'bin', 'agy.exe'),
          path.join(home, '.local', 'bin', 'agy.exe'),
        ]
      : [
          path.join(home, '.local', 'bin', 'agy'),
          path.join(home, '.gemini', 'antigravity', 'bin', 'agy'),
          '/usr/local/bin/agy',
        ];
  for (const c of candidates) {
    try {
      if (fs.existsSync(c)) return c;
    } catch {
      // Ignore
    }
  }
  return 'agy';
}

function parseOfficialUsageOutput(stdout, nowMs) {
  const lines = String(stdout || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const items = [];
  for (const line of lines) {
    // Official format: "<Group>\t<Window Label>\t<Percent>%\t<ISO Timestamp>"
    const parts = line.split('\t').map((s) => s.trim());
    if (parts.length < 3) continue;

    const rawGroup = parts[0];
    const rawWindow = parts[1];
    const pctMatch = parts[2].match(/(\d+(?:\.\d+)?)\s*%/);
    if (!pctMatch) continue;

    const remainingPercent = Math.max(0, Math.min(100, Math.round(Number(pctMatch[1]))));
    const rawReset = parts[3] || '';
    const resetMs = rawReset ? Date.parse(rawReset) : NaN;
    // Epoch 1970-01-01T00:00:00Z means untouched 100% pool (no active reset countdown)
    const isValidFutureReset =
      Number.isFinite(resetMs) && resetMs > 86400000 && resetMs > nowMs;

    const isGemini = /gemini/i.test(rawGroup);
    const isClaudeGpt = /claude|gpt/i.test(rawGroup);
    const groupKey = isGemini
      ? 'gemini'
      : isClaudeGpt
        ? 'claude-gpt'
        : rawGroup.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    const groupLabel = isGemini
      ? 'Gemini 系列'
      : isClaudeGpt
        ? 'Claude / GPT'
        : rawGroup;

    const isFiveHour = /five\s*hour|5\s*h/i.test(rawWindow);
    const isWeekly = /week/i.test(rawWindow);
    const windowType = isFiveHour ? '5h' : isWeekly ? 'weekly' : 'other';
    const windowLabel = isFiveHour ? '5小时额度' : isWeekly ? '每周额度' : rawWindow;
    const resetIntervalHours = isFiveHour ? 5 : isWeekly ? 168 : 0;

    const color = isGemini
      ? isFiveHour
        ? '#38bdf8'
        : '#818cf8'
      : isClaudeGpt
        ? isFiveHour
          ? '#fb923c'
          : '#f59e0b'
        : '#a78bfa';

    items.push({
      id: `ag_official_${groupKey}_${windowType}`,
      groupKey,
      groupLabel,
      windowType,
      windowLabel,
      name: `${groupLabel} · ${windowLabel}`,
      remainingPercent,
      resetAt: isValidFutureReset ? new Date(resetMs).toISOString() : '',
      resetIntervalHours,
      color,
      sortOrder: (isGemini ? 0 : isClaudeGpt ? 10 : 20) + (isFiveHour ? 0 : isWeekly ? 1 : 2),
    });
  }

  items.sort((a, b) => a.sortOrder - b.sortOrder);
  return items;
}

function fetchOfficialAntigravityQuota(forceRefresh = false, windowsNative = null) {
  const now = Date.now();
  if (
    !forceRefresh &&
    officialQuotaCache.ok &&
    officialQuotaCache.quotas.length > 0 &&
    now - officialQuotaCache.fetchedAt < OFFICIAL_QUOTA_TTL_MS
  ) {
    return Promise.resolve({
      ok: true,
      quotas: officialQuotaCache.quotas,
      fetchedAt: officialQuotaCache.fetchedAt,
      cached: true,
    });
  }

  if (officialInFlight) {
    return officialInFlight;
  }

  const bin = findAgyBinary();
  officialInFlight = (async () => {
    try {
      let stdout = '';
      let errMsg = '';

      // On Windows, ALWAYS route `agy.exe` through native LiquidWinHost.exe with true
      // Win32 CREATE_NO_WINDOW (0x08000000) + automatic fullscreen game pause -> ZERO console flash!
      if (process.platform === 'win32' && windowsNative && typeof windowsNative.runHiddenCli === 'function') {
        const res = await windowsNative.runHiddenCli(bin, ['-p', '/usage', '--print-timeout', '15s'], 15000);
        if (res && res.ok) {
          stdout = String(res.stdout || '');
        } else {
          errMsg = String(res?.error || 'cli failed');
        }
      } else {
        const res = await new Promise((resolve) => {
          execFile(
            bin,
            ['-p', '/usage', '--print-timeout', '15s'],
            { windowsHide: true, timeout: 16000, maxBuffer: 512 * 1024 },
            (err, out) => resolve({ err, out })
          );
        });
        if (res.err) errMsg = res.err.message;
        else stdout = String(res.out || '');
      }

      if (errMsg) {
        return {
          ok: officialQuotaCache.ok && officialQuotaCache.quotas.length > 0,
          quotas: officialQuotaCache.quotas,
          fetchedAt: officialQuotaCache.fetchedAt,
          error: errMsg,
        };
      }

      const parsed = parseOfficialUsageOutput(stdout, Date.now());
      if (parsed.length > 0) {
        officialQuotaCache = {
          fetchedAt: Date.now(),
          quotas: parsed,
          ok: true,
          error: '',
        };
        return {
          ok: true,
          quotas: parsed,
          fetchedAt: officialQuotaCache.fetchedAt,
          cached: false,
        };
      }
      return {
        ok: officialQuotaCache.ok && officialQuotaCache.quotas.length > 0,
        quotas: officialQuotaCache.quotas,
        fetchedAt: officialQuotaCache.fetchedAt,
        error: 'Empty usage response',
      };
    } finally {
      officialInFlight = null;
    }
  })();

  return officialInFlight;
}

// ---------------------------------------------------------------------------
// Ultra-Lean Per-File Aggregated Cache (stores ONLY ~250B summary per file,
// NEVER megabytes of raw JSONL entry arrays in Electron Main RAM!)
// ---------------------------------------------------------------------------

const agFileCache = new Map(); // filePath -> { mtimeMs, size, summary: Map<familyId, ...>, recentEntries: [{ familyId, ts, inTok, outTok, cacheTok }] }

function parseAntigravityFileCached(logPath) {
  let st;
  try {
    st = fs.statSync(logPath);
  } catch {
    return null;
  }
  const prev = agFileCache.get(logPath);
  if (prev && prev.mtimeMs === st.mtimeMs && prev.size === st.size) {
    return prev;
  }

  let raw = '';
  try {
    raw = fs.readFileSync(logPath, 'utf8');
  } catch {
    return prev || null;
  }

  const now = Date.now();
  const twentyFourHoursAgo = now - 24 * 3600 * 1000;
  const totalsByFamily = {};
  const recentEntries = [];

  const lines = raw.split('\n');
  for (const line of lines) {
    if (!line || !line.includes('"model"')) continue;
    try {
      const obj = JSON.parse(line);
      if (!obj || typeof obj.model !== 'string' || !obj.model.trim()) continue;
      const fam = resolveModelFamily(obj.model.trim());
      const ts = obj.created_at ? Date.parse(obj.created_at) : NaN;
      const inTok = Number(obj.input_tokens) || 0;
      const outTok = Number(obj.output_tokens) || 0;
      const cacheTok = Number(obj.cache_read_tokens) || 0;
      const activeTok = inTok + outTok;

      let tot = totalsByFamily[fam.familyId];
      if (!tot) {
        tot = { fam, callsTotal: 0, tokensTotal: 0, latestTs: null };
        totalsByFamily[fam.familyId] = tot;
      }
      tot.callsTotal += 1;
      tot.tokensTotal += activeTok;
      if (Number.isFinite(ts) && (tot.latestTs === null || ts > tot.latestTs)) {
        tot.latestTs = ts;
      }

      // Only retain tiny numeric timestamps for entries in the last 24h (5h/today sliding windows)
      if (Number.isFinite(ts) && ts >= twentyFourHoursAgo) {
        recentEntries.push({ familyId: fam.familyId, ts, inTok, outTok, cacheTok });
      }
    } catch {
      // Skip partial line
    }
  }

  const record = { mtimeMs: st.mtimeMs, size: st.size, totalsByFamily, recentEntries };
  agFileCache.set(logPath, record);
  return record;
}

function scanAntigravityTranscripts() {
  const brainDir = path.join(os.homedir(), '.gemini', 'antigravity', 'brain');
  const now = Date.now();
  const fiveHoursAgo = now - FIVE_HOURS_MS;
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  const todayMs = startOfToday.getTime();

  const familyMap = new Map();
  let scannedConversations = 0;

  if (!fs.existsSync(brainDir)) {
    return {
      sourceDir: brainDir,
      scannedConversations: 0,
      totalCalls5h: 0,
      totalCallsToday: 0,
      totalTokens5h: 0,
      models: [],
    };
  }

  let dirents = [];
  try {
    dirents = fs.readdirSync(brainDir, { withFileTypes: true });
  } catch {
    dirents = [];
  }

  const activePaths = new Set();
  for (const dirent of dirents) {
    if (!dirent.isDirectory()) continue;
    const logPath = path.join(brainDir, dirent.name, '.system_generated', 'logs', 'transcript.jsonl');
    const cached = parseAntigravityFileCached(logPath);
    if (!cached) continue;
    activePaths.add(logPath);
    scannedConversations++;

    for (const [familyId, tot] of Object.entries(cached.totalsByFamily)) {
      const fam = tot.fam;
      let rec = familyMap.get(familyId);
      if (!rec) {
        rec = {
          id: `ag_fam_${fam.familyId}`,
          slug: fam.familyId,
          name: fam.name,
          badge: fam.pool === 'claude-gpt' ? 'Claude/GPT' : 'Gemini',
          color: fam.color,
          suggestedCap5h: fam.cap5h,
          calls5h: 0,
          callsToday: 0,
          callsTotal: 0,
          inputTokens5h: 0,
          outputTokens5h: 0,
          cacheTokens5h: 0,
          tokens5h: 0,
          tokensToday: 0,
          tokensTotal: 0,
          oldest5hTs: null,
          latestTs: null,
        };
        familyMap.set(familyId, rec);
      }
      rec.callsTotal += tot.callsTotal;
      rec.tokensTotal += tot.tokensTotal;
      if (tot.latestTs !== null && (rec.latestTs === null || tot.latestTs > rec.latestTs)) {
        rec.latestTs = tot.latestTs;
      }
    }

    for (const item of cached.recentEntries) {
      const rec = familyMap.get(item.familyId);
      if (!rec) continue;
      const activeTok = item.inTok + item.outTok;
      if (item.ts >= todayMs) {
        rec.callsToday += 1;
        rec.tokensToday += activeTok;
      }
      if (item.ts >= fiveHoursAgo) {
        rec.calls5h += 1;
        rec.inputTokens5h += item.inTok;
        rec.outputTokens5h += item.outTok;
        rec.cacheTokens5h += item.cacheTok;
        rec.tokens5h += activeTok;
        if (rec.oldest5hTs === null || item.ts < rec.oldest5hTs) {
          rec.oldest5hTs = item.ts;
        }
      }
    }
  }

  for (const cachedPath of agFileCache.keys()) {
    if (!activePaths.has(cachedPath)) agFileCache.delete(cachedPath);
  }

  const models = Array.from(familyMap.values())
    .sort((a, b) => {
      if (b.calls5h !== a.calls5h) return b.calls5h - a.calls5h;
      if (b.callsToday !== a.callsToday) return b.callsToday - a.callsToday;
      return b.callsTotal - a.callsTotal;
    })
    .map((m) => ({
      id: m.id,
      slug: m.slug,
      name: m.name,
      badge: m.badge,
      color: m.color,
      suggestedCap5h: m.suggestedCap5h,
      calls5h: m.calls5h,
      callsToday: m.callsToday,
      callsTotal: m.callsTotal,
      inputTokens5h: m.inputTokens5h,
      outputTokens5h: m.outputTokens5h,
      cacheTokens5h: m.cacheTokens5h,
      tokens5h: m.tokens5h,
      tokensToday: m.tokensToday,
      tokensTotal: m.tokensTotal,
      nextResetAt: m.oldest5hTs !== null ? new Date(m.oldest5hTs + FIVE_HOURS_MS).toISOString() : '',
      lastUsedAt: m.latestTs !== null ? new Date(m.latestTs).toISOString() : '',
    }));

  return {
    sourceDir: brainDir,
    scannedConversations,
    totalCalls5h: models.reduce((s, m) => s + m.calls5h, 0),
    totalCallsToday: models.reduce((s, m) => s + m.callsToday, 0),
    totalTokens5h: models.reduce((s, m) => s + m.tokens5h, 0),
    models,
  };
}

async function scanAntigravityUsage(forceRefresh = false, windowsNative = null) {
  const now = Date.now();
  const local = scanAntigravityTranscripts();
  const official = await fetchOfficialAntigravityQuota(Boolean(forceRefresh), windowsNative);
  const hasOfficial = official.ok && Array.isArray(official.quotas) && official.quotas.length > 0;

  return {
    ok: hasOfficial || local.models.length > 0,
    source: hasOfficial ? 'official-cli' : 'local-fallback',
    sourceDir: local.sourceDir,
    scannedAt: new Date(now).toISOString(),
    scannedConversations: local.scannedConversations,
    totalCalls5h: local.totalCalls5h,
    totalCallsToday: local.totalCallsToday,
    totalTokens5h: local.totalTokens5h,
    officialQuotas: hasOfficial ? official.quotas : [],
    models: local.models,
  };
}

// ---------------------------------------------------------------------------
// Ultra-Light Tail-Read Codex Scanner (reads at most last 96KB of newest changed file!)
// ---------------------------------------------------------------------------

let codexLastCache = { key: '', report: null };

function readHeadUtf8(filePath, maxBytes = 24576) {
  let fd = null;
  try {
    const st = fs.statSync(filePath);
    const len = Math.min(st.size, maxBytes);
    if (len <= 0) return '';
    const buf = Buffer.allocUnsafe(len);
    fd = fs.openSync(filePath, 'r');
    fs.readSync(fd, buf, 0, len, 0);
    return buf.toString('utf8');
  } catch {
    return '';
  } finally {
    if (fd !== null) {
      try {
        fs.closeSync(fd);
      } catch {
        // Ignore
      }
    }
  }
}

function readTailUtf8(filePath, maxBytes = 524288) {
  let fd = null;
  try {
    const st = fs.statSync(filePath);
    const len = Math.min(st.size, maxBytes);
    const start = Math.max(0, st.size - len);
    const buf = Buffer.allocUnsafe(len);
    fd = fs.openSync(filePath, 'r');
    fs.readSync(fd, buf, 0, len, start);
    return buf.toString('utf8');
  } catch {
    return '';
  } finally {
    if (fd !== null) {
      try {
        fs.closeSync(fd);
      } catch {
        // Ignore
      }
    }
  }
}

function hasUsableRateLimits(rl) {
  if (!rl || typeof rl !== 'object') return false;
  const hasPrimary = rl.primary && typeof rl.primary.used_percent === 'number';
  const hasSecondary = rl.secondary && typeof rl.secondary.used_percent === 'number';
  return Boolean(hasPrimary || hasSecondary);
}

function findNewestCodexFiles(dir, limit = 8) {
  const results = [];
  function walk(d) {
    if (!fs.existsSync(d)) return;
    let list = [];
    try {
      list = fs.readdirSync(d, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of list) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) {
        walk(p);
      } else if (e.name.endsWith('.jsonl')) {
        try {
          const st = fs.statSync(p);
          results.push({ path: p, mtimeMs: st.mtimeMs, size: st.size });
        } catch {
          // Ignore
        }
      }
    }
  }
  walk(dir);
  results.sort((a, b) => b.mtimeMs - a.mtimeMs);
  return { total: results.length, newest: results.slice(0, limit) };
}

function scanCodexUsage() {
  const sessionsDir = path.join(os.homedir(), '.codex', 'sessions');
  const now = Date.now();
  const { total, newest } = findNewestCodexFiles(sessionsDir, 8);

  if (newest.length === 0) {
    return {
      ok: false,
      sourceDir: sessionsDir,
      scannedAt: new Date(now).toISOString(),
      sessionCount: 0,
      planType: '',
      latestModel: '',
      primary: null,
      secondary: null,
      creditsBalance: null,
      recentModels: [],
    };
  }

  const cacheKey = newest.map((f) => `${f.path}:${f.mtimeMs}:${f.size}`).join('|');
  if (codexLastCache.key === cacheKey && codexLastCache.report) {
    // Re-evaluate alreadyReset cheaply without reading disk!
    const cached = codexLastCache.report;
    const refreshWin = (w) => {
      if (!w) return null;
      const resetMs = w.resetAt ? Date.parse(w.resetAt) : 0;
      if (resetMs > 0 && now >= resetMs) {
        return { ...w, usedPercent: 0, remainingPercent: 100, resetAt: '', alreadyReset: true };
      }
      return w;
    };
    return {
      ...cached,
      scannedAt: new Date(now).toISOString(),
      primary: refreshWin(cached.primary),
      secondary: refreshWin(cached.secondary),
    };
  }

  let newestRateTs = 0;
  let newestRate = null;
  let latestModel = '';
  let latestModelTs = 0;

  // Scan ALL newest session files (do NOT stop on a null `limit_id: "premium"` event!)
  // and select the strictly newest event that carries real primary/secondary rate_limits.
  for (const file of newest) {
    const tail = readTailUtf8(file.path, 524288);
    const lines = tail.split('\n');
    let foundRateInFile = false;

    for (let i = lines.length - 1; i >= 0; i--) {
      const line = lines[i];
      if (!line) continue;
      if (!line.includes('rate_limits') && !line.includes('turn_context')) continue;
      let obj;
      try {
        obj = JSON.parse(line);
      } catch {
        continue;
      }

      const ts = obj.timestamp ? Date.parse(obj.timestamp) : file.mtimeMs;
      if (
        obj.type === 'turn_context' &&
        obj.payload &&
        typeof obj.payload.model === 'string' &&
        obj.payload.model.trim()
      ) {
        if (ts >= latestModelTs) {
          latestModelTs = ts;
          latestModel = obj.payload.model.trim();
        }
      }

      if (
        !foundRateInFile &&
        obj.type === 'event_msg' &&
        obj.payload &&
        obj.payload.type === 'token_count' &&
        hasUsableRateLimits(obj.payload.rate_limits)
      ) {
        foundRateInFile = true;
        if (ts >= newestRateTs) {
          newestRateTs = ts;
          newestRate = obj.payload.rate_limits;
        }
      }
    }

    // Fallback: if this newest file had no turn_context in its 512KB tail, check its 24KB header
    if (!latestModel) {
      const head = readHeadUtf8(file.path, 24576);
      for (const line of head.split('\n')) {
        if (!line.includes('turn_context')) continue;
        try {
          const obj = JSON.parse(line);
          if (obj.type === 'turn_context' && obj.payload && typeof obj.payload.model === 'string' && obj.payload.model.trim()) {
            latestModel = obj.payload.model.trim();
            latestModelTs = file.mtimeMs;
            break;
          }
        } catch {
          // Ignore
        }
      }
    }
  }

  if (!newestRate) {
    return {
      ok: false,
      sourceDir: sessionsDir,
      scannedAt: new Date(now).toISOString(),
      sessionCount: total,
      planType: '',
      latestModel,
      primary: null,
      secondary: null,
      creditsBalance: null,
      recentModels: [],
    };
  }

  const parseWindow = (win) => {
    if (!win || typeof win.used_percent !== 'number') return null;
    const resetsAtMs = typeof win.resets_at === 'number' ? win.resets_at * 1000 : 0;
    const alreadyReset = resetsAtMs > 0 && now >= resetsAtMs;
    const usedPercent = alreadyReset ? 0 : Math.max(0, Math.min(100, Math.round(win.used_percent)));
    return {
      usedPercent,
      remainingPercent: 100 - usedPercent,
      windowMinutes: Number(win.window_minutes) || 300,
      resetAt: resetsAtMs > 0 && !alreadyReset ? new Date(resetsAtMs).toISOString() : '',
      alreadyReset,
    };
  };

  const planRaw = String(newestRate.plan_type || 'plus').toLowerCase();
  const planMap = { plus: 'ChatGPT Plus', pro: 'ChatGPT Pro', team: 'ChatGPT Team', enterprise: 'Enterprise', free: 'Free' };

  const report = {
    ok: true,
    sourceDir: sessionsDir,
    scannedAt: new Date(now).toISOString(),
    lastObservedAt: newestRateTs > 0 ? new Date(newestRateTs).toISOString() : '',
    sessionCount: total,
    planType: planMap[planRaw] || planRaw.toUpperCase(),
    latestModel,
    primary: parseWindow(newestRate.primary),
    secondary: parseWindow(newestRate.secondary),
    creditsBalance: newestRate.credits?.balance ? String(newestRate.credits.balance) : null,
    recentModels: latestModel ? [{ name: latestModel, calls: 1 }] : [],
  };

  codexLastCache = { key: cacheKey, report };
  return report;
}

function getDetectedEnvProviders() {
  return {
    deepseek: Boolean(process.env.DEEPSEEK_API_KEY),
    openrouter: Boolean(process.env.OPENROUTER_API_KEY),
    moonshot: Boolean(process.env.MOONSHOT_API_KEY),
    siliconflow: Boolean(process.env.SILICONFLOW_API_KEY),
  };
}

async function fetchOfficialProviderBalance(providerMode, providedApiKey, customUrl) {
  const envKeyMap = {
    deepseek: process.env.DEEPSEEK_API_KEY,
    openrouter: process.env.OPENROUTER_API_KEY,
    moonshot: process.env.MOONSHOT_API_KEY,
    siliconflow: process.env.SILICONFLOW_API_KEY,
  };
  const apiKey = (providedApiKey && providedApiKey.trim()) || envKeyMap[providerMode] || '';

  const endpoints = {
    deepseek: 'https://api.deepseek.com/user/balance',
    openrouter: 'https://openrouter.ai/api/v1/auth/key',
    moonshot: 'https://api.moonshot.cn/v1/users/me/balance',
    siliconflow: 'https://api.siliconflow.cn/v1/user/info',
  };

  const url = (customUrl && customUrl.trim()) || endpoints[providerMode];
  if (!url) return { ok: false, error: '未配置接口地址' };
  if (!apiKey && providerMode !== 'custom-json') {
    return { ok: false, error: '未配置 API Key（可在编辑中填写或设置系统环境变量）' };
  }

  try {
    const headers = apiKey ? { Authorization: `Bearer ${apiKey}` } : {};
    const res = await fetch(url, { headers, signal: AbortSignal.timeout(10000) });
    const data = await res.json();
    if (!res.ok) {
      return { ok: false, status: res.status, error: `HTTP ${res.status}` };
    }
    return { ok: true, status: res.status, data };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      error: err instanceof Error ? err.message : '网络请求失败',
    };
  }
}

module.exports = {
  scanAntigravityUsage,
  scanCodexUsage,
  getDetectedEnvProviders,
  fetchOfficialProviderBalance,
};
