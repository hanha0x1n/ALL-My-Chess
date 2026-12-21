// 管理网页端到端测试只使用临时账号库。
const {chromium}=require('playwright')
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict')
async function main(){
 const {adminServer}=await import('../server/admin.ts')
 const {platform}=await import('../server/platform.ts')
 const out=process.argv[3]
 fs.mkdirSync(out,{recursive:true})
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'chess-panel-'))
 const file=path.join(tmp,'test.sqlite'),hub=platform(new Map(),file)
 const srv=adminServer(file,'test-only')
 const browser=await chromium.launch({channel:'msedge',headless:true})
 try{
  await new Promise(r=>srv.listen(0,'127.0.0.1',r))
  await hub.call({op:'register',login:'example',name:'棋友甲',password:'only-testing',confirmation:'only-testing'})
  const p=await browser.newPage({viewport:{width:1160,height:760}})
  p.setDefaultTimeout(5500)
  p.on('dialog',d=>d.accept())
  await p.goto('http://127.0.0.1:'+srv.address().port)
  const btn=s=>p.getByRole('button',{name:s,exact:true}).click()
  await p.fill('#key','test-only');await btn('进入管理台')
  await p.getByText('棋友甲',{exact:true}).waitFor()
  await p.screenshot({path:path.join(out,'list.png')})
  for(const [op,name] of [['name','更改昵称'],['rank','段位纠错'],['kick','强制下线'],['ban','封禁'],['unban','解封'],['password','重置密码']]){
    await btn('管理')
    await p.selectOption('#operation',op)
    if(op==='name')await p.fill('#name','棋友乙')
    assert.equal(await p.locator('#nickname').isVisible(),op==='name')
    if(op==='rank'){
      await p.selectOption('#tier','3');await p.selectOption('#division','2');await p.fill('#stars','4')
      await p.screenshot({path:path.join(out,'rank.png')})
    }
    if(op==='password')for(const sel of ['#pass','#again'])await p.fill(sel,'test-reset-password')
    await p.fill('#reason','本机测试')
    const ready=p.waitForResponse(async res=>res.url().endsWith('/manage')&&res.request().postDataJSON().op==='list')
    await btn('确认操作');await ready
    await p.getByText('example · '+name+'完成',{exact:true}).waitFor()
  }
  assert.match(await p.locator('#rows').innerText(),/黄金Ⅱ 4 星/)
  await btn('操作日志');await p.getByText('管理员操作记录').waitFor()
  assert.equal(await p.locator('#rows tr').count(),6)
  await p.screenshot({path:path.join(out,'log.png')})
  console.log('OK 本机管理网页，六类操作和审计')
 }finally{
  await browser.close()
  await new Promise(r=>srv.close(r));hub.close()
  fs.rmSync(tmp,{recursive:true,force:true})
 }
}
main().catch(e=>{console.error(e);process.exitCode=1})
