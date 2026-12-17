'use strict';

/**
 * 提醒调度层：在主进程中定时扫描任务，负责
 *  1. 按提前量（5/15/30/60 分钟）发送一次到期前提醒；
 *  2. 逾期时发送一次提醒并统计逾期数量；
 *  3. 每分钟检查是否跨天，触发任务顺延与归档。
 * 因为运行在常驻的主进程中，窗口最小化或关闭到托盘后依然正常工作。
 */

const CHECK_INTERVAL_MS = 15 * 1000; // 每 15 秒扫描一次，兼顾及时性与资源占用

class ReminderScheduler {
  /**
   * @param {object} options
   * @param {import('../data/store').Store} options.store 数据层实例
   * @param {function} options.notify 发送系统通知的回调 ({title, body, sound}) => void
   * @param {function} options.onChange 数据变化后通知渲染层刷新
   * @param {function} [options.onRollover] 跨天回调
   */
  constructor({ store, notify, onChange, onRollover }) {
    this.store = store;
    this.notify = notify;
    this.onChange = onChange;
    this.onRollover = onRollover;
    this.timer = null;
    this.lastOverdueCount = -1;
  }

  start() {
    this.stop();
    this._tick(); // 立即检查一次，保证刚添加的一分钟内到期任务能马上提醒
    this.timer = setInterval(() => this._tick(), CHECK_INTERVAL_MS);
  }

  stop() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  _tick() {
    try {
      // 跨天顺延 + 归档
      const roll = this.store.rolloverIfNeeded();
      if (roll.rolled && this.onRollover) this.onRollover(roll);

      const settings = this.store.getSettings();
      const targets = this.store.getReminderTargets();
      const now = Date.now();
      let dataChanged = roll.rolled;
      let overdueCount = 0;

      for (const task of targets) {
        const deadlineMs = new Date(task.deadline).getTime();
        if (!Number.isFinite(deadlineMs)) continue;

        if (deadlineMs <= now) {
          // 已逾期：弹窗提醒一次，并计入横幅数量
          overdueCount += 1;
          if (!task.overdueNotified) {
            this._send(`「${task.title}」已逾期`, '已超过设定的截止时间，请尽快处理', settings.sound);
            this.store.markOverdueNotified(task.id);
            dataChanged = true;
          }
        } else {
          const minutesLeft = (deadlineMs - now) / 60000;
          // 到期前提醒：进入提前量窗口且尚未提醒过，只提醒一次
          if (minutesLeft <= settings.reminderMinutes && !task.remindedAt) {
            const tip = minutesLeft < 1
              ? '不到 1 分钟后到期'
              : `还有约 ${Math.ceil(minutesLeft)} 分钟到期`;
            this._send(`「${task.title}」即将到期`, tip, settings.sound);
            this.store.markReminded(task.id);
            dataChanged = true;
          }
        }
      }

      if (dataChanged || overdueCount !== this.lastOverdueCount) {
        this.lastOverdueCount = overdueCount;
        if (this.onChange) this.onChange();
      }
    } catch (err) {
      // 调度器不能因为单次异常而停止
      console.error('[提醒调度] 检查失败:', err);
    }
  }

  _send(title, body, sound) {
    try {
      if (this.notify) this.notify({ title, body, sound });
    } catch (err) {
      console.error('[提醒调度] 通知发送失败:', err);
    }
  }
}

module.exports = { ReminderScheduler };
