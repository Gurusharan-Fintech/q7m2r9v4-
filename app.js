/* Shared shell, decryption, utilities and chart primitives for Ledger mobile.
   Page renderers live in page-*.js and register on window.LedgerPages. */
(function () {
  'use strict';

  var PBKDF2_ITERATIONS = 250000;
  var PAGES = ['overview', 'analytics', 'budgets', 'activity'];
  var snapshot = null;
  var currentPage = 'overview';
  var currentMonth = null;
  var wholeFormat = new Intl.NumberFormat('en-US');

  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }
  function money(cents) {
    return 'HKD ' + (Number(cents || 0) / 100).toLocaleString('en-HK', {
      minimumFractionDigits: 2, maximumFractionDigits: 2
    });
  }
  function signedMoney(cents) {
    return (cents < 0 ? '-' : '') + money(Math.abs(cents));
  }
  function integer(value) {
    return wholeFormat.format(Math.round(Number(value || 0)));
  }
  function percent(value) {
    return (Number(value || 0)).toFixed(1) + '%';
  }
  function monthLabel(month) {
    if (!month) return '';
    var parts = String(month).split('-');
    var names = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return (names[Number(parts[1]) - 1] || parts[1]) + ' ' + parts[0];
  }
  function formatDay(day) {
    if (!day) return '';
    var parts = String(day).split('-');
    var names = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return Number(parts[2]) + ' ' + (names[Number(parts[1]) - 1] || parts[1]) + ' ' + parts[0];
  }
  function empty(message) {
    return '<div class="empty-state">' + esc(message) + '</div>';
  }
  function unb64(value) {
    var text = atob(value);
    var out = new Uint8Array(text.length);
    for (var i = 0; i < text.length; i++) out[i] = text.charCodeAt(i);
    return out;
  }
  function deriveKey(phrase, saltBytes) {
    return crypto.subtle.importKey('raw', new TextEncoder().encode(phrase), 'PBKDF2', false, ['deriveKey'])
      .then(function (base) {
        return crypto.subtle.deriveKey(
          { name: 'PBKDF2', salt: saltBytes, iterations: PBKDF2_ITERATIONS, hash: 'SHA-256' },
          base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']
        );
      });
  }
  function decrypt(payload, phrase) {
    return deriveKey(phrase, unb64(payload.salt)).then(function (key) {
      return crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: unb64(payload.iv) }, key, unb64(payload.cipher)
      );
    }).then(function (plain) {
      return JSON.parse(new TextDecoder().decode(plain));
    });
  }

  /* ---- chart primitives ---- */
  function groupedChart(node, rows, secondLabel, selectedMonth) {
    if (!node) return;
    if (!rows || !rows.length) { node.innerHTML = empty('No completed statements yet.'); return; }
    var width = 720, height = 220, padLeft = 48, padRight = 16, padTop = 40, padBottom = 34;
    var plotWidth = width - padLeft - padRight, plotHeight = height - padTop - padBottom;
    var max = Math.max(1, Math.max.apply(null, rows.map(function (r) {
      return Math.max(r.spent_cents || 0, r.income_cents || 0);
    })));
    var step = plotWidth / rows.length;
    var barWidth = Math.min(26, Math.max(8, step * 0.28));
    var grid = [0, 0.5, 1].map(function (ratio) {
      var y = padTop + plotHeight * (1 - ratio);
      return '<line class="grid" x1="' + padLeft + '" y1="' + y + '" x2="' + (width - padRight) + '" y2="' + y + '"></line>';
    }).join('');
    var bars = rows.map(function (row, i) {
      var center = padLeft + step * i + step / 2;
      var spendH = Math.max(0, (row.spent_cents || 0) / max * plotHeight);
      var incomeH = Math.max(0, (row.income_cents || 0) / max * plotHeight);
      var spendX = center - barWidth - 2, incomeX = center + 2;
      var label = monthLabel(row.month) + (row.month === selectedMonth ? ' (selected)' : '');
      return '<rect class="bar bar-spend" x="' + spendX + '" y="' + (padTop + plotHeight - spendH) +
        '" width="' + barWidth + '" height="' + spendH + '" rx="3"><title>' + esc(row.month) +
        ' spent: ' + esc(money(row.spent_cents)) + '</title></rect>' +
        '<rect class="bar bar-income" x="' + incomeX + '" y="' + (padTop + plotHeight - incomeH) +
        '" width="' + barWidth + '" height="' + incomeH + '" rx="3"><title>' + esc(row.month) +
        ' ' + esc((secondLabel || 'refunds').toLowerCase()) + ': ' + esc(money(row.income_cents)) +
        '</title></rect>' +
        '<text class="label" x="' + (spendX + barWidth / 2 - 8) + '" y="' + (padTop + plotHeight - spendH - 5) +
        '" text-anchor="middle">' + esc(integer(Math.round((row.spent_cents || 0) / 100))) + '</text>' +
        '<text class="label" x="' + (incomeX + barWidth / 2 + 8) + '" y="' + (padTop + plotHeight - incomeH - 5) +
        '" text-anchor="middle">' + esc(integer(Math.round((row.income_cents || 0) / 100))) + '</text>' +
        '<text class="label" x="' + center + '" y="' + (height - 10) + '" text-anchor="middle">' + esc(label) + '</text>';
    }).join('');
    node.innerHTML = '<svg viewBox="0 0 ' + width + ' ' + height + '" role="img" aria-label="Monthly spending and ' +
      esc(secondLabel || 'refunds') + '">' +
      '<rect class="bar-spend" x="' + padLeft + '" y="4" width="10" height="10"></rect>' +
      '<text class="label" x="' + (padLeft + 15) + '" y="13">Spent (HKD)</text>' +
      '<rect class="bar-income" x="' + (padLeft + 110) + '" y="4" width="10" height="10"></rect>' +
      '<text class="label" x="' + (padLeft + 125) + '" y="13">' + esc(secondLabel || 'Refunds') + ' (HKD)</text>' +
      grid + bars +
      '<text class="label" x="' + (padLeft - 8) + '" y="' + (padTop + 4) + '" text-anchor="end">' + esc(integer(max / 100)) + '</text>' +
      '<text class="label" x="' + (padLeft - 8) + '" y="' + (padTop + plotHeight + 4) + '" text-anchor="end">0</text></svg>';
  }

  function dailyChart(node, metaNode, dailyRows, monthKey) {
    if (!node) return;
    var rows = (dailyRows || []).filter(function (r) {
      return monthKey ? String(r.day).slice(0, 7) === monthKey : true;
    });
    if (metaNode) metaNode.textContent = '';
    if (!rows.length) { node.innerHTML = empty('No spending recorded.'); return; }
    var totals = {}, counts = {};
    rows.forEach(function (r) { totals[r.day] = r.spent_cents || 0; counts[r.day] = r.count || 0; });
    var dates = Object.keys(totals).sort();
    var start = new Date(Date.parse(monthKey ? monthKey + '-01' : dates[0].slice(0, 7) + '-01'));
    var end = new Date(Date.parse(dates[dates.length - 1]));
    var days = [];
    for (var t = start; t <= end; t = new Date(t.getTime() + 86400000)) {
      days.push(t.toISOString().slice(0, 10));
    }
    var max = Math.max(1, Math.max.apply(null, Object.values(totals)));
    var x = function (i) { return 50 + i * 1040 / Math.max(1, days.length - 1); };
    var y = function (d) { return 210 - (totals[d] || 0) / max * 185; };
    var peak = dates.reduce(function (a, b) { return totals[b] > totals[a] ? b : a; });
    var low = dates.reduce(function (a, b) { return totals[b] < totals[a] ? b : a; });
    if (metaNode) metaNode.textContent = 'Peak ' + formatDay(peak) + ': ' + money(totals[peak]) +
      ' · Lowest spending day ' + formatDay(low) + ': ' + money(totals[low]);
    var every = Math.ceil(days.length / 10);
    node.innerHTML = '<div class="xh-readout" aria-live="polite"></div>' +
      '<svg class="xh-plot" viewBox="0 0 1100 240" tabindex="0" role="img" aria-label="Daily spending trend">' +
      [0, 0.25, 0.5, 0.75, 1].map(function (f) {
        return '<line class="' + (f ? 'grid' : 'axis') + '" x1="50" y1="' + (210 - f * 185) +
          '" x2="1090" y2="' + (210 - f * 185) + '"></line>' +
          '<text class="label" x="44" y="' + (214 - f * 185) + '" text-anchor="end">' +
          esc(integer(Math.round(max * f / 100))) + '</text>';
      }).join('') +
      '<polyline class="trend-line" points="' + days.map(function (d, i) { return x(i) + ',' + y(d); }).join(' ') + '"></polyline>' +
      days.map(function (d, i) {
        return '<circle class="trend-dot" cx="' + x(i) + '" cy="' + y(d) + '" r="' + (d === peak ? 6 : 3) + '"></circle>' +
          (i % every ? '' : '<text class="label" x="' + x(i) + '" y="232" text-anchor="middle">' +
            d.slice(8) + '/' + d.slice(5, 7) + '</text>');
      }).join('') +
      '<g class="xh" hidden><line class="xh-line xh-v" y1="25" y2="210"></line>' +
      '<line class="xh-line xh-h" x1="50" x2="1090"></line><circle class="xh-point" r="6"></circle>' +
      '<g class="xh-ytag"><rect x="0" y="-9" width="49" height="18" rx="4"></rect><text x="24.5" y="4" text-anchor="middle"></text></g>' +
      '<g class="xh-xtag"><rect x="-40" y="218" width="80" height="20" rx="4"></rect><text y="232" text-anchor="middle"></text></g></g></svg>';
    var svg = node.querySelector('svg'), layer = svg.querySelector('.xh'), readout = node.querySelector('.xh-readout');
    var part = function (sel) { return layer.querySelector(sel); };
    var idx = days.length - 1;
    var show = function (i, pointerY) {
      idx = Math.max(0, Math.min(days.length - 1, i));
      var day = days[idx], px = x(idx), py = y(day), n = counts[day] || 0;
      var hy = Math.max(25, Math.min(210, pointerY == null ? py : pointerY));
      layer.removeAttribute('hidden');
      part('.xh-v').setAttribute('x1', px); part('.xh-v').setAttribute('x2', px);
      part('.xh-h').setAttribute('y1', hy); part('.xh-h').setAttribute('y2', hy);
      part('.xh-point').setAttribute('cx', px); part('.xh-point').setAttribute('cy', py);
      part('.xh-ytag').setAttribute('transform', 'translate(0 ' + hy + ')');
      part('.xh-ytag text').textContent = integer(Math.round((210 - hy) / 185 * max / 100));
      part('.xh-xtag').setAttribute('transform', 'translate(' + Math.max(40, Math.min(1060, px)) + ' 0)');
      part('.xh-xtag text').textContent = day.slice(8) + '/' + day.slice(5, 7) + '/' + day.slice(0, 4);
      readout.innerHTML = '<span>' + esc(formatDay(day)) + '</span><strong>' + esc(money(totals[day] || 0)) +
        '</strong><span>' + n + ' transaction' + (n === 1 ? '' : 's') + '</span>';
    };
    var hide = function () { layer.setAttribute('hidden', ''); readout.textContent = 'Drag or tap the chart to read a day'; };
    var track = function (event) {
      var matrix = svg.getScreenCTM();
      if (!matrix) return;
      var point = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
      show(Math.round((point.x - 50) / 1040 * Math.max(1, days.length - 1)), point.y);
    };
    svg.addEventListener('pointermove', track);
    svg.addEventListener('pointerdown', track);
    svg.addEventListener('pointerleave', function (e) { if (e.pointerType === 'mouse') hide(); });
    svg.addEventListener('focus', function () { show(idx); });
    svg.addEventListener('blur', hide);
    svg.addEventListener('keydown', function (event) {
      var step = { ArrowLeft: -1, ArrowRight: 1, Home: -days.length, End: days.length }[event.key];
      if (step) { event.preventDefault(); show(idx + step); }
    });
    hide();
  }

  function barList(rows, options) {
    options = options || {};
    if (!rows || !rows.length) return empty(options.empty || 'No data for this month.');
    var max = Math.max(1, Math.max.apply(null, rows.map(function (r) { return r.value; })));
    return '<div class="bar-list">' + rows.map(function (row) {
      var share = Math.max(0, Math.round(row.value / max * 100));
      var cls = row.accent ? ' accent' : (row.over ? ' over' : '');
      return '<div class="bar-row">' +
        '<span class="bar-label" title="' + esc(row.label) + '">' + esc(row.label) + '</span>' +
        '<progress class="bar-track' + cls + '" max="100" value="' + share + '" aria-label="' +
        esc(row.label) + ': ' + esc(money(row.value)) + '"></progress>' +
        '<span class="bar-value">' + esc(options.money === false ? integer(row.value) : money(row.value)) + '</span>' +
        (row.meta ? '<span class="surface-note" style="grid-column:1/-1">' + esc(row.meta) + '</span>' : '') +
        '</div>';
    }).join('') + '</div>';
  }

  function rankList(rows, type, limit) {
    if (!rows || !rows.length) return '<li class="rank-empty">No merchants recorded.</li>';
    return rows.slice(0, limit || 8).map(function (row, i) {
      var amount = type === 'count' ? integer(row.transaction_count) + 'x' : money(row.total_cents);
      return '<li><span class="rank-index">' + (i + 1) + '</span>' +
        '<span class="rank-name" title="' + esc(row.merchant) + '">' + esc(row.merchant) + '</span>' +
        '<span class="rank-amount">' + esc(amount) + '</span>' +
        '<span class="rank-sub">' + esc(money(row.total_cents)) + ' · ' + esc(integer(row.transaction_count)) +
        ' visit' + (row.transaction_count === 1 ? '' : 's') + ' · avg ' + esc(money(row.average_cents)) + '</span></li>';
    }).join('');
  }

  function budgetChart(node, rows, selectedMonth) {
    if (!node) return;
    if (!rows || !rows.length) { node.innerHTML = empty('No budget history yet.'); return; }
    var width = 720, height = 220, padLeft = 48, padRight = 16, padTop = 40, padBottom = 34;
    var plotWidth = width - padLeft - padRight, plotHeight = height - padTop - padBottom;
    var max = Math.max(1, Math.max.apply(null, rows.map(function (r) {
      return Math.max(r.budget_cents || 0, r.spent_cents || 0);
    })));
    var step = plotWidth / rows.length, barWidth = Math.min(26, Math.max(8, step * 0.28));
    var grid = [0, 0.5, 1].map(function (ratio) {
      var y = padTop + plotHeight * (1 - ratio);
      return '<line class="grid" x1="' + padLeft + '" y1="' + y + '" x2="' + (width - padRight) + '" y2="' + y + '"></line>';
    }).join('');
    var bars = rows.map(function (row, i) {
      var center = padLeft + step * i + step / 2;
      var bh = Math.max(0, (row.budget_cents || 0) / max * plotHeight);
      var sh = Math.max(0, (row.spent_cents || 0) / max * plotHeight);
      var bx = center - barWidth - 2, sx = center + 2;
      var over = (row.budget_cents || 0) > 0 && (row.spent_cents || 0) > (row.budget_cents || 0);
      return '<rect class="bar bar-income" x="' + bx + '" y="' + (padTop + plotHeight - bh) +
        '" width="' + barWidth + '" height="' + bh + '" rx="3"><title>Budget ' + esc(money(row.budget_cents)) + '</title></rect>' +
        '<rect class="bar ' + (over ? 'bar-over' : 'bar-spend') + '" x="' + sx + '" y="' + (padTop + plotHeight - sh) +
        '" width="' + barWidth + '" height="' + sh + '" rx="3"><title>Spent ' + esc(money(row.spent_cents)) + '</title></rect>' +
        '<text class="label" x="' + center + '" y="' + (height - 10) + '" text-anchor="middle">' +
        esc(monthLabel(row.month) + (row.month === selectedMonth ? ' (selected)' : '')) + '</text>';
    }).join('');
    node.innerHTML = '<svg viewBox="0 0 ' + width + ' ' + height + '" role="img" aria-label="Budget versus actual by month">' +
      '<rect class="bar-income" x="' + padLeft + '" y="4" width="10" height="10"></rect>' +
      '<text class="label" x="' + (padLeft + 15) + '" y="13">Budget (HKD)</text>' +
      '<rect class="bar-spend" x="' + (padLeft + 110) + '" y="4" width="10" height="10"></rect>' +
      '<text class="label" x="' + (padLeft + 125) + '" y="13">Spent (HKD)</text>' + grid + bars +
      '<text class="label" x="' + (padLeft - 8) + '" y="' + (padTop + 4) + '" text-anchor="end">' +
      esc(integer(max / 100)) + '</text></svg>';
  }

  function budgetProgressChart(node, budget, spent, name) {
    if (!node) return;
    var pct = budget > 0 ? Math.min(100, Math.round(spent / budget * 100)) : 0;
    var over = budget > 0 && spent > budget;
    node.innerHTML = '<div class="bar-list"><div class="bar-row">' +
      '<span class="bar-label">' + esc(name || 'Budget') + '</span>' +
      '<progress class="bar-track ' + (over ? 'over' : 'accent') + '" max="100" value="' + pct + '"></progress>' +
      '<span class="bar-value">' + esc(pct + '%') + '</span></div></div>' +
      '<div class="chart-legend"><span>' + esc(money(spent)) + ' of ' + esc(money(budget)) + '</span></div>';
  }

  function monthOf(month) {
    var s = snapshot;
    return (s && s.monthly && s.monthly[month]) || {
      overview: {}, broad_categories: [], niche_categories: [], merchant_frequency: [],
      merchant_spend: [], income_by_source: [], top_broad_category: null, top_niche_category: null
    };
  }

  var ctx = {
    esc: esc, money: money, signedMoney: signedMoney, integer: integer, percent: percent,
    monthLabel: monthLabel, formatDay: formatDay, empty: empty,
    groupedChart: groupedChart, dailyChart: dailyChart, barList: barList,
    rankList: rankList, budgetChart: budgetChart, budgetProgressChart: budgetProgressChart,
    get snapshot() { return snapshot; },
    get month() { return currentMonth; },
    setPage: function (page) { navigate(page); },
    setMonth: function (month) {
      currentMonth = month;
      var sel = document.getElementById('monthSelect');
      if (sel) sel.value = month;
      render();
    }
  };
  window.LedgerContext = ctx;
  window.LedgerPages = window.LedgerPages || {};
  window.LedgerPageMount = window.LedgerPageMount || {};

  function navigate(page) {
    if (PAGES.indexOf(page) < 0) page = 'overview';
    currentPage = page;
    document.querySelectorAll('.page').forEach(function (el) {
      var active = el.id === 'page-' + page;
      el.hidden = !active;
      el.classList.toggle('is-active', active);
    });
    document.querySelectorAll('[data-nav]').forEach(function (btn) {
      var active = btn.getAttribute('data-nav') === page;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-current', active ? 'page' : 'false');
    });
    window.scrollTo({ top: 0, behavior: 'auto' });
    render();
  }

  function render() {
    if (!snapshot) return;
    var fn = window.LedgerPages[currentPage];
    var root = document.getElementById('page-' + currentPage);
    if (!fn || !root) return;
    var local = Object.assign({}, ctx, {
      monthData: monthOf(currentMonth),
      trend: snapshot.trend || [],
      daily: snapshot.daily || [],
      budgetPlan: snapshot.budget_plan || {},
      months: snapshot.months || []
    });
    try {
      root.innerHTML = fn(local);
      if (window.LedgerPageMount[currentPage]) window.LedgerPageMount[currentPage](root, local);
    } catch (err) {
      root.innerHTML = empty('Could not render this page.');
    }
  }

  function populateMonths() {
    var sel = document.getElementById('monthSelect');
    if (!sel) return;
    sel.innerHTML = (snapshot.months || []).slice().reverse().map(function (m) {
      return '<option value="' + esc(m) + '">' + esc(monthLabel(m)) + '</option>';
    }).join('');
    if (currentMonth) sel.value = currentMonth;
  }

  function unlock(phrase) {
    var el = document.getElementById('ledger-data');
    var msg = document.getElementById('unlockError');
    if (!crypto || !crypto.subtle || !window.isSecureContext) {
      msg.textContent = 'This browser cannot decrypt the file. Open it in Chrome on Android or from an HTTPS address.';
      return;
    }
    var payload;
    try { payload = JSON.parse(el.textContent.trim()); } catch (err) {
      msg.textContent = 'No encrypted data is bundled in this file.';
      return;
    }
    decrypt(payload, phrase).then(function (data) {
      snapshot = data;
      currentMonth = (snapshot.months || []).slice(-1)[0] || null;
      populateMonths();
      document.getElementById('unlockScreen').hidden = true;
      document.getElementById('appShell').hidden = false;
      navigate('overview');
    }).catch(function () {
      msg.textContent = 'Incorrect passphrase.';
    });
  }

  function lock() {
    snapshot = null;
    document.querySelectorAll('.page').forEach(function (el) { el.innerHTML = ''; });
    document.getElementById('passphrase').value = '';
    document.getElementById('appShell').hidden = true;
    document.getElementById('unlockScreen').hidden = false;
  }

  function init() {
    var payloadEl = document.getElementById('ledger-data');
    var form = document.getElementById('unlockForm');
    if (!payloadEl || !payloadEl.textContent.trim()) {
      document.getElementById('unlockError').textContent = 'No data bundled in this viewer.';
      form.querySelector('button').disabled = true;
      return;
    }
    form.addEventListener('submit', function (event) {
      event.preventDefault();
      unlock(document.getElementById('passphrase').value);
    });
    document.getElementById('monthSelect').addEventListener('change', function (event) {
      currentMonth = event.target.value;
      render();
    });
    document.querySelectorAll('[data-nav]').forEach(function (btn) {
      btn.addEventListener('click', function () { navigate(btn.getAttribute('data-nav')); });
    });
    document.getElementById('lockButton').addEventListener('click', lock);
    if ('serviceWorker' in navigator &&
        (location.protocol === 'https:' || location.hostname === 'localhost')) {
      window.addEventListener('load', function () {
        navigator.serviceWorker.register('sw.js').catch(function () {});
      });
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
