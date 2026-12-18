/**
 * 侧边栏**底部区**的折叠（0.29.0）。
 *
 * ## 用户要什么
 *
 * 2026-10-29（截图圈住左下角「今日消耗金额」那张卡 + 下面那行账号）：
 * 「这个位置的这些按钮也让它能收缩起来，兼容所有在这个部位的按钮」。
 * 追问两轮定下：**整个底部区一起收**（插件卡片 + 官方账号/设置行），形态是**一行细条**、
 * 点一下展开 —— 与上面「全局面板」同一种观感（0.27.0 那一套）。
 *
 * ## 为什么"整块藏"反而是最兼容的做法
 *
 * 这个位置是**插槽拼出来的**：宿主自己在 `sidebar.footer.action` 与 `sidebar.settings`
 * 两个槽里渲染内容，任何插件都能往里加东西（例如 `@kenz1117/dsh-ui-usage-billing` 的
 * 用量卡片就走前一个槽）。这些内容的结构、类名、数量**都不可预知**，所以：
 *
 *   · 我们**不碰任何一个子节点**（不标属性、不改样式、不改文字）；
 *   · 只在外层容器上挂一个属性，由 CSS 把整块收起来 —— 展开时一切原样，
 *     插件自己的按钮、卡片、弹层、事件监听全都没被动过。
 *
 * 换句话说：折叠的粒度是"容器"，不是"按钮"。这比逐个按钮去识别安全得多，
 * 也是"兼容所有在这个部位的按钮"最省事的实现。
 *
 * ## 怎么找到这个容器（不用哈希类名）
 *
 * 宿主的结构（`dsh-client-ui-sidebar` 的 SidebarRoot）：
 *
 * ```jsx
 * <aside>                       // 根
 *   …品牌/新会话…
 *   <nav aria-label={t('panels.label')}>…</nav>
 *   <div class="regionArea">{renderSlot('sidebar.workspaces', …)}</div>
 *   <div class="footArea">                                     // ← 要收的就是它
 *     <div class="footerActions">{renderSlot('sidebar.footer.action', { wide })}</div>
 *     <div class="settingsArea">{renderSlot('sidebar.settings', { wide })}</div>
 *   </div>
 * </aside>
 * ```
 *
 * 所以：**`nav` 的父节点，就是侧边栏根**；根的**最后一个元素子节点**就是 `footArea`。
 * 这比"按类名找"稳（类名是 CSS Modules 哈希），也比"按 aria-label 找账号菜单"稳
 * （那个标签是 i18n 文案，会随语言变）。找不到 `nav` 时退一步：从账号菜单按钮往上退两层
 * （`footArea > settingsArea > 账号按钮`），只求不崩、不误收整只侧边栏。
 */

import { findPanelNav } from './sidebar-nav.ts'

/** 折叠状态贴在容器上的属性名。 */
export const FOOTER_FOLD_ATTR = 'data-ux-footer-fold'
/** 那条「账号与用量」细条的标记属性。 */
export const FOOTER_HEAD_ATTR = 'data-ux-footer-fold-head'
/** 样式表标记。 */
export const FOOTER_FOLD_STYLE_ATTR = 'data-ux-footer-fold-style'
/** 展开态下"贴在账号行右端"的标记属性（只影响我们这颗按钮的定位）。 */
export const FOOTER_HEAD_INLINE_ATTR = 'data-ux-footer-inline'
/** 找不到宿主行、只能退回绝对定位叠在账号块右端时留的记号（0.32.1 之前的做法）。 */
export const FOOTER_HEAD_OVERLAY_ATTR = 'data-ux-footer-overlay'
/** 我们给包含块补 `position: relative` 时留的记号（值 = 原来的行内 position）。 */
export const FOOTER_POS_ATTR = 'data-ux-footer-pos'
/** 细条上的文字。 */
export const FOOTER_HEAD_TEXT = '账号与其他'
/** 账号按钮的无障碍名（两条 i18n 文案；只用来兜底找容器）。 */
const ACCOUNT_LABELS = ['账号菜单', 'Account menu', '账户菜单'] as const

/** 折叠状态（现在只有收起/展开；形态固定成一条细条）。 */
export interface FooterFoldState {
  readonly collapsed: boolean
}

/**
 * 折叠样式。
 *
 * 只有一条真正干活的规则：容器整个不显示。**不写任何 `> button` 之类的子选择器** ——
 * 里面的东西属于宿主和别的插件，我们一个都不碰。
 */
export const FOOTER_FOLD_CSS = `
[${FOOTER_FOLD_ATTR}='folded'] { display: none !important; }
[${FOOTER_HEAD_ATTR}] {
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
[${FOOTER_HEAD_ATTR}]:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-secondary); }
/* 展开态：和宿主自己的账号/更新按钮同在一条 flex 行里，作为普通 flex 子项排在最右的
   宿主状态控件之前（自动让位，不叠在别人身上）。 */
[${FOOTER_HEAD_ATTR}][${FOOTER_HEAD_INLINE_ATTR}] {
  flex: none;
  width: auto;
  max-width: none;
  padding: 2px 6px;
  white-space: nowrap;
}
/* 兜底：宿主结构认不出那条 flex 行（或拿不到账号按钮）时，才退回旧版绝对定位。 */
[${FOOTER_HEAD_ATTR}][${FOOTER_HEAD_INLINE_ATTR}][${FOOTER_HEAD_OVERLAY_ATTR}] {
  position: absolute;
  right: 6px;
  top: 50%;
  transform: translateY(-50%);
  max-width: 55%;
  z-index: 1;
}
[${FOOTER_HEAD_ATTR}]:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: -2px; }
[${FOOTER_HEAD_ATTR}] > span[data-ux-footer-fold-chevron] { margin-left: auto; opacity: .7; }
`

/**
 * 找到侧边栏底部那个容器。
 *
 * @param doc - 文档。
 * @returns 容器；找不到返回 null（此时整个功能静默不介入）。
 */
export function findSidebarFooter(doc: Document): HTMLElement | null {
  // 硬保护：任何"含面板组或会话列表"的容器都不许当底部区 —— rc.3 的会话列表就住在 nav 的兄弟层。
  const nav = findPanelNav(doc)
  const navContainer = nav?.parentElement ?? null
  // 侧边栏根 = nav 最顶层的祖先（两种形态都成立）。
  let sidebarRoot: HTMLElement | null = nav
  while (sidebarRoot?.parentElement != null && sidebarRoot.parentElement !== doc.body) sidebarRoot = sidebarRoot.parentElement
  // 只有"滚动容器 ≠ 侧边栏根"时才把"住在滚动区里"当成拒绝理由：
  // 老形态下 nav 的父节点就是 root，而 root 当然含着 footArea，用这条会把底部区也拒掉。
  const scroller = navContainer !== null && navContainer !== sidebarRoot ? navContainer : null
  const forbidden = (element: HTMLElement): boolean =>
    element.querySelector('nav[aria-label="全局面板"], nav[aria-label="Global panels"]') !== null
    || (scroller !== null && (scroller === element || scroller.contains(element)))
    || element.querySelector('[data-slot="sidebar.workspaces"]') !== null

  // ① 首选：按插槽标记找（0.2.2 起两个槽都在 footArea 里）。
  const actionSlot = doc.querySelector('[data-slot="sidebar.footer.action"]')
  const settingsSlot = doc.querySelector('[data-slot="sidebar.settings"]')
  if (actionSlot !== null && settingsSlot !== null) {
    let candidate = actionSlot.parentElement
    while (candidate !== null && candidate !== doc.body) {
      if (candidate.contains(settingsSlot)) {
        if (!forbidden(candidate)) return candidate
        break
      }
      candidate = candidate.parentElement
    }
  }

  // ② 兜底：老规则（nav 的父节点的最后一个子节点），但要过硬保护；
  //    过不了就往上一层，取那一层最后一个"不含面板组/会话列表"的子节点。
  let scope: HTMLElement | null = navContainer
  while (scope !== null && scope !== doc.body) {
    const last = scope.lastElementChild as HTMLElement | null
    if (last !== null && last !== nav && !forbidden(last) && last.querySelector('button') !== null) return last
    scope = scope.parentElement
  }

  // ③ 最后兜底（正常走不到）：从账号按钮往上退两层。
  for (const label of ACCOUNT_LABELS) {
    const account = doc.querySelector(`button[aria-label="${label}"]`)
    if (account === null) continue
    const candidate = account.parentElement?.parentElement ?? account.parentElement
    if (candidate !== null && candidate !== doc.body && !forbidden(candidate)
      && candidate.querySelector('button') !== null) return candidate
  }
  return null
}

/** 确保样式表在文档里（只插一次，内容变了就更新）。 */
function ensureStyle(doc: Document): void {
  let tag = doc.querySelector(`style[${FOOTER_FOLD_STYLE_ATTR}]`) as HTMLStyleElement | null
  if (tag === null) {
    tag = doc.createElement('style')
    tag.setAttribute(FOOTER_FOLD_STYLE_ATTR, '')
    doc.head.appendChild(tag)
  }
  if (tag.textContent !== FOOTER_FOLD_CSS) tag.textContent = FOOTER_FOLD_CSS
}

/** 在账号那一块里找真正的账号菜单按钮（拿不到就返回 null，走旧版兜底）。 */
function findAccountButton(accountArea: HTMLElement): HTMLElement | null {
  for (const label of ACCOUNT_LABELS) {
    const hit = accountArea.querySelector(`button[aria-label="${label}"]`) as HTMLElement | null
    if (hit !== null) return hit
  }
  return null
}

/**
 * 找到账号按钮所在的那条横向 flex 行，以及行里包住账号按钮的那个直接子项。
 *
 * 宿主 0.3.0-rc.4 的底部账号区（链上每层都是 React/slot 渲染的，不认 CSS Module 哈希）：
 *   settingsArea > div[data-slot="sidebar.settings"] (display:contents)
 *     > div.triggerRow (display:flex; align-items:center; gap:8px)
 *       > div[data-slot="settings.launcher"] (display:contents) > div.root > button[aria-label="账号菜单"]
 *       > button (DesktopUpdateIndicator: 「安装并重启」或进度)
 *   slot 的锚点 div 是 display:contents（不产生盒子），所以不能把它们当成横向行本身；
 *   真正的行是包住账号按钮的那个直接子项 triggerRow。
 *
 * @returns `{ row, anchor }`：row 是 flex 行，anchor 是行里包住账号按钮的直接子项；
 *          认不出来返回 null（调用方退回旧版绝对定位）。
 */
function findInlineRow(accountArea: HTMLElement, accountButton: HTMLElement): { row: HTMLElement; anchor: HTMLElement } | null {
  // 真机 settingsArea 里面还有一层 slot 锚点（data-slot="sidebar.settings"）；
  // 老结构/测试桩可能把 settingsArea 自己当锚点，所以按"哪一层直接装着账号按钮"来选。
  let scope: HTMLElement = accountArea
  for (const child of [...accountArea.children] as HTMLElement[]) {
    if (child.hasAttribute('data-slot') && child.contains(accountButton)) {
      scope = child
      break
    }
  }
  const view = accountArea.ownerDocument?.defaultView ?? null
  for (const child of [...scope.children] as HTMLElement[]) {
    if (child === accountButton || !child.contains(accountButton)) continue
    // 真浏览器里确认它确实是横向 flex 容器（宿主 triggerRow 的布局）；拿不到计算样式
    //（最小 DOM 测试桩）时按结构认。万一宿主把它改成竖排/块级，就退回旧版兜底。
    if (typeof view?.getComputedStyle === 'function') {
      const display = view.getComputedStyle(child).display
      if (display !== 'flex' && display !== 'inline-flex') continue
    }
    return { row: child, anchor: directChildContaining(child, accountButton) }
  }
  return null
}

/** 从 row 往下找直接子项里包住账号按钮的那一个（嵌套 slot 锚点被 when contains 跨过）。 */
function directChildContaining(row: HTMLElement, node: HTMLElement): HTMLElement {
  let current: HTMLElement = node
  while (current.parentElement !== null && current.parentElement !== row) {
    current = current.parentElement
  }
  return current.parentElement === row ? current : node
}

/** 造/更新那条「账号与用量」细条（放在底部容器前面）。 */
function ensureHeader(
  doc: Document,
  footer: HTMLElement,
  state: FooterFoldState,
  onToggle: (next: boolean) => void,
): void {
  let head = doc.querySelector(`button[${FOOTER_HEAD_ATTR}]`) as HTMLButtonElement | null
  if (head === null) {
    head = doc.createElement('button')
    head.type = 'button'
    head.setAttribute(FOOTER_HEAD_ATTR, '')
  }

  // 展开时坐进宿主的账号/状态行（普通 flex 子项，自动让位）；收起时是底部容器前面那一整条。
  // 账号块 = 底部容器的最后一个子节点（宿主结构：footerActions + settingsArea）。
  const accountArea = footer.lastElementChild as HTMLElement | null
  const inline = !state.collapsed && accountArea !== null
  const accountButton = inline && accountArea !== null ? findAccountButton(accountArea) : null
  const slot = inline && accountArea !== null && accountButton !== null
    ? findInlineRow(accountArea, accountButton)
    : null
  const parent = inline ? (slot?.row ?? accountArea) : footer.parentElement
  if (parent !== null) {
    if (slot !== null) {
      // 紧跟账号菜单按钮之后插入：宿主的状态/更新控件仍排在更右边（宿主行本来就有 gap）。
      // 若 React 后来把新控件插到我们前面，重新贴回账号块后面；幂等（位置没变不动 DOM）。
      const anchorNext = slot.anchor.nextElementSibling as HTMLElement | null
      if (head.parentElement !== slot.row || head.previousElementSibling !== slot.anchor) {
        slot.row.insertBefore(head, anchorNext === head ? head : anchorNext)
      }
    } else if (head.parentElement !== parent) {
      // 收起态保持在底部容器前面；认不出宿主行时退回旧版：绝对定位放进账号块。
      if (inline) parent.appendChild(head)
      else parent.insertBefore(head, footer)
    }
  }
  if (inline && slot !== null) {
    // 正常路径：机身就是 flex 行里的普通子项，不需要绝对定位。
    head.setAttribute(FOOTER_HEAD_INLINE_ATTR, '')
    head.removeAttribute(FOOTER_HEAD_OVERLAY_ATTR)
    restoreFooterPosition(doc)
  } else if (inline && accountArea !== null) {
    // 兜底路径（旧宿主/认不出行）：绝对定位在账号块右端，需要已定位的包含块。
    // 只加 position，其余样式不动。
    if (accountArea.style.position !== 'relative') {
      if (!accountArea.hasAttribute(FOOTER_POS_ATTR)) {
        accountArea.setAttribute(FOOTER_POS_ATTR, accountArea.style.position ?? '')
      }
      accountArea.style.position = 'relative'
    }
    head.setAttribute(FOOTER_HEAD_INLINE_ATTR, '')
    head.setAttribute(FOOTER_HEAD_OVERLAY_ATTR, '')
  } else {
    if (head.hasAttribute(FOOTER_HEAD_INLINE_ATTR)) head.removeAttribute(FOOTER_HEAD_INLINE_ATTR)
    if (head.hasAttribute(FOOTER_HEAD_OVERLAY_ATTR)) head.removeAttribute(FOOTER_HEAD_OVERLAY_ATTR)
    if (!inline) restoreFooterPosition(doc)
  }
  const open = !state.collapsed
  head.setAttribute('aria-expanded', open ? 'true' : 'false')
  head.setAttribute('title', open ? '收起账号与其他' : '展开账号与其他')
  head.textContent = ''
  const label = doc.createElement('span')
  label.textContent = FOOTER_HEAD_TEXT
  const chevron = doc.createElement('span')
  chevron.setAttribute('data-ux-footer-fold-chevron', '')
  chevron.setAttribute('aria-hidden', 'true')
  chevron.textContent = open ? '▴' : '▾'
  head.append(label, chevron)
  head.onclick = () => { onToggle(!state.collapsed) }
}

/**
 * 把状态贴到 DOM 上（幂等）。
 *
 * @param doc - 文档。
 * @param state - 收起 / 展开。
 * @param onToggle - 点细条时回调（参数是**下一状态**的 collapsed）。
 * @returns 是否真的找到并处理了底部区（找不到 = false）。
 */
export function applyFooterFold(doc: Document, state: FooterFoldState, onToggle: (next: boolean) => void): boolean {
  ensureStyle(doc)
  const footer = findSidebarFooter(doc)
  if (footer === null) return false
  if (state.collapsed) {
    if (footer.getAttribute(FOOTER_FOLD_ATTR) !== 'folded') footer.setAttribute(FOOTER_FOLD_ATTR, 'folded')
  } else if (footer.hasAttribute(FOOTER_FOLD_ATTR)) {
    footer.removeAttribute(FOOTER_FOLD_ATTR)
  }
  ensureHeader(doc, footer, state, onToggle)
  return true
}

/** 还原我们给包含块补的 position（只动带记号的元素）。 */
function restoreFooterPosition(doc: Document): void {
  for (const element of [...doc.querySelectorAll(`[${FOOTER_POS_ATTR}]`)] as HTMLElement[]) {
    element.style.position = element.getAttribute(FOOTER_POS_ATTR) ?? ''
    element.removeAttribute(FOOTER_POS_ATTR)
  }
}

/**
 * 撤销本模块对宿主 DOM 的**全部**改动（插件被禁用 / 卸载时调）。
 *
 * 与 `restoreNavFold` 同理：本模块直接改宿主 DOM，组件卸载不会替我们还原。
 * 留下的 `data-ux-footer-fold='folded'` 会把整块底部区永久藏起来，旁边那颗
 * 「账号与其他」按钮的监听还挂在一个已经不在的 React 状态上 —— 表现就是
 * "关闭插件之后账号与其他点不了了"。
 */
export function restoreFooterFold(doc: Document): void {
  for (const footer of [...doc.querySelectorAll(`[${FOOTER_FOLD_ATTR}]`)]) {
    footer.removeAttribute(FOOTER_FOLD_ATTR)
  }
  for (const head of [...doc.querySelectorAll(`button[${FOOTER_HEAD_ATTR}]`)]) head.remove()
  restoreFooterPosition(doc)
  doc.querySelector(`style[${FOOTER_FOLD_STYLE_ATTR}]`)?.remove()
}
