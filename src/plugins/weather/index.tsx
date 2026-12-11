import { CloudSun, MapPin, RefreshCw, RotateCcw } from 'lucide-react';
import type { IslandPlugin } from '../../framework/types';
import {
  openCitySwitcherSheet,
  TaskbarWeatherChip,
  WeatherCompactView,
  WeatherExpandedView,
  WeatherPeekView,
} from './components/WeatherViews';
import { getWmoWeatherMeta, useWeatherStore, weatherStore } from './weatherStore';

export type { TaskbarWeatherChipProps } from './components/WeatherViews';
export { TaskbarWeatherChip, useWeatherStore, weatherStore, getWmoWeatherMeta };

export const weatherPlugin: IslandPlugin = {
  id: 'weather',
  name: '实时天气',
  shortName: '天气',
  description: '基于 Open-Meteo 的零密钥全球实时天气、24小时逐时与7天预报',
  version: '1.0.0',
  accentColor: '#38bdf8',
  compactWidth: 224,
  peekWidth: 380,
  expandedWidth: 468,

  icon: ({ size = 15, className }) => <CloudSun size={size} className={className} />,

  renderCompact: (ctx) => <WeatherCompactView ctx={ctx} />,
  renderPeek: (ctx) => <WeatherPeekView ctx={ctx} />,
  renderExpanded: (ctx) => <WeatherExpandedView ctx={ctx} />,

  getBadgeDot: () => {
    const weather = weatherStore.getWeather();
    const code = weather.current.weatherCode;
    // Highlight severe weather (heavy rain / snow / thunderstorms)
    if (code >= 95) return { color: '#a78bfa', pulse: true };
    if (code >= 63 || weather.current.precipProb >= 75) return { color: '#60a5fa', pulse: false };
    return null;
  },

  getQuickActions: (ctx) => [
    {
      id: 'weather-refresh-now',
      label: '立即刷新实时天气',
      icon: <RefreshCw size={13} color="#38bdf8" />,
      onSelect: () => {
        void weatherStore.refreshActiveCity(true).then((res) => {
          const cur = weatherStore.getWeather().current;
          const meta = getWmoWeatherMeta(cur.weatherCode, cur.isDay);
          ctx.pushToast({
            title: res.ok ? '天气已更新' : '离线示例模式',
            subtitle: res.message,
            accentColor: res.ok ? meta.accentColor : '#fbbf24',
          });
        });
      },
    },
    {
      id: 'weather-switch-city',
      label: '搜索 / 切换城市',
      icon: <MapPin size={13} color="#34d399" />,
      onSelect: () => {
        ctx.expand();
        openCitySwitcherSheet(ctx);
      },
    },
  ],

  renderSettings: (ctx) => {
    const active = weatherStore.getActiveCity();
    const favorites = weatherStore.getFavorites();
    return (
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
          当前城市：<strong style={{ color: 'var(--text-primary)' }}>{active.name}</strong>（已收藏{' '}
          {favorites.length} 个城市）。数据由 Open-Meteo 免费气象接口提供，每 15 分钟自动刷新，离线时平滑回退至内置示例数据。
        </div>
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6 }}>
          <button
            type="button"
            className="glass-pill-btn"
            onClick={() => {
              weatherStore.resetDefaultCities();
              ctx.pushToast({ title: '已恢复默认城市列表', accentColor: '#38bdf8' });
            }}
          >
            <RotateCcw size={12} />
            <span>恢复默认城市</span>
          </button>
          <button
            type="button"
            className="glass-pill-btn glass-pill-btn-primary"
            onClick={() => openCitySwitcherSheet(ctx)}
          >
            <MapPin size={12} />
            <span>管理城市</span>
          </button>
        </div>
      </div>
    );
  },
};
