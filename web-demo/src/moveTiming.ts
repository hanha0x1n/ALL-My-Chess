// 棋子、落子声、绝杀开场共用一个移动时长。局面提交和计时不等待动效。
import type {Step} from './rules/movement.ts'
export function travelMs(step?:Step){
  if(!step||step.from===step.to||window.matchMedia('(prefers-reduced-motion: reduce)').matches)return 0
  const {from,to}=step
  const distance=Math.hypot(from%9-to%9,Math.floor(from/9)-Math.floor(to/9))
  return Math.round(Math.min(340,210+20*distance))
}
