import { useEffect, useState } from 'react';
import { desktopBridge } from '../../framework/bridge/desktopBridge';
import type { AntigravityUsageReport } from '../../framework/types';
import { createDefaultProviders } from './defaultProviders';
import type { AIProvider, ModelQuota } from './types';
import { extractJsonPath } from './utils';

const STORAGE_KEY = 'plugin_ai_quota_providers_v2';

type ResetEventListener = (event: { providerName: string; modelName: string; color: string }) => void;

class QuotaStore {
  private providers: AIProvider[] = createDefaultProviders();
  private lastAntigravityReport: AntigravityUsageReport | null = null;
  private loaded = false;
  private syncingIds = new Set<string>();
  private listeners = new Set<() => void>();
  private resetListeners = new Set<ResetEventListener>();
  private clockTimer: number | null = null;
  private telemetryTimer: number | null = null;
  private agTimer: number | null = null;
  private lastExpandSyncMs = 0;
  private nowMs: number = Date.now();

  constructor() {
    void this.init();
  }

  private async init() {
    if (this.loaded) return;
    this.loaded = true;

    const saved = await desktopBridge.readConfig(STORAGE_KEY);
    if (Array.isArray(saved) && saved.length > 0) {
      this.providers = saved as AIProvider[];
      this.emit();
    } else {
      void this.persist();
    }

    // Immediately pull REAL local Antigravity + Codex/ChatGPT Plus + ALL API providers (DeepSeek/OpenRouter/etc.)!
    await this.autoAttachEnvProviders();
    await Promise.all([
      this.syncAntigravityLocal(),
      this.syncCodexLocal(),
      this.syncAllApiProviders(),
    ]);

    // Real-time fs.watch push from `~/.codex/sessions` -> updates ChatGPT/Codex within ~1.2s of every turn!
    desktopBridge.onCodexSessionChanged(() => {
      void this.syncCodexLocal();
    });

    // Watch external quota-feed.json & localhost:47891 webhook updates
    desktopBridge.onQuotaFeedUpdate((payload) => {
      if (Array.isArray(payload) && payload.length > 0) {
        this.mergeExternalFeed(payload as Partial<AIProvider>[]);
      } else if (
        payload &&
        typeof payload === 'object' &&
        'action' in payload &&
        (payload as { action?: string }).action === 'tick'
      ) {
        this.handleWebhookTick(payload as {
          providerId?: string;
          providerName?: string;
          modelId?: string;
          modelName?: string;
          delta?: number;
          limit?: number;
          resetIntervalHours?: number;
        });
      } else if (
        payload &&
        typeof payload === 'object' &&
        'providers' in payload &&
        Array.isArray((payload as { providers: unknown }).providers)
      ) {
        this.mergeExternalFeed((payload as { providers: Partial<AIProvider>[] }).providers);
      }
    });

    this.startClock();
    this.startLivePolling();
  }

  private startClock() {
    if (this.clockTimer !== null) return;
    // Calm 5-second cadence (resets are hours away; saves 80% idle React renders!)
    this.clockTimer = window.setInterval(() => {
      this.nowMs = Date.now();
      this.checkAutoResets();
      this.emit();
    }, 5000);
  }

  private startLivePolling() {
    if (this.telemetryTimer === null) {
      // Crisp 30-second live refresh for ChatGPT/Codex & Official APIs (DeepSeek, OpenRouter, Moonshot, etc.)
      this.telemetryTimer = window.setInterval(() => {
        void this.syncCodexLocal();
        void this.syncAllApiProviders();
      }, 30000);
    }
    if (this.agTimer === null) {
      // 90-second background sync for Antigravity official CLI (instant on expand / manual refresh)
      this.agTimer = window.setInterval(() => {
        void this.syncAntigravityLocal();
      }, 90000);
    }
  }

  /**
   * Immediately refreshes all official API balance providers (DeepSeek, OpenRouter, Moonshot, SiliconFlow, Custom JSON).
   */
  async syncAllApiProviders(): Promise<number> {
    const targets = this.providers.filter(
      (p) =>
        p.syncConfig.mode !== 'local' &&
        p.syncConfig.mode !== 'antigravity-local' &&
        p.syncConfig.mode !== 'codex-local'
    );
    if (targets.length === 0) return 0;
    const results = await Promise.all(targets.map((p) => this.syncProvider(p.id)));
    return results.filter((r) => r.ok).length;
  }

  /**
   * Called automatically when the user expands the AI Quota panel so ChatGPT, DeepSeek & Antigravity
   * always show fresh real-time numbers (debounced to 12s to avoid rapid-click spam).
   */
  async refreshOnExpand(): Promise<void> {
    const now = Date.now();
    if (now - this.lastExpandSyncMs < 12000) return;
    this.lastExpandSyncMs = now;
    await Promise.all([
      this.syncCodexLocal(),
      this.syncAllApiProviders(),
      this.syncAntigravityLocal(false),
    ]);
  }

  /**
   * Syncs REAL official ChatGPT Plus / Codex rate-limit telemetry from `~/.codex/sessions/*.jsonl`.
   */
  async syncCodexLocal(): Promise<{ ok: boolean; message: string }> {
    const report = await desktopBridge.getCodexUsage();
    if (!report || !report.ok || (!report.primary && !report.secondary)) {
      return { ok: false, message: '未检测到本机 Codex / ChatGPT 速率日志' };
    }

    const observedLabel = report.lastObservedAt
      ? new Date(report.lastObservedAt).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })
      : '';

    const models: ModelQuota[] = [];
    if (report.primary) {
      const hours = Math.max(1, Math.round(report.primary.windowMinutes / 60));
      models.push({
        id: 'codex-primary',
        name: `${hours}小时主窗口 (${report.latestModel || 'GPT/Codex'})`,
        badge: report.primary.alreadyReset ? '已重置' : `已用 ${report.primary.usedPercent}%`,
        remaining: report.primary.remainingPercent,
        limit: 100,
        unit: 'percent',
        resetAt: report.primary.resetAt,
        resetIntervalHours: hours,
        resetRuleLabel: report.primary.alreadyReset
          ? `OpenAI 官方实测 · ${hours}h 窗口已重置`
          : `OpenAI 实时遥测 · 每 ${hours}h 滚动${observedLabel ? ` · ${observedLabel} 更新` : ''}`,
        color: '#10b981',
      });
    }
    if (report.secondary) {
      const days = Math.max(1, Math.round(report.secondary.windowMinutes / 1440));
      models.push({
        id: 'codex-secondary',
        name: `${days}天周总配额`,
        badge: report.secondary.alreadyReset ? '已重置' : `已用 ${report.secondary.usedPercent}%`,
        remaining: report.secondary.remainingPercent,
        limit: 100,
        unit: 'percent',
        resetAt: report.secondary.resetAt,
        resetIntervalHours: days * 24,
        resetRuleLabel: `OpenAI 实时遥测 · ${days}天周期${observedLabel ? ` · ${observedLabel} 更新` : ''}`,
        color: '#2dd4bf',
      });
    }

    const existing = this.providers.find(
      (p) => p.id === 'chatgpt-codex' || p.syncConfig.mode === 'codex-local'
    );
    const nextProvider: AIProvider = {
      id: existing?.id ?? 'chatgpt-codex',
      name: 'ChatGPT / Codex',
      planLabel: `${report.planType} · 官方实测`,
      brandColor: '#10b981',
      mode: 'multi-model',
      pinnedInCompact: existing?.pinnedInCompact ?? false,
      models,
      syncConfig: {
        mode: 'codex-local',
        lastSyncedAt: report.scannedAt,
        lastError: undefined,
      },
    };

    if (existing) {
      this.providers = this.providers.map((p) => (p.id === existing.id ? nextProvider : p));
    } else {
      this.providers = [...this.providers, nextProvider];
    }

    void this.persist();
    this.emit();
    return {
      ok: true,
      message: `已同步 ${report.planType} 官方真实额度（5h 剩余 ${report.primary?.remainingPercent ?? 100}%）`,
    };
  }

  /**
   * Handles real-time message tick pushed from browser userscript to localhost:47891/api/quota.
   */
  private handleWebhookTick(payload: {
    providerId?: string;
    providerName?: string;
    modelId?: string;
    modelName?: string;
    delta?: number;
    limit?: number;
    resetIntervalHours?: number;
  }) {
    const pid = payload.providerId || 'chatgpt-web';
    const delta = typeof payload.delta === 'number' ? payload.delta : -1;
    const intervalH = payload.resetIntervalHours ?? 3;
    const defaultLimit = payload.limit ?? 80;

    let provider = this.providers.find((p) => p.id === pid);
    if (!provider) {
      provider = {
        id: pid,
        name: payload.providerName || (pid.includes('claude') ? 'Claude 网页版' : 'ChatGPT 网页版'),
        planLabel: '浏览器脚本实时同步',
        brandColor: pid.includes('claude') ? '#fb923c' : '#10b981',
        mode: 'multi-model',
        pinnedInCompact: false,
        syncConfig: { mode: 'local', lastSyncedAt: new Date().toISOString() },
        models: [
          {
            id: payload.modelId || `${pid}_main`,
            name: payload.modelName || '主力对话额度',
            badge: '网页实时',
            remaining: Math.max(0, defaultLimit + delta),
            limit: defaultLimit,
            unit: 'requests',
            resetAt: new Date(Date.now() + intervalH * 3600 * 1000).toISOString(),
            resetIntervalHours: intervalH,
            resetRuleLabel: `每 ${intervalH} 小时滚动重置（网页自动记次）`,
            color: pid.includes('claude') ? '#fb923c' : '#10b981',
          },
        ],
      };
      this.providers = [...this.providers, provider];
    } else {
      this.providers = this.providers.map((p) => {
        if (p.id !== pid) return p;
        const targetId = payload.modelId || p.models[0]?.id;
        const nextModels = p.models.map((m) => {
          if (m.id !== targetId) return m;
          const nextRem = Math.max(0, Math.min(m.limit, m.remaining + delta));
          // Start rolling countdown from first message when transitioning from full
          const nextReset =
            !m.resetAt || m.remaining >= m.limit
              ? new Date(Date.now() + (m.resetIntervalHours || intervalH) * 3600 * 1000).toISOString()
              : m.resetAt;
          return { ...m, remaining: nextRem, resetAt: nextReset };
        });
        return {
          ...p,
          models: nextModels,
          syncConfig: { ...p.syncConfig, lastSyncedAt: new Date().toISOString() },
        };
      });
    }
    void this.persist();
    this.emit();
  }

  private async autoAttachEnvProviders() {
    if (!desktopBridge.isElectron) return;
    try {
      const envFlags = await desktopBridge.getDetectedEnvProviders();
      const presets: {
        key: keyof typeof envFlags;
        id: string;
        name: string;
        planLabel: string;
        brandColor: string;
        unit: 'usd' | 'cny';
      }[] = [
        { key: 'deepseek', id: 'deepseek-env', name: 'DeepSeek API', planLabel: '官方 API (环境变量)', brandColor: '#60a5fa', unit: 'cny' },
        { key: 'openrouter', id: 'openrouter-env', name: 'OpenRouter', planLabel: '官方 API (环境变量)', brandColor: '#a78bfa', unit: 'usd' },
        { key: 'moonshot', id: 'moonshot-env', name: 'Moonshot Kimi', planLabel: '官方 API (环境变量)', brandColor: '#34d399', unit: 'cny' },
        { key: 'siliconflow', id: 'siliconflow-env', name: '硅基流动 SiliconFlow', planLabel: '官方 API (环境变量)', brandColor: '#f472b6', unit: 'cny' },
      ];

      for (const preset of presets) {
        if (!envFlags[preset.key]) continue;
        const already = this.providers.some((p) => p.syncConfig.mode === preset.key);
        if (!already) {
          this.providers = [
            ...this.providers,
            {
              id: preset.id,
              name: preset.name,
              planLabel: preset.planLabel,
              brandColor: preset.brandColor,
              mode: 'balance',
              pinnedInCompact: false,
              syncConfig: { mode: preset.key },
              models: [
                {
                  id: `${preset.id}_bal`,
                  name: '账户可用余额',
                  badge: '官方实时',
                  remaining: 0,
                  limit: 100,
                  unit: preset.unit,
                  resetAt: '',
                  resetIntervalHours: 0,
                  resetRuleLabel: '官方 API 实时拉取',
                  color: preset.brandColor,
                },
              ],
            },
          ];
          void this.persist();
          void this.syncProvider(preset.id);
        }
      }
    } catch {
      // Non-fatal
    }
  }

  async syncAntigravityLocal(forceRefresh = false): Promise<{ ok: boolean; message: string }> {
    const ag = this.providers.find((p) => p.syncConfig.mode === 'antigravity-local' || p.id === 'antigravity');
    if (!ag) return { ok: false, message: '未找到 Antigravity 配置' };

    this.syncingIds.add(ag.id);
    this.emit();

    try {
      const report = await desktopBridge.getAntigravityUsage(forceRefresh);
      if (!report || !report.ok) {
        return { ok: false, message: '未检测到 Antigravity 官方配额或本机日志' };
      }

      this.lastAntigravityReport = report;
      const official = Array.isArray(report.officialQuotas) ? report.officialQuotas : [];

      let nextModels: ModelQuota[];
      let planLabel: string;

      if (official.length > 0) {
        // Exact official Antigravity quota pools (Gemini 5h/Weekly + Claude/GPT 5h/Weekly)
        nextModels = official.map((q) => ({
          id: q.id,
          name: q.name,
          badge: q.windowType === '5h' ? '5h 滚动' : q.windowType === 'weekly' ? '每周总额' : '官方池',
          remaining: q.remainingPercent,
          limit: 100,
          unit: 'percent',
          resetAt: q.resetAt,
          resetIntervalHours: q.resetIntervalHours,
          resetRuleLabel: q.resetAt
            ? q.windowType === '5h'
              ? 'Antigravity 官方 5h 池'
              : 'Antigravity 官方周池'
            : q.remainingPercent >= 100
              ? '满额未消耗'
              : 'Antigravity 官方配额',
          color: q.color,
        }));
        planLabel = '官方实测配额';
      } else {
        // Graceful fallback: family-grouped local telemetry (NEVER split by reasoning effort)
        const existingCaps = new Map<string, number>();
        for (const m of ag.models) {
          existingCaps.set(m.id, m.limit);
        }
        nextModels = report.models.map((tm) => {
          const cap = existingCaps.get(tm.id) ?? tm.suggestedCap5h;
          const remaining = Math.max(0, cap - tm.calls5h);
          return {
            id: tm.id,
            name: tm.name,
            badge: tm.calls5h > 0 ? `5h ${tm.calls5h}次` : tm.badge,
            remaining,
            limit: cap,
            unit: 'requests',
            resetAt: tm.nextResetAt,
            resetIntervalHours: 5,
            resetRuleLabel:
              tm.calls5h > 0
                ? `5h 窗口 · 今日 ${tm.callsToday} 次`
                : `5h 内未消耗 · 累计 ${tm.callsTotal} 次`,
            color: tm.color,
            calls5h: tm.calls5h,
            callsToday: tm.callsToday,
            callsTotal: tm.callsTotal,
            tokens5h: tm.tokens5h,
            tokensToday: tm.tokensToday,
            lastUsedAt: tm.lastUsedAt,
          };
        });
        planLabel = `模型家族统计 · ${report.scannedConversations} 会话`;
      }

      this.providers = this.providers.map((p) =>
        p.id === ag.id
          ? {
              ...p,
              planLabel,
              models: nextModels,
              syncConfig: {
                ...p.syncConfig,
                mode: 'antigravity-local',
                lastSyncedAt: report.scannedAt,
                lastError: undefined,
              },
            }
          : p
      );

      void this.persist();
      this.emit();
      return {
        ok: true,
        message:
          official.length > 0
            ? `已同步 Antigravity 官方实时配额（${official.length} 个配额池）`
            : `已同步本机 Antigravity 家族用量（${report.models.length} 个模型家族）`,
      };
    } finally {
      this.syncingIds.delete(ag.id);
      this.emit();
    }
  }

  private checkAutoResets() {
    let changed = false;
    const events: { providerName: string; modelName: string; color: string }[] = [];

    const nextProviders = this.providers.map((provider) => {
      // Real local telemetry providers refresh directly from real transcript/rate-limit timestamps
      if (
        provider.syncConfig.mode === 'antigravity-local' ||
        provider.syncConfig.mode === 'codex-local'
      ) {
        return provider;
      }

      let providerChanged = false;
      const nextModels = provider.models.map((model) => {
        if (!model.resetAt || model.resetIntervalHours <= 0) return model;
        const resetTime = new Date(model.resetAt).getTime();
        if (Number.isNaN(resetTime) || resetTime > this.nowMs) return model;

        const stepMs = model.resetIntervalHours * 3600 * 1000;
        let nextReset = resetTime + stepMs;
        while (nextReset <= this.nowMs) {
          nextReset += stepMs;
        }
        providerChanged = true;
        changed = true;
        events.push({
          providerName: provider.name,
          modelName: model.name,
          color: model.color,
        });
        return {
          ...model,
          remaining: model.limit,
          resetAt: new Date(nextReset).toISOString(),
        };
      });
      return providerChanged ? { ...provider, models: nextModels } : provider;
    });

    if (changed) {
      this.providers = nextProviders;
      void this.persist();
      for (const evt of events) {
        for (const listener of this.resetListeners) {
          listener(evt);
        }
      }
    }
  }

  private mergeExternalFeed(incoming: Partial<AIProvider>[]) {
    let changed = false;
    const map = new Map(this.providers.map((p) => [p.id, p]));
    for (const item of incoming) {
      if (!item.id) continue;
      const existing = map.get(item.id);
      if (existing) {
        map.set(item.id, {
          ...existing,
          ...item,
          models: Array.isArray(item.models) ? (item.models as ModelQuota[]) : existing.models,
        });
        changed = true;
      } else if (item.name && Array.isArray(item.models)) {
        map.set(item.id, {
          id: item.id,
          name: item.name,
          planLabel: item.planLabel ?? '外部实时推送',
          brandColor: item.brandColor ?? '#38bdf8',
          mode: item.mode ?? (item.models.length > 1 ? 'multi-model' : 'unified'),
          pinnedInCompact: Boolean(item.pinnedInCompact),
          models: item.models as ModelQuota[],
          syncConfig: item.syncConfig ?? { mode: 'local' },
        });
        changed = true;
      }
    }
    if (changed) {
      this.providers = Array.from(map.values());
      void this.persist();
      this.emit();
    }
  }

  private async persist() {
    await desktopBridge.writeConfig(STORAGE_KEY, this.providers);
  }

  private emit() {
    for (const listener of this.listeners) {
      listener();
    }
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  onAutoReset(listener: ResetEventListener): () => void {
    this.resetListeners.add(listener);
    return () => {
      this.resetListeners.delete(listener);
    };
  }

  getProviders(): AIProvider[] {
    return this.providers;
  }

  getAntigravityReport(): AntigravityUsageReport | null {
    return this.lastAntigravityReport;
  }

  getNowMs(): number {
    return this.nowMs;
  }

  isSyncing(providerId: string): boolean {
    return this.syncingIds.has(providerId);
  }

  getPinnedProvider(): AIProvider | null {
    return this.providers.find((p) => p.pinnedInCompact) ?? this.providers[0] ?? null;
  }

  pinProvider(providerId: string) {
    this.providers = this.providers.map((p) => ({
      ...p,
      pinnedInCompact: p.id === providerId,
    }));
    void this.persist();
    this.emit();
  }

  upsertProvider(provider: AIProvider) {
    const idx = this.providers.findIndex((p) => p.id === provider.id);
    if (idx >= 0) {
      this.providers = this.providers.map((p) => (p.id === provider.id ? provider : p));
    } else {
      this.providers = [...this.providers, provider];
    }
    void this.persist();
    this.emit();
    if (provider.syncConfig.mode !== 'local' && provider.syncConfig.mode !== 'antigravity-local') {
      void this.syncProvider(provider.id);
    }
  }

  deleteProvider(providerId: string) {
    this.providers = this.providers.filter((p) => p.id !== providerId);
    if (this.providers.length > 0 && !this.providers.some((p) => p.pinnedInCompact)) {
      this.providers[0] = { ...this.providers[0], pinnedInCompact: true };
    }
    void this.persist();
    this.emit();
  }

  upsertModel(providerId: string, model: ModelQuota) {
    this.providers = this.providers.map((p) => {
      if (p.id !== providerId) return p;
      const exists = p.models.some((m) => m.id === model.id);
      const nextModels = exists
        ? p.models.map((m) => (m.id === model.id ? model : m))
        : [...p.models, model];
      return {
        ...p,
        mode: nextModels.length > 1 && p.mode === 'unified' ? 'multi-model' : p.mode,
        models: nextModels,
      };
    });
    void this.persist();
    this.emit();
  }

  deleteModel(providerId: string, modelId: string) {
    this.providers = this.providers.map((p) => {
      if (p.id !== providerId) return p;
      return { ...p, models: p.models.filter((m) => m.id !== modelId) };
    });
    void this.persist();
    this.emit();
  }

  adjustModelRemaining(providerId: string, modelId: string, delta: number) {
    this.providers = this.providers.map((p) => {
      if (p.id !== providerId) return p;
      return {
        ...p,
        models: p.models.map((m) => {
          if (m.id !== modelId) return m;
          const next = Math.max(0, Math.min(m.limit, Number((m.remaining + delta).toFixed(2))));
          return { ...m, remaining: next };
        }),
      };
    });
    void this.persist();
    this.emit();
  }

  resetModelNow(providerId: string, modelId: string) {
    this.providers = this.providers.map((p) => {
      if (p.id !== providerId) return p;
      return {
        ...p,
        models: p.models.map((m) => {
          if (m.id !== modelId) return m;
          const nextReset =
            m.resetIntervalHours > 0
              ? new Date(Date.now() + m.resetIntervalHours * 3600 * 1000).toISOString()
              : m.resetAt;
          return { ...m, remaining: m.limit, resetAt: nextReset };
        }),
      };
    });
    void this.persist();
    this.emit();
  }

  resetProviderAll(providerId: string) {
    this.providers = this.providers.map((p) => {
      if (p.id !== providerId) return p;
      return {
        ...p,
        models: p.models.map((m) => ({
          ...m,
          remaining: m.limit,
          resetAt:
            m.resetIntervalHours > 0
              ? new Date(Date.now() + m.resetIntervalHours * 3600 * 1000).toISOString()
              : m.resetAt,
        })),
      };
    });
    void this.persist();
    this.emit();
  }

  resetToDemoDefaults() {
    this.providers = createDefaultProviders();
    void this.persist();
    void this.syncAntigravityLocal();
    this.emit();
  }

  async syncProvider(providerId: string): Promise<{ ok: boolean; message: string }> {
    const provider = this.providers.find((p) => p.id === providerId);
    if (!provider) return { ok: false, message: '未找到服务商' };

    const cfg = provider.syncConfig;
    if (cfg.mode === 'antigravity-local') {
      return this.syncAntigravityLocal(true);
    }
    if (cfg.mode === 'codex-local') {
      return this.syncCodexLocal();
    }
    if (cfg.mode === 'local') {
      return { ok: true, message: `${provider.name} 使用手动追踪模式` };
    }

    this.syncingIds.add(providerId);
    this.emit();

    try {
      const res = await desktopBridge.fetchOfficialProviderBalance(
        cfg.mode,
        cfg.apiKey,
        cfg.endpoint
      );

      if (!res.ok || !res.data) {
        this.updateSyncStatus(providerId, undefined, res.error ?? `HTTP ${res.status ?? 0}`);
        return { ok: false, message: `${provider.name} 同步失败：${res.error ?? `HTTP ${res.status ?? 0}`}` };
      }

      let remaining: number | null = null;
      let limit: number | null = null;
      let unit: ModelQuota['unit'] | null = null;
      let detailRuleLabel: string | null = null;
      const syncTimeLabel = new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });

      if (cfg.mode === 'openrouter') {
        const dataObj = (res.data as { data?: { limit?: number | null; limit_remaining?: number | null; usage?: number } }).data;
        if (dataObj) {
          if (typeof dataObj.limit_remaining === 'number') {
            remaining = Number(dataObj.limit_remaining.toFixed(2));
            limit = typeof dataObj.limit === 'number' && dataObj.limit > 0 ? dataObj.limit : Math.max(remaining, 10);
            unit = 'usd';
          } else if (typeof dataObj.usage === 'number') {
            remaining = Number(dataObj.usage.toFixed(2));
            limit = Math.max(10, remaining);
            unit = 'usd';
          }
        }
      } else if (cfg.mode === 'deepseek') {
        const infos = (
          res.data as {
            balance_infos?: {
              currency?: string;
              total_balance?: string;
              granted_balance?: string;
              topped_up_balance?: string;
            }[];
          }
        ).balance_infos;
        const picked = Array.isArray(infos)
          ? infos.find((i) => i.currency === 'CNY') ?? infos[0]
          : undefined;
        if (picked && picked.total_balance !== undefined && String(picked.total_balance).trim() !== '') {
          const parsedTotal = parseFloat(String(picked.total_balance));
          if (Number.isFinite(parsedTotal)) {
            remaining = Number(parsedTotal.toFixed(2));
            limit = Math.max(provider.models[0]?.limit ?? 50, remaining || 10);
            unit = picked.currency === 'USD' ? 'usd' : 'cny';
            const sym = unit === 'usd' ? '$' : '¥';
            const granted = parseFloat(String(picked.granted_balance ?? '0'));
            const topped = parseFloat(String(picked.topped_up_balance ?? '0'));
            detailRuleLabel =
              Number.isFinite(granted) && granted > 0
                ? `充值 ${sym}${topped.toFixed(2)} · 赠金 ${sym}${granted.toFixed(2)} · ${syncTimeLabel} 实时`
                : `官方 API 实时余额 · ${syncTimeLabel} 更新`;
          }
        }
      } else if (cfg.mode === 'moonshot') {
        const d = (res.data as { data?: { available_balance?: number } }).data;
        if (d && typeof d.available_balance === 'number') {
          remaining = Number(d.available_balance.toFixed(2));
          limit = Math.max(provider.models[0]?.limit ?? 50, remaining || 10);
          unit = 'cny';
        }
      } else if (cfg.mode === 'siliconflow') {
        const d = (res.data as { data?: { totalBalance?: string; balance?: string } }).data;
        const val = d?.totalBalance ?? d?.balance;
        if (val !== undefined) {
          remaining = Number(parseFloat(String(val)).toFixed(2));
          limit = Math.max(provider.models[0]?.limit ?? 50, remaining || 10);
          unit = 'cny';
        }
      } else if (cfg.mode === 'custom-json') {
        remaining = extractJsonPath(res.data, cfg.jsonRemainingPath);
        limit = extractJsonPath(res.data, cfg.jsonLimitPath);
      }

      if (remaining === null || !Number.isFinite(remaining)) {
        this.updateSyncStatus(providerId, undefined, '接口返回中未能解析余额字段');
        return { ok: false, message: `${provider.name} 响应未解析到余额字段` };
      }

      this.providers = this.providers.map((p) => {
        if (p.id !== providerId) return p;
        const nextModels = p.models.map((m, idx) =>
          idx === 0
            ? {
                ...m,
                remaining,
                limit: limit && limit > 0 ? limit : m.limit,
                unit: unit ?? m.unit,
                resetRuleLabel: detailRuleLabel ?? `官方 API 实测 · ${syncTimeLabel} 更新`,
              }
            : m
        );
        return {
          ...p,
          models: nextModels,
          syncConfig: {
            ...p.syncConfig,
            lastSyncedAt: new Date().toISOString(),
            lastError: undefined,
          },
        };
      });
      void this.persist();
      this.emit();
      return { ok: true, message: `${provider.name} 官方实时余额同步成功` };
    } finally {
      this.syncingIds.delete(providerId);
      this.emit();
    }
  }

  private updateSyncStatus(providerId: string, lastSyncedAt?: string, lastError?: string) {
    this.providers = this.providers.map((p) =>
      p.id === providerId
        ? {
            ...p,
            syncConfig: {
              ...p.syncConfig,
              lastSyncedAt: lastSyncedAt ?? p.syncConfig.lastSyncedAt,
              lastError,
            },
          }
        : p
    );
    void this.persist();
    this.emit();
  }
}

export const quotaStore = new QuotaStore();

export function useQuotaStore() {
  const [, setTick] = useState(0);
  useEffect(() => quotaStore.subscribe(() => setTick((t) => t + 1)), []);
  return {
    providers: quotaStore.getProviders(),
    pinnedProvider: quotaStore.getPinnedProvider(),
    antigravityReport: quotaStore.getAntigravityReport(),
    nowMs: quotaStore.getNowMs(),
    store: quotaStore,
  };
}
