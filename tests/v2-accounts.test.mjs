import test from 'node:test';
import assert from 'node:assert/strict';
import {makeAccount,makeLedgerEntry,fundingBreakdown,accountSummary,accountDaily,istTimestamp} from '../docs/v2-accounts.mjs';
import {accountsView} from '../docs/v2-accounts-view.mjs';
const account=makeAccount({broker:'XM',name:'Test account',market:'Forex',currency:'USD',openingDate:'2026-11-30',initialCapital:'100'},'a');
const trade={accountId:'a',currency:'USD',pnlBasis:'net',pnl:'10',opened:'2026-11-30T23:58:29',closed:'2026-12-01T00:37:27'};
const deposit=makeLedgerEntry({type:'deposit',at:'2026-11-30T10:30',amount:'50',originalCurrency:'INR',grossAmount:'4400',referenceRate:'0.0125',conversionFee:'2',brokerFee:'1',tax:'0'},account,'d1');
test('funding uses actual recorded balance and separates estimated conversion difference',()=>{
 const r=accountSummary(account,[trade],[deposit],'2026-12-01');
 assert.equal(r.endingBalance,'160');assert.equal(r.netTradingPnl,'10');assert.equal(r.separateCharges,'0');
 const b=fundingBreakdown(deposit);assert.equal(b.expected,55);assert.equal(b.delta,5);assert.equal(b.known,3);assert.equal(b.unexplained,2);
});
test('daily balances follow close day and funding stays out of trading P&L',()=>{
 const before=accountDaily(account,[trade],[deposit],'2026-11-30'), after=accountDaily(account,[trade],[deposit],'2026-12-01');
 assert.equal(before.endingBalance,'150');assert.equal(before.netTradingPnl,'0');
 assert.equal(after.openingBalance,'150');assert.equal(after.endingBalance,'160');assert.equal(after.netTradingPnl,'10');
});
test('unverified P&L keeps the balance unavailable instead of guessing',()=>{
 const r=accountSummary(account,[{...trade,pnlBasis:null}],[deposit],'2026-12-01');
 assert.equal(r.endingBalance,null);assert.equal(r.unknownPnl,1);
});
test('invalid account, currency, amount and timestamp are rejected',()=>{
 assert.throws(()=>istTimestamp('2026-02-31T12:00'),/valid IST/);
 assert.throws(()=>makeAccount({...account,currency:'$'},'x'),/three-letter/);
 assert.throws(()=>makeLedgerEntry({...deposit,amount:'-4'},account,'x'),/valid IST|positive/);
 assert.throws(()=>makeLedgerEntry({type:'deposit',at:'2026-11-29T10:00',amount:'3'},account,'x'),/predate/);
});
test('account view exposes real totals, posted activity, and history filter',()=>{
 const params={accounts:[account],ledger:[deposit],trades:[trade],today:'2026-12-01'};
 assert.match(accountsView(params),/USD 160/);
 assert.match(accountsView(params),/Unexplained difference<\/dt><dd>2/);
 assert.match(accountsView({...params,historyType:'withdrawal'}),/No matching posted transactions/);
});
