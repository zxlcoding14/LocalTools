/* LocalTools · PNG 转 SVG（纯 JS 矢量追踪 / 零 WASM） */
(function(){
'use strict';
const L=window.LT;
const {$,esc,fmtSize,toast,download,dropHTML,bindDrop,outName,onLeave}=L;
const T=s=>window.LT_I18N?window.LT_I18N.t(s):s;
const clamp=(v,a,b)=>v<a?a:v>b?b:v;
const fmt=v=>String(Math.round(v*10)/10);

/* ---------- 二值轮廓提取：像素边缘链追踪 ---------- */
function traceLoops(m,w,h){
  const W=w+1,edges=new Map();
  const add=(x0,y0,x1,y1)=>{
    const k=y0*W+x0;let a=edges.get(k);
    if(!a){a=[];edges.set(k,a);}
    a.push(y1*W+x1);
  };
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    if(!m[y*w+x])continue;
    if(y===0||!m[(y-1)*w+x])add(x,y,x+1,y);
    if(x===w-1||!m[y*w+x+1])add(x+1,y,x+1,y+1);
    if(y===h-1||!m[(y+1)*w+x])add(x+1,y+1,x,y+1);
    if(x===0||!m[y*w+x-1])add(x,y+1,x,y);
  }
  const loops=[];
  for(const [start,list] of edges){
    while(list.length){
      const first=list.pop(),pts=[[start%W,(start/W)|0],[first%W,(first/W)|0]];
      let prev=start,cur=first,guard=0;
      while(cur!==start&&guard++<W*h*4){
        const arr=edges.get(cur);
        if(!arr||!arr.length)break;
        let pick=0;
        if(arr.length>1){
          const px=prev%W,py=(prev/W)|0,cx=cur%W,cy=(cur/W)|0;
          const dx=cx-px,dy=cy-py;
          let best=-Infinity;
          for(let i=0;i<arr.length;i++){
            const nx=arr[i]%W,ny=(arr[i]/W)|0,ox=nx-cx,oy=ny-cy;
            /* 屏幕坐标系下取最右转，保证轮廓贴合同一连通前景 */
            const score=(dx*oy-dy*ox)*1000+(dx*ox+dy*oy);
            if(score>best){best=score;pick=i;}
          }
        }
        const next=arr.splice(pick,1)[0];
        pts.push([next%W,(next/W)|0]);
        prev=cur;cur=next;
      }
      if(cur===start&&pts.length>3){
        pts.pop();
        let area=0;
        for(let i=0;i<pts.length;i++){
          const a=pts[i],b=pts[(i+1)%pts.length];
          area+=a[0]*b[1]-b[0]*a[1];
        }
        if(Math.abs(area)>=0.5)loops.push(pts);
      }
    }
  }
  return loops;
}

/* ---------- Ramer-Douglas-Peucker 折线简化 ---------- */
function rdp(pts,eps){
  if(pts.length<=2)return pts;
  const a=pts[0],b=pts[pts.length-1],dx=b[0]-a[0],dy=b[1]-a[1],len=Math.hypot(dx,dy);
  let maxD=-1,idx=0;
  for(let i=1;i<pts.length-1;i++){
    const d=len>1e-6?Math.abs(dy*pts[i][0]-dx*pts[i][1]+b[0]*a[1]-b[1]*a[0])/len
                    :Math.hypot(pts[i][0]-a[0],pts[i][1]-a[1]);
    if(d>maxD){maxD=d;idx=i;}
  }
  if(maxD>eps){
    const l=rdp(pts.slice(0,idx+1),eps),r=rdp(pts.slice(idx),eps);
    return l.slice(0,-1).concat(r);
  }
  return [a,b];
}
function simplifyClosed(pts,eps){
  if(eps<=0||pts.length<=4)return pts;
  const mid=pts.length>>1;
  const a=rdp(pts.slice(0,mid+1),eps),b=rdp(pts.slice(mid).concat([pts[0]]),eps);
  return a.slice(0,-1).concat(b.slice(0,-1));
}
function pathOf(pts,smooth){
  const n=pts.length;if(n<3)return '';
  if(!smooth){
    return 'M'+fmt(pts[0][0])+' '+fmt(pts[0][1])+
      pts.slice(1).map(p=>'L'+fmt(p[0])+' '+fmt(p[1])).join('')+'Z';
  }
  const mid=(a,b)=>[(a[0]+b[0])/2,(a[1]+b[1])/2];
  const m0=mid(pts[n-1],pts[0]);
  let d='M'+fmt(m0[0])+' '+fmt(m0[1]);
  for(let i=0;i<n;i++){
    const cur=pts[i],m=mid(cur,pts[(i+1)%n]);
    d+='Q'+fmt(cur[0])+' '+fmt(cur[1])+' '+fmt(m[0])+' '+fmt(m[1]);
  }
  return d+'Z';
}
const rgbHex=c=>'#'+c.map(v=>clamp(v,0,255).toString(16).padStart(2,'0')).join('');

/* ---------- Median Cut 量化（对已采样去重颜色） ---------- */
function medianCut(cols,maxColors){
  if(cols.length<=maxColors)return cols.slice();
  const step=Math.max(1,Math.floor(cols.length/16000)),sampled=[];
  for(let i=0;i<cols.length;i+=step)sampled.push(cols[i]);
  let boxes=[sampled];
  while(boxes.length<maxColors){
    let bi=-1,best=0,chan=0;
    for(let i=0;i<boxes.length;i++){
      const p=boxes[i];if(p.length<2)continue;
      let mn=[255,255,255],mx=[0,0,0];
      for(let k=0;k<p.length;k++)for(let c=0;c<3;c++){
        if(p[k][c]<mn[c])mn[c]=p[k][c];
        if(p[k][c]>mx[c])mx[c]=p[k][c];
      }
      const rg=mx[0]-mn[0],gg=mx[1]-mn[1],bg=mx[2]-mn[2];
      const score=Math.max(rg,gg,bg)*Math.sqrt(p.length);
      if(score>best){best=score;bi=i;chan=rg>=gg&&rg>=bg?0:(gg>=bg?1:2);}
    }
    if(bi<0)break;
    const p=boxes[bi].slice().sort((a,b)=>a[chan]-b[chan]),mid=p.length>>1;
    boxes.splice(bi,1,p.slice(0,mid),p.slice(mid));
  }
  return boxes.map(p=>{
    let r=0,g=0,b=0;
    for(let i=0;i<p.length;i++){r+=p[i][0];g+=p[i][1];b+=p[i][2];}
    const n=p.length||1;
    return [Math.round(r/n),Math.round(g/n),Math.round(b/n)];
  });
}
function detectBg(data,w,h){
  const pts=[[0,0],[w-1,0],[0,h-1],[w-1,h-1]];
  let r=0,g=0,b=0;
  for(const [x,y] of pts){const i=(y*w+x)*4;r+=data[i];g+=data[i+1];b+=data[i+2];}
  return [r/4,g/4,b/4];
}

L.register('img-png-svg',root=>{
  let file=null,files=[],lastSVG=null,previewURL=null,pathCount=0,info=null;
  let opts={mode:'trace',colors:8,simplify:1.0,maxSide:512,smooth:true,removeBg:false,bgTol:24,bwThresh:160};
  const hintKeys={
    trace:'位图转矢量是轮廓近似；适合 Logo、图标、线稿、印章与少色图，复杂照片请选择保真内嵌',
    bw:'按亮度阈值提取深色轮廓，适合黑白线稿、手写签名与印章',
    embed:'将原图以内嵌方式放入 SVG 容器，100% 保真但仍是位图，放大不会变清晰'
  };
  let hintSrc=hintKeys.trace;

  root.innerHTML=`
    ${dropHTML(T('拖入一张或多张图片，或点击选择'),T('将 PNG / JPG 一键批量转为可缩放的 SVG 矢量路径，纯本地处理'),'image/*,.png,.jpg,.jpeg,.webp')}
    <div class="panel" id="ctrl" style="display:none;margin-top:18px">
      <h2><span class="n">1</span>${T('一键转换')}</h2>
      <div id="res" data-no-i18n></div>
      <details class="meta-details" id="adv" style="margin-top:12px">
        <summary>${T('高级设置（调整参数后自动重新转换）')}</summary>
        <div class="row" style="margin-top:10px">
        <div class="field-wrap"><label class="field">${T('转换模式')}</label><select id="mode">
          <option value="trace">${T('彩色矢量追踪')}</option>
          <option value="bw">${T('黑白线稿二值化')}</option>
          <option value="embed">${T('保真内嵌（照片兜底）')}</option>
        </select></div>
        <div class="field-wrap" id="colorsWrap"><label class="field">${T('颜色数量')} <span id="colorsV" style="color:var(--accent)">8</span></label><input type="range" id="colors" min="2" max="16" value="8" data-no-i18n></div>
        <div class="field-wrap" id="threshWrap" style="display:none"><label class="field">${T('黑白阈值')} <span id="threshV" style="color:var(--accent)">160</span></label><input type="range" id="thresh" min="40" max="230" value="160" data-no-i18n></div>
        <div class="field-wrap" id="simpWrap"><label class="field">${T('路径简化')} <span id="simpV" style="color:var(--accent)">1.0</span> px</label><input type="range" id="simp" min="0" max="30" value="10" data-no-i18n></div>
        <div class="field-wrap" id="sideWrap"><label class="field">${T('最大边长')}</label><select id="side">
          <option value="256">256 px</option><option value="512" selected>512 px</option>
          <option value="800">800 px</option><option value="1200">1200 px</option>
        </select></div>
        </div>
        <div class="btn-row" style="margin-top:8px" id="optRow">
        <label class="chk"><input type="checkbox" id="smooth" checked data-no-i18n> ${T('平滑曲线')}</label>
        <label class="chk"><input type="checkbox" id="rmBg" data-no-i18n> ${T('去除纯色背景')}</label>
        <span id="bgTolWrap" style="display:none"><label class="field" style="display:inline">${T('背景容差')} <span id="bgTolV" style="color:var(--accent)">24</span></label> <input type="range" id="bgTol" min="0" max="80" value="24" style="width:120px;vertical-align:middle" data-no-i18n></span>
        </div>
        <div class="btn-row" style="margin-top:14px">
        <button class="btn primary" id="run">${T('重新转换')}</button>
        <button class="btn" id="reopen">${T('重新选图')}</button>
        </div>
        <div class="note privacy" id="hint" style="margin-top:10px" data-no-i18n></div>
      </details>
      <div class="meta-disclaimer" style="margin-top:14px">${T('所有转换均在本地浏览器完成，图片不会上传；SVG 路径为位图轮廓拟合，不等同于原稿手工矢量化。')}</div>
    </div>`;

  const ctrl=$('#ctrl',root),res=$('#res',root),hint=$('#hint',root);
  const modeSel=$('#mode',root),colorsR=$('#colors',root),simpR=$('#simp',root),sideSel=$('#side',root);
  const threshR=$('#thresh',root),smoothC=$('#smooth',root),rmBgC=$('#rmBg',root),bgTolR=$('#bgTol',root);

  function setHint(src){hintSrc=src;hint.textContent=T(src);}
  const onLangChange=()=>{setHint(hintSrc);if(info)renderResult();};
  window.addEventListener('lt-langchange',onLangChange);

  function syncOpts(){
    opts.mode=modeSel.value;
    opts.colors=Number(colorsR.value);
    opts.simplify=Number(simpR.value)/10;
    opts.maxSide=Number(sideSel.value);
    opts.bwThresh=Number(threshR.value);
    opts.smooth=smoothC.checked;
    opts.removeBg=rmBgC.checked;
    opts.bgTol=Number(bgTolR.value);
    $('#colorsV',root).textContent=opts.colors;
    $('#simpV',root).textContent=opts.simplify.toFixed(1);
    $('#threshV',root).textContent=opts.bwThresh;
    $('#bgTolV',root).textContent=opts.bgTol;
    const embed=opts.mode==='embed',bw=opts.mode==='bw';
    $('#colorsWrap',root).style.display=embed||bw?'none':'';
    $('#simpWrap',root).style.display=embed?'none':'';
    $('#sideWrap',root).style.display=embed?'none':'';
    $('#threshWrap',root).style.display=bw?'':'none';
    $('#optRow',root).style.display=embed?'none':'';
    $('#bgTolWrap',root).style.display=opts.removeBg&&!embed?'':'none';
    if(hintKeys[opts.mode])setHint(hintKeys[opts.mode]);
  }
  let seq=0,timer=null;
  function schedule(){
    ++seq; /* 参数一变立刻作废在途转换，避免旧参数结果覆盖新结果 */
    if(timer)clearTimeout(timer);
    timer=setTimeout(()=>{timer=null;if(files.length)convert();},220);
  }
  [modeSel,colorsR,simpR,sideSel,threshR,smoothC,rmBgC,bgTolR].forEach(el=>{
    el.addEventListener('input',()=>{syncOpts();schedule();});
    el.addEventListener('change',()=>{syncOpts();schedule();});
  });
  $('#reopen',root).onclick=()=>$('#file',root).click();

  function makeSVG(data,w,h,embeddedDataURL){
    pathCount=0;
    const head=`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">`;
    if(embeddedDataURL)return head+`<image width="${w}" height="${h}" href="${embeddedDataURL}"/></svg>`;
    const bg=opts.removeBg?detectBg(data,w,h):null,tol2=opts.bgTol*opts.bgTol*3;
    const n=w*h,skip=new Uint8Array(n),palette=[],bwMode=opts.mode==='bw';
    const cache=new Map(),seen=new Set();
    if(bwMode)palette.push([15,23,42]);
    else for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      const i=y*w+x,j=i*4;
      if(data[j+3]<128){skip[i]=1;continue;}
      if(bg){
        const dr=data[j]-bg[0],dg=data[j+1]-bg[1],db=data[j+2]-bg[2];
        if(dr*dr+dg*dg+db*db<=tol2){skip[i]=1;continue;}
      }
      const key=(data[j]<<16)|(data[j+1]<<8)|data[j+2];
      if(!seen.has(key))seen.add(key);
    }
    if(!bwMode){
      const cols=[];
      for(const key of seen)cols.push([(key>>16)&255,(key>>8)&255,key&255]);
      palette.push(...medianCut(cols,opts.colors));
    }
    const members=palette.map(()=>new Uint8Array(n));
    for(let i=0;i<n;i++){
      if(skip[i])continue;
      const j=i*4;
      if(bwMode){
        if(data[j]*0.299+data[j+1]*0.587+data[j+2]*0.114<opts.bwThresh)members[0][i]=1;
        continue;
      }
      const key=(data[j]<<16)|(data[j+1]<<8)|data[j+2];
      let idx=cache.get(key);
      if(idx===undefined){
        idx=0;let best=Infinity;
        for(let k=0;k<palette.length;k++){
          const c=palette[k],dr=data[j]-c[0],dg=data[j+1]-c[1],db=data[j+2]-c[2];
          const cost=dr*dr+dg*dg+db*db;
          if(cost<best){best=cost;idx=k;}
        }
        cache.set(key,idx);
      }
      members[idx][i]=1;
    }
    const counts=palette.map(()=>0);
    for(let i=0;i<n;i++)for(let k=0;k<members.length;k++)if(members[k][i])counts[k]++;
    const order=palette.map((_,i)=>i).sort((a,b)=>counts[b]-counts[a]);
    let body='';
    for(const ci of order){
      if(!counts[ci])continue;
      const loops=traceLoops(members[ci],w,h),col=rgbHex(palette[ci]);
      const stroke=opts.smooth?` stroke="${col}" stroke-width="0.35" stroke-linejoin="round"`:'';
      const segs=[];
      for(const pts of loops){
        const d=pathOf(simplifyClosed(pts,opts.simplify),opts.smooth);
        if(d)segs.push(d);
      }
      if(segs.length){
        body+=`<path fill="${col}" fill-rule="evenodd"${stroke} d="${segs.join('')}"/>`;
        pathCount+=segs.length;
      }
    }
    return head+body+'</svg>';
  }

  function renderResult(){
    if(!info)return;
    const dlName=outName(file.name.replace(/\.[^.]+$/,''),'img-png-svg')+'.svg';
    const svgKB=fmtSize(info.size);
    const detail=opts.mode==='embed'
      ? T('内嵌位图 · {size}').replace('{size}',svgKB)
      : T('{n} 条路径 · {size} · 原图 {ratio}')
          .replace('{n}',String(pathCount)).replace('{size}',svgKB)
          .replace('{ratio}',info.svgSize>=info.srcSize
            ? (info.svgSize/info.srcSize).toFixed(1)+'×'
            : (info.srcSize/info.svgSize).toFixed(1)+'× '+T('压缩'));
    res.innerHTML=`<div class="result">
      <div class="note privacy">✅ <span data-no-i18n>${esc(detail)}</span></div>
      <div class="pvg-preview">${previewURL?`<img src="${previewURL}" alt="SVG preview">`:''}</div>
      <div class="btn-row"><button class="btn primary" id="dl">⬇️ ${T('下载 SVG')}</button></div>
      <div class="hint" style="margin-top:8px" data-no-i18n>${esc(dlName)}</div>
    </div>`;
    $('#dl',res).onclick=()=>download(new Blob([lastSVG],{type:'image/svg+xml;charset=utf-8'}),dlName);
  }

  bindDrop($('#drop',root),$('#file',root),async fs=>{
    const imgs=fs.filter(x=>x.type.startsWith('image/'));
    const picked=imgs.length?imgs:fs;
    if(!picked.length)return;
    files=picked;file=files[0];lastSVG=null;info=null;
    ctrl.style.display='block';
    syncOpts();
    convert();
  });

  async function convertOne(f){
    const im=await L.loadImageFile(f);
    let w=im.naturalWidth,h=im.naturalHeight,embeddedDataURL=null;
    if(opts.mode==='embed'){
      embeddedDataURL=await new Promise((resolve,reject)=>{
        const fr=new FileReader();fr.onload=()=>resolve(fr.result);fr.onerror=()=>reject(fr.error);fr.readAsDataURL(f);
      });
    }else{
      const scale=Math.min(1,opts.maxSide/Math.max(w,h));
      if(scale<1){w=Math.max(1,Math.round(w*scale));h=Math.max(1,Math.round(h*scale));}
    }
    const c=document.createElement('canvas');c.width=w;c.height=h;
    const ctx=c.getContext('2d',{willReadFrequently:true});
    ctx.clearRect(0,0,w,h);ctx.drawImage(im,0,0,w,h);
    const data=ctx.getImageData(0,0,w,h).data;
    c.width=c.height=0;
    const svg=makeSVG(data,w,h,embeddedDataURL);
    const paths=pathCount;
    const blob=new Blob([svg],{type:'image/svg+xml;charset=utf-8'});
    return {svg,blob,paths,w,h};
  }

  async function convert(){
    if(!files.length){toast(T('请先选择一张图片'));return;}
    const my=++seq;
    res.innerHTML=`<div class="note">${T('正在转换…')}</div>`;
    await new Promise(r=>setTimeout(r,30));
    try{
      if(files.length===1){
        const f=files[0],r=await convertOne(f);
        if(my!==seq)return;
        lastSVG=r.svg;
        if(previewURL)URL.revokeObjectURL(previewURL);
        previewURL=URL.createObjectURL(r.blob);
        info={srcSize:f.size,size:r.blob.size,svgSize:r.blob.size,w:r.w,h:r.h};
        pathCount=r.paths;
        renderResult();
        return;
      }
      const rows=[],failed=[];
      for(let i=0;i<files.length;i++){
        if(my!==seq)return;
        const f=files[i];
        res.innerHTML=`<div class="note">${T('正在转换… ({i} / {n})').replace('{i}',String(i+1)).replace('{n}',String(files.length))} · <span data-no-i18n>${esc(f.name)}</span></div>`;
        try{
          const r=await convertOne(f);
          rows.push({name:outName(f.name.replace(/\.[^.]+$/,''),'img-png-svg')+'.svg',blob:r.blob,orig:f});
        }catch(e){failed.push(`${f.name}: ${e.message||'转换失败'}`);}
      }
      if(my!==seq)return;
      if(previewURL)URL.revokeObjectURL(previewURL);
      previewURL=null;info=null;
      L.batchResult(res,rows,failed,outName('batch','img-png-svg')+'.zip',
        T('已转换 {n} 张图片').replace('{n}',String(rows.length)));
    }catch(e){if(my===seq)res.innerHTML=`<div class="note" style="color:var(--danger)">${esc(T('转换失败：')+(e.message||''))}</div>`;}
  }
  $('#run',root).onclick=()=>convert();

  onLeave(()=>{
    window.removeEventListener('lt-langchange',onLangChange);
    if(timer)clearTimeout(timer);
    if(previewURL)URL.revokeObjectURL(previewURL);
    previewURL=null;lastSVG=null;file=null;files=[];info=null;
  });
});
})();
