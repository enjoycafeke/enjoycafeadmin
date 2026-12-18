import {getStore} from '@netlify/blobs'
import {createHandler} from '../../lib/service.mjs'
import {relational} from '../../lib/postgres.mjs'
import {connect} from '../../lib/connect.mjs'
export const config={path:'/api/:route'}
const env=process.env
let sql
if(env.CAFE_STORAGE==='postgres'){
 const {pool,check}=connect(env.DATABASE_URL,2)
 const ready=check()
 const execute=relational(pool)
 sql=async(...args)=>{await ready;return execute(...args)}
}else if(env.CAFE_STORAGE&&env.CAFE_STORAGE!=='blobs')throw Error('Unknown storage')
export default createHandler({env,sql,store:()=>getStore({name:'enjoy-operations-v1',consistency:'strong'})})
