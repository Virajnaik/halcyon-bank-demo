// ledger.js — the parts of the console that have rules: money formatting,
// transfer validation, applying a transfer, and the EMI maths. Kept free of DOM
// code so it can be tested on its own.

const inr = new Intl.NumberFormat('en-IN', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const inrCompact = new Intl.NumberFormat('en-IN', {
  notation: 'compact',
  maximumFractionDigits: 1,
});

export function money(value) {
  const n = Number(value) || 0;
  return `₹${inr.format(n)}`;
}

export function moneyShort(value) {
  return `₹${inrCompact.format(Number(value) || 0)}`;
}

export function formatDate(iso) {
  const d = new Date(iso);
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function formatDateTime(iso) {
  const d = new Date(iso);
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function initials(name) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join('');
}

/* ------------------------------------------------------------------ */
/* summaries                                                           */
/* ------------------------------------------------------------------ */

export function summary(state) {
  const accounts = state.accounts;
  const total = accounts.reduce((sum, a) => sum + a.balance, 0);
  const active = accounts.filter((a) => a.status === 'Active').length;

  const since = Date.now() - 30 * 86400000;
  const recent = state.transactions.filter((t) => new Date(t.date).getTime() >= since);
  const inflow = recent.filter((t) => t.amount > 0).reduce((s, t) => s + t.amount, 0);
  const outflow = recent.filter((t) => t.amount < 0).reduce((s, t) => s + Math.abs(t.amount), 0);

  return { total, accounts: accounts.length, active, inflow, outflow, count30d: recent.length };
}

/** Total balance of all accounts at the end of each of the last `days` days. */
export function balanceSeries(state, days = 30) {
  const now = new Date();
  now.setHours(23, 59, 59, 999);
  const end = now.getTime();
  const start = end - (days - 1) * 86400000;

  const current = state.accounts.reduce((s, a) => s + a.balance, 0);
  const points = [];
  let running = current;

  // Walk backwards from today, undoing each day's movements.
  for (let i = 0; i < days; i += 1) {
    const dayEnd = end - i * 86400000;
    const dayStart = dayEnd - 86400000;
    const movedToday = state.transactions
      .filter((t) => {
        const ts = new Date(t.date).getTime();
        return ts > dayStart && ts <= dayEnd;
      })
      .reduce((s, t) => s + t.amount, 0);
    points.push({ date: new Date(dayEnd), value: Math.round(running * 100) / 100 });
    running -= movedToday;
  }

  points.reverse();
  return points.filter((p) => p.date.getTime() >= start - 86400000);
}

export function filterTransactions(transactions, filters, accountsById) {
  const { query = '', type = 'All', from = '', to = '' } = filters || {};
  const q = query.trim().toLowerCase();
  const fromTs = from ? new Date(`${from}T00:00:00`).getTime() : null;
  const toTs = to ? new Date(`${to}T23:59:59`).getTime() : null;

  return transactions
    .filter((t) => {
      if (type !== 'All' && t.type !== type) return false;
      const ts = new Date(t.date).getTime();
      if (fromTs !== null && ts < fromTs) return false;
      if (toTs !== null && ts > toTs) return false;
      if (!q) return true;
      const account = accountsById[t.accountId];
      const haystack = [t.id, t.note, t.accountId, t.channel, t.type, account ? account.holder : '']
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    })
    .sort((a, b) => new Date(b.date) - new Date(a.date));
}

export function filterAccounts(accounts, filters) {
  const { query = '', type = 'All', status = 'All' } = filters || {};
  const q = query.trim().toLowerCase();
  return accounts
    .filter((a) => (type === 'All' ? true : a.type === type))
    .filter((a) => (status === 'All' ? true : a.status === status))
    .filter((a) =>
      q ? [a.id, a.holder, a.type, a.status].join(' ').toLowerCase().includes(q) : true,
    )
    .sort((a, b) => b.balance - a.balance);
}

/* ------------------------------------------------------------------ */
/* transfers                                                           */
/* ------------------------------------------------------------------ */

export const TRANSFER_LIMIT = 500000;

/**
 * Validate a transfer request. Returns { ok, errors, values } where errors is
 * keyed by field ('from', 'to', 'amount', 'note') plus a 'form' entry for
 * problems that belong to the transfer as a whole.
 */
export function validateTransfer(state, input) {
  const errors = {};
  const byId = Object.fromEntries(state.accounts.map((a) => [a.id, a]));
  const from = byId[input.fromId];
  const to = byId[input.toId];
  const raw = String(input.amount ?? '').trim();
  const note = String(input.note ?? '').trim();

  if (!from) errors.from = 'Choose the account to debit.';
  if (!to) errors.to = 'Choose the account to credit.';

  if (from && to && from.id === to.id) {
    errors.to = 'The two accounts must be different.';
  }
  if (from && from.status !== 'Active') {
    errors.from = `This account is ${from.status.toLowerCase()} and cannot send funds.`;
  }
  if (to && to.status === 'Frozen') {
    errors.to = 'This account is frozen and cannot receive funds.';
  }

  let amount = NaN;
  if (raw === '') {
    errors.amount = 'Enter an amount.';
  } else if (!/^\d*\.?\d{0,2}$/.test(raw)) {
    errors.amount = 'Use digits only, with up to two decimal places.';
  } else {
    amount = Number(raw);
    if (!Number.isFinite(amount)) {
      errors.amount = 'Enter a valid amount.';
    } else if (amount <= 0) {
      errors.amount = 'The amount must be more than zero.';
    } else if (amount > TRANSFER_LIMIT) {
      errors.amount = `A single transfer cannot exceed ${money(TRANSFER_LIMIT)}.`;
    } else if (from && amount > from.balance) {
      errors.amount = `Insufficient funds: ${money(from.balance)} available in ${from.id}.`;
    }
  }

  if (note.length > 80) {
    errors.note = 'Keep the note under 80 characters.';
  }

  const ok = Object.keys(errors).length === 0;
  return {
    ok,
    errors,
    values: { from, to, amount: ok ? Math.round(amount * 100) / 100 : null, note },
  };
}

export function makeReference(now = new Date()) {
  const stamp = now.toISOString().slice(2, 10).replace(/-/g, '');
  const tail = Math.random().toString(36).slice(2, 7).toUpperCase();
  return `TRF-${stamp}-${tail}`;
}

/**
 * Apply a validated transfer. Returns a new state object; the caller persists it.
 * Both accounts get a ledger entry so the balances and the history agree.
 */
export function applyTransfer(state, { fromId, toId, amount, note, user }) {
  const check = validateTransfer(state, { fromId, toId, amount, note });
  if (!check.ok) return { ok: false, errors: check.errors };

  const when = new Date().toISOString();
  const reference = makeReference(new Date(when));
  const accounts = state.accounts.map((a) => {
    if (a.id === fromId) return { ...a, balance: Math.round((a.balance - amount) * 100) / 100 };
    if (a.id === toId) return { ...a, balance: Math.round((a.balance + amount) * 100) / 100 };
    return a;
  });

  const fromBalance = accounts.find((a) => a.id === fromId).balance;
  const toBalance = accounts.find((a) => a.id === toId).balance;
  const fromHolder = state.accounts.find((a) => a.id === fromId).holder;
  const toHolder = state.accounts.find((a) => a.id === toId).holder;
  const label = note || 'Internal transfer';

  const debit = {
    id: `${reference}-D`,
    accountId: fromId,
    date: when,
    type: 'Transfer',
    amount: -amount,
    balanceAfter: fromBalance,
    note: `${label} — to ${toId} (${toHolder})`,
    channel: 'Internal',
    reference,
  };
  const credit = {
    id: `${reference}-C`,
    accountId: toId,
    date: when,
    type: 'Transfer',
    amount,
    balanceAfter: toBalance,
    note: `${label} — from ${fromId} (${fromHolder})`,
    channel: 'Internal',
    reference,
  };

  const next = {
    ...state,
    accounts,
    transactions: [...state.transactions, debit, credit].sort(
      (a, b) => new Date(a.date) - new Date(b.date),
    ),
  };

  const transfer = {
    reference,
    fromId,
    toId,
    amount,
    note: label,
    at: when,
    by: user ? user.name : 'Unknown',
    fromBalance,
    toBalance,
  };

  return { ok: true, state: next, transfer };
}

/* ------------------------------------------------------------------ */
/* EMI                                                                 */
/* ------------------------------------------------------------------ */

/** Monthly EMI for a reducing-balance loan. */
export function emi(principal, annualRatePct, months) {
  const p = Number(principal);
  const n = Number(months);
  const annual = Number(annualRatePct);

  if (!Number.isFinite(p) || !Number.isFinite(n) || p <= 0 || n <= 0) return null;

  const r = annual / 12 / 100;
  const monthly = r === 0 ? p / n : (p * r * (1 + r) ** n) / ((1 + r) ** n - 1);
  const total = monthly * n;

  return {
    monthly: Math.round(monthly * 100) / 100,
    total: Math.round(total * 100) / 100,
    interest: Math.round((total - p) * 100) / 100,
    principal: p,
    months: n,
  };
}

export function amortisation(principal, annualRatePct, months, limit = 12) {
  const summary = emi(principal, annualRatePct, months);
  if (!summary) return [];
  const r = Number(annualRatePct) / 12 / 100;
  let balance = Number(principal);
  const rows = [];

  for (let i = 1; i <= Math.min(months, limit); i += 1) {
    const interest = Math.round(balance * r * 100) / 100;
    const principalPart = Math.round((summary.monthly - interest) * 100) / 100;
    balance = Math.round((balance - principalPart) * 100) / 100;
    rows.push({ period: i, interest, principal: principalPart, balance: Math.max(balance, 0) });
  }
  return rows;
}
