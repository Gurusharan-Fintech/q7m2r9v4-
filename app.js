(function () {
  'use strict';

  var PBKDF2_ITERATIONS = 250000;
  var DEFAULT_LIMIT = 8;

  var snapshot = null;
  var selectedMonth = null;
  var selectedComparison = '';
  var expanded = { niche: false, frequency: false, spend: false };
  var wholeFormat = new Intl.NumberFormat('en-US');

  var payloadEl = document.getElementById('ledger-data');
  var unlockView = document.getElementById('unlockView');
  var noDataView = document.getElementById('noDataView');
  var dashboardView = document.getElementById('dashboardView');
  var unlockForm = document.getElementById('unlockForm');
  var passphraseInput = document.getElementById('passphrase');
  var unlockButton = document.getElementById('unlockButton');
  var unlockError = document.getElementById('unlockError');
  var generatedNote = document.getElementById('generatedNote');
  var monthSelect = document.getElementById('monthSelect');
  var compareSelect = document.getElementById('compareSelect');
  var snapshotMeta = document.getElementById('snapshotMeta');
  var lockButtons = Array.prototype.slice.call(document.querySelectorAll('.lock-button'));

  var textFields = [
    'statTotalSpent', 'heroNote', 'heroTopCategory', 'statRemaining', 'statIncome',
    'statNetFlow', 'statBudgetUtil', 'statBudgetNote', 'topBroadName', 'topBroadAmount',
    'topNicheName', 'topNicheAmount', 'snapshotMeta', 'footerNote',
    'statAvgDaily', 'statAvgTxn', 'statTxnCount', 'statHighest', 'statLowest'
  ];
  var listFields = [
    'broadBreakdown', 'nicheRanking', 'merchantFrequency', 'merchantSpend',
    'incomeSources', 'comparisonContent'
  ];

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function setText(id, value) {
    var node = document.getElementById(id);
    if (node) node.textContent = value === undefined || value === null ? '' : String(value);
  }

  function clearNode(node) {
    if (node) node.replaceChildren();
  }

  function numOrNull(value) {
    if (value === null || value === undefined || value === '') return null;
    var n = Number(value);
    return Number.isFinite(n) ? n : null;
  }

  function num(value) {
    var n = numOrNull(value);
    return n === null ? 0 : n;
  }

  function currencyPrefix() {
    var code = snapshot && snapshot.currency ? String(snapshot.currency).toUpperCase() : 'HKD';
    return code === 'HKD' ? 'HK$' : code + ' ';
  }

  function fmtMoney(cents) {
    var n = numOrNull(cents);
    if (n === null) return '—';
    var rounded = Math.round(n);
    var sign = rounded < 0 ? '-' : '';
    var abs = Math.abs(rounded);
    var whole = Math.floor(abs / 100);
    var frac = String(abs % 100).padStart(2, '0');
    return sign + currencyPrefix() + wholeFormat.format(whole) + '.' + frac;
  }

  function fmtSignedMoney(cents) {
    var n = numOrNull(cents);
    if (n === null) return '—';
    return (n > 0 ? '+' : '') + fmtMoney(n);
  }

  function fmtPct(value) {
    var n = numOrNull(value);
    if (n === null) return '—';
    return (Math.round(n * 10) / 10).toFixed(1) + '%';
  }

  function fmtCount(value) {
    var n = numOrNull(value);
    if (n === null) return '—';
    return wholeFormat.format(Math.round(n));
  }

  function fromBase64(value) {
    var clean = String(value || '').replace(/\s+/g, '');
    var binary = atob(clean);
    var bytes = new Uint8Array(binary.length);
    for (var i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
  }

  function showView(view) {
    unlockView.hidden = view !== 'unlock';
    noDataView.hidden = view !== 'nodata';
    dashboardView.hidden = view !== 'dashboard';
    var unlocked = view === 'dashboard';
    lockButtons.forEach(function (button) { button.hidden = !unlocked; });
  }

  function clearDashboardDom() {
    textFields.forEach(function (id) { setText(id, ''); });
    listFields.forEach(function (id) { clearNode(document.getElementById(id)); });
    var utilBar = document.getElementById('statBudgetUtilBar');
    if (utilBar) {
      utilBar.value = 0;
      utilBar.style.removeProperty('--bar-color');
    }
    var emptyNotice = document.getElementById('emptyMonthNotice');
    if (emptyNotice) emptyNotice.hidden = true;
    clearNode(monthSelect);
    clearNode(compareSelect);
    compareSelect.appendChild(el('option', '', 'None'));
  }

  function deriveKey(phrase, saltBytes) {
    var encoder = new TextEncoder();
    var baseKey = crypto.subtle.importKey(
      'raw',
      encoder.encode(phrase),
      'PBKDF2',
      false,
      ['deriveKey']
    );
    return baseKey.then(function (keyMaterial) {
      return crypto.subtle.deriveKey(
        { name: 'PBKDF2', salt: saltBytes, iterations: PBKDF2_ITERATIONS, hash: 'SHA-256' },
        keyMaterial,
        { name: 'AES-GCM', length: 256 },
        false,
        ['decrypt']
      );
    });
  }

  async function handleUnlock(event) {
    event.preventDefault();
    unlockError.textContent = '';
    var rawPayload = payloadEl ? payloadEl.textContent.trim() : '';
    if (!rawPayload) {
      showView('nodata');
      return;
    }
    var payload;
    try {
      payload = JSON.parse(rawPayload);
    } catch (err) {
      unlockError.textContent = 'Incorrect passphrase or unreadable data.';
      return;
    }
    if (!payload || typeof payload.salt !== 'string' || typeof payload.iv !== 'string' || typeof payload.cipher !== 'string') {
      unlockError.textContent = 'Incorrect passphrase or unreadable data.';
      return;
    }

    var phrase = passphraseInput.value;
    passphraseInput.value = '';
    unlockButton.disabled = true;
    unlockButton.textContent = 'Unlocking…';

    try {
      var salt = fromBase64(payload.salt);
      var iv = fromBase64(payload.iv);
      var cipher = fromBase64(payload.cipher);
      var key = await deriveKey(phrase, salt);
      var plainBuffer = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: iv }, key, cipher);
      var data = JSON.parse(new TextDecoder().decode(plainBuffer));
      if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Invalid snapshot');
      snapshot = data;
      passphraseInput.value = '';
      renderDashboard();
    } catch (err) {
      snapshot = null;
      passphraseInput.value = '';
      unlockError.textContent = 'Incorrect passphrase or unreadable data.';
    } finally {
      unlockButton.disabled = false;
      unlockButton.textContent = 'Unlock';
    }
  }

  function lock() {
    snapshot = null;
    selectedMonth = null;
    selectedComparison = '';
    expanded = { niche: false, frequency: false, spend: false };
    unlockError.textContent = '';
    passphraseInput.value = '';
    clearDashboardDom();
    showView('unlock');
    window.scrollTo(0, 0);
    passphraseInput.focus();
  }

  function monthList() {
    var set = Object.create(null);
    var months = snapshot.months;
    if (Array.isArray(months)) {
      months.forEach(function (m) { if (typeof m === 'string' && m) set[m] = true; });
    }
    var monthly = snapshot.monthly;
    if (monthly && typeof monthly === 'object') {
      Object.keys(monthly).forEach(function (m) { if (m) set[m] = true; });
    }
    return Object.keys(set).sort().reverse();
  }

  function trendList() {
    return Array.isArray(snapshot.trend) ? snapshot.trend.filter(function (t) {
      return t && typeof t === 'object' && typeof t.month === 'string';
    }) : [];
  }

  function leaderName(value) {
    if (value === null || value === undefined) return '—';
    if (typeof value === 'string') return value;
    if (typeof value === 'object') {
      return String(value.name || value.broad || value.category || value.merchant || '—');
    }
    return '—';
  }

  function leaderAmount(value) {
    if (!value || typeof value !== 'object') return '';
    var cents = numOrNull(value.total_cents);
    if (cents === null) cents = numOrNull(value.actual_cents);
    if (cents === null) cents = numOrNull(value.spent_cents);
    return cents === null ? '' : fmtMoney(cents);
  }

  function renderDashboard() {
    var months = monthList();
    clearNode(monthSelect);
    months.forEach(function (month) {
      monthSelect.appendChild(el('option', '', month));
    });
    if (months.length === 0) monthSelect.appendChild(el('option', '', 'No months'));
    selectedMonth = months.length ? months[0] : null;
    selectedComparison = '';
    monthSelect.value = selectedMonth || '';

    var generated = snapshot.generated_at ? String(snapshot.generated_at) : '';
    var meta = generated ? 'Generated ' + generated : 'Aggregate statistics snapshot';
    if (typeof snapshot.schema === 'number' || typeof snapshot.schema === 'string') {
      meta += ' · Schema ' + snapshot.schema;
    }
    setText('snapshotMeta', meta);
    setText('footerNote', 'Figures are monthly aggregates' + (generated ? ' generated ' + generated : '') + '. No individual transactions are included.');

    renderMonth(selectedMonth);
    showView('dashboard');
  }

  function renderMonth(month) {
    expanded = { niche: false, frequency: false, spend: false };
    var monthly = snapshot.monthly && typeof snapshot.monthly === 'object' ? snapshot.monthly : {};
    var record = month && monthly[month] && typeof monthly[month] === 'object' ? monthly[month] : {};
    var ov = record.overview && typeof record.overview === 'object' ? record.overview : {};

    setText('statTotalSpent', fmtMoney(ov.total_spent_cents));
    setText('statRemaining', fmtMoney(ov.remaining_budget_cents));
    setText('statIncome', fmtMoney(ov.total_income_cents));
    setText('statNetFlow', fmtMoney(ov.net_cash_flow_cents));

    var util = numOrNull(ov.budget_utilisation_pct);
    if (util === null && numOrNull(ov.total_budget_cents) && numOrNull(ov.total_spent_cents)) {
      util = (num(ov.total_spent_cents) / num(ov.total_budget_cents)) * 100;
    }
    setText('statBudgetUtil', fmtPct(util));
    var utilBar = document.getElementById('statBudgetUtilBar');
    if (utilBar) {
      utilBar.value = util === null ? 0 : Math.min(100, Math.max(0, util));
      if (util !== null && util > 100) utilBar.style.setProperty('--bar-color', '#C1121F');
      else utilBar.style.removeProperty('--bar-color');
    }
    setText('statBudgetNote', ov.total_budget_cents !== undefined
      ? 'Budget ' + fmtMoney(ov.total_budget_cents) + ' · share of budget used'
      : 'Share of the monthly budget used');

    var broad = Array.isArray(record.broad_categories) ? record.broad_categories.slice() : [];
    var niche = Array.isArray(record.niche_categories) ? record.niche_categories.slice() : [];
    var freq = Array.isArray(record.merchant_frequency) ? record.merchant_frequency.slice() : [];
    var spend = Array.isArray(record.merchant_spend) ? record.merchant_spend.slice() : [];
    var income = Array.isArray(record.income_by_source) ? record.income_by_source.slice() : [];

    var hasOverview = Object.keys(ov).length > 0;
    var hasLists = broad.length || niche.length || freq.length || spend.length || income.length;
    var emptyNotice = document.getElementById('emptyMonthNotice');
    if (emptyNotice) emptyNotice.hidden = !(!hasOverview && !hasLists);

    var topBroad = record.top_broad_category !== undefined ? record.top_broad_category : (broad[0] || null);
    var topNiche = record.top_niche_category !== undefined ? record.top_niche_category : (niche[0] || null);
    setText('topBroadName', leaderName(topBroad));
    setText('topBroadAmount', leaderAmount(topBroad));
    setText('topNicheName', leaderName(topNiche));
    setText('topNicheAmount', leaderAmount(topNiche));

    var topShare = numOrNull(broad[0] && broad[0].pct_of_spending);
    if (topShare !== null) {
      setText('heroTopCategory', 'Largest category: ' + leaderName(broad[0]) + ' (' + fmtPct(topShare) + ' of spending)');
    } else if (topBroad && leaderName(topBroad) !== '—') {
      setText('heroTopCategory', 'Largest category: ' + leaderName(topBroad));
    } else {
      setText('heroTopCategory', '');
    }
    var deficit = numOrNull(ov.remaining_budget_cents);
    setText('heroNote', deficit !== null && deficit < 0
      ? 'Over budget by ' + fmtMoney(Math.abs(deficit)) + '.'
      : 'Monthly total from aggregate figures.');

    setText('statAvgDaily', fmtMoney(ov.average_daily_expenditure_cents));
    setText('statAvgTxn', fmtMoney(ov.average_transaction_value_cents));
    setText('statTxnCount', fmtCount(ov.transaction_count));
    setText('statHighest', fmtMoney(ov.highest_expense_cents));
    setText('statLowest', fmtMoney(ov.lowest_expense_cents));

    renderBroad(broad);
    renderRanked('nicheRanking', niche, DEFAULT_LIMIT, 'niche', function (item) {
      var parts = [];
      var share = fmtPct(item.pct_of_spending);
      if (share !== '—') parts.push(share + ' of spending');
      var count = item.transaction_count;
      if (numOrNull(count) !== null) parts.push(fmtCount(count) + ' transactions');
      if (item.broad) parts.push(String(item.broad));
      return parts.join(' · ');
    });
    renderRanked('merchantFrequency', freq, DEFAULT_LIMIT, 'frequency', function (item) {
      var parts = [];
      var total = fmtMoney(item.total_cents);
      if (total !== '—') parts.push(total + ' total');
      var avg = fmtMoney(item.average_cents);
      if (avg !== '—') parts.push('avg ' + avg);
      return parts.join(' · ');
    }, function (item) {
      var count = numOrNull(item.transaction_count);
      return count === null ? '—' : fmtCount(count) + (count === 1 ? ' visit' : ' visits');
    }, 'transaction_count');
    renderRanked('merchantSpend', spend, DEFAULT_LIMIT, 'spend', function (item) {
      var parts = [];
      var count = numOrNull(item.transaction_count);
      if (count !== null) parts.push(fmtCount(count) + (count === 1 ? ' visit' : ' visits'));
      var avg = fmtMoney(item.average_cents);
      if (avg !== '—') parts.push('avg ' + avg);
      return parts.join(' · ');
    }, function (item) {
      return fmtMoney(item.total_cents);
    }, 'total_cents');
    renderRanked('incomeSources', income, 20, null, function (item) {
      var count = numOrNull(item.transaction_count);
      return count === null ? '' : fmtCount(count) + (count === 1 ? ' transaction' : ' transactions');
    });

    renderComparison(month || '');
  }

  function renderBroad(items) {
    var container = document.getElementById('broadBreakdown');
    clearNode(container);
    if (!items.length) {
      container.appendChild(el('p', 'surface-note', 'No broad category figures for this month.'));
      return;
    }
    items.sort(function (a, b) { return num(b && b.actual_cents) - num(a && a.actual_cents); });
    items.forEach(function (item) {
      if (!item || typeof item !== 'object') return;
      var row = el('div', 'bar-row');
      row.appendChild(el('span', 'bar-label', String(item.name || 'Uncategorised')));
      row.appendChild(el('span', 'bar-amount', fmtMoney(item.actual_cents)));

      var budget = numOrNull(item.budget_cents);
      var actual = numOrNull(item.actual_cents);
      var util = numOrNull(item.utilisation_pct);
      if (util === null && budget && actual !== null && budget > 0) {
        util = (actual / budget) * 100;
      }
      var bar = el('progress', 'bar-track');
      bar.max = 100;
      if (util !== null) {
        bar.value = Math.min(100, Math.max(0, util));
        if (util > 100) bar.style.setProperty('--bar-color', '#C1121F');
      } else {
        bar.value = Math.min(100, Math.max(0, num(item.pct_of_spending)));
      }
      bar.setAttribute('aria-label', String(item.name || 'Category') + ' budget utilisation');
      row.appendChild(bar);

      var meta = [];
      if (budget !== null) meta.push('Budget ' + fmtMoney(budget));
      else meta.push('No budget set');
      if (actual !== null) meta.push('Actual ' + fmtMoney(actual));
      if (util !== null) meta.push(fmtPct(util) + ' of budget');
      var share = fmtPct(item.pct_of_spending);
      if (share !== '—') meta.push(share + ' of spending');
      if (numOrNull(item.transaction_count) !== null) meta.push(fmtCount(item.transaction_count) + ' transactions');
      row.appendChild(el('span', 'bar-meta', meta.join(' · ')));
      container.appendChild(row);
    });
  }

  function renderRanked(containerId, items, limit, expandKey, subFn, primaryFn, sortKey) {
    var container = document.getElementById(containerId);
    clearNode(container);
    if (!items.length) {
      container.appendChild(el('li', 'rank-empty', 'No figures recorded for this month.'));
      var more = document.querySelector('[data-expand="' + expandKey + '"]');
      if (more) more.hidden = true;
      return;
    }
    var key = sortKey || 'total_cents';
    items.sort(function (a, b) {
      var pa = numOrNull(a && a[key]);
      var pb = numOrNull(b && b[key]);
      if (pa === null) pa = -Infinity;
      if (pb === null) pb = -Infinity;
      if (pb !== pa) return pb - pa;
      return num(b && b.transaction_count) - num(a && a.transaction_count);
    });
    var visible = expandKey && expanded[expandKey] ? items : items.slice(0, limit);
    visible.forEach(function (item, index) {
      if (!item || typeof item !== 'object') return;
      var li = el('li');
      li.appendChild(el('span', 'rank-index', String(index + 1)));
      li.appendChild(el('span', 'rank-name', String(
        item.name || item.merchant || item.source || item.broad || 'Unnamed'
      )));
      var primary = primaryFn ? primaryFn(item) : fmtMoney(item.total_cents);
      li.appendChild(el('span', 'rank-amount', primary));
      var sub = subFn ? subFn(item) : '';
      if (sub) li.appendChild(el('span', 'rank-sub', sub));
      container.appendChild(li);
    });
    var moreButton = document.querySelector('[data-expand="' + expandKey + '"]');
    if (moreButton) {
      moreButton.hidden = !expandKey || items.length <= limit;
      moreButton.textContent = expanded[expandKey] ? 'Show fewer' : 'Show all (' + items.length + ')';
    }
  }

  function renderComparison(month) {
    clearNode(compareSelect);
    compareSelect.appendChild(el('option', '', 'None'));

    var trend = trendList();
    var candidates = [];
    var seen = Object.create(null);
    trend.forEach(function (t) {
      if (t.month && t.month !== month && !seen[t.month]) {
        seen[t.month] = true;
        candidates.push(t.month);
      }
    });
    monthList().forEach(function (m) {
      if (m !== month && !seen[m]) {
        seen[m] = true;
        candidates.push(m);
      }
    });
    candidates.sort().reverse();
    candidates.forEach(function (m) {
      compareSelect.appendChild(el('option', '', m));
    });

    var byMonth = Object.create(null);
    trend.forEach(function (t) { byMonth[t.month] = t; });
    var monthly = snapshot.monthly && typeof snapshot.monthly === 'object' ? snapshot.monthly : {};
    var index = candidates.indexOf(previousMonth(month));
    var defaultOther = index >= 0 ? candidates[index] : (candidates[0] || '');
    var otherMonth = selectedComparison && candidates.indexOf(selectedComparison) >= 0
      ? selectedComparison : defaultOther;
    selectedComparison = otherMonth;
    compareSelect.value = otherMonth;

    drawComparison(month, otherMonth);
    renderTrend(trend);
  }

  function previousMonth(month) {
    if (!/^\d{4}-\d{2}$/.test(month)) return '';
    var year = Number(month.slice(0, 4));
    var mon = Number(month.slice(5, 7)) - 1;
    if (mon === 0) { year -= 1; mon = 11; }
    return year + '-' + String(mon + 1).padStart(2, '0');
  }

  function drawComparison(month, otherMonth) {
    var byMonth = Object.create(null);
    trendList().forEach(function (t) { byMonth[t.month] = t; });
    var monthly = snapshot && snapshot.monthly && typeof snapshot.monthly === 'object' ? snapshot.monthly : {};
    var currentOverview = monthly[month] && monthly[month].overview ? monthly[month].overview : {};
    var otherOverview = monthly[otherMonth] && monthly[otherMonth].overview ? monthly[otherMonth].overview : {};
    var currentTrend = byMonth[month] || {};
    var otherTrend = byMonth[otherMonth] || {};

    var current = {
      total_spent_cents: numOrNull(currentOverview.total_spent_cents) !== null ? currentOverview.total_spent_cents : currentTrend.spent_cents,
      total_income_cents: numOrNull(currentOverview.total_income_cents) !== null ? currentOverview.total_income_cents : currentTrend.income_cents,
      total_budget_cents: numOrNull(currentOverview.total_budget_cents) !== null ? currentOverview.total_budget_cents : currentTrend.budget_cents,
      net_cash_flow_cents: numOrNull(currentOverview.net_cash_flow_cents) !== null ? currentOverview.net_cash_flow_cents : currentTrend.net_cash_flow_cents
    };
    var other = {
      spent_cents: numOrNull(otherOverview.total_spent_cents) !== null ? otherOverview.total_spent_cents : otherTrend.spent_cents,
      income_cents: numOrNull(otherOverview.total_income_cents) !== null ? otherOverview.total_income_cents : otherTrend.income_cents,
      budget_cents: numOrNull(otherOverview.total_budget_cents) !== null ? otherOverview.total_budget_cents : otherTrend.budget_cents,
      net_cash_flow_cents: numOrNull(otherOverview.net_cash_flow_cents) !== null ? otherOverview.net_cash_flow_cents : otherTrend.net_cash_flow_cents
    };
    var rows = [
      { label: 'Total spent', current: current.total_spent_cents, other: other.spent_cents, spent: true },
      { label: 'Income / refunds', current: current.total_income_cents, other: other.income_cents, spent: false },
      { label: 'Monthly budget', current: current.total_budget_cents, other: other.budget_cents, neutral: true },
      { label: 'Net cash flow', current: current.net_cash_flow_cents, other: other.net_cash_flow_cents, spent: false }
    ];
    var container = document.getElementById('comparisonContent');
    var box = document.getElementById('comparisonBox');
    if (!box) {
      box = el('div', 'compare-box');
      box.id = 'comparisonBox';
      container.appendChild(box);
    }
    clearNode(box);
    if (!otherMonth) {
      box.appendChild(el('p', 'surface-note', 'Choose another month to compare spending, income, budget and net cash flow.'));
      return;
    }
    var currentMonth = month || 'Selected';
    rows.forEach(function (row) {
      var a = numOrNull(row.current);
      var b = numOrNull(row.other);
      var line = el('div', 'compare-row');
      line.appendChild(el('span', 'compare-title', row.label));
      var detail = el('span', 'compare-detail',
        currentMonth + ': ' + fmtMoney(a) + ' · ' + otherMonth + ': ' + fmtMoney(b));
      line.appendChild(detail);
      if (a !== null && b !== null) {
        var delta = a - b;
        var deltaClass = 'compare-delta';
        if (!row.neutral) {
          var favorable = row.spent ? delta <= 0 : delta >= 0;
          deltaClass += favorable ? ' number-credit' : ' number-debit';
        }
        line.appendChild(el('span', deltaClass, fmtSignedMoney(delta)));
      } else {
        line.appendChild(el('span', 'compare-delta', '—'));
      }
      box.appendChild(line);
    });
  }

  function renderTrend(trend) {
    var existing = document.getElementById('recentTrend');
    if (existing) existing.remove();
    if (trend.length < 2) return;
    var sorted = trend.slice().sort(function (a, b) { return String(a.month).localeCompare(String(b.month)); }).slice(-6).reverse();
    var max = 1;
    sorted.forEach(function (t) {
      max = Math.max(max, num(t.spent_cents), num(t.budget_cents));
    });
    var wrap = el('div', 'recent-trend', '');
    wrap.id = 'recentTrend';
    wrap.appendChild(el('p', 'leader-label trend-heading', 'Recent months'));
    var list = el('div', 'trend-list');
    sorted.forEach(function (t) {
      var row = el('div', 'trend-row');
      row.appendChild(el('span', 'trend-month', String(t.month)));
      var bars = el('div', 'trend-bars');
      var budgetTrack = el('div', 'trend-track');
      var budgetFill = el('div', 'trend-fill trend-fill-budget');
      budgetFill.style.width = Math.min(100, (num(t.budget_cents) / max) * 100) + '%';
      budgetTrack.appendChild(budgetFill);
      var spentTrack = el('div', 'trend-track');
      var spentFill = el('div', 'trend-fill trend-fill-spend');
      spentFill.style.width = Math.min(100, (num(t.spent_cents) / max) * 100) + '%';
      spentTrack.appendChild(spentFill);
      bars.appendChild(budgetTrack);
      bars.appendChild(spentTrack);
      row.appendChild(bars);
      row.appendChild(el('span', 'trend-amount', fmtMoney(t.spent_cents)));
      list.appendChild(row);
    });
    wrap.appendChild(list);
    var container = document.getElementById('comparisonContent');
    var box = document.getElementById('comparisonBox');
    if (box && box.nextSibling) container.insertBefore(wrap, box.nextSibling);
    else container.appendChild(wrap);
  }

  function init() {
    var payloadText = payloadEl ? payloadEl.textContent.trim() : '';
    var hasSubtle = !!(window.crypto && window.crypto.subtle && window.TextEncoder && window.TextDecoder);

    unlockForm.addEventListener('submit', handleUnlock);
    lockButtons.forEach(function (button) {
      button.addEventListener('click', lock);
    });
    monthSelect.addEventListener('change', function () {
      selectedMonth = monthSelect.value;
      renderMonth(selectedMonth);
    });
    compareSelect.addEventListener('change', function () {
      selectedComparison = compareSelect.value;
      drawComparison(selectedMonth, selectedComparison);
    });
    document.querySelectorAll('[data-expand]').forEach(function (button) {
      button.addEventListener('click', function () {
        var key = button.getAttribute('data-expand');
        expanded[key] = !expanded[key];
        renderMonth(selectedMonth);
      });
    });

    if (!payloadText) {
      showView('nodata');
      return;
    }
    if (!hasSubtle) {
      showView('unlock');
      unlockError.textContent = 'This browser cannot decrypt the file. Open it in Chrome on Android or from an HTTPS address.';
      unlockButton.disabled = true;
      return;
    }
    showView('unlock');
    passphraseInput.focus();

    if ('serviceWorker' in navigator &&
        (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
      window.addEventListener('load', function () {
        navigator.serviceWorker.register('sw.js').catch(function () {});
      });
    }
  }

  init();
})();
