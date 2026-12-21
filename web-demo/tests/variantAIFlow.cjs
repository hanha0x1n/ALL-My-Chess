// 模拟手机视口逐档启动真正的 Worker。用借車杀局验证走前技能和着法一起到达实战。
const {chromium}=require('playwright')
const assert=require('node:assert/strict')
const path=require('node:path')
async function run(){
  const {preview}=await import('vite')
  const server=await preview({build:{outDir:path.resolve(process.argv[2])},preview:{host:'127.0.0.1',port:0}})
  const browser=await chromium.launch({channel:'msedge',headless:true})
  const url='http://127.0.0.1:'+server.httpServer.address().port
  const errors=[]
  try{
    for(const [index,level] of ['入门','进阶','挑战','高手','大师','借車'].entries()){
      const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true})
      page.setDefaultTimeout(12000)
      page.on('pageerror',err=>errors.push(err.message))
      const click=name=>page.getByRole('button',{name,exact:true}).click()
      await page.addInitScript(index=>{
        sessionStorage.setItem('guest','yes')
        window.results=[]
        const Original=window.Worker
        window.Worker=class extends Original{
          constructor(...args){
            super(...args)
            this.addEventListener('message',({data})=>{if(data.done)window.results.push(data)})
          }
        }
        if(index===5){
          const setup={veil:'none',flags:['borrowRook'],goal:'normal',pairs:[]}
          const launch={setup,fen:'3k5/9/7N1/2R6/r8/9/9/9/3n5/3K5 w',preset:0,black:true,level:4}
          const clock={preset:0,startBlack:true,since:null,elapsed:0,spent:[]}
          localStorage.setItem('xiangqi.variant.v9',JSON.stringify({launch,clock,list:[]}))
        }
      },index)
      await page.goto(url)
      if(index===5)await click('继续特殊对局')
      else{
        await click('创造模式')
        await click('选择对手')
        await click('人机对战')
        await click(level)
        await page.getByText(level+' ·',{exact:false}).first().waitFor()
        await click('黑方')
        await click('开始对局')
      }
      await page.waitForFunction(()=>window.results.length>0)
      const result=await page.evaluate(()=>window.results[0])
      if(index===5){
        assert.equal(result.before?.op,'borrowRook')
        await page.waitForFunction(()=>!localStorage.getItem('xiangqi.variant.v9'))
      }else{
        await page.waitForFunction(()=>JSON.parse(localStorage.getItem('xiangqi.variant.v9')||'{}').list?.length===1)
        const launch=await page.evaluate(()=>JSON.parse(localStorage.getItem('xiangqi.variant.v9')).launch)
        assert.equal(launch.level,index)
        assert.ok(result.depth<=[1,1,2,3,5][index])
        if(index===4){
          await click('支招')
          await page.waitForFunction(()=>window.results.length===2)
          await click('翻转')
          await page.waitForFunction(()=>JSON.parse(localStorage.getItem('xiangqi.variant.v9')).list.length===2)
        }
      }
      console.log(level,result.depth,result.replies,Math.round(result.elapsed),result.action)
      await page.close()
    }
    assert.deepEqual(errors,[])
  } finally{await browser.close();await server.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
