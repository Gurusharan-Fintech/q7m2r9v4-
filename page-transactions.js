/* Transactions page: aggregate daily, category and merchant figures for Fina.
   Individual transaction rows and statement descriptions are withheld for privacy. */
(function () {
  'use strict';

  var PAGE_SIZE = 15;
  var CATEGORY_LIMIT = 8;

  function rowsOf(value) {
    return Array.isArray(value) ? value : [];
  }

  function monthDaily(ctx) {
    var month = ctx.month || '';
    return rowsOf(ctx.daily).filter(function (row) {
      return !month || String(row.day || '').slice(0, 7) === month;
    });
  }

  function filterDaily(rows, filters, ctx) {
    var needle = String(filters.q || '').trim().toLowerCase();
    return rows.filter(function (row) {
      var day = String(row.day || '');
      if (filters.from && day < filters.from) return false;
      if (filters.to && day > filters.to) return false;
      if (needle) {
        var haystack = day + ' ' + ctx.formatDay(day) + ' ' + day.slice(0, 7);
        if (haystack.toLowerCase().indexOf(needle) < 0) return false;
      }
      return true;
    });
  }

  function newestFirst(rows) {
    return rows.slice().sort(function (a, b) {
      return String(b.day || '').localeCompare(String(a.day || ''));
    });
  }

  function matchName(text, query) {
    var needle = String(query || '').trim().toLowerCase();
    if (!needle) return true;
    return String(text || '').toLowerCase().indexOf(needle) >= 0;
  }

  function filterCategories(rows, filters) {
    return rows.filter(function (row) {
      if (filters.broad && String(row.broad || '') !== filters.broad) return false;
      if (filters.niche && String(row.name || '') !== filters.niche) return false;
      return matchName(String(row.name || '') + ' ' + String(row.broad || ''), filters.q);
    });
  }

  function dailyTableHtml(rows, ctx) {
    if (!rows.length) return ctx.empty('No daily spending matches these filters.');
    var esc = ctx.esc, money = ctx.money, integer = ctx.integer, formatDay = ctx.formatDay;
    return '<table class="data-table">' +
      '<thead><tr><th>Day</th><th class="num">Spending</th><th class="num">Transactions</th><th class="num">Avg / txn</th></tr></thead>' +
      '<tbody>' + rows.map(function (row) {
        var count = Number(row.count || 0);
        var spent = Number(row.spent_cents || 0);
        var avg = count ? Math.round(spent / count) : 0;
        return '<tr>' +
          '<td>' + esc(formatDay(row.day)) + '</td>' +
          '<td class="num number-debit">' + esc(money(spent)) + '</td>' +
          '<td class="num">' + esc(integer(count)) + '</td>' +
          '<td class="num">' + (count ? esc(money(avg)) : '—') + '</td>' +
          '</tr>';
      }).join('') + '</tbody></table>';
  }

  function paginationHtml(page, pages, ctx) {
    var esc = ctx.esc;
    return '<div class="control-row" style="justify-content:space-between">' +
      '<p class="surface-note" style="margin:0">' + esc('Page ' + (page + 1) + ' of ' + pages) + '</p>' +
      '<div class="control-row">' +
        '<button class="button button-quiet" type="button" data-page="prev"' + (page === 0 ? ' disabled' : '') + '>Previous</button>' +
        '<button class="button button-quiet" type="button" data-page="next"' + (page >= pages - 1 ? ' disabled' : '') + '>Next</button>' +
      '</div></div>';
  }

  function categoryRowsHtml(rows, ctx, expanded) {
    var esc = ctx.esc, money = ctx.money, integer = ctx.integer, percent = ctx.percent;
    if (!rows.length) return '<tr><td colspan="5">' + esc('No category totals match these filters.') + '</td></tr>';
    return rows.map(function (row, i) {
      return '<tr' + (!expanded && i >= CATEGORY_LIMIT ? ' data-extra="1" hidden' : '') + '>' +
        '<td>' + esc(row.name || '—') + '</td>' +
        '<td>' + esc(row.broad || '—') + '</td>' +
        '<td class="num">' + esc(money(row.total_cents)) + '</td>' +
        '<td class="num">' + esc(percent(row.pct_of_spending)) + '</td>' +
        '<td class="num">' + esc(integer(row.transaction_count)) + '</td>' +
        '</tr>';
    }).join('');
  }

  function incomeRowsHtml(rows, ctx) {
    var esc = ctx.esc, money = ctx.money, integer = ctx.integer;
    if (!rows.length) return '<tr><td colspan="3">' + esc('No income sources recorded for this month.') + '</td></tr>';
    return rows.map(function (row) {
      return '<tr>' +
        '<td>' + esc(row.source || '—') + '</td>' +
        '<td class="num number-credit">' + esc(money(row.total_cents)) + '</td>' +
        '<td class="num">' + esc(integer(row.transaction_count)) + '</td>' +
        '</tr>';
    }).join('');
  }

  function broadOptions(niches, broadCategories) {
    var names = [];
    rowsOf(broadCategories).forEach(function (row) {
      var name = String(row.name || '');
      if (name && names.indexOf(name) < 0) names.push(name);
    });
    niches.forEach(function (row) {
      var name = String(row.broad || '');
      if (name && names.indexOf(name) < 0) names.push(name);
    });
    return names;
  }

  function populateNicheSelect(select, niches, broad, previous, esc) {
    var names = [];
    niches.forEach(function (row) {
      if (broad && String(row.broad || '') !== broad) return;
      var name = String(row.name || '');
      if (name && names.indexOf(name) < 0) names.push(name);
    });
    select.innerHTML = '<option value="">All niches</option>' + names.map(function (name) {
      return '<option value="' + esc(name) + '">' + esc(name) + '</option>';
    }).join('');
    select.value = names.indexOf(previous) >= 0 ? previous : '';
  }

  function transactionsHtml(ctx) {
    var esc = ctx.esc, money = ctx.money, integer = ctx.integer;
    var overview = (ctx.monthData && ctx.monthData.overview) || {};
    var broadCategories = rowsOf(ctx.monthData && ctx.monthData.broad_categories);
    var niches = rowsOf(ctx.monthData && ctx.monthData.niche_categories);
    var income = rowsOf(ctx.monthData && ctx.monthData.income_by_source);
    var freq = rowsOf(ctx.monthData && ctx.monthData.merchant_frequency).slice().sort(function (a, b) {
      return (b.transaction_count || 0) - (a.transaction_count || 0) || (b.total_cents || 0) - (a.total_cents || 0);
    });
    var spend = rowsOf(ctx.monthData && ctx.monthData.merchant_spend).slice().sort(function (a, b) {
      return (b.total_cents || 0) - (a.total_cents || 0) || (b.transaction_count || 0) - (a.transaction_count || 0);
    });
    var daily = newestFirst(monthDaily(ctx));

    var summary = [
      ['Total spent', money(overview.total_spent_cents), 'Debits in ' + ctx.monthLabel(ctx.month)],
      ['Transactions', integer(overview.transaction_count), integer(overview.expense_transaction_count) + ' expenses · ' + integer(overview.income_transaction_count) + ' credits'],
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

    var broadOpts = broadOptions(niches, broadCategories).map(function (name) {
      return '<option value="' + esc(name) + '">' + esc(name) + '</option>';
    }).join('');
    var nicheOpts = niches.map(function (row) { return String(row.name || ''); }).filter(function (name, i, all) {
      return name && all.indexOf(name) === i;
    }).map(function (name) {
      return '<option value="' + esc(name) + '">' + esc(name) + '</option>';
    }).join('');

    var pages = Math.max(1, Math.ceil(daily.length / PAGE_SIZE));
    return '<div class="page-heading">' +
        '<p class="eyebrow">Statement figures</p>' +
        '<h1>Transactions</h1>' +
        '<p class="page-subtitle">Filter aggregate daily, category, merchant and income totals for ' +
          esc(ctx.monthLabel(ctx.month)) + '.</p>' +
      '</div>' +

      '<article class="surface">' +
        '<p class="surface-label">Privacy</p>' +
        '<p class="surface-note">This encrypted snapshot holds only aggregate figures. Individual transaction rows and statement descriptions are withheld so statement data stays private.</p>' +
      '</article>' +

      '<div class="mini-grid">' + summary + '</div>' +

      '<article class="surface">' +
        '<div class="panel-head">' +
          '<div><p class="surface-label">Filter figures</p><h2>Refine transactions</h2></div>' +
          '<span class="panel-meta">' + esc(ctx.monthLabel(ctx.month)) + '</span>' +
        '</div>' +
        '<div class="control-row">' +
          '<label class="field" style="flex:1 1 100%"><span>Search</span>' +
            '<input id="txnSearch" type="search" placeholder="Day, category or merchant…" autocomplete="off">' +
          '</label>' +
          '<label class="field" style="flex:1 1 140px"><span>Direction</span>' +
            '<select id="txnDirection">' +
              '<option value="">All directions</option>' +
              '<option value="expense">Expense</option>' +
              '<option value="refund">Refund</option>' +
              '<option value="card funding">Card funding</option>' +
            '</select>' +
          '</label>' +
          '<label class="field" style="flex:1 1 140px"><span>Broad category</span>' +
            '<select id="txnBroad"><option value="">All categories</option>' + broadOpts + '</select>' +
          '</label>' +
          '<label class="field" style="flex:1 1 140px"><span>Niche category</span>' +
            '<select id="txnNiche"><option value="">All niches</option>' + nicheOpts + '</select>' +
          '</label>' +
          '<label class="field" style="flex:1 1 140px"><span>From date</span>' +
            '<input id="txnFrom" type="date">' +
          '</label>' +
          '<label class="field" style="flex:1 1 140px"><span>To date</span>' +
            '<input id="txnTo" type="date">' +
          '</label>' +
        '</div>' +
        '<div class="control-row" style="margin-top:12px;justify-content:space-between">' +
          '<p class="surface-note" id="txnCount" style="margin:0;flex:1">' +
            esc(integer(daily.length)) + ' of ' + esc(integer(daily.length)) + ' days shown' +
          '</p>' +
          '<button class="button button-quiet" id="txnClear" type="button">Clear filters</button>' +
        '</div>' +
      '</article>' +

      '<article class="surface" id="txnDailySection">' +
        '<div class="panel-head">' +
          '<div><p class="surface-label">By calendar day</p><h2>Daily spending</h2></div>' +
          '<span class="panel-meta">Daily totals only</span>' +
        '</div>' +
        '<div class="table-scroll" id="txnDailyTable">' +
          dailyTableHtml(daily.slice(0, PAGE_SIZE), ctx) +
        '</div>' +
        '<div id="txnPagination" style="margin-top:10px">' + paginationHtml(0, pages, ctx) + '</div>' +
      '</article>' +

      '<article class="surface" id="txnCategorySection">' +
        '<div class="panel-head">' +
          '<div><p class="surface-label">Where the money went</p><h2>Category totals</h2></div>' +
          (niches.length > CATEGORY_LIMIT
            ? '<button class="button button-quiet" id="txnCategoryToggle" type="button" aria-expanded="false">Show all</button>'
            : '') +
        '</div>' +
        '<div class="table-scroll">' +
          '<table class="data-table">' +
            '<thead><tr><th>Niche</th><th>Broad</th><th class="num">Total</th><th class="num">Share</th><th class="num">Transactions</th></tr></thead>' +
            '<tbody id="txnCategoryBody">' + categoryRowsHtml(niches, ctx, false) + '</tbody>' +
          '</table>' +
        '</div>' +
      '</article>' +

      '<article class="surface" id="txnMerchantSection">' +
        '<div class="panel-head">' +
          '<div><p class="surface-label">Aggregate rankings</p><h2>Merchant rankings</h2></div>' +
          '<span class="panel-meta">Names and totals only</span>' +
        '</div>' +
        '<div class="merchant-columns">' +
          '<div class="leader-block">' +
            '<p class="leader-label">Most visited</p>' +
            '<ol class="rank-list" id="txnMerchantFreq">' + ctx.rankList(freq, 'count', 8) + '</ol>' +
          '</div>' +
          '<div class="leader-block">' +
            '<p class="leader-label">Highest expenditure</p>' +
            '<ol class="rank-list" id="txnMerchantSpend">' + ctx.rankList(spend, 'money', 8) + '</ol>' +
          '</div>' +
        '</div>' +
      '</article>' +

      '<article class="surface" id="txnIncomeSection">' +
        '<div class="panel-head">' +
          '<div><p class="surface-label">Credits received</p><h2>Income by source</h2></div>' +
          '<span class="panel-meta">' + esc(money(overview.total_income_cents)) + ' total</span>' +
        '</div>' +
        '<div class="table-scroll">' +
          '<table class="data-table">' +
            '<thead><tr><th>Source</th><th class="num">Total</th><th class="num">Transactions</th></tr></thead>' +
            '<tbody id="txnIncomeBody">' + incomeRowsHtml(income, ctx) + '</tbody>' +
          '</table>' +
        '</div>' +
      '</article>' +

      '<article class="surface" id="txnFundingSection">' +
        '<div class="panel-head">' +
          '<div><p class="surface-label">Card top-ups</p><h2>Card funding</h2></div>' +
          '<span class="panel-meta">Transfers, not spending</span>' +
        '</div>' +
        '<div class="mini-grid">' +
          '<div class="mini kpi">' +
            '<p class="surface-label">Total funded</p>' +
            '<p class="mini-number number-credit">' + esc(money(overview.funding_cents)) + '</p>' +
            '<p class="surface-note">Card funding for ' + esc(ctx.monthLabel(ctx.month)) + '</p>' +
          '</div>' +
          '<div class="mini kpi">' +
            '<p class="surface-label">Funding entries</p>' +
            '<p class="mini-number">' + esc(integer(overview.transfer_count)) + '</p>' +
            '<p class="surface-note">Counted transfers</p>' +
          '</div>' +
        '</div>' +
      '</article>';
  }

  function mount(root, ctx) {
    var search = root.querySelector('#txnSearch');
    var direction = root.querySelector('#txnDirection');
    var broad = root.querySelector('#txnBroad');
    var niche = root.querySelector('#txnNiche');
    var from = root.querySelector('#txnFrom');
    var to = root.querySelector('#txnTo');
    var clear = root.querySelector('#txnClear');
    var countNode = root.querySelector('#txnCount');
    var dailyTable = root.querySelector('#txnDailyTable');
    var pagination = root.querySelector('#txnPagination');
    var categoryBody = root.querySelector('#txnCategoryBody');
    var categoryToggle = root.querySelector('#txnCategoryToggle');
    var freqList = root.querySelector('#txnMerchantFreq');
    var spendList = root.querySelector('#txnMerchantSpend');
    var incomeBody = root.querySelector('#txnIncomeBody');
    var sections = {
      daily: root.querySelector('#txnDailySection'),
      category: root.querySelector('#txnCategorySection'),
      merchant: root.querySelector('#txnMerchantSection'),
      income: root.querySelector('#txnIncomeSection'),
      funding: root.querySelector('#txnFundingSection')
    };

    var sourceDaily = monthDaily(ctx);
    var niches = rowsOf(ctx.monthData && ctx.monthData.niche_categories);
    var income = rowsOf(ctx.monthData && ctx.monthData.income_by_source);
    var freq = rowsOf(ctx.monthData && ctx.monthData.merchant_frequency).slice().sort(function (a, b) {
      return (b.transaction_count || 0) - (a.transaction_count || 0) || (b.total_cents || 0) - (a.total_cents || 0);
    });
    var spend = rowsOf(ctx.monthData && ctx.monthData.merchant_spend).slice().sort(function (a, b) {
      return (b.total_cents || 0) - (a.total_cents || 0) || (b.transaction_count || 0) - (a.transaction_count || 0);
    });
    var page = 0;
    var expanded = false;

    function filters() {
      return {
        q: search.value,
        direction: direction.value,
        broad: broad.value,
        niche: niche.value,
        from: from.value,
        to: to.value
      };
    }

    function apply() {
      var f = filters();
      var dailyFiltered = newestFirst(filterDaily(sourceDaily, f, ctx));
      var pages = Math.max(1, Math.ceil(dailyFiltered.length / PAGE_SIZE));
      if (page >= pages) page = pages - 1;
      var visible = dailyFiltered.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);

      dailyTable.innerHTML = dailyTableHtml(visible, ctx);
      pagination.innerHTML = paginationHtml(page, pages, ctx);

      var catFiltered = filterCategories(niches, f);
      categoryBody.innerHTML = categoryRowsHtml(catFiltered, ctx, expanded);
      if (categoryToggle) {
        var canExpand = catFiltered.length > CATEGORY_LIMIT;
        categoryToggle.hidden = !canExpand;
        categoryToggle.setAttribute('aria-expanded', expanded ? 'true' : 'false');
        categoryToggle.textContent = expanded ? 'Show fewer' : 'Show all';
      }

      freqList.innerHTML = ctx.rankList(freq.filter(function (row) {
        return matchName(row.merchant, f.q);
      }), 'count', 8);
      spendList.innerHTML = ctx.rankList(spend.filter(function (row) {
        return matchName(row.merchant, f.q);
      }), 'money', 8);

      incomeBody.innerHTML = incomeRowsHtml(income.filter(function (row) {
        return matchName(row.source, f.q);
      }), ctx);

      var mode = f.direction;
      sections.daily.hidden = mode === 'refund' || mode === 'card funding';
      sections.category.hidden = mode === 'refund' || mode === 'card funding';
      sections.merchant.hidden = mode !== '';
      sections.income.hidden = mode === 'expense' || mode === 'card funding';
      sections.funding.hidden = mode !== 'card funding';

      countNode.textContent = ctx.integer(dailyFiltered.length) + ' of ' + ctx.integer(sourceDaily.length) +
        ' days · ' + ctx.integer(catFiltered.length) + ' of ' + ctx.integer(niches.length) +
        ' categories shown';
    }

    broad.addEventListener('change', function () {
      populateNicheSelect(niche, niches, broad.value, niche.value, ctx.esc);
      page = 0;
      apply();
    });
    [search, direction, niche, from, to].forEach(function (input) {
      input.addEventListener(input.tagName === 'SELECT' ? 'change' : 'input', function () {
        page = 0;
        apply();
      });
    });
    clear.addEventListener('click', function () {
      search.value = '';
      direction.value = '';
      broad.value = '';
      populateNicheSelect(niche, niches, '', '', ctx.esc);
      from.value = '';
      to.value = '';
      page = 0;
      apply();
    });
    pagination.addEventListener('click', function (event) {
      var button = event.target.closest('button[data-page]');
      if (!button || button.disabled) return;
      var pages = Math.max(1, Math.ceil(newestFirst(filterDaily(sourceDaily, filters(), ctx)).length / PAGE_SIZE));
      if (button.getAttribute('data-page') === 'prev') page = Math.max(0, page - 1);
      else page = Math.min(pages - 1, page + 1);
      apply();
      var top = dailyTable.getBoundingClientRect().top + window.scrollY - 80;
      window.scrollTo({ top: top, behavior: 'auto' });
    });
    if (categoryToggle) {
      categoryToggle.addEventListener('click', function () {
        expanded = !expanded;
        apply();
      });
    }

    populateNicheSelect(niche, niches, broad.value, niche.value, ctx.esc);
    apply();
  }

  window.FinaPages = window.FinaPages || {};
  window.FinaPageMount = window.FinaPageMount || {};
  window.FinaPages.transactions = transactionsHtml;
  window.FinaPageMount.transactions = mount;
})();
