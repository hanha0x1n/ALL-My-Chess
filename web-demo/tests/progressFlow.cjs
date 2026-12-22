// 本机隔离服务，不读写试玩服和真实用户资料。
const {chromium}=require('playwright')
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const out=path.resolve(process.argv[3])
fs.mkdirSync(out,{recursive:true})
async function main(){
 const {preview}=await import('vite')
 const srv=await preview({build:{outDir:path.resolve(process.argv[2])},preview:{host:'127.0.0.1',port:0}})
 const url='http://127.0.0.1:'+srv.httpServer.address().port
 const browser=await chromium.launch({channel:'msedge',headless:true})
 const errors=[],pages=[]
 const click=(p,name)=>p.getByRole('button',{name,exact:true}).click()
 const synced=p=>p.locator('.profile').getByText(/已同步/).waitFor()
 const map=async p=>{await click(p,'残局闯关');await synced(p)}
 const key=()=> 'xiangqi.endgames.v1.'+JSON.parse(sessionStorage.getItem('xiangqi.hub.v11')).profile.id
 const read=async p=>p.evaluate(k=>JSON.parse(localStorage.getItem(k)),await p.evaluate(key))
 async function open(login,reg){
  const p=await browser.newPage({viewport:{width:375,height:812},hasTouch:true,isMobile:true})
  pages.push(p)
  p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(12000)
  await p.goto(url)
  if(reg)await click(p,'注册账号')
  await p.getByLabel('账号',{exact:true}).fill(login)
  await p.getByLabel('密码',{exact:true}).fill('just-test-'+login)
  if(reg)await p.getByLabel('确认密码',{exact:true}).fill('just-test-'+login)
  await click(p,reg?'完成注册':'登录')
  await map(p)
  return p
 }
 try{
  const a=await open('puzzle_a',true)
  const old={'open-01':{won:true,fails:4},'chain-01':{won:false,fails:3}}
  await a.evaluate(({k,old})=>{
    localStorage.setItem(k,JSON.stringify(old))
    localStorage.setItem('xiangqi.endgames.v1',JSON.stringify({'chain-01':{won:true,fails:1}}))
  },{k:await a.evaluate(key),old})
  await a.reload();await map(a)
  assert.deepEqual(await read(a),old)
  await click(a,'开放型')
  await a.getByText('已通关 1 / 50').waitFor()
  await a.screenshot({path:path.join(out,'synced.png'),fullPage:true})
  assert.ok(await a.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1))
  const b=await open('puzzle_a',false)
  assert.deepEqual(await read(b),old)
  const c=await open('puzzle_b',true)
  assert.deepEqual((await read(c))??{},{})
  const bad='{broken'
  await c.evaluate(({key,bad})=>localStorage.setItem(key,bad),{key:await c.evaluate(key),bad})
  await c.reload();await map(c)
  assert.equal(await c.evaluate(k=>localStorage.getItem(k),await c.evaluate(key)),bad)
  console.log('OK 旧版存档上传、异端空档登录、游客隔离和跨账号隔离')
  // 仅断开账号服务，保留本机首访时尚未缓存的关卡计算资源。
  const endpoint='**/api/room/platform'
  const failed=b.waitForEvent('requestfailed',r=>r.url().endsWith('/api/room/platform'))
  await b.route(endpoint,route=>route.abort('internetdisconnected'))
  await b.locator('.levels button').first().click()
  for(const n of [38,37])await b.locator('[data-at="'+n+'"]:visible').click()
  await b.locator('.statusbox .fail').waitFor()
  assert.equal((await read(b))['chain-01'].fails,4)
  await failed
  await b.unroute(endpoint)
  await b.reload();await map(b)
  await click(a,'同步');await synced(a)
  assert.equal((await read(a))['chain-01'].fails,4)
  a.once('dialog',d=>d.accept())
  await click(a,'导入本机游客进度');await synced(a)
  assert.deepEqual((await read(a))['chain-01'],{won:true,fails:4})
  await click(b,'同步');await synced(b)
  await b.getByText('已通关 1 / 100').waitFor()
  assert.deepEqual(await read(b),await read(a))
  assert.ok(await a.evaluate(()=>JSON.parse(localStorage.getItem('xiangqi.endgames.v1'))['chain-01'].won))
  assert.deepEqual(errors,[])
  console.log('OK 离线失败记录、联网重试、显式导入、旧端补同步及游客原件保留')
 }catch(e){
  for(const p of pages)console.log((await p.locator('body').innerText()).slice(-270))
  console.log(errors);throw e
 }finally{await browser.close();await srv.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1})
