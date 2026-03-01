/**
 * 创建 DOM 的小工具，无业务逻辑
 */

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs?: Record<string, string | undefined>,
  ...children: (Node | string)[]
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v === undefined) continue;
      if (k === 'className') node.className = v;
      else if (k === 'dataset' && typeof v === 'object') continue;
      else if (k.startsWith('data-')) node.setAttribute(k, v);
      else node.setAttribute(k, v);
    }
  }
  for (const c of children) {
    node.append(typeof c === 'string' ? document.createTextNode(c) : c);
  }
  return node as HTMLElementTagNameMap[K];
}

export function btn(
  text: string,
  attrs?: Record<string, string | undefined>
): HTMLButtonElement {
  const b = document.createElement('button');
  b.textContent = text;
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v === undefined) continue;
      if (k === 'className') b.className = v;
      else b.setAttribute(k, v);
    }
  }
  return b;
}

export function div(attrs?: Record<string, string | undefined>, ...children: (Node | string)[]): HTMLDivElement {
  return el('div', attrs, ...children);
}

export function span(attrs?: Record<string, string | undefined>, ...children: (Node | string)[]): HTMLSpanElement {
  return el('span', attrs, ...children);
}

/**
 * 构建 DeckViewer 弹窗 DOM：遮罩 + 居中面板（标题、可滚动列表）。
 * 关闭方式：点击遮罩。不渲染右上角关闭按钮。
 * 返回 overlay；listContent 会挂到列表容器内。面板点击不关闭（stopPropagation）。
 */
export function buildDeckViewer(options: {
  title: string;
  listContent: Node | string;
}): HTMLDivElement {
  const overlay = el('div', {
    className: 'deck-viewer-overlay',
    'data-action': 'closeDeckViewer',
  });
  const panel = el('div', { className: 'deck-viewer-panel' });
  panel.addEventListener('click', (e) => e.stopPropagation());

  const titleEl = el('h3', { className: 'deck-viewer-title' });
  titleEl.textContent = options.title;

  const listEl = el('div', { className: 'deck-viewer-list' });
  if (typeof options.listContent === 'string') {
    listEl.appendChild(document.createTextNode(options.listContent));
  } else {
    listEl.appendChild(options.listContent);
  }

  const scrollWrap = el('div', { className: 'deckviewer-scroll' });
  scrollWrap.appendChild(listEl);

  panel.append(titleEl, scrollWrap);
  overlay.appendChild(panel);
  return overlay;
}
