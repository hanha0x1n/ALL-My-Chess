// 判断一次鼠标或触屏点击是否落在交叉点的有效圆内。
// 坐标和按钮边界都用视口中的 CSS 像素，滚动或缩放后仍用同一套计算。
type CellBounds = { left: number; top: number; width: number; height: number }

// 半径按相邻点间距的 45% 计算，两个有效圆之间留下 10% 的空隙。
const RADIUS_RATIO = 0.45

export function hitsPoint(x: number, y: number, cell: CellBounds): boolean {
  const { left, top, width, height } = cell
  if (width <= 0 || height <= 0) return false
  const dx = x - (left + width / 2)
  const dy = y - (top + height / 2)
  // 距离和半径都非负，比较平方就能保留边界上的有效点击。
  const radius = Math.min(width, height) * RADIUS_RATIO
  return dx * dx + dy * dy <= radius * radius
}
