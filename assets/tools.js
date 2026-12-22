/* LocalTools · 各工具实现（全部浏览器本地运行） */
(function(){
'use strict';
const L = window.LT;
const {$, $$, esc, fmtSize, toast, loadImage, download, canvasToBlob, bindDrop, dropHTML, readFileAsDataURL} = L;

/* ============ 图片压缩 ============ */
L.register('img-compress', root=>{
  let files=[];
  root.innerHTML = `
    ${dropHTML('拖入图片，或点击选择','支持 JPG / PNG / WebP / BMP，可多选','image/*')}
    <div class="filelist" id="list"></div>
    <div class="panel" id="ctrl" style="display:none;margin-top:18px">
      <h2><span class="n">1</span>压缩设置</h2>
      <div class="row">
        <div class="field-wrap"><label class="field">输出格式</label>
          <select id="fmt"><option value="image/jpeg">JPG</option><option value="image/webp">WebP</option><option value="image/png">PNG</option></select>
        </div>
        <div class="field-wrap"><label class="field">质量 <span id="qv" style="color:var(--accent)">80</span>%</label>
          <input type="range" id="q" min="10" max="95" value="80">
        </div>
      </div>
      <div class="btn-row">
        <button class="btn primary" id="run">压缩全部</button>
        <button class="btn" id="clear">清空</button>
      </div>
      <div id="result"></div>
    </div>`;
  const input=$('#file',root), drop=$('#drop',root), list=$('#list',root), ctrl=$('#ctrl',root);
  function renderList(){
    list.innerHTML = files.map((f,i)=>`<div class="fileitem"><span>🖼️</span><span class="fn">${esc(f.name)}</span><span class="sz">${fmtSize(f.size)}</span><button class="x" data-i="${i}">✕</button></div>`).join('');
    $$('.x',list).forEach(b=>b.onclick=()=>{files.splice(+b.dataset.i,1);renderList();});
    ctrl.style.display = files.length?'block':'none';
  }
  bindDrop(drop,input,fs=>{files=files.concat(fs.filter(f=>f.type.startsWith('image/')));renderList();});
  $('#run',root).onclick = async()=>{
    const fmt=$('#fmt',root).value, q=+$('#q',root).value/100;
    const res=$('#result',root); res.innerHTML='<div class="empty">处理中…</div>';
    const rows=[]; let totalIn=0,totalOut=0;
    for(const f of files){
      const url=await readFileAsDataURL(f); const img=await loadImage(url);
      const c=document.createElement('canvas'); c.width=img.naturalWidth;c.height=img.naturalHeight;
      const ctx=c.getContext('2d');
      if(fmt==='image/jpeg'){ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);}
      ctx.drawImage(img,0,0);
      const blob=await canvasToBlob(c,fmt,q);
      const ext=fmt==='image/jpeg'?'jpg':fmt==='image/webp'?'webp':'png';
      const name=f.name.replace(/\.[^.]+$/,'')+'-min.'+ext;
      rows.push({name,blob,inSize:f.size,outSize:blob.size});
      totalIn+=f.size;totalOut+=blob.size;
    }
    const pct=totalIn?((1-totalOut/totalIn)*100).toFixed(1):0;
    res.innerHTML = `<div class="result">
      <div class="note privacy" style="margin-bottom:12px">✅ 完成：${files.length} 张图片，合计 <b>${fmtSize(totalIn)} → ${fmtSize(totalOut)}</b>，节省 <b>${pct}%</b></div>
      <div class="filelist">${rows.map((r,i)=>`<div class="fileitem"><span class="fn">${esc(r.name)}</span><span class="sz">${fmtSize(r.inSize)} → ${fmtSize(r.outSize)}</span><button class="btn sm" data-d="${i}">下载</button></div>`).join('')}</div>
      ${rows.length>1?`<div class="btn-row" style="margin-top:12px"><button class="btn primary" id="zipall">📦 打包全部下载 (ZIP)</button></div>`:''}
    </div>`;
    $$('[data-d]',res).forEach(b=>b.onclick=()=>download(rows[+b.dataset.d].blob,rows[+b.dataset.d].name));
    const zipBtn=$('#zipall',res);
    if(zipBtn) zipBtn.onclick=async()=>{
      toast('正在打包…'); const zip=new JSZip();
      rows.forEach(r=>zip.file(r.name,r.blob));
      const b=await zip.generateAsync({type:'blob'}); download(b,'localtools-compressed.zip');
    };
  };
  $('#q',root).oninput=e=>$('#qv',root).textContent=e.target.value;
  $('#clear',root).onclick=()=>{files=[];renderList();$('#result',root).innerHTML='';};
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
        <select id="fmt"><option value="image/png">PNG</option><option value="image/jpeg">JPG</option><option value="image/webp">WebP</option><option value="image/bmp">BMP</option></select>
      </div></div>
      <div class="btn-row"><button class="btn primary" id="run">转换全部</button><button class="btn" id="clear">清空</button></div>
      <div id="result"></div>
    </div>`;
  const input=$('#file',root),drop=$('#drop',root),list=$('#list',root),ctrl=$('#ctrl',root);
  function renderList(){
    list.innerHTML=files.map((f,i)=>`<div class="fileitem"><span>🖼️</span><span class="fn">${esc(f.name)}</span><span class="sz">${fmtSize(f.size)}</span><button class="x" data-i="${i}">✕</button></div>`).join('');
    $$('.x',list).forEach(b=>b.onclick=()=>{files.splice(+b.dataset.i,1);renderList();});
    ctrl.style.display=files.length?'block':'none';
  }
  bindDrop(drop,input,fs=>{files=files.concat(fs.filter(f=>f.type.startsWith('image/')));renderList();});
  $('#run',root).onclick=async()=>{
    const fmt=$('#fmt',root).value; const res=$('#result',root); res.innerHTML='<div class="empty">转换中…</div>';
    const extMap={'image/png':'png','image/jpeg':'jpg','image/webp':'webp','image/bmp':'bmp'};
    const ext=extMap[fmt]; const rows=[];
    for(const f of files){
      const img=await loadImage(await readFileAsDataURL(f));
      const c=document.createElement('canvas');c.width=img.naturalWidth;c.height=img.naturalHeight;
      const ctx=c.getContext('2d');
      if(fmt==='image/jpeg'){ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);}
      ctx.drawImage(img,0,0);
      const blob=await canvasToBlob(c,fmt,0.92);
      rows.push({name:f.name.replace(/\.[^.]+$/,'')+'.'+ext,blob});
    }
    res.innerHTML=`<div class="result"><div class="filelist">${rows.map((r,i)=>`<div class="fileitem"><span class="fn">${esc(r.name)}</span><span class="sz">${fmtSize(r.blob.size)}</span><button class="btn sm" data-d="${i}">下载</button></div>`).join('')}</div>
      ${rows.length>1?`<div class="btn-row" style="margin-top:12px"><button class="btn primary" id="zipall">📦 打包下载 (ZIP)</button></div>`:''}</div>`;
    $$('[data-d]',res).forEach(b=>b.onclick=()=>download(rows[+b.dataset.d].blob,rows[+b.dataset.d].name));
    const z=$('#zipall',res); if(z)z.onclick=async()=>{const zip=new JSZip();rows.forEach(r=>zip.file(r.name,r.blob));download(await zip.generateAsync({type:'blob'}),'localtools-converted.zip');};
  };
  $('#clear',root).onclick=()=>{files=[];renderList();$('#result',root).innerHTML='';};
});

/* ============ 图片缩放 ============ */
L.register('img-resize', root=>{
  let file=null,img=null;
  root.innerHTML=`
    ${dropHTML('拖入一张图片，或点击选择','单次处理一张','image/*')}
    <div class="panel" id="ctrl" style="display:none;margin-top:18px">
      <h2><span class="n">1</span>缩放设置</h2>
      <div class="row">
        <div class="field-wrap"><label class="field">宽度 (px)</label><input type="number" id="w" min="1"></div>
        <div class="field-wrap"><label class="field">高度 (px)</label><input type="number" id="h" min="1"></div>
        <div class="field-wrap"><label class="field">缩放比例</label><select id="scale"><option value="1">原始</option><option value="0.5">50%</option><option value="0.25">25%</option><option value="2">200%</option><option value="custom">自定义尺寸</option></select></div>
      </div>
      <label class="switch"><input type="checkbox" id="keep" checked> 保持宽高比</label>
      <div class="hint" id="dims"></div>
      <div class="btn-row"><button class="btn primary" id="run">缩放并下载</button></div>
      <div class="preview" id="pv" style="display:none"><figure><figcaption>原图</figcaption><img id="orig"></figure><figure><figcaption>结果</figcaption><canvas id="out"></canvas></figure></div>
    </div>`;
  const input=$('#file',root),drop=$('#drop',root),ctrl=$('#ctrl',root);
  bindDrop(drop,input,async fs=>{
    file=fs[0]; img=await loadImage(await readFileAsDataURL(file));
    ctrl.style.display='block'; $('#w',root).value=img.naturalWidth; $('#h',root).value=img.naturalHeight;
    $('#dims',root).textContent=`原始尺寸：${img.naturalWidth} × ${img.naturalHeight} px`;
    $('#orig',root).src=img.src; $('#pv',root).style.display='grid';
  });
  $('#scale',root).onchange=e=>{
    if(!img)return; const v=e.target.value;
    if(v==='custom')return;
    const s=+v; $('#w',root).value=Math.round(img.naturalWidth*s); $('#h',root).value=Math.round(img.naturalHeight*s);
  };
  $('#keep',root).onchange=()=>{};
  $('#w',root).oninput=()=>{if($('#keep',root).checked&&img){$('#h',root).value=Math.round(img.naturalHeight*(+$('#w',root).value/img.naturalWidth));}};
  $('#h',root).oninput=()=>{if($('#keep',root).checked&&img){$('#w',root).value=Math.round(img.naturalWidth*(+$('#h',root).value/img.naturalHeight));}};
  $('#run',root).onclick=async()=>{
    if(!img)return; const w=+$('#w',root).value||img.naturalWidth,h=+$('#h',root).value||img.naturalHeight;
    const c=$('#out',root);c.width=w;c.height=h;c.getContext('2d').drawImage(img,0,0,w,h);
    const blob=await canvasToBlob(c,file.type==='image/png'?'image/png':'image/jpeg',0.92);
    const ext=file.type==='image/png'?'png':'jpg';
    download(blob,file.name.replace(/\.[^.]+$/,'')+'-resized.'+ext); toast('已缩放并下载');
  };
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
    const res=$('#result',root);res.innerHTML='<div class="empty">处理中…</div>';const rows=[];
    for(const f of files){
      const img=await loadImage(await readFileAsDataURL(f));
      const c=document.createElement('canvas');c.width=img.naturalWidth;c.height=img.naturalHeight;
      c.getContext('2d').drawImage(img,0,0);
      const png=f.type==='image/png';
      const blob=await canvasToBlob(c,png?'image/png':'image/jpeg',0.95);
      rows.push({name:f.name.replace(/\.[^.]+$/,'')+'-clean.'+(png?'png':'jpg'),blob});
    }
    res.innerHTML=`<div class="result"><div class="note privacy" style="margin-bottom:12px">✅ 已清除元数据并重新编码（${rows.length} 张）。</div><div class="filelist">${rows.map((r,i)=>`<div class="fileitem"><span class="fn">${esc(r.name)}</span><span class="sz">${fmtSize(r.blob.size)}</span><button class="btn sm" data-d="${i}">下载</button></div>`).join('')}</div></div>`;
    $$('[data-d]',res).forEach(b=>b.onclick=()=>download(rows[+b.dataset.d].blob,rows[+b.dataset.d].name));
  };
  $('#clear',root).onclick=()=>{files=[];renderList();$('#result',root).innerHTML='';};
});

/* PDF 与程序员工具见 tools2.js */

})();
