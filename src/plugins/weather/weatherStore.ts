import { useEffect, useState } from 'react';
import { desktopBridge } from '../../framework/bridge/desktopBridge';
import type {
  CityWeatherData,
  DailyForecastPoint,
  GeocodingResult,
  HourlyForecastPoint,
  WeatherCity,
  WeatherPersistedConfig,
  WeatherStoreSnapshot,
  WmoWeatherMeta,
} from './types';

const STORAGE_KEY = 'plugin_weather_config_v2';
const AUTO_REFRESH_INTERVAL_MS = 15 * 60 * 1000;
const STALE_THRESHOLD_MS = 15 * 60 * 1000;

export const DEFAULT_WEATHER_CITIES: WeatherCity[] = [
  {
    id: 'beijing',
    name: '北京',
    region: '中国 · 北京市',
    latitude: 39.9042,
    longitude: 116.4074,
    timezone: 'Asia/Shanghai',
  },
  {
    id: 'shanghai',
    name: '上海',
    region: '中国 · 上海市',
    latitude: 31.2304,
    longitude: 121.4737,
    timezone: 'Asia/Shanghai',
  },
  {
    id: 'shenzhen',
    name: '深圳',
    region: '中国 · 广东省',
    latitude: 22.5431,
    longitude: 114.0579,
    timezone: 'Asia/Shanghai',
  },
  {
    id: 'tokyo',
    name: '东京',
    region: '日本 · 东京都',
    latitude: 35.6762,
    longitude: 139.6503,
    timezone: 'Asia/Tokyo',
  },
  {
    id: 'san-francisco',
    name: '旧金山',
    region: '美国 · 加利福尼亚',
    latitude: 37.7749,
    longitude: -122.4194,
    timezone: 'America/Los_Angeles',
  },
];

/**
 * Maps WMO Weather Interpretation Codes (0–99) to Chinese labels,
 * icon identifiers, accent colors, and atmospheric Liquid Glass gradients.
 */
export function getWmoWeatherMeta(code: number, isDay = true): WmoWeatherMeta {
  switch (code) {
    case 0:
      return isDay
        ? {
            code,
            label: '晴朗',
            shortLabel: '晴朗',
            icon: 'sun',
            accentColor: '#fbbf24',
            gradient: 'linear-gradient(135deg, rgba(56, 189, 248, 0.28) 0%, rgba(251, 191, 36, 0.24) 100%)',
            glowColor: 'rgba(251, 191, 36, 0.36)',
          }
        : {
            code,
            label: '晴夜',
            shortLabel: '晴夜',
            icon: 'moon',
            accentColor: '#818cf8',
            gradient: 'linear-gradient(135deg, rgba(49, 46, 129, 0.42) 0%, rgba(129, 140, 248, 0.24) 100%)',
            glowColor: 'rgba(129, 140, 248, 0.36)',
          };
    case 1:
    case 2:
      return isDay
        ? {
            code,
            label: code === 1 ? '少云' : '多云',
            shortLabel: code === 1 ? '少云' : '多云',
            icon: 'cloud-sun',
            accentColor: '#38bdf8',
            gradient: 'linear-gradient(135deg, rgba(56, 189, 248, 0.26) 0%, rgba(148, 163, 184, 0.2) 100%)',
            glowColor: 'rgba(56, 189, 248, 0.3)',
          }
        : {
            code,
            label: code === 1 ? '夜间少云' : '夜间多云',
            shortLabel: '多云',
            icon: 'cloud-moon',
            accentColor: '#93c5fd',
            gradient: 'linear-gradient(135deg, rgba(30, 58, 138, 0.38) 0%, rgba(99, 102, 241, 0.22) 100%)',
            glowColor: 'rgba(147, 197, 253, 0.28)',
          };
    case 3:
      return {
        code,
        label: '阴天',
        shortLabel: '阴天',
        icon: 'cloud',
        accentColor: '#94a3b8',
        gradient: 'linear-gradient(135deg, rgba(100, 116, 139, 0.3) 0%, rgba(71, 85, 105, 0.22) 100%)',
        glowColor: 'rgba(148, 163, 184, 0.28)',
      };
    case 45:
    case 48:
      return {
        code,
        label: code === 48 ? '冻雾' : '轻雾',
        shortLabel: '有雾',
        icon: 'fog',
        accentColor: '#cbd5e1',
        gradient: 'linear-gradient(135deg, rgba(148, 163, 184, 0.28) 0%, rgba(203, 213, 225, 0.16) 100%)',
        glowColor: 'rgba(203, 213, 225, 0.26)',
      };
    case 51:
    case 53:
    case 55:
    case 56:
    case 57:
      return {
        code,
        label: code >= 56 ? '冻毛毛雨' : '毛毛雨',
        shortLabel: '细雨',
        icon: 'drizzle',
        accentColor: '#60a5fa',
        gradient: 'linear-gradient(135deg, rgba(59, 130, 246, 0.26) 0%, rgba(56, 189, 248, 0.18) 100%)',
        glowColor: 'rgba(96, 165, 250, 0.3)',
      };
    case 61:
    case 80:
      return {
        code,
        label: code === 80 ? '小阵雨' : '小雨',
        shortLabel: '小雨',
        icon: 'rain',
        accentColor: '#60a5fa',
        gradient: 'linear-gradient(135deg, rgba(37, 99, 235, 0.3) 0%, rgba(14, 165, 233, 0.2) 100%)',
        glowColor: 'rgba(96, 165, 250, 0.32)',
      };
    case 63:
    case 66:
    case 81:
      return {
        code,
        label: code === 66 ? '冻雨' : '中雨',
        shortLabel: '中雨',
        icon: 'rain',
        accentColor: '#3b82f6',
        gradient: 'linear-gradient(135deg, rgba(30, 64, 175, 0.34) 0%, rgba(59, 130, 246, 0.22) 100%)',
        glowColor: 'rgba(59, 130, 246, 0.36)',
      };
    case 65:
    case 67:
    case 82:
      return {
        code,
        label: code === 82 ? '强阵雨' : '大雨',
        shortLabel: '大雨',
        icon: 'heavy-rain',
        accentColor: '#2563eb',
        gradient: 'linear-gradient(135deg, rgba(30, 58, 138, 0.42) 0%, rgba(37, 99, 235, 0.28) 100%)',
        glowColor: 'rgba(59, 130, 246, 0.42)',
      };
    case 71:
    case 73:
    case 75:
    case 77:
    case 85:
    case 86:
      return {
        code,
        label: code === 75 || code === 86 ? '大雪' : code === 73 ? '中雪' : '降雪',
        shortLabel: '降雪',
        icon: 'snow',
        accentColor: '#7dd3fc',
        gradient: 'linear-gradient(135deg, rgba(125, 211, 252, 0.32) 0%, rgba(224, 242, 254, 0.2) 100%)',
        glowColor: 'rgba(125, 211, 252, 0.38)',
      };
    case 95:
    case 96:
    case 99:
      return {
        code,
        label: code >= 96 ? '雷暴冰雹' : '雷阵雨',
        shortLabel: '雷阵雨',
        icon: 'thunder',
        accentColor: '#a78bfa',
        gradient: 'linear-gradient(135deg, rgba(76, 29, 149, 0.42) 0%, rgba(234, 179, 8, 0.22) 100%)',
        glowColor: 'rgba(167, 139, 250, 0.42)',
      };
    default:
      return {
        code,
        label: '多云',
        shortLabel: '多云',
        icon: isDay ? 'cloud-sun' : 'cloud-moon',
        accentColor: '#38bdf8',
        gradient: 'linear-gradient(135deg, rgba(56, 189, 248, 0.24) 0%, rgba(99, 102, 241, 0.18) 100%)',
        glowColor: 'rgba(56, 189, 248, 0.28)',
      };
  }
}

const WEEKDAY_ZH = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

function formatDayLabel(dateStr: string, index: number): string {
  if (index === 0) return '今天';
  if (index === 1) return '明天';
  const parts = dateStr.split('-').map(Number);
  if (parts.length === 3 && !parts.some(Number.isNaN)) {
    const dt = new Date(parts[0], parts[1] - 1, parts[2]);
    return WEEKDAY_ZH[dt.getDay()] ?? dateStr.slice(5);
  }
  return dateStr.slice(5);
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

interface FallbackPreset {
  baseTemp: number;
  feelsDelta: number;
  weatherCode: number;
  humidity: number;
  windSpeed: number;
  pressure: number;
  uvIndex: number;
  precipProb: number;
  dailyPattern: number[];
}

const FALLBACK_CITY_PRESETS: Record<string, FallbackPreset> = {
  beijing: {
    baseTemp: 17,
    feelsDelta: -1,
    weatherCode: 1,
    humidity: 42,
    windSpeed: 14,
    pressure: 1018,
    uvIndex: 4.8,
    precipProb: 10,
    dailyPattern: [1, 0, 2, 3, 61, 1, 0],
  },
  shanghai: {
    baseTemp: 20,
    feelsDelta: 1,
    weatherCode: 2,
    humidity: 64,
    windSpeed: 12,
    pressure: 1015,
    uvIndex: 5.2,
    precipProb: 20,
    dailyPattern: [2, 61, 3, 1, 0, 2, 1],
  },
  shenzhen: {
    baseTemp: 26,
    feelsDelta: 2,
    weatherCode: 0,
    humidity: 72,
    windSpeed: 11,
    pressure: 1011,
    uvIndex: 7.4,
    precipProb: 15,
    dailyPattern: [0, 2, 80, 61, 2, 0, 1],
  },
  tokyo: {
    baseTemp: 19,
    feelsDelta: 0,
    weatherCode: 0,
    humidity: 54,
    windSpeed: 15,
    pressure: 1017,
    uvIndex: 5.6,
    precipProb: 10,
    dailyPattern: [0, 1, 2, 61, 3, 1, 0],
  },
  'san-francisco': {
    baseTemp: 15,
    feelsDelta: -1,
    weatherCode: 45,
    humidity: 78,
    windSpeed: 19,
    pressure: 1016,
    uvIndex: 3.9,
    precipProb: 15,
    dailyPattern: [45, 2, 1, 0, 2, 51, 1],
  },
};

export function createFallbackWeather(city: WeatherCity): CityWeatherData {
  const now = new Date();
  const currentHour = now.getHours();
  const isDayNow = currentHour >= 6 && currentHour < 19;

  // Deterministic climate estimate for any custom city based on latitude
  const latFactor = Math.max(0, 1 - Math.abs(city.latitude) / 65);
  const preset: FallbackPreset = FALLBACK_CITY_PRESETS[city.id] ?? {
    baseTemp: Math.round(6 + latFactor * 20),
    feelsDelta: 0,
    weatherCode: 2,
    humidity: 58,
    windSpeed: 13,
    pressure: 1014,
    uvIndex: Number((2.5 + latFactor * 5).toFixed(1)),
    precipProb: 20,
    dailyPattern: [2, 1, 0, 61, 2, 1, 0],
  };

  const hourly: HourlyForecastPoint[] = [];
  for (let i = 0; i < 24; i++) {
    const slotDate = new Date(now.getTime() + i * 3600 * 1000);
    const hr = slotDate.getHours();
    const isDay = hr >= 6 && hr < 19;
    // Smooth diurnal temperature curve peaking at ~14:00
    const diurnalOffset = Math.round(Math.sin(((hr - 8) / 24) * Math.PI * 2) * 4.2);
    const temp = preset.baseTemp + diurnalOffset - Math.round(Math.sin(((currentHour - 8) / 24) * Math.PI * 2) * 4.2);
    const slotCode = i === 0 ? preset.weatherCode : i % 7 === 4 ? 2 : preset.weatherCode;
    const precip = Math.max(
      0,
      Math.min(95, preset.precipProb + (slotCode >= 51 ? 35 : (i % 4) * 5 - 5))
    );

    hourly.push({
      time: `${slotDate.getFullYear()}-${pad2(slotDate.getMonth() + 1)}-${pad2(slotDate.getDate())}T${pad2(hr)}:00`,
      hourLabel: i === 0 ? '现在' : `${pad2(hr)}:00`,
      temp,
      weatherCode: slotCode,
      precipProb: precip,
      isDay,
    });
  }

  const daily: DailyForecastPoint[] = [];
  for (let d = 0; d < 7; d++) {
    const dayDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() + d);
    const dateStr = `${dayDate.getFullYear()}-${pad2(dayDate.getMonth() + 1)}-${pad2(dayDate.getDate())}`;
    const code = preset.dailyPattern[d % preset.dailyPattern.length];
    const swing = (d % 3) - 1;
    const tempMin = preset.baseTemp - 5 + swing;
    const tempMax = preset.baseTemp + 5 + (d % 2 === 0 ? 1 : -1);
    const precipProbMax = code >= 61 ? 70 : code >= 51 ? 45 : code >= 3 ? 25 : 10;

    daily.push({
      date: dateStr,
      dayLabel: formatDayLabel(dateStr, d),
      weatherCode: code,
      tempMin,
      tempMax,
      precipProbMax,
      uvIndexMax: Math.max(1, Number((preset.uvIndex + (code === 0 ? 1.2 : -0.6)).toFixed(1))),
    });
  }

  return {
    cityId: city.id,
    current: {
      temp: preset.baseTemp,
      feelsLike: preset.baseTemp + preset.feelsDelta,
      humidity: preset.humidity,
      windSpeed: preset.windSpeed,
      windDirection: 45,
      pressure: preset.pressure,
      uvIndex: isDayNow ? preset.uvIndex : 0,
      precipProb: preset.precipProb,
      weatherCode: preset.weatherCode,
      isDay: isDayNow,
      todayMin: daily[0].tempMin,
      todayMax: daily[0].tempMax,
      observedAt: now.toISOString(),
    },
    hourly,
    daily,
    source: 'fallback',
    fetchedAt: now.toISOString(),
    timezone: city.timezone,
  };
}

interface OpenMeteoForecastResponse {
  timezone?: string;
  current?: {
    time?: string;
    temperature_2m?: number;
    relative_humidity_2m?: number;
    apparent_temperature?: number;
    is_day?: number;
    weather_code?: number;
    wind_speed_10m?: number;
    wind_direction_10m?: number;
    surface_pressure?: number;
  };
  hourly?: {
    time?: string[];
    temperature_2m?: number[];
    precipitation_probability?: number[];
    weather_code?: number[];
    is_day?: number[];
    uv_index?: number[];
  };
  daily?: {
    time?: string[];
    weather_code?: number[];
    temperature_2m_max?: number[];
    temperature_2m_min?: number[];
    precipitation_probability_max?: number[];
    uv_index_max?: number[];
  };
}

interface OpenMeteoGeocodingResponse {
  results?: Array<{
    id?: number;
    name?: string;
    admin1?: string;
    country?: string;
    latitude?: number;
    longitude?: number;
    timezone?: string;
  }>;
}

function parseOpenMeteoResponse(
  city: WeatherCity,
  raw: OpenMeteoForecastResponse
): CityWeatherData | null {
  const cur = raw?.current;
  if (!cur || typeof cur.temperature_2m !== 'number') {
    return null;
  }

  const currentTemp = cur.temperature_2m;
  const hourlyRaw = raw.hourly;
  const dailyRaw = raw.daily;

  const times = Array.isArray(hourlyRaw?.time) ? hourlyRaw.time : [];
  const temps = Array.isArray(hourlyRaw?.temperature_2m) ? hourlyRaw.temperature_2m : [];
  const precips = Array.isArray(hourlyRaw?.precipitation_probability)
    ? hourlyRaw.precipitation_probability
    : [];
  const codes = Array.isArray(hourlyRaw?.weather_code) ? hourlyRaw.weather_code : [];
  const isDays = Array.isArray(hourlyRaw?.is_day) ? hourlyRaw.is_day : [];
  const uvList = Array.isArray(hourlyRaw?.uv_index) ? hourlyRaw.uv_index : [];

  // Locate current hour index in Open-Meteo's local time array (e.g., "2026-03-14T14:15" -> prefix "2026-03-14T14")
  const currentHourPrefix = typeof cur.time === 'string' ? cur.time.slice(0, 13) : '';
  let startIdx = currentHourPrefix
    ? times.findIndex((t) => t.startsWith(currentHourPrefix))
    : 0;
  if (startIdx < 0) startIdx = 0;

  const hourly: HourlyForecastPoint[] = [];
  for (let offset = 0; offset < 24 && startIdx + offset < times.length; offset++) {
    const idx = startIdx + offset;
    const tStr = times[idx];
    const hhmm = tStr.length >= 16 ? tStr.slice(11, 16) : `${pad2(offset)}:00`;
    hourly.push({
      time: tStr,
      hourLabel: offset === 0 ? '现在' : hhmm,
      temp: Math.round(temps[idx] ?? currentTemp),
      weatherCode: codes[idx] ?? cur.weather_code ?? 0,
      precipProb: Math.round(precips[idx] ?? 0),
      isDay: (isDays[idx] ?? cur.is_day ?? 1) === 1,
    });
  }

  const dailyTimes = Array.isArray(dailyRaw?.time) ? dailyRaw.time : [];
  const dailyCodes = Array.isArray(dailyRaw?.weather_code) ? dailyRaw.weather_code : [];
  const dailyMaxs = Array.isArray(dailyRaw?.temperature_2m_max) ? dailyRaw.temperature_2m_max : [];
  const dailyMins = Array.isArray(dailyRaw?.temperature_2m_min) ? dailyRaw.temperature_2m_min : [];
  const dailyPrecips = Array.isArray(dailyRaw?.precipitation_probability_max)
    ? dailyRaw.precipitation_probability_max
    : [];
  const dailyUvs = Array.isArray(dailyRaw?.uv_index_max) ? dailyRaw.uv_index_max : [];

  const daily: DailyForecastPoint[] = [];
  for (let i = 0; i < Math.min(7, dailyTimes.length); i++) {
    const dateStr = dailyTimes[i];
    daily.push({
      date: dateStr,
      dayLabel: formatDayLabel(dateStr, i),
      weatherCode: dailyCodes[i] ?? cur.weather_code ?? 0,
      tempMin: Math.round(dailyMins[i] ?? currentTemp - 4),
      tempMax: Math.round(dailyMaxs[i] ?? currentTemp + 4),
      precipProbMax: Math.round(dailyPrecips[i] ?? 0),
      uvIndexMax: typeof dailyUvs[i] === 'number' ? Number(dailyUvs[i].toFixed(1)) : undefined,
    });
  }

  const currentUv =
    typeof uvList[startIdx] === 'number'
      ? Number(uvList[startIdx].toFixed(1))
      : daily[0]?.uvIndexMax ?? 0;
  const currentPrecip =
    typeof precips[startIdx] === 'number'
      ? Math.round(precips[startIdx])
      : daily[0]?.precipProbMax ?? 0;

  const fallback = createFallbackWeather(city);

  return {
    cityId: city.id,
    current: {
      temp: Math.round(currentTemp),
      feelsLike: Math.round(cur.apparent_temperature ?? currentTemp),
      humidity: Math.round(cur.relative_humidity_2m ?? 50),
      windSpeed: Math.round(cur.wind_speed_10m ?? 0),
      windDirection: cur.wind_direction_10m,
      pressure: Math.round(cur.surface_pressure ?? 1013),
      uvIndex: currentUv,
      precipProb: currentPrecip,
      weatherCode: cur.weather_code ?? 0,
      isDay: (cur.is_day ?? 1) === 1,
      todayMin: daily[0]?.tempMin ?? fallback.current.todayMin,
      todayMax: daily[0]?.tempMax ?? fallback.current.todayMax,
      observedAt: cur.time ?? new Date().toISOString(),
    },
    hourly: hourly.length > 0 ? hourly : fallback.hourly,
    daily: daily.length > 0 ? daily : fallback.daily,
    source: 'live',
    fetchedAt: new Date().toISOString(),
    timezone: raw.timezone ?? city.timezone,
  };
}

class WeatherStore {
  private favorites: WeatherCity[] = [...DEFAULT_WEATHER_CITIES];
  private activeCityId: string = DEFAULT_WEATHER_CITIES[0].id;
  private weatherByCityId = new Map<string, CityWeatherData>();
  private loading = false;
  private lastError: string | null = null;
  private listeners = new Set<() => void>();
  private initialized = false;
  private refreshTimer: number | null = null;
  private inFlightPromise: Promise<{ ok: boolean; message: string }> | null = null;

  constructor() {
    // Seed immediate realistic fallback so UI is never blank
    for (const city of this.favorites) {
      this.weatherByCityId.set(city.id, createFallbackWeather(city));
    }
    void this.init();
  }

  private async init() {
    if (this.initialized) return;
    this.initialized = true;

    let hasSaved = false;
    try {
      const saved = (await desktopBridge.readConfig(STORAGE_KEY)) as Partial<WeatherPersistedConfig> | null;
      if (saved && Array.isArray(saved.favorites) && saved.favorites.length > 0) {
        hasSaved = true;
        const validFavorites = saved.favorites.filter(
          (c): c is WeatherCity =>
            Boolean(c && typeof c.id === 'string' && typeof c.name === 'string' && typeof c.latitude === 'number' && typeof c.longitude === 'number')
        );
        if (validFavorites.length > 0) {
          this.favorites = validFavorites;
          for (const city of this.favorites) {
            if (!this.weatherByCityId.has(city.id)) {
              this.weatherByCityId.set(city.id, createFallbackWeather(city));
            }
          }
        }
      }
      if (saved && typeof saved.activeCityId === 'string') {
        const exists = this.favorites.some((c) => c.id === saved.activeCityId);
        if (exists) {
          this.activeCityId = saved.activeCityId;
        }
      }
    } catch {
      // Keep default cities if storage read fails
    }

    if (!hasSaved) {
      await this.detectCurrentLocationCity();
    }

    this.emit();
    void this.refreshActiveCity(true);
    this.startAutoRefresh();
  }

  /** Auto-detects user's real current city via keyless IP geolocation (GeoJS primary, zero rate-limit). */
  async detectCurrentLocationCity(): Promise<boolean> {
    try {
      const res2 = await desktopBridge.fetchJson('https://get.geojs.io/v1/ip/geo.json');
      if (res2.ok && res2.data && typeof res2.data === 'object') {
        const d = res2.data as { city?: string; region?: string; country?: string; latitude?: string; longitude?: string; timezone?: string };
        const lat = Number(d.latitude);
        const lon = Number(d.longitude);
        if (d.city && Number.isFinite(lat) && Number.isFinite(lon)) {
          const detected: WeatherCity = {
            id: `geo_${lat.toFixed(2)}_${lon.toFixed(2)}`,
            name: d.city,
            region: [d.country, d.region].filter(Boolean).join(' · ') || '自动定位',
            latitude: lat,
            longitude: lon,
            timezone: d.timezone || 'auto',
          };
          if (!this.favorites.some((c) => c.id === detected.id)) {
            this.favorites = [detected, ...this.favorites];
          }
          this.weatherByCityId.set(detected.id, createFallbackWeather(detected));
          this.activeCityId = detected.id;
          void this.persist();
          this.emit();
          return true;
        }
      }
    } catch {
      // Fallback to default cities silently
    }
    return false;
  }

  private startAutoRefresh() {
    if (this.refreshTimer !== null || typeof window === 'undefined') return;
    this.refreshTimer = window.setInterval(() => {
      void this.refreshActiveCity(true);
    }, AUTO_REFRESH_INTERVAL_MS);
  }

  private async persist() {
    const payload: WeatherPersistedConfig = {
      activeCityId: this.activeCityId,
      favorites: this.favorites,
    };
    await desktopBridge.writeConfig(STORAGE_KEY, payload);
  }

  private emit() {
    for (const listener of this.listeners) {
      listener();
    }
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  getActiveCity(): WeatherCity {
    return (
      this.favorites.find((c) => c.id === this.activeCityId) ??
      this.favorites[0] ??
      DEFAULT_WEATHER_CITIES[0]
    );
  }

  getFavorites(): WeatherCity[] {
    return this.favorites;
  }

  getWeather(cityId?: string): CityWeatherData {
    const targetId = cityId ?? this.getActiveCity().id;
    const existing = this.weatherByCityId.get(targetId);
    if (existing) return existing;
    const city = this.favorites.find((c) => c.id === targetId) ?? this.getActiveCity();
    const fallback = createFallbackWeather(city);
    this.weatherByCityId.set(city.id, fallback);
    return fallback;
  }

  isLoading(): boolean {
    return this.loading;
  }

  getLastError(): string | null {
    return this.lastError;
  }

  getSnapshot(): WeatherStoreSnapshot {
    const activeCity = this.getActiveCity();
    return {
      activeCity,
      favorites: this.favorites,
      weather: this.getWeather(activeCity.id),
      isLoading: this.loading,
      lastError: this.lastError,
    };
  }

  selectCity(cityId: string) {
    const found = this.favorites.find((c) => c.id === cityId);
    if (!found) return;
    this.activeCityId = found.id;
    this.lastError = null;
    if (!this.weatherByCityId.has(found.id)) {
      this.weatherByCityId.set(found.id, createFallbackWeather(found));
    }
    void this.persist();
    this.emit();

    const cached = this.weatherByCityId.get(found.id);
    const isStale =
      !cached ||
      cached.source !== 'live' ||
      Date.now() - new Date(cached.fetchedAt).getTime() > STALE_THRESHOLD_MS;

    if (isStale) {
      void this.refreshActiveCity(true);
    }
  }

  addFavoriteCity(city: WeatherCity, activate = true) {
    const exists = this.favorites.find(
      (c) =>
        c.id === city.id ||
        (Math.abs(c.latitude - city.latitude) < 0.05 && Math.abs(c.longitude - city.longitude) < 0.05)
    );

    const targetCity = exists ?? city;
    if (!exists) {
      this.favorites = [...this.favorites, city];
      this.weatherByCityId.set(city.id, createFallbackWeather(city));
    }

    if (activate) {
      this.activeCityId = targetCity.id;
      this.lastError = null;
    }

    void this.persist();
    this.emit();

    if (activate) {
      void this.refreshActiveCity(true);
    }
  }

  removeFavoriteCity(cityId: string): boolean {
    if (this.favorites.length <= 1) return false;
    this.favorites = this.favorites.filter((c) => c.id !== cityId);
    if (this.activeCityId === cityId) {
      this.activeCityId = this.favorites[0].id;
      void this.refreshActiveCity(false);
    }
    void this.persist();
    this.emit();
    return true;
  }

  resetDefaultCities() {
    this.favorites = [...DEFAULT_WEATHER_CITIES];
    this.activeCityId = DEFAULT_WEATHER_CITIES[0].id;
    for (const city of this.favorites) {
      if (!this.weatherByCityId.has(city.id)) {
        this.weatherByCityId.set(city.id, createFallbackWeather(city));
      }
    }
    void this.persist();
    this.emit();
    void this.refreshActiveCity(true);
  }

  async refreshActiveCity(force = false): Promise<{ ok: boolean; message: string }> {
    const city = this.getActiveCity();
    const existing = this.weatherByCityId.get(city.id);

    if (
      !force &&
      existing &&
      existing.source === 'live' &&
      Date.now() - new Date(existing.fetchedAt).getTime() < STALE_THRESHOLD_MS
    ) {
      return { ok: true, message: `${city.name} 天气数据已是最新` };
    }

    if (this.inFlightPromise && !force) {
      return this.inFlightPromise;
    }

    const requestCityId = city.id;
    this.loading = true;
    this.lastError = null;
    this.emit();

    const task = (async (): Promise<{ ok: boolean; message: string }> => {
      try {
        const params = new URLSearchParams({
          latitude: city.latitude.toFixed(4),
          longitude: city.longitude.toFixed(4),
          current:
            'temperature_2m,relative_humidity_2m,apparent_temperature,is_day,weather_code,wind_speed_10m,wind_direction_10m,surface_pressure',
          hourly: 'temperature_2m,precipitation_probability,weather_code,is_day,uv_index',
          daily:
            'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,uv_index_max',
          timezone: 'auto',
          forecast_days: '7',
        });
        const url = `https://api.open-meteo.com/v1/forecast?${params.toString()}`;
        const res = await desktopBridge.fetchJson(url);

        if (!res.ok || !res.data) {
          const reason = res.error ?? `HTTP ${res.status}`;
          this.lastError = `离线模式（${reason}）`;
          return { ok: false, message: `${city.name} 实时天气获取失败，已显示离线示例数据` };
        }

        const parsed = parseOpenMeteoResponse(city, res.data as OpenMeteoForecastResponse);
        if (!parsed) {
          this.lastError = '天气数据格式解析异常';
          return { ok: false, message: '天气接口返回格式异常，已保留当前数据' };
        }

        this.weatherByCityId.set(requestCityId, parsed);
        this.lastError = null;
        return {
          ok: true,
          message: `${city.name} ${parsed.current.temp}° · ${getWmoWeatherMeta(parsed.current.weatherCode, parsed.current.isDay).label}`,
        };
      } catch (err) {
        const msg = err instanceof Error ? err.message : '网络不可用';
        this.lastError = `离线模式（${msg}）`;
        return { ok: false, message: `网络不可用，已使用 ${city.name} 离线示例数据` };
      } finally {
        this.loading = false;
        this.inFlightPromise = null;
        this.emit();
      }
    })();

    this.inFlightPromise = task;
    return task;
  }

  async searchCities(
    query: string
  ): Promise<{ ok: boolean; results: GeocodingResult[]; error?: string }> {
    const trimmed = query.trim();
    if (!trimmed) {
      return { ok: true, results: [] };
    }

    const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(
      trimmed
    )}&count=6&language=zh&format=json`;

    try {
      const res = await desktopBridge.fetchJson(url);
      if (!res.ok || !res.data) {
        return {
          ok: false,
          results: [],
          error: res.error ?? `搜索服务暂时不可用 (HTTP ${res.status})`,
        };
      }

      const raw = res.data as OpenMeteoGeocodingResponse;
      const list = Array.isArray(raw.results) ? raw.results : [];
      const seen = new Set<string>();
      const results: GeocodingResult[] = [];

      for (const item of list) {
        if (
          typeof item.name !== 'string' ||
          typeof item.latitude !== 'number' ||
          typeof item.longitude !== 'number'
        ) {
          continue;
        }
        const id = `geo-${item.id ?? `${item.latitude.toFixed(2)}_${item.longitude.toFixed(2)}`}`;
        if (seen.has(id)) continue;
        seen.add(id);

        const country = item.country ?? '';
        const admin = item.admin1 && item.admin1 !== item.name ? item.admin1 : '';
        const region = [country, admin].filter(Boolean).join(' · ') || '全球城市';

        results.push({
          id,
          name: item.name,
          region,
          country,
          latitude: item.latitude,
          longitude: item.longitude,
          timezone: item.timezone,
        });
      }

      return { ok: true, results };
    } catch (err) {
      return {
        ok: false,
        results: [],
        error: err instanceof Error ? err.message : '网络连接失败',
      };
    }
  }
}

export const weatherStore = new WeatherStore();

export function useWeatherStore() {
  const [, setVersion] = useState(0);
  useEffect(() => weatherStore.subscribe(() => setVersion((v) => v + 1)), []);

  const snapshot = weatherStore.getSnapshot();
  return {
    ...snapshot,
    store: weatherStore,
  };
}
