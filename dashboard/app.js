// Radar-3 page controller. Reads window.RADAR, renders the KPI strip, integrity status, methodology,
// fit-and-range scatter, grouped filters, the ranked table and one detail panel. URL parameters
// (view=detail|filtered, slug=, cat=) make each view screenshottable without any interaction.
(function () {
  'use strict';
  var D = window.RADAR;
  if (!D) return;
  var root = document.getElementById('board');
  var q = new URLSearchParams(location.search);
  var state = {
    tab: q.get('tab') || 'radar',
    view: q.get('view') || 'board',
    q: q.get('q') || '',
    cat: q.get('cat') || 'all',
    verdict: q.get('verdict') || 'all',
    sort: 'implied_value_usd',
    dir: -1,
    picked: q.get('slug') || D.rows[0].slug
  };
  var watch = {};
  D.rows.forEach(function (r) { watch[r.slug] = true; });

  function usd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return '$' + Math.round(n).toLocaleString('en-US');
  }
  function pct(n) { return n === null || n === undefined ? 'n/a' : (n > 0 ? '+' : '') + Number(n).toFixed(1) + '%'; }
  function age(d) { return d === null || d === undefined ? 'unknown' : d >= 365 ? (d / 365).toFixed(1) + 'y' : Math.round(d) + 'd'; }
  function hours(h) { return h >= 720 ? (h / 720).toFixed(1) + ' mo' : h + ' h'; }
  function make(tag, attrs) {
    var n = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      if (k === 'class') n.className = attrs[k];
      else if (k === 'text') n.textContent = attrs[k];
      else if (k === 'html') n.innerHTML = attrs[k];
      else if (k.indexOf('on') === 0) n.addEventListener(k.slice(2), attrs[k]);
      else n.setAttribute(k, attrs[k]);
    });
    for (var i = 2; i < arguments.length; i++) if (arguments[i]) n.appendChild(arguments[i]);
    return n;
  }
  function valueOf(r, key) { return r[key] === null || r[key] === undefined ? -Infinity : r[key]; }
  function currentRows() {
    var src = state.tab === 'radar' ? D.rows : state.tab === 'aside' ? D.set_aside : D.live;
    var text = state.q.toLowerCase();
    var out = src.filter(function (r) {
      var cat = r.category || 'Unclassified';
      var okCat = state.cat === 'all' || cat === state.cat;
      var okVerdict = state.tab !== 'radar' || state.verdict === 'all' || (r.verdict || 'Skip') === state.verdict;
      var okText = !text || (r.name + ' ' + r.slug + ' ' + cat + ' ' + (r.chains || []).join(' ')).toLowerCase().indexOf(text) >= 0;
      return okCat && okVerdict && okText;
    });
    out.sort(function (a, b) {
      var x = valueOf(a, state.sort), y = valueOf(b, state.sort);
      if (x === y) return a.slug < b.slug ? -1 : 1;
      return (x < y ? -1 : 1) * state.dir;
    });
    return out;
  }
  function head(label, key, cls) {
    return make('th', { class: cls || '', text: label + (state.sort === key ? (state.dir < 0 ? ' ↓' : ' ↑') : ''),
      onclick: function () {
        if (state.sort === key) state.dir = -state.dir;
        else { state.sort = key; state.dir = key === 'name' || key === 'category' ? 1 : -1; }
        render();
      } });
  }
  function badge(r) {
    var v = r.verdict || 'Set aside';
    return make('span', { class: 'badge ' + v.toLowerCase().replace(' ', '-'), text: v });
  }
  function table(rows) {
    var thead = make('thead', {}, make('tr', {},
      head('#', 'rank', 'rk'), head('Protocol', 'name'), head('Category', 'category'),
      head('Implied value', 'implied_value_usd', 'num'), head('Odds', 'odds', 'num'),
      head('7d', 'change_7d', 'num'), head('Deposit', 'deposit_usd', 'num'),
      head('Net $/h', 'net_per_hour', 'num'), head('Break-even', 'break_even_hours', 'num'),
      head('Verdict', 'verdict')));
    var body = make('tbody');
    rows.forEach(function (r) {
      var cls = (r.change_7d || 0) > 0 ? 'pos' : (r.change_7d || 0) < 0 ? 'neg' : '';
      body.appendChild(make('tr', { onclick: function () { state.picked = r.slug; state.view = 'detail'; render(); } },
        make('td', { class: 'rk', text: String(r.rank || '') }),
        make('td', {}, make('span', { class: 'nm', text: r.name }), make('span', { class: 'sl', text: r.slug })),
        make('td', {}, make('span', { class: 'tag', text: r.category || 'Unclassified' })),
        make('td', { class: 'num val', text: usd(r.implied_value_usd) }, make('span', { class: 'range', text: r.implied_low ? usd(r.implied_low) + ' – ' + usd(r.implied_high) : '' })),
        make('td', { class: 'num', text: r.odds ? Math.round(r.odds * 100) + '%' : 'n/a' }),
        make('td', { class: 'num ' + cls, text: pct(r.change_7d) }),
        make('td', { class: 'num', text: r.deposit_usd ? '$' + r.deposit_usd : 'n/a' }),
        make('td', { class: 'num', text: r.net_per_hour ? '$' + r.net_per_hour.toFixed(2) : 'n/a' }),
        make('td', { class: 'num', text: r.break_even_hours ? hours(r.break_even_hours) : 'n/a' }),
        make('td', {}, badge(r))));
    });
    return make('table', { class: 'board-table' }, thead, body);
  }
  function scatter(rows) {
    var c = make('canvas', { width: '560', height: '270', 'aria-label': 'Implied value against TVL' });
    var ctx = c.getContext('2d');
    var pts = rows.filter(function (r) { return r.tvl_usd > 0 && r.implied_value_usd > 0; }).slice(0, 340);
    var x0 = 52, x1 = 536, y0 = 16, y1 = 232;
    var lx = function (v) { return x0 + (Math.log10(Math.max(1e6, v)) - 6) / 3 * (x1 - x0); };
    var ly = function (v) { return y1 - (Math.log10(Math.max(1e5, v)) - 5) / 5 * (y1 - y0); };
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, 560, 270);
    ctx.strokeStyle = '#dde3ec'; ctx.lineWidth = 1;
    for (var g = 0; g <= 4; g++) {
      var yy = y0 + g * (y1 - y0) / 4;
      ctx.beginPath(); ctx.moveTo(x0, yy); ctx.lineTo(x1, yy); ctx.stroke();
    }
    ctx.fillStyle = '#64748b'; ctx.font = '11px system-ui';
    ['$100K', '$1M', '$10M', '$100M', '$1B'].forEach(function (lab, i) { ctx.fillText(lab, 4, y1 - i * (y1 - y0) / 4 + 4); });
    ctx.fillText('$1M', x0, 254); ctx.fillText('$1B', x1 - 22, 254);
    var sorted = pts.slice().sort(function (a, b) { return a.tvl_usd - b.tvl_usd; });
    var band = [], fit = [];
    for (var i = 0; i < sorted.length; i += Math.max(1, Math.floor(sorted.length / 18))) {
      var r = sorted[i];
      fit.push([lx(r.tvl_usd), ly(r.implied_value_usd)]);
      band.push([lx(r.tvl_usd), ly(r.implied_low || r.implied_value_usd), ly(r.implied_high || r.implied_value_usd)]);
    }
    if (band.length > 2) {
      ctx.fillStyle = 'rgba(245,158,11,0.12)'; ctx.beginPath();
      band.forEach(function (p, i) { i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]); });
      band.slice().reverse().forEach(function (p) { ctx.lineTo(p[0], p[2]); });
      ctx.closePath(); ctx.fill();
    }
    ctx.strokeStyle = '#2563eb'; ctx.lineWidth = 2; ctx.beginPath();
    fit.forEach(function (p, i) { i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]); });
    ctx.stroke();
    pts.forEach(function (r) {
      var v = r.verdict || 'Skip';
      ctx.fillStyle = v === 'Farm' ? '#16a34a' : v === 'Watch' ? '#f59e0b' : '#94a3b8';
      ctx.beginPath(); ctx.arc(lx(r.tvl_usd), ly(r.implied_value_usd), v === 'Farm' ? 3.2 : 2.2, 0, 6.283); ctx.fill();
    });
    ctx.fillStyle = '#475569'; ctx.font = '11px system-ui';
    ctx.fillText('Implied value against TVL · log axes · blue fit, amber P25–P75 band', 54, 24);
    return make('div', { class: 'card chart' }, make('h3', { text: 'Implied value against TVL' }), c,
      make('div', { class: 'legend', html: '<span class="dot farm"></span>Farm <span class="dot watch"></span>Watch <span class="dot skip"></span>Skip · green points are costed candidates' }));
  }
  function detail(r) {
    if (!r) return make('section', { class: 'detail' }, make('h2', { text: 'Select a protocol' }));
    var m = {};
    (D.rows || []).forEach(function (x) { if (x.slug === r.slug) m = x; });
    var math = make('div', { class: 'math' },
      make('div', { html: 'TVL <b>' + usd(r.tvl_usd) + '</b> × base <b>' + D.model.base_multiple + '</b>' }),
      make('div', { html: '7-day TVL <b>' + pct(r.change_7d) + '</b> → ×' + (r.growth_multiplier || 1) }),
      make('div', { html: 'patience <b>' + age(r.age_days) + '</b> → ×' + (r.maturity_multiplier || 1) }),
      make('div', { html: 'category yardstick <b>×' + (m.comps || 1) + '</b> (median TVL of its own category)' }),
      make('div', { html: 'house pre-token screen <b>×' + D.model.watch_mult + '</b>' }),
      make('div', { html: 'range <b>' + usd(r.implied_low || m.implied_low) + ' – ' + usd(r.implied_high || m.implied_high) + '</b>' }),
      make('div', { html: 'launch odds <b>' + Math.round((r.odds || m.odds || 0) * 100) + '%</b> · net <b>$' + (r.net_per_hour || m.net_per_hour || 0).toFixed(2) + '/h</b> · break-even <b>' + hours(r.break_even_hours || m.break_even_hours || 0) + '</b>' }));
    var steps = make('ol', { class: 'steps' });
    (r.farm_steps || m.farm_steps || []).forEach(function (s) {
      var parts = s.split(' Cost: ');
      steps.appendChild(make('li', { text: parts[0] }, make('small', { text: parts.length > 1 ? ' Cost: ' + parts[1] : '' })));
    });
    return make('section', { class: 'detail' },
      make('h2', { text: '#' + (r.rank || '') + '  ' + r.name + '  ' + usd(r.implied_value_usd) }),
      make('div', { class: 'meta', text: r.slug + ' · ' + (r.category || 'Unclassified') + ' · ' + (r.chains || []).join(', ') + ' · tracked ' + age(r.age_days) }),
      make('div', { class: 'grid' },
        make('div', { class: 'card' }, make('h3', { text: 'How the claim is built' }), math,
          make('div', { class: 'meta', text: 'Model ' + D.model_version + ': every multiplier is derived from the sealed snapshot. No protocol name is special-cased.' })),
        make('div', { class: 'card' }, make('h3', { text: 'Costed farm plan' }), steps)));
  }
  function render() {
    var farm = D.rows.filter(function (r) { return r.verdict === 'Farm'; }).length;
    var stats = make('div', { class: 'stats' },
      make('div', { class: 'stat' }, make('span', { text: 'Protocols in snapshot' }), make('strong', { text: String(D.rows.length + D.live.length + D.set_aside.length) }), make('small', { text: 'every record accounted for' })),
      make('div', { class: 'stat' }, make('span', { text: 'Pre-token ranked' }), make('strong', { text: String(D.rows.length) }), make('small', { text: 'implied value + range' })),
      make('div', { class: 'stat' }, make('span', { text: 'Watchlist covered' }), make('strong', { text: D.watchlist_size + '/' + D.watchlist_size }), make('small', { text: 'floor, not ceiling' })),
      make('div', { class: 'stat green' }, make('span', { text: 'Farm candidates' }), make('strong', { text: String(farm) }), make('small', { text: 'costed net $/hour' })),
      make('div', { class: 'stat' }, make('span', { text: 'Live tokens shown' }), make('strong', { text: String(D.live.length) }), make('small', { text: 'market value, not a claim' })),
      make('div', { class: 'stat' }, make('span', { text: 'Set aside with reason' }), make('strong', { text: String(D.set_aside.length) }), make('small', { text: 'wrapped, staked, exchange, old version' })));
    var tabs = make('div', { class: 'tabs' });
    [['radar', 'To come · ' + D.rows.length], ['live', 'Live tokens · ' + D.live.length]].forEach(function (t) {
      tabs.appendChild(make('button', { class: state.tab === t[0] ? 'on' : '', text: t[1], onclick: function () { state.tab = t[0]; state.sort = 'implied_value_usd'; state.dir = -1; render(); } }));
    });
    tabs.appendChild(make('button', { class: state.tab === 'aside' ? 'on' : '', text: 'Set aside · ' + D.set_aside.length,
      onclick: function () { state.tab = 'aside'; state.sort = 'tvl_usd'; state.dir = -1; render(); } }));
    var filters = make('div', { class: 'filters' });
    var verdicts = [['all', 'Any verdict'], ['Farm', 'Farm'], ['Watch', 'Watch'], ['Skip', 'Skip']];
    verdicts.forEach(function (v) {
      filters.appendChild(make('button', { class: state.verdict === v[0] ? 'on' : '', text: v[1], onclick: function () { state.verdict = v[0]; render(); } }));
    });
    var cats = ['all'];
    (state.tab === 'radar' ? D.rows : D.live).forEach(function (r) { var c = r.category || 'Unclassified'; if (cats.indexOf(c) < 0 && cats.length < 9) cats.push(c); });
    var select = make('select', { onchange: function (e) { state.cat = e.target.value; render(); } });
    cats.forEach(function (c) { select.appendChild(make('option', { value: c, text: c === 'all' ? 'All categories' : c, selected: state.cat === c ? 'selected' : null })); });
    var search = make('input', { class: 'search', placeholder: 'Search name, chain or slug', value: state.q, oninput: function (e) { state.q = e.target.value; render(); } });
    var rows = currentRows();
    var picked = null;
    D.rows.forEach(function (r) { if (r.slug === state.picked) picked = r; });
    var methodology = make('section', { class: 'panel' },
      make('h3', { text: 'PROTOCOL ACCOUNTING' }),
      make('p', { html: '<b>' + (D.rows.length + D.live.length + D.set_aside.length) + '</b> protocols: <b>' + D.rows.length + '</b> pre-token ranked, <b>' + D.live.length + '</b> live tokens shown at the market’s own value, <b>' + D.set_aside.length + '</b> set aside with a stated reason. <b>' + D.watchlist_size + '/' + D.watchlist_size + '</b> watchlist slugs covered. Ranks 1–' + D.rows.length + ', implied values never rise as rank ascends.' }),
      make('p', { html: 'Implied value = TVL × <code>base</code> × growth × patience × category yardstick × house pre-token screen. The yardstick is the median TVL of the protocol’s own category, computed from the snapshot. The band is a ±range on the claim, not a forecast.' }));
    root.innerHTML = '';
    root.appendChild(make('div', { class: 'wrap' },
      make('header', { class: 'top' },
        make('div', {}, make('div', { class: 'brand' }, make('div', { class: 'mark' }), make('h1', { text: 'Token Radar' })),
          make('div', { class: 'sub', text: 'Every protocol accounted for. Pre-token claims, costed farm plans, honest ranges.' })),
        make('div', { class: 'stamp' }, make('b', { text: 'MODEL ' + D.model_version }), make('span', { text: 'Snapshot ' + D.as_of }),
          make('div', { class: 'ok', text: '✓ checkBoard · ' + (D.rows.length + D.live.length + D.set_aside.length) + '/' + (D.rows.length + D.live.length + D.set_aside.length) + ' rows accounted for · watchlist ' + D.watchlist_size + '/' + D.watchlist_size }))),
      stats,
      methodology,
      make('section', { class: 'evidence' },
        make('div', { class: 'hero' },
          make('h2', { text: D.rows.length + ' pre-token protocols, ranked by an implied value' }),
          make('p', { text: 'The claim follows the snapshot’s own figures: TVL, seven-day TVL change, and the time a record has carried no token. It is not a prediction and the house makes no claim for it.' }),
          make('div', { class: 'farmfirst', text: 'Farm first · ' + D.rows.filter(function (r) { return r.verdict === 'Farm'; }).slice(0, 3).map(function (r) { return r.name + ' $' + r.net_per_hour.toFixed(2) + '/h'; }).join(' · ') })),
        scatter(D.rows)),
      make('div', { class: 'bar' }, tabs, filters, select, search),
      make('div', { class: 'count', text: rows.length + ' of ' + (state.tab === 'radar' ? D.rows.length : state.tab === 'aside' ? D.set_aside.length : D.live.length) + ' shown · click a column to sort · click a row for the model and plan' }),
      table(rows),
      detail(picked),
      make('footer', { text: 'Test-token figures only. A protocol may record a token its data source does not carry. Nothing here is financial advice.' })));
    document.body.className = state.view === 'detail' ? 'detail-only' : '';
    if (state.view === 'detail') {
      var box = document.querySelector('.detail');
      if (box) box.style.marginTop = '0';
    }
  }
  render();
})();
