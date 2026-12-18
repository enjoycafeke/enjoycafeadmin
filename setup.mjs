import pg from 'pg'
import fs from 'node:fs'
import {randomBytes} from 'node:crypto'
import {options} from './lib/connect.mjs'
const env=process.env
const mode=process.argv[2]
const root=new pg.Client(options(env.MIGRATION_URL))
const accounts=JSON.parse(fs.readFileSync('private/staff.json','utf8'))
if(!Array.isArray(accounts)||!accounts.some(x=>x.role==='owner'))throw Error('Owner required')
await root.connect()
try{
 await root.query('begin')
 let url
 if(mode==='init'){
 const sql=fs.readFileSync('schema.sql','utf8')
 if(!/commit;\s*$/i.test(sql))throw Error('Unexpected SQL')
 await root.query(sql.replace(/^begin;$/m,'').replace(/commit;\s*$/i,''))
 const pw=randomBytes(32).toString('hex')
 await root.query("alter role cafe_api password '"+pw+"'")
 url=new URL(env.MIGRATION_URL)
 url.username=url.username.replace(/^postgres(?=\.|$)/,'cafe_api')
 if(!/^cafe_api(\.|$)/.test(url.username))throw Error('Use the postgres migration account')
 url.password=pw
 }else if(!['staff','open','pause'].includes(mode))throw Error('Use init, staff, open or pause')
 if(['init','staff'].includes(mode)){
 await root.query('update cafe.staff set active=false')
 for(const {email,branch,role} of accounts){
 if(!/^[^\s@,]+@[^\s@,]+$/.test(email))throw Error('Invalid staff email')
 await root.query('insert into cafe.staff(email,branch,role) values(lower($1),$2,$3) on conflict(email,branch) do update set role=excluded.role,active=true',[email,branch,role])
 }
 }
 if(['open','pause'].includes(mode)){
 const b=process.argv[3]
 const result=await root.query("update cafe.branches b set accepting=$1 where branch=$2 and ($1=false or exists(select from cafe.staff s where s.branch=b.branch and s.active and s.role in ('manager','owner')))",[mode==='open',b])
 if(!result.rowCount)throw Error('Unknown branch or missing manager')
 }
 if(url)fs.writeFileSync('private/runtime.env','DATABASE_URL='+url.href+'\nSTAFF_EMAILS='+[...new Set(accounts.map(x=>x.email))].join(',')+'\n',{flag:'wx',mode:0o600})
 await root.query('commit')
 console.log('Completed',mode)
}finally{await root.end()}
