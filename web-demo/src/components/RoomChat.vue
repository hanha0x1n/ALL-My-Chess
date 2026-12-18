<!-- 所有联机棋局共用的对话框。发送成功后收起，发送失败允许原文重试。 -->
<script setup lang="ts">
import {ref} from 'vue'
import {labels} from '../game'
import {phrases,type Action,type RoomView} from '../roomProtocol'
const props=defineProps<{messages:RoomView['messages'];locked:boolean;act:(action:Action)=>Promise<boolean|undefined>}>()
const emit=defineEmits<{close:[]}>()
const text=ref('')
async function send(value:string){
  if(!props.locked&&value.trim()&&await props.act({type:'chat',text:value.trim()}))emit('close')
}
</script>
<template>
  <form @submit.prevent="send(text)">
    <div v-if="messages.length" class="log"><p v-for="m in messages.slice(-4)" :key="m.id">{{labels[m.side]}} · {{m.text}}</p></div>
    <div class="quick">
      <button v-for="p in phrases" :key="p" type="button" :disabled="locked" @click="send(p)">{{p}}</button>
    </div>
    <div class="send">
      <input v-model="text" placeholder="给好友留言" maxlength="80">
      <button class="primary" :disabled="!text.trim()||locked">发送</button>
      <button type="button" @click="emit('close')">收起</button>
    </div>
  </form>
</template>
<style scoped>
.log{font-size:14px;overflow-wrap:anywhere;margin-top:10px;padding:8px;background:#e4e8dd;border-radius:6px}
.quick,.send{display:flex;gap:6px;margin-top:9px;flex-wrap:wrap}
.quick button{flex:1 1 42%}
button{padding:8px 10px}
input{font:inherit;min-width:0;flex:1;padding:9px;border:1px solid #a2b6a8;border-radius:7px}
</style>
