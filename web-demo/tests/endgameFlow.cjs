// 在构建产物上点击真实棋盘，覆盖首页、关卡、提示与进度。
const {chromium}=require('playwright')
const assert=require('node:assert/strict')
const path=require('node:path'),fs=require('node:fs')
const out=path.resolve(process.argv[3])
fs.mkdirSync(out,{recursive:true})
async function run(){
 const {preview}=await import('vite')
 const server=await preview({build:{outDir:path.resolve(process.argv[2])},preview:{port:0,host:'127.0.0.1'}})
 const browser=await chromium.launch({channel:'msedge',headless:true})
 const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true})
 const errors=[],media=[]
 page.on('request',r=>{if(/\/voice\/|\.mp4/.test(r.url()))media.push(new URL(r.url()).pathname)})
 page.setDefaultTimeout(13000)
 page.on('pageerror',e=>errors.push(e.message))
 page.on('console',m=>{if(m.type()==='warning'||m.type()==='error')console.log(m.text().slice(0,200))})
 const click=name=>page.getByRole('button',{name,exact:true}).click()
 const tap=n=>page.locator('[data-at="'+n+'"]:visible').click()
 const shot=async name=>{
   await page.screenshot({path:path.join(out,name+'.png'),fullPage:true})
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1))
 }
 const line=page.locator('.statusbox strong')
 const see=async text=>page.locator('.statusbox').getByText(text).first().waitFor()
 const guided=()=>line.filter({hasText:/答案 · /}).waitFor()
 const play=async (a,b)=>{await tap(a);await tap(b)}
 const fail=()=>page.locator('.statusbox .fail').waitFor()
 const win=()=>page.locator('.statusbox .success').waitFor()
 const buttons=page.locator('.levels button')
 const first=()=>buttons.first().click()
 try{
   await page.addInitScript(()=>{
     const original=HTMLMediaElement.prototype.play
     window.voices=[]
     HTMLMediaElement.prototype.play=function(){
       if(this.src.includes('/voice/'))window.voices.push(this.src)
       return original.call(this)
     }
   })
   await page.goto('http://127.0.0.1:'+server.httpServer.address().port)
   await click('游客进入')
   await page.locator('.tiles').waitFor()
   assert.equal(await page.getByRole('button',{name:'本机双人'}).count(),0)
   await shot('home')
   await click('设置');await click('本机双人')
   await page.getByRole('heading',{name:'本机双人'}).waitFor()
   await click('返回');await click('残局闯关')
   assert.equal(await page.locator('.levels button:enabled').count(),1)
   await shot('map')
   for(let i=0;i<12;i++)await click('下一页 ›')
   assert.match(await buttons.last().innerText(),/100/)
   for(let i=0;i<12;i++)await click('‹ 上一页')
   await first()
   const call=page.locator('.puzzle .call')
   const shown=async word=>{
     await call.filter({hasText:word}).waitFor()
     assert.equal(await call.innerText(),word)
     assert.equal(await call.evaluate(el=>getComputedStyle(el).animationName),'imprint')
   }
   await play(44,41);await shown('将军');await shot('check')
   await see('红方行棋');await play(41,40);await shown('再将');await shot('again')
   await click('重来');assert.equal(await call.count(),0)
   await click('沙盘')
   await play(44,41);await shown('将军')
   await call.waitFor({state:'detached'})
   await play(5,4);await play(41,40);await shown('再将')
   await click('悔棋');assert.equal(await call.count(),0)
   await click('返回闯关')
   await click('答案');await see(/还差 5 次/)
   await click('提示');await see(/提示 · /);await shot('hint')
   await click('沙盘');await play(38,37);await see('黑方行棋')
   await click('悔棋');await see('红方行棋');await click('返回闯关')
   await click('答案');await see(/还差 5 次/)
   for(let i=1;i<=5;i++){
     await play(38,37);await fail()
     await click('答案')
     if(i<5)await see(new RegExp('还差 '+(5-i)+' 次'))
     else await see(/当前走棋错误/)
     await click('重来')
   }
   await click('答案');await guided()
   await play(44,41);await guided()
   await click('悔棋');await see('红方行棋')
   await click('答案');await guided();await play(44,41);await guided()
   await play(38,40);await win();assert.equal(await call.count(),0);await shot('pass')
   await click('下一关');await click('退出')
   assert.equal(await page.locator('.levels button:enabled').count(),2)
   await click('开放型');assert.equal(await page.locator('.levels button:enabled').count(),1)
   await first()
   await page.setViewportSize({width:1280,height:760})
   await shot('open')
   for(let i=0;i<5;i++){
     if(i)await click('重来')
     await play(12,11);await see('红方行棋')
     if(i===0){await click('提示');await see(/提示 · /)}
     await play(11,10);await see('红方行棋');await play(10,9);await see('红方行棋')
     await play(9,10);await fail();await see('所用步数超过限制，请重试')
     if(i<4){await click('答案');await see(new RegExp('还差 '+(4-i)+' 次'))}
   }
   await click('答案');await guided()
   await play(84,75);await guided()
   await page.evaluate(()=>window.voices=[])
   await play(12,13);await win()
   await page.locator('.ending .finale').waitFor()
   await page.waitForFunction(()=>window.voices.at(-1)?.endsWith('/voice/stalemate.wav'))
   await page.getByRole('button',{name:'困毙，点击跳过'}).waitFor()
   await page.waitForFunction(()=>document.querySelector('video')?.currentSrc.endsWith('/stalemate.mp4')&&document.querySelector('video').currentTime>.25)
   assert.deepEqual(await page.evaluate(()=>window.voices.map(url=>new URL(url).pathname)),['/voice/stalemate.wav'])
   await shot('stalemate')
   await page.reload()
   if(await page.getByRole('button',{name:'游客进入'}).count())await click('游客进入')
   await click('残局闯关')
   for(const tab of ['连将型','开放型']){
     await click(tab);assert.equal(await page.locator('.levels button:enabled').count(),2)
     await first();await click('答案');await guided();await click('退出')
   }
   if(process.argv.includes('--all')){
     // 只点击棋盘和按钮，离线计算路线作为测试输入，不修改页面或通关进度。
     // 长流程只加速等待和声音播放，保持棋规、落子、线程与解锁逻辑不变。
     await page.evaluate(()=>{
       const later=window.setTimeout
       window.setTimeout=(fn,ms,...args)=>later(fn,ms===650?12:ms,...args)
       const play=HTMLMediaElement.prototype.play
       HTMLMediaElement.prototype.play=function(){this.playbackRate=12;return play.call(this)}
     })
     const {levels,initial}=await import('../src/endgames.ts')
     const {move}=await import('../src/game.ts')
     const {plan}=await import('../src/endgameSolver.ts')
     for(const [key,tab] of [['chain','连将型'],['open','开放型']]){
       await click(tab)
       await first()
       for(const level of levels[key]){
         await page.getByRole('heading',{name:level.name,exact:true}).waitFor()
         let g=initial(level),left=level.limit
         while(!g.end){
           const s=plan(g,left,key==='chain')
           assert.ok(s,level.id)
           if(g.turn==='red'){
             await see('红方行棋')
             await page.locator('[data-at="'+s.from+'"]:visible').evaluate(el=>el.click())
             await page.locator('[data-at="'+s.to+'"]:visible').evaluate(el=>el.click())
             left--
           }
           g=move(g,s.from,s.to)
         }
         await win()
         await page.locator('.ending').waitFor({state:'attached'})
         if(g.end==='stalemate')await page.waitForFunction(()=>window.voices.at(-1)?.endsWith('/voice/stalemate.wav'))
         console.log('PASS',level.id,level.name)
         await click(level===levels[key].at(-1)?'本章完成 · 返回选关':'下一关')
       }
       await page.getByText('已通关 '+levels[key].length+' / '+levels[key].length).waitFor()
     }
   }
   await click('返回首页')
   assert.deepEqual(errors,[])
   console.log('OK 双人入口、翻页、闯关、沙盘、悔棋、走偏提示、失败计数、答案、过关与刷新')
 }catch(e){console.error(errors);await shot('error');throw e}
 finally{await browser.close();await server.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
