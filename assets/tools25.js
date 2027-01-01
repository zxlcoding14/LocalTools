/* LocalTools · HTML / Markdown 转 PDF 与长图 */
(function(){
'use strict';
const L=window.LT;
const {$,esc,fmtSize,toast,download,dropHTML,bindDrop,outName,canvasToBlob,readFileAsArrayBuffer}=L;
const T=s=>window.LT_I18N?window.LT_I18N.t(s):s;

function loadHtmlDeps(){
  return Promise.all([
    L.loadVendor('vendor/marked.min.js',()=>!!(window.marked&&window.marked.parse)),
    L.loadVendor('vendor/purify.min.js',()=>typeof window.DOMPurify?.sanitize==='function'),
    L.loadVendor('vendor/html2canvas.min.js',()=>typeof window.html2canvas==='function')
  ]);
}

const DOC_CSS=`box-sizing:border-box;background:#fff;color:#1f2937;line-height:1.75;word-wrap:break-word;
font-family:system-ui,-apple-system,"Segoe UI","Microsoft YaHei",sans-serif`;
const DOC_RULES=`<style>
  .h2p-doc{box-sizing:border-box;background:#fff;color:#1f2937;line-height:1.75;word-wrap:break-word;font-family:system-ui,-apple-system,"Segoe UI","Microsoft YaHei",sans-serif}
  .h2p-doc *{box-sizing:border-box}
  .h2p-doc h1,.h2p-doc h2,.h2p-doc h3,.h2p-doc h4{line-height:1.35;margin:1.3em 0 .55em;color:#111827}
  .h2p-doc h1{font-size:2em;border-bottom:1px solid #e5e7eb;padding-bottom:.3em}
  .h2p-doc h2{font-size:1.5em} .h2p-doc h3{font-size:1.2em}
  .h2p-doc p,.h2p-doc ul,.h2p-doc ol,.h2p-doc blockquote{margin:.7em 0}
  .h2p-doc ul,.h2p-doc ol{padding-left:1.6em}
  .h2p-doc pre{background:#f3f4f6;padding:12px 14px;border-radius:8px;overflow:hidden;white-space:pre-wrap;word-break:break-word}
  .h2p-doc code{font-family:ui-monospace,Consolas,monospace;background:#f3f4f6;padding:2px 5px;border-radius:4px;font-size:.9em}
  .h2p-doc pre code{background:none;padding:0}
  .h2p-doc blockquote{margin:1em 0;padding:.3em 1em;border-left:3px solid #d1d5db;color:#6b7280;background:#f9fafb}
  .h2p-doc table{border-collapse:collapse;width:100%;margin:1em 0}
  .h2p-doc th,.h2p-doc td{border:1px solid #e5e7eb;padding:7px 10px;text-align:left}
  .h2p-doc th{background:#f9fafb;font-weight:600}
  .h2p-doc img{max-width:100%;height:auto}
  .h2p-doc a{color:#2563eb;text-decoration:none}
  .h2p-doc hr{border:0;border-top:1px solid #e5e7eb;margin:1.6em 0}
</style>`;

function safeHtml(raw){
  let html=window.DOMPurify.sanitize(raw,{ADD_ATTR:['target']});
  return html.replace(/<a\s/g,'<a target="_blank" rel="noopener noreferrer" ');
}

/* 在目标高度附近寻找接近纯白的水平线，避免把文字从中间切开 */
function findBreak(canvas,maxY,minY,scale){
  const step=Math.max(2,Math.round(2*scale));
  const xStep=Math.max(8,Math.round(8*scale));
  const ctx=canvas.getContext('2d',{willReadFrequently:true});
  for(let y=maxY;y>=minY;y-=step){
    const row=ctx.getImageData(0,y,canvas.width,1).data;
    let bright=true;
    for(let x=0;x<canvas.width;x+=xStep){
      const i=x*4;
      if(row[i]<248||row[i+1]<248||row[i+2]<248){bright=false;break;}
    }
    if(bright)return y;
  }
  return maxY;
}

L.register('html-to-pdf',root=>{
  let mode='md',sourceName='';
  root.innerHTML=`
    <div class="panel">
      <h2><span class="n">1</span>${T('输入内容')}</h2>
      <div class="btn-row" style="margin-bottom:12px">
        <button type="button" class="btn primary" id="modeMd">${T('Markdown')}</button>
        <button type="button" class="btn" id="modeHtml">${T('HTML')}</button>
      </div>
      ${dropHTML(T('拖入 .md / .html / .txt 文件，或点击选择，也可直接在下方粘贴'),T('仅使用本地图片（Data URL）可离线渲染；外部图片受浏览器安全策略限制'),'.md,.markdown,.html,.htm,.txt,text/markdown,text/html,text/plain')}
      <textarea id="src" rows="10" data-no-i18n placeholder="${T('在此粘贴 Markdown 或 HTML 内容')}" style="width:100%;margin-top:12px"></textarea>
    </div>
    <div class="panel" style="margin-top:18px">
      <h2><span class="n">2</span>${T('排版设置')}</h2>
      <div class="row">
        <div class="field-wrap"><label class="field">${T('内容宽度')}</label><select id="width"><option value="794">${T('A4 宽度（794px）')}</option><option value="1080">${T('宽屏（1080px）')}</option></select></div>
        <div class="field-wrap"><label class="field">${T('正文字号')}</label><select id="fs"><option value="14">14px</option><option value="16" selected>16px</option><option value="18">18px</option></select></div>
        <div class="field-wrap"><label class="field">${T('PDF 页边距')}</label><select id="margin"><option value="12">${T('小边距')}</option><option value="24" selected>${T('中边距')}</option><option value="36">${T('大边距')}</option></select></div>
      </div>
      <div class="btn-row" style="margin-top:14px">
        <button class="btn primary" id="run">${T('生成预览')}</button>
        <button class="btn" id="pdf">${T('导出 PDF')}</button>
        <button class="btn" id="png">${T('导出长图 PNG')}</button>
      </div>
      <div id="res"></div>
    </div>
    <div class="panel" style="margin-top:18px">
      <h2><span class="n">3</span>${T('预览与导出')}</h2>
      <div id="preview" data-no-i18n style="max-height:520px;overflow:auto;padding:20px;background:var(--surface-2);border:1px solid var(--border);border-radius:10px"></div>
    </div>`;

  const src=$('#src',root),preview=$('#preview',root),res=$('#res',root);
  const setMode=m=>{
    mode=m;
    $('#modeMd',root).classList.toggle('primary',m==='md');
    $('#modeHtml',root).classList.toggle('primary',m==='html');
  };
  $('#modeMd',root).onclick=()=>setMode('md');
  $('#modeHtml',root).onclick=()=>setMode('html');
  bindDrop($('#drop',root),$('#file',root),async fs=>{
    const f=fs[0];if(!f)return;
    sourceName=f.name;
    src.value=await f.text();
    await render();
  });
  src.addEventListener('input',()=>{if(src.dataset.bound)return;});

  function bodyHtml(){
    const raw=src.value||'';
    if(mode==='html')return safeHtml(raw);
    window.marked.setOptions({breaks:true,gfm:true});
    return safeHtml(window.marked.parse(raw));
  }

  function docNode(width,fs){
    const d=document.createElement('div');
    d.className='h2p-doc';
    d.setAttribute('data-no-i18n','');
    d.style.cssText=`position:fixed;left:-10000px;top:0;width:${width}px;padding:44px 48px;font-size:${fs}px;${DOC_CSS}`;
    d.innerHTML=bodyHtml();
    document.body.appendChild(d);
    return d;
  }

  async function renderCanvas(){
    if(!(src.value||'').trim()){toast(T('请先输入内容'));return null;}
    res.innerHTML=`<div class="note">${T('正在渲染…')}</div>`;
    try{ await loadHtmlDeps(); }
    catch(e){ res.innerHTML=`<div class="note" style="color:var(--danger)">${esc(T('渲染失败：')+(e.message||''))}</div>`; return null; }
    const width=Number($('#width',root).value),fs=Number($('#fs',root).value);
    const node=docNode(width,fs);
    try{
      const canvas=await window.html2canvas(node,{
        backgroundColor:'#fff',scale:2,logging:false,useCORS:false,
        scrollX:0,scrollY:0,windowWidth:width+40
      });
      return canvas;
    }catch(e){
      res.innerHTML=`<div class="note" style="color:var(--danger)">${esc(T('渲染失败：')+(e.message||''))}</div>`;
      return null;
    }finally{node.remove();}
  }

  async function render(){
    if(!(src.value||'').trim()){preview.innerHTML='';res.innerHTML='';return;}
    try{ await loadHtmlDeps(); }
    catch(e){ res.innerHTML=`<div class="note" style="color:var(--danger)">${esc(T('渲染失败：')+(e.message||''))}</div>`; return; }
    const width=Number($('#width',root).value),fs=Number($('#fs',root).value);
    preview.innerHTML=`<div class="h2p-doc" style="width:${width}px;max-width:100%;padding:24px 28px;font-size:${fs}px;margin:0 auto;background:#fff;box-shadow:0 2px 10px rgba(0,0,0,.08)">${bodyHtml()}</div>`;
    res.innerHTML=`<div class="note privacy">${T('预览已就绪')} · ${width}px · ${fs}px</div>`;
  }

  function baseName(){return sourceName||(mode==='html'?'document.html':'document.md');}

  $('#run',root).onclick=render;

  $('#png',root).onclick=async()=>{
    const canvas=await renderCanvas();if(!canvas)return;
    const blob=await canvasToBlob(canvas,'image/png');
    res.innerHTML=`<div class="note privacy">✅ ${T('已生成长图')} · ${canvas.width} × ${canvas.height} px · ${fmtSize(blob.size)}</div>`;
    download(blob,outName(baseName(),'html-to-pdf-long')+'.png');
  };

  $('#pdf',root).onclick=async()=>{
    const canvas=await renderCanvas();if(!canvas)return;
    res.innerHTML=`<div class="note">${T('正在生成 PDF…')}</div>`;
    try{
      const blob=await canvasToBlob(canvas,'image/png');
      const pngBytes=new Uint8Array(await blob.arrayBuffer());
      const pdf=await PDFLib.PDFDocument.create();
      const img=await pdf.embedPng(pngBytes);
      const PW=PDFLib.PageSizes.A4[0],PH=PDFLib.PageSizes.A4[1];
      const margin=Number($('#margin',root).value);
      const availW=PW-margin*2,availH=PH-margin*2;
      const availPx=Math.max(1,Math.floor(availH*canvas.width/availW));
      let y=0,pages=0;
      while(y<canvas.height){
        const end=Math.min(y+availPx,canvas.height);
        const cut=end<canvas.height?findBreak(canvas,end,Math.max(y+Math.round(availPx*0.5),y+20),2):end;
        const sh=cut-y;
        const page=pdf.addPage([PW,PH]);
        const dh=sh*availW/canvas.width;
        page.drawImage(img,{x:margin,y:PH-margin-dh,width:availW,height:dh});
        y=cut;pages++;
      }
      const out=await pdf.save();
      const pdfBlob=new Blob([out],{type:'application/pdf'});
      res.innerHTML=`<div class="note privacy">✅ ${T('已生成 PDF')} · ${pages} ${T('页')} · ${fmtSize(pdfBlob.size)}</div>`;
      download(pdfBlob,outName(baseName(),'html-to-pdf')+'.pdf');
    }catch(e){
      res.innerHTML=`<div class="note" style="color:var(--danger)">${esc(T('渲染失败：')+(e.message||''))}</div>`;
    }
  };
});

window.LT.boot();
})();
