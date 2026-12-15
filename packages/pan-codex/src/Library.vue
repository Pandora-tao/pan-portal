<script setup lang="ts">
import {ref, computed, onMounted, onUnmounted, nextTick} from 'vue'
import {Folder,ChevronDown,ChevronRight,Search,RefreshCw,LockKeyhole,Archive,ArrowUp,Copy,Check} from 'lucide-vue-next'
import TurnIndex from './TurnIndex.vue'
import Markdown from './Markdown.vue'

interface Entry {id:string; title:string; local:boolean; project:string; updated_at:string; archived:boolean}
interface Line {kind:'user'|'delta';text:string}
interface Page<T> {items:T[];cursor:string|null}
defineProps<{drawer:boolean}>()
const emit=defineEmits<{unlock:[id?:string,archived?:boolean],close:[]}>()
const list=ref<Entry[]>([])
const selected=ref<Entry>()
const rows=ref<Line[]>([])
const query=ref('')
const archived=ref(location.hash.startsWith('#archive/'))
let target=location.hash.slice(1).split('/').pop() || ''
const collapsed=ref(new Set<string>())
const status=ref('')
const enabled=ref(true)
const busy=ref(false)
const cursor=ref<string|null>(null)
const feed=ref<HTMLElement>()
const copied=ref(-1)
let version=0, timer=0
const groups=computed(()=>{
  const projects=new Map<string,Entry[]>()
  for(const item of list.value) {
    if(!(item.project+' '+item.title).toLowerCase().includes(query.value.trim().toLowerCase())) continue
    if(!projects.has(item.project)) projects.set(item.project,[])
    projects.get(item.project)!.push(item)
  }
  return Array.from(projects)
})
function clear() {
  version++
  rows.value=[]
  selected.value=undefined
  list.value=[]
  cursor.value=null
  busy.value=false
}
function disable() {
  clear()
  enabled.value=false
  status.value=''
}
async function get<T>(suffix:string):Promise<T> {
  const response=await fetch('/api/codex/library'+suffix,{headers:{'X-Pan-Codex':'1'},credentials:'omit',cache:'no-store'})
  if(response.status===403) disable()
  if(!response.ok) throw Error('加载失败，请重试')
  return response.json()
}
async function load() {
  const n=++version
  busy.value=true
  status.value=''
  try {
    if(!(await get<{enabled:boolean}>('/access')).enabled) return disable()
    if(n!==version) return
    enabled.value=true
    const found=new Map<string,Entry>()
    let next=''
    do {
      const page:Page<Entry>=await get('?archived='+archived.value+'&cursor='+encodeURIComponent(next))
      if(n!==version) return
      for(const item of page.items) found.set(item.id,item)
      if(next===page.cursor) break
      next=page.cursor || ''
    } while(next)
    list.value=[...found.values()].sort((a,b)=>Date.parse(b.updated_at)-Date.parse(a.updated_at))
    const entry=found.get(selected.value?.id || target) || list.value[0]
    target=''
    if(entry) await read(entry,false,false)
    else {rows.value=[];selected.value=undefined}
  } catch { if(n===version) status.value='会话列表暂不可用，请刷新' }
  finally { if(n===version) busy.value=false }
}
async function read(entry:Entry,prepend=false,close=true) {
  const n=++version
  if(close) emit('close')
  if(!prepend){rows.value=[];cursor.value=null;selected.value=entry}
  busy.value=true
  status.value=''
  try {
    const page=await get<Page<Line>>('/'+entry.id+'?local='+entry.local+'&archived='+entry.archived+'&cursor='+encodeURIComponent(cursor.value || ''))
    if(n!==version) return
    const height=feed.value?.scrollHeight || 0
    rows.value=[...page.items,...rows.value]
    cursor.value=page.cursor
    await nextTick()
    if(feed.value) feed.value.scrollTop=prepend?feed.value.scrollHeight-height:0
  } catch {if(n===version) status.value='读取失败，请刷新'}
  finally {if(n===version) busy.value=false}
}
async function check() {
  try {if(!(await get<{enabled:boolean}>('/access')).enabled) disable()} catch { /* retry on next check */ }
}
async function copy(text:string,i:number) {
  await navigator.clipboard.writeText(text)
  copied.value=i
  setTimeout(()=>copied.value=-1,1500)
}
onMounted(()=>{void load();timer=window.setInterval(check,30000);document.addEventListener('visibilitychange',check)})
onUnmounted(()=>{version++;clearInterval(timer);document.removeEventListener('visibilitychange',check)})
</script>
<template>
  <main class="workspace library">
    <button v-if="drawer" class="mask" aria-label="关闭会话列表" @click="emit('close')"/>
    <aside :class="{drawer}">
      <label class="search"><Search/><input v-model="query" placeholder="搜索项目或会话" @input="collapsed.clear()"/></label>
      <div class="line sources"><strong>{{ archived?'已归档':'项目' }} · {{ groups.length }}</strong><button title="刷新" :disabled="busy" @click="load"><RefreshCw :class="{rotate:busy}"/></button></div>
      <nav>
        <section v-for="[name,items] in groups" :key="name" class="group">
          <button class="project" @click="collapsed.has(name)?collapsed.delete(name):collapsed.add(name)">
            <ChevronRight v-if="collapsed.has(name)"/><ChevronDown v-else/><Folder/><span>{{ name }}</span><b>{{ items.length }}</b>
          </button>
          <template v-if="!collapsed.has(name)">
            <div v-for="s in items" :key="s.id" class="session" :class="{active:selected?.id===s.id}">
              <button :title="s.title" @click="read(s)"><span>{{ s.title }}</span><b>{{ new Date(s.updated_at).toLocaleDateString('zh-CN',{month:'numeric',day:'numeric'}) }}</b></button>
            </div>
          </template>
        </section>
        <small v-if="!groups.length && !busy">{{ query?'没有匹配的会话':'暂无会话' }}</small>
      </nav>
      <button v-if="enabled" @click="clear();archived=!archived;query='';load()"><Archive/>{{ archived?'返回项目':'已归档' }}</button>
    </aside>
    <section class="desk">
      <div class="context line"><strong>{{ selected?.project || '会话' }}</strong><span>{{ selected?.title }}</span><TurnIndex :feed="feed"/><button title="刷新" @click="load"><RefreshCw :class="{rotate:busy}"/></button></div>
      <div class="feed" ref="feed">
        <article v-if="selected">
          <button v-if="cursor" :disabled="busy" @click="read(selected,true)"><ArrowUp/>更早的对话</button>
          <div v-for="(row,i) in rows" :key="i" :class="row.kind==='user'?'question':'answer'">
            <template v-if="row.kind==='user'"><small>提问</small><p>{{ row.text }}</p></template>
            <Markdown v-else :text="row.text"/>
            <button title="复制" @click="copy(row.text,i)"><Check v-if="copied===i"/><Copy v-else/></button>
          </div>
        </article>
        <div v-else class="intro"><h1>{{ !enabled?'游客访问已关闭':busy?'正在读取会话':status || '暂无会话' }}</h1>
          <button class="primary" @click="emit('unlock')"><LockKeyhole/>密码解锁</button>
        </div>
        <small v-if="status && selected">{{ status }}</small>
      </div>
      <footer class="reader line"><span>游客只读</span><button class="primary" @click="emit('unlock',selected?.id,selected?.archived)"><LockKeyhole/>解锁编辑</button></footer>
    </section>
  </main>
</template>
