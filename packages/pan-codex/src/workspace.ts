import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'

interface Page<T> {items:T[]; cursor:string|null}
interface Session { local?:boolean; selectable?:boolean; id:string; title:string; root:string; archived:boolean; updated_at:string }
interface Model { id:string; name:string; effort:string; efforts:string[] }
interface Row {
  at?:string; kind:string; text:string; seq:number; item?:string; duration?:number; status?:string
  approval?:string; expires?:number; reason?:string; cwd?:string; state?:string; files?:string[]; model?:string
}
interface Task { id:string; created_at:string; state:string; rows:Row[]; after:number; done:boolean }

const pause = (ms:number) => new Promise(resolve => setTimeout(resolve,ms))
const tokenKey = 'pan.codex.session'
const headers = { Accept:'application/json', 'X-Pan-Codex':'1', 'Content-Type':'application/json' }

export function useWorkspace() {
  const phase = ref<'loading'|'locked'|'denied'|'ready'>('loading')
  const error = ref('')
  const password = ref('')
  const signingIn = ref(false)
  let token = ''
  try { token = localStorage.getItem(tokenKey) || '' } catch { /* 本次页面仍可登录 */ }
  const sessions = ref<Session[]>([])
  const current = ref<Session>()
  const models = ref<Model[]>([])
  const model = ref('')
  const selected = computed(() => models.value.find(m => m.id===model.value))
  const effort = ref('')
  watch(selected, item => {
    if (!item) return
    localStorage.codexModel = item.id
    const saved = localStorage.getItem('codexDepth.'+item.id)
    effort.value = saved && item.efforts.includes(saved) ? saved : item.effort
  })
  watch(effort, value => {
    if (selected.value?.efforts.includes(value)) localStorage.setItem('codexDepth.'+model.value,value)
  })
  const roots = ref<string[]>([])
  const root = ref('')
  const online = ref(false)
  const drawer = ref(false)
  const archived = ref(false)
  const search = ref('')
  const localSessions = ref<Session[]>([])

  const loadingHistory = ref(false)
  const older = ref<string|null>(null)
  let loadedAt = 0
  const pins=ref(new Set((localStorage.getItem('codexPins')||'').split(',').filter(Boolean)))
  function pin(id:string) {
    if(pins.value.has(id)) pins.value.delete(id)
    else pins.value.add(id)
    localStorage.setItem('codexPins',[...pins.value].join(','))
  }
  const filtered = computed(() => [...sessions.value, ...localSessions.value]
    .sort((a,b) => Number(pins.value.has(b.id))-Number(pins.value.has(a.id)) || Date.parse(b.updated_at)-Date.parse(a.updated_at))
    .filter(s => s.archived===archived.value &&
    (s.title+' '+s.root).toLowerCase().includes(search.value.trim().toLowerCase())))
  const projects = computed(()=>{
    const groups=new Map<string,Session[]>()
    for(const session of filtered.value) {
      const path=session.root || ''
      if(!groups.has(path)) groups.set(path,[])
      groups.get(path)!.push(session)
    }
    return [...groups].map(([path,items])=>({path,items,selectable:items.some(s=>s.local?s.selectable:!!path)}))
  })
  const recent=computed(()=>[...new Set([...sessions.value,...localSessions.value]
    .filter(s=>s.root && !s.archived && (!s.local || s.selectable))
    .sort((a,b)=>Date.parse(b.updated_at)-Date.parse(a.updated_at)).map(s=>s.root))])
  const drafts=new Map<string,string>()
  const draftKey=()=>current.value?.id || 'new:'+root.value
  const tasks = ref<Task[]>([])
  const running = computed(() => tasks.value.find(t => t.state==='running'))
  const draft = ref('')
  const attachments = ref<string[]>([])
  const busy = ref(false)
  const feed = ref<HTMLElement>()
  const now = ref(Date.now())
  let abort = new AbortController()
  let timer = 0
  let polling = false

  function reset() {
    if (current.value) {
      if (draft.value) drafts.set(draftKey(),draft.value)
      else drafts.delete(draftKey())
    }
    root.value=roots.value[0] || ''
    archived.value=false
    search.value=''
    abort.abort()
    abort = new AbortController()
    older.value = null
    current.value = undefined
    tasks.value = []
    draft.value = ''
    attachments.value = []
    drawer.value = false
  }

  function remember(value:string) {
    token = value
    try {
      if (value) localStorage.setItem(tokenKey,value)
      else localStorage.removeItem(tokenKey)
    } catch { /* 浏览器禁用本地存储时，仅在当前页面保留令牌 */ }
  }

  function lock() {
    reset()
    drafts.clear()
    models.value=[]
    online.value=false
    roots.value=[]
    root.value=''
    sessions.value = []
    localSessions.value = []
    loadedAt = 0
    generation++
    loadingHistory.value=false
    password.value = ''
    search.value = ''
    phase.value = 'locked'
  }

  function onStorage(event:StorageEvent) {
    if (event.key!==tokenKey && event.key!==null) return
    token = event.newValue || ''
    lock()
    if (token) void login()
  }

  async function request(path:string, data?:unknown, method=data?'POST':'GET', extra:Record<string,string>={}, signal?:AbortSignal) {
    const sent = token
    const response = await fetch('/api/codex/'+path, {
      method, credentials:'omit', headers:{...headers,...extra,...(sent ? {'X-Pan-Codex-Token':sent} : {})}, body:JSON.stringify(data), signal, cache:'no-store',
    })
    if (sent!==token) throw new Error('登录状态已更新')
    if (response.status===401 || (response.status===403 && path!=='auth/verify')) {
      remember('')
      lock()
      if (path==='auth/session') phase.value = 'denied'
    }
    if (!response.ok) {
      const result = await response.json().catch(()=>({}))
      throw Error(result.message || '暂时无法连接，请稍后重试')
    }
    return response
  }

  async function api<T>(path:string, data?:unknown, method?:string):Promise<T> {
    const response = await request(path,data,method)
    const value = await response.text()
    return value && JSON.parse(value)
  }

  function report(e:unknown) { error.value = e instanceof Error ? e.message : '连接中断' }
  async function act(fn:()=>Promise<void>) {
    error.value = ''
    try { await fn() } catch (e) { report(e) }
  }

  async function refresh() {
    sessions.value = await api<Session[]>('sessions')
  }

  let generation=0
  watch(archived,()=>{void loadLocal()})
  async function loadLocal() {
    if (!online.value || phase.value!=='ready') return
    const pageArchive=archived.value
    const n=++generation
    loadingHistory.value = true
    try {
      const found = new Map<string,Session>()
      let cursor = ''
      do {
        const page:Page<Session> = await api('local?cursor='+encodeURIComponent(cursor)+(pageArchive?'&archived=true':''))
        if (phase.value!=='ready' || n!==generation) return
        for (const s of page.items) found.set(s.id,{...s,archived:pageArchive})
        if (cursor===page.cursor) break
        cursor=page.cursor || ''
      } while (cursor)
      localSessions.value = [...localSessions.value.filter(s=>s.archived!==pageArchive && !found.has(s.id)),...found.values()]
      loadedAt=Date.now()
    } catch { if (phase.value==='ready') error.value='本机会话暂时无法加载，请稍后刷新' }
    finally { if(n===generation) loadingHistory.value=false }
  }

  async function readLocal() {
    const s=current.value
    if (!s?.local || busy.value) return
    const signal=abort.signal
    busy.value=true
    try {
      const page=await api<Page<Row>>('local/'+s.id+'?cursor='+encodeURIComponent(older.value || '')+(s.archived?'&archived=true':''))
      if (signal.aborted) return
      const box=feed.value
      const height=box?.scrollHeight || 0
      const prepend=!!older.value
      tasks.value.unshift({id:s.id+(older.value || ''),created_at:s.updated_at,state:'completed',
        rows:page.items.map((r,i)=>({...r,seq:-(tasks.value.length*100000+i+1)})),after:0,done:true})
      older.value=page.cursor
      await nextTick()
      if (box) box.scrollTop=prepend ? box.scrollHeight-height : box.scrollHeight
    } catch(e) { report(e) }
    finally { busy.value=false }
  }

  function append(task:Task, row:Row) {
    if (row.seq && row.seq<=task.after) return
    task.after = row.seq || task.after
    const last = task.rows.at(-1)
    if (row.kind==='delta' && last?.kind==='delta') last.text+=row.text
    else if (row.kind==='end') {
      task.state = row.state!
      task.done = true
      task.rows.push(row)
    } else if (row.kind==='decision' || row.kind==='tool' || row.kind==='diff') {
      const old = task.rows.find(r => row.kind==='decision' ? r.approval===row.approval :
        r.kind===row.kind && r.item===row.item)
      if (old) Object.assign(old,row)
      else task.rows.push(row)
    } else task.rows.push(row)
  }

  async function stream(task:Task, signal:AbortSignal) {
    while (!signal.aborted && !task.done) {
      try {
        const response = await request('tasks/'+task.id+'/events',undefined,'GET',
          {'Last-Event-ID':String(task.after),Accept:'text/event-stream, application/json'},signal)
        const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader()
        let pending = ''
        while (!signal.aborted) {
          const {done,value} = await reader.read()
          if (done) break
          pending+=value
          const lines = pending.split('\n')
          pending = lines.pop()!
          const box = feed.value
          const follow = box && box.scrollHeight-box.scrollTop-box.clientHeight<120
          for (const line of lines) if (line.startsWith('data: ')) append(task,JSON.parse(line.slice(6)))
          if (follow) await nextTick(()=>box.scrollTop=box.scrollHeight)
        }
        if (!task.done) await pause(350)
      } catch {
        if (signal.aborted) return
        online.value = false
        await pause(3500)
      }
    }
  }

  async function sync() {
    const session = current.value
    const signal = abort.signal
    if (!session || session.local) return
    const list = await api<Task[]>('sessions/'+session.id+'/messages')
    if (signal.aborted) return
    for (const t of list) {
      if (tasks.value.some(item=>item.id===t.id)) continue
      tasks.value.push({...t,after:0,rows:[],done:false})
      void stream(tasks.value.at(-1)!,signal)
    }
  }

  async function open(s:Session) {
    const query=search.value
    reset()
    search.value=query
    current.value = s
    archived.value=s.archived
    draft.value=drafts.get(draftKey()) || ''
    if (s.local) {
      root.value = s.selectable ? s.root : ''
      await readLocal()
    } else {
      root.value = s.root
      await act(sync)
    }
  }

  async function check() {
    if (polling || phase.value!=='ready') return
    polling = true
    try {
      online.value = (await api<{online:boolean}>('status')).online
      if (online.value && !models.value.length) {
        roots.value = await api<string[]>('workspaces')
        if(!current.value) root.value ||= roots.value[0] || ''
        models.value = await api<Model[]>('models')
        model.value = models.value.find(m=>m.id===localStorage.codexModel)?.id || models.value[0]?.id || ''
      }
      await refresh()
      if (online.value && !loadingHistory.value && Date.now()-loadedAt>60000) void loadLocal()
      await sync()
    } catch(e) { online.value=false; report(e) }
    finally { polling=false }
  }

  async function login() {
    if (signingIn.value) return
    signingIn.value = true
    await act(async()=>{
      if (password.value) {
        const input = password.value
        password.value = ''
        const result = await api<{token:string}>('auth/verify',{password:input})
        remember(result.token)
      }
      const result = await api<{verified:boolean}>('auth/session')
      if (!result.verified) {
        remember('')
        lock()
        return
      }
      phase.value = 'ready'
      await check()
    })
    signingIn.value = false
  }

  async function logout() {
    error.value = ''
    const revoke = api('auth/logout',{})
    lock()
    try { await revoke }
    catch { error.value = '已退出本机，未能确认服务器撤销状态' }
    finally { remember('') }
  }

  async function remove(s:Session) {
    if(busy.value || !s.archived || !confirm('永久删除「'+s.title+'」？'+(s.local?'Mac 上的原会话也会删除。':'网页任务和聊天记录将被删除。')+'此操作不可撤销。'))return
    busy.value=true
    await act(async()=>{
      await api((s.local?'local/':'sessions/')+s.id,undefined,'DELETE')
      if(current.value?.id===s.id){reset();archived.value=true}
      drafts.delete(s.id)
      if(pins.value.has(s.id))pin(s.id)
      localSessions.value=localSessions.value.filter(item=>item.id!==s.id)
      await refresh()
    })
    busy.value=false
  }

  async function fork() {
    const s=current.value
    if(!s || busy.value || running.value || !root.value || s.archived)return
    busy.value=true
    await act(async()=>{
      const {id}=await api<{id:string}>('sessions',{title:('分支 · '+s.title).slice(0,96),root:root.value,source:s.id})
      await refresh()
      const created=sessions.value.find(item=>item.id===id)
      if(created)await open(created)
    })
    busy.value=false
  }

  async function edit(s:Session,archive=false) {
    const title = archive ? s.title : prompt('会话名称',s.title)?.trim()
    if (!title || busy.value) return
    busy.value=true
    await act(async()=>{
      if(s.local) {
        await api('local/'+s.id,{action:archive?(s.archived?'restore':'archive'):'rename',title,archived:s.archived},'PATCH')
        localSessions.value=localSessions.value.map(item=>item.id===s.id?{...item,title,archived:archive?!s.archived:s.archived}:item)
      } else await api('sessions/'+s.id,{title,archived:archive?!s.archived:s.archived},'PATCH')
      if (current.value?.id===s.id) {
        if (archive) {reset();archived.value=s.archived}
        else current.value.title=title
      }
      if(s.local) await loadLocal()
      else await refresh()
    })
    busy.value=false
  }

  async function send() {
    if (!root.value || busy.value || running.value || !draft.value.trim() || !online.value || !model.value) return
    busy.value=true
    await act(async()=>{
      if (!current.value || current.value.local) {
        const source=current.value?.id
        const title=source ? ('续聊 · '+current.value!.title).slice(0,96) : draft.value.trim().slice(0,48)
        const {id} = await api<{id:string}>('sessions',{title,root:root.value,source})
        drafts.delete(draftKey())
        tasks.value=[]
        older.value=null

        search.value=''
        current.value={id,title,root:root.value,archived:false,updated_at:new Date().toISOString()}
        archived.value=false
      }
      const id=current.value.id
      const data={requestId:crypto.randomUUID(),text:draft.value,files:attachments.value,model:model.value,effort:effort.value}
      try {
        await api('sessions/'+id+'/messages',data)
        drafts.delete(draftKey())
        draft.value=''
        attachments.value=[]
      } finally {
        await sync()
        await refresh()
      }
    })
    busy.value=false
  }

  async function upload(event:Event) {
    const input=event.target as HTMLInputElement
    const file=input.files?.[0]
    input.value=''
    if (file) await attach(file)
  }

  async function attach(file:File) {
    if (!root.value || busy.value || !online.value || attachments.value.length>=10) return
    busy.value=true
    await act(async()=>{
      if (file.size>8388608) throw Error('单个附件最大 8 MB')
      const data = await new Promise<string>((resolve,reject)=>{
        const reader=new FileReader()
        reader.onload=()=>resolve(String(reader.result).split(',')[1]!)
        reader.onerror=reject
        reader.readAsDataURL(file)
      })
      const {name}=await api<{name:string}>('files/upload',{name:file.name,data,root:root.value})
      attachments.value.push(name)
    })
    busy.value=false
  }

  function download(name=prompt('输入工作目录内的相对文件路径') || '') {
    if (!name) return
    void act(async()=>{
      const {data}=await api<{data:string}>('files/download',{name,root:root.value})
      const link=document.createElement('a')
      link.href=URL.createObjectURL(new Blob([Uint8Array.from(atob(data),c=>c.charCodeAt(0))],{type:'application/octet-stream'}))
      link.download=name.split('/').pop()!
      link.click()
      setTimeout(()=>URL.revokeObjectURL(link.href),10000)
    })
  }

  const command=(path:string,data={})=>act(async()=>{await api(path,data)})
  onMounted(()=>{
    window.addEventListener('storage',onStorage)
    void login()
    timer=window.setInterval(()=>{
      now.value=Date.now()
      if (Math.floor(now.value/1000)%10===0 && !document.hidden) void check()
    },1000)
    document.addEventListener('visibilitychange',check)
  })
  onUnmounted(()=>{window.removeEventListener('storage',onStorage);abort.abort();clearInterval(timer);document.removeEventListener('visibilitychange',check)})
  return {api,pins,pin,remove,fork,loadLocal,projects,recent,loadingHistory,readLocal,older,phase,error,password,signingIn,login,logout,sessions,current,models,model,selected,effort,roots,root,online,drawer,
    archived,search,filtered,tasks,running,draft,attachments,busy,feed,now,reset,open,edit,send,upload,attach,download,command}
}
