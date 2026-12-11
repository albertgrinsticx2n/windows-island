import { Activity, Plus, RotateCcw } from 'lucide-react';
import { liveActivityBus } from '../../framework/LiveActivityBus';
import type { IslandPlugin } from '../../framework/types';
import {
  LiveActivitiesCompactView,
  LiveActivitiesExpandedView,
  LiveActivitiesPeekView,
} from './LiveActivitiesViews';

export const liveActivitiesPlugin: IslandPlugin = {
  id: 'live-activities',
  name: '实时活动中心',
  shortName: '实时活动',
  description: '多任务实时活动总线：会议倒计时、高速下载进度、快递物流追踪与番茄专注',
  version: '1.0.0',
  accentColor: '#a78bfa',
  compactWidth: 268,
  peekWidth: 400,
  expandedWidth: 468,

  icon: ({ size = 15, className }) => <Activity size={size} className={className} />,

  renderCompact: (ctx) => <LiveActivitiesCompactView ctx={ctx} />,
  renderPeek: (ctx) => <LiveActivitiesPeekView ctx={ctx} />,
  renderExpanded: (ctx) => <LiveActivitiesExpandedView ctx={ctx} />,

  getBadgeDot: () => {
    const primary = liveActivityBus.getPrimaryActivity();
    if (!primary) return null;
    return {
      color: primary.accentColor,
      pulse: !primary.paused,
    };
  },

  getQuickActions: (ctx) => [
    {
      id: 'live-act-add-quick-timer',
      label: '快速开启 15 分钟倒计时',
      icon: <Plus size={13} color="#a78bfa" />,
      onSelect: () => {
        const created = liveActivityBus.addActivity({
          kind: 'timer',
          title: '快速专注 15 分钟',
          subtitle: '来自右键快捷菜单',
          durationMinutes: 15,
          pinned: true,
        });
        ctx.pushToast({
          title: `已开启：${created.title}`,
          subtitle: '已置顶至卫星胶囊实时倒计时',
          accentColor: created.accentColor,
        });
      },
    },
    {
      id: 'live-act-reset-defaults',
      label: '恢复 4 个默认实时活动',
      icon: <RotateCcw size={13} />,
      onSelect: () => {
        liveActivityBus.resetDefaults();
        ctx.pushToast({
          title: '已恢复默认实时活动列表',
          accentColor: '#38bdf8',
        });
      },
    },
  ],

  renderSettings: (ctx) => (
    <div
      className="glass-subcard"
      style={{
        padding: '10px 12px',
        borderRadius: 14,
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
      }}
    >
      <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
        实时活动总线支持多任务并发计时与进度同步，任意置顶活动将自动同步至顶部灵动岛的分离式卫星胶囊。
      </div>
      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
        <button
          type="button"
          className="glass-pill-btn"
          onClick={() => {
            liveActivityBus.resetDefaults();
            ctx.pushToast({ title: '已恢复默认实时活动预设', accentColor: '#a78bfa' });
          }}
        >
          <RotateCcw size={12} />
          <span>恢复默认实时活动</span>
        </button>
      </div>
    </div>
  ),
};
