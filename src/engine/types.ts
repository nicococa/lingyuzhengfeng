/**
 * 卡牌阵营：剑修、丹修、魔修、体修、中立
 */
export type Faction = 'jianxiu' | 'danxiu' | 'moxiu' | 'tixiu' | 'neutral';

/**
 * 卡牌类型：skill=一次性打出，base=基地留场
 */
export type CardType = 'skill' | 'base';

/**
 * 效果触发时机（onAlly = 本回合同派系第 2 张起打出时触发）
 */
export type EffectTrigger = 'onPlay' | 'onTurnStart' | 'passive' | 'onAlly';

/**
 * 单条效果（scriptKey 对应 effects.ts 中的 handler）
 * 可选 threshold 等用于条件判断
 */
export interface CardEffectEntry {
  trigger: EffectTrigger;
  scriptKey: string;
  value?: number;
  threshold?: number;
}

/**
 * 基地子类型：outpost=护阵（必须先打掉），base=洞府（可绕过）
 * 仅 type==="base" 时有意义，缺省视为 "base"
 */
export type BaseKind = 'outpost' | 'base';

/**
 * 卡牌模板（来自 data）
 */
export interface CardTemplate {
  id: string;
  name: string;
  faction: Faction;
  cost: number;
  type: CardType;
  effects: CardEffectEntry[];
  /** 仅 type==="base" 时有效 */
  baseKind?: BaseKind;
}

/**
 * 卡牌实例（场上/手牌，带唯一 instanceId）
 * 基地在场时用 currentShield 表示耐久，被攻击先扣耐久，<=0 则摧毁
 */
export interface CardInstance {
  instanceId: string;
  template: CardTemplate;
  /** 仅基地：当前耐久，由 passive gainShield 决定初始值 */
  currentShield?: number;
}

/**
 * 玩家资源（护盾每回合开始归零，由基地 onTurnStart 等补充）
 */
export interface PlayerResources {
  lingShi: number;
  lingLi: number;
  /** 本回合护盾缓冲，先扣护盾再扣修为 */
  shield: number;
}

/**
 * 本回合统计
 */
export interface TurnFlags {
  playedFactionCount: Partial<Record<Faction, number>>;
  gainedLingShi: number;
  gainedShield: number;
  playedNonBaseCount: number;
  /** 剑修：本回合剑修卡额外 +N 灵力（飞剑阵等） */
  jianxiuLingLiBonus?: number;
  /** 本回合令对手弃牌张数（噬魂诀等） */
  opponentDiscardedCount?: number;
  /** 本回合已购买次数（万魂幡首购+1） */
  boughtCount?: number;
}

/**
 * 玩家状态
 */
export interface PlayerState {
  hp: number;
  deck: CardInstance[];
  hand: CardInstance[];
  discard: CardInstance[];
  /** 本回合打出的非基地牌，回合结束一并弃入 discard */
  inPlay: CardInstance[];
  inPlayBases: CardInstance[];
  resources: PlayerResources;
  turnFlags: TurnFlags;
}

/**
 * 游戏日志条目
 */
export interface GameLogEntry {
  turn: number;
  playerIndex: number;
  message: string;
  ts: number;
}

/**
 * 游戏阶段：handoff=交接屏，main=可操作，resolving=效果队列结算中
 */
export type GamePhase = 'handoff' | 'main' | 'resolving';

/**
 * 效果队列中的单条任务（由 enqueueCardEffects 入队，resolveEffects 逐条执行）
 */
export interface EffectJob {
  scriptKey: string;
  trigger: string;
  value?: number;
  threshold?: number;
  cardInstance?: CardInstance;
}

/**
 * 待玩家选择/确认的动作（如选一张手牌炼化、选择攻击目标）
 */
export type PendingAction =
  | {
      kind: 'selectCardFromHand';
      playerIndex: 0 | 1;
      count: number;
      reason: string;
      allowedInstanceIds: string[];
    }
  | {
      kind: 'selectCardFromHandToScrap';
      playerIndex: 0 | 1;
      allowedInstanceIds: string[];
    }
  | {
      kind: 'scrapHand';
      playerIndex: 0 | 1;
      count: number;
      allowedInstanceIds: string[];
    }
  | {
      kind: 'scrapDiscard';
      playerIndex: 0 | 1;
      count: number;
      allowedInstanceIds: string[];
    }
  | {
      kind: 'scrapMarket';
      count: number;
      allowedShopIndices: number[];
    }
  | {
      kind: 'selectAttackTarget';
      /** 允许的目标类型：outpost=仅护阵，base=洞府+玩家，player=仅玩家 */
      allowed: ('outpost' | 'base' | 'player')[];
      /** 可选的基地 instanceId 列表（护阵时=outposts，否则=全部基地） */
      baseInstanceIds: string[];
    };

/**
 * 游戏状态
 */
export interface GameState {
  players: [PlayerState, PlayerState];
  currentPlayerIndex: 0 | 1;
  shopRow: (CardInstance | null)[];
  marketDeck: CardInstance[];
  /** 限量基础卡库存，key=templateId，value=剩余数量，卖完售罄 */
  limitedSupply: Record<string, number>;
  trash: CardInstance[];
  log: GameLogEntry[];
  turnNumber: number;
  phase: GamePhase;
  effectQueue: EffectJob[];
  pending?: PendingAction;
}

/**
 * 攻击目标：基地按 instanceId 指定，或直接攻击玩家
 */
export type AttackTarget =
  | { type: 'base'; instanceId: string }
  | { type: 'player' };
