import test from 'node:test';
import assert from 'node:assert/strict';
import {periodRange,movePeriod,selectAnalytics,metricsByCurrency,groupedMetrics,periodCsv} from '../docs/v2-analytics.mjs';
import {analyticsView} from '../docs/v2-analytics-view.mjs';
const accounts=[{id:'usd',broker:'XM',name:'Test',currency:'USD',openingDate:'2026-11-01',initialCapital:'100'},{id:'inr',broker:'Dhan',name:'Test',currency:'INR',openingDate:'2026-11-01',initialCapital:'5000'}];
const fixture=[{accountId:'usd',symbol:'XAUUSD',date:'2026-11-30',realizedDate:'2026-12-01',pnl:'20',pnlBasis:'net',Strategies:['FVG','FVG'],Goods:['Patience'],session:'New York'},
  {accountId:'inr',symbol:'NIFTY',realizedDate:'2026-12-01',pnl:'-100',pnlBasis:'net',Bads:['Fear'],session:'Asia'},
  {symbol:'XAUUSD',realizedDate:'2026-12-02',pnl:'50'}];
const state={period:'Monthly',anchor:'2026-12-10',tab:'Overview',from:'2026-12-01',to:'2026-12-10'};
test('Monday weeks and calendar reporting periods navigate correctly',()=>{
 const day='2026-12-06';
 assert.deepEqual(periodRange('Weekly',day),{from:'2026-11-30',to:'2026-12-06'});
 assert.deepEqual(periodRange('Quarterly',day),{from:'2026-10-01',to:'2026-12-31'});
 assert.deepEqual(periodRange('Half-yearly',day),{from:'2026-07-01',to:'2026-12-31'});
 assert.deepEqual(periodRange('Yearly',day),{from:'2026-01-01',to:'2026-12-31'});
 assert.equal(movePeriod('Monthly',day,1),'2027-01-01');
 assert.throws(()=>periodRange('Custom',day,{from:day,to:'2026-12-01'}),/valid start/);
});
test('realized day and filters resolve accounts, instruments, sessions, strategies and currency',()=>{
 const r=periodRange('Monthly',state.anchor);
 const x=selectAnalytics(fixture,accounts,r,{account:'usd',symbol:'XAUUSD',session:'New York',strategy:'FVG',currency:'USD'});
 assert.equal(x.length,1);assert.equal(x[0].date,'2026-11-30');
 assert.equal(selectAnalytics(fixture,accounts,r,{account:'usd',session:'Asia'}).length,0);
});
test('currencies are isolated and unknown basis is excluded',()=>{
 const r=periodRange('Monthly',state.anchor);
 const result=metricsByCurrency(selectAnalytics(fixture,accounts,r));
 assert.deepEqual(result.byCurrency.map(x=>[x.currency,x.netPnl]),[['INR','-100'],['USD','20']]);
 assert.equal(result.unknown,1);
 assert.equal(groupedMetrics(selectAnalytics(fixture,accounts,r),t=>t.Strategies||[])[0].count,1);
 assert.match(periodCsv(result,r),/"USD","1","20"/);
});
test('psychology explains association and selected account exposes complete ledger separately',()=>{
 const balance=analyticsView({trades:fixture,accounts,state:{...state,account:'usd',symbol:'NIFTY'}});
 assert.match(balance,/Trade-level filters do not change posted account totals/);
 assert.match(balance,/Ending balance<\/dt><dd>USD 120/);
 const psychology=analyticsView({trades:fixture,accounts,state,mode:'Trading Psychology'});
 assert.match(psychology,/Fear/);
 assert.match(psychology,/not proof/);
});
