import React, { useRef, useState } from 'react';
import {
  AnimatePresence,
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
import { LiquidGlassSurface } from '../components/LiquidGlassSurface';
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

const BASE_ICON_PX = 30;
const MAX_ICON_PX = 40;
const MAG_RADIUS_PX = 86;

interface HoveredDockTip {
  id: string;
  label: string;
  sub?: string;
  running?: boolean;
  centerX: number;
}

/**
 * Compact macOS-style Dock icon slot embedded right inside the Top Dynamic Island,
 * featuring smooth parabolic hover magnification (180fps MotionValues, 0 React renders on sweep).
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
    [BASE_ICON_PX, 34, MAX_ICON_PX, 34, BASE_ICON_PX]
  );
  const rawLift = useTransform(
    distance,
    [-MAG_RADIUS_PX, -MAG_RADIUS_PX * 0.5, 0, MAG_RADIUS_PX * 0.5, MAG_RADIUS_PX],
    placement === 'bottom' ? [0, -2.5, -5.5, -2.5, 0] : [0, 2.5, 5.5, 2.5, 0]
  );

  const size = useSpring(rawSize, { mass: 0.14, stiffness: 360, damping: 24 });
  const liftY = useSpring(rawLift, { mass: 0.14, stiffness: 360, damping: 24 });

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
              scale: [1, 1.15, 0.94, 1.06, 1],
              translateY: placement === 'bottom' ? [0, -6, 0] : [0, 6, 0],
            }
          : { scale: 1, translateY: 0 }
      }
      whileTap={{ scale: 0.88 }}
      transition={{ duration: 0.36, ease: [0.22, 1, 0.36, 1] }}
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
          borderRadius: 9,
          background: 'rgba(255, 255, 255, 0.10)',
          border: '1px solid rgba(255, 255, 255, 0.20)',
          boxShadow: 'inset 0 1px 0 rgba(255, 255, 255, 0.28)',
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
            bottom: -4,
            left: '50%',
            transform: 'translateX(-50%)',
            width: runningState === 'active' ? 9 : 4,
            height: 3,
            borderRadius: 999,
            background: runningState === 'active' ? '#38bdf8' : 'rgba(255, 255, 255, 0.84)',
            boxShadow: runningState === 'active' ? '0 0 6px rgba(56, 189, 248, 0.9)' : 'none',
            pointerEvents: 'none',
          }}
        />
      )}
    </motion.button>
  );
};

/**
 * Unified Top Dynamic Island + Embedded macOS-Style Quick-Launch Dock Strip.
 *
 * Preserves instant first-glance readability of live AI Quota / Weather / Lyrics / Live Activities
 * at top-center while seamlessly integrating a compact parabolic-magnification software Dock strip.
 */
export const MacLiquidDock: React.FC<{
  placement: TaskbarDockPosition;
  activePlugin: IslandPlugin;
  pluginCtx: IslandPluginContext;
  onCyclePlugin: (delta: 1 | -1) => void;
  onOpenPinnedPicker: () => void;
  onOpenContextMenu: (e: React.MouseEvent) => void;
}> = ({
  placement,
  activePlugin,
  pluginCtx,
  onCyclePlugin,
  onOpenPinnedPicker,
  onOpenContextMenu,
}) => {
  const dockMouseX = useMotionValue(Infinity);
  const pinnedApps = usePinnedDockApps();
  const { windows: runningWindows, now, store: desktopStore } = useDesktopSystem();
  const { weather } = useWeatherStore();

  const [bouncingId, setBouncingId] = useState<string | null>(null);
  const [hoveredTip, setHoveredTip] = useState<HoveredDockTip | null>(null);

  const triggerBounce = (id: string) => {
    setBouncingId(id);
    window.setTimeout(() => {
      setBouncingId((curr) => (curr === id ? null : curr));
    }, 420);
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
          onSelect: () => void pinnedAppsStore.activateOrLaunch(app, runningWindows),
        },
        ...(runningWin
          ? [
              {
                id: 'dock-new-win',
                label: '新开一个窗口',
                icon: <Plus size={13} />,
                onSelect: () => void pinnedAppsStore.launchAppDirect(app),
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
    <>
      {/* Per-icon floating glass tooltip centered directly under/above the hovered Dock icon */}
      <AnimatePresence>
        {hoveredTip && (
          <motion.div
            key={hoveredTip.id}
            initial={{ opacity: 0, y: placement === 'bottom' ? 5 : -5, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: placement === 'bottom' ? 3 : -3, scale: 0.96 }}
            transition={{ duration: 0.12 }}
            style={{
              position: 'fixed',
              left: hoveredTip.centerX,
              ...(placement === 'bottom' ? { bottom: 64 } : { top: 64 }),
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
            {hoveredTip.running && (
              <span
                style={{
                  width: 5,
                  height: 5,
                  borderRadius: 999,
                  background: '#34d399',
                }}
              />
            )}
            <span>{hoveredTip.label}</span>
            {hoveredTip.sub && (
              <span style={{ fontSize: 10, color: 'rgba(220, 224, 232, 0.65)', fontWeight: 400 }}>
                {hoveredTip.sub}
              </span>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Main Top Dynamic Island Capsule with Embedded Quick-Launch Dock Strip */}
      <div
        data-island-interactive="true"
        onContextMenu={onOpenContextMenu}
        onWheel={(e) => {
          if (pluginCtx.mode !== 'expanded') {
            e.preventDefault();
            onCyclePlugin(e.deltaY > 0 ? 1 : -1);
          }
        }}
        style={{
          position: 'relative',
          height: 46,
          display: 'inline-flex',
          alignItems: 'center',
          pointerEvents: 'auto',
          overflow: 'visible',
        }}
      >
        <LiquidGlassSurface
          bevelWidth={20}
          frostRadius={2.6}
          accentColor={activePlugin.accentColor}
          style={{
            height: 46,
            borderRadius: 23,
            padding: '0 10px 0 13px',
            display: 'inline-flex',
            alignItems: 'center',
            overflow: 'visible',
          }}
        >
          <div
            style={{
              height: 46,
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              overflow: 'visible',
            }}
          >
            {/* Zone 1: Original Glanceable Live Module Telemetry (AI Quota / Weather / Lyrics / Live Activity) */}
            <div
              role="button"
              tabIndex={0}
              aria-label={`展开或收起 ${activePlugin.name}`}
              title="点击展开/收起灵动岛 · 滚轮切换模块"
              onClick={() => (pluginCtx.mode === 'expanded' ? pluginCtx.collapse() : pluginCtx.expand())}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  if (pluginCtx.mode === 'expanded') pluginCtx.collapse();
                  else pluginCtx.expand();
                }
              }}
              style={{
                minWidth: 196,
                maxWidth: 256,
                height: '100%',
                display: 'flex',
                alignItems: 'center',
                cursor: 'pointer',
                overflow: 'hidden',
                flexShrink: 0,
              }}
            >
              <div style={{ width: '100%', minWidth: 0 }}>
                {activePlugin.renderCompact(pluginCtx)}
              </div>
            </div>

            {/* Zone 2: Integrated Compact macOS-Style Quick-Launch Software Dock Strip */}
            <div
              onPointerMove={(e) => dockMouseX.set(e.clientX)}
              onPointerLeave={() => {
                dockMouseX.set(Infinity);
                setHoveredTip(null);
              }}
              onClick={(e) => e.stopPropagation()}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                paddingLeft: 9,
                paddingRight: 9,
                borderLeft: '1px solid var(--divider)',
                borderRight: '1px solid var(--divider)',
                height: 30,
                flexShrink: 0,
                overflow: 'visible',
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
                    onHoverTip={setHoveredTip}
                    onClick={async (e) => {
                      e.stopPropagation();
                      triggerBounce(app.id);
                      const outcome = await pinnedAppsStore.activateOrLaunch(app, runningWindows);
                      if (outcome === 'failed') {
                        pluginCtx.pushToast({
                          title: `无法启动 ${app.name}`,
                          subtitle: '请右键取消固定后重新添加',
                          accentColor: '#f87171',
                        });
                      } else {
                        // Refresh running status once after launch (zero continuous background polling!)
                        window.setTimeout(() => void desktopStore.pollAll(), 700);
                      }
                    }}
                    onContextMenu={(e) => openPinnedContextMenu(e, app, idx, runningWin)}
                  >
                    <AppIconTile name={app.name} iconDataUrl={app.iconDataUrl} size={22} />
                  </CompactDockSlot>
                );
              })}

              {/* "+" Quick Pin App Button */}
              <motion.button
                type="button"
                aria-label="添加快捷软件到灵动岛"
                whileHover={{ scale: 1.15 }}
                whileTap={{ scale: 0.9 }}
                onMouseEnter={(e) => {
                  const r = e.currentTarget.getBoundingClientRect();
                  setHoveredTip({
                    id: 'dock-add',
                    label: '添加快捷软件',
                    centerX: r.left + r.width / 2,
                  });
                }}
                onMouseLeave={() => setHoveredTip(null)}
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenPinnedPicker();
                }}
                style={{
                  width: 24,
                  height: 24,
                  padding: 0,
                  borderRadius: 999,
                  border: '1px dashed rgba(255, 255, 255, 0.30)',
                  background: 'rgba(255, 255, 255, 0.08)',
                  color: 'var(--text-secondary)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                  flexShrink: 0,
                  marginLeft: 1,
                }}
              >
                <Plus size={12.5} />
              </motion.button>
            </div>

            {/* Zone 3: Quick Search + Weather + Clock Glance Wing */}
            <div
              style={{
                display: 'inline-flex',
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

              <button
                type="button"
                title="点击展开/收起灵动岛详情"
                onClick={() => (pluginCtx.mode === 'expanded' ? pluginCtx.collapse() : pluginCtx.expand())}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  background: 'transparent',
                  border: 'none',
                  padding: '4px 4px',
                  borderRadius: 10,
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
                  {clockText}
                </span>
              </button>
            </div>
          </div>
        </LiquidGlassSurface>
      </div>
    </>
  );
};
