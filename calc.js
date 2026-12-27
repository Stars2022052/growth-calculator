/*
 * 载具升星性价比计算引擎
 *
 * 数据来自《性价比计算.xlsx》第 2 个工作表：
 *   星级      同步率    战甲伤害    升到该星所需
 *   金0        60%       555%        （默认已解锁）
 *   金1        65%       585%        20 碎片 + 1 核心
 *   金2        75%       685%        30 碎片 + 1 核心
 *   金3        92%       725%        45 碎片 + 2 核心
 *   金4       112%       825%        65 碎片 + 2 核心
 *   红1       132%       855%       100 碎片 + 4 核心
 *   红2       152%      1100%       140 碎片 + 4 核心
 *   红3       175%      1150%       180 碎片 + 4 核心
 *   红4       200%      1420%       220 碎片 + 6 核心
 *
 * 助战载具（马 / 狼）：技能伤害 = 零件总伤害 × 同步率
 * 出战载具（战甲）：  技能伤害 = 星级基础伤害 + 零件总伤害（出战 100% 生效）
 * 额外核心（超出仓库库存的部分）每颗折算 15% 技能伤害。
 *
 * 零件合成（默认从金色起步）：
 *   2 紫 → 1 紫+1；2 紫+1 → 1 金；3 金 → 1 金+1；3 金+1 → 1 红
 *   因此 1 金 = 4 紫，1 金+1 = 12 紫，1 红 = 36 紫。
 *   金 → 金+1 需要额外 2 金（8 紫）；金+1 → 红 需要额外 2 金+1（24 紫）。
 *   零件钥匙平均 0.39 紫/把。
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.VehicleCalc = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var STARS = [
    { name: '金0', mult: 0.60, armor: 555,  frag: 0,   core: 0 },
    { name: '金1', mult: 0.65, armor: 585,  frag: 20,  core: 1 },
    { name: '金2', mult: 0.75, armor: 685,  frag: 30,  core: 1 },
    { name: '金3', mult: 0.92, armor: 725,  frag: 45,  core: 2 },
    { name: '金4', mult: 1.12, armor: 825,  frag: 65,  core: 2 },
    { name: '红1', mult: 1.32, armor: 855,  frag: 100, core: 4 },
    { name: '红2', mult: 1.52, armor: 1100, frag: 140, core: 4 },
    { name: '红3', mult: 1.75, armor: 1150, frag: 180, core: 4 },
    { name: '红4', mult: 2.00, armor: 1420, frag: 220, core: 6 }
  ];

  var PART = { gold: 27, gold1: 35, red: 42 };
  var PART_SLOTS = 24;
  var CORE_VALUE = 15;
  var MAX_STAR = STARS.length - 1;

  // 载具极限提升（仅助战马/狼；红4后可用）
  var LIMIT_MAX = 10;
  var LIMIT_COSTS = [12, 20, 28, 36, 44, 52, 60, 68, 76, 84];
  var LIMIT_BONUS_INC = [3, 4, 5, 5, 6, 6, 7, 8, 8, 9];
  var LIMIT_COST_CUM = [0];
  var LIMIT_BONUS_CUM = [0];
  (function () {
    var c = 0;
    var b = 0;
    LIMIT_COSTS.forEach(function (v, i) {
      c += v;
      b += LIMIT_BONUS_INC[i];
      LIMIT_COST_CUM.push(c);
      LIMIT_BONUS_CUM.push(b);
    });
  })();

  // 载具零件通用模组（0~7级）
  var MODULE_MAX = 7;
  var MODULE_COSTS = [1, 2, 2, 3, 3, 4, 5];
  var MODULE_SLOTS = [0, 6, 12, 12, 18, 18, 24, 24];
  var MODULE_BONUS_INC = [4, 0, 1.3, 0, 1.7, 0, 2.5];
  var MODULE_COST_CUM = [0];
  var MODULE_BONUS_CUM = [0];
  (function () {
    var c = 0;
    var b = 0;
    MODULE_COSTS.forEach(function (v, i) {
      c += v;
      b += MODULE_BONUS_INC[i];
      MODULE_COST_CUM.push(c);
      MODULE_BONUS_CUM.push(b);
    });
  })();

  // 游戏更新：远征分数对应的“技能伤害/系数”整体 +300%。
  // 旧 K（21~41）→ 新 K = 旧 K + 3；页面显示的系数仍为 K×100%。
  var EXPEDITION_SKILL_OFFSET = 300;
  var VEHICLES = {
    horse: { name: '马', role: '助战', assist: true },
    wolf:  { name: '狼', role: '助战', assist: true },
    armor: { name: '战甲', role: '出战', assist: false }
  };
  var ORDER = ['horse', 'wolf', 'armor'];

  // 以紫零件为等价单位
  var PART_PURPLE = { purple: 1, purple1: 2, gold: 4, gold1: 12, red: 36 };
  var PART_UPGRADES = [
    { from: 'gold',  to: 'gold1', label: '金 → 金+1', cost: 8,  delta: 8 },
    { from: 'gold1', to: 'red',   label: '金+1 → 红', cost: 24, delta: 7 }
  ];
  var PART_ITEMS = [
    { id: 'key',      name: '载具钥匙',           sub: '零件宝箱钥匙', purple: 0.39, img: 'key',          plus: false },
    { id: 'red',      name: '传奇零件自选箱',     sub: '红色',         purple: 36,   img: 'chest-red',    plus: false },
    { id: 'gold1',    name: '史诗+1零件自选箱',   sub: '金+1',         purple: 12,   img: 'chest-gold1',  plus: false },
    { id: 'gold',     name: '史诗零件自选箱',     sub: '金色',         purple: 4,    img: 'chest-gold',   plus: false },
    { id: 'purple1',  name: '杰出+1零件自选箱',   sub: '紫+1',         purple: 2,    img: 'chest-purple1', plus: false },
    { id: 'purple',   name: '杰出零件自选箱',     sub: '紫色',         purple: 1,    img: 'chest-purple', plus: false }
  ];
  var FRAGMENT_ITEMS = [
    { id: 'frag-box',   name: '传奇载具碎片自选箱', img: 'frag-box',   choose: true },
    { id: 'frag-horse', name: '僵尸马碎片',         img: 'frag-horse', vehicle: 'horse' },
    { id: 'frag-wolf',  name: '幽冥狼碎片',         img: 'frag-wolf',  vehicle: 'wolf' },
    { id: 'frag-armor', name: '毁灭战甲碎片',       img: 'frag-armor', vehicle: 'armor' }
  ];

  // 彩收藏 · 终极无限源
  // gain 是“该星词条约等于多少技能伤害”（百分点）；
  // dynamic 为受远征系数影响的倍率（金5=2.7、红3=6、红5=5.4），
  // 实际提升 = dynamic × 远征系数 K（K 为 21~41 的数值）。
  var COLLECTION_STARS = [
    { name: '未解锁', gain: 0,   chest: 0, hearts: 0 },
    { name: '金1',   gain: 110, chest: 1, hearts: 0 },
    { name: '金2',   gain: 15,  chest: 1, hearts: 10 },
    { name: '金3',   gain: 115, chest: 1, hearts: 10 },
    { name: '金4',   gain: 15,  chest: 1, hearts: 10 },
    { name: '金5',   gain: 0,   chest: 2, hearts: 20, dynamic: 2.7 },
    { name: '红1',   gain: 210, chest: 2, hearts: 20 },
    { name: '红2',   gain: 27,  chest: 2, hearts: 20 },
    { name: '红3',   gain: 0,   chest: 3, hearts: 30, dynamic: 6 },
    { name: '红4',   gain: 27,  chest: 3, hearts: 30 },
    { name: '红5',   gain: 0,   chest: 4, hearts: 40, dynamic: 5.4 }
  ];
  var COLLECTION_MAX = COLLECTION_STARS.length - 1;

  // 神火特工
  var HERO_ORDER = ['nezha', 'vulcan', 'loki'];
  var HEROES = {
    nezha: { name: '哪吒' },
    vulcan: { name: '伏尔甘' },
    loki: { name: '洛基' }
  };
  var HERO_STARS = [
    { name: '未解锁', frag: 0,   core: 0 },
    { name: '金1',   frag: 80,  core: 0 },
    { name: '金2',   frag: 10,  core: 0 },
    { name: '金3',   frag: 20,  core: 0 },
    { name: '金4',   frag: 30,  core: 0 },
    { name: '金5',   frag: 60,  core: 0 },
    { name: '金6',   frag: 100, core: 0 },
    { name: '红1',   frag: 30,  core: 1 },
    { name: '红2',   frag: 50,  core: 1 },
    { name: '红3',   frag: 70,  core: 1 },
    { name: '红4',   frag: 90,  core: 1 },
    { name: '红5',   frag: 120, core: 1 },
    { name: '红6',   frag: 160, core: 1 }
  ];
  var HERO_MAX = HERO_STARS.length - 1;
  var HERO_CORE_VALUE = 13;

  // 数值为百分点（20 表示 20%）；time 为触发时间百分比。
  var HERO_VALUES = {
    nezha: {
      dmg:  [0, 0, 0, 0, 0, 0, 0, 20, 40, 40, 70, 70, 100],
      time: [0, 0, 0, 0, 0, 0, 0, 25, 25, 25, 25, 25, 50]
    },
    vulcan: {
      dmg:  [0, 0, 0, 0, 0, 0, 0, 20, 20, 20, 20, 20, 50],
      crit: [0, 0, 0, 0, 0, 0, 0, 0,  30, 30, 60, 60, 60]
    },
    loki: {
      dmg:  [0, 0, 0, 0, 0, 0, 0, 11.7, 28, 28, 58.7, 58.7, 91.7],
      time: [0, 0, 0, 0, 0, 0, 0, 150, 150, 150, 200, 200, 200]
    }
  };

  // 矩阵小队 · 0~11级
  // 表中 2/3/5/6/7/9/10 级的增幅已按 ×0.3 粗略折算；
  // 1/4/8/11 级为 ×远征系数。
  var MATRIX_STARS = [
    { level: 0,  name: '未解锁', gain: 0,  energy: 0,   core: 0 },
    { level: 1,  name: '1级',  gain: 0,  energy: 25,  core: 1, dynamic: 6 },
    { level: 2,  name: '2级',  gain: 78, energy: 30,  core: 1 },
    { level: 3,  name: '3级',  gain: 45, energy: 35,  core: 1 },
    { level: 4,  name: '4级',  gain: 0,  energy: 40,  core: 2, dynamic: 7.55 },
    { level: 5,  name: '5级',  gain: 78, energy: 45,  core: 2 },
    { level: 6,  name: '6级',  gain: 48, energy: 55,  core: 2 },
    { level: 7,  name: '7级',  gain: 30, energy: 65,  core: 2 },
    { level: 8,  name: '8级',  gain: 0,  energy: 75,  core: 3, dynamic: 8.8 },
    { level: 9,  name: '9级',  gain: 75, energy: 90,  core: 3 },
    { level: 10, name: '10级', gain: 78, energy: 105, core: 3 },
    { level: 11, name: '11级', gain: 0,  energy: 120, core: 3, dynamic: 9.7 }
  ];
  var MATRIX_MAX = MATRIX_STARS.length - 1;
  var MATRIX_CORE_VALUE = 13;
  // gain 为“该级新增的等效技能伤害”（百分点）。
  // 5级、13级、鞋子8级 的实际值由远征系数覆盖，见 forgeGain()。
  var FORGE_PARTS = [
    { key: 'weapon',  name: '武器', short: '武', gains: [147, 15, 0, 60, 230, 77, 0, 45, 105, 30, 50, 100, 80] },
    { key: 'clothes', name: '衣服', short: '衣', gains: [147, 0,  0, 47, 230, 55, 0, 40, 60,  0,  40, 40,  80] },
    { key: 'gloves',  name: '手套', short: '手', gains: [147, 15, 0, 47, 230, 77, 0, 140, 150, 30, 240, 160, 80] },
    { key: 'shoes',   name: '鞋子', short: '鞋', gains: [147, 0,  0, 40, 230, 55, 0, 190, 140, 0,  120, 200, 80] }
  ];

  // 四个部位的单级资源完全相同：每级神炼核心 + 一种石头。
  var FORGE_COSTS = [
    { core: 1, stone: 40 },
    { core: 1, stone: 40 },
    { core: 2, stone: 80 },
    { core: 2, stone: 80 },
    { core: 4, stone: 100 },
    { core: 4, stone: 100 },
    { core: 4, stone: 100 },
    { core: 6, stone: 150 },
    { core: 6, stone: 150 },
    { core: 6, stone: 150 },
    { core: 8, stone: 250 },
    { core: 8, stone: 250 },
    { core: 8, stone: 250 }
  ];

  var FORGE_CUM = [{ core: 0, stone: 0, eq: 0 }];
  (function () {
    var c = 0;
    var s = 0;
    FORGE_COSTS.forEach(function (item) {
      c += item.core;
      s += item.stone;
      FORGE_CUM.push({ core: c, stone: s, eq: c + s / 150 });
    });
  })();

  // 神炼核心分配表（总核心数 → 四部位等级），来自“全分配”工作表。
  var FORGE_ALLOCATIONS = [
    { cores: 23, weapon: 5, clothes: 2, gloves: 5, shoes: 1 },
    { cores: 27, weapon: 5, clothes: 2, gloves: 6, shoes: 1 },
    { cores: 31, weapon: 5, clothes: 5, gloves: 5, shoes: 1 },
    { cores: 35, weapon: 6, clothes: 5, gloves: 5, shoes: 1 },
    { cores: 39, weapon: 6, clothes: 5, gloves: 6, shoes: 1 },
    { cores: 40, weapon: 5, clothes: 5, gloves: 5, shoes: 5 },
    { cores: 44, weapon: 6, clothes: 5, gloves: 5, shoes: 5 },
    { cores: 48, weapon: 6, clothes: 5, gloves: 6, shoes: 5 },
    { cores: 52, weapon: 6, clothes: 5, gloves: 6, shoes: 6 },
    { cores: 54, weapon: 5, clothes: 5, gloves: 5, shoes: 8 },
    { cores: 56, weapon: 6, clothes: 6, gloves: 6, shoes: 6 },
    { cores: 58, weapon: 6, clothes: 5, gloves: 5, shoes: 8 },
    { cores: 60, weapon: 5, clothes: 5, gloves: 5, shoes: 9 },
    { cores: 62, weapon: 6, clothes: 5, gloves: 6, shoes: 8 },
    { cores: 64, weapon: 6, clothes: 5, gloves: 5, shoes: 9 },
    { cores: 68, weapon: 6, clothes: 5, gloves: 6, shoes: 9 },
    { cores: 72, weapon: 6, clothes: 6, gloves: 6, shoes: 9 },
    { cores: 74, weapon: 5, clothes: 5, gloves: 11, shoes: 5 },
    { cores: 78, weapon: 6, clothes: 5, gloves: 11, shoes: 5 },
    { cores: 80, weapon: 5, clothes: 5, gloves: 9, shoes: 9 },
    { cores: 82, weapon: 5, clothes: 5, gloves: 12, shoes: 5 },
    { cores: 84, weapon: 6, clothes: 5, gloves: 9, shoes: 9 },
    { cores: 86, weapon: 6, clothes: 5, gloves: 12, shoes: 5 },
    { cores: 88, weapon: 6, clothes: 6, gloves: 9, shoes: 9 },
    { cores: 90, weapon: 6, clothes: 5, gloves: 12, shoes: 6 },
    { cores: 92, weapon: 6, clothes: 5, gloves: 11, shoes: 8 },
    { cores: 94, weapon: 5, clothes: 5, gloves: 11, shoes: 9 },
    { cores: 96, weapon: 5, clothes: 5, gloves: 12, shoes: 8 },
    { cores: 98, weapon: 6, clothes: 5, gloves: 11, shoes: 9 },
    { cores: 100, weapon: 6, clothes: 5, gloves: 12, shoes: 8 },
    { cores: 102, weapon: 5, clothes: 5, gloves: 12, shoes: 9 },
    { cores: 106, weapon: 6, clothes: 5, gloves: 12, shoes: 9 },
    { cores: 110, weapon: 6, clothes: 6, gloves: 12, shoes: 9 },
    { cores: 114, weapon: 6, clothes: 5, gloves: 13, shoes: 9 },
    { cores: 116, weapon: 5, clothes: 5, gloves: 11, shoes: 12 },
    { cores: 118, weapon: 6, clothes: 6, gloves: 13, shoes: 9 },
    { cores: 120, weapon: 6, clothes: 5, gloves: 11, shoes: 12 },
    { cores: 124, weapon: 5, clothes: 5, gloves: 12, shoes: 12 },
    { cores: 128, weapon: 6, clothes: 5, gloves: 12, shoes: 12 },
    { cores: 132, weapon: 6, clothes: 6, gloves: 12, shoes: 12 },
    { cores: 136, weapon: 6, clothes: 5, gloves: 12, shoes: 13 },
    { cores: 140, weapon: 6, clothes: 6, gloves: 12, shoes: 13 },
    { cores: 144, weapon: 6, clothes: 5, gloves: 13, shoes: 13 },
    { cores: 148, weapon: 6, clothes: 6, gloves: 13, shoes: 13 },
    { cores: 152, weapon: 9, clothes: 5, gloves: 12, shoes: 13 },
    { cores: 154, weapon: 10, clothes: 6, gloves: 12, shoes: 12 },
    { cores: 156, weapon: 9, clothes: 6, gloves: 12, shoes: 13 },
    { cores: 160, weapon: 9, clothes: 5, gloves: 13, shoes: 13 },
    { cores: 162, weapon: 10, clothes: 6, gloves: 12, shoes: 13 },
    { cores: 164, weapon: 9, clothes: 6, gloves: 13, shoes: 13 },
    { cores: 170, weapon: 10, clothes: 6, gloves: 13, shoes: 13 },
    { cores: 174, weapon: 12, clothes: 5, gloves: 12, shoes: 13 },
    { cores: 178, weapon: 12, clothes: 6, gloves: 12, shoes: 13 },
    { cores: 182, weapon: 12, clothes: 5, gloves: 13, shoes: 13 },
    { cores: 186, weapon: 12, clothes: 6, gloves: 13, shoes: 13 },
    { cores: 190, weapon: 13, clothes: 5, gloves: 13, shoes: 13 },
    { cores: 194, weapon: 13, clothes: 6, gloves: 13, shoes: 13 },
    { cores: 202, weapon: 12, clothes: 9, gloves: 13, shoes: 13 },
    { cores: 204, weapon: 13, clothes: 8, gloves: 13, shoes: 13 },
    { cores: 210, weapon: 13, clothes: 9, gloves: 13, shoes: 13 },
    { cores: 224, weapon: 13, clothes: 11, gloves: 13, shoes: 13 },
    { cores: 232, weapon: 12, clothes: 13, gloves: 13, shoes: 13 },
    { cores: 240, weapon: 13, clothes: 13, gloves: 13, shoes: 13 }
  ];

  function assistPartTotal(parts) {
    var p = parts || {};
    return (Number(p.gold) || 0) * PART.gold +
           (Number(p.gold1) || 0) * PART.gold1 +
           (Number(p.red) || 0) * PART.red;
  }

  function clampLimit(level) {
    var n = Math.floor(Number(level) || 0);
    return Math.max(0, Math.min(LIMIT_MAX, n));
  }

  function limitBonus(level) {
    return LIMIT_BONUS_CUM[clampLimit(level)] || 0;
  }

  function moduleLevelOf(input) {
    var m = input && input.module ? input.module : (input || {});
    var level = Math.floor(Number(m.level) || 0);
    return Math.max(0, Math.min(MODULE_MAX, level));
  }

  function modulePartsAvailable(level) {
    return MODULE_SLOTS[Math.max(0, Math.min(MODULE_MAX, Math.floor(Number(level) || 0)))] || 0;
  }

  function modulePartTotal(parts) {
    return assistPartTotal(parts);
  }

  function moduleBonusPct(level) {
    var lv = Math.max(0, Math.min(MODULE_MAX, Math.floor(Number(level) || 0)));
    return MODULE_BONUS_CUM[lv] || 0;
  }

  /**
   * 通用模组独立增伤等效技能伤害。
   * 载具增伤 b%（例如 4）等效于 b% ×（号技能伤害 + 100%）。
   * 号技能伤害 = 远征分数对应的技能伤害（已整体 +300%）。
   */
  function moduleBonus(level, score) {
    var bonus = moduleBonusPct(level);
    if (bonus <= 0) return 0;
    var scoreUsed = Number.isFinite(Number(score)) ? Number(score) : 3200;
    var skillDamage = expeditionK(scoreUsed) * 100;
    return bonus * (skillDamage + 100) / 100;
  }

  function moduleTotal(input, score) {
    var m = input && input.module ? input.module : (input || {});
    var level = moduleLevelOf(m);
    var parts = m.parts || { gold: 0, gold1: 0, red: 0 };
    var partDamage = modulePartTotal(parts);
    var bonus = moduleBonus(level, score);
    return {
      level: level,
      slots: modulePartsAvailable(level),
      partDamage: partDamage,
      bonus: bonus,
      total: partDamage + bonus,
      cost: MODULE_COST_CUM[level]
    };
  }

  /** 单辆载具在指定星级/极限等级时的技能伤害（百分点）。 */
  function damageOf(vehicle, starIndex, parts, limitLevel) {
    var s = STARS[Math.max(0, Math.min(MAX_STAR, starIndex))];
    if (VEHICLES[vehicle].assist) {
      var lv = starIndex === MAX_STAR ? clampLimit(limitLevel) : 0;
      var mult = s.mult + limitBonus(lv) / 100;
      return assistPartTotal(parts) * mult;
    }
    return s.armor + assistPartTotal(parts);
  }

  /** 当前三辆载具的总技能伤害（不含通用模组）。 */
  function totalDamage(stars, parts, limits) {
    var lim = limits || {};
    return damageOf('horse', stars.horse, parts.horse, lim.horse) +
           damageOf('wolf', stars.wolf, parts.wolf, lim.wolf) +
           damageOf('armor', stars.armor, parts.armor, 0);
  }

  /** 三辆载具 + 通用模组的当前总伤害。 */
  function totalAllDamage(stars, parts, limits, module, score) {
    return totalDamage(stars, parts, limits) + moduleTotal(module || {}, score).total;
  }

  /** 从 fromStar 升到 toStar 的累计消耗（不含 fromStar 本身）。 */
  function sumCost(fromStar, toStar) {
    var frag = 0;
    var core = 0;
    for (var i = fromStar + 1; i <= toStar; i++) {
      frag += STARS[i].frag;
      core += STARS[i].core;
    }
    return { frag: frag, core: core };
  }

  /** 校验输入；返回中文错误列表，空数组表示合法。 */
  function validateInput(input) {
    var errors = [];
    if (!input || !input.stars) return ['缺少载具星级'];

    ORDER.forEach(function (key) {
      var v = input.stars[key];
      if (!Number.isInteger(v) || v < 0 || v > MAX_STAR) {
        errors.push(VEHICLES[key].name + '：星级数据无效');
      }
    });

    ['horse', 'wolf', 'armor'].forEach(function (key) {
      var p = input.parts && input.parts[key];
      if (!p) {
        errors.push(VEHICLES[key].name + '：缺少零件配置');
        return;
      }
      var vals = [p.gold, p.gold1, p.red].map(Number);
      var bad = vals.some(function (n) {
        return !Number.isInteger(n) || n < 0 || n > PART_SLOTS;
      });
      if (bad) {
        errors.push(VEHICLES[key].name + '：零件数量需为 0–24 的整数');
        return;
      }
      var sum = vals[0] + vals[1] + vals[2];
      if (sum !== PART_SLOTS) {
        errors.push(
          VEHICLES[key].name + '：零件共 ' + sum + ' 个，' +
          (sum < PART_SLOTS ? '还差 ' : '多出 ') +
          Math.abs(PART_SLOTS - sum) + ' 个（每辆需 24 个）'
        );
      }
    });

    var cores = Number(input.cores);
    if (!Number.isInteger(cores) || cores < 0) {
      errors.push('仓库核心：需为 0 以上的整数');
    }

    ['horse', 'wolf'].forEach(function (key) {
      var lv = input.limits ? input.limits[key] : 0;
      if (!Number.isInteger(Number(lv)) || Number(lv) < 0 || Number(lv) > LIMIT_MAX) {
        errors.push(VEHICLES[key].name + '：极限提升等级需为 0–10 的整数');
      }
      if (input.stars && input.stars[key] < MAX_STAR && Number(lv) > 0) {
        errors.push(VEHICLES[key].name + '：极限提升需要先到红4');
      }
    });

    if (input.module) {
      var ml = Number(input.module.level);
      if (!Number.isInteger(ml) || ml < 0 || ml > MODULE_MAX) {
        errors.push('通用模组：等级需为 0–7 的整数');
      } else {
        var mp = input.module.parts || {};
        var mv = [mp.gold, mp.gold1, mp.red].map(Number);
        var mgood = mv.every(function (n) { return Number.isInteger(n) && n >= 0 && n <= PART_SLOTS; });
        if (!mgood) {
          errors.push('通用模组：零件数量需为 0–24 的整数');
        } else {
          var msum = mv[0] + mv[1] + mv[2];
          var mslots = modulePartsAvailable(ml);
          if (msum > mslots) {
            errors.push('通用模组：已放 ' + msum + ' 个零件，超过当前 ' + mslots + ' 个插槽');
          }
        }
      }
    }

    return errors;
  }

  /**
   * 评估一次「从 from 星升到 to 星」的打包升级。
   * 打包升级会一次性付清中间所有星级，因此可以避免单独列出负收益的过渡星。
   */
  function evaluateUpgrade(vehicle, fromStar, toStar, parts, stock, limitLevel) {
    var cost = sumCost(fromStar, toStar);
    var raw = damageOf(vehicle, toStar, parts, limitLevel) - damageOf(vehicle, fromStar, parts, limitLevel);
    var extra = Math.max(0, cost.core - Math.max(0, stock));
    var net = raw - CORE_VALUE * extra;
    var eff = cost.frag > 0 ? net / cost.frag : 0;

    var steps = [];
    for (var i = fromStar + 1; i <= toStar; i++) {
      steps.push({ star: STARS[i].name, frag: STARS[i].frag, core: STARS[i].core });
    }

    return {
      type: 'star',
      vehicle: vehicle,
      from: fromStar,
      to: toStar,
      fromStar: STARS[fromStar].name,
      toStar: STARS[toStar].name,
      limitFrom: limitLevel || 0,
      limitTo: limitLevel || 0,
      frag: cost.frag,
      core: cost.core,
      raw: raw,
      extra: extra,
      net: net,
      eff: eff,
      steps: steps
    };
  }

  /** 极限提升候选：只耗碎片，不耗核心；仅助战且红4。 */
  function evaluateLimit(vehicle, fromLimit, toLimit, parts) {
    var fromL = clampLimit(fromLimit);
    var toL = clampLimit(toLimit);
    if (toL <= fromL) return null;
    var frag = LIMIT_COST_CUM[toL] - LIMIT_COST_CUM[fromL];
    var partTotal = assistPartTotal(parts);
    var raw = partTotal * (LIMIT_BONUS_CUM[toL] - LIMIT_BONUS_CUM[fromL]) / 100;
    return {
      type: 'limit',
      vehicle: vehicle,
      from: MAX_STAR,
      to: MAX_STAR,
      fromStar: STARS[MAX_STAR].name,
      toStar: STARS[MAX_STAR].name,
      limitFrom: fromL,
      limitTo: toL,
      frag: frag,
      core: 0,
      raw: raw,
      extra: 0,
      net: raw,
      eff: frag > 0 ? raw / frag : 0,
      steps: []
    };
  }

  function compareCandidates(a, b) {
    if (Math.abs(b.eff - a.eff) > 1e-9) return b.eff - a.eff;
    // 同性价比时优先更短、更容易达成的档位
    if (a.frag !== b.frag) return a.frag - b.frag;
    if (Math.abs(b.net - a.net) > 1e-9) return b.net - a.net;
    var ai = ORDER.indexOf(a.vehicle);
    var bi = ORDER.indexOf(b.vehicle);
    if (ai !== bi) return ai - bi;
    // 同一载具完全同值时，先升星后极限，保持原有行为
    if (a.type !== b.type) return a.type === 'star' ? -1 : 1;
    return 0;
  }

  /**
   * 生成升级顺序。
   *
   * 每一步都把「某辆载具从当前星级一路升到某个目标星级」视为一个候选包，
   * 计算该包扣除额外核心折损后的每碎片收益，取当前收益最高的包。
   * 这样可以自动把「先做一档不划算、但下一档很赚」的连续升级合并，避免
   * 出现单独一条负收益过渡档。
   */
  function buildPlan(input) {
    var errors = validateInput(input);
    if (errors.length) {
      return {
        valid: false, errors: errors, rows: [], maxed: false,
        startDamage: 0, maxDamage: 0, totalGain: 0,
        totalFrag: 0, totalCore: 0, totalExtra: 0
      };
    }

    var stars = {
      horse: input.stars.horse,
      wolf: input.stars.wolf,
      armor: input.stars.armor
    };
    var limits = { horse: 0, wolf: 0, armor: 0 };
    ['horse', 'wolf'].forEach(function (key) {
      var lv = input.limits ? input.limits[key] : 0;
      limits[key] = stars[key] === MAX_STAR ? clampLimit(lv) : 0;
    });

    var parts = input.parts || {};
    var module = {
      level: moduleLevelOf(input),
      parts: (input.module && input.module.parts) || { gold: 0, gold1: 0, red: 0 }
    };

    var rawScore = Number(input.score);
    if (!Number.isFinite(rawScore)) rawScore = 3200;
    var scoreUsed = Math.max(2800, Math.min(4800, rawScore));
    var scoreOut = rawScore < 2800 || rawScore > 4800;

    var stock0 = Math.max(0, Math.floor(Number(input.cores) || 0));
    var stock = stock0;
    var startDamage = totalAllDamage(stars, parts, limits, module, scoreUsed);
    var maxStars = { horse: MAX_STAR, wolf: MAX_STAR, armor: MAX_STAR };
    var maxLimits = { horse: LIMIT_MAX, wolf: LIMIT_MAX, armor: 0 };
    var maxDamage = totalAllDamage(maxStars, parts, maxLimits, module, scoreUsed);

    var rows = [];
    var cumFrag = 0;
    var cumCore = 0;
    var cumExtra = 0;
    var cumRaw = 0;
    var guard = 0;

    while (guard++ < 64) {
      var open = ORDER.some(function (key) {
        return stars[key] < MAX_STAR ||
          (VEHICLES[key].assist && stars[key] === MAX_STAR && limits[key] < LIMIT_MAX);
      });
      if (!open) break;

      var candidates = [];
      ORDER.forEach(function (key) {
        if (stars[key] < MAX_STAR) {
          for (var to = stars[key] + 1; to <= MAX_STAR; to++) {
            candidates.push(evaluateUpgrade(key, stars[key], to, parts[key], stock, limits[key]));
          }
        }
        if (VEHICLES[key].assist && stars[key] === MAX_STAR && limits[key] < LIMIT_MAX) {
          for (var toL = limits[key] + 1; toL <= LIMIT_MAX; toL++) {
            candidates.push(evaluateLimit(key, limits[key], toL, parts[key]));
          }
        }
      });
      candidates.sort(compareCandidates);
      var pick = candidates[0];
      if (!pick) break;

      if (pick.type === 'star') {
        stock -= Math.min(stock, pick.core);
        stars[pick.vehicle] = pick.to;
      } else {
        limits[pick.vehicle] = pick.limitTo;
      }

      cumFrag += pick.frag;
      cumCore += pick.core;
      cumExtra += pick.extra;
      cumRaw += pick.raw;

      var state = {
        horse: stars.horse,
        wolf: stars.wolf,
        armor: stars.armor
      };
      var stateLimits = {
        horse: limits.horse,
        wolf: limits.wolf,
        armor: limits.armor
      };
      var cumNet = cumRaw - CORE_VALUE * cumExtra;

      rows.push({
        step: rows.length + 1,
        type: pick.type,
        vehicle: pick.vehicle,
        from: pick.from,
        to: pick.to,
        fromStar: pick.fromStar,
        toStar: pick.toStar,
        limitFrom: pick.limitFrom,
        limitTo: pick.limitTo,
        state: state,
        limits: stateLimits,
        rawGain: pick.raw,
        stepFrag: pick.frag,
        stepCore: pick.core,
        stepExtra: pick.extra,
        stepNet: pick.net,
        stepEff: pick.eff,
        cumRaw: cumRaw,
        cumFrag: cumFrag,
        cumCore: cumCore,
        cumExtra: cumExtra,
        cumNet: cumNet,
        cumEff: cumFrag > 0 ? cumNet / cumFrag : 0,
        totalDamage: startDamage + cumRaw,
        stockAfter: stock,
        steps: pick.steps,
        limitFromIncrement: pick.limitTo - pick.limitFrom
      });
    }

    var last = rows[rows.length - 1];
    return {
      valid: true,
      errors: [],
      rows: rows,
      maxed: rows.length === 0,
      startDamage: startDamage,
      maxDamage: maxDamage,
      totalGain: maxDamage - startDamage,
      totalFrag: last ? last.cumFrag : 0,
      totalCore: last ? last.cumCore : 0,
      totalExtra: last ? last.cumExtra : 0,
      stock0: stock0,
      scoreUsed: scoreUsed,
      scoreOut: scoreOut,
      module: module
    };
  }

  /**
   * 零件升级时，1 点零件伤害在对应载具上实际折算成多少技能伤害。
   * 战甲出战，零件 100% 生效；马 / 狼按星级同步率生效。
   */
  function vehiclePartMultiplier(vehicle, stars, limits) {
    if (vehicle === 'module') return 1;
    if (!VEHICLES[vehicle].assist) return 1;
    var idx = Math.max(0, Math.min(MAX_STAR, Number(stars[vehicle]) || 0));
    var lim = limits ? clampLimit(limits[vehicle] || 0) : 0;
    return STARS[idx].mult + (idx === MAX_STAR ? limitBonus(lim) / 100 : 0);
  }

  function partUpgradeOptions(input) {
    var options = [];
    var targets = ORDER.concat(['module']);
    targets.forEach(function (key) {
      var p = key === 'module'
        ? ((input.module && input.module.parts) || {})
        : ((input.parts && input.parts[key]) || {});
      var mult = vehiclePartMultiplier(key, input.stars, input.limits);
      var vehicleName = key === 'module' ? '通用模组' : VEHICLES[key].name;
      PART_UPGRADES.forEach(function (upgrade) {
        var count = Number(p[upgrade.from]) || 0;
        var damage = upgrade.delta * mult;
        options.push({
          vehicle: key,
          vehicleName: vehicleName,
          from: upgrade.from,
          to: upgrade.to,
          label: upgrade.label,
          count: count,
          cost: upgrade.cost,
          delta: upgrade.delta,
          mult: mult,
          damage: damage,
          rate: damage / upgrade.cost
        });
      });
    });
    return options;
  }

  /**
   * 零件区数据：
   * - 各载具「金→金+1 / 金+1→红」的单件伤害、每紫收益、可升件数
   * - 当前最优档位
   * - 钥匙 / 5 种自选箱按紫零件等价折算出的技能伤害
   */
  function buildPartSection(input) {
    var options = partUpgradeOptions(input);
    var available = options.filter(function (o) { return o.count > 0; });
    available.sort(function (a, b) {
      if (Math.abs(b.rate - a.rate) > 1e-9) return b.rate - a.rate;
      if (Math.abs(b.damage - a.damage) > 1e-9) return b.damage - a.damage;
      var targets = ORDER.concat(['module']);
      return targets.indexOf(a.vehicle) - targets.indexOf(b.vehicle);
    });

    var best = available[0] || null;
    var bestTies = best ? available.filter(function (o) {
      return Math.abs(o.rate - best.rate) < 1e-9;
    }) : [];
    var totalDamage = options.reduce(function (sum, o) {
      return sum + o.count * o.damage;
    }, 0);

    var items = PART_ITEMS.map(function (item) {
      var damage = best ? Math.min(item.purple * best.rate, totalDamage) : 0;
      return {
        id: item.id,
        name: item.name,
        sub: item.sub,
        purple: item.purple,
        img: item.img,
        plus: item.plus,
        damage: damage,
        rate: item.purple > 0 ? damage / item.purple : 0
      };
    });

    return {
      options: options,
      available: available,
      best: best,
      bestTies: bestTies,
      items: items,
      totalDamage: totalDamage
    };
  }

  /**
   * 载具碎片区：每片碎片按「该载具下一星」的净技能伤害提升 ÷ 该星碎片数折算。
   * 自选箱可任选三辆载具之一，因此取三者中的最高值。
   */
  function buildFragmentSection(input) {
    var stock = Math.max(0, Math.floor(Number(input.cores) || 0));
    var perVehicle = {};

    ORDER.forEach(function (key) {
      var from = input.stars[key];
      if (from >= MAX_STAR) {
        perVehicle[key] = {
          vehicle: key, maxed: true, fromStar: STARS[from].name, toStar: null,
          frag: 0, core: 0, extra: 0, raw: 0, net: 0, rate: 0
        };
        return;
      }
      var to = from + 1;
      // 战甲碎片按“下一个偶数星档位”计算：金2 / 金4 / 红4。
      // 马 / 狼仍按下一星计算。
      if (key === 'armor') {
        if (from <= 1) to = 2;
        else if (from <= 3) to = 4;
        else to = 8;
      }
      var cost = sumCost(from, to);
      var frag = cost.frag;
      var core = cost.core;
      var raw = damageOf(key, to, input.parts[key]) - damageOf(key, from, input.parts[key]);
      var extra = Math.max(0, core - stock);
      var net = raw - CORE_VALUE * extra;
      perVehicle[key] = {
        vehicle: key, maxed: false,
        from: from, to: to, fromStar: STARS[from].name, toStar: STARS[to].name,
        frag: frag, core: core, extra: extra, raw: raw, net: net,
        rate: frag > 0 ? net / frag : 0
      };
    });

    var candidates = ORDER.filter(function (key) {
      return !perVehicle[key].maxed && perVehicle[key].rate > 0;
    });
    var bestRate = candidates.length
      ? Math.max.apply(null, candidates.map(function (key) { return perVehicle[key].rate; }))
      : 0;
    var topKeys = candidates.filter(function (key) {
      return Math.abs(perVehicle[key].rate - bestRate) < 1e-9;
    });

    var items = FRAGMENT_ITEMS.map(function (item) {
      if (item.choose) {
        return {
          id: item.id,
          name: item.name,
          choose: true,
          rate: bestRate,
          detail: topKeys.length
            ? '任选 · 取最高：' + topKeys.map(function (key) { return VEHICLES[key].name; }).join(' / ')
            : '全部满星',
          maxed: topKeys.length === 0
        };
      }

      var p = perVehicle[item.vehicle];
      var detail;
      if (p.maxed) {
        detail = '已满星';
      } else {
        detail = p.fromStar + '→' + p.toStar + ' · ' + p.frag + '片';
        if (p.extra > 0) detail += ' · 补' + p.extra + '核';
      }
      return {
        id: item.id,
        name: item.name,
        choose: false,
        vehicle: item.vehicle,
        vehicleName: VEHICLES[item.vehicle].name,
        rate: p.rate,
        detail: detail,
        maxed: p.maxed
      };
    });

    return {
      stock: stock,
      perVehicle: perVehicle,
      items: items,
      bestRate: bestRate,
      topKeys: topKeys
    };
  }

  /**
   * 载具极限提升区：仅马/狼（助战），红4后可用；只耗碎片，不耗核心。
   */
  function buildLimitSection(input) {
    var perVehicle = {};
    ['horse', 'wolf'].forEach(function (key) {
      var star = input.stars[key];
      var lv = star === MAX_STAR ? clampLimit(input.limits ? input.limits[key] : 0) : 0;
      var partTotal = assistPartTotal(input.parts[key]);
      if (star < MAX_STAR) {
        perVehicle[key] = {
          vehicle: key, locked: true, maxed: false,
          detail: '需先把' + VEHICLES[key].name + '升到红4',
          limit: 0, rate: 0, gain: 0, frag: 0
        };
        return;
      }
      if (lv >= LIMIT_MAX) {
        perVehicle[key] = {
          vehicle: key, locked: false, maxed: true,
          detail: '极限提升已满 10 级',
          limit: lv, rate: 0, gain: 0, frag: 0
        };
        return;
      }
      var next = lv + 1;
      var frag = LIMIT_COSTS[next - 1];
      var gain = partTotal * LIMIT_BONUS_INC[next - 1] / 100;
      perVehicle[key] = {
        vehicle: key, locked: false, maxed: false,
        detail: VEHICLES[key].name + ' 红4 · 极限' + lv + '→' + next + ' · ' + frag + ' 片',
        limit: lv, next: next, frag: frag,
        gain: gain, rate: frag > 0 ? gain / frag : 0
      };
    });

    var candidates = ['horse', 'wolf'].filter(function (key) {
      return !perVehicle[key].locked && !perVehicle[key].maxed && perVehicle[key].rate > 0;
    });
    var bestRate = candidates.length
      ? Math.max.apply(null, candidates.map(function (key) { return perVehicle[key].rate; }))
      : 0;
    var topKeys = candidates.filter(function (key) {
      return Math.abs(perVehicle[key].rate - bestRate) < 1e-9;
    });

    var levels = [];
    for (var i = 0; i <= LIMIT_MAX; i++) {
      levels.push({
        level: i,
        cost: i === 0 ? 0 : LIMIT_COSTS[i - 1],
        cumCost: LIMIT_COST_CUM[i],
        bonus: i === 0 ? 0 : LIMIT_BONUS_INC[i - 1],
        cumBonus: LIMIT_BONUS_CUM[i]
      });
    }

    return {
      perVehicle: perVehicle,
      bestRate: bestRate,
      topKeys: topKeys,
      levels: levels
    };
  }

  /**
   * 远征分数 → 系数 K（含 +300% 更新）。
   * 旧表点为：2800:21, 3000:22.5, 3200:24, 3400:25.75,
   * 3600:27.5, 3800:29.25, 4000:31, 4200:33.5, 4400:36, 4600:38.5, 4800:41。
   * 现在整体 +300%，即旧 K + 3。
   */
  function baseExpeditionK(score) {
    var s = Number(score);
    if (!Number.isFinite(s)) s = 2800;
    s = Math.max(2800, Math.min(4800, s));
    if (s <= 3200) return 21 + (s - 2800) * 1.5 / 200;
    if (s <= 4000) return 24 + (s - 3200) * 1.75 / 200;
    return 31 + (s - 4000) * 2.5 / 200;
  }

  /**
   * 游戏更新后：远征分数对应的“技能伤害/系数”整体 +300%。
   * 旧 K（21~41）→ 新 K = 旧 K + 3；页面显示的系数仍为 K×100%。
   */
  function expeditionK(score) {
    return baseExpeditionK(score) + EXPEDITION_SKILL_OFFSET / 100;
  }

  function collectionStarGain(star, k) {
    return star.dynamic ? star.dynamic * k : star.gain;
  }

  /**
   * 彩收藏升星方案：
   * - 从当前星级逐星列出到红5
   * - 消耗按“自选箱 + 高级收藏之心”展示，100 心 = 1 箱
   * - 性价比 = 技能伤害提升 ÷ 自选箱等价数
   */
  function buildCollectionPlan(input) {
    var starIndex = Number(input && input.starIndex);
    if (!Number.isInteger(starIndex) || starIndex < 0 || starIndex > COLLECTION_MAX) {
      return { valid: false, errors: ['彩收藏星级无效'], rows: [], maxed: false };
    }

    var rawScore = Number(input.score);
    if (!Number.isFinite(rawScore)) rawScore = 2800;
    var scoreUsed = Math.max(2800, Math.min(4800, rawScore));
    var scoreOut = rawScore < 2800 || rawScore > 4800;
    var k = expeditionK(scoreUsed);
    var coeff = k * 100;

    var gains = COLLECTION_STARS.map(function (star) {
      return collectionStarGain(star, k);
    });
    var totals = [];
    var running = 0;
    gains.forEach(function (g) {
      running += g;
      totals.push(running);
    });

    var currentDamage = totals[starIndex];
    var rows = [];
    var cumGain = 0;
    var cumChest = 0;
    var cumHearts = 0;
    var best = null;

    for (var i = starIndex + 1; i <= COLLECTION_MAX; i++) {
      var stepGain = gains[i];
      var stepChest = COLLECTION_STARS[i].chest;
      var stepHearts = COLLECTION_STARS[i].hearts;

      cumGain += stepGain;
      cumChest += stepChest;
      cumHearts += stepHearts;

      var stepEq = stepChest + stepHearts / 100;
      var cumEq = cumChest + cumHearts / 100;
      var stepEff = stepEq > 0 ? stepGain / stepEq : 0;
      var cumEff = cumEq > 0 ? cumGain / cumEq : 0;

      var row = {
        target: i,
        targetStar: COLLECTION_STARS[i].name,
        starsGained: i - starIndex,
        stepGain: stepGain,
        cumGain: cumGain,
        stepChest: stepChest,
        stepHearts: stepHearts,
        stepEq: stepEq,
        cumChest: cumChest,
        cumHearts: cumHearts,
        cumEq: cumEq,
        stepEff: stepEff,
        cumEff: cumEff,
        targetDamage: totals[i]
      };
      rows.push(row);

      if (!best ||
          cumEff > best.cumEff + 1e-9 ||
          (Math.abs(cumEff - best.cumEff) <= 1e-9 && i < best.target)) {
        best = row;
      }
    }

    return {
      valid: true,
      errors: [],
      starIndex: starIndex,
      currentStar: COLLECTION_STARS[starIndex].name,
      currentDamage: currentDamage,
      score: rawScore,
      scoreUsed: scoreUsed,
      scoreOut: scoreOut,
      k: k,
      coeff: coeff,
      rows: rows,
      best: best,
      maxed: rows.length === 0,
      maxStar: COLLECTION_STARS[COLLECTION_MAX].name
    };
  }

  function heroTotal(stars) {
    var nD = HERO_VALUES.nezha.dmg[stars.nezha] || 0;
    var nT = HERO_VALUES.nezha.time[stars.nezha] || 0;
    var vD = HERO_VALUES.vulcan.dmg[stars.vulcan] || 0;
    var vC = HERO_VALUES.vulcan.crit[stars.vulcan] || 0;
    var lD = HERO_VALUES.loki.dmg[stars.loki] || 0;
    var lT = HERO_VALUES.loki.time[stars.loki] || 0;

    var sum = nD + vD + lD;
    var time = (nT / 100) * (lT / 100);
    var fire = sum * time * 4;
    var crit = vC * 1.15;
    return {
      nezhaDmg: nD,
      nezhaTime: nT,
      vulcanDmg: vD,
      vulcanCrit: vC,
      lokiDmg: lD,
      lokiTime: lT,
      sum: sum,
      time: time,
      fire: fire,
      crit: crit,
      total: fire + crit
    };
  }

  function heroPackageCost(fromStar, toStar) {
    var frag = 0;
    var core = 0;
    for (var i = fromStar + 1; i <= toStar; i++) {
      frag += HERO_STARS[i].frag;
      core += HERO_STARS[i].core;
    }
    return { frag: frag, core: core };
  }

  /**
   * 神火特工升星顺序：
   * 每次把「一名特工从当前星升到某个目标星」作为一个候选包，
   * 用三名特工的总等效技能伤害差计算提升，
   * 再按每个核心 13% 扣除，取当前每碎片收益最高的包。
   */
  function buildHeroPlan(input) {
    var stars = {
      nezha: Number(input && input.stars && input.stars.nezha),
      vulcan: Number(input && input.stars && input.stars.vulcan),
      loki: Number(input && input.stars && input.stars.loki)
    };
    var bad = HERO_ORDER.some(function (key) {
      return !Number.isInteger(stars[key]) || stars[key] < 0 || stars[key] > HERO_MAX;
    });
    if (bad) {
      return { valid: false, errors: ['神火特工星级无效'], rows: [], maxed: false };
    }

    var start = heroTotal(stars);
    var currentTotal = start.total;
    var rows = [];
    var cumFrag = 0;
    var cumCore = 0;
    var cumRaw = 0;
    var guard = 0;

    while (HERO_ORDER.some(function (key) { return stars[key] < HERO_MAX; }) && guard++ < 80) {
      var candidates = [];

      HERO_ORDER.forEach(function (key) {
        var from = stars[key];
        for (var to = from + 1; to <= HERO_MAX; to++) {
          var cost = heroPackageCost(from, to);
          var nextStars = {
            nezha: stars.nezha,
            vulcan: stars.vulcan,
            loki: stars.loki
          };
          nextStars[key] = to;
          var after = heroTotal(nextStars);
          var raw = after.total - currentTotal;
          var net = raw - HERO_CORE_VALUE * cost.core;
          var eff = cost.frag > 0 ? net / cost.frag : 0;

          candidates.push({
            key: key,
            from: from,
            to: to,
            frag: cost.frag,
            core: cost.core,
            raw: raw,
            net: net,
            eff: eff,
            after: after
          });
        }
      });

      candidates.sort(function (a, b) {
        if (Math.abs(b.eff - a.eff) > 1e-9) return b.eff - a.eff;
        if (a.frag !== b.frag) return a.frag - b.frag;
        if (Math.abs(b.net - a.net) > 1e-9) return b.net - a.net;
        return HERO_ORDER.indexOf(a.key) - HERO_ORDER.indexOf(b.key);
      });

      var pick = candidates[0];
      stars[pick.key] = pick.to;
      currentTotal = pick.after.total;
      cumFrag += pick.frag;
      cumCore += pick.core;
      cumRaw += pick.raw;

      var state = {
        nezha: stars.nezha,
        vulcan: stars.vulcan,
        loki: stars.loki
      };
      var cumNet = cumRaw - HERO_CORE_VALUE * cumCore;
      rows.push({
        step: rows.length + 1,
        key: pick.key,
        heroName: HEROES[pick.key].name,
        from: pick.from,
        to: pick.to,
        fromStar: HERO_STARS[pick.from].name,
        toStar: HERO_STARS[pick.to].name,
        starsGained: pick.to - pick.from,
        state: state,
        rawGain: pick.raw,
        stepFrag: pick.frag,
        stepCore: pick.core,
        stepNet: pick.net,
        stepEff: pick.eff,
        cumRaw: cumRaw,
        cumFrag: cumFrag,
        cumCore: cumCore,
        cumNet: cumNet,
        cumEff: cumFrag > 0 ? cumNet / cumFrag : 0,
        total: currentTotal
      });
    }

    var first = rows[0] || null;
    var bestCumulative = null;
    rows.forEach(function (row) {
      if (!bestCumulative ||
          row.cumEff > bestCumulative.cumEff + 1e-9 ||
          (Math.abs(row.cumEff - bestCumulative.cumEff) <= 1e-9 && row.step < bestCumulative.step)) {
        bestCumulative = row;
      }
    });

    return {
      valid: true,
      errors: [],
      stars: stars,
      start: start,
      startTotal: start.total,
      rows: rows,
      first: first,
      bestCumulative: bestCumulative,
      maxed: rows.length === 0
    };
  }

  function forgePart(key) {
    for (var i = 0; i < FORGE_PARTS.length; i++) {
      if (FORGE_PARTS[i].key === key) return FORGE_PARTS[i];
    }
    return null;
  }

  function forgeGain(partKey, level, k) {
    if (level <= 0) return 0;
    if (level === 5) return 8.5 * k;
    if (level === 13) return 3 * k;
    if (partKey === 'shoes' && level === 8) return 7.3 * k;
    var part = forgePart(partKey);
    return part ? part.gains[level - 1] : 0;
  }

  function forgeCurrent(levels, k) {
    var damage = 0;
    var cores = 0;
    var stones = 0;
    FORGE_PARTS.forEach(function (part) {
      var lv = levels[part.key];
      for (var i = 1; i <= lv; i++) {
        damage += forgeGain(part.key, i, k);
      }
      cores += FORGE_CUM[lv].core;
      stones += FORGE_CUM[lv].stone;
    });
    return {
      levels: {
        weapon: levels.weapon,
        clothes: levels.clothes,
        gloves: levels.gloves,
        shoes: levels.shoes
      },
      damage: damage,
      cores: cores,
      stones: stones,
      eq: cores + stones / 150
    };
  }

  function forgeNext(partKey, level, k) {
    if (level >= 13) return null;
    var to = level + 1;
    var cost = FORGE_COSTS[to - 1];
    var eq = cost.core + cost.stone / 150;
    var gain = forgeGain(partKey, to, k);
    return {
      part: partKey,
      from: level,
      to: to,
      core: cost.core,
      stone: cost.stone,
      eq: eq,
      gain: gain,
      eff: eq > 0 ? gain / eq : 0
    };
  }

  /**
   * 神炼核心分配：
   * - 输入四部位当前等级，换算当前总核心/核心等效
   * - 从“全分配”表里取当前总核心之后的档位（可含退级）
   * - 用当前远征系数重算 5/13/鞋子8 的等效伤害
   */
  function buildForgePlan(input) {
    var levels = {
      weapon: Number(input && input.levels && input.levels.weapon),
      clothes: Number(input && input.levels && input.levels.clothes),
      gloves: Number(input && input.levels && input.levels.gloves),
      shoes: Number(input && input.levels && input.levels.shoes)
    };
    var bad = FORGE_PARTS.some(function (part) {
      return !Number.isInteger(levels[part.key]) || levels[part.key] < 0 || levels[part.key] > 13;
    });
    if (bad) {
      return { valid: false, errors: ['神炼等级无效'], rows: [], maxed: false };
    }

    var rawScore = Number(input && input.score);
    if (!Number.isFinite(rawScore)) rawScore = 2800;
    var scoreUsed = Math.max(2800, Math.min(4800, rawScore));
    var scoreOut = rawScore < 2800 || rawScore > 4800;
    var k = expeditionK(scoreUsed);

    var current = forgeCurrent(levels, k);
    var tiers = FORGE_ALLOCATIONS.filter(function (row) {
      return row.cores > current.cores;
    }).slice(0, 8);

    var rows = [];
    var prev = current;

    tiers.forEach(function (row) {
      var targetLevels = {
        weapon: row.weapon,
        clothes: row.clothes,
        gloves: row.gloves,
        shoes: row.shoes
      };
      var target = forgeCurrent(targetLevels, k);
      var addedCores = target.cores - current.cores;
      var addedEq = target.eq - current.eq;
      var gain = target.damage - current.damage;
      var stepGain = target.damage - prev.damage;
      var stepEq = target.eq - prev.eq;
      var changes = [];
      var stepChanges = [];

      FORGE_PARTS.forEach(function (part) {
        var from = levels[part.key];
        var to = targetLevels[part.key];
        if (to !== from) {
          changes.push({
            key: part.key,
            name: part.name,
            dir: to > from ? 'up' : 'down',
            from: from,
            to: to
          });
        }

        var stepFrom = prev.levels[part.key];
        if (to !== stepFrom) {
          stepChanges.push({
            key: part.key,
            name: part.name,
            dir: to > stepFrom ? 'up' : 'down',
            from: stepFrom,
            to: to
          });
        }
      });

      rows.push({
        step: rows.length + 1,
        targetCores: target.cores,
        targetLevels: targetLevels,
        targetDamage: target.damage,
        addedCores: addedCores,
        addedEq: addedEq,
        gain: gain,
        stepCores: target.cores - prev.cores,
        stepGain: stepGain,
        stepEq: stepEq,
        cumEff: addedEq > 0 ? gain / addedEq : 0,
        stepEff: stepEq > 0 ? stepGain / stepEq : 0,
        changes: changes,
        changesText: changes.map(function (c) {
          return (c.dir === 'up' ? '升 ' : '退 ') + c.name + ' ' + c.from + '→' + c.to;
        }).join(' · '),
        stepChanges: stepChanges,
        stepChangesText: stepChanges.map(function (c) {
          return (c.dir === 'up' ? '升 ' : '退 ') + c.name + ' ' + c.from + '→' + c.to;
        }).join(' · ')
      });

      prev = target;
    });

    var windowRows = rows.filter(function (r) {
      return r.addedCores >= 8 && r.addedCores <= 20;
    });
    var windowKind = 'range';
    if (!windowRows.length) {
      windowRows = rows.filter(function (r) { return r.addedCores > 0 && r.addedCores <= 20; });
      windowKind = 'next';
    }
    if (!windowRows.length) {
      windowRows = rows.slice(0, 1);
      windowKind = 'first';
    }

    var bestWindow = null;
    windowRows.forEach(function (row) {
      if (!bestWindow ||
          row.cumEff > bestWindow.cumEff + 1e-9 ||
          (Math.abs(row.cumEff - bestWindow.cumEff) <= 1e-9 && row.addedCores < bestWindow.addedCores)) {
        bestWindow = row;
      }
    });

    return {
      valid: true,
      errors: [],
      levels: levels,
      score: rawScore,
      scoreUsed: scoreUsed,
      scoreOut: scoreOut,
      k: k,
      coeff: k * 100,
      current: current,
      rows: rows,
      next: rows[0] || null,
      bestWindow: bestWindow,
      windowKind: windowKind,
      maxed: rows.length === 0,
      partNext: FORGE_PARTS.map(function (part) {
        return {
          part: part.key,
          next: forgeNext(part.key, levels[part.key], k)
        };
      })
    };
  }

  function matrixGain(level, k) {
    if (level <= 0) return 0;
    var star = MATRIX_STARS[level];
    return star.dynamic ? star.dynamic * k : star.gain;
  }

  function matrixCurrent(level, k) {
    var damage = 0;
    var energy = 0;
    var core = 0;
    for (var i = 1; i <= level; i++) {
      damage += matrixGain(i, k);
      energy += MATRIX_STARS[i].energy;
      core += MATRIX_STARS[i].core;
    }
    return {
      level: level,
      damage: damage,
      energy: energy,
      core: core,
      net: damage - MATRIX_CORE_VALUE * core
    };
  }

  function buildMatrixPlan(input) {
    var level = Number(input && input.level);
    if (!Number.isInteger(level) || level < 0 || level > MATRIX_MAX) {
      return { valid: false, errors: ['矩阵等级无效'], rows: [], maxed: false };
    }

    var rawScore = Number(input && input.score);
    if (!Number.isFinite(rawScore)) rawScore = 2800;
    var scoreUsed = Math.max(2800, Math.min(4800, rawScore));
    var scoreOut = rawScore < 2800 || rawScore > 4800;
    var k = expeditionK(scoreUsed);

    var current = matrixCurrent(level, k);
    var rows = [];
    var cumGain = 0;
    var cumEnergy = 0;
    var cumCore = 0;

    for (var i = level + 1; i <= MATRIX_MAX; i++) {
      var stepGain = matrixGain(i, k);
      var stepEnergy = MATRIX_STARS[i].energy;
      var stepCore = MATRIX_STARS[i].core;
      var stepNet = stepGain - MATRIX_CORE_VALUE * stepCore;

      cumGain += stepGain;
      cumEnergy += stepEnergy;
      cumCore += stepCore;
      var cumNet = cumGain - MATRIX_CORE_VALUE * cumCore;

      rows.push({
        step: rows.length + 1,
        target: i,
        targetName: MATRIX_STARS[i].name,
        stepGain: stepGain,
        cumGain: cumGain,
        stepEnergy: stepEnergy,
        cumEnergy: cumEnergy,
        stepCore: stepCore,
        cumCore: cumCore,
        stepNet: stepNet,
        cumNet: cumNet,
        stepEff: stepEnergy > 0 ? stepNet / stepEnergy : 0,
        cumEff: cumEnergy > 0 ? cumNet / cumEnergy : 0,
        targetDamage: current.damage + cumGain
      });
    }

    var best = null;
    rows.forEach(function (row) {
      if (!best ||
          row.cumEff > best.cumEff + 1e-9 ||
          (Math.abs(row.cumEff - best.cumEff) <= 1e-9 && row.target < best.target)) {
        best = row;
      }
    });

    return {
      valid: true,
      errors: [],
      level: level,
      current: current,
      score: rawScore,
      scoreUsed: scoreUsed,
      scoreOut: scoreOut,
      k: k,
      coeff: k * 100,
      rows: rows,
      best: best,
      maxed: rows.length === 0,
      maxLevel: MATRIX_MAX
    };
  }

  return {
    STARS: STARS,
    PART: PART,
    PART_SLOTS: PART_SLOTS,
    PART_PURPLE: PART_PURPLE,
    PART_ITEMS: PART_ITEMS,
    PART_UPGRADES: PART_UPGRADES,
    CORE_VALUE: CORE_VALUE,
    VEHICLES: VEHICLES,
    ORDER: ORDER,
    MAX_STAR: MAX_STAR,
    LIMIT_MAX: LIMIT_MAX,
    LIMIT_COSTS: LIMIT_COSTS,
    LIMIT_COST_CUM: LIMIT_COST_CUM,
    LIMIT_BONUS_INC: LIMIT_BONUS_INC,
    LIMIT_BONUS_CUM: LIMIT_BONUS_CUM,
    MODULE_MAX: MODULE_MAX,
    MODULE_COSTS: MODULE_COSTS,
    MODULE_COST_CUM: MODULE_COST_CUM,
    MODULE_SLOTS: MODULE_SLOTS,
    MODULE_BONUS_INC: MODULE_BONUS_INC,
    MODULE_BONUS_CUM: MODULE_BONUS_CUM,
    EXPEDITION_SKILL_OFFSET: EXPEDITION_SKILL_OFFSET,
    moduleLevelOf: moduleLevelOf,
    modulePartsAvailable: modulePartsAvailable,
    moduleBonusPct: moduleBonusPct,
    moduleBonus: moduleBonus,
    moduleTotal: moduleTotal,
    assistPartTotal: assistPartTotal,
    damageOf: damageOf,
    totalDamage: totalDamage,
    totalAllDamage: totalAllDamage,
    sumCost: sumCost,
    evaluateUpgrade: evaluateUpgrade,
    evaluateLimit: evaluateLimit,
    validateInput: validateInput,
    buildPlan: buildPlan,
    vehiclePartMultiplier: vehiclePartMultiplier,
    buildPartSection: buildPartSection,
    buildFragmentSection: buildFragmentSection,
    buildLimitSection: buildLimitSection,
    FRAGMENT_ITEMS: FRAGMENT_ITEMS,
    COLLECTION_STARS: COLLECTION_STARS,
    COLLECTION_MAX: COLLECTION_MAX,
    baseExpeditionK: baseExpeditionK,
    expeditionK: expeditionK,
    buildCollectionPlan: buildCollectionPlan,
    HEROES: HEROES,
    HERO_STARS: HERO_STARS,
    HERO_MAX: HERO_MAX,
    HERO_CORE_VALUE: HERO_CORE_VALUE,
    HERO_VALUES: HERO_VALUES,
    heroTotal: heroTotal,
    buildHeroPlan: buildHeroPlan,
    FORGE_PARTS: FORGE_PARTS,
    FORGE_COSTS: FORGE_COSTS,
    FORGE_CUM: FORGE_CUM,
    FORGE_ALLOCATIONS: FORGE_ALLOCATIONS,
    forgeGain: forgeGain,
    forgeCurrent: forgeCurrent,
    forgeNext: forgeNext,
    buildForgePlan: buildForgePlan,
    MATRIX_STARS: MATRIX_STARS,
    MATRIX_MAX: MATRIX_MAX,
    MATRIX_CORE_VALUE: MATRIX_CORE_VALUE,
    matrixGain: matrixGain,
    matrixCurrent: matrixCurrent,
    buildMatrixPlan: buildMatrixPlan
  };
});
