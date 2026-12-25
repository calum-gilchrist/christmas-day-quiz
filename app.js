'use strict';
const DB='https://christmas-quiz-5439b-default-rtdb.europe-west1.firebasedatabase.app/'+(window.ROOM||'party');
const app=document.getElementById('app'),$=i=>document.getElementById(i),TEST=location.hash.startsWith('#test'),TV=TEST||location.hash==='#board';
const QS=ROUNDS.flatMap(([round,l],r)=>l.map(([type,text,media,opts,key,note,limit,half,img],k)=>({note,limit,half,img,type,text,media,opts,round,r,k,ans:JSON.parse(atob(key))})));
const N=50,tb=i=>i>=N; // questions from N on are tiebreakers
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
// Shared state: g = where we are, p = players, a = answers, m = marks
let D={},live=false,es;
const G=()=>D.g||{i:-1,ph:'lobby'},K=i=>'q'+i,P=()=>Object.entries(D.p||{}).filter(([,p])=>p&&typeof p.n==='string');
const put=(path,v)=>{let o=D;const k=path.split('/').filter(Boolean);if(!k.length){D=v||{};return}for(const x of k.slice(0,-1))o=o[x]=o[x]&&typeof o[x]==='object'?o[x]:{};const z=k[k.length-1];if(v===null)delete o[z];else o[z]=v};
async function call(method,path,v){for(let n=0;n<40;n++){try{const r=await fetch(DB+path+'.json',{method,body:JSON.stringify(v),signal:AbortSignal.timeout(7000)});if(r.ok)return true}catch{}await new Promise(r=>setTimeout(r,Math.min(500*(n+1),4000)))}return false}
// Saves go one at a time, in order, and anything waiting is sent together, so phones never lag behind the TV
const queue=[];let sending=false;
const clash=(a,b)=>a!==b&&(a.startsWith(b+'/')||b.startsWith(a+'/'));
function write(path,v){put(path,v);if(TEST)return Promise.resolve(true);v=v===null?null:JSON.parse(JSON.stringify(v));let b=queue[queue.length-1];
if(!path||!b||b.busy||b.root||Object.keys(b.v).some(k=>clash(k,path))){b={v:{},root:!path};b.done=new Promise(r=>b.end=r);queue.push(b)}
if(path)b.v[path]=v;else b.v=v;pump();return b.done}
async function pump(){if(sending)return;sending=true;while(queue.length){const b=queue[0];b.busy=true;b.end(await call(b.root?'PUT':'PATCH','',b.v));queue.shift()}sending=false}
// Ignore news about the game that is older than what this screen already knows
const take=(path,v)=>{const now=D.g;if(path==='/g'&&now&&v&&v.n<now.n)return;put(path,v);if(path==='/'&&TV&&now&&D.g&&D.g.n<now.n)D.g=now};
function connect(){if(TEST)return;es?.close();es=new EventSource(DB+'.json');
es.addEventListener('put',e=>{const {path,data}=JSON.parse(e.data);take(path,data);live=true;render()});
es.addEventListener('patch',e=>{const {path,data}=JSON.parse(e.data);for(const k in data)take((path==='/'?'':path)+'/'+k,data[k]);render()});
es.onerror=()=>{live=false;render();if(es.readyState===2)setTimeout(connect,3000)}}
document.addEventListener('visibilitychange',()=>{if(!document.hidden){connect();awake()}});
const awake=()=>navigator.wakeLock?.request('screen').catch(()=>{});
const sum=(id,f)=>Object.entries(D.m||{}).reduce((t,[k,q])=>t+(f(+k.slice(1))&&q&&+q[id]||0),0),pts=x=>x%1?(x>1?Math.floor(x):'')+'½':x;
const table=()=>{const l=P().map(([id,p])=>({id,n:p.n,t:sum(id,i=>!tb(i)),b:sum(id,tb)})).sort((a,b)=>b.t-a.t||b.b-a.b||a.n.localeCompare(b.n));l.forEach(x=>x.pos=1+l.filter(y=>y.t>x.t||y.t===x.t&&y.b>x.b).length);return l};
const inTie=id=>!tb(G().i)||!!(G().e||{})[id],players=()=>P().filter(([id])=>inTie(id));
const leaders=()=>table().filter(x=>x.pos===1&&x.t);

// Marking typed answers: forgiving about capitals, punctuation, "the" and small spelling slips
const norm=s=>String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/&/g,' and ').replace(/['’.]/g,'').replace(/[^a-z0-9]+/g,' ').trim().replace(/^(the|a|an) /,'');
const lev=(a,b)=>{let p=[...Array(b.length+1).keys()];for(let i=1;i<=a.length;i++){const c=[i];for(let j=1;j<=b.length;j++)c[j]=Math.min(p[j]+1,c[j-1]+1,p[j-1]+(a[i-1]!==b[j-1]));p=c}return p[b.length]};
const okay=(v,ans)=>{const a=norm(v);if(!a)return false;return ans.some(x=>{const b=norm(x);if(a===b)return true;if(/\d/.test(b)||b.length<4)return false;if((' '+a+' ').includes(' '+b+' '))return true;return lev(a.replace(/ /g,''),b.replace(/ /g,''))<=(b.length<6?1:b.length<9?1:2)&&a[0]===b[0]})};
const num=v=>{const m=String(v).replace(/[, ]/g,'').match(/-?\d+(\.\d+)?/);return m?+m[0]:null};
// Two-part answers: both parts score 1, either part on its own scores a half
const parts=(v,ans)=>ans[0].split(' and ').filter(p=>norm(v).split(' ').some(w=>w!=='beer'&&okay(w,[p]))).length;
// Closest answers: 2 points, then 1, then a half. Equal guesses share the same place. Tiebreakers only reward the closest.
const NEAR=[2,1,.5],near=i=>QS[i].type==='n'&&!tb(i),RULE='2 points for the closest, 1 for the next, ½ for the third';
function mark(i){const q=QS[i],a=Object.fromEntries(Object.entries((D.a||{})[K(i)]||{}).filter(([id])=>inTie(id))),out={};if(q.type==='n'){const d=Object.entries(a).map(([id,v])=>[id,num(v)]).filter(x=>x[1]!==null).map(([id,v])=>[id,Math.abs(v-q.ans[0])]),rank=[...new Set(d.map(x=>x[1]))].sort((a,b)=>a-b);d.forEach(([id,x])=>{const p=(tb(i)?[1]:NEAR)[rank.indexOf(x)];if(p)out[id]=p})}
else for(const id in a)if(q.type==='c'?a[id]===q.ans[0]:q.half?!parts(a[id],q.ans)&&okay(a[id],q.ans):okay(a[id],q.ans))out[id]=1;else if(q.half){const n=parts(a[id],q.ans);if(n)out[id]=n>1?1:.5}return out}

// Little picture for each round
const PIC=['<path d="M2 24 20 34V54L2 64 9 44ZM86 24 68 34V54L86 64 79 44Z" fill="#ffd23f"/><path d="M22 28H66V60H22Z" fill="#fff"/><path d="M30 28h7v32h-7ZM51 28h7v32h-7Z" fill="#3ecf8e"/>',
'<circle cx="44" cy="44" r="40" fill="#25211f"/><circle cx="44" cy="44" r="29" fill="none" stroke="#5b534f" stroke-width="3"/><circle cx="44" cy="44" r="15" fill="#ffd23f"/><circle cx="44" cy="44" r="4" fill="#25211f"/>',
'<path d="M37 4h14v14H37Z" fill="#ffd23f"/><circle cx="44" cy="51" r="34" fill="#3ecf8e"/><path d="M11 44q33 16 66 0v14q-33 16-66 0Z" fill="#fff"/>',
'<path d="M6 34H82V80H6Z" fill="#25211f"/><path d="M4 20 78 6 81 20 7 34Z" fill="#fff"/><path d="M18 17 32 15 26 30 12 33ZM44 12 58 10 52 25 38 28ZM70 8 79 6 81 18 66 22Z" fill="#25211f"/><path d="M36 46 58 57 36 68Z" fill="#ffd23f"/>',
'<path d="M8 38H80V82H8Z" fill="#7cc7ff"/><path d="M4 26H84V40H4Z" fill="#fff"/><path d="M38 26H50V82H38Z" fill="#ffd23f"/><path d="M44 26Q14 2 20 24ZM44 26Q74 2 68 24Z" fill="#ffd23f"/>',
'<path d="m44 4 12 27 29 3-22 19 7 29-26-15-26 15 7-29L3 34l29-3Z" fill="#ffd23f"/>'];
const pic=r=>`<svg class="pic" viewBox="0 0 88 88" aria-hidden="true">${PIC[r]}</svg>`,rd=q=>`<span class="rd">${pic(q.r)}${esc(q.round)}</span>`;

// Emoji puzzles get the emojis on a line of their own, much larger than the words
const qText=(q,c='q')=>{const m=q.text.match(/^([^\x00-\u02ff]+) (.+)$/u);return (m?`<p class="emo ${c}e">${m[1]}</p>`:'')+`<p class="${c}">${esc(m?m[2]:q.text)}</p>`};

/* ---------- Big screen ---------- */
let shown='',tick;
function goto(g){clearInterval(tick);return write('g',{...g,n:Math.max(Date.now(),(G().n||0)+1)})}
const sentIn=(i,id)=>{const v=((D.a||{})[K(i)]||{})[id];return v!=null&&v!==''},answered=i=>players().filter(([id])=>sentIn(i,id)).length;
// How long the question on screen runs for: g.s is set when the host adds time
const timed=()=>G().s||QS[G().i]?.limit||0,left=n=>Math.max(0,Math.min(n,Math.ceil(((G().n||0)+n*1000-Date.now())/1000)));
function moreTime(){const g=G(),was=g.ph==='count'?left(10):g.ph==='q'?left(timed()):0;return goto({...g,ph:'q',s:was+30})}
// Answers come after rounds 2, 4 and 5. Rounds 1 and 3 just lead into the next round.
const hold=r=>r===0||r===2,first=i=>i<40?i-i%20:40,final=i=>i<40?first(i)+19:49;
// Ending a round early: D.cut remembers the last question asked, and the ones after it are left out of the answers
const skipped=i=>{const c=(D.cut||{})['r'+QS[i].r];return !tb(i)&&c!=null&&QS[i].k>c};
const after=i=>{const f=final(i);do i++;while(i<=f&&skipped(i));return i},scores=i=>goto({i:final(i),ph:final(i)===N-1?'end':'board'});
function endRound(){const g=G(),i=g.i,q=QS[i];
if(g.ph==='ans'){const f=final(i);for(let j=i;j<=f;j++)if(!skipped(j)&&!(D.m||{})[K(j)])write('m/'+K(j),{_:0,...mark(j)});return scores(i)}
write('cut/r'+q.r,g.ph==='clip'?q.k-1:q.k);return goto({i:i-q.k+9,ph:hold(q.r)?'break':'mark'})}
const clip=q=>q.media&&q.media[0]==='v';
const ask=(i,e)=>{if((D.cut||{})['r'+QS[i].r]!=null)write('cut/r'+QS[i].r,null);if((D.m||{})[K(i)])write('m/'+K(i),null);return goto({i,ph:clip(QS[i])?'clip':'q',...(e?{e}:{})})};
const show=i=>{const e=G().e;if(!(D.m||{})[K(i)])write('m/'+K(i),{_:0,...mark(i)});return goto({i,ph:'ans',...(tb(i)&&e?{e}:{})})};
const nextTie=()=>{for(let i=N;i<QS.length;i++)if(!(D.m||{})[K(i)])return i;return 0};
// After the final scores: read out the favourite songs people gave when they joined, then show who it was
const secrets=()=>P().filter(([,p])=>typeof p.s==='string'&&p.s.trim()).sort((a,b)=>a[0]<b[0]?-1:1),who=(w,r)=>goto({i:G().i,ph:'who',w,r}),finish=()=>goto({i:G().i,ph:'end',x:1});
const moreTies=()=>leaders().length>1&&!!nextTie();
function step(){const g=G(),i=g.i,q=QS[i];
if(g.ph==='who')return !g.r?who(g.w,1):g.w+1<secrets().length?who(g.w+1,0):finish();
if(g.ph==='end'&&!moreTies())return secrets().length?who(0,0):undefined;
if(TEST){if(g.ph==='clip')return goto({i,ph:'q'});if(g.ph==='q')return show(i);const n=(i+1)%QS.length;history.replaceState(null,'','#'+slug(QS[n]));return ask(n)}
if(g.ph==='lobby')return ask(0);
if(g.ph==='clip')return goto({i,ph:'q'});
if(g.ph==='q'&&!(players().length&&answered(i)>=players().length))return goto({...g,ph:'count'});
if(g.ph==='count'){play('chime');return goto({...g,ph:'lock'})}
if(g.ph==='q'||g.ph==='lock')return tb(i)?show(i):q.k<9?ask(i+1):goto({i,ph:hold(q.r)?'break':'mark'});
if(g.ph==='break'||g.ph==='board')return ask(i+1);
if(g.ph==='mark'){const f=first(i),j=skipped(f)?after(f):f;return j>final(i)||j>=N?scores(i):show(j)}
if(g.ph==='ans'){if(tb(i))return goto({i,ph:'end'});const j=after(i);return j<=final(i)?show(j):scores(i)}
if(g.ph==='end'){const l=leaders(),n=nextTie();if(l.length>1&&n)return ask(n,Object.fromEntries(l.map(x=>[x.id,1])))}}
function back(){const g=G(),i=g.i,q=QS[i];
if(g.ph==='who')return g.r?who(g.w,0):g.w?who(g.w-1,1):finish();
if(g.ph==='count'||g.ph==='lock')return goto({...g,ph:'q',s:0});
if(g.ph==='q'&&clip(q))return ask(i);
if(g.ph==='q'||g.ph==='clip')return tb(i)?goto({i:N-1,ph:'end'}):q.k?ask(i-1):i?goto({i:i-1,ph:hold(q.r-1)?'break':'board'}):goto({i:-1,ph:'lobby'});
if(g.ph==='break'||g.ph==='mark'){let j=i;while(q.k-(i-j)>0&&skipped(j))j--;return ask(j)}
if(g.ph==='ans')return tb(i)?ask(i,g.e):prev(i-1);
return prev(g.ph==='end'?N-1:i)}
function prev(j){const f=j<0?0:first(j);const top=G().ph==='ans'?first(G().i):f;while(j>=top&&skipped(j))j--;return j<top?goto({i:final(top),ph:'mark'}):show(j)}
const clipHTML=q=>{const [,id,from,to]=q.media;return `<iframe id="yt" class="vid" allow="autoplay; encrypted-media; fullscreen" referrerpolicy="strict-origin-when-cross-origin" title="Film clip" src="https://www.youtube.com/embed/${id}?autoplay=1&start=${from}&end=${to}&rel=0&playsinline=1&iv_load_policy=3&enablejsapi=1&origin=${encodeURIComponent(location.origin)}"></iframe>`};
// YouTube remembers a viewer's subtitle setting, so switch them off each time the player could turn them on
const noSubs=e=>{try{e.target.setOption('captions','track',{})}catch{}try{e.target.unloadModule('captions')}catch{}};
// When the clip reaches its end, the question comes up by itself
function watchClip(i){if(!window.YT?.Player)return;new YT.Player('yt',{events:{onReady:noSubs,onApiChange:noSubs,onStateChange:e=>{if(e.data===1)noSubs(e);const g=G();if(e.data===0&&g.ph==='clip'&&g.i===i){goto({i,ph:'q'});render()}},onError:()=>{if($('info'))$('info').textContent='This clip would not play'}}})}
// Songs are downloaded whole and checked before they are played, because the odd download arrives cut short
const songs={},SONGS=QS.filter(q=>q.media&&q.media[0]==='a').map(q=>q.media[1]);let ready=0;
const song=u=>songs[u]??=(async()=>{for(let n=0;n<8;n++){try{const r=await fetch(u,{cache:n?'reload':'default',signal:AbortSignal.timeout(30000)}),b=await r.blob(),len=+r.headers.get('content-length');if(r.ok&&b.size>1e5&&(!len||b.size===len)){if(SONGS.includes(u))ready++;if(!TEST&&G().ph==='lobby')renderTV();return URL.createObjectURL(new Blob([b],{type:'audio/mp4'}))}}catch{}await new Promise(r=>setTimeout(r,400*(n+1)))}delete songs[u];return u})();
async function loadSongs(){const l=[...SONGS];await Promise.all([1,2,3].map(async()=>{while(l.length)await song(l.shift())}))}
// Sounds made by the page itself. notes: [pitch, start, length, loudness, waveform]
let ac;const SOUND={tick:[[1100,0,.07,.16,'sine']],
chime:[[784,0,.5,.22,'sine'],[523,.28,.9,.26,'sine'],[1046,.28,.7,.07,'sine']],
fanfare:[[392,0,.16],[523,.17,.16],[659,.34,.16],[784,.51,.42],[659,.95,.16],[784,1.12,1.7],[523,1.12,1.7],[659,1.12,1.7],[262,1.12,1.7],[1046,1.12,1.7]].map(([f,t,l])=>[f,t,l,.09,'sawtooth'])};
function play(name,c){try{c=c||(ac??=new AudioContext());if(c.state==='suspended'&&c.resume)c.resume();for(const [f,t,l,v,w] of SOUND[name]){const o=c.createOscillator(),g=c.createGain(),b=c.createBiquadFilter(),s=c.currentTime+.03+t;o.type=w;o.frequency.value=f;b.type='lowpass';b.frequency.value=w==='sawtooth'?2400:9000;g.gain.setValueAtTime(0,s);g.gain.linearRampToValueAtTime(v,s+.02);g.gain.setValueAtTime(v,s+l*.6);g.gain.linearRampToValueAtTime(0,s+l);o.connect(b).connect(g).connect(c.destination);o.start(s);o.stop(s+l+.02)}}catch{}}
// A tick for each of the last five seconds, then a chime
let said=-1;const countSound=l=>{if(l===said)return;said=l;if(l>0&&l<=5)play('tick')};
function confetti(){if(matchMedia('(prefers-reduced-motion:reduce)').matches)return;document.getElementById('conf')?.remove();const c=document.createElement('canvas'),x=c.getContext('2d'),W=c.width=innerWidth,H=c.height=innerHeight;c.id='conf';c.style.cssText='position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:5';document.body.append(c);
const col=['#ffd23f','#fff','#3ecf8e','#ff7b8a','#7cc7ff'],l=[];for(let i=0;i<260;i++){const side=i%2,late=i>=160;l.push({x:late?Math.random()*W:side?W:0,y:late?-20-Math.random()*H*.9:H*.8,vx:late?0:(side?-1:1)*W*(.15+Math.random()*.55),vy:late?H*.1:-H*(.7+Math.random()*.75),s:W*(.006+Math.random()*.007),a:Math.random()*6,w:(Math.random()-.5)*9,c:col[i%5]})}
const t0=performance.now();let last=t0;const f=t=>{const d=Math.min(.05,(t-last)/1000);last=t;if(!c.isConnected||G().ph!=='end'||t-t0>9000)return c.remove();x.clearRect(0,0,W,H);x.globalAlpha=Math.min(1,(9000-(t-t0))/1200);for(const p of l){p.vy+=H*.75*d;p.vy=Math.min(p.vy,H*.3);p.vx*=1-.9*d;p.x+=p.vx*d+Math.sin(p.a)*W*.02*d;p.y+=p.vy*d;p.a+=p.w*d;x.save();x.translate(p.x,p.y);x.rotate(p.a);x.scale(1,Math.cos(p.a*1.7));x.fillStyle=p.c;x.fillRect(-p.s,-p.s*.6,p.s*2,p.s*1.2);x.restore()}requestAnimationFrame(f)};requestAnimationFrame(f)}
function celebrate(){if(leaders().length!==1||G().x)return;bg.duck=Date.now()+5000;play('fanfare');confetti()}
// Background music: soft instrumentals that fade out for anything with its own song or clip
const bg={on:true,m:0,list:[],now:[],busy:false};try{bg.on=localStorage.getItem('xqm')!=='0'}catch{}
const hush=()=>{const g=G(),q=QS[g.i];return !bg.on||Date.now()<(bg.duck||0)||!!q?.media&&['clip','q','count','lock','ans'].includes(g.ph)};
async function nextCarol(){bg.busy=true;if(!bg.list.length)bg.list=CAROLS.map(c=>[Math.random(),c]).sort((a,b)=>a[0]-b[0]).map(c=>c[1]);
const [u,v]=bg.list[0];const src=await song(u);const a=new Audio(src);a.v=v;a.volume=0;
try{if(!hush()){await a.play();bg.list.shift();bg.now.push(a)}}catch(e){if(e.name!=='NotAllowedError')bg.list.shift()}setTimeout(()=>{bg.busy=false},700)}
function playCarols(){const want=hush()?0:1;bg.m=Math.max(0,Math.min(1,bg.m+(want?.04:-.2)));bg.now=bg.now.filter(a=>!a.ended&&!a.error);
for(const a of bg.now){const left=(a.duration||30)-a.currentTime;a.volume=Math.max(0,Math.min(1,a.v*bg.m*Math.min(1,a.currentTime/2.5,left/2.5)));if(!bg.m&&!a.paused)a.pause();if(want&&a.paused)a.play().catch(()=>{})}
if(want&&!bg.busy&&!bg.now.some(a=>(a.duration||30)-a.currentTime>2.5))nextCarol()}
const bgLabel=()=>bg.on?'♪ On':'♪ Off',bgBtn=()=>`<button class="sub" data-a="bg" title="Background music" style="min-width:0;white-space:nowrap">${bgLabel()}</button>`;
const mediaHTML=q=>!q.media?'':q.media[0]==='v'?'':`<div class="aud"><button class="go" data-a="play">Play</button><div class="t"><i id="bar"></i></div><button class="sub" data-a="again">Start again</button><audio id="au" preload="auto"></audio></div>`;
const rankHTML=()=>{const t=table(),one=t.length<6,rows=one?t.length:Math.ceil(t.length/2);return `<div class="rank ${one?'one':''}">${t.map(x=>`<div class="line" style="font-size:min(clamp(26px,2.9vw,58px),${(47/rows/1.75).toFixed(2)}vh)"><span>${x.pos}. ${esc(x.n)}</span><b>${pts(x.t)}${x.b?' + '+x.b:''}</b></div>`).join('')}</div>`};
// The big clock at the top of the screen: a number while time is running, words when it stops, hidden otherwise
function clock(l){const c=$('clock');if(!c)return;c.hidden=l==null;const t=l?String(l):'Time is up!';if(c.textContent!==t)c.textContent=t;c.className=l?l<=5?'hot':'':'up'}
function renderTV(){const g=G(),q=QS[g.i],id=(g.ph==='who'?'w'+g.w+'-'+(g.r||0):'')+g.i+(g.ph==='count'||g.ph==='lock'?'q':g.ph);app.className='tv';
if(shown!==id){shown=id;let h='';
if(g.ph==='lobby')h=`<h1>The Gilchrist - Lewis Christmas Quiz</h1><div class="two"><div><div id="qr"></div></div><div><p class="sm">Point your phone's camera at the code to join</p><h2 id="cnt" style="margin-top:2vh"></h2><div class="chips" id="who"></div></div></div>`;
if(g.ph==='q'||g.ph==='count'||g.ph==='lock')h=`<header>${rd(q)}<span>Question ${q.k+1}${tb(g.i)?'':' of 10'}</span></header><section>${q.img?`<div class="duo ${q.text.length>58?'long':''}"><div>`:''}${qText(q)}${q.img?`</div><img src="img/${q.img}.svg" alt=""></div>`:''}${near(g.i)?`<p class="sm">${RULE}</p>`:''}${mediaHTML(q)}${q.opts?`<div class="opts">${q.opts.map(o=>`<div>${esc(o)}</div>`).join('')}</div>`:''}</section><div id="clock" role="timer" hidden></div>${TEST?'':'<div class="sent" id="sent"></div>'}`;
if(g.ph==='clip')h=`<header>${rd(q)}<span>Watch closely</span></header><section class="clip">${clipHTML(q)}</section>`;
if(g.ph==='break')h=`<section><h1>${pic(q.r+1)} That's round ${q.r+1} done</h1><p class="q">Answers come after round ${q.r+2}. Next up: ${esc(QS[g.i+1].round)}</p></section>`;
if(g.ph==='mark')h=`<section><h1>Time for the answers</h1><p class="q">${q.r===4?'Round 5':'Rounds '+q.r+' and '+(q.r+1)}, then the scores.</p></section>`;
if(g.ph==='who'){const [,p]=secrets()[g.w]||[,{n:'',s:''}];h=`<header><h2>Whose favourite song is this?</h2><span>${g.w+1} of ${secrets().length}</span></header><section><p class="q" ${p.s.length>60?'style="font-size:clamp(30px,4vw,80px)"':''}>${esc(p.s)}</p><p class="ans">${g.r?esc(p.n):'&nbsp;'}</p></section>`}
if(g.ph==='ans')h=`<header>${rd(q)}<span>Question ${q.k+1}${tb(g.i)?'':' of 10'}</span></header><section><div>${qText(q,"sm")}</div><div class="row"><div><p class="ans">${esc(q.ans[0])}</p>${q.note?`<p class="sm" style="margin-bottom:2vh">${esc(q.note)}</p>`:''}</div>${q.media&&q.media[0]==='a'?mediaHTML(q):''}</div><div class="marks ${players().length>8?'many':''}" id="marks"></div></section>`;
if(g.ph==='board')h=`<header><span>After round ${q.r+1} of 5</span><span>Next: ${esc(QS[g.i+1].round)}</span></header><section><h1>Scores so far</h1><div id="rk"></div></section>`;
if(g.ph==='end'){const w=leaders();h=`<section><h1>${!w.length?'All done':w.length===1?esc(w[0].n)+' wins!':w.length===2?esc(w[0].n)+' and '+esc(w[1].n)+' tie!':'A '+w.length+'-way tie!'}</h1><div id="rk"></div></section>`}
app.innerHTML=h+`<footer><div style="display:flex;gap:10px"><button class="sub" data-a="${g.ph==='lobby'||g.ph==='end'?'new':'back'}">${g.ph==='lobby'||g.ph==='end'?'New game':g.ph==='q'&&clip(q)?'Play clip again':'Back'}</button>${g.ph==='lobby'?'<button class="sub" data-a="beep">Test sound</button>':''}${!tb(g.i)&&['q','clip','count','lock','ans'].includes(g.ph)?`<button class="sub" data-a="endr">${g.ph==='ans'?'Skip to scores':'End round'}</button>`:''}<button class="sub" data-a="more" id="more" hidden>+30 seconds</button>${bgBtn()}${g.ph==='lobby'||g.ph==='end'?'':'<button class="sub" data-a="new">Quit</button>'}</div><span id="info"></span><button class="go" data-a="step" id="step"></button></footer>`;
if(g.ph==='clip')watchClip(g.i);if(g.ph==='end')celebrate();
if(g.ph==='lobby'){const u=location.href.split('#')[0],c=qrcode(0,'M');c.addData(u);c.make();$('qr').innerHTML=c.createSvgTag({cellSize:8,margin:24,scalable:true})}
const au=$('au');if(au){const cut=q.media[2];au.ontimeupdate=()=>{const b=$('bar');if(b)b.style.width=Math.min(100,100*au.currentTime/(cut||au.duration||30))+'%';if(cut&&au.currentTime>=cut&&!au.paused){au.pause();au.currentTime=0}};au.onplay=au.onpause=()=>{if(cut&&!au.paused){const t=setInterval(()=>{if(au.paused||!au.isConnected)return clearInterval(t);au.ontimeupdate()},25)}const b=document.querySelector('[data-a=play]');if(b)b.textContent=au.paused?'Play':'Pause'};au.onerror=()=>{$('info').textContent='This song would not load. Use Back or carry on.'};song(q.media[1]).then(u=>{if(!au.isConnected)return;au.src=u;if(g.ph==='q'||au.dataset.want)au.play().catch(()=>{})})}}
const s=$('step'),info=$('info'),n=players().length;clearInterval(tick);
const onward=tb(g.i)?'Show the answer':q&&q.k<9?'Next question':'Finish round';
if(g.ph==='lobby'){$('cnt').textContent=n?n+(n===1?' player is in':' players are in'):'Waiting for players';$('who').innerHTML=P().map(([id,p])=>`<button data-x="${esc(id)}" title="Remove">${esc(p.n)}</button>`).join('');s.textContent='Start the quiz';s.disabled=!n;info.textContent=ready<SONGS.length?'Loading songs: '+ready+' of '+SONGS.length:'Songs ready'}
if(g.ph==='q'){const c=answered(g.i);info.textContent=c+' of '+n+' answered';s.textContent=n&&c>=n?onward:'10 seconds left';if(!timed())clock(null);
// A timed question runs its own clock, then goes into the usual last 10 seconds
if(timed()){const f=()=>{const l=left(timed());clock(l);if(TEST){countSound(l);if(!l){clearInterval(tick);play('chime')}}else if(l<=10){clearInterval(tick);goto({...g,ph:'count'});render()}};tick=setInterval(f,250);f()}}
if(g.ph==='clip')s.textContent='Show the question';if(g.ph==='break')s.textContent='Start round '+(q.r+2);if(g.ph==='mark')s.textContent='Show the answers'
if(g.ph==='count'){s.textContent='Stop now';const f=()=>{const l=left(10);countSound(l);info.textContent=answered(g.i)+' of '+n+' answered';clock(l);if(!l){clearInterval(tick);play('chime');goto({...g,ph:'lock'})}};tick=setInterval(f,250);f()}
if(g.ph==='lock'){clock(0);info.textContent=answered(g.i)+' of '+n+' answered';s.textContent=onward}
if(g.ph==='ans'){info.textContent='Tap a name to change a mark';const a=(D.a||{})[K(g.i)]||{},m=(D.m||{})[K(g.i)]||{};$('marks').innerHTML=players().map(([id,p])=>`<button data-m="${esc(id)}" class="${m[id]?'y':''}" aria-pressed="${!!m[id]}"><span>${esc(p.n)}<small>${esc(a[id]||'No answer')}</small></span><span>${m[id]?'+'+pts(m[id]):'0'}</span></button>`).join('');s.textContent=tb(g.i)||final(g.i)===N-1&&after(g.i)>=N?'Final scores':after(g.i)<=final(g.i)?'Next answer':'Scores'}
if(g.ph==='board'||g.ph==='end'){$('rk').innerHTML=rankHTML();s.textContent='Start round '+(q.r+2);if(g.ph==='end'){s.textContent=moreTies()?'Tiebreaker':'Favourite songs';s.hidden=!moreTies()&&!secrets().length}}
if(g.ph==='who')s.textContent=!g.r?'Show who':g.w+1<secrets().length?'Next one':'Back to the scores'
if($('sent')){$('sent').classList.toggle('many',n>8);$('sent').innerHTML=players().map(([id,p])=>{const y=sentIn(g.i,id);return `<span class="${y?'y':''}">${y?'✓ ':''}${esc(p.n)}</span>`}).join('');$('more').hidden=answered(g.i)>=n||g.ph==='q'&&!timed()}
if(TEST){document.querySelector('footer div').innerHTML=(clip(q)&&g.ph==='q'?'<button class="sub" data-a="back">Play clip again</button>':'')+'<button class="sub" data-a="list">All questions</button>'+bgBtn();info.textContent='Test only';if(g.ph!=='end'&&g.ph!=='who')s.textContent=g.ph==='clip'?'Show the question':g.ph==='q'?'Show the answer':'Next question';s.hidden=false}
if(!live)info.textContent='Reconnecting'}

/* ---------- Testing single questions: #test lists them, #test-r4q1 opens one. Nothing is saved. ---------- */
const slug=q=>'test-r'+(q.r+1)+'q'+(q.k+1);
function openTest(){const i=QS.findIndex(q=>'#'+slug(q)===location.hash);live=true;shown='';D={p:{t:{n:'Test player'}},g:{i:-1,ph:'lobby',n:1}};
if(i>=0){ask(i);return renderTV()}
if(location.hash==='#test-win'){D={p:{a:{n:'Test winner',s:'Last Christmas'},b:{n:'Second place',s:'Rockin\' Around the Christmas Tree'},c:{n:'Third place'}},m:{q0:{a:1,b:1,c:1},q1:{a:1,b:1},q2:{a:1}},g:{i:N-1,ph:'end',n:1}};return renderTV()}
D.g=null;app.className='tv';app.innerHTML='<h1>Test the questions</h1><p>Pick any question. Nothing here affects the real game or its scores.</p>'+ROUNDS.map(([n],r)=>`<h2 style="margin-top:4vh">${esc(n)}</h2><ol class="tests">${QS.filter(q=>q.r===r).map(q=>`<li><a href="#${slug(q)}">${esc(q.text)}</a>${q.media?q.media[0]==='v'?' (clip)':' (song)':''}</li>`).join('')}</ol>`).join('')+'<p style="margin-top:4vh"><a href="#test-win" style="color:#ffd23f;font-weight:800">Winner screen, then favourite songs</a></p><p style="height:22vh"></p>';scrollTo(0,0)}

/* ---------- Phones ---------- */
let me={id:Math.random().toString(36).slice(2,12),n:'',g:''},view='',draft='',sent='',cd,busy=false;
try{me=JSON.parse(localStorage.getItem('xq'))||me}catch{}
const keep=()=>{try{localStorage.setItem('xq',JSON.stringify(me))}catch{}};
async function submit(v){const i=G().i;v=String(v).trim().slice(0,80);if(!v)return;sent=v;busy=true;note();const ok=await write('a/'+K(i)+'/'+me.id,v);busy=false;if(!ok)sent='';note()}
function note(){const e=$('note');if(!e)return;const g=G();e.textContent=busy?'Sending':sent?'Answer in: '+sent+(g.ph==='lock'?'':'. You can still change it.'):g.ph==='lock'?'Time is up':'';}
function renderPhone(){const g=G(),q=QS[g.i],inn=!!(D.p||{})[me.id];if(!live&&!D.g&&!D.p&&!view){return}
const out=tb(g.i)&&!inTie(me.id),open=!out&&(g.ph==='q'||g.ph==='count'||g.ph==='lock'),id=!inn?'join':open?g.i+'q':g.i+g.ph;
if(view!==id){view=id;clearInterval(cd);cd=0;let h='';
if(!inn)h=`<h1>The Gilchrist - Lewis Christmas Quiz</h1><p>Watch the big screen for the questions and answer on here.</p><label for="name">Your name or team</label><input id="name" maxlength="20" autocomplete="off" value="${esc(me.n)}"><label for="secret">Your favourite Christmas song (don't tell anyone!)</label><input id="secret" maxlength="60" autocomplete="off" value="${esc(me.s||'')}"><p style="margin:6px 0 0">Optional. At the end, everyone guesses whose is whose.</p><button class="go" data-a="join">Join in</button>`;
else if(g.ph==='lobby')h=`<h1>You're in, ${esc(me.n)}</h1><p>Watch the big screen. The first question will appear here when the quiz starts.</p>`;
else if(open){sent=((D.a||{})[K(g.i)]||{})[me.id]||'';draft=sent;h=`<p class="rd">${pic(q.r)}${esc(q.round)}, question ${q.k+1}</p>${qText(q)}${near(g.i)?`<p>${RULE}</p>`:''}${q.limit?`<p>You have ${q.limit} seconds. The clock is on the big screen.</p>`:''}`+(q.opts?q.opts.map(o=>`<button data-o="${esc(o)}">${esc(o)}</button>`).join(''):`<label for="in">Your answer</label><input id="in" maxlength="80" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="send" ${q.type==='n'?'inputmode="numeric"':''} value="${esc(sent)}"><button class="go" data-a="send">Send answer</button>`)+`<p class="note" id="note" role="status"></p><p class="big" id="cd"></p>`}
else if(out&&g.ph!=='end')h=`<h1>Tiebreaker</h1><p>Watch the big screen: ${esc(players().map(([,p])=>p.n).join(' against '))}.</p>`;
else if(g.ph==='clip')h=`<h1>Eyes on the big screen!</h1><p class="q">The question comes after the clip.</p>`;
else if(g.ph==='break'||g.ph==='mark')h=`<h1>Round ${q.r+1} done</h1><p>${g.ph==='mark'?'Watch the big screen for the answers.':'Next round coming up. Answers come after round '+(q.r+2)+'.'}</p>`;
else if(g.ph==='ans')h=`<p>${esc(q.text)}</p><p class="big" id="res" style="font-size:46px"></p><p class="q">Answer: ${esc(q.ans[0])}${q.note?' ('+esc(q.note)+')':''}</p><p id="mine"></p>`;
else if(g.ph==='who')h=`<h1>Whose favourite song is this?</h1><p class="q">Watch the big screen and shout out your guess. If it's yours, keep a straight face!</p>`;
else h=`<h1>${g.ph==='end'?'Final scores':'Scores so far'}</h1><p class="big" id="tot2"></p><p id="tot"></p>`;
app.innerHTML=h;scrollTo(0,0)}
if(open&&inn){note();document.querySelectorAll('[data-o]').forEach(b=>{b.setAttribute('aria-pressed',b.dataset.o===sent);b.disabled=g.ph==='lock'});const x=$('in');if(x)x.disabled=g.ph==='lock';const b=document.querySelector('[data-a=send]');if(b)b.disabled=g.ph==='lock';
if(g.ph==='count'&&!cd){const end=Date.now()+9000;const f=()=>{const l=Math.max(0,Math.ceil((end-Date.now())/1000));if($('cd'))$('cd').textContent=l||'';if(!l){clearInterval(cd);last()}};cd=setInterval(f,250);f()}
if(g.ph==='q'&&cd){clearInterval(cd);cd=0;$('cd').textContent=''}
if(g.ph==='lock'){$('cd').textContent='';last()}}
if(inn&&!open&&g.ph!=='lobby'){const t=table(),x=t.find(y=>y.id===me.id),line=`${pts(x.t)} ${x.t&&x.t<=1?'point':'points'}. You are ${t.filter(y=>y.pos===x.pos).length>1?'joint ':''}number ${x.pos} of ${t.length}.`;
if($('tot'))$('tot').textContent=line;if($('tot2'))$('tot2').textContent=pts(x.t);
if($('res')){const m=((D.m||{})[K(g.i)]||{})[me.id],a=((D.a||{})[K(g.i)]||{})[me.id];$('res').textContent=near(g.i)&&m?(m>1?'Closest! 2 points':m===1?'Second closest! 1 point':'Third closest! Half a point'):m===.5?'Half a point!':m?'Correct!':'Not this time';$('mine').textContent=a?'You said: '+a:'You did not answer.'}}}
// When time runs out, whatever is typed is sent even if they forgot to press the button
function last(){const v=$('in')?.value.trim();if(v&&v!==sent)submit(v)}
const render=()=>TV?renderTV():renderPhone();

// Clearing a game always goes through a warning in the middle of the screen
function askQuit(){document.getElementById('quit')?.remove();const w=document.createElement('dialog'),mid=!['lobby','end'].includes(G().ph);w.id='quit';
w.innerHTML=`<h2>${mid?'Quit this game?':'Start a new game?'}</h2><p>All players, answers and scores will be lost.<br>This can't be undone.</p><div><button class="go" autofocus>${mid?'Keep playing':'Cancel'}</button><button class="bad">${mid?'Quit and lose all scores':'Clear everything'}</button></div>`;
document.body.append(w);w.onclose=()=>w.remove();w.querySelector('.go').onclick=()=>w.close();w.querySelector('.bad').onclick=()=>{w.close();shown='';write('',{g:{i:-1,ph:'lobby',n:Math.max(Date.now(),(G().n||0)+1)}});render()};w.showModal()}
app.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;const d=b.dataset,au=$('au');
if(d.a==='step')step(),render();
if(d.a==='endr'){if(!d.sure){d.sure=1;const t=b.textContent;b.textContent='Tap again to confirm';setTimeout(()=>{delete d.sure;if(b.isConnected)b.textContent=t},4000);return}endRound();render()}
if(d.a==='list'){location.hash='test';return}
if(d.a==='back')back(),render();
if(d.a==='bg'){bg.on=!bg.on;try{localStorage.setItem('xqm',bg.on?'1':'0')}catch{}b.textContent=bgLabel()}
if(d.a==='more')moreTime(),render();
if(d.a==='beep'){const c=new AudioContext();[523,659,784].forEach((f,i)=>{const o=c.createOscillator(),v=c.createGain();o.frequency.value=f;v.gain.value=.25;o.connect(v).connect(c.destination);o.start(c.currentTime+i*.25);o.stop(c.currentTime+i*.25+.22)})}
if(d.a==='play'&&!au.src){au.dataset.want=1;$('info').textContent='Loading the song'}
else if(d.a==='play')au.paused?au.play().catch(()=>{$('info').textContent='This song would not play.'}):au.pause();
if(d.a==='again'&&au.src){au.currentTime=0;au.play().catch(()=>{})}
if(d.a==='new')askQuit();
if(d.x){if(d.sure){write('p/'+d.x,null);render()}else{b.dataset.sure=1;b.textContent='Tap again to remove'}}
if(d.m){const p='m/'+K(G().i)+'/'+d.m,on=((D.m||{})[K(G().i)]||{})[d.m];write(p,near(G().i)?(on===.5?1:on===1?2:on?0:.5):QS[G().i].half?(on===.5?1:on?0:.5):on?0:1);render()}
if(d.a==='join'){const n=$('name').value.trim();if(!n)return $('name').focus();me.n=n;me.s=$('secret').value.trim().replace(/\s+/g,' ');delete me.g;keep();awake();write('p/'+me.id,{n:me.n,s:me.s});render()}
if(d.a==='send'){submit($('in').value);$('in').blur()}
if(d.o!=null){submit(d.o);render()}});
app.addEventListener('keydown',e=>{if(e.key==='Enter'){if(e.target.id==='in'){submit(e.target.value);e.target.blur()}if(e.target.id==='name'||e.target.id==='secret')document.querySelector('[data-a=join]').click()}});
addEventListener('hashchange',()=>TEST&&location.hash.startsWith('#test')?openTest():location.reload());
connect();if(TV){document.body.className='host';const t=document.createElement('script');window.onYouTubeIframeAPIReady=()=>{if(G().ph==='clip'&&$('yt'))watchClip(G().i)};t.src='https://www.youtube.com/iframe_api';document.head.append(t);awake();setInterval(playCarols,100);QS.forEach(q=>{if(q.img)new Image().src='img/'+q.img+'.svg'});TEST?openTest():(render(),loadSongs().then(async()=>{for(const [u] of CAROLS)await song(u)}))}
