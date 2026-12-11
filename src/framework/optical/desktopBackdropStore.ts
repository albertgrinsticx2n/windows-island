import { useEffect, useState } from 'react';
import { desktopBridge } from '../bridge/desktopBridge';
import type { WallpaperBackdropInfo, WindowBoundsInfo } from '../types';

export interface DesktopOpticalState {
  wallpaperUrl: string | null;
  screenX: number;
  screenY: number;
  screenWidth: number;
  screenHeight: number;
  winX: number;
  winY: number;
  winWidth: number;
  winHeight: number;
}

class DesktopBackdropStore {
  private state: DesktopOpticalState = {
    wallpaperUrl: null,
    screenX: 0,
    screenY: 0,
    screenWidth: 1920,
    screenHeight: 1080,
    winX: 0,
    winY: 0,
    winWidth: 580,
    winHeight: 96,
  };
  private listeners = new Set<() => void>();
  private initialized = false;

  init() {
    if (this.initialized || typeof window === 'undefined' || !desktopBridge.isElectron) return;
    this.initialized = true;

    const loadWallpaper = async () => {
      try {
        const info: WallpaperBackdropInfo | null = await desktopBridge.getWallpaperBackdrop();
        if (info && info.dataUrl) {
          this.state = {
            wallpaperUrl: info.dataUrl,
            screenX: info.screenX,
            screenY: info.screenY,
            screenWidth: info.screenWidth,
            screenHeight: info.screenHeight,
            winX: info.winX,
            winY: info.winY,
            winWidth: info.winWidth,
            winHeight: info.winHeight,
          };
          this.emit();
        }
      } catch {
        // Non-fatal
      }
    };

    void loadWallpaper();

    desktopBridge.onWindowBounds((b: WindowBoundsInfo) => {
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
    });

    // Quietly check for wallpaper changes every 3 minutes (mtime-cached on main process -> ~0ms)
    window.setInterval(() => {
      void loadWallpaper();
    }, 180_000);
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
