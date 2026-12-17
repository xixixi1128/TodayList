'use strict';

/**
 * 预加载桥接：在隔离上下文中安全地把主进程能力暴露给 UI 层。
 * UI 层只能调用下面列出的方法，无法直接访问 Node 或文件系统。
 */

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  // 任务
  getState: () => ipcRenderer.invoke('state:get'),
  addTask: (data) => ipcRenderer.invoke('task:add', data),
  updateTask: (id, patch) => ipcRenderer.invoke('task:update', id, patch),
  deleteTask: (id) => ipcRenderer.invoke('task:delete', id),
  toggleTask: (id) => ipcRenderer.invoke('task:toggle', id),
  toggleImportant: (id) => ipcRenderer.invoke('task:important', id),

  // 设置
  getSettings: () => ipcRenderer.invoke('settings:get'),
  updateSettings: (patch) => ipcRenderer.invoke('settings:update', patch),

  // 历史
  getHistoryDates: () => ipcRenderer.invoke('history:dates'),
  getHistory: (key) => ipcRenderer.invoke('history:get', key),

  // 应用信息 / 测试
  getAppInfo: () => ipcRenderer.invoke('app:info'),
  testNotification: () => ipcRenderer.invoke('notify:test'),

  // 窗口操作
  minimize: () => ipcRenderer.invoke('window:minimize'),
  hideWindow: () => ipcRenderer.invoke('window:hide'),
  quitApp: () => ipcRenderer.invoke('window:close'),

  // 主进程数据变化订阅，返回取消订阅函数
  onStateChanged: (callback) => {
    const listener = () => callback();
    ipcRenderer.on('state:changed', listener);
    return () => ipcRenderer.removeListener('state:changed', listener);
  }
});
