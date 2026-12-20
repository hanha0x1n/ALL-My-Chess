<!-- 根据传入的一枚棋子显示位置、阵营和字图，并处理选中、上一步的光效。
     只管显示。暗子保留原位字样直到落地，走法与实际身份仍由规则层决定。 -->
<script setup lang="ts">
import {loanName} from '../pieces'
import { computed } from 'vue'
import { orient } from '../boardView'
import { coordinates } from '../coordinates'
import type { Piece } from '../pieces'

const props=defineProps<{ atlas: string; before?:Piece; rebound?:number; linked?:boolean; ms?:number; ghost?:boolean; piece: Piece; selected: boolean; recent: boolean; light?: string; flipped?: boolean; destination?: number }>()

const emit=defineEmits<{land:[]}>()
// 暗子保留原位字样到达落点。合成时也先移动原棋子，落下后才显示成品。
const face=computed(()=>props.before??props.piece)
function landed(e:TransitionEvent){
  if(props.before&&e.propertyName==='transform')emit('land')
}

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
  <div aria-hidden="true" :data-piece-id="ghost ? undefined : piece.id"
    @transitionend.self="landed"
    :class="[ghost?'departing':'token', face.side, light, { moving:!!before, rebounding:rebound!==undefined, selected, recent, advising: destination !== undefined }]"
    :style="{ '--travel':ms ? ms+'ms' : undefined, transform: pieceTransform(orient(piece.at,flipped)),
      '--hit': rebound!==undefined?pieceTransform(rebound):undefined,
      '--origin': pieceTransform(orient(piece.at,flipped)),
      '--destination': destination !== undefined ? pieceTransform(destination) : undefined }">
    <span v-if="light" class="light" />
    <span v-if="face.covered" class="disc lettering hidden-face">{{face.name}}</span>
    <span v-else-if="face.extra" class="disc lettering fused">{{face.name}}</span>
    <span v-else-if="!atlas" class="disc lettering">{{ face.name }}</span>
    <span v-else class="disc" :data-label="face.name" :style="{ backgroundImage: 'url(' + atlas + ')', backgroundPositionX: glyphColumn[face.kind] * 100 / 6 + '%' }" />
    <div v-if="!ghost" class="badges">
      <b v-if="piece.frozen" class="effect">锁{{piece.frozen}}</b>
      <b v-if="piece.muted" class="effect">禁{{piece.muted}}</b>
      <b v-if="piece.shield" class="effect shield">盾{{piece.shield}}</b>
      <b v-if="piece.bomb" class="effect bomb">爆{{piece.bomb}}</b>
      <b v-if="piece.lives||linked" class="effect heart">♥{{piece.lives||'B'}}</b>
      <b v-if="piece.loan" class="effect horse">{{loanName(piece.loan.kind)}}{{piece.loan.turns}}</b>
    </div>
  </div>
</template>

<style scoped>
/* 外层定位，内层负责木质贴图和抬起效果。两种变换互不覆盖。 */
.token,.departing {
  position:absolute; left:0; top:0; width:calc(100% / var(--columns)); height:calc(100% / var(--rows)); pointer-events:none;
  display:grid; place-items:center; transition:transform var(--travel,.21s) cubic-bezier(.33,.05,.24,1);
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
/* 位移在外层，抬落在内层。吃子目标在来子接近时才淡出，点击区始终按实际局面计算。 */
.token.moving { z-index:4 }
.moving .disc {animation:carry var(--travel) ease-in-out both}
.departing {animation:captured var(--travel) linear both}
@keyframes carry {
  0% {transform:translateY(-5%) scale(1.01)}
  27%,58% {transform:translateY(-16%) scale(1.06);filter:drop-shadow(0 1.55cqw .55cqw #291b1590)}
  89% {transform:translateY(1%) scale(.985)}
  100% {transform:translateY(0) scale(1)}
}
@keyframes captured {0%,52% {opacity:1} 86%,100% {opacity:0}}
@media (prefers-reduced-motion: reduce) {
  .token,.disc {transition:none}
  .moving .disc,.departing {animation:none}
}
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
:is(.token,.departing) .disc.hidden-face {color:#f3d491;background:radial-gradient(circle at 40% 28%,#396058,#0e302e);font: bold 5.7cqw var(--brush);border:2px dashed #ffe39a}
:is(.token,.departing).red .disc.hidden-face{background:radial-gradient(circle at 40% 28%,#ac4432,#611c15)}
:is(.token,.departing) .disc.hidden-face::after{content:'暗';position:absolute;right:-10%;bottom:-6%;background:#27231d;color:#ffe5a1;font: bold max(9px,2.1cqw)/1.2 sans-serif;border-radius:3px;padding:1px 2px}
:is(.token,.departing) .disc.fused {font:bold 3.4cqw var(--brush);background:linear-gradient(130deg,#fff9da,#ecb464);border-color:#834416}
.badges{position:absolute;bottom:-2%;right:-4%;width:106%;display:flex;flex-wrap:wrap;justify-content:flex-end;gap:1px}
.effect.shield{background:#086584}
.effect.bomb{background:#a7330d}
.effect.heart{background:#93234c}
.effect.horse{background:#125840}
.rebounding{animation:rebound .46s both;z-index:7}
.rebounding .disc{animation:lift-back .46s both}
@keyframes rebound{
  0%{transform:var(--origin);animation-timing-function:ease-in}
  43%,53%{transform:var(--hit);animation-timing-function:ease-out}
  100%{transform:var(--origin)}
}
@keyframes lift-back{0%,100%{transform:none}30%,65%{transform:translateY(-9%) scale(1.045)}}
@media(prefers-reduced-motion:reduce){.rebounding,.rebounding .disc{animation:none}}
.effect {font: bold max(10px,2.15cqw)/1.35 sans-serif;background:#273a66;color:white;border-radius:.6cqw;padding:0 .4cqw}
</style>
