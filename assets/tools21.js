/* LocalTools · Office 元数据清除 / CSV↔Excel 互转 / PDF 页码与页眉页脚
 * 纯前端实现，复用本地 JSZip / SheetJS / pdf-lib，无 WASM
 */
(function(){
'use strict';
const L=window.LT;
const {$,$$,esc,fmtSize,toast,dropHTML}=L;
const T=s=>(window.LT_I18N?window.LT_I18N.t(s):s);
const renderFileRows=L.renderFileRows;

async function sha256(blob){
  try{
    const buf=await blob.arrayBuffer();
    const out=await crypto.subtle.digest('SHA-256',buf);
    return [...new Uint8Array(out)].map(b=>b.toString(16).padStart(2,'0')).join('');
  }catch(e){ return ''; }
}

/* ---------- 5. Office 元数据清除 ---------- */
const OFFICE_META_RE=/^docProps\/(core|app|custom)\.xml$|^docProps\/thumbnail\.|^customXml\//i;
function parseMetaDetails(xml){
  if(!xml) return [];
  const out=[];
  const re=/<([A-Za-z0-9_]+)[^>]*>([^<]{1,120})<\/\1>/g;
  let m;
  while((m=re.exec(xml))){
    const v=m[2].trim();
    if(v && !/^[\s]*$/.test(v)) out.push(`${m[1]} = ${v}`);
  }
  return out.slice(0,40);
}
L.registerPart('office-metadata',root=>{
  let files=[];
  root.innerHTML=`
    ${dropHTML(T('拖入 DOCX / XLSX / PPTX 文件，或点击选择'),T('无损剥离核心属性、公司信息、自定义属性与缩略图'),'.docx,.xlsx,.pptx')}
    <div class="filelist" id="list"></div>
    <div class="panel" id="ctrl" style="display:none;margin-top:18px">
      <h2><span class="n">1</span>${T('检测清单')}</h2>
      <div id="detect"></div>
      <div class="btn-row"><button class="btn primary" id="run">${T('清除元数据')}</button><button class="btn" id="clear">${T('清空')}</button></div>
      <div id="result"></div>
    </div>`;
  const input=$('#file',root),drop=$('#drop',root),list=$('#list',root),ctrl=$('#ctrl',root);
  const detect=$('#detect',root),res=$('#result',root);
  let metaMap=new Map();

  async function scanAll(){
    detect.innerHTML=`<div class="empty">${T('正在检测…')}</div>`;
    metaMap=new Map();
    for(const f of files){
      try{
        const zip=await JSZip.loadAsync(f);
        const hits=Object.keys(zip.files).filter(n=>!zip.files[n].dir && OFFICE_META_RE.test(n));
        const details=[];
        for(const n of hits){
          if(/\.xml$/i.test(n)){
            try{ details.push(...parseMetaDetails(await zip.files[n].async('string'))); }catch(e){}
          }
        }
        metaMap.set(f,{hits,details});
      }catch(e){ metaMap.set(f,{hits:[],details:[],err:e.message||T('解析失败')}); }
    }
    if(!files.length){ detect.innerHTML=''; ctrl.style.display='none'; return; }
    ctrl.style.display='block';
    detect.innerHTML=`<div class="filelist">${files.map(f=>{
      const m=metaMap.get(f)||{hits:[]};
      const info=m.err?`<span style="color:var(--danger)">${esc(m.err)}</span>`:m.hits.length?`${m.hits.length} ${T('个元数据部件')}`:T('未发现元数据部件');
      return `<div class="fileitem"><span>📄</span><span class="fn">${esc(f.name)}</span><span class="hint">${esc(info)}</span></div>`;
    }).join('')}</div>`;
  }
  function renderList(){
    list.innerHTML=files.map((f,i)=>`<div class="fileitem"><span>📄</span><span class="fn">${esc(f.name)}</span><span class="sz">${fmtSize(f.size)}</span><button class="x" data-i="${i}">✕</button></div>`).join('');
    $$('.x',list).forEach(b=>b.onclick=()=>{files.splice(+b.dataset.i,1);renderList();scanAll();});
  }
  const onFiles=fs=>{
    const ok=fs.filter(f=>/\.(docx|xlsx|pptx)$/i.test(f.name));
    if(ok.length) files=files.concat(ok);
    if(ok.length!==fs.length) toast(T('已跳过非 Office 文件'));
    renderList();scanAll();
  };
  L.bindDrop(drop,input,onFiles);
  root.__addFiles=onFiles;

  $('#run',root).onclick=async()=>{
    if(!files.length) return;
    const rows=[],failed=[];
    res.innerHTML=`<div class="empty">${T('处理中…')}</div>`;
    for(const f of files){
      try{
        const before=await sha256(f);
        const zip=await JSZip.loadAsync(f);
        const hits=Object.keys(zip.files).filter(n=>!zip.files[n].dir && OFFICE_META_RE.test(n));
        for(const n of hits) zip.remove(n);
        /* 同步移除 _rels/.rels 中指向已删部件的 Relationship，避免文档打开时报引用缺失 */
        const rels=zip.file('_rels/.rels');
        if(rels){
          let xml=await rels.async('string');
          xml=xml.replace(/<Relationship\b[^>]*\bTarget="(?:docProps\/|customXml\/)[^"]*"[^>]*\/?>/gi,'');
          zip.file('_rels/.rels',xml);
        }
        const blob=await zip.generateAsync({type:'blob',compression:'DEFLATE'});
        const after=await sha256(blob);
        rows.push({name:f.name,blob,note:{hits,before,after}});
      }catch(e){ failed.push(`${f.name}: ${e.message||T('处理失败')}`); }
    }
    const detail=rows.map(r=>{
      const d=r.note;
      return `<div class="note privacy" style="margin-bottom:10px"><b>${esc(r.name)}</b> · ${T('已移除')} ${d.hits.length} ${T('个部件')}<br>${d.hits.map(h=>`<code>${esc(h)}</code>`).join('、')||T('无')}<br>SHA-256: ${esc(d.before.slice(0,16))}… → ${esc(d.after.slice(0,16))}…</div>`;
    }).join('');
    renderFileRows(res,rows,failed,T('元数据清除结果')+'.zip',detail);
  };
  $('#clear',root).onclick=()=>{files=[];metaMap=new Map();renderList();detect.innerHTML='';res.innerHTML='';};
});

/* ---------- 6. CSV ↔ Excel 互转 ---------- */
function parseCSV(text,sep){
  const rows=[];let row=[],cell='',q=false;
  for(let i=0;i<text.length;i++){
    const c=text[i];
    if(q){
      if(c==='"'){ if(text[i+1]==='"'){cell+='"';i++;} else q=false; }
      else cell+=c;
    }else if(c==='"') q=true;
    else if(c===sep){ row.push(cell);cell=''; }
    else if(c==='\r'){ if(text[i+1]==='\n')i++; row.push(cell);rows.push(row);row=[];cell=''; }
    else if(c==='\n'){ row.push(cell);rows.push(row);row=[];cell=''; }
    else cell+=c;
  }
  if(cell!==''||row.length){ row.push(cell);rows.push(row); }
  return rows;
}
function toCSV(aoa,sep,bom){
  const escCell=v=>{
    const s=v==null?'':String(v);
    return /["\r\n]/.test(s)||s.includes(sep)?'"'+s.replace(/"/g,'""')+'"':s;
  };
  const body=aoa.map(r=>r.map(escCell).join(sep)).join('\r\n');
  return (bom?'\uFEFF':'')+body;
}
function loadXLSX(){ return L.loadVendor('vendor/xlsx.full.min.js',()=>!!window.XLSX); }
L.register('csv-xlsx',root=>{
  let files=[];
  root.innerHTML=`
    ${dropHTML(T('拖入 CSV / XLSX / XLS 文件，或点击选择'),T('CSV 与 Excel 双向互转，支持批量与多工作表'),'.csv,.xlsx,.xls')}
    <div class="filelist" id="list"></div>
    <div class="panel" id="ctrl" style="display:none;margin-top:18px">
      <h2><span class="n">1</span>${T('转换设置')}</h2>
      <div class="row">
        <div class="field-wrap"><label class="field">${T('CSV 分隔符')}</label><select id="sep"><option value=",">${T('逗号')}</option><option value=";">${T('分号')}</option><option value="TAB">${T('制表符')}</option></select></div>
        <div class="field-wrap"><label class="field">${T('CSV 输出 BOM')}</label><select id="bom"><option value="1">${T('带 BOM（Excel 友好）')}</option><option value="0">${T('不带 BOM')}</option></select></div>
      </div>
      <div class="row"><div class="field-wrap"><label class="field">${T('工作表名称')}</label><input type="text" id="sheet" value="Sheet1"></div></div>
      <div class="btn-row"><button class="btn primary" id="run">${T('开始转换')}</button><button class="btn" id="clear">${T('清空')}</button></div>
      <div id="result"></div>
    </div>`;
  const input=$('#file',root),drop=$('#drop',root),list=$('#list',root),ctrl=$('#ctrl',root),res=$('#result',root);
  function renderList(){
    list.innerHTML=files.map((f,i)=>`<div class="fileitem"><span>📊</span><span class="fn">${esc(f.name)}</span><span class="sz">${fmtSize(f.size)}</span><button class="x" data-i="${i}">✕</button></div>`).join('');
    $$('.x',list).forEach(b=>b.onclick=()=>{files.splice(+b.dataset.i,1);renderList();});
    ctrl.style.display=files.length?'block':'none';
  }
  L.bindDrop(drop,input,fs=>{files=files.concat(fs);renderList();});
  $('#run',root).onclick=async()=>{
    if(!files.length) return;
    res.innerHTML=`<div class="empty">${T('正在加载表格引擎…')}</div>`;
    try{ await loadXLSX(); }
    catch(e){ res.innerHTML=`<div class="note" style="color:var(--danger)">${esc(T('依赖加载失败：')+(e.message||''))}</div>`; return; }
    const rawSep=$('#sep',root).value, sep=rawSep==='TAB'?'\t':rawSep;
    const bom=$('#bom',root).value==='1', sheetName=$('#sheet',root).value.trim()||'Sheet1';
    const rows=[],failed=[];
    for(const f of files){
      try{
        const base=f.name.replace(/\.[^.]+$/,'');
        if(/\.csv$/i.test(f.name)){
          const text=await f.text();
          const aoa=parseCSV(text.replace(/^\uFEFF/,''),sep);
          const ws=XLSX.utils.aoa_to_sheet(aoa);
          const wb=XLSX.utils.book_new();
          XLSX.utils.book_append_sheet(wb,ws,sheetName.slice(0,31));
          const buf=XLSX.write(wb,{bookType:'xlsx',type:'array'});
          rows.push({name:base+'.xlsx',blob:new Blob([buf],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'})});
        }else{
          const wb=XLSX.read(await f.arrayBuffer(),{type:'array'});
          const outs=wb.SheetNames.map(sn=>{
            const aoa=XLSX.utils.sheet_to_json(wb.Sheets[sn],{header:1,defval:''});
            return {name:wb.SheetNames.length>1?`${base}-${sn}.csv`:base+'.csv',blob:new Blob([toCSV(aoa,sep,bom)],{type:'text/csv;charset=utf-8'})};
          });
          if(outs.length===1) rows.push(outs[0]);
          else for(const o of outs) rows.push(o);
        }
      }catch(e){ failed.push(`${f.name}: ${e.message||T('转换失败')}`); }
    }
    renderFileRows(res,rows,failed,T('表格转换结果')+'.zip',T('已完成 CSV 与 Excel 互转'));
  };
  $('#clear',root).onclick=()=>{files=[];renderList();res.innerHTML='';};
});

/* ---------- 7. PDF 添加页码 / 页眉页脚 ---------- */
L.register('pdf-number',root=>{
  let files=[];
  root.innerHTML=`
    ${dropHTML(T('拖入 PDF 文件，或点击选择'),T('添加页码、页眉或页脚，支持批量'),'.pdf')}
    <div class="filelist" id="list"></div>
    <div class="panel" id="ctrl" style="display:none;margin-top:18px">
      <h2><span class="n">1</span>${T('页码与文字设置')}</h2>
      <div class="row">
        <div class="field-wrap"><label class="field">${T('页码位置')}</label><select id="pos"><option value="br">${T('右下角')}</option><option value="bc">${T('底部居中')}</option><option value="bl">${T('左下角')}</option><option value="tc">${T('顶部居中')}</option><option value="tr">${T('右上角')}</option><option value="tl">${T('左上角')}</option><option value="none">${T('不添加页码')}</option></select></div>
        <div class="field-wrap"><label class="field">${T('页码格式')}</label><select id="fmt"><option value="num">1</option><option value="of">1 / N</option><option value="dash">- 1 -</option></select></div>
      </div>
      <div class="row">
        <div class="field-wrap"><label class="field">${T('起始页码')}</label><input type="number" id="start" value="1" min="1"></div>
        <div class="field-wrap"><label class="field">${T('字号')}</label><input type="number" id="size" value="10" min="6" max="36"></div>
      </div>
      <div class="row">
        <div class="field-wrap"><label class="field">${T('页眉文字（仅 ASCII）')}</label><input type="text" id="header" placeholder="Confidential"></div>
        <div class="field-wrap"><label class="field">${T('页脚文字（仅 ASCII）')}</label><input type="text" id="footer" placeholder="waou.local"></div>
      </div>
      <div class="row">
        <div class="field-wrap"><label class="field">${T('应用范围')}</label><select id="scope"><option value="all">${T('全部页面')}</option><option value="odd">${T('仅奇数页')}</option><option value="even">${T('仅偶数页')}</option></select></div>
        <div class="field-wrap"><label class="field">${T('边距（pt）')}</label><input type="number" id="margin" value="28" min="6" max="120"></div>
      </div>
      <div class="hint">${T('内置字体不含中文字形，页眉与页脚仅支持英文字母、数字与常用符号；页码为纯数字不受影响')}</div>
      <div class="btn-row"><button class="btn primary" id="run">${T('生成 PDF')}</button><button class="btn" id="clear">${T('清空')}</button></div>
      <div id="result"></div>
    </div>`;
  const input=$('#file',root),drop=$('#drop',root),list=$('#list',root),ctrl=$('#ctrl',root),res=$('#result',root);
  function renderList(){
    list.innerHTML=files.map((f,i)=>`<div class="fileitem"><span>📄</span><span class="fn">${esc(f.name)}</span><span class="sz">${fmtSize(f.size)}</span><button class="x" data-i="${i}">✕</button></div>`).join('');
    $$('.x',list).forEach(b=>b.onclick=()=>{files.splice(+b.dataset.i,1);renderList();});
    ctrl.style.display=files.length?'block':'none';
  }
  L.bindDrop(drop,input,fs=>{files=files.concat(fs.filter(f=>/\.pdf$/i.test(f.name)||f.type==='application/pdf'));renderList();});
  $('#run',root).onclick=async()=>{
    if(!files.length) return;
    const header=$('#header',root).value.trim(), footer=$('#footer',root).value.trim();
    if(/[^\x20-\x7E]/.test(header+footer)){ toast(T('页眉与页脚仅支持 ASCII 字符')); return; }
    const pos=$('#pos',root).value, fmt=$('#fmt',root).value, scope=$('#scope',root).value;
    const start=Math.max(1,parseInt($('#start',root).value,10)||1), size=Math.min(36,Math.max(6,parseInt($('#size',root).value,10)||10));
    const margin=Math.min(120,Math.max(6,parseInt($('#margin',root).value,10)||28));
    const rows=[],failed=[];
    res.innerHTML=`<div class="empty">${T('处理中…')}</div>`;
    for(const f of files){
      try{
        const {PDFDocument,StandardFonts,rgb}=window.PDFLib;
        const doc=await PDFDocument.load(await f.arrayBuffer());
        const font=await doc.embedFont(StandardFonts.Helvetica);
        const pages=doc.getPages(),total=pages.length;
        for(let i=0;i<total;i++){
          const n=start+i;
          if(scope==='odd'&&n%2===0) continue;
          if(scope==='even'&&n%2===1) continue;
          const p=pages[i],{width,height}=p.getSize();
          const draw=(text,x,y)=>p.drawText(text,{x,y,size,font,color:rgb(0.25,0.25,0.25)});
          let numText='';
          if(pos!=='none'){
            numText=fmt==='of'?`${n} / ${start+total-1}`:fmt==='dash'?`- ${n} -`:String(n);
          }
          if(header) draw(header,margin,height-margin);
          if(footer) draw(footer,margin,margin);
          if(numText){
            const tw=font.widthOfTextAtSize(numText,size);
            const x=pos==='br'||pos==='tr'?width-margin-tw:pos==='bc'||pos==='tc'?(width-tw)/2:margin;
            const y=pos==='tl'||pos==='tc'||pos==='tr'?height-margin-size:margin;
            draw(numText,x,y);
          }
        }
        const bytes=await doc.save();
        rows.push({name:f.name,blob:new Blob([bytes],{type:'application/pdf'})});
      }catch(e){ failed.push(`${f.name}: ${e.message||T('处理失败')}`); }
    }
    renderFileRows(res,rows,failed,T('页码结果')+'.zip',T('已添加页码或页眉页脚'));
  };
  $('#clear',root).onclick=()=>{files=[];renderList();res.innerHTML='';};
});
})();
