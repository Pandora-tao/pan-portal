<script setup lang="ts">
import { computed, ref, watch, onMounted, onUnmounted, nextTick } from 'vue'
import { NConfigProvider, NSpin, darkTheme } from 'naive-ui'
import { ChevronDown, ChevronRight, Terminal, ArrowUp, Square, PanelLeft, Plus, Pencil, Archive, ArchiveRestore,
  Ellipsis, Pin, Trash2, Link, GitFork, GitBranch, Moon, Sun, Paperclip, Download, Copy, Check, ArrowLeft, X, ShieldCheck, LogOut, RefreshCw, Folder, Search, RotateCcw } from 'lucide-vue-next'
import { depths, usePalette } from './palette'
import Library from './Library.vue'
import Inspector from './Inspector.vue'
import FolderPicker from './FolderPicker.vue'
import TurnIndex from './TurnIndex.vue'
import Markdown from './Markdown.vue'
import { useWorkspace } from './workspace'

const {api,pins,pin,remove,fork,loadLocal,projects,recent,loadingHistory,readLocal,older,phase,error,password,signingIn,login,logout,current,models,model,selected,effort,roots,root,online,drawer,
  archived,search,filtered,tasks,running,draft,attachments,busy,feed,now,reset,open,edit,send,upload,attach,download,command} = useWorkspace()
const {toolFilter,input:editor,kind,choices,index,hint,limits,quotaState,quota,menu,detect,keys,pick,close} =
  usePalette(api,root,draft,reset,computed(()=>online.value && phase.value==='ready'),computed(()=>!!running.value))
function duration(mins:number|null) {
  if (!mins) return '周期'
  if (mins===10080) return '每周'
  return mins%60===0 ? mins/60+' 小时' : mins+' 分钟'
}
const dark = ref(localStorage.codexTheme ? localStorage.codexTheme==='dark' : matchMedia('(prefers-color-scheme: dark)').matches)
watch(dark,v=>localStorage.codexTheme=v?'dark':'light')
const unlock=ref<HTMLDialogElement>()
const inspector=ref(false)
const guests=ref<boolean>()
const pendingArchive=ref(location.hash.startsWith('#archive/'))
const menuId=ref('')
const pending=ref(location.hash.slice(1).split('/').pop() || '')
const linkId=ref('')
function permalink(id:string,inArchive:boolean) {
  const url=new URL(location.href)
  url.hash=(inArchive?'archive/':'')+id
  navigator.clipboard.writeText(url.toString()).then(()=>{
    linkId.value=id
    setTimeout(()=>linkId.value='',1800)
  }).catch(()=>error.value='无法访问剪贴板')
}
function exportText() {
  if(!current.value)return
  const content=tasks.value.flatMap(t=>t.rows).filter(r=>['user','delta'].includes(r.kind))
    .map(r=>'## '+(r.kind==='user'?'我':'Codex')+'\n\n'+r.text).join('\n\n')
  const a=document.createElement('a')
  a.href=URL.createObjectURL(new Blob(['# '+current.value.title+'\n\n'+content],{type:'text/markdown'}))
  a.download=current.value.title.replace(/[\\/:*?"<>|]/g,'-')+'.md'
  a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),5000)
}
const lastDiff=computed(()=>tasks.value.at(-1)?.rows.find(r=>r.kind==='diff')?.text || '')
function ask(id?:string,inArchive=false) {
  pendingArchive.value=inArchive
  pending.value=id || ''
  drawer.value=false
  error.value=''
  unlock.value?.showModal()
}
async function toggleGuests() {
  if(guests.value===undefined)return
  const enabled=!guests.value
  if(enabled && !confirm('所有访客都能阅读历史、归档和今后的对话正文。确定开启？'))return
  try {
    await api('library/access',{enabled},'PUT')
    guests.value=enabled
  } catch {error.value='游客权限更新失败，请刷新'}
}
watch(phase,async value=>{
  inspector.value=false
  drawer.value=false
  if(value!=='ready'){guests.value=undefined;return}
  if(pending.value)archived.value=pendingArchive.value
  unlock.value?.close()
  try { guests.value=(await api<{enabled:boolean}>('library/access')).enabled }
  catch { error.value='无法读取游客权限' }
})
watch([filtered,phase],()=>{
  if(!pending.value || phase.value!=='ready')return
  const target=filtered.value.find(s=>s.id===pending.value)
  if(target){pending.value='';void open(target)}
})
function insert(text:string) {
  draft.value+=(draft.value?'\n':'')+text+' '
  if(matchMedia('(max-width:1050px)').matches) inspector.value=false
  void nextTick(()=>editor.value?.focus())
}
const copied = ref(0)
const file = ref<HTMLInputElement>()
async function copy(value:string, seq:number) {
  await navigator.clipboard.writeText(value)
  copied.value=seq
  setTimeout(()=>copied.value=0,1600)
}
const collapsed=ref(new Set<string>())
watch(search,()=>collapsed.value.clear())
const expanded=ref(new Set<string>())
const finder=ref<HTMLInputElement>()
function toggle(set:Set<string>,path:string) {
  if(set.has(path)) set.delete(path)
  else set.add(path)
}
function projectName(path:string) {
  if(!path) return '未指定项目'
  if(path===roots.value[0]) return 'Codex 工作区'
  const name=path.split('/').pop()
  return projects.value.some(p=>p.path!==path && p.path.split('/').pop()===name) ? path : name || path
}
function start(path?:string) {
  if(busy.value) return
  pending.value=''
  reset()
  if(path) root.value=path
  collapsed.value.delete(root.value)
  void nextTick(()=>editor.value?.focus())
}
function shortcut(e:KeyboardEvent) {
  if(phase.value!=='ready' || e.isComposing || document.querySelector('dialog[open]')) return
  if(e.key==='Escape'){drawer.value=false;menuId.value='';inspector.value=false}
  if(!e.metaKey && !e.ctrlKey) return
  if(e.key.toLowerCase()==='k') {
    e.preventDefault()
    drawer.value=matchMedia('(max-width:800px)').matches
    void nextTick(()=>finder.value?.focus())
  }
  if(e.shiftKey && e.key.toLowerCase()==='g' && root.value) { e.preventDefault(); inspector.value=!inspector.value }
  if(e.shiftKey && e.key.toLowerCase()==='o') { e.preventDefault(); start() }
}
onMounted(()=>window.addEventListener('keydown',shortcut))
onUnmounted(()=>window.removeEventListener('keydown',shortcut))
async function addFiles(files?:FileList) {
  if(!files) return
  for(const item of Array.from(files)) await attach(item)
}
function diffSummary(text:string) {
  const lines=text.split('\n')
  return '代码变更 · '+lines.filter(l=>l.startsWith('diff --git ')).length+' 个文件  +'+
    lines.filter(l=>/^\+(?!\+\+ )/.test(l)).length+'  −'+lines.filter(l=>/^-(?!-- )/.test(l)).length
}
function day(value:string) {
  const date=new Date(value)
  const today=new Date(now.value)
  if (date.toDateString()===today.toDateString()) return '今天'
  today.setDate(today.getDate()-1)
  return date.toDateString()===today.toDateString()?'昨天':(date.getMonth()+1)+'/'+date.getDate()
}
function enter(e:KeyboardEvent) {
  if(e.key==='Enter' && !e.shiftKey && !e.isComposing && draft.value.trim()==='/review') {
    e.preventDefault()
    draft.value=''
    close()
    inspector.value=true
    return
  }
  keys(e)
  if (e.key==='Enter' && !e.defaultPrevented && !e.shiftKey && !e.isComposing && matchMedia('(pointer:fine)').matches) {
    e.preventDefault()
    void send()
  }
}
</script>

<template>
  <NConfigProvider :theme="dark?darkTheme:null" class="shell" :class="{dark}">
    <header>
      <button aria-label="会话列表" class="mobile" @click="drawer=!drawer"><PanelLeft/></button>
      <a href="/" class="brand"><Terminal/>Pan Codex</a>
      <span v-if="phase==='ready'" class="status" :class="{online}">Mac mini {{ online?'在线':'离线' }}</span>
      <button id="review" v-if="phase==='ready'" :disabled="!root || !online" :class="{chosen:inspector}" @click="inspector=!inspector"><GitBranch/>开发视图</button>
      <button v-else @click="ask()"><ShieldCheck/>解锁编辑</button>
      <button :title="dark?'浅色模式':'深色模式'" @click="dark=!dark"><Sun v-if="dark"/><Moon v-else/></button>
    </header>
    <dialog ref="unlock" class="gate" @close="password=''">
      <button aria-label="关闭" @click="unlock?.close()"><X/></button>
      <form @submit.prevent="login">
        <ShieldCheck class="mark"/>
        <h1>{{ phase==='denied'?'工作台暂不可用':phase==='loading'?'正在检查工作台凭证':'解锁工作台' }}</h1>
        <template v-if="phase==='locked'">
          <label for="password">Pan Codex 工作台密码</label>
          <input id="password" v-model="password" type="password" maxlength="128" autocomplete="current-password" required autofocus placeholder="请输入工作台密码"/>
          <button class="primary" :disabled="signingIn || !password">{{ signingIn?'正在验证':'进入工作台' }} <ArrowUp/></button>
          <small>此浏览器最多记住 30 天。退出编辑可清除登录状态。</small>
        </template>
        <button v-if="phase==='loading' && error">重试</button>
        <p v-if="error" role="alert">{{ error }}</p>
      </form>
    </dialog>
    <Library v-if="phase!=='ready'" :drawer="drawer" @close="drawer=false" @unlock="ask"/>
    <main v-else class="workspace" :class="{inspecting:inspector && root}">
      <button v-if="drawer" class="mask" aria-label="关闭会话列表" @click="drawer=false"></button>
      <aside :class="{drawer}">
        <button class="primary" :disabled="busy" title="⌘ / Ctrl + Shift + O" @click="start()"><Plus/>新建对话</button>
        <label class="search"><Search/><input ref="finder" v-model="search" placeholder="搜索项目或会话" title="⌘ / Ctrl + K"/></label>
        <div class="line sources">
          <strong>{{ archived?'已归档':'项目' }} · {{ filtered.length }}</strong>
          <button title="刷新会话" :disabled="loadingHistory" @click="loadLocal"><RefreshCw :class="{rotate:loadingHistory}"/></button>
        </div>
        <nav>
          <section v-for="g in projects" :key="g.path" class="group">
            <div class="line">
              <button class="project" :title="g.path" :aria-expanded="!collapsed.has(g.path)" @click="toggle(collapsed,g.path)">
                <ChevronRight v-if="collapsed.has(g.path)"/><ChevronDown v-else/><Folder/><span>{{ projectName(g.path) }}</span><b>{{ g.items.length }}</b>
              </button>
              <button v-if="g.selectable && !archived" :disabled="busy" title="在此项目新建对话" @click="start(g.path)"><Plus/></button>
            </div>
            <template v-if="!collapsed.has(g.path)">
              <div v-for="s in g.items.filter((s,i)=>search || expanded.has(g.path) || i<5 || s.id===current?.id)" :key="s.id"
                   class="session" :class="{active:current?.id===s.id}">
                <button :disabled="busy" :title="s.title" @click="menuId='';open(s)"><Pin v-if="pins.has(s.id)"/><span>{{ s.title }}</span><b>{{ day(s.updated_at) }}</b></button>
                <button title="会话操作" :aria-expanded="menuId===s.id" @click="menuId=menuId===s.id?'':s.id"><Ellipsis/></button>
                <div class="session-actions" v-if="menuId===s.id">
                  <button @click="pin(s.id);menuId=''"><Pin/>{{ pins.has(s.id)?'取消置顶':'置顶' }}</button>
                  <button :disabled="busy" @click="menuId='';edit(s)"><Pencil/>重命名</button>
                  <button @click="permalink(s.id,s.archived)"><Link/>{{ linkId===s.id?'已复制':'复制链接' }}</button>
                  <button :disabled="busy || (current?.id===s.id && !!running)" @click="menuId='';edit(s,true)">
                    <ArchiveRestore v-if="archived"/><Archive v-else/>{{ archived?'恢复':'归档' }}
                  </button>
                  <button v-if="s.archived" :disabled="busy" @click="menuId='';remove(s)"><Trash2/>永久删除</button>
                </div>
              </div>
              <button v-if="!search && g.items.length>5" class="more" @click="toggle(expanded,g.path)">{{ expanded.has(g.path)?'收起':'显示更多' }}</button>
            </template>
          </section>
          <small v-if="!filtered.length && !loadingHistory">{{ search?'没有匹配的对话':archived?'暂无归档':'暂无历史对话' }}</small>
        </nav>
        <button :disabled="guests===undefined" @click="toggleGuests"><ShieldCheck/>{{ guests===undefined?'检查游客权限':guests?'关闭游客访问':'开启游客访问' }}</button>
        <button @click="logout"><LogOut/>退出编辑</button>
        <button @click="archived=!archived;search=''"><Archive/>{{ archived?'返回项目':'已归档' }}</button>
        <a href="/"><ArrowLeft/>返回门户</a>
      </aside>
      <section class="desk">
        <div class="settings">
          <strong class="active-title" v-if="current" :title="current.title">{{ current.title }}</strong>
          <TurnIndex v-if="current" :feed="feed"/>
          <button v-if="current" :disabled="busy || !tasks.length || tasks.some(t=>!t.done)" title="将已加载的对话导出为 Markdown" @click="exportText"><Download/>导出</button>
          <button v-if="current && !current.archived" :disabled="busy || !!running || !root || !tasks.length" title="复制最近 20 轮、最多 4.8 万字到新会话" @click="fork"><GitFork/>创建分支</button>
          <select id="model" v-model="model" aria-label="模型" :disabled="busy || !!running">
            <option v-for="m in models" :key="m.id" :value="m.id">模型 · {{ m.name }}</option>
          </select>
          <select id="effort" v-model="effort" aria-label="思考深度" :disabled="busy || !!running">
            <option v-for="level in selected?.efforts" :key="level" :value="level">思考 · {{ depths[level] || level }}</option>
          </select>
          <details class="quota">
            <summary>剩余额度 {{ limits.length ? limits.slice(0,2).map(l=>duration(l.window)+' '+l.remaining+'%').join(' · ') : quotaState }}</summary>
            <section>
              <div v-for="(l,i) in limits" :key="i">
                {{ l.name }} · {{ duration(l.window) }}剩余 {{ l.remaining }}%
                <progress :value="l.remaining" max="100"/>
                <small v-if="l.reset">{{ new Date(l.reset*1000).toLocaleString() }} 重置</small>
              </div>
              <button @click="quota"><RefreshCw/>刷新额度</button>
            </section>
          </details>
          <FolderPicker :api="api" :root="root" :roots="roots" :recent="recent"
            :disabled="!!(current && !current.local) || busy || !!attachments.length || !online || !roots.length" @choose="root=$event"/>
        </div>
        <div :ref="el => feed = el as HTMLElement" class="feed">
          <div v-if="!current" class="intro">
            <small class="project-title"><Folder/>{{ projectName(root) }}</small>
            <h1>新建对话</h1>
            <div class="suggestions">
              <button v-for="prompt in ['介绍项目结构与启动方式','审查当前 Git 变更','运行测试并分析失败原因']" :key="prompt" @click="draft=prompt;editor?.focus()">{{ prompt }}</button>
            </div>
            <p>{{ online?'任务会在 Mac mini 上执行。关闭页面后，可以从历史对话继续。':'正在连接 Mac mini，连接恢复后即可发送。' }}</p>
          </div>
          <button v-if="current?.local && older" :disabled="busy" @click="readLocal">加载更早的对话</button>
          <small v-if="current?.local && busy"><NSpin :size="14"/>读取本机会话中</small>
          <article v-for="task in tasks" :key="task.id">
            <template v-for="row in task.rows" :key="row.seq">
              <div v-if="row.kind==='user'" class="question">
                <small>我 · {{ new Date(row.at || task.created_at).toLocaleString() }}</small>
                <p>{{ row.text }}</p>
                <button v-for="f in row.files" :key="f" @click="download(f)"><Paperclip/>{{ f.slice(37) }}</button>
                <div class="line"><small>{{ row.model }}</small>
                  <button :disabled="busy || current?.archived" @click="draft=row.text;editor?.focus()"><Pencil/>重新编辑</button>
                </div>
              </div>
              <div v-if="row.kind==='delta'" class="answer">
                <Markdown :text="row.text"/>
                <button title="复制回复" @click="copy(row.text,row.seq)"><Check v-if="copied===row.seq"/><Copy v-else/></button>
              </div>
              <details v-if="row.kind==='tool'" class="tool">
                <summary>{{ ['inProgress','started'].includes(row.status || '')?'执行中':row.status==='failed'?'失败':'已执行' }} · {{ row.text.slice(0,75) }} {{ row.duration!=null?row.duration+' ms':'' }}</summary>
                <pre>{{ row.text }}</pre>
              </details>
              <details v-if="row.kind==='diff'"><summary>{{ diffSummary(row.text) }}</summary><pre><span v-for="(line,i) in row.text.split('\n')" :key="i" :class="{added:line.startsWith('+'),removed:line.startsWith('-')}">{{ line+'\n' }}</span></pre></details>
              <div v-if="row.kind==='approval' && !task.done" class="approval">
                <strong>请求额外权限 · {{ Math.max(0,row.expires!-Math.floor(now/1000)) }} 秒后拒绝</strong>
                <p>{{ row.reason }} {{ row.cwd }}</p><pre>{{ row.text }}</pre>
                <button class="primary" @click="command('approvals/'+row.approval,{allow:true})">允许一次</button>
                <button @click="command('approvals/'+row.approval,{allow:false})">拒绝</button>
              </div>
              <small v-if="row.kind==='decision'">{{ row.text }}</small>
              <div v-if="row.kind==='end' && row.state!=='completed'" class="line">
                {{ row.text || '任务已停止' }}
                <button @click="draft=task.rows[0]?.text || '';attachments=task.rows[0]?.files || []"><RotateCcw/>重新编辑</button>
              </div>
            </template>
            <small v-if="!task.done"><NSpin :size="14"/> {{ task.state==='running'?'执行中':'恢复对话中' }}</small>
          </article>
        </div>
        <footer>
          <div v-if="error" role="alert" class="line">{{ error }}<button @click="error=''"><X/></button></div>
          <small v-if="current?.local && !current.archived" class="notice">{{ root?'':'原目录不可用，请先在上方选择工作目录。' }}发送后在网页新建分支，带入最近 20 轮、最多 4.8 万字的对话文本。原会话保持不变。</small>
          <div v-if="current?.archived" class="line">此会话已归档<button @click="edit(current,true)">恢复会话</button></div>
          <form v-else class="composer" @dragover.prevent @drop.prevent="addFiles($event.dataTransfer?.files)" @submit.prevent="send">
            <button class="attachment" v-for="(name,i) in attachments" :key="name" type="button" @click="attachments.splice(i,1)">{{ name.slice(37) }}<X/></button>
            <div v-if="kind" class="palette">
              <div class="line"><strong>{{ kind==='@'?'文件与目录':kind==='$'?'技能':kind==='/'?'快捷命令':'工具与 MCP' }}</strong>
                <button type="button" aria-label="关闭菜单" @click="close"><X/></button>
              </div>
              <input v-if="kind==='tools'" v-model="toolFilter" placeholder="搜索服务或工具" aria-label="搜索服务或工具" @keydown.enter.prevent @keydown.esc="close"/>
              <button v-for="(row,i) in choices" :key="i" type="button" :disabled="row.server"
                :class="{chosen:i===index}" @mousedown.prevent @click="pick(row)">
                <b>{{ row.name }}</b><span>{{ row.detail }}</span>
              </button>
              <small v-if="hint || !choices.length">{{ hint || '没有匹配项' }}</small>
            </div>
            <textarea :ref="el => editor = el as HTMLTextAreaElement" v-model="draft" @paste="addFiles($event.clipboardData?.files)" @input="detect" @click="detect" maxlength="64000" :disabled="busy" placeholder="输入任务，@ 引用文件，$ 选择技能，/ 查看命令" rows="3" @keydown="enter"></textarea>
            <div class="actions">
              <button type="button" aria-label="快捷命令" :disabled="busy" @click="menu('/')">/</button>
              <button type="button" aria-label="引用文件" :disabled="busy" @click="menu('@')">@</button>
              <button type="button" aria-label="选择技能" :disabled="busy" @click="menu('$')">$ 技能</button>
              <button type="button" :disabled="busy" @click="menu('tools')">工具</button>
              <input ref="file" type="file" hidden @change="upload"/>
              <button type="button" :disabled="busy || !online || !root || attachments.length>=10" @click="file?.click()"><Paperclip/>附件</button>
              <button type="button" :disabled="!online || !root" @click="download()"><Download/>下载</button>
              <button v-if="running" type="button" class="primary" @click="command('tasks/'+running.id+'/stop')"><Square/>停止</button>
              <button v-else class="primary" :disabled="busy || !online || !root || !draft.trim() || !effort"><ArrowUp/>发送</button>
            </div>
          </form>
        </footer>
      </section>
      <Inspector v-if="inspector && root" :root="root" :api="api" :last="lastDiff" @close="inspector=false" @insert="insert"/>
    </main>
  </NConfigProvider>
</template>
