export interface LyricLine {
  timeSec: number;
  text: string;
  translation?: string;
}

export type LyricsSourceMode = 'auto' | 'demo';

export type ActivePlaybackSource = 'smtc' | 'demo';

export type LyricsFetchStatus =
  | 'idle'
  | 'loading'
  | 'synced'
  | 'plain'
  | 'not-found'
  | 'custom'
  | 'demo';

export interface DemoTrack {
  id: string;
  title: string;
  artist: string;
  album: string;
  durationSec: number;
  accentColor: string;
  coverGradient: string;
  badgeText: string;
  lrc: string;
}

export interface MediaSessionSnapshot {
  title: string;
  artist: string;
  album?: string;
  isPlaying: boolean;
  positionSec: number;
  durationSec: number;
  sourceApp?: string;
}

export type MediaControlAction = 'playPause' | 'next' | 'previous';

export interface LrclibSearchItem {
  id: number;
  trackName: string;
  artistName: string;
  albumName?: string;
  duration?: number;
  syncedLyrics?: string | null;
  plainLyrics?: string | null;
}

export interface LyricsStateSnapshot {
  mode: LyricsSourceMode;
  activeSource: ActivePlaybackSource;
  smtcAvailable: boolean;
  sourceApp: string;
  trackKey: string;
  trackId: string;
  title: string;
  artist: string;
  album: string;
  accentColor: string;
  coverGradient: string;
  isPlaying: boolean;
  positionSec: number;
  durationSec: number;
  lines: LyricLine[];
  activeIndex: number;
  activeLine: LyricLine | null;
  nextLine: LyricLine | null;
  lyricsStatus: LyricsFetchStatus;
  floatingLyricsEnabled: boolean;
  demoTracks: DemoTrack[];
  demoTrackIndex: number;
}
