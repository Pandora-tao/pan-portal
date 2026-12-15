<script setup lang="ts">
import {computed,ref,watch,onUnmounted} from 'vue'
import {X,RefreshCw,GitBranch,ArrowLeft,FileCode2} from 'lucide-vue-next'
interface Diff {branch:string;diff:string;repositories:string[];truncated?:boolean;untracked?:string[]}
interface Choice {name:string;detail:string}
const props=defineProps<{root:string;api:<T>(url:string)=>Promise<T>;last:string}>()
const emit=defineEmits<{close:[];insert:[text:string]}>()
const mode=ref('working')
const repo=ref('')
const query=ref('')
const path=ref('')
const text=ref('')
const info=ref<Diff>()
const choices=ref<Choice[]>([])
const hint=ref('')
const truncated=ref(false)
const scope=computed(()=>repo.value?props.root+'/'+repo.value:props.root)
const modes=[['working','未暂存'],['staged','已暂存'],['last','最近提交'],['turn','本轮变更'],['files','文件']]
let version=0,timer=0
function url(op:string,q:string,root=scope.value) { return op+'?root='+encodeURIComponent(root)+'&q='+encodeURIComponent(q) }
async function load() {
  const n=++version
  info.value=undefined
  text.value=''
  choices.value=[]
  truncated.value=false
  hint.value='读取中…'
  try {
    if(mode.value==='files' && !path.value) {
      const list=await props.api<Choice[]>(url('paths',query.value,props.root))
      if(n!==version)return
      choices.value=list.filter(f=>f.detail==='文件')
      hint.value=choices.value.length?'':'请搜索文件名'
      return
    }
    if(mode.value==='files') {
      const data=await props.api<{text:string;truncated:boolean}>(url('preview',path.value,props.root))
      if(n!==version)return
      text.value=data.text
      truncated.value=data.truncated
    } else if(mode.value==='turn') text.value=props.last
    else {
      const data=await props.api<Diff>(url('review',mode.value))
      if(n!==version)return
      info.value=data
      text.value=data.diff
      truncated.value=!!data.truncated
      if(!data.branch){hint.value=data.repositories.length?'选择仓库':'当前目录没有 Git 仓库';return}
    }
    hint.value=text.value?'':mode.value==='files'?'空文件':'没有差异'
  } catch { if(n===version) hint.value='读取失败，请检查文件类型或 Git 仓库' }
}
watch(()=>props.root,()=>{repo.value='';path.value='';query.value=''})
watch([scope,mode,path,()=>props.last],()=>{clearTimeout(timer);void load()},{immediate:true})
watch(query,()=>{clearTimeout(timer);timer=window.setTimeout(load,200)})
onUnmounted(()=>{version++;clearTimeout(timer)})
const lines=computed(()=>{
  let file='',number=0,old=0
  return text.value.split('\n').slice(0,3000).map((line,i)=>{
    if(mode.value==='files')return {line,ref:path.value+':'+(i+1),label:String(i+1)}
    if(line.startsWith('diff --git '))file=''
    if(line.startsWith('+++ b/'))file=line.slice(6)
    const h=/^@@ -(\d+)(?:,\d+)? \+(\d+)/.exec(line)
    if(h){old=Number(h[1]);number=Number(h[2]);return {line,ref:'',label:''}}
    if(!file || !/^[ +\-]/.test(line) || line.startsWith('+++ b/'))return {line,ref:'',label:''}
    const removed=line.startsWith('-')
    const pos=removed?old:number
    if(!removed)number++
    if(!line.startsWith('+'))old++
    return {line,ref:(mode.value!=='turn'&&repo.value?repo.value+'/':'')+file+':'+pos+(removed?'（删除前）':''),label:String(pos)}
  })
})
</script>
<template>
  <section class="inspector">
    <div class="line"><strong>开发视图</strong><button title="刷新" @click="load"><RefreshCw/></button><button title="关闭" @click="emit('close')"><X/></button></div>
    <div class="tabs"><button v-for="[key,label] in modes" :key="key" :class="{chosen:key===mode}" @click="mode=key!">{{ label }}</button></div>
    <div v-if="mode==='files'">
      <button v-if="path" @click="path=''"><ArrowLeft/>{{ path }}</button>
      <input v-else v-model="query" maxlength="256" placeholder="搜索工作区文件"/>
    </div>
    <div v-else-if="info?.branch" class="line">
      <button :disabled="!repo" @click="repo=''"><GitBranch/>{{ repo }} {{ info.branch }}</button>
      <button @click="emit('insert','请只读审查 '+scope+' 的'+modes.find(m=>m[0]===mode)?.[1]+'变更，按严重程度列出问题、位置和验证建议。')">请求审查</button>
    </div>
    <div class="codeview">
      <small v-if="hint">{{ hint }}</small>
      <button v-for="name in info?.repositories" :key="name" @click="repo=name"><GitBranch/>{{ name }}</button>
      <button v-for="item in choices" :key="item.name" @click="path=item.name"><FileCode2/>{{ item.name }}</button>
      <button v-for="name in info?.untracked" :key="name" @click="path=(repo?repo+'/':'')+name;mode='files'">未跟踪 · {{ name }}</button>
      <template v-if="text">
        <small>点击行号引用到输入框</small>
        <button v-for="(l,i) in lines" :key="i" class="source" :disabled="!l.ref"
          :class="{added:mode!=='files' && l.line.startsWith('+'),removed:mode!=='files' && l.line.startsWith('-')}"
          @click="emit('insert',l.ref+' '+l.line.trim().slice(0,240))"><b>{{ l.label }}</b>{{ l.line }}</button>
        <small v-if="truncated || text.split('\n').length>3000">仅显示前段内容</small>
      </template>
    </div>
  </section>
</template>
