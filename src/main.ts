import { Game } from './engine/game';
import { render } from './ui/render';
import { bindEvents, type CampaignBindOptions } from './ui/events';
import { smokeScrapTest } from './engine/smokeScrapTest';
import {
  CAMPAIGN_LEVELS,
  loadCampaignFromStorage,
  initCampaignState,
} from './meta/campaign';
import { runOneCampaignAiStep } from './meta/campaignAi';
import { showRewardPanel } from './ui/rewardPanel';
import { div, btn } from './ui/dom';

const AI_STEP_DELAY_MS = 500;

function runSmokeScrapIfRequested(): boolean {
  if (typeof window === 'undefined') return false;
  if (new URLSearchParams(window.location.search).get('smokeScrap') !== '1') return false;
  const ok = smokeScrapTest();
  console.log(ok ? '[smokeScrapTest] PASS' : '[smokeScrapTest] FAIL');
  return true;
}

function showMenu(app: HTMLElement): void {
  app.innerHTML = '';
  const wrap = div({ className: 'main-menu' });
  const title = div({ className: 'main-menu__title' });
  title.textContent = '灵域争锋';
  wrap.appendChild(title);
  const sub = div({ className: 'main-menu__subtitle' });
  sub.textContent = '单机 · 闯关 / 自定义对战';
  wrap.appendChild(sub);
  const btns = div({ className: 'main-menu__buttons' });
  const campaignBtn = btn('闯关', { className: 'main-menu__btn' });
  campaignBtn.addEventListener('click', () => {
    const state = loadCampaignFromStorage() ?? initCampaignState();
    mountCampaignGame(app, state);
  });
  const customBtn = btn('自定义对战', { className: 'main-menu__btn' });
  customBtn.addEventListener('click', () => mountCustomGame(app));
  btns.appendChild(campaignBtn);
  btns.appendChild(customBtn);
  wrap.appendChild(btns);
  app.appendChild(wrap);
}

function mountCustomGame(app: HTMLElement): void {
  app.innerHTML = '';
  const game = new Game();
  const renderRoot = document.createElement('div');
  renderRoot.id = 'game-root';
  app.appendChild(renderRoot);
  renderRoot.appendChild(render(game.getState()));
  bindEvents(app, game, renderRoot);
}

function mountCampaignGame(app: HTMLElement, campaignState: { level: number; playerDeck: string[]; playerMaxHp: number }): void {
  if (campaignState.level > 5) {
    app.innerHTML = '';
    const wrap = div({ className: 'main-menu' });
    const title = div({ className: 'main-menu__title' });
    title.textContent = '通关！';
    wrap.appendChild(title);
    const back = btn('返回主菜单', { className: 'main-menu__btn' });
    back.addEventListener('click', () => showMenu(app));
    wrap.appendChild(back);
    app.appendChild(wrap);
    return;
  }

  app.innerHTML = '';
  const levelConfig = CAMPAIGN_LEVELS[campaignState.level - 1];
  const game = new Game();
  game.loadCampaignLevel(
    {
      enemyDeck: levelConfig.startingDeckPreset,
      enemyHp: levelConfig.hp,
    },
    campaignState.playerDeck,
    campaignState.playerMaxHp
  );

  const renderRoot = document.createElement('div');
  renderRoot.id = 'game-root';
  app.appendChild(renderRoot);
  renderRoot.appendChild(render(game.getState()));

  let aiRunning = false;
  const scheduleAi: CampaignBindOptions['scheduleAi'] = (game, rerender) => {
    if (aiRunning) return;
    aiRunning = true;
    const step = (): void => {
      runOneCampaignAiStep(game);
      rerender();
      const s = game.getState();
      if (s.currentPlayerIndex === 1 && (s.players[1]?.hp ?? 0) > 0) {
        setTimeout(step, AI_STEP_DELAY_MS);
      } else {
        aiRunning = false;
      }
    };
    setTimeout(step, AI_STEP_DELAY_MS);
  };

  const campaignOptions: CampaignBindOptions = {
    campaignMode: true,
    onVictory: () => {
      showRewardPanel(campaignState, app, campaignState.playerDeck).then((nextState) => {
        if (nextState.level > 5) {
          mountCampaignGame(app, nextState);
        } else {
          mountCampaignGame(app, nextState);
        }
      });
    },
    scheduleAi,
  };

  bindEvents(app, game, renderRoot, campaignOptions);
}

function mount(): void {
  const app = document.getElementById('app');
  if (!app) {
    document.body.textContent = '#app not found';
    return;
  }
  try {
    showMenu(app);
  } catch (err) {
    app.innerHTML = '';
    const msg = err instanceof Error ? err.message : String(err);
    const stack = err instanceof Error ? err.stack : '';
    app.appendChild(
      Object.assign(document.createElement('pre'), {
        textContent: `Error: ${msg}\n${stack}`,
        style: 'color:red; padding:1em; white-space:pre-wrap;',
      })
    );
  }
}

function boot(): void {
  if (runSmokeScrapIfRequested()) return;
  mount();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot);
} else {
  boot();
}
