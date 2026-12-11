import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { AlertTriangle, Check, X } from 'lucide-react';
import { useIsland } from '../IslandProvider';
import { SPRING_POPOVER, SPRING_TOAST } from '../motion/springs';
import { LiquidGlassSurface } from './LiquidGlassSurface';

/**
 * Viewport-level stacked overlay layers rendered OUTSIDE the island's overflow:hidden container.
 *
 * Strict Z-Index Stacking Order:
 *  - z-20: Transient Island Toasts (live alerts & quota reset notifications)
 *  - z-40: Popovers & Right-Click Context Menus (resize-aware viewport edge clamping)
 *  - z-50: Destructive Confirmation Dialogs
 */
export const OverlayLayers: React.FC = () => {
  const {
    mode,
    toasts,
    dismissToast,
    activePopover,
    contextMenu,
    confirmDialog,
    closeConfirm,
    pluginCtx,
  } = useIsland();

  // Re-clamp menus immediately when Electron dynamically expands the HWND on right-click
  const [vp, setVp] = useState(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : 940,
    h: typeof window !== 'undefined' ? window.innerHeight : 720,
  }));

  useEffect(() => {
    const onResize = () => setVp({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', onResize, { passive: true });
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const clampMenuPosition = (
    x: number,
    y: number,
    anchor: 'cursor' | 'pill-top' | 'pill-bottom' = 'cursor',
    width = 236,
    height = 280
  ): {
    left: number | string;
    top?: number;
    bottom?: number;
    maxHeight: number;
  } => {
    const pad = 12;
    const effW = Math.max(vp.w, 540);
    const effH = Math.max(vp.h, 360);

    if (anchor === 'pill-top') {
      return {
        left: `calc(50% - ${Math.round(width / 2)}px)`,
        top: 56,
        maxHeight: Math.max(220, Math.max(vp.h, 640) - 72),
      };
    }
    if (anchor === 'pill-bottom') {
      return {
        left: `calc(50% - ${Math.round(width / 2)}px)`,
        bottom: 58,
        maxHeight: Math.max(220, Math.max(vp.h, 640) - 76),
      };
    }

    const maxX = Math.max(pad, effW - width - pad);
    const maxY = Math.max(pad, effH - Math.min(height, effH - 24) - pad);
    return {
      left: Math.min(Math.max(pad, x), maxX),
      top: Math.min(Math.max(pad, y), maxY),
      maxHeight: Math.max(200, effH - 24),
    };
  };

  const clampPopoverPosition = (
    rect: { left: number; top: number; right: number; bottom: number; width: number },
    align: 'left' | 'right' | 'center' = 'right',
    estWidth = 220
  ) => {
    const pad = 12;
    let left = rect.left;
    if (align === 'right') left = rect.right - estWidth;
    if (align === 'center') left = rect.left + rect.width / 2 - estWidth / 2;
    const clampedLeft = Math.min(Math.max(pad, left), Math.max(pad, vp.w - estWidth - pad));
    const top = Math.min(rect.bottom + 8, Math.max(pad, vp.h - 200));
    return { left: clampedLeft, top };
  };

  return (
    <>
      {/* Z-LAYER 20: Transient Island Toasts (shifts cleanly to top-left when Island is expanded) */}
      <div
        style={{
          position: 'fixed',
          top: mode === 'expanded' ? 14 : 58,
          left: mode === 'expanded' ? 16 : '50%',
          transform: mode === 'expanded' ? 'none' : 'translateX(-50%)',
          zIndex: 20,
          display: 'flex',
          flexDirection: 'column',
          alignItems: mode === 'expanded' ? 'flex-start' : 'center',
          gap: 8,
          pointerEvents: 'none',
          width: 'max-content',
          maxWidth: mode === 'expanded' ? 'calc(50vw - 260px)' : '92vw',
          minWidth: 220,
        }}
      >
        <AnimatePresence mode="popLayout">
          {toasts.map((toast) => (
            <motion.div
              key={toast.id}
              layout
              initial={{ opacity: 0, y: -20, scale: 0.82, filter: 'blur(8px)' }}
              animate={{ opacity: 1, y: 0, scale: 1, filter: 'blur(0px)' }}
              exit={{ opacity: 0, y: -14, scale: 0.86, filter: 'blur(6px)' }}
              transition={SPRING_TOAST}
              data-island-interactive="true"
              style={{ pointerEvents: 'auto' }}
            >
              <LiquidGlassSurface
                elevated
                accentColor={toast.accentColor}
                style={{
                  borderRadius: 999,
                  padding: '8px 14px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  cursor: toast.onClick ? 'pointer' : 'default',
                }}
                onClick={() => {
                  toast.onClick?.();
                  dismissToast(toast.id);
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
                  {toast.icon && <span style={{ display: 'flex', flexShrink: 0 }}>{toast.icon}</span>}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
                    <span style={{ fontSize: 12.5, fontWeight: 600, lineHeight: 1.2 }}>
                      {toast.title}
                    </span>
                    {toast.subtitle && (
                      <span style={{ fontSize: 11, color: 'var(--text-secondary)', lineHeight: 1.2 }}>
                        {toast.subtitle}
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    aria-label="关闭通知"
                    className="glass-icon-btn"
                    style={{ width: 22, height: 22, marginLeft: 4 }}
                    onClick={(e) => {
                      e.stopPropagation();
                      dismissToast(toast.id);
                    }}
                  >
                    <X size={12} />
                  </button>
                </div>
              </LiquidGlassSurface>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>

      {/* Z-LAYER 40: Popover & Context Menu Layer (intercepts first outside click cleanly) */}
      <AnimatePresence>
        {(contextMenu || activePopover) && (
          <div
            data-island-interactive="true"
            style={{
              position: 'fixed',
              inset: 0,
              zIndex: 40,
            }}
            onPointerDown={(e) => {
              // Consume outside pointerdown so clicking outside a menu doesn't accidentally activate underlying buttons
              if (e.target === e.currentTarget) {
                e.stopPropagation();
                pluginCtx.closeContextMenu();
                pluginCtx.closePopover();
              }
            }}
            onContextMenu={(e) => {
              e.preventDefault();
              pluginCtx.closeContextMenu();
              pluginCtx.closePopover();
            }}
          >
            {contextMenu && (() => {
              const estH = contextMenu.items.length * 32 + 24;
              const pos = clampMenuPosition(
                contextMenu.x,
                contextMenu.y,
                contextMenu.anchor ?? 'cursor',
                238,
                estH
              );
              return (
                <motion.div
                  key="context-menu"
                  initial={{ opacity: 0, scale: 0.88, y: -8, filter: 'blur(8px)' }}
                  animate={{ opacity: 1, scale: 1, y: 0, filter: 'blur(0px)' }}
                  exit={{ opacity: 0, scale: 0.92, y: -5, filter: 'blur(6px)' }}
                  transition={SPRING_POPOVER}
                  style={{
                    position: 'fixed',
                    left: pos.left,
                    ...(pos.top !== undefined ? { top: pos.top } : {}),
                    ...(pos.bottom !== undefined ? { bottom: pos.bottom } : {}),
                    width: 238,
                    maxHeight: pos.maxHeight,
                    transformOrigin: contextMenu.anchor === 'pill-bottom' ? 'bottom center' : 'top center',
                  }}
                >
                  <LiquidGlassSurface
                    elevated
                    style={{
                      borderRadius: 18,
                      padding: 6,
                      maxHeight: pos.maxHeight,
                      overflow: 'hidden',
                    }}
                  >
                    <div
                      className="glass-scroll"
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 2,
                        maxHeight: pos.maxHeight - 12,
                      }}
                    >
                      {contextMenu.items.map((item) => (
                        <React.Fragment key={item.id}>
                          {item.dividerBefore && (
                            <div
                              style={{
                                height: 1,
                                background: 'var(--divider)',
                                margin: '4px 6px',
                              }}
                            />
                          )}
                          <button
                            type="button"
                            disabled={item.disabled}
                            onClick={() => {
                              pluginCtx.closeContextMenu();
                              item.onSelect();
                            }}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              gap: 8,
                              width: '100%',
                              padding: '7px 10px',
                              borderRadius: 11,
                              border: 'none',
                              background: item.active ? 'var(--accent-pill-bg)' : 'transparent',
                              color: item.danger
                                ? '#f87171'
                                : item.disabled
                                  ? 'var(--text-muted)'
                                  : 'var(--text-primary)',
                              fontSize: 12.5,
                              fontWeight: item.active ? 600 : 500,
                              cursor: item.disabled ? 'not-allowed' : 'pointer',
                              textAlign: 'left',
                              transition: 'background 0.14s ease',
                            }}
                            onMouseEnter={(e) => {
                              if (!item.disabled) {
                                e.currentTarget.style.background = item.danger
                                  ? 'rgba(239, 68, 68, 0.16)'
                                  : 'var(--glass-card-bg-hover)';
                              }
                            }}
                            onMouseLeave={(e) => {
                              e.currentTarget.style.background = item.active
                                ? 'var(--accent-pill-bg)'
                                : 'transparent';
                            }}
                          >
                            <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                              {item.icon && (
                                <span style={{ display: 'flex', opacity: 0.85 }}>{item.icon}</span>
                              )}
                              <span>{item.label}</span>
                            </span>
                            <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                              {item.active && <Check size={13} />}
                              {item.shortcut && (
                                <span
                                  style={{
                                    fontSize: 10.5,
                                    color: 'var(--text-muted)',
                                    fontFamily: 'var(--font-mono)',
                                  }}
                                >
                                  {item.shortcut}
                                </span>
                              )}
                            </span>
                          </button>
                        </React.Fragment>
                      ))}
                    </div>
                  </LiquidGlassSurface>
                </motion.div>
              );
            })()}

            {activePopover && (() => {
              const pos = clampPopoverPosition(activePopover.anchorRect, activePopover.align);
              return (
                <motion.div
                  key={activePopover.id}
                  initial={{ opacity: 0, scale: 0.88, y: -8, filter: 'blur(7px)' }}
                  animate={{ opacity: 1, scale: 1, y: 0, filter: 'blur(0px)' }}
                  exit={{ opacity: 0, scale: 0.92, y: -4, filter: 'blur(5px)' }}
                  transition={SPRING_POPOVER}
                  style={{
                    position: 'fixed',
                    left: pos.left,
                    top: pos.top,
                    transformOrigin: 'top center',
                  }}
                >
                  <LiquidGlassSurface
                    elevated
                    style={{
                      borderRadius: 18,
                      padding: 10,
                      minWidth: 210,
                    }}
                  >
                    {activePopover.render(pluginCtx.closePopover)}
                  </LiquidGlassSurface>
                </motion.div>
              );
            })()}
          </div>
        )}
      </AnimatePresence>

      {/* Z-LAYER 50: Confirmation Dialog */}
      <AnimatePresence>
        {confirmDialog && (
          <motion.div
            data-island-interactive="true"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            style={{
              position: 'fixed',
              inset: 0,
              zIndex: 50,
              background: 'var(--scrim)',
              backdropFilter: 'blur(6px)',
              display: 'flex',
              alignItems: 'flex-start',
              justifyContent: 'center',
              paddingTop: 110,
            }}
            onClick={(e) => {
              if (e.target === e.currentTarget) closeConfirm();
            }}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.86, y: -12, filter: 'blur(8px)' }}
              animate={{ opacity: 1, scale: 1, y: 0, filter: 'blur(0px)' }}
              exit={{ opacity: 0, scale: 0.9, y: -8, filter: 'blur(6px)' }}
              transition={SPRING_POPOVER}
              style={{ width: 320, maxWidth: '90vw' }}
            >
              <LiquidGlassSurface elevated style={{ borderRadius: 24, padding: 18 }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <div
                      style={{
                        width: 34,
                        height: 34,
                        borderRadius: 12,
                        background: confirmDialog.danger
                          ? 'rgba(239, 68, 68, 0.18)'
                          : 'rgba(59, 130, 246, 0.18)',
                        color: confirmDialog.danger ? '#f87171' : '#60a5fa',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                      }}
                    >
                      <AlertTriangle size={18} />
                    </div>
                    <div style={{ fontSize: 14, fontWeight: 600 }}>{confirmDialog.title}</div>
                  </div>
                  <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                    {confirmDialog.message}
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 4 }}>
                    <button type="button" className="glass-pill-btn" onClick={closeConfirm}>
                      {confirmDialog.cancelLabel ?? '取消'}
                    </button>
                    <button
                      type="button"
                      className={`glass-pill-btn ${confirmDialog.danger ? 'glass-pill-btn-danger' : 'glass-pill-btn-primary'}`}
                      onClick={() => {
                        const action = confirmDialog.onConfirm;
                        closeConfirm();
                        action();
                      }}
                    >
                      {confirmDialog.confirmLabel ?? '确认'}
                    </button>
                  </div>
                </div>
              </LiquidGlassSurface>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
};
