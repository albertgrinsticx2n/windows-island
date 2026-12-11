import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Captions,
  Disc3,
  FileText,
  GripVertical,
  Loader2,
  Music2,
  Pause,
  Play,
  Radio,
  RotateCcw,
  Search,
  SkipBack,
  SkipForward,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { LiquidGlassSurface } from '../../../framework/components/LiquidGlassSurface';
import {
  SPRING_ISLAND_MORPH,
  SPRING_SNAPPY,
  SPRING_TAP,
} from '../../../framework/motion/springs';
import type { IslandPluginContext } from '../../../framework/types';
import { formatTimeSec, parseLrc } from '../lrcParser';
import { lyricsStore, useLyricsStore } from '../lyricsStore';
import type { LrclibSearchItem } from '../types';

/* ==========================================================================
   SHARED VISUAL PRIMITIVES: Equalizer & Glowing Album Art
   ========================================================================== */

interface AudioEqualizerProps {
  isPlaying: boolean;
  color: string;
  barCount?: number;
  height?: number;
}

const BAR_KEYFRAMES = [
  [0.28, 0.92, 0.42, 0.78, 0.28],
  [0.52, 0.34, 1.0, 0.46, 0.52],
  [0.84, 0.4, 0.68, 0.96, 0.84],
  [0.36, 0.82, 0.26, 0.64, 0.36],
];

const BAR_DURATIONS = [1.05, 0.86, 1.18, 0.94];

export const AudioEqualizer: React.FC<AudioEqualizerProps> = ({
  isPlaying,
  color,
  barCount = 4,
  height = 13,
}) => {
  return (
    <div
      aria-hidden="true"
      style={{
        display: 'inline-flex',
        alignItems: 'flex-end',
        gap: 2,
        height,
        flexShrink: 0,
      }}
    >
      {Array.from({ length: barCount }).map((_, idx) => {
        const frames = BAR_KEYFRAMES[idx % BAR_KEYFRAMES.length];
        const duration = BAR_DURATIONS[idx % BAR_DURATIONS.length];
        return (
          <motion.span
            key={idx}
            style={{
              width: 2.5,
              borderRadius: 999,
              background: color,
              boxShadow: isPlaying ? `0 0 6px ${color}99` : 'none',
              transformOrigin: 'bottom center',
              height: '100%',
            }}
            animate={
              isPlaying
                ? { scaleY: frames, opacity: 0.95 }
                : { scaleY: 0.24, opacity: 0.45 }
            }
            transition={
              isPlaying
                ? {
                    duration,
                    repeat: Infinity,
                    ease: 'easeInOut',
                  }
                : { duration: 0.25 }
            }
          />
        );
      })}
    </div>
  );
};

interface AlbumArtTileProps {
  gradient: string;
  accentColor: string;
  isPlaying: boolean;
  size: number;
  borderRadius?: number;
}

const AlbumArtTile: React.FC<AlbumArtTileProps> = ({
  gradient,
  accentColor,
  isPlaying,
  size,
  borderRadius = 8,
}) => {
  const iconSize = Math.max(11, Math.round(size * 0.44));
  return (
    <div
      style={{
        position: 'relative',
        width: size,
        height: size,
        borderRadius,
        background: gradient,
        flexShrink: 0,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        boxShadow: isPlaying
          ? `0 0 ${Math.round(size * 0.55)}px ${accentColor}58, inset 0 1px 0 rgba(255,255,255,0.42)`
          : 'inset 0 1px 0 rgba(255,255,255,0.32)',
        border: '1px solid rgba(255,255,255,0.22)',
        overflow: 'hidden',
        transition: 'box-shadow 0.3s ease',
      }}
    >
      <motion.div
        animate={isPlaying ? { rotate: 360 } : { rotate: 0 }}
        transition={
          isPlaying
            ? { duration: 10, repeat: Infinity, ease: 'linear' }
            : { duration: 0.35 }
        }
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          color: 'rgba(255,255,255,0.92)',
          filter: 'drop-shadow(0 1px 3px rgba(0,0,0,0.35))',
        }}
      >
        {size >= 36 ? <Disc3 size={iconSize} /> : <Music2 size={iconSize} />}
      </motion.div>
    </div>
  );
};

/* ==========================================================================
   1. COMPACT CAPSULE VIEW (compactWidth: 296)
   Glowing mini album art + animated 4-bar equalizer + live sliding lyric line
   ========================================================================== */

export const LyricsCompactView: React.FC<{ ctx: IslandPluginContext }> = () => {
  const {
    title,
    accentColor,
    coverGradient,
    isPlaying,
    activeIndex,
    activeLine,
  } = useLyricsStore();

  const displayLyric = activeLine?.text || title;

  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 8,
        width: '100%',
        minWidth: 0,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexShrink: 0 }}>
        <AlbumArtTile
          gradient={coverGradient}
          accentColor={accentColor}
          isPlaying={isPlaying}
          size={22}
          borderRadius={7}
        />
        <AudioEqualizer isPlaying={isPlaying} color={accentColor} barCount={4} height={12} />
      </div>

      <div
        style={{
          flex: 1,
          minWidth: 0,
          overflow: 'hidden',
          position: 'relative',
          height: 20,
          display: 'flex',
          alignItems: 'center',
        }}
      >
        <AnimatePresence mode="wait" initial={false}>
          <motion.span
            key={`${activeIndex}-${displayLyric}`}
            initial={{ opacity: 0, y: 7, filter: 'blur(2px)' }}
            animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
            exit={{ opacity: 0, y: -7, filter: 'blur(2px)' }}
            transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
            style={{
              display: 'block',
              width: '100%',
              fontSize: 12,
              fontWeight: 600,
              letterSpacing: '-0.01em',
              color: 'var(--text-primary)',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {displayLyric}
          </motion.span>
        </AnimatePresence>
      </div>
    </div>
  );
};

/* ==========================================================================
   2. HOVER PEEK VIEW (peekWidth: 428)
   Album art + song title & artist + current lyric line + inline ⏮ ⏯ ⏭ controls
   ========================================================================== */

export const LyricsPeekView: React.FC<{ ctx: IslandPluginContext }> = () => {
  const {
    title,
    artist,
    accentColor,
    coverGradient,
    isPlaying,
    activeIndex,
    activeLine,
  } = useLyricsStore();

  const displayLyric = activeLine?.text || `${title} · ${artist}`;

  const stop = (e: React.SyntheticEvent) => {
    e.stopPropagation();
  };

  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 10,
        width: '100%',
        minWidth: 0,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 9, minWidth: 0, flex: 1 }}>
        <AlbumArtTile
          gradient={coverGradient}
          accentColor={accentColor}
          isPlaying={isPlaying}
          size={32}
          borderRadius={9}
        />

        <div style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0, flex: 1 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
            <span
              style={{
                fontSize: 12,
                fontWeight: 600,
                color: 'var(--text-primary)',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {title}
            </span>
            <span
              style={{
                fontSize: 10.5,
                color: 'var(--text-muted)',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                flexShrink: 1,
              }}
            >
              {artist}
            </span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
            <AudioEqualizer isPlaying={isPlaying} color={accentColor} barCount={3} height={9} />
            <div style={{ flex: 1, minWidth: 0, overflow: 'hidden', height: 15 }}>
              <AnimatePresence mode="wait" initial={false}>
                <motion.span
                  key={`${activeIndex}-${displayLyric}`}
                  initial={{ opacity: 0, y: 5 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -5 }}
                  transition={{ duration: 0.2 }}
                  style={{
                    display: 'block',
                    fontSize: 11,
                    color: 'var(--text-secondary)',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {displayLyric}
                </motion.span>
              </AnimatePresence>
            </div>
          </div>
        </div>
      </div>

      {/* Inline mini media controls (stopPropagation prevents accidental island expand) */}
      <div
        style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 }}
        onPointerDown={stop}
        onClick={stop}
      >
        <button
          type="button"
          className="glass-icon-btn"
          title="上一首"
          style={{ width: 26, height: 26 }}
          onClick={(e) => {
            e.stopPropagation();
            lyricsStore.previousTrack();
          }}
        >
          <SkipBack size={12.5} />
        </button>
        <button
          type="button"
          className="glass-icon-btn"
          title={isPlaying ? '暂停' : '播放'}
          style={{
            width: 28,
            height: 28,
            background: `${accentColor}30`,
            borderColor: `${accentColor}66`,
            color: 'var(--text-primary)',
          }}
          onClick={(e) => {
            e.stopPropagation();
            lyricsStore.togglePlayPause();
          }}
        >
          {isPlaying ? <Pause size={13} /> : <Play size={13} style={{ marginLeft: 1 }} />}
        </button>
        <button
          type="button"
          className="glass-icon-btn"
          title="下一首"
          style={{ width: 26, height: 26 }}
          onClick={(e) => {
            e.stopPropagation();
            lyricsStore.nextTrack();
          }}
        >
          <SkipForward size={12.5} />
        </button>
      </div>
    </div>
  );
};

/* ==========================================================================
   LAYER 30 SHEET: Online LRCLIB Search & Custom LRC Import
   ========================================================================== */

const SAMPLE_LRC_TEMPLATE = `[00:00.00]自定义同步歌词示例
[00:05.00]第一句歌词会随时间轴自动高亮
[00:12.00]支持 [mm:ss.xx] 与双语同时间戳翻译
[00:12.00]Supports standard LRC and bilingual lines
[00:20.00]点击任意一行即可快速跳转进度`;

interface LyricsSheetProps {
  ctx: IslandPluginContext;
  onClose: () => void;
}

export const LyricsSearchImportSheet: React.FC<LyricsSheetProps> = ({ ctx, onClose }) => {
  const { title, artist, lyricsStatus } = useLyricsStore();
  const [tab, setTab] = useState<'search' | 'import'>('search');
  const [query, setQuery] = useState(() =>
    [title, artist === '未知艺术家' ? '' : artist].filter(Boolean).join(' ')
  );
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [results, setResults] = useState<LrclibSearchItem[]>([]);
  const [hasSearched, setHasSearched] = useState(false);

  const [lrcDraft, setLrcDraft] = useState('');
  const parsedCount = useMemo(() => parseLrc(lrcDraft).length, [lrcDraft]);

  const handleSearch = useCallback(async () => {
    setSearching(true);
    setSearchError(null);
    setHasSearched(true);
    const res = await lyricsStore.searchLrclib(query);
    setSearching(false);
    if (!res.ok) {
      setSearchError(res.error || '查询失败');
      setResults([]);
    } else {
      setResults(res.items);
    }
  }, [query]);

  const handleApplyResult = (item: LrclibSearchItem) => {
    const res = lyricsStore.applyLrclibResult(item);
    ctx.pushToast({
      title: res.ok ? '歌词已更新' : '无法应用歌词',
      subtitle: res.message,
      accentColor: res.ok ? '#34d399' : '#f87171',
    });
    if (res.ok) {
      onClose();
    }
  };

  const handleImport = () => {
    const res = lyricsStore.importCustomLrc(lrcDraft);
    ctx.pushToast({
      title: res.ok ? 'LRC 歌词已导入' : '导入失败',
      subtitle: res.message,
      accentColor: res.ok ? '#38bdf8' : '#f87171',
    });
    if (res.ok) {
      onClose();
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {/* Segmented Tabs */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: '1fr 1fr',
          gap: 6,
          padding: 4,
          borderRadius: 12,
          background: 'var(--input-bg)',
          border: '1px solid var(--glass-card-border)',
        }}
      >
        <button
          type="button"
          className="glass-pill-btn"
          onClick={() => setTab('search')}
          style={{
            height: 28,
            borderRadius: 9,
            border: 'none',
            background: tab === 'search' ? 'var(--accent-pill-bg)' : 'transparent',
            color: tab === 'search' ? 'var(--text-primary)' : 'var(--text-secondary)',
          }}
        >
          <Search size={12.5} />
          <span>在线搜词 (LRCLIB)</span>
        </button>
        <button
          type="button"
          className="glass-pill-btn"
          onClick={() => setTab('import')}
          style={{
            height: 28,
            borderRadius: 9,
            border: 'none',
            background: tab === 'import' ? 'var(--accent-pill-bg)' : 'transparent',
            color: tab === 'import' ? 'var(--text-primary)' : 'var(--text-secondary)',
          }}
        >
          <Upload size={12.5} />
          <span>导入 LRC 歌词</span>
        </button>
      </div>

      {tab === 'search' ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', gap: 6 }}>
            <input
              type="text"
              className="glass-input"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void handleSearch();
                }
              }}
              placeholder="输入歌名或歌手，如：周杰伦 晴天 / Coldplay"
              style={{ flex: 1 }}
            />
            <button
              type="button"
              className="glass-pill-btn glass-pill-btn-primary"
              style={{ height: 34, padding: '0 14px', borderRadius: 11 }}
              disabled={searching}
              onClick={() => void handleSearch()}
            >
              {searching ? (
                <Loader2 size={13} className="pulse-dot" />
              ) : (
                <Search size={13} />
              )}
              <span>搜索</span>
            </button>
          </div>

          {searchError && (
            <div
              className="glass-subcard"
              style={{
                padding: '9px 11px',
                borderRadius: 12,
                fontSize: 11.5,
                color: '#fca5a5',
              }}
            >
              {searchError}
            </div>
          )}

          <div
            className="glass-scroll"
            style={{
              maxHeight: 220,
              display: 'flex',
              flexDirection: 'column',
              gap: 6,
              paddingRight: 2,
            }}
          >
            {searching ? (
              <div
                style={{
                  padding: '28px 12px',
                  textAlign: 'center',
                  fontSize: 12,
                  color: 'var(--text-secondary)',
                }}
              >
                正在从 LRCLIB 检索同步歌词...
              </div>
            ) : results.length > 0 ? (
              results.map((item) => {
                const hasSynced = Boolean(item.syncedLyrics);
                return (
                  <button
                    key={item.id}
                    type="button"
                    className="glass-subcard glass-subcard-interactive"
                    onClick={() => handleApplyResult(item)}
                    style={{
                      padding: '9px 11px',
                      borderRadius: 13,
                      textAlign: 'left',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 10,
                      color: 'var(--text-primary)',
                    }}
                  >
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div
                        style={{
                          fontSize: 12.5,
                          fontWeight: 600,
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {item.trackName}
                      </div>
                      <div
                        style={{
                          fontSize: 11,
                          color: 'var(--text-secondary)',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {item.artistName}
                        {item.albumName ? ` · ${item.albumName}` : ''}
                        {item.duration ? ` · ${formatTimeSec(item.duration)}` : ''}
                      </div>
                    </div>
                    <span
                      style={{
                        fontSize: 10.5,
                        fontWeight: 600,
                        padding: '3px 7px',
                        borderRadius: 999,
                        flexShrink: 0,
                        background: hasSynced
                          ? 'rgba(52, 211, 153, 0.18)'
                          : 'rgba(251, 191, 36, 0.16)',
                        color: hasSynced ? '#34d399' : '#fbbf24',
                        border: hasSynced
                          ? '1px solid rgba(52, 211, 153, 0.35)'
                          : '1px solid rgba(251, 191, 36, 0.3)',
                      }}
                    >
                      {hasSynced ? '逐句同步' : '纯文本'}
                    </span>
                  </button>
                );
              })
            ) : (
              <div
                style={{
                  padding: '24px 12px',
                  textAlign: 'center',
                  fontSize: 11.5,
                  color: 'var(--text-muted)',
                  lineHeight: 1.6,
                }}
              >
                {hasSearched
                  ? '未在 LRCLIB 找到匹配结果，可尝试简化歌名或切换到「导入 LRC」粘贴歌词。'
                  : '输入歌名 / 歌手后点击搜索，一键为当前歌曲匹配逐句同步 LRC 歌词。'}
              </div>
            )}
          </div>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <textarea
            value={lrcDraft}
            onChange={(e) => setLrcDraft(e.target.value)}
            placeholder={`粘贴标准 LRC 时间轴歌词，例如：\n[00:12.34] 晚风穿过城市透明的棱镜`}
            rows={8}
            className="glass-scroll"
            style={{
              width: '100%',
              padding: '10px 11px',
              borderRadius: 12,
              border: '1px solid var(--input-border)',
              background: 'var(--input-bg)',
              color: 'var(--text-primary)',
              fontFamily: 'var(--font-mono)',
              fontSize: 11.5,
              lineHeight: 1.55,
              resize: 'vertical',
              outline: 'none',
            }}
          />

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
              flexWrap: 'wrap',
            }}
          >
            <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
              {parsedCount > 0
                ? `已识别 ${parsedCount} 句带时间戳歌词`
                : '支持 [mm:ss.xx] 及同时间戳双语翻译'}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <button
                type="button"
                className="glass-pill-btn"
                onClick={() => setLrcDraft(SAMPLE_LRC_TEMPLATE)}
              >
                <FileText size={12} />
                <span>填入示例</span>
              </button>
              {lyricsStatus === 'custom' && (
                <button
                  type="button"
                  className="glass-pill-btn"
                  onClick={() => {
                    lyricsStore.clearCustomLrc();
                    ctx.pushToast({ title: '已恢复默认歌词', accentColor: '#38bdf8' });
                    onClose();
                  }}
                >
                  <RotateCcw size={12} />
                  <span>恢复默认</span>
                </button>
              )}
              <button
                type="button"
                className="glass-pill-btn glass-pill-btn-primary"
                disabled={parsedCount === 0}
                style={{ opacity: parsedCount === 0 ? 0.55 : 1 }}
                onClick={handleImport}
              >
                <Upload size={12} />
                <span>应用歌词</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

/* ==========================================================================
   3. EXPANDED L1 VIEW (expandedWidth: 468)
   Hero Header + Apple Music Scrolling Lyrics Viewport + Tactile Scrubber Deck
   ========================================================================== */

export const LyricsExpandedView: React.FC<{ ctx: IslandPluginContext }> = ({ ctx }) => {
  const {
    mode,
    activeSource,
    smtcAvailable,
    sourceApp,
    trackId,
    title,
    artist,
    album,
    accentColor,
    coverGradient,
    isPlaying,
    positionSec,
    durationSec,
    lines,
    activeIndex,
    lyricsStatus,
    floatingLyricsEnabled,
    demoTracks,
    demoTrackIndex,
  } = useLyricsStore();

  const lyricsViewportRef = useRef<HTMLDivElement | null>(null);
  const lineRefs = useRef<Map<number, HTMLButtonElement>>(new Map());
  const userScrollPauseUntilRef = useRef<number>(0);

  const scrubberRef = useRef<HTMLDivElement | null>(null);
  const [draggingPct, setDraggingPct] = useState<number | null>(null);

  // Auto-scroll active lyric smoothly to viewport center
  useEffect(() => {
    const container = lyricsViewportRef.current;
    if (!container || activeIndex < 0) return;
    if (Date.now() < userScrollPauseUntilRef.current) return;

    const activeEl = lineRefs.current.get(activeIndex);
    if (!activeEl) return;

    const targetTop =
      activeEl.offsetTop - container.clientHeight / 2 + activeEl.clientHeight / 2;
    container.scrollTo({
      top: Math.max(0, targetTop),
      behavior: 'smooth',
    });
  }, [activeIndex, trackId]);

  // Reset scroll to top on track change
  useEffect(() => {
    userScrollPauseUntilRef.current = 0;
    lyricsViewportRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  }, [trackId]);

  const openSearchSheet = () => {
    ctx.openSheet({
      id: 'lyrics-search-import',
      title: '歌词搜索与导入',
      subtitle: `${title} · ${artist}`,
      render: (close) => <LyricsSearchImportSheet ctx={ctx} onClose={close} />,
    });
  };

  const progressPct =
    draggingPct !== null
      ? draggingPct
      : durationSec > 0
        ? Math.min(100, Math.max(0, (positionSec / durationSec) * 100))
        : 0;

  const displayTimeSec =
    draggingPct !== null ? (draggingPct / 100) * durationSec : positionSec;

  const computePctFromClientX = (clientX: number): number => {
    const el = scrubberRef.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return 0;
    return Math.min(100, Math.max(0, ((clientX - rect.left) / rect.width) * 100));
  };

  const handleScrubDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const pct = computePctFromClientX(e.clientX);
    setDraggingPct(pct);
  };

  const handleScrubMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (draggingPct === null) return;
    setDraggingPct(computePctFromClientX(e.clientX));
  };

  const handleScrubUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (draggingPct === null) return;
    const finalPct = computePctFromClientX(e.clientX);
    setDraggingPct(null);
    lyricsStore.seekTo((finalPct / 100) * durationSec);
  };

  const handleToggleSource = () => {
    const nextMode = mode === 'auto' ? 'demo' : 'auto';
    lyricsStore.setSourceMode(nextMode);
    ctx.pushToast({
      title: nextMode === 'auto' ? '已切换为自动跟随系统媒体 (SMTC)' : '已切换为内置演示曲库',
      subtitle:
        nextMode === 'auto' && !smtcAvailable
          ? '当前未检测到系统音频，暂由演示曲库接管'
          : undefined,
      accentColor,
    });
  };

  const handleToggleFloating = () => {
    const next = !floatingLyricsEnabled;
    lyricsStore.setFloatingLyricsEnabled(next);
    ctx.pushToast({
      title: next ? '桌面悬浮歌词已开启' : '桌面悬浮歌词已关闭',
      subtitle: next ? '可自由拖动位置，双击左侧手柄居中' : undefined,
      accentColor,
    });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, width: '100%' }}>
      {/* Header Hero Card */}
      <div
        className="glass-subcard"
        style={{
          padding: '11px 12px',
          borderRadius: 18,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 11,
          background: `linear-gradient(125deg, ${accentColor}1c 0%, var(--glass-card-bg) 56%)`,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 11, minWidth: 0, flex: 1 }}>
          <AlbumArtTile
            gradient={coverGradient}
            accentColor={accentColor}
            isPlaying={isPlaying}
            size={52}
            borderRadius={14}
          />
          <div style={{ minWidth: 0, flex: 1, display: 'flex', flexDirection: 'column', gap: 3 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
              <span
                style={{
                  fontSize: 13.5,
                  fontWeight: 700,
                  letterSpacing: '-0.015em',
                  color: 'var(--text-primary)',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {title}
              </span>
            </div>
            <div
              style={{
                fontSize: 11.5,
                color: 'var(--text-secondary)',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {artist}
              {album ? ` · ${album}` : ''}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 1 }}>
              <button
                type="button"
                onClick={handleToggleSource}
                title="点击切换 系统媒体 SMTC / 内置演示曲库"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                  height: 19,
                  padding: '0 7px',
                  borderRadius: 999,
                  border: `1px solid ${accentColor}55`,
                  background: `${accentColor}22`,
                  color: 'var(--text-primary)',
                  fontSize: 10,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                {activeSource === 'smtc' ? <Radio size={10} /> : <Sparkles size={10} />}
                <span>
                  {activeSource === 'smtc' ? `系统媒体 SMTC` : '演示曲库'}
                </span>
              </button>
              {activeSource === 'smtc' && sourceApp && (
                <span
                  style={{
                    fontSize: 10,
                    color: 'var(--text-muted)',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {sourceApp}
                </span>
              )}
              {lyricsStatus === 'custom' && (
                <span
                  style={{
                    fontSize: 10,
                    color: accentColor,
                    fontWeight: 600,
                  }}
                >
                  已自定义
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Hero Action Buttons */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 5, flexShrink: 0 }}>
          <button
            type="button"
            className="glass-icon-btn"
            data-active={floatingLyricsEnabled}
            title={floatingLyricsEnabled ? '关闭桌面悬浮歌词' : '开启桌面悬浮歌词'}
            onClick={handleToggleFloating}
            style={{
              width: 30,
              height: 30,
              borderColor: floatingLyricsEnabled ? `${accentColor}88` : undefined,
              color: floatingLyricsEnabled ? accentColor : undefined,
              boxShadow: floatingLyricsEnabled ? `0 0 12px ${accentColor}40` : undefined,
            }}
          >
            <Captions size={14} />
          </button>
          <button
            type="button"
            className="glass-icon-btn"
            title="搜索在线歌词 / 导入 LRC"
            onClick={openSearchSheet}
            style={{ width: 30, height: 30 }}
          >
            <Search size={13.5} />
          </button>
        </div>
      </div>

      {/* Apple Music-Style Synced Scrolling Lyrics Viewport */}
      <div
        className="glass-subcard"
        style={{
          position: 'relative',
          borderRadius: 18,
          padding: '4px 6px',
          height: 194,
          overflow: 'hidden',
        }}
      >
        <div
          ref={lyricsViewportRef}
          className="glass-scroll"
          onWheel={() => {
            userScrollPauseUntilRef.current = Date.now() + 3500;
          }}
          style={{
            height: '100%',
            padding: '54px 10px 68px',
            display: 'flex',
            flexDirection: 'column',
            gap: 11,
            WebkitMaskImage:
              'linear-gradient(180deg, transparent 0%, #000 18%, #000 82%, transparent 100%)',
            maskImage:
              'linear-gradient(180deg, transparent 0%, #000 18%, #000 82%, transparent 100%)',
          }}
        >
          {lyricsStatus === 'loading' ? (
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 8,
                paddingTop: 22,
                color: 'var(--text-secondary)',
                fontSize: 12,
              }}
            >
              <Loader2 size={18} color={accentColor} className="pulse-dot" />
              <span>正在从 LRCLIB 匹配同步歌词...</span>
            </div>
          ) : lines.length === 0 ? (
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 12,
                paddingTop: 12,
                textAlign: 'center',
              }}
            >
              {/* Graphical Audio Spectrum Visualizer Stage */}
              <div style={{ display: 'flex', alignItems: 'flex-end', gap: 4, height: 34 }}>
                {[0.25, 0.55, 0.85, 0.42, 0.95, 0.62, 0.35, 0.78, 0.48, 0.9, 0.52, 0.3].map((h, i) => (
                  <motion.span
                    key={i}
                    animate={
                      isPlaying
                        ? { scaleY: [h * 0.4, h, h * 0.3, h * 0.85] }
                        : { scaleY: h * 0.38 }
                    }
                    transition={
                      isPlaying
                        ? { duration: 0.9 + (i % 4) * 0.18, repeat: Infinity, ease: 'easeInOut' }
                        : { duration: 0.3 }
                    }
                    style={{
                      width: 4,
                      height: '100%',
                      borderRadius: 999,
                      transformOrigin: 'bottom center',
                      background: `linear-gradient(180deg, ${accentColor}, ${accentColor}44)`,
                      opacity: isPlaying ? 0.9 : 0.45,
                    }}
                  />
                ))}
              </div>
              <button
                type="button"
                className="glass-pill-btn"
                onClick={openSearchSheet}
              >
                <Search size={12} />
                <span>搜词 / 导入 LRC</span>
              </button>
            </div>
          ) : (
            lines.map((line, idx) => {
              const isActive = idx === activeIndex;
              const isPast = activeIndex >= 0 && idx < activeIndex;
              return (
                <motion.button
                  key={`${trackId}-${idx}-${line.timeSec}`}
                  ref={(el) => {
                    if (el) {
                      lineRefs.current.set(idx, el);
                    } else {
                      lineRefs.current.delete(idx);
                    }
                  }}
                  type="button"
                  onClick={() => {
                    userScrollPauseUntilRef.current = 0;
                    lyricsStore.seekTo(line.timeSec);
                  }}
                  animate={{
                    scale: isActive ? 1.03 : 1,
                    opacity: isActive ? 1 : isPast ? 0.36 : 0.58,
                  }}
                  whileHover={{ opacity: isActive ? 1 : 0.88 }}
                  transition={SPRING_SNAPPY}
                  style={{
                    border: 'none',
                    background: isActive ? `${accentColor}16` : 'transparent',
                    borderRadius: 11,
                    padding: isActive ? '7px 10px' : '4px 10px',
                    textAlign: 'left',
                    cursor: 'pointer',
                    transformOrigin: 'left center',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 2,
                    color: 'var(--text-primary)',
                    transition: 'background 0.24s ease',
                  }}
                >
                  <span
                    style={{
                      fontSize: isActive ? 14.5 : 12.5,
                      fontWeight: isActive ? 700 : 500,
                      lineHeight: 1.38,
                      letterSpacing: isActive ? '-0.015em' : '0',
                      color: isActive ? 'var(--text-primary)' : 'var(--text-secondary)',
                      textShadow: isActive ? `0 0 18px ${accentColor}55` : 'none',
                    }}
                  >
                    {line.text}
                  </span>
                  {line.translation && (
                    <span
                      style={{
                        fontSize: isActive ? 11.5 : 10.5,
                        fontWeight: isActive ? 500 : 400,
                        lineHeight: 1.35,
                        color: isActive ? 'var(--text-secondary)' : 'var(--text-muted)',
                      }}
                    >
                      {line.translation}
                    </span>
                  )}
                </motion.button>
              );
            })
          )}
        </div>
      </div>

      {/* Interactive Scrubber & Tactile Media Controls */}
      <div
        className="glass-subcard"
        style={{
          padding: '10px 12px',
          borderRadius: 16,
          display: 'flex',
          flexDirection: 'column',
          gap: 8,
        }}
      >
        {/* Scrubber Track */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
          <div
            ref={scrubberRef}
            role="slider"
            aria-label="播放进度"
            aria-valuemin={0}
            aria-valuemax={Math.round(durationSec)}
            aria-valuenow={Math.round(displayTimeSec)}
            tabIndex={0}
            onPointerDown={handleScrubDown}
            onPointerMove={handleScrubMove}
            onPointerUp={handleScrubUp}
            onPointerCancel={() => setDraggingPct(null)}
            style={{
              position: 'relative',
              height: 16,
              display: 'flex',
              alignItems: 'center',
              cursor: 'pointer',
              touchAction: 'none',
            }}
          >
            <div
              style={{
                width: '100%',
                height: 5,
                borderRadius: 999,
                background: 'var(--divider)',
                overflow: 'hidden',
              }}
            >
              <div
                style={{
                  width: `${progressPct}%`,
                  height: '100%',
                  borderRadius: 999,
                  background: `linear-gradient(90deg, ${accentColor}, rgba(255,255,255,0.92))`,
                  transition: draggingPct !== null ? 'none' : 'width 0.2s linear',
                }}
              />
            </div>
            <div
              style={{
                position: 'absolute',
                left: `calc(${progressPct}% - 6px)`,
                width: 12,
                height: 12,
                borderRadius: 999,
                background: '#ffffff',
                border: `2px solid ${accentColor}`,
                boxShadow: `0 0 10px ${accentColor}99`,
                transform: draggingPct !== null ? 'scale(1.18)' : 'scale(1)',
                transition: draggingPct !== null ? 'none' : 'left 0.2s linear, transform 0.15s ease',
              }}
            />
          </div>

          <div
            className="tabular-nums"
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              fontSize: 10.5,
              fontFamily: 'var(--font-mono)',
              color: 'var(--text-muted)',
            }}
          >
            <span>{formatTimeSec(displayTimeSec)}</span>
            <span>{formatTimeSec(durationSec)}</span>
          </div>
        </div>

        {/* Transport Controls Row */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
          }}
        >
          <button
            type="button"
            className="glass-pill-btn"
            style={{ height: 26, padding: '0 9px', fontSize: 11 }}
            onClick={handleToggleSource}
          >
            {mode === 'auto' ? <Radio size={11.5} /> : <Music2 size={11.5} />}
            <span>{mode === 'auto' ? '自动 SMTC' : '演示模式'}</span>
          </button>

          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <motion.button
              type="button"
              whileTap={{ scale: 0.9 }}
              transition={SPRING_TAP}
              className="glass-icon-btn"
              title="上一首"
              style={{ width: 32, height: 32 }}
              onClick={() => lyricsStore.previousTrack()}
            >
              <SkipBack size={15} />
            </motion.button>

            <motion.button
              type="button"
              whileTap={{ scale: 0.92 }}
              transition={SPRING_TAP}
              className="glass-icon-btn"
              title={isPlaying ? '暂停' : '播放'}
              style={{
                width: 38,
                height: 38,
                background: `linear-gradient(135deg, ${accentColor}, ${accentColor}cc)`,
                color: '#ffffff',
                borderColor: 'rgba(255,255,255,0.34)',
                boxShadow: `0 6px 18px ${accentColor}55`,
              }}
              onClick={() => lyricsStore.togglePlayPause()}
            >
              {isPlaying ? <Pause size={17} /> : <Play size={17} style={{ marginLeft: 2 }} />}
            </motion.button>

            <motion.button
              type="button"
              whileTap={{ scale: 0.9 }}
              transition={SPRING_TAP}
              className="glass-icon-btn"
              title="下一首"
              style={{ width: 32, height: 32 }}
              onClick={() => lyricsStore.nextTrack()}
            >
              <SkipForward size={15} />
            </motion.button>
          </div>

          <button
            type="button"
            className="glass-pill-btn"
            style={{
              height: 26,
              padding: '0 9px',
              fontSize: 11,
              borderColor: floatingLyricsEnabled ? `${accentColor}77` : undefined,
              color: floatingLyricsEnabled ? accentColor : 'var(--text-secondary)',
            }}
            onClick={handleToggleFloating}
          >
            <Captions size={11.5} />
            <span>{floatingLyricsEnabled ? '词 · 开' : '词 · 关'}</span>
          </button>
        </div>

        {/* Built-in Demo Track Quick Switcher */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(3, 1fr)',
            gap: 5,
            paddingTop: 4,
            borderTop: '1px solid var(--divider)',
          }}
        >
          {demoTracks.map((track, idx) => {
            const isSelected = activeSource === 'demo' && demoTrackIndex === idx;
            return (
              <button
                key={track.id}
                type="button"
                onClick={() => lyricsStore.selectDemoTrack(idx)}
                style={{
                  border: `1px solid ${isSelected ? `${track.accentColor}88` : 'var(--glass-card-border)'}`,
                  background: isSelected ? `${track.accentColor}22` : 'transparent',
                  borderRadius: 10,
                  padding: '5px 7px',
                  textAlign: 'left',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  minWidth: 0,
                  color: 'var(--text-primary)',
                  transition: 'background 0.16s ease, border-color 0.16s ease',
                }}
              >
                <span
                  style={{
                    width: 8,
                    height: 8,
                    borderRadius: 999,
                    background: track.accentColor,
                    boxShadow: isSelected ? `0 0 8px ${track.accentColor}` : 'none',
                    flexShrink: 0,
                  }}
                />
                <span
                  style={{
                    fontSize: 10.5,
                    fontWeight: isSelected ? 600 : 500,
                    color: isSelected ? 'var(--text-primary)' : 'var(--text-secondary)',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {track.title.split(' · ')[0]}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};

/* ==========================================================================
   4. STANDALONE EXPORT: TaskbarLyricsWidget
   Ultra-clean horizontal mini-player + live scrolling lyric pill for Bottom Dock
   ========================================================================== */

export interface TaskbarLyricsWidgetProps {
  onOpenIsland?: () => void;
  className?: string;
  style?: React.CSSProperties;
}

export const TaskbarLyricsWidget: React.FC<TaskbarLyricsWidgetProps> = ({
  onOpenIsland,
  className = '',
  style,
}) => {
  const {
    title,
    artist,
    accentColor,
    coverGradient,
    isPlaying,
    activeIndex,
    activeLine,
  } = useLyricsStore();

  const lyricText = activeLine?.text || title;

  return (
    <div
      data-island-interactive="true"
      className={`glass-subcard ${className}`}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 8,
        height: 36,
        padding: '0 8px 0 6px',
        borderRadius: 999,
        maxWidth: 276,
        minWidth: 196,
        background: `linear-gradient(115deg, ${accentColor}1c 0%, var(--glass-card-bg) 55%)`,
        ...style,
      }}
    >
      {/* Clickable Cover + Live Lyric Region */}
      <button
        type="button"
        onClick={onOpenIsland}
        title={`${title} — ${artist}（点击展开灵动岛歌词）`}
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 7,
          minWidth: 0,
          flex: 1,
          border: 'none',
          background: 'transparent',
          padding: 0,
          textAlign: 'left',
          cursor: 'pointer',
          color: 'var(--text-primary)',
        }}
      >
        <AlbumArtTile
          gradient={coverGradient}
          accentColor={accentColor}
          isPlaying={isPlaying}
          size={24}
          borderRadius={999}
        />
        <div style={{ minWidth: 0, flex: 1, display: 'flex', flexDirection: 'column', gap: 1 }}>
          <div style={{ height: 15, overflow: 'hidden', display: 'flex', alignItems: 'center' }}>
            <AnimatePresence mode="wait" initial={false}>
              <motion.span
                key={`${activeIndex}-${lyricText}`}
                initial={{ opacity: 0, y: 5 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -5 }}
                transition={{ duration: 0.22 }}
                style={{
                  display: 'block',
                  width: '100%',
                  fontSize: 11.5,
                  fontWeight: 600,
                  color: 'var(--text-primary)',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {lyricText}
              </motion.span>
            </AnimatePresence>
          </div>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 4,
              fontSize: 9.5,
              color: 'var(--text-muted)',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            <AudioEqualizer isPlaying={isPlaying} color={accentColor} barCount={3} height={7} />
            <span
              style={{
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {title}
            </span>
          </div>
        </div>
      </button>

      {/* Inline Transport Mini Buttons */}
      <div
        style={{ display: 'flex', alignItems: 'center', gap: 2, flexShrink: 0 }}
        onClick={(e) => e.stopPropagation()}
        onPointerDown={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          className="glass-icon-btn"
          title="上一首"
          style={{ width: 22, height: 22 }}
          onClick={() => lyricsStore.previousTrack()}
        >
          <SkipBack size={11} />
        </button>
        <button
          type="button"
          className="glass-icon-btn"
          title={isPlaying ? '暂停' : '播放'}
          style={{
            width: 24,
            height: 24,
            background: `${accentColor}30`,
            borderColor: `${accentColor}58`,
            color: 'var(--text-primary)',
          }}
          onClick={() => lyricsStore.togglePlayPause()}
        >
          {isPlaying ? <Pause size={11.5} /> : <Play size={11.5} style={{ marginLeft: 1 }} />}
        </button>
        <button
          type="button"
          className="glass-icon-btn"
          title="下一首"
          style={{ width: 22, height: 22 }}
          onClick={() => lyricsStore.nextTrack()}
        >
          <SkipForward size={11} />
        </button>
      </div>
    </div>
  );
};

/* ==========================================================================
   5. STANDALONE EXPORT: FloatingDesktopLyrics
   Apple-style translucent karaoke floating lyric bar above the bottom dock
   ========================================================================== */

export interface FloatingDesktopLyricsProps {
  onOpenIsland?: () => void;
}

export const FloatingDesktopLyrics: React.FC<FloatingDesktopLyricsProps> = ({
  onOpenIsland,
}) => {
  const {
    floatingLyricsEnabled,
    title,
    artist,
    accentColor,
    coverGradient,
    isPlaying,
    activeIndex,
    activeLine,
    nextLine,
  } = useLyricsStore();

  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const dragStartRef = useRef<{
    pointerX: number;
    pointerY: number;
    originX: number;
    originY: number;
  } | null>(null);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement | null;
    if (target?.closest('button')) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsDragging(true);
    dragStartRef.current = {
      pointerX: e.clientX,
      pointerY: e.clientY,
      originX: offset.x,
      originY: offset.y,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStartRef.current) return;
    const dx = e.clientX - dragStartRef.current.pointerX;
    const dy = e.clientY - dragStartRef.current.pointerY;
    const maxX = typeof window !== 'undefined' ? window.innerWidth * 0.42 : 520;
    const maxUp = typeof window !== 'undefined' ? -(window.innerHeight - 160) : -600;
    setOffset({
      x: Math.max(-maxX, Math.min(maxX, dragStartRef.current.originX + dx)),
      y: Math.max(maxUp, Math.min(48, dragStartRef.current.originY + dy)),
    });
  };

  const handlePointerUp = () => {
    dragStartRef.current = null;
    setIsDragging(false);
  };

  const primaryText = activeLine?.text || title;
  const secondaryText = activeLine?.translation || nextLine?.text || artist;

  return (
    <AnimatePresence>
      {floatingLyricsEnabled && (
        <div
          key="floating-desktop-lyrics-anchor"
          data-island-interactive="true"
          style={{
            position: 'fixed',
            bottom: 84,
            left: '50%',
            transform: `translate3d(calc(-50% + ${offset.x}px), ${offset.y}px, 0)`,
            zIndex: 18,
            pointerEvents: 'auto',
          }}
        >
          <motion.div
            initial={{ opacity: 0, y: 20, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.94 }}
            transition={SPRING_ISLAND_MORPH}
          >
            <LiquidGlassSurface
              elevated
              accentColor={accentColor}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              style={{
                borderRadius: 24,
                padding: '9px 14px 9px 11px',
                minWidth: 360,
                maxWidth: 'min(640px, 86vw)',
                cursor: isDragging ? 'grabbing' : 'grab',
                userSelect: 'none',
                touchAction: 'none',
              }}
            >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
              }}
            >
              {/* Drag Grip + Mini Album Art */}
              <div
                style={{ display: 'flex', alignItems: 'center', gap: 7, flexShrink: 0 }}
                onDoubleClick={() => setOffset({ x: 0, y: 0 })}
                title="拖动移动位置 · 双击复位居中"
              >
                <GripVertical size={13} style={{ color: 'var(--text-muted)' }} />
                <button
                  type="button"
                  onClick={onOpenIsland}
                  title="打开灵动岛歌词面板"
                  style={{
                    border: 'none',
                    background: 'transparent',
                    padding: 0,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                  }}
                >
                  <AlbumArtTile
                    gradient={coverGradient}
                    accentColor={accentColor}
                    isPlaying={isPlaying}
                    size={34}
                    borderRadius={10}
                  />
                </button>
              </div>

              {/* Center Karaoke Lyrics */}
              <div
                style={{
                  flex: 1,
                  minWidth: 0,
                  textAlign: 'center',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 2,
                }}
              >
                <div style={{ minHeight: 22, overflow: 'hidden' }}>
                  <AnimatePresence mode="wait" initial={false}>
                    <motion.div
                      key={`${activeIndex}-${primaryText}`}
                      initial={{ opacity: 0, y: 8, filter: 'blur(3px)' }}
                      animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
                      exit={{ opacity: 0, y: -8, filter: 'blur(3px)' }}
                      transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
                      style={{
                        fontSize: 15.5,
                        fontWeight: 700,
                        letterSpacing: '-0.015em',
                        color: 'var(--text-primary)',
                        textShadow: `0 0 18px ${accentColor}50`,
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {primaryText}
                    </motion.div>
                  </AnimatePresence>
                </div>

                {secondaryText && (
                  <div
                    style={{
                      fontSize: 11,
                      color: 'var(--text-secondary)',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {secondaryText}
                  </div>
                )}
              </div>

              {/* Right Quick Controls */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
                <AudioEqualizer
                  isPlaying={isPlaying}
                  color={accentColor}
                  barCount={3}
                  height={11}
                />
                <button
                  type="button"
                  className="glass-icon-btn"
                  title="上一首"
                  style={{ width: 25, height: 25, marginLeft: 3 }}
                  onClick={() => lyricsStore.previousTrack()}
                >
                  <SkipBack size={12} />
                </button>
                <button
                  type="button"
                  className="glass-icon-btn"
                  title={isPlaying ? '暂停' : '播放'}
                  style={{
                    width: 27,
                    height: 27,
                    background: `${accentColor}30`,
                    borderColor: `${accentColor}66`,
                    color: 'var(--text-primary)',
                  }}
                  onClick={() => lyricsStore.togglePlayPause()}
                >
                  {isPlaying ? (
                    <Pause size={12.5} />
                  ) : (
                    <Play size={12.5} style={{ marginLeft: 1 }} />
                  )}
                </button>
                <button
                  type="button"
                  className="glass-icon-btn"
                  title="下一首"
                  style={{ width: 25, height: 25 }}
                  onClick={() => lyricsStore.nextTrack()}
                >
                  <SkipForward size={12} />
                </button>
                <button
                  type="button"
                  className="glass-icon-btn"
                  title="关闭悬浮歌词"
                  style={{ width: 24, height: 24 }}
                  onClick={() => lyricsStore.setFloatingLyricsEnabled(false)}
                >
                  <X size={12} />
                </button>
              </div>
            </div>
            </LiquidGlassSurface>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
