<!-- 根据传入的一枚棋子显示位置、阵营和字图，并处理选中、上一步的光效。
     只管显示。暗子保留原位字样直到落地，走法与实际身份仍由规则层决定。 -->
<script setup lang="ts">
import { shallowRef, watch } from 'vue'
import { orient } from '../boardView'
import { coordinates } from '../coordinates'
import type { Piece } from '../pieces'

const props=defineProps<{ atlas: string; piece: Piece; selected: boolean; recent: boolean; light?: string; flipped?: boolean; destination?: number }>()

// 走后揭子沿用普通棋子的位移动画。减少动态效果、原地揭子和回退时立即换面。
const travelling=shallowRef<Piece>()
watch(()=>props.piece,(next,old,clean)=>{
  travelling.value=undefined
  if(!old.covered||next.covered||next.at===old.at||window.matchMedia('(prefers-reduced-motion: reduce)').matches)return
  travelling.value=old
  // 没有 transitionend 的情形（例如切到后台）也要能换面。
  const timer=window.setTimeout(()=>travelling.value=undefined,300)
  clean(()=>window.clearTimeout(timer))
})

// 字图顺序与 tools/render_pieces.py 一致。独立于 Android 系统的字体回退。
// 种类决定贴图列，阵营决定行。切换中文显示名不影响棋子的外观。
const glyphColumn: Record<Piece['kind'], number> = {
  rook: 0, horse: 1, elephant: 2, advisor: 3, general: 4, cannon: 5, pawn: 6,
}

// 位移百分比按单个格子的宽高计算，棋子因此能随棋盘一起缩放。
function pieceTransform(at: number) {
  const { row, column } = coordinates(at)
  return `translate(${column * 100}%, ${row * 100}%)`
}
</script>

<template>
  <div class="token" aria-hidden="true" :data-piece-id="piece.id"
    @transitionend.self="travelling=undefined"
    :class="[travelling?.side ?? piece.side, light, { selected, recent, advising: destination !== undefined }]"
    :style="{ transform: pieceTransform(orient(piece.at,flipped)),
      '--origin': pieceTransform(orient(piece.at,flipped)),
      '--destination': destination !== undefined ? pieceTransform(destination) : undefined }">
    <span v-if="light" class="light" />
    <span v-if="travelling || piece.covered" class="disc lettering hidden-face">{{travelling?.name ?? piece.name}}</span>
    <span v-else-if="piece.extra" class="disc lettering fused">{{piece.name}}</span>
    <span v-else-if="!atlas" class="disc lettering">{{ piece.name }}</span>
    <span v-else class="disc" :data-label="piece.name" :style="{ backgroundImage: 'url(' + atlas + ')', backgroundPositionX: glyphColumn[piece.kind] * 100 / 6 + '%' }" />
    <b v-if="piece.frozen||piece.muted" class="effect">{{piece.frozen?'锁':'禁'}}{{piece.frozen||piece.muted}}</b>
  </div>
</template>

<style scoped>
/* 外层定位，内层负责木质贴图和抬起效果。两种变换互不覆盖。 */
.token {
  position:absolute; left:0; top:0; width:calc(100% / var(--columns)); height:calc(100% / var(--rows)); pointer-events:none;
  display:grid; place-items:center; transition:transform .21s ease-out;
}
.disc {
  width:88%; aspect-ratio:1;
  background:0 0 / 700% 200% no-repeat;
  filter:drop-shadow(.15cqw .6cqw .34cqw #27160580);
  transition:transform .15s ease-in, filter .15s ease-in;
}
.lettering {
  display:grid; place-items:center; border-radius:50%; border:.28cqw solid #87512b;
  box-shadow:inset 0 0 0 .45cqw #f7d494, inset 0 0 0 .62cqw currentColor, 0 .4cqw #804619;
  background:radial-gradient(circle at 40% 28%,#fff4d3,#f4c279); color:#231912;
  font:bold 6.2cqw/1 var(--brush);
}
.red .lettering { color:#ae261c }
.red .disc { background-position-y:100% }
/* 棋子平移时先保持悬空，最后一段再着盘。 */
.recent:not(.selected) .disc { transition-delay:.08s }
/* 上一步留下静态珠白光环，当前选择抬起并显示四角。 */
.recent { z-index:1 }
.recent::before {
  content:''; position:absolute; inset:-4%; border:max(2px,.53cqw) solid white; border-radius:50%;
  box-shadow:0 0 .38cqw #344033,0 0 1.2cqw .26cqw white,inset 0 0 1cqw white;
}
.selected { z-index:2 }
.selected .disc { transform:translateY(-21%) scale(1.035); filter:drop-shadow(.25cqw 2.15cqw .62cqw #192017a8); transition-timing-function:ease-out }
.selected::before {
  content:''; position:absolute; inset:4%; border-radius:50%; background:#3475ed52;
  box-shadow:0 .12cqw .95cqw .19cqw #2861b677;
}
.selected::after {
  content:''; position:absolute; inset:-3% -2% 0; border-radius:12%;
  --line:linear-gradient(#184dab 0 0);
  background:
    var(--line) left top, var(--line) right top, var(--line) left bottom, var(--line) right bottom,
    var(--line) left top, var(--line) right top, var(--line) left bottom, var(--line) right bottom;
  background-repeat:no-repeat;
  background-size:27% 6%,27% 6%,27% 6%,27% 6%,6% 27%,6% 27%,6% 27%,6% 27%;
  filter:drop-shadow(0 0 1px #fff);
}
@media (prefers-reduced-motion: reduce) { .token,.disc {transition:none} }
/* 威胁圈贴近木质边缘，起终点白圈与蓝色选择框各保留一层。 */
.light {
  position:absolute; inset:2.5%; border-radius:50%; pointer-events:none;
  border:max(2px,.54cqw) solid var(--lamp);
  box-shadow:0 0 .5cqw .2cqw var(--lamp), 0 0 1.15cqw .42cqw var(--glow),
    inset 0 0 .65cqw var(--lamp);
}
.danger { --lamp:#ff3739; --glow:#ff1821c9 }
.opportunity { --lamp:#46fa68; --glow:#04cf47cf }
.selected .light {opacity:.88}
.advising { animation:demonstrate 1.55s infinite; z-index:6 }
.advising .disc { transform:translateY(-7%) scale(1.04); filter:drop-shadow(0 1cqw .5cqw #17283ca8) }
.advising .light, .advising::before { visibility:hidden }
@keyframes demonstrate {
  0%,12% { transform:var(--origin); animation-timing-function:ease-in-out }
  59%,72% { transform:var(--destination); animation-timing-function:ease-in }
  85%,100% { transform:var(--origin) }
}
@media (prefers-reduced-motion:reduce) { .advising {animation:none} }
.token .disc.hidden-face {color:#f3d491;background:radial-gradient(circle at 40% 28%,#396058,#0e302e);font: bold 5.7cqw var(--brush);border:2px dashed #ffe39a}
.token.red .disc.hidden-face{background:radial-gradient(circle at 40% 28%,#ac4432,#611c15)}
.token .disc.hidden-face::after{content:'暗';position:absolute;right:-10%;bottom:-6%;background:#27231d;color:#ffe5a1;font: bold max(9px,2.1cqw)/1.2 sans-serif;border-radius:3px;padding:1px 2px}
.token .disc.fused {font:bold 3.4cqw var(--brush);background:linear-gradient(130deg,#fff9da,#ecb464);border-color:#834416}
.effect {position:absolute;bottom:0;right:-5%;font: bold max(10px,2.15cqw)/1.35 sans-serif;background:#273a66;color:white;border-radius:.6cqw;padding:0 .4cqw}
</style>
