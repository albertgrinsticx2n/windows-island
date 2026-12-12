import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useMotionValue, useSpring } from 'framer-motion';
import {
  ArrowDownToLine,
  ArrowLeft,
  ArrowRight,
  ArrowUpToLine,
  BatteryCharging,
  BatteryFull,
  Camera,
  ChevronLeft,
  ChevronUp,
  CloudSun,
  ExternalLink,
  FolderOpen,
  Layers,
  Minimize2,
  Monitor,
  Music2,
  Palette,
  Pin,
  PinOff,
  Plus,
  Power,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { desktopBridge } from '../bridge/desktopBridge';
import { useIsland } from '../IslandProvider';
import { useLiveActivities } from '../LiveActivityBus';
import { desktopBackdropStore, useDesktopOpticalBackdrop } from '../optical/desktopBackdropStore';
import { pinnedAppsStore, usePinnedDockApps } from '../dock/pinnedAppsStore';
import { AppIconTile, PinnedAppPickerSheet } from '../dock/PinnedAppPickerSheet';
import {
  SPRING_CONTENT_BLUR,
  SPRING_DRILLDOWN,
  SPRING_GEL_TAP,
  SPRING_ISLAND_COLLAPSE,
  SPRING_ISLAND_EXPAND,
  SPRING_ISLAND_PEEK,
  SPRING_SATELLITE_BUD,
  SPRING_SHEET,
  SPRING_SNAPPY,
} from '../motion/springs';
import type { ContextMenuItem, GlassTheme, TaskbarDockPosition } from '../types';
import { ActivityKindIcon, ActivityProgressRing } from '../../plugins/live-activities/LiveActivitiesViews';
import { useDesktopSystem } from '../../plugins/desktop-hub';
import { useWeatherStore } from '../../plugins/weather';
import { useLyricsStore } from '../../plugins/lyrics';
import { LiquidGlassSurface } from './LiquidGlassSurface';

const GLASS_THEMES: { id: GlassTheme; label: string; desc: string }[] = [
  { id: 'obsidian', label: '纯透暗晶', desc: '100% 无色中立烟熏水晶玻璃，实时折射背后画面' },
  { id: 'crystal', label: '纯净水晶', desc: 'iOS 26 风格高透无色水滴玻璃' },
  { id: 'aurora', label: '棱镜极光', desc: '可选微弱彩光棱边折射' },
];

function formatHHMM(d: Date): string {
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/**
 * Reactive Settings Content rendered inside Layer 30 Sheet.
 * Reads live state via useIsland() so theme highlight, island position, and active plugin update instantaneously.
 */
const FrameworkSettingsContent: React.FC<{
  onClose: () => void;
  placement: TaskbarDockPosition;
  onPlacementChange: (next: TaskbarDockPosition) => void;
}> = ({ onClose, placement, onPlacementChange }) => {
  const { plugins, activePlugin, glassTheme, pluginCtx } = useIsland();
  const { nativeTaskbarHidden, store: desktopStore } = useDesktopSystem();
  if (!activePlugin) return null;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* Island Placement & Native Taskbar Takeover */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
        <div className="glass-subcard" style={{ padding: '10px 11px', borderRadius: 14, display: 'flex', flexDirection: 'column', gap: 7 }}>
          <div style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--text-secondary)' }}>灵动岛停靠位置</div>
          <div style={{ display: 'flex', gap: 6 }}>
            <button
              type="button"
              className={`glass-pill-btn ${placement === 'top' ? 'glass-pill-btn-primary' : ''}`}
              style={{ flex: 1 }}
              onClick={() => onPlacementChange('top')}
            >
              <ArrowUpToLine size={12} />
              <span>顶部居中</span>
            </button>
            <button
              type="button"
              className={`glass-pill-btn ${placement === 'bottom' ? 'glass-pill-btn-primary' : ''}`}
              style={{ flex: 1 }}
              onClick={() => onPlacementChange('bottom')}
            >
              <ArrowDownToLine size={12} />
              <span>底部居中</span>
            </button>
          </div>
        </div>

        <div className="glass-subcard" style={{ padding: '10px 11px', borderRadius: 14, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 6 }}>
          <div style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: 5 }}>
            <ShieldCheck size={13} color={nativeTaskbarHidden ? '#34d399' : '#60a5fa'} />
            <span>Windows 原生任务栏</span>
          </div>
          <button
            type="button"
            className={`glass-pill-btn ${nativeTaskbarHidden ? 'glass-pill-btn-primary' : ''}`}
            onClick={() => {
              const next = !nativeTaskbarHidden;
              void desktopStore.setNativeTaskbarHidden(next);
              pluginCtx.pushToast({
                title: next ? '已隐藏 Windows 原生任务栏' : '已恢复 Windows 原生任务栏',
                subtitle: next ? '退出程序或右键系统托盘自动恢复' : '原生任务栏已恢复显示',
                accentColor: '#34d399',
              });
            }}
          >
            <span>{nativeTaskbarHidden ? '已接管（点击恢复）' : '一键隐藏原生任务栏'}</span>
          </button>
        </div>
      </div>

      {/* Glass Theme Switcher */}
      <div>
        <div
          style={{
            fontSize: 11.5,
            fontWeight: 600,
            color: 'var(--text-secondary)',
            marginBottom: 8,
            display: 'flex',
            alignItems: 'center',
            gap: 6,
          }}
        >
          <Palette size={13} />
          <span>液态玻璃光学材质</span>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
          {GLASS_THEMES.map((t) => {
            const selected = glassTheme === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => pluginCtx.setGlassTheme(t.id)}
                className="glass-subcard glass-subcard-interactive"
                style={{
                  padding: '10px 8px',
                  textAlign: 'left',
                  borderRadius: 14,
                  color: 'var(--text-primary)',
                  borderColor: selected ? 'rgba(59, 130, 246, 0.9)' : undefined,
                  boxShadow: selected ? '0 0 0 1.5px rgba(59, 130, 246, 0.45)' : undefined,
                  background: selected ? 'var(--accent-pill-bg)' : undefined,
                }}
              >
                <div style={{ fontSize: 12.5, fontWeight: 600, marginBottom: 3 }}>
                  {t.label}
                </div>
                <div style={{ fontSize: 10.5, color: 'var(--text-muted)', lineHeight: 1.35 }}>
                  {t.desc}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Registered Framework Plugins */}
      <div>
        <div
          style={{
            fontSize: 11.5,
            fontWeight: 600,
            color: 'var(--text-secondary)',
            marginBottom: 8,
            display: 'flex',
            alignItems: 'center',
            gap: 6,
          }}
        >
          <Layers size={13} />
          <span>已集成到灵动岛的模块 ({plugins.length})</span>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {plugins.map((p) => {
            const isActive = p.id === activePlugin.id;
            return (
              <div
                key={p.id}
                className="glass-subcard"
                style={{
                  padding: '8px 12px',
                  borderRadius: 14,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0, flex: 1 }}>
                  <div
                    style={{
                      width: 28,
                      height: 28,
                      borderRadius: 9,
                      background: `${p.accentColor}26`,
                      color: p.accentColor,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                    }}
                  >
                    {p.icon({ size: 15 })}
                  </div>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ fontSize: 12.5, fontWeight: 600 }}>
                      {p.name}{' '}
                      <span style={{ fontSize: 10.5, color: 'var(--text-muted)', fontWeight: 400 }}>
                        v{p.version}
                      </span>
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
                      {p.description}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  className={`glass-pill-btn ${isActive ? 'glass-pill-btn-primary' : ''}`}
                  style={{ flexShrink: 0, whiteSpace: 'nowrap' }}
                  onClick={() => {
                    pluginCtx.setActivePlugin(p.id);
                    onClose();
                  }}
                >
                  {isActive ? '当前使用' : '切换'}
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* Plugin-Specific Settings Hook */}
      {activePlugin.renderSettings && (
        <div>
          <div
            style={{
              fontSize: 11.5,
              fontWeight: 600,
              color: 'var(--text-secondary)',
              marginBottom: 8,
              display: 'flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            <Sparkles size={13} />
            <span>{activePlugin.name} 设置</span>
          </div>
          {activePlugin.renderSettings(pluginCtx)}
        </div>
      )}

      {/* Desktop & Shortcut Info */}
      <div
        className="glass-subcard"
        style={{
          padding: '10px 12px',
          borderRadius: 14,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
        }}
      >
        <div>
          <div style={{ fontSize: 12, fontWeight: 600 }}>交互与快捷键提示</div>
          <div style={{ fontSize: 11, color: 'var(--text-secondary)', marginTop: 2 }}>
            <code style={{ fontFamily: 'var(--font-mono)' }}>Alt+Space</code> 聚合搜索 · <code style={{ fontFamily: 'var(--font-mono)' }}>Alt+Shift+I</code> 展开/收起 · 滚轮切模块 · ESC 返回
          </div>
        </div>
        {desktopBridge.isElectron && (
          <button
            type="button"
            className="glass-pill-btn"
            onClick={() => desktopBridge.openDataFolder()}
          >
            <FolderOpen size={13} />
            <span>数据目录</span>
          </button>
        )}
      </div>
    </div>
  );
};

interface DynamicIslandShellProps {
  placement?: TaskbarDockPosition;
  onPlacementChange?: (next: TaskbarDockPosition) => void;
}

/**
 * Unified Single Dynamic Island Shell (Z-Layer 10 + Internal Sheet Z-Layer 30).
 * Consolidates AI Quota, Windows Desktop Taskbar Hub, Weather, Synced Lyrics,
 * and Live Activities into ONE seamless Liquid Glass morphing island.
 */
export const DynamicIslandShell: React.FC<DynamicIslandShellProps> = ({
  placement = 'top',
  onPlacementChange,
}) => {
  const {
    plugins,
    activePlugin,
    mode,
    detailStack,
    navDirection,
    isPinned,
    glassTheme,
    activeSheet,
    pluginCtx,
    handlePillPointerEnter,
    handlePillPointerLeave,
    cyclePlugin,
    handleBackdropClick,
  } = useIsland();

  const { primaryActivity } = useLiveActivities();
  const { now, stats, windows: runningWindows, nativeTaskbarHidden, store: desktopStore } = useDesktopSystem();
  const { activeCity, weather } = useWeatherStore();
  const lyricsSnap = useLyricsStore();
  const opticalBackdrop = useDesktopOpticalBackdrop();
  const pinnedApps = usePinnedDockApps();
  const [bouncingAppId, setBouncingAppId] = useState<string | null>(null);
  const [hoveredAppId, setHoveredAppId] = useState<string | null>(null);

  // Calmly refresh running window list once on boot + every 12s so pinned dock running-dots stay accurate
  useEffect(() => {
    if (!desktopBridge.isElectron) return;
    const t0 = window.setTimeout(() => void desktopStore.pollAll(), 800);
    const interval = window.setInterval(() => {
      if (mode !== 'expanded') {
        void desktopStore.pollAll();
      }
    }, 12000);
    return () => {
      window.clearTimeout(t0);
      window.clearInterval(interval);
    };
  }, [desktopStore, mode]);

  // Adapt real-time desktop capture FPS: 8fps idle (~0.1% CPU), 14fps when expanded
  useEffect(() => {
    if (!desktopBridge.isElectron) return;
    desktopBackdropStore.setInteractiveFps(mode === 'expanded' && isPinned);
  }, [mode, isPinned]);

  // Keep ONE rock-steady pre-allocated HWND across compact <-> expanded!
  // ONLY call setWindowLayout when dock placement or full-height floating lyrics actually changes,
  // completely eliminating the 150-300ms Windows DWM swapchain resize freeze on every click!
  useLayoutEffect(() => {
    if (!desktopBridge.isElectron) return;
    desktopBridge.setWindowLayout({
      mode: 'expanded',
      placement,
      needsFullHeight: Boolean(lyricsSnap.floatingLyricsEnabled),
    });
  }, [placement, lyricsSnap.floatingLyricsEnabled]);

  const showSatellite =
    mode !== 'expanded' &&
    Boolean(primaryActivity) &&
    activePlugin?.id !== 'live-activities';

  const contentRef = useRef<HTMLDivElement | null>(null);
  const [expandedHeight, setExpandedHeight] = useState<number>(460);
  const [isPressingPill, setIsPressingPill] = useState(false);

  // Subtle Apple magnetic spring pull on compact/peek hover (runs in Framer GPU loop, 0 React renders)
  const rawMagX = useMotionValue(0);
  const rawMagY = useMotionValue(0);
  const magX = useSpring(rawMagX, { stiffness: 320, damping: 24, mass: 0.6 });
  const magY = useSpring(rawMagY, { stiffness: 320, damping: 24, mass: 0.6 });

  useEffect(() => {
    if (mode === 'expanded') {
      rawMagX.set(0);
      rawMagY.set(0);
    }
  }, [mode, rawMagX, rawMagY]);

  const currentDetail = detailStack.length > 0 ? detailStack[detailStack.length - 1] : null;

  // Measure expanded content height smoothly so the Liquid Glass pill morphs with zero distortion
  useLayoutEffect(() => {
    if (mode !== 'expanded') return;
    const node = contentRef.current;
    if (!node) return;

    const updateHeight = () => {
      const measured = Math.ceil(
        Math.max(node.getBoundingClientRect().height, node.scrollHeight)
      );
      if (measured > 0) {
        // In Electron, HWND expands asynchronously from 96/110px (compact/peek) to ~720px.
        // Never clamp expandedHeight against the transient pre-resize compact innerHeight!
        const usableViewportH = desktopBridge.isElectron
          ? Math.max(window.innerHeight, 660)
          : window.innerHeight;
        const maxH = Math.max(260, Math.min(608, usableViewportH - 32));
        setExpandedHeight(Math.min(Math.max(measured, 220), maxH));
      }
    };

    updateHeight();
    const rafId = window.requestAnimationFrame(updateHeight);
    const ro = new ResizeObserver(updateHeight);
    ro.observe(node);
    window.addEventListener('resize', updateHeight, { passive: true });
    return () => {
      window.cancelAnimationFrame(rafId);
      ro.disconnect();
      window.removeEventListener('resize', updateHeight);
    };
  }, [mode, activePlugin?.id, currentDetail?.id, activeSheet?.id]);

  useEffect(() => {
    if (!isPressingPill) return;
    const reset = () => setIsPressingPill(false);
    window.addEventListener('pointerup', reset);
    return () => window.removeEventListener('pointerup', reset);
  }, [isPressingPill]);

  if (!activePlugin) return null;

  // Expanded resting Top Dynamic Command Bar:
  // Combines [Live Active Module Glance] | [Pinned Quick-Launch Software Dock + "+"] | [Search · Weather · Clock]
  const dockSlotWidth = pinnedApps.length * 34 + 34; // icons + "+" button
  const restingBarW = Math.min(820, Math.max(500, 260 + dockSlotWidth + 132));
  const expandedW = Math.max(activePlugin.expandedWidth ?? 568, 596);

  const targetWidth = mode === 'expanded' ? expandedW : restingBarW;
  const targetHeight =
    mode !== 'expanded'
      ? 44
      : activeSheet
        ? Math.max(expandedHeight, 468)
        : expandedHeight;
  const targetRadius = mode === 'expanded' ? 28 : 22;

  const openPinnedAppPicker = () => {
    pluginCtx.openSheet({
      id: 'pinned-app-picker',
      title: '管理顶部岛快捷软件',
      subtitle: '固定常用软件到顶部灵动岛，左键一键启动 / 聚焦窗口',
      render: (close) => <PinnedAppPickerSheet pluginCtx={pluginCtx} onClose={close} />,
    });
  };

  const openFrameworkSettings = () => {
    pluginCtx.openSheet({
      id: 'framework-settings',
      title: '灵动岛设置与系统接管',
      subtitle: '停靠位置 · 原生任务栏接管 · 液态玻璃材质 · 模块管理',
      render: (close) => (
        <FrameworkSettingsContent
          onClose={close}
          placement={placement}
          onPlacementChange={(next) => onPlacementChange?.(next)}
        />
      ),
    });
  };

  const handleOpenContextMenu = (e: React.MouseEvent) => {
    // Allow native browser/OS right-click Copy/Paste inside input/textarea controls!
    const target = e.target as HTMLElement | null;
    if (target?.closest('input, textarea, [contenteditable="true"]')) {
      return;
    }

    e.preventDefault();
    e.stopPropagation();

    const pluginActions = activePlugin.getQuickActions?.(pluginCtx) ?? [];
    const items: ContextMenuItem[] = [
      {
        id: 'toggle-expand',
        label: mode === 'expanded' ? '收起灵动岛' : '展开灵动岛',
        icon: <Minimize2 size={13} />,
        shortcut: 'Alt+Shift+I',
        onSelect: () => (mode === 'expanded' ? pluginCtx.collapse() : pluginCtx.expand()),
      },
      {
        id: 'toggle-pin',
        label: isPinned ? '取消锁定展开' : '锁定保持展开',
        icon: isPinned ? <PinOff size={13} /> : <Pin size={13} />,
        active: isPinned,
        onSelect: pluginCtx.togglePin,
      },
      {
        id: 'manage-pinned-apps',
        label: `管理顶部固定软件 (${pinnedApps.length}/10)`,
        icon: <Plus size={13} color="#34d399" />,
        dividerBefore: true,
        onSelect: openPinnedAppPicker,
      },
      {
        id: 'quick-spotlight-search',
        label: '聚合搜索（软件 / 文件夹 / 文件）',
        icon: <Search size={13} color="#38bdf8" />,
        shortcut: 'Alt+Space',
        onSelect: () => {
          pluginCtx.setActivePlugin('spotlight-search');
          pluginCtx.expand();
        },
      },
      {
        id: 'quick-windows-procs',
        label: '窗口切换与进程管理',
        icon: <Layers size={13} color="#818cf8" />,
        onSelect: () => {
          pluginCtx.setActivePlugin('desktop-hub');
          pluginCtx.expand();
        },
      },
      {
        id: 'quick-show-desktop',
        label: '显示桌面',
        icon: <Monitor size={13} color="#38bdf8" />,
        shortcut: 'Win+D',
        onSelect: () => void desktopBridge.showDesktop(),
      },
      {
        id: 'quick-taskmgr',
        label: '打开 Windows 任务管理器',
        icon: <Sparkles size={13} color="#34d399" />,
        onSelect: () => void desktopBridge.launchApp('taskmgr'),
      },
      {
        id: 'quick-toggle-native-taskbar',
        label: nativeTaskbarHidden ? '恢复 Windows 原生任务栏' : '隐藏 Windows 原生任务栏',
        icon: <ShieldCheck size={13} color={nativeTaskbarHidden ? '#34d399' : '#60a5fa'} />,
        shortcut: 'Ctrl+Alt+Shift+T',
        onSelect: () => {
          const next = !nativeTaskbarHidden;
          void desktopStore.setNativeTaskbarHidden(next);
          pluginCtx.pushToast({
            title: next ? '已隐藏 Windows 原生任务栏' : '已恢复 Windows 原生任务栏',
            subtitle: next ? '右键灵动岛或按 Ctrl+Alt+Shift+T 随时恢复' : '原生任务栏已重新显示',
            accentColor: '#34d399',
          });
        },
      },
      ...pluginActions.map((a, idx) => ({
        ...a,
        dividerBefore: idx === 0 ? true : a.dividerBefore,
      })),
      ...plugins.map((p, idx) => ({
        id: `switch-${p.id}`,
        label: `切换至 ${p.name}`,
        icon: p.icon({ size: 13 }),
        active: p.id === activePlugin.id,
        dividerBefore: idx === 0,
        onSelect: () => pluginCtx.setActivePlugin(p.id),
      })),
      {
        id: 'placement-toggle',
        label: placement === 'top' ? '移至屏幕底部居中' : '移至屏幕顶部居中',
        icon: placement === 'top' ? <ArrowDownToLine size={13} /> : <ArrowUpToLine size={13} />,
        dividerBefore: true,
        onSelect: () => onPlacementChange?.(placement === 'top' ? 'bottom' : 'top'),
      },
      {
        id: 'theme-cycle',
        label: `材质：${GLASS_THEMES.find((t) => t.id === glassTheme)?.label ?? glassTheme}`,
        icon: <Palette size={13} />,
        onSelect: () => {
          const idx = GLASS_THEMES.findIndex((t) => t.id === glassTheme);
          const next = GLASS_THEMES[(idx + 1) % GLASS_THEMES.length];
          pluginCtx.setGlassTheme(next.id);
        },
      },
      {
        id: 'open-settings',
        label: '灵动岛设置...',
        icon: <Settings size={13} />,
        onSelect: openFrameworkSettings,
      },
    ];

    if (desktopBridge.isElectron) {
      items.push(
        {
          id: 'screenshot-mode',
          label:
            opticalBackdrop.screenshotCountdownSec > 0
              ? `截图模式中 (${opticalBackdrop.screenshotCountdownSec}s) · 恢复实时玻璃`
              : '截图模式（定格当前实时玻璃 12 秒）',
          icon: <Camera size={13} color="#34d399" />,
          dividerBefore: true,
          onSelect: () => {
            if (opticalBackdrop.screenshotCountdownSec > 0) {
              void desktopBackdropStore.startLiveCapture();
            } else {
              void desktopBackdropStore.enterScreenshotMode(12);
              pluginCtx.pushToast({
                title: '已开启 12 秒截图模式',
                subtitle: '当前实时玻璃已定格，可用 Win+Shift+S 完整截屏',
                accentColor: '#34d399',
              });
            }
          },
        },
        {
          id: 'quit-app',
          label: '退出 Liquid Island（自动恢复任务栏）',
          icon: <Power size={13} />,
          danger: true,
          dividerBefore: true,
          onSelect: () => desktopBridge.quitApp(),
        }
      );
    }

    const anchor =
      mode !== 'expanded'
        ? placement === 'bottom'
          ? 'pill-bottom'
          : 'pill-top'
        : 'cursor';

    pluginCtx.openContextMenu({ x: e.clientX, y: e.clientY, anchor, items });
  };

  const tempRounded = Math.round(weather.current.temp);
  const activeLyricText =
    lyricsSnap.activeIndex >= 0 && lyricsSnap.lines[lyricsSnap.activeIndex]
      ? lyricsSnap.lines[lyricsSnap.activeIndex].text
      : lyricsSnap.title;

  return (
    <>
      {/* Z-LAYER 0: Click-outside backdrop */}
      {(mode === 'expanded' || mode === 'peek') && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 0,
            pointerEvents: desktopBridge.isElectron ? 'none' : 'auto',
          }}
          onPointerDown={handleBackdropClick}
        />
      )}

      {/* Z-LAYER 10: Single Unified Dynamic Island + Detached Live Activity Satellite */}
      <div
        style={{
          position: 'fixed',
          ...(placement === 'bottom' ? { bottom: 12 } : { top: 10 }),
          left: '50%',
          transform: 'translateX(-50%)',
          zIndex: 10,
          display: 'flex',
          flexDirection: 'row',
          alignItems: placement === 'bottom' ? 'flex-end' : 'flex-start',
          gap: 8,
          pointerEvents: 'none',
        }}
      >
        <motion.div
          data-island-interactive="true"
          animate={{
            width: targetWidth,
            height: targetHeight,
            borderRadius: targetRadius,
            // Volume-preserving Apple Liquid Gel press squish (widens slightly as it compresses)
            scaleX: isPressingPill ? 1.028 : 1,
            scaleY: isPressingPill ? 0.945 : 1,
          }}
          transition={
            isPressingPill
              ? SPRING_GEL_TAP
              : mode === 'expanded'
                ? SPRING_ISLAND_EXPAND
                : mode === 'peek'
                  ? SPRING_ISLAND_PEEK
                  : SPRING_ISLAND_COLLAPSE
          }
          onPointerEnter={handlePillPointerEnter}
          onPointerMove={(e) => {
            if (mode !== 'expanded') {
              const rect = e.currentTarget.getBoundingClientRect();
              const nx = (e.clientX - (rect.left + rect.width / 2)) / Math.max(1, rect.width / 2);
              const ny = (e.clientY - (rect.top + rect.height / 2)) / Math.max(1, rect.height / 2);
              rawMagX.set(Math.max(-1, Math.min(1, nx)) * 1.4);
              rawMagY.set(Math.max(-1, Math.min(1, ny)) * 0.8);
            }
          }}
          onPointerLeave={() => {
            rawMagX.set(0);
            rawMagY.set(0);
            handlePillPointerLeave();
          }}
          onContextMenu={handleOpenContextMenu}
          onWheel={(e) => {
            if (mode !== 'expanded' && plugins.length > 1) {
              e.preventDefault();
              cyclePlugin(e.deltaY > 0 ? 1 : -1);
            }
          }}
          style={{
            position: 'relative',
            pointerEvents: 'auto',
            overflow: 'hidden',
            x: magX,
            y: magY,
            transformOrigin: placement === 'bottom' ? 'center bottom' : 'center top',
            willChange: 'width, height, border-radius, transform',
          }}
        >
          <LiquidGlassSurface
            accentColor={activePlugin.accentColor}
            morphKey={`${mode === 'expanded' ? 'exp' : 'col'}-${activePlugin.id}-${currentDetail?.id ?? ''}`}
            style={{
              width: '100%',
              height: '100%',
              borderRadius: 'inherit',
            }}
          >
            {/* RESTING EXPANDED TOP COMMAND BAR WITH PINNED QUICK-LAUNCH APP DOCK */}
            {mode !== 'expanded' && (
              <div
                style={{
                  width: '100%',
                  height: '100%',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  padding: '0 10px 0 12px',
                }}
              >
                {/* Zone 1: Live Active Module Glance (click to unfold downward from top!) */}
                <div
                  role="button"
                  tabIndex={0}
                  aria-label={`展开 ${activePlugin.name}`}
                  title="点击向下展开灵动岛 · 滚轮切换模块"
                  onPointerDown={(e) => {
                    if (e.button === 0) setIsPressingPill(true);
                  }}
                  onClick={(e) => {
                    if (e.button === 0) {
                      setIsPressingPill(false);
                      pluginCtx.expand();
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      pluginCtx.expand();
                    }
                  }}
                  style={{
                    flex: 1,
                    minWidth: 165,
                    height: '100%',
                    display: 'flex',
                    alignItems: 'center',
                    cursor: 'pointer',
                    overflow: 'hidden',
                  }}
                >
                  <div style={{ width: '100%', minWidth: 0 }}>
                    {activePlugin.renderCompact(pluginCtx)}
                  </div>
                </div>

                {/* Zone 2: Pinned Quick-Launch Software Dock (Real Windows PNG Icons + Apple Dock Bounce) */}
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 4,
                    paddingLeft: 8,
                    paddingRight: 8,
                    borderLeft: '1px solid var(--divider)',
                    borderRight: '1px solid var(--divider)',
                    flexShrink: 0,
                    height: 30,
                  }}
                  onClick={(e) => e.stopPropagation()}
                >
                  {pinnedApps.map((app, idx) => {
                    const runningWin = pinnedAppsStore.findRunningWindow(app, runningWindows);
                    const isBouncing = bouncingAppId === app.id;
                    const isHovered = hoveredAppId === app.id;
                    return (
                      <motion.button
                        key={app.id}
                        type="button"
                        title={runningWin ? `${app.name}（运行中 · 左键聚焦 · 右键管理）` : `${app.name}（左键启动 · 右键管理）`}
                        animate={
                          isBouncing
                            ? { y: [0, -7, 0, -3, 0], scale: [1, 1.15, 0.96, 1.05, 1] }
                            : { y: 0, scale: 1 }
                        }
                        whileHover={{ scale: 1.18, y: -2 }}
                        whileTap={{ scale: 0.9 }}
                        transition={{ type: 'spring', stiffness: 520, damping: 22 }}
                        onMouseEnter={() => setHoveredAppId(app.id)}
                        onMouseLeave={() => setHoveredAppId((prev) => (prev === app.id ? null : prev))}
                        onClick={async (e) => {
                          e.stopPropagation();
                          const btnEl = e.currentTarget;
                          setBouncingAppId(app.id);
                          window.setTimeout(() => {
                            setBouncingAppId((curr) => (curr === app.id ? null : curr));
                          }, 520);
                          const outcome = await pinnedAppsStore.activateOrLaunch(app, runningWindows, btnEl);
                          if (outcome === 'failed') {
                            pluginCtx.pushToast({
                              title: `无法启动 ${app.name}`,
                              subtitle: '请右键移除或重新固定该应用',
                              accentColor: '#f87171',
                            });
                          } else {
                            window.setTimeout(() => void desktopStore.pollAll(), 550);
                          }
                        }}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          const btnEl = e.currentTarget;
                          pluginCtx.openContextMenu({
                            x: e.clientX,
                            y: e.clientY,
                            anchor: placement === 'bottom' ? 'pill-bottom' : 'pill-top',
                            items: [
                              {
                                id: 'dock-open',
                                label: runningWin ? `展开 / 聚焦 ${app.name}` : `启动 ${app.name}`,
                                icon: <ExternalLink size={13} color="#38bdf8" />,
                                onSelect: () => void pinnedAppsStore.activateOrLaunch(app, runningWindows, btnEl),
                              },
                              ...(runningWin
                                ? [
                                    {
                                      id: 'dock-launch-new',
                                      label: '新开一个窗口',
                                      icon: <Plus size={13} />,
                                      onSelect: () => void pinnedAppsStore.launchAppDirect(app, btnEl),
                                    },
                                  ]
                                : []),
                              ...(/^[a-zA-Z]:\\/.test(app.path)
                                ? [
                                    {
                                      id: 'dock-reveal',
                                      label: '打开文件所在位置',
                                      icon: <FolderOpen size={13} />,
                                      onSelect: () => void desktopBridge.revealSearchItem(app.path),
                                    },
                                  ]
                                : []),
                              {
                                id: 'dock-move-left',
                                label: '向左移动',
                                icon: <ArrowLeft size={13} />,
                                disabled: idx === 0,
                                dividerBefore: true,
                                onSelect: () => void pinnedAppsStore.moveApp(app.id, -1),
                              },
                              {
                                id: 'dock-move-right',
                                label: '向右移动',
                                icon: <ArrowRight size={13} />,
                                disabled: idx === pinnedApps.length - 1,
                                onSelect: () => void pinnedAppsStore.moveApp(app.id, 1),
                              },
                              {
                                id: 'dock-unpin',
                                label: '从顶部岛取消固定',
                                icon: <Trash2 size={13} />,
                                danger: true,
                                onSelect: () => {
                                  void pinnedAppsStore.unpinApp(app.id);
                                  pluginCtx.pushToast({
                                    title: `已取消固定 ${app.name}`,
                                    accentColor: '#94a3b8',
                                  });
                                },
                              },
                              {
                                id: 'dock-manage-all',
                                label: '添加 / 管理固定软件...',
                                icon: <Plus size={13} color="#34d399" />,
                                dividerBefore: true,
                                onSelect: openPinnedAppPicker,
                              },
                            ],
                          });
                        }}
                        style={{
                          position: 'relative',
                          width: 30,
                          height: 30,
                          padding: 0,
                          borderRadius: 9,
                          border: isHovered ? '1px solid rgba(255, 255, 255, 0.34)' : '1px solid transparent',
                          background: isHovered ? 'rgba(255, 255, 255, 0.14)' : 'transparent',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          cursor: 'pointer',
                          flexShrink: 0,
                        }}
                      >
                        <AppIconTile name={app.name} iconDataUrl={app.iconDataUrl} size={22} />
                        {/* macOS-style running indicator dot */}
                        {runningWin && (
                          <span
                            style={{
                              position: 'absolute',
                              bottom: 1,
                              left: '50%',
                              transform: 'translateX(-50%)',
                              width: runningWin.isActive ? 8 : 3.5,
                              height: 3,
                              borderRadius: 999,
                              background: runningWin.isActive ? '#38bdf8' : 'rgba(255, 255, 255, 0.78)',
                              boxShadow: runningWin.isActive ? '0 0 6px rgba(56, 189, 248, 0.85)' : 'none',
                              transition: 'width 0.18s ease',
                            }}
                          />
                        )}
                      </motion.button>
                    );
                  })}

                  {/* "+" Add Shortcut to Top Island Button */}
                  <motion.button
                    type="button"
                    title="添加或管理顶部岛软件快捷方式"
                    whileHover={{ scale: 1.12 }}
                    whileTap={{ scale: 0.9 }}
                    onClick={(e) => {
                      e.stopPropagation();
                      openPinnedAppPicker();
                    }}
                    style={{
                      width: 24,
                      height: 24,
                      padding: 0,
                      borderRadius: 999,
                      border: '1px dashed rgba(255, 255, 255, 0.28)',
                      background: 'rgba(255, 255, 255, 0.06)',
                      color: 'var(--text-secondary)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      cursor: 'pointer',
                      flexShrink: 0,
                      marginLeft: 2,
                    }}
                  >
                    <Plus size={12.5} />
                  </motion.button>
                </div>

                {/* Zone 3: Quick Search + Weather + Clock Glance Wing */}
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                    flexShrink: 0,
                  }}
                >
                  <button
                    type="button"
                    className="glass-icon-btn"
                    style={{ width: 26, height: 26 }}
                    title="聚合搜索软件 / 文件夹 / 文件 (Alt+Space)"
                    onClick={(e) => {
                      e.stopPropagation();
                      pluginCtx.setActivePlugin('spotlight-search');
                      pluginCtx.expand();
                    }}
                  >
                    <Search size={12.5} />
                  </button>

                  <div
                    role="button"
                    tabIndex={0}
                    title="点击向下展开灵动岛"
                    onPointerDown={(e) => {
                      if (e.button === 0) setIsPressingPill(true);
                    }}
                    onClick={(e) => {
                      if (e.button === 0) {
                        setIsPressingPill(false);
                        pluginCtx.expand();
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        pluginCtx.expand();
                      }
                    }}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                      cursor: 'pointer',
                      padding: '4px 4px',
                      borderRadius: 10,
                    }}
                  >
                    {activePlugin.id !== 'weather' && (
                      <span
                        className="tabular-nums"
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 3,
                          fontSize: 11.5,
                          fontWeight: 600,
                          color: 'var(--text-secondary)',
                        }}
                      >
                        <CloudSun size={12.5} color="#38bdf8" />
                        <span>{tempRounded}°</span>
                      </span>
                    )}
                    <span
                      className="tabular-nums"
                      style={{
                        fontSize: 12.5,
                        fontWeight: 700,
                        letterSpacing: '-0.01em',
                        color: 'var(--text-primary)',
                      }}
                    >
                      {formatHHMM(now)}
                    </span>
                  </div>
                </div>
              </div>
            )}

            {/* EXPANDED ALL-IN-ONE ISLAND HUB — APPLE DIRECTIONAL TOP-DOWN UNFOLD (ZERO BLUR LAG!) */}
            {mode === 'expanded' && (
              <motion.div
                ref={contentRef}
                initial={{
                  opacity: 0,
                  y: placement === 'bottom' ? 16 : -16,
                  scaleY: 0.96,
                }}
                animate={{
                  opacity: 1,
                  y: 0,
                  scaleY: 1,
                  transition: SPRING_CONTENT_BLUR,
                }}
                style={{
                  width: expandedW,
                  display: 'flex',
                  flexDirection: 'column',
                  transformOrigin: placement === 'bottom' ? 'center bottom' : 'center top',
                }}
              >
                {/* Expanded Header Bar */}
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                    padding: '12px 14px 10px',
                    borderBottom: '1px solid var(--divider)',
                  }}
                >
                  {/* Left: Breadcrumb Back (Level 2) OR Unified 5-Module Switcher (Level 1) */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0, flex: 1 }}>
                    {currentDetail ? (
                      <motion.button
                        key="back-btn"
                        type="button"
                        initial={{ opacity: 0, x: -8 }}
                        animate={{ opacity: 1, x: 0 }}
                        transition={SPRING_SNAPPY}
                        className="glass-pill-btn"
                        onClick={pluginCtx.popDetail}
                        style={{ padding: '0 10px 0 6px', flexShrink: 0 }}
                      >
                        <ChevronLeft size={14} />
                        <span>返回</span>
                      </motion.button>
                    ) : (
                      <div
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 2,
                          padding: 3,
                          borderRadius: 999,
                          background: 'var(--glass-card-bg)',
                          border: '1px solid var(--glass-card-border)',
                        }}
                      >
                        {plugins.map((p) => {
                          const active = p.id === activePlugin.id;
                          const badge = p.getBadgeDot?.();
                          return (
                            <button
                              key={p.id}
                              type="button"
                              onClick={() => pluginCtx.setActivePlugin(p.id)}
                              style={{
                                position: 'relative',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 4,
                                height: 24,
                                padding: '0 8px',
                                borderRadius: 999,
                                border: 'none',
                                background: 'transparent',
                                color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                                fontSize: 11.5,
                                fontWeight: active ? 600 : 500,
                                whiteSpace: 'nowrap',
                                cursor: 'pointer',
                                transition: 'color 0.16s ease',
                              }}
                            >
                              {active && (
                                <motion.span
                                  layoutId="island-plugin-tab-pill"
                                  transition={SPRING_SNAPPY}
                                  style={{
                                    position: 'absolute',
                                    inset: 0,
                                    borderRadius: 999,
                                    background: 'var(--accent-pill-bg)',
                                    border: '1px solid rgba(255, 255, 255, 0.3)',
                                    boxShadow:
                                      'inset 0 1px 0 rgba(255, 255, 255, 0.48), 0 2px 8px rgba(0, 0, 0, 0.16)',
                                    zIndex: 0,
                                  }}
                                />
                              )}
                              <span style={{ position: 'relative', zIndex: 1, display: 'flex' }}>
                                {p.icon({ size: 12.5 })}
                              </span>
                              <span style={{ position: 'relative', zIndex: 1 }}>{p.shortName}</span>
                              {badge && (
                                <span
                                  className={badge.pulse ? 'pulse-dot' : undefined}
                                  style={{
                                    position: 'relative',
                                    zIndex: 1,
                                    width: 5,
                                    height: 5,
                                    borderRadius: 999,
                                    background: badge.color,
                                  }}
                                />
                              )}
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {currentDetail && (
                      <div style={{ minWidth: 0, marginLeft: 4 }}>
                        <div
                          style={{
                            fontSize: 13.5,
                            fontWeight: 600,
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                          }}
                        >
                          {currentDetail.title}
                        </div>
                        {currentDetail.subtitle && (
                          <div
                            style={{
                              fontSize: 10.5,
                              color: 'var(--text-muted)',
                              whiteSpace: 'nowrap',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                            }}
                          >
                            {currentDetail.subtitle}
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Right: Pin, Settings, Collapse */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexShrink: 0 }}>
                    <button
                      type="button"
                      className="glass-icon-btn"
                      data-active={isPinned}
                      title={isPinned ? '已锁定展开（点击取消）' : '锁定展开（点击外部不收起）'}
                      onClick={pluginCtx.togglePin}
                    >
                      {isPinned ? <Pin size={13} /> : <PinOff size={13} />}
                    </button>
                    <button
                      type="button"
                      className="glass-icon-btn"
                      title="设置与液态玻璃材质"
                      onClick={openFrameworkSettings}
                    >
                      <Settings size={13} />
                    </button>
                    <button
                      type="button"
                      className="glass-icon-btn"
                      title="收起灵动岛 (Esc)"
                      onClick={pluginCtx.collapse}
                    >
                      <ChevronUp
                        size={15}
                        style={{
                          transform: placement === 'bottom' ? 'rotate(180deg)' : 'none',
                          transition: 'transform 0.2s ease',
                        }}
                      />
                    </button>
                  </div>
                </div>

                {/* Expanded Main Content Body */}
                <div
                  className="glass-scroll"
                  style={{
                    maxHeight: 468,
                    padding: '12px 15px 12px',
                    position: 'relative',
                  }}
                >
                  <AnimatePresence mode="wait" initial={false} custom={navDirection}>
                    {currentDetail && activePlugin.renderDetail ? (
                      <motion.div
                        key={`detail-${currentDetail.id}`}
                        custom={navDirection}
                        initial={{ opacity: 0, x: navDirection * 18 }}
                        animate={{ opacity: 1, x: 0, transition: SPRING_DRILLDOWN }}
                        exit={{ opacity: 0, x: navDirection * -12, transition: { duration: 0.08 } }}
                      >
                        {activePlugin.renderDetail(currentDetail, pluginCtx)}
                      </motion.div>
                    ) : (
                      <motion.div
                        key={`expanded-${activePlugin.id}`}
                        custom={navDirection}
                        initial={{ opacity: 0, x: navDirection * 14 }}
                        animate={{ opacity: 1, x: 0, transition: SPRING_DRILLDOWN }}
                        exit={{ opacity: 0, x: navDirection * -10, transition: { duration: 0.08 } }}
                      >
                        {activePlugin.renderExpanded(pluginCtx)}
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>

                {/* Unified System Taskbar Footer Strip inside the Same Island */}
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                    padding: '8px 14px 10px',
                    borderTop: '1px solid var(--divider)',
                    background: 'rgba(0, 0, 0, 0.08)',
                    fontSize: 11,
                    color: 'var(--text-secondary)',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                    {/* Quick Clock -> Calendar */}
                    <button
                      type="button"
                      onClick={() => {
                        pluginCtx.setActivePlugin('desktop-hub');
                        pluginCtx.pushDetail({ id: 'calendar', title: '交互式日历与时钟' });
                      }}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 4,
                        background: 'transparent',
                        border: 'none',
                        padding: 0,
                        color: 'var(--text-primary)',
                        fontWeight: 600,
                        fontSize: 11.5,
                        cursor: 'pointer',
                        flexShrink: 0,
                      }}
                      title="打开日历与时钟"
                    >
                      <span className="tabular-nums">{formatHHMM(now)}</span>
                    </button>

                    {/* Quick Weather Jump */}
                    <button
                      type="button"
                      onClick={() => pluginCtx.setActivePlugin('weather')}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 4,
                        background: 'transparent',
                        border: 'none',
                        padding: 0,
                        color: 'var(--text-secondary)',
                        fontSize: 11,
                        cursor: 'pointer',
                        flexShrink: 0,
                      }}
                      title="查看实时天气"
                    >
                      <CloudSun size={12} color="#38bdf8" />
                      <span className="tabular-nums">{activeCity.name} {tempRounded}°</span>
                    </button>

                    {/* Live Lyric Ticker when Playing */}
                    {lyricsSnap.isPlaying && activePlugin.id !== 'lyrics' && (
                      <button
                        type="button"
                        onClick={() => pluginCtx.setActivePlugin('lyrics')}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4,
                          background: 'transparent',
                          border: 'none',
                          padding: 0,
                          color: lyricsSnap.accentColor,
                          fontSize: 11,
                          cursor: 'pointer',
                          minWidth: 0,
                          overflow: 'hidden',
                        }}
                        title="查看实时歌词"
                      >
                        <Music2 size={11.5} style={{ flexShrink: 0 }} />
                        <span
                          style={{
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            maxWidth: 130,
                          }}
                        >
                          {activeLyricText}
                        </span>
                      </button>
                    )}
                  </div>

                  {/* Right: System Tray Mini-Stats + Native Taskbar Status + Show Desktop */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
                    <button
                      type="button"
                      onClick={() => pluginCtx.setActivePlugin('desktop-hub')}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6,
                        background: 'transparent',
                        border: 'none',
                        padding: 0,
                        color: 'var(--text-secondary)',
                        fontSize: 11,
                        cursor: 'pointer',
                      }}
                      title="打开桌面控制中心"
                    >
                      <span className="tabular-nums">CPU {stats.cpuPercent}%</span>
                      {stats.isMuted ? <VolumeX size={12} color="#f87171" /> : <Volume2 size={12} />}
                      {stats.isCharging ? (
                        <BatteryCharging size={12.5} color="#34d399" />
                      ) : (
                        <BatteryFull size={12.5} />
                      )}
                      {stats.batteryPercent !== null && (
                        <span className="tabular-nums">{stats.batteryPercent}%</span>
                      )}
                      {nativeTaskbarHidden && (
                        <span
                          style={{
                            fontSize: 10,
                            padding: '1px 6px',
                            borderRadius: 999,
                            background: 'rgba(52, 211, 153, 0.18)',
                            color: '#34d399',
                            fontWeight: 600,
                          }}
                        >
                          已接管
                        </span>
                      )}
                    </button>
                    <button
                      type="button"
                      className="glass-icon-btn"
                      style={{ width: 22, height: 22 }}
                      title="显示桌面 (Win+D)"
                      onClick={() => void desktopBridge.showDesktop()}
                    >
                      <Monitor size={11.5} />
                    </button>
                  </div>
                </div>
              </motion.div>
            )}

            {/* Z-LAYER 30: Internal Modal Sheet Drawer */}
            <AnimatePresence>
              {mode === 'expanded' && activeSheet && (
                <motion.div
                  key={activeSheet.id}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.16 }}
                  style={{
                    position: 'absolute',
                    inset: 0,
                    zIndex: 30,
                    background: 'var(--scrim)',
                    display: 'flex',
                    flexDirection: 'column',
                    padding: 10,
                  }}
                  onClick={(e) => {
                    if (e.target === e.currentTarget) pluginCtx.closeSheet();
                  }}
                >
                  <motion.div
                    initial={{
                      opacity: 0,
                      y: placement === 'bottom' ? 22 : -22,
                      scale: 0.97,
                    }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{
                      opacity: 0,
                      y: placement === 'bottom' ? 16 : -16,
                      scale: 0.97,
                    }}
                    transition={SPRING_SHEET}
                    style={{
                      flex: 1,
                      minHeight: 0,
                      display: 'flex',
                      transformOrigin: placement === 'bottom' ? 'center bottom' : 'center top',
                    }}
                  >
                    <LiquidGlassSurface
                      elevated
                      enableRefraction={false}
                      style={{
                        width: '100%',
                        height: '100%',
                        borderRadius: 22,
                        display: 'flex',
                        flexDirection: 'column',
                        overflow: 'hidden',
                      }}
                    >
                      <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            padding: '12px 14px 10px',
                            borderBottom: '1px solid var(--divider)',
                            flexShrink: 0,
                          }}
                        >
                          <div>
                            <div style={{ fontSize: 13.5, fontWeight: 600 }}>{activeSheet.title}</div>
                            {activeSheet.subtitle && (
                              <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 1 }}>
                                {activeSheet.subtitle}
                              </div>
                            )}
                          </div>
                          <button
                            type="button"
                            className="glass-icon-btn"
                            title="关闭面板 (Esc)"
                            onClick={pluginCtx.closeSheet}
                          >
                            <X size={14} />
                          </button>
                        </div>

                        <div
                          className="glass-scroll"
                          style={{
                            flex: 1,
                            minHeight: 0,
                            padding: '12px 14px 14px',
                          }}
                        >
                          {activeSheet.render(pluginCtx.closeSheet)}
                        </div>
                      </div>
                    </LiquidGlassSurface>
                  </motion.div>
                </motion.div>
              )}
            </AnimatePresence>
          </LiquidGlassSurface>
        </motion.div>

        {/* Apple Signature Split Satellite Pill — buds cleanly out of the main island like liquid mercury */}
        <AnimatePresence>
          {showSatellite && primaryActivity && (
            <motion.button
              key={`satellite-${primaryActivity.id}`}
              type="button"
              data-island-interactive="true"
              title={`实时活动：${primaryActivity.title} (${primaryActivity.statusText}) — 点击查看`}
              initial={{ opacity: 0, scale: 0.55, x: -28 }}
              animate={{ opacity: 1, scale: 1, x: 0 }}
              exit={{ opacity: 0, scale: 0.55, x: -24 }}
              whileHover={{ scale: 1.1 }}
              whileTap={{ scaleX: 1.08, scaleY: 0.88 }}
              transition={SPRING_SATELLITE_BUD}
              onClick={() => {
                pluginCtx.setActivePlugin('live-activities');
                pluginCtx.expand();
              }}
              style={{
                width: 44,
                height: 44,
                padding: 0,
                border: 'none',
                borderRadius: 999,
                background: 'transparent',
                cursor: 'pointer',
                pointerEvents: 'auto',
                flexShrink: 0,
                alignSelf: 'center',
              }}
            >
              <LiquidGlassSurface
                elevated
                enableRefraction={false}
                accentColor={primaryActivity.accentColor}
                style={{
                  width: '100%',
                  height: '100%',
                  borderRadius: 999,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <div
                  style={{
                    width: '100%',
                    height: '100%',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    position: 'relative',
                  }}
                >
                  <ActivityProgressRing
                    percent={primaryActivity.progress}
                    color={primaryActivity.accentColor}
                    size={mode === 'peek' ? 32 : 28}
                    strokeWidth={2.5}
                    paused={primaryActivity.paused}
                  />
                  <span
                    style={{
                      position: 'absolute',
                      display: 'flex',
                      color: primaryActivity.accentColor,
                    }}
                  >
                    <ActivityKindIcon kind={primaryActivity.kind} size={mode === 'peek' ? 13 : 11.5} />
                  </span>
                </div>
              </LiquidGlassSurface>
            </motion.button>
          )}
        </AnimatePresence>
      </div>

      {/* macOS-Style Floating Glass Tooltip Below/Above Hovered Pinned App Icon */}
      <AnimatePresence>
        {mode !== 'expanded' && hoveredAppId && (() => {
          const hoveredApp = pinnedApps.find((a) => a.id === hoveredAppId);
          if (!hoveredApp) return null;
          const isRunning = Boolean(pinnedAppsStore.findRunningWindow(hoveredApp, runningWindows));
          return (
            <motion.div
              key={hoveredApp.id}
              initial={{ opacity: 0, y: placement === 'bottom' ? 6 : -6, scale: 0.94 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: placement === 'bottom' ? 4 : -4, scale: 0.96 }}
              transition={{ duration: 0.14 }}
              style={{
                position: 'fixed',
                ...(placement === 'bottom' ? { bottom: 62 } : { top: 60 }),
                left: '50%',
                transform: 'translateX(-50%)',
                zIndex: 18,
                pointerEvents: 'none',
                padding: '4px 10px',
                borderRadius: 999,
                background: 'rgba(18, 18, 22, 0.84)',
                border: '1px solid rgba(255, 255, 255, 0.22)',
                boxShadow: '0 8px 20px -4px rgba(0, 0, 0, 0.45)',
                color: 'rgba(255, 255, 255, 0.96)',
                fontSize: 11.5,
                fontWeight: 600,
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                whiteSpace: 'nowrap',
              }}
            >
              {isRunning && (
                <span
                  style={{
                    width: 5.5,
                    height: 5.5,
                    borderRadius: 999,
                    background: '#34d399',
                    boxShadow: '0 0 6px rgba(52, 211, 153, 0.85)',
                  }}
                />
              )}
              <span>{hoveredApp.name}</span>
              <span style={{ fontSize: 10, color: 'rgba(220, 220, 228, 0.62)', fontWeight: 400 }}>
                {isRunning ? '点击聚焦' : '点击启动'}
              </span>
            </motion.div>
          );
        })()}
      </AnimatePresence>
    </>
  );
};
