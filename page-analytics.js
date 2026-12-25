/* Analytics page for Fina: statement-month aggregates only. */
(function () {
  'use strict';

  var lastMonth = '';
  var lastVisit;
  var seenSnapshots = new WeakSet();
  var compareSelection = '';
  var fromMonth = '';
  var toMonth = '';
  var nicheExpanded = false;
  var comparisonAmount = new Intl.NumberFormat('en-HK', {
    minimumFractionDigits: 2, maximumFractionDigits: 2
  });

  var STYLES = `<style>
    #page-analytics .analytics-kpis { margin-bottom: 10px; }
    #page-analytics .analytics-kpis .surface-label { margin-bottom: 2px; }
    #page-analytics .analytics-kpis .kpi p:last-child { margin: 4px 0 0; font-size: 11px; color: var(--ink-faint); }
    #page-analytics .analytics-grid { grid-template-columns: minmax(0, 1fr); }
    #page-analytics .analytics-grid > .surface { margin-bottom: 0; }
    @media (min-width: 720px) {
      #page-analytics .analytics-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      #page-analytics .merchant-columns { grid-template-columns: minmax(0, 1fr); }
    }
    .anx-range { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; align-items: end; }
    .anx-range select { min-width: 0; }
    .anx-range .button { grid-column: 1 / -1; justify-self: start; }
    .anx-note { margin: 8px 0 0; font-size: 11px; color: var(--ink-faint); }
    .anx-compare-field { width: 100%; max-width: 230px; margin-bottom: 6px; }
    .anx-chart-wide { overflow-x: auto; aspect-ratio: auto; height: 265px; }
    #analyticsTrend.anx-chart-wide svg { width: auto; max-width: none; }
    #analyticsTrend .label { font-size: 14px; }
    #analyticsTrend .anx-band { fill: none; pointer-events: none; }
    #analyticsTrend .anx-group { cursor: pointer; }
    #analyticsTrend .anx-group:focus-visible .anx-band { stroke: var(--brick); stroke-width: 2; }
    #analyticsTrend .anx-sel-band { fill: var(--blue); fill-opacity: .14; }
    #analyticsTrend .anx-cmp-band { stroke: var(--blue); stroke-width: 2; stroke-dasharray: 4 3; }
    #analyticsTrend .anx-sel-label { fill: var(--brick); font-weight: 800; }
    #analyticsTrend .anx-cmp-label { fill: var(--ink-soft); font-weight: 700; }
    #analyticsTrend .anx-spent { fill: var(--debit); }
    #analyticsTrend .anx-funding { fill: var(--credit); }
    #analyticsTrend .anx-refunds { fill: var(--blue); }
    #page-analytics .chart-legend i.anx-spent { background: var(--debit); }
    #page-analytics .chart-legend i.anx-funding { background: var(--credit); }
    #page-analytics .chart-legend i.anx-refunds { background: var(--blue); }
    .anx-summary { margin: 10px 0 0; font-size: 12px; color: var(--ink-faint); font-variant-numeric: tabular-nums; }
    .anx-summary p { margin: 3px 0; }
    .anx-summary strong { color: var(--brick); }
    #page-analytics .rank-sub { grid-column: 2 / -1; font-size: 11px; color: var(--ink-faint); overflow-wrap: anywhere; }
    #page-analytics .leader-block { min-width: 0; }
    .anx-table-wrap { overflow-x: auto; }
    .anx-table { width: 100%; margin-top: 8px; border-collapse: collapse; font-size: 11px; font-variant-numeric: tabular-nums; }
    .anx-table th, .anx-table td { padding: 7px 3px; border-bottom: 1px solid var(--line); text-align: right; }
    .anx-table th:first-child { padding-left: 0; text-align: left; }
    .anx-table td { white-space: nowrap; }
    .anx-table tbody tr:last-child > * { border-bottom: 0; }
    .anx-actions { margin-top: 10px; }
  </style>`;

  function num(value) {
    var n = Number(value);
    return isFinite(n) ? n : 0;
  }

  function rowsOf(list) {
    return Array.isArray(list) ? list : [];
  }

  function trendRows(ctx) {
    return rowsOf(ctx.trend).filter(function (row) { return row && row.month; })
      .sort(function (a, b) { return a.month.localeCompare(b.month); });
  }

  function overviewOf(ctx, month) {
    return (ctx.snapshot && ctx.snapshot.monthly && ctx.snapshot.monthly[month] || {}).overview || {};
  }

  function monthOptions(ctx, rows, placeholder, selected) {
    return '<option value="">' + placeholder + '</option>' + rows.map(function (row) {
      return '<option value="' + ctx.esc(row.month) + '"' + (row.month === selected ? ' selected' : '') + '>' +
        ctx.esc(ctx.monthLabel(row.month)) + '</option>';
    }).join('');
  }

  function rankedBars(ctx, rows, message) {
    return ctx.barList(rows.sort(function (a, b) {
      return b.value - a.value || a.label.localeCompare(b.label);
    }), { empty: message });
  }

  function nicheBars(ctx, rows) {
    var ranked = rows.map(function (row) {
      return { label: (row.broad ? row.broad + ' / ' : '') + row.name, value: num(row.total_cents) };
    });
    ranked.sort(function (a, b) { return b.value - a.value || a.label.localeCompare(b.label); });
    return ctx.barList(nicheExpanded ? ranked : ranked.slice(0, 8), { empty: 'No niche spending in this scope.' });
  }

  function monthlyFigures(ctx, row) {
    var ov = overviewOf(ctx, row.month);
    return { month: row.month, spent: num(row.spent_cents), funding: num(ov.funding_cents),
      refunds: num(row.income_cents), count: num(ov.record_count ?? (num(ov.transaction_count) + num(ov.transfer_count))) };
  }

  var series = [['spent', 'Spent'], ['funding', 'Card funding'], ['refunds', 'Refunds']];

  function chartRows(rows, month) {
    if (month !== 'all') {
      return rows.filter(function (row) { return row.month === month || row.month === compareSelection; });
    }
    if (fromMonth || toMonth) {
      return rows.filter(function (row) {
        return (!fromMonth || row.month >= fromMonth) && (!toMonth || row.month <= toMonth);
      });
    }
    return rows.slice(-3);
  }

  function describeFigures(ctx, row) {
    return series.map(function (metric) { return metric[1] + ' ' + ctx.money(row[metric[0]]); }).join(' · ');
  }

  function monthRole(ctx, month) {
    return month === ctx.month ? 'selected' : (month === compareSelection ? 'compared' : '');
  }

  function trendReadout(ctx, row) {
    var role = monthRole(ctx, row.month);
    return '<p><strong>' + ctx.esc(ctx.monthLabel(row.month)) + (role ? ' (' + role + ')' : '') +
      '</strong> · ' + ctx.esc(describeFigures(ctx, row)) + '</p>';
  }

  function drawTrendChart(ctx, container, rows) {
    var wide = rows.length > 6;
    container.classList.toggle('anx-chart-wide', wide);
    if (!rows.length) {
      container.innerHTML = ctx.empty('No completed statements in this chart range.');
      return;
    }

    var height = 275, left = 56, right = 12, top = 22, bottom = 234;
    var width = wide ? left + rows.length * 65 + right : 380;
    var step = (width - left - right) / rows.length;
    var barW = Math.min(28, step * 0.21), gap = 3;
    var max = rows.reduce(function (largest, row) {
      return Math.max(largest, row.spent, row.funding, row.refunds);
    }, 0);
    var maxHKD = Math.ceil(max / 100);
    max = Math.max(2, maxHKD + (maxHKD % 2)) * 100;
    var grid = [0, 0.5, 1].map(function (ratio) {
      var y = bottom - (bottom - top) * ratio;
      return `<line class="${ratio ? 'grid' : 'axis'}" x1="${left}" y1="${y}" x2="${width - right}" y2="${y}"></line>
        <text class="label" x="${left - 6}" y="${y + 4}" text-anchor="end">${ctx.esc(ctx.integer(max * ratio / 100))}</text>`;
    }).join('');
    var bars = rows.map(function (row, i) {
      var x = left + step * i, center = x + step / 2;
      var label = ctx.monthLabel(row.month), role = monthRole(ctx, row.month);
      var bandClass = role === 'selected' ? ' anx-sel-band' : (role === 'compared' ? ' anx-cmp-band' : '');
      var textClass = role === 'selected' ? ' anx-sel-label' : (role === 'compared' ? ' anx-cmp-label' : '');
      var group = series.map(function (metric, n) {
        var h = Math.max(0, row[metric[0]]) / max * (bottom - top);
        var bx = center + (n - 1) * (barW + gap) - barW / 2;
        return `<rect class="anx-${metric[0]}" x="${bx}" y="${bottom - h}" width="${barW}" height="${h}" rx="3"></rect>`;
      }).join('');
      var description = label + (role ? ' (' + role + ')' : '') + ': ' + describeFigures(ctx, row);
      return `<g class="anx-group" data-chart-month="${ctx.esc(row.month)}" role="button" tabindex="0" aria-label="${ctx.esc(description)}">
        <title>${ctx.esc(description)}</title>
        <rect x="${x}" y="${top - 6}" width="${step}" height="${height - top}" fill="transparent" aria-hidden="true"></rect>
        <rect class="anx-band${bandClass}" x="${x + 3}" y="${top - 5}" width="${step - 6}" height="${bottom - top + 10}" rx="7" aria-hidden="true"></rect>
        <g aria-hidden="true">${group}
          <text class="label${textClass}" x="${center}" y="${height - 19}" text-anchor="middle">${ctx.esc(label.split(' ')[0])}</text>
          <text class="label" x="${center}" y="${height - 3}" text-anchor="middle">${ctx.esc(row.month.slice(0, 4))}</text>
        </g>
      </g>`;
    }).join('');
    container.innerHTML = `<svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
      <g aria-hidden="true">${grid}</g>${bars}</svg>`;
  }

  function drawComparison(ctx, content, title, rows) {
    var before = rows.find(function (row) { return row.month === compareSelection; });
    var after = rows.find(function (row) { return row.month === ctx.month; });
    if (!before || !after) {
      title.textContent = 'Month over month';
      content.innerHTML = ctx.empty(ctx.month === 'all' ? 'Pick a month above to see how it changed.' :
        (rows.length > 1 ? 'Choose a month to compare in the chart.' : 'No other completed statement to compare.'));
      return;
    }

    title.textContent = ctx.monthLabel(after.month) + ' compared with ' + ctx.monthLabel(before.month);
    var metrics = [['spent', 'Actual expenditure'], ['funding', 'Card funding'], ['refunds', 'Refunds'], ['count', 'Transactions']];
    var rowsHtml = metrics.map(function (metric) {
      var key = metric[0], delta = after[key] - before[key];
      var format = key === 'count' ? ctx.integer : function (value) { return comparisonAmount.format(value / 100); };
      return `<tr><th scope="row">${metric[1]}</th><td>${ctx.esc(format(before[key]))}</td>
        <td>${ctx.esc(format(after[key]))}</td><td>${delta > 0 ? '+' : ''}${ctx.esc(format(delta))}</td></tr>`;
    }).join('');
    content.innerHTML = `<p class="surface-note">Change is the selected month minus the comparison month. Amounts are in HKD.</p>
      <div class="anx-table-wrap"><table class="anx-table" aria-label="Statement month comparison"><thead><tr>
        <th scope="col">Metric</th><th scope="col">${ctx.esc(ctx.monthLabel(before.month))}</th>
        <th scope="col">${ctx.esc(ctx.monthLabel(after.month))}</th><th scope="col">Change</th>
      </tr></thead><tbody>${rowsHtml}</tbody></table></div>`;
  }

  window.FinaPages = window.FinaPages || {};
  window.FinaPageMount = window.FinaPageMount || {};

  window.FinaPages.analytics = function (ctx) {
    var allMonths = ctx.month === 'all';
    var rows = trendRows(ctx);
    var others = allMonths ? [] : rows.filter(function (row) { return row.month !== ctx.month; });
    if (lastMonth !== ctx.month || lastVisit !== ctx.pageVisit || !seenSnapshots.has(ctx.snapshot)) {
      lastMonth = ctx.month;
      lastVisit = ctx.pageVisit;
      seenSnapshots.add(ctx.snapshot);
      compareSelection = fromMonth = toMonth = '';
      nicheExpanded = false;
    }

    var data = ctx.monthData;
    var ov = data.overview || {};
    var count = num(ov.record_count ?? (num(ov.transaction_count) + num(ov.transfer_count)));
    var average = count ? Math.round((num(ov.total_spent_cents) + num(ov.total_income_cents)) / count) : 0;
    var scope = allMonths ? 'all months' : ctx.monthLabel(ctx.month);
    var kpis = [
      ['Actual expenditure', ctx.money(ov.total_spent_cents), 'for ' + scope, 'number-debit'],
      ['Card funding', ctx.money(ov.funding_cents), 'for ' + scope, 'number-credit'],
      ['Average transaction', ctx.money(average), 'Across spending and refunds', ''],
      ['Transactions', ctx.integer(count), 'for ' + scope, '']
    ].map(function (item) {
      return `<article class="kpi"><p class="surface-label">${item[0]}</p>
        <p class="mini-number ${item[3]}">${ctx.esc(item[1])}</p><p>${ctx.esc(item[2])}</p></article>`;
    }).join('');

    var broadWithSpend = rowsOf(data.broad_categories).filter(function (row) {
      return num(row.transaction_count) > 0 || num(row.actual_cents) > 0;
    });
    var broad = broadWithSpend.map(function (row) {
      return { label: row.name, value: num(row.actual_cents), accent: row.name === 'Octopus Card' };
    });
    var averages = broadWithSpend.filter(function (row) { return num(row.transaction_count) > 0; })
      .map(function (row) {
        return { label: row.name, value: Math.round(num(row.actual_cents) / num(row.transaction_count)) };
      });
    var niches = rowsOf(data.niche_categories);

    var range = allMonths && rows.length ? `<article class="surface">
      <div class="panel-head"><div><p class="surface-label">Trend filters</p><h2>Statement month range</h2></div></div>
      <div class="anx-range">
        <label class="field">From month<select id="analyticsMonthFrom">${monthOptions(ctx, rows, 'No start limit', fromMonth)}</select></label>
        <label class="field">To month<select id="analyticsMonthTo">${monthOptions(ctx, rows, 'No end limit', toMonth)}</select></label>
        <button type="button" class="button button-quiet" id="analyticsClearRange"${fromMonth || toMonth ? '' : ' disabled'}>Clear range</button>
      </div><p class="anx-note">This range changes the chart only. Totals and rankings still cover all statement months.</p>
    </article>` : '';

    return `${STYLES}
      <div class="page-heading"><p class="eyebrow">Analytical workspace</p><h1>Analytics</h1>
        <p class="page-subtitle">Rankings and comparisons across completed months.</p>
        <p class="anx-note">This view uses statement-month totals. Exact-date and transaction-level filters are available on the laptop.</p>
      </div>
      <div class="analytics-kpis">${kpis}</div>${range}
      <div class="analytics-grid">
        <article class="surface analytics-trend">
          <div class="panel-head"><div><p class="surface-label">Trend</p><h2>Monthly expenditure, card funding and refunds</h2></div></div>
          <label class="field anx-compare-field">Compare with<select id="compareMonth"${others.length ? '' : ' disabled'}>
            ${monthOptions(ctx, others, allMonths ? 'Pick a month first' : 'No comparison', compareSelection)}
          </select></label>
          <p class="anx-note" id="analyticsTrendScope" aria-live="polite"></p>
          <div class="chart-line" id="analyticsTrend" role="group" aria-label="Monthly expenditure, card funding and refunds chart"></div>
          <div class="chart-legend">
            <span><i class="anx-spent" aria-hidden="true"></i>Spent (HKD)</span>
            <span><i class="anx-funding" aria-hidden="true"></i>Card funding (HKD)</span>
            <span><i class="anx-refunds" aria-hidden="true"></i>Refunds (HKD)</span>
          </div>
          <div class="anx-summary" id="trendSummary" aria-live="polite"></div>
        </article>
        <article class="surface">
          <div class="panel-head"><div><p class="surface-label">Historical comparison</p><h2 id="comparisonTitle">Month over month</h2></div></div>
          <div id="comparisonContent" aria-live="polite"></div>
        </article>
        <article class="surface">
          <div class="panel-head"><div><p class="surface-label">Total spending</p><h2>Total spending by broad category</h2></div></div>
          ${rankedBars(ctx, broad, 'No broad category spending in this scope.')}
        </article>
        <article class="surface">
          <div class="panel-head"><div><p class="surface-label">Rankings</p><h2>Niche categories</h2></div></div>
          <div id="analyticsNicheList">${nicheBars(ctx, niches)}</div>
          ${niches.length > 8 ? `<div class="anx-actions"><button type="button" class="button button-quiet" id="nicheToggle"
            aria-controls="analyticsNicheList" aria-expanded="${nicheExpanded}">${nicheExpanded ? 'Show fewer' : 'Show all (' + niches.length + ')'}</button></div>` : ''}
        </article>
        <article class="surface">
          <div class="panel-head"><div><p class="surface-label">Merchant metrics</p><h2>Frequency and expenditure</h2></div></div>
          <div class="merchant-columns">
            <div class="leader-block"><p class="leader-label">Transaction frequency</p>
              <ol class="rank-list">${ctx.rankList(rowsOf(data.merchant_frequency), 'count', 8)}</ol></div>
            <div class="leader-block"><p class="leader-label">Total expenditure</p>
              <ol class="rank-list">${ctx.rankList(rowsOf(data.merchant_spend), 'money', 8)}</ol></div>
          </div>
        </article>
        <article class="surface">
          <div class="panel-head"><div><p class="surface-label">Average transaction</p><h2>Average transaction by broad category</h2></div></div>
          ${rankedBars(ctx, averages, 'No category averages in this scope.')}
        </article>
      </div>`;
  };

  window.FinaPageMount.analytics = function (root, ctx) {
    var compare = root.querySelector('#compareMonth');
    var from = root.querySelector('#analyticsMonthFrom');
    var to = root.querySelector('#analyticsMonthTo');
    var clear = root.querySelector('#analyticsClearRange');
    var trend = root.querySelector('#analyticsTrend');
    var scope = root.querySelector('#analyticsTrendScope');
    var readout = root.querySelector('#trendSummary');
    var content = root.querySelector('#comparisonContent');
    var title = root.querySelector('#comparisonTitle');
    var toggle = root.querySelector('#nicheToggle');
    var rows = trendRows(ctx).map(function (row) { return monthlyFigures(ctx, row); });
    var plotted;

    function draw() {
      var invalidRange = Boolean(fromMonth && toMonth && fromMonth > toMonth);
      plotted = chartRows(rows, ctx.month);
      if (clear) {
        clear.disabled = !fromMonth && !toMonth;
        from.setAttribute('aria-invalid', String(invalidRange));
        to.setAttribute('aria-invalid', String(invalidRange));
      }
      if (invalidRange) {
        scope.textContent = 'Choose a From month no later than the To month.';
      } else if (ctx.month !== 'all') {
        scope.textContent = ctx.monthLabel(ctx.month) + (compareSelection ? ' compared with ' + ctx.monthLabel(compareSelection) : ' only');
      } else if (fromMonth || toMonth) {
        scope.textContent = (fromMonth ? ctx.monthLabel(fromMonth) : 'Earliest statement') + ' through ' +
          (toMonth ? ctx.monthLabel(toMonth) : 'latest statement');
      } else if (plotted.length) {
        scope.textContent = 'Latest ' + plotted.length + ' completed statement month' + (plotted.length === 1 ? '' : 's');
      } else {
        scope.textContent = '';
      }
      drawTrendChart(ctx, trend, plotted);
      var initial = ctx.month === 'all' ? plotted.slice(-1) : plotted;
      readout.innerHTML = initial.map(function (row) { return trendReadout(ctx, row); }).join('');
      drawComparison(ctx, content, title, rows);
    }

    compare.addEventListener('change', function () {
      compareSelection = compare.value;
      draw();
    });
    if (from && to && clear) {
      function changeRange() {
        fromMonth = from.value;
        toMonth = to.value;
        draw();
      }
      from.addEventListener('change', changeRange);
      to.addEventListener('change', changeRange);
      clear.addEventListener('click', function () {
        from.value = to.value = '';
        changeRange();
        from.focus();
      });
    }

    function readMonth(event) {
      var target = event.target.closest('[data-chart-month]');
      if (!target) return;
      var row = plotted.find(function (item) { return item.month === target.getAttribute('data-chart-month'); });
      if (row) readout.innerHTML = trendReadout(ctx, row);
    }
    trend.addEventListener('click', readMonth);
    trend.addEventListener('keydown', function (event) {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
      readMonth(event);
    });

    if (toggle) {
      toggle.addEventListener('click', function () {
        var niches = rowsOf(ctx.monthData.niche_categories);
        nicheExpanded = !nicheExpanded;
        toggle.textContent = nicheExpanded ? 'Show fewer' : 'Show all (' + niches.length + ')';
        toggle.setAttribute('aria-expanded', String(nicheExpanded));
        root.querySelector('#analyticsNicheList').innerHTML = nicheBars(ctx, niches);
      });
    }
    draw();
  };
})();
