// Monetary sums use fixed-point decimal integers. Ratios are returned unrounded.
const SCALE=100000000n;
export const parseAmount=raw=>{
  if(typeof raw!=='number'&&typeof raw!=='string')throw new TypeError('A decimal amount is required.');
  const value=String(raw).trim(),m=value.match(/^([+-]?)(\d+)(?:\.(\d{1,8}))?$/);
  if(!m)throw new TypeError('Amount must be a decimal with at most eight places.');
  const amount=BigInt(m[2])*SCALE+BigInt((m[3]??'').padEnd(8,'0'));
  return m[1]==='-'?-amount:amount;
};
export const displayAmount=raw=>{
  const value=raw<0n?-raw:raw;
  const fraction=String(value%SCALE).padStart(8,'0').replace(/0+$/,'');
  return (raw<0n?'-':'')+String(value/SCALE)+(fraction?'.'+fraction:'');
};
const sum=values=>values.reduce((a,b)=>a+b,0n);
const pct=(n,d)=>d>0n?100*Number(n)/Number(d):null;
const optionalCost=value=>value==null?0n:parseAmount(value);
const currencyCode=value=>typeof value==='string'&&/^[A-Z]{3}$/.test(value)?value:null;
function dateTime(value){
  if(typeof value==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/.test(value)){
    const day=value.slice(0,10),calendar=new Date(day+'T00:00:00Z');
    if(Number.isFinite(+calendar)&&calendar.toISOString().slice(0,10)===day){
      const utc=Date.parse(value);if(Number.isFinite(utc))return utc;
    }
  }
  throw new TypeError('An ISO timestamp with an explicit timezone is required.');
}
export function realizedAmount(trade){
  if(trade.pnlBasis==='net')return parseAmount(trade.pnl);
  if(trade.pnlBasis==='gross'){
    // Trading fees use positive costs and allow negative rebates or swap credits.
    return parseAmount(trade.pnl)-sum([trade.commissionCost,trade.swapCost,trade.otherTradingCost].map(optionalCost));
  }
  return null; // Never infer how an imported gross/net figure was calculated.
}
export function splitCurrency(rows){
  const out=new Map();
  for(const row of rows){
    const key=currencyCode(row.currency)??null;
    if(!out.has(key))out.set(key,[]);
    out.get(key).push(row);
  }
  return out;
}
export function tradeStatistics(trades){
  const groups=splitCurrency(trades);
  if(groups.size>1||groups.has(null))throw new TypeError('Calculate only a single known currency at a time.');
  const values=trades.map(realizedAmount),known=values.filter(x=>x!==null),n=known.length;
  const wins=known.filter(x=>x>0n),losses=known.filter(x=>x<0n);
  const profit=sum(wins),loss=-sum(losses),pnl=profit-loss;
  return {closedWithKnownPnl:n,unknownPnl:values.length-n,wins:wins.length,losses:losses.length,
    breakEven:n-wins.length-losses.length,netPnl:displayAmount(pnl),grossProfit:displayAmount(profit),
    grossLoss:displayAmount(loss),winRate:n?100*wins.length/n:null,
    profitFactor:loss?Number(profit)/Number(loss):(profit?Infinity:null),
    expectancy:n?Number(pnl)/Number(SCALE)/n:null};
}
export function accountPeriod({currency,openingBalance,start,end,events=[]}){
  if(!currencyCode(currency))throw new TypeError('Set the account currency first.');
  const begin=dateTime(start),finish=dateTime(end);
  if(begin>=finish)throw new RangeError('Period end must be after its start.');
  const balanceStart=parseAmount(openingBalance);
  let deposits=0n,withdrawals=0n,pnl=0n,charges=0n,knownImpact=0n,peak=balanceStart,drawdown=0n,drawdownPct=0,unknown=0,externalCount=0;
  let weighted=0n;
  const inPeriod=events.map(event=>({event,at:dateTime(event.at)})).filter(x=>x.at>=begin&&x.at<finish).sort((a,b)=>a.at-b.at);
  for(const {event,at} of inPeriod){
    if(event.currency!==currency)throw new TypeError('Do not combine different account currencies.');
    if(event.type==='deposit'||event.type==='withdrawal'){
      const amount=parseAmount(event.amount);
      if(amount<0n)throw new RangeError('Funding amounts must be non-negative.');
      if(event.type==='deposit')deposits+=amount;else withdrawals+=amount;
      if(amount!==0n)externalCount++;
      weighted+=(event.type==='deposit'?amount:-amount)*BigInt(finish-at);
    }else if(event.type==='fee'){
      const amount=parseAmount(event.amount);
      // Only separately posted non-trading charges belong here.
      if(event.classification!=='non-trading')throw new TypeError('A ledger fee must be classified as non-trading.');
      charges+=amount;knownImpact-=amount;
    }else if(event.type==='trade'){
      const amount=realizedAmount(event);
      if(amount===null){unknown++;continue;}
      pnl+=amount;knownImpact+=amount;
    }else throw new TypeError('Unknown ledger event.');
    const adjusted=balanceStart+knownImpact;
    if(adjusted>peak)peak=adjusted;
    if(peak-adjusted>drawdown)drawdown=peak-adjusted;
    if(peak>0n)drawdownPct=Math.max(drawdownPct,pct(peak-adjusted,peak));
  }
  const duration=BigInt(finish-begin);
  const ending=balanceStart+deposits-withdrawals+pnl-charges;
  return {
    currency,openingBalance:displayAmount(balanceStart),endingBalance:unknown?null:displayAmount(ending),
    deposits:displayAmount(deposits),withdrawals:displayAmount(withdrawals),separateCharges:displayAmount(charges),
    netTradingPnl:unknown?null:displayAmount(pnl),unknownPnl:unknown,
    tradingReturnPercent:unknown||externalCount?null:pct(pnl,balanceStart),
    accountPerformanceMethod:externalCount?'Modified Dietz':'Simple (no deposits or withdrawals)',
    accountPerformancePercent:unknown?null:externalCount?pct((pnl-charges)*duration,balanceStart*duration+weighted):pct(pnl-charges,balanceStart),
    drawdown:unknown?null:displayAmount(drawdown),drawdownPercent:unknown||balanceStart<=0n?null:drawdownPct
  };
}
// Each boundary has verified valuations immediately before and after flows.
// Do not produce a TWR figure when any required valuation is missing.
export function timeWeightedReturn(segments){
  if(!segments.length)return null;
  let growth=1,expectedCurrency;
  for(const {start,end,currency} of segments){
    const code=currencyCode(currency);
    if(!code||(expectedCurrency&&code!==expectedCurrency)||start==null||end==null)return null;
    expectedCurrency=code;
    const a=parseAmount(start),b=parseAmount(end);
    if(a<=0n||b<0n)return null;
    growth*=Number(b)/Number(a);
  }
  return (growth-1)*100;
}
