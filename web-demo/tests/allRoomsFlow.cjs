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
        const local=new URL(new URL(req.url()).pathname,url).href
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
      p.setDefaultTimeout(8000)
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
    const turn=n=>Promise.all([a,b].map(p=>p.waitForFunction(n=>document.querySelector('.label')?.textContent.endsWith('第 '+n+' 手'),n)))
    const mode=(p,text)=>p.locator('.paper .muted').filter({hasText:text}).first().waitFor()
    const room=async()=>{
      await password(a).fill('0076')
      await click(a,'开一桌')
      const code=await a.locator('.statusline strong').innerText()
      await click(b,'加入房间')
      await b.locator('input[placeholder=四位数字]').fill(code)
      await password(b).fill('0076')
      await click(b,'入座')
      await both('好友已加入')
    }
    const start=async()=>{
      await click(a,'准备')
      await see(b,'红方已准备')
      await click(b,'准备')
    }
    const apply=async text=>{
      await click(a,'应用设置')
      await mode(b,text)
      await btn(b,'准备').waitFor()
      await btn(a,'准备').waitFor()
    }
    const chat=async()=>{
      await click(b,'对话');await click(b,'好棋')
      await both('黑方 · 好棋')
      for(const p of [a,b])await p.waitForFunction(()=>window.spoken.includes('/voice/chat2.wav'))
      await click(a,'对话');await a.locator('input[placeholder="给好友留言"]').fill('联机试棋')
      await click(a,'发送');await both('红方 · 联机试棋')
    }
    await shot(b,'lobby')
    for(const p of [a,b])assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
    await click(a,'自定义棋局');await click(a,'黑方先行');await click(a,'使用这个局面')
    await click(a,'快棋');await room()
    await mode(b,'自定义棋局 · 快棋')
    await both('自定义棋局 · 黑方先行')
    assert.equal(await b.locator('summary').count(),0)
    await click(b,'准备');await see(a,'黑方已准备')
    await a.locator('summary').click()
    await click(a,'创造模式');await a.getByRole('switch',{name:/自由兵卒/}).click()
    await click(a,'使用这套规则')
    await apply('自定义棋局 · 创造模式')
    await see(b,'开局禁炮打马 · 自由兵卒')
    await shot(b,'combo')
    await click(a,'普通象棋');await apply('普通象棋')
    await click(a,'阵营揭棋');await apply('阵营揭棋')
    await click(a,'创造模式');await click(a,'返回')
    assert.equal(await btn(a,'应用设置').isDisabled(),true)
    await click(a,'纯揭棋');await apply('纯揭棋')
    await a.locator('summary').click()
    await shot(a,'mixed')
    await start();await turn(0)
    for(const p of [a,b]){
      assert.equal(await p.locator('.hidden-face').count(),30)
      assert.equal(await btn(p,'支招').count(),0)
    }
    console.log('OK 大厅直开自定义黑先快棋，原桌叠加创造、重置准备、取消修改，切回普通及两种揭棋')
    await play(a,81,72);await turn(1)
    assert.equal(await btn(b,'请求悔棋').isDisabled(),true)
    const face=p=>p.locator('[data-at="72"]').getAttribute('aria-label')
    const initial=await face(a)
    await chat()
    await click(a,'请求悔棋');await click(b,'同意');await turn(0)
    await play(a,81,72);await turn(1)
    assert.equal(await face(a),initial)
    await b.reload()
    await click(b,'联机对战');await click(b,'重连上局');await turn(1)
    assert.equal(await b.locator('.hidden-face').count(),29)
    assert.equal(await face(a),initial)
    assert.deepEqual(await b.evaluate(()=>window.spoken),[])
    await click(b,'菜单');await click(b,'请求暂停');await click(a,'同意')
    await btn(a,'继续对局').waitFor();await click(b,'继续对局')
    await click(a,'求和');await click(b,'同意')
    await btn(b,'本局回放').waitFor()
    await click(b,'本局回放');await click(b,'沙盘');await click(b,'返回回放');await click(b,'退出回放')
    await click(b,'换边再来');await click(a,'换边再来');await turn(0)
    assert.match(await b.locator('.label').innerText(),/我执红/)
    await play(b,81,72);await turn(1)
    await click(b,'求和');await click(a,'同意')
    await click(a,'离开房间')
    await see(b,'房间已解散或席位已失效')
    console.log('OK 纯揭棋揭子、双方语音及文字、协商悔棋、重揭、重连、暂停、求和、回放沙盘、换边')
    await click(a,'创造模式')
    await a.getByRole('switch',{name:/自由兵卒/}).click()
    await click(a,'技能');await a.getByRole('switch',{name:/定身/}).click()
    await click(a,'使用这套规则');await click(a,'闪电棋')
    await room();await mode(b,'创造模式 · 闪电棋')
    await start();await turn(0)
    assert.equal(await btn(b,'沙盘').isDisabled(),true)
    await play(a,54,55);await click(a,'定身');await hit(a,a.locator('[data-at="0"]'));await turn(1)
    await play(b,27,28);await click(b,'跳过');await turn(2)
    await chat()
    await shot(b,'creative')
    console.log('OK 大厅直开创造闪电棋，实战禁沙盘，双方技能、自由兵卒及快捷语音同步')
    assert.deepEqual(errors,[])
  } catch(e){
    console.error('A',await a.locator('body').innerText(),'B',await b.locator('body').innerText(),errors)
    await shot(a,'errorA')
    await shot(b,'errorB')
    throw e
  } finally { await browser.close();if(server) await server.close() }
}
run().catch(e=>{console.error(e);process.exitCode=1})
