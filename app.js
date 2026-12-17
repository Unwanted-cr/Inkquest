const KEY="inkquest-v1", $=id=>document.getElementById(id), fmt=n=>Number(n||0).toLocaleString();
const iso=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
const date=s=>new Date(s+"T12:00:00"), today=()=>iso(new Date()), add=(s,n)=>{const d=date(s);d.setDate(d.getDate()+n);return iso(d)}, gap=(a,b)=>Math.round((date(b)-date(a))/864e5);
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>`&#${c.charCodeAt(0)};`);
const sum=list=>list.reduce((s,x)=>s+x.words,0);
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
function upgrade(data){
  data.logs.forEach(l=>{l.chapters=+l.chapters||0;l.notes=l.notes??""});
  data.projects.forEach(p=>{p.chapters=+p.chapters||0;
    const logs=data.logs.filter(x=>x.projectId===p.id);
    p.startDate??=[iso(new Date(p.id)),...logs.map(x=>x.date)].sort()[0];
    p.startWords??=Math.max(0,p.words-sum(logs));
    p.status??="Active";
  });
  return data;
}
try{db=upgrade(JSON.parse(localStorage.getItem(KEY))||db)}catch{
  locked=true;
  try{const raw=localStorage.getItem(KEY);if(raw&&!localStorage.getItem("inkquest-corrupt"))localStorage.setItem("inkquest-corrupt",raw)}catch{}
  alert("Saved data could not be read. Saving is paused so nothing gets overwritten. Open Stats and import a backup.");
}
const idb=()=>new Promise((ok,no)=>{const r=indexedDB.open("inkquest",1);r.onupgradeneeded=()=>r.result.createObjectStore("data");r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)});
async function idbSave(data){const store=(await idb()).transaction("data","readwrite").objectStore("data");store.put(data,KEY)}
const save=()=>{
  if(locked){alert("Saving is paused because your saved data could not be read. Import a backup first.");return}
  db.updated=Date.now();
  let local=true;try{localStorage.setItem(KEY,JSON.stringify(db))}catch{local=false}
  idbSave(JSON.parse(JSON.stringify(db))).catch(()=>{if(!local)alert("Could not save. Export a backup now.")});
  render();
};

function pace(p){
  const left=Math.max(0,p.goal-p.words);
  if(!left)return "Word goal reached";
  if(p.status==="Paused")return "Paused";
  if(!p.deadline)return `${fmt(left)} words left. Add a deadline to see your pace.`;
  const t=today(), days=gap(t,p.deadline)+1;
  if(days<=0)return `Deadline passed with ${fmt(left)} words left`;
  const total=Math.max(1,gap(p.startDate,p.deadline)+1), done=Math.min(total,Math.max(0,gap(p.startDate,t)));
  const expected=p.startWords+(p.goal-p.startWords)*done/total, daily=Math.ceil(left/days);
  const state=p.words<expected?"Behind schedule":p.words>expected+daily?"Ahead of schedule":"On schedule";
  return `<b>${state}</b><br>${fmt(daily)} a day, ${fmt(Math.min(left,daily*7))} a week, ${fmt(Math.min(left,daily*30))} per 30 days. ${days} days left, including today.`;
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
let shownBadges=0;
badges.onclick=e=>{const action=e.target.dataset.badges;if(!action)return;shownBadges=action==="more"?shownBadges+6:0;drawBadges()};
function drawBadges(){
  const days=[...new Set(db.logs.filter(x=>x.words>0).map(x=>x.date))].sort();
  let run=0,best=0,prev;for(const d of days){run=prev&&add(prev,1)===d?run+1:1;best=Math.max(best,run);prev=d}
  const current=prev&&gap(prev,today())<=1?run:0, total=sum(db.logs);
  const chapters=db.logs.reduce((s,x)=>s+x.chapters,0);
  const finish=Math.max(0,...db.projects.map(p=>p.status==="Completed"?100:Math.min(100,Math.floor(p.words/p.goal*100))));
  const list=[["First Words","Record a writing session",total>0?1:0,1],["First Chapter","Complete a chapter",chapters,1],["Word Warrior","Log 10,000 words",total,10000],["Consistent Writer","Write 7 days in a row",best,7],["Marathon Writer","Log 50,000 words",total,50000],["Novel Finisher","Complete a project",finish,100]];
  for(const [n,w] of [["Story Kindler",12000],["Novelist",100000],["Saga Builder",250000],["Epic Author",500000],["Million Word Legend",1e6],["World Architect",2.5e6],["Titan of Serials",5e6],["Eternal Chronicler",1e7],["Beyond the Longest Tales",17e6]])list.push([n,`Log ${fmt(w)} words`,total,w]);
  for(const [n,c] of [["Chapter Chaser",20],["Arc Weaver",50],["Hundred Chapters",100],["Serial Veteran",500],["Thousand Chapters",1000]])list.push([n,`Complete ${fmt(c)} chapters`,chapters,c]);
  for(const [n,d] of [["Five Day Spark",5],["Month of Ink",30],["Hundred Day Flame",100],["Year of Ink",365]])list.push([n,`Write ${d} days in a row`,best,d]);
  const card=([n,how,have,need])=>{const v=Math.min(have,need),ok=have>=need;return `<div class="entry" style="display:block"><b>${ok?"🏆":"🔒"} ${n}</b><br>${how}<div class="bar"><i style="width:${v/need*100}%"></i></div><small>${n==="Novel Finisher"?v+"%":fmt(v)+" / "+fmt(need)}</small></div>`};
  const ratio=x=>Math.min(1,x[2]/x[3]), finished=list.filter(x=>x[2]>=x[3]), rest=list.filter(x=>x[2]<x[3]).sort((a,b)=>ratio(b)-ratio(a));
  badges.innerHTML=`<h2>Streak and achievements</h2><p class="muted">🔥 Current streak: ${current} days · Best: ${best} days</p><p class="muted">Completed: ${finished.length} of ${list.length}</p>`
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
$("sprintBtn").onclick=()=>{
  if(!sprint){
    const id=+$("sprintProject").value;if(!id)return alert("Create an active project first.");
    sprint={id,start:Date.now(),minutes:+$("sprintLength").value};buzzed=false;localStorage.setItem("inkquest-sprint",JSON.stringify(sprint));return tick();
  }
  const secs=(Date.now()-sprint.start)/1000, mins=Math.max(1,Math.round(sprint.minutes?Math.min(secs/60,sprint.minutes):secs/60)), p=db.projects.find(x=>x.id===sprint.id);
  sprint=null;localStorage.removeItem("inkquest-sprint");tick();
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
  show(document.querySelector(".hero"),home);show($("fab"),home&&!!chosen);show(document.querySelector("section.stats"),home);show(timer,home);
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
function render(){
  const words=db.projects.reduce((s,p)=>s+p.words,0), xp=Math.floor(words/100);
  $("totalWords").textContent=fmt(words);
  $("todayWords").textContent=fmt(sum(db.logs.filter(x=>x.date===today())));
  $("activeCount").textContent=db.projects.filter(p=>p.status==="Active").length;
  $("xp").textContent=fmt(xp)+" XP";
  $("rank").textContent=xp>=8000?"WORLDBUILDER":xp>=5000?"IMMORTAL":xp>=1500?"MYTHIC":xp>=1000?"LEGEND":xp>=500?"MASTER":xp>=200?"VETERAN":xp>=50?"ADVENTURER":"NOVICE";
  $("projects").innerHTML=db.projects.map(p=>{
    const pct=Math.min(100,Math.floor(p.words/p.goal*100));
    return `<article class="project">${p.cover?.startsWith("data:image/")?`<img src="${esc(p.cover)}" alt="" style="display:block;width:100%;height:180px;object-fit:cover;border-radius:12px;margin-bottom:12px">`:""}<div class="projecttop"><div><h3>${esc(p.title)}</h3><span class="tag">${esc(p.genre||"Uncategorized")} · ${esc(p.status)}</span></div><strong class="percent">${pct}%</strong></div><div class="bar"><i style="width:${pct}%"></i></div><div class="projectmeta"><span>${fmt(p.words)} / ${fmt(p.goal)} words</span><span>${fmt(p.chapters)}${p.chapterGoal?" / "+fmt(p.chapterGoal):""} chapters</span></div><p class="muted">${pace(p)}</p>${goals(p)}<div class="actions"><button data-log="${+p.id}">＋ Log progress</button><button data-edit="${+p.id}">Edit</button></div></article>`;
  }).join("")||'<div class="empty">Create a writing project to begin your first quest.</div>';
  drawChart();
  drawBadges();
  fillSprint();
  tick();
  drawCalendar();
  applyView();
  $("history").innerHTML=db.logs.map((x,i)=>[x,i]).sort((a,b)=>b[0].date.localeCompare(a[0].date)||b[1]-a[1]).slice(0,30).map(([x,i])=>`<div class="entry"><span>${esc(x.date)} · ${esc(db.projects.find(p=>p.id===x.projectId)?.title)}<br>${fmt(x.words)} words, ${fmt(x.chapters)} ch. ${esc(x.notes)}</span><button class="ghost" data-remove="${i}">Delete</button></div>`).join("")||'<p class="muted">No entries yet.</p>';
}
const pf=$("projectForm"), lf=$("logForm"), nums=["goal","chapters","chapterGoal","daily","weekly","monthly"];
function openLog(p,notes=""){
  logging=p;lf.reset();
  $("logProject").innerHTML=db.projects.filter(x=>x.status==="Active"||x===p).map(x=>`<option value="${+x.id}">${esc(x.title)}</option>`).join("");
  $("logProject").value=p.id;
  lf.elements.date.value=lf.elements.date.max=today();lf.elements.notes.value=notes;
  $("logDialog").showModal();setTimeout(()=>lf.elements.words.focus(),60);
}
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
  editing=p;pf.reset();cover=p?.cover||"";$("coverRemove").hidden=!cover;pf.elements.startDate.value=today();
  if(p){for(const k of ["title","genre","description","deadline","startDate","status",...nums])pf.elements[k].value=p[k]??0;pf.elements.start.value=p.startWords}
  $("deleteBtn").hidden=!p;pf.querySelector("h2").textContent=p?"Edit project":"Create a project";$("projectDialog").showModal();
}
$("addBtn").onclick=()=>openProject(null);
pf.onsubmit=e=>{
  e.preventDefault();const f=Object.fromEntries(new FormData(pf));
  if(f.deadline&&f.deadline<f.startDate)return alert("The deadline can't be before the start date.");
  for(const k of nums)f[k]=+f[k]||0;
  f.cover=cover;
  const start=+f.start||0;delete f.start;
  if(editing)Object.assign(editing,f,{words:Math.max(0,editing.words+start-editing.startWords),startWords:start});
  else db.projects.push({...f,id:Date.now(),words:start,startWords:start});
  $("projectDialog").close();save();
};
$("deleteBtn").onclick=()=>{
  if(!confirm(`Delete "${editing.title}" and its history?`))return;
  db.projects=db.projects.filter(p=>p!==editing);db.logs=db.logs.filter(x=>x.projectId!==editing.id);$("projectDialog").close();save();
};
$("projects").onclick=e=>{
  const b=e.target.closest("button");if(!b)return;
  if(b.dataset.home){db.homeId=+b.dataset.home;save();return goTo("home")}
  const p=db.projects.find(x=>x.id===+(b.dataset.log||b.dataset.edit));
  if(b.dataset.edit)return openProject(p);
  openLog(p);
};
lf.onsubmit=e=>{
  e.preventDefault();const f=Object.fromEntries(new FormData(lf)), p=db.projects.find(q=>q.id===+f.project)||logging, x={projectId:p.id,date:f.date,words:+f.words,chapters:+f.chapters||0,notes:f.notes.trim()};
  p.words+=x.words;p.chapters+=x.chapters;if(x.date<p.startDate)p.startDate=x.date;db.lastLogId=p.id;
  db.logs.push(x);$("logDialog").close();save();
};
$("history").onclick=e=>{
  const i=e.target.dataset.remove;if(i===undefined)return;
  const snap=JSON.stringify(db), [x]=db.logs.splice(+i,1), p=db.projects.find(p=>p.id===x.projectId);
  if(p){p.words=Math.max(0,p.words-x.words);p.chapters=Math.max(0,p.chapters-x.chapters)}save();toast("Entry deleted","Undo",()=>{db=upgrade(JSON.parse(snap));save()});
};
document.querySelectorAll(".close").forEach(b=>b.onclick=()=>b.closest("dialog").close());
$("exportBtn").onclick=$("backupBtn").onclick=()=>{
  try{localStorage.setItem("inkquest-backup-at",Date.now())}catch{}
  if($("nudge"))$("nudge").hidden=true;
  const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([JSON.stringify(db,null,2)],{type:"application/json"}));a.download="inkquest-backup.json";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
};
$("importFile").onchange=async e=>{
  try{const x=JSON.parse(await e.target.files[0].text());if(!valid(x))throw 0;
    if(confirm("Replace current data with this backup?")){const snap=JSON.stringify(db);db=upgrade(x);locked=false;save();toast("Backup imported","Undo",()=>{db=upgrade(JSON.parse(snap));save()})}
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
  box.innerHTML='<p><b>Back up your story progress.</b><br>No backup exported in the last 7 days.</p><button class="primary full">Export backup</button>';
  box.querySelector("button").onclick=()=>$("exportBtn").click();
  $("projects").before(box);
}
if(typeof indexedDB!=="undefined")loadStored().catch(()=>{}).then(nudge);
const VERSION="0.4.0";
const versionTag=document.createElement("p");versionTag.className="muted";versionTag.style.textAlign="center";versionTag.textContent="InkQuest v"+VERSION;
$("projects").before(versionTag);
document.querySelectorAll("nav a").forEach((a,i)=>a.onclick=e=>{e.preventDefault();goTo(["home","projects","stats"][i])});
$("fab").onclick=()=>{const p=db.projects.find(x=>x.id===db.lastLogId&&x.status==="Active")||homeProject();if(p)openLog(p)};
lf.addEventListener("click",e=>{const n=e.target.dataset.add;if(n)lf.elements.words.value=(+lf.elements.words.value||0)+ +n});
ready=true;render();
 
 
