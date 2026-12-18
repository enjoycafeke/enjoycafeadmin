import {metrics} from './metrics.mjs'
import {run} from './engine.mjs'
import {branches,catalog} from './catalog.mjs'
import {createHash} from 'node:crypto'
const hash=x=>createHash('sha256').update(x).digest('hex')
const fail=(message,codeHTTP=403)=>{throw Object.assign(Error(message),{codeHTTP})}
const fields='id branch time kind state method food fee priority assigned started sequence due ready handoff completed paid'.split(' ')
const keys='name phone notes address recipient rider'.split(' ')
const pick=(obj,names)=>Object.fromEntries(names.map(k=>[k,obj[k]??null]))
const query=c=>async(text,args=[])=>(await c.query(text,args)).rows
async function insert(c,table,obj,end=''){
 const cols=Object.keys(obj)
 await c.query('insert into cafe.'+table+' ('+cols+') values ('+cols.map((_,i)=>'$'+(i+1))+') '+end,Object.values(obj))
}
export async function persist(c,o,start=0){
 o.priority??=false
 const link={branch:o.branch,order_id:o.id}
 if(!start){
  await insert(c,'orders',pick(o,fields))
  await insert(c,'contacts',{...link,...pick(o,keys)})
  for(const [position,i] of o.items.entries()){
   const [dish_id,variant]=i.key.split(':').pop().split('-').map(Number)
   await insert(c,'lines',{...link,...pick(i,['key','dish','n','price']),position,dish_id,variant,parent:i.key.includes(':')?i.key.split(':')[0]:null})
  }
 }else{
  const update=(t,n,k)=>c.query('update cafe.'+t+' set '+n.map((v,j)=>v+'=$'+(j+2)).join(',')+' where '+k+'=$1',[o.id,...Object.values(pick(o,n))])
  await update('orders',fields.slice(4),'id')
  if(['Delivered','Served','Picked up','Out for delivery'].includes(o.history.at(-1).state))await update('contacts',keys.slice(4),'order_id')
 }
 for(let i=start;i<o.history.length;i++)await insert(c,'history',{...link,version:i+1,...pick(o.history[i],['time','state','actor','detail'])})
 if(o.reference&&(!start||o.history.at(-1).state==='Payment submitted'))await insert(c,'refs',{...link,code:o.reference,submitted:true})
 for(const kind of ['payment','refund']){
  const p=o[kind]
  if(!p||(start&&o.history.at(-1).state!==(kind==='payment'?'Payment confirmed':'Refunded')))continue
  if(p.code!==o.reference)await insert(c,'refs',{...link,code:p.code,submitted:false})
  await insert(c,'ledger',{...link,kind,...pick(p,['code','method','amount','actor','time']),received_by:p.receivedBy||null})
 }
}
export async function extra(c,k,v){
 if(v.type==='event')await insert(c,'events',{event_key:k,...pick(v,['branch','time','action','id','dish','category'])})
 else await insert(c,'reviews',{review_key:k,...pick(v,['branch','time','visited','service','stars','comment'])},'on conflict(review_key) do update set time=excluded.time,visited=excluded.visited,service=excluded.service,stars=excluded.stars,comment=excluded.comment')
}
async function hydrate(c,rows){
 const q=query(c),map=new Map()
 for(const r of rows){
  const o={...r,type:'order',items:[],history:[]}
  for(const k in o)if(o[k]===null&&k!=='fee')delete o[k]
  map.set(o.id,o)
 }
 if(rows.length)for(const t of ['lines','history','refs','ledger']){
  for(const {order_id,branch,...v} of await q('select * from cafe.'+t+' where order_id=any($1::text[])'+(t==='lines'?' order by position':t==='history'?' order by version':''),[[...map.keys()]])){
   const o=map.get(order_id)
   if(t==='lines')o.items.push(pick(v,['key','n','price','dish']))
   if(t==='history')o.history.push(pick(v,['time','actor','state','detail']))
   if(t==='refs'&&v.submitted)o.reference=v.code
   if(t==='ledger')o[v.kind]={...v,receivedBy:v.received_by}
  }
 }
 return [...map.values()]
}
const joined='select o.*,c.name,c.phone,c.address,c.notes,c.recipient,c.rider from cafe.orders o join cafe.contacts c on c.order_id=o.id '
export function relational(pool){
 return async(route,x,auth)=>{
 const c=await pool.connect(),q=query(c),b=x.branch||'',actor=auth.actor||''
 const id=actor?x.id||'':hash(b+x.secret).slice(0,20)
 const review=route==='rating'?'rating-'+b+hash(auth.subject):''
 try{
 await c.query(['dashboard','track'].includes(route)?'begin isolation level repeatable read read only':'begin')
 await c.query("set local statement_timeout='8s'")
 for(const [k,v] of Object.entries({actor,route,branch:b,ticket:id,review}))await q("select set_config($1,$2,true)",['cafe.'+k,String(v)])
 if(actor&&route==='manage'&&typeof x.id!=='string')fail('Missing ticket',400)
 const grants=actor?await q('select * from cafe.staff'):[]
 if(actor&&!grants.length)fail('No active branch assignment')
 const role=s=>grants.find(g=>g.branch===s)?.role
 const allowed={kitchen:['Preparing','Estimate','Ready'],cashier:['Paid','Picked up','Served','Completed'],dispatch:['Quoted','Out for delivery','Assign'],rider:['Delivered']}
 async function execute(){
 if(route==='dashboard'){
 const page=Number.isSafeInteger(x.page)&&x.page>=0?x.page:0
 const from=[1,7,30].includes(x.days)?(Math.floor((Date.now()+10800000)/86400000)+1-x.days)*86400000-10800000:0
 const args=[b,from,page*150]
 const data=await q(joined+"where ($1='' or o.branch=$1) and greatest(o.time,o.paid,(select time from cafe.ledger where order_id=o.id and kind='refund')) >= $2 and (cafe.access_level(o.branch)<>'rider' or lower(c.rider)=current_setting('cafe.actor')) order by (o.state not in ('Cancelled','Completed')) desc,case when o.state not in ('Completed','Cancelled') then o.priority end desc,case when o.state='Preparing' then o.started end asc nulls last,case when o.state='Preparing' then o.sequence end asc nulls last,o.time desc,o.id limit 151 offset $3",args)
 const orders=await hydrate(c,data.slice(0,150))
 for(const o of orders){
 const r=role(o.branch);o.permitted=allowed[r]||null
 if(!['owner','manager','cashier'].includes(r)){delete o.reference;delete o.payment;delete o.refund;o.history=o.history.map(({state,time})=>({state,time,actor:'',detail:''}))}
 if(r==='kitchen'){o.address='';o.phone='';o.name='Guest';delete o.recipient}
 }
 const get=async(t,cols)=>q('select '+cols+' from cafe.'+t+" where ($1='' or branch=$1) and time >= $2 order by time desc,"+(t==='events'?'event_key':'review_key')+' limit 151 offset $3',args)
 const events=await get('events','branch,time,action,id,dish,category'),reviews=await get('reviews','branch,time,visited,service,stars,comment')
 const stats=await metrics(q,args.slice(0,2))
 return {actor,owner:grants.some(x=>x.role==='owner'),staff:[],branches:branches.filter(x=>role(x.slug)),orders,events:events.slice(0,150),ratings:reviews.slice(0,150).filter(x=>x.stars),feedback:reviews.slice(0,150).filter(x=>!x.stars),page,more:[data,events,reviews].some(a=>a.length>150),stats,net:String(Number(stats.gross)-Number(stats.refunds))}
 }
 if(route==='config'){
 const result=run({},route,x,auth)
 result.hot=(await q("select id from cafe.events where branch=$1 and action='View' and time>=$2 group by id order by count(*) desc,id limit 5",[b,Date.now()-604800000])).map(x=>x.id)
 return result
 }
 const records={}
 if(['event','rating','feedback'].includes(route)){
 const result=run(records,route,x,auth)
 for(const [k,v] of Object.entries(records)){
 if(!review)await q("select set_config('cafe.review',$1,true)",[k])
 await extra(c,k,v)
 }
 return result
 }
 if(route==='order')await q('select pg_advisory_xact_lock(hashtextextended($1,0))',[id])
 const [existing]=await hydrate(c,await q(joined+'where o.id=$1'+(route==='track'||route==='order'?'':' for update of o'),[id]))
 const start=existing?.history.length||0
 if(existing)records[id]=existing
 if(actor){
 const r=role(existing?.branch)
 if(!existing||!(['manager','owner'].includes(r)||allowed[r]?.includes(x.action)))fail('Action not authorised')
 if(r==='rider'&&existing.rider?.toLowerCase()!==actor)fail('Delivery not assigned')
 }
 if(!existing&&route==='order'&&!(await q('select 1 from cafe.branches where branch=$1 and accepting',[b])).length)fail('Branch ordering paused',503)
 if(existing&&route==='order'&&(existing.kind!==x.kind||existing.food!==x.expected||existing.items.length!==Object.keys(x.bag||{}).length||existing.items.some(i=>x.bag?.[i.key]!==i.n)))fail('This checkout was already used. Open My orders.',409)
 const result=run(records,route,x,auth),o=records[id]
 if(!existing){
 const prices=await q('select dish_id,variant,kes from cafe.prices join cafe.menu using(branch,dish_id) where branch=$1 and available',[b])
 for(const i of o.items)if(!prices.some(p=>p.dish_id+'-'+p.variant===i.key.split(':').pop()&&p.kes===i.price))fail('Item or price unavailable',409)
 }
 if(o.history.length>start){
 if(x.action==='Preparing'&&actor)o.sequence=(await q("select nextval('cafe.prep_seq') n"))[0].n
 await persist(c,o,start)
 }
 return actor?{ok:true}:result
 }
 const result=await execute()
 await c.query('commit')
 return result
 }catch(e){await c.query('rollback');if(!e.codeHTTP)console.error('Database request',route,e.code||e.name);if(e.code==='23505')fail('Duplicate reference or conflicting update',409);throw e}
 finally{c.release()}
 }
}
