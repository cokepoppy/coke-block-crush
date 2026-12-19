'use strict';

/**
 * 源自 iOS 真机录屏逐帧采样的配色与立体材质调色板
 */
const PALETTE = {
  // 主大厅皇家蓝渐变
  homeBgTop: '#1A3BB5',
  homeBgMid: '#1D5CDE',
  homeBgBottom: '#1B7CD8',

  // 冒险地图与常规对局深靛蓝背景
  gameBgTop: '#3E539B',
  gameBgBottom: '#2F4181',

  // 热潮暴走（Fever）猩红背景（连击 >= 3）
  feverBgTop: '#BF2C37',
  feverBgBottom: '#981E29',

  // 8x8 棋盘容器
  boardFrame: '#4C62AC',
  boardBg: '#1D2748',
  boardCellDark: '#232F56',
  boardCellLight: '#283662',
  boardGridLine: '#1A2342',

  // 热潮模式棋盘容器
  feverBoardFrame: '#D9434F',
  feverBoardBg: '#3D1418',
  feverBoardCellDark: '#48181D',
  feverBoardCellLight: '#521C22',
  feverBoardGridLine: '#320F13',

  // 7 种视频原版 3D 立体方块材质
  tiles: {
    green: {
      base: '#3BD22F',
      top: '#7CF26E',
      left: '#56E24A',
      right: '#24A81B',
      bottom: '#188211',
      glow: '#5BFF52',
    },
    blue: {
      base: '#3B66F5',
      top: '#7BA0FF',
      left: '#5780FC',
      right: '#264AD1',
      bottom: '#1935A8',
      glow: '#6B96FF',
    },
    yellow: {
      base: '#F5B82E',
      top: '#FFE07A',
      left: '#FFCB4D',
      right: '#D19117',
      bottom: '#A86E0A',
      glow: '#FFD652',
    },
    purple: {
      base: '#9B42E8',
      top: '#CA87FF',
      left: '#B261F7',
      right: '#7826C4',
      bottom: '#5A169C',
      glow: '#C475FF',
    },
    red: {
      base: '#E83A3A',
      top: '#FF7D7D',
      left: '#F75959',
      right: '#C22121',
      bottom: '#961212',
      glow: '#FF5C5C',
    },
    orange: {
      base: '#F27922',
      top: '#FFB06E',
      left: '#FA9142',
      right: '#CC580E',
      bottom: '#A14006',
      glow: '#FF9847',
    },
    cyan: {
      base: '#2DC4E8',
      top: '#7CE8FF',
      left: '#52D5F5',
      right: '#199BC2',
      bottom: '#0E7599',
      glow: '#5CEBFF',
    },
  },

  // 内嵌宝石金属底座（视频中的古铜金斜切框）
  gemFrame: {
    base: '#CFA049',
    top: '#F5D687',
    left: '#E3B962',
    right: '#A87928',
    bottom: '#805717',
  },

  // 3 种宝石造型配色
  gems: {
    diamond: {
      id: 'diamond',
      name: '蓝钻',
      light: '#A8F5FF',
      mid: '#2AD0FF',
      dark: '#0A89D6',
      stroke: '#074C82',
      glow: '#6BEBFF',
    },
    amber: {
      id: 'amber',
      name: '琥珀',
      light: '#FFF08A',
      mid: '#FFA81C',
      dark: '#D95D00',
      stroke: '#803000',
      glow: '#FFC647',
    },
    emerald: {
      id: 'emerald',
      name: '翠星',
      light: '#B8FFC4',
      mid: '#32E06B',
      dark: '#0E9E43',
      stroke: '#075E26',
      glow: '#6BFF9C',
    },
  },
};

const TILE_COLOR_KEYS = Object.keys(PALETTE.tiles);

module.exports = {
  PALETTE,
  TILE_COLOR_KEYS,
};
