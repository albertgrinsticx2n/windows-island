import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Check,
  Cloud,
  CloudDrizzle,
  CloudFog,
  CloudLightning,
  CloudMoon,
  CloudRain,
  CloudRainWind,
  CloudSnow,
  CloudSun,
  Droplets,
  Gauge,
  Loader2,
  MapPin,
  Moon,
  Plus,
  RefreshCw,
  Search,
  Sun,
  SunMedium,
  Trash2,
  Wind,
  X,
} from 'lucide-react';
import { SPRING_SNAPPY, SPRING_TAP } from '../../../framework/motion/springs';
import type { IslandPluginContext } from '../../../framework/types';
import type { GeocodingResult, WeatherCity, WeatherIconKind } from '../types';
import { getWmoWeatherMeta, useWeatherStore } from '../weatherStore';

/* ==========================================================================
   Animated Weather Icon & Helpers
   ========================================================================== */

interface WeatherIconProps {
  kind: WeatherIconKind;
  size?: number;
  color?: string;
  animated?: boolean;
}

export const WeatherIcon: React.FC<WeatherIconProps> = ({
  kind,
  size = 16,
  color,
  animated = true,
}) => {
  const iconNode = (() => {
    switch (kind) {
      case 'sun':
        return <Sun size={size} color={color ?? '#fbbf24'} />;
      case 'moon':
        return <Moon size={size} color={color ?? '#a5b4fc'} />;
      case 'cloud-sun':
        return <CloudSun size={size} color={color ?? '#38bdf8'} />;
      case 'cloud-moon':
        return <CloudMoon size={size} color={color ?? '#93c5fd'} />;
      case 'cloud':
        return <Cloud size={size} color={color ?? '#cbd5e1'} />;
      case 'fog':
        return <CloudFog size={size} color={color ?? '#cbd5e1'} />;
      case 'drizzle':
        return <CloudDrizzle size={size} color={color ?? '#60a5fa'} />;
      case 'rain':
        return <CloudRain size={size} color={color ?? '#60a5fa'} />;
      case 'heavy-rain':
        return <CloudRainWind size={size} color={color ?? '#3b82f6'} />;
      case 'snow':
        return <CloudSnow size={size} color={color ?? '#7dd3fc'} />;
      case 'thunder':
        return <CloudLightning size={size} color={color ?? '#c4b5fd'} />;
      default:
        return <CloudSun size={size} color={color ?? '#38bdf8'} />;
    }
  })();

  if (!animated) {
    return (
      <span style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
        {iconNode}
      </span>
    );
  }

  if (kind === 'sun') {
    return (
      <motion.span
        animate={{ rotate: [0, 360] }}
        transition={{ duration: 28, repeat: Infinity, ease: 'linear' }}
        style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}
      >
        {iconNode}
      </motion.span>
    );
  }

  if (kind === 'thunder') {
    return (
      <motion.span
        animate={{ scale: [1, 1.07, 1], opacity: [1, 0.82, 1] }}
        transition={{ duration: 2.6, repeat: Infinity, ease: 'easeInOut' }}
        style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}
      >
        {iconNode}
      </motion.span>
    );
  }

  return (
    <motion.span
      animate={{ y: [0, -1.6, 0] }}
      transition={{ duration: 3.4, repeat: Infinity, ease: 'easeInOut' }}
      style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}
    >
      {iconNode}
    </motion.span>
  );
};

function getUvInfo(uv: number): { label: string; color: string; pct: number } {
  const clamped = Math.max(0, Math.min(11, uv));
  const pct = Math.round((clamped / 11) * 100);
  if (uv < 3) return { label: '弱', color: '#34d399', pct };
  if (uv < 6) return { label: '中等', color: '#fbbf24', pct };
  if (uv < 8) return { label: '较强', color: '#fb923c', pct };
  if (uv < 11) return { label: '强', color: '#f87171', pct };
  return { label: '极强', color: '#c084fc', pct };
}

function getHumidityHint(humidity: number): string {
  if (humidity < 35) return '空气偏干';
  if (humidity <= 65) return '体感舒适';
  if (humidity <= 80) return '略显潮湿';
  return '空气湿润';
}

function getWindDirectionLabel(deg?: number): string {
  if (typeof deg !== 'number' || Number.isNaN(deg)) return '微风';
  const dirs = ['北风', '东北风', '东风', '东南风', '南风', '西南风', '西风', '西北风'];
  const idx = Math.round((((deg % 360) + 360) % 360) / 45) % 8;
  return dirs[idx];
}

function formatUpdatedClock(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  return `${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`;
}

/* ==========================================================================
   Layer 30 City Search & Switcher Sheet
   ========================================================================== */

interface CitySwitcherSheetProps {
  onClose: () => void;
  onSelectFeedback?: (msg: string) => void;
}

export const CitySwitcherSheet: React.FC<CitySwitcherSheetProps> = ({
  onClose,
  onSelectFeedback,
}) => {
  const { activeCity, favorites, store } = useWeatherStore();
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [results, setResults] = useState<GeocodingResult[]>([]);

  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      setResults([]);
      setSearchError(null);
      setSearching(false);
      return;
    }

    let cancelled = false;
    setSearching(true);
    setSearchError(null);

    const timer = window.setTimeout(async () => {
      const res = await store.searchCities(trimmed);
      if (cancelled) return;
      setSearching(false);
      if (!res.ok) {
        setSearchError(res.error ?? '搜索失败，请检查网络连接');
        setResults([]);
      } else {
        setResults(res.results);
      }
    }, 340);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [query, store]);

  const isAlreadyFavorite = (item: GeocodingResult): WeatherCity | undefined =>
    favorites.find(
      (c) =>
        c.id === item.id ||
        (Math.abs(c.latitude - item.latitude) < 0.06 &&
          Math.abs(c.longitude - item.longitude) < 0.06)
    );

  const handlePickSearchResult = (item: GeocodingResult) => {
    const existing = isAlreadyFavorite(item);
    if (existing) {
      store.selectCity(existing.id);
      onSelectFeedback?.(`已切换至 ${existing.name}`);
      onClose();
      return;
    }

    const nextCity: WeatherCity = {
      id: item.id,
      name: item.name,
      region: item.region,
      latitude: item.latitude,
      longitude: item.longitude,
      timezone: item.timezone,
    };
    store.addFavoriteCity(nextCity, true);
    onSelectFeedback?.(`已收藏并切换至 ${nextCity.name}`);
    onClose();
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* Search Bar */}
      <div style={{ position: 'relative' }}>
        <Search
          size={14}
          style={{
            position: 'absolute',
            left: 11,
            top: '50%',
            transform: 'translateY(-50%)',
            color: 'var(--text-muted)',
            pointerEvents: 'none',
          }}
        />
        <input
          className="glass-input"
          placeholder="搜索全球城市，例如 杭州 / 成都 / London / New York..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          style={{ paddingLeft: 32, paddingRight: 32 }}
          autoFocus
        />
        {query && (
          <button
            type="button"
            onClick={() => setQuery('')}
            aria-label="清空搜索"
            style={{
              position: 'absolute',
              right: 8,
              top: '50%',
              transform: 'translateY(-50%)',
              background: 'transparent',
              border: 'none',
              color: 'var(--text-muted)',
              cursor: 'pointer',
              display: 'flex',
              padding: 2,
            }}
          >
            <X size={13} />
          </button>
        )}
      </div>

      {/* Global Search Results */}
      {query.trim().length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              fontSize: 11,
              fontWeight: 600,
              color: 'var(--text-secondary)',
            }}
          >
            <span>Open-Meteo 全球搜索结果</span>
            {searching && (
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: '#38bdf8' }}>
                <motion.span
                  animate={{ rotate: 360 }}
                  transition={{ duration: 0.9, repeat: Infinity, ease: 'linear' }}
                  style={{ display: 'inline-flex' }}
                >
                  <Loader2 size={11} />
                </motion.span>
                搜索中...
              </span>
            )}
          </div>

          {searchError && (
            <div
              className="glass-subcard"
              style={{
                padding: '9px 11px',
                borderRadius: 12,
                fontSize: 11.5,
                color: '#fca5a5',
              }}
            >
              {searchError}
            </div>
          )}

          {!searching && !searchError && results.length === 0 && (
            <div
              className="glass-subcard"
              style={{
                padding: '10px 12px',
                borderRadius: 12,
                fontSize: 11.5,
                color: 'var(--text-muted)',
                textAlign: 'center',
              }}
            >
              未找到匹配“{query.trim()}”的城市，请尝试中文或英文地名
            </div>
          )}

          {results.map((item) => {
            const fav = isAlreadyFavorite(item);
            return (
              <button
                key={item.id}
                type="button"
                className="glass-subcard glass-subcard-interactive"
                onClick={() => handlePickSearchResult(item)}
                style={{
                  padding: '8px 11px',
                  borderRadius: 13,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                  textAlign: 'left',
                  color: 'var(--text-primary)',
                }}
              >
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontSize: 12.5, fontWeight: 600 }}>{item.name}</div>
                  <div
                    style={{
                      fontSize: 10.5,
                      color: 'var(--text-secondary)',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {item.region} · {item.latitude.toFixed(2)}°, {item.longitude.toFixed(2)}°
                  </div>
                </div>
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                    fontSize: 11,
                    fontWeight: 600,
                    padding: '3px 9px',
                    borderRadius: 999,
                    background: fav ? 'rgba(52, 211, 153, 0.16)' : 'rgba(56, 189, 248, 0.18)',
                    color: fav ? '#34d399' : '#38bdf8',
                    flexShrink: 0,
                  }}
                >
                  {fav ? <Check size={11} /> : <Plus size={11} />}
                  <span>{fav ? '已收藏 · 切换' : '添加'}</span>
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Favorite Cities List */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            fontSize: 11,
            fontWeight: 600,
            color: 'var(--text-secondary)',
          }}
        >
          <span>已收藏城市 ({favorites.length})</span>
          <span style={{ fontWeight: 400, color: 'var(--text-muted)' }}>点击切换当前城市</span>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {favorites.map((city) => {
            const isActive = city.id === activeCity.id;
            const cityWeather = store.getWeather(city.id);
            const meta = getWmoWeatherMeta(cityWeather.current.weatherCode, cityWeather.current.isDay);

            return (
              <div
                key={city.id}
                className="glass-subcard glass-subcard-interactive"
                role="button"
                tabIndex={0}
                onClick={() => {
                  store.selectCity(city.id);
                  onSelectFeedback?.(`已切换至 ${city.name}`);
                  onClose();
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    store.selectCity(city.id);
                    onSelectFeedback?.(`已切换至 ${city.name}`);
                    onClose();
                  }
                }}
                style={{
                  padding: '8px 11px',
                  borderRadius: 14,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                  borderColor: isActive ? `${meta.accentColor}88` : undefined,
                  background: isActive ? 'var(--accent-pill-bg)' : undefined,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 9, minWidth: 0, flex: 1 }}>
                  <div
                    style={{
                      width: 28,
                      height: 28,
                      borderRadius: 10,
                      background: `${meta.accentColor}22`,
                      border: `1px solid ${meta.accentColor}44`,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                    }}
                  >
                    <WeatherIcon kind={meta.icon} size={15} color={meta.accentColor} animated={false} />
                  </div>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                      <span style={{ fontSize: 12.5, fontWeight: 600 }}>{city.name}</span>
                      {isActive && (
                        <span
                          style={{
                            fontSize: 9.5,
                            fontWeight: 600,
                            padding: '1px 6px',
                            borderRadius: 999,
                            background: `${meta.accentColor}26`,
                            color: meta.accentColor,
                          }}
                        >
                          当前
                        </span>
                      )}
                    </div>
                    <div
                      style={{
                        fontSize: 10.5,
                        color: 'var(--text-muted)',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {city.region ?? `${city.latitude.toFixed(1)}°, ${city.longitude.toFixed(1)}°`} · {meta.label}
                    </div>
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
                  <span
                    className="tabular-nums"
                    style={{ fontSize: 15, fontWeight: 700, letterSpacing: '-0.02em' }}
                  >
                    {cityWeather.current.temp}°
                  </span>
                  {favorites.length > 1 && (
                    <button
                      type="button"
                      className="glass-icon-btn"
                      title={`移除 ${city.name}`}
                      style={{ width: 24, height: 24 }}
                      onClick={(e) => {
                        e.stopPropagation();
                        store.removeFavoriteCity(city.id);
                      }}
                    >
                      <Trash2 size={11.5} />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export function openCitySwitcherSheet(ctx: IslandPluginContext) {
  ctx.openSheet({
    id: 'weather-city-switcher',
    title: '城市天气管理',
    subtitle: 'Open-Meteo 全球定位搜索 · 本地自动持久化',
    render: (close) => (
      <CitySwitcherSheet
        onClose={close}
        onSelectFeedback={(msg) => ctx.pushToast({ title: msg, accentColor: '#38bdf8' })}
      />
    ),
  });
}

/* ==========================================================================
   1. COMPACT CAPSULE VIEW (compactWidth: 224)
   Animated weather icon + city name + crisp temp + condition badge.
   ========================================================================== */

export const WeatherCompactView: React.FC<{ ctx: IslandPluginContext }> = () => {
  const { activeCity, weather } = useWeatherStore();
  const { current } = weather;
  const meta = getWmoWeatherMeta(current.weatherCode, current.isDay);

  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 6,
        width: '100%',
      }}
    >
      {/* Left: Animated icon badge + city name */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0, flex: 1 }}>
        <div
          style={{
            width: 22,
            height: 22,
            borderRadius: 999,
            background: `${meta.accentColor}26`,
            border: `1px solid ${meta.accentColor}55`,
            boxShadow: `0 0 10px ${meta.glowColor}`,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
          }}
        >
          <WeatherIcon kind={meta.icon} size={12.5} color={meta.accentColor} />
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
          {activeCity.name}
        </span>
      </div>

      {/* Right: Crisp tabular temp + condition pill badge */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
        <span
          className="tabular-nums"
          style={{
            fontSize: 14,
            fontWeight: 700,
            letterSpacing: '-0.03em',
          }}
        >
          {current.temp}°
        </span>
        <span
          style={{
            fontSize: 10,
            fontWeight: 600,
            color: meta.accentColor,
            background: `${meta.accentColor}20`,
            border: `1px solid ${meta.accentColor}44`,
            borderRadius: 999,
            padding: '1.5px 6.5px',
            whiteSpace: 'nowrap',
          }}
        >
          {meta.shortLabel}
        </span>
      </div>
    </div>
  );
};

/* ==========================================================================
   2. HOVER PEEK VIEW (peekWidth: 380)
   City, current temp, feels-like, today's L/H, precip %, and next 3-hour mini-temps.
   ========================================================================== */

export const WeatherPeekView: React.FC<{ ctx: IslandPluginContext }> = () => {
  const { activeCity, weather } = useWeatherStore();
  const { current, hourly } = weather;
  const meta = getWmoWeatherMeta(current.weatherCode, current.isDay);
  const next3Hours = hourly.slice(1, 4);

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
      {/* Left: Icon + City + Temp + Feels-like + L/H + Precip % */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0, flex: 1 }}>
        <div
          style={{
            width: 30,
            height: 30,
            borderRadius: 11,
            background: meta.gradient,
            border: `1px solid ${meta.accentColor}55`,
            boxShadow: `0 0 12px ${meta.glowColor}`,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
          }}
        >
          <WeatherIcon kind={meta.icon} size={16} color={meta.accentColor} />
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 5 }}>
            <span
              style={{
                fontSize: 12.5,
                fontWeight: 600,
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {activeCity.name}
            </span>
            <span className="tabular-nums" style={{ fontSize: 14, fontWeight: 700 }}>
              {current.temp}°
            </span>
            <span style={{ fontSize: 10.5, color: meta.accentColor, fontWeight: 600 }}>
              {meta.shortLabel}
            </span>
          </div>

          <div
            className="tabular-nums"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              fontSize: 10,
              color: 'var(--text-secondary)',
              whiteSpace: 'nowrap',
            }}
          >
            <span>体感 {current.feelsLike}°</span>
            <span style={{ opacity: 0.45 }}>·</span>
            <span>
              {current.todayMin}° / {current.todayMax}°
            </span>
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 2,
                color: current.precipProb >= 30 ? '#60a5fa' : 'var(--text-muted)',
              }}
            >
              <Droplets size={9.5} />
              {current.precipProb}%
            </span>
          </div>
        </div>
      </div>

      {/* Right: Next 3-hour mini-temps */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
        {next3Hours.map((slot) => {
          const slotMeta = getWmoWeatherMeta(slot.weatherCode, slot.isDay);
          return (
            <div
              key={slot.time}
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 1.5,
                width: 40,
                padding: '3px 2px',
                borderRadius: 10,
                background: 'var(--glass-card-bg)',
                border: '1px solid var(--glass-card-border)',
              }}
            >
              <span className="tabular-nums" style={{ fontSize: 9, color: 'var(--text-muted)' }}>
                {slot.hourLabel.slice(0, 2)}时
              </span>
              <WeatherIcon kind={slotMeta.icon} size={11} color={slotMeta.accentColor} animated={false} />
              <span className="tabular-nums" style={{ fontSize: 10.5, fontWeight: 600 }}>
                {slot.temp}°
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
};

/* ==========================================================================
   3. EXPANDED L1 VIEW (expandedWidth: 468)
   - Atmospheric Liquid Glass Hero Card
   - Horizontal 24小时逐时预报 strip (next 8 time slots)
   - 7天天气预报 list with visual temperature range gradient bars
   - 环境指标网格: 湿度、风速、紫外线 UV、气压/体感
   ========================================================================== */

export const WeatherExpandedView: React.FC<{ ctx: IslandPluginContext }> = ({ ctx }) => {
  const { activeCity, weather, isLoading, lastError, store } = useWeatherStore();
  const { current, hourly, daily } = weather;
  const meta = getWmoWeatherMeta(current.weatherCode, current.isDay);
  const uvInfo = getUvInfo(current.uvIndex);

  const hourly8 = useMemo(() => hourly.slice(0, 8), [hourly]);

  const { weekMin, weekMax } = useMemo(() => {
    if (daily.length === 0) return { weekMin: 0, weekMax: 30 };
    let min = Infinity;
    let max = -Infinity;
    for (const d of daily) {
      if (d.tempMin < min) min = d.tempMin;
      if (d.tempMax > max) max = d.tempMax;
    }
    return { weekMin: min, weekMax: Math.max(min + 1, max) };
  }, [daily]);

  const handleManualRefresh = async () => {
    const res = await store.refreshActiveCity(true);
    ctx.pushToast({
      title: res.ok ? '天气已更新' : '离线示例模式',
      subtitle: res.message,
      accentColor: res.ok ? meta.accentColor : '#fbbf24',
    });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 11 }}>
      {/* 1. Atmospheric Liquid Glass Hero Card */}
      <div
        className="glass-subcard"
        style={{
          padding: '13px 14px',
          borderRadius: 18,
          background: `${meta.gradient}, var(--glass-card-bg)`,
          borderColor: `${meta.accentColor}44`,
          overflow: 'hidden',
          position: 'relative',
        }}
      >
        {/* Soft atmospheric glow orb */}
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            top: -28,
            right: -18,
            width: 120,
            height: 120,
            borderRadius: 999,
            background: `radial-gradient(circle, ${meta.glowColor} 0%, transparent 70%)`,
            pointerEvents: 'none',
          }}
        />

        {/* Hero Top Bar: City + Data Source Badge + Actions */}
        <div
          style={{
            position: 'relative',
            zIndex: 1,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            marginBottom: 8,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
            <MapPin size={13.5} color={meta.accentColor} style={{ flexShrink: 0 }} />
            <span
              style={{
                fontSize: 14,
                fontWeight: 700,
                letterSpacing: '-0.01em',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {activeCity.name}
            </span>
            <span
              title={lastError ?? (weather.source === 'live' ? 'Open-Meteo 实时气象数据' : '离线示例数据，点击右侧刷新重试')}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
                fontSize: 9.5,
                fontWeight: 600,
                padding: '1.5px 7px',
                borderRadius: 999,
                background:
                  weather.source === 'live'
                    ? 'rgba(52, 211, 153, 0.16)'
                    : 'rgba(251, 191, 36, 0.18)',
                color: weather.source === 'live' ? '#34d399' : '#fbbf24',
                border:
                  weather.source === 'live'
                    ? '1px solid rgba(52, 211, 153, 0.35)'
                    : '1px solid rgba(251, 191, 36, 0.38)',
                whiteSpace: 'nowrap',
              }}
            >
              <span
                className={weather.source === 'live' ? 'pulse-dot' : undefined}
                style={{
                  width: 5,
                  height: 5,
                  borderRadius: 999,
                  background: weather.source === 'live' ? '#34d399' : '#fbbf24',
                }}
              />
              {weather.source === 'live'
                ? `实时 ${formatUpdatedClock(weather.fetchedAt)}`
                : '离线示例'}
            </span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexShrink: 0 }}>
            <button
              type="button"
              className="glass-pill-btn"
              style={{ height: 25, padding: '0 9px', fontSize: 11 }}
              onClick={() => openCitySwitcherSheet(ctx)}
            >
              <Search size={11} />
              <span>切换城市</span>
            </button>
            <motion.button
              type="button"
              className="glass-icon-btn"
              whileTap={{ scale: 0.9 }}
              transition={SPRING_TAP}
              title="立即刷新实时天气"
              disabled={isLoading}
              onClick={handleManualRefresh}
              style={{ width: 25, height: 25 }}
            >
              <motion.span
                animate={isLoading ? { rotate: 360 } : { rotate: 0 }}
                transition={
                  isLoading
                    ? { duration: 0.9, repeat: Infinity, ease: 'linear' }
                    : { duration: 0.2 }
                }
                style={{ display: 'inline-flex' }}
              >
                <RefreshCw size={12} />
              </motion.span>
            </motion.button>
          </div>
        </div>

        {/* Hero Main Content: Big Temp + Condition + Animated Icon */}
        <div
          style={{
            position: 'relative',
            zIndex: 1,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            <div
              className="tabular-nums"
              style={{
                fontSize: 44,
                fontWeight: 700,
                lineHeight: 1,
                letterSpacing: '-0.04em',
              }}
            >
              {current.temp}°
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <span style={{ fontSize: 15, fontWeight: 600 }}>{meta.label}</span>
                <span
                  className="tabular-nums"
                  style={{
                    fontSize: 11,
                    color: 'var(--text-secondary)',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 3,
                  }}
                >
                  <Droplets size={11} color="#60a5fa" />
                  降水 {current.precipProb}%
                </span>
              </div>
              <div
                className="tabular-nums"
                style={{
                  fontSize: 11.5,
                  color: 'var(--text-secondary)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                }}
              >
                <span>体感 {current.feelsLike}°</span>
                <span style={{ opacity: 0.4 }}>·</span>
                <span>
                  最高 {current.todayMax}° / 最低 {current.todayMin}°
                </span>
              </div>
            </div>
          </div>

          <div
            style={{
              width: 54,
              height: 54,
              borderRadius: 16,
              background: 'rgba(255, 255, 255, 0.08)',
              border: `1px solid ${meta.accentColor}44`,
              boxShadow: `0 8px 24px ${meta.glowColor}`,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <WeatherIcon kind={meta.icon} size={30} color={meta.accentColor} />
          </div>
        </div>
      </div>

      {/* 2. Visual 24小时温度趋势曲线 + 逐时图标 */}
      <div className="glass-subcard" style={{ padding: '10px 12px', borderRadius: 16 }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: 6,
          }}
        >
          <span style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--text-secondary)' }}>
            24小时温度曲线
          </span>
          <span className="tabular-nums" style={{ fontSize: 10, color: 'var(--text-muted)' }}>
            {hourly8.length > 0
              ? `${Math.min(...hourly8.map((h) => h.temp))}° ~ ${Math.max(...hourly8.map((h) => h.temp))}°`
              : ''}
          </span>
        </div>

        {/* SVG Smooth Temperature Sparkline + Precipitation Mini-Bars */}
        {hourly8.length >= 2 && (() => {
          const temps = hourly8.map((s) => s.temp);
          const minT = Math.min(...temps);
          const maxT = Math.max(...temps);
          const spanT = Math.max(2, maxT - minT);
          const W = 460;
          const H = 48;
          const padX = 28;
          const stepX = (W - padX * 2) / (hourly8.length - 1);
          const pts = hourly8.map((s, i) => ({
            x: padX + i * stepX,
            y: 10 + (1 - (s.temp - minT) / spanT) * (H - 22),
            precip: s.precipProb,
          }));
          let lineD = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
          for (let i = 0; i < pts.length - 1; i++) {
            const cx = ((pts[i].x + pts[i + 1].x) / 2).toFixed(1);
            lineD += ` C ${cx} ${pts[i].y.toFixed(1)}, ${cx} ${pts[i + 1].y.toFixed(1)}, ${pts[i + 1].x.toFixed(1)} ${pts[i + 1].y.toFixed(1)}`;
          }
          const areaD = `${lineD} L ${pts[pts.length - 1].x.toFixed(1)} ${H} L ${pts[0].x.toFixed(1)} ${H} Z`;
          return (
            <svg
              viewBox={`0 0 ${W} ${H}`}
              width="100%"
              height={44}
              style={{ display: 'block', marginBottom: 4, overflow: 'visible' }}
              aria-hidden="true"
            >
              <defs>
                <linearGradient id="weather-spark-fill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={meta.accentColor} stopOpacity="0.34" />
                  <stop offset="100%" stopColor={meta.accentColor} stopOpacity="0.01" />
                </linearGradient>
                <linearGradient id="weather-spark-stroke" x1="0" y1="0" x2="1" y2="0">
                  <stop offset="0%" stopColor="#38bdf8" />
                  <stop offset="55%" stopColor={meta.accentColor} />
                  <stop offset="100%" stopColor="#fbbf24" />
                </linearGradient>
              </defs>
              {/* Subtle Precipitation Probability Bars */}
              {pts.map((p, idx) =>
                p.precip >= 10 ? (
                  <rect
                    key={`pr-${idx}`}
                    x={p.x - 4}
                    y={H - Math.max(4, (p.precip / 100) * 18)}
                    width={8}
                    height={Math.max(4, (p.precip / 100) * 18)}
                    rx={3}
                    fill="rgba(96, 165, 250, 0.28)"
                  />
                ) : null
              )}
              <path d={areaD} fill="url(#weather-spark-fill)" />
              <path
                d={lineD}
                fill="none"
                stroke="url(#weather-spark-stroke)"
                strokeWidth={2.4}
                strokeLinecap="round"
              />
              {pts.map((p, idx) => (
                <circle
                  key={`pt-${idx}`}
                  cx={p.x}
                  cy={p.y}
                  r={idx === 0 ? 4 : 2.4}
                  fill={idx === 0 ? '#ffffff' : meta.accentColor}
                  stroke={idx === 0 ? meta.accentColor : 'rgba(15,23,42,0.5)'}
                  strokeWidth={idx === 0 ? 2 : 1}
                />
              ))}
            </svg>
          );
        })()}

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(8, minmax(0, 1fr))',
            gap: 4,
          }}
        >
          {hourly8.map((slot, idx) => {
            const slotMeta = getWmoWeatherMeta(slot.weatherCode, slot.isDay);
            const isNow = idx === 0;
            return (
              <div
                key={slot.time}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: 4,
                  padding: '6px 2px',
                  borderRadius: 12,
                  background: isNow ? 'var(--accent-pill-bg)' : 'rgba(255, 255, 255, 0.03)',
                  border: isNow
                    ? `1px solid ${slotMeta.accentColor}55`
                    : '1px solid transparent',
                }}
              >
                <span
                  className="tabular-nums"
                  style={{
                    fontSize: 9.5,
                    fontWeight: isNow ? 700 : 500,
                    color: isNow ? 'var(--text-primary)' : 'var(--text-muted)',
                  }}
                >
                  {isNow ? '现在' : slot.hourLabel.slice(0, 2) + '时'}
                </span>
                <WeatherIcon
                  kind={slotMeta.icon}
                  size={14}
                  color={slotMeta.accentColor}
                  animated={false}
                />
                <span
                  className="tabular-nums"
                  style={{
                    fontSize: 9,
                    color: slot.precipProb >= 25 ? '#60a5fa' : 'var(--text-muted)',
                    opacity: slot.precipProb >= 15 ? 1 : 0.65,
                  }}
                >
                  {slot.precipProb}%
                </span>
                <span className="tabular-nums" style={{ fontSize: 12, fontWeight: 700 }}>
                  {slot.temp}°
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* 3. 7天天气预报 List with Visual Temperature Range Gradient Bars */}
      <div className="glass-subcard" style={{ padding: '10px 12px', borderRadius: 16 }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: 7,
          }}
        >
          <span style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--text-secondary)' }}>
            7天天气预报
          </span>
          <span className="tabular-nums" style={{ fontSize: 10, color: 'var(--text-muted)' }}>
            本周温差 {weekMin}° ~ {weekMax}°
          </span>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
          {daily.map((day, idx) => {
            const dayMeta = getWmoWeatherMeta(day.weatherCode, true);
            const span = Math.max(1, weekMax - weekMin);
            const leftPct = Math.max(0, Math.min(92, ((day.tempMin - weekMin) / span) * 100));
            const widthPct = Math.max(8, Math.min(100 - leftPct, ((day.tempMax - day.tempMin) / span) * 100));
            const currentDotPct =
              idx === 0
                ? Math.max(
                    leftPct,
                    Math.min(leftPct + widthPct, ((current.temp - weekMin) / span) * 100)
                  )
                : null;

            return (
              <div
                key={day.date}
                style={{
                  display: 'grid',
                  gridTemplateColumns: '38px 54px 32px 1fr 32px',
                  alignItems: 'center',
                  gap: 6,
                  padding: '3.5px 4px',
                  borderRadius: 10,
                  background: idx === 0 ? 'rgba(255, 255, 255, 0.04)' : 'transparent',
                }}
              >
                <span
                  style={{
                    fontSize: 11.5,
                    fontWeight: idx === 0 ? 700 : 500,
                    color: idx === 0 ? 'var(--text-primary)' : 'var(--text-secondary)',
                  }}
                >
                  {day.dayLabel}
                </span>

                <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                  <WeatherIcon
                    kind={dayMeta.icon}
                    size={14}
                    color={dayMeta.accentColor}
                    animated={false}
                  />
                  <span
                    className="tabular-nums"
                    style={{
                      fontSize: 9.5,
                      color: day.precipProbMax >= 30 ? '#60a5fa' : 'var(--text-muted)',
                    }}
                  >
                    {day.precipProbMax >= 15 ? `${day.precipProbMax}%` : dayMeta.shortLabel}
                  </span>
                </div>

                <span
                  className="tabular-nums"
                  style={{
                    fontSize: 11.5,
                    color: 'var(--text-muted)',
                    textAlign: 'right',
                  }}
                >
                  {day.tempMin}°
                </span>

                {/* Visual Temperature Range Gradient Bar */}
                <div
                  style={{
                    position: 'relative',
                    height: 5,
                    borderRadius: 999,
                    background: 'rgba(148, 163, 184, 0.18)',
                    overflow: 'visible',
                  }}
                >
                  <motion.div
                    initial={{ scaleX: 0.4, opacity: 0.6 }}
                    animate={{ scaleX: 1, opacity: 1 }}
                    transition={SPRING_SNAPPY}
                    style={{
                      position: 'absolute',
                      top: 0,
                      bottom: 0,
                      left: `${leftPct}%`,
                      width: `${widthPct}%`,
                      borderRadius: 999,
                      transformOrigin: 'left center',
                      background:
                        'linear-gradient(90deg, #38bdf8 0%, #34d399 42%, #fbbf24 76%, #fb923c 100%)',
                    }}
                  />
                  {currentDotPct !== null && (
                    <span
                      style={{
                        position: 'absolute',
                        top: '50%',
                        left: `${currentDotPct}%`,
                        transform: 'translate(-50%, -50%)',
                        width: 7,
                        height: 7,
                        borderRadius: 999,
                        background: '#ffffff',
                        boxShadow: '0 0 0 1.5px rgba(15, 23, 42, 0.45), 0 0 8px rgba(255,255,255,0.9)',
                      }}
                    />
                  )}
                </div>

                <span
                  className="tabular-nums"
                  style={{
                    fontSize: 11.5,
                    fontWeight: 600,
                    textAlign: 'left',
                  }}
                >
                  {day.tempMax}°
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* 4. 图形化环境仪表盘: 湿度环、风向罗盘、紫外线光谱条、气压弧 */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 7 }}>
        {/* Humidity Visual Ring */}
        <div
          className="glass-subcard"
          style={{
            padding: '8px 9px',
            borderRadius: 14,
            display: 'flex',
            flexDirection: 'column',
            gap: 5,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 10, color: 'var(--text-muted)' }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
              <Droplets size={11} color="#38bdf8" /> 湿度
            </span>
            <span style={{ fontSize: 9.5, color: 'var(--text-secondary)' }}>{getHumidityHint(current.humidity)}</span>
          </div>
          <div className="tabular-nums" style={{ fontSize: 15, fontWeight: 700, lineHeight: 1.1 }}>
            {current.humidity}%
          </div>
          <div style={{ height: 4, borderRadius: 999, background: 'rgba(148,163,184,0.18)', overflow: 'hidden' }}>
            <div style={{ height: '100%', width: `${Math.max(6, Math.min(100, current.humidity))}%`, borderRadius: 999, background: 'linear-gradient(90deg, #38bdf8, #60a5fa)' }} />
          </div>
        </div>

        {/* Wind Compass Dial */}
        <div
          className="glass-subcard"
          style={{
            padding: '8px 9px',
            borderRadius: 14,
            display: 'flex',
            flexDirection: 'column',
            gap: 5,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 10, color: 'var(--text-muted)' }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
              <Wind size={11} color="#818cf8" /> 风速
            </span>
            {/* Rotating Wind Direction Needle */}
            <svg width={15} height={15} viewBox="0 0 16 16" aria-hidden="true">
              <circle cx={8} cy={8} r={6.5} fill="none" stroke="rgba(148,163,184,0.3)" strokeWidth={1.2} />
              <g transform={`rotate(${typeof current.windDirection === 'number' ? current.windDirection : 0} 8 8)`}>
                <polygon points="8,2.5 10,9.5 8,8 6,9.5" fill="#818cf8" />
              </g>
            </svg>
          </div>
          <div className="tabular-nums" style={{ fontSize: 15, fontWeight: 700, lineHeight: 1.1 }}>
            {current.windSpeed}
            <span style={{ fontSize: 9, fontWeight: 500, marginLeft: 2, color: 'var(--text-muted)' }}>km/h</span>
          </div>
          <div style={{ fontSize: 9.5, color: 'var(--text-secondary)' }}>
            {getWindDirectionLabel(current.windDirection)}
          </div>
        </div>

        {/* UV Spectrum Bar */}
        <div
          className="glass-subcard"
          style={{
            padding: '8px 9px',
            borderRadius: 14,
            display: 'flex',
            flexDirection: 'column',
            gap: 5,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 10, color: 'var(--text-muted)' }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
              <SunMedium size={11} color={uvInfo.color} /> UV
            </span>
            <span style={{ fontSize: 9.5, fontWeight: 600, color: uvInfo.color }}>{uvInfo.label}</span>
          </div>
          <div className="tabular-nums" style={{ fontSize: 15, fontWeight: 700, lineHeight: 1.1 }}>
            {current.uvIndex.toFixed(1)}
          </div>
          <div style={{ position: 'relative', height: 4, borderRadius: 999, background: 'linear-gradient(90deg, #34d399, #fbbf24, #fb923c, #f87171, #c084fc)' }}>
            <span
              style={{
                position: 'absolute',
                top: '50%',
                left: `${Math.max(4, Math.min(96, uvInfo.pct))}%`,
                transform: 'translate(-50%, -50%)',
                width: 7,
                height: 7,
                borderRadius: 999,
                background: '#ffffff',
                boxShadow: '0 0 0 1.5px rgba(15,23,42,0.55)',
              }}
            />
          </div>
        </div>

        {/* Pressure Visual Gauge Bar */}
        <div
          className="glass-subcard"
          style={{
            padding: '8px 9px',
            borderRadius: 14,
            display: 'flex',
            flexDirection: 'column',
            gap: 5,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 10, color: 'var(--text-muted)' }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
              <Gauge size={11} color="#34d399" /> 气压
            </span>
            <span className="tabular-nums" style={{ fontSize: 9.5, color: 'var(--text-secondary)' }}>体感 {current.feelsLike}°</span>
          </div>
          <div className="tabular-nums" style={{ fontSize: 14, fontWeight: 700, lineHeight: 1.1 }}>
            {current.pressure}
            <span style={{ fontSize: 9, fontWeight: 500, marginLeft: 2, color: 'var(--text-muted)' }}>hPa</span>
          </div>
          <div style={{ height: 4, borderRadius: 999, background: 'rgba(148,163,184,0.18)', overflow: 'hidden' }}>
            <div
              style={{
                height: '100%',
                width: `${Math.max(10, Math.min(100, ((current.pressure - 970) / 80) * 100))}%`,
                borderRadius: 999,
                background: 'linear-gradient(90deg, #2dd4bf, #34d399)',
              }}
            />
          </div>
        </div>
      </div>
    </div>
  );
};

/* ==========================================================================
   4. TASKBAR WEATHER CHIP (Exported for Liquid Glass Taskbar Dock)
   ========================================================================== */

export interface TaskbarWeatherChipProps {
  onClick?: () => void;
  className?: string;
  style?: React.CSSProperties;
}

export const TaskbarWeatherChip: React.FC<TaskbarWeatherChipProps> = ({
  onClick,
  className,
  style,
}) => {
  const { activeCity, weather } = useWeatherStore();
  const { current } = weather;
  const meta = getWmoWeatherMeta(current.weatherCode, current.isDay);

  return (
    <motion.button
      type="button"
      onClick={onClick}
      whileHover={{ scale: 1.03, y: -1 }}
      whileTap={{ scale: 0.96 }}
      transition={SPRING_SNAPPY}
      title={`${activeCity.name} ${current.temp}° · ${meta.label}（点击在灵动岛查看天气）`}
      className={className}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 7,
        height: 34,
        padding: '0 10px 0 7px',
        borderRadius: 12,
        border: `1px solid ${meta.accentColor}38`,
        background: `linear-gradient(135deg, ${meta.accentColor}1c 0%, rgba(255, 255, 255, 0.05) 100%)`,
        color: 'var(--text-primary)',
        cursor: 'pointer',
        flexShrink: 0,
        whiteSpace: 'nowrap',
        transition: 'border-color 0.16s ease, background 0.16s ease',
        ...style,
      }}
    >
      <span
        style={{
          width: 22,
          height: 22,
          borderRadius: 8,
          background: `${meta.accentColor}26`,
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0,
        }}
      >
        <WeatherIcon kind={meta.icon} size={13.5} color={meta.accentColor} animated={false} />
      </span>
      <span
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'flex-start',
          lineHeight: 1.15,
        }}
      >
        <span
          className="tabular-nums"
          style={{
            fontSize: 12.5,
            fontWeight: 700,
            letterSpacing: '-0.02em',
          }}
        >
          {current.temp}°
        </span>
        <span
          style={{
            fontSize: 9.5,
            color: 'var(--text-secondary)',
            maxWidth: 74,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
        >
          {activeCity.name} · {meta.shortLabel}
        </span>
      </span>
    </motion.button>
  );
};
