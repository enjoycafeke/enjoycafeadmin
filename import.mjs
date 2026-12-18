import pg from 'pg'
import fs from 'node:fs'
import {parse} from 'csv-parse/sync'
import {options} from './lib/connect.mjs'
import {persist,extra} from './lib/postgres.mjs'
const c=new pg.Client(options(process.env.MIGRATION_URL))
await c.connect()
const commit=process.argv[2]==='apply'
let total=0
try{
 await c.query('begin')
 await c.query('lock table cafe.orders,cafe.reviews,cafe.events,cafe.form_archive in share row exclusive mode')
 if((await c.query('select from cafe.branches where accepting')).rowCount)throw Error('Close ordering before importing')
 for(const group of ['orders','activity','reviews']){
 const file='private/'+group+'.json'
 if(!fs.existsSync(file))continue
 const data=JSON.parse(fs.readFileSync(file,'utf8'))
 if(!data||typeof data!=='object'||Array.isArray(data))throw Error('Expected keyed export')
 for(const [key,v] of Object.entries(data)){
 if(group==='orders'){
 if(v.type!=='order'||key!==v.id||!v.history.length||v.food!==v.items.reduce((a,i)=>a+i.n*i.price,0)||!!v.paid!==!!v.payment)throw Error('Invalid order')
 await persist(c,v)
 }else{
 if(!(group==='activity'?v.type==='event':['rating','feedback'].includes(v.type)))throw Error('Unexpected export')
 if((await c.query(group==='activity'?'select from cafe.events where event_key=$1':'select from cafe.reviews where review_key=$1',[key])).rowCount)throw Error('Previously imported row')
 await extra(c,key,v)
 }
 total++
 }
 }
 if(fs.existsSync('private/forms.csv')){
 const rows=parse(fs.readFileSync('private/forms.csv'),{bom:true,skip_empty_lines:true,columns:h=>h.map(x=>x.toLowerCase().trim().replaceAll(' ','_'))})
 for(const r of rows){
 const values=[r.id||r.submission_id||r.reference,r.branch?.trim().toLowerCase(),r.created_at||r.created||r.date,r.reference,r.customer,r.phone,r.address,r.service,r.items,r['food-total']||r.food_total,r.payment,r.notes]
 if(!values[0]||!values[2]||!r.items||!r.phone)throw Error('Check CSV headers')
 await c.query('insert into cafe.form_archive(source_id,branch,received_at,reference,customer,phone,address,service,items,food_total,payment,notes) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)',values)
 total++
 }
 }
 if(!total)throw Error('No export rows')
 if(commit)await c.query("select setval('cafe.prep_seq',greatest((select last_value from cafe.prep_seq),(select max(sequence) from cafe.orders),1))")
 console.table((await c.query("select branch,kind,count(*) entries,sum(amount) kes from cafe.ledger group by 1,2")).rows)
 await c.query(commit?'commit':'rollback')
 console.log(total,commit?'rows imported':'rows validated and rolled back')
}finally{await c.end()}
