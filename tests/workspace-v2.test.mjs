import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {parseXM,parseXMTrades,findXMDuplicate} from '../docs/xm-parser.mjs';

import {validDay,shiftMonth,settlementDay,settledTotals} from '../docs/v2-calendar.mjs';
import {monthView,reviewView} from '../docs/v2-calendar-view.mjs';

import {makeAccount,makeLedgerEntry} from '../docs/v2-accounts.mjs';
import {accountsView,accountFields,basisField} from '../docs/v2-accounts-view.mjs';

import {analyticsView} from '../docs/v2-analytics-view.mjs';
import {TABS,periodRange,movePeriod,selectAnalytics,metricsByCurrency,periodCsv} from '../docs/v2-analytics.mjs';

const source=readFileSync(new URL('../docs/workspace.mjs',import.meta.url),'utf8').replace(/^import .*\n/gm,'');
const key='trade-workspace-v1';
const input=(ticket,opened='03/08/26, 11:49:00')=>`Ticket: ${ticket}
Instrument: XAUUSD
Direction: Buy
Amount: 0.01 Lot(s)
Open Price: 2,000
Close Price: 2,010
Profit/Loss: $10.00
Type: LIMIT
Time Opened: ${opened}
Time Closed: 03/08/26, 12:05:00`;

function boot(){
 const handlers={},storage=new Map(),nodes=new Map(),alerts=[];
 const node=s=>{if(!nodes.has(s))nodes.set(s,{querySelector:node,addEventListener:(k,v)=>{handlers[k]=v},dataset:{},innerHTML:'',textContent:'',elements:{namedItem:()=>null},value:''});return nodes.get(s);};
 const document={querySelector:node,documentElement:node('html')};
 const localStorage={getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)};
 class MockFormData{
   constructor(form){this.values=form.values||{}}
   [Symbol.iterator](){return Object.entries(this.values)[Symbol.iterator]()}
   get(k){return this.values[k]??null}
   getAll(k){return this.values[k]===undefined?[]:[this.values[k]]}
 }
 runInNewContext(source,{document,localStorage,parseXM,parseXMTrades,findXMDuplicate,validDay,shiftMonth,settlementDay,settledTotals,monthView,reviewView,makeAccount,makeLedgerEntry,accountsView,accountFields,basisField,analyticsView,TABS,periodRange,movePeriod,selectAnalytics,metricsByCurrency,periodCsv,crypto,confirm:()=>true,alert:s=>alerts.push(s),FormData:MockFormData});
 return {node,alerts,saved:()=>JSON.parse(storage.get(key)),theme:()=>document.documentElement.dataset.theme,
   click:dataset=>handlers.click({target:{closest:()=>({dataset})}}),submit:(values,id='trade')=>handlers.submit({target:{id,values},preventDefault(){}})};
}

test('batch quick import reaches the original opening day and reports duplicates/errors',()=>{
 const app=boot();
 app.node('#quick-xm').value=[input('900001'),input('900002'),input('900003','31/02/26, 11:49:00')].join('\n');
 app.click({action:'quick-import'});
 assert.equal(app.saved().trades.length,2);
 assert.match(app.node('#quick-status').textContent,/2 imported.*1 failed/);
 assert.equal(app.saved().trades[0].date,'2026-08-03');
 assert.equal(app.saved().trades[0].opened,'2026-08-03T11:49:00');
 app.click({action:'quick-import'});
 assert.match(app.node('#quick-status').textContent,/0 imported.*2 duplicate/);
 assert.equal(app.saved().trades.length,2);
});

test('auto-fill opens an existing trade and preserves notes on edit; manual duplicate save is blocked',async()=>{
 const app=boot();app.node('#quick-xm').value=input('900001');app.click({action:'quick-import'});
 const trade=app.saved().trades[0];
 const values={ticket:trade.ticket,date:trade.date,direction:trade.direction,symbol:trade.symbol,opened:trade.opened,closed:trade.closed,pnl:trade.pnl,Remarks:'Discipline note'};
 app.click({edit:trade.id});await app.submit(values);
 app.click({action:'new'});app.node('#xm-paste').value=input('900001');app.click({action:'xm-fill'});
 assert.match(app.node('#xm-result').textContent,/matches a saved trade/);
 assert.match(app.node('#ws-content').innerHTML,/Discipline note/);
 app.click({action:'new'});await app.submit(values);
 assert.match(app.node('#xm-result').textContent,/already saved/);
 assert.equal(app.saved().trades.length,1);
 assert.equal(app.saved().trades[0].Remarks,'Discipline note');
 assert.equal(app.saved().trades[0].orderType,'LIMIT');
});

test('approved branding is rendered and the theme switch is in Settings only',()=>{
 const app=boot();
 assert.equal(app.theme(),'dark');
 assert.doesNotMatch(app.node('#workspace').innerHTML,/data-action="theme"/);
 assert.match(app.node('#workspace').innerHTML,/Maa ki choot aise kaam ki, jo roti na de shaam ki\./);
 app.click({page:'Settings'});
 assert.match(app.node('#ws-content').innerHTML,/lavdaasur-logo\.jpeg/);
 assert.match(app.node('#ws-content').innerHTML,/data-action="theme"/);
 app.click({action:'theme'});
 assert.equal(app.theme(),'light');
 app.click({page:'Dashboard'});
 assert.doesNotMatch(app.node('#ws-content').innerHTML,/data-action="theme"/);
 assert.doesNotMatch(app.node('#ws-content').innerHTML,/>Black<|>Gold<|>Profit<|>Loss</);
});


test('clicking a calendar date opens a separate Daily Trade Review, preserving Edit',()=>{
 const app=boot();
 app.node('#quick-xm').value=input('900001');app.click({action:'quick-import'});
 app.click({page:'Calendar'});
 assert.match(app.node('#ws-content').innerHTML,/data-day="2026-08-03"/);
 app.click({day:'2026-08-03'});
 assert.match(app.node('#workspace').innerHTML,/<h1>Daily Trade Review<\/h1>/);
 assert.match(app.node('#ws-content').innerHTML,/11:49 AM/);
 assert.doesNotMatch(app.node('#ws-content').innerHTML,/id="quick-xm"/);
 app.click({edit:app.saved().trades[0].id});
 assert.match(app.node('#ws-content').innerHTML,/Edit trade/);
});


test('accounts and posted funding save through the app; net trades attach to the selected account',async()=>{
 const app=boot();app.click({page:'Accounts'});
 await app.submit({broker:'XM',name:'Demo forex',market:'Forex',currency:'USD',openingDate:'2026-08-01',initialCapital:'100'},'v2-account');
 const a=app.saved().accounts[0];assert.equal(a.currency,'USD');
 await app.submit({type:'deposit',accountId:a.id,at:'2026-08-02T09:30',amount:'50'},'v2-funding');
 assert.equal(app.saved().ledger[0].amount,'50');
 assert.match(app.node('#ws-content').innerHTML,/USD 150/);
 app.click({page:'Daily journal'});app.node('[name="quick-account"]').value=a.id;app.node('[name="quick-pnl-basis"]').value='net';
 app.node('#quick-xm').value=input('900005');app.click({action:'quick-import'});
 assert.equal(app.saved().trades[0].accountId,a.id);
 assert.equal(app.saved().trades[0].pnlBasis,'net');
 app.click({page:'Accounts'});assert.match(app.node('#ws-content').innerHTML,/USD 160/);
});

test('analytics and goal controls work through the workspace with nine primary sections',async()=>{
 const app=boot();
 const expected=['Dashboard','Accounts','Trade Journal','Trading Calendar','Performance Analytics','Strategies','Trading Psychology','Reports','Settings'];
 const nav=app.node('#workspace').innerHTML.split('class="desktop-nav"')[1].split('class="mobile-nav"')[0];
 assert.deepEqual([...nav.matchAll(/>([^<]+)<\/button>/g)].map(t=>t[1]),expected);
 app.click({page:'Performance Analytics'});app.click({anTab:'Goals & Progress'});
 await app.submit({title:'Wait for confirmation',category:'Discipline'},'v2-goal');
 const g=app.saved().goals[0];assert.equal(g.title,'Wait for confirmation');
 app.click({goalId:g.id});assert.equal(app.saved().goals[0].done,true);
 app.click({page:'Reports'});assert.match(app.node('#ws-content').innerHTML,/Download CSV summary/);
});

test('Accounts, Daily Trade Review and Analytics label trading return and account performance separately',()=>{
 const day='2026-12-03';
 const a=makeAccount({broker:'XM',name:'Fictional',market:'Forex',currency:'USD',openingDate:day,initialCapital:'100'},'a');
 const accounts=[a],trades=[{id:'x',accountId:a.id,symbol:'XAUUSD',currency:'USD',date:day,opened:day+'T11:10:00',closed:day+'T12:00:00',pnl:'10',pnlBasis:'net'}];
 const fee=makeLedgerEntry({type:'fee',amount:'2',at:day+'T13:00'},a,'f');
 const penny=makeLedgerEntry({type:'deposit',amount:'0.01',at:day+'T12:00'},a,'d');
 const views=(ledger)=>[
   accountsView({accounts,trades,ledger,today:day,selected:a.id}),
   reviewView({date:day,accounts,trades,ledger,filters:{account:a.id}}),
   analyticsView({accounts,trades,ledger,today:day,state:{period:'Custom',anchor:day,from:day,to:day,account:a.id,tab:'Overview'}})
 ];
 for(const html of views([fee])){
   assert.match(html,/USD 108/);
   assert.match(html,/simple trading return<\/(?:span|dt)><(?:strong|dd)>10(?:\.00)?%/i);
   assert.match(html,/account performance after fees<\/(?:span|dt)><(?:strong|dd)>8(?:\.00)?%/i);
 }
 for(const html of views([fee,penny])){
   assert.match(html,/USD 108\.01/);
   assert.match(html,/simple trading return<\/(?:span|dt)><(?:strong|dd)>Not available/i);
   assert.match(html,/account performance after fees<\/(?:span|dt)><(?:strong|dd)>8(?:\.00)?% · Modified Dietz/i);
 }
});
