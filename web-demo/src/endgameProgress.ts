// 关卡编号是存档身份。调整关卡顺序、难度或网页版本时不更换编号。
import {levels} from './endgames.ts'
export type Progress=Record<string,{won:boolean;fails:number}>
const ids=new Set(Object.values(levels).flat().map(l=>l.id))
export function validProgress(value:unknown):value is Progress{
  return !!value&&typeof value==='object'&&!Array.isArray(value)&&
    Object.entries(value).every(([id,item])=>ids.has(id)&&typeof item?.won==='boolean'&&
      Number.isSafeInteger(item.fails)&&item.fails>=0)
}

// 一端通关就保留通关。失败次数取较大值，重传同一份离线进度不会重复解锁答案。
export function mergeProgress(...sources:unknown[]):Progress{
  const result:Progress={}
  for(const data of sources){
    if(!data||typeof data!=='object')continue
    for(const [id,item] of Object.entries(data)){
      if(!ids.has(id)||!Number.isSafeInteger(item?.fails)||item.fails<0)continue
      const prior=result[id]
      result[id]={won:!!prior?.won||item.won===true,fails:Math.max(prior?.fails??0,item.fails)}
    }
  }
  return result
}
