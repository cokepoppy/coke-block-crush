'use strict';

/**
 * v3 经典 8×8 方块消除多联骨牌形态库（中大块绝对主力，禁绝常规 1×1 碎块）
 * - dot1（1×1）权重为 0 且标记 excludeFromRegular=true，常规发牌池彻底排除
 * - h2/v2（1×2 / 2×1）大幅降权并标记 isSmall2=true，发牌占比严格压低至 <= 8%
 * - 重仓 3~9 格主力中大块：2×2、2×3、3×2、3×3、1×4、4×1、1×5、5×1、L/J/T/Z/S 与大 L
 */
const SHAPES = [
  // 极端兜底保留定义（常规发牌池彻底排除）
  { id: 'dot1', tier: 0, weight: 0, excludeFromRegular: true, cells: [[0, 0]] },

  // 极低权重 2 格小块（严格限制占比 <= 8%）
  { id: 'h2', tier: 1, weight: 2, isSmall2: true, cells: [[0, 0], [0, 1]] },
  { id: 'v2', tier: 1, weight: 2, isSmall2: true, cells: [[0, 0], [1, 0]] },

  // 3 格基础主力块（tier 1）
  { id: 'h3', tier: 1, weight: 14, cells: [[0, 0], [0, 1], [0, 2]] },
  { id: 'v3', tier: 1, weight: 14, cells: [[0, 0], [1, 0], [2, 0]] },
  { id: 'l3_a', tier: 1, weight: 11, cells: [[0, 0], [1, 0], [1, 1]] },
  { id: 'l3_b', tier: 1, weight: 11, cells: [[0, 0], [0, 1], [1, 0]] },
  { id: 'l3_c', tier: 1, weight: 11, cells: [[0, 0], [0, 1], [1, 1]] },
  { id: 'l3_d', tier: 1, weight: 11, cells: [[0, 1], [1, 0], [1, 1]] },

  // 4~6 格核心主力中大块（tier 2）
  { id: 'sq2', tier: 2, weight: 20, cells: [[0, 0], [0, 1], [1, 0], [1, 1]] },
  { id: 'h4', tier: 2, weight: 16, cells: [[0, 0], [0, 1], [0, 2], [0, 3]] },
  { id: 'v4', tier: 2, weight: 16, cells: [[0, 0], [1, 0], [2, 0], [3, 0]] },
  { id: 'rect23', tier: 2, weight: 16, cells: [[0, 0], [0, 1], [0, 2], [1, 0], [1, 1], [1, 2]] },
  { id: 'rect32', tier: 2, weight: 16, cells: [[0, 0], [0, 1], [1, 0], [1, 1], [2, 0], [2, 1]] },
  { id: 't_down', tier: 2, weight: 12, cells: [[0, 0], [0, 1], [0, 2], [1, 1]] },
  { id: 't_up', tier: 2, weight: 12, cells: [[0, 1], [1, 0], [1, 1], [1, 2]] },
  { id: 't_left', tier: 2, weight: 11, cells: [[0, 1], [1, 0], [1, 1], [2, 1]] },
  { id: 't_right', tier: 2, weight: 11, cells: [[0, 0], [1, 0], [1, 1], [2, 0]] },
  { id: 'l4_a', tier: 2, weight: 11, cells: [[0, 0], [1, 0], [2, 0], [2, 1]] },
  { id: 'l4_b', tier: 2, weight: 11, cells: [[0, 1], [1, 1], [2, 0], [2, 1]] },
  { id: 'l4_c', tier: 2, weight: 10, cells: [[0, 0], [0, 1], [0, 2], [1, 0]] },
  { id: 'l4_d', tier: 2, weight: 10, cells: [[0, 0], [0, 1], [0, 2], [1, 2]] },
  { id: 'z_a', tier: 2, weight: 9, cells: [[0, 0], [0, 1], [1, 1], [1, 2]] },
  { id: 's_a', tier: 2, weight: 9, cells: [[0, 1], [0, 2], [1, 0], [1, 1]] },

  // 5~9 格强力大块（tier 3，全模式开放，多行/十字爆消王牌）
  { id: 'h5', tier: 3, weight: 13, cells: [[0, 0], [0, 1], [0, 2], [0, 3], [0, 4]] },
  { id: 'v5', tier: 3, weight: 13, cells: [[0, 0], [1, 0], [2, 0], [3, 0], [4, 0]] },
  { id: 'sq3', tier: 3, weight: 15, cells: [[0, 0], [0, 1], [0, 2], [1, 0], [1, 1], [1, 2], [2, 0], [2, 1], [2, 2]] },
  { id: 'bigL_a', tier: 3, weight: 12, cells: [[0, 0], [1, 0], [2, 0], [2, 1], [2, 2]] },
  { id: 'bigL_b', tier: 3, weight: 12, cells: [[0, 2], [1, 2], [2, 0], [2, 1], [2, 2]] },
  { id: 'bigL_c', tier: 3, weight: 11, cells: [[0, 0], [0, 1], [0, 2], [1, 0], [2, 0]] },
  { id: 'bigL_d', tier: 3, weight: 11, cells: [[0, 0], [0, 1], [0, 2], [1, 2], [2, 2]] },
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
