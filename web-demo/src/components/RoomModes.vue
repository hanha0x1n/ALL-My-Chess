<!-- 房主建房和候场时共用。只改本机草稿，收到服务器确认后双方才按新配置准备。 -->
<script setup lang="ts">
import {presets} from '../localMatch'
import {blank,summary} from '../variant'
import {roomMode,type RoomOptions} from '../roomProtocol'
const props=defineProps<{options:RoomOptions;disabled:boolean}>()
const emit=defineEmits<{change:[value:RoomOptions];edit:[mode:'create'|'custom']}>()
function select(veil:'none'|'camp'|'mixed'){
  emit('change',{preset:props.options.preset,setup:veil==='none'?undefined:{...blank(),veil}})
}
</script>
<template>
  <fieldset :disabled="disabled">
    <legend>对局玩法</legend>
    <div class="choices">
      <button type="button" :aria-pressed="!options.setup&&!options.fen" @click="select('none')">普通象棋</button>
      <button type="button" :aria-pressed="options.setup?.veil==='camp'" @click="select('camp')">阵营揭棋</button>
      <button type="button" :aria-pressed="options.setup?.veil==='mixed'" @click="select('mixed')">纯揭棋</button>
      <button type="button" :aria-pressed="!!options.fen" @click="emit('edit','custom')">自定义棋局</button>
      <button type="button" :aria-pressed="options.setup?.veil==='none'" @click="emit('edit','create')">创造模式</button>
    </div>
    <p v-if="options.setup?.veil==='camp'">各方暗子分别混排，走后揭开。</p>
    <p v-else-if="options.setup?.veil==='mixed'">双方暗子混排，揭开后归实际阵营。</p>
    <p v-else-if="options.setup||options.fen">{{roomMode(options)}} · {{options.setup?summary(options.setup):'可叠加创造规则'}}</p>
    <p v-else>标准开局，入座后房主可指定起始棋谱。</p>
  </fieldset>
  <p v-if="options.untimed">本局不限时 · 按房主系统设置</p>
  <fieldset v-else :disabled="disabled">
    <legend>对局时限</legend>
    <div class="choices">
      <button v-for="(rule,i) in presets" :key="i" type="button" :aria-pressed="i===options.preset" @click="emit('change',{...options,preset:i})">{{rule.name}}</button>
    </div>
    <p>每方 {{presets[options.preset]!.minutes}} 分 · 首手 {{presets[options.preset]!.opening}} 秒 · 每步 {{presets[options.preset]!.seconds}} 秒</p>
  </fieldset>
</template>
<style scoped>
fieldset{border:0;margin:14px 0 0;padding:0;min-width:0}
legend{font-weight:bold;font-size:15px;margin-bottom:7px}
.choices{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:6px}
button{grid-column:span 2;padding:9px 1px;font-size:clamp(14px,3.8vw,16px)}
button:nth-child(n+4){grid-column:span 3}
[aria-pressed=true]{color:#fff8e9;background:#19534b;border-color:#19534b}
p{font-size:13px;line-height:1.55;color:#52685d;margin:6px 0 0}
</style>
