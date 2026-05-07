// State
const MODES = {
  focus: { duration: 25 * 60, label: '专注时间' },
  shortBreak: { duration: 5 * 60, label: '短休息' },
  longBreak: { duration: 15 * 60, label: '长休息' }
};

let currentMode = 'focus';
let timeLeft = MODES.focus.duration;
let totalTime = MODES.focus.duration;
let isRunning = false;
let interval = null;
let sessionCount = 0;
let tasks = [];
let stats = loadStats();

// DOM
const timerTime = document.getElementById('timer-time');
const timerLabel = document.getElementById('timer-label');
const btnStart = document.getElementById('btn-start');
const btnReset = document.getElementById('btn-reset');
const sessionCountEl = document.getElementById('session-count');
const modeTabs = document.querySelectorAll('.mode-tab');
const progressFill = document.querySelector('.progress-ring-fill');
const taskInput = document.getElementById('task-input');
const btnAddTask = document.getElementById('btn-add-task');
const taskList = document.getElementById('task-list');
const statPomodoros = document.getElementById('stat-pomodoros');
const statMinutes = document.getElementById('stat-minutes');
const statTasks = document.getElementById('stat-tasks');
const weeklyBars = document.getElementById('weekly-bars');

const CIRCUMFERENCE = 2 * Math.PI * 90; // r=90

// Audio context for alarm sound
let audioCtx = null;

function playAlarm() {
  if (!audioCtx) audioCtx = new AudioContext();
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.connect(gain);
  gain.connect(audioCtx.destination);
  osc.frequency.value = 800;
  osc.type = 'sine';
  gain.gain.value = 0.3;
  osc.start();
  gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 1.5);
  osc.stop(audioCtx.currentTime + 1.5);

  // Second beep
  setTimeout(() => {
    const osc2 = audioCtx.createOscillator();
    const gain2 = audioCtx.createGain();
    osc2.connect(gain2);
    gain2.connect(audioCtx.destination);
    osc2.frequency.value = 1000;
    osc2.type = 'sine';
    gain2.gain.value = 0.3;
    osc2.start();
    gain2.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 1.5);
    osc2.stop(audioCtx.currentTime + 1.5);
  }, 400);
}

// Stats persistence
function todayKey() {
  return new Date().toISOString().slice(0, 10);
}

function loadStats() {
  try {
    const data = localStorage.getItem('pomodoro-stats');
    return data ? JSON.parse(data) : {};
  } catch { return {}; }
}

function saveStats() {
  localStorage.setItem('pomodoro-stats', JSON.stringify(stats));
}

function getTodayStats() {
  const key = todayKey();
  if (!stats[key]) stats[key] = { pomodoros: 0, minutes: 0, tasks: 0 };
  return stats[key];
}

function recordPomodoro() {
  const today = getTodayStats();
  today.pomodoros += 1;
  today.minutes += MODES.focus.duration / 60;
  saveStats();
  updateStatsUI();
}

// Timer
function formatTime(seconds) {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function updateTimerUI() {
  timerTime.textContent = formatTime(timeLeft);
  const progress = 1 - timeLeft / totalTime;
  const offset = CIRCUMFERENCE * (1 - progress);
  progressFill.style.strokeDashoffset = offset;
  document.title = `${formatTime(timeLeft)} - 番茄钟`;
  if (window.pomodoroAPI) {
    window.pomodoroAPI.updateTrayTitle(formatTime(timeLeft));
  }
}

function setMode(mode) {
  currentMode = mode;
  timeLeft = MODES[mode].duration;
  totalTime = MODES[mode].duration;
  timerLabel.textContent = MODES[mode].label;

  document.body.className = '';
  if (mode === 'shortBreak') document.body.classList.add('mode-shortBreak');
  if (mode === 'longBreak') document.body.classList.add('mode-longBreak');

  modeTabs.forEach(tab => tab.classList.toggle('active', tab.dataset.mode === mode));
  stopTimer();
  updateTimerUI();
}

function startTimer() {
  if (isRunning) return;
  isRunning = true;
  btnStart.textContent = '暂停';

  interval = setInterval(() => {
    timeLeft--;
    updateTimerUI();
    if (timeLeft <= 0) {
      completeTimer();
    }
  }, 1000);
}

function stopTimer() {
  isRunning = false;
  btnStart.textContent = '开始';
  clearInterval(interval);
  interval = null;
}

function resetTimer() {
  stopTimer();
  timeLeft = MODES[currentMode].duration;
  totalTime = MODES[currentMode].duration;
  updateTimerUI();
}

function completeTimer() {
  stopTimer();
  playAlarm();

  if (currentMode === 'focus') {
    sessionCount++;
    sessionCountEl.textContent = sessionCount;
    recordPomodoro();

    if (sessionCount % 4 === 0) {
      if (window.pomodoroAPI) window.pomodoroAPI.notify('番茄钟', '完成4个番茄！开始长休息');
      setMode('longBreak');
    } else {
      if (window.pomodoroAPI) window.pomodoroAPI.notify('番茄钟', '专注结束！开始短休息');
      setMode('shortBreak');
    }
  } else {
    if (window.pomodoroAPI) window.pomodoroAPI.notify('番茄钟', '休息结束！开始新的专注');
    setMode('focus');
  }
}

// Tasks
function loadTasks() {
  try {
    const data = localStorage.getItem('pomodoro-tasks');
    return data ? JSON.parse(data) : [];
  } catch { return []; }
}

function saveTasks() {
  localStorage.setItem('pomodoro-tasks', JSON.stringify(tasks));
}

function renderTasks() {
  taskList.innerHTML = '';
  tasks.forEach((task, i) => {
    const li = document.createElement('li');
    li.className = `task-item${task.done ? ' completed' : ''}`;
    li.innerHTML = `
      <div class="task-checkbox" data-index="${i}"></div>
      <span class="task-text">${escapeHtml(task.text)}</span>
      <button class="task-delete" data-index="${i}">×</button>
    `;
    taskList.appendChild(li);
  });
}

function addTask(text) {
  if (!text.trim()) return;
  tasks.unshift({ text: text.trim(), done: false });
  saveTasks();
  renderTasks();
}

function toggleTask(index) {
  tasks[index].done = !tasks[index].done;
  if (tasks[index].done) {
    const today = getTodayStats();
    today.tasks += 1;
    saveStats();
    updateStatsUI();
  }
  saveTasks();
  renderTasks();
}

function deleteTask(index) {
  tasks.splice(index, 1);
  saveTasks();
  renderTasks();
}

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

// Stats UI
function updateStatsUI() {
  const today = getTodayStats();
  statPomodoros.textContent = today.pomodoros;
  statMinutes.textContent = today.minutes;
  statTasks.textContent = today.tasks;
}

function renderWeeklyChart() {
  const days = ['日', '一', '二', '三', '四', '五', '六'];
  const now = new Date();
  let maxPomodoros = 1;
  const weekData = [];

  for (let i = 6; i >= 0; i--) {
    const d = new Date(now);
    d.setDate(d.getDate() - i);
    const key = d.toISOString().slice(0, 10);
    const count = (stats[key] && stats[key].pomodoros) || 0;
    weekData.push({ day: days[d.getDay()], count, isToday: i === 0 });
    if (count > maxPomodoros) maxPomodoros = count;
  }

  weeklyBars.innerHTML = weekData.map(d => {
    const height = Math.max(4, (d.count / maxPomodoros) * 60);
    return `
      <div class="chart-bar-wrapper">
        <div class="chart-bar" style="height:${height}px;${d.isToday ? 'opacity:1' : 'opacity:0.5'}"></div>
        <span class="chart-bar-label">${d.day}</span>
      </div>
    `;
  }).join('');
}

// Event listeners
btnStart.addEventListener('click', () => {
  if (isRunning) stopTimer();
  else startTimer();
});

btnReset.addEventListener('click', resetTimer);

modeTabs.forEach(tab => {
  tab.addEventListener('click', () => setMode(tab.dataset.mode));
});

btnAddTask.addEventListener('click', () => {
  addTask(taskInput.value);
  taskInput.value = '';
});

taskInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    addTask(taskInput.value);
    taskInput.value = '';
  }
});

taskList.addEventListener('click', (e) => {
  if (e.target.classList.contains('task-checkbox')) {
    toggleTask(parseInt(e.target.dataset.index));
  } else if (e.target.classList.contains('task-delete')) {
    deleteTask(parseInt(e.target.dataset.index));
  }
});

// Tray events
if (window.pomodoroAPI) {
  window.pomodoroAPI.onTrayStartFocus(() => {
    setMode('focus');
    startTimer();
  });
  window.pomodoroAPI.onTrayStartBreak(() => {
    setMode('shortBreak');
    startTimer();
  });
}

// Init
tasks = loadTasks();
progressFill.style.strokeDasharray = CIRCUMFERENCE;
updateTimerUI();
renderTasks();
updateStatsUI();
renderWeeklyChart();
