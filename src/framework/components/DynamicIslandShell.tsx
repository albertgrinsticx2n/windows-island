import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowDownToLine,
  ArrowUpToLine,
  BatteryCharging,
  BatteryFull,
  Camera,
  ChevronLeft,
  ChevronUp,
  CloudSun,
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
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { desktopBridge } from '../bridge/desktopBridge';
import { useIsland } from '../IslandProvider';
import { useLiveActivities } from '../LiveActivityBus';
import { desktopBackdropStore, useDesktopOpticalBackdrop } from '../optical/desktopBackdropStore';
import { usePinnedDockApps } from '../dock/pinnedAppsStore';
import { PinnedAppPickerSheet } from '../dock/PinnedAppPickerSheet';
import { TopIslandDockRow, type HoveredDockTip } from '../dock/MacLiquidDock';
import {
  SPRING_CONTENT_BLUR,
  SPRING_DRILLDOWN,
  SPRING_ISLAND_COLLAPSE,
  SPRING_ISLAND_EXPAND,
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
  { id: 'obsidian', label: '曜石液晶', desc: '实时曲率折射 + 烟熏高对比通透液态玻璃' },
  { id: 'crystal', label: '液态水滴', desc: 'macOS Tahoe / iOS 26 极透无色水滴折射' },
  { id: 'aurora', label: '棱镜极光', desc: '增强 R/G/B 棱镜色散边缘折射玻璃' },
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
    cyclePlugin,
    handleBackdropClick,
  } = useIsland();

  const { primaryActivity } = useLiveActivities();
  const { now, stats, nativeTaskbarHidden, store: desktopStore } = useDesktopSystem();
  const { activeCity, weather } = useWeatherStore();
  const lyricsSnap = useLyricsStore();
  const opticalBackdrop = useDesktopOpticalBackdrop();
  const pinnedApps = usePinnedDockApps();

  // Fetch running window state ONCE on boot (ZERO continuous background polling while idle!)
  useEffect(() => {
    if (!desktopBridge.isElectron) return;
    const t0 = window.setTimeout(() => void desktopStore.pollAll(), 1200);
    return () => window.clearTimeout(t0);
  }, [desktopStore]);

  // Adapt real-time desktop capture FPS: 8fps idle (~0.1% CPU), 14fps when pinned expanded
  useEffect(() => {
    if (!desktopBridge.isElectron) return;
    desktopBackdropStore.setInteractiveFps(mode === 'expanded' && isPinned);
  }, [mode, isPinned]);

  // Keep ONE rock-steady pre-allocated HWND across Dock <-> Expanded Hub!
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
  const [expandedHeight, setExpandedHeight] = useState<number>(430);
  const [hoveredDockTip, setHoveredDockTip] = useState<HoveredDockTip | null>(null);

  useEffect(() => {
    if (mode === 'expanded') {
      setHoveredDockTip(null);
    }
  }, [mode]);

  const currentDetail = detailStack.length > 0 ? detailStack[detailStack.length - 1] : null;

  useLayoutEffect(() => {
    if (mode !== 'expanded') return;
    const node = contentRef.current;
    if (!node) return;

    const updateHeight = () => {
      const measured = Math.ceil(
        Math.max(node.getBoundingClientRect().height, node.scrollHeight)
      );
      if (measured > 0) {
        const usableViewportH = desktopBridge.isElectron
          ? Math.max(window.innerHeight, 580)
          : window.innerHeight;
        const maxH = Math.max(280, Math.min(542, usableViewportH - 36));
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

  if (!activePlugin) return null;

  const maxCollapsedW = showSatellite ? 736 : 788;
  const restingBarW = Math.min(maxCollapsedW, Math.max(464, 412 + pinnedApps.length * 33));
  const expandedW = Math.max(activePlugin.expandedWidth ?? 568, 600);
  const targetExpandedH = activeSheet ? Math.max(expandedHeight, 448) : expandedHeight;
  const targetW = mode === 'expanded' ? expandedW : restingBarW;
  const targetH = mode === 'expanded' ? targetExpandedH : 46;
  const targetRadius = mode === 'expanded' ? 28 : 23;

  const openPinnedAppPicker = () => {
    pluginCtx.openSheet({
      id: 'pinned-app-picker',
      title: '管理顶部岛快捷软件',
      subtitle: '固定常用软件到顶部灵动岛 Dock 区，左键一键启动 / 切换窗口',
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

      {/* Per-icon floating tooltip rendered OUTSIDE the overflow:hidden morphing capsule */}
      <AnimatePresence>
        {mode !== 'expanded' && hoveredDockTip && (
          <motion.div
            key={hoveredDockTip.id}
            initial={{ opacity: 0, y: placement === 'bottom' ? 5 : -5, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: placement === 'bottom' ? 3 : -3, scale: 0.96 }}
            transition={{ duration: 0.12 }}
            style={{
              position: 'fixed',
              left: hoveredDockTip.centerX,
              ...(placement === 'bottom' ? { bottom: 62 } : { top: 62 }),
              transform: 'translateX(-50%)',
              zIndex: 25,
              pointerEvents: 'none',
              padding: '4px 10px',
              borderRadius: 9,
              background: 'rgba(16, 18, 22, 0.90)',
              border: '1px solid rgba(255, 255, 255, 0.22)',
              boxShadow: '0 6px 16px -4px rgba(0, 0, 0, 0.48)',
              color: 'rgba(255, 255, 255, 0.97)',
              fontSize: 11.5,
              fontWeight: 600,
              whiteSpace: 'nowrap',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
            }}
          >
            {hoveredDockTip.running && (
              <span
                style={{
                  width: 5,
                  height: 5,
                  borderRadius: 999,
                  background: '#34d399',
                }}
              />
            )}
            <span>{hoveredDockTip.label}</span>
            {hoveredDockTip.sub && (
              <span style={{ fontSize: 10, color: 'rgba(220, 224, 232, 0.65)', fontWeight: 400 }}>
                {hoveredDockTip.sub}
              </span>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Z-LAYER 10: ONE SINGLE CONTINUOUS MORPHING LIQUID GLASS DYNAMIC ISLAND (Compact+Dock <-> Expanded Hub) */}
      <div
        style={{
          position: 'fixed',
          ...(placement === 'bottom' ? { bottom: 10 } : { top: 10 }),
          left: '50%',
          transform: 'translateX(-50%)',
          zIndex: 12,
          display: 'flex',
          flexDirection: 'row',
          alignItems: placement === 'bottom' ? 'flex-end' : 'flex-start',
          gap: 10,
          pointerEvents: 'none',
        }}
      >
        <motion.div
          data-island-interactive="true"
          animate={{
            width: targetW,
            height: targetH,
            borderRadius: targetRadius,
          }}
          transition={mode === 'expanded' ? SPRING_ISLAND_EXPAND : SPRING_ISLAND_COLLAPSE}
          onContextMenu={handleOpenContextMenu}
          onWheel={(e) => {
            if (mode !== 'expanded') {
              e.preventDefault();
              cyclePlugin(e.deltaY > 0 ? 1 : -1);
            }
          }}
          style={{
            position: 'relative',
            pointerEvents: 'auto',
            overflow: 'hidden',
            transformOrigin: placement === 'bottom' ? 'center bottom' : 'center top',
            willChange: 'width, height, border-radius',
            flexShrink: 0,
          }}
        >
          <LiquidGlassSurface
            elevated={mode === 'expanded'}
            bevelWidth={mode === 'expanded' ? 25 : 21}
            frostRadius={mode === 'expanded' ? 4.4 : 1.6}
            accentColor={activePlugin.accentColor}
            morphKey={`${mode}-${activePlugin.id}-${currentDetail?.id ?? ''}`}
            style={{
              width: '100%',
              height: '100%',
              borderRadius: 'inherit',
              overflow: 'hidden',
            }}
          >
            {mode !== 'expanded' ? (
              <motion.div
                key="compact-dock-shell"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: 0.14 }}
                style={{ width: '100%', height: 46 }}
              >
                <TopIslandDockRow
                  placement={placement}
                  activePlugin={activePlugin}
                  pluginCtx={pluginCtx}
                  onOpenPinnedPicker={openPinnedAppPicker}
                  onHoverTip={setHoveredDockTip}
                />
              </motion.div>
            ) : (
              <motion.div
                key="expanded-hub-shell"
                ref={contentRef}
                initial={{ opacity: 0, y: placement === 'bottom' ? 10 : -10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={SPRING_CONTENT_BLUR}
                style={{
                  width: expandedW,
                  display: 'flex',
                  flexDirection: 'column',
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
                    maxHeight: 452,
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
                          y: placement === 'bottom' ? 20 : -20,
                          scale: 0.97,
                        }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{
                          opacity: 0,
                          y: placement === 'bottom' ? 14 : -14,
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

        {/* Apple Signature Detached Live Activity Satellite Pill budding beside the unified capsule */}
        <AnimatePresence>
          {showSatellite && primaryActivity && (
            <motion.button
              key={`satellite-${primaryActivity.id}`}
              type="button"
              data-island-interactive="true"
              title={`实时活动：${primaryActivity.title} (${primaryActivity.statusText}) — 点击查看`}
              initial={{ opacity: 0, scale: 0.55, x: -24 }}
              animate={{ opacity: 1, scale: 1, x: 0 }}
              exit={{ opacity: 0, scale: 0.55, x: -20 }}
              whileHover={{ scale: 1.1, y: placement === 'bottom' ? -3 : 3 }}
              whileTap={{ scale: 0.92 }}
              transition={SPRING_SATELLITE_BUD}
              onClick={() => {
                pluginCtx.setActivePlugin('live-activities');
                pluginCtx.expand();
              }}
              style={{
                width: 46,
                height: 46,
                padding: 0,
                border: 'none',
                borderRadius: 999,
                background: 'transparent',
                cursor: 'pointer',
                pointerEvents: 'auto',
                flexShrink: 0,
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
                    size={30}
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
                    <ActivityKindIcon kind={primaryActivity.kind} size={13} />
                  </span>
                </div>
              </LiquidGlassSurface>
            </motion.button>
          )}
        </AnimatePresence>
      </div>
    </>
  );
};
