'use strict';

/**
 * Electron 主进程：负责窗口、托盘、IPC 桥接、开机自启与系统通知。
 * 数据逻辑交给数据层，提醒逻辑交给提醒调度层，界面交给 UI 层。
 */

const { app, BrowserWindow, ipcMain, Tray, Menu, Notification, nativeImage } = require('electron');
const path = require('path');
const fs = require('fs');

const { Store } = require('./src/data/store');
const { ReminderScheduler } = require('./src/reminders/scheduler');

let mainWindow = null;
let tray = null;
let store = null;
let scheduler = null;
let isQuitting = false;

/** 把运行错误写入本地日志，便于排查问题（不影响正常使用） */
function logError(message) {
  try {
    if (!app || typeof app.getPath !== 'function') return;
    const dir = app.getPath('userData');
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.appendFileSync(
      path.join(dir, 'error.log'),
      `[${new Date().toISOString()}] ${message}\n`,
      'utf8'
    );
  } catch (_) { /* 日志失败不影响主流程 */ }
}

process.on('uncaughtException', (err) => logError(`未捕获异常: ${err && err.stack || err}`));
process.on('unhandledRejection', (err) => logError(`未处理的 Promise 拒绝: ${err && err.stack || err}`));

const APP_USER_MODEL_ID = 'com.todaylist.desktop';
// 图标同时用于窗口、托盘和通知
const ICON_PATH = app.isPackaged
  ? path.join(process.resourcesPath, 'icon.png')
  : path.join(__dirname, 'build', 'icon.png');

/** 单实例锁：重复双击时激活已有窗口，而不是开第二个实例 */
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => showWindow());
  app.whenReady().then(bootstrap).catch((err) => logError(`启动失败: ${err && err.stack || err}`));
}

// 纯扁平界面无需 GPU 加速，关闭后可显著降低启动内存（必须在 ready 之前调用）
if (app && typeof app.disableHardwareAcceleration === 'function') {
  app.disableHardwareAcceleration();
}

function bootstrap() {
  // Windows 下设置独立的通知身份，保证 Toast 显示为「今日清单」
  if (process.platform === 'win32') app.setAppUserModelId(APP_USER_MODEL_ID);
  // 移除 Electron 默认的 File/Edit/View 菜单栏，保持界面简洁
  Menu.setApplicationMenu(null);

  store = new Store(app.getPath('userData'));
  applySettings(store.getSettings());

  createWindow();
  createTray();
  setupIPC();

  scheduler = new ReminderScheduler({
    store,
    notify: sendNotification,
    onChange: broadcastState,
    onRollover: (roll) => {
      if (roll.carriedCount > 0) {
        sendNotification({
          title: '新的一天',
          body: `已将 ${roll.carriedCount} 项未完成任务顺延到今天`,
          sound: store.getSettings().sound
        });
      }
      broadcastState();
    }
  });
  scheduler.start();
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 420,
    height: 640,
    minWidth: 420,
    minHeight: 640,
    maxWidth: 420,
    maxHeight: 640,
    resizable: false,
    maximizable: false,
    fullscreenable: false,
    backgroundColor: '#ffffff',
    icon: ICON_PATH,
    title: '今日清单',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  });

  mainWindow.center();
  mainWindow.loadFile(path.join(__dirname, 'src', 'ui', 'index.html'));

  // 关闭按钮 = 隐藏到托盘，进程继续运行，提醒不受影响
  mainWindow.on('close', (event) => {
    if (!isQuitting) {
      event.preventDefault();
      mainWindow.hide();
    }
  });

  mainWindow.on('ready-to-show', () => {
    if (!mainWindow.isVisible()) showWindow();
  });
}

function createTray() {
  let icon = nativeImage.createFromPath(ICON_PATH);
  if (icon.isEmpty()) icon = nativeImage.createEmpty();
  tray = new Tray(icon);
  tray.setToolTip('今日清单');

  const menu = Menu.buildFromTemplate([
    { label: '显示 / 隐藏窗口', click: () => toggleWindow() },
    { label: '退出今日清单', click: () => quitApp() }
  ]);
  tray.setContextMenu(menu);
  tray.on('click', () => toggleWindow());
}

function showWindow() {
  if (!mainWindow) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

function toggleWindow() {
  if (!mainWindow) return;
  if (mainWindow.isVisible() && !mainWindow.isMinimized()) mainWindow.hide();
  else showWindow();
}

function quitApp() {
  isQuitting = true;
  if (scheduler) scheduler.stop();
  if (tray) tray.destroy();
  app.quit();
}

/** 把状态变更推送给渲染层 */
function broadcastState() {
  if (mainWindow && !mainWindow.isDestroyed() && mainWindow.webContents) {
    mainWindow.webContents.send('state:changed');
  }
}

/** 发送系统通知：优先原生 Toast，不支持时用托盘气泡兜底 */
function sendNotification({ title, body, sound }) {
  if (Notification.isSupported()) {
    const notice = new Notification({
      title: title || '今日清单',
      body: body || '',
      icon: ICON_PATH,
      silent: !sound
    });
    notice.on('click', () => showWindow());
    notice.show();
  } else if (tray) {
    tray.displayBalloon({ title: title || '今日清单', content: body || '' });
  }
}

/** 应用设置：开机自启、窗口置顶 */
function applySettings(settings) {
  if (!settings) return;
  try {
    app.setLoginItemSettings({ openAtLogin: !!settings.autoStart });
  } catch (err) {
    console.error('[设置] 开机自启设置失败:', err);
  }
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.setAlwaysOnTop(!!settings.alwaysOnTop);
  }
}

function setupIPC() {
  ipcMain.handle('state:get', () => store.getViewModel());

  ipcMain.handle('task:add', (_event, data) => {
    const id = store.addTask(data);
    broadcastState();
    return id;
  });

  ipcMain.handle('task:update', (_event, id, patch) => {
    const ok = store.updateTask(id, patch);
    broadcastState();
    return ok;
  });

  ipcMain.handle('task:delete', (_event, id) => {
    const ok = store.deleteTask(id);
    broadcastState();
    return ok;
  });

  ipcMain.handle('task:toggle', (_event, id) => {
    const ok = store.toggleDone(id);
    broadcastState();
    return ok;
  });

  ipcMain.handle('task:important', (_event, id) => {
    const ok = store.toggleImportant(id);
    broadcastState();
    return ok;
  });

  ipcMain.handle('settings:get', () => store.getSettings());

  ipcMain.handle('settings:update', (_event, patch) => {
    const settings = store.updateSettings(patch);
    applySettings(settings);
    broadcastState();
    return settings;
  });

  ipcMain.handle('history:dates', () => store.getHistoryDates());
  ipcMain.handle('history:get', (_event, key) => store.getHistory(key));

  ipcMain.handle('app:info', () => ({
    version: app.getVersion(),
    dataPath: store.getDataPath(),
    isPackaged: app.isPackaged
  }));

  ipcMain.handle('notify:test', () => {
    sendNotification({
      title: '今日清单 · 测试提醒',
      body: '如果你看到这条通知，说明系统提醒可以正常工作。',
      sound: store.getSettings().sound
    });
  });

  ipcMain.handle('window:minimize', () => mainWindow && mainWindow.minimize());
  ipcMain.handle('window:hide', () => mainWindow && mainWindow.hide());
  ipcMain.handle('window:close', () => quitApp());
}

app.on('before-quit', () => { isQuitting = true; });
// 关闭所有窗口不退出应用（常驻托盘）
app.on('window-all-closed', () => {});
