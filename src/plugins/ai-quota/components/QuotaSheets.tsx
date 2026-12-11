import React, { useState } from 'react';
import { quotaStore } from '../quotaStore';
import type { AIProvider, ModelQuota, ProviderQuotaMode, ProviderSyncMode, QuotaUnit } from '../types';

const COLOR_SWATCHES = ['#38bdf8', '#818cf8', '#a78bfa', '#34d399', '#fb923c', '#f59e0b', '#f472b6', '#60a5fa'];

interface ModelEditorSheetProps {
  providerId: string;
  existingModel?: ModelQuota;
  onClose: () => void;
  onSaved?: (msg: string) => void;
}

export const ModelEditorSheet: React.FC<ModelEditorSheetProps> = ({
  providerId,
  existingModel,
  onClose,
  onSaved,
}) => {
  const initialHoursRemaining = (() => {
    if (!existingModel?.resetAt) return existingModel?.resetIntervalHours ?? 5;
    const diffH = (new Date(existingModel.resetAt).getTime() - Date.now()) / 3600000;
    return Math.max(0, Number(diffH.toFixed(2)));
  })();

  const [name, setName] = useState(existingModel?.name ?? '');
  const [badge, setBadge] = useState(existingModel?.badge ?? '主力');
  const [unit, setUnit] = useState<QuotaUnit>(existingModel?.unit ?? 'percent');
  const [limit, setLimit] = useState(String(existingModel?.limit ?? 100));
  const [remaining, setRemaining] = useState(String(existingModel?.remaining ?? 100));
  const [hoursUntilReset, setHoursUntilReset] = useState(String(initialHoursRemaining));
  const [resetIntervalHours, setResetIntervalHours] = useState(
    String(existingModel?.resetIntervalHours ?? 5)
  );
  const [resetRuleLabel, setResetRuleLabel] = useState(
    existingModel?.resetRuleLabel ?? '每5小时滚动重置'
  );
  const [color, setColor] = useState(existingModel?.color ?? COLOR_SWATCHES[0]);

  const parsedLimit = Math.max(1, Number(limit) || 100);
  const parsedRemaining = Math.max(0, Math.min(parsedLimit, Number(remaining) || 0));

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;

    const intervalH = Math.max(0, Number(resetIntervalHours) || 0);
    const untilH = Math.max(0, Number(hoursUntilReset) || 0);
    const resetAt =
      intervalH > 0 || untilH > 0
        ? new Date(Date.now() + untilH * 3600 * 1000).toISOString()
        : '';

    const model: ModelQuota = {
      id: existingModel?.id ?? `model_${Date.now()}`,
      name: name.trim(),
      badge: badge.trim() || undefined,
      unit,
      limit: parsedLimit,
      remaining: parsedRemaining,
      resetAt,
      resetIntervalHours: intervalH,
      resetRuleLabel: resetRuleLabel.trim() || (intervalH > 0 ? `每${intervalH}小时重置` : '手动校准'),
      color,
    };

    quotaStore.upsertModel(providerId, model);
    onSaved?.(existingModel ? `已更新 ${model.name}` : `已添加模型 ${model.name}`);
    onClose();
  };

  return (
    <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={{ display: 'grid', gridTemplateColumns: '1.5fr 1fr', gap: 8 }}>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <span style={{ fontSize: 11, color: 'var(--text-secondary)' }}>模型名称</span>
          <input
            className="glass-input"
            placeholder="例如 Gemini 4 Neon"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
          />
        </label>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <span style={{ fontSize: 11, color: 'var(--text-secondary)' }}>标签</span>
          <input
            className="glass-input"
            placeholder="旗舰 / 推理"
            value={badge}
            onChange={(e) => setBadge(e.target.value)}
          />
        </label>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8 }}>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <span style={{ fontSize: 11, color: 'var(--text-secondary)' }}>计量单位</span>
          <select
            className="glass-select"
            value={unit}
            onChange={(e) => {
              const nextUnit = e.target.value as QuotaUnit;
              setUnit(nextUnit);
              if (nextUnit === 'percent') {
                setLimit('100');
                setRemaining(String(Math.min(100, parsedRemaining)));
              }
            }}
          >
            <option value="percent">百分比 (%)</option>
            <option value="requests">请求次数</option>
            <option value="cny">人民币 (¥)</option>
            <option value="usd">美元 ($)</option>
          </select>
        </label>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <span style={{ fontSize: 11, color: 'var(--text-secondary)' }}>当前剩余</span>
          <input
            className="glass-input tabular-nums"
            type="number"
            step={unit === 'usd' || unit === 'cny' ? '0.01' : '1'}
            min="0"
            max={parsedLimit}
            value={remaining}
            onChange={(e) => setRemaining(e.target.value)}
          />
        </label>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <span style={{ fontSize: 11, color: 'var(--text-secondary)' }}>总额度 / 5h 上限</span>
          <input
            className="glass-input tabular-nums"
            type="number"
            step={unit === 'usd' || unit === 'cny' ? '0.01' : '1'}
            min="1"
            value={limit}
            onChange={(e) => setLimit(e.target.value)}
          />
        </label>
      </div>

      {/* Quick Slider Calibration */}
      <div className="glass-subcard" style={{ padding: '9px 12px', borderRadius: 14 }}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            fontSize: 11.5,
            marginBottom: 6,
          }}
        >
          <span style={{ color: 'var(--text-secondary)' }}>快速拖动校准剩余量</span>
          <span className="tabular-nums" style={{ fontWeight: 600, color }}>
            {Math.round((parsedRemaining / parsedLimit) * 100)}%
          </span>
        </div>
        <input
          type="range"
          min={0}
          max={parsedLimit}
          step={unit === 'usd' ? 0.1 : 1}
          value={parsedRemaining}
          onChange={(e) => setRemaining(e.target.value)}
          style={{ width: '100%', accentColor: color, cursor: 'pointer' }}
        />
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <span style={{ fontSize: 11, color: 'var(--text-secondary)' }}>距下次重置（小时）</span>
          <input
            className="glass-input tabular-nums"
            type="number"
            step="0.1"
            min="0"
            value={hoursUntilReset}
            onChange={(e) => setHoursUntilReset(e.target.value)}
          />
        </label>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <span style={{ fontSize: 11, color: 'var(--text-secondary)' }}>自动重置周期（小时）</span>
          <input
            className="glass-input tabular-nums"
            type="number"
            step="1"
            min="0"
            value={resetIntervalHours}
            onChange={(e) => setResetIntervalHours(e.target.value)}
          />
        </label>
      </div>

      <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        <span style={{ fontSize: 11, color: 'var(--text-secondary)' }}>重置规则描述</span>
        <input
          className="glass-input"
          placeholder="例如：每5小时滚动重置 / 每日 08:00 重置"
          value={resetRuleLabel}
          onChange={(e) => setResetRuleLabel(e.target.value)}
        />
      </label>

      {/* Color Swatch */}
      <div>
        <div style={{ fontSize: 11, color: 'var(--text-secondary)', marginBottom: 6 }}>强调色</div>
        <div style={{ display: 'flex', gap: 8 }}>
          {COLOR_SWATCHES.map((swatch) => (
            <button
              key={swatch}
              type="button"
              onClick={() => setColor(swatch)}
              style={{
                width: 22,
                height: 22,
                borderRadius: 999,
                background: swatch,
                border: color === swatch ? '2.5px solid #fff' : '2px solid transparent',
                boxShadow: color === swatch ? `0 0 0 2px ${swatch}88` : 'none',
                cursor: 'pointer',
              }}
            />
          ))}
        </div>
      </div>

      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 4 }}>
        <button type="button" className="glass-pill-btn" onClick={onClose}>
          取消
        </button>
        <button type="submit" className="glass-pill-btn glass-pill-btn-primary">
          {existingModel ? '保存修改' : '添加模型'}
        </button>
      </div>
    </form>
  );
};

interface ProviderEditorSheetProps {
  existingProvider?: AIProvider;
  onClose: () => void;
  onSaved?: (msg: string) => void;
}

export const ProviderEditorSheet: React.FC<ProviderEditorSheetProps> = ({
  existingProvider,
  onClose,
  onSaved,
}) => {
  const [name, setName] = useState(existingProvider?.name ?? 'DeepSeek API');
  const [planLabel, setPlanLabel] = useState(existingProvider?.planLabel ?? '官方实时 API');
  const [brandColor, setBrandColor] = useState(existingProvider?.brandColor ?? '#60a5fa');
  const [mode, setMode] = useState<ProviderQuotaMode>(existingProvider?.mode ?? 'balance');
  const [syncMode, setSyncMode] = useState<ProviderSyncMode>(
    existingProvider?.syncConfig.mode ?? 'deepseek'
  );
  const [endpoint, setEndpoint] = useState(existingProvider?.syncConfig.endpoint ?? '');
  const [apiKey, setApiKey] = useState(existingProvider?.syncConfig.apiKey ?? '');
  const [jsonRemainingPath, setJsonRemainingPath] = useState(
    existingProvider?.syncConfig.jsonRemainingPath ?? 'data.remaining'
  );
  const [jsonLimitPath, setJsonLimitPath] = useState(
    existingProvider?.syncConfig.jsonLimitPath ?? 'data.limit'
  );
  const [copiedScript, setCopiedScript] = useState(false);

  const webUserscript = `// ==UserScript==
// @name         Liquid Island 网页订阅 AI 自动记次同步
// @namespace    liquid-island
// @version      1.0
// @match        https://chatgpt.com/*
// @match        https://claude.ai/*
// @grant        GM_xmlhttpRequest
// @connect      127.0.0.1
// ==/UserScript==
(function () {
  const isClaude = location.hostname.includes('claude.ai');
  const sendTick = () => {
    GM_xmlhttpRequest({
      method: 'POST',
      url: 'http://127.0.0.1:47891/api/quota',
      headers: { 'Content-Type': 'application/json' },
      data: JSON.stringify({
        action: 'tick',
        providerId: isClaude ? 'claude-web' : 'chatgpt-web',
        providerName: isClaude ? 'Claude 网页版' : 'ChatGPT 网页版',
        modelName: isClaude ? 'Claude 5h 窗口' : 'GPT 3h 窗口',
        delta: -1,
        limit: isClaude ? 45 : 80,
        resetIntervalHours: isClaude ? 5 : 3
      })
    });
  };
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      const el = document.activeElement;
      if (el && (el.tagName === 'TEXTAREA' || el.getAttribute('contenteditable') === 'true')) {
        setTimeout(sendTick, 200);
      }
    }
  }, true);
})();`;

  const applySubscriptionTemplate = (tpl: 'chatgpt' | 'claude' | 'cursor') => {
    const now = Date.now();
    if (tpl === 'chatgpt') {
      quotaStore.upsertProvider({
        id: 'chatgpt-web',
        name: 'ChatGPT 网页版',
        planLabel: 'Plus · 订阅追踪',
        brandColor: '#10b981',
        mode: 'multi-model',
        pinnedInCompact: false,
        syncConfig: { mode: 'local' },
        models: [
          {
            id: 'chatgpt-web_main',
            name: 'GPT 3h 窗口',
            badge: 'Plus',
            remaining: 80,
            limit: 80,
            unit: 'requests',
            resetAt: '',
            resetIntervalHours: 3,
            resetRuleLabel: '每 3 小时滚动重置（支持油猴脚本自动记次）',
            color: '#10b981',
          },
          {
            id: 'chatgpt-web_reasoning',
            name: '深度推理 / Research',
            badge: '周/月限额',
            remaining: 25,
            limit: 25,
            unit: 'requests',
            resetAt: new Date(now + 7 * 24 * 3600 * 1000).toISOString(),
            resetIntervalHours: 168,
            resetRuleLabel: '每周重置',
            color: '#2dd4bf',
          },
        ],
      });
      onSaved?.('已添加 ChatGPT 网页版订阅模板（可配合油猴脚本自动扣次）');
      onClose();
    } else if (tpl === 'claude') {
      quotaStore.upsertProvider({
        id: 'claude-web',
        name: 'Claude 网页版',
        planLabel: 'Pro / Max · 订阅追踪',
        brandColor: '#fb923c',
        mode: 'multi-model',
        pinnedInCompact: false,
        syncConfig: { mode: 'local' },
        models: [
          {
            id: 'claude-web_main',
            name: 'Claude 5h 窗口',
            badge: 'Pro',
            remaining: 45,
            limit: 45,
            unit: 'requests',
            resetAt: '',
            resetIntervalHours: 5,
            resetRuleLabel: '每 5 小时滚动重置（支持油猴脚本自动记次）',
            color: '#fb923c',
          },
        ],
      });
      onSaved?.('已添加 Claude 网页版订阅模板');
      onClose();
    } else {
      quotaStore.upsertProvider({
        id: 'cursor-sub',
        name: 'Cursor',
        planLabel: 'Pro · 月度订阅',
        brandColor: '#a78bfa',
        mode: 'unified',
        pinnedInCompact: false,
        syncConfig: { mode: 'local' },
        models: [
          {
            id: 'cursor-fast',
            name: '快速高级请求',
            badge: '月度',
            remaining: 500,
            limit: 500,
            unit: 'requests',
            resetAt: new Date(now + 30 * 24 * 3600 * 1000).toISOString(),
            resetIntervalHours: 720,
            resetRuleLabel: '每月账单日重置',
            color: '#a78bfa',
          },
        ],
      });
      onSaved?.('已添加 Cursor Pro 订阅模板');
      onClose();
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;

    const defaultModels: ModelQuota[] = existingProvider?.models ?? [
      {
        id: `m_${Date.now()}`,
        name: mode === 'balance' ? '账户余额' : mode === 'multi-model' ? '主力模型' : '通用配额',
        badge: mode === 'balance' ? 'API' : '默认',
        remaining: mode === 'balance' ? 20 : 100,
        limit: mode === 'balance' ? 20 : 100,
        unit: mode === 'balance' ? 'usd' : 'percent',
        resetAt: mode === 'balance' ? '' : new Date(Date.now() + 5 * 3600 * 1000).toISOString(),
        resetIntervalHours: mode === 'balance' ? 0 : 5,
        resetRuleLabel: mode === 'balance' ? '按量扣减' : '每5小时滚动重置',
        color: brandColor,
      },
    ];

    const provider: AIProvider = {
      id: existingProvider?.id ?? `ai_${Date.now()}`,
      name: name.trim(),
      planLabel: planLabel.trim() || 'Standard',
      brandColor,
      mode,
      pinnedInCompact: existingProvider?.pinnedInCompact ?? false,
      models: defaultModels,
      syncConfig: {
        mode: syncMode,
        endpoint: endpoint.trim() || undefined,
        apiKey: apiKey.trim() || undefined,
        jsonRemainingPath: jsonRemainingPath.trim() || undefined,
        jsonLimitPath: jsonLimitPath.trim() || undefined,
        lastSyncedAt: existingProvider?.syncConfig.lastSyncedAt,
      },
    };

    quotaStore.upsertProvider(provider);
    onSaved?.(existingProvider ? `已更新 ${provider.name}` : `已添加 AI 服务 ${provider.name}`);
    onClose();
  };

  return (
    <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {/* Quick Subscription AI Templates + Browser Webhook Userscript */}
      {!existingProvider && (
        <div
          className="glass-subcard"
          style={{ padding: 10, borderRadius: 14, display: 'flex', flexDirection: 'column', gap: 8 }}
        >
          <div style={{ fontSize: 11.5, fontWeight: 600 }}>
            订阅制 AI 快捷接入（无 API Key 也能自动追踪）
          </div>
          <div style={{ fontSize: 10.5, color: 'var(--text-secondary)', lineHeight: 1.45 }}>
            • <strong>ChatGPT Plus / Codex</strong>：若本机装有 Codex，灵动岛已自动读取官方真实 5h/7d 速率。<br />
            • <strong>网页版 ChatGPT / Claude</strong>：下方一键添加订阅模板，并复制油猴脚本即可在网页发消息时自动通过本机 <code style={{ fontFamily: 'var(--font-mono)' }}>127.0.0.1:47891</code> 扣次计时！
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            <button
              type="button"
              className="glass-pill-btn"
              onClick={() => applySubscriptionTemplate('chatgpt')}
            >
              + ChatGPT 网页版
            </button>
            <button
              type="button"
              className="glass-pill-btn"
              onClick={() => applySubscriptionTemplate('claude')}
            >
              + Claude 网页版
            </button>
            <button
              type="button"
              className="glass-pill-btn"
              onClick={() => applySubscriptionTemplate('cursor')}
            >
              + Cursor Pro
            </button>
            <button
              type="button"
              className="glass-pill-btn glass-pill-btn-primary"
              onClick={() => {
                void navigator.clipboard?.writeText(webUserscript);
                setCopiedScript(true);
                window.setTimeout(() => setCopiedScript(false), 2600);
              }}
            >
              {copiedScript ? '已复制油猴脚本 ✓' : '复制网页自动同步油猴脚本'}
            </button>
          </div>
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: '1.35fr 1fr', gap: 8 }}>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <span style={{ fontSize: 11, color: 'var(--text-secondary)' }}>AI 服务名称</span>
          <input
            className="glass-input"
            placeholder="例如 Gemini / OpenRouter / Copilot"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
          />
        </label>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <span style={{ fontSize: 11, color: 'var(--text-secondary)' }}>套餐 / 计划名</span>
          <input
            className="glass-input"
            placeholder="Pro / Ultra / API"
            value={planLabel}
            onChange={(e) => setPlanLabel(e.target.value)}
          />
        </label>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <span style={{ fontSize: 11, color: 'var(--text-secondary)' }}>配额形态</span>
          <select
            className="glass-select"
            value={mode}
            onChange={(e) => setMode(e.target.value as ProviderQuotaMode)}
          >
            <option value="multi-model">多模型独立配额（如 Antigravity）</option>
            <option value="unified">统一共享配额（如 Cursor）</option>
            <option value="balance">API 按量余额（如 DeepSeek）</option>
          </select>
        </label>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <span style={{ fontSize: 11, color: 'var(--text-secondary)' }}>数据来源 / 官方同步</span>
          <select
            className="glass-select"
            value={syncMode}
            onChange={(e) => {
              const nextSync = e.target.value as ProviderSyncMode;
              setSyncMode(nextSync);
              if (!existingProvider) {
                if (nextSync === 'deepseek') { setName('DeepSeek API'); setPlanLabel('官方实时余额'); setMode('balance'); setBrandColor('#60a5fa'); }
                else if (nextSync === 'openrouter') { setName('OpenRouter'); setPlanLabel('官方实时余额'); setMode('balance'); setBrandColor('#a78bfa'); }
                else if (nextSync === 'moonshot') { setName('Moonshot Kimi'); setPlanLabel('官方实时余额'); setMode('balance'); setBrandColor('#34d399'); }
                else if (nextSync === 'siliconflow') { setName('硅基流动 SiliconFlow'); setPlanLabel('官方实时余额'); setMode('balance'); setBrandColor('#f472b6'); }
                else if (nextSync === 'local') { setName(''); setPlanLabel('手动订阅追踪'); setMode('multi-model'); }
              }
            }}
          >
            <option value="deepseek">DeepSeek 官方余额 API</option>
            <option value="openrouter">OpenRouter 官方 Key 余额 API</option>
            <option value="moonshot">Moonshot (Kimi) 官方余额 API</option>
            <option value="siliconflow">硅基流动 SiliconFlow 官方余额 API</option>
            <option value="custom-json">自定义 HTTP JSON 接口</option>
            <option value="local">本地手动追踪 + 倒计时重置</option>
          </select>
        </label>
      </div>

      {syncMode !== 'local' && syncMode !== 'antigravity-local' && (
        <div
          className="glass-subcard"
          style={{ padding: 10, borderRadius: 14, display: 'flex', flexDirection: 'column', gap: 8 }}
        >
          <div style={{ fontSize: 11.5, fontWeight: 600 }}>实时 API 同步配置</div>
          {(syncMode === 'custom-json' || endpoint) && (
            <label style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
              <span style={{ fontSize: 10.5, color: 'var(--text-secondary)' }}>Endpoint URL</span>
              <input
                className="glass-input"
                placeholder={
                  syncMode === 'openrouter'
                    ? 'https://openrouter.ai/api/v1/auth/key'
                    : syncMode === 'deepseek'
                      ? 'https://api.deepseek.com/user/balance'
                      : 'https://your-service.example/quota.json'
                }
                value={endpoint}
                onChange={(e) => setEndpoint(e.target.value)}
              />
            </label>
          )}
          <label style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
            <span style={{ fontSize: 10.5, color: 'var(--text-secondary)' }}>
              Bearer API Key（仅保存在本机配置）
            </span>
            <input
              className="glass-input"
              type="password"
              placeholder="sk-..."
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
            />
          </label>
          {syncMode === 'custom-json' && (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                <span style={{ fontSize: 10.5, color: 'var(--text-secondary)' }}>剩余字段路径</span>
                <input
                  className="glass-input"
                  value={jsonRemainingPath}
                  onChange={(e) => setJsonRemainingPath(e.target.value)}
                />
              </label>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                <span style={{ fontSize: 10.5, color: 'var(--text-secondary)' }}>总额字段路径</span>
                <input
                  className="glass-input"
                  value={jsonLimitPath}
                  onChange={(e) => setJsonLimitPath(e.target.value)}
                />
              </label>
            </div>
          )}
        </div>
      )}

      <div>
        <div style={{ fontSize: 11, color: 'var(--text-secondary)', marginBottom: 6 }}>品牌主题色</div>
        <div style={{ display: 'flex', gap: 8 }}>
          {COLOR_SWATCHES.map((swatch) => (
            <button
              key={swatch}
              type="button"
              onClick={() => setBrandColor(swatch)}
              style={{
                width: 22,
                height: 22,
                borderRadius: 999,
                background: swatch,
                border: brandColor === swatch ? '2.5px solid #fff' : '2px solid transparent',
                boxShadow: brandColor === swatch ? `0 0 0 2px ${swatch}88` : 'none',
                cursor: 'pointer',
              }}
            />
          ))}
        </div>
      </div>

      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 4 }}>
        <button type="button" className="glass-pill-btn" onClick={onClose}>
          取消
        </button>
        <button type="submit" className="glass-pill-btn glass-pill-btn-primary">
          {existingProvider ? '保存服务商' : '创建服务商'}
        </button>
      </div>
    </form>
  );
};
