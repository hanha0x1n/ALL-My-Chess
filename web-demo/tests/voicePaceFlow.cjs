// 边听真实音频边观察正式棋谱写入时间。只在测试页放慢“当头炮”，防止固定延时碰巧通过。
const {chromium}=require('playwright')
const assert=require('node:assert/strict')
const path=require('node:path')
const fs=require('node:fs')
const out=path.resolve(process.argv[3])
fs.mkdirSync(out,{recursive:true})
async function run(){
  const {preview}=await import('vite')
  const server=await preview({build:{outDir:path.resolve(process.argv[2])},preview:{host:'127.0.0.1',port:0}})
  const browser=await chromium.launch({channel:'msedge',headless:true})
  const url='http://127.0.0.1:'+server.httpServer.address().port
  const errors=[]
  try{
    for(const mode of ['普通','自定义','阵营揭棋','纯揭棋','创造']){
      const hidden=mode.endsWith('揭棋')
      const page=await browser.newPage(hidden?{viewport:{width:390,height:844},isMobile:true,hasTouch:true}:{})
      page.setDefaultTimeout(13000)
      page.on('pageerror',e=>errors.push(e.message))
      const click=name=>page.getByRole('button',{name,exact:true}).click()
      const at=n=>page.locator('[data-at="'+n+'"]').click()
      await page.addInitScript(({mode,hidden})=>{
        if(hidden){
          // 固定开局底牌以保证纯揭棋不会揭出敌方車，走子与选招仍走真实程序。
          const deal=Array(90).fill(-1)
          const layout=[0,1,2,3,4,5,6,7,8,19,25,27,29,31,33,35]
          layout.forEach((at,i)=>{
            if(i===4)return
            deal[at]=i
            deal[81-9*Math.floor(at/9)+at%9]=16+i
          })
          const setup={veil:mode==='纯揭棋'?'mixed':'camp',flags:[],goal:'normal',pairs:[]}
          const launch={setup,preset:0,black:false,level:0}
          const clock={preset:0,startBlack:false,since:null,elapsed:0,spent:[]}
          localStorage.setItem('xiangqi.variant.v9',JSON.stringify({launch,clock,deal,list:[]}))
        }
        const times=window.trace={}
        const save=Storage.prototype.setItem
        Storage.prototype.setItem=function(k,v){
          if(['xiangqi.variant.v9','xiangqi.local.v3'].includes(k)){
            const state=JSON.parse(v)
            const n=times.moves=(state.steps??state.list).length
            if(n===1)times.player??=performance.now()
            if(n===2)times.ai??=performance.now()
          }
          return save.call(this,k,v)
        }
        const play=HTMLMediaElement.prototype.play
        HTMLMediaElement.prototype.play=function(){
          if(this.src.includes('/voice/')&&!times.cue){
            times.cue=new URL(this.src).pathname
            if(mode!=='自定义')this.defaultPlaybackRate=this.playbackRate=hidden?.25:.3
            this.addEventListener('playing',()=>{times.start=performance.now()},{once:true})
            this.addEventListener('ended',()=>{times.end=performance.now()},{once:true,capture:true})
          }
          return play.call(this)
        }
      },{mode,hidden})
      await page.addInitScript(()=>sessionStorage.setItem('guest','yes'))
      await page.goto(url)
      if(hidden)await click('继续特殊对局')
      else{
        if(mode==='创造'){
          await click('创造模式')
          await page.getByRole('switch',{name:/士可过河/}).click()
          await click('选择对手')
        }else{
          if(mode==='自定义'){
            await click('自定义棋局')
            await page.locator('textarea').fill('4k4/2NC5/9/9/9/9/9/9/9/3K5 w - - 0 1')
            await click('导入');await click('使用这个局面')
          }
          await click('人机对战')
        }
        await click('入门');await click('开始对局')
      }
      if(mode==='自定义'){await at(12);await at(17)}
      // 本手揭面不报开局术语。用暗炮吃暗马，核对真实的基础“吃”语音。
      else if(hidden){await at(64);await at(1)}
      else {await at(64);await at(67)}
      await page.waitForFunction(()=>window.trace.ai)
      const t=await page.evaluate(()=>window.trace)
      console.log(mode,JSON.stringify(t))
      assert.equal(t.cue,mode==='自定义'?'/voice/stable.wav':hidden?'/voice/take.wav':'/voice/center.wav')
      assert.ok(t.end-t.start>1100 && t.ai>=t.end,mode+' AI 在本手语音结束前已落子或播报被截断')
      if(mode==='普通'||mode==='创造'){
        await click('悔棋')
        await page.waitForFunction(()=>window.trace.moves===0)
        const again=async()=>{
          await page.evaluate(()=>{for(const key of Object.keys(window.trace))delete window.trace[key]})
          await at(64);await at(67)
          await page.waitForFunction(()=>window.trace.start)
        }
        // 皮卡鱼冷启动可能比语音更慢，加载完成后用同一手复测。
        if(mode==='普通'){
          await again()
          await page.waitForFunction(()=>window.trace.ai)
          const warm=await page.evaluate(()=>window.trace)
          console.log('普通热启动',JSON.stringify(warm))
          assert.ok(warm.end-warm.start>1100 && warm.ai>=warm.end)
          await click('悔棋')
          await page.waitForFunction(()=>window.trace.moves===0)
        }
        await again()
        await page.waitForTimeout(1350)
        assert.equal(await page.evaluate(()=>window.trace.moves),1)
        await click('悔棋')
        await page.waitForTimeout(1500)
        assert.equal(await page.evaluate(()=>window.trace.moves),0)
        assert.equal(await page.evaluate(()=>window.trace.ai),undefined)
        console.log('OK',mode,'播报等待期间悔棋，旧应手未落子')
        await again()
        if(mode==='创造')await click('菜单')
        await click('暂停')
        await page.waitForTimeout(1450)
        assert.equal(await page.evaluate(()=>window.trace.moves),1)
        if(mode==='创造')await click('菜单')
        await click(mode==='创造'?'继续':'继续对局')
        await page.waitForFunction(()=>window.trace.moves===2)
        console.log('OK',mode,'暂停期间不落子，继续后正常应手')
      }
      await page.close()
    }
    assert.deepEqual(errors,[])
    console.log('OK 五种人机入口均在 ended 之后落子')
  }finally{await browser.close();await server.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
