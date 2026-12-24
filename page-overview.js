/* Overview page for the Ledger mobile encrypted stats viewer.
   All figures come from ctx; nothing is fetched or hard-coded. */
(function () {
  'use strict';

  function num(value) {
    var n = Number(value);
    return isFinite(n) ? n : 0;
  }

  function firstNumeric(obj) {
    for (var i = 1; i < arguments.length; i++) {
      var key = arguments[i];
      if (obj[key] !== undefined && obj[key] !== null && obj[key] !== '') return obj[key];
    }
    return null;
  }

  function leader(value, rows, amountKey) {
    var name = '';
    var cents = null;
    var pct = null;
    if (typeof value === 'string') {
      name = value;
      for (var i = 0; i < rows.length; i++) {
        if (rows[i] && rows[i].name === value) {
          cents = rows[i][amountKey];
          pct = rows[i].pct_of_spending;
          break;
        }
      }
    } else if (value && typeof value === 'object') {
      name = value.name || value.broad || value.category || '';
      cents = firstNumeric(value, 'total_cents', 'actual_cents', 'spent_cents');
      pct = value.pct_of_spending;
    }
    if (!name && rows.length && rows[0]) {
      name = rows[0].name || '';
      cents = rows[0][amountKey];
      pct = rows[0].pct_of_spending;
    }
    return {
      name: name || '—',
      cents: cents === null || cents === undefined ? null : num(cents),
      pct: pct === null || pct === undefined ? null : num(pct)
    };
  }

  function leaderNote(ctx, item) {
    if (item.cents === null) return 'Amount not included in this summary';
    var text = ctx.money(item.cents);
    if (item.pct !== null) text += ' · ' + ctx.percent(item.pct) + ' of spend';
    return text;
  }

  function broadBars(ctx, rows) {
    if (!rows || !rows.length) return ctx.empty('No data for this month.');
    return ctx.barList(rows.map(function (row) {
      var actual = num(row.actual_cents);
      var budget = num(row.budget_cents);
      var util = row.utilisation_pct !== undefined && row.utilisation_pct !== null
        ? num(row.utilisation_pct)
        : (budget > 0 ? actual / budget * 100 : null);
      var parts = ['Budget ' + ctx.money(budget), 'Actual ' + ctx.money(actual)];
      if (util !== null) parts.push(ctx.percent(util) + ' of budget');
      if (row.pct_of_spending !== undefined && row.pct_of_spending !== null) {
        parts.push(ctx.percent(row.pct_of_spending) + ' of spending');
      }
      if (row.transaction_count !== undefined && row.transaction_count !== null) {
        parts.push(ctx.integer(row.transaction_count) + ' transactions');
      }
      return {
        label: row.name || 'Uncategorised',
        value: actual,
        over: budget > 0 && actual > budget,
        accent: row.name === 'Octopus Card',
        meta: parts.join(' · ')
      };
    }));
  }

  window.LedgerPages = window.LedgerPages || {};
  window.LedgerPageMount = window.LedgerPageMount || {};

  window.LedgerPages.overview = function (ctx) {
    var esc = ctx.esc;
    var md = ctx.monthData || {};
    var ov = md.overview || {};
    var broad = Array.isArray(md.broad_categories) ? md.broad_categories : [];
    var niche = Array.isArray(md.niche_categories) ? md.niche_categories : [];
    var freq = Array.isArray(md.merchant_frequency) ? md.merchant_frequency : [];
    var spend = Array.isArray(md.merchant_spend) ? md.merchant_spend : [];
    var incomeSources = Array.isArray(md.income_by_source) ? md.income_by_source : [];

    var spent = num(ov.total_spent_cents);
    var budget = num(ov.total_budget_cents);
    var income = num(ov.total_income_cents);
    var remaining = ov.remaining_budget_cents !== undefined && ov.remaining_budget_cents !== null
      ? num(ov.remaining_budget_cents)
      : budget - spent;
    var net = ov.net_cash_flow_cents !== undefined && ov.net_cash_flow_cents !== null
      ? num(ov.net_cash_flow_cents)
      : income - spent;
    var util = ov.budget_utilisation_pct !== undefined && ov.budget_utilisation_pct !== null
      ? num(ov.budget_utilisation_pct)
      : (budget > 0 ? spent / budget * 100 : 0);
    var clamped = Math.max(0, Math.min(100, util));
    var topBroad = leader(md.top_broad_category, broad, 'actual_cents');
    var topNiche = leader(md.top_niche_category, niche, 'total_cents');
    var funding = ov.funding_cents !== undefined && ov.funding_cents !== null ? num(ov.funding_cents) : 0;
    var octopus = null;
    for (var b = 0; b < broad.length; b++) {
      if (broad[b] && broad[b].name === 'Octopus Card') { octopus = broad[b]; break; }
    }

    var heroTop = topBroad.name === '—'
      ? 'Highest category: not classified yet'
      : 'Highest category: ' + esc(topBroad.name) +
        (topBroad.pct !== null ? ' · ' + esc(ctx.percent(topBroad.pct)) + ' of spending' : '');
    var heroBudgetNote;
    if (budget > 0) {
      heroBudgetNote = remaining < 0
        ? 'Over budget by ' + esc(ctx.money(Math.abs(remaining))) + ' · ' + esc(ctx.percent(util)) + ' of budget used'
        : 'Under budget by ' + esc(ctx.money(remaining)) + ' · ' + esc(ctx.percent(util)) + ' of budget used';
    } else {
      heroBudgetNote = 'No monthly budget configured';
    }

    var incomeTotal = incomeSources.reduce(function (sum, row) { return sum + num(row.total_cents); }, 0);
    var incomeBars = incomeSources.map(function (row) {
      var cents = num(row.total_cents);
      var parts = [];
      if (row.transaction_count !== undefined && row.transaction_count !== null) {
        parts.push(ctx.integer(row.transaction_count) + ' transaction' + (num(row.transaction_count) === 1 ? '' : 's'));
      }
      if (incomeTotal > 0) parts.push(ctx.percent(cents / incomeTotal * 100) + ' of income');
      return { label: row.source || 'Unknown source', value: cents, meta: parts.join(' · ') };
    });

    return '' +
      '<div class="page-heading">' +
        '<p class="eyebrow">Monthly retrospective</p>' +
        '<h1>Overview</h1>' +
        '<p class="page-subtitle">' + esc(ctx.monthLabel(ctx.month)) +
          ' · Aggregate monthly figures from completed statements. No individual transactions are shown.</p>' +
      '</div>' +
      '<div class="overview-grid">' +

        '<article class="surface metric-hero surface-dark">' +
          '<p class="surface-label">Total spent</p>' +
          '<p class="hero-number">' + esc(ctx.money(spent)) + '</p>' +
          '<p class="surface-note">' + esc(ctx.integer(ov.expense_transaction_count)) +
            ' debit transactions · Refunds received: ' + esc(ctx.money(income)) + '</p>' +
          '<p class="hero-foot">' + heroTop + '</p>' +
          '<progress class="hero-rule" max="100" value="' + clamped +
            '" aria-label="Budget utilisation"></progress>' +
          '<p class="hero-foot">' + heroBudgetNote + '</p>' +
        '</article>' +

        '<div class="mini-grid">' +
          '<article class="surface mini">' +
            '<p class="surface-label">Remaining budget</p>' +
            '<p class="mini-number number ' + (remaining < 0 ? 'number-debit' : 'number-credit') + '">' +
              esc(ctx.signedMoney(remaining)) + '</p>' +
            '<p class="surface-note">Variance (budget minus actual spend) · Budget ' + esc(ctx.money(budget)) +
              (remaining < 0 ? ' · overspend' : ' · available') + '</p>' +
          '</article>' +
          '<article class="surface mini">' +
            '<p class="surface-label">Income / refunds</p>' +
            '<p class="mini-number number number-credit">' + esc(ctx.money(income)) + '</p>' +
            '<p class="surface-note">' + esc(ctx.integer(ov.income_transaction_count)) + ' credit transactions</p>' +
          '</article>' +
          '<article class="surface mini">' +
            '<p class="surface-label">Net cash flow</p>' +
            '<p class="mini-number number ' + (net < 0 ? 'number-debit' : 'number-credit') + '">' +
              esc(ctx.signedMoney(net)) + '</p>' +
            '<p class="surface-note">Income minus actual spending</p>' +
          '</article>' +
          '<article class="surface mini">' +
            '<p class="surface-label">Budget utilised</p>' +
            '<p class="mini-number number">' + esc(ctx.percent(util)) + '</p>' +
            '<progress class="bar-track ' + (util > 100 ? 'over' : 'accent') + '" max="100" value="' +
              clamped + '" aria-label="Budget utilised"></progress>' +
            '<p class="surface-note">' + esc(ctx.money(spent)) + ' of ' + esc(ctx.money(budget)) + '</p>' +
          '</article>' +
          '<article class="surface mini">' +
            '<p class="surface-label">Card funding</p>' +
            '<p class="mini-number number number-credit">' + esc(ctx.money(funding)) + '</p>' +
            '<p class="surface-note">Card loads</p>' +
          '</article>' +
          '<article class="surface mini">' +
            '<p class="surface-label">Octopus Card</p>' +
            '<p class="mini-number number">' + esc(ctx.money(octopus ? octopus.actual_cents : 0)) + '</p>' +
            '<p class="surface-note">' +
              (octopus
                ? esc(ctx.integer(octopus.transaction_count)) + ' Octopus Card load' + (num(octopus.transaction_count) === 1 ? '' : 's')
                : 'No Octopus Card loads') +
            '</p>' +
          '</article>' +
        '</div>' +

        '<article class="surface">' +
          '<div class="panel-head">' +
            '<div><p class="surface-label">Daily spending</p><h2>Spending Trend</h2></div>' +
            '<span class="panel-meta" id="dailyMeta"></span>' +
          '</div>' +
          '<div class="chart-line" id="dailyTrend"></div>' +
        '</article>' +

        '<article class="surface breakdown-panel">' +
          '<div class="panel-head">' +
            '<div><p class="surface-label">Broad category breakdown</p><h2>Where it went</h2></div>' +
          '</div>' +
          broadBars(ctx, broad) +
        '</article>' +

        '<article class="surface leaders-panel">' +
          '<div class="panel-head">' +
            '<div><p class="surface-label">Spending leaders</p><h2>Highest categories</h2></div>' +
          '</div>' +
          '<div class="leader-grid">' +
            '<div class="leader-block">' +
              '<p class="leader-label">Broad category</p>' +
              '<p class="leader-value">' + esc(topBroad.name) + '</p>' +
              '<p class="surface-note">' + esc(leaderNote(ctx, topBroad)) + '</p>' +
            '</div>' +
            '<div class="leader-block">' +
              '<p class="leader-label">Niche category</p>' +
              '<p class="leader-value">' + esc(topNiche.name) + '</p>' +
              '<p class="surface-note">' + esc(leaderNote(ctx, topNiche)) + '</p>' +
            '</div>' +
          '</div>' +
        '</article>' +

        '<article class="surface merchant-panel">' +
          '<div class="panel-head">' +
            '<div><p class="surface-label">Merchant view</p><h2>Most visited and highest spend</h2></div>' +
          '</div>' +
          '<div class="merchant-columns">' +
            '<div>' +
              '<p class="leader-label">Most frequently visited</p>' +
              '<ol class="rank-list" id="frequentMerchants">' + ctx.rankList(freq, 'count', 8) + '</ol>' +
              (freq.length > 8
                ? '<button type="button" class="button button-quiet" style="margin-top:12px" data-merchant-expand="frequency" aria-expanded="false">Show all</button>'
                : '') +
            '</div>' +
            '<div>' +
              '<p class="leader-label">Highest merchant spend</p>' +
              '<ol class="rank-list" id="spendMerchants">' + ctx.rankList(spend, 'spend', 8) + '</ol>' +
              (spend.length > 8
                ? '<button type="button" class="button button-quiet" style="margin-top:12px" data-merchant-expand="spend" aria-expanded="false">Show all</button>'
                : '') +
            '</div>' +
          '</div>' +
        '</article>' +

        '<article class="surface">' +
          '<div class="panel-head">' +
            '<div><p class="surface-label">Monthly comparison</p>' +
              '<h2>Monthly expenditure, card funding and refunds</h2></div>' +
          '</div>' +
          '<div class="chart-line" id="overviewMonthlyChart"></div>' +
        '</article>' +

        '<article class="surface">' +
          '<div class="panel-head">' +
            '<div><p class="surface-label">Month in numbers</p><h2>Averages and extremes</h2></div>' +
          '</div>' +
          '<div class="mini-grid stat-grid">' +
            '<div class="kpi">' +
              '<p class="surface-label">Average daily spend</p>' +
              '<p class="mini-number number">' + esc(ctx.money(ov.average_daily_expenditure_cents)) + '</p>' +
            '</div>' +
            '<div class="kpi">' +
              '<p class="surface-label">Average transaction value</p>' +
              '<p class="mini-number number">' + esc(ctx.money(ov.average_transaction_value_cents)) + '</p>' +
            '</div>' +
            '<div class="kpi">' +
              '<p class="surface-label">Transaction count</p>' +
              '<p class="mini-number number">' + esc(ctx.integer(ov.transaction_count)) + '</p>' +
            '</div>' +
            '<div class="kpi">' +
              '<p class="surface-label">Highest expense</p>' +
              '<p class="mini-number number">' + esc(ctx.money(ov.highest_expense_cents)) + '</p>' +
            '</div>' +
            '<div class="kpi">' +
              '<p class="surface-label">Lowest expense</p>' +
              '<p class="mini-number number">' + esc(ctx.money(ov.lowest_expense_cents)) + '</p>' +
            '</div>' +
          '</div>' +
        '</article>' +

        '<article class="surface">' +
          '<div class="panel-head">' +
            '<div><p class="surface-label">Credits received</p><h2>Income by source</h2></div>' +
          '</div>' +
          ctx.barList(incomeBars, { empty: 'No income recorded for this month.' }) +
        '</article>' +

      '</div>';
  };

  window.LedgerPageMount.overview = function (root, ctx) {
    ctx.dailyChart(root.querySelector('#dailyTrend'), root.querySelector('#dailyMeta'), ctx.daily, ctx.month);
    ctx.groupedChart(root.querySelector('#overviewMonthlyChart'), ctx.trend, 'Refunds', ctx.month);

    var md = ctx.monthData || {};
    var sources = {
      frequency: { rows: md.merchant_frequency || [], type: 'count', node: root.querySelector('#frequentMerchants') },
      spend: { rows: md.merchant_spend || [], type: 'spend', node: root.querySelector('#spendMerchants') }
    };
    root.querySelectorAll('[data-merchant-expand]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var key = btn.getAttribute('data-merchant-expand');
        var source = sources[key];
        if (!source || !source.node) return;
        var expanded = btn.getAttribute('aria-expanded') !== 'true';
        btn.setAttribute('aria-expanded', String(expanded));
        btn.textContent = expanded ? 'Show less' : 'Show all';
        source.node.innerHTML = ctx.rankList(source.rows, source.type, expanded ? source.rows.length : 8);
      });
    });
  };
})();
