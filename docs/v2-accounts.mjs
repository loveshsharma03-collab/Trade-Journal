import {accountPeriod,parseAmount,displayAmount} from './v2-ledger.mjs';
import {validDay,settlementDay} from './v2-calendar.mjs';

const markets=['Forex','Indian stocks','Crypto','Futures','Other'];
const text=(value,limit)=>String(value??'').trim().slice(0,limit);
const amount=(raw,name,{optional=false,nonzero=false}={})=>{
  if(optional&&!text(raw,40))return null;
  let a;
  try{a=parseAmount(raw);}catch{throw new Error(name+' must be a decimal amount.');}
  if(a<0n||(nonzero&&a===0n))throw new Error(name+' must be '+(nonzero?'positive.':'non-negative.'));
  return displayAmount(a);
};
function currency(raw){
  const code=text(raw,10).toUpperCase();
  if(!/^[A-Z]{3}$/.test(code))throw new Error('Use a three-letter currency code, like USD or INR.');
  return code;
}
function dateFrom(value){
  if(!validDay(value))throw new Error('Choose a valid date.');
  return value;
}
export function istTimestamp(value){
  const m=String(value??'').match(/^(\d{4}-\d{2}-\d{2})T([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?$/);
  if(!m||!validDay(m[1]))throw new Error('Choose a valid IST date and time.');
  return m[1]+'T'+m[2]+':'+m[3]+':'+(m[4]||'00')+'+05:30';
}
const midnight=d=>dateFrom(d)+'T00:00:00+05:30';
function nextDay(d){
  const date=new Date(dateFrom(d)+'T00:00:00Z');date.setUTCDate(date.getUTCDate()+1);
  return date.toISOString().slice(0,10);
}
export function makeAccount(input,id){
  const name=text(input.name,90),broker=text(input.broker,60),market=text(input.market,40);
  if(!name||!broker||!markets.includes(market))throw new Error('Enter a broker and account name, and choose a market.');
  return {id,name,broker,market,currency:currency(input.currency),openingDate:dateFrom(input.openingDate),
    initialCapital:amount(input.initialCapital,'Initial capital'),accountType:text(input.accountType,50),
    brokerAccountRef:text(input.brokerAccountRef,80),leverage:text(input.leverage,30)};
}
export function makeLedgerEntry(input,account,id){
  if(!account)throw new Error('Choose a broker account.');
  const type=text(input.type,20);
  if(!['deposit','withdrawal','fee'].includes(type))throw new Error('Choose a transaction type.');
  const at=istTimestamp(input.at);
  if(at.slice(0,10)<account.openingDate)throw new Error('A transaction cannot predate the account opening.');
  const originalCurrency=type==='fee'?account.currency:currency(input.originalCurrency||account.currency);
  return {id,accountId:account.id,at,type,currency:account.currency,
    amount:amount(input.amount,'Actual account amount',{nonzero:true}),
    originalCurrency,grossAmount:amount(input.grossAmount,'Gross amount',{optional:true,nonzero:true}),
    receivedAmount:amount(input.receivedAmount,'Amount received',{optional:true}),
    referenceRate:amount(input.referenceRate,'Reference rate',{optional:true,nonzero:true}),
    conversionFee:amount(input.conversionFee,'Conversion fee',{optional:true}),
    brokerFee:amount(input.brokerFee,'Broker fee',{optional:true}),
    tax:amount(input.tax,'Tax',{optional:true}),classification:type==='fee'?'non-trading':null,
    method:text(input.method,60),reference:text(input.reference,120),notes:text(input.notes,600)};
}
export function fundingBreakdown(entry){
  if(entry.type==='fee')return null;
  const decimal=x=>x==null?null:Number(x);
  const gross=decimal(entry.grossAmount),net=decimal(entry.amount),rate=entry.originalCurrency===entry.currency?1:decimal(entry.referenceRate);
  const received=decimal(entry.receivedAmount);
  const parts=[entry.conversionFee,entry.brokerFee,entry.tax];
  const known=parts.some(x=>x!==null)?parts.reduce((a,b)=>a+(decimal(b)||0),0):null;
  const expected=gross&&rate?gross*rate:null,delta=expected===null?null:entry.type==='deposit'?expected-net:net-expected;
  return {expected,delta,known,unexplained:delta===null||known===null?null:delta-known,effective:entry.type==='deposit'&&gross?net/gross:entry.type==='withdrawal'&&received?net/received:null};
}
function eventsFor(account,trades,entries){
  const events=entries.filter(x=>x.accountId===account.id);
  for(const t of trades){
    if(t.accountId!==account.id)continue;
    const day=settlementDay(t);
    if(!day)continue;
    const close=String(t.closed||'');
    const at=close.slice(0,10)===day?istTimestamp(close):midnight(day);
    if(t.currency&&t.currency!==account.currency)events.push({type:'trade',at,currency:account.currency,pnlBasis:null});
    else events.push({...t,type:'trade',at,currency:account.currency});
  }
  return events;
}
export function accountSummary(account,trades,entries,through){
  const end=midnight(nextDay(through)),start=midnight(account.openingDate);
  if(end<=start)return null;
  return accountPeriod({currency:account.currency,openingBalance:account.initialCapital,start,end,events:eventsFor(account,trades,entries)});
}
export function accountDaily(account,trades,entries,date){
  if(date<account.openingDate)return null;
  const start=midnight(date),end=midnight(nextDay(date)),events=eventsFor(account,trades,entries);
  const prior=date===account.openingDate?account.initialCapital:accountPeriod({currency:account.currency,openingBalance:account.initialCapital,
    start:midnight(account.openingDate),end:start,events}).endingBalance;
  if(prior===null)return null;
  return accountPeriod({currency:account.currency,openingBalance:prior,start,end,events});
}

export function accountRange(account,trades,entries,from,to){
  dateFrom(from);dateFrom(to);
  if(from>to||to<account.openingDate)return null;
  const first=from<account.openingDate?account.openingDate:from;
  const start=midnight(first),end=midnight(nextDay(to)),events=eventsFor(account,trades,entries);
  const prior=first===account.openingDate?account.initialCapital:accountPeriod({currency:account.currency,
    openingBalance:account.initialCapital,start:midnight(account.openingDate),end:start,events}).endingBalance;
  if(prior===null)return null;
  return accountPeriod({currency:account.currency,openingBalance:prior,start,end,events});
}
