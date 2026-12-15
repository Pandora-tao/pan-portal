import { computed, nextTick, onUnmounted, ref, watch, type Ref } from 'vue'

type Read = <T>(path:string)=>Promise<T>
interface Choice { name:string; detail:string; server?:boolean }
interface Limit { name:string; window:number|null; remaining:number; reset:number|null }
const commands = [
  {name:'/review',detail:'查看 Git 差异和文件'},
  {name:'/new',detail:'开始新对话，清空草稿'},
  {name:'/skills',detail:'选择技能'},
  {name:'/files',detail:'引用文件或目录'},
  {name:'/tools',detail:'选择工具或查看 MCP'},
  {name:'/status',detail:'刷新剩余额度'},
  {name:'/model',detail:'选择模型'},
  {name:'/effort',detail:'选择思考深度'},
]
const builtins = ['执行终端命令','读取文件','编辑文件','搜索代码'].map(name=>({name,detail:'内置工具 · 插入调用要求'}))
export const depths:Record<string,string> = {
  none:'关闭',minimal:'极低',low:'低',medium:'中',high:'高',xhigh:'极高',max:'最高'
}
export function usePalette(api:Read, root:Ref<string>, draft:Ref<string>, reset:()=>void,
                           active:Ref<boolean>, running:Ref<boolean>) {
  const input = ref<HTMLTextAreaElement>()
  const kind = ref('')
  const query = ref('')
  const toolFilter = ref('')
  const rows = ref<Choice[]>([])
  const index = ref(0)
  const hint = ref('')
  const limits = ref<Limit[]>([])
  const quotaState = ref('查询额度')
  const choices = computed(()=>rows.value.filter(row=>kind.value==='@' ||
    (row.name+' '+row.detail).toLowerCase().includes((kind.value==='tools'?toolFilter.value:query.value).toLowerCase())))
  let start=0, end=0, version=0, quotaVersion=0, timer=0
  const url = (path:string)=>path+'?root='+encodeURIComponent(root.value)
  async function quota() {
    const n=++quotaVersion
    limits.value=[]
    if (!active.value || !root.value) return
    quotaState.value='查询中…'
    try {
      const data=await api<Limit[]>(url('quota'))
      if (n===quotaVersion) limits.value=data
    } catch { /* 额度接口独立于聊天 */ }
    if (n===quotaVersion) quotaState.value='额度暂不可用 · 重试'
  }
  watch([active,root],()=>{ close(); void quota() },{immediate:true})
  watch(running,(now,was)=>{if (was && !now) void quota()})
  watch(draft,value=>{if (!value) close()})
  function close() {
    version++
    clearTimeout(timer)
    kind.value=''
    toolFilter.value=''
    rows.value=[]
  }
  onUnmounted(close)
  function show(key:string, term:string, from:number, to:number) {
    start=from
    end=to
    if (key===kind.value && (key!=='@' || term===query.value)) {
      query.value=term
      index.value=0
      return
    }
    close()
    const n=version
    kind.value=key
    query.value=term
    index.value=0
    hint.value=''
    if (key==='/') { rows.value=commands; return }
    if (key==='tools') rows.value=builtins
    hint.value='正在读取…'
    timer=window.setTimeout(async()=>{
      try {
        const path=key==='@'?'paths':key==='$'?'skills':'mcp'
        const data=await api<Choice[]>(url(path)+'&q='+encodeURIComponent(term.slice(0,256)))
        if (n!==version) return
        rows.value=key==='tools'?[...builtins,...data]:data
        hint.value=key==='tools'&&!data.length?'当前引擎没有 MCP 服务':''
      } catch {
        if (n===version) hint.value='读取失败，请重新打开'
      }
    },key==='@'?160:0)
  }
  function detect() {
    const el=input.value
    if (!el) return
    const pos=el.selectionStart
    const m=el.value.slice(0,pos).match(/(?:^|\s)([$@/])([^\s]*)$/)
    if (!m || !m[1]) return close()
    const term=m[2]||''
    show(m[1],term,pos-term.length-1,pos)
  }
  function menu(key:string) {
    const el=input.value
    if (!el) return
    if (kind.value===key) return close()
    el.focus()
    show(key,'',el.selectionStart,el.selectionEnd)
  }
  function pick(row:Choice) {
    if (row.server) return
    const key=kind.value
    const before=draft.value.slice(0,start)
    const after=draft.value.slice(end)
    close()
    if (key==='/') {
      draft.value=before+after
      const target:Record<string,string>={'/skills':'$','/files':'@','/tools':'tools'}
      const next=target[row.name]
      if (next) void nextTick(()=>show(next,'',start,start))
      else if (row.name==='/status') void quota()
      else if(row.name==='/review') document.getElementById('review')?.click()
      else if (row.name==='/new') {
        if ((!draft.value && !document.querySelector('.composer .attachment')) || confirm('清空当前草稿并新建对话？')) reset()
      } else document.getElementById(row.name.slice(1))?.focus()
      return
    }
    const token=key==='@'?'@'+JSON.stringify(row.name):key==='$'?'$'+row.name:'请使用工具「'+row.name+'」'
    const prefix=before+(/\S$/.test(before)?' ':'')+token+' '
    draft.value=prefix+after
    void nextTick(()=>{
      input.value?.focus()
      input.value?.setSelectionRange(prefix.length,prefix.length)
    })
  }
  function keys(e:KeyboardEvent) {
    if (!kind.value || e.isComposing) return
    if (e.key==='Escape') { e.preventDefault(); close(); return }
    if (e.key==='Enter' && !e.shiftKey && !choices.value.length && hint.value==='正在读取…') {
      e.preventDefault()
      return
    }
    const list=choices.value
    if (e.key==='Enter' && !e.shiftKey && list[index.value] && !list[index.value]?.server) {
      e.preventDefault()
      pick(list[index.value]!)
    } else if (list.length && ['ArrowDown','ArrowUp'].includes(e.key)) {
      e.preventDefault()
      index.value=(index.value+(e.key==='ArrowDown'?1:-1)+list.length)%list.length
      void nextTick(()=>document.querySelector('.palette .chosen')?.scrollIntoView({block:'nearest'}))
    }
  }
  return {toolFilter,input,kind,choices,index,hint,limits,quotaState,quota,menu,detect,keys,pick,close}
}
