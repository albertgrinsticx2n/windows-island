import React from 'react';
import { Cpu, RotateCcw, Sparkles } from 'lucide-react';
import type { IslandPlugin } from '../../framework/types';
import {
  AIQuotaCompactView,
  AIQuotaDetailView,
  AIQuotaExpandedView,
  AIQuotaPeekView,
} from './components/AIQuotaViews';
import { QuotaRing } from './components/QuotaRing';
import { quotaStore, useQuotaStore } from './quotaStore';
import {
  formatCompactCountdown,
  getHealthColor,
  getProviderAveragePercent,
  getProviderEarliestReset,
  getProviderLowestModel,
  getQuotaPercent,
} from './utils';

export const TaskbarAIQuotaChip: React.FC<{ onClick?: () => void }> = ({ onClick }) => {
  const { pinnedProvider, nowMs } = useQuotaStore();
  if (!pinnedProvider) return null;
  const avgPct = getProviderAveragePercent(pinnedProvider);
  const lowest = getProviderLowestModel(pinnedProvider);
  const lowestPct = lowest ? getQuotaPercent(lowest) : avgPct;
  const ringColor = getHealthColor(lowestPct, pinnedProvider.brandColor);
  const earliestReset = getProviderEarliestReset(pinnedProvider, nowMs);

  return (
    <button
      type="button"
      onClick={onClick}
      title={`${pinnedProvider.name} 综合剩余 ${avgPct}% · 距重置 ${formatCompactCountdown(earliestReset, nowMs)}`}
      className="glass-pill-btn"
      style={{
        height: 32,
        padding: '0 9px',
        gap: 6,
        borderRadius: 12,
        fontSize: 11.5,
      }}
    >
      <QuotaRing percent={avgPct} color={ringColor} size={18} strokeWidth={2.4} />
      <span style={{ fontWeight: 600 }}>{pinnedProvider.name}</span>
      <span className="tabular-nums" style={{ fontWeight: 700, color: lowestPct <= 35 ? ringColor : 'var(--text-primary)' }}>
        {avgPct}%
      </span>
    </button>
  );
};

export const aiQuotaPlugin: IslandPlugin = {
  id: 'ai-quota',
  name: 'AI 额度监控',
  shortName: 'AI 额度',
  description: '实时监控 Antigravity 各模型及主流 AI 的剩余额度与重置倒计时',
  version: '1.0.0',
  accentColor: '#38bdf8',
  compactWidth: 274,
  peekWidth: 422,
  expandedWidth: 468,

  icon: ({ size = 15, className }) => <Cpu size={size} className={className} />,

  renderCompact: (ctx) => <AIQuotaCompactView ctx={ctx} />,
  renderPeek: (ctx) => <AIQuotaPeekView ctx={ctx} />,
  renderExpanded: (ctx) => <AIQuotaExpandedView ctx={ctx} />,
  renderDetail: (route, ctx) => <AIQuotaDetailView route={route} ctx={ctx} />,

  getBadgeDot: () => {
    const providers = quotaStore.getProviders();
    const hasCritical = providers.some((p) => p.models.some((m) => getQuotaPercent(m) <= 20));
    if (hasCritical) return { color: '#f87171', pulse: true };
    const hasWarn = providers.some((p) => p.models.some((m) => getQuotaPercent(m) <= 35));
    if (hasWarn) return { color: '#fbbf24', pulse: false };
    return null;
  },

  getQuickActions: (ctx) => [
    {
      id: 'quota-open-antigravity',
      label: '直达 Antigravity 模型详情',
      icon: <Sparkles size={13} color="#38bdf8" />,
      onSelect: () => {
        const ag = quotaStore.getProviders().find((p) => p.id === 'antigravity');
        ctx.expand();
        if (ag) {
          ctx.pushDetail({
            id: ag.id,
            title: ag.name,
            subtitle: `${ag.planLabel} · ${ag.models.length} 个配额项`,
          });
        }
      },
    },
    {
      id: 'quota-reset-demo',
      label: '恢复默认示例数据',
      icon: <RotateCcw size={13} />,
      onSelect: () => {
        ctx.confirm({
          title: '恢复默认示例数据？',
          message: '将重置所有 AI 服务和模型额度为初始预设状态。',
          confirmLabel: '恢复默认',
          onConfirm: () => {
            quotaStore.resetToDemoDefaults();
            ctx.clearDetails();
            ctx.pushToast({ title: '已恢复默认 AI 额度配置', accentColor: '#38bdf8' });
          },
        });
      },
    },
  ],

  renderSettings: (ctx) => (
    <div
      className="glass-subcard"
      style={{
        padding: '10px 12px',
        borderRadius: 14,
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
      }}
    >
      <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
        支持本地自动倒计时重置、DeepSeek/OpenRouter 实时余额拉取，以及监听数据目录下的{' '}
        <code style={{ fontFamily: 'var(--font-mono)' }}>quota-feed.json</code> 热更新。
      </div>
      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
        <button
          type="button"
          className="glass-pill-btn"
          onClick={() => {
            quotaStore.resetToDemoDefaults();
            ctx.pushToast({ title: '已恢复默认 AI 额度预设', accentColor: '#38bdf8' });
          }}
        >
          <RotateCcw size={12} />
          <span>恢复默认 AI 预设</span>
        </button>
      </div>
    </div>
  ),
};
