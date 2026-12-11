# Liquid Island 插件开发指南

Liquid Island 采用**框架与插件解耦**设计。你只需要实现 `IslandPlugin` 接口并向 `pluginRegistry` 注册，即可将任意新功能（音乐控制、系统资源监控、剪贴板、日程提醒、下载进度等）无缝接入液态玻璃灵动岛，并自动获得：

- 苹果风格物理弹簧形变动画（`compact` → `peek` → `expanded` → `detail`）
- 液态玻璃光学材质（曜石 / 冰晶 / 极光 三套主题自动适配）
- 严格分层堆叠管理（Z-10 主体 / Z-20 胶囊通知 / Z-30 抽屉表单 / Z-40 浮层菜单 / Z-50 二次确认）
- 鼠标穿透、托盘集成、全局热键 `Alt+Shift+I`、`ESC` 逐层返回

## 1. 创建新插件（示例：`src/plugins/my-widget/index.tsx`）

```tsx
import React from 'react';
import { Activity } from 'lucide-react';
import type { IslandPlugin } from '../../framework/types';

export const myWidgetPlugin: IslandPlugin = {
  id: 'my-widget',
  name: '系统监控',
  shortName: '系统',
  description: '实时查看 CPU / 内存占用',
  version: '1.0.0',
  accentColor: '#34d399',
  compactWidth: 220,
  peekWidth: 330,
  expandedWidth: 456,

  icon: ({ size = 15, className }) => <Activity size={size} className={className} />,

  // 收起态胶囊视图
  renderCompact: () => <div>CPU 18% · RAM 46%</div>,

  // 鼠标悬停轻预览视图
  renderPeek: () => <div>CPU 18% · GPU 22% · 点击查看详细图表</div>,

  // 展开主面板视图（可使用 ctx.pushDetail / ctx.openSheet / ctx.openPopover / ctx.pushToast）
  renderExpanded: (ctx) => (
    <div>
      <button
        className="glass-pill-btn"
        onClick={() => ctx.pushDetail({ id: 'gpu', title: 'GPU 详情' })}
      >
        进入二级详情页
      </button>
    </div>
  ),

  // 可选：二级详情页
  renderDetail: (route) => <div>正在查看：{route.title}</div>,

  // 可选：右键快捷菜单动作
  getQuickActions: (ctx) => [
    {
      id: 'my-widget-ping',
      label: '发送一条灵动岛通知',
      onSelect: () => ctx.pushToast({ title: '系统状态正常', accentColor: '#34d399' }),
    },
  ],
};
```

## 2. 注册插件

在 `src/App.tsx` 中注册即可生效：

```tsx
import { myWidgetPlugin } from './plugins/my-widget';
pluginRegistry.register(myWidgetPlugin);
```

## 3. 外部脚本推送 AI 额度（`quota-feed.json`）

在桌面模式下，打开「设置 → 数据目录」（或右键托盘 → 打开数据目录），将 `quota-feed.example.json` 复制为 `quota-feed.json`。任意外部脚本更新该 JSON 文件后，灵动岛都会在 220ms 内实时热更新并触发弹簧动画。
