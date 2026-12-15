<script setup lang="ts">
import {ref} from 'vue'
import {ListOrdered} from 'lucide-vue-next'
const props=defineProps<{feed?:HTMLElement}>()
const menu=ref<HTMLDetailsElement>()
const titles=ref<string[]>([])
function scan() {
  titles.value=Array.from(props.feed?.querySelectorAll('.question p') || [],p=>(p.textContent || '').slice(0,80))
}
function jump(i:number) {
  props.feed?.querySelectorAll('.question')[i]?.scrollIntoView({block:'start'})
  if(menu.value)menu.value.open=false
}
</script>
<template>
  <details ref="menu" class="turns" @toggle="scan">
    <summary title="跳转到提问"><ListOrdered/>目录</summary>
    <div>
      <small v-if="!titles.length">暂无已加载的提问</small>
      <button v-for="(text,i) in titles" :key="i" @click="jump(i)"><b>{{ String(i+1).padStart(2,'0') }}</b>{{ text }}</button>
    </div>
  </details>
</template>
<style scoped>
.turns { position:relative; padding:4px 8px; flex:none }
summary { display:flex; align-items:center; gap:4px; list-style:none }
summary::-webkit-details-marker { display:none }
.turns div { position:fixed; z-index:5; right:12px; top:110px; width:min(70vw,380px); max-height:45dvh; overflow:auto; background:var(--page); border:1px solid var(--line); padding:8px }
button { text-align:left; align-items:baseline; overflow-wrap:anywhere; width:100% }
b { color:var(--accent) }
</style>
