import {parseXM,parseXMTrades,findXMDuplicate} from './xm-parser.mjs';
import {validDay,shiftMonth,settlementDay,settledTotals} from './v2-calendar.mjs';
import {monthView,reviewView} from './v2-calendar-view.mjs';
import {makeAccount,makeLedgerEntry} from './v2-accounts.mjs';
import {accountsView,accountFields,basisField} from './v2-accounts-view.mjs';
import {analyticsView} from './v2-analytics-view.mjs';
import {TABS,periodRange,movePeriod,selectAnalytics,metricsByCurrency,periodCsv} from './v2-analytics.mjs';
const root=document.querySelector('#workspace'), broker=document.querySelector('#broker-view'), key='trade-workspace-v1';
let db={days:{},trades:[],flows:[]}, page='Daily journal', date=new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Kolkata'}), editing=null,editorImport=null;
const motto='Maa ki choot aise kaam ki, jo roti na de shaam ki.';
try{const saved=localStorage.getItem(key);if(saved)db=JSON.parse(saved)}catch(e){alert('Saved journal could not be loaded.')}
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money=n=>Number(n).toFixed(2), sum=a=>a.reduce((s,t)=>s+Number(t.pnl||0),0), id=()=>crypto.randomUUID();
function save(){try{localStorage.setItem(key,JSON.stringify(db));document.querySelector('#ws-status').textContent='Saved on this device';scheduleCloud();return true}catch(e){alert('Storage failed. Export a backup before closing.');return false}}

let cloudToken='', cloudSha=null, cloudBase='', cloudBusy=false, cloudTimer, cloudReady=false;
const cloudRepo='https://api.github.com/repos/loveshsharma03-collab/Trade-Journal-Data';
const cloudUrl=cloudRepo+'/contents/journal.json';
function cloudStatus(s){let el=document.querySelector('#cloud-status');if(el)el.textContent=s;let nav=document.querySelector('#ws-status');if(nav)nav.textContent=s;}
async function cloudRequest(method='GET',body){
  const r=await fetch(cloudUrl,{
    method, cache:'no-store', redirect:'error',
    headers:{Authorization:'Bearer '+cloudToken,Accept:method==='GET'?'application/vnd.github.object+json':'application/vnd.github+json',...(body?{'Content-Type':'application/json'}:{})},
    ...(body?{body:JSON.stringify(body)}:{})
  });
  if(r.status===404&&method==='GET')return null;
  if(!r.ok)throw Error('GitHub request failed ('+r.status+'). Check token permissions or reconnect.');
  const data=await r.json();
  if(method==='GET'&&(data.type!=='file'||!/^[0-9a-f]{40}$/i.test(data.sha||'')))throw Error('GitHub did not return valid journal file metadata.');
  return data;
}
async function readCloudJournal(remote){
  if(remote.encoding==='base64'&&typeof remote.content==='string'&&remote.content.trim())return JSON.parse(decodeCloud(remote.content));
  // For larger files GitHub returns metadata without inline bytes. Read the exact revision.
  const r=await fetch(cloudRepo+'/git/blobs/'+remote.sha,{
    cache:'no-store', redirect:'error',
    headers:{Authorization:'Bearer '+cloudToken,Accept:'application/vnd.github.raw+json'}
  });
  if(!r.ok)throw Error('Could not download the cloud journal ('+r.status+'). This device was not changed.');
  return r.json();
}
function decodeCloud(s){return new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\s/g,'')),c=>c.charCodeAt(0)))}
function encodeCloud(s){let a=new TextEncoder().encode(s),out='';for(let i=0;i<a.length;i+=8192)out+=String.fromCharCode(...a.subarray(i,i+8192));return btoa(out)}
async function connectCloud(){if(cloudBusy)return;let token=document.querySelector('#cloud-token').value.trim();if(!token)return cloudStatus('Enter your private repository token.');cloudToken=token;document.querySelector('#cloud-token').value='';cloudBusy=true;cloudReady=false;try{let check=await fetch(cloudRepo,{cache:'no-store',redirect:'error',headers:{Authorization:'Bearer '+cloudToken,Accept:'application/vnd.github+json'}});if(!check.ok||!(await check.json()).private)throw Error('Private repository access could not be verified.');let remote=await cloudRequest();let local=JSON.stringify(db);if(remote){let x=await readCloudJournal(remote);if(!x||!x.days||!Array.isArray(x.trades)||!Array.isArray(x.flows)||(x.accounts!=null&&!Array.isArray(x.accounts))||(x.ledger!=null&&!Array.isArray(x.ledger))||(x.goals!=null&&!Array.isArray(x.goals)))throw Error('Invalid cloud journal.');if(local!==JSON.stringify(x)){let empty=!db.trades.length&&!db.flows.length&&!Object.keys(db.days).length&&!db.accounts?.length&&!db.ledger?.length&&!db.goals?.length;if(!empty&&!confirm('Cloud and local journals differ. Download a local backup first if needed. Replace local journal with cloud version? Cancel keeps both unchanged.'))throw Error('Sync cancelled; both copies preserved.');localStorage.setItem(key,JSON.stringify(x));db=x;}cloudSha=remote.sha;cloudBase=JSON.stringify(db);}else{cloudSha=null;cloudBase='';}cloudReady=true;render();cloudStatus('Connected to private GitHub');}catch(e){cloudToken='';cloudStatus(e.message);}finally{cloudBusy=false;}if(cloudReady&&!cloudSha)await pushCloud();}
async function pushCloud(){if(!cloudReady||cloudBusy)return;let snapshot=JSON.stringify(db);if(snapshot===cloudBase)return;cloudBusy=true;try{let remote=await cloudRequest();if((remote?.sha||null)!==cloudSha){cloudReady=false;throw Error('Cloud changed on another device. Local copy preserved; export backup and reconnect.');}let result=await cloudRequest('PUT',{message:'Save private trading journal',content:encodeCloud(snapshot),...(cloudSha?{sha:cloudSha}:{})});cloudSha=result.content.sha;cloudBase=snapshot;cloudStatus('Saved to private GitHub');}catch(e){cloudStatus(e.message);return;}finally{cloudBusy=false;}if(JSON.stringify(db)!==cloudBase)scheduleCloud();}
function scheduleCloud(){if(!cloudReady)return;clearTimeout(cloudTimer);cloudTimer=setTimeout(pushCloud,1500);}

let theme='dark';try{theme=localStorage.getItem('lodasur-theme')||'dark'}catch{};document.documentElement.dataset.theme=theme;
function toggleTheme(){theme=theme==='dark'?'light':'dark';document.documentElement.dataset.theme=theme;try{localStorage.setItem('lodasur-theme',theme)}catch{};let b=root.querySelector('.theme-toggle');if(b)b.textContent=theme==='dark'?'Light mode':'Dark mode';}
let selectedAccount='',historyType='';
const calendarFilters={account:'',instrument:''};
const istToday=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const currentReview=()=>globalThis.location?.hash.match(/^#day\/(\d{4}-\d\d-\d\d)$/)?.[1];
function setRoute(value){if(globalThis.history&&globalThis.location?.hash!==value)globalThis.history.pushState(null,'',value||globalThis.location.pathname+globalThis.location.search);}
function openReview(day){if(!validDay(day))return;date=day;page='Daily Trade Review';setRoute('#day/'+day);render();}
globalThis.addEventListener?.('popstate',()=>{const d=currentReview();if(validDay(d)){date=d;page='Daily Trade Review';}else if(page==='Daily Trade Review'){page='Calendar';}render();});
if(validDay(currentReview())){date=currentReview();page='Daily Trade Review';}
if(!validDay(date))date=istToday();
const pages=[['Dashboard','Dashboard'],['Accounts','Accounts'],['Daily journal','Trade Journal'],['Calendar','Trading Calendar'],['Performance Analytics','Performance Analytics'],['Strategies','Strategies'],['Trading Psychology','Trading Psychology'],['Reports','Reports'],['Settings','Settings']];
const labelFor=key=>pages.find(([k])=>k===key)?.[1]||key;
const analytics={period:'Monthly',anchor:istToday(),tab:'Overview',from:istToday(),to:istToday(),account:'',symbol:'',session:'',strategy:'',currency:''};
const navButtons=rows=>rows.map(([key,label])=>'<button data-page="'+key+'" class="'+(key===page?'active':'')+'"'+(key===page?' aria-current="page"':'')+'>'+label+'</button>').join('');
const extras=[['Trade log','Trade log'],['Capital','Legacy capital'],['Backup','Backup & sync'],['MT5 import','MT5 import']];
const mobile=[['Dashboard','Home'],['Calendar','Calendar'],['Daily journal','Journal'],['Performance Analytics','Analytics'],['More','More']];
const options=(a,v)=>a.map(x=>'<option '+(x===v?'selected':'')+'>'+esc(x)+'</option>').join('');
const field=(n,v='',type='text')=>'<label>'+esc(n)+'<input name="'+esc(n)+'" type="'+type+'" '+(type==='number'?'step="any"':'')+' value="'+esc(v)+'"></label>';
const notes=(n,v)=>'<label>'+esc(n)+'<textarea name="'+esc(n)+'">'+esc(v)+'</textarea></label>';
function render(){broker.hidden=page!=='MT5 import';root.innerHTML='<div class="layout"><nav><h2 class="wordmark"><span>Lavdaasur<b>Journal</b></span></h2>'+'<div class="desktop-nav">'+navButtons(pages)+'</div><div class="mobile-nav" aria-label="Mobile navigation">'+navButtons(mobile)+'</div>'+'<small id="ws-status">Local storage · IST dates</small></nav><section><h1>'+labelFor(page)+'</h1><div id="ws-content"></div><footer class="journal-motto">'+esc(motto)+'</footer></section></div>';const c=root.querySelector('#ws-content');if(page==='MT5 import')return;
if(page==='More'){c.innerHTML='<div class="panel tools">'+navButtons([...pages.filter(([k])=>!mobile.some(([p])=>p===k)),...extras])+'</div>';return;}
if(['Performance Analytics','Strategies','Trading Psychology','Reports'].includes(page)){c.innerHTML=analyticsView({trades:db.trades,accounts:db.accounts||[],ledger:db.ledger||[],today:istToday(),state:analytics,mode:page,goals:db.goals||[]});return;}
if(page==='Daily journal'){let d=db.days[date]||{};c.innerHTML='<div class="panel"><div class="fields">'+accountFields(db.accounts||[],selectedAccount,'quick-account')+basisField('').replace('name="pnlBasis"','name="quick-pnl-basis"')+'</div><label>Quick XM import<textarea id="quick-xm" placeholder="Paste one or more completed XM trades"></textarea></label><button data-action="quick-import">Import trade to calendar</button><p id="quick-status" role="status"></p></div><div class="tools"><input id="day" type="date" value="'+date+'"><button data-action="new">+ Add trade</button><button data-page="Trade log">Open trade log</button></div><form id="daily" class="panel">'+notes('Market plan',d['Market plan'])+notes('Observations',d.Observations)+notes('Emotions and lessons',d['Emotions and lessons'])+'<button>Save journal</button></form><h2>Trades for this day · '+money(sum(db.trades.filter(t=>t.date===date)))+'</h2>'+table(db.trades.filter(t=>t.date===date));}
if(page==='Trade log'){c.innerHTML='<div class="panel"><div class="fields">'+accountFields(db.accounts||[],selectedAccount,'quick-account')+basisField('').replace('name="pnlBasis"','name="quick-pnl-basis"')+'</div><label>Quick XM import<textarea id="quick-xm" placeholder="Paste one or more completed XM trades"></textarea></label><button data-action="quick-import">Import trade to calendar</button><p id="quick-status" role="status"></p></div><button data-action="new">+ Add trade</button><label>Search symbol<input id="search" type="search"></label><div id="trade-table">'+table(db.trades)+'</div>';}
if(page==='Settings')c.innerHTML='<section class="panel"><h2>Journal tools</h2><div class="tools">'+navButtons(extras)+'</div></section><section class="panel"><h2>Appearance</h2><button class="theme-toggle" aria-label="Switch colour theme" data-action="theme">'+(theme==='dark'?'Light mode':'Dark mode')+'</button></section><section class="panel"><h2>About</h2><img class="official-logo" src="./lavdaasur-logo.jpeg" alt="Lavdaasur Journal official logo"><p class="journal-motto">'+esc(motto)+'</p></section>';
if(page==='Dashboard'){const closed=db.trades.filter(t=>settlementDay(t));const v=settledTotals(closed,db.accounts||[]);c.innerHTML='<p class="journal-motto">'+esc(motto)+'</p><div class="fields"><div class="panel">Net realized P&amp;L<h2>'+esc(v.totals.map(t=>t.currency+' '+t.amount).join(' · ')||'Not available')+'</h2>'+(v.unknown?'<p>'+v.unknown+' unclassified trade(s)</p>':'')+'</div><div class="panel">Closed trades<h2>'+closed.length+'</h2></div></div><label>Group by<select id="group"><option>Month</option><option>Week</option></select></label><div id="bars"></div>';bars('Month');}
if(page==='Calendar')c.innerHTML=monthView({date,today:istToday(),trades:db.trades,accounts:db.accounts||[],filters:calendarFilters});
if(page==='Daily Trade Review')c.innerHTML=reviewView({date,trades:db.trades,accounts:db.accounts||[],ledger:db.ledger||[],filters:calendarFilters});
if(page==='Accounts')c.innerHTML=accountsView({accounts:db.accounts||[],ledger:db.ledger||[],trades:db.trades,today:istToday(),selected:selectedAccount,historyType});
if(page==='Capital'){c.innerHTML='<form id="capital" class="panel"><div class="fields">'+field('date',date,'date')+'<label>Market<select name="market">'+options(['Forex','Indian stocks','Crypto','Futures'],'Forex')+'</select></label><label>Type<select name="type">'+options(['Initial capital','Deposit','Withdrawal'],'Deposit')+'</select></label>'+field('amount','','number')+'</div><button>Save transaction</button></form>'+['Forex','Indian stocks','Crypto','Futures'].map(m=>'<div class="panel">'+m+' · Net funding '+money(db.flows.filter(f=>f.market===m).reduce((s,f)=>s+Number(f.amount)*(f.type==='Withdrawal'?-1:1),0))+'</div>').join('')+db.flows.map(f=>'<p>'+esc(f.date+' · '+f.market+' · '+f.type+' · '+f.amount)+' <button data-flow="'+f.id+'">Delete</button></p>').join('');}
if(page==='Backup')c.innerHTML='<p>Local copies are retained. Connect to your private GitHub repository to sync. Your token stays in memory for this session only.</p><div class="panel"><h2>Private GitHub sync</h2><label>Fine-grained GitHub token<input id="cloud-token" type="password" autocomplete="off"></label><button data-action="cloud-connect">Connect / load cloud journal</button> <button data-action="cloud-save">Sync now</button><p id="cloud-status">'+(cloudReady?'Connected':'Not connected')+'</p></div><button data-action="export">Download backup</button><label>Restore backup (replaces local journal)<input id="restore" type="file" accept=".json"></label>';
}
function table(a){return '<div class="scroll"><table><thead><tr><th>Date / opening time</th><th>Symbol</th><th>Direction</th><th>Net P&L</th><th>Actions</th></tr></thead><tbody>'+[...a].sort((x,y)=>(x.opened||x.date).localeCompare(y.opened||y.date)).map(t=>'<tr><td>'+esc(t.date+(t.opened?' '+t.opened.slice(11):''))+'</td><td>'+esc(t.symbol)+'</td><td>'+esc(t.direction)+'</td><td class="'+(Number(t.pnl)>0?'positive':'negative')+'">'+money(t.pnl)+'</td><td><button data-edit="'+t.id+'">Edit</button> <button data-delete="'+t.id+'">Delete</button></td></tr>').join('')+'</tbody></table></div>'+(a.length?'':'<p>No trades yet.</p>')}
function bars(group){
const groups=new Map();
for(const t of db.trades){const day=settlementDay(t);if(!day)continue;let k=day.slice(0,7);
if(group==='Week'){const d=new Date(day+'T00:00:00Z');d.setUTCDate(d.getUTCDate()-(d.getUTCDay()+6)%7);k=d.toISOString().slice(0,10);}
if(!groups.has(k))groups.set(k,[]);groups.get(k).push(t);}
const rows=[...groups.keys()].sort().map(k=>[k,settledTotals(groups.get(k),db.accounts||[])]);
const maxima=new Map();
for(const [,r] of rows)for(const t of r.totals)maxima.set(t.currency,Math.max(maxima.get(t.currency)||1,Math.abs(Number(t.amount))));
root.querySelector('#bars').innerHTML=rows.map(([k,r])=>'<div class="panel"><strong>'+esc(k)+'</strong>'+r.totals.map(t=>'<p>'+esc(t.currency+' '+t.amount)+'<br><meter min="0" max="'+maxima.get(t.currency)+'" value="'+Math.abs(Number(t.amount))+'" aria-label="'+esc(t.currency+' '+t.amount)+'"></meter></p>').join('')+(r.unknown?'<p>'+r.unknown+' unclassified trade(s)</p>':'')+'</div>').join('')||'<p>No closed trades yet.</p>';}

function editor(t={}){editing=t.id||null;editorImport=null;let c=root.querySelector('#ws-content');c.innerHTML='<form id="trade" class="panel"><h2>'+ (editing?'Edit trade':'New trade')+'</h2><label>Paste XM trade details<textarea id="xm-paste" placeholder="Copy one expanded XM trade and paste here"></textarea></label><button type="button" data-action="xm-fill">Auto-fill Trade</button><p id="xm-result" role="status"></p><div class="fields">'+field('date',t.date||date,'date')+field('symbol',t.symbol||'XAUUSD')+'<label>Direction<select name="direction">'+options(['Buy','Sell'],t.direction)+'</select></label>'+['lots','entry','exit','SL','TP','pnl'].map(n=>field(n,t[n],'number')).join('')+field('ticket',t.ticket)+field('orderId',t.orderId)+field('orderType',t.orderType)+accountFields(db.accounts||[],t.accountId||selectedAccount)+basisField(t.pnlBasis)+field('commissionCost',t.commissionCost,'number')+field('swapCost',t.swapCost,'number')+field('otherTradingCost',t.otherTradingCost,'number')+field('opened',t.opened,'datetime-local')+field('closed',t.closed,'datetime-local')+field('session',t.session)+field('close reason',t['close reason'])+field('grade',t.grade)+'</div>'+[['Strategies',['EMA','FVG','Liquidity sweep','Support','Resistance','Breakout','Breakdown','Order block']],['Goods',['Patience','Discipline','Followed plan','Controlled risk','Accepted loss']],['Bads',['Fear','FOMO','Revenge trading','Overtrading','Moved stop loss','Impulsive entry']]].map(([n,a])=>'<fieldset><legend>'+n+'</legend>'+a.map(x=>'<label><span><input type="checkbox" name="'+n+'" value="'+x+'" '+((t[n]||[]).includes(x)?'checked':'')+'> '+x+'</span></label>').join('')+'</fieldset>').join('')+notes('Remarks',t.Remarks)+notes('Lesson',t.Lesson)+notes('Emotion',t.Emotion)+'<label>Chart screenshot<input type="file" name="image" accept="image/png,image/jpeg,image/webp"></label>'+(t.image?'<img src="'+esc(t.image)+'" alt="Saved chart">':'')+'<div class="tools"><button>Save trade</button><button type="button" data-action="cancel">Cancel</button></div></form>';c.querySelector('[name=symbol]').required=true;c.querySelector('[name=date]').required=true;c.querySelector('[name=pnl]').required=true;}
root.addEventListener('click',e=>{let b=e.target.closest('button');if(!b)return;let d=b.dataset;if(d.action==='theme'){toggleTheme()}else if(d.page){page=d.page;if(currentReview())setRoute('');render()}else if(d.day){openReview(d.day)}else if(d.anTab&&TABS.includes(d.anTab)){analytics.tab=d.anTab;render()}
else if(d.goalId){const previous=db;db={...db,goals:(db.goals||[]).map(g=>g.id===d.goalId?{...g,done:!g.done}:g)};if(!save())db=previous;else render();}
else if(d.action==='an-prev'||d.action==='an-next'){analytics.anchor=movePeriod(analytics.period,analytics.anchor,d.action==='an-prev'?-1:1,analytics);render();}
else if(d.action==='an-csv'){try{const range=periodRange(analytics.period,analytics.anchor,analytics);const report=metricsByCurrency(selectAnalytics(db.trades,db.accounts||[],range,analytics));const u=URL.createObjectURL(new Blob([periodCsv(report,range)],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=u;a.download='lavdaasur-'+range.from+'-to-'+range.to+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(u),1000);}catch(err){alert(err.message);}}
else if(d.action==='cal-prev'||d.action==='cal-next'){date=shiftMonth(date,d.action==='cal-prev'?-1:1);render()}else if(d.action==='cal-today'){date=istToday();render()}else if(d.edit)editor(db.trades.find(t=>t.id===d.edit));else if(d.delete&&confirm('Delete this trade?')){db.trades=db.trades.filter(t=>t.id!==d.delete);save();render()}else if(d.flow&&confirm('Delete transaction?')){db.flows=db.flows.filter(f=>f.id!==d.flow);save();render()}else if(d.action==='quick-import'){let status=root.querySelector('#quick-status');try{const {trades,errors}=parseXMTrades(root.querySelector('#quick-xm').value);
const quickAccountId=root.querySelector('[name="quick-account"]')?.value||'';
const quickAccount=(db.accounts||[]).find(a=>a.id===quickAccountId);
const quickBasis=root.querySelector('[name="quick-pnl-basis"]')?.value||'';
const oldLength=db.trades.length;let duplicates=0,added=0,warnings=0,first,existing;
for(const v of trades){if(quickAccount){v.accountId=quickAccount.id;v.currency=quickAccount.currency;}if(quickBasis==='net')v.pnlBasis='net';
if(quickBasis==='gross')v.warnings.push('Verify signed trading costs in Edit trade before classifying gross P&L.');
if(!v.opened||!v.closed){errors.push({message:'Copy both opening and closing times.'});continue;}
const match=findXMDuplicate(db.trades,v);if(match){duplicates++;existing??=match;continue;}
db.trades.push({...v,id:id(),Strategies:[],Goods:[],Bads:[]});added++;warnings+=v.warnings.length;first??=v.date;
}
const msg=added+' imported · '+duplicates+' duplicate(s) · '+errors.length+' failed'+(warnings?' · '+warnings+' warning(s)':'')+(errors.length?' · '+errors[0].message:'');
if(added){if(!save()){db.trades.length=oldLength;status.textContent='No trades imported because the journal could not be saved.';return;}date=first;page='Daily journal';render();root.querySelector('#quick-status').textContent=msg;}
else if(existing&&duplicates===1&&!errors.length){editor(existing);root.querySelector('#xm-result').textContent='This trade is already saved. You can edit it here.';}
else status.textContent=msg;}catch(err){status.textContent=err.message;}}else if(d.action==='xm-fill'){let f=root.querySelector('#trade'),status=root.querySelector('#xm-result');try{let v=parseXM(root.querySelector('#xm-paste').value);const chosen=(db.accounts||[]).find(a=>a.id===f.elements.namedItem('accountId')?.value);if(chosen){v.accountId=chosen.id;v.currency=chosen.currency;}
const existing=findXMDuplicate(db.trades,v,editing);if(existing){editor(existing);root.querySelector('#xm-result').textContent='This import matches a saved trade. Its existing notes and screenshots were kept.';return;}editorImport=v;for(let [k,val] of Object.entries(v)){let el=f.elements.namedItem(k);if(el)el.value=val;}status.textContent='Trade fields filled. Review values and save.'+(v.warnings.length?' '+v.warnings.join(' '):'');}catch(err){status.textContent=err.message;}}else if(d.action==='new')editor();else if(d.action==='cancel')render();else if(d.action==='cloud-connect')connectCloud();else if(d.action==='cloud-save')pushCloud();else if(d.action==='export'){let u=URL.createObjectURL(new Blob([JSON.stringify(db)],{type:'application/json'})),a=document.createElement('a');a.href=u;a.download='trade-journal-backup.json';a.click();setTimeout(()=>URL.revokeObjectURL(u),1000)}});
root.addEventListener('input',e=>{if(e.target.closest('#daily')){db.days[date]=Object.fromEntries(new FormData(e.target.form));save()}if(e.target.id==='search')root.querySelector('#trade-table').innerHTML=table(db.trades.filter(t=>t.symbol.toLowerCase().includes(e.target.value.toLowerCase())))});
root.addEventListener('change',async e=>{let t=e.target;if(t.id==='day'){date=t.value||date;render()}if(/^analytics-(period|account|symbol|strategy|session|currency|from|to)$/.test(t.id)){analytics[t.id.slice(10)]=t.value;render();}
if(t.id==='v2-account-select'){selectedAccount=t.value;render();}if(t.id==='v2-history-type'){historyType=t.value;render();}if(t.id==='month'&&validDay(t.value+'-01')){date=t.value+'-01';render()}if(t.id==='calendar-account'||t.id==='calendar-instrument'){calendarFilters[t.id==='calendar-account'?'account':'instrument']=t.value;render()}if(t.id==='group')bars(t.value);if(t.id==='restore'&&t.files[0]){try{let x=JSON.parse(await t.files[0].text());if(!x.days||!Array.isArray(x.trades)||!Array.isArray(x.flows)||(x.accounts!=null&&!Array.isArray(x.accounts))||(x.ledger!=null&&!Array.isArray(x.ledger))||(x.goals!=null&&!Array.isArray(x.goals)))throw Error();if(confirm('Replace local journal with this backup?')){db=x;save();render()}}catch{alert('Invalid backup')}}});
root.addEventListener('submit',async e=>{e.preventDefault();let f=e.target,fd=new FormData(f),v=Object.fromEntries(fd);if(f.id==='v2-goal'){const title=String(v.title||'').trim().slice(0,140);if(!title)return;const previous=db;db={...db,goals:[...(db.goals||[]),{id:id(),title,category:String(v.category||'Discipline'),done:false,created:istToday()}]};if(!save())db=previous;else render();return;}
if(f.id==='v2-account'||f.id==='v2-funding'){
 const status=root.querySelector('#accounts-status');
 const previous=db;
 try{
   if(f.id==='v2-account'){
     const account=makeAccount(v,id());db={...db,accounts:[...(db.accounts||[]),account]};
     if(!save()){db=previous;return;}selectedAccount=account.id;
   }else{
     const account=(db.accounts||[]).find(a=>a.id===v.accountId);
     const entry=makeLedgerEntry(v,account,id());db={...db,ledger:[...(db.ledger||[]),entry]};
     if(!save()){db=previous;return;}selectedAccount=entry.accountId;
   }
   render();root.querySelector('#accounts-status').textContent='Saved on this device.';
 }catch(err){db=previous;status.textContent=err.message;}
 return;}
if(f.id==='daily'){db.days[date]=v;save();return}if(f.id==='capital'){if(!(Number(v.amount)>0)||!v.date){alert('Enter a date and positive amount');return}db.flows.push({...v,id:id()});}if(f.id==='trade'){let old=db.trades.find(t=>t.id===editing),file=fd.get('image');delete v.image;v={...old,...editorImport,...v};v.image=old?.image||'';if(v.accountId){const a=(db.accounts||[]).find(x=>x.id===v.accountId);if(!a){root.querySelector('#xm-result').textContent='Choose a saved account.';return;}v.currency=a.currency;}
else if(old?.accountId){delete v.accountId;delete v.currency;}
for(const key of ['commissionCost','swapCost','otherTradingCost'])if(v[key]==='')delete v[key];
if(v.pnlBasis==='gross'&&!['commissionCost','swapCost','otherTradingCost'].some(k=>v[k]!=null)){root.querySelector('#xm-result').textContent='For gross P&L, record the known trading costs or enter an explicit zero.';return;}
if(v.opened)v.date=v.opened.slice(0,10);if(v.closed)v.realizedDate=v.closed.slice(0,10);else delete v.realizedDate;
const existing=findXMDuplicate(db.trades,v,editing);if(existing){root.querySelector('#xm-result').textContent='This ticket is already saved. Open that trade to add notes or screenshots.';return;}if(file?.size){if(file.size>1500000){alert('Use an image under 1.5 MB');return}v.image=await new Promise((res,rej)=>{let r=new FileReader();r.onload=()=>res(r.result);r.onerror=rej;r.readAsDataURL(file)})}for(let n of ['Strategies','Goods','Bads'])v[n]=fd.getAll(n);v.id=editing||id();const previous=db.trades;
db.trades=[...previous.filter(t=>t.id!==v.id),v];if(!save()){db.trades=previous;return;}date=v.date;if(page==='Daily Trade Review'){openReview(date);}else render();return;}if(save())render()});render();