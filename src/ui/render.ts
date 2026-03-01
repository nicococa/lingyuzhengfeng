import type { GameState, CardInstance } from '../engine/types';
import { div, span, el, btn, buildDeckViewer } from './dom';

/** 限量卡「灵石碎片」的展示用实例（仅 UI，不加入手牌/牌库） */
const PREVIEW_LIMITED_LING_SHI_FRAGMENT: CardInstance = {
  instanceId: 'preview_ling_shi_fragment',
  template: {
    id: 'ling_shi_fragment',
    name: '灵石碎片',
    faction: 'neutral',
    cost: 2,
    type: 'skill',
    effects: [{ trigger: 'onPlay', scriptKey: 'gainLingShi', value: 1 }],
  },
};

/** 牌堆查看弹窗的 UI 层本地状态，仅由 UI 维护，不写入 game.state */
export type DeckViewerState = {
  open: boolean;
  mode: 'deck' | 'discard' | 'trash';
};

/** 攻击发生后的视觉反馈（符箓爆裂）：目标区域 burst、击毁时显示消散 + 『护阵破碎』 */
export type AttackFeedback = {
  target: { kind: 'player' } | { kind: 'base'; instanceId: string };
  destroyedBases: CardInstance[];
};

const FACTION_DISPLAY_NAMES: Record<string, string> = {
  jianxiu: '剑修',
  danxiu: '丹修',
  moxiu: '魔修',
  tixiu: '体修',
  neutral: '中立',
};

function cardShortMeta(c: CardInstance): string {
  const t = c.template;
  const parts: string[] = [];
  if (t.cost > 0) parts.push(`购${t.cost}`);
  const onPlay = t.effects.filter((e) => e.trigger === 'onPlay');
  for (const e of onPlay) {
    if (e.scriptKey === 'gainLingShi') parts.push(`灵${e.value ?? 0}`);
    if (e.scriptKey === 'gainLingLi') parts.push(`攻${e.value ?? 0}`);
    if (e.scriptKey === 'gainShield') parts.push(`盾${e.value ?? 0}`);
    if (e.scriptKey === 'heal') parts.push(`疗${e.value ?? 0}`);
    if (e.scriptKey === 'draw') parts.push(`抽${e.value ?? 0}`);
    if (e.scriptKey === 'discardOpponent') parts.push(`弃敌${e.value ?? 0}`);
    if (e.scriptKey === 'scrapOneFromHand') parts.push('弃己1');
    if (e.scriptKey === 'requestScrapHand') parts.push('炼手' + (e.value ?? 1));
    if (e.scriptKey === 'requestScrapDiscard') parts.push('炼弃' + (e.value ?? 1));
    if (e.scriptKey === 'requestScrapMarket') parts.push('炼店' + (e.value ?? 1));
  }
  if (t.type === 'base') parts.push('基地');
  return parts.length ? parts.join(' ') : '-';
}

/** UI 层简洁效果文案（仅展示，不改 engine） */
function uiTextForEffect(scriptKey: string, value?: number, threshold?: number): string {
  const v = value ?? 0;
  const t = threshold ?? 0;
  const map: Record<string, string> = {
    gainLingLi: `+${v} 灵力`,
    gainLingShi: `+${v} 灵石`,
    gainShield: `+${v} 护盾`,
    heal: `+${v} 修为`,
    draw: `抽 ${v || 1}`,
    discardOpponent: `对手弃 ${v}`,
    discardOpponent1CheckCost4GainLingLi2: '对手弃 1，费用≥4 时 +2 灵力',
    scrapOneFromHand: '炼化 1 张手牌',
    requestScrapHand: `炼化手牌 ${v || 1}`,
    requestScrapDiscard: `炼化弃牌 ${v || 1}`,
    requestScrapMarket: `炼化商店 ${v || 1}`,
    gainLingLiIfLingLiGe6: `灵力≥${t || 6}：+${v} 灵力`,
    jianxiuBonusLingLi: `共鸣：+${v} 灵力`,
    jianxiuCount2BonusLingLi: `剑修≥2：+${v} 灵力`,
    setJianxiuLingLiBonus: `剑修：+${v} 灵力`,
    healIfGainedLingShiGe4: `本回合灵石≥${t || 4}：+${v} 修为`,
    gainLingShiPerOpponentDiscard: `对手每弃 1：+${v} 灵石`,
    shopCostPenaltyFirstBuy: `对手首购 +${v} 费用`,
    reflectDamage: `摧毁反伤 ${v}`,
    damageSelf: `对己 ${v} 伤害`,
    gainLingLiIfGainedShieldGt0: `本回合获盾则 +${v} 灵力`,
  };
  return map[scriptKey] ?? scriptKey;
}

/** 联动/共鸣效果 scriptKey 白名单（UI 侧） */
const COMBO_KEYS = new Set([
  'jianxiuBonusLingLi',
  'jianxiuCount2BonusLingLi',
  'setJianxiuLingLiBonus',
]);
type FactionKey = 'jianxiu' | 'danxiu' | 'moxiu' | 'tixiu';
const COMBO_META: Record<string, { faction: FactionKey; label: string }> = {
  jianxiuBonusLingLi: { faction: 'jianxiu', label: '共鸣' },
  jianxiuCount2BonusLingLi: { faction: 'jianxiu', label: '共鸣' },
  setJianxiuLingLiBonus: { faction: 'jianxiu', label: '共鸣' },
};

const TRIGGER_PREFIX: Record<string, string> = {
  onPlay: '打出：',
  onTurnStart: '回合开始：',
  passive: '被动：',
  onAlly: '共鸣：',
};

function getEffectLines(effects: CardInstance['template']['effects']): Array<{ trigger: string; scriptKey: string; value?: number; threshold?: number }> {
  return (effects ?? []).map((e) => ({
    trigger: e.trigger,
    scriptKey: e.scriptKey,
    value: e.value,
    threshold: e.threshold,
  }));
}
function getCardResourceSummary(t: CardInstance['template']): { lingLi: number; lingShi: number; shield: number } {
  let lingLi = 0, lingShi = 0, shield = 0;
  for (const e of t.effects) {
    if (e.scriptKey === 'gainLingLi') lingLi += e.value ?? 0;
    if (e.scriptKey === 'gainLingShi') lingShi += e.value ?? 0;
    if (e.scriptKey === 'gainShield') shield += e.value ?? 0;
  }
  return { lingLi, lingShi, shield };
}

const FACTION_ICONS: Record<string, string> = {
  jianxiu: '剑',
  danxiu: '丹',
  moxiu: '魔',
  tixiu: '体',
  neutral: '中',
};
const TYPE_LABELS: Record<string, string> = {
  skill: '功法',
  base: '洞府',
};

/** 阵法名称（playedFactionCount >= 2 时在 Combo 面板显示） */
const ARRAY_NAMES: Record<string, string> = {
  jianxiu: '剑阵',
  danxiu: '丹阵',
  moxiu: '魔阵',
  tixiu: '体阵',
};

/** 上一帧当前玩家各流派打出数，用于检测“刚激活”以触发震动+符文闪现 */
let lastPlayedFactionCount: Partial<Record<string, number>> = {};

const EFFECT_KEYWORDS = ['灵力', '护盾', '抽牌', '灵石', '修为', '炼化'];
function effectLineWithKeywords(line: string): string {
  let s = escapeHtml(line);
  for (const kw of EFFECT_KEYWORDS) {
    s = s.replace(new RegExp(escapeRegex(kw), 'g'), `<span class="game-card__kw">${kw}</span>`);
  }
  return s;
}
function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** 阵法激活时传给卡牌的 UI 状态（仅视觉，无规则逻辑） */
export type CardArrayState = {
  arrayActive: boolean;
  arrayTrigger: boolean;
};

export type CardVariant = 'normal' | 'baseLandscape';

/**
 * 战斗符箓风卡牌组件：仅读取 cardInstance（及可选 state），不修改 game.state，无规则逻辑。
 * variant 'baseLandscape'：仅基地区使用，横板卡 260×92，左费用/流派、中名称/标签/摘要、右耐久。
 */
export function renderCard(
  cardInstance: CardInstance,
  _state?: GameState,
  arrayState?: CardArrayState,
  variant: CardVariant = 'normal'
): HTMLElement {
  const t = cardInstance.template ?? ({} as CardInstance['template']);
  const faction = t.faction ?? 'neutral';
  const isBase = t.type === 'base';
  const isOutpost = t.baseKind === 'outpost';

  if (variant === 'baseLandscape') {
    const effectItems = getEffectLines(t.effects ?? []);
    const descParts = effectItems
      .filter((e) => e.trigger === 'onTurnStart' || e.trigger === 'passive')
      .map((e) => (TRIGGER_PREFIX[e.trigger] ?? '') + uiTextForEffect(e.scriptKey, e.value, e.threshold));
    const descText = descParts.length ? descParts.join(' / ') : '—';
    const shield = cardInstance.currentShield ?? 0;
    const card = div({
      className: [
        'game-card',
        'base-land',
        'game-card--base',
        `game-card--${faction}`,
        isOutpost ? 'game-card--outpost' : '',
        arrayState?.arrayActive ? 'game-card--array-active' : '',
        arrayState?.arrayTrigger ? 'game-card--array-trigger' : '',
      ].filter(Boolean).join(' '),
    });
    const blLeft = div({ className: 'bl-left' });
    const costCircle = div({ className: 'cost-circle' });
    costCircle.textContent = String(t.cost ?? 0);
    const factionBadge = div({ className: 'faction-badge' });
    factionBadge.textContent = FACTION_ICONS[faction] ?? '中';
    blLeft.append(costCircle, factionBadge);
    const blMid = div({ className: 'bl-mid' });
    const nameEl = div({ className: 'name' });
    nameEl.textContent = t.name ?? '未知卡牌';
    const tags = div({ className: 'tags' });
    if (isOutpost) {
      const tagOutpost = span({ className: 'tag tag-outpost' });
      tagOutpost.textContent = '护阵';
      tags.appendChild(tagOutpost);
    } else {
      const tagBase = span({ className: 'tag' });
      tagBase.textContent = '洞府';
      tags.appendChild(tagBase);
    }
    const desc = div({ className: 'desc' });
    desc.textContent = descText;
    blMid.append(nameEl, tags, desc);
    const blRight = div({ className: 'bl-right' });
    const shieldNum = div({ className: 'shield-num' });
    shieldNum.textContent = `🛡 ${shield}`;
    blRight.appendChild(shieldNum);
    card.append(blLeft, blMid, blRight);
    return card;
  }

  const typeLabel = TYPE_LABELS[t.type ?? 'skill'] ?? '功法';
  const effectItems = getEffectLines(t.effects ?? []);
  const res = getCardResourceSummary(t);

  const card = div({
    className: [
      'game-card',
      `game-card--${faction}`,
      isBase ? 'game-card--base' : '',
      isOutpost ? 'game-card--outpost' : '',
      arrayState?.arrayActive ? 'game-card--array-active' : '',
      arrayState?.arrayTrigger ? 'game-card--array-trigger' : '',
    ].filter(Boolean).join(' '),
  });

  const costEl = div({ className: 'game-card__cost' });
  costEl.textContent = String(t.cost ?? 0);

  const factionEl = div({ className: 'game-card__faction-icon' });
  factionEl.textContent = FACTION_ICONS[faction] ?? '中';

  const nameEl = div({ className: 'game-card__name' });
  nameEl.textContent = t.name ?? '未知卡牌';

  const typeTag = div({ className: 'game-card__type-tag' });
  typeTag.textContent = typeLabel;
  const middle = div({ className: 'game-card__middle' });
  middle.append(nameEl, typeTag);
  if (isBase && isOutpost) {
    const outpostTag = div({ className: 'game-card__outpost-tag' });
    outpostTag.textContent = '护阵';
    middle.appendChild(outpostTag);
  }

  const effectBlock = div({ className: 'game-card__effects' });
  if (effectItems.length) {
    effectItems.forEach((e) => {
      const lineEl = div({
        className: 'game-card__effect-line' + (e.trigger === 'onAlly' ? ' game-card__effect-line--ally' : ''),
      });
      const text = uiTextForEffect(e.scriptKey, e.value, e.threshold);
      const isCombo = COMBO_KEYS.has(e.scriptKey);
      const meta = COMBO_META[e.scriptKey];
      if (e.trigger === 'onAlly') {
        const rune = span({ className: `game-card__ally-rune game-card__ally-rune--${faction}` });
        rune.setAttribute('title', '同派系第2张起触发');
        lineEl.appendChild(rune);
      }
      if (isCombo && meta) {
        const badge = span({ className: `game-card__combo-badge badge-${meta.faction.replace('xiu', '')}` });
        badge.textContent = FACTION_ICONS[meta.faction] ?? meta.faction[0];
        badge.setAttribute('title', meta.label);
        lineEl.appendChild(badge);
      }
      const prefix = TRIGGER_PREFIX[e.trigger];
      if (prefix) {
        const prefixSpan = span({ className: 'game-card__effect-prefix' });
        prefixSpan.textContent = prefix;
        lineEl.appendChild(prefixSpan);
      }
      const textSpan = span({ className: 'game-card__effect-text' });
      textSpan.innerHTML = effectLineWithKeywords(text);
      lineEl.appendChild(textSpan);
      effectBlock.appendChild(lineEl);
    });
  } else {
    const lineEl = div({ className: 'game-card__effect-line' });
    lineEl.textContent = '—';
    effectBlock.appendChild(lineEl);
  }

  const bottom = div({ className: 'game-card__bottom' });
  if (res.lingLi > 0 || res.lingShi > 0 || res.shield > 0) {
    if (res.lingLi > 0) {
      const item = div({ className: 'game-card__res game-card__res--ling-li' });
      item.innerHTML = `<span class="game-card__res-icon">灵</span><span class="game-card__res-num">${res.lingLi}</span>`;
      bottom.appendChild(item);
    }
    if (res.lingShi > 0) {
      const item = div({ className: 'game-card__res game-card__res--ling-shi' });
      item.innerHTML = `<span class="game-card__res-icon">石</span><span class="game-card__res-num">${res.lingShi}</span>`;
      bottom.appendChild(item);
    }
    if (res.shield > 0) {
      const item = div({ className: 'game-card__res game-card__res--shield' });
      item.innerHTML = `<span class="game-card__res-icon">盾</span><span class="game-card__res-num">${res.shield}</span>`;
      bottom.appendChild(item);
    }
  }
  if (isBase && cardInstance.currentShield != null) {
    const shieldEl = div({ className: 'game-card__durability' });
    shieldEl.textContent = String(cardInstance.currentShield);
    bottom.appendChild(shieldEl);
  }

  const topRow = div({ className: 'game-card__top' });
  topRow.append(costEl, factionEl);
  card.append(topRow, middle, effectBlock);
  if (bottom.childNodes.length > 0) card.appendChild(bottom);
  return card;
}

function getOpponentIndex(i: 0 | 1): 0 | 1 {
  return i === 0 ? 1 : 0;
}

/**
 * EffectPanel：符阵连击风，仅 phase="resolving" 时显示。
 * 边框用当前执行卡流派色，当前效果高亮；queue>1 显示『连击 xN』，否则显示『符阵收束』。
 */
function renderEffectPanel(gameState: GameState): HTMLDivElement | null {
  if (gameState.phase !== 'resolving') return null;
  const queue = gameState.effectQueue;
  const current = queue[0];
  const faction = current?.cardInstance?.template?.faction ?? 'neutral';
  const panel = div({ className: `effect-panel effect-panel--${faction}` });
  const title = div({ className: 'effect-panel__title' });
  title.textContent = '效果结算';
  panel.appendChild(title);
  if (current) {
    const cardName = current.cardInstance?.template.name ?? '—';
    const scriptKey = current.scriptKey;
    const valuePart = current.value != null ? ` ${current.value}` : '';
    const isAlly = current.trigger === 'onAlly';
    const currentRow = div({
      className: 'effect-panel__current effect-panel__current--highlight' + (isAlly ? ' effect-panel__current--ally' : ''),
    });
    const allyLabel = isAlly ? '<span class="effect-panel__ally-float">⚡共鸣</span>' : '';
    currentRow.innerHTML = `${allyLabel}<span class="effect-panel__source">【${escapeHtml(cardName)}】</span> <span class="effect-panel__script">${escapeHtml(scriptKey)}${valuePart}</span>`;
    panel.appendChild(currentRow);
  }
  const comboLabel = div({ className: 'effect-panel__combo' });
  comboLabel.textContent = queue.length > 1 ? `『连击 x${queue.length}』` : '『符阵收束』';
  panel.appendChild(comboLabel);
  const remainingRow = div({ className: 'effect-panel__remaining' });
  remainingRow.textContent = `剩余 ${queue.length} 个`;
  panel.appendChild(remainingRow);
  return panel;
}

const DECK_VIEWER_TITLES: Record<'deck' | 'discard' | 'trash', string> = {
  deck: '牌库',
  discard: '弃牌堆',
  trash: '炼化堆',
};

/**
 * 仅读取 state，根据 deckViewerState 渲染牌堆查看弹窗。
 * 若 deckViewerState.open === false 不渲染（返回 null）；否则返回遮罩+面板 DOM。
 * getArrayState 可选，用于阵法激活时卡牌高亮。
 */
export function renderDeckViewer(
  state: GameState,
  deckViewerState: DeckViewerState,
  getArrayState?: (faction: string) => CardArrayState | undefined
): HTMLDivElement | null {
  if (!deckViewerState.open) return null;

  const cur = state.currentPlayerIndex;
  const player = state.players[cur]!;
  const mode = deckViewerState.mode;
  const cards: CardInstance[] =
    mode === 'trash' ? state.trash : player[mode];

  const title = DECK_VIEWER_TITLES[mode];
  let listContent: Node | string;

  if (cards.length === 0) {
    listContent = '空';
  } else {
    const fragment = document.createDocumentFragment();
    for (const card of cards) {
      const cell = div({ className: 'deck-viewer-card-wrap' });
      cell.appendChild(renderCard(card, state, getArrayState?.(card.template.faction)));
      fragment.appendChild(cell);
    }
    listContent = fragment;
  }

  return buildDeckViewer({ title, listContent });
}

/**
 * PhaseBar：纯渲染，根据 phase 显示阶段提示条（交接 / 出牌 / 效果结算中）
 */
function renderPhaseBar(phase: GameState['phase']): HTMLDivElement {
  const labels: Record<GameState['phase'], string> = {
    handoff: '交接阶段',
    main: '出牌阶段',
    resolving: '效果结算中',
  };
  const bar = div({
    className: `phase-bar phase-bar--${phase}`,
  });
  bar.textContent = labels[phase];
  return bar;
}

/** 当前玩家本回合打出最多的流派（用于攻击伤害数字流派主色） */
function getDominantFaction(state: GameState): string {
  const p = state.players[state.currentPlayerIndex]!;
  const counts = p.turnFlags?.playedFactionCount ?? {};
  const factions = ['jianxiu', 'danxiu', 'moxiu', 'tixiu'] as const;
  let max = 0;
  let out: string = 'neutral';
  for (const f of factions) {
    const n = counts[f] ?? 0;
    if (n > max) {
      max = n;
      out = f;
    }
  }
  return out;
}

/**
 * 纯渲染：根据 gameState 生成 DOM，不绑定事件。
 * 若传入 deckViewerState 且 open 为 true，会在根节点上追加 DeckViewer 弹窗。
 * 若传入 attackFeedback，根节点设 data-attack-faction、目标区域加 burst、击毁基地时追加消散 overlay。
 * 若传入 layoutState，用于 MENU 下拉展开与 Debug 面板显隐。
 */
export type LayoutState = { menuOpen: boolean; debugOn: boolean };

export function render(
  gameState: GameState,
  deckViewerState?: DeckViewerState,
  attackFeedback?: AttackFeedback | null,
  layoutState?: LayoutState
): HTMLDivElement {
  const layout = layoutState ?? { menuOpen: false, debugOn: false };
  const cur = gameState.currentPlayerIndex;
  const p = gameState.players[cur]!;
  const opp = gameState.players[getOpponentIndex(cur)]!;
  const counts = p.turnFlags?.playedFactionCount ?? {};
  const activeFactions = new Set<string>(
    (['jianxiu', 'danxiu', 'moxiu', 'tixiu'] as const).filter((f) => (counts[f] ?? 0) >= 2)
  );
  const justActivated = new Set<string>(
    [...activeFactions].filter((f) => (lastPlayedFactionCount[f] ?? 0) < 2)
  );
  const getArrayState = (faction: string): CardArrayState | undefined =>
    activeFactions.has(faction)
      ? { arrayActive: true, arrayTrigger: justActivated.has(faction) }
      : undefined;
  const enemyOutposts = opp.inPlayBases.filter(
    (b) => b.template.baseKind === 'outpost'
  );
  const pending = gameState.pending;
  const isResolving = gameState.phase === 'resolving';

  // ——— 对手区：Star Realms 风格，直接点击目标攻击（atk = 灵力） ———
  const atk = p.resources.lingLi ?? 0;
  const canAttackAny = atk > 0 && gameState.phase === 'main' && !pending;
  const canAttackPlayer = canAttackAny && enemyOutposts.length === 0;
  const canAttackBase = (base: CardInstance) =>
    canAttackAny && (enemyOutposts.length === 0 || base.template.baseKind === 'outpost');
  const oppIndex = getOpponentIndex(cur);
  const isAttackBurstPlayer = attackFeedback?.target?.kind === 'player';
  const burstBaseId = attackFeedback?.target?.kind === 'base' ? attackFeedback.target.instanceId : null;
  
  // 护阵/基地胶囊（在 HUD 内）
  const enemyBasesPills = div({ className: 'enemy-hud__bases' });
  opp.inPlayBases.forEach((base) => {
    const attackable = canAttackBase(base);
    const isBurst = burstBaseId === base.instanceId;
    const shield = base.currentShield ?? 0;
    const damage = attackable ? Math.min(atk, shield) : 0;
    const remain = attackable ? atk - damage : 0;
    const kindLabel = base.template.baseKind === 'outpost' ? '护阵' : '洞府';
    // 缩短名称：取前2-3个字
    const shortName = base.template.name.length > 3 
      ? base.template.name.slice(0, 3) 
      : base.template.name;
    const b = btn(`${kindLabel}·${shortName} ${shield}`, {
      className:
        'enemy-hud__base-pill attack-target-btn' +
        (attackable ? ' attackable attack-target--highlight' : ' attack-disabled') +
        (isBurst ? ' attack-target--burst' : ''),
      'data-action': attackable ? 'attackTarget' : undefined,
      'data-target-kind': attackable ? 'base' : undefined,
      'data-instance-id': base.instanceId,
      title: attackable ? `将造成 ${damage} 伤害（剩余灵力 ${remain}）` : atk <= 0 ? '灵力不足' : '需先破护阵',
    });
    if (!attackable) b.disabled = true;
    enemyBasesPills.appendChild(b);
  });
  
  const enemyHud = div({
    className: 'enemy-hud float-anchor float-anchor--player-' + oppIndex + (isAttackBurstPlayer ? ' attack-target--burst' : '') + (canAttackPlayer ? ' attackable' : atk > 0 && enemyOutposts.length > 0 ? ' attack-disabled' : ''),
    'data-player-index': String(oppIndex),
    'data-action': canAttackPlayer ? 'attackTarget' : atk > 0 && enemyOutposts.length > 0 ? 'attackDisabledPlayer' : undefined,
    'data-target-kind': canAttackPlayer ? 'player' : undefined,
    title: canAttackPlayer
      ? `将造成 ${Math.min(atk, (opp.resources.shield ?? 0) + opp.hp)} 伤害（剩余灵力 ${atk - Math.min(atk, (opp.resources.shield ?? 0) + opp.hp)}）`
      : atk > 0 && enemyOutposts.length > 0
        ? '需先破护阵'
        : atk <= 0
          ? '灵力不足'
          : undefined,
  });
  const oppShield = opp.resources.shield ?? 0;
  const enemyHudRow = div({ className: 'enemy-hud__row' });
  if (opp.inPlayBases.length > 0) {
    enemyHudRow.appendChild(enemyBasesPills);
  }
  const hpShield = div({ className: 'enemy-hud__hpShield' });
  const hpSpan = span({ className: 'hp-shield__hp', 'aria-label': '修为' });
  hpSpan.textContent = `❤️ ${opp.hp}`;
  const shieldSpan = span({ className: 'hp-shield__shield', 'aria-label': '护盾' });
  shieldSpan.textContent = `🛡 ${oppShield}`;
  hpShield.appendChild(hpSpan);
  hpShield.appendChild(shieldSpan);
  enemyHudRow.appendChild(hpShield);
  const enemyHint = div({ className: 'enemy-hint', 'aria-live': 'polite' });
  enemyHud.appendChild(enemyHudRow);
  enemyHud.appendChild(enemyHint);
  // ——— 菜单按钮（保留用于调试等）———
  const menuBtn = btn('MENU', { className: 'menu-btn', 'data-action': 'toggleMenu' });
  const menuDropdown = div({ className: 'menu-dropdown' + (layout.menuOpen ? ' is-open' : '') });
  const megaBurstItem = btn('Mega 爆发测试', {
    className: 'menu-item',
    'data-action': 'loadPreset',
    'data-preset': 'megaBurst',
    title: '加载超级爆发测试预设',
  });
  const debugToggleItem = btn(layout.debugOn ? 'Debug 关' : 'Debug 开', {
    className: 'menu-item',
    'data-action': 'toggleDebug',
  });
  const scrapHandItem = btn('Scrap Hand 测试', {
    className: 'menu-item',
    'data-action': 'setupScrapScenario',
    'data-scrap-kind': 'hand',
    title: '重置为确定性状态并进入炼化手牌选择',
  });
  const scrapDiscardItem = btn('Scrap Discard 测试', {
    className: 'menu-item',
    'data-action': 'setupScrapScenario',
    'data-scrap-kind': 'discard',
    title: '重置为确定性状态并进入炼化弃牌选择',
  });
  const scrapMarketItem = btn('Scrap Market 测试', {
    className: 'menu-item',
    'data-action': 'setupScrapScenario',
    'data-scrap-kind': 'market',
    title: '重置为确定性状态并进入炼化商店选择',
  });
  menuDropdown.appendChild(megaBurstItem);
  menuDropdown.appendChild(debugToggleItem);
  menuDropdown.appendChild(scrapHandItem);
  menuDropdown.appendChild(scrapDiscardItem);
  menuDropdown.appendChild(scrapMarketItem);

  const isScrapMarketPending = pending?.kind === 'scrapMarket';
  const allowedShopIndices = isScrapMarketPending && pending ? pending.allowedShopIndices : [];
  // ——— 商店卡带 ———
  const shopCards = div({ className: 'shop-cards' });
  const lingShi = p.resources.lingShi ?? 0;
  gameState.shopRow.forEach((slot, i) => {
    const scrapAllowed = isScrapMarketPending && allowedShopIndices.includes(i);
    const b = btn('', {
      className:
        'card-btn card-btn--with-card' +
        (scrapAllowed ? ' card-btn--selectable' : '') +
        (isScrapMarketPending && !scrapAllowed && slot ? ' card-btn--dimmed' : ''),
      'data-action': scrapAllowed ? 'confirmPending' : 'buyCard',
      'data-shop-index': String(i),
    });
    if (slot) {
      if (scrapAllowed) {
        b.title = '点击炼化此牌（从牌池补新牌）';
      } else {
        const cost = slot.template.cost;
        if (lingShi >= cost) b.title = '点击购买';
        else b.title = `费用 ${cost}，当前灵石 ${lingShi}，还差 ${cost - lingShi}`;
      }
      b.appendChild(renderCard(slot, gameState, getArrayState(slot.template.faction)));
      if (isResolving && !scrapAllowed) b.disabled = true;
    } else {
      b.classList.add('card-btn--empty');
      b.textContent = '(空)';
      b.disabled = true;
    }
    shopCards.appendChild(b);
  });

  // ——— 灵石碎片：商店第 6 张固定卡，常驻可买（无限），与商店卡同框同亮度 ———
  const fragmentCost = PREVIEW_LIMITED_LING_SHI_FRAGMENT.template.cost;
  const canBuyFragment = (p.resources.lingShi ?? 0) >= fragmentCost;
  const fragmentBtn = btn('', {
    className:
      'card-btn card-btn--with-card card-btn--limited limited-card' +
      (!canBuyFragment ? ' card-btn--cant-afford' : ''),
    'data-action': canBuyFragment ? 'buyLimited' : undefined,
    'data-template-id': 'ling_shi_fragment',
    title: !canBuyFragment ? '灵石不足' : '点击购买',
  });
  if (!canBuyFragment) fragmentBtn.disabled = true;
  fragmentBtn.appendChild(renderCard(PREVIEW_LIMITED_LING_SHI_FRAGMENT, gameState));
  shopCards.appendChild(fragmentBtn);

  // ——— 结算队列：仅在有队列时渲染，不占空高度 ———
  let queueOverlay: HTMLDivElement | null = null;
  if (gameState.effectQueue.length > 0) {
    queueOverlay = div({ className: 'queue-overlay' });
    const queueTitle = div({ className: 'section-title' });
    queueTitle.textContent = '结算队列';
    const queueList = div({ className: 'queue-list' });
    gameState.effectQueue.slice(0, 12).forEach((job, idx) => {
      const row = div({ className: 'queue-item' });
      row.textContent = `${idx + 1}. ${job.scriptKey}${job.value != null ? ` ${job.value}` : ''}`;
      queueList.appendChild(row);
    });
    queueOverlay.append(queueTitle, queueList);
  }

  // ——— 手牌选择状态检查 ———
  const isSelectCardPending =
    (pending?.kind === 'selectCardFromHand' ||
      pending?.kind === 'selectCardFromHandToScrap' ||
      pending?.kind === 'scrapHand') &&
    pending.playerIndex === cur;

  // ——— Star Realms 战场布局重构 ———
  const battlefield = div({ className: 'battlefield' });
  
  // ——— 1. 对手区域 (220px) ———
  const opponentZone = div({ className: 'opponent-zone' });
  
  // 对手 HUD + 基地横条（vertical stack）
  const opponentHud = div({ className: 'opponent-hud' });
  const opponentAvatar = div({ className: 'opponent-avatar' });
  opponentAvatar.textContent = '👤';
  const opponentHp = div({ className: 'opponent-hp' });
  opponentHp.textContent = `❤️ ${opp.hp}`;
  const opponentShield = div({ className: 'opponent-shield' });
  opponentShield.textContent = `🛡 ${oppShield}`;
  opponentHud.append(opponentAvatar, opponentHp, opponentShield);
  
  // 对手基地横条
  const opponentBasesRow = div({ className: 'opponent-bases-row' });
  if (opp.inPlayBases.length > 0) {
    opp.inPlayBases.forEach((base) => {
      const attackable = canAttackBase(base);
      const isBurst = burstBaseId === base.instanceId;
      const shield = base.currentShield ?? 0;
      const b = btn('', {
        className:
          'card-btn card-btn--with-card' +
          (attackable ? ' attackable attack-target--highlight' : ' attack-disabled') +
          (isBurst ? ' attack-target--burst' : ''),
        'data-action': attackable ? 'attackTarget' : undefined,
        'data-target-kind': attackable ? 'base' : undefined,
        'data-instance-id': base.instanceId,
      });
      if (!attackable) b.disabled = true;
      b.appendChild(renderCard(base, gameState, getArrayState(base.template.faction), 'baseLandscape'));
      opponentBasesRow.appendChild(b);
    });
  }
  
  opponentZone.append(opponentHud, opponentBasesRow);
  
  // ——— 2. 商店区域 (260px) ———
  const marketZone = div({ className: 'market-zone' });
  const marketRowTitle = div({ className: 'market-row-title' });
  marketRowTitle.textContent = isScrapMarketPending
    ? '请选择1张商店牌炼化（点击选择）'
    : '商店（点击购买）';
  const marketRowCards = div({ className: 'market-row-cards' });
  marketRowCards.appendChild(shopCards);
  marketZone.append(marketRowTitle, marketRowCards);
  
  // ——— 3. 玩家区域 (420px) ———
  const playerZone = div({ className: 'player-zone' });
  
  // 玩家基地横条
  const playerBasesRow = div({ className: 'player-bases-row' });
  if (p.inPlayBases.length > 0) {
    p.inPlayBases.forEach((base) => {
      const b = btn('', {
        className: 'card-btn card-btn--with-card',
      });
      b.appendChild(renderCard(base, gameState, getArrayState(base.template.faction), 'baseLandscape'));
      playerBasesRow.appendChild(b);
    });
  }
  
  // 玩家手牌扇形
  const playerHandFan = div({ className: 'player-hand-fan' });
  const handCount = p.hand.length;
  playerHandFan.style.setProperty('--hand-total', String(handCount));
  p.hand.forEach((c, index) => {
    const allowed =
      isSelectCardPending &&
      pending &&
      'allowedInstanceIds' in pending &&
      pending.allowedInstanceIds.includes(c.instanceId);
    const action = allowed ? 'confirmPending' : 'playCard';
    const b = btn('', {
      className:
        'card-btn card-btn--with-card hand-card' +
        (allowed ? ' card-btn--selectable' : '') +
        (isSelectCardPending && !allowed ? ' card-btn--dimmed' : ''),
      'data-action': action,
      'data-instance-id': c.instanceId,
    });
    b.style.setProperty('--hand-index', String(index));
    if (allowed) b.disabled = false;
    else if (isResolving) b.disabled = true;
    b.appendChild(renderCard(c, gameState, getArrayState(c.template.faction)));
    playerHandFan.appendChild(b);
  });
  
  playerZone.append(playerBasesRow, playerHandFan);
  
  // ——— 4. 悬浮按钮 ———
  const floatingActions = div({ className: 'floating-actions' });
  const playAllBtn = btn('PLAY ALL', {
    className: 'btn-playall',
    'data-action': 'playAll',
  });
  if (gameState.phase !== 'main' || gameState.pending) playAllBtn.disabled = true;
  const endTurnBtn = btn('END TURN', {
    className: 'btn-endturn',
    'data-action': 'endTurn',
  });
  if (gameState.phase === 'handoff' || isResolving) endTurnBtn.disabled = true;
  floatingActions.append(playAllBtn, endTurnBtn);
  
  battlefield.append(opponentZone, marketZone, playerZone, floatingActions);
  
  // ——— 保留原有功能：结算队列、效果面板、调试面板等 ———
  const effectPanel = renderEffectPanel(gameState);
  const gameContent = div({
    className: 'game-root' + (gameState.phase === 'handoff' ? ' game-content--blocked' : ''),
  });
  if (effectPanel) gameContent.appendChild(effectPanel);
  if (queueOverlay) gameContent.appendChild(queueOverlay);
  
  gameContent.appendChild(battlefield);
  
  // 菜单按钮（悬浮在左上角）
  const menuContainer = div({ className: 'menu-container' });
  menuContainer.appendChild(menuBtn);
  menuContainer.appendChild(menuDropdown);
  gameContent.appendChild(menuContainer);
  
  // 保留调试面板
  const pendingSummary = gameState.pending
    ? gameState.pending.kind === 'selectCardFromHand'
      ? `selectCardFromHand(${gameState.pending.reason})`
      : String(gameState.pending.kind)
    : '-';
  const debugPanel = div({
    className: 'debug-panel' + (layout.debugOn ? '' : ' debug-panel--hidden'),
  });
  debugPanel.innerHTML = `
    <span>phase: <strong>${gameState.phase}</strong></span>
    <span>queue: ${gameState.effectQueue.length}</span>
    <span>pending: ${pendingSummary}</span>
  `;
  gameContent.appendChild(debugPanel);

  lastPlayedFactionCount = { ...counts };

  const root = div({
    className: 'game-wrapper' + (canAttackAny ? ' attack-mode' : ''),
  });
  root.appendChild(gameContent);

  if (attackFeedback) {
    root.dataset.attackFaction = getDominantFaction(gameState);
    if (attackFeedback.destroyedBases.length > 0) {
      const destroyOverlay = div({ className: 'attack-destroyed-overlay' });
      attackFeedback.destroyedBases.forEach((base) => {
        const wrap = div({ className: 'attack-destroyed-card-wrap' });
        wrap.appendChild(renderCard(base, gameState));
        const label = div({ className: 'attack-destroyed-label' });
        label.textContent = '『护阵破碎』';
        wrap.appendChild(label);
        destroyOverlay.appendChild(wrap);
      });
      root.appendChild(destroyOverlay);
    }
  }

  if (gameState.phase === 'handoff') {
    const names = ['玩家一', '玩家二'];
    const curName = names[gameState.currentPlayerIndex]!;
    const showPassHint = gameState.turnNumber > 0;
    const overlay = div({ className: 'handoff-overlay' });
    overlay.innerHTML = `
      <div class="handoff-content">
        <p class="handoff-text">轮到 <strong>${curName}</strong>，请准备好后点击【开始回合】</p>
        ${showPassHint ? '<p class="handoff-hint">请将设备交给对方。</p>' : ''}
        <button type="button" class="handoff-btn primary" data-action="confirmHandoff">开始回合</button>
      </div>
    `;
    root.appendChild(overlay);
  }

  if (deckViewerState?.open) {
    const viewer = renderDeckViewer(gameState, deckViewerState, getArrayState);
    if (viewer) root.appendChild(viewer);
  }

  return root;
}

function escapeHtml(s: string): string {
  const div = document.createElement('div');
  div.textContent = s;
  return div.innerHTML;
}
