import crypto from 'node:crypto'
import Ops from '../public/workflow.js'
import {branches,catalog} from './catalog.mjs'
const menus=new Map(Object.entries(catalog))
const day=86400000
const token=()=>crypto.randomBytes(24).toString('hex'),hash=x=>crypto.createHash('sha256').update(x).digest('hex')
function check(ok,msg='Check your details',code=400){if(!ok)throw Object.assign(Error(msg),{codeHTTP:code})}
function str(x,max=180,min=0){check(typeof x==='string'&&x.trim().length>=min&&x.length<=max);return x.trim()}

export function run(records,route,x,{actor,google,mpesa,subject}){
 const b=x.branch,m=menus.get(b)
 const read=k=>Object.hasOwn(records,k)?records[k]:undefined
 const list=(type,from=0)=>Object.values(records).filter(v=>v.type===type&&v.time>=from).sort((a,b)=>b.time-a.time)
 function save(type,branch,k,v){
  v.time??=Date.now()
  records[k]={...v,branch,type}
  return records[k]
 }
const total=o=>o.food+(o.fee||0)
function publicOrder(o){
 const {name,phone,address,notes,reference,payment,refund,priority,assigned,rider,recipient,...safe}=o
 return {...safe,refunded:!!refund,history:o.history.map(({state,time})=>({state,time}))}
}
function advance(o,state,actor='Guest',detail=''){
 o.state=state;o.history.push({state,time:Date.now(),actor,detail})
 return save('order',o.branch,o.id,o)
}

function manage(o,x,actor){
 const now=Date.now(),a=x.action
 function event(state,detail=''){
  o.history.push({state,time:now,actor,detail})
  return save('order',o.branch,o.id,o)
 }
 function code(v){
  const ref=str(v,48,4).toUpperCase()
  check(/^[A-Z0-9][A-Z0-9._/-]+$/.test(ref),'Use a valid transaction reference')
  check(!list('order').some(p=>p.payment?.code===ref||p.refund?.code===ref||(p.id!==o.id&&p.reference===ref)),'Reference already recorded')
  return ref
 }
 if(a==='Refunded'){
  check(Ops.payment(o)==='Refund due')
  o.refund={time:now,actor,code:code(x.code),amount:total(o)}
  return event('Refunded',o.refund.code)
 }
 check(!Ops.terminal(o),'Order already closed')
 if(a==='Paid'){
  check(!o.paid&&o.state!=='Quoted'&&o.fee!==null)
  check(['Cash','M-PESA','Card','Transfer'].includes(x.method),'Choose payment method')
  check(x.amount===total(o),'Amount must match the order total')
  const ref=x.method==='Cash'&&!x.code?code('CASH-'+o.id):code(x.code)
  if(x.method==='M-PESA')check(/^[A-Z0-9]{6,24}$/.test(ref),'Enter the M-PESA transaction code')
  const note=x.method==='M-PESA'&&o.reference&&ref!==o.reference?str(x.note,180,4):''
  o.paid=now
  o.payment={time:now,method:x.method,amount:total(o),code:ref,actor,receivedBy:str(x.receivedBy,80,2)}
  return event('Payment confirmed',[x.method,ref,'Received by '+o.payment.receivedBy,note].filter(Boolean).join(' · '))
 }
 if(a==='Cancelled'){
  check(!Ops.handed(o),'Already handed over')
  return advance(o,a,actor,str(x.note,180,3))
 }
 if(a==='Priority'){
  check(!Ops.handed(o))
  o.priority=!o.priority
  return event(o.priority?'Priority raised':'Normal priority',str(x.note,180,3))
 }
 if(a==='Assign'){
  o.assigned=str(x.assigned,80,2)
  return event('Assigned',o.assigned)
 }
 if(a==='Estimate'||a==='Preparing'){
  check(o.state==='Preparing'||a==='Preparing')
  if(x.minutes!=null){
   check(Number.isInteger(x.minutes)&&x.minutes>0&&x.minutes<=720,'Enter 1–720 minutes')
   o.due=now+x.minutes*60000
  }else delete o.due
  if(a==='Estimate')return event('Estimate updated',o.due?x.minutes+' min':'Cleared')
 }
 check(a&&Ops.next(o)===a,'Order cannot move to this stage')
 let detail=''
 if(a==='Quoted'){check(Number.isInteger(x.fee)&&x.fee>=0&&x.fee<=100000);o.fee=x.fee;detail='KES '+x.fee}
 if(a==='Preparing'){
  o.started=now;o.sequence=list('order').reduce((n,p)=>Math.max(n,p.sequence||0),0)+1
  o.assigned=str(x.assigned||actor,80,2)
  detail=o.assigned+(o.due?' · '+x.minutes+' min':'')
 }
 if(a==='Ready')o.ready=now
 if(a==='Out for delivery'){o.rider=str(x.rider,80,2);detail=o.rider}
 if(['Picked up','Delivered','Served'].includes(a)){
  o.handoff=now;o.recipient=str(x.recipient,80,2);detail=o.recipient
 }
 if(a==='Completed')o.completed=now
 return advance(o,a,actor,detail)
}

 if(route==='dashboard'||route==='manage'){
 check(actor,'Staff sign-in required',401)
 if(route==='dashboard')return {owner:false,actor,staff:[],branches,orders:list('order'),events:list('event'),ratings:list('rating'),feedback:list('feedback')}
 
 const o=read(str(x.id,32,12));check(o?.type==='order'&&o.state&&x.version===o.history.length,'Order changed. Refresh and retry.')
 return manage(o,x,actor)
 }
 check(typeof b==='string'&&m,'Unknown branch')
 if(route==='config'){
 const hits={}
 for(const e of list('event',Date.now()-7*day))if(e.branch===b&&e.action==='View')hits[e.id]=(hits[e.id]||0)+1
 return {google,mpesa,hot:Object.keys(hits).sort((a,b)=>hits[b]-hits[a]).slice(0,5).map(Number)}
 }
 if(route==='event'){
 check(['View','Taste prompt','Add','Like','Pass','Category','Checkout','Pair','Visit','Search','Order now'].includes(x.action))
 const dish=m.find(y=>y.id===x.id)
 check(dish||['Category','Checkout','Search','Visit'].includes(x.action))
 save('event',b,token(),{action:x.action,id:dish?.id,dish:dish?.n,category:dish?.cat||str(x.category||'',70)})
 return {}
 }
 if(route==='feedback'||route==='rating'){

 const rated=route==='rating'
 const key=rated?'rating-'+b+hash(subject):token()
 check(['Yes','No'].includes(x.visited));check(['','Excellent','Good','Fair','Poor'].includes(x.service))
 if(rated)check(Number.isInteger(x.stars)&&x.stars>=1&&x.stars<=5)
 save(route,b,key,{visited:x.visited,stars:rated?x.stars:null,service:str(x.service,60),comment:str(x.comment,500)})
 return {}
 }
 const secret=str(x.secret,64,40),id=hash(b+secret).slice(0,20)
 check(/^[a-f0-9-]{40,64}$/i.test(secret),'Invalid order key');const existing=read(id)
 if(route==='order'&&!existing){

 const lines=Object.entries(x.bag||{});check(lines.length&&lines.length<=80)
 let food=0
 const items=lines.map(([key,n])=>{
 check(/^\d+-[01](:\d+-[01])?$/.test(key)&&Number.isInteger(n)&&n>0&&n<=999&&Object.hasOwn(x.bag,key.split(':')[0]))
 const [i,s]=key.split(':').pop().split('-'),y=m.find(z=>z.id===Number(i))
 check(y?.p[s],'Item unavailable')
 food+=n*y.p[s]
 return {key,n,dish:y.n+(y.p.length===2?(s==='1'?' · Double':' · Small'):''),price:y.p[s]}
 })
 check(x.expected===food,'Prices changed. Refresh your menu before ordering.');const kind=x.kind,phone=str(x.phone,22,9)
 check(['Delivery','Pickup','Dine in'].includes(kind)&&/^\+?\d{9,15}$/.test(phone),'Check your phone number')
 check(x.method==='Pay in person'||(mpesa&&x.method==='M-PESA'))
 const o={id,kind,phone,name:str(x.name,80,2),notes:str(x.notes||'',300),address:kind==='Delivery'?str(x.address,250,5):'',method:x.method,items,food,fee:kind==='Delivery'?null:0,history:[],branch:b}
 return publicOrder(advance(o,'Received'))
 }
 check(existing?.branch===b,'Order not found',404)
 const o=existing
 if(route==='accept'){check(o.state==='Quoted'&&x.fee===o.fee);advance(o,'Accepted')}
 else if(route==='decline'){check(['Quoted','Received'].includes(o.state)&&!o.paid);advance(o,'Cancelled')}
 else if(route==='reference'){
 check(o.method==='M-PESA'&&o.fee!==null&&!o.paid&&!o.reference&&!['Quoted','Cancelled'].includes(o.state))
 o.reference=str(x.reference,24,6).toUpperCase();check(/^[A-Z0-9]+$/.test(o.reference))
 check(!list('order').some(y=>(y.id!==o.id&&y.reference===o.reference)||y.payment?.code===o.reference||y.refund?.code===o.reference),'Reference already submitted')
 o.history.push({state:'Payment submitted',actor:'Guest',time:Date.now()});save('order',b,id,o)
 }else check(['track','order'].includes(route))
 return publicOrder(o)
}
