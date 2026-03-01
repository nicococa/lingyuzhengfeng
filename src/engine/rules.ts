import type { GameState, PlayerState, CardInstance, AttackTarget, EffectJob } from './types';
import type { EffectGame } from './effects';
import { effectHandlers, effectMeta } from './effects';
import type { CardRegistry } from './cards';
import type { Rng } from './rng';

const HAND_SIZE = 5;
const SHOP_SIZE = 5;
const INITIAL_HP = 50;

function getOpponentIndex(i: 0 | 1): 0 | 1 {
  return i === 0 ? 1 : 0;
}

function resetTurnFlags(flags: PlayerState['turnFlags']): void {
  flags.playedFactionCount = {};
  flags.gainedLingShi = 0;
  flags.gainedShield = 0;
  flags.playedNonBaseCount = 0;
  flags.jianxiuLingLiBonus = 0;
  flags.opponentDiscardedCount = 0;
  flags.boughtCount = 0;
}

/**
 * 抽牌：deck 不够则把 discard 洗入 deck（Fisher-Yates），再继续抽
 */
export function draw(game: EffectGame, count: number): void {
  const state = game.getState();
  const p = state.players[state.currentPlayerIndex]!;
  const rng = game.getRng();
  let toDraw = count;
  while (toDraw > 0) {
    if (p.deck.length === 0) {
      if (p.discard.length > 0) {
        p.deck.push(...p.discard);
        p.discard = [];
        rng.shuffle(p.deck);
      }
    }
    if (p.deck.length === 0) break;
    const card = p.deck.shift()!;
    p.hand.push(card);
    toDraw--;
  }
  game.appendLog(`抽 ${count} 张牌。`);
}

/** 从模板中取基地的 passive gainShield 之和作为初始耐久 */
function getBaseShield(template: CardInstance['template']): number {
  let sum = 0;
  for (const e of template.effects) {
    if (e.trigger === 'passive' && e.scriptKey === 'gainShield') {
      sum += e.value ?? 0;
    }
  }
  return sum;
}

/**
 * 将一张牌中指定 trigger 的效果入队（不执行）。不传 trigger 时入队全部。
 */
export function enqueueCardEffects(
  game: EffectGame,
  card: CardInstance,
  trigger?: CardInstance['template']['effects'][0]['trigger']
): void {
  const state = game.getState();
  for (const e of card.template.effects) {
    if (trigger != null && e.trigger !== trigger) continue;
    const job: EffectJob = {
      scriptKey: e.scriptKey,
      trigger: e.trigger,
      value: e.value,
      threshold: e.threshold,
      cardInstance: card,
    };
    state.effectQueue.push(job);
  }
}

const FACTION_LOG_NAMES: Record<string, string> = {
  jianxiu: '剑修',
  danxiu: '丹修',
  moxiu: '魔修',
  tixiu: '体修',
  neutral: '中立',
};

/**
 * 逐个执行 effectQueue 中的 job；若某 handler 设置了 pending 则暂停并返回，队列保留
 * 队列清空时 phase 置回 "main"
 */
export function resolveEffects(game: EffectGame, registry: CardRegistry): void {
  const state = game.getState();
  while (state.effectQueue.length > 0 && !state.pending) {
    const job = state.effectQueue.shift()!;
    const handler = effectHandlers[job.scriptKey];
    if (handler) {
      handler(game, {
        trigger: job.trigger,
        value: job.value,
        threshold: job.threshold,
        cardInstance: job.cardInstance,
      });
    }
    if (state.pending) return;
  }
  if (state.effectQueue.length === 0) {
    state.phase = 'main';
  }
}

/**
 * 打出指定手牌：非基地进 inPlay，基地进 inPlayBases；效果不入队后由 resolveEffects 执行
 */
export function play(
  game: EffectGame,
  cardInstanceId: string,
  registry: CardRegistry
): void {
  const state = game.getState();
  const p = state.players[state.currentPlayerIndex]!;
  const idx = p.hand.findIndex((c) => c.instanceId === cardInstanceId);
  if (idx < 0) {
    game.appendLog('[无效] 手牌中无此牌。');
    return;
  }
  const [card] = p.hand.splice(idx, 1);
  if (!card) return;

  const faction = card.template.faction;
  p.turnFlags.playedFactionCount[faction] =
    (p.turnFlags.playedFactionCount[faction] ?? 0) + 1;
  if (card.template.type === 'base') {
    card.currentShield = getBaseShield(card.template);
    p.inPlayBases.push(card);
    game.appendLog(`打出基地【${card.template.name}】（耐久 ${card.currentShield}）。`);
  } else {
    p.turnFlags.playedNonBaseCount++;
    p.inPlay.push(card);
    game.appendLog(`打出【${card.template.name}】。`);
  }

  enqueueCardEffects(game, card, 'onPlay');
  const factionCount = p.turnFlags.playedFactionCount[faction] ?? 0;
  if (faction !== 'neutral' && factionCount >= 2) {
    const hasAlly = card.template.effects.some((e) => e.trigger === 'onAlly');
    if (hasAlly) {
      game.appendLog(`⚡${FACTION_LOG_NAMES[faction] ?? faction} 道心共鸣触发：【${card.template.name}】`);
      enqueueCardEffects(game, card, 'onAlly');
    }
  }
  state.phase = 'resolving';
  resolveEffects(game, registry);
}

/** 判断一张牌是否所有效果都是 targeting="none"（可自动打出、不会触发 pending） */
function isCardAutoPlayable(card: CardInstance): boolean {
  return card.template.effects.every(
    (e) => effectMeta[e.scriptKey]?.targeting === 'none'
  );
}

/**
 * Play All：循环打出手牌中“所有效果均为 targeting=none”的牌，直到没有可自动打的牌或出现 pending/phase=resolving 停止。
 */
export function playAll(game: EffectGame, registry: CardRegistry): void {
  while (true) {
    const state = game.getState();
    if (state.pending || state.phase !== 'main') break;
    const p = state.players[state.currentPlayerIndex]!;
    const card = p.hand.find(isCardAutoPlayable);
    if (!card) break;
    play(game, card.instanceId, registry);
    const next = game.getState();
    if (next.pending || next.phase === 'resolving') break;
  }
}

/**
 * 确认 payload：手牌/弃牌用 instanceId，炼化商店用 shopIndex，攻击用 target
 */
export type ConfirmPendingPayload = {
  instanceId?: string;
  shopIndex?: number;
  target?: { kind: 'base'; instanceId: string } | { kind: 'player' };
};

/**
 * 处理 pending 选择（如 selectCardFromHand、selectAttackTarget）：执行选择后清 pending，选牌则继续 resolveEffects
 */
export function confirmPending(
  game: EffectGame,
  payload: ConfirmPendingPayload,
  registry: CardRegistry
): void {
  const state = game.getState();
  const pending = state.pending;
  if (!pending) return;

  if (pending.kind === 'selectAttackTarget') {
    const target = 'target' in payload ? payload.target : undefined;
    if (!target) return;
    if (target.kind === 'base') {
      if (!pending.baseInstanceIds.includes(target.instanceId)) return;
      attack(game, { type: 'base', instanceId: target.instanceId });
    } else {
      if (!pending.allowed.includes('player')) return;
      attack(game, { type: 'player' });
    }
    state.pending = undefined;
    return;
  }

  if (pending.kind === 'selectCardFromHand' || pending.kind === 'selectCardFromHandToScrap' || pending.kind === 'scrapHand') {
    const instanceId = payload.instanceId;
    const p = state.players[pending.playerIndex]!;
    if (!instanceId || !pending.allowedInstanceIds.includes(instanceId)) return;
    const idx = p.hand.findIndex((c) => c.instanceId === instanceId);
    if (idx < 0) return;
    const [card] = p.hand.splice(idx, 1);
    if (!card) return;
    state.trash.push(card);
    game.appendLog(
      pending.kind === 'selectCardFromHand'
        ? `弃掉手牌【${card.template.name}】。`
        : `炼化手牌【${card.template.name}】。`
    );
    state.pending = undefined;
    resolveEffects(game, registry);
    return;
  }
  if (pending.kind === 'scrapDiscard') {
    const instanceId = payload.instanceId;
    const p = state.players[pending.playerIndex]!;
    if (!instanceId || !pending.allowedInstanceIds.includes(instanceId)) return;
    const idx = p.discard.findIndex((c) => c.instanceId === instanceId);
    if (idx < 0) return;
    const [card] = p.discard.splice(idx, 1);
    if (!card) return;
    state.trash.push(card);
    game.appendLog(`炼化弃牌【${card.template.name}】。`);
    state.pending = undefined;
    resolveEffects(game, registry);
    return;
  }
  if (pending.kind === 'scrapMarket') {
    const shopIndex = payload.shopIndex;
    if (
      shopIndex == null ||
      shopIndex < 0 ||
      shopIndex >= state.shopRow.length ||
      !pending.allowedShopIndices.includes(shopIndex)
    )
      return;
    const slot = state.shopRow[shopIndex];
    if (!slot) return;
    state.shopRow[shopIndex] = state.marketDeck.length > 0 ? state.marketDeck.shift()! : null;
    state.trash.push(slot);
    game.appendLog(`炼化商店【${slot.template.name}】，已从牌池补新牌。`);
    state.pending = undefined;
    resolveEffects(game, registry);
    return;
  }
}

/**
 * 从商店购买
 */
export function buy(
  game: EffectGame,
  shopIndex: number,
  registry: CardRegistry
): void {
  const state = game.getState();
  if (shopIndex < 0 || shopIndex >= state.shopRow.length) {
    game.appendLog('[无效] 商店索引错误。');
    return;
  }
  const slot = state.shopRow[shopIndex]!;
  if (!slot) {
    game.appendLog('[无效] 该商店位为空。');
    return;
  }
  const p = state.players[state.currentPlayerIndex]!;
  const opp = state.players[getOpponentIndex(state.currentPlayerIndex)]!;
  let cost = slot.template.cost;
  const isFirstBuy = (p.turnFlags.boughtCount ?? 0) === 0;
  if (isFirstBuy) {
    for (const base of opp.inPlayBases) {
      for (const e of base.template.effects) {
        if (e.trigger === 'passive' && e.scriptKey === 'shopCostPenaltyFirstBuy') {
          cost += e.value ?? 0;
        }
      }
    }
  }
  if (p.resources.lingShi < cost) {
    game.appendLog(`[无效] 灵石不足，需要 ${cost}。`);
    return;
  }
  p.resources.lingShi -= cost;
  p.turnFlags.boughtCount = (p.turnFlags.boughtCount ?? 0) + 1;
  p.discard.push(slot);
  const next = state.marketDeck.length > 0 ? state.marketDeck.shift()! : null;
  state.shopRow[shopIndex] = next;
  game.appendLog(`购买【${slot.template.name}】，花费 ${cost} 灵石。`);
}

/**
 * 固定商店卡购买（如灵石碎片）：扣灵石、生成实例放入当前玩家弃牌堆。不碰 shopRow/marketDeck。
 * 灵石碎片常驻可买（无限），不扣库存，不显示剩余。
 */
export function buyLimited(
  game: EffectGame,
  templateId: string,
  registry: CardRegistry
): boolean {
  const state = game.getState();
  const tpl = registry.getTemplate(templateId);
  if (!tpl) {
    game.appendLog(`[无效] 未知卡牌模板: ${templateId}`);
    return false;
  }
  const p = state.players[state.currentPlayerIndex]!;
  if (p.resources.lingShi < tpl.cost) {
    game.appendLog(`[无效] 灵石不足，需要 ${tpl.cost}。`);
    return false;
  }
  p.resources.lingShi -= tpl.cost;
  const card = registry.createInstance(templateId);
  p.discard.push(card);
  game.appendLog(`购买【${tpl.name}】。`);
  return true;
}

/**
 * 请求攻击：进入“选择攻击目标”pending，由 UI 高亮可点目标，玩家确认后 confirmPending 执行 attack。
 */
export function requestAttack(game: EffectGame): void {
  const state = game.getState();
  const p = state.players[state.currentPlayerIndex]!;
  const opp = state.players[getOpponentIndex(state.currentPlayerIndex)]!;
  const power = p.resources.lingLi;
  if (power <= 0) {
    game.appendLog('[无效] 无灵力可用来攻击。');
    return;
  }
  const enemyOutposts = opp.inPlayBases.filter(
    (b) => b.template.baseKind === 'outpost'
  );
  let allowed: ('outpost' | 'base' | 'player')[];
  let baseInstanceIds: string[];
  if (enemyOutposts.length > 0) {
    baseInstanceIds = enemyOutposts.map((b) => b.instanceId);
    allowed = ['outpost'];
  } else if (opp.inPlayBases.length > 0) {
    baseInstanceIds = opp.inPlayBases.map((b) => b.instanceId);
    allowed = ['base', 'player'];
  } else {
    baseInstanceIds = [];
    allowed = ['player'];
  }
  game.setPending({
    kind: 'selectAttackTarget',
    allowed,
    baseInstanceIds,
  });
}

/**
 * 攻击：按需消耗灵力，只扣除“实际造成的伤害量”，剩余灵力保留。
 * 护阵(outpost)必须先全部打掉才能攻击洞府(base)或玩家。
 * 对基地：damage = min(灵力, 耐久)，扣耐久并只消耗 damage；对玩家：先扣护盾再扣 hp，只消耗实际伤害。
 */
export function attack(game: EffectGame, target: AttackTarget): void {
  const state = game.getState();
  const p = state.players[state.currentPlayerIndex]!;
  const opp = state.players[getOpponentIndex(state.currentPlayerIndex)]!;
  let available = p.resources.lingLi ?? 0;
  if (available <= 0) {
    game.appendLog('[无效] 灵力不足。');
    return;
  }
  const enemyOutposts = opp.inPlayBases.filter(
    (b) => b.template.baseKind === 'outpost'
  );

  if (target.type === 'base') {
    const baseIndex = opp.inPlayBases.findIndex(
      (b) => b.instanceId === target.instanceId
    );
    if (baseIndex < 0) {
      game.appendLog('[无效] 目标基地不存在。');
      return;
    }
    const base = opp.inPlayBases[baseIndex]!;
    if (enemyOutposts.length > 0 && base.template.baseKind !== 'outpost') {
      game.appendLog('[无效] 必须先摧毁护阵才能攻击该目标。');
      return;
    }
    const shield = base.currentShield ?? 0;
    const damage = Math.min(available, shield);
    base.currentShield = shield - damage;
    p.resources.lingLi = available - damage;
    if (damage > 0) {
      game.onFloatingNumber?.({ type: 'lingLi', value: -damage });
    }
    game.appendLog(`对【${base.template.name}】造成 ${damage} 点伤害（剩余灵力 ${p.resources.lingLi}）。`);
    if (base.currentShield! <= 0) {
      opp.inPlayBases.splice(baseIndex, 1);
      state.trash.push(base);
      let reflectTotal = 0;
      for (const e of base.template.effects) {
        if (e.trigger === 'passive' && e.scriptKey === 'reflectDamage') {
          reflectTotal += e.value ?? 0;
        }
      }
      if (reflectTotal > 0) {
        p.hp = Math.max(0, p.hp - reflectTotal);
        game.onFloatingNumber?.({ type: 'damage', value: -reflectTotal, playerIndex: state.currentPlayerIndex });
        game.appendLog(`【${base.template.name}】反伤 ${reflectTotal}，攻击方修为剩余 ${p.hp}。`);
      }
      game.appendLog(`摧毁【${base.template.name}】。`);
    }
    return;
  }
  if (target.type === 'player') {
    if (enemyOutposts.length > 0) {
      game.appendLog('[无效] 必须先摧毁护阵才能攻击对方修为。');
      return;
    }
    const playerShield = opp.resources.shield ?? 0;
    const damageToShield = Math.min(available, playerShield);
    opp.resources.shield = Math.max(0, playerShield - damageToShield);
    available -= damageToShield;
    const damageToHp = Math.min(available, opp.hp);
    opp.hp = Math.max(0, opp.hp - damageToHp);
    available -= damageToHp;
    p.resources.lingLi = available;
    const totalConsumed = damageToShield + damageToHp;
    if (totalConsumed > 0) {
      game.onFloatingNumber?.({ type: 'lingLi', value: -totalConsumed });
    }
    if (damageToHp > 0) {
      game.onFloatingNumber?.({ type: 'damage', value: -damageToHp, playerIndex: getOpponentIndex(state.currentPlayerIndex) });
    }
    game.appendLog(
      `对玩家造成 ${totalConsumed}（护盾 ${damageToShield}/修为 ${damageToHp}），对方修为剩余 ${opp.hp}，剩余灵力 ${p.resources.lingLi}。`
    );
    return;
  }
}

/**
 * 结束回合：手牌 + 本回合打出的非基地（inPlay）一并弃入 discard，切换玩家；不执行 startTurn（由 Hot-seat 交接屏点击后再执行）
 */
export function endTurn(game: EffectGame, registry: CardRegistry): void {
  const state = game.getState();
  const p = state.players[state.currentPlayerIndex]!;
  const toDiscard: CardInstance[] = [...p.hand, ...p.inPlay];
  p.hand = [];
  p.inPlay = [];
  for (const c of toDiscard) p.discard.push(c);
  game.appendLog(`弃掉手牌及本回合打出牌，共 ${toDiscard.length} 张。`);
  state.currentPlayerIndex = getOpponentIndex(state.currentPlayerIndex);
  state.turnNumber++;
  game.appendLog(`轮到玩家 ${state.currentPlayerIndex + 1}，请将设备交给对方。`);
}

/**
 * 回合开始：灵石/灵力/护盾归零，再抽 5 张，然后基地 onTurnStart 给资源
 */
export function startTurn(
  game: EffectGame,
  registry: CardRegistry
): void {
  const state = game.getState();
  const p = state.players[state.currentPlayerIndex]!;
  game.appendLog('回合开始。');
  p.resources.lingShi = 0;
  p.resources.lingLi = 0;
  p.resources.shield = 0;
  resetTurnFlags(p.turnFlags);
  draw(game, HAND_SIZE);
  for (const base of p.inPlayBases) {
    for (const e of base.template.effects) {
      if (e.trigger !== 'onTurnStart') continue;
      const handler = effectHandlers[e.scriptKey];
      if (handler) {
        handler(game, {
          trigger: e.trigger,
          value: e.value,
          threshold: e.threshold,
          cardInstance: base,
        });
      }
    }
  }
}
