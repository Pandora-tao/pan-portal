<script setup lang="ts">
import {computed,onMounted,onUnmounted,ref} from 'vue'
import {NQrCode} from 'naive-ui'
import {Fingerprint,ShieldCheck,RefreshCw,X,MonitorSmartphone} from 'lucide-vue-next'
import {startRegistration,startAuthentication,WebAuthnAbortService,
  type PublicKeyCredentialCreationOptionsJSON,type PublicKeyCredentialRequestOptionsJSON} from '@simplewebauthn/browser'

interface Ticket {scan:string;browser:string;code:string;device:string;seconds:number}
interface Info {device:string;code:string;trusted:boolean;seconds:number}
interface Devices {sessions:{id:string;device:string;current_device:boolean;expires_at:string}[];
  keys:{id:string;device:string;created_at:string}[]}
const props=defineProps<{intent:string}>()
const emit=defineEmits<{login:[];logout:[]}>()
const dialog=ref<HTMLDialogElement>()
const mode=ref<'login'|'enroll'|'approve'|'devices'|'done'>('login')
const ticket=ref<Ticket>()
const info=ref<Info>()
const devices=ref<Devices>()
const busy=ref(false)
const trusted=ref(false)
const message=ref('')
const remaining=ref(0)
const qrUrl=computed(()=>location.origin+'/codex/#approve/'+(ticket.value?.scan || ''))
let timer=0,version=0,secret=''
async function call<T>(route:string,body?:unknown,method=body?'POST':'GET'):Promise<T> {
  const res=await fetch('/api/codex/auth/'+route,{method,body:JSON.stringify(body),
    headers:{'X-Pan-Codex':'1','Content-Type':'application/json'},cache:'no-store',credentials:'same-origin'})
  if(!res.ok) throw Error(res.status===410?'请求已过期或已使用，请重新开始':
    res.status===403?'无法验证通行密钥，请检查设备或重新登录':res.status===429?'请求过多，请稍后重试':'连接失败，请重试')
  const text=await res.text()
  return text && JSON.parse(text)
}
function stop() {
  version++
  clearInterval(timer)
  WebAuthnAbortService.cancelCeremony()
  ticket.value=undefined
}
function close() {
  stop()
  secret=''
  devices.value=undefined
  info.value=undefined
  busy.value=false
}
function complete() {
  dialog.value?.close()
  emit('login')
}
function countdown(seconds:number,poll?:()=>Promise<void>) {
  const deadline=Date.now()+seconds*1000
  remaining.value=seconds
  let fetching=false
  timer=window.setInterval(async()=>{
    remaining.value=Math.max(0,Math.ceil((deadline-Date.now())/1000))
    if(!remaining.value){clearInterval(timer);message.value='请求已过期，请重新扫码';return}
    if(!fetching && poll && remaining.value%2===0) {
      fetching=true
      try { await poll() } finally { fetching=false }
    }
  },1000)
}
async function qr() {
  stop()
  message.value=''
  const n=version
  try {
    const data=await call<Ticket>('qr',{trusted:trusted.value})
    if(n!==version)return
    ticket.value=data
    countdown(data.seconds,async()=>{
      try {
        const result=await call<{ready:boolean}>('qr/poll',{scan:data.scan,browser:data.browser})
        if(n===version && result.ready)complete()
      } catch(e) {
        if(n===version){clearInterval(timer);ticket.value=undefined;message.value=(e as Error).message}
      }
    })
  } catch(e){if(n===version)message.value=(e as Error).message}
}
async function manage() {
  try {devices.value=await call<Devices>('devices')}
  catch(e){ message.value=(e as Error).message }
}
async function open(which:'login'|'enroll'|'approve'|'devices'='login',value='') {
  close()
  mode.value=which
  message.value=''
  trusted.value=false
  secret=value
  dialog.value?.showModal()
  if(which==='login')return qr()
  if(which==='devices')return manage()
  if(which==='approve'){
    const n=version
    try {
      const data=await call<Info>('qr/details',{scan:secret})
      if(n!==version)return
      info.value=data
      countdown(data.seconds)
    } catch(e){if(n===version)message.value=(e as Error).message}
  }
}
async function verify() {
  if(busy.value)return
  if(!window.PublicKeyCredential || !window.isSecureContext){
    message.value='请用支持通行密钥的系统浏览器打开 HTTPS 页面'
    return
  }
  if(mode.value==='login')stop()
  const n=version
  busy.value=true
  message.value=''
  try {
    const enroll=mode.value==='enroll', approve=mode.value==='approve'
    const begin=await call<{id:string;options:PublicKeyCredentialCreationOptionsJSON|PublicKeyCredentialRequestOptionsJSON}>(
      'begin',{trusted:trusted.value,enrollment:enroll?secret:undefined,scan:approve?secret:undefined})
    if(n!==version)return
    const credential=enroll
      ? await startRegistration({optionsJSON:begin.options as PublicKeyCredentialCreationOptionsJSON})
      : await startAuthentication({optionsJSON:begin.options as PublicKeyCredentialRequestOptionsJSON})
    if(n!==version)return
    await call('finish',{id:begin.id,credential})
    if(n!==version)return
    if(approve){
      clearInterval(timer)
      mode.value='done'
      message.value='已确认，请回到发起登录的设备。'
    } else complete()
  } catch(e) {
    if(n===version) message.value=e instanceof DOMException || (e as Error).name!=='Error'
      ?'验证已取消或设备没有可用的通行密钥，请使用已绑定的手机重试':(e as Error).message
  } finally {if(n===version)busy.value=false}
}
async function deny() {
  try {
    await call('qr/deny',{scan:secret})
    clearInterval(timer)
    mode.value='done'
    message.value='已拒绝登录。'
  } catch(e){message.value=(e as Error).message}
}
async function revoke(id?:string) {
  if(!confirm(id?'让这台设备退出编辑？':'退出所有设备并取消待确认的登录？'))return
  try {
    await call('devices'+(id?'/'+id:''),undefined,'DELETE')
    if(!id || devices.value?.sessions.find(s=>s.id===id)?.current_device){
      dialog.value?.close()
      emit('logout')
    } else await manage()
  } catch(e){message.value=(e as Error).message}
}
defineExpose({open})
onMounted(()=>{
  const m=/^#(approve|enroll)\/([a-f0-9]{64})$/.exec(props.intent)
  if(m)void open(m[1] as 'approve'|'enroll',m[2])
})
onUnmounted(close)
</script>

<template>
  <dialog ref="dialog" class="gate passkey" @close="close">
    <div class="line"><ShieldCheck/><button aria-label="关闭" @click="dialog?.close()"><X/></button></div>
    <h1>{{ {login:'解锁编辑',approve:'确认电脑登录',enroll:'绑定通行密钥',devices:'登录设备',done:'确认结果'}[mode] }}</h1>
    <template v-if="mode==='login'">
      <div v-if="ticket && remaining" class="qr">
        <NQrCode :value="qrUrl" :size="172" :padding="12" error-correction-level="M"/>
        <div>用手机相机扫码<br/>核对两端数字后确认<strong>{{ ticket.code }}</strong><small>{{ remaining }} 秒后过期</small></div>
      </div>
      <button v-else-if="!busy" @click="qr"><RefreshCw/>刷新二维码</button>
      <p>首次使用请从 Mac 的 SSH 终端生成绑定码。</p>
    </template>
    <template v-if="mode==='enroll'">
      <p>仅在自己的设备上创建 Pan Codex 通行密钥。请确认绑定码来自你自己的 SSH 终端。</p>
    </template>
    <template v-if="mode==='login'||mode==='enroll'">
      <label><input type="checkbox" v-model="trusted" :disabled="busy" @change="mode==='login' && qr()"/> 信任此设备 30 天，默认 24 小时</label>
      <button class="primary" :disabled="busy" @click="verify"><Fingerprint/>{{ busy?'正在验证…':mode==='enroll'?'创建通行密钥':'使用本机通行密钥' }}</button>
    </template>
    <template v-if="mode==='approve' && info">
      <p>{{ info.device }} 请求获得 Mac 工作台编辑权限，有效期 {{ info.trusted?'30 天':'24 小时' }}。</p>
      <strong>{{ info.code }}</strong>
      <p>仅在你主动发起登录且两端数字相同时确认。请勿确认他人转发的二维码。</p>
      <div class="line"><button :disabled="busy || !remaining" @click="deny">拒绝</button>
        <button class="primary" :disabled="busy || !remaining" @click="verify"><Fingerprint/>确认登录 · {{ remaining }} 秒</button></div>
    </template>
    <template v-if="mode==='devices' && devices">
      <div class="line" v-for="d in devices.sessions" :key="d.id"><MonitorSmartphone/>
        <div>{{ d.device }} {{ d.current_device?'（本机）':'' }}<small>{{ new Date(d.expires_at).toLocaleString() }} 到期</small></div>
        <button @click="revoke(d.id)">退出</button>
      </div>
      <h3>已绑定的通行密钥</h3>
      <small v-for="k in devices.keys" :key="k.id">{{ k.device }} · {{ new Date(k.created_at).toLocaleString() }}</small>
      <button @click="revoke()">退出所有设备</button>
    </template>
    <p v-if="message" role="status">{{ message }}</p>
  </dialog>
</template>
<style scoped>
.passkey { max-height:90dvh; overflow:auto; overflow-wrap:anywhere }
.passkey h1 { margin:6px 0 18px; font-size:28px }
.passkey strong { display:block; color:var(--accent); font-size:36px; letter-spacing:.09em }
.passkey label,.passkey p { font-size:14px; line-height:1.7; color:var(--sub) }
.passkey input { width:auto }
.passkey>.primary { width:100%; margin:14px 0 }
.passkey .line { padding:8px 0; border-bottom:1px solid var(--line) }
.qr { display:flex; align-items:center; gap:15px; flex-wrap:wrap }
</style>
