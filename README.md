# Liquid Island

> Apple iOS 26 / macOS Tahoe **Liquid Glass（液态玻璃）** + **Dynamic Island（灵动岛）** 风格的 Windows 桌面一体化悬浮岛框架（Electron + React 19 + TypeScript + Framer Motion）。

## 核心特性

### 1. 物理级液态玻璃光学与流体弹簧动画
- **斯涅尔定律曲面透镜折射 + RGB 三通道色散**：基于超椭圆凸面轮廓与玻璃折射率 $n = 1.52$ 实时计算圆角胶囊法线位移贴图，配合屏幕 1:1 坐标对齐的真实桌面光学底板，边缘自然折射背景并带微弱棱镜色散，中央平区清晰锐利。
- **360° 动态菲涅尔高光棱边**：鼠标移动时高光角度与焦散光斑实时跟随，支持 **深曜（Obsidian）/ 晶透（Crystal）/ 极光（Aurora）** 三套液态玻璃材质。
- **苹果灵动岛流体动画**：非对称展开/收起物理弹簧、体积守恒凝胶按压形变、光学虚焦凝结切换（Blur-Scale Morph）、卫星气泡液滴分离。

### 2. 一岛聚合六大模块
| 模块 | 核心能力 |
| :--- | :--- |
| **AI 额度** | 接入 Antigravity 官方实时配额池（Gemini 5h/周池、Claude/GPT 5h/周池）与 ChatGPT/Codex 官方速率窗口，支持 DeepSeek / OpenRouter / Kimi / 硅基流动余额 API 与本地 Webhook (`127.0.0.1:47891`) |
| **聚合搜索** | 类 Spotlight 跨盘极速检索：已安装软件（Win32 + 商店应用 + 真实图标）、全盘文件夹与文件（异步索引 + Windows `SystemIndex`）、直接路径浏览、运行中窗口与实时数学计算器 |
| **桌面中枢** | 可逆接管 Windows 原生任务栏（紧急恢复热键 `Ctrl+Alt+Shift+T`）、真实应用图标双列窗口/进程管理、内存堆叠占比条、CPU/内存/电量三联圆环仪表与交互式日历 |
| **实时天气** | Open-Meteo 实时天气、GeoJS 自动定位、24 小时 SVG 温度曲线与降水柱图、7 天温差彩虹条、风向罗盘与全球城市搜索 |
| **同步歌词** | Windows SMTC 系统媒体监听 + QQ 音乐/网易云歌名回退 + LRCLIB 同步 `.lrc` 歌词 + 可选桌面悬浮歌词条 |
| **实时活动** | 监控 Windows 下载目录实时进度 + 一键番茄钟/倒计时 + 灵动岛右侧独立卫星圆球 |

## 全局快捷键

| 快捷键 | 功能 |
| :--- | :--- |
| `Alt + Space` | 全局呼出「聚合搜索」并自动聚焦 |
| `Alt + Shift + I` | 展开 / 收起灵动岛 |
| `Ctrl + Alt + Shift + T` | 紧急恢复 Windows 原生任务栏 |
| `Ctrl + K` | 展开态下快速跳转聚合搜索 |
| `Esc` | 逐层关闭弹窗 / 菜单 / 二级详情 / 收起灵动岛 |

## 快速启动

```bash
# 安装依赖
npm install

# 方式一：构建并以 Windows 桌面悬浮灵动岛运行（Electron）
npm run electron:start

# 或在 Windows 上直接运行一键启动脚本
start-island.bat

# 方式二：浏览器在线预览模式
npm run dev
```

## 插件开发

Liquid Island 采用可扩展插件注册机制，详见 [PLUGIN_DEV_GUIDE.md](./PLUGIN_DEV_GUIDE.md)。

## 技术栈
- **Desktop**: Electron 45 + 持久化单进程 PowerShell/Win32 工作线程（零重复编译、低内存占用）
- **Frontend**: React 19 + TypeScript + Vite 6 + Framer Motion + Lucide Icons
