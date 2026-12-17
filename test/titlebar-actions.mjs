/**
 * 标题栏「刷新 + 重启」两枚按钮（0.32.0）。
 *
 *   node test/titlebar-actions.mjs
 *
 * 用户原话：「在右上角重启按钮的旁边放一个刷新页面的按钮，测试之后发版」。
 * 这里要钉住：
 *   1. 展示层真渲染（react-dom/server）：刷新按钮在重启左边、有图标和文字、不改变重启两步确认的文案；
 *   2. 刷新只调 location.reload()，不动 fetch/重启接口；busy=false 可点、busy=true 两枚都禁用；
 *   3. 两个按钮的点击分别接到各自的回调（直接调纯展示组件返回的元素树，不需要浏览器 DOM）。
 */
import { build } from 'esbuild'
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'

const require = createRequire(import.meta.url)
const result = await build({
  bundle: true,
  write: false,
  format: 'cjs',
  platform: 'node',
  target: ['es2022'],
  jsx: 'automatic',
  logLevel: 'warning',
  external: ['react', 'react/jsx-runtime', 'react-dom', 'react-dom/server'],
  stdin: {
    contents: [
      "import React from 'react'",
      "import { renderToStaticMarkup } from 'react-dom/server'",
      "import { TitlebarActions } from './src/client/RestartTitlebarButton.tsx'",
      "import { reloadCurrentPage } from './src/client/page-refresh.ts'",
      'const render = props => renderToStaticMarkup(React.createElement(TitlebarActions, {',
      "  busy: false, armed: false, error: '', onRefresh() {}, onRestart() {}, ...props,",
      '}))',
      'export { React, TitlebarActions, render, reloadCurrentPage }',
    ].join('\n'),
    resolveDir: process.cwd(),
    loader: 'tsx',
    sourcefile: 'titlebar-actions-entry.tsx',
  },
})
const mod = { exports: {} }
new Function('require', 'module', 'exports', result.outputFiles[0].text)(require, mod, mod.exports)
const { React, TitlebarActions, render, reloadCurrentPage } = mod.exports

let passes = 0
let failures = 0
function check(label, condition, detail) {
  if (condition) {
    passes += 1
    console.log(`  ✓ ${label}`)
    return
  }
  failures += 1
  console.log(`  ✗ ${label}${detail === undefined ? '' : ` — ${detail}`}`)
}

const buttonsOf = html => ({
  refresh: /<button[^>]*data-ux-titlebar-action="refresh"[^>]*>[\s\S]*?<\/button>/.exec(html)?.[0] ?? '',
  restart: /<button[^>]*data-ux-titlebar-action="restart"[^>]*>[\s\S]*?<\/button>/.exec(html)?.[0] ?? '',
})

console.log('1. 展示层真渲染：刷新在重启左边，图标与文字齐全')
{
  const html = render()
  const refreshAt = html.indexOf('data-ux-titlebar-action="refresh"')
  const restartAt = html.indexOf('data-ux-titlebar-action="restart"')
  const { refresh, restart } = buttonsOf(html)
  check('两枚按钮都渲染出来了', refresh !== '' && restart !== '', html.slice(0, 220))
  check('❗刷新按钮排在重启按钮前面（左到右：刷新｜重启）',
    refreshAt >= 0 && restartAt > refreshAt, `refresh=${String(refreshAt)} restart=${String(restartAt)}`)
  check('都在标题栏容器 composer-ux-titlebar 里',
    /^<div class="composer-ux-titlebar" data-composer-ux="restart-titlebar">/.test(html), html.slice(0, 120))
  check('刷新按钮带 SVG 图标（aria-hidden）且文字为「刷新」',
    refresh.includes('<svg') && refresh.includes('aria-hidden="true"') && refresh.includes('<span>刷新</span>'))
  check('刷新按钮的提示说清「不重启 DSH、不打断正在跑的会话」',
    refresh.includes('刷新页面') && refresh.includes('不重启 DSH') && refresh.includes('不打断正在跑的会话'))
  check('重启按钮仍带图标与「重启」文字（两步确认第一步不变）',
    restart.includes('<svg') && restart.includes('<span>重启</span>'))
  check('空闲态两枚按钮都可点（没有 disabled）',
    !refresh.includes('disabled') && !restart.includes('disabled'))
}

console.log('2. 重启各阶段的状态不会误伤刷新按钮')
{
  const armedHtml = render({ armed: true })
  const armed = buttonsOf(armedHtml)
  check('重启已武装：重启按钮显示「确认重启？」和提醒', armed.restart.includes('<span>确认重启？</span>') && armed.restart.includes('再点一次确认重启'))
  check('重启已武装：刷新仍可点、文案不变（点击刷新等于放弃这次武装）',
    !armed.refresh.includes('disabled') && armed.refresh.includes('<span>刷新</span>'))

  const errorHtml = render({ error: '端口被占用' })
  const errored = buttonsOf(errorHtml)
  check('重启失败：重启按钮变「重试」并标红', errored.restart.includes('<span>重试</span>') && errored.restart.includes('data-error="true"') && errored.restart.includes('重启失败：端口被占用'))
  check('重启失败：刷新按钮仍可点（页面刷新不受重启失败影响）', !errored.refresh.includes('disabled'))
}

console.log('3. busy（正在重启）时两枚都禁用，刷新文案不变')
{
  const html = render({ busy: true })
  const busy = buttonsOf(html)
  check('重启按钮显示「重启中…」且禁用', busy.restart.includes('<span>重启中…</span>') && /<button[^>]*disabled=""/.test(busy.restart), busy.restart.slice(0, 220))
  check('❗刷新按钮也禁用（避免把重启进度屏刷掉）', /<button[^>]*disabled=""/.test(busy.refresh) && busy.refresh.includes('<span>刷新</span>'), busy.refresh.slice(0, 220))
}

console.log('4. 点击分别走各自回调（直接调展示层的元素树）')
{
  let refreshCalls = 0
  let restartCalls = 0
  const tree = TitlebarActions({
    busy: false, armed: false, error: '',
    onRefresh: () => { refreshCalls += 1 },
    onRestart: () => { restartCalls += 1 },
  })
  const buttons = React.Children.toArray(tree.props.children)
  check('容器里正好两枚按钮', buttons.length === 2, String(buttons.length))
  check('第一枚是刷新、第二枚是重启',
    buttons[0]?.props?.['data-ux-titlebar-action'] === 'refresh'
    && buttons[1]?.props?.['data-ux-titlebar-action'] === 'restart')
  buttons[0]?.props?.onClick?.()
  check('❗点刷新只触发 onRefresh，不碰重启', refreshCalls === 1 && restartCalls === 0, JSON.stringify({ refreshCalls, restartCalls }))
  buttons[1]?.props?.onClick?.()
  check('点重启只触发 onRestart', refreshCalls === 1 && restartCalls === 1, JSON.stringify({ refreshCalls, restartCalls }))
}

console.log('5. 刷新只调 location.reload()（纯函数替身，不依赖浏览器）')
{
  let reloads = 0
  const fakeWin = { location: { reload: () => { reloads += 1 } } }
  check('调用 reloadCurrentPage(window) 返回 true', reloadCurrentPage(fakeWin) === true)
  check('❗只调用了一次 location.reload()', reloads === 1, String(reloads))
  check('没有 window 时静默返回 false（SSR/测试不抛）', reloadCurrentPage(undefined) === false)
  let missing = false
  try { missing = reloadCurrentPage({ location: {} }) === false } catch { missing = false }
  check('location 没有 reload 方法时返回 false 不抛', missing)
}

console.log('6. 源码接线：刷新不碰重启接口、设置页复用同一出口、样式有间距')
{
  const raw = readFileSync('src/client/RestartTitlebarButton.tsx', 'utf8').replace(/\r\n/g, '\n')
  const source = raw.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
  const refreshFn = /const refresh = \(\): void => \{[\s\S]*?\n  \}/.exec(source)?.[0] ?? ''
  check('找到标题栏 refresh 回调', refreshFn !== '', source.slice(0, 160))
  check('❗busy 时 refresh 直接 return（禁用状态不执行 reload）', /if \(busy\) return/.test(refreshFn))
  check('refresh 只调 reloadCurrentPage() —— 不发 fetch、不调 requestRestart',
    refreshFn.includes('reloadCurrentPage()') && !refreshFn.includes('fetch') && !refreshFn.includes('requestRestart'))
  check('展示层刷新按钮 onClick={onRefresh}、禁用条件只有 busy',
    source.includes('disabled={busy}\n        onClick={onRefresh}') && source.includes('data-ux-titlebar-action="refresh"'))
  check('样式给两枚按钮之间留了 gap:6px', source.includes('gap:6px;padding-right:6px'))
  const settings = readFileSync('src/client/SettingsSection.tsx', 'utf8').replace(/\r\n/g, '\n')
  check('设置页页头的刷新也改用同一个 reloadCurrentPage（一处出口）',
    settings.includes("import { reloadCurrentPage } from './page-refresh.ts'") && settings.includes('reloadCurrentPage()'))
}

console.log(`\n${passes} passed, ${failures} failed`)
process.exit(failures === 0 ? 0 : 1)
