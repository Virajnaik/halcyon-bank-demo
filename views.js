// views.js — one renderer per route. Each returns { title, subtitle, html, bind }
// where bind() wires the controls that need to update part of the page without
// a full re-render.

import {
  money,
  esc,
  icon,
  statusBadge,
  typeBadge,
  signedAmount,
  skeletonTable,
  emptyState,
  balanceChart,
  formatDate,
  formatDateTime,
  initials,
  toast,
  debounce,
} from './ui.js';

import {
  summary,
  balanceSeries,
  filterAccounts,
  filterTransactions,
  validateTransfer,
  emi,
  amortisation,
  TRANSFER_LIMIT,
} from './ledger.js';

/* ------------------------------------------------------------------ */
/* shared pieces                                                       */
/* ------------------------------------------------------------------ */

function accountsById(state) {
  return Object.fromEntries(state.accounts.map((a) => [a.id, a]));
}

function statCard(label, value, note = '') {
  return `<div class="card stat">
    <div class="stat-label">${esc(label)}</div>
    <div class="stat-value">${value}</div>
    ${note ? `<div class="stat-note">${note}</div>` : ''}
  </div>`;
}

function accountTableHead(showOpened = true) {
  return `<thead>
    <tr>
      <th class="hide-sm">Account</th>
      <th>Holder</th>
      <th class="hide-sm">Type</th>
      <th class="num">Balance</th>
      <th>Status</th>
      ${showOpened ? '<th class="hide-sm">Opened</th>' : ''}
    </tr>
  </thead>`;
}

function accountRow(account, { selectedId = '', showOpened = true } = {}) {
  return `<tr class="clickable ${account.id === selectedId ? 'is-selected' : ''}" data-account="${esc(account.id)}" tabindex="0">
    <td class="hide-sm"><span class="mono cell-strong">${esc(account.id)}</span></td>
    <td>
      <div class="cell-strong">${esc(account.holder)}</div>
      <div class="cell-sub mono show-sm">${esc(account.id)} · ${esc(account.type)}</div>
    </td>
    <td class="hide-sm">${typeBadge(account.type)}</td>
    <td class="num cell-strong">${money(account.balance)}</td>
    <td>${statusBadge(account.status)}</td>
    ${showOpened ? `<td class="hide-sm cell-sub">${formatDate(account.opened)}</td>` : ''}
  </tr>`;
}

function transactionRow(t, byId, opts = {}) {
  const account = byId[t.accountId];
  const showAccount = opts.showAccount !== false;
  return `<tr>
    <td class="cell-sub">${formatDate(t.date)}</td>
    <td>
      <div class="cell-strong">${esc(t.note)}</div>
      <div class="cell-sub mono">${esc(t.id)}${t.reference ? ` · ${esc(t.reference)}` : ''}</div>
    </td>
    ${showAccount ? `<td class="hide-sm"><span class="mono">${esc(t.accountId)}</span><div class="cell-sub">${esc(account ? account.holder : '')}</div></td>` : ''}
    <td class="hide-sm">${t.type === 'Credit' ? typeBadge('Credit') : t.type === 'Transfer' ? typeBadge('Transfer') : typeBadge('Debit')}</td>
    <td class="num">${signedAmount(t.amount)}</td>
    <td class="num cell-sub hide-sm">${money(t.balanceAfter)}</td>
  </tr>`;
}

/* ------------------------------------------------------------------ */
/* dashboard                                                           */
/* ------------------------------------------------------------------ */

export function dashboardView(ctx) {
  const { state } = ctx;
  const s = summary(state);
  const series = balanceSeries(state, 30);
  const recent = [...state.transactions]
    .sort((a, b) => new Date(b.date) - new Date(a.date))
    .slice(0, 6);
  const byId = accountsById(state);
  const top = [...state.accounts].sort((a, b) => b.balance - a.balance).slice(0, 4);

  const activity = recent.length
    ? `<div class="activity">${recent
        .map((t) => {
          const inbound = t.amount > 0;
          const account = byId[t.accountId];
          return `<div class="activity-item">
            <span class="activity-mark ${inbound ? 'in' : 'out'}">${icon(inbound ? 'arrowIn' : 'arrowOut', 14)}</span>
            <div class="activity-main">
              <div class="activity-title">${esc(t.note)}</div>
              <div class="activity-sub">${esc(account ? account.holder : t.accountId)} · ${formatDate(t.date)}</div>
            </div>
            <div class="activity-amount ${inbound ? 'amount-pos' : 'amount-neg'}">${inbound ? '+' : '−'}${money(Math.abs(t.amount))}</div>
          </div>`;
        })
        .join('')}</div>`
    : emptyState('No activity yet', 'Transfers you make will show up here.');

  return {
    title: 'Dashboard',
    subtitle: 'Branch overview',
    html: `
      <div class="stack">
        <div class="grid-stats">
          ${statCard('Total balance', money(s.total), `${s.active} of ${s.accounts} accounts active`)}
          ${statCard('Accounts', String(s.accounts), 'Savings and current')}
          ${statCard('Money in · 30 days', money(s.inflow), `${s.count30d} movements`)}
          ${statCard('Money out · 30 days', money(s.outflow), 'Across all accounts')}
        </div>

        <div class="grid-2">
          <div class="card">
            <div class="card-head">
              <h2>Balance over time</h2>
              <span class="sub">Last 30 days, all accounts</span>
              <div class="right"><a class="btn btn-sm" href="#/transactions">View transactions</a></div>
            </div>
            <div class="card-body">${balanceChart(series)}</div>
          </div>

          <div class="card">
            <div class="card-head"><h2>Recent activity</h2></div>
            <div class="card-body tight">${activity}</div>
          </div>
        </div>

        <div class="card">
          <div class="card-head">
            <h2>Largest balances</h2>
            <div class="right"><a class="btn btn-sm" href="#/accounts">All accounts</a></div>
          </div>
          <div class="table-wrap">
            <table>
              ${accountTableHead(false)}
              <tbody>${top.map((a) => accountRow(a, { showOpened: false })).join('')}</tbody>
            </table>
          </div>
        </div>
      </div>`,
  };
}

/* ------------------------------------------------------------------ */
/* accounts                                                            */
/* ------------------------------------------------------------------ */

export function accountsView(ctx) {
  const { state, ui } = ctx;
  const filters = ui.accountFilters;

  const html = `
    <div class="stack">
      <div class="card">
        <div class="card-body">
          <div class="toolbar">
            <div class="field search">
              <label for="acc-q">Search</label>
              <input id="acc-q" class="input" type="search" placeholder="Name, account number or status" value="${esc(filters.query)}" />
            </div>
            <div class="field">
              <label for="acc-type">Type</label>
              <select id="acc-type" class="select">
                ${['All', 'Savings', 'Current'].map((t) => `<option ${t === filters.type ? 'selected' : ''}>${t}</option>`).join('')}
              </select>
            </div>
            <div class="field">
              <label for="acc-status">Status</label>
              <select id="acc-status" class="select">
                ${['All', 'Active', 'Dormant', 'Frozen'].map((t) => `<option ${t === filters.status ? 'selected' : ''}>${t}</option>`).join('')}
              </select>
            </div>
            <button class="btn btn-ghost" id="acc-clear" ${filters.query || filters.type !== 'All' || filters.status !== 'All' ? '' : 'disabled'}>Clear filters</button>
          </div>
        </div>
      </div>

      <div class="card">
        <div class="card-head">
          <h2>Accounts</h2>
          <span class="sub" id="acc-count"></span>
          <div class="right"><a class="btn btn-sm btn-primary" href="#/transfer">New transfer</a></div>
        </div>
        <div class="table-wrap">
          <table>
            ${accountTableHead(true)}
            <tbody id="acc-rows">${skeletonTable(6, 6)}</tbody>
          </table>
        </div>
      </div>
    </div>`;

  return {
    title: 'Accounts',
    subtitle: 'All customer accounts',
    html,
    bind(root, ctx2) {
      const rows = root.querySelector('#acc-rows');
      const count = root.querySelector('#acc-count');
      const clearBtn = root.querySelector('#acc-clear');
      const q = root.querySelector('#acc-q');
      const type = root.querySelector('#acc-type');
      const status = root.querySelector('#acc-status');

      const draw = () => {
        const list = filterAccounts(ctx2.state.accounts, filters);
        clearBtn.disabled = !(filters.query || filters.type !== 'All' || filters.status !== 'All');
        rows.innerHTML = list.length
          ? list.map((a) => accountRow(a)).join('')
          : `<tr><td colspan="6">${emptyState('No accounts match', 'Try a different search or clear the filters.', '<button class="btn btn-sm" id="acc-clear-2" style="margin-top:12px">Clear filters</button>')}</td></tr>`;
        count.textContent = `${list.length} of ${ctx2.state.accounts.length}`;
      };

      const clear = () => {
        filters.query = '';
        filters.type = 'All';
        filters.status = 'All';
        q.value = '';
        type.value = 'All';
        status.value = 'All';
        draw();
      };

      q.addEventListener(
        'input',
        debounce(() => {
          filters.query = q.value;
          draw();
        }, 120),
      );
      type.addEventListener('change', () => {
        filters.type = type.value;
        draw();
      });
      status.addEventListener('change', () => {
        filters.status = status.value;
        draw();
      });
      root.querySelector('#acc-clear').addEventListener('click', clear);
      root.addEventListener('click', (event) => {
        if (event.target.closest('#acc-clear-2')) clear();
      });

      // A short delay so the skeleton is visible on first paint, like a real fetch.
      setTimeout(draw, 220);
    },
  };
}

export function accountDetailView(ctx) {
  const { state, params } = ctx;
  const account = state.accounts.find((a) => a.id === params.id);

  if (!account) {
    return {
      title: 'Account not found',
      subtitle: params.id,
      html: `<div class="card"><div class="card-body">
        ${emptyState('No account with that number', 'It may have been closed, or the link is wrong.', '<a class="btn" href="#/accounts" style="margin-top:14px">Back to accounts</a>')}
      </div></div>`,
    };
  }

  const history = state.transactions
    .filter((t) => t.accountId === account.id)
    .sort((a, b) => new Date(b.date) - new Date(a.date));

  const last = history[0];

  return {
    title: account.holder,
    subtitle: account.id,
    html: `
      <div class="stack">
        <div class="row">
          <a class="btn btn-sm" href="#/accounts">← All accounts</a>
        </div>

        <div class="card">
          <div class="detail-head">
            <div class="avatar" style="width:44px;height:44px;font-size:15px;background:#eef2f7;color:#334155;border-color:#e2e8f0">${initials(account.holder)}</div>
            <div class="grow">
              <div class="row" style="gap:10px">
                <h2 style="font-size:17px">${esc(account.holder)}</h2>
                ${statusBadge(account.status)}
              </div>
              <div class="cell-sub mono">${esc(account.id)} · ${esc(account.type)} account</div>
            </div>
            <div class="balance-block">
              <div class="cell-sub">Available balance</div>
              <div class="detail-balance">${money(account.balance)}</div>
            </div>
          </div>
          <dl class="kv">
            <dt>Account type</dt><dd>${esc(account.type)}</dd>
            <dt>Opened</dt><dd>${formatDate(account.opened)}</dd>
            <dt>Branch</dt><dd>Fort Branch</dd>
            <dt>Last activity</dt><dd>${last ? `${formatDate(last.date)} · ${esc(last.note)}` : 'No movements yet'}</dd>
          </dl>
          <div class="card-body" style="border-top:1px solid var(--line);display:flex;gap:8px;flex-wrap:wrap">
            <a class="btn btn-primary btn-sm" href="#/transfer?from=${encodeURIComponent(account.id)}">Transfer from this account</a>
            <a class="btn btn-sm" href="#/transactions">See all transactions</a>
          </div>
        </div>

        <div class="card">
          <div class="card-head"><h2>Transaction history</h2><span class="sub">${history.length} movements</span></div>
          <div class="table-wrap">
            <table>
              <thead><tr><th>Date</th><th>Description</th><th class="hide-sm">Type</th><th class="num">Amount</th><th class="num hide-sm">Balance after</th></tr></thead>
              <tbody>
                ${
                  history.length
                    ? history
                        .map(
                          (t) => `<tr>
                            <td class="cell-sub nowrap">${formatDate(t.date)}</td>
                            <td><div class="cell-strong">${esc(t.note)}</div><div class="cell-sub mono">${esc(t.id)}</div></td>
                            <td class="hide-sm">${typeBadge(t.type)}</td>
                            <td class="num">${signedAmount(t.amount)}</td>
                            <td class="num cell-sub hide-sm">${money(t.balanceAfter)}</td>
                          </tr>`,
                        )
                        .join('')
                    : `<tr><td colspan="5">${emptyState('No movements yet', 'This account has no transactions in the demo data.')}</td></tr>`
                }
              </tbody>
            </table>
          </div>
        </div>
      </div>`,
  };
}

/* ------------------------------------------------------------------ */
/* transactions                                                        */
/* ------------------------------------------------------------------ */

export function transactionsView(ctx) {
  const { state, ui } = ctx;
  const filters = ui.txnFilters;
  const byId = accountsById(state);

  const html = `
    <div class="stack">
      <div class="card">
        <div class="card-body">
          <div class="toolbar">
            <div class="field search">
              <label for="txn-q">Search</label>
              <input id="txn-q" class="input" type="search" placeholder="Description, account, reference" value="${esc(filters.query)}" />
            </div>
            <div class="field">
              <label for="txn-type">Type</label>
              <select id="txn-type" class="select">
                ${['All', 'Credit', 'Debit', 'Transfer'].map((t) => `<option ${t === filters.type ? 'selected' : ''}>${t}</option>`).join('')}
              </select>
            </div>
            <div class="field">
              <label for="txn-from">From</label>
              <input id="txn-from" class="input" type="date" value="${esc(filters.from)}" />
            </div>
            <div class="field">
              <label for="txn-to">To</label>
              <input id="txn-to" class="input" type="date" value="${esc(filters.to)}" />
            </div>
            <button class="btn btn-ghost" id="txn-clear" ${filters.query || filters.type !== 'All' || filters.from || filters.to ? '' : 'disabled'}>Clear filters</button>
          </div>
        </div>
      </div>

      <div class="card">
        <div class="card-head"><h2>Transactions</h2><span class="sub" id="txn-count"></span></div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Date</th><th>Description</th><th class="hide-sm">Account</th>
                <th class="hide-sm">Type</th><th class="num">Amount</th><th class="num hide-sm">Balance after</th>
              </tr>
            </thead>
            <tbody id="txn-rows">${skeletonTable(8, 6)}</tbody>
            <tfoot id="txn-foot"></tfoot>
          </table>
        </div>
      </div>
    </div>`;

  return {
    title: 'Transactions',
    subtitle: 'Every movement on the branch ledger',
    html,
    bind(root, ctx2) {
      const rows = root.querySelector('#txn-rows');
      const foot = root.querySelector('#txn-foot');
      const count = root.querySelector('#txn-count');
      const q = root.querySelector('#txn-q');
      const type = root.querySelector('#txn-type');
      const from = root.querySelector('#txn-from');
      const to = root.querySelector('#txn-to');

      const clearBtn = root.querySelector('#txn-clear');

      const draw = () => {
        const list = filterTransactions(ctx2.state.transactions, filters, byId);
        clearBtn.disabled = !(
          filters.query ||
          filters.type !== 'All' ||
          filters.from ||
          filters.to
        );
        rows.innerHTML = list.length
          ? list.map((t) => transactionRow(t, byId)).join('')
          : `<tr><td colspan="6">${emptyState('Nothing matches those filters', 'Widen the date range or clear the search.', '<button class="btn btn-sm" id="txn-clear-2" style="margin-top:12px">Clear filters</button>')}</td></tr>`;

        const inflow = list.filter((t) => t.amount > 0).reduce((s, t) => s + t.amount, 0);
        const outflow = list
          .filter((t) => t.amount < 0)
          .reduce((s, t) => s + Math.abs(t.amount), 0);

        foot.innerHTML = list.length
          ? `<tr><td colspan="6">
              <div class="row wrap" style="justify-content:space-between;gap:12px">
                <span class="cell-sub">${list.length} movements · in ${money(inflow)} · out ${money(outflow)}</span>
                <span>Net <strong>${signedAmount(inflow - outflow)}</strong></span>
              </div>
            </td></tr>`
          : '';
        count.textContent = `${list.length} of ${ctx2.state.transactions.length}`;
      };

      const clear = () => {
        filters.query = '';
        filters.type = 'All';
        filters.from = '';
        filters.to = '';
        q.value = '';
        type.value = 'All';
        from.value = '';
        to.value = '';
        draw();
      };

      q.addEventListener(
        'input',
        debounce(() => {
          filters.query = q.value;
          draw();
        }, 120),
      );
      type.addEventListener('change', () => {
        filters.type = type.value;
        draw();
      });
      from.addEventListener('change', () => {
        filters.from = from.value;
        draw();
      });
      to.addEventListener('change', () => {
        filters.to = to.value;
        draw();
      });
      root.querySelector('#txn-clear').addEventListener('click', clear);
      root.addEventListener('click', (event) => {
        if (event.target.closest('#txn-clear-2')) clear();
      });

      setTimeout(draw, 220);
    },
  };
}

/* ------------------------------------------------------------------ */
/* transfer                                                            */
/* ------------------------------------------------------------------ */

function accountOptions(accounts, selected, withBalance = true) {
  return accounts
    .map(
      (a) =>
        `<option value="${esc(a.id)}" ${a.id === selected ? 'selected' : ''}>
          ${esc(a.id)} — ${esc(a.holder)}${withBalance ? ` (${money(a.balance)})` : ''}
        </option>`,
    )
    .join('');
}

export function transferView(ctx) {
  const { state, ui, session } = ctx;
  const draft = ui.transfer;
  const byId = accountsById(state);

  const errorFor = (field) =>
    draft.errors && draft.errors[field]
      ? `<div class="error-text">${icon('alert', 13)}<span>${esc(draft.errors[field])}</span></div>`
      : '';

  /* ---- step 3: done ---- */
  if (draft.result) {
    const r = draft.result;
    const from = byId[r.fromId];
    const to = byId[r.toId];
    return {
      title: 'Transfer',
      subtitle: 'Completed',
      html: `
        <div class="stack content-narrow">
          <div class="notice notice-ok">
            ${icon('check', 18)}
            <div>
              <strong>Transfer completed.</strong> ${money(r.amount)} moved from ${esc(r.fromId)} to ${esc(r.toId)}.
            </div>
          </div>

          <div class="card">
            <div class="card-head"><h2>Receipt</h2><span class="sub mono">${esc(r.reference)}</span></div>
            <div class="review">
              <div class="review-row"><span class="k">Reference</span><span class="v mono">${esc(r.reference)}</span></div>
              <div class="review-row"><span class="k">From</span><span class="v">${esc(r.fromId)} · ${esc(from ? from.holder : '')}</span></div>
              <div class="review-row"><span class="k">To</span><span class="v">${esc(r.toId)} · ${esc(to ? to.holder : '')}</span></div>
              <div class="review-row"><span class="k">Note</span><span class="v">${esc(r.note)}</span></div>
              <div class="review-row"><span class="k">Processed by</span><span class="v">${esc(r.by)}</span></div>
              <div class="review-row"><span class="k">Time</span><span class="v">${formatDateTime(r.at)}</span></div>
              <div class="review-row review-total"><span class="k">Amount</span><span class="v">${money(r.amount)}</span></div>
            </div>
            <div class="card-body" style="border-top:1px solid var(--line)">
              <div class="row wrap" style="gap:20px">
                <div><div class="cell-sub">${esc(r.fromId)} balance now</div><div class="cell-strong">${money(r.fromBalance)}</div></div>
                <div><div class="cell-sub">${esc(r.toId)} balance now</div><div class="cell-strong">${money(r.toBalance)}</div></div>
              </div>
            </div>
            <div class="card-body" style="border-top:1px solid var(--line);display:flex;gap:8px;flex-wrap:wrap">
              <button class="btn btn-primary btn-sm" data-action="transfer-again">Make another transfer</button>
              <a class="btn btn-sm" href="#/transactions">View transactions</a>
              <a class="btn btn-sm" href="#/accounts/${encodeURIComponent(r.fromId)}">Open ${esc(r.fromId)}</a>
            </div>
          </div>
        </div>`,
      bind(root, ctx2) {
        root.querySelector('[data-action="transfer-again"]').addEventListener('click', () => {
          ctx2.ui.transfer = {
            step: 'form',
            fromId: '',
            toId: '',
            amount: '',
            note: '',
            errors: null,
            result: null,
          };
          ctx2.render();
        });
      },
    };
  }

  /* ---- step 2: review ---- */
  if (draft.step === 'review') {
    const from = byId[draft.fromId];
    const to = byId[draft.toId];
    return {
      title: 'Transfer',
      subtitle: 'Review and confirm',
      html: `
        <div class="stack content-narrow">
          <div class="notice notice-info">
            ${icon('shield', 18)}
            <div>Check the details. The money moves only when you confirm.</div>
          </div>

          <div class="card">
            <div class="card-head"><h2>Review transfer</h2></div>
            <div class="review">
              <div class="review-row"><span class="k">From</span><span class="v">${esc(from.id)} · ${esc(from.holder)}<br><span class="cell-sub">Balance ${money(from.balance)}</span></span></div>
              <div class="review-row"><span class="k">To</span><span class="v">${esc(to.id)} · ${esc(to.holder)}<br><span class="cell-sub">Balance ${money(to.balance)}</span></span></div>
              <div class="review-row"><span class="k">Note</span><span class="v">${esc(draft.note || 'Internal transfer')}</span></div>
              <div class="review-row"><span class="k">Fee</span><span class="v">${money(0)}</span></div>
              <div class="review-row review-total"><span class="k">Amount</span><span class="v">${money(draft.amount)}</span></div>
            </div>
            <div class="card-body" style="border-top:1px solid var(--line);display:flex;gap:8px;flex-wrap:wrap">
              <button class="btn btn-primary" data-action="confirm">Confirm transfer</button>
              <button class="btn" data-action="back">Back</button>
            </div>
          </div>
        </div>`,
      bind(root, ctx2) {
        root.querySelector('[data-action="back"]').addEventListener('click', () => {
          ctx2.ui.transfer.step = 'form';
          ctx2.render();
        });
        root.querySelector('[data-action="confirm"]').addEventListener('click', () => {
          const res = ctx2.actions.transfer({
            fromId: ctx2.ui.transfer.fromId,
            toId: ctx2.ui.transfer.toId,
            amount: ctx2.ui.transfer.amount,
            note: ctx2.ui.transfer.note,
            user: session,
          });
          if (!res.ok) {
            ctx2.ui.transfer.errors = res.errors;
            ctx2.ui.transfer.step = 'form';
            toast('Transfer refused — check the highlighted fields');
            ctx2.render();
            return;
          }
          ctx2.ui.transfer.result = res.transfer;
          toast('Transfer completed');
          ctx2.render();
        });
      },
    };
  }

  /* ---- step 1: form ---- */
  return {
    title: 'Transfer',
    subtitle: 'Move funds between accounts',
    html: `
      <div class="stack content-narrow">
        <div class="card">
          <div class="card-head"><h2>New transfer</h2><span class="sub">Internal · same branch</span></div>
          <form class="card-body" id="transfer-form" novalidate>
            <div class="form-grid">
              <div class="field">
                <label for="from">From account</label>
                <select id="from" class="select" name="fromId" aria-invalid="${draft.errors && draft.errors.from ? 'true' : 'false'}">
                  <option value="">Select an account</option>
                  ${accountOptions(state.accounts, draft.fromId)}
                </select>
                ${errorFor('from')}
              </div>

              <div class="field">
                <label for="to">To account</label>
                <select id="to" class="select" name="toId" aria-invalid="${draft.errors && draft.errors.to ? 'true' : 'false'}">
                  <option value="">Select an account</option>
                  ${accountOptions(state.accounts, draft.toId)}
                </select>
                ${errorFor('to')}
              </div>

              <div class="field">
                <label for="amount">Amount</label>
                <input id="amount" class="input" name="amount" inputmode="decimal" placeholder="0.00"
                  value="${esc(draft.amountText !== undefined ? draft.amountText : draft.amount)}" aria-invalid="${draft.errors && draft.errors.amount ? 'true' : 'false'}" />
                ${errorFor('amount')}
                <div class="hint">Limit ${money(TRANSFER_LIMIT)} per transfer.</div>
              </div>

              <div class="field">
                <label for="note">Note <span class="hint">(optional)</span></label>
                <input id="note" class="input" name="note" maxlength="80" placeholder="What is this for?"
                  value="${esc(draft.note)}" aria-invalid="${draft.errors && draft.errors.note ? 'true' : 'false'}" />
                ${errorFor('note')}
              </div>
            </div>

            <div class="row" style="margin-top:20px;gap:8px">
              <button class="btn btn-primary" type="submit">Review transfer</button>
              <a class="btn" href="#/accounts">Cancel</a>
            </div>
          </form>
        </div>

        <div class="card">
          <div class="card-body">
            <div class="row" style="gap:10px;align-items:flex-start">
              <span style="color:var(--muted)">${icon('alert', 16)}</span>
              <div class="cell-sub" style="line-height:1.55">
                Frozen and dormant accounts cannot send funds, and frozen accounts cannot receive them.
                Transfers are checked again when you confirm, so a balance that changes in another tab
                cannot be overdrawn.
              </div>
            </div>
          </div>
        </div>
      </div>`,
    bind(root, ctx2) {
      const form = root.querySelector('#transfer-form');
      form.addEventListener('submit', (event) => {
        event.preventDefault();
        const data = new FormData(form);
        const fromId = String(data.get('fromId') || '');
        const toId = String(data.get('toId') || '');
        const amount = String(data.get('amount') || '');
        const note = String(data.get('note') || '');

        const check = validateTransfer(ctx2.state, { fromId, toId, amount, note });
        ctx2.ui.transfer = {
          step: 'form',
          fromId,
          toId,
          amount,
          amountText: amount,
          note,
          errors: check.errors,
          result: null,
        };

        if (!check.ok) {
          ctx2.render();
          const firstBad = root.querySelector('[aria-invalid="true"]');
          if (firstBad) firstBad.focus();
          return;
        }

        ctx2.ui.transfer.step = 'review';
        ctx2.ui.transfer.amount = check.values.amount;
        ctx2.render();
      });
    },
  };
}

/* ------------------------------------------------------------------ */
/* EMI calculator                                                      */
/* ------------------------------------------------------------------ */

export function emiView(ctx) {
  const calc = ctx.ui.emi;
  const result = emi(calc.principal, calc.rate, calc.months);
  const schedule = result ? amortisation(calc.principal, calc.rate, calc.months, 12) : [];

  const interestShare = result ? (result.interest / result.total) * 100 : 0;
  const invalid = (field) => (calc.error && calc.errorField === field ? 'true' : 'false');
  const errorText = calc.error
    ? `<div class="error-text">${icon('alert', 13)}<span>${esc(calc.error)}</span></div>`
    : '';

  return {
    title: 'Loan calculator',
    subtitle: 'Equated monthly instalment',
    html: `
      <div class="grid-2">
        <div class="card">
          <div class="card-head"><h2>Loan details</h2></div>
          <form class="card-body" id="emi-form">
            <div class="stack">
              <div class="field">
                <label for="principal">Loan amount (₹)</label>
                <input id="principal" class="input" name="principal" inputmode="numeric" value="${esc(calc.principal)}"
                  aria-invalid="${invalid('principal')}" />
                <div class="hint">${calc.principal > 0 ? money(calc.principal) : 'In rupees'}</div>
              </div>
              <div class="field">
                <label for="rate">Annual interest rate (%)</label>
                <input id="rate" class="input" name="rate" inputmode="decimal" value="${esc(calc.rate)}"
                  aria-invalid="${invalid('rate')}" />
              </div>
              <div class="field">
                <label for="months">Tenure (months)</label>
                <input id="months" class="input" name="months" inputmode="numeric" value="${esc(calc.months)}"
                  aria-invalid="${invalid('months')}" />
                <div class="hint">${calc.months > 0 ? `${Math.floor(calc.months / 12)} years${calc.months % 12 ? ` ${calc.months % 12} months` : ''}` : 'In months'}</div>
              </div>
              ${errorText}
              <button class="btn btn-primary" type="submit">Calculate</button>
            </div>
          </form>
        </div>

        <div class="stack">
          <div class="card">
            <div class="card-body">
              ${
                result
                  ? `<div class="emi-result">
                      <div class="emi-hero">
                        <div class="label">Monthly EMI</div>
                        <div class="value">${money(result.monthly)}</div>
                      </div>
                      <div class="review">
                        <div class="review-row"><span class="k">Principal</span><span class="v">${money(result.principal)}</span></div>
                        <div class="review-row"><span class="k">Total interest</span><span class="v">${money(result.interest)}</span></div>
                        <div class="review-row review-total"><span class="k">Total payable</span><span class="v">${money(result.total)}</span></div>
                      </div>
                      <div>
                        <div class="bar" role="img" aria-label="Principal ${(100 - interestShare).toFixed(0)} percent, interest ${interestShare.toFixed(0)} percent">
                          <span style="width:${(100 - interestShare).toFixed(1)}%;background:var(--brand)"></span>
                          <span style="width:${interestShare.toFixed(1)}%;background:#93b0f7"></span>
                        </div>
                        <div class="legend" style="margin-top:8px">
                          <span><span class="swatch" style="background:var(--brand)"></span>Principal</span>
                          <span><span class="swatch" style="background:#93b0f7"></span>Interest</span>
                        </div>
                      </div>
                    </div>`
                  : emptyState(
                      'Enter the loan details',
                      'Principal and tenure must be more than zero.',
                    )
              }
            </div>
          </div>

          ${
            schedule.length
              ? `<div class="card">
                  <div class="card-head"><h2>First 12 instalments</h2><span class="sub">Reducing balance</span></div>
                  <div class="table-wrap">
                    <table>
                      <thead><tr><th>#</th><th class="num">Interest</th><th class="num">Principal</th><th class="num">Balance</th></tr></thead>
                      <tbody>
                        ${schedule
                          .map(
                            (row) => `<tr>
                              <td class="cell-sub">${row.period}</td>
                              <td class="num">${money(row.interest)}</td>
                              <td class="num">${money(row.principal)}</td>
                              <td class="num cell-sub">${money(row.balance)}</td>
                            </tr>`,
                          )
                          .join('')}
                      </tbody>
                    </table>
                  </div>
                </div>`
              : ''
          }
        </div>
      </div>`,
    bind(root, ctx2) {
      const form = root.querySelector('#emi-form');
      form.addEventListener('submit', (event) => {
        event.preventDefault();
        const data = new FormData(form);
        const principal = Number(String(data.get('principal') || '').replace(/[^\d.]/g, ''));
        const rate = Number(String(data.get('rate') || '').replace(/[^\d.]/g, ''));
        const months = Math.round(Number(String(data.get('months') || '').replace(/[^\d]/g, '')));

        if (!(principal > 0)) {
          ctx2.ui.emi = {
            principal,
            rate,
            months,
            error: 'Enter a loan amount greater than zero.',
            errorField: 'principal',
          };
          ctx2.render();
          return;
        }
        if (!(months > 0)) {
          ctx2.ui.emi = {
            principal,
            rate,
            months,
            error: 'Enter a tenure of at least one month.',
            errorField: 'months',
          };
          ctx2.render();
          return;
        }
        ctx2.ui.emi = { principal, rate: Number.isFinite(rate) ? rate : 0, months };
        ctx2.render();
      });
    },
  };
}
