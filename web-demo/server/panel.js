// 口令只存在本页内存。表格使用纯文本节点，日志不含新密码。
const el=id=>document.getElementById(id)
const box=document.querySelector('dialog')
let key='',logs=false,offset=0,player,revision=0
const text=(id,s)=>el(id).textContent=s
const options=(id,values)=>el(id).replaceChildren(...values.map(([v,t])=>new Option(t,v)))
async function api(input){
  const res=await fetch('/manage',{method:'POST',redirect:'error',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify(input)})
  const data=await res.json()
  if(!res.ok)throw Error(data.error)
  return data
}
function row(node,values,tag='td'){
  const tr=node.insertRow()
  for(const v of values){
    const cell=document.createElement(tag)
    if(v instanceof Node)cell.append(v)
    else cell.textContent=v
    tr.append(cell)
  }
}
async function load(){
  const req=++revision
  try{
    const d=await api({op:logs?'log':'list',search:el('query').value,offset})
    if(req!==revision)return
    el('auth').hidden=true
    el('desk').hidden=el('exit').hidden=false
    el('search').hidden=logs
    el('key').value=''
    text('toggle',logs?'账号管理':'操作日志')
    text('cols','');text('rows','')
    row(el('cols'),logs?['时间','账号','操作','内容','原因']:['账号','昵称','段位','排位胜 / 和 / 负','有效会话','状态','操作'],'th')
    if(logs){
      text('counts','管理员操作记录')
      for(const e of d.events)row(el('rows'),[new Date(e.stamp).toLocaleString(),e.login,e.action,e.detail,e.reason])
    }else{
      options('tier',d.tiers.map((name,i)=>[i,name]))
      text('counts','玩家 '+d.totals.players+'　封禁 '+d.totals.banned+'　已结束对局 '+d.totals.games)
      for(const u of d.users){
        const button=document.createElement('button')
        button.textContent='管理'
        button.onclick=()=>edit(u)
        row(el('rows'),[u.login,u.name,u.rank,[u.wins,u.draws,u.losses].join(' / '),u.sessions,u.banned?'已封禁':'正常',button])
      }
    }
    el('prev').disabled=!offset
    el('next').disabled=logs?d.events.length<25:!d.more
    text('page','第 '+(offset/25+1)+' 页'+(el('rows').rows.length?'':' · 暂无记录'))
  }catch(e){text('msg',e.message)}
}
function edit(u){
  player=u
  el('change').reset()
  text('err','')
  text('title',u.login+' · '+u.name)
  text('info',u.rank+'　最高 '+u.peak+'　连胜 '+u.streak+'　ID '+u.id)
  options('operation',[['name','更改昵称'],['rank','段位纠错'],['password','重置密码'],['kick','强制下线'],u.banned?['unban','解封']:['ban','封禁']])
  el('name').value=u.name
  el('tier').value=u.tier
  options('division',['Ⅳ','Ⅲ','Ⅱ','Ⅰ'].map((n,i)=>[i,n]))
  el('division').value=u.tier<6?Math.floor(u.stars/6):0
  el('stars').value=u.tier<6?u.stars%6:u.stars
  update()
  box.showModal()
}
function update(){
  const op=el('operation').value,tier=Number(el('tier').value)
  el('nickname').hidden=op!=='name'
  el('rank').hidden=op!=='rank'
  el('password').hidden=op!=='password'
  el('division').hidden=tier>=6
  el('stars').disabled=op!=='rank'
  el('stars').required=op==='rank'
  el('stars').max=tier<6?5:tier===6?50:tier===7?51:''
  text('note',['ban','kick','password'].includes(op)?'立即注销该账号所有登录会话。'+(op==='ban'?'解封前无法重新登录。':''):'')
}
el('tier').onchange=el('operation').onchange=update
el('auth').onsubmit=e=>{e.preventDefault();key=el('key').value.trim();text('msg','');load()}
el('search').onsubmit=e=>{e.preventDefault();offset=0;text('msg','');load()}
el('toggle').onclick=()=>{logs=!logs;offset=0;text('msg','');load()}
el('prev').onclick=()=>{offset=Math.max(0,offset-25);load()}
el('next').onclick=()=>{offset+=25;load()}
el('exit').onclick=()=>{key='';location.reload()}
el('cancel').onclick=()=>box.close()
box.onclose=()=>{el('pass').value=el('again').value=''}
el('change').onsubmit=async e=>{
  e.preventDefault()
  const op=el('operation').value
  const req={op,id:player.id,reason:el('reason').value}
  if(op==='password')Object.assign(req,{password:el('pass').value,confirmation:el('again').value})
  if(op==='name')req.name=el('name').value
  if(op==='rank'){
    req.tier=Number(el('tier').value)
    req.stars=Number(el('stars').value)+(req.tier<6?6*Number(el('division').value):0)
    req.previousTier=player.tier
    req.previousStars=player.stars
  }
  if(!confirm('确认对 '+player.login+' 执行「'+el('operation').selectedOptions[0].text+'」？'))return
  el('save').disabled=true
  try{
    const d=await api(req)
    box.close()
    text('msg',player.login+' · '+d.action+'完成')
    await load()
  }catch(e){text('err',e.message)}
  finally{el('save').disabled=false}
}
