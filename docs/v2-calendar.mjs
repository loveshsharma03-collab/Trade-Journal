import {displayAmount,parseAmount,realizedAmount} from './v2-ledger.mjs';

const YEAR_MIN=1900,YEAR_MAX=9999;
const pad=n=>String(n).padStart(2,'0');
export function validDay(value){
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;
  const y=Number(value.slice(0,4)),date=new Date(value+'T00:00:00Z');
  return y>=YEAR_MIN&&y<=YEAR_MAX&&Number.isFinite(+date)&&date.toISOString().slice(0,10)===value;
}
export function openingDay(t){
  const explicit=String(t.opened||'').slice(0,10);
  return validDay(explicit)?explicit:validDay(t.date)?t.date:null;
}
export function settlementDay(t){
  for(const value of [t.realizedDate,String(t.closed||'').slice(0,10)])if(validDay(value))return value;
  return null;
}
export function shiftMonth(day,delta){
  if(!validDay(day)||!Number.isInteger(delta))throw new RangeError('Invalid calendar month.');
  const [year,month]=day.split('-').map(Number);
  const next=new Date(Date.UTC(year,month-1+delta,1));
  if(next.getUTCFullYear()<YEAR_MIN||next.getUTCFullYear()>YEAR_MAX)return day.slice(0,7)+'-01';
  return next.toISOString().slice(0,10);
}
export function monthDays(day){
  if(!validDay(day))throw new RangeError('Invalid calendar month.');
  const [year,month]=day.split('-').map(Number),start=new Date(Date.UTC(year,month-1,1));
  const count=new Date(Date.UTC(year,month,0)).getUTCDate();
  return {offset:start.getUTCDay(),days:Array.from({length:count},(_,i)=>year+'-'+pad(month)+'-'+pad(i+1))};
}
export const matchingTrades=(trades,{account='',instrument=''}={})=>trades.filter(t=>
  (!account||(account==='unassigned'?!t.accountId:String(t.accountId)===account))&&
  (!instrument||String(t.symbol||'')===instrument));
const sortOpen=(a,b)=>String(a.opened||'').localeCompare(String(b.opened||''));
export function partitionDay(trades,day){
  const opened=trades.filter(t=>openingDay(t)===day).sort(sortOpen);
  const settled=trades.filter(t=>settlementDay(t)===day).sort(sortOpen);
  return {opened,settled,carryIn:settled.filter(t=>openingDay(t)!==day)};
}
export function settledTotals(trades,accounts=[]){
  let unknown=0;
  const currencyByAccount=new Map(accounts.map(a=>[String(a.id),a.currency]));
  const amounts=new Map();
  for(const t of trades){
    const accountCurrency=currencyByAccount.get(String(t.accountId));
    const currency=t.currency||accountCurrency;
    if(!/^[A-Z]{3}$/.test(currency||'')||(t.currency&&accountCurrency&&t.currency!==accountCurrency)){unknown++;continue;}
    let amount;
    try{amount=realizedAmount(t);}catch{amount=null;}
    if(amount===null){unknown++;continue;}
    amounts.set(currency,(amounts.get(currency)||0n)+amount);
  }
  const totals=[...amounts].sort(([a],[b])=>a.localeCompare(b)).map(([currency,n])=>({currency,amount:displayAmount(n)}));
  const sign=!trades.length?'empty':unknown||totals.length!==1?'unclassified':parseAmount(totals[0].amount)>0n?'profit':parseAmount(totals[0].amount)<0n?'loss':'even';
  return {totals,unknown,sign};
}
export function calendarMonth(trades,selected,accounts=[]){
  const {offset,days}=monthDays(selected);
  const openedByDay=new Map(),settledByDay=new Map();
  for(const t of trades){
    for(const [key,items] of [[openingDay(t),openedByDay],[settlementDay(t),settledByDay]])if(key){
      if(!items.has(key))items.set(key,[]);
      items.get(key).push(t);
    }
  }
  const cells=days.map(day=>{
    const opened=openedByDay.get(day)||[],settled=settledByDay.get(day)||[];
    return {day,opened:opened.length,closed:settled.length,...settledTotals(settled,accounts)};
  });
  const all=days.flatMap(day=>settledByDay.get(day)||[]);
  return {offset,cells,summary:{...settledTotals(all,accounts),closed:all.length,
    tradingDays:cells.filter(c=>c.opened||c.closed).length,profitableDays:cells.filter(c=>c.sign==='profit').length,
    losingDays:cells.filter(c=>c.sign==='loss').length}};
}
export function clockTime(value){
  const m=String(value??'').match(/T([01]\d|2[0-3]):([0-5]\d)/);
  if(!m)return '';
  const h=Number(m[1]);
  return (h%12||12)+':'+m[2]+(h>=12?' PM':' AM');
}
