/**
 * 侧边栏两处折叠的挂载点（0.27.0 的「全局面板」+ 0.29.0 的底部区）。
 *
 * 组件本身**不渲染任何东西**：它只把 `nav-fold-store` 里的状态贴到宿主侧边栏上
 * （DOM 逻辑分别在 `sidebar-nav.ts` / `sidebar-footer.ts`，纯函数、可单测）。
 *
 * 为什么挂在 `shell.overlay`：那是 root 级槽，页面生命周期内一直在；而侧边栏不属于本插件的
 * 任何槽位，只能靠"常驻组件 + 直接改 DOM"这条路（与「设置面板边缘拖拽」同一做法）。
 *
 * 为什么一个组件管两处：两处的状态都存在同一份 `composer-ux-nav-fold.json` 里，
 * 观察器也只该挂一个（挂在侧边栏根上，两处的结构变化都看得见）。
 *
 * ## 为什么必须自己清理（0.31.1 修）
 *
 * 这个组件改的是**宿主**的 DOM（折叠面板组、藏底部区、给文字 span 写 display:none）。
 * 组件卸载（插件在插件管理里被关掉 / 热卸载）时，React 只会跑 effect 清理函数 ——
 * 如果我们不主动还原，那些属性、样式表与插入的折叠条按钮会留在宿主的侧边栏里：
 * 面板组整块 `display:none`、底部区 `[data-ux-footer-fold='folded']` 永久藏起来，
 * 插入的「全局面板 / 账号与其他」按钮的 onclick 却挂在一个已经卸载的状态上 ——
 * 用户看到的就是「插件关闭之后，账号与其他和上面的面板按钮都点不了了」。
 *
 * 所以：
 *   1. 卸载时调用 `restoreNavFold` / `restoreFooterFold` 把宿主 DOM 还原；
 *   2. 总开关（`settings.enabled`）关掉时也还原 —— 总开关关 = 插件不介入界面。
 */
import { useEffect } from 'react'
import type { InjectFace } from '@deepseek-ai/dsh-client-ui-slots'
import type { SnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { ComposerUxSettings } from '../settings-contract.ts'
import { saveNavFold, useNavFold } from './nav-fold-store.ts'
import { applyNavFold, findPanelNav, restoreNavFold } from './sidebar-nav.ts'
import { applyFooterFold, restoreFooterFold } from './sidebar-footer.ts'

/** 这个常驻组件要从槽位拿的东西：只需要设置快照（读总开关）。 */
export interface NavFoldHostInjected {
  hooks: {
    live: SnapshotStore<ComposerUxSettings>
  }
}

export type NavFoldHostProps = InjectFace<NavFoldHostInjected>

/** 两处折叠一起还原。 */
function restoreAll(doc: Document): void {
  restoreNavFold(doc)
  restoreFooterFold(doc)
}

/** 只跑副作用的组件（返回 null）。 */
export function NavFoldHost({ useLive }: NavFoldHostProps): null {
  const { mode, collapsed, footerCollapsed } = useNavFold()
  // 总开关关着时插件不该再改宿主界面（也把之前改过的还原回去）。
  const enabled = useLive(settings => settings.enabled)

  useEffect(() => {
    if (!enabled) {
      restoreAll(document)
      return undefined
    }

    let frame = 0
    const apply = (): void => {
      applyNavFold(document, { mode, collapsed }, next => {
        // 点折叠条 = 只改"要不要收起"，形态不动。写盘失败也不回滚本地：这一轮先按用户点的那样显示。
        void saveNavFold({ collapsed: next })
      })
      // 底部区：整块藏/显（内容是宿主与别的插件渲染的，我们一个子节点都不碰）。
      applyFooterFold(document, { collapsed: footerCollapsed }, next => {
        void saveNavFold({ footerCollapsed: next })
      })
    }
    apply()

    // 只观察侧边栏那一层：结构变了（React 重渲染 / 新装面板 / 插件往底部加卡片）就重贴一次。
    const nav = findPanelNav(document)
    const scope = nav?.parentElement ?? document.body
    if (scope === null) return undefined
    const observer = new MutationObserver(() => {
      if (frame !== 0) return
      frame = window.requestAnimationFrame(() => {
        frame = 0
        apply()
      })
    })
    observer.observe(scope, { childList: true, subtree: true })
    return () => {
      observer.disconnect()
      if (frame !== 0) window.cancelAnimationFrame(frame)
    }
  }, [enabled, mode, collapsed, footerCollapsed])

  // 卸载（插件被关 / 热卸载）时把宿主 DOM 原样还回去 —— 上面那个 effect 的清理只在依赖
  // 变化时断开观察器，不负责还原（依赖变化后马上会重新 apply）。
  useEffect(() => () => { restoreAll(document) }, [])

  return null
}
