import test from 'node:test';
import assert from 'node:assert/strict';
import {parseAmount,displayAmount,realizedAmount,tradeStatistics,accountPeriod,splitCurrency,timeWeightedReturn} from '../docs/v2-ledger.mjs';
const start='2026-12-01T00:00:00Z',mid='2026-12-06T00:00:00Z',end='2026-12-11T00:00:00Z';
const event=(type,x)=>({currency:'USD',at:mid,type,...x});
const report=(events,openingBalance='100')=>accountPeriod({currency:'USD',start,end,openingBalance,events});
test('precise money sums, negative zero, and no silent loss of precision',()=>{
 assert.equal(displayAmount(parseAmount('0.1')+parseAmount('0.2')),'0.3');
 assert.equal(displayAmount(parseAmount('-0.0')),'0');
 assert.throws(()=>parseAmount('0.123456789'),/eight/);
});
test('net P&L is not charged twice; gross P&L factors in known signed costs',()=>{
 assert.equal(displayAmount(realizedAmount({pnl:'11.84',pnlBasis:'net',commissionCost:'0.25'})),'11.84');
 assert.equal(displayAmount(realizedAmount({pnl:'11.84',pnlBasis:'gross',commissionCost:'0.25',swapCost:'-0.1'})),'11.69');
 assert.equal(realizedAmount({pnl:'11.84'}),null);
});
test('funding affects balance but not trading P&L; Modified Dietz uses the time weight',()=>{
 const r=report([event('deposit',{amount:'50'}),event('trade',{pnlBasis:'net',pnl:'10'})]);
 assert.equal(r.endingBalance,'160');assert.equal(r.netTradingPnl,'10');assert.equal(r.accountPerformancePercent,8);
 assert.equal(r.accountPerformanceMethod,'Modified Dietz');
});
test('withdrawals and separate charges are accounted for only once',()=>{
 const r=report([event('withdrawal',{amount:'20'}),event('trade',{pnlBasis:'net',pnl:'10'}),event('fee',{classification:'non-trading',amount:'2'})]);
 assert.equal(r.endingBalance,'88');assert.equal(r.separateCharges,'2');assert.equal(r.netTradingPnl,'10');
 assert.equal(r.accountPerformancePercent,100*8/90);
 assert.throws(()=>report([event('fee',{amount:'2'})]),/classified/);
});
test('funding does not manufacture drawdown and period boundaries do not double count',()=>{
 const r=report([event('withdrawal',{amount:'80'}),event('trade',{pnlBasis:'net',pnl:'-10'}),event('trade',{at:end,pnlBasis:'net',pnl:'-10'})]);
 assert.equal(r.drawdown,'10');assert.equal(r.drawdownPercent,10);assert.equal(r.endingBalance,'10');
});
test('zero and missing data remain unavailable; account currencies are never mixed',()=>{
 assert.equal(report([],'0').accountPerformancePercent,null);
 assert.equal(report([],'0').tradingReturnPercent,null);
 assert.equal(report([event('trade',{pnl:'10'})]).accountPerformancePercent,null);
 assert.equal(report([event('trade',{pnl:'10'})]).tradingReturnPercent,null);
 assert.equal(report([event('trade',{pnl:'10'})]).endingBalance,null);
 assert.throws(()=>report([event('deposit',{currency:'INR',amount:'50'})]),/different/);
 assert.deepEqual([...splitCurrency([{currency:'USD'},{currency:'INR'},{}]).keys()],['USD','INR',null]);
});
test('statistics distinguish break-even, no losses, and no trades',()=>{
 const t=pnl=>({pnl,pnlBasis:'net',currency:'USD'});
 const s=tradeStatistics([t('10'),t('-5'),t('0')]);
 assert.equal(s.profitFactor,2);assert.equal(s.breakEven,1);assert.equal(s.expectancy,5/3);
 assert.equal(tradeStatistics([t('10')]).profitFactor,Infinity);
 assert.equal(tradeStatistics([]).profitFactor,null);
 assert.throws(()=>tradeStatistics([t('10'),{...t('25'),currency:'INR'}]),/known currency/);
});
test('time-weighted return compounds verified subperiod valuations only',()=>{
 const segments=[{currency:'USD',start:'100',end:'110'},{currency:'USD',start:'160',end:'176'}];
 assert.ok(Math.abs(timeWeightedReturn(segments)-21)<1e-9);
 assert.equal(timeWeightedReturn([{currency:'USD',start:'100'}]),null);
});

test('separate fees never turn trading return into account performance when a tiny flow appears',()=>{
 const events=[event('trade',{pnlBasis:'net',pnl:'10'}),event('fee',{classification:'non-trading',amount:'2'})];
 const noFlow=report(events);
 assert.equal(noFlow.endingBalance,'108');
 assert.equal(noFlow.netTradingPnl,'10');
 assert.equal(noFlow.tradingReturnPercent,10);
 assert.equal(noFlow.accountPerformancePercent,8);
 assert.match(noFlow.accountPerformanceMethod,/no deposits or withdrawals/);
 const withFlow=report([...events,event('deposit',{amount:'0.01'})]);
 assert.equal(withFlow.endingBalance,'108.01');
 assert.equal(withFlow.netTradingPnl,'10');
 assert.equal(withFlow.tradingReturnPercent,null);
 assert.equal(withFlow.accountPerformancePercent.toFixed(2),'8.00');
 assert.equal(withFlow.accountPerformanceMethod,'Modified Dietz');
});
