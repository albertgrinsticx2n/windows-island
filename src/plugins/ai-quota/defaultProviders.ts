import type { AIProvider } from './types';

/**
 * Starts ONLY with 100% real data sources — zero fabricated demo providers!
 * Antigravity automatically scans local conversation transcripts (`~/.gemini/antigravity/brain`)
 * in real time; other AI services (DeepSeek / OpenRouter / Kimi / SiliconFlow / Claude / ChatGPT)
 * can be bound by the user via real API keys or explicit manual tracking.
 */
export function createDefaultProviders(): AIProvider[] {
  return [
    {
      id: 'antigravity',
      name: 'Antigravity',
      planLabel: '本机实时遥测',
      brandColor: '#38bdf8',
      mode: 'multi-model',
      pinnedInCompact: true,
      syncConfig: {
        mode: 'antigravity-local',
      },
      models: [],
    },
  ];
}
