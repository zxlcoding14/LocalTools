/* LocalTools · PDF 与 Office 互转（全部浏览器本地运行，零上传） */
(function(){
'use strict';
const L=window.LT;
const {$,$$,esc,fmtSize,toast,download,bindDrop,dropHTML,readFileAsArrayBuffer,canvasToBlob,loadVendor}=L;
const pdfjs=window.pdfjsLib;
if(pdfjs && pdfjs.GlobalWorkerOptions) pdfjs.GlobalWorkerOptions.workerSrc='vendor/pdf.worker.min.js';

const PDF_MIME='application/pdf';
const DOCX_MIME='application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const XLSX_MIME='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const isPdf=f=>f.type===PDF_MIME||/\.pdf$/i.test(f.name);
const isWord=f=>/\.docx$/i.test(f.name)||f.type===DOCX_MIME;
const isExcel=f=>/\.(xlsx|xls|csv)$/i.test(f.name)||f.type===XLSX_MIME||/spreadsheet|excel|csv/i.test(f.type);
function errBox(root,msg){$('#result',root).innerHTML=`<div class="note" style="color:var(--danger);background:color-mix(in srgb,var(--danger) 9%,transparent)">⚠️ ${esc(msg)}</div>`;}
function pdfjsDoc(bytes){return pdfjs.getDocument({data:new Uint8Array(bytes)}).promise;}
function setProgress(res,text){res.innerHTML=`<div class="empty">${esc(text)}</div>`;}

/* 从 PDF 页面提取文本行（按基线 y 聚类，行内按 x 排序并补英文空格） */
async function extractPageLines(doc,pageNo){
  const page=await doc.getPage(pageNo);
  const tc=await page.getTextContent();
  const items=tc.items.filter(it=>it.str && it.str.trim() && it.transform);
  const sorted=items.slice().sort((a,b)=>b.transform[5]-a.transform[5]||a.transform[4]-b.transform[4]);
  const groups=[]; let cur=null;
  for(const it of sorted){
    const y=it.transform[5],h=it.height||10;
    if(!cur || Math.abs(cur.y-y)>Math.max(3,h*0.45)){cur={y,height:h,items:[]};groups.push(cur);}
    cur.items.push(it);
    if(h>cur.height)cur.height=h;
  }
  groups.sort((a,b)=>b.y-a.y);
  return groups.map(g=>{
    g.items.sort((a,b)=>a.transform[4]-b.transform[4]);
    let text='',prev=null;
    for(const it of g.items){
      if(prev){
        const gap=it.transform[4]-(prev.transform[4]+(prev.width||0));
        const ascii=/^[\x20-\x7e]/.test(it.str)&&/^[\x20-\x7e]/.test(prev.str.slice(-1));
        if(gap>2&&ascii)text+=' ';
      }
      text+=it.str;prev=it;
    }
    return {text:text.trim(),height:g.height,items:g.items};
  }).filter(l=>l.text);
}
/* 按 x 间隙把一行文本拆成表格列 */
function splitColumns(items){
  const sorted=items.slice().sort((a,b)=>a.transform[4]-b.transform[4]);
  const cols=[];let cur=[],lastEnd=null;
  for(const it of sorted){
    const x=it.transform[4],w=it.width||0;
    if(lastEnd!==null&&x-lastEnd>12){cols.push(cur.join(''));cur=[];}
    cur.push(it.str);lastEnd=Math.max(lastEnd||0,x+w);
  }
  cols.push(cur.join(''));
  return cols;
}
/* 将单个大 canvas 或已分页的 canvas 数组转成 PDF（A4 比例） */
async function canvasToPdf(input,onSlice,renderScale=2){
  const pageW=794*renderScale,pageH=1123*renderScale;
  const pages=Array.isArray(input)?input:[];
  if(!Array.isArray(input)){
    for(let sy=0;sy<input.height;sy+=pageH){
      const sh=Math.min(pageH,input.height-sy),sw=Math.min(input.width,pageW);
      const slice=document.createElement('canvas');
      slice.width=pageW;slice.height=pageH;
      const ctx=slice.getContext('2d');
      ctx.fillStyle='#fff';ctx.fillRect(0,0,pageW,pageH);
      ctx.drawImage(input,0,sy,sw,sh,0,0,sw,sh);
      pages.push(slice);
    }
  }
  const pdf=await PDFLib.PDFDocument.create();
  for(let i=0;i<pages.length;i++){
    if(onSlice)onSlice(i+1,pages.length);
    const png=await canvasToBlob(pages[i],'image/png',1);
    const img=await pdf.embedPng(await png.arrayBuffer());
    const page=pdf.addPage([595.28,841.89]);
    page.drawImage(img,{x:0,y:0,width:595.28,height:841.89});
    pages[i].width=pages[i].height=0;
  }
  return new Blob([await pdf.save()],{type:PDF_MIME});
}
function visualLen(s){let n=0;for(const ch of s)n+=ch.charCodeAt(0)>255?2:1;return n;}
function resultBox(root,title,blob,filename,note){
  $('#result',root).innerHTML=`<div class="result">
    <div class="note privacy" style="margin-bottom:12px">✅ ${esc(title)}${note?` · ${esc(note)}`:''}</div>
    <button class="btn primary" id="dl">⬇️ 下载 ${esc(filename)}</button>
  </div>`;
  $('#dl',root).onclick=()=>download(blob,filename);
}

/* ============ PDF 转 Word ============ */
L.register('pdf-to-word',root=>{
  let file=null;
  root.innerHTML=`
    ${dropHTML('拖入一个 PDF，或点击选择','提取文本行与字号，生成可编辑 DOCX','application/pdf,.pdf')}
    <div class="panel" id="ctrl" style="display:none;margin-top:18px">
      <h2><span class="n">1</span>转换设置</h2>
      <div class="hint" id="info"></div>
      <div class="btn-row" style="margin-top:12px"><button class="btn primary" id="run">转换为 Word</button></div>
      <div id="result"></div>
    </div>`;
  const input=$('#file',root),drop=$('#drop',root),ctrl=$('#ctrl',root),res=$('#result',root);
  bindDrop(drop,input,async fs=>{
    const f=fs.find(isPdf);if(!f){toast('请选择 PDF 文件');return;}
    file=f;res.innerHTML='';
    try{const doc=await pdfjsDoc(await readFileAsArrayBuffer(f));$('#info',root).textContent=`${f.name} · 共 ${doc.numPages} 页`;}
    catch(e){toast('无法读取 PDF：'+e.message);return;}
    ctrl.style.display='block';
  });
  $('#run',root).onclick=async()=>{
    if(!file)return;
    res.innerHTML='<div class="empty">加载 DOCX 生成组件…</div>';
    try{
      await loadVendor('vendor/docx.iife.js',()=>!!(window.docx&&window.docx.Document));
      const D=window.docx,doc=await pdfjsDoc(await readFileAsArrayBuffer(file));
      const children=[];let chars=0;
      for(let p=1;p<=doc.numPages;p++){
        setProgress(res,`解析第 ${p}/${doc.numPages} 页…`);
        const lines=await extractPageLines(doc,p);
        if(p>1) children.push(new D.Paragraph({children:[],pageBreakBefore:true}));
        for(const ln of lines){
          chars+=ln.text.length;
          const size=Math.max(12,Math.min(72,Math.round(ln.height*1.5)));
          const heading=ln.height>=15&&ln.text.length<80;
          children.push(new D.Paragraph({
            spacing:{after:80},
            heading:heading?D.HeadingLevel.HEADING_2:undefined,
            children:[new D.TextRun({text:ln.text,size:heading?Math.min(size,32):size,font:'Microsoft YaHei'})]
          }));
        }
      }
      if(chars<10) throw new Error('未检测到可提取文本，可能是扫描件（图片型 PDF），需要 OCR 才能转换');
      setProgress(res,'正在生成 DOCX…');
      const blob=await D.Packer.toBlob(new D.Document({sections:[{children}]}));
      resultBox(root,'转换完成',blob,file.name.replace(/\.pdf$/i,'')+'.docx',`${doc.numPages} 页 · 文本重建`);
    }catch(e){errBox(root,'PDF 转 Word 失败：'+e.message);}
  };
});

/* ============ PDF 转 Excel ============ */
L.register('pdf-to-excel',root=>{
  let file=null;
  root.innerHTML=`
    ${dropHTML('拖入一个 PDF，或点击选择','按文本坐标识别行列，生成 XLSX','application/pdf,.pdf')}
    <div class="panel" id="ctrl" style="display:none;margin-top:18px">
      <h2><span class="n">1</span>转换设置</h2>
      <div class="hint" id="info"></div>
      <div class="row narrow" style="margin-top:12px"><div class="field-wrap"><label class="field">工作表组织</label>
        <select id="mode"><option value="page">每页一个 Sheet</option><option value="merge">全部合并为一个 Sheet</option></select>
      </div></div>
      <div class="btn-row"><button class="btn primary" id="run">转换为 Excel</button></div>
      <div id="result"></div>
    </div>`;
  const input=$('#file',root),drop=$('#drop',root),ctrl=$('#ctrl',root),res=$('#result',root);
  bindDrop(drop,input,async fs=>{
    const f=fs.find(isPdf);if(!f){toast('请选择 PDF 文件');return;}
    file=f;res.innerHTML='';
    try{const doc=await pdfjsDoc(await readFileAsArrayBuffer(f));$('#info',root).textContent=`${f.name} · 共 ${doc.numPages} 页`;}
    catch(e){toast('无法读取 PDF：'+e.message);return;}
    ctrl.style.display='block';
  });
  $('#run',root).onclick=async()=>{
    if(!file)return;
    res.innerHTML='<div class="empty">加载 XLSX 生成组件…</div>';
    try{
      await loadVendor('vendor/xlsx.full.min.js',()=>!!window.XLSX);
      const X=window.XLSX,doc=await pdfjsDoc(await readFileAsArrayBuffer(file));
      const wb=X.utils.book_new(),mode=$('#mode',root).value,all=[];let chars=0;
      for(let p=1;p<=doc.numPages;p++){
        setProgress(res,`识别第 ${p}/${doc.numPages} 页表格…`);
        const lines=await extractPageLines(doc,p);
        const rows=lines.map(ln=>{chars+=ln.text.length;return splitColumns(ln.items);});
        if(mode==='merge')all.push(...rows);
        else X.utils.book_append_sheet(wb,X.utils.aoa_to_sheet(rows),('第'+p+'页').slice(0,31));
      }
      if(chars<10) throw new Error('未检测到可提取文本，可能是扫描件（图片型 PDF）');
      if(mode==='merge') X.utils.book_append_sheet(wb,X.utils.aoa_to_sheet(all),'合并');
      const buf=X.write(wb,{type:'array',bookType:'xlsx'});
      resultBox(root,'转换完成',new Blob([buf],{type:XLSX_MIME}),file.name.replace(/\.pdf$/i,'')+'.xlsx',`${doc.numPages} 页`);
    }catch(e){errBox(root,'PDF 转 Excel 失败：'+e.message);}
  };
});

/* ============ PDF 转 PPT ============ */
L.register('pdf-to-ppt',root=>{
  let file=null;
  root.innerHTML=`
    ${dropHTML('拖入一个 PDF，或点击选择','每页高清图片嵌入，生成 PPTX','application/pdf,.pdf')}
    <div class="panel" id="ctrl" style="display:none;margin-top:18px">
      <h2><span class="n">1</span>转换设置</h2>
      <div class="hint" id="info"></div>
      <div class="hint" style="margin-top:6px">每页作为一张高清图片嵌入幻灯片，视觉高保真，但文字不可编辑。</div>
      <div class="btn-row" style="margin-top:12px"><button class="btn primary" id="run">转换为 PPT</button></div>
      <div id="result"></div>
    </div>`;
  const input=$('#file',root),drop=$('#drop',root),ctrl=$('#ctrl',root),res=$('#result',root);
  bindDrop(drop,input,async fs=>{
    const f=fs.find(isPdf);if(!f){toast('请选择 PDF 文件');return;}
    file=f;res.innerHTML='';
    try{const doc=await pdfjsDoc(await readFileAsArrayBuffer(f));$('#info',root).textContent=`${f.name} · 共 ${doc.numPages} 页`;}
    catch(e){toast('无法读取 PDF：'+e.message);return;}
    ctrl.style.display='block';
  });
  $('#run',root).onclick=async()=>{
    if(!file)return;
    res.innerHTML='<div class="empty">加载 PPTX 生成组件…</div>';
    try{
      await loadVendor('vendor/pptxgen.min.js',()=>!!window.PptxGenJS);
      const doc=await pdfjsDoc(await readFileAsArrayBuffer(file));
      const pptx=new window.PptxGenJS();pptx.layout='LAYOUT_WIDE';
      const W=13.333,H=7.5;
      for(let p=1;p<=doc.numPages;p++){
        setProgress(res,`渲染第 ${p}/${doc.numPages} 页…`);
        const page=await doc.getPage(p),vp=page.getViewport({scale:1.6});
        const c=document.createElement('canvas');
        c.width=Math.round(vp.width);c.height=Math.round(vp.height);
        const ctx=c.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);
        await page.render({canvasContext:ctx,viewport:vp}).promise;
        const data=c.toDataURL('image/jpeg',0.9);
        const ratio=c.width/c.height;
        let w=W,h=H,x=0,y=0;
        if(ratio>W/H){h=W/ratio;y=(H-h)/2;}else{w=H*ratio;x=(W-w)/2;}
        const slide=pptx.addSlide();slide.background={color:'FFFFFF'};
        slide.addImage({data,x,y,w,h});
        c.width=c.height=0;
      }
      setProgress(res,'正在生成 PPTX…');
      const blob=await pptx.write({outputType:'blob'});
      resultBox(root,'转换完成',blob,file.name.replace(/\.pdf$/i,'')+'.pptx',`${doc.numPages} 页 · 图片版`);
    }catch(e){errBox(root,'PDF 转 PPT 失败：'+e.message);}
  };
});

/* ============ Word 转 PDF ============ */
L.register('word-to-pdf',root=>{
  let file=null;
  root.innerHTML=`
    ${dropHTML('拖入一个 DOCX 文件，或点击选择','保留标题/段落/表格/图片，自动按 A4 分页','.docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document')}
    <div class="panel" id="ctrl" style="display:none;margin-top:18px">
      <h2><span class="n">1</span>转换设置</h2>
      <div class="hint" id="info"></div>
      <div class="hint" style="margin-top:6px">按内容重建排版，页边距、页眉页脚与字体可能与 Word 原文件有差异；仅支持 .docx。</div>
      <div class="btn-row" style="margin-top:12px"><button class="btn primary" id="run">转换为 PDF</button></div>
      <div id="result"></div>
    </div>`;
  const input=$('#file',root),drop=$('#drop',root),ctrl=$('#ctrl',root),res=$('#result',root);
  bindDrop(drop,input,fs=>{
    const f=fs.find(isWord);if(!f){toast('请选择 .docx 文件（不支持旧版 .doc）');return;}
    file=f;res.innerHTML='';$('#info',root).textContent=`${f.name} · ${fmtSize(f.size)}`;ctrl.style.display='block';
  });
  $('#run',root).onclick=async()=>{
    if(!file)return;
    res.innerHTML='<div class="empty">加载 DOCX 解析组件…</div>';
    let holder=null;
    try{
      await loadVendor('vendor/mammoth.browser.min.js',()=>!!(window.mammoth&&window.mammoth.convertToHtml));
      await loadVendor('vendor/html2canvas.min.js',()=>!!window.html2canvas);
      setProgress(res,'解析 DOCX 内容…');
      const html=await window.mammoth.convertToHtml({arrayBuffer:await readFileAsArrayBuffer(file)});
      holder=document.createElement('div');
      holder.style.cssText='position:fixed;left:-10000px;top:0;width:794px;background:#fff;color:#111;padding:56px;box-sizing:border-box;font:14px/1.75 "Microsoft YaHei",Arial,sans-serif;';
      holder.innerHTML=`<style>
        h1,h2,h3,h4,h5,h6{color:#111;margin:18px 0 10px;line-height:1.35}
        h1{font-size:24px}h2{font-size:20px}h3{font-size:17px}
        p{margin:0 0 10px}ul,ol{padding-left:24px;margin:0 0 10px}
        table{border-collapse:collapse;width:100%;margin:10px 0}
        td,th{border:1px solid #999;padding:6px 8px;font-size:13px}
        img{max-width:100%;height:auto}
        blockquote{border-left:3px solid #ccc;margin:10px 0;padding-left:12px;color:#555}
      </style>${html.value}`;
      document.body.appendChild(holder);
      setProgress(res,'渲染页面内容…');
      const scale=Math.max(0.75,Math.min(2,16000/Math.max(1,holder.scrollHeight)));
      const canvas=await window.html2canvas(holder,{scale,backgroundColor:'#fff',useCORS:true,logging:false,windowWidth:794,width:794,height:holder.scrollHeight});
      const blob=await canvasToPdf(canvas,(i,n)=>setProgress(res,`生成 PDF 第 ${i}/${n} 页…`),scale);
      resultBox(root,'转换完成',blob,file.name.replace(/\.docx$/i,'')+'.pdf','按 A4 分页');
    }catch(e){errBox(root,'Word 转 PDF 失败：'+e.message);}
    finally{ if(holder)holder.remove(); }
  };
});

/* ============ Excel 转 PDF ============ */
L.register('excel-to-pdf',root=>{
  let file=null;
  root.innerHTML=`
    ${dropHTML('拖入 Excel / CSV 文件，或点击选择','支持 XLSX / XLS / CSV，自动适配页宽','.xlsx,.xls,.csv')}
    <div class="panel" id="ctrl" style="display:none;margin-top:18px">
      <h2><span class="n">1</span>转换设置</h2>
      <div class="hint" id="info"></div>
      <div class="hint" style="margin-top:6px">按单元格内容绘制表格并自动分页；公式取缓存值，复杂样式与打印区域不保留。</div>
      <div class="btn-row" style="margin-top:12px"><button class="btn primary" id="run">转换为 PDF</button></div>
      <div id="result"></div>
    </div>`;
  const input=$('#file',root),drop=$('#drop',root),ctrl=$('#ctrl',root),res=$('#result',root);
  bindDrop(drop,input,fs=>{
    const f=fs.find(isExcel);if(!f){toast('请选择 .xlsx / .xls / .csv 文件');return;}
    file=f;res.innerHTML='';$('#info',root).textContent=`${f.name} · ${fmtSize(f.size)}`;ctrl.style.display='block';
  });
  $('#run',root).onclick=async()=>{
    if(!file)return;
    res.innerHTML='<div class="empty">加载表格解析组件…</div>';
    try{
      await loadVendor('vendor/xlsx.full.min.js',()=>!!window.XLSX);
      const X=window.XLSX;
      setProgress(res,'读取表格数据…');
      const buf=await readFileAsArrayBuffer(file);
      const wb=/\.csv$/i.test(file.name)
        ? X.read(await new TextDecoder('utf-8').decode(buf),{type:'string'})
        : X.read(buf,{type:'array'});
      const scale=2,pageW=794*scale,pageH=1123*scale,margin=28*scale,rowH=26*scale;
      const sheets=wb.SheetNames.filter(n=>X.utils.sheet_to_json(wb.Sheets[n],{header:1,defval:'',raw:false}).length);
      if(!sheets.length) throw new Error('表格中没有可转换的数据');
      const pages=[];
      for(const name of sheets){
        let rows=X.utils.sheet_to_json(wb.Sheets[name],{header:1,defval:'',raw:false});
        if(rows.length>3000){rows=rows.slice(0,3000);toast('单表超过 3000 行，已截取前 3000 行');}
        const cols=Math.min(60,Math.max(...rows.map(r=>r.length)));
        const colW=[];
        for(let c=0;c<cols;c++){
          let max=0;for(const r of rows.slice(0,500))max=Math.max(max,visualLen(String(r[c]??'')));
          colW.push(Math.min(220,Math.max(56,max*8+18))*scale);
        }
        const totalW=colW.reduce((a,b)=>a+b,0);
        const fit=Math.min(1,(pageW-2*margin)/totalW);
        const perPage=Math.max(1,Math.floor((pageH-2*margin)/(rowH*fit)));
        for(let start=0;start<rows.length;start+=perPage){
          const chunk=rows.slice(start,start+perPage);
          const c=document.createElement('canvas');c.width=pageW;c.height=pageH;
          const ctx=c.getContext('2d');
          ctx.fillStyle='#fff';ctx.fillRect(0,0,pageW,pageH);
          ctx.save();ctx.translate(margin,margin);ctx.scale(fit,fit);
          ctx.textBaseline='middle';
          for(let r=0;r<chunk.length;r++){
            const y=r*rowH, globalR=start+r, isHead=globalR===0;
            if(isHead){ctx.fillStyle='#eef2f8';ctx.fillRect(0,y,totalW,rowH);}
            else if(globalR%2===0){ctx.fillStyle='#fafafa';ctx.fillRect(0,y,totalW,rowH);}
            let x=0;
            for(let k=0;k<cols;k++){
              const cw=colW[k];
              ctx.strokeStyle='#ccc';ctx.lineWidth=1;ctx.strokeRect(x,y,cw,rowH);
              const raw=String(chunk[r][k]??'');
              let txt=raw;
              while(txt.length>1&&visualLen(txt)>cw/scale-10)txt=txt.slice(0,-1);
              if(txt!==raw)txt=txt.slice(0,-1)+'…';
              ctx.fillStyle=isHead?'#1a3a6b':'#222';
              ctx.font=`${isHead?'bold ':''}${13*scale}px "Microsoft YaHei",Arial,sans-serif`;
              ctx.fillText(txt,x+8*scale,y+rowH/2,cw-14*scale);
              x+=cw;
            }
          }
          ctx.restore();
          pages.push(c);
        }
      }
      const blob=await canvasToPdf(pages,(i,n)=>setProgress(res,`生成 PDF 第 ${i}/${n} 页…`));
      resultBox(root,'转换完成',blob,file.name.replace(/\.(xlsx|xls|csv)$/i,'')+'.pdf',`${sheets.length} 个工作表 · ${pages.length} 页`);
    }catch(e){errBox(root,'Excel 转 PDF 失败：'+e.message);}
  };
});
})();
