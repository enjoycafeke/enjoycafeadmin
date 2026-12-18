export async function metrics(q,args){
 const scoped=" where ($1='' or branch=$1) and time >= $2 "
 const filter=scoped+" and state<>'Cancelled' and cafe.access_level(branch)<>'rider' "
 const group=async sql=>(await q(sql+' group by 1 order by 2 desc',args)).map(r=>[r.k,Number(r.n)])
 const [money]=await q("select coalesce(sum(amount) filter(where kind='payment'),0)::text gross,coalesce(sum(amount) filter(where kind='refund'),0)::text refunds from cafe.ledger"+scoped,args)
 const [activity]=await q("select count(*) total,count(*) filter(where state<>'Completed') pending from cafe.orders"+filter,args)
 const [stars]=await q("select count(stars) ratings,round(avg(stars),1)::text score from cafe.reviews"+scoped,args)
 const daily=await group("select (time+10800000)/86400000 k,sum(amount) n from cafe.ledger"+scoped+" and kind='payment' and time>=extract(epoch from now())*1000-1296000000")
 const mix=await group("select kind k,count(*) n from cafe.orders"+filter)
 const units=await group("select l.dish k,sum(l.n) n from cafe.lines l join (select id from cafe.orders"+filter+") s on s.id=l.order_id")
 const views=await group("select dish k,count(*) n from cafe.events"+scoped+" and action='View'")
 return {...money,...activity,...stars,daily:Object.fromEntries(daily),mix,units,views}
}
