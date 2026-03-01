import type { GameState, AttackTarget, PendingAction } from './types';
import { loadCards, type CardRegistry } from './cards';
import { createRng, type Rng } from './rng';
import type { EffectGame, FloatingNumberPayload } from './effects';
import * as rules from './rules';
import type { ConfirmPendingPayload } from './rules';

const SHOP_SIZE = 5;
const HAND_SIZE = 5;
const INITIAL_HP = 50;

/**
 * Game 类：持有状态，对外暴露 API 供 UI 调用。
 * 所有写操作通过 rules 完成，每次动作后 appendLog。
 */
export class Game implements EffectGame {
  private state: GameState;
  private readonly registry: CardRegistry;
  private readonly rng: Rng;
  private _onFloatingNumber?: (payload: FloatingNumberPayload) => void;

  constructor(registry?: CardRegistry) {
    this.registry = registry ?? loadCards();
    this.rng = createRng();
    this.state = this.buildInitialState();
    this.appendLog('游戏开始。');
  }

  getState(): GameState {
    return this.state;
  }

  appendLog(message: string): void {
    this.state.log.push({
      turn: this.state.turnNumber,
      playerIndex: this.state.currentPlayerIndex,
      message,
      ts: Date.now(),
    });
  }

  getRng(): Rng {
    return this.rng;
  }

  setPending(p: PendingAction | undefined): void {
    this.state.pending = p;
  }

  /** 由 UI 注册，用于浮动数字反馈；effectHandlers/规则内通过 onFloatingNumber 触发 */
  setOnFloatingNumber(cb: (payload: FloatingNumberPayload) => void): void {
    this._onFloatingNumber = cb;
  }

  onFloatingNumber(payload: FloatingNumberPayload): void {
    this._onFloatingNumber?.(payload);
  }

  /** 确认 pending 选择后由 UI 调用（手牌选择或攻击目标），继续 resolveEffects 或执行攻击 */
  confirmPending(payload: ConfirmPendingPayload): void {
    rules.confirmPending(this, payload, this.registry);
  }

  private buildInitialState(): GameState {
    const deck0 = this.buildDeck(this.registry.getStarterDeck());
    const deck1 = this.buildDeck(this.registry.getStarterDeck());
    this.rng.shuffle(deck0);
    this.rng.shuffle(deck1);
    const shopRow: (GameState['shopRow'][0])[] = [];
    const marketDeck = this.buildMarketDeck();
    for (let i = 0; i < SHOP_SIZE; i++) {
      shopRow.push(marketDeck.length > 0 ? marketDeck.shift()! : null);
    }
    return {
      players: [
        {
          hp: INITIAL_HP,
          deck: deck0,
          hand: [],
          discard: [],
          inPlay: [],
          inPlayBases: [],
          resources: { lingShi: 0, lingLi: 0, shield: 0 },
          turnFlags: {
            playedFactionCount: {},
            gainedLingShi: 0,
            gainedShield: 0,
            playedNonBaseCount: 0,
          },
        },
        {
          hp: INITIAL_HP,
          deck: deck1,
          hand: [],
          discard: [],
          inPlay: [],
          inPlayBases: [],
          resources: { lingShi: 0, lingLi: 0, shield: 0 },
          turnFlags: {
            playedFactionCount: {},
            gainedLingShi: 0,
            gainedShield: 0,
            playedNonBaseCount: 0,
          },
        },
      ],
      currentPlayerIndex: 0,
      shopRow,
      marketDeck,
      limitedSupply: { ling_shi_fragment: 10 },
      trash: [],
      log: [],
      turnNumber: 0,
      phase: 'handoff',
      effectQueue: [],
    };
  }

  private buildDeck(templateIds: string[]): GameState['players'][0]['deck'] {
    return templateIds.map((id) => this.registry.createInstance(id));
  }

  private buildMarketDeck(): GameState['marketDeck'] {
    const pool = this.registry.getMarketPool();
    const deck: GameState['marketDeck'] = [];
    for (let i = 0; i < 30; i++) {
      const id = pool[this.rng.randomInt(0, pool.length - 1)]!;
      deck.push(this.registry.createInstance(id));
    }
    return deck;
  }

  /** 交接屏点击「开始回合」后调用：抽 5 + 基地触发，进入 main 阶段 */
  confirmHandoff(): void {
    if (this.state.phase !== 'handoff') return;
    rules.startTurn(this, this.registry);
    this.state.phase = 'main';
  }

  startTurn(): void {
    rules.startTurn(this, this.registry);
  }

  playCard(cardInstanceId: string): void {
    rules.play(this, cardInstanceId, this.registry);
  }

  /** 自动打出所有“不会触发 pending”的手牌，遇 pending 或 resolving 即停 */
  playAll(): void {
    rules.playAll(this, this.registry);
  }

  buyCard(shopIndex: number): void {
    rules.buy(this, shopIndex, this.registry);
  }

  /** 请求攻击：进入“选择攻击目标”pending，UI 高亮目标，玩家点击后 confirmPending 执行攻击 */
  requestAttack(): void {
    rules.requestAttack(this);
  }

  attack(target: AttackTarget): void {
    rules.attack(this, target);
  }

  endTurn(): void {
    rules.endTurn(this, this.registry);
    this.state.phase = 'handoff';
  }

  /**
   * 开发预设：仅重置并注入状态，不改规则逻辑。
   * 所有卡通过 registry.createInstance(templateId) 创建，保证 instanceId 唯一。
   */
  loadPreset(presetName: string): void {
    if (presetName !== 'megaBurst') return;
    const reg = this.registry;
    const create = (id: string) => reg.createInstance(id);

    const emptyTurnFlags = (): GameState['players'][0]['turnFlags'] => ({
      playedFactionCount: {},
      gainedLingShi: 0,
      gainedShield: 0,
      playedNonBaseCount: 0,
    });
    const emptyResources = () => ({ lingShi: 0, lingLi: 0, shield: 0 });

    // 玩家 A（currentPlayer）：手牌 5 张 + 牌库顺序（draw 用 shift，故牌库首张先抽到）
    const handA = [
      create('lianqi_jue'),
      create('lianqi_jue'),
      create('juling_dan'),
      create('yujian_shu'),
      create('zhanling_jue'),
    ];
    const deckA = [
      create('feijian_zhen'),
      create('huichun_shu'),
      create('yujian_shu'),
      create('xinmo_qinshi'),
      create('fanzhen_jin'),
    ];

    const playerA: GameState['players'][0] = {
      hp: 50,
      hand: handA,
      deck: deckA,
      discard: [],
      inPlay: [],
      inPlayBases: [],
      resources: emptyResources(),
      turnFlags: emptyTurnFlags(),
    };

    // 对手 B：hp=30，inPlayBases 两个 outpost，hand 任意 5 张
    const outpost1 = create('zhenyue_jinshen');
    outpost1.currentShield = 8;
    const outpost2 = create('benming_feijian');
    outpost2.currentShield = 5;
    const pool = reg.getMarketPool();
    const handB = [
      create(pool[0] ?? 'basic_lingshi'),
      create(pool[1] ?? 'basic_attack'),
      create(pool[2] ?? 'yujian_shu'),
      create(pool[3] ?? 'juling_dan'),
      create(pool[4] ?? 'lianqi_jue'),
    ];

    const playerB: GameState['players'][0] = {
      hp: 30,
      hand: handB,
      deck: [],
      discard: [],
      inPlay: [],
      inPlayBases: [outpost1, outpost2],
      resources: emptyResources(),
      turnFlags: emptyTurnFlags(),
    };

    this.state.players[0] = playerA;
    this.state.players[1] = playerB;
    this.state.currentPlayerIndex = 0;
    this.state.phase = 'main';
    this.state.effectQueue = [];
    this.state.pending = undefined;
    this.state.limitedSupply = { ling_shi_fragment: 10 };
    this.state.log = [];
    this.state.turnNumber = 1;
  }

  /** 限量基础卡购买（不进入随机商店池，不补牌） */
  buyLimited(templateId: string): void {
    rules.buyLimited(this, templateId, this.registry);
  }

  /**
   * 闯关模式：用指定牌组模板与血量初始化双方（玩家 0 = 闯关者，玩家 1 = 敌人）。
   * 玩家先抽 5 张，敌人先抽 5 张，phase = handoff。
   */
  loadCampaignLevel(opts: {
    enemyDeck: string[];
    enemyHp: number;
  }, playerDeckTemplateIds: string[], playerMaxHp: number): void {
    const reg = this.registry;
    const emptyTurnFlags = (): GameState['players'][0]['turnFlags'] => ({
      playedFactionCount: {},
      gainedLingShi: 0,
      gainedShield: 0,
      playedNonBaseCount: 0,
    });
    const emptyResources = () => ({ lingShi: 0, lingLi: 0, shield: 0 });

    const playerDeck = this.buildDeck(playerDeckTemplateIds);
    this.rng.shuffle(playerDeck);
    const hand0: GameState['players'][0]['hand'] = [];
    for (let i = 0; i < HAND_SIZE && playerDeck.length > 0; i++) hand0.push(playerDeck.shift()!);
    const p0: GameState['players'][0] = {
      hp: playerMaxHp,
      hand: hand0,
      deck: playerDeck,
      discard: [],
      inPlay: [],
      inPlayBases: [],
      resources: emptyResources(),
      turnFlags: emptyTurnFlags(),
    };

    const enemyDeck = this.buildDeck(opts.enemyDeck);
    this.rng.shuffle(enemyDeck);
    const hand1: GameState['players'][0]['hand'] = [];
    for (let i = 0; i < HAND_SIZE && enemyDeck.length > 0; i++) hand1.push(enemyDeck.shift()!);
    const p1: GameState['players'][0] = {
      hp: opts.enemyHp,
      hand: hand1,
      deck: enemyDeck,
      discard: [],
      inPlay: [],
      inPlayBases: [],
      resources: emptyResources(),
      turnFlags: emptyTurnFlags(),
    };

    const shopRow: (GameState['shopRow'][0])[] = [];
    const marketDeck = this.buildMarketDeck();
    for (let i = 0; i < SHOP_SIZE; i++) {
      shopRow.push(marketDeck.length > 0 ? marketDeck.shift()! : null);
    }

    this.state.players[0] = p0;
    this.state.players[1] = p1;
    this.state.currentPlayerIndex = 0;
    this.state.shopRow = shopRow;
    this.state.marketDeck = marketDeck;
    this.state.limitedSupply = { ling_shi_fragment: 10 };
    this.state.trash = [];
    this.state.log = [];
    this.state.turnNumber = 1;
    this.state.phase = 'handoff';
    this.state.effectQueue = [];
    this.state.pending = undefined;
    this.appendLog(`闯关第 ${this.state.turnNumber} 关，对手 ${opts.enemyHp} 修为。`);
  }
}
