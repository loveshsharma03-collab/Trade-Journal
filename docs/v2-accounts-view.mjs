import {accountSummary,fundingBreakdown} from './v2-accounts.mjs';
import {parseAmount,displayAmount} from './v2-ledger.mjs';
const e=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const field=(label,name,type='text',required=false,extra='')=>'<label>'+label+'<input name="'+name+'" type="'+type+'" '+(required?'required ':'')+extra+'></label>';
const options=(array,selected)=>array.map(([id,label])=>'<option value="'+e(id)+'"'+(id===selected?' selected':'')+'>'+e(label)+'</option>').join('');
const decimal=(label,name,required=false)=>field(label,name,'text',required,'inputmode="decimal"');
export function accountFields(accounts=[],selected='',name='accountId'){
  return '<label>Broker account<select name="'+name+'">'+options([['','Unassigned'],...accounts.map(a=>[a.id,a.broker+' · '+a.name+' · '+a.currency])],selected)+'</select></label>';
}
export function basisField(selected=''){
  return '<label>Reported P&amp;L basis<select name="pnlBasis">'+options([['','Not verified'],['net','Net (costs already included)'],['gross','Gross (exclude recorded costs)']],selected)+'</select></label>';
}
const fNum=n=>n===null||typeof n!=='number'||!Number.isFinite(n)?'—':new Intl.NumberFormat('en-IN',{maximumFractionDigits:8}).format(n);
const stat=(k,v)=>'<div><dt>'+e(k)+'</dt><dd>'+e(v??'Not available')+'</dd></div>';
function entryCard(t,currency){
  const b=fundingBreakdown(t);
  return '<details class="panel"><summary>'+e(t.type+' · '+t.at.slice(0,16).replace('T',' ')+' IST · '+currency+' '+t.amount)+'</summary>'+
   '<dl class="fields day-stats">'+stat('Method',t.method||'—')+stat('Reference',t.reference||'—')+stat('Notes',t.notes||'—')+
   (b?stat('Original currency',t.originalCurrency)+stat('Gross amount',t.grossAmount)+stat('Amount received',t.receivedAmount)+
   stat('Reference rate',t.referenceRate)+stat('Expected account amount',fNum(b.expected))+stat('Effective rate',fNum(b.effective))+
   stat('Conversion difference',fNum(b.delta))+stat('Known charges in account currency',fNum(b.known))+
   stat('Unexplained difference',fNum(b.unexplained)):'')+'</dl></details>';
}
function fundingForm(a){
  const decimals=['Gross amount in original currency,grossAmount','Amount received in original currency (withdrawal),receivedAmount',
    'Account currency per original currency,referenceRate','Conversion fee in account currency,conversionFee',
    'Broker fee in account currency,brokerFee','Tax in account currency,tax'];
  return '<details class="panel"><summary>Record deposit, withdrawal or fee</summary><form id="v2-funding"><input type="hidden" name="accountId" value="'+e(a.id)+'"><div class="fields">'+
    '<label>Type<select name="type">'+options([['deposit','Deposit'],['withdrawal','Withdrawal'],['fee','Separate non-trading charge']],'deposit')+'</select></label>'+
    field('Posting time (IST)','at','datetime-local',true)+decimal('Actual amount credited or debited ('+e(a.currency)+')','amount',true)+field('Original currency','originalCurrency','text',false,'maxlength="3"')+
    decimals.map(x=>decimal(...x.split(','))).join('')+field('Payment method','method')+field('Transaction reference','reference')+field('Notes','notes')+
    '</div><p>Enter the actual account credit or debit. Itemized transfer fees explain that amount and are not deducted again.</p><button type="submit">Save transaction</button></form></details>';
}
export function accountsView({accounts=[],ledger=[],trades=[],today,selected='',historyType=''}){
  const a=accounts.find(x=>x.id===selected)||accounts[0];
  let summary=null;if(a){try{summary=accountSummary(a,trades,ledger,today);}catch{}}
  const create='<details class="panel"'+(!accounts.length?' open':'')+'><summary>Add Account</summary><form id="v2-account"><div class="fields">'+
    field('Broker (e.g. XM, Dhan, Delta Exchange)','broker','text',true)+field('Account name','name','text',true)+
    '<label>Market<select name="market">'+options(['Forex','Indian stocks','Crypto','Futures','Other'].map(x=>[x,x]),'Forex')+'</select></label>'+
    field('Type','accountType')+field('Broker account ID (optional)','brokerAccountRef')+field('Currency','currency','text',true,'maxlength="3"')+
    field('Opening date','openingDate','date',true)+decimal('Initial capital','initialCapital',true)+field('Leverage','leverage')+
    '</div><button type="submit">Save account</button></form></details>';
  if(!a)return '<p>No broker accounts yet.</p><p id="accounts-status" role="status"></p>'+create;
  const c=a.currency, money=v=>v===null||v===undefined?'Not available':c+' '+v;
  const rows=ledger.filter(t=>t.accountId===a.id&&(!historyType||t.type===historyType)).sort((x,y)=>y.at.localeCompare(x.at));
  const netInvested=summary?displayAmount(parseAmount(a.initialCapital)+parseAmount(summary.deposits)-parseAmount(summary.withdrawals)):null;
  return '<div class="tools"><label>Broker account<select id="v2-account-select">'+options(accounts.map(x=>[x.id,x.broker+' · '+x.name]),a.id)+'</select></label></div>'+
   '<p id="accounts-status" role="status"></p><dl class="panel fields day-stats">'+stat('Balance through '+today,money(summary?.endingBalance))+
   stat('Initial capital',money(a.initialCapital))+stat('Deposits',money(summary?.deposits))+stat('Withdrawals',money(summary?.withdrawals))+
   stat('Separate non-trading charges',money(summary?.separateCharges))+stat('Net invested capital',money(netInvested))+
   stat('Net trading P&L',money(summary?.netTradingPnl))+stat('Simple trading return',summary?.tradingReturnPercent!=null?summary.tradingReturnPercent.toFixed(2)+'%':'Not available')+
   stat('Account performance after fees',summary?.accountPerformancePercent!=null?summary.accountPerformancePercent.toFixed(2)+'% · '+summary.accountPerformanceMethod:'Not available')+
   stat('Currency',c)+stat('Leverage',a.leverage||'—')+stat('Opening date',a.openingDate)+'</dl>'+
   (summary?.unknownPnl?'<p>Some trades need a verified P&amp;L basis before a reliable balance can be calculated.</p>':'')+
    fundingForm(a)+create+'<label>Transaction history<select id="v2-history-type">'+options([['','All types'],['deposit','Deposits'],['withdrawal','Withdrawals'],['fee','Separate fees']],historyType)+'</select></label>'+
    (rows.length?rows.map(t=>entryCard(t,c)).join(''):'<p>No matching posted transactions.</p>');
}
