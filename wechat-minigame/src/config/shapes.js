'use strict';

/**
 * v9 经典 8×8 方块消除多联骨牌形态库
 * 设计原则（以 v2 深受好评的均衡形态池为底盘，仅精准剔除 1×1 单格碎块）：
 * - dot1（1×1）保留定义用于极端兼容兜底，但标记 excludeFromRegular=true、weight=0，常规发牌池 0% 出现；
 * - 恢复 h2/v2（1×2 / 2×1）至健康自然权重（11），彻底解除 v3 的 -68 分连坐重罚与 0.04 锁死，
 *   配合 dealer.js 单轮最多自然出现 1 块 2 格块的软节制，既让补行/全清丝滑顺手，又不泛滥小碎块；
 * - 还原 v2 的均衡主力结构：h3/v3、sq2、l3_a..d、h4/v4、rect23/32、t/l4/z/s 为日常核心主角，
 *   sq3 / bigL / h5 / v5 回归 tier 3 进阶挑战大块。
 */
const SHAPES = [
  // 极端兜底保留定义（常规发牌池彻底排除，0% 出现）
  { id: 'dot1', tier: 0, weight: 0, excludeFromRegular: true, cells: [[0, 0]] },

  // 基础友好小/中块（tier 1）
  { id: 'h2', tier: 1, weight: 11, isSmall2: true, cells: [[0, 0], [0, 1]] },
  { id: 'v2', tier: 1, weight: 11, isSmall2: true, cells: [[0, 0], [1, 0]] },
  { id: 'h3', tier: 1, weight: 14, cells: [[0, 0], [0, 1], [0, 2]] },
  { id: 'v3', tier: 1, weight: 14, cells: [[0, 0], [1, 0], [2, 0]] },
  { id: 'sq2', tier: 1, weight: 15, cells: [[0, 0], [0, 1], [1, 0], [1, 1]] },
  { id: 'l3_a', tier: 1, weight: 10, cells: [[0, 0], [1, 0], [1, 1]] },
  { id: 'l3_b', tier: 1, weight: 10, cells: [[0, 0], [0, 1], [1, 0]] },
  { id: 'l3_c', tier: 1, weight: 10, cells: [[0, 0], [0, 1], [1, 1]] },
  { id: 'l3_d', tier: 1, weight: 10, cells: [[0, 1], [1, 0], [1, 1]] },

  // 主力中块（tier 2）
  { id: 'h4', tier: 2, weight: 11, cells: [[0, 0], [0, 1], [0, 2], [0, 3]] },
  { id: 'v4', tier: 2, weight: 11, cells: [[0, 0], [1, 0], [2, 0], [3, 0]] },
  { id: 'rect23', tier: 2, weight: 9, cells: [[0, 0], [0, 1], [0, 2], [1, 0], [1, 1], [1, 2]] },
  { id: 'rect32', tier: 2, weight: 9, cells: [[0, 0], [0, 1], [1, 0], [1, 1], [2, 0], [2, 1]] },
  { id: 't_down', tier: 2, weight: 9, cells: [[0, 0], [0, 1], [0, 2], [1, 1]] },
  { id: 't_up', tier: 2, weight: 9, cells: [[0, 1], [1, 0], [1, 1], [1, 2]] },
  { id: 't_left', tier: 2, weight: 7, cells: [[0, 1], [1, 0], [1, 1], [2, 1]] },
  { id: 't_right', tier: 2, weight: 7, cells: [[0, 0], [1, 0], [1, 1], [2, 0]] },
  { id: 'l4_a', tier: 2, weight: 8, cells: [[0, 0], [1, 0], [2, 0], [2, 1]] },
  { id: 'l4_b', tier: 2, weight: 8, cells: [[0, 1], [1, 1], [2, 0], [2, 1]] },
  { id: 'l4_c', tier: 2, weight: 7, cells: [[0, 0], [0, 1], [0, 2], [1, 0]] },
  { id: 'l4_d', tier: 2, weight: 7, cells: [[0, 0], [0, 1], [0, 2], [1, 2]] },
  { id: 'z_a', tier: 2, weight: 7, cells: [[0, 0], [0, 1], [1, 1], [1, 2]] },
  { id: 's_a', tier: 2, weight: 7, cells: [[0, 1], [0, 2], [1, 0], [1, 1]] },

  // 进阶挑战大块（tier 3：中后期常规登场；蜜月期仅当能直接多行同消或一步全清时特批）
  { id: 'h5', tier: 3, weight: 6, cells: [[0, 0], [0, 1], [0, 2], [0, 3], [0, 4]] },
  { id: 'v5', tier: 3, weight: 6, cells: [[0, 0], [1, 0], [2, 0], [3, 0], [4, 0]] },
  { id: 'sq3', tier: 3, weight: 6, cells: [[0, 0], [0, 1], [0, 2], [1, 0], [1, 1], [1, 2], [2, 0], [2, 1], [2, 2]] },
  { id: 'bigL_a', tier: 3, weight: 5, cells: [[0, 0], [1, 0], [2, 0], [2, 1], [2, 2]] },
  { id: 'bigL_b', tier: 3, weight: 5, cells: [[0, 2], [1, 2], [2, 0], [2, 1], [2, 2]] },
  { id: 'bigL_c', tier: 3, weight: 4, cells: [[0, 0], [0, 1], [0, 2], [1, 0], [2, 0]] },
  { id: 'bigL_d', tier: 3, weight: 4, cells: [[0, 0], [0, 1], [0, 2], [1, 2], [2, 2]] },
];

// 预计算每个形态的宽高
for (const shape of SHAPES) {
  let maxR = 0;
  let maxC = 0;
  for (const [r, c] of shape.cells) {
    if (r > maxR) maxR = r;
    if (c > maxC) maxC = c;
  }
  shape.rows = maxR + 1;
  shape.cols = maxC + 1;
}

const SHAPE_BY_ID = {};
for (const s of SHAPES) {
  SHAPE_BY_ID[s.id] = s;
}

// 常规发牌池：彻底排除 1×1 单格碎块
const REGULAR_SHAPES = SHAPES.filter((s) => !s.excludeFromRegular);
// 3~9 格中大块主力池
const MEDIUM_LARGE_SHAPES = SHAPES.filter((s) => !s.excludeFromRegular && s.cells.length >= 3);

module.exports = {
  SHAPES,
  SHAPE_BY_ID,
  REGULAR_SHAPES,
  MEDIUM_LARGE_SHAPES,
};
