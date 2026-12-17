/**
 * 纯页面刷新（0.32.0）。
 *
 * 为什么单独拎出来：标题栏的「刷新」与设置页页头的「刷新」是同一件事 —— 只重新加载当前
 * 页面（客户端 bundle 随页面走），**不重启宿主进程、不打断后端正在跑的会话**。
 * 把"调哪个对象、取哪个方法"收在一处，测试能注入假 window 直接验它真的调用了 reload。
 */

/** 够用的 location 形状（真浏览器里就是 `window.location`）。 */
export interface ReloadableLocation {
  reload(): void
}

/** 够用的 window 形状。 */
export interface ReloadableTarget {
  readonly location: ReloadableLocation
}

/**
 * 重新加载当前页面一次。
 *
 * @param target - 有 `location.reload()` 的对象；默认浏览器 `window`（SSR/测试里没有就静默返回 false）。
 * @returns 真的调用了 reload 返回 true；对象不可用返回 false。
 */
export function reloadCurrentPage(
  target: ReloadableTarget | undefined = typeof window === 'undefined' ? undefined : window as unknown as ReloadableTarget,
): boolean {
  if (target === undefined || typeof target.location?.reload !== 'function') return false
  target.location.reload()
  return true
}
