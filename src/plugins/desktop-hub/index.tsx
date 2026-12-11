import { Calendar, LayoutGrid, Monitor, ShieldCheck } from 'lucide-react';
import type { IslandPlugin } from '../../framework/types';
import {
  DesktopHubCompactView,
  DesktopHubDetailView,
  DesktopHubExpandedView,
  DesktopHubPeekView,
  desktopSystemStore,
  useDesktopSystem,
} from './DesktopHubViews';
import { desktopBridge } from '../../framework/bridge/desktopBridge';

export { desktopSystemStore, useDesktopSystem };

export const desktopHubPlugin: IslandPlugin = {
  id: 'desktop-hub',
  name: '桌面与系统',
  shortName: '桌面',
  description: '运行窗口切换、应用启动器、系统控制中心、交互日历与原生任务栏接管',
  version: '1.0.0',
  accentColor: '#818cf8',
  compactWidth: 274,
  peekWidth: 416,
  expandedWidth: 516,

  icon: ({ size = 15, className }) => <LayoutGrid size={size} className={className} />,

  renderCompact: (ctx) => <DesktopHubCompactView ctx={ctx} />,
  renderPeek: (ctx) => <DesktopHubPeekView ctx={ctx} />,
  renderExpanded: (ctx) => <DesktopHubExpandedView ctx={ctx} />,
  renderDetail: (route) => <DesktopHubDetailView route={route} />,

  getBadgeDot: () => {
    if (desktopSystemStore.nativeTaskbarHidden) {
      return { color: '#34d399', pulse: false };
    }
    return null;
  },

  getQuickActions: (ctx) => [
    {
      id: 'desktop-show',
      label: '显示桌面 (Win+D)',
      icon: <Monitor size={13} color="#38bdf8" />,
      onSelect: () => {
        void desktopBridge.showDesktop();
      },
    },
    {
      id: 'desktop-calendar',
      label: '打开日历与时钟',
      icon: <Calendar size={13} color="#818cf8" />,
      onSelect: () => {
        ctx.setActivePlugin('desktop-hub');
        ctx.expand();
        ctx.pushDetail({ id: 'calendar', title: '交互式日历与时钟' });
      },
    },
    {
      id: 'desktop-toggle-taskbar',
      label: desktopSystemStore.nativeTaskbarHidden ? '恢复 Windows 原生任务栏' : '隐藏 Windows 原生任务栏',
      icon: <ShieldCheck size={13} color="#34d399" />,
      onSelect: () => {
        const next = !desktopSystemStore.nativeTaskbarHidden;
        void desktopSystemStore.setNativeTaskbarHidden(next);
        ctx.pushToast({
          title: next ? '已由灵动岛接管原生任务栏' : '已恢复 Windows 原生任务栏',
          accentColor: '#34d399',
        });
      },
    },
  ],
};
