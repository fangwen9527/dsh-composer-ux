/**
 * 设置页「真渲染」测试：用 `react-dom/server` 把设置页真的渲成 HTML，断言可见文本与 DOM 结构。
 *
 *   node test/settings-render.mjs            # 跑断言
 *   node test/settings-render.mjs --dump      # 只把每一栏的文本打出来（改版式时用）
 *
 * ## 0.30.0 重写的原因
 *
 * 版式推倒重来之后，旧断言里有一半在钉"旧的像素"（`dsh-ux-cardName` 切片、`<input type=checkbox>`
 * 的数量、"高峰（元 / 1M）"这种小标题文案）。那些是**实现细节**，不是行为。这一版按"用户能看见什么、
 * 能得到什么保证"重写，并新增一条这个版式最重要、也最容易被改坏的护栏：
 *
 *   **折叠状态下一栏里不许出现整段解释** —— 每栏折叠时最多一行灰字 + 一颗概览芯片。
 *   长说明必须待在 `<details>` 里（默认收起）。
 *
 * 依赖：react / react-dom 不在本包 dependencies 里（客户端半用平台种子词，运行时由 DSH 注入），
 * 所以这里向 profile 借一份来跑；借不到就直接失败退出（不静默跳过）。
 * 可用环境变量覆盖 profile 位置：`CUX_PROFILE`（默认 web profile 的 package.json 路径）。
 */
import { build } from 'esbuild'
import { createRequire } from 'node:module'
import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'

const REPO = process.cwd()
/** 展开态在页面手里（`openKey`，同时只开一栏），SSR 里点不动 ⇒ 打包时在内存里全开。 */
const PATCH_FROM = 'open: openKey === id,'
const PATCH_TO = 'open: true,'

/**
 * 找一份能解析出 react / react-dom 的 package.json。
 *
 * 顺序：本仓自己的 node_modules（react/react-dom 是 devDependencies）
 * → 环境变量 CUX_PROFILE 指定的 profile → 本机默认 profile（历史路径，保留为兼容）。
 */
function resolveReact() {
  const candidates = [
    join(REPO, 'package.json'),
    process.env.CUX_PROFILE ?? '',
    'C:/Users/fangwen/.dsh/profiles/web/package.json',
  ].filter(candidate => candidate !== '' && existsSync(candidate))
  const tried = []
  for (const candidate of candidates) {
    const req = createRequire(candidate)
    try {
      const rdServer = req.resolve('react-dom/server')
      // 同一份 React：各拿一份就是「Invalid hook call / dispatcher 为 null」。
      const reactDir = dirname(req.resolve('react', { paths: [dirname(rdServer)] }))
      return { req, reactDir }
    } catch (error) {
      tried.push(`${candidate}（${String(error).split(String.fromCharCode(10))[0]}）`)
    }
  }
  console.error(`借不到 react/react-dom：试过 ${tried.length === 0 ? '（没有可用的 package.json）' : tried.join('；')}`)
  console.error('（先 npm install，或用 CUX_PROFILE=<某个已装 react 的 package.json> 指一份）')
  process.exit(2)
}

const { req, reactDir } = resolveReact()

const ALIAS = {
  react: reactDir,
  'react/jsx-runtime': join(reactDir, 'jsx-runtime.js'),
  'react/jsx-dev-runtime': join(reactDir, 'jsx-dev-runtime.js'),
}
const customRequire = id => (id in ALIAS ? req(ALIAS[id]) : req(id))

const ENTRY = `
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { SettingsSection } from './SettingsSection.tsx'
import { DEFAULT_SETTINGS, defaultQuickBook } from '../settings-contract.ts'

const actions = {
  setField() {}, clearField() {}, resetAll() {},
  saveBook() {}, reloadBook() {}, resetBook() {}, dismissNotice() {},
}

export function renderWith(mode, notice = '', priceOverrides = undefined, extra = {}) {
  const settings = {
    ...DEFAULT_SETTINGS, menuMode: mode, priceOverrides,
    keysEnabled: true, menuEnabled: true, quickEnabled: true, panelEnabled: true, terminalEnabled: true,
    ...extra,
  }
  const book = defaultQuickBook()
  return renderToStaticMarkup(h(SettingsSection, {
    useLive: selector => selector(settings),
    useBook: selector => selector(book),
    useBookStatus: selector => selector(''),
    useWriteNotice: selector => selector(notice),
    actions,
  }))
}
`

const result = await build({
  bundle: true,
  write: false,
  format: 'cjs',
  platform: 'node',
  target: ['es2022'],
  jsx: 'automatic',
  logLevel: 'warning',
  external: ['react', 'react/jsx-runtime', 'react-dom', 'react-dom/server'],
  stdin: { contents: ENTRY, resolveDir: join(REPO, 'src/client'), loader: 'tsx', sourcefile: 'settings-render-entry.tsx' },
  plugins: [{
    name: 'force-fold-open',
    setup(b) {
      b.onLoad({ filter: /SettingsSection\.tsx$/ }, async args => {
        const { readFile } = await import('node:fs/promises')
        const text = await readFile(args.path, 'utf8')
        if (!text.includes(PATCH_FROM)) {
          return { errors: [{ text: `展开态锚点没找到（行头被重构了？）：${PATCH_FROM}` }] }
        }
        return { contents: text.replace(PATCH_FROM, PATCH_TO), loader: 'tsx' }
      })
    },
  }],
})

const code = result.outputFiles[0].text
const mod = { exports: {} }
new Function('require', 'module', 'exports', code)(customRequire, mod, mod.exports)
const render = mod.exports.renderWith

// ── 渲染样本 ──────────────────────────────────────────────────────────────
const html = {
  official: render('official'),
  browser: render('browser'),
  custom: render('custom'),
}
/** 带覆盖价：第三方行的价写进 **offPeak** 那一格（平坦价行只读写这一档）。 */
const priced = render('official', '', {
  'deepseek-flash': { peak: { miss: 3 }, offPeak: { out: 4.5 } },
  'my-relay': { offPeak: { miss: 9 } },
})
/** 自定义节假日 + 同步过第三方价目：概览要把这两件事说出来。 */
const synced = render('official', '', undefined, {
  peakHolidays: ['2026-10-01', '2026-10-02'],
  syncedPrices: {
    modelsDevAt: Date.parse('2026-10-01T00:00:00Z'),
    modelsDevCount: 123,
    holidaysAt: Date.parse('2026-11-05T11:22:50Z'),
    holidayYears: [2026, 2027],
  },
  priceAutoSync: true,
})
/** 自动获取到节假日（且自动同步关着）：来源行要说清"取到时间 / 天数 / 并集"。 */
const autoHoliday = render('official', '', undefined, {
  syncedPrices: {
    holidaysAt: Date.parse('2026-11-05T11:22:50Z'),
    holidays: ['2026-10-01', '2026-10-02', '2026-10-03'],
    holidayYears: [2026],
  },
})
/** 总开关关掉。 */
const disabled = render('official', '', undefined, { enabled: false })
/** 写入失败说明条。 */
const noticed = render('official', '写入「enabled」被宿主拒绝。')
/** 关掉余额查询：刷新按钮必须是禁用的。 */
const balanceOff = render('official', '', undefined, { balanceEnabled: false })
/** 存过尺寸 / 自定义键位。 */
const sized = render('official', '', undefined, { panelWidth: 834, panelHeight: 550, sendKey: 'Ctrl+Shift+Enter' })

// ── 切片 / 文本 helper ────────────────────────────────────────────────────
/**
 * 按 `<span class="dsh-ux-rowHeadName">` 切出一栏。
 *
 * 为什么按行头名而不是按可见文本：同一个词在概览芯片、说明正文、`?` 气泡的 title 里都可能出现，
 * 按文本找起点会把别的栏切进来。
 */
function cardOf(source, name) {
  const parts = source.split('<span class="dsh-ux-rowHeadName">')
  const hit = parts.find(part => part.startsWith(`${name}</span>`))
  return hit ?? ''
}
/** 卡内正文 = 展开后的明细块（`<div class="dsh-ux-inset">` 起）。 */
const bodyOf = card => (card.includes('class="dsh-ux-inset"') ? card.slice(card.indexOf('class="dsh-ux-inset"')) : '')
/** 行头 = 名字 + 概览芯片 + 从属控件 + 开关 + 箭头。 */
const headerOf = card => {
  const cut = card.indexOf('class="dsh-ux-inset"')
  return cut === -1 ? card : card.slice(0, cut)
}
/** 去掉标签后的可见文本（属性里的 title 不算可见文本）。 */
const textOf = part => part
  .replace(/<[^>]*>/g, '\n')
  .split('\n')
  .map(line => line.trim())
  .filter(line => line !== '')
  .join(' | ')
/**
 * 折叠状态下真正看得见的文本：把 `<details>` 整块挖掉。
 *
 * 这是 0.30.0 那条核心承诺的判据 —— 长解释默认是收起的，所以折叠态里不该出现它们。
 */
const foldedTextOf = part => textOf(part.replace(/<details[\s\S]*?<\/details>/g, ''))

let passes = 0
let failures = 0
function check(name, ok, detail = '') {
  if (ok) passes += 1
  else failures += 1
  console.log(`  ${ok ? '✓' : '✗'} ${name}${detail === '' ? '' : ` — ${detail}`}`)
}

const SECTIONS = ['键位', '快捷指令', '设置面板', '侧边栏', '统计行', '金额', '默认终端', '自启动', '自检']

// ── dump 模式：改版式时先看这里 ───────────────────────────────────────────
if (process.argv.includes('--buttons')) {
  const body = bodyOf(cardOf(html.official, '金额'))
  const tags = body.match(/<button[^>]*>/g) ?? []
  console.log(tags.filter(tag => tag.includes('disabled')).join('\n') || '（没有 disabled 的按钮）')
  process.exit(0)
}

if (process.argv.includes('--dump')) {
  for (const name of SECTIONS) {
    const card = cardOf(html.official, name)
    console.log(`\n=== ${name} ===`)
    console.log('  头：', textOf(headerOf(card)))
    console.log('  体：', textOf(bodyOf(card)))
    console.log('  折叠可见：', foldedTextOf(headerOf(card) + bodyOf(card)))
  }
  process.exit(0)
}

console.log('1. 页面骨架：九栏都在，四个分组，页头有标题与出口')
{
  for (const [mode, source] of Object.entries(html)) {
    const missing = SECTIONS.filter(name => cardOf(source, name) === '')
    check(`${mode}：九栏都渲染出来了`, missing.length === 0, missing.join(' / '))
  }
  const page = html.official
  check('页头有标题与一句描述',
    page.includes('class="dsh-ux-pageTitle"') && page.includes('输入体验')
    && textOf(page.slice(page.indexOf('dsh-ux-pageDesc'), page.indexOf('dsh-ux-pageDesc') + 400)).includes('键位'))
  check('页头右端有 GitHub / 官网 / 刷新 / 重启 DSH',
    page.includes('href="https://github.com/fangwen9527/dsh-composer-ux"')
    && page.includes('刷新') && page.includes('重启 DSH'))
  for (const group of ['输入', '界面', '费用', '系统']) {
    check(`分组「${group}」在`, page.includes(`>${group}</h3>`))
  }
  check('总开关在唯一那张卡里（dsh-ux-card + dsh-ux-heroName）',
    page.includes('class="dsh-ux-card"') && page.includes('class="dsh-ux-heroName"'))
}

console.log('\n2. 折叠态不留长文（0.30.0 的核心承诺）')
{
  for (const name of SECTIONS) {
    const card = cardOf(html.official, name)
    const body = bodyOf(card)
    // 判据一：正文里不许有段落（<p>）与硬换行（<br>）—— 那正是"整段解释铺在控件前面"的形状。
    // 段落只允许待在 <details>（说明折叠）里，那里默认是收起的。
    const outsideDetails = body.replace(/<details[\s\S]*?<\/details>/g, '')
    // 单行小字（`.dsh-ux-mini`）与错误提示不算段落：它们本来就只有一行。
    check(`${name}：正文里没有段落（<p> / <br> 只在说明折叠里）`,
      !/<p(?![^>]*dsh-ux-mini)(?![^>]*dsh-ux-hintError)[\s>]/.test(outsideDetails)
      && !/<br[\s/>]/.test(outsideDetails),
      `${(outsideDetails.match(/<p[\s>]/g) ?? []).length} 个 <p>`)
    // 判据二：每一行灰字都得是一行以内（≤ 90 字），不许变成小作文。
    const folded = foldedTextOf(headerOf(card) + body)
    const longest = folded.split(' | ').reduce((max, line) => Math.max(max, line.length), 0)
    check(`${name}：折叠时最长一行 ≤ 90 字`, longest <= 90, `最长一行 ${longest} 字`)
  }
}

console.log('\n3. 总开关关掉时只剩页头 + 那张卡')
{
  check('四组都不渲染', !disabled.includes('class="dsh-ux-group"'))
  check('九栏都不渲染', SECTIONS.every(name => cardOf(disabled, name) === ''))
  check('页头与总开关仍在（留着重新开启）',
    disabled.includes('class="dsh-ux-pageTitle"') && disabled.includes('class="dsh-ux-heroName"'))
}

console.log('\n4. 键位栏')
{
  const card = cardOf(html.official, '键位')
  const head = textOf(headerOf(card))
  const body = bodyOf(card)
  check('概览芯片给出当前发送/换行键', head.includes('Enter · Shift+Enter'), head)
  check('发送键与换行键两行都在', textOf(body).includes('发送键') && textOf(body).includes('换行键'))
  // 预设是"一个控件分几段"，不是一排各自带描边的胶囊。
  check('预设渲染成分段控件（dsh-ux-seg + dsh-ux-segBtn）',
    (body.match(/class="dsh-ux-seg /g) ?? []).length >= 2 || (body.match(/class="dsh-ux-seg"/g) ?? []).length >= 2)
  check('当前值就是某个预设时不再重复渲染一枚键位胶囊（同一句话不说两遍）',
    !body.includes('class="dsh-ux-kbd"'))
  check('说明「键位规则」在折叠块里，不在正文表面',
    body.includes('<details') && textOf(body).includes('键位规则与自定义')
    && !foldedTextOf(body).includes('未绑定的 Enter 系按键'))
  check('有「恢复默认」这一行',
    textOf(body).includes('恢复默认'))
}
{
  const card = cardOf(sized, '键位')
  const head = textOf(headerOf(card))
  check('自定义键位时概览如实显示（Ctrl+Shift+Enter）', head.includes('Ctrl+Shift+Enter'), head)
  check('自定义键位时补一枚键位胶囊显示它', bodyOf(card).includes('class="dsh-ux-kbd"'))
}

console.log('\n5. 快捷指令栏')
{
  const card = cardOf(html.official, '快捷指令')
  const body = bodyOf(card)
  const text = textOf(body)
  const head = textOf(headerOf(card))
  check('概览写清条数、分类数与当前档位',
    /9 条/.test(head) && /1 分类/.test(head) && head.includes('标准'), head)
  check('优化强度是四档分段控件', text.includes('优化强度') && (body.match(/>关闭<|>轻度<|>标准<|>重度</g) ?? []).length >= 4)
  const switches = (body.match(/role="switch"/g) ?? []).length
  check('四个子开关（上下文 / 台账 / 保留结果框 / 只读查证）都在', switches === 4, String(switches))
  check('提示词编辑器与清单编辑器都在',
    text.includes('每档提示词') && text.includes('快速指令清单'))
  check('长说明「这一栏怎么工作」在折叠块里', body.includes('这一栏怎么工作')
    && !foldedTextOf(body).includes('替你发明一条你没说过的需求'))
}

console.log('\n6. 设置面板 / 侧边栏 / 统计行')
{
  const panel = cardOf(html.official, '设置面板')
  check('面板概览给出"边缘缩放 + 尺寸"',
    textOf(headerOf(panel)).includes('边缘缩放') && textOf(headerOf(panel)).includes('官方默认'),
    textOf(headerOf(panel)))
  check('边缘缩放是正文里的一行开关（不再挤在标题行）',
    bodyOf(panel).includes('role="switch"') && textOf(bodyOf(panel)).includes('边缘缩放'))
  check('三个尺寸预设都在',
    ['默认', '紧凑 640×600', '宽敞 1040×760'].every(label => textOf(bodyOf(panel)).includes(label)))
  check('存过尺寸时概览给出真实尺寸', textOf(headerOf(cardOf(sized, '设置面板'))).includes('834×550'))

  const nav = cardOf(html.official, '侧边栏')
  const navText = textOf(bodyOf(nav))
  check('侧边栏：全局面板三档（不折叠 / 一条 / 图标）',
    navText.includes('全局面板') && navText.includes('不折叠') && navText.includes('图标'))
  check('侧边栏：说清"打开时总是收起、不记住展开"',
    navText.includes('总是收起') && navText.includes('不记住展开'))
  check('侧边栏：底部区也在这一组里，并说明打开时收起',
    navText.includes('底部区') && navText.includes('收起中'))
  check('侧边栏：这一栏没有开关（形态本身可选"不折叠"）',
    !headerOf(nav).includes('role="switch"'))

  const stats = cardOf(html.official, '统计行')
  check('统计行：概览给出位数', textOf(headerOf(stats)).includes('3 位小数'))
  check('统计行：正文里没有第二个开关', !bodyOf(stats).includes('role="switch"'))
  check('统计行：不撒谎规则在折叠块里',
    bodyOf(stats).includes('99.9999%') && !foldedTextOf(bodyOf(stats)).includes('99.9999%'))
}

console.log('\n7. 金额栏：单价表')
{
  const card = cardOf(html.official, '金额')
  const body = bodyOf(card)
  const text = textOf(body)
  const priceInputs = (body.match(/<input[^>]*aria-label="[^"]*单价"[^>]*>/g) ?? [])
  check('概览说清"没改价"', textOf(headerOf(card)).includes('官方刊例价'), textOf(headerOf(card)))
  check('两个内置模型 × 峰谷两档 × 三格 = 12 个单价框', priceInputs.length === 12, String(priceInputs.length))
  check('单价格子的 value 是空的（留空＝官方价，不是 0）',
    priceInputs.every(input => input.includes('value=""')))
  // flash 官方价（人民币）：高峰 2 / 0.04 / 8，空闲 1 / 0.02 / 4。
  check('占位提示就是官方刊例价（flash 高峰 2 / 0.04 / 8）',
    ['2', '0.04', '8', '1', '0.02', '4'].every(value => body.includes(`placeholder="${value}"`)))
  check('两个内置行都在，且没有给退役的 v4-flash 单开一行',
    text.includes('deepseek-flash') && text.includes('deepseek-v4-pro') && !text.includes('deepseek-v4-flash'))
  check('别名进了 title（悬停才看，不占版面）', body.includes('别名 deepseek-v4-flash'))
  check('每行都有「恢复官方价」', (text.match(/恢复官方价/g) ?? []).length >= 2)
  check('有「再加一个模型」', text.includes('再加一个模型') && text.includes('添加'))
}
{
  const card = cardOf(priced, '金额')
  const body = bodyOf(card)
  const priceInputs = (body.match(/<input[^>]*aria-label="[^"]*单价"[^>]*>/g) ?? [])
  const text = textOf(body)
  check('概览说清覆盖了几个模型', textOf(headerOf(card)).includes('覆盖 2 个模型'), textOf(headerOf(card)))
  check('已填的格子显示为实填值（3 / 4.5 / 9）',
    priceInputs.some(i => i.includes('value="3"'))
    && priceInputs.some(i => i.includes('value="4.5"'))
    && priceInputs.some(i => i.includes('value="9"')))
  check('第三方模型只渲染「平坦」一档（2×6 + 3 = 15 格）', priceInputs.length === 15, String(priceInputs.length))
  check('第三方行没有高峰档', body.includes('my-relay 平坦 未缓存输入单价') && !body.includes('my-relay 高峰'))
  check('第三方行不给官方占位（认不出会写「未定价」）',
    /aria-label="my-relay 平坦 未缓存输入单价"[^>]*placeholder=""/.test(body))
  check('第三方行的按钮是「删除」', text.includes('删除'))
}

console.log('\n8. 金额栏：节假日 / 提醒 / 余额 / 同步')
{
  const body = bodyOf(cardOf(html.official, '金额'))
  const text = textOf(body)
  check('节假日：一行说清生效天数与来源（默认内置 10 天）',
    text.includes('生效 10 天') && text.includes('内置表'), text.slice(0, 120))
  check('节假日：给出「手填」入口，且编辑框默认收起（不在正文里铺一个 96px 的文本框）',
    text.includes('手填') && !body.includes('<textarea'))
  check('节假日：来源行说清"内置（国务院办公厅 2026 年安排）"',
    text.includes('来源：内置（国务院办公厅 2026 年安排）'))
  check('节假日：自动同步关着时提示"打开后会自己取次年安排"',
    text.includes('打开下面「自动同步」后，插件会自己取次年安排'))
  check('峰谷提醒：提前分钟 + 进峰前 / 离峰前 / 系统通知 + 启用开关',
    text.includes('提前') && text.includes('分钟')
    && text.includes('进峰前') && text.includes('离峰前') && text.includes('系统通知')
    && body.includes('aria-label="启用峰谷提醒"'))
  check('峰谷提醒的三个时机是**互相独立**的按钮（不是互斥分段控件）',
    (body.match(/aria-pressed="(?:true|false)"[^>]*>进峰前|aria-pressed="(?:true|false)"[^>]*>离峰前/g) ?? []).length >= 1
    && body.includes('>进峰前</button>') && body.includes('>离峰前</button>'))
  check('余额：一个开关 + 一个刷新按钮',
    body.includes('aria-label="启用余额查询"') && text.includes('刷新'))
  check('余额关着时刷新按钮是禁用的',
    (bodyOf(cardOf(balanceOff, '金额')).match(/<button[^>]*disabled[^>]*>/g) ?? []).length >= 1)
  check('同步：三个按钮各抓各的',
    text.includes('同步官方价') && text.includes('同步第三方价目') && text.includes('获取法定节假日'))
  check('同步：状态行如实列三件事的上次时间',
    text.includes('官方价：从没同步过') && text.includes('第三方：从没同步过') && text.includes('节假日：从没同步过'))
  check('自动同步是一个开关，并写清两个频率',
    body.includes('aria-label="自动同步官方价与节假日"')
    && text.includes('价格每天一次') && text.includes('节假日每 30 天复核'))
  check('两段说明（计价口径 / 同步与美元口径）都在折叠块里',
    body.includes('计价说明（刊例价 / 价格档 / 峰谷 / 非 DeepSeek）')
    && body.includes('同步抓什么、美元口径')
    && !foldedTextOf(body).includes('刊例价快照'))
  check('说明里保留了那几条最容易被误解的事实',
    text.includes('只是本插件显示的费用估算') && text.includes('留空＝沿用官方价')
    && text.includes('刊例价快照：') && text.includes('发生时刻') && text.includes('未含中转加价'))
}

console.log('\n9. 金额栏：有覆盖价 / 自定义节假日 / 自动获取')
{
  const text = textOf(bodyOf(cardOf(synced, '金额')))
  const head = textOf(headerOf(cardOf(synced, '金额')))
  check('概览说出"自定义节假日"与"第三方价目条数"',
    head.includes('自定义 2 天') && head.includes('第三方 123 个模型'), head)
  check('手填时如实报告"自动获取那份有多少天、现在不参与"',
    text.includes('自动获取那份有 0 个日期，现在不参与'))
  check('同步过之后报条数，不再写"从没同步过"',
    text.includes('（123 个模型）') && !text.includes('第三方：从没同步过'))
  check('同步状态行写出已有年份（2026、2027）', text.includes('已有 2026、2027 年'))
  check('自动同步开着时开关是 aria-checked=true',
    /aria-checked="true"[^>]*aria-label="自动同步官方价与节假日"|aria-label="自动同步官方价与节假日"[^>]*aria-checked="true"/.test(bodyOf(cardOf(synced, '金额'))))
}
{
  const body = bodyOf(cardOf(autoHoliday, '金额'))
  const text = textOf(body)
  check('自动获取时概览报"节假日自动 3 天"', textOf(headerOf(cardOf(autoHoliday, '金额'))).includes('节假日自动 3 天'))
  check('来源行说清取到时间 + 自动那份天数 + 并集后天数',
    text.includes('来源：自动获取') && text.includes('共 3 个日期') && text.includes('取并集后'))
  check('自动那份不进手填框（编辑框默认收起；日期只在「看当前生效的日期」折叠里）',
    !body.includes('<textarea') && !foldedTextOf(body).includes('2026-10-01'))
}

console.log('\n10. 写入失败说明条')
{
  check('正常时不渲染', !html.official.includes('设置未生效'))
  check('有原因时渲染出来并带上原文',
    noticed.includes('设置未生效') && noticed.includes('写入「enabled」被宿主拒绝'))
  check('带「知道了」', noticed.includes('知道了'))
  check('走失败态样式', noticed.includes('dsh-ux-bannerError'))
  check('位置紧跟总开关、在所有分组之前',
    noticed.indexOf('设置未生效') > noticed.indexOf('dsh-ux-heroName')
    && noticed.indexOf('设置未生效') < noticed.indexOf('dsh-ux-group'))
}

console.log('\n11. 自检 / 自启动')
{
  const doctor = cardOf(html.official, '自检')
  check('自检：没有开关（纯只读）', !headerOf(doctor).includes('role="switch"'))
  check('自检：有「运行自检」与"只读"字样',
    textOf(bodyOf(doctor)).includes('运行自检') && textOf(bodyOf(doctor)).includes('只读'))
  const auto = cardOf(html.official, '自启动')
  check('自启动：行头有开关', headerOf(auto).includes('role="switch"'))
  check('自启动：说清不需要管理员、以注册表为准',
    textOf(bodyOf(auto)).includes('不需要管理员') && textOf(bodyOf(auto)).includes('登录 Windows 时自动把 DSH 拉起来'))
}

console.log('\n12. 渲染卫生：不出现 undefined / NaN / [object')
{
  for (const [mode, source] of Object.entries({ official: html.official, priced, synced, disabled })) {
    check(`${mode}：没有 undefined / NaN / [object Object]`,
      !textOf(source).includes('undefined') && !textOf(source).includes('NaN')
      && !textOf(source).includes('[object'))
  }
}

console.log(`\n${passes} passed, ${failures} failed`)
process.exit(failures === 0 ? 0 : 1)
