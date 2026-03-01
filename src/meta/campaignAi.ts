/**
 * 闯关模式对手 AI：在对手回合自动执行 handoff -> playAll -> 购买/攻击 -> endTurn
 */
import type { Game } from '../engine/game';

/** 执行一步：若仍为对手回合返回 true，否则 false */
export function runOneCampaignAiStep(game: Game): boolean {
  const state = game.getState();
  if (state.currentPlayerIndex !== 1) return false;

  if (state.phase === 'handoff') {
    game.confirmHandoff();
    return true;
  }

  if (state.phase !== 'main' || state.pending) return false;

  const p = state.players[1]!;

  game.playAll();
  if (game.getState().pending || game.getState().phase === 'resolving') return true;

  const s2 = game.getState();
  if (s2.currentPlayerIndex !== 1 || s2.phase !== 'main') return false;

  const lingShi = p.resources.lingShi ?? 0;
  for (let i = 0; i < s2.shopRow.length; i++) {
    const slot = s2.shopRow[i];
    if (slot && slot.template.cost <= lingShi) {
      game.buyCard(i);
      return true;
    }
  }
  if (lingShi >= 2) {
    game.buyLimited('ling_shi_fragment');
    return true;
  }

  const atk = p.resources.lingLi ?? 0;
  if (atk > 0) {
    const opp = s2.players[0]!;
    const outposts = opp.inPlayBases.filter((b) => b.template.baseKind === 'outpost');
    const targets: { type: 'base'; instanceId: string }[] = [];
    for (const b of opp.inPlayBases) {
      if (outposts.length > 0 && b.template.baseKind !== 'outpost') continue;
      targets.push({ type: 'base', instanceId: b.instanceId });
    }
    if (outposts.length === 0) {
      game.attack({ type: 'player' });
      return true;
    }
    if (targets.length > 0) {
      const t = targets[Math.floor(Math.random() * targets.length)]!;
      game.attack(t);
      return true;
    }
  }

  game.endTurn();
  return true;
}
