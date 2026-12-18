import {run} from './engine.mjs'
import {jwtVerify, createRemoteJWKSet} from 'jose'
const jwks=createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'))
const staffRoutes=['manage','dashboard','signin']
const customerRoutes=['config','order','track','accept','decline','reference','feedback','rating','event']
const error=(msg,codeHTTP)=>Object.assign(Error(msg),{codeHTTP})
async function googleUser(token,audience){
 try{
  const {payload:p}=await jwtVerify(token,jwks,{issuer:['accounts.google.com','https://accounts.google.com'],audience,algorithms:['RS256'],requiredClaims:['exp','sub','iat','email']})
  if(p.email_verified!==true||!(p.email.endsWith('@gmail.com')||p.hd))throw Error()
  return {email:p.email.toLowerCase(),subject:p.sub}
 }catch{throw error('Please sign in with a verified Gmail or Google Workspace account.',401)}
}
const names=['orders','activity','reviews']
const updates=new Set(['order','accept','decline','reference','manage','feedback','rating','event'])
const limits=new Map()
function throttle(ip,route){
 const bucket=Math.floor(Date.now()/60000)
 if(limits.size>10000)limits.clear()
 const key=ip+'/'+route,prev=limits.get(key),n=prev?.bucket===bucket?prev.n+1:1
 limits.set(key,{bucket,n})
 if(n>({order:15,feedback:8,rating:8,event:180,manage:90}[route]||150))throw error('Wait a minute and try again.',429)
}
async function execute(store,route,x,auth){
 if(route==='dashboard'){
  const data=await Promise.all(names.map(key=>store.get(key,{type:'json'})))
  return run(Object.assign({},...data),route,x,auth)
 }
 const key=['config','event'].includes(route)?'activity':['feedback','rating'].includes(route)?'reviews':'orders'
 for(let attempt=0;attempt<6;attempt++){
  const entry=await store.getWithMetadata(key,{type:'json'})
  const data=entry?.data||{}
  const result=run(data,route,x,auth)
  if(!updates.has(route))return result
  if(key==='activity'){
   const rows=Object.entries(data)
   for(const [id,e] of rows)if(e.time<Date.now()-90*86400000)delete data[id]
   if(rows.length>5000)for(const [id] of rows.sort((a,b)=>a[1].time-b[1].time).slice(0,-5000))delete data[id]
  }
  const saved=await store.setJSON(key,data,entry?{onlyIfMatch:entry.etag}:{onlyIfNew:true})
  if(saved.modified)return result
  await new Promise(resolve=>setTimeout(resolve,25+Math.random()*80))
 }
 throw error('Another update is in progress. Refresh and retry.',409)
}
export function createHandler({store,env,verify=googleUser,sql}){
 return async function handle(req,context){
  const headers={'Cache-Control':'private, no-store','Content-Type':'application/json','Vary':'Origin'}
  const send=(payload,status=200)=>new Response(JSON.stringify(payload),{status,headers})
  try{
   const url=new URL(req.url),route=url.pathname.split('/').pop()
   const origin=req.headers.get('Origin'),customer=env.MENU_ORIGIN||'https://enjoycafeke.netlify.app'
   const staff=staffRoutes.includes(route)
   if(!staff&&!customerRoutes.includes(route))return send({error:'Unknown route'},404)
   if(staff?origin!==url.origin:origin!==customer)return send({error:'Site not authorised'},403)
   if(!staff){
    headers['Access-Control-Allow-Origin']=customer
    headers['Access-Control-Allow-Headers']='Content-Type'
    headers['Access-Control-Allow-Methods']='POST, OPTIONS'
    headers['Access-Control-Max-Age']='600'
   }
   if(req.method==='OPTIONS')return new Response(null,{headers,status:204})
   if(req.method!=='POST'||req.headers.get('Content-Type')?.split(';')[0]!=='application/json')return send({error:'Use JSON POST'},405)
   throttle(context.ip,route)
   const raw=await req.text()
   if(raw.length>20000)return send({error:'Request too large'},413)
   const x=JSON.parse(raw)
   if(!x||typeof x!=='object'||Array.isArray(x))return send({error:'Invalid input'},400)
   const google=env.GOOGLE_CLIENT_ID?.trim()||''
   const allowed=(env.STAFF_EMAILS||'').toLowerCase().split(',').map(x=>x.trim()).filter(Boolean)
   if(route==='signin')return send({google:allowed.length?google:''})
   const auth={google,mpesa:env.MPESA_INSTRUCTIONS||''}
   if(staff||route==='rating'){
    if(!google)throw error('Google sign-in has not been configured.',503)
    const token=staff?req.headers.get('Authorization')?.match(/^Bearer (.+)$/)?.[1]:x.credential
    if(!token)throw error('Sign in to continue.',401)
    const user=await verify(token,google)
    if(staff&&!allowed.includes(user.email))throw error('This account is not authorised.',403)
    if(staff)auth.actor=user.email
    else auth.subject=user.subject
   }
   if(route==='order'&&(!allowed.length||!google))return send({error:'Branch ordering is not enabled.'},503)
   return send(await (sql?sql(route,x,auth):execute(store(),route,x,auth)))
  }catch(e){
   if(e.codeHTTP)return send({error:e.message},e.codeHTTP)
   if(e instanceof SyntaxError||e instanceof TypeError)return send({error:'Request could not be processed'},400)
   return send({error:'Service unavailable. Please retry.'},503)
  }
 }
}
