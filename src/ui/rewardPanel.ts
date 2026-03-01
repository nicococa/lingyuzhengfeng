/**
 * 闯关胜利后三选一奖励面板（加一张 / 删一张基础 / +5 最大修为）
 */
import type { CampaignState } from '../meta/campaign';
import {
  REWARD_POOL,
  BASIC_CARD_IDS,
  saveCampaignToStorage,
} from '../meta/campaign';
import { loadCards } from '../engine/cards';
import { div, btn } from './dom';

function shuffle<T>(arr: T[], random: () => number): T[] {
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export type RewardChoice =
  | { kind: 'addCard'; templateId: string }
  | { kind: 'removeBasic'; templateId: string }
  | { kind: 'maxHp' };

export function applyReward(state: CampaignState, choice: RewardChoice): CampaignState {
  const next: CampaignState = {
    level: state.level,
    playerDeck: [...state.playerDeck],
    playerMaxHp: state.playerMaxHp,
  };
  if (choice.kind === 'addCard') {
    next.playerDeck.push(choice.templateId);
  } else if (choice.kind === 'removeBasic') {
    const idx = next.playerDeck.indexOf(choice.templateId);
    if (idx >= 0) next.playerDeck.splice(idx, 1);
  } else {
    next.playerMaxHp += 5;
  }
  return next;
}

/**
 * 展示奖励面板，返回用户选择（通过 resolve(rewardState)）
 */
export function showRewardPanel(
  campaignState: CampaignState,
  container: HTMLElement,
  playerDeckTemplateIds: string[]
): Promise<CampaignState> {
  return new Promise((resolve) => {
    const registry = loadCards();
    const three = shuffle(REWARD_POOL, Math.random).slice(0, 3);
    const basicInDeck = playerDeckTemplateIds.filter((id) => BASIC_CARD_IDS.has(id));
    const canRemoveBasic = basicInDeck.length > 0;

    const panel = div({ className: 'reward-panel-overlay' });
    const box = div({ className: 'reward-panel' });
    const title = div({ className: 'reward-panel__title' });
    title.textContent = '胜利！选择一项奖励';
    box.appendChild(title);

    const addCardSection = div({ className: 'reward-panel__section' });
    addCardSection.innerHTML = '<div class="reward-panel__label">加一张牌（选 1 张加入牌库）</div>';
    const addCardRow = div({ className: 'reward-panel__cards' });
    three.forEach((templateId) => {
      const t = registry.getTemplate(templateId);
      const name = t?.name ?? templateId;
      const b = btn(name, {
        className: 'reward-panel__btn',
        'data-reward': 'addCard',
        'data-template-id': templateId,
      });
      addCardRow.appendChild(b);
    });
    addCardSection.appendChild(addCardRow);
    box.appendChild(addCardSection);

    const removeSection = div({ className: 'reward-panel__section' });
    removeSection.innerHTML = '<div class="reward-panel__label">删一张基础牌（从牌库炼化 1 张）</div>';
    const removeRow = div({ className: 'reward-panel__cards' });
    if (canRemoveBasic) {
      const unique = [...new Set(basicInDeck)];
      unique.forEach((templateId) => {
        const t = registry.getTemplate(templateId);
        const name = t?.name ?? templateId;
        const b = btn(name, {
          className: 'reward-panel__btn',
          'data-reward': 'removeBasic',
          'data-template-id': templateId,
        });
        removeRow.appendChild(b);
      });
    } else {
      const span = div({ className: 'reward-panel__hint' });
      span.textContent = '牌库中无基础牌可删';
      removeRow.appendChild(span);
    }
    removeSection.appendChild(removeRow);
    box.appendChild(removeSection);

    const maxHpBtn = btn('+5 最大修为', {
      className: 'reward-panel__btn reward-panel__btn--maxhp',
      'data-reward': 'maxHp',
    });
    box.appendChild(maxHpBtn);

    const onClick = (e: Event) => {
      const t = (e.target as HTMLElement).closest('[data-reward]');
      if (!t || !(t instanceof HTMLElement)) return;
      const kind = t.getAttribute('data-reward') as RewardChoice['kind'];
      const templateId = t.getAttribute('data-template-id') ?? '';
      let choice: RewardChoice;
      if (kind === 'addCard') choice = { kind: 'addCard', templateId };
      else if (kind === 'removeBasic') choice = { kind: 'removeBasic', templateId };
      else choice = { kind: 'maxHp' };
      const nextState = applyReward(campaignState, choice);
      nextState.level = campaignState.level + 1;
      saveCampaignToStorage(nextState);
      panel.remove();
      resolve(nextState);
    };
    box.addEventListener('click', onClick);
    panel.appendChild(box);
    container.appendChild(panel);
  });
}
