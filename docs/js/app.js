/* Painel de óbitos por neoplasias em Sobral. Sem dependências além de Leaflet e Chart.js (pasta vendor). */
(function () {
  'use strict';

  var fmt = new Intl.NumberFormat('pt-BR');
  var fmt1 = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  var $ = function (s, el) { return (el || document).querySelector(s); };
  var css = function (n) { return getComputedStyle(document.documentElement).getPropertyValue(n).trim(); };
  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

  var state = { view: 'bairro', periodo: 'all', sel: null, rank: 'geral' };
  var D, GJ, map, layers = {}, polys = {}, byId = {}, charts = [], curBreaks = [];

  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function pct(a, b) { var v = 100 * a / b; return (v > 0 && v < 0.1) ? '<0,1%' : fmt1.format(v) + '%'; }
  function sum(a) { return a.reduce(function (x, y) { return x + y; }, 0); }
  function colors() {
    return { ink: css('--ink'), ink2: css('--ink2'), line: css('--line'), surface: css('--surface'), s1: css('--s1'), s2: css('--s2'),
      muted: css('--muted-bar'), accent: css('--accent'), q0: css('--q0'), ctx: css('--ctx'),
      ramp: ['--r1', '--r2', '--r3', '--r4', '--r5'].map(css) };
  }

  /* ---------- valores do mapa ---------- */
  /* Por privacidade, os dados por área vêm agregados em 2 quinquênios e no total de 10 anos.
     Códigos: -1 = de 1 a 4 óbitos ("menos de 5"); -2 = não divulgado (supressão complementar). */
  var PER = { all: { k: 'tot', txt: '2016 a 2025' }, p1: { k: 'p1', txt: '2016 a 2020' }, p2: { k: 'p2', txt: '2021 a 2025' } };
  function val(p) { return p[PER[state.periodo].k]; }
  function sk(v) { return v >= 0 ? v : (v === -1 ? 0.5 : -1); } /* valor só para ordenar */
  function txtN(v, curto) {
    if (v === -1) return curto ? '<5' : 'menos de 5 óbitos';
    if (v === -2) return curto ? '—' : 'não divulgado';
    return curto ? fmt.format(v) : fmt.format(v) + (v === 1 ? ' óbito' : ' óbitos');
  }
  function areas() { return GJ.features.filter(function (f) { return f.properties.tipo === state.view; }); }

  function computeBreaks() {
    var vals = [];
    areas().forEach(function (f) {
      if (state.periodo === 'all') vals.push(f.properties.tot);
      else { vals.push(f.properties.p1); vals.push(f.properties.p2); } /* os dois quinquênios juntos, para as cores serem comparáveis */
    });
    vals = vals.filter(function (v) { return v >= 5; }).sort(function (a, b) { return a - b; });
    var q = function (p) { return vals[Math.min(vals.length - 1, Math.floor(p * vals.length))]; };
    var out = [];
    [0.25, 0.5, 0.75].forEach(function (p) { var v = q(p); /* 4 classes de 5 ou mais + "menos de 5" = 5 cores da rampa */ if (!out.length || v > out[out.length - 1]) out.push(v); });
    curBreaks = out;
  }
  function classOf(v) {
    if (v === -1 || v === -2) return v;
    if (v <= 0) return 0;
    for (var i = 0; i < curBreaks.length; i++) if (v <= curBreaks[i]) return i + 1;
    return curBreaks.length + 1;
  }
  function colorFor(k) {
    var c = colors();
    if (k === 0) return c.q0;
    if (k === -1) return c.ramp[0];
    if (k === -2) return c.ctx;
    var n = curBreaks.length + 1;
    var idx = n === 1 ? 3 : 1 + Math.round((k - 1) * 3 / (n - 1));
    return c.ramp[idx];
  }

  /* ---------- mapa ---------- */
  function styleFor(f) {
    var p = f.properties, c = colors();
    if (p.tipo === 'contexto') return { fillColor: c.ctx, fillOpacity: 0.55, color: c.ink2, weight: 1, dashArray: '4 3' };
    var sel = state.sel === p.id;
    return { fillColor: colorFor(classOf(val(p))), fillOpacity: 1, color: sel ? c.ink : c.surface, weight: sel ? 3 : 1 };
  }
  function tipHtml(p) {
    if (p.tipo === 'contexto') return '<b>Sede de Sobral</b><br><span>Clique para ver os bairros</span>';
    var v = val(p), when = PER[state.periodo].txt;
    return '<b>' + esc(p.nome) + '</b><br><span>' + txtN(v) + ' · ' + when + '</span>';
  }
  function buildLayer(tipos) {
    var feats = GJ.features.filter(function (f) { return tipos.indexOf(f.properties.tipo) >= 0; });
    var g = L.geoJSON({ type: 'FeatureCollection', features: feats }, {
      style: styleFor,
      onEachFeature: function (f, layer) {
        var p = f.properties;
        polys[p.id] = layer;
        layer.bindTooltip(function () { return tipHtml(p); }, { sticky: true, direction: 'top', className: 'tip', opacity: 1 });
        layer.on('click', function () {
          if (p.tipo === 'contexto') { setView('bairro'); return; }
          select(p.id, false);
        });
        layer.on('mouseover', function () { if (p.tipo !== 'contexto') layer.setStyle({ weight: 3, color: colors().ink }); });
        layer.on('mouseout', function () { layer.setStyle(styleFor(f)); });
      }
    });
    return g;
  }
  function initMap() {
    map = L.map('map', { zoomSnap: 0.25, zoomControl: true, attributionControl: false, minZoom: 8, maxZoom: 16 });
    layers.bairro = buildLayer(['bairro']);
    layers.distrito = buildLayer(['distrito', 'contexto']);
    L.control.attribution({ prefix: false }).addAttribution('Limites de bairros e distritos de Sobral').addTo(map);
    showLayer();
  }
  function showLayer() {
    ['bairro', 'distrito'].forEach(function (k) { if (map.hasLayer(layers[k])) map.removeLayer(layers[k]); });
    layers[state.view].addTo(map);
    map.invalidateSize();
    map.fitBounds(layers[state.view].getBounds(), { padding: [10, 10] });
  }
  function restyle() {
    computeBreaks();
    layers[state.view].setStyle(styleFor);
    if (state.sel && polys[state.sel] && polys[state.sel].bringToFront) polys[state.sel].bringToFront();
    renderLegend(); renderList(); renderPanel();
  }

  function renderLegend() {
    var c = colors(), items = [];
    items.push('<li><i style="background:' + c.q0 + '"></i>0</li>');
    items.push('<li><i style="background:' + c.ramp[0] + '"></i>Menos de 5</li>');
    var lo = 5;
    for (var i = 0; i <= curBreaks.length; i++) {
      var hi = curBreaks[i], k = i + 1;
      var label = i < curBreaks.length ? (lo === hi ? fmt.format(lo) : fmt.format(lo) + ' a ' + fmt.format(hi)) : fmt.format(lo) + ' ou mais';
      items.push('<li><i style="background:' + colorFor(k) + '"></i>' + label + '</li>');
      if (i < curBreaks.length) lo = hi + 1;
    }
    if (areas().some(function (f) { return val(f.properties) === -2; })) items.push('<li><i style="background:' + c.ctx + '"></i>Não divulgado</li>');
    if (state.view === 'distrito') items.push('<li><i class="ctx"></i>Sede (ver bairros)</li>');
    $('#legend').innerHTML = items.join('');
    var when = 'em ' + PER[state.periodo].txt;
    $('#map-sub').textContent = 'Número de óbitos por ' + (state.view === 'bairro' ? 'bairro da sede' : 'distrito ou localidade') + ' de residência, ' + when + '.';
  }

  /* ---------- painel e lista ---------- */
  function sorted() {
    return areas().slice().sort(function (a, b) { return sk(val(b.properties)) - sk(val(a.properties)) || a.properties.nome.localeCompare(b.properties.nome, 'pt-BR'); });
  }
  function select(id, fromList) {
    state.sel = id;
    var f = byId[id];
    if (f && f.properties.tipo !== state.view && f.properties.tipo !== 'contexto') { state.view = f.properties.tipo; syncControls(); showLayer(); }
    restyle();
    var lyr = polys[id];
    if (lyr && fromList) { var b = lyr.getBounds(); if (!map.getBounds().contains(b)) map.fitBounds(b.pad(1.5), { maxZoom: 14 }); }
  }
  function renderPanel() {
    var el = $('#panel'), f = state.sel && byId[state.sel];
    if (!f) { el.innerHTML = '<p class="hint">Clique em uma área do mapa ou em um nome da lista para comparar os dois quinquênios.</p>'; return; }
    var p = f.properties, v = val(p), list = sorted(), N = list.length;
    var pos = list.findIndex(function (x) { return x.properties.id === p.id; }) + 1;
    var when = PER[state.periodo].txt;
    var meta = v >= 5 ? pos + 'º entre ' + N + (p.tipo === 'bairro' ? ' bairros' : ' áreas') + ' · ' : (v === 0 ? 'Sem óbitos neste período · ' : '');
    var tot = D.mapa.localizados;
    meta += p.tot >= 5 ? pct(p.tot, tot) + ' dos óbitos com localização no mapa (2016 a 2025)' : 'Menos de 5 óbitos em 2016 a 2025';
    var qs = [p.p1, p.p2], rot = ['2016 a 2020', '2021 a 2025'];
    var max = Math.max.apply(null, qs.concat([5])), W = 320, H = 96, bw = 90, gap = 50, base = 74, c = colors(), bars = '';
    qs.forEach(function (n, i) {
      var h = n >= 0 ? Math.round((n / max) * 52) : (n === -1 ? Math.round((4 / max) * 52) : 0), x = 45 + i * (bw + gap);
      var on = state.periodo === 'all' || PER[state.periodo].k === ['p1', 'p2'][i];
      if (n !== -2) bars += '<rect x="' + x + '" y="' + (base - h) + '" width="' + bw + '" height="' + Math.max(h, 1) + '" rx="3" fill="' + (on ? c.accent : c.muted) + '"' + (n === -1 ? ' fill-opacity="0.45"' : '') + '></rect>';
      bars += '<text class="v" x="' + (x + bw / 2) + '" y="' + (base - h - 4) + '" text-anchor="middle">' + txtN(n, true) + '</text>' +
        '<text x="' + (x + bw / 2) + '" y="' + (base + 13) + '" text-anchor="middle">' + rot[i] + '</text>';
    });
    el.innerHTML = '<div class="p-tipo">' + (p.tipo === 'bairro' ? 'Bairro da sede' : 'Distrito ou localidade') + '</div>' +
      '<div class="p-nome">' + esc(p.nome) + '</div>' +
      '<div class="p-val"><b>' + (v >= 0 ? fmt.format(v) : txtN(v, true)) + '</b><span>' + (v >= 0 ? (v === 1 ? 'óbito' : 'óbitos') : (v === -1 ? 'óbitos' : '')) + ' · ' + when + '</span></div>' +
      '<div class="p-meta">' + meta + '</div>' +
      '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Óbitos em ' + esc(p.nome) + ': 2016 a 2020, ' + txtN(p.p1) + '; 2021 a 2025, ' + txtN(p.p2) + '.">' + bars + '</svg>' +
      (p.p1 === -2 || p.p2 === -2 ? '<p class="p-meta">Um dos períodos não é divulgado para que o outro, com menos de 5 óbitos, não possa ser calculado pela diferença.</p>' : '');
  }
  function renderList() {
    var list = sorted().slice(0, 10), max = Math.max(1, sk(val(list[0].properties)));
    $('#toplist').innerHTML = list.map(function (f, i) {
      var p = f.properties, v = val(p);
      return '<li><button type="button" data-id="' + p.id + '"' + (state.sel === p.id ? ' aria-current="true"' : '') + '>' +
        '<span class="rk">' + (i + 1) + '</span><span class="nm">' + esc(p.nome) + '</span>' +
        '<span class="bar"><i style="width:' + Math.round(100 * Math.max(0, sk(v)) / max) + '%"></i></span><span class="vl">' + txtN(v, true) + '</span></button></li>';
    }).join('');
  }

  /* ---------- controles ---------- */
  function syncControls() {
    $('#v-bairro').setAttribute('aria-pressed', state.view === 'bairro');
    $('#v-distrito').setAttribute('aria-pressed', state.view === 'distrito');
  }
  function setView(v) {
    if (state.view === v) return;
    state.view = v; state.sel = null; syncControls(); showLayer(); restyle();
  }
  function initControls() {
    var s = $('#periodo');
    s.innerHTML = '<option value="all">2016 a 2025 (soma)</option><option value="p1">2016 a 2020</option><option value="p2">2021 a 2025</option>';
    s.addEventListener('change', function () { state.periodo = s.value; restyle(); });
    $('#v-bairro').addEventListener('click', function () { setView('bairro'); });
    $('#v-distrito').addEventListener('click', function () { setView('distrito'); });
    $('#toplist').addEventListener('click', function (e) { var b = e.target.closest('button[data-id]'); if (b) select(b.dataset.id, true); });
    $('#r-geral').addEventListener('click', function () { state.rank = 'geral'; renderRank(); });
    $('#r-prem').addEventListener('click', function () { state.rank = 'prem'; renderRank(); });
  }

  /* ---------- indicadores e textos ---------- */
  function renderKpis() {
    var M = D.municipio, T = D.total_obitos, masc = sum(M.masc), fem = sum(M.fem), prem = sum(M.prem), pul = sum(M.pulmao);
    var anosPulmao1 = D.ranking.every(function (r) { return r.itens[0].cid === 'C34'; });
    $('#k1n').textContent = fmt.format(T);
    $('#k1s').textContent = 'média de ' + fmt.format(Math.round(T / D.anos.length)) + ' por ano';
    $('#k2n').textContent = fmt.format(prem);
    $('#k2s').textContent = pct(prem, T) + ' do total';
    $('#k3n').textContent = 'Pulmão e brônquios';
    $('#k3s').textContent = (anosPulmao1 ? '1º lugar em todos os 10 anos · ' : '') + fmt.format(pul) + ' óbitos (' + pct(pul, T) + ')';
    $('#k4n').textContent = pct(masc, T).replace('%', '') + ' / ' + pct(fem, T).replace('%', '') + '%';
    $('#k4s').textContent = fmt.format(masc) + ' homens e ' + fmt.format(fem) + ' mulheres';
    var m = D.mapa, nl = m.nao_localizados;
    $('#map-note').textContent = fmt.format(nl) + ' óbitos (' + pct(nl, T) + ') não aparecem no mapa: ' + fmt.format(m.sem_bairro) + ' sem bairro informado na declaração e ' +
      fmt.format(nl - m.sem_bairro) + ' em localidades sem limite cadastrado. Os números do mapa somam ' + fmt.format(m.localizados) + '.';
    var picoI = M.total.indexOf(Math.max.apply(null, M.total));
    $('#notes').innerHTML = [
      '<li><b>São números absolutos, não taxas.</b> Bairros com mais moradores tendem a ter mais óbitos. Para comparar áreas é preciso dividir pela população de cada uma, que este painel ainda não traz.</li>',
      '<li><b>Por que o mapa não mostra cada ano.</b> Por bairro há poucos óbitos por ano, e um número muito pequeno numa área pequena pode identificar a pessoa. Por isso o mapa usa períodos de 5 anos e o total, e valores de 1 a 4 aparecem como \u201cmenos de 5\u201d. Quando um período tem menos de 5, o outro período da mesma área também é omitido, para que ele não possa ser calculado pela diferença com o total. A série ano a ano aparece só para o município inteiro.</li>',
      '<li><b>O que ficou fora do mapa.</b> ' + fmt.format(nl) + ' óbitos (' + pct(nl, T) + ') não têm bairro ou estão em localidades sem limite no mapa. Eles entram em todos os gráficos.</li>',
      '<li><b>Mortalidade prematura</b> são as mortes entre 30 e 69 anos, faixa usada pelo Ministério da Saúde para acompanhar doenças crônicas.</li>',
      '<li><b>Série anual.</b> O maior número foi em ' + D.anos[picoI] + ' (' + fmt.format(M.total[picoI]) + ' óbitos). O número de óbitos também depende de quantas pessoas vivem e envelhecem na cidade.</li>',
      '<li><b>Local de residência.</b> Os óbitos são contados no bairro onde a pessoa morava, não onde morreu.</li>'
    ].join('');
  }

  function renderAreasTable() {
    var rows = GJ.features.filter(function (f) { return f.properties.tipo !== 'contexto'; })
      .sort(function (a, b) { return sk(b.properties.tot) - sk(a.properties.tot) || a.properties.nome.localeCompare(b.properties.nome, 'pt-BR'); });
    var head = '<tr><th>Área</th><th>Tipo</th><th>2016 a 2020</th><th>2021 a 2025</th><th>Total</th></tr>';
    var body = rows.map(function (f) {
      var p = f.properties;
      return '<tr><td>' + esc(p.nome) + '</td><td>' + (p.tipo === 'bairro' ? 'Bairro' : 'Distrito/localidade') + '</td>' +
        '<td>' + txtN(p.p1, true) + '</td><td>' + txtN(p.p2, true) + '</td><td><b>' + txtN(p.tot, true) + '</b></td></tr>';
    }).join('');
    $('#tabela-areas').innerHTML = '<thead>' + head + '</thead><tbody>' + body + '</tbody>';
  }

  /* ---------- ranking por causa ---------- */
  var CAUSA_COR = { C34: '--pet-azul', C16: '--pet-laranja', C50: '--pet-vermelho', C61: '--pet-verde' }; /* cores do PET */
  function causaCor(cid) { var v = CAUSA_COR[cid]; return !v ? 'transparent' : (v.charAt(0) === '-' ? css(v) : v); }
  function renderRank() {
    $('#r-geral').setAttribute('aria-pressed', state.rank === 'geral');
    $('#r-prem').setAttribute('aria-pressed', state.rank === 'prem');
    var R = state.rank === 'geral' ? D.ranking : D.ranking_prematuro;
    var head = '<tr><th></th>' + R.map(function (r) { return '<th>' + r.ano + '</th>'; }).join('') + '</tr>';
    var body = '';
    for (var i = 0; i < 5; i++) {
      body += '<tr><td class="pos">' + (i + 1) + 'º</td>' + R.map(function (r) {
        var it = r.itens[i];
        return '<td style="border-left-color:' + causaCor(it.cid) + '">' + esc(it.nome) + '<br><b>' + it.n + '</b></td>';
      }).join('') + '</tr>';
    }
    $('#rank').innerHTML = '<thead>' + head + '</thead><tbody>' + body + '</tbody>';
    var key = [['C34', 'Pulmão e brônquios'], ['C16', 'Estômago'], ['C50', 'Mama'], ['C61', 'Próstata']];
    $('#causes-key').innerHTML = key.map(function (k) { return '<li><i style="background:' + causaCor(k[0]) + '"></i>' + k[1] + '</li>'; }).join('');
  }

  /* ---------- gráficos ---------- */
  var barLabels = {
    id: 'barLabels',
    afterDatasetsDraw: function (chart, args, opt) {
      if (!opt || !opt.mode) return;
      var ctx = chart.ctx, horiz = chart.options.indexAxis === 'y';
      ctx.save(); ctx.fillStyle = opt.color; ctx.font = '600 11.5px ' + opt.font;
      if (opt.mode === 'totals') {
        chart.getDatasetMeta(chart.data.datasets.length - 1).data.forEach(function (bar, i) {
          ctx.textAlign = 'center'; ctx.textBaseline = 'bottom'; ctx.fillText(fmt.format(opt.totals[i]), bar.x, bar.y - 5);
        });
      } else {
        chart.getDatasetMeta(0).data.forEach(function (bar, i) {
          if (horiz) { ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillText(opt.labels[i], bar.x + 6, bar.y); }
          else { ctx.textAlign = 'center'; ctx.textBaseline = 'bottom'; ctx.fillText(opt.labels[i], bar.x, bar.y - 5); }
        });
      }
      ctx.restore();
    }
  };
  function mk(id, cfg) { charts.push(new Chart(document.getElementById(id), cfg)); }
  function idadeRotulo(t) {
    if (t.indexOf('<') === 0) return 'Menos de 1';
    if (t.indexOf('e+') > 0) return t.replace(' e+', ' ou mais');
    return t.replace(/a$/, '').split('-').map(function (n) { return String(parseInt(n, 10)); }).join(' a ');
  }
  function renderCharts() {
    charts.forEach(function (c) { c.destroy(); }); charts = [];
    var c = colors(), font = css('--font-body'), M = D.municipio, anos = D.anos;
    Chart.defaults.font.family = font; Chart.defaults.font.size = 12; Chart.defaults.color = c.ink2;
    Chart.defaults.animation = reduce ? false : { duration: 400 };
    var grid = { color: c.line, drawTicks: false }, noGrid = { display: false };
    var tipBase = { backgroundColor: c.surface, titleColor: c.ink, bodyColor: c.ink, borderColor: c.line, borderWidth: 1, padding: 10, boxPadding: 4 };
    var lab = function (labels) { return { mode: 'value', labels: labels, color: c.ink, font: font }; };

    mk('c-anual', { type: 'bar',
      data: { labels: anos, datasets: [
        { label: 'Homens', data: M.masc, backgroundColor: c.s1, borderColor: c.surface, borderWidth: 2, borderRadius: 3, stack: 's' },
        { label: 'Mulheres', data: M.fem, backgroundColor: c.s2, borderColor: c.surface, borderWidth: 2, borderRadius: 3, stack: 's' }] },
      options: { responsive: true, maintainAspectRatio: false,
        scales: { x: { stacked: true, grid: noGrid }, y: { stacked: true, beginAtZero: true, grace: '10%', grid: grid, border: { display: false }, ticks: { padding: 6 } } },
        plugins: { legend: { position: 'top', align: 'start', labels: { boxWidth: 12, boxHeight: 12, usePointStyle: false, color: c.ink } },
          tooltip: Object.assign({}, tipBase, { callbacks: { footer: function (items) { return 'Total: ' + fmt.format(M.total[items[0].dataIndex]); } } }),
          barLabels: { mode: 'totals', totals: M.total, color: c.ink, font: font } } },
      plugins: [barLabels] });

    mk('c-prem', { type: 'bar',
      data: { labels: anos, datasets: [{ label: 'Óbitos prematuros', data: M.prem, backgroundColor: c.accent, borderRadius: 3 }] },
      options: { responsive: true, maintainAspectRatio: false,
        scales: { x: { grid: noGrid }, y: { beginAtZero: true, grace: '12%', grid: grid, border: { display: false }, ticks: { padding: 6 } } },
        plugins: { legend: { display: false },
          tooltip: Object.assign({}, tipBase, { callbacks: { label: function (it) { return fmt.format(it.raw) + ' óbitos (' + pct(it.raw, M.total[it.dataIndex]) + ' do ano)'; } } }),
          barLabels: lab(M.prem.map(String)) } },
      plugins: [barLabels] });

    var fx = D.faixa_etaria, prem = ['30-39a', '40-49a', '50-59a', '60-69a'];
    mk('c-idade', { type: 'bar',
      data: { labels: fx.map(function (r) { return idadeRotulo(r[0]); }),
        datasets: [{ data: fx.map(function (r) { return r[1]; }), borderRadius: 3,
          backgroundColor: fx.map(function (r) { return prem.indexOf(r[0]) >= 0 ? c.accent : c.muted; }) }] },
      options: { indexAxis: 'y', responsive: true, maintainAspectRatio: false,
        scales: { x: { beginAtZero: true, grace: '14%', grid: grid, border: { display: false } }, y: { grid: noGrid, title: { display: true, text: 'Idade (anos)', color: c.ink2 } } },
        plugins: { legend: { display: false },
          tooltip: Object.assign({}, tipBase, { callbacks: { label: function (it) { return fmt.format(it.raw) + ' óbitos (' + pct(it.raw, D.total_obitos) + ')'; } } }),
          barLabels: lab(fx.map(function (r) { return fmt.format(r[1]); })) } },
      plugins: [barLabels] });

    var rc = D.raca_cor.slice().sort(function (a, b) { return b[1] - a[1]; });
    mk('c-raca', { type: 'bar',
      data: { labels: rc.map(function (r) { return r[0]; }), datasets: [{ data: rc.map(function (r) { return r[1]; }), backgroundColor: c.accent, borderRadius: 3 }] },
      options: { indexAxis: 'y', responsive: true, maintainAspectRatio: false,
        scales: { x: { beginAtZero: true, grace: '42%', grid: grid, border: { display: false } }, y: { grid: noGrid } },
        plugins: { legend: { display: false },
          tooltip: Object.assign({}, tipBase, { callbacks: { label: function (it) { return fmt.format(it.raw) + ' óbitos (' + pct(it.raw, D.total_obitos) + ')'; } } }),
          barLabels: lab(rc.map(function (r) { return fmt.format(r[1]) + ' (' + pct(r[1], D.total_obitos) + ')'; })) } },
      plugins: [barLabels] });

    var es = D.escolaridade, ign = 0, serie = [];
    es.forEach(function (r) { if (r[0] === 'Ign' || r[0] === 'N Inf') ign += r[1]; else serie.push(r); });
    serie.push(['Ignorado', ign]);
    var nomes = { 'Nenhuma': 'Nenhum', '01-03': '1 a 3', '04-07': '4 a 7', '08-11': '8 a 11', '12 e+': '12 ou mais', 'Ignorado': 'Ignorado' };
    mk('c-esc', { type: 'bar',
      data: { labels: serie.map(function (r) { return nomes[r[0]] || r[0]; }),
        datasets: [{ data: serie.map(function (r) { return r[1]; }), borderRadius: 3,
          backgroundColor: serie.map(function (r) { return r[0] === 'Ignorado' ? c.muted : c.accent; }) }] },
      options: { responsive: true, maintainAspectRatio: false,
        scales: { x: { grid: noGrid, title: { display: true, text: 'Anos de estudo', color: c.ink2 } }, y: { beginAtZero: true, grace: '12%', grid: grid, border: { display: false } } },
        plugins: { legend: { display: false },
          tooltip: Object.assign({}, tipBase, { callbacks: { label: function (it) { return fmt.format(it.raw) + ' óbitos (' + pct(it.raw, D.total_obitos) + ')'; } } }),
          barLabels: lab(serie.map(function (r) { return fmt.format(r[1]); })) } },
      plugins: [barLabels] });
  }

  /* ---------- tema ---------- */
  function renderAll() { restyle(); renderCharts(); renderRank(); }
  function watchTheme() {
    if (window.matchMedia) {
      var mq = matchMedia('(prefers-color-scheme: dark)');
      (mq.addEventListener ? mq.addEventListener.bind(mq, 'change') : mq.addListener.bind(mq))(renderAll);
    }
    new MutationObserver(renderAll).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  }

  /* ---------- início ---------- */
  function fail(msg) {
    var m = document.querySelector('main');
    m.insertAdjacentHTML('afterbegin', '<div class="err" role="alert"><b>Não foi possível carregar os dados.</b> ' + msg + '</div>');
  }
  Promise.all([fetch('data/dados.json').then(function (r) { return r.json(); }), fetch('data/bairros.json').then(function (r) { return r.json(); })])
    .then(function (res) {
      D = res[0]; GJ = res[1];
      GJ.features.forEach(function (f) { byId[f.properties.id] = f; });
      renderKpis(); renderAreasTable(); initControls(); initMap(); computeBreaks(); renderAll(); watchTheme();
    })
    .catch(function (e) {
      fail('Abra o painel pelo endereço do site (GitHub Pages) ou por um servidor local; abrir o arquivo direto do disco bloqueia a leitura dos dados. (' + e.message + ')');
    });
})();
