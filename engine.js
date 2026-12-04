/* TFT SET 19 스미치 해금 도우미 - 계산 엔진
 * 브라우저(window.TFTEngine)와 node(module.exports) 양쪽에서 동작한다.
 * 목표: 고유(UNIQUE)·콜라보 시너지를 제외한 시너지 9개 이상을 활성화하는
 *       "추가 기물 수 최소 → 추가 골드 최소" 조합을 찾는다.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.TFTEngine = api;
})(typeof self !== 'undefined' ? self : this, function () {

  var COLLAB_ID = 'DA_Collab19';

  function eligibleTraits(data) {
    return data.traits.filter(function (t) {
      return t.kind !== 'UNIQUE' && t.id !== COLLAB_ID && t.mins && t.mins.length;
    });
  }

  function makeContext(data) {
    var traits = eligibleTraits(data);
    var idx = {};
    traits.forEach(function (t, i) { idx[t.id] = i; });
    var champs = data.champs.map(function (c, order) {
      var flags = [];
      c.traits.forEach(function (tid) { if (tid in idx) flags.push(idx[tid]); });
      return {
        ref: c, flags: flags, cost: c.cost, slots: c.slots || 1,
        locked: !!c.lock, order: order,
        setsize: flags.length
      };
    });
    var need = traits.map(function (t) { return t.mins[0]; });
    return {
      traits: traits, need: need, n: traits.length,
      champs: champs,
      champIndex: champs.reduce(function (m, c, i) { m[c.ref.id] = i; return m; }, {})
    };
  }

  function emptyCounts(ctx) { return new Int16Array(ctx.n); }

  function countsFor(ctx, champIds, emblemCounts) {
    var counts = emptyCounts(ctx);
    (champIds || []).forEach(function (id) {
      var i = ctx.champIndex[id];
      if (i == null) return;
      ctx.champs[i].flags.forEach(function (k) { counts[k]++; });
    });
    if (emblemCounts) {
      ctx.traits.forEach(function (t, i) {
        if (emblemCounts[t.id]) counts[i] += emblemCounts[t.id];
      });
    }
    return counts;
  }

  function activatedCount(ctx, counts) {
    var n = 0;
    for (var i = 0; i < ctx.n; i++) if (counts[i] >= ctx.need[i]) n++;
    return n;
  }

  function traitStatus(ctx, counts) {
    return ctx.traits.map(function (t, i) {
      var c = counts[i], next = null, tier = -1;
      for (var k = 0; k < t.mins.length; k++) {
        if (c >= t.mins[k]) tier = k;
        else { next = t.mins[k]; break; }
      }
      return {
        id: t.id, name: t.name, kind: t.kind, count: c, mins: t.mins,
        need: t.mins[0], active: c >= t.mins[0], next: next, tier: tier
      };
    });
  }

  /**
   * @param data TFT_DATA
   * @param opts {selected:[champId], emblems:{traitId:count}, allowLocked:bool, maxAdd:number, beamWidth:number, limit:number}
   */
  function solve(data, opts) {
    opts = opts || {};
    var ctx = opts._ctx || makeContext(data);
    var selected = (opts.selected || []).slice();
    var emblems = opts.emblems || {};
    var maxAdd = opts.maxAdd == null ? 5 : opts.maxAdd;
    var allowLocked = !!opts.allowLocked;
    var beamWidth = opts.beamWidth || 2500;
    var limit = opts.limit || 12;

    var base = countsFor(ctx, selected, emblems);
    var selectedSet = Object.create(null);
    selected.forEach(function (id) { selectedSet[id] = 1; });

    var current = {
      counts: base,
      activated: activatedCount(ctx, base),
      traits: traitStatus(ctx, base)
    };

    if (!selected.length && !Object.keys(emblems).length) {
      return { current: current, combos: [], searched: 0, depth: 0, ctx: ctx, empty: true };
    }

    var candidates = ctx.champs.filter(function (c) {
      if (selectedSet[c.ref.id]) return false;
      if (c.locked && !allowLocked) return false;
      if (!c.flags.length) return false;
      return true;
    });
    // 같은 특성 조합을 가진 기물은 싼 것부터 2개만 후보로 남긴다(탐색 폭 축소)
    var groups = Object.create(null), reduced = [];
    candidates.forEach(function (c) {
      var sig = c.flags.slice().sort(function (a, b) { return a - b; }).join('.');
      (groups[sig] = groups[sig] || []).push(c);
    });
    Object.keys(groups).forEach(function (sig) {
      var g = groups[sig].sort(function (a, b) { return a.cost - b.cost; });
      reduced.push(g[0]);
      if (g.length > 1 && g[1].cost === g[0].cost) reduced.push(g[1]);
    });
    candidates = reduced;

    if (current.activated >= 9) {
      return {
        current: current, searched: 0, depth: 0, ctx: ctx,
        combos: [{
          add: [], units: 0, gold: 0, total: current.activated,
          activatedTraits: current.traits.filter(function (t) { return t.active; }).map(function (t) { return t.name; })
        }]
      };
    }

    var beam = [{
      counts: base, picked: [], gold: 0, units: 0,
      act: current.activated
    }];
    var searched = 0;

    for (var depth = 1; depth <= maxAdd && beam.length; depth++) {
      var buckets = [];
      for (var b = 0; b <= ctx.n; b++) buckets.push([]);

      for (var bi = 0; bi < beam.length; bi++) {
        var st = beam[bi];
        var counts = st.counts;
        for (var ci = 0; ci < candidates.length; ci++) {
          var cand = candidates[ci];
          if (st.picked.indexOf(cand) >= 0) continue;
          // 이 기물이 활성/근접에 기여하는가?
          var useful = false;
          for (var q = 0; q < cand.flags.length; q++) {
            if (counts[cand.flags[q]] < ctx.need[cand.flags[q]]) { useful = true; break; }
          }
          if (!useful) continue;
          searched++;
          var c2 = new Int16Array(counts);
          var act = st.act;
          for (var f = 0; f < cand.flags.length; f++) {
            var ti = cand.flags[f];
            var before = c2[ti];
            c2[ti] = before + 1;
            if (before === ctx.need[ti] - 1) act++;
          }
          buckets[act].push({
            counts: c2,
            picked: st.picked.concat([cand]),
            gold: st.gold + cand.cost,
            units: st.units + cand.slots,
            act: act
          });
        }
      }

      // 9개 이상 도달 → 이 깊이가 최소 추가 인원
      if (buckets[9]) {
        var best = [];
        for (var bi2 = 9; bi2 <= ctx.n; bi2++) {
          best = best.concat(buckets[bi2]);
          if (best.length >= 400) break;
        }
        if (best.length) {
          best.sort(function (a, b) { return a.gold - b.gold || a.units - b.units; });
          var seen = Object.create(null), out = [];
          for (var k = 0; k < best.length && out.length < limit; k++) {
            var nd = best[k];
            var ids = nd.picked.map(function (c) { return c.ref.id; }).sort().join('|');
            if (seen[ids]) continue;
            seen[ids] = 1;
            var cs = nd.counts;
            out.push({
              add: nd.picked.map(function (c) { return c.ref; }),
              units: nd.units, gold: nd.gold, total: nd.act,
              activatedTraits: ctx.traits
                .map(function (t, i) { return cs[i] >= t.mins[0] ? t.name : null; })
                .filter(Boolean)
            });
          }
          out.sort(function (a, b) { return a.units - b.units || a.gold - b.gold; });
          return { current: current, combos: out, searched: searched, depth: depth, ctx: ctx };
        }
      }

      // 다음 빔: 활성 수가 많은 순 → 근접 시너지가 많은 순 → 골드 적은 순
      var nextBeam = [];
      for (var act2 = ctx.n; act2 >= 0 && nextBeam.length < beamWidth; act2--) {
        var bucket = buckets[act2];
        if (!bucket.length) continue;
        bucket.sort(function (a, b) { return a.gold - b.gold; });
        for (var m = 0; m < bucket.length && nextBeam.length < beamWidth; m++) nextBeam.push(bucket[m]);
      }
      beam = nextBeam;
    }

    return { current: current, combos: [], searched: searched, depth: maxAdd, ctx: ctx };
  }

  return {
    makeContext: makeContext,
    countsFor: countsFor,
    traitStatus: traitStatus,
    activatedCount: activatedCount,
    eligibleTraits: eligibleTraits,
    solve: solve
  };
});
