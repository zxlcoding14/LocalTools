/* LocalTools · 图片去水印（选区局部修复，纯 JS / 零 WASM） */
(function(){
'use strict';
const L=window.LT;
const {$,esc,fmtSize,toast,download,dropHTML,bindDrop,outName,canvasToBlob,onLeave,openCompare}=L;
const T=s=>window.LT_I18N?window.LT_I18N.t(s):s;
const clamp=(v,a,b)=>v<a?a:v>b?b:v;

/* ---------- 纯 JS 修复核心 ---------- */

/* 可分离盒式模糊：把二值掩码转为羽化后的 0..255 alpha */
function blurMask(mask,w,h,r){
  if(r<=0){const out=new Uint8Array(w*h);for(let i=0;i<mask.length;i++)out[i]=mask[i]?255:0;return out;}
  const tmp=new Float32Array(w*h),out=new Uint8Array(w*h),win=r*2+1;
  for(let y=0;y<h;y++){
    const row=y*w;let sum=0;
    for(let k=-r;k<=r;k++)sum+=mask[row+clamp(k,0,w-1)]?255:0;
    for(let x=0;x<w;x++){
      tmp[row+x]=sum/win;
      sum+=(mask[row+clamp(x+r+1,0,w-1)]?255:0)-(mask[row+clamp(x-r,0,w-1)]?255:0);
    }
  }
  for(let x=0;x<w;x++){
    let sum=0;
    for(let k=-r;k<=r;k++)sum+=tmp[clamp(k,0,h-1)*w+x];
    for(let y=0;y<h;y++){
      out[y*w+x]=clamp(Math.round(sum/win),0,255);
      sum+=tmp[clamp(y+r+1,0,h-1)*w+x]-tmp[clamp(y-r,0,h-1)*w+x];
    }
  }
  return out;
}

/* 快速扩散：多尺度 Laplace 松弛，适合纯色、渐变与小面积文字水印 */
function inpaintDiffuse(data,w,h,bin){
  const n=w*h,D=new Float32Array(n*4);
  for(let i=0;i<n;i++){const j=i*4;D[j]=data[j];D[j+1]=data[j+1];D[j+2]=data[j+2];D[j+3]=255;}
  function solve(A,W,H,mask,iters){
    for(let it=0;it<iters;it++){
      for(let y=0;y<H;y++)for(let x=0;x<W;x++){
        const i=y*W+x;if(!mask[i])continue;
        let r=0,g=0,b=0,c=0,j;
        if(x>0){j=(i-1)*4;r+=A[j];g+=A[j+1];b+=A[j+2];c++;}
        if(x<W-1){j=(i+1)*4;r+=A[j];g+=A[j+1];b+=A[j+2];c++;}
        if(y>0){j=(i-W)*4;r+=A[j];g+=A[j+1];b+=A[j+2];c++;}
        if(y<H-1){j=(i+W)*4;r+=A[j];g+=A[j+1];b+=A[j+2];c++;}
        if(!c)continue;
        j=i*4;A[j]=r/c;A[j+1]=g/c;A[j+2]=b/c;
      }
    }
  }
  const s=(w>=48&&h>=48)?4:1;
  if(s>1){
    const cw=Math.ceil(w/s),ch=Math.ceil(h/s),CD=new Float32Array(cw*ch*4),CM=new Uint8Array(cw*ch);
    for(let y=0;y<ch;y++)for(let x=0;x<cw;x++){
      let r=0,g=0,b=0,c=0,m=0;
      for(let dy=0;dy<s;dy++)for(let dx=0;dx<s;dx++){
        const sx=Math.min(w-1,x*s+dx),sy=Math.min(h-1,y*s+dy),si=sy*w+sx,sj=si*4;
        r+=D[sj];g+=D[sj+1];b+=D[sj+2];c++;m+=bin[si]?1:0;
      }
      const ci=y*cw+x,cj=ci*4;
      CD[cj]=r/c;CD[cj+1]=g/c;CD[cj+2]=b/c;      CM[ci]=m>0?1:0;
    }
    solve(CD,cw,ch,CM,400);
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      const i=y*w+x;if(!bin[i])continue;
      const cj=(Math.min(ch-1,(y/s)|0)*cw+Math.min(cw-1,(x/s)|0))*4,j=i*4;
      D[j]=CD[cj];D[j+1]=CD[cj+1];D[j+2]=CD[cj+2];
    }
  }
  solve(D,w,h,bin,s>1?120:260);
  const out=new Uint8ClampedArray(data);
  for(let i=0;i<n;i++)if(bin[i]){const j=i*4;out[j]=clamp(Math.round(D[j]),0,255);out[j+1]=clamp(Math.round(D[j+1]),0,255);out[j+2]=clamp(Math.round(D[j+2]),0,255);}
  return out;
}

/* 边界轻度平滑，削弱块拷贝的拼接缝 */
function smoothSeam(out,w,h,bin,iters){
  for(let it=0;it<iters;it++){
    const snap=new Uint8ClampedArray(out);
    for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){
      const i=y*w+x;if(!bin[i])continue;
      if(bin[i-1]&&bin[i+1]&&bin[i-w]&&bin[i+w])continue;
      const j=i*4,nb=[i-1,i+1,i-w,i+w];
      let r=0,g=0,b=0;
      for(let k=0;k<4;k++){const q=nb[k]*4;r+=snap[q];g+=snap[q+1];b+=snap[q+2];}
      out[j]=(snap[j]+r/4)/2;out[j+1]=(snap[j+1]+g/4)/2;out[j+2]=(snap[j+2]+b/4)/2;
    }
  }
}

/* 纹理匹配：从边界向内逐层用最相似已知块补全，适合平铺 / 重复纹理背景 */
function inpaintPatch(data,w,h,bin){
  const n=w*h,out=new Uint8ClampedArray(data),filled=new Uint8Array(n);
  for(let i=0;i<n;i++)filled[i]=bin[i]?0:1;
  const r=clamp(Math.round(Math.min(w,h)*0.025),3,6),ps=r*2+1;
  if(w<ps+4||h<ps+4)return inpaintDiffuse(data,w,h,bin);
  const dist=new Int32Array(n);dist.fill(-1);
  const queue=new Int32Array(n);let qh=0,qt=0;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const i=y*w+x;if(!bin[i])continue;
    if((x>0&&filled[i-1])||(x<w-1&&filled[i+1])||(y>0&&filled[i-w])||(y<h-1&&filled[i+w])){dist[i]=0;queue[qt++]=i;}
  }
  while(qh<qt){
    const i=queue[qh++],x=i%w,y=(i/w)|0,d=dist[i]+1;
    if(x>0&&bin[i-1]&&dist[i-1]<0){dist[i-1]=d;queue[qt++]=i-1;}
    if(x<w-1&&bin[i+1]&&dist[i+1]<0){dist[i+1]=d;queue[qt++]=i+1;}
    if(y>0&&bin[i-w]&&dist[i-w]<0){dist[i-w]=d;queue[qt++]=i-w;}
    if(y<h-1&&bin[i+w]&&dist[i+w]<0){dist[i+w]=d;queue[qt++]=i+w;}
  }
  const order=[];
  for(let i=0;i<n;i++)if(bin[i])order.push(i);
  order.sort((a,b)=>dist[a]-dist[b]);
  const stride=Math.max(1,Math.ceil(Math.sqrt(Math.max(1,(w-ps)*(h-ps))/1400)));
  const cands=[];
  for(let y=r;y<h-r;y+=stride)for(let x=r;x<w-r;x+=stride)cands.push(y*w+x);
  if(!cands.length)return inpaintDiffuse(data,w,h,bin);
  for(let oi=0;oi<order.length;oi++){
    const ti=order[oi];if(filled[ti])continue;
    const tx=ti%w,ty=(ti/w)|0;
    if(tx<r||ty<r||tx>=w-r||ty>=h-r)continue;
    const ctxOff=[];
    for(let dy=-r;dy<=r;dy+=2)for(let dx=-r;dx<=r;dx+=2){
      const pi=(ty+dy)*w+(tx+dx);
      if(filled[pi])ctxOff.push(dy*w+dx);
    }
    if(ctxOff.length<3)continue;
    let best=-1,bestCost=Infinity;
    for(let ci=0;ci<cands.length;ci++){
      const si=cands[ci],sx=si%w,sy=(si/w)|0;
      if(Math.abs(sx-tx)<ps&&Math.abs(sy-ty)<ps)continue;
      let cost=0,ok=true;
      for(let k=0;k<ctxOff.length;k++){
        const off=ctxOff[k],qi=si+off;
        if(!filled[qi]){ok=false;break;}
        const pi=ti+off,a=pi*4,b=qi*4;
        const dr=out[a]-data[b],dg=out[a+1]-data[b+1],db=out[a+2]-data[b+2];
        cost+=dr*dr+dg*dg+db*db;
      }
      if(!ok)continue;
      cost/=ctxOff.length;
      cost+=((sx-tx)*(sx-tx)+(sy-ty)*(sy-ty))*0.015;
      if(cost<bestCost){bestCost=cost;best=si;}
    }
    if(best<0)continue;
    const sx=best%w,sy=(best/w)|0;
    for(let dy=-r;dy<=r;dy++)for(let dx=-r;dx<=r;dx++){
      const pi=(ty+dy)*w+(tx+dx),qi=(sy+dy)*w+(sx+dx);
      if(!bin[pi])continue;
      const a=pi*4,b=qi*4;
      out[a]=data[b];out[a+1]=data[b+1];out[a+2]=data[b+2];filled[pi]=1;
    }
  }
  let remain=false;for(let i=0;i<n;i++)if(bin[i]&&!filled[i]){remain=true;break;}
  if(remain){
    const diff=inpaintDiffuse(out,w,h,bin);
    for(let i=0;i<n;i++)if(bin[i]&&!filled[i]){const j=i*4;out[j]=diff[j];out[j+1]=diff[j+1];out[j+2]=diff[j+2];}
  }
  smoothSeam(out,w,h,bin,2);
  return out;
}

/* ---------- 自动手写笔迹检测（纸面背景估计 + 差分阈值 + 连通域筛选） ---------- */
function filter1D(a,W,H,r,horizontal,takeMax){
  const dst=new Float32Array(a.length),idx=new Int32Array(horizontal?W:H);
  const n=horizontal?W:H,m=horizontal?H:W,stride=horizontal?1:W;
  for(let line=0;line<m;line++){
    const off=horizontal?line*W:line;
    let head=0,tail=0;
    const push=k=>{
      const v=a[off+k*stride];
      if(takeMax){while(head<tail&&a[off+idx[tail-1]*stride]<=v)tail--;}
      else{while(head<tail&&a[off+idx[tail-1]*stride]>=v)tail--;}
      idx[tail++]=k;
    };
    for(let k=0;k<=Math.min(r,n-1);k++)push(k);
    for(let i=0;i<n;i++){
      dst[off+i*stride]=a[off+idx[head]*stride];
      while(head<tail&&idx[head]<i-r)head++;
      if(i+r<n)push(i+r);
    }
  }
  return dst;
}
function paperBackground(gray,W,H,r){
  /* 灰度先膨胀（去暗笔迹）再腐蚀，得到纸面背景估计 */
  const hmax=filter1D(gray,W,H,r,true,true);
  const dmax=filter1D(hmax,W,H,r,false,true);
  const hmin=filter1D(dmax,W,H,r,true,false);
  return filter1D(hmin,W,H,r,false,false);
}
function detectHandwriting(data,W,H,sensitivity,excludeRed){
  const gray=new Float32Array(W*H);
  for(let i=0;i<W*H;i++){
    const j=i*4;
    gray[i]=data[j]*0.299+data[j+1]*0.587+data[j+2]*0.114;
  }
  const r=clamp(Math.round(Math.min(W,H)*0.012),5,14);
  const bg=paperBackground(gray,W,H,r);
  const thr=clamp(90-sensitivity*0.85,10,85);
  const bin=new Uint8Array(W*H);
  for(let i=0;i<W*H;i++){
    if(bg[i]-gray[i]<thr||gray[i]>215)continue;
    if(excludeRed){
      const j=i*4,R=data[j],G=data[j+1],B=data[j+2];
      if(R>90&&R>G*1.25&&R>B*1.25)continue;
    }
    bin[i]=1;
  }
  /* 连通域筛选：剔除噪点、大面积暗块与长边框 */
  const seen=new Uint8Array(W*H),keep=new Uint8Array(W*H),stack=new Int32Array(W*H);
  const minArea=Math.max(2,Math.round(W*H/45000)),maxArea=W*H*0.02;
  for(let s=0;s<W*H;s++){
    if(!bin[s]||seen[s])continue;
    let top=0;stack[top++]=s;seen[s]=1;
    let area=0,x0=W,y0=H,x1=0,y1=0;
    while(top){
      const i=stack[--top],x=i%W,y=(i/W)|0;
      area++;if(x<x0)x0=x;if(x>x1)x1=x;if(y<y0)y0=y;if(y>y1)y1=y;
      for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
        if(!dx&&!dy)continue;
        const nx=x+dx,ny=y+dy;if(nx<0||ny<0||nx>=W||ny>=H)continue;
        const ni=ny*W+nx;if(bin[ni]&&!seen[ni]){seen[ni]=1;stack[top++]=ni;}
      }
    }
    const bw=x1-x0+1,bh=y1-y0+1,density=area/(bw*bh);
    if(area<minArea||area>maxArea)continue;
    if((bw>24||bh>24)&&density>0.55)continue;
    if((x0===0&&x1===W-1&&bh<4)||(y0===0&&y1===H-1&&bw<4))continue;
    for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
      const i=y*W+x;if(bin[i])keep[i]=1;
    }
  }
  /* 轻微膨胀覆盖抗锯齿边缘 */
  const out=new Uint8Array(W*H);
  for(let y=0;y<H;y++)for(let x=0;x<W;x++){
    if(!keep[y*W+x])continue;
    for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
      const nx=x+dx,ny=y+dy;
      if(nx>=0&&ny>=0&&nx<W&&ny<H)out[ny*W+nx]=1;
    }
  }
  return out;
}

L.register('img-inpaint',root=>{
  let file=null,w=0,h=0,mask=null;
  let tool='rect',mode='diffuse',cloneSrc=null,cloneShift=null;
  let undoStack=[],drawing=false,start=null,last=null,strokeUndo=null,rectPrev=null,busy=false;

  root.innerHTML=`
    ${dropHTML(T('拖入一张图片，或点击选择'),T('框选或涂抹水印、日期戳与瑕疵区域，纯本地修复，不上传图片'),'image/*')}
    <div class="panel" id="ctrl" style="display:none;margin-top:18px">
      <h2><span class="n">1</span>${T('标记修复区域')}</h2>
      <div class="btn-row" style="margin-bottom:10px">
        <button type="button" class="btn primary" id="tRect">${T('矩形框选')}</button>
        <button type="button" class="btn" id="tBrush">${T('笔刷涂抹')}</button>
        <button type="button" class="btn" id="tClone">${T('克隆取样')}</button>
      </div>
      <div class="btn-row" style="margin-bottom:10px">
        <button type="button" class="btn" id="autoHand">${T('检测手写笔迹')}</button>
        <span><label class="field" style="display:inline">${T('检测灵敏度')} <span id="hwV" style="color:var(--accent)">35</span></label> <input type="range" id="hwThresh" min="10" max="90" value="35" style="width:110px;vertical-align:middle" data-no-i18n></span>
        <label class="chk"><input type="checkbox" id="hwRed" checked data-no-i18n> ${T('排除红色印章')}</label>
      </div>
      <div class="hint" style="margin-bottom:12px">${T('自动检测适合白纸与空白表单上的深色手写；压在印刷文字或表格线上时，建议再用笔刷微调选区。')}</div>
      <div class="row">
        <div class="field-wrap"><label class="field">${T('笔刷大小')} <span id="brV" style="color:var(--accent)">24</span> px</label><input type="range" id="brush" min="6" max="90" value="24" data-no-i18n></div>
        <div class="field-wrap"><label class="field">${T('边缘羽化')} <span id="ftV" style="color:var(--accent)">3</span> px</label><input type="range" id="feather" min="0" max="12" value="3" data-no-i18n></div>
        <div class="field-wrap"><label class="field">${T('修复方式')}</label><select id="mode">
          <option value="diffuse">${T('快速扩散（适合纯色 / 渐变背景）')}</option>
          <option value="patch">${T('纹理匹配（适合重复纹理背景）')}</option>
        </select></div>
      </div>
      <div class="btn-row" style="margin-top:10px">
        <button type="button" class="btn" id="undo">${T('撤销')}</button>
        <button type="button" class="btn" id="clearMask">${T('清除选区')}</button>
        <button type="button" class="btn" id="resetSrc">${T('重设取样点')}</button>
        <button type="button" class="btn" id="reopen">${T('重新选图')}</button>
      </div>
      <div class="inp-stage"><div class="inp-canvas-wrap"><canvas id="view"></canvas><canvas id="ov"></canvas></div></div>
      <div class="note privacy" style="margin-top:10px" id="hint" data-no-i18n></div>
      <div class="btn-row" style="margin-top:14px">
        <button class="btn primary" id="run">${T('开始修复')}</button>
        <button class="btn" id="dl" disabled>⬇️ ${T('下载修复图片')}</button>
        <button class="btn" id="cmp" disabled>${T('对比原图')}</button>
      </div>
      <div id="res" data-no-i18n></div>
      <div class="meta-disclaimer" style="margin-top:14px">${T('仅处理自有或已授权图片；像素级隐形水印（如 SynthID）不在支持范围内。')}</div>
    </div>`;

  const ctrl=$('#ctrl',root),view=$('#view',root),ov=$('#ov',root),res=$('#res',root),hint=$('#hint',root);
  const vctx=view.getContext('2d',{willReadFrequently:true});
  const octx=ov.getContext('2d');
  const ob=document.createElement('canvas'),obCtx=ob.getContext('2d');
  const brush=$('#brush',root),feather=$('#feather',root),modeSel=$('#mode',root);
  const hintRect='用矩形框选或笔刷涂抹水印区域，可多次叠加选区';
  const hintClone='克隆模式：按住 Alt 点击设置取样点，再拖动涂抹复制背景';
  const hintCloneSet='取样点已设置，现在拖动涂抹即可复制背景';
  let hintSrc=hintRect,hintArgs=null,note=null;

  function setHint(src,args){
    hintSrc=src;hintArgs=args||null;
    hint.textContent=hintArgs?T(src).replace('{n}',String(hintArgs.n)):T(src);
  }
  function renderNote(){
    if(!note){res.innerHTML='';return;}
    if(note.kind==='load'){
      res.innerHTML=`<div class="note privacy">${T('已加载 {w} × {h} px 图片').replace('{w}',String(note.w)).replace('{h}',String(note.h))} · <span data-no-i18n>${esc(note.name)}</span></div>`;
    }else{
      res.innerHTML=`<div class="result"><div class="note privacy">✅ ${T('已修复 {w} × {h} px 区域').replace('{w}',String(note.w)).replace('{h}',String(note.h))} · ${fmtSize(note.size)}</div></div>`;
    }
  }
  const onLangChange=()=>{setHint(hintSrc,hintArgs);renderNote();};
  window.addEventListener('lt-langchange',onLangChange);

  function setTool(next){
    tool=next;
    [['tRect','rect'],['tBrush','brush'],['tClone','clone']].forEach(([id,m])=>$('#'+id,root).classList.toggle('primary',m===tool));
    setHint(tool==='clone'?(cloneSrc?hintCloneSet:hintClone):hintRect);
    syncOverlay();
  }
  $('#tRect',root).onclick=()=>setTool('rect');
  $('#tBrush',root).onclick=()=>setTool('brush');
  $('#tClone',root).onclick=()=>setTool('clone');
  $('#hwThresh',root).oninput=e=>$('#hwV',root).textContent=e.target.value;
  $('#autoHand',root).onclick=()=>{
    if(!file){toast(T('请先选择一张图片'));return;}
    if(busy)return;
    const sens=Number($('#hwThresh',root).value),exRed=$('#hwRed',root).checked;
    const scale=Math.min(1,1400/Math.max(w,h));
    const aw=Math.max(1,Math.round(w*scale)),ah=Math.max(1,Math.round(h*scale));
    const c=document.createElement('canvas');c.width=aw;c.height=ah;
    const cx=c.getContext('2d',{willReadFrequently:true});
    cx.drawImage(view,0,0,aw,ah);
    const detected=detectHandwriting(cx.getImageData(0,0,aw,ah).data,aw,ah,sens,exRed);
    c.width=c.height=0;
    const prevMask=new Uint8Array(mask);
    let count=0;
    if(scale>=1){
      for(let i=0;i<detected.length;i++)if(detected[i]){mask[i]=1;count++;}
    }else{
      for(let y=0;y<ah;y++)for(let x=0;x<aw;x++){
        if(!detected[y*aw+x])continue;
        const x0=Math.max(0,Math.floor(x/scale)),y0=Math.max(0,Math.floor(y/scale));
        const x1=Math.min(w-1,Math.ceil((x+1)/scale)),y1=Math.min(h-1,Math.ceil((y+1)/scale));
        for(let yy=y0;yy<=y1;yy++)for(let xx=x0;xx<=x1;xx++)if(!mask[yy*w+xx]){mask[yy*w+xx]=1;count++;}
      }
    }
    if(!count){toast(T('未检测到手写笔迹，请调高灵敏度或改用笔刷涂抹'));return;}
    pushUndo({type:'mask',mask:prevMask});
    if(Number(feather.value)>1){feather.value='1';$('#ftV',root).textContent='1';}
    rebuildBaseOverlay();syncOverlay();
    setHint('已检测到 {n} px 手写笔迹，可继续框选或涂抹补充',{n:count});
  };
  brush.oninput=e=>$('#brV',root).textContent=e.target.value;
  feather.oninput=e=>$('#ftV',root).textContent=e.target.value;
  modeSel.onchange=()=>{mode=modeSel.value;};
  $('#resetSrc',root).onclick=()=>{cloneSrc=null;setHint(hintClone);syncOverlay();};
  $('#reopen',root).onclick=()=>$('#file',root).click();

  function pos(e){
    const r=ov.getBoundingClientRect();
    return {x:clamp(Math.round((e.clientX-r.left)*w/r.width),0,w-1),y:clamp(Math.round((e.clientY-r.top)*h/r.height),0,h-1)};
  }
  function rebuildBaseOverlay(){
    obCtx.clearRect(0,0,w,h);
    if(!mask)return;
    const img=obCtx.createImageData(w,h),d=img.data;
    for(let i=0;i<mask.length;i++)if(mask[i]){const j=i*4;d[j]=239;d[j+1]=68;d[j+2]=68;d[j+3]=115;}
    obCtx.putImageData(img,0,0);
  }
  function drawCross(ctx,p){
    const r=clamp(Math.round(Number(brush.value)/2),3,45);
    ctx.save();ctx.strokeStyle='#22d3ee';ctx.lineWidth=Math.max(1.5,w/600);
    ctx.beginPath();ctx.arc(p.x,p.y,r,0,Math.PI*2);ctx.stroke();
    ctx.beginPath();ctx.moveTo(p.x-r-6,p.y);ctx.lineTo(p.x+r+6,p.y);
    ctx.moveTo(p.x,p.y-r-6);ctx.lineTo(p.x,p.y+r+6);ctx.stroke();ctx.restore();
  }
  function syncOverlay(extra){
    octx.clearRect(0,0,w,h);
    octx.drawImage(ob,0,0);
    if(cloneSrc)drawCross(octx,cloneSrc);
    if(extra)extra(octx);
  }
  function drawRectPrev(ctx){
    if(!rectPrev)return;
    const x=Math.min(rectPrev.x0,rectPrev.x1),y=Math.min(rectPrev.y0,rectPrev.y1);
    const rw=Math.abs(rectPrev.x1-rectPrev.x0),rh=Math.abs(rectPrev.y1-rectPrev.y0);
    ctx.save();ctx.strokeStyle='#ef4444';ctx.lineWidth=Math.max(1.5,w/600);
    ctx.setLineDash([6,4]);ctx.strokeRect(x,y,rw,rh);ctx.restore();
  }
  function pushUndo(entry){undoStack.push(entry);if(undoStack.length>6)undoStack.shift();}
  function dabMask(cx,cy){
    const rad=Math.max(2,Number(brush.value)/2),x0=Math.max(0,Math.floor(cx-rad)),y0=Math.max(0,Math.floor(cy-rad));
    const x1=Math.min(w-1,Math.ceil(cx+rad)),y1=Math.min(h-1,Math.ceil(cy+rad)),r2=rad*rad;
    for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++)if((x-cx)*(x-cx)+(y-cy)*(y-cy)<=r2)mask[y*w+x]=1;
    obCtx.fillStyle='rgba(239,68,68,.45)';
    obCtx.beginPath();obCtx.arc(cx,cy,rad,0,Math.PI*2);obCtx.fill();
  }
  function strokeMask(a,b){
    const dist=Math.hypot(b.x-a.x,b.y-a.y),step=Math.max(2,Number(brush.value)*0.22);
    const cnt=Math.max(1,Math.ceil(dist/step));
    for(let i=1;i<=cnt;i++)dabMask(Math.round(a.x+(b.x-a.x)*i/cnt),Math.round(a.y+(b.y-a.y)*i/cnt));
  }
  function fillMaskRect(x,y,rw,rh){
    for(let j=y;j<y+rh;j++)for(let i=x;i<x+rw;i++)mask[j*w+i]=1;
    obCtx.fillStyle='rgba(239,68,68,.45)';obCtx.fillRect(x,y,rw,rh);
  }
  function cloneDab(cx,cy){
    const rad=Math.max(2,Number(brush.value)/2),soft=Math.max(2,rad*0.35);
    const x0=Math.max(0,Math.floor(cx-rad)),y0=Math.max(0,Math.floor(cy-rad));
    const x1=Math.min(w-1,Math.ceil(cx+rad)),y1=Math.min(h-1,Math.ceil(cy+rad));
    const ww=x1-x0+1,hh=y1-y0+1,sx0=x0+cloneShift.x,sy0=y0+cloneShift.y;
    if(sx0<0||sy0<0||sx0+ww>w||sy0+hh>h)return;
    const dst=vctx.getImageData(x0,y0,ww,hh),src=vctx.getImageData(sx0,sy0,ww,hh);
    const d=dst.data,s=src.data,r2=rad*rad;
    for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
      const dd=(x-cx)*(x-cx)+(y-cy)*(y-cy);if(dd>r2)continue;
      const a=clamp((rad-Math.sqrt(dd))/soft,0,1),j=((y-y0)*ww+(x-x0))*4;
      d[j]=d[j]*(1-a)+s[j]*a;d[j+1]=d[j+1]*(1-a)+s[j+1]*a;d[j+2]=d[j+2]*(1-a)+s[j+2]*a;
    }
    vctx.putImageData(dst,x0,y0);
  }
  function cloneStroke(a,b){
    const dist=Math.hypot(b.x-a.x,b.y-a.y),step=Math.max(2,Number(brush.value)*0.22);
    const cnt=Math.max(1,Math.ceil(dist/step));
    for(let i=1;i<=cnt;i++)cloneDab(Math.round(a.x+(b.x-a.x)*i/cnt),Math.round(a.y+(b.y-a.y)*i/cnt));
  }

  ov.addEventListener('pointerdown',e=>{
    if(busy||!file)return;
    e.preventDefault();ov.setPointerCapture(e.pointerId);
    const p=pos(e);drawing=true;start=p;last=p;
    if(tool==='clone'){
      if(!cloneSrc||e.altKey){
        cloneSrc=p;setHint(hintCloneSet);syncOverlay();return;
      }
      cloneShift={x:cloneSrc.x-p.x,y:cloneSrc.y-p.y};
      strokeUndo=(w*h<=4000000)?{type:'pixels',data:vctx.getImageData(0,0,w,h)}:null;
      cloneDab(p.x,p.y);
      return;
    }
    strokeUndo={type:'mask',mask:new Uint8Array(mask)};
    if(tool==='rect'){rectPrev={x0:p.x,y0:p.y,x1:p.x,y1:p.y};syncOverlay(drawRectPrev);}
    else{dabMask(p.x,p.y);syncOverlay();}
  });
  ov.addEventListener('pointermove',e=>{
    if(!drawing||busy)return;
    const p=pos(e);
    if(tool==='rect'){rectPrev.x1=p.x;rectPrev.y1=p.y;syncOverlay(drawRectPrev);}
    else if(tool==='brush'){strokeMask(last,p);last=p;syncOverlay();}
    else if(tool==='clone'){cloneStroke(last,p);last=p;}
  });
  function endStroke(e){
    if(!drawing)return;
    drawing=false;
    try{ if(e&&e.pointerId!==undefined)ov.releasePointerCapture(e.pointerId); }catch(_){}
    if(tool==='rect'&&rectPrev){
      const x=Math.min(rectPrev.x0,rectPrev.x1),y=Math.min(rectPrev.y0,rectPrev.y1);
      const rw=Math.abs(rectPrev.x1-rectPrev.x0),rh=Math.abs(rectPrev.y1-rectPrev.y0);
      if(rw>1&&rh>1)fillMaskRect(x,y,rw,rh);
      rectPrev=null;syncOverlay();
    }
    if(strokeUndo)pushUndo(strokeUndo);
    strokeUndo=null;cloneShift=null;
  }
  ov.addEventListener('pointerup',endStroke);
  ov.addEventListener('pointercancel',endStroke);

  $('#dl',root).onclick=async()=>{
    if(!file)return;
    const blob=await canvasToBlob(view,'image/png');
    download(blob,outName(file.name.replace(/\.[^.]+$/,'')+'.png','img-inpaint'));
  };
  $('#cmp',root).onclick=async()=>{
    if(!file)return;
    const blob=await canvasToBlob(view,'image/png');
    openCompare({before:file,after:blob,title:outName(file.name,'img-inpaint'),beforeLabel:fmtSize(file.size),afterLabel:fmtSize(blob.size)});
  };
  const enableExport=on=>{$('#dl',root).disabled=!on;$('#cmp',root).disabled=!on;};

  $('#undo',root).onclick=()=>{
    const u=undoStack.pop();if(!u)return;
    if(u.type==='mask'){mask=u.mask;rebuildBaseOverlay();syncOverlay();}
    else vctx.putImageData(u.data,0,0);
  };
  $('#clearMask',root).onclick=()=>{if(!mask)return;mask.fill(0);obCtx.clearRect(0,0,w,h);syncOverlay();};

  bindDrop($('#drop',root),$('#file',root),async fs=>{
    const f=fs.find(x=>x.type.startsWith('image/'))||fs[0];if(!f)return;
    try{
      const im=await L.loadImageFile(f);
      file=f;w=im.naturalWidth;h=im.naturalHeight;
      view.width=ov.width=ob.width=w;view.height=ov.height=ob.height=h;
      vctx.drawImage(im,0,0);
      mask=new Uint8Array(w*h);cloneSrc=null;undoStack=[];
      obCtx.clearRect(0,0,w,h);syncOverlay();
      ctrl.style.display='block';enableExport(true);
      setHint(tool==='clone'?hintClone:hintRect);
      note={kind:'load',w,h,name:f.name};renderNote();
    }catch(e){toast(T('修复失败：')+(e.message||''));}
  });

  $('#run',root).onclick=async()=>{
    if(!file){toast(T('请先选择一张图片'));return;}
    if(busy)return;
    let count=0,xMin=w,yMin=h,xMax=-1,yMax=-1;
    for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(mask[y*w+x]){
      count++;if(x<xMin)xMin=x;if(x>xMax)xMax=x;if(y<yMin)yMin=y;if(y>yMax)yMax=y;
    }
    if(!count){toast(T('请先用矩形或笔刷标记要修复的区域'));return;}
    if(count>w*h*0.25){toast(T('选区过大，请分多次小范围修复'));return;}
    busy=true;res.innerHTML=`<div class="note">${T('正在修复…')}</div>`;
    await new Promise(r=>setTimeout(r,30));
    try{
      const alpha=blurMask(mask,w,h,Number(feather.value));
      const pad=clamp(Math.round(Math.max(w,h)*0.03),16,96);
      const bx0=Math.max(0,xMin-pad),by0=Math.max(0,yMin-pad);
      const bx1=Math.min(w,xMax+1+pad),by1=Math.min(h,yMax+1+pad);
      const ww=bx1-bx0,hh=by1-by0,srcImg=vctx.getImageData(bx0,by0,ww,hh);
      const bin=new Uint8Array(ww*hh),alphaWin=new Uint8Array(ww*hh);
      for(let y=0;y<hh;y++)for(let x=0;x<ww;x++){
        const gi=(by0+y)*w+(bx0+x),li=y*ww+x;
        bin[li]=mask[gi];alphaWin[li]=alpha[gi];
      }
      const repaired=mode==='patch'?inpaintPatch(srcImg.data,ww,hh,bin):inpaintDiffuse(srcImg.data,ww,hh,bin);
      const d=srcImg.data;
      for(let i=0;i<ww*hh;i++){
        const a=alphaWin[i]/255;if(!a)continue;
        const j=i*4;
        d[j]=d[j]*(1-a)+repaired[j]*a;
        d[j+1]=d[j+1]*(1-a)+repaired[j+1]*a;
        d[j+2]=d[j+2]*(1-a)+repaired[j+2]*a;
      }
      vctx.putImageData(srcImg,bx0,by0);
      mask.fill(0);obCtx.clearRect(0,0,w,h);syncOverlay();pushUndo({type:'pixels',data:vctx.getImageData(0,0,w,h)});
      const blob=await canvasToBlob(view,'image/png');
      enableExport(true);
      note={kind:'done',w:xMax-xMin+1,h:yMax-yMin+1,size:blob.size};renderNote();
    }catch(e){res.innerHTML=`<div class="note" style="color:var(--danger)">${esc(T('修复失败：')+(e.message||''))}</div>`;}
    finally{busy=false;}
  };

  onLeave(()=>{
    window.removeEventListener('lt-langchange',onLangChange);
    view.width=view.height=ov.width=ov.height=ob.width=ob.height=0;mask=null;file=null;undoStack=[];note=null;
  });
});

/* 供一键去手写工具复用，保持同一套纯 JS 检测与修复核心 */
window.LT_INPAINT_CORE={blurMask,inpaintDiffuse,inpaintPatch,detectHandwriting};
})();
