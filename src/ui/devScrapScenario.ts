/**
 * Dev 工具：Scrap 场景入口。重置为确定性状态并触发对应炼化 pending（不改 engine 规则）。
 */
import type { CardInstance } from '../engine/types';
import type { Game } from '../engine/game';
import { loadCards } from '../engine/cards';
import { effectHandlers } from '../engine/effects';

const TPL = 'basic_lingshi';

function makeCard(registry: ReturnType<typeof loadCards>, instanceId: string): CardInstance {
  const c = registry.createInstance(TPL);
  return { ...c, instanceId };
}

function injectScrapTestState(game: Game, registry: ReturnType<typeof loadCards>): void {
  const A = makeCard(registry, 'A');
  const B = makeCard(registry, 'B');
  const C = makeCard(registry, 'C');
  const D = makeCard(registry, 'D');
  const S0 = makeCard(registry, 'S0');
  const S1 = makeCard(registry, 'S1');
  const M0 = makeCard(registry, 'M0');
  const M1 = makeCard(registry, 'M1');

  const state = game.getState();
  const p0 = state.players[0]!;
  p0.hand.length = 0;
  p0.hand.push(A, B);
  p0.discard.length = 0;
  p0.discard.push(C, D);
  state.shopRow.length = 0;
  state.shopRow.push(S0, S1, null, null, null);
  state.marketDeck.length = 0;
  state.marketDeck.push(M0, M1);
  state.trash.length = 0;
  state.phase = 'main';
  state.currentPlayerIndex = 0;
  state.pending = undefined;
  state.effectQueue.length = 0;
}

export type ScrapScenarioKind = 'hand' | 'discard' | 'market';

export function setupScrapScenario(game: Game, kind: ScrapScenarioKind): void {
  const registry = loadCards();
  injectScrapTestState(game, registry);
  if (kind === 'hand') {
    (effectHandlers.requestScrapHand as (g: Game, ctx: { value?: number }) => void)(game, { value: 1 });
  } else if (kind === 'discard') {
    (effectHandlers.requestScrapDiscard as (g: Game, ctx: { value?: number }) => void)(game, { value: 1 });
  } else {
    (effectHandlers.requestScrapMarket as (g: Game, ctx: { value?: number }) => void)(game, { value: 1 });
  }
  console.log(`[Dev] Scrap ${kind} 场景已加载，请选择要炼化的目标。`);
}
