import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { desktopBridge } from './bridge/desktopBridge';
import { desktopBackdropStore } from './optical/desktopBackdropStore';
import { pluginRegistry } from './PluginRegistry';
import type {
  GlassTheme,
  IslandConfirm,
  IslandContextMenu,
  IslandDetailRoute,
  IslandMode,
  IslandPlugin,
  IslandPluginContext,
  IslandPopover,
  IslandSheet,
  IslandToast,
} from './types';

interface IslandInternalState {
  plugins: IslandPlugin[];
  activePlugin: IslandPlugin | null;
  mode: IslandMode;
  detailStack: IslandDetailRoute[];
  navDirection: 1 | -1;
  isPinned: boolean;
  glassTheme: GlassTheme;
  activeSheet: IslandSheet | null;
  activePopover: IslandPopover | null;
  contextMenu: IslandContextMenu | null;
  confirmDialog: IslandConfirm | null;
  toasts: IslandToast[];
  pluginCtx: IslandPluginContext;
  handlePillPointerEnter: () => void;
  handlePillPointerLeave: () => void;
  cyclePlugin: (delta: 1 | -1) => void;
  dismissToast: (id: string) => void;
  closeConfirm: () => void;
  handleBackdropClick: () => void;
}

const IslandContext = createContext<IslandInternalState | null>(null);

const CONFIG_KEY = 'framework_preferences_v2';

interface FrameworkPreferences {
  glassTheme: GlassTheme;
  activePluginId: string;
}

export const IslandProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [plugins, setPlugins] = useState<IslandPlugin[]>(() => pluginRegistry.getEnabled());
  const [activePluginId, setActivePluginIdState] = useState<string>(
    () => pluginRegistry.getEnabled()[0]?.id ?? ''
  );
  const [mode, setMode] = useState<IslandMode>('compact');
  const [detailStack, setDetailStack] = useState<IslandDetailRoute[]>([]);
  const [navDirection, setNavDirection] = useState<1 | -1>(1);
  const [isPinned, setIsPinned] = useState<boolean>(false);
  const [glassTheme, setGlassThemeState] = useState<GlassTheme>('obsidian');

  // Layered overlays (Z-20 Toasts, Z-30 Sheet, Z-40 Popover/ContextMenu, Z-50 Confirm)
  const [activeSheet, setActiveSheet] = useState<IslandSheet | null>(null);
  const [activePopover, setActivePopover] = useState<IslandPopover | null>(null);
  const [contextMenu, setContextMenu] = useState<IslandContextMenu | null>(null);
  const [confirmDialog, setConfirmDialog] = useState<IslandConfirm | null>(null);
  const [toasts, setToasts] = useState<IslandToast[]>([]);

  const enterTimerRef = useRef<number | null>(null);
  const leaveTimerRef = useRef<number | null>(null);

  // Sync registry updates
  useEffect(() => {
    const sync = () => {
      const enabled = pluginRegistry.getEnabled();
      setPlugins(enabled);
      setActivePluginIdState((prev) => {
        if (prev && enabled.some((p) => p.id === prev)) return prev;
        return enabled[0]?.id ?? '';
      });
    };
    sync();
    return pluginRegistry.subscribe(sync);
  }, []);

  // Load saved framework preferences
  useEffect(() => {
    let mounted = true;
    desktopBridge.readConfig(CONFIG_KEY).then((raw) => {
      if (!mounted || !raw || typeof raw !== 'object') return;
      const prefs = raw as Partial<FrameworkPreferences>;
      if (prefs.glassTheme === 'obsidian' || prefs.glassTheme === 'crystal' || prefs.glassTheme === 'aurora') {
        setGlassThemeState(prefs.glassTheme);
      }
      if (prefs.activePluginId && pluginRegistry.getById(prefs.activePluginId)) {
        setActivePluginIdState(prefs.activePluginId);
      }
    });
    return () => {
      mounted = false;
    };
  }, []);

  // Apply theme attribute to document root
  useEffect(() => {
    document.documentElement.setAttribute('data-glass-theme', glassTheme);
  }, [glassTheme]);

  const persistPrefs = useCallback((nextTheme: GlassTheme, nextPluginId: string) => {
    void desktopBridge.writeConfig(CONFIG_KEY, {
      glassTheme: nextTheme,
      activePluginId: nextPluginId,
    });
  }, []);

  const setGlassTheme = useCallback(
    (theme: GlassTheme) => {
      setGlassThemeState(theme);
      persistPrefs(theme, activePluginId);
    },
    [activePluginId, persistPrefs]
  );

  const clearHoverTimers = useCallback(() => {
    if (enterTimerRef.current !== null) {
      window.clearTimeout(enterTimerRef.current);
      enterTimerRef.current = null;
    }
    if (leaveTimerRef.current !== null) {
      window.clearTimeout(leaveTimerRef.current);
      leaveTimerRef.current = null;
    }
  }, []);

  const expand = useCallback(() => {
    clearHoverTimers();
    setContextMenu(null);
    setActivePopover(null);
    setMode('expanded');
  }, [clearHoverTimers]);

  const collapse = useCallback(() => {
    clearHoverTimers();
    setConfirmDialog(null);
    setContextMenu(null);
    setActivePopover(null);
    setActiveSheet(null);
    setDetailStack([]);
    setMode('compact');
  }, [clearHoverTimers]);

  const togglePin = useCallback(() => {
    setIsPinned((prev) => !prev);
  }, []);

  const setActivePlugin = useCallback(
    (pluginId: string) => {
      if (!pluginRegistry.getById(pluginId)) return;
      setActivePluginIdState(pluginId);
      setDetailStack([]);
      setActivePopover(null);
      setContextMenu(null);
      persistPrefs(glassTheme, pluginId);
    },
    [glassTheme, persistPrefs]
  );

  const cyclePlugin = useCallback(
    (delta: 1 | -1) => {
      if (plugins.length <= 1) return;
      const idx = plugins.findIndex((p) => p.id === activePluginId);
      const nextIdx = (idx + delta + plugins.length) % plugins.length;
      setActivePlugin(plugins[nextIdx].id);
    },
    [plugins, activePluginId, setActivePlugin]
  );

  const pushDetail = useCallback((route: IslandDetailRoute) => {
    setActivePopover(null);
    setContextMenu(null);
    setNavDirection(1);
    setMode('expanded');
    setDetailStack((prev) => [...prev, route]);
  }, []);

  const popDetail = useCallback(() => {
    setActivePopover(null);
    setContextMenu(null);
    setNavDirection(-1);
    setDetailStack((prev) => prev.slice(0, -1));
  }, []);

  const clearDetails = useCallback(() => {
    setNavDirection(-1);
    setDetailStack([]);
  }, []);

  const openSheet = useCallback((sheet: IslandSheet) => {
    setContextMenu(null);
    setActivePopover(null);
    setMode('expanded');
    setActiveSheet(sheet);
  }, []);

  const closeSheet = useCallback(() => {
    setActiveSheet(null);
  }, []);

  const openPopover = useCallback((popover: IslandPopover) => {
    setContextMenu(null);
    setActivePopover((prev) => (prev?.id === popover.id ? null : popover));
  }, []);

  const closePopover = useCallback(() => {
    setActivePopover(null);
  }, []);

  const openContextMenu = useCallback((menu: IslandContextMenu) => {
    clearHoverTimers();
    setActivePopover(null);
    setContextMenu(menu);
  }, [clearHoverTimers]);

  const closeContextMenu = useCallback(() => {
    setContextMenu(null);
  }, []);

  const confirm = useCallback((options: IslandConfirm) => {
    setContextMenu(null);
    setActivePopover(null);
    setConfirmDialog(options);
  }, []);

  const closeConfirm = useCallback(() => {
    setConfirmDialog(null);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const pushToast = useCallback((toast: Omit<IslandToast, 'id'>) => {
    const id = `toast_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const nextToast: IslandToast = { ...toast, id };
    setToasts((prev) => [nextToast, ...prev].slice(0, 3));
    const duration = toast.durationMs ?? 4200;
    if (duration > 0) {
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, duration);
    }
  }, []);

  // Resting top island is now an expanded Quick-Launch Command Bar — stay rock-steady on hover (no jittery width jump!)
  const handlePillPointerEnter = useCallback(() => {
    if (leaveTimerRef.current !== null) {
      window.clearTimeout(leaveTimerRef.current);
      leaveTimerRef.current = null;
    }
  }, []);

  const handlePillPointerLeave = useCallback(() => {
    if (enterTimerRef.current !== null) {
      window.clearTimeout(enterTimerRef.current);
      enterTimerRef.current = null;
    }
  }, []);

  // Strict LIFO Escape Key Dismissal across all layers
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      // Ctrl+K jumps straight into Spotlight Aggregated Search from anywhere inside the island!
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setActivePlugin('spotlight-search');
        expand();
        return;
      }
      if (e.key !== 'Escape') return;
      if (confirmDialog) {
        e.preventDefault();
        setConfirmDialog(null);
      } else if (contextMenu) {
        e.preventDefault();
        setContextMenu(null);
      } else if (activePopover) {
        e.preventDefault();
        setActivePopover(null);
      } else if (activeSheet) {
        e.preventDefault();
        setActiveSheet(null);
      } else if (detailStack.length > 0) {
        e.preventDefault();
        popDetail();
      } else if (mode === 'expanded') {
        e.preventDefault();
        collapse();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [confirmDialog, contextMenu, activePopover, activeSheet, detailStack.length, mode, popDetail, collapse, expand, setActivePlugin]);

  // Outside click handler following intuitive stacking rules
  const handleBackdropClick = useCallback(() => {
    if (confirmDialog) return; // Require explicit choice on destructive confirm
    if (contextMenu) {
      setContextMenu(null);
      return;
    }
    if (activePopover) {
      setActivePopover(null);
      return;
    }
    if (activeSheet) {
      setActiveSheet(null);
      return;
    }
    if (mode === 'expanded' && !isPinned) {
      collapse();
    } else if (mode === 'peek') {
      setMode('compact');
    }
  }, [confirmDialog, contextMenu, activePopover, activeSheet, mode, isPinned, collapse]);

  // Electron tray & global shortcut listeners
  useEffect(() => {
    const unsubTray = desktopBridge.onTrayCommand((cmd) => {
      if (cmd === 'toggle-expand') {
        setMode((curr) => (curr === 'expanded' ? 'compact' : 'expanded'));
      } else if (cmd === 'open-search') {
        setActivePlugin('spotlight-search');
        expand();
      } else if (cmd === 'expand') {
        expand();
      } else if (cmd === 'collapse') {
        collapse();
      } else if (cmd === 'toggle-pin') {
        togglePin();
      }
    });

    const unsubBlur = desktopBridge.onWindowBlur(() => {
      setContextMenu(null);
      setActivePopover(null);
      if (isPinned || confirmDialog) return;

      // Guard against transient external popups/background consoles stealing focus while
      // the user's pointer is STILL actively inside the expanded island!
      const pt = lastPointerRef.current;
      if (pt) {
        const el = document.elementFromPoint(pt.x, pt.y);
        if (el?.closest('[data-island-interactive="true"]')) {
          return;
        }
      }

      desktopBackdropStore.setCursorNearGlass(false);
      setActiveSheet(null);
      setDetailStack([]);
      setMode('compact');
    });

    return () => {
      unsubTray();
      unsubBlur();
    };
  }, [expand, collapse, togglePin, setActivePlugin, isPinned, confirmDialog]);

  // Dynamic click-through hit-testing for Electron transparent desktop overlay
  const overlayOpenRef = useRef(false);
  const lastPointerRef = useRef<{ x: number; y: number } | null>(null);
  const lastIgnoredRef = useRef<boolean | null>(null);

  const applyIgnoreMouse = useCallback((ignore: boolean) => {
    if (!desktopBridge.isElectron) return;
    if (lastIgnoredRef.current !== ignore) {
      lastIgnoredRef.current = ignore;
      desktopBridge.setIgnoreMouseEvents(ignore);
    }
  }, []);

  useEffect(() => {
    if (!desktopBridge.isElectron) return;
    const needFocus = mode === 'expanded' || Boolean(contextMenu || activePopover || confirmDialog);
    if (!needFocus) {
      desktopBridge.setFocusable(false);
      return;
    }
    // Immediate focus for Spotlight Search / Sheet input; defer by 220ms for normal expand so
    // Windows DWM focus activation NEVER stalls frame 1 of the spring expand animation!
    const needsImmediateTyping = activePluginId === 'spotlight-search' || Boolean(activeSheet || confirmDialog);
    if (needsImmediateTyping) {
      desktopBridge.setFocusable(true);
      return;
    }
    const timer = window.setTimeout(() => {
      desktopBridge.setFocusable(true);
    }, 220);
    return () => window.clearTimeout(timer);
  }, [mode, activePluginId, activeSheet, contextMenu, activePopover, confirmDialog]);

  useEffect(() => {
    if (!desktopBridge.isElectron) return;
    const isOverlayOpen = Boolean(contextMenu || activePopover || confirmDialog);
    overlayOpenRef.current = isOverlayOpen;
    if (isOverlayOpen) {
      applyIgnoreMouse(false);
      desktopBackdropStore.setCursorNearGlass(true);
    } else if (lastPointerRef.current) {
      const el = document.elementFromPoint(lastPointerRef.current.x, lastPointerRef.current.y);
      const interactive = Boolean(el?.closest('[data-island-interactive="true"]'));
      applyIgnoreMouse(!interactive);
      if (!interactive) {
        desktopBackdropStore.setCursorNearGlass(false);
      }
    } else {
      applyIgnoreMouse(true);
      desktopBackdropStore.setCursorNearGlass(false);
    }
  }, [contextMenu, activePopover, confirmDialog, applyIgnoreMouse]);

  useEffect(() => {
    if (!desktopBridge.isElectron) return;

    // Start click-through by default until pointer touches an interactive surface
    applyIgnoreMouse(true);

    let rafId: number | null = null;
    let pendingPt: { x: number; y: number } | null = null;

    const flushHitTest = () => {
      rafId = null;
      const pt = pendingPt;
      if (!pt) return;
      lastPointerRef.current = pt;
      if (overlayOpenRef.current) {
        applyIgnoreMouse(false);
        desktopBackdropStore.setCursorNearGlass(true);
        return;
      }
      const el = document.elementFromPoint(pt.x, pt.y);
      let interactive = Boolean(el?.closest('[data-island-interactive="true"]'));
      let nearGlass = interactive;
      // Single DOM pass:
      // 1) 10px forgiving click-through halo prevents border morphing twitch.
      // 2) 36px optical proximity halo locks the live desktop backdrop BEFORE the
      //    approaching mouse pointer enters the glass blur/refraction kernel,
      //    completely eliminating WGC baked-cursor ghost trails!
      const pills = document.querySelectorAll('[data-island-interactive="true"]');
      for (const node of pills) {
        const r = node.getBoundingClientRect();
        if (r.width <= 0 || r.height <= 0) continue;
        if (
          !interactive &&
          pt.x >= r.left - 10 &&
          pt.x <= r.right + 10 &&
          pt.y >= r.top - 8 &&
          pt.y <= r.bottom + 10
        ) {
          interactive = true;
        }
        if (
          !nearGlass &&
          pt.x >= r.left - 36 &&
          pt.x <= r.right + 36 &&
          pt.y >= r.top - 36 &&
          pt.y <= r.bottom + 36
        ) {
          nearGlass = true;
        }
        if (interactive && nearGlass) break;
      }
      desktopBackdropStore.setCursorNearGlass(nearGlass);
      applyIgnoreMouse(!interactive);
    };

    const onPointerMove = (e: PointerEvent) => {
      pendingPt = { x: e.clientX, y: e.clientY };
      if (rafId === null) {
        rafId = window.requestAnimationFrame(flushHitTest);
      }
    };

    const onMouseLeave = () => {
      pendingPt = null;
      lastPointerRef.current = null;
      if (!overlayOpenRef.current) {
        applyIgnoreMouse(true);
        desktopBackdropStore.setCursorNearGlass(false);
      }
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    document.documentElement.addEventListener('mouseleave', onMouseLeave);
    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      window.removeEventListener('pointermove', onPointerMove);
      document.documentElement.removeEventListener('mouseleave', onMouseLeave);
    };
  }, [applyIgnoreMouse]);

  const activePlugin = useMemo(
    () => plugins.find((p) => p.id === activePluginId) ?? plugins[0] ?? null,
    [plugins, activePluginId]
  );

  const pluginCtx = useMemo<IslandPluginContext>(
    () => ({
      mode,
      activePluginId: activePlugin?.id ?? '',
      detailStack,
      currentDetail: detailStack.length > 0 ? detailStack[detailStack.length - 1] : null,
      isPinned,
      glassTheme,
      expand,
      collapse,
      togglePin,
      setGlassTheme,
      pushDetail,
      popDetail,
      clearDetails,
      openSheet,
      closeSheet,
      openPopover,
      closePopover,
      openContextMenu,
      closeContextMenu,
      confirm,
      pushToast,
      setActivePlugin,
    }),
    [
      mode,
      activePlugin?.id,
      detailStack,
      isPinned,
      glassTheme,
      expand,
      collapse,
      togglePin,
      setGlassTheme,
      pushDetail,
      popDetail,
      clearDetails,
      openSheet,
      closeSheet,
      openPopover,
      closePopover,
      openContextMenu,
      closeContextMenu,
      confirm,
      pushToast,
      setActivePlugin,
    ]
  );

  const value = useMemo<IslandInternalState>(
    () => ({
      plugins,
      activePlugin,
      mode,
      detailStack,
      navDirection,
      isPinned,
      glassTheme,
      activeSheet,
      activePopover,
      contextMenu,
      confirmDialog,
      toasts,
      pluginCtx,
      handlePillPointerEnter,
      handlePillPointerLeave,
      cyclePlugin,
      dismissToast,
      closeConfirm,
      handleBackdropClick,
    }),
    [
      plugins,
      activePlugin,
      mode,
      detailStack,
      navDirection,
      isPinned,
      glassTheme,
      activeSheet,
      activePopover,
      contextMenu,
      confirmDialog,
      toasts,
      pluginCtx,
      handlePillPointerEnter,
      handlePillPointerLeave,
      cyclePlugin,
      dismissToast,
      closeConfirm,
      handleBackdropClick,
    ]
  );

  return <IslandContext.Provider value={value}>{children}</IslandContext.Provider>;
};

export function useIsland(): IslandInternalState {
  const ctx = useContext(IslandContext);
  if (!ctx) {
    throw new Error('useIsland must be used within IslandProvider');
  }
  return ctx;
}
