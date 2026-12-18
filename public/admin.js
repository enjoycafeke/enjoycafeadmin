let offsetPage=0
function turn(n){if(!busy){offsetPage=Math.max(0,offsetPage+n);load()}}
const $=id=>document.getElementById(id),esc=x=>String(x).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';')
let credential='',expiryTimer,db,page='Overview',busy=false
const fmt=n=>n.toLocaleString('en-KE'),kes=n=>'KES '+fmt(n),sum=a=>a.reduce((s,o)=>s+o.food+(o.fee||0),0)
const stamp=t=>new Date(t).toLocaleString('en-GB',{timeZone:'Africa/Nairobi',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})
const day=t=>Math.floor((t+10800000)/86400000)
const line=(a,b)=>'<div class="line"><span>'+a+'</span><b>'+b+'</b></div>'
const empty='<p class="muted">No records for this selection.</p>'
async function api(path,body={}){
 const r=await fetch('/api/'+path,{method:'POST',headers:{'Content-Type':'application/json',...(credential?{Authorization:'Bearer '+credential}:{})},body:JSON.stringify(body)})
 const result=await r.json()
 if([401,403].includes(r.status)){credential='';clearTimeout(expiryTimer);$('login').hidden=false;$('workspace').hidden=true;$('logout').hidden=true;$('nav').innerHTML='';$('content').innerHTML='';db=null;$('drawer').close();$('drawer').innerHTML='';$('identity').textContent='';page='Overview'}
 if(!r.ok)throw Error(result.error)
 return result
}
function nav(){
 $('nav').innerHTML=['Overview','Orders','Kitchen','Payments','Deliveries','Menu insights','Customers','Feedback','Activity'].map(t=>`<button class="${page===t?'on':''}" onclick="page=this.textContent;draw()">${t}</button>`).join('')
}
async function load(silent=false){
 if(busy)return
 busy=true
 try{
 $('branch').disabled=$('period').disabled=true
 const data=await api('dashboard',{page:offsetPage,branch:$('branch').value,days:+$('period').value})
 if(!db||JSON.stringify(db.branches)!==JSON.stringify(data.branches))$('branch').innerHTML='<option value="">All branches</option>'+data.branches.map(b=>`<option value="${b.slug}">${esc(b.name)}</option>`).join('')
 db=data;$('workspace').hidden=false;$('login').hidden=true;$('logout').hidden=false;$('message').textContent=''
 draw()
 }catch(e){if(!silent||db)$('message').textContent=e.message}
 finally{busy=false;$('branch').disabled=$('period').disabled=false}
}
function count(rows,key){
 const m=new Map()
 rows.forEach(x=>{const k=x[key];if(k)m.set(k,(m.get(k)||0)+(x.n||1))})
 return [...m].sort((a,b)=>b[1]-a[1])
}
function bars(title,rows){
 return '<section><h2>'+title+'</h2><div class="feed">'+(rows.map(([k,n])=>`<div class="legend"><span>${esc(k)}</span><b>${fmt(n)}</b></div><div class="bar"><div style="width:${n/rows[0][1]*100}%"></div></div>`).join('')||empty)+'</div></section>'
}
function pie(title,rows){
 const colors=['#c4123d','#205846','#e8a849','#976695','#5774b4'],total=rows.reduce((v,r)=>v+r[1],0)
 let n=0
 const fill=rows.map(([,v],i)=>colors[i%5]+' '+n+'% '+(n+=v*100/total)+'%').join(',')
 return `<section><h2>${title}</h2>${total?`<div class="pie" style="background:conic-gradient(${fill})"><b>${total}</b></div>`+rows.map(([k,v],i)=>`<div class="legend"><span><i style="background:${colors[i%5]}"></i>${esc(k)}</span><b>${v} · ${Math.round(v*100/total)}%</b></div>`).join(''):empty}</section>`
}
function trend(paid){
 const length=Math.min(14,+$('period').value||14),days=Array.from({length},(_,i)=>day(Date.now())-length+1+i)
 const vals=days.map(d=>db.stats?(db.stats.daily[d]||0):sum(paid.filter(o=>day(o.paid)===d))),peak=Math.max(1,...vals)
 const pts=vals.map((n,i)=>[length===1?240:10+i*460/(length-1),184-165*n/peak])
 const date=d=>new Date(d*86400000).toISOString().slice(5,10)
 return `<section><h2>Daily receipts</h2><small>Last ${length} day${length===1?'':'s'} · Peak ${kes(Math.max(...vals))}</small>
 <svg viewBox="0 0 480 200" role="img" aria-label="Confirmed daily payments in shillings"><defs><linearGradient id="fade" x2="0" y2="1"><stop stop-color="#d71747" stop-opacity=".24"/><stop offset="1" stop-color="#d71747" stop-opacity="0"/></linearGradient></defs>
 ${[20,75,130,184].map(y=>`<path d="M0 ${y} H480" stroke="#efe9e1"/>`).join('')}
 <polygon points="10,190 ${pts.join(' ')} 470,190" fill="url(#fade)"/><polyline points="${pts.join(' ')}" fill="none" stroke="#c4123d" stroke-width="3"/>
 ${pts.map(([x,y],i)=>`<circle cx="${x}" cy="${y}" r="5" fill="#c4123d"><title>${date(days[i])} · ${kes(vals[i])}</title></circle>`).join('')}</svg><div class="legend"><small>${date(days[0])}</small><small>${date(days.at(-1))}</small></div></section>`
}
function draw(){
 if(!db)return

 $('identity').textContent=db.actor||'Administrator'
 nav();$('title').textContent=page;$('clock').textContent='NAIROBI　 /　 '+stamp(Date.now())+'　 ·　 Updated every 15s'
 const days=+$('period').value,branch=$('branch').value
 const filter=(rows,key='time')=>rows.filter(x=>(!branch||x.branch===branch)&&(!days||day(x[key])>day(Date.now())-days))
 const all=filter(db.orders),orders=all.filter(o=>o.state!=='Cancelled'),paid=filter(db.orders.filter(o=>o.paid),'paid')
 const events=filter(db.events),ratings=filter(db.ratings),feedback=filter(db.feedback)
 const views=events.filter(e=>e.action==='View'),sales=orders.flatMap(o=>o.items)
 const refunds=filter(db.orders.filter(o=>o.refund).map(o=>({...o,time:o.refund.time})))
 const cards='<div class="cards">'+[['Confirmed receipts',kes(db.stats?+db.stats.gross:sum(paid)),'Gross · incl. delivery'],['Net receipts',kes(db.stats?+db.net:sum(paid)-sum(refunds)),kes(db.stats?+db.stats.refunds:sum(refunds))+' refunded'],['In progress',db.stats?.pending??orders.filter(o=>o.state!=='Completed').length,'Awaiting fulfilment'],...(page==='Overview'||page==='Feedback'?[['Guest rating',db.stats?(db.stats.score?db.stats.score+' ★':'—'):ratings.length?(ratings.reduce((s,r)=>s+r.stars,0)/ratings.length).toFixed(1)+' ★':'—',(db.stats?.ratings??ratings.length)+' branch ratings']]:[['Orders',db.stats?.total??orders.length,'Excludes cancellations']])].map(([k,v,n])=>`<section><small>${k}</small><strong>${v}</strong><small>${n}</small></section>`).join('')+'</div>'
 const grid=(...parts)=>'<div class="grid">'+parts.join('')+'</div>'
 let html=''
 if(page==='Overview')html=grid(trend(paid),pie('Order mix',db.stats?.mix??count(orders,'kind')))+grid(bars('Most viewed',db.stats?.views??count(views,'dish')),bars('Units ordered',db.stats?.units??count(sales,'dish')))
 if(page==='Menu insights')html=grid(bars('Dish views',db.stats?.views??count(views,'dish')),bars('Units ordered',db.stats?.units??count(sales,'dish')))+grid(bars('Category interest',count(events.filter(x=>x.action==='Category'),'category')),bars('Saved & liked',count(events.filter(x=>x.action==='Like'),'dish')))
 if(page==='Menu insights')html+=grid(bars('Add & pairing clicks',count(events.filter(x=>['Add','Pair','Order now'].includes(x.action)),'dish')),bars('Taste prompts shown',count(events.filter(x=>x.action==='Taste prompt'),'dish')))
 if(['Orders','Kitchen','Deliveries','Payments'].includes(page))html=operations(page==='Payments'?db.orders.filter(o=>filter([{branch:o.branch,time:o.refund?.time||o.paid||o.time}]).length):all)

 if(page==='Activity')html=grid(bars('Interactions',count(events,'action')),'<section><h2>Latest activity</h2><div class="feed">'+(events.slice(0,150).map(e=>line(esc(e.branch)+' · '+esc(e.action)+' '+esc(e.dish||e.category),stamp(e.time))).join('')||empty)+'</div></section>')
 if(page==='Customers')html='<section><h2>Order contacts</h2>'+(count(all,'phone').map(([phone,n])=>line(esc(all.find(o=>o.phone===phone).name)+' · '+esc(phone),n+' orders')).join('')||empty)+'</section>'
 if(page==='Feedback')html=grid(bars('Service experience',count([...feedback,...ratings],'service')),pie('Visited a café',count([...feedback,...ratings],'visited')))+'<section><h2>Guest notes</h2>'+([...feedback,...ratings].sort((a,b)=>b.time-a.time).map(x=>line(esc(x.branch)+' · '+esc(x.service)+' '+(x.stars?'★'.repeat(x.stars):'')+'<br>'+esc(x.comment),stamp(x.time))).join('')||empty)+'</section>'
 if(db.stats&&page!=='Overview')html=`<section><button onclick="turn(-1)" ${db.page?'':'disabled'}>← Previous</button> Page ${db.page+1} <button onclick="turn(1)" ${db.more?'':'disabled'}>Next →</button><br><small>Filters, contacts and activity details cover this page. Summary cards, dish views and units cover the selected period.</small></section>`+html
 $('content').innerHTML=(page==='Staff'?'':cards)+html+'<small>Receipts use payment date. Payments use the latest refund or payment date, otherwise placement. Orders use placement date. </small>'
 if($('rows'))fillRows()
}
setupOps()
async function signin(){
 try{
 const {google:client_id}=await api('signin')
 if(!client_id){$('googleButton').textContent='Staff sign-in is disabled. Contact the site administrator.';return}
 const script=document.createElement('script')
 script.src='https://accounts.google.com/gsi/client'
 script.onerror=()=>{$('googleButton').textContent='Could not load Google sign-in. Reload to try again.'}
 script.onload=()=>{
  $('googleButton').textContent=''
  google.accounts.id.initialize({client_id,auto_select:false,callback:async result=>{
   credential=result.credential
   clearTimeout(expiryTimer)
   expiryTimer=setTimeout(()=>location.reload(),55*60000)
   await load()
  }})
  google.accounts.id.renderButton($('googleButton'),{theme:'outline',size:'large',shape:'pill'})
 }
 document.head.append(script)
 }catch(e){$('googleButton').textContent='Sign-in unavailable. Please reload.'}
}
$('logout').onclick=()=>{credential='';window.google?.accounts?.id?.disableAutoSelect();location.reload()}
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()})
$('branch').onchange=$('period').onchange=()=>{if(db?.stats){offsetPage=0;load()}else draw()};$('refresh').onclick=()=>load()
signin();setInterval(()=>{if(db&&!document.hidden&&!$('drawer').open&&page!=='Staff'&&!document.activeElement.closest('.filters'))load()},15000)
