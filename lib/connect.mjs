import pg from 'pg'
import {branches} from './catalog.mjs'
pg.types.setTypeParser(20,Number)
export function options(url,local=false){
 const uri=new URL(url)
 if(uri.search||local&&uri.hostname!=='127.0.0.1')throw Error('Use a plain connection URL without options')
 const ca=process.env.DB_CA
 return {connectionString:uri.href,connectionTimeoutMillis:6000,ssl:local?false:{rejectUnauthorized:true,...(ca?{ca:ca.replaceAll('\\n','\n')}:{})}}
}
export function connect(url,max=8,local=false){
 const pool=new pg.Pool({...options(url,local),max,idleTimeoutMillis:15000})
 pool.on('error',e=>console.error('Pool',e.code))
 const check=async()=>{
 const {rows:[r]}=await pool.query("select current_user as who,rolbypassrls or rolsuper as elevated,(select count(*) from cafe.branches) n from pg_roles where rolname=current_user")
 if(r.who!=='cafe_api'||r.elevated||r.n!==branches.length)throw Error('Runtime role or branch mismatch')
 }
 return {pool,check}
}
