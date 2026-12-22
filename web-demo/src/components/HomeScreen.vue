<!-- 首页只选模式。规则、局面和对手按步骤配置，启动时复制一份独立的规则快照。 -->
<script setup lang="ts">
import {ref,computed,onMounted,onUnmounted} from 'vue'
import {account,localKey,changeItem} from '../platform'
import PositionEditor from './PositionEditor.vue'
import {levels,type Options} from '../positionCode'
import {presets} from '../localMatch'
import {goals} from '../variantGoals'
import {combos,begin,blank,creationDefaults,groups,special,summary,validateSetup,type Flag,type Launch} from '../variant'
import type {RoomOptions} from '../roomProtocol'
import type {Setup} from '../variant'
const props=defineProps<{timedVariants?:boolean;summaryText?:string;warning?:string;resumeSpecial?:boolean
  roomEditor?:{mode:'create'|'custom';setup:Setup;fen?:string}}>()
const emit=defineEmits<{challenge:[];platform:[];start:[number,boolean,Options];resume:[];settings:[];friends:[options?:RoomOptions];special:[value:Launch];closeEditor:[];applyEditor:[setup:Setup,fen?:string];restore:[]}>()
const tiles=[
 ['online','联机对战','与好友同桌','M4 4h16v16H4z M4 12h16 M12 4v16 M7 7l2 2 M15 15l2 2'],
 ['ai','人机对战','五档棋力','M5 7h14l2 4v8H3v-8z M12 7V3 M10 3h4 M8 12v2 M16 12v2 M9 17h6'],
 ['challenge','残局闯关','连将型 · 开放型','M5 21V3m0 1h9l1 2h5l-2 4 2 4h-6l-1-2H5M2 21h6'],
 ['hidden','揭棋','阵营揭棋 · 纯揭棋','M12 2a10 10 0 1 1-.1 0 M9 9a3 3 0 1 1 4 3q-1 1-1 2 M12 17v.2'],
 ['custom','自定义棋局','摆棋与导入','M3 3h18v18H3z M3 9h18 M3 15h18 M9 3v18 M15 3v18 M3 3l6 6 M15 15l6 6'],
 ['create','创造模式','组合你的规则','M12 2L2 7l10 5 10-5z M2 12l10 5 10-5 M2 17l10 5 10-5']
] as const
const page=ref('home'), source=ref(''),editing=ref(false),tab=ref(0)
const setup=ref(blank()),fen=ref<string>(),player=ref('ai'),preset=ref(0),level=ref(1),black=ref(false),error=ref('')

// 房间复用原来的摆棋和规则页。副本只在确认时传回，取消不改候场中的对局。
if(props.roomEditor){
  const e=props.roomEditor
  setup.value=validateSetup(e.setup);fen.value=e.fen
  source.value=page.value=e.mode;editing.value=e.mode==='custom'
}
const untimed=computed(()=>props.timedVariants===false&&(!!fen.value||special(setup.value)))
const activeGroup=computed(()=>groups[tab.value]!)
const configKey=localKey('xiangqi.creation.rules')
defineExpose({openLocal:()=>choose('local')})
const title=computed(()=>source.value==='local'?'本机双人':tiles.find(t=>t[0]===source.value)?.[1])
function choose(k:string){
  if(k==='challenge')return emit('challenge')
  if(k==='online')return emit('friends')
  error.value='';source.value=k;setup.value=blank();fen.value=undefined;tab.value=0
  player.value=k==='local'?'local':'ai'
  page.value='play'
  if(k==='hidden'){setup.value.veil='camp';page.value='hidden'}
  if(k==='custom'){editing.value=true;player.value='local'}
  if(k==='create'){setup.value=creationDefaults();page.value='create'}
}
function back(){
  if(props.roomEditor&&(!editing.value||source.value==='custom'))return emit('closeEditor')
  error.value=''
  if(editing.value){editing.value=false;if(!fen.value&&source.value==='custom')page.value='home';return}
  if(page.value==='play'&&['create','hidden'].includes(source.value)){page.value=source.value;return}
  page.value='home'
}
function escape(e:Event){
  if(editing.value||e.defaultPrevented||document.querySelector('dialog[open]')||page.value==='home'||(e instanceof KeyboardEvent&&e.key!=='Escape'))return
  e.preventDefault();back()
}
onMounted(()=>{window.addEventListener('chess-back',escape);window.addEventListener('keydown',escape)})
onUnmounted(()=>{window.removeEventListener('chess-back',escape);window.removeEventListener('keydown',escape)})
function apply(text:string,pairs:{from:number;to:number}[]){
  fen.value=text;setup.value.pairs=pairs;editing.value=false;error.value=''
  if(props.roomEditor&&source.value==='custom')applyRoom()
}
function applyRoom(){
  if(!validate())return
  emit('applyEditor',validateSetup(setup.value),fen.value)
}
function toggle(k:Flag){
  const list=setup.value.flags
  if(list.includes(k)){
    if(setup.value.pairs.length&&Object.hasOwn(combos,k)){error.value='请先进入编辑棋局撤销阵前合成，再关闭合成选项';return}
    list.splice(list.indexOf(k),1)
  }
  else list.push(k)
  error.value=''
}
function validate(){
  try{begin(setup.value,fen.value);error.value='';return true}
  catch(e){error.value=(e as Error).message;return false}
}
function config(save:boolean){
  try{
    if(save){
      if(!validate())return
      localStorage.setItem(configKey,JSON.stringify({rules:setup.value,fen:fen.value}))
      changeItem('creation',{rules:setup.value,fen:fen.value})
      error.value='方案已保存到本机'
    }else{
      const data=JSON.parse(localStorage.getItem(configKey)??'null')
      if(!data)throw Error('还没有保存方案')
      const legacy=['first','three','ten','rooks'].includes(data.rules.goal)
      if(legacy)data.rules.goal='normal'
      const rules=validateSetup(data.rules)
      begin(rules,data.fen);setup.value=rules;fen.value=data.fen;error.value=legacy?'已载入方案。旧获胜条件已移除，请重新选择。':'已载入方案'
    }
  }catch(e){error.value=(e as Error).message}
}
function go(){
  if(!validate())return
  if(player.value==='room')return emit('friends',{untimed:untimed.value,preset:preset.value,fen:fen.value,
    setup:special(setup.value)?validateSetup(setup.value):undefined})
  const difficulty=player.value==='ai'?level.value:undefined
  if(special(setup.value)){
    emit('special',{untimed:untimed.value,setup:validateSetup(setup.value),fen:fen.value,preset:preset.value,black:black.value,level:difficulty})
  }
  else emit('start',preset.value,black.value,{untimed:untimed.value,fen:fen.value,difficulty})
}
</script>
<template>
  <PositionEditor v-if="editing" :initial="fen" :rules="setup" @apply="apply" @close="back"/>
  <div v-else class="home" :class="{config:page!=='home'}">
    <div class="scene">
      <svg class="sky" viewBox="0 0 500 200" aria-hidden="true">
        <circle fill="#bd442a" opacity=".83" cx="86" cy="85" r="66"/>
        <path fill="#153934" d="M302 55q16-3 23 6 6-9 21-12-13 5-20 17-9-9-24-11M371 45q8-2 15 3 3-6 13-8-9 4-13 12-5-5-15-7M403 74q14-3 21 3 4-8 16-11-11 6-15 16-10-8-22-8M273 31q6-2 11 2 3-5 10-6-7 4-10 9-6-4-11-5"/>
      </svg>
      <h1>中国象棋<span class="stamp">弈</span></h1>
      <div class="still" aria-hidden="true">
        <i class="black-general"></i><i class="red-horse"></i><i class="red-general"></i>
      </div>
    </div>

    <div class="paper">
      <template v-if="page==='home'">
        <div class="row"><h2>选局</h2><button class="link" aria-label="设置" @click="emit('settings')"><svg viewBox="0 0 24 24"><path d="M3 7h5m4 0h9M3 17h9m4 0h5M8 5h4v4H8zM12 15h4v4h-4z"/></svg>系统设置</button></div>
        <div class="tiles">
          <button v-for="[k,label,subtitle,path] of tiles" :key="k" :aria-label="label" @click="choose(k)">
            <svg viewBox="0 0 24 24"><path :d="path"/></svg>
            <span>{{label}}<small>{{subtitle}}</small></span>
          </button>
        </div>
        <button v-if="summaryText" aria-label="继续上一局" class="wide primary" @click="emit('resume')">继续对局 · {{summaryText}}</button>
        <button v-if="resumeSpecial" class="wide primary" @click="emit('restore')">继续特殊对局</button>
        <button aria-label="棋友大厅" class="wide club" @click="emit('platform')"><b>棋友大厅</b><small>{{account?.profile.name??'账号'}}　/　排位　/　历史对局</small><span>›</span></button>
        <p class="edition">中国象棋　/　v13.5.2</p>
      </template>
      <template v-else>
        <div class="row"><h2>{{title}}</h2><button class="link" aria-label="返回" @click="back">‹ 返回</button></div>
        <template v-if="page==='create'">
          <div class="choices tabs"><button v-for="(g,i) in groups" :key="i" :aria-pressed="tab===i" @click="tab=i">{{g.title}}</button></div>
          <div v-for="[k,name,help] in activeGroup.items" :key="k" class="flag">
            <span>{{name}}<small :id="'desc-'+k">{{help}}</small></span>
            <button type="button" role="switch" :aria-label="name" :aria-describedby="'desc-'+k"
              :aria-checked="setup.flags.includes(k)" @click="toggle(k)"><i></i></button>
          </div>
          <p v-if="tab===1">每方每种限用一次。借马、借車可在走前或走后施放，每手最多用一个技能。{{timedVariants===false?'不限时，手动跳过。':'每次选择限 5 秒，超时跳过。'}}除净化外不能选将帅。</p>
          <p v-if="tab===2">两枚棋子都要在己方半场，过河后不能参与合成。每方最多合成三次。局内占一手，保留第二枚的位置。阵前通过编辑棋局合成，不能留在炮位。</p>
          <p class="goal-title">获胜条件</p>
          <div class="choices goals"><button v-for="(label,k) in goals" :key="k" :aria-pressed="setup.goal===k" @click="setup.goal=k">{{label}}</button></div>
          <p v-if="setup.goal==='checks'">同一方连续 12 手将军。重复的将军局面必须变招，不将军则从头累计。</p>
          <div class="row links"><button class="link" @click="editing=true">编辑棋局</button><button class="link" @click="config(true)">保存方案</button><button class="link" @click="config(false)">读取方案</button><button class="link" @click="setup=blank();fen=undefined;error=''">清空</button></div>
          <p class="chosen">{{fen?'自定义 · ':''}}{{summary(setup)}}</p>
          <p>实验玩法可能失衡。局内可强制退出。</p>
        </template>
        <template v-else-if="page==='hidden'">
          <div class="choices"><button v-for="k in (['camp','mixed'] as const)" :key="k" :aria-pressed="setup.veil===k" @click="setup.veil=k">{{k==='camp'?'阵营揭棋':'纯揭棋'}}</button></div>
          <p class="chosen">{{setup.veil==='camp'?'双方各自混排，暗子按原位阵营操控。':'两方混排，走前按原位阵营操控，揭开后归实际阵营。'}}</p>
          <p>将帅明置。暗子按盘面字样走，落子后揭开。可吃敌方明子和任意暗子，可能误伤己方。再点原位取消选中。被将时必须应将。</p>
        </template>
        <template v-else>
          <div v-if="source==='custom'" class="row links"><button class="link" @click="editing=true">编辑棋局</button><button class="link" @click="source='create';page='create'">使用创造规则</button></div>
          <p v-if="fen||special(setup)" class="chosen">{{fen?'自定义 · ':''}}{{summary(setup)}}</p>
          <div class="choices" v-if="!['ai','local'].includes(source)">
            <button v-for="[k,label] in ([['ai','人机对战'],['local','本机双人'],['room','好友联机']] as const)" :key="k" :aria-pressed="player===k" @click="player=k">{{label}}</button>
          </div>
          <template v-if="player==='ai'">
            <p>{{special(setup)?'变体人机 · 本地计算':'皮卡鱼 · 本地计算'}}</p>
            <div class="choices"><button v-for="(name,i) in levels" :key="name" :aria-pressed="level===i" @click="level=i">{{name}}</button></div>
            <small v-if="special(setup)" class="chosen">{{['入门 · 优先看眼前收益','进阶 · 留意落点和换子','挑战 · 预判对手的反击','高手 · 推演攻防与反击','大师 · 加深搜索，优先计算强制走法'][level]}}</small>
          </template>
          <p v-if="untimed">本局不限时</p>
          <div v-else>
            <p>对局时限</p>
            <div class="choices"><button v-for="(rule,i) of presets" :key="i" :aria-pressed="preset===i" @click="preset=i">{{rule.name}}<small>{{rule.minutes}} 分 · {{rule.seconds}} 秒</small></button></div>
            <p>首手 {{presets[preset]!.opening}} 秒 · {{presets[preset]!.sandbox?'实战可用沙盘':'仅回放可用沙盘'}}</p>
          </div>
          <template v-if="player!=='room'">
            <p>下方执子</p>
            <div class="choices"><button :aria-pressed="!black" @click="black=false">红方</button><button :aria-pressed="black" @click="black=true">黑方</button></div>
          </template>
        </template>
        <button v-if="roomEditor" class="primary wide" @click="applyRoom">使用这套规则</button>
        <button v-else-if="page!=='play'" class="primary wide" @click="validate()&&(page='play')">选择对手</button>
        <button v-else class="primary wide" @click="go">{{player==='room'?'进入房间大厅':(special(setup)?resumeSpecial:summaryText)?'另开新局':'开始对局'}}</button>
      </template>
      <p v-if="warning||error" role="alert">{{error||warning}}</p>
    </div>
  </div>
</template>
<style scoped>
.wide.club{color:var(--ink);display:flex;align-items:center;gap:10px;background:#f4eddb;border:1px solid #bba780;border-radius:10px;padding:10px 14px}
.club b{margin-right:auto;font-size:17px}.club span{font-size:22px}.club small{font-size:13px;letter-spacing:0}

.choices.goals{display:grid;grid-template-columns:1fr 1fr;gap:6px}.goal-title{font-weight:700}
.scene {position:relative;container-type:inline-size;aspect-ratio:1.14;width:100%;isolation:isolate;overflow:clip}
.sky {position:absolute;left:0;top:0;width:100%}
h1 {position:absolute;top:22%;left:3%;font:900 20cqw/1.2 var(--brush);letter-spacing:.035em;color:#102f2d;white-space:nowrap;text-shadow:1px 2px 1px #fff5dc}
.stamp {vertical-align:top;width:7cqw;height:8cqw;font-size:5.1cqw;margin:3cqw 0 0 2cqw;text-shadow:none}
.still {position:absolute;inset:49% 0 0}
.still::before {content:"";position:absolute;inset:-50% -12%;transform:perspective(600px) rotateX(57deg) rotateZ(-14deg);background:repeating-linear-gradient(#173c3990 0 2px,transparent 2px 20cqw),repeating-linear-gradient(90deg,#173c3990 0 2px,transparent 2px 20cqw),#efe0ba90;mask-image:radial-gradient(ellipse,#000 15%,transparent 68%)}
.still i {position:absolute;width:29%;aspect-ratio:1;background:url('/pieces.png') 66.6667% 0/700% 200%;filter:drop-shadow(0 1.7cqw 0 #956132) drop-shadow(.7cqw 2cqw 1.1cqw #0925238a);transform:rotateX(40deg) rotate(12deg)}
.black-general {left:48%;top:0}
.still .red-general {left:26%;top:28%;width:34%;background-position-y:100%;transform:rotateX(39deg) rotate(-12deg)}
.still .red-horse {left:8%;top:4%;width:23%;background-position:16.6667% 100%;transform:rotateX(41deg) rotate(-22deg)}
.paper {background:linear-gradient(120deg,#fffdf3ef,#fff7e6ee),url('/mountains.jpg') top/cover;border-radius:16px;border:1px solid #bea77e;outline:1px solid #bc935477;outline-offset:-8px;padding:clamp(26px,3.5vw,46px);box-shadow:0 16px 42px #0c302b32}

.home{display:grid;width:min(1140px,94vw);grid-template-columns:1.13fr 1fr;gap:6%;align-items:center}
.paper{min-width:0}
.row,.choices{display:flex;align-items:center;justify-content:space-between;gap:8px}
h2{font:bold clamp(28px,3vw,36px) var(--brush);letter-spacing:.08em}
button{color:var(--ink);padding:12px 5px;justify-content:center;min-height:43px}
.link{background:none;border:none;gap:6px;font-size:15px}
.paper svg{width:24px;height:24px;stroke:currentColor;stroke-width:1.65;fill:none;stroke-linecap:round;stroke-linejoin:round}
.tiles{display:grid;grid-template-columns:1fr 1fr;gap:13px;margin:22px auto 12px}
.tiles button{gap:12px;text-align:left;justify-content:start;min-height:92px;padding:16px 11px;background:#fcf8ecbd;font:bold clamp(18px,1.55vw,23px) var(--brush);border:1px solid #cdbb98}
.tiles svg{width:28px;height:28px;flex:none;color:#a66531}
.tiles button:first-child,.tiles button:hover{background:var(--ink);color:#fff4dc}
.tiles button:first-child svg,.tiles button:hover svg{color:#e4c38c}
.tiles button:first-child small,.tiles button:hover small{color:#ede3c8}
small{display:block;font:normal 12px/1.5 'Microsoft YaHei',sans-serif;letter-spacing:0;margin-top:4px}
.edition{text-align:center;letter-spacing:.13em;margin:20px 0 0;font:13px Georgia,serif}
.wide{width:100%;margin-top:18px;min-height:50px;font-size:17px;color:#fff9e7}
.choices{margin:9px 0 16px}
.goals{display:grid;grid-template-columns:repeat(2,minmax(0,1fr))}
.choices button{display:block;flex:1;font-size:15px}
.choices [aria-pressed=true]{background:#deebdd;border-color:#376960;color:#104a41}
.tabs{margin:18px 0 8px}
.tabs [aria-pressed=true]{background:var(--ink);color:#fff7e2}
.flag{display:flex;align-items:center;gap:10px;padding:8px 5px;width:100%;border:none;border-bottom:1px solid #937f5d42;border-radius:0;justify-content:space-between;text-align:left;background:none;font:bold 16px sans-serif}
.flag button{display:flex;align-items:center;flex:none;width:44px;min-height:44px;padding:0;background:none;border:0}
.flag i{width:36px;height:21px;background:#b8bcb1;border-radius:15px;position:relative;flex:none}
.flag i:after{content:'';position:absolute;left:3px;top:3px;width:15px;height:15px;background:white;border-radius:50%}
.flag [aria-checked=true] i{background:#136359}
.flag [aria-checked=true] i:after{left:18px}
p{color:#4d655c;font-size:14px;line-height:1.6;margin-top:12px}
.chosen{background:#eee5cd80;border-left:3px solid #b67538;padding:10px}
.links .link{padding:5px 0;font-size:14px}
[role=alert]{color:var(--verm)}
@media(max-width:920px){.home{gap:3%;grid-template-columns:.85fr 1fr}.paper{padding:25px}.tiles button{gap:7px;padding:11px 8px}.tiles svg{width:22px}.tiles{gap:8px}}
@media(orientation:portrait),(max-width:700px){.home{grid-template-columns:1fr;width:min(100%,475px);gap:8px}.scene{width:min(78%,35svh);aspect-ratio:1.55;justify-self:center}.config .scene{display:none}.still{top:58%}h1{top:21%}.tiles button{min-height:75px}.paper{padding:22px}.tiles{margin-top:14px}.tiles small{font-size:11px}.choices{gap:4px}.choices button{font-size:14px}.edition{margin-top:10px}}
@media(max-width:365px){.tiles svg{display:none}.tiles button{justify-content:center;text-align:center}.paper{padding:18px}.links .link{font-size:12px}}
@media(orientation:landscape) and (max-height:540px){.home{width:min(98%,800px);grid-template-columns:.86fr 1fr}.paper{padding:16px}.tiles{margin:6px 0;gap:5px}.tiles button{min-height:54px;padding:6px}.tiles small{display:none}.edition{margin:8px 0}.config .scene{display:block}.choices{margin:5px 0}.choices button{padding:5px}.wide{margin-top:8px}}
/* 窄屏保留大厅入口和可点区域，优先压缩装饰与版本行。 */
@media(orientation:landscape) and (max-height:540px){
 .home:not(.config) .edition{display:none}
 .home:not(.config) .paper{padding:12px 15px}
 .home:not(.config) .wide.club{min-height:39px;padding:4px 9px;margin-top:0}
 .home:not(.config) .tiles button{min-height:43px;padding:4px}
 .home:not(.config) .scene{width:100%;max-height:76svh}
 .home:not(.config) .club small{white-space:nowrap}
 .home:not(.config) .club{gap:4px}
 .home:not(.config) .club small{font-size:11px}
}
@media(orientation:portrait) and (max-height:730px){
 .home:not(.config) .scene{width:min(72%,29svh)}
 .home:not(.config) .tiles button{min-height:62px}
 .home:not(.config) .wide.club{margin-top:3px;padding:6px 9px;min-height:43px}
 .home:not(.config) .club small{font-size:11px}
}
@media(max-height:600px) and (min-height:541px) and (orientation:landscape){
 .home:not(.config) .tiles button{min-height:77px}
 .home:not(.config) .wide.club{margin-top:6px}
}
</style>