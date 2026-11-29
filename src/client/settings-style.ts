/**
 * 设置页样式（0.30.0 重做）。
 *
 * ## 这一版为什么推倒重来
 *
 * 0.29.x 的版式是"每栏一张描边卡 + 卡头一行概览 + 卡内长导语"：12 张卡竖着摞起来，
 * 每张卡外观一样、层级一样，一眼扫过去分不出轻重；卡里还塞着整段解释文字（金额那栏
 * 一度有 15 段），于是"设置页"读起来像"说明书"。用户 2026-11-29 的要求是
 * **更简洁、更美观、可以推倒重来**。
 *
 * ## 现在这套的三条主张
 *
 * 1. **跟着宿主走，不自创一套**。几何量直接对齐 DSH 自己的设置页（0.2.2-rc.3 实测：
 *    卡片 `border-radius: 20px`、`padding: 12px 16px`、`1px solid rgba(255,255,255,.2)`、
 *    行高 40px、正文 13px、次要文字 `label-tertiary`）。插件画成另一个样子，
 *    在两个页面之间来回点就会一直"跳"。
 * 2. **卡片只用在"独立的一块"，不套娃**。全页只有一块真正的卡（顶部总开关），
 *    其余是「分组标题 + 行 + 细分隔线」—— 与宿主 通用设置 页同一种排法。
 *    展开后的明细放进 `--ux-well-fill` 的淡底块里，用**底色**而不是描边表达"往里一层"。
 * 3. **说明收进折叠**。每行最多一行灰字（≤ 40 字）；完整解释进 `.dsh-ux-note`
 *    （点击展开）或 `?` 气泡。文字仍然是原文里的事实，只是不再挡在控件前面。
 *
 * ## 硬约束（改之前先读）
 *
 * - **只用 `--dsw-*` 令牌**：本插件必须跟着 DSH 的深浅主题一起变。自带色板会在某个
 *   主题下变成白底白字（0.2.0 踩过，见 PillChoice.tsx 文件头）。这里的 `--ux-*`
 *   全部是 `--dsw-*` 的别名，**没有一处字面色值**（唯一例外是 `prefers-reduced-motion`
 *   里的 `0s`）。
 * - **填色与前景必须成对**：`--ux-accent`（= `button-primary-fill`）上只能写
 *   `--ux-on-accent`（= `label-primary-foreground`）。深色主题下前者是近白，
 *   写死 `#fff` 就是白底白字。
 * - 类名统一 `dsh-ux-` 前缀，避免与宿主 CSS Modules 冲突。
 */

const CARD_CSS = `
/* ══ 令牌 ══════════════════════════════════════════════════════════════════
   全部是宿主令牌的别名：一处改，整页跟着变；也不给"随手写个色值"留口子。 */
.dsh-ux-settings {
  --ux-label: var(--dsw-alias-label-primary);
  --ux-dim: var(--dsw-alias-label-secondary);
  --ux-faint: var(--dsw-alias-label-tertiary);
  --ux-accent: var(--dsw-alias-brand-primary);
  --ux-on-accent: var(--dsw-alias-label-primary-foreground);
  --ux-fill: var(--dsw-alias-settings-card-fill);
  --ux-stroke: var(--dsw-alias-settings-card-stroke);
  --ux-rule: var(--dsw-alias-border-l1);
  --ux-rule-strong: var(--dsw-alias-border-l2);
  /* ⚠️ 浅色主题下 --dsw-alias-bg-layer-1/2/3 **全是 #fff**（与面板同色），
     所以"往里一层的底"和"选中项"不能只靠 layer 色阶 —— 那两处在浅色下会整片消失。
     下面两个组合色 = 6% 淡色底（深浅两套都有）+ 一圈内描边，靠"环"而不是"面"表达层级。 */
  --ux-well-fill: var(--dsw-alias-interactive-bg-hover);
  --ux-hover: var(--dsw-alias-interactive-bg-hover);
  --ux-focus: var(--dsw-focus-ring-color, var(--dsw-alias-brand-primary));
  --ux-danger: var(--dsw-alias-state-error-primary);
  --ux-warn: var(--dsw-alias-state-warn-primary);
  --ux-ok: var(--dsw-alias-state-success-primary);

  --ux-r-sm: 8px;
  --ux-r-md: var(--dsw-radius-md);
  --ux-r-lg: 16px;
  --ux-r-pill: 999px;

  --ux-ease: cubic-bezier(.32, .72, 0, 1);
  --ux-fast: .14s;
  --ux-slow: .2s;

  color: var(--ux-label);
  font-variant-numeric: tabular-nums;
  padding: 2px 0 24px;
}

/* ══ 页头 ══════════════════════════════════════════════════════════════════ */
.dsh-ux-pageHead {
  display: flex;
  align-items: flex-start;
  gap: 16px;
  flex-wrap: wrap;
  padding: 2px 0 16px;
}
.dsh-ux-pageHeadText { flex: 1 1 260px; min-width: 0; }
.dsh-ux-pageTitle {
  color: var(--ux-label);
  font-size: 15px;
  font-weight: 600;
  line-height: 1.3;
  margin: 0;
}
.dsh-ux-pageDesc {
  color: var(--ux-faint);
  font-size: 12px;
  line-height: 1.55;
  margin: 4px 0 0;
}
.dsh-ux-pageActions {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex-wrap: wrap;
}

/* ══ 按钮 ══════════════════════════════════════════════════════════════════
   三种：ghost（描边）/ quiet（无描边，页头那种）/ primary（实色，全页只有一枚）。 */
.dsh-ux-btn {
  appearance: none;
  align-items: center;
  background: transparent;
  border: 1px solid var(--ux-rule-strong);
  border-radius: var(--ux-r-sm);
  color: var(--ux-dim);
  cursor: pointer;
  display: inline-flex;
  flex: none;
  font: inherit;
  font-size: 12px;
  gap: 5px;
  height: 30px;
  justify-content: center;
  line-height: 1;
  padding: 0 11px;
  transition: background-color var(--ux-fast) var(--ux-ease),
              border-color var(--ux-fast) var(--ux-ease),
              color var(--ux-fast) var(--ux-ease),
              transform var(--ux-fast) var(--ux-ease);
  white-space: nowrap;
}
.dsh-ux-btn:hover:not(:disabled) {
  background: var(--ux-hover);
  border-color: var(--ux-faint);
  color: var(--ux-label);
}
.dsh-ux-btn:active:not(:disabled) { transform: scale(.985); }
.dsh-ux-btn:disabled { cursor: default; opacity: .45; }
.dsh-ux-btn:focus-visible,
.dsh-ux-btnQuiet:focus-visible,
.dsh-ux-link:focus-visible,
.dsh-ux-rowHead:focus-visible,
.dsh-ux-segBtn:focus-visible,
.dsh-ux-switch:focus-visible,
.dsh-ux-note > summary:focus-visible {
  outline: 2px solid var(--ux-focus);
  outline-offset: 2px;
}
/* 页头用的无描边款：一排动作挂在标题右边，描边会让它抢戏。 */
.dsh-ux-btnQuiet {
  appearance: none;
  align-items: center;
  background: transparent;
  border: 1px solid transparent;
  border-radius: var(--ux-r-sm);
  color: var(--ux-faint);
  cursor: pointer;
  display: inline-flex;
  flex: none;
  font: inherit;
  font-size: 12px;
  height: 30px;
  line-height: 1;
  padding: 0 9px;
  transition: background-color var(--ux-fast) var(--ux-ease),
              color var(--ux-fast) var(--ux-ease);
  white-space: nowrap;
}
.dsh-ux-btnQuiet:hover:not(:disabled) { background: var(--ux-hover); color: var(--ux-label); }
.dsh-ux-btnQuiet:disabled { cursor: default; opacity: .45; }
.dsh-ux-btnPrimary {
  background: var(--ux-accent);
  border-color: var(--ux-accent);
  color: var(--ux-on-accent);
  font-weight: 600;
}
.dsh-ux-btnPrimary:hover:not(:disabled) {
  background: var(--ux-accent);
  border-color: var(--ux-accent);
  color: var(--ux-on-accent);
  filter: brightness(.94);
}
.dsh-ux-btnDanger { border-color: var(--ux-danger); color: var(--ux-danger); }
.dsh-ux-btnDanger:hover:not(:disabled) {
  background: var(--ux-danger);
  border-color: var(--ux-danger);
  color: var(--ux-on-accent);
}

/* 文字链接（GitHub / 官网 / 行内动作）：与宿主设置页的链接同一观感（下划线）。 */
.dsh-ux-link {
  align-items: center;
  border-radius: 4px;
  color: var(--ux-faint);
  display: inline-flex;
  font-size: 12px;
  gap: 3px;
  text-decoration: none;
  text-underline-offset: 2px;
  white-space: nowrap;
}
.dsh-ux-link:hover { color: var(--ux-label); text-decoration: underline; }

/* ══ 横幅（重启确认 / 写入失败）═════════════════════════════════════════════ */
.dsh-ux-banner {
  align-items: center;
  background: var(--ux-well-fill);
  border: 1px solid var(--ux-rule-strong);
  border-radius: var(--ux-r-md);
  display: flex;
  gap: 12px;
  margin: 0 0 12px;
  padding: 10px 12px;
}
.dsh-ux-bannerError { border-color: var(--ux-danger); }
.dsh-ux-bannerText {
  color: var(--ux-dim);
  flex: 1;
  font-size: 12px;
  line-height: 1.55;
  min-width: 0;
}
.dsh-ux-bannerError .dsh-ux-bannerText { color: var(--ux-danger); }
.dsh-ux-bannerActions { display: inline-flex; flex: none; gap: 6px; }

/* ══ 卡片（全页只有顶部那一块）═════════════════════════════════════════════ */
.dsh-ux-card {
  background: var(--ux-fill);
  border: 1px solid var(--ux-stroke);
  border-radius: var(--ux-r-lg);
  padding: 2px 16px;
}
/* 顶部总开关：左边是名字与一句描述，右边是开关。 */
.dsh-ux-heroRow {
  align-items: center;
  display: grid;
  gap: 16px;
  grid-template-columns: minmax(0, 1fr) auto;
  padding: 14px 0;
}
.dsh-ux-heroName {
  color: var(--ux-label);
  font-size: 13.5px;
  font-weight: 600;
  line-height: 1.35;
  margin: 0;
}
.dsh-ux-heroDesc {
  color: var(--ux-faint);
  font-size: 12px;
  line-height: 1.55;
  margin: 3px 0 0;
}

/* ══ 分组 ══════════════════════════════════════════════════════════════════ */
.dsh-ux-group { margin-top: 20px; }
.dsh-ux-groupHead {
  align-items: center;
  display: flex;
  gap: 8px;
  min-height: 20px;
}
.dsh-ux-groupTitle {
  color: var(--ux-faint);
  font-size: 12px;
  font-weight: 600;
  letter-spacing: .02em;
  margin: 0;
}
.dsh-ux-groupLine {
  background: var(--ux-rule-strong);
  flex: 1;
  height: 1px;
  min-width: 12px;
}

/* ══ 行 ════════════════════════════════════════════════════════════════════
   一行 = 左文字 + 右控件。控件永远右对齐、永远不换行；
   文字区吃掉剩余宽度，窄面板下先压文字、不压控件。 */
.dsh-ux-row {
  align-items: center;
  border-top: 1px solid var(--ux-rule);
  display: grid;
  gap: 16px;
  grid-template-columns: minmax(0, 1fr) auto;
  padding: 11px 0;
}
.dsh-ux-rowLast { border-bottom: 1px solid var(--ux-rule); }
.dsh-ux-rowTop { align-items: start; }
.dsh-ux-rowText { min-width: 0; }
.dsh-ux-rowTitle {
  align-items: center;
  color: var(--ux-label);
  display: flex;
  font-size: 13px;
  gap: 5px;
  line-height: 1.4;
}
.dsh-ux-rowDesc {
  color: var(--ux-faint);
  font-size: 12px;
  line-height: 1.5;
  margin-top: 2px;
  max-width: 62ch;
}
.dsh-ux-rowCtl {
  align-items: center;
  display: inline-flex;
  flex-wrap: wrap;
  gap: 6px;
  justify-content: flex-end;
}
/* 占满整行的控件（输入框 / 键位录制 / 分段控件）：移到文字下面，左对齐。 */
.dsh-ux-rowBlock { grid-template-columns: minmax(0, 1fr); gap: 8px; }
.dsh-ux-rowBlock .dsh-ux-rowCtl { justify-content: flex-start; width: 100%; }

/* 可展开的行头：整行可点，hover 时向外溢出一圈浅底（比给整行描边轻得多）。 */
.dsh-ux-rowHead {
  appearance: none;
  align-items: center;
  background: transparent;
  border: 0;
  border-top: 1px solid var(--ux-rule);
  border-radius: var(--ux-r-sm);
  box-sizing: border-box;
  cursor: pointer;
  display: grid;
  font: inherit;
  gap: 16px;
  grid-template-columns: minmax(0, 1fr) auto;
  margin: 0 -10px;
  padding: 11px 10px;
  text-align: left;
  transition: background-color var(--ux-fast) var(--ux-ease);
  width: calc(100% + 20px);
}
.dsh-ux-rowHead:hover { background: var(--ux-hover); }
.dsh-ux-rowHeadOpen { background: transparent; }
.dsh-ux-rowHeadOpen:hover { background: var(--ux-hover); }
.dsh-ux-rowHeadText { align-items: center; display: flex; gap: 6px; min-width: 0; }
.dsh-ux-rowHeadName {
  color: var(--ux-label);
  flex: none;
  font-size: 13px;
  line-height: 1.4;
}
/* 行头的右侧：概览芯片 + 从属控件 + 开关 + 箭头，四者一列排开，谁也不换行。 */
.dsh-ux-rowHeadCtl {
  align-items: center;
  display: inline-flex;
  gap: 8px;
  justify-content: flex-end;
}
.dsh-ux-chevron {
  color: var(--ux-faint);
  display: inline-flex;
  flex: none;
  transition: transform var(--ux-slow) var(--ux-ease);
}
.dsh-ux-chevronOpen { transform: rotate(180deg); }

/* ══ 展开后的明细块（用底色分层，不用第二层描边）═══════════════════════════ */
.dsh-ux-inset {
  background: var(--ux-well-fill);
  border-radius: var(--ux-r-md);
  box-shadow: inset 0 0 0 1px var(--ux-rule);
  margin: 0 0 12px;
  padding: 0 14px 4px;
}
.dsh-ux-inset > .dsh-ux-row:first-child { border-top: 0; }
/* 明细块里的行更紧一点：它们已经是"第二层"，不需要和主行一样高的呼吸。 */
.dsh-ux-inset .dsh-ux-row { padding: 10px 0; }
.dsh-ux-inset .dsh-ux-rowBlock { padding-bottom: 12px; }

/* ══ 开关 ══════════════════════════════════════════════════════════════════
   44×24，与宿主 通用设置 页那颗同尺寸；滑块只动 transform（不触发重排）。 */
.dsh-ux-switch {
  appearance: none;
  background: var(--ux-well-fill);
  border: 1px solid var(--ux-rule-strong);
  border-radius: var(--ux-r-pill);
  box-sizing: border-box;
  cursor: pointer;
  flex: none;
  height: 24px;
  padding: 0;
  position: relative;
  transition: background-color var(--ux-slow) var(--ux-ease),
              border-color var(--ux-slow) var(--ux-ease);
  width: 44px;
}
.dsh-ux-switch[aria-checked='true'] {
  background: var(--ux-accent);
  border-color: var(--ux-accent);
}
.dsh-ux-switch:disabled { cursor: default; opacity: .45; }
.dsh-ux-switchKnob {
  background: var(--ux-dim);
  border-radius: 50%;
  height: 16px;
  left: 3px;
  position: absolute;
  top: 3px;
  transition: transform var(--ux-slow) var(--ux-ease),
              background-color var(--ux-slow) var(--ux-ease);
  width: 16px;
}
.dsh-ux-switch[aria-checked='true'] .dsh-ux-switchKnob {
  background: var(--ux-on-accent);
  transform: translateX(20px);
}
/* 行头里的开关小一号（30×18）：那里标题才 13px，44×24 会显得笨重。 */
.dsh-ux-switchSm { height: 18px; width: 30px; }
.dsh-ux-switchSm .dsh-ux-switchKnob { height: 12px; left: 2px; top: 2px; width: 12px; }
.dsh-ux-switchSm[aria-checked='true'] .dsh-ux-switchKnob { transform: translateX(12px); }

/* ══ 分段控件 ══════════════════════════════════════════════════════════════ */
.dsh-ux-seg {
  align-items: center;
  border: 1px solid var(--ux-rule-strong);
  border-radius: var(--ux-r-sm);
  display: inline-flex;
  flex: none;
  gap: 2px;
  padding: 2px;
}
.dsh-ux-segBtn {
  appearance: none;
  background: transparent;
  border: 0;
  border-radius: 6px;
  color: var(--ux-faint);
  cursor: pointer;
  font: inherit;
  font-size: 12px;
  height: 24px;
  line-height: 1;
  padding: 0 10px;
  transition: background-color var(--ux-fast) var(--ux-ease),
              color var(--ux-fast) var(--ux-ease);
  white-space: nowrap;
}
.dsh-ux-segBtn:hover { color: var(--ux-label); }
.dsh-ux-segBtnOn {
  background: var(--ux-well-fill);
  box-shadow: inset 0 0 0 1px var(--ux-rule-strong);
  color: var(--ux-label);
  font-weight: 600;
}
.dsh-ux-segSm .dsh-ux-segBtn { font-size: 11px; height: 20px; padding: 0 8px; }

/* ══ 芯片（状态 / 概览）═════════════════════════════════════════════════════
   折叠状态下每个行头右侧那个小胶囊：一眼看到这一栏当前是什么值。 */
.dsh-ux-chip {
  align-items: center;
  background: var(--ux-well-fill);
  border: 1px solid var(--ux-rule-strong);
  border-radius: 6px;
  color: var(--ux-faint);
  display: inline-flex;
  flex: none;
  font-size: 11px;
  gap: 5px;
  line-height: 1;
  max-width: 34ch;
  overflow: hidden;
  padding: 4px 7px;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.dsh-ux-chipDot {
  border-radius: 50%;
  flex: none;
  height: 5px;
  width: 5px;
}
.dsh-ux-chipOff { color: var(--ux-faint); opacity: .7; }
.dsh-ux-chipOn .dsh-ux-chipDot { background: var(--ux-ok); }
.dsh-ux-chipOff .dsh-ux-chipDot { background: var(--ux-faint); }
.dsh-ux-chipWarn { border-color: var(--ux-warn); color: var(--ux-warn); }
.dsh-ux-chipWarn .dsh-ux-chipDot { background: var(--ux-warn); }

/* ══ 说明折叠 ══════════════════════════════════════════════════════════════
   长解释的归宿。默认收起：卡片面上只留一行灰字，展开才读得完整。 */
.dsh-ux-note {
  border-top: 1px solid var(--ux-rule);
  padding: 8px 0 10px;
  width: 100%;
}
.dsh-ux-note > summary {
  align-items: center;
  border-radius: 4px;
  color: var(--ux-faint);
  cursor: pointer;
  display: inline-flex;
  font-size: 12px;
  gap: 4px;
  list-style: none;
  user-select: none;
}
.dsh-ux-note > summary::-webkit-details-marker { display: none; }
.dsh-ux-note > summary::after {
  /* 用 CSS 画的三角而不是字形：'▾' 在 9px 下会糊成一个小圆点。 */
  border-left: 3.5px solid transparent;
  border-right: 3.5px solid transparent;
  border-top: 4px solid currentColor;
  content: '';
  display: inline-block;
  height: 0;
  transition: transform var(--ux-slow) var(--ux-ease);
  width: 0;
}
.dsh-ux-note[open] > summary::after { transform: rotate(180deg); }
.dsh-ux-note > summary:hover { color: var(--ux-label); }
.dsh-ux-noteBody {
  color: var(--ux-faint);
  font-size: 12px;
  line-height: 1.7;
  margin-top: 6px;
  max-width: 68ch;
}
.dsh-ux-noteBody strong { color: var(--ux-dim); font-weight: 600; }
.dsh-ux-noteBody p { margin: 0 0 6px; }
.dsh-ux-noteBody p:last-child { margin-bottom: 0; }
.dsh-ux-noteBody code {
  background: var(--ux-well-fill);
  border-radius: 4px;
  font-size: 11px;
  padding: 1px 4px;
}

/* ══ 输入框 ════════════════════════════════════════════════════════════════ */
.dsh-ux-field {
  background: var(--ux-well-fill);
  border: 1px solid var(--ux-rule-strong);
  border-radius: var(--ux-r-sm);
  box-sizing: border-box;
  color: var(--ux-label);
  font: inherit;
  font-size: 12px;
  height: 30px;
  line-height: 1.4;
  min-width: 0;
  padding: 0 9px;
  transition: border-color var(--ux-fast) var(--ux-ease),
              background-color var(--ux-fast) var(--ux-ease);
  width: 100%;
}
.dsh-ux-field::placeholder { color: var(--ux-faint); }
.dsh-ux-field:hover:not(:disabled) { border-color: var(--ux-faint); }
.dsh-ux-field:focus {
  border-color: var(--ux-accent);
  outline: 2px solid var(--ux-focus);
  outline-offset: 1px;
}
.dsh-ux-fieldInvalid,
.dsh-ux-fieldInvalid:hover { border-color: var(--ux-danger); }
.dsh-ux-fieldArea { height: auto; line-height: 1.6; padding: 7px 9px; resize: vertical; }
.dsh-ux-fieldNum { text-align: right; }

/* ══ 键位胶囊 ══════════════════════════════════════════════════════════════ */
.dsh-ux-kbd {
  background: var(--ux-well-fill);
  border: 1px solid var(--ux-rule-strong);
  border-radius: 6px;
  color: var(--ux-label);
  font-size: 11.5px;
  line-height: 1;
  padding: 5px 8px;
  white-space: nowrap;
}

/* ══ 计价表 ════════════════════════════════════════════════════════════════
   金额那栏的核心：模型 × (峰/谷) × (未缓存/命中/输出)。数字右对齐、等宽。 */
.dsh-ux-priceTable {
  display: flex;
  flex-direction: column;
  gap: 14px;
  min-width: 0;
  padding: 4px 0 2px;
  width: 100%;
}
.dsh-ux-priceModel { display: flex; flex-direction: column; gap: 6px; }
.dsh-ux-priceModelHead {
  align-items: baseline;
  display: flex;
  gap: 8px;
  justify-content: space-between;
  min-width: 0;
}
.dsh-ux-notch { display: none; }
.dsh-ux-priceModelName {
  color: var(--ux-label);
  flex: 1 1 auto;
  font-size: 12.5px;
  line-height: 1.4;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.dsh-ux-priceGrid {
  align-items: center;
  display: grid;
  gap: 6px;
  grid-template-columns: 44px repeat(3, minmax(0, 1fr));
  width: 100%;
}
.dsh-ux-priceHead {
  color: var(--ux-faint);
  font-size: 10.5px;
  line-height: 1.2;
  text-align: right;
}
.dsh-ux-priceHead:first-child { text-align: left; }
.dsh-ux-priceTier {
  color: var(--ux-faint);
  font-size: 11px;
  line-height: 1;
  white-space: nowrap;
}

/* ══ ? 悬停说明 ════════════════════════════════════════════════════════════ */
.dsh-ux-hint {
  align-items: center;
  appearance: none;
  background: transparent;
  border: 1px solid var(--ux-rule-strong);
  border-radius: 50%;
  color: var(--ux-faint);
  cursor: help;
  display: inline-flex;
  flex: none;
  font: inherit;
  font-size: 9px;
  height: 14px;
  justify-content: center;
  line-height: 1;
  padding: 0;
  transition: border-color var(--ux-fast) var(--ux-ease),
              color var(--ux-fast) var(--ux-ease);
  width: 14px;
}
.dsh-ux-hint:hover,
.dsh-ux-hintOpen { border-color: var(--ux-faint); color: var(--ux-label); }
.dsh-ux-hintBubble {
  background: var(--dsw-specific-menu);
  backdrop-filter: var(--dsw-menu-backdrop-filter);
  border: 1px solid var(--ux-rule-strong);
  border-radius: var(--ux-r-sm);
  box-shadow: var(--dsw-elevation-prominent);
  box-sizing: border-box;
  color: var(--ux-dim);
  font-size: 12px;
  line-height: 1.65;
  padding: 8px 10px;
  pointer-events: none;
  position: fixed;
  white-space: pre-wrap;
  z-index: 1200;
}

/* ══ 空态 / 提示 ═══════════════════════════════════════════════════════════ */
.dsh-ux-hintText {
  color: var(--ux-faint);
  font-size: 12px;
  line-height: 1.6;
  margin: 8px 0;
  max-width: 68ch;
}
.dsh-ux-hintError { color: var(--ux-danger); font-size: 12px; line-height: 1.55; margin: 6px 0 0; }
.dsh-ux-rowCtl .dsh-ux-hintError { margin: 0; }

/* ══ 选中态按钮 ════════════════════════════════════════════════════════════
   一排里"当前是这个值"的那一枚（键位预设 / 尺寸预设 / 分类标签）。 */
.dsh-ux-btnOn {
  background: var(--ux-well-fill);
  border-color: var(--ux-faint);
  color: var(--ux-label);
  font-weight: 600;
}

/* ══ 自检表 ════════════════════════════════════════════════════════════════
   三列：标记 / 名称 / 详情。级别只染标记那一格 —— 整行染色读起来是一片花花绿绿。 */
.dsh-ux-table { display: flex; flex-direction: column; padding-bottom: 8px; }
.dsh-ux-tableRow {
  align-items: baseline;
  border-top: 1px solid var(--ux-rule);
  display: grid;
  font-size: 12px;
  gap: 8px;
  padding-block: 7px;
  grid-template-columns: 12px minmax(0, 132px) minmax(0, 1fr);
  line-height: 1.55;
  padding: 5px 0;
}
.dsh-ux-tableRow:first-child { border-top: 0; }
.dsh-ux-level { font-size: 11px; text-align: center; }
.dsh-ux-tableKey { color: var(--ux-dim); }
.dsh-ux-tableValue { color: var(--ux-label); min-width: 0; word-break: break-word; }

/* ══ 工具类（只做布局，不携带观感）═════════════════════════════════════════ */
.dsh-ux-stack { display: flex; flex-direction: column; gap: 8px; }
.dsh-ux-inline { align-items: center; display: flex; flex-wrap: wrap; gap: 6px; }
.dsh-ux-push { flex: 1 1 auto; }
.dsh-ux-mini { color: var(--ux-faint); font-size: 11.5px; line-height: 1.55; }
.dsh-ux-promptCard {
  background: var(--ux-well-fill);
  border: 1px solid var(--ux-rule);
  border-radius: var(--ux-r-sm);
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 8px;
}

/* ══ 窄面板（宿主设置面板可缩到 640，手机端更窄）═══════════════════════════ */
@media (max-width: 560px) {
  .dsh-ux-pageHead { gap: 8px; }
  .dsh-ux-pageActions { width: 100%; }
  .dsh-ux-row,
  .dsh-ux-rowHead { grid-template-columns: minmax(0, 1fr); gap: 8px; }
  .dsh-ux-rowCtl,
  .dsh-ux-rowHeadCtl { justify-content: flex-start; }
  .dsh-ux-priceGrid { grid-template-columns: 38px repeat(3, minmax(0, 1fr)); }
}

@media (prefers-reduced-motion: reduce) {
  .dsh-ux-settings *,
  .dsh-ux-settings *::after { transition-duration: 0s !important; }
  .dsh-ux-note > summary::after,
  .dsh-ux-chevron { transition: none !important; }
}
`

/** 注入设置页样式表；返回卸载器（随插件 fiber 回收）。 */
export function installSettingsCardStyle(): () => void {
  const tag = document.createElement('style')
  tag.dataset.plugin = 'dsh-composer-ux-settings'
  tag.textContent = CARD_CSS
  document.head.appendChild(tag)
  return () => { tag.remove() }
}

/** 测试用：拿到样式表原文（test/client-registration.mjs 会检查类名是否真的定义了）。 */
export const SETTINGS_CSS = CARD_CSS
