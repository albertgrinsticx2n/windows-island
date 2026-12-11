import React from 'react';
import { Captions, Music2, Pause, Play, Radio, Search } from 'lucide-react';
import type { IslandPlugin, IslandPluginContext } from '../../framework/types';
import {
  FloatingDesktopLyrics,
  LyricsCompactView,
  LyricsExpandedView,
  LyricsPeekView,
  LyricsSearchImportSheet,
  TaskbarLyricsWidget,
} from './components/LyricsViews';
import { lyricsStore, useLyricsStore } from './lyricsStore';

const LyricsSettingsPanel: React.FC<{ ctx: IslandPluginContext }> = ({ ctx }) => {
  const { mode, floatingLyricsEnabled, accentColor } = useLyricsStore();

  return (
    <div
      className="glass-subcard"
      style={{
        padding: '10px 12px',
        borderRadius: 14,
        display: 'flex',
        flexDirection: 'column',
        gap: 9,
      }}
    >
      <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
        自动读取 Windows 系统媒体会话 (SMTC) 并从 LRCLIB 匹配逐句同步歌词；未播放外部音乐时自动平滑回退至内置演示曲库。
      </div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <button
          type="button"
          className="glass-pill-btn"
          onClick={() => {
            const next = mode === 'auto' ? 'demo' : 'auto';
            lyricsStore.setSourceMode(next);
            ctx.pushToast({
              title: next === 'auto' ? '已开启自动跟随系统媒体 (SMTC)' : '已切换至演示曲库',
              accentColor,
            });
          }}
        >
          <Radio size={12} />
          <span>{mode === 'auto' ? '音源：自动 SMTC' : '音源：演示曲库'}</span>
        </button>

        <button
          type="button"
          className="glass-pill-btn"
          style={{
            borderColor: floatingLyricsEnabled ? `${accentColor}80` : undefined,
            color: floatingLyricsEnabled ? accentColor : undefined,
          }}
          onClick={() => {
            const next = !floatingLyricsEnabled;
            lyricsStore.setFloatingLyricsEnabled(next);
            ctx.pushToast({
              title: next ? '已开启桌面悬浮歌词' : '已关闭桌面悬浮歌词',
              accentColor,
            });
          }}
        >
          <Captions size={12} />
          <span>{floatingLyricsEnabled ? '悬浮歌词：开' : '悬浮歌词：关'}</span>
        </button>
      </div>
    </div>
  );
};

export const lyricsPlugin: IslandPlugin = {
  id: 'lyrics',
  name: '歌词与媒体',
  shortName: '歌词',
  description: '实时同步系统媒体 (SMTC) 与 LRCLIB 逐句滚动歌词，支持桌面悬浮歌词',
  version: '1.0.0',
  accentColor: '#c084fc',
  compactWidth: 296,
  peekWidth: 428,
  expandedWidth: 468,

  icon: ({ size = 15, className }) => <Music2 size={size} className={className} />,

  renderCompact: (ctx) => <LyricsCompactView ctx={ctx} />,
  renderPeek: (ctx) => <LyricsPeekView ctx={ctx} />,
  renderExpanded: (ctx) => <LyricsExpandedView ctx={ctx} />,
  renderSettings: (ctx) => <LyricsSettingsPanel ctx={ctx} />,

  getBadgeDot: () => {
    const snap = lyricsStore.getSnapshot();
    if (!snap.isPlaying) return null;
    return { color: snap.accentColor, pulse: true };
  },

  getQuickActions: (ctx) => {
    const snap = lyricsStore.getSnapshot();
    return [
      {
        id: 'lyrics-toggle-play',
        label: snap.isPlaying ? '暂停当前播放' : '继续播放音乐',
        icon: snap.isPlaying ? <Pause size={13} /> : <Play size={13} />,
        onSelect: () => {
          lyricsStore.togglePlayPause();
        },
      },
      {
        id: 'lyrics-toggle-floating',
        label: snap.floatingLyricsEnabled ? '关闭桌面悬浮歌词' : '开启桌面悬浮歌词',
        icon: <Captions size={13} color={snap.accentColor} />,
        active: snap.floatingLyricsEnabled,
        onSelect: () => {
          const next = !snap.floatingLyricsEnabled;
          lyricsStore.setFloatingLyricsEnabled(next);
          ctx.pushToast({
            title: next ? '桌面悬浮歌词已开启' : '桌面悬浮歌词已关闭',
            accentColor: snap.accentColor,
          });
        },
      },
      {
        id: 'lyrics-toggle-source',
        label: snap.mode === 'auto' ? '切换为内置演示播放器' : '切换为自动跟随系统媒体 (SMTC)',
        icon: <Radio size={13} />,
        onSelect: () => {
          const nextMode = snap.mode === 'auto' ? 'demo' : 'auto';
          lyricsStore.setSourceMode(nextMode);
          ctx.pushToast({
            title: nextMode === 'auto' ? '已切换为自动跟随 SMTC' : '已切换为内置演示曲库',
            accentColor: snap.accentColor,
          });
        },
      },
      {
        id: 'lyrics-open-search',
        label: '搜索在线歌词 / 导入 LRC',
        icon: <Search size={13} />,
        dividerBefore: true,
        onSelect: () => {
          ctx.expand();
          ctx.openSheet({
            id: 'lyrics-search-import',
            title: '歌词搜索与导入',
            subtitle: `${snap.title} · ${snap.artist}`,
            render: (close) => <LyricsSearchImportSheet ctx={ctx} onClose={close} />,
          });
        },
      },
    ];
  },
};

export {
  lyricsStore,
  useLyricsStore,
  TaskbarLyricsWidget,
  FloatingDesktopLyrics,
};
export type {
  TaskbarLyricsWidgetProps,
  FloatingDesktopLyricsProps,
} from './components/LyricsViews';
export type {
  DemoTrack,
  LrclibSearchItem,
  LyricLine,
  LyricsFetchStatus,
  LyricsSourceMode,
  LyricsStateSnapshot,
} from './types';
