// 真实页面装入已知揭子记录，最后一手始终由浏览器点击，核对实际播报、特效和停表。
const {chromium}=require('playwright')
const assert=require('node:assert/strict')
const path=require('node:path')
const fs=require('node:fs')
const out=path.resolve(process.argv[3])
fs.mkdirSync(out,{recursive:true})
const walk=(from,to,draw,taken)=>({op:'walk',from,to,draw,taken})
const open=(i,draw)=>({op:'open',from:i,to:i,draw})
const pair=[walk(64,67,25),walk(27,36,11),walk(58,49,26),walk(2,22,0)]
const mate=[walk(64,67,25),open(3,3),walk(67,31,undefined,13),open(5,5),walk(70,52,26),walk(29,38,12)]
async function run(){
  const {preview}=await import('vite')
  const server=await preview({build:{outDir:path.resolve(process.argv[2])},preview:{port:0,host:'127.0.0.1'}})
  const url='http://127.0.0.1:'+server.httpServer.address().port
  const br=await chromium.launch({channel:'msedge',headless:true})
  let p
  const errors=[]
  const start=async(list,touch,variant=false)=>{
    if(p)await p.close()
    p=await br.newPage({viewport:touch?{width:390,height:844}:{width:1366,height:768},isMobile:touch,hasTouch:touch})
    p.setDefaultTimeout(7000)
    p.on('pageerror',e=>errors.push(e.message))
    await p.addInitScript(({list,variant})=>{
      const launch={setup:{flags:variant?['advisor']:[],veil:variant?'none':'camp',goal:'normal',pairs:[]},preset:0,black:false}
      const clock={preset:0,startBlack:false,since:null,elapsed:0,spent:list.map(()=>1500)}
      localStorage.setItem('xiangqi.variant.v9',JSON.stringify({launch,clock,list}))
      window.heard=[]
      const play=HTMLMediaElement.prototype.play
      HTMLMediaElement.prototype.play=function(){
        if(this.src.includes('/voice/'))this.addEventListener('playing',()=>window.heard.push(new URL(this.currentSrc).pathname),{once:true})
        return play.call(this)
      }
    },{list,variant})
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
    await click('悔棋')
    assert.equal(await p.locator('.hidden-face').count(),30)
    await step(64,67);await heard('center')
    await at(0).click();assert.ok(await p.locator('[data-at="9"].legal').count());await at(9).click()
    assert.equal((await saved()).list[1].op,'walk')
    await p.waitForFunction(()=>document.querySelectorAll('.hidden-face').length===28)
    await shot('unveiled')
    console.log('OK 首点选中、暗俥误伤、恢复、当头炮、0 号位按車走')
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
    for(const variant of [false,true]){
      const before=variant?[walk(64,67),walk(27,36),walk(67,31),walk(35,44),walk(70,52),walk(29,38)]:mate
      await start(before,!variant,variant)
      await step(52,49)
      await heard('battery')
      await p.waitForFunction(()=>document.querySelector('video')?.currentTime>.08)
      const time=()=>p.locator('.time').innerText()
      const t=await time()
      await shot(variant?'creation-mate':'camp-mate')
      assert.match(await p.locator('video').getAttribute('src'),/battery.mp4/)
      await p.locator('.film').click()
      await p.waitForTimeout(2250)
      assert.equal(await time(),t)
      assert.equal(await saved(),null)
      assert.equal(await p.getByRole('button',{name:'翻转'}).count(),0)
      await click('本局回放')
      await p.evaluate(()=>window.heard=[])
      for(let i=0;i<7;i++)await click('下一步')
      await heard('battery');await click('退出回放')
      assert.equal(await time(),t)
      console.log('OK',variant?'创造':'揭棋','重炮视频、音频、回放与终局停表',JSON.stringify(t))
    }
    assert.deepEqual(errors,[])
  }catch(e){
    console.error(await p.locator('body').innerText(),await p.evaluate(()=>window.heard),errors)
    await shot('error')
    throw e
  }finally{await br.close();await server.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
