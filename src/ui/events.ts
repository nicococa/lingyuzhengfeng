import type { Game } from '../engine/game';
import type { GameState } from '../engine/types';
import type { CardInstance } from '../engine/types';
import type { FloatingNumberPayload } from '../engine/effects';
import type { DeckViewerState, AttackFeedback, LayoutState } from './render';
import { render } from './render';
import { setupScrapScenario } from './devScrapScenario';
import { runOneCampaignAiStep } from '../meta/campaignAi';

export interface CampaignBindOptions {
  campaignMode: true;
  onVictory: (state: GameState) => void;
  scheduleAi: (game: Game, rerender: () => void) => void;
}

const FLOAT_ANIMATION_MS = 350;

function applyFloatingNumbers(root: HTMLElement, queue: FloatingNumberPayload[]): void {
  const attackFaction = root.closest('[data-attack-faction]')?.getAttribute('data-attack-faction') ?? '';
  for (const payload of queue) {
    const selector =
      payload.type === 'lingShi' || payload.type === 'lingLi' || payload.type === 'shield'
        ? '.float-anchor--resources'
        : '.float-anchor--player-' + (payload.playerIndex ?? 0);
    const anchor = root.querySelector(selector);
    if (!anchor) continue;
    const span = document.createElement('span');
    const isDamage = payload.type === 'damage';
    span.className =
      'float-number float-number--' + (payload.value >= 0 ? 'pos' : 'neg') +
      (isDamage ? ' float-number--attack' : '') +
      (isDamage && attackFaction ? ' float-number--attack-' + attackFaction : '');
    span.textContent = (payload.value >= 0 ? '+' : '') + String(payload.value);
    anchor.appendChild(span);
    requestAnimationFrame(() => span.classList.add('float-number--run'));
    setTimeout(() => span.remove(), FLOAT_ANIMATION_MS);
  }
}

const FACTION_NAMES: Record<'jianxiu' | 'danxiu' | 'moxiu' | 'tixiu', string> = {
  jianxiu: '剑修',
  danxiu: '丹修',
  moxiu: '魔修',
  tixiu: '体修',
};

const ENEMY_HINT_TOAST_MS = 1200;

/** 根据当前状态计算敌方 HUD 的提示文案（仅 UI 侧只读 state） */
function getEnemyHintText(state: GameState, oppIndex: number): string {
  const cur = state.players[state.currentPlayerIndex];
  if (!cur) return '';
  const lingLi = cur.resources.lingLi ?? 0;
  if (lingLi <= 0) return '灵力不足';
  const opp = state.players[oppIndex];
  if (!opp) return '';
  const outposts = opp.inPlayBases.filter((b) => b.template.baseKind === 'outpost');
  if (outposts.length > 0) return '需先破护阵';
  return '';
}

function showEnemyHint(hud: HTMLElement, text: string): void {
  const hintEl = hud.querySelector('.enemy-hint');
  if (!hintEl) return;
  hintEl.textContent = text;
  if (text) hud.classList.add('show-hint');
}

function hideEnemyHint(hud: HTMLElement): void {
  const hintEl = hud.querySelector('.enemy-hint');
  if (hintEl) hintEl.textContent = '';
  hud.classList.remove('show-hint');
}

/** 在每次 rerender 后绑定敌方 HUD / 基地的 hover 提示，并处理待显示的 click toast */
function bindEnemyHints(
  root: HTMLElement,
  game: Game,
  pendingHint: { oppIndex: number; text: string } | null
): void {
  const huds = root.querySelectorAll<HTMLElement>('.enemy-hud');

  huds.forEach((hud) => {
    const oppIndex = Number(hud.getAttribute('data-player-index'));
    if (Number.isNaN(oppIndex)) return;

    const onEnter = (): void => {
      const s = game.getState();
      const text = getEnemyHintText(s, oppIndex);
      showEnemyHint(hud, text);
    };
    const onLeave = (): void => hideEnemyHint(hud);

    hud.addEventListener('mouseenter', onEnter);
    hud.addEventListener('mouseleave', onLeave);
  });

  root.querySelectorAll<HTMLElement>('.enemy-hud__bases .attack-target-btn').forEach((btn) => {
    const hud = btn.closest<HTMLElement>('.enemy-hud');
    if (!hud) return;
    const oppIndex = Number(hud.getAttribute('data-player-index'));
    if (Number.isNaN(oppIndex)) return;

    const onEnter = (): void => {
      const s = game.getState();
      const text = getEnemyHintText(s, oppIndex);
      showEnemyHint(hud, text);
    };
    const onLeave = (): void => hideEnemyHint(hud);

    btn.addEventListener('mouseenter', onEnter);
    btn.addEventListener('mouseleave', onLeave);
  });

  if (pendingHint) {
    const hud = root.querySelector<HTMLElement>(
      `.enemy-hud[data-player-index="${pendingHint.oppIndex}"]`
    );
    if (hud && pendingHint.text) {
      showEnemyHint(hud, pendingHint.text);
      setTimeout(() => {
        hideEnemyHint(hud);
      }, ENEMY_HINT_TOAST_MS);
    }
  }
}

/**
 * 比较本回合流派打出数：若有流派从 1→2，则追加道心共鸣激活日志（纯 UI 层，不改规则）
 */
function checkFactionComboAndLog(game: Game, prevState: GameState): void {
  const next = game.getState();
  const cur = next.currentPlayerIndex;
  const prevCounts = prevState.players[cur]?.turnFlags.playedFactionCount ?? {};
  const nextCounts = next.players[cur]?.turnFlags.playedFactionCount ?? {};
  const keys: (keyof typeof FACTION_NAMES)[] = ['jianxiu', 'danxiu', 'moxiu', 'tixiu'];
  for (const key of keys) {
    const prevVal = prevCounts[key] ?? 0;
    const nextVal = nextCounts[key] ?? 0;
    if (prevVal === 1 && nextVal >= 2) {
      game.appendLog(`⚡ ${FACTION_NAMES[key]} 道心共鸣激活！`);
    }
  }
}

const CAMPAIGN_AI_DELAY_MS = 600;

/**
 * 绑定点击事件：委托到 root，根据 data-action 调用 game API，然后 rerender。
 * campaignOptions：闯关模式下降服检测与对手 AI 调度。
 */
export function bindEvents(
  root: HTMLElement,
  game: Game,
  renderRoot: HTMLElement,
  campaignOptions?: CampaignBindOptions
): void {
  const floatingQueue: FloatingNumberPayload[] = [];
  game.setOnFloatingNumber((payload) => floatingQueue.push(payload));

  const deckViewerState: DeckViewerState = {
    open: false,
    mode: 'deck',
  };
  const layoutState: LayoutState = { menuOpen: false, debugOn: false };

  let attackFeedback: AttackFeedback | null = null;
  const BURST_DURATION_MS = 150;
  let pendingEnemyHint: { oppIndex: number; text: string } | null = null;

  root.addEventListener('click', (e: Event) => {
    const target = (e.target as HTMLElement).closest('[data-action]');
    if (layoutState.menuOpen && !(e.target as HTMLElement).closest('.top-zone__left')) {
      layoutState.menuOpen = false;
      rerender();
    }
    if (!target || !(target instanceof HTMLElement)) return;
    const action = target.getAttribute('data-action');
    if (!action) return;

    switch (action) {
      case 'toggleMenu':
        layoutState.menuOpen = !layoutState.menuOpen;
        rerender();
        break;
      case 'toggleDebug':
        layoutState.debugOn = !layoutState.debugOn;
        rerender();
        break;
      case 'loadPreset': {
        const preset = target.getAttribute('data-preset');
        if (preset) {
          game.loadPreset(preset);
          layoutState.menuOpen = false;
          rerender();
        }
        break;
      }
      case 'setupScrapScenario': {
        const kind = target.getAttribute('data-scrap-kind') as 'hand' | 'discard' | 'market' | null;
        if (kind === 'hand' || kind === 'discard' || kind === 'market') {
          setupScrapScenario(game, kind);
          layoutState.menuOpen = false;
          rerender();
        }
        break;
      }
      case 'scrap':
        // 炼化由卡牌效果触发，此处仅占位
        break;
      case 'playCard': {
        const id = target.getAttribute('data-instance-id');
        if (id) {
          const prevState = game.getState();
          game.playCard(id);
          checkFactionComboAndLog(game, prevState);
          rerender();
        }
        break;
      }
      case 'buyCard': {
        const idx = target.getAttribute('data-shop-index');
        if (idx !== null) {
          game.buyCard(Number(idx));
          rerender();
        }
        break;
      }
      case 'buyLimited': {
        const templateId = target.getAttribute('data-template-id');
        if (templateId) {
          game.buyLimited(templateId);
          rerender();
        }
        break;
      }
      case 'attackTarget': {
        const targetKind = target.getAttribute('data-target-kind');
        if (targetKind === 'base') {
          const instanceId = target.getAttribute('data-instance-id');
          if (instanceId) {
            const prevState = game.getState();
            const oppIndex = prevState.currentPlayerIndex === 0 ? 1 : 0;
            game.attack({ type: 'base', instanceId });
            const nextState = game.getState();
            const destroyedBases: CardInstance[] = (prevState.players[oppIndex]?.inPlayBases ?? []).filter(
              (b) => !(nextState.players[oppIndex]?.inPlayBases ?? []).some((x) => x.instanceId === b.instanceId)
            );
            attackFeedback = { target: { kind: 'base', instanceId }, destroyedBases };
            rerender();
            setTimeout(() => {
              attackFeedback = null;
              rerender();
            }, BURST_DURATION_MS);
          }
        } else if (targetKind === 'player') {
          game.attack({ type: 'player' });
          attackFeedback = { target: { kind: 'player' }, destroyedBases: [] };
          rerender();
          setTimeout(() => {
            attackFeedback = null;
            rerender();
          }, BURST_DURATION_MS);
        }
        break;
      }
      case 'attackDisabledPlayer': {
        const state = game.getState();
        const oppIndex = state.currentPlayerIndex === 0 ? 1 : 0;
        pendingEnemyHint = { oppIndex, text: getEnemyHintText(state, oppIndex) };
        game.appendLog('需先击破护阵');
        rerender();
        break;
      }
      case 'endTurn': {
        game.endTurn();
        rerender();
        break;
      }
      case 'playAll': {
        const prevState = game.getState();
        game.playAll();
        checkFactionComboAndLog(game, prevState);
        rerender();
        break;
      }
      case 'confirmHandoff': {
        game.confirmHandoff();
        rerender();
        break;
      }
      case 'confirmPending': {
        const instanceId = target.getAttribute('data-instance-id');
        const shopIndexRaw = target.getAttribute('data-shop-index');
        const shopIndex = shopIndexRaw != null ? parseInt(shopIndexRaw, 10) : undefined;
        if (instanceId != null || (shopIndex != null && !Number.isNaN(shopIndex))) {
          game.confirmPending(
            shopIndex != null && !Number.isNaN(shopIndex)
              ? { shopIndex }
              : { instanceId: instanceId ?? undefined }
          );
          rerender();
        }
        break;
      }
      case 'openDeckViewer': {
        const pile = target.getAttribute('data-pile');
        if (pile === 'deck' || pile === 'discard' || pile === 'trash') {
          deckViewerState.open = true;
          deckViewerState.mode = pile;
          rerender();
          const overlay = renderRoot.querySelector('.deck-viewer-overlay');
          if (overlay) requestAnimationFrame(() => overlay.classList.add('deck-viewer-overlay--visible'));
        }
        break;
      }
      case 'closeDeckViewer': {
        deckViewerState.open = false;
        rerender();
        break;
      }
    }
  });

  /** 基地区横向卡带：垂直滚轮映射为横向滚动 */
  function bindBasesStripWheel(root: HTMLElement): void {
    root.querySelectorAll<HTMLElement>('.bases-strip').forEach((strip) => {
      strip.addEventListener('wheel', (e: WheelEvent) => {
        if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
          strip.scrollLeft += e.deltaY;
          e.preventDefault();
        }
      }, { passive: false });
    });
  }

  function rerender(): void {
    const state = game.getState();
    renderRoot.innerHTML = '';
    renderRoot.appendChild(render(state, deckViewerState, attackFeedback, layoutState));
    applyFloatingNumbers(renderRoot, floatingQueue);
    floatingQueue.length = 0;
    bindEnemyHints(renderRoot, game, pendingEnemyHint);
    pendingEnemyHint = null;
    bindBasesStripWheel(renderRoot);

    if (campaignOptions?.campaignMode) {
      if (state.players[1]?.hp <= 0) {
        campaignOptions.onVictory(state);
        return;
      }
      if (state.currentPlayerIndex === 1) campaignOptions.scheduleAi(game, rerender);
    }
  }
}
