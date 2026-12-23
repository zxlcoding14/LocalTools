/* LocalTools · 常用 PDF 工具扩展（浏览器本地运行，零上传） */
(function(){
'use strict';
const L = window.LT;
const {$, $$, esc, fmtSize, toast, download, bindDrop, dropHTML, readFileAsArrayBuffer, canvasToBlob} = L;
const pdfjs = window.pdfjsLib;
if(pdfjs && pdfjs.GlobalWorkerOptions) pdfjs.GlobalWorkerOptions.workerSrc = 'vendor/pdf.worker.min.js';

/* 解析页码表达式：1,3,5-7 -> [0,2,4,5,6] */
function parsePages(spec,total){
  const set=new Set();
  for(const part of String(spec||'').split(/[,，\s]+/)){
    if(!part) continue;
    const m=part.match(/^(\d+)\s*[-~]\s*(\d+)$/);
    if(m){
      let a=+m[1],b=+m[2]; if(a>b)[a,b]=[b,a];
      for(let i=Math.max(1,a);i<=Math.min(total,b);i++) set.add(i-1);
    }else if(/^\d+$/.test(part)){
      const n=+part; if(n>=1&&n<=total) set.add(n-1);
    }
  }
  return [...set].sort((a,b)=>a-b);
}
function isPdf(f){return f.type==='application/pdf'||/\.pdf$/i.test(f.name);}
function errBox(root,msg){$('#result',root).innerHTML=`<div class="note" style="color:var(--danger);background:color-mix(in srgb,var(--danger) 9%,transparent)">${esc(msg)}</div>`;}
function pdfjsDoc(bytes){
  if(!pdfjs) throw new Error('PDF 渲染引擎未加载');
  return pdfjs.getDocument({data:new Uint8Array(bytes)}).promise;
}
async function renderPageCanvas(doc,pageNo,scale,bgWhite){
  const page=await doc.getPage(pageNo);
  const vp=page.getViewport({scale});
  const c=document.createElement('canvas');
  c.width=Math.round(vp.width);c.height=Math.round(vp.height);
  const ctx=c.getContext('2d');
  if(bgWhite){ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);}
  await page.render({canvasContext:ctx,viewport:vp}).promise;
  return c;
}

/* ============ PDF 转图片 ============ */
L.register('pdf-to-image', root=>{
  let file=null;
  root.innerHTML=`
    ${dropHTML('拖入一个 PDF，或点击选择','每页导出为图片，可打包 ZIP','application/pdf,.pdf')}
    <div class="panel" id="ctrl" style="display:none;margin-top:18px">
      <h2><span class="n">1</span>导出设置</h2>
      <div class="hint" id="info"></div>
      <div class="row narrow" style="margin-top:12px">
        <div class="field-wrap"><label class="field">图片格式</label>
          <select id="fmt"><option value="image/png">PNG（无损）</option><option value="image/jpeg">JPG（体积小）</option></select></div>
        <div class="field-wrap"><label class="field">清晰度</label>
          <select id="dpi"><option value="96">96 DPI（屏幕）</option><option value="150" selected>150 DPI（常用）</option><option value="200">200 DPI（高清）</option></select></div>
      </div>
      <div class="btn-row"><button class="btn primary" id="run">转换全部页</button></div>
      <div id="result"></div>
    </div>`;
  const input=$('#file',root),drop=$('#drop',root),ctrl=$('#ctrl',root);
  bindDrop(drop,input,async fs=>{
    const f=fs.find(isPdf); if(!f){toast('请选择 PDF 文件');return;}
    file=f;
    try{
      const doc=await pdfjsDoc(await readFileAsArrayBuffer(f));
      $('#info',root).textContent=`${f.name} · 共 ${doc.numPages} 页 · ${fmtSize(f.size)}`;
      ctrl.style.display='block';$('#result',root).innerHTML='';
      await doc.destroy();
    }catch(e){toast('无法读取 PDF：'+e.message);}
  });
  $('#run',root).onclick=async()=>{
    if(!file)return;
    const fmt=$('#fmt',root).value,dpi=+$('#dpi',root).value,scale=dpi/72;
    const ext=fmt==='image/jpeg'?'jpg':'png';
    const res=$('#result',root);res.innerHTML='<div class="empty">渲染中，请稍候…</div>';
    try{
      const doc=await pdfjsDoc(await readFileAsArrayBuffer(file));
      const zip=new JSZip(),rows=[],base=file.name.replace(/\.pdf$/i,'');
      for(let i=1;i<=doc.numPages;i++){
        res.innerHTML=`<div class="empty">渲染中… (${i}/${doc.numPages})</div>`;
        const c=await renderPageCanvas(doc,i,scale,fmt==='image/jpeg');
        const blob=await canvasToBlob(c,fmt,0.92);
        c.width=c.height=0;
        const name=`${base}-p${String(i).padStart(2,'0')}.${ext}`;
        rows.push({name,blob});zip.file(name,blob);
      }
      await doc.destroy();
      res.innerHTML=`<div class="result"><div class="filelist">${rows.map((r,i)=>`<div class="fileitem"><span>🖼️</span><span class="fn">${esc(r.name)}</span><span class="sz">${fmtSize(r.blob.size)}</span><button class="btn sm" data-d="${i}">下载</button></div>`).join('')}</div>
        <div class="btn-row" style="margin-top:12px"><button class="btn primary" id="zipall">📦 打包下载全部 (${rows.length} 张)</button></div></div>`;
      $$('[data-d]',res).forEach(b=>b.onclick=()=>download(rows[+b.dataset.d].blob,rows[+b.dataset.d].name));
      $('#zipall',res).onclick=async()=>download(await zip.generateAsync({type:'blob'}),`${base}-images.zip`);
    }catch(e){errBox(root,'转换失败：'+e.message);}
  };
});

/* ============ PDF 压缩（有损） ============ */
L.register('pdf-compress', root=>{
  let file=null;
  root.innerHTML=`
    ${dropHTML('拖入一个 PDF，或点击选择','重编码压缩，显著减小体积','application/pdf,.pdf')}
    <div class="panel" id="ctrl" style="display:none;margin-top:18px">
      <div class="note" style="margin-bottom:14px">⚠️ <b>有损压缩</b>：每页会先渲染为图片再重新合成，文字与矢量将变为像素、不可选中搜索。适合扫描件、图片型 PDF。</div>
      <h2><span class="n">1</span>压缩设置</h2>
      <div class="hint" id="info"></div>
      <div class="row narrow" style="margin-top:12px">
        <div class="field-wrap"><label class="field">图片质量</label>
          <select id="q"><option value="0.85">高（0.85）</option><option value="0.7" selected>中（0.70）</option><option value="0.55">小（0.55）</option><option value="0.4">极小（0.40）</option></select></div>
        <div class="field-wrap"><label class="field">清晰度</label>
          <select id="dpi"><option value="96">96 DPI</option><option value="150" selected>150 DPI</option><option value="200">200 DPI</option></select></div>
      </div>
      <div class="btn-row"><button class="btn primary" id="run">开始压缩</button></div>
      <div id="result"></div>
    </div>`;
  const input=$('#file',root),drop=$('#drop',root),ctrl=$('#ctrl',root);
  bindDrop(drop,input,async fs=>{
    const f=fs.find(isPdf); if(!f){toast('请选择 PDF 文件');return;}
    file=f;
    try{
      const doc=await pdfjsDoc(await readFileAsArrayBuffer(f));
      $('#info',root).textContent=`${f.name} · ${doc.numPages} 页 · 原体积 ${fmtSize(f.size)}`;
      ctrl.style.display='block';$('#result',root).innerHTML='';
      await doc.destroy();
    }catch(e){toast('无法读取 PDF：'+e.message);}
  });
  $('#run',root).onclick=async()=>{
    if(!file)return;
    const q=+$('#q',root).value,dpi=+$('#dpi',root).value,scale=dpi/72;
    const res=$('#result',root);res.innerHTML='<div class="empty">压缩中，请稍候…</div>';
    try{
      const doc=await pdfjsDoc(await readFileAsArrayBuffer(file));
      const out=await PDFLib.PDFDocument.create();
      for(let i=1;i<=doc.numPages;i++){
        res.innerHTML=`<div class="empty">压缩中… (${i}/${doc.numPages})</div>`;
        const c=await renderPageCanvas(doc,i,scale,true);
        const blob=await canvasToBlob(c,'image/jpeg',q);
        const img=await out.embedJpg(await blob.arrayBuffer());
        const page=out.addPage([c.width,c.height]);
        page.drawImage(img,{x:0,y:0,width:c.width,height:c.height});
        c.width=c.height=0;
      }
      await doc.destroy();
      const bytes=await out.save({useObjectStreams:true});
      const newBlob=new Blob([bytes],{type:'application/pdf'});
      const pct=Math.round((1-newBlob.size/file.size)*100);
      res.innerHTML=`<div class="result"><div class="note privacy" style="margin-bottom:12px">✅ ${fmtSize(file.size)} → ${fmtSize(newBlob.size)}${pct>0?`（减小 ${pct}%）`:'（体积未减小，建议调低质量或清晰度）'}</div><button class="btn primary" id="dl">⬇️ 下载压缩后的 PDF</button></div>`;
      $('#dl',res).onclick=()=>download(newBlob,file.name.replace(/\.pdf$/i,'')+'-compressed.pdf');
    }catch(e){errBox(root,'压缩失败：'+e.message);}
  };
});

/* ============ PDF 旋转 ============ */
L.register('pdf-rotate', root=>{
  let file=null,pdf=null,pages=0;
  root.innerHTML=`
    ${dropHTML('拖入一个 PDF，或点击选择','批量旋转页面方向','application/pdf,.pdf')}
    <div class="panel" id="ctrl" style="display:none;margin-top:18px">
      <h2><span class="n">1</span>旋转设置</h2>
      <div class="hint" id="info"></div>
      <div class="row narrow" style="margin-top:12px">
        <div class="field-wrap"><label class="field">旋转角度（顺时针）</label>
          <select id="angle"><option value="90">90°</option><option value="180">180°</option><option value="270">270°</option></select></div>
        <div class="field-wrap"><label class="field">应用范围</label>
          <select id="scope"><option value="all">全部页面</option><option value="custom">指定页码</option></select></div>
      </div>
      <div class="row narrow" id="pageRow" style="display:none"><div class="field-wrap"><label class="field">页码（如 1,3,5-7）</label><input type="text" id="pages" placeholder="留空则全部"></div></div>
      <div class="btn-row"><button class="btn primary" id="run">应用旋转</button></div>
      <div id="result"></div>
    </div>`;
  const input=$('#file',root),drop=$('#drop',root),ctrl=$('#ctrl',root);
  bindDrop(drop,input,async fs=>{
    const f=fs.find(isPdf); if(!f){toast('请选择 PDF 文件');return;}
    file=f;
    try{
      pdf=await PDFLib.PDFDocument.load(await readFileAsArrayBuffer(f));
      pages=pdf.getPageCount();
      $('#info',root).textContent=`${f.name} · 共 ${pages} 页`;
      ctrl.style.display='block';$('#result',root).innerHTML='';
    }catch(e){toast('无法读取 PDF：'+e.message);}
  });
  $('#scope',root).onchange=()=>{$('#pageRow',root).style.display=$('#scope',root).value==='custom'?'flex':'none';};
  $('#run',root).onclick=async()=>{
    if(!pdf)return;
    const angle=+$('#angle',root).value;
    const scope=$('#scope',root).value;
    const idx=scope==='custom'?parsePages($('#pages',root).value,pages):pdf.getPageIndices();
    if(!idx.length){toast('未匹配到有效页码');return;}
    try{
      for(const i of idx){
        const p=pdf.getPage(i);
        p.setRotation(PDFLib.degrees((p.getRotation().angle+angle)%360));
      }
      const blob=new Blob([await pdf.save()],{type:'application/pdf'});
      $('#result',root).innerHTML=`<div class="result"><div class="note privacy" style="margin-bottom:12px">✅ 已旋转 ${idx.length} 页（${angle}°）</div><button class="btn primary" id="dl">⬇️ 下载 rotated.pdf</button></div>`;
      $('#dl',root).onclick=()=>download(blob,file.name.replace(/\.pdf$/i,'')+'-rotated.pdf');
    }catch(e){errBox(root,'旋转失败：'+e.message);}
  };
});

/* ============ PDF 删除页面 ============ */
L.register('pdf-delete', root=>{
  let file=null,pdf=null,pages=0;
  root.innerHTML=`
    ${dropHTML('拖入一个 PDF，或点击选择','按页码删除，保留其余页面','application/pdf,.pdf')}
    <div class="panel" id="ctrl" style="display:none;margin-top:18px">
      <h2><span class="n">1</span>选择要删除的页</h2>
      <div class="hint" id="info"></div>
      <div class="row narrow" style="margin-top:12px"><div class="field-wrap"><label class="field">页码（逗号分隔，支持范围，如 2,5-7）</label><input type="text" id="pages" placeholder="例如 2,5-7"></div></div>
      <div class="btn-row"><button class="btn primary" id="run">删除所选页</button></div>
      <div id="result"></div>
    </div>`;
  const input=$('#file',root),drop=$('#drop',root),ctrl=$('#ctrl',root);
  bindDrop(drop,input,async fs=>{
    const f=fs.find(isPdf); if(!f){toast('请选择 PDF 文件');return;}
    file=f;
    try{
      pdf=await PDFLib.PDFDocument.load(await readFileAsArrayBuffer(f));
      pages=pdf.getPageCount();
      $('#info',root).textContent=`${f.name} · 共 ${pages} 页`;
      ctrl.style.display='block';$('#result',root).innerHTML='';
    }catch(e){toast('无法读取 PDF：'+e.message);}
  });
  $('#run',root).onclick=async()=>{
    if(!pdf)return;
    const idx=parsePages($('#pages',root).value,pages);
    if(!idx.length){toast('请先输入有效页码');return;}
    if(idx.length>=pages){toast('不能删除全部页面');return;}
    try{
      for(let k=idx.length-1;k>=0;k--) pdf.removePage(idx[k]);
      const blob=new Blob([await pdf.save()],{type:'application/pdf'});
      $('#result',root).innerHTML=`<div class="result"><div class="note privacy" style="margin-bottom:12px">✅ 已删除 ${idx.length} 页，剩余 ${pdf.getPageCount()} 页</div><button class="btn primary" id="dl">⬇️ 下载 PDF</button></div>`;
      $('#dl',root).onclick=()=>download(blob,file.name.replace(/\.pdf$/i,'')+'-trimmed.pdf');
    }catch(e){errBox(root,'删除失败：'+e.message);}
  };
});

/* ============ PDF 添加水印（支持中文） ============ */
L.register('pdf-watermark', root=>{
  let file=null,pdf=null,pages=0;
  root.innerHTML=`
    ${dropHTML('拖入一个 PDF，或点击选择','叠加文字水印，支持中文','application/pdf,.pdf')}
    <div class="panel" id="ctrl" style="display:none;margin-top:18px">
      <h2><span class="n">1</span>水印设置</h2>
      <div class="hint" id="info"></div>
      <div class="row narrow" style="margin-top:12px">
        <div class="field-wrap"><label class="field">水印文字</label><input type="text" id="text" value="仅供个人使用" placeholder="输入水印内容"></div>
        <div class="field-wrap"><label class="field">透明度</label>
          <select id="opacity"><option value="0.08">很淡 (8%)</option><option value="0.15" selected>淡 (15%)</option><option value="0.25">适中 (25%)</option><option value="0.4">明显 (40%)</option></select></div>
      </div>
      <div class="btn-row"><button class="btn primary" id="run">添加水印</button></div>
      <div id="result"></div>
    </div>`;
  const input=$('#file',root),drop=$('#drop',root),ctrl=$('#ctrl',root);
  bindDrop(drop,input,async fs=>{
    const f=fs.find(isPdf); if(!f){toast('请选择 PDF 文件');return;}
    file=f;
    try{
      pdf=await PDFLib.PDFDocument.load(await readFileAsArrayBuffer(f));
      pages=pdf.getPageCount();
      $('#info',root).textContent=`${f.name} · 共 ${pages} 页`;
      ctrl.style.display='block';$('#result',root).innerHTML='';
    }catch(e){toast('无法读取 PDF：'+e.message);}
  });
  $('#run',root).onclick=async()=>{
    if(!pdf)return;
    const text=$('#text',root).value.trim();
    if(!text){toast('请输入水印文字');return;}
    const opacity=+$('#opacity',root).value;
    const res=$('#result',root);res.innerHTML='<div class="empty">处理中…</div>';
    try{
      /* 用 canvas 绘制水印，天然支持中文，无需嵌入字体文件 */
      const c=document.createElement('canvas');c.width=900;c.height=300;
      const ctx=c.getContext('2d');
      ctx.translate(450,150);ctx.rotate(-Math.PI/7);
      ctx.font='bold 56px "PingFang SC","Microsoft YaHei",sans-serif';
      ctx.textAlign='center';ctx.textBaseline='middle';
      ctx.fillStyle=`rgba(120,120,120,${opacity})`;
      ctx.fillText(text,0,0);
      const blob=await canvasToBlob(c,'image/png');
      const wm=await pdf.embedPng(await blob.arrayBuffer());
      for(let i=0;i<pages;i++){
        const p=pdf.getPage(i);const {width,height}=p.getSize();
        const w=Math.min(width,height)*0.55, h=w*300/900;
        p.drawImage(wm,{x:(width-w)/2,y:(height-h)/2,width:w,height:h});
      }
      const out=new Blob([await pdf.save()],{type:'application/pdf'});
      res.innerHTML=`<div class="result"><div class="note privacy" style="margin-bottom:12px">✅ 已为 ${pages} 页添加水印</div><button class="btn primary" id="dl">⬇️ 下载 watermarked.pdf</button></div>`;
      $('#dl',res).onclick=()=>download(out,file.name.replace(/\.pdf$/i,'')+'-watermarked.pdf');
    }catch(e){errBox(root,'添加水印失败：'+e.message);}
  };
});

/* ============ PDF 提取文字 ============ */
L.register('pdf-text', root=>{
  let file=null;
  root.innerHTML=`
    ${dropHTML('拖入一个 PDF，或点击选择','提取可复制文本，导出 TXT','application/pdf,.pdf')}
    <div class="panel" id="ctrl" style="display:none;margin-top:18px">
      <h2><span class="n">1</span>提取结果</h2>
      <div class="hint" id="info"></div>
      <div class="btn-row" style="margin-top:12px"><button class="btn primary" id="run">提取文字</button><button class="btn" id="copy">复制</button><button class="btn" id="dl">下载 TXT</button></div>
      <textarea id="out" readonly class="empty" style="margin-top:12px;min-height:240px">提取结果将显示在这里</textarea>
    </div>`;
  const input=$('#file',root),drop=$('#drop',root),ctrl=$('#ctrl',root);
  bindDrop(drop,input,async fs=>{
    const f=fs.find(isPdf); if(!f){toast('请选择 PDF 文件');return;}
    file=f;
    try{
      const doc=await pdfjsDoc(await readFileAsArrayBuffer(f));
      $('#info',root).textContent=`${f.name} · 共 ${doc.numPages} 页`;
      ctrl.style.display='block';$('#result',root).innerHTML='';
      $('#out',root).value='提取结果将显示在这里';$('#out',root).classList.add('empty');
      await doc.destroy();
    }catch(e){toast('无法读取 PDF：'+e.message);}
  });
  $('#run',root).onclick=async()=>{
    if(!file)return;
    const out=$('#out',root);out.value='提取中…';
    try{
      const doc=await pdfjsDoc(await readFileAsArrayBuffer(file));
      const parts=[];
      for(let i=1;i<=doc.numPages;i++){
        const page=await doc.getPage(i);
        const content=await page.getTextContent();
        parts.push(`—— 第 ${i} 页 ——\n`+content.items.map(it=>it.str).join(' '));
      }
      await doc.destroy();
      out.value=parts.join('\n\n');out.classList.remove('empty');
    }catch(e){out.value='提取失败：'+e.message;}
  };
  $('#copy',root).onclick=async()=>{
    if($('#out',root).classList.contains('empty')){toast('请先提取文字');return;}
    await navigator.clipboard.writeText($('#out',root).value);toast('已复制');
  };
  $('#dl',root).onclick=()=>{
    if($('#out',root).classList.contains('empty')){toast('请先提取文字');return;}
    download(new Blob([$('#out',root).value],{type:'text/plain;charset=utf-8'}),file.name.replace(/\.pdf$/i,'')+'.txt');
  };
});

/* 启动由 tools4.js 末尾统一触发 */

})();
