/**
 * 设置页的视觉原语（0.30.0 重做）。
 *
 * ## 词汇表（页面只允许用这些词）
 *
 * | 原语 | 一句话职责 |
 * | --- | --- |
 * | `PageHead` | 页头：标题 + 一句描述 + 右上角动作组 |
 * | `Card` | 全页唯一那张卡（顶部总开关那一行） |
 * | `Group` | 分组：一行小标题 + 一条延伸到底的细线 |
 * | `Row` | 普通设置行：左文字（标题 + 一行灰字）+ 右控件 |
 * | `FoldSection` | 可展开的行：左边名字，右边「概览芯片 + 从属控件 + 开关 + 箭头」 |
 * | `Inset` | 展开后的明细底块（用底色分层，不再描第二层边） |
 * | `Switch` / `Segmented` / `Chip` | 三个控件 |
 * | `Note` | 长说明的折叠块（原来那些整段解释的唯一归宿） |
 * | `Hint` | `?` 徽标 + 气泡（一行讲不完、又不值得占版面的补充） |
 *
 * ## 为什么这些不放内联样式
 *
 * 内联样式写不出 `:hover` / `:focus-visible` / `:active` / `:disabled` 这四态，
 * 而"开关点了没反应""焦点看不见"这两类问题恰恰只在状态里出现。所以这里只输出
 * **类名**，视觉全部落在 `settings-style.ts` 一份 CSS 里（换皮只动那一个文件）。
 */

import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { ReactNode } from 'react'

/** 气泡距视口边缘的留白（与费用浮层同一套口径，见 CostChipEntry.tsx）。 */
const HINT_EDGE = 12
/** 气泡最大宽度：再宽一行字就读不动了，也容易顶到窄设置面板的边。 */
const HINT_WIDTH = 280
/** 下方留这么多像素就不算"放得下"，气泡翻到徽标上方。 */
const HINT_FLIP_ROOM = 120

/**
 * `useLayoutEffect` 在 SSR 里会打一条警告（"does nothing on the server"）。
 * 设置页在 test/settings-render.mjs 里是真的用 renderToStaticMarkup 渲的，
 * 那条警告会混进测试输出里当真红看，所以在没有 window 的环境退化成 useEffect。
 */
const useIsoLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect

/** 分段控件的选项。 */
export interface SegmentedItem<T extends string> {
  readonly id: T
  readonly label: string
  /** 悬停提示：这一档到底做什么（用原生 title，标题行里空间紧，画不下气泡）。 */
  readonly hint?: string
}

/** 开/关/待定三种芯片配色。 */
export type ChipState = 'on' | 'off' | 'warn' | 'plain'

// ── 页头 ──────────────────────────────────────────────────────────────────

/** 页头：标题 + 一句描述 + 右上角动作组。 */
export function PageHead(props: {
  readonly title: string
  readonly desc: string
  readonly actions?: ReactNode
}) {
  return (
    <header className="dsh-ux-pageHead">
      <div className="dsh-ux-pageHeadText">
        <h2 className="dsh-ux-pageTitle">{props.title}</h2>
        <p className="dsh-ux-pageDesc">{props.desc}</p>
      </div>
      {props.actions !== undefined && <div className="dsh-ux-pageActions">{props.actions}</div>}
    </header>
  )
}

// ── 卡片 / 分组 ───────────────────────────────────────────────────────────

/** 全页唯一那张卡（顶部总开关）。 */
export function Card(props: { readonly children: ReactNode }) {
  return <section className="dsh-ux-card">{props.children}</section>
}

/** 分组标题：小字 + 一条延伸到右边的细线（比"再来一张卡"轻，也比空标题清楚）。 */
export function Group(props: { readonly title: string; readonly children: ReactNode }) {
  return (
    <section className="dsh-ux-group">
      <div className="dsh-ux-groupHead">
        <h3 className="dsh-ux-groupTitle">{props.title}</h3>
        <span className="dsh-ux-groupLine" aria-hidden="true" />
      </div>
      {props.children}
    </section>
  )
}

// ── 行 ────────────────────────────────────────────────────────────────────

/** 普通设置行：左文字 + 右控件。 */
export function Row(props: {
  readonly title: string
  readonly desc?: string
  /** 标题旁的 `?` 说明（写"管什么、不管什么"，不重复 desc）。 */
  readonly hint?: string
  /** 控件换到文字下面、占满整行（输入框 / 键位录制这种宽的）。 */
  readonly block?: boolean
  /** 顶部一对齐：控件是多行的时候用。 */
  readonly top?: boolean
  readonly children?: ReactNode
}) {
  const classes = ['dsh-ux-row']
  if (props.block === true) classes.push('dsh-ux-rowBlock')
  if (props.top === true) classes.push('dsh-ux-rowTop')
  return (
    <div className={classes.join(' ')}>
      <div className="dsh-ux-rowText">
        <div className="dsh-ux-rowTitle">
          <span>{props.title}</span>
          {props.hint !== undefined && props.hint !== '' && <Hint text={props.hint} />}
        </div>
        {props.desc !== undefined && props.desc !== '' && (
          <div className="dsh-ux-rowDesc">{props.desc}</div>
        )}
      </div>
      {props.children !== undefined && <div className="dsh-ux-rowCtl">{props.children}</div>}
    </div>
  )
}

/**
 * 可展开的一栏：行头 = 名字 + 概览芯片 + 从属控件 + 开关 + 箭头，展开后是明细块。
 *
 * 为什么行头是 `<button>`：整行可点比"只有箭头可点"好按得多；但按钮里不能再放按钮
 * （HTML 无效、点击也会冒泡成"展开"），所以**从属控件与开关画在按钮外面**、
 * 用 grid 的同一行对齐 —— 这才是行头必须拆成两个兄弟节点的原因。
 */
export function FoldSection(props: {
  readonly name: string
  /** 折叠时就该看见的一句（≤ 40 字）：不展开也知道这一栏现在是什么状态。 */
  readonly summary: string
  readonly hint?: string
  /** 概览芯片的状态：给了才画那颗小圆点。 */
  readonly state?: ChipState
  /** 这一栏的开关。不给 = 这一栏没有开关（比如「自检」）。 */
  readonly toggle?: {
    readonly checked: boolean
    readonly onChange: (next: boolean) => void
    readonly disabled?: boolean
  }
  /** 行头右侧、开关左边的从属控件（三档分段 / 小动作）。 */
  readonly controls?: ReactNode
  /** 展开态由外部持有（设置页每次打开都回到折叠，所以不留内部状态）。 */
  readonly open: boolean
  readonly onToggle: () => void
  readonly children: ReactNode
}) {
  const off = props.toggle !== undefined && props.toggle.checked === false
  const headClasses = props.open ? 'dsh-ux-rowHead dsh-ux-rowHeadOpen' : 'dsh-ux-rowHead'
  return (
    <>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <button
          type="button"
          className={headClasses}
          aria-expanded={props.open}
          onClick={props.onToggle}
        >
          <span className="dsh-ux-rowHeadText">
            <span className="dsh-ux-rowHeadName">{props.name}</span>
            {props.hint !== undefined && props.hint !== '' && <Hint text={props.hint} insideButton />}
          </span>
          <span className="dsh-ux-rowHeadCtl">
            <Chip state={off ? 'off' : (props.state ?? 'plain')}>{props.summary}</Chip>
            <span className={props.open ? 'dsh-ux-chevron dsh-ux-chevronOpen' : 'dsh-ux-chevron'} aria-hidden="true">
              <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
                <path d="M2.75 4.5L6 7.75L9.25 4.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </span>
          </span>
        </button>
        {(props.controls !== undefined || props.toggle !== undefined) && (
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, flex: 'none' }}>
            {props.controls}
            {props.toggle !== undefined && (
              <Switch
                small
                label={`${props.name}：启用这一栏`}
                checked={props.toggle.checked}
                disabled={props.toggle.disabled === true}
                onChange={props.toggle.onChange}
              />
            )}
          </span>
        )}
      </div>
      {props.open && <div className="dsh-ux-inset">{props.children}</div>}
    </>
  )
}

// ── 控件 ──────────────────────────────────────────────────────────────────

/**
 * 开关（44×24，行头里 30×18）。
 *
 * 位置全交给 CSS：滑块只动 `transform`，所以开关点下去不会引起任何重排。
 */
export function Switch(props: {
  readonly checked: boolean
  readonly onChange: (next: boolean) => void
  /** 无障碍名字：行头里的开关没有可见文字，必须给。 */
  readonly label: string
  readonly small?: boolean
  /** 置灰不可点（平台不支持时用；比如「自启动」在非 Windows 上）。 */
  readonly disabled?: boolean
}) {
  const classes = props.small === true ? 'dsh-ux-switch dsh-ux-switchSm' : 'dsh-ux-switch'
  return (
    <button
      type="button"
      role="switch"
      aria-checked={props.checked}
      aria-label={props.label}
      title={props.label}
      disabled={props.disabled === true}
      className={classes}
      onClick={() => { props.onChange(!props.checked) }}
    >
      <span className="dsh-ux-switchKnob" aria-hidden="true" />
    </button>
  )
}

/** 分段控件：一行互斥选项。 */
export function Segmented<T extends string>(props: {
  readonly items: readonly SegmentedItem<T>[]
  readonly value: T
  readonly onChange: (value: T) => void
  /** 无障碍组名：同一屏上有好几个分段控件，读屏要分得清。 */
  readonly ariaLabel: string
  /** 行头里那一档（字号小一号）。 */
  readonly small?: boolean
}) {
  return (
    <div
      role="group"
      aria-label={props.ariaLabel}
      className={props.small === true ? 'dsh-ux-seg dsh-ux-segSm' : 'dsh-ux-seg'}
    >
      {props.items.map(item => (
        <button
          key={item.id}
          type="button"
          title={item.hint}
          aria-pressed={props.value === item.id}
          className={props.value === item.id ? 'dsh-ux-segBtn dsh-ux-segBtnOn' : 'dsh-ux-segBtn'}
          // 不让按钮抢走输入框里可能存在的选区（与 PillChoice 同一做法）。
          onMouseDown={event => { event.preventDefault() }}
          onClick={() => { props.onChange(item.id) }}
        >
          {item.label}
        </button>
      ))}
    </div>
  )
}

/** 概览芯片：折叠状态下"这一栏现在是什么值"。带状态点时前面多一颗小圆点。 */
export function Chip(props: {
  readonly state?: ChipState
  readonly title?: string
  readonly children: ReactNode
}) {
  const state = props.state ?? 'plain'
  const classes = ['dsh-ux-chip']
  if (state === 'on') classes.push('dsh-ux-chipOn')
  if (state === 'off') classes.push('dsh-ux-chipOff')
  if (state === 'warn') classes.push('dsh-ux-chipWarn')
  return (
    <span className={classes.join(' ')} title={props.title}>
      {state !== 'plain' && <span className="dsh-ux-chipDot" aria-hidden="true" />}
      <span>{props.children}</span>
    </span>
  )
}

/** 展开后的明细块（给需要自己包一层的调用点用；FoldSection 已内置）。 */
export function Inset(props: { readonly children: ReactNode }) {
  return <div className="dsh-ux-inset">{props.children}</div>
}

/**
 * 长说明折叠块。
 *
 * 这是 0.30.0 的核心取舍：设置页上不允许再出现"整段解释直接铺在控件前面"。
 * 事实一条不少，全部搬进这里，默认收起 —— 想读的人点一下，不想读的人只看得到一行。
 */
export function Note(props: {
  /** 收起时那一行（"为什么要这样""这一栏的口径"）。 */
  readonly label: string
  readonly children: ReactNode
}) {
  return (
    <details className="dsh-ux-note">
      <summary>{props.label}</summary>
      <div className="dsh-ux-noteBody">{props.children}</div>
    </details>
  )
}

/** 键位胶囊。 */
export function Kbd(props: { readonly children: ReactNode }) {
  return <span className="dsh-ux-kbd">{props.children}</span>
}

// ── ? 气泡 ────────────────────────────────────────────────────────────────

/** 气泡摆位：贴边夹紧，下方放不下就翻到上方。 */
interface HintPlacement {
  readonly left: number
  readonly width: number
  readonly top?: number
  readonly bottom?: number
}

/**
 * `?` 徽标 + 悬停/点击气泡。
 *
 * 为什么自己画而不是用 `title`：这一层的说明往往有两三句（"只影响本插件估算，
 * 不改账单"这种），`title` 在某些 WebView 里会被截断、也不能换行。
 *
 * 为什么用 portal：设置面板自己有 `overflow` 与层叠上下文，气泡画在卡片里会被裁掉
 * （费用浮层同一个坑，见 CostChipEntry.tsx 的 createPortal）。
 *
 * 为什么气泡是 `pointer-events: none`：它只是一段只读说明；能挡住鼠标的话，从徽标
 * 移到气泡上的那一瞬会触发徽标的 mouseleave，气泡自己把自己关掉，看起来像在闪。
 */
export function Hint(props: {
  readonly text: string
  /**
   * 徽标压在"展开"按钮里面时传 true：HTML 不允许按钮套按钮，
   * 那里退化成 span（点击仍然能开气泡，只是键盘焦点落在整张行上）。
   */
  readonly insideButton?: boolean
}) {
  const { text, insideButton = false } = props
  const badge = useRef<HTMLElement | null>(null)
  const [hover, setHover] = useState(false)
  const [pinned, setPinned] = useState(false)
  const [placement, setPlacement] = useState<HintPlacement | null>(null)
  const open = hover || pinned

  const measure = useCallback((): void => {
    const rect = badge.current?.getBoundingClientRect()
    if (rect === undefined) { setPlacement(null); return }
    const width = Math.min(HINT_WIDTH, Math.max(160, window.innerWidth - HINT_EDGE * 2))
    // 横向按徽标左边缘对齐，再夹进视口：贴着右边的那颗徽标不能把气泡顶出屏幕。
    const left = Math.min(
      Math.max(rect.left - 4, HINT_EDGE),
      Math.max(HINT_EDGE, window.innerWidth - HINT_EDGE - width),
    )
    // 竖直方向不量气泡高度（还没渲染）：下方留得够就贴下沿，否则翻到上方并贴底。
    // 比"渲染后再量一次重新定位"少一次跳变。
    setPlacement(
      window.innerHeight - rect.bottom >= HINT_FLIP_ROOM
        ? { left, width, top: rect.bottom + 6 }
        : { left, width, bottom: window.innerHeight - rect.top + 6 },
    )
  }, [])

  useIsoLayoutEffect(() => {
    if (!open) { setPlacement(null); return }
    measure()
  }, [open, measure])

  // 气泡是 fixed 定位，不跟着内容滚：滚动/缩放后必须重算，否则会停在旧位置。
  useEffect(() => {
    if (!open) return
    const relayout = (): void => { measure() }
    window.addEventListener('scroll', relayout, true)
    window.addEventListener('resize', relayout)
    return () => {
      window.removeEventListener('scroll', relayout, true)
      window.removeEventListener('resize', relayout)
    }
  }, [open, measure])

  // 点住（pinned）之后：点别处 / 按 Esc 收起来，与官方弹层同一行为。
  useEffect(() => {
    if (!pinned) return
    const onPointerDown = (event: MouseEvent): void => {
      const target = event.target as Node | null
      if (target !== null && badge.current?.contains(target) === true) return
      if (target !== null && (target as Element).closest?.('[data-dsh-ux-hint]') !== null) return
      setPinned(false)
    }
    const onKeyDown = (event: KeyboardEvent): void => { if (event.key === 'Escape') setPinned(false) }
    document.addEventListener('mousedown', onPointerDown, true)
    document.addEventListener('keydown', onKeyDown, true)
    return () => {
      document.removeEventListener('mousedown', onPointerDown, true)
      document.removeEventListener('keydown', onKeyDown, true)
    }
  }, [pinned])

  /**
   * 点徽标：开/关气泡，并且**不能**把这一下让给外层。
   * 徽标在"展开"按钮里，不拦住的话点问号会顺手把卡片合上，人就看不到正文了。
   */
  const toggle = (event: React.MouseEvent): void => {
    event.preventDefault()
    event.stopPropagation()
    setPinned(current => !current)
  }

  const shared = {
    className: open ? 'dsh-ux-hint dsh-ux-hintOpen' : 'dsh-ux-hint',
    title: text,
    onClick: toggle,
    onMouseEnter: () => { setHover(true) },
    onMouseLeave: () => { setHover(false) },
  }

  const bubble = open && placement !== null
    ? createPortal(
      <div
        data-dsh-ux-hint=""
        role="tooltip"
        className="dsh-ux-hintBubble"
        style={{
          left: placement.left,
          width: placement.width,
          top: placement.top,
          bottom: placement.bottom,
        }}
      >
        {text}
      </div>,
      document.body,
    )
    : null

  return (
    <>
      {insideButton
        ? (
          // 外层已经是 <button>：这里只能是 span，否则按钮套按钮（无效 HTML，点击也会打架）。
          <span
            ref={node => { badge.current = node }}
            {...shared}
            aria-hidden="true"
          >
            ?
          </span>
        )
        : (
          <button
            ref={node => { badge.current = node }}
            type="button"
            {...shared}
            aria-label={`说明：${text}`}
            aria-expanded={open}
          >
            ?
          </button>
        )}
      {bubble}
    </>
  )
}
