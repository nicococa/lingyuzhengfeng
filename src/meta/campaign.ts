/**
 * 单机闯关：5 关敌人配置 + 奖励池 + 进度结构
 */

export interface CampaignLevelConfig {
  name: string;
  startingDeckPreset: string[];
  hp: number;
  aiLevel: 1 | 2 | 3;
}

/** 5 关敌人，牌组/风格/难度逐关提升 */
export const CAMPAIGN_LEVELS: CampaignLevelConfig[] = [
  {
    name: '练气散修',
    startingDeckPreset: [
      'basic_lingshi', 'basic_lingshi', 'basic_lingshi', 'basic_lingshi', 'basic_lingshi',
      'basic_attack', 'basic_attack', 'basic_attack', 'basic_attack', 'basic_attack',
    ],
    hp: 35,
    aiLevel: 1,
  },
  {
    name: '剑修外门',
    startingDeckPreset: [
      'basic_lingshi', 'basic_lingshi', 'basic_lingshi', 'basic_attack', 'basic_attack',
      'yujian_shu', 'yujian_shu', 'zhanling_jue', 'zhanling_jue', 'basic_attack',
    ],
    hp: 40,
    aiLevel: 1,
  },
  {
    name: '丹魔双修',
    startingDeckPreset: [
      'juling_dan', 'juling_dan', 'lianqi_jue', 'lianqi_jue', 'yujian_shu',
      'basic_lingshi', 'basic_lingshi', 'basic_attack', 'basic_attack', 'xinmo_qinshi',
    ],
    hp: 45,
    aiLevel: 2,
  },
  {
    name: '护阵长老',
    startingDeckPreset: [
      'benming_feijian', 'zhenyue_jinshen', 'feijian_zhen', 'huichun_shu', 'yujian_shu',
      'basic_lingshi', 'basic_lingshi', 'basic_attack', 'basic_attack', 'juling_dan',
    ],
    hp: 50,
    aiLevel: 2,
  },
  {
    name: '镇关真人',
    startingDeckPreset: [
      'zhenyue_jinshen', 'benming_feijian', 'fanzhen_jin', 'feijian_zhen', 'wanhun_fan',
      'jianqi_zongheng', 'yujian_shu', 'huichun_shu', 'xinmo_qinshi', 'juling_dan',
    ],
    hp: 55,
    aiLevel: 3,
  },
];

/** 胜利后“加一张牌”的候选池（从 3 张里选 1） */
export const REWARD_POOL: string[] = [
  'yujian_shu', 'jianqi_zongheng', 'zhanling_jue', 'feijian_zhen', 'juling_dan', 'lianqi_jue',
  'huichun_shu', 'lingmai_dongfu', 'xinmo_qinshi', 'benming_feijian', 'jingang_huti',
  'jiedan_tupo', 'shihun_jue', 'tiegu_gong', 'ling_shi_fragment',
];

/** 视为“基础牌”，可选的“删一张”目标（牌库中这些可炼化） */
export const BASIC_CARD_IDS = new Set(['basic_lingshi', 'basic_attack']);

export interface CampaignState {
  level: number;
  playerDeck: string[];
  playerMaxHp: number;
}

const STORAGE_KEY = 'lingyuzhengfeng_campaign';

export function getStarterDeck(): string[] {
  return [
    'basic_lingshi', 'basic_lingshi', 'basic_lingshi', 'basic_lingshi', 'basic_lingshi',
    'basic_lingshi', 'basic_lingshi', 'basic_lingshi', 'basic_attack', 'basic_attack',
  ];
}

export function loadCampaignFromStorage(): CampaignState | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const o = JSON.parse(raw) as CampaignState;
    if (o.level == null || !Array.isArray(o.playerDeck) || o.playerMaxHp == null) return null;
    return { level: o.level, playerDeck: [...o.playerDeck], playerMaxHp: Number(o.playerMaxHp) };
  } catch {
    return null;
  }
}

export function saveCampaignToStorage(state: CampaignState): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (_) {}
}

export function initCampaignState(): CampaignState {
  return {
    level: 1,
    playerDeck: getStarterDeck(),
    playerMaxHp: 50,
  };
}
