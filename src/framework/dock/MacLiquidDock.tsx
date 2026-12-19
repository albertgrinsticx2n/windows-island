import React, { useRef, useState } from 'react';
import {
  motion,
  useMotionValue,
  useSpring,
  useTransform,
  type MotionValue,
} from 'framer-motion';
import {
  ArrowLeft,
  ArrowRight,
  CloudSun,
  ExternalLink,
  FolderOpen,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { desktopBridge } from '../bridge/desktopBridge';
import type {
  IslandPlugin,
  IslandPluginContext,
  PinnedDockApp,
  RunningWindowInfo,
  TaskbarDockPosition,
} from '../types';
import { useDesktopSystem } from '../../plugins/desktop-hub';
import { useWeatherStore } from '../../plugins/weather';
import { AppIconTile } from './PinnedAppPickerSheet';
import { pinnedAppsStore, usePinnedDockApps } from './pinnedAppsStore';

const BASE_ICON_PX = 42;
const MAX_ICON_PX = 50;
const MAG_RADIUS_PX = 104;

export interface HoveredDockTip {
  id: string;
  label: string;
  sub?: string;
  running?: boolean;
  centerX: number;
}

/**
 * Compact macOS-style Dock icon slot embedded directly inside the unified Top Dynamic Island.
 * Uses pure GPU MotionValues (28px -> 35px parabolic magnification, 0 React renders on sweep)
 * tuned to stay cleanly inside the 46px unified morphing capsule with zero clipping.
 */
const CompactDockSlot: React.FC<{
  mouseX: MotionValue<number>;
  placement: TaskbarDockPosition;
  bouncing?: boolean;
  runningState?: 'none' | 'running' | 'active';
  tipId: string;
  tipLabel: string;
  tipSub?: string;
  onHoverTip: (tip: HoveredDockTip | null) => void;
  onClick: (e: React.MouseEvent<HTMLButtonElement>) => void;
  onContextMenu?: (e: React.MouseEvent<HTMLButtonElement>) => void;
  children: React.ReactNode;
}> = ({
  mouseX,
  placement,
  bouncing = false,
  runningState = 'none',
  tipId,
  tipLabel,
  tipSub,
  onHoverTip,
  onClick,
  onContextMenu,
  children,
}) => {
  const ref = useRef<HTMLButtonElement | null>(null);

  const distance = useTransform(mouseX, (val) => {
    const el = ref.current;
    if (!el || !Number.isFinite(val)) return 9999;
    const rect = el.getBoundingClientRect();
    return val - (rect.left + rect.width / 2);
  });

  const rawSize = useTransform(
    distance,
    [-MAG_RADIUS_PX, -MAG_RADIUS_PX * 0.5, 0, MAG_RADIUS_PX * 0.5, MAG_RADIUS_PX],
    [BASE_ICON_PX, 46, MAX_ICON_PX, 46, BASE_ICON_PX]
  );
  const rawLift = useTransform(
    distance,
    [-MAG_RADIUS_PX, -MAG_RADIUS_PX * 0.5, 0, MAG_RADIUS_PX * 0.5, MAG_RADIUS_PX],
    placement === 'bottom' ? [0, -0.8, -1.6, -0.8, 0] : [0, 0.8, 1.6, 0.8, 0]
  );

  const size = useSpring(rawSize, { mass: 0.14, stiffness: 380, damping: 25 });
  const liftY = useSpring(rawLift, { mass: 0.14, stiffness: 380, damping: 25 });

  return (
    <motion.button
      ref={ref}
      type="button"
      onClick={onClick}
      onContextMenu={onContextMenu}
      onMouseEnter={() => {
        const el = ref.current;
        if (!el) return;
        const r = el.getBoundingClientRect();
        onHoverTip({
          id: tipId,
          label: tipLabel,
          sub: tipSub,
          running: runningState !== 'none',
          centerX: r.left + r.width / 2,
        });
      }}
      onMouseLeave={() => onHoverTip(null)}
      animate={
        bouncing
          ? {
              scale: [1, 1.14, 0.94, 1.05, 1],
            }
          : { scale: 1 }
      }
      whileTap={{ scale: 0.88 }}
      transition={{ duration: 0.34, ease: [0.22, 1, 0.36, 1] }}
      style={{
        position: 'relative',
        width: size,
        height: size,
        y: liftY,
        padding: 0,
        border: 'none',
        background: 'transparent',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        cursor: 'pointer',
        flexShrink: 0,
        alignSelf: 'center',
        willChange: 'width, height, transform',
      }}
    >
      <div
        style={{
          width: '100%',
          height: '100%',
          borderRadius: 11,
          background: 'rgba(255, 255, 255, 0.12)',
          border: '1px solid rgba(255, 255, 255, 0.24)',
          boxShadow: 'inset 0 1px 0 rgba(255, 255, 255, 0.34), 0 2px 6px rgba(0, 0, 0, 0.18)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          overflow: 'hidden',
        }}
      >
        {children}
      </div>

      {runningState !== 'none' && (
        <span
          style={{
            position: 'absolute',
            bottom: -5,
            left: '50%',
            transform: 'translateX(-50%)',
            width: runningState === 'active' ? 11 : 5,
            height: 3,
            borderRadius: 999,
            background: runningState === 'active' ? '#38bdf8' : 'rgba(255, 255, 255, 0.88)',
            boxShadow: runningState === 'active' ? '0 0 6px rgba(56, 189, 248, 0.92)' : 'none',
            pointerEvents: 'none',
          }}
        />
      )}
    </motion.button>
  );
};

/**
 * Inner resting bar rendered INSIDE the ONE unified morphing Dynamic Island capsule.
 * Combines:
 *  - Zone 1: Live glanceable module telemetry (AI Quota / Weather / Lyrics / Live Activity)
 *  - Zone 2: Compact parabolic-magnification Quick-Launch Software Dock + "+" pin button
 *  - Zone 3: Quick Search + Weather + Clock
 */
export const TopIslandDockRow: React.FC<{
  placement: TaskbarDockPosition;
  activePlugin: IslandPlugin;
  pluginCtx: IslandPluginContext;
  onOpenPinnedPicker: () => void;
  onHoverTip: (tip: HoveredDockTip | null) => void;
}> = ({
  placement,
  activePlugin,
  pluginCtx,
  onOpenPinnedPicker,
  onHoverTip,
}) => {
  const dockMouseX = useMotionValue(Infinity);
  const pinnedApps = usePinnedDockApps();
  const { windows: runningWindows, now, store: desktopStore } = useDesktopSystem();
  const { weather } = useWeatherStore();

  const [bouncingId, setBouncingId] = useState<string | null>(null);

  const triggerBounce = (id: string) => {
    setBouncingId(id);
    window.setTimeout(() => {
      setBouncingId((curr) => (curr === id ? null : curr));
    }, 380);
  };

  const clockText = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const tempRounded = Math.round(weather.current.temp);

  const openPinnedContextMenu = (
    e: React.MouseEvent<HTMLButtonElement>,
    app: PinnedDockApp,
    idx: number,
    runningWin: RunningWindowInfo | null
  ) => {
    e.preventDefault();
    e.stopPropagation();
    const anchorEl = e.currentTarget;
    pluginCtx.openContextMenu({
      x: e.clientX,
      y: e.clientY,
      anchor: placement === 'bottom' ? 'pill-bottom' : 'pill-top',
      items: [
        {
          id: 'dock-open',
          label: runningWin
            ? runningWin.isActive && !runningWin.isMinimized
              ? `最小化 ${app.name}`
              : `切换至 ${app.name}`
            : `启动 ${app.name}`,
          icon: <ExternalLink size={13} color="#38bdf8" />,
          onSelect: () => {
            void pinnedAppsStore.activateOrLaunch(app, runningWindows, anchorEl).then(() => {
              window.setTimeout(() => void desktopStore.pollAll(), 650);
            });
          },
        },
        ...(runningWin
          ? [
              {
                id: 'dock-new-win',
                label: '新开一个窗口',
                icon: <Plus size={13} />,
                onSelect: () => {
                  void pinnedAppsStore.launchAppDirect(app, anchorEl).then(() => {
                    window.setTimeout(() => void desktopStore.pollAll(), 900);
                  });
                },
              },
            ]
          : []),
        ...(/^[a-zA-Z]:\\/.test(app.path)
          ? [
              {
                id: 'dock-reveal',
                label: '打开所在文件夹',
                icon: <FolderOpen size={13} />,
                onSelect: () => void desktopBridge.revealSearchItem(app.path),
              },
            ]
          : []),
        {
          id: 'dock-left',
          label: '向左移动',
          icon: <ArrowLeft size={13} />,
          disabled: idx === 0,
          dividerBefore: true,
          onSelect: () => void pinnedAppsStore.moveApp(app.id, -1),
        },
        {
          id: 'dock-right',
          label: '向右移动',
          icon: <ArrowRight size={13} />,
          disabled: idx === pinnedApps.length - 1,
          onSelect: () => void pinnedAppsStore.moveApp(app.id, 1),
        },
        {
          id: 'dock-unpin',
          label: '取消固定',
          icon: <Trash2 size={13} />,
          danger: true,
          onSelect: () => {
            void pinnedAppsStore.unpinApp(app.id);
            pluginCtx.pushToast({ title: `已取消固定 ${app.name}`, accentColor: '#94a3b8' });
          },
        },
        {
          id: 'dock-picker',
          label: '添加 / 管理快捷软件...',
          icon: <Plus size={13} color="#34d399" />,
          dividerBefore: true,
          onSelect: onOpenPinnedPicker,
        },
      ],
    });
  };

  return (
    <div
      style={{
        width: '100%',
        height: 60,
        padding: '0 14px 0 16px',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 11,
      }}
    >
      {/* Zone 1: Original Glanceable Live Module Telemetry (click to bloom downward into full Island) */}
      <div
        role="button"
        tabIndex={0}
        aria-label={`展开 ${activePlugin.name}`}
        title="点击展开灵动岛 · 滚轮切换模块"
        onClick={() => pluginCtx.expand()}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            pluginCtx.expand();
          }
        }}
        style={{
          flex: '1 1 210px',
          minWidth: 180,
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

      {/* Zone 2: Integrated Ergonomic macOS-Style Quick-Launch Software Dock Strip */}
      <div
        onPointerMove={(e) => dockMouseX.set(e.clientX)}
        onPointerLeave={() => {
          dockMouseX.set(Infinity);
          onHoverTip(null);
        }}
        onClick={(e) => e.stopPropagation()}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 7,
          paddingLeft: 12,
          paddingRight: 12,
          borderLeft: '1px solid var(--divider)',
          borderRight: '1px solid var(--divider)',
          height: 44,
          flexShrink: 0,
        }}
      >
        {pinnedApps.map((app, idx) => {
          const runningWin = pinnedAppsStore.findRunningWindow(app, runningWindows);
          const runState: 'none' | 'running' | 'active' = runningWin
            ? runningWin.isActive && !runningWin.isMinimized
              ? 'active'
              : 'running'
            : 'none';
          return (
            <CompactDockSlot
              key={app.id}
              mouseX={dockMouseX}
              placement={placement}
              bouncing={bouncingId === app.id}
              runningState={runState}
              tipId={app.id}
              tipLabel={app.name}
              tipSub={runState === 'active' ? '运行中' : runState === 'running' ? '点击切换' : '点击启动'}
              onHoverTip={onHoverTip}
              onClick={async (e) => {
                e.stopPropagation();
                const btnEl = e.currentTarget;
                triggerBounce(app.id);
                const outcome = await pinnedAppsStore.activateOrLaunch(app, runningWindows, btnEl);
                if (outcome === 'failed') {
                  pluginCtx.pushToast({
                    title: `无法启动 ${app.name}`,
                    subtitle: '请右键取消固定后重新添加',
                    accentColor: '#f87171',
                  });
                } else {
                  window.setTimeout(() => void desktopStore.pollAll(), 700);
                }
              }}
              onContextMenu={(e) => openPinnedContextMenu(e, app, idx, runningWin)}
            >
              <AppIconTile name={app.name} iconDataUrl={app.iconDataUrl} size={28} />
            </CompactDockSlot>
          );
        })}

        {/* "+" Quick Pin App Button */}
        <motion.button
          type="button"
          aria-label="添加快捷软件到灵动岛"
          whileHover={{ scale: 1.1 }}
          whileTap={{ scale: 0.9 }}
          onMouseEnter={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            onHoverTip({
              id: 'dock-add',
              label: '添加快捷软件',
              centerX: r.left + r.width / 2,
            });
          }}
          onMouseLeave={() => onHoverTip(null)}
          onClick={(e) => {
            e.stopPropagation();
            onOpenPinnedPicker();
          }}
          style={{
            width: 36,
            height: 36,
            padding: 0,
            borderRadius: 11,
            border: '1px dashed rgba(255, 255, 255, 0.34)',
            background: 'rgba(255, 255, 255, 0.09)',
            color: 'var(--text-secondary)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'pointer',
            flexShrink: 0,
            marginLeft: 1,
          }}
        >
          <Plus size={16} />
        </motion.button>
      </div>

      {/* Zone 3: Quick Search + Weather + Clock Glance Wing */}
      <div
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 8,
          flexShrink: 0,
        }}
      >
        <button
          type="button"
          className="glass-icon-btn"
          style={{ width: 34, height: 34 }}
          title="聚合搜索软件 / 文件夹 / 文件 (Alt+Space)"
          onClick={(e) => {
            e.stopPropagation();
            pluginCtx.setActivePlugin('spotlight-search');
            pluginCtx.expand();
          }}
        >
          <Search size={15} />
        </button>

        <button
          type="button"
          title="点击展开灵动岛详情"
          onClick={() => pluginCtx.expand()}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 7,
            background: 'transparent',
            border: 'none',
            padding: '5px 5px',
            borderRadius: 11,
            color: 'var(--text-primary)',
            cursor: 'pointer',
          }}
        >
          {activePlugin.id !== 'weather' && (
            <span
              className="tabular-nums"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
                fontSize: 13,
                fontWeight: 600,
                color: 'var(--text-secondary)',
              }}
            >
              <CloudSun size={14.5} color="#38bdf8" />
              <span>{tempRounded}°</span>
            </span>
          )}
          <span
            className="tabular-nums"
            style={{
              fontSize: 14,
              fontWeight: 700,
              letterSpacing: '-0.01em',
              color: 'var(--text-primary)',
            }}
          >
            {clockText}
          </span>
        </button>
      </div>
    </div>
  );
};
