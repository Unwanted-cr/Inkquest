const KEY="inkquest-v1", $=id=>document.getElementById(id), fmt=n=>Number(n||0).toLocaleString();
const iso=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
const date=s=>new Date(s+"T12:00:00"), today=()=>iso(new Date()), add=(s,n)=>{const d=date(s);d.setDate(d.getDate()+n);return iso(d)}, gap=(a,b)=>Math.round((date(b)-date(a))/864e5);
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>`&#${c.charCodeAt(0)};`);
const sum=list=>list.reduce((s,x)=>s+x.words,0);
const uid=()=>crypto.randomUUID?.()||Date.now().toString(36)+Math.random().toString(36).slice(2), covers={}, wc=t=>(String(t).match(/\S+/g)||[]).length;
let db={projects:[],logs:[]}, editing=null, logging=null, locked=false;
const valid=x=>x&&Array.isArray(x.projects)&&Array.isArray(x.logs)&&x.projects.every(p=>p&&Number.isFinite(+p.id)&&typeof p.title==="string"&&Number.isFinite(+p.goal)&&Number.isFinite(+p.words))&&x.logs.every(l=>l&&Number.isFinite(+l.projectId)&&typeof l.date==="string"&&Number.isFinite(+l.words));
let toastTimer;
function toast(msg,label,fn){
  let t=$("toast");if(!t){t=document.createElement("div");t.id="toast";document.body.append(t)}
  t.innerHTML=`<span>${esc(msg)}</span>`+(label?`<button>${esc(label)}</button>`:"");
  t.hidden=false;
  if(label)t.querySelector("button").onclick=()=>{t.hidden=true;fn()};
  clearTimeout(toastTimer);toastTimer=setTimeout(()=>{t.hidden=true},8000);
}
function recalc(d=db){
  for(const p of d.projects){
    const L=d.logs.filter(x=>x.projectId===p.id);
    p.words=(p.startWords||0)+sum(L);
    p.chapters=(p.startChapters||0)+L.reduce((s,x)=>s+x.chapters,0);
  }
}
function upgrade(data){
  data.logs.forEach(l=>{l.chapters=+l.chapters||0;l.notes=l.notes??"";l.id??=uid()});
  data.projects.forEach(p=>{p.chapters=+p.chapters||0;
    const logs=data.logs.filter(x=>x.projectId===p.id);
    p.startDate??=[iso(new Date(p.id)),...logs.map(x=>x.date)].sort()[0];
    p.startWords??=Math.max(0,p.words-sum(logs));
    p.startChapters??=Math.max(0,p.chapters-logs.reduce((s,x)=>s+x.chapters,0));
    p.status??="Active";
  });
  recalc(data);
  return data;
}
try{db=upgrade(JSON.parse(localStorage.getItem(KEY))||db)}catch{
  locked=true;
  try{const raw=localStorage.getItem(KEY);if(raw&&!localStorage.getItem("inkquest-corrupt"))localStorage.setItem("inkquest-corrupt",raw)}catch{}
  alert("Saved data could not be read. Saving is paused so nothing gets overwritten. Open Stats and import a backup.");
}
const idb=()=>new Promise((ok,no)=>{const r=indexedDB.open("inkquest",2);r.onupgradeneeded=()=>{for(const n of ["data","covers"])if(!r.result.objectStoreNames.contains(n))r.result.createObjectStore(n)};r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)});
async function idbSave(data){const store=(await idb()).transaction("data","readwrite").objectStore("data");store.put(data,KEY)}
async function setCover(id,data){
  if(data)covers[id]=data;else delete covers[id];
  try{const st=(await idb()).transaction("covers","readwrite").objectStore("covers");data?st.put(data,id):st.delete(id)}
  catch{const p=db.projects.find(q=>q.id===id);if(p&&data)p.cover=data}
}
async function loadCovers(){
  try{const st=(await idb()).transaction("covers").objectStore("covers");
    await new Promise(ok=>{const r=st.openCursor();r.onsuccess=()=>{const c=r.result;if(c){covers[c.key]=c.value;c.continue()}else ok()};r.onerror=()=>ok()})}catch{}
}
async function migrateCovers(){
  let changed=false;
  for(const p of db.projects)if(typeof p.cover==="string"&&p.cover){const data=p.cover;delete p.cover;await setCover(p.id,data);changed=true}
  if(changed)save();
}
const save=()=>{
  if(locked){alert("Saving is paused because your saved data could not be read. Import a backup first.");return}
  recalc();db.updated=Date.now();
  let local=true;try{localStorage.setItem(KEY,JSON.stringify(db))}catch{local=false}
  idbSave(JSON.parse(JSON.stringify(db))).catch(()=>{if(!local)alert("Could not save. Export a backup now.")});
  render();
};

function projection(p,left){
  const t=today(), span=Math.min(7,Math.max(1,gap(p.startDate,t)+1)), from=add(t,-(span-1));
  const avg=sum(db.logs.filter(x=>x.projectId===p.id&&x.date>=from&&x.date<=t))/span;
  if(!(avg>0))return "";
  const n=Math.ceil(left/avg), rate=fmt(Math.round(avg));
  if(n>3650)return `<br>📅 At your recent pace (${rate} words a day) the finish is over 10 years away.`;
  const fin=add(t,n), when=date(fin).toLocaleDateString("en",{month:"short",day:"numeric",year:"numeric"});
  let vs="";
  if(p.deadline){const d=gap(fin,p.deadline);vs=d>=0?` That's ${d} day${d===1?"":"s"} before your deadline.`:` That's ${-d} day${d===-1?"":"s"} after your deadline.`}
  return `<br>📅 At your recent pace (${rate} words a day) you finish around <b>${when}</b>.${vs}`;
}
function pace(p){
  const left=Math.max(0,p.goal-p.words);
  if(!left)return "Word goal reached";
  if(p.status==="Paused")return "Paused";
  const proj=projection(p,left);
  if(!p.deadline)return `${fmt(left)} words left. Add a deadline to see your pace.${proj}`;
  const t=today(), days=gap(t,p.deadline)+1;
  if(days<=0)return `Deadline passed with ${fmt(left)} words left${proj}`;
  const total=Math.max(1,gap(p.startDate,p.deadline)+1), done=Math.min(total,Math.max(0,gap(p.startDate,t)));
  const expected=p.startWords+(p.goal-p.startWords)*done/total, daily=Math.ceil(left/days);
  const state=p.words<expected?"Behind schedule":p.words>expected+daily?"Ahead of schedule":"On schedule";
  return `<b>${state}</b><br>${fmt(daily)} a day, ${fmt(Math.min(left,daily*7))} a week, ${fmt(Math.min(left,daily*30))} per 30 days. ${days} days left, including today.${proj}`;
}
function goals(p){
  if(p.status!=="Active")return "";
  const t=today(), week=add(t,-((date(t).getDay()+6)%7)), month=t.slice(0,8)+"01";
  const periods=[["Today",p.daily,t,add(t,-1),"Yesterday"],["This week",p.weekly,week,add(week,-7),"Last week"],["This month",p.monthly,month,add(month,-1).slice(0,8)+"01","Last month"]];
  const words=(from,to)=>sum(db.logs.filter(x=>x.projectId===p.id&&x.date>=from&&x.date<to));
  return periods.filter(x=>x[1]>0).map(([name,goal,from,prev,prevName])=>{
    const now=words(from,add(t,1)), past=p.startDate<=prev?` · ${prevName}: ${words(prev,from)>=goal?"achieved":"not achieved"}`:"";
    return `<div class="goal">${name}: ${fmt(now)} / ${fmt(goal)} ${now>=goal?"✓ achieved":"(in progress)"}${past}</div>`;
  }).join("");
}
let period="daily";
function drawChart(){
  for(const b of tabs.children){const on=b.dataset.period===period;b.style.background=on?"#8064d5":"var(--panel2)";b.style.borderColor=on?"#c7b7ff":"var(--line)";b.style.color=on?"#fff":"var(--text)";}
  const t=today(), monday=add(t,-((date(t).getDay()+6)%7)), month=n=>{const d=date(t);d.setDate(1);d.setMonth(d.getMonth()+n);return iso(d)};
  const count={daily:7,weekly:8,monthly:6}[period];
  const start=i=>period==="daily"?add(t,i):period==="weekly"?add(monday,i*7):month(i);
  const bars=Array.from({length:count},(_,i)=>{
    const from=start(i-count+1), to=start(i-count+2), d=date(from);
    const label=period==="daily"?"SMTWTFS"[d.getDay()]:period==="weekly"?`${d.getDate()}/${d.getMonth()+1}`:d.toLocaleString("en",{month:"short"});
    const logs=db.logs.filter(x=>x.date>=from&&x.date<to), words=sum(logs);
    const due=db.projects.filter(p=>p.status==="Active"&&p[period]>0&&p.startDate<=from), target=due.reduce((s,p)=>s+p[period],0);
    const ratio=target?sum(logs.filter(x=>due.some(p=>p.id===x.projectId)))/target:null, open=to>t;
    const color=ratio===null?"#8b6de0":ratio>=1.5?"#5ee7ff":ratio>=1.25?"#ffc94a":ratio>=1?"#4fdd8f":open?"#8b6de0":"#ff5d6c";
    return {label,words,color};
  });
  const goal=db.projects.filter(p=>p.status==="Active").reduce((s,p)=>s+(p[period]||0),0), max=Math.max(1,goal,...bars.map(b=>b.words));
  $("chart").innerHTML=bars.map(b=>`<div class="chartcol"><small>${b.words>=1000?+(b.words/1000).toFixed(1)+"k":b.words}</small><i style="height:${Math.max(3,b.words/max*65)}%;background:${b.color};box-shadow:0 0 10px ${b.color}66"></i><small>${b.label}</small></div>`).join("");
  const unit={daily:"day",weekly:"week",monthly:"month"}[period];
  const key=[["#ff5d6c","Missed"],["#8b6de0","In progress or no goal"],["#4fdd8f","Achieved"],["#ffc94a","125%+"],["#5ee7ff","150%+"]].map(([c,n])=>`<span style="margin-right:10px;white-space:nowrap"><b style="color:${c}">●</b> ${n}</span>`).join("");
  document.querySelector(".chartlabels").innerHTML=`<div>${goal?`Current goal: ${fmt(goal)} words a ${unit}`:"Set a goal on a project to compare."}<br>${key}</div>`;
}
const tabs=document.createElement("div");tabs.className="actions";
tabs.innerHTML=["daily","weekly","monthly"].map(p=>`<button data-period="${p}">${p[0].toUpperCase()+p.slice(1)}</button>`).join("");
$("chart").before(tabs);
$("chart").closest("section").querySelector(".sectionhead span").hidden=true;
tabs.onclick=e=>{if(!e.target.dataset.period)return;period=e.target.dataset.period;drawChart()};
const badges=document.createElement("section");badges.className="panel";
$("history").closest("section").before(badges);
const weekly=document.createElement("section");weekly.className="panel";$("chart").closest("section").before(weekly);
function drawWeekly(){
  const t=today(), mon=add(t,-((date(t).getDay()+6)%7)), end=add(mon,7), prevMon=add(mon,-7);
  const cur=db.logs.filter(x=>x.date>=mon&&x.date<end), prev=db.logs.filter(x=>x.date>=prevMon&&x.date<mon);
  const words=sum(cur), pw=sum(prev), byDay={};cur.forEach(x=>{byDay[x.date]=(byDay[x.date]||0)+x.words});
  const best=Object.entries(byDay).sort((a,b)=>b[1]-a[1])[0], days=Object.values(byDay).filter(v=>v>0).length, ch=cur.reduce((s,x)=>s+x.chapters,0);
  const title=date(t).getDay()===0?"Your week in words":"This week so far";
  if(!cur.length){weekly.innerHTML=`<h2>${title}</h2><p class="muted">No words logged this week yet.</p>`;return}
  const change=pw?Math.round((words-pw)/pw*100):null;
  const cell=(v,l)=>`<div><strong>${v}</strong><small>${l}</small></div>`;
  weekly.innerHTML=`<h2>${title}</h2><div class="weekgrid">${cell(fmt(words),"words written")}${cell(days+" / 7","days written")}${cell(fmt(ch),"chapters finished")}${cell(best?date(best[0]).toLocaleDateString("en",{weekday:"short"})+" · "+fmt(best[1]):"-","best day")}</div>`
    +(change===null?"":`<p class="muted">${change>=0?"▲ "+change+"% more":"▼ "+(-change)+"% less"} than last week (${fmt(pw)} words).</p>`);
}
let shownBadges=0;
badges.onclick=e=>{const action=e.target.dataset.badges;if(!action)return;shownBadges=action==="more"?shownBadges+6:0;drawBadges()};
function streakInfo(){
  const days=[...new Set(db.logs.filter(x=>x.words>0).map(x=>x.date))].sort();
  let run=0,best=0,prev=null,rest=null;
  const restOk=from=>rest===null||gap(rest,add(from,1))>=7;
  for(const d of days){
    if(prev===null)run=1;
    else{const g=gap(prev,d);if(g===1)run++;else if(g===2&&restOk(prev)){run++;rest=add(prev,1)}else{run=1;rest=null}}
    best=Math.max(best,run);prev=d;
  }
  let current=0;
  if(prev!==null){const g=gap(prev,today());if(g<=1||(g===2&&restOk(prev)))current=run}
  return {current,best,today:days.includes(today())};
}
function drawBadges(){
  const {current,best}=streakInfo(), total=sum(db.logs);
  const chapters=db.logs.reduce((s,x)=>s+x.chapters,0);
  const finish=Math.max(0,...db.projects.map(p=>p.status==="Completed"?100:Math.min(100,Math.floor(p.words/p.goal*100))));
  const list=[["First Words","Record a writing session",total>0?1:0,1],["First Chapter","Complete a chapter",chapters,1],["Word Warrior","Log 10,000 words",total,10000],["Consistent Writer","Write 7 days in a row",best,7],["Marathon Writer","Log 50,000 words",total,50000],["Novel Finisher","Complete a project",finish,100]];
  for(const [n,w] of [["Story Kindler",12000],["Novelist",100000],["Saga Builder",250000],["Epic Author",500000],["Million Word Legend",1e6],["World Architect",2.5e6],["Titan of Serials",5e6],["Eternal Chronicler",1e7],["Beyond the Longest Tales",17e6]])list.push([n,`Log ${fmt(w)} words`,total,w]);
  for(const [n,c] of [["Chapter Chaser",20],["Arc Weaver",50],["Hundred Chapters",100],["Serial Veteran",500],["Thousand Chapters",1000]])list.push([n,`Complete ${fmt(c)} chapters`,chapters,c]);
  for(const [n,d] of [["Five Day Spark",5],["Month of Ink",30],["Hundred Day Flame",100],["Year of Ink",365]])list.push([n,`Write ${d} days in a row`,best,d]);
  const card=([n,how,have,need])=>{const v=Math.min(have,need),ok=have>=need;return `<div class="entry" style="display:block"><b>${ok?"🏆":"🔒"} ${n}</b><br>${how}<div class="bar"><i style="width:${v/need*100}%"></i></div><small>${n==="Novel Finisher"?v+"%":fmt(v)+" / "+fmt(need)}</small></div>`};
  const ratio=x=>Math.min(1,x[2]/x[3]), finished=list.filter(x=>x[2]>=x[3]), rest=list.filter(x=>x[2]<x[3]).sort((a,b)=>ratio(b)-ratio(a));
  badges.innerHTML=`<h2>Streak and achievements</h2><p class="muted">🔥 Current streak: ${current} days · Best: ${best} days · one rest day a week won't break it</p><p class="muted">Completed: ${finished.length} of ${list.length}</p>`
    +finished.map(card).join("")+rest.slice(0,shownBadges).map(card).join("")
    +(shownBadges<rest.length?`<button class="secondary full" data-badges="more">▼ Show ${Math.min(6,rest.length-shownBadges)} more</button>`:"")
    +(shownBadges?'<button class="secondary full" data-badges="less">▲ Show less</button>':"");
  const done=list.filter(x=>x[2]>=x[3]).map(x=>x[0]), seen=JSON.parse(localStorage.getItem("inkquest-badges")||"null");
  if(seen)done.filter(n=>!seen.includes(n)).forEach(n=>queue.push(n));
  localStorage.setItem("inkquest-badges",JSON.stringify([...new Set([...(seen||[]),...done])]));
  celebrate();
}
const css=document.createElement("style");
css.textContent=".unlock{position:fixed;inset:0;z-index:9;display:flex;align-items:center;justify-content:center;background:#05050be6;text-align:center}.unlock div{animation:pop .7s cubic-bezier(.2,1.6,.4,1)}.unlock span{display:block;font-size:90px;animation:spin 1s ease-out}@keyframes pop{from{transform:scale(.2);opacity:0}}@keyframes spin{from{transform:rotate(-360deg)}}@media(prefers-reduced-motion:reduce){.unlock *{animation:none!important}}";
css.textContent+="body{background:radial-gradient(circle at 90% 0,#3b2370 0,transparent 40%),radial-gradient(circle at 0 45%,#12324a 0,transparent 35%),#0e0f1a;background-attachment:fixed}.panel,.project,.stats article{background:linear-gradient(145deg,#222540,#171927);border-color:#8b6de044;border-radius:18px;box-shadow:0 8px 24px #0006,inset 0 1px #ffffff0d}.stats article{border-top:3px solid #a78bfa}.stats article:nth-child(2){border-top-color:#e8b85b}.stats article:nth-child(3){border-top-color:#4fdd8f}.stats strong{font-size:30px;color:#fff;text-shadow:0 0 14px #a78bfa88}.rank{animation:glow 3s ease-in-out infinite alternate}.bar{height:10px}.bar i{box-shadow:0 0 12px #e8b85baa}button{transition:transform .15s}button:active{transform:scale(.96)}summary{padding:4px 0}@keyframes glow{to{box-shadow:0 0 28px #e8b85b55}}@media(prefers-reduced-motion:reduce){.rank{animation:none}button{transition:none}}";
css.textContent+=`#fab{position:fixed;right:16px;bottom:80px;z-index:4;border-radius:999px;padding:14px 20px;font-size:14px;box-shadow:0 8px 24px #000a,0 0 20px #8066d566}.chips{display:flex;gap:8px;margin:-4px 0 6px}.chips button{flex:1;padding:9px;border-radius:9px;border:1px solid #8064d566;background:#8064d522;color:#c7b7ff;font-weight:700;font-size:13px}#toast{position:fixed;left:12px;right:12px;bottom:82px;z-index:10;display:flex;justify-content:space-between;align-items:center;gap:10px;background:#2a2d47;border:1px solid #8b6de066;border-radius:12px;padding:12px 14px;font-size:13px;box-shadow:0 8px 24px #000a}#toast button{background:transparent;border:0;color:var(--gold);font-weight:700;font-size:13px;padding:6px 8px}[hidden]{display:none!important}
.mini{margin:10px 0}.mini small{display:block;color:var(--muted);font-size:11px;margin-bottom:4px}.mini div{display:flex;align-items:flex-end;gap:3px;height:38px}.mini i{flex:1;background:linear-gradient(#c7b7ff,#8064d5);border-radius:3px 3px 0 0}
.weekgrid{display:grid;grid-template-columns:repeat(2,1fr);gap:10px;margin:10px 0}.weekgrid div{background:var(--panel2);border-radius:12px;padding:10px}.weekgrid strong{display:block;font:700 22px Rajdhani,sans-serif;color:#fff}.weekgrid small{color:var(--muted);font-size:12px}
nav a svg{display:block;margin:0 auto 2px}.hero .bar{margin-top:10px;max-width:230px}.rowbtns{display:flex;gap:2px;flex:none}.pastebox{margin:6px 0 10px}.pastebox summary{font-size:12px;cursor:pointer}.pastebox textarea{width:100%;margin:8px 0}`;
document.head.append(css);
const queue=[];let showing=false;
function celebrate(){
  if(showing||!queue.length)return;showing=true;
  const o=document.createElement("div");o.className="unlock";
  o.innerHTML=`<div><span>🏆</span><h2>Achievement unlocked!</h2><p>${queue.shift()}</p><p class="muted">Tap to continue</p></div>`;
  o.onclick=()=>{o.remove();showing=false;celebrate()};
  document.body.append(o);navigator.vibrate?.(200);
}
const timer=document.createElement("section");timer.className="panel";
timer.innerHTML='<details><summary style="font:700 22px Rajdhani,sans-serif;cursor:pointer">Writing sprint</summary><select id="sprintProject" aria-label="Project"></select><select id="sprintLength" aria-label="Length"><option value="0">No limit (count up)</option><option value="15">15 minutes</option><option value="25">25 minutes</option><option value="45">45 minutes</option></select><p id="clock" style="font:700 48px Rajdhani,sans-serif;text-align:center;margin:12px 0">00:00</p><button id="sprintBtn" class="primary full">Start writing</button></details>';
$("projects").before(timer);
if(localStorage.getItem("inkquest-sprint"))timer.innerHTML=timer.innerHTML.replace("<details>","<details open>");
let sprint=JSON.parse(localStorage.getItem("inkquest-sprint")||"null"), buzzed=false;
function tick(){
  $("sprintBtn").textContent=sprint?"Stop and log words":"Start writing";
  const secs=sprint?Math.floor((Date.now()-sprint.start)/1000):0, limit=sprint?sprint.minutes*60:0, shown=limit?Math.max(0,limit-secs):secs;
  $("clock").textContent=String(Math.floor(shown/60)).padStart(2,"0")+":"+String(shown%60).padStart(2,"0");
  if(limit&&secs>=limit&&!buzzed){buzzed=true;navigator.vibrate?.([300,150,300]);$("sprintBtn").textContent="Time's up! Log words"}
  else if(limit&&secs>=limit)$("sprintBtn").textContent="Time's up! Log words";
}
function fillSprint(){$("sprintProject").innerHTML=db.projects.filter(p=>p.status==="Active").map(p=>`<option value="${+p.id}">${esc(p.title)}</option>`).join("");const chosen=sprint?.id??homeProject()?.id;if(chosen)$("sprintProject").value=chosen}
let wake=null;
async function keepAwake(on){
  try{
    if(on&&!wake&&navigator.wakeLock){wake=await navigator.wakeLock.request("screen");wake.addEventListener("release",()=>{wake=null})}
    else if(!on&&wake){await wake.release();wake=null}
  }catch{}
}
document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="visible"&&sprint)keepAwake(true)});
if(sprint)keepAwake(true);
$("sprintBtn").onclick=()=>{
  if(!sprint){
    const id=+$("sprintProject").value;if(!id)return alert("Create an active project first.");
    sprint={id,start:Date.now(),minutes:+$("sprintLength").value};buzzed=false;localStorage.setItem("inkquest-sprint",JSON.stringify(sprint));keepAwake(true);return tick();
  }
  const secs=(Date.now()-sprint.start)/1000, mins=Math.max(1,Math.round(sprint.minutes?Math.min(secs/60,sprint.minutes):secs/60)), p=db.projects.find(x=>x.id===sprint.id);
  sprint=null;localStorage.removeItem("inkquest-sprint");keepAwake(false);tick();
  if(!p)return;
  openLog(p,`Sprint: ${mins} min`);
};
setInterval(tick,1000);
const cal=document.createElement("section");cal.className="panel";
cal.innerHTML='<details><summary style="font:700 22px Rajdhani,sans-serif;cursor:pointer">Calendar and reminders</summary><div class="actions"><button data-move="-1">‹ Previous</button><button data-move="1">Next ›</button></div><h3 id="calTitle"></h3><div id="calGrid" style="display:grid;grid-template-columns:repeat(7,1fr);gap:4px;text-align:center"></div><p class="muted">Green: you wrote. Gold border: deadline. Tap a day for details.</p><p id="calInfo" class="muted"></p><div id="deadlines"></div><label class="muted">Daily writing time<input id="remindTime" type="time" value="20:00"></label><button id="remindBtn" class="secondary full">Add daily reminder to Google Calendar</button></details>';
$("history").closest("section").before(cal);
let offset=0;
const compact=d=>d.replaceAll("-",""), gcal=(title,dates,extra="")=>window.open(`https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(title)}&dates=${dates}${extra}`,"_blank");
function drawCalendar(){
  const first=date(today());first.setDate(1);first.setMonth(first.getMonth()+offset);
  const length=new Date(first.getFullYear(),first.getMonth()+1,0).getDate(), blank=(first.getDay()+6)%7;
  $("calTitle").textContent=first.toLocaleString("en",{month:"long",year:"numeric"});
  $("calGrid").innerHTML=["M","T","W","T","F","S","S"].map(d=>`<small>${d}</small>`).join("")+"<span></span>".repeat(blank)+Array.from({length},(_,i)=>{
    const d=add(iso(first),i), wrote=db.logs.some(x=>x.date===d&&x.words>0), due=db.projects.some(p=>p.deadline===d&&p.status!=="Completed");
    return `<button data-day="${d}" style="padding:9px 0;border-radius:8px;color:var(--text);background:${wrote?"#2f7d5b":"var(--panel2)"};border:2px solid ${due?"var(--gold)":d===today()?"var(--violet)":"transparent"}">${i+1}</button>`;
  }).join("");
  $("deadlines").innerHTML=db.projects.filter(p=>p.deadline&&p.deadline>=today()&&p.status!=="Completed").sort((a,b)=>a.deadline.localeCompare(b.deadline)).map(p=>`<div class="entry"><span><b>${esc(p.title)}</b><br>${esc(p.deadline)} · ${gap(today(),p.deadline)} days away</span><button class="ghost" data-due="${+p.id}">Add to calendar</button></div>`).join("");
}
cal.onclick=e=>{
  const b=e.target.closest("button");if(!b)return;
  const {move,day,due}=b.dataset;
  if(move){offset+=+move;$("calInfo").textContent="";drawCalendar()}
  if(day){
    const names=db.projects.filter(p=>p.deadline===day).map(p=>p.title);
    $("calInfo").textContent=`${day}: ${fmt(sum(db.logs.filter(x=>x.date===day)))} words written${names.length?". Deadline: "+names.join(", "):""}`;
  }
  if(due){const p=db.projects.find(x=>x.id===+due);gcal(`Deadline: ${p.title}`,`${compact(p.deadline)}/${compact(add(p.deadline,1))}`)}
  if(b.id==="remindBtn"){
    const t=$("remindTime").value;if(!t)return alert("Choose a time first.");
    const start=new Date(`${today()}T${t}`), end=new Date(start.getTime()+30*60000), stamp=d=>compact(iso(d))+"T"+String(d.getHours()).padStart(2,"0")+String(d.getMinutes()).padStart(2,"0")+"00";
    gcal("InkQuest writing time",`${stamp(start)}/${stamp(end)}`,"&recur="+encodeURIComponent("RRULE:FREQ=DAILY"));
  }
};
let view="home", ready=false;
const homeProject=()=>db.projects.find(p=>p.id===db.homeId)||db.projects.find(p=>p.status==="Active")||db.projects[0];
function applyView(){
  if(!ready)return;
  const show=(el,on)=>{if(el)el.hidden=!on}, home=view==="home", lib=view==="projects", stats=view==="stats", chosen=homeProject();
  show(document.querySelector(".hero"),home);show($("fab"),home&&!!chosen);show(document.querySelector("section.stats"),home);show(timer,home);show(weekly,stats||(home&&date(today()).getDay()===0&&db.logs.length>0));
  show($("addBtn").closest("section"),lib||(home&&!chosen));show($("projects"),!stats);
  for(const el of [$("chart").closest("section"),cal,badges,$("history").closest("section"),$("exportBtn").closest("section")])show(el,stats);
  for(const card of $("projects").querySelectorAll("article.project")){
    const id=+card.querySelector("[data-edit]").dataset.edit, mine=id===chosen?.id;
    show(card,lib||mine);
    if(lib){const b=document.createElement("button");b.dataset.home=id;b.textContent=mine?"★ On Home":"Show on Home";card.querySelector(".actions").append(b)}
  }
  document.querySelectorAll("nav a").forEach((a,i)=>a.classList.toggle("selected",["home","projects","stats"][i]===view));
}
function goTo(next){view=next;render();window.scrollTo(0,0)}
function mini(p){
  const t=today(), vals=Array.from({length:14},(_,i)=>{const d=add(t,i-13);return sum(db.logs.filter(x=>x.projectId===p.id&&x.date===d))});
  if(!vals.some(v=>v>0))return "";
  const max=Math.max(...vals);
  return `<div class="mini"><small>Words per day, last 14 days · best ${fmt(max)}</small><div>${vals.map(v=>`<i style="height:${Math.max(4,v/max*100)}%;opacity:${v?1:.25}"></i>`).join("")}</div></div>`;
}
function drawHero(){
  const box=document.querySelector(".hero > div");if(!box)return;
  const {current,today:wrote}=streakInfo(), tw=sum(db.logs.filter(x=>x.date===today())), dg=db.projects.filter(p=>p.status==="Active").reduce((s,p)=>s+(p.daily||0),0);
  const line=dg?`Today: ${fmt(tw)} / ${fmt(dg)} words${tw>=dg?" ✓":""}`:`Today: ${fmt(tw)} words`, hint=!wrote&&current>0?" · write today to keep your streak":"";
  box.innerHTML=`<p class="eyebrow">PLAYER DASHBOARD</p><h1>${current?`${current}-day<br><em>streak 🔥</em>`:`Start your<br><em>streak today.</em>`}</h1><p class="muted">${line}${hint}</p>${dg?`<div class="bar"><i style="width:${Math.min(100,tw/dg*100)}%"></i></div>`:""}`;
}
function render(){
  const words=db.projects.reduce((s,p)=>s+p.words,0), xp=Math.floor(words/100);
  $("totalWords").textContent=fmt(words);
  $("todayWords").textContent=fmt(sum(db.logs.filter(x=>x.date===today())));
  $("activeCount").textContent=db.projects.filter(p=>p.status==="Active").length;
  $("xp").textContent=fmt(xp)+" XP";
  $("rank").textContent=xp>=8000?"WORLDBUILDER":xp>=5000?"IMMORTAL":xp>=1500?"MYTHIC":xp>=1000?"LEGEND":xp>=500?"MASTER":xp>=200?"VETERAN":xp>=50?"ADVENTURER":"NOVICE";
  drawHero();
  $("projects").innerHTML=db.projects.map(p=>{
    const pct=Math.min(100,Math.floor(p.words/p.goal*100));
    return `<article class="project">${(covers[p.id]||p.cover||"").startsWith("data:image/")?`<img src="${esc(covers[p.id]||p.cover)}" alt="" style="display:block;width:100%;height:180px;object-fit:cover;border-radius:12px;margin-bottom:12px">`:""}<div class="projecttop"><div><h3>${esc(p.title)}</h3><span class="tag">${esc(p.genre||"Uncategorized")} · ${esc(p.status)}</span></div><strong class="percent">${pct}%</strong></div><div class="bar"><i style="width:${pct}%"></i></div><div class="projectmeta"><span>${fmt(p.words)} / ${fmt(p.goal)} words</span><span>${fmt(p.chapters)}${p.chapterGoal?" / "+fmt(p.chapterGoal):""} chapters</span></div><p class="muted">${pace(p)}</p>${goals(p)}${mini(p)}<div class="actions"><button data-log="${+p.id}">＋ Log progress</button><button data-edit="${+p.id}">Edit</button></div></article>`;
  }).join("")||'<div class="empty">Create a writing project to begin your first quest.</div>';
  drawChart();
  drawWeekly();
  drawBadges();
  fillSprint();
  tick();
  drawCalendar();
  applyView();
  $("history").innerHTML=db.logs.map((x,i)=>[x,i]).sort((a,b)=>b[0].date.localeCompare(a[0].date)||b[1]-a[1]).slice(0,30).map(([x,i])=>`<div class="entry"><span>${esc(x.date)} · ${esc(db.projects.find(p=>p.id===x.projectId)?.title)}<br>${fmt(x.words)} words, ${fmt(x.chapters)} ch. ${esc(x.notes)}</span><span class="rowbtns"><button class="ghost" data-le="${esc(x.id)}">Edit</button><button class="ghost" data-ld="${esc(x.id)}">Delete</button></span></div>`).join("")||'<p class="muted">No entries yet.</p>';
}
if(!$("fab")){const b=document.createElement("button");b.id="fab";b.className="primary";b.hidden=true;b.textContent="＋ Log words";document.body.append(b)}
if(!$("logProject")){const lab=document.createElement("label");lab.innerHTML='Project<select name="project" id="logProject"></select>';const old=$("logProjectName");old?old.replaceWith(lab):$("logForm").querySelector(".modalhead").after(lab)}
if(!$("logForm").querySelector(".chips")){const c=document.createElement("div");c.className="chips";c.innerHTML='<button type="button" data-add="100">+100</button><button type="button" data-add="250">+250</button><button type="button" data-add="500">+500</button>';$("logForm").elements.words.closest("label").after(c)}
const pf=$("projectForm"), lf=$("logForm"), nums=["goal","chapters","chapterGoal","daily","weekly","monthly"];
let editingLog=null;
function openLog(p,notes="",entry=null){
  logging=p;editingLog=entry;lf.reset();
  $("logProject").innerHTML=db.projects.filter(x=>x.status==="Active"||x===p).map(x=>`<option value="${+x.id}">${esc(x.title)}</option>`).join("");
  $("logProject").value=p.id;
  lf.elements.date.value=lf.elements.date.max=today();lf.elements.notes.value=notes;
  if(entry){lf.elements.date.value=entry.date;lf.elements.words.value=entry.words;lf.elements.chapters.value=entry.chapters;lf.elements.notes.value=entry.notes}
  $("logDialog").querySelector("h2").textContent=entry?"Edit entry":"Log your words";
  lf.querySelector("button[type=submit]").textContent=entry?"Save changes":"Save progress";
  $("pasteBox").value="";$("pasteCount").textContent="0";$("pasteBox").parentElement.open=false;
  $("logDialog").showModal();if(!entry)setTimeout(()=>lf.elements.words.focus(),60);
}
const paste=document.createElement("details");paste.className="pastebox";
paste.innerHTML='<summary class="muted">Count words from pasted text</summary><textarea id="pasteBox" rows="4" placeholder="Paste a scene or chapter here"></textarea><p class="muted"><span id="pasteCount">0</span> words</p><button type="button" id="pasteUse" class="secondary full">Use this count</button>';
lf.querySelector(".chips").after(paste);
$("pasteBox").oninput=()=>{$("pasteCount").textContent=fmt(wc($("pasteBox").value))};
$("pasteUse").onclick=()=>{lf.elements.words.value=wc($("pasteBox").value);paste.open=false};
let cover="";
const coverBox=document.createElement("div");
coverBox.innerHTML='<label class="muted">Cover image<input id="coverInput" type="file" accept="image/*"></label><button type="button" id="coverRemove" class="secondary full">Remove cover</button>';
$("deleteBtn").before(coverBox);
$("coverRemove").onclick=()=>{cover="";$("coverInput").value="";$("coverRemove").hidden=true};
$("coverInput").onchange=e=>{
  const file=e.target.files[0];if(!file)return;
  const img=new Image(), url=URL.createObjectURL(file);
  img.onload=()=>{
    const c=document.createElement("canvas"), k=Math.min(1,480/Math.max(img.width,img.height));
    c.width=Math.round(img.width*k);c.height=Math.round(img.height*k);c.getContext("2d").drawImage(img,0,0,c.width,c.height);
    cover=c.toDataURL("image/jpeg",.8);$("coverRemove").hidden=false;URL.revokeObjectURL(url);
  };
  img.onerror=()=>alert("That image could not be opened.");
  img.src=url;
};
function openProject(p){
  editing=p;pf.reset();cover=covers[p?.id]||p?.cover||"";$("coverRemove").hidden=!cover;pf.elements.startDate.value=today();
  if(p){for(const k of ["title","genre","description","deadline","startDate","status",...nums])pf.elements[k].value=p[k]??0;pf.elements.start.value=p.startWords}
  $("deleteBtn").hidden=!p;pf.querySelector("h2").textContent=p?"Edit project":"Create a project";$("projectDialog").showModal();
}
$("addBtn").onclick=()=>openProject(null);
pf.onsubmit=e=>{
  e.preventDefault();const f=Object.fromEntries(new FormData(pf));
  if(f.deadline&&f.deadline<f.startDate)return alert("The deadline can't be before the start date.");
  for(const k of nums)f[k]=+f[k]||0;
  const start=+f.start||0;delete f.start;
  let target;
  if(editing){const lc=db.logs.filter(x=>x.projectId===editing.id).reduce((s,x)=>s+x.chapters,0);Object.assign(editing,f,{startWords:start,startChapters:Math.max(0,f.chapters-lc)});target=editing}
  else{target={...f,id:Date.now(),startWords:start,startChapters:f.chapters,words:start};db.projects.push(target)}
  delete target.cover;setCover(target.id,cover);
  $("projectDialog").close();save();
};
$("deleteBtn").onclick=()=>{
  if(!confirm(`Delete "${editing.title}" and its history?`))return;
  setCover(editing.id,"");db.projects=db.projects.filter(p=>p!==editing);db.logs=db.logs.filter(x=>x.projectId!==editing.id);$("projectDialog").close();save();
};
$("projects").onclick=e=>{
  const b=e.target.closest("button");if(!b)return;
  if(b.dataset.home){db.homeId=+b.dataset.home;save();return goTo("home")}
  const p=db.projects.find(x=>x.id===+(b.dataset.log||b.dataset.edit));
  if(b.dataset.edit)return openProject(p);
  openLog(p);
};
lf.onsubmit=e=>{
  e.preventDefault();const f=Object.fromEntries(new FormData(lf)), p=db.projects.find(q=>q.id===+f.project)||logging;
  const x={projectId:p.id,date:f.date,words:+f.words,chapters:+f.chapters||0,notes:f.notes.trim()}, snap=JSON.stringify(db), was=editingLog;
  if(was)Object.assign(was,x);else db.logs.push({id:uid(),...x});
  if(x.date<p.startDate)p.startDate=x.date;
  db.lastLogId=p.id;editingLog=null;$("logDialog").close();save();
  if(was)toast("Entry updated","Undo",()=>{db=upgrade(JSON.parse(snap));save()});
};
$("history").onclick=e=>{
  const b=e.target.closest("button");if(!b)return;
  const x=db.logs.find(l=>l.id===(b.dataset.le||b.dataset.ld));if(!x)return;
  if(b.dataset.le)return openLog(db.projects.find(q=>q.id===x.projectId)||homeProject(),"",x);
  const snap=JSON.stringify(db);db.logs=db.logs.filter(l=>l!==x);save();
  toast("Entry deleted","Undo",()=>{db=upgrade(JSON.parse(snap));save()});
};
document.querySelectorAll(".close").forEach(b=>b.onclick=()=>b.closest("dialog").close());
const backupBlob=()=>new Blob([JSON.stringify({...db,covers:{...covers}},null,2)],{type:"application/json"});
const shareBtn=document.createElement("button");shareBtn.id="shareBtn";shareBtn.className="secondary";shareBtn.textContent="Share backup (Drive, etc.)";
$("exportBtn").after(shareBtn);
const lastBackup=document.createElement("p");lastBackup.id="lastBackup";lastBackup.className="muted";
$("exportBtn").closest("section").querySelector("p.muted").after(lastBackup);
function showBackupAge(){
  const last=+localStorage.getItem("inkquest-backup-at")||0, d=Math.floor((Date.now()-last)/864e5);
  lastBackup.textContent=last?`Last backup: ${d<1?"today":d+" day"+(d===1?"":"s")+" ago"}.`:"No backup exported yet.";
}
function markBackup(){try{localStorage.setItem("inkquest-backup-at",Date.now())}catch{}if($("nudge"))$("nudge").hidden=true;showBackupAge()}
function downloadBackup(){
  const a=document.createElement("a");a.href=URL.createObjectURL(backupBlob());a.download=`inkquest-backup-${today()}.json`;a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),1000);markBackup();
}
$("exportBtn").onclick=$("backupBtn").onclick=downloadBackup;
shareBtn.onclick=async()=>{
  const file=new File([backupBlob()],`inkquest-backup-${today()}.json`,{type:"application/json"});
  if(navigator.canShare?.({files:[file]})){try{await navigator.share({files:[file],title:"InkQuest backup"});markBackup()}catch{}}
  else{downloadBackup();toast("Sharing isn't available here, so the backup was downloaded.")}
};
showBackupAge();
$("importFile").onchange=async e=>{
  try{const x=JSON.parse(await e.target.files[0].text());if(!valid(x))throw 0;
    const cv=x.covers||{};delete x.covers;
    if(confirm("Replace current data with this backup?")){
      const snap=JSON.stringify(db);db=upgrade(x);locked=false;
      for(const [id,data] of Object.entries(cv))if(typeof data==="string"&&data.startsWith("data:image/"))await setCover(+id,data);
      await migrateCovers();save();toast("Backup imported","Undo",()=>{db=upgrade(JSON.parse(snap));save()});
    }
  }catch{alert("That backup file is not valid.")}
  e.target.value="";
};
if("serviceWorker" in navigator&&location.protocol.startsWith("http"))navigator.serviceWorker.register("./sw.js").catch(()=>{});

render();
async function loadStored(){
  const open=await idb();
  const stored=await new Promise((ok,no)=>{const r=open.transaction("data").objectStore("data").get(KEY);r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)});
  if(stored&&(locked||!db.projects.length&&!db.updated||stored.updated>(db.updated||0))){db=upgrade(stored);locked=false;render()}
  else if(db.projects.length)await idbSave(db);
  navigator.storage?.persist?.();
}
function nudge(){
  const last=+localStorage.getItem("inkquest-backup-at")||0;
  if(!db.logs.length||Date.now()-last<7*864e5)return;
  const box=document.createElement("section");box.id="nudge";box.className="panel";
  box.innerHTML='<p><b>Back up your story progress.</b><br>No backup exported in the last 7 days.</p><button class="primary full">Share backup</button>';
  box.querySelector("button").onclick=()=>$("shareBtn").click();
  $("projects").before(box);
}
(typeof indexedDB!=="undefined"?loadStored().catch(()=>{}).then(loadCovers).then(migrateCovers).catch(()=>{}):Promise.resolve()).then(()=>{render();nudge()});
const VERSION="0.5.0";
const versionTag=document.createElement("p");versionTag.className="muted";versionTag.style.textAlign="center";versionTag.textContent="InkQuest v"+VERSION;
$("projects").before(versionTag);
const navIcons=['<path d="M3 11l9-8 9 8"/><path d="M5 10v10h14V10"/>','<path d="M4 19V5a2 2 0 0 1 2-2h13v14H6a2 2 0 0 0-2 2zm0 0a2 2 0 0 0 2 2h13"/>','<path d="M5 20V10M12 20V4M19 20v-7"/>'];
document.querySelectorAll("nav a").forEach((a,i)=>{
  a.innerHTML=`<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${navIcons[i]}</svg><small>${["Home","Projects","Stats"][i]}</small>`;
  a.onclick=e=>{e.preventDefault();goTo(["home","projects","stats"][i])};
});
$("fab").onclick=()=>{const p=db.projects.find(x=>x.id===db.lastLogId&&x.status==="Active")||homeProject();if(p)openLog(p)};
lf.addEventListener("click",e=>{const n=e.target.dataset.add;if(n)lf.elements.words.value=(+lf.elements.words.value||0)+ +n});
ready=true;render();
 
 
