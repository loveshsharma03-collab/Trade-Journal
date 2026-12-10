import {validDay,settlementDay} from './v2-calendar.mjs';
import {tradeStatistics,realizedAmount} from './v2-ledger.mjs';
export const PERIODS=['Weekly','Monthly','Quarterly','Half-yearly','Yearly','All time','Custom'];
export const TABS=['Overview','P&L Analysis','Time & Sessions','Strategies & Instruments','Psychology','Risk & Execution','Goals & Progress'];
const ymd=d=>d.toISOString().slice(0,10);
export function plusDays(day,n){
  if(!validDay(day))throw new RangeError('Choose a valid report date.');
  const d=new Date(day+'T00:00:00Z');d.setUTCDate(d.getUTCDate()+n);return ymd(d);
}
export function periodRange(period,anchor,custom={}){
  if(!validDay(anchor)||!PERIODS.includes(period))throw new RangeError('Choose a valid reporting period.');
  if(period==='Custom'){
    if(!validDay(custom.from)||!validDay(custom.to)||custom.from>custom.to)throw new RangeError('Choose a valid start and end date.');
    return {from:custom.from,to:custom.to};
  }
  if(period==='All time')return {from:'1900-01-01',to:anchor};
  const [y,m]=anchor.split('-').map(Number);
  if(period==='Weekly'){const dow=new Date(anchor+'T00:00:00Z').getUTCDay();const from=plusDays(anchor,-((dow+6)%7));return {from,to:plusDays(from,6)};}
  const step={Monthly:1,Quarterly:3,'Half-yearly':6,Yearly:12}[period];
  const beginning=Math.floor((m-1)/step)*step;
  return {from:ymd(new Date(Date.UTC(y,beginning,1))),to:ymd(new Date(Date.UTC(y,beginning+step,0)))};
}
export const movePeriod=(period,anchor,direction,custom)=>{
  if(!['All time','Custom'].includes(period)){
    const r=periodRange(period,anchor,custom);
    return direction<0?plusDays(r.from,-1):plusDays(r.to,1);
  }
  return anchor;
};
const names=value=>Array.isArray(value)?[...new Set(value.filter(v=>typeof v==='string'&&v))]:[];
const withCurrency=(trade,accounts)=>{
  const currency=accounts.find(a=>a.id===trade.accountId)?.currency;
  return {...trade,currency:trade.currency&&currency&&trade.currency!==currency?null:(trade.currency||currency||null)};
};
export function selectAnalytics(trades,accounts,range,filters={}){
  return trades.flatMap(t=>{
    const day=settlementDay(t);
    if(!day||day<range.from||day>range.to||
        (filters.account&&t.accountId!==filters.account)||
        (filters.symbol&&t.symbol!==filters.symbol)||
        (filters.session&&t.session!==filters.session)||
        (filters.strategy&&!names(t.Strategies).includes(filters.strategy)))return [];
    const item=withCurrency(t,accounts);
    return !filters.currency||item.currency===filters.currency?[item]:[];
  });
}
export function metricsByCurrency(trades){
  const groups=new Map();let unknown=0;
  for(const t of trades){
    let classified=false;
    try{classified=/^[A-Z]{3}$/.test(t.currency||'')&&realizedAmount(t)!==null;}catch{}
    if(!classified){unknown++;continue;}
    if(!groups.has(t.currency))groups.set(t.currency,[]);
    groups.get(t.currency).push(t);
  }
  return {byCurrency:[...groups].sort(([a],[b])=>a.localeCompare(b)).map(([currency,rows])=>({currency,...tradeStatistics(rows)})),unknown};
}
export function groupedMetrics(trades,keys){
  const result=new Map();
  for(const t of trades)for(const key of new Set(keys(t).filter(Boolean))){
    if(!result.has(key))result.set(key,[]);
    result.get(key).push(t);
  }
  return [...result].map(([label,rows])=>({label,count:rows.length,...metricsByCurrency(rows)})).sort((a,b)=>b.count-a.count||a.label.localeCompare(b.label));
}
const quoted=v=>'"'+String(v??'').replaceAll('"','""')+'"';
const safeCell=v=>typeof v==='string'&&/^[=+@-]/.test(v)&&!/^[-+]?\d+(\.\d+)?$/.test(v)?"'"+v:v;
export function periodCsv(report,range){
  const rows=[['From','Through','Currency','Classified closed trades','Net Trading P&L','Wins','Losses','Break-even','Win rate %','Unclassified trades in period']];
  if(!report.byCurrency.length)rows.push([range.from,range.to,'',0,'','','','','',report.unknown]);
  for(const b of report.byCurrency)rows.push([range.from,range.to,b.currency,b.closedWithKnownPnl,b.netPnl,b.wins,b.losses,b.breakEven,b.winRate,report.unknown]);
  return rows.map(row=>row.map(v=>quoted(safeCell(v))).join(',')).join('\r\n')+'\r\n';
}
export {names as analyticsTags};
