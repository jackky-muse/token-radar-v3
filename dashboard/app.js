// Token Radar v3 dashboard: renders window.RADAR (written by main.ts), no network.
(function () {
  var R = window.RADAR;
  if (!R) { document.getElementById('subtitle').textContent = '没有数据：请先运行 main.ts 生成 data.js。'; return; }
  var rows = R.rows;
  var live = R.live || [];
  var $ = function (id) { return document.getElementById(id); };

  function fmtUsd(n) {
    if (n == null) return '—';
    if (n >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (n >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (n >= 1e3) return '$' + (n / 1e3).toFixed(1) + 'K';
    return '$' + n;
  }
  function fmtPct(n) {
    if (n == null) return '—';
    return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  // ---- header ----
  $('subtitle').textContent = '数据快照：' + R.as_of + '（DefiLlama 冻结数据）· 模型 ' + R.model_version + ' · 隐含价值为模型估计';
  $('stats').innerHTML =
    '<div><b>' + R.board_size + '</b><span>上榜协议</span></div>' +
    '<div><b>' + R.watchlist_size + '</b><span>观察名单</span></div>' +
    '<div><b>' + R.early_size + '</b><span>名单外新发现</span></div>' +
    '<div><b>' + fmtUsd(rows[0].implied_value_usd) + '</b><span>榜首隐含价值</span></div>';

  // ---- category filter ----
  var cats = [];
  rows.forEach(function (r) { if (r.category && cats.indexOf(r.category) < 0) cats.push(r.category); });
  cats.sort();
  cats.forEach(function (c) {
    var o = document.createElement('option');
    o.value = c; o.textContent = c; $('cat').appendChild(o);
  });

  // ---- state ----
  var state = { q: '', cat: '', floor: 0, watchOnly: false, sort: 'rank', dir: 1, w: { size: 1, growth: 1, maturity: 1 } };

  function adjusted(r) {
    var v = r.implied_value_usd;
    v *= Math.pow(r.size_multiple, state.w.size - 1);
    v *= Math.pow(r.growth_multiplier, state.w.growth - 1);
    v *= Math.pow(r.maturity_multiplier, state.w.maturity - 1);
    return v;
  }

  function filtered() {
    var q = state.q.trim().toLowerCase();
    var out = rows.filter(function (r) {
      if (state.watchOnly && !r.watch) return false;
      if (state.cat && r.category !== state.cat) return false;
      if (r.tvl_usd < state.floor) return false;
      if (q) {
        var hay = (r.name + ' ' + (r.category || '') + ' ' + r.chains.join(' ')).toLowerCase();
        if (hay.indexOf(q) < 0) return false;
      }
      return true;
    });
    var key = state.sort;
    out = out.slice();
    out.sort(function (a, b) {
      var va, vb;
      if (key === 'rank') { va = a.rank; vb = b.rank; }
      else if (key === 'implied_value_usd') { va = adjusted(a); vb = adjusted(b); }
      else if (key === 'name' || key === 'category') { va = String(a[key] || ''); vb = String(b[key] || ''); }
      else if (key === 'chains') { va = a.chains.join(','); vb = b.chains.join(','); }
      else { va = a[key]; vb = b[key]; if (va == null) va = -Infinity; if (vb == null) vb = -Infinity; }
      if (va < vb) return -1 * state.dir;
      if (va > vb) return 1 * state.dir;
      return a.rank - b.rank;
    });
    return out;
  }

  function render() {
    var list = filtered();
    var sandboxOn = state.w.size !== 1 || state.w.growth !== 1 || state.w.maturity !== 1;
    var html = '';
    list.forEach(function (r, i) {
      var chg = r.change_7d == null ? '—' : '<span class="' + (r.change_7d >= 0 ? 'pos' : 'neg') + '">' + fmtPct(r.change_7d) + '</span>';
      html += '<tr data-slug="' + esc(r.slug) + '"><td>' + (sandboxOn ? (i + 1) : r.rank) + (r.watch ? ' <span class="watch">★</span>' : '') + '</td>' +
        '<td><b>' + esc(r.name) + '</b></td>' +
        '<td>' + esc(r.category || '—') + '</td>' +
        '<td>' + esc(r.chains.slice(0, 3).join(', ')) + (r.chains.length > 3 ? ' +' + (r.chains.length - 3) : '') + '</td>' +
        '<td>' + fmtUsd(r.tvl_usd) + '</td><td>' + chg + '</td>' +
        '<td><b>' + fmtUsd(Math.round(adjusted(r))) + '</b></td>' +
        '<td>' + r.readiness_score + '</td></tr>';
    });
    $('rows').innerHTML = html || '<tr><td colspan="8">没有符合条件的协议。</td></tr>';
    $('rowCount').textContent = '共 ' + list.length + ' 行（全部 ' + rows.length + ' 行）' +
      (sandboxOn ? ' · 沙盒已改权重，排名为试算结果' : '') + ' · ★ 为观察名单';
    var changed = 0;
    if (sandboxOn) {
      var top = list.slice(0, 10).map(function (r) { return r.slug; });
      var orig = rows.slice(0, 10).map(function (r) { return r.slug; });
      top.forEach(function (s) { if (orig.indexOf(s) < 0) changed++; });
    }
    $('sandboxNote').textContent = sandboxOn ? ('与原榜相比，前 10 名变化 ' + changed + ' 个') : '';
  }

  // ---- events ----
  $('q').addEventListener('input', function (e) { state.q = e.target.value; render(); });
  $('cat').addEventListener('change', function (e) { state.cat = e.target.value; render(); });
  $('floor').addEventListener('change', function (e) { state.floor = +e.target.value; render(); });
  $('watchOnly').addEventListener('change', function (e) { state.watchOnly = e.target.checked; render(); });
  document.querySelectorAll('th[data-sort]').forEach(function (th) {
    th.addEventListener('click', function () {
      var k = th.getAttribute('data-sort');
      if (state.sort === k) state.dir = -state.dir; else { state.sort = k; state.dir = (k === 'name' || k === 'category' || k === 'chains') ? 1 : -1; }
      render();
    });
  });
  function bindSlider(id, key, label) {
    $(id).addEventListener('input', function (e) {
      state.w[key] = parseFloat(e.target.value);
      $(label).textContent = state.w[key].toFixed(2);
      render();
    });
  }
  bindSlider('wSize', 'size', 'wSizeV');
  bindSlider('wGrowth', 'growth', 'wGrowthV');
  bindSlider('wMat', 'maturity', 'wMatV');
  $('resetBtn').addEventListener('click', function () {
    state.w = { size: 1, growth: 1, maturity: 1 };
    $('wSize').value = 1; $('wGrowth').value = 1; $('wMat').value = 1;
    $('wSizeV').textContent = '1.00'; $('wGrowthV').textContent = '1.00'; $('wMatV').textContent = '1.00';
    render();
  });
  $('exportBtn').addEventListener('click', function () {
    var blob = new Blob([JSON.stringify({ rows: rows }, null, 2)], { type: 'application/json' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'board.json';
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  });

  // ---- detail modal ----
  $('rows').addEventListener('click', function (e) {
    var tr = e.target.closest('tr[data-slug]');
    if (!tr) return;
    var r = null;
    rows.forEach(function (x) { if (x.slug === tr.getAttribute('data-slug')) r = x; });
    if (!r) return;
    var mat = r.maturity_multiplier / 1.15;
    var gro = Math.min(Math.max(r.growth_multiplier, 0.36), 2.6);
    var g = (gro - 0.36) / (2.6 - 0.36);
    var s = Math.min(Math.max((Math.log10(r.tvl_usd) - Math.log10(5e6)) / (Math.log10(2.7e9) - Math.log10(5e6)), 0), 1);
    var c = Math.min(r.chains.length, 4) / 4;
    var bar = function (label, v) {
      return '<div>' + label + ' ' + Math.round(v * 100) + '%</div><div class="bar"><i style="width:' + Math.round(v * 100) + '%"></i></div>';
    };
    var steps = r.farm_steps.map(function (st) { return '<li>' + esc(st) + '</li>'; }).join('');
    var risks = r.risks.length ? '<h3>风险提示</h3><ul class="risks">' + r.risks.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>' : '';
    $('modalBody').innerHTML =
      '<h2>' + esc(r.name) + (r.watch ? ' <span class="watch">★观察名单</span>' : '') + '</h2>' +
      '<p>' + esc(r.category || '未分类') + ' · ' + esc(r.chains.join('、')) + ' · 上线 ' + (r.age_days == null ? '未知' : r.age_days + ' 天') + '</p>' +
      '<div class="kv">' +
      '<div><b>' + fmtUsd(r.implied_value_usd) + '</b><span>隐含价值</span></div>' +
      '<div><b>' + fmtUsd(r.tvl_usd) + '</b><span>TVL</span></div>' +
      '<div><b>' + fmtPct(r.change_7d) + '</b><span>7 日变化</span></div>' +
      '<div><b>' + r.readiness_score + ' / 100</b><span>发币准备度</span></div>' +
      '<div><b>$' + r.farm_gas_usd + '</b><span>参与计划 Gas 约</span></div>' +
      '<div><b>$' + r.farm_capital_usd + ' · ' + r.farm_hold_days + ' 天</b><span>需持有资金与天数</span></div>' +
      '</div>' +
      '<h3>价值拆解</h3><p>TVL ' + fmtUsd(r.tvl_usd) + ' × 规模倍数 ' + r.size_multiple + ' × 增长倍数 ' + r.growth_multiplier + ' × 成熟度倍数 ' + r.maturity_multiplier + ' ＝ ' + fmtUsd(r.implied_value_usd) + '</p>' +
      '<h3>发币准备度构成</h3>' + bar('成熟度', mat) + bar('增长', g) + bar('规模', s) + bar('链多样性', c) +
      '<h3>参与计划（每步带成本）</h3><ol>' + steps + '</ol>' +
      '<p class="verdict">' + esc(r.farm_verdict) + '</p>' + risks;
    $('modal').hidden = false;
  });
  $('modalClose').addEventListener('click', function () { $('modal').hidden = true; });
  $('modal').addEventListener('click', function (e) { if (e.target === $('modal')) $('modal').hidden = true; });

  // ---- tabs ----
  document.querySelectorAll('.tab').forEach(function (t) {
    t.addEventListener('click', function () {
      document.querySelectorAll('.tab').forEach(function (x) { x.classList.remove('active'); });
      t.classList.add('active');
      var tab = t.getAttribute('data-tab');
      $('tab-board').hidden = tab !== 'board';
      $('tab-live').hidden = tab !== 'live';
      $('tab-model').hidden = tab !== 'model';
    });
  });

  // ---- live tab ----
  $('liveRows').innerHTML = live.map(function (r, i) {
    return '<tr><td>' + (i + 1) + '</td><td><b>' + esc(r.name) + '</b></td><td>' + esc(r.category || '—') + '</td><td>' + fmtUsd(r.tvl_usd) + '</td><td>' + fmtUsd(r.mcap_usd) + '</td><td>' + fmtPct(r.change_7d) + '</td></tr>';
  }).join('');

  // ---- model tab ----
  var m = R.model;
  var tiers = m.size_tiers.map(function (t) {
    return (t.max_tvl_usd === Infinity ? '10 亿美元以上' : '低于 ' + fmtUsd(t.max_tvl_usd)) + ' → ' + t.multiple;
  }).join('；');
  $('modelText').innerHTML = '隐含价值 ＝ TVL × 规模倍数 × 增长倍数 × 成熟度倍数。规模倍数按 TVL 分档：' + esc(tiers) +
    '。增长倍数 ＝ 1 ＋ ' + m.growth_weight + ' × 7 日 TVL 变化（变化先截断到 ' + m.growth_floor_pct + '% 至 +' + m.growth_cap_pct + '%，缺失按 0 计）。' +
    '成熟度倍数 ＝ ' + m.maturity_floor + ' ＋ ' + m.maturity_slope + ' ×（上线天数 ÷ ' + m.maturity_days + '，上限 ' + m.maturity_days + ' 天，未知上线时间按 ' + m.unknown_age_days + ' 天计）。';
  var v = R.validation;
  $('validMethod').textContent = v.method + '（共 ' + v.rows + ' 行参与验证）';
  function miniTable(head, bodyRows) {
    return '<table class="mini"><thead><tr>' + head.map(function (h) { return '<th>' + h + '</th>'; }).join('') + '</tr></thead><tbody>' + bodyRows + '</tbody></table>';
  }
  var loto = v.leave_one_term_out.map(function (f) {
    return '<tr><td>' + esc(f.name) + '</td><td>' + f.spearman.toFixed(3) + '</td><td>' + Math.round(f.top10_overlap * 100) + '%</td><td>' + esc(f.detail) + '</td></tr>';
  }).join('');
  var sens = v.sensitivity.map(function (f) {
    return '<tr><td>' + esc(f.name) + '</td><td>' + f.spearman.toFixed(3) + '</td><td>' + Math.round(f.top10_overlap * 100) + '%</td><td>' + esc(f.detail) + '</td></tr>';
  }).join('');
  var boot = v.bootstrap_top10.map(function (b) {
    return '<tr><td>' + esc(b.name) + '</td><td>' + b.mean_rank.toFixed(1) + '</td><td>' + b.p5_rank + '–' + b.p95_rank + '</td><td>' + Math.round(b.stay_rate * 100) + '%</td></tr>';
  }).join('');
  $('validTables').innerHTML =
    '<h3>留一法：去掉一个模型倍数，排名变多少？</h3>' + miniTable(['去掉的项', 'Spearman 秩相关', '前 10 重合', '说明'], loto) +
    '<h3>刀切法：逐个拿掉前 20 名协议</h3><p>前 10 名平均保留 ' + Math.round(v.jackknife_top10_retention * 100) + '%。</p>' +
    '<h3>留出法：200 次随机抽掉 20% 数据复算，前 10 名稳不稳？</h3>' + miniTable(['协议', '平均排名', '排名 90% 区间', '留在前 10 的概率'], boot) +
    '<h3>敏感性：常数上下浮动 20%</h3>' + miniTable(['改动', 'Spearman 秩相关', '前 10 重合', '说明'], sens);
  $('validVerdict').textContent = v.verdict;

  render();
})();
