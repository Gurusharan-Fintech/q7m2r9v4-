/* Budgets page for the Fina mobile viewer: read-only plan versus actual. */
(function () {
  'use strict';

  function budgetTotal(value) {
    var total = Number(value);
    return total > 0 ? total : null;
  }

  function budgetData(ctx) {
    var plan = ctx.budgetPlan || {};
    var overrides = plan.months || {};
    var monthly = new Map((ctx.trend || []).map(function (row) {
      return [row.month, row];
    }));
    var statementMonths = Array.from(monthly.keys()).sort();
    var months = Array.from(new Set(statementMonths.concat(Object.keys(overrides)))).sort();
    var current = ctx.monthData && ctx.monthData.overview;

    function forMonth(month) {
      var row = monthly.get(month);
      var overview = month === ctx.month ? current : null;
      var override = overrides[month];
      var entry = override || plan.default;
      var budget = budgetTotal(entry ? entry.total : row ? row.budget_cents : overview && overview.total_budget_cents);
      var spent = row && overview && overview.total_spent_cents != null ? overview.total_spent_cents : row && row.spent_cents;
      return {
        month: month,
        budget_cents: budget,
        spent_cents: spent == null ? null : Number(spent),
        source: budget === null ? '' : override ? 'Own budget' : plan.default ? 'Constant' : 'Statement',
        entry: entry
      };
    }

    return {
      defaultPlan: plan.default,
      statementRows: statementMonths.map(forMonth),
      monthRows: months.map(forMonth),
      selected: forMonth(ctx.month)
    };
  }

  function varianceClass(left) {
    return left < 0 ? 'number-debit' : left > 0 ? 'number-credit' : '';
  }

  function summaryCard(ctx, name, budget, spent, note) {
    var left = budget === null || spent === null ? null : budget - spent;
    var figures = [
      ['Budget', budget === null ? 'Not set' : ctx.money(budget), ''],
      ['Spent', spent === null ? 'No statement' : ctx.money(spent), ''],
      [left === null ? 'Difference' : left < 0 ? 'Deficit' : left > 0 ? 'Surplus' : 'On budget',
        left === null ? '—' : ctx.signedMoney(left), varianceClass(left)]
    ];
    return '<article class="surface" id="budgetSummary">' +
      '<div class="panel-head"><h2>Budget position · ' + ctx.esc(name) + '</h2></div>' +
      '<div class="mini-grid">' + figures.map(function (figure) {
        return '<div class="mini"><p class="surface-label" style="margin:0 0 6px">' + figure[0] + '</p>' +
          '<p class="mini-number number ' + figure[2] + '">' + ctx.esc(figure[1]) + '</p></div>';
      }).join('') + '</div>' +
      (note ? '<p class="surface-note" style="margin:8px 0 0">' + ctx.esc(note) + '</p>' : '') + '</article>';
  }

  function planCard(ctx, title, note, entry, budget) {
    var categories = entry && entry.enabled ? entry.categories || {} : {};
    var names = Object.keys(categories).filter(function (name) { return categories[name] != null; });
    names.sort(function (a, b) { return categories[b] - categories[a]; });
    return '<article class="surface">' +
      '<div class="panel-head"><h2>' + ctx.esc(title) + '</h2><span class="panel-meta">Read-only</span></div>' +
      '<p class="mini-number number">' + (budget === null ? 'Not set' : ctx.esc(ctx.money(budget))) + '</p>' +
      '<p class="surface-note" style="margin:6px 0 0">' + ctx.esc(note) + '</p>' +
      (names.length ? '<div class="subhead">Category budgets</div><div class="control-row">' + names.map(function (name) {
        return '<span class="tag">' + ctx.esc(name) + ' · ' + ctx.esc(ctx.money(categories[name])) + '</span>';
      }).join('') + '</div>' : '') + '</article>';
  }

  function historyCard(ctx, rows) {
    var options = rows.map(function (row) {
      return '<option value="' + ctx.esc(row.month) + '">' + ctx.esc(ctx.monthLabel(row.month)) + '</option>';
    }).join('');
    return '<article class="surface" id="budgetHistory">' +
      '<div class="panel-head"><h2>Budget versus actual by month</h2><span class="panel-meta">Amounts in HKD</span></div>' +
      (rows.length ? '<div class="control-row" style="align-items:end">' +
        '<label class="field" style="flex:1 1 95px">From<select id="budgetFrom">' + options + '</select></label>' +
        '<label class="field" style="flex:1 1 95px">To<select id="budgetTo">' + options + '</select></label>' +
        '<button class="button button-quiet" type="button" id="budgetRangeReset">Last 3 months</button></div>' +
        '<div class="chart-line" id="budgetTrend"></div>' +
        '<div class="chart-legend"><span><i style="background:var(--debit)"></i>Spent over budget</span></div>' :
        ctx.empty('No completed statements yet.')) + '</article>';
  }

  function allMonthsTable(ctx, rows) {
    var html = rows.map(function (row) {
      var budget = row.budget_cents, spent = row.spent_cents;
      var left = budget === null || spent === null ? null : budget - spent;
      var label = ctx.esc(ctx.monthLabel(row.month));
      return '<tr><th scope="row" style="position:static;text-transform:none;letter-spacing:normal;font-size:inherit;white-space:nowrap">' +
        '<button type="button" class="button button-quiet" style="padding:4px 8px" data-goto-month="' + ctx.esc(row.month) + '">' + label + '</button></th>' +
        '<td class="num">' + (budget === null ? 'Not set' : ctx.esc(ctx.money(budget))) + '</td>' +
        '<td class="num">' + (spent === null ? 'No statement' : ctx.esc(ctx.money(spent))) + '</td>' +
        '<td class="num ' + varianceClass(left) + '">' + (left === null ? '—' : ctx.esc(ctx.signedMoney(left))) + '</td>' +
        '<td>' + ctx.esc(row.source || '—') + '</td></tr>';
    }).join('');
    return '<article class="surface" id="budgetPosition">' +
      '<div class="panel-head"><h2 id="budgetPositionTitle">All months</h2></div>' +
      (html ? '<div class="table-scroll" role="region" aria-labelledby="budgetPositionTitle" tabindex="0"><table class="data-table">' +
        '<thead><tr><th scope="col">Month</th><th scope="col" class="num">Budget</th><th scope="col" class="num">Spent</th>' +
        '<th scope="col" class="num">Left</th><th scope="col">Source</th></tr></thead><tbody>' + html + '</tbody></table></div>' :
        ctx.empty('No monthly budget or spending recorded.')) + '</article>';
  }

  function progressCard(ctx, name, budget, spent) {
    var title = '<div class="panel-head"><h2>' + ctx.esc(name) + ' budget progress</h2></div>';
    if (budget === null || spent === null) {
      return '<article class="surface" id="budgetProgress">' + title + ctx.empty(budget === null
        ? 'No budget is set for ' + name + '.' : 'No statement spending recorded for ' + name + '.') + '</article>';
    }
    var ratio = Math.max(0, spent / budget);
    var used = ctx.integer(ratio * 100) + '%';
    var left = budget - spent;
    var label = left < 0 ? 'Over' : 'Left';
    var amount = ctx.money(Math.abs(left));
    var color = left < 0 ? 'var(--debit)' : 'var(--blue)';
    return '<article class="surface" id="budgetProgress">' + title +
      '<div id="budgetProgressChart" style="display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);align-items:center;gap:12px">' +
        '<svg viewBox="0 0 152 152" style="display:block;width:100%;max-width:152px;justify-self:center" role="img" aria-label="' +
        ctx.esc(used + ' of budget used') + '">' +
          '<title>' + ctx.esc(used + ' of budget used, ' + amount + ' ' + label.toLowerCase()) + '</title>' +
          '<circle cx="76" cy="76" r="64" fill="none" stroke="var(--line)" stroke-width="11"></circle>' +
          '<circle cx="76" cy="76" r="64" fill="none" stroke="' + color + '" stroke-width="11" pathLength="100"' +
            ' stroke-dasharray="' + Math.min(ratio, 1) * 100 + ' 100" transform="rotate(-90 76 76)"></circle>' +
          '<text x="76" y="77" text-anchor="middle" fill="var(--brick)" font-size="25" font-weight="730">' + ctx.esc(used) + '</text>' +
          '<text x="76" y="98" text-anchor="middle" fill="var(--ink-faint)" font-size="12">of budget used</text>' +
        '</svg><div>' +
          '<p class="surface-label" style="margin:0">Spent</p><p class="mini-number number">' + ctx.esc(ctx.money(spent)) + '</p>' +
          '<p class="surface-label" style="margin:12px 0 0">' + label + '</p>' +
          '<p class="mini-number number ' + varianceClass(left) + '">' + ctx.esc(amount) + '</p></div></div></article>';
  }

  window.FinaPages = window.FinaPages || {};
  window.FinaPageMount = window.FinaPageMount || {};

  window.FinaPages.budgets = function (ctx) {
    var data = budgetData(ctx);
    var heading = '<div class="page-heading"><p class="eyebrow">Retrospective budget</p><h1>Budgets</h1>' +
      '<p class="page-subtitle">Allocations against actual statement expenditure.</p></div>';
    if (!ctx.month || ctx.month === 'all') {
      var withSpending = data.statementRows.filter(function (row) { return row.spent_cents !== null; });
      var budgeted = withSpending.filter(function (row) { return row.budget_cents !== null; });
      var budget = budgeted.length ? budgeted.reduce(function (sum, row) { return sum + row.budget_cents; }, 0) : null;
      var compared = budgeted.length ? budgeted : withSpending;
      var spent = compared.length ? compared.reduce(function (sum, row) { return sum + row.spent_cents; }, 0) : null;
      var note = budgeted.length && budgeted.length < withSpending.length ?
        'The summary compares only months with a budget. The table includes all months.' : '';
      return heading + summaryCard(ctx, 'All months', budget, spent, note) +
        planCard(ctx, 'Constant monthly budget', data.defaultPlan && budgetTotal(data.defaultPlan.total) !== null ?
          'Used by months without a budget of their own.' : 'No constant monthly budget is set.',
          data.defaultPlan, budgetTotal(data.defaultPlan && data.defaultPlan.total)) +
        historyCard(ctx, data.statementRows) + allMonthsTable(ctx, data.monthRows);
    }

    var selected = data.selected;
    var name = ctx.monthLabel(ctx.month);
    var note = selected.budget_cents === null ? 'No total budget is set for ' + name + '.' :
      selected.source === 'Own budget' ? name + ' has its own budget.' :
      selected.source === 'Constant' ? name + ' uses the constant monthly budget.' :
      'Budget from the statement snapshot.';
    return heading + summaryCard(ctx, name, selected.budget_cents, selected.spent_cents) +
      planCard(ctx, 'Budget for ' + name, note, selected.entry, selected.budget_cents) +
      progressCard(ctx, name, selected.budget_cents, selected.spent_cents);
  };

  window.FinaPageMount.budgets = function (root, ctx) {
    root.querySelectorAll('[data-goto-month]').forEach(function (button) {
      button.addEventListener('click', function () { ctx.setMonth(button.getAttribute('data-goto-month')); });
    });
    var chart = root.querySelector('#budgetTrend');
    if (!chart) return;
    var rows = budgetData(ctx).statementRows;
    var from = root.querySelector('#budgetFrom'), to = root.querySelector('#budgetTo');
    var reset = root.querySelector('#budgetRangeReset');
    var last = rows.length - 1, first = Math.max(0, last - 2);

    function renderRange() {
      var start = Math.min(from.selectedIndex, to.selectedIndex);
      var end = Math.max(from.selectedIndex, to.selectedIndex);
      from.selectedIndex = start;
      to.selectedIndex = end;
      reset.disabled = start === first && end === last;
      ctx.budgetChart(chart, rows.slice(start, end + 1));
    }

    function resetRange() {
      from.selectedIndex = first;
      to.selectedIndex = last;
      renderRange();
    }

    from.addEventListener('change', renderRange);
    to.addEventListener('change', renderRange);
    reset.addEventListener('click', resetRange);
    resetRange();
  };
})();
