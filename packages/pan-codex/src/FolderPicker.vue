<script setup lang="ts">
import { computed, ref } from 'vue'
import { Folder, ChevronRight, ArrowLeft, X, Search } from 'lucide-vue-next'
const props=defineProps<{roots:string[], recent:string[], root:string, disabled:boolean,
  api:<T>(url:string)=>Promise<T>}>()
const emit=defineEmits<{choose:[path:string]}>()
const modal=ref<HTMLDialogElement>()
const path=ref('')
const parent=ref('')
const children=ref<string[]>([])
const term=ref('')
const hint=ref('')
let version=0
const entries=computed(()=> (path.value ? children.value : [...new Set([...props.roots,...props.recent])])
  .filter(name=>name.toLowerCase().includes(term.value.trim().toLowerCase())))
async function browse(next:string) {
  const n=++version
  path.value=next
  term.value=''
  children.value=[]
  parent.value=''
  hint.value=''
  if (!next) return
  hint.value='读取中…'
  try {
    const page=await props.api<{parent:string,children:string[]}>('folders?root='+encodeURIComponent(next))
    if(n!==version) return
    parent.value=page.parent
    children.value=page.children
    hint.value=''
  } catch { if(n===version) hint.value='无法打开此目录，请返回重选' }
}
function choose() {
  if (!path.value || hint.value || props.disabled) return
  emit('choose',path.value)
  modal.value?.close()
}
</script>
<template>
  <button class="location" :disabled="disabled" :title="root" @click="browse('');modal?.showModal()">
    <Folder/><span>{{ root===roots[0]?'Codex 工作区':root || '选择工作目录' }}</span><ChevronRight v-if="!disabled"/>
  </button>
  <dialog ref="modal" aria-label="选择 Mac 工作目录">
    <div class="line"><strong>选择 Mac 工作目录</strong><button aria-label="关闭" @click="modal?.close()"><X/></button></div>
    <button v-if="path" class="back" @click="browse(parent)"><ArrowLeft/>{{ path }}</button>
    <small v-else>工作区与最近项目</small>
    <label class="search"><Search/><input v-model="term" placeholder="筛选文件夹" autofocus/></label>
    <div class="folders">
      <button v-for="entry in entries" :key="entry" @click="browse(path?path+'/'+entry:entry)">
        <Folder/><span>{{ entry===roots[0]?'Codex 工作区 · '+entry:entry }}</span><ChevronRight/>
      </button>
      <small v-if="hint || !entries.length">{{ hint || (term?'未找到匹配的文件夹':'没有子文件夹') }}</small>
    </div>
    <div class="line">
      <button @click="emit('choose',roots[0]!);modal?.close()">使用 Codex 工作区</button>
      <button class="primary" :disabled="!path || !!hint" @click="choose">选择当前文件夹</button>
    </div>
  </dialog>
</template>
<style scoped>
.location { margin-left:auto; max-width:100%; color:var(--accent) }
.location span { white-space:nowrap; overflow:hidden; text-overflow:ellipsis }
.location:disabled { opacity:1; color:var(--sub) }
dialog { background:var(--page); color:var(--ink); border:1px solid var(--line); width:min(94vw,540px); padding:18px; border-radius:16px }
dialog::backdrop { background:#0006 }
dialog .search { margin:0; width:100% }
.folders { height:40dvh; overflow:auto; margin:8px 0 }
.folders button,.back { width:100%; text-align:left; overflow-wrap:anywhere }
.folders span { flex:1 }
</style>
