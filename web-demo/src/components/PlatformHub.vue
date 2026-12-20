<!-- 棋友大厅独立于棋盘。登录和退出后重新加载，单机、草稿、房间席位和待同步项均按账号隔离。 -->
<script setup lang="ts">
import {ref,shallowRef,computed,onMounted,onUnmounted,watch} from 'vue'
import {account,api,mobile,signIn,clearLogin,endpoint,entries,sync,changeItem,resolveConflict,managedKey,type Entry} from '../platform'
import type {Hub,Archive} from '../platformTypes'
import {rankText,matchRange} from '../ranking'
import RankPanel from './RankPanel.vue'
import {settingsKey} from '../localMatch'
import {localKey} from '../platform'
import {endings,labels,type Game} from '../game'
import {replay} from '../record'
import {fromFen} from '../positionCode'
import {variantReplay} from '../variant'
import {roomMode} from '../roomProtocol'
import ChessBoard from './ChessBoard.vue'

const emit=defineEmits<{back:[];enter:[];prefs:[raw:string|null]}>()
const tabs=['对战','棋友','排行','棋谱','账号']
const tab=ref(account?0:4),register=ref(false),login=ref(''),password=ref(''),nickname=ref(account?.profile.name??'')
const friend=ref(''),address=ref(localStorage.getItem('xiangqi.hubServer')??'')
const state=shallowRef<Hub>(),me=computed(()=>state.value?.profile??account?.profile)
// 离线重开显示上次成功同步的星级，排位成绩始终由服务端结算。
watch(me,(profile,previous)=>{
  if(account&&profile&&JSON.stringify(profile)!==JSON.stringify(previous)){
    try{signIn({profile,token:account.token},account.origin)}catch{status.value='无法缓存最新段位'}
  }
})
const status=ref(''),error=ref(''),busy=ref(false),online=ref(false),favorites=ref(false)
const data=shallowRef<Entry[]>([])
const pending=computed(()=>data.value.filter(i=>i.dirty).length)
const conflicts=computed(()=>data.value.filter(i=>i.conflict))
const selected=shallowRef<Archive>(),frames=shallowRef<Game[]>([]),step=ref(0),note=ref('')
const current=computed(()=>frames.value[step.value])
const value=(key:string)=>data.value.find(i=>i.key===key)?.value
const records=computed(()=>data.value.filter(i=>/^(match|record)\./.test(i.key)).map(i=>i.value as Archive)
  .filter(g=>g?.record&&(!favorites.value||value('star.'+g.id))).sort((a,b)=>b.played-a.played))
const info=(g:Archive)=>roomMode(g.record)+' · '+g.opponent
const result=(g:Archive)=>(g.record.winner?labels[g.record.winner]+'胜':'和棋')+' · '+(endings[g.record.end]??'终局')
const date=(n:number)=>new Date(n).toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'})
const titles:Record<string,string>={prefs:'系统设置',position:'普通局面',variantPosition:'特殊局面',creation:'创造方案',star:'收藏',note:'批注'}
const describe=(item:Entry)=>titles[item.key.split('.')[0]!]??'棋谱'
function refresh(){data.value=entries();emit('prefs',localStorage.getItem(localKey(settingsKey)))}
function review(g:Archive){
  try{
    const r=g.record
    frames.value=r.setup?variantReplay(r.setup,r.fen,r.plays??[],null):replay([...(r.opening??[]),...r.steps??[]],r.fen?fromFen(r.fen):undefined)
    selected.value=g;step.value=frames.value.length-1;note.value=String(value('note.'+g.id)??'')
    error.value=''
  }catch{error.value='无法还原这份棋谱，原记录已保留'}
}
function modify(key:string,v:unknown){
  try{changeItem(key,v);refresh();status.value=account?'已保存，点同步可发送到其他设备':'已保存在本机'}
  catch{error.value='请检查本机存储空间'}
}
function resolve(item:Entry,local:boolean){
  resolveConflict(item,local)
  refresh()
  if(selected.value&&item.key==='note.'+selected.value.id)note.value=String(value(item.key)??'')
  void synchronize()
}
let generation=0,alive=true,polling=false
async function run(task:()=>Promise<void>){
  if(busy.value)return
  busy.value=true;error.value='';status.value='';generation++
  try{await task()}catch(e){error.value=(e as Error).message}
  finally{busy.value=false}
}
async function authenticate(){
  await run(async()=>{
    const origin=endpoint(address.value)
    const h=await api<Hub>(register.value?'register':'login',{login:login.value,name:nickname.value,password:password.value},origin)
    if(mobile)localStorage.setItem('xiangqi.hubServer',origin)
    signIn(h,origin);sessionStorage.setItem('open-club','yes');location.reload()
  })
}
async function logout(){
  if(pending.value&&!confirm('仍有待同步内容，将留在本机该账号下。确认退出？'))return
  await run(async()=>{
    try{await api('logout')}catch(e){
      if(!confirm((e as Error).message+'。仅退出本机？'))return
    }
    clearLogin();location.reload()
  })
}
async function synchronize(){
  if(!account)return
  await run(async()=>{
    try{
      const was=state.value
      state.value=await api<Hub>('state');online.value=true
      if(!was)nickname.value=state.value.profile.name
      if(was?.queued&&!state.value.queued&&state.value.ticket&&state.value.ticket.token!==was.ticket?.token){enter();return}
      await sync()
      status.value='已与服务同步'
    }catch(e){online.value=false;throw e}
    finally{refresh()}
    if(pending.value)status.value='仍有资料待处理'
  })
}
function enter(){
  const seat=state.value?.ticket
  if(!seat||!account)return
  const store=mobile?localStorage:sessionStorage
  store.setItem(managedKey,JSON.stringify(seat));store.setItem(managedKey+'.server',account.origin)
  sessionStorage.setItem('hub-enter','yes')
  emit('enter')
}
function command(op:string,args:object={}){
  void run(async()=>{
    const previous=state.value?.ticket
    const h=await api<Hub>(op,args)
    state.value=h;online.value=true
    if(op==='cancel'&&h.ticket&&h.ticket.token!==previous?.token&&!h.queued){enter();return}
    if(op==='profile'){
      nickname.value=h.profile.name;signIn({...h,token:account!.token},account!.origin);status.value='昵称已更新'
    }
    if(op==='add')friend.value=''
    if((op==='queue'||op==='answer'&&'agree' in args&&args.agree)&&h.ticket&&!h.queued)enter()
  })
}
async function poll(){
  if(!account||busy.value||document.hidden||polling)return
  polling=true
  const run=generation
  try{
    const h=await api<Hub>('state')
    if(run!==generation||!alive)return
    const old=state.value
    if(old&&h.profile.name!==old.profile.name)nickname.value=h.profile.name
    state.value=h;online.value=true
    if(h.ticket&&!h.queued&&old?.ticket?.token!==h.ticket.token&&(old?.queued||old?.requests.some(r=>r.sent)))enter()
  }catch{if(run===generation)online.value=false}finally{polling=false}
}
function close(e?:Event){
  if(e instanceof KeyboardEvent&&e.key!=='Escape')return
  e?.preventDefault()
  if(busy.value)return
  if(selected.value){selected.value=undefined;return}
  if(state.value?.queued){command('cancel');return}
  emit('back')
}
let timer:number
onMounted(()=>{
  refresh()
  if(account){void synchronize();timer=window.setInterval(poll,2200)}
  window.addEventListener('online',synchronize)
  window.addEventListener('chess-back',close)
  window.addEventListener('keydown',close)
})
onUnmounted(()=>{
  alive=false;generation++;clearInterval(timer)
  window.removeEventListener('online',synchronize)
  window.removeEventListener('chess-back',close)
  window.removeEventListener('keydown',close)
})
</script>
<template>
<section class="club">
  <div class="heading line">
    <h2><i class="stamp">弈</i> 棋友大厅</h2>
    <button :disabled="busy" @click="close()">{{selected?'返回棋谱':state?.queued?'退出排队':'返回首页'}}</button>
  </div>
  <div class="line identity">
    <span>{{me?.name??'本机游客'}} <small>{{account?(online?'在线':'本机缓存'):'单机可用'}}</small></span>
    <button v-if="account" :disabled="busy" @click="synchronize">同步{{pending?' · '+pending:''}}</button>
  </div>
  <nav v-if="!selected">
    <button v-for="(t,i) in tabs" :key="t" :aria-pressed="tab===i" @click="tab=i;error='';status=''">{{t}}<sup v-if="i===1&&state?.requests.some(r=>!r.sent)">●</sup></button>
  </nav>
  <p v-if="error" role="alert">{{error}}</p>
  <p v-else-if="status" role="status">{{status}}</p>
  <div v-for="c in conflicts" :key="c.key" class="block conflict">
    <b>{{describe(c)}}有两份修改</b>
    <p>本机　{{c.value}}</p><p>服务端　{{c.conflict?.value}}</p>
    <div class="line"><button :disabled="busy" @click="resolve(c,true)">保留本机</button><button :disabled="busy" @click="resolve(c,false)">采用服务端</button></div>
  </div>
  <div v-if="selected&&current" class="review">
    <div class="boardwrap"><ChessBoard view="review" :game="current" :playing="true" :selected="null" :show-lights="false"/></div>
    <div>
      <h3>{{info(selected)}}</h3><p>{{result(selected)}}</p>
      <div class="line"><button :disabled="!step" @click="step--">上一步</button><b>{{step}} / {{frames.length-1}}</b><button :disabled="step===frames.length-1" @click="step++">下一步</button></div>
      <label>批注<textarea v-model="note" rows="4" maxlength="2000" placeholder="记录这局棋的想法"></textarea></label>
      <div class="line"><button @click="modify('star.'+selected.id,!value('star.'+selected.id))">{{value('star.'+selected.id)?'取消收藏':'收藏'}}</button><button class="primary" @click="modify('note.'+selected.id,note)">保存批注</button></div>
    </div>
  </div>
  <template v-else-if="tab===3">
    <div class="line"><h3>我的棋谱 · {{records.length}}</h3><button :aria-pressed="favorites" @click="favorites=!favorites">只看收藏</button></div>
    <p v-if="!records.length">{{favorites?'还没有收藏。':'完成一局后，来这里查看棋谱。'}}</p>
    <button v-for="g in records" :key="g.id" class="record line" @click="review(g)"><span>{{info(g)}}<small>{{date(g.played)}}　{{g.ranked?'排位':'休闲'}}</small></span><b>{{result(g)}}</b></button>
  </template>
  <form v-else-if="!account" @submit.prevent="authenticate">
    <h3>{{register?'注册棋手账号':'登录棋手账号'}}</h3>
    <p>游客存档留在本机。登录后可匹配、邀请好友和同步棋谱。</p>
    <label v-if="mobile">平台服务地址<input type="url" v-model="address" placeholder="https://…" required></label>
    <label>账号<input v-model.trim="login" minlength="3" maxlength="24" autocomplete="username" required placeholder="3 至 24 位字母、数字或下划线"></label>
    <label v-if="register">昵称<input v-model.trim="nickname" maxlength="16" placeholder="可选"></label>
    <label>密码<input type="password" v-model="password" minlength="8" maxlength="128" :autocomplete="register?'new-password':'current-password'" required placeholder="至少 8 位"></label>
    <div class="line"><button type="button" @click="register=!register">{{register?'已有账号':'注册账号'}}</button><button class="primary" :disabled="busy">{{register?'完成注册':'登录'}}</button></div>
  </form>
  <template v-else-if="tab===0&&me">
    <div class="block">
      <small>普通排位　/　慢棋</small>
      <RankPanel v-if="me.ladder" :me="me"/>
      <p v-else>连接新版平台后可查看段位。</p>
      <button class="primary full" :disabled="busy||!online" @click="command(state?.queued?'cancel':'queue')">{{state?.queued?'取消匹配':'开始匹配'}}</button>
      <p v-if="state?.queued">已等 {{Math.floor(state.queueMs/1000)}} 秒 · {{['同段位','相邻一段','相邻两段'][matchRange(state.queueMs)]??'不限段位'}}，请停留在大厅。</p>
      <p v-else>双方各 15 分钟，首手 30 秒，之后每步 90 秒。匹配成功后自动开局。</p>
    </div>
    <button class="full" v-if="state?.ticket" @click="enter">进入房间 {{state.ticket.code}}</button>
    <p>好友对局不计星。可在棋友页发起邀请。</p>
  </template>
  <template v-else-if="tab===1">
    <form class="line" @submit.prevent="command('add',{login:friend})"><input v-model.trim="friend" placeholder="输入好友账号" required><button :disabled="busy">添加好友</button></form>
    <div v-for="r in state?.requests" :key="r.id" class="line block">
      <span>{{r.profile.name}}<small>{{r.sent?'等待回应':'邀请你对局'}}</small></span>
      <button v-if="!r.sent" class="primary" :disabled="busy" @click="command('answer',{id:r.id,agree:true})">接受邀请</button>
      <button :disabled="busy" @click="command('answer',{id:r.id,agree:false})">{{r.sent?'撤回邀请':'拒绝'}}</button>
    </div>
    <p v-if="!state?.friends.length">添加后，对方可在棋友页确认申请。</p>
    <div class="line record" v-for="f in state?.friends" :key="f.profile.id">
      <span>{{f.profile.name}}<small>{{f.profile.login}}</small></span>
      <button v-if="f.status==='received'" :disabled="busy" @click="command('accept',{login:f.profile.login})">同意申请</button>
      <button v-if="f.status==='friends'" :disabled="busy||state?.queued" @click="command('invite',{login:f.profile.login})">邀请对局</button>
      <button :disabled="busy" @click="command('remove',{login:f.profile.login})">{{f.status==='friends'?'解除好友':f.status==='sent'?'撤回申请':'拒绝申请'}}</button>
    </div>
  </template>
  <template v-else-if="tab===2">
    <h3>普通排位 · 前 100 名</h3><p v-if="!state?.board.length">完成首场排位后上榜。</p>
    <div class="line record" v-for="(p,i) in state?.board" :key="p.id"><b>{{i+1}}</b><span>{{p.name}}<small>{{p.wins}} 胜　{{p.draws}} 和　{{p.losses}} 负</small></span><b>{{rankText(p.ladder)}}</b></div>
  </template>
  <template v-else-if="me">
    <h3>{{me.login}}</h3>
    <form class="line" @submit.prevent="command('profile',{name:nickname})"><input required aria-label="昵称" v-model.trim="nickname" minlength="2" maxlength="16"><button :disabled="busy">保存昵称</button></form>
    <p>进入大厅时自动同步。棋谱、收藏、批注、已保存的摆棋与创造方案、主题和设置随账号保存。未结束的单机局只保存在本机。</p>
    <button :disabled="busy" class="full" @click="logout">退出账号</button>
  </template>
</section>
</template>
<style scoped>
.club{width:min(96%,630px);background:#fffaf0f5;border:1px solid #c4ac83;box-shadow:0 14px 42px #143c3330;outline:1px solid #b9935a70;outline-offset:-8px;border-radius:18px;padding:clamp(19px,4vw,34px);color:var(--ink);overflow-wrap:anywhere}
.line,nav{display:flex;align-items:center;gap:8px;justify-content:space-between}
.line>span{margin-right:auto}.heading h2{font:700 clamp(22px,5vw,32px) var(--brush);white-space:nowrap}
button,input,textarea{font:inherit;min-height:42px;border:1px solid #b4bbac;border-radius:9px;padding:9px 12px;background:#fffaf0;color:var(--ink)}
button{font-size:15px;white-space:nowrap;justify-content:center}
button.primary,button[aria-pressed=true]{background:#155448;color:#fff;border-color:#155448}
button:disabled{opacity:.52}nav{margin:4px 0 18px;gap:4px}nav button{flex:1;padding:8px 2px}
.identity{min-height:50px;color:#24584d;margin:7px 0}.identity small{margin-left:8px}
.block{background:#f4ecd9;border-radius:12px;padding:16px 14px;margin:12px 0}
p{font-size:14px;line-height:1.7;color:#415d55;margin:10px 0}
h3{font:700 21px var(--brush);margin:12px 0}
input,textarea{width:100%;min-width:0;background:#fffefa;display:block;margin:5px 0;box-sizing:border-box}
label{display:block;margin:12px 0;font-size:15px}.full{width:100%;margin-top:12px}
.record{border:0;border-radius:0;border-bottom:1px solid #ded5be;text-align:left;padding:12px 0;width:100%;background:transparent}
.record small,.block span small{display:block;margin-top:4px}.record b{font-size:14px}
.boardwrap{width:min(100%,390px);margin:auto}.review{display:grid;gap:14px}
[role=alert],sup{color:var(--verm)}.conflict p{max-height:100px;overflow:auto}
@media(min-width:700px){.review{grid-template-columns:1.15fr 1fr;align-items:center}}
@media(max-width:420px){button{padding:8px;font-size:14px}.club{width:100%}.line{gap:5px}}
</style>
