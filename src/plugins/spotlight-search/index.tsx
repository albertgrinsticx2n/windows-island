import { Search } from 'lucide-react';
import type { IslandPlugin } from '../../framework/types';
import {
  SpotlightCompactView,
  SpotlightExpandedView,
  SpotlightPeekView,
} from './SpotlightSearchViews';

export const spotlightSearchPlugin: IslandPlugin = {
  id: 'spotlight-search',
  name: '聚合搜索',
  shortName: '搜索',
  description: '跨盘秒搜全部已安装软件、文件夹、文件、运行中窗口与实时计算器（Alt+Space）',
  version: '1.0.0',
  accentColor: '#38bdf8',
  compactWidth: 228,
  peekWidth: 382,
  expandedWidth: 564,
  icon: ({ size = 14, className }) => <Search size={size} className={className} />,
  renderCompact: (ctx) => <SpotlightCompactView ctx={ctx} />,
  renderPeek: (ctx) => <SpotlightPeekView ctx={ctx} />,
  renderExpanded: (ctx) => <SpotlightExpandedView ctx={ctx} />,
  getQuickActions: (ctx) => [
    {
      id: 'spotlight-open',
      label: '打开聚合搜索 (Alt+Space)',
      icon: <Search size={13} color="#38bdf8" />,
      onSelect: () => {
        ctx.setActivePlugin('spotlight-search');
        ctx.expand();
      },
    },
  ],
};
