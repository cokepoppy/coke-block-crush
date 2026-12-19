'use strict';

/**
 * 经典 8×8 方块消除全部 24 种多联骨牌形态
 * tier: 1 = 基础友好小块, 2 = 常规主力块, 3 = 进阶挑战大块
 */
const SHAPES = [
  // 基础小块（tier 1）
  { id: 'dot1', tier: 1, weight: 8, cells: [[0, 0]] },
  { id: 'h2', tier: 1, weight: 12, cells: [[0, 0], [0, 1]] },
  { id: 'v2', tier: 1, weight: 12, cells: [[0, 0], [1, 0]] },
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
  { id: 'l4_a', tier: 2, weight: 8, cells: [[0, 0], [1, 0], [2, 0], [2, 1]] },
  { id: 'l4_b', tier: 2, weight: 8, cells: [[0, 1], [1, 1], [2, 0], [2, 1]] },
  { id: 'z_a', tier: 2, weight: 7, cells: [[0, 0], [0, 1], [1, 1], [1, 2]] },
  { id: 's_a', tier: 2, weight: 7, cells: [[0, 1], [0, 2], [1, 0], [1, 1]] },

  // 进阶大块（tier 3）
  { id: 'h5', tier: 3, weight: 6, cells: [[0, 0], [0, 1], [0, 2], [0, 3], [0, 4]] },
  { id: 'v5', tier: 3, weight: 6, cells: [[0, 0], [1, 0], [2, 0], [3, 0], [4, 0]] },
  { id: 'sq3', tier: 3, weight: 6, cells: [[0, 0], [0, 1], [0, 2], [1, 0], [1, 1], [1, 2], [2, 0], [2, 1], [2, 2]] },
  { id: 'bigL_a', tier: 3, weight: 5, cells: [[0, 0], [1, 0], [2, 0], [2, 1], [2, 2]] },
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

module.exports = {
  SHAPES,
  SHAPE_BY_ID,
};
