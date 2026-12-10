const fields = {
  'Order ID':'orderId', Ticket:'ticket', Instrument:'symbol', Direction:'direction',
  Amount:'lots','Open Price':'entry','Close Price':'exit','Close Reason':'close reason',
  'Profit/Loss':'pnl','Price Move (%)':'priceMove',Swaps:'swap',Swap:'swap',
  Commission:'commission',Type:'orderType','Take Profit/Stop Loss':'targets',
  'Time Opened':'opened','Time Closed':'closed','Server Time Opened':'serverOpened',
  'Server Time Closed':'serverClosed'
};
const lookup = new Map(Object.entries(fields).map(([label,key])=>[label.toLowerCase(),key]));
const escaped = Object.keys(fields).sort((a,b)=>b.length-a.length).map(s=>s.replace(/[.*+?^$\u007b\u007d()|[\]\\]/g,'\\$&')).join('|');
const matcher = ()=>new RegExp('(?:^|[\\r\\n][ \\t]*)('+escaped+')[ \\t]*(?::[ \\t]*|(?=\\r?\\n|$))|[ \\t]+('+escaped+')[ \\t]*:[ \\t]*','gi');
const header = /^[ \t]*\S+[ \t]+[0-9.,]+[ \t]+Lots?(?:\(s\))?[ \t]+(?:[+\-−]\s*)?(?:USD|INR|EUR|GBP|[$₹€£])?[ \t]*(?:[+\-−]\s*)?[0-9.,]+[ \t]*$/gim;
const numeric = /^(?:[+\-−]\s*)?(?:(?:USD|INR|EUR|GBP|[$₹€£])\s*)?(?:[+\-−]\s*)?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?(?:\s*(?:Lots?(?:\(s\))?|%|USD|INR|EUR|GBP))?$/i;
function number(value){
  const s=String(value??'').trim();
  if(!numeric.test(s))return undefined;
  const n=Number(s.replace(/USD|INR|EUR|GBP|Lots?(?:\(s\))?|[%,$₹€£\s]/gi,'').replace('−','-'));
  return Number.isFinite(n)?String(n):undefined;
}
function timestamp(value,label){
  const s=value.trim();
  const iso=s.match(/^(\d{4})[-/](\d{2})[-/](\d{2})(?:T|,?\s+)(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?$/i);
  const dmy=s.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4}|\d{2}),?\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?$/i);
  if(!iso&&!dmy)throw Error('Invalid '+label+' timestamp.');
  const m=iso||dmy;let y=Number(m[iso?1:3]),mo=Number(m[2]),d=Number(m[iso?3:1]),h=Number(m[4]),min=Number(m[5]),sec=Number(m[6]??0);
  if(!iso&&m[3].length===2)y+=2000;
  if(m[7]){
    if(h<1||h>12)throw Error('Invalid '+label+' timestamp.');
    h=h%12+(m[7].toUpperCase()==='PM'?12:0);
  }
  const max=[31,(y%4===0&&(y%100!==0||y%400===0))?29:28,31,30,31,30,31,31,30,31,30,31][mo-1];
  if(y<1900||!max||d<1||d>max||h>23||min>59||sec>59)throw Error('Invalid '+label+' timestamp.');
  const p=n=>String(n).padStart(2,'0');
  return y+'-'+p(mo)+'-'+p(d)+'T'+p(h)+':'+p(min)+(m[6]!==undefined?':'+p(sec):'');
}
function parseOne(text){
  const matches=[...text.matchAll(matcher())],values={};
  for(let i=0;i<matches.length;i++){
    const m=matches[i],key=lookup.get((m[1]||m[2]).toLowerCase());
    if(Object.hasOwn(values,key))throw Error('Repeated XM field: '+(m[1]||m[2])+'.');
    values[key]=text.slice(m.index+m[0].length,matches[i+1]?.index??text.length).trim();
  }
  const out={source:'XM',importText:text.trim(),warnings:[]};
  for(const k of ['symbol','close reason','ticket','orderId','orderType'])if(values[k])out[k]=values[k];
  for(const k of ['lots','entry','exit','pnl','swap','commission','priceMove']){
    const n=number(values[k]);if(n!==undefined)out[k]=n;else if(values[k]&&!/^[-–—]$/.test(values[k]))out.warnings.push('Unrecognized '+k+' value.');
  }
  if(/^(buy|sell)$/i.test(values.direction||''))out.direction=values.direction.toLowerCase()==='buy'?'Buy':'Sell';
  if(values.targets){const [tp,sl]=values.targets.split('/');out.TP=number(tp)??'';out.SL=number(sl)??'';}
  for(const [k,label] of [['opened','opening'],['closed','closing'],['serverOpened','server opening'],['serverClosed','server closing']]){
    if(values[k])out[k]=timestamp(values[k],label);
  }
  if(!out.symbol||!out.direction||out.entry===undefined||out.exit===undefined||out.pnl===undefined)throw Error('Could not find all core trade details. Copy the complete XM trade, including labels and values.');
  if(out.opened)out.date=out.opened.slice(0,10);
  else out.warnings.push('Opening time missing.');
  if(out.closed)out.realizedDate=out.closed.slice(0,10);
  else out.warnings.push('Closing time missing; realised P&L date is unknown.');
  if(out.opened&&out.closed&&out.closed<out.opened)throw Error('Closing time is before opening time.');
  if(!out.ticket&&!out.orderId)out.warnings.push('No order or ticket ID; automatic duplicate detection is unavailable.');
  if(out.lots===undefined)out.warnings.push('Position size missing.');
  return out;
}
function splitBlocks(input){
  const text=String(input??'').trim();
  if(!text)return [];
  const headings=[...text.matchAll(header)].map(x=>x.index);
  if(headings.length>1&&headings[0]===0)return headings.map((start,i)=>text.slice(start,headings[i+1]??text.length).trim());
  const ms=[...text.matchAll(matcher())];
  const key=m=>lookup.get((m[1]||m[2]).toLowerCase());
  const seen=new Set(),starts=[0];
  for(const m of ms){
    if(['orderId','ticket','symbol'].includes(key(m))&&seen.has(key(m))&&seen.has('symbol')){
      starts.push(m.index);seen.clear();
    }
    seen.add(key(m));
  }
  return starts.map((start,i)=>text.slice(start,starts[i+1]??text.length).trim()).filter(Boolean);
}
export function parseXMTrades(input){
  const blocks=splitBlocks(input);
  const trades=[],errors=[];
  blocks.forEach((block,i)=>{
    try{trades.push(parseOne(block));}
    catch(e){errors.push({index:i+1,message:e.message});}
  });
  if(!blocks.length)errors.push({index:1,message:'Paste a completed XM trade.'});
  return {trades,errors};
}
export function parseXM(input){
  const {trades,errors}=parseXMTrades(input);
  if(trades.length+errors.length>1)throw Error('Paste only one trade in the editor, or use Quick XM Import for a batch.');
  if(errors.length)throw Error(errors[0].message);
  return trades[0];
}
const clean=x=>String(x??'').trim();
export function findXMDuplicate(trades,candidate,ignoreId){
  const ticket=clean(candidate.ticket),orderId=clean(candidate.orderId);
  if(!ticket&&!orderId)return undefined;
  return trades.find(existing=>{
    if(ignoreId!=null&&existing.id===ignoreId)return false;
    if(clean(existing.accountId)!==clean(candidate.accountId))return false;
    if(clean(existing.source||'XM').toUpperCase()!==clean(candidate.source||'XM').toUpperCase())return false;
    const otherTicket=clean(existing.ticket),otherOrder=clean(existing.orderId);
    // Different execution tickets can legitimately belong to one order.
    if(ticket&&otherTicket)return ticket===otherTicket;
    return !!orderId&&orderId===otherOrder;
  });
}
