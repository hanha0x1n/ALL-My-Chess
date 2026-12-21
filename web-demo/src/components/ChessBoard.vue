<!-- 将底图、90 个点击区和棋子叠在同一块棋盘上，显示选中和上一步标记。
     点击在有效圆内才上报编号，键盘仍可直接激活。由 App.vue 决定选子或落子，棋局数据由外部传入。 -->
<script setup lang="ts">
import {loanName} from '../pieces'
import { computed, onUnmounted, shallowRef, watch } from 'vue'
import BoardEffects from './BoardEffects.vue'
import type {Variant} from '../variant'
import type {Effect} from '../variantSkills'
import { travelMs } from '../moveTiming'
import { usePieceAtlas } from '../pieceAtlas'
import { orient, threats, type MoveHints } from '../boardView'
import type { Step } from '../rules/movement'
import { hitsPoint } from '../pointHit'
import { findFinishes, type Finish } from '../tactics'
import MateScene from './MateScene.vue'
import BoardGrid from './BoardGrid.vue'
import ChessPiece from './ChessPiece.vue'
import { COLUMNS, POINT_COUNT, ROWS, coordinates } from '../coordinates'
import { finished, labels, type Game, type Piece } from '../game'

const props = defineProps<{ view?: 'live'|'review'|'trial'|'preview'; moveIndex?:number; marked?:Set<number>; perspective?: 'red'|'black'; showLights?: boolean; showRecent?: boolean; game: Game; selected: number | null; playing: boolean; targets?: MoveHints; flipped?: boolean; advice?: Step }>()
const emit = defineEmits<{ choose: [at: number]; mateDone: [] }>()

// 棋盘根据实际终局播放，独立于语音开关、走子来源和联网补回的步数。
// 实战只播一次。回放重新走到末手、沙盘重新将死均可再播，退出时不重播实战。
const mate = shallowRef<Finish[]>()
let liveShown = false
watch([() => props.game.end === 'checkmate', () => props.view], ([ended, view]) => {
  mate.value = undefined
  if (view === 'preview') return
  if (!view || view === 'live') {
    if (!ended) liveShown = false
    if (liveShown) return
    liveShown = ended
  }
  // 沙盘只播放通用绝杀动画，空列表让 MateScene 在动画结束时直接关闭。
  if (ended) mate.value = view==='trial' ? [] : findFinishes(props.game)
}, { immediate: true })
function dismissMate() {
  mate.value = undefined
  if (!props.view || props.view === 'live') emit('mateDone')
}

// 按钮先给出候选编号，再判断点击离中心有多远。点在空隙时保留原选择。
function choosePoint(event: MouseEvent, at: number) {
  // 键盘和辅助技术激活按钮时没有实际落点，沿用按钮自身的编号。
  if (event.detail !== 0) {
    const cell = (event.currentTarget as HTMLButtonElement).getBoundingClientRect()
    if (!hitsPoint(event.clientX, event.clientY, cell)) return
  }
  emit('choose', at)
}

// 显示位置与实战编号做同一个 180 度变换，显示、点击和支招共用映射。
const screen = (at: number) => orient(at,props.flipped)
const lights = computed(() => (props.showLights === false ? new Map() : threats(props.game,props.perspective??(props.flipped ? 'black' : 'red'))))
const route = computed(() => {
  if (!props.advice) return
  const a = coordinates(screen(props.advice.from)), b = coordinates(screen(props.advice.to))
  return { x1:a.column + .5, y1:a.row + .5, x2:b.column + .5, y2:b.row + .5 }
})

// 空位也可以被点到，所以先建满 90 个位置，再按编号放入现有棋子。
const cells = computed(() => {
  const points = Array<Piece | undefined>(POINT_COUNT).fill(undefined)
  for (const piece of props.game.pieces) points[piece.at] = piece
  return points.map((_,i) => ({ at:screen(i), piece:points[screen(i)] }))
})
// 只为发生位移的那枚棋子抬起、滑行和落下。所有对局都经过这里，包括 AI、远端和回放。
const renderId=(p:Piece)=>p.veilId??p.sources?.[0]??p.id
const flight=shallowRef<{before:Piece;id:number;victim?:Piece;ms:number}>()
let landing:number
function land(){
  window.clearTimeout(landing)
  flight.value=undefined
}
watch(()=>props.game.pieces,(pieces,old)=>{
  const step=props.game.last
  const ms=travelMs(step)
  if(!step||!ms){land();return}
  const before=old.find(p=>p.at===step.from)
  const moved=pieces.find(p=>p.at===step.to)
  if(!before||!moved||renderId(before)!==renderId(moved)){
    // 同一局面的房间刷新不打断动画，悔棋或重置则清场。
    if(!moved||flight.value?.id!==moved.id||flight.value.before.at!==step.from)land()
    return
  }
  land()
  flight.value={before,id:moved.id,victim:old.find(p=>p.at===step.to),ms}
  landing=window.setTimeout(land,ms+60)
})
onUnmounted(()=>window.clearTimeout(landing))
// 同一手追加技能时只播放新增效果。撤回与切换模式不重放攻击。
const events=shallowRef<Effect[]>([])
const eventId=shallowRef(0)
const bounce=computed(()=>events.value.find(e=>e.kind==='block'&&e.from!==undefined))
let expiry:number
watch([()=>props.game,()=>props.view,()=>props.moveIndex],([next,view,index],[prior,oldView,previous])=>{
  const g=next as Partial<Variant>,old=prior as Partial<Variant>
  if(!g.action||!g.fx?.length||view==='preview'||view!==oldView||(index??0)<(previous??0)){
    events.value=[];return
  }
  const same=old.action?.from===g.action.from&&old.action?.to===g.action.to&&old.turn===g.turn
  if(same&&old.action?.skill?.op===g.action.skill?.op)return
  const fresh=same?g.fx.slice(old.fx?.length??0):g.fx
  if(!fresh.length)return
  eventId.value++
  events.value=fresh
  window.clearTimeout(expiry)
  expiry=window.setTimeout(()=>events.value=[],900)
})
onUnmounted(()=>window.clearTimeout(expiry))
const atlas = usePieceAtlas()
const boardSize = { '--columns': COLUMNS, '--rows': ROWS }

// 程序行列从 0 开始，给屏幕阅读器的描述从 1 开始。
function describe(at: number, piece?: Piece) {
  const { row, column } = coordinates(screen(at))
  const point = `第${row + 1}行第${column + 1}列`
  const trace = props.game.last?.from === at && props.game.last.to!==at ? '，上一步起点' :
    props.game.last?.to === at ? '，上一步落点' : ''
  const light = lights.value.get(at)
  return point + trace + (piece?.covered ? labels[piece.side]+'暗子，按'+piece.name+'走' : piece ? labels[piece.side] + piece.name : '空位') +
    (piece?.frozen?'，定身剩余'+piece.frozen:'')+(piece?.muted?'，禁吃剩余'+piece.muted:'')+
    (piece?.shield?'，护盾'+piece.shield:'')+(piece?.bomb?'，自爆'+piece.bomb:'')+
    (piece?.lives?'，剩余生命'+piece.lives:'')+(piece?.loan?'，借'+loanName(piece.loan.kind)+'剩'+piece.loan.turns+'回合':'')+
    (props.marked?.has(at)?'，可选技能目标':'') +
    (light === 'danger' ? '，己方受威胁' : light === 'opportunity' ? '，对方可吃' : '') +
    (props.targets?.get(at) === 'risky' ? '，可走，可能丢子或换亏' :
      props.targets?.has(at) ? (piece ? '，可吃' : '，可走') : '')
}
</script>

<template>
  <div class="frame">
    <div class="board" :style="boardSize" role="group" :aria-label="flipped ? '中国象棋棋盘，黑方在下' : '中国象棋棋盘，红方在下'">
      <BoardGrid />
      <slot />
      <!-- 交叉点负责点击，棋子图层只负责显示。棋子移动后仍保留原来的身份。 -->
      <button v-for="{ piece, at } in cells" :key="at" class="point" :data-at="at"
        :aria-label="describe(at,piece)" :aria-pressed="selected===at" :disabled="playing || finished(game)"
        :class="{ marked:marked?.has(at), origin: showRecent !== false && game.last?.from === at, legal: targets?.has(at), risky: targets?.get(at) === 'risky', capture: !!piece,
          check: game.checked && piece?.kind === 'general' && piece.side === game.turn }" @click="choosePoint($event, at)" />
      <svg v-if="route" class="route" viewBox="0 0 9 10" aria-hidden="true">
        <line v-bind="route" stroke="#144269" stroke-width=".13"/>
        <line v-bind="route" stroke="#fff1a7" stroke-width=".065" stroke-dasharray=".14 .09"/>
        <circle :cx="route.x2" :cy="route.y2" r=".45" fill="#ffce5540" stroke="#fff29b" stroke-width=".08"/>
      </svg>
      <!-- 按身份跟踪组件。调整数组顺序或吃掉别的棋子时，同一枚棋子仍使用原节点。 -->
      <ChessPiece v-if="flight?.victim" ghost :piece="flight.victim" :atlas="atlas" :flipped="flipped"
        :ms="flight.ms" :selected="false" :recent="false"/>
      <ChessPiece v-for="piece in game.pieces" :key="renderId(piece)" :piece="piece" :atlas="atlas"
        :before="flight?.id===piece.id ? flight.before : undefined" :ms="flight?.id===piece.id ? flight.ms : undefined"
        @land="land"
        :flipped="flipped" :light="lights.get(piece.at)"
        :linked="game.pieces.some(q=>q.bond===piece.id||q.bond!==undefined&&piece.sources?.includes(q.bond))"
        :rebound="bounce?.from===piece.at ? screen(bounce.at) : undefined"
        :destination="advice?.from === piece.at ? screen(advice.to) : undefined"
        :selected="selected === piece.at" :recent="showRecent !== false && game.last?.to === piece.at" />
      <BoardEffects v-if="events.length" :key="eventId" :effects="events" :flipped="flipped"/>
    </div>
    <MateScene v-if="mate" :key="view" :last="game.last" :matches="mate" @done="dismissMate"/>
  </div>
</template>

<style scoped>
.point.marked{box-shadow:inset 0 0 0 .45cqw #0c879a,inset 0 0 0 .7cqw #fffbe5;border-radius:24%}

/* 木框、底纹和线条颜色。更换主题时先看这里。 */
.frame {
  position: relative;
  width: 100%;
  padding: 1.6%;
  border-radius: 2.5%;
  background: linear-gradient(132deg,#ab7043,#68351e 36%,#4b2b1f 72%,#935932);
  box-shadow: inset 0 0 0 2px #693e29, inset 0 0 0 4px #c08b53,0 4px 0 #43251a,0 18px 34px #152e2842;
}
.board {
  position: relative;
  width: 100%;
  aspect-ratio: var(--columns) / var(--rows);
  container-type: inline-size;
  display:grid;
  grid-template-columns: repeat(var(--columns),1fr);
  grid-template-rows: repeat(var(--rows),1fr);
  color: #657362;
  border-radius: 1%;
  overflow: visible;
  background:
    linear-gradient(#fffffe59,#d9e5cf26),url('/mountains.jpg') center top / 100% 320%, #c1c9b5;
  background-blend-mode: soft-light, multiply, normal;
  box-shadow: inset 0 0 18px #293b32a3;
  touch-action: manipulation;
  user-select:none;
  -webkit-user-select:none;
}
.point {
  position:relative; padding:0; border:0; background:none;
  display:grid; place-items:center; -webkit-tap-highlight-color: transparent;
}
.point:focus-visible { outline:3px solid #08665d; outline-offset:-3px; z-index:4 }
.point:disabled { background:transparent; cursor:default }
/* 上一步的起点是空位，白圈跟随交叉点；终点的光环跟随棋子。 */
.origin::before {
  content:''; position:absolute; inset:31%; border:max(1.5px,.3cqw) solid white; border-radius:50%;
  background:radial-gradient(circle,#fff 0 32%, #fff7 40%, transparent 65%);
  box-shadow:0 0 5px #394d44,0 0 10px #fff;
}
.route { position:absolute; inset:0; width:100%; height:100%; pointer-events:none; z-index:5;
  overflow:visible; filter:drop-shadow(0 1px 2px #173246) }
.route circle { animation: signal 1.55s ease-in-out infinite }
@keyframes signal { 0%,100% {opacity:.5} 60% {opacity:1} }
@media (prefers-reduced-motion:reduce) { .route circle {animation:none} }
/* 空位用圆点，吃子用四角标记，和棋子外围的威胁灯分开。 */
.point:not(:disabled):hover { filter:none }
.legal { --hint:#087944 }
.legal.risky { --hint:#c52b1b }
.legal.capture::before {
  content:''; position:absolute; inset:1%; z-index:4; pointer-events:none;
  --bar:linear-gradient(var(--hint) 0 0);
  background:
    var(--bar) left top, var(--bar) right top, var(--bar) left bottom, var(--bar) right bottom,
    var(--bar) left top, var(--bar) right top, var(--bar) left bottom, var(--bar) right bottom;
  background-size:24% 7%,24% 7%,24% 7%,24% 7%,7% 24%,7% 24%,7% 24%,7% 24%;
  background-repeat:no-repeat; filter:drop-shadow(0 0 1px white);
}
.legal:not(.capture)::after, .check::after {
  content:''; position:absolute; inset:35%; border-radius:50%; pointer-events:none;
  background:var(--hint); border:1.5px solid white; box-shadow:0 1px 4px #133e33aa;
}
.check::after {
  inset:1%; border:max(2px,.48cqw) solid #cf2d16; background:none; z-index:3;
  box-shadow:0 0 8px 2px #de3418a8;
}
</style>
