import test from 'node:test';
import assert from 'node:assert/strict';
import {calendarMonth,partitionDay,matchingTrades,settledTotals,validDay,monthDays,shiftMonth,clockTime} from '../docs/v2-calendar.mjs';
import {monthView,reviewView} from '../docs/v2-calendar-view.mjs';

const overnight={id:'t1',accountId:'xm1',symbol:'XAUUSD',direction:'Buy',lots:'0.01',opened:'2026-11-30T23:58:29',closed:'2026-12-01T00:37:27',date:'2026-11-30',realizedDate:'2026-12-01',pnl:'10',pnlBasis:'net',Remarks:'<script>not markup</script>'};
const india={id:'t2',accountId:'dhan1',symbol:'NIFTY',opened:'2026-12-01T10:00:00',closed:'2026-12-01T11:00:00',pnl:'-100',pnlBasis:'net'};
const even={id:'t3',accountId:'dhan1',symbol:'NIFTY',opened:'2026-12-02T10:00:00',closed:'2026-12-02T11:00:00',pnl:'0',pnlBasis:'net'};
const accounts=[{id:'xm1',name:'XM',currency:'USD'},{id:'dhan1',name:'Dhan',currency:'INR'}];
test('night trade opens in one month and realizes P&L in the next',()=>{
 const a=calendarMonth([overnight],'2026-11-01',accounts),b=calendarMonth([overnight],'2026-12-01',accounts);
 assert.equal(a.cells.at(-1).opened,1);assert.equal(a.cells.at(-1).closed,0);
 assert.equal(b.cells[0].opened,0);assert.equal(b.cells[0].closed,1);
 assert.deepEqual(b.cells[0].totals,[{currency:'USD',amount:'10'}]);
 assert.deepEqual(partitionDay([overnight],'2026-12-01').carryIn,[overnight]);
});
test('separate currency totals never net together; breakeven and no-trade days differ',()=>{
 const c=calendarMonth([overnight,india,even],'2026-12-01',accounts).cells;
 assert.equal(c[0].sign,'unclassified');
 assert.deepEqual(c[0].totals,[{currency:'INR',amount:'-100'},{currency:'USD',amount:'10'}]);
 assert.equal(c[1].sign,'even');assert.equal(c[2].sign,'empty');
 assert.equal(settledTotals([{...overnight,pnlBasis:undefined}],accounts).unknown,1);
 assert.equal(settledTotals([{...overnight,currency:'INR'}],accounts).unknown,1);
});
test('account and symbol filters work independently and together',()=>{
 assert.deepEqual(matchingTrades([overnight,india],{account:'xm1',instrument:'XAUUSD'}),[overnight]);
 assert.deepEqual(matchingTrades([overnight,india],{account:'dhan1',instrument:'XAUUSD'}),[]);
 assert.deepEqual(matchingTrades([overnight,{symbol:'XAUUSD'}],{account:'unassigned'}),[{symbol:'XAUUSD'}]);
});
test('date validation, leap year, year transitions, and 12-hour display',()=>{
 assert.equal(validDay('2026-02-31'),false);
 assert.equal(monthDays('2028-02-29').days.length,29);
 assert.equal(shiftMonth('2026-12-31',1),'2027-01-01');
 assert.equal(clockTime(overnight.opened),'11:58 PM');assert.equal(clockTime(overnight.closed),'12:37 AM');
});
test('calendar cells and dedicated review show carry-ins, notes and a working edit target',()=>{
 const opts={date:'2026-12-01',today:'2026-12-01',trades:[overnight,india],accounts};
 assert.match(monthView(opts),/data-day="2026-12-01"[^>]+aria-current="date"/);
 const view=reviewView(opts);
 assert.match(view,/Trades closed here, opened on another date/);
 assert.match(view,/USD 10/);assert.match(view,/INR -100/);assert.match(view,/data-edit="t1"/);
 assert.match(view,/&lt;script&gt;not markup&lt;\/script&gt;/);
 assert.doesNotMatch(view,/<script>/);
});
