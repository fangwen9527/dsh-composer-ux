/**
 * 左侧「全局面板」那一组的折叠（0.27.0）。
 *
 * ## 用户要什么
 *
 * 2026-10-28：「给我的插件添加一个打开后默认折叠这个区域的功能」，并在追问里选了
 * **A + B 都要、在设置里选**：
 *   · **A｜收成一条**：那 5 个入口（插件 / 自动化任务 / 上下文洞察 / MCP连接器 / 更多）
 *     变成一行「全局面板」，点一下展开；
 *   · **B｜只留图标**：保留那一排按钮，但只显示图标（悬停出名字）；
 *   · 外加「不折叠」这一档，等价于关掉。
 *
 * ## 为什么用 aria-label 找宿主节点，而不是类名
 *
 * 宿主那棵树的类名是 CSS Modules 哈希（`_panelList_xxxx`），每次发版都可能变；而
 * `dsh-client-ui-sidebar` 里写得很清楚：
 *
 * ```jsx
 * <nav className={panelList} aria-label={t('panels.label')}>      // 全局面板 / Global panels
 *   <button aria-label={label} class="panelRow">
 *     <span class="panelGlyph" aria-hidden="true">{icon}</span>
 *     {wide && <span class="panelTitle">{label}</span>}            // 只有宽侧栏才有文字
 *   </button>
 * ```
 *
 * 所以：**组**用 `nav[aria-label="全局面板"]`（兼容英文），**文字**用
 * `button > span:not([aria-hidden="true"])` —— 图标那一颗带 `aria-hidden`，文字那颗没有，
 * 这个区别是语义上的、不是样式上的，比类名稳。
 *
 * ## 别人的按钮怎么办（0.28.1，用户 2026-10-29 提的）
 *
 * 这一组是**插件可以往里加东西**的地方，有两种加法，我们对它们的处理不一样：
 *
 *   1. **注册面板**（走官方 panel 注册表）：宿主会为它渲染一颗结构和宿主自己那几颗
 *      **完全一样**的 `PanelRow`（button + aria-hidden 的图标 span + 文字 span）。
 *      这种就该跟着一起折叠 —— 它本来就是这组里的一个入口。
 *   2. **直接往 DOM 里塞节点**（别的插件自己注入的按钮 / 包装层）：**一个字都不动**。
 *      项目符号：bar 模式只藏"我们认得出的面板行"，别人的节点原地留着、照样能点；
 *      icons 模式只压缩面板行，别人的节点保持原样（不去改它们的宽度/字号/文字）。
 *
 * 判据（结构，不看类名）：`nav` 的直接子节点里，**button + 非空 aria-label + 内含
 * aria-hidden 元素（那颗图标）** ⇒ 面板行；其余一律当"别人的"，只读不写。
 *
 * ## 为什么还要 MutationObserver
 *
 * 面板条目是 React 渲染的（切换会话、装了新插件、`wide` 变化都会重渲染）。我们改的是
 * **DOM 属性**，React 不会主动保留；所以挂一个只观察侧栏子树的观察器，变了就重新贴一遍
 * （本函数幂等：该有的属性有了就不动）。
 */

/** 折叠形态：不折叠 / 收成一条 / 只留图标。与 `settings-contract.ts` 的 `NavFoldMode` 同值。 */
export type NavFoldMode = 'off' | 'bar' | 'icons'

/** 一次应用所需的全部状态。 */
export interface NavFoldState {
  readonly mode: NavFoldMode
  /** true = 收起（bar 模式藏掉整组；icons 模式本来就是收起的，此值只用于 bar 的展开）。 */
  readonly collapsed: boolean
}

/** 面板组的无障碍名（宿主 i18n 的两份文案）。 */
const NAV_LABELS = ['全局面板', 'Global panels'] as const

/** 兜底识别用的条目名（宿主拿不到 aria-label 时按"这组里有这些按钮"认）。 */
const PANEL_HINTS = ['插件', 'Plugins', '自动化任务', '上下文洞察', 'MCP连接器', '更多', 'More'] as const

/** 折叠条上的文案（与宿主那份 `panels.label` 保持一致，别让用户看到两个名字）。 */
export const NAV_FOLD_HEADER_TEXT = '全局面板'

/** 我们贴上去的属性名（全带 `data-ux-` 前缀，绝不和宿主的属性撞）。 */
export const NAV_FOLD_ATTR = 'data-ux-nav-fold'
export const NAV_FOLD_HEAD_ATTR = 'data-ux-nav-fold-head'
export const NAV_FOLD_STYLE_ATTR = 'data-ux-nav-fold-style'
export const NAV_FOLD_TITLE_ATTR = 'data-ux-nav-title'
/** 我们认出来的"面板行"标记（只给这些节点加样式，别人的节点永远不加）。 */
export const NAV_FOLD_ROW_ATTR = 'data-ux-nav-row'
/** 我们亲手把整只 nav 藏掉时留的记号（撤销时只还原自己动过的）。 */
export const NAV_FOLD_HIDDEN_ATTR = 'data-ux-nav-hidden'
/** 图标模式下被我们藏掉的文字 span 的记号（附原本的 display 值，撤销时原样还回去）。 */
export const NAV_FOLD_LABEL_ATTR = 'data-ux-nav-label'
export const NAV_FOLD_LABEL_DISPLAY_ATTR = 'data-ux-nav-label-display'

/**
 * 把状态折算成贴在 `<nav>` 上的属性值。
 *
 * 单独一个纯函数，是为了让"三档 × 展开/收起"这六种组合能在 node 测试里逐条钉住
 * （DOM 那半边在测试环境里没有实现，只有这条映射是可测的）。
 *
 * @param state - 当前形态与收起状态。
 * @returns 属性值；`null` = 不折叠（同时表示要摘掉属性）。
 */
export function navFoldAttrOf(state: NavFoldState): string | null {
  if (state.mode === 'off') return null
  if (state.mode === 'icons') return 'icons'
  return state.collapsed ? 'bar-collapsed' : 'bar-open'
}

/**
 * 折叠相关的全部样式。
 *
 * 用 `!important` 的地方只有两处（藏整组、藏文字），因为宿主的行内/模块样式优先级不低；
 * 其余都靠属性选择器自然生效。
 */
export const NAV_FOLD_CSS = `
/* ⚠️ 所有规则都只认 [${NAV_FOLD_ROW_ATTR}]（我们标出来的面板行），
   不写 nav > button —— 别的插件往这一组里注入的按钮/包装层必须原样不动。 */
nav[${NAV_FOLD_ATTR}='bar-collapsed'] > [${NAV_FOLD_ROW_ATTR}] { display: none !important; }
nav[${NAV_FOLD_ATTR}='icons'] { flex-direction: row; flex-wrap: wrap; gap: 4px; }
nav[${NAV_FOLD_ATTR}='icons'] > [${NAV_FOLD_ROW_ATTR}] {
  width: 34px;
  min-width: 34px;
  padding-left: 0;
  padding-right: 0;
  justify-content: center;
}
/* 带动作按钮的行（0.2.2 起"已固定"的项多一颗固定开关）：只压字号，宽度交给内容。 */
nav[${NAV_FOLD_ATTR}='icons'] > [${NAV_FOLD_ROW_ATTR}='action'] {
  width: auto;
  min-width: auto;
  padding-left: 4px;
  padding-right: 4px;
  justify-content: flex-start;
}
/* 图标那一颗带 aria-hidden，文字那颗不带 —— 靠语义藏文字，不认哈希类名。 */
nav[${NAV_FOLD_ATTR}='icons'] > [${NAV_FOLD_ROW_ATTR}] > span:not([aria-hidden='true']) { display: none !important; }
/* 「更多」那颗按钮的标签是**裸文本节点**（没有 span），上面那条规则管不到它；
   所以图标模式再补一刀 fontSize:0（图标是 SVG，不受字号影响）。 */
nav[${NAV_FOLD_ATTR}='icons'] > [${NAV_FOLD_ROW_ATTR}] { font-size: 0; }
[${NAV_FOLD_HEAD_ATTR}] {
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
  box-sizing: border-box;
  padding: 6px 8px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--dsw-alias-label-tertiary);
  font: inherit;
  font-size: 12.5px;
  text-align: left;
  cursor: pointer;
}
[${NAV_FOLD_HEAD_ATTR}]:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-secondary); }
[${NAV_FOLD_HEAD_ATTR}]:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: -2px; }
[${NAV_FOLD_HEAD_ATTR}] > span[data-ux-nav-fold-chevron] { margin-left: auto; opacity: .7; }
`

/**
 * 找到宿主那个「全局面板」组。
 *
 * 三级策略（越往后越宽松，但都要求"确实像那一组"，绝不乱抓一个 nav）：
 *   1. `nav[aria-label]` 命中宿主的两份文案；
 *   2. 任意 `nav` 里含"插件 / 更多"这类条目文案；
 *   3. 放弃（返回 null）—— 此时整个功能静默不生效，不影响宿主。
 *
 * @param doc - 文档（测试可传假对象）。
 * @returns 那个 nav 元素；找不到返回 null。
 */
export function findPanelNav(doc: Document): HTMLElement | null {
  const navs = [...doc.querySelectorAll('nav')] as HTMLElement[]
  for (const nav of navs) {
    const label = (nav.getAttribute('aria-label') ?? '').trim()
    if ((NAV_LABELS as readonly string[]).includes(label)) return nav
  }
  for (const nav of navs) {
    const texts = [...nav.querySelectorAll('button')]
      .map(button => (button.getAttribute('aria-label') ?? button.textContent ?? '').trim())
    if (texts.some(text => (PANEL_HINTS as readonly string[]).includes(text))) return nav
  }
  return null
}

/** 确保样式表在文档里（只插一次，内容变了就更新）。 */
function ensureStyle(doc: Document): void {
  let tag = doc.querySelector(`style[${NAV_FOLD_STYLE_ATTR}]`) as HTMLStyleElement | null
  if (tag === null) {
    tag = doc.createElement('style')
    tag.setAttribute(NAV_FOLD_STYLE_ATTR, '')
    doc.head.appendChild(tag)
  }
  if (tag.textContent !== NAV_FOLD_CSS) tag.textContent = NAV_FOLD_CSS
}

/**
 * 图标模式：把每个条目的**文字**藏掉，只留图标（并补 `title` 让悬停能看名字）。
 *
 * 为什么用行内样式而不是只靠 CSS：宿主那几颗按钮的文字都包在 `span.panelTitle` 里，
 * 但「更多」那颗的 span 同时带宿主自己的字号/宽度样式，纯属性选择器在一部分宿主版本上
 * 会被盖掉（2026-10-28 真机：前两颗藏掉了，"更多"还在）。所以逐个元素判定：
 *   · 里面含 `<svg>` 的 span = 图标，保留；
 *   · 其余 span = 文字，`display:none`。
 * 判定依据是**结构**（有没有 svg），不是类名，宿主改样式也不受影响。
 */
function applyTitles(rows: readonly HTMLElement[], on: boolean): void {
  for (const row of rows) {
    // 行可能是那颗按钮本身，也可能是"只包着它"的包装层（0.2.2 的「更多」）。
    // 标题要挂在真正可点的那颗按钮上。
    const button = panelRowOf(row)?.main ?? row
    if (on) {
      const label = (button.getAttribute('aria-label') ?? '').trim()
      if (label !== '' && button.getAttribute(NAV_FOLD_TITLE_ATTR) !== label) {
        button.setAttribute('title', label)
        button.setAttribute(NAV_FOLD_TITLE_ATTR, label)
      }
      // 递归找文字 span：有的宿主版本把标签再包一层（「更多」那颗就被包过），
      // 只处理直接子节点会漏掉它。判据仍是"里面有没有 svg"。
      // 判据仍是"里面有没有 svg"。包装层自己的裸文本不在这批 span 里，
      // 由 CSS 的 font-size:0（作用在整行上）负责。
      for (const span of [...button.querySelectorAll('span')] as HTMLElement[]) {
        if (span.querySelector('svg') !== null) continue
        if (!span.hasAttribute(NAV_FOLD_LABEL_ATTR)) {
          // 记下它原来的行内 display（空串也算），撤销时原样还回去。
          span.setAttribute(NAV_FOLD_LABEL_DISPLAY_ATTR, span.style.display ?? '')
          span.setAttribute(NAV_FOLD_LABEL_ATTR, '')
        }
        span.style.display = 'none'
      }
      continue
    }
    if (button.hasAttribute(NAV_FOLD_TITLE_ATTR)) {
      button.removeAttribute('title')
      button.removeAttribute(NAV_FOLD_TITLE_ATTR)
    }
    for (const span of [...button.querySelectorAll('span')] as HTMLElement[]) {
      if (!span.hasAttribute(NAV_FOLD_LABEL_ATTR)) continue
      span.style.display = span.getAttribute(NAV_FOLD_LABEL_DISPLAY_ATTR) ?? ''
      span.removeAttribute(NAV_FOLD_LABEL_ATTR)
      span.removeAttribute(NAV_FOLD_LABEL_DISPLAY_ATTR)
    }
  }
}

/**
 * 把 `nav` 的直接子节点分成"面板行"与"别人的节点"（只读分类，不写 DOM）。
 *
 * 面板行的判据（结构，不看类名 —— 宿主类名是哈希，每版都可能变）：
 *   `BUTTON` + 非空 `aria-label` + 内含带 `aria-hidden` 的元素（那颗图标）。
 * 宿主自己的 `PanelRow` 与「更多」（`PanelMoreMenu`）都长这样；**别的插件注册的面板**
 * 也由宿主渲染成同样的结构，于是天然被认成面板行 —— 它们就该跟着一起折叠。
 *
 * 其余（别的插件自己注入的按钮、包装层、分隔线……）一律算"别人的"：不标记、不改样式，
 * 折叠时原地留着，照样能点。
 *
 * @param nav - 那一组。
 * @returns 面板行（按 DOM 顺序）与其它节点。
 */
/**
 * 这一颗是不是"面板行按钮"（宿主自己的 PanelRow / PanelMoreMenu 都长这样）。
 *
 * 判据：BUTTON + 非空 aria-label + 内含 aria-hidden 元素（那颗图标）。
 */
function isPanelRowButton(element: Element): element is HTMLElement {
  const label = (element.getAttribute('aria-label') ?? '').trim()
  return element.tagName === 'BUTTON'
    && label !== ''
    && element.querySelector('[aria-hidden="true"]') !== null
}

/**
 * 包装层里是否**只有一个**面板行按钮（0.2.2 的「更多」就是这种：span 包一颗按钮）。
 *
 * 只认"唯一一颗"：多于一颗说明那是别人放的一组按钮，不属于我们要折叠的那一组。
 */
/**
 * 从这个子节点里找出"主行按钮"。
 *
 * 宿主（0.2.2-rc.3）把每一项包在一层 div 里；**已固定**的项还会多带一颗「取消固定」动作按钮。
 * 主行永远是第一颗面板行按钮（宿主按"主行 → 动作"的顺序渲染），所以取第一颗即可。
 *
 * @param wrapper - nav 的直接子节点。
 * @returns 主行按钮与"额外动作按钮"数量；一个都没有 = 不是这一组的行。
 */
function panelRowOf(wrapper: Element): { main: HTMLElement; extra: number } | null {
  if (isPanelRowButton(wrapper)) return { main: wrapper, extra: 0 }
  const buttons = [...wrapper.querySelectorAll('button')].filter(isPanelRowButton)
  if (buttons.length === 0) return null
  return { main: buttons[0] as HTMLElement, extra: buttons.length - 1 }
}

export function splitPanelRows(nav: HTMLElement, mark = true): { rows: HTMLElement[]; foreign: HTMLElement[] } {
  const rows: HTMLElement[] = []
  const foreign: HTMLElement[] = []
  for (const child of [...nav.children] as HTMLElement[]) {
    const info = panelRowOf(child)
    const isRow = info !== null
    // 带动作按钮的行标成 action：图标模式只压字号，不强设固定宽度（否则动作按钮被挤坏）。
    const markValue = info !== null && info.extra > 0 ? 'action' : ''
    const shouldMark = isRow && mark
    if (!shouldMark) {
      // 不标（关掉了 / 别人的节点）：顺手把上一轮留下的标记摘干净。
      if (child.hasAttribute(NAV_FOLD_ROW_ATTR)) child.removeAttribute(NAV_FOLD_ROW_ATTR)
    } else if (child.getAttribute(NAV_FOLD_ROW_ATTR) !== markValue) {
      child.setAttribute(NAV_FOLD_ROW_ATTR, markValue)
    }
    if (isRow) rows.push(child)
    else foreign.push(child)
  }
  return { rows, foreign }
}

/** 造/更新那条「全局面板」折叠条。 */
function ensureHeader(doc: Document, nav: HTMLElement, state: NavFoldState, onToggle: (next: boolean) => void): void {
  const want = state.mode === 'bar'
  let head = doc.querySelector(`button[${NAV_FOLD_HEAD_ATTR}]`) as HTMLButtonElement | null
  if (!want) {
    head?.remove()
    return
  }
  if (head === null) {
    head = doc.createElement('button')
    head.type = 'button'
    head.setAttribute(NAV_FOLD_HEAD_ATTR, '')
    nav.parentElement?.insertBefore(head, nav)
  }
  const open = !state.collapsed
  head.setAttribute('aria-expanded', open ? 'true' : 'false')
  head.setAttribute('title', open ? '收起全局面板' : '展开全局面板')
  head.textContent = ''
  const label = doc.createElement('span')
  label.textContent = NAV_FOLD_HEADER_TEXT
  const chevron = doc.createElement('span')
  chevron.setAttribute('data-ux-nav-fold-chevron', '')
  chevron.setAttribute('aria-hidden', 'true')
  chevron.textContent = open ? '▴' : '▾'
  head.append(label, chevron)
  head.onclick = () => { onToggle(!state.collapsed) }
}

/**
 * 把当前状态贴到 DOM 上（幂等）。
 *
 * @param doc - 文档。
 * @param state - 形态与收起状态。
 * @param onToggle - 点折叠条时回调（参数是**下一状态**的 collapsed）。
 * @returns 是否真的找到并处理了宿主那一组（找不到 = false，界面可以据此提示"没找到"）。
 */
export function applyNavFold(doc: Document, state: NavFoldState, onToggle: (next: boolean) => void): boolean {
  ensureStyle(doc)
  const nav = findPanelNav(doc)
  if (nav === null) return false
  const attr = navFoldAttrOf(state)
  if (attr === null) nav.removeAttribute(NAV_FOLD_ATTR)
  else if (nav.getAttribute(NAV_FOLD_ATTR) !== attr) nav.setAttribute(NAV_FOLD_ATTR, attr)

  // 关掉时不标记任何节点（标记本身就是"我们在接管"的证据，关掉就该摘干净）。
  const { rows, foreign } = splitPanelRows(nav, state.mode !== 'off')
  applyTitles(rows, state.mode === 'icons')

  // 收成一条：面板行由 CSS 藏掉；**只有当这一组里没有别人的节点时**才把整只 nav 也收起来
  // （否则别人的按钮会跟着消失 —— 那是"不兼容"，不是折叠）。
  const hideWhole = state.mode === 'bar' && state.collapsed && foreign.length === 0
  if (hideWhole) {
    if (nav.style.display !== 'none') {
      nav.style.display = 'none'
      nav.setAttribute(NAV_FOLD_HIDDEN_ATTR, '')
    }
  } else if (nav.hasAttribute(NAV_FOLD_HIDDEN_ATTR)) {
    nav.style.display = ''
    nav.removeAttribute(NAV_FOLD_HIDDEN_ATTR)
  }

  ensureHeader(doc, nav, state, onToggle)
  return true
}

/**
 * 撤销本模块对宿主 DOM 的**全部**改动（插件被禁用 / 卸载时调）。
 *
 * 为什么必须有：本模块是直接改宿主 DOM 的（不是 React 渲染的），组件卸载不会替我们
 * 还原。插件一关，留下的折叠条按钮就成了"按了没反应"的死按钮、整只面板组还藏着、
 * 图标模式还把文字 span 的行内 display:none 留着 —— 用户看到的就是"插件关闭之后
 * 账号与其他和面板按钮都点不了了"。
 *
 * 只还原自己动过的东西（每个记号都是我们写上去的），别人的节点一个字节都不碰。
 */
export function restoreNavFold(doc: Document): void {
  const attr = (name: string): string => `[${name}]`
  for (const nav of [...doc.querySelectorAll(attr(NAV_FOLD_ATTR))] as HTMLElement[]) {
    nav.removeAttribute(NAV_FOLD_ATTR)
  }
  for (const nav of [...doc.querySelectorAll(attr(NAV_FOLD_HIDDEN_ATTR))] as HTMLElement[]) {
    nav.style.display = ''
    nav.removeAttribute(NAV_FOLD_HIDDEN_ATTR)
  }
  for (const row of [...doc.querySelectorAll(attr(NAV_FOLD_ROW_ATTR))] as HTMLElement[]) {
    row.removeAttribute(NAV_FOLD_ROW_ATTR)
  }
  for (const span of [...doc.querySelectorAll(attr(NAV_FOLD_LABEL_ATTR))] as HTMLElement[]) {
    span.style.display = span.getAttribute(NAV_FOLD_LABEL_DISPLAY_ATTR) ?? ''
    span.removeAttribute(NAV_FOLD_LABEL_ATTR)
    span.removeAttribute(NAV_FOLD_LABEL_DISPLAY_ATTR)
  }
  for (const button of [...doc.querySelectorAll(attr(NAV_FOLD_TITLE_ATTR))] as HTMLElement[]) {
    button.removeAttribute('title')
    button.removeAttribute(NAV_FOLD_TITLE_ATTR)
  }
  for (const head of [...doc.querySelectorAll(`button${attr(NAV_FOLD_HEAD_ATTR)}`)]) head.remove()
  doc.querySelector(`style${attr(NAV_FOLD_STYLE_ATTR)}`)?.remove()
}
