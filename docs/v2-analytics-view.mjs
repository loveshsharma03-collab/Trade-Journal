import {PERIODS,TABS,periodRange,selectAnalytics,metricsByCurrency,groupedMetrics,analyticsTags} from './v2-analytics.mjs';
import {settlementDay} from './v2-calendar.mjs';
import {accountRange,accountSummary} from './v2-accounts.mjs';
const e=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const none='Not available';
const num=x=>x===Infinity?'No losing trades':Number.isFinite(x)?new Intl.NumberFormat('en-IN',{maximumFractionDigits:2}).format(x):none;
const props=(k,v)=>'<div><dt>'+e(k)+'</dt><dd>'+e(v??none)+'</dd></div>';
const select=(id,label,options,val)=>'<label>'+e(label)+'<select id="'+id+'">'+options.map(([value,name])=>'<option value="'+e(value)+'"'+(value===val?' selected':'')+'>'+e(name)+'</option>').join('')+'</select></label>';
const opts=(xs)=>[['','All'],...[...new Set(xs.filter(Boolean))].sort().map(x=>[x,x])];
const money=result=>result.byCurrency.map(x=>x.currency+' '+x.netPnl).join(' · ')||none;
function breakdown(title,rows){
  return '<section class="panel"><h2>'+e(title)+'</h2>'+(rows.length?'<div class="scroll"><table><thead><tr><th>Group</th><th>Closed</th><th>Net P&amp;L</th><th>Win rate by currency</th></tr></thead><tbody>'+
    rows.map(r=>'<tr><td>'+e(r.label)+'</td><td>'+r.count+'</td><td>'+e(money(r))+(r.unknown?' ('+r.unknown+' unclassified)':'')+'</td><td>'+
    e(r.byCurrency.map(x=>x.currency+' '+num(x.winRate)+'%').join(' · ')||none)+'</td></tr>').join('')+'</tbody></table></div>':'<p>No classified groups yet.</p>')+'</section>';
}
export function analyticsView({trades,accounts,ledger=[],today,state,mode='Performance Analytics',goals=[]}){
  let range=null,error='';try{range=periodRange(state.period,state.anchor,state);}catch(ex){error=ex.message;}
  const controls='<div class="panel fields">'+select('analytics-period','Period',PERIODS.map(x=>[x,x]),state.period)+
    select('analytics-account','Broker account',[['','All'],...accounts.map(a=>[a.id,a.broker+' · '+a.name])],state.account)+
    select('analytics-symbol','Instrument',opts(trades.map(t=>t.symbol)),state.symbol)+select('analytics-session','Session',opts(trades.map(t=>t.session)),state.session)+
    select('analytics-strategy','Strategy',opts(trades.flatMap(t=>analyticsTags(t.Strategies))),state.strategy)+
    select('analytics-currency','Currency',opts([...accounts.map(a=>a.currency),...trades.map(t=>t.currency)]),state.currency)+
    (state.period==='Custom'?'<label>From<input id="analytics-from" type="date" value="'+e(state.from)+'"></label><label>Through<input id="analytics-to" type="date" value="'+e(state.to)+'"></label>':'')+'</div>';
  if(error)return controls+'<p role="status">'+e(error)+'</p>';
  const rows=selectAnalytics(trades,accounts,range,state),all=metricsByCurrency(rows);
  const nav=['All time','Custom'].includes(state.period)?'':'<div class="tools"><button data-action="an-prev">Previous period</button><button data-action="an-next">Next period</button></div>';
  const tab=mode==='Strategies'?'Strategies & Instruments':mode==='Trading Psychology'?'Psychology':mode==='Reports'?'Overview':state.tab;
  const header=controls+nav+'<p>'+range.from+' to '+range.to+' · based on realized closing date (IST)</p>'+
    (mode==='Performance Analytics'?'<div class="tools analytics-tabs" aria-label="Analysis views">'+TABS.map(t=>'<button data-an-tab="'+e(t)+'" aria-pressed="'+(t===tab)+'">'+e(t)+'</button>').join('')+'</div>':'')+
    (mode==='Reports'?'<p>Export a summary of the selected period and filters.</p><button data-action="an-csv">Download CSV summary</button>':'');
  if(tab==='Strategies & Instruments')return header+
    breakdown('Performance by strategy',groupedMetrics(rows,t=>analyticsTags(t.Strategies)))+
    breakdown('Performance by instrument',groupedMetrics(rows,t=>[t.symbol]));
  if(tab==='Psychology')return header+breakdown('Recorded strengths',groupedMetrics(rows,t=>analyticsTags(t.Goods)))+
    breakdown('Recorded mistakes',groupedMetrics(rows,t=>analyticsTags(t.Bads)))+'<p>These are associations from your recorded tags, not proof that a behavior caused the result.</p>';
  if(tab==='Time & Sessions')return header+breakdown('Performance by session',groupedMetrics(rows,t=>[t.session||'Unclassified session']))+
    breakdown('Performance by weekday',groupedMetrics(rows,t=>[new Intl.DateTimeFormat('en',{weekday:'long',timeZone:'UTC'}).format(new Date(settlementDay(t)+'T00:00:00Z'))]));
  if(tab==='P&L Analysis')return header+breakdown('Daily realized performance',groupedMetrics(rows,t=>[settlementDay(t)]))+
    breakdown('Monthly realized performance',groupedMetrics(rows,t=>[settlementDay(t).slice(0,7)]));
  if(tab==='Risk & Execution')return header+breakdown('Trade grades',groupedMetrics(rows,t=>[t.grade||'Not graded']))+
    '<p>'+rows.filter(t=>Number(t.SL)>0).length+' of '+rows.length+' closed trades have a recorded stop loss. Monetary risk needs verified contract details.</p>';
  if(tab==='Goals & Progress')return header+'<form id="v2-goal" class="panel"><h2>Add a trading goal</h2><label>What will you work on?<input name="title" required maxlength="140"></label>'+
    '<label>Category<select name="category"><option>Discipline</option><option>Risk</option><option>Psychology</option><option>Financial</option></select></label><button type="submit">Save goal</button></form>'+
    (goals.length?'<ul>'+goals.map(g=>'<li><button data-goal-id="'+e(g.id)+'" aria-pressed="'+!!g.done+'">'+(g.done?'Completed':'Mark done')+'</button> '+e(g.title)+' · '+e(g.category)+'</li>').join('')+'</ul>':'<p>No goals recorded yet.</p>');
  const a=accounts.find(a=>a.id===state.account);
  let balance='',lifetime;
  if(a){
    const through=today&&today<range.to?today:range.to;
    let summary;try{summary=accountRange(a,trades,ledger,range.from,through);lifetime=accountSummary(a,trades,ledger,through);}catch{}
    const cash=x=>x==null?none:a.currency+' '+x;
    balance='<section class="panel"><h2>Account balance &amp; cash flow</h2><p>Full account through '+e(through)+'. Trade-level filters do not change posted account totals.</p><dl class="fields day-stats">'+
      props('Initial capital',cash(a.initialCapital))+props('Starting balance',cash(summary?.openingBalance))+props('Ending balance',cash(summary?.endingBalance))+
      props('Deposits',cash(summary?.deposits))+props('Withdrawals',cash(summary?.withdrawals))+props('Separate charges',cash(summary?.separateCharges))+
      props('Period simple trading return',summary?.tradingReturnPercent!=null?num(summary.tradingReturnPercent)+'%':none)+
      props('Period account performance after fees',summary?.accountPerformancePercent!=null?num(summary.accountPerformancePercent)+'% · '+summary.accountPerformanceMethod:none)+
      props('Lifetime net trading P&L',cash(lifetime?.netTradingPnl))+
      props('Lifetime simple trading return',lifetime?.tradingReturnPercent!=null?num(lifetime.tradingReturnPercent)+'%':none)+
      props('Lifetime account performance after fees',lifetime?.accountPerformancePercent!=null?num(lifetime.accountPerformancePercent)+'% · '+lifetime.accountPerformanceMethod:none)+
      props('Cash-flow-adjusted drawdown',cash(summary?.drawdown))+'</dl></section>';
  }
  return header+balance+(all.unknown?'<p>'+all.unknown+' closed trade(s) excluded from P&amp;L metrics because their currency or basis is unverified.</p>':'')+
    (all.byCurrency.length?all.byCurrency.map(s=>'<section class="panel"><h2>'+e(s.currency)+'</h2><dl class="fields day-stats">'+
    props('Net realized P&L',s.netPnl)+props('Closed trades',s.closedWithKnownPnl)+props('Win rate',num(s.winRate)+'%')+
    props('Profit factor',num(s.profitFactor))+props('Expectancy per close',num(s.expectancy))+props('Break-even trades',s.breakEven)+
    props('Gross profit',s.grossProfit)+props('Gross loss',s.grossLoss)+'</dl></section>').join(''):'<p>No trades with verified currency and P&amp;L for this view.</p>');
}
