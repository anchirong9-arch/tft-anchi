/* TFT SET 19 스미치 해금 도우미 - UI */
(function () {
  'use strict';
  var D = window.TFT_DATA, R = window.TFT_REWARDS, E = window.TFTEngine;
  var COST = { 1: '#6b7280', 2: '#22c55e', 3: '#3b82f6', 4: '#a855f7', 5: '#eab308', 7: '#f59e0b' };
  var COSTS = [1, 2, 3, 4, 5, 7];
  var TID = {};
  D.traits.forEach(function (t) { TID[t.id] = t; });
  var CH = {};
  D.champs.forEach(function (c) { CH[c.id] = c; });
  var ELIGIBLE = D.traits.filter(function (t) { return t.kind !== 'UNIQUE' && t.id !== 'DA_Collab19'; });

  var S = {
    selected: [],
    emblems: {},
    costs: {},
    q: '',
    trait: '',
    kind: '',
    allowLocked: false,
    maxAdd: 4,
    onlyCraft: true,
    level: 0,
    unlocked: {}
  };
  try { S.unlocked = JSON.parse(localStorage.getItem('tft19-unlocked') || '{}'); } catch (e) { S.unlocked = {}; }

  var $ = function (id) { return document.getElementById(id); };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]; }); }
  function costColor(c) { return COST[c] || '#9aa4b2'; }
  function costClass(c) { return c >= 6 || !COST[c] ? ' hi' : ''; }
  function slotsOf(list) { return list.reduce(function (n, id) { return n + (CH[id] ? (CH[id].slots || 1) : 1); }, 0); }

  /* 고유(한 기물 전용) 시너지: 9개 카운트에서 제외되므로 따로 모아 보여 준다 */
  function uniqueTraitsOf(champIds, emblems) {
    var cnt = {};
    (champIds || []).forEach(function (id) {
      var c = CH[id]; if (!c) return;
      (c.traits || []).forEach(function (tid) {
        var t = TID[tid];
        if (t && t.kind === 'UNIQUE') cnt[tid] = (cnt[tid] || 0) + 1;
      });
    });
    Object.keys(emblems || {}).forEach(function (tid) {
      var t = TID[tid];
      if (t && t.kind === 'UNIQUE') cnt[tid] = (cnt[tid] || 0) + (emblems[tid] || 0);
    });
    return Object.keys(cnt).map(function (tid) {
      return { id: tid, name: TID[tid].name, count: cnt[tid], icon: TID[tid].icon, tiers: TID[tid].tiers || [] };
    }).sort(function (a, b) { return b.count - a.count || a.name.localeCompare(b.name, 'ko'); });
  }

  /* ───────── 탭 ───────── */
  var views = ['calc', 'emblem', 'unlock', 'reward', 'trait'];
  function show(v) {
    views.forEach(function (k) {
      $('view-' + k).classList.toggle('on', k === v);
    });
    [].forEach.call(document.querySelectorAll('#tabs .tab'), function (b) {
      b.classList.toggle('on', b.dataset.view === v);
    });
    window.scrollTo({ top: 0, behavior: 'instant' in window ? 'instant' : 'auto' });
  }
  $('tabs').addEventListener('click', function (e) {
    var b = e.target.closest('.tab'); if (!b || !b.dataset.view) return; show(b.dataset.view);
  });
  document.addEventListener('click', function (e) {
    var a = e.target.closest('[data-goto]'); if (!a) return;
    e.preventDefault(); show(a.dataset.goto);
  });

  /* ───────── 필터 UI ───────── */
  var costChips = $('costChips');
  COSTS.forEach(function (c) {
    var b = document.createElement('button');
    b.className = 'chip c' + c; b.textContent = c + '코';
    b.onclick = function () {
      S.costs[c] = !S.costs[c];
      b.classList.toggle('on', !!S.costs[c]);
      renderGrid();
    };
    costChips.appendChild(b);
  });

  var traitSel = $('traitSel');
  (function buildTraitSelect() {
    var groups = [
      { k: 'TRAIT', label: '계열' },
      { k: 'CLASS', label: '직업' }
    ];
    var html = '<option value="">모든 시너지</option>';
    groups.forEach(function (g) {
      html += '<optgroup label="' + g.label + '">';
      D.traits.filter(function (t) { return t.kind === g.k && t.id !== 'DA_Collab19'; })
        .sort(function (a, b) { return a.name.localeCompare(b.name, 'ko'); })
        .forEach(function (t) { html += '<option value="' + t.id + '">' + esc(t.name) + '</option>'; });
      html += '</optgroup>';
    });
    traitSel.innerHTML = html;
  })();
  traitSel.onchange = function () { S.trait = traitSel.value; renderGrid(); };
  $('kindSel').onchange = function () { S.kind = this.value; renderGrid(); };
  $('q').oninput = function () { S.q = this.value.trim(); renderGrid(); };
  $('allowLocked').onchange = function () { S.allowLocked = this.checked; schedule(); };
  $('maxAdd').onchange = function () { S.maxAdd = +this.value; schedule(); };
  $('levelSel').onchange = function () { S.level = +this.value; schedule(); };
  $('onlyCraft').onchange = function () { S.onlyCraft = this.checked; renderEmblems(); };
  $('reset').onclick = function () {
    S.selected = []; S.emblems = {}; S.costs = {}; S.q = ''; S.trait = ''; S.kind = '';
    $('q').value = ''; traitSel.value = ''; $('kindSel').value = '';
    [].forEach.call(costChips.children, function (b) { b.classList.remove('on'); });
    renderGrid(); renderEmblems(); renderSelection(); schedule();
  };

  /* ───────── 덱 프리셋 (localStorage) ───────── */
  var PRESETS = [];
  try { PRESETS = JSON.parse(localStorage.getItem('tft19-presets') || '[]'); } catch (e) { PRESETS = []; }
  if (!Array.isArray(PRESETS)) PRESETS = [];

  function savePresets() { try { localStorage.setItem('tft19-presets', JSON.stringify(PRESETS)); } catch (e) { } }
  function presetSummary(p) {
    var em = 0;
    Object.keys(p.emblems || {}).forEach(function (k) { em += p.emblems[k] || 0; });
    return '기물 ' + (p.selected || []).length + '종 · 보드 ' + slotsOf(p.selected || []) + '칸 · 상징 ' + em + '개';
  }
  function renderPresets() {
    var box = $('presetList');
    if (!PRESETS.length) { box.innerHTML = '<span class="hint">저장된 프리셋 없음</span>'; return; }
    box.innerHTML = PRESETS.map(function (p, i) {
      var tip = '<div class="tt">' + esc(p.name) + '</div><div class="tl">' + esc(presetSummary(p)) + '</div>' +
        '<div style="color:var(--dim)">클릭하면 불러옵니다 · ×는 삭제</div>';
      return '<span class="pchip" data-load="' + i + '" data-tip=\'' + tip.replace(/'/g, '&#39;') + '\'>' +
        esc(p.name) + '<b data-del="' + i + '" title="삭제">×</b></span>';
    }).join('');
  }
  $('presetList').addEventListener('click', function (e) {
    var del = e.target.closest('[data-del]');
    if (del) {
      var di = +del.dataset.del;
      if (PRESETS[di]) { var gone = PRESETS[di].name; PRESETS.splice(di, 1); savePresets(); renderPresets(); $('presetMsg').textContent = '삭제됨 · ' + gone; }
      return;
    }
    var chip = e.target.closest('[data-load]'); if (!chip) return;
    var p = PRESETS[+chip.dataset.load]; if (!p) return;
    S.selected = (p.selected || []).filter(function (id) { return !!CH[id]; });
    S.emblems = {};
    Object.keys(p.emblems || {}).forEach(function (k) { if (TID[k]) S.emblems[k] = p.emblems[k]; });
    renderGrid(); renderEmblems(); renderSelection(); schedule();
    $('presetMsg').textContent = '불러옴 · ' + p.name;
  });
  $('presetSave').onclick = function () {
    var msg = $('presetMsg');
    if (!S.selected.length && !Object.keys(S.emblems).length) { msg.textContent = '기물이나 상징을 먼저 고르세요'; return; }
    var d = new Date();
    var pad = function (n) { return ('0' + n).slice(-2); };
    var def = '덱 ' + pad(d.getMonth() + 1) + '/' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
    var name = ($('presetName').value || '').trim().slice(0, 28) || def;
    var item = {
      name: name, selected: S.selected.slice(),
      emblems: JSON.parse(JSON.stringify(S.emblems)), at: Date.now()
    };
    var idx = -1;
    for (var i = 0; i < PRESETS.length; i++) { if (PRESETS[i].name === name) { idx = i; break; } }
    if (idx >= 0) PRESETS[idx] = item; else PRESETS.unshift(item);
    if (PRESETS.length > 12) PRESETS.length = 12;
    savePresets(); renderPresets(); $('presetName').value = '';
    msg.textContent = '저장됨 · ' + name;
  };

  /* ───────── 툴팁 ───────── */
  var tip = $('tip');
  document.addEventListener('mouseover', function (e) {
    var el = e.target.closest('[data-tip]'); if (!el) return;
    tip.innerHTML = el.dataset.tip; tip.classList.add('show');
  });
  document.addEventListener('mousemove', function (e) {
    if (!tip.classList.contains('show')) return;
    var x = e.clientX + 14, y = e.clientY + 14;
    var r = tip.getBoundingClientRect();
    if (x + r.width > window.innerWidth - 8) x = e.clientX - r.width - 12;
    if (y + r.height > window.innerHeight - 8) y = e.clientY - r.height - 12;
    tip.style.left = x + 'px'; tip.style.top = y + 'px';
  });
  document.addEventListener('mouseout', function (e) {
    var el = e.target.closest('[data-tip]'); if (!el) return;
    tip.classList.remove('show');
  });

  function champTip(c) {
    var tr = c.traits.map(function (id) {
      var t = TID[id];
      return t ? (t.kind === 'UNIQUE' ? '<span style="color:var(--dim)">' + esc(t.name) + '(고유)</span>' : esc(t.name)) : '';
    }).filter(Boolean).join(' · ');
    var h = '<div class="tt">' + esc(c.disp) + ' <span style="color:' + costColor(c.cost) + '">' + c.cost + '코</span></div>';
    h += '<div class="tl">' + tr + '</div>';
    if (c.slots > 1) h += '<div class="lk">배치 ' + c.slots + '칸 사용</div>';
    if (c.lock) h += '<div class="lk">🔒 해금 조건: ' + esc(c.lock.cond) + (c.lock.level >= 2 ? ' (' + c.lock.level + '레벨 이상)' : '') + '</div>';
    return h;
  }

  /* ───────── 챔피언 그리드 ───────── */
  function visibleChamps() {
    return D.champs.filter(function (c) {
      var anyCost = Object.keys(S.costs).some(function (k) { return S.costs[k]; });
      if (anyCost && !S.costs[c.cost]) return false;
      if (S.q && c.disp.toLowerCase().indexOf(S.q.toLowerCase()) < 0 && c.traits.every(function (id) { return (TID[id] ? TID[id].name.toLowerCase() : '').indexOf(S.q.toLowerCase()) < 0; })) return false;
      if (S.trait && c.traits.indexOf(S.trait) < 0) return false;
      if (S.kind) {
        var ok = c.traits.some(function (id) { return TID[id] && TID[id].kind === S.kind; });
        if (!ok) return false;
      }
      return true;
    }).sort(function (a, b) { return a.cost - b.cost || a.name.localeCompare(b.name, 'ko'); });
  }

  function renderGrid() {
    var list = visibleChamps();
    var g = $('grid');
    g.innerHTML = list.map(function (c) {
      var on = S.selected.indexOf(c.id) >= 0;
      return '<button class="champ' + (on ? ' on' : '') + costClass(c.cost) + '" data-id="' + c.id + '" data-tip=\'' +
        champTip(c).replace(/'/g, '&#39;') + '\' style="--c:' + costColor(c.cost) + '" data-cost="' + c.cost + '">' +
        '<img src="' + c.icon + '" alt="' + esc(c.disp) + '" loading="lazy">' +
        '<span class="ct">' + c.cost + '</span>' +
        (c.lock ? '<span class="lk">🔒</span>' : '') +
        '<span class="nm">' + esc(c.disp) + '</span></button>';
    }).join('');
    $('champCount').textContent = list.length + ' / ' + D.champs.length + ' 기물';
  }

  $('grid').addEventListener('click', function (e) {
    var b = e.target.closest('.champ'); if (!b) return;
    var id = b.dataset.id, i = S.selected.indexOf(id);
    if (i >= 0) S.selected.splice(i, 1); else S.selected.push(id);
    renderGrid(); renderSelection(); schedule();
  });

  function renderSelection() {
    var bar = $('selbar');
    if (!S.selected.length) {
      bar.innerHTML = '<span class="hint">아직 고른 기물이 없습니다. 아래 챔피언을 클릭하세요.</span>';
      return;
    }
    var html = S.selected.map(function (id) {
      var c = CH[id]; if (!c) return '';
      return '<span class="selchip' + costClass(c.cost) + '" data-tip=\'' + champTip(c).replace(/'/g, '&#39;') + '\' style="--c:' + costColor(c.cost) + '">' +
        '<img src="' + c.icon + '" alt="">' + esc(c.disp) +
        '<button data-rm="' + id + '">×</button></span>';
    }).join('');
    html += '<span class="hint" style="margin-left:4px">보드 ' + slotsOf(S.selected) + '칸</span>';
    html += '<button class="linkbtn" id="clearSel">전체 해제</button>';
    bar.innerHTML = html;
  }
  $('selbar').addEventListener('click', function (e) {
    if (e.target.id === 'clearSel') { S.selected = []; renderGrid(); renderSelection(); schedule(); return; }
    var b = e.target.closest('[data-rm]'); if (!b) return;
    S.selected = S.selected.filter(function (x) { return x !== b.dataset.rm; });
    renderGrid(); renderSelection(); schedule();
  });

  /* ───────── 상징 ───────── */
  function renderEmblems() {
    var list = D.emblems.filter(function (e) { return !S.onlyCraft || e.craft.length; });
    $('emblemGrid').innerHTML = list.map(function (e) {
      var n = S.emblems[e.trait] || 0;
      var tip = '<div class="tt">' + esc(e.name) + '</div><div class="tl">장착 시 ' + esc(e.traitName || '') + ' 특성 획득</div>' +
        (e.effect ? '<div class="lk">추가: ' + esc(e.effect) + '</div>' : '') +
        (e.craft.length ? '' : '<div class="lk">제작 불가 상징</div>');
      return '<button class="emb' + (n ? ' on' : '') + '" data-trait="' + e.trait + '" data-tip=\'' + tip.replace(/'/g, '&#39;') + '\'>' +
        (n ? '<span class="cnt">' + n + '</span>' : '') +
        '<img src="' + e.icon + '" alt="" loading="lazy"><span class="nm">' + esc(e.traitName) + '</span></button>';
    }).join('');
  }
  $('emblemGrid').addEventListener('click', function (e) {
    var b = e.target.closest('.emb'); if (!b) return;
    var t = b.dataset.trait;
    var n = (S.emblems[t] || 0);
    n = n >= 2 ? 0 : n + 1;
    if (n) S.emblems[t] = n; else delete S.emblems[t];
    renderEmblems(); schedule();
  });

  /* ───────── 계산 ───────── */
  var timer = null, busy = false, lastCap = null;
  function schedule() {
    if (timer) clearTimeout(timer);
    $('combos').innerHTML = '<p class="hint" style="padding:2px 4px"><span class="spin"></span> 계산 중…</p>';
    timer = setTimeout(runSolve, 90);
  }

  function runSolve() {
    var boardSlots = slotsOf(S.selected);
    lastCap = S.level ? Math.max(0, S.level - boardSlots) : null;
    if (!S.selected.length && !Object.keys(S.emblems).length) {
      renderTraits(null);
      $('actHead').innerHTML = '<div class="big">0</div><div class="of">/ 9</div><div class="bar"><i style="width:0"></i></div>' +
        (S.level ? '<span class="hint" style="margin-left:8px">레벨 ' + S.level + '칸</span>' : '');
      $('comboSub').textContent = '';
      $('combos').innerHTML = '<p class="hint" style="padding:4px">챔피언이나 상징을 하나라도 고르면 추천 조합이 표시됩니다.<br>' +
        '고유 시너지(한 기물 전용)와 콜라보는 9개 계산에서 제외합니다.</p>';
      return;
    }
    var maxAdd = S.maxAdd;
    if (S.level) maxAdd = Math.min(maxAdd, lastCap);
    var t0 = performance.now();
    var res = E.solve(D, {
      selected: S.selected, emblems: S.emblems, allowLocked: S.allowLocked, maxAdd: maxAdd, limit: 10
    });
    var ms = Math.round(performance.now() - t0);
    renderTraits(res.current);
    renderCombos(res, ms);
  }

  function renderTraits(cur) {
    var act = $('actHead'), list = $('traitList');
    if (!cur) {
      list.innerHTML = ELIGIBLE.map(function (t) {
        return '<div class="trow"><img src="' + t.icon + '"><span class="tn">' + esc(t.name) + '</span>' +
          '<span class="kind">' + (t.kind === 'CLASS' ? '직업' : '계열') + '</span>' +
          '<span class="pips"><span class="pip">' + t.mins[0] + '</span></span></div>';
      }).join('');
      $('uniqList').innerHTML = '<div class="uniqhead"><b>고유 시너지 22종</b> · 9개 카운트에서 제외 — 보드에 올리면 여기에 따로 표시됩니다</div>';
      return;
    }
    var n = cur.activated;
    var slots = slotsOf(S.selected);
    var uqNow = uniqueTraitsOf(S.selected, S.emblems);
    act.innerHTML = '<div class="big' + (n >= 9 ? ' ok' : '') + '">' + n + '</div><div class="of">/ 9</div>' +
      '<div class="bar"><i style="width:' + Math.min(100, n / 9 * 100) + '%"></i></div>' +
      '<span class="hint" style="margin-left:8px">보드 ' + slots + '칸' +
      (S.level ? ' / 레벨 ' + S.level + '칸' : '') +
      (uqNow.length ? ' · 고유 ' + uqNow.length + '종 제외' : '') + '</span>';

    var rows = cur.traits.slice().map(function (t) {
      return {
        t: t,
        key: (t.active ? 1000 : 0) + t.count * 10 - (t.next ? Math.abs(t.next - t.count) : 0)
      };
    }).sort(function (a, b) { return b.key - a.key; });

    list.innerHTML = rows.map(function (r) {
      var t = r.t;
      var pips = t.mins.map(function (m) {
        return '<span class="pip' + (t.count >= m ? ' on' : '') + '">' + m + '</span>';
      }).join('');
      var trail = t.active
        ? (t.next ? '다음 ' + t.next : '최대')
        : (t.next ? (t.next - t.count) + '명 부족' : '');
      return '<div class="trow' + (t.active ? ' act' : '') + '" data-tip=\'' + traitTip(t).replace(/'/g, '&#39;') + '\'>' +
        '<img src="' + TID[t.id].icon + '">' +
        '<span class="tn">' + esc(t.name) + '</span>' +
        '<span class="kind">' + (t.kind === 'CLASS' ? '직업' : '계열') + '</span>' +
        '<span class="pips"><span class="cnt' + (t.count ? '' : ' zero') + '">' + t.count + '</span>' + pips + '</span>' +
        '<span class="hint" style="min-width:52px;text-align:right">' + trail + '</span></div>';
    }).join('');

    var uq = uniqueTraitsOf(S.selected, S.emblems);
    $('uniqList').innerHTML = uq.length
      ? '<div class="uniqhead"><b>고유 시너지</b> · 9개 카운트에서 제외 (한 기물 전용)</div>' +
        uq.map(function (u) {
          var tip = '<div class="tt">' + esc(u.name) + ' <span style="color:var(--dim);font-size:10px">고유</span></div>' +
            '<div style="color:var(--dim)">한 기물 전용 시너지라 9개 카운트에 포함되지 않습니다.</div>' +
            (u.tiers || []).map(function (x) { return '<div style="margin-top:2px"><b style="color:var(--acc2)">(' + x.min + ')</b> ' + esc(x.text) + '</div>'; }).join('');
          return '<div class="trow uniq" data-tip=\'' + tip.replace(/'/g, '&#39;') + '\'>' +
            '<img src="' + u.icon + '" alt="">' +
            '<span class="tn">' + esc(u.name) + '</span>' +
            '<span class="kind">고유</span>' +
            '<span class="exclbadge">카운트 제외</span>' +
            '<span class="pips"><span class="cnt zero">' + u.count + '</span></span></div>';
        }).join('')
      : '';
  }

  function traitTip(t) {
    var tr = TID[t.id];
    var h = '<div class="tt">' + esc(tr.name) + ' <span style="color:var(--dim);font-size:10px">' + (tr.kind === 'CLASS' ? '직업' : '계열') + '</span></div>';
    h += '<div style="color:var(--dim);max-width:300px">' + esc(tr.desc || '').slice(0, 220) + '</div>';
    if (tr.id === 'DA_KDA19') h += '<div style="color:var(--dim);margin-top:3px">* K/DA는 인원수 대신 별 레벨 합으로 단계가 열립니다(1성 기준 = 인원수).</div>';
    (tr.tiers || []).forEach(function (x) {
      h += '<div style="margin-top:2px"><b style="color:var(--acc2)">(' + x.min + ')</b> ' + esc(x.text) + '</div>';
    });
    return h;
  }

  function renderCombos(res, ms) {
    var box = $('combos');
    var sub = res.searched ? (res.searched.toLocaleString() + '개 조합 탐색 · ' + ms + 'ms') : '';
    if (S.level) sub += (sub ? ' · ' : '') + '레벨 ' + S.level + '칸 제한(추가 최대 ' + lastCap + '명)';
    $('comboSub').textContent = sub;
    if (res.current.activated >= 9 && !res.combos.length) {
      box.innerHTML = '<p class="hint" style="padding:4px">이미 9개 이상 활성화 상태입니다.</p>';
      return;
    }
    if (!res.combos.length) {
      box.innerHTML = '<p class="hint" style="padding:4px">' + (S.level && lastCap >= 0 && lastCap < S.maxAdd
        ? '레벨 ' + S.level + '칸 제한으로 추가 ' + lastCap + '명까지만 넣을 수 있어 9개가 되지 않습니다. 레벨을 올리거나 보드를 비우고 최대 추가 인원을 조절해 보세요.'
        : '최대 ' + S.maxAdd + '명을 더해도 9개가 되지 않습니다. 최대 추가 인원을 늘리거나 해금 기물 포함을 켜 보세요.') + '</p>';
      return;
    }
    box.innerHTML = res.combos.map(function (c, i) {
      var units = c.add.map(function (u) {
        return '<span class="newunit' + costClass(u.cost) + '" style="--c:' + costColor(u.cost) + '" data-tip=\'' + champTip(u).replace(/'/g, '&#39;') + '\'>' +
          '<img src="' + u.icon + '" alt="">' + esc(u.disp) + '</span>';
      }).join('');
      var tags = c.activatedTraits.map(function (n) { return '<span class="tag">' + esc(n) + '</span>'; }).join('');
      var uq = uniqueTraitsOf(S.selected.concat(c.add.map(function (u) { return u.id; })), S.emblems);
      var exl = uq.map(function (u) {
        return '<span class="tag excl" data-tip="장착·보유한 고유 시너지는 9개 카운트에서 빠집니다.">' +
          '고유 제외 · ' + esc(u.name) + '</span>';
      }).join('');
      var tot = slotsOf(S.selected) + c.units;
      return '<div class="combo">' +
        '<div class="combo-top"><span class="t">' + (i + 1) + '안 · 추가 ' + c.units + '명</span>' +
        '<span class="m">' + c.gold + '골드 · 시너지 ' + c.total + '개 · 보드 ' + tot + '칸</span>' +
        (c.add.length ? '<button class="apply" data-add="' + c.add.map(function (u) { return u.id; }).join(',') + '">선택에 추가</button>' : '') +
        '</div>' +
        (units ? '<div class="newunits">' + units + '</div>' : '<div class="hint" style="margin-bottom:6px">추가 기물 없이 조건 충족</div>') +
        '<div class="tags">' + tags + exl + '</div></div>';
    }).join('');
  }
  $('combos').addEventListener('click', function (e) {
    var b = e.target.closest('[data-add]'); if (!b) return;
    b.dataset.add.split(',').forEach(function (id) { if (S.selected.indexOf(id) < 0) S.selected.push(id); });
    renderGrid(); renderSelection(); schedule();
  });

  /* ───────── 상징표 ───────── */
  var ITEM_ICON = window.TFT_ITEM_ICONS || {};
  var KIND_COLOR = { TRAIT: '#c084fc', CLASS: '#60a5fa' };
  function ingHtml(name) {
    var src = ITEM_ICON[name];
    return '<span class="ing">' +
      (src ? '<img src="' + src + '" alt="' + esc(name) + '" loading="lazy">' : '<span class="noimg">?</span>') +
      '<span class="lb">' + esc(name) + '</span></span>';
  }
  function outIng(label, src, color) {
    return '<span class="ing out" style="--tc:' + color + '">' +
      (src ? '<img src="' + src + '" alt="' + esc(label) + '" loading="lazy">' : '<span class="noimg">?</span>') +
      '<span class="lb">' + esc(label) + '</span></span>';
  }
  function eqHtml(a, b, outName, outSrc, color) {
    return '<div class="eq">' + ingHtml(a) + '<span class="op">+</span>' + ingHtml(b) +
      '<span class="op eqsign">=</span>' + outIng(outName, outSrc, color) + '</div>';
  }
  function embCard(e, color) {
    var a = e.craft[0], b = e.craft[1];
    var base = (a === '뒤집개' || a === '프라이팬') ? a : b;
    var comp = (base === a) ? b : a;
    var tip = '<div class="tt">' + esc(e.name) + '</div>' +
      '<div class="tl">장착 시 ' + esc(e.traitName) + ' 특성 획득</div>' +
      '<div>조합 · ' + esc(base) + ' + ' + esc(comp) + '</div>' +
      (e.effect ? '<div class="lk">' + esc(e.effect) + '</div>' : '');
    return '<div class="ecard" data-tip=\'' + tip.replace(/'/g, '&#39;') + '\'>' +
      '<div class="hd"><b>' + esc(e.name) + '</b><span class="tag">' + esc(e.traitName) + '</span></div>' +
      eqHtml(base, comp, e.traitName, e.icon, color) +
      '<div class="eff">' + (e.effect ? esc(e.effect) : '<span class="hint">추가 효과 없음 — 특성만 획득</span>') + '</div></div>';
  }
  function renderEmblemTable() {
    var craft = D.emblems.filter(function (e) { return e.craft.length; });
    var nocraft = D.emblems.filter(function (e) { return !e.craft.length; });
    var tList = craft.filter(function (e) { return e.craft.indexOf('뒤집개') >= 0; });
    var cList = craft.filter(function (e) { return e.craft.indexOf('프라이팬') >= 0; });
    $('embSub').textContent = '계열 ' + tList.length + '종 · 직업 ' + cList.length + '종 · 제작 불가 ' + nocraft.length + '종';
    $('embSpSub').textContent = '계열 상징 ' + tList.length + '종';
    $('embClSub').textContent = '직업 상징 ' + cList.length + '종';
    $('embNoSub').textContent = nocraft.length + '종 — 증강·보상 등 별도 획득';
    $('embCardsT').innerHTML = tList.map(function (e) { return embCard(e, KIND_COLOR.TRAIT); }).join('');
    $('embCardsC').innerHTML = cList.map(function (e) { return embCard(e, KIND_COLOR.CLASS); }).join('');

    $('embTable2').querySelector('tbody').innerHTML = nocraft.map(function (e) {
      return '<tr><td><img src="' + e.icon + '" style="width:40px;height:40px;border-radius:8px" alt="" loading="lazy"></td>' +
        '<td><b>' + esc(e.name) + '</b></td>' +
        '<td><span class="tag">' + esc(e.traitName) + '</span></td>' +
        '<td class="hint">조합 불가 — 증강·보상 등 별도 획득</td>' +
        '<td class="hint">' + (e.effect ? esc(e.effect) : '— (특성 획득만)') + '</td></tr>';
    }).join('');

    var tac = [
      { n: '전략가의 왕관', c: ['뒤집개', '뒤집개'], e: '아군 최대 인원 +1. 전투 승리 시 10% 확률로 1골드 획득' },
      { n: '전략가의 방패', c: ['프라이팬', '프라이팬'], e: '아군 최대 인원 +1. 장착 유닛이 사망하면 10% 확률로 1골드 획득' },
      { n: '전략가의 망토', c: ['뒤집개', '프라이팬'], e: '아군 최대 인원 +1. 전투 시작 10초 후 10% 확률로 1골드 획득' }
    ];
    $('embCardsTac').innerHTML = tac.map(function (x) {
      var tip = '<div class="tt">' + esc(x.n) + '</div>' +
        '<div class="tl">아군 최대 인원(팀 규모) +1</div>' +
        '<div>조합 · ' + esc(x.c.join(' + ')) + '</div>' +
        '<div class="lk">' + esc(x.e) + '</div>';
      return '<div class="ecard" data-tip=\'' + tip.replace(/'/g, '&#39;') + '\'>' +
        '<div class="hd"><b>' + esc(x.n) + '</b><span class="tag gold">팀 규모 +1</span></div>' +
        eqHtml(x.c[0], x.c[1], x.n, ITEM_ICON[x.n], '#fbbf24') +
        '<div class="eff">' + esc(x.e) + '</div></div>';
    }).join('');
  }

  /* ───────── 해금 조건표 ───────── */
  var uCost = {}, uq = '';
  function renderUnlockChips() {
    $('uCostChips').innerHTML = COSTS.map(function (c) {
      return '<button class="chip c' + c + '" data-uc="' + c + '">' + c + '코</button>';
    }).join('');
  }
  function renderUnlocks() {
    var list = D.champs.filter(function (c) { return c.lock; });
    var shown = list.filter(function (c) {
      if (Object.keys(uCost).some(function (k) { return uCost[k]; }) && !uCost[c.cost]) return false;
      if (uq && (c.name + ' ' + c.lock.cond).toLowerCase().indexOf(uq.toLowerCase()) < 0) return false;
      return true;
    }).sort(function (a, b) { return a.cost - b.cost || a.name.localeCompare(b.name, 'ko'); });
    var doneN = list.filter(function (c) { return S.unlocked[c.id]; }).length;
    $('unlockSub').textContent = '해금 필요 ' + list.length + '종 · 체크 ' + doneN + ' / ' + list.length;
    $('ulist').innerHTML = shown.map(function (c) {
      var done = !!S.unlocked[c.id];
      return '<div class="ucard' + (done ? ' done' : '') + '" data-uid="' + c.id + '" style="--c:' + costColor(c.cost) + '">' +
        '<img src="' + c.icon + '" alt="' + esc(c.disp) + '">' +
        '<div class="info"><div class="n">' + esc(c.disp) +
        '<span class="c" style="color:' + costColor(c.cost) + ';border-color:' + costColor(c.cost) + '">' + c.cost + '코</span>' +
        (c.lock.level >= 2 ? '<span class="lv">' + c.lock.level + '레벨 이상</span>' : '') + '</div>' +
        '<div class="cond">' + esc(c.lock.cond) + '</div>' +
        '<div class="tr">' + c.traits.map(function (id) { return TID[id] ? TID[id].name : ''; }).filter(Boolean).join(' · ') + '</div>' +
        '</div><div class="uck">' + (done ? '✓' : '') + '</div></div>';
    }).join('');
  }
  $('uCostChips').addEventListener('click', function (e) {
    var b = e.target.closest('[data-uc]'); if (!b) return;
    var c = b.dataset.uc; uCost[c] = !uCost[c]; b.classList.toggle('on', !!uCost[c]); renderUnlocks();
  });
  $('uq').addEventListener('input', function () { uq = this.value.trim(); renderUnlocks(); });
  $('uReset').onclick = function () { S.unlocked = {}; save(); renderUnlocks(); };
  $('ulist').addEventListener('click', function (e) {
    var card = e.target.closest('[data-uid]'); if (!card) return;
    var id = card.dataset.uid;
    if (S.unlocked[id]) delete S.unlocked[id]; else S.unlocked[id] = 1;
    save(); renderUnlocks();
  });
  function save() { try { localStorage.setItem('tft19-unlocked', JSON.stringify(S.unlocked)); } catch (e) { } }

  /* ───────── 보상표 ───────── */
  var rq = '';
  function renderRewardChamps() {
    var html = R.unitRewards.filter(function (u) {
      if (rq && (u.name + ' ' + u.trait + ' ' + u.cond).toLowerCase().indexOf(rq.toLowerCase()) < 0) return false;
      return true;
    }).map(function (u) {
      return '<div class="tcard"><h3>' + esc(u.name) + '<span style="color:' + costColor(u.cost) + ';font-size:11px">' + u.cost + '코</span>' +
        '<span class="kind">' + esc(u.trait) + '</span></h3><p style="margin:0">' + esc(u.cond) + '</p></div>';
    }).join('');
    $('rewardChamps').innerHTML = '<h3 style="font-size:12.5px;margin:0 0 8px">보상 조건이 다른 기물</h3>' +
      '<div class="tcards">' + (html || '<p class="hint">검색 결과가 없습니다.</p>') + '</div>';
    if ($('rewSub')) $('rewSub').textContent = '보상 조건 기물 ' + R.unitRewards.length + '종 · 상세 보상 6종';
  }

  function rewardTableRows(t) {
    return t.map(function (r) {
      return '<tr><td class="num">' + esc(r.s) + '</td><td>' + r.r.map(function (x) { return '<span class="tag" style="margin:0 3px 3px 0;display:inline-block">' + esc(x) + '</span>'; }).join('') + '</td></tr>';
    }).join('');
  }

  function renderRewardTables() {
    var h = '';
    var eb = R.eightBit;
    h += '<details open><summary>💰 ' + esc(eb.title) + ' — 고득점 보상 8단계</summary><div class="inner">' +
      '<p class="note" style="margin:0 0 8px">' + esc(eb.rule) + '</p>' +
      '<table><thead><tr><th style="width:110px">누적 점수</th><th>보상</th></tr></thead><tbody>' + rewardTableRows(eb.table) + '</tbody></table></div></details>';

    var tf = R.tango;
    var tfh = '<p class="note" style="margin:0 0 8px">' + esc(tf.rule) + '</p><p class="note" style="margin:0 0 8px">' + esc(tf.cards.rule) + '</p>';
    tfh += '<table><thead><tr><th style="width:210px">패</th><th style="width:80px">확률</th><th>보상</th></tr></thead><tbody>';
    tf.cards.tiers.forEach(function (t) {
      t.rows.forEach(function (r, i) {
        tfh += '<tr><td>' + (i === 0 ? '<b>' + esc(t.k) + '</b>' : '') + '</td><td class="num">' + esc(r.p) + '</td><td>' +
          r.r.map(function (x) { return '<span class="tag" style="margin:0 3px 3px 0;display:inline-block">' + esc(x) + '</span>'; }).join('') + '</td></tr>';
      });
    });
    tfh += '</tbody></table>';
    tfh += '<h4 style="font-size:12px;margin:12px 0 6px">특수 패 (상점 조건을 만족하면 일반 보상 대신 지급 · 우선순위 순)</h4>';
    tfh += '<table><thead><tr><th style="width:34px">#</th><th>특수 패</th><th>상점 조건</th><th>보상</th></tr></thead><tbody>' +
      tf.cards.special.map(function (x) {
        return '<tr><td class="num">' + x.p + '</td><td><b>' + esc(x.k) + '</b></td><td class="hint">' + esc(x.c) + '</td><td>' +
          x.r.map(function (y) { return '<span class="tag" style="margin:0 3px 3px 0;display:inline-block">' + esc(y) + '</span>'; }).join('') + '</td></tr>';
      }).join('') + '</tbody></table>';
    h += '<details><summary>🎺 ' + esc(tf.title) + ' — 카드 보상</summary><div class="inner">' + tfh + '</div></details>';

    var hp = R.hyperpop;
    h += '<details><summary>🔥 ' + esc(hp.title) + ' — 19단계</summary><div class="inner">' +
      '<p class="note" style="margin:0 0 8px">' + esc(hp.rule) + '</p>' +
      '<table><thead><tr><th style="width:110px">누적 열광</th><th>보상</th></tr></thead><tbody>' + rewardTableRows(hp.table) + '</tbody></table></div></details>';

    var td = R.trueDamage;
    h += '<details><summary>💎 ' + esc(td.title) + ' — 교환 단계</summary><div class="inner">' +
      '<p class="note" style="margin:0 0 8px">' + esc(td.rule) + '</p>' +
      '<table><thead><tr><th style="width:110px">필요 블링</th><th>보상 가치</th></tr></thead><tbody>' + rewardTableRows(td.table) + '</tbody></table></div></details>';

    var kda = TID['DA_KDA19'];
    h += '<details><summary>🎤 K/DA — 별 레벨별 신곡</summary><div class="inner">' +
      '<p class="note" style="margin:0 0 8px">' + esc(kda.desc) + '</p>' +
      '<table><thead><tr><th style="width:90px">별 레벨 합</th><th>곡 · 효과</th></tr></thead><tbody>' +
      kda.tiers.map(function (x) { return '<tr><td class="num">' + x.min + '★</td><td>' + esc(x.text) + '</td></tr>'; }).join('') +
      '</tbody></table></div></details>';

    var ion = TID['DA_IonicSpark19'];
    h += '<details><summary>✨ Ionic Spark — 구간별 선물</summary><div class="inner">' +
      '<p class="note" style="margin:0 0 8px">' + esc(ion.desc) + '</p>' +
      '<table><thead><tr><th style="width:90px">인원</th><th>선물</th></tr></thead><tbody>' +
      ion.tiers.map(function (x) { return '<tr><td class="num">' + x.min + '</td><td>' + esc(x.text) + '</td></tr>'; }).join('') +
      '</tbody></table>' +
      '<p class="note">7단계: 플레이어 전투 2회마다 보상 1개(공격력·주문력·체력·공격 속도 소모품 + 5골드 중 하나)를 4종이 한 번씩 나온 뒤 다시 섞여 지급됩니다.</p></div></details>';

    $('rewardTables').innerHTML = h;
  }

  /* ───────── 시너지표 ───────── */
  var tq = '', tKind = '';
  function renderTraitCards() {
    var list = D.traits.filter(function (t) {
      if (tKind && t.kind !== tKind) return false;
      if (tq) {
        var hay = (t.name + ' ' + (t.desc || '') + ' ' + (t.tiers || []).map(function (x) { return x.text; }).join(' ')).toLowerCase();
        if (hay.indexOf(tq.toLowerCase()) < 0) return false;
      }
      return true;
    }).sort(function (a, b) {
      var ord = { TRAIT: 0, CLASS: 1, UNIQUE: 2 };
      return ord[a.kind] - ord[b.kind] || a.name.localeCompare(b.name, 'ko');
    });
    $('traitSub').textContent = '계열 14 · 직업 14 · 고유 22 (표시 ' + list.length + ')';
    $('traitCards').innerHTML = list.map(function (t) {
      var kindLabel = t.kind === 'CLASS' ? '직업' : t.kind === 'TRAIT' ? '계열' : '고유';
      var tiers = (t.tiers || []).map(function (x) {
        return '<div class="tierline"><span class="b">' + x.min + '</span><span class="x">' + esc(x.text) + '</span></div>';
      }).join('');
      return '<div class="tcard"><h3><img src="' + t.icon + '" alt="">' + esc(t.name) +
        '<span class="kind">' + kindLabel + '</span></h3>' +
        '<p>' + esc(t.desc || '') + '</p>' + (tiers ? '<div class="tiers">' + tiers + '</div>' : '') + '</div>';
    }).join('');
  }

  /* ───────── 테마 (라이트/다크) ───────── */
  var THEME_KEY = 'tft19-theme';
  function applyTheme(t) {
    var light = t === 'light';
    document.body.classList.toggle('light', light);
    var b = $('themeToggle');
    if (b) { b.textContent = light ? '☀️' : '🌙'; b.title = light ? '다크 모드로 전환' : '라이트 모드로 전환'; }
  }
  (function initTheme() {
    var t = 'dark';
    try { t = localStorage.getItem(THEME_KEY) || 'dark'; } catch (e) { t = 'dark'; }
    applyTheme(t);
    $('themeToggle').onclick = function () {
      var next = document.body.classList.contains('light') ? 'dark' : 'light';
      try { localStorage.setItem(THEME_KEY, next); } catch (e) { }
      applyTheme(next);
    };
  })();

  /* ───────── 초기화 ───────── */
  renderGrid();
  renderSelection();
  renderEmblems();
  renderPresets();
  renderEmblemTable();
  renderUnlockChips();
  renderUnlocks();
  renderRewardChamps();
  renderRewardTables();
  renderTraitCards();
  runSolve();

  $('rq').addEventListener('input', function () { rq = this.value.trim(); renderRewardChamps(); });
  $('tq').addEventListener('input', function () { tq = this.value.trim(); renderTraitCards(); });
  $('tKind').addEventListener('change', function () { tKind = this.value; renderTraitCards(); });
})();
