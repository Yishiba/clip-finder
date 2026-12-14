'use strict';
const $=id=>document.getElementById(id),view=$('view');
let items,names,vectors,pixels,top3,url,ticket=0,pending;
function still(i,slot=0,badge=''){
 const n=items[i].count;
 return '<span class="still"><img alt="" src="thumb/'+i+'.webp" style="height:'+n*100+'%;top:-'+slot*100+'%">'+(badge?'<i>'+badge+'</i>':'')+'</span>';
}
function esc(v){return v.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')}
function title(i){return esc(items[i].title)}
function link(i){return 'https://www.bilibili.com/video/'+items[i].bv+'/'}
async function get(path,bin=false){
 const r=await fetch(path);
 if(!r.ok)throw Error('资源未加载');
 return bin?r.arrayBuffer():r.json();
}
function load(){
 if(!pending)pending=Promise.all([get('catalog.json'),get('names.json'),get('vectors.bin',true)]).then(([list,map,buf])=>{
  items=list;names=map;vectors=new Float32Array(buf);
  if(vectors.length!==items.reduce((sum,i)=>sum+i.count,0)*256)throw Error('图库不完整');
  $('stack').innerHTML=[1,380,24].map(i=>still(i)).join('');
  $('examples').innerHTML=[1,11,24].map((i,j)=>'<button data-sample="'+i+'">'+still(i)+'<span class="title">'+title(i)+'</span></button>').join('');
 }).catch(e=>{pending=null;throw e});
 return pending;
}
// Match the reference histogram, including uneven np.array_split partitions.
function part(n,len,k){
 const s=Math.floor(len/k),r=len%k;
 return n<(s+1)*r?Math.floor(n/(s+1)):r+Math.floor((n-r*(s+1))/s);
}
function feature({width:w,height:h,data:d},layout){
 const value=(x,y)=>{let i=4*(y*w+x);return (d[i]+d[i+1]+d[i+2])/3};
 if(layout==='auto'){
  let dark=0;
  for(let j=1;j<=12;j++)if(value(Math.floor(.1*w),Math.floor(j*.019*h))<14&&value(Math.floor(.9*w),Math.floor(j*.019*h))<14)dark++;
  layout=h/w<1.91?'frame':dark>=10&&value(Math.floor(w*.04),Math.floor(h*.5))>180?'comment':'wx';
 }
 const rect={wx:[0,.08,1,.72],comment:[.29,.025,.71,.245],dy:[0,.095,1,.77]}[layout];
 let x0=0,y0=0,x1=w,y1=h;
 if(rect){
  [x0,y0,x1,y1]=rect.map((f,j)=>Math.floor(f*(j%2?h:w)));
 }else{
  const empty=(k,col)=>{let sum=0,len=col?h:w;for(let j=0;j<len;j++)sum+=col?value(k,j):value(j,k);return sum<=8*len};
  while(x0<x1&&empty(x0,true))x0++;while(x1>x0&&empty(x1-1,true))x1--;
  while(y0<y1&&empty(y0,false))y0++;while(y1>y0&&empty(y1-1,false))y1--;
 }
 if(x1-x0<12||y1-y0<12)throw Error('画面太小或太暗，请换一张清晰截图');
 const dx=Math.max(1,Math.floor((x1-x0)/160)),dy=Math.max(1,Math.floor((y1-y0)/200));
 const W=Math.ceil((x1-x0)/dx),H=Math.ceil((y1-y0)/dy),v=new Float64Array(256);
 for(let j=0;j<H;j++)for(let i=0;i<W;i++){
  let p=4*((y0+j*dy)*w+x0+i*dx),r=d[p],g=d[p+1],b=d[p+2];
  let bin=Math.max(r,g,b)-Math.min(r,g,b)>38?6+Math.floor(10*((Math.atan2(1.732*(g-b),2*r-g-b)/(2*Math.PI)+1.05)%1)):Math.floor((r+g+b)/128);
  v[bin]++;v[16*(1+part(i,W,2))+bin]++;v[16*(3+2*part(j,H,2)+part(i,W,2))+bin]++;v[16*(7+3*part(j,H,3)+part(i,W,3))+bin]++;
 }
 return v.map(n=>Math.sqrt(n/(W*H))/2);
}
function rank(v){
 let offset=0;
 return items.map((item,i)=>{
  let best={i,score:-1};
  for(let slot=0;slot<item.count;slot++){
   let score=0;for(let k=0;k<256;k++)score+=v[k]*vectors[offset++];
   if(score>best.score)best={i,score,slot};
  }
  return best;
 }).sort((a,b)=>b.score-a.score).slice(0,3);
}
// Count only completed selections on the public trial. No file or match data.
const publicTrial=location.origin==='https://yishiba.github.io'&&location.pathname.startsWith('/clip-finder/');
let sessionVisitor,tracking=null,enabled=true;
function randomId(){
 return Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('');
}
function visitor(){
 if(!sessionVisitor)sessionVisitor=randomId();
 try{
  const saved=localStorage.getItem('clip.visitor');
  if(saved&&/^[a-f0-9]{32}$/.test(saved))sessionVisitor=saved;
  else localStorage.setItem('clip.visitor',sessionVisitor);
 }catch{}
 return sessionVisitor;
}
function record(mode,answer='pending'){
 if(!tracking||!enabled)return;
 if(!tracking.first)tracking.first=mode;
 if(tracking.mode===mode&&tracking.answer===answer)return;
 Object.assign(tracking,{mode,answer,seq:tracking.seq+1});
 const payload=JSON.stringify(tracking);
 const send=()=>fetch('https://clip-finder-events.pages.dev/visit',{
  method:'POST',credentials:'omit',referrerPolicy:'no-referrer',keepalive:true,body:payload
 }).then(r=>{if(!r.ok)throw Error()});
 send().catch(()=>setTimeout(()=>{if(enabled)send().catch(()=>{})},2000));
}
if(publicTrial){
 try{enabled=localStorage.getItem('clip.optout')!=='1'}catch{}
 $('privacy').hidden=false;
 $('stats').checked=enabled;
 $('stats').onchange=e=>{
  enabled=e.target.checked;
  try{
   localStorage.setItem('clip.optout',enabled?'0':'1');
   if(!enabled)localStorage.removeItem('clip.visitor');
  }catch{}
  if(!enabled){tracking=null;sessionVisitor=null}
 };
}
function feedback(mode){
 record(mode);
 const box=document.createElement('section');
 box.className='feedback';
 box.innerHTML='<strong>这次查对了吗？</strong><div><button data-vote="yes">查对了</button><button data-vote="no">没找到</button></div><small aria-live="polite"></small>';
 $('again').before(box);
 box.onclick=e=>{
  const choice=e.target.dataset.vote;
  if(!choice)return;
  record(mode,choice);
  for(const b of box.querySelectorAll('button'))b.setAttribute('aria-pressed',String(b.dataset.vote===choice));
  box.querySelector('small').textContent=choice==='yes'?'谢谢反馈！':'可以重新选视频，或换一张截图。';
 };
}
function candidates(){
 record('list');
 view.innerHTML='<h1>你看到的是哪一条？</h1><p>点一下相同的画面，查看演员和相关作品。</p><div class="options">'+top3.map(({i,slot},j)=>'<button data-pick="'+j+'">'+still(i,slot,j+1)+title(i)+'</button>').join('')+'</div><button class="primary wide" id="none">都不是，换张截图</button><p class="hint">如果画面没截全，可以在上方调整画面范围重新匹配。</p>';
 $('none').onclick=()=>{record('list','no');choose()};
}
function result({i,slot},manual){
 let a=items[i],multi=!a.name||/[;/]/.test(a.name);
 const display=a.name==='Unpai'?'UNPAI':a.name.replaceAll(';','、')||'谷梓、有冈';
 let related=items.map((x,n)=>n).filter(n=>n!==i&&items[n].group===a.group);
 view.innerHTML='<div class="panel"><div class="result">'+still(i,slot)+'<div><div class="chip">'+(manual?'已确认视频':'自动匹配')+'</div><h1>'+esc(display)+'</h1><div lang="ja">'+esc(names[a.name]||'日文署名待核实')+'</div></div></div>'+
 '<p class="source">'+(multi?'合集有多个署名，无法确定画面中的女主。':'合集署名 · 東京宅急变')+'</p><a class="primary" target="_blank" rel="noopener" href="'+link(i)+'">看 B 站原视频 ↗</a><p class="center hint">'+title(i)+'</p></div><button class="link wide" id="again">重新选视频 · 查看三个候选</button><h2>'+(multi?'同一合集':'相关作品')+' <small>'+related.length+' 条</small></h2><div id="more"></div>';
 $('again').onclick=candidates;
 feedback(manual?'pick':'auto');
 if(!related.length)$('more').textContent='图库中暂时没有其他同合集视频。';
 function append(){
  $('next')?.remove();
  $('more').insertAdjacentHTML('beforeend',related.splice(0,5).map(n=>'<a class="more" target="_blank" rel="noopener" href="'+link(n)+'">'+still(n)+'<b>'+title(n)+'</b>↗</a>').join(''));
  if(related.length){$('more').insertAdjacentHTML('beforeend','<button class="link wide" id="next">更多作品 ↓</button>');$('next').onclick=append}
 }
 append();
}
function rerank(){
 if(!pixels)return;
 view.innerHTML='';
 try{
  top3=rank(feature(pixels,$('mode').value));$('status').textContent='';
  const [a,b]=top3;
  if(a.score>=.90&&a.score-b.score>=.05&&items[a.i].name&&!/[;/]/.test(items[a.i].name))result(a,false);
  else candidates();
 }catch(e){$('status').textContent=e.message}
}
function reset(){
 tracking=null;ticket++;pixels=null;top3=null;view.innerHTML='';$('status').textContent='';
 $('bar').hidden=$('change').hidden=true;$('edition').hidden=$('start').hidden=false;
 $('mine').removeAttribute('src');if(url)URL.revokeObjectURL(url);url=null;
 window.scrollTo(0,0);
}
async function search(input){
 reset();const current=ticket;
 $('status').textContent='正在比对 389 条视频…';
 try{
  if(input.size>25*1024*1024)throw Error('请选小于 25 MB 的截图');
  let img=new Image();img.src=typeof input==='string'?input:(url=URL.createObjectURL(input));
  await Promise.all([img.decode(),load()]);
  if(ticket!==current)return;
  const canvas=document.createElement('canvas'),ratio=Math.min(1,3600/Math.max(img.width,img.height),Math.sqrt(9000000/(img.width*img.height)));
  canvas.width=Math.round(img.width*ratio);canvas.height=Math.round(img.height*ratio);
  const ctx=canvas.getContext('2d');ctx.drawImage(img,0,0,canvas.width,canvas.height);
  pixels=ctx.getImageData(0,0,canvas.width,canvas.height);
  $('start').hidden=$('edition').hidden=true;$('bar').hidden=$('change').hidden=false;
  if(publicTrial&&enabled&&typeof input!=='string')tracking={q:randomId(),v:visitor(),seq:0};
  $('mine').src=img.src;$('mode').value='auto';rerank();
 }catch(e){if(ticket===current)$('status').textContent=e.message.startsWith('请选')?e.message:'无法读取图片或图库，请检查网络后重新选一张截图。'}
}
function choose(){$('file').click()}
$('home').onclick=reset;$('upload').onclick=$('change').onclick=choose;
$('file').onchange=e=>{const f=e.target.files[0];e.target.value='';if(f)search(f)};
$('mode').onchange=rerank;
$('examples').onclick=e=>{let b=e.target.closest('[data-sample]');if(b)search('sample'+b.dataset.sample+'.png')};
view.onclick=e=>{let b=e.target.closest('[data-pick]');if(b)result(top3[+b.dataset.pick],true)};
load().catch(()=>{$('status').textContent='图库暂时无法加载，请检查网络后重试。'});
