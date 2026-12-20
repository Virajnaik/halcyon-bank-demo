// data.js — seed data for the Halcyon Bank operations demo.
//
// Everything in this file is mock data. For each account we generate a handful
// of dated movements, sort them into date order, and then walk forward from the
// opening balance so every `balanceAfter` in the ledger agrees with the balance
// shown on the account.

const STORAGE_KEY = 'halcyon.state.v1';
const SESSION_KEY = 'halcyon.session.v1';
const DAY = 86400000;

export const STAFF = [
  { id: 'u1', name: 'Aditi Menon', role: 'Teller', branch: 'Fort Branch' },
  { id: 'u2', name: 'Rohit Bhatt', role: 'Operations', branch: 'Fort Branch' },
  { id: 'u3', name: 'Sana Fernandes', role: 'Branch Manager', branch: 'Fort Branch' },
];

const ACCOUNTS = [
  {
    id: 'ACC-1001',
    holder: 'Priya Sharma',
    type: 'Savings',
    status: 'Active',
    opened: '2019-03-12',
    opening: 365000,
  },
  {
    id: 'ACC-1002',
    holder: 'Rahul Mehta',
    type: 'Current',
    status: 'Active',
    opened: '2017-11-02',
    opening: 1180000,
  },
  {
    id: 'ACC-1003',
    holder: 'Anjali Deshmukh',
    type: 'Savings',
    status: 'Active',
    opened: '2021-06-18',
    opening: 61000,
  },
  {
    id: 'ACC-1004',
    holder: 'Imran Qureshi',
    type: 'Savings',
    status: 'Active',
    opened: '2020-01-27',
    opening: 198000,
  },
  {
    id: 'ACC-1005',
    holder: 'Neha Kulkarni',
    type: 'Current',
    status: 'Dormant',
    opened: '2018-08-09',
    opening: 12400,
  },
  {
    id: 'ACC-1006',
    holder: 'Vikram Rao',
    type: 'Savings',
    status: 'Active',
    opened: '2016-04-15',
    opening: 902000,
  },
  {
    id: 'ACC-1007',
    holder: 'Sunita Iyer',
    type: 'Current',
    status: 'Active',
    opened: '2022-02-21',
    opening: 298000,
  },
  {
    id: 'ACC-1008',
    holder: 'Arjun Nair',
    type: 'Savings',
    status: 'Frozen',
    opened: '2023-05-30',
    opening: 47000,
  },
];

const CREDIT_NOTES = [
  'NEFT credit — salary',
  'UPI received — Sharma Traders',
  'Cash deposit at counter',
  'IMPS credit — refund',
  'Cheque cleared — invoice 2291',
  'Interest credit',
];

const DEBIT_NOTES = [
  'UPI paid — electricity board',
  'ATM withdrawal',
  'NEFT debit — rent',
  'Card payment — vendor',
  'Cheque issued — 004412',
  'Auto-debit — insurance premium',
];

// Small deterministic PRNG so the demo looks identical on every machine.
function makeRandom(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function buildLedger(now) {
  const transactions = [];
  const closing = {};
  let counter = 2000;

  ACCOUNTS.forEach((account, index) => {
    const random = makeRandom(9173 + index * 41);
    const movements = [];
    const count = 9 + Math.floor(random() * 5);

    for (let i = 0; i < count; i += 1) {
      const daysAgo = Math.round(random() * 44) + 1;
      const when = new Date(now - daysAgo * DAY);
      when.setHours(9 + Math.floor(random() * 9), Math.floor(random() * 60), 0, 0);

      const isCredit = random() > 0.62;
      const magnitude = Math.round((random() * 48000 + 1200) / 100) * 100;
      movements.push({
        date: when.toISOString(),
        type: isCredit ? 'Credit' : 'Debit',
        amount: isCredit ? magnitude : -magnitude,
        note: isCredit
          ? CREDIT_NOTES[Math.floor(random() * CREDIT_NOTES.length)]
          : DEBIT_NOTES[Math.floor(random() * DEBIT_NOTES.length)],
        channel: random() > 0.5 ? 'UPI' : random() > 0.5 ? 'NEFT' : 'Branch',
      });
    }

    movements.sort((a, b) => new Date(a.date) - new Date(b.date));

    let balance = account.opening;
    movements.forEach((movement) => {
      // Keep every seeded account comfortably in credit.
      if (movement.amount < 0 && balance + movement.amount < 5000) return;
      balance = Math.round((balance + movement.amount) * 100) / 100;
      counter += 1;
      transactions.push({
        id: `TXN-${counter}`,
        accountId: account.id,
        date: movement.date,
        type: movement.type,
        amount: movement.amount,
        balanceAfter: balance,
        note: movement.note,
        channel: movement.channel,
      });
    });

    closing[account.id] = balance;
  });

  transactions.sort((a, b) => new Date(a.date) - new Date(b.date));
  return { transactions, closing };
}

export function createInitialState() {
  const now = Date.now();
  const { transactions, closing } = buildLedger(now);
  return {
    accounts: ACCOUNTS.map((account) => ({
      id: account.id,
      holder: account.holder,
      type: account.type,
      status: account.status,
      opened: account.opened,
      balance: closing[account.id] ?? account.opening,
    })),
    transactions,
    createdAt: new Date(now).toISOString(),
  };
}

export function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createInitialState();
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.accounts) || !Array.isArray(parsed.transactions)) {
      return createInitialState();
    }
    return parsed;
  } catch {
    return createInitialState();
  }
}

export function saveState(state) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    /* Storage may be unavailable or full; the demo keeps working in memory. */
  }
}

export function clearState() {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* ignore */
  }
}

export function loadSession() {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function saveSession(user) {
  try {
    if (user) localStorage.setItem(SESSION_KEY, JSON.stringify(user));
    else localStorage.removeItem(SESSION_KEY);
  } catch {
    /* ignore */
  }
}
