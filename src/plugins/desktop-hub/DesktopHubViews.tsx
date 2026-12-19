import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BatteryCharging,
  BatteryFull,
  BatteryLow,
  BatteryMedium,
  Calculator,
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Code2,
  Cpu,
  ExternalLink,
  FileText,
  FolderOpen,
  Globe,
  HardDrive,
  LayoutGrid,
  Lock,
  Maximize2,
  Minimize2,
  Monitor,
  Moon,
  Pin,
  Power,
  RefreshCw,
  Search,
  Settings,
  ShieldCheck,
  Skull,
  Terminal,
  Volume1,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { motion } from 'framer-motion';
import { desktopBridge } from '../../framework/bridge/desktopBridge';
import { getElementPhysicalScreenRect, pinnedAppsStore } from '../../framework/dock/pinnedAppsStore';
import { SPRING_SNAPPY } from '../../framework/motion/springs';
import type {
  ContextMenuItem,
  IslandDetailRoute,
  IslandPluginContext,
  RunningWindowInfo,
  SystemStats,
  TopProcessInfo,
  WindowActionKind,
} from '../../framework/types';
import { LiquidProgressBar, QuotaRing } from '../ai-quota/components/QuotaRing';

interface QuickAppDef {
  id: string;
  name: string;
  target: string;
  color: string;
  bg: string;
  icon: React.FC<{ size?: number; color?: string }>;
}

const QUICK_APPS: QuickAppDef[] = [
  { id: 'explorer', name: '文件', target: 'explorer', color: '#fbbf24', bg: 'rgba(251,191,36,0.2)', icon: FolderOpen },
  { id: 'edge', name: '浏览器', target: 'edge', color: '#38bdf8', bg: 'rgba(56,189,248,0.2)', icon: Globe },
  { id: 'terminal', name: '终端', target: 'terminal', color: '#a78bfa', bg: 'rgba(167,139,250,0.2)', icon: Terminal },
  { id: 'vscode', name: 'VS Code', target: 'vscode', color: '#60a5fa', bg: 'rgba(96,165,250,0.2)', icon: Code2 },
  { id: 'settings', name: '设置', target: 'settings', color: '#94a3b8', bg: 'rgba(148,163,184,0.2)', icon: Settings },
  { id: 'taskmgr', name: '任务管理', target: 'taskmgr', color: '#34d399', bg: 'rgba(52,211,153,0.2)', icon: Cpu },
  { id: 'notepad', name: '记事本', target: 'notepad', color: '#22d3ee', bg: 'rgba(34,211,238,0.2)', icon: FileText },
  { id: 'calc', name: '计算器', target: 'calc', color: '#fb923c', bg: 'rgba(251,146,60,0.2)', icon: Calculator },
];

const MEM_PALETTE = ['#38bdf8', '#a78bfa', '#34d399', '#fbbf24', '#fb7185', '#64748b'];

const NATIVE_TASKBAR_KEY = 'native_taskbar_hidden_pref';

class DesktopSystemStore {
  windows: RunningWindowInfo[] = [];
  processes: TopProcessInfo[] = [];
  stats: SystemStats = {
    cpuPercent: 12,
    memoryPercent: 40,
    memoryUsedGb: 12.8,
    memoryTotalGb: 32,
    batteryPercent: null,
    isCharging: true,
    volumePercent: 50,
    isMuted: false,
    wifiConnected: true,
  };
  nativeTaskbarHidden = false;
  now = new Date();
  private listeners = new Set<() => void>();
  private started = false;
  private activePollConsumers = 0;
  private activeProcConsumers = 0;
  private pollTimer: number | null = null;
  private lastMinuteKey = '';

  constructor() {
    this.start();
  }

  private start() {
    if (this.started || typeof window === 'undefined') return;
    this.started = true;

    void desktopBridge.readConfig(NATIVE_TASKBAR_KEY).then((val) => {
      if (typeof val === 'boolean') {
        this.nativeTaskbarHidden = val;
        if (desktopBridge.isElectron && val) {
          void desktopBridge.setNativeTaskbarHidden(true);
        }
        this.emit();
      }
    });

    this.lastMinuteKey = formatClock(this.now);
    window.setInterval(() => {
      const d = new Date();
      const mk = formatClock(d);
      this.now = d;
      if (mk !== this.lastMinuteKey) {
        this.lastMinuteKey = mk;
        this.emit();
      }
    }, 5000);
  }

  retainPolling() {
    this.activePollConsumers += 1;
    if (this.activePollConsumers === 1 && typeof window !== 'undefined') {
      void this.pollAll();
      this.pollTimer = window.setInterval(() => {
        void this.pollAll();
      }, 5000);
    }
    return () => {
      this.activePollConsumers = Math.max(0, this.activePollConsumers - 1);
      if (this.activePollConsumers === 0 && this.pollTimer !== null) {
        window.clearInterval(this.pollTimer);
        this.pollTimer = null;
      }
    };
  }

  retainProcessList() {
    this.activeProcConsumers += 1;
    void this.pollProcesses();
    return () => {
      this.activeProcConsumers = Math.max(0, this.activeProcConsumers - 1);
    };
  }

  async pollAll() {
    try {
      const [wins, st] = await Promise.all([
        desktopBridge.getRunningWindows(),
        desktopBridge.getSystemStats(),
      ]);
      if (Array.isArray(wins)) this.windows = wins;
      if (st) this.stats = st;
      if (this.activeProcConsumers > 0) {
        await this.pollProcesses();
      } else {
        this.emit();
      }
    } catch {
      // Keep previous snapshot
    }
  }

  async pollProcesses() {
    try {
      const procs = await desktopBridge.getTopProcesses();
      if (Array.isArray(procs)) {
        this.processes = procs;
      }
      this.emit();
    } catch {
      // Ignore
    }
  }

  async runWindowAction(
    hwnd: number,
    action: WindowActionKind,
    triggerEl?: HTMLElement | null
  ): Promise<boolean> {
    let ok = false;
    if (desktopBridge.isElectron && (action === 'focus' || action === 'minimize' || action === 'toggle_focus')) {
      const origin = getElementPhysicalScreenRect(triggerEl);
      if (action === 'minimize') {
        ok = await desktopBridge.animateMinimizeWindow(hwnd, origin);
      } else if (action === 'focus') {
        ok = await desktopBridge.animateFocusWindow(hwnd, origin);
      } else {
        const win = this.windows.find((w) => w.id === hwnd);
        if (win && win.isActive && !win.isMinimized) {
          ok = await desktopBridge.animateMinimizeWindow(hwnd, origin);
        } else {
          ok = await desktopBridge.animateFocusWindow(hwnd, origin);
        }
      }
    } else {
      ok = await desktopBridge.windowAction(hwnd, action);
    }
    window.setTimeout(() => void this.pollAll(), 450);
    return ok;
  }

  async killProcess(pid: number, processName?: string): Promise<boolean> {
    const ok = await desktopBridge.killProcess(pid, processName);
    window.setTimeout(() => {
      void this.pollAll();
      void this.pollProcesses();
    }, 300);
    return ok;
  }

  async setVolume(percent: number) {
    const clamped = Math.max(0, Math.min(100, Math.round(percent)));
    this.stats = { ...this.stats, volumePercent: clamped, isMuted: clamped === 0 };
    this.emit();
    await desktopBridge.setSystemVolume(clamped);
  }

  async toggleMute() {
    const muted = await desktopBridge.toggleSystemMute();
    this.stats = { ...this.stats, isMuted: muted };
    this.emit();
  }

  async setNativeTaskbarHidden(hidden: boolean) {
    this.nativeTaskbarHidden = hidden;
    this.emit();
    await desktopBridge.setNativeTaskbarHidden(hidden);
    await desktopBridge.writeConfig(NATIVE_TASKBAR_KEY, hidden);
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  }

  private emit() {
    for (const fn of this.listeners) fn();
  }
}

export const desktopSystemStore = new DesktopSystemStore();

export function useDesktopSystem() {
  const [, setTick] = useState(0);
  useEffect(() => desktopSystemStore.subscribe(() => setTick((t) => t + 1)), []);
  return {
    windows: desktopSystemStore.windows,
    processes: desktopSystemStore.processes,
    stats: desktopSystemStore.stats,
    nativeTaskbarHidden: desktopSystemStore.nativeTaskbarHidden,
    now: desktopSystemStore.now,
    store: desktopSystemStore,
  };
}

function formatClock(d: Date): string {
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function formatDateCn(d: Date): string {
  const weekdays = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  return `${d.getMonth() + 1}月${d.getDate()}日 ${weekdays[d.getDay()]}`;
}

function formatMemoryShort(mb: number): string {
  if (mb >= 1024) return `${(mb / 1024).toFixed(1)}G`;
  return `${mb}M`;
}

function getMemHeatColor(mb: number): string {
  if (mb >= 1400) return '#fb7185';
  if (mb >= 700) return '#fbbf24';
  if (mb >= 260) return '#38bdf8';
  return '#34d399';
}

function hashHue(label: string): number {
  let h = 0;
  for (let i = 0; i < label.length; i++) {
    h = (h * 31 + label.charCodeAt(i)) % 360;
  }
  return h;
}

/**
 * Renders the REAL native Windows application icon inside a crisp Apple squircle.
 * Falls back to a deterministic vivid gradient monogram badge when no icon exists.
 */
const AppIconSquircle: React.FC<{
  iconDataUrl?: string;
  label: string;
  size?: number;
  active?: boolean;
  dimmed?: boolean;
  badgeColor?: string;
}> = ({ iconDataUrl, label, size = 34, active = false, dimmed = false, badgeColor }) => {
  const hue = hashHue(label || 'App');
  const initial = (label || 'A').trim().slice(0, 1).toUpperCase();

  return (
    <div
      style={{
        position: 'relative',
        width: size,
        height: size,
        borderRadius: Math.round(size * 0.28),
        background: iconDataUrl
          ? 'rgba(255, 255, 255, 0.08)'
          : `linear-gradient(135deg, hsla(${hue}, 78%, 56%, 0.45), hsla(${(hue + 40) % 360}, 78%, 44%, 0.28))`,
        border: active
          ? '1.5px solid rgba(96, 165, 250, 0.85)'
          : '1px solid rgba(255, 255, 255, 0.16)',
        boxShadow: active
          ? '0 0 12px rgba(56, 189, 248, 0.35), inset 0 1px 0 rgba(255,255,255,0.28)'
          : 'inset 0 1px 0 rgba(255,255,255,0.18)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
        opacity: dimmed ? 0.62 : 1,
        overflow: 'visible',
      }}
    >
      {iconDataUrl ? (
        <img
          src={iconDataUrl}
          alt={label}
          draggable={false}
          style={{
            width: Math.round(size * 0.72),
            height: Math.round(size * 0.72),
            objectFit: 'contain',
            filter: 'drop-shadow(0 1px 2px rgba(0,0,0,0.35))',
          }}
        />
      ) : (
        <span
          style={{
            fontSize: Math.round(size * 0.42),
            fontWeight: 700,
            color: '#ffffff',
            textShadow: '0 1px 3px rgba(0,0,0,0.35)',
          }}
        >
          {initial}
        </span>
      )}
      {badgeColor && (
        <span
          style={{
            position: 'absolute',
            bottom: -2,
            right: -2,
            width: 8,
            height: 8,
            borderRadius: 999,
            background: badgeColor,
            border: '1.5px solid rgba(15, 23, 42, 0.9)',
            boxShadow: `0 0 6px ${badgeColor}`,
          }}
        />
      )}
    </div>
  );
};

function BatteryStatusIcon({ percent, charging, size = 13 }: { percent: number | null; charging: boolean; size?: number }) {
  if (charging) return <BatteryCharging size={size} color="#34d399" />;
  if (percent === null) return <BatteryFull size={size} />;
  if (percent <= 20) return <BatteryLow size={size} color="#f87171" />;
  if (percent <= 60) return <BatteryMedium size={size} color="#fbbf24" />;
  return <BatteryFull size={size} color="#34d399" />;
}

/* ==========================================================================
   1. COMPACT VIEW
   ========================================================================== */
export const DesktopHubCompactView: React.FC<{ ctx: IslandPluginContext }> = () => {
  const { windows, stats } = useDesktopSystem();

  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, width: '100%' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
        <div
          style={{
            width: 21,
            height: 21,
            borderRadius: 999,
            background: 'rgba(99, 102, 241, 0.25)',
            border: '1px solid rgba(129, 140, 248, 0.55)',
            color: '#818cf8',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
          }}
        >
          <LayoutGrid size={11.5} />
        </div>
        {/* Mini visual stack of active window icons */}
        {windows.length > 0 ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: 3 }}>
            {windows.slice(0, 4).map((w) => (
              <AppIconSquircle
                key={w.id}
                iconDataUrl={w.iconDataUrl}
                label={w.displayName || w.processName}
                size={18}
                active={w.isActive}
              />
            ))}
            {windows.length > 4 && (
              <span className="tabular-nums" style={{ fontSize: 10, color: 'var(--text-muted)', marginLeft: 2 }}>
                +{windows.length - 4}
              </span>
            )}
          </div>
        ) : (
          <span style={{ fontSize: 12, fontWeight: 600 }}>桌面</span>
        )}
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
        <QuotaRing percent={stats.cpuPercent} color="#38bdf8" size={18} strokeWidth={2.3} />
        <QuotaRing percent={stats.memoryPercent} color="#a78bfa" size={18} strokeWidth={2.3} />
        {stats.isMuted ? (
          <VolumeX size={12.5} color="#f87171" />
        ) : (
          <Volume2 size={12.5} style={{ color: 'var(--text-secondary)' }} />
        )}
      </div>
    </div>
  );
};

/* ==========================================================================
   2. HOVER PEEK VIEW
   ========================================================================== */
export const DesktopHubPeekView: React.FC<{ ctx: IslandPluginContext }> = () => {
  const { windows, stats, nativeTaskbarHidden } = useDesktopSystem();
  const activeWin = windows.find((w) => w.isActive) ?? windows[0];

  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, width: '100%' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
        {activeWin ? (
          <AppIconSquircle
            iconDataUrl={activeWin.iconDataUrl}
            label={activeWin.displayName || activeWin.processName}
            size={28}
            active
          />
        ) : (
          <div
            style={{
              width: 28,
              height: 28,
              borderRadius: 9,
              background: 'rgba(99, 102, 241, 0.24)',
              border: '1px solid rgba(129, 140, 248, 0.5)',
              color: '#818cf8',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <LayoutGrid size={14} />
          </div>
        )}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span style={{ fontSize: 12, fontWeight: 600 }}>
              {activeWin ? activeWin.displayName || activeWin.processName : '窗口与进程'}
            </span>
            {nativeTaskbarHidden && (
              <span style={{ fontSize: 9.5, color: '#34d399', fontWeight: 600 }}>已接管</span>
            )}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
            {windows.slice(0, 6).map((w) => (
              <AppIconSquircle
                key={w.id}
                iconDataUrl={w.iconDataUrl}
                label={w.displayName || w.processName}
                size={16}
                active={w.isActive}
              />
            ))}
          </div>
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
          <QuotaRing percent={stats.cpuPercent} color="#38bdf8" size={20} strokeWidth={2.5} />
          <span className="tabular-nums" style={{ fontSize: 10.5, color: 'var(--text-secondary)' }}>
            {stats.cpuPercent}%
          </span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
          <QuotaRing percent={stats.memoryPercent} color="#a78bfa" size={20} strokeWidth={2.5} />
          <span className="tabular-nums" style={{ fontSize: 10.5, color: 'var(--text-secondary)' }}>
            {stats.memoryPercent}%
          </span>
        </div>
      </div>
    </div>
  );
};

/* ==========================================================================
   3. EXPANDED L1 VIEW: Visual-First Graphical Taskbar & Process Center
   ========================================================================== */
export const DesktopHubExpandedView: React.FC<{ ctx: IslandPluginContext }> = ({ ctx }) => {
  const { windows, processes, stats, nativeTaskbarHidden, now, store } = useDesktopSystem();
  useEffect(() => store.retainPolling(), [store]);

  const [section, setSection] = useState<'windows' | 'processes' | 'system'>('windows');
  const [winQuery, setWinQuery] = useState('');
  const [procQuery, setProcQuery] = useState('');

  useEffect(() => {
    if (section !== 'processes') return;
    return store.retainProcessList();
  }, [section, store]);

  const filteredWindows = useMemo(() => {
    const q = winQuery.trim().toLowerCase();
    if (!q) return windows;
    return windows.filter(
      (w) =>
        w.title.toLowerCase().includes(q) ||
        w.processName.toLowerCase().includes(q) ||
        (w.displayName ?? '').toLowerCase().includes(q)
    );
  }, [windows, winQuery]);

  const filteredProcs = useMemo(() => {
    const q = procQuery.trim().toLowerCase();
    if (!q) return processes;
    return processes.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        (p.displayName ?? '').toLowerCase().includes(q) ||
        p.windowTitle.toLowerCase().includes(q)
    );
  }, [processes, procQuery]);

  // Top memory consumers for stacked graphical RAM distribution bar
  const memDistribution = useMemo(() => {
    const totalShown = processes.reduce((sum, p) => sum + Math.max(0, p.memoryMb), 0);
    if (totalShown <= 0) return [];
    const top5 = processes.slice(0, 5).map((p, idx) => ({
      key: p.name,
      label: p.displayName || p.name,
      mb: p.memoryMb,
      pct: Math.max(3, (p.memoryMb / totalShown) * 100),
      color: MEM_PALETTE[idx % MEM_PALETTE.length],
    }));
    const restMb = processes.slice(5).reduce((s, p) => s + Math.max(0, p.memoryMb), 0);
    if (restMb > 0) {
      top5.push({
        key: '_other',
        label: '其他',
        mb: restMb,
        pct: Math.max(3, (restMb / totalShown) * 100),
        color: MEM_PALETTE[5],
      });
    }
    return top5;
  }, [processes]);

  const peakProcMb = useMemo(
    () => Math.max(256, ...processes.map((p) => p.memoryMb)),
    [processes]
  );

  const confirmKillProcess = useCallback(
    (pid: number, label: string, groupName?: string, instanceCount = 1) => {
      const multiNote =
        groupName && instanceCount > 1
          ? `将结束「${label}」全部 ${instanceCount} 个相关进程`
          : `将立即终止进程 PID ${pid}`;
      ctx.confirm({
        title: `结束 ${label}？`,
        message: `${multiNote}，未保存内容可能会丢失。`,
        confirmLabel: '结束进程',
        danger: true,
        onConfirm: () => {
          void store.killProcess(pid, groupName).then((ok) => {
            ctx.pushToast({
              title: ok ? `已结束 ${label}` : `无法结束 ${label}（需管理员权限）`,
              accentColor: ok ? '#34d399' : '#f87171',
              icon: <Skull size={13} color={ok ? '#34d399' : '#f87171'} />,
            });
          });
        },
      });
    },
    [ctx, store]
  );

  const openWindowContextMenu = useCallback(
    (e: React.MouseEvent, win: RunningWindowInfo) => {
      e.preventDefault();
      e.stopPropagation();
      const anchorEl = e.currentTarget as HTMLElement;
      const friendly = win.displayName || win.processName || win.title;

      const items: ContextMenuItem[] = [
        {
          id: 'win-focus',
          label: '切换至前台',
          icon: <ExternalLink size={13} color="#38bdf8" />,
          onSelect: () => {
            void store.runWindowAction(win.id, 'focus', anchorEl);
            if (!ctx.isPinned) ctx.collapse();
          },
        },
        {
          id: 'win-minimize',
          label: win.isMinimized ? '还原窗口' : '最小化',
          icon: <Minimize2 size={13} />,
          onSelect: () => void store.runWindowAction(win.id, win.isMinimized ? 'focus' : 'minimize', anchorEl),
        },
        {
          id: 'win-maximize',
          label: win.isMaximized ? '还原大小' : '最大化',
          icon: <Maximize2 size={13} />,
          onSelect: () => void store.runWindowAction(win.id, 'maximize'),
        },
        {
          id: 'win-topmost',
          label: win.isTopMost ? '取消置顶' : '窗口置顶',
          icon: <Pin size={13} color={win.isTopMost ? '#fbbf24' : undefined} />,
          active: win.isTopMost,
          onSelect: () => void store.runWindowAction(win.id, 'toggle_topmost'),
        },
        ...(win.exePath
          ? [
              {
                id: 'win-pin-dock',
                label: pinnedAppsStore.isPinned({ path: win.exePath, name: friendly })
                  ? '从顶部岛取消固定'
                  : '固定到顶部灵动岛',
                icon: <Pin size={13} color="#34d399" />,
                active: pinnedAppsStore.isPinned({ path: win.exePath, name: friendly }),
                onSelect: async () => {
                  const target = { path: win.exePath!, name: friendly };
                  if (pinnedAppsStore.isPinned(target)) {
                    await pinnedAppsStore.unpinByTarget(target);
                    ctx.pushToast({ title: `已取消固定 ${friendly}`, accentColor: '#94a3b8' });
                  } else {
                    const res = await pinnedAppsStore.pinApp({
                      name: friendly,
                      path: win.exePath!,
                      processHint: win.processName,
                      iconPath: win.exePath!,
                      iconDataUrl: win.iconDataUrl,
                    });
                    ctx.pushToast({
                      title: res.ok ? `已固定 ${friendly} 到顶部灵动岛` : '顶部岛快捷方式已达上限 (10)',
                      accentColor: res.ok ? '#34d399' : '#f59e0b',
                    });
                  }
                },
              },
            ]
          : []),
        {
          id: 'win-close',
          label: '安全关闭窗口',
          icon: <X size={13} color="#fb923c" />,
          dividerBefore: true,
          onSelect: () => {
            void store.runWindowAction(win.id, 'close');
            ctx.pushToast({ title: `已关闭 ${friendly}`, accentColor: '#fb923c' });
          },
        },
      ];

      if (win.pid && win.pid > 4) {
        items.push({
          id: 'win-kill',
          label: `强制结束 ${friendly}`,
          icon: <Skull size={13} />,
          danger: true,
          onSelect: () => confirmKillProcess(win.pid!, friendly, win.processName, 1),
        });
      }

      ctx.openContextMenu({ x: e.clientX, y: e.clientY, anchor: 'cursor', items });
    },
    [ctx, store, confirmKillProcess]
  );

  const openProcessContextMenu = useCallback(
    (e: React.MouseEvent, proc: TopProcessInfo) => {
      e.preventDefault();
      e.stopPropagation();
      const friendly = proc.displayName || proc.name;
      const count = proc.instanceCount ?? 1;
      ctx.openContextMenu({
        x: e.clientX,
        y: e.clientY,
        anchor: 'cursor',
        items: [
          {
            id: 'proc-kill-group',
            label: count > 1 ? `结束全部 ${friendly} (×${count})` : `结束 ${friendly}`,
            icon: <Skull size={13} />,
            danger: true,
            onSelect: () => confirmKillProcess(proc.pid, friendly, proc.name, count),
          },
          {
            id: 'proc-kill-single',
            label: `仅结束主进程 PID ${proc.pid}`,
            icon: <X size={13} color="#fb923c" />,
            onSelect: () => confirmKillProcess(proc.pid, `${friendly} (PID ${proc.pid})`),
          },
          {
            id: 'proc-taskmgr',
            label: '打开任务管理器',
            icon: <Cpu size={13} />,
            dividerBefore: true,
            onSelect: () => void desktopBridge.launchApp('taskmgr'),
          },
        ],
      });
    },
    [ctx, confirmKillProcess]
  );

  const handleToggleNativeTaskbar = async () => {
    const next = !nativeTaskbarHidden;
    await store.setNativeTaskbarHidden(next);
    ctx.pushToast({
      title: next ? '已接管 Windows 任务栏' : '已恢复 Windows 任务栏',
      subtitle: next ? 'Ctrl+Alt+Shift+T 随时恢复' : undefined,
      accentColor: next ? '#34d399' : '#60a5fa',
      icon: <ShieldCheck size={14} color={next ? '#34d399' : '#60a5fa'} />,
    });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {/* Top Bar: Calendar Chip + 3 Visual Sub-Tabs + Refresh & Show Desktop */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <button
          type="button"
          className="glass-subcard glass-subcard-interactive"
          onClick={() =>
            ctx.pushDetail({
              id: 'calendar',
              title: '日历与时钟',
              subtitle: formatDateCn(now),
            })
          }
          style={{
            padding: '5px 10px',
            borderRadius: 13,
            display: 'flex',
            alignItems: 'center',
            gap: 7,
            color: 'var(--text-primary)',
          }}
        >
          <CalendarIcon size={13.5} color="#38bdf8" />
          <div style={{ textAlign: 'left' }}>
            <div className="tabular-nums" style={{ fontSize: 13.5, fontWeight: 700, lineHeight: 1.1 }}>
              {formatClock(now)}
            </div>
            <div style={{ fontSize: 9.5, color: 'var(--text-secondary)' }}>{formatDateCn(now)}</div>
          </div>
          <ChevronRight size={11} style={{ color: 'var(--text-muted)' }} />
        </button>

        <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
          <div
            style={{
              display: 'inline-flex',
              padding: 3,
              borderRadius: 999,
              background: 'var(--glass-card-bg)',
              border: '1px solid var(--glass-card-border)',
            }}
          >
            {(
              [
                { id: 'windows', label: `窗口 ${windows.length}` },
                { id: 'processes', label: '进程' },
                { id: 'system', label: '控制中心' },
              ] as const
            ).map((t) => {
              const active = section === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setSection(t.id)}
                  style={{
                    position: 'relative',
                    height: 22,
                    padding: '0 9px',
                    borderRadius: 999,
                    border: 'none',
                    background: 'transparent',
                    color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                    fontSize: 11,
                    fontWeight: active ? 600 : 500,
                    whiteSpace: 'nowrap',
                    cursor: 'pointer',
                  }}
                >
                  {active && (
                    <motion.span
                      layoutId="desktop-hub-section-pill"
                      transition={SPRING_SNAPPY}
                      style={{
                        position: 'absolute',
                        inset: 0,
                        borderRadius: 999,
                        background: 'var(--accent-pill-bg)',
                        zIndex: 0,
                      }}
                    />
                  )}
                  <span style={{ position: 'relative', zIndex: 1 }}>{t.label}</span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            className="glass-icon-btn"
            title="刷新"
            onClick={() => {
              void store.pollAll();
              if (section === 'processes') void store.pollProcesses();
            }}
          >
            <RefreshCw size={12.5} />
          </button>

          <button
            type="button"
            className="glass-icon-btn"
            title="显示桌面 (Win+D)"
            onClick={() => void desktopBridge.showDesktop()}
          >
            <Monitor size={12.5} />
          </button>
        </div>
      </div>

      {/* TAB 1: VISUAL 2-COLUMN WINDOW APP CARDS (Real Native App Icons!) */}
      {section === 'windows' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {windows.length > 6 && (
            <div style={{ position: 'relative' }}>
              <Search size={12} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
              <input
                className="glass-input"
                placeholder="筛选窗口..."
                value={winQuery}
                onChange={(e) => setWinQuery(e.target.value)}
                style={{ height: 28, paddingLeft: 28, fontSize: 11.5 }}
              />
            </div>
          )}

          {filteredWindows.length === 0 ? (
            <div
              className="glass-subcard"
              style={{
                padding: '22px 14px',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 8,
                color: 'var(--text-muted)',
              }}
            >
              <Monitor size={24} style={{ opacity: 0.45 }} />
              <span style={{ fontSize: 11.5 }}>暂无可见窗口</span>
            </div>
          ) : (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                gap: 7,
              }}
            >
              {filteredWindows.map((win) => {
                const friendly = win.displayName || win.processName || '应用';
                const statusDotColor = win.isTopMost
                  ? '#fbbf24'
                  : win.isActive
                    ? '#38bdf8'
                    : win.isMinimized
                      ? '#64748b'
                      : '#34d399';
                const memMb = win.memoryMb ?? 0;

                return (
                  <motion.div
                    key={win.id}
                    layout
                    whileHover={{ y: -1 }}
                    transition={SPRING_SNAPPY}
                    role="button"
                    tabIndex={0}
                    title={`${friendly}\n${win.title}${win.pid ? ` · PID ${win.pid}` : ''}\n左键切换 · 右键更多操作`}
                    onClick={(e) => {
                      void store.runWindowAction(win.id, 'toggle_focus', e.currentTarget);
                      if (!win.isActive && !ctx.isPinned) ctx.collapse();
                    }}
                    onContextMenu={(e) => openWindowContextMenu(e, win)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        void store.runWindowAction(win.id, 'focus', e.currentTarget);
                      }
                    }}
                    className="glass-subcard glass-subcard-interactive"
                    style={{
                      padding: '8px 9px',
                      borderRadius: 14,
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      borderColor: win.isActive ? 'rgba(56, 189, 248, 0.65)' : undefined,
                      background: win.isActive ? 'rgba(56, 189, 248, 0.1)' : undefined,
                    }}
                  >
                    <AppIconSquircle
                      iconDataUrl={win.iconDataUrl}
                      label={friendly}
                      size={34}
                      active={win.isActive}
                      dimmed={win.isMinimized}
                      badgeColor={statusDotColor}
                    />

                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                        <span
                          style={{
                            fontSize: 12,
                            fontWeight: 600,
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                          }}
                        >
                          {friendly}
                        </span>
                        {win.isTopMost && <Pin size={10} color="#fbbf24" style={{ flexShrink: 0 }} />}
                      </div>
                      <div
                        style={{
                          fontSize: 10,
                          color: 'var(--text-muted)',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          marginTop: 1,
                        }}
                      >
                        {win.title}
                      </div>
                      {memMb > 0 && (
                        <div style={{ display: 'flex', alignItems: 'center', gap: 5, marginTop: 4 }}>
                          <div style={{ flex: 1 }}>
                            <LiquidProgressBar
                              percent={Math.min(100, Math.round((memMb / 1200) * 100))}
                              color={getMemHeatColor(memMb)}
                              height={3}
                            />
                          </div>
                          <span className="tabular-nums" style={{ fontSize: 9.5, color: 'var(--text-muted)', flexShrink: 0 }}>
                            {formatMemoryShort(memMb)}
                          </span>
                        </div>
                      )}
                    </div>

                    {/* Visual 1-Click Minimize & Close Buttons */}
                    <div
                      style={{ display: 'flex', flexDirection: 'column', gap: 3, flexShrink: 0 }}
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        className="glass-icon-btn"
                        style={{ width: 21, height: 21, color: '#fb7185' }}
                        title="关闭窗口"
                        onClick={() => {
                          void store.runWindowAction(win.id, 'close');
                          ctx.pushToast({ title: `已关闭 ${friendly}`, accentColor: '#fb923c' });
                        }}
                      >
                        <X size={11.5} />
                      </button>
                      <button
                        type="button"
                        className="glass-icon-btn"
                        style={{ width: 21, height: 21 }}
                        title={win.isMinimized ? '还原' : '最小化'}
                        onClick={(e) => void store.runWindowAction(win.id, win.isMinimized ? 'focus' : 'minimize', e.currentTarget)}
                      >
                        <Minimize2 size={10} />
                      </button>
                    </div>
                  </motion.div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: GRAPHICAL MEMORY DISTRIBUTION + VISUAL ICON PROCESS GRID */}
      {section === 'processes' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {/* Visual Stacked Memory Breakdown Bar */}
          {memDistribution.length > 0 && (
            <div className="glass-subcard" style={{ padding: '8px 10px', borderRadius: 14, display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 10.5 }}>
                <span style={{ color: 'var(--text-secondary)', fontWeight: 600 }}>内存占用分布</span>
                <span className="tabular-nums" style={{ color: 'var(--text-muted)' }}>
                  {stats.memoryUsedGb} / {stats.memoryTotalGb} GB ({stats.memoryPercent}%)
                </span>
              </div>
              <div
                style={{
                  height: 8,
                  borderRadius: 999,
                  overflow: 'hidden',
                  display: 'flex',
                  gap: 2,
                  background: 'rgba(148,163,184,0.14)',
                }}
              >
                {memDistribution.map((seg) => (
                  <div
                    key={seg.key}
                    title={`${seg.label}: ${formatMemoryShort(seg.mb)}`}
                    style={{
                      width: `${seg.pct}%`,
                      height: '100%',
                      background: seg.color,
                      borderRadius: 999,
                      boxShadow: `0 0 8px ${seg.color}55`,
                    }}
                  />
                ))}
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 10px' }}>
                {memDistribution.slice(0, 4).map((seg) => (
                  <span key={seg.key} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 10, color: 'var(--text-secondary)' }}>
                    <span style={{ width: 6, height: 6, borderRadius: 999, background: seg.color }} />
                    <span style={{ maxWidth: 84, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {seg.label}
                    </span>
                    <strong className="tabular-nums" style={{ color: 'var(--text-primary)' }}>
                      {formatMemoryShort(seg.mb)}
                    </strong>
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Compact Search + Task Manager Icon */}
          <div style={{ display: 'flex', gap: 6 }}>
            <div style={{ position: 'relative', flex: 1 }}>
              <Search size={12} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
              <input
                className="glass-input"
                placeholder="搜软件图标 / 名称..."
                value={procQuery}
                onChange={(e) => setProcQuery(e.target.value)}
                style={{ height: 28, paddingLeft: 28, fontSize: 11.5 }}
              />
            </div>
            <button
              type="button"
              className="glass-icon-btn"
              style={{ width: 28, height: 28 }}
              title="打开 Windows 任务管理器"
              onClick={() => void desktopBridge.launchApp('taskmgr')}
            >
              <Cpu size={13} />
            </button>
          </div>

          {/* 2-Column Visual App Process Cards (Real Native Icons + Memory Bar + 1-Click Kill) */}
          {filteredProcs.length === 0 ? (
            <div className="glass-subcard" style={{ padding: '18px 14px', textAlign: 'center', fontSize: 11.5, color: 'var(--text-muted)' }}>
              暂无匹配进程
            </div>
          ) : (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                gap: 7,
              }}
            >
              {filteredProcs.map((proc) => {
                const friendly = proc.displayName || proc.name;
                const count = proc.instanceCount ?? 1;
                const heat = getMemHeatColor(proc.memoryMb);
                const pct = Math.max(4, Math.min(100, Math.round((proc.memoryMb / peakProcMb) * 100)));

                return (
                  <div
                    key={`${proc.name}-${proc.pid}`}
                    title={`${friendly} (${proc.name}.exe)\n内存 ${proc.memoryMb} MB · ${count} 个进程 · PID ${proc.pid}${proc.windowTitle ? `\n${proc.windowTitle}` : ''}`}
                    onContextMenu={(e) => openProcessContextMenu(e, proc)}
                    className="glass-subcard"
                    style={{
                      padding: '8px 9px',
                      borderRadius: 14,
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                    }}
                  >
                    <AppIconSquircle
                      iconDataUrl={proc.iconDataUrl}
                      label={friendly}
                      size={32}
                      badgeColor={proc.hasWindow ? '#38bdf8' : '#a78bfa'}
                    />

                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                        <span
                          style={{
                            fontSize: 11.5,
                            fontWeight: 600,
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                          }}
                        >
                          {friendly}
                        </span>
                        {count > 1 && (
                          <span
                            className="tabular-nums"
                            style={{
                              fontSize: 9,
                              padding: '0 4px',
                              borderRadius: 999,
                              background: 'var(--glass-card-bg)',
                              color: 'var(--text-muted)',
                              flexShrink: 0,
                            }}
                          >
                            ×{count}
                          </span>
                        )}
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: 5, marginTop: 5 }}>
                        <div style={{ flex: 1 }}>
                          <LiquidProgressBar percent={pct} color={heat} height={4} />
                        </div>
                        <span
                          className="tabular-nums"
                          style={{
                            fontSize: 10,
                            fontWeight: 700,
                            color: proc.memoryMb >= 700 ? heat : 'var(--text-secondary)',
                            flexShrink: 0,
                          }}
                        >
                          {formatMemoryShort(proc.memoryMb)}
                        </span>
                      </div>
                    </div>

                    <button
                      type="button"
                      className="glass-icon-btn"
                      style={{
                        width: 25,
                        height: 25,
                        color: '#fb7185',
                        borderColor: 'rgba(251, 113, 133, 0.28)',
                        background: 'rgba(244, 63, 94, 0.1)',
                        flexShrink: 0,
                      }}
                      title={count > 1 ? `结束 ${friendly} 全部 ${count} 个进程` : `结束 ${friendly}`}
                      onClick={() => confirmKillProcess(proc.pid, friendly, proc.name, count)}
                    >
                      <Power size={12} />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: APPLE-STYLE GRAPHICAL CONTROL CENTER (Radial Gauges + Tactile Controls + Icon Grid) */}
      {section === 'system' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
          {/* 3 Visual Radial Telemetry Rings */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 7 }}>
            <div className="glass-subcard" style={{ padding: '10px 8px', borderRadius: 15, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 5 }}>
              <QuotaRing
                percent={stats.cpuPercent}
                color={stats.cpuPercent >= 80 ? '#fb7185' : '#38bdf8'}
                size={46}
                strokeWidth={4}
                label={`${stats.cpuPercent}%`}
              />
              <span style={{ fontSize: 10.5, fontWeight: 600, color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: 3 }}>
                <Cpu size={11} color="#38bdf8" /> CPU
              </span>
            </div>

            <div className="glass-subcard" style={{ padding: '10px 8px', borderRadius: 15, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 5 }}>
              <QuotaRing
                percent={stats.memoryPercent}
                color={stats.memoryPercent >= 85 ? '#fbbf24' : '#a78bfa'}
                size={46}
                strokeWidth={4}
                label={`${stats.memoryPercent}%`}
              />
              <span className="tabular-nums" style={{ fontSize: 10.5, fontWeight: 600, color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: 3 }}>
                <HardDrive size={11} color="#a78bfa" /> {stats.memoryUsedGb}G
              </span>
            </div>

            <div className="glass-subcard" style={{ padding: '10px 8px', borderRadius: 15, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 5 }}>
              <QuotaRing
                percent={stats.batteryPercent ?? 100}
                color={stats.batteryPercent !== null && stats.batteryPercent <= 20 ? '#f87171' : '#34d399'}
                size={46}
                strokeWidth={4}
                label={stats.batteryPercent !== null ? `${stats.batteryPercent}%` : 'AC'}
              />
              <span style={{ fontSize: 10.5, fontWeight: 600, color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: 4 }}>
                <BatteryStatusIcon percent={stats.batteryPercent} charging={stats.isCharging} size={11.5} />
                {stats.wifiConnected ? <Wifi size={11} color="#34d399" /> : <WifiOff size={11} color="#f87171" />}
              </span>
            </div>
          </div>

          {/* Tactile Liquid Volume Slider Pill */}
          <div className="glass-subcard" style={{ padding: '8px 10px', borderRadius: 14, display: 'flex', alignItems: 'center', gap: 10 }}>
            <button
              type="button"
              className="glass-icon-btn"
              title={stats.isMuted ? '取消静音' : '静音'}
              onClick={() => void store.toggleMute()}
            >
              {stats.isMuted || stats.volumePercent === 0 ? (
                <VolumeX size={13} color="#f87171" />
              ) : stats.volumePercent < 50 ? (
                <Volume1 size={13} color="#38bdf8" />
              ) : (
                <Volume2 size={13} color="#38bdf8" />
              )}
            </button>
            <input
              type="range"
              min={0}
              max={100}
              value={stats.isMuted ? 0 : stats.volumePercent}
              onChange={(e) => void store.setVolume(Number(e.target.value))}
              style={{ flex: 1, accentColor: '#38bdf8', cursor: 'pointer' }}
              aria-label="系统音量"
            />
            <span className="tabular-nums" style={{ fontSize: 11.5, fontWeight: 700, minWidth: 32, textAlign: 'right' }}>
              {stats.isMuted ? '静音' : `${stats.volumePercent}%`}
            </span>
          </div>

          {/* 4x2 Visual Quick App Launcher Icons */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6 }}>
            {QUICK_APPS.map((app) => (
              <motion.button
                key={app.id}
                type="button"
                whileHover={{ y: -2, scale: 1.03 }}
                whileTap={{ scale: 0.94 }}
                transition={SPRING_SNAPPY}
                onClick={(e) => {
                  if (desktopBridge.isElectron) {
                    void desktopBridge.animateLaunchApp(app.target, undefined, getElementPhysicalScreenRect(e.currentTarget));
                  } else {
                    void desktopBridge.launchApp(app.target);
                  }
                  ctx.pushToast({ title: `启动 ${app.name}`, accentColor: app.color });
                }}
                className="glass-subcard glass-subcard-interactive"
                style={{
                  padding: '8px 4px',
                  borderRadius: 13,
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: 5,
                  color: 'var(--text-primary)',
                }}
              >
                <div style={{ width: 28, height: 28, borderRadius: 9, background: app.bg, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <app.icon size={14} color={app.color} />
                </div>
                <span style={{ fontSize: 10, fontWeight: 600, whiteSpace: 'nowrap' }}>{app.name}</span>
              </motion.button>
            ))}
          </div>

          {/* Compact Graphical Action Strip: Taskbar Takeover + Lock + Sleep + Quit */}
          <div style={{ display: 'grid', gridTemplateColumns: desktopBridge.isElectron ? '1.6fr 1fr 1fr 1fr' : '1.6fr 1fr 1fr', gap: 6 }}>
            <button
              type="button"
              role="switch"
              aria-checked={nativeTaskbarHidden}
              title="接管任务栏（紧急恢复热键 Ctrl+Alt+Shift+T）"
              onClick={() => void handleToggleNativeTaskbar()}
              className="glass-subcard glass-subcard-interactive"
              style={{
                padding: '7px 9px',
                borderRadius: 13,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 6,
                borderColor: nativeTaskbarHidden ? 'rgba(52, 211, 153, 0.65)' : undefined,
                background: nativeTaskbarHidden ? 'rgba(16, 185, 129, 0.16)' : undefined,
                color: nativeTaskbarHidden ? '#34d399' : 'var(--text-primary)',
                fontSize: 11,
                fontWeight: 600,
              }}
            >
              <ShieldCheck size={13.5} />
              <span>{nativeTaskbarHidden ? '已接管任务栏' : '接管任务栏'}</span>
            </button>

            <button
              type="button"
              className="glass-subcard glass-subcard-interactive"
              style={{ padding: '7px 6px', borderRadius: 13, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 5, fontSize: 11, fontWeight: 600, color: 'var(--text-primary)' }}
              onClick={() =>
                ctx.confirm({
                  title: '锁定屏幕？',
                  message: '立即锁定当前 Windows 会话。',
                  confirmLabel: '锁屏',
                  onConfirm: () => void desktopBridge.systemPower('lock'),
                })
              }
            >
              <Lock size={12.5} color="#60a5fa" />
              <span>锁屏</span>
            </button>

            <button
              type="button"
              className="glass-subcard glass-subcard-interactive"
              style={{ padding: '7px 6px', borderRadius: 13, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 5, fontSize: 11, fontWeight: 600, color: 'var(--text-primary)' }}
              onClick={() =>
                ctx.confirm({
                  title: '进入睡眠？',
                  message: '挂起进入低功耗睡眠状态。',
                  confirmLabel: '睡眠',
                  danger: true,
                  onConfirm: () => void desktopBridge.systemPower('sleep'),
                })
              }
            >
              <Moon size={12.5} color="#a78bfa" />
              <span>睡眠</span>
            </button>

            {desktopBridge.isElectron && (
              <button
                type="button"
                className="glass-subcard glass-subcard-interactive"
                style={{
                  padding: '7px 6px',
                  borderRadius: 13,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 5,
                  fontSize: 11,
                  fontWeight: 600,
                  color: '#fb7185',
                  borderColor: 'rgba(251, 113, 133, 0.35)',
                }}
                onClick={() =>
                  ctx.confirm({
                    title: '退出 Liquid Island？',
                    message: nativeTaskbarHidden
                      ? '退出时会自动恢复 Windows 原生任务栏。'
                      : '确认关闭灵动岛程序？',
                    confirmLabel: '退出',
                    danger: true,
                    onConfirm: () => desktopBridge.quitApp(),
                  })
                }
              >
                <Power size={12.5} />
                <span>退出</span>
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

/* ==========================================================================
   4. LEVEL-2 DETAIL VIEW: Interactive Monthly Calendar
   ========================================================================== */
export const DesktopHubDetailView: React.FC<{ route: IslandDetailRoute }> = () => {
  const [liveNow, setLiveNow] = useState(() => new Date());
  const [viewYear, setViewYear] = useState(liveNow.getFullYear());
  const [viewMonth, setViewMonth] = useState(liveNow.getMonth());

  useEffect(() => {
    const t = window.setInterval(() => setLiveNow(new Date()), 1000);
    return () => window.clearInterval(t);
  }, []);

  const firstDayOfWeek = new Date(viewYear, viewMonth, 1).getDay();
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
  const cells: (number | null)[] = [
    ...Array.from({ length: firstDayOfWeek }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];

  const isToday = (day: number) =>
    viewYear === liveNow.getFullYear() && viewMonth === liveNow.getMonth() && day === liveNow.getDate();

  const shiftMonth = (delta: number) => {
    const next = new Date(viewYear, viewMonth + delta, 1);
    setViewYear(next.getFullYear());
    setViewMonth(next.getMonth());
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div className="glass-subcard" style={{ padding: '12px 14px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div>
          <div className="tabular-nums" style={{ fontSize: 26, fontWeight: 700, lineHeight: 1.1 }}>
            {formatClock(liveNow)}
            <span style={{ fontSize: 13, color: 'var(--text-muted)', marginLeft: 4 }}>
              :{String(liveNow.getSeconds()).padStart(2, '0')}
            </span>
          </div>
          <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginTop: 2 }}>
            {liveNow.getFullYear()}年{formatDateCn(liveNow)}
          </div>
        </div>
        <button
          type="button"
          className="glass-pill-btn"
          onClick={() => {
            setViewYear(liveNow.getFullYear());
            setViewMonth(liveNow.getMonth());
          }}
        >
          今天
        </button>
      </div>

      <div className="glass-subcard" style={{ padding: '12px 14px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
          <span style={{ fontSize: 13, fontWeight: 600 }}>
            {viewYear}年 {viewMonth + 1}月
          </span>
          <div style={{ display: 'flex', gap: 4 }}>
            <button type="button" className="glass-icon-btn" onClick={() => shiftMonth(-1)} aria-label="上个月">
              <ChevronLeft size={13} />
            </button>
            <button type="button" className="glass-icon-btn" onClick={() => shiftMonth(1)} aria-label="下个月">
              <ChevronRight size={13} />
            </button>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 4, textAlign: 'center' }}>
          {['日', '一', '二', '三', '四', '五', '六'].map((d) => (
            <div key={d} style={{ fontSize: 10.5, color: 'var(--text-muted)', paddingBottom: 4 }}>
              {d}
            </div>
          ))}
          {cells.map((day, idx) => (
            <div
              key={idx}
              className="tabular-nums"
              style={{
                height: 28,
                borderRadius: 9,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: 12,
                fontWeight: day && isToday(day) ? 700 : 500,
                background: day && isToday(day) ? 'linear-gradient(135deg, #3b82f6, #6366f1)' : 'transparent',
                color: day && isToday(day) ? '#ffffff' : 'var(--text-primary)',
              }}
            >
              {day ?? ''}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
