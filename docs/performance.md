# 交互性能排查与回归

本轮定位到跨页面放大交互开销的重复渲染、同步持久化和重复几何布局，已做以下修复：

- 部件库、词条行、字典面板和字形建立 memo 边界，事件回调保持引用稳定并读取当前编辑状态。
- 固定 Ant Design 主题与按钮配置，避免每次顶层更新重建配置对象。
- 关闭的文章库、文章生成器、帮助弹窗不构建列表内容。
- 预览布局按 rows 缓存，移动光标、改颜色和高亮复用字形；源码 spans 按文本缓存。
- 字典文章索引只解析变化的源码，无有效定义变化时复用 Map，避免广播无意义的 Context 更新。缓存仅保留当前库内容。
- 自动保存合并为 300ms 一次，内存文章库即时更新；pagehide、隐藏页面和卸载时刷新待保存草稿。写入失败继续显示错误。
- 框选 pointermove/scroll 经 requestAnimationFrame 合帧，选区未变不通知顶层；松手刷新最终位置，取消和卸载清理帧。
- 启动字形索引按约 4ms 时间片建立，避免固定 90 字批次在慢设备阻塞主线程。

## 生产包测量

使用 Chromium headless，1600×1080，CDP 4 倍 CPU 降速。基线是改动前已有 dist 的隔离副本；优化版本通过 npm run build 生成。同机连续新增 12 个格子，用 click 到 requestAnimationFrame 后任务测量界面更新延迟（包含 React 后续更新，并非浏览器 INP）。

| 场景 | 基线 | 优化后 |
| --- | --- | --- |
| 连续新增字格，中位数 | 约 368ms | 约 163ms |
| 连续新增字格，常见区间（剔除首次） | 345–391ms | 156–179ms |
| 200 格 lr(head think) 源码方向键，10 次样本 | 93–156ms | 48–103ms |

新增字格中位数减少约 56%。降速后仍存在超过 50ms 的任务，不能据此认定所有掉帧已解决；大量 DOM 字格的遍历、主应用渲染和全库相似度匹配仍是后续可继续采样的方向。测量是服务端无头浏览器的受控比较，真实设备受屏幕刷新率、文档规模和浏览器影响。

## 验证

- npm run build 通过，TypeScript 检查通过。
- node --test src/xing/*.test.mjs src/components/*.test.mjs：54 项通过，含增量文章索引的引用复用、覆盖顺序与删除失效回归。
- scripts/validate-performance.mjs：生产包新增格子、200 格源码预览、方向键及离页保存恢复通过，无 pageerror。
- scripts/validate-dictionary-articles.mjs：生成、非法字形拒绝、自动保存、刷新、备注字典、格式警告和移动端布局通过。
- 框选 effect 隔离事件模拟：合帧、重复选区去重、松手位置、跨次拖动、scroll、cancel/blur/lostpointercapture、卸载清理通过。
- npm run lint 无法运行：本机 oxlint 原生程序 Illegal instruction，退出码 132。

性能脚本使用项目现有 Playwright 缓存路径；指定 XING_PERF_URL 可对生产静态服务测试。默认 localhost:5173 是开发服务，不能用于报告生产包数据。
