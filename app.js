'use strict';
const DB='https://christmas-quiz-5439b-default-rtdb.europe-west1.firebasedatabase.app/'+(window.ROOM||'party');
const app=document.getElementById('app'),$=i=>document.getElementById(i),TV=location.hash==='#board';
const QS=ROUNDS.flatMap(([round,l],r)=>l.map(([type,text,media,opts,key],k)=>({type,text,media,opts,round,r,k,ans:JSON.parse(atob(key))})));
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
// Shared state: g = where we are, p = players, a = answers, m = marks
let D={},live=false,es;
const G=()=>D.g||{i:-1,ph:'lobby'},K=i=>'q'+i,P=()=>Object.entries(D.p||{}).filter(([,p])=>p&&typeof p.n==='string');
const put=(path,v)=>{let o=D;const k=path.split('/').filter(Boolean);if(!k.length){D=v||{};return}for(const x of k.slice(0,-1))o=o[x]=o[x]&&typeof o[x]==='object'?o[x]:{};const z=k[k.length-1];if(v===null)delete o[z];else o[z]=v};
async function send(path,v){for(let n=0;n<40;n++){try{const r=await fetch(DB+'/'+path+'.json',{method:'PUT',body:JSON.stringify(v),signal:AbortSignal.timeout(7000)});if(r.ok)return true}catch{}await new Promise(r=>setTimeout(r,Math.min(500*(n+1),4000)))}return false}
const write=(path,v)=>{put(path,v);return send(path,v)};
function connect(){es?.close();es=new EventSource(DB+'.json');
es.addEventListener('put',e=>{const {path,data}=JSON.parse(e.data);put(path,data);live=true;render()});
es.addEventListener('patch',e=>{const {path,data}=JSON.parse(e.data);for(const k in data)put(path+'/'+k,data[k]);render()});
es.onerror=()=>{live=false;render();if(es.readyState===2)setTimeout(connect,3000)}}
document.addEventListener('visibilitychange',()=>{if(!document.hidden){connect();awake()}});
const awake=()=>navigator.wakeLock?.request('screen').catch(()=>{});
const total=id=>Object.values(D.m||{}).reduce((t,q)=>t+(q&&q[id]?1:0),0);
const table=()=>{const l=P().map(([id,p])=>({id,n:p.n,g:p.g,t:total(id)})).sort((a,b)=>b.t-a.t||a.n.localeCompare(b.n));l.forEach(x=>x.pos=1+l.filter(y=>y.t>x.t).length);return l};

// Marking typed answers: forgiving about capitals, punctuation, "the" and small spelling slips
const norm=s=>String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/&/g,' and ').replace(/['’.]/g,'').replace(/[^a-z0-9]+/g,' ').trim().replace(/^(the|a|an) /,'');
const lev=(a,b)=>{let p=[...Array(b.length+1).keys()];for(let i=1;i<=a.length;i++){const c=[i];for(let j=1;j<=b.length;j++)c[j]=Math.min(p[j]+1,c[j-1]+1,p[j-1]+(a[i-1]!==b[j-1]));p=c}return p[b.length]};
const okay=(v,ans)=>{const a=norm(v);if(!a)return false;return ans.some(x=>{const b=norm(x);if(a===b)return true;if(/\d/.test(b)||b.length<4)return false;if((' '+a+' ').includes(' '+b+' '))return true;return lev(a.replace(/ /g,''),b.replace(/ /g,''))<=(b.length<6?1:b.length<9?1:2)&&a[0]===b[0]})};
const num=v=>{const m=String(v).replace(/[, ]/g,'').match(/-?\d+(\.\d+)?/);return m?+m[0]:null};
function mark(i){const q=QS[i],a=(D.a||{})[K(i)]||{},out={};if(q.type==='n'){const d=Object.entries(a).map(([id,v])=>[id,num(v)]).filter(x=>x[1]!==null).map(([id,v])=>[id,Math.abs(v-q.ans[0])]),best=Math.min(...d.map(x=>x[1]));d.forEach(([id,x])=>{if(x===best)out[id]=1})}
else for(const id in a)if(q.type==='c'?a[id]===q.ans[0]:okay(a[id],q.ans))out[id]=1;return out}

/* ---------- Big screen ---------- */
let shown='',tick;
function goto(g){clearInterval(tick);return write('g',{...g,n:Date.now()})}
const answered=i=>{const a=(D.a||{})[K(i)]||{};return P().filter(([id])=>a[id]!=null&&a[id]!=='').length};
function step(){const g=G(),q=QS[g.i];
if(g.ph==='lobby')return goto({i:0,ph:'q'});
if(g.ph==='q'){if(P().length&&answered(g.i)>=P().length)return reveal();return goto({i:g.i,ph:'count'})}
if(g.ph==='count'||g.ph==='lock')return reveal();
if(g.ph==='ans'){if(q.k===9)return goto({i:g.i,ph:g.i===QS.length-1?'end':'board'});return goto({i:g.i+1,ph:'q'})}
if(g.ph==='board')return goto({i:g.i+1,ph:'q'})}
function reveal(){const i=G().i;write('m/'+K(i),{_:0,...mark(i)});goto({i,ph:'ans'})}
function back(){const g=G();if(g.ph==='ans'||g.ph==='count'||g.ph==='lock')return goto({i:g.i,ph:'q'});if(g.ph==='board'||g.ph==='end')return goto({i:g.i,ph:'ans'});if(g.i>0)return goto({i:g.i-1,ph:'ans'})}
const mediaHTML=q=>!q.media?'':q.media[0]==='v'?`<iframe class="vid" allow="autoplay; encrypted-media; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin" title="Film clip" src="https://www.youtube.com/embed/${q.media[1]}?autoplay=1&rel=0&playsinline=1"></iframe>`:`<div class="aud"><button class="go" data-a="play">Play</button><div class="t"><i id="bar"></i></div><button class="sub" data-a="again">Start again</button><audio id="au" src="${q.media[1]}" preload="auto"></audio></div>`;
const rankHTML=()=>`<div class="rank">${table().map(x=>`<div class="line"><span>${x.pos}. ${esc(x.n)}</span><b>${x.t}</b></div>`).join('')}</div>`;
function renderTV(){const g=G(),q=QS[g.i],id=g.i+(g.ph==='count'||g.ph==='lock'?'q':g.ph);app.className='tv';
if(shown!==id){shown=id;let h='';
if(g.ph==='lobby')h=`<h1>Christmas Day quiz</h1><div class="two"><div><div id="qr"></div><p>Point your phone's camera at the code</p></div><div><h2 id="cnt"></h2><div class="chips" id="who"></div></div></div>`;
if(g.ph==='q'||g.ph==='count'||g.ph==='lock')h=`<header><span>${esc(q.round)}</span><span>Question ${q.k+1} of 10</span></header><section><p class="q">${esc(q.text)}</p>${mediaHTML(q)}${q.opts?`<div class="opts">${q.opts.map(o=>`<div>${esc(o)}</div>`).join('')}</div>`:''}</section>`;
if(g.ph==='ans')h=`<header><span>${esc(q.round)}</span><span>Question ${q.k+1} of 10</span></header><section><p style="margin:0;font-weight:800;font-size:22px">${esc(q.text)}</p><p class="ans">${esc(q.ans[0])}</p><div class="marks" id="marks"></div><p>Yellow is a point. Tap a name to change it.</p></section>`;
if(g.ph==='board')h=`<header><span>After round ${q.r+1} of ${ROUNDS.length}</span><span>Next: ${esc(QS[g.i+1].round)}</span></header><section><h1>Scores so far</h1><div id="rk"></div></section>`;
if(g.ph==='end'){const t=table(),w=t.filter(x=>x.pos===1&&x.t);h=`<section><h1>${w.length?esc(w.map(x=>x.n).join(' and '))+(w.length>1?' tie!':' wins!'):'All done'}</h1><div id="rk"></div>${t.some(x=>x.g)?`<h2 style="margin-top:26px">Christmas number one guesses</h2><div class="rank">${t.filter(x=>x.g).map(x=>`<div class="line"><span>${esc(x.n)}</span><span>${esc(x.g)}</span></div>`).join('')}</div>`:''}</section>`}
app.innerHTML=h+`<footer><div style="display:flex;gap:10px"><button class="sub" data-a="${g.ph==='lobby'||g.ph==='end'?'new':'back'}">${g.ph==='lobby'||g.ph==='end'?'New game':'Back'}</button>${g.ph==='lobby'?'<button class="sub" data-a="beep">Test sound</button>':''}</div><span id="info"></span><button class="go" data-a="step" id="step"></button></footer>`;
if(g.ph==='lobby'){const u=location.href.split('#')[0],c=qrcode(0,'M');c.addData(u);c.make();$('qr').innerHTML=c.createSvgTag({cellSize:8,margin:24,scalable:true})}
const au=$('au');if(au){au.ontimeupdate=()=>{const b=$('bar');if(b)b.style.width=100*au.currentTime/(au.duration||30)+'%'};au.onplay=au.onpause=()=>{const b=document.querySelector('[data-a=play]');if(b)b.textContent=au.paused?'Play':'Pause'};au.onerror=()=>{$('info').textContent='This song would not load. Use Back or carry on.'};au.play().catch(()=>{})}}
const s=$('step'),info=$('info'),n=P().length;clearInterval(tick);
if(g.ph==='lobby'){$('cnt').textContent=n?n+(n===1?' player is in':' players are in'):'Waiting for players';$('who').innerHTML=P().map(([id,p])=>`<button data-x="${esc(id)}" title="Remove">${esc(p.n)}</button>`).join('');s.textContent='Start the quiz';s.disabled=!n;info.textContent=''}
if(g.ph==='q'){const c=answered(g.i);info.textContent=c+' of '+n+' answered';s.textContent=n&&c>=n?'Show the answer':'10 seconds left'}
if(g.ph==='count'){s.textContent='Show the answer now';const end=(g.n||0)+10000,f=()=>{const l=Math.max(0,Math.min(10,Math.ceil((end-Date.now())/1000)));info.textContent=l?l+' seconds':'Time is up';if(!l){clearInterval(tick);goto({i:g.i,ph:'lock'})}};tick=setInterval(f,250);f()}
if(g.ph==='lock'){info.textContent='Pens down. '+answered(g.i)+' of '+n+' answered';s.textContent='Show the answer'}
if(g.ph==='ans'){const a=(D.a||{})[K(g.i)]||{},m=(D.m||{})[K(g.i)]||{};$('marks').innerHTML=P().map(([id,p])=>`<button data-m="${esc(id)}" class="${m[id]?'y':''}" aria-pressed="${!!m[id]}"><span>${esc(p.n)}<small>${esc(a[id]||'No answer')}</small></span><span>${m[id]?'+1':'0'}</span></button>`).join('');s.textContent=q.k<9?'Next question':g.i===QS.length-1?'Final scores':'Scores'}
if(g.ph==='board'||g.ph==='end'){$('rk').innerHTML=rankHTML();s.textContent='Start round '+(q.r+2);s.hidden=g.ph==='end'}
if(!live)info.textContent='Reconnecting'}

/* ---------- Phones ---------- */
let me={id:Math.random().toString(36).slice(2,12),n:'',g:''},view='',draft='',sent='',cd,busy=false;
try{me=JSON.parse(localStorage.getItem('xq'))||me}catch{}
const keep=()=>{try{localStorage.setItem('xq',JSON.stringify(me))}catch{}};
async function submit(v){const i=G().i;v=String(v).trim().slice(0,80);if(!v)return;sent=v;busy=true;note();const ok=await write('a/'+K(i)+'/'+me.id,v);busy=false;if(!ok)sent='';note()}
function note(){const e=$('note');if(!e)return;const g=G();e.textContent=busy?'Sending':sent?'Answer in: '+sent+(g.ph==='lock'?'':'. You can still change it.'):g.ph==='lock'?'Time is up':'';}
function renderPhone(){const g=G(),q=QS[g.i],inn=!!(D.p||{})[me.id];if(!live&&!D.g&&!D.p&&!view){return}
const open=g.ph==='q'||g.ph==='count'||g.ph==='lock',id=!inn?'join':open?g.i+'q':g.i+g.ph;
if(view!==id){view=id;clearInterval(cd);cd=0;let h='';
if(!inn)h=`<h1>Christmas Day quiz</h1><p>Watch the big screen for the questions and answer on here.</p><label for="name">Your name or team</label><input id="name" maxlength="20" autocomplete="off" value="${esc(me.n)}"><label for="guess">Which song will be Christmas number one? (optional)</label><input id="guess" maxlength="50" autocomplete="off" value="${esc(me.g)}"><button class="go" data-a="join">Join in</button>`;
else if(g.ph==='lobby')h=`<h1>You're in, ${esc(me.n)}</h1><p>Watch the big screen. The first question will appear here when the quiz starts.</p>`;
else if(open){sent=((D.a||{})[K(g.i)]||{})[me.id]||'';draft=sent;h=`<p>${esc(q.round)}, question ${q.k+1}</p><p class="q">${esc(q.text)}</p>`+(q.opts?q.opts.map(o=>`<button data-o="${esc(o)}">${esc(o)}</button>`).join(''):`<label for="in">Your answer</label><input id="in" maxlength="80" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="send" ${q.type==='n'?'inputmode="numeric"':''} value="${esc(sent)}"><button class="go" data-a="send">Send answer</button>`)+`<p class="note" id="note" role="status"></p><p class="big" id="cd"></p>`}
else if(g.ph==='ans')h=`<p>${esc(q.text)}</p><p class="big" id="res" style="font-size:46px"></p><p class="q">Answer: ${esc(q.ans[0])}</p><p id="mine"></p><p id="tot"></p>`;
else h=`<h1>${g.ph==='end'?'Final score':'Scores so far'}</h1><p class="big" id="tot2"></p><p id="tot"></p>`;
app.innerHTML=h;scrollTo(0,0)}
if(open&&inn){note();document.querySelectorAll('[data-o]').forEach(b=>{b.setAttribute('aria-pressed',b.dataset.o===sent);b.disabled=g.ph==='lock'});const x=$('in');if(x)x.disabled=g.ph==='lock';const b=document.querySelector('[data-a=send]');if(b)b.disabled=g.ph==='lock';
if(g.ph==='count'&&!cd){const end=Date.now()+9000;const f=()=>{const l=Math.max(0,Math.ceil((end-Date.now())/1000));if($('cd'))$('cd').textContent=l||'';if(!l){clearInterval(cd);last()}};cd=setInterval(f,250);f()}
if(g.ph==='q'&&cd){clearInterval(cd);cd=0;$('cd').textContent=''}
if(g.ph==='lock'){$('cd').textContent='';last()}}
if(inn&&!open&&g.ph!=='lobby'){const t=table(),x=t.find(y=>y.id===me.id),line=`${x.t} ${x.t===1?'point':'points'}. You are ${t.filter(y=>y.pos===x.pos).length>1?'joint ':''}number ${x.pos} of ${t.length}.`;
if($('tot'))$('tot').textContent=line;if($('tot2'))$('tot2').textContent=x.t;
if($('res')){const m=((D.m||{})[K(g.i)]||{})[me.id],a=((D.a||{})[K(g.i)]||{})[me.id];$('res').textContent=m?'Correct!':'Not this time';$('mine').textContent=a?'You said: '+a:'You did not answer.'}}}
// When time runs out, whatever is typed is sent even if they forgot to press the button
function last(){const v=$('in')?.value.trim();if(v&&v!==sent)submit(v)}
const render=()=>TV?renderTV():renderPhone();

let sure=0;
app.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;const d=b.dataset,au=$('au');
if(d.a==='step')step(),render();
if(d.a==='back')back(),render();
if(d.a==='beep'){const c=new AudioContext();[523,659,784].forEach((f,i)=>{const o=c.createOscillator(),v=c.createGain();o.frequency.value=f;v.gain.value=.25;o.connect(v).connect(c.destination);o.start(c.currentTime+i*.25);o.stop(c.currentTime+i*.25+.22)})}
if(d.a==='play')au.paused?au.play().catch(()=>{$('info').textContent='This song would not play.'}):au.pause();
if(d.a==='again'){au.currentTime=0;au.play().catch(()=>{})}
if(d.a==='new'){if(!sure){sure=1;b.textContent='Tap again: clears everyone';setTimeout(()=>{sure=0;if(b.isConnected)b.textContent='New game'},4000);return}sure=0;shown='';write('',{g:{i:-1,ph:'lobby',n:Date.now()}});render()}
if(d.x){if(d.sure){write('p/'+d.x,null);render()}else{b.dataset.sure=1;b.textContent='Tap again to remove'}}
if(d.m){const p='m/'+K(G().i)+'/'+d.m,on=((D.m||{})[K(G().i)]||{})[d.m];write(p,on?0:1);render()}
if(d.a==='join'){const n=$('name').value.trim();if(!n)return $('name').focus();me.n=n;me.g=$('guess').value.trim();keep();awake();write('p/'+me.id,{n:me.n,g:me.g});render()}
if(d.a==='send'){submit($('in').value);$('in').blur()}
if(d.o!=null){submit(d.o);render()}});
app.addEventListener('keydown',e=>{if(e.key==='Enter'){if(e.target.id==='in'){submit(e.target.value);e.target.blur()}if(e.target.id==='name'||e.target.id==='guess')document.querySelector('[data-a=join]').click()}});
addEventListener('hashchange',()=>location.reload());
connect();if(TV){awake();render()}
