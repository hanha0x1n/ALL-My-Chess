// 真实播放本地音视频，验证媒体开关、自动结算、失败降级与多个杀法切换。
const { chromium }=require('playwright')
const assert=require('node:assert/strict')
const path=require('node:path')
const fs=require('node:fs')
const out=path.resolve(process.argv[3])
const source=path.resolve(process.argv[2])
const mate=[64,67,27,36,67,31,35,44,70,52,29,38,52,49]
const errors=[]
async function game(browser,url,touch,trapOnly=false) {
  const page=await browser.newPage({viewport:touch?{width:390,height:844}:{width:1366,height:768},hasTouch:touch,isMobile:touch})
  const hit=loc=>touch?loc.tap():loc.click()
  const button=name=>page.getByRole('button',{name,exact:true})
  const click=name=>hit(button(name))
  const step=async seq=>{for(const n of seq)await hit(page.locator('[data-at="'+n+'"]'))}
  const shot=name=>page.screenshot({path:path.join(out,name+(touch?'-phone':'-pc')+'.png')})
  page.on('pageerror',e=>errors.push(e.message))
  page.setDefaultTimeout(6000)
  await page.addInitScript(()=>{
    window.sounds=[]
    window.requests=[]
    // 一条语音被下一步打断时，旧的一次性监听不能留到下一次播放。每个播放器只绑定一次。
    const watched=new WeakSet()
    const orig=HTMLMediaElement.prototype.play
    HTMLMediaElement.prototype.play=function(){
      if (this instanceof HTMLAudioElement) {
        const clip=this
        window.requests.push(new URL(clip.src).pathname)
        if (!watched.has(clip)) {
          watched.add(clip)
          clip.addEventListener('playing',()=>window.sounds.push(new URL(clip.currentSrc).pathname))
        }
        if (this.loop) window.music=this
      }
      return orig.call(this)
    }
  })
  await page.addInitScript(()=>sessionStorage.setItem('guest','yes'))
  await page.goto(url)
  if(trapOnly){
    // 用同一局面验证截图中的退炮。红兵换到炮架位以后，红炮可直接反吃。
    for(const canTake of [false,true]){
      const base='r1b1kabr1/4aR3/1cn2c3/p1p1p3p/6p2/1CPN5/P3P1n1P/4C1N2/R8/2BAKAB2 b'
      const fen=canTake?base.replace('p1p1p3p','pPp1p3p').replace('1CPN5','1C1N5'):base
      await page.evaluate(fen=>localStorage.setItem('xiangqi.local.v3',JSON.stringify({
        version:3,steps:[],flipped:false,clock:{fen,untimed:true,preset:0,startBlack:true,spent:[],elapsed:0,since:null}
      })),fen)
      await page.reload()
      await click('继续对局')
      for(const trial of [true,false]){
        if(trial)await click('沙盘')
        await page.evaluate(()=>{window.sounds=[];window.requests=[]})
        await step([19,10])
        if(!canTake){
          await page.waitForFunction(()=>window.sounds.includes('/voice/trap.wav'))
          assert.equal(await page.locator('.call').textContent(),'打死車')
          await shot(trial?'trap24-sandbox':'trap24')
        }else await page.waitForTimeout(450)
        assert.deepEqual(await page.evaluate(()=>window.requests.filter(x=>x.includes('/voice/'))),canTake?[]:['/voice/trap.wav'])
        if(trial)await click('返回实战')
      }
    }
    console.log('OK 第 24 手黑炮退一，实战与沙盘单播打死車，能反吃时不播')
    return page.close()
  }
  await click('设置')
  const change=name=>hit(page.getByRole('switch',{name}))
  await click('青瓷竹影')
  await change('背景音乐')
  await shot('options')
  await click('完成')
  await page.reload()
  await click('设置');await click('本机双人');await click('开始对局')
  await page.waitForFunction(()=>window.music?.currentTime>.05)
  assert.equal(await page.locator('.jade .token').count(),32)
  await shot('jade')
  await click('沙盘')
  await step([64,67])
  await page.waitForFunction(()=>window.sounds.includes('/voice/center.wav'))
  await click('悔棋')
  await step([70,52,0,18,52,45])
  await page.waitForFunction(()=>window.sounds.includes('/voice/trap.wav'))
  await click('返回实战')
  await page.evaluate(()=>{window.sounds=[];window.requests=[]})
  console.log('OK 同机沙盘当头炮和打死車实播')
  await step([64,67])
  await page.waitForFunction(()=>window.sounds.includes('/voice/center.wav'))
  assert.equal(await page.locator('.call').textContent(),'当头炮')
  await page.waitForTimeout(265)
  await shot('opening')
  await click('悔棋')
  await step([56,47])
  await page.waitForFunction(()=>window.sounds.includes('/voice/fairy.wav'))
  await click('悔棋')
  for (const [from,to,id] of [[82,65,'knight'],[83,67,'bishop']]) {
    await step([from,to])
    await page.waitForFunction(id=>window.sounds.includes('/voice/'+id+'.wav'),id)
    await click('悔棋')
  }
  await page.evaluate(()=>window.sounds=[])
  // 红方视角被黑炮将军，双方统一使用同一个“将军”文件。
  await step([54,45,19,37,62,53,37,40])
  await page.waitForFunction(()=>window.sounds.includes('/voice/check.wav'))
  assert.deepEqual(await page.evaluate(()=>window.sounds),['/voice/check.wav'])
  assert.equal(await page.locator('.call').textContent(),'将军')
  await click('重来');await click('确认')
  // 黑炮虽攻俥，45 红兵能直接吃掉炮。检查屏幕、语音请求和实际播放三处。
  await page.evaluate(()=>{window.sounds=[];window.requests=[]})
  await step([54,45,25,43,81,54,43,41,64,55,41,36])
  await page.waitForTimeout(410)
  assert.equal(await page.locator('.status b').innerText(),'6')
  assert.equal(await page.locator('.call').count(),0)
  assert.deepEqual(await page.evaluate(()=>window.requests.filter(x=>x.includes('/voice/'))),[])
  assert.deepEqual(await page.evaluate(()=>window.sounds),[])
  await shot('saving-pawn')
  await step([45,36])
  await page.waitForFunction(()=>window.sounds.includes('/voice/take.wav'))
  assert.deepEqual(await page.evaluate(()=>window.sounds),['/voice/take.wav'])
  await page.waitForTimeout(320)
  await shot('rook-saved')
  console.log('OK 兵可解围，黑炮打俥不播打死車，红兵吃炮单播吃')
  await click('重来');await click('确认')
  await page.evaluate(()=>{window.sounds=[];window.requests=[]})
  await step([70,52,0,18,52,45])
  await page.waitForFunction(()=>window.sounds.includes('/voice/trap.wav'))
  assert.equal(await page.locator('.call').textContent(),'打死車')
  await page.waitForTimeout(350)
  await shot('trap')
  assert.deepEqual(await page.evaluate(()=>window.sounds),['/voice/trap.wav'])
  await click('重来');await click('确认')
  // 同样的挂角马将军，对照有根炮、无根炮和有根車。核对实际播放与屏幕文字。
  const cannonLine=[56,47,19,28,82,65,35,44,65,46,29,38,46,27,33,42,27,10]
  const rookLine=[56,47,27,36,82,65,0,27,65,46,27,28,46,27,29,38,62,53,33,42,27,10]
  for (const [line,square,cue,label] of [
    [cannonLine,34,'hook','挂角马将军'],[cannonLine,43,'pinCannon','将军抽炮'],
    [rookLine,34,'pinRook','将军抽車']
  ]) {
    await step([...line,25,square])
    await page.waitForTimeout(250)
    await page.evaluate(()=>{ window.sounds=[];window.requests=[] })
    await step([10,21])
    const wav='/voice/'+cue+'.wav'
    await page.waitForFunction(path=>window.sounds.includes(path),wav)
    assert.equal(await page.locator('.call').textContent(),label)
    await page.waitForTimeout(320)
    await shot(cue==='pinRook'?'root-rook':'root-'+square)
    assert.deepEqual(await page.evaluate(()=>window.requests),[wav])
    assert.deepEqual(await page.evaluate(()=>window.sounds),[wav])
    console.log('target 28, guard at',square,label,wav)
    await click('重来');await click('确认')
  }
  // 最后一手同时命中重炮和将军。等语音播完，再确认没有排队补播。
  await step(mate.slice(0,6))
  await page.waitForFunction(()=>window.sounds.includes('/voice/take.wav'))
  await step(mate.slice(6,-2))
  await page.evaluate(()=>{ window.sounds=[];window.requests=[] })
  await step(mate.slice(-2))
  await page.waitForFunction(()=>window.sounds.includes('/voice/battery.wav'))
  await page.locator('dialog[open] h2').waitFor()
  const finalAudio=await page.evaluate(()=>({requests:window.requests,playing:window.sounds}))
  console.log('final audio',finalAudio)
  assert.deepEqual(finalAudio,{requests:['/voice/battery.wav'],playing:['/voice/battery.wav']})
  await click('返回首页')
  await click('设置')
  await click('山水木纹')
  await change('战术语音')
  await change('棋子音效')
  await change('背景音乐')
  await click('完成')
  assert(await page.evaluate(()=>window.music.paused))
  await click('设置');await click('本机双人');await click('开始对局')
  assert.equal(await page.locator('.jade .token').count(),0)
  await page.evaluate(()=>window.sounds=[])
  await step([64,67,25,88])
  await page.waitForFunction(()=>window.sounds.includes('/voice/take.wav'))
  assert.deepEqual(await page.evaluate(()=>window.sounds),['/voice/take.wav'])
  await click('重来');await click('确认')
  await step([82,63,0,9,81,82,19,82])
  await page.waitForFunction(()=>window.sounds.includes('/voice/rook.wav'))
  await click('重来');await click('确认')
  await step(mate)
  await page.locator('.finale svg').waitFor()
  assert.equal(await page.locator('video').count(),0)
  await page.waitForFunction(()=>document.querySelector('video')?.currentTime>.35)
  await page.waitForFunction(()=>window.sounds.includes('/voice/check.wav'))
  assert.equal(await page.locator('.film strong').innerText(),'重炮')
  await shot('battery')
  await page.locator('dialog[open] h2').waitFor()
  assert.equal(await page.locator('dialog[open] h2').innerText(),'红方获胜')
  await click('再来一局')
  await page.route('**/finales/*.mp4',route=>route.abort())
  await step(mate)
  await page.locator('.finale svg').waitFor()
  await page.locator('.film strong').waitFor()
  await page.waitForFunction(()=>!document.querySelector('video'))
  assert.equal(await page.locator('.finale svg').count(),0)
  await shot('fallback')
  await page.locator('dialog[open] h2').waitFor()
  assert.equal(await page.locator('dialog[open] h2').innerText(),'红方获胜')
  await click('返回棋盘')
  assert(await button('悔棋').isDisabled())
  console.log(touch?'touch':'mouse','OK: check both sides, voice, music, theme, forced base, auto finish, fallback',await page.evaluate(()=>window.sounds))
  await page.close()
}

async function cases(browser,dev){
  const page=await browser.newPage({viewport:{width:480,height:800}})
  page.on('pageerror',e=>errors.push(e.message))
  page.setDefaultTimeout(6000)
  await page.goto(dev+'/tests/feedback.html',{timeout:30000})
  const click=name=>page.getByRole('button',{name,exact:true}).click()
  await click('双車错兼对面笑')
  await page.waitForFunction(()=>document.querySelector('video')?.currentTime>.38)
  assert.equal(await page.locator('.film strong').innerText(),'双車错')
  const frames=path.join(out,'frames')
  fs.mkdirSync(frames,{recursive:true})
  const begin=Date.now()
  let i=0
  // 保存两个实际播放片段，供本地验收录像使用。
  for(const id of ['stagger','face']){
    if(id==='face') await click('对面笑')
    await page.waitForFunction(id=>document.querySelector('video')?.src.endsWith(id+'.mp4') && document.querySelector('video').currentTime>.06,id)
    const end=Date.now()+970
    do {
      await page.screenshot({path:path.join(frames,String(i++).padStart(4,'0')+'.png')})
    } while(Date.now()<end)
    await page.screenshot({path:path.join(out,id+'.png')})
  }
  fs.writeFileSync(path.join(frames,'fps.txt'),String(i*1000/(Date.now()-begin)))
  await page.locator('.finale').click()
  await page.locator('output').waitFor()
  assert.equal(await page.locator('output').textContent(),'1')
  for(const text of ['对角八角马','马后炮','马跳开双将','黑方重炮']){
    await click(text)
    await page.waitForFunction(()=>document.querySelector('video')?.currentTime>.1)
    await page.locator('.finale').click()
  }
  await click('无匹配时通用绝杀')
  await page.locator('.finale svg').click()
  assert.equal(await page.locator('output').textContent(),'6')
  await page.emulateMedia({reducedMotion:'reduce'})
  await click('双車错')
  assert.equal(await page.locator('video').count(),0)
  await page.locator('output').waitFor()
  assert.equal(await page.locator('output').textContent(),'7')
  await page.emulateMedia({reducedMotion:'no-preference'})
  for(const [name,id] of Object.entries({天地炮:'skyEarth',海底捞月:'moon',拔簧马:'springHorse',平顶冠:'crown',困毙:'stalemate',闷宫:'palace',夹车炮:'clamp',铁门栓:'bolt',侧面虎:'tiger',钓鱼马:'fish',列马車:'horseRook',闷杀:'smother'})){
    await page.evaluate(()=>window.heard=[])
    await click(name)
    await page.getByRole('button',{name:'绝杀，点击跳过'}).waitFor()
    await page.waitForFunction(id=>window.heard.at(-1)==='/voice/'+id+'.wav',id)
    assert.ok(await page.locator('.letters path').count()>0)
    assert.deepEqual(await page.evaluate(()=>window.heard),['/voice/'+id+'.wav'])
    await page.getByRole('button',{name:name+'，点击跳过'}).waitFor()
    const playing=key=>page.waitForFunction(k=>{
      const v=document.querySelector('.film video')
      return v?.currentSrc.endsWith('/'+k+'.mp4')&&v.currentTime>.45&&!v.paused
    },key)
    await playing(id)
    assert.equal(await page.locator('.film strong').textContent(),name)
    if(id==='horseRook'||id==='fish') assert.equal(await page.locator('.choices button').count(),0)
    const next={crown:['双将','double'],clamp:['重炮','battery']}[id]
    if(next){
      await click(next[0]);await playing(next[1])
      await click(name);await playing(id)
    }
    await page.screenshot({path:path.join(out,id+'.png')})
    await page.locator('output').waitFor()
    assert.deepEqual(await page.evaluate(()=>window.heard),['/voice/'+id+'.wav'])
  }
  assert.equal(await page.locator('output').textContent(),'19')
  console.log('OK: twelve named finishes, one WAV, intro, then switchable MP4')
  await page.close()
  console.log('OK: 18 local MP4 files, multi-match switching, skip, generic, reduced motion')
}
async function run(){
  fs.mkdirSync(out,{recursive:true})
  const {preview,createServer}=await import('vite')
  const server=await preview({build:{outDir:source},preview:{host:'127.0.0.1',port:0,open:false}})
  const url='http://127.0.0.1:'+server.httpServer.address().port
  let browser,dev
  try {
    browser=await chromium.launch({channel:'msedge',headless:true})
    if(!process.argv.includes('--only-cases')) for (const touch of [false,true]){
      await game(browser,url,touch,true)
      if(!process.argv.includes('--trap-only'))await game(browser,url,touch)
    }
    if(process.argv.includes('--cases')){
      dev=await createServer({cacheDir:'node_modules/.vite-feedback',server:{host:'127.0.0.1',port:0,open:false}})
      await dev.listen()
      await cases(browser,'http://127.0.0.1:'+dev.httpServer.address().port)
    }
    assert.deepEqual(errors,[])
  } finally {
    await browser?.close()
    await dev?.close()
    await server.close()
  }
}
run().catch(e=>{console.error(e);process.exitCode=1})