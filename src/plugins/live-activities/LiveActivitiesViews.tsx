import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Activity,
  CalendarClock,
  Check,
  Clock,
  Cpu,
  Download,
  Pause,
  Pin,
  PinOff,
  Play,
  Plus,
  RotateCcw,
  Sparkles,
  Timer,
  Trash2,
  Truck,
} from 'lucide-react';
import {
  addActivity,
  addMinutes,
  completeActivity,
  removeActivity,
  restartActivity,
  togglePause,
  togglePin,
  useLiveActivities,
  type LiveActivity,
  type LiveActivityKind,
} from '../../framework/LiveActivityBus';
import { SPRING_SNAPPY } from '../../framework/motion/springs';
import type { IslandPluginContext } from '../../framework/types';

type FilterTab = 'all' | 'active' | 'scheduled';

const KIND_META: Record<
  LiveActivityKind,
  { label: string; defaultTitle: string; defaultSub: string; color: string }
> = {
  timer: {
    label: '倒计时',
    defaultTitle: '专注冲刺倒计时',
    defaultSub: '保持心流 · 完成后提醒',
    color: '#a78bfa',
  },
  meeting: {
    label: '会议日程',
    defaultTitle: '设计评审同步会',
    defaultSub: '线上会议室 · 提前 5 分钟准备',
    color: '#38bdf8',
  },
  download: {
    label: '下载追踪',
    defaultTitle: 'LiquidIsland-Update.zip',
    defaultSub: '高速 CDN 镜像同步中',
    color: '#10b981',
  },
  delivery: {
    label: '快递物流',
    defaultTitle: '京东快递 · 派送中',
    defaultSub: '预计今天 18:00 前送达',
    color: '#f59e0b',
  },
  system: {
    label: '系统任务',
    defaultTitle: '项目构建与打包',
    defaultSub: 'Vite + Electron 生产包编译中',
    color: '#60a5fa',
  },
  custom: {
    label: '自定义',
    defaultTitle: '自定义实时活动',
    defaultSub: '实时进度同步追踪',
    color: '#f472b6',
  },
};

const ACCENT_SWATCHES = ['#a78bfa', '#38bdf8', '#10b981', '#f59e0b', '#f472b6', '#fb7185'];

export const ActivityKindIcon: React.FC<{
  kind: LiveActivityKind;
  size?: number;
  color?: string;
}> = ({ kind, size = 14, color }) => {
  switch (kind) {
    case 'meeting':
      return <CalendarClock size={size} color={color} />;
    case 'download':
      return <Download size={size} color={color} />;
    case 'delivery':
      return <Truck size={size} color={color} />;
    case 'timer':
      return <Timer size={size} color={color} />;
    case 'system':
      return <Cpu size={size} color={color} />;
    default:
      return <Sparkles size={size} color={color} />;
  }
};

export const ActivityProgressRing: React.FC<{
  percent: number;
  color: string;
  size?: number;
  strokeWidth?: number;
  paused?: boolean;
}> = ({ percent, color, size = 22, strokeWidth = 2.6, paused = false }) => {
  const clamped = Math.max(0, Math.min(100, percent));
  const r = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * r;
  const dashOffset = circumference - (clamped / 100) * circumference;

  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      style={{
        transform: 'rotate(-90deg)',
        flexShrink: 0,
        opacity: paused ? 0.55 : 1,
        transition: 'opacity 0.2s ease',
      }}
      aria-hidden="true"
    >
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        stroke="var(--glass-card-border)"
        strokeWidth={strokeWidth}
      />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeDasharray={circumference}
        strokeDashoffset={dashOffset}
        style={{
          transition: 'stroke-dashoffset 0.45s cubic-bezier(0.22, 1, 0.36, 1)',
          filter: `drop-shadow(0 0 3px ${color}66)`,
        }}
      />
    </svg>
  );
};

/**
 * COMPACT PILL VIEW (268px x 38px)
 * Primary live activity icon + title + animated progress ring / live countdown + count badge (+N).
 */
export const LiveActivitiesCompactView: React.FC<{ ctx: IslandPluginContext }> = () => {
  const { primaryActivity, activeActivities } = useLiveActivities();

  if (!primaryActivity) {
    return (
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          width: '100%',
          gap: 8,
        }}
      >
        <span style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 12.5, fontWeight: 600 }}>
          <Activity size={14} color="#38bdf8" />
          <span>实时活动</span>
        </span>
        <span
          style={{
            fontSize: 11,
            color: 'var(--text-secondary)',
            padding: '2px 8px',
            borderRadius: 999,
            background: 'var(--glass-card-bg)',
          }}
        >
          全部完成
        </span>
      </div>
    );
  }

  const extraCount = Math.max(0, activeActivities.length - 1);

  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        width: '100%',
        gap: 8,
        minWidth: 0,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0, flex: 1 }}>
        <span
          style={{
            width: 22,
            height: 22,
            borderRadius: 999,
            background: `${primaryActivity.accentColor}26`,
            border: `1px solid ${primaryActivity.accentColor}44`,
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
            position: 'relative',
          }}
        >
          <ActivityKindIcon kind={primaryActivity.kind} size={12} color={primaryActivity.accentColor} />
          {!primaryActivity.paused && (
            <span
              className="pulse-dot"
              style={{
                position: 'absolute',
                top: -1,
                right: -1,
                width: 6,
                height: 6,
                borderRadius: 999,
                background: primaryActivity.accentColor,
              }}
            />
          )}
        </span>
        <span
          style={{
            fontSize: 12,
            fontWeight: 600,
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            color: 'var(--text-primary)',
          }}
        >
          {primaryActivity.title}
        </span>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
        <ActivityProgressRing
          percent={primaryActivity.progress}
          color={primaryActivity.accentColor}
          size={18}
          strokeWidth={2.4}
          paused={primaryActivity.paused}
        />
        <span
          className="tabular-nums"
          style={{
            fontSize: 11.5,
            fontWeight: 700,
            fontFamily: 'var(--font-mono)',
            color: primaryActivity.accentColor,
            whiteSpace: 'nowrap',
          }}
        >
          {primaryActivity.statusText}
        </span>
        {extraCount > 0 && (
          <span
            className="tabular-nums"
            style={{
              fontSize: 10,
              fontWeight: 700,
              padding: '1px 6px',
              borderRadius: 999,
              background: 'var(--accent-pill-bg)',
              border: '1px solid var(--glass-card-border)',
              color: 'var(--text-secondary)',
            }}
          >
            +{extraCount}
          </span>
        )}
      </div>
    </div>
  );
};

/**
 * HOVER PEEK VIEW (400px x 50px)
 * Shows top 2 active live activities side-by-side with live progress & countdown.
 */
export const LiveActivitiesPeekView: React.FC<{ ctx: IslandPluginContext }> = () => {
  const { activeActivities, primaryActivity } = useLiveActivities();

  const topTwo = useMemo(() => {
    const ordered: LiveActivity[] = [];
    if (primaryActivity) ordered.push(primaryActivity);
    for (const act of activeActivities) {
      if (ordered.length >= 2) break;
      if (!ordered.some((o) => o.id === act.id)) {
        ordered.push(act);
      }
    }
    return ordered;
  }, [activeActivities, primaryActivity]);

  if (topTwo.length === 0) {
    return (
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          width: '100%',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Activity size={15} color="#38bdf8" />
          <span style={{ fontSize: 12.5, fontWeight: 600 }}>暂无进行中的实时活动</span>
        </div>
        <span style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>点击展开新建</span>
      </div>
    );
  }

  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: topTwo.length > 1 ? '1fr 1fr' : '1fr',
        gap: 8,
        width: '100%',
        alignItems: 'center',
      }}
    >
      {topTwo.map((act) => (
        <div
          key={act.id}
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 4,
            padding: '5px 8px',
            borderRadius: 12,
            background: 'var(--glass-card-bg)',
            border: '1px solid var(--glass-card-border)',
            minWidth: 0,
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 6,
              minWidth: 0,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 5, minWidth: 0, flex: 1 }}>
              <span style={{ display: 'flex', flexShrink: 0 }}>
                <ActivityKindIcon kind={act.kind} size={12} color={act.accentColor} />
              </span>
              <span
                style={{
                  fontSize: 11.5,
                  fontWeight: 600,
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {act.title}
              </span>
            </div>
            <span
              className="tabular-nums"
              style={{
                fontSize: 10.5,
                fontWeight: 700,
                fontFamily: 'var(--font-mono)',
                color: act.accentColor,
                flexShrink: 0,
              }}
            >
              {act.statusText}
            </span>
          </div>
          <div
            style={{
              height: 3.5,
              borderRadius: 999,
              background: 'rgba(255, 255, 255, 0.1)',
              overflow: 'hidden',
            }}
          >
            <div
              style={{
                width: `${Math.max(4, Math.min(100, act.progress))}%`,
                height: '100%',
                borderRadius: 999,
                background: `linear-gradient(90deg, ${act.accentColor}, ${act.accentColor}cc)`,
                boxShadow: `0 0 8px ${act.accentColor}77`,
                transition: 'width 0.45s cubic-bezier(0.22, 1, 0.36, 1)',
              }}
            />
          </div>
        </div>
      ))}
    </div>
  );
};

/**
 * LAYER 30 SHEET: Creator for custom Live Activities
 */
const CreateLiveActivitySheet: React.FC<{
  ctx: IslandPluginContext;
  onClose: () => void;
}> = ({ ctx, onClose }) => {
  const [kind, setKind] = useState<LiveActivityKind>('timer');
  const [title, setTitle] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [durationMinutes, setDurationMinutes] = useState<number>(15);
  const [totalMb, setTotalMb] = useState<number>(320);
  const [initialProgress, setInitialProgress] = useState<number>(45);
  const [statusText, setStatusText] = useState('派送中');
  const [accentColor, setAccentColor] = useState<string>(KIND_META.timer.color);
  const [pinToSatellite, setPinToSatellite] = useState<boolean>(true);

  const selectableKinds: LiveActivityKind[] = ['timer', 'meeting', 'download', 'delivery', 'custom'];

  const handleSelectKind = (nextKind: LiveActivityKind) => {
    setKind(nextKind);
    setAccentColor(KIND_META[nextKind].color);
    if (nextKind === 'delivery') setStatusText('派送中');
    if (nextKind === 'custom') setStatusText('进行中');
  };

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const meta = KIND_META[kind];
    const created = addActivity({
      kind,
      title: title.trim() || meta.defaultTitle,
      subtitle: subtitle.trim() || meta.defaultSub,
      accentColor,
      durationMinutes: kind === 'timer' || kind === 'meeting' ? durationMinutes : undefined,
      totalMb: kind === 'download' ? totalMb : undefined,
      progress: kind === 'delivery' || kind === 'custom' ? initialProgress : undefined,
      statusText: kind === 'delivery' || kind === 'custom' ? statusText.trim() || '进行中' : undefined,
      pinned: pinToSatellite,
    });

    ctx.pushToast({
      title: `已创建实时活动：${created.title}`,
      subtitle: pinToSatellite ? '已同步置顶至顶部灵动岛卫星胶囊' : '正在实时追踪状态',
      accentColor: created.accentColor,
      icon: <ActivityKindIcon kind={created.kind} size={14} color={created.accentColor} />,
    });
    onClose();
  };

  return (
    <form onSubmit={handleCreate} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {/* Kind Picker */}
      <div>
        <div style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--text-secondary)', marginBottom: 6 }}>
          活动类型
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 6 }}>
          {selectableKinds.map((k) => {
            const active = kind === k;
            const meta = KIND_META[k];
            return (
              <button
                key={k}
                type="button"
                onClick={() => handleSelectKind(k)}
                className="glass-subcard glass-subcard-interactive"
                style={{
                  padding: '8px 4px',
                  borderRadius: 12,
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: 4,
                  color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                  borderColor: active ? `${meta.color}bb` : undefined,
                  background: active ? `${meta.color}22` : undefined,
                }}
              >
                <ActivityKindIcon kind={k} size={15} color={meta.color} />
                <span style={{ fontSize: 10.5, fontWeight: active ? 600 : 500 }}>{meta.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Title & Subtitle */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div>
          <label
            htmlFor="live-act-title"
            style={{ display: 'block', fontSize: 11.5, fontWeight: 600, color: 'var(--text-secondary)', marginBottom: 4 }}
          >
            活动标题
          </label>
          <input
            id="live-act-title"
            type="text"
            className="glass-input"
            placeholder={KIND_META[kind].defaultTitle}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            autoFocus
          />
        </div>
        <div>
          <label
            htmlFor="live-act-sub"
            style={{ display: 'block', fontSize: 11.5, fontWeight: 600, color: 'var(--text-secondary)', marginBottom: 4 }}
          >
            副标题 / 备注
          </label>
          <input
            id="live-act-sub"
            type="text"
            className="glass-input"
            placeholder={KIND_META[kind].defaultSub}
            value={subtitle}
            onChange={(e) => setSubtitle(e.target.value)}
          />
        </div>
      </div>

      {/* Type-specific settings */}
      {(kind === 'timer' || kind === 'meeting') && (
        <div>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              fontSize: 11.5,
              fontWeight: 600,
              color: 'var(--text-secondary)',
              marginBottom: 6,
            }}
          >
            <span>倒计时时长（分钟）</span>
            <span className="tabular-nums" style={{ color: accentColor }}>
              {durationMinutes} 分钟
            </span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            {[5, 15, 25, 45, 60].map((m) => (
              <button
                key={m}
                type="button"
                className={`glass-pill-btn ${durationMinutes === m ? 'glass-pill-btn-primary' : ''}`}
                style={{ height: 26, padding: '0 10px', fontSize: 11 }}
                onClick={() => setDurationMinutes(m)}
              >
                {m}分
              </button>
            ))}
            <input
              type="number"
              min={1}
              max={360}
              className="glass-input tabular-nums"
              style={{ width: 68, height: 26, fontSize: 11.5, padding: '0 8px' }}
              value={durationMinutes}
              onChange={(e) => setDurationMinutes(Math.max(1, Number(e.target.value) || 1))}
            />
          </div>
        </div>
      )}

      {kind === 'download' && (
        <div>
          <label
            htmlFor="live-act-mb"
            style={{ display: 'block', fontSize: 11.5, fontWeight: 600, color: 'var(--text-secondary)', marginBottom: 4 }}
          >
            文件大小（MB，实时模拟高速下载）
          </label>
          <input
            id="live-act-mb"
            type="number"
            min={20}
            max={4096}
            className="glass-input tabular-nums"
            value={totalMb}
            onChange={(e) => setTotalMb(Math.max(20, Number(e.target.value) || 100))}
          />
        </div>
      )}

      {(kind === 'delivery' || kind === 'custom') && (
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
          <div>
            <label
              htmlFor="live-act-status"
              style={{ display: 'block', fontSize: 11.5, fontWeight: 600, color: 'var(--text-secondary)', marginBottom: 4 }}
            >
              右侧状态标签
            </label>
            <input
              id="live-act-status"
              type="text"
              className="glass-input"
              value={statusText}
              onChange={(e) => setStatusText(e.target.value)}
            />
          </div>
          <div>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                fontSize: 11.5,
                fontWeight: 600,
                color: 'var(--text-secondary)',
                marginBottom: 4,
              }}
            >
              <span>当前进度</span>
              <span className="tabular-nums">{initialProgress}%</span>
            </div>
            <input
              type="range"
              min={5}
              max={95}
              value={initialProgress}
              onChange={(e) => setInitialProgress(Number(e.target.value))}
              style={{ width: '100%', accentColor, marginTop: 8 }}
            />
          </div>
        </div>
      )}

      {/* Color & Satellite Pin */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
          paddingTop: 2,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          {ACCENT_SWATCHES.map((c) => (
            <button
              key={c}
              type="button"
              aria-label={`选择主题色 ${c}`}
              onClick={() => setAccentColor(c)}
              style={{
                width: 20,
                height: 20,
                borderRadius: 999,
                background: c,
                border: accentColor === c ? '2px solid #fff' : '1px solid rgba(255,255,255,0.25)',
                boxShadow: accentColor === c ? `0 0 10px ${c}` : 'none',
                cursor: 'pointer',
                padding: 0,
              }}
            />
          ))}
        </div>

        <label
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            fontSize: 11.5,
            color: 'var(--text-secondary)',
            cursor: 'pointer',
          }}
        >
          <input
            type="checkbox"
            checked={pinToSatellite}
            onChange={(e) => setPinToSatellite(e.target.checked)}
            style={{ accentColor }}
          />
          <span>置顶到卫星胶囊</span>
        </label>
      </div>

      {/* Actions */}
      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 4 }}>
        <button type="button" className="glass-pill-btn" onClick={onClose}>
          取消
        </button>
        <button type="submit" className="glass-pill-btn glass-pill-btn-primary">
          <Plus size={13} />
          <span>立即启动活动</span>
        </button>
      </div>
    </form>
  );
};

/**
 * EXPANDED LEVEL-1 VIEW (468px wide)
 * Filter chips + "+ 新建实时活动" button + Interactive Live Activity cards.
 */
export const LiveActivitiesExpandedView: React.FC<{ ctx: IslandPluginContext }> = ({ ctx }) => {
  const { activities, activeActivities, addActivity } = useLiveActivities();
  const [filter, setFilter] = useState<FilterTab>('all');

  const filtered = useMemo(() => {
    if (filter === 'active') return activities.filter((a) => a.active);
    if (filter === 'scheduled') return activities.filter((a) => a.kind === 'timer' || a.kind === 'meeting');
    return activities;
  }, [activities, filter]);

  const openCreatorSheet = () => {
    ctx.openSheet({
      id: 'create-live-activity',
      title: '新建实时活动',
      subtitle: '创建倒计时、会议日程、下载进度或物流追踪并同步至卫星胶囊',
      render: (close) => <CreateLiveActivitySheet ctx={ctx} onClose={close} />,
    });
  };

  const tabs: { id: FilterTab; label: string; count: number }[] = [
    { id: 'all', label: '全部活动', count: activities.length },
    { id: 'active', label: '进行中', count: activeActivities.length },
    {
      id: 'scheduled',
      label: '定时/日程',
      count: activities.filter((a) => a.kind === 'timer' || a.kind === 'meeting').length,
    },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 11 }}>
      {/* Top Filter Chips & Creator Trigger */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
          flexWrap: 'wrap',
        }}
      >
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 3,
            padding: 3,
            borderRadius: 999,
            background: 'var(--glass-card-bg)',
            border: '1px solid var(--glass-card-border)',
          }}
        >
          {tabs.map((tab) => {
            const isSelected = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                style={{
                  position: 'relative',
                  height: 24,
                  padding: '0 9px',
                  borderRadius: 999,
                  border: 'none',
                  background: 'transparent',
                  color: isSelected ? 'var(--text-primary)' : 'var(--text-secondary)',
                  fontSize: 11.5,
                  fontWeight: isSelected ? 600 : 500,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                }}
              >
                {isSelected && (
                  <motion.span
                    layoutId="live-activities-filter-pill"
                    transition={SPRING_SNAPPY}
                    style={{
                      position: 'absolute',
                      inset: 0,
                      borderRadius: 999,
                      background: 'var(--accent-pill-bg)',
                      border: '1px solid var(--glass-card-border)',
                      zIndex: 0,
                    }}
                  />
                )}
                <span style={{ position: 'relative', zIndex: 1 }}>{tab.label}</span>
                <span
                  className="tabular-nums"
                  style={{
                    position: 'relative',
                    zIndex: 1,
                    fontSize: 10,
                    opacity: 0.72,
                  }}
                >
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          className="glass-pill-btn glass-pill-btn-primary"
          onClick={openCreatorSheet}
          style={{ height: 28, padding: '0 11px', fontSize: 11.5 }}
        >
          <Plus size={13} />
          <span>新建实时活动</span>
        </button>
      </div>

      {/* Live Activity Cards or Graphical Quick-Launch Dial Tiles */}
      {filtered.length === 0 ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 7 }}>
            {(
              [
                { label: '25m 专注', minutes: 25, title: '专注番茄钟', color: '#a78bfa', pct: 75 },
                { label: '10m 冲刺', minutes: 10, title: '10 分钟冲刺', color: '#38bdf8', pct: 55 },
                { label: '5m 休息', minutes: 5, title: '短暂休息', color: '#34d399', pct: 35 },
              ] as const
            ).map((preset) => (
              <motion.button
                key={preset.label}
                type="button"
                whileHover={{ y: -2, scale: 1.03 }}
                whileTap={{ scale: 0.94 }}
                transition={SPRING_SNAPPY}
                className="glass-subcard glass-subcard-interactive"
                style={{
                  padding: '12px 6px',
                  borderRadius: 15,
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: 6,
                  color: 'var(--text-primary)',
                }}
                onClick={() =>
                  addActivity({
                    kind: 'timer',
                    title: preset.title,
                    subtitle: `${preset.minutes} 分钟倒计时`,
                    durationMinutes: preset.minutes,
                    accentColor: preset.color,
                    pinned: true,
                  })
                }
              >
                <div style={{ position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <ActivityProgressRing percent={preset.pct} color={preset.color} size={36} strokeWidth={3} />
                  <span className="tabular-nums" style={{ position: 'absolute', fontSize: 11, fontWeight: 700, color: preset.color }}>
                    {preset.minutes}
                  </span>
                </div>
                <span style={{ fontSize: 10.5, fontWeight: 600 }}>{preset.label}</span>
              </motion.button>
            ))}

            <motion.button
              type="button"
              whileHover={{ y: -2, scale: 1.03 }}
              whileTap={{ scale: 0.94 }}
              transition={SPRING_SNAPPY}
              className="glass-subcard glass-subcard-interactive"
              style={{
                padding: '12px 6px',
                borderRadius: 15,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 6,
                color: 'var(--text-primary)',
              }}
              onClick={openCreatorSheet}
            >
              <div
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: 999,
                  background: 'rgba(255,255,255,0.06)',
                  border: '1px dashed var(--glass-card-border)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: 'var(--text-secondary)',
                }}
              >
                <Plus size={16} />
              </div>
              <span style={{ fontSize: 10.5, fontWeight: 600 }}>自定义</span>
            </motion.button>
          </div>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <AnimatePresence initial={false}>
            {filtered.map((item) => {
              const isFinished = !item.active && item.progress >= 100;
              return (
                <motion.div
                  key={item.id}
                  layout
                  initial={{ opacity: 0, y: 8, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.95, y: -6 }}
                  transition={SPRING_SNAPPY}
                  className="glass-subcard"
                  style={{
                    padding: '11px 12px',
                    borderRadius: 16,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8,
                    borderColor: item.pinned ? `${item.accentColor}66` : undefined,
                    opacity: isFinished ? 0.78 : 1,
                  }}
                >
                  {/* Card Top Row */}
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 10,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0, flex: 1 }}>
                      <div
                        style={{
                          width: 32,
                          height: 32,
                          borderRadius: 11,
                          background: `${item.accentColor}22`,
                          border: `1px solid ${item.accentColor}44`,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          flexShrink: 0,
                          position: 'relative',
                        }}
                      >
                        <ActivityKindIcon kind={item.kind} size={15} color={item.accentColor} />
                        {item.active && !item.paused && (
                          <span
                            className="pulse-dot"
                            style={{
                              position: 'absolute',
                              top: -2,
                              right: -2,
                              width: 7,
                              height: 7,
                              borderRadius: 999,
                              background: item.accentColor,
                            }}
                          />
                        )}
                      </div>

                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                          <span
                            style={{
                              fontSize: 12.5,
                              fontWeight: 600,
                              whiteSpace: 'nowrap',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                            }}
                          >
                            {item.title}
                          </span>
                          {item.pinned && (
                            <span
                              style={{
                                fontSize: 9.5,
                                fontWeight: 600,
                                padding: '1px 6px',
                                borderRadius: 999,
                                background: `${item.accentColor}28`,
                                color: item.accentColor,
                                border: `1px solid ${item.accentColor}44`,
                                flexShrink: 0,
                              }}
                            >
                              卫星置顶
                            </span>
                          )}
                          {isFinished && (
                            <span
                              style={{
                                fontSize: 9.5,
                                fontWeight: 600,
                                padding: '1px 6px',
                                borderRadius: 999,
                                background: 'rgba(16, 185, 129, 0.2)',
                                color: '#34d399',
                                flexShrink: 0,
                              }}
                            >
                              已完成
                            </span>
                          )}
                        </div>
                        <div
                          style={{
                            fontSize: 11,
                            color: 'var(--text-secondary)',
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            marginTop: 1,
                          }}
                        >
                          {item.subtitle}
                        </div>
                      </div>
                    </div>

                    {/* Right Metric + Ring */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexShrink: 0 }}>
                      <div style={{ textAlign: 'right' }}>
                        <div
                          className="tabular-nums"
                          style={{
                            fontSize: 12.5,
                            fontWeight: 700,
                            fontFamily: 'var(--font-mono)',
                            color: isFinished ? '#34d399' : item.accentColor,
                          }}
                        >
                          {item.statusText}
                        </div>
                        <div className="tabular-nums" style={{ fontSize: 10, color: 'var(--text-muted)' }}>
                          {item.progress}%
                        </div>
                      </div>
                      <ActivityProgressRing
                        percent={item.progress}
                        color={isFinished ? '#34d399' : item.accentColor}
                        size={26}
                        strokeWidth={2.8}
                        paused={item.paused}
                      />
                    </div>
                  </div>

                  {/* Liquid Progress Bar */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                    <div
                      style={{
                        height: 6,
                        borderRadius: 999,
                        background: 'rgba(255, 255, 255, 0.08)',
                        border: '1px solid var(--glass-card-border)',
                        overflow: 'hidden',
                        position: 'relative',
                      }}
                    >
                      <motion.div
                        animate={{ width: `${Math.max(3, Math.min(100, item.progress))}%` }}
                        transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                        style={{
                          height: '100%',
                          borderRadius: 999,
                          background: isFinished
                            ? 'linear-gradient(90deg, #10b981, #34d399)'
                            : `linear-gradient(90deg, ${item.accentColor}cc, ${item.accentColor})`,
                          boxShadow: `0 0 10px ${item.accentColor}66`,
                          opacity: item.paused ? 0.55 : 1,
                        }}
                      />
                    </div>

                    {/* Optional Delivery Milestone Nodes */}
                    {item.kind === 'delivery' && item.steps && item.steps.length > 0 && (
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          padding: '0 2px',
                        }}
                      >
                        {item.steps.map((step, idx) => {
                          const threshold = ((idx + 1) / item.steps!.length) * 100 - 12;
                          const reached = item.progress >= threshold;
                          return (
                            <span
                              key={step}
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 4,
                                fontSize: 10,
                                color: reached ? 'var(--text-primary)' : 'var(--text-muted)',
                                fontWeight: reached ? 600 : 400,
                              }}
                            >
                              <span
                                style={{
                                  width: 5,
                                  height: 5,
                                  borderRadius: 999,
                                  background: reached ? item.accentColor : 'var(--glass-card-border)',
                                }}
                              />
                              <span>{step}</span>
                            </span>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Interactive Control Strip */}
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 6,
                      paddingTop: 2,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        className="glass-pill-btn"
                        style={{ height: 24, padding: '0 9px', fontSize: 11 }}
                        onClick={() => togglePause(item.id)}
                      >
                        {isFinished ? (
                          <>
                            <RotateCcw size={11} />
                            <span>重新开始</span>
                          </>
                        ) : item.paused ? (
                          <>
                            <Play size={11} />
                            <span>继续</span>
                          </>
                        ) : (
                          <>
                            <Pause size={11} />
                            <span>暂停</span>
                          </>
                        )}
                      </button>

                      {(item.kind === 'timer' || item.kind === 'meeting') && (
                        <button
                          type="button"
                          className="glass-pill-btn"
                          style={{ height: 24, padding: '0 8px', fontSize: 11 }}
                          onClick={() => {
                            addMinutes(item.id, 5);
                            ctx.pushToast({
                              title: `${item.title} 已延长 5 分钟`,
                              accentColor: item.accentColor,
                              icon: <Clock size={13} color={item.accentColor} />,
                            });
                          }}
                        >
                          <Plus size={11} />
                          <span>5 分钟</span>
                        </button>
                      )}

                      {item.kind === 'download' && (
                        <button
                          type="button"
                          className="glass-pill-btn"
                          style={{ height: 24, padding: '0 8px', fontSize: 11 }}
                          onClick={() => restartActivity(item.id)}
                        >
                          <RotateCcw size={11} />
                          <span>重新演示</span>
                        </button>
                      )}

                      {!isFinished && (
                        <button
                          type="button"
                          className="glass-pill-btn"
                          style={{ height: 24, padding: '0 8px', fontSize: 11 }}
                          onClick={() => {
                            completeActivity(item.id);
                            ctx.pushToast({
                              title: `已完成：${item.title}`,
                              accentColor: '#10b981',
                              icon: <Check size={13} color="#10b981" />,
                            });
                          }}
                        >
                          <Check size={11} />
                          <span>完成</span>
                        </button>
                      )}
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
                      <button
                        type="button"
                        className="glass-icon-btn"
                        data-active={Boolean(item.pinned)}
                        style={{ width: 24, height: 24 }}
                        title={item.pinned ? '取消卫星胶囊置顶' : '置顶到灵动岛卫星胶囊'}
                        onClick={() => {
                          togglePin(item.id);
                          if (!item.pinned) {
                            ctx.pushToast({
                              title: `已置顶至卫星胶囊：${item.title}`,
                              accentColor: item.accentColor,
                              icon: <Pin size={12} color={item.accentColor} />,
                            });
                          }
                        }}
                      >
                        {item.pinned ? <Pin size={12} color={item.accentColor} /> : <PinOff size={12} />}
                      </button>

                      <button
                        type="button"
                        className="glass-icon-btn"
                        style={{ width: 24, height: 24 }}
                        title="删除此活动"
                        onClick={() => {
                          removeActivity(item.id);
                          ctx.pushToast({
                            title: `已移除活动：${item.title}`,
                            accentColor: '#94a3b8',
                          });
                        }}
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </div>
                </motion.div>
              );
            })}
          </AnimatePresence>
        </div>
      )}
    </div>
  );
};
