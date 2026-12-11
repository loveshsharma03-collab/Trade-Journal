import {validDay,clockTime,calendarMonth,partitionDay,settledTotals,matchingTrades} from './v2-calendar.mjs';
import {accountDaily} from './v2-accounts.mjs';
const html=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const options=(items,selected)=>items.map(([id,label])=>'<option value="'+html(id)+'"'+(id===selected?' selected':'')+'>'+html(label)+'</option>').join('');
const unique=values=>[...new Set(values.filter(Boolean))].sort();
const totalsText=(result)=>[
  ...result.totals.map(t=>html(t.currency+' '+t.amount)),
  ...(result.unknown?[result.unknown+' unclassified']:[])
].join(' · ')||'—';
const tones={profit:'profit',loss:'loss',even:'even',unclassified:'unclassified',empty:'empty'};
const safeImage=value=>typeof value==='string'&&/^data:image\/(?:png|jpeg|webp);base64,[a-z0-9+/=]+$/i.test(value)?value:'';
const tags=(name,values)=>Array.isArray(values)&&values.length?'<p><strong>'+name+':</strong> '+values.map(html).join(' · ')+'</p>':'';
function stat(label,value){
  return '<div><dt>'+html(label)+'</dt><dd>'+html(value)+'</dd></div>';
}
const labelOf=(accounts,id)=>accounts.find(a=>String(a.id)===String(id))?.name||String(id||'');
export function monthView({date,today,trades,accounts=[],filters={}}){
  if(!validDay(date))return '<p>Choose a valid calendar date.</p>';
  const accountOptions=unique([...accounts.map(a=>a.id),...trades.map(t=>t.accountId)].filter(Boolean).map(String)).map(id=>[id,labelOf(accounts,id)]);
  if(trades.some(t=>!t.accountId))accountOptions.push(['unassigned','Unassigned']);
  const list=matchingTrades(trades,filters),v=calendarMonth(list,date,accounts);
  return '<div class="tools calendar-controls"><button data-action="cal-prev">Previous month</button><button data-action="cal-today">Today</button><button data-action="cal-next">Next month</button><label>Month <input id="month" type="month" value="'+html(date.slice(0,7))+'"></label></div>'+
    '<div class="fields"><label>Broker account<select id="calendar-account">'+options([['','All accounts'],...accountOptions],filters.account)+'</select></label><label>Instrument<select id="calendar-instrument">'+options([['','All instruments'],...unique(trades.map(t=>t.symbol)).map(t=>[t,t])],filters.instrument)+'</select></label></div>'+
    '<div class="panel"><strong>Monthly realized P&amp;L: '+totalsText(v.summary)+'</strong><p>'+v.summary.closed+' closed · '+v.summary.tradingDays+' trading days · '+v.summary.profitableDays+' profitable · '+v.summary.losingDays+' losing</p><p>Amounts are shown by currency on the closing date. Opening activity is shown separately.</p></div>'+
    '<div class="calendar calendar-v2" aria-label="Trading calendar">'+['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map(day=>'<small>'+day+'</small>').join('')+'<span aria-hidden="true"></span>'.repeat(v.offset)+v.cells.map(c=>
      '<button data-day="'+c.day+'" class="day-'+tones[c.sign]+(c.day===today?' today':'')+(c.day===date?' selected':'')+'"'+(c.day===today?' aria-current="date"':'')+' aria-label="'+c.day+', '+c.opened+' opened, '+c.closed+' closed"><strong>'+Number(c.day.slice(-2))+'</strong>'+
      (c.opened||c.closed?'<small>'+c.opened+' open · '+c.closed+' close</small>':'')+
      (c.closed?'<small>'+totalsText(c)+'</small>':'')+'</button>').join('')+'</div>';
}
function card(t,i,{carryIn=false}={}){
  const image=safeImage(t.image),quotedPnl=t.pnl===''||t.pnl==null?'Not recorded':(t.currency?t.currency+' ':'')+String(t.pnl);
  return '<details class="panel review-card"><summary><strong>Trade '+String(i+1).padStart(2,'0')+'</strong><span>'+html(t.symbol)+'</span><span>'+html(String(t.direction||'').toUpperCase())+'</span><span>'+html(t.lots||'—')+'</span><span>'+html(quotedPnl)+'</span></summary>'+
    (carryIn?'<p>Opened on an earlier date.</p>':'')+
    '<dl class="fields day-stats">'+[
      ['Open price',t.entry],['Stop loss',t.SL],['Take profit',t.TP],['Close price',t.exit],
      ['Trading session',t.session],['Opening time',clockTime(t.opened)],['Closing time',clockTime(t.closed)],
      ['Close reason',t['close reason']],['Grade',t.grade],['Order type',t.orderType]
    ].map(([name,value])=>stat(name,value??'—')).join('')+'</dl>'+
    '<details><summary>Trade analysis</summary>'+
    (t['Market Plan & Strategy']||t.Remarks||t.Lesson?'<p><strong>Market plan:</strong> '+html(t['Market Plan & Strategy']||'—')+'</p><p><strong>Remarks:</strong> '+html(t.Remarks||'—')+'</p><p><strong>Lesson:</strong> '+html(t.Lesson||'—')+'</p>':'<p>No trade analysis yet.</p>')+
    tags('Strategies',t.Strategies)+'</details><details><summary>Emotions &amp; Psychology</summary>'+
    tags('Goods',t.Goods)+tags('Bads',t.Bads)+(t.Emotion?'<p>'+html(t.Emotion)+'</p>':'')+'</details>'+
    '<details><summary>Trade Screenshots</summary>'+(image?'<img src="'+image+'" alt="Saved chart screenshot" loading="lazy">':'<p>No screenshots yet.</p>')+'</details>'+
    '<p><button data-edit="'+html(t.id)+'">Edit trade</button></p></details>';
}
export function reviewView({date,trades,accounts=[],ledger=[],filters={}}){
  if(!validDay(date))return '<p>Choose a valid calendar date.</p>';
  const {opened,settled,carryIn}=partitionDay(matchingTrades(trades,filters),date);
  const descriptiveDate=new Intl.DateTimeFormat('en-IN',{dateStyle:'full',timeZone:'UTC'}).format(new Date(date+'T00:00:00Z'));
  const realized=settledTotals(settled,accounts);
  const account=accounts.find(a=>a.id===filters.account);
  let balances=null;
  if(account){try{balances=accountDaily(account,trades,ledger,date);}catch{}}
  const formatted=amount=>amount!=null?account.currency+' '+amount:account?'Not available':'Choose one broker account';
  const tradingReturn=balances?.tradingReturnPercent!=null?balances.tradingReturnPercent.toFixed(2)+'%':'Not available';
  const accountPerformance=balances?.accountPerformancePercent!=null?balances.accountPerformancePercent.toFixed(2)+'% · '+balances.accountPerformanceMethod:'Not available';
  return '<div class="tools"><button data-page="Calendar">Back to calendar</button><button data-action="new">Add trade</button></div>'+
    '<dl class="fields panel day-stats">'+stat('Date and day',descriptiveDate)+stat('Number of trades opened',opened.length)+
    stat('Trading instruments',unique([...opened,...settled].map(t=>t.symbol)).join(', ')||'—')+stat('Ending balance',formatted(balances?.endingBalance))+
    stat('Starting balance',formatted(balances?.openingBalance))+'<div><dt>Net realized P&amp;L</dt><dd>'+totalsText(realized)+'</dd></div>'+stat('Daily simple trading return',tradingReturn)+stat('Daily account performance after fees',accountPerformance)+'</dl>'+
    '<h2>Trades opened on this date</h2>'+(opened.length?opened.map((t,i)=>card(t,i)).join(''):'<p>No trades were opened on this date.</p>')+
    (carryIn.length?'<h2>Trades closed here, opened on another date</h2>'+carryIn.map((t,i)=>card(t,i,{carryIn:true})).join(''):'');
}
