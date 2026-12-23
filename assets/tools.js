/* LocalTools · 各工具实现（全部浏览器本地运行） */
(function(){
'use strict';
const L = window.LT;
const {$, $$, esc, fmtSize, toast, loadImage, loadImageFile, download, canvasToBlob, bindDrop, dropHTML, readFileAsDataURL, batchResult} = L;

/* ---------- 浏览器编码能力动态探测 ----------
 * canvas.toBlob 遇到不支持的格式会静默回退成 PNG，
 * 必须实际编码 1×1 像素并校验 blob.type，才能给出可靠的格式选项。
 */
const FORMAT_LIST = [
  ['image/png','PNG'], ['image/jpeg','JPG'], ['image/webp','WebP'],
  ['image/bmp','BMP'], ['image/avif','AVIF']
];
const EXT_MAP = {'image/png':'png','image/jpeg':'jpg','image/webp':'webp','image/bmp':'bmp','image/avif':'avif'};
const ENCODE_SUPPORT = {};
function canEncode(mime){
  const c=document.createElement('canvas'); c.width=c.height=1;
  return new Promise(res=>{
    try{ c.toBlob(b=>res(!!b && b.type===mime), mime, 0.8); }
    catch(e){ res(false); }
  });
}
/* 全局仅探测一次，供后续工具复用 */
window.__LT_ENCODE_SUPPORT__ = ENCODE_SUPPORT;
window.__LT_PROBE__ = window.__LT_PROBE__ || Promise.all(
  FORMAT_LIST.map(async ([m])=>{ ENCODE_SUPPORT[m] = await canEncode(m); })
).then(()=>ENCODE_SUPPORT);
function formatOptions(defaultMime){
  return FORMAT_LIST.filter(([m])=>ENCODE_SUPPORT[m]).map(([m,label])=>
    `<option value="${m}"${m===defaultMime?' selected':''}>${label}</option>`).join('');
}
function supportedMime(preferred){
  for(const m of preferred){ if(ENCODE_SUPPORT[m]) return m; }
  return FORMAT_LIST.find(([m])=>ENCODE_SUPPORT[m])?.[0] || 'image/png';
}

/* 解析目标大小：200 / 200K / 200KB / 1M / 0.5MB / 512B，默认单位 KB */
function parseSize(str){
  const s=String(str||'').trim().toLowerCase().replace(/[,，\s]/g,'');
  const m=s.match(/^(\d*\.?\d+)(b|k|kb|m|mb|g|gb)?$/);
  if(!m) return 0;
  const n=parseFloat(m[1]);
  const u=m[2]||'k';
  const mul=u==='b'?1:(u==='k'||u==='kb')?1024:(u==='m'||u==='mb')?1048576:1073741824;
  return Math.round(n*mul);
}
/* 指定目标体积压缩：二分质量 + 必要时等比降分辨率，尽量逼近且不超过目标大小 */
async function compressToTarget(img,fmt,targetBytes,orig){
  /* 原图已达标且格式一致：直接复用，避免二次损失画质 */
  if(orig && orig.size<=targetBytes && (orig.type||'').toLowerCase()===fmt){
    return {blob:orig,scale:1,quality:null,untouched:true};
  }
  const W=img.naturalWidth,H=img.naturalHeight;
  function makeCanvas(w,h){
    const c=document.createElement('canvas');
    c.width=Math.max(1,Math.round(w)); c.height=Math.max(1,Math.round(h));
    const ctx=c.getContext('2d');
    if(fmt==='image/jpeg'){ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);}
    ctx.drawImage(img,0,0,c.width,c.height);
    return c;
  }
  if(fmt==='image/png'||fmt==='image/bmp'){
    /* PNG/BMP 无损，质量参数无效，二分缩放比例逼近目标 */
    let a=0.05,b=1,ok=null,last=null;
    for(let k=0;k<9;k++){
      const s=(a+b)/2, c=makeCanvas(W*s,H*s);
      try{
        const blob=await canvasToBlob(c,fmt,1);
        last={blob,scale:s,quality:null};
        if(blob.size<=targetBytes){ok={blob,scale:s,quality:null};a=s;}
        else b=s;
      }finally{ c.width=c.height=0; }
    }
    return ok||last;
  }
  let scale=1,best=null,rounds=0;
  while(rounds++<8){
    const c=makeCanvas(W*scale,H*scale);
    try{
      const hi=0.98,lo=0.05;
      const first=await canvasToBlob(c,fmt,hi);
      if(first.size<=targetBytes) return {blob:first,scale,quality:hi};
      let a=lo,b=hi,ok=null;
      for(let k=0;k<8;k++){
        const q=(a+b)/2;
        const blob=await canvasToBlob(c,fmt,q);
        if(blob.size<=targetBytes){ok={blob,quality:q};a=q;}
        else b=q;
      }
      if(ok) return {blob:ok.blob,scale,quality:ok.quality};
      const minBlob=await canvasToBlob(c,fmt,lo);
      if(!best||minBlob.size<best.blob.size) best={blob:minBlob,scale,quality:lo};
    }finally{ c.width=c.height=0; }
    scale*=0.8;
    if(Math.round(W*scale)<16||Math.round(H*scale)<16) break;
  }
  return best; /* 极端情况下无法压到目标，返回能达到的最小体积 */
}
function extOf(mime){
  return mime==='image/jpeg'?'jpg':mime==='image/webp'?'webp':mime==='image/bmp'?'bmp':mime==='image/avif'?'avif':'png';
}

/* ============ 图片压缩 ============ */
L.register('img-compress', root=>{
  let files=[];
  root.innerHTML = `
    ${dropHTML('拖入图片，或点击选择','支持 JPG / PNG / WebP / BMP，可多选','image/*')}
    <div class="filelist" id="list"></div>
    <div class="panel" id="ctrl" style="display:none;margin-top:18px">
      <h2><span class="n">1</span>压缩设置</h2>
      <div class="row">
        <div class="field-wrap"><label class="field">压缩模式</label>
          <select id="mode">
            <option value="quality">按质量压缩</option>
            <option value="target">指定目标大小</option>
          </select>
        </div>
        <div class="field-wrap"><label class="field">输出格式</label>
          <select id="fmt"><option value="image/jpeg">JPG</option><option value="image/webp">WebP</option><option value="image/png">PNG</option></select>
        </div>
        <div class="field-wrap" id="qWrap"><label class="field">质量 <span id="qv" style="color:var(--accent)">80</span>%</label>
          <input type="range" id="q" min="10" max="95" value="80">
        </div>
      </div>
      <div class="row" id="targetRow" style="display:none">
        <div class="field-wrap"><label class="field">目标大小（每张）</label>
          <input type="text" id="target" value="200K" placeholder="如 200K / 1M / 0.5MB">
          <div class="hint" id="targetHint">输入数字默认按 KB 计算；支持 K/KB、M/MB，逐张独立控制</div>
        </div>
        <div class="field-wrap"><label class="field">快捷预设</label>
          <div class="btn-row" id="presets">
            <button class="btn sm" type="button" data-size="100K">100K</button>
            <button class="btn sm" type="button" data-size="200K">200K</button>
            <button class="btn sm" type="button" data-size="500K">500K</button>
            <button class="btn sm" type="button" data-size="1M">1M</button>
          </div>
        </div>
      </div>
      <div class="btn-row">
        <button class="btn primary" id="run">压缩全部</button>
        <button class="btn" id="clear">清空</button>
      </div>
      <div id="result"></div>
    </div>`;
  const input=$('#file',root), drop=$('#drop',root), list=$('#list',root), ctrl=$('#ctrl',root);
  const modeSel=$('#mode',root), qWrap=$('#qWrap',root), targetRow=$('#targetRow',root), targetInp=$('#target',root), fmtSel=$('#fmt',root);
  function syncMode(){
    const isTarget=modeSel.value==='target';
    qWrap.style.display=isTarget?'none':'block';
    targetRow.style.display=isTarget?'flex':'none';
    const hint=$('#targetHint',root);
    if(isTarget && fmtSel.value==='image/png'){
      hint.textContent='PNG 无损，主要通过缩小分辨率控制体积；想要更小体积建议选 JPG 或 WebP';
    }else{
      hint.textContent='输入数字默认按 KB 计算；支持 K/KB、M/MB，逐张独立控制';
    }
  }
  modeSel.onchange=syncMode;
  fmtSel.onchange=syncMode;
  $$('#presets button',root).forEach(b=>b.onclick=()=>{targetInp.value=b.dataset.size;});
  function renderList(){
    list.innerHTML = files.map((f,i)=>`<div class="fileitem"><span>🖼️</span><span class="fn">${esc(f.name)}</span><span class="sz">${fmtSize(f.size)}</span><button class="x" data-i="${i}">✕</button></div>`).join('');
    $$('.x',list).forEach(b=>b.onclick=()=>{files.splice(+b.dataset.i,1);renderList();});
    ctrl.style.display = files.length?'block':'none';
  }
  bindDrop(drop,input,fs=>{files=files.concat(fs.filter(f=>f.type.startsWith('image/')));renderList();});
  $('#run',root).onclick = async()=>{
    const fmt=fmtSel.value, q=+$('#q',root).value/100, mode=modeSel.value;
    let targetBytes=0;
    if(mode==='target'){
      targetBytes=parseSize(targetInp.value);
      if(targetBytes<1024){toast('请输入有效的目标大小，如 200K 或 1M');return;}
    }
    L.clearPreviewURLs(); L.closeCompare();
    const res=$('#result',root); res.innerHTML='<div class="empty">处理中… (0/'+files.length+')</div>';
    const rows=[],failed=[],missed=[]; let totalIn=0,totalOut=0;
    for(let idx=0;idx<files.length;idx++){
      const f=files[idx];
      res.innerHTML=`<div class="empty">处理中… (${idx+1}/${files.length}) ${esc(f.name)}</div>`;
      let c=null;
      try{
        const img=await loadImageFile(f);
        let blob,scale=1;
        if(mode==='target'){
          const out=await compressToTarget(img,fmt,targetBytes,f);
          if(!out||!out.blob) throw new Error('无法在限定迭代内完成压缩');
          blob=out.blob; scale=out.scale||1;
          if(blob.size>targetBytes) missed.push(`${f.name}（最低可到 ${fmtSize(blob.size)}）`);
        }else{
          c=document.createElement('canvas'); c.width=img.naturalWidth;c.height=img.naturalHeight;
          const ctx=c.getContext('2d');
          if(fmt==='image/jpeg'){ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);}
          ctx.drawImage(img,0,0);
          blob=await canvasToBlob(c,fmt,q);
        }
        const actual=blob.type||fmt;
        const name=f.name.replace(/\.[^.]+$/,'')+'-min.'+extOf(actual);
        rows.push({name,blob,orig:f,inSize:f.size,outSize:blob.size,scale});
        totalIn+=f.size;totalOut+=blob.size;
      }catch(err){
        failed.push(`${f.name}: ${err.message||'处理失败'}`);
      }finally{
        if(c){c.width=c.height=0;}
      }
    }
    const pct=totalIn?((1-totalOut/totalIn)*100).toFixed(1):0;
    const failHTML=failed.length?`<div class="note" style="margin-bottom:12px;color:var(--danger)">⚠️ ${failed.length} 张处理失败：<br>${failed.map(esc).join('<br>')}</div>`:'';
    const missHTML=missed.length?`<div class="note" style="margin-bottom:12px;color:var(--warn)">⚠️ 以下图片无法压到 ${fmtSize(targetBytes)} 以内（已取最小体积，可换 JPG/WebP 或降低目标）：<br>${missed.map(esc).join('<br>')}</div>`:'';
    rows.forEach(r=>{r.url=L.makeThumbURL(r.blob);});
    res.innerHTML = `<div class="result">
      ${failHTML}${missHTML}
      ${rows.length?`<div class="note privacy" style="margin-bottom:12px">✅ 完成：${rows.length} 张图片，合计 <b>${fmtSize(totalIn)} → ${fmtSize(totalOut)}</b>，节省 <b>${pct}%</b>${mode==='target'?` · 目标 <b>${fmtSize(targetBytes)}</b>/张`:''}</div>
      <div class="filelist">${rows.map((r,i)=>`<div class="fileitem"><img class="thumb" src="${r.url}" data-p="${i}" alt="预览" title="点击对比原图与压缩后"><span class="fn">${esc(r.name)}</span><span class="sz">${fmtSize(r.inSize)} → ${fmtSize(r.outSize)}${mode==='target'&&r.scale<0.999?` (${Math.round(r.scale*100)}%)`:''}</span><button class="btn sm" data-p="${i}">预览</button><button class="btn sm" data-d="${i}">下载</button></div>`).join('')}</div>
      ${rows.length>1?`<div class="btn-row" style="margin-top:12px"><button class="btn primary" id="zipall">📦 打包全部下载 (ZIP)</button></div>`:''}`:''}
    </div>`;
    $$('[data-d]',res).forEach(b=>b.onclick=()=>download(rows[+b.dataset.d].blob,rows[+b.dataset.d].name));
    $$('[data-p]',res).forEach(b=>b.onclick=()=>{
      const r=rows[+b.dataset.p];
      L.openCompare({before:r.orig,after:r.blob,title:r.name,
        beforeLabel:fmtSize(r.inSize),afterLabel:fmtSize(r.outSize),
        info:`体积 ${fmtSize(r.inSize)} → ${fmtSize(r.outSize)}，节省 ${Math.max(0,(1-r.outSize/r.inSize)*100).toFixed(1)}%`});
    });
    const zipBtn=$('#zipall',res);
    if(zipBtn) zipBtn.onclick=async()=>{ await zipDownload(rows,'localtools-compressed.zip'); };
  };
  $('#q',root).oninput=e=>$('#qv',root).textContent=e.target.value;
  $('#clear',root).onclick=()=>{L.clearPreviewURLs();L.closeCompare();files=[];renderList();$('#result',root).innerHTML='';};
  syncMode();
});

/* ============ 图片格式转换 ============ */
L.register('img-convert', root=>{
  let files=[];
  root.innerHTML = `
    ${dropHTML('拖入图片，或点击选择','支持常见图片格式','image/*')}
    <div class="filelist" id="list"></div>
    <div class="panel" id="ctrl" style="display:none;margin-top:18px">
      <h2><span class="n">1</span>转换为</h2>
      <div class="row narrow"><div class="field-wrap"><label class="field">目标格式</label>
        <select id="fmt"><option value="">检测浏览器支持中…</option></select>
      </div></div>
      <div class="hint" id="fmtHint">仅显示当前浏览器可实际编码的格式</div>
      <div class="btn-row"><button class="btn primary" id="run">转换全部</button><button class="btn" id="clear">清空</button></div>
      <div id="result"></div>
    </div>`;
  const input=$('#file',root),drop=$('#drop',root),list=$('#list',root),ctrl=$('#ctrl',root),fmtSel=$('#fmt',root);
  window.__LT_PROBE__.then(()=>{
    const def=supportedMime(['image/webp','image/jpeg','image/png']);
    fmtSel.innerHTML=formatOptions(def);
    $('#fmtHint',root).textContent=`当前浏览器支持 ${fmtSel.options.length} 种输出格式（PNG/JPG/WebP 跨浏览器可靠，其余视浏览器而定）`;
    window.LT_I18N?.refresh();
  });
  function renderList(){
    list.innerHTML=files.map((f,i)=>`<div class="fileitem"><span>🖼️</span><span class="fn">${esc(f.name)}</span><span class="sz">${fmtSize(f.size)}</span><button class="x" data-i="${i}">✕</button></div>`).join('');
    $$('.x',list).forEach(b=>b.onclick=()=>{files.splice(+b.dataset.i,1);renderList();});
    ctrl.style.display=files.length?'block':'none';
  }
  bindDrop(drop,input,fs=>{files=files.concat(fs.filter(f=>f.type.startsWith('image/')));renderList();});
  $('#run',root).onclick=async()=>{
    const fmt=fmtSel.value; if(!fmt || !ENCODE_SUPPORT[fmt]){toast('请等待格式检测完成');return;}
    const res=$('#result',root); const ext=EXT_MAP[fmt]; const rows=[],failed=[];
    for(let i=0;i<files.length;i++){
      const f=files[i]; res.innerHTML=`<div class="empty">转换中… (${i+1}/${files.length}) ${esc(f.name)}</div>`;
      let c=null;
      try{
        const img=await loadImageFile(f);
        c=document.createElement('canvas');c.width=img.naturalWidth;c.height=img.naturalHeight;
        const ctx=c.getContext('2d');
        if(fmt==='image/jpeg'){ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);}
        ctx.drawImage(img,0,0);
        const blob=await canvasToBlob(c,fmt,0.92);
        const actual=blob.type||fmt;
        rows.push({name:f.name.replace(/\.[^.]+$/,'')+'.'+(EXT_MAP[actual]||ext),blob});
      }catch(e){failed.push(`${f.name}: ${e.message||'转换失败'}`);}
      finally{ if(c)c.width=c.height=0; }
    }
    batchResult(res,rows,failed,'localtools-converted.zip');
  };
  $('#clear',root).onclick=()=>{files=[];renderList();$('#result',root).innerHTML='';};
});

/* ============ 图片缩放 ============ */
L.register('img-resize', root=>{
  let files=[],img=null;
  root.innerHTML=`
    ${dropHTML('拖入图片，或点击选择','支持多选，可批量缩放并打包 ZIP','image/*')}
    <div class="filelist" id="list"></div>
    <div class="panel" id="ctrl" style="display:none;margin-top:18px">
      <h2><span class="n">1</span>缩放设置</h2>
      <div class="row">
        <div class="field-wrap"><label class="field">宽度 (px)</label><input type="number" id="w" min="1"></div>
        <div class="field-wrap"><label class="field">高度 (px)</label><input type="number" id="h" min="1"></div>
        <div class="field-wrap"><label class="field">缩放比例</label><select id="scale"><option value="1">原始</option><option value="0.5">50%</option><option value="0.25">25%</option><option value="2">200%</option><option value="custom">自定义尺寸</option></select></div>
        <div class="field-wrap"><label class="field">输出格式</label><select id="fmt"><option value="auto">保持原格式</option></select></div>
      </div>
      <label class="switch"><input type="checkbox" id="keep" checked> 保持宽高比</label>
      <div class="hint" id="dims"></div>
      <div class="btn-row"><button class="btn primary" id="run">缩放全部</button><button class="btn" id="clear">清空</button></div>
      <div class="preview" id="pv" style="display:none"><figure><figcaption>首张原图</figcaption><img id="orig"></figure><figure><figcaption>首张结果</figcaption><canvas id="out"></canvas></figure></div>
      <div id="result"></div>
    </div>`;
  const input=$('#file',root),drop=$('#drop',root),ctrl=$('#ctrl',root),list=$('#list',root),fmtSel=$('#fmt',root);
  window.__LT_PROBE__.then(()=>{ fmtSel.innerHTML='<option value="auto">保持原格式</option>'+formatOptions(); });
  function renderList(){
    list.innerHTML=files.map((f,i)=>`<div class="fileitem"><span>📐</span><span class="fn">${esc(f.name)}</span><span class="sz">${fmtSize(f.size)}</span><button class="x" data-i="${i}">✕</button></div>`).join('');
    $$('.x',list).forEach(b=>b.onclick=()=>{files.splice(+b.dataset.i,1);renderList();});
    ctrl.style.display = files.length?'block':'none';
  }
  bindDrop(drop,input,async fs=>{
    files=files.concat(fs.filter(f=>f.type.startsWith('image/'))); renderList();
    if(!img && files.length){
      img=await loadImageFile(files[0]);
      $('#w',root).value=img.naturalWidth; $('#h',root).value=img.naturalHeight;
      $('#dims',root).textContent=`首张原始尺寸：${img.naturalWidth} × ${img.naturalHeight} px（比例模式按各自尺寸计算，自定义尺寸则统一输出）`;
      $('#orig',root).src=img.src; $('#pv',root).style.display='grid';
    }
  });
  $('#scale',root).onchange=e=>{
    if(!img)return; const v=e.target.value;
    if(v==='custom')return;
    const s=+v; $('#w',root).value=Math.round(img.naturalWidth*s); $('#h',root).value=Math.round(img.naturalHeight*s);
  };
  $('#w',root).oninput=()=>{if($('#keep',root).checked&&img){$('#h',root).value=Math.round(img.naturalHeight*(+$('#w',root).value/img.naturalWidth));}};
  $('#h',root).oninput=()=>{if($('#keep',root).checked&&img){$('#w',root).value=Math.round(img.naturalWidth*(+$('#h',root).value/img.naturalHeight));}};
  $('#run',root).onclick=async()=>{
    if(!files.length)return;
    const scaleVal=$('#scale',root).value, customW=+$('#w',root).value, customH=+$('#h',root).value;
    const wantFmt=fmtSel.value; const res=$('#result',root); const rows=[],failed=[];
    for(let i=0;i<files.length;i++){
      const f=files[i]; res.innerHTML=`<div class="empty">处理中… (${i+1}/${files.length}) ${esc(f.name)}</div>`;
      let c=null;
      try{
        const im=await loadImageFile(f);
        const w = scaleVal==='custom' ? (customW||im.naturalWidth) : Math.max(1,Math.round(im.naturalWidth*(+scaleVal)));
        const h = scaleVal==='custom' ? (customH||im.naturalHeight) : Math.max(1,Math.round(im.naturalHeight*(+scaleVal)));
        c=document.createElement('canvas'); c.width=w; c.height=h;
        const ctx=c.getContext('2d');
        let mime = wantFmt==='auto' ? (f.type==='image/png'?'image/png':'image/jpeg') : wantFmt;
        if(!ENCODE_SUPPORT[mime]) mime=supportedMime(['image/png','image/jpeg']);
        if(mime==='image/jpeg'){ctx.fillStyle='#fff';ctx.fillRect(0,0,w,h);}
        ctx.drawImage(im,0,0,w,h);
        const blob=await canvasToBlob(c,mime,0.92);
        const actual=blob.type||mime;
        rows.push({name:f.name.replace(/\.[^.]+$/,'')+'-resized.'+(EXT_MAP[actual]||'png'),blob});
        if(rows.length===1){const pv=$('#out',root);pv.width=w;pv.height=h;pv.getContext('2d').drawImage(im,0,0,w,h);}
      }catch(e){failed.push(`${f.name}: ${e.message||'缩放失败'}`);}
      finally{ if(c)c.width=c.height=0; }
    }
    batchResult(res,rows,failed,'localtools-resized.zip',`✅ 完成：${rows.length} 张图片。`);
  };
  $('#clear',root).onclick=()=>{files=[];img=null;renderList();$('#result',root).innerHTML='';$('#pv',root).style.display='none';};
});

/* ============ 去除 EXIF ============ */
L.register('img-exif', root=>{
  let files=[];
  root.innerHTML=`
    ${dropHTML('拖入图片，或点击选择','重新编码以清除 EXIF / GPS / 相机信息','image/*')}
    <div class="filelist" id="list"></div>
    <div class="btn-row" id="acts" style="display:none;margin-top:16px"><button class="btn primary" id="run">清除并下载全部</button><button class="btn" id="clear">清空</button></div>
    <div id="result"></div>`;
  const input=$('#file',root),drop=$('#drop',root),list=$('#list',root),acts=$('#acts',root);
  function renderList(){
    list.innerHTML=files.map((f,i)=>`<div class="fileitem"><span>🔒</span><span class="fn">${esc(f.name)}</span><span class="sz">${fmtSize(f.size)}</span><button class="x" data-i="${i}">✕</button></div>`).join('');
    $$('.x',list).forEach(b=>b.onclick=()=>{files.splice(+b.dataset.i,1);renderList();});
    acts.style.display=files.length?'flex':'none';
  }
  bindDrop(drop,input,fs=>{files=files.concat(fs.filter(f=>f.type.startsWith('image/')));renderList();});
  $('#run',root).onclick=async()=>{
    const res=$('#result',root);const rows=[],failed=[];
    for(let i=0;i<files.length;i++){
      const f=files[i]; res.innerHTML=`<div class="empty">处理中… (${i+1}/${files.length}) ${esc(f.name)}</div>`;
      let c=null;
      try{
        const img=await loadImageFile(f);
        c=document.createElement('canvas');c.width=img.naturalWidth;c.height=img.naturalHeight;
        c.getContext('2d').drawImage(img,0,0);
        const png=f.type==='image/png';
        const blob=await canvasToBlob(c,png?'image/png':'image/jpeg',0.95);
        const ext=(blob.type||(png?'image/png':'image/jpeg'))==='image/png'?'png':'jpg';
        rows.push({name:f.name.replace(/\.[^.]+$/,'')+'-clean.'+ext,blob});
      }catch(e){failed.push(`${f.name}: ${e.message||'清除失败'}`);}
      finally{ if(c)c.width=c.height=0; }
    }
    batchResult(res,rows,failed,'localtools-clean.zip',`✅ 已清除元数据并重新编码（${rows.length} 张）。`);
  };
  $('#clear',root).onclick=()=>{files=[];renderList();$('#result',root).innerHTML='';};
});

/* PDF 与程序员工具见 tools2.js */

})();
