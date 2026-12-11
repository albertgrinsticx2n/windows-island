import React, { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { desktopBridge } from '../bridge/desktopBridge';
import { useDesktopOpticalBackdrop } from '../optical/desktopBackdropStore';
import { getSnellLensMap } from '../optical/snellLens';

interface LiquidGlassSurfaceProps extends React.HTMLAttributes<HTMLDivElement> {
  elevated?: boolean;
  accentColor?: string;
  enableCaustic?: boolean;
  /** Enables real Snell's Law curved-lens refraction + 3-channel chromatic dispersion */
  enableRefraction?: boolean;
  /** Optional key that triggers an Apple-style liquid specular sweep shimmer on morph */
  morphKey?: string | number;
  children: React.ReactNode;
}

/**
 * Authentic Apple Liquid Glass (iOS 26 / macOS Tahoe) optical container.
 *
 * Zero-jank animation architecture:
 * - Wallpaper optical plate aligns directly via DOM style inside ResizeObserver
 *   (ZERO React setState calls during 60/120fps Framer Motion springs!).
 * - Snell's Law SVG displacement map initializes immediately on mount and only
 *   re-buckets 180ms AFTER resize settles, preventing mid-morph SVG filter stalls.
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
      onPointerMove,
      onPointerLeave,
      ...rest
    },
    ref
  ) => {
    const reactId = useId().replace(/[^a-zA-Z0-9_-]/g, '');
    const filterId = `lg-snell-${reactId}`;

    const innerRef = useRef<HTMLDivElement | null>(null);
    const plateRef = useRef<HTMLDivElement | null>(null);
    const optical = useDesktopOpticalBackdrop();
    const opticalRef = useRef(optical);
    opticalRef.current = optical;

    // Debounced settled geometry for Snell's Law displacement map (never churns mid-spring!)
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

    const syncPlateAlignment = useCallback(() => {
      const node = innerRef.current;
      const plate = plateRef.current;
      if (!node || !plate) return;
      const rect = node.getBoundingClientRect();
      const opt = opticalRef.current;
      const bgOffsetX = -(opt.winX - opt.screenX + Math.round(rect.left) - 8);
      const bgOffsetY = -(opt.winY - opt.screenY + Math.round(rect.top) - 8);
      plate.style.backgroundPosition = `${bgOffsetX}px ${bgOffsetY}px`;
    }, []);

    // Keep wallpaper plate aligned without React re-renders, and debounce lens re-bucketing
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
        syncPlateAlignment();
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
      window.addEventListener('resize', syncPlateAlignment, { passive: true });
      return () => {
        if (raf !== null) window.cancelAnimationFrame(raf);
        if (settleTimer !== null) window.clearTimeout(settleTimer);
        ro.disconnect();
        window.removeEventListener('resize', syncPlateAlignment);
      };
    }, [enableRefraction, syncPlateAlignment]);

    // Also re-align optical plate immediately whenever Electron window moves or loads wallpaper
    useLayoutEffect(() => {
      syncPlateAlignment();
    }, [
      optical.wallpaperUrl,
      optical.winX,
      optical.winY,
      optical.winWidth,
      optical.winHeight,
      syncPlateAlignment,
    ]);

    // Cached Snell's Law rounded-capsule optical lens displacement map
    const lensMap = useMemo(() => {
      if (!enableRefraction) return null;
      const bevel = lensGeom.h <= 64 ? Math.min(16, lensGeom.r) : Math.min(24, lensGeom.r);
      return getSnellLensMap(lensGeom.w, lensGeom.h, lensGeom.r, bevel);
    }, [enableRefraction, lensGeom.w, lensGeom.h, lensGeom.r]);

    const handlePointerMove = useCallback(
      (e: React.PointerEvent<HTMLDivElement>) => {
        if (enableCaustic && innerRef.current) {
          const rect = innerRef.current.getBoundingClientRect();
          const x = e.clientX - rect.left;
          const y = e.clientY - rect.top;
          const deg = Math.round(
            (Math.atan2(y - rect.height / 2, x - rect.width / 2) * 180) / Math.PI + 90
          );
          innerRef.current.style.setProperty('--lx', `${Math.round(x)}px`);
          innerRef.current.style.setProperty('--ly', `${Math.round(y)}px`);
          innerRef.current.style.setProperty('--rim-angle', `${deg}deg`);
          innerRef.current.style.setProperty('--caustic-opacity', '1');
        }
        onPointerMove?.(e);
      },
      [enableCaustic, onPointerMove]
    );

    const handlePointerLeave = useCallback(
      (e: React.PointerEvent<HTMLDivElement>) => {
        if (enableCaustic && innerRef.current) {
          innerRef.current.style.setProperty('--caustic-opacity', '0');
          innerRef.current.style.setProperty('--rim-angle', '148deg');
        }
        onPointerLeave?.(e);
      },
      [enableCaustic, onPointerLeave]
    );

    const useElectronOpticalBackdrop =
      enableRefraction && desktopBridge.isElectron && Boolean(optical.wallpaperUrl);

    const scaleR = lensMap ? Number((lensMap.scale * 0.84).toFixed(1)) : 16;
    const scaleG = lensMap ? lensMap.scale : 19;
    const scaleB = lensMap ? Number((lensMap.scale * 1.18).toFixed(1)) : 22.5;
    const blurStd = elevated ? 6.2 : lensGeom.h <= 64 ? 3.5 : 5.2;

    return (
      <div
        ref={setRefs}
        className={`liquid-glass ${elevated ? 'liquid-glass-elevated' : ''} ${
          enableRefraction && !desktopBridge.isElectron && lensMap ? 'liquid-glass-dom-refract' : ''
        } ${className}`}
        style={{
          ...style,
          ...(accentColor ? ({ '--island-accent': accentColor } as React.CSSProperties) : {}),
          ...(enableRefraction && !desktopBridge.isElectron && lensMap
            ? ({ '--lg-filter-url': `url(#${filterId})` } as React.CSSProperties)
            : {}),
        }}
        onPointerMove={handlePointerMove}
        onPointerLeave={handlePointerLeave}
        {...rest}
      >
        {/* GPU SVG Optical Refraction + 3-Channel RGB Chromatic Dispersion Filter */}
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
                x="-6%"
                y="-6%"
                width="112%"
                height="112%"
                colorInterpolationFilters="sRGB"
              >
                <feGaussianBlur in="SourceGraphic" stdDeviation={blurStd} result="frosted" />
                <feColorMatrix
                  in="frosted"
                  type="saturate"
                  values={elevated ? '1.78' : '1.68'}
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

        {/* Layer 0: Real Screen-Aligned Desktop Optical Backdrop through Snell's Law Lens */}
        {useElectronOpticalBackdrop && (
          <div className="liquid-glass-optical-clip" aria-hidden="true">
            <div
              ref={plateRef}
              className="liquid-glass-optical-plate"
              style={{
                backgroundImage: `url(${optical.wallpaperUrl})`,
                backgroundSize: `${optical.screenWidth}px ${optical.screenHeight}px`,
                filter: lensMap ? `url(#${filterId})` : `blur(${blurStd}px) saturate(175%)`,
              }}
            />
          </div>
        )}

        {/* Layer 1: Subtle Prism / Accent Aura + Curved Liquid Glass Body Tint */}
        <div className="liquid-glass-tint" aria-hidden="true" />
        <div className="liquid-glass-aura" aria-hidden="true" />

        {/* Layer 2: Physical Curved Glass Bevel Meniscus & Prismatic Edge Specular */}
        <div className="liquid-glass-meniscus" aria-hidden="true" />
        <div className="liquid-glass-bevel-ring" aria-hidden="true" />

        {/* Layer 3: Interactive Pointer-Tracked Caustic Light & Morph Shimmer Wave */}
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
