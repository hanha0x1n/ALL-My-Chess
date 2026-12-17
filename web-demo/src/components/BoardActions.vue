<!-- 本地对局与沙盘的操作区。按钮只发送意图，棋局和引擎状态统一由 App 管理。 -->
<script setup lang="ts">
defineProps<{
  trial: boolean; allowTrial: boolean; locked: boolean; ended: boolean; undoable: boolean
  canAdvise: boolean; suggesting: boolean; flipped: boolean
}>()
defineEmits<{ trial: []; undo: []; suggest: []; flip: []; reset: [] }>()
</script>

<template>
  <div class="actions tools" role="group" aria-label="棋局操作">
    <button :disabled="locked || (!trial && (ended || !allowTrial))" :title="allowTrial ? undefined : '闪电棋禁用沙盘'" :aria-pressed="trial" @click="$emit('trial')">
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <rect x="3" y="3" width="18" height="18" rx="3"/>
        <path d="M3 9h18M3 15h12M9 3v18M15 3v12"/><circle cx="15" cy="15" r="3" fill="currentColor"/>
      </svg>{{ trial ? '退出' : '沙盘' }}
    </button>
    <button :disabled="locked || !undoable" @click="$emit('undo')">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 4 3 10l6 6M4 10h9q8 0 8 10-3-5-9-5"/></svg>悔棋
    </button>
    <button :disabled="locked || !canAdvise" :aria-pressed="suggesting"
      :title="canAdvise ? '显示推荐走法' : '仅己方行棋时可用'" @click="$emit('suggest')">
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M9 17c0-4-4-4-4-9a7 7 0 0 1 14 0c0 5-4 5-4 9ZM10 21h4M12 16v-5L9 8m3 3 3-3"/>
      </svg>{{ suggesting ? '停止' : '支招' }}
    </button>
    <button v-if="!trial" :disabled="locked || ended" :aria-pressed="flipped" @click="$emit('flip')">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 10a9 9 0 0 1 16-4l2 3m0-6v6h-6M21 14a9 9 0 0 1-16 4l-2-3m0 6v-6h6"/></svg>翻转
    </button>
    <button :disabled="locked" @click="$emit('reset')">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4v6h6M4 10a8.5 8.5 0 1 1 1 7"/><circle cx="12" cy="12" r="2" fill="currentColor"/></svg>{{ trial ? '重置' : '重来' }}
    </button>
  </div>
</template>
<style scoped>
.actions.tools {
  grid-auto-flow:column; grid-auto-columns:minmax(0,1fr); grid-template-columns:none; gap:0; padding:4px;
  border:1px solid #a28450; border-radius:14px;
  background:linear-gradient(#214b44,#103932); box-shadow: inset 0 0 0 2px #36594e,0 3px 7px #0c312833;
}
.tools button {
  position:relative; flex-direction:column; gap:4px; padding:8px 0; font-size:14px; color:#fff5db;
  line-height:1.25; border:none; background:transparent; border-radius:10px;
}
.tools button + button::before {
  content:''; position:absolute; top:20%; bottom:20%; left:0; width:1px;
  background:linear-gradient(transparent,#fff0b047,transparent)
}
.tools svg {width:23px;height:23px;color:#f6d490;stroke:currentColor;stroke-width:1.8;
  fill:none;stroke-linejoin:round;stroke-linecap:round}
.tools button:disabled {opacity:.48}
.tools button:focus-visible {outline-color:#f6d490}
.tools button[aria-pressed=true] {background:#ffeaad24}
.tools button:active:not(:disabled) {background:#ffffff25}
@media(hover:hover){.tools button:hover:not(:disabled){background:#ffffff14}}
@media(max-height:620px) {
  .tools button {font-size:13px;gap:2px;padding:5px 0}
  .tools svg {width:20px;height:20px}
}
</style>
