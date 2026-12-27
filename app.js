(function () {
  'use strict';

  function group3(s) {
    return s.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  function fixed(n, digits) {
    var v = Number(n);
    if (!isFinite(v)) v = 0;
    var s = v.toFixed(digits);
    var parts = s.split('.');
    return group3(parts[0]) + (parts.length > 1 ? '.' + parts[1] : '');
  }

  window.DSHFmt = {
    int: function (n) { return fixed(Math.round(Number(n) || 0), 0); },
    fixed: fixed
  };

  if (!Number.isFinite) {
    Number.isFinite = function (v) { return typeof v === 'number' && isFinite(v); };
  }
  if (!Number.isInteger) {
    Number.isInteger = function (v) { return Number.isFinite(v) && Math.floor(v) === v; };
  }

  window.addEventListener('error', function () {
    if (window.__DSH_SHOW_BOOT_ERROR__) window.__DSH_SHOW_BOOT_ERROR__();
  });
})();

(function () {
  'use strict';

  var C = window.VehicleCalc;
  var STARS = C.STARS;
  var ORDER = C.ORDER;
  var VEHICLES = C.VEHICLES;

  var nf0 = { format: function (n) { return window.DSHFmt.int(n); } };
  var nf1 = { format: function (n) { return window.DSHFmt.fixed(n, 1); } };
  var nf2 = { format: function (n) { return window.DSHFmt.fixed(n, 2); } };

  var PART_ICONS = {
    gold: '{{IMG_PART_GOLD}}',
    gold1: '{{IMG_PART_GOLD1}}',
    red: '{{IMG_PART_RED}}'
  };
  var MODULE_ICON = '{{IMG_MODULE_CHIP}}';

  function $(id) { return document.getElementById(id); }

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function toNumber(v) {
    var n = Number(v);
    return Number.isFinite(n) ? n : 0;
  }

  function clampInt(v, min, max) {
    var n = Math.floor(Number(v));
    if (!Number.isFinite(n)) return min;
    return Math.max(min, Math.min(max, n));
  }

  function fmtInt(n) {
    return nf0.format(Math.round(Number(n) || 0));
  }

  function fmtSmart(n) {
    var v = Number(n) || 0;
    var r = Math.round(v * 10) / 10;
    if (Math.abs(r) < 0.05) r = 0;
    if (Number.isInteger(r)) return nf0.format(r);
    return nf1.format(r);
  }

  function fmtEff(n) {
    var v = Number(n) || 0;
    var r = Math.round(v * 100) / 100;
    if (r < 0) return '−' + nf2.format(Math.abs(r));
    return nf2.format(r);
  }

  function fmtPart(n) {
    var v = Number(n) || 0;
    var r = Math.round(v * 100) / 100;
    if (v > 0 && r === 0) return '<0.01';
    if (r < 0) return '−' + nf2.format(Math.abs(r));
    return nf2.format(r);
  }

  function signedPct(n) {
    var v = Number(n) || 0;
    return (v < 0 ? '−' : '+') + fmtSmart(Math.abs(v)) + '%';
  }

  function readState() {
    var stars = {};
    ORDER.forEach(function (key) {
      stars[key] = Number($('star-' + key).value);
    });
    var parts = {};
    ['horse', 'wolf', 'armor'].forEach(function (key) {
      parts[key] = {
        gold: toNumber($('gold-' + key).value),
        gold1: toNumber($('gold1-' + key).value),
        red: toNumber($('red-' + key).value)
      };
    });
    return {
      stars: stars,
      parts: parts,
      limits: {
        horse: toNumber($('limit-horse').value),
        wolf: toNumber($('limit-wolf').value),
        armor: 0
      },
      module: {
        level: toNumber($('module-level').value),
        parts: {
          gold: toNumber($('module-gold').value),
          gold1: toNumber($('module-gold1').value),
          red: toNumber($('module-red').value)
        }
      },
      score: toNumber($('vehicle-score').value),
      cores: toNumber($('cores').value)
    };
  }

  function partsInfo(state, key) {
    var p = state.parts[key];
    var vals = [p.gold, p.gold1, p.red];
    var sum = vals[0] + vals[1] + vals[2];
    var rangeBad = vals.some(function (n) {
      return !Number.isInteger(n) || n < 0 || n > C.PART_SLOTS;
    });
    return { sum: sum, rangeBad: rangeBad, valid: !rangeBad && sum === C.PART_SLOTS };
  }

  function modulePartsInfo(state) {
    var p = state.module.parts;
    var vals = [p.gold, p.gold1, p.red];
    var sum = vals[0] + vals[1] + vals[2];
    var slots = C.modulePartsAvailable(state.module.level);
    var rangeBad = vals.some(function (n) {
      return !Number.isInteger(n) || n < 0 || n > C.PART_SLOTS;
    });
    return { sum: sum, slots: slots, rangeBad: rangeBad, valid: !rangeBad && sum <= slots };
  }

  function updateReadouts(state) {
    ORDER.forEach(function (key) {
      var info = partsInfo(state, key);
      var p = state.parts[key];
      var star = STARS[state.stars[key]] || STARS[0];
      var partTotal = C.assistPartTotal(p);
      var isArmor = key === 'armor';
      var limitLevel = isArmor ? 0 : Math.max(0, Math.min(C.LIMIT_MAX, state.limits[key] || 0));
      var lim = isArmor ? 0 : (C.LIMIT_BONUS_CUM[limitLevel] || 0);
      var damage = C.damageOf(key, state.stars[key], p, limitLevel);
      var formula = isArmor
        ? '基础 ' + fmtSmart(star.armor) + '% + 零件 ' + fmtSmart(partTotal) + '%'
        : fmtSmart(partTotal) + '% × ' + Math.round((star.mult * 100 + lim) * 100) / 100 + '%';

      $('count-' + key).textContent = info.rangeBad ? '数量无效' : (info.sum + ' / 24');
      $('count-' + key).classList.toggle('bad', !info.valid);
      $('part-total-' + key).textContent = fmtSmart(partTotal) + '%';
      $('dmg-' + key).textContent = fmtSmart(damage) + '%';
      $('formula-' + key).textContent = formula;
      $('parts-' + key).classList.toggle('has-error', !info.valid);

      var segs = $('bar-' + key).querySelectorAll('i');
      var denom = Math.max(C.PART_SLOTS, info.sum);
      [p.gold, p.gold1, p.red].forEach(function (n, i) {
        var w = denom > 0 ? Math.max(0, Math.min(100, n / denom * 100)) : 0;
        segs[i].style.width = w + '%';
      });
    });
  }

  function setStatsUnavailable() {
    $('stat-current').textContent = '—';
    $('stat-max').textContent = '—';
    $('stat-cost').textContent = '—';
  }

  function renderSummary(plan) {
    $('stat-current').textContent = fmtSmart(plan.startDamage) + '%';
    $('stat-max').textContent = fmtSmart(plan.maxDamage) + '%';

    if (!plan.rows.length) {
      $('stat-cost').textContent = '已满星/极限';
      return;
    }

    var html = fmtInt(plan.totalFrag) + '<small>片</small> · ' +
               fmtInt(plan.totalCore) + '<small>核心</small>';
    if (plan.totalExtra > 0) {
      html += '<em>补' + fmtInt(plan.totalExtra) + '</em>';
    }
    $('stat-cost').innerHTML = html;
  }

  function effMeta(value, max) {
    if (value < 0) return { cls: 'neg', bar: 0 };
    var ratio = max > 0 ? value / max : 0;
    var cls = ratio >= 0.75 ? 'high' : (ratio >= 0.45 ? 'mid' : 'low');
    return { cls: cls, bar: Math.max(0, Math.min(1, ratio)) * 100 };
  }

  function packageBreakdown(row) {
    return row.steps.map(function (s) {
      return s.star + ' ' + fmtInt(s.frag) + '碎片/' + fmtInt(s.core) + '核心';
    }).join('、');
  }

  function rowHtml(row, maxCum, maxStep) {
    var first = row.step === 1;
    var negative = row.stepEff < 0;
    var limits = row.limits || { horse: 0, wolf: 0, armor: 0 };

    var chips = ORDER.map(function (key) {
      var lim = Math.max(0, limits[key] || 0);
      var limSuffix = lim > 0 ? '·极限' + lim : '';

      if (key === row.vehicle && row.type === 'limit') {
        var jump = row.limitTo - row.limitFrom;
        var tip = '极限提升 ' + row.limitFrom + '→' + row.limitTo +
          '：' + fmtInt(row.stepFrag) + ' 传奇载具碎片（不耗核心）';
        return '<span class="chip changed limit" title="' + esc(tip) + '">' +
          '<span class="n">' + VEHICLES[key].name + '</span>' +
          '<span class="s">' + row.fromStar +
            '·<span class="limit-text">极限' + row.limitFrom + '→' + row.limitTo + '</span></span>' +
          '<span class="jump">+' + jump + '级</span>' +
          '</span>';
      }

      if (key === row.vehicle) {
        var starJump = row.to - row.from;
        var starTip = '从' + row.fromStar + '升到' + row.toStar +
          (starJump > 1 ? '，包含 ' + starJump + ' 档：' + packageBreakdown(row) : '') +
          (lim > 0 ? '；极限等级保持 ' + lim : '');
        return '<span class="chip changed" title="' + esc(starTip) + '">' +
          '<span class="n">' + VEHICLES[key].name + '</span>' +
          '<span class="s">' + row.fromStar + '<span class="arrow">→</span>' + row.toStar + limSuffix + '</span>' +
          (starJump > 1 ? '<span class="jump">+' + starJump + '档</span>' : '') +
          '</span>';
      }
      return '<span class="chip"><span class="n">' + VEHICLES[key].name + '</span>' +
        '<span class="s">' + STARS[row.state[key]].name + limSuffix + '</span></span>';
    }).join('');

    var lead = first
      ? '<span class="row-tag good">首选</span>'
      : '<span class="step-no">' + row.step + '</span>';
    var negTag = negative ? '<span class="row-tag bad">不划算</span>' : '';
    var rowClass = 'plan-row' + (first ? ' is-first' : '') + (negative ? ' is-negative' : '');

    var stepCostTip;
    if (row.type === 'limit') {
      stepCostTip = '极限 ' + row.limitFrom + '→' + row.limitTo + '：' +
        fmtInt(row.stepFrag) + ' 传奇载具碎片 / 0 核心';
    } else {
      stepCostTip = row.steps.length > 1
        ? '包含 ' + row.steps.length + ' 档：' + packageBreakdown(row)
        : '升到' + row.toStar + '：' + fmtInt(row.stepFrag) + '碎片 / ' + fmtInt(row.stepCore) + '核心';
    }
    var cumCostTip = '从当前状态累计：' + fmtInt(row.cumFrag) + '碎片 / ' +
      fmtInt(row.cumCore) + '核心' +
      (row.cumExtra ? '，其中补' + fmtInt(row.cumExtra) + '核心' : '');

    var cumNet = row.cumRaw - C.CORE_VALUE * row.cumExtra;
    var stepNet = row.rawGain - C.CORE_VALUE * row.stepExtra;
    var cumEffTip = '累计伤害 ' + signedPct(row.cumRaw) +
      ' − 补核心 ' + fmtInt(row.cumExtra) + '×15% = ' + signedPct(cumNet) +
      '；÷ ' + fmtInt(row.cumFrag) + ' 碎片 = ' + fmtEff(row.cumEff) + '%/片';
    var stepEffTip = '本档伤害 ' + signedPct(row.rawGain) +
      ' − 补核心 ' + fmtInt(row.stepExtra) + '×15% = ' + signedPct(stepNet) +
      '；÷ ' + fmtInt(row.stepFrag) + ' 碎片 = ' + fmtEff(row.stepEff) + '%/片';

    var cumMeta = effMeta(row.cumEff, maxCum);
    var stepMeta = effMeta(row.stepEff, maxStep);

    return '<tr class="' + rowClass + '">' +
      '<td class="state-cell"><div class="state-wrap">' + lead +
        '<div class="chips">' + chips + negTag + '</div></div></td>' +
      '<td class="num dmg"><span class="plus">+</span>' + fmtSmart(row.cumRaw) +
        '<span class="pct">%</span></td>' +
      '<td class="num dmg step"><span class="plus">+</span>' + fmtSmart(row.rawGain) +
        '<span class="pct">%</span></td>' +
      '<td class="cost" title="' + esc(cumCostTip) + '">' +
        '<div class="cost-line"><span class="v">' + fmtInt(row.cumFrag) + '</span><span class="u">碎片</span></div>' +
        '<div class="cost-line sub"><span class="v">' + fmtInt(row.cumCore) + '</span><span class="u">核心</span>' +
          (row.cumExtra ? '<span class="extra">补' + fmtInt(row.cumExtra) + '</span>' : '') +
        '</div></td>' +
      '<td class="cost" title="' + esc(stepCostTip) + '">' +
        '<div class="cost-line"><span class="v">' + fmtInt(row.stepFrag) + '</span><span class="u">碎片</span></div>' +
        '<div class="cost-line sub"><span class="v">' + fmtInt(row.stepCore) + '</span><span class="u">核心</span>' +
          (row.stepExtra ? '<span class="extra">补' + fmtInt(row.stepExtra) + '</span>' : '') +
        '</div></td>' +
      '<td class="eff ' + cumMeta.cls + '" title="' + esc(cumEffTip) + '">' +
        '<span class="eff-val">' + fmtEff(row.cumEff) + '<span class="u">%</span></span>' +
        '<span class="eff-bar"><i style="width:' + cumMeta.bar + '%"></i></span></td>' +
      '<td class="eff ' + stepMeta.cls + '" title="' + esc(stepEffTip) + '">' +
        '<span class="eff-val">' + fmtEff(row.stepEff) + '<span class="u">%</span></span>' +
        '<span class="eff-bar"><i style="width:' + stepMeta.bar + '%"></i></span></td>' +
      '</tr>';
  }

  function showEmpty(title, lines) {
    $('table-wrap').hidden = true;
    $('plan-body').innerHTML = '';
    $('empty-plan').hidden = false;
    $('empty-title').textContent = title;
    $('empty-text').innerHTML = lines.map(function (line) {
      return '<span>' + esc(line) + '</span>';
    }).join('');
  }

  function renderTable(plan) {
    if (!plan.rows.length) {
      showEmpty('已经全部满星满极限', ['马、狼都达到红4 + 极限10，战甲达到红4，没有更多升星/极限空间。']);
      return;
    }

    $('table-wrap').hidden = false;
    $('empty-plan').hidden = true;
    $('empty-title').textContent = '';
    $('empty-text').innerHTML = '';

    var maxCum = Math.max.apply(null, plan.rows.map(function (r) { return r.cumEff; }).concat(0));
    var maxStep = Math.max.apply(null, plan.rows.map(function (r) { return r.stepEff; }).concat(0));

    $('plan-body').innerHTML = plan.rows.map(function (row) {
      return rowHtml(row, maxCum, maxStep);
    }).join('');
  }

  function optionFor(options, vehicle, from) {
    for (var i = 0; i < options.length; i++) {
      if (options[i].vehicle === vehicle && options[i].from === from) return options[i];
    }
    return null;
  }

  function renderRateGrid(section) {
    var best = section.best;
    var ties = section.bestTies || (best ? [best] : []);

    Array.prototype.forEach.call(document.querySelectorAll('.rate-cell'), function (cell) {
      var vehicle = cell.getAttribute('data-vehicle');
      var from = cell.getAttribute('data-upgrade');
      var option = optionFor(section.options, vehicle, from);

      if (!option || option.count === 0) {
        cell.className = 'rate-cell is-empty';
        cell.querySelector('strong').textContent = '—';
        cell.querySelector('small').textContent = '0 件';
        cell.title = '暂无该颜色的零件';
        return;
      }

      var isBest = ties.some(function (o) {
        return o.vehicle === vehicle && o.from === from;
      });
      cell.className = 'rate-cell' + (isBest ? ' is-best' : '');
      cell.querySelector('strong').textContent = fmtEff(option.rate) + '%';
      cell.querySelector('small').innerHTML =
        (isBest ? '<span class="best-mark">最优</span>' : '') + fmtInt(option.count) + ' 件';
      cell.title = '+' + fmtPart(option.damage) + '%/件，' +
        fmtInt(option.cost) + ' 紫/件，可升 ' + fmtInt(option.count) + ' 件';
    });
  }

  function renderItemDamages(items) {
    items.forEach(function (item) {
      var card = document.querySelector('.item-card[data-item="' + item.id + '"]');
      if (!card) return;
      var dmg = card.querySelector('[data-dmg]');
      if (item.damage > 0) {
        dmg.innerHTML = '+' + fmtPart(item.damage) + '<span class="u">%</span>';
        dmg.title = '按当前最优档位折算，折合 ' + fmtSmart(item.purple) + ' 紫零件';
      } else {
        dmg.textContent = '—';
        dmg.title = '暂无可升级零件';
      }
    });
  }

  function renderParts(section) {
    var best = section.best;
    var img = $('best-part-img');

    if (best) {
      var icon = best.vehicle === 'module' ? MODULE_ICON : PART_ICONS[best.to];
      if (icon) {
        img.src = icon;
        img.alt = best.vehicleName + ' ' + best.label;
        img.hidden = false;
      } else {
        img.hidden = true;
      }
      var ties = section.bestTies || [best];
      var sameLabel = ties.every(function (o) { return o.label === best.label; });
      var title = sameLabel
        ? ties.map(function (o) { return o.vehicleName; }).join(' / ') + ' · ' + best.label
        : best.vehicleName + ' · ' + best.label;
      var counts = ties.map(function (o) { return o.count; });
      var countText = counts.every(function (c) { return c === counts[0]; })
        ? fmtInt(counts[0])
        : counts.map(fmtInt).join(' / ');
      $('best-part-name').textContent = title;
      $('best-part-desc').textContent = '+' + fmtPart(best.damage) + '% / 件 · ' +
        fmtInt(best.cost) + ' 紫 / 件 · 可升 ' + countText + ' 件';
      $('best-part-rate').textContent = fmtEff(best.rate) + '%';
    } else {
      img.hidden = true;
      $('best-part-name').textContent = '暂无可升级零件';
      $('best-part-desc').textContent = '当前配置里的零件都已是红色，或没有可升级的档位。';
      $('best-part-rate').textContent = '—';
    }

    renderRateGrid(section);
    renderItemDamages(section.items);
  }

  function renderPartsUnavailable(message) {
    var img = $('best-part-img');
    img.hidden = true;
    img.removeAttribute('src');
    $('best-part-name').textContent = '先补全零件配置';
    $('best-part-desc').textContent = message || '把三辆载具的零件都凑满 24 个（通用模组不超过插槽数）后，自动计算零件升级。';
    $('best-part-rate').textContent = '—';

    Array.prototype.forEach.call(document.querySelectorAll('.rate-cell'), function (cell) {
      cell.className = 'rate-cell is-empty';
      cell.querySelector('strong').textContent = '—';
      cell.querySelector('small').textContent = '0 件';
      cell.title = '';
    });

    Array.prototype.forEach.call(document.querySelectorAll('.item-card'), function (card) {
      var dmg = card.querySelector('[data-dmg]');
      dmg.textContent = '—';
      dmg.title = '';
    });
  }

  function renderFragments(section) {
    section.items.forEach(function (item) {
      var card = document.querySelector('.frag-card[data-frag="' + item.id + '"]');
      if (!card) return;
      var dmg = card.querySelector('[data-frag-dmg]');
      var sub = card.querySelector('[data-frag-sub]');
      sub.textContent = item.detail;
      sub.title = item.detail;
      if (item.rate > 0) {
        dmg.innerHTML = '+' + fmtEff(item.rate) + '<small>% / 片</small>';
        dmg.title = '净技能伤害 / 片（已扣额外核心）';
      } else {
        dmg.textContent = '—';
        dmg.title = '';
      }
    });
  }

  function renderFragmentsUnavailable(message) {
    Array.prototype.forEach.call(document.querySelectorAll('.frag-card'), function (card) {
      var dmg = card.querySelector('[data-frag-dmg]');
      var sub = card.querySelector('[data-frag-sub]');
      dmg.textContent = '—';
      dmg.title = '';
      sub.textContent = message || '先补全输入';
      sub.title = '';
    });
  }

  function syncLimitLocks() {
    ['horse', 'wolf'].forEach(function (key) {
      var select = $('limit-' + key);
      var red4 = Number($('star-' + key).value) === C.MAX_STAR;
      select.disabled = !red4;
      if (!red4) select.value = 0;
    });
  }

  function renderModule(state) {
    var info = modulePartsInfo(state);
    var mt = C.moduleTotal(state, state.score);
    var bonusPct = C.moduleBonusPct(mt.level);
    var rawScore = Number(state.score);
    if (!Number.isFinite(rawScore)) rawScore = 3200;
    var scoreUsed = Math.max(2800, Math.min(4800, rawScore));
    var scoreOut = rawScore < 2800 || rawScore > 4800;
    var skill = C.expeditionK(scoreUsed) * 100;

    $('module-slots').textContent = mt.slots;
    $('module-bonus-pct').textContent = fmtSmart(bonusPct) + '%';
    $('module-bonus-dmg').textContent = fmtSmart(mt.bonus) + '%';
    $('module-part-total').textContent = fmtSmart(mt.partDamage) + '%';
    $('module-total').textContent = fmtSmart(mt.total) + '%';
    $('module-cost').textContent = fmtInt(mt.cost);
    $('count-module').textContent = info.rangeBad ? '数量无效' : (info.sum + ' / ' + info.slots);
    $('count-module').classList.toggle('bad', !info.valid);
    var block = document.querySelector('.module-parts-block');
    if (block) block.classList.toggle('has-error', !info.valid);

    $('vehicle-skill').textContent = fmtSmart(skill) + '%';
    var hint = $('vehicle-hint');
    if (scoreOut) {
      hint.textContent = '超出 2800–4800，已按 ' + fmtInt(scoreUsed) + ' 计算';
      hint.classList.add('warn');
    } else {
      hint.textContent = '仅支持 2800–4800 · 分段插值';
      hint.classList.remove('warn');
    }
  }

  function renderLimit(state) {
    var section = C.buildLimitSection(state);
    ['horse', 'wolf'].forEach(function (key) {
      var card = $('limit-next-' + key);
      var p = section.perVehicle[key];
      if (p.locked) {
        card.innerHTML = '<span>' + VEHICLES[key].name + '</span><strong>需红4</strong><small>先升到红4后可提升</small>';
        return;
      }
      if (p.maxed) {
        card.innerHTML = '<span>' + VEHICLES[key].name + '</span><strong>极限已满</strong><small>0–10 级</small>';
        return;
      }
      card.innerHTML = '<span>' + VEHICLES[key].name + ' · 极限' + p.limit + '→' + p.next + '</span>' +
        '<strong>+' + fmtPart(p.gain) + '% / ' + fmtInt(p.frag) + '碎片</strong>' +
        '<small>' + fmtEff(p.rate) + '% / 碎片</small>';
    });
  }

  function populateReferenceTables() {
    var m = '';
    for (var i = 0; i <= C.MODULE_MAX; i++) {
      m += '<tr><td>' + i + '</td><td>' + C.MODULE_SLOTS[i] + '</td><td>' +
        fmtSmart(C.MODULE_BONUS_CUM[i]) + '%</td><td>' +
        fmtInt(i === 0 ? 0 : C.MODULE_COSTS[i - 1]) + '</td><td>' +
        fmtInt(C.MODULE_COST_CUM[i]) + '</td></tr>';
    }
    $('module-ref-body').innerHTML = m;

    var l = '';
    for (var j = 0; j <= C.LIMIT_MAX; j++) {
      l += '<tr><td>' + j + '</td><td>+' + fmtSmart(C.LIMIT_BONUS_CUM[j]) + '%</td><td>' +
        fmtInt(j === 0 ? 0 : C.LIMIT_COSTS[j - 1]) + '</td><td>' + fmtInt(C.LIMIT_COST_CUM[j]) + '</td></tr>';
    }
    $('limit-ref-body').innerHTML = l;
  }

  function populateModuleAndLimits() {
    var moduleSelect = $('module-level');
    moduleSelect.innerHTML = Array.apply(null, { length: C.MODULE_MAX + 1 }).map(function (_, i) {
      return '<option value="' + i + '">' + i + ' 级</option>';
    }).join('');

    ['horse', 'wolf'].forEach(function (key) {
      var select = $('limit-' + key);
      select.innerHTML = Array.apply(null, { length: C.LIMIT_MAX + 1 }).map(function (_, i) {
        return '<option value="' + i + '">' + i + ' 级</option>';
      }).join('');
    });
    populateReferenceTables();
  }

  function render() {
    syncLimitLocks();
    var state = readState();
    updateReadouts(state);
    renderModule(state);
    renderLimit(state);

    var errors = C.validateInput(state);
    if (errors.length) {
      setStatsUnavailable();
      showEmpty('输入还没配好', errors.concat(['修正后会自动生成载具升星顺序。']));
      renderFragmentsUnavailable('补全输入后自动计算');
      renderPartsUnavailable('把三辆载具的零件凑满 24 个（通用模组不超过插槽数）后，零件升级建议会自动出现。');
      return;
    }

    var plan = C.buildPlan(state);
    if (!plan.valid) {
      setStatsUnavailable();
      showEmpty('无法计算', plan.errors.length ? plan.errors : ['输入数据有误。']);
      renderFragmentsUnavailable('修正输入后自动计算');
      renderPartsUnavailable('修正零件配置后，零件升级建议会自动出现。');
      return;
    }

    renderSummary(plan);
    renderTable(plan);
    renderFragments(C.buildFragmentSection(state));
    renderParts(C.buildPartSection(state));
  }

  function populateStars() {
    ORDER.forEach(function (key) {
      var select = $('star-' + key);
      select.innerHTML = STARS.map(function (s, i) {
        var value = key === 'armor' ? '基础' + s.armor + '%' : '同步' + Math.round(s.mult * 100) + '%';
        return '<option value="' + i + '">' + s.name + ' · ' + value + '</option>';
      }).join('');
    });
  }

  function applyDefaults() {
    $('star-horse').value = 4;
    $('star-wolf').value = 4;
    $('star-armor').value = 2;

    ['horse', 'wolf', 'armor'].forEach(function (key) {
      $('gold-' + key).value = 0;
      $('gold1-' + key).value = 12;
      $('red-' + key).value = 12;
    });

    $('limit-horse').value = 0;
    $('limit-wolf').value = 0;
    $('module-level').value = 0;
    $('module-gold').value = 0;
    $('module-gold1').value = 0;
    $('module-red').value = 0;
    $('vehicle-score').value = 3200;

    $('cores').value = 2;
  }

  function bind() {
    ORDER.forEach(function (key) {
      $('star-' + key).addEventListener('change', render);
    });

    ['horse', 'wolf', 'armor'].forEach(function (key) {
      ['gold', 'gold1', 'red'].forEach(function (part) {
        var input = $(part + '-' + key);
        input.addEventListener('input', render);
        input.addEventListener('blur', function () {
          input.value = clampInt(input.value, 0, C.PART_SLOTS);
          render();
        });
      });
    });

    ['module-gold', 'module-gold1', 'module-red'].forEach(function (id) {
      var input = $(id);
      input.addEventListener('input', render);
      input.addEventListener('blur', function () {
        input.value = clampInt(input.value, 0, C.PART_SLOTS);
        render();
      });
    });

    ['horse', 'wolf'].forEach(function (key) {
      $('limit-' + key).addEventListener('change', render);
    });
    $('module-level').addEventListener('change', render);

    $('vehicle-score').addEventListener('input', render);
    $('vehicle-score').addEventListener('blur', function () {
      var input = $('vehicle-score');
      var v = Math.round(Number(input.value));
      if (!Number.isFinite(v)) v = 2800;
      input.value = Math.max(2800, Math.min(4800, v));
      render();
    });

    $('cores').addEventListener('input', render);
    $('cores').addEventListener('blur', function () {
      $('cores').value = clampInt($('cores').value, 0, 9999);
      render();
    });

    Array.prototype.forEach.call(document.querySelectorAll('[data-core-step]'), function (btn) {
      btn.addEventListener('click', function () {
        var input = $('cores');
        var next = Number(input.value) + Number(btn.getAttribute('data-core-step'));
        input.value = clampInt(next, 0, 9999);
        render();
      });
    });

    $('reset-btn').addEventListener('click', function () {
      applyDefaults();
      $('table-wrap').scrollTop = 0;
      $('table-wrap').scrollLeft = 0;
      render();
    });
  }

  populateStars();
  populateModuleAndLimits();
  applyDefaults();
  bind();
  render();
})();

/* 彩收藏 · 终极无限源 */
(function () {
  'use strict';

  var C = window.VehicleCalc;
  var STARS = C.COLLECTION_STARS;
  var nf0 = { format: function (n) { return window.DSHFmt.int(n); } };
  var nf1 = { format: function (n) { return window.DSHFmt.fixed(n, 1); } };
  var nf2 = { format: function (n) { return window.DSHFmt.fixed(n, 2); } };

  function $(id) { return document.getElementById(id); }
  function fmtInt(n) { return nf0.format(Math.round(Number(n) || 0)); }
  function fmt1(n) { return nf1.format(Number(n) || 0); }
  function fmt2(n) { return nf2.format(Number(n) || 0); }

  function fmtCoeff(n) {
    var v = Number(n) || 0;
    var r = Math.round(v * 100) / 100;
    return Number.isInteger(r) ? nf0.format(r) : nf2.format(r);
  }

  function populate() {
    var select = $('collection-star');
    select.innerHTML = STARS.map(function (s, i) {
      return '<option value="' + i + '">' + s.name + '</option>';
    }).join('');
    select.value = 1;
  }

  function read() {
    return {
      starIndex: Number($('collection-star').value),
      score: Number($('collection-score').value)
    };
  }

  function effMeta(value, max) {
    if (value < 0) return { cls: 'neg', bar: 0 };
    var ratio = max > 0 ? value / max : 0;
    var cls = ratio >= 0.75 ? 'high' : (ratio >= 0.45 ? 'mid' : 'low');
    return { cls: cls, bar: Math.max(0, Math.min(1, ratio)) * 100 };
  }

  function rowHtml(row, maxCum, maxStep, bestTarget) {
    var isBest = row.target === bestTarget;
    var cumMeta = effMeta(row.cumEff, maxCum);
    var stepMeta = effMeta(row.stepEff, maxStep);

    return '<tr class="' + (isBest ? 'is-best' : '') + '">' +
      '<td class="state-cell"><div class="collection-target-wrap">' +
        '<span class="collection-target">' + row.targetStar + '</span>' +
        '<span class="collection-gain-tag">+' + row.starsGained + '星</span>' +
        (isBest ? '<span class="row-tag good">最优</span>' : '') +
      '</div></td>' +
      '<td class="num dmg"><span class="plus">+</span>' + fmt1(row.cumGain) + '<span class="pct">%</span></td>' +
      '<td class="num dmg step"><span class="plus">+</span>' + fmt1(row.stepGain) + '<span class="pct">%</span></td>' +
      '<td class="cost"><div class="cost-line"><span class="v">' + fmtInt(row.cumChest) + '</span><span class="u">箱</span>' +
        '<span class="cost-plus">+</span><span class="v">' + fmtInt(row.cumHearts) + '</span><span class="u">心</span></div>' +
        '<div class="cost-line sub"><span class="cost-eq">≈' + fmt2(row.cumEq) + ' 箱</span></div></td>' +
      '<td class="cost"><div class="cost-line"><span class="v">' + fmtInt(row.stepChest) + '</span><span class="u">箱</span>' +
        '<span class="cost-plus">+</span><span class="v">' + fmtInt(row.stepHearts) + '</span><span class="u">心</span></div>' +
        '<div class="cost-line sub"><span class="cost-eq">≈' + fmt2(row.stepEq) + ' 箱</span></div></td>' +
      '<td class="eff ' + cumMeta.cls + '" title="累计 +' + fmt1(row.cumGain) + '% ÷ ' + fmt2(row.cumEq) + ' 箱 = ' + fmt2(row.cumEff) + '%/箱">' +
        '<span class="eff-val">' + fmt2(row.cumEff) + '<span class="u">%</span></span>' +
        '<span class="eff-bar"><i style="width:' + cumMeta.bar + '%"></i></span></td>' +
      '<td class="eff ' + stepMeta.cls + '" title="本档 +' + fmt1(row.stepGain) + '% ÷ ' + fmt2(row.stepEq) + ' 箱 = ' + fmt2(row.stepEff) + '%/箱">' +
        '<span class="eff-val">' + fmt2(row.stepEff) + '<span class="u">%</span></span>' +
        '<span class="eff-bar"><i style="width:' + stepMeta.bar + '%"></i></span></td>' +
      '</tr>';
  }

  function render() {
    var plan = C.buildCollectionPlan(read());

    if (!plan.valid) {
      $('collection-current').textContent = '—';
      $('collection-coeff').textContent = '—';
      $('collection-score-note').textContent = '远征系数 —';
      return;
    }

    $('collection-current').textContent = fmt1(plan.currentDamage) + '%';
    $('collection-coeff').textContent = fmtCoeff(plan.coeff) + '%';
    $('collection-score-note').textContent = '远征系数 ' + fmtCoeff(plan.coeff) + '%';

    var hint = $('collection-hint');
    if (plan.scoreOut) {
      hint.textContent = '超出 2800–4800，已按 ' + fmtInt(plan.scoreUsed) + ' 计算';
      hint.classList.add('warn');
    } else {
      hint.textContent = '仅支持 2800–4800 · 分段插值';
      hint.classList.remove('warn');
    }

    if (plan.maxed) {
      $('collection-table-wrap').hidden = true;
      $('collection-empty').hidden = false;
      $('collection-empty-title').textContent = '已经红5满星';
      $('collection-empty-text').textContent = '当前已经是红5，没有更高星级可以升。';
      $('collection-best-name').textContent = '已满星';
      $('collection-best-desc').textContent = '当前已经是红5，无法继续升星。';
      $('collection-best-rate').textContent = '—';
      return;
    }

    $('collection-table-wrap').hidden = false;
    $('collection-empty').hidden = true;

    var maxCum = Math.max.apply(null, plan.rows.map(function (r) { return r.cumEff; }).concat(0));
    var maxStep = Math.max.apply(null, plan.rows.map(function (r) { return r.stepEff; }).concat(0));
    var bestTarget = plan.best ? plan.best.target : -1;

    $('collection-plan-body').innerHTML = plan.rows.map(function (row) {
      return rowHtml(row, maxCum, maxStep, bestTarget);
    }).join('');

    if (plan.best) {
      $('collection-best-name').textContent = plan.currentStar + ' → ' + plan.best.targetStar;
      $('collection-best-desc').textContent =
        '+' + fmt1(plan.best.cumGain) + '% 技能伤害 · ' +
        fmt2(plan.best.cumEq) + ' 箱（' + fmtInt(plan.best.cumChest) + ' 自选箱 + ' +
        fmtInt(plan.best.cumHearts) + ' 心）';
      $('collection-best-rate').textContent = fmt2(plan.best.cumEff) + '%';
    } else {
      $('collection-best-name').textContent = '—';
      $('collection-best-desc').textContent = '当前没有可计算的升星档位。';
      $('collection-best-rate').textContent = '—';
    }
  }

  function bind() {
    $('collection-star').addEventListener('change', render);
    $('collection-score').addEventListener('input', render);
    $('collection-score').addEventListener('blur', function () {
      var input = $('collection-score');
      var v = Math.round(Number(input.value));
      if (!Number.isFinite(v)) v = 2800;
      input.value = Math.max(2800, Math.min(4800, v));
      render();
    });
    $('reset-btn').addEventListener('click', function () {
      $('collection-star').value = 1;
      $('collection-score').value = 3200;
      render();
    });
  }

  populate();
  bind();
  render();
})();

/* 神火特工 · 哪吒 / 伏尔甘 / 洛基 */
(function () {
  'use strict';

  var C = window.VehicleCalc;
  var STARS = C.HERO_STARS;
  var ORDER = ['nezha', 'vulcan', 'loki'];
  var NAMES = { nezha: '哪吒', vulcan: '伏尔甘', loki: '洛基' };
  var nf0 = { format: function (n) { return window.DSHFmt.int(n); } };
  var nf1 = { format: function (n) { return window.DSHFmt.fixed(n, 1); } };
  var nf2 = { format: function (n) { return window.DSHFmt.fixed(n, 2); } };

  function $(id) { return document.getElementById(id); }
  function fmtInt(n) { return nf0.format(Math.round(Number(n) || 0)); }
  function fmt1(n) { return nf1.format(Number(n) || 0); }
  function fmt2(n) { return nf2.format(Number(n) || 0); }

  function populate() {
    ORDER.forEach(function (key) {
      var select = $('hero-star-' + key);
      select.innerHTML = STARS.map(function (s, i) {
        return '<option value="' + i + '">' + s.name + '</option>';
      }).join('');
      select.value = key === 'nezha' ? 12 : (key === 'vulcan' ? 8 : 10);
    });
  }

  function read() {
    return {
      stars: {
        nezha: Number($('hero-star-nezha').value),
        vulcan: Number($('hero-star-vulcan').value),
        loki: Number($('hero-star-loki').value)
      }
    };
  }

  function effMeta(value, max) {
    if (value < 0) return { cls: 'neg', bar: 0 };
    var ratio = max > 0 ? value / max : 0;
    var cls = ratio >= 0.75 ? 'high' : (ratio >= 0.45 ? 'mid' : 'low');
    return { cls: cls, bar: Math.max(0, Math.min(1, ratio)) * 100 };
  }

  function chip(key, state, changed, row) {
    var star = STARS[state[key]].name;
    var jump = changed && row.starsGained > 1
      ? '<span class="jump">+' + row.starsGained + '星</span>'
      : '';
    return '<span class="chip ' + key + (changed ? ' changed' : '') + '">' +
      '<span class="n">' + NAMES[key] + '</span>' +
      '<span class="s">' + (changed ? row.fromStar + '→' + row.toStar : star) + '</span>' +
      jump +
      '</span>';
  }

  function rowHtml(row, maxCum, maxStep, bestStep) {
    var isBest = row.step === bestStep;
    var cumMeta = effMeta(row.cumEff, maxCum);
    var stepMeta = effMeta(row.stepEff, maxStep);
    var chips = ORDER.map(function (key) {
      return chip(key, row.state, key === row.key, row);
    }).join('');

    return '<tr class="' + (isBest ? 'is-best' : '') + '">' +
      '<td class="state-cell"><div class="chips">' + chips + '</div>' +
        (isBest ? '<span class="row-tag good">累计最优</span>' : '') +
      '</td>' +
      '<td class="num dmg"><span class="plus">+</span>' + fmt1(row.cumRaw) + '<span class="pct">%</span></td>' +
      '<td class="num dmg step"><span class="plus">+</span>' + fmt1(row.rawGain) + '<span class="pct">%</span></td>' +
      '<td class="cost"><div class="cost-line"><span class="v">' + fmtInt(row.cumFrag) + '</span><span class="u">碎片</span></div>' +
        '<div class="cost-line sub"><span class="v">' + fmtInt(row.cumCore) + '</span><span class="u">核心</span></div></td>' +
      '<td class="cost"><div class="cost-line"><span class="v">' + fmtInt(row.stepFrag) + '</span><span class="u">碎片</span></div>' +
        '<div class="cost-line sub"><span class="v">' + fmtInt(row.stepCore) + '</span><span class="u">核心</span></div></td>' +
      '<td class="eff ' + cumMeta.cls + '" title="累计净提升 +' + fmt1(row.cumNet) + '% ÷ ' + fmtInt(row.cumFrag) + '片 = ' + fmt2(row.cumEff) + '%/片">' +
        '<span class="eff-val">' + fmt2(row.cumEff) + '<span class="u">%</span></span>' +
        '<span class="eff-bar"><i style="width:' + cumMeta.bar + '%"></i></span></td>' +
      '<td class="eff ' + stepMeta.cls + '" title="本档：原始 +' + fmt1(row.rawGain) + '% − 核心 ' + row.stepCore + '×13% = ' + fmt1(row.stepNet) + '%；÷ ' + fmtInt(row.stepFrag) + '片 = ' + fmt2(row.stepEff) + '%/片">' +
        '<span class="eff-val">' + fmt2(row.stepEff) + '<span class="u">%</span></span>' +
        '<span class="eff-bar"><i style="width:' + stepMeta.bar + '%"></i></span></td>' +
      '</tr>';
  }

  function render() {
    var plan = C.buildHeroPlan(read());
    if (!plan.valid) {
      $('hero-current').textContent = '—';
      return;
    }

    var start = plan.start;
    $('hero-current').textContent = fmt1(start.total) + '%';
    $('hero-breakdown').innerHTML =
      '神火 ' + fmt1(start.sum) + '% × ' + fmt1(start.nezhaTime) + '% × ' + fmt1(start.lokiTime) +
      '% × 4 = ' + fmt1(start.fire) + '%<br>' +
      '暴击 ' + fmt1(start.vulcanCrit) + '% × 1.15 = ' + fmt1(start.crit) + '%';

    $('hero-info-nezha').textContent = '神火增伤 ' + fmt1(start.nezhaDmg) + '% · 触发时间 ' + fmt1(start.nezhaTime) + '%';
    $('hero-info-vulcan').textContent = '神火增伤 ' + fmt1(start.vulcanDmg) + '% · 暴击伤害 ' + fmt1(start.vulcanCrit) + '%';
    $('hero-info-loki').textContent = '神火增伤 ' + fmt1(start.lokiDmg) + '% · 触发时间 ' + fmt1(start.lokiTime) + '%';

    if (plan.maxed) {
      $('hero-table-wrap').hidden = true;
      $('hero-empty').hidden = false;
      $('hero-best-name').textContent = '全部红6';
      $('hero-best-desc').textContent = '三位特工都已红6，没有更高星级可以升。';
      $('hero-best-rate').textContent = '—';
      return;
    }

    $('hero-table-wrap').hidden = false;
    $('hero-empty').hidden = true;

    var best = plan.bestCumulative;
    var maxCum = Math.max.apply(null, plan.rows.map(function (r) { return r.cumEff; }).concat(0));
    var maxStep = Math.max.apply(null, plan.rows.map(function (r) { return r.stepEff; }).concat(0));
    var bestStep = best ? best.step : -1;

    $('hero-plan-body').innerHTML = plan.rows.map(function (row) {
      return rowHtml(row, maxCum, maxStep, bestStep);
    }).join('');

    if (best) {
      $('hero-best-name').textContent =
        '哪吒 ' + STARS[best.state.nezha].name +
        ' · 伏尔甘 ' + STARS[best.state.vulcan].name +
        ' · 洛基 ' + STARS[best.state.loki].name;
      $('hero-best-desc').textContent =
        '+' + fmt1(best.cumNet) + '% 净提升 · ' + fmtInt(best.cumFrag) + ' 碎片（原始 +' +
        fmt1(best.cumRaw) + '% − 核心 ' + fmtInt(best.cumCore) + '×13%）';
      $('hero-best-rate').textContent = fmt2(best.cumEff) + '%';
    } else {
      $('hero-best-name').textContent = '—';
      $('hero-best-desc').textContent = '当前没有可计算的升星档位。';
      $('hero-best-rate').textContent = '—';
    }
  }

  function bind() {
    ORDER.forEach(function (key) {
      $('hero-star-' + key).addEventListener('change', render);
    });
    $('reset-btn').addEventListener('click', function () {
      $('hero-star-nezha').value = 12;
      $('hero-star-vulcan').value = 8;
      $('hero-star-loki').value = 10;
      render();
    });
  }

  populate();
  bind();
  render();
})();

/* 神炼 · 武器 / 衣服 / 手套 / 鞋子 */
(function () {
  'use strict';

  var C = window.VehicleCalc;
  var PARTS = C.FORGE_PARTS;
  var nf0 = { format: function (n) { return window.DSHFmt.int(n); } };
  var nf1 = { format: function (n) { return window.DSHFmt.fixed(n, 1); } };
  var nf2 = { format: function (n) { return window.DSHFmt.fixed(n, 2); } };

  function $(id) { return document.getElementById(id); }
  function fmtInt(n) { return nf0.format(Math.round(Number(n) || 0)); }
  function fmt1(n) { return nf1.format(Number(n) || 0); }
  function fmt2(n) { return nf2.format(Number(n) || 0); }

  function fmtCoeff(n) {
    var v = Number(n) || 0;
    var r = Math.round(v * 100) / 100;
    return Number.isInteger(r) ? nf0.format(r) : nf2.format(r);
  }

  function populate() {
    PARTS.forEach(function (part) {
      var select = $('forge-level-' + part.key);
      var options = '';
      for (var i = 0; i < 14; i++) {
        options += '<option value="' + i + '">' + i + ' 级</option>';
      }
      select.innerHTML = options;
      select.value = 6;
    });
    $('forge-level-clothes').value = 5;
    $('forge-level-weapon').value = 6;
    $('forge-level-gloves').value = 6;
    $('forge-level-shoes').value = 6;
  }

  function read() {
    return {
      levels: {
        weapon: Number($('forge-level-weapon').value),
        clothes: Number($('forge-level-clothes').value),
        gloves: Number($('forge-level-gloves').value),
        shoes: Number($('forge-level-shoes').value)
      },
      score: Number($('forge-score').value)
    };
  }

  function effMeta(value, max) {
    if (value < 0) return { cls: 'neg', bar: 0 };
    var ratio = max > 0 ? value / max : 0;
    var cls = ratio >= 0.75 ? 'high' : (ratio >= 0.45 ? 'mid' : 'low');
    return { cls: cls, bar: Math.max(0, Math.min(1, ratio)) * 100 };
  }

  function changeClass(partKey, row) {
    for (var i = 0; i < row.stepChanges.length; i++) {
      if (row.stepChanges[i].key === partKey) return row.stepChanges[i].dir;
    }
    return '';
  }

  function levelChips(row) {
    return PARTS.map(function (part) {
      var dir = changeClass(part.key, row);
      return '<span class="forge-level-chip ' + dir + '">' +
        part.short + ' ' + row.targetLevels[part.key] + '</span>';
    }).join('');
  }

  function changeHtml(row) {
    if (!row.stepChanges.length) return '等级不变';
    return row.stepChanges.map(function (c) {
      return '<span class="' + c.dir + '">' + (c.dir === 'up' ? '升 ' : '退 ') +
        c.name + ' ' + c.from + '→' + c.to + '</span>';
    }).join(' · ');
  }

  function rowHtml(row, maxCum, maxStep, bestStep) {
    var isBest = row.step === bestStep;
    var cumMeta = effMeta(row.cumEff, maxCum);
    var stepMeta = effMeta(row.stepEff, maxStep);

    return '<tr class="' + (isBest ? 'is-best' : '') + '">' +
      '<td class="state-cell"><div class="forge-target-head">' +
        '<span class="forge-alloc">' + row.targetCores + ' 核</span>' +
        (isBest ? '<span class="row-tag good">未来最优</span>' : '') +
      '</div>' +
      '<div class="forge-levels">' + levelChips(row) + '</div>' +
      '<div class="forge-change">' + changeHtml(row) + '</div></td>' +
      '<td class="num dmg"><span class="plus">+</span>' + fmt1(row.gain) + '<span class="pct">%</span></td>' +
      '<td class="num dmg step"><span class="plus">+</span>' + fmt1(row.stepGain) + '<span class="pct">%</span></td>' +
      '<td class="cost"><div class="cost-line"><span class="v">+' + fmtInt(row.addedCores) + '</span><span class="u">核</span></div>' +
        '<div class="cost-line sub"><span class="cost-eq">+' + fmt2(row.addedEq) + ' 等效</span></div></td>' +
      '<td class="cost"><div class="cost-line"><span class="v">+' + fmtInt(row.stepCores) + '</span><span class="u">核</span></div>' +
        '<div class="cost-line sub"><span class="cost-eq">+' + fmt2(row.stepEq) + ' 等效</span></div></td>' +
      '<td class="eff ' + cumMeta.cls + '" title="累计 +' + fmt1(row.gain) + '% ÷ ' + fmt2(row.addedEq) + ' 核等效 = ' + fmt2(row.cumEff) + '%/核">' +
        '<span class="eff-val">' + fmt2(row.cumEff) + '<span class="u">%</span></span>' +
        '<span class="eff-bar"><i style="width:' + cumMeta.bar + '%"></i></span></td>' +
      '<td class="eff ' + stepMeta.cls + '" title="本档 +' + fmt1(row.stepGain) + '% ÷ ' + fmt2(row.stepEq) + ' 核等效 = ' + fmt2(row.stepEff) + '%/核">' +
        '<span class="eff-val">' + fmt2(row.stepEff) + '<span class="u">%</span></span>' +
        '<span class="eff-bar"><i style="width:' + stepMeta.bar + '%"></i></span></td>' +
      '</tr>';
  }

  function render() {
    var plan = C.buildForgePlan(read());
    if (!plan.valid) {
      $('forge-current').textContent = '—';
      return;
    }

    $('forge-current').textContent = fmt1(plan.current.damage) + '%';
    $('forge-summary-sub').textContent =
      plan.current.cores + ' 核 · ' + fmt2(plan.current.eq) + ' 核等效 · ' +
      fmtInt(plan.current.stones) + ' 石';
    $('forge-coeff').textContent = fmtCoeff(plan.coeff) + '%';
    $('forge-plan-note').textContent = '当前 ' + plan.current.cores + ' 核 · ' + fmt2(plan.current.eq) + ' 等效';

    var hint = $('forge-hint');
    if (plan.scoreOut) {
      hint.textContent = '超出 2800–4800，已按 ' + fmtInt(plan.scoreUsed) + ' 计算';
      hint.classList.add('warn');
    } else {
      hint.textContent = '仅支持 2800–4800 · 分段插值';
      hint.classList.remove('warn');
    }

    plan.partNext.forEach(function (item) {
      var el = $('forge-next-' + item.part);
      if (!item.next) {
        el.textContent = '已满 13 级';
        return;
      }
      var n = item.next;
      el.innerHTML = '下一级 ' + n.to + '：<strong>+' + fmt1(n.gain) + '%</strong> · ' +
        fmt2(n.eq) + ' 核等效 · ' + fmt2(n.eff) + '%/核';
      el.title = '核心 ' + n.core + ' + 石头 ' + n.stone + '（' + n.stone + '/150=' + fmt2(n.stone / 150) + ' 核）';
    });

    if (plan.maxed) {
      $('forge-table-wrap').hidden = true;
      $('forge-empty').hidden = false;
      $('forge-best-label').textContent = '已满级';
      $('forge-best-sub').textContent = '四个部位均 13 级';
      $('forge-best-name').textContent = '四个部位均 13 级';
      $('forge-best-desc').textContent = '没有更高神炼等级可以升。';
      $('forge-best-rate').textContent = '—';
      return;
    }

    $('forge-table-wrap').hidden = false;
    $('forge-empty').hidden = true;

    var best = plan.bestWindow;
    var maxCum = Math.max.apply(null, plan.rows.map(function (r) { return r.cumEff; }).concat(0));
    var maxStep = Math.max.apply(null, plan.rows.map(function (r) { return r.stepEff; }).concat(0));
    var bestStep = best ? best.step : -1;

    $('forge-plan-body').innerHTML = plan.rows.map(function (row) {
      return rowHtml(row, maxCum, maxStep, bestStep);
    }).join('');

    if (best) {
      var label = plan.windowKind === 'range' ? '未来约 8–20 核' : '下一档';
      $('forge-best-label').textContent = label;
      $('forge-best-sub').textContent = plan.windowKind === 'range'
        ? '当前档位之后约 8–20 个核心的累计性价比'
        : '当前档位之后最近的分配档位';
      $('forge-best-name').textContent =
        best.targetCores + ' 核 · 武' + best.targetLevels.weapon +
        ' 衣' + best.targetLevels.clothes +
        ' 手' + best.targetLevels.gloves +
        ' 鞋' + best.targetLevels.shoes;
      $('forge-best-desc').textContent =
        '+' + fmt1(best.gain) + '% · +' + fmtInt(best.addedCores) + ' 核新增 / +' +
        fmt2(best.addedEq) + ' 核等效（含石头）';
      $('forge-best-rate').textContent = fmt2(best.cumEff) + '%';
    } else {
      $('forge-best-name').textContent = '—';
      $('forge-best-desc').textContent = '当前没有可计算的分配档位。';
      $('forge-best-rate').textContent = '—';
    }
  }

  function bind() {
    PARTS.forEach(function (part) {
      $('forge-level-' + part.key).addEventListener('change', render);
    });
    $('forge-score').addEventListener('input', render);
    $('forge-score').addEventListener('blur', function () {
      var input = $('forge-score');
      var v = Math.round(Number(input.value));
      if (!Number.isFinite(v)) v = 2800;
      input.value = Math.max(2800, Math.min(4800, v));
      render();
    });
    $('reset-btn').addEventListener('click', function () {
      $('forge-level-weapon').value = 6;
      $('forge-level-clothes').value = 5;
      $('forge-level-gloves').value = 6;
      $('forge-level-shoes').value = 6;
      $('forge-score').value = 3200;
      render();
    });
  }

  populate();
  bind();
  render();
})();

/* 矩阵小队 */
(function () {
  'use strict';

  var C = window.VehicleCalc;
  var STARS = C.MATRIX_STARS;
  var nf0 = { format: function (n) { return window.DSHFmt.int(n); } };
  var nf1 = { format: function (n) { return window.DSHFmt.fixed(n, 1); } };
  var nf2 = { format: function (n) { return window.DSHFmt.fixed(n, 2); } };

  function $(id) { return document.getElementById(id); }
  function fmtInt(n) { return nf0.format(Math.round(Number(n) || 0)); }
  function fmt1(n) { return nf1.format(Number(n) || 0); }
  function fmt2(n) { return nf2.format(Number(n) || 0); }

  function fmtCoeff(n) {
    var v = Number(n) || 0;
    var r = Math.round(v * 100) / 100;
    return Number.isInteger(r) ? nf0.format(r) : nf2.format(r);
  }

  function populate() {
    var select = $('matrix-level');
    select.innerHTML = STARS.map(function (s) {
      return '<option value="' + s.level + '">' + s.name + '</option>';
    }).join('');
    select.value = 0;
  }

  function read() {
    return {
      level: Number($('matrix-level').value),
      score: Number($('matrix-score').value)
    };
  }

  function effMeta(value, max) {
    if (value < 0) return { cls: 'neg', bar: 0 };
    var ratio = max > 0 ? value / max : 0;
    var cls = ratio >= 0.75 ? 'high' : (ratio >= 0.45 ? 'mid' : 'low');
    return { cls: cls, bar: Math.max(0, Math.min(1, ratio)) * 100 };
  }

  function rowHtml(row, maxCum, maxStep, bestTarget) {
    var isBest = row.target === bestTarget;
    var cumMeta = effMeta(row.cumEff, maxCum);
    var stepMeta = effMeta(row.stepEff, maxStep);

    return '<tr class="' + (isBest ? 'is-best' : '') + '">' +
      '<td class="state-cell"><span class="matrix-level-badge">' + row.targetName + '</span>' +
        (isBest ? '<span class="row-tag good">最优</span>' : '') +
      '</td>' +
      '<td class="num dmg"><span class="plus">+</span>' + fmt1(row.cumGain) + '<span class="pct">%</span></td>' +
      '<td class="num dmg step"><span class="plus">+</span>' + fmt1(row.stepGain) + '<span class="pct">%</span></td>' +
      '<td class="cost"><div class="cost-line"><span class="v">' + fmtInt(row.cumEnergy) + '</span><span class="u">能量</span></div>' +
        '<div class="cost-line sub"><span class="v">' + fmtInt(row.cumCore) + '</span><span class="u">核心</span></div></td>' +
      '<td class="cost"><div class="cost-line"><span class="v">' + fmtInt(row.stepEnergy) + '</span><span class="u">能量</span></div>' +
        '<div class="cost-line sub"><span class="v">' + fmtInt(row.stepCore) + '</span><span class="u">核心</span></div></td>' +
      '<td class="eff ' + cumMeta.cls + '" title="累计净提升 +' + fmt1(row.cumNet) + '% ÷ ' + fmtInt(row.cumEnergy) + ' 能量 = ' + fmt2(row.cumEff) + '%/能量">' +
        '<span class="eff-val">' + fmt2(row.cumEff) + '<span class="u">%</span></span>' +
        '<span class="eff-bar"><i style="width:' + cumMeta.bar + '%"></i></span></td>' +
      '<td class="eff ' + stepMeta.cls + '" title="本档：原始 +' + fmt1(row.stepGain) + '% − 核心 ' + row.stepCore + '×13% = ' + fmt1(row.stepNet) + '%；÷ ' + fmtInt(row.stepEnergy) + ' 能量 = ' + fmt2(row.stepEff) + '%/能量">' +
        '<span class="eff-val">' + fmt2(row.stepEff) + '<span class="u">%</span></span>' +
        '<span class="eff-bar"><i style="width:' + stepMeta.bar + '%"></i></span></td>' +
      '</tr>';
  }

  function render() {
    var plan = C.buildMatrixPlan(read());
    if (!plan.valid) {
      $('matrix-current').textContent = '—';
      return;
    }

    var current = plan.current;
    var coreImpact = current.core > 0 ? '-' + fmt1(current.core * C.MATRIX_CORE_VALUE) : '0';
    $('matrix-current').textContent = fmt1(current.damage) + '%';
    $('matrix-current-sub').textContent =
      '累计 ' + fmtInt(current.energy) + ' 能量 · ' + fmtInt(current.core) + ' 核心 · 核心影响 ' +
      coreImpact + '%';
    $('matrix-coeff').textContent = fmtCoeff(plan.coeff) + '%';
    $('matrix-plan-note').textContent = '当前 ' + STARS[plan.level].name;

    $('matrix-best-label').textContent = '当前最优目标';

    var hint = $('matrix-hint');
    if (plan.scoreOut) {
      hint.textContent = '超出 2800–4800，已按 ' + fmtInt(plan.scoreUsed) + ' 计算';
      hint.classList.add('warn');
    } else {
      hint.textContent = '仅支持 2800–4800 · 分段插值';
      hint.classList.remove('warn');
    }

    if (plan.maxed) {
      $('matrix-table-wrap').hidden = true;
      $('matrix-empty').hidden = false;
      $('matrix-best-label').textContent = '已满级';
      $('matrix-best-name').textContent = '已满 11 级';
      $('matrix-best-desc').textContent = '没有更高等级可以升。';
      $('matrix-best-rate').textContent = '—';
      return;
    }

    $('matrix-table-wrap').hidden = false;
    $('matrix-empty').hidden = true;

    var best = plan.best;
    var maxCum = Math.max.apply(null, plan.rows.map(function (r) { return r.cumEff; }).concat(0));
    var maxStep = Math.max.apply(null, plan.rows.map(function (r) { return r.stepEff; }).concat(0));
    var bestTarget = best ? best.target : -1;

    $('matrix-plan-body').innerHTML = plan.rows.map(function (row) {
      return rowHtml(row, maxCum, maxStep, bestTarget);
    }).join('');

    if (best) {
      $('matrix-best-name').textContent = best.targetName + ' · 矩阵能量 ' + fmtInt(best.cumEnergy);
      $('matrix-best-desc').textContent =
        '+' + fmt1(best.cumGain) + '% − 核心 ' + fmtInt(best.cumCore) + '×13% = 净 +' +
        fmt1(best.cumNet) + '% · ' + fmtInt(best.cumEnergy) + ' 矩阵能量';
      $('matrix-best-rate').textContent = fmt2(best.cumEff) + '%';
    } else {
      $('matrix-best-name').textContent = '—';
      $('matrix-best-desc').textContent = '当前没有可计算的等级。';
      $('matrix-best-rate').textContent = '—';
    }
  }

  function bind() {
    $('matrix-level').addEventListener('change', render);
    $('matrix-score').addEventListener('input', render);
    $('matrix-score').addEventListener('blur', function () {
      var input = $('matrix-score');
      var v = Math.round(Number(input.value));
      if (!Number.isFinite(v)) v = 2800;
      input.value = Math.max(2800, Math.min(4800, v));
      render();
    });
    $('reset-btn').addEventListener('click', function () {
      $('matrix-level').value = 0;
      $('matrix-score').value = 3200;
      render();
    });
  }

  populate();
  bind();
  render();
})();

/* 顶部大区切换 */
(function () {
  'use strict';

  var tabs = document.querySelectorAll('.system-tab');
  var panels = {
    vehicles: document.getElementById('tab-vehicles'),
    collection: document.getElementById('tab-collection'),
    heroes: document.getElementById('tab-heroes'),
    forge: document.getElementById('tab-forge'),
    matrix: document.getElementById('tab-matrix')
  };

  Array.prototype.forEach.call(tabs, function (btn) {
    btn.addEventListener('click', function () {
      var key = btn.getAttribute('data-tab');
      Array.prototype.forEach.call(tabs, function (b) {
        b.classList.toggle('active', b === btn);
      });
      Object.keys(panels).forEach(function (k) {
        if (panels[k]) panels[k].hidden = k !== key;
      });
      try {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } catch (e) {
        window.scrollTo(0, 0);
      }
    });
  });
})();

window.__DSH_BOOTED__ = true;
if (window.__DSH_HIDE_BOOT_ERROR__) window.__DSH_HIDE_BOOT_ERROR__();
