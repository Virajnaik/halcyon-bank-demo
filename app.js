// app.js — shell, routing and the small store that ties the views together.
//
// Routes are hash-based so a refresh (or a shared link) lands on the same page
// on static hosting: #/dashboard, #/accounts, #/accounts/ACC-1001,
// #/transactions, #/transfer, #/emi.

import {
  STAFF,
  loadState,
  saveState,
  clearState,
  createInitialState,
  loadSession,
  saveSession,
} from './data.js';

import { applyTransfer } from './ledger.js';
import { icon, esc, initials, toast } from './ui.js';
import {
  dashboardView,
  accountsView,
  accountDetailView,
  transactionsView,
  transferView,
  emiView,
} from './views.js';

const ROUTES = [
  { path: 'dashboard', label: 'Dashboard', icon: 'dashboard', view: dashboardView },
  { path: 'accounts', label: 'Accounts', icon: 'accounts', view: accountsView },
  { path: 'transactions', label: 'Transactions', icon: 'transactions', view: transactionsView },
  { path: 'transfer', label: 'Transfer', icon: 'transfer', view: transferView },
  { path: 'emi', label: 'Loan calculator', icon: 'emi', view: emiView },
];

const app = {
  state: loadState(),
  session: loadSession(),
  ui: {
    accountFilters: { query: '', type: 'All', status: 'All' },
    txnFilters: { query: '', type: 'All', from: '', to: '' },
    transfer: {
      step: 'form',
      fromId: '',
      toId: '',
      amount: '',
      note: '',
      errors: null,
      result: null,
    },
    emi: { principal: 1500000, rate: 9.25, months: 60 },
  },
  route: { name: 'dashboard', params: {}, query: {} },
};

const root = document.getElementById('app');

/* ------------------------------------------------------------------ */
/* routing                                                             */
/* ------------------------------------------------------------------ */

function parseHash() {
  const raw = location.hash.replace(/^#\/?/, '');
  const [pathPart, queryPart] = raw.split('?');
  const segments = pathPart.split('/').filter(Boolean);
  const query = Object.fromEntries(new URLSearchParams(queryPart || ''));

  if (!segments.length) return { name: 'dashboard', params: {}, query };

  const [head, second] = segments;
  if (head === 'accounts' && second)
    return { name: 'account-detail', params: { id: decodeURIComponent(second) }, query };
  if (ROUTES.some((r) => r.path === head)) return { name: head, params: {}, query };
  return { name: 'not-found', params: {}, query };
}

function navigate(path, { replace = false } = {}) {
  const target = `#/${path.replace(/^#?\/?/, '')}`;
  if (replace) {
    history.replaceState(null, '', target);
    handleRoute();
  } else if (location.hash === target) {
    handleRoute();
  } else {
    location.hash = target;
  }
}

function handleRoute() {
  const route = parseHash();

  if (route.name === 'not-found') {
    navigate('dashboard', { replace: true });
    return;
  }

  // Deep link straight into the transfer form with an account preselected.
  if (
    route.name === 'transfer' &&
    route.query.from &&
    app.ui.transfer.step === 'form' &&
    !app.ui.transfer.result
  ) {
    if (app.ui.transfer.fromId !== route.query.from) {
      app.ui.transfer = { ...app.ui.transfer, fromId: route.query.from };
    }
  }

  app.route = route;
  render();
  window.scrollTo({ top: 0, behavior: 'auto' });
}

/* ------------------------------------------------------------------ */
/* actions                                                             */
/* ------------------------------------------------------------------ */

const actions = {
  transfer(payload) {
    const result = applyTransfer(app.state, { ...payload, user: app.session });
    if (!result.ok) return result;
    app.state = result.state;
    saveState(app.state);
    return result;
  },
  resetDemo() {
    clearState();
    app.state = createInitialState();
    saveState(app.state);
    app.ui.transfer = {
      step: 'form',
      fromId: '',
      toId: '',
      amount: '',
      note: '',
      errors: null,
      result: null,
    };
    app.ui.accountFilters = { query: '', type: 'All', status: 'All' };
    app.ui.txnFilters = { query: '', type: 'All', from: '', to: '' };
    toast('Demo data reset');
    render();
  },
  signIn(user) {
    app.session = user;
    saveSession(user);
    navigate('dashboard', { replace: true });
  },
  signOut() {
    app.session = null;
    saveSession(null);
    closeDrawer();
    render();
  },
};

/* ------------------------------------------------------------------ */
/* shell                                                               */
/* ------------------------------------------------------------------ */

function navItem(route, active) {
  return `<a class="nav-item" href="#/${route.path}" ${active ? 'aria-current="page"' : ''}>
    ${icon(route.icon, 16, 'nav-icon')}<span>${esc(route.label)}</span>
  </a>`;
}

function sidebarHtml(activeName) {
  const user = app.session;
  return `
    <aside class="sidebar" id="sidebar" aria-label="Main navigation">
      <div class="brand">
        <span class="brand-mark">H</span>
        <span class="brand-text">
          <span class="brand-name">Halcyon Bank</span>
          <span class="brand-sub">Operations</span>
        </span>
      </div>

      <nav class="nav">
        <div class="nav-group">Overview</div>
        ${navItem(ROUTES[0], activeName === 'dashboard')}
        ${navItem(ROUTES[1], activeName === 'accounts' || activeName === 'account-detail')}
        <div class="nav-group">Money movement</div>
        ${navItem(ROUTES[2], activeName === 'transactions')}
        ${navItem(ROUTES[3], activeName === 'transfer')}
        <div class="nav-group">Tools</div>
        ${navItem(ROUTES[4], activeName === 'emi')}
      </nav>

      <div class="sidebar-foot">
        <div class="user">
          <span class="avatar">${esc(initials(user.name))}</span>
          <span class="user-meta">
            <span class="user-name">${esc(user.name)}</span>
            <span class="user-role">${esc(user.role)} · ${esc(user.branch)}</span>
          </span>
        </div>
        <div class="sidebar-actions">
          <button class="signout" id="signout" type="button">Sign out</button>
          <span style="color:var(--line)">|</span>
          <button class="signout" id="reset-demo" type="button">Reset demo data</button>
        </div>
      </div>
    </aside>`;
}

function loginHtml() {
  return `
    <div class="login-wrap">
      <div class="login-aside">
        <div>
          <div class="brand" style="border:0;padding:0 0 32px">
            <span class="brand-mark">H</span>
            <span class="brand-text">
              <span class="brand-name">Halcyon Bank</span>
              <span class="brand-sub">Operations console</span>
            </span>
          </div>
          <h2>Branch operations, in one place.</h2>
          <p>Accounts, the day's ledger, internal transfers and a loan calculator — the console a branch team works in.</p>
          <ul>
            <li>${icon('shield', 15)}<span>Every transfer is validated before it is posted</span></li>
            <li>${icon('bolt', 15)}<span>Balances and history update together</span></li>
            <li>${icon('lock', 15)}<span>Your session survives a refresh</span></li>
          </ul>
        </div>
        <p style="font-size:12px;color:var(--muted);margin-top:40px">
          Demo project · mock data only · not connected to any bank
        </p>
      </div>

      <div class="login-form-wrap">
        <div class="login-card">
          <h1>Sign in</h1>
          <p class="lede">Choose a staff profile to open the console.</p>
          <form id="login-form">
            <div class="stack">
              <div class="field">
                <label for="staff">Staff profile</label>
                <select id="staff" class="select" name="staff">
                  ${STAFF.map((s) => `<option value="${esc(s.id)}">${esc(s.name)} — ${esc(s.role)}</option>`).join('')}
                </select>
              </div>
              <button class="btn btn-primary" type="submit" style="width:100%">Open console</button>
            </div>
          </form>
          <p class="login-foot">This is a front-end demo. Nothing is sent anywhere, and the data lives in your browser only.</p>
        </div>
      </div>
    </div>`;
}

function renderLogin() {
  root.innerHTML = loginHtml();
  const form = root.querySelector('#login-form');
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const id = new FormData(form).get('staff');
    const user = STAFF.find((s) => s.id === id) || STAFF[0];
    actions.signIn(user);
  });
}

function renderShell() {
  const route = app.route;
  const view =
    route.name === 'account-detail'
      ? accountDetailView
      : (ROUTES.find((r) => r.path === route.name) || ROUTES[0]).view;

  const ctx = {
    state: app.state,
    session: app.session,
    ui: app.ui,
    params: route.params,
    query: route.query,
    actions,
    render,
  };

  const rendered = view(ctx);

  root.innerHTML = `
    <div class="app">
      ${sidebarHtml(route.name)}
      <div class="scrim" id="scrim" hidden></div>
      <div class="main">
        <header class="topbar">
          <button class="menu-btn" id="menu-btn" aria-label="Open navigation" aria-expanded="false">${icon('menu', 18)}</button>
          <div>
            <h1>${esc(rendered.title)}</h1>
          </div>
          <div class="topbar-right">
            <span class="demo-badge"><span class="dot"></span><span class="text">Demo · mock data</span></span>
          </div>
        </header>
        <main class="content" id="content">${rendered.html}</main>
      </div>
    </div>`;

  const content = root.querySelector('#content');

  // Row clicks open the account detail page.
  content.addEventListener('click', (event) => {
    const row = event.target.closest('[data-account]');
    if (row) navigate(`accounts/${encodeURIComponent(row.dataset.account)}`);
  });
  content.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    const row = event.target.closest('[data-account]');
    if (!row) return;
    event.preventDefault();
    navigate(`accounts/${encodeURIComponent(row.dataset.account)}`);
  });

  if (typeof rendered.bind === 'function') rendered.bind(root, ctx);

  root.querySelector('#signout').addEventListener('click', actions.signOut);
  root.querySelector('#reset-demo').addEventListener('click', actions.resetDemo);

  const sidebar = root.querySelector('#sidebar');
  const scrim = root.querySelector('#scrim');
  const menuBtn = root.querySelector('#menu-btn');

  menuBtn.addEventListener('click', () => {
    const open = sidebar.classList.toggle('open');
    menuBtn.setAttribute('aria-expanded', String(open));
    scrim.hidden = !open;
  });
  scrim.addEventListener('click', closeDrawer);
  sidebar.addEventListener('click', (event) => {
    if (event.target.closest('.nav-item')) closeDrawer();
  });
}

function closeDrawer() {
  const sidebar = document.getElementById('sidebar');
  const scrim = document.getElementById('scrim');
  const menuBtn = document.getElementById('menu-btn');
  if (sidebar) sidebar.classList.remove('open');
  if (scrim) scrim.hidden = true;
  if (menuBtn) menuBtn.setAttribute('aria-expanded', 'false');
}

function render() {
  if (!app.session) {
    renderLogin();
    return;
  }
  renderShell();
}

/* ------------------------------------------------------------------ */
/* boot                                                                */
/* ------------------------------------------------------------------ */

window.addEventListener('hashchange', handleRoute);

if (!location.hash || location.hash === '#' || location.hash === '#/') {
  history.replaceState(null, '', '#/dashboard');
}

app.route = parseHash();
if (app.route.name === 'not-found') {
  history.replaceState(null, '', '#/dashboard');
  app.route = parseHash();
}
render();

// Keep multiple tabs in step when demo data is reset elsewhere.
window.addEventListener('storage', (event) => {
  if (event.key && event.key.startsWith('halcyon.state')) {
    app.state = loadState();
    render();
  }
});
