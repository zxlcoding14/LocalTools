/* LocalTools · 图片增强工具（Canvas）
 * - img-stitch  图片拼接：纵向长图 / 横向长图 / 网格，间距、背景色、统一宽度、PNG/JPG
 * - img-mosaic  图片打码：拖动框选区域加马赛克或模糊，可多次、撤销、重置、整图打码
 * - img-base64  图片 Base64：图片 → Data URL / 纯 Base64；Base64 / Data URL → 图片预览与下载
 */
(function(){
'use strict';
const L=window.LT;
const {$,$$,esc,fmtSize,toast,download}=L;
const T=s=>(window.LT_I18N?window.LT_I18N.t(s):s);
function vis(el,on){ if(el) el.style.display=on?'':'none'; }
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
function cloneCanvas(src){
  const c=document.createElement('canvas'); c.width=src.width; c.height=src.height;
  c.getContext('2d').drawImage(src,0,0);
  return c;
}
function isImageFile(f){
  if(!f) return false;
  if(f.type&&f.type.startsWith('image/')) return true;
  return /\.(png|jpe?g|webp|gif|bmp|avif|svg)$/i.test(f.name||'');
}
function copyText(s,okMsg){
  const done=()=>toast(okMsg||'已复制');
  if(navigator.clipboard&&navigator.clipboard.writeText){
    navigator.clipboard.writeText(s).then(done,()=>fallback());
  }else fallback();
  function fallback(){
    try{
      const ta=document.createElement('textarea'); ta.value=s;
      ta.style.cssText='position:fixed;left:-9999px;top:0;opacity:0';
      document.body.appendChild(ta); ta.select();
      const ok=document.execCommand('copy'); ta.remove();
      ok?done():toast('复制失败，请手动复制');
    }catch(e){ toast('复制失败，请手动复制'); }
  }
}

/* ============================================================
 * 图片拼接
 * ============================================================ */
const STITCH_MAX_DIM=12000;
const STITCH_MAX_AREA=40e6;

L.register('img-stitch', root=>{
  let items=[], busy=false, lastURL=null;
  root.innerHTML=`
    <div class="panel">
      <h2><span class="n">1</span>选择图片</h2>
      ${L.dropHTML('拖入图片，或点击选择','支持批量选择多张图片，按列表顺序拼接，可调整前后顺序','image/*')}
      <div class="btn-row" style="margin-top:14px;align-items:center">
        <span class="hint" id="sum" style="margin:0" hidden></span>
        <button class="btn sm" id="clearAll" type="button" style="display:none;margin-left:auto">清空列表</button>
      </div>
      <div class="im-list" id="list"></div>
    </div>
    <div class="panel" id="optPanel" style="display:none">
      <h2><span class="n">2</span>拼接设置</h2>
      <div class="row">
        <div class="field-wrap">
          <label class="field" for="mode">拼接方式</label>
          <select id="mode">
            <option value="v" selected>纵向长图（上下拼接）</option>
            <option value="h">横向长图（左右拼接）</option>
            <option value="grid">网格拼接</option>
          </select>
        </div>
        <div class="field-wrap" id="colWrap" style="display:none">
          <label class="field" for="cols">网格列数</label>
          <input type="number" id="cols" min="2" max="8" value="2">
        </div>
        <div class="field-wrap">
          <label class="field" for="gap">间距（像素）</label>
          <input type="number" id="gap" min="0" max="100" value="0">
        </div>
      </div>
      <div class="row">
        <div class="field-wrap">
          <label class="field" for="bg">背景色</label>
          <input type="color" id="bg" value="#ffffff">
        </div>
        <div class="field-wrap">
          <label class="field" for="width">统一宽度（像素，0 = 原始尺寸）</label>
          <input type="number" id="width" min="0" max="8000" value="0">
        </div>
        <div class="field-wrap">
          <label class="field" for="fmt">输出格式</label>
          <select id="fmt">
            <option value="image/png" selected>PNG（无损）</option>
            <option value="image/jpeg">JPG（体积更小）</option>
          </select>
        </div>
      </div>
      <div class="hint">纵向、横向拼接时按统一宽度等比缩放后居中排列；网格按行优先排列，单元格取统一后的最大宽高。间距用背景色填充；JPG 不支持透明，透明区域会填充背景色。输出最长边超过 12000 像素或总像素超过 4000 万时会拒绝处理。</div>
      <div class="btn-row" style="margin-top:12px">
        <button class="btn primary" id="run" type="button">开始拼接</button>
      </div>
    </div>
    <div class="panel" id="outPanel" style="display:none">
      <h2><span class="n">3</span>拼接结果</h2>
      <div id="out"></div>
    </div>`;

  const drop=$('#drop',root), input=$('#file',root), list=$('#list',root), sum=$('#sum',root), clearBtn=$('#clearAll',root);
  const optPanel=$('#optPanel',root), outPanel=$('#outPanel',root), out=$('#out',root);
  const modeSel=$('#mode',root), colWrap=$('#colWrap',root), colsInput=$('#cols',root), gapInput=$('#gap',root);
  const bgInput=$('#bg',root), widthInput=$('#width',root), fmtSel=$('#fmt',root), runBtn=$('#run',root);

  modeSel.addEventListener('change',()=>vis(colWrap,modeSel.value==='grid'));

  function resetOut(){
    if(lastURL){ try{ URL.revokeObjectURL(lastURL); }catch(e){} lastURL=null; }
    out.innerHTML=''; vis(outPanel,false);
  }
  function renderList(){
    const n=items.length;
    sum.hidden=!n; vis(clearBtn,n>0); vis(optPanel,n>0);
    if(!n){ sum.innerHTML=''; list.innerHTML=''; resetOut(); return; }
    sum.innerHTML=`<b data-no-i18n>${n}</b> 张图片 · 合计 <b data-no-i18n>${fmtSize(items.reduce((s,it)=>s+it.size,0))}</b>`;
    list.innerHTML=items.map((it,i)=>`<div class="im-item"><img src="${it.thumb}" data-no-i18n alt=""><div class="im-info"><span class="fn" data-no-i18n title="${esc(it.name)}">${esc(it.name)}</span><span data-no-i18n>${it.w} × ${it.h} · ${fmtSize(it.size)}</span></div>
      <div class="im-ops"><button class="btn sm" data-up="${i}" type="button" ${i===0?'disabled':''} title="上移">↑</button><button class="btn sm" data-dn="${i}" type="button" ${i===n-1?'disabled':''} title="下移">↓</button><button class="btn sm" data-x="${i}" type="button" title="移除">✕</button></div></div>`).join('');
    $$('[data-up]',list).forEach(b=>b.onclick=()=>{ if(busy) return; const i=+b.dataset.up; [items[i-1],items[i]]=[items[i],items[i-1]]; renderList(); });
    $$('[data-dn]',list).forEach(b=>b.onclick=()=>{ if(busy) return; const i=+b.dataset.dn; [items[i+1],items[i]]=[items[i],items[i+1]]; renderList(); });
    $$('[data-x]',list).forEach(b=>b.onclick=()=>{ if(busy) return; items.splice(+b.dataset.x,1); renderList(); });
  }
  async function addFiles(files){
    const imgs=files.filter(isImageFile);
    if(!imgs.length){ if(files.length) toast('没有可用的图片文件'); return; }
    let failed=0;
    for(const f of imgs){
      try{
        const img=await L.loadImageFile(f);
        const w=img.naturalWidth||img.width, h=img.naturalHeight||img.height;
        if(!w||!h) throw new Error('bad size');
        items.push({file:f,name:f.name,size:f.size,img,w,h,thumb:L.makeThumbURL(f)});
      }catch(e){ failed++; }
    }
    if(failed) toast(T('有图片无法解码，已跳过')+' ('+failed+')');
    renderList();
  }
  L.bindDrop(drop,input,addFiles);
  clearBtn.onclick=()=>{ if(busy) return; items=[]; renderList(); };

  runBtn.onclick=async()=>{
    if(busy) return;
    const n=items.length;
    if(n<2){ toast('至少需要两张图片'); return; }
    const mode=modeSel.value;
    const gap=clamp(Math.round(+gapInput.value||0),0,200);
    const bg=bgInput.value||'#ffffff';
    const targetW=clamp(Math.round(+widthInput.value||0),0,8000);
    const dims=items.map(it=>{
      if(targetW>0){
        const s=targetW/it.w;
        return {w:targetW,h:Math.max(1,Math.round(it.h*s))};
      }
      return {w:it.w,h:it.h};
    });
    const rects=[];
    let W,H;
    if(mode==='v'){
      W=Math.max(...dims.map(d=>d.w));
      H=dims.reduce((s,d)=>s+d.h,0)+gap*(n-1);
      let y=0;
      dims.forEach(d=>{ rects.push({x:Math.round((W-d.w)/2),y,w:d.w,h:d.h}); y+=d.h+gap; });
    }else if(mode==='h'){
      H=Math.max(...dims.map(d=>d.h));
      W=dims.reduce((s,d)=>s+d.w,0)+gap*(n-1);
      let x=0;
      dims.forEach(d=>{ rects.push({x,y:Math.round((H-d.h)/2),w:d.w,h:d.h}); x+=d.w+gap; });
    }else{
      const cols=clamp(Math.round(+colsInput.value||2),2,8);
      const rows=Math.ceil(n/cols);
      const cellW=Math.max(...dims.map(d=>d.w)), cellH=Math.max(...dims.map(d=>d.h));
      W=cols*cellW+gap*(cols-1);
      H=rows*cellH+gap*(rows-1);
      dims.forEach((d,i)=>{
        const c=i%cols, r=Math.floor(i/cols);
        rects.push({x:c*(cellW+gap)+Math.round((cellW-d.w)/2),y:r*(cellH+gap)+Math.round((cellH-d.h)/2),w:d.w,h:d.h});
      });
    }
    if(W>STITCH_MAX_DIM||H>STITCH_MAX_DIM||W*H>STITCH_MAX_AREA){
      toast(T('输出尺寸过大，请减少图片或设置统一宽度后重试')+' ('+W+' × '+H+')');
      return;
    }
    busy=true; runBtn.disabled=true;
    const label=runBtn.textContent; runBtn.textContent='拼接中…';
    try{
      const canvas=document.createElement('canvas'); canvas.width=W; canvas.height=H;
      const ctx=canvas.getContext('2d');
      ctx.fillStyle=bg; ctx.fillRect(0,0,W,H);
      ctx.imageSmoothingEnabled=true; ctx.imageSmoothingQuality='high';
      items.forEach((it,i)=>{ const r=rects[i]; ctx.drawImage(it.img,r.x,r.y,r.w,r.h); });
      const mime=fmtSel.value==='image/jpeg'?'image/jpeg':'image/png';
      const blob=await L.canvasToBlob(canvas,mime,0.92);
      resetOut();
      lastURL=L.makeThumbURL(blob);
      const ext=mime==='image/jpeg'?'jpg':'png';
      const outFile=L.outName('stitch.'+ext,'img-stitch');
      vis(outPanel,true);
      out.innerHTML=`<div class="note privacy" style="margin-bottom:12px;flex-wrap:wrap"><span>✅ 拼接完成：</span><b data-no-i18n>${n}</b><span> 张图片 → </span><b data-no-i18n>${W} × ${H}</b><span> · </span><b data-no-i18n>${fmtSize(blob.size)}</b></div>
        <div class="stitch-preview"><img src="${lastURL}" data-no-i18n alt="拼接结果预览"></div>
        <div class="btn-row" style="margin-top:12px"><button class="btn primary" id="dl" type="button">⬇️ 下载图片</button></div>`;
      $('#dl',out).onclick=()=>download(blob,outFile);
    }catch(err){
      toast(T('拼接失败')+'：'+((err&&err.message)||String(err)));
    }finally{
      busy=false; runBtn.disabled=false; runBtn.textContent=label;
    }
  };
});

/* ============================================================
 * 图片打码（马赛克 / 模糊）
 * ============================================================ */
const MOSAIC_MAX_SIDE=4096;
const MOSAIC_MAX_UNDO=8;

L.register('img-mosaic', root=>{
  let work=null, wctx=null, view=null, vctx=null, orig=null, undoStack=[], sel=null, drag=null;
  let loaded=false, baseName='image', editing=false;
  root.innerHTML=`
    <div class="panel">
      <h2><span class="n">1</span>选择图片</h2>
      ${L.dropHTML('拖入图片，或点击选择','支持 JPG / PNG / WebP 等常见图片，每次处理一张，重新选择会替换当前图片','image/*')}
      <div class="hint" id="info" style="display:none"></div>
    </div>
    <div class="panel" id="editPanel" style="display:none">
      <h2><span class="n">2</span>框选需要打码的区域</h2>
      <div class="row">
        <div class="field-wrap">
          <label class="field" for="kind">打码方式</label>
          <select id="kind">
            <option value="mosaic" selected>马赛克（像素化）</option>
            <option value="blur">高斯模糊</option>
          </select>
        </div>
        <div class="field-wrap">
          <label class="field" for="strength">强度（像素）</label>
          <div class="au-inline">
            <input type="range" id="strength" min="4" max="120" value="24">
            <input type="number" id="strengthNum" min="4" max="120" value="24" style="width:82px;flex:none">
          </div>
        </div>
      </div>
      <div class="hint">在图片上按住鼠标或手指拖动，框选要隐藏的区域，松开即生效；可连续框选多次。范围越大需要越高的强度才能完全遮盖文字，也可直接点「整图打码」。</div>
      <div class="mosaic-stage"><canvas id="view"></canvas></div>
      <div class="btn-row" style="margin-top:14px">
        <button class="btn" id="allBtn" type="button">整图打码</button>
        <button class="btn" id="undoBtn" type="button">↩️ 撤销</button>
        <button class="btn" id="resetBtn" type="button">重置</button>
      </div>
      <div class="hint" id="tip"></div>
    </div>
    <div class="panel" id="outPanel" style="display:none">
      <h2><span class="n">3</span>导出</h2>
      <div class="hint" style="margin:0 0 12px">打码只改动内存中的图片副本，原文件不会被修改。</div>
      <div class="btn-row" style="margin-top:0">
        <button class="btn primary" id="dlPng" type="button">⬇️ 下载 PNG</button>
        <button class="btn" id="dlJpg" type="button">⬇️ 下载 JPG</button>
      </div>
    </div>`;

  const drop=$('#drop',root), input=$('#file',root), info=$('#info',root);
  const editPanel=$('#editPanel',root), outPanel=$('#outPanel',root), stage=$('#stage',root);
  const viewEl=$('#view',root), kindSel=$('#kind',root), strength=$('#strength',root), strengthNum=$('#strengthNum',root);
  const tip=$('#tip',root);
  view=viewEl; vctx=view.getContext('2d');

  strength.addEventListener('input',()=>{ strengthNum.value=strength.value; });
  strengthNum.addEventListener('input',()=>{
    let v=clamp(Math.round(+strengthNum.value||24),4,120);
    strength.value=String(v);
  });
  strengthNum.addEventListener('change',()=>{ const v=clamp(Math.round(+strengthNum.value||24),4,120); strengthNum.value=String(v); strength.value=String(v); });

  function updateTip(){
    const n=undoStack.length;
    tip.innerHTML=n?`<span>已处理 </span><b data-no-i18n>${n}</b><span> 处，可继续框选，或直接下载</span>`:'';
  }
  function renderView(){
    if(!work) return;
    vctx.imageSmoothingEnabled=true; vctx.imageSmoothingQuality='high';
    vctx.clearRect(0,0,view.width,view.height);
    vctx.drawImage(work,0,0,view.width,view.height);
    const r=drag||sel;
    if(r&&r.w>0&&r.h>0){
      const k=view.width/work.width;
      const x=r.x*k, y=r.y*k, w=r.w*k, h=r.h*k;
      vctx.save();
      vctx.fillStyle='rgba(0,0,0,.42)';
      vctx.fillRect(0,0,view.width,y);
      vctx.fillRect(0,y+h,view.width,view.height-y-h);
      vctx.fillRect(0,y,x,h);
      vctx.fillRect(x+w,y,view.width-x-w,h);
      vctx.strokeStyle='#2f74f5'; vctx.lineWidth=2;
      vctx.strokeRect(Math.round(x)+1,Math.round(y)+1,Math.round(w)-2,Math.round(h)-2);
      vctx.restore();
    }
  }
  function applyMosaic(x,y,w,h,size){
    const cols=Math.max(1,Math.round(w/size)), rows=Math.max(1,Math.round(h/size));
    const tmp=document.createElement('canvas'); tmp.width=cols; tmp.height=rows;
    const tctx=tmp.getContext('2d');
    tctx.imageSmoothingEnabled=true; tctx.imageSmoothingQuality='high';
    tctx.drawImage(work,x,y,w,h,0,0,cols,rows);
    wctx.imageSmoothingEnabled=false;
    wctx.drawImage(tmp,0,0,cols,rows,x,y,w,h);
    wctx.imageSmoothingEnabled=true;
  }
  function applyBlur(x,y,w,h,size){
    if(typeof wctx.filter!=='string'){ applyMosaic(x,y,w,h,size); return; }
    const snap=cloneCanvas(work);
    wctx.save();
    wctx.beginPath(); wctx.rect(x,y,w,h); wctx.clip();
    wctx.filter='blur('+Math.max(2,Math.round(size/2))+'px)';
    wctx.drawImage(snap,0,0);
    wctx.restore();
    wctx.filter='none';
  }
  function applyTo(r){
    if(!work) return;
    const x=clamp(Math.round(r.x),0,work.width-1), y=clamp(Math.round(r.y),0,work.height-1);
    const w=Math.min(work.width-x,Math.round(r.w)), h=Math.min(work.height-y,Math.round(r.h));
    if(w<2||h<2) return;
    undoStack.push(cloneCanvas(work));
    if(undoStack.length>MOSAIC_MAX_UNDO) undoStack.shift();
    const size=clamp(Math.round(+strength.value||24),4,120);
    if(kindSel.value==='blur') applyBlur(x,y,w,h,size); else applyMosaic(x,y,w,h,size);
    sel=null; drag=null;
    renderView(); updateTip();
  }
  function toWork(e){
    const rect=view.getBoundingClientRect();
    const vx=(e.clientX-rect.left)*(view.width/(rect.width||1));
    const vy=(e.clientY-rect.top)*(view.height/(rect.height||1));
    const k=work.width/view.width;
    return {x:clamp(vx*k,0,work.width),y:clamp(vy*k,0,work.height)};
  }
  view.addEventListener('pointerdown',e=>{
    if(!loaded||!work) return;
    e.preventDefault();
    try{ view.setPointerCapture(e.pointerId); }catch(err){}
    const p=toWork(e);
    drag={x:p.x,y:p.y,w:0,h:0,ox:p.x,oy:p.y};
    sel=null;
    renderView();
  });
  view.addEventListener('pointermove',e=>{
    if(!drag) return;
    e.preventDefault();
    const p=toWork(e);
    drag.x=Math.min(p.x,drag.ox); drag.y=Math.min(p.y,drag.oy);
    drag.w=Math.abs(p.x-drag.ox); drag.h=Math.abs(p.y-drag.oy);
    renderView();
  });
  function endDrag(e){
    if(!drag) return;
    const r=drag;
    if(e&&e.type==='pointerup'&&r.w>=3&&r.h>=3){ applyTo(r); }
    else { drag=null; renderView(); }
  }
  view.addEventListener('pointerup',endDrag);
  view.addEventListener('pointercancel',endDrag);

  async function loadFile(file){
    if(!file) return;
    try{
      const im=await L.loadImageFile(file);
      const sw=im.naturalWidth||im.width, sh=im.naturalHeight||im.height;
      if(!sw||!sh) throw new Error('无法读取图片尺寸');
      const s=Math.min(1,MOSAIC_MAX_SIDE/Math.max(sw,sh));
      const cw=Math.max(1,Math.round(sw*s)), ch=Math.max(1,Math.round(sh*s));
      work=document.createElement('canvas'); work.width=cw; work.height=ch;
      wctx=work.getContext('2d');
      wctx.drawImage(im,0,0,cw,ch);
      orig=cloneCanvas(work);
      undoStack=[]; sel=null; drag=null;
      baseName=(file.name||'image').replace(/\.[^.]+$/,'')||'image';
      const dw=Math.min(cw,860), dh=Math.max(1,Math.round(ch*dw/cw));
      view.width=dw; view.height=dh;
      loaded=true; editing=false;
      info.style.display='';
      info.innerHTML=`<span>已载入 </span><b data-no-i18n>${esc(file.name)}</b><span> · 原图 </span><b data-no-i18n>${sw} × ${sh}</b>${s<1?`<span> · 超过 4096 像素，已等比缩小至 </span><b data-no-i18n>${cw} × ${ch}</b>`:''}`;
      info.innerHTML+='<span>；重新选择会替换当前图片</span>';
      vis(editPanel,true); vis(outPanel,true);
      updateTip(); renderView();
    }catch(err){
      toast(T('图片解码失败，请更换文件'));
    }
  }
  L.bindDrop(drop,input,fs=>{ if(fs&&fs[0]) loadFile(fs[0]); });

  $('#allBtn',root).onclick=()=>{ if(!work){ toast('请先选择图片'); return; } applyTo({x:0,y:0,w:work.width,h:work.height}); };
  $('#undoBtn',root).onclick=()=>{
    if(!work) return;
    if(!undoStack.length){ toast('没有可撤销的操作'); return; }
    work=undoStack.pop(); wctx=work.getContext('2d'); sel=null; drag=null;
    renderView(); updateTip();
  };
  $('#resetBtn',root).onclick=()=>{
    if(!work) return;
    work=cloneCanvas(orig); wctx=work.getContext('2d'); undoStack=[]; sel=null; drag=null;
    renderView(); updateTip();
  };
  $('#dlPng',root).onclick=async()=>{
    if(!work){ toast('请先选择图片'); return; }
    try{ const blob=await L.canvasToBlob(work,'image/png'); download(blob,baseName+'-mosaic.png'); }
    catch(e){ toast(T('导出失败')+'：'+((e&&e.message)||String(e))); }
  };
  $('#dlJpg',root).onclick=async()=>{
    if(!work){ toast('请先选择图片'); return; }
    try{
      const flat=document.createElement('canvas'); flat.width=work.width; flat.height=work.height;
      const fctx=flat.getContext('2d'); fctx.fillStyle='#ffffff'; fctx.fillRect(0,0,flat.width,flat.height);
      fctx.drawImage(work,0,0);
      const blob=await L.canvasToBlob(flat,'image/jpeg',0.92);
      download(blob,baseName+'-mosaic.jpg');
    }catch(e){ toast(T('导出失败')+'：'+((e&&e.message)||String(e))); }
  };
});

/* ============================================================
 * 图片 Base64
 * ============================================================ */
const MIME_EXT={'image/png':'png','image/jpeg':'jpg','image/gif':'gif','image/webp':'webp','image/bmp':'bmp','image/svg+xml':'svg','image/x-icon':'ico','image/avif':'avif'};
function bytesToB64(u8){
  let s=''; const CH=0x8000;
  for(let i=0;i<u8.length;i+=CH) s+=String.fromCharCode.apply(null,u8.subarray(i,i+CH));
  return btoa(s);
}
function b64ToBytes(str){
  const bin=atob(String(str).replace(/\s+/g,''));
  const u8=new Uint8Array(bin.length);
  for(let i=0;i<bin.length;i++) u8[i]=bin.charCodeAt(i);
  return u8;
}
function sniffImageMime(u8){
  if(u8.length>8&&u8[0]===0x89&&u8[1]===0x50&&u8[2]===0x4e&&u8[3]===0x47) return 'image/png';
  if(u8.length>3&&u8[0]===0xff&&u8[1]===0xd8&&u8[2]===0xff) return 'image/jpeg';
  if(u8.length>6&&u8[0]===0x47&&u8[1]===0x49&&u8[2]===0x46&&u8[3]===0x38) return 'image/gif';
  if(u8.length>12&&u8[0]===0x52&&u8[1]===0x49&&u8[2]===0x46&&u8[3]===0x46&&u8[8]===0x57&&u8[9]===0x45&&u8[10]===0x42&&u8[11]===0x50) return 'image/webp';
  if(u8.length>2&&u8[0]===0x42&&u8[1]===0x4d) return 'image/bmp';
  if(u8.length>4&&u8[0]===0&&u8[1]===0&&u8[2]===1&&u8[3]===0) return 'image/x-icon';
  const head=new TextDecoder().decode(u8.subarray(0,Math.min(256,u8.length))).trim().toLowerCase();
  if(head.startsWith('<svg')||head.startsWith('<?xml')) return 'image/svg+xml';
  return '';
}

L.register('img-base64', root=>{
  let image=null;        // 图片 → Base64 状态
  let parsedURL=null;    // Base64 → 图片 预览地址
  root.innerHTML=`
    <div class="panel">
      <h2><span class="n">1</span>图片 → Base64</h2>
      ${L.dropHTML('拖入图片，或点击选择','选择一张图片，转换为 Data URL 或纯 Base64 文本','image/*')}
      <div id="imgInfo"></div>
      <div class="switch" style="margin-top:12px"><input type="checkbox" id="prefix" checked> 包含 data:image 前缀（Data URL）</div>
      <textarea id="b64out" readonly placeholder="选择图片后在此显示 Base64" style="margin-top:10px;min-height:120px"></textarea>
      <div class="hint" id="b64stat"></div>
      <div class="btn-row">
        <button class="btn" id="copy1" type="button">📋 复制 Base64</button>
        <button class="btn" id="dl1" type="button">⬇️ 下载 .txt</button>
      </div>
    </div>
    <div class="panel">
      <h2><span class="n">2</span>Base64 → 图片</h2>
      <textarea id="b64in" placeholder="粘贴 Data URL（data:image/png;base64,...）或纯 Base64 字符串" style="min-height:110px"></textarea>
      <div class="btn-row">
        <button class="btn primary" id="parse" type="button">解析并预览</button>
        <button class="btn" id="clr2" type="button">清空</button>
      </div>
      <div id="imgOut"></div>
    </div>`;

  const drop=$('#drop',root), input=$('#file',root), imgInfo=$('#imgInfo',root);
  const prefix=$('#prefix',root), b64out=$('#b64out',root), b64stat=$('#b64stat',root);
  const b64in=$('#b64in',root), imgOut=$('#imgOut',root);

  function renderOut(){
    if(!image){ b64out.value=''; b64stat.innerHTML=''; return; }
    const val=prefix.checked?image.dataUrl:image.raw;
    b64out.value=val;
    b64stat.innerHTML=`<span>Base64 共 </span><b data-no-i18n>${val.length}</b><span> 字符 · 原图 </span><b data-no-i18n>${fmtSize(image.size)}</b><span> · 类型 </span><b data-no-i18n>${esc(image.mime)}</b>`;
  }
  prefix.addEventListener('change',renderOut);
  function loadImageFile(file){
    if(!file||!isImageFile(file)){ toast('请选择图片文件'); return; }
    const reader=new FileReader();
    reader.onload=()=>{
      const dataUrl=String(reader.result||'');
      const comma=dataUrl.indexOf(',');
      if(!dataUrl.startsWith('data:')||comma<0){ toast('读取图片失败'); return; }
      const head=dataUrl.slice(5,comma);
      image={dataUrl,raw:dataUrl.slice(comma+1),mime:(head.split(';')[0]||'image/png'),size:file.size,name:file.name};
      imgInfo.innerHTML=`<div class="b64-preview"><img src="${dataUrl}" data-no-i18n alt="预览"><div class="hint" style="margin:6px 0 0"><span data-no-i18n>${esc(file.name)}</span><span> · </span><b data-no-i18n>${fmtSize(file.size)}</b></div></div>`;
      renderOut();
    };
    reader.onerror=()=>toast('读取图片失败');
    reader.readAsDataURL(file);
  }
  L.bindDrop(drop,input,fs=>{ if(fs&&fs[0]) loadImageFile(fs[0]); });
  $('#copy1',root).onclick=()=>{ if(!image){ toast('请先选择图片'); return; } copyText(b64out.value); };
  $('#dl1',root).onclick=()=>{
    if(!image){ toast('请先选择图片'); return; }
    const base=(image.name||'image').replace(/\.[^.]+$/,'')||'image';
    download(new Blob([b64out.value],{type:'text/plain;charset=utf-8'}),base+'.base64.txt');
  };

  function showParseError(msg){
    imgOut.innerHTML=`<div class="note" style="margin:14px 0 0;color:var(--danger);background:color-mix(in srgb,var(--danger) 9%,transparent)"><span>❌ 解析失败：</span><span>${esc(msg)}</span></div>`;
  }
  function clearParsed(){
    if(parsedURL){ try{ URL.revokeObjectURL(parsedURL); }catch(e){} parsedURL=null; }
  }
  $('#parse',root).onclick=()=>{
    const raw=b64in.value.trim();
    clearParsed();
    if(!raw){ toast('请粘贴 Base64 或 Data URL'); return; }
    let mime='', body=raw, percentEncoded=false;
    const m=/^data:([^,]*),(.*)$/s.exec(raw);
    if(m){
      const meta=m[1]||'';
      body=m[2]||'';
      mime=(meta.split(';')[0]||'').trim().toLowerCase();
      percentEncoded=!/;base64/i.test(meta);
    }
    let bytes;
    try{
      if(percentEncoded){
        bytes=new TextEncoder().encode(decodeURIComponent(body));
      }else{
        bytes=b64ToBytes(body);
      }
    }catch(e){ showParseError(T('不是有效的 Base64 字符串')); return; }
    if(!bytes.length){ showParseError(T('内容为空，没有可显示的图片数据')); return; }
    const sniffed=sniffImageMime(bytes);
    if(!mime||mime==='application/octet-stream') mime=sniffed||'application/octet-stream';
    const blob=new Blob([bytes],{type:mime});
    parsedURL=URL.createObjectURL(blob);
    const ext=MIME_EXT[mime]||'bin';
    const name=L.outName('decoded.'+ext,'img-base64');
    imgOut.innerHTML=`<div class="note privacy" style="margin:14px 0 10px;flex-wrap:wrap"><span>✅ 解析完成：</span><b data-no-i18n>${esc(mime)}</b><span> · </span><b data-no-i18n>${fmtSize(bytes.length)}</b></div>
      <div class="b64-preview"><img src="${parsedURL}" data-no-i18n alt="解析结果预览" id="b64img"></div>
      <div class="hint" id="b64dim"></div>
      <div class="btn-row" style="margin-top:10px"><button class="btn primary" id="dl2" type="button">⬇️ 下载图片</button></div>`;
    const img=$('#b64img',imgOut);
    const dim=$('#b64dim',imgOut);
    img.onload=()=>{ dim.innerHTML=`<span>尺寸 </span><b data-no-i18n>${img.naturalWidth} × ${img.naturalHeight}</b>`; };
    img.onerror=()=>{ dim.innerHTML='<span>⚠️ 数据不是浏览器可显示的图片格式，但仍可下载为文件</span>'; };
    $('#dl2',imgOut).onclick=()=>download(blob,name);
  };
  $('#clr2',root).onclick=()=>{ b64in.value=''; clearParsed(); imgOut.innerHTML=''; };
});
})();
