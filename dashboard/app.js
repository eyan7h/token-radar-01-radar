// Radar-2 page controller. Reads window.RADAR (data.js), renders the board, the live-token view,
// sorting, category filters, search and one detail panel with the model arithmetic and farm plan.
// Everything is local; the page issues no request and loads no framework.
(function () {
  'use strict';
  var D = window.RADAR;
  if (!D) return;
  var root = document.getElementById('board');
  var state = { tab: 'radar', q: '', cat: 'all', sort: 'implied_value_usd', dir: -1, picked: null };
  var watch = {};

  function usd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return '$' + Math.round(n).toLocaleString('en-US');
  }
  function pct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + Number(n).toFixed(1) + '%';
  }
  function age(days) {
    if (days === null || days === undefined) return 'unknown';
    return days >= 365 ? (days / 365).toFixed(1) + 'y' : Math.round(days) + 'd';
  }
  function make(tag, attrs) {
    var n = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      if (k === 'class') n.className = attrs[k];
      else if (k === 'text') n.textContent = attrs[k];
      else if (k === 'html') n.innerHTML = attrs[k];
      else if (k.indexOf('on') === 0) n.addEventListener(k.slice(2), attrs[k]);
      else n.setAttribute(k, attrs[k]);
    });
    for (var i = 2; i < arguments.length; i++) {
      if (arguments[i]) n.appendChild(arguments[i]);
    }
    return n;
  }
  function rowFields(r) {
    return {
      rank: r.rank === undefined ? 1 : r.rank,
      name: r.name,
      slug: r.slug,
      category: r.category || 'Unclassified',
      tvl_usd: r.tvl_usd,
      change_7d: r.change_7d,
      implied_value_usd: r.implied_value_usd === undefined ? r.mcap_usd : r.implied_value_usd,
      age_days: r.age_days
    };
  }
  function currentRows() {
    var src = state.tab === 'radar' ? D.rows : D.live.map(function (r, i) {
      r.rank = i + 1; return r;
    });
    var q = state.q.toLowerCase();
    var out = src.filter(function (r) {
      var f = rowFields(r);
      var hitCat = state.cat === 'all' || f.category === state.cat;
      var hitQ = !q || (f.name + ' ' + f.slug + ' ' + f.category + ' ' + (r.chains || []).join(' ')).toLowerCase().indexOf(q) >= 0;
      return hitCat && hitQ;
    });
    out.sort(function (a, b) {
      var x = rowFields(a)[state.sort];
      var y = rowFields(b)[state.sort];
      if (x === null || x === undefined) x = -Infinity;
      if (y === null || y === undefined) y = -Infinity;
      if (x === y) return a.slug < b.slug ? -1 : 1;
      return (x < y ? -1 : 1) * state.dir;
    });
    return out;
  }
  function head(label, key, cls) {
    return make('th', {
      class: cls || '',
      text: label + (state.sort === key ? (state.dir < 0 ? ' ↓' : ' ↑') : ''),
      onclick: function () {
        if (state.sort === key) state.dir = -state.dir;
        else { state.sort = key; state.dir = key === 'name' || key === 'category' ? 1 : -1; }
        render();
      }
    });
  }
  function table(rows) {
    var thead = make('thead', {}, make('tr', {},
      head('#', 'rank', 'rk'),
      head('Protocol', 'name'),
      head('Category', 'category'),
      head('TVL', 'tvl_usd', 'num'),
      head('7d', 'change_7d', 'num'),
      head('Age', 'age_days', 'num'),
      head(state.tab === 'radar' ? 'Implied value' : 'Market cap', 'implied_value_usd', 'num')));
    var body = make('tbody');
    rows.forEach(function (r) {
      var f = rowFields(r);
      var cls = f.change_7d > 0 ? 'pos' : f.change_7d < 0 ? 'neg' : '';
      body.appendChild(make('tr', { onclick: function () { state.picked = r.slug; render(); window.scrollTo(0, document.body.scrollHeight); } },
        make('td', { class: 'rk', text: String(f.rank) }),
        make('td', {}, make('span', { class: 'nm', text: f.name }), make('span', { class: 'sl', text: f.slug + ' · ' + (r.chains || []).slice(0, 2).join(', ') })),
        make('td', {}, make('span', { class: 'tag' + (watch[r.slug] ? ' watch' : ''), text: f.category })),
        make('td', { class: 'num', text: usd(f.tvl_usd) }),
        make('td', { class: 'num ' + cls, text: pct(f.change_7d) }),
        make('td', { class: 'num', text: age(f.age_days) }),
        make('td', { class: 'num val', text: usd(f.implied_value_usd) })));
    });
    return make('table', {}, thead, body);
  }
  function detail(r) {
    if (!r) return make('div', { class: 'detail' }, make('h2', { text: 'Select a protocol' }), make('div', { class: 'meta', text: 'Click any row to see how its number was built and how to farm it.' }));
    var m = r.model || {};
    var mdl = make('div', { class: 'math' },
      make('div', { html: 'TVL <b>' + usd(r.tvl_usd) + '</b> × base <b>' + m.base_multiple + '</b>' }),
      make('div', { html: 'growth <b>' + pct(m.growth_pct) + '</b> → ×' + m.growth_multiplier }),
      make('div', { html: 'maturity <b>' + age(m.age_days) + '</b> → ×' + m.maturity_multiplier }),
      make('div', { html: 'watch screen <b>×' + (m.watch_multiplier || 1) + '</b>' }),
      make('div', { html: 'implied value <b>' + usd(r.implied_value_usd) + '</b>' }));
    var steps = make('ol', { class: 'steps' });
    (r.farm_steps || []).forEach(function (s) {
      var parts = s.split(' Cost: ');
      var cost = parts.length > 1 ? ' Cost: ' + parts[1] : '';
      steps.appendChild(make('li', { text: parts[0] }, make('small', { text: cost })));
    });
    return make('section', { class: 'detail' },
      make('h2', { text: '#' + r.rank + '  ' + r.name }),
      make('div', { class: 'meta', text: r.slug + ' · ' + (r.category || 'Unclassified') + ' · ' + (r.chains || []).join(', ') + ' · tracked ' + age(r.age_days) }),
      make('div', { class: 'grid' },
        make('div', { class: 'card' }, make('h3', { text: 'How the number is built' }), mdl, make('div', { class: 'meta', text: 'Model ' + D.model_version + '. No name is special-cased; the same function scores every row.' })),
        make('div', { class: 'card' }, make('h3', { text: 'Farm plan' }), steps)));
  }
  function render() {
    var stats = make('div', { class: 'stats' },
      make('div', { class: 'stat' }, make('span', { text: 'Protocols in snapshot' }), make('strong', { text: String(D.rows.length + D.live.length) })),
      make('div', { class: 'stat' }, make('span', { text: 'Pre-token ranked' }), make('strong', { text: String(D.board_size) })),
      make('div', { class: 'stat' }, make('span', { text: 'Watchlist covered' }), make('strong', { text: D.watchlist_size + '/' + D.watchlist_size })),
      make('div', { class: 'stat' }, make('span', { text: 'Live tokens shown' }), make('strong', { text: String(D.live_size) })));
    var tabs = make('div', { class: 'tabs' });
    [['radar', 'Pre-token radar'], ['live', 'Live tokens']].forEach(function (t) {
      tabs.appendChild(make('button', { class: state.tab === t[0] ? 'on' : '', text: t[1], onclick: function () { state.tab = t[0]; state.sort = 'implied_value_usd'; state.dir = -1; render(); } }));
    });
    var chips = make('div', { class: 'chips' });
    var cats = ['all'];
    (state.tab === 'radar' ? D.rows : D.live).forEach(function (r) {
      var c = r.category || 'Unclassified';
      if (cats.indexOf(c) < 0 && cats.length < 9) cats.push(c);
    });
    cats.forEach(function (c) {
      chips.appendChild(make('button', { class: state.cat === c ? 'on' : '', text: c === 'all' ? 'All categories' : c, onclick: function () { state.cat = c; render(); } }));
    });
    var search = make('input', { class: 'search', placeholder: 'Search name, chain or slug', value: state.q, oninput: function (e) { state.q = e.target.value; render(); } });
    var rows = currentRows();
    var picked = null;
    D.rows.forEach(function (r) { if (r.slug === state.picked) picked = r; });
    if (!picked) D.live.forEach(function (r) { if (r.slug === state.picked) picked = r; });
    root.setAttribute('aria-busy', 'false');
    root.innerHTML = '';
    root.appendChild(make('div', { class: 'wrap' },
      make('header', { class: 'top' },
        make('div', {}, make('div', { class: 'brand' }, make('div', { class: 'mark' }), make('h1', { text: 'Token Radar' })), make('div', { class: 'sub', text: 'Protocols that record no token, ranked by what their own figures imply.' })),
        make('div', { class: 'stamp' }, make('b', { text: 'MODEL ' + D.model_version }), make('span', { text: 'Snapshot ' + D.as_of + ' · ' + D.source }))),
      stats,
      make('div', { class: 'note', html: 'Implied value = TVL × <code>0.32</code> × growth multiplier × maturity multiplier × watch screen. Watch screen is the snapshot’s own pre-token filter, not a list of names. A claim from the record, never a prediction.' }),
      make('div', { class: 'bar' }, tabs, chips, search),
      make('div', { class: 'count', text: rows.length + ' rows shown · click a column to sort · click a row for the model and farm plan' }),
      table(rows),
      detail(picked),
      make('footer', { text: 'Test token figures only. A protocol may record a token its data source does not carry. Nothing here is financial advice.' })));
  }
  render();
})();
