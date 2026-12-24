/* Budgets page for the Fina mobile viewer: read-only plan versus actual. */
(function () {
  'use strict';

  function asNumber(value) {
    var n = Number(value);
    return isFinite(n) ? n : 0;
  }

  function entryTotal(entry) {
    return entry && asNumber(entry.total) > 0 ? asNumber(entry.total) : 0;
  }

  function hasContent(entry) {
    if (!entry || typeof entry !== 'object') return false;
    return asNumber(entry.total) > 0 || Boolean(entry.enabled) ||
      Boolean(entry.categories && Object.keys(entry.categories).length);
  }

  function planOf(ctx) {
    var plan = ctx.budgetPlan || {};
    return {
      default: plan.default && typeof plan.default === 'object' ? plan.default : null,
      months: plan.months && typeof plan.months === 'object' ? plan.months : {}
    };
  }

  function trendMap(ctx) {
    var map = {};
    (ctx.trend || []).forEach(function (row) {
      if (row && row.month) map[row.month] = row;
    });
    return map;
  }

  /* Effective budget total: month override, then default plan, then statement budget. */
  function effectiveBudget(ctx, month, plan, trend) {
    var override = plan.months[month];
    var base = override || plan.default;
    var total = entryTotal(base);
    if (total > 0) {
      return { total: total, source: override ? 'Own budget' : 'Constant', entry: base, override: Boolean(override) };
    }
    var row = trend[month];
    if (row && asNumber(row.budget_cents) > 0) {
      return { total: asNumber(row.budget_cents), source: 'Statement', entry: null, override: false };
    }
    return { total: 0, source: '', entry: null, override: false };
  }

  function spentFor(ctx, month, trend) {
    if (ctx.month === month && ctx.monthData && ctx.monthData.overview) {
      return asNumber(ctx.monthData.overview.total_spent_cents);
    }
    return trend[month] ? asNumber(trend[month].spent_cents) : 0;
  }

  function shortMoney(ctx, cents) {
    return ctx.money(cents).replace(/^HKD\s*/, '');
  }

  function monthOptions(ctx, months) {
    return months.map(function (m) {
      return '<option value="' + ctx.esc(m) + '">' + ctx.esc(ctx.monthLabel(m)) + '</option>';
    }).join('');
  }

  /* Compact hero: four small .mini tiles (2 per row) instead of tall stacked cards. */
  function heroCard(ctx, label, budget, spent, source, months) {
    var esc = ctx.esc, money = ctx.money, percent = ctx.percent;
    var idx = months.indexOf(ctx.month);
    var prev = idx > 0 ? months[idx - 1] : null;
    var next = idx >= 0 && idx < months.length - 1 ? months[idx + 1] : null;
    var nav = '';
    if (prev) {
      nav += '<button type="button" class="button button-quiet" data-goto-month="' + esc(prev) + '">' +
        '&#8249; ' + esc(ctx.monthLabel(prev)) + '</button>';
    }
    if (next) {
      nav += '<button type="button" class="button button-quiet" data-goto-month="' + esc(next) + '">' +
        esc(ctx.monthLabel(next)) + ' &#8250;</button>';
    }

    var tagStyle = 'color:var(--bone);border-color:color-mix(in srgb, var(--bone) 45%, transparent)';
    var status, note, remaining = budget - spent, ratio = 0;
    if (budget <= 0) {
      status = 'No budget set';
      note = 'No budget is set for ' + esc(label) + '. Actual spending is reported below; no budget has been assumed.';
    } else {
      ratio = spent / budget * 100;
      if (remaining < 0) {
        status = 'Over budget';
        tagStyle = 'color:#FFB3B8;border-color:#FFB3B8';
        note = esc(money(Math.abs(remaining))) + ' over the ' + esc(money(budget)) + ' budget for ' + esc(label) + '.';
      } else if (remaining === 0) {
        status = 'On budget';
        tagStyle = 'color:var(--blue);border-color:var(--blue)';
        note = 'Spending matches the ' + esc(money(budget)) + ' budget for ' + esc(label) + ' exactly.';
      } else {
        status = 'Under budget';
        tagStyle = 'color:var(--blue);border-color:var(--blue)';
        note = esc(money(remaining)) + ' left of the ' + esc(money(budget)) + ' budget for ' + esc(label) + '.';
      }
    }
    var over = budget > 0 && spent > budget;
    var shown = Math.max(0, Math.min(100, ratio));
    var tileStyle = 'background:var(--surface);color:var(--brick)';
    var labelStyle = 'color:var(--ink-faint)';
    var utilBar = budget > 0
      ? '<progress class="bar-track ' + (over ? 'over' : 'accent') + '" max="100" value="' +
        esc(shown) + '" aria-label="Budget utilisation"></progress>'
      : '';

    return '<article class="surface surface-dark">' +
      '<div class="panel-head" style="margin-bottom:4px">' +
        '<div><p class="surface-label" style="margin-bottom:6px">Budget position · ' + esc(label) + '</p>' +
          '<span class="tag" style="' + tagStyle + '">' + esc(status) + '</span></div>' +
        (source ? '<span class="surface-note" style="color:color-mix(in srgb, var(--bone) 72%, transparent)">' +
          esc(source) + ' budget</span>' : '') +
      '</div>' +
      '<p class="hero-foot" style="margin:0 0 10px">' + note + '</p>' +
      '<div class="mini-grid" style="grid-template-columns:repeat(2,minmax(0,1fr))">' +
        '<div class="mini" style="' + tileStyle + '">' +
          '<p class="surface-label" style="' + labelStyle + '">Budget</p>' +
          '<p class="mini-number number">' + (budget > 0 ? esc(money(budget)) : 'Not set') + '</p></div>' +
        '<div class="mini" style="' + tileStyle + '">' +
          '<p class="surface-label" style="' + labelStyle + '">Actual spent</p>' +
          '<p class="mini-number number">' + esc(money(spent)) + '</p></div>' +
        '<div class="mini" style="' + tileStyle + '">' +
          '<p class="surface-label" style="' + labelStyle + '">' + (over ? 'Over budget' : 'Remaining') + '</p>' +
          '<p class="mini-number number ' + (remaining < 0 ? 'number-debit' : '') + '">' +
            (budget > 0 ? esc(ctx.signedMoney(remaining)) : 'Not set') + '</p></div>' +
        '<div class="mini" style="' + tileStyle + '">' +
          '<p class="surface-label" style="' + labelStyle + '">Utilisation</p>' +
          '<p class="mini-number number ' + (over ? 'number-debit' : '') + '">' +
            (budget > 0 ? esc(percent(ratio)) : '—') + '</p>' + utilBar + '</div>' +
      '</div>' +
      (nav ? '<div class="control-row" style="margin-top:10px">' + nav + '</div>' : '') +
    '</article>';
  }

  function planCard(ctx, title, entry, scopeTag) {
    var esc = ctx.esc, money = ctx.money;
    var total = entryTotal(entry);
    var enabled = entry.enabled !== false;
    var cats = Object.keys(entry.categories || {})
      .filter(function (name) { return entry.categories[name] != null && asNumber(entry.categories[name]) > 0; })
      .sort(function (a, b) { return asNumber(entry.categories[b]) - asNumber(entry.categories[a]); });
    var catMarkup = cats.length
      ? '<div class="control-row" style="margin-top:10px">' + cats.map(function (name) {
          return '<span class="tag">' + esc(name) + ' · ' + esc(money(entry.categories[name])) + '</span>';
        }).join('') + '</div>'
      : '<p class="surface-note" style="margin-top:8px">No category allocations</p>';
    return '<div class="kpi" style="margin-bottom:10px">' +
      '<div class="panel-head" style="margin-bottom:6px;align-items:center">' +
        '<h3 style="margin:0;font-size:14px">' + esc(title) + '</h3>' +
        '<span class="control-row" style="gap:6px">' +
          '<span class="tag ' + (enabled ? 'tag-credit' : 'tag-flat') + '">' + (enabled ? 'Enabled' : 'Disabled') + '</span>' +
          (scopeTag ? '<span class="tag tag-flat">' + esc(scopeTag) + '</span>' : '') +
        '</span>' +
      '</div>' +
      '<p class="mini-number number" style="margin:4px 0">' + (total > 0 ? esc(money(total)) : 'Not set') + '</p>' +
      (entry && entry.enabled === false && total > 0
        ? '<p class="surface-note">Category allocations are disabled; the total still applies.</p>' : '') +
      catMarkup +
    '</div>';
  }

  window.FinaPages = window.FinaPages || {};
  window.FinaPageMount = window.FinaPageMount || {};

  window.FinaPages.budgets = function (ctx) {
    var esc = ctx.esc, money = ctx.money, percent = ctx.percent;
    var plan = planOf(ctx), trend = trendMap(ctx);
    var month = ctx.month || '';
    var label = ctx.monthLabel(month);
    var months = (ctx.months || []).slice().sort();
    var applied = effectiveBudget(ctx, month, plan, trend);
    var budget = applied.total;
    var spent = spentFor(ctx, month, trend);

    var overrideMonths = Object.keys(plan.months).filter(function (m) {
      return hasContent(plan.months[m]);
    }).sort();
    var rangeMonths = months.slice();
    overrideMonths.forEach(function (m) {
      if (rangeMonths.indexOf(m) < 0) rangeMonths.push(m);
    });
    rangeMonths.sort();
    var options = monthOptions(ctx, rangeMonths);
    var hasPlan = hasContent(plan.default) || overrideMonths.length > 0;

    /* Category allocations: compact bar list plus compact scrollable table. */
    var categories = (ctx.monthData && ctx.monthData.broad_categories) || [];
    var barRows = categories.map(function (row) {
      var b = asNumber(row.budget_cents);
      var a = asNumber(row.actual_cents);
      var left = row.remaining_cents != null ? asNumber(row.remaining_cents) : b - a;
      var util = row.utilisation_pct != null ? asNumber(row.utilisation_pct) : (b > 0 ? a / b * 100 : 0);
      var over = budget > 0 ? (b > 0 ? a > b : a > 0) : false;
      var meta = budget > 0
        ? (b > 0
            ? 'Budget ' + money(b) + ' · Actual ' + money(a) + ' · ' +
              (left < 0 ? money(Math.abs(left)) + ' over' : money(left) + ' left') + ' · ' + percent(util) + ' used'
            : 'No category allocation · Actual ' + money(a))
        : 'No budget set · Actual ' + money(a);
      return { label: row.name, value: b > 0 ? b : a, over: over, meta: meta };
    });
    var categoryTable = categories.length
      ? '<div class="table-scroll compact-table"><table class="data-table">' +
          '<thead><tr><th>Category</th><th class="num">Budget</th><th class="num">Actual</th><th class="num">Left</th><th class="num">Used</th></tr></thead><tbody>' +
          categories.map(function (row) {
            var b = asNumber(row.budget_cents);
            var a = asNumber(row.actual_cents);
            var left = row.remaining_cents != null ? asNumber(row.remaining_cents) : b - a;
            var util = row.utilisation_pct != null ? asNumber(row.utilisation_pct) : (b > 0 ? a / b * 100 : 0);
            var over = budget > 0 && (b > 0 ? a > b : a > 0);
            return '<tr><td>' + esc(row.name) + '</td>' +
              '<td class="num">' + (budget > 0 && b > 0 ? esc(shortMoney(ctx, b)) : '—') + '</td>' +
              '<td class="num">' + esc(shortMoney(ctx, a)) + '</td>' +
              '<td class="num ' + (over ? 'number-debit' : '') + '">' +
                (budget > 0 ? esc(ctx.signedMoney(left).replace(/^HKD\s*/, '')) : '—') + '</td>' +
              '<td class="num ' + (over ? 'number-debit' : '') + '">' +
                (budget > 0 && b > 0 ? esc(percent(util)) : '—') + '</td></tr>';
          }).join('') +
        '</tbody></table></div><p class="surface-note" style="margin-top:8px">Amounts in HKD. Red marks allocations above budget.</p>'
      : ctx.empty('No category spending recorded for ' + label + '.');

    var historyRows = '';
    if (hasContent(plan.default)) {
      historyRows += planCard(ctx, 'Default plan · every month', plan.default, 'Constant');
    }
    overrideMonths.forEach(function (m) {
      historyRows += '<div data-budget-month="' + esc(m) + '">' +
        planCard(ctx, ctx.monthLabel(m) + ' · own budget', plan.months[m], 'Override') + '</div>';
    });

    return '' +
      '<div class="page-heading">' +
        '<p class="eyebrow">Plan versus actual</p>' +
        '<h1>Budgets</h1>' +
        '<p class="page-subtitle">Allocations against actual statement expenditure.</p>' +
      '</div>' +

      heroCard(ctx, label, budget, spent, applied.source, months) +

      '<article class="surface">' +
        '<div class="panel-head"><div><p class="surface-label">Monthly history</p>' +
          '<h2>Budget versus actual by month</h2></div>' +
          '<span class="panel-meta">Statement months</span></div>' +
        '<div class="chart-line" id="budgetTrend"></div>' +
        '<div class="chart-legend">' +
          '<span><i style="background:var(--blue)"></i>Budget (HKD)</span>' +
          '<span><i style="background:var(--brick)"></i>Spent (HKD)</span>' +
          '<span><i style="background:var(--debit)"></i>Spent over budget</span>' +
        '</div>' +
      '</article>' +

      '<article class="surface">' +
        '<div class="panel-head"><div><p class="surface-label">Current month</p>' +
          '<h2>Budget progress</h2></div>' +
          '<span class="panel-meta">' + esc(label) + '</span></div>' +
        '<div id="budgetProgressChart" role="group" aria-label="' + esc(label) + ' budget progress"></div>' +
      '</article>' +

      '<article class="surface">' +
        '<div class="panel-head"><div><p class="surface-label">Allocations</p>' +
          '<h2>Category allocations</h2></div>' +
          '<span class="panel-meta">' + esc(label) + ' · budget vs actual</span></div>' +
        ctx.barList(barRows, { empty: 'No category spending recorded for ' + label + '.' }) +
        (categories.length ? '<div class="subhead">Allocation detail</div>' + categoryTable : '') +
      '</article>' +

      '<article class="surface">' +
        '<div class="panel-head"><div><p class="surface-label">Saved plan</p>' +
          '<h2>Budget history</h2></div>' +
          '<span class="panel-meta">Effective plan · read-only</span></div>' +
        '<div class="control-row" style="margin-bottom:12px">' +
          '<label class="field" style="flex:1 1 130px">From' +
            '<select id="budgetFrom">' + options + '</select></label>' +
          '<label class="field" style="flex:1 1 130px">To' +
            '<select id="budgetTo">' + options + '</select></label>' +
        '</div>' +
        '<div id="budgetHistorySummary" class="chart-legend" aria-live="polite"></div>' +
        (hasPlan
          ? historyRows
          : ctx.empty('No budget plan set. The effective budget for each month is shown in the chart above.')) +
      '</article>';
  };

  window.FinaPageMount.budgets = function (root, ctx) {
    if (!root) return;
    var plan = planOf(ctx), trend = trendMap(ctx);

    var trendEl = root.querySelector('#budgetTrend');
    if (trendEl) ctx.budgetChart(trendEl, ctx.trend, ctx.month);

    var period = effectiveBudget(ctx, ctx.month || '', plan, trend);
    var spent = spentFor(ctx, ctx.month || '', trend);
    var label = ctx.monthLabel(ctx.month);
    var progressEl = root.querySelector('#budgetProgressChart');
    if (progressEl) {
      ctx.budgetProgressChart(progressEl, period.total > 0 ? period.total : null, spent, label);
      if (period.total <= 0) {
        progressEl.innerHTML = ctx.empty('No budget set for ' + label + ' to track progress here.');
        progressEl.setAttribute('aria-label', label + ': no budget set');
      }
    }

    root.querySelectorAll('[data-goto-month]').forEach(function (btn) {
      btn.addEventListener('click', function () { ctx.setMonth(btn.getAttribute('data-goto-month')); });
    });

    var fromEl = root.querySelector('#budgetFrom');
    var toEl = root.querySelector('#budgetTo');
    var summaryEl = root.querySelector('#budgetHistorySummary');
    if (!fromEl || !toEl) return;
    if (!fromEl.value && fromEl.options.length) fromEl.value = fromEl.options[0].value;
    if (!toEl.value && toEl.options.length) toEl.value = toEl.options[toEl.options.length - 1].value;

    function updateRange() {
      var from = fromEl.value, to = toEl.value;
      if (from && to && from > to) {
        var tmp = from;
        from = to;
        to = tmp;
      }
      root.querySelectorAll('[data-budget-month]').forEach(function (card) {
        var m = card.getAttribute('data-budget-month');
        card.hidden = Boolean(from && to && (m < from || m > to));
      });
      var rows = (ctx.trend || []).filter(function (r) {
        return r && r.month && (!from || r.month >= from) && (!to || r.month <= to);
      });
      var budgetSum = 0, spentSum = 0, overCount = 0, budgeted = 0;
      rows.forEach(function (r) {
        var b = effectiveBudget(ctx, r.month, plan, trend).total;
        var s = asNumber(r.spent_cents);
        spentSum += s;
        if (b > 0) {
          budgetSum += b;
          budgeted++;
          if (s > b) overCount++;
        }
      });
      var rangeText = from && to
        ? (from === to ? ctx.monthLabel(from) : ctx.monthLabel(from) + ' – ' + ctx.monthLabel(to))
        : 'Selected range';
      if (summaryEl) {
        summaryEl.innerHTML = '' +
          '<span><strong>' + ctx.esc(rangeText) + '</strong></span>' +
          '<span>' + ctx.esc(ctx.integer(rows.length)) + ' months</span>' +
          '<span>Budget ' + ctx.esc(budgeted ? ctx.money(budgetSum) : 'Not set') + '</span>' +
          '<span>Spent ' + ctx.esc(ctx.money(spentSum)) + '</span>' +
          '<span>' + ctx.esc(ctx.integer(overCount)) + ' over budget</span>';
      }
    }

    fromEl.addEventListener('change', updateRange);
    toEl.addEventListener('change', updateRange);
    updateRange();
  };
})();
