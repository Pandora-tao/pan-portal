<script setup lang="ts">
import { computed, h } from 'vue'
import { Copy, Check } from 'lucide-vue-next'
import { ref } from 'vue'

const props = defineProps<{ text: string }>()
const copied = ref(-1)
async function copy(value: string, index: number) {
  await navigator.clipboard.writeText(value)
  copied.value = index
  setTimeout(() => copied.value = -1, 1600)
}

// Only construct known Vue nodes. Model output never enters an HTML parser.
const Inline = ({ value }: { value: string }) => value.split(/(\x60[^\x60]+\x60|\*\*[^*]+\*\*|\[[^\]]+\]\(https?:\/\/[^)]+\))/g).map(token => {
  if (token.startsWith('\x60') && token.endsWith('\x60')) return h('code',token.slice(1,-1))
  if (token.startsWith('**') && token.endsWith('**')) return h('strong',token.slice(2,-2))
  const link = /^\[([^\]]+)\]\((https?:\/\/[^)]+)\)$/.exec(token)
  return link ? h('a',{href:link[2],rel:'noreferrer',target:'_blank'},link[1]) : token
})
const cells = (line: string) => line.trim().replace(/^\||\|$/g,'').split('|').map(c => c.trim())
const blocks = computed(() => {
  const lines = props.text.split('\n')
  const result: {tag:string, value:string, lang?:string, rows?:string[][]}[] = []
  for (let i=0; i<lines.length; i++) {
    const line = lines[i]!
    if (line.startsWith('\x60\x60\x60')) {
      const start = ++i
      while (i<lines.length && !lines[i]!.startsWith('\x60\x60\x60')) i++
      result.push({tag:'pre',lang:line.slice(3),value:lines.slice(start,i).join('\n')})
    } else if (line.includes('|') && /^\s*\|?\s*:?-{3,}[:| -]*$/.test(lines[i+1] || '')) {
      const rows = [cells(line)]
      i++
      while (lines[i+1]?.includes('|')) rows.push(cells(lines[++i]!))
      result.push({tag:'table',value:'',rows})
    } else if (line.trim()) {
      const heading = /^(#{1,4}) /.exec(line)
      const tag = heading ? 'h'+heading[1]!.length : line.startsWith('> ') ? 'blockquote' : /^[-*] /.test(line) ? 'li' : 'p'
      result.push({ tag, value:line.replace(/^(#{1,4}|>|[-*]) /,'') })
    }
  }
  return result
})
const tokens = (line:string) => line.split(/(\b(?:const|let|function|return|import|export|class|def|if|else|for|from|in|true|false|null|async|await|SELECT|WHERE|FROM|\d+)\b|"[^"\n]*"|'[^'\n]*'|\/\/.*|#.*)/g)
</script>

<template>
  <div class="markdown">
    <template v-for="(block,i) in blocks" :key="i">
      <div v-if="block.tag==='pre'" class="code">
        <div class="line">{{ block.lang }}<button @click="copy(block.value,i)"><Check v-if="copied===i"/><Copy v-else/>复制</button></div>
        <pre><code><span v-for="(token,j) in tokens(block.value)" :key="j" :class="{syntax:j%2}">{{ token }}</span></code></pre>
      </div>
      <div v-else-if="block.rows" class="table">
        <table><tr v-for="(row,j) in block.rows" :key="j"><component :is="j?'td':'th'" v-for="(cell,k) in row" :key="k"><Inline :value="cell"/></component></tr></table>
      </div>
      <component :is="block.tag" v-else><Inline :value="block.value"/></component>
    </template>
  </div>
</template>
