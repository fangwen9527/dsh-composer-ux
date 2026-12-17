/**
 * 设置页「输入体验」（0.30.0 版式重做）。
 *
 * ## 这一版的排法
 *
 *   页头：标题 + 一句描述 + 右上角〔刷新 / 重启 / GitHub / 官网〕
 *   卡片：只有一块 —— 总开关「启用输入增强」
 *   分组：输入 · 界面 · 费用 · 系统
 *   每一栏：一行标题（右侧是「概览芯片 + 开关 + 箭头」），点开是明细块
 *   明细块里：普通设置行 + 一个「说明」折叠（长解释全去那里）
 *
 * 三条规定（改版式时不要破）：
 *
 * 1. **同时只开一栏**。八栏全展开会立刻变回 0.29.x 那种读不完的长页；
 *    这里用一个 `openKey` 管住，点开新的就收起旧的。
 * 2. **卡片面上不许出现整段解释**。每栏只留一行 ≤ 40 字的灰字 + 一颗概览芯片；
 *    口径、边界、代价这些一律进 `<Note>`（默认收起）或 `?` 气泡。
 * 3. **逻辑一个都不许丢**。这一版只改"怎么摆"，字段、写入、校验、重启状态机、
 *    自检、同步、余额、节假日全部原样保留 —— 它们的行为有测试钉着。
 */
import React, { useEffect, useRef, useState, type CSSProperties } from 'react'
import type { SettingsSectionOwnerProps } from '@deepseek-ai/dsh-client-ui-slots'
import type { SnapshotStore } from '@deepseek-ai/dsh-client-store'
import { DoctorCard } from './DoctorCard.tsx'
import { AutostartCard } from './AutostartCard.tsx'
import { useAutostart } from './autostart.ts'
import {
  DEFAULT_CATEGORY_NAME, ENABLED_FIELD,
  NEWLINE_PRESETS, OPTIMIZE_KEEP_DOCK_FIELD, OPTIMIZE_READ_TOOLS_FIELD,
  OPTIMIZER_CONTEXT_FIELD,
  OPTIMIZER_LEDGER_FIELD,
  OPTIMIZER_TIERS, OPTIMIZER_TIER_FIELD,
  PANEL_HEIGHT_FIELD,
  PANEL_RESIZE_FIELD, PANEL_WIDTH_FIELD, QUICK_CATEGORY_MAX,
  QUICK_CATEGORY_NAME_MAX, QUICK_LABEL_MAX,
  QUICK_PROMPT_MAX, QUICK_TEXT_MAX, REPO_URL, RESTART_API_PATH, SEND_PRESETS, SITE_URL,
  KEYS_ENABLED_FIELD, PANEL_ENABLED_FIELD, QUICK_ENABLED_FIELD,
  TERMINAL_ENABLED_FIELD, STATS_ENABLED_FIELD,
  activeSections,
  insertModeOf, newQuickPromptId, newSessionId, optimizerPromptFieldOf,
  type ComposerUxSettings, type QuickPrompt,
  type QuickPromptBook, type SettingsField,
  RESTART_CSRF_HEADER, RESTART_CSRF_VALUE,
} from '../settings-contract.ts'
import { NAV_FOLD_MODES, saveNavFold, useNavFold } from './nav-fold-store.ts'
import { enterRestartScreen } from './restart-screen.ts'
import { reloadCurrentPage } from './page-refresh.ts'
import {
  bookCounts, withCategoryAdded, withCategoryMoved, withCategoryRemoved, withCategoryRenamed,
  withInsertMode, withPromptAdded, withPromptMoved, withPromptMovedToCategory, withPromptPatched,
  withPromptRemoved,
} from './prompt-book.ts'
import {
  TERMINAL_API_PATH, TERMINAL_BASH_PATH_FIELD, TERMINAL_MODES, TERMINAL_MODE_FIELD,
  sanitizeTerminalCandidates,
} from '../terminal/contracts.ts'
import { AddPromptRow } from './AddPromptRow.tsx'
import { CostCardBody } from './CostCard.tsx'
import { OptimizerPromptEditor } from './OptimizerPromptEditor.tsx'
import { InsertModeControl } from './InsertModeControl.tsx'
import { HIT_DIGITS } from './stats-line.ts'
import { effectiveHolidays } from '../pricing.ts'
import { evaluateRecordedKey, displayChord, type ChordEvent } from './chords.ts'
import {
  Card, Chip, FoldSection, Group, Hint, Kbd, Note, PageHead, Row, Segmented, Switch,
} from './ui-kit.tsx'

/** 设置页注入面。 */
export interface SettingsSectionInjected {
  hooks: {
    /** 当前解析后的设置快照。 */
    live: SnapshotStore<ComposerUxSettings>
    /** 快捷指令本（真相在磁盘那份 quick-prompts.json；这里只是它的客户端快照）。 */
    book: SnapshotStore<QuickPromptBook>
    /** '' = 正常；'saving' = 正在写；其余 = 上一次的错误文案。 */
    bookStatus: SnapshotStore<string>
    /**
     * 设置写入的说明行：'' = 正常；其余是"被拒 / 写了但没生效"的原因。
     * 存在的意义就是让「点了没反应」这种故障至少说得出话（见 client.tsx 的 setField）。
     */
    writeNotice: SnapshotStore<string>
  }
  actions: {
    /** 写一个字段（键位为规范串，开关为布尔，尺寸为数字）。 */
    setField: (field: SettingsField, value: unknown) => void
    /** 清空一个字段（回落到 schema 默认）。 */
    clearField: (field: SettingsField) => void
    /** 全部恢复默认（清空用户覆盖，回落到 schema 默认；快捷指令另见 resetBook）。 */
    resetAll: () => void
    /** 整本写回（编辑器里的「保存修改」）。 */
    saveBook: (next: QuickPromptBook) => void
    /** 从磁盘重新读取（别的窗口改过时的兜底）。 */
    reloadBook: () => void
    /** 恢复内置 9 条（写回默认本）。 */
    resetBook: () => void
    /** 关掉顶部那条写入失败/未生效的说明。 */
    dismissNotice: () => void
    /** 清空结果框状态（磁盘上那份 + 当前框里这份）。 */
    clearDockState: () => void
  }
}

/**
 * 设置页组件的 props = 槽位持有方给的那点（`close`）+ 本插件自己注入的面。
 *
 * ⚠️ **这里故意逐项写出，不并 `PropsRuntime<'settings.section'>` 也不并 `InjectFace<…>`**：
 * 那两个类型都带 `{ [key: string]: any }` 的开放索引（本插件按能力探测标准 props 的地方才需要它），
 * 并进来就等于给任意 props 名开后门。2026-10-10 真机上炸的 `setField is not a function`
 * 就是这么漏过 tsc 的：设置页把 `setField` 当成槽位给的 props 用，而三版 DSH 的 slots 契约
 * 都只有 `close`。现在写错一个名字，`npx tsc --noEmit` 当场红。
 */
export type SettingsSectionProps = SettingsSectionOwnerProps & {
  /** 设置快照（注入面的 `hooks.live`，框架以 `useXxx` 形式合进 props）。 */
  useLive: <S>(selector: (value: ComposerUxSettings) => S, equal?: (a: S, b: S) => boolean) => S
  /** 快捷指令本的客户端快照。 */
  useBook: <S>(selector: (value: QuickPromptBook) => S, equal?: (a: S, b: S) => boolean) => S
  /** `''` = 正常；`saving` = 正在写；其余 = 上一次的错误文案。 */
  useBookStatus: <S>(selector: (value: string) => S, equal?: (a: S, b: S) => boolean) => S
  /** 设置写入的说明行。 */
  useWriteNotice: <S>(selector: (value: string) => S, equal?: (a: S, b: S) => boolean) => S
  /** 本插件在槽位注册时提供的动作面。 */
  actions: SettingsSectionInjected['actions']
}

// ── 行级小复合件 ───────────────────────────────────────────────────────────

/** 开关行：左文字 + 右开关（可选一枚动作按钮在开关左边）。 */
function ToggleRow(props: {
  label: string
  desc?: string
  hint?: string
  checked: boolean
  onChange: (next: boolean) => void
  /** 可选的动作按钮（例如「清空结果框状态」）。 */
  action?: { label: string; onClick: () => void }
}) {
  return (
    <Row title={props.label} desc={props.desc} hint={props.hint}>
      {props.action !== undefined && (
        <button type="button" className="dsh-ux-btn" onClick={props.action.onClick}>
          {props.action.label}
        </button>
      )}
      <Switch label={props.label} checked={props.checked} onChange={props.onChange} />
    </Row>
  )
}

/** 键位行：当前值胶囊 + 预设 + 录制 + 清除。 */
function KeyRow(props: {
  title: string
  desc: string
  value: string
  presets: readonly string[]
  conflict: (chord: string) => boolean
  onChange: (chord: string) => void
}) {
  const { title, desc, value, presets, conflict, onChange } = props
  const [recording, setRecording] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!recording) return
    const onKeyDown = (event: KeyboardEvent): void => {
      // 录制期间吞掉所有按键，避免污染输入框或页面。
      event.preventDefault()
      event.stopPropagation()
      if (event.isComposing) return
      const result = evaluateRecordedKey(event as unknown as ChordEvent)
      if (result.kind === 'ignore') return
      if (result.kind === 'cancel') {
        setRecording(false)
        setError(null)
        return
      }
      if (result.kind === 'clear') {
        setRecording(false)
        setError(null)
        onChange('')
        return
      }
      if (result.kind === 'reject') {
        setError(result.message)
        return
      }
      if (conflict(result.chord)) {
        setRecording(false)
        setError('发送与换行不能设为相同按键（可先给另一侧换键，再绑定该键）。')
        return
      }
      setRecording(false)
      setError(null)
      onChange(result.chord)
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => { window.removeEventListener('keydown', onKeyDown, true) }
  }, [recording, conflict, onChange])

  // 当前值就是某个预设时，选中态已经说明了一切 —— 不再额外摆一枚 Kbd（同一句话不说两遍）。
  // 只有"自定义录制出来的键"（不在预设里）才补一枚 Kbd 显示它。
  const custom = value !== '' && !presets.includes(value)
  return (
    <Row title={title} desc={desc} block>
      {custom && <Kbd>{displayChord(value)}</Kbd>}
      {!recording && (
        <Segmented
          small
          ariaLabel={`${title}：常用预设`}
          items={presets.map(preset => ({ id: preset, label: displayChord(preset) }))}
          value={value}
          onChange={chord => { setError(null); onChange(chord) }}
        />
      )}
      {!recording && value !== '' && (
        <button type="button" className="dsh-ux-btn" onClick={() => { setError(null); onChange('') }}>
          清除
        </button>
      )}
      <button
        type="button"
        className={recording ? 'dsh-ux-btn dsh-ux-btnOn' : 'dsh-ux-btn'}
        onClick={() => { setRecording(true); setError(null) }}
      >
        {recording ? '请按下新组合键…' : '自定义…'}
      </button>
      {recording && (
        <button type="button" className="dsh-ux-btn" onClick={() => { setRecording(false); setError(null) }}>
          取消
        </button>
      )}
      {error !== null && <span className="dsh-ux-hintError">{error}</span>}
    </Row>
  )
}

/** 文本字段行：标题 + 输入框（+ 可选动作按钮）。失焦或回车才落盘。 */
function TextFieldRow(props: {
  title: string
  desc: string
  value: string
  placeholder?: string
  maxLength: number
  onChange: (next: string) => void
  action?: { label: string; onClick: () => void; disabled?: boolean }
}) {
  const { title, desc, value, placeholder, maxLength, onChange, action } = props
  const [draft, setDraft] = useState(value)
  const focused = useRef(false)

  // 只在没有焦点时跟随外部值：写盘是异步往返，输入中同步会把用户正在打的字回滚。
  useEffect(() => {
    if (!focused.current) setDraft(value)
  }, [value])

  const commit = (): void => {
    if (draft === value) return
    onChange(draft.trim())
  }

  return (
    <Row title={title} desc={desc} block>
      <input
        type="text"
        className="dsh-ux-field"
        value={draft}
        placeholder={placeholder ?? ''}
        maxLength={maxLength}
        spellCheck={false}
        autoCorrect="off"
        autoCapitalize="off"
        onFocus={() => { focused.current = true }}
        onChange={event => { setDraft(event.target.value) }}
        onBlur={() => { focused.current = false; commit() }}
        onKeyDown={event => {
          if (event.key !== 'Enter') return
          event.preventDefault()
          commit()
          event.currentTarget.blur()
        }}
      />
      {action !== undefined && (
        <button
          type="button"
          className="dsh-ux-btn"
          disabled={action.disabled === true}
          onClick={action.onClick}
        >
          {action.label}
        </button>
      )}
    </Row>
  )
}

// ── 快捷指令编辑器 ────────────────────────────────────────────────────────

/**
 * 快捷指令编辑器（分类两级结构）。
 *
 * 编辑在**本地草稿**上做：草稿用 `prompt-book.ts` 那套纯函数改（与服务端同一套逻辑），
 * 只有点「保存修改」才整本写回 —— 否则每敲一个字就是一次 HTTP + 一次原子写。
 *
 * 保存后宿主会回读磁盘真实内容并覆盖本地快照，草稿跟着它走：于是「空正文的条目被
 * 净化丢弃」这类收窄会在界面上立刻显现，而不是等到下次打开设置才发现不一样。
 */
function QuickPromptsEditor(props: {
  book: QuickPromptBook
  status: string
  onSave: (next: QuickPromptBook) => void
  onReset: () => void
  onReload: () => void
}) {
  const [draft, setDraft] = useState<QuickPromptBook>(() => props.book)
  const [activeId, setActiveId] = useState(() => props.book.categories[0]?.id ?? '')
  const [dirty, setDirty] = useState(false)
  const [newName, setNewName] = useState('')
  /** 上一次保存时跳过空条目的说明（空串 = 无）。 */
  const [note, setNote] = useState('')

  // 本地没有未保存修改时跟随外部快照。
  useEffect(() => {
    if (dirty) return
    setDraft(props.book)
    if (!props.book.categories.some(category => category.id === activeId)) {
      setActiveId(props.book.categories[0]?.id ?? '')
    }
  }, [props.book, dirty, activeId])

  const edit = (next: QuickPromptBook): void => {
    setDirty(true)
    setDraft(next)
  }
  const current = draft.categories.find(category => category.id === activeId) ?? draft.categories[0]
  const counts = bookCounts(draft)
  const saving = props.status === 'saving'
  const failed = props.status !== '' && props.status !== 'saving'

  return (
    <div className="dsh-ux-stack">
      {/* 分类切换 + 新增 */}
      <div className="dsh-ux-inline">
        {draft.categories.map(category => (
          <button
            key={category.id}
            type="button"
            className={category.id === current?.id ? 'dsh-ux-btn dsh-ux-btnOn' : 'dsh-ux-btn'}
            onClick={() => { setActiveId(category.id) }}
          >
            {category.name}（{category.prompts.length}）
          </button>
        ))}
        <input
          type="text"
          className="dsh-ux-field"
          value={newName}
          placeholder="新分类名"
          maxLength={QUICK_CATEGORY_NAME_MAX}
          spellCheck={false}
          onChange={event => { setNewName(event.target.value) }}
          style={{ flex: '0 0 120px', width: 120 }}
        />
        <button
          type="button"
          className="dsh-ux-btn"
          disabled={draft.categories.length >= QUICK_CATEGORY_MAX}
          onClick={() => {
            edit(withCategoryAdded(draft, newName === '' ? DEFAULT_CATEGORY_NAME : newName))
            setNewName('')
          }}
        >
          + 分类
        </button>
      </div>

      {current === undefined && (
        <p className="dsh-ux-hintText">还没有分类。先加一个分类，再往里放条目。</p>
      )}

      {current !== undefined && (
        <>
          {/* 当前分类：改名 / 换位 / 删除 */}
          <div className="dsh-ux-inline">
            <input
              type="text"
              className="dsh-ux-field"
              value={current.name}
              aria-label="分类名"
              maxLength={QUICK_CATEGORY_NAME_MAX}
              spellCheck={false}
              onChange={event => { edit(withCategoryRenamed(draft, current.id, event.target.value)) }}
              style={{ flex: '0 0 160px', width: 160 }}
            />
            <button type="button" className="dsh-ux-btn" title="分类上移" onClick={() => { edit(withCategoryMoved(draft, current.id, -1)) }}>↑</button>
            <button type="button" className="dsh-ux-btn" title="分类下移" onClick={() => { edit(withCategoryMoved(draft, current.id, 1)) }}>↓</button>
            <button
              type="button"
              className="dsh-ux-btn"
              title="删除这个分类（连同它里面的条目）"
              onClick={() => { edit(withCategoryRemoved(draft, current.id)) }}
            >
              删除分类
            </button>
            <span className="dsh-ux-mini">{current.prompts.length} / {QUICK_PROMPT_MAX} 条</span>
          </div>

          {current.prompts.map(prompt => (
            <div key={prompt.id} className="dsh-ux-promptCard">
              <div className="dsh-ux-inline">
                <input
                  type="text"
                  className="dsh-ux-field"
                  value={prompt.label}
                  placeholder="名称，如：仅说明原因"
                  maxLength={QUICK_LABEL_MAX}
                  spellCheck={false}
                  onChange={event => { edit(withPromptPatched(draft, current.id, prompt.id, { label: event.target.value })) }}
                  style={{ flex: '0 0 160px', width: 160 }}
                />
                <InsertModeControl
                  label={prompt.label}
                  mode={insertModeOf(prompt)}
                  onChange={mode => { edit(withInsertMode(draft, prompt.id, mode)) }}
                />
                <span className="dsh-ux-push" />
                <button type="button" className="dsh-ux-btn" title="上移" onClick={() => { edit(withPromptMoved(draft, current.id, prompt.id, -1)) }}>↑</button>
                <button type="button" className="dsh-ux-btn" title="下移" onClick={() => { edit(withPromptMoved(draft, current.id, prompt.id, 1)) }}>↓</button>
                <button type="button" className="dsh-ux-btn" title="删除这条" onClick={() => { edit(withPromptRemoved(draft, current.id, prompt.id)) }}>删除</button>
              </div>
              <textarea
                className="dsh-ux-field dsh-ux-fieldArea"
                value={prompt.prompt}
                placeholder="提示词正文：点击该条目时插入输入框；标了「每次」则在发送时自动附加到消息末尾"
                maxLength={QUICK_TEXT_MAX}
                spellCheck={false}
                rows={Math.min(4, Math.max(2, Math.ceil(prompt.prompt.length / 46)))}
                onChange={event => { edit(withPromptPatched(draft, current.id, prompt.id, { prompt: event.target.value })) }}
              />
            </div>
          ))}

          {/* 列表最下边的「＋」：新建 / 把别的分类的条目移动到这里（与面板同一组件） */}
          <AddPromptRow
            book={draft}
            categoryId={current.id}
            onAdd={() => { edit(withPromptAdded(draft, current.id)) }}
            onMove={promptId => { edit(withPromptMovedToCategory(draft, promptId, current.id)) }}
          />
        </>
      )}

      <div className="dsh-ux-inline">
        <button
          type="button"
          className={dirty ? 'dsh-ux-btn dsh-ux-btnPrimary' : 'dsh-ux-btn'}
          disabled={!dirty || saving}
          onClick={() => {
            // 先把正文为空的条目剔掉**并说明**：净化端也会丢它们，但若让用户自己发现
            // 「我加的这条怎么没了」，那是一次说不清的静默丢失。
            const next: QuickPromptBook = {
              version: draft.version,
              categories: draft.categories.map(category => ({
                ...category,
                prompts: category.prompts.filter(prompt => prompt.prompt.trim() !== ''),
              })),
            }
            const skipped = counts.prompts - bookCounts(next).prompts
            setNote(skipped > 0 ? `已跳过 ${String(skipped)} 条正文为空的条目` : '')
            props.onSave(next)
            setDirty(false)
          }}
        >
          {saving ? '保存中…' : (dirty ? '保存修改' : '已保存')}
        </button>
        <button type="button" className="dsh-ux-btn" onClick={() => { props.onReload() }}>重新读取</button>
        <button type="button" className="dsh-ux-btn" onClick={() => { props.onReset() }}>恢复内置 9 条</button>
      </div>
      <p className="dsh-ux-mini">
        共 {counts.categories} 个分类 · {counts.prompts} 条 · 每次 {counts.always} 条 · 仅首次 {counts.first} 条
        {note === '' ? '' : ` · ${note}`}
        {failed ? ` · ${props.status}` : ''}
      </p>
    </div>
  )
}

// ── 默认终端 ──────────────────────────────────────────────────────────────

/**
 * 「默认终端」内容（Windows：把终端的 pwsh 换成 Git Bash）。
 *
 * 与其它栏的区别：状态、候选表、当前生效 shell 三项都是**宿主半**写的
 * （settings 里的 terminalStatus / terminalCandidates / terminalEffective，见 HOST_OWNED_FIELDS），
 * 这里只读展示；用户能改的只有「档位」与「路径」两项。
 */
function DefaultTerminalBody(props: {
  readonly settings: ComposerUxSettings
  readonly setField: (field: SettingsField, value: unknown) => void
}) {
  const { settings, setField } = props
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const candidates = settings.terminalCandidates

  if (settings.terminalEffective === 'unsupported') {
    return (
      <p className="dsh-ux-hintText">
        本插件只在 Windows 上接管终端（Windows 上 DSH 默认给模型的是 PowerShell）。当前平台不需要它，
        这里的设置不会生效。
      </p>
    )
  }

  /** 点「自动发现」：让宿主半重新扫一遍本机（浏览器碰不到文件系统）。 */
  const discover = async (): Promise<void> => {
    setBusy(true)
    setNote('')
    try {
      const response = await fetch(TERMINAL_API_PATH, { method: 'POST' })
      const parsed = await response.json() as { candidates?: unknown }
      const found = sanitizeTerminalCandidates(parsed.candidates)
      setNote(found.length === 0
        ? '没有找到可用的 bash（WSL 的 bash.exe 会被忽略，它按 Linux 规则解释路径）'
        : `找到 ${String(found.length)} 个候选，已列在下方`)
    } catch (error: unknown) {
      setNote(`自动发现失败：${error instanceof Error ? error.message : String(error)}`)
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      {settings.terminalMode !== 'pwsh' && (
        <TextFieldRow
          title="Git Bash 路径"
          desc="留空 = 用自动探测到的那一个（先找 git，再由同一个安装反推 bash）"
          value={settings.terminalBashPath}
          placeholder="留空 = 自动"
          maxLength={400}
          onChange={next => { setField(TERMINAL_BASH_PATH_FIELD, next) }}
          action={{ label: busy ? '探测中…' : '自动发现', onClick: () => { void discover() }, disabled: busy }}
        />
      )}
      {candidates.length > 0 && (
        <div className="dsh-ux-stack" style={{ paddingBottom: 10 }}>
          {candidates.map(candidate => (
            <button
              key={candidate.path}
              type="button"
              title={candidate.path}
              className={candidate.path === settings.terminalBashPath ? 'dsh-ux-btn dsh-ux-btnOn' : 'dsh-ux-btn'}
              style={{ justifyContent: 'flex-start', height: 'auto', padding: '6px 10px', textAlign: 'left', whiteSpace: 'normal', wordBreak: 'break-all' }}
              onClick={() => { setField(TERMINAL_BASH_PATH_FIELD, candidate.path) }}
            >
              {candidate.label}：{candidate.path}{candidate.explicit ? '（你填的）' : ''}
            </button>
          ))}
        </div>
      )}
      <Row title="宿主半的状态" desc={settings.terminalStatus === '' ? '等待宿主半探测…' : settings.terminalStatus} />
      {note !== '' && <p className="dsh-ux-hintText">{note}</p>}
      <Note label="换成 Git Bash 之后会发生什么">
        <p>
          模型看到的终端工具就叫 <strong>bash</strong>（命令按 bash/POSIX 写），PowerShell 那个工具
          会从它的工具列表里消失 —— 一个会话只面对一个终端工具。
        </p>
        <p>
          改档位会立刻重新下发给正在跑的会话。但会话历史里可能还留着旧工具名：如果哪儿报了
          unknown tool 之类的错，让模型改用 bash 重试即可，不影响会话本身。
        </p>
        <p>
          只对 Windows 生效；WSL 的 bash.exe 会被主动排除（它把 D:\ 这类路径解释成 /mnt/d，与模型手里的
          Windows 工作目录不兼容）。沙箱、审批、超时与输出截断的行为与 DSH 自带终端一致。
        </p>
      </Note>
    </>
  )
}

// ── 重启 DSH ──────────────────────────────────────────────────────────────

/**
 * 「重启 DSH」：抬头右端一枚按钮 + 抬头正下方的确认条。
 *
 * 机制（宿主半，见 `src/restart.ts`）照搬插件市场：分离一个 node 助手进程 → 自己退出 →
 * 助手等端口真的空出来 → 用隐藏控制台的 PowerShell 起新宿主 → 20 秒内确认端口有人监听。
 * 界面这一侧只管三件事：**两步确认**、把"会怎么重启 / 有几个会话在跑"说清楚、
 * 重启后靠 `boot` 号变了判断新进程真的起来了，然后刷新页面。
 *
 * 为什么是两步确认而不是市场那样一点就走：市场那枚按钮只出现在「有待重启的东西」的横幅里
 * （那一刻你手里没别的事），而这枚常驻在抬头，任何时候都能点到 —— 包括你正跑着一轮长生成。
 */

/** 宿主半告诉界面的事实。 */
interface RestartFacts {
  /** 当前有几个会话在跑（重启会把它们打断）。 */
  readonly running: number
  /** 会怎么重启（重放用的命令，给用户看一眼）。 */
  readonly command: string
  /** 诊断日志落点（失败时告诉用户去哪看）。 */
  readonly logHint: string
  /** 非 null = 这个宿主不该被从界面里杀掉（调试器 / systemd）。 */
  readonly blocked: string | null
  /** 这次启动的标识；null = 宿主半还是 0.5.0 之前那版（没有这个字段）。 */
  readonly boot: string | null
}

type RestartStage = 'idle' | 'asking' | 'restarting' | 'failed'

interface RestartController {
  readonly stage: RestartStage
  readonly detail: string
  readonly blocked: string | null
  ask(): void
  confirm(): void
  cancel(): void
}

/** 最多等 60 秒：新宿主起来约 7 秒，但慢了也不该让用户对着"正在重启"无限干等。 */
const RESTART_WAIT_MS = 60_000
/** 轮询间隔（对齐插件市场：1.5 秒问一次状态）。 */
const RESTART_POLL_MS = 1_500

/** 「不该从界面里杀掉」的原因文案。 */
function blockedText(blocked: string): string {
  if (blocked === 'debugger') {
    return '这个宿主正被调试器附着：从界面里杀掉它只会连调试会话一起丢掉，请从 IDE 或终端停止它再启动。'
  }
  if (blocked.startsWith('supervised:')) {
    return `这个宿主由 ${blocked.slice('supervised:'.length)} 当服务在跑，重启该归它管`
      + '（它会连同整个 cgroup 一起收掉，插件自己重启只会让服务再也起不来）。'
  }
  return `这个宿主当前不允许从界面重启（${blocked}）。`
}

/** 重启按钮的状态机：读状态 → 确认 → 排重启 → 等新进程。 */
function useRestart(): RestartController {
  const [stage, setStage] = useState<RestartStage>('idle')
  const [detail, setDetail] = useState('')
  const [blocked, setBlocked] = useState<string | null>(null)

  /** 读宿主半的状态；`{ error }` = 读不到（HTTP 失败 / 连接断了）。 */
  const readFacts = async (): Promise<RestartFacts | { error: string }> => {
    const response = await fetch(RESTART_API_PATH, {
      cache: 'no-store',
      headers: { [RESTART_CSRF_HEADER]: RESTART_CSRF_VALUE },
    })
    if (!response.ok) return { error: `HTTP ${String(response.status)}` }
    const parsed = await response.json() as Record<string, unknown>
    return {
      running: typeof parsed.running === 'number' ? parsed.running : 0,
      command: typeof parsed.command === 'string' ? parsed.command : '',
      logHint: typeof parsed.logHint === 'string' ? parsed.logHint : '',
      blocked: typeof parsed.blocked === 'string' ? parsed.blocked : null,
      boot: typeof parsed.boot === 'string' ? parsed.boot : null,
    }
  }

  /** 等新进程起来：`boot` 号一变就刷新页面。 */
  const awaitNewBoot = async (previousBoot: string | null, logHint: string): Promise<void> => {
    const deadline = Date.now() + RESTART_WAIT_MS
    while (Date.now() < deadline) {
      await new Promise<void>(done => { setTimeout(done, RESTART_POLL_MS) })
      try {
        const facts = await readFacts()
        if ('error' in facts) continue
        // 旧版宿主没有 boot 字段：只要拿到任何一个号，就说明新进程已经接管了这个端口。
        if (facts.boot !== null && facts.boot !== previousBoot) {
          location.reload()
          return
        }
      } catch {
        // 新进程还没起来（连接被拒）：正常，继续等。
      }
    }
    setStage('failed')
    setDetail('等了 60 秒也没等到新进程。请手动运行 restart-webui.bat 重启一次。'
      + (logHint === '' ? '' : `宿主半的诊断日志在 ${logHint}。`))
  }

  /** 第一步：读"会怎么重启、现在有几个会话在跑"。 */
  const ask = (): void => {
    setStage('asking')
    setDetail('正在读取重启方式…')
    void (async () => {
      try {
        const facts = await readFacts()
        if ('error' in facts) {
          setStage('failed')
          setDetail(`读不到重启状态（${facts.error}）—— 宿主半可能还没换到带这条路由的版本，`
            + '请先手动运行一次 restart-webui.bat。')
          return
        }
        setBlocked(facts.blocked)
        if (facts.blocked !== null) {
          setStage('failed')
          setDetail(blockedText(facts.blocked))
          return
        }
        setStage('asking')
        // 宿主半没有 boot 字段 = 还是上一版（新路由要重启后才加载）。这时如实说明：
        // 这一次会走旧机制，而且重启之后按钮才变成新版 —— 别让用户以为没生效。
        setDetail((facts.boot === null
          ? '宿主半还是上一版：这次重启会走旧机制（写脚本 + 自己退出），重启之后按钮就是新版了。'
          : `重启方式：${facts.command}。`)
          + `当前有 ${String(facts.running)} 个会话在跑 —— 重启会打断它们（包括正在生成的那一轮）。`)
      } catch (error: unknown) {
        setStage('failed')
        setDetail(`读不到重启状态：${error instanceof Error ? error.message : String(error)}`)
      }
    })()
  }

  /** 第二步：确认后让宿主半排重启，然后等新进程。 */
  const confirm = (): void => {
    setStage('restarting')
    setDetail('已发出重启请求 —— 正在等新进程起来（这个页面会自己回来）…')
    void (async () => {
      let previousBoot: string | null = null
      let logHint = ''
      try {
        const before = await readFacts()
        if (!('error' in before)) {
          previousBoot = before.boot
          logHint = before.logHint
        }
      } catch {
        // 读不到也无所谓：下面的轮询只需要"号变了"这一个条件。
      }
      try {
        const response = await fetch(RESTART_API_PATH, {
          method: 'POST',
          headers: { 'content-type': 'application/json', [RESTART_CSRF_HEADER]: RESTART_CSRF_VALUE },
          body: '{}',
        })
        const parsed = await response.json() as { ok?: boolean; error?: string }
        if (response.status !== 202 && parsed.ok !== true) {
          setStage('failed')
          setDetail(`重启没成功：${parsed.error ?? `HTTP ${String(response.status)}`}`
            + ' —— 请手动运行 restart-webui.bat。')
          return
        }
      } catch {
        // 宿主可能死在响应发完之前：那不是失败，继续等新进程。
      }
      // 0.15.0：进入**独立重启屏** —— 它自己轮询（等旧进程下线、等新 boot 号回来），
      // 恢复后带 ?restarted=1 自动刷新，刷新页面/多标签也有 localStorage 兜底。
      // 宿主半还是上一版（读不到 boot 号）时退回老办法：新屏判断不了"新进程回来了"。
      if (previousBoot === null) {
        await awaitNewBoot(previousBoot, logHint)
        return
      }
      enterRestartScreen({ oldBoot: previousBoot, logPath: logHint })
    })()
  }

  const cancel = (): void => {
    setStage('idle')
    setDetail('')
  }

  return { stage, detail, blocked, ask, confirm, cancel }
}

/** 页头右端的「重启 DSH」（在 GitHub 链接左边）。 */
function RestartButton({ restart }: { readonly restart: RestartController }) {
  const busy = restart.stage === 'restarting' || restart.stage === 'asking'
  const blocked = restart.blocked
  return (
    <button
      type="button"
      className="dsh-ux-btnQuiet"
      disabled={busy || blocked !== null}
      title={blocked === null
        ? '重启 DSH：让宿主半的新代码（默认终端、键位 schema）生效。点一下会先让你确认一次。'
        : blockedText(blocked)}
      onClick={() => { restart.ask() }}
    >
      {restart.stage === 'restarting' ? '重启中…' : '重启 DSH'}
    </button>
  )
}

/**
 * 页头右端的「刷新」。
 *
 * 为什么值得有一枚：插件的**客户端半**（设置页 / 右键菜单 / 键位拦截 / 快捷指令面板）
 * 是随页面 bundle 走的，改完只要重新加载页面就生效，**根本不需要重启宿主**。
 * 而「重启 DSH」在官方安装的桌面版里不可能生效 —— 宿主是 Electron 应用，
 * 重放不出可用的启动命令。于是"想让改动生效"这件事在桌面版里就没了下手处，
 * 这枚按钮补的正是这个缺口。
 *
 * 它只做一件事：`reloadCurrentPage()`（即 `location.reload()`）。不发请求、不碰宿主、**不打断正在跑的会话**。
 */
function RefreshButton({ busy }: { readonly busy: boolean }) {
  return (
    <button
      type="button"
      className="dsh-ux-btnQuiet"
      disabled={busy}
      title="刷新页面：让插件客户端半的新代码（设置页 / 右键菜单 / 键位 / 快捷指令面板）生效。不重启 DSH、不打断正在跑的会话。"
      onClick={() => { reloadCurrentPage() }}
    >
      刷新
    </button>
  )
}

/** 页头正下方的确认条（市场那个「N 项变更需重启」横幅的位置）。 */
function RestartBanner({ restart }: { readonly restart: RestartController }) {
  if (restart.stage === 'idle') return null
  const failed = restart.stage === 'failed'
  return (
    <div className={failed ? 'dsh-ux-banner dsh-ux-bannerError' : 'dsh-ux-banner'} role="status">
      <span className="dsh-ux-bannerText">{restart.detail}</span>
      {restart.stage === 'asking' && (
        <span className="dsh-ux-bannerActions">
          <button type="button" className="dsh-ux-btn dsh-ux-btnPrimary" onClick={() => { restart.confirm() }}>
            确认重启
          </button>
          <button type="button" className="dsh-ux-btn" onClick={() => { restart.cancel() }}>
            取消
          </button>
        </span>
      )}
      {failed && (
        <span className="dsh-ux-bannerActions">
          <button type="button" className="dsh-ux-btn" onClick={() => { restart.cancel() }}>
            知道了
          </button>
        </span>
      )}
    </div>
  )
}

// ── 设置页主体 ────────────────────────────────────────────────────────────

export function SettingsSection({ useLive, useBook, useBookStatus, useWriteNotice, actions }: SettingsSectionProps) {
  const settings = useLive(item => item)
  const book = useBook(item => item)
  const bookStatus = useBookStatus(item => item)
  /** '' = 写入正常；其余是"被拒 / 写了但运行时没变"的说明（见 client.tsx 的 setField）。 */
  const writeNotice = useWriteNotice(item => item)
  const [conflict, setConflict] = useState<string | null>(null)
  // 重启按钮在页头、确认条在页头正下方 —— 两处要读同一份状态，所以状态提到这一层。
  const restart = useRestart()
  /**
   * 同时只开一栏：八栏全展开会立刻变回读不完的长页。
   * `null` = 全收起（每次打开设置页都是这个状态，不记忆）。
   */
  const [openKey, setOpenKey] = useState<string | null>(null)
  const fold = (id: string) => ({
    open: openKey === id,
    onToggle: () => { setOpenKey(current => (current === id ? null : id)) },
  })
  /**
   * 各栏各自的开关状态（总开关 + 栏开关）。
   *
   * 单项都走 `activeSections` 而不是在这里各写一遍 `settings.enabled && …`：
   * 漏掉总闸是这套两层级开关最容易犯的错，判据只能有一处。
   */
  const sections = activeSections(settings)
  // 「自启动」：开关的真相在注册表里（宿主读），这里只持有"读到的那一份"。
  const [autostartEnabled, setAutostartEnabled] = useState(false)
  const autostart = useAutostart(setAutostartEnabled)

  const setKey = (side: 'send' | 'newline', chord: string): void => {
    const other = side === 'send' ? settings.newlineKey : settings.sendKey
    if (chord !== '' && chord === other) {
      setConflict(chord)
      return
    }
    setConflict(null)
    actions.setField(side === 'send' ? 'sendKey' : 'newlineKey', chord)
  }

  const conflictHint = conflict !== null
    ? `「${displayChord(conflict)}」已被另一侧占用，请先为另一侧选择其它按键。`
    : null

  const keySummary = `${displayChord(settings.sendKey)} · ${displayChord(settings.newlineKey)}`
  // 尺寸没存过时（全新 profile 就是这种）不能把 `undefined×undefined` 摆出来。
  const panelSize = typeof settings.panelWidth === 'number' && typeof settings.panelHeight === 'number'
    ? `${settings.panelWidth}×${settings.panelHeight}`
    : '官方默认'
  const panelSummary = `边缘缩放${settings.panelResize ? '开' : '关'} · ${panelSize}`
  /** 左侧「全局面板」的折叠状态（插件自有存储，见 nav-fold-store.ts）。 */
  const navFold = useNavFold()
  const quickCounts = bookCounts(book)
  const tierLabel = OPTIMIZER_TIERS.find(item => item.id === settings.optimizerTier)?.label ?? '高级'
  const quickSummary = `${quickCounts.prompts} 条 · ${quickCounts.categories} 分类 · ${tierLabel}`
  // 终端栏的概览：直接复用宿主半写回来的状态（'已生效：…' / '没找到可用的 bash' 这类）。
  const terminalSummary = sections.terminal === false
    ? (settings.terminalMode === 'pwsh' ? '保持 PowerShell' : '打开后接管终端')
    : settings.terminalEffective === 'unsupported'
      ? '非 Windows：不需要'
      : settings.terminalMode === 'pwsh'
        ? 'PowerShell'
        : (settings.terminalEffective === 'bash' ? 'Git Bash' : 'PowerShell（未接管）')
  // 金额栏的概览：用户扫一眼就知道"我到底有没有覆盖过价、节假日改没改、价目同步过没有"。
  const costSummary = (() => {
    const models = settings.priceOverrides === undefined ? [] : Object.keys(settings.priceOverrides)
    const price = models.length === 0 ? '官方刊例价' : `覆盖 ${models.length} 个模型`
    const holidays = effectiveHolidays(settings.peakHolidays, settings.syncedPrices?.holidays)
    const holidayText = holidays.source === 'manual'
      ? ` · 自定义 ${holidays.days.length} 天`
      : holidays.source === 'auto'
        ? ` · 节假日自动 ${holidays.autoCount} 天`
        : ''
    const synced = settings.syncedPrices
    const count = synced?.modelsDevCount
    const sync = count === undefined
      ? (synced?.eras === undefined || synced.eras.length === 0 ? '' : ` · 已同步 ${synced.eras.length} 档`)
      : ` · 第三方 ${count} 个模型`
    return `${price}${holidayText}${sync}`
  })()

  return (
    <div className="dsh-ux-settings">
      <PageHead
        title="输入体验"
        desc="dsh-composer-ux · 输入框键位、快捷指令、侧边栏与用量费用"
        actions={(
          <>
            <RefreshButton busy={restart.stage === 'restarting' || restart.stage === 'asking'} />
            <RestartButton restart={restart} />
            <a className="dsh-ux-link" href={REPO_URL} target="_blank" rel="noreferrer noopener" title="在 GitHub 上查看这个插件（新标签打开）">
              GitHub ↗
            </a>
            <a className="dsh-ux-link" href={SITE_URL} target="_blank" rel="noreferrer noopener" title="打开 DSH 官网（新标签）">
              官网 ↗
            </a>
          </>
        )}
      />
      {/*
        0.23.1：确认条**必须在页头正下方**（用户 2026-10-15 的截图：点上面的按钮、确认条在
        所有卡片之后冒出来，离得太远；重启会打断正在跑的会话，这条确认不能让人找不到）。
      */}
      <RestartBanner restart={restart} />

      {/* 总开关：全页唯一一张卡。关掉时下面四组整体不渲染（与本页保留用于重新开启）。 */}
      <Card>
        <div className="dsh-ux-heroRow">
          <div>
            <h2 className="dsh-ux-heroName">启用输入增强</h2>
            <p className="dsh-ux-heroDesc">
              键位、快捷指令、右键菜单、面板缩放与用量显示的总开关。
              关闭后输入框恢复 DSH 原生行为，所有设置值保留。
            </p>
          </div>
          <Switch
            label="启用输入增强"
            checked={settings.enabled}
            onChange={next => { actions.setField(ENABLED_FIELD, next) }}
          />
        </div>
      </Card>

      {/*
        写入失败 / 写了但没生效的说明条：**留在最上面**（紧跟总开关）。
        它的触发点是下面各栏里的开关；拨了没反应时必须有话说（判据见 client.tsx 的 setField）。
      */}
      {writeNotice !== '' && (
        <div className="dsh-ux-banner dsh-ux-bannerError" role="status" style={{ marginTop: 12 }}>
          <span className="dsh-ux-bannerText">设置未生效：{writeNotice}</span>
          <span className="dsh-ux-bannerActions">
            <button type="button" className="dsh-ux-btn" onClick={() => { actions.dismissNotice() }}>
              知道了
            </button>
          </span>
        </div>
      )}

      {settings.enabled && (<>
        {/* ══ 输入 ══════════════════════════════════════════════════════════ */}
        <Group title="输入">
          <FoldSection
            name="键位"
            summary={keySummary}
            state={sections.keys ? 'on' : 'off'}
            hint="只管输入框里的发送与换行。未绑定的 Enter 系按键不会触发发送或换行；中文输入法组合期间不受影响。"
            toggle={{
              checked: sections.keys,
              onChange: next => { actions.setField(KEYS_ENABLED_FIELD, next) },
            }}
            {...fold('keys')}
          >
            <KeyRow
              title="发送键"
              desc="按下后发送当前输入"
              value={settings.sendKey}
              presets={SEND_PRESETS}
              conflict={chord => chord !== '' && chord === settings.newlineKey}
              onChange={chord => { setKey('send', chord) }}
            />
            <KeyRow
              title="换行键"
              desc="按下后在输入框内换行"
              value={settings.newlineKey}
              presets={NEWLINE_PRESETS}
              conflict={chord => chord !== '' && chord === settings.sendKey}
              onChange={chord => { setKey('newline', chord) }}
            />
            {conflictHint !== null && <p className="dsh-ux-hintError">{conflictHint}</p>}
            <Row title="恢复默认" desc="清空本插件写入的所有设置（快捷指令清单另见下一栏）">
              <button type="button" className="dsh-ux-btn" onClick={() => { setConflict(null); actions.resetAll() }}>
                恢复默认
              </button>
            </Row>
            <Note label="键位规则与自定义">
              <p>
                支持常用预设，也可以点「自定义…」后直接按下任意组合键录制（Esc 取消，Backspace 清除）。
              </p>
              <p>
                未绑定的 Enter 系按键<strong>不会</strong>触发发送或换行；Ctrl+Enter / ⌘+Enter 未被绑定时
                保留原「加速提交」行为；中文输入法组合期间不受影响。
              </p>
            </Note>
          </FoldSection>

          <FoldSection
            name="快捷指令"
            summary={quickSummary}
            state={sections.quick ? 'on' : 'off'}
            hint="这里管清单内容与优化规则；输入框工具行里那个按钮只是入口。"
            toggle={{
              checked: sections.quick,
              onChange: next => { actions.setField(QUICK_ENABLED_FIELD, next) },
            }}
            {...fold('quick')}
          >
            <Row
              title="优化强度"
              desc={OPTIMIZER_TIERS.find(item => item.id === settings.optimizerTier)?.hint ?? ''}
            >
              <Segmented
                items={OPTIMIZER_TIERS}
                value={settings.optimizerTier}
                onChange={tier => { actions.setField(OPTIMIZER_TIER_FIELD, tier) }}
                ariaLabel="优化强度"
              />
            </Row>
            <ToggleRow
              label="携带会话上下文"
              desc="把当前会话最近的往来（各 4 条、共约 1600 字）一并交给模型消歧义"
              hint="只发给你自己配置的那条模型路由；它只用于理解，不能当引文依据。"
              checked={settings.optimizerContext}
              onChange={next => { actions.setField(OPTIMIZER_CONTEXT_FIELD, next) }}
            />
            <ToggleRow
              label="记录每轮优化台账"
              desc="往 optimize-log.jsonl 追加一条元数据：档位、字数、条目数、丢弃数、耗时、成败"
              hint="只记数字与原因，不记一个字原文。看：node scripts/recap.mjs；清空：--clear"
              checked={settings.optimizerLedger}
              onChange={next => { actions.setField(OPTIMIZER_LEDGER_FIELD, next) }}
            />
            <ToggleRow
              label="重启后保留结果框"
              desc="结果存进 optimize-dock.json，下次启动或刷新页面时恢复"
              hint="这份文件里有内容（与 quick-prompts.json 同性质）；只记元数据的是上面那条逐轮台账。"
              checked={settings.optimizeKeepDock}
              onChange={next => { actions.setField(OPTIMIZE_KEEP_DOCK_FIELD, next) }}
              action={{ label: '清空', onClick: actions.clearDockState }}
            />
            <ToggleRow
              label="允许只读查证项目文件"
              desc="解释层可以调 read / glob / grep 看一眼项目（限本会话目录、只读、限次）"
              hint="查到的内容不能当引文：条目的引文仍必须出自你的原话，装配层会逐条校验。"
              checked={settings.optimizeReadTools}
              onChange={next => { actions.setField(OPTIMIZE_READ_TOOLS_FIELD, next) }}
            />
            <Row title="每档提示词" desc="改了哪一档就只影响哪一档；「恢复默认」= 清空当前档的自定义" block top>
              <div style={{ width: '100%' }} className="dsh-ux-stack">
                <OptimizerPromptEditor
                  tier={settings.optimizerTier}
                  value={settings[optimizerPromptFieldOf(settings.optimizerTier) as keyof ComposerUxSettings] as string}
                  onChange={next => { actions.setField(optimizerPromptFieldOf(settings.optimizerTier) as SettingsField, next) }}
                />
              </div>
            </Row>
            <Row title="快速指令清单" desc="分类、条目与「怎么附加」都在这里改；内置 9 条可以直接用" block top>
              <div style={{ width: '100%' }}>
                <QuickPromptsEditor
                  book={book}
                  status={bookStatus}
                  onSave={next => { actions.saveBook(next) }}
                  onReload={() => { actions.reloadBook() }}
                  onReset={() => { actions.resetBook() }}
                />
              </div>
            </Row>
            <Note label="这一栏怎么工作">
              <p>
                输入框工具行里那个「快捷指令」按钮点开就是这份清单：点条目把内容插入输入框。
                每条右侧的三选一决定<strong>发送时怎么附加</strong>：「关」= 只插入不附加；
                「每次」= 每次发送都附加到消息<strong>末尾</strong>；「仅首次」= 只在<strong>这个会话的第一条消息</strong>
                上附加（之后不再附加，刷新页面也不会重复）。多条按列表顺序拼接，输入框里不提前显示。
              </p>
              <p>
                「优化提示词」会用另一个 AI 把输入框里的话整理成一条能直接发出去的清晰指令，结果直接写回输入框
                （Ctrl+Z 可还原），不污染当前对话、也不占你的对话轮次。0.6.0 起它不再"自由改写"：它只能产出
                <strong>能指回你原话某一句话</strong>的条目，宿主逐条做字面比对，对不上就丢掉那一条并在状态行记账
                —— 所以"替你发明一条你没说过的需求"在结构上做不到。
              </p>
              <p>
                数据存在 <code>~/.dsh/quick-prompts.json</code>（与会话、项目无关，可单独备份或手工编辑，
                改完点「重新读取」即可加载）。
              </p>
            </Note>
          </FoldSection>
        </Group>

        {/* ══ 界面 ══════════════════════════════════════════════════════════ */}
        <Group title="界面">
          <FoldSection
            name="设置面板"
            summary={panelSummary}
            state={sections.panel ? 'on' : 'off'}
            hint="只管这个设置面板的大小与边缘缩放。导航列的滚动由 DSH 官方负责，本插件不介入。"
            toggle={{
              checked: sections.panel,
              onChange: next => { actions.setField(PANEL_ENABLED_FIELD, next) },
            }}
            {...fold('panel')}
          >
            <ToggleRow
              label="边缘缩放"
              desc="把鼠标移到设置面板的边或角上拖动即可改变大小，尺寸会记住"
              checked={settings.panelResize}
              onChange={next => { actions.setField(PANEL_RESIZE_FIELD, next) }}
            />
            <Row title="尺寸预设" desc="挑一个就写进设置；下次打开面板保持这个大小">
              <button
                type="button"
                className="dsh-ux-btn"
                onClick={() => { actions.clearField(PANEL_WIDTH_FIELD); actions.clearField(PANEL_HEIGHT_FIELD) }}
              >
                默认
              </button>
              <button
                type="button"
                className={settings.panelWidth === 640 && settings.panelHeight === 600 ? 'dsh-ux-btn dsh-ux-btnOn' : 'dsh-ux-btn'}
                onClick={() => {
                  actions.setField(PANEL_WIDTH_FIELD, 640)
                  actions.setField(PANEL_HEIGHT_FIELD, 600)
                }}
              >
                紧凑 640×600
              </button>
              <button
                type="button"
                className={settings.panelWidth === 1040 && settings.panelHeight === 760 ? 'dsh-ux-btn dsh-ux-btnOn' : 'dsh-ux-btn'}
                onClick={() => {
                  actions.setField(PANEL_WIDTH_FIELD, 1040)
                  actions.setField(PANEL_HEIGHT_FIELD, 760)
                }}
              >
                宽敞 1040×760
              </button>
            </Row>
            <Note label="面板尺寸怎么算">
              <p>「默认」= 清空这两项，回落到宿主自己的宽度；拖动边缘得到的值会直接写进设置。</p>
              <p>导航列的滚动由 DSH 官方的设置页自己负责，本插件不再介入。</p>
            </Note>
          </FoldSection>

          <FoldSection
            name="侧边栏"
            summary={NAV_FOLD_MODES.find(mode => mode.id === navFold.mode)?.label ?? '不折叠'}
            hint="折叠的是左侧那一组入口（插件 / 自动化任务 / 上下文洞察 / MCP连接器 / 更多）与底部区。会话列表不受影响，DSH 自带的「收起侧边栏」也不受影响。"
            {...fold('nav')}
          >
            <Row title="全局面板" desc="那一组入口怎么摆">
              <Segmented
                ariaLabel="全局面板折叠形态"
                items={NAV_FOLD_MODES.map(mode => ({
                  id: mode.id,
                  label: mode.label,
                  hint: mode.id === 'off'
                    ? '保持 DSH 原样'
                    : mode.id === 'bar'
                      ? '收成一条「全局面板」，点一下展开'
                      : '只留一行图标，悬停出名字',
                }))}
                value={navFold.mode}
                onChange={mode => { void saveNavFold({ mode }) }}
              />
            </Row>
            <Row
              title="打开时"
              desc={navFold.mode === 'off'
                ? '形态是「不折叠」，这里不起作用'
                : '总是收起（不记住展开）：点折叠条可临时展开，重开 DSH 又回到收起'}
            >
              <Chip state={navFold.collapsed ? 'on' : 'plain'}>
                {navFold.collapsed ? '收起中' : '临时展开'}
              </Chip>
            </Row>
            <Row title="底部区" desc="账号行与插件塞在这里的卡片（比如今日消耗金额）；打开时总是收起">
              <Chip state={navFold.footerCollapsed ? 'on' : 'plain'}>
                {navFold.footerCollapsed ? '收起中' : '临时展开'}
              </Chip>
            </Row>
            <Note label="侧边栏折叠的边界">
              <p>折叠的只是「全局面板」那一组入口和底部区；**会话列表**、工作区列表、搜索与新建按钮一律不碰。</p>
              <p>展开是临时的：重开 DSH 会回到收起。两个运行时共享同一份状态文件。</p>
            </Note>
          </FoldSection>

          <FoldSection
            name="统计行"
            summary={`${HIT_DIGITS} 位小数`}
            state={sections.stats ? 'on' : 'off'}
            hint="只改输入框下面那一行文字的小数位数（连它的无障碍名字一起改）；每轮用量弹窗保持官方原样。"
            toggle={{
              checked: sections.stats,
              onChange: next => { actions.setField(STATS_ENABLED_FIELD, next) },
            }}
            {...fold('stats')}
          >
            <Row title="当前口径" desc="缓存读 ÷（未缓存输入 + 缓存读 + 缓存写），与官方一致">
              <Chip state="on">缓存命中 {HIT_DIGITS} 位小数</Chip>
            </Row>
            <Note label="为什么要多给几位小数">
              <p>
                输入框下方那行用量统计里的「缓存命中 xx%」。官方平时给整数（「缓存命中 12%」），
                只在「整数四舍五入会把没满说成满」时才自动多给几位（「99.95%」）。
              </p>
              <p>
                打开后常态给 {HIT_DIGITS} 位小数（「缓存命中 12.346%」），并<strong>沿用官方那条不撒谎的规则</strong>：
                一旦 {HIT_DIGITS} 位小数会凑成「100.000%」就继续加位，宁可显示「99.9999%」，
                也不把「差一点」说成「满」。
              </p>
              <p>关掉开关，本插件会把官方那一版原样写回去。</p>
            </Note>
          </FoldSection>
        </Group>

        {/* ══ 费用 ══════════════════════════════════════════════════════════ */}
        <Group title="费用">
          <FoldSection
            name="金额"
            summary={costSummary}
            hint="只影响本插件显示的费用估算，不改账单；留空＝沿用官方价。峰谷按每笔用量发生时刻的档结算。"
            {...fold('cost')}
          >
            <CostCardBody settings={settings} setField={actions.setField} clearField={actions.clearField} />
          </FoldSection>
        </Group>

        {/* ══ 系统 ══════════════════════════════════════════════════════════ */}
        <Group title="系统">
          <FoldSection
            name="默认终端"
            summary={terminalSummary}
            state={sections.terminal ? 'on' : 'off'}
            hint="只在 Windows 上接管。换档会立刻重新下发给正在跑的会话，但会话历史里可能还留着旧工具名。"
            toggle={{
              checked: sections.terminal,
              onChange: next => { actions.setField(TERMINAL_ENABLED_FIELD, next) },
            }}
            controls={(
              <Segmented
                small
                items={TERMINAL_MODES}
                value={settings.terminalMode}
                onChange={mode => { actions.setField(TERMINAL_MODE_FIELD, mode) }}
                ariaLabel="终端工具"
              />
            )}
            {...fold('terminal')}
          >
            <DefaultTerminalBody settings={settings} setField={actions.setField} />
          </FoldSection>

          <FoldSection
            name="自启动"
            summary={autostart.state?.supported === false
              ? '仅 Windows'
              : autostartEnabled ? '已开启' : '已关闭'}
            state={autostartEnabled ? 'on' : 'off'}
            hint="以注册表为准：这里显示的是宿主当前读到的状态，不是上次点了什么。两个运行时各写各的启动项，互不覆盖。"
            toggle={{
              checked: autostartEnabled,
              disabled: autostart.state?.supported === false,
              onChange: next => { autostart.set(next) },
            }}
            {...fold('autostart')}
          >
            <AutostartCard view={autostart} />
          </FoldSection>

          <FoldSection
            name="自检"
            summary="把插件各处状态摊成一张表"
            hint="只读取、不改任何设置；表里的每一行都能在源码里找到对应位置。"
            {...fold('doctor')}
          >
            <DoctorCard />
          </FoldSection>
        </Group>
      </>)}
    </div>
  )
}
