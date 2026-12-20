// ui.js — small rendering helpers shared by the views: escaping, icons,
// badges, table skeletons and the balance chart.

import { money, moneyShort, formatDate, formatDateTime, initials } from './ledger.js';

export { money, moneyShort, formatDate, formatDateTime, initials };

export function esc(value) {
  return String(value ?? '').replace(
    /[&<>"']/g,
    (ch) =>
      ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;',
      })[ch],
  );
}

const ICONS = {
  dashboard:
    '<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>',
  accounts:
    '<rect x="2.5" y="5" width="19" height="14" rx="2.5"/><path d="M2.5 10h19"/><path d="M6.5 15h4"/>',
  transactions: '<path d="M4 6h16M4 12h16M4 18h10"/>',
  transfer: '<path d="M4 8h13l-3-3M20 16H7l3 3"/>',
  emi: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 7h8M8 12h2M12 12h2M16 12h.01M8 16h2M12 16h2M16 16h.01"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4 4"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7"/>',
  alert: '<circle cx="12" cy="12" r="9"/><path d="M12 8v5M12 16.5h.01"/>',
  arrowIn: '<path d="M12 19V5M6 11l6-6 6 6"/>',
  arrowOut: '<path d="M12 5v14M6 13l6 6 6-6"/>',
  chevron: '<path d="M9 6l6 6-6 6"/>',
  card: '<rect x="2.5" y="5" width="19" height="14" rx="2.5"/><path d="M2.5 10h19"/>',
  lock: '<rect x="4.5" y="10" width="15" height="10" rx="2"/><path d="M8 10V7.5a4 4 0 018 0V10"/>',
  shield: '<path d="M12 3l7 3v6c0 4.2-2.9 7.6-7 9-4.1-1.4-7-4.8-7-9V6l7-3z"/>',
  bolt: '<path d="M13 3L5 14h6l-1 7 8-11h-6l1-7z"/>',
};

export function icon(name, size = 16, cls = '') {
  const path = ICONS[name] || '';
  return `<svg class="${cls}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none"
    stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"
    aria-hidden="true">${path}</svg>`;
}

export function statusBadge(status) {
  const cls =
    {
      Active: 'badge-active',
      Dormant: 'badge-dormant',
      Frozen: 'badge-frozen',
    }[status] || 'badge-plain';
  return `<span class="badge ${cls}">${esc(status)}</span>`;
}

export function typeBadge(type) {
  return `<span class="badge badge-plain">${esc(type)}</span>`;
}

export function signedAmount(amount) {
  const cls = amount < 0 ? 'amount-neg' : 'amount-pos';
  const sign = amount < 0 ? '−' : '+';
  return `<span class="${cls}">${sign}${money(Math.abs(amount))}</span>`;
}

export function skeletonTable(rows = 5, cols = 5) {
  let html = '';
  for (let i = 0; i < rows; i += 1) {
    html += '<tr class="skeleton-row" aria-hidden="true">';
    for (let c = 0; c < cols; c += 1) {
      const width = c === 0 ? 60 : c === cols - 1 ? 40 : 70 + ((i + c) % 3) * 10;
      html += `<td><div class="skeleton skeleton-line" style="width:${width}%"></div></td>`;
    }
    html += '</tr>';
  }
  return html;
}

export function skeletonCards(count = 4) {
  return Array.from({ length: count })
    .map(
      () => `<div class="card"><div class="card-body"><div class="skeleton skeleton-line" style="width:40%;height:10px"></div>
      <div class="skeleton skeleton-line" style="width:65%;height:22px;margin-top:12px"></div></div></div>`,
    )
    .join('');
}

export function emptyState(title, message, action = '') {
  return `<div class="empty"><h3>${esc(title)}</h3><p>${esc(message)}</p>${action}</div>`;
}

/**
 * Area chart of balance over time. Rendered as plain SVG so it needs no
 * library and scales with the container.
 */
export function balanceChart(points) {
  if (!points.length) return emptyState('No data yet', 'Movements will appear here.');

  const W = 640;
  const H = 200;
  const padL = 56;
  const padR = 12;
  const padT = 12;
  const padB = 26;

  const values = points.map((p) => p.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const lo = min - span * 0.15;
  const hi = max + span * 0.15;

  const x = (i) => padL + (i * (W - padL - padR)) / Math.max(points.length - 1, 1);
  const y = (v) => padT + (1 - (v - lo) / (hi - lo)) * (H - padT - padB);

  const line = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`)
    .join(' ');
  const area = `${line} L${x(points.length - 1).toFixed(1)},${(H - padB).toFixed(1)} L${padL},${(H - padB).toFixed(1)} Z`;

  const ticks = [0, 0.5, 1].map((t) => lo + t * (hi - lo));
  const grid = ticks
    .map(
      (t) =>
        `<line x1="${padL}" x2="${W - padR}" y1="${y(t).toFixed(1)}" y2="${y(t).toFixed(1)}" />
         <text class="chart-axis" x="${padL - 8}" y="${(y(t) + 3).toFixed(1)}" text-anchor="end">${moneyShort(t)}</text>`,
    )
    .join('');

  const first = points[0];
  const last = points[points.length - 1];
  const xLabels = `
    <text class="chart-axis" x="${padL}" y="${H - 6}">${formatDate(first.date)}</text>
    <text class="chart-axis" x="${W - padR}" y="${H - 6}" text-anchor="end">${formatDate(last.date)}</text>`;

  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img"
    aria-label="Total balance from ${formatDate(first.date)} to ${formatDate(last.date)}, ending at ${money(last.value)}">
    <defs>
      <linearGradient id="areaFill" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#1d4ed8" stop-opacity="0.16" />
        <stop offset="100%" stop-color="#1d4ed8" stop-opacity="0" />
      </linearGradient>
    </defs>
    <g class="chart-grid">${grid}</g>
    <path class="chart-area" d="${area}" />
    <path class="chart-line" d="${line}" />
    <circle class="chart-dot" cx="${x(points.length - 1).toFixed(1)}" cy="${y(last.value).toFixed(1)}" r="3.5" />
    ${xLabels}
  </svg>`;
}

let toastTimer = null;
export function toast(message) {
  let host = document.querySelector('.toast-host');
  if (!host) {
    host = document.createElement('div');
    host.className = 'toast-host';
    document.body.appendChild(host);
  }
  host.innerHTML = `<div class="toast" role="status">${esc(message)}</div>`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    host.innerHTML = '';
  }, 2600);
}

export function debounce(fn, wait = 140) {
  let t = null;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), wait);
  };
}
