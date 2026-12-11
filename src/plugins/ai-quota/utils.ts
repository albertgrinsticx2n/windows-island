import type { AIProvider, ModelQuota } from './types';

export function getQuotaRatio(model: ModelQuota): number {
  if (model.limit <= 0) return 0;
  return Math.max(0, Math.min(1, model.remaining / model.limit));
}

export function getQuotaPercent(model: ModelQuota): number {
  return Math.round(getQuotaRatio(model) * 100);
}

export function getProviderAveragePercent(provider: AIProvider): number {
  if (provider.models.length === 0) return 100;
  const total = provider.models.reduce((acc, m) => acc + getQuotaRatio(m), 0);
  return Math.round((total / provider.models.length) * 100);
}

export function getProviderLowestModel(provider: AIProvider): ModelQuota | null {
  if (provider.models.length === 0) return null;
  return provider.models.reduce((lowest, m) =>
    getQuotaRatio(m) < getQuotaRatio(lowest) ? m : lowest
  );
}

export function getProviderEarliestReset(provider: AIProvider, nowMs: number): string | null {
  let earliest: number | null = null;
  let earliestIso: string | null = null;
  for (const m of provider.models) {
    if (!m.resetAt) continue;
    const t = new Date(m.resetAt).getTime();
    if (Number.isNaN(t)) continue;
    if (t >= nowMs - 1000 && (earliest === null || t < earliest)) {
      earliest = t;
      earliestIso = m.resetAt;
    }
  }
  return earliestIso;
}

export function getHealthColor(percent: number, fallbackColor = '#34d399'): string {
  if (percent <= 15) return '#f87171';
  if (percent <= 35) return '#fbbf24';
  return fallbackColor;
}

export function formatQuotaAmount(model: ModelQuota): string {
  if (model.unit === 'percent') {
    return `${Math.round(model.remaining)}%`;
  }
  if (model.unit === 'usd') {
    return `$${model.remaining.toFixed(2)}`;
  }
  if (model.unit === 'cny') {
    return `¥${model.remaining.toFixed(2)}`;
  }
  return `${Math.round(model.remaining)} / ${Math.round(model.limit)}`;
}

export function formatTokenCount(tokens?: number): string {
  if (!tokens || tokens <= 0) return '0 tok';
  if (tokens >= 1_000_000) return `${(tokens / 1_000_000).toFixed(2)}M tok`;
  if (tokens >= 1_000) return `${(tokens / 1_000).toFixed(1)}K tok`;
  return `${Math.round(tokens)} tok`;
}

export function formatCompactCountdown(resetAt: string | null | undefined, nowMs: number): string {
  if (!resetAt) return '满额';
  const target = new Date(resetAt).getTime();
  if (Number.isNaN(target)) return '—';
  const diffSec = Math.max(0, Math.floor((target - nowMs) / 1000));
  if (diffSec === 0) return '即将重置';

  const days = Math.floor(diffSec / 86400);
  const hours = Math.floor((diffSec % 86400) / 3600);
  const mins = Math.floor((diffSec % 3600) / 60);
  const secs = diffSec % 60;

  if (days >= 1) return `${days}天${hours > 0 ? `${hours}h` : ''}`;
  if (hours >= 1) return `${hours}h ${String(mins).padStart(2, '0')}m`;
  if (mins >= 1) return `${mins}m ${String(secs).padStart(2, '0')}s`;
  return `${secs}s`;
}

export function formatFullCountdown(resetAt: string | null | undefined, nowMs: number): string {
  if (!resetAt) return '当前窗口未消耗';
  const target = new Date(resetAt).getTime();
  if (Number.isNaN(target)) return '未设置';
  const diffSec = Math.max(0, Math.floor((target - nowMs) / 1000));
  if (diffSec === 0) return '即将重置';

  const days = Math.floor(diffSec / 86400);
  const hours = Math.floor((diffSec % 86400) / 3600);
  const mins = Math.floor((diffSec % 3600) / 60);
  const secs = diffSec % 60;

  if (days >= 1) return `${days}天 ${hours}小时后`;
  if (hours >= 1) return `${hours}小时 ${mins}分后`;
  if (mins >= 1) return `${mins}分 ${String(secs).padStart(2, '0')}秒后`;
  return `${secs}秒后`;
}

export function formatResetWallClock(resetAt: string | null | undefined, nowMs: number): string {
  if (!resetAt) return '当前 5h 窗口满额';
  const d = new Date(resetAt);
  if (Number.isNaN(d.getTime())) return '—';

  const now = new Date(nowMs);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');

  const isSameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();

  if (isSameDay) return `今天 ${hh}:${mm}`;

  const tomorrow = new Date(now);
  tomorrow.setDate(now.getDate() + 1);
  const isTomorrow =
    d.getFullYear() === tomorrow.getFullYear() &&
    d.getMonth() === tomorrow.getMonth() &&
    d.getDate() === tomorrow.getDate();

  if (isTomorrow) return `明天 ${hh}:${mm}`;

  return `${d.getMonth() + 1}月${d.getDate()}日 ${hh}:${mm}`;
}

export function extractJsonPath(obj: unknown, path?: string): number | null {
  if (!path || !obj || typeof obj !== 'object') return null;
  const parts = path.split('.').filter(Boolean);
  let curr: unknown = obj;
  for (const part of parts) {
    if (curr && typeof curr === 'object' && part in (curr as Record<string, unknown>)) {
      curr = (curr as Record<string, unknown>)[part];
    } else {
      return null;
    }
  }
  const num = Number(curr);
  return Number.isFinite(num) ? num : null;
}
