# 灵域争锋 · 修仙卡牌构筑

浏览器端单机卡牌构筑对战游戏（Star Realms like，修仙主题）MVP 骨架。

## 技术栈

- **TypeScript** + **Vite** + **原生 DOM**（无 React）
- 本地运行，规则写死在本地，无联机

## UI 风格：战斗符箓风 · 热血修仙

- **卡牌**：能量符箓形态，灵纹阵法边框，流派以符文颜色区分（剑/丹/魔/体），带轻微灵气光与能量流动动画。
- **光效**：统一为灵气感（柔和、低饱和），非霓虹/科技玻璃；战斗反馈（浮字、攻击高亮等）具有爆裂感。

## 运行说明

```bash
# 安装依赖
npm install

# 本地开发
npm run dev
```

浏览器打开终端提示的本地地址（通常 `http://localhost:5173`）即可游戏。

## 构建与预览

```bash
npm run build   # 产出到 dist/（由 Vite 打包）
npm run preview # 预览构建结果
```

## 已实现功能

**功能总结**：双人对战、回合制；商店 5 格 + 限量「灵石碎片」、己方基地横条、手牌与底栏两行；打牌/购买/直接点选敌方目标攻击（护阵优先）；效果队列与 pending（选牌炼化等）；牌堆查看、浮动数字反馈、道心共鸣日志。界面为三段式固定布局（顶 88px / 中 flex / 底 240px），无纵向滚动，商店/基地/手牌仅横向滚动。

### 基地与攻击

- **基地分类**：基地分为 **护阵（outpost）** 与 **洞府（base）**。护阵必须先全部击破，才能攻击洞府或对方修为；洞府可绕过直接打修为。卡牌模板支持 `baseKind: "outpost" | "base"`（如本命飞剑、万魂幡、镇岳金身为护阵，灵脉洞府为洞府）。
- **两步式攻击（Star Realms 式）**：有灵力时直接点击可攻击目标（敌方基地或对方修为）；可攻击目标红色高亮，点击后执行攻击并带击毁反馈。若存在护阵则仅护阵可被选为目标，点击对方修为会提示「需先破护阵」。
- **攻击目标 UI**：敌方基地槽与对手修为区域可点击选为目标；选目标阶段仅允许目标带高亮，其余禁用并提示「必须先摧毁护阵」。

### 界面布局（Star Realms 式桌面一屏）

- **整体**：三段固定布局，占满视口，**禁止纵向滚动**；仅商店/基地/手牌三条卡带支持**横向滚动**。目标分辨率 1440×900 一屏无白条。
- **顶区（88px）**：左 MENU；中 **敌方 HUD**（修为 ❤️、护盾 🛡，紧凑横条，无大空框）；右 **阶段条** — 「交接阶段 / 出牌阶段 / 效果结算中」，`resolving` 时脉冲动画。
- **中区（flex）**：承托背景 + 淡上下边界。**商店行**：标签「商店（点击购买）」+ 5 格商店卡 + **灵石碎片**限量卡（第 6 张，角标「剩余 x/10」在卡牌右上角，与商店卡同框、略拉开间距）；**基地行**：标签「基地」+ 己方基地横条（landscape 卡，护盾数字加粗显眼），空态为「暂无基地」。商店卡略小于手牌（scale 0.92）以区分层级；商店卡与手牌**底边对齐**。
- **底区（240px，grid 两行）**：**手牌行（180px）**：标签「手牌（点击打出）」+ 手牌卡带，卡底对齐、完整可见不裁切；**底栏（60px）**：己方修为/护盾、牌库/弃牌/炼化入口、灵石/灵力徽章（💰/⚔）、**PLAY ALL** / **END TURN**（无 SCRAP 按钮，炼化仅由卡牌效果触发）。
- **效果结算面板**：仅 `phase === "resolving"` 时显示，展示当前效果与队列数；结算完自动隐藏。
- **牌堆查看**：底栏牌库/弃牌/炼化入口打开 DeckViewer 弹窗，列表只读、可滚动。

### 资源与伤害反馈

- **浮动数字**：当获得灵石、灵力、护盾、治疗或受到伤害时，在对应区域（资源区或玩家修为处）出现**浮动数字**（绿色正数、红色负数），带 `opacity + translateY` 上飘动画。由 effectHandlers 与攻击逻辑内通过 `onFloatingNumber` 回调触发，不参与规则计算。

### 牌堆查看

- **入口**：当前玩家区域提供 **牌库 (N)**、**弃牌 (N)**、**炼化 (N)** 三个可点击入口，数量来自 `state.players[currentIndex].deck/discard` 与 `state.trash`。
- **DeckViewer 弹窗**：点击任一口打开弹窗 — 半透明遮罩、中央卷轴式面板（宣纸背景、墨线边框）、标题为「牌库 / 弃牌堆 / 炼化堆」，列表展示每张牌的卡名、费用、流派；可滚动。点击遮罩或右上关闭按钮关闭；打开/关闭带 scale + fade 动画。仅只读展示，无拖拽或点击卡牌行为。

### 其他

- **道心共鸣日志**：当某流派本回合打出数从 1 增至 2 时，在战斗日志中追加「⚡ {流派名} 道心共鸣激活！」（仅日志，无单独道心共鸣面板）。
- **效果队列与 pending**：打牌/购买等产生的效果进入队列依次结算；部分效果（如选牌炼化）会设置 `pending`，由玩家在 UI 上确认后继续结算。

---

## 游戏规则概要

- **双方**：玩家一 / 玩家二，轮流行动；**修为**即 HP，归零即败。
- **回合流程**：回合开始 → 重置资源与统计、抽 5 张牌、触发己方基地的「回合开始」效果 → 可多次**打牌** / **购买** / **攻击** → **结束回合**（弃掉手牌与本回合打出的非基地牌，切换玩家）。
- **打牌**：从手牌点击一张牌打出。若为**基地**则留场，每回合开始触发其「onTurnStart」效果；否则进入弃牌堆并结算「onPlay」效果（灵石、灵力、护盾、疗伤、抽牌、弃对方牌等）。
- **购买**：花费当前**灵石**从商店 5 格中购买一张牌，该牌进入己方弃牌堆，该格从牌池补新牌。**限量卡「灵石碎片」**：固定作为商店第 6 张，库存 10，售罄后显示「售罄」；购买后库存减一，不补牌。
- **攻击**：使用当前**灵力**。先点 **ATTACK** 再选目标；存在护阵时只能选护阵，否则可选洞府或对方修为；选「攻击对方修为」时对修为造成伤害（先扣护盾再扣 HP）。

## 项目结构

```
lingyuzhengfeng/
├── index.html
├── package.json
├── tsconfig.json
├── vite.config.ts
├── README.md
└── src/
    ├── main.ts           # 入口：初始化游戏并挂载 UI
    ├── data/
    │   └── cards.json    # 卡牌数据（含 baseKind 等）
    ├── engine/
    │   ├── types.ts      # Card / Player / GameState / AttackTarget / PendingAction 等类型
    │   ├── rng.ts        # 随机数
    │   ├── cards.ts      # 卡牌模板与初始/商店牌池
    │   ├── effects.ts    # 效果处理器与 EffectGame 接口（含 onFloatingNumber 回调）
    │   ├── rules.ts      # 回合与效果：startTurn, play, buy, requestAttack, attack, confirmPending, resolveEffects
    │   └── game.ts       # Game 类：状态与 API（playCard, requestAttack, confirmPending 等）
    └── ui/
        ├── dom.ts        # DOM 小工具（el, div, btn, span）
        ├── render.ts     # 纯渲染：主界面、PhaseBar、EffectPanel、DeckViewer、牌堆入口等
        ├── events.ts     # 事件绑定与浮动数字队列
        └── style.css     # 布局、PhaseBar、攻击模式、浮动数字、牌堆与 DeckViewer 样式
```

## 卡牌数据结构

- **Card 模板**：id, name, faction（剑修/丹修/魔修/体修/中立）, cost, type（skill/base）, effects[]；基地可选 `baseKind: "outpost" | "base"`（护阵/洞府）。
- **effects** 每项含 trigger：`onPlay`（打出时）、`onTurnStart`（己方回合开始，仅基地）、`passive`（被动）；以及 scriptKey、value、threshold 等。
- **Player**：hp, deck, hand, discard, inPlay, inPlayBases, resources{ lingShi, lingLi, shield }, turnFlags（本回合统计、流派打出数等）。
- **GameState**：players[2], currentPlayerIndex, shopRow(5), marketDeck, trash, log[], phase（handoff/main/resolving）, effectQueue, pending（选牌、选攻击目标等）。

战斗日志在页面底部按回合与玩家输出；浮动数字在资源/修为区域做即时反馈。
