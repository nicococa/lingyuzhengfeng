import type { GameState, PlayerState, CardInstance, PendingAction } from './types';
import type { Rng } from './rng';

/** 浮动数字反馈 payload：由 effectHandlers / 规则通过回调触发 UI，不参与规则逻辑 */
export interface FloatingNumberPayload {
  type: 'lingShi' | 'lingLi' | 'shield' | 'heal' | 'damage';
  value: number;
  playerIndex?: 0 | 1;
}

/**
 * 供 rules 调用效果时使用，避免 engine 依赖 DOM
 */
export interface EffectGame {
  getState(): GameState;
  appendLog(message: string): void;
  getRng(): Rng;
  setPending(p: PendingAction | undefined): void;
  /** 可选：浮动数字反馈，仅由 UI 注册，effectHandlers/规则内调用 */
  onFloatingNumber?(payload: FloatingNumberPayload): void;
}

export interface EffectContext {
  trigger: string;
  value?: number;
  threshold?: number;
  cardInstance?: CardInstance;
  targetPlayerIndex?: 0 | 1;
}

const INITIAL_HP = 50;

function getOpponentIndex(i: 0 | 1): 0 | 1 {
  return i === 0 ? 1 : 0;
}

function drawCards(_state: GameState, player: PlayerState, count: number, rng: Rng): void {
  let n = count;
  while (n > 0) {
    if (player.deck.length === 0) {
      while (player.discard.length > 0) {
        const idx = rng.randomInt(0, player.discard.length - 1);
        const c = player.discard.splice(idx, 1)[0]!;
        player.deck.push(c);
      }
    }
    if (player.deck.length === 0) break;
    const card = player.deck.shift()!;
    player.hand.push(card);
    n--;
  }
}

export type EffectHandler = (game: EffectGame, ctx: EffectContext) => void;

export const effectHandlers: Record<string, EffectHandler> = {
  gainLingShi(game, ctx) {
    const state = game.getState();
    const p = state.players[state.currentPlayerIndex]!;
    const v = ctx.value ?? 0;
    p.resources.lingShi += v;
    p.turnFlags.gainedLingShi += v;
    if (v !== 0) game.onFloatingNumber?.({ type: 'lingShi', value: v });
  },
  gainLingLi(game, ctx) {
    const state = game.getState();
    const p = state.players[state.currentPlayerIndex]!;
    let v = ctx.value ?? 0;
    if (ctx.cardInstance?.template.faction === 'jianxiu') {
      v += p.turnFlags.jianxiuLingLiBonus ?? 0;
    }
    p.resources.lingLi += v;
    if (v !== 0) game.onFloatingNumber?.({ type: 'lingLi', value: v });
  },
  gainShield(game, ctx) {
    const state = game.getState();
    const p = state.players[state.currentPlayerIndex]!;
    const v = ctx.value ?? 0;
    p.resources.shield = (p.resources.shield ?? 0) + v;
    p.turnFlags.gainedShield += v;
    if (v !== 0) game.onFloatingNumber?.({ type: 'shield', value: v });
  },
  heal(game, ctx) {
    const state = game.getState();
    const cur = state.currentPlayerIndex;
    const p = state.players[cur]!;
    const v = ctx.value ?? 0;
    p.hp = Math.min(INITIAL_HP, p.hp + v);
    if (v !== 0) game.onFloatingNumber?.({ type: 'heal', value: v, playerIndex: cur });
  },
  draw(game, ctx) {
    const state = game.getState();
    const p = state.players[state.currentPlayerIndex]!;
    drawCards(state, p, ctx.value ?? 1, game.getRng());
  },
  discardOpponent(game, ctx) {
    const state = game.getState();
    const cur = state.currentPlayerIndex;
    const p = state.players[cur]!;
    const opp = state.players[getOpponentIndex(cur)]!;
    const n = Math.min(ctx.value ?? 0, opp.hand.length);
    const rng = game.getRng();
    for (let i = 0; i < n && opp.hand.length > 0; i++) {
      const idx = rng.randomInt(0, opp.hand.length - 1);
      const c = opp.hand.splice(idx, 1)[0]!;
      opp.discard.push(c);
      game.appendLog(`对手弃掉【${c.template.name}】。`);
    }
    p.turnFlags.opponentDiscardedCount = (p.turnFlags.opponentDiscardedCount ?? 0) + n;
  },
  jianxiuBonusLingLi(game, ctx) {
    const state = game.getState();
    const p = state.players[state.currentPlayerIndex]!;
    const count = p.turnFlags.playedFactionCount?.jianxiu ?? 0;
    if (count >= (ctx.threshold ?? 1)) {
      p.resources.lingLi += ctx.value ?? 0;
    }
  },
  jianxiuCount2BonusLingLi(game, ctx) {
    const state = game.getState();
    const p = state.players[state.currentPlayerIndex]!;
    if ((p.turnFlags.playedFactionCount?.jianxiu ?? 0) >= 2) {
      p.resources.lingLi += ctx.value ?? 0;
    }
  },
  gainLingLiIfLingLiGe6(game, ctx) {
    const state = game.getState();
    const p = state.players[state.currentPlayerIndex]!;
    if (p.resources.lingLi >= (ctx.threshold ?? 6)) {
      p.resources.lingLi += ctx.value ?? 0;
    }
  },
  setJianxiuLingLiBonus(game, ctx) {
    const state = game.getState();
    const p = state.players[state.currentPlayerIndex]!;
    p.turnFlags.jianxiuLingLiBonus = (p.turnFlags.jianxiuLingLiBonus ?? 0) + (ctx.value ?? 0);
  },
  healIfGainedLingShiGe4(game, ctx) {
    const state = game.getState();
    const p = state.players[state.currentPlayerIndex]!;
    if (p.turnFlags.gainedLingShi >= (ctx.threshold ?? 4)) {
      p.hp = Math.min(INITIAL_HP, p.hp + (ctx.value ?? 0));
    }
  },
  gainLingShiPerOpponentDiscard(game, ctx) {
    const state = game.getState();
    const p = state.players[state.currentPlayerIndex]!;
    const n = p.turnFlags.opponentDiscardedCount ?? 0;
    const v = (ctx.value ?? 1) * n;
    p.resources.lingShi += v;
    p.turnFlags.gainedLingShi += v;
  },
  damageSelf(game, ctx) {
    const state = game.getState();
    const p = state.players[state.currentPlayerIndex]!;
    p.hp = Math.max(0, p.hp - (ctx.value ?? 0));
  },
  shopCostPenaltyFirstBuy() {
  },
  discardOpponent1CheckCost4GainLingLi2(game, ctx) {
    const state = game.getState();
    const cur = state.currentPlayerIndex;
    const p = state.players[cur]!;
    const opp = state.players[getOpponentIndex(cur)]!;
    if (opp.hand.length === 0) return;
    const rng = game.getRng();
    const idx = rng.randomInt(0, opp.hand.length - 1);
    const c = opp.hand.splice(idx, 1)[0]!;
    opp.discard.push(c);
    game.appendLog(`对手弃掉【${c.template.name}】。`);
    p.turnFlags.opponentDiscardedCount = (p.turnFlags.opponentDiscardedCount ?? 0) + 1;
    if (c.template.cost >= 4) {
      p.resources.lingLi += ctx.value ?? 2;
    }
  },
  gainLingLiIfGainedShieldGt0(game, ctx) {
    const state = game.getState();
    const p = state.players[state.currentPlayerIndex]!;
    if ((p.turnFlags.gainedShield ?? 0) > 0) {
      p.resources.lingLi += ctx.value ?? 0;
    }
  },
  reflectDamage() {
  },
  scrapOneFromHand(game, _ctx) {
    const state = game.getState();
    const p = state.players[state.currentPlayerIndex]!;
    const allowedInstanceIds = p.hand.map((c) => c.instanceId);
    if (allowedInstanceIds.length === 0) return;
    game.setPending({
      kind: 'scrapHand',
      playerIndex: state.currentPlayerIndex,
      count: 1,
      allowedInstanceIds,
    });
    game.appendLog('请选择1张手牌炼化');
  },
  requestScrapHand(game, ctx) {
    const count = ctx.value ?? 1;
    const state = game.getState();
    const p = state.players[state.currentPlayerIndex]!;
    const allowedInstanceIds = p.hand.map((c) => c.instanceId);
    if (allowedInstanceIds.length === 0) {
      game.appendLog('[炼化] 手牌为空，跳过。');
      return;
    }
    game.setPending({
      kind: 'scrapHand',
      playerIndex: state.currentPlayerIndex,
      count,
      allowedInstanceIds,
    });
    game.appendLog('请选择1张手牌炼化');
  },
  requestScrapDiscard(game, ctx) {
    const count = ctx.value ?? 1;
    const state = game.getState();
    const p = state.players[state.currentPlayerIndex]!;
    const allowedInstanceIds = p.discard.map((c) => c.instanceId);
    if (allowedInstanceIds.length === 0) {
      game.appendLog('[炼化] 弃牌堆为空，跳过。');
      return;
    }
    game.setPending({
      kind: 'scrapDiscard',
      playerIndex: state.currentPlayerIndex,
      count,
      allowedInstanceIds,
    });
    game.appendLog('请选择1张弃牌炼化');
  },
  requestScrapMarket(game, ctx) {
    const count = ctx.value ?? 1;
    const state = game.getState();
    const allowedShopIndices: number[] = [];
    state.shopRow.forEach((slot, i) => {
      if (slot) allowedShopIndices.push(i);
    });
    if (allowedShopIndices.length === 0) {
      game.appendLog('[炼化] 商店行为空，跳过。');
      return;
    }
    game.setPending({
      kind: 'scrapMarket',
      count,
      allowedShopIndices,
    });
    game.appendLog('请选择1张商店牌炼化（将从牌池补新牌）');
  },
};

/**
 * 每条效果的元信息：是否需玩家选择目标。
 * "none" = 可自动执行（随机/无目标）；"choose" = 会设置 pending，需玩家选择后继续。
 */
export type EffectTargeting = 'none' | 'choose';

export const effectMeta: Record<string, { targeting: EffectTargeting }> = {
  gainLingShi: { targeting: 'none' },
  gainLingLi: { targeting: 'none' },
  gainShield: { targeting: 'none' },
  heal: { targeting: 'none' },
  draw: { targeting: 'none' },
  discardOpponent: { targeting: 'none' },
  jianxiuBonusLingLi: { targeting: 'none' },
  jianxiuCount2BonusLingLi: { targeting: 'none' },
  gainLingLiIfLingLiGe6: { targeting: 'none' },
  setJianxiuLingLiBonus: { targeting: 'none' },
  healIfGainedLingShiGe4: { targeting: 'none' },
  gainLingShiPerOpponentDiscard: { targeting: 'none' },
  damageSelf: { targeting: 'none' },
  shopCostPenaltyFirstBuy: { targeting: 'none' },
  discardOpponent1CheckCost4GainLingLi2: { targeting: 'none' },
  gainLingLiIfGainedShieldGt0: { targeting: 'none' },
  reflectDamage: { targeting: 'none' },
  scrapOneFromHand: { targeting: 'choose' },
  requestScrapHand: { targeting: 'choose' },
  requestScrapDiscard: { targeting: 'choose' },
  requestScrapMarket: { targeting: 'choose' },
};
