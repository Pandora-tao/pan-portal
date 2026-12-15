<script setup lang="ts">
import { computed, ref, watch, onMounted, onUnmounted, nextTick } from 'vue'
import { NConfigProvider, NSpin, darkTheme } from 'naive-ui'
import { ChevronDown, ChevronRight, Terminal, ArrowUp, Square, PanelLeft, Plus, Pencil, Archive, ArchiveRestore,
  Moon, Sun, Paperclip, Download, Copy, Check, ArrowLeft, X, ShieldCheck, LogOut, RefreshCw, Folder, Search, RotateCcw } from 'lucide-vue-next'
import { depths, usePalette } from './palette'
import FolderPicker from './FolderPicker.vue'
import Markdown from './Markdown.vue'
import { useWorkspace } from './workspace'

const {api,loadLocal,projects,recent,loadingHistory,readLocal,older,phase,error,password,signingIn,login,logout,current,models,model,selected,effort,roots,root,online,drawer,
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
  reset()
  if(path) root.value=path
  collapsed.value.delete(root.value)
  void nextTick(()=>editor.value?.focus())
}
function shortcut(e:KeyboardEvent) {
  if(phase.value!=='ready' || e.isComposing || document.querySelector('dialog[open]')) return
  if(e.key==='Escape') drawer.value=false
  if(!e.metaKey && !e.ctrlKey) return
  if(e.key.toLowerCase()==='k') {
    e.preventDefault()
    drawer.value=matchMedia('(max-width:800px)').matches
    void nextTick(()=>finder.value?.focus())
  }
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
      <button v-if="phase==='ready'" aria-label="会话列表" class="mobile" @click="drawer=!drawer"><PanelLeft/></button>
      <a href="/" class="brand"><Terminal/>Pan Codex</a>
      <span v-if="phase==='ready'" class="status" :class="{online}">Mac mini {{ online?'在线':'离线' }}</span>
      <button :title="dark?'浅色模式':'深色模式'" @click="dark=!dark"><Sun v-if="dark"/><Moon v-else/></button>
    </header>
    <main v-if="phase!=='ready'" class="gate">
      <form @submit.prevent="login">
        <ShieldCheck class="mark"/>
        <h1>{{ phase==='denied'?'工作台暂不可用':phase==='loading'?'正在检查工作台凭证':'解锁工作台' }}</h1>
        <template v-if="phase==='locked'">
          <label for="password">Pan Codex 工作台密码</label>
          <input id="password" v-model="password" type="password" maxlength="128" autocomplete="current-password" required autofocus placeholder="请输入工作台密码"/>
          <button class="primary" :disabled="signingIn || !password">{{ signingIn?'正在验证':'进入工作台' }} <ArrowUp/></button>
          <small>此浏览器最多记住 30 天。退出工作台可清除登录状态。</small>
        </template>
        <button v-if="phase==='loading' && error">重试</button>
        <p v-if="error" role="alert">{{ error }}</p>
        <a href="/"><ArrowLeft/>返回门户</a>
      </form>
    </main>
    <main v-else class="workspace">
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
                <button :disabled="busy" :title="s.title" @click="open(s)"><span>{{ s.title }}</span><b>{{ day(s.updated_at) }}</b></button>
                <button v-if="!s.local" title="重命名" @click="edit(s)"><Pencil/></button>
                <button v-if="!s.local" :title="archived?'恢复':'归档'" :disabled="busy" @click="edit(s,true)"><ArchiveRestore v-if="archived"/><Archive v-else/></button>
              </div>
              <button v-if="!search && g.items.length>5" class="more" @click="toggle(expanded,g.path)">{{ expanded.has(g.path)?'收起':'显示更多' }}</button>
            </template>
          </section>
          <small v-if="!filtered.length && !loadingHistory">{{ search?'没有匹配的对话':archived?'暂无归档':'暂无历史对话' }}</small>
        </nav>
        <button @click="logout"><LogOut/>退出工作台</button>
        <button @click="archived=!archived;search=''"><Archive/>{{ archived?'返回项目':'已归档' }}</button>
        <a href="/"><ArrowLeft/>返回门户</a>
      </aside>
      <section class="desk">
        <div class="settings">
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
            <Terminal class="mark"/>
            <h1>今天要开发什么？</h1>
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
          <small v-if="current?.local" class="notice">{{ root?'':'原目录不可用，请先在上方选择工作目录。' }}发送后在网页新建分支，带入最近 20 轮、最多 4.8 万字的对话文本。原会话保持不变。</small>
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
    </main>
  </NConfigProvider>
</template>
