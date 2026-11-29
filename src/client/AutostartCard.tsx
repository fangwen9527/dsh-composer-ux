/**
 * 「自启动」的正文（0.23.0；0.30.0 改成「行 + 说明折叠」）。
 *
 * 开关本身在行头（与其余各栏一致，由 SettingsSection 拿着 `useAutostart` 的状态渲染）；
 * 这里只放：会注册什么（人话）、注册表值名与实际值、失败/提示、以及「立即试一次」。
 */
import type { AutostartView } from './autostart.ts'
import { Note, Row } from './ui-kit.tsx'

/** 自启动正文。 */
export function AutostartCard(props: { readonly view: AutostartView }): React.ReactElement {
  const { view } = props
  const state = view.state
  // ⚠️ 说明与按钮**常显**：状态还没回来就把整块换成"正在读…"的话，用户会看到一片空白，
  // 而且按钮（唯一的操作）会消失一下 —— 2026-10-15 的渲染测试就是这么抓到的。
  return (
    <div className="dsh-ux-stack">
      {state === undefined
        ? (
          <Row
            title="启动项状态"
            desc={view.error !== '' ? `读不到启动项状态：${view.error}` : '正在读启动项状态…'}
          />
        )
        : (
          <>
            <Row
              title="登录后会执行"
              desc={state.describe === '' ? '（拿不到，见下面的提示）' : state.describe}
            />
            <Row title="启动项值名" desc={state.entryName === '' ? '（拿不到）' : state.entryName} />
            {state.supported && state.registeredValue !== '' && (
              <Row title="系统里现在是" desc={state.registeredValue} />
            )}
            {!state.supported && (
              <Row title="当前平台" desc="这一栏只在 Windows 上有意义，当前平台不生效。" />
            )}
          </>
        )}

      <div className="dsh-ux-inline" style={{ paddingBottom: 8 }}>
        <button
          type="button"
          className="dsh-ux-btn"
          disabled={view.busy || state === undefined}
          onClick={view.tryOnce}
        >
          {view.busy ? '处理中…' : '立即试一次'}
        </button>
        <span className="dsh-ux-mini">用自启动那条命令真的拉一次（网页版会最小化到任务栏）</span>
      </div>

      {state !== undefined && state.note !== '' && <p className="dsh-ux-mini">{state.note}</p>}
      {view.error !== '' && <p className="dsh-ux-hintError">操作失败：{view.error}</p>}
      {view.error === '' && view.message !== '' && <p className="dsh-ux-mini">{view.message}</p>}

      <Note label="写在哪、要不要管理员">
        <p>
          打开后，<strong>登录 Windows 时自动把 DSH 拉起来</strong>。注册的是<strong>当前这个运行时</strong>：
          在网页版里打开就注册网页版（用当前 profile、当前这条启动命令），在桌面应用里打开就注册桌面应用。
          两个运行时各用自己那一条启动项，互不覆盖。
        </p>
        <p>
          只写 <code>HKEY_CURRENT_USER\...\Run</code>（当前用户，<strong>不需要管理员</strong>）；
          关掉开关就是删掉自己那一条。状态以<strong>系统里实际有没有</strong>为准 ——
          你在注册表里手动删了，这里就显示关。
        </p>
      </Note>
    </div>
  )
}
