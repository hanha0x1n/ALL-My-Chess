// 每盘只洗一次。按暗子的初始交叉点查身份，普通快照、房间响应和 AI 的 JSON 中不带底牌。
import type {Variant,Setup} from './variant.ts'
import {opening} from './pieces.ts'
export type Deal=readonly number[]
const deals=new WeakMap<Variant,Deal>()
export const dealOf=(g:Variant)=>deals.get(g)
export function carryDeal(g:Variant,next:Variant){
  const deal=deals.get(g)
  if(deal)deals.set(next,deal)
}

// 空位和将帅用 -1 表示。指定的整盘存档须恰好包含 30 枚不重复的非将帅棋子。
function makeDeal(mode:Setup['veil'],fixed:number[]){
  const faces=opening().filter(p=>p.kind!=='general')
  const left=new Map(faces.map(p=>[p.id,p]))
  for(const slot of faces){
    const id=fixed[slot.at]!
    if(id===-1)continue
    const p=left.get(id)
    if(!p||mode==='camp'&&p.side!==slot.side)throw Error('暗子身份无效或重复')
    left.delete(id)
  }
  for(const slot of faces){
    if(fixed[slot.at]!==-1)continue
    const options=[...left.values()].filter(p=>mode==='mixed'||p.side===slot.side)
    const face=options[Math.floor(Math.random()*options.length)]!
    fixed[slot.at]=face.id
    left.delete(face.id)
  }
  return Object.freeze(fixed)
}
const empty=()=>Array<number>(90).fill(-1)
export function setDeal(g:Variant,saved?:Deal|null){
  if(g.rules.veil==='none'||saved===null)return
  if(saved!==undefined&&(!Array.isArray(saved)||saved.length!==90||saved.filter(id=>id!==-1).length!==30||
      !saved.every((id,i)=>id===-1||g.pieces.some(p=>p.at===i&&p.covered))))throw Error('暗子存档无效')
  deals.set(g,makeDeal(g.rules.veil,saved?[...saved]:empty()))
}

// 兼容只有操作记录的旧存档。把已经揭过、被吃过的身份放回各自原位后，只补齐剩余暗子。
export function restoreOldDeal(history:Variant[]){
  const first=history[0]!
  if(first.rules.veil==='none')return
  const fixed=empty()
  for(let i=1;i<history.length;i++){
    const {from,to,draw,taken,base,burstLosses}=history[i]!.action!
    if(draw!==undefined)fixed[from]=draw
    if(taken!==undefined)fixed[to]=taken
    for(const loss of burstLosses??[])fixed[loss.at]=loss.id
    if(base!==undefined){
      const screen=history[i-1]!.pieces.find(p=>p.covered&&p.at!==from&&p.at!==to&&fixed[p.at]===-1&&
        !history[i]!.pieces.some(q=>q.id===p.id))
      if(!screen)throw Error('无法还原暗炮架')
      fixed[screen.at]=base
    }
  }
  const deal=makeDeal(first.rules.veil,fixed)
  for(const g of history)deals.set(g,deal)
}

// 沙盘不借用实战底牌，重复进入同一快照、重置或悔棋都沿用同一份模拟分配。
const trials=new WeakMap<Variant,Variant>()
export function trialStart(g:Variant){
  if(g.rules.veil==='none')return g
  const existing=trials.get(g)
  if(existing)return existing
  const copy={...g},remaining=[...g.pool],deal=empty()
  for(const slot of g.pieces.filter(p=>p.covered)){
    const ids=remaining.filter(p=>g.rules.veil==='mixed'||p.side===slot.side)
    const face=ids[Math.floor(Math.random()*ids.length)]!
    deal[slot.at]=face.id
    remaining.splice(remaining.indexOf(face),1)
  }
  deals.set(copy,Object.freeze(deal))
  trials.set(g,copy)
  return copy
}
