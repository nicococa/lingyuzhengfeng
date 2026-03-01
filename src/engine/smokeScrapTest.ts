/**
 * Scrap 系统 engine 级 smoke test（无 DOM、无 jest）。
 * 确定性初始状态：手牌 [A,B]、弃牌 [C,D]、商店 [S0,S1]、牌池 [M0,M1]、trash 空。
 */
import type { CardInstance } from './types';
import { Game } from './game';
import { loadCards } from './cards';
import { effectHandlers } from './effects';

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

export function smokeScrapTest(): boolean {
  const registry = loadCards();
  const game = new Game(registry);
  let passed = 0;
  let failed = 0;

  // ——— T1: requestScrapHand ———
  injectScrapTestState(game, registry);
  const h = effectHandlers.requestScrapHand as (game: import('./effects').EffectGame, ctx: { value?: number }) => void;
  h(game, { value: 1 });

  const s1 = game.getState();
  console.assert(s1.pending != null, '[T1] pending should be set after requestScrapHand');
  console.assert(s1.pending?.kind === 'scrapHand', '[T1] pending.kind should be scrapHand');
  if (s1.pending?.kind === 'scrapHand') {
    console.assert(
      s1.pending.allowedInstanceIds.includes('A') && s1.pending.allowedInstanceIds.includes('B'),
      '[T1] allowedInstanceIds should contain hand ids A and B'
    );
  }

  game.confirmPending({ instanceId: 'A' });

  const s1b = game.getState();
  console.assert(s1b.pending === undefined, '[T1] pending should be cleared after confirmPending');
  console.assert(s1b.players[0]!.hand.length === 1, '[T1] hand should have 1 card after scraping A');
  console.assert(s1b.players[0]!.hand[0]!.instanceId === 'B', '[T1] remaining hand card should be B');
  console.assert(s1b.trash.length === 1, '[T1] trash should have 1 card');
  console.assert(s1b.trash[0]!.instanceId === 'A', '[T1] trash should contain A');

  if (
    s1b.pending === undefined &&
    s1b.players[0]!.hand.length === 1 &&
    s1b.players[0]!.hand[0]!.instanceId === 'B' &&
    s1b.trash.length === 1 &&
    s1b.trash[0]!.instanceId === 'A'
  ) {
    passed++;
  } else {
    failed++;
  }

  // ——— T2: requestScrapDiscard ———
  injectScrapTestState(game, registry);
  const d = effectHandlers.requestScrapDiscard as (game: import('./effects').EffectGame, ctx: { value?: number }) => void;
  d(game, { value: 1 });

  const s2 = game.getState();
  console.assert(s2.pending != null, '[T2] pending should be set after requestScrapDiscard');
  console.assert(s2.pending?.kind === 'scrapDiscard', '[T2] pending.kind should be scrapDiscard');
  if (s2.pending?.kind === 'scrapDiscard') {
    console.assert(
      s2.pending.allowedInstanceIds.includes('C') && s2.pending.allowedInstanceIds.includes('D'),
      '[T2] allowedInstanceIds should contain discard ids C and D'
    );
  }

  game.confirmPending({ instanceId: 'C' });

  const s2b = game.getState();
  console.assert(s2b.pending === undefined, '[T2] pending should be cleared after confirmPending');
  console.assert(s2b.players[0]!.discard.length === 1, '[T2] discard should have 1 card after scraping C');
  console.assert(s2b.players[0]!.discard[0]!.instanceId === 'D', '[T2] remaining discard card should be D');
  console.assert(s2b.trash.length === 1, '[T2] trash should have 1 card');
  console.assert(s2b.trash[0]!.instanceId === 'C', '[T2] trash should contain C');

  if (
    s2b.pending === undefined &&
    s2b.players[0]!.discard.length === 1 &&
    s2b.players[0]!.discard[0]!.instanceId === 'D' &&
    s2b.trash.length === 1 &&
    s2b.trash[0]!.instanceId === 'C'
  ) {
    passed++;
  } else {
    failed++;
  }

  // ——— T3: requestScrapMarket ———
  injectScrapTestState(game, registry);
  const m = effectHandlers.requestScrapMarket as (game: import('./effects').EffectGame, ctx: { value?: number }) => void;
  m(game, { value: 1 });

  const s3 = game.getState();
  console.assert(s3.pending != null, '[T3] pending should be set after requestScrapMarket');
  console.assert(s3.pending?.kind === 'scrapMarket', '[T3] pending.kind should be scrapMarket');
  if (s3.pending?.kind === 'scrapMarket') {
    console.assert(
      s3.pending.allowedShopIndices.includes(0) && s3.pending.allowedShopIndices.includes(1),
      '[T3] allowedShopIndices should contain 0 and 1 (non-null shop slots)'
    );
  }

  game.confirmPending({ shopIndex: 0 });

  const s3b = game.getState();
  console.assert(s3b.pending === undefined, '[T3] pending should be cleared after confirmPending');
  console.assert(s3b.trash.length === 1, '[T3] trash should have 1 card (S0)');
  console.assert(s3b.trash[0]!.instanceId === 'S0', '[T3] trash should contain S0');
  console.assert(s3b.shopRow[0] != null, '[T3] shopRow[0] should be refilled');
  console.assert(s3b.shopRow[0]!.instanceId === 'M0', '[T3] shopRow[0] should be M0 from marketDeck');
  console.assert(s3b.marketDeck.length === 1, '[T3] marketDeck should have 1 card left');
  console.assert(s3b.marketDeck[0]!.instanceId === 'M1', '[T3] marketDeck[0] should be M1');

  if (
    s3b.pending === undefined &&
    s3b.trash.length === 1 &&
    s3b.trash[0]!.instanceId === 'S0' &&
    s3b.shopRow[0] != null &&
    s3b.shopRow[0]!.instanceId === 'M0' &&
    s3b.marketDeck.length === 1 &&
    s3b.marketDeck[0]!.instanceId === 'M1'
  ) {
    passed++;
  } else {
    failed++;
  }

  const total = passed + failed;
  console.log(`[smokeScrapTest] ${passed}/${total} passed, ${failed} failed`);
  return failed === 0;
}
