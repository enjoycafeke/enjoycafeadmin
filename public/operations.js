const stages=['Received','Quoted','Accepted','Preparing','Ready','Out for delivery','Delivered','Picked up','Served','Completed','Cancelled']
const layers=['All','Active','Preparing','Ready','Out for delivery','Picked up','Delivered','Served','Paid','Unpaid','Verification pending','Priority','Completed','Cancelled','Refund due','Refunded','Voided']
const clock=t=>t?new Date(t).toLocaleString('en-GB',{timeZone:'Africa/Nairobi',day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit'}):'—'
const lastTime=o=>o.history.at(-1).time
const endTime=o=>o.completed||o.history.find(h=>h.state==='Completed')?.time
const method=o=>o.payment?.method||o.method
const reference=o=>o.payment?.code||o.reference||''
let filters={},scope='',records=[],view=[],selectedOrder
function matches(o,f){
 if(f==='All')return true
 if(f==='Active')return !Ops.terminal(o)
 if(f==='Priority')return o.priority&&!Ops.terminal(o)
 if(f==='Unpaid')return !o.paid&&o.state!=='Cancelled'
 if(f==='Paid')return Ops.payment(o)==='Paid'
 return o.state===f||Ops.payment(o)===f
}
function selectBox(key,values,caption){
 return `<label>${caption}<select onchange="filters.${key}=this.value;draw()">${values.map(v=>`<option ${filters[key]===v?'selected':''}>${esc(v)}</option>`).join('')}</select></label>`
}
function operations(rows){
 if(scope!==page){
  scope=page;filters={layer:page==='Kitchen'?'Active':'All',sort:page==='Kitchen'?'Kitchen queue':page==='Payments'?'Payment time':'Newest',query:'',stage:'Any stage',type:'All types',method:'All methods'}
 }
 records=rows.filter(o=>page!=='Deliveries'||o.kind==='Delivery').filter(o=>page!=='Kitchen'||o.started||o.history.some(h=>h.state==='Preparing')||['Received','Accepted'].includes(o.state)&&!(o.kind==='Delivery'&&o.state==='Received'))
 const help=page==='Kitchen'?'Preparing orders appear first. Rush comes first within each stage, then the earliest start. Waiting orders use arrival time.':page==='Payments'?'Filter by payment status or search a code. Payment dates use the latest refund, payment or placement.':'Select an order to update progress or review its history.'
 return `<p class="muted">${help}</p><div class="layers">${layers.map(v=>`<button class="${filters.layer===v?'on':''}" onclick="filters.layer='${v}';draw()">${v} <b>${records.filter(o=>matches(o,v)).length}</b></button>`).join('')}</div>
 <section class="board"><div class="filters"><label>Find order<input id="lookup" placeholder="Order, phone, staff or code" value="${esc(filters.query)}" oninput="filters.query=this.value;fillRows()"></label>
 ${selectBox('stage',['Any stage',...stages],'Progress')}
 ${selectBox('type',['All types','Pickup','Delivery','Dine in'],'Service')}
 ${selectBox('method',['All methods','Cash','M-PESA','Card','Transfer','Pay in person'],'Payment')}
 ${selectBox('sort',['Kitchen queue','Newest','Oldest','Last change','Highest total','Lowest total','Payment time','Completed time','Handoff time','Due first','Received by','Transaction code','Assigned to'],'Sort by')}
 <button onclick="scope='';draw()">Reset</button></div><div id="rows"></div></section>`
}
function fillRows(){
 const f=filters,q=f.query.trim().toLowerCase().replace(/^#/,'')
 view=records.filter(o=>matches(o,f.layer)&&(f.stage==='Any stage'||o.state===f.stage)&&(f.type==='All types'||o.kind===f.type)&&(f.method==='All methods'||method(o)===f.method)&&[o.id,o.name,o.phone,o.assigned,o.rider,o.recipient,o.payment?.receivedBy,o.reference,reference(o),o.refund?.code,...o.history.map(h=>h.actor)].join(' ').toLowerCase().includes(q))
 const rank=o=>Ops.terminal(o)?3:o.state==='Preparing'?0:o.state==='Ready'?1:2
 const cmp={'Received by':(a,b)=>(a.payment?.receivedBy||'￿').localeCompare(b.payment?.receivedBy||'￿'),'Transaction code':(a,b)=>reference(a).localeCompare(reference(b)),'Assigned to':(a,b)=>(a.assigned||'￿').localeCompare(b.assigned||'￿'),'Kitchen queue':(a,b)=>rank(a)-rank(b)||Ops.queue(a,b),Newest:(a,b)=>b.time-a.time,Oldest:(a,b)=>a.time-b.time,'Last change':(a,b)=>lastTime(b)-lastTime(a),'Highest total':(a,b)=>sum([b])-sum([a]),'Lowest total':(a,b)=>sum([a])-sum([b]),'Payment time':(a,b)=>(b.paid||0)-(a.paid||0),'Completed time':(a,b)=>(endTime(b)||0)-(endTime(a)||0),'Handoff time':(a,b)=>(b.handoff||0)-(a.handoff||0),'Due first':(a,b)=>(a.state==='Preparing'&&a.due||Infinity)-(b.state==='Preparing'&&b.due||Infinity)}
 view.sort(cmp[f.sort])
 const net=sum(view.filter(o=>o.paid&&!o.refund)),due=sum(view.filter(o=>!o.paid&&o.state!=='Cancelled'))
 $('rows').innerHTML=`<div class="summary">${view.length} matching · Received less refunds <b>${kes(net)}</b> · Unpaid <b>${kes(due)}</b></div>`+(view.map((o,i)=>{
 const pay=Ops.payment(o),late=o.state==='Preparing'&&o.due<Date.now()
 const detail=page==='Payments'?(o.payment?'Received by '+o.payment.receivedBy:o.paid?'Receiver unrecorded':''):(o.assigned||'')
 const time=o.state==='Preparing'?'Started '+clock(Ops.marked(o)):o.state==='Completed'?'Closed '+clock(endTime(o)):clock(lastTime(o))
 return `<button class="orderRow" onclick="openOrder(${i})"><span><small>#${o.id.slice(-6)} · ${esc(o.branch)}</small><b>${esc(o.name)}</b>${esc(o.kind)} · ${stamp(o.time)}</span>
 <span><b class="${late?'warn':''}">${o.priority&&!Ops.terminal(o)?'⚑ Rush · ':''}${esc(o.state)}</b><small>${time}</small>${o.state==='Preparing'&&o.due?'<small class="'+(late?'warn':'')+'">'+(late?'Overdue · ':'Due ')+stamp(o.due)+'</small>':''}
 ${page==='Kitchen'?esc(o.items.map(y=>y.n+' × '+y.dish).join(', ')):''}</span>
 <span><b class="${pay==='Paid'?'good':'warn'}">${pay}</b>${esc(method(o))} ${esc(reference(o))}<small>${esc(detail)} ${page==='Payments'&&o.paid?clock(o.paid):''}</small></span>
 <span><b>${kes(sum([o]))}　›</b>${o.fee===null?' + delivery':''}</span></button>`
 }).join('')||empty)
}
const fieldBox=(key,label,def='',extra='required')=>`<label>${label}<input name="${key}" value="${esc(def)}" ${extra}></label>`
function action(name,title,fields=''){
 if(selectedOrder.permitted&&!selectedOrder.permitted.includes(name))return ''
 return `<form data-task="${name}">${fields}<button class="${['Cancelled','Priority'].includes(name)?'':'primary'}">${title}</button></form>`
}
function openOrder(i){
 const o=selectedOrder=view[i],active=!Ops.terminal(o),next=Ops.next(o),p=o.payment
 const notes=fieldBox('note','Reason','','required minlength="3" maxlength="180"')
 const mins=fieldBox('minutes','Minutes from now · optional','','type="number" min="1" max="720"')
 const assign=fieldBox('assigned','Assigned to',o.assigned||db.actor||'')
 const hand=fieldBox('recipient','Received by or table')
 const fields={Preparing:assign+mins,Quoted:fieldBox('fee','Delivery fee in KES','','type="number" required min="0"'), 'Out for delivery':fieldBox('rider','Rider Google email for tracking, or partner name'),'Picked up':hand,Delivered:hand,Served:hand}
 const labels={Preparing:'Start preparation',Quoted:'Send quote',Ready:'Mark ready',Completed:'Close completed order','Out for delivery':'Dispatch',Delivered:'Confirm delivery','Picked up':'Confirm pickup',Served:'Confirm served'}
 const payFields=`<label>Actual method<select name="method">${['Cash','M-PESA','Card','Transfer'].map(v=>'<option '+(method(o)===v?'selected':'')+'>'+v+'</option>').join('')}</select></label>
 ${fieldBox('amount','Amount received · KES',sum([o]),'type="number" required min="1"')}${fieldBox('code','Transaction code · optional for cash',o.reference||'','maxlength="48"')}
 ${fieldBox('receivedBy','Received by',db.actor||'')}${o.reference?fieldBox('note','Reason if M-PESA code differs','','maxlength="180"'):''}`
 const history=o.history.slice().reverse().map(h=>`<div class="entry"><b>${esc(h.state)}</b> · ${esc(h.actor||'Unrecorded')}<small>${clock(h.time)}</small>${esc(h.detail||'')}</div>`).join('')
 const drawer=$('drawer')
 drawer.innerHTML=`<div class="line"><b>#${o.id.slice(-6)} · ${esc(o.branch)} · ${o.kind}</b><button onclick="document.getElementById('drawer').close()">Close ×</button></div>
 <h2>${esc(o.name)}</h2><div>${esc(o.phone)}　${esc(o.address)}</div><p>${esc(o.notes)}</p>
 ${o.items.map(y=>line((y.key.includes(':')?'↳ ':'')+y.n+' × '+esc(y.dish),kes(y.price*y.n))).join('')}
 ${o.kind==='Delivery'?line('Delivery',o.fee===null?'Quote pending':kes(o.fee)):''}
 ${line(Ops.payment(o),kes(sum([o])))}
 <div class="panel"><h2>${esc(o.state)}${o.priority&&active?' · Rush':''}</h2>
 ${o.started?'Started '+clock(o.started)+'<br>':''}
 ${o.ready?'Ready '+clock(o.ready)+'<br>':''}
 ${endTime(o)?'Completed '+clock(endTime(o))+'<br>':''}
 ${o.assigned?'Assigned to '+esc(o.assigned)+'<br>':''}
 ${o.due?'Target '+clock(o.due)+'<br>':''}
 ${o.ready&&o.started?'Preparation took '+Math.round((o.ready-o.started)/60000)+' min<br>':''}
 ${o.recipient?'Handed to '+esc(o.recipient)+' · '+clock(o.handoff):''}
 ${active&&next?action(next,labels[next],fields[next]):''}
 ${active&&Ops.handed(o)&&!o.paid?'Record payment before closing.':''}
 </div>
 
 ${o.state==='Completed'&&!o.handoff?'<p>Handoff not recorded in this order.</p>':''}
 <h2>Payment record</h2>Requested · ${esc(o.method)}
 ${o.reference?line('Guest reference',esc(o.reference)):''}
 ${o.paid?line(p?esc(p.method):'Previous payment',esc(p?.code||o.reference||'No reference recorded'))+line('Received by',esc(p?.receivedBy||'Unrecorded'))+line('Confirmed by '+esc(p?.actor||'Unrecorded'),clock(o.paid)):''}
 ${o.refund?line('Refund · '+esc(o.refund.code),kes(o.refund.amount)):''}
 ${active&&!o.paid&&o.fee!==null&&o.state!=='Quoted'?action('Paid','Record verified payment',payFields):''}
 ${Ops.payment(o)==='Refund due'?action('Refunded','Record full refund',fieldBox('code','Refund reference')):''}
 ${active&&!Ops.handed(o)?'<details><summary>Assignment, priority & cancellation</summary>'+action('Assign','Update assignment',assign)+(o.state==='Preparing'?action('Estimate','Update target · blank clears it',mins):'')+action('Priority',o.priority?'Restore normal priority':'Mark as rush',notes)+action('Cancelled',o.paid?'Cancel and flag refund':'Cancel order',notes)+'</details>':''}
 <h2>Order history</h2>${history}<p class="warn" id="problem"></p>`
 drawer.showModal()
 drawer.scrollTop=0
}
function setupOps(){
 $('drawer').onsubmit=async e=>{
  e.preventDefault()
  const form=e.target,action=form.dataset.task,o=selectedOrder,x=Object.fromEntries(new FormData(form))
  if(action==='Paid'&&x.method!=='Cash'&&!x.code.trim())return alert('Enter the transaction reference.')
  if(action==='Paid'&&x.method==='M-PESA'&&o.reference&&x.code.trim().toUpperCase()!==o.reference&&x.note.trim().length<4)return alert('Explain the difference from the guest code.')
  if(['Paid','Refunded','Cancelled','Completed','Quoted','Delivered','Picked up','Served'].includes(action)&&!confirm('#'+o.id.slice(-6)+' · '+form.querySelector('button').textContent+'? '+(['Paid','Refunded'].includes(action)?kes(sum([o]))+' · Verify funds independently. This records the transaction only.':'')))return
  if(x.fee!==undefined)x.fee=Number(x.fee)
  if(x.amount)x.amount=Number(x.amount)
  if(x.minutes!==undefined)x.minutes=x.minutes?Number(x.minutes):null
  const submit=form.querySelector('button');submit.disabled=true
  try{
   await api('manage',{...x,id:o.id,version:o.history.length,action})
   $('drawer').close();await load()
  }catch(err){$('problem').textContent=err.message;$('problem').scrollIntoView();submit.disabled=false}
 }
}
