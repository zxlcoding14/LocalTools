/* LocalTools · 第一批高频工具：PDF 页面整理 / Excel 合并拆分 / Word 转 Markdown /
 * 图片取色与调色板 / 文本批量替换与行处理
 * 纯前端实现，无 WASM；本文件最后加载并启动应用
 */
(function(){
'use strict';
const L=window.LT;
const {$,$$,esc,fmtSize,toast,download,bindDrop,dropHTML,readFileAsArrayBuffer}=L;
const T=s=>(window.LT_I18N?window.LT_I18N.t(s):s);
const renderFileRows=L.renderFileRows;

/* ---------- 1. PDF 页面整理 ---------- */
function pageThumbCanvas(p){
  const c=document.createElement('canvas');
  const cw=96,ch=120;
  c.width=cw*2;c.height=ch*2;
  const x=c.getContext('2d');x.scale(2,2);
  x.clearRect(0,0,cw,ch);
  x.fillStyle='#f1f5f9';x.fillRect(0,0,cw,ch);
  const swapped=Math.abs(p.rot%180)===90;
  const pw=swapped?p.h:p.w, ph=swapped?p.w:p.h;
  const k=Math.min(76/pw,92/ph);
  const w=pw*k,h=ph*k,left=(cw-w)/2,top=(ch-h)/2;
  x.fillStyle='#fff';x.strokeStyle='#cbd5e1';x.lineWidth=1;
  x.fillRect(left,top,w,h);x.strokeRect(left+.5,top+.5,w-1,h-1);
  x.fillStyle='#e2e8f0';
  for(let i=0;i<4;i++) x.fillRect(left+9,top+13+i*9,Math.max(8,w-18-i*4),2.5);
  x.fillStyle=p.blank?'#94a3b8':'#2563eb';
  x.font='700 16px system-ui,sans-serif';x.textAlign='center';x.textBaseline='middle';
  x.fillText(String(p.num||1),cw/2,top+h-16);
  return c;
}
L.registerPart('pdf-pages',root=>{
  let srcDoc=null,srcName='',pages=[],sel=new Set(),history=[],busy=false;
  root.innerHTML=`
    ${dropHTML(T('拖入一个 PDF，或点击选择'),T('拖拽排序、提取、旋转与插入空白页'),'application/pdf,.pdf')}
    <div class="panel" id="ctrl" style="display:none;margin-top:18px">
      <h2><span class="n">1</span>${T('页面整理')} <span class="count" id="cnt">0</span></h2>
      <div class="hint" style="margin:0 0 12px">${T('缩略图显示页面尺寸与方向，不渲染正文，确保纯主线程运行；可拖动卡片或用箭头调整顺序')}</div>
      <div class="btn-row" style="margin-bottom:12px">
        <button class="btn sm" id="all">${T('全选')}</button>
        <button class="btn sm" id="none">${T('取消全选')}</button>
        <button class="btn sm" id="up">↑ ${T('上移')}</button>
        <button class="btn sm" id="down">↓ ${T('下移')}</button>
        <button class="btn sm" id="rot">↻ ${T('旋转选中页')}</button>
        <button class="btn sm" id="blank">＋ ${T('插入空白页')}</button>
      </div>
      <div class="btn-row" style="margin-bottom:12px">
        <button class="btn sm" id="keep">${T('仅保留选中页')}</button>
        <button class="btn sm" id="del">${T('删除选中页')}</button>
        <button class="btn sm" id="undo">↶ ${T('撤销')}</button>
        <button class="btn sm" id="reset">${T('恢复原始')}</button>
      </div>
      <div class="pdf-pages-grid" id="pages"></div>
      <div class="btn-row" style="margin-top:16px">
        <button class="btn primary" id="run">${T('导出整理后的 PDF')}</button>
        <button class="btn" id="splitSel">${T('选中页另存为单页 ZIP')}</button>
      </div>
      <div id="result"></div>
    </div>`;
  const input=$('#file',root),drop=$('#drop',root),ctrl=$('#ctrl',root),grid=$('#pages',root),res=$('#result',root);
  const clone=()=>pages.map(p=>({...p}));
  function snapshot(){history.push(clone());if(history.length>30)history.shift();}
  function render(){
    $('#cnt',root).textContent=pages.length;
    grid.innerHTML=pages.map((p,i)=>`
      <div class="page-card${sel.has(i)?' active':''}" draggable="true" data-i="${i}">
        <input type="checkbox" class="page-chk" data-i="${i}" ${sel.has(i)?'checked':''}>
        <div class="page-thumb" data-thumb="${i}"></div>
        <div class="page-meta">${T('第')} ${p.num} ${T('页')} · ${Math.round(p.w)}×${Math.round(p.h)} pt${p.rot?` · ${p.rot}°`:''}${p.blank?` · ${T('空白')}`:''}</div>
      </div>`).join('');
    $$('[data-thumb]',grid).forEach(el=>el.appendChild(pageThumbCanvas(pages[+el.dataset.thumb])));
    $$('.page-chk',grid).forEach(ch=>ch.onchange=()=>{
      const i=+ch.dataset.i;
      if(ch.checked)sel.add(i);else sel.delete(i);
      ch.closest('.page-card').classList.toggle('active',ch.checked);
    });
    let dragFrom=-1;
    $$('.page-card',grid).forEach(card=>{
      card.addEventListener('dragstart',e=>{dragFrom=+card.dataset.i;e.dataTransfer.effectAllowed='move';});
      card.addEventListener('dragover',e=>e.preventDefault());
      card.addEventListener('drop',e=>{
        e.preventDefault();
        if(dragFrom<0)return;
        const to=+card.dataset.i;if(to===dragFrom)return;
        snapshot();
        const [m]=pages.splice(dragFrom,1);pages.splice(to,0,m);
        sel=new Set();render();
      });
    });
  }
  function renumber(){pages.forEach((p,i)=>p.num=i+1);}
  function act(fn){if(busy)return;snapshot();fn();renumber();sel=new Set();render();res.innerHTML='';}
  bindDrop(drop,input,async fs=>{
    const f=fs.find(x=>x.type==='application/pdf'||/\.pdf$/i.test(x.name));
    if(!f){toast(T('请选择 PDF 文件'));return;}
    busy=true;res.innerHTML=`<div class="empty">${T('正在读取 PDF…')}</div>`;
    try{
      const bytes=await readFileAsArrayBuffer(f);
      srcDoc=await PDFLib.PDFDocument.load(bytes);
      srcName=f.name;
      pages=srcDoc.getPages().map((p,i)=>({idx:i,w:p.getWidth(),h:p.getHeight(),rot:0,origRot:p.getRotation(),blank:false,num:i+1}));
      sel=new Set();history=[];ctrl.style.display='';render();res.innerHTML='';
    }catch(e){res.innerHTML=`<div class="note" style="color:var(--danger)">⚠️ ${esc(e.message||T('读取失败'))}</div>`;}
    finally{busy=false;}
  },'application/pdf,.pdf');
  $('#all',root).onclick=()=>{sel=new Set(pages.map((_,i)=>i));render();};
  $('#none',root).onclick=()=>{sel=new Set();render();};
  $('#up',root).onclick=()=>{
    const idx=[...sel].sort((a,b)=>a-b);if(!idx.length)return toast(T('请先选择页面'));
    act(()=>{for(const i of idx){if(i>0){[pages[i-1],pages[i]]=[pages[i],pages[i-1]];}}});
  };
  $('#down',root).onclick=()=>{
    const idx=[...sel].sort((a,b)=>b-a);if(!idx.length)return toast(T('请先选择页面'));
    act(()=>{for(const i of idx){if(i<pages.length-1){[pages[i+1],pages[i]]=[pages[i],pages[i+1]];}}});
  };
  $('#rot',root).onclick=()=>{
    if(!sel.size)return toast(T('请先选择页面'));
    act(()=>{sel.forEach(i=>pages[i].rot=(pages[i].rot+90)%360);});
  };
  $('#blank',root).onclick=()=>{
    const ref=sel.size?Math.max(...sel):pages.length-1;
    const p=ref>=0?pages[ref]:{w:595.28,h:841.89,rot:0};
    act(()=>{pages.splice(ref+1,0,{idx:-1,w:p.w,h:p.h,rot:0,origRot:0,blank:true,num:0});});
  };
  $('#keep',root).onclick=()=>{
    if(!sel.size)return toast(T('请先选择页面'));
    act(()=>{pages=pages.filter((_,i)=>sel.has(i));});
  };
  $('#del',root).onclick=()=>{
    if(!sel.size)return toast(T('请先选择页面'));
    act(()=>{pages=pages.filter((_,i)=>!sel.has(i));});
  };
  $('#undo',root).onclick=()=>{
    if(!history.length)return toast(T('没有可撤销的操作'));
    pages=history.pop();renumber();sel=new Set();render();res.innerHTML='';
  };
  $('#reset',root).onclick=()=>{
    if(!srcDoc)return;
    act(()=>{pages=srcDoc.getPages().map((p,i)=>({idx:i,w:p.getWidth(),h:p.getHeight(),rot:0,origRot:p.getRotation(),blank:false,num:i+1}));});
  };
  async function build(subset){
    const out=await PDFLib.PDFDocument.create();
    for(const p of subset){
      if(p.blank){
        const np=out.addPage([p.w,p.h]);
        if(p.rot)np.setRotation({type:'degrees',angle:p.rot});
      }else{
        const [cp]=await out.copyPages(srcDoc,[p.idx]);
        const r=(cp.getRotation().angle+p.rot)%360;
        if(r)cp.setRotation({type:'degrees',angle:r});
        out.addPage(cp);
      }
    }
    return new Blob([await out.save()],{type:'application/pdf'});
  }
  $('#run',root).onclick=async()=>{
    if(!srcDoc||!pages.length)return toast(T('请先选择 PDF 文件'));
    busy=true;res.innerHTML=`<div class="empty">${T('正在生成 PDF…')}</div>`;
    try{
      const blob=await build(pages);
      const base=srcName.replace(/\.pdf$/i,'');
      download(blob,L.outName(base+'-organized.pdf','pdf-pages'));
      res.innerHTML=`<div class="note privacy"><b>✓</b> ${T('已生成')} ${pages.length} ${T('页')} · ${fmtSize(blob.size)}</div>`;
    }catch(e){res.innerHTML=`<div class="note" style="color:var(--danger)">⚠️ ${esc(e.message||T('生成失败'))}</div>`;}
    finally{busy=false;}
  };
  $('#splitSel',root).onclick=async()=>{
    const subset=sel.size?pages.filter((_,i)=>sel.has(i)):pages;
    if(!subset.length)return toast(T('请先选择页面'));
    busy=true;res.innerHTML=`<div class="empty">${T('正在拆分页面…')}</div>`;
    try{
      const rows=[];
      for(let i=0;i<subset.length;i++){
        const blob=await build([subset[i]]);
        rows.push({name:L.outName('page-'+(subset[i].num)+'.pdf','pdf-pages'),blob});
      }
      renderFileRows(res,rows,[],L.outName('pages.zip','pdf-pages'),T('每页已导出为独立 PDF'));
    }catch(e){res.innerHTML=`<div class="note" style="color:var(--danger)">⚠️ ${esc(e.message||T('拆分失败'))}</div>`;}
    finally{busy=false;}
  };
});

/* ---------- 2. Excel 工作簿合并 / 拆分 ---------- */
function safeSheetName(s,used){
  let n=String(s||'Sheet').replace(/[\\/?*[\]:]/g,'_').slice(0,31)||'Sheet';
  const base=n;let k=2;
  while(used.has(n)){n=(base.slice(0,28)+'-'+(k++)).slice(0,31);}
  used.add(n);return n;
}
L.register('excel-merge-split',root=>{
  let files=[];
  root.innerHTML=`
    <div class="panel">
      <h2><span class="n">1</span>${T('合并 / 拆分模式')}</h2>
      <div class="row">
        <div class="field-wrap"><label class="field">${T('操作')}</label><select id="mode"><option value="merge">${T('合并多个工作簿')}</option><option value="split">${T('拆分单个工作簿')}</option></select></div>
        <div class="field-wrap" id="mergeOpt"><label class="field">${T('合并方式')}</label><select id="mMode"><option value="perFile">${T('每个文件一个工作表')}</option><option value="allSheets">${T('汇总全部工作表')}</option></select></div>
        <div class="field-wrap" id="splitOpt" style="display:none"><label class="field">${T('拆分方式')}</label><select id="sMode"><option value="bySheet">${T('按工作表拆为多个文件')}</option><option value="byRows">${T('按行数拆分工作表')}</option></select></div>
        <div class="field-wrap" id="rowOpt" style="display:none"><label class="field">${T('每片行数')}</label><input type="number" id="rows" value="100" min="1" max="100000"></div>
      </div>
      ${dropHTML(T('拖入 XLS / XLSX / CSV 文件，或点击选择'),T('合并支持多文件，拆分请选单个 XLSX'),'.xls,.xlsx,.csv')}
      <div class="filelist" id="list"></div>
      <div class="btn-row" style="margin-top:14px">
        <button class="btn primary" id="run">${T('开始处理')}</button>
        <button class="btn" id="clear">${T('清空')}</button>
      </div>
      <div id="result"></div>
    </div>`;
  const input=$('#file',root),drop=$('#drop',root),list=$('#list',root),res=$('#result',root);
  const mode=$('#mode',root),mMode=$('#mMode',root),sMode=$('#sMode',root);
  function refresh(){
    const isMerge=mode.value==='merge';
    $('#mergeOpt',root).style.display=isMerge?'':'none';
    $('#splitOpt',root).style.display=isMerge?'none':'';
    $('#rowOpt',root).style.display=(!isMerge&&sMode.value==='byRows')?'':'none';
  }
  mode.onchange=refresh;sMode.onchange=refresh;refresh();
  function renderList(){
    list.innerHTML=files.map((f,i)=>`<div class="fileitem"><span>📊</span><span class="fn">${esc(f.name)}</span><span class="sz">${fmtSize(f.size)}</span><button class="x" data-x="${i}" title="${T('移除')}">✕</button></div>`).join('');
    $$('[data-x]',list).forEach(b=>b.onclick=()=>{files.splice(+b.dataset.x,1);renderList();});
  }
  bindDrop(drop,input,fs=>{
    files.push(...fs.filter(f=>/\.(xlsx|xls|csv)$/i.test(f.name)));
    renderList();res.innerHTML='';
  },'.xls,.xlsx,.csv');
  $('#clear',root).onclick=()=>{files=[];renderList();res.innerHTML='';};
  function wbToBlob(wb){
    return new Blob([XLSX.write(wb,{bookType:'xlsx',type:'array'})],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
  }
  $('#run',root).onclick=async()=>{
    if(!files.length)return toast(T('请先选择文件'));
    if(mode.value==='split'&&files.length>1)return toast(T('拆分模式请只选一个工作簿'));
    res.innerHTML=`<div class="empty">${T('正在处理工作簿…')}</div>`;
    try{
      await L.loadVendor('vendor/xlsx.full.min.js',()=>!!window.XLSX);
      if(mode.value==='merge'){
        const out=XLSX.utils.book_new(),used=new Set();
        for(const f of files){
          const wb=XLSX.read(await f.arrayBuffer(),{type:'array'});
          if(mMode.value==='perFile'){
            const aoa=[];
            for(const sn of wb.SheetNames){
              const rows=XLSX.utils.sheet_to_json(wb.Sheets[sn],{header:1,defval:''});
              if(rows.length)aoa.push(...rows);
            }
            const ws=XLSX.utils.aoa_to_sheet(aoa);
            XLSX.utils.book_append_sheet(out,ws,safeSheetName(f.name.replace(/\.(xlsx|xls|csv)$/i,''),used));
          }else{
            for(const sn of wb.SheetNames){
              const aoa=XLSX.utils.sheet_to_json(wb.Sheets[sn],{header:1,defval:''});
              const ws=XLSX.utils.aoa_to_sheet(aoa);
              const label=files.length>1?f.name.replace(/\.(xlsx|xls|csv)$/i,'')+'-'+sn:sn;
              XLSX.utils.book_append_sheet(out,ws,safeSheetName(label,used));
            }
          }
        }
        const blob=wbToBlob(out);
        download(blob,L.outName('merged.xlsx','excel-merge-split'));
        res.innerHTML=`<div class="note privacy"><b>✓</b> ${T('已合并')} ${files.length} ${T('个文件')} · ${out.SheetNames.length} ${T('个工作表')} · ${fmtSize(blob.size)}</div>`;
      }else{
        const f=files[0];
        const wb=XLSX.read(await f.arrayBuffer(),{type:'array'});
        const rows=[],used=new Set();
        const base=f.name.replace(/\.(xlsx|xls|csv)$/i,'');
        if(sMode.value==='bySheet'){
          for(const sn of wb.SheetNames){
            const one=XLSX.utils.book_new();
            XLSX.utils.book_append_sheet(one,wb.Sheets[sn],safeSheetName(sn,new Set()));
            rows.push({name:L.outName(base+'-'+sn+'.xlsx','excel-merge-split'),blob:wbToBlob(one)});
          }
        }else{
          const step=Math.max(1,parseInt($('#rows',root).value,10)||100);
          for(const sn of wb.SheetNames){
            const aoa=XLSX.utils.sheet_to_json(wb.Sheets[sn],{header:1,defval:''});
            for(let i=0;i<aoa.length;i+=step){
              const one=XLSX.utils.book_new();
              XLSX.utils.book_append_sheet(one,XLSX.utils.aoa_to_sheet(aoa.slice(i,i+step)),safeSheetName(sn,new Set()));
              rows.push({name:L.outName(base+'-'+sn+'-'+(Math.floor(i/step)+1)+'.xlsx','excel-merge-split'),blob:wbToBlob(one)});
            }
          }
        }
        renderFileRows(res,rows,[],L.outName(base+'-split.zip','excel-merge-split'),T('已按设置拆分并打包'));
      }
    }catch(e){res.innerHTML=`<div class="note" style="color:var(--danger)">⚠️ ${esc(e.message||T('处理失败'))}</div>`;}
  };
});

/* ---------- 3. Word 转 Markdown ---------- */
function inlineMD(node){
  if(node.nodeType===Node.TEXT_NODE) return node.textContent.replace(/[*_`[\]\\]/g,'\\$&');
  if(node.nodeType!==Node.ELEMENT_NODE) return '';
  const tag=node.tagName.toLowerCase(),inner=[...node.childNodes].map(inlineMD).join('');
  if(tag==='strong'||tag==='b') return inner.trim()?'**'+inner.trim()+'**':'';
  if(tag==='em'||tag==='i') return inner.trim()?'*'+inner.trim()+'*':'';
  if(tag==='del'||tag==='s') return inner.trim()?'~~'+inner.trim()+'~~':'';
  if(tag==='code') return '`'+inner.replace(/`/g,'\\`')+'`';
  if(tag==='br') return '  \n';
  if(tag==='a') return '['+inner.trim()+']('+(node.getAttribute('href')||'')+')';
  if(tag==='img') return '!['+(node.getAttribute('alt')||'')+']('+(node.getAttribute('src')||'')+')';
  return inner;
}
function blockMD(node){
  if(node.nodeType===Node.TEXT_NODE) return node.textContent.trim();
  if(node.nodeType!==Node.ELEMENT_NODE) return '';
  const tag=node.tagName.toLowerCase();
  if(/^h[1-6]$/.test(tag)) return '#'.repeat(+tag[1])+' '+inlineMD(node).trim();
  if(tag==='p'||tag==='div') return inlineMD(node).trim();
  if(tag==='blockquote') return [...node.childNodes].map(blockMD).filter(Boolean).map(s=>'> '+s).join('\n');
  if(tag==='pre') return '```\n'+(node.textContent||'').replace(/\n$/, '')+'\n```';
  if(tag==='ul'||tag==='ol'){
    let k=0;
    return [...node.children].map(li=>{
      const body=[...li.childNodes].map(n=>n.tagName&&/^(UL|OL)$/i.test(n.tagName)?'':blockMD(n)).filter(Boolean).join('\n').trim();
      const mark=tag==='ul'?'- ':(++k)+'. ';
      const lines=body.split('\n');
      return mark+lines[0]+(lines.length>1?'\n'+lines.slice(1).map(s=>'  '+s).join('\n'):'');
    }).join('\n');
  }
  if(tag==='table'){
    const trs=[...node.querySelectorAll('tr')];
    const cells=tr=>[...tr.children].map(td=>inlineMD(td).replace(/\|/g,'\\|').replace(/\n/g,' ').trim());
    if(!trs.length)return '';
    const head=cells(trs[0]);
    const lines=[head.map(c=>' '+c+' ').join('|'),head.map(()=>'---').join('|')];
    for(const tr of trs.slice(1)) lines.push(cells(tr).map(c=>' '+c+' ').join('|'));
    return lines.join('\n');
  }
  if(tag==='hr') return '---';
  return [...node.childNodes].map(blockMD).filter(Boolean).join('\n');
}
function htmlToMarkdown(html){
  const doc=new DOMParser().parseFromString(html,'text/html');
  return [...doc.body.childNodes].map(blockMD).filter(Boolean).join('\n\n').replace(/\n{3,}/g,'\n\n').trim();
}
L.register('docx-to-md',root=>{
  let files=[];
  root.innerHTML=`
    <div class="panel">
      <h2><span class="n">1</span>${T('Word 转 Markdown')}</h2>
      ${dropHTML(T('拖入 DOCX 文档，或点击选择'),T('批量提取标题、列表、表格与图片，导出 Markdown'),'.docx')}
      <div class="filelist" id="list"></div>
      <div class="btn-row" style="margin-top:14px">
        <button class="btn primary" id="run">${T('开始转换')}</button>
        <button class="btn" id="clear">${T('清空')}</button>
      </div>
      <div id="result"></div>
    </div>`;
  const input=$('#file',root),drop=$('#drop',root),list=$('#list',root),res=$('#result',root);
  function renderList(){
    list.innerHTML=files.map((f,i)=>`<div class="fileitem"><span>📄</span><span class="fn">${esc(f.name)}</span><span class="sz">${fmtSize(f.size)}</span><button class="x" data-x="${i}" title="${T('移除')}">✕</button></div>`).join('');
    $$('[data-x]',list).forEach(b=>b.onclick=()=>{files.splice(+b.dataset.x,1);renderList();});
  }
  bindDrop(drop,input,fs=>{files.push(...fs.filter(f=>/\.docx$/i.test(f.name)));renderList();res.innerHTML='';},'.docx');
  $('#clear',root).onclick=()=>{files=[];renderList();res.innerHTML='';};
  $('#run',root).onclick=async()=>{
    if(!files.length)return toast(T('请先选择 DOCX 文件'));
    res.innerHTML=`<div class="empty">${T('正在加载 DOCX 解析组件…')}</div>`;
    try{
      await L.loadVendor('vendor/mammoth.browser.min.js',()=>!!(window.mammoth&&window.mammoth.convertToHtml));
      const rows=[],failed=[];
      for(const f of files){
        try{
          const out=await window.mammoth.convertToHtml({arrayBuffer:await f.arrayBuffer()});
          const md=htmlToMarkdown(out.value);
          const base=f.name.replace(/\.docx$/i,'');
          rows.push({name:L.outName(base+'.md','docx-to-md'),blob:new Blob([md],{type:'text/markdown;charset=utf-8'})});
          rows.push({name:L.outName(base+'.html','docx-to-md'),blob:new Blob(['<!doctype html><meta charset="utf-8"><title>'+esc(base)+'</title>\n'+out.value],{type:'text/html;charset=utf-8'})});
        }catch(e){failed.push(f.name+': '+(e.message||T('转换失败')));}
      }
      renderFileRows(res,rows,failed,L.outName('markdown.zip','docx-to-md'),T('图片以 Data URL 内嵌于 Markdown 与 HTML 中'));
    }catch(e){res.innerHTML=`<div class="note" style="color:var(--danger)">⚠️ ${esc(e.message||T('处理失败'))}</div>`;}
  };
});

/* ---------- 4. 图片取色与调色板 ---------- */
function rgbToHex(r,g,b){return '#'+[r,g,b].map(x=>Math.max(0,Math.min(255,Math.round(x))).toString(16).padStart(2,'0')).join('').toUpperCase();}
function rgbToHsl(r,g,b){
  r/=255;g/=255;b/=255;
  const mx=Math.max(r,g,b),mn=Math.min(r,g,b),d=mx-mn;
  let h=0,s=0,l=(mx+mn)/2;
  if(d){
    s=l>.5?d/(2-mx-mn):d/(mx+mn);
    if(mx===r)h=((g-b)/d+(g<b?6:0))/6;
    else if(mx===g)h=((b-r)/d+2)/6;
    else h=((r-g)/d+4)/6;
  }
  return [Math.round(h*360),Math.round(s*100),Math.round(l*100)];
}
function extractPalette(canvas,count,skipExtreme){
  const c=document.createElement('canvas');
  const k=Math.min(1,120/Math.max(canvas.width,canvas.height));
  c.width=Math.max(1,Math.round(canvas.width*k));c.height=Math.max(1,Math.round(canvas.height*k));
  const x=c.getContext('2d');x.drawImage(canvas,0,0,c.width,c.height);
  const d=x.getImageData(0,0,c.width,c.height).data;
  const buckets=new Map(),total=c.width*c.height;
  for(let i=0;i<d.length;i+=4){
    if(d[i+3]<128)continue;
    const r=d[i],g=d[i+1],b=d[i+2];
    if(skipExtreme&&(Math.min(r,g,b)>244||Math.max(r,g,b)<12))continue;
    const key=((r>>4)<<8)|((g>>4)<<4)|(b>>4);
    const e=buckets.get(key)||{r:0,g:0,b:0,n:0};
    e.r+=r;e.g+=g;e.b+=b;e.n++;buckets.set(key,e);
  }
  const list=[...buckets.values()].sort((a,b)=>b.n-a.n).map(e=>{
    const r=Math.round(e.r/e.n),g=Math.round(e.g/e.n),b=Math.round(e.b/e.n);
    return {hex:rgbToHex(r,g,b),rgb:[r,g,b],hsl:rgbToHsl(r,g,b),ratio:e.n/total};
  });
  const picked=[];
  for(const e of list){
    if(picked.length>=count)break;
    if(picked.some(p=>Math.hypot(p.rgb[0]-e.rgb[0],p.rgb[1]-e.rgb[1],p.rgb[2]-e.rgb[2])<42))continue;
    picked.push(e);
  }
  return picked;
}
L.register('img-palette',root=>{
  let canvas=null,pickedColor=null,palette=[],fileName='image',hoverColor=null;
  root.innerHTML=`
    <div class="panel">
      <h2><span class="n">1</span>${T('图片取色与调色板')}</h2>
      ${dropHTML(T('拖入一张图片，或点击选择'),T('点击画面取色，自动提取主色并导出色卡'),'image/*')}
      <div id="stage" style="display:none;margin-top:16px">
        <div class="palette-layout">
          <div><canvas id="cv" class="palette-cv"></canvas><div class="hint">${T('移动鼠标查看颜色，点击锁定当前颜色')}</div></div>
          <div class="palette-side">
            <div id="swatch" class="swatch" style="background:#e2e8f0"></div>
            <div class="palette-vals" id="vals"></div>
            <div class="btn-row"><button class="btn sm primary" id="copyHex">${T('复制 HEX')}</button><button class="btn sm" id="copyCss">${T('复制 CSS')}</button></div>
            <label class="switch" style="margin-top:10px"><input type="checkbox" id="skipExt" checked> ${T('主色提取忽略纯黑与纯白')}</label>
            <div class="row narrow" style="margin-top:10px"><div class="field-wrap"><label class="field">${T('主色数量')}</label><input type="number" id="pcount" value="8" min="2" max="16"></div></div>
            <div class="btn-row"><button class="btn sm" id="extract">${T('提取主色')}</button></div>
          </div>
        </div>
        <div id="palList" class="palette-list"></div>
        <div class="btn-row" style="margin-top:14px">
          <button class="btn sm" id="expCss">${T('导出 CSS 变量')}</button>
          <button class="btn sm" id="expJson">${T('导出 JSON')}</button>
          <button class="btn sm" id="expPng">${T('导出色卡 PNG')}</button>
        </div>
        <div id="result"></div>
      </div>
    </div>`;
  const input=$('#file',root),drop=$('#drop',root),stage=$('#stage',root),cv=$('#cv',root);
  function showColor(c){
    pickedColor=c;
    const [r,g,b]=c.rgb,[h,s,l]=c.hsl;
    $('#swatch',root).style.background=c.hex;
    $('#vals',root).innerHTML=`<div><b>${c.hex}</b></div><div>rgb(${r}, ${g}, ${b})</div><div>hsl(${h}, ${s}%, ${l}%)</div>`;
  }
  function posColor(e){
    const r=cv.getBoundingClientRect();
    const x=Math.max(0,Math.min(cv.width-1,Math.round((e.clientX-r.left)*cv.width/r.width)));
    const y=Math.max(0,Math.min(cv.height-1,Math.round((e.clientY-r.top)*cv.height/r.height)));
    const d=cv.getContext('2d').getImageData(x,y,1,1).data;
    const rgb=[d[0],d[1],d[2]];
    return {hex:rgbToHex(...rgb),rgb,hsl:rgbToHsl(...rgb)};
  }
  function renderPalette(){
    $('#palList',root).innerHTML=palette.length?palette.map((p,i)=>`
      <div class="pal-item" data-i="${i}" title="${T('点击复制 HEX')}">
        <div class="pal-chip" style="background:${p.hex}"></div>
        <b>${p.hex}</b><span>${(p.ratio*100).toFixed(1)}%</span>
      </div>`).join(''):`<div class="hint">${T('暂无主色')}</div>`;
    $$('.pal-item',root).forEach(el=>el.onclick=()=>{
      const p=palette[+el.dataset.i];
      showColor(p);
      try{navigator.clipboard.writeText(p.hex);toast(T('已复制 HEX')+' '+p.hex);}catch(e){}
    });
  }
  function doExtract(){
    if(!canvas)return;
    const n=Math.max(2,Math.min(16,parseInt($('#pcount',root).value,10)||8));
    palette=extractPalette(canvas,n,$('#skipExt',root).checked);
    renderPalette();
  }
  bindDrop(drop,input,async fs=>{
    const f=fs[0];if(!f)return;
    try{
      const img=await L.loadImageFile(f);
      const k=Math.min(1,900/Math.max(img.width,img.height));
      cv.width=Math.max(1,Math.round(img.width*k));cv.height=Math.max(1,Math.round(img.height*k));
      cv.getContext('2d').drawImage(img,0,0,cv.width,cv.height);
      canvas=cv;fileName=f.name.replace(/\.[^.]+$/,'');
      stage.style.display='';doExtract();
      if(palette.length)showColor(palette[0]);
      $('#result',root).innerHTML='';
    }catch(e){toast(T('图片读取失败'));}
  },'image/*');
  cv.addEventListener('mousemove',e=>{hoverColor=posColor(e);});
  cv.addEventListener('click',e=>{showColor(posColor(e));});
  $('#extract',root).onclick=doExtract;
  $('#skipExt',root).onchange=doExtract;
  $('#copyHex',root).onclick=async()=>{
    if(!pickedColor)return toast(T('请先点击画面取色'));
    try{await navigator.clipboard.writeText(pickedColor.hex);toast(T('已复制 HEX')+' '+pickedColor.hex);}catch(e){toast(T('复制失败，请手动记录'));}
  };
  $('#copyCss',root).onclick=async()=>{
    if(!pickedColor)return toast(T('请先点击画面取色'));
    const c=`--color: ${pickedColor.hex}; /* rgb(${pickedColor.rgb.join(', ')}) */`;
    try{await navigator.clipboard.writeText(c);toast(T('已复制 CSS'));}catch(e){toast(T('复制失败，请手动记录'));}
  };
  $('#expCss',root).onclick=()=>{
    if(!palette.length)return toast(T('请先提取主色'));
    const css=':root {\n'+palette.map((p,i)=>`  --palette-${i+1}: ${p.hex}; /* ${(p.ratio*100).toFixed(1)}% */`).join('\n')+'\n}\n';
    download(new Blob([css],{type:'text/css;charset=utf-8'}),L.outName('palette.css','img-palette'));
  };
  $('#expJson',root).onclick=()=>{
    if(!palette.length)return toast(T('请先提取主色'));
    download(new Blob([JSON.stringify({source:fileName,colors:palette},null,2)],{type:'application/json;charset=utf-8'}),L.outName('palette.json','img-palette'));
  };
  $('#expPng',root).onclick=async()=>{
    if(!palette.length)return toast(T('请先提取主色'));
    const c=document.createElement('canvas');c.width=Math.max(600,palette.length*90);c.height=180;
    const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);
    const w=c.width/palette.length;
    palette.forEach((p,i)=>{
      x.fillStyle=p.hex;x.fillRect(i*w,0,w,120);
      x.fillStyle='#111';x.font='600 13px system-ui,sans-serif';x.textAlign='center';
      x.fillText(p.hex,i*w+w/2,148);
    });
    const blob=await L.canvasToBlob(c,'image/png');
    download(blob,L.outName('palette.png','img-palette'));
  };
});

/* ---------- 5. 文本批量替换与行处理 ---------- */
const CN_D=['零','壹','贰','叁','肆','伍','陆','柒','捌','玖'];
const CN_U=['','拾','佰','仟'];
const CN_BIG=['','万','亿','兆'];
function intToCN(n){
  if(n===0)return CN_D[0];
  const groups=[];
  while(n>0){groups.push(n%10000);n=Math.floor(n/10000);}
  let out='';
  for(let g=groups.length-1;g>=0;g--){
    const v=groups[g];let s='',zero=false;
    for(let i=3;i>=0;i--){
      const d=Math.floor(v/Math.pow(10,i))%10;
      if(d){
        if(zero)s+=CN_D[0];
        s+=CN_D[d]+CN_U[i];zero=false;
      }else if(s)zero=true;
    }
    out+=s+(s?CN_BIG[g]:'');
    if(g>0&&groups[g-1]<1000&&s)out+=CN_D[0];
  }
  return out.replace(/零+/g,'零').replace(/零$|零万/g,'');
}
function rmbUpper(num){
  const neg=num<0;num=Math.abs(num);
  const fixed=num.toFixed(2);
  const [iStr,dStr]=fixed.split('.');
  let res=intToCN(parseInt(iStr,10))+'元';
  const j=+dStr[0],f=+dStr[1];
  if(!j&&!f)res+='整';
  else{
    if(j)res+=CN_D[j]+'角';else if(f)res+=CN_D[0];
    if(f)res+=CN_D[f]+'分';
  }
  return (neg?T('负'):'')+res;
}
L.registerPart('text-batch-replace',root=>{
  root.innerHTML=`
    <div class="panel">
      <h2><span class="n">1</span>${T('查找与替换')}</h2>
      <div class="row">
        <div class="field-wrap"><label class="field">${T('查找')}</label><input type="text" id="find" placeholder="${T('输入要查找的内容')}"></div>
        <div class="field-wrap"><label class="field">${T('替换为')}</label><input type="text" id="repl" placeholder="${T('留空则删除')}"></div>
      </div>
      <div class="btn-row" style="margin-bottom:18px">
        <label class="switch"><input type="checkbox" id="rx"> ${T('正则')}</label>
        <label class="switch"><input type="checkbox" id="ic"> ${T('忽略大小写')}</label>
      </div>
      <h2><span class="n">2</span>${T('中文与字符规范化')}</h2>
      <div class="row">
        <div class="field-wrap"><label class="field">${T('简繁转换')}</label><select id="s2t"><option value="none">${T('不转换')}</option><option value="s2t">${T('简体转繁体')}</option><option value="t2s">${T('繁体转简体')}</option></select></div>
        <div class="field-wrap"><label class="field">${T('全角半角')}</label><select id="fw"><option value="none">${T('不转换')}</option><option value="half">${T('全角转半角')}</option><option value="full">${T('半角转全角')}</option></select></div>
        <div class="field-wrap"><label class="field">${T('标点统一')}</label><select id="punc"><option value="none">${T('不转换')}</option><option value="en">${T('中文标点转英文')}</option><option value="zh">${T('英文标点转中文')}</option></select></div>
      </div>
      <div class="btn-row" style="margin-bottom:18px">
        <label class="switch"><input type="checkbox" id="zw"> ${T('去除零宽字符')}</label>
        <span class="hint">${T('常用简繁词典，词组优先，避免一简对多繁误转')}</span>
      </div>
      <h2><span class="n">3</span>${T('行处理')}</h2>
      <div class="row">
        <div class="field-wrap"><label class="field">${T('排序')}</label><select id="sort"><option value="none">${T('不排序')}</option><option value="asc">${T('升序')}</option><option value="desc">${T('降序')}</option><option value="nat">${T('自然排序')}</option><option value="len">${T('按长度排序')}</option><option value="rand">${T('随机打乱')}</option></select></div>
        <div class="field-wrap"><label class="field">${T('行首前缀')}</label><input type="text" id="pre"></div>
        <div class="field-wrap"><label class="field">${T('行尾后缀')}</label><input type="text" id="suf"></div>
      </div>
      <div class="btn-row" style="margin-bottom:14px">
        <label class="switch"><input type="checkbox" id="trim"> ${T('去除首尾空白')}</label>
        <label class="switch"><input type="checkbox" id="blank"> ${T('删除空行')}</label>
        <label class="switch"><input type="checkbox" id="dedup"> ${T('行去重')}</label>
        <label class="switch"><input type="checkbox" id="icDedup"> ${T('忽略大小写去重')}</label>
        <label class="switch"><input type="checkbox" id="rev"> ${T('反转行序')}</label>
        <label class="switch"><input type="checkbox" id="lnum"> ${T('添加行号')}</label>
        <label class="switch"><input type="checkbox" id="rmb"> ${T('数字转人民币大写')}</label>
      </div>
      <div class="row"><div class="field-wrap" style="flex:1"><label class="field">${T('输入文本')}</label><textarea id="in" rows="9" placeholder="${T('在此粘贴或输入多行文本')}"></textarea></div></div>
      <div class="btn-row">
        <button class="btn primary" id="run">${T('开始处理')}</button>
        <button class="btn" id="copy">${T('复制结果')}</button>
        <button class="btn" id="dl">${T('下载 TXT')}</button>
        <button class="btn" id="clear">${T('清空')}</button>
      </div>
      <div id="result"></div>
    </div>`;
  const inp=$('#in',root),res=$('#result',root);
  let last='';
  $('#run',root).onclick=()=>{
    try{
      let text=inp.value;
      const find=$('#find',root).value,repl=$('#repl',root).value;
      if(find){
        const flag=$('#ic',root).checked?'gi':'g';
        if($('#rx',root).checked) text=text.replace(new RegExp(find,flag),repl);
        else{
          const from=$('#ic',root).checked?new RegExp(find.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),flag):null;
          text=from?text.replace(from,repl):text.split(find).join(repl);
        }
      }
      let normChanged=0;
      if(window.LT_ZH){
        const nr=window.LT_ZH.normalize(text,{
          s2t:$('#s2t',root).value, fw:$('#fw',root).value, punc:$('#punc',root).value, zw:$('#zw',root).checked
        });
        text=nr.text;normChanged=nr.changed;
      }
      let lines=text.replace(/\r\n?/g,'\n').split('\n');
      if($('#trim',root).checked)lines=lines.map(s=>s.trim());
      if($('#blank',root).checked)lines=lines.filter(s=>s.length>0);
      if($('#dedup',root).checked)lines=[...new Set(lines)];
      if($('#icDedup',root).checked){
        const seen=new Set();
        lines=lines.filter(s=>{const k=s.toLocaleLowerCase();if(seen.has(k))return false;seen.add(k);return true;});
      }
      const sort=$('#sort',root).value;
      if(sort==='asc')lines.sort((a,b)=>a.localeCompare(b));
      else if(sort==='desc')lines.sort((a,b)=>b.localeCompare(a));
      else if(sort==='nat')lines.sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}));
      else if(sort==='len')lines.sort((a,b)=>a.length-b.length||a.localeCompare(b));
      else if(sort==='rand'){for(let i=lines.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[lines[i],lines[j]]=[lines[j],lines[i]];}}
      if($('#rev',root).checked)lines.reverse();
      const pre=$('#pre',root).value,suf=$('#suf',root).value;
      if(pre||suf)lines=lines.map(s=>s.length?pre+s+suf:s);
      if($('#rmb',root).checked)lines=lines.map(s=>s.replace(/\d+(?:\.\d{1,2})?/g,m=>rmbUpper(parseFloat(m))));
      if($('#lnum',root).checked)lines=lines.map((s,i)=>(i+1)+'. '+s);
      last=lines.join('\n');
      res.innerHTML=`<div class="note privacy"><b>✓</b> ${T('原始')} ${text.length} ${T('字符')} / ${text?text.split('\n').length:0} ${T('行')} → ${last.length} ${T('字符')} / ${last?last.split('\n').length:0} ${T('行')}${normChanged?` · ${T('规范化')} ${normChanged} ${T('处')}`:''}</div>
        <div class="result-box"><pre id="outText">${esc(last)}</pre></div>`;
    }catch(e){res.innerHTML=`<div class="note" style="color:var(--danger)">⚠️ ${esc(e.message||T('正则表达式无效'))}</div>`;}
  };
  $('#copy',root).onclick=async()=>{
    if(!last)return toast(T('请先处理文本'));
    try{await navigator.clipboard.writeText(last);toast(T('已复制'));}catch(e){toast(T('复制失败，请手动记录'));}
  };
  $('#dl',root).onclick=()=>{
    if(!last)return toast(T('请先处理文本'));
    download(new Blob([last],{type:'text/plain;charset=utf-8'}),L.outName('result.txt','text-batch-replace'));
  };
  $('#clear',root).onclick=()=>{inp.value='';last='';res.innerHTML='';};
});
})();

/* 本文件中的部分工具已并入 tools24 工作台，应用启动位于最后的 tools25.js */
