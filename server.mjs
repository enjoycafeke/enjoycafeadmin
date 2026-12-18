import http from 'node:http'
import fs from 'node:fs'
import {connect} from './lib/connect.mjs'
import {createHandler} from './lib/service.mjs'
import {relational} from './lib/postgres.mjs'
import {branches} from './lib/catalog.mjs'
const env=process.env
const local=env.LOCAL_TEST==='yes'&&!env.RENDER
const origin=env.ADMIN_ORIGIN||env.RENDER_EXTERNAL_URL
for(const s of [origin,env.MENU_ORIGIN])if(!s||new URL(s).origin!==s||(!local&&!s.startsWith('https://')))throw Error('Configure exact HTTPS origins')
if(!env.GOOGLE_CLIENT_ID||!env.STAFF_EMAILS||!env.DATABASE_URL)throw Error('Missing environment settings')
const {pool,check}=connect(env.DATABASE_URL,8,local)
await check()
const handler=createHandler({env,sql:relational(pool)})
const types={html:'text/html; charset=utf-8',js:'text/javascript; charset=utf-8',css:'text/css',woff:'font/woff',jpg:'image/jpeg'}
const files=new Map(fs.readdirSync('public').filter(f=>types[f.split('.').pop()]).map(f=>['/'+f,fs.readFileSync('public/'+f)]))
const server=http.createServer(async(req,res)=>{
 res.setHeader('Cache-Control','no-store')
 res.setHeader('X-Content-Type-Options','nosniff')
 res.setHeader('X-Robots-Tag','noindex, nofollow')
 res.setHeader('Cross-Origin-Opener-Policy','same-origin-allow-popups')
 res.setHeader('X-Frame-Options','DENY')
 res.setHeader('Referrer-Policy','strict-origin-when-cross-origin')
 try{
 const path=req.url.split('?')[0]
 if(path==='/healthz'){await check();return res.end('ok')}
 if(/^\/api\/[a-z]+$/.test(path)){
 if(!['POST','OPTIONS'].includes(req.method))return res.writeHead(405).end()
 let n=0;const chunks=[]
 for await(const chunk of req){n+=chunk.length;if(n>24000)return res.writeHead(413).end();chunks.push(chunk)}
 const ip=req.headers['x-forwarded-for']?.split(',').at(-1).trim()||req.socket.remoteAddress
 const r=await handler(new Request(origin+path,{method:req.method,headers:req.headers,body:req.method==='POST'?Buffer.concat(chunks):undefined}),{ip})
 res.writeHead(r.status,Object.fromEntries(r.headers));return res.end(Buffer.from(await r.arrayBuffer()))
 }
 const key=path==='/'?'/index.html':path
 if(!files.has(key)||!['GET','HEAD'].includes(req.method))return res.writeHead(404).end()
 res.setHeader('Content-Type',types[key.split('.').pop()]);res.end(files.get(key))
 }catch(e){console.error('Request failed',e.code||e.name);res.writeHead(503).end()}
})
server.listen(Number(env.PORT||10000),local?'127.0.0.1':'0.0.0.0')
process.on('SIGTERM',()=>server.close(()=>pool.end()))
