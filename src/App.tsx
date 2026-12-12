import React, { useEffect, useState } from 'react';
import { Moon, Palette, RotateCcw, Sun } from 'lucide-react';
import { desktopBridge } from './framework/bridge/desktopBridge';
import { DynamicIslandShell } from './framework/components/DynamicIslandShell';
import { LiquidGlassSurface } from './framework/components/LiquidGlassSurface';
import { OverlayLayers } from './framework/components/OverlayLayers';
import { IslandProvider, useIsland } from './framework/IslandProvider';
import { pluginRegistry } from './framework/PluginRegistry';
import type { TaskbarDockPosition } from './framework/types';
import { aiQuotaPlugin } from './plugins/ai-quota';
import { quotaStore } from './plugins/ai-quota/quotaStore';
import { desktopHubPlugin } from './plugins/desktop-hub';
import { liveActivitiesPlugin } from './plugins/live-activities';
import { FloatingDesktopLyrics, lyricsPlugin } from './plugins/lyrics';
import { spotlightSearchPlugin } from './plugins/spotlight-search';
import { weatherPlugin } from './plugins/weather';

// All capabilities unified into ONE extensible Liquid Glass Dynamic Island:
pluginRegistry.register(aiQuotaPlugin);
pluginRegistry.register(spotlightSearchPlugin);
pluginRegistry.register(desktopHubPlugin);
pluginRegistry.register(weatherPlugin);
pluginRegistry.register(lyricsPlugin);
pluginRegistry.register(liveActivitiesPlugin);

const ISLAND_PLACEMENT_KEY = 'island_placement_v2';

/**
 * Connects background plugin events (e.g. automatic quota reset) to Island Toasts (Z-Layer 20).
 */
const QuotaNotificationBridge: React.FC = () => {
  const { pluginCtx } = useIsland();

  useEffect(() => {
    return quotaStore.onAutoReset((evt) => {
      pluginCtx.pushToast({
        title: `${evt.providerName} · ${evt.modelName} 额度已重置`,
        subtitle: '已恢复至满额并开启新一轮重置倒计时',
        accentColor: evt.color,
        icon: <RotateCcw size={14} color={evt.color} />,
        onClick: () => {
          pluginCtx.setActivePlugin('ai-quota');
          pluginCtx.expand();
        },
      });
    });
  }, [pluginCtx]);

  return null;
};

/**
 * Shown ONLY in browser preview mode (hidden when running as native Electron Windows overlay).
 */
const PreviewEnvironmentBar: React.FC<{
  wallpaper: 'midnight' | 'daylight';
  onToggleWallpaper: () => void;
}> = ({ wallpaper, onToggleWallpaper }) => {
  const { glassTheme, pluginCtx } = useIsland();
  if (desktopBridge.isElectron) return null;

  return (
    <div
      style={{
        position: 'fixed',
        top: 10,
        right: 14,
        zIndex: 5,
      }}
    >
      <LiquidGlassSurface
        style={{
          borderRadius: 999,
          padding: '4px 8px',
          display: 'flex',
          alignItems: 'center',
          gap: 6,
          fontSize: 11,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <button
            type="button"
            className="glass-pill-btn"
            onClick={onToggleWallpaper}
            style={{ height: 24, padding: '0 8px', fontSize: 11 }}
            title="切换预览壁纸（检验深浅背景液态玻璃折射）"
          >
            {wallpaper === 'midnight' ? <Sun size={12} /> : <Moon size={12} />}
            <span>{wallpaper === 'midnight' ? '浅色壁纸' : '深色壁纸'}</span>
          </button>
          <button
            type="button"
            className="glass-pill-btn"
            style={{ height: 24, padding: '0 8px', fontSize: 11 }}
            title="快速切换液态玻璃光学材质"
            onClick={() => {
              const order = ['obsidian', 'crystal', 'aurora'] as const;
              const next = order[(order.indexOf(glassTheme) + 1) % order.length];
              pluginCtx.setGlassTheme(next);
            }}
          >
            <Palette size={12} />
            <span>材质</span>
          </button>
        </div>
      </LiquidGlassSurface>
    </div>
  );
};

const UnifiedIslandDesktop: React.FC<{
  wallpaper: 'midnight' | 'daylight';
  onToggleWallpaper: () => void;
}> = ({ wallpaper, onToggleWallpaper }) => {
  const { pluginCtx } = useIsland();
  const [placement, setPlacement] = useState<TaskbarDockPosition>('bottom');

  useEffect(() => {
    let mounted = true;
    desktopBridge.readConfig(ISLAND_PLACEMENT_KEY).then((val) => {
      if (!mounted) return;
      if (val === 'top' || val === 'bottom') {
        setPlacement(val);
      }
    });
    return () => {
      mounted = false;
    };
  }, []);

  const handlePlacementChange = (next: TaskbarDockPosition) => {
    setPlacement(next);
    void desktopBridge.writeConfig(ISLAND_PLACEMENT_KEY, next);
  };

  return (
    <>
      {!desktopBridge.isElectron && (
        <div className="preview-backdrop" data-wallpaper={wallpaper} />
      )}
      <QuotaNotificationBridge />

      {/* ONE Single Unified Liquid Glass Dynamic Island replacing the Windows Taskbar */}
      <DynamicIslandShell
        placement={placement}
        onPlacementChange={handlePlacementChange}
      />

      {/* Optional Translucent Floating Karaoke Lyrics (when toggled on in Lyrics tab) */}
      <FloatingDesktopLyrics
        onOpenIsland={() => {
          pluginCtx.setActivePlugin('lyrics');
          pluginCtx.expand();
        }}
      />

      {/* Global Z-20 Toasts, Z-40 Popovers/ContextMenus, Z-50 Confirms */}
      <OverlayLayers />

      {/* Browser-only preview wallpaper/theme switcher */}
      <PreviewEnvironmentBar
        wallpaper={wallpaper}
        onToggleWallpaper={onToggleWallpaper}
      />
    </>
  );
};

export const App: React.FC = () => {
  const [wallpaper, setWallpaper] = useState<'midnight' | 'daylight'>('midnight');

  return (
    <IslandProvider>
      <UnifiedIslandDesktop
        wallpaper={wallpaper}
        onToggleWallpaper={() =>
          setWallpaper((w) => (w === 'midnight' ? 'daylight' : 'midnight'))
        }
      />
    </IslandProvider>
  );
};

export default App;
