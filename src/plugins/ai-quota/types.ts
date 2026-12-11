export type QuotaUnit = 'percent' | 'requests' | 'usd' | 'cny';

export type ProviderQuotaMode = 'multi-model' | 'unified' | 'balance';

export type ProviderSyncMode =
  | 'antigravity-local'
  | 'codex-local'
  | 'deepseek'
  | 'openrouter'
  | 'moonshot'
  | 'siliconflow'
  | 'custom-json'
  | 'local';

export interface ModelQuota {
  id: string;
  name: string;
  badge?: string;
  remaining: number;
  limit: number;
  unit: QuotaUnit;
  /** ISO timestamp when this model's quota resets; empty string when idle/non-resetting */
  resetAt: string;
  /** Automatic rolling/periodic reset interval in hours (0 = manual/non-resetting) */
  resetIntervalHours: number;
  resetRuleLabel: string;
  color: string;
  /** Real local telemetry fields (populated for Antigravity live log scanning) */
  calls5h?: number;
  callsToday?: number;
  callsTotal?: number;
  tokens5h?: number;
  tokensToday?: number;
  lastUsedAt?: string;
}

export interface ProviderSyncConfig {
  mode: ProviderSyncMode;
  endpoint?: string;
  apiKey?: string;
  jsonRemainingPath?: string;
  jsonLimitPath?: string;
  lastSyncedAt?: string;
  lastError?: string;
}

export interface AIProvider {
  id: string;
  name: string;
  planLabel: string;
  brandColor: string;
  mode: ProviderQuotaMode;
  pinnedInCompact: boolean;
  models: ModelQuota[];
  syncConfig: ProviderSyncConfig;
}
