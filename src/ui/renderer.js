'use strict';

/**
 * UI 层：负责清单渲染、交互、右键菜单、设置与历史对话框。
 * 所有数据读写都通过预加载桥接调用主进程，界面本身不接触文件。
 */

const $ = (id) => document.getElementById(id);

const els = {
  dateText: $('dateText'),
  statsText: $('statsText'),
  progressFill: $('progressFill'),
  titleInput: $('titleInput'),
  deadlineInput: $('deadlineInput'),
  importantInput: $('importantInput'),
  addBtn: $('addBtn'),
  overdueBanner: $('overdueBanner'),
  pendingList: $('pendingList'),
  completedList: $('completedList'),
  completedToggle: $('completedToggle'),
  completedLabel: $('completedLabel'),
  completedArrow: $('completedArrow'),
  btnPin: $('btnPin'),
  btnHistory: $('btnHistory'),
  btnSettings: $('btnSettings'),
  overlay: $('overlay'),
  dialog: $('dialog')
};

let currentState = null;
let completedExpanded = false;
let contextMenu = null;

const WEEK_DAYS = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];
const STATUS_TEXT = {
  todo: '未开始',
  inprogress: '进行中',
  done: '已完成',
  overdue: '已逾期'
};

function p(n) { return String(n).padStart(2, '0'); }

/** HTML 转义，防止任务标题/备注破坏界面 */
function esc(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function dateKey(date) {
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}`;
}

function shiftDateKey(key, days) {
  const [y, m, d] = key.split('-').map(Number);
  const date = new Date(y, m - 1, d + days);
  return dateKey(date);
}

function formatHeaderDate(key) {
  const [y, m, d] = key.split('-').map(Number);
  const week = WEEK_DAYS[new Date(y, m - 1, d).getDay()];
  return `${y}年${m}月${d}日 ${week}`;
}

function formatTime(iso) {
  const d = new Date(iso);
  return `${p(d.getHours())}:${p(d.getMinutes())}`;
}

function formatDeadline(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  const time = formatTime(iso);
  const key = dateKey(d);
  if (key === currentState.currentDate) return `今天 ${time}`;
  if (key === shiftDateKey(currentState.currentDate, 1)) return `明天 ${time}`;
  return `${p(d.getMonth() + 1)}-${p(d.getDate())} ${time}`;
}

function isoToLocalInput(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

function localInputToISO(value) {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

// ---------- 渲染 ----------

async function refresh() {
  currentState = await window.api.getState();
  renderHeader();
  renderBanner();
  renderLists();
}

function renderHeader() {
  els.dateText.textContent = formatHeaderDate(currentState.currentDate);
  els.statsText.textContent = `今日完成 ${currentState.completedCount}/${currentState.total}`;
  const percent = currentState.total ? (currentState.completedCount / currentState.total) * 100 : 0;
  els.progressFill.style.width = `${percent}%`;
  els.btnPin.classList.toggle('active', !!currentState.settings.alwaysOnTop);
}

function renderBanner() {
  const count = currentState.overdueCount;
  if (count > 0) {
    els.overdueBanner.textContent = `你有 ${count} 项任务已逾期`;
    els.overdueBanner.classList.remove('hidden');
  } else {
    els.overdueBanner.classList.add('hidden');
  }
}

function taskHTML(task) {
  const star = task.important ? '<span class="star">★</span>' : '';
  const meta = [];
  if (task.note) meta.push(`<span class="meta-note">${esc(task.note)}</span>`);
  if (task.deadline) meta.push(`<span class="meta-deadline">截止 ${formatDeadline(task.deadline)}</span>`);
  if (task.done && task.completedAt) meta.push(`完成于 ${formatTime(task.completedAt)}`);
  if (!task.done && task.carriedFrom) meta.push(`顺延自 ${task.carriedFrom.slice(5)}`);

  const metaLine = meta.length
    ? `<div class="task-meta">${meta.join('<span class="meta-sep">·</span>')}</div>`
    : '';

  return `
    <div class="task-item status-${task.status}" data-id="${esc(task.id)}">
      <button class="checkbox" title="标记完成">${task.done ? '✓' : ''}</button>
      <div class="task-body">
        <div class="task-title">${star}${esc(task.title)}</div>
        ${metaLine}
      </div>
      <span class="status-dot">${STATUS_TEXT[task.status]}</span>
    </div>`;
}

function renderLists() {
  els.pendingList.innerHTML = currentState.pending.length
    ? currentState.pending.map(taskHTML).join('')
    : '<div class="empty-hint">今天还没有待办任务，添加一条吧</div>';

  els.completedList.innerHTML = currentState.completed.length
    ? currentState.completed.map(taskHTML).join('')
    : '<div class="empty-hint">暂无已完成任务</div>';

  els.completedLabel.textContent = `已完成 (${currentState.completedCount})`;
  els.completedArrow.textContent = completedExpanded ? '▾' : '▸';
  els.completedList.classList.toggle('hidden', !completedExpanded);
}

// ---------- 任务操作 ----------

async function addTask() {
  const title = els.titleInput.value.trim();
  if (!title) {
    els.titleInput.focus();
    return;
  }
  await window.api.addTask({
    title,
    deadline: localInputToISO(els.deadlineInput.value),
    important: els.importantInput.checked
  });
  els.titleInput.value = '';
  els.deadlineInput.value = '';
  els.importantInput.checked = false;
  els.titleInput.focus();
}

function findTask(id) {
  return currentState.pending.find((t) => t.id === id)
    || currentState.completed.find((t) => t.id === id)
    || null;
}

function bindList(list) {
  list.addEventListener('click', (event) => {
    const item = event.target.closest('.task-item');
    if (!item) return;
    if (event.target.closest('.checkbox')) {
      window.api.toggleTask(item.dataset.id);
    }
  });

  list.addEventListener('contextmenu', (event) => {
    const item = event.target.closest('.task-item');
    if (!item) return;
    event.preventDefault();
    const task = findTask(item.dataset.id);
    if (task) showContextMenu(event.clientX, event.clientY, task);
  });
}

// ---------- 右键菜单 ----------

function closeContextMenu() {
  if (contextMenu) {
    contextMenu.remove();
    contextMenu = null;
  }
}

function showContextMenu(x, y, task) {
  closeContextMenu();
  const menu = document.createElement('div');
  menu.className = 'context-menu';
  menu.innerHTML = `
    <button data-action="edit">编辑</button>
    <button data-action="important">${task.important ? '取消重要' : '设为重要'}</button>
    <button data-action="delete" class="danger">删除</button>
  `;
  document.body.appendChild(menu);
  contextMenu = menu;

  // 防止菜单超出窗口边界
  const width = menu.offsetWidth || 130;
  const height = menu.offsetHeight || 96;
  menu.style.left = `${Math.max(2, Math.min(x, window.innerWidth - width - 4))}px`;
  menu.style.top = `${Math.max(2, Math.min(y, window.innerHeight - height - 4))}px`;

  menu.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-action]');
    if (!button) return;
    const action = button.dataset.action;
    closeContextMenu();
    if (action === 'edit') openEditDialog(task);
    else if (action === 'important') window.api.toggleImportant(task.id);
    else if (action === 'delete') openDeleteDialog(task);
  });
}

// ---------- 对话框 ----------

function openDialog(html) {
  closeContextMenu();
  els.dialog.innerHTML = html;
  els.overlay.classList.remove('hidden');
}

function closeDialog() {
  els.overlay.classList.add('hidden');
  els.dialog.innerHTML = '';
}

function openDeleteDialog(task) {
  openDialog(`
    <h2>删除任务</h2>
    <p class="confirm-text">确定要删除「${esc(task.title)}」吗？此操作不可撤销。</p>
    <div class="dialog-actions">
      <button class="btn" data-act="cancel">取消</button>
      <button class="btn danger" data-act="confirm">确认删除</button>
    </div>
  `);
  els.dialog.querySelector('[data-act="cancel"]').onclick = closeDialog;
  els.dialog.querySelector('[data-act="confirm"]').onclick = async () => {
    await window.api.deleteTask(task.id);
    closeDialog();
  };
}

function openEditDialog(task) {
  openDialog(`
    <h2>编辑任务</h2>
    <div class="form-row">
      <label for="editTitle">标题</label>
      <input id="editTitle" type="text" maxlength="120" value="${esc(task.title)}">
    </div>
    <div class="form-row">
      <label for="editNote">备注（可选）</label>
      <textarea id="editNote" placeholder="补充说明…">${esc(task.note)}</textarea>
    </div>
    <div class="form-row">
      <label for="editDeadline">截止时间（可选，留空为全天任务）</label>
      <input id="editDeadline" type="datetime-local" step="60" value="${isoToLocalInput(task.deadline)}">
    </div>
    <label class="check-row"><input id="editImportant" type="checkbox" ${task.important ? 'checked' : ''}> 重要任务（置顶并显示星标）</label>
    <div class="dialog-actions">
      <button class="btn" data-act="cancel">取消</button>
      <button class="btn primary" data-act="save">保存</button>
    </div>
  `);
  els.dialog.querySelector('[data-act="cancel"]').onclick = closeDialog;
  els.dialog.querySelector('[data-act="save"]').onclick = async () => {
    const title = $('editTitle').value.trim();
    if (!title) { $('editTitle').focus(); return; }
    await window.api.updateTask(task.id, {
      title,
      note: $('editNote').value.trim(),
      deadline: localInputToISO($('editDeadline').value),
      important: $('editImportant').checked
    });
    closeDialog();
  };
}

async function openSettingsDialog() {
  const settings = currentState.settings;
  const info = await window.api.getAppInfo();
  openDialog(`
    <h2>设置</h2>
    <div class="form-row">
      <label for="setReminder">提醒提前量</label>
      <select id="setReminder">
        ${[5, 15, 30, 60].map((m) => `<option value="${m}" ${settings.reminderMinutes === m ? 'selected' : ''}>提前 ${m} 分钟</option>`).join('')}
      </select>
    </div>
    <label class="check-row"><input id="setSound" type="checkbox" ${settings.sound ? 'checked' : ''}> 提醒时播放提示音</label>
    <label class="check-row"><input id="setAutoStart" type="checkbox" ${settings.autoStart ? 'checked' : ''}> 开机自动启动</label>
    <label class="check-row"><input id="setTop" type="checkbox" ${settings.alwaysOnTop ? 'checked' : ''}> 窗口始终置顶</label>
    <p class="info-text">数据全部保存在本机，不会上传云端，也无需登录。<br>数据文件：${esc(info.dataPath)}<br>版本：${esc(info.version)}</p>
    <div class="dialog-actions">
      <button class="btn" data-act="test">测试提醒</button>
      <button class="btn" data-act="cancel">取消</button>
      <button class="btn primary" data-act="save">保存</button>
    </div>
  `);
  els.dialog.querySelector('[data-act="test"]').onclick = () => window.api.testNotification();
  els.dialog.querySelector('[data-act="cancel"]').onclick = closeDialog;
  els.dialog.querySelector('[data-act="save"]').onclick = async () => {
    await window.api.updateSettings({
      reminderMinutes: Number($('setReminder').value),
      sound: $('setSound').checked,
      autoStart: $('setAutoStart').checked,
      alwaysOnTop: $('setTop').checked
    });
    closeDialog();
  };
}

async function openHistoryDialog() {
  const dates = await window.api.getHistoryDates();
  openDialog(`
    <h2>历史记录</h2>
    ${dates.length
      ? `<div class="history-dates">${dates.map((d) => `<button class="date-chip" data-date="${d}">${d}</button>`).join('')}</div>
         <div id="historyContent"><div class="empty-hint">点击日期查看当天记录</div></div>`
      : '<div class="empty-hint">暂无历史记录。跨天后，前一天的任务与完成情况会归档到这里。</div>'}
    <div class="dialog-actions">
      <button class="btn" data-act="close">关闭</button>
    </div>
  `);
  els.dialog.querySelector('[data-act="close"]').onclick = closeDialog;

  if (!dates.length) return;
  const chips = Array.from(els.dialog.querySelectorAll('.date-chip'));
  const load = async (key) => {
    chips.forEach((c) => c.classList.toggle('active', c.dataset.date === key));
    const item = await window.api.getHistory(key);
    if (!item) return;
    const content = $('historyContent');
    content.innerHTML = `
      <div class="history-summary">${item.date} · 完成 ${item.completedCount}/${item.total}</div>
      ${item.tasks.length
        ? item.tasks.map((t) => `
            <div class="history-item ${t.done ? 'done' : ''}">
              <span class="h-title">${t.important ? '<span class="star">★</span>' : ''}${esc(t.title)}</span>
              <span class="history-badge ${t.done ? 'done' : 'undone'}">${t.done ? '已完成' : '未完成'}</span>
              <div class="h-meta">
                ${t.note ? `${esc(t.note)} · ` : ''}
                ${t.deadline ? `截止 ${formatTime(t.deadline)} · ` : ''}
                ${t.done && t.completedAt ? `完成于 ${formatTime(t.completedAt)}` : ''}
              </div>
            </div>`).join('')
        : '<div class="empty-hint">当天没有任务</div>'}
    `;
  };
  chips.forEach((chip) => { chip.onclick = () => load(chip.dataset.date); });
  await load(dates[0]);
}

// ---------- 事件绑定 ----------

function bindEvents() {
  els.addBtn.addEventListener('click', addTask);
  els.titleInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') { event.preventDefault(); addTask(); }
  });

  els.completedToggle.addEventListener('click', () => {
    completedExpanded = !completedExpanded;
    renderLists();
  });

  els.btnPin.addEventListener('click', async () => {
    const next = !currentState.settings.alwaysOnTop;
    await window.api.updateSettings({ alwaysOnTop: next });
  });
  els.btnHistory.addEventListener('click', openHistoryDialog);
  els.btnSettings.addEventListener('click', openSettingsDialog);

  els.overlay.addEventListener('click', (event) => {
    if (event.target === els.overlay) closeDialog();
  });
  document.addEventListener('click', (event) => {
    if (contextMenu && !contextMenu.contains(event.target)) closeContextMenu();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') { closeContextMenu(); closeDialog(); }
  });

  bindList(els.pendingList);
  bindList(els.completedList);
}

window.addEventListener('DOMContentLoaded', () => {
  bindEvents();
  window.api.onStateChanged(() => refresh());
  refresh();
});
