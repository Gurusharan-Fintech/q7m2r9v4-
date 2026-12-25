/* Overview page for the Fina mobile encrypted stats viewer.
   All figures come from the decrypted aggregate snapshot. */
(function () {
  'use strict';

  function rankItems(ctx, rows, type) {
    if (!rows.length) return '<li class="rank-empty">No merchants recorded.</li>';
    return rows.slice(0, 8).map(function (row, index) {
      var merchant = ctx.esc(row.merchant);
      return '<li><span class="rank-index">' + (index + 1) + '</span>' +
        '<span class="rank-name" title="' + merchant + '">' + merchant + '</span>' +
        '<span class="rank-amount">' + ctx.esc(type === 'count'
          ? ctx.integer(row.transaction_count) + 'x' : ctx.money(row.total_cents)) + '</span></li>';
    }).join('');
  }

  window.FinaPages = window.FinaPages || {};
  window.FinaPageMount = window.FinaPageMount || {};

  window.FinaPages.overview = function (ctx) {
    var esc = ctx.esc;
    var md = ctx.monthData || {};
    var ov = md.overview || {};
    var broad = (md.broad_categories || []).filter(function (row) { return Number(row.actual_cents) > 0; });
    var topBroad = broad[0];
    var topNiche = (md.niche_categories || []).find(function (row) { return Number(row.total_cents) > 0; });
    var octopus = broad.find(function (row) { return row.name === 'Octopus Card'; });
    var octopusCount = octopus ? Number(octopus.transaction_count) || 0 : 0;
    var budget = Number(ov.total_budget_cents) || 0;
    var spent = Number(ov.total_spent_cents) || 0;
    var variance = budget - spent;
    var all = ctx.month === 'all';
    var month = ctx.monthLabel(ctx.month);
    var budgetNote = all
      ? (budget > 0 ? 'Total across all statement months' : 'No budget set for statement months')
      : (budget > 0 ? 'Budget for ' : 'No budget set for ') + month;
    var varianceNote = variance < 0 ? 'Overspend against budget'
      : variance > 0 ? 'Underspend against budget' : 'Exactly on budget';

    return '' +
      '<div class="page-heading">' +
        '<p class="eyebrow">Monthly retrospective</p>' +
        '<h1>Overview</h1>' +
        '<p class="page-subtitle">' + esc(month) + '. Statement-based snapshot. No live balance is shown.</p>' +
      '</div>' +
      '<div class="overview-grid">' +

        '<article class="surface surface-dark metric-hero">' +
          '<p class="surface-label">Actual expenditure</p>' +
          '<p class="hero-number">' + esc(ctx.money(spent)) + '</p>' +
          '<p class="surface-note">' + esc(ctx.integer(ov.expense_transaction_count)) +
            ' debit transactions across completed statements</p>' +
          '<p class="surface-note">Refunds received: ' + esc(ctx.money(ov.total_income_cents)) + '</p>' +
          '<progress class="hero-rule" max="100" value="' + (topBroad ? Math.round(topBroad.pct_of_spending || 0) : 0) +
            '" aria-label="Top category share of spending"></progress>' +
          '<p class="hero-foot">Highest category: ' + (topBroad ? esc(topBroad.name) : 'not classified yet') + '</p>' +
        '</article>' +

        '<div class="mini-grid">' +
          '<article class="surface mini">' +
            '<p class="surface-label">Monthly budget</p>' +
            '<p class="mini-number number">' + esc(ctx.money(budget)) + '</p>' +
            '<p class="surface-note">' + esc(budgetNote) + '</p>' +
          '</article>' +
          '<article class="surface mini">' +
            '<p class="surface-label">Budget surplus / deficit</p>' +
            '<p class="mini-number number' + (variance < 0 ? ' number-debit' : variance > 0 ? ' number-credit' : '') + '">' +
              esc(variance > 0 ? '+' + ctx.money(variance) : ctx.signedMoney(variance)) + '</p>' +
            '<p class="surface-note">' + varianceNote + '</p>' +
          '</article>' +
          '<article class="surface mini">' +
            '<p class="surface-label">Card funding</p>' +
            '<p class="mini-number number number-credit">' + esc(ctx.money(ov.funding_cents)) + '</p>' +
            '<p class="surface-note">' + esc(month) + ' card loads</p>' +
          '</article>' +
          '<article class="surface mini">' +
            '<p class="surface-label">Octopus spending</p>' +
            '<p class="mini-number number number-debit">' + esc(ctx.money(octopus ? octopus.actual_cents : 0)) + '</p>' +
            '<p class="surface-note">' + esc(ctx.integer(octopusCount)) +
              ' Octopus Card load' + (octopusCount === 1 ? '' : 's') + '</p>' +
          '</article>' +
        '</div>' +

        '<article class="surface breakdown-panel">' +
          '<div class="panel-head">' +
            '<div><p class="surface-label">Broad category breakdown</p><h2>Where it went</h2></div>' +
          '</div>' +
          ctx.barList(broad.map(function (row) {
            return { label: row.name, value: row.actual_cents, accent: row.name === 'Octopus Card' };
          })) +
        '</article>' +

        '<article class="surface recent-panel">' +
          '<div class="panel-head">' +
            '<div><p class="surface-label">Daily spending</p><h2>Spending Trend</h2>' +
            (all && ctx.months.length ? '<p class="surface-note">Chart uses up to the latest 3 statement months.</p>' : '') + '</div>' +
            '<span class="panel-meta" id="dailyMeta"></span>' +
          '</div>' +
          '<div class="chart-line" id="dailyTrend"></div>' +
        '</article>' +

        '<article class="surface leaders-panel">' +
          '<div class="panel-head">' +
            '<div><p class="surface-label">Spending leaders</p><h2>Highest categories</h2></div>' +
          '</div>' +
          '<div class="leader-grid">' +
            '<div class="leader-block">' +
              '<p class="leader-label">Broad category</p>' +
              '<p class="leader-value">' + (topBroad ? esc(topBroad.name) : '—') + '</p>' +
              '<p class="surface-note">' + (topBroad
                ? esc(ctx.money(topBroad.actual_cents) + ' · ' + ctx.percent(topBroad.pct_of_spending) + ' of spend') : '—') + '</p>' +
            '</div>' +
            '<div class="leader-block">' +
              '<p class="leader-label">Niche category</p>' +
              '<p class="leader-value">' + (topNiche ? esc(topNiche.name) : '—') + '</p>' +
              '<p class="surface-note">' + (topNiche
                ? esc(ctx.money(topNiche.total_cents) + ' · ' + ctx.percent(topNiche.pct_of_spending) + ' of spend') : '—') + '</p>' +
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
              '<ol class="rank-list" id="frequentMerchants">' + rankItems(ctx, md.merchant_frequency || [], 'count') + '</ol>' +
            '</div>' +
            '<div>' +
              '<p class="leader-label">Highest expenditure</p>' +
              '<ol class="rank-list" id="spendMerchants">' + rankItems(ctx, md.merchant_spend || [], 'money') + '</ol>' +
            '</div>' +
          '</div>' +
        '</article>' +
      '</div>';
  };

  window.FinaPageMount.overview = function (root, ctx) {
    ctx.dailyChart(root.querySelector('#dailyTrend'), root.querySelector('#dailyMeta'), ctx.daily,
      ctx.month === 'all' ? null : ctx.month);
  };
})();
