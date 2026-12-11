import React, { useEffect, useState } from 'react';
import { Pause, Play, RotateCcw, Timer } from 'lucide-react';
import type { IslandPlugin } from '../../framework/types';
import { QuotaRing } from '../ai-quota/components/QuotaRing';

/**
 * Lightweight built-in demo plugin proving the extensibility of Liquid Island's
 * plugin framework. Users can switch between "AI 额度" and "专注计时" via tabs
 * or by scrolling the mouse wheel on the collapsed pill.
 */
class FocusTimerStore {
  durationSec = 25 * 60;
  remainingSec = 25 * 60;
  running = false;
  private timer: number | null = null;
  private listeners = new Set<() => void>();

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  }

  private emit() {
    for (const l of this.listeners) l();
  }

  toggle() {
    this.running = !this.running;
    if (this.running && this.timer === null) {
      this.timer = window.setInterval(() => {
        if (!this.running) return;
        this.remainingSec = Math.max(0, this.remainingSec - 1);
        if (this.remainingSec === 0) {
          this.running = false;
        }
        this.emit();
      }, 1000);
    }
    this.emit();
  }

  setPreset(minutes: number) {
    this.running = false;
    this.durationSec = minutes * 60;
    this.remainingSec = minutes * 60;
    this.emit();
  }

  reset() {
    this.running = false;
    this.remainingSec = this.durationSec;
    this.emit();
  }
}

const focusStore = new FocusTimerStore();

function useFocusTimer() {
  const [, setTick] = useState(0);
  useEffect(() => focusStore.subscribe(() => setTick((t) => t + 1)), []);
  return focusStore;
}

function formatMMSS(sec: number) {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

const FocusCompact: React.FC = () => {
  const s = useFocusTimer();
  const pct = s.durationSec > 0 ? Math.round((s.remainingSec / s.durationSec) * 100) : 0;
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
      <span style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 12.5, fontWeight: 600 }}>
        <Timer size={14} color="#a78bfa" />
        <span>{s.running ? '专注中' : '专注计时'}</span>
      </span>
      <span style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
        <QuotaRing percent={pct} color="#a78bfa" size={19} strokeWidth={2.5} />
        <span className="tabular-nums" style={{ fontSize: 12.5, fontWeight: 700, fontFamily: 'var(--font-mono)' }}>
          {formatMMSS(s.remainingSec)}
        </span>
      </span>
    </div>
  );
};

const FocusPeek: React.FC = () => {
  const s = useFocusTimer();
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <Timer size={15} color="#a78bfa" />
        <span style={{ fontSize: 12.5, fontWeight: 600 }}>框架扩展插件示例 · 番茄专注</span>
      </div>
      <span className="tabular-nums" style={{ fontSize: 13, fontWeight: 700, color: '#a78bfa' }}>
        {formatMMSS(s.remainingSec)}
      </span>
    </div>
  );
};

const FocusExpanded: React.FC = () => {
  const s = useFocusTimer();
  const pct = s.durationSec > 0 ? Math.round((s.remainingSec / s.durationSec) * 100) : 0;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div
        className="glass-subcard"
        style={{
          padding: '18px 16px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 14,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <QuotaRing percent={pct} color="#a78bfa" size={62} strokeWidth={4.5} label={`${pct}%`} />
          <div>
            <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
              {s.running ? '正在专注 · 滚轮可随时切回 AI 额度' : '示例扩展插件（支持热插拔扩展）'}
            </div>
            <div
              className="tabular-nums"
              style={{ fontSize: 30, fontWeight: 700, fontFamily: 'var(--font-mono)', letterSpacing: '-0.02em' }}
            >
              {formatMMSS(s.remainingSec)}
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', gap: 6 }}>
          <button
            type="button"
            className="glass-pill-btn glass-pill-btn-primary"
            style={{ height: 34, padding: '0 14px' }}
            onClick={() => s.toggle()}
          >
            {s.running ? <Pause size={14} /> : <Play size={14} />}
            <span>{s.running ? '暂停' : '开始'}</span>
          </button>
          <button
            type="button"
            className="glass-icon-btn"
            style={{ width: 34, height: 34 }}
            title="重置"
            onClick={() => s.reset()}
          >
            <RotateCcw size={14} />
          </button>
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <span style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>快速时长预设</span>
        <div style={{ display: 'flex', gap: 6 }}>
          {[15, 25, 45, 60].map((min) => (
            <button
              key={min}
              type="button"
              className={`glass-pill-btn ${s.durationSec === min * 60 ? 'glass-pill-btn-primary' : ''}`}
              onClick={() => s.setPreset(min)}
            >
              {min} 分钟
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};

export const focusTimerPlugin: IslandPlugin = {
  id: 'focus-timer',
  name: '专注计时器',
  shortName: '专注',
  description: '框架扩展示例插件，展示如何通过 IslandPlugin 接口快速接入新功能',
  version: '1.0.0',
  accentColor: '#a78bfa',
  compactWidth: 214,
  peekWidth: 320,
  expandedWidth: 456,
  icon: ({ size = 15, className }) => <Timer size={size} className={className} />,
  renderCompact: () => <FocusCompact />,
  renderPeek: () => <FocusPeek />,
  renderExpanded: () => <FocusExpanded />,
  getBadgeDot: () => (focusStore.running ? { color: '#a78bfa', pulse: true } : null),
};
