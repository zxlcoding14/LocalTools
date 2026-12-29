/* LocalTools · 文件批量重命名 / 文件分割合并 / 文本编码转换 / Markdown 转 HTML
 * 纯前端实现，无 WASM；结果命名统一经 L.outName()
 */
(function(){
'use strict';
const L=window.LT;
const {$,$$,esc,fmtSize,toast,dropHTML}=L;
const T=s=>(window.LT_I18N?window.LT_I18N.t(s):s);

/* 通用文件结果列表（非图片结果，避免 batchResult 的图片预览弹窗） */
function renderFileRows(res,rows,failed,zipName,note){
  const failHTML=failed.length?`<div class="note" style="margin-bottom:12px;color:var(--danger)">⚠️ ${failed.length} ${T('项处理失败')}：<br>${failed.map(esc).join('<br>')}</div>`:'';
  const okHTML=rows.length?`${note?`<div class="note privacy" style="margin-bottom:12px">${note}</div>`:''}
    <div class="filelist">${rows.map((r,i)=>`<div class="fileitem"><span>📄</span><span class="fn">${esc(r.name)}</span><span class="sz">${fmtSize(r.blob.size)}</span><button class="btn sm" data-d="${i}">${T('下载')}</button></div>`).join('')}</div>
    ${rows.length>1?`<div class="btn-row" style="margin-top:12px"><button class="btn primary" id="zipall">📦 ${T('打包下载 (ZIP)')}</button></div>`:''}`:'';
  res.innerHTML=`<div class="result">${failHTML}${okHTML}</div>`;
  $$('[data-d]',res).forEach(b=>b.onclick=()=>L.download(rows[+b.dataset.d].blob,rows[+b.dataset.d].name));
  const z=$('#zipall',res); if(z)z.onclick=()=>L.zipDownload(rows,zipName);
}
L.renderFileRows=renderFileRows;

/* ---------- 1. 文件批量重命名 ---------- */
function splitName(name){
  const d=String(name).lastIndexOf('.');
  return d>0?{base:name.slice(0,d),ext:name.slice(d)}:{base:name,ext:''};
}
function safeFileName(s){
  return String(s).replace(/[\\/:*?"<>|\u0000-\u001f]+/g,'-').replace(/[. ]+$/,'').slice(0,120)||'file';
}
function dateStamp(ms){
  const d=new Date(ms||Date.now()),p=n=>String(n).padStart(2,'0');
  return `${d.getFullYear()}${p(d.getMonth()+1)}${p(d.getDate())}`;
}
function applyRename(f,i,opt){
  let {base,ext}=splitName(f.name);
  if(opt.caseMode==='lower') base=base.toLowerCase();
  else if(opt.caseMode==='upper') base=base.toUpperCase();
  else if(opt.caseMode==='title') base=base.replace(/\b\w/g,c=>c.toUpperCase());
  if(opt.find){
    if(opt.useRegex){
      try{ base=base.replace(new RegExp(opt.find,opt.ignoreCase?'gi':'g'),opt.replace); }
      catch(e){ throw new Error(T('查找正则表达式无效')); }
    }else if(opt.ignoreCase){
      const from=new RegExp(opt.find.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),'gi');
      base=base.replace(from,opt.replace);
    }else{
      base=base.split(opt.find).join(opt.replace);
    }
  }
  const num=String(opt.start+i).padStart(opt.digits,'0');
  const parts=[];
  if(opt.date) parts.push(dateStamp(f.lastModified));
  if(opt.prefix) parts.push(opt.prefix);
  if(opt.numPos==='prefix') parts.push(num);
  let out=parts.length?parts.join('')+base:base;
  if(opt.numPos==='suffix') out+=num;
  if(opt.suffix) out+=opt.suffix;
  return safeFileName(out)+ext;
}
L.register('file-rename',root=>{
  let files=[];
  root.innerHTML=`
    ${dropHTML(T('拖入文件，或点击选择'),T('批量按规则重命名，下载改名后的副本'),'')}
    <div class="filelist" id="list"></div>
    <div class="panel" id="ctrl" style="display:none;margin-top:18px">
      <h2><span class="n">1</span>${T('命名规则')}</h2>
      <div class="row">
        <div class="field-wrap"><label class="field">${T('前缀')}</label><input type="text" id="prefix" placeholder="${T('如 IMG_')}"></div>
        <div class="field-wrap"><label class="field">${T('后缀')}</label><input type="text" id="suffix" placeholder="${T('如 _final')}"></div>
      </div>
      <div class="row">
        <div class="field-wrap"><label class="field">${T('查找')}</label><input type="text" id="find" placeholder="${T('要替换的文本')}"></div>
        <div class="field-wrap"><label class="field">${T('替换为')}</label><input type="text" id="repl" placeholder="${T('可留空表示删除')}"></div>
      </div>
      <div class="row">
        <div class="field-wrap"><label class="field">${T('大小写')}</label><select id="caseMode"><option value="keep">${T('保持不变')}</option><option value="lower">${T('全部小写')}</option><option value="upper">${T('全部大写')}</option><option value="title">${T('首字母大写')}</option></select></div>
        <div class="field-wrap"><label class="field">${T('序号位置')}</label><select id="numPos"><option value="none">${T('不添加')}</option><option value="suffix">${T('末尾')}</option><option value="prefix">${T('开头')}</option></select></div>
      </div>
      <div class="row">
        <div class="field-wrap"><label class="field">${T('起始序号')}</label><input type="number" id="start" value="1" min="0"></div>
        <div class="field-wrap"><label class="field">${T('序号位数')}</label><input type="number" id="digits" value="3" min="1" max="8"></div>
      </div>
      <div class="hint">${T('浏览器无法直接改写磁盘上的文件名，请下载改名后的副本')}</div>
      <div class="btn-row"><label class="chk"><input type="checkbox" id="date"> ${T('添加修改日期前缀')}</label><label class="chk"><input type="checkbox" id="rx"> ${T('查找使用正则')}</label><label class="chk"><input type="checkbox" id="ic"> ${T('忽略大小写')}</label></div>
      <h2><span class="n">2</span>${T('预览与下载')}</h2>
      <div class="filelist" id="preview"></div>
      <div class="btn-row"><button class="btn primary" id="run">${T('应用并下载')}</button><button class="btn" id="clear">${T('清空')}</button></div>
      <div id="result"></div>
    </div>`;
  const input=$('#file',root),drop=$('#drop',root),list=$('#list',root),ctrl=$('#ctrl',root);
  const preview=$('#preview',root),res=$('#result',root);
  const opts=()=>({
    prefix:$('#prefix',root).value, suffix:$('#suffix',root).value,
    find:$('#find',root).value, replace:$('#repl',root).value,
    caseMode:$('#caseMode',root).value, numPos:$('#numPos',root).value,
    start:Math.max(0,parseInt($('#start',root).value,10)||0),
    digits:Math.min(8,Math.max(1,parseInt($('#digits',root).value,10)||1)),
    date:$('#date',root).checked, useRegex:$('#rx',root).checked, ignoreCase:$('#ic',root).checked
  });
  function renderList(){
    list.innerHTML=files.map((f,i)=>`<div class="fileitem"><span>📄</span><span class="fn">${esc(f.name)}</span><span class="sz">${fmtSize(f.size)}</span><button class="x" data-i="${i}">✕</button></div>`).join('');
    $$('.x',list).forEach(b=>b.onclick=()=>{files.splice(+b.dataset.i,1);renderList();renderPreview();});
    ctrl.style.display=files.length?'block':'none';
    renderPreview();
  }
  function renderPreview(){
    if(!files.length){preview.innerHTML='';return;}
    const opt=opts(),seen=new Map(),items=[];
    for(let i=0;i<files.length;i++){
      let next;
      try{ next=applyRename(files[i],i,opt); }
      catch(e){ items.push(`<div class="fileitem"><span class="fn">${esc(files[i].name)} → ⚠️ ${esc(e.message)}</span></div>`); continue; }
      const c=seen.get(next)||0; seen.set(next,c+1);
      if(c) next=next.replace(/(\.[^.]+)?$/,m=>`-${c+1}${m}`);
      items.push(`<div class="fileitem"><span class="fn">${esc(files[i].name)} → ${esc(next)}</span></div>`);
    }
    preview.innerHTML=items.join('');
  }
  ['prefix','suffix','find','repl','caseMode','numPos','start','digits','date','rx','ic'].forEach(id=>{
    const el=$('#'+id,root);
    el.addEventListener(el.tagName==='SELECT'||el.type==='checkbox'?'change':'input',renderPreview);
  });
  L.bindDrop(drop,input,fs=>{files=files.concat(fs);renderList();});
  $('#run',root).onclick=async()=>{
    if(!files.length) return;
    const rows=[],failed=[],opt=opts();
    res.innerHTML=`<div class="empty">${T('处理中…')}</div>`;
    for(let i=0;i<files.length;i++){
      try{
        const name=applyRename(files[i],i,opt);
        rows.push({name,blob:files[i]});
      }catch(e){ failed.push(`${files[i].name}: ${e.message}`); }
    }
    if(rows.length===1) L.download(rows[0].blob,rows[0].name);
    else if(rows.length>1) await L.zipDownload(rows,T('重命名结果')+'.zip');
    renderFileRows(res,rows,failed,T('重命名结果')+'.zip',T('已按规则生成改名副本'));
  };
  $('#clear',root).onclick=()=>{files=[];renderList();res.innerHTML='';};
});

/* ---------- 2. 文件分割与合并 ---------- */
L.register('file-split',root=>{
  let parts=[];
  root.innerHTML=`
    <div class="panel">
      <h2><span class="n">1</span>${T('文件分割')}</h2>
      <div id="splitZone">${dropHTML(T('拖入要分割的文件，或点击选择'),T('按指定大小切片，打包为 ZIP 下载'),'')}</div>
      <div class="row">
        <div class="field-wrap"><label class="field">${T('每片大小')}</label><input type="number" id="chunk" value="10" min="1" max="500"></div>
        <div class="field-wrap"><label class="field">${T('单位')}</label><select id="unit"><option value="mb">MB</option><option value="kb">KB</option></select></div>
      </div>
      <div class="btn-row"><button class="btn primary" id="doSplit">${T('开始分割')}</button><button class="btn" id="clrSplit">${T('清空')}</button></div>
      <div id="resSplit"></div>
    </div>
    <div class="panel" style="margin-top:18px">
      <h2><span class="n">2</span>${T('文件合并')}</h2>
      <div id="mergeZone">${dropHTML(T('按顺序加入分片文件，或点击选择'),T('按文件名排序后依次拼接为原文件'),'')}</div>
      <div class="filelist" id="partList"></div>
      <div class="hint">${T('建议按 .part001、.part002 顺序命名；单文件总量不超过 500 MB')}</div>
      <div class="btn-row"><button class="btn primary" id="doMerge">${T('开始合并')}</button><button class="btn" id="clrMerge">${T('清空')}</button></div>
      <div id="resMerge"></div>
    </div>`;
  const sZone=$('#splitZone',root),sIn=$('#file',sZone),sDrop=$('#drop',sZone),sRes=$('#resSplit',root);
  const mZone=$('#mergeZone',root),mIn=$('#file',mZone),mDrop=$('#drop',mZone),mList=$('#partList',root),mRes=$('#resMerge',root);

  L.bindDrop(sDrop,sIn,fs=>{
    const f=fs[0]; if(!f) return;
    const size=(parseInt($('#chunk',root).value,10)||10)*($('#unit',root).value==='kb'?1024:1048576);
    if(f.size>500*1048576){ toast(T('单文件超过 500 MB，请减小体积')); return; }
    if(size<1024){ toast(T('分片大小过小')); return; }
    const count=Math.max(1,Math.ceil(f.size/size)),rows=[];
    for(let i=0;i<count;i++){
      const blob=f.slice(i*size,Math.min(f.size,(i+1)*size));
      rows.push({name:`${f.name}.part${String(i+1).padStart(3,'0')}`,blob});
    }
    const zipName=T('分片结果')+'.zip';
    L.zipDownload(rows,zipName);
    renderFileRows(sRes,rows,[],zipName,T('已分割为')+' '+count+' '+T('个分片'));
  });
  $('#doSplit',root).onclick=()=>sIn.click();
  $('#clrSplit',root).onclick=()=>{sRes.innerHTML='';};

  function renderParts(){
    parts.sort((a,b)=>a.name.localeCompare(b.name,undefined,{numeric:true}));
    mList.innerHTML=parts.map((f,i)=>`<div class="fileitem"><span>🧩</span><span class="fn">${esc(f.name)}</span><span class="sz">${fmtSize(f.size)}</span><button class="x" data-i="${i}">✕</button></div>`).join('');
    $$('.x',mList).forEach(b=>b.onclick=()=>{parts.splice(+b.dataset.i,1);renderParts();});
  }
  L.bindDrop(mDrop,mIn,fs=>{parts=parts.concat(fs);renderParts();});
  $('#doMerge',root).onclick=()=>{
    if(!parts.length){ toast(T('请先添加分片文件')); return; }
    const total=parts.reduce((s,f)=>s+f.size,0);
    if(total>500*1048576){ toast(T('合并后超过 500 MB，请减小总量')); return; }
    const first=parts[0].name.replace(/\.part\d+$/i,'');
    const blob=new Blob(parts.map(f=>f),{type:parts[0].type||'application/octet-stream'});
    const rows=[{name:first,blob}];
    L.download(blob,first);
    renderFileRows(mRes,rows,[],T('合并结果')+'.zip',T('已按顺序合并')+' '+parts.length+' '+T('个分片'));
  };
  $('#clrMerge',root).onclick=()=>{parts=[];renderParts();mRes.innerHTML='';};
});

/* ---------- 3. 文本编码转换（修复乱码 → UTF-8） ---------- */
const ENCODINGS=['UTF-8','GB18030','GBK','Big5','Shift_JIS','EUC-KR','Windows-1252'];
const ENC_MAP={'UTF-8':'utf-8','GB18030':'gb18030','GBK':'gbk','Big5':'big5','Shift_JIS':'shift_jis','EUC-KR':'euc-kr','Windows-1252':'windows-1252'};
function decoderOK(enc){ try{ new TextDecoder(ENC_MAP[enc]); return true; }catch(e){ return false; } }
function decodeBytes(bytes,enc){
  const d=new TextDecoder(ENC_MAP[enc]||'utf-8',{fatal:enc==='UTF-8'});
  return d.decode(bytes);
}
function detectEncoding(bytes){
  try{ return {enc:'UTF-8',text:decodeBytes(bytes,'UTF-8')}; }catch(e){}
  for(const enc of ENCODINGS.slice(1)){
    if(!decoderOK(enc)) continue;
    try{
      const text=decodeBytes(bytes,enc);
      if(!/[\uFFFD]/.test(text)) return {enc,text};
    }catch(e){}
  }
  return {enc:'UTF-8',text:decodeBytes(bytes,'UTF-8')};
}
L.register('text-encoding',root=>{
  let bytes=null,sourceName='';
  const encOpts=ENCODINGS.filter(decoderOK).map(e=>`<option value="${e}">${e}</option>`).join('');
  root.innerHTML=`
    <div class="panel">
      <h2><span class="n">1</span>${T('选择文件或粘贴文本')}</h2>
      ${dropHTML(T('拖入文本文件，或点击选择'),T('支持 GBK / GB18030 / Big5 / Shift_JIS / EUC-KR 转 UTF-8'),'.txt,.csv,.md,.json,.xml,.html,.log')}
      <div class="row" style="margin-top:12px">
        <div class="field-wrap"><label class="field">${T('或直接粘贴文本')}</label><textarea id="paste" rows="4" data-no-i18n placeholder="${T('在此粘贴需要修复编码的文本')}"></textarea></div>
      </div>
      <div class="row">
        <div class="field-wrap"><label class="field">${T('源编码')}</label><select id="enc">${encOpts}</select></div>
        <div class="field-wrap"><label class="field">${T('输出')}</label><select id="bom"><option value="0">${T('UTF-8（无 BOM）')}</option><option value="1">${T('UTF-8（带 BOM）')}</option></select></div>
      </div>
      <div class="hint">${T('浏览器仅支持将旧编码解码为 UTF-8，不支持反向编码为 GBK；带 BOM 便于 Excel 正确识别中文')}</div>
      <div class="btn-row"><button class="btn primary" id="run">${T('转换')}</button><button class="btn" id="detect">${T('自动检测编码')}</button><button class="btn" id="copy">${T('复制结果')}</button><button class="btn" id="dl">${T('下载')}</button></div>
      <div id="res"></div>
    </div>`;
  const input=$('#file',root),drop=$('#drop',root),paste=$('#paste',root),encSel=$('#enc',root),res=$('#res',root);
  function convert(){
    let text='';
    if(bytes){
      try{ text=decodeBytes(bytes,encSel.value); }
      catch(e){ res.innerHTML=`<div class="note" style="color:var(--danger)">${esc(T('解码失败，请尝试其他源编码'))}</div>`; return ''; }
    }else{
      text=paste.value;
    }
    const bom=$('#bom',root).value==='1'?'\uFEFF':'';
    const blob=new Blob([bom+text],{type:'text/plain;charset=utf-8'});
    res.innerHTML=`<div class="result"><div class="note privacy" style="margin-bottom:12px">${esc(T('源编码'))}: ${esc(encSel.value)} → UTF-8${bom?' BOM':''} · ${fmtSize(blob.size)}</div>
      <textarea rows="10" readonly data-no-i18n style="width:100%">${esc(text.slice(0,20000))}</textarea>
      ${text.length>20000?`<div class="hint">${T('预览仅显示前 20000 字符，下载包含全部内容')}</div>`:''}</div>`;
    return {text:blob,blob};
  }
  let last=null;
  L.bindDrop(drop,input,async fs=>{
    const f=fs[0]; if(!f) return;
    if(f.size>50*1048576){ toast(T('文件超过 50 MB')); return; }
    bytes=new Uint8Array(await f.arrayBuffer()); sourceName=f.name.replace(/\.[^.]+$/,'')+'-utf8.txt';
    paste.value='';
    const d=detectEncoding(bytes); encSel.value=decoderOK(d.enc)?d.enc:'UTF-8';
    last=convert();
  });
  paste.addEventListener('input',()=>{ if(paste.value){bytes=null;sourceName='';} });
  $('#run',root).onclick=()=>{last=convert();};
  $('#detect',root).onclick=()=>{
    if(!bytes){ toast(T('请先选择文件')); return; }
    const d=detectEncoding(bytes); encSel.value=decoderOK(d.enc)?d.enc:'UTF-8';
    last=convert(); toast(T('检测结果')+': '+encSel.value);
  };
  $('#copy',root).onclick=async()=>{
    if(!last){ toast(T('请先转换')); return; }
    const text=await last.text.text();
    try{ await navigator.clipboard.writeText(text); toast(T('已复制')); }
    catch(e){ toast(T('复制失败，请手动记录')); }
  };
  $('#dl',root).onclick=()=>{
    if(!last){ toast(T('请先转换')); return; }
    L.download(last.blob,sourceName||'utf8.txt');
  };
});

/* ---------- 4. Markdown 转 HTML 预览 ---------- */
function loadMd(){
  return Promise.all([
    L.loadVendor('vendor/marked.min.js',()=>!!(window.marked&&window.marked.parse)),
    L.loadVendor('vendor/purify.min.js',()=>typeof window.DOMPurify?.sanitize==='function')
  ]);
}
L.register('text-markdown',root=>{
  root.innerHTML=`
    <div class="panel">
      <h2><span class="n">1</span>${T('输入 Markdown')}</h2>
      <textarea id="mdIn" rows="10" data-no-i18n placeholder="${T('在此粘贴 Markdown 文本')}" style="width:100%"></textarea>
      <div class="btn-row"><label class="chk"><input type="checkbox" id="breaks"> ${T('单换行转为换行标签')}</label><label class="chk"><input type="checkbox" id="full"> ${T('生成完整 HTML 文档')}</label></div>
      <div class="btn-row"><button class="btn primary" id="run">${T('转换并预览')}</button><button class="btn" id="copy">${T('复制 HTML')}</button><button class="btn" id="dl">${T('下载 HTML')}</button></div>
    </div>
    <div class="panel" style="margin-top:18px">
      <h2><span class="n">2</span>${T('HTML 预览')}</h2>
      <div id="preview" data-no-i18n class="md-preview"></div>
    </div>`;
  const mdIn=$('#mdIn',root),preview=$('#preview',root);
  let lastHtml='';
  function safeHtml(raw){
    let html=window.DOMPurify.sanitize(raw,{ADD_ATTR:['target']});
    html=html.replace(/<a\s/g,'<a target="_blank" rel="noopener noreferrer" ');
    return html;
  }
  function documentHTML(body){
    return `<!doctype html><html lang="zh"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Markdown</title><style>
      body{max-width:760px;margin:40px auto;padding:0 20px;font:16px/1.75 system-ui,-apple-system,sans-serif;color:#1f2937}
      h1,h2,h3,h4{line-height:1.35;margin:1.4em 0 .6em}pre{background:#f3f4f6;padding:14px;border-radius:8px;overflow:auto}
      code{font-family:ui-monospace,Consolas,monospace;background:#f3f4f6;padding:2px 5px;border-radius:4px}pre code{background:none;padding:0}
      blockquote{margin:1em 0;padding-left:14px;border-left:3px solid #d1d5db;color:#6b7280}table{border-collapse:collapse;width:100%}
      th,td{border:1px solid #e5e7eb;padding:7px 10px;text-align:left}img{max-width:100%}a{color:#2563eb}
      </style></head><body>${body}</body></html>`;
  }
  $('#run',root).onclick=async()=>{
    try{ await loadMd(); }
    catch(e){ toast(T('依赖加载失败：')+(e.message||'')); return; }
    window.marked.setOptions({breaks:$('#breaks',root).checked,gfm:true});
    const html=safeHtml(window.marked.parse(mdIn.value||''));
    lastHtml=$('#full',root).checked?documentHTML(html):html;
    preview.innerHTML=html;
  };
  $('#copy',root).onclick=async()=>{
    if(!lastHtml){ toast(T('请先转换')); return; }
    try{ await navigator.clipboard.writeText(lastHtml); toast(T('已复制')); }
    catch(e){ toast(T('复制失败，请手动记录')); }
  };
  $('#dl',root).onclick=()=>{
    if(!lastHtml){ toast(T('请先转换')); return; }
    L.download(new Blob([lastHtml],{type:'text/html;charset=utf-8'}),'document.html');
  };
});
})();
