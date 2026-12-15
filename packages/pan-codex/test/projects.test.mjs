import assert from 'node:assert/strict'
import test from 'node:test'
import { createRenderer, h } from 'vue'
import { useWorkspace } from '../src/workspace.ts'

test('merge pages by project, restore a draft, guard inaccessible cwd and reset new sessions', async()=>{
  const root='/Codex', path='/projects/repo'
  const web={id:'w',title:'web',root:path,updated_at:'2026-01-01',archived:false}
  const local={...web,id:'l',title:'desktop',updated_at:'2026-02-01',local:true,selectable:true}
  const other={...local,id:'x',root:'/private/tmp',selectable:false}
  const routes={
    'auth/session':{verified:true},status:{online:true},workspaces:[root,'/projects'],
    models:[{id:'m',effort:'high',efforts:['high']}],
    sessions:[web,{...web,id:'archive',archived:true}],
    'local?cursor=':{items:[local],cursor:'next'},
    'local?cursor=next':{items:[local,other],cursor:null},
    'local/l?cursor=':{items:[]}, 'local/x?cursor=':{items:[]}, 'sessions/w/messages':[]
  }
  const calls=[]
  globalThis.fetch=async (url)=>{
    const route=url.slice('/api/codex/'.length)
    calls.push(route)
    assert.ok(route in routes,route)
    return Response.json(routes[route])
  }
  globalThis.localStorage={getItem(){},setItem(){},removeItem(){}}
  globalThis.window=globalThis.document={addEventListener(){},removeEventListener(){},setInterval(){}}
  let w
  const app=createRenderer({createElement:()=>({}),insert(){},remove(){},parentNode(){},nextSibling(){}})
    .createApp({setup(){w=useWorkspace();return ()=>h('main')}})
  app.mount({})
  try {
    await new Promise(resolve=>setImmediate(resolve))
    assert.equal(w.error.value,'')
    assert.equal(w.root.value,root)
    assert.equal(w.projects.value.length,2)
    w.search.value='REPO'
    assert.deepEqual(w.projects.value.map(g=>g.items.map(s=>s.id)),[['l','w']])
    await w.open(local)
    assert.equal(w.root.value,path)
    w.draft.value='pending'
    await w.open(other)
    assert.equal(w.root.value,'')
    w.draft.value='do not send'
    await w.send()
    assert.equal(calls.filter(c=>c==='sessions').length,1)
    await w.open(local)
    assert.equal(w.draft.value,'pending')
    w.reset()
    assert.equal(w.root.value,root)
    assert.equal(w.search.value,'')
    w.archived.value=true
    assert.deepEqual(w.filtered.value.map(s=>s.id),['archive'])
  } finally { app.unmount() }
})
