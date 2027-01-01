/* Shared shell, decryption, utilities and mobile chart primitives for Fina.
   Page renderers live in page-*.js and register on window.FinaPages. */
(function () {
  'use strict';

  var PBKDF2_ITERATIONS = 250000;
  var PAGES = ['overview', 'analytics', 'budgets', 'transactions'];
  var snapshot = null;
  var currentPage = 'overview';
  var currentMonth = 'all';
  var pageVisit = 0;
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
    if (month === 'all') return 'All Months';
    if (!month) return '';
    var parts = String(month).split('-');
    var names = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    return (names[Number(parts[1]) - 1] || parts[1]) + ' ' + parts[0];
  }
  function availableMonths() {
    var values = [];
    var now = new Date();
    var end = new Date(now.getFullYear(), now.getMonth() + 12, 1);
    var floor = new Date(2027, 11, 1);
    if (floor > end) end = floor;
    var cursor = new Date(2026, 7, 1); // August 2026
    while (cursor <= end && values.length < 120) {
      values.push(cursor.getFullYear() + '-' + String(cursor.getMonth() + 1).padStart(2, '0'));
      cursor.setMonth(cursor.getMonth() + 1);
    }
    return values;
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

  /* ---- mobile chart primitives: tall 4:3, fewer ticks, large labels, touch crosshair ---- */
  function groupedChart(node, rows, secondLabel, selectedMonth) {
    if (!node) return;
    if (!rows || !rows.length) { node.innerHTML = empty('No completed statements yet.'); return; }
    var width = 420, height = 300, padLeft = 46, padRight = 10, padTop = 44, padBottom = 44;
    var plotW = width - padLeft - padRight, plotH = height - padTop - padBottom;
    var max = Math.max(1, Math.max.apply(null, rows.map(function (r) {
      return Math.max(r.spent_cents || 0, r.income_cents || 0);
    })));
    var step = plotW / rows.length;
    var barW = Math.min(22, Math.max(7, step * 0.28));
    var grid = [0, 0.5, 1].map(function (ratio) {
      var y = padTop + plotH * (1 - ratio);
      return '<line class="grid" x1="' + padLeft + '" y1="' + y + '" x2="' + (width - padRight) + '" y2="' + y + '"></line>' +
        '<text class="label" x="' + (padLeft - 6) + '" y="' + (y + 4) + '" text-anchor="end">' +
        esc(integer(Math.round(max * ratio / 100))) + '</text>';
    }).join('');
    var bars = rows.map(function (row, i) {
      var center = padLeft + step * i + step / 2;
      var sh = Math.max(0, (row.spent_cents || 0) / max * plotH);
      var ih = Math.max(0, (row.income_cents || 0) / max * plotH);
      var sx = center - barW - 2, ix = center + 2;
      var short = monthLabel(row.month).split(' ')[0];
      return '<rect class="bar bar-spend" x="' + sx + '" y="' + (padTop + plotH - sh) +
        '" width="' + barW + '" height="' + sh + '" rx="3"><title>' + esc(row.month) +
        ' spent ' + esc(money(row.spent_cents)) + '</title></rect>' +
        '<rect class="bar bar-income" x="' + ix + '" y="' + (padTop + plotH - ih) +
        '" width="' + barW + '" height="' + ih + '" rx="3"><title>' + esc(row.month) +
        ' ' + esc((secondLabel || 'refunds').toLowerCase()) + ' ' + esc(money(row.income_cents)) +
        '</title></rect>' +
        '<text class="label" x="' + center + '" y="' + (height - 18) + '" text-anchor="middle"' +
        (row.month === selectedMonth ? ' font-weight="800" fill="#28150F"' : '') + '>' + esc(short) + '</text>';
    }).join('');
    node.innerHTML = '<svg viewBox="0 0 ' + width + ' ' + height + '" role="img" aria-label="Monthly spending and ' +
      esc(secondLabel || 'refunds') + '">' +
      '<rect class="bar-spend" x="' + padLeft + '" y="10" width="10" height="10"></rect>' +
      '<text class="label" x="' + (padLeft + 15) + '" y="19">Spent</text>' +
      '<rect class="bar-income" x="' + (padLeft + 95) + '" y="10" width="10" height="10"></rect>' +
      '<text class="label" x="' + (padLeft + 110) + '" y="19">' + esc(secondLabel || 'Refunds') + '</text>' +
      grid + bars + '</svg>';
  }

  function dailyChart(node, metaNode, dailyRows, monthKey) {
    if (!node) return;
    var rows = (dailyRows || []).filter(function (r) {
      return !monthKey || monthKey === 'all' || String(r.month || r.day).slice(0, 7) === monthKey;
    });
    if (metaNode) metaNode.textContent = '';
    if (!rows.length) { node.innerHTML = empty('No spending recorded.'); return; }
    var totals = {}, counts = {};
    rows.forEach(function (r) {
      totals[r.day] = (totals[r.day] || 0) + Number(r.spent_cents || 0);
      counts[r.day] = (counts[r.day] || 0) + Number(r.count || 0);
    });
    var dates = Object.keys(totals).sort();
    var start = new Date(Date.parse(dates[0].slice(0, 7) + '-01'));
    var end = new Date(Date.parse(dates[dates.length - 1]));
    var days = [];
    for (var t = start; t <= end; t = new Date(t.getTime() + 86400000)) {
      days.push(t.toISOString().slice(0, 10));
    }
    var W = 420, H = 310, padL = 46, padR = 12, padT = 24, padB = 44;
    var plotW = W - padL - padR, plotH = H - padT - padB;
    var max = Math.max(1, Math.max.apply(null, Object.values(totals)));
    var x = function (i) { return padL + i * plotW / Math.max(1, days.length - 1); };
    var y = function (d) { return padT + plotH - (totals[d] || 0) / max * plotH; };
    var peak = dates.reduce(function (a, b) { return totals[b] > totals[a] ? b : a; });
    var low = dates.reduce(function (a, b) { return totals[b] < totals[a] ? b : a; });
    if (metaNode) metaNode.textContent = 'Peak ' + formatDay(peak) + ': ' + money(totals[peak]) +
      ' · Lowest spending day ' + formatDay(low) + ': ' + money(totals[low]);
    var every = Math.max(5, Math.ceil(days.length / 5));
    node.innerHTML = '<div class="xh-readout" aria-live="polite"></div>' +
      '<svg class="xh-plot" viewBox="0 0 ' + W + ' ' + H + '" tabindex="0" role="img" aria-label="Daily spending trend">' +
      [0, 0.25, 0.5, 0.75, 1].map(function (f) {
        var yy = padT + plotH * (1 - f);
        return '<line class="' + (f ? 'grid' : 'axis') + '" x1="' + padL + '" y1="' + yy +
          '" x2="' + (W - padR) + '" y2="' + yy + '"></line>' +
          '<text class="label" x="' + (padL - 6) + '" y="' + (yy + 4) + '" text-anchor="end">' +
          esc(integer(Math.round(max * f / 100))) + '</text>';
      }).join('') +
      '<polyline class="trend-line" points="' + days.map(function (d, i) { return x(i) + ',' + y(d); }).join(' ') + '"></polyline>' +
      days.map(function (d, i) {
        return '<circle class="trend-dot" cx="' + x(i) + '" cy="' + y(d) + '" r="' + (d === peak ? 5 : 2.5) + '"></circle>' +
          (i % every === 0 || i === days.length - 1
            ? '<text class="label" x="' + x(i) + '" y="' + (H - 14) + '" text-anchor="middle">' +
              d.slice(8) + '/' + d.slice(5, 7) + '</text>' : '');
      }).join('') +
      '<g class="xh" hidden><line class="xh-line xh-v" y1="' + padT + '" y2="' + (padT + plotH) + '"></line>' +
      '<circle class="xh-point" r="6"></circle>' +
      '<g class="xh-ytag"><rect x="-46" y="-11" width="46" height="22" rx="6"></rect><text x="-23" y="4" text-anchor="middle"></text></g>' +
      '<g class="xh-xtag"><rect x="-42" y="0" width="84" height="22" rx="6"></rect><text x="0" y="15" text-anchor="middle"></text></g></g></svg>';
    var svg = node.querySelector('svg'), layer = svg.querySelector('.xh'), readout = node.querySelector('.xh-readout');
    var part = function (sel) { return layer.querySelector(sel); };
    var idx = days.length - 1;
    var show = function (i) {
      idx = Math.max(0, Math.min(days.length - 1, i));
      var day = days[idx], px = x(idx), py = y(day), n = counts[day] || 0;
      layer.removeAttribute('hidden');
      part('.xh-v').setAttribute('x1', px); part('.xh-v').setAttribute('x2', px);
      part('.xh-point').setAttribute('cx', px); part('.xh-point').setAttribute('cy', py);
      part('.xh-ytag').setAttribute('transform', 'translate(' + Math.max(padL + 48, px) + ' ' + py + ')');
      part('.xh-ytag text').textContent = integer(Math.round((totals[day] || 0) / 100));
      part('.xh-xtag').setAttribute('transform', 'translate(' + Math.max(48, Math.min(W - 48, px)) + ' ' + (H - 42) + ')');
      part('.xh-xtag text').textContent = day.slice(8) + '/' + day.slice(5, 7);
      readout.innerHTML = '<span>' + esc(formatDay(day)) + '</span><strong>' + esc(money(totals[day] || 0)) +
        '</strong><span>' + n + ' transaction' + (n === 1 ? '' : 's') + '</span>';
    };
    var hide = function () { layer.setAttribute('hidden', ''); readout.textContent = 'Tap or drag the chart to read a day'; };
    var track = function (event) {
      var matrix = svg.getScreenCTM();
      if (!matrix) return;
      var point = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
      show(Math.round((point.x - padL) / plotW * Math.max(1, days.length - 1)));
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
        '<span class="bar-value">' + esc(options.money === false ? integer(row.value) : money(row.value)) + '</span>' +
        '<progress class="bar-track' + cls + '" max="100" value="' + share + '" aria-label="' +
        esc(row.label) + ': ' + esc(money(row.value)) + '"></progress>' +
        (row.meta ? '<span class="bar-meta">' + esc(row.meta) + '</span>' : '') +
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
    var width = Math.max(420, 56 + rows.length * 56), height = 300;
    var padLeft = 46, padRight = 10, padTop = 44, padBottom = 44;
    var plotW = width - padLeft - padRight, plotH = height - padTop - padBottom;
    var max = Math.max(1, Math.max.apply(null, rows.map(function (r) {
      return Math.max(r.budget_cents || 0, r.spent_cents || 0);
    })));
    var step = plotW / rows.length, barW = Math.min(22, Math.max(7, step * 0.28));
    var grid = [0, 0.5, 1].map(function (ratio) {
      var y = padTop + plotH * (1 - ratio);
      return '<line class="grid" x1="' + padLeft + '" y1="' + y + '" x2="' + (width - padRight) + '" y2="' + y + '"></line>' +
        '<text class="label" x="' + (padLeft - 6) + '" y="' + (y + 4) + '" text-anchor="end">' +
        esc(integer(Math.round(max * ratio / 100))) + '</text>';
    }).join('');
    var bars = rows.map(function (row, i) {
      var center = padLeft + step * i + step / 2;
      var bh = Math.max(0, (row.budget_cents || 0) / max * plotH);
      var sh = Math.max(0, (row.spent_cents || 0) / max * plotH);
      var bx = center - barW - 2, sx = center + 2;
      var over = (row.budget_cents || 0) > 0 && (row.spent_cents || 0) > (row.budget_cents || 0);
      return (row.budget_cents == null ? '' : '<rect class="bar bar-income" x="' + bx + '" y="' + (padTop + plotH - bh) +
        '" width="' + barW + '" height="' + bh + '" rx="3"><title>Budget ' + esc(money(row.budget_cents)) + '</title></rect>') +
        '<rect class="bar ' + (over ? 'bar-over' : 'bar-spend') + '" x="' + sx + '" y="' + (padTop + plotH - sh) +
        '" width="' + barW + '" height="' + sh + '" rx="3"><title>Spent ' + esc(money(row.spent_cents)) + '</title></rect>' +
        '<text class="label" x="' + center + '" y="' + (height - 18) + '" text-anchor="middle"' +
        (row.month === selectedMonth ? ' font-weight="800" fill="#28150F"' : '') + '>' +
        esc(monthLabel(row.month).slice(0, 3) + ' ' + row.month.slice(2, 4)) + '</text>';
    }).join('');
    node.innerHTML = '<div class="budget-chart-scroll" role="region" aria-label="Monthly budget chart" tabindex="0">' +
      '<svg' + (width > 420 ? ' style="min-width:' + Math.round(width * 0.77) + 'px"' : '') +
      ' viewBox="0 0 ' + width + ' ' + height + '" role="img" aria-label="Budget versus actual by month">' +
      '<rect class="bar-income" x="' + padLeft + '" y="10" width="10" height="10"></rect>' +
      '<text class="label" x="' + (padLeft + 15) + '" y="19">Budget</text>' +
      '<rect class="bar-spend" x="' + (padLeft + 95) + '" y="10" width="10" height="10"></rect>' +
      '<text class="label" x="' + (padLeft + 110) + '" y="19">Spent</text>' + grid + bars + '</svg></div>';
  }

  function budgetProgressChart(node, budget, spent, name) {
    if (!node) return;
    var pct = budget > 0 ? Math.min(100, Math.round(spent / budget * 100)) : 0;
    var over = budget > 0 && spent > budget;
    node.innerHTML = '<div class="bar-list"><div class="bar-row">' +
      '<span class="bar-label">' + esc(name || 'Budget') + '</span>' +
      '<span class="bar-value">' + esc(pct + '%') + '</span>' +
      '<progress class="bar-track ' + (over ? 'over' : 'accent') + '" max="100" value="' + pct + '"></progress></div></div>' +
      '<div class="chart-legend"><span>' + esc(money(spent)) + ' of ' + esc(money(budget)) + '</span></div>';
  }

  function monthOf(month) {
    return (snapshot.monthly || {})[month] || {
      overview: {}, broad_categories: [], niche_categories: [], merchant_frequency: [],
      merchant_spend: [], income_by_source: [], top_broad_category: null, top_niche_category: null
    };
  }

  function statementMonths() {
    return [...new Set(snapshot.months || [])].filter(function (month) {
      var ov = monthOf(month).overview || {};
      return Number(ov.record_count ?? (Number(ov.transaction_count || 0) + Number(ov.transfer_count || 0))) > 0;
    }).sort();
  }

  function allMonthsData(months) {
    var parts = months.map(monthOf);
    var ov = {};
    var additive = ['total_budget_cents', 'allocated_budget_cents', 'unallocated_budget_cents',
      'total_spent_cents', 'total_income_cents', 'funding_cents', 'transaction_count',
      'expense_transaction_count', 'income_transaction_count', 'review_count', 'transfer_count'];
    ov.record_count = parts.reduce(function (sum, p) {
      var item = p.overview || {};
      return sum + Number(item.record_count ?? (Number(item.transaction_count || 0) + Number(item.transfer_count || 0)));
    }, 0);
    additive.forEach(function (field) {
      ov[field] = parts.reduce(function (sum, p) { return sum + Number((p.overview || {})[field] || 0); }, 0);
    });
    ov.remaining_budget_cents = ov.total_budget_cents - ov.total_spent_cents;
    ov.net_cash_flow_cents = ov.total_income_cents - ov.total_spent_cents;
    ov.budget_utilisation_pct = ov.total_budget_cents ? ov.total_spent_cents / ov.total_budget_cents * 100 : 0;
    var days = months.reduce(function (sum, month) {
      return sum + new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate();
    }, 0);
    ov.average_daily_expenditure_cents = days ? Math.round(ov.total_spent_cents / days) : 0;
    ov.average_transaction_value_cents = ov.transaction_count ? Math.round((ov.total_spent_cents + ov.total_income_cents) / ov.transaction_count) : 0;
    ov.highest_expense_cents = parts.reduce(function (high, p) { return Math.max(high, Number(p.overview.highest_expense_cents || 0)); }, 0);
    var lows = parts.filter(function (p) { return Number(p.overview.expense_transaction_count) > 0; })
      .map(function (p) { return Number(p.overview.lowest_expense_cents || 0); });
    ov.lowest_expense_cents = lows.length ? Math.min.apply(null, lows) : 0;

    function group(section, nameKey, amountKey) {
      var merged = new Map();
      parts.forEach(function (p) {
        (p[section] || []).forEach(function (row) {
          var key = JSON.stringify([row.broad || '', row[nameKey]]);
          var item = merged.get(key);
          if (!item) {
            item = { transaction_count: 0, budget_cents: 0 };
            item.broad = row.broad;
            item[nameKey] = row[nameKey];
            item[amountKey] = 0;
            merged.set(key, item);
          }
          item[amountKey] += Number(row[amountKey] || 0);
          item.budget_cents += Number(row.budget_cents || 0);
          item.transaction_count += Number(row.transaction_count || 0);
        });
      });
      return [...merged.values()].map(function (row) {
        var amount = row[amountKey];
        row.average_cents = row.transaction_count ? Math.round(amount / row.transaction_count) : 0;
        row.pct_of_spending = ov.total_spent_cents ? amount / ov.total_spent_cents * 100 : 0;
        row.remaining_cents = row.budget_cents - amount;
        row.utilisation_pct = row.budget_cents ? amount / row.budget_cents * 100 : 0;
        return row;
      }).sort(function (a, b) { return b[amountKey] - a[amountKey] || b.transaction_count - a.transaction_count; });
    }

    var broad = group('broad_categories', 'name', 'actual_cents');
    var niche = group('niche_categories', 'name', 'total_cents');
    var merchants = group('merchant_spend', 'merchant', 'total_cents');
    return { overview: ov, broad_categories: broad, niche_categories: niche,
      merchant_spend: merchants, merchant_frequency: merchants.slice().sort(function (a, b) {
        return b.transaction_count - a.transaction_count || b.total_cents - a.total_cents;
      }), income_by_source: group('income_by_source', 'source', 'total_cents'),
      top_broad_category: broad.length && broad[0].actual_cents > 0 ? broad[0].name : null,
      top_niche_category: niche.length && niche[0].total_cents > 0 ? niche[0].name : null };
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
      populateMonths();
      render();
    }
  };
  window.FinaContext = ctx;
  window.FinaPages = window.FinaPages || {};
  window.FinaPageMount = window.FinaPageMount || {};

  function navigate(page) {
    if (PAGES.indexOf(page) < 0) page = 'overview';
    currentPage = page;
    pageVisit += 1;
    currentMonth = 'all';
    populateMonths();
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
    var fn = window.FinaPages[currentPage];
    var root = document.getElementById('page-' + currentPage);
    if (!fn || !root) return;
    var months = statementMonths();
    var daily = snapshot.daily || [];
    if (currentPage === 'overview' && currentMonth === 'all') {
      var chartMonths = new Set(months.slice(-3));
      daily = daily.filter(function (row) {
        return chartMonths.has(String(row.month || row.day).slice(0, 7));
      });
    }
    var local = Object.assign({}, ctx, {
      monthData: currentMonth === 'all' ? allMonthsData(months) : monthOf(currentMonth),
      trend: (snapshot.trend || []).filter(function (row) { return months.includes(row.month); }),
      daily: daily,
      budgetPlan: snapshot.budget_plan || {},
      months: months,
      pageVisit: pageVisit
    });
    try {
      root.innerHTML = fn(local);
      if (window.FinaPageMount[currentPage]) window.FinaPageMount[currentPage](root, local);
      if (currentPage === 'transactions') rowList(root);
      compact(root);
    } catch (err) {
      root.innerHTML = empty('Could not render this page.');
    }
  }

  function populateMonths() {
    var sel = document.getElementById('monthSelect');
    if (!sel) return;
    var months = statementMonths();
    if (currentPage === 'budgets') {
      months = [...new Set(months.concat(Object.keys((snapshot.budget_plan || {}).months || {}), availableMonths()))].sort();
    } else if (currentMonth !== 'all' && availableMonths().indexOf(currentMonth) >= 0) {
      months = [...new Set(months.concat(currentMonth))].sort();
    }
    sel.innerHTML = '<option value="all">All Months</option>' + months.reverse().map(function (m) {
      return '<option value="' + esc(m) + '">' + esc(monthLabel(m)) + '</option>';
    }).join('');
    sel.value = currentMonth;
    updateMonthHelp();
    monthRail(sel);
  }

  // Year rail like the laptop's. It drives the (hidden) month select.
  function monthRail(sel) {
    var rail = document.getElementById('monthRail');
    if (!rail) {
      rail = document.createElement('div'); rail.id = 'monthRail';
      sel.hidden = true; sel.parentNode.parentNode.appendChild(rail);
      rail.addEventListener('click', function (e) {
        var b = e.target.closest('button[data-month]');
        if (!b) return;
        e.preventDefault();
        sel.value = b.getAttribute('data-month');
        sel.dispatchEvent(new Event('change'));
        monthRail(sel);
      });
    }
    var head = document.getElementById('monthToggle');
    if (!head) {
      head = document.createElement('button'); head.id = 'monthToggle'; head.type = 'button';
      rail.before(head); rail.hidden = true;
      head.addEventListener('click', function (e) { e.preventDefault(); rail.hidden = !rail.hidden; head.setAttribute('aria-expanded', !rail.hidden); });
      rail.addEventListener('click', function (e) { var b = e.target.closest('button[data-month]'); if (b && /^(all|\d{4}-)/.test(b.getAttribute('data-month')) && !e.target.closest('.rail-top span')) { rail.hidden = true; head.setAttribute('aria-expanded', 'false'); } });
    }
    head.textContent = monthLabel(currentMonth) + ' \u25be';
    var have = Array.prototype.map.call(sel.options, function (o) { return o.value; }).filter(function (v) { return v !== 'all'; }).sort();
    var planned = availableMonths();
    var years = [...new Set(planned.map(function (m) { return m.slice(0, 4); }))];
    var latestStatement = statementMonths().slice(-1)[0] || planned[0];
    var year = currentMonth === 'all' ? latestStatement.slice(0, 4) : currentMonth.slice(0, 4);
    function btn(value, label, extra) {
      return '<button type="button" data-month="' + esc(value) + '" aria-pressed="' + (value === currentMonth) + '" ' + (extra || '') + '>' + label + '</button>';
    }
    function step(d, sign) {
      var next = years[years.indexOf(year) + d];
      var target = next ? (have.filter(function (m) { return m.startsWith(next); }).pop() || planned.filter(function (m) { return m.startsWith(next); }).pop()) : '';
      return btn(target || '', sign, target ? '' : 'disabled');
    }
    rail.innerHTML = '<div class="rail-top">' + btn('all', 'All Months') + '<span>' + step(-1, '&lsaquo;') + '<strong>' + esc(year || '') + '</strong>' + step(1, '&rsaquo;') + '</span></div><div class="rail-grid">' +
      'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ').map(function (name, i) {
        var value = year + '-' + String(i + 1).padStart(2, '0');
        return btn(value, name, have.indexOf(value) < 0 ? 'disabled' : '');
      }).join('') + '</div>';
  }

  // Phone layout: detail sections fold under their title, and blocks fade in on scroll.
  var opened = {};
  function compact(root) {
    var index = 0;
    root.querySelectorAll('.surface').forEach(function (card) {
      if (card.matches('.mini, .metric-hero, .rows-card') || card.querySelector('.surface')) return;
      var isFilter = card.querySelector('#txnSearch, select, input') && !card.querySelector('h2');
      var title = card.querySelector('h2');
      if (!title && !isFilter) return;
      var key = currentPage + ':' + (title ? title.textContent : 'Filters');
      var button = document.createElement('button');
      button.type = 'button'; button.className = 'fold-head';
      button.textContent = title ? title.textContent : 'Filters';
      var open = key in opened ? opened[key] : (!isFilter && !/range|filter/i.test(key) && index++ < (currentPage === 'budgets' ? 3 : 2));
      card.classList.add('fold'); card.classList.toggle('is-closed', !open);
      button.setAttribute('aria-expanded', open);
      button.addEventListener('click', function () {
        opened[key] = card.classList.contains('is-closed');
        card.classList.toggle('is-closed', !opened[key]);
        button.setAttribute('aria-expanded', opened[key]);
      });
      if (title) title.hidden = true;
      card.prepend(button);
    });
    if (!window.IntersectionObserver) return;
    var watcher = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('seen'); watcher.unobserve(e.target); } });
    });
    root.querySelectorAll('.surface').forEach(function (el) { el.classList.add('rise'); watcher.observe(el); });
  }

  // Individual transactions, following the page's filters, with CSV export.
  function rowList(root) {
    var card = document.createElement('article');
    card.className = 'surface rows-card';
    var filterCard = root.querySelector('#txnCount').closest('article, section, .surface');
    filterCard.after(card);
    var limit = 50;
    var types = { expense: 'Debit', income: 'Refund', transfer: 'Funding' };
    function val(id) { var el = root.querySelector('#' + id); return el ? el.value : ''; }
    function matches() {
      var q = val('txnSearch').toLowerCase(), dir = val('txnDirection'), broad = val('txnBroad'), niche = val('txnNiche').split('/').pop().trim(), from = val('txnFrom'), to = val('txnTo');
      return (snapshot.transactions || []).filter(function (r) {
        return (currentMonth === 'all' || r.month === currentMonth) && (!dir || r.direction === dir) &&
          (!broad || r.broad === broad) && (!niche || r.niche === niche) && (!from || r.date >= from) && (!to || r.date <= to) &&
          (!q || [r.merchant, r.description, r.broad, r.niche].join(' ').toLowerCase().indexOf(q) >= 0);
      }).sort(function (a, b) { return b.date.localeCompare(a.date); });
    }
    function draw() {
      var rows = matches();
      card.innerHTML = '<p class="surface-label">All transactions</p>' + (!snapshot.transactions ? '<p class="surface-note">Publish again with transactions included to see them here.</p>' :
        '<p class="surface-note">' + rows.length + ' rows</p><ul class="rows-list">' + rows.slice(0, limit).map(function (r) {
          return '<li><div><strong>' + esc(r.merchant || r.description || r.broad || 'Transaction') + '</strong><small>' + esc(r.date + ' \u00b7 ' + (types[r.direction] || r.direction) + ' \u00b7 ' + [r.broad, r.niche].filter(Boolean).join(' / ')) + '</small></div><span>' + esc(money(r.amount_cents)) + '</span></li>';
        }).join('') + '</ul>' + (rows.length > limit ? '<button type="button" class="button" data-more>Show more</button>' : '') + '<button type="button" class="button" data-csv>Export CSV</button>');
    }
    card.addEventListener('click', function (e) {
      if (e.target.closest('[data-more]')) { limit += 50; draw(); }
      if (!e.target.closest('[data-csv]')) return;
      var cols = ['date', 'direction', 'merchant', 'description', 'broad', 'niche', 'amount_cents'];
      var csv = [cols.join(',')].concat(matches().map(function (r) {
        return cols.map(function (c) {
          var v = c === 'amount_cents' ? (r[c] / 100).toFixed(2) : String(r[c] || '');
          if (/^[=+\-@]/.test(v)) v = "'" + v;
          return '"' + v.replace(/"/g, '""') + '"';
        }).join(',');
      })).join('\r\n');
      var a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
      a.download = 'fina-' + currentMonth + '.csv';
      a.click();
    });
    ['input', 'change', 'click'].forEach(function (type) {
      root.querySelectorAll(type === 'click' ? '#txnClear' : '#txnSearch,#txnDirection,#txnBroad,#txnNiche,#txnFrom,#txnTo').forEach(function (el) {
        el.addEventListener(type, function () { limit = 50; draw(); });
      });
    });
    draw();
  }

  function updateMonthHelp() {
    document.getElementById('monthHelp').textContent = currentMonth === 'all'
      ? 'Showing All Months. Choose a month to narrow this page.'
      : 'Showing ' + monthLabel(currentMonth) + '. Choose All Months to see the full history.';
  }

  // The passphrase is remembered on this device until Lock is pressed.
  var SAVED = 'fina-passphrase';
  function remember(value) {
    try { if (value === null) localStorage.removeItem(SAVED); else localStorage.setItem(SAVED, value); } catch (err) {}
  }
  function saved() { try { return localStorage.getItem(SAVED); } catch (err) { return null; } }

  function unlock(phrase) {
    var el = document.getElementById('fina-data');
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
      remember(phrase);
      document.getElementById('passphrase').value = '';
      msg.textContent = '';
      document.getElementById('unlockScreen').hidden = true;
      document.getElementById('appShell').hidden = false;
      navigate('overview');
    }).catch(function () {
      remember(null);
      msg.textContent = 'Incorrect passphrase.';
    });
  }

  function lock() {
    remember(null);
    snapshot = null;
    document.querySelectorAll('.page').forEach(function (el) { el.innerHTML = ''; });
    document.getElementById('passphrase').value = '';
    document.getElementById('appShell').hidden = true;
    document.getElementById('unlockScreen').hidden = false;
  }

  var VAPID_PUBLIC = 'BDV4m-Z0jOuJNt-49VsZeZYfEGxqBrZ1KFCipXzj2PLsVtgP5atF6TLM4QARLQskMlslDPTKPS9479SqKc4bbs4';
  var PUSH_STORE = 'fina_push_sub';

  function b64urlBytes(text) {
    var pad = text.length % 4 ? '='.repeat(4 - text.length % 4) : '';
    var bin = atob(text.replace(/-/g, '+').replace(/_/g, '/') + pad);
    var out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  function readSub() {
    try { return JSON.parse(localStorage.getItem(PUSH_STORE) || 'null'); } catch (err) { return null; }
  }

  function syncNotifyButton() {
    var btn = document.getElementById('notifyButton');
    if (btn) btn.textContent = readSub() ? 'Notify on' : 'Notify';
  }

  function setNotifyStatus(text, code, toggle) {
    document.getElementById('notifyStatus').textContent = text;
    document.getElementById('notifyCodeWrap').hidden = !code;
    if (code) document.getElementById('notifyCode').value = code;
    var btn = document.getElementById('notifyToggle');
    btn.hidden = !toggle;
    if (toggle) btn.textContent = toggle;
    syncNotifyButton();
  }

  function notifyPanel() {
    var panel = document.getElementById('notifyPanel');
    panel.hidden = !panel.hidden;
    if (panel.hidden) return;
    var sub = readSub();
    if (!('Notification' in window) || !('serviceWorker' in navigator) || !navigator.serviceWorker.pushManager) {
      setNotifyStatus('Notifications need the installed Fina app in Safari on iOS 16.4 or later, or Chrome on Android.');
      return;
    }
    if (Notification.permission === 'denied') {
      setNotifyStatus('Notifications are blocked for this site. Allow them in your browser settings, then try again.');
      return;
    }
    if (sub) setNotifyStatus('Notifications are set up. You will get an alert when new figures are published.', '', 'Turn off notifications');
    else setNotifyStatus('Turn on notifications to hear when new statement figures are published.', '', 'Turn on notifications');
  }

  function subscribePush() {
    if (!('Notification' in window) || !('serviceWorker' in navigator) || !navigator.serviceWorker.pushManager) {
      setNotifyStatus('Notifications need the installed Fina app in Safari on iOS 16.4 or later, or Chrome on Android.');
      return;
    }
    Notification.requestPermission().then(function (perm) {
      if (perm !== 'granted') { setNotifyStatus('Notification permission was not granted.'); return null; }
      return navigator.serviceWorker.ready.then(function (reg) {
        return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64urlBytes(VAPID_PUBLIC) });
      });
    }).then(function (sub) {
      if (!sub) return;
      var json = JSON.stringify(sub.toJSON());
      localStorage.setItem(PUSH_STORE, json);
      var bytes = new TextEncoder().encode(json), chars = '';
      for (var i = 0; i < bytes.length; i++) chars += String.fromCharCode(bytes[i]);
      var code = btoa(chars).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
      setNotifyStatus('Almost done. Send this code once to Gurusharan.', code, 'Turn off notifications');
    }).catch(function () {
      setNotifyStatus('Could not enable notifications here. Open Fina from your home screen and try again.');
    });
  }

  function unsubscribePush() {
    var done = function () {
      localStorage.removeItem(PUSH_STORE);
      setNotifyStatus('Notifications are off.', '', 'Turn on notifications');
    };
    if (!('serviceWorker' in navigator) || !navigator.serviceWorker.pushManager) { done(); return; }
    navigator.serviceWorker.ready.then(function (reg) {
      return reg.pushManager.getSubscription().then(function (current) {
        return current ? current.unsubscribe() : null;
      });
    }).then(done).catch(done);
  }

  function init() {
    var payloadEl = document.getElementById('fina-data');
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
      ctx.setMonth(event.target.value);
    });
    document.querySelectorAll('[data-nav]').forEach(function (btn) {
      btn.addEventListener('click', function () { navigate(btn.getAttribute('data-nav')); });
    });
    document.getElementById('lockButton').addEventListener('click', lock);
    syncNotifyButton();
    document.getElementById('notifyButton').addEventListener('click', notifyPanel);
    document.getElementById('notifyClose').addEventListener('click', function () {
      document.getElementById('notifyPanel').hidden = true;
    });
    document.getElementById('notifyToggle').addEventListener('click', function () {
      if (readSub()) unsubscribePush(); else subscribePush();
    });
    document.getElementById('notifyCopy').addEventListener('click', function () {
      var field = document.getElementById('notifyCode');
      field.select();
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(field.value).catch(function () {});
      else document.execCommand('copy');
      document.getElementById('notifyStatus').textContent = 'Code copied. Send it to Gurusharan once.';
    });
    if ('serviceWorker' in navigator &&
        (location.protocol === 'https:' || location.hostname === 'localhost')) {
      window.addEventListener('load', function () {
        navigator.serviceWorker.register('sw.js').catch(function () {});
      });
    }
    if (saved()) unlock(saved());
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
