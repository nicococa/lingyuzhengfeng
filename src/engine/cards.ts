import type { CardTemplate, CardInstance } from './types';

import cardsData from '../data/cards.json';

export interface CardRegistry {
  getTemplate(id: string): CardTemplate | undefined;
  createInstance(templateId: string): CardInstance;
  getStarterDeck(): string[];
  getMarketPool(): string[];
}

let instanceIdCounter = 0;

function nextInstanceId(templateId: string): string {
  return `inst_${++instanceIdCounter}_${templateId}`;
}

const templatesById = new Map<string, CardTemplate>();

function buildRegistry(): void {
  const list = cardsData.cards as Array<{
    id: string;
    name: string;
    faction: string;
    cost: number;
    type: string;
    effects: Array<{ trigger: string; scriptKey: string; value?: number; threshold?: number }>;
    baseKind?: 'outpost' | 'base';
  }>;
  for (const c of list) {
    const template: CardTemplate = {
      id: c.id,
      name: c.name,
      faction: c.faction as CardTemplate['faction'],
      cost: c.cost,
      type: c.type as CardTemplate['type'],
      effects: c.effects.map((e) => ({
        trigger: e.trigger as CardTemplate['effects'][0]['trigger'],
        scriptKey: e.scriptKey,
        value: e.value,
        threshold: e.threshold,
      })),
    };
    if (c.type === 'base' && c.baseKind) template.baseKind = c.baseKind;
    templatesById.set(c.id, template);
  }
}

buildRegistry();

/**
 * 加载卡牌并返回 registry（同步，基于已 import 的 JSON）
 */
export function loadCards(): CardRegistry {
  const starterDeck = cardsData.starterDeck as string[];
  const marketPool = cardsData.marketPool as string[];
  return {
    getTemplate(id: string): CardTemplate | undefined {
      return templatesById.get(id);
    },
    createInstance(templateId: string): CardInstance {
      const t = templatesById.get(templateId);
      if (!t) throw new Error(`Unknown card template: ${templateId}`);
      return {
        instanceId: nextInstanceId(t.id),
        template: t,
      };
    },
    getStarterDeck(): string[] {
      return [...starterDeck];
    },
    getMarketPool(): string[] {
      return [...marketPool];
    },
  };
}
