import React, { useMemo, useRef, useState } from 'react';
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
  Cpu,
  ExternalLink,
  FolderOpen,
  LayoutGrid,
  Minimize2,
  Music2,
  Pin,
  Plus,
  Search,
  Skull,
  Trash2,
  X,
} from 'lucide-react';
import { desktopBridge } from '../bridge/desktopBridge';
import { LiquidGlassSurface } from '../components/LiquidGlassSurface';
import type {
  IslandPluginContext,
  PinnedDockApp,
  RunningWindowInfo,
  TaskbarDockPosition,
} from '../types';
import { useDesktopSystem } from '../../plugins/desktop-hub';
import { useQuotaStore } from '../../plugins/ai-quota/quotaStore';
import { useWeatherStore } from '../../plugins/weather';
import { useLyricsStore } from '../../plugins/lyrics';
import { useLiveActivities } from '../LiveActivityBus';
import { AppIconTile } from './PinnedAppPickerSheet';
import { getElementPhysicalScreenRect, pinnedAppsStore, usePinnedDockApps } from './pinnedAppsStore';

const BASE_ICON_PX = 42;
const MAX_ICON_PX = 60;
const MAG_RADIUS_PX = 128;

interface HoveredDockTip {
  id: string;
  label: string;
  sub?: string;
  running?: boolean;
  centerX: number;
}

/**
 * Single macOS Dock icon slot with genuine continuous parabolic wave magnification
 * driven purely by Framer Motion MotionValues (180fps, ZERO React re-renders during mouse sweep!).
 */
const MacDockSlot: React.FC<{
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
    [BASE_ICON_PX, 49, MAX_ICON_PX, 49, BASE_ICON_PX]
  );
  const rawLift = useTransform(
    distance,
    [-MAG_RADIUS_PX, -MAG_RADIUS_PX * 0.5, 0, MAG_RADIUS_PX * 0.5, MAG_RADIUS_PX],
    placement === 'bottom' ? [0, -4.5, -10.5, -4.5, 0] : [0, 4.5, 10.5, 4.5, 0]
  );

  const size = useSpring(rawSize, { mass: 0.14, stiffness: 340, damping: 23 });
  const liftY = useSpring(rawLift, { mass: 0.14, stiffness: 340, damping: 23 });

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
              scale: [1, 1.12, 0.94, 1.06, 1],
              translateY: placement === 'bottom' ? [0, -10, 0, -5, 0] : [0, 10, 0, 5, 0],
            }
          : { scale: 1, translateY: 0 }
      }
      whileTap={{ scale: 0.88 }}
      transition={{ duration: 0.44, ease: [0.22, 1, 0.36, 1] }}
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
        alignSelf: placement === 'bottom' ? 'flex-end' : 'flex-start',
        marginBottom: placement === 'bottom' ? 8 : 0,
        marginTop: placement === 'top' ? 8 : 0,
        willChange: 'width, height, transform',
      }}
    >
      <div
        style={{
          width: '100%',
          height: '100%',
          borderRadius: '26%',
          background: 'rgba(255, 255, 255, 0.12)',
          border: '1px solid rgba(255, 255, 255, 0.24)',
          boxShadow: '0 4px 12px -3px rgba(0, 0, 0, 0.36), inset 0 1px 0 rgba(255, 255, 255, 0.38)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          overflow: 'hidden',
        }}
      >
        {children}
      </div>

      {/* Authentic macOS Dock Running App Indicator Dot */}
      {runningState !== 'none' && (
        <span
          style={{
            position: 'absolute',
            ...(placement === 'bottom' ? { bottom: -6 } : { top: -6 }),
            left: '50%',
            transform: 'translateX(-50%)',
            width: runningState === 'active' ? 11 : 4.5,
            height: 4,
            borderRadius: 999,
            background: runningState === 'active' ? '#38bdf8' : 'rgba(255, 255, 255, 0.86)',
            boxShadow:
              runningState === 'active'
                ? '0 0 8px rgba(56, 189, 248, 0.95)'
                : '0 0 4px rgba(255, 255, 255, 0.5)',
            transition: 'width 0.18s ease',
            pointerEvents: 'none',
          }}
        />
      )}
    </motion.button>
  );
};

const DockDivider: React.FC = () => (
  <div
    aria-hidden="true"
    style={{
      width: 1,
      height: 34,
      margin: '0 4px',
      background: 'linear-gradient(180deg, transparent, rgba(255, 255, 255, 0.32), transparent)',
      flexShrink: 0,
      alignSelf: 'center',
    }}
  />
);

export const MacLiquidDock: React.FC<{
  placement: TaskbarDockPosition;
  pluginCtx: IslandPluginContext;
  onOpenPinnedPicker: () => void;
  onOpenContextMenu: (e: React.MouseEvent) => void;
}> = ({ placement, pluginCtx, onOpenPinnedPicker, onOpenContextMenu }) => {
  const mouseX = useMotionValue(Infinity);
  const pinnedApps = usePinnedDockApps();
  const { windows: runningWindows, now, store: desktopStore } = useDesktopSystem();
  const { providers } = useQuotaStore();
  const { weather } = useWeatherStore();
  const lyricsSnap = useLyricsStore();
  const { primaryActivity } = useLiveActivities();

  const [bouncingId, setBouncingId] = useState<string | null>(null);
  const [hoveredTip, setHoveredTip] = useState<HoveredDockTip | null>(null);

  const triggerBounce = (id: string) => {
    setBouncingId(id);
    window.setTimeout(() => {
      setBouncingId((curr) => (curr === id ? null : curr));
    }, 480);
  };

  // Deduplicated currently open desktop apps NOT already in pinnedApps (macOS Dock right-hand "Open Apps" zone!)
  const unpinnedRunningApps = useMemo(() => {
    const out: RunningWindowInfo[] = [];
    const seenProc = new Set<string>();
    for (const w of runningWindows) {
      const pKey = (w.processName || '').trim().toLowerCase();
      if (!pKey || seenProc.has(pKey)) continue;
      // Skip if already represented by a pinned Dock app
      const coveredByPinned = pinnedApps.some((app) => {
        const match = pinnedAppsStore.findRunningWindow(app, [w]);
        return Boolean(match);
      });
      if (coveredByPinned) continue;
      seenProc.add(pKey);
      out.push(w);
      if (out.length >= 4) break;
    }
    return out;
  }, [runningWindows, pinnedApps]);

  // Compute primary AI quota percentage for the live AI ring icon on the Dock
  const primaryQuotaPct = useMemo(() => {
    const ag = providers.find((p) => p.id === 'antigravity') ?? providers[0];
    if (!ag || ag.models.length === 0) return 100;
    const m = ag.models[0];
    return m.limit > 0 ? Math.max(0, Math.min(100, Math.round((m.remaining / m.limit) * 100))) : 100;
  }, [providers]);

  const quotaRingColor =
    primaryQuotaPct <= 20 ? '#f87171' : primaryQuotaPct <= 50 ? '#fbbf24' : '#38bdf8';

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
    const btnEl = e.currentTarget;
    pluginCtx.openContextMenu({
      x: e.clientX,
      y: e.clientY,
      anchor: placement === 'bottom' ? 'pill-bottom' : 'pill-top',
      items: [
        {
          id: 'dock-open',
          label: runningWin
            ? runningWin.isActive && !runningWin.isMinimized
              ? `收回 ${app.name}`
              : `展开 ${app.name}`
            : `启动 ${app.name}`,
          icon: <ExternalLink size={13} color="#38bdf8" />,
          onSelect: () => void pinnedAppsStore.activateOrLaunch(app, runningWindows, btnEl),
        },
        ...(runningWin
          ? [
              {
                id: 'dock-new-win',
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
          label: '从程序坞移除',
          icon: <Trash2 size={13} />,
          danger: true,
          onSelect: () => {
            void pinnedAppsStore.unpinApp(app.id);
            pluginCtx.pushToast({ title: `已从 Dock 移除 ${app.name}`, accentColor: '#94a3b8' });
          },
        },
        {
          id: 'dock-picker',
          label: '添加 / 管理程序坞软件...',
          icon: <Plus size={13} color="#34d399" />,
          dividerBefore: true,
          onSelect: onOpenPinnedPicker,
        },
      ],
    });
  };

  const openRunningContextMenu = (e: React.MouseEvent<HTMLButtonElement>, win: RunningWindowInfo) => {
    e.preventDefault();
    e.stopPropagation();
    const btnEl = e.currentTarget;
    const friendly = win.displayName || win.processName;
    pluginCtx.openContextMenu({
      x: e.clientX,
      y: e.clientY,
      anchor: placement === 'bottom' ? 'pill-bottom' : 'pill-top',
      items: [
        {
          id: 'run-focus',
          label: win.isActive && !win.isMinimized ? '最小化回程序坞' : `展开 ${friendly}`,
          icon: win.isActive && !win.isMinimized ? <Minimize2 size={13} /> : <ExternalLink size={13} color="#38bdf8" />,
          onSelect: () => void desktopStore.runWindowAction(win.id, 'toggle_focus', btnEl),
        },
        ...(win.exePath
          ? [
              {
                id: 'run-pin',
                label: '在程序坞中保留',
                icon: <Pin size={13} color="#34d399" />,
                onSelect: async () => {
                  const res = await pinnedAppsStore.pinApp({
                    name: friendly,
                    path: win.exePath!,
                    processHint: win.processName,
                    iconPath: win.exePath!,
                    iconDataUrl: win.iconDataUrl,
                  });
                  pluginCtx.pushToast({
                    title: res.ok ? `已将 ${friendly} 固定到 Dock` : 'Dock 快捷方式已达上限 (10)',
                    accentColor: res.ok ? '#34d399' : '#f59e0b',
                  });
                },
              },
            ]
          : []),
        {
          id: 'run-close',
          label: `关闭 ${friendly}`,
          icon: <X size={13} color="#fb923c" />,
          dividerBefore: true,
          onSelect: () => void desktopStore.runWindowAction(win.id, 'close'),
        },
        ...(win.pid && win.pid > 4
          ? [
              {
                id: 'run-kill',
                label: `强制结束 ${friendly}`,
                icon: <Skull size={13} />,
                danger: true,
                onSelect: () => {
                  pluginCtx.confirm({
                    title: `强制结束 ${friendly}？`,
                    message: '将立即终止该应用的全部进程，未保存的数据可能会丢失。',
                    confirmLabel: '强制结束',
                    danger: true,
                    onConfirm: () => void desktopStore.killProcess(win.pid!, win.processName),
                  });
                },
              },
            ]
          : []),
      ],
    });
  };

  return (
    <>
      {/* macOS Floating Liquid Glass Label Pill directly aligned above/below hovered Dock icon */}
      <AnimatePresence>
        {hoveredTip && (
          <motion.div
            key={hoveredTip.id}
            initial={{ opacity: 0, y: placement === 'bottom' ? 6 : -6, scale: 0.92 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: placement === 'bottom' ? 4 : -4, scale: 0.94 }}
            transition={{ duration: 0.12 }}
            style={{
              position: 'fixed',
              left: hoveredTip.centerX,
              ...(placement === 'bottom' ? { bottom: 84 } : { top: 84 }),
              transform: 'translateX(-50%)',
              zIndex: 25,
              pointerEvents: 'none',
              padding: '4px 11px',
              borderRadius: 10,
              background: 'rgba(18, 20, 24, 0.86)',
              border: '1px solid rgba(255, 255, 255, 0.24)',
              boxShadow: '0 8px 20px -4px rgba(0, 0, 0, 0.5)',
              color: 'rgba(255, 255, 255, 0.97)',
              fontSize: 12,
              fontWeight: 600,
              whiteSpace: 'nowrap',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            {hoveredTip.running && (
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
            <span>{hoveredTip.label}</span>
            {hoveredTip.sub && (
              <span style={{ fontSize: 10.5, color: 'rgba(220, 224, 232, 0.68)', fontWeight: 400 }}>
                {hoveredTip.sub}
              </span>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Main macOS Liquid Glass Dock Container (overflow: visible so magnified icons soar above the crystal tray!) */}
      <div
        data-island-interactive="true"
        onPointerMove={(e) => mouseX.set(e.clientX)}
        onPointerLeave={() => {
          mouseX.set(Infinity);
          setHoveredTip(null);
        }}
        onContextMenu={onOpenContextMenu}
        style={{
          position: 'relative',
          height: 60,
          display: 'inline-flex',
          alignItems: placement === 'bottom' ? 'flex-end' : 'flex-start',
          pointerEvents: 'auto',
          overflow: 'visible',
        }}
      >
        {/* True WebGL2 GLSL Real-Time Liquid Glass Dock Tray (SDF-clipped curved crystal with Snell refraction!) */}
        <LiquidGlassSurface
          bevelWidth={23}
          frostRadius={1.5}
          style={{
            height: 60,
            borderRadius: 21,
            padding: '0 12px',
            display: 'inline-flex',
            alignItems: placement === 'bottom' ? 'flex-end' : 'flex-start',
            overflow: 'visible',
          }}
        >
          <div
            style={{
              height: 60,
              display: 'inline-flex',
              alignItems: placement === 'bottom' ? 'flex-end' : 'flex-start',
              gap: 7,
              overflow: 'visible',
            }}
          >
            {/* 1. Pinned Favorite Software Icons (macOS Dock Main App Row) */}
            {pinnedApps.map((app, idx) => {
              const runningWin = pinnedAppsStore.findRunningWindow(app, runningWindows);
              const runState: 'none' | 'running' | 'active' = runningWin
                ? runningWin.isActive && !runningWin.isMinimized
                  ? 'active'
                  : 'running'
                : 'none';
              return (
                <MacDockSlot
                  key={app.id}
                  mouseX={mouseX}
                  placement={placement}
                  bouncing={bouncingId === app.id}
                  runningState={runState}
                  tipId={app.id}
                  tipLabel={app.name}
                  tipSub={runState === 'active' ? '点击收回' : runState === 'running' ? '点击展开' : undefined}
                  onHoverTip={setHoveredTip}
                  onClick={async (e) => {
                    e.stopPropagation();
                    const btnEl = e.currentTarget;
                    triggerBounce(app.id);
                    const outcome = await pinnedAppsStore.activateOrLaunch(app, runningWindows, btnEl);
                    if (outcome === 'failed') {
                      pluginCtx.pushToast({
                        title: `无法启动 ${app.name}`,
                        subtitle: '请右键从程序坞移除后重新添加',
                        accentColor: '#f87171',
                      });
                    } else {
                      window.setTimeout(() => void desktopStore.pollAll(), 450);
                    }
                  }}
                  onContextMenu={(e) => openPinnedContextMenu(e, app, idx, runningWin)}
                >
                  <AppIconTile name={app.name} iconDataUrl={app.iconDataUrl} size={32} />
                </MacDockSlot>
              );
            })}

            {/* "+" Add App to Dock Icon */}
            <MacDockSlot
              mouseX={mouseX}
              placement={placement}
              tipId="dock-add-btn"
              tipLabel="添加软件到程序坞"
              onHoverTip={setHoveredTip}
              onClick={(e) => {
                e.stopPropagation();
                onOpenPinnedPicker();
              }}
            >
              <div
                style={{
                  width: '100%',
                  height: '100%',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  background: 'linear-gradient(145deg, rgba(255,255,255,0.16), rgba(255,255,255,0.04))',
                  color: 'var(--text-primary)',
                }}
              >
                <Plus size={20} strokeWidth={2.2} />
              </div>
            </MacDockSlot>

            {/* 2. Live Open Apps Zone (auto-appears when unpinned desktop apps are running, just like macOS!) */}
            {unpinnedRunningApps.length > 0 && (
              <>
                <DockDivider />
                {unpinnedRunningApps.map((win) => {
                  const friendly = win.displayName || win.processName;
                  const runState: 'running' | 'active' =
                    win.isActive && !win.isMinimized ? 'active' : 'running';
                  return (
                    <MacDockSlot
                      key={`run_${win.id}`}
                      mouseX={mouseX}
                      placement={placement}
                      bouncing={bouncingId === `run_${win.id}`}
                      runningState={runState}
                      tipId={`run_${win.id}`}
                      tipLabel={friendly}
                      tipSub={runState === 'active' ? '运行中 · 点击收回' : '运行中'}
                      onHoverTip={setHoveredTip}
                      onClick={(e) => {
                        e.stopPropagation();
                        const btnEl = e.currentTarget;
                        triggerBounce(`run_${win.id}`);
                        void desktopStore.runWindowAction(win.id, 'toggle_focus', btnEl);
                      }}
                      onContextMenu={(e) => openRunningContextMenu(e, win)}
                    >
                      <AppIconTile name={friendly} iconDataUrl={win.iconDataUrl} size={32} />
                    </MacDockSlot>
                  );
                })}
              </>
            )}

            {/* 3. Smart Liquid Island Modules Wing: AI Quota Ring + Spotlight Search + Control Hub */}
            <DockDivider />

            {/* AI Quota Live Ring Icon */}
            <MacDockSlot
              mouseX={mouseX}
              placement={placement}
              tipId="mod-ai-quota"
              tipLabel="AI 额度监控"
              tipSub={`剩余 ${primaryQuotaPct}%`}
              onHoverTip={setHoveredTip}
              onClick={(e) => {
                e.stopPropagation();
                pluginCtx.setActivePlugin('ai-quota');
                pluginCtx.expand();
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
                  background: 'linear-gradient(145deg, rgba(15, 23, 42, 0.55), rgba(30, 41, 59, 0.35))',
                }}
              >
                <svg width="34" height="34" viewBox="0 0 34 34" style={{ transform: 'rotate(-90deg)' }}>
                  <circle
                    cx="17"
                    cy="17"
                    r="13"
                    fill="none"
                    stroke="rgba(255,255,255,0.16)"
                    strokeWidth="2.8"
                  />
                  <circle
                    cx="17"
                    cy="17"
                    r="13"
                    fill="none"
                    stroke={quotaRingColor}
                    strokeWidth="2.8"
                    strokeLinecap="round"
                    strokeDasharray={2 * Math.PI * 13}
                    strokeDashoffset={(2 * Math.PI * 13 * (100 - primaryQuotaPct)) / 100}
                  />
                </svg>
                <span
                  className="tabular-nums"
                  style={{
                    position: 'absolute',
                    fontSize: 9.5,
                    fontWeight: 700,
                    color: '#ffffff',
                  }}
                >
                  {primaryQuotaPct}
                </span>
              </div>
            </MacDockSlot>

            {/* Spotlight Search Icon (Alt+Space) */}
            <MacDockSlot
              mouseX={mouseX}
              placement={placement}
              tipId="mod-search"
              tipLabel="聚合搜索"
              tipSub="Alt+Space"
              onHoverTip={setHoveredTip}
              onClick={(e) => {
                e.stopPropagation();
                pluginCtx.setActivePlugin('spotlight-search');
                pluginCtx.expand();
              }}
            >
              <div
                style={{
                  width: '100%',
                  height: '100%',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  background: 'linear-gradient(145deg, rgba(56, 189, 248, 0.36), rgba(99, 102, 241, 0.28))',
                  color: '#ffffff',
                }}
              >
                <Search size={19} strokeWidth={2.2} />
              </div>
            </MacDockSlot>

            {/* Desktop Windows & Processes Hub Icon */}
            <MacDockSlot
              mouseX={mouseX}
              placement={placement}
              tipId="mod-desktop"
              tipLabel="窗口 · 进程 · 控制中心"
              tipSub={`${runningWindows.length} 窗口`}
              onHoverTip={setHoveredTip}
              onClick={(e) => {
                e.stopPropagation();
                pluginCtx.setActivePlugin('desktop-hub');
                pluginCtx.expand();
              }}
            >
              <div
                style={{
                  width: '100%',
                  height: '100%',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  background: 'linear-gradient(145deg, rgba(129, 140, 248, 0.36), rgba(168, 85, 247, 0.28))',
                  color: '#ffffff',
                }}
              >
                <LayoutGrid size={19} strokeWidth={2.1} />
              </div>
            </MacDockSlot>

            {/* Live Weather + Clock + Lyrics/Activity Glance Capsule right on the Dock */}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                pluginCtx.expand();
              }}
              onMouseEnter={(e) => {
                const r = e.currentTarget.getBoundingClientRect();
                setHoveredTip({
                  id: 'dock-clock',
                  label: lyricsSnap.isPlaying
                    ? `正在播放 · ${lyricsSnap.title}`
                    : primaryActivity
                      ? `${primaryActivity.title} · ${primaryActivity.statusText}`
                      : '展开液态玻璃控制中心',
                  sub: '右键设置材质与停靠',
                  centerX: r.left + r.width / 2,
                });
              }}
              onMouseLeave={() => setHoveredTip(null)}
              style={{
                height: 42,
                padding: '0 11px',
                borderRadius: 13,
                border: '1px solid rgba(255, 255, 255, 0.22)',
                background: 'rgba(255, 255, 255, 0.10)',
                color: 'var(--text-primary)',
                display: 'inline-flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 1,
                cursor: 'pointer',
                flexShrink: 0,
                alignSelf: 'center',
                marginLeft: 2,
              }}
            >
              <span
                className="tabular-nums"
                style={{ fontSize: 13, fontWeight: 700, lineHeight: 1.05, letterSpacing: '-0.01em' }}
              >
                {clockText}
              </span>
              <span
                className="tabular-nums"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 3,
                  fontSize: 10,
                  fontWeight: 600,
                  color: 'var(--text-secondary)',
                  lineHeight: 1,
                }}
              >
                {lyricsSnap.isPlaying ? (
                  <Music2 size={10} color={lyricsSnap.accentColor} />
                ) : (
                  <CloudSun size={10.5} color="#38bdf8" />
                )}
                <span>{tempRounded}°</span>
              </span>
            </button>
          </div>
        </LiquidGlassSurface>
      </div>
    </>
  );
};

// Re-export helpers for external usage if needed
export { Cpu, getElementPhysicalScreenRect };
