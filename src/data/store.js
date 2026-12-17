'use strict';

/**
 * 数据层：负责所有任务的本地持久化、状态计算、排序与跨天归档。
 * 数据文件存放于 Electron 的 userData 目录（Windows 下为 %APPDATA%\今日清单），
 * 完全本地存储，不联网、不上传、不需要登录。
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

// 默认设置
const DEFAULT_SETTINGS = {
  reminderMinutes: 15, // 提醒提前量：5 / 15 / 30 / 60 分钟
  sound: true,         // 提示音开关
  autoStart: false,    // 开机自启
  alwaysOnTop: false   // 窗口置顶
};

/** 补零 */
function pad(n) {
  return String(n).padStart(2, '0');
}

/** 本地日期 key，例如 2026-12-17 */
function dateKey(date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** 生成唯一 ID */
function makeId() {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

/**
 * 把某个 ISO 时间里的「时:分」搬到指定日期上（用于未完成任务顺延到新一天）。
 * @param {string} iso 原始截止时间
 * @param {string} targetKey 目标日期 YYYY-MM-DD
 */
function moveTimeToDate(iso, targetKey) {
  const src = new Date(iso);
  const [y, m, d] = targetKey.split('-').map(Number);
  const target = new Date(y, m - 1, d, src.getHours(), src.getMinutes(), 0, 0);
  return target.toISOString();
}

/** 比较两个任务：重要置顶 -> 截止时间升序 -> 无截止时间靠后 -> 创建时间 */
function compareTasks(a, b) {
  if (a.important !== b.important) return a.important ? -1 : 1;
  const at = a.deadline ? new Date(a.deadline).getTime() : Infinity;
  const bt = b.deadline ? new Date(b.deadline).getTime() : Infinity;
  if (at !== bt) return at - bt;
  return String(a.createdAt).localeCompare(String(b.createdAt));
}

class Store {
  /**
   * @param {string} dataDir 数据目录（由主进程传入 app.getPath('userData')）
   */
  constructor(dataDir) {
    this.dataDir = dataDir;
    this.filePath = path.join(dataDir, 'today-list.json');
    if (!fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir, { recursive: true });
    }
    this.state = this._read();
    // 启动时先做一次跨天检查（关机跨天、崩溃后重启等场景）
    this.rolloverIfNeeded();
  }

  _blankState() {
    return {
      version: 1,
      currentDate: dateKey(new Date()),
      tasks: [],
      history: {},
      settings: { ...DEFAULT_SETTINGS }
    };
  }

  _read() {
    try {
      if (!fs.existsSync(this.filePath)) return this._blankState();
      const raw = fs.readFileSync(this.filePath, 'utf8');
      const parsed = JSON.parse(raw);
      return {
        version: 1,
        currentDate: parsed.currentDate || dateKey(new Date()),
        tasks: Array.isArray(parsed.tasks) ? parsed.tasks : [],
        history: parsed.history && typeof parsed.history === 'object' ? parsed.history : {},
        settings: { ...DEFAULT_SETTINGS, ...(parsed.settings || {}) }
      };
    } catch (err) {
      // 文件损坏时不让程序崩溃：备份原文件后从空数据启动
      try {
        fs.copyFileSync(this.filePath, this.filePath + '.broken');
      } catch (_) { /* 忽略备份失败 */ }
      return this._blankState();
    }
  }

  /** 原子写入，避免中途断电导致数据文件损坏 */
  save() {
    const tmp = this.filePath + '.tmp';
    const content = JSON.stringify(this.state, null, 2);
    fs.writeFileSync(tmp, content, 'utf8');
    try {
      fs.renameSync(tmp, this.filePath);
    } catch (_) {
      // Windows 偶发 rename 覆盖失败，退化为复制
      fs.copyFileSync(tmp, this.filePath);
      fs.unlinkSync(tmp);
    }
  }

  /** 给任务附加实时状态与展示字段 */
  _decorate(task, now) {
    const done = !!task.done;
    const deadlineMs = task.deadline ? new Date(task.deadline).getTime() : null;
    let status;
    if (done) status = 'done';
    else if (deadlineMs !== null && deadlineMs <= now.getTime()) status = 'overdue';
    else if (deadlineMs !== null) status = 'inprogress';
    else status = 'todo';

    return {
      id: task.id,
      title: task.title,
      note: task.note || '',
      deadline: task.deadline || null,
      important: !!task.important,
      done,
      status,
      createdAt: task.createdAt,
      completedAt: task.completedAt || null,
      remindedAt: task.remindedAt || null,
      overdueNotified: !!task.overdueNotified,
      date: task.date,
      carriedFrom: task.carriedFrom || null
    };
  }

  /** 返回渲染层所需的全部视图数据 */
  getViewModel() {
    const now = new Date();
    const all = this.state.tasks.map((t) => this._decorate(t, now));
    const pending = all.filter((t) => !t.done).sort(compareTasks);
    const completed = all
      .filter((t) => t.done)
      .sort((a, b) => String(b.completedAt || '').localeCompare(String(a.completedAt || '')));

    return {
      currentDate: this.state.currentDate,
      pending,
      completed,
      total: all.length,
      completedCount: completed.length,
      overdueCount: pending.filter((t) => t.status === 'overdue').length,
      settings: { ...this.state.settings }
    };
  }

  /** 提醒层使用：只取未完成且带截止时间的任务 */
  getReminderTargets() {
    const now = new Date();
    return this.state.tasks
      .filter((t) => !t.done && t.deadline)
      .map((t) => this._decorate(t, now));
  }

  addTask({ title, note = '', deadline = null, important = false }) {
    const cleanTitle = String(title || '').trim();
    if (!cleanTitle) return null;
    const task = {
      id: makeId(),
      title: cleanTitle,
      note: String(note || '').trim(),
      deadline: deadline || null,
      important: !!important,
      done: false,
      createdAt: new Date().toISOString(),
      completedAt: null,
      remindedAt: null,
      overdueNotified: false,
      date: this.state.currentDate,
      carriedFrom: null
    };
    this.state.tasks.push(task);
    this.save();
    return task.id;
  }

  updateTask(id, patch) {
    const task = this.state.tasks.find((t) => t.id === id);
    if (!task) return false;
    if (Object.prototype.hasOwnProperty.call(patch, 'title')) {
      const title = String(patch.title || '').trim();
      if (!title) return false;
      task.title = title;
    }
    if (Object.prototype.hasOwnProperty.call(patch, 'note')) task.note = String(patch.note || '').trim();
    if (Object.prototype.hasOwnProperty.call(patch, 'important')) task.important = !!patch.important;
    if (Object.prototype.hasOwnProperty.call(patch, 'deadline')) {
      const next = patch.deadline || null;
      // 截止时间变化后重新开始提醒流程
      if (next !== task.deadline) {
        task.remindedAt = null;
        task.overdueNotified = false;
      }
      task.deadline = next;
    }
    this.save();
    return true;
  }

  deleteTask(id) {
    const index = this.state.tasks.findIndex((t) => t.id === id);
    if (index === -1) return false;
    this.state.tasks.splice(index, 1);
    this.save();
    return true;
  }

  toggleDone(id) {
    const task = this.state.tasks.find((t) => t.id === id);
    if (!task) return false;
    task.done = !task.done;
    task.completedAt = task.done ? new Date().toISOString() : null;
    if (!task.done) {
      task.remindedAt = null;
      task.overdueNotified = false;
    }
    this.save();
    return true;
  }

  toggleImportant(id) {
    const task = this.state.tasks.find((t) => t.id === id);
    if (!task) return false;
    task.important = !task.important;
    this.save();
    return true;
  }

  markReminded(id) {
    const task = this.state.tasks.find((t) => t.id === id);
    if (!task || task.remindedAt) return false;
    task.remindedAt = new Date().toISOString();
    this.save();
    return true;
  }

  markOverdueNotified(id) {
    const task = this.state.tasks.find((t) => t.id === id);
    if (!task || task.overdueNotified) return false;
    task.overdueNotified = true;
    this.save();
    return true;
  }

  getSettings() {
    return { ...this.state.settings };
  }

  updateSettings(patch) {
    this.state.settings = { ...this.state.settings, ...patch };
    this.save();
    return { ...this.state.settings };
  }

  /**
   * 跨天处理：归档上一天全部任务（含完成记录），未完成任务顺延到今天。
   * 每天零点由主进程定时调用；应用关闭期间跨天则在下次启动时调用。
   */
  rolloverIfNeeded(now = new Date()) {
    const today = dateKey(now);
    if (today === this.state.currentDate) {
      return { rolled: false };
    }

    const previousDate = this.state.currentDate;
    const snapshot = this.state.tasks.map((t) => ({ ...t }));

    // 归档：完成记录永久保留，按日期可查
    this.state.history[previousDate] = {
      date: previousDate,
      tasks: snapshot,
      total: snapshot.length,
      completedCount: snapshot.filter((t) => t.done).length,
      archivedAt: new Date().toISOString()
    };

    // 顺延：未完成任务进入新的一天；已过期的截止时间搬到今天同一时刻
    const nowMs = now.getTime();
    const carried = this.state.tasks
      .filter((t) => !t.done)
      .map((t) => {
        const copy = { ...t, date: today };
        if (copy.deadline && new Date(copy.deadline).getTime() < nowMs) {
          copy.deadline = moveTimeToDate(copy.deadline, today);
        }
        copy.remindedAt = null;
        copy.overdueNotified = false;
        copy.carriedFrom = t.carriedFrom || previousDate;
        return copy;
      });

    this.state.tasks = carried;
    this.state.currentDate = today;
    this.save();
    return {
      rolled: true,
      from: previousDate,
      to: today,
      carriedCount: carried.length
    };
  }

  /** 历史：所有可查看的日期，倒序 */
  getHistoryDates() {
    return Object.keys(this.state.history).sort((a, b) => b.localeCompare(a));
  }

  /** 历史：指定日期的存档（完成状态不丢失） */
  getHistory(key) {
    const item = this.state.history[key];
    if (!item) return null;
    const tasks = (item.tasks || []).map((t) => ({
      id: t.id,
      title: t.title,
      note: t.note || '',
      deadline: t.deadline || null,
      important: !!t.important,
      done: !!t.done,
      completedAt: t.completedAt || null,
      carriedFrom: t.carriedFrom || null
    })).sort(compareTasks);
    return {
      date: item.date,
      total: item.total ?? tasks.length,
      completedCount: item.completedCount ?? tasks.filter((t) => t.done).length,
      tasks
    };
  }

  /** 数据文件位置，便于设置页展示给用户 */
  getDataPath() {
    return this.filePath;
  }
}

module.exports = { Store, dateKey, compareTasks, DEFAULT_SETTINGS };
