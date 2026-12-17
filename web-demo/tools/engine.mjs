// 从项目已有素材准备引擎。浏览器按需加载 Wasm，安卓走原生 ARM64 子进程。
// 仅把版本、许可说明及校验方法提交到 Git。
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, copyFileSync } from 'node:fs'
import { resolve } from 'node:path'
const web=resolve(import.meta.dirname,'..')
const inputs=resolve(web,'../../03-素材/引擎')
const official=resolve(inputs,'Pikafish-2026-09-06')
const wasm=resolve(inputs,'pikafish-wasm-v0.1.0')
const android=process.argv.includes('--android')
const gen=resolve(web,'android/app/build/generated/pikafish')
const target=android?resolve(gen,'assets/engine'):resolve(web,'public/engine')
function verify(path,expected){
  if(createHash('sha256').update(readFileSync(path)).digest('hex')!==expected)
    throw Error('引擎文件校验未通过 '+path)
}
function include(dir,name,digest){
  const source=resolve(dir,name)
  if(digest) verify(source,digest)
  copyFileSync(source,resolve(target,name))
}
mkdirSync(target,{recursive:true})
if(!android) include(official,'pikafish.nnue','7d13d73569a9b571ba0eb20cf1596247bc2a42738967e61afef6482b231e900e')
if(!android) for(const name of ['Copying.txt','NNUE-License.md','AUTHORS']) include(official,name)
if(!android){
  include(wasm,'pikafish.js','17bc398028450c4c56df27812324cca8e5af9e2c86662f4a0d7f5b328270df3a')
  include(wasm,'pikafish.wasm','b437f89ca16a1ff9181878813d1991f60b22067dca6b3feb79a26033224a83b1')
  include(import.meta.dirname,'worker.js')
}else{
  const archive=resolve(official,'Pikafish.2026-09-06.7z')
  verify(archive,'41952bbfe2520faceb5902c69e6ab4845cc999841d2b49a95cc1be7867a25e5b')
  const file='Pikafish-Android-arm64-universal'
  execFileSync('tar',['-xf',archive,'-C',gen,file])
  verify(resolve(gen,file),'6c06b8752e10c1ed605fa836d2c9bbf885e9c402b216023040ddf4586f4320b1')
  const libs=resolve(gen,'jniLibs/arm64-v8a')
  mkdirSync(libs,{recursive:true})
  copyFileSync(resolve(gen,file),resolve(libs,'libpikafish.so'))
}
