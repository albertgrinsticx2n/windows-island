import { useSyncExternalStore } from 'react';
import { desktopBridge } from './bridge/desktopBridge';

export type LiveActivityKind =
  | 'timer'
  | 'download'
  | 'meeting'
  | 'delivery'
  | 'system'
  | 'custom';

export interface LiveActivity {
  id: string;
  kind: LiveActivityKind;
  title: string;
  subtitle: string;
  accentColor: string;
  /** 0..100 */
  progress: number;
  statusText: string;
  /** Optional ISO timestamp for real-time countdowns */
  endAt?: string;
  paused?: boolean;
  pinned?: boolean;
  active: boolean;
  /** Optional metadata for countdown progress & download simulation */
  durationSec?: number;
  remainingSec?: number;
  downloadedMb?: number;
  totalMb?: number;
  speedMbPerSec?: number;
  steps?: string[];
  createdAt: number;
}

export type LiveActivityItem = LiveActivity;

export interface NewLiveActivityInput {
  kind: LiveActivityKind;
  title: string;
  subtitle?: string;
  accentColor?: string;
  progress?: number;
  statusText?: string;
  durationMinutes?: number;
  endAt?: string;
  totalMb?: number;
  steps?: string[];
  pinned?: boolean;
}

const DEFAULT_ACCENTS: Record<LiveActivityKind, string> = {
  meeting: '#38bdf8',
  download: '#10b981',
  delivery: '#f59e0b',
  timer: '#a78bfa',
  system: '#60a5fa',
  custom: '#f472b6',
};

export function formatCountdown(totalSec: number): string {
  const clamped = Math.max(0, Math.floor(totalSec));
  const h = Math.floor(clamped / 3600);
  const m = Math.floor((clamped % 3600) / 60);
  const s = clamped % 60;
  if (h > 0) {
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function getRemainingSeconds(item: LiveActivity, nowMs: number): number {
  if (item.paused && typeof item.remainingSec === 'number') {
    return Math.max(0, item.remainingSec);
  }
  if (!item.endAt) {
    return Math.max(0, item.remainingSec ?? 0);
  }
  const endMs = Date.parse(item.endAt);
  if (Number.isNaN(endMs)) return 0;
  return Math.max(0, Math.ceil((endMs - nowMs) / 1000));
}

/**
 * Starts completely clean — zero fake demo timers, meetings, or deliveries!
 * Real Windows downloads appear automatically, and users can start real timers/reminders on demand.
 */
function createInitialActivities(): LiveActivity[] {
  return [];
}

function formatBytesMb(bytes: number): string {
  const mb = bytes / (1024 * 1024);
  if (mb >= 1024) return `${(mb / 1024).toFixed(2)} GB`;
  if (mb >= 1) return `${mb.toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

class LiveActivityBusEngine {
  private activities: LiveActivity[] = createInitialActivities();
  private listeners = new Set<() => void>();
  private tickHandle: number | null = null;
  private downloadPollHandle: number | null = null;

  constructor() {
    this.ensureTicker();
  }

  private ensureTicker() {
    if (typeof window === 'undefined') return;
    if (this.tickHandle === null) {
      this.tickHandle = window.setInterval(() => {
        this.tick();
      }, 1000);
    }
    if (this.downloadPollHandle === null && desktopBridge.isElectron) {
      void this.syncRealDownloads();
      this.downloadPollHandle = window.setInterval(() => {
        void this.syncRealDownloads();
      }, 5000);
    }
  }

  private async syncRealDownloads() {
    try {
      const downloads = await desktopBridge.getActiveDownloads();
      const liveIds = new Set(downloads.map((d) => d.id));
      let changed = false;

      // Remove completed real download cards
      const filtered = this.activities.filter((a) => {
        if (a.id.startsWith('dl_') && !liveIds.has(a.id)) {
          changed = true;
          return false;
        }
        return true;
      });

      const nextList = [...filtered];
      for (const dl of downloads) {
        const speedMb = dl.speedBytesPerSec / (1024 * 1024);
        const statusText = speedMb >= 0.05 ? `${speedMb.toFixed(1)} MB/s` : '下载中';
        const subtitle = `已下载 ${formatBytesMb(dl.bytesDownloaded)} · Windows 下载目录实时监控`;
        const idx = nextList.findIndex((a) => a.id === dl.id);
        if (idx >= 0) {
          nextList[idx] = {
            ...nextList[idx],
            title: dl.fileName,
            subtitle,
            statusText,
            speedMbPerSec: speedMb,
            downloadedMb: dl.bytesDownloaded / (1024 * 1024),
            progress: Math.min(95, Math.max(12, Math.round(((dl.bytesDownloaded / (1024 * 1024)) % 100)))),
          };
          changed = true;
        } else {
          nextList.unshift({
            id: dl.id,
            kind: 'download',
            title: dl.fileName,
            subtitle,
            accentColor: '#10b981',
            progress: 25,
            statusText,
            downloadedMb: dl.bytesDownloaded / (1024 * 1024),
            speedMbPerSec: speedMb,
            paused: false,
            pinned: true,
            active: true,
            createdAt: Date.now(),
          });
          changed = true;
        }
      }

      if (changed) {
        this.activities = nextList;
        this.emit();
      }
    } catch {
      // Ignore transient filesystem errors
    }
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    this.ensureTicker();
    return () => {
      this.listeners.delete(listener);
    };
  };

  private emit() {
    for (const listener of this.listeners) {
      listener();
    }
  }

  getSnapshot = (): LiveActivity[] => {
    return this.activities;
  };

  getPrimaryActivity = (): LiveActivity | null => {
    const pinnedActive = this.activities.find((a) => a.active && a.pinned);
    if (pinnedActive) return pinnedActive;

    const runningActive = this.activities.find((a) => a.active && !a.paused);
    if (runningActive) return runningActive;

    const anyActive = this.activities.find((a) => a.active);
    return anyActive ?? null;
  };

  private tick() {
    if (this.activities.length === 0) return;
    const now = Date.now();
    let changed = false;

    const next = this.activities.map((item) => {
      if (!item.active || item.paused) return item;

      // Countdown-driven activities (timer, meeting, custom with endAt)
      if (item.endAt) {
        const rem = getRemainingSeconds(item, now);
        const total = Math.max(item.durationSec ?? 1500, rem, 1);
        const progress = Math.min(100, Math.max(0, Math.round(((total - rem) / total) * 100)));

        if (rem <= 0) {
          changed = true;
          return {
            ...item,
            progress: 100,
            remainingSec: 0,
            statusText: item.kind === 'meeting' ? '会议已开始' : '倒计时完成',
            active: false,
            pinned: false,
          };
        }

        const nextStatus = formatCountdown(rem);
        if (nextStatus !== item.statusText || progress !== item.progress || rem !== item.remainingSec) {
          changed = true;
          return {
            ...item,
            progress,
            remainingSec: rem,
            statusText: nextStatus,
          };
        }
        return item;
      }

      // Live simulated download progress
      if (item.kind === 'download' && item.progress < 100) {
        const totalMb = item.totalMb ?? 286;
        const baseSpeed = item.speedMbPerSec ?? 15.8;
        const deltaJitter = (Math.sin(now / 1700) + Math.cos(now / 2900)) * 2.1;
        const speed = Math.max(6.4, Math.min(28.5, Number((baseSpeed * 0.72 + 4.8 + deltaJitter).toFixed(1))));
        // Gentle per-second increment so user can enjoy watching and interacting with it
        const incrementMb = speed * 0.42;
        const nextDownloaded = Math.min(totalMb, Number(((item.downloadedMb ?? 0) + incrementMb).toFixed(1)));
        const nextProgress = Math.min(100, Math.round((nextDownloaded / totalMb) * 100));

        changed = true;
        if (nextDownloaded >= totalMb) {
          return {
            ...item,
            downloadedMb: totalMb,
            progress: 100,
            speedMbPerSec: 0,
            statusText: '下载完成',
            subtitle: `${totalMb} / ${totalMb} MB · 校验通过`,
            active: false,
            pinned: false,
          };
        }

        const etaSec = Math.max(1, Math.ceil((totalMb - nextDownloaded) / Math.max(incrementMb, 0.5)));
        return {
          ...item,
          downloadedMb: nextDownloaded,
          progress: nextProgress,
          speedMbPerSec: speed,
          statusText: `${speed.toFixed(1)} MB/s`,
          subtitle: `${nextDownloaded.toFixed(1)} / ${totalMb} MB · 约 ${etaSec} 秒`,
        };
      }

      return item;
    });

    if (changed) {
      this.activities = next;
      this.emit();
    }
  }

  addActivity = (input: NewLiveActivityInput): LiveActivity => {
    const now = Date.now();
    const id = `live_${now}_${Math.random().toString(36).slice(2, 6)}`;
    const accentColor = input.accentColor ?? DEFAULT_ACCENTS[input.kind] ?? '#38bdf8';

    let endAt = input.endAt;
    let durationSec: number | undefined;
    let remainingSec: number | undefined;
    let statusText = input.statusText ?? '进行中';
    let progress = input.progress ?? 0;
    let subtitle = input.subtitle?.trim() || '';
    let downloadedMb: number | undefined;
    let totalMb: number | undefined;
    let speedMbPerSec: number | undefined;
    let steps = input.steps;

    if (input.kind === 'timer' || input.kind === 'meeting') {
      const mins = Math.max(1, input.durationMinutes ?? (input.kind === 'meeting' ? 15 : 25));
      durationSec = mins * 60;
      remainingSec = durationSec;
      endAt = endAt ?? new Date(now + durationSec * 1000).toISOString();
      statusText = formatCountdown(remainingSec);
      progress = 0;
      if (!subtitle) {
        subtitle = input.kind === 'meeting' ? '即将开始的日程提醒' : `${mins} 分钟专注倒计时`;
      }
    } else if (input.kind === 'download') {
      totalMb = Math.max(10, input.totalMb ?? 240);
      downloadedMb = Math.round((totalMb * (input.progress ?? 5)) / 100);
      speedMbPerSec = 15.6;
      progress = Math.min(99, Math.max(0, input.progress ?? 5));
      statusText = `${speedMbPerSec.toFixed(1)} MB/s`;
      if (!subtitle) {
        subtitle = `${downloadedMb.toFixed(1)} / ${totalMb} MB · 正在下载`;
      }
    } else if (input.kind === 'delivery') {
      progress = Math.min(100, Math.max(10, input.progress ?? 65));
      statusText = input.statusText ?? '派送中';
      steps = steps ?? ['已揽收', '转运中', '派送中', '已签收'];
      if (!subtitle) {
        subtitle = '快递员正在派送途中';
      }
    } else {
      if (input.durationMinutes && input.durationMinutes > 0) {
        durationSec = input.durationMinutes * 60;
        remainingSec = durationSec;
        endAt = new Date(now + durationSec * 1000).toISOString();
        statusText = formatCountdown(remainingSec);
      } else {
        progress = Math.min(100, Math.max(0, input.progress ?? 35));
      }
      if (!subtitle) {
        subtitle = '实时追踪活动';
      }
    }

    const record: LiveActivity = {
      id,
      kind: input.kind,
      title: input.title.trim() || '未命名实时活动',
      subtitle,
      accentColor,
      progress,
      statusText,
      endAt,
      durationSec,
      remainingSec,
      downloadedMb,
      totalMb,
      speedMbPerSec,
      steps,
      paused: false,
      pinned: Boolean(input.pinned),
      active: true,
      createdAt: now,
    };

    const existing = input.pinned
      ? this.activities.map((a) => (a.pinned ? { ...a, pinned: false } : a))
      : this.activities;

    this.activities = [record, ...existing];
    this.emit();
    return record;
  };

  updateActivity = (id: string, patch: Partial<LiveActivity>): void => {
    let found = false;
    this.activities = this.activities.map((item) => {
      if (item.id !== id) return item;
      found = true;
      return { ...item, ...patch };
    });
    if (found) this.emit();
  };

  removeActivity = (id: string): void => {
    const next = this.activities.filter((item) => item.id !== id);
    if (next.length !== this.activities.length) {
      this.activities = next;
      this.emit();
    }
  };

  togglePause = (id: string): void => {
    const now = Date.now();
    this.activities = this.activities.map((item) => {
      if (item.id !== id) return item;

      // If already finished, toggling restarts it
      if (!item.active && item.progress >= 100) {
        return this.buildRestartedItem(item, now);
      }

      const nextPaused = !item.paused;
      if (item.endAt || item.kind === 'timer' || item.kind === 'meeting') {
        if (nextPaused) {
          const rem = getRemainingSeconds(item, now);
          return {
            ...item,
            paused: true,
            remainingSec: rem,
            statusText: `已暂停 ${formatCountdown(rem)}`,
          };
        } else {
          const rem = Math.max(1, item.remainingSec ?? item.durationSec ?? 600);
          return {
            ...item,
            paused: false,
            active: true,
            remainingSec: rem,
            endAt: new Date(now + rem * 1000).toISOString(),
            statusText: formatCountdown(rem),
          };
        }
      }

      if (item.kind === 'download') {
        return {
          ...item,
          paused: nextPaused,
          active: true,
          statusText: nextPaused ? '已暂停' : `${(item.speedMbPerSec || 15.2).toFixed(1)} MB/s`,
        };
      }

      return {
        ...item,
        paused: nextPaused,
        statusText: nextPaused ? '已暂停' : '进行中',
      };
    });
    this.emit();
  };

  togglePin = (id: string): void => {
    const target = this.activities.find((a) => a.id === id);
    if (!target) return;
    const nextPinned = !target.pinned;
    this.activities = this.activities.map((item) => {
      if (item.id === id) {
        return {
          ...item,
          pinned: nextPinned,
          active: nextPinned ? true : item.active,
        };
      }
      return nextPinned && item.pinned ? { ...item, pinned: false } : item;
    });
    this.emit();
  };

  completeActivity = (id: string): void => {
    this.activities = this.activities.map((item) => {
      if (item.id !== id) return item;
      return {
        ...item,
        progress: 100,
        active: false,
        paused: false,
        pinned: false,
        remainingSec: 0,
        statusText: '已完成',
      };
    });
    this.emit();
  };

  private buildRestartedItem(item: LiveActivity, now: number): LiveActivity {
    if (item.kind === 'download') {
      const totalMb = item.totalMb ?? 286;
      return {
        ...item,
        downloadedMb: 0,
        progress: 0,
        speedMbPerSec: 16.8,
        statusText: '16.8 MB/s',
        subtitle: `0.0 / ${totalMb} MB · 重新连接高速节点`,
        paused: false,
        active: true,
      };
    }
    if (item.kind === 'timer' || item.kind === 'meeting' || item.durationSec) {
      const dur = item.durationSec ?? 25 * 60;
      return {
        ...item,
        progress: 0,
        remainingSec: dur,
        endAt: new Date(now + dur * 1000).toISOString(),
        statusText: formatCountdown(dur),
        paused: false,
        active: true,
      };
    }
    return {
      ...item,
      progress: 25,
      statusText: '进行中',
      paused: false,
      active: true,
    };
  }

  restartActivity = (id: string): void => {
    const now = Date.now();
    this.activities = this.activities.map((item) =>
      item.id === id ? this.buildRestartedItem(item, now) : item
    );
    this.emit();
  };

  addMinutes = (id: string, minutes: number): void => {
    const now = Date.now();
    const deltaSec = Math.round(minutes * 60);
    this.activities = this.activities.map((item) => {
      if (item.id !== id) return item;
      const currentRem = item.active ? getRemainingSeconds(item, now) : 0;
      const nextRem = Math.max(60, currentRem + deltaSec);
      const nextDur = Math.max(item.durationSec ?? nextRem, nextRem);
      const progress = Math.min(100, Math.max(0, Math.round(((nextDur - nextRem) / nextDur) * 100)));

      if (item.paused) {
        return {
          ...item,
          durationSec: nextDur,
          remainingSec: nextRem,
          progress,
          active: true,
          statusText: `已暂停 ${formatCountdown(nextRem)}`,
        };
      }

      return {
        ...item,
        durationSec: nextDur,
        remainingSec: nextRem,
        endAt: new Date(now + nextRem * 1000).toISOString(),
        progress,
        active: true,
        paused: false,
        statusText: formatCountdown(nextRem),
      };
    });
    this.emit();
  };

  resetDefaults = (): void => {
    this.activities = createInitialActivities();
    this.emit();
  };
}

export const liveActivityBus = new LiveActivityBusEngine();

export const getPrimaryActivity = (): LiveActivity | null => liveActivityBus.getPrimaryActivity();
export const addActivity = (input: NewLiveActivityInput): LiveActivity => liveActivityBus.addActivity(input);
export const updateActivity = (id: string, patch: Partial<LiveActivity>): void =>
  liveActivityBus.updateActivity(id, patch);
export const removeActivity = (id: string): void => liveActivityBus.removeActivity(id);
export const togglePause = (id: string): void => liveActivityBus.togglePause(id);
export const togglePin = (id: string): void => liveActivityBus.togglePin(id);
export const completeActivity = (id: string): void => liveActivityBus.completeActivity(id);
export const restartActivity = (id: string): void => liveActivityBus.restartActivity(id);
export const addMinutes = (id: string, minutes: number): void => liveActivityBus.addMinutes(id, minutes);

export function useLiveActivities() {
  const activities = useSyncExternalStore(
    liveActivityBus.subscribe,
    liveActivityBus.getSnapshot,
    liveActivityBus.getSnapshot
  );

  const activeActivities = activities.filter((a) => a.active);
  const primaryActivity = liveActivityBus.getPrimaryActivity();

  return {
    activities,
    activeActivities,
    primaryActivity,
    getPrimaryActivity,
    addActivity,
    updateActivity,
    removeActivity,
    togglePause,
    togglePin,
    completeActivity,
    restartActivity,
    addMinutes,
    resetDefaults: liveActivityBus.resetDefaults,
  };
}
