// 测试构建指定 VITE_SERVER_URL=https://room.test。所有请求拦截至本机临时库，不连接线上。
const {chromium}=require('playwright')
const path=require('node:path'),assert=require('node:assert/strict')
const fs=require('node:fs')
async function run(){
 const {preview}=await import('vite')
 const site=path.resolve(process.argv[2]),out=path.resolve(process.argv[3])
 fs.mkdirSync(out,{recursive:true})
 const {createRoom}=await import('../server/room.ts')
 const {adminServer}=await import('../server/admin.ts')
 const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'chess-accounts-'))
 const file=path.join(dir,'temp.sqlite'),service=createRoom(true,file)
 const admin=adminServer(file,'admin-test-only')
 await new Promise(r=>admin.listen(0,'127.0.0.1',r))
 const server=await preview({configFile:false,build:{outDir:site},preview:{host:'127.0.0.1',port:0},
   plugins:[{name:'test-room',configurePreviewServer(s){s.middlewares.use(service.handle)}}]})
 const url='http://127.0.0.1:'+server.httpServer.address().port
 const browser=await chromium.launch({channel:'msedge',headless:true})
 const a=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true})
 const b=await browser.newPage()
 const click=(p,t)=>p.getByRole('button',{name:t,exact:true}).click()
 try{
  await a.addInitScript(()=>{
    window.androidBridge={}
    localStorage.setItem('xiangqi.hubServer','https://previous-host.invalid')
    localStorage.setItem('xiangqi.friend.v5.server','https://previous-room.invalid')
  })
  const leaks=[]
  await a.route('https://*.invalid/**',r=>{leaks.push(r.request().url());return r.abort()})
  await a.route('https://localhost/**',route=>route.fulfill({path:path.join(site,new URL(route.request().url()).pathname.slice(1)||'index.html')}))
  await a.route('https://room.test/**',async route=>{
    try{
      const req=route.request()
      const response=await route.fetch({url:url+new URL(req.url()).pathname,headers:{...req.headers(),origin:'https://localhost'}})
      assert.equal(response.headers()['access-control-allow-origin'],'https://localhost')
      await route.fulfill({response})
    }catch{if(!a.isClosed())await route.abort().catch(()=>{})}
  })
  for(const p of [b,a]){
    p.setDefaultTimeout(10000)
    await p.goto(p===b?url:'https://localhost/')
    await p.getByLabel('账号',{exact:true}).waitFor()
    assert.equal(await p.locator('form input').count(),2)
    assert.doesNotMatch(await p.locator('body').innerText(),/网址|联机设置|HTTPS/)
    if(p===a)await a.screenshot({path:path.join(out,'login.png')})
    await click(p,'注册账号')
    assert.equal(await p.locator('form input').count(),3)
    assert.equal(await p.locator('input[type=url]').count(),0)
    await p.getByLabel('账号',{exact:true}).fill(p===a?'deviceone':'webtwo')
    await p.locator('input[type=password]').first().fill('example-test-pass')
    await p.locator('input[type=password]').last().fill('example-test-pass')
    await click(p,'完成注册');await click(p,'棋友大厅')
    await click(p,'开始匹配')
  }
  for(const p of [a,b])await p.getByText('普通排位',{exact:true}).waitFor()
  assert.match(await a.locator('body').innerText(),/慢棋/)
  await a.screenshot({path:path.join(out,'android.png')})
  await click(a,'菜单');await click(a,'认输');await click(a,'确认认输')
  await b.getByRole('button',{name:'本局回放'}).waitFor()
  await a.reload();await click(a,'棋友大厅');await a.getByText(/黑铁Ⅳ 0 星/).first().waitFor()
  console.log('OK 包内页面模拟安卓来源，注册、网页匹配、固定慢棋、认输、重载保留会话和星级')
  const panel=await browser.newPage()
  panel.setDefaultTimeout(8000)
  await panel.goto('http://127.0.0.1:'+admin.address().port)
  await panel.fill('#key','admin-test-only');await click(panel,'进入管理台')
  for(const name of ['webtwo','deviceone'])await panel.getByText(name,{exact:true}).first().waitFor()
  await panel.screenshot({path:path.join(out,'admin.png')})
  console.log('OK 管理台可同时查到网页注册和模拟 APK 注册账号')
  await a.evaluate(()=>localStorage.removeItem('xiangqi.hub.v11'))
  await a.reload()
  await a.getByLabel('账号',{exact:true}).fill('deviceone')
  await a.getByLabel('密码',{exact:true}).fill('example-test-pass')
  await click(a,'登录')
  const guest=await browser.newPage()
  guest.setDefaultTimeout(9000)
  await guest.goto(url);await click(guest,'游客进入')
  const seats=[]
  for(const p of [a,guest]){
    p.on('request',req=>{
      if(/\/api\/room\/(create|join)$/.test(req.url())&&req.method()==='POST')seats.push(req.postDataJSON())
    })
    await click(p,'联机对战')
    await p.getByText('服务在线',{exact:true}).waitFor()
    assert.equal(await p.locator('input[type=url]').count(),0)
  }
  await guest.getByLabel('房间密码').fill('0123');await click(guest,'开一桌')
  const code=await guest.locator('.statusline strong').innerText()
  await click(a,'加入房间');await a.getByLabel('房间号').fill(code);await a.getByLabel('房间密码').fill('0123')
  await click(a,'入座');await guest.getByText('好友已加入',{exact:true}).waitFor()
  assert.equal(seats.length,2)
  assert.ok(seats.every(x=>!x.session&&!x.token))
  assert.deepEqual(leaks,[])
  console.log('OK 只输入账号密码登录、游客开房、登录玩家入座，旧地址不参与请求，普通房间不发送账号凭证')
 }catch(e){console.log((await a.locator('body').innerText()).slice(-340));throw e}
 finally{await browser.close();await server.close();service.close();admin.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
