// Token Radar's plain dashboard. It reads window.RADAR (written beside dashboard/ by main.ts) and
// renders the ranked board, a filterable table, a per-protocol detail drawer with the model's own
// inputs and the protocol's farm plan. No network: every byte it shows is in data.js.
(function () {
  'use strict';

  var DATA = window.RADAR;
  if (!DATA) return;
  var app = document.getElementById('board');
  var state = { q: '', category: 'all', tab: 'pre-token', sort: 'implied', dir: -1, selected: null };

  var usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return usd.format(n);
  }
  function fmtPct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
  }
  function fmtAge(days) {
    if (days === null || days === undefined) return 'unknown';
    if (days >= 365) return (days / 365).toFixed(1) + 'y';
    return Math.max(0, Math.round(days)) + 'd';
  }
  // The model in one function: the page recomputes a row from the snapshot figures and checks the
  // number board.json carries, so the page's code and the board's data are visibly the same arithmetic.
  // radar-2: scale 10^3.03 x TVL^0.52, a shrunk category factor, and small growth and age priors.
  var CATEGORY_PRIOR = { Dexs: 0.342, RWA: 0.275, Yield: 0.191, Lending: 0.132, 'Liquid Staking': 0.041 };
  var CATEGORY_OVERALL = 0.214;
  function categoryFactorOf(category, model) {
    if (!category || CATEGORY_PRIOR[category] === undefined) return 1;
    var raw = 1 + model.category_shrink * (CATEGORY_PRIOR[category] / CATEGORY_OVERALL - 1);
    return Math.min(model.category_cap, Math.max(model.category_floor, raw));
  }
  function impliedOf(row, model) {
    var growth = Math.min(model.growth_cap, Math.max(model.growth_floor, row.change_7d === null || row.change_7d === undefined ? 0 : row.change_7d));
    var growthMult = 1 + (growth / 100) * model.growth_weight;
    var age = row.age_days === null || row.age_days === undefined ? model.unknown_age_days : row.age_days;
    var ageMult = model.age_floor + (Math.min(Math.max(age, 0), model.age_days) / model.age_days) * model.age_range;
    var scale = Math.pow(10, model.scale_intercept) * Math.pow(Math.max(row.tvl_usd, 1), model.scale_exponent);
    return Math.max(1, Math.round(scale * categoryFactorOf(row.category, model) * growthMult * ageMult));
  }

  function el(tag, attrs) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (k === 'class') node.className = attrs[k];
        else if (k === 'text') node.textContent = attrs[k];
        else if (k === 'html') node.innerHTML = attrs[k];
        else if (k.slice(0, 2) === 'on') node.addEventListener(k.slice(2), attrs[k]);
        else if (attrs[k] !== null && attrs[k] !== undefined) node.setAttribute(k, attrs[k]);
      });
    }
    for (var i = 2; i < arguments.length; i++) {
      var child = arguments[i];
      if (child === null || child === undefined) continue;
      if (Array.isArray(child)) child.forEach(function (c) { if (c) node.appendChild(c); });
      else if (typeof child === 'string') node.appendChild(document.createTextNode(child));
      else node.appendChild(child);
    }
    return node;
  }

  // The farm plan is the same derivation main.ts writes to board.json: category, chains, TVL and age
  // decide the action, the capital, the hold and every cost and time. No name is special-cased.
  // radar-2: eight steps per protocol, two different actions, a weekly cadence in the protocol's
  // own terms, a hold sized to its age, and a concrete unwind.
  function chainOf(p) { return p.chains && p.chains.length > 0 ? p.chains[0] : 'its main chain'; }
  function chainsText(p) {
    if (!p.chains || p.chains.length === 0) return 'its main chain';
    if (p.chains.length === 1) return p.chains[0];
    return p.chains[0] + ' and ' + p.chains[1];
  }
  function capitalFor(p) {
    if (p.tvl_usd >= 5e9) return 250;
    if (p.tvl_usd >= 1e9) return 150;
    if (p.tvl_usd >= 1e8) return 100;
    return 50;
  }
  function holdDaysFor(age) {
    if (age === null || age === undefined) return 30;
    if (age < 180) return 60;
    if (age < 365) return 45;
    return 30;
  }
  function cat(p) { return (p.category || '').toLowerCase(); }
  function actionFor(p, capital, chain) {
    var c = cat(p);
    var name = p.name;
    if (c.indexOf('cdp manager') >= 0) return 'Open a managed CDP vault with $' + capital + ' of USDC collateral on ' + name + ' and mint its stable asset against it.';
    if (c.indexOf('cdp') >= 0 || c.indexOf('lend') >= 0 || c.indexOf('collateral') >= 0) return 'Supply $' + capital + ' of USDC to ' + name + ' on ' + chain + ' and keep the position open.';
    if (c.indexOf('curator') >= 0 || c.indexOf('allocator') >= 0 || c.indexOf('yield aggregator') >= 0) return 'Deposit $' + capital + ' into a ' + name + ' vault on ' + chain + ' and keep the shares.';
    if (c.indexOf('dex') >= 0 || c.indexOf('leveraged farm') >= 0) return 'Provide $' + capital + ' of liquidity to ' + name + "'s main pool on " + chain + ' and keep the position open.';
    if (c.indexOf('yield') >= 0) return 'Deposit $' + capital + " into " + name + "'s main yield position on " + chain + ' and leave the yield compounding.';
    if (c.indexOf('canonical bridge') >= 0 || c.indexOf('cross chain') >= 0 || c.indexOf('bridge') >= 0) return 'Bridge $' + capital + ' of USDC to ' + chain + ' through ' + name + ' and use the bridged funds in its app.';
    if (c.indexOf('liquid restak') >= 0 || c.indexOf('restak') >= 0 || c.indexOf('staking') >= 0) return 'Stake $' + capital + " of the chain's staking asset through " + name + ' on ' + chain + ' and keep the receipt.';
    if (c.indexOf('perpetual') >= 0 || c.indexOf('derivative') >= 0 || c.indexOf('basis trading') >= 0 || c.indexOf('options') >= 0) return 'Deposit $' + capital + ' of USDC as margin on ' + name + ' and open one small hedge.';
    if (c.indexOf('prediction') >= 0) return 'Fund $' + capital + ' and place one market position on ' + name + '.';
    if (c.indexOf('stable') >= 0) return 'Mint or deposit $' + capital + ' of the stable asset through ' + name + ' on ' + chain + '.';
    if (c.indexOf('rwa') >= 0) return 'Mint $' + capital + " of the protocol's yield asset on " + chain + ' and hold it.';
    if (c.indexOf('insurance') >= 0) return 'Buy $' + capital + ' of cover from ' + name + ' on ' + chain + ' and keep the policy.';
    if (c.indexOf('launchpad') >= 0) return 'Commit $' + capital + " of USDC to " + name + "'s next launch allocation on " + chain + '.';
    if (c.indexOf('indexes') >= 0) return 'Buy $' + capital + ' of the ' + name + ' index token on ' + chain + ' and hold it.';
    if (c.indexOf('farm') >= 0) return 'Deposit $' + capital + " into " + name + "'s farm on " + chain + ' and leave the rewards compounding.';
    if (c.indexOf('liquidity manager') >= 0) return 'Deposit $' + capital + " into " + name + "'s managed liquidity position on " + chain + '.';
    if (c.indexOf('token locker') >= 0) return 'Lock $' + capital + ' of tokens through ' + name + ' on ' + chain + ' for the shortest lock it offers.';
    if (c.indexOf('payments') >= 0) return 'Top up $' + capital + ' through ' + name + ' on ' + chain + ' and pay one invoice with it.';
    if (c.indexOf('privacy') >= 0) return 'Deposit $' + capital + " of USDC into " + name + "'s privacy pool on " + chain + '.';
    if (c.indexOf('ai agent') >= 0 || c.indexOf('decentralized ai') >= 0) return 'Stake $' + capital + ' through ' + name + ' on ' + chain + ' to run one agent task.';
    if (c.indexOf('chain') >= 0) return 'Bridge $' + capital + ' of USDC onto ' + chain + ' and use it in ' + name + "'s own app.";
    if (c.indexOf('reserve currency') >= 0) return 'Bond $' + capital + ' of USDC through ' + name + ' on ' + chain + '.';
    return 'Deposit $' + capital + ' of USDC into ' + name + ' on ' + chain + ' and keep the position open.';
  }
  function secondActionFor(p, capital, chain) {
    var c = cat(p);
    var name = p.name;
    if (c.indexOf('cdp') >= 0 || c.indexOf('lend') >= 0 || c.indexOf('collateral') >= 0) return { text: 'Borrow $10 of USDC against the ' + name + ' supply and repay it the same week, so the position shows both sides of the market.', cost: 'about $3 of gas plus a few cents of borrow interest', time: '10 minutes' };
    if (c.indexOf('curator') >= 0 || c.indexOf('allocator') >= 0 || c.indexOf('yield aggregator') >= 0) return { text: 'Deposit a second $10 tranche into a different ' + name + ' vault on ' + chain + ' so the activity spans two vaults.', cost: '$10 of capital and about $3 of gas', time: '10 minutes' };
    if (c.indexOf('dex') >= 0 || c.indexOf('leveraged farm') >= 0) return { text: 'Swap $10 of USDC for the pool\'s other asset through ' + name + ' on ' + chain + ' once, so the position shows trading as well as liquidity.', cost: '$10 of capital and about $2 of gas', time: '5 minutes' };
    if (c.indexOf('yield') >= 0) return { text: 'Claim the ' + name + ' yield once it accrues and re-deposit it into the same position on ' + chain + '.', cost: 'about $2 of gas', time: '5 minutes' };
    if (c.indexOf('bridge') >= 0 || c.indexOf('chain') >= 0) return { text: 'Use the bridged $10 on ' + chain + ' in a second app, then bridge it back through ' + name + '.', cost: 'about $4 of gas for the two crossings', time: '15 minutes' };
    if (c.indexOf('restak') >= 0 || c.indexOf('staking') >= 0) return { text: 'Restake the staking rewards once they appear, so the ' + name + ' receipt grows instead of sitting idle.', cost: 'about $2 of gas', time: '5 minutes' };
    if (c.indexOf('perpetual') >= 0 || c.indexOf('derivative') >= 0 || c.indexOf('basis trading') >= 0 || c.indexOf('options') >= 0) return { text: 'Close the first hedge on ' + name + ' and open a fresh one at half the size, so the account shows two settled trades.', cost: 'about $3 of gas', time: '10 minutes' };
    if (c.indexOf('prediction') >= 0) return { text: 'Place a second $10 position on ' + name + ' in a different market from the first.', cost: '$10 of capital and about $2 of gas', time: '5 minutes' };
    if (c.indexOf('stable') >= 0) return { text: 'Swap $10 of the stable asset for USDC and back through ' + name + ' on ' + chain + ' to prove the redemption path works.', cost: 'about $2 of gas', time: '5 minutes' };
    if (c.indexOf('rwa') >= 0) return { text: 'Claim the ' + name + ' yield distribution once, then re-mint $10 of the yield asset on ' + chain + '.', cost: 'about $3 of gas', time: '10 minutes' };
    if (c.indexOf('insurance') >= 0) return { text: 'Top up the ' + name + ' cover by $10 on ' + chain + ' so the policy shows two purchases.', cost: '$10 of capital and about $2 of gas', time: '5 minutes' };
    if (c.indexOf('launchpad') >= 0) return { text: 'Vote on ' + name + '\'s next launch with the allocation receipt from the first commitment.', cost: 'about $2 of gas', time: '5 minutes' };
    if (c.indexOf('indexes') >= 0) return { text: 'Sell $10 of the ' + name + ' index token after its rebalance and buy it back the same day.', cost: 'about $3 of gas', time: '10 minutes' };
    if (c.indexOf('farm') >= 0) return { text: 'Harvest the ' + name + ' farm rewards once and re-deposit them into the farm on ' + chain + '.', cost: 'about $2 of gas', time: '5 minutes' };
    if (c.indexOf('liquidity manager') >= 0) return { text: 'Adjust the ' + name + ' managed position once when its range drifts, so the account shows active management.', cost: 'about $3 of gas', time: '10 minutes' };
    if (c.indexOf('token locker') >= 0) return { text: 'Lock a second $10 tranche through ' + name + ' on ' + chain + ' for the same term as the first.', cost: '$10 of capital and about $2 of gas', time: '5 minutes' };
    if (c.indexOf('payments') >= 0) return { text: 'Pay a second small invoice through ' + name + ' on ' + chain + ' with the topped-up balance.', cost: 'about $2 of gas', time: '5 minutes' };
    if (c.indexOf('privacy') >= 0) return { text: 'Withdraw $10 from the ' + name + ' privacy pool on ' + chain + ' to a fresh address.', cost: 'about $3 of gas', time: '10 minutes' };
    if (c.indexOf('ai agent') >= 0 || c.indexOf('decentralized ai') >= 0) return { text: 'Run a second agent task through ' + name + ' on ' + chain + ' and pay its fee from the stake.', cost: 'about $3 of gas', time: '10 minutes' };
    if (c.indexOf('reserve currency') >= 0) return { text: 'Bond a second $10 tranche through ' + name + ' on ' + chain + ' at the next bond window.', cost: '$10 of capital and about $2 of gas', time: '10 minutes' };
    return { text: 'Swap $10 through ' + name + '\'s own router on ' + chain + ' once, so the account shows a second kind of activity.', cost: '$10 of capital and about $2 of gas', time: '5 minutes' };
  }
  function weeklyActionFor(p) {
    var c = cat(p);
    if (c.indexOf('cdp') >= 0 || c.indexOf('lend') >= 0 || c.indexOf('collateral') >= 0) return 'supply or borrow another $10 of USDC';
    if (c.indexOf('curator') >= 0 || c.indexOf('allocator') >= 0 || c.indexOf('yield aggregator') >= 0) return 'top up a vault by $10';
    if (c.indexOf('dex') >= 0 || c.indexOf('leveraged farm') >= 0) return 'swap $10 through the pool';
    if (c.indexOf('yield') >= 0 || c.indexOf('farm') >= 0) return 'claim and re-deposit the yield';
    if (c.indexOf('bridge') >= 0 || c.indexOf('chain') >= 0) return 'bridge $10 across and use it';
    if (c.indexOf('restak') >= 0 || c.indexOf('staking') >= 0) return 'restake the rewards';
    if (c.indexOf('perpetual') >= 0 || c.indexOf('derivative') >= 0 || c.indexOf('basis trading') >= 0 || c.indexOf('options') >= 0) return 'open or close one small hedge';
    if (c.indexOf('prediction') >= 0) return 'place one $10 market position';
    if (c.indexOf('stable') >= 0) return 'mint or swap $10 of the stable asset';
    if (c.indexOf('rwa') >= 0) return 'mint $10 of the yield asset';
    if (c.indexOf('insurance') >= 0) return 'top up the cover by $10';
    if (c.indexOf('launchpad') >= 0) return 'vote on the next launch';
    if (c.indexOf('indexes') >= 0) return 'buy or sell $10 of the index token';
    if (c.indexOf('liquidity manager') >= 0) return 'adjust the managed position';
    if (c.indexOf('token locker') >= 0) return 'extend a lock by one week';
    if (c.indexOf('payments') >= 0) return 'pay one small invoice';
    if (c.indexOf('privacy') >= 0) return 'move $10 through the privacy pool';
    if (c.indexOf('ai agent') >= 0 || c.indexOf('decentralized ai') >= 0) return 'run one agent task';
    if (c.indexOf('reserve currency') >= 0) return 'bond another $10 tranche';
    return 'make one small deposit, swap or vote';
  }
  function stepText(step) {
    var s = step.text + ' Cost: ' + step.cost + '. Time: ' + step.time + '.';
    if (s.length > 600) s = s.slice(0, 596) + '...';
    if (s.length < 20) s = s + " Hold the position and check the protocol's own page.";
    return s;
  }
  function farmSteps(p) {
    var chain = chainOf(p);
    var chains = chainsText(p);
    var capital = capitalFor(p);
    var hold = holdDaysFor(p.age_days);
    var gas = capital >= 150 ? 8 : 4;
    return [
      { text: 'Use a fresh wallet on ' + chain + ' that holds only the funds you plan to farm, and keep its seed phrase offline.', cost: 'under $3 of gas for the first transaction', time: '5 minutes' },
      { text: actionFor(p, capital, chain), cost: '$' + capital + ' of capital and about $' + gas + ' of gas', time: '15 minutes to set up' },
      secondActionFor(p, capital, chain),
      { text: 'Each week, ' + weeklyActionFor(p) + ' on ' + p.name + ', so the activity is spread over several snapshots instead of one day.', cost: 'about $2 of gas a week', time: '10 minutes a week' },
      { text: 'Hold the position for at least ' + hold + ' days so the activity is counted in more than one snapshot.', cost: 'the $' + capital + ' stays in the position', time: hold + ' days' },
      { text: "Open " + p.name + "'s own points or rewards page on " + chains + ' and check what the position has earned.', cost: 'no fee to check, and never pay to claim', time: '10 minutes' },
      { text: 'When you exit, withdraw in two parts: take half out first, leave $5 of gas in the wallet, then withdraw the rest and bridge it back to ' + chain + '.', cost: 'about $4 of gas to unwind', time: '20 minutes' },
      { text: 'Write the wallet address, the dates and every transaction hash in a farm log so you can repeat the position or unwind it.', cost: 'nothing but the log', time: '5 minutes' }
    ].map(stepText);
  }

  function readHash() {
    var hash = window.location.hash.replace(/^#/, '');
    if (!hash) return;
    var params = new URLSearchParams(hash);
    if (params.get('q')) state.q = params.get('q');
    if (params.get('p')) state.selected = params.get('p');
    if (params.get('category')) state.category = params.get('category');
  }
  function writeHash() {
    var params = new URLSearchParams();
    if (state.q) params.set('q', state.q);
    if (state.category !== 'all') params.set('category', state.category);
    if (state.selected) params.set('p', state.selected);
    var next = params.toString();
    if (next) window.history.replaceState(null, '', '#' + next);
    else window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }

  function rows() {
    var q = state.q.trim().toLowerCase();
    return DATA.rows.filter(function (r) {
      if (state.category !== 'all' && r.category !== state.category) return false;
      if (!q) return true;
      var hay = [r.name, r.slug, r.category, (r.chains || []).join(' ')].join(' ').toLowerCase();
      return hay.indexOf(q) >= 0;
    });
  }
  function sortedRows(list) {
    var key = state.sort;
    return list.slice().sort(function (a, b) {
      var av, bv;
      if (key === 'name') { av = a.name.toLowerCase(); bv = b.name.toLowerCase(); }
      else if (key === 'tvl') { av = a.tvl_usd; bv = b.tvl_usd; }
      else if (key === 'growth') { av = a.change_7d === null ? -Infinity : a.change_7d; bv = b.change_7d === null ? -Infinity : b.change_7d; }
      else if (key === 'age') { av = a.age_days === null ? Infinity : a.age_days; bv = b.age_days === null ? Infinity : b.age_days; }
      else { av = a.implied_value_usd; bv = b.implied_value_usd; }
      if (av < bv) return -state.dir;
      if (av > bv) return state.dir;
      return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
    });
  }

  function header() {
    return el('header', { class: 'top' },
      el('div', { class: 'brand' }, el('span', { class: 'mark' }), el('span', { class: 'brand-name', text: 'Token Radar' })),
      el('div', { class: 'top-meta' },
        el('span', { text: 'Snapshot ' + DATA.as_of }),
        el('span', { text: 'DefiLlama protocol index' }),
        el('span', { text: DATA.model_version + ' model' })
      )
    );
  }

  function lede() {
    return el('section', { class: 'lede' },
      el('div', null,
        el('h1', { text: DATA.watchlist_size + ' watchlist protocols, ranked by implied value' }),
        el('p', { text: 'The watchlist is the floor: every protocol with at least $' + Math.round(DATA.floor_usd / 1e6) + 'M of TVL and no token on record. The early radar adds ' + DATA.early_size + ' pre-token protocols below that floor. Implied value is a model, not a promise.' })
      ),
      el('div', { class: 'facts' },
        el('div', { class: 'fact' }, el('span', { text: 'Watchlist covered' }), el('b', { text: DATA.watchlist_size + ' / ' + DATA.watchlist_size })),
        el('div', { class: 'fact' }, el('span', { text: 'Pre-token rows scored' }), el('b', { text: String(DATA.board_size) })),
        el('div', { class: 'fact' }, el('span', { text: 'Early rows below the floor' }), el('b', { text: String(DATA.early_size) })),
        el('div', { class: 'fact' }, el('span', { text: 'Live-token protocols set aside' }), el('b', { text: String(DATA.live_size) }))
      )
    );
  }

  function controls() {
    var categories = Array.from(new Set(DATA.rows.map(function (r) { return r.category || 'Other'; }))).sort();
    var search = el('input', { type: 'search', id: 'q', placeholder: 'Search name, category or chain', value: state.q, 'aria-label': 'Search the board' });
    search.addEventListener('input', function () { state.q = search.value; writeHash(); render(); });
    var select = el('select', { id: 'category', 'aria-label': 'Filter by category' },
      el('option', { value: 'all', text: 'All categories' }),
      categories.map(function (c) { return el('option', { value: c, text: c, selected: c === state.category ? 'selected' : null }); })
    );
    select.addEventListener('change', function () { state.category = select.value; writeHash(); render(); });
    var pre = el('button', { type: 'button', 'aria-pressed': state.tab === 'pre-token' ? 'true' : 'false', text: 'Pre-token', onclick: function () { state.tab = 'pre-token'; render(); } });
    var live = el('button', { type: 'button', 'aria-pressed': state.tab === 'live' ? 'true' : 'false', text: 'Live token', onclick: function () { state.tab = 'live'; render(); } });
    return el('div', { class: 'controls' },
      el('div', { class: 'field' }, el('label', { for: 'q', text: 'Search' }), search),
      el('div', { class: 'field' }, el('label', { for: 'category', text: 'Category' }), select),
      el('div', { class: 'field' }, el('span', { class: 'sub', text: 'Token status' }), el('div', { class: 'tabs' }, pre, live)),
      el('span', { class: 'count', text: state.tab === 'pre-token' ? rows().length + ' rows shown' : DATA.live.length + ' live-token protocols' })
    );
  }

  function sortHeader(key, label) {
    return el('th', { scope: 'col' },
      el('button', { type: 'button', onclick: function () { if (state.sort === key) state.dir = -state.dir; else { state.sort = key; state.dir = -1; } render(); } },
        label,
        state.sort === key ? el('span', { 'aria-hidden': 'true', text: state.dir < 0 ? ' v' : ' ^' }) : null
      )
    );
  }

  function boardTable() {
    var list = sortedRows(rows());
    if (list.length === 0) {
      return el('div', { class: 'panel' }, el('div', { class: 'empty' },
        el('h2', { text: 'No protocol matches that filter' }),
        el('p', { text: 'Clear the search or pick another category to see the board again.' }),
        el('button', { class: 'button primary', type: 'button', text: 'Clear filters', onclick: function () { state.q = ''; state.category = 'all'; writeHash(); render(); } })
      ));
    }
    var max = list[0].implied_value_usd || 1;
    var tbody = el('tbody');
    list.forEach(function (r) {
      var growth = r.change_7d === null ? 'n/a' : fmtPct(r.change_7d);
      var growthClass = r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg';
      var tr = el('tr', {
        'data-selected': state.selected === r.slug ? 'true' : 'false',
        tabindex: '0',
        onclick: function () { openDetail(r.slug); },
        onkeydown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDetail(r.slug); } }
      },
        el('td', { class: 'num', text: String(r.rank) }),
        el('td', null, el('div', { class: 'name' },
          el('b', { text: r.name }),
          el('span', { class: 'sub', text: (r.category || 'Other') + ' on ' + (r.chains && r.chains.length ? r.chains.slice(0, 2).join(', ') : 'an unnamed chain') })
        )),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + growthClass, text: growth }),
        el('td', { class: 'num', text: fmtAge(r.age_days) }),
        el('td', null, el('div', { class: 'implied' },
          el('div', { class: 'bar', 'aria-hidden': 'true' }, el('i', { style: 'width:' + Math.max(3, Math.round((r.implied_value_usd / max) * 100)) + '%' })),
          el('span', { class: 'num', text: fmtUsd(r.implied_value_usd) })
        )),
        el('td', null, el('span', { class: 'status', text: 'no token' }))
      );
      tbody.appendChild(tr);
    });
    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { class: 'sub', text: 'Pre-token protocols, strongest implied value first. Select a row for its model and farm plan.' }),
          el('thead', null, el('tr', null,
            sortHeader('implied', 'Rank'),
            sortHeader('name', 'Protocol'),
            sortHeader('tvl', 'TVL'),
            sortHeader('growth', '7d'),
            sortHeader('age', 'Age'),
            sortHeader('implied', 'Implied value'),
            el('th', { scope: 'col', text: 'Token' })
          )),
          tbody
        )
      )
    );
  }

  function liveTable() {
    var tbody = el('tbody');
    DATA.live.forEach(function (r) {
      tbody.appendChild(el('tr', null,
        el('td', { class: 'num', text: 'live' }),
        el('td', null, el('div', { class: 'name' }, el('b', { text: r.name }), el('span', { class: 'sub', text: (r.category || 'Other') + ' on ' + (r.chains && r.chains.length ? r.chains.slice(0, 2).join(', ') : 'an unnamed chain') }))),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + (r.change_7d !== null && r.change_7d >= 0 ? 'pos' : 'neg'), text: fmtPct(r.change_7d) }),
        el('td', { class: 'num', text: fmtUsd(r.mcap_usd) }),
        el('td', null, el('span', { class: 'status', text: 'already trades' }))
      ));
    });
    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { class: 'sub', text: 'Token live: these protocols already trade, so their market cap is a fact, not a model. They are set aside from the pre-token ranking.' }),
          el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Status' }), el('th', { scope: 'col', text: 'Protocol' }), el('th', { scope: 'col', text: 'TVL' }), el('th', { scope: 'col', text: '7d' }), el('th', { scope: 'col', text: 'Market cap' }), el('th', { scope: 'col', text: 'Token' }))),
          tbody
        )
      )
    );
  }

  function modelPanel() {
    var m = DATA.model;
    return el('section', { class: 'panel model' },
      el('h2', { text: 'How implied value is computed' }),
      el('p', { class: 'sub', text: 'Every row is scored by one function of the snapshot figures. No protocol name is special-cased, and no row is hand-picked.' }),
      el('div', { class: 'formula' },
        'implied = round( 10^' + m.scale_intercept + ' x tvl_usd^' + m.scale_exponent + ' x category_factor x (1 + clamp(change_7d, ' + m.growth_floor + ', ' + m.growth_cap + ') / 100 x ' + m.growth_weight + ') x (' + m.age_floor + ' + min(age_days, ' + m.age_days + ') / ' + m.age_days + ' x ' + m.age_range + ') )'
      ),
      el('p', { class: 'sub', text: 'The scale term is fitted, not guessed: on the 128 live-token protocols in this snapshot, market cap grows as TVL^0.52, and the mcap/TVL median falls from 0.42 at $5-50M of TVL to 0.03 above $1B, so a flat multiple overvalues the large and undervalues the small. The scale model cuts the typical error from 4.9x to 3.4x. Category factors are shrunk 75% toward 1 (Dexs 1.15, RWA 1.07, Yield 0.97, Lending 0.90, Liquid Staking 0.80; other categories 1.00).' }),
      el('p', { class: 'sub', text: 'What is not fitted: this snapshot is a down week (median 7-day change -9.3%; only 1 of 128 rose more than 10%), so the growth weight is uncalibrated, and listed-date groups show no age trend, so the age term is a small prior. Both are kept small on purpose. Age is the time since the protocol was first listed, the best record of how long it has run with no token; an unlisted age uses ' + m.unknown_age_days + ' days. The early radar is every pre-token protocol below the watchlist floor, by TVL, and the live-token protocols are set aside with their market caps shown.' })
    );
  }

  var dialog = el('dialog', { class: 'detail', id: 'detail', 'aria-labelledby': 'detail-title' });
  dialog.addEventListener('close', function () { state.selected = null; writeHash(); });

  function openDetail(slug) {
    var row = DATA.rows.filter(function (r) { return r.slug === slug; })[0];
    if (!row) return;
    state.selected = slug;
    writeHash();
    dialog.textContent = '';
    var steps = farmSteps(row);
    dialog.appendChild(el('div', { class: 'detail-head' },
      el('div', null,
        el('span', { class: 'brand-name', text: 'Rank ' + row.rank + ' of ' + DATA.board_size }),
        el('h2', { id: 'detail-title', text: row.name }),
        el('p', { class: 'sub', text: (row.category || 'Other') + ' on ' + (row.chains && row.chains.length ? row.chains.join(', ') : 'an unnamed chain') })
      ),
      el('button', { class: 'close', type: 'button', 'aria-label': 'Close details', text: 'Close', onclick: function () { dialog.close(); } })
    ));
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Implied value' }),
      el('div', { class: 'equation' },
        el('div', null, el('span', { text: 'TVL' }), el('b', { class: 'num', text: fmtUsd(row.tvl_usd) })),
        el('div', null, el('span', { text: 'Seven-day growth' }), el('b', { class: 'num', text: fmtPct(row.change_7d) })),
        el('div', null, el('span', { text: 'Age with no token' }), el('b', { class: 'num', text: fmtAge(row.age_days) })),
        el('div', null, el('span', { text: 'Scale multiple (10^3.03 x TVL^-0.48)' }), el('b', { class: 'num', text: String(row.scale_multiple) })),
        el('div', null, el('span', { text: 'Category factor' }), el('b', { class: 'num', text: String(row.category_factor) })),
        el('div', null, el('span', { text: 'Growth multiplier' }), el('b', { class: 'num', text: String(row.growth_multiplier) })),
        el('div', null, el('span', { text: 'Age prior' }), el('b', { class: 'num', text: String(row.age_multiplier) })),
        el('div', null, el('span', { text: 'Implied value' }), el('b', { class: 'num', text: fmtUsd(row.implied_value_usd) }))
      ),
      el('p', { class: 'sub', text: 'Model ' + DATA.model_version + ': the same function scores every protocol. The page recomputes this row as ' + fmtUsd(impliedOf(row, DATA.model)) + (impliedOf(row, DATA.model) === row.implied_value_usd ? ', the same number board.json carries.' : ', which differs from the board: the data would be stale.') + ' This is an estimate, not a price.' })
    ));
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Farm plan' }),
      el('ol', { class: 'steps' }, steps.map(function (s) {
        var at = s.indexOf(' Cost: ');
        var action = at >= 0 ? s.slice(0, at) : s;
        var tail = at >= 0 ? s.slice(at + 1) : '';
        return el('li', null, el('b', { text: action }), el('span', { class: 'cost', text: tail }));
      }))
    ));
    if (typeof dialog.showModal === 'function') {
      if (!dialog.open) dialog.showModal();
    } else {
      dialog.setAttribute('open', '');
    }
  }

  function render() {
    app.textContent = '';
    var shell = el('div', { class: 'shell' });
    shell.appendChild(header());
    shell.appendChild(lede());
    shell.appendChild(controls());
    shell.appendChild(state.tab === 'pre-token' ? boardTable() : liveTable());
    if (state.tab === 'pre-token') shell.appendChild(modelPanel());
    app.appendChild(shell);
    app.setAttribute('aria-busy', 'false');
    if (!dialog.isConnected) app.appendChild(dialog);
    if (state.selected) openDetail(state.selected);
  }

  readHash();
  render();
  window.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && dialog.open) dialog.close();
  });
})();
