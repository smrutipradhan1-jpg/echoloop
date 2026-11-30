import { config } from './config.js';
import { remote } from './remote.js';
import { Capacitor } from '@capacitor/core';

export function startGame(m){
const cv=document.getElementById('cv'),cx=cv.getContext('2d'),wrap=document.getElementById('wrap');
const $=id=>document.getElementById(id);
const PR=0.022,ER=0.02,SR=0.018,MAXE=10,DAY=864e5;
const MODES=[
  {id:'endless',name:'Endless',d:'Classic 5-second loops',pass:false,loop:300,mult:1},
  {id:'daily',name:'Daily arena',d:'Same shard trail for everyone',pass:false,loop:300,mult:1},
  {id:'mirror',name:'Mirror',d:'Echoes replay flipped',pass:true,loop:300,mult:1},
  {id:'tight',name:'Tight loop',d:'3-second loops, double points',pass:true,loop:180,mult:2}];
const SKINS=[{n:'Coral',c:'#ff6a4d',h:'#ffb4a3'},{n:'Ember',c:'#ff3d6e',h:'#ffa3bb'},{n:'Orchid',c:'#d77bff',h:'#efc4ff'},{n:'Sky',c:'#59b6ff',h:'#bfe2ff'},{n:'Snow',c:'#f3efe4',h:'#ffffff'}];

const blank=()=>({best:{},ghost:{},skin:0,streak:{last:'',count:0},stats:{runs:0,paywall:0,trials:0},seenPaywall:false});
let save=blank();
try{const s=JSON.parse(localStorage.getItem('echoloop-v2'));if(s)save=Object.assign(blank(),s)}catch(e){}
const persist=()=>{try{localStorage.setItem('echoloop-v2',JSON.stringify(save))}catch(e){}};

const dstr=off=>{const d=new Date(Date.now()-off*DAY);return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')};
Object.keys(save.best).concat(Object.keys(save.ghost)).forEach(k=>{if(k.startsWith('daily:')&&k.slice(6)<dstr(8)){delete save.best[k];delete save.ghost[k]}});
const hasPass=()=>m.hasPass();

let busy=false,mode=MODES[0],dayOff=0,S=0,dpr=1,state='attract',t=0,frame=0,score=0,player,trail,echoes,shard,phase=1,phasing=false,keys={},target=null,pops=[],shake=0,parts=[],rng=Math.random,rec=[],ghost=null,plan='year';
const key=()=>mode.id==='daily'?'daily:'+dstr(dayOff):mode.id;

function size(){const r=wrap.getBoundingClientRect();S=Math.max(200,Math.floor(Math.min(r.width,r.height)-8));dpr=Math.min(2,window.devicePixelRatio||1);cv.width=S*dpr;cv.height=S*dpr;cv.style.width=S+'px';cv.style.height=S+'px'}
const ro=new ResizeObserver(size);ro.observe(wrap);size();

function hashStr(s){let h=2166136261;for(const ch of s){h^=ch.charCodeAt(0);h=Math.imul(h,16777619)}return h>>>0}
function mulberry(a){return()=>{a=a+0x6D2B79F5|0;let q=Math.imul(a^a>>>15,1|a);q=q+Math.imul(q^q>>>7,61|q)^q;return((q^q>>>14)>>>0)/4294967296}}
function newShard(){for(let i=0;i<40;i++){const p={x:.1+rng()*.8,y:.1+rng()*.8};if(Math.hypot(p.x-player.x,p.y-player.y)>.25)return p}return{x:.5,y:.5}}
function epos(e,idx){const p=e.path[idx];return mode.id==='mirror'&&state==='play'?{x:1-p.x,y:p.y}:p}

function reset(){
  rng=mode.id==='daily'?mulberry(hashStr('echoloop'+dstr(dayOff))):Math.random;
  player={x:.5,y:.5,vx:0,vy:0};trail=[];echoes=[];score=0;frame=0;phase=1;pops=[];parts=[];rec=[];target=null;
  ghost=hasPass()&&save.ghost[key()]?save.ghost[key()]:null;shard=newShard();upd();
}
function demo(){
  const r=mulberry(7);player={x:.5,y:.55,vx:0,vy:0};trail=[];echoes=[];shard={x:.72,y:.3};ghost=null;
  for(let k=0;k<5;k++){const path=[],a=r()*6,b=r()*6,fx=1+Math.floor(r()*3),fy=1+Math.floor(r()*3);
    for(let i=0;i<300;i++){const u=i/300*Math.PI*2;path.push({x:.5+.36*Math.sin(fx*u+a),y:.5+.36*Math.sin(fy*u+b)})}
    echoes.push({path,born:k*40})}
}
demo();

function upd(){$('score').textContent=score;$('echoes').textContent=echoes.length;$('best').textContent=save.best[key()]||0;$('pm').style.width=(phase*100)+'%';$('probadge').hidden=!hasPass()}
function burst(x,y,c,n){for(let i=0;i<n;i++){const a=Math.random()*6.28,s=.002+Math.random()*.006;parts.push({x,y,vx:Math.cos(a)*s,vy:Math.sin(a)*s,l:1,c})}}
function pop(x,y,txt,c){pops.push({x,y,txt,c,l:1})}

let lbDate=null,lbRows=null;
async function loadLeaderboard(){
  if(!remote.online||mode.id!=='daily'){$('lb').hidden=true;return}
  const d=dstr(dayOff);lbDate=d;const top=await remote.leaderboard(d);if(lbDate!==d)return;
  lbRows=top;$('lb').hidden=!top;if(!top)return;
  const me=remote.name();$('pname').value=me;
  $('lblist').innerHTML=top.length?top.slice(0,5).map(r=>`<li class="${me&&r.name===me?'me':''}"><span>${String(r.name).replace(/[&<>"']/g,'')}</span><b>${r.score}</b></li>`).join(''):'<li><span>No scores yet. Be first!</span></li>';
}
const rc=()=>remote.config()||{};
const modeOn=m=>!(m.id==='mirror'&&rc().modes?.mirror===false)&&!(m.id==='tight'&&rc().modes?.tight===false);
function renderMenu(){
  const p=hasPass();
  if(!modeOn(mode))mode=MODES[0];
  $('announce').hidden=!rc().announcement;$('announce').textContent=rc().announcement||'';
  loadLeaderboard();
  $('modes').innerHTML=MODES.filter(modeOn).map((m,i)=>`<button class="mode${m===mode?' sel':''}" data-i="${MODES.indexOf(m)}"><b>${m.name}${m.pass&&!p?'<span class="lock">Pass</span>':''}</b><small>${m.d}</small></button>`).join('');
  $('skins').innerHTML=SKINS.map((s,i)=>`<button class="skin${i===save.skin?' sel':''}" data-i="${i}" aria-label="${s.n}${i&&!p?', Loop Pass':''}" style="background:${s.c}">${i&&!p?'<span>★</span>':''}</button>`).join('');
  $('dayrow').hidden=mode.id!=='daily';
  const st=save.streak.count&&(save.streak.last===dstr(0)||save.streak.last===dstr(1))?save.streak.count:0;
  $('dlabel').textContent=(dayOff===0?'Today':dayOff===1?'Yesterday':dstr(dayOff))+(dayOff&&!p?' (Pass)':'')+(dayOff===0&&st?` · ${st}-day streak`:'');
  $('dprev').disabled=dayOff>=6;$('dnext').disabled=dayOff===0;
  $('passbtn').textContent=m.label();
  upd();
}
function show(which){$('over').hidden=false;$('menu').hidden=which!=='menu';$('pass').hidden=which!=='pass';if(which==='menu')renderMenu();else{save.stats.paywall++;persist();remote.track({type:'paywall_view'});renderPass()}}
function renderPass(){
  const s=save.stats,y=m.price('year'),mo=m.price('month');
  $('pr-year').textContent=y.price+y.per;$('pr-month').textContent=mo.price+mo.per;
  const cur=plan==='year'?y:mo;$('legalprice').textContent=cur.price+cur.per;
  $('pstats').textContent=m.demo?`Test numbers on this device: ${s.runs} runs, ${s.paywall} Pass views, ${s.trials} trials started.`:'';
  $('trial').textContent=hasPass()?'Pass active, back to game':'Start 3-day free trial';
  $('trial').disabled=busy;$('demonote').hidden=!m.demo;$('preset').hidden=!m.demo;
}
const locked=()=>(mode.pass||(mode.id==='daily'&&dayOff>0))&&!hasPass();

$('modes').onclick=e=>{const b=e.target.closest('.mode');if(!b)return;mode=MODES[+b.dataset.i];dayOff=0;$('ttl').textContent=mode.name;$('msg').textContent=mode.d+'.';renderMenu()};
$('skins').onclick=e=>{const b=e.target.closest('.skin');if(!b)return;const i=+b.dataset.i;if(i&&!hasPass()){$('pttl').textContent='Unlock every colour';show('pass');return}save.skin=i;persist();renderMenu()};
$('dprev').onclick=()=>{dayOff=Math.min(6,dayOff+1);renderMenu()};
$('dnext').onclick=()=>{dayOff=Math.max(0,dayOff-1);renderMenu()};
$('passbtn').onclick=()=>{$('pttl').textContent='Loop Pass';show('pass')};
$('pback').onclick=()=>show('menu');
$('trial').onclick=async()=>{
  if(hasPass()){show('menu');return}
  busy=true;$('perr').hidden=true;renderPass();
  try{if(await m.purchase(plan)){save.stats.trials++;persist();remote.track({type:'trial_start'});remote.flush();show('menu')}}
  catch(e){$('perr').textContent=e?.message||'Purchase failed. Please try again.';$('perr').hidden=false}
  finally{busy=false;if(!$('pass').hidden)renderPass()}
};
$('restore').onclick=async()=>{
  $('perr').hidden=true;
  try{const ok=await m.restore();$('perr').textContent=ok?'Loop Pass restored.':'No active Loop Pass found for this account.';$('perr').hidden=false;if(ok)setTimeout(()=>show('menu'),900)}
  catch(e){$('perr').textContent=e?.message||'Restore failed. Please try again.';$('perr').hidden=false}
};
$('terms').href=config.termsUrl;$('privacy').href=config.privacyUrl;
m.onChange(()=>{renderMenu();if(!$('pass').hidden)renderPass()});
$('preset').onclick=()=>{m.resetDemo();renderPass();upd()};
document.querySelector('.price').onclick=e=>{const b=e.target.closest('.plan');if(!b)return;plan=b.dataset.plan;document.querySelectorAll('.plan').forEach(x=>x.classList.toggle('sel',x===b));renderPass()};
$('go').onclick=start;
$('pname').onchange=async()=>{const n=$('pname').value.trim().slice(0,16);try{await remote.setName(n);loadLeaderboard()}catch(e){}};
remote.init(Capacitor.getPlatform()).then(()=>renderMenu());

function start(){if(locked()){$('pttl').textContent=mode.id==='daily'?'Replay past arenas':'Unlock '+mode.name;show('pass');return}reset();state='play';$('over').hidden=true}
function die(){
  state='over';shake=14;burst(player.x,player.y,SKINS[save.skin].c,40);
  const k=key(),nb=score>(save.best[k]||0);save.stats.runs++;
  if(nb){save.best[k]=score;save.ghost[k]=rec}
  if(mode.id==='daily'&&dayOff===0&&save.streak.last!==dstr(0)){save.streak.count=save.streak.last===dstr(1)?save.streak.count+1:1;save.streak.last=dstr(0)}
  persist();
  const secs=+(frame/60).toFixed(1);
  remote.track({type:'run_end',mode:mode.id,score,echoes:echoes.length,seconds:secs});
  m.afterRun(save.stats.runs).then(shown=>{if(shown)remote.track({type:'ad_shown'})});
  remote.flush();
  if(mode.id==='daily'&&dayOff===0&&score>0)remote.submitDaily(dstr(0),score,echoes.length,secs).then(r=>{if(r){$('msg').textContent+=` You're #${r.rank} of ${r.total} today.`;loadLeaderboard()}});
  $('ttl').textContent=nb?'New best!':'Caught by your past';
  $('msg').textContent=`${score} points with ${echoes.length} echo${echoes.length===1?'':'es'} in ${mode.name}.`+(ghost&&!nb?' Your best ghost got further.':'');
  $('go').textContent='Loop again';
  setTimeout(()=>{if(!hasPass()&&!save.seenPaywall){save.seenPaywall=true;$('pttl').textContent='Race your best run';$('pmsg').textContent='Loop Pass replays the ghost of your best run beside you, so every attempt is a duel.';show('pass')}else show('menu')},600);
}

function setTarget(e){const r=cv.getBoundingClientRect();target={x:(e.clientX-r.left)/r.width,y:(e.clientY-r.top)/r.height}}
cv.addEventListener('pointermove',e=>{if(state==='play'&&(e.pointerType==='mouse'||e.buttons))setTarget(e)});
cv.addEventListener('pointerdown',e=>{if(state!=='play')return;setTarget(e);if(e.pointerType==='mouse')phasing=true;cv.setPointerCapture(e.pointerId)});
cv.addEventListener('pointerup',e=>{if(e.pointerType==='mouse')phasing=false;else target=null});
const pb=$('phase');
pb.addEventListener('pointerdown',e=>{e.preventDefault();phasing=true;pb.classList.add('on')});
['pointerup','pointercancel','pointerleave'].forEach(n=>pb.addEventListener(n,()=>{phasing=false;pb.classList.remove('on')}));
addEventListener('keydown',e=>{keys[e.key.toLowerCase()]=1;if(e.code==='Space'&&state==='play'){phasing=true;e.preventDefault()}});
addEventListener('keyup',e=>{keys[e.key.toLowerCase()]=0;if(e.code==='Space')phasing=false});
addEventListener('blur',()=>{keys={};phasing=false});
document.addEventListener('visibilitychange',()=>{paused=document.hidden});

function step(){
  t++;
  if(state==='play'){
    frame++;const L=mode.loop;
    const ax=(keys.d||keys.arrowright?1:0)-(keys.a||keys.arrowleft?1:0),ay=(keys.s||keys.arrowdown?1:0)-(keys.w||keys.arrowup?1:0);
    if(ax||ay){target=null;const m=Math.hypot(ax,ay);player.vx+=ax/m*.0016;player.vy+=ay/m*.0016}
    else if(target){const dx=target.x-player.x,dy=target.y-player.y,d=Math.hypot(dx,dy);if(d>.004){const f=Math.min(.0016,d*.02);player.vx+=dx/d*f;player.vy+=dy/d*f}}
    player.vx*=.86;player.vy*=.86;
    player.x=Math.min(1-PR,Math.max(PR,player.x+player.vx));player.y=Math.min(1-PR,Math.max(PR,player.y+player.vy));
    const isPh=phasing&&phase>.02;
    phase=isPh?Math.max(0,phase-.012):Math.min(1,phase+.0025);
    if(frame%2===0&&rec.length<5000)rec.push([+player.x.toFixed(3),+player.y.toFixed(3)]);
    trail.push({x:player.x,y:player.y});
    if(trail.length===L){echoes.push({path:trail,born:frame});if(echoes.length>MAXE)echoes.shift();trail=[];pop(player.x,player.y-.05,'+ECHO','#7ff0c8')}
    if(Math.hypot(shard.x-player.x,shard.y-player.y)<PR+SR){const g=(1+echoes.length)*mode.mult;score+=g;phase=Math.min(1,phase+.15);burst(shard.x,shard.y,'#ffd23f',16);pop(shard.x,shard.y,'+'+g,'#ffd23f');shard=newShard()}
    for(const e of echoes){
      const age=frame-e.born;if(age<30)continue;
      const p=epos(e,age%L);
      if(Math.hypot(shard.x-p.x,shard.y-p.y)<ER+SR){score+=mode.mult;burst(shard.x,shard.y,'#7ff0c8',10);pop(shard.x,shard.y,'+'+mode.mult+' echo','#7ff0c8');shard=newShard()}
      if(!isPh&&Math.hypot(p.x-player.x,p.y-player.y)<PR+ER*.8){die();break}
    }
    upd();
  }
  for(const p of parts){p.x+=p.vx;p.y+=p.vy;p.vx*=.95;p.vy*=.95;p.l-=.025}
  parts=parts.filter(p=>p.l>0);
  for(const p of pops){p.y-=.002;p.l-=.02}
  pops=pops.filter(p=>p.l>0);
  if(shake>0)shake*=.85;
  if(state==='attract'){player.x=.5+.12*Math.cos(t*.02);player.y=.55+.08*Math.sin(t*.03);player.vx=-.0024*Math.sin(t*.02);player.vy=.0024*Math.cos(t*.03)}
}

function draw(){
  const c=cx,sk=SKINS[save.skin]||SKINS[0];c.setTransform(dpr,0,0,dpr,0,0);c.clearRect(0,0,S,S);
  if(shake>.5)c.translate((Math.random()-.5)*shake,(Math.random()-.5)*shake);
  c.strokeStyle='rgba(127,240,200,.06)';c.lineWidth=1;
  for(let i=1;i<10;i++){const v=i*S/10;c.beginPath();c.moveTo(v,0);c.lineTo(v,S);c.moveTo(0,v);c.lineTo(S,v);c.stroke()}
  if(mode.id==='mirror'&&state==='play'){c.strokeStyle='rgba(245,195,91,.25)';c.setLineDash([6,8]);c.beginPath();c.moveTo(S/2,0);c.lineTo(S/2,S);c.stroke();c.setLineDash([])}
  const L=state==='play'?mode.loop:300,prog=state==='play'?trail.length/L:(t%300)/300;
  c.strokeStyle=sk.c;c.lineWidth=5;c.lineCap='round';
  const len=4*(S-10)*prog,pts=[[S/2,5],[S-5,5],[S-5,S-5],[5,S-5],[5,5],[S/2,5]];let left=len;c.beginPath();c.moveTo(S/2,5);
  for(let i=1;i<pts.length&&left>0;i++){const[a,b]=pts[i-1],[x,y]=pts[i],seg=Math.hypot(x-a,y-b),f=Math.min(1,left/seg);c.lineTo(a+(x-a)*f,b+(y-b)*f);left-=seg}
  c.stroke();
  const fr=state==='play'?frame:t;
  echoes.forEach((e,i)=>{
    const age=fr-e.born;if(age<0)return;const EL=e.path.length,idx=age%EL,p=epos(e,idx);
    const fade=echoes.length>=MAXE&&i===0?.5:1,arming=state==='play'&&age<30;
    c.strokeStyle=`rgba(127,240,200,${.16*fade})`;c.lineWidth=S*ER*1.1;c.lineJoin='round';c.beginPath();
    const k0=Math.max(0,idx-40);for(let k=k0;k<=idx;k++){const q=epos(e,k);k===k0?c.moveTo(q.x*S,q.y*S):c.lineTo(q.x*S,q.y*S)}
    c.stroke();
    c.globalAlpha=(arming?.35+.3*Math.sin(age*.6):1)*fade;
    c.fillStyle='#7ff0c8';c.beginPath();c.arc(p.x*S,p.y*S,ER*S,0,7);c.fill();
    c.fillStyle='#0c2426';c.beginPath();c.arc(p.x*S,p.y*S,ER*S*.45,0,7);c.fill();
    c.globalAlpha=1;
  });
  if(state==='play'&&ghost){const gi=Math.floor(frame/2);if(gi<ghost.length){const[gx,gy]=ghost[gi];c.strokeStyle=sk.c;c.globalAlpha=.6;c.lineWidth=2;c.setLineDash([4,4]);c.beginPath();c.arc(gx*S,gy*S,PR*S,0,7);c.stroke();c.setLineDash([]);c.fillStyle=sk.c;c.font='600 13px Rubik, sans-serif';c.textAlign='center';c.fillText('best',gx*S,gy*S-PR*S-6);c.globalAlpha=1}}
  if(state==='play'&&trail.length>1){c.strokeStyle=sk.c;c.globalAlpha=.35;c.lineWidth=2;c.setLineDash([4,6]);c.beginPath();trail.forEach((q,k)=>k?c.lineTo(q.x*S,q.y*S):c.moveTo(q.x*S,q.y*S));c.stroke();c.setLineDash([]);c.globalAlpha=1}
  const sp=Math.sin(t*.1)*.15+1,sx=shard.x*S,sy=shard.y*S,sr=SR*S*sp;
  c.fillStyle='rgba(255,210,63,.18)';c.beginPath();c.arc(sx,sy,sr*2.2,0,7);c.fill();
  c.fillStyle='#ffd23f';c.beginPath();c.moveTo(sx,sy-sr*1.4);c.lineTo(sx+sr,sy);c.lineTo(sx,sy+sr*1.4);c.lineTo(sx-sr,sy);c.closePath();c.fill();
  c.fillStyle='#fff6c8';c.beginPath();c.moveTo(sx,sy-sr*1.4);c.lineTo(sx+sr*.35,sy);c.lineTo(sx-sr*.35,sy);c.closePath();c.fill();
  if(state!=='over'){
    const ph=state==='play'&&phasing&&phase>.02,px=player.x*S,py=player.y*S,pr=PR*S;
    c.globalAlpha=ph?.45:1;
    c.fillStyle='rgba(0,0,0,.25)';c.beginPath();c.ellipse(px+2,py+pr*.9,pr,pr*.35,0,0,7);c.fill();
    c.fillStyle=sk.c;c.beginPath();c.arc(px,py,pr,0,7);c.fill();
    c.fillStyle=sk.h;c.beginPath();c.arc(px-pr*.35,py-pr*.35,pr*.3,0,7);c.fill();
    const ang=Math.atan2(player.vy,player.vx),m=Math.min(1,Math.hypot(player.vx,player.vy)*200);
    c.fillStyle='#1b0b06';c.beginPath();c.arc(px+Math.cos(ang)*pr*.4*m,py+Math.sin(ang)*pr*.4*m,pr*.22,0,7);c.fill();
    if(ph){c.strokeStyle='#7ff0c8';c.lineWidth=2;c.setLineDash([3,4]);c.beginPath();c.arc(px,py,pr*1.6,t*.1,t*.1+6.28);c.stroke();c.setLineDash([])}
    c.globalAlpha=1;
  }
  for(const p of parts){c.globalAlpha=p.l;c.fillStyle=p.c;c.fillRect(p.x*S-2,p.y*S-2,4,4)}
  c.textAlign='center';c.font=`400 ${Math.max(14,S*.03)}px Bungee, Impact, sans-serif`;
  for(const p of pops){c.globalAlpha=Math.min(1,p.l*1.5);c.fillStyle=p.c;c.fillText(p.txt,p.x*S,p.y*S)}
  c.globalAlpha=1;
}
let paused=false;
function loop(){if(!paused){step();draw()}requestAnimationFrame(loop)}
renderMenu();requestAnimationFrame(loop);
}
