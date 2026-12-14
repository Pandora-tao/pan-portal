<script setup lang="ts">
import { ref, watch } from 'vue'
import { NConfigProvider, NSpin, darkTheme } from 'naive-ui'
import { Terminal, ArrowUp, Square, PanelLeft, Plus, Pencil, Archive, ArchiveRestore,
  Moon, Sun, Paperclip, Download, Copy, Check, ArrowLeft, X, ShieldCheck, LogOut, RefreshCw, Folder, Search, RotateCcw } from 'lucide-vue-next'
import Markdown from './Markdown.vue'
import { useWorkspace } from './workspace'

const {loadLocal,localOnly,loadingHistory,readLocal,older,phase,error,password,signingIn,login,logout,current,models,model,selected,effort,roots,root,online,drawer,
  archived,search,filtered,tasks,running,draft,attachments,busy,feed,now,reset,open,edit,send,upload,download,command} = useWorkspace()
const dark = ref(localStorage.codexTheme ? localStorage.codexTheme==='dark' : matchMedia('(prefers-color-scheme: dark)').matches)
watch(dark,v=>localStorage.codexTheme=v?'dark':'light')
const copied = ref(0)
const file = ref<HTMLInputElement>()
async function copy(value:string, seq:number) {
  await navigator.clipboard.writeText(value)
  copied.value=seq
  setTimeout(()=>copied.value=0,1600)
}
function day(value:string) {
  const date=new Date(value)
  const today=new Date(now.value)
  if (date.toDateString()===today.toDateString()) return '今天'
  today.setDate(today.getDate()-1)
  return date.toDateString()===today.toDateString()?'昨天':date.toLocaleDateString()
}
function enter(e:KeyboardEvent) {
  if (!e.shiftKey && !e.isComposing && matchMedia('(pointer:fine)').matches) {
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
        <h1>{{ phase==='denied'?'此账号无访问权限':phase==='loading'?'正在检查登录状态':'验证身份' }}</h1>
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
        <button class="primary" :disabled="busy" @click="reset"><Plus/>新建对话</button>
        <label class="search"><Search/><input v-model="search" placeholder="搜索会话"/></label>
        <div v-if="!archived" class="line sources">
          <button :class="{chosen:!localOnly}" @click="localOnly=false">全部</button>
          <button :class="{chosen:localOnly}" @click="localOnly=true">Mac 本机</button>
          <button title="刷新本机会话" :disabled="loadingHistory" @click="loadLocal"><RefreshCw/></button>
        </div>
        <nav>
          <template v-for="(s,i) in filtered" :key="s.id">
            <small v-if="i===0 || day(filtered[i-1]!.updated_at)!==day(s.updated_at)">{{ day(s.updated_at) }}</small>
            <div class="session" :class="{active:current?.id===s.id}">
              <button :disabled="busy" :title="s.title" @click="open(s)"><span>{{ s.title }}</span><b v-if="s.local">Mac</b></button>
              <button v-if="!s.local" title="重命名" @click="edit(s)"><Pencil/></button>
              <button v-if="!s.local" :title="archived?'恢复':'归档'" :disabled="busy" @click="edit(s,true)"><ArchiveRestore v-if="archived"/><Archive v-else/></button>
            </div>
          </template>
          <small v-if="!filtered.length && !loadingHistory">{{ search?'没有匹配的对话':archived?'暂无归档':'暂无历史对话' }}</small>
        </nav>
        <button @click="logout"><LogOut/>退出工作台</button>
        <button @click="archived=!archived;localOnly=false"><Archive/>{{ archived?'返回全部对话':'已归档' }}</button>
        <a href="/"><ArrowLeft/>返回门户</a>
      </aside>
      <section class="desk">
        <div class="settings">
          <select v-model="model" aria-label="模型" :disabled="busy || !!running">
            <option v-for="m in models" :key="m.id" :value="m.id">{{ m.name }}</option>
          </select>
          <select v-model="effort" aria-label="推理强度" :disabled="busy || !!running">
            <option v-for="level in selected?.efforts" :key="level" :value="level">{{ level }}</option>
          </select>
          <label :title="root"><Folder/><select v-model="root" aria-label="工作目录" :disabled="!!current || busy || !!attachments.length">
            <option v-for="path in roots" :key="path">{{ path }}</option>
          </select></label>
        </div>
        <div :ref="el => feed = el as HTMLElement" class="feed">
          <div v-if="!current" class="intro">
            <Terminal class="mark"/>
            <h1>新建对话</h1>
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
                <small>{{ row.model }}</small>
              </div>
              <div v-if="row.kind==='delta'" class="answer">
                <Markdown :text="row.text"/>
                <button title="复制回复" @click="copy(row.text,row.seq)"><Check v-if="copied===row.seq"/><Copy v-else/></button>
              </div>
              <details v-if="row.kind==='tool'" class="tool">
                <summary>{{ row.status==='inProgress'?'执行中':row.status==='failed'?'失败':'已执行' }} · {{ row.text.slice(0,75) }} {{ row.duration!=null?row.duration+' ms':'' }}</summary>
                <pre>{{ row.text }}</pre>
              </details>
              <details v-if="row.kind==='diff'"><summary>Git Diff</summary><pre>{{ row.text }}</pre></details>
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
          <small v-if="current?.local" class="notice">本机历史 · 发送后在网页新建分支，带入最近 20 轮、最多 4.8 万字的对话文本。原会话保持不变。</small>
          <div v-if="current?.archived" class="line">此会话已归档<button @click="edit(current,true)">恢复会话</button></div>
          <form v-else class="composer" @submit.prevent="send">
            <button v-for="(name,i) in attachments" :key="name" type="button" @click="attachments.splice(i,1)">{{ name.slice(37) }}<X/></button>
            <textarea v-model="draft" maxlength="64000" :disabled="busy" placeholder="输入任务或问题…" rows="3" @keydown.enter="enter"></textarea>
            <div class="actions">
              <input ref="file" type="file" hidden @change="upload"/>
              <button type="button" :disabled="busy || !online || attachments.length>=10" @click="file?.click()"><Paperclip/>附件</button>
              <button type="button" :disabled="!online" @click="download()"><Download/>下载</button>
              <button v-if="running" type="button" class="primary" @click="command('tasks/'+running.id+'/stop')"><Square/>停止</button>
              <button v-else class="primary" :disabled="busy || !online || !draft.trim() || !effort"><ArrowUp/>发送</button>
            </div>
          </form>
        </footer>
      </section>
    </main>
  </NConfigProvider>
</template>
