import { useEffect, useState } from 'react';
import { desktopBridge } from '../../framework/bridge/desktopBridge';
import {
  DEMO_TRACKS,
  getActiveAndNextLine,
  parseLrc,
  parsePlainLyrics,
} from './lrcParser';
import type {
  ActivePlaybackSource,
  LrclibSearchItem,
  LyricLine,
  LyricsFetchStatus,
  LyricsSourceMode,
  LyricsStateSnapshot,
  MediaControlAction,
  MediaSessionSnapshot,
} from './types';

const CONFIG_KEY = 'plugin_lyrics_state_v1';

interface PersistedLyricsConfig {
  mode?: LyricsSourceMode;
  floatingLyricsEnabled?: boolean;
  demoTrackIndex?: number;
  customLrcMap?: Record<string, string>;
}

interface OptionalMediaBridge {
  getMediaSession?: () => Promise<MediaSessionSnapshot | null>;
  sendMediaControl?: (action: MediaControlAction) => Promise<boolean> | void;
}

const SMTC_PALETTES: { accent: string; gradient: string }[] = [
  {
    accent: '#38bdf8',
    gradient:
      'radial-gradient(circle at 22% 22%, rgba(56, 189, 248, 0.9), transparent 56%), radial-gradient(circle at 80% 80%, rgba(129, 140, 248, 0.9), transparent 58%), linear-gradient(135deg, #0f172a 0%, #1e293b 52%, #0c4a6e 100%)',
  },
  {
    accent: '#c084fc',
    gradient:
      'radial-gradient(circle at 24% 24%, rgba(192, 132, 252, 0.92), transparent 56%), radial-gradient(circle at 80% 78%, rgba(244, 114, 182, 0.88), transparent 58%), linear-gradient(135deg, #1e1b4b 0%, #4c1d95 52%, #831843 100%)',
  },
  {
    accent: '#34d399',
    gradient:
      'radial-gradient(circle at 22% 20%, rgba(52, 211, 153, 0.92), transparent 56%), radial-gradient(circle at 82% 80%, rgba(56, 189, 248, 0.88), transparent 58%), linear-gradient(135deg, #064e3b 0%, #115e59 50%, #0f172a 100%)',
  },
  {
    accent: '#fb923c',
    gradient:
      'radial-gradient(circle at 22% 22%, rgba(251, 146, 60, 0.92), transparent 56%), radial-gradient(circle at 82% 80%, rgba(244, 63, 94, 0.88), transparent 58%), linear-gradient(135deg, #431407 0%, #7c2d12 48%, #881337 100%)',
  },
  {
    accent: '#60a5fa',
    gradient:
      'radial-gradient(circle at 25% 20%, rgba(96, 165, 250, 0.92), transparent 56%), radial-gradient(circle at 82% 82%, rgba(45, 212, 191, 0.85), transparent 58%), linear-gradient(135deg, #0f172a 0%, #1d4ed8 50%, #134e4a 100%)',
  },
];

function hashString(input: string): number {
  let h = 0;
  for (let i = 0; i < input.length; i += 1) {
    h = (h * 31 + input.charCodeAt(i)) | 0;
  }
  return Math.abs(h);
}

function getPaletteForTrack(key: string): { accent: string; gradient: string } {
  const idx = hashString(key || 'liquid') % SMTC_PALETTES.length;
  return SMTC_PALETTES[idx];
}

function normalizeTrackKey(title: string, artist: string): string {
  return `${title.trim().toLowerCase()}::${artist.trim().toLowerCase()}`;
}

class LyricsStore {
  private listeners = new Set<() => void>();
  private initialized = false;

  // User preferences (persisted)
  private mode: LyricsSourceMode = 'auto';
  private floatingLyricsEnabled = false;
  private demoTrackIndex = 0;
  private customLrcMap: Record<string, string> = {};

  // Demo playback stays OFF by default; only runs if the user explicitly switches to 'demo' mode
  private demoPlaying = false;
  private demoPositionSec = 0;
  private demoLinesCache = new Map<string, LyricLine[]>();

  // SMTC live state
  private smtcSession: MediaSessionSnapshot | null = null;
  private smtcPositionSec = 0;
  private smtcFetchToken = 0;
  private smtcLyricsCache = new Map<
    string,
    { lines: LyricLine[]; status: LyricsFetchStatus }
  >();
  private smtcLines: LyricLine[] = [];
  private smtcStatus: LyricsFetchStatus = 'idle';
  private lastSmtcTrackKey = '';

  // Timers
  private tickTimer: number | null = null;
  private smtcPollTimer: number | null = null;
  private lastTickMs = Date.now();
  private smtcPollInFlight = false;

  private cachedSnapshot: LyricsStateSnapshot;

  constructor() {
    for (const track of DEMO_TRACKS) {
      this.demoLinesCache.set(track.id, parseLrc(track.lrc));
    }
    this.cachedSnapshot = this.buildSnapshot();
    void this.init();
  }

  private async init() {
    if (this.initialized) return;
    this.initialized = true;

    try {
      const saved = (await desktopBridge.readConfig(CONFIG_KEY)) as PersistedLyricsConfig | null;
      if (saved && typeof saved === 'object') {
        if (saved.mode === 'auto' || saved.mode === 'demo') {
          this.mode = saved.mode;
        }
        if (typeof saved.floatingLyricsEnabled === 'boolean') {
          this.floatingLyricsEnabled = saved.floatingLyricsEnabled;
        }
        if (
          typeof saved.demoTrackIndex === 'number' &&
          saved.demoTrackIndex >= 0 &&
          saved.demoTrackIndex < DEMO_TRACKS.length
        ) {
          this.demoTrackIndex = saved.demoTrackIndex;
        }
        if (saved.customLrcMap && typeof saved.customLrcMap === 'object') {
          this.customLrcMap = { ...saved.customLrcMap };
        }
        this.emit();
      }
    } catch {
      // Ignore corrupted config gracefully
    }

    this.startTimers();
    if (desktopBridge.isElectron) {
      void this.pollMediaSession();
    }
  }

  private async persist() {
    const payload: PersistedLyricsConfig = {
      mode: this.mode,
      floatingLyricsEnabled: this.floatingLyricsEnabled,
      demoTrackIndex: this.demoTrackIndex,
      customLrcMap: this.customLrcMap,
    };
    await desktopBridge.writeConfig(CONFIG_KEY, payload);
  }

  private startTimers() {
    if (typeof window === 'undefined') return;

    if (this.tickTimer === null) {
      this.lastTickMs = Date.now();
      this.tickTimer = window.setInterval(() => {
        const source = this.getActiveSource();
        const playing =
          (source === 'demo' && this.mode === 'demo' && this.demoPlaying) ||
          (source === 'smtc' && Boolean(this.smtcSession?.isPlaying));

        const now = Date.now();
        if (!playing) {
          this.lastTickMs = now;
          return;
        }

        const dtSec = Math.min(1.0, Math.max(0, (now - this.lastTickMs) / 1000));
        this.lastTickMs = now;

        if (source === 'demo' && this.mode === 'demo') {
          const track = DEMO_TRACKS[this.demoTrackIndex] ?? DEMO_TRACKS[0];
          this.demoPositionSec += dtSec;
          if (this.demoPositionSec >= track.durationSec) {
            this.demoTrackIndex = (this.demoTrackIndex + 1) % DEMO_TRACKS.length;
            this.demoPositionSec = 0;
            void this.persist();
          }
          this.emit();
        } else if (source === 'smtc' && this.smtcSession?.isPlaying) {
          const maxDur =
            this.smtcSession.durationSec > 0 ? this.smtcSession.durationSec : 3600;
          this.smtcPositionSec = Math.min(maxDur, this.smtcPositionSec + dtSec);
          this.emit();
        }
      }, 320);
    }

    if (this.smtcPollTimer === null && desktopBridge.isElectron) {
      this.smtcPollTimer = window.setInterval(() => {
        void this.pollMediaSession();
      }, 5000);
    }
  }

  private getMediaBridge(): OptionalMediaBridge {
    return desktopBridge as unknown as OptionalMediaBridge;
  }

  private getActiveSource(): ActivePlaybackSource {
    if (this.mode === 'auto' && this.smtcSession && this.smtcSession.title.trim().length > 0) {
      return 'smtc';
    }
    return 'demo';
  }

  async pollMediaSession(): Promise<void> {
    if (this.smtcPollInFlight) return;
    const bridge = this.getMediaBridge();
    if (!bridge.getMediaSession) return;

    this.smtcPollInFlight = true;
    try {
      const session = await bridge.getMediaSession();
      if (!session || !session.title || !session.title.trim()) {
        if (this.smtcSession !== null) {
          this.smtcSession = null;
          this.emit();
        }
        return;
      }

      const nextKey = normalizeTrackKey(session.title, session.artist || '');
      const trackChanged = nextKey !== this.lastSmtcTrackKey;
      const incomingPos = Number.isFinite(session.positionSec)
        ? Math.max(0, session.positionSec)
        : 0;

      this.smtcSession = {
        ...session,
        artist: session.artist || '未知艺术家',
        album: session.album || '',
        durationSec:
          Number.isFinite(session.durationSec) && session.durationSec > 0
            ? session.durationSec
            : 210,
      };

      if (trackChanged) {
        this.lastSmtcTrackKey = nextKey;
        this.smtcPositionSec = incomingPos;
        void this.loadLyricsForSmtcTrack(this.smtcSession, nextKey);
      } else {
        // Reconcile smoothly without jitter: snap if paused or drift > 1.35s
        const drift = Math.abs(this.smtcPositionSec - incomingPos);
        if (!session.isPlaying || drift > 1.35 || incomingPos < this.smtcPositionSec - 0.5) {
          this.smtcPositionSec = incomingPos;
        }
      }

      this.emit();
    } catch {
      // SMTC unavailable; keep graceful fallback
    } finally {
      this.smtcPollInFlight = false;
    }
  }

  private async loadLyricsForSmtcTrack(
    session: MediaSessionSnapshot,
    trackKey: string
  ): Promise<void> {
    // 1. Check user custom imported lyrics first
    const customRaw = this.customLrcMap[trackKey];
    if (customRaw) {
      const parsed = parseLrc(customRaw);
      if (parsed.length > 0) {
        this.smtcLines = parsed;
        this.smtcStatus = 'custom';
        this.emit();
        return;
      }
    }

    // 2. Check in-memory LRCLIB cache
    const cached = this.smtcLyricsCache.get(trackKey);
    if (cached) {
      this.smtcLines = cached.lines;
      this.smtcStatus = cached.status;
      this.emit();
      return;
    }

    // 3. Fetch from LRCLIB API via desktopBridge.fetchJson
    const token = ++this.smtcFetchToken;
    this.smtcLines = [];
    this.smtcStatus = 'loading';
    this.emit();

    const cleanTitle = session.title.trim();
    const cleanArtist = (session.artist || '').trim();

    try {
      // Primary: /api/get
      const getParams = new URLSearchParams();
      getParams.set('track_name', cleanTitle);
      if (cleanArtist && cleanArtist !== '未知艺术家') {
        getParams.set('artist_name', cleanArtist);
      }
      if (session.album) {
        getParams.set('album_name', session.album.trim());
      }
      if (session.durationSec > 0) {
        getParams.set('duration', String(Math.round(session.durationSec)));
      }

      const getRes = await desktopBridge.fetchJson(
        `https://lrclib.net/api/get?${getParams.toString()}`
      );
      if (token !== this.smtcFetchToken) return;

      if (getRes.ok && getRes.data && typeof getRes.data === 'object') {
        const item = getRes.data as LrclibSearchItem;
        if (this.applyFetchedLrclibItem(trackKey, item, session.durationSec)) {
          return;
        }
      }

      // Fallback: /api/search?q=...
      const query = [cleanTitle, cleanArtist === '未知艺术家' ? '' : cleanArtist]
        .filter(Boolean)
        .join(' ');
      const searchRes = await desktopBridge.fetchJson(
        `https://lrclib.net/api/search?q=${encodeURIComponent(query)}`
      );
      if (token !== this.smtcFetchToken) return;

      if (searchRes.ok && Array.isArray(searchRes.data) && searchRes.data.length > 0) {
        const results = searchRes.data as LrclibSearchItem[];
        const bestSynced = results.find((r) => Boolean(r.syncedLyrics));
        const bestAny = bestSynced ?? results.find((r) => Boolean(r.plainLyrics));
        if (bestAny && this.applyFetchedLrclibItem(trackKey, bestAny, session.durationSec)) {
          return;
        }
      }

      this.smtcLines = [];
      this.smtcStatus = 'not-found';
      this.smtcLyricsCache.set(trackKey, { lines: [], status: 'not-found' });
      this.emit();
    } catch {
      if (token !== this.smtcFetchToken) return;
      this.smtcLines = [];
      this.smtcStatus = 'not-found';
      this.emit();
    }
  }

  private applyFetchedLrclibItem(
    trackKey: string,
    item: LrclibSearchItem,
    durationSec: number
  ): boolean {
    if (item.syncedLyrics) {
      const lines = parseLrc(item.syncedLyrics);
      if (lines.length > 0) {
        this.smtcLines = lines;
        this.smtcStatus = 'synced';
        this.smtcLyricsCache.set(trackKey, { lines, status: 'synced' });
        this.emit();
        return true;
      }
    }
    if (item.plainLyrics) {
      const lines = parsePlainLyrics(item.plainLyrics, durationSec);
      if (lines.length > 0) {
        this.smtcLines = lines;
        this.smtcStatus = 'plain';
        this.smtcLyricsCache.set(trackKey, { lines, status: 'plain' });
        this.emit();
        return true;
      }
    }
    return false;
  }

  private buildSnapshot(): LyricsStateSnapshot {
    const activeSource = this.getActiveSource();
    const smtcAvailable = Boolean(this.smtcSession && this.smtcSession.title.trim().length > 0);

    if (activeSource === 'smtc' && this.smtcSession) {
      const trackKey = normalizeTrackKey(this.smtcSession.title, this.smtcSession.artist || '');
      const palette = getPaletteForTrack(trackKey);
      const customRaw = this.customLrcMap[trackKey];
      const lines = customRaw ? parseLrc(customRaw) : this.smtcLines;
      const status: LyricsFetchStatus =
        customRaw && lines.length > 0 ? 'custom' : this.smtcStatus;
      const { activeIndex, activeLine, nextLine } = getActiveAndNextLine(
        lines,
        this.smtcPositionSec
      );

      return {
        mode: this.mode,
        activeSource: 'smtc',
        smtcAvailable,
        sourceApp: this.smtcSession.sourceApp || 'Windows 媒体',
        trackKey,
        trackId: trackKey,
        title: this.smtcSession.title,
        artist: this.smtcSession.artist || '未知艺术家',
        album: this.smtcSession.album || '',
        accentColor: palette.accent,
        coverGradient: palette.gradient,
        isPlaying: this.smtcSession.isPlaying,
        positionSec: this.smtcPositionSec,
        durationSec: this.smtcSession.durationSec || 210,
        lines,
        activeIndex,
        activeLine,
        nextLine,
        lyricsStatus: status,
        floatingLyricsEnabled: this.floatingLyricsEnabled,
        demoTracks: DEMO_TRACKS,
        demoTrackIndex: this.demoTrackIndex,
      };
    }

    // Honest idle state in 'auto' mode when no real Windows player (QQ音乐 / 网易云 / Spotify / 浏览器) is playing
    if (this.mode === 'auto') {
      return {
        mode: this.mode,
        activeSource: 'smtc',
        smtcAvailable: false,
        sourceApp: '等待系统媒体',
        trackKey: 'idle',
        trackId: 'idle',
        title: '暂无正在播放的音乐',
        artist: '打开 QQ音乐 / 网易云 / Spotify / 浏览器播放后自动同步歌词',
        album: '',
        accentColor: '#38bdf8',
        coverGradient: SMTC_PALETTES[0].gradient,
        isPlaying: false,
        positionSec: 0,
        durationSec: 0,
        lines: [],
        activeIndex: -1,
        activeLine: null,
        nextLine: null,
        lyricsStatus: 'idle',
        floatingLyricsEnabled: this.floatingLyricsEnabled,
        demoTracks: DEMO_TRACKS,
        demoTrackIndex: this.demoTrackIndex,
      };
    }

    const demo = DEMO_TRACKS[this.demoTrackIndex] ?? DEMO_TRACKS[0];
    const trackKey = normalizeTrackKey(demo.title, demo.artist);
    const customRaw = this.customLrcMap[trackKey];
    const customLines = customRaw ? parseLrc(customRaw) : [];
    const lines =
      customLines.length > 0 ? customLines : (this.demoLinesCache.get(demo.id) ?? []);
    const lyricsStatus: LyricsFetchStatus = customLines.length > 0 ? 'custom' : 'demo';
    const { activeIndex, activeLine, nextLine } = getActiveAndNextLine(
      lines,
      this.demoPositionSec
    );

    return {
      mode: this.mode,
      activeSource: 'demo',
      smtcAvailable,
      sourceApp: '演示曲库',
      trackKey,
      trackId: demo.id,
      title: demo.title,
      artist: demo.artist,
      album: demo.album,
      accentColor: demo.accentColor,
      coverGradient: demo.coverGradient,
      isPlaying: this.demoPlaying,
      positionSec: this.demoPositionSec,
      durationSec: demo.durationSec,
      lines,
      activeIndex,
      activeLine,
      nextLine,
      lyricsStatus,
      floatingLyricsEnabled: this.floatingLyricsEnabled,
      demoTracks: DEMO_TRACKS,
      demoTrackIndex: this.demoTrackIndex,
    };
  }

  private emit() {
    this.cachedSnapshot = this.buildSnapshot();
    for (const listener of this.listeners) {
      listener();
    }
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  getSnapshot(): LyricsStateSnapshot {
    return this.cachedSnapshot;
  }

  // ---- Controls ----

  togglePlayPause() {
    const source = this.getActiveSource();
    if (source === 'smtc' && this.smtcSession) {
      const bridge = this.getMediaBridge();
      void bridge.sendMediaControl?.('playPause');
      this.smtcSession = {
        ...this.smtcSession,
        isPlaying: !this.smtcSession.isPlaying,
      };
      this.emit();
      window.setTimeout(() => void this.pollMediaSession(), 350);
      return;
    }

    this.demoPlaying = !this.demoPlaying;
    this.lastTickMs = Date.now();
    this.emit();
  }

  nextTrack() {
    const source = this.getActiveSource();
    if (source === 'smtc') {
      const bridge = this.getMediaBridge();
      void bridge.sendMediaControl?.('next');
      window.setTimeout(() => void this.pollMediaSession(), 450);
      return;
    }

    this.demoTrackIndex = (this.demoTrackIndex + 1) % DEMO_TRACKS.length;
    this.demoPositionSec = 0;
    this.demoPlaying = true;
    this.lastTickMs = Date.now();
    void this.persist();
    this.emit();
  }

  previousTrack() {
    const source = this.getActiveSource();
    if (source === 'smtc') {
      const bridge = this.getMediaBridge();
      void bridge.sendMediaControl?.('previous');
      window.setTimeout(() => void this.pollMediaSession(), 450);
      return;
    }

    if (this.demoPositionSec > 4) {
      this.demoPositionSec = 0;
    } else {
      this.demoTrackIndex =
        (this.demoTrackIndex - 1 + DEMO_TRACKS.length) % DEMO_TRACKS.length;
      this.demoPositionSec = 0;
    }
    this.demoPlaying = true;
    this.lastTickMs = Date.now();
    void this.persist();
    this.emit();
  }

  seekTo(sec: number) {
    const snap = this.cachedSnapshot;
    const clamped = Math.max(0, Math.min(snap.durationSec, sec));
    if (snap.activeSource === 'smtc') {
      this.smtcPositionSec = clamped;
    } else {
      this.demoPositionSec = clamped;
    }
    this.lastTickMs = Date.now();
    this.emit();
  }

  selectDemoTrack(index: number) {
    if (index < 0 || index >= DEMO_TRACKS.length) return;
    this.demoTrackIndex = index;
    this.demoPositionSec = 0;
    this.demoPlaying = true;
    this.mode = 'demo';
    this.lastTickMs = Date.now();
    void this.persist();
    this.emit();
  }

  setSourceMode(mode: LyricsSourceMode) {
    this.mode = mode;
    void this.persist();
    this.emit();
    if (mode === 'auto' && desktopBridge.isElectron) {
      void this.pollMediaSession();
    }
  }

  toggleSourceMode() {
    this.setSourceMode(this.mode === 'auto' ? 'demo' : 'auto');
  }

  setFloatingLyricsEnabled(enabled: boolean) {
    this.floatingLyricsEnabled = enabled;
    void this.persist();
    this.emit();
  }

  toggleFloatingLyrics() {
    this.setFloatingLyricsEnabled(!this.floatingLyricsEnabled);
  }

  importCustomLrc(rawLrc: string): { ok: boolean; count: number; message: string } {
    const parsed = parseLrc(rawLrc);
    if (parsed.length === 0) {
      return {
        ok: false,
        count: 0,
        message: '未解析到有效的时间戳歌词（请使用 [mm:ss.xx] 格式）',
      };
    }

    const snap = this.cachedSnapshot;
    this.customLrcMap = {
      ...this.customLrcMap,
      [snap.trackKey]: rawLrc.trim(),
    };
    if (snap.activeSource === 'smtc') {
      this.smtcLines = parsed;
      this.smtcStatus = 'custom';
    }
    void this.persist();
    this.emit();
    return {
      ok: true,
      count: parsed.length,
      message: `已导入 ${parsed.length} 句同步歌词`,
    };
  }

  clearCustomLrc() {
    const snap = this.cachedSnapshot;
    if (!(snap.trackKey in this.customLrcMap)) return;
    const nextMap = { ...this.customLrcMap };
    delete nextMap[snap.trackKey];
    this.customLrcMap = nextMap;
    void this.persist();
    if (snap.activeSource === 'smtc' && this.smtcSession) {
      this.smtcLyricsCache.delete(snap.trackKey);
      void this.loadLyricsForSmtcTrack(this.smtcSession, snap.trackKey);
    }
    this.emit();
  }

  applyLrclibResult(item: LrclibSearchItem): { ok: boolean; message: string } {
    const snap = this.cachedSnapshot;
    if (item.syncedLyrics) {
      const parsed = parseLrc(item.syncedLyrics);
      if (parsed.length > 0) {
        this.customLrcMap = {
          ...this.customLrcMap,
          [snap.trackKey]: item.syncedLyrics.trim(),
        };
        if (snap.activeSource === 'smtc') {
          this.smtcLines = parsed;
          this.smtcStatus = 'synced';
        }
        void this.persist();
        this.emit();
        return { ok: true, message: `已应用同步歌词：${item.trackName} (${parsed.length} 句)` };
      }
    }

    if (item.plainLyrics) {
      const lines = parsePlainLyrics(item.plainLyrics, snap.durationSec);
      if (lines.length > 0) {
        const syntheticLrc = lines
          .map((l) => {
            const m = Math.floor(l.timeSec / 60);
            const s = (l.timeSec % 60).toFixed(2).padStart(5, '0');
            return `[${String(m).padStart(2, '0')}:${s}]${l.text}`;
          })
          .join('\n');
        this.customLrcMap = {
          ...this.customLrcMap,
          [snap.trackKey]: syntheticLrc,
        };
        if (snap.activeSource === 'smtc') {
          this.smtcLines = lines;
          this.smtcStatus = 'plain';
        }
        void this.persist();
        this.emit();
        return { ok: true, message: `已应用纯文本歌词：${item.trackName}` };
      }
    }

    return { ok: false, message: '该条结果不含可用歌词内容' };
  }

  async searchLrclib(query: string): Promise<{
    ok: boolean;
    items: LrclibSearchItem[];
    error?: string;
  }> {
    const trimmed = query.trim();
    if (!trimmed) {
      return { ok: false, items: [], error: '请输入歌曲名或歌手名' };
    }
    const res = await desktopBridge.fetchJson(
      `https://lrclib.net/api/search?q=${encodeURIComponent(trimmed)}`
    );
    if (!res.ok) {
      return {
        ok: false,
        items: [],
        error: res.error || `LRCLIB 查询失败 (HTTP ${res.status})`,
      };
    }
    const rawItems = Array.isArray(res.data) ? (res.data as LrclibSearchItem[]) : [];
    const sorted = [...rawItems].sort((a, b) => {
      const aSynced = a.syncedLyrics ? 1 : 0;
      const bSynced = b.syncedLyrics ? 1 : 0;
      return bSynced - aSynced;
    });
    return { ok: true, items: sorted.slice(0, 12) };
  }
}

export const lyricsStore = new LyricsStore();

export function useLyricsStore() {
  const [snapshot, setSnapshot] = useState<LyricsStateSnapshot>(() =>
    lyricsStore.getSnapshot()
  );

  useEffect(() => {
    setSnapshot(lyricsStore.getSnapshot());
    return lyricsStore.subscribe(() => {
      setSnapshot(lyricsStore.getSnapshot());
    });
  }, []);

  return {
    ...snapshot,
    store: lyricsStore,
  };
}
