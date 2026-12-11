import React from 'react';
import { motion } from 'framer-motion';
import { SPRING_SNAPPY } from '../../../framework/motion/springs';

interface QuotaRingProps {
  percent: number;
  color: string;
  size?: number;
  strokeWidth?: number;
  label?: string;
}

export const QuotaRing: React.FC<QuotaRingProps> = ({
  percent,
  color,
  size = 24,
  strokeWidth = 2.8,
  label,
}) => {
  const clamped = Math.max(0, Math.min(100, percent));
  const r = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * r;
  const offset = circumference * (1 - clamped / 100);

  return (
    <div
      style={{
        position: 'relative',
        width: size,
        height: size,
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
      }}
    >
      <svg width={size} height={size} style={{ transform: 'rotate(-90deg)' }}>
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="var(--glass-card-border)"
          strokeWidth={strokeWidth}
        />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          initial={false}
          animate={{ strokeDashoffset: offset }}
          transition={SPRING_SNAPPY}
          style={{
            filter: `drop-shadow(0 0 4px ${color}66)`,
          }}
        />
      </svg>
      {label && (
        <span
          className="tabular-nums"
          style={{
            position: 'absolute',
            fontSize: size >= 40 ? 11 : 9,
            fontWeight: 700,
            color: 'var(--text-primary)',
            letterSpacing: '-0.02em',
          }}
        >
          {label}
        </span>
      )}
    </div>
  );
};

interface LiquidProgressBarProps {
  percent: number;
  color: string;
  height?: number;
}

export const LiquidProgressBar: React.FC<LiquidProgressBarProps> = ({
  percent,
  color,
  height = 6,
}) => {
  const clamped = Math.max(0, Math.min(100, percent));
  return (
    <div
      style={{
        width: '100%',
        height,
        borderRadius: 999,
        background: 'var(--glass-card-border)',
        overflow: 'hidden',
        position: 'relative',
      }}
    >
      <motion.div
        initial={false}
        animate={{ width: `${clamped}%` }}
        transition={SPRING_SNAPPY}
        style={{
          height: '100%',
          borderRadius: 999,
          background: `linear-gradient(90deg, ${color}cc, ${color})`,
          boxShadow: `0 0 10px ${color}66`,
          position: 'relative',
        }}
      >
        <div
          style={{
            position: 'absolute',
            top: 0,
            left: 2,
            right: 2,
            height: '45%',
            borderRadius: 999,
            background: 'rgba(255,255,255,0.34)',
          }}
        />
      </motion.div>
    </div>
  );
};
