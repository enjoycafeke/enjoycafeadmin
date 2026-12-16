import {getStore} from '@netlify/blobs'
import {createHandler} from '../../lib/service.mjs'
export const config={path:'/api/:route'}
export default createHandler({
 env:process.env,
 store:()=>getStore({name:'enjoy-operations-v1',consistency:'strong'})
})
