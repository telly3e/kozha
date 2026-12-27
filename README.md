# kozha

面向 [Komari Monitor](https://github.com/komari-monitor/komari) 的自定义主题，仓库地址为 [telly3e/kozha](https://github.com/telly3e/kozha)。

## 功能特性

### 首页与视觉

- 内置 **Silk 丝绸流光**（纯 WebGL2）与 **Aurora 极光**动态背景，可在主题配置 `BuiltinBackgroundStyle` 中切换（`silk` / `aurora` / `none`）
- 支持通过 `SilkBackgroundColor` 自定义 Silk 丝绸背景主色调（留空默认 `#7B7481`）
- 支持自定义桌面端/移动端背景图片、Logo、插图、主题模式和导航链接
- 内置 **四季与节日飘落彩蛋**（`EnableSeasonalEasterEgg`）：内置 Pixiv 风格无损动态 WebP 特效，自动按当前日期与公历节日触发（圣诞节 12.24–25 / 万圣节 10.31 / 情人节 2.14 必定触发，冬季飘雪 33%，春樱 `💐` / 夏萤 `🏖️` / 秋叶 `🍂` 15%）；冬季飘雪位于卡片上方，其余特效位于背景与卡片之间；点击“概览”前的图标仅开关当前特效，也支持在 URL 中通过 `?season=spring|summer|autumn|winter|halloween|valentine|off` 指定查看任意特效
- 内置 **游客隐私脱敏模式**（`EnableGuestPrivacyMode`，默认关闭）：开启后未登录访客隐藏标签、流量条、价格/剩余天数与资产卡片，并将机器名称替换为单次会话随机代号，登录后台后自动恢复完整信息；支持在 URL 中附加 `?privacy=off`（或 `?unmask=1`）在当前标签页会话内临时绕过（`?privacy=on` 可立即恢复）
- 路由与地图按需懒加载（`ServerDetail`、`GlobalMap`、`ServiceTracker`），大幅缩减首屏 JS 体积

### 分组与地区筛选

- 首页分组栏与详情页 Tab 采用 **Rubber Segment** 橡胶流动滑动切换，支持鼠标拖拽切换
- 地区筛选、移动端分组、排序与图表时间范围采用 **Glide Select** 弹性浮层下拉，支持跟手高亮滑行与一键清除筛选
- 中文界面显示中文地区名，其余语言显示英文地区名，支持 Emoji 或 SVG 旗帜
- 支持通过 `GroupOrder` 自定义首页分组顺序，未列出的分组会按名称排列

### 流量进度条

- 服务器卡片内置流量使用进度条，无需外部脚本
- 支持所有流量计算模式：`sum`、`max`、`min`、`up`、`down`
- 支持按使用百分比显示 HSL 渐变色
- 轮播显示使用百分比、重置倒计时和计费类型
- 使用服务器 ID 精确匹配，避免重名导致的匹配问题

### 账单与资产

- 支持默认账单货币设置
- 支持通过服务器 tags 元标签或 JSON 配置覆盖单台服务器货币
- 支持人民币符号显示风格切换
- 可选显示资产统计浮窗，默认按**剩余价值倒序**排列（支持剩余价值/原价正倒序，未填价值与免费节点固定置底）

### 服务监控与地图

- 可在主题配置中开关首页服务监控按钮和面板
- 支持 30 天服务可用性监控，按日统计在线/离线/延迟
- 优先使用 Komari 的公开 Ping 接口，并兼容旧版 `common:getRecords` 返回结构
- 可在主题配置中开关全球地图

### 网络与详情监控图表

- 机器详情页提供独立的 Detail 与 Network 视图，6 张实时系统图表均支持鼠标悬浮 Tooltip
- 自动联动 [komari-plugin-cpu-steal-monitor](https://github.com/Chen017/komari-plugin-cpu-steal-monitor) 插件（可通过 `EnableCpuStealMonitor` 开关）：检测到插件时在详情页展示 CPU Steal 历史趋势与最新值/均值/峰值，未安装插件时静默隐藏
- 新版 Komari 优先使用 Metric API 查询 `ping.latency_ms`（启用 `fill_empty: true`），机器离线或 100% 丢包时曲线真实断线并按时间轴比例留白，不再两点直连
- 同时使用 `ping.loss` 计算丢包率，并按 Metric 样本数对聚合结果加权
- 延迟检测时长根据 `ping.latency_ms` 与 `ping.loss` 的后台保留时长动态生成（默认 `1h`、`12h`、`24h`、`3d`、`7d`、`30d`，超出时追加后台实际保留时长）
- Ping 任务顺序跟随 `public:getPublicPingTasks` 返回的后台任务配置顺序；旧版 Komari 自动回退兼容接口
- 支持点击顶部探针卡片聚焦单个或多个监控项、点击底部图例隐藏/恢复曲线，并支持 Peak cut 削峰

### 标签系统

- 采用柔和半透明微描边现代标签样式，明暗模式自动适配
- 支持以 `;` 分隔多个标签，匹配 Komari 后端格式
- 支持颜色标签，例如 `So-net<red>;CDN<blue>`，兼容 Radix UI 颜色名，未指定颜色时按文本哈希自动分配

## 安装方法

### 通过 Komari 管理面板上传

1. 从 [Releases](https://github.com/telly3e/kozha/releases) 下载最新的主题 zip 文件
2. 进入 Komari 管理面板 -> 主题管理
3. 上传 zip 文件并启用主题

### 从源码构建

```bash
git clone https://github.com/telly3e/kozha.git
cd kozha
npm install
npm run build
```

构建完成后，将 `dist/`、`komari-theme.json`、`preview.png` 打包为 zip 文件，并上传到 Komari 主题管理。发布工作流会自动生成符合 Komari 主题结构的 zip 包。

更新主题时需要替换完整的 `dist/` 目录和 `komari-theme.json`。如果浏览器仍显示旧版资源，请执行强制刷新；Vite 构建生成的资源文件名会随版本变化。

### 分组顺序配置

在 Komari 主题管理中设置 `GroupOrder`，可以使用逗号、换行或 JSON 数组指定分组顺序，例如：

```text
香港,日本,美国
```

也可以填写：

```json
["香港", "日本", "美国"]
```

`All` 始终固定在最前面；未列出的分组会按名称排序并排在已配置分组之后。

## 开发

```bash
npm install
npm run dev
npm run build
```

主要配置位于 `komari-theme.json`，使用 Komari 官方 managed 配置类型。主题设置会通过 Komari 管理面板写入，前端通过全局主题配置读取；外观模式使用官方推荐的 `appearance` 本地存储键，并兼容旧版 `vite-ui-theme`。

## 技术栈

- React 19 + TypeScript
- Vite 6
- Tailwind CSS 3
- TanStack React Query
- Recharts
- Framer Motion
- i18next

## Credits

本项目参考了以下开源项目，特别感谢他们的分享！
- https://github.com/Akizon77/nezha-dash-v1
- https://github.com/BITJEBE/nezha-BITJEBE
- https://codepen.io/Jiironimo/pen/PwGOdoL
- https://reactbits.dev/

## 许可证

Apache-2.0
