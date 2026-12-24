/* Activity page: aggregate daily figures and monthly summaries.
   The snapshot contains no individual transaction rows or statement descriptions. */
(function () {
  'use strict';

  function monthDaily(ctx) {
    var month = ctx.month || '';
    return (ctx.daily || []).filter(function (row) {
      return !month || String(row.day || '').slice(0, 7) === month;
    });
  }

  function sortedDaily(rows, sort) {
    var list = rows.slice();
    list.sort(function (a, b) {
      var leftDay = String(a.day || ''), rightDay = String(b.day || '');
      if (sort === 'oldest') return leftDay.localeCompare(rightDay);
      if (sort === 'spend') return (b.spent_cents || 0) - (a.spent_cents || 0) || rightDay.localeCompare(leftDay);
      if (sort === 'count') return (b.count || 0) - (a.count || 0) || rightDay.localeCompare(leftDay);
      return rightDay.localeCompare(leftDay);
    });
    return list;
  }

  function filterDaily(rows, query, ctx) {
    var needle = String(query || '').trim().toLowerCase();
    if (!needle) return rows;
    return rows.filter(function (row) {
      var day = String(row.day || '');
      var haystack = day + ' ' + ctx.formatDay(day) + ' ' + day.slice(0, 7);
      return haystack.toLowerCase().indexOf(needle) >= 0;
    });
  }

  function dailyTableHtml(rows, ctx) {
    if (!rows.length) return ctx.empty('No daily spending matches this view.');
    var esc = ctx.esc, money = ctx.money, integer = ctx.integer, formatDay = ctx.formatDay;
    return '<table class="data-table">' +
      '<thead><tr><th>Day</th><th class="num">Spending</th><th class="num">Transactions</th><th class="num">Avg / txn</th></tr></thead>' +
      '<tbody>' + rows.map(function (row) {
        var count = Number(row.count || 0);
        var spent = Number(row.spent_cents || 0);
        var avg = count ? Math.round(spent / count) : 0;
        return '<tr>' +
          '<td>' + esc(formatDay(row.day)) + '</td>' +
          '<td class="num">' + esc(money(spent)) + '</td>' +
          '<td class="num">' + esc(integer(count)) + '</td>' +
          '<td class="num">' + (count ? esc(money(avg)) : '—') + '</td>' +
          '</tr>';
      }).join('') + '</tbody></table>';
  }

  function activityHtml(ctx) {
    var esc = ctx.esc, money = ctx.money, integer = ctx.integer, percent = ctx.percent;
    var overview = (ctx.monthData && ctx.monthData.overview) || {};
    var niches = (ctx.monthData && ctx.monthData.niche_categories) || [];
    var daily = monthDaily(ctx);
    var freq = ((ctx.monthData && ctx.monthData.merchant_frequency) || []).slice().sort(function (a, b) {
      return (b.transaction_count || 0) - (a.transaction_count || 0) || (b.total_cents || 0) - (a.total_cents || 0);
    });
    var spend = ((ctx.monthData && ctx.monthData.merchant_spend) || []).slice().sort(function (a, b) {
      return (b.total_cents || 0) - (a.total_cents || 0) || (b.transaction_count || 0) - (a.transaction_count || 0);
    });
    var shown = sortedDaily(daily, 'newest');
    var limit = 8;

    var summary = [
      ['Total spent', money(overview.total_spent_cents), 'Debits in ' + ctx.monthLabel(ctx.month)],
      ['Transactions', integer(overview.transaction_count), integer(overview.expense_transaction_count) + ' debits · ' + integer(overview.income_transaction_count) + ' credits'],
      ['Average transaction', money(overview.average_transaction_value_cents), 'Across counted transactions'],
      ['Highest expense', money(overview.highest_expense_cents), 'Largest single debit'],
      ['Lowest expense', money(overview.lowest_expense_cents), 'Smallest single debit'],
      ['Average daily spend', money(overview.average_daily_expenditure_cents), 'Mean across calendar days']
    ].map(function (card) {
      return '<div class="mini kpi">' +
        '<p class="surface-label">' + esc(card[0]) + '</p>' +
        '<p class="mini-number">' + esc(card[1]) + '</p>' +
        '<p class="surface-note">' + esc(card[2]) + '</p>' +
        '</div>';
    }).join('');

    var categoryRows = niches.length
      ? niches.map(function (row, i) {
          return '<tr' + (i >= limit ? ' data-extra="1" hidden' : '') + '>' +
            '<td>' + esc(row.name || '—') + '</td>' +
            '<td>' + esc(row.broad || '—') + '</td>' +
            '<td class="num">' + esc(money(row.total_cents)) + '</td>' +
            '<td class="num">' + esc(percent(row.pct_of_spending)) + '</td>' +
            '<td class="num">' + esc(integer(row.transaction_count)) + '</td>' +
            '</tr>';
        }).join('')
      : '<tr><td colspan="5">' + esc('No category totals for this month.') + '</td></tr>';

    return '<div class="page-heading">' +
        '<p class="eyebrow">Monthly activity</p>' +
        '<h1>Activity</h1>' +
        '<p class="page-subtitle">Aggregate daily figures. Individual transactions are withheld for privacy.</p>' +
      '</div>' +

      '<article class="surface notice">' +
        '<p class="surface-label">Privacy</p>' +
        '<p class="surface-note">This encrypted snapshot contains only aggregate figures. Individual transaction rows, statement descriptions and original bank text are deliberately omitted so statement details stay private.</p>' +
      '</article>' +

      '<div class="mini-grid">' + summary + '</div>' +

      '<article class="surface">' +
        '<div class="panel-head">' +
          '<div><p class="surface-label">Filter daily figures</p><h2>Refine activity</h2></div>' +
          '<span class="panel-meta">' + esc(ctx.monthLabel(ctx.month)) + '</span>' +
        '</div>' +
        '<div class="control-row">' +
          '<label class="field" style="flex:1 1 150px"><span>Search day</span>' +
            '<input id="activitySearch" type="search" placeholder="Day, date or month…" autocomplete="off">' +
          '</label>' +
          '<label class="field" style="flex:1 1 140px"><span>Sort by</span>' +
            '<select id="activitySort">' +
              '<option value="newest">Date newest</option>' +
              '<option value="oldest">Date oldest</option>' +
              '<option value="spend">Highest spend</option>' +
              '<option value="count">Most transactions</option>' +
            '</select>' +
          '</label>' +
        '</div>' +
        '<div class="control-row" style="margin-top:12px">' +
          '<p class="surface-note" id="activityCount" style="margin:0;flex:1">' +
            esc(integer(shown.length)) + ' of ' + esc(integer(daily.length)) + ' days shown' +
          '</p>' +
          '<button class="button button-quiet" id="activityClear" type="button">Clear filters</button>' +
        '</div>' +
      '</article>' +

      '<article class="surface">' +
        '<div class="panel-head">' +
          '<div><p class="surface-label">Statement ledger</p><h2>Daily spending</h2></div>' +
          '<span class="panel-meta">Daily totals only</span>' +
        '</div>' +
        '<div class="table-scroll" id="activityDailyTable">' + dailyTableHtml(shown, ctx) + '</div>' +
      '</article>' +

      '<article class="surface">' +
        '<div class="panel-head">' +
          '<div><p class="surface-label">Where the money went</p><h2>Category activity</h2></div>' +
          (niches.length > limit ? '<button class="button button-quiet" id="activityCategoryToggle" type="button" aria-expanded="false">Show all</button>' : '') +
        '</div>' +
        '<div class="table-scroll">' +
          '<table class="data-table">' +
            '<thead><tr><th>Niche</th><th>Broad</th><th class="num">Total</th><th class="num">Share</th><th class="num">Txns</th></tr></thead>' +
            '<tbody>' + categoryRows + '</tbody>' +
          '</table>' +
        '</div>' +
      '</article>' +

      '<article class="surface">' +
        '<div class="panel-head">' +
          '<div><p class="surface-label">Rankings</p><h2>Merchant activity</h2></div>' +
          '<span class="panel-meta">Aggregate only</span>' +
        '</div>' +
        '<div class="merchant-columns">' +
          '<div class="leader-block">' +
            '<p class="leader-label">Most visited</p>' +
            '<ol class="rank-list">' + ctx.rankList(freq, 'count') + '</ol>' +
          '</div>' +
          '<div class="leader-block">' +
            '<p class="leader-label">Highest expenditure</p>' +
            '<ol class="rank-list">' + ctx.rankList(spend, 'money') + '</ol>' +
          '</div>' +
        '</div>' +
      '</article>';
  }

  function mount(root, ctx) {
    var source = monthDaily(ctx);
    var search = root.querySelector('#activitySearch');
    var sort = root.querySelector('#activitySort');
    var clear = root.querySelector('#activityClear');
    var count = root.querySelector('#activityCount');
    var body = root.querySelector('#activityDailyTable');
    var toggle = root.querySelector('#activityCategoryToggle');

    function renderTable() {
      var filtered = sortedDaily(filterDaily(source, search.value, ctx), sort.value);
      body.innerHTML = dailyTableHtml(filtered, ctx);
      count.textContent = ctx.integer(filtered.length) + ' of ' + ctx.integer(source.length) + ' days shown';
    }

    search.addEventListener('input', renderTable);
    sort.addEventListener('change', renderTable);
    clear.addEventListener('click', function () {
      search.value = '';
      sort.value = 'newest';
      renderTable();
    });

    if (toggle) {
      toggle.addEventListener('click', function () {
        var expanded = toggle.getAttribute('aria-expanded') === 'true';
        root.querySelectorAll('[data-extra="1"]').forEach(function (row) { row.hidden = expanded; });
        toggle.setAttribute('aria-expanded', expanded ? 'false' : 'true');
        toggle.textContent = expanded ? 'Show all' : 'Show fewer';
      });
    }

    renderTable();
  }

  window.LedgerPages = window.LedgerPages || {};
  window.LedgerPageMount = window.LedgerPageMount || {};
  window.LedgerPages.activity = activityHtml;
  window.LedgerPageMount.activity = mount;
})();
