/* Analytics page for Fina: rankings, trends and month comparisons. */
(function () {
  'use strict';

  var compareSelection = '';
  var nicheExpanded = false;

  var STYLES = '<style>' +
    '.analytics-kpis .kpi p:last-child{font-size:11px;color:var(--ink-faint);margin:4px 0 0}' +
    '.analytics-kpis .surface-label{margin-bottom:2px}' +
    '.analytics-kpis .mini-number{margin:2px 0}' +
    '.compare-box{padding:12px;border-radius:var(--radius-md);background:color-mix(in srgb,var(--brick) 5%,transparent);min-width:0}' +
    '.compare-row:first-child{padding-top:0}' +
    '.compare-detail{flex:1 1 100%;overflow-wrap:anywhere}' +
    '.compare-delta{white-space:nowrap}' +
    '.rank-sub{grid-column:2 / -1;font-size:11px;color:var(--ink-faint);overflow-wrap:anywhere}' +
    '.anx-note{margin:10px 0 0;font-size:11px;color:var(--ink-faint)}' +
    '.anx-summary{display:flex;flex-wrap:wrap;gap:6px 14px;margin:10px 0 0;font-size:12px;color:var(--ink-faint);font-variant-numeric:tabular-nums}' +
    '.anx-summary strong{color:var(--brick)}' +
    '.anx-mini p{margin:0}' +
    '.anx-sel-band{fill:var(--blue);fill-opacity:.16}' +
    '.anx-cmp-band{fill:none;stroke:var(--blue);stroke-width:2;stroke-dasharray:4 3}' +
    '.anx-sel-label{fill:var(--brick);font-weight:800;font-size:12px;font-family:var(--font)}' +
    '.anx-cmp-label{fill:var(--ink-soft);font-weight:700;font-size:12px;font-family:var(--font)}' +
    '.anx-value{fill:var(--brick);font-weight:700;font-size:11px;font-family:var(--font)}' +
    '.anx-dim{opacity:.45}' +
    '.chart-legend i.bar-spend{background:var(--brick)}' +
    '.chart-legend i.bar-income,.chart-legend i.bar-funding{background:var(--blue)}' +
    '.chart-legend i.bar-refund{background:var(--credit)}' +
    '.chart-legend i.anx-sel-swatch{background:color-mix(in srgb,var(--blue) 22%,transparent);border:1px solid var(--blue)}' +
    '.chart-legend i.anx-cmp-swatch{background:transparent;border:1.5px dashed var(--blue)}' +
    '.anx-actions{margin-top:12px;display:flex;flex-wrap:wrap;gap:8px}' +
    '</style>';

  function num(value) {
    var n = Number(value);
    return isFinite(n) ? n : 0;
  }

  function rowsOf(list) {
    return Array.isArray(list) ? list : [];
  }

  function monthRecord(ctx, month) {
    var snap = ctx.snapshot;
    return (snap && snap.monthly && snap.monthly[month]) || {};
  }

  function overviewOf(ctx, month) {
    return monthRecord(ctx, month).overview || {};
  }

  function otherMonths(ctx) {
    var seen = Object.create(null);
    var out = [];
    function add(month) {
      if (month && month !== ctx.month && !seen[month]) {
        seen[month] = true;
        out.push(month);
      }
    }
    rowsOf(ctx.trend).forEach(function (row) { if (row) add(row.month); });
    rowsOf(ctx.months).forEach(add);
    var monthly = ctx.snapshot && ctx.snapshot.monthly;
    if (monthly) Object.keys(monthly).forEach(add);
    return out.sort().reverse();
  }

  function deltaClass(delta, tone) {
    if (!delta || tone === 'flat') return 'compare-delta';
    var favourable = tone === 'spend' ? delta < 0 : delta > 0;
    return 'compare-delta ' + (favourable ? 'number-credit' : 'number-debit');
  }

  function signedCount(delta) {
    return (delta > 0 ? '+' : '') + num(delta).toLocaleString('en-US');
  }

  function compareRow(ctx, title, detail, delta, format, tone) {
    return '<div class="compare-row">' +
      '<span class="compare-title">' + ctx.esc(title) + '</span>' +
      '<span class="compare-detail">' + ctx.esc(detail) + '</span>' +
      '<span class="' + deltaClass(delta, tone) + '">' + ctx.esc(format) + '</span>' +
      '</div>';
  }

  function pairDetail(ctx, beforeMonth, beforeValue, afterMonth, afterValue, format) {
    return ctx.monthLabel(afterMonth) + ': ' + format(afterValue) + ' · ' +
      ctx.monthLabel(beforeMonth) + ': ' + format(beforeValue);
  }

  function shortMonth(ctx, month) {
    return String(ctx.monthLabel(month) || month).split(' ')[0];
  }

  function nicheListHtml(ctx, expanded) {
    var rows = rowsOf(ctx.monthData.niche_categories).slice().sort(function (a, b) {
      return num(b.total_cents) - num(a.total_cents);
    });
    if (!rows.length) return ctx.empty('No niche spending recorded this month.');
    var limit = expanded ? rows.length : 8;
    var total = num(ctx.monthData.overview && ctx.monthData.overview.total_spent_cents);
    var items = rows.slice(0, limit).map(function (row, i) {
      var share = total > 0 ? num(row.pct_of_spending) : (num(row.total_cents) / total * 100);
      var sub = [row.broad || 'Uncategorised', ctx.percent(share) + ' of spending',
        ctx.integer(row.transaction_count) + (row.transaction_count === 1 ? ' txn' : ' txns')].join(' · ');
      return '<li><span class="rank-index">' + (i + 1) + '</span>' +
        '<span class="rank-name" title="' + ctx.esc(row.name) + '">' + ctx.esc(row.name) + '</span>' +
        '<span class="rank-amount">' + ctx.esc(ctx.money(row.total_cents)) + '</span>' +
        '<span class="rank-sub">' + ctx.esc(sub) + '</span></li>';
    }).join('');
    return '<ol class="rank-list">' + items + '</ol>' +
      '<p class="anx-note">Showing ' + Math.min(limit, rows.length) + ' of ' + rows.length + ' niche categories, ranked by total spending.</p>';
  }

  function trendSeries(ctx) {
    return [
      { key: 'spent', label: 'spent', cls: 'bar-spend', value: function (r) { return num(r.spent_cents); } },
      { key: 'funding', label: 'card funding', cls: 'bar-funding',
        value: function (r) { return num(overviewOf(ctx, r.month).funding_cents); } },
      { key: 'refunds', label: 'refunds', cls: 'bar-refund', value: function (r) { return num(r.income_cents); } }
    ];
  }

  function summaryFor(ctx, row, tag) {
    var funding = num(overviewOf(ctx, row.month).funding_cents);
    return '<span><strong>' + ctx.esc(ctx.monthLabel(row.month)) + (tag ? ' (' + tag + ')' : '') + '</strong> spent ' +
      ctx.esc(ctx.money(row.spent_cents)) + ' · funding ' + ctx.esc(ctx.money(funding)) +
      ' · refunds ' + ctx.esc(ctx.money(row.income_cents)) + '</span>';
  }

  function showTrendReadout(ctx, summaryNode, month, compareMonth) {
    if (!summaryNode) return;
    var row = rowsOf(ctx.trend).find(function (r) { return r && r.month === month; });
    if (!row) return;
    var tag = month === ctx.month ? 'selected' : (compareMonth && month === compareMonth ? 'compared' : '');
    summaryNode.innerHTML = summaryFor(ctx, row, tag);
  }

  /* Tall mobile grouped bar chart: spent (brick), card funding (blue) and refunds
     (green), with the selected month shaded, the comparison outlined and readable
     month labels. Every column has a tap title and a live text readout. */
  function drawTrendChart(ctx, container, summaryNode, compareMonth) {
    if (!container) return;
    var all = rowsOf(ctx.trend).slice().sort(function (a, b) {
      return String(a.month).localeCompare(String(b.month));
    });
    if (!all.length) {
      container.innerHTML = ctx.empty('No completed months yet.');
      if (summaryNode) summaryNode.textContent = '';
      return;
    }
    var picked = [ctx.month, compareMonth].filter(Boolean);
    var start = Math.max(0, all.length - 6);
    picked.forEach(function (m) {
      var idx = all.findIndex(function (r) { return r.month === m; });
      if (idx >= 0) start = Math.min(start, idx);
    });
    var rows = all.slice(start);
    // Keep the selected and compared months even when they predate the visible window.
    picked.forEach(function (m) {
      if (!rows.some(function (r) { return r.month === m; })) {
        var found = all.find(function (r) { return r.month === m; });
        if (found) rows.push(found);
      }
    });
    rows.sort(function (a, b) { return String(a.month).localeCompare(String(b.month)); });

    var width = 420, height = 300, padLeft = 46, padRight = 10, padTop = 26, padBottom = 46;
    var plotHeight = height - padTop - padBottom;
    var baseline = padTop + plotHeight;
    var series = trendSeries(ctx);
    var max = Math.max(1, Math.max.apply(null, rows.map(function (r) {
      return Math.max.apply(null, series.map(function (s) { return s.value(r); }));
    })));
    var step = (width - padLeft - padRight) / rows.length;
    var barW = Math.min(14, Math.max(6, step * 0.19));
    var gap = Math.min(3, barW / 5);
    var grid = [0, 0.5, 1].map(function (ratio) {
      var y = baseline - plotHeight * ratio;
      return '<line class="grid" x1="' + padLeft + '" y1="' + y + '" x2="' + (width - padRight) + '" y2="' + y + '"></line>' +
        '<text class="label" x="' + (padLeft - 8) + '" y="' + (y + 4) + '" text-anchor="end">' +
        ctx.esc(ctx.integer(Math.round(max * ratio / 100))) + '</text>';
    }).join('');

    var bands = rows.map(function (row, i) {
      var x = padLeft + step * i + 3, bw = Math.max(4, step - 6);
      if (row.month === ctx.month) {
        return '<rect class="anx-sel-band" x="' + x + '" y="' + (padTop - 6) + '" width="' + bw + '" height="' + (plotHeight + 12) + '" rx="8"></rect>';
      }
      if (compareMonth && row.month === compareMonth) {
        return '<rect class="anx-cmp-band" x="' + x + '" y="' + (padTop - 6) + '" width="' + bw + '" height="' + (plotHeight + 12) + '" rx="8"></rect>';
      }
      return '';
    }).join('');

    var bars = rows.map(function (row, i) {
      var center = padLeft + step * (i + 0.5);
      var isSelected = row.month === ctx.month;
      var isCompared = Boolean(compareMonth && row.month === compareMonth);
      var highlighted = isSelected || isCompared;
      var solid = !compareMonth || highlighted;
      var labelCls = isSelected ? 'anx-sel-label' : (isCompared ? 'anx-cmp-label' : 'label');
      var showMonth = rows.length <= 6 || i % 2 === 0 || highlighted;
      var showYear = showMonth && (i === 0 || String(row.month).slice(5) === '01' || highlighted);
      var funding = num(overviewOf(ctx, row.month).funding_cents);
      var colTitle = ctx.monthLabel(row.month) + ': spent ' + ctx.money(row.spent_cents) +
        ' · card funding ' + ctx.money(funding) + ' · refunds ' + ctx.money(row.income_cents);
      var group = series.map(function (s, n) {
        var value = s.value(row);
        var h = value / max * plotHeight;
        var x = center + (n - (series.length - 1) / 2) * (barW + gap) - barW / 2;
        var tip = ctx.monthLabel(row.month) + ' ' + s.label + ': ' + ctx.money(value);
        return '<rect class="bar ' + s.cls + '" x="' + x + '" y="' + (baseline - h) + '" width="' + barW +
          '" height="' + h + '" rx="3"><title>' + ctx.esc(tip) + '</title></rect>' +
          (n === 0 && highlighted ? '<text class="anx-value" x="' + (x + barW / 2) + '" y="' +
            Math.max(padTop + 8, baseline - h - 6) + '" text-anchor="middle">' +
            ctx.esc(ctx.integer(Math.round(value / 100))) + '</text>' : '');
      }).join('');
      return '<g class="anx-group' + (solid ? '' : ' anx-dim') + '" data-month="' + ctx.esc(row.month) + '">' +
        '<rect x="' + (padLeft + step * i) + '" y="' + padTop + '" width="' + step + '" height="' + plotHeight +
        '" fill="none" pointer-events="all"><title>' + ctx.esc(colTitle) + '</title></rect>' +
        group +
        (showMonth ? '<text class="' + labelCls + '" x="' + center + '" y="' + (height - 24) +
          '" text-anchor="middle">' + ctx.esc(shortMonth(ctx, row.month)) + '</text>' : '') +
        (showYear ? '<text class="label" x="' + center + '" y="' + (height - 8) +
          '" text-anchor="middle">' + ctx.esc(String(row.month).slice(0, 4)) + '</text>' : '') +
        '</g>';
    }).join('');

    container.innerHTML = '<svg viewBox="0 0 ' + width + ' ' + height + '" role="img" aria-label="Monthly expenditure, card funding and refunds">' +
      grid + '<line class="axis" x1="' + padLeft + '" y1="' + baseline + '" x2="' + (width - padRight) + '" y2="' + baseline + '"></line>' +
      bands + bars + '</svg>';

    if (summaryNode) {
      var current = all.find(function (r) { return r.month === ctx.month; });
      var other = compareMonth ? all.find(function (r) { return r.month === compareMonth; }) : null;
      var parts = [];
      if (current) parts.push(summaryFor(ctx, current, 'selected'));
      if (other) parts.push(summaryFor(ctx, other, 'compared'));
      summaryNode.innerHTML = parts.join('');
    }
  }

  function drawComparison(ctx, contentNode, titleNode, clearButton, compareMonth) {
    if (titleNode) {
      titleNode.textContent = compareMonth
        ? ctx.monthLabel(ctx.month) + ' vs ' + ctx.monthLabel(compareMonth)
        : 'Month over month';
    }
    if (clearButton) clearButton.disabled = !compareMonth;
    if (!contentNode) return;
    if (!compareMonth) {
      contentNode.innerHTML = ctx.empty('Choose another month in “Compare with” to see how this month changed.');
      return;
    }

    var after = overviewOf(ctx, ctx.month);
    var before = overviewOf(ctx, compareMonth);
    var afterBroad = rowsOf(monthRecord(ctx, ctx.month).broad_categories);
    var beforeBroad = rowsOf(monthRecord(ctx, compareMonth).broad_categories);
    var afterNiche = rowsOf(monthRecord(ctx, ctx.month).niche_categories);
    var beforeNiche = rowsOf(monthRecord(ctx, compareMonth).niche_categories);

    var spentDelta = num(after.total_spent_cents) - num(before.total_spent_cents);
    var fundingDelta = num(after.funding_cents) - num(before.funding_cents);
    var refundsDelta = num(after.total_income_cents) - num(before.total_income_cents);
    var netDelta = num(after.net_cash_flow_cents) - num(before.net_cash_flow_cents);
    var countDelta = num(after.transaction_count) - num(before.transaction_count);

    var html = '<p class="surface-note">Change is ' + ctx.esc(ctx.monthLabel(ctx.month)) + ' minus ' +
      ctx.esc(ctx.monthLabel(compareMonth)) + '. Higher spending is red; lower spending or higher refunds is green. ' +
      'Card funding is a transfer, not income.</p>' +
      '<p class="subhead">Overview</p>' +
      compareRow(ctx, 'Total spent',
        pairDetail(ctx, compareMonth, before.total_spent_cents, ctx.month, after.total_spent_cents, ctx.money),
        spentDelta, ctx.signedMoney(spentDelta), 'spend') +
      compareRow(ctx, 'Card funding',
        pairDetail(ctx, compareMonth, before.funding_cents, ctx.month, after.funding_cents, ctx.money),
        fundingDelta, ctx.signedMoney(fundingDelta), 'flat') +
      compareRow(ctx, 'Refunds',
        pairDetail(ctx, compareMonth, before.total_income_cents, ctx.month, after.total_income_cents, ctx.money),
        refundsDelta, ctx.signedMoney(refundsDelta), 'good') +
      compareRow(ctx, 'Net cash flow',
        pairDetail(ctx, compareMonth, before.net_cash_flow_cents, ctx.month, after.net_cash_flow_cents, ctx.signedMoney),
        netDelta, ctx.signedMoney(netDelta), 'good') +
      compareRow(ctx, 'Transaction count',
        pairDetail(ctx, compareMonth, before.transaction_count, ctx.month, after.transaction_count, ctx.integer),
        countDelta, signedCount(countDelta), 'flat');

    function categoryChanges(left, right, field, limit) {
      var leftMap = Object.create(null), rightMap = Object.create(null);
      left.forEach(function (row) { leftMap[row.name] = num(row[field]); });
      right.forEach(function (row) { rightMap[row.name] = num(row[field]); });
      var names = Object.keys(leftMap).concat(Object.keys(rightMap)).filter(function (name, i, arr) {
        return arr.indexOf(name) === i;
      });
      var changes = names.map(function (name) {
        return { name: name, before: leftMap[name] || 0, after: rightMap[name] || 0,
          delta: (rightMap[name] || 0) - (leftMap[name] || 0) };
      }).sort(function (a, b) { return Math.abs(b.delta) - Math.abs(a.delta) || a.name.localeCompare(b.name); });
      return limit ? changes.slice(0, limit) : changes;
    }

    var broad = categoryChanges(beforeBroad, afterBroad, 'actual_cents', 0);
    html += '<p class="subhead">Broad categories</p>';
    html += broad.length ? broad.map(function (row) {
      return compareRow(ctx, row.name,
        pairDetail(ctx, compareMonth, row.before, ctx.month, row.after, ctx.money),
        row.delta, ctx.signedMoney(row.delta), 'spend');
    }).join('') : ctx.empty('No broad category figures to compare.');

    var niche = categoryChanges(beforeNiche, afterNiche, 'total_cents', 6);
    html += '<p class="subhead">Niche categories · largest 6 changes</p>';
    html += niche.length ? niche.map(function (row) {
      return compareRow(ctx, row.name,
        pairDetail(ctx, compareMonth, row.before, ctx.month, row.after, ctx.money),
        row.delta, ctx.signedMoney(row.delta), 'spend');
    }).join('') : ctx.empty('No niche category figures to compare.');

    contentNode.innerHTML = html;
  }

  function renderNicheToggle(root, ctx) {
    var total = rowsOf(ctx.monthData.niche_categories).length;
    var button = root.querySelector('#nicheToggle');
    var list = root.querySelector('#analyticsNicheList');
    if (button) {
      button.hidden = total <= 8;
      button.textContent = nicheExpanded ? 'Show fewer' : 'Show all (' + total + ')';
      button.setAttribute('aria-expanded', nicheExpanded ? 'true' : 'false');
    }
    if (list) list.innerHTML = nicheListHtml(ctx, nicheExpanded);
  }

  window.FinaPages = window.FinaPages || {};
  window.FinaPageMount = window.FinaPageMount || {};

  window.FinaPages.analytics = function (ctx) {
    var ov = overviewOf(ctx, ctx.month);
    var others = otherMonths(ctx);
    if (compareSelection && (compareSelection === ctx.month || others.indexOf(compareSelection) < 0)) {
      compareSelection = '';
    }
    nicheExpanded = false;

    var kpis = [
      ['Total spent', ctx.money(ov.total_spent_cents), 'Debits in ' + ctx.monthLabel(ctx.month), 'number-debit'],
      ['Refunds', ctx.money(ov.total_income_cents), 'Income credits only, excluding card funding', 'number-credit'],
      ['Net cash flow', ctx.signedMoney(ov.net_cash_flow_cents), 'Refunds minus spending',
        num(ov.net_cash_flow_cents) < 0 ? 'number-debit' : (num(ov.net_cash_flow_cents) > 0 ? 'number-credit' : '')],
      ['Transaction count', ctx.integer(ov.transaction_count), 'Spending and refund rows', '']
    ].map(function (item) {
      return '<article class="kpi"><p class="surface-label">' + ctx.esc(item[0]) + '</p>' +
        '<p class="mini-number ' + item[3] + '">' + ctx.esc(item[1]) + '</p>' +
        '<p>' + ctx.esc(item[2]) + '</p></article>';
    }).join('');

    var broadRows = rowsOf(ctx.monthData.broad_categories).map(function (row) {
      var budget = num(row.budget_cents), actual = num(row.actual_cents);
      var over = budget > 0 && actual > budget;
      var meta = 'Budget ' + ctx.money(budget) + ' · actual ' + ctx.money(actual) +
        ' · ' + ctx.percent(row.utilisation_pct) + ' used · ' + ctx.integer(row.transaction_count) +
        (row.transaction_count === 1 ? ' txn' : ' txns');
      return { label: row.name, value: actual, over: over, accent: !over && row.name === 'Octopus Card', meta: meta };
    });

    var freq = rowsOf(ctx.monthData.merchant_frequency).slice().sort(function (a, b) {
      return num(b.transaction_count) - num(a.transaction_count) ||
        num(b.total_cents) - num(a.total_cents) || String(a.merchant).localeCompare(String(b.merchant));
    });
    var spend = rowsOf(ctx.monthData.merchant_spend).slice().sort(function (a, b) {
      return num(b.total_cents) - num(a.total_cents) ||
        num(b.transaction_count) - num(a.transaction_count) || String(a.merchant).localeCompare(String(b.merchant));
    });

    var avgCategories = rowsOf(ctx.monthData.broad_categories).filter(function (row) {
      return num(row.transaction_count) > 0;
    }).map(function (row) {
      return { label: row.name, value: Math.round(num(row.actual_cents) / num(row.transaction_count)),
        meta: ctx.integer(row.transaction_count) + (row.transaction_count === 1 ? ' txn' : ' txns') +
          ' · ' + ctx.money(row.actual_cents) + ' total' };
    }).sort(function (a, b) { return b.value - a.value; });

    var merchantAvg = spend.slice(0, 8).map(function (row) {
      return { label: row.merchant, value: num(row.average_cents),
        meta: ctx.integer(row.transaction_count) + (row.transaction_count === 1 ? ' visit' : ' visits') +
          ' · ' + ctx.money(row.total_cents) + ' total' };
    });

    var incomeTotal = num(ov.total_income_cents);
    var incomeRows = rowsOf(ctx.monthData.income_by_source).map(function (row) {
      var share = incomeTotal > 0 ? num(row.total_cents) / incomeTotal * 100 : 0;
      return { label: row.source, value: num(row.total_cents),
        meta: ctx.integer(row.transaction_count) + (row.transaction_count === 1 ? ' refund' : ' refunds') +
          ' · ' + ctx.percent(share) + ' of refunds' };
    });

    var mini = [
      ['Average daily spend', ctx.money(ov.average_daily_expenditure_cents), 'Total spending across all days in the month'],
      ['Average transaction value', ctx.money(ov.average_transaction_value_cents), 'Across spending and refund rows'],
      ['Highest expense', ctx.money(ov.highest_expense_cents), 'Largest single debit'],
      ['Lowest expense', ctx.money(ov.lowest_expense_cents), 'Smallest single debit']
    ].map(function (item) {
      return '<div class="mini anx-mini"><p class="surface-label">' + ctx.esc(item[0]) + '</p>' +
        '<p class="mini-number">' + ctx.esc(item[1]) + '</p>' +
        '<p class="surface-note">' + ctx.esc(item[2]) + '</p></div>';
    }).join('');

    return STYLES +
      '<div class="page-heading"><p class="eyebrow">Deep dive</p><h1>Analytics</h1>' +
      '<p class="page-subtitle">Rankings and comparisons across completed months.</p></div>' +

      '<div class="analytics-kpis">' + kpis + '</div>' +

      '<article class="surface">' +
      '<div class="panel-head"><div><p class="surface-label">Trend</p>' +
      '<h2>Monthly expenditure, card funding and refunds</h2></div></div>' +
      '<label class="field">Compare with<select id="compareMonth">' +
      '<option value="">None</option>' +
      others.map(function (m) {
        return '<option value="' + ctx.esc(m) + '">' + ctx.esc(ctx.monthLabel(m)) + '</option>';
      }).join('') +
      '</select></label>' +
      '<div class="chart-line" id="analyticsTrend" role="img" aria-label="Monthly expenditure, card funding and refunds chart"></div>' +
      '<div class="chart-legend" aria-hidden="true">' +
      '<span><i class="bar-spend"></i>Spent</span>' +
      '<span><i class="bar-funding"></i>Card funding</span>' +
      '<span><i class="bar-refund"></i>Refunds</span>' +
      '<span><i class="anx-sel-swatch"></i>Selected</span>' +
      '<span><i class="anx-cmp-swatch"></i>Compared</span>' +
      '</div>' +
      '<div class="anx-summary" id="trendSummary" aria-live="polite"></div>' +
      '<p class="anx-note">Tap a month bar for its figures. Card funding is a transfer between accounts, not income. ' +
      'Blue bars show card loads and green bars show refunds; the shaded band marks ' + ctx.esc(ctx.monthLabel(ctx.month)) + '.</p>' +
      '</article>' +

      '<article class="surface">' +
      '<div class="panel-head"><div><p class="surface-label">Historical comparison</p>' +
      '<h2 id="comparisonTitle">Month over month</h2></div>' +
      '<button type="button" class="button button-quiet" id="clearComparison">Clear comparison</button></div>' +
      '<div id="comparisonContent" class="compare-box"></div>' +
      '</article>' +

      '<article class="surface">' +
      '<div class="panel-head"><div><p class="surface-label">Rankings</p><h2>Broad categories</h2></div></div>' +
      '<p class="surface-note">Bars show actual ' + ctx.esc(ctx.monthLabel(ctx.month)) +
      ' spending. Red bars exceeded their category budget; details show budget and utilisation.</p>' +
      ctx.barList(broadRows) +
      '</article>' +

      '<article class="surface">' +
      '<div class="panel-head"><div><p class="surface-label">Rankings</p><h2>Niche categories</h2></div></div>' +
      '<div id="analyticsNicheList">' + nicheListHtml(ctx, false) + '</div>' +
      '<div class="anx-actions"><button type="button" class="button button-quiet" id="nicheToggle" hidden>Show all</button></div>' +
      '</article>' +

      '<article class="surface">' +
      '<div class="panel-head"><div><p class="surface-label">Merchant metrics</p><h2>Frequency and expenditure</h2></div></div>' +
      '<p class="surface-note">These are different rankings: how many times you visited a merchant versus how much you spent there. ' +
      'Top 6 in each list; a merchant can lead one ranking and trail the other.</p>' +
      '<div class="merchant-columns">' +
      '<div class="leader-block"><p class="leader-label">Most frequently visited</p>' +
      '<ol class="rank-list">' + ctx.rankList(freq, 'count', 6) + '</ol></div>' +
      '<div class="leader-block"><p class="leader-label">Highest merchant spend</p>' +
      '<ol class="rank-list">' + ctx.rankList(spend, 'money', 6) + '</ol></div>' +
      '</div></article>' +

      '<article class="surface">' +
      '<div class="panel-head"><div><p class="surface-label">Average transaction</p><h2>By broad category</h2></div></div>' +
      '<p class="subhead">' + ctx.esc(ctx.monthLabel(ctx.month)) + ' averages</p>' +
      '<div class="mini-grid">' + mini + '</div>' +
      '<p class="subhead">Average transaction by broad category</p>' +
      ctx.barList(avgCategories) +
      '<p class="subhead">Merchant averages</p>' +
      '<p class="surface-note">Average spend per visit for the top merchants by total expenditure.</p>' +
      ctx.barList(merchantAvg) +
      '</article>' +

      '<article class="surface">' +
      '<div class="panel-head"><div><p class="surface-label">Refunds</p><h2>Income by source</h2></div></div>' +
      '<p class="surface-note">Refunds and credits only. Card funding is a transfer and is not counted as income.</p>' +
      ctx.barList(incomeRows, { empty: 'No refunds recorded this month.' }) +
      '</article>';
  };

  window.FinaPageMount.analytics = function (root, ctx) {
    var select = root.querySelector('#compareMonth');
    var trend = root.querySelector('#analyticsTrend');
    var summary = root.querySelector('#trendSummary');
    var content = root.querySelector('#comparisonContent');
    var title = root.querySelector('#comparisonTitle');
    var clear = root.querySelector('#clearComparison');
    var toggle = root.querySelector('#nicheToggle');

    function draw() {
      if (select) select.value = compareSelection;
      drawTrendChart(ctx, trend, summary, compareSelection);
      drawComparison(ctx, content, title, clear, compareSelection);
    }

    if (select) {
      select.addEventListener('change', function () {
        compareSelection = select.value;
        draw();
      });
    }
    if (clear) {
      clear.addEventListener('click', function () {
        compareSelection = '';
        draw();
      });
    }
    if (trend) {
      trend.addEventListener('click', function (event) {
        var node = event.target;
        while (node && node !== trend && !(node.getAttribute && node.getAttribute('data-month'))) {
          node = node.parentNode;
        }
        if (!node || node === trend) return;
        showTrendReadout(ctx, summary, node.getAttribute('data-month'), compareSelection);
      });
    }
    if (toggle) {
      toggle.addEventListener('click', function () {
        nicheExpanded = !nicheExpanded;
        renderNicheToggle(root, ctx);
      });
    }
    renderNicheToggle(root, ctx);
    draw();
  };
})();
