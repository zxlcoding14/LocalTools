/* LocalTools · 数据转换与二维码识别（全程浏览器本地处理，零上传）
 * - json-convert  JSON / CSV / YAML 互转（YAML 使用按需加载的本地 js-yaml，纯 JS）
 * - qr-scan       二维码识别（按需加载本地 jsQR，纯 JS；批量图片，解码内容原样展示）
 */
(function(){
'use strict';
const L=window.LT;
const {$,$$,esc,fmtSize,toast,download}=L;
const T=s=>(window.LT_I18N?window.LT_I18N.t(s):s);
function vis(el,on){ if(el) el.style.display=on?'':'none'; }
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
 * JSON / CSV / YAML 互转
 * ============================================================ */
function countOutsideQuotes(line,ch){
  let n=0,inQ=false;
  for(let i=0;i<line.length;i++){
    const c=line[i];
    if(c==='"'){ if(inQ&&line[i+1]==='"') i++; else inQ=!inQ; }
    else if(!inQ&&c===ch) n++;
  }
  return n;
}
function looksLikeCSV(text){
  const first=(text.replace(/^\uFEFF/,'').split(/\r\n|\r|\n/)[0]||'');
  if(!first.trim()) return false;
  /* YAML 映射行（key: value）、序列行（- item）、文档分隔符不作为 CSV，避免误判 */
  if(/^\s*[^,;\t"]+:\s/.test(first)) return false;
  if(/^\s*-\s/.test(first)||/^---/.test(first)) return false;
  return [',',';','\t'].some(d=>countOutsideQuotes(first,d)>=1);
}
function parseCSV(text){
  text=String(text).replace(/^\uFEFF/,'');
  const lines=text.split(/\r\n|\r|\n/).filter(l=>l.trim()!=='');
  let delim=',',best=0;
  if(lines.length){
    for(const d of [',',';','\t']){
      const n=countOutsideQuotes(lines[0],d);
      if(n>best){ best=n; delim=d; }
    }
  }
  const rows=[]; let row=[],field='',inQ=false,any=false;
  for(let i=0;i<text.length;i++){
    const c=text[i];
    if(inQ){
      if(c==='"'){ if(text[i+1]==='"'){ field+='"'; i++; } else inQ=false; }
      else field+=c;
    }else{
      if(c==='"'&&field===''){ inQ=true; any=true; }
      else if(c===delim){ row.push(field); field=''; any=true; }
      else if(c==='\n'||c==='\r'){
        if(c==='\r'&&text[i+1]==='\n') i++;
        row.push(field); rows.push(row); row=[]; field=''; any=false;
      }else{ field+=c; any=true; }
    }
  }
  if(field!==''||row.length||any){ row.push(field); rows.push(row); }
  return {rows:rows.filter(r=>r.length>1||(r[0]||'').trim()!==''),delim};
}
function csvRowsToData(rows){
  if(!rows.length) throw new Error('CSV 内容为空');
  const seen={};
  const keys=rows[0].map((h,i)=>{
    const t=String(h||'').trim()||('column'+(i+1));
    if(!seen[t]){ seen[t]=1; return t; }
    seen[t]++;
    return t+'_'+seen[t];
  });
  return rows.slice(1).map(r=>{
    const o={};
    keys.forEach((k,i)=>{ o[k]=r[i]===undefined?'':r[i]; });
    return o;
  });
}
function dataToCSV(data){
  let header=null, bodyRows=[];
  if(Array.isArray(data)){
    if(!data.length) throw new Error('没有可转换为 CSV 的数据');
    if(data.every(v=>v===null||typeof v!=='object')){
      header=['value']; bodyRows=data.map(v=>[v]);
    }else if(data.every(v=>Array.isArray(v))){
      bodyRows=data;
    }else if(data.some(v=>v===null||typeof v!=='object'||Array.isArray(v))){
      header=['value']; bodyRows=data.map(v=>[v]);
    }else{
      const keys=[], seen=new Set();
      for(const o of data) for(const k of Object.keys(o)) if(!seen.has(k)){ seen.add(k); keys.push(k); }
      if(!keys.length) throw new Error('没有可转换为 CSV 的字段');
      header=keys;
      bodyRows=data.map(o=>keys.map(k=>o[k]));
    }
  }else if(data&&typeof data==='object'){
    const keys=Object.keys(data);
    if(!keys.length) throw new Error('没有可转换为 CSV 的字段');
    header=keys; bodyRows=[keys.map(k=>data[k])];
  }else{
    throw new Error('当前数据不是数组或对象，无法转换为 CSV');
  }
  const cell=v=>{
    if(v===null||v===undefined) return '';
    let s=typeof v==='object'?JSON.stringify(v):String(v);
    return /[",\r\n]|^\s|\s$/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;
  };
  const out=[];
  if(header) out.push(header.map(cell).join(','));
  for(const r of bodyRows) out.push(r.map(cell).join(','));
  return out.join('\r\n')+'\r\n';
}
function yamlReady(){ return !!(window.jsyaml&&typeof window.jsyaml.load==='function'); }
async function ensureYaml(){
  if(yamlReady()) return;
  await L.loadVendor('vendor/js-yaml.min.js',yamlReady);
}
function yamlLoad(text){
  const y=window.jsyaml;
  let docs;
  try{
    docs=typeof y.loadAll==='function'?y.loadAll(text):[y.load(text)];
  }catch(err){ throw new Error(T('YAML 解析失败')+'：'+((err&&err.message)||String(err))); }
  docs=(docs||[]).filter(d=>d!==undefined);
  if(!docs.length) throw new Error('YAML 内容为空');
  return docs.length===1?docs[0]:docs;
}
function yamlDump(data){
  try{ return window.jsyaml.dump(data,{indent:2,lineWidth:-1,noRefs:true}); }
  catch(err){ throw new Error(T('YAML 生成失败')+'：'+((err&&err.message)||String(err))); }
}
function detectFormat(text){
  const s=text.trim();
  if(!s) return '';
  try{ JSON.parse(s); return 'json'; }catch(e){}
  if(/^[\[{]/.test(s)) return 'json';
  if(looksLikeCSV(s)) return 'csv';
  return 'yaml';
}

L.register('json-convert', root=>{
  let hasResult=false, lastOut=null;
  root.innerHTML=`
    <div class="panel">
      <h2><span class="n">1</span>输入数据</h2>
      <textarea id="in" placeholder="粘贴 JSON、CSV 或 YAML 内容" style="min-height:170px"></textarea>
      <div class="row narrow" style="margin-top:12px">
        <div class="field-wrap" style="margin-bottom:0">
          <label class="field" for="inFmt">输入格式</label>
          <select id="inFmt">
            <option value="auto" selected>自动检测</option>
            <option value="json">JSON</option>
            <option value="csv">CSV</option>
            <option value="yaml">YAML</option>
          </select>
        </div>
        <div class="field-wrap" style="margin-bottom:0">
          <label class="field" for="outFmt">输出格式</label>
          <select id="outFmt">
            <option value="json" selected>JSON（缩进）</option>
            <option value="jsonMin">JSON（压缩）</option>
            <option value="csv">CSV</option>
            <option value="yaml">YAML</option>
          </select>
        </div>
      </div>
      <div class="hint" id="detected"></div>
      <div class="btn-row" style="margin-top:12px">
        <button class="btn primary" id="run" type="button">转换</button>
        <button class="btn" id="clr" type="button">清空</button>
      </div>
    </div>
    <div class="panel">
      <h2><span class="n">2</span>转换结果</h2>
      <div id="err"></div>
      <textarea id="out" readonly placeholder="结果将显示在这里" style="min-height:180px"></textarea>
      <div class="hint" id="stat"></div>
      <div class="btn-row">
        <button class="btn" id="copy" type="button">📋 复制结果</button>
        <button class="btn" id="dl" type="button">⬇️ 下载文件</button>
        <button class="btn" id="swap" type="button">↪️ 继续编辑结果</button>
      </div>
      <div class="hint">CSV 首行作为表头，单元格按文本读取；转换为 CSV 时嵌套对象与数组会序列化为 JSON 字符串，下载文件会附带 UTF-8 BOM 以便 Excel 正确识别中文。YAML 使用本地 js-yaml 解析与生成（首次使用某个方向时加载），多文档 YAML 会输出为数组。</div>
    </div>`;

  const inp=$('#in',root), outArea=$('#out',root), errBox=$('#err',root), stat=$('#stat',root), detected=$('#detected',root);
  const inFmt=$('#inFmt',root), outFmt=$('#outFmt',root), runBtn=$('#run',root);

  function fmtLabel(f){ return f==='json'?'JSON':f==='csv'?'CSV':f==='yaml'?'YAML':''; }
  function updateDetected(){
    const v=inp.value;
    if(!v.trim()){ detected.innerHTML=''; return; }
    const f=detectFormat(v);
    detected.innerHTML=`<span>检测到输入格式：</span><b data-no-i18n>${fmtLabel(f)}</b>`;
  }
  inp.addEventListener('input',updateDetected);

  runBtn.onclick=async()=>{
    const text=inp.value;
    errBox.innerHTML=''; stat.innerHTML='';
    if(!text.trim()){ toast('请先输入要转换的内容'); return; }
    const chosen=inFmt.value;
    const fmt=chosen==='auto'?detectFormat(text):chosen;
    if(!fmt){ toast('无法识别输入格式'); return; }
    const target=outFmt.value;
    runBtn.disabled=true;
    const label=runBtn.textContent; runBtn.textContent='转换中…';
    try{
      if(fmt==='yaml'||target==='yaml') await ensureYaml();
      let data;
      if(fmt==='json'){
        try{ data=JSON.parse(text); }
        catch(err){ throw new Error(T('JSON 解析失败')+'：'+((err&&err.message)||String(err))); }
      }else if(fmt==='csv'){
        data=csvRowsToData(parseCSV(text).rows);
      }else{
        data=yamlLoad(text);
      }
      let out='';
      if(target==='json') out=JSON.stringify(data,null,2);
      else if(target==='jsonMin') out=JSON.stringify(data);
      else if(target==='csv') out=dataToCSV(data);
      else out=yamlDump(data);
      outArea.value=out;
      lastOut={fmt:target,text:out};
      hasResult=true;
      const name=target==='jsonMin'?'json':target;
      stat.innerHTML=`<span>✅ 已从 </span><b data-no-i18n>${fmtLabel(fmt)}</b><span> 转换为 </span><b data-no-i18n>${fmtLabel(name)}</b><span> · </span><b data-no-i18n>${out.length}</b><span> 字符</span>`;
    }catch(err){
      outArea.value=''; hasResult=false; lastOut=null;
      errBox.innerHTML=`<div class="note" style="color:var(--danger);background:color-mix(in srgb,var(--danger) 9%,transparent)"><span>❌ 转换失败：</span><span>${esc((err&&err.message)||String(err))}</span></div>`;
    }finally{
      runBtn.disabled=false; runBtn.textContent=label;
    }
  };
  $('#clr',root).onclick=()=>{ inp.value=''; outArea.value=''; errBox.innerHTML=''; stat.innerHTML=''; detected.innerHTML=''; hasResult=false; lastOut=null; inp.focus(); };
  $('#copy',root).onclick=()=>{ if(!hasResult){ toast('没有可复制的结果'); return; } copyText(outArea.value); };
  $('#dl',root).onclick=()=>{
    if(!hasResult||!lastOut){ toast('没有可下载的结果'); return; }
    const t=lastOut.fmt;
    if(t==='csv'){
      download(new Blob(['\uFEFF'+lastOut.text],{type:'text/csv;charset=utf-8'}),'data.csv');
    }else if(t==='yaml'){
      download(new Blob([lastOut.text],{type:'text/yaml;charset=utf-8'}),'data.yaml');
    }else{
      download(new Blob([lastOut.text],{type:'application/json;charset=utf-8'}),'data.json');
    }
  };
  $('#swap',root).onclick=()=>{
    if(!hasResult||!lastOut){ toast('没有可继续编辑的结果'); return; }
    inp.value=lastOut.text;
    inFmt.value=lastOut.fmt==='csv'?'csv':lastOut.fmt==='yaml'?'yaml':'json';
    outArea.value=''; stat.innerHTML=''; errBox.innerHTML='';
    hasResult=false; lastOut=null;
    updateDetected();
    toast('已把结果放入输入区');
  };
});

/* ============================================================
 * 二维码识别
 * ============================================================ */
L.register('qr-scan', root=>{
  const entries=[];
  let queueRunning=false, qrLoading=null;
  root.innerHTML=`
    <div class="panel">
      <h2><span class="n">1</span>选择图片</h2>
      ${L.dropHTML('拖入二维码图片，或点击选择','支持 PNG / JPG / WebP 等图片，可一次选择多张；请尽量使用清晰的二维码截图','image/*')}
      <div class="btn-row" style="margin-top:14px;align-items:center">
        <span class="hint" id="sum" style="margin:0" hidden></span>
        <button class="btn sm" id="clearAll" type="button" style="display:none;margin-left:auto">清空列表</button>
      </div>
      <div class="hint">识别在浏览器本地完成（jsQR 纯 JS 解码），图片不会上传；暂不支持摄像头实时扫描。</div>
    </div>
    <div class="panel" id="outPanel" style="display:none">
      <h2><span class="n">2</span>识别结果</h2>
      <div id="list"></div>
    </div>`;

  const drop=$('#drop',root), input=$('#file',root), list=$('#list',root), sum=$('#sum',root);
  const clearBtn=$('#clearAll',root), outPanel=$('#outPanel',root);

  function ensureJsQR(){
    if(typeof window.jsQR==='function') return Promise.resolve();
    if(!qrLoading) qrLoading=L.loadVendor('vendor/jsQR.min.js',()=>typeof window.jsQR==='function');
    return qrLoading;
  }
  function renderList(){
    vis(outPanel,entries.length>0);
    sum.hidden=!entries.length;
    vis(clearBtn,entries.length>0);
    const ok=entries.filter(e=>e.status==='ok').length;
    sum.innerHTML=`<span>共</span><b data-no-i18n style="margin:0 4px">${entries.length}</b><span> 张 · 识别成功 </span><b data-no-i18n style="margin:0 4px">${ok}</b><span> 张</span>`;
    list.innerHTML=entries.map((e,i)=>{
      let pill='',body='';
      if(e.status==='pending'){
        pill='<span class="verdict-pill verdict-unclear">识别中…</span>';
      }else if(e.status==='none'){
        pill='<span class="verdict-pill verdict-likely">⚠️ 未识别到二维码</span>';
      }else if(e.status==='err'){
        pill='<span class="verdict-pill verdict-confirmed">❌ 读取失败</span>';
        body=`<div class="hint">${esc(e.err||'')}</div>`;
      }else{
        const isUrl=/^https?:\/\//i.test(e.text);
        pill='<span class="verdict-pill" style="color:var(--ok);background:color-mix(in srgb,var(--ok) 10%,transparent);border-color:color-mix(in srgb,var(--ok) 30%,transparent)">✅ 识别成功</span>';
        body=`<div class="qr-text" data-no-i18n>${esc(e.text)}</div>
          <div class="btn-row" style="margin-top:8px">
            <button class="btn sm" data-cp="${i}" type="button">📋 复制内容</button>
            ${isUrl?`<a class="btn sm" href="${esc(e.text)}" target="_blank" rel="noopener noreferrer">🔗 打开链接</a>`:''}
          </div>`;
      }
      return `<div class="meta-card">
        <div class="meta-card-h">
          <img class="thumb" src="${e.thumb}" data-no-i18n alt="">
          <b><span data-no-i18n title="${esc(e.name)}">${esc(e.name)}</span></b>
          ${pill}
          <button class="btn sm" data-x="${i}" type="button" title="移除">✕</button>
        </div>
        ${body}
      </div>`;
    }).join('');
    $$('[data-cp]',list).forEach(b=>b.onclick=()=>{
      const e=entries[+b.dataset.cp]; if(e) copyText(e.text);
    });
    $$('[data-x]',list).forEach(b=>b.onclick=()=>{
      entries.splice(+b.dataset.x,1); renderList();
    });
  }

  async function decodeEntry(e){
    await ensureJsQR();
    const img=await L.loadImageFile(e.file);
    const nw=img.naturalWidth||img.width, nh=img.naturalHeight||img.height;
    if(!nw||!nh) throw new Error('无法读取图片尺寸');
    const maxSide=Math.max(nw,nh);
    const scales=[Math.min(1,1600/maxSide)];
    if(maxSide>1600) scales.push(Math.min(1,2600/maxSide));
    for(const s of scales){
      const w=Math.max(1,Math.round(nw*s)), h=Math.max(1,Math.round(nh*s));
      const c=document.createElement('canvas'); c.width=w; c.height=h;
      const ctx=c.getContext('2d',{willReadFrequently:true});
      ctx.imageSmoothingEnabled=true; ctx.imageSmoothingQuality='high';
      ctx.drawImage(img,0,0,w,h);
      const d=ctx.getImageData(0,0,w,h);
      const res=window.jsQR(d.data,w,h,{inversionAttempts:'attemptBoth'});
      if(res&&res.data) return res.data;
    }
    return '';
  }
  async function processQueue(){
    if(queueRunning) return;
    queueRunning=true;
    try{
      for(;;){
        const e=entries.find(x=>x.status==='pending');
        if(!e) break;
        try{
          const text=await decodeEntry(e);
          e.status=text?'ok':'none';
          e.text=text||'';
        }catch(err){
          e.status='err';
          e.err=(err&&err.message)?err.message:String(err);
        }
        renderList();
      }
    }finally{ queueRunning=false; }
  }
  function addFiles(files){
    const imgs=(files||[]).filter(f=>f&&((f.type&&f.type.startsWith('image/'))||/\.(png|jpe?g|webp|gif|bmp|avif)$/i.test(f.name||'')));
    if(!imgs.length){ if(files&&files.length) toast('没有可用的图片文件'); return; }
    imgs.forEach(f=>entries.push({file:f,name:f.name,thumb:L.makeThumbURL(f),status:'pending',text:'',err:''}));
    renderList();
    processQueue();
  }
  L.bindDrop(drop,input,addFiles);
  clearBtn.onclick=()=>{ entries.length=0; renderList(); };
});
})();

/* 全部工具注册完成后启动（本文件为最后加载的脚本） */
window.LT.boot();
