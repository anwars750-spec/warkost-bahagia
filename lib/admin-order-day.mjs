const clock = new Intl.DateTimeFormat("en-CA", {
  timeZone:"Asia/Jakarta", year:"numeric",month:"2-digit",day:"2-digit",
});
export function jakartaOrderDayKey(now = new Date()) {
  const p = Object.fromEntries(clock.formatToParts(now).map(({type,value})=>[type,value]));
  return p.year+"-"+p.month+"-"+p.day;
}
export function jakartaOrderBounds(now = new Date()) {
  const start=new Date(jakartaOrderDayKey(now)+"T00:00:00+07:00").getTime();
  const sql=(time)=>new Date(time).toISOString().slice(0,19).replace("T"," ");
  return [sql(start),sql(start+86400000)];
}
export function scopedAdminOrderRoute(scope,before=null) {
  return "orders?scope="+(scope==="history"?"history":"operations")+(before===null?"":"&before="+encodeURIComponent(String(before)));
}
const terminal = "o.status IN ('DELIVERED','CANCELLED')";
const terminalAt = "(COALESCE((SELECT MAX(e.created_at) FROM order_events e WHERE e.order_id=o.id AND e.next_status=o.status),CASE WHEN o.status='DELIVERED' THEN d.delivered_at ELSE NULL END,o.created_at))";
export function adminOrderDayScope(scope, now=new Date()) {
  if (scope!=="operations"&&scope!=="history") return {sql:"",params:[]};
  const [from,until]=jakartaOrderBounds(now);
  return scope==="history"
    ? {sql:" AND "+terminal+" AND "+terminalAt+"<?",params:[from]}
    : {sql:" AND (NOT ("+terminal+") OR ("+terminalAt+">=? AND "+terminalAt+"<?))",params:[from,until]};
}
