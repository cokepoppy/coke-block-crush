const FRUITS = Object.freeze({
  apple: '苹果',
  pear: '梨',
  avocado: '牛油果',
  plum: '李子',
});

const COLORS = Object.freeze({
  green: '绿色',
  pink: '粉色',
  blue: '蓝色',
  yellow: '黄色',
});

const PIECES = Object.freeze({
  single: '单格方块',
  domino: '双格方块',
  bar: '条形方块',
  'long bar': '长条方块',
  hook: '钩形方块',
  corner: '拐角方块',
  square: '正方形方块',
  L: '折角方块',
});

const TOOLS = Object.freeze({
  hammer: '锤子',
  rewind: '撤回',
  shuffle: '重排',
  switcher: '换色',
  lighting: '同色消除',
});

export const ZH = Object.freeze({
  gameName: '可口果园方块消消',
  level: (level) => '第 ' + level + ' 关',
  fruit: (kind) => FRUITS[kind] ?? '水果',
  color: (kind) => COLORS[kind] ?? '彩色',
  toolName: (kind) => TOOLS[kind] ?? '辅助',
  pieceName: (kind) => PIECES[kind] ?? '方块',
  objective: (item) => (FRUITS[item.kind] ?? '水果') + ' ' + item.collected + '/' + item.target,
  remainingObjective: (item) => (FRUITS[item.kind] ?? '水果') + '×' + Math.max(0, item.target - item.collected),
  score: (score) => '得分：' + score,
  boardCell: (row, column, cell) => {
    const position = '第' + row + '行第' + column + '列';
    if (!cell) return position + '：空格';
    const fruit = cell.fruit ?? (cell.apple ? 'apple' : null);
    return position + '：' + (COLORS[cell.color] ?? '彩色') + '方块' + (fruit ? '，含' + (FRUITS[fruit] ?? '水果') : '');
  },
  piece: (piece, fruitKind = null) => (COLORS[piece.color] ?? '彩色') + (PIECES[piece.name] ?? '方块')
    + '，' + piece.cells.length + '格' + (fruitKind ? '，含' + (FRUITS[fruitKind] ?? '水果') : ''),
  toolLabel: (tool, unlocked, required) => (TOOLS[tool] ?? '辅助') + '道具'
    + (unlocked ? '' : '，第' + required + '关解锁'),
  toast: Object.freeze({
    shuffled: '方块已重新排列',
    invalid: '这个位置放不下该方块',
    selectPiece: '请先选择下方方块',
    dropPiece: '请把方块拖到棋盘上',
    noUndo: '暂无可撤回的操作',
    undone: '已撤回上一步',
    toolCancelled: '已取消道具',
    unlock: (level) => '第' + level + '关解锁',
    useTool: (tool) => '点击棋盘方块使用' + (TOOLS[tool] ?? '辅助道具'),
    music: (enabled) => '背景音乐已' + (enabled ? '开启' : '关闭'),
  }),
  praise: (perfect) => perfect ? '完美！' : '消除啦！',
  moves: '剩余步数',
  village: '村庄',
  settings: '设置',
  chest: '宝箱进度',
  won: '关卡完成！',
  lost: '无路可走',
  music: '背景音乐',
  sounds: '音效',
  enabled: '开启',
  disabled: '关闭',
  restart: '重新开始本关',
  keepPlaying: '继续游戏',
  backToPuzzle: '返回关卡',
  nextLevel: '进入下一关',
  retryLevel: '重新挑战',
  chestProgress: (progress) => '方块进度：' + progress + '/500',
  nextTreasure: '继续消除，开启下一个宝箱',
  villageLine1: '收集水果并消除行列',
  villageLine2: '帮助村庄不断成长',
  winRibbon: (percent) => '已完成 ' + percent + '%',
  combo: '连击',
  close: '关闭',
  appDescription: '收集水果并消除方块的休闲益智游戏',
});
