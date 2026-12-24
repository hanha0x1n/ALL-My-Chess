<!-- 登录与注册固定使用游戏的账号服务。游客无需注册即可进入普通房间。 -->
<script setup lang="ts">
import {ref} from 'vue'
import {api,signIn} from '../platform'
import type {Hub} from '../platformTypes'
const props=defineProps<{fromHub:boolean}>()
defineEmits<{guest:[]}>()
const register=ref(false),login=ref(''),password=ref(''),confirmation=ref('')
const error=ref(''),busy=ref(false)
async function submit(){
  if(busy.value)return
  if(register.value&&password.value!==confirmation.value){error.value='两次输入的密码不一致';return}
  error.value=''
  busy.value=true
  try{
    const data=await api<Hub>(register.value?'register':'login',{login:login.value,password:password.value,
      confirmation:register.value?confirmation.value:undefined})
    signIn(data)
    sessionStorage.removeItem('guest')
    if(props.fromHub)sessionStorage.setItem('open-club','yes')
    location.reload()
  }catch(e){error.value=(e as Error).message;busy.value=false}
}
</script>
<template>
<section class="entry">
  <form @submit.prevent="submit">
    <h1><i class="stamp">弈</i>中国象棋</h1>
    <p>登录后可参加排位，同步历史对局和闯关进度。游客也能开房或加入房间。</p>
    <label>账号<input v-model.trim="login" autocomplete="username" required minlength="3" maxlength="24" placeholder="3 至 24 位字母、数字或下划线"></label>
    <label>密码<input v-model="password" type="password" :autocomplete="register?'new-password':'current-password'" minlength="8" maxlength="128" required placeholder="至少 8 位"></label>
    <label v-if="register">确认密码<input v-model="confirmation" type="password" autocomplete="new-password" required maxlength="128" placeholder="再次输入密码"></label>
    <p v-if="error" role="alert">{{error}}</p>
    <button class="primary" :disabled="busy">{{busy?'正在连接…':register?'完成注册':'登录'}}</button>
    <footer>
      <button type="button" class="link" :disabled="busy" @click="register=!register;error='';confirmation=''">{{register?'已有账号':'注册账号'}}</button>
      <button type="button" class="link" :disabled="busy" @click="$emit('guest')">游客进入</button>
    </footer>
  </form>
</section>
</template>
<style scoped>
.entry{width:100%;min-height:92dvh;display:grid;place-items:center;padding:20px 0}
form{width:min(410px,92vw);background:#fffaf0f5;border:1px solid #cdbb98;border-radius:20px;padding:clamp(20px,5vw,36px);box-shadow:0 16px 45px #163e3426}
h1{display:flex;align-items:center;justify-content:center;gap:14px;letter-spacing:.09em;font-size:2.1rem;margin:0 0 16px}
.stamp{background:#a33320;color:#fff8e4;border-radius:5px;font:normal 26px serif;padding:4px;transform:rotate(-6deg)}
label{display:block;font-weight:650;margin-top:14px}input{display:block;border-radius:9px;border:1px solid #9cafa5;width:100%;height:46px;padding:0 12px;font-family:inherit;font-size:16px;background:#fffdf8;color:#183e37;margin-top:5px}
p{color:#4b6860;line-height:1.6;font-size:.94rem}p[role=alert]{color:#aa3423}
.primary{width:100%;background:#124f47;color:#fff9ec;margin-top:18px;min-height:48px}
footer{display:flex;justify-content:space-between;border-top:1px solid #d8cdb7;margin-top:20px}
button.link{background:none;border:none;padding:12px 0 0;min-height:36px;color:#15564d;box-shadow:none}
</style>
