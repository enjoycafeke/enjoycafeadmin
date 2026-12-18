import {JSDOM} from 'jsdom'
import fs from 'node:fs'
import assert from 'node:assert/strict'
import vm from 'node:vm'
const root='../frontend/netlify-public/'
const origin='https://enjoycafeke.netlify.app'
const base='http://127.0.0.1:10000'
assert.equal((await fetch(base+'/healthz')).status,200)
assert.equal((await fetch(base+'/schema.sql')).status,404)
assert.equal((await fetch(base+'/')).status,200)
for(const b of ['karen','haile']){
const dom=new JSDOM(fs.readFileSync(root+b+'/index.html','utf8'),{url:origin+'/'+b+'/',runScripts:'outside-only',pretendToBeVisual:true})
const w=dom.window,run=s=>vm.runInContext(s,dom.getInternalVMContext())
Object.assign(w,{fetch:(url,opt)=>fetch(base+new URL(url).pathname,{...opt,headers:{...opt.headers,Origin:origin}}),scrollTo(){},matchMedia:()=>({matches:false}),IntersectionObserver:class{observe(){} disconnect(){}},ResizeObserver:class{observe(){}},requestAnimationFrame:cb=>cb()})
w.HTMLElement.prototype.scrollIntoView=()=>{}
Object.assign(w.HTMLDialogElement.prototype,{showModal(){this.open=true},close(){this.open=false}})
for(const tag of w.document.scripts)run(tag.src?fs.readFileSync(root+new URL(tag.src).pathname.slice(1),'utf8'):tag.textContent)
run("order={'"+(b==='karen'?15:21)+"-0':1};Cafe.checkout()")
const f=w.document.querySelector('#pay')
f.elements.name.value='Test Customer';f.elements.phone.value='0700000000';f.elements.kind.value='Delivery';f.elements.address.value='Test building'
await f.onsubmit({preventDefault(){}})
assert.match(w.document.querySelector('.status')?.textContent||w.document.querySelector('#issue')?.textContent||'',/Received/)
await run('Cafe.track(0)')
assert.match(w.document.querySelector('.status').textContent,/Received/)
console.log(b,'checkout and tracking via HTTP passed')
w.close()
}
{
const {default:pg}=await import('pg')
pg.types.setTypeParser(20,Number)
const {relational}=await import('./lib/postgres.mjs')
const pool=new pg.Pool({connectionString:'postgresql://cafe_api@127.0.0.1:55435/postgres'})
const sql=relational(pool)
const dom=new JSDOM(fs.readFileSync('public/index.html','utf8'),{url:base,runScripts:'outside-only'})
const w=dom.window,run=s=>vm.runInContext(s,dom.getInternalVMContext())
w.fetch=async(path,opt)=>new Response(JSON.stringify(path.endsWith('signin')?{google:''}:await sql('dashboard',JSON.parse(opt.body),{actor:'manager@example.com'})))
w.HTMLDialogElement.prototype.showModal=function(){this.open=true}
for(const tag of w.document.scripts)run(fs.readFileSync('public'+new URL(tag.src).pathname,'utf8'))
await run("load()")
assert.ok(run('db?.stats'))
for(const name of ['Overview','Orders','Kitchen','Payments','Deliveries','Menu insights','Customers','Feedback','Activity']){
 run('page='+JSON.stringify(name)+';draw()')
 assert.ok(w.document.querySelector('#content').textContent.trim().length)
 if(name==='Orders'){run('openOrder(0)');assert.ok(w.document.querySelector('#drawer').open)}
}
console.log('Admin navigation, summary and drawer passed')
await pool.end()
w.close()
}
