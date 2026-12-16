import test from 'node:test'
import assert from 'node:assert/strict'
import {createHandler} from '../lib/service.mjs'
import {config} from '../netlify/functions/cafe.mjs'
const menu='https://enjoycafeke.netlify.app',admin='https://admin.example.com'
const records=new Map()
const store={
 async get(k){return structuredClone(records.get(k)?.data)},
 async getWithMetadata(k){return structuredClone(records.get(k))},
 async setJSON(k,data,opts){
 const entry=records.get(k)
 if(entry?entry.etag!==opts.onlyIfMatch:!opts.onlyIfNew)return {modified:false}
 records.set(k,{etag:String(Number(entry?.etag||0)+1),data:structuredClone(data)})
 return {modified:true}
 }}
const env={STAFF_EMAILS:'manager@example.com',GOOGLE_CLIENT_ID:'client',MPESA_INSTRUCTIONS:'Pay at counter'}
const handler=createHandler({env,store:()=>store,verify:async token=>({email:token+'@example.com',subject:'one'})})
async function send(route,body={},expected=200,origin=menu,token=''){
 const r=await handler(new Request(admin+'/api/'+route,{method:'POST',headers:{origin,'content-type':'application/json',...(token?{authorization:'Bearer '+token}:{})},body:JSON.stringify({branch:'karen',...body})}),{ip:'127.0.0.1'})
 const result=await r.json()
 assert.equal(r.status,expected,route+' '+JSON.stringify(result).slice(0,125))
 return result
}
const staff=(r,b,s)=>send(r,b,s,admin,'manager')
const secret='a'.repeat(42)
const payload={secret,kind:'Delivery',name:'Test Customer',address:'Test building',phone:'0700000000',bag:{'15-0':1,'15-0:59-1':2},expected:1530,method:'M-PESA'}
test('Access boundaries and customer preflight',async()=>{
 assert.equal(config.path,'/api/:route')
 await send('dashboard',{},403)
 await send('dashboard',{},401,admin)
 await send('dashboard',{},403,admin,'guest')
 await send('order',payload,403,'https://unknown.example')
 const r=await handler(new Request(admin+'/api/order',{method:'OPTIONS',headers:{origin:menu}}),{})
 assert.equal(r.headers.get('access-control-allow-origin'),menu)
 assert.equal(r.status,204)
})
test('Order through delivery and payment',async()=>{
 await send('order',{...payload,expected:10},400)
 const o=await send('order',payload)
 assert.equal(o.food,1530)
 assert.equal(o.phone,undefined)
 assert.equal((await send('order',payload)).id,o.id)
 const manage=(action,version,details={},status)=>staff('manage',{action,id:o.id,version,...details},status)
 await manage('Quoted',1,{fee:150})
 await send('accept',{secret,fee:10},400)
 await send('accept',{secret,fee:150})
 await send('reference',{secret,reference:'MPESATEST'})
 await manage('Preparing',4,{minutes:20})
 await manage('Ready',4,{},400)
 await manage('Ready',5)
 await manage('Out for delivery',6,{rider:'Rider Test'})
 await manage('Delivered',7,{recipient:'Customer'})
 await manage('Completed',8,{},400)
 await manage('Paid',8,{amount:1680,method:'M-PESA',code:'MPESATEST',receivedBy:'Cashier'})
 await manage('Completed',9)
 const receipt=await send('track',{secret})
 assert.equal(receipt.state,'Completed')
 assert(!JSON.stringify(receipt).includes('manager@example.com'))
 assert(!receipt.payment&&!receipt.reference&&!receipt.recipient)
 const {orders}=await staff('dashboard')
 assert.equal(orders.length,1)
 assert.equal(orders[0].payment.actor,'manager@example.com')
 assert.equal(orders[0].payment.amount,1680)
})
test('Concurrent orders, customer engagement and branch separation',async()=>{
 const both=await Promise.all(['Pickup','Dine in'].map((kind,i)=>send('order',{...payload,branch:'haile',secret:String(i).repeat(40),kind,method:'Pay in person',expected:700,bag:{'21-0':2}})))
 assert.equal(both.length,2)
 await send('track',{secret,branch:'haile'},404)
 await send('event',{action:'View',id:15})
 assert.equal((await send('config')).hot[0],15)
 await send('feedback',{visited:'Yes',service:'Good',comment:'Nice'})
 await send('rating',{visited:'Yes',stars:5,service:'Good',comment:'Great',credential:'user'})
 const d=await staff('dashboard')
 assert.equal(d.orders.length,3)
 assert.equal(d.feedback.length,1)
 assert.equal(d.ratings.length,1)
})
