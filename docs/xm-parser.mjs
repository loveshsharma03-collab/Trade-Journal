
export function parseXM(text){
 const labels=['Order ID','Ticket','Instrument','Direction','Amount','Open Price','Close Price','Close Reason','Profit/Loss','Price Move (%)','Swaps','Type','Take Profit/Stop Loss','Time Opened','Time Closed','Server Time Opened','Server Time Closed'];
 const pattern=labels.sort((a,b)=>b.length-a.length).map(s=>s.replace(/[.*+?^$()|[\]\\]/g,'\\$&')).join('|');
 const matches=[...text.matchAll(new RegExp('(?:^|\\s)('+pattern+')(?=\\s|:|$)\\s*:?\\s*','gi'))];
 const raw={};for(let i=0;i<matches.length;i++){let m=matches[i],k=m[1].toLowerCase();if(k in raw)throw Error('Paste only one trade at a time.');raw[k]=text.slice(m.index+m[0].length,matches[i+1]?.index??text.length).trim();}
 const out={};const get=k=>raw[k.toLowerCase()];
 const num=s=>{let v=String(s??'').replace(/,/g,'').replace(/−/g,'-').match(/[+-]?\s*\$?\s*\d+(?:\.\d+)?/);return v?String(Number(v[0].replace(/[\s$]/g,''))):undefined};
 for(const [label,key] of [['Instrument','symbol'],['Close Reason','close reason'],['Ticket','ticket']])if(get(label))out[key]=get(label);
 for(const [label,key] of [['Amount','lots'],['Open Price','entry'],['Close Price','exit'],['Profit/Loss','pnl']]){let n=num(get(label));if(n!==undefined)out[key]=n;}
 if(/^(buy|sell)$/i.test(get('Direction')||''))out.direction=get('Direction').toLowerCase()==='buy'?'Buy':'Sell';
 if(get('Take Profit/Stop Loss')){let [tp,sl]=get('Take Profit/Stop Loss').split('/');out.TP=num(tp)??'';out.SL=num(sl)??'';}
 for(const [label,key] of [['Time Opened','opened'],['Time Closed','closed']]){let m=(get(label)||'').match(/^(\d{2})\/(\d{2})\/(\d{2}|\d{4})\s*,?\s*(\d{2}:\d{2}(?::\d{2})?)/);if(m){let d=(m[3].length===2?'20':'')+m[3]+'-'+m[2]+'-'+m[1];out[key]=d+'T'+m[4];if(key==='closed'||!out.date)out.date=d;}}
 if(!out.symbol||!out.direction||out.entry===undefined||out.exit===undefined||out.pnl===undefined)throw Error('Could not find all core trade details. Copy the complete XM trade, including labels and values.');
 return out;
}
