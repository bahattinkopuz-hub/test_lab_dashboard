const todayTR = () => new Intl.DateTimeFormat("en-CA", {timeZone:"Europe/Istanbul", year:"numeric", month:"2-digit", day:"2-digit"}).format(new Date());
const state = { allRuns: [], runs: [], current: null, filter: "all", sortKey: "opened_at", sortDirection: "desc", runSymbol: "all", runStartDate: todayTR(), runEndDate: todayTR() };
const $ = id => document.getElementById(id);
const esc = value => String(value ?? "—").replace(/[&<>'"]/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;","'":"&#39;",'"':"&quot;"}[c]));
const num = (value, digits=2) => value === null || value === undefined || Number.isNaN(Number(value)) ? "—" : new Intl.NumberFormat("tr-TR", {minimumFractionDigits:digits, maximumFractionDigits:digits}).format(Number(value));
const date = value => { if (!value) return "—"; const d = new Date(value); return Number.isNaN(d.getTime()) ? value : new Intl.DateTimeFormat("tr-TR", {dateStyle:"short", timeStyle:"medium", timeZone:"Europe/Istanbul"}).format(d); };
const duration = (a,b) => { if (!a || !b) return "—"; const ms = new Date(b)-new Date(a); if (!Number.isFinite(ms)) return "—"; const h=Math.floor(ms/3600000), m=Math.floor(ms%3600000/60000); return `${h}s ${m}d`; };
const decimals = symbol => /JPY/.test(String(symbol)) ? 3 : /EURUSD|GBPUSD|AUDUSD|NZDUSD|USDCAD|USDCHF/.test(String(symbol)) ? 5 : 2;
const price = (symbol, value) => num(value, decimals(symbol));
const signed = (value, digits=2) => { const n=Number(value); return Number.isFinite(n) ? `${n >= 0 ? "+" : ""}${num(n,digits)}` : "—"; };
const tradeSortTypes = { symbol:"text", side:"text", opened_at:"date", entry_price:"number", exit_price:"number", exit_reason:"text", pip_result:"number", r_result:"number", duration:"duration", closed_at:"date" };
const defaultSortDirection = key => tradeSortTypes[key] === "text" ? "asc" : "desc";
function sortValue(trade, key) {
  if (key === "duration") {
    const value = new Date(trade.closed_at).getTime() - new Date(trade.opened_at).getTime();
    return Number.isFinite(value) ? value : null;
  }
  if (tradeSortTypes[key] === "date") {
    const value = new Date(trade[key]).getTime();
    return Number.isFinite(value) ? value : null;
  }
  if (tradeSortTypes[key] === "number") {
    const value = Number(trade[key]);
    return Number.isFinite(value) ? value : null;
  }
  const value = trade[key];
  return value === null || value === undefined || value === "" ? null : String(value);
}
function compareTrades(left, right) {
  const a=sortValue(left,state.sortKey), b=sortValue(right,state.sortKey);
  if (a === null && b === null) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  const comparison = tradeSortTypes[state.sortKey] === "text"
    ? a.localeCompare(b,"tr",{sensitivity:"base",numeric:true})
    : a-b;
  return state.sortDirection === "asc" ? comparison : -comparison;
}
function updateSortHeaders() {
  document.querySelectorAll("#tradeTable th[data-sort-key]").forEach(header => {
    const active=header.dataset.sortKey===state.sortKey;
    header.setAttribute("aria-sort",active ? (state.sortDirection==="asc" ? "ascending" : "descending") : "none");
    const button=header.querySelector(".sort-button"), indicator=header.querySelector(".sort-indicator");
    if (button) button.classList.toggle("active",active);
    if (indicator) indicator.textContent=active ? (state.sortDirection==="asc" ? "▲" : "▼") : "↕";
  });
}
function changeTradeSort(key) {
  if (!(key in tradeSortTypes)) return;
  if (state.sortKey===key) state.sortDirection=state.sortDirection==="asc" ? "desc" : "asc";
  else { state.sortKey=key; state.sortDirection=defaultSortDirection(key); }
  renderTrades();
}
function setOptions(select, values, allLabel) { const selected=select.value; const unique=[...new Set(values.filter(Boolean).map(String))].sort((a,b)=>a.localeCompare(b)); select.innerHTML = `<option value="all">${allLabel}</option>` + unique.map(v=>`<option value="${esc(v)}">${esc(v)}</option>`).join(""); if(unique.includes(selected)) select.value=selected; }
function renderRunSymbolOptions() { const select=$("runSymbolSelect"), symbols=state.allRuns.flatMap(run=>run.symbols||[]); setOptions(select,symbols,"Hepsi"); if (![...select.options].some(option=>option.value===state.runSymbol)) state.runSymbol="all"; select.value=state.runSymbol; }
function renderRunOptions() { const select=$("runSelect"); select.innerHTML=state.runs.length ? state.runs.map((run,i)=>`<option value="${i}">${esc(run.source)} · ${esc(run.label)} · ${run.trade_count} işlem</option>`).join("") : '<option value="" disabled>Filtreye uyan test yok</option>'; select.disabled=!state.runs.length; $("runCount").textContent=`${state.runs.length} çalışma`; }
function clearRunDetail(message="Filtreye uyan işlem yok.") { state.current=null; $("footerMeta").textContent="—"; $("metrics").innerHTML=""; $("symbolBody").innerHTML=""; $("tradeBody").innerHTML=`<tr><td colspan="10" class="history-empty">${esc(message)}</td></tr>`; $("tradeTotals").innerHTML=""; }
async function filterRuns() { state.runSymbol=$("runSymbolSelect").value; state.runStartDate=$("runStartDate").value; state.runEndDate=$("runEndDate").value; const validDates=state.runStartDate && state.runEndDate && state.runStartDate<=state.runEndDate; state.runs=validDates ? state.allRuns.filter(run=>(!run.run_date || (run.run_date>=state.runStartDate && run.run_date<=state.runEndDate)) && (state.runSymbol==="all" || (run.symbols||[]).includes(state.runSymbol))) : []; renderRunOptions(); if(state.runs.length) await loadRun(0); else clearRunDetail(validDates ? "Filtreye uyan test yok." : "Başlangıç tarihi bitiş tarihinden sonra olamaz."); }
async function loadRuns() { const response=await fetch("/test/api/runs",{cache:"no-store"}); const body=await response.json(); state.allRuns=body.runs||[]; renderRunSymbolOptions(); await filterRuns(); }
async function loadRun(index) { const run=state.runs[Number(index)]; if(!run) return; const response=await fetch(`/test/api/run?source=${encodeURIComponent(run.source)}&path=${encodeURIComponent(run.path)}`,{cache:"no-store"}); state.current=await response.json(); state.filter="all"; state.sortKey="opened_at"; state.sortDirection="desc"; document.querySelectorAll("#tradeFilters .filter").forEach(b=>b.classList.toggle("active",b.dataset.filter==="all")); render(); }
function render() {
  const run=state.current, metrics=run.metrics||{}, trades=run.trades||[];
  $("footerMeta").textContent=`${run.path} · ${new Date().toLocaleTimeString("tr-TR")}`;
  const best=trades.filter(t=>Number.isFinite(Number(t.pip_result))).reduce((a,t)=>!a||Number(t.pip_result)>Number(a.pip_result)?t:a,null);
  const worst=trades.filter(t=>Number.isFinite(Number(t.pip_result))).reduce((a,t)=>!a||Number(t.pip_result)<Number(a.pip_result)?t:a,null);
  const longest=trades.reduce((a,t)=>!a||((new Date(t.closed_at)-new Date(t.opened_at))>(new Date(a.closed_at)-new Date(a.opened_at)))?t:a,null);
  const tradeCard=(label,t,field="pip")=>{ if(!t) return [label,"—","İşlem kaydı yok"]; const value=field==="duration"?duration(t.opened_at,t.closed_at):`${signed(t.pip_result,2)} pip`; return [label,value,`${date(t.opened_at)} → ${date(t.closed_at)}`]; };
  const cards=[["Toplam işlem",metrics.closed_trades,"Seçili test çalışması"], ["Kazanan",metrics.wins,"Seçili test çalışması"], ["Kaybeden",metrics.losses,"Seçili test çalışması"], ["Net pip / puan",num(metrics.net_pips,2),"Seçili test çalışması"], ["Net R",num(metrics.total_r,2),"Seçili test çalışması"], tradeCard("En kârlı işlem",best), tradeCard("En zararlı işlem",worst), tradeCard("En uzun işlem",longest,"duration")];
  $("metrics").innerHTML=cards.map(([a,b,c])=>`<article class="hero-card"><div class="hero-label">${a}</div><div class="hero-value metric">${esc(b)}</div><div class="hero-meta">${esc(c)}</div></article>`).join("");
  renderSymbols(); renderTrades();
}
function symbolRows() { const summary=state.current?.summary||{}, symbols=summary.symbols; if(Array.isArray(symbols)) return symbols; if(symbols && typeof symbols==="object") return Object.entries(symbols).map(([symbol,row])=>({...row,symbol})); const grouped={}; for(const t of state.current?.trades||[]){const s=t.symbol||"?"; const r=grouped[s] ||= {symbol:s,closed_trades:0,wins:0,losses:0,net_pips:0,total_r:0}; const p=Number(t.pip_result||0), rr=Number(t.r_result||0); r.closed_trades++; r.wins+=p>0?1:0; r.losses+=p<0?1:0; r.net_pips+=p; r.total_r+=rr;} return Object.values(grouped); }
function renderSymbols() { $("symbolBody").innerHTML=symbolRows().map(r=>`<tr><td><strong>${esc(r.symbol)}</strong></td><td>${num(r.closed_trades,0)}</td><td class="positive">${num(r.wins,0)}</td><td class="negative">${num(r.losses,0)}</td><td class="${Number(r.net_pips)>=0?'positive':'negative'}">${num(r.net_pips,2)}</td><td>${num(r.total_r ?? r.average_r,2)}</td><td>${num(r.profit_factor,2)}</td><td>${Number(r.net_pips)>=0?'Kârlı':'Zararlı'}</td></tr>`).join(""); }
function renderTrades() { const all=state.current?.trades||[], symbols=[...new Set(all.map(t=>t.symbol).filter(Boolean))], reasons=[...new Set(all.map(t=>t.exit_reason).filter(Boolean))]; setOptions($("symbolSelect"),symbols,"Tüm semboller"); setOptions($("reasonSelect"),reasons,"Tüm kapanma nedenleri"); const sf=$("symbolSelect").value, rf=$("reasonSelect").value; const filtered=all.filter(t=>(sf==="all"||t.symbol===sf)&&(rf==="all"||t.exit_reason===rf)&&(state.filter==="all"||(state.filter==="wins"?Number(t.pip_result)>0:Number(t.pip_result)<0))); const rows=filtered.map((trade,index)=>({trade,index})).sort((a,b)=>compareTrades(a.trade,b.trade)||(b.index-a.index)).map(item=>item.trade); $("tradeBody").innerHTML=rows.map(t=>{const pip=Number(t.pip_result), rr=Number(t.r_result??0), sideClass=t.side==="BUY"?"side-buy":t.side==="SELL"?"side-sell":""; return `<tr><td><strong>${esc(t.symbol)}</strong></td><td class="${sideClass}">${esc(t.side)}</td><td>${date(t.opened_at)}</td><td>${price(t.symbol,t.entry_price)}</td><td>${price(t.symbol,t.exit_price)}</td><td>${esc(t.exit_reason)}</td><td class="trade-pip ${pip>=0?'positive':'negative'}">${signed(pip,2)}</td><td class="${rr>=0?'positive':'negative'}">${signed(rr,2)}R</td><td>${duration(t.opened_at,t.closed_at)}</td><td>${date(t.closed_at)}</td></tr>`}).join(""); const netPips=rows.reduce((x,t)=>x+Number(t.pip_result??0),0), totalR=rows.reduce((x,t)=>x+Number(t.r_result??0),0); $("tradeTotals").innerHTML=`<span>Gösterilen: <b>${rows.length}</b></span><span>Net pip / puan: <b>${num(netPips,2)}</b></span><span>Toplam R: <b>${num(totalR,2)}R</b></span>`; updateSortHeaders(); }
$("runSelect").addEventListener("change",e=>loadRun(e.target.value)); $("runSymbolSelect").addEventListener("change",()=>filterRuns()); $("runStartDate").addEventListener("change",()=>filterRuns()); $("runEndDate").addEventListener("change",()=>filterRuns()); $("symbolSelect").addEventListener("change",renderTrades); $("reasonSelect").addEventListener("change",renderTrades); $("reload").addEventListener("click",()=>loadRuns()); document.querySelectorAll("#tradeFilters .filter").forEach(b=>b.addEventListener("click",()=>{state.filter=b.dataset.filter;document.querySelectorAll("#tradeFilters .filter").forEach(x=>x.classList.toggle("active",x===b));renderTrades();})); document.querySelectorAll("#tradeTable .sort-button").forEach(button=>button.addEventListener("click",()=>changeTradeSort(button.dataset.sortKey))); $("runStartDate").value=state.runStartDate; $("runEndDate").value=state.runEndDate; loadRuns().catch(error=>console.error("Testler okunamadı:",error));
