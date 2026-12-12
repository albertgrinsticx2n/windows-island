import { useEffect, useState } from 'react';
import { desktopBridge } from '../bridge/desktopBridge';
import type { WindowBoundsInfo } from '../types';

export type OpticalCaptureMode = 'live' | 'frozen' | 'none';

export interface DesktopOpticalState {
  mode: OpticalCaptureMode;
  liveStream: MediaStream | null;
  frozenFrameUrl: string | null;
  screenshotCountdownSec: number;
  screenX: number;
  screenY: number;
  screenWidth: number;
  screenHeight: number;
  winX: number;
  winY: number;
  winWidth: number;
  winHeight: number;
}

/**
 * True Real-Time GPU Desktop Optical Backdrop Store.
 *
 * Uses Electron's WDA_EXCLUDEFROMCAPTURE (`setContentProtection(true)`) +
 * `getDisplayMedia` (Windows Graphics Capture / Direct3D11 zero-copy GPU texture)
 * to refract whatever is ACTUALLY behind the Liquid Island in real time —
 * dark editors, bright webpages, moving videos, desktop icons, or wallpaper —
 * with ZERO fake static blue wallpaper and ZERO hall-of-mirrors feedback loop.
 *
 * Also supports a 1-click "Screenshot Mode" that freezes the current live frame
 * and temporarily turns off WDA_EXCLUDEFROMCAPTURE so Snipping Tool (Win+Shift+S)
 * can capture the glass pixel-for-pixel.
 */
class DesktopBackdropStore {
  private state: DesktopOpticalState = {
    mode: 'none',
    liveStream: null,
    frozenFrameUrl: null,
    screenshotCountdownSec: 0,
    screenX: 0,
    screenY: 0,
    screenWidth: 1920,
    screenHeight: 1080,
    winX: 0,
    winY: 0,
    winWidth: 660,
    winHeight: 110,
  };

  private listeners = new Set<() => void>();
  private initialized = false;
  private startingPromise: Promise<boolean> | null = null;
  private highFpsActive = false;
  private screenshotTimer: number | null = null;
  private videoEls = new Set<HTMLVideoElement>();
  private cursorNearGlass = false;
  private cursorResumeTimer: number | null = null;
  private nativeCursorExcluded = false;
  private pausedForGame = false;

  init() {
    if (this.initialized || typeof window === 'undefined' || !desktopBridge.isElectron) return;
    this.initialized = true;

    const applyBounds = (b: WindowBoundsInfo | null) => {
      if (!b) return;
      if (
        this.state.winX === b.x &&
        this.state.winY === b.y &&
        this.state.winWidth === b.width &&
        this.state.winHeight === b.height &&
        this.state.screenWidth === b.screenWidth &&
        this.state.screenHeight === b.screenHeight
      ) {
        return;
      }
      this.state = {
        ...this.state,
        winX: b.x,
        winY: b.y,
        winWidth: b.width,
        winHeight: b.height,
        screenX: b.screenX,
        screenY: b.screenY,
        screenWidth: b.screenWidth,
        screenHeight: b.screenHeight,
      };
      this.emit();
    };

    void desktopBridge.getWindowBounds().then(applyBounds);
    desktopBridge.onWindowBounds(applyBounds);

    // Pause WGC live desktop capture cleanly whenever user enters a fullscreen DirectX/Vulkan game
    desktopBridge.onGameMode((inGame) => {
      if (inGame) {
        this.pauseForFullscreenGame();
      } else {
        this.resumeAfterFullscreenGame();
      }
    });

    void this.startLiveCapture();
  }

  private pauseForFullscreenGame() {
    if (this.pausedForGame) return;
    this.pausedForGame = true;
    this.clearScreenshotTimer();
    if (this.state.liveStream) {
      this.state.liveStream.getTracks().forEach((t) => t.stop());
    }
    void desktopBridge.setContentProtection(false);
    this.state = {
      ...this.state,
      mode: 'none',
      liveStream: null,
    };
    this.emit();
  }

  private resumeAfterFullscreenGame() {
    if (!this.pausedForGame) return;
    this.pausedForGame = false;
    void this.startLiveCapture();
  }

  async startLiveCapture(): Promise<boolean> {
    if (typeof window === 'undefined' || !desktopBridge.isElectron || this.pausedForGame) return false;
    if (this.state.mode === 'live' && this.state.liveStream) return true;
    if (this.startingPromise) return this.startingPromise;

    this.clearScreenshotTimer();

    this.startingPromise = (async () => {
      try {
        if (!navigator.mediaDevices?.getDisplayMedia) {
          return false;
        }

        // Exclude Liquid Island itself from Windows WGC screen capture BEFORE starting stream
        // so the captured desktop behind us has ZERO recursion / hall-of-mirrors!
        await desktopBridge.setContentProtection(true);

        const stream = await navigator.mediaDevices.getDisplayMedia({
          audio: false,
          video: {
            // Optical frost (12-15px Gaussian blur) removes high-frequency detail anyway;
            // capturing at 640x400..768x480 @ 8-14fps looks optically identical while
            // slashing GPU/D3D11 VRAM & Chromium media memory by ~8x!
            frameRate: { ideal: this.highFpsActive ? 14 : 8, max: 16 },
            width: { ideal: 640, max: 768 },
            height: { ideal: 400, max: 480 },
            // Standard Screen Capture spec constraint (future-proof when Chromium wires WGC IsCursorCaptureEnabled)
            cursor: 'never',
          } as MediaTrackConstraints,
        });

        const track = stream.getVideoTracks()[0];
        if (!track) {
          stream.getTracks().forEach((t) => t.stop());
          await desktopBridge.setContentProtection(false);
          return false;
        }

        // Chromium's Windows WGC capturer currently ignores `cursor: 'never'` and bakes the
        // hardware mouse pointer into the captured video stream. Keep our proximity clean-frame
        // hold active on Windows so moving the pointer over the glass NEVER leaves a cursor ghost trail.
        const isWindows = typeof navigator !== 'undefined' && /Windows/i.test(navigator.userAgent);
        const trackSettings =
          typeof track.getSettings === 'function'
            ? (track.getSettings() as MediaTrackSettings & { cursor?: string })
            : undefined;
        this.nativeCursorExcluded = !isWindows && trackSettings?.cursor === 'never';

        track.addEventListener('ended', () => {
          if (this.state.liveStream === stream) {
            this.state = { ...this.state, mode: 'none', liveStream: null };
            void desktopBridge.setContentProtection(false);
            this.emit();
          }
        });

        this.state = {
          ...this.state,
          mode: 'live',
          liveStream: stream,
          frozenFrameUrl: null,
          screenshotCountdownSec: 0,
        };
        this.emit();
        return true;
      } catch {
        // Live capture unavailable (e.g. headless sandbox); never fake a blue wallpaper!
        await desktopBridge.setContentProtection(false);
        this.state = {
          ...this.state,
          mode: 'none',
          liveStream: null,
          frozenFrameUrl: null,
          screenshotCountdownSec: 0,
        };
        this.emit();
        return false;
      } finally {
        this.startingPromise = null;
      }
    })();

    return this.startingPromise;
  }

  private shouldHoldForCursor(): boolean {
    return this.cursorNearGlass && !this.nativeCursorExcluded;
  }

  private pauseVideoSafely(v: HTMLVideoElement | null) {
    if (!v) return;
    if (v.readyState >= 2 && !v.paused) {
      try {
        v.pause();
      } catch {
        // Ignore
      }
    }
  }

  private resumeVideoSafely(v: HTMLVideoElement | null) {
    if (!v || !v.srcObject) return;
    if (v.paused) {
      void v.play().catch(() => {});
    }
  }

  /**
   * Registers a live optical `<video>` element so cursor-proximity freeze/resume
   * runs synchronously (<0.05ms, zero React render latency) BEFORE Windows WGC's
   * ~50ms capture pipeline can bake the approaching cursor into the glass texture.
   */
  registerVideoElement(video: HTMLVideoElement): () => void {
    this.videoEls.add(video);

    const onFirstFrame = () => {
      if (this.shouldHoldForCursor()) {
        this.pauseVideoSafely(video);
      }
    };

    if (video.readyState < 2) {
      video.addEventListener('loadeddata', onFirstFrame, { once: true });
    }

    if (this.shouldHoldForCursor() && video.readyState >= 2) {
      this.pauseVideoSafely(video);
    } else {
      void video.play().catch(() => {});
    }

    return () => {
      video.removeEventListener('loadeddata', onFirstFrame);
      this.videoEls.delete(video);
    };
  }

  /**
   * Eliminates mouse cursor ghost trails inside real-time Liquid Glass:
   * - When the pointer enters the 36px optical safety halo around any glass pill,
   *   synchronously locks `<video>` onto the latest clean pre-approach desktop frame.
   * - As soon as the pointer exits the halo (plus an 85ms WGC pipeline tail flush),
   *   seamlessly resumes live real-time desktop refraction.
   */
  setCursorNearGlass(near: boolean) {
    if (this.cursorNearGlass === near) return;
    this.cursorNearGlass = near;

    if (this.cursorResumeTimer !== null) {
      window.clearTimeout(this.cursorResumeTimer);
      this.cursorResumeTimer = null;
    }

    if (this.nativeCursorExcluded) return;

    if (near) {
      for (const v of this.videoEls) {
        this.pauseVideoSafely(v);
      }
    } else {
      this.cursorResumeTimer = window.setTimeout(() => {
        this.cursorResumeTimer = null;
        if (!this.cursorNearGlass && this.state.mode === 'live') {
          for (const v of this.videoEls) {
            this.resumeVideoSafely(v);
          }
        }
      }, 85);
    }
  }

  isCursorHeld(): boolean {
    return this.shouldHoldForCursor();
  }

  /**
   * Adapts capture frame rate dynamically:
   * - Idle top bar: ~8fps (~0.1% CPU, minimal GPU)
   * - Active expanded/pinned island: ~14fps smooth real-time refraction
   */
  setInteractiveFps(active: boolean) {
    if (this.highFpsActive === active) return;
    this.highFpsActive = active;
    const track = this.state.liveStream?.getVideoTracks()[0];
    if (!track || typeof track.applyConstraints !== 'function') return;
    void track
      .applyConstraints({
        frameRate: active ? { ideal: 14, max: 16 } : { ideal: 8, max: 10 },
      })
      .catch(() => {});
  }

  /**
   * Freezes the current real-time desktop frame and disables WDA_EXCLUDEFROMCAPTURE
   * for `durationSec` seconds so Windows Snipping Tool (Win+Shift+S) can capture Liquid Island!
   */
  async enterScreenshotMode(durationSec = 12): Promise<void> {
    if (!desktopBridge.isElectron) return;
    this.clearScreenshotTimer();

    let frozenUrl: string | null = this.state.frozenFrameUrl;
    const v = Array.from(this.videoEls).find((el) => el.videoWidth > 0 && el.videoHeight > 0) ?? null;
    if (v && v.videoWidth > 0 && v.videoHeight > 0) {
      try {
        const c = document.createElement('canvas');
        c.width = v.videoWidth;
        c.height = v.videoHeight;
        const ctx = c.getContext('2d');
        if (ctx) {
          ctx.drawImage(v, 0, 0, c.width, c.height);
          frozenUrl = c.toDataURL('image/jpeg', 0.9);
        }
      } catch {
        // Ignore
      }
    }

    // Stop live capture cleanly while visible to screenshot tools
    if (this.state.liveStream) {
      this.state.liveStream.getTracks().forEach((t) => t.stop());
    }
    await desktopBridge.setContentProtection(false);

    this.state = {
      ...this.state,
      mode: frozenUrl ? 'frozen' : 'none',
      liveStream: null,
      frozenFrameUrl: frozenUrl,
      screenshotCountdownSec: durationSec,
    };
    this.emit();

    this.screenshotTimer = window.setInterval(() => {
      const nextSec = this.state.screenshotCountdownSec - 1;
      if (nextSec <= 0) {
        this.clearScreenshotTimer();
        void this.startLiveCapture();
      } else {
        this.state = { ...this.state, screenshotCountdownSec: nextSec };
        this.emit();
      }
    }, 1000);
  }

  private clearScreenshotTimer() {
    if (this.screenshotTimer !== null) {
      window.clearInterval(this.screenshotTimer);
      this.screenshotTimer = null;
    }
  }

  getState(): DesktopOpticalState {
    return this.state;
  }

  subscribe(fn: () => void): () => void {
    this.init();
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  }

  private emit() {
    for (const fn of this.listeners) fn();
  }
}

export const desktopBackdropStore = new DesktopBackdropStore();

export function useDesktopOpticalBackdrop(): DesktopOpticalState {
  const [snap, setSnap] = useState<DesktopOpticalState>(() => desktopBackdropStore.getState());
  useEffect(() => {
    desktopBackdropStore.init();
    setSnap(desktopBackdropStore.getState());
    return desktopBackdropStore.subscribe(() => setSnap(desktopBackdropStore.getState()));
  }, []);
  return snap;
}
