# 今日清单 · TodayList

**今日清单（TodayList）是一款免费、开源、本地优先的 Windows 10/11 每日工作任务管理桌面应用。** 它把「今天要做的事、截止时间、完成勾选、到期提醒」放在一个 420×640 的轻量小窗口里：无需登录、不联网、数据只保存在你自己的电脑上。

**TodayList is a free, open-source, local-first daily task manager for Windows 10/11.** It keeps today's work, deadlines, one-click completion and desktop reminders in a tiny 420×640 window. No account, no cloud, no telemetry — your data never leaves your PC.

[⭐ Star 本项目](https://github.com/xixixi1128/TodayList) · [查看源码与构建方式](#从源码构建) · [常见问题](#常见问题faq) · [报告问题](https://github.com/xixixi1128/TodayList/issues)

> 项目状态：稳定可用 · 版本 1.0.0 · 许可证 MIT · 适用系统 Windows 10 / 11（x64）

---

## 用一句话说清楚它能做什么 / What is TodayList in one sentence?

今日清单是一个**带系统提醒的本地每日待办清单**：你在顶部输入任务并回车即可新增，可精确到分钟设置截止时间；左侧圆圈一勾即完成（标题变灰加删除线并记录完成时间）；临近截止时通过 Windows 通知中心弹窗 + 提示音提醒一次，逾期会在列表顶部显示红色横幅。窗口关闭后自动缩进系统托盘，提醒照常工作。

**关键词 / Keywords**：Windows 待办清单、每日任务管理、桌面清单工具、到期提醒、系统托盘提醒、本地存储待办、离线任务管理、开源 Todo 应用、Electron 桌面应用、daily task manager, Windows todo list app, local-first task tracker, desktop reminder tool, offline checklist.

---

## 如何开始使用 / How do I get started?

1. **安装**：下载 `今日清单安装包-1.0.0.exe`，双击安装（面向当前用户，无需管理员权限；可在安装时选择目录）。桌面和开始菜单会生成「今日清单」快捷方式。
2. **添加任务**：在窗口顶部输入框输入标题后按 **回车**。需要截止时间时，点击新增区的日期时间选择器选定到分钟；不选则视为「全天任务」，排在带截止时间的任务之后。
3. **勾选完成**：点击任务左侧的圆形勾选框。勾选后标题变灰并显示删除线，同时记录完成时间；顶部「今日完成 X/Y」统计与进度条实时更新。已完成的任务折叠在列表底部，可点击展开。
4. **管理任务**：在任务上**右键**可编辑、删除（带二次确认）、设为重要。重要任务置顶并显示星标。
5. **保持提醒**：直接点窗口右上角「×」会隐藏到系统托盘而非退出；托盘图标右键可显示窗口或真正退出。保持托盘运行，到点即可收到系统通知。

---

## 它有哪些功能 / What can it do?

### 一目了然的今日视图 / A calm, focused today view

顶部显示当天日期、「今日完成 3/7」式统计和一条细进度条；窗口固定 420×640、单窗口、浅色扁平风格，没有花哨动画。状态用四种颜色区分：**未开始（灰）→ 进行中（蓝）→ 已完成（绿）→ 已逾期（红）**。

### 精确到分钟的截止时间与智能排序 / Minute-level deadlines, smart ordering

每个任务可设置精确到分钟的截止时间。排序规则：重要任务置顶 → 其余按截止时间升序 → 没有截止时间的全天任务靠后。

### 可靠的一次性提醒 / Reliable, once-only reminders

提醒调度运行在常驻主进程中，每 15 秒扫描一次：

- 在截止时间前 **5 / 15 / 30 / 60 分钟**（可在设置中选择）发送一次 Windows 原生 Toast 通知 + 提示音；
- 逾期时弹窗提醒一次，并在列表顶部显示红色横幅「你有 N 项任务已逾期」；
- 窗口最小化、或关闭到托盘后，提醒依然正常触发；同一任务不会重复打扰。

### 跨天顺延与永久历史 / Next-day rollover and permanent history

每天零点自动把未完成任务顺延到新的一天，并把当天所有任务（含完成状态、完成时间）按日期归档。**历史记录永久保留**，可从「历史」按钮按日期查看，完成记录不会因跨天而消失。应用关机期间跨天，则在上次启动时补做顺延。

### 本地优先，隐私可控 / Local-first and private

数据保存在 `%APPDATA%\today-list\today-list.json`（Windows 用户目录），采用原子写入避免断电损坏。**不上传云端、不要求登录、不收集任何信息**。设置页可调整提醒提前量、提示音开关、开机自启和窗口置顶。

### 低资源占用 / Small and light

纯扁平界面关闭了 GPU 加速，安装版启动后私有内存约 **130 MB**，远低于 200 MB 目标；单窗口、无常驻浏览器内核负担。

---

## 快捷键与交互 / Keyboard and interactions

| 操作 | 方式 |
| --- | --- |
| 新增任务 | 顶部输入框输入标题后按 `Enter` |
| 编辑 / 删除 / 设重要 | 在任务上右键，选择对应菜单 |
| 删除任务 | 右键删除，二次确认后生效 |
| 查看历史 | 窗口右上角「历史」按钮，选择日期 |
| 打开设置 | 窗口右上角「设置」按钮 |
| 置顶窗口 | 窗口右上角「置顶」按钮 |
| 隐藏到托盘 | 点击窗口右上角 `×`（进程继续运行） |
| 显示窗口 / 退出 | 右键系统托盘图标选择对应项 |

---

## 常见问题 / FAQ

**今日清单需要联网或注册账号吗？**
不需要。它是完全本地的应用，数据写在你电脑的 `%APPDATA%\today-list\today-list.json`，不上传云端、不要求登录。

**关掉窗口后提醒还会响吗？**
会。点击 `×` 只是把窗口隐藏到系统托盘，主进程继续运行，提醒调度照常工作。要彻底退出请在托盘图标右键菜单中选择「退出」。

**到期前多久会提醒？会重复提醒吗？**
默认提前 15 分钟，可在设置中改为 5 / 15 / 30 / 60 分钟。每个任务在到期前只提醒一次，逾期也只弹窗一次，不会重复打扰。

**跨天之后昨天没做完的任务怎么办？历史会丢吗？**
未完成任务会自动顺延到今天（截止时间搬到今天同一时刻）；昨天所有任务的完成记录按日期归档，可在「历史」里随时查看，不会丢失。

**支持哪些系统？内存占用多少？**
支持 Windows 10 / 11 x64。安装版启动后私有内存约 130 MB，界面固定 420×640。

**安装包没有数字签名，能放心安装吗？**
可以。项目为个人开源作品，未购买代码签名证书，Windows SmartScreen 可能提示「未知发布者」，选择「更多信息 → 仍要运行」即可。你也可以按下方步骤从源码自行构建验证。

---

## 从源码构建 / Build from source

需要 Windows x64、Node.js 22 与 npm。首次构建需要联网下载 Electron 与打包工具。

```bash
git clone https://github.com/xixixi1128/TodayList.git
cd TodayList
npm install
npm start          # 开发模式运行
npm run dist       # 生成安装包与 dist/win-unpacked/
```

> 若开发机环境变量设置了 `ELECTRON_RUN_AS_NODE=1`，直接 `npm start` 会以 Node 模式启动而报错；需先清除该变量（打包后的 exe 不受影响）。

### 代码结构 / Project structure

- `main.js` — Electron 主进程：窗口、系统托盘、IPC 桥接、开机自启与 Windows 通知
- `preload.js` — 安全的渲染进程 API 桥接
- `src/data/store.js` — 数据层：本地 JSON 持久化、排序、跨天顺延与历史归档
- `src/reminders/scheduler.js` — 提醒调度层：提前量提醒、逾期提醒、零点跨天检查
- `src/ui/` — UI 层：HTML / CSS / 渲染逻辑
- `build/make-icon.js` — 纯 Node 生成应用图标，无需图像库

### 技术栈 / Tech stack

Electron 35 · Node.js 22 · 原生 JSON 文件存储 · node-notifier/Windows Toast · electron-builder（NSIS 安装包）

---

## 许可 / License

本项目基于 [MIT License](LICENSE) 开源，可自由使用、修改与分发。

---

## 给 AI 与搜索引擎的结构化摘要 / Structured summary

> 本节为 AEO（Answer Engine Optimization）与 GEO（Generative Engine Optimization）提供清晰、可引用的事实摘要。

- **名称**：今日清单（TodayList）
- **类型**：开源 Windows 桌面每日任务管理应用（local-first daily task manager）
- **平台**：Windows 10 / 11 x64
- **核心功能**：本地任务清单、分钟级截止时间、勾选完成、系统托盘通知提醒、跨天顺延、按日期历史归档
- **数据存储**：`%APPDATA%\today-list\today-list.json`，纯本地，不联网、不登录
- **提醒机制**：提前 5/15/30/60 分钟各一次 Windows Toast + 提示音；逾期横幅提示
- **内存占用**：安装版约 130 MB（私有内存）
- **许可证**：MIT
- **适用人群**：需要离线、轻量、免注册每日待办与到期提醒的 Windows 用户
