const STORAGE_KEY = 'studyflow_data_v1';

const STATUS_CONFIG = {
  todo: { label: 'Por empezar', weight: 0 },
  progress: { label: 'En progreso', weight: 0.45 },
  review: { label: 'Repasado', weight: 0.8 },
  mastered: { label: 'Dominado', weight: 1 }
};

let state = loadState();
let selectedColor = '#6366f1';
let expandedSubjects = new Set ();

// Estado del temporizador
let timer = {
  mode: 'Pomodoro',
  totalSeconds: 25 * 60,
  remainingSeconds: 25 * 60,
  intervalId: null,
  running: false
};

// Inicialización
document.addEventListener('DOMContentLoaded', () => {
  initTheme();
  bindEvents();
  if (state.subjects.length === 0 && !localStorage.getItem(STORAGE_KEY)) {
    loadDemoData(false);
  }
  renderAll();
});

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch (e) {
    console.error('Error leyendo localStorage:', e);
  }
  return { subjects: [], logs: [], darkMode: false };
}

function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function initTheme() {
  if (state.darkMode) {
    document.body.classList.add('dark');
  }
  updateThemeButton();
}

function updateThemeButton() {
  const isDark = document.body.classList.contains('dark');
  document.getElementById('theme-icon').textContent = isDark ? '☀️' : '🌙';
  document.getElementById('theme-label').textContent = isDark ? 'Modo Claro' : 'Modo Oscuro';
}

function showToast(msg) {
  const toast = document.getElementById('toast');
  toast.textContent = msg;
  toast.classList.add('show');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => toast.classList.remove('show'), 2600);
}

function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

function daysUntil(dateStr) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const target = new Date(dateStr + 'T00:00:00');
  return Math.ceil((target - today) / (1000 * 60 * 60 * 24));
}

function getSubjectStats(subject) {
  const topics = subject.topics || [];
  const totalTopics = topics.length;
  const progress = totalTopics === 0
    ? 0
    : Math.round((topics.reduce((acc, t) => acc + (STATUS_CONFIG[t.status]?.weight || 0), 0) / totalTopics) * 100);

  const minutesStudied = state.logs
    .filter(l => l.subjectId === subject.id)
    .reduce((acc, l) => acc + Number(l.minutes || 0), 0);

  return {
    totalTopics,
    masteredCount: topics.filter(t => t.status === 'mastered').length,
    progress,
    hoursStudied: +(minutesStudied / 60).toFixed(1)
  };
}

// Eventos
function bindEvents() {
  // Navegación
  document.querySelectorAll('.nav-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      const view = btn.dataset.view;
      document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
      document.getElementById(`view-${view}`).classList.add('active');

      const titles = {
        dashboard: ['Panel General', 'Resumen de tu preparación y prioridades de estudio'],
        subjects: ['Asignaturas y Temario', 'Gestiona tus temas, estado de avance y confianza'],
        focus: ['Temporizador y Sesiones', 'Registra bloques Pomodoro o tiempo estudiado']
      };
      document.getElementById('view-title').textContent = titles[view][0];
      document.getElementById('view-subtitle').textContent = titles[view][1];
    });
  });

  // Tema oscuro
  document.getElementById('btn-theme').addEventListener('click', () => {
    document.body.classList.toggle('dark');
    state.darkMode = document.body.classList.contains('dark');
    saveState();
    updateThemeButton();
  });

  // Datos demo, exportar y reiniciar
  document.getElementById('btn-demo').addEventListener('click', () => {
    loadDemoData(true);
    renderAll();
  });

  document.getElementById('btn-export').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `studyflow-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Copia de seguridad descargada');
  });

  document.getElementById('btn-reset').addEventListener('click', () => {
    if (confirm('¿Seguro que quieres borrar todas tus asignaturas y registros?')) {
      state = { subjects: [], logs: [], darkMode: state.darkMode };
      saveState();
      renderAll();
      showToast('Datos reiniciados');
    }
  });

  // Modal Nueva Asignatura
  document.getElementById('btn-new-subject').addEventListener('click', () => openSubjectModal());
  document.querySelectorAll('[data-close]').forEach(btn => {
    btn.addEventListener('click', () => {
      document.getElementById(btn.dataset.close).classList.add('hidden');
    });
  });

  // Selector de color
  document.querySelectorAll('.color-dot').forEach(dot => {
    dot.addEventListener('click', () => {
      document.querySelectorAll('.color-dot').forEach(d => d.classList.remove('active'));
      dot.classList.add('active');
      selectedColor = dot.dataset.color;
    });
  });

  // Guardar Asignatura
  document.getElementById('subject-form').addEventListener('submit', e => {
    e.preventDefault();
    const id = document.getElementById('subject-id').value;
    const name = document.getElementById('subject-name').value.trim();
    const examDate = document.getElementById('subject-date').value;
    const goalHours = Number(document.getElementById('subject-goal').value) || 10;

    if (!name || !examDate) return;

    if (id) {
      const subj = state.subjects.find(s => s.id === id);
      if (subj) {
        subj.name = name;
        subj.examDate = examDate;
        subj.goalHours = goalHours;
        subj.color = selectedColor;
      }
      showToast('Asignatura actualizada');
    } else {
      state.subjects.push({
        id: uid(),
        name,
        examDate,
        goalHours,
        color: selectedColor,
        topics: []
      });
      showToast('Asignatura añadida');
    }

    saveState();
    document.getElementById('subject-modal').classList.add('hidden');
    renderAll();
  });

  // Pomodoro controles
  document.querySelectorAll('.mode-pill').forEach(pill => {
    pill.addEventListener('click', () => {
      pauseTimer();
      document.querySelectorAll('.mode-pill').forEach(p => p.classList.remove('active'));
      pill.classList.add('active');
      const mins = Number(pill.dataset.minutes);
      timer.mode = pill.dataset.mode;
      timer.totalSeconds = mins * 60;
      timer.remainingSeconds = mins * 60;
      document.getElementById('timer-mode-label').textContent = timer.mode;
      updateTimerDisplay();
    });
  });

  document.getElementById('btn-timer-toggle').addEventListener('click', () => {
    timer.running ? pauseTimer() : startTimer();
  });

  document.getElementById('btn-timer-reset').addEventListener('click', () => {
    pauseTimer();
    timer.remainingSeconds = timer.totalSeconds;
    updateTimerDisplay();
  });

  document.getElementById('btn-timer-complete').addEventListener('click', () => {
    const elapsedMins = Math.max(1, Math.round((timer.totalSeconds - timer.remainingSeconds) / 60));
    const subjectId = document.getElementById('timer-subject-select').value;
    if (!subjectId) {
      showToast('Crea primero una asignatura para registrar tiempo');
      return;
    }
    addStudyLog(subjectId, elapsedMins, `Sesión ${timer.mode}`);
    pauseTimer();
    timer.remainingSeconds = timer.totalSeconds;
    updateTimerDisplay();
  });

  // Registro manual
  document.getElementById('manual-log-form').addEventListener('submit', e => {
    e.preventDefault();
    const subjectId = document.getElementById('log-subject').value;
    const minutes = Number(document.getElementById('log-minutes').value);
    const note = document.getElementById('log-note').value.trim();
    if (!subjectId || minutes <= 0) return;

    addStudyLog(subjectId, minutes, note || 'Estudio manual');
    document.getElementById('log-note').value = '';
  });

  // Limpiar todas las sesiones registradas
  document.getElementById('btn-clear-logs').addEventListener('click', () => {
    if (state.logs.length === 0) return;
    if (confirm('¿Borrar todas las sesiones registradas? Las horas acumuladas volverán a 0.')) {
      state.logs = [];
      saveState();
      renderAll();
      showToast('Historial de sesiones borrado');
    }
  });
}

function openSubjectModal(subject = null) {
  const modal = document.getElementById('subject-modal');
  document.getElementById('modal-subject-title').textContent = subject ? 'Editar Asignatura' : 'Nueva Asignatura';
  document.getElementById('subject-id').value = subject ? subject.id : '';
  document.getElementById('subject-name').value = subject ? subject.name : '';

  const defaultDate = new Date();
  defaultDate.setDate(defaultDate.getDate() + 14);
  document.getElementById('subject-date').value = subject ? subject.examDate : defaultDate.toISOString().slice(0, 10);
  document.getElementById('subject-goal').value = subject ? subject.goalHours : 20;

  selectedColor = subject ? subject.color : '#6366f1';
  document.querySelectorAll('.color-dot').forEach(d => {
    d.classList.toggle('active', d.dataset.color === selectedColor);
  });

  modal.classList.remove('hidden');
}

// Lógica Pomodoro
function startTimer() {
  if (timer.running) return;
  timer.running = true;
  document.getElementById('btn-timer-toggle').textContent = 'Pausar';

  timer.intervalId = setInterval(() => {
    if (timer.remainingSeconds > 0) {
      timer.remainingSeconds--;
      updateTimerDisplay();
    } else {
      pauseTimer();
      playBeep();
      if (timer.mode === 'Pomodoro') {
        const subjectId = document.getElementById('timer-subject-select').value;
        if (subjectId) {
          addStudyLog(subjectId, Math.round(timer.totalSeconds / 60), 'Pomodoro completado');
        }
      } else {
        showToast('¡Descanso terminado!');
      }
      timer.remainingSeconds = timer.totalSeconds;
      updateTimerDisplay();
    }
  }, 1000);
}

function pauseTimer() {
  timer.running = false;
  clearInterval(timer.intervalId);
  document.getElementById('btn-timer-toggle').textContent = 'Iniciar';
}

function updateTimerDisplay() {
  const mins = String(Math.floor(timer.remainingSeconds / 60)).padStart(2, '0');
  const secs = String(timer.remainingSeconds % 60).padStart(2, '0');
  document.getElementById('timer-clock').textContent = `${mins}:${secs}`;

  const circumference = 641;
  const fraction = timer.remainingSeconds / timer.totalSeconds;
  const offset = circumference * (1 - fraction);
  document.getElementById('timer-progress-ring').style.strokeDashoffset = offset;
}

function playBeep() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(660, ctx.currentTime);
    gain.gain.setValueAtTime(0.15, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.6);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.6);
  } catch (_) {}
}

function addStudyLog(subjectId, minutes, note) {
  state.logs.unshift({
    id: uid(),
    subjectId,
    minutes: Number(minutes),
    note,
    date: new Date().toISOString()
  });
  saveState();
  renderAll();
  showToast(`+${minutes} min registrados`);
}

// Renderizado General
function renderAll() {
  renderDashboard();
  renderSubjects();
  renderFocusSelectorsAndLogs();
  updateTimerDisplay();
}

function renderDashboard() {
  const allTopics = state.subjects.flatMap(s => s.topics || []);
  const totalTopics = allTopics.length;

  const avgProgress = totalTopics === 0
    ? 0
    : Math.round((allTopics.reduce((acc, t) => acc + (STATUS_CONFIG[t.status]?.weight || 0), 0) / totalTopics) * 100);

  document.getElementById('kpi-progress').textContent = `${avgProgress}%`;
  document.getElementById('kpi-topics-count').textContent = `${totalTopics} temas`;
  document.getElementById('kpi-progress-bar').style.width = `${avgProgress}%`;

  const totalMinutes = state.logs.reduce((acc, l) => acc + Number(l.minutes || 0), 0);
  const todayStr = new Date().toISOString().slice(0, 10);
  const todayMinutes = state.logs
    .filter(l => l.date.slice(0, 10) === todayStr)
    .reduce((acc, l) => acc + Number(l.minutes || 0), 0);

  document.getElementById('kpi-hours').textContent = `${(totalMinutes / 60).toFixed(1)} h`;
  document.getElementById('kpi-today').textContent = `Hoy: ${todayMinutes} min`;

  // Próximo examen
  const upcoming = [...state.subjects]
    .map(s => ({ ...s, days: daysUntil(s.examDate) }))
    .filter(s => s.days >= 0)
    .sort((a, b) => a.days - b.days);

  if (upcoming.length > 0) {
    const next = upcoming[0];
    document.getElementById('kpi-next-days').textContent = next.days === 0 ? '¡Hoy!' : `${next.days} días`;
    document.getElementById('kpi-next-subject').textContent = next.name;
    document.getElementById('kpi-next-date').textContent = `Fecha: ${new Date(next.examDate + 'T00:00:00').toLocaleDateString('es-ES')}`;
  } else {
    document.getElementById('kpi-next-days').textContent = '—';
    document.getElementById('kpi-next-subject').textContent = 'Sin próximos';
    document.getElementById('kpi-next-date').textContent = 'Añade un examen futuro';
  }

  // Confianza media
  const avgConf = totalTopics === 0
    ? 0
    : +(allTopics.reduce((acc, t) => acc + (t.confidence || 1), 0) / totalTopics).toFixed(1);
  document.getElementById('kpi-confidence').textContent = `${avgConf} / 5`;
  const roundedStars = Math.round(avgConf);
  document.getElementById('kpi-stars').textContent = '★'.repeat(roundedStars) + '☆'.repeat(5 - roundedStars);

  // Lista resumen de asignaturas
  const listEl = document.getElementById('dashboard-subjects-list');
  if (state.subjects.length === 0) {
    listEl.innerHTML = `<div class="empty-state">No hay asignaturas todavía. Pulsa <strong>+ Nueva Asignatura</strong> para empezar.</div>`;
  } else {
    const sorted = [...state.subjects].sort((a, b) => daysUntil(a.examDate) - daysUntil(b.examDate));
    listEl.innerHTML = sorted.map(s => {
      const stats = getSubjectStats(s);
      const d = daysUntil(s.examDate);
      const dLabel = d < 0 ? 'Finalizado' : d === 0 ? 'Hoy' : `En ${d}d`;
      return `
        <div class="summary-item">
          <div class="summary-top">
            <span class="subject-tag"><span class="dot" style="background:${s.color}"></span>${escapeHtml(s.name)}</span>
            <span class="days-pill ${d >= 0 && d <= 5 ? 'urgent' : ''}">${dLabel}</span>
          </div>
          <div class="progress-track">
            <div class="progress-fill" style="width:${stats.progress}%; background:${s.color}"></div>
          </div>
          <div class="summary-meta">
            <span>Temario: ${stats.progress}% (${stats.masteredCount}/${stats.totalTopics} dominados)</span>
            <span>${stats.hoursStudied}h / ${s.goalHours}h</span>
          </div>
        </div>
      `;
    }).join('');
  }

  // Foco recomendado (prioriza exámenes cercanos + baja confianza + no dominados)
  const recEl = document.getElementById('recommended-list');
  const candidates = [];
  state.subjects.forEach(s => {
    const d = Math.max(1, daysUntil(s.examDate));
    (s.topics || []).forEach(t => {
      if (t.status !== 'mastered') {
        const score = (6 - (t.confidence || 1)) * 10 + (1 / d) * 40 + (t.status === 'todo' ? 8 : 0);
        candidates.push({ subject: s, topic: t, days: daysUntil(s.examDate), score });
      }
    });
  });

  candidates.sort((a, b) => b.score - a.score);
  const topRecs = candidates.slice(0, 5);

  if (topRecs.length === 0) {
    recEl.innerHTML = `<div class="empty-state">¡Todo al día! No tienes temas pendientes por dominar.</div>`;
  } else {
    recEl.innerHTML = topRecs.map(item => `
      <div class="rec-item">
        <div class="rec-info">
          <strong>${escapeHtml(item.topic.title)}</strong>
          <span>${escapeHtml(item.subject.name)} · Confianza ${item.topic.confidence}/5</span>
        </div>
        <span class="kpi-badge" style="background:${item.subject.color}22; color:${item.subject.color}">
          ${STATUS_CONFIG[item.topic.status].label}
        </span>
      </div>
    `).join('');
  }
}

function renderSubjects() {
  const container = document.getElementById('subjects-container');
  if (state.subjects.length === 0) {
    container.innerHTML = `<div class="empty-state" style="grid-column:1/-1">Aún no has creado asignaturas. Añade una para desglosar sus temas.</div>`;
    return;
  }

  container.innerHTML = state.subjects.map(s => {
    const stats = getSubjectStats(s);
    const d = daysUntil(s.examDate);
    const dateFormatted = new Date(s.examDate + 'T00:00:00').toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });
    const isExpanded = expandedSubjects.has(s.id);

    const topicsHtml = (s.topics || []).map(t => `
      <div class="topic-row">
        <div class="topic-top">
          <span class="topic-name">${escapeHtml(t.title)}</span>
          <button class="icon-btn del" data-del-topic="${t.id}" data-subj="${s.id}" title="Eliminar tema">&times;</button>
        </div>
        <div class="topic-controls">
          <select class="status-select" data-status-topic="${t.id}" data-subj="${s.id}">
            ${Object.entries(STATUS_CONFIG).map(([key, cfg]) =>
              `<option value="${key}" ${t.status === key ? 'selected' : ''}>${cfg.label}</option>`
            ).join('')}
          </select>
          <div class="star-rating">
            ${[1, 2, 3, 4, 5].map(star => `
              <button type="button" class="star-btn ${star <= t.confidence ? 'filled' : ''}"
                data-rate-topic="${t.id}" data-subj="${s.id}" data-val="${star}">★</button>
            `).join('')}
          </div>
        </div>
      </div>
    `).join('');

    return `
      <article class="subject-card ${isExpanded ? '' : 'collapsed'}">
        <div class="subject-card-bar" style="background:${s.color}"></div>
        <div class="subject-card-body">
          <div class="subject-card-summary" data-toggle-subj="${s.id}">
            <div>
              <h3>${escapeHtml(s.name)}</h3>
              <span class="hint">Examen: ${dateFormatted} (${d >= 0 ? `en ${d} días` : 'pasado'})</span>
            </div>
            <button type="button" class="subject-toggle-btn" title="${isExpanded ? 'Encoger' : 'Desplegar'}">
              ${isExpanded ? '▲' : '▼'}
            </button>
          </div>

          <div class="subject-collapsible" style="display:${isExpanded ? 'flex' : 'none'}; flex-direction:column; gap:1rem;">
            <div class="subject-card-header">
              <span class="hint">Acciones de asignatura</span>
              <div class="icon-actions">
                <button class="icon-btn" data-edit-subj="${s.id}" title="Editar">✎</button>
                <button class="icon-btn del" data-del-subj="${s.id}" title="Eliminar">🗑</button>
              </div>
            </div>

            <div class="subject-stats">
              <span>Progreso: <strong>${stats.progress}%</strong></span>
              <span>Estudio: <strong>${stats.hoursStudied}h / ${s.goalHours}h</strong></span>
            </div>

            <div class="topics-list">
              ${topicsHtml || '<span class="hint">Sin temas añadidos aún.</span>'}
            </div>

            <form class="add-topic-form" data-add-topic-form="${s.id}">
              <input type="text" placeholder="Nuevo tema (ej. Tema 3: Redes)..." required />
              <button type="submit" class="secondary-btn">+</button>
            </form>
          </div>
        </div>
      </article>
    `;
  }).join('');

  container.querySelectorAll('[data-toggle-subj]').forEach(el => {
    el.addEventListener('click', () => {
      const id = el.dataset.toggleSubj;
      if (expandedSubjects.has(id)) {
        expandedSubjects.delete(id);
      } else {
        expandedSubjects.add(id);
      }
      renderSubjects();
    });
  });

  container.querySelectorAll('[data-edit-subj]').forEach(btn => {
    btn.addEventListener('click', () => {
      const subj = state.subjects.find(s => s.id === btn.dataset.editSubj);
      if (subj) openSubjectModal(subj);
    });
  });

  container.querySelectorAll('[data-del-subj]').forEach(btn => {
    btn.addEventListener('click', () => {
      if (confirm('¿Eliminar esta asignatura y todos sus temas?')) {
        expandedSubjects.delete(btn.dataset.delSubj);
        state.subjects = state.subjects.filter(s => s.id !== btn.dataset.delSubj);
        saveState();
        renderAll();
        showToast('Asignatura eliminada');
      }
    });
  });

  container.querySelectorAll('[data-add-topic-form]').forEach(form => {
    form.addEventListener('submit', e => {
      e.preventDefault();
      const input = form.querySelector('input');
      const title = input.value.trim();
      if (!title) return;
      const subj = state.subjects.find(s => s.id === form.dataset.addTopicForm);
      if (subj) {
        subj.topics.push({ id: uid(), title, status: 'todo', confidence: 2 });
        saveState();
        renderAll();
      }
    });
  });

  container.querySelectorAll('[data-status-topic]').forEach(sel => {
    sel.addEventListener('change', () => {
      const subj = state.subjects.find(s => s.id === sel.dataset.subj);
      const topic = subj?.topics.find(t => t.id === sel.dataset.statusTopic);
      if (topic) {
        topic.status = sel.value;
        saveState();
        renderDashboard();
        renderSubjects();
      }
    });
  });

  container.querySelectorAll('[data-rate-topic]').forEach(btn => {
    btn.addEventListener('click', () => {
      const subj = state.subjects.find(s => s.id === btn.dataset.subj);
      const topic = subj?.topics.find(t => t.id === btn.dataset.rateTopic);
      if (topic) {
        topic.confidence = Number(btn.dataset.val);
        saveState();
        renderDashboard();
        renderSubjects();
      }
    });
  });

  container.querySelectorAll('[data-del-topic]').forEach(btn => {
    btn.addEventListener('click', () => {
      const subj = state.subjects.find(s => s.id === btn.dataset.subj);
      if (subj) {
        subj.topics = subj.topics.filter(t => t.id !== btn.dataset.delTopic);
        saveState();
        renderAll();
      }
    });
  });
}

function renderFocusSelectorsAndLogs() {
  const options = state.subjects.length === 0
    ? '<option value="">Crea una asignatura primero</option>'
    : state.subjects.map(s => `<option value="${s.id}">${escapeHtml(s.name)}</option>`).join('');

  document.getElementById('timer-subject-select').innerHTML = options;
  document.getElementById('log-subject').innerHTML = options;

  const historyEl = document.getElementById('sessions-history');
  document.getElementById('logs-total-count').textContent = `${state.logs.length} registros`;

  if (state.logs.length === 0) {
    historyEl.innerHTML = `<div class="empty-state">Aún no has registrado sesiones de estudio.</div>`;
    return;
  }

  historyEl.innerHTML = state.logs.slice(0, 20).map(log => {
    const subj = state.subjects.find(s => s.id === log.subjectId);
    const dateStr = new Date(log.date).toLocaleDateString('es-ES', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
    return `
      <div class="session-item">
        <div class="session-meta">
          <strong>${subj ? escapeHtml(subj.name) : 'Asignatura eliminada'} — ${escapeHtml(log.note)}</strong>
          <span>${dateStr}</span>
        </div>
        <div style="display:flex; align-items:center; gap:0.45rem;">
          <span class="kpi-badge accent">+${log.minutes} min</span>
          <button type="button" class="icon-btn del" data-del-log="${log.id}" title="Borrar sesión">&times;</button>
        </div>
      </div>
    `;
  }).join('');

  historyEl.querySelectorAll('[data-del-log]').forEach(btn => {
    btn.addEventListener('click', () => {
      state.logs = state.logs.filter(l => l.id !== btn.dataset.delLog);
      saveState();
      renderAll();
      showToast('Sesión eliminada');
    });
  });
}

function loadDemoData(notify = true) {
  const plusDays = n => {
    const d = new Date();
    d.setDate(d.getDate() + n);
    return d.toISOString().slice(0, 10);
  };

  const s1 = uid(), s2 = uid(), s3 = uid();
  state.subjects = [
    {
      id: s1,
      name: 'Cálculo Multivariable',
      examDate: plusDays(6),
      goalHours: 25,
      color: '#6366f1',
      topics: [
        { id: uid(), title: 'Tema 1: Límites y continuidad en Rn', status: 'mastered', confidence: 5 },
        { id: uid(), title: 'Tema 2: Derivadas parciales y gradiente', status: 'review', confidence: 4 },
        { id: uid(), title: 'Tema 3: Integrales dobles y triples', status: 'progress', confidence: 2 },
        { id: uid(), title: 'Tema 4: Teoremas de Green y Stokes', status: 'todo', confidence: 1 }
      ]
    },
    {
      id: s2,
      name: 'Bases de Datos Avanzadas',
      examDate: plusDays(12),
      goalHours: 18,
      color: '#10b981',
      topics: [
        { id: uid(), title: 'Tema 1: Normalización y diseño relacional', status: 'mastered', confidence: 5 },
        { id: uid(), title: 'Tema 2: Optimización de consultas e índices', status: 'review', confidence: 3 },
        { id: uid(), title: 'Tema 3: Transacciones y concurrencia ACID', status: 'progress', confidence: 3 }
      ]
    },
    {
      id: s3,
      name: 'Sistemas Operativos',
      examDate: plusDays(19),
      goalHours: 22,
      color: '#f59e0b',
      topics: [
        { id: uid(), title: 'Tema 1: Planificación de procesos e hilos', status: 'review', confidence: 4 },
        { id: uid(), title: 'Tema 2: Gestión de memoria virtual', status: 'todo', confidence: 2 }
      ]
    }
  ];

  state.logs = [
    { id: uid(), subjectId: s1, minutes: 50, note: 'Ejercicios de integrales dobles', date: new Date().toISOString() },
    { id: uid(), subjectId: s2, minutes: 45, note: 'Repaso de índices B+ Tree', date: new Date(Date.now() - 86400000).toISOString() },
    { id: uid(), subjectId: s1, minutes: 75, note: 'Simulacro parcial año anterior', date: new Date(Date.now() - 172800000).toISOString() }
  ];

  saveState();
  if (notify) showToast('Datos de ejemplo cargados');
}

function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, m => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[m]));
}