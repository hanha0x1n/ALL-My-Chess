<!-- 独立的启动入口。只有原生测试包才需要填写联机网址，游客不请求服务器。 -->
<script setup lang="ts">
import {ref} from 'vue'
import {api,endpoint,mobile,signIn} from '../platform'
import type {Hub} from '../platformTypes'
const props=defineProps<{fromHub:boolean}>()
defineEmits<{guest:[]}>()
const register=ref(false),login=ref(''),password=ref(''),confirmation=ref(''),name=ref('')
const error=ref(''),busy=ref(false),expanded=ref(false),saved=ref(false)
const address=ref<string>(import.meta.env.VITE_SERVER_URL??'')
try{address.value=localStorage.getItem('xiangqi.hubServer')||address.value}catch{/* 游客仍可进入 */}
function saveAddress(){
  error.value=''
  try{
    address.value=endpoint(address.value)
    localStorage.setItem('xiangqi.hubServer',address.value)
    saved.value=true
  }catch(e){error.value=(e as Error).message;expanded.value=true}
}
async function submit(){
  if(busy.value)return
  if(register.value&&password.value!==confirmation.value){error.value='两次输入的密码不一致';return}
  error.value=''
  if(mobile){
    if(!address.value){expanded.value=true;error.value='请先设置联机网址，或选择游客进入';return}
    saveAddress()
    if(error.value)return
  }
  busy.value=true
  try{
    const origin=endpoint(address.value)
    const data=await api<Hub>(register.value?'register':'login',{login:login.value,name:name.value,password:password.value,
      confirmation:register.value?confirmation.value:undefined},origin)
    signIn(data,origin)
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
    <p>登录后可参加排位、邀请棋友、同步历史对局和闯关进度。</p>
    <label>账号<input v-model.trim="login" autocomplete="username" required minlength="3" maxlength="24" placeholder="3 至 24 位字母、数字或下划线"></label>
    <label v-if="register">昵称<input v-model.trim="name" maxlength="16" placeholder="选填，默认使用账号"></label>
    <label>密码<input v-model="password" type="password" :autocomplete="register?'new-password':'current-password'" minlength="8" maxlength="128" required placeholder="至少 8 位"></label>
    <label v-if="register">确认密码<input v-model="confirmation" type="password" autocomplete="new-password" required maxlength="128" placeholder="再次输入密码"></label>
    <div v-if="mobile">
      <button type="button" class="link" :aria-expanded="expanded" @click="expanded=!expanded">联机设置 {{expanded?'−':'＋'}}</button>
      <div v-if="expanded">
        <p>请输入房主或管理员提供的 HTTPS 网址。没有网址也可用游客身份离线下棋。</p>
        <label>联机网址<input v-model.trim="address" type="url" placeholder="https://…" @input="saved=false"></label>
        <button type="button" @click="saveAddress">{{saved?'已保存':'保存网址'}}</button>
      </div>
    </div>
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
