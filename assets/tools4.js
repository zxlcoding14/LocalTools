/* LocalTools · 扩展图片工具（全部浏览器本地运行，文件零上传） */
(function(){
'use strict';
const L = window.LT;
const {$, $$, esc, fmtSize, toast, loadImageFile, download, canvasToBlob, bindDrop, dropHTML, batchResult} = L;
const SUP = window.__LT_ENCODE_SUPPORT__;
const EXT = {'image/png':'png','image/jpeg':'jpg','image/webp':'webp','image/bmp':'bmp','image/avif':'avif'};

function fmtOptions(def='image/png'){
  const order=['image/png','image/jpeg','image/webp','image/bmp','image/avif'];
  const label={'image/png':'PNG','image/jpeg':'JPG','image/webp':'WebP','image/bmp':'BMP','image/avif':'AVIF'};
  return order.filter(m=>SUP[m]).map(m=>`<option value="${m}"${m===def?' selected':''}>${label[m]}</option>`).join('');
}
function safeMime(want){
  if(want && SUP[want]) return want;
  return SUP['image/png'] ? 'image/png' : 'image/jpeg';
}
/* 结果渲染统一使用 LT.batchResult（含逐项失败明细与 ZIP 打包） */

/* ============ 图片裁剪 ============ */
L.register('img-crop', root=>{
  let img=null,fileName='',mime='image/png';
  /* 选区以 0~1 相对坐标保存，天然适配容器尺寸变化 */
  let box={x:0.1,y:0.1,w:0.8,h:0.8};
  const RATIOS=[
    ['free','自由'], ['1','1:1 正方形'], ['4/3','4:3 横版'], ['3/4','3:4 竖版'],
    ['16/9','16:9 宽屏'], ['9/16','9:16 手机'], ['295/413','证件照 295×413']
  ];
  root.innerHTML=`
    ${dropHTML('拖入一张图片，或点击选择','拖拽框选裁剪区域，支持常用比例与证件照尺寸','image/*')}
    <div class="panel" id="ctrl" style="display:none;margin-top:18px">
      <h2><span class="n">1</span>裁剪设置</h2>
      <div class="row">
        <div class="field-wrap"><label class="field">裁剪比例</label><select id="ratio">${RATIOS.map(([v,n])=>`<option value="${v}">${n}</option>`).join('')}</select></div>
        <div class="field-wrap"><label class="field">输出格式</label><select id="fmt">${fmtOptions()}</select></div>
      </div>
      <div class="hint" id="dims"></div>
      <div class="crop-stage" id="stage"><img id="src" alt="待裁剪图片"><div class="crop-box" id="sel">
        <span class="crop-h" data-c="nw"></span><span class="crop-h" data-c="ne"></span>
        <span class="crop-h" data-c="sw"></span><span class="crop-h" data-c="se"></span>
      </div></div>
      <div class="btn-row"><button class="btn primary" id="run">裁剪并下载</button><button class="btn" id="reset">重置选区</button></div>
      <div id="result"></div>
    </div>`;
  const ctrl=$('#ctrl',root),stage=$('#stage',root),sel=$('#sel',root),src=$('#src',root),ratioSel=$('#ratio',root);
  window.__LT_PROBE__.then(()=>{ $('#fmt',root).innerHTML=fmtOptions(); });

  function ratioVal(){ const v=ratioSel.value; if(v==='free')return null; const [a,b]=v.split('/').map(Number); return a/b; }
  function applyBox(){
    sel.style.left=(box.x*100)+'%'; sel.style.top=(box.y*100)+'%';
    sel.style.width=(box.w*100)+'%'; sel.style.height=(box.h*100)+'%';
    if(img) $('#dims',root).textContent=`裁剪区域：${Math.round(box.w*img.naturalWidth)} × ${Math.round(box.h*img.naturalHeight)} px｜原图 ${img.naturalWidth} × ${img.naturalHeight} px`;
  }
  function fitRatio(){
    if(!img) return;
    const r=ratioVal(); if(!r){applyBox();return;}
    const imgRatio=img.naturalWidth/img.naturalHeight;
    /* 以相对坐标计算，需把显示比例换算回原图像素比例 */
    let w=0.8,h=0.8;
    if(r>imgRatio){ w=0.8; h=(w*imgRatio)/r; }
    else { h=0.8; w=(h*r)/imgRatio; }
    w=Math.min(w,0.96); h=Math.min(h,0.96);
    box={x:(1-w)/2,y:(1-h)/2,w,h}; applyBox();
  }
  function clamp(v,a,b){return Math.max(a,Math.min(b,v));}
  function relPos(e){
    const r=stage.getBoundingClientRect();
    return {x:clamp((e.clientX-r.left)/r.width,0,1), y:clamp((e.clientY-r.top)/r.height,0,1)};
  }
  let drag=null;
  stage.addEventListener('mousedown',e=>{
    if(!img) return;
    e.preventDefault();
    const p=relPos(e), corner=e.target.dataset?.c;
    if(corner){ drag={mode:'resize',corner,start:box,anchor:p}; }
    else if(p.x>=box.x&&p.x<=box.x+box.w&&p.y>=box.y&&p.y<=box.y+box.h){ drag={mode:'move',start:box,anchor:p}; }
    else { drag={mode:'draw',anchor:p}; box={x:p.x,y:p.y,w:0.01,h:0.01}; applyBox(); }
  });
  function onMove(e){
    if(!root.isConnected){ document.removeEventListener('mousemove',onMove); document.removeEventListener('mouseup',onUp); return; }
    if(!drag) return;
    const p=relPos(e), r=ratioVal(), imgRatio=img.naturalWidth/img.naturalHeight;
    if(drag.mode==='move'){
      const dx=p.x-drag.anchor.x, dy=p.y-drag.anchor.y;
      box.x=clamp(drag.start.x+dx,0,1-drag.start.w);
      box.y=clamp(drag.start.y+dy,0,1-drag.start.h);
      box.w=drag.start.w; box.h=drag.start.h;
    } else if(drag.mode==='draw'){
      const x=Math.min(drag.anchor.x,p.x), y=Math.min(drag.anchor.y,p.y);
      let w=Math.abs(p.x-drag.anchor.x), h=Math.abs(p.y-drag.anchor.y);
      if(r){ const displayR=r/imgRatio; if(w/h>displayR) w=h*displayR; else h=w/displayR; }
      box={x:clamp(x,0,1-w),y:clamp(y,0,1-h),w,h};
    } else if(drag.mode==='resize'){
      const c=drag.corner, a=drag.anchor;
      let x1=box.x,y1=box.y,x2=box.x+box.w,y2=box.y+box.h;
      if(c.includes('w')) x1=Math.min(p.x,x2-0.02); else x2=Math.max(p.x,x1+0.02);
      if(c.includes('n')) y1=Math.min(p.y,y2-0.02); else y2=Math.max(p.y,y1+0.02);
      box={x:x1,y:y1,w:x2-x1,h:y2-y1};
      if(r){ const displayR=r/imgRatio;
        if(box.w/box.h>displayR) box.w=box.h*displayR; else box.h=box.w/displayR;
        if(c.includes('w')) box.x=x2-box.w;
        if(c.includes('n')) box.y=y2-box.h;
      }
    }
    applyBox();
  }
  function onUp(){ if(drag){ drag=null; if(ratioVal()) fitRatio(); } }
  document.addEventListener('mousemove',onMove);
  document.addEventListener('mouseup',onUp);
  ratioSel.onchange=fitRatio;
  $('#reset',root).onclick=()=>{ box={x:0.1,y:0.1,w:0.8,h:0.8}; ratioSel.value='free'; applyBox(); };
  bindDrop($('#drop',root),$('#file',root),async fs=>{
    const f=fs.find(x=>x.type.startsWith('image/')); if(!f)return;
    img=await loadImageFile(f); fileName=f.name;
    src.src=img.src; ctrl.style.display='block';
    ratioSel.value='free'; box={x:0.1,y:0.1,w:0.8,h:0.8}; applyBox();
  });
  $('#run',root).onclick=async()=>{
    if(!img)return;
    mime=safeMime($('#fmt',root).value);
    const sx=Math.round(box.x*img.naturalWidth), sy=Math.round(box.y*img.naturalHeight);
    const sw=Math.max(1,Math.round(box.w*img.naturalWidth)), sh=Math.max(1,Math.round(box.h*img.naturalHeight));
    const c=document.createElement('canvas'); c.width=sw; c.height=sh;
    const ctx=c.getContext('2d');
    if(mime==='image/jpeg'){ctx.fillStyle='#fff';ctx.fillRect(0,0,sw,sh);}
    ctx.drawImage(img,sx,sy,sw,sh,0,0,sw,sh);
    const blob=await canvasToBlob(c,mime,0.95);
    download(blob,fileName.replace(/\.[^.]+$/,'')+'-crop.'+EXT[mime]);
    toast('已裁剪并下载');
  };
});

/* ============ 图片旋转 / 翻转 ============ */
L.register('img-rotate', root=>{
  let files=[];
  root.innerHTML=`
    ${dropHTML('拖入图片，或点击选择','支持多选，可批量旋转或翻转并打包 ZIP','image/*')}
    <div class="filelist" id="list"></div>
    <div class="panel" id="ctrl" style="display:none;margin-top:18px">
      <h2><span class="n">1</span>选择操作</h2>
      <div class="btn-row">
        <button class="btn primary" data-op="cw">↻ 顺时针 90°</button>
        <button class="btn primary" data-op="ccw">↺ 逆时针 90°</button>
        <button class="btn primary" data-op="flip180">⇅ 旋转 180°</button>
      </div>
      <div class="btn-row">
        <button class="btn" data-op="flipH">⇄ 水平翻转</button>
        <button class="btn" data-op="flipV">⇅ 垂直翻转</button>
        <button class="btn" id="clear">清空</button>
      </div>
      <div class="hint">每次操作独立生成新文件，可连续点击不同方向产出多个版本</div>
      <div id="result"></div>
    </div>`;
  const input=$('#file',root),drop=$('#drop',root),list=$('#list',root),ctrl=$('#ctrl',root);
  function renderList(){
    list.innerHTML=files.map((f,i)=>`<div class="fileitem"><span>🔃</span><span class="fn">${esc(f.name)}</span><span class="sz">${fmtSize(f.size)}</span><button class="x" data-i="${i}">✕</button></div>`).join('');
    $$('.x',list).forEach(b=>b.onclick=()=>{files.splice(+b.dataset.i,1);renderList();});
    ctrl.style.display=files.length?'block':'none';
  }
  bindDrop(drop,input,fs=>{files=files.concat(fs.filter(f=>f.type.startsWith('image/')));renderList();});
  $$('[data-op]',root).forEach(btn=>btn.onclick=async()=>{
    if(!files.length)return;
    const op=btn.dataset.op, res=$('#result',root);
    const tag={cw:'cw90',ccw:'ccw90',flip180:'180',flipH:'flipH',flipV:'flipV'}[op];
    const rows=[],failed=[];
    for(let i=0;i<files.length;i++){
      const f=files[i]; res.innerHTML=`<div class="empty">处理中… (${i+1}/${files.length}) ${esc(f.name)}</div>`;
      let c=null;
      try{
        const im=await loadImageFile(f);
        const w=im.naturalWidth,h=im.naturalHeight;
        c=document.createElement('canvas'); const ctx=c.getContext('2d');
        if(op==='cw'){c.width=h;c.height=w;ctx.translate(h,0);ctx.rotate(Math.PI/2);}
        else if(op==='ccw'){c.width=h;c.height=w;ctx.translate(0,w);ctx.rotate(-Math.PI/2);}
        else if(op==='flip180'){c.width=w;c.height=h;ctx.translate(w,h);ctx.rotate(Math.PI);}
        else if(op==='flipH'){c.width=w;c.height=h;ctx.translate(w,0);ctx.scale(-1,1);}
        else {c.width=w;c.height=h;ctx.translate(0,h);ctx.scale(1,-1);}
        ctx.drawImage(im,0,0);
        const mime=safeMime(f.type==='image/png'?'image/png':'image/jpeg');
        const blob=await canvasToBlob(c,mime,0.95);
        rows.push({name:f.name.replace(/\.[^.]+$/,'')+'-'+tag+'.'+(EXT[blob.type]||EXT[mime]),blob});
      }catch(e){failed.push(`${f.name}: ${e.message||'旋转失败'}`);}
      finally{ if(c)c.width=c.height=0; }
    }
    batchResult(res,rows,failed,'localtools-rotated.zip');
  });
  $('#clear',root).onclick=()=>{files=[];renderList();$('#result',root).innerHTML='';};
});

/* ============ 图片加水印 ============ */
L.register('img-watermark', root=>{
  let files=[];
  root.innerHTML=`
    ${dropHTML('拖入图片，或点击选择','支持多选，文字水印支持中文，批量 ZIP','image/*')}
    <div class="filelist" id="list"></div>
    <div class="panel" id="ctrl" style="display:none;margin-top:18px">
      <h2><span class="n">1</span>水印设置</h2>
      <div class="row">
        <div class="field-wrap"><label class="field">水印文字</label><input type="text" id="text" value="© LocalTools" placeholder="输入水印文字"></div>
        <div class="field-wrap"><label class="field">位置</label><select id="pos">
          <option value="br">右下角</option><option value="bl">左下角</option>
          <option value="tr">右上角</option><option value="tl">左上角</option>
          <option value="center">正中央</option><option value="tile">平铺</option>
        </select></div>
      </div>
      <div class="row">
        <div class="field-wrap"><label class="field">透明度 <span id="av" style="color:var(--accent)">35</span>%</label><input type="range" id="alpha" min="5" max="100" value="35"></div>
        <div class="field-wrap"><label class="field">字号 <span id="sv" style="color:var(--accent)">4</span>%</label><input type="range" id="size" min="2" max="12" value="4"></div>
        <div class="field-wrap"><label class="field">颜色</label><select id="color">
          <option value="#ffffff">白色</option><option value="#000000">黑色</option><option value="#ff4444">红色</option>
        </select></div>
      </div>
      <div class="btn-row"><button class="btn primary" id="run">添加水印</button><button class="btn" id="clear">清空</button></div>
      <div id="result"></div>
    </div>`;
  const input=$('#file',root),drop=$('#drop',root),list=$('#list',root),ctrl=$('#ctrl',root);
  function renderList(){
    list.innerHTML=files.map((f,i)=>`<div class="fileitem"><span>💧</span><span class="fn">${esc(f.name)}</span><span class="sz">${fmtSize(f.size)}</span><button class="x" data-i="${i}">✕</button></div>`).join('');
    $$('.x',list).forEach(b=>b.onclick=()=>{files.splice(+b.dataset.i,1);renderList();});
    ctrl.style.display=files.length?'block':'none';
  }
  bindDrop(drop,input,fs=>{files=files.concat(fs.filter(f=>f.type.startsWith('image/')));renderList();});
  $('#alpha',root).oninput=e=>$('#av',root).textContent=e.target.value;
  $('#size',root).oninput=e=>$('#sv',root).textContent=e.target.value;
  function drawText(ctx,text,x,y){
    const color=$('#color',root).value;
    ctx.fillStyle=color;
    ctx.shadowColor=color==='#ffffff'?'rgba(0,0,0,.55)':'rgba(255,255,255,.55)';
    ctx.shadowBlur=4;
    ctx.fillText(text,x,y);
    ctx.shadowBlur=0;
  }
  $('#run',root).onclick=async()=>{
    if(!files.length)return;
    const text=$('#text',root).value.trim(); if(!text){toast('请输入水印文字');return;}
    const pos=$('#pos',root).value, alpha=+$('#alpha',root).value/100, pct=+$('#size',root).value/100;
    const res=$('#result',root); const rows=[],failed=[];
    for(let i=0;i<files.length;i++){
      const f=files[i]; res.innerHTML=`<div class="empty">处理中… (${i+1}/${files.length}) ${esc(f.name)}</div>`;
      let c=null;
      try{
        const im=await loadImageFile(f);
        const w=im.naturalWidth,h=im.naturalHeight;
        c=document.createElement('canvas');c.width=w;c.height=h;
        const ctx=c.getContext('2d'); ctx.drawImage(im,0,0);
        const fontSize=Math.max(12,Math.round(Math.min(w,h)*pct));
        ctx.font=`600 ${fontSize}px system-ui, "Microsoft YaHei", sans-serif`;
        ctx.globalAlpha=alpha;
        const m=Math.round(fontSize*0.6), tw=ctx.measureText(text).width;
        if(pos==='tile'){
          const stepX=Math.max(20,tw+m*4), stepY=Math.max(20,fontSize*3);
          ctx.save(); ctx.translate(w/2,h/2); ctx.rotate(-Math.PI/6);
          let count=0;
          for(let y=-h;y<h && count<400;y+=stepY) for(let x=-w;x<w && count<400;x+=stepX){drawText(ctx,text,x,y);count++;}
          ctx.restore();
        } else {
          const map={br:[w-m-tw,h-m],bl:[m,h-m],tr:[w-m-tw,m+fontSize],tl:[m,m+fontSize],
                     center:[(w-tw)/2,h/2+fontSize/3]};
          const [x,y]=map[pos]||map.br; drawText(ctx,text,x,y);
        }
        ctx.globalAlpha=1;
        const mime=safeMime(f.type==='image/png'?'image/png':'image/jpeg');
        const blob=await canvasToBlob(c,mime,0.95);
        rows.push({name:f.name.replace(/\.[^.]+$/,'')+'-wm.'+(EXT[blob.type]||EXT[mime]),blob});
      }catch(e){failed.push(`${f.name}: ${e.message||'添加水印失败'}`);}
      finally{ if(c)c.width=c.height=0; }
    }
    batchResult(res,rows,failed,'localtools-watermark.zip');
  };
  $('#clear',root).onclick=()=>{files=[];renderList();$('#result',root).innerHTML='';};
});

/* ============ 九宫格切图 ============ */
L.register('img-grid', root=>{
  let img=null,fileName='';
  root.innerHTML=`
    ${dropHTML('拖入一张图片，或点击选择','按行列均匀切割，导出 ZIP','image/*')}
    <div class="panel" id="ctrl" style="display:none;margin-top:18px">
      <h2><span class="n">1</span>切割设置</h2>
      <div class="row">
        <div class="field-wrap"><label class="field">切割布局</label><select id="layout">
          <option value="3x1">横向 3 格 (3×1)</option>
          <option value="1x3">纵向 3 格 (1×3)</option>
          <option value="2x2">四宫格 (2×2)</option>
          <option value="3x3" selected>九宫格 (3×3)</option>
          <option value="4x4">十六宫格 (4×4)</option>
        </select></div>
        <div class="field-wrap"><label class="field">输出格式</label><select id="fmt">${fmtOptions()}</select></div>
      </div>
      <div class="hint" id="info"></div>
      <div class="btn-row"><button class="btn primary" id="run">切割并打包 ZIP</button></div>
      <div id="result"></div>
    </div>`;
  const input=$('#file',root),drop=$('#drop',root),ctrl=$('#ctrl',root);
  window.__LT_PROBE__.then(()=>{ $('#fmt',root).innerHTML=fmtOptions(); });
  bindDrop(drop,input,async fs=>{
    const f=fs.find(x=>x.type.startsWith('image/')); if(!f)return;
    img=await loadImageFile(f); fileName=f.name;
    ctrl.style.display='block';
    $('#info',root).textContent=`原图 ${img.naturalWidth} × ${img.naturalHeight} px`;
  });
  $('#run',root).onclick=async()=>{
    if(!img)return;
    const [cols,rows]=$('#layout',root).value.split('x').map(Number);
    const mime=safeMime($('#fmt',root).value);
    const cw=Math.floor(img.naturalWidth/cols), ch=Math.floor(img.naturalHeight/rows);
    const res=$('#result',root), rowsOut=[], failed=[]; const total=cols*rows;
    for(let r=0;r<rows;r++) for(let c=0;c<cols;c++){
      const n=rowsOut.length+failed.length+1;
      res.innerHTML=`<div class="empty">切割中… (${n}/${total})</div>`;
      let cvs=null;
      try{
        cvs=document.createElement('canvas'); cvs.width=cw; cvs.height=ch;
        const ctx=cvs.getContext('2d');
        if(mime==='image/jpeg'){ctx.fillStyle='#fff';ctx.fillRect(0,0,cw,ch);}
        ctx.drawImage(img,c*cw,r*ch,cw,ch,0,0,cw,ch);
        const blob=await canvasToBlob(cvs,mime,0.95);
        rowsOut.push({name:`${fileName.replace(/\.[^.]+$/,'')}_${r+1}-${c+1}.${EXT[blob.type]||EXT[mime]}`,blob});
      }catch(e){failed.push(`第 ${r+1}-${c+1} 块: ${e.message||'切割失败'}`);}
      finally{ if(cvs)cvs.width=cvs.height=0; }
    }
    batchResult(res,rowsOut,failed,'localtools-grid.zip');
  };
});

/* 启动已移至最后一个工具脚本（assets/tools13.js）末尾，确保全部工具注册完成后再路由 */

})();
