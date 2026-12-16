const Ops=(()=>{
 const terminal=o=>['Completed','Cancelled'].includes(o.state)
 const handed=o=>['Picked up','Delivered','Served'].includes(o.state)
 const payment=o=>o.refund?'Refunded':o.paid?(o.state==='Cancelled'?'Refund due':'Paid'):o.state==='Cancelled'?'Voided':o.reference?'Verification pending':'Unpaid'
 function next(o){
  if(handed(o))return o.paid?'Completed':null
  return ({Received:o.kind==='Delivery'?'Quoted':'Preparing',Accepted:'Preparing',Preparing:'Ready',Ready:({'Pickup':'Picked up','Delivery':'Out for delivery','Dine in':'Served'})[o.kind],'Out for delivery':'Delivered'})[o.state]
 }
 function marked(o){return o.started||o.history.find(h=>h.state==='Preparing')?.time||o.time}
 function queue(a,b){return Number(!!b.priority)-Number(!!a.priority)||marked(a)-marked(b)||(a.sequence||0)-(b.sequence||0)||a.time-b.time}
 return {payment,next,terminal,handed,marked,queue}
})()
if(typeof module!=='undefined')module.exports=Ops
