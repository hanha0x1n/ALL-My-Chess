// 使用 APK 解出的网页与独立的临时账号库测试 Android WebView 来源，保留真实手机验收。
const {chromium}=require('playwright')
const path=require('node:path'),assert=require('node:assert/strict')
const fs=require('node:fs')
async function run(){
 const {preview}=await import('vite')
 const site=path.resolve(process.argv[2]),out=path.resolve(process.argv[3])
 fs.mkdirSync(out,{recursive:true})
 const server=await preview({build:{outDir:path.resolve('dist-v1113')},preview:{host:'127.0.0.1',port:0}})
 const url='http://127.0.0.1:'+server.httpServer.address().port
 const browser=await chromium.launch({channel:'msedge',headless:true})
 const a=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true})
 const b=await browser.newPage()
 const click=(p,t)=>p.getByRole('button',{name:t,exact:true}).click()
 try{
  await a.addInitScript(()=>{window.androidBridge={}})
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
    if(p===a)await click(p,'联机设置 ＋')
    if(p===a)await p.locator('input[type=url]').fill('https://room.test/')
    await click(p,'注册账号')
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
 }catch(e){console.log((await a.locator('body').innerText()).slice(-340));throw e}
 finally{await browser.close();await server.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
