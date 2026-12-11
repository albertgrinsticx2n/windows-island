import React, { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { desktopBridge } from '../bridge/desktopBridge';
import { desktopBackdropStore, useDesktopOpticalBackdrop } from '../optical/desktopBackdropStore';
import { getSnellLensMap } from '../optical/snellLens';

interface LiquidGlassSurfaceProps extends React.HTMLAttributes<HTMLDivElement> {
  elevated?: boolean;
  accentColor?: string;
  enableCaustic?: boolean;
  /** Enables real-time Snell's Law curved-lens refraction + subtle optical dispersion */
  enableRefraction?: boolean;
  /** Optional key that triggers an Apple-style specular sweep shimmer on morph */
  morphKey?: string | number;
  children: React.ReactNode;
}

/**
 * Pure Colorless Real-Time Apple Liquid Glass Surface.
 *
 * Real-time GPU pipeline:
 * 1. Clips a pill-sized lens viewport (`pillW + 12 x pillH + 12`) containing the
 *    exact 1:1 screen-aligned live `<video>` stream of whatever is genuinely behind
 *    the glass on the Windows desktop (dark editors, bright webpages, videos, wallpaper).
 * 2. Applies GPU optical blur + mathematically exact Snell's Law rounded-bevel
 *    displacement & subtle 3-channel RGB glass dispersion ONLY across the pill's
 *    pixels (never full-screen!) with ZERO React re-renders during spring animations.
 * 3. Renders pure colorless achromatic specular Fresnel rims & physical glass thickness.
 */
export const LiquidGlassSurface = React.forwardRef<HTMLDivElement, LiquidGlassSurfaceProps>(
  (
    {
      elevated = false,
      accentColor,
      enableCaustic = true,
      enableRefraction = true,
      morphKey,
      className = '',
      style,
      children,
      onPointerEnter,
      onPointerMove,
      onPointerLeave,
      ...rest
    },
    ref
  ) => {
    const reactId = useId().replace(/[^a-zA-Z0-9_-]/g, '');
    const filterId = `lg-snell-${reactId}`;

    const innerRef = useRef<HTMLDivElement | null>(null);
    const mediaRef = useRef<HTMLVideoElement | null>(null);
    const frozenImgRef = useRef<HTMLImageElement | null>(null);
    const optical = useDesktopOpticalBackdrop();
    const opticalRef = useRef(optical);
    opticalRef.current = optical;

    const [lensGeom, setLensGeom] = useState({ w: 380, h: 36, r: 19 });
    const initializedLensRef = useRef(false);

    const [shimmerTick, setShimmerTick] = useState(0);
    const prevMorphKeyRef = useRef(morphKey);

    useEffect(() => {
      if (morphKey !== undefined && morphKey !== prevMorphKeyRef.current) {
        prevMorphKeyRef.current = morphKey;
        setShimmerTick((t) => t + 1);
      }
    }, [morphKey]);

    // Bind live GPU MediaStream directly to <video> and register for synchronous cursor-clean hold
    useEffect(() => {
      const video = mediaRef.current;
      if (!video) return;
      if (optical.mode === 'live' && optical.liveStream) {
        if (video.srcObject !== optical.liveStream) {
          video.srcObject = optical.liveStream;
        }
        return desktopBackdropStore.registerVideoElement(video);
      } else {
        video.srcObject = null;
      }
    }, [optical.mode, optical.liveStream]);

    const setRefs = useCallback(
      (node: HTMLDivElement | null) => {
        innerRef.current = node;
        if (typeof ref === 'function') {
          ref(node);
        } else if (ref) {
          ref.current = node;
        }
      },
      [ref]
    );

    // Zero-React-render 1:1 GPU screen coordinate alignment of the live video/frozen frame
    const syncMediaAlignment = useCallback(() => {
      const node = innerRef.current;
      const target = mediaRef.current || frozenImgRef.current;
      if (!node || !target) return;
      const rect = node.getBoundingClientRect();
      const opt = opticalRef.current;
      // +6px compensates for `.liquid-glass-optical-lens { inset: -6px }` bleed margin
      const offsetX = -(opt.winX - opt.screenX + Math.round(rect.left) - 6);
      const offsetY = -(opt.winY - opt.screenY + Math.round(rect.top) - 6);
      target.style.width = `${opt.screenWidth}px`;
      target.style.height = `${opt.screenHeight}px`;
      target.style.transform = `translate3d(${offsetX}px, ${offsetY}px, 0)`;
    }, []);

    useLayoutEffect(() => {
      if (!enableRefraction) return;
      const node = innerRef.current;
      if (!node) return;

      let raf: number | null = null;
      let settleTimer: number | null = null;

      const commitLensGeom = () => {
        const rect = node.getBoundingClientRect();
        if (rect.width < 12 || rect.height < 12) return;
        const computed = window.getComputedStyle(node);
        const parsedR = parseFloat(computed.borderTopLeftRadius) || 20;
        const next = {
          w: Math.round(rect.width),
          h: Math.round(rect.height),
          r: Math.min(Math.round(Math.min(rect.width, rect.height) / 2), Math.round(parsedR)),
        };
        setLensGeom((prev) =>
          Math.abs(prev.w - next.w) < 28 &&
          Math.abs(prev.h - next.h) < 28 &&
          Math.abs(prev.r - next.r) < 5
            ? prev
            : next
        );
      };

      const onFrame = () => {
        raf = null;
        syncMediaAlignment();
        if (!initializedLensRef.current) {
          initializedLensRef.current = true;
          commitLensGeom();
          return;
        }
        if (settleTimer !== null) window.clearTimeout(settleTimer);
        settleTimer = window.setTimeout(() => {
          settleTimer = null;
          commitLensGeom();
        }, 180);
      };

      onFrame();
      const ro = new ResizeObserver(() => {
        if (raf === null) raf = window.requestAnimationFrame(onFrame);
      });
      ro.observe(node);
      window.addEventListener('resize', syncMediaAlignment, { passive: true });
      return () => {
        if (raf !== null) window.cancelAnimationFrame(raf);
        if (settleTimer !== null) window.clearTimeout(settleTimer);
        ro.disconnect();
        window.removeEventListener('resize', syncMediaAlignment);
      };
    }, [enableRefraction, syncMediaAlignment]);

    useLayoutEffect(() => {
      syncMediaAlignment();
    }, [
      optical.mode,
      optical.liveStream,
      optical.frozenFrameUrl,
      optical.winX,
      optical.winY,
      optical.winWidth,
      optical.winHeight,
      optical.screenWidth,
      optical.screenHeight,
      syncMediaAlignment,
    ]);

    const lensMap = useMemo(() => {
      if (!enableRefraction) return null;
      const bevel = lensGeom.h <= 64 ? Math.min(16, lensGeom.r) : Math.min(24, lensGeom.r);
      return getSnellLensMap(lensGeom.w, lensGeom.h, lensGeom.r, bevel);
    }, [enableRefraction, lensGeom.w, lensGeom.h, lensGeom.r]);

    const causticRafRef = useRef<number | null>(null);
    const pendingCausticRef = useRef<{ clientX: number; clientY: number } | null>(null);

    useEffect(() => {
      return () => {
        if (causticRafRef.current !== null) {
          window.cancelAnimationFrame(causticRafRef.current);
          causticRafRef.current = null;
        }
      };
    }, []);

    const handlePointerEnter = useCallback(
      (e: React.PointerEvent<HTMLDivElement>) => {
        if (desktopBridge.isElectron) {
          // Synchronous freeze fallback if pointer enters the glass directly in one fast jump
          desktopBackdropStore.setCursorNearGlass(true);
        }
        onPointerEnter?.(e);
      },
      [onPointerEnter]
    );

    const handlePointerMove = useCallback(
      (e: React.PointerEvent<HTMLDivElement>) => {
        if (enableCaustic && innerRef.current) {
          pendingCausticRef.current = { clientX: e.clientX, clientY: e.clientY };
          if (causticRafRef.current === null) {
            causticRafRef.current = window.requestAnimationFrame(() => {
              causticRafRef.current = null;
              const node = innerRef.current;
              const pt = pendingCausticRef.current;
              if (!node || !pt) return;
              const rect = node.getBoundingClientRect();
              const x = pt.clientX - rect.left;
              const y = pt.clientY - rect.top;
              const deg = Math.round(
                (Math.atan2(y - rect.height / 2, x - rect.width / 2) * 180) / Math.PI + 90
              );
              node.style.setProperty('--lx', `${Math.round(x)}px`);
              node.style.setProperty('--ly', `${Math.round(y)}px`);
              node.style.setProperty('--rim-angle', `${deg}deg`);
              node.style.setProperty('--caustic-opacity', '1');
            });
          }
        }
        onPointerMove?.(e);
      },
      [enableCaustic, onPointerMove]
    );

    const handlePointerLeave = useCallback(
      (e: React.PointerEvent<HTMLDivElement>) => {
        if (causticRafRef.current !== null) {
          window.cancelAnimationFrame(causticRafRef.current);
          causticRafRef.current = null;
        }
        pendingCausticRef.current = null;
        if (enableCaustic && innerRef.current) {
          innerRef.current.style.setProperty('--caustic-opacity', '0');
          innerRef.current.style.setProperty('--rim-angle', '145deg');
        }
        onPointerLeave?.(e);
      },
      [enableCaustic, onPointerLeave]
    );

    const hasLiveOptical =
      enableRefraction &&
      desktopBridge.isElectron &&
      ((optical.mode === 'live' && Boolean(optical.liveStream)) ||
        (optical.mode === 'frozen' && Boolean(optical.frozenFrameUrl)));

    const scaleR = lensMap ? Number((lensMap.scale * 0.85).toFixed(1)) : 16;
    const scaleG = lensMap ? lensMap.scale : 19;
    const scaleB = lensMap ? Number((lensMap.scale * 1.16).toFixed(1)) : 22;
    // Silky Apple glass frost: melts underlying text into clean optical bokeh while preserving edge lensing
    const blurStd = elevated ? 9.5 : lensGeom.h <= 64 ? 5.8 : 8.2;

    return (
      <div
        ref={setRefs}
        className={`liquid-glass ${elevated ? 'liquid-glass-elevated' : ''} ${
          hasLiveOptical ? 'liquid-glass-has-live-optics' : ''
        } ${
          enableRefraction && !desktopBridge.isElectron && lensMap ? 'liquid-glass-dom-refract' : ''
        } ${className}`}
        style={{
          ...style,
          ...(accentColor ? ({ '--island-accent': accentColor } as React.CSSProperties) : {}),
          ...(enableRefraction && !desktopBridge.isElectron && lensMap
            ? ({ '--lg-filter-url': `url(#${filterId})` } as React.CSSProperties)
            : {}),
        }}
        onPointerEnter={handlePointerEnter}
        onPointerMove={handlePointerMove}
        onPointerLeave={handlePointerLeave}
        {...rest}
      >
        {/* GPU SVG Snell's Law Curved-Bevel Refraction + Subtle 3-Channel Glass Dispersion */}
        {enableRefraction && lensMap && (
          <svg
            width={0}
            height={0}
            aria-hidden="true"
            style={{ position: 'absolute', width: 0, height: 0, pointerEvents: 'none' }}
          >
            <defs>
              <filter
                id={filterId}
                x="-4%"
                y="-4%"
                width="108%"
                height="108%"
                colorInterpolationFilters="sRGB"
              >
                <feGaussianBlur in="SourceGraphic" stdDeviation={blurStd} result="frosted" />
                <feColorMatrix
                  in="frosted"
                  type="saturate"
                  values="1.28"
                  result="vivid"
                />
                <feImage
                  href={lensMap.dataUrl}
                  x="0%"
                  y="0%"
                  width="100%"
                  height="100%"
                  preserveAspectRatio="none"
                  result="dispMap"
                />
                <feDisplacementMap
                  in="vivid"
                  in2="dispMap"
                  scale={scaleR}
                  xChannelSelector="R"
                  yChannelSelector="G"
                  result="dispR"
                />
                <feColorMatrix
                  in="dispR"
                  type="matrix"
                  values="1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0"
                  result="chanR"
                />
                <feDisplacementMap
                  in="vivid"
                  in2="dispMap"
                  scale={scaleG}
                  xChannelSelector="R"
                  yChannelSelector="G"
                  result="dispG"
                />
                <feColorMatrix
                  in="dispG"
                  type="matrix"
                  values="0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0"
                  result="chanG"
                />
                <feDisplacementMap
                  in="vivid"
                  in2="dispMap"
                  scale={scaleB}
                  xChannelSelector="R"
                  yChannelSelector="G"
                  result="dispB"
                />
                <feColorMatrix
                  in="dispB"
                  type="matrix"
                  values="0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0"
                  result="chanB"
                />
                <feBlend in="chanR" in2="chanG" mode="screen" result="rg" />
                <feBlend in="rg" in2="chanB" mode="screen" />
              </filter>
            </defs>
          </svg>
        )}

        {/* Layer 0: 100% Real-Time Live Desktop Texture Clipped & Refracted Inside the Pill */}
        {hasLiveOptical && (
          <div className="liquid-glass-optical-clip" aria-hidden="true">
            <div
              className="liquid-glass-optical-lens"
              style={{
                filter: lensMap ? `url(#${filterId})` : `blur(${blurStd}px) saturate(128%)`,
              }}
            >
              {optical.mode === 'live' ? (
                <video
                  ref={mediaRef}
                  autoPlay
                  muted
                  playsInline
                  className="liquid-glass-live-media"
                />
              ) : (
                <img
                  ref={frozenImgRef}
                  src={optical.frozenFrameUrl ?? ''}
                  alt=""
                  draggable={false}
                  className="liquid-glass-live-media"
                />
              )}
            </div>
          </div>
        )}

        {/* Layer 1: Pure Neutral Colorless Crystal Body Tint (ZERO blue wash!) */}
        <div className="liquid-glass-tint" aria-hidden="true" />
        <div className="liquid-glass-aura" aria-hidden="true" />

        {/* Layer 2: Physical Curved Glass Meniscus & Pure White Specular Bevel */}
        <div className="liquid-glass-meniscus" aria-hidden="true" />
        <div className="liquid-glass-bevel-ring" aria-hidden="true" />

        {/* Layer 3: Pointer-Tracked White Glass Caustic & Morph Shimmer */}
        {enableCaustic && <div className="liquid-glass-caustic" aria-hidden="true" />}
        {shimmerTick > 0 && (
          <div key={shimmerTick} className="liquid-glass-morph-shimmer" aria-hidden="true" />
        )}

        {/* Layer 4: Foreground Crisp Content */}
        <div style={{ position: 'relative', zIndex: 5, width: '100%', height: '100%' }}>
          {children}
        </div>
      </div>
    );
  }
);

LiquidGlassSurface.displayName = 'LiquidGlassSurface';
