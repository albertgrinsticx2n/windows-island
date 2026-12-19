import React, { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  AlertCircle,
  CheckCircle2,
  ChevronRight,
  Clock,
  Edit3,
  Minus,
  MoreHorizontal,
  Pin,
  Plus,
  RefreshCw,
  RotateCcw,
  Sliders,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { SPRING_SNAPPY } from '../../../framework/motion/springs';
import type { IslandDetailRoute, IslandPluginContext } from '../../../framework/types';
import { quotaStore, useQuotaStore } from '../quotaStore';
import type { AIProvider, ModelQuota } from '../types';
import {
  formatCompactCountdown,
  formatFullCountdown,
  formatQuotaAmount,
  formatResetWallClock,
  formatTokenCount,
  getHealthColor,
  getProviderAveragePercent,
  getProviderEarliestReset,
  getProviderLowestModel,
  getQuotaPercent,
} from '../utils';
import { LiquidProgressBar, QuotaRing } from './QuotaRing';
import { ModelEditorSheet, ProviderEditorSheet } from './QuotaSheets';

/* ==========================================================================
   1. COMPACT CAPSULE VIEW (Collapsed Idle State)
   Glanceable: Pinned AI (Antigravity) icon + mini per-model status dots +
   animated ring + aggregate % + shortest reset countdown.
   ========================================================================== */
export const AIQuotaCompactView: React.FC<{ ctx: IslandPluginContext }> = () => {
  const { pinnedProvider, nowMs } = useQuotaStore();

  if (!pinnedProvider) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 12 }}>
        <span style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600 }}>
          <Sparkles size={13} color="#38bdf8" />
          AI 额度
        </span>
        <span style={{ color: 'var(--text-muted)' }}>点击添加</span>
      </div>
    );
  }

  const avgPct = getProviderAveragePercent(pinnedProvider);
  const lowest = getProviderLowestModel(pinnedProvider);
  const lowestPct = lowest ? getQuotaPercent(lowest) : avgPct;
  const ringColor = getHealthColor(lowestPct, pinnedProvider.brandColor);
  const earliestReset = getProviderEarliestReset(pinnedProvider, nowMs);

  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 10,
        width: '100%',
      }}
    >
      {/* Left: Brand icon + name + mini per-model health dots */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
        <div
          style={{
            width: 21,
            height: 21,
            borderRadius: 999,
            background: `${pinnedProvider.brandColor}28`,
            border: `1px solid ${pinnedProvider.brandColor}66`,
            color: pinnedProvider.brandColor,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
          }}
        >
          <Sparkles size={11.5} />
        </div>
        <span
          style={{
            fontSize: 12.5,
            fontWeight: 600,
            letterSpacing: '-0.01em',
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
        >
          {pinnedProvider.name}
        </span>

        {/* Per-model mini health dots for multi-model providers like Antigravity */}
        {pinnedProvider.models.length > 1 && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 3, marginLeft: 1 }}>
            {pinnedProvider.models.slice(0, 5).map((m) => {
              const p = getQuotaPercent(m);
              const dotColor = getHealthColor(p, m.color);
              return (
                <span
                  key={m.id}
                  className={p <= 30 ? 'pulse-dot' : undefined}
                  style={{
                    width: 5,
                    height: 5,
                    borderRadius: 999,
                    background: dotColor,
                    boxShadow: `0 0 6px ${dotColor}`,
                  }}
                />
              );
            })}
          </div>
        )}
      </div>

      {/* Right: Countdown + Ring + Avg % */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexShrink: 0 }}>
        <span
          className="tabular-nums"
          style={{
            fontSize: 11,
            color: 'var(--text-secondary)',
            fontFamily: 'var(--font-mono)',
          }}
        >
          {formatCompactCountdown(earliestReset, nowMs)}
        </span>
        <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
          <QuotaRing percent={avgPct} color={ringColor} size={20} strokeWidth={2.5} />
          <span
            className="tabular-nums"
            style={{
              fontSize: 12,
              fontWeight: 700,
              color: lowestPct <= 30 ? ringColor : 'var(--text-primary)',
            }}
          >
            {avgPct}%
          </span>
        </div>
      </div>
    </div>
  );
};

/* ==========================================================================
   2. HOVER PEEK VIEW (Lightweight Preview on Pointer Hover)
   Shows top models of Antigravity + next reset time without needing a click!
   ========================================================================== */
export const AIQuotaPeekView: React.FC<{ ctx: IslandPluginContext }> = () => {
  const { pinnedProvider, providers, nowMs } = useQuotaStore();
  if (!pinnedProvider) return null;

  const earliestReset = getProviderEarliestReset(pinnedProvider, nowMs);
  const topModels = pinnedProvider.models.slice(0, 3);

  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 10,
        width: '100%',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
        <div
          style={{
            width: 26,
            height: 26,
            borderRadius: 10,
            background: `${pinnedProvider.brandColor}28`,
            border: `1px solid ${pinnedProvider.brandColor}55`,
            color: pinnedProvider.brandColor,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
          }}
        >
          <Sparkles size={13} />
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span style={{ fontSize: 12, fontWeight: 600 }}>{pinnedProvider.name}</span>
            <span style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>
              共 {providers.length} 个 AI · 距重置 {formatCompactCountdown(earliestReset, nowMs)}
            </span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, overflow: 'hidden' }}>
            {topModels.map((m) => {
              const pct = getQuotaPercent(m);
              const c = getHealthColor(pct, m.color);
              return (
                <span
                  key={m.id}
                  className="tabular-nums"
                  style={{
                    fontSize: 10.5,
                    color: 'var(--text-secondary)',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 3,
                    whiteSpace: 'nowrap',
                  }}
                >
                  <span
                    style={{
                      width: 5,
                      height: 5,
                      borderRadius: 999,
                      background: c,
                    }}
                  />
                  <span>{m.name.split(' ').slice(0, 2).join(' ')}</span>
                  <strong style={{ color: pct <= 35 ? c : 'var(--text-primary)' }}>{pct}%</strong>
                </span>
              );
            })}
          </div>
        </div>
      </div>

      <span
        style={{
          fontSize: 10.5,
          fontWeight: 600,
          color: 'var(--text-secondary)',
          padding: '3px 8px',
          borderRadius: 999,
          background: 'var(--glass-card-bg)',
          border: '1px solid var(--glass-card-border)',
          flexShrink: 0,
        }}
      >
        点击展开
      </span>
    </div>
  );
};

/* ==========================================================================
   3. EXPANDED LEVEL-1 DASHBOARD
   Lists all AI services. Multi-model services like Antigravity show inline
   per-model quota chips right on the card AND drill down to full L2 details!
   ========================================================================== */
export const AIQuotaExpandedView: React.FC<{ ctx: IslandPluginContext }> = ({ ctx }) => {
  const { providers, nowMs } = useQuotaStore();
  const [filter, setFilter] = useState<'all' | 'multi' | 'low'>('all');
  const [syncingAll, setSyncingAll] = useState(false);

  // Immediately refresh ChatGPT/Codex, DeepSeek & Antigravity whenever panel opens (12s cooldown)
  React.useEffect(() => {
    void quotaStore.refreshOnExpand();
  }, []);

  const lowCount = useMemo(
    () =>
      providers.filter((p) => p.models.some((m) => getQuotaPercent(m) <= 35)).length,
    [providers]
  );

  const filteredProviders = useMemo(() => {
    if (filter === 'multi') return providers.filter((p) => p.mode === 'multi-model');
    if (filter === 'low') {
      return providers.filter((p) => p.models.some((m) => getQuotaPercent(m) <= 35));
    }
    return providers;
  }, [providers, filter]);

  const handleSyncAll = async () => {
    setSyncingAll(true);
    let syncedCount = 0;
    for (const p of providers) {
      if (p.syncConfig.mode === 'antigravity-local') {
        const res = await quotaStore.syncAntigravityLocal(true);
        if (res.ok) syncedCount++;
      } else if (p.syncConfig.mode === 'codex-local') {
        const res = await quotaStore.syncCodexLocal();
        if (res.ok) syncedCount++;
      } else if (p.syncConfig.mode !== 'local') {
        const res = await quotaStore.syncProvider(p.id);
        if (res.ok) syncedCount++;
      }
    }
    setSyncingAll(false);
    ctx.pushToast({
      title: syncedCount > 0 ? `已同步 ${syncedCount} 个官方数据源` : '已刷新全部配额',
      accentColor: '#38bdf8',
      icon: <CheckCircle2 size={14} color="#34d399" />,
    });
  };

  const openAddProvider = () => {
    ctx.openSheet({
      id: 'add-provider',
      title: '添加 AI 服务',
      subtitle: '支持多模型细分（如 Antigravity）、共享次数或实时 API 同步',
      render: (close) => (
        <ProviderEditorSheet
          onClose={close}
          onSaved={(msg) =>
            ctx.pushToast({
              title: msg,
              accentColor: '#38bdf8',
              icon: <Sparkles size={14} color="#38bdf8" />,
            })
          }
        />
      ),
    });
  };

  const openProviderMenu = (e: React.MouseEvent<HTMLButtonElement>, provider: AIProvider) => {
    e.stopPropagation();
    const rect = e.currentTarget.getBoundingClientRect();
    ctx.openPopover({
      id: `provider-menu-${provider.id}`,
      anchorRect: {
        left: rect.left,
        top: rect.top,
        right: rect.right,
        bottom: rect.bottom,
        width: rect.width,
        height: rect.height,
      },
      align: 'right',
      render: (close) => (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 3, minWidth: 174 }}>
          <button
            type="button"
            className="glass-pill-btn"
            style={{ justifyContent: 'flex-start', border: 'none', background: 'transparent' }}
            onClick={() => {
              quotaStore.pinProvider(provider.id);
              close();
              ctx.pushToast({
                title: `已固定 ${provider.name} 到灵动岛胶囊`,
                accentColor: provider.brandColor,
                icon: <Pin size={13} color={provider.brandColor} />,
              });
            }}
          >
            <Pin size={13} />
            <span>{provider.pinnedInCompact ? '当前已固定在胶囊' : '固定到胶囊显示'}</span>
          </button>

          <button
            type="button"
            className="glass-pill-btn"
            style={{ justifyContent: 'flex-start', border: 'none', background: 'transparent' }}
            onClick={() => {
              close();
              ctx.openSheet({
                id: `edit-provider-${provider.id}`,
                title: `编辑 ${provider.name}`,
                subtitle: '修改名称、配额模式或 API 同步参数',
                render: (closeSheet) => (
                  <ProviderEditorSheet
                    existingProvider={provider}
                    onClose={closeSheet}
                    onSaved={(msg) => ctx.pushToast({ title: msg, accentColor: provider.brandColor })}
                  />
                ),
              });
            }}
          >
            <Edit3 size={13} />
            <span>编辑服务商 / API 配置</span>
          </button>

          <button
            type="button"
            className="glass-pill-btn"
            style={{ justifyContent: 'flex-start', border: 'none', background: 'transparent' }}
            onClick={() => {
              close();
              quotaStore.resetProviderAll(provider.id);
              ctx.pushToast({
                title: `${provider.name} 全部额度已重置为满额`,
                accentColor: '#34d399',
                icon: <RotateCcw size={13} color="#34d399" />,
              });
            }}
          >
            <RotateCcw size={13} />
            <span>立即重置全部模型</span>
          </button>

          <div style={{ height: 1, background: 'var(--divider)', margin: '2px 4px' }} />

          <button
            type="button"
            className="glass-pill-btn"
            style={{
              justifyContent: 'flex-start',
              border: 'none',
              background: 'transparent',
              color: '#f87171',
            }}
            onClick={() => {
              close();
              ctx.confirm({
                title: `删除 ${provider.name}？`,
                message: '将移除该 AI 服务及其下所有模型的配额记录，此操作无法撤销。',
                confirmLabel: '确认删除',
                danger: true,
                onConfirm: () => {
                  quotaStore.deleteProvider(provider.id);
                  ctx.pushToast({ title: `已删除 ${provider.name}`, accentColor: '#f87171' });
                },
              });
            }}
          >
            <Trash2 size={13} />
            <span>删除此 AI 服务</span>
          </button>
        </div>
      ),
    });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {/* Top Toolbar: Filter Segmented Tabs + Quick Actions */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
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
          {(
            [
              { id: 'all', label: `全部 (${providers.length})` },
              { id: 'multi', label: '多模型' },
              { id: 'low', label: lowCount > 0 ? `偏低 (${lowCount})` : '偏低' },
            ] as const
          ).map((tab) => {
            const active = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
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
                  cursor: 'pointer',
                }}
              >
                {active && (
                  <motion.span
                    layoutId="quota-filter-pill"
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
                <span style={{ position: 'relative', zIndex: 1 }}>{tab.label}</span>
              </button>
            );
          })}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <button
            type="button"
            className="glass-icon-btn"
            title="刷新并同步实时余额"
            onClick={handleSyncAll}
          >
            <RefreshCw
              size={13}
              style={{
                transition: 'transform 0.6s ease',
                transform: syncingAll ? 'rotate(360deg)' : 'none',
              }}
            />
          </button>
          <button type="button" className="glass-pill-btn" onClick={openAddProvider}>
            <Plus size={13} />
            <span>添加 AI</span>
          </button>
        </div>
      </div>

      {/* Provider Cards List */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {filteredProviders.length === 0 ? (
          <div
            className="glass-subcard"
            style={{
              padding: '24px 16px',
              textAlign: 'center',
              fontSize: 12,
              color: 'var(--text-secondary)',
            }}
          >
            {filter === 'low' ? '太棒了，当前所有 AI 模型剩余额度都很充足！' : '暂无 AI 服务，点击右上角添加。'}
          </div>
        ) : (
          filteredProviders.map((provider) => {
            const avgPct = getProviderAveragePercent(provider);
            const lowest = getProviderLowestModel(provider);
            const lowestPct = lowest ? getQuotaPercent(lowest) : avgPct;
            const healthColor = getHealthColor(lowestPct, provider.brandColor);
            const earliestReset = getProviderEarliestReset(provider, nowMs);
            const isMulti = provider.models.length > 1;

            return (
              <motion.div
                key={provider.id}
                layout
                transition={SPRING_SNAPPY}
                className="glass-subcard glass-subcard-interactive"
                style={{ padding: '11px 13px' }}
                onClick={() =>
                  ctx.pushDetail({
                    id: provider.id,
                    title: provider.name,
                    subtitle: `${provider.planLabel} · ${provider.models.length} 个配额项`,
                  })
                }
              >
                {/* Card Top Row */}
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 9, minWidth: 0 }}>
                    <QuotaRing
                      percent={avgPct}
                      color={healthColor}
                      size={34}
                      strokeWidth={3.2}
                      label={`${avgPct}`}
                    />
                    <div style={{ minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <span style={{ fontSize: 13.5, fontWeight: 600 }}>{provider.name}</span>
                        <span
                          style={{
                            fontSize: 10,
                            padding: '1px 6px',
                            borderRadius: 999,
                            background: `${provider.brandColor}24`,
                            color: provider.brandColor,
                            fontWeight: 600,
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {provider.planLabel}
                        </span>
                        {provider.pinnedInCompact && (
                          <span
                            title="已固定在收起态胶囊显示"
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              color: 'var(--text-muted)',
                            }}
                          >
                            <Pin size={10} />
                          </span>
                        )}
                      </div>

                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 6,
                          fontSize: 11,
                          color: 'var(--text-secondary)',
                          marginTop: 2,
                        }}
                      >
                        <Clock size={10.5} style={{ opacity: 0.75, flexShrink: 0 }} />
                        {earliestReset ? (
                          <span className="tabular-nums">
                            {formatResetWallClock(earliestReset, nowMs)} 重置（
                            {formatFullCountdown(earliestReset, nowMs)}）
                          </span>
                        ) : (
                          <span>{provider.models[0]?.resetRuleLabel ?? '余额按量扣减'}</span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Right: Action popover trigger + Drill-down chevron */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
                    {!isMulti && provider.models[0] && (
                      <span
                        className="tabular-nums"
                        style={{
                          fontSize: 12.5,
                          fontWeight: 700,
                          marginRight: 4,
                          color: healthColor,
                        }}
                      >
                        {formatQuotaAmount(provider.models[0])}
                      </span>
                    )}
                    <button
                      type="button"
                      className="glass-icon-btn"
                      title="更多操作"
                      style={{ width: 24, height: 24 }}
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => openProviderMenu(e, provider)}
                    >
                      <MoreHorizontal size={13} />
                    </button>
                    <ChevronRight size={15} style={{ color: 'var(--text-muted)' }} />
                  </div>
                </div>

                {/* Multi-Model Visual Ring-Gauge Tiles (Antigravity / ChatGPT / Claude) */}
                {isMulti ? (
                  <div
                    style={{
                      marginTop: 10,
                      paddingTop: 9,
                      borderTop: '1px solid var(--divider)',
                      display: 'grid',
                      gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                      gap: 7,
                    }}
                  >
                    {provider.models.map((model) => {
                      const pct = getQuotaPercent(model);
                      const c = getHealthColor(pct, model.color);
                      const shortName = model.name
                        .replace('Gemini 系列 · ', 'Gemini ')
                        .replace('Claude / GPT · ', 'Claude/GPT ')
                        .replace('小时额度', 'h')
                        .replace('每周额度', '周池');
                      return (
                        <div
                          key={model.id}
                          style={{
                            padding: '7px 8px',
                            borderRadius: 12,
                            background: 'rgba(255, 255, 255, 0.035)',
                            border: `1px solid ${pct <= 35 ? `${c}55` : 'var(--glass-card-border)'}`,
                            display: 'flex',
                            alignItems: 'center',
                            gap: 8,
                          }}
                        >
                          <QuotaRing percent={pct} color={c} size={28} strokeWidth={2.8} />
                          <div style={{ minWidth: 0, flex: 1 }}>
                            <div
                              style={{
                                display: 'flex',
                                alignItems: 'baseline',
                                justifyContent: 'space-between',
                                gap: 4,
                              }}
                            >
                              <span
                                style={{
                                  fontSize: 10.5,
                                  fontWeight: 600,
                                  color: 'var(--text-secondary)',
                                  whiteSpace: 'nowrap',
                                  overflow: 'hidden',
                                  textOverflow: 'ellipsis',
                                }}
                              >
                                {shortName}
                              </span>
                              <span
                                className="tabular-nums"
                                style={{
                                  fontSize: 12.5,
                                  fontWeight: 700,
                                  color: pct <= 35 ? c : 'var(--text-primary)',
                                  flexShrink: 0,
                                }}
                              >
                                {formatQuotaAmount(model)}
                              </span>
                            </div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 5, marginTop: 4 }}>
                              <div style={{ flex: 1 }}>
                                <LiquidProgressBar percent={pct} color={c} height={3.5} />
                              </div>
                              <span
                                className="tabular-nums"
                                style={{
                                  fontSize: 9.5,
                                  color: 'var(--text-muted)',
                                  fontFamily: 'var(--font-mono)',
                                  flexShrink: 0,
                                }}
                              >
                                {model.resetAt ? formatCompactCountdown(model.resetAt, nowMs) : '满额'}
                              </span>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  provider.models[0] && (
                    <div style={{ marginTop: 9 }}>
                      <LiquidProgressBar
                        percent={getQuotaPercent(provider.models[0])}
                        color={healthColor}
                        height={5.5}
                      />
                    </div>
                  )
                )}
              </motion.div>
            );
          })
        )}
      </div>
    </div>
  );
};

/* ==========================================================================
   4. EXPANDED LEVEL-2 DETAIL VIEW (e.g. Antigravity Full Per-Model Breakdown)
   Shows every individual model's remaining quota, ring, reset wall-clock time,
   live second-level countdown, quick -/+ calibrate, reset, and add model.
   ========================================================================== */
export const AIQuotaDetailView: React.FC<{
  route: IslandDetailRoute;
  ctx: IslandPluginContext;
}> = ({ route, ctx }) => {
  const { providers, antigravityReport, nowMs } = useQuotaStore();
  const provider = providers.find((p) => p.id === route.id);

  if (!provider) {
    return (
      <div style={{ padding: 20, textAlign: 'center', fontSize: 12.5, color: 'var(--text-secondary)' }}>
        该服务商已被移除。
      </div>
    );
  }

  const avgPct = getProviderAveragePercent(provider);
  const syncing = quotaStore.isSyncing(provider.id);
  const isOfficialSynced =
    (provider.syncConfig.mode === 'antigravity-local' &&
      Boolean(antigravityReport?.officialQuotas?.length)) ||
    provider.syncConfig.mode === 'codex-local';
  const agFamilies =
    provider.syncConfig.mode === 'antigravity-local' && antigravityReport?.models
      ? antigravityReport.models
      : [];
  const agTotalCalls = agFamilies.reduce((s, f) => s + f.callsTotal, 0);

  const openAddModel = () => {
    ctx.openSheet({
      id: `add-model-${provider.id}`,
      title: `为 ${provider.name} 添加模型`,
      subtitle: '独立追踪该模型的剩余额度与重置周期',
      render: (close) => (
        <ModelEditorSheet
          providerId={provider.id}
          onClose={close}
          onSaved={(msg) =>
            ctx.pushToast({
              title: msg,
              accentColor: provider.brandColor,
              icon: <Sparkles size={13} color={provider.brandColor} />,
            })
          }
        />
      ),
    });
  };

  const openCalibrateModel = (model: ModelQuota) => {
    ctx.openSheet({
      id: `edit-model-${model.id}`,
      title: `校准 ${model.name}`,
      subtitle: `${provider.name} · 调整剩余量、重置倒计时与周期规则`,
      render: (close) => (
        <ModelEditorSheet
          providerId={provider.id}
          existingModel={model}
          onClose={close}
          onSaved={(msg) => ctx.pushToast({ title: msg, accentColor: model.color })}
        />
      ),
    });
  };

  const handleSyncOne = async () => {
    const res = await quotaStore.syncProvider(provider.id);
    ctx.pushToast({
      title: res.message,
      accentColor: res.ok ? '#34d399' : '#f87171',
      icon: res.ok ? (
        <CheckCircle2 size={14} color="#34d399" />
      ) : (
        <AlertCircle size={14} color="#f87171" />
      ),
    });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {/* Provider Overview Banner */}
      <div
        className="glass-subcard"
        style={{
          padding: '11px 13px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <QuotaRing
            percent={avgPct}
            color={getHealthColor(avgPct, provider.brandColor)}
            size={42}
            strokeWidth={3.6}
            label={`${avgPct}%`}
          />
          <div>
            <div style={{ fontSize: 13, fontWeight: 600 }}>
              综合剩余额度 {avgPct}%
            </div>
            <div style={{ fontSize: 11, color: 'var(--text-secondary)', marginTop: 2 }}>
              共追踪 {provider.models.length} 个模型 ·{' '}
              {provider.syncConfig.mode === 'local' ? '自动倒计时重置' : `实时同步 (${provider.syncConfig.mode})`}
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          {provider.syncConfig.mode !== 'local' && (
            <button
              type="button"
              className="glass-icon-btn"
              title="立即同步 API 余额"
              onClick={handleSyncOne}
            >
              <RefreshCw
                size={13}
                style={{
                  transition: 'transform 0.6s ease',
                  transform: syncing ? 'rotate(360deg)' : 'none',
                }}
              />
            </button>
          )}
          <button type="button" className="glass-pill-btn" onClick={openAddModel}>
            <Plus size={12.5} />
            <span>新增模型</span>
          </button>
        </div>
      </div>

      {/* Per-Model Visual Gauge Cards */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: provider.models.length >= 2 && isOfficialSynced ? 'repeat(2, minmax(0, 1fr))' : '1fr',
          gap: 8,
        }}
      >
        {provider.models.map((model) => {
          const pct = getQuotaPercent(model);
          const color = getHealthColor(pct, model.color);
          const step = model.unit === 'percent' ? 5 : model.unit === 'usd' ? 1 : Math.max(1, Math.round(model.limit * 0.05));

          return (
            <div
              key={model.id}
              className="glass-subcard"
              style={{ padding: '11px 12px', display: 'flex', flexDirection: 'column', gap: 8 }}
            >
              {/* Model Header */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                  <QuotaRing percent={pct} color={color} size={36} strokeWidth={3.4} label={`${pct}%`} />
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 12.5, fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {model.name}
                    </div>
                    <div style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 1 }}>
                      {model.badge || model.resetRuleLabel}
                      {model.tokens5h && model.tokens5h > 0 ? ` · ${formatTokenCount(model.tokens5h)}` : ''}
                    </div>
                  </div>
                </div>

                {!isOfficialSynced && (
                  <div style={{ textAlign: 'right', flexShrink: 0 }}>
                    <div className="tabular-nums" style={{ fontSize: 14, fontWeight: 700, color, lineHeight: 1.15 }}>
                      {formatQuotaAmount(model)}
                    </div>
                  </div>
                )}
              </div>

              {/* Liquid Progress Bar */}
              <LiquidProgressBar percent={pct} color={color} height={5.5} />

              {/* Reset Clock + Optional Manual Calibration Footer */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 6,
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 4,
                    fontSize: 10.5,
                    color: 'var(--text-secondary)',
                    minWidth: 0,
                  }}
                >
                  <Clock size={10.5} style={{ opacity: 0.78, flexShrink: 0 }} />
                  {model.resetAt ? (
                    <span className="tabular-nums" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      <strong>{formatResetWallClock(model.resetAt, nowMs)}</strong> · {formatCompactCountdown(model.resetAt, nowMs)}
                    </span>
                  ) : (
                    <span>{pct >= 100 ? '满额未消耗' : '按量余额'}</span>
                  )}
                </div>

                {!isOfficialSynced && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                    <button
                      type="button"
                      className="glass-icon-btn"
                      style={{ width: 22, height: 22 }}
                      title={`减少 ${step}`}
                      onClick={() => quotaStore.adjustModelRemaining(provider.id, model.id, -step)}
                    >
                      <Minus size={11} />
                    </button>
                    <button
                      type="button"
                      className="glass-icon-btn"
                      style={{ width: 22, height: 22 }}
                      title={`增加 ${step}`}
                      onClick={() => quotaStore.adjustModelRemaining(provider.id, model.id, step)}
                    >
                      <Plus size={11} />
                    </button>
                    <button
                      type="button"
                      className="glass-icon-btn"
                      style={{ width: 22, height: 22 }}
                      title="校准"
                      onClick={() => openCalibrateModel(model)}
                    >
                      <Sliders size={11} />
                    </button>
                    <button
                      type="button"
                      className="glass-icon-btn"
                      style={{ width: 22, height: 22 }}
                      title="重置为 100%"
                      onClick={() => {
                        quotaStore.resetModelNow(provider.id, model.id);
                        ctx.pushToast({
                          title: `${model.name} 已重置为 100%`,
                          accentColor: '#34d399',
                          icon: <RotateCcw size={13} color="#34d399" />,
                        });
                      }}
                    >
                      <RotateCcw size={11} />
                    </button>
                    {provider.models.length > 1 && (
                      <button
                        type="button"
                        className="glass-icon-btn"
                        style={{ width: 22, height: 22, color: '#f87171' }}
                        title="删除"
                        onClick={() =>
                          ctx.confirm({
                            title: `移除 ${model.name}？`,
                            message: `将从 ${provider.name} 中移除该项。`,
                            confirmLabel: '移除',
                            danger: true,
                            onConfirm: () => quotaStore.deleteModel(provider.id, model.id),
                          })
                        }
                      >
                        <Trash2 size={11} />
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Graphical Model-Family Usage Share Bar (Antigravity Local Telemetry — Grouped by Family!) */}
      {agFamilies.length > 0 && agTotalCalls > 0 && (
        <div className="glass-subcard" style={{ padding: '10px 12px', display: 'flex', flexDirection: 'column', gap: 7 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 11 }}>
            <span style={{ fontWeight: 600, color: 'var(--text-secondary)' }}>本机模型家族调用分布</span>
            <span className="tabular-nums" style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>
              5h {antigravityReport?.totalCalls5h ?? 0} 次 · 今日 {antigravityReport?.totalCallsToday ?? 0} 次
            </span>
          </div>
          <div
            style={{
              height: 8,
              borderRadius: 999,
              overflow: 'hidden',
              display: 'flex',
              gap: 2,
              background: 'rgba(148, 163, 184, 0.14)',
            }}
          >
            {agFamilies.map((fam) => {
              const pct = Math.max(3, (fam.callsTotal / agTotalCalls) * 100);
              return (
                <div
                  key={fam.id}
                  title={`${fam.name}: 累计 ${fam.callsTotal} 次 · 今日 ${fam.callsToday} 次`}
                  style={{
                    width: `${pct}%`,
                    height: '100%',
                    background: fam.color,
                    borderRadius: 999,
                    boxShadow: `0 0 8px ${fam.color}55`,
                  }}
                />
              );
            })}
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 12px' }}>
            {agFamilies.map((fam) => (
              <span key={fam.id} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 10.5, color: 'var(--text-secondary)' }}>
                <span style={{ width: 6, height: 6, borderRadius: 999, background: fam.color }} />
                <span>{fam.name}</span>
                <strong className="tabular-nums" style={{ color: 'var(--text-primary)' }}>
                  {Math.round((fam.callsTotal / agTotalCalls) * 100)}%
                </strong>
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
