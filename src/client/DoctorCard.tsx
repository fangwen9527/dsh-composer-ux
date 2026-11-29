/**
 * 「自检」（0.22.0，借鉴 dsh-ops 的 status/probe；0.30.0 改成表格式）。
 *
 * 为什么要有它：本插件的状态散在五处（设置页写入说明、面板提示、宿主日志、设置文档、
 * 以及"点了没反应"这种什么都不说的情况）。排障时没有一处能一次看全。
 * 这里点一下就拿到宿主半那份报告（路由见 settings-contract 的 DOCTOR_API_PATH）。
 *
 * 0.30.0：报告改成三列表格（标记 / 名称 / 详情），级别只影响标记那一小格的颜色 ——
 * 原来整行都染色，八行读下来是一片花花绿绿，反而看不出哪一行真的有问题。
 */
import { useCallback, useState } from 'react'
import { DOCTOR_API_PATH } from '../settings-contract.ts'
import { Note } from './ui-kit.tsx'

/** 报告里的一行（与宿主半 doctor.ts 的 DoctorRow 同形）。 */
export interface DoctorRow {
  readonly id: string
  readonly label: string
  readonly level: 'ok' | 'info' | 'warn' | 'fail'
  readonly detail: string
}

type State =
  | { readonly kind: 'idle' }
  | { readonly kind: 'loading' }
  | { readonly kind: 'ok'; readonly rows: readonly DoctorRow[] }
  | { readonly kind: 'error'; readonly message: string }

const LEVEL_COLOR: Record<DoctorRow['level'], string> = {
  ok: 'var(--dsw-alias-label-tertiary)',
  info: 'var(--dsw-alias-label-tertiary)',
  warn: 'var(--dsw-alias-state-warn-primary)',
  fail: 'var(--dsw-alias-state-error-primary)',
}

const LEVEL_MARK: Record<DoctorRow['level'], string> = { ok: '✓', info: '·', warn: '!', fail: '✗' }

/** 把服务端返回的行收窄成安全形状（坏行直接丢掉，不渲染 undefined）。 */
function sanitizeRows(value: unknown): readonly DoctorRow[] {
  if (!Array.isArray(value)) return []
  const levels: readonly string[] = ['ok', 'info', 'warn', 'fail']
  return value.flatMap((row) => {
    if (typeof row !== 'object' || row === null) return []
    const item = row as Record<string, unknown>
    const level = typeof item.level === 'string' && levels.includes(item.level) ? item.level as DoctorRow['level'] : 'info'
    if (typeof item.label !== 'string' || typeof item.detail !== 'string') return []
    return [{
      id: typeof item.id === 'string' ? item.id : item.label,
      label: item.label,
      level,
      detail: item.detail,
    }]
  })
}

/** 自检。 */
export function DoctorCard(): React.ReactElement {
  const [state, setState] = useState<State>({ kind: 'idle' })

  const run = useCallback((): void => {
    setState({ kind: 'loading' })
    void fetch(DOCTOR_API_PATH, { headers: { accept: 'application/json' } })
      .then(async (response) => {
        const raw = await response.text()
        let parsed: unknown
        try {
          parsed = JSON.parse(raw)
        } catch {
          setState({ kind: 'error', message: `服务端返回的不是 JSON（HTTP ${String(response.status)}）` })
          return
        }
        const row = (typeof parsed === 'object' && parsed !== null ? parsed : {}) as Record<string, unknown>
        if (row.ok !== true) {
          setState({ kind: 'error', message: typeof row.error === 'string' ? row.error : '自检失败（没有原因）' })
          return
        }
        setState({ kind: 'ok', rows: sanitizeRows(row.rows) })
      })
      .catch((error: unknown) => {
        setState({ kind: 'error', message: error instanceof Error ? error.message : String(error) })
      })
  }, [])

  return (
    <div className="dsh-ux-stack">
      <div className="dsh-ux-inline">
        <button
          type="button"
          className="dsh-ux-btn"
          disabled={state.kind === 'loading'}
          onClick={run}
        >
          {state.kind === 'loading' ? '自检中…' : (state.kind === 'ok' ? '重新自检' : '运行自检')}
        </button>
        <span className="dsh-ux-mini">只读检查 · 不改任何设置</span>
      </div>

      {state.kind === 'error' && <p className="dsh-ux-hintError">自检失败：{state.message}</p>}

      {state.kind === 'ok' && (
        <div className="dsh-ux-table">
          {state.rows.map(row => (
            <div key={row.id} className="dsh-ux-tableRow">
              <span className="dsh-ux-level" style={{ color: LEVEL_COLOR[row.level] }} aria-hidden>
                {LEVEL_MARK[row.level]}
              </span>
              <span className="dsh-ux-tableKey">{row.label}</span>
              <span className="dsh-ux-tableValue">{row.detail}</span>
            </div>
          ))}
        </div>
      )}

      <Note label="这张表查什么">
        <p>
          设置字段是否都在宿主 schema 里（不在的话开关拨不动）、各栏开关、终端替换、
          请求头运行期覆盖、快捷指令本、通知凭据、解释层档位、运行环境。
        </p>
        <p>全部是<strong>只读</strong>检查 —— 点多少次都不会改动任何东西。</p>
      </Note>
    </div>
  )
}
