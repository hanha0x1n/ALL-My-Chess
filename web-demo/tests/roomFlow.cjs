// 两个互相独立的浏览器会话，一个鼠标一个模拟触屏。只操作真实页面和房间服务。
const {chromium}=require('playwright')
const fs=require('node:fs')
const path=require('node:path')
const assert=require('node:assert/strict')
const out=path.resolve(process.argv[3])
fs.mkdirSync(out,{recursive:true})
async function run(){
  const {preview}=await import('vite')
  const server=process.argv[4]?null:await preview({build:{outDir:path.resolve(process.argv[2])},preview:{host:'127.0.0.1',port:0}})
  const url=process.argv[4]||'http://127.0.0.1:'+server.httpServer.address().port
  const browser=await chromium.launch({channel:'msedge',headless:true})
  const a=await browser.newPage({viewport:{width:1366,height:768}})
  const b=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true})
  const errors=[]
  const shot=(p,name)=>p.screenshot({path:path.join(out,name+'.png'),fullPage:true})
  const btn=(p,name)=>p.getByRole('button',{name,exact:true})
  const hit=(p,loc)=>p===b?loc.tap():loc.click()
  const click=(p,name)=>hit(p,btn(p,name))
  const see=(p,text)=>p.getByText(text,{exact:true}).first().waitFor()
  const play=async(p,from,to)=>{
    await hit(p,p.locator('[data-at="'+from+'"]'))
    await hit(p,p.locator('[data-at="'+to+'"]'))
  }
  const both=t=>Promise.all([see(a,t),see(b,t)])
  try {
    // 可选模拟 APK 的 https://localhost 来源。只把请求转给本机服务，不把它当作手机验收。
    const apk=process.argv[5]==='apk'
    if (apk) {
      const site=path.resolve(process.argv[2])
      await b.addInitScript(()=>{window.androidBridge={}})
      await b.route('https://localhost/**',route=>{
        const file=new URL(route.request().url()).pathname.slice(1)||'index.html'
        return route.fulfill({path:path.join(site,file)})
      })
      await b.route('https://room.test/**',async route=>{
        const req=route.request()
        const local=url+new URL(req.url()).pathname
        try {
          const response=await route.fetch({url:local,headers:{...req.headers(),origin:'https://localhost'}})
          assert.equal(response.headers()['access-control-allow-origin'],'https://localhost')
          await route.fulfill({response})
        } catch (e) {
          if (!b.isClosed()) await route.abort().catch(()=>{})
        }
      })
    }
    for (const p of [a,b]){
      p.setDefaultTimeout(5500)
      p.on('pageerror',e=>errors.push(e.message))
      await p.addInitScript(()=>{
        window.spoken=[]
        const play=HTMLMediaElement.prototype.play
        const tracks=new WeakSet()
        HTMLMediaElement.prototype.play=function(){
          if (this instanceof HTMLAudioElement && !tracks.has(this)) {
            tracks.add(this)
            this.addEventListener('playing',()=>window.spoken.push(new URL(this.currentSrc).pathname))
          }
          return play.call(this)
        }
      })
      await p.addInitScript(()=>sessionStorage.setItem('guest','yes'))
      await p.goto(apk && p===b?'https://localhost/':url)
      await click(p,'联机对战')
      if(apk&&p===b){
        await p.locator('input[type=url]').fill('https://room.test')
        await click(p,'检测连接')
      }
      await see(p,'服务在线')
    }
    const password=p=>p.locator('input[type=password]')
    for(const value of ['','12','abcd']){
      await password(a).fill(value)
      assert.equal(await password(a).evaluate(el=>el.checkValidity()),false)
    }
    await password(a).fill('0123')
    await click(a,'开一桌')
    const code=await a.locator('.statusline strong').innerText()
    assert.match(code,/^[1-9][0-9]{3}$/)
    await a.locator('summary').click()
    await click(a,'快棋')
    await click(a,'应用设置')
    await see(a,'设置已更新，请双方重新准备')
    await a.locator('summary').click()
    await click(b,'加入房间')
    await b.locator('input[placeholder=四位数字]').fill(code)
    await password(b).fill('9999')
    await click(b,'入座')
    await see(b,'房间密码错误')
    await password(b).fill('0123')
    await click(b,'入座')
    await both('好友已加入')
    await shot(a,'lobby')
    await click(a,'准备')
    await see(b,'红方已准备')
    await click(b,'准备')
    await both('初始局面')
    console.log('OK 密码、房号、同步设置、准备')
    await shot(a,'start')
    await click(b,'沙盘')
    await play(b,70,52)
    await play(b,0,18)
    await play(b,52,45)
    await see(b,'打死車')
    await b.waitForFunction(()=>window.spoken.includes('/voice/trap.wav'))
    await both('共 0 手')
    assert.deepEqual(await a.evaluate(()=>window.spoken),[])
    await click(b,'沙盘悔棋')
    await play(a,64,67)
    await both('共 1 手')
    await click(b,'退出沙盘')
    await both('第 1 手 · 红方炮八平五')
    await shot(b,'phone')
    await click(b,'对话')
    await click(b,'好棋')
    await both('黑方 · 好棋')
    for (const p of [a,b]) {
      await p.waitForFunction(()=>performance.getEntriesByType('resource').some(e=>e.name.endsWith('/voice/chat2.wav')))
    }
    await click(a,'对话')
    await a.locator('input[placeholder="给好友留言"]').fill('再来一局吗')
    await click(a,'发送')
    await both('红方 · 再来一局吗')
    await click(a,'悔棋')
    await click(b,'拒绝')
    await both('黑方拒绝悔棋')
    await click(a,'悔棋')
    await click(b,'同意')
    await both('共 0 手')
    await click(b,'暂停')
    await click(a,'同意')
    await both('双方暂停')
    await click(b,'继续对局')
    await both('继续对局')
    await play(a,64,67)
    await both('共 1 手')
    await b.reload()
    await click(b,'联机对战')
    await click(b,'重连上局')
    await see(b,'第 1 手 · 红方炮八平五')
    console.log('OK 双向对话、沙盘、拒绝及同意悔棋、暂停、刷新重连')
    let i=1
    for (const [from,to] of [[27,36],[67,31],[35,44],[70,52],[29,38],[52,49]]) {
      await play(i%2?b:a,from,to)
      await both('共 '+(++i)+' 手')
    }
    await both('红方胜 · 将死')
    await Promise.all([a,b].map(async page=>{
      await page.locator('.finale svg').waitFor()
      assert.equal(await page.locator('video').count(),0)
      await page.waitForFunction(()=>document.querySelector('video')?.currentTime>.08)
      assert.match(await page.locator('video').getAttribute('src'),/battery.mp4/)
    }))
    await shot(a,'result')
    await a.keyboard.press('Escape')
    await b.reload()
    await click(b,'联机对战')
    await click(b,'重连上局')
    await b.locator('.finale svg').waitFor()
    await b.waitForFunction(()=>document.querySelector('video')?.currentTime>.08)
    await b.locator('.film').click()
    assert.equal(await a.locator('.ending').count(),0)
    console.log('OK 联机双方先绝杀后重炮，终局重连补播，另一端不重复')
    await click(a,'本局回放')
    await click(a,'下一步')
    await click(a,'沙盘')
    await a.evaluate(()=>window.spoken=[])
    await play(a,27,36)
    await play(a,67,31)
    await a.waitForFunction(()=>window.spoken.includes('/voice/take.wav'))
    for(const [from,to] of [[35,44],[70,52],[29,38]])await play(a,from,to)
    await a.evaluate(()=>window.spoken=[])
    await play(a,52,49)
    await a.locator('.finale svg').waitFor()
    await a.waitForFunction(()=>window.spoken.includes('/voice/mate.wav'))
    await a.locator('.ending').waitFor({state:'detached'})
    assert.deepEqual(await a.evaluate(()=>window.spoken),['/voice/mate.wav'])
    await click(a,'退出沙盘')
    await see(a,'第 1 手 · 红方炮八平五')
    console.log('OK 联机沙盘打死車、对方无语音泄漏、回放沙盘吃子实播')
    await click(a,'退出回放')
    await click(a,'换边再战')
    await see(b,'好友想再来一局')
    await click(b,'换边再战')
    await both('共 0 手')
    // 换边后两端都要收到相同的真实落子，沙盘和实战走同一个入口。
    const peers=[b,a]
    for(const page of peers)await page.evaluate(()=>window.spoken=[])
    const rescue=[[54,45],[25,43],[81,54],[43,41],[64,55],[41,36]]
    for(const [i,[from,to]] of rescue.entries()){
      await play(peers[i%2],from,to)
      await both('共 '+(i+1)+' 手')
    }
    for(const page of peers)assert.deepEqual(await page.evaluate(()=>window.spoken),[])
    await play(b,45,36);await both('共 7 手')
    for(const page of peers){
      await page.waitForFunction(()=>window.spoken.length)
      assert.deepEqual(await page.evaluate(()=>window.spoken),['/voice/take.wav'])
    }
    console.log('OK 普通房换边后双方兵救俥不误报，吃炮均只实播吃')
    await click(a,'求和')
    await click(b,'同意')
    await both('和棋 · 双方同意和棋')
    await click(a,'解散房间')
    await click(a,'确认解散')
    await see(b,'房间已解散或席位已失效')
    if (!apk) {
      // 真时钟下断开先手网络，超过闪电棋首手 15 秒再回到原页面。
      await password(a).fill('0000')
      await click(a,'开一桌')
      const next=await a.locator('.statusline strong').innerText()
      await a.locator('summary').click()
      await click(a,'闪电棋')
      await click(a,'应用设置')
      await see(a,'设置已更新，请双方重新准备')
      await click(b,'加入房间')
      await b.locator('input[placeholder=四位数字]').fill(next)
      await password(b).fill('0000')
      await click(b,'入座')
      await both('好友已加入')
      await click(a,'准备')
      await click(b,'准备')
      await both('初始局面')
      assert.equal(await btn(a,'沙盘').isDisabled(),true)
      await a.context().setOffline(true)
      await b.getByText('黑方胜 · 步时耗尽',{exact:true}).waitFor({timeout:20000})
      await a.context().setOffline(false)
      await a.reload()
      await click(a,'联机对战')
      await click(a,'重连上局')
      await both('黑方胜 · 步时耗尽')
      await shot(a,'timeout')
      await click(a,'解散房间')
      await click(a,'确认解散')
      await see(b,'房间已解散或席位已失效')
      console.log('OK 闪电棋实战禁沙盘、模拟断网、实际等待 15 秒、重连后双方超时结果相同')
    }
    assert.deepEqual(errors,[])
    console.log('OK 双端七手重炮、回放沙盘、互换红黑、求和、解散，无页面异常')
  } catch(e){
    console.error('A',await a.locator('body').innerText(),'B',await b.locator('body').innerText(),errors)
    await shot(a,'errorA')
    await shot(b,'errorB')
    throw e
  } finally { await browser.close();if(server) await server.close() }
}
run().catch(e=>{console.error(e);process.exitCode=1})
