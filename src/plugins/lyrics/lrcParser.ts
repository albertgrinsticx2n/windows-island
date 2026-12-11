import type { DemoTrack, LyricLine } from './types';

const TIMESTAMP_REGEX = /\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g;
const OFFSET_REGEX = /^\[offset:\s*([+-]?\d+)\s*\]$/i;

/**
 * Parse standard LRC text (`[mm:ss.xx]`, `[mm:ss.xxx]`, `[mm:ss]`) into sorted LyricLine[].
 * Supports multiple timestamps per line, `[offset:ms]`, and merges duplicate-timestamp
 * translation lines cleanly into `translation`.
 */
export function parseLrc(raw: string): LyricLine[] {
  if (!raw || typeof raw !== 'string') return [];

  const rawLines = raw.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  let offsetSec = 0;

  for (const line of rawLines) {
    const match = line.trim().match(OFFSET_REGEX);
    if (match) {
      const ms = parseInt(match[1], 10);
      if (!Number.isNaN(ms)) {
        offsetSec = ms / 1000;
      }
      break;
    }
  }

  const parsed: LyricLine[] = [];

  for (const rawLine of rawLines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;

    TIMESTAMP_REGEX.lastIndex = 0;
    const timestamps: number[] = [];
    let match: RegExpExecArray | null;

    while ((match = TIMESTAMP_REGEX.exec(trimmed)) !== null) {
      const mins = parseInt(match[1], 10);
      const secs = parseInt(match[2], 10);
      const fracRaw = match[3] ?? '0';
      let fracSec = 0;
      if (fracRaw.length === 1) {
        fracSec = parseInt(fracRaw, 10) / 10;
      } else if (fracRaw.length === 2) {
        fracSec = parseInt(fracRaw, 10) / 100;
      } else {
        fracSec = parseInt(fracRaw.slice(0, 3), 10) / 1000;
      }

      const timeSec = Math.max(0, mins * 60 + secs + fracSec + offsetSec);
      timestamps.push(Number(timeSec.toFixed(3)));
    }

    if (timestamps.length === 0) continue;

    const text = trimmed.replace(TIMESTAMP_REGEX, '').trim();
    if (!text) continue;

    for (const timeSec of timestamps) {
      parsed.push({ timeSec, text });
    }
  }

  parsed.sort((a, b) => a.timeSec - b.timeSec);

  // Merge consecutive lines with virtually identical timestamps into text + translation
  const merged: LyricLine[] = [];
  for (const entry of parsed) {
    const prev = merged[merged.length - 1];
    if (prev && Math.abs(prev.timeSec - entry.timeSec) <= 0.06 && !prev.translation) {
      if (entry.text !== prev.text) {
        prev.translation = entry.text;
      }
    } else {
      merged.push({ ...entry });
    }
  }

  return merged;
}

/**
 * Fallback parser for unsynced plain lyrics returned by LRCLIB when syncedLyrics is null.
 * Spreads lines cleanly across the track duration so scrolling lyrics remain usable.
 */
export function parsePlainLyrics(raw: string, durationSec: number): LyricLine[] {
  if (!raw || typeof raw !== 'string') return [];
  const textLines = raw
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  if (textLines.length === 0) return [];
  const safeDuration = Math.max(30, durationSec || 180);
  const startPad = Math.min(6, safeDuration * 0.05);
  const usableSpan = Math.max(10, safeDuration - startPad * 2);
  const step = usableSpan / textLines.length;

  return textLines.map((text, idx) => ({
    timeSec: Number((startPad + idx * step).toFixed(2)),
    text,
  }));
}

/**
 * Find the active lyric index for a given playback position.
 * Uses a 120ms lookahead so lyric transitions feel crisp and Apple Music-like.
 */
export function findActiveLyricIndex(lines: LyricLine[], positionSec: number): number {
  if (lines.length === 0) return -1;
  const target = positionSec + 0.12;
  if (target < lines[0].timeSec) return -1;

  let lo = 0;
  let hi = lines.length - 1;
  let result = 0;

  while (lo <= hi) {
    const mid = (lo + hi) >>> 1;
    if (lines[mid].timeSec <= target) {
      result = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return result;
}

export function getActiveAndNextLine(
  lines: LyricLine[],
  positionSec: number
): {
  activeIndex: number;
  activeLine: LyricLine | null;
  nextLine: LyricLine | null;
} {
  const activeIndex = findActiveLyricIndex(lines, positionSec);
  if (activeIndex < 0) {
    return {
      activeIndex: -1,
      activeLine: null,
      nextLine: lines[0] ?? null,
    };
  }
  return {
    activeIndex,
    activeLine: lines[activeIndex] ?? null,
    nextLine: lines[activeIndex + 1] ?? null,
  };
}

export function formatTimeSec(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const total = Math.floor(sec);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${s < 10 ? '0' : ''}${s}`;
}

/**
 * 3 original atmospheric synced demo tracks so the Lyrics Player works vividly
 * right out of the box even when no external Windows music app is open.
 */
export const DEMO_TRACKS: DemoTrack[] = [
  {
    id: 'demo-glass-nocturne',
    title: '琉璃夜航 · Glass Nocturne',
    artist: '星海电台 · Lumina',
    album: 'Liquid Horizon EP',
    durationSec: 162,
    accentColor: '#38bdf8',
    coverGradient:
      'radial-gradient(circle at 24% 22%, rgba(56, 189, 248, 0.95), transparent 56%), radial-gradient(circle at 82% 78%, rgba(168, 85, 247, 0.9), transparent 58%), linear-gradient(135deg, #0f172a 0%, #1e1b4b 52%, #0c4a6e 100%)',
    badgeText: '华语电音',
    lrc: `[00:00.00]琉璃夜航 · Glass Nocturne
[00:00.00]星海电台 · Lumina
[00:05.20]晚风穿过城市透明的棱镜
[00:05.20]Night wind drifts through prisms of the skyline
[00:12.40]路灯在雨后折射出微光涟漪
[00:12.40]Streetlights ripple softly on the midnight rain
[00:19.60]屏幕右上角跳动着安静的星轨
[00:19.60]Quiet orbits pulsing in the corners of our glow
[00:27.00]把未写完的诗句折进液态星云里
[00:27.00]Folding unfinished verses into liquid nebulae
[00:34.80]当指针轻轻滑过零点三分
[00:34.80]When the clock hand glides past midnight three
[00:42.10]整座银河都在耳畔放慢呼吸
[00:42.10]The entire galaxy slows its breath beside your ear
[00:49.50]我们沿着光的曲线继续航行
[00:49.50]We keep sailing along the curve of light
[00:57.20]越过喧嚣 去往失重的蓝色清晨
[00:57.20]Beyond the noise into a weightless cobalt dawn
[01:05.00]每一道折射都藏着心跳的频率
[01:05.00]Every refraction hides the cadence of a pulse
[01:13.40]像海面漂浮的一枚透明岛屿
[01:13.40]Like a luminous island floating on the sea
[01:21.00]不用追问云端与星海的距离
[01:21.00]No need to measure skies from distant shores
[01:29.20]此刻的微风刚好停在你指尖
[01:29.20]Tonight the breeze rests gently on your fingertips
[01:37.50]极光垂落在玻璃边缘轻轻晃动
[01:37.50]Aurora trembles softly along the crystal rim
[01:45.80]把所有思绪酿成温热的蓝调回声
[01:45.80]Turning every thought into a warm indigo echo
[01:54.00]航灯亮起 下一站是黎明的海岸
[01:54.00]Beacons awake, next harbor is the shore of dawn
[02:02.60]所有等待都会在光里温柔落地
[02:02.60]Every quiet wish lands softly in the light
[02:11.50]让旋律继续漂浮在无边夜空
[02:11.50]Let the melody keep drifting through the endless night
[02:21.00]直到晨曦为整片天空镶上银边
[02:21.00]Until the morning rims the sky in silver glass
[02:31.20]晚安 这座发光的琉璃之岛
[02:31.20]Goodnight to this luminous island of glass`,
  },
  {
    id: 'demo-midnight-refraction',
    title: 'Midnight Refraction',
    artist: 'Aurelia Echo',
    album: 'Prism & Velvet',
    durationSec: 150,
    accentColor: '#f472b6',
    coverGradient:
      'radial-gradient(circle at 20% 20%, rgba(251, 146, 60, 0.92), transparent 54%), radial-gradient(circle at 80% 76%, rgba(236, 72, 153, 0.92), transparent 58%), linear-gradient(135deg, #2e1065 0%, #701a75 50%, #9a3412 100%)',
    badgeText: 'Chillwave',
    lrc: `[00:00.00]Midnight Refraction — Aurelia Echo
[00:04.80]Silver mist across the windowpane tonight
[00:04.80]今夜银雾轻覆在微凉的窗棂之上
[00:12.20]Violet reflections dancing out of sight
[00:12.20]紫罗兰色光影在视线尽头轻轻起舞
[00:19.80]Slow synthesizers breathing through the dark
[00:19.80]缓拍合成器在夜色深处悠长呼吸
[00:27.50]Every quiet ember holds a weightless spark
[00:27.50]每一点微弱余烬都藏着失重的星火
[00:35.20]Hold the horizon in a drop of amber glass
[00:35.20]将整片地平线盛入一滴琥珀琉璃
[00:43.00]Watch all the neon constellations softly pass
[00:43.00]凝望霓虹星座在天际缓缓流淌而过
[00:51.00]We are the signal glowing through the velvet haze
[00:51.00]我们是穿透天鹅绒薄雾的微光信号
[00:59.20]Lost in the rhythm of a thousand sunlit days
[00:59.20]沉浸在千百个晴朗白昼交织的律动里
[01:07.40]Turn up the silence till the colors overflow
[01:07.40]将静谧调大 直至色彩满溢而出
[01:15.60]Tracing the echoes where the midnight rivers go
[01:15.60]追寻午夜长河奔流远去的回声
[01:23.80]No gravity can pull this melody away
[01:23.80]没有任何引力能带走此刻的旋律
[01:32.00]Suspended gently till the break of silver day
[01:32.00]轻盈悬浮 直至银色破晓悄然降临
[01:40.20]Breathe in the shimmer of the crimson afterglow
[01:40.20]深吸一缕绯红余晖折射的微澜
[01:48.50]Everything luminous is waiting just below
[01:48.50]所有璀璨光景都在近在咫尺处守候
[01:57.00]Drift through the prism as the embers fade to rose
[01:57.00]随余晖化作玫瑰色 缓缓漂过棱镜
[02:05.80]Keep this refraction where the quiet ocean flows
[02:05.80]把这抹折射光留在静海流淌之处
[02:14.50]Softly the skyline whispers back our favorite chord
[02:14.50]天际线轻声回响起我们最爱的和弦
[02:23.00]Midnight refraction drifting softly toward the dawn
[02:23.00]午夜折射的微光 温柔漂向黎明`,
  },
  {
    id: 'demo-rain-lightyears',
    title: '雨落光年 · Rain Across Light-Years',
    artist: '汐音计划 · Ciel',
    album: '翠微之森 · Emerald Mist',
    durationSec: 156,
    accentColor: '#34d399',
    coverGradient:
      'radial-gradient(circle at 26% 24%, rgba(52, 211, 153, 0.92), transparent 56%), radial-gradient(circle at 80% 80%, rgba(14, 165, 233, 0.88), transparent 58%), linear-gradient(135deg, #064e3b 0%, #0f766e 48%, #0c4a6e 100%)',
    badgeText: '氛围器乐',
    lrc: `[00:00.00]雨落光年 · Rain Across Light-Years
[00:00.00]汐音计划 · Ciel
[00:05.00]细雨敲打在青苔覆盖的屋檐
[00:05.00]Soft rain taps upon the moss-covered eaves
[00:12.60]琴键漾开一圈圈碧绿的波纹
[00:12.60]Piano notes bloom in emerald concentric rings
[00:20.40]远处山雾慢慢吞没了白昼的边界
[00:20.40]Distant mountain mist dissolves the edge of day
[00:28.20]只剩窗台一盏琥珀色的小灯
[00:28.20]Leaving a single amber lantern on the sill
[00:36.00]茶烟袅袅 随雨声画出一道弧线
[00:36.00]Steam from warm tea traces arcs with the rain
[00:44.00]光年之外的星辰此刻也在听雨吗
[00:44.00]Do stars light-years away listen to rain tonight?
[00:52.20]弦乐像云海般从林梢轻轻漫过
[00:52.20]Strings drift like a sea of clouds over the pines
[01:00.50]把匆忙的时光折成安静的纸船
[01:00.50]Folding hurried hours into quiet paper boats
[01:09.00]滴答 滴答 每一帧都透着清澈的微凉
[01:09.00]Pitter-patter, every frame glows crisp and cool
[01:17.20]风吹过竹叶 带来远方潮汐的回响
[01:17.20]Breeze through bamboo carries echoes of distant tides
[01:25.50]心跳与雨点在同一拍里重合
[01:25.50]Heartbeats and raindrops meet on the very same beat
[01:33.80]繁杂世界瞬间退成温柔的背景色
[01:33.80]The busy world softens into a gentle backdrop
[01:42.00]如果思念也有波长 便顺着雨线抵达
[01:42.00]If longing has a wavelength, it travels down the rain
[01:50.50]在每一颗水珠里映出澄澈的晴空
[01:50.50]Mirroring a clear sky inside every single drop
[01:59.00]雨声渐轻 森林升起一层薄薄的蓝雾
[01:59.00]Rain softens as pale blue mist rises from the woods
[02:07.80]云层缝隙透下第一束微暖的天光
[02:07.80]Through parting clouds falls the first warm beam of sky
[02:16.50]万籁静谧 留下一段清透的尾音
[02:16.50]All grows still, leaving a crystalline refrain
[02:25.50]待下一次落雨 我们再在旋律里重逢
[02:25.50]Until the next rain, we meet again inside this song`,
  },
];
