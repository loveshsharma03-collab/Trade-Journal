import test from 'node:test';
import assert from 'node:assert/strict';
import {parseXM,parseXMTrades,findXMDuplicate} from '../docs/xm-parser.mjs';

const fixture=(ticket='900001',order='800001',type='MARKET')=>`GOLD.i# 0.01 Lot(s) +$11.84

Order ID: ${order}
Ticket: ${ticket}
Instrument: GOLD.i#
Direction: SELL
Amount: 0.01 Lot(s)
Open Price: 3,678.79
Close Price: 3,666.95
Close Reason: Manual
Profit/Loss: $11.84
Price Move (%): 0.3218%
Swaps: $0.00
Commission: −$0.25
Type: ${type}
Take Profit/Stop Loss: -/3,680.35
Time Opened: 30/11/26, 23:58:29
Time Closed: 01/12/26, 00:37:27
Server Time Opened: 30/11/26, 20:28:29
Server Time Closed: 30/11/26, 21:07:27`;

test('XM details, charges and time sources survive a full paste',()=>{
 const x=parseXM(fixture());
 assert.equal(x.orderId,'800001');assert.equal(x.ticket,'900001');
 assert.equal(x.symbol,'GOLD.i#');assert.equal(x.direction,'Sell');
 assert.equal(x.entry,'3678.79');assert.equal(x.exit,'3666.95');assert.equal(x.pnl,'11.84');
 assert.equal(x.lots,'0.01');assert.equal(x.SL,'3680.35');assert.equal(x.TP,'');
 assert.equal(x.swap,'0');assert.equal(x.commission,'-0.25');
 assert.equal(x.orderType,'MARKET');assert.equal(x['close reason'],'Manual');
 assert.equal(x.serverOpened,'2026-11-30T20:28:29');
 assert.equal(x.serverClosed,'2026-11-30T21:07:27');
 assert.equal(x.importText,fixture());
});
test('calendar opening date and realized closing date are independent',()=>{
 const x=parseXM(fixture());
 assert.equal(x.date,'2026-11-30');assert.equal(x.realizedDate,'2026-12-01');
 assert.equal(x.opened,'2026-11-30T23:58:29');assert.equal(x.closed,'2026-12-01T00:37:27');
});
test('multiple trades with or without summary headings',()=>{
 const result=parseXMTrades(fixture()+'\n\n'+fixture('900002','800002','LIMIT'));
 assert.deepEqual(result.errors,[]);
 assert.deepEqual(result.trades.map(t=>t.orderType),['MARKET','LIMIT']);
 const unheaded=result.trades.map(t=>t.importText.split('\n').slice(2).join('\n')).join('\n');
 assert.deepEqual(parseXMTrades(unheaded).trades.map(t=>t.ticket),['900001','900002']);
 assert.throws(()=>parseXM(unheaded),/only one trade/);
});
test('bad calendar days never import; other rows in batch remain available',()=>{
 const bad=fixture().replace('30/11/26, 23:58:29','31/02/26, 23:58:29');
 assert.throws(()=>parseXM(bad),/Invalid opening timestamp/);
 const x=parseXMTrades(bad+'\n'+fixture('900002'));
 assert.equal(x.trades.length,1);assert.deepEqual(x.errors,[{index:1,message:'Invalid opening timestamp.'}]);
});
test('ISO and 12-hour timestamps are accepted without adding a timezone offset',()=>{
 const x=parseXM(fixture().replace('30/11/26, 23:58:29','2026-11-30 11:58 PM'));
 assert.equal(x.opened,'2026-11-30T23:58');
});
test('duplicate checks respect broker account, allow distinct fills, and ignore an in-place edit',()=>{
 const x={...parseXM(fixture()),accountId:'xm1',id:'existing',Remarks:'Keep me'};
 assert.equal(findXMDuplicate([x],{...x,id:'new'}).Remarks,'Keep me');
 assert.equal(findXMDuplicate([x],{...x,accountId:'xm2'}),undefined);
 assert.equal(findXMDuplicate([x],{...x,ticket:'different-ticket'}),undefined);
 assert.equal(findXMDuplicate([x],{...x,id:'new'},'existing'),undefined);
 assert.equal(findXMDuplicate([x],{...x,ticket:''}),x);
});
test('empty, incomplete and reverse-time inputs do not silently become completed trades',()=>{
 assert.throws(()=>parseXM(''),/Paste a completed/);
 assert.throws(()=>parseXM('Instrument: GOLD'),/core trade/);
 assert.throws(()=>parseXM(fixture().replace('01/12/26, 00:37:27','29/11/26, 00:37:27')),/before opening/);
 const x=parseXM(fixture().replace('Time Closed: 01/12/26, 00:37:27\n',''));
 assert.equal(x.realizedDate,undefined);
 assert.match(x.warnings.join(' '),/Closing time missing/);
});
