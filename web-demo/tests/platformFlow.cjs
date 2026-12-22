// 两个独立浏览器与同账号第三端，覆盖游客、慢棋排位、邀请、断网与冲突。
const {chromium}=require('playwright')
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const out=path.resolve(process.argv[3])
fs.mkdirSync(out,{recursive:true})
async function main(){
 const {preview}=await import('vite')
 const srv=await preview({build:{outDir:path.resolve(process.argv[2])},preview:{host:'127.0.0.1',port:0}})
 const url='http://127.0.0.1:'+srv.httpServer.address().port
 const browser=await chromium.launch({channel:'msedge',headless:true})
 const pages=[],errors=[]
 async function open(width){
  const p=await browser.newPage({viewport:{width,height:width<500?844:800},hasTouch:width<500,isMobile:width<500})
  p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(10000)
  pages.push(p);await p.goto(url);await click(p,'游客进入');await btn(p,'棋友大厅').waitFor()
  return p
 }
 const btn=(p,name)=>p.getByRole('button',{name,exact:true})
 const click=(p,name)=>btn(p,name).click()
 const title=(p,t)=>p.getByText(t,{exact:true}).first().waitFor()
 const shot=async(p,k)=>{
  await p.screenshot({path:path.join(out,k+'.png'),fullPage:true})
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1))
 }
 async function auth(p,login,reg=true){
  await click(p,'棋友大厅');await click(p,'登录或注册')
  if(reg)await click(p,'注册账号')
  await p.getByLabel('账号',{exact:true}).fill(login)
  await p.getByLabel('密码',{exact:true}).fill('just-test-'+login)
  if(reg){
    const confirm=p.getByLabel('确认密码',{exact:true})
    await confirm.fill('different');await click(p,'完成注册');await title(p,'两次输入的密码不一致')
    await confirm.fill('just-test-'+login)
  }
  await click(p,reg?'完成注册':'登录')
  await btn(p,'开始匹配').waitFor()
 }
 try{
  const a=await open(390),b=await open(1280)
  await shot(a,'home')
  await auth(a,'playera');await auth(b,'playerb')
  await title(a,/普通排位.*慢棋/);await shot(a,'lobby')
  await click(a,'开始匹配');await click(a,'取消匹配')
  await click(b,'开始匹配');await btn(b,'取消匹配').waitFor();await click(a,'开始匹配')
  await Promise.all([a,b].map(p=>title(p,'普通排位')))
  await shot(a,'slow')
  for(const p of [a,b]){
    assert.match(await p.locator('body').innerText(),/慢棋/)
    assert.equal(await btn(p,'暂停').count(),0)
  }
  const red=(await a.locator('body').innerText()).includes('轮到你')?a:b
  await red.locator('[data-at="54"]').click();await red.locator('[data-at="45"]').click()
  await red.getByText('等待对方',{exact:false}).first().waitFor()
  await click(a,'菜单');await click(a,'认输');await click(a,'确认认输')
  for(const p of [a,b]){
    await btn(p,'本局回放').waitFor()
    const score=p.locator('.settlement').filter({hasText:p===a?'免扣':'胜局 +3'})
    await score.waitFor()
    const detail=await score.innerText()
    await click(p,'复盘');await p.getByText(/皮卡鱼 · 分析完成/).waitFor()
    await click(p,'走前');await click(p,'沙盘');await click(p,'返回复盘');await click(p,'退出复盘')
    assert.equal(await score.innerText(),detail)
    await click(p,'菜单');await click(p,'暂回首页');await click(p,'棋友大厅')
  }
  await title(a,/黑铁Ⅳ 0 星/)
  await a.locator('summary').filter({hasText:'个人战绩'}).click()
  await a.getByText(/最长 0 连胜/).waitFor()
  await shot(a,'profile')
  await a.locator('summary').filter({hasText:'升降段'}).click()
  await a.getByText(/王者满 50 星/).waitFor()
  await shot(a,'rules')
  await click(b,'排行');await title(b,/黑铁Ⅳ 3 星/);await shot(b,'leaderboard')
  console.log('OK 慢棋排位、取消匹配、双端实走与结算')
  await click(a,'棋友');await click(b,'棋友')
  await a.getByPlaceholder('输入好友账号').fill('playerb');await click(a,'添加好友');await click(b,'同意申请')
  await click(a,'邀请对局');await click(b,'接受邀请')
  for(const p of [a,b])await btn(p,'准备').waitFor()
  await click(a,'准备');await click(b,'准备')
  await title(a,'好友对局');await title(b,'好友对局')
  await click(b,'菜单');await click(b,'认输');await click(b,'确认认输')
  await click(a,'复盘');await a.getByText(/皮卡鱼 · 分析完成/).waitFor()
  await click(a,'沙盘');await click(a,'返回复盘');await click(a,'退出复盘')
  await btn(a,'本局回放').waitFor();await click(a,'菜单');await click(a,'暂回首页')
  await click(a,'棋友大厅');await title(a,/黑铁Ⅳ 0 星/);await click(a,'历史对局')
  await a.locator('button.record').filter({hasText:'排位'}).first().click()
  await click(a,'复盘');await a.getByText(/皮卡鱼 · 分析完成/).waitFor()
  await click(a,'退出复盘')
  console.log('OK 排位红黑两端、结算不重复、普通好友房零手、排位历史复盘')
  await click(a,'从头回放');await click(a,'上一步');await click(a,'下一步');await click(a,'收藏')
  const mark=async(p,n)=>{await p.locator('textarea').fill(n);await click(p,'保存批注')}
  const sync=async p=>{await p.getByRole('button',{name:/^同步/}).click();await p.getByRole('status').first().waitFor()}
  await mark(a,'开局观察');await sync(a);await shot(a,'replay')
  console.log('OK 好友邀请、接受、准备、友谊赛不计分，历史对局收藏批注')
  const c=await open(390);await auth(c,'playera',false);await click(c,'历史对局');await click(c,'只看收藏')
  await c.locator('button.record').first().click();assert.equal(await c.locator('textarea').inputValue(),'开局观察')
  await c.context().setOffline(true);await mark(c,'离线修改')
  await mark(a,'在线修改');await sync(a)
  await c.context().setOffline(false)
  await btn(c,'保留本机').waitFor();await shot(c,'conflict')
  await click(c,'保留本机');await title(c,'已与服务同步')
  await click(a,'返回历史对局');await sync(a)
  await a.locator('button.record').filter({hasText:'排位'}).first().click()
  assert.equal(await a.locator('textarea').inputValue(),'离线修改')
  await click(a,'返回历史对局');await click(a,'账号');await click(a,'退出账号');await click(a,'游客进入')
  await click(a,'棋友大厅');await click(a,'历史对局');assert.equal(await a.locator('button.record').count(),0)
  console.log('OK 同账号第三端、断网修改、恢复后冲突选择、退出后游客隔离')
  await click(a,'返回首页')
  const finish=async p=>{
    await click(p,'设置');await click(p,'本机双人');await click(p,'开始对局')
    for(const n of [54,45])await p.locator('[data-at="'+n+'"]').click()
    await click(p,'对局菜单');await click(p,'认输');await click(p,'确认');await click(p,'返回首页')
  }
  await finish(a)
  await click(a,'棋友大厅');await click(a,'历史对局')
  await a.locator('button.record').filter({hasText:'本机双人'}).first().waitFor()
  await click(a,'返回首页')
  await auth(a,'playera',false)
  await title(a,'已与服务同步');await click(a,'历史对局')
  assert.equal(await a.locator('button.record').filter({hasText:'本机双人'}).count(),0)
  await click(a,'返回首页')
  await click(a,'设置');await click(a,'青瓷竹影');await click(a,'完成')
  await click(a,'自定义棋局');await click(a,'保存');await click(a,'返回')
  await click(a,'创造模式');await a.getByRole('switch',{name:/自由兵卒/}).click()
  await click(a,'保存方案');await click(a,'返回')
  await finish(a);await click(a,'棋友大厅');await title(a,'已与服务同步')
  await click(c,'返回历史对局');await sync(c)
  await click(c,'返回首页')
  assert.equal(await c.evaluate(()=>document.documentElement.classList.contains('jade')),true)
  await click(c,'创造模式');await click(c,'读取方案')
  assert.equal(await c.getByRole('switch',{name:/自由兵卒/}).getAttribute('aria-checked'),'true')
  await click(c,'返回');await click(c,'自定义棋局');await click(c,'读取')
  assert.ok(!(await c.locator('body').innerText()).includes('没有可读取的局面'))
  await click(c,'返回');await c.context().setOffline(true);await click(c,'棋友大厅');await click(c,'历史对局')
  await c.locator('button.record').filter({hasText:'本机双人'}).first().click()
  assert.equal(await btn(c,'复盘').count(),0)
  await click(c,'从头回放');await click(c,'上一步')
  console.log('OK 游客与登录记录隔离，主题、摆棋、创造方案、单机终局跨端同步，离线回放')
  assert.deepEqual(errors,[])
 }catch(e){
  for(const [i,p] of pages.entries()){console.log(i,(await p.locator('body').innerText()).slice(-400));await p.screenshot({path:path.join(out,'fail'+i+'.png')})}
  console.log(errors);throw e
 }finally{await browser.close();await srv.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1})
