// 真实页面装入已知揭子记录，最后一手始终由浏览器点击，核对实际播报、特效和停表。
const {chromium}=require('playwright')
const assert=require('node:assert/strict')
const path=require('node:path')
const fs=require('node:fs')
const out=path.resolve(process.argv[3])
fs.mkdirSync(out,{recursive:true})
const walk=(from,to,draw,taken)=>({op:'walk',from,to,draw,taken})
const pair=[walk(64,67,25),walk(27,36,11),walk(58,49,26),walk(2,22,0)]
const mate=[walk(64,67,25),walk(3,13,3),walk(54,45,27),walk(13,3),walk(45,36),walk(5,13,5),
  walk(62,53,31),walk(13,5),walk(67,31,undefined,13),walk(35,44,15),walk(70,52,26),walk(29,38,12)]
async function run(){
  const {preview}=await import('vite')
  const server=await preview({build:{outDir:path.resolve(process.argv[2])},preview:{port:0,host:'127.0.0.1'}})
  const url='http://127.0.0.1:'+server.httpServer.address().port
  const br=await chromium.launch({channel:'msedge',headless:true})
  let p
  const errors=[]
  const start=async(list,touch,variant=false,swaps,mixed=false,bot=false)=>{
    if(p)await p.close()
    p=await br.newPage({viewport:touch?{width:390,height:844}:{width:1366,height:768},isMobile:touch,hasTouch:touch})
    p.setDefaultTimeout(7000)
    p.on('pageerror',e=>errors.push(e.message))
    await p.addInitScript(({list,variant,swaps,mixed,bot})=>{
      const launch={setup:{flags:variant?['advisor']:[],veil:variant?'none':mixed?'mixed':'camp',goal:'normal',pairs:[]},preset:0,black:bot,level:bot?4:undefined}
      const clock={preset:0,startBlack:bot,since:null,elapsed:0,spent:list.map(()=>1500)}
      // 用初始位置对调少量底牌，精确复现用户截图，走子仍由页面完成。
      let deal
      if(swaps){
        deal=Array(90).fill(-1)
        const layout=[0,1,2,3,4,5,6,7,8,19,25,27,29,31,33,35]
        layout.forEach((at,i)=>{
          if(i===4)return
          deal[at]=i
          deal[81-9*Math.floor(at/9)+at%9]=16+i
        })
        for(const [a,b] of swaps)[deal[a],deal[b]]=[deal[b],deal[a]]
      }
      localStorage.setItem('xiangqi.variant.v9',JSON.stringify({launch,clock,list,deal}))
      window.heard=[]
      const play=HTMLMediaElement.prototype.play
      HTMLMediaElement.prototype.play=function(){
        if(this.src.includes('/voice/'))this.addEventListener('playing',()=>window.heard.push(new URL(this.currentSrc).pathname),{once:true})
        return play.call(this)
      }
    },{list,variant,swaps,mixed,bot})
    await p.addInitScript(()=>sessionStorage.setItem('guest','yes'))
    await p.goto(url)
    await click('继续特殊对局')
    await p.locator('.variant').waitFor()
  }
  const click=name=>p.getByRole('button',{name,exact:true}).click()
  const at=n=>p.locator('[data-at="'+n+'"]')
  const step=async(a,b)=>{await at(a).click();await at(b).click()}
  const shot=name=>p.screenshot({path:path.join(out,name+'.png'),fullPage:true})
  const saved=()=>p.evaluate(()=>JSON.parse(localStorage.getItem('xiangqi.variant.v9')))
  const heard=async key=>p.waitForFunction(key=>window.heard.includes('/voice/'+key+'.wav'),key)
  try{
    await start([],true)
    await at(0).click()
    await at(81).click();await at(81).click()
    assert.equal(await at(81).getAttribute('aria-pressed'),'false')
    assert.equal((await saved()).list.length,0)
    await at(81).click()
    assert.equal((await saved()).list.length,0)
    assert.ok(await p.locator('[data-at="72"].legal').count())
    await shot('select')
    await p.evaluate(()=>{
      window.darkMoves=[]
      document.addEventListener('transitionstart',ev=>{
        if(ev.propertyName==='transform'&&ev.target.matches('.token')) {
          const face=ev.target.querySelector('.hidden-face')
          if(face)window.darkMoves.push(face.textContent)
        }
      })
    })
    await at(82).click()
    assert.match(await p.locator('.readout').innerText(),/误伤/)
    await heard('take')
    await p.waitForFunction(()=>document.querySelectorAll('.hidden-face').length===28)
    assert.ok(await p.evaluate(()=>window.darkMoves.includes('俥')))
    await shot('friendly')
    assert.equal(await p.locator('.hidden-face').count(),28)
    const first=(await saved()).list[0]
    await click('悔棋')
    assert.equal(await p.locator('.hidden-face').count(),30)
    await step(81,72)
    assert.equal((await saved()).list[0].draw,first.draw)
    await click('悔棋')
    await click('菜单');await click('保存并退出');await click('继续特殊对局')
    await step(81,82)
    assert.deepEqual((await saved()).list[0],first)
    await click('悔棋')
    console.log('OK 取消选择、对方暗子不可揭、换落点和续局后身份相同')
    await p.evaluate(()=>window.heard=[]);await step(64,67);await p.waitForTimeout(400)
    assert.ok(!(await p.evaluate(()=>window.heard)).includes('/voice/center.wav'))
    await at(0).click();assert.ok(await p.locator('[data-at="9"].legal').count());await at(9).click()
    assert.equal((await saved()).list[1].op,'walk')
    await p.waitForFunction(()=>document.querySelectorAll('.hidden-face').length===28)
    await shot('unveiled')
    console.log('OK 首点选中、暗俥误伤、恢复、暗炮不报当头炮、0 号位按車走')
    for(const at of [2,3]){
      await start([],true,false,[[1,at],[64,54]])
      await step(64,1);await heard('take')
      assert.deepEqual(await p.evaluate(()=>window.heard),['/voice/take.wav'])
    }
    await start([walk(60,51,30),walk(19,82,2,17),{op:'open',from:62,to:62,draw:22}],true,false,
      [[19,2],[25,0],[62,87]])
    await step(25,88);await heard('take')
    await p.waitForFunction(()=>!document.querySelector('.token.moving'))
    assert.equal(await p.locator('.call').innerText(),'吃')
    assert.deepEqual(await p.evaluate(()=>window.heard),['/voice/take.wav'])
    await shot('counter-capture')
    await step(89,88)
    assert.equal((await saved()).list.length,5)
    console.log('OK 暗士、暗象及用户截图仅实播“吃”，89 红暗俥确能反吃 88 黑車')
    await start(pair,false)
    await click('沙盘');await step(67,31)
    await heard('again')
    assert.equal(await p.locator('.call').innerText(),'再将')
    assert.equal((await saved()).list.length,4)
    await click('返回实战')
    await p.evaluate(()=>window.heard=[])
    await step(67,31);await heard('again');await shot('again')
    assert.deepEqual(await p.evaluate(()=>window.heard),['/voice/again.wav'])
    console.log('OK 再将共用单播、沙盘入口追溯同方上一手')
    for(const mode of ['camp','mixed','creation']){
      const variant=mode==='creation'
      const rescue=[walk(54,45,27),walk(25,43,10),walk(81,54,16),walk(43,41),walk(64,55,25)]
      const savedLine=variant?rescue.map(s=>walk(s.from,s.to)):rescue
      await start(savedLine,!variant,variant,variant?undefined:[],mode==='mixed')
      await step(41,36)
      assert.equal((await saved()).list.length,6)
      await p.waitForTimeout(390)
      assert.equal(await p.locator('.call').count(),0)
      assert.deepEqual(await p.evaluate(()=>window.heard),[])
      await shot(mode+'-rescue')
      await click('沙盘');await step(45,36);await heard('take')
      assert.equal((await saved()).list.length,6)
      await click('返回实战');await p.evaluate(()=>window.heard=[])
      await step(45,36);await heard('take')
      assert.deepEqual(await p.evaluate(()=>window.heard),['/voice/take.wav'])
      console.log('OK',mode,'兵可解围不报打死車，沙盘和实战各只播放一次吃')
      // 同一棋谱交给真实变体 AI 执红，确认无人点击的走子也走单播入口。
      await start([...savedLine,walk(41,36)],!variant,variant,variant?undefined:[],mode==='mixed',true)
      await heard('take')
      const reply=(await saved()).list.at(-1)
      assert.deepEqual([reply.from,reply.to],[45,36])
      assert.deepEqual(await p.evaluate(()=>window.heard),['/voice/take.wav'])
      console.log('OK',mode,'变体 AI 自动走红兵吃炮救俥，单播吃')
      if(!variant){
        await start([walk(81,63,16),walk(25,43,7),walk(62,53,31),walk(43,60,undefined,30),walk(53,44),walk(60,67)],
          true,false,[[25,7]],mode==='mixed')
        await step(64,55)
        assert.equal((await saved()).list.length,7)
        await p.waitForTimeout(390)
        assert.equal(await p.locator('.call').count(),0)
        assert.deepEqual(await p.evaluate(()=>window.heard),[])
        console.log('OK',mode,'揭成明炮不重复计算原有攻击，不报闪击')
      }
      const before=variant?[walk(64,67),walk(27,36),walk(67,31),walk(35,44),walk(70,52),walk(29,38)]:mate
      await start(before,!variant,variant,variant?undefined:[],mode==='mixed')
      if(variant){
        await click('沙盘')
        await step(52,49)
        await p.locator('.finale svg').waitFor()
        assert.equal(await p.locator('video').count(),0)
        await heard('mate')
        await p.locator('.ending').waitFor({state:'detached'})
        assert.deepEqual(await p.evaluate(()=>window.heard),['/voice/mate.wav'])
        assert.equal(await p.locator('video').count(),0)
        await click('返回实战')
        assert.equal((await saved()).list.length,before.length)
        await p.evaluate(()=>window.heard=[])
        console.log('OK 创造沙盘只播绝杀语音和特效，实战步数不变')
      }
      await step(52,49)
      await heard('battery')
      await p.locator('.finale svg').waitFor()
      assert.equal(await p.locator('video').count(),0)
      assert.equal(await p.locator('.token.moving').count(),0)
      await p.waitForTimeout(580)
      await shot(mode+'-intro')
      await p.waitForFunction(()=>document.querySelector('video')?.currentTime>.08)
      assert.equal(await p.evaluate(()=>window.heard.at(-1)),'/voice/battery.wav')
      const time=()=>p.locator('.time').innerText()
      const t=await time()
      await shot(mode+'-mate')
      assert.match(await p.locator('video').getAttribute('src'),/battery.mp4/)
      await p.locator('.film').click()
      await p.waitForTimeout(2250)
      assert.equal(await time(),t)
      assert.equal(await saved(),null)
      assert.equal(await p.getByRole('button',{name:'翻转'}).count(),0)
      await click('本局回放')
      await p.evaluate(()=>window.heard=[])
      for(let i=0;i<=before.length;i++)await click('下一步')
      await heard('battery')
      await p.locator('.finale svg').waitFor()
      assert.equal(await p.locator('video').count(),0)
      assert.equal(await p.locator('.token.moving').count(),0)
      await p.waitForTimeout(580)
      await shot(mode+'-replay')
      await p.waitForFunction(()=>document.querySelector('video')?.currentTime>.08)
      assert.equal(await p.evaluate(()=>window.heard.at(-1)),'/voice/battery.wav')
      await click('退出回放')
      assert.equal(await p.locator('.ending').count(),0)
      assert.equal(await time(),t)
      console.log('OK',mode,'重炮视频、音频、回放与终局停表',JSON.stringify(t))
    }
    assert.deepEqual(errors,[])
  }catch(e){
    console.error(await p.locator('body').innerText(),await p.evaluate(()=>window.heard),errors)
    await shot('error')
    throw e
  }finally{await br.close();await server.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
