<!-- 展示服务端结算、升段资格与个人战绩。段位徽章用棋盘线和篆印造型，不依赖外部图片。 -->
<script setup lang="ts">
import {computed} from 'vue'
import type {Profile} from '../platformTypes'
import {goal,rankText,displayStars,tiers} from '../ranking'
const props=defineProps<{me:Profile}>()
const s=computed(()=>props.me.ladder)
const total=computed(()=>props.me.wins+props.me.draws+props.me.losses)
const palette=['#394548','#854826','#506879','#926118','#056951','#216193','#663c7a','#923a33','#73211a']
const seals=['铁','铜','银','金','翠','钻','师','宗','王']
</script>

<template>
  <section class="rank">
    <div class="hero">
      <svg viewBox="0 0 90 98" aria-hidden="true" :style="{color:palette[s.tier]}">
        <path fill="currentColor" stroke="#bc914f" stroke-width="2" d="M45 3 84 19V57Q80 77 45 95Q10 77 6 57V19Z"/>
        <path fill="none" stroke="#ffe5a4" d="M45 10 78 23V56Q73 74 45 88Q17 74 12 56V23Z"/>
        <circle cx="45" cy="44" r="25" fill="#ffefc8" stroke="#b88b43" stroke-width="3"/>
        <text x="45" y="55" text-anchor="middle" fill="currentColor">{{seals[s.tier]}}</text>
        <path v-if="s.tier>=6" fill="#ffda83" d="M34 72l6 3 5-6 5 6 6-3-3 8H37Z"/>
      </svg>
      <div>
        <h3>{{rankText(s)}}</h3>
        <div v-if="s.tier<6" class="stars" aria-hidden="true">
          <span v-for="n in 5" :key="n" :class="{lit:n<=displayStars(s)}">{{n<=displayStars(s)?'★':'☆'}}</span>
        </div>
        <small v-else>{{s.tier===8?'王者无星数上限':'距晋级赛还差 '+((s.tier===6?50:51)-s.stars)+' 星'}}</small>
        <b v-if="goal(s)">{{goal(s)}}</b>
        <small v-else-if="s.tier===4||s.tier===5">{{s.protected?'掉段保护可用':'升至Ⅳ 3 星恢复保护'}}</small>
      </div>
    </div>
    <div class="stats">
      <span>共 {{total}} 局</span><span>{{me.wins}} 胜　{{me.draws}} 和　{{me.losses}} 负</span>
      <span>胜率 {{total?(me.wins*100/total).toFixed(1)+'%':'—'}}</span>
    </div>
    <div v-if="s.last" class="result">
      <strong>上局{{s.last.outcome}}</strong>　{{s.last.before}} → {{s.last.after}}
      <div>{{s.last.details.join(' · ')}}</div>
    </div>
    <div v-if="s.reserve">已存 {{s.reserve}} 星，下次连胜奖励补发 1 星</div>
    <details>
      <summary>个人战绩 · 当前 {{s.streak}} 连胜</summary>
      <p>最高 {{rankText(s.peak)}}　最长 {{s.best}} 连胜</p>
      <p v-if="s.recent.length">最近排位（最新在前）</p>
      <div class="recent"><span v-for="(r,i) in s.recent" :key="i" :class="{'won':r==='胜','lost':r==='负'}">{{r}}</span></div>
      <p>最近 50 局补发 {{s.payouts.length}} / 5 次</p>
    </details>
    <details>
      <summary>升降段与连胜规则</summary>
      <p>{{tiers.join(' → ')}}</p>
      <p>黑铁至钻石分 Ⅳ、Ⅲ、Ⅱ、Ⅰ，每小段从 0 到 5 星，升到 Ⅰ 5 星后下一局打晋级赛。黑铁至黄金胜或和晋级，翡翠、钻石须胜，失败回到 Ⅰ 4 星。</p>
      <p>黑铁、黄铜胜加 3 星，每连负 3 局、2 局各扣 1 星。白银胜加 2 星，黄金起胜加 1 星。白银起负扣 1 星，王者满 50 星扣 2 星，满 100 星扣 3 星。</p>
      <p>黄金及以下保大段。翡翠、钻石 Ⅳ 0 星有一次保护，回到 Ⅳ 3 星恢复。大师起 0 星再输掉段。</p>
      <p>大师 50 星、宗师 51 星后须连赢两局。和棋清空晋级进度，负局扣 1 星。晋级赛不加基础星，连胜奖励按新段上限在晋级后到账。升至大师或更高段从 1 星起。</p>
      <p>第 3、5、8、10、15 连胜分别加 1、3、5、7、10 星，此后每多 5 连胜，单次奖励再加 1 星。大师、宗师单次最多 3 星，王者 1 星。</p>
      <p>超出晋级线的星最多暂存 5 颗。每次连胜奖励补发 1 颗，任意连续 50 局最多补发 5 次，超额清除。和棋或失败中断连胜并清空暂存，和棋也中断连败。</p>
    </details>
  </section>
</template>
<style scoped>
.rank{font-size:14px;line-height:1.65;color:#254840}
.hero,.stats,.recent{display:flex;align-items:center}
.hero{gap:clamp(10px,4vw,20px);margin:12px 0;padding:15px 12px;border-radius:10px;background:linear-gradient(112deg,#133e37,#226051);color:#fff5de;box-shadow:inset 0 0 0 1px #17483b;outline:1px solid #d4ae6e88;outline-offset:-5px}
svg{width:clamp(64px,17vw,88px);flex:none}text{font:700 33px var(--brush)}
h3{font:700 clamp(22px,5vw,29px) var(--brush);color:inherit;margin:0}
.stars{font:22px/1.4 system-ui;color:#e5e6cf;letter-spacing:3px}
.lit,.hero b{color:#ffd27b}
.hero b,.hero small{display:block;font-size:14px}
.stats{justify-content:space-between;gap:4px;flex-wrap:wrap;margin:12px 0}
.result{border-left:3px solid #bc9153;padding:6px 10px;background:#fffcf3;margin:8px 0}
details{border-top:1px solid #d7cab0}summary{cursor:pointer;padding:9px 0;font-weight:600}
p{margin:4px 0 9px} .recent{gap:3px;flex-wrap:wrap}.recent span{padding:0 3px;background:#ded8ca;border-radius:3px}
.recent .won{color:white;background:#166457}.recent .lost{color:white;background:#9c3e2f}
</style>
