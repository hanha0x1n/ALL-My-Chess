// 明棋连续将军题。用现有裁判穷举每一种应将，避免只对照某一个写死的着法。
import {actions,begin,blank,candidates,previewAction,type Play,type Variant} from '../src/variant.ts'
export const mate3=[
 '4rN3/2n1k4/9/9/9/1R7/9/9/9/3K5 w',
 '5k3/9/9/9/5N3/1R7/9/9/6n1r/3K5 w',
 '2N6/5k3/9/9/9/1r7/9/9/2n5R/3K5 w',
 '1R7/4nk3/8N/9/9/9/9/9/8r/3K5 w',
 '4k1N2/1R7/9/9/9/5n3/2r6/9/9/3K5 w',
 '9/4k4/7N1/r8/9/9/9/9/9/1n1K2R2 w',
 '4k4/9/4N4/9/1R7/9/9/9/4r3n/3K5 w',
 '4k4/9/9/3N4R/1n7/9/7r1/9/9/3K5 w'
]
export const mate5=[
 '3k1r1N1/3n5/9/9/9/6R2/9/9/9/3K5 w',
 '4k4/9/9/7N1/4n4/1R7/2r6/9/9/3K5 w',
 '9/5k3/9/1n3N3/1r7/9/2R6/9/9/3K5 w',
 '5k1r1/9/9/2n5N/9/6R2/9/9/9/3K5 w'
]
export function puzzle(fen:string){return begin({...blank(),flags:['openingHorse']},fen)}
export function forced(g:Variant,move:Play,plies:number):boolean{
 const n=previewAction(g,move)
 if(!n?.checked)return false
 if(plies===1)return actions(n).next().done===true
 for(const reply of candidates(n)){
   if(![...actions(reply.next)].some(a=>forced(reply.next,a,plies-2)))return false
 }
 return true
}
