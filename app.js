const firebaseConfig = {
  apiKey: "AIzaSyAF0b0Qn5D2dQT5XJfhCJpIWmt2W2LQqq0",
  authDomain: "fina-12013.firebaseapp.com",
  projectId: "fina-12013",
  storageBucket: "fina-12013.firebasestorage.app",
  messagingSenderId: "110726965007",
  appId: "1:110726965007:web:4587c6c225deb25f7a007a",
  measurementId: "G-NH3PVYFDZJ"
};

let fbApp = null;
let fbAuth = null;
let fbDb = null;
let currentUser = null;
let currentUserRole = 'usuario';
let authMode = 'login';
let syncTimer = null;
let isApplyingRemote = false;

try {
  if (window.firebase) {
    fbApp = firebase.initializeApp(firebaseConfig);
    fbAuth = firebase.auth();
    fbDb = firebase.firestore();
  }
} catch (e) {}

function normalizeUserEmail(input) {
  const clean = (input || '').trim().toLowerCase();
  if (!clean) return '';
  if (clean.includes('@')) return clean;
  const slug = clean.replace(/[^a-z0-9._-]/g, '');
  return slug + '@controle.app';
}

function setAuthMode(mode) {
  authMode = mode;
  document.getElementById('auth-tab-login').classList.toggle('active', mode === 'login');
  document.getElementById('auth-tab-signup').classList.toggle('active', mode === 'signup');
  document.getElementById('auth-name-wrap').classList.toggle('hidden', mode !== 'signup');
  document.getElementById('auth-submit-btn').textContent = mode === 'signup' ? 'Criar Conta e Entrar' : 'Entrar';
  document.getElementById('auth-msg').textContent = '';
}

function showAuthScreen(show) {
  const el = document.getElementById('auth-screen');
  if (!el) return;
  el.classList.toggle('hidden', !show);
}

async function handleAuthSubmit(ev) {
  ev.preventDefault();
  if (!fbAuth) {
    document.getElementById('auth-msg').textContent = 'Firebase não carregou. Verifique sua internet.';
    return;
  }
  const emailRaw = document.getElementById('auth-email').value.trim();
  const pass = document.getElementById('auth-pass').value;
  const name = document.getElementById('auth-name').value.trim();
  const email = normalizeUserEmail(emailRaw);
  const msgEl = document.getElementById('auth-msg');
  const btn = document.getElementById('auth-submit-btn');

  msgEl.textContent = '';
  btn.disabled = true;
  const rememberEl = document.getElementById('auth-remember');
  const shouldRemember = !rememberEl || rememberEl.checked;
  try {
    if (firebase.auth && firebase.auth.Auth && firebase.auth.Auth.Persistence) {
      await fbAuth.setPersistence(
        shouldRemember ? firebase.auth.Auth.Persistence.LOCAL : firebase.auth.Auth.Persistence.SESSION
      );
    }
    if (shouldRemember) {
      localStorage.setItem('cf_saved_email', emailRaw);
    } else {
      localStorage.removeItem('cf_saved_email');
    }
    if (authMode === 'signup') {
      const cred = await fbAuth.createUserWithEmailAndPassword(email, pass);
      if (name && cred.user) {
        await cred.user.updateProfile({ displayName: name });
      }
      showToast('Conta criada com sucesso!');
    } else {
      await fbAuth.signInWithEmailAndPassword(email, pass);
      showToast('Bem-vindo de volta!');
    }
    document.getElementById('auth-pass').value = '';
  } catch (err) {
    const code = err && err.code ? err.code : '';
    if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
      msgEl.textContent = 'Nome/e-mail ou senha incorretos.';
    } else if (code === 'auth/email-already-in-use') {
      msgEl.textContent = 'Este usuário já existe. Use a aba Entrar.';
    } else if (code === 'auth/weak-password') {
      msgEl.textContent = 'A senha precisa ter pelo menos 6 caracteres.';
    } else {
      msgEl.textContent = 'Erro ao entrar: ' + (err.message || code);
    }
  } finally {
    btn.disabled = false;
  }
}

async function logoutUser() {
  try {
    if (fbAuth) await fbAuth.signOut();
    localStorage.removeItem('cf_has_session');
    const am = document.getElementById('account-modal'); if (am) am.classList.add('hidden');
    showAuthScreen(true);
    showToast('Você saiu da conta.');
  } catch (e) {}
}

function setSyncStatus(text) {
  const el = document.getElementById('cfg-sync-status');
  if (el) el.textContent = text;
}

function scheduleCloudSave() {
  if (!fbDb || !currentUser || isApplyingRemote) return;
  clearTimeout(syncTimer);
  setSyncStatus('Salvando...');
  syncTimer = setTimeout(async () => {
    try {
      await fbDb.collection('usuarios').doc(currentUser.uid).set({
        state: state,
        displayName: currentUser.displayName || currentUser.email || '',
        updatedAt: firebase.firestore.FieldValue.serverTimestamp()
      }, { merge: true });
      setSyncStatus('Sincronizado na nuvem');
    } catch (e) {
      setSyncStatus('Salvo local (offline)');
    }
  }, 600);
}

async function loadCloudData(user) {
  if (!fbDb || !user) return;
  setSyncStatus('Carregando...');
  try {
    const docRef = fbDb.collection('usuarios').doc(user.uid);
    const snap = await docRef.get();
    if (snap.exists) {
      const data = snap.data() || {};
      currentUserRole = data.role === 'admin' ? 'admin' : 'usuario';
      // Ensure role & email fields exist in Firestore so you can see/edit them easily in the console
      if (!data.role || !data.email) {
        await docRef.set({
          role: currentUserRole,
          email: user.email || '',
          displayName: user.displayName || data.displayName || user.email || ''
        }, { merge: true });
      }
      if (data.state) {
        isApplyingRemote = true;
        state = Object.assign(cloneDefaults(), data.state);
        localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
        isApplyingRemote = false;
        renderAll();
      }
      updateAccountUI();
      setSyncStatus('Sincronizado na nuvem');
    } else {
      currentUserRole = 'usuario';
      // Primeira vez na nuvem: cria o documento com role: 'usuario' (você pode mudar para 'admin' no console do Firebase)
      await docRef.set({
        state: state,
        displayName: user.displayName || user.email || '',
        email: user.email || '',
        role: 'usuario',
        createdAt: firebase.firestore.FieldValue.serverTimestamp(),
        updatedAt: firebase.firestore.FieldValue.serverTimestamp()
      }, { merge: true });
      updateAccountUI();
      setSyncStatus('Perfil criado na nuvem');
    }
  } catch (e) {
    setSyncStatus('Salvo local (offline)');
  }
}

function updateAccountUI() {
  const hdrName = document.getElementById('hdr-user-name');
  const accName = document.getElementById('acc-user-name');
  const accEmail = document.getElementById('acc-user-email');
  const accRole = document.getElementById('acc-user-role');
  const adminPanel = document.getElementById('admin-panel');

  if (currentUser) {
    const fullName = currentUser.displayName || (currentUser.email ? currentUser.email.split('@')[0] : 'Conta');
    const shortName = fullName.split(' ')[0];
    if (hdrName) hdrName.textContent = currentUserRole === 'admin' ? ('🛡️ ' + shortName) : shortName;
    if (accName) accName.textContent = fullName;
    if (accEmail) accEmail.textContent = currentUser.email || '';
    if (accRole) accRole.textContent = currentUserRole === 'admin' ? 'Administrador (admin)' : 'Usuário normal (usuario)';
    if (adminPanel) adminPanel.classList.toggle('hidden', currentUserRole !== 'admin');
  } else {
    if (hdrName) hdrName.textContent = 'Conta';
    if (accName) accName.textContent = 'Desconectado';
    if (accEmail) accEmail.textContent = '';
    if (accRole) accRole.textContent = '—';
    if (adminPanel) adminPanel.classList.add('hidden');
  }
}

function openAccountModal() {
  updateAccountUI();
  const modal = document.getElementById('account-modal');
  if (modal) modal.classList.remove('hidden');
  if (currentUserRole === 'admin') {
    loadAdminUsers();
  }
}

async function loadAdminUsers() {
  const listEl = document.getElementById('admin-users-list');
  if (!listEl || !fbDb || currentUserRole !== 'admin') return;
  listEl.innerHTML = '<p style="color:var(--muted);font-size:0.85rem">Carregando usuários...</p>';
  try {
    const snap = await fbDb.collection('usuarios').get();
    if (snap.empty) {
      listEl.innerHTML = '<p style="color:var(--muted);font-size:0.85rem">Nenhum usuário encontrado.</p>';
      return;
    }
    const rows = [];
    snap.forEach((doc) => {
      const d = doc.data() || {};
      const r = d.role === 'admin' ? 'admin' : 'usuario';
      rows.push(
        '<div class="admin-user-row">' +
          '<div style="min-width:0">' +
            '<strong>' + (d.displayName || 'Sem nome') + '</strong>' +
            '<div style="color:var(--muted);font-size:0.78rem;overflow:hidden;text-overflow:ellipsis">' + (d.email || doc.id) + '</div>' +
          '</div>' +
          '<span class="role-chip ' + (r === 'admin' ? 'admin' : '') + '">' + r + '</span>' +
        '</div>'
      );
    });
    listEl.innerHTML = rows.join('');
  } catch (e) {
    listEl.innerHTML = '<p style="color:var(--danger);font-size:0.85rem">Sem permissão para listar. Verifique as regras do Firestore.</p>';
  }
}

const STORAGE_KEY = 'caderneta_financeira_v1';

const defaultState = {
  income15: 0,
  income30: 0,
  incomeExtra: 0,
  expenses: [],
  extraItems: [],
  salaryCurrent: 0,
  salaryMinCurrent: 1518,
  salaryMinNext: 1621,
  adjustmentPct: 6.5,
  installments: 12,
  monthlyRule: 250,
  strategyMode: 'equilibrada',
  goals: [],
  pinEnabled: false,
  pinHash: '',
  lastBackup: null
};

function cloneDefaults() {
  return JSON.parse(JSON.stringify(defaultState));
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return cloneDefaults();
    return Object.assign(cloneDefaults(), JSON.parse(raw));
  } catch (e) {
    return cloneDefaults();
  }
}

let state = loadState();
state.pinEnabled = false;
let deferredPrompt = null;
let pinBuffer = '';
let confettiParticles = [];
let activeDepositGoalId = null;
let addFormOpen = false;
let expensesListOpen = false;

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (e) {}
  scheduleCloudSave();
}

function fmtBRL(val) {
  return (Number(val) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function showToast(msg) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => el.classList.add('hidden'), 2800);
}

// Splash Screen
function closeSplash() {
  const splash = document.getElementById('splash-screen');
  if (splash) {
    splash.classList.add('hidden');
    splash.style.display = 'none';
  }
}
window.closeSplash = closeSplash;

function runSplashCanvas() {
  const canvas = document.getElementById('splash-canvas');
  if (!canvas || !canvas.getContext) return;
  const ctx = canvas.getContext('2d');
  const start = performance.now();
  const coins = Array.from({ length: 12 }, (_, i) => ({
    x: 30 + (i * 25) % 270,
    y: -20 - i * 18,
    r: 10 + (i % 3) * 4,
    speed: 1.6 + (i % 4) * 0.45
  }));

  function frame(now) {
    const splash = document.getElementById('splash-screen');
    if (!splash || splash.classList.contains('hidden')) return;
    const elapsed = now - start;
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    const heights = [45, 78, 115, 152];
    heights.forEach((h, idx) => {
      const progress = Math.min(1, elapsed / (650 + idx * 140));
      const curH = h * progress;
      ctx.fillStyle = 'rgba(255,255,255,0.28)';
      ctx.fillRect(68 + idx * 52, 200 - curH, 34, curH);
    });

    coins.forEach((c) => {
      c.y += c.speed;
      if (c.y > 240) c.y = -20;
      ctx.beginPath();
      ctx.arc(c.x, c.y, c.r, 0, Math.PI * 2);
      ctx.fillStyle = '#facc15';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#fef08a';
      ctx.stroke();
    });

    const maxSplash = localStorage.getItem('cf_has_session') === '1' ? 450 : 1800;
    if (elapsed < maxSplash) {
      requestAnimationFrame(frame);
    } else {
      closeSplash();
    }
  }
  requestAnimationFrame(frame);
}

// PIN Lock
function hashPin(pin) {
  let h = 2166136261;
  for (let i = 0; i < pin.length; i++) {
    h ^= pin.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return String(h >>> 0);
}

function openPinLockIfNeeded() { return; }
function _unusedOpenPinLock() {
  if (state.pinEnabled && state.pinHash) {
    pinBuffer = '';
    updatePinDots();
    const msg = document.getElementById('pin-msg');
    if (msg) msg.textContent = '';
    const lock = document.getElementById('pin-lock');
    if (lock) lock.classList.remove('hidden');
  }
}

function lockNow() {
  if (!state.pinEnabled || !state.pinHash) {
    showToast('Ative o PIN em Configurações para bloquear.');
    return;
  }
  pinBuffer = '';
  updatePinDots();
  const msg = document.getElementById('pin-msg');
  if (msg) msg.textContent = '';
  const lock = document.getElementById('pin-lock');
  if (lock) lock.classList.remove('hidden');
}

function updatePinDots() {
  for (let i = 0; i < 4; i++) {
    const dot = document.getElementById('pin-dot-' + i);
    if (dot) dot.classList.toggle('filled', i < pinBuffer.length);
  }
}

function pressPinKey(k) {
  if (k === 'clear') {
    pinBuffer = '';
    updatePinDots();
    return;
  }
  if (k === 'back') {
    pinBuffer = pinBuffer.slice(0, -1);
    updatePinDots();
    return;
  }
  if (pinBuffer.length >= 4) return;
  pinBuffer += k;
  updatePinDots();

  if (pinBuffer.length === 4) {
    if (hashPin(pinBuffer) === state.pinHash) {
      const lock = document.getElementById('pin-lock');
      if (lock) lock.classList.add('hidden');
      pinBuffer = '';
      showToast('Acesso liberado!');
    } else {
      const msg = document.getElementById('pin-msg');
      if (msg) msg.textContent = 'PIN incorreto. Tente novamente.';
      setTimeout(() => {
        pinBuffer = '';
        updatePinDots();
      }, 300);
    }
  }
}

// Tabs (Bottom Nav + Header Brand goes to home)
function switchTab(tabName) {
  document.querySelectorAll('.bottom-btn').forEach((b) => b.classList.toggle('active', b.dataset.tab === tabName));
  document.querySelectorAll('.tab-panel').forEach((p) => p.classList.toggle('hidden', p.id !== 'panel-' + tabName));
  window.scrollTo({ top: 0, behavior: 'smooth' });
  renderAll();
}

// Collapsible Add Form & Expenses List
function setAddFormOpen(open) {
  addFormOpen = open;
  const body = document.getElementById('add-expense-collapse');
  const arrow = document.getElementById('add-form-arrow');
  if (body) body.classList.toggle('hidden', !open);
  if (arrow) arrow.textContent = open ? '▴' : '▾';
}

function toggleAddForm() {
  setAddFormOpen(!addFormOpen);
}

function setExpensesListOpen(open) {
  expensesListOpen = open;
  const body = document.getElementById('expenses-list-collapse');
  const arrow = document.getElementById('exp-list-arrow');
  if (body) body.classList.toggle('hidden', !open);
  if (arrow) arrow.textContent = open ? '▾' : '▸';
}

function toggleExpensesList() {
  setExpensesListOpen(!expensesListOpen);
}

function getTotalIncome() {
  return (Number(state.income15) || 0) + (Number(state.income30) || 0) + (Number(state.incomeExtra) || 0);
}

function getTotalExpenses() {
  return state.expenses.reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
}

function getTotalDepositsReal() {
  return state.goals.reduce((sum, g) => {
    const histSum = (g.history || []).reduce((s, h) => s + (Number(h.amount) || 0), 0);
    return sum + histSum;
  }, 0);
}

function getMarginInfo() {
  const income = getTotalIncome();
  const expenses = getTotalExpenses();
  const surplus = income - expenses;
  const safeBase = Math.max(0, surplus);
  return {
    income,
    expenses,
    surplus,
    segura: safeBase * 0.3,
    equilibrada: safeBase * 0.5,
    agressiva: safeBase * 0.7
  };
}

// Tab 1: Expenses
function addExpense(ev) {
  ev.preventDefault();
  const desc = document.getElementById('exp-desc').value.trim();
  const amount = parseFloat(document.getElementById('exp-amount').value);
  const payday = document.getElementById('exp-payday').value;
  if (!desc || isNaN(amount) || amount <= 0) return;

  state.expenses.unshift({ id: Date.now(), desc, amount, payday, paid: false });
  saveState();
  document.getElementById('exp-desc').value = '';
  document.getElementById('exp-amount').value = '';
  setAddFormOpen(false);
  renderAll();
  showToast('Gasto adicionado!');
}

function toggleExpensePaid(id) {
  const item = state.expenses.find((e) => e.id === id);
  if (!item) return;
  item.paid = !item.paid;
  saveState();
  renderExpenses();
  showToast(item.paid ? 'Marcado como pago!' : 'Desmarcado como pendente.');
}

function deleteExpense(id) {
  state.expenses = state.expenses.filter((e) => e.id !== id);
  saveState();
  renderAll();
  showToast('Gasto removido.');
}

function shareWhatsApp() {
  const m = getMarginInfo();
  const rule = Number(state.monthlyRule) || 0;
  const lines = [
    '📒 *Controle Financeiro - Resumo*',
    '• Rec. 15: ' + fmtBRL(state.income15),
    '• Rec. 30: ' + fmtBRL(state.income30),
    '• Rec. Extra: ' + fmtBRL(state.incomeExtra),
    '• Total Entradas: ' + fmtBRL(m.income),
    '• Total Gastos: ' + fmtBRL(m.expenses),
    '• Sobra: ' + fmtBRL(m.surplus),
    '• Regra de Ouro: ' + fmtBRL(rule),
    '• Guardado Real: ' + fmtBRL(getTotalDepositsReal())
  ];
  window.open('https://wa.me/?text=' + encodeURIComponent(lines.join('\n')), '_blank');
}

// Tab 2: Salary Adjustment
function calcSalary() {
  const cur = Number(state.salaryCurrent) || 0;
  const pct = Number(state.adjustmentPct) || 0;
  const minCur = Number(state.salaryMinCurrent) || 0;
  const minNext = Number(state.salaryMinNext) || 0;

  const projected = cur * (1 + pct / 100);
  const diff = projected - cur;
  const minGrowthPct = minCur > 0 ? ((minNext - minCur) / minCur) * 100 : 0;

  document.getElementById('sal-projected').textContent = fmtBRL(projected);
  document.getElementById('sal-diff').textContent = '+' + fmtBRL(diff);
  document.getElementById('sal-min-growth').textContent = minGrowthPct.toFixed(2) + '%';

  const note = document.getElementById('sal-note');
  if (cur > minCur && minCur > 0) {
    note.textContent = 'Como seu salário está acima do salário mínimo, ele não recebe o aumento automático do piso nacional: o reajuste vale após o acordo/dissídio ou reajuste governamental aplicado à sua faixa.';
  } else {
    note.textContent = 'Salário dentro ou próximo do piso: acompanhe o reajuste oficial vigente.';
  }
  drawSalaryCanvas(cur, projected, minNext);
}

function applySalaryToDay30() {
  const cur = Number(state.salaryCurrent) || 0;
  const pct = Number(state.adjustmentPct) || 0;
  state.income30 = Number((cur * (1 + pct / 100)).toFixed(2));
  saveState();
  renderAll();
  switchTab('gastos');
  showToast('Salário reajustado aplicado no Rec. 30!');
}

// Tab 3: Deposits & Margin
function selectStrategy(mode) {
  state.strategyMode = mode;
  const m = getMarginInfo();
  const map = { segura: m.segura, equilibrada: m.equilibrada, agressiva: m.agressiva };
  const suggested = Number((map[mode] || 0).toFixed(2));
  if (suggested > 0) {
    state.monthlyRule = suggested;
    document.getElementById('monthly-rule').value = suggested;
  }
  saveState();
  renderDeposits();
}

function addGoal(ev) {
  ev.preventDefault();
  const name = document.getElementById('goal-name').value.trim();
  const baseAmount = parseFloat(document.getElementById('goal-base').value);
  const installments = parseInt(document.getElementById('goal-inst').value, 10) || 12;
  if (!name || isNaN(baseAmount) || baseAmount <= 0) return;

  state.goals.push({ id: Date.now(), name, baseAmount, installments, history: [] });
  saveState();
  document.getElementById('goal-name').value = '';
  document.getElementById('goal-base').value = '';
  renderDeposits();
  showToast('Meta de depósito criada!');
}

function openDepositModal(goalId) {
  const g = state.goals.find((x) => x.id === goalId);
  if (!g) return;
  activeDepositGoalId = goalId;
  document.getElementById('dep-modal-title').textContent = 'Registrar Depósito — ' + g.name;
  document.getElementById('dep-modal-amount').value = g.baseAmount;
  document.getElementById('dep-modal-note').value = '';
  document.getElementById('deposit-modal').classList.remove('hidden');
}

function confirmDeposit(ev) {
  ev.preventDefault();
  const g = state.goals.find((x) => x.id === activeDepositGoalId);
  if (!g) return;
  const amount = parseFloat(document.getElementById('dep-modal-amount').value);
  const note = document.getElementById('dep-modal-note').value.trim() || new Date().toLocaleDateString('pt-BR');
  if (isNaN(amount) || amount <= 0) return;

  g.history = g.history || [];
  g.history.unshift({ id: Date.now(), amount, note });
  saveState();
  document.getElementById('deposit-modal').classList.add('hidden');

  const total = g.history.reduce((s, h) => s + h.amount, 0);
  const target = g.baseAmount * g.installments;
  if (amount > g.baseAmount || total >= target) {
    triggerConfetti();
    showToast('Mandou bem! Depósito extra ou meta atingida!');
  } else {
    showToast('Depósito registrado!');
  }
  renderDeposits();
}

function deleteHistoryEntry(goalId, histId) {
  const g = state.goals.find((x) => x.id === goalId);
  if (!g) return;
  g.history = (g.history || []).filter((h) => h.id !== histId);
  saveState();
  renderDeposits();
}

function deleteGoal(goalId) {
  state.goals = state.goals.filter((g) => g.id !== goalId);
  saveState();
  renderDeposits();
  showToast('Meta removida.');
}

// Tab 4: Extra Items
function addExtraItem(ev) {
  ev.preventDefault();
  const desc = document.getElementById('extra-desc').value.trim();
  const amount = parseFloat(document.getElementById('extra-amount').value);
  if (!desc || isNaN(amount) || amount <= 0) return;
  state.extraItems = state.extraItems || [];
  state.extraItems.unshift({ id: Date.now(), desc, amount });
  saveState();
  document.getElementById('extra-desc').value = '';
  document.getElementById('extra-amount').value = '';
  renderExtra();
  showToast('Extra adicionado!');
}

function deleteExtraItem(id) {
  state.extraItems = (state.extraItems || []).filter((x) => x.id !== id);
  saveState();
  renderExtra();
}

function syncExtraToMain() {
  const total = (state.extraItems || []).reduce((s, x) => s + (Number(x.amount) || 0), 0);
  state.incomeExtra = Number(total.toFixed(2));
  saveState();
  renderAll();
  switchTab('gastos');
  showToast('Total extra aplicado na Rec. Extra!');
}

function renderExtra() {
  const items = state.extraItems || [];
  const total = items.reduce((s, x) => s + (Number(x.amount) || 0), 0);
  const totalEl = document.getElementById('extra-total-val');
  if (totalEl) totalEl.textContent = fmtBRL(total);

  const list = document.getElementById('extra-list');
  if (!list) return;
  if (!items.length) {
    list.innerHTML = '<p style="color:var(--muted)">Nenhum extra lançado ainda.</p>';
    return;
  }
  list.innerHTML = items.map((x) => (
    '<div class="expense-item">' +
      '<div><strong>' + x.desc + '</strong></div>' +
      '<div style="display:flex;align-items:center;gap:10px">' +
        '<strong>' + fmtBRL(x.amount) + '</strong>' +
        '<button class="btn btn-danger" onclick="deleteExtraItem(' + x.id + ')">✕</button>' +
      '</div>' +
    '</div>'
  )).join('');
}

// Canvas Drawings
function drawRoundedBar(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawExpensesCanvas() {
  const canvas = document.getElementById('expenses-canvas');
  if (!canvas || !canvas.getContext) return;
  const ctx = canvas.getContext('2d');
  const w = canvas.width = canvas.clientWidth || 600;
  const h = canvas.height = 225;
  ctx.clearRect(0, 0, w, h);

  const inc15 = Number(state.income15) || 0;
  const inc30 = Number(state.income30) || 0;
  const incEx = Number(state.incomeExtra) || 0;
  const expenses = getTotalExpenses();
  const surplus = Math.max(0, (inc15 + inc30 + incEx) - expenses);

  const bars = [
    { label: 'Rec. 15', val: inc15, color: '#15803d' },
    { label: 'Rec. 30', val: inc30, color: '#16a34a' },
    { label: 'Extra', val: incEx, color: '#eab308' },
    { label: 'Gastos', val: expenses, color: '#dc2626' },
    { label: 'Sobra', val: surplus, color: '#0284c7' }
  ];

  const maxVal = Math.max(...bars.map((b) => b.val), 100);
  const slotW = w / bars.length;
  const barW = Math.min(58, slotW * 0.62);
  const baseY = h - 36;
  const maxH = h - 78;

  bars.forEach((b, i) => {
    const cx = slotW * i + slotW / 2;
    const bh = Math.max(6, (b.val / maxVal) * maxH);
    ctx.fillStyle = b.color;
    drawRoundedBar(ctx, cx - barW / 2, baseY - bh, barW, bh, 8);
    ctx.fill();

    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 11px system-ui';
    ctx.textAlign = 'center';
    ctx.fillText(fmtBRL(b.val), cx, baseY - bh - 7);

    ctx.fillStyle = '#475569';
    ctx.font = 'bold 11px system-ui';
    ctx.fillText(b.label, cx, h - 12);
  });
}

function drawSalaryCanvas(cur, projected, minNext) {
  const canvas = document.getElementById('salary-canvas');
  if (!canvas || !canvas.getContext) return;
  const ctx = canvas.getContext('2d');
  const w = canvas.width = canvas.clientWidth || 600;
  const h = canvas.height = 210;
  ctx.clearRect(0, 0, w, h);

  const maxVal = Math.max(cur, projected, minNext, 100);
  const barW = Math.min(100, w * 0.2);
  const baseY = h - 38;
  const maxH = h - 75;

  const bars = [
    { x: w * 0.2, v: cur, l: 'Atual', c: '#64748b' },
    { x: w * 0.5, v: projected, l: 'Reajustado', c: '#15803d' },
    { x: w * 0.8, v: minNext, l: 'Piso Ref.', c: '#eab308' }
  ];

  bars.forEach((b) => {
    const bh = Math.max(6, (b.v / maxVal) * maxH);
    ctx.fillStyle = b.c;
    drawRoundedBar(ctx, b.x - barW / 2, baseY - bh, barW, bh, 10);
    ctx.fill();
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 12px system-ui';
    ctx.textAlign = 'center';
    ctx.fillText(fmtBRL(b.v), b.x, baseY - bh - 8);
    ctx.fillStyle = '#475569';
    ctx.fillText(b.l, b.x, h - 14);
  });
}

function triggerConfetti() {
  confettiParticles = Array.from({ length: 45 }, () => ({
    x: Math.random() * 600,
    y: -10 - Math.random() * 80,
    vx: (Math.random() - 0.5) * 3,
    vy: 2 + Math.random() * 3.5,
    size: 6 + Math.random() * 6,
    color: ['#15803d', '#eab308', '#0284c7', '#ef4444'][Math.floor(Math.random() * 4)]
  }));
}

function drawDepositsCanvas() {
  const canvas = document.getElementById('deposits-canvas');
  if (!canvas || !canvas.getContext) return;
  const ctx = canvas.getContext('2d');
  const w = canvas.width = canvas.clientWidth || 600;
  const h = canvas.height = 210;
  ctx.clearRect(0, 0, w, h);

  const realTotal = getTotalDepositsReal();
  const inst = Math.max(1, Number(state.installments) || 12);
  const rule = Number(state.monthlyRule) || 0;
  const projTotal = rule * inst;

  const coinsCount = Math.min(14, Math.max(1, Math.round((realTotal / Math.max(projTotal, 1)) * 12)));
  for (let i = 0; i < coinsCount; i++) {
    const y = h - 35 - i * 10;
    ctx.beginPath();
    ctx.ellipse(w * 0.3, y, 42, 11, 0, 0, Math.PI * 2);
    ctx.fillStyle = i % 2 === 0 ? '#eab308' : '#facc15';
    ctx.fill();
    ctx.strokeStyle = '#ca8a04';
    ctx.stroke();
  }

  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 14px system-ui';
  ctx.fillText('Real Guardado: ' + fmtBRL(realTotal), w * 0.52, 75);
  ctx.fillStyle = '#475569';
  ctx.fillText('Projeção (' + inst + 'x): ' + fmtBRL(projTotal), w * 0.52, 105);

  if (confettiParticles.length) {
    confettiParticles.forEach((p) => {
      p.x += p.vx;
      p.y += p.vy;
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x, p.y, p.size, p.size * 0.6);
    });
    confettiParticles = confettiParticles.filter((p) => p.y < h + 20);
    if (confettiParticles.length) requestAnimationFrame(drawDepositsCanvas);
  }
}

function renderExpenses() {
  document.getElementById('income-15').value = state.income15 || '';
  document.getElementById('income-30').value = state.income30 || '';
  document.getElementById('income-extra').value = state.incomeExtra || '';

  const list = document.getElementById('expenses-list');
  if (!state.expenses.length) {
    list.innerHTML = '<p style="color:var(--muted)">Nenhum gasto lançado ainda.</p>';
  } else {
    list.innerHTML = state.expenses.map((e) => {
      const badgeCls = e.payday === 'dia30' ? 'd30' : (e.payday === 'extra' ? 'extra' : '');
      const badgeLbl = e.payday === 'dia30' ? 'Dia 30' : (e.payday === 'extra' ? 'Extra' : 'Dia 15');
      const paidCls = e.paid ? ' paid' : '';
      const paidChecked = e.paid ? ' checked' : '';
      const paidBadge = e.paid ? '<span class="badge paid-badge">✓ Pago</span>' : '';
      return (
        '<div class="expense-item' + paidCls + '">' +
          '<div class="expense-left">' +
            '<input type="checkbox" class="expense-check" title="Marcar como pago" onchange="toggleExpensePaid(' + e.id + ')"' + paidChecked + ' />' +
            '<div>' +
              '<strong class="expense-desc">' + e.desc + '</strong>' +
              '<div><span class="badge ' + badgeCls + '">' + badgeLbl + '</span>' + paidBadge + '</div>' +
            '</div>' +
          '</div>' +
          '<div style="display:flex;align-items:center;gap:10px">' +
            '<strong class="expense-amount">' + fmtBRL(e.amount) + '</strong>' +
            '<button class="btn btn-danger" onclick="deleteExpense(' + e.id + ')">✕</button>' +
          '</div>' +
        '</div>'
      );
    }).join('');
  }
  drawExpensesCanvas();
}

function renderSalary() {
  document.getElementById('sal-current').value = state.salaryCurrent || '';
  document.getElementById('sal-pct').value = state.adjustmentPct || 6.5;
  document.getElementById('sal-min-cur').value = state.salaryMinCurrent || 1518;
  document.getElementById('sal-min-next').value = state.salaryMinNext || 1621;
  calcSalary();
}

function renderDeposits() {
  const m = getMarginInfo();
  document.getElementById('margin-surplus').textContent = fmtBRL(m.surplus);
  document.getElementById('strat-segura').textContent = fmtBRL(m.segura);
  document.getElementById('strat-equilibrada').textContent = fmtBRL(m.equilibrada);
  document.getElementById('strat-agressiva').textContent = fmtBRL(m.agressiva);

  document.querySelectorAll('.strategy-card').forEach((c) => {
    c.classList.toggle('selected', c.dataset.mode === state.strategyMode);
  });

  document.getElementById('monthly-rule').value = state.monthlyRule ?? 250;
  document.getElementById('inst-count').value = state.installments ?? 12;

  const rule = Number(state.monthlyRule) || 0;
  const inst = Math.max(1, Number(state.installments) || 12);
  document.getElementById('inst-total').textContent = fmtBRL(rule * inst);

  const disc = document.getElementById('discipline-feedback');
  if (m.surplus <= 0) {
    disc.textContent = 'Atenção: seus gastos estão iguais ou acima das entradas. Ajuste a margem antes de comprometer a Regra de Ouro.';
  } else if (rule <= m.surplus) {
    disc.textContent = 'Regra de Ouro dentro da margem! Sobram ' + fmtBRL(m.surplus - rule) + ' após o depósito fixo.';
  } else {
    disc.textContent = 'Atenção: sua Regra de Ouro (' + fmtBRL(rule) + ') passa da sobra atual (' + fmtBRL(m.surplus) + ').';
  }

  const goalsEl = document.getElementById('goals-list');
  if (!state.goals.length) {
    goalsEl.innerHTML = '<p style="color:var(--muted)">Nenhuma meta de depósito criada ainda.</p>';
  } else {
    goalsEl.innerHTML = state.goals.map((g) => {
      const real = (g.history || []).reduce((s, h) => s + h.amount, 0);
      const target = Math.max(1, g.baseAmount * g.installments);
      const pct = Math.min(100, (real / target) * 100);
      const histHtml = (g.history || []).map((h) => (
        '<div class="history-row">' +
          '<span>' + h.note + ' — <strong>' + fmtBRL(h.amount) + '</strong></span>' +
          '<button class="btn btn-danger" style="padding:4px 8px;font-size:0.8rem" onclick="deleteHistoryEntry(' + g.id + ', ' + h.id + ')">✕</button>' +
        '</div>'
      )).join('');
      return (
        '<div class="goal-card">' +
          '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px">' +
            '<div>' +
              '<strong>' + g.name + '</strong>' +
              '<div style="font-size:0.85rem;color:var(--muted)">Base: ' + fmtBRL(g.baseAmount) + ' × ' + g.installments + 'x (Alvo: ' + fmtBRL(target) + ')</div>' +
            '</div>' +
            '<button class="btn btn-danger" onclick="deleteGoal(' + g.id + ')">Excluir</button>' +
          '</div>' +
          '<div class="progress-track"><div class="progress-fill" style="width:' + pct.toFixed(1) + '%"></div></div>' +
          '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">' +
            '<span>Acumulado real: <strong>' + fmtBRL(real) + '</strong> (' + pct.toFixed(0) + '%)</span>' +
            '<button class="btn btn-primary" onclick="openDepositModal(' + g.id + ')">+ Registrar Depósito</button>' +
          '</div>' +
          (histHtml ? '<div class="history-box">' + histHtml + '</div>' : '') +
        '</div>'
      );
    }).join('');
  }
  drawDepositsCanvas();
}

function renderAll() {
  renderExpenses();
  renderSalary();
  renderDeposits();
  renderExtra();
}

function openSettings() { openAccountModal(); }
function _oldOpenSettingsUnused() {
  document.getElementById('cfg-pin-enabled').checked = !!state.pinEnabled;
  document.getElementById('cfg-pin-new').value = '';
  document.getElementById('cfg-last-backup').textContent = state.lastBackup || 'Nunca realizado';
  document.getElementById('settings-modal').classList.remove('hidden');
}

function savePinConfig() {
  const enabled = document.getElementById('cfg-pin-enabled').checked;
  const newPin = document.getElementById('cfg-pin-new').value.trim();

  if (enabled) {
    if (newPin && !/^\d{4}$/.test(newPin)) {
      showToast('Digite um PIN numérico de 4 dígitos.');
      return;
    }
    if (newPin) {
      state.pinHash = hashPin(newPin);
    } else if (!state.pinHash) {
      showToast('Informe um PIN de 4 dígitos para ativar.');
      return;
    }
    state.pinEnabled = true;
  } else {
    state.pinEnabled = false;
  }
  saveState();
  showToast('Configurações de PIN salvas!');
}

function exportBackup() {
  state.lastBackup = new Date().toLocaleString('pt-BR');
  saveState();
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'caderneta-backup-' + new Date().toISOString().slice(0, 10) + '.json';
  a.click();
  URL.revokeObjectURL(url);
  document.getElementById('cfg-last-backup').textContent = state.lastBackup;
  showToast('Backup JSON exportado!');
}

function importBackup(ev) {
  const file = ev.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const parsed = JSON.parse(reader.result);
      state = Object.assign(cloneDefaults(), parsed);
      saveState();
      renderAll();
      const am = document.getElementById('account-modal'); if (am) am.classList.add('hidden');
      showToast('Backup restaurado com sucesso!');
    } catch (e) {
      showToast('Arquivo de backup inválido.');
    }
  };
  reader.readAsText(file);
}

setTimeout(closeSplash, 2500);

document.addEventListener('DOMContentLoaded', () => {
  try {
    runSplashCanvas();
    const savedEmail = localStorage.getItem('cf_saved_email');
    const emailInput = document.getElementById('auth-email');
    if (savedEmail && emailInput) emailInput.value = savedEmail;
    const bioEl = document.getElementById('bio-enabled');
    if (bioEl) bioEl.checked = localStorage.getItem('cf_bio_enabled') === '1';

    ['income-15', 'income-30', 'income-extra'].forEach((id, idx) => {
      const key = idx === 0 ? 'income15' : (idx === 1 ? 'income30' : 'incomeExtra');
      document.getElementById(id).addEventListener('input', (e) => {
        state[key] = parseFloat(e.target.value) || 0;
        saveState();
        renderExpenses();
        renderDeposits();
      });
    });

    ['sal-current', 'sal-pct', 'sal-min-cur', 'sal-min-next'].forEach((id) => {
      document.getElementById(id).addEventListener('input', () => {
        state.salaryCurrent = parseFloat(document.getElementById('sal-current').value) || 0;
        state.adjustmentPct = parseFloat(document.getElementById('sal-pct').value) || 0;
        state.salaryMinCurrent = parseFloat(document.getElementById('sal-min-cur').value) || 0;
        state.salaryMinNext = parseFloat(document.getElementById('sal-min-next').value) || 0;
        saveState();
        calcSalary();
      });
    });

    document.getElementById('monthly-rule').addEventListener('input', (e) => {
      state.monthlyRule = parseFloat(e.target.value) || 0;
      saveState();
      renderDeposits();
    });
    document.getElementById('inst-count').addEventListener('input', (e) => {
      state.installments = Math.max(1, parseInt(e.target.value, 10) || 1);
      saveState();
      renderDeposits();
    });

    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      deferredPrompt = e;
      document.getElementById('install-banner').classList.remove('hidden');
    });

    document.getElementById('install-btn').addEventListener('click', async () => {
      if (!deferredPrompt) return;
      deferredPrompt.prompt();
      await deferredPrompt.userChoice;
      deferredPrompt = null;
      document.getElementById('install-banner').classList.add('hidden');
    });

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(() => {});
    }

    if (fbAuth) {
      fbAuth.onAuthStateChanged((user) => {
        currentUser = user;
        const lbl = document.getElementById('cfg-user-label');
        if (user) {
          localStorage.setItem('cf_has_session', '1');
          updateAccountUI();
          showAuthScreen(false);
          closeSplash();
          loadCloudData(user);
        } else {
          localStorage.removeItem('cf_has_session');
          currentUserRole = 'usuario';
          updateAccountUI();
          showAuthScreen(true);
          closeSplash();
        }
      });
    } else {
      showAuthScreen(false);
    }

    renderAll();
  } catch (err) {
    closeSplash();
  }
});


async function toggleBiometricPref() {
  const el = document.getElementById('bio-enabled');
  if (!el) return;
  if (el.checked) {
    if (!window.PublicKeyCredential) {
      el.checked = false;
      showToast('Este aparelho/navegador não suporta digital.');
      return;
    }
    localStorage.setItem('cf_bio_enabled', '1');
    showToast('Preferência de digital ativada.');
  } else {
    localStorage.removeItem('cf_bio_enabled');
    showToast('Digital desativada.');
  }
}
