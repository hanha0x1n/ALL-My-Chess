<!-- 自定义开局。点击下方棋子再放置，或用移动工具调整现有棋子。
     编辑阶段允许局面不完整，保存、导入和应用时统一通过 positionCode 校验。 -->
<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { opening, start, type Game, type Piece } from '../game'
import { fromFen, toFen, draftKey } from '../positionCode'
import ChessBoard from './ChessBoard.vue'

const props=defineProps<{initial?:string}>()
const emit=defineEmits<{apply:[fen:string];close:[]}>()
const board=ref<Game>(props.initial?fromFen(props.initial):start())
const pool=opening()
const types=pool.filter((p,i)=>pool.findIndex(q=>p.side===q.side && q.kind===p.kind)===i)
const selected=ref<number|null>(null)
const brush=ref<Piece|'move'|'erase'>('move')
const code=ref(toFen(board.value))
const message=ref('')
const undoStack=ref<Game[]>([])
const slots=(p:Piece)=>pool.filter(q=>q.side===p.side && q.kind===p.kind &&
  !board.value.pieces.some(used=>used.id===q.id))
const help=computed(()=>brush.value==='move'?'选中棋子，再点要移到的位置':brush.value==='erase'?'点击棋子即可移除':'点击交叉点放置'+brush.value.name)
function update(next:Game,keep=true){
  if(keep) undoStack.value.push(board.value)
  board.value={pieces:next.pieces,turn:next.turn}
  selected.value=null
  message.value=''
  code.value=toFen(next)
}
function place(at:number){
  const before=board.value
  const square=before.pieces.find(p=>p.at===at)
  const rest=before.pieces.filter(p=>p.at!==at)
  if(brush.value==='erase'){
    if(square) update({...before,pieces:rest})
    return
  }
  if(brush.value==='move'){
    if(selected.value===null || square) {
      selected.value=square && selected.value!==at?at:null
      return
    }
    update({...before,pieces:rest.map(p=>p.at===selected.value?{...p,at}:p)})
  } else {
    const fresh=slots(brush.value)[0]
    if(!fresh) { message.value='这类棋子已经用完';return }
    update({...before,pieces:[...rest,{...fresh,at}]})
  }
}
function action(mode:'save'|'load'|'import'|'copy'|'apply'){
  try {
    if(mode==='load'||mode==='import'){
      const text=mode==='load'?localStorage.getItem(draftKey):code.value
      if(!text) throw Error('没有可读取的局面')
      update(fromFen(text))
      brush.value='move'
      return
    }
    const text=toFen(board.value)
    fromFen(text)
    code.value=text
    if(mode==='apply') emit('apply',text)
    if(mode==='save'){localStorage.setItem(draftKey,text);message.value='已保存到本机'}
    if(mode==='copy'){
      const manual=()=>message.value='请长按下方局面码手动复制'
      if(!navigator.clipboard){manual();return}
      void navigator.clipboard.writeText(text).then(()=>message.value='局面码已复制，可分享给好友',manual)
    }
  }catch(e){message.value=(e as Error).message}
}
function close(e:Event){
  if(e instanceof KeyboardEvent && e.key!=='Escape') return
  e.preventDefault()
  emit('close')
}
onMounted(()=>{window.addEventListener('chess-back',close);window.addEventListener('keydown',close)})
onUnmounted(()=>{window.removeEventListener('chess-back',close);window.removeEventListener('keydown',close)})
</script>
<template>
  <div class="workshop">
    <div class="preview"><ChessBoard :game="board" :selected="selected" :playing="false" :show-lights="false" @choose="place"/></div>
    <div class="desk">
      <div class="bar"><h2>自定义棋局</h2><button class="link" @click="emit('close')">返回</button></div>
      <div class="bar"><button v-for="side in (['red','black'] as const)" :key="side" :aria-pressed="board.turn===side"
        @click="update({...board,turn:side})">{{side==='red'?'红':'黑'}}方先行</button></div>
      <div class="tray" v-for="side in ['red','black']" :key="side">
        <button v-for="p in types.filter(p=>p.side===side)" :key="p.id" :class="side" :aria-pressed="typeof brush==='object'&&brush.id===p.id"
          :disabled="!slots(p).length" @click="brush=p;selected=null;message=''">{{p.name}}<small>{{slots(p).length}}</small></button>
      </div>
      <div class="bar">
        <button :aria-pressed="brush==='move'" @click="brush='move';selected=null">移动</button>
        <button :aria-pressed="brush==='erase'" @click="brush='erase';selected=null">移除</button>
        <button :disabled="!undoStack.length" @click="update(undoStack.pop()!,false)">撤销</button>
        <button @click="update({turn:board.turn,pieces:[]})">清空</button>
        <button @click="update(start())">复原</button>
      </div>
      <p role="status">{{message||help}}</p>
      <textarea v-model="code" aria-label="局面码" placeholder="粘贴 FEN 局面码后点击导入" rows="2" spellcheck="false"></textarea>
      <div class="bar"><button @click="action('import')">导入</button><button @click="action('copy')">复制局面码</button>
        <button @click="action('save')">保存</button><button @click="action('load')">读取</button></div>
      <button class="primary" @click="action('apply')">使用这个局面</button>
    </div>
  </div>
</template>
<style scoped>
.workshop {display:grid;grid-template-columns:1.4fr 1fr;align-items:center;width:min(95vw,1120px);gap:4vw}
.preview {width:min(100%,80svh);justify-self:center}
.desk {padding:clamp(16px,2vw,30px);background:#fffbedf5;border:1px solid #ba965a;border-radius:16px;box-shadow:0 14px 42px #17363126;min-width:0}
.bar,.tray {display:flex;align-items:center;gap:6px;justify-content:space-between;margin-bottom:12px}
h2 {font:700 29px var(--brush)}
button {padding:10px 4px;font-size:14px;flex:1 0 auto}
.link {background:none;border:none;flex:0 0 auto}
.tray {display:grid;grid-template-columns:repeat(7,1fr);gap:7px}
.tray button {position:relative;aspect-ratio:1;border-radius:50%;padding:0;background:radial-gradient(#ffefcd,#ecc581);border-color:#a8743b;font:700 22px var(--brush);color:#201915}
.tray .red {color:var(--verm)}
.tray small {position:absolute;right:-2px;bottom:-4px;font:600 11px sans-serif;background:#fff8e7;padding:1px 3px;border-radius:6px}
.tray button:disabled {opacity:.38}
[aria-pressed=true] {outline:2px solid #21685f;background:#ddebe0}
p {font-size:14px;color:#814324;margin:6px 0}
textarea {width:100%;resize:vertical;color:#193932;border:1px solid #bfa97c;border-radius:6px;padding:6px;margin-bottom:6px}
.primary {width:100%;font-size:17px}
@media(max-width:800px),(orientation:portrait){.workshop{grid-template-columns:1fr;width:min(94vw,430px);gap:15px}.preview{width:min(100%,48svh)}.bar,.tray{margin-bottom:8px}button{padding:7px 3px}h2{font-size:22px}}
</style>
