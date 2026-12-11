export type WeatherIconKind =
  | 'sun'
  | 'moon'
  | 'cloud-sun'
  | 'cloud-moon'
  | 'cloud'
  | 'fog'
  | 'drizzle'
  | 'rain'
  | 'heavy-rain'
  | 'snow'
  | 'thunder';

export interface WeatherCity {
  id: string;
  name: string;
  region?: string;
  latitude: number;
  longitude: number;
  timezone?: string;
}

export interface WmoWeatherMeta {
  code: number;
  label: string;
  shortLabel: string;
  icon: WeatherIconKind;
  accentColor: string;
  gradient: string;
  glowColor: string;
}

export interface HourlyForecastPoint {
  time: string;
  hourLabel: string;
  temp: number;
  weatherCode: number;
  precipProb: number;
  isDay: boolean;
}

export interface DailyForecastPoint {
  date: string;
  dayLabel: string;
  weatherCode: number;
  tempMin: number;
  tempMax: number;
  precipProbMax: number;
  uvIndexMax?: number;
}

export interface CurrentWeather {
  temp: number;
  feelsLike: number;
  humidity: number;
  windSpeed: number;
  windDirection?: number;
  pressure: number;
  uvIndex: number;
  precipProb: number;
  weatherCode: number;
  isDay: boolean;
  todayMin: number;
  todayMax: number;
  observedAt: string;
}

export interface CityWeatherData {
  cityId: string;
  current: CurrentWeather;
  hourly: HourlyForecastPoint[];
  daily: DailyForecastPoint[];
  source: 'live' | 'fallback';
  fetchedAt: string;
  timezone?: string;
}

export interface GeocodingResult {
  id: string;
  name: string;
  region: string;
  country: string;
  latitude: number;
  longitude: number;
  timezone?: string;
}

export interface WeatherPersistedConfig {
  activeCityId: string;
  favorites: WeatherCity[];
}

export interface WeatherStoreSnapshot {
  activeCity: WeatherCity;
  favorites: WeatherCity[];
  weather: CityWeatherData;
  isLoading: boolean;
  lastError: string | null;
}
