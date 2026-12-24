/* LocalTools · ZIP 解包（纯 JS，复用 vendor/zip-core.min.js，全程在浏览器本地完成）
 * - 批量：一次加入多个 ZIP、多次累加、逐包列出内部清单，包内可勾选批量提取
 * - 密码：支持 ZipCrypto 与 WinZIP AES 加密包，错误密码给出明确提示
 * - 安全：路径规范化防目录穿越，声明体积上限防解压炸弹，可中途取消
 * - 无 WASM、无 Worker；文件只在本机内存中处理，不上传
 */
(function(){
'use strict';
const L=window.LT;
const {$,$$,esc,fmtSize,toast,download}=L;

const LIST_MAX=300;                        // 清单最多渲染的行数
const WARN_BYTES=512*1024*1024;            // 声明总量超过后提示内存风险
const LIMIT_BYTES=2*1024*1024*1024;        // 声明总量上限
const SINGLE_LIMIT=512*1024*1024;          // 单条目声明体积上限（防 zip bomb）

function zjs(){ return window.zip; }
function configure(){ try{ zjs().configure({useWebWorkers:false}); }catch(e){} }
function vis(el,on){ if(el) el.style.display=on?'':'none'; }

/* 归档内路径：统一 /、去掉 . 与 ..、去掉控制字符与盘符，防止目录穿越 */
function normPath(p){
  return String(p||'').replace(/\\/g,'/').replace(/[\u0000-\u001f]/g,'')
    .replace(/^[a-zA-Z]:/,'')
    .split('/').filter(s=>s && s!=='.' && s!=='..').join('/').slice(0,600);
}
function splitExt(path){
  const slash=path.lastIndexOf('/'), dot=path.lastIndexOf('.');
  if(dot>slash+1) return [path.slice(0,dot),path.slice(dot)];
  return [path,''];
}
function makeUnique(path,used){
  const p=normPath(path)||'file';
  if(!used.has(p.toLowerCase())){ used.add(p.toLowerCase()); return p; }
  const parts=splitExt(p), stem=parts[0], ext=parts[1];
  let i=1,c;
  do{ c=stem+' ('+(i++)+')'+ext; }while(used.has(c.toLowerCase()));
  used.add(c.toLowerCase());
  return c;
}
function fileIcon(name){
  const m=/\.([a-z0-9]+)$/i.exec(name);
  const ext=m?m[1].toLowerCase():'';
  if(/^(png|jpg|jpeg|webp|gif|bmp|svg|heic|avif|ico|tiff?)$/.test(ext)) return '🖼️';
  if(/^(pdf)$/.test(ext)) return '📕';
  if(/^(doc|docx|odt|rtf)$/.test(ext)) return '📘';
  if(/^(xls|xlsx|csv|ods)$/.test(ext)) return '📗';
  if(/^(ppt|pptx|odp)$/.test(ext)) return '📙';
  if(/^(zip|7z|rar|tar|gz|tgz|bz2|xz|iso)$/.test(ext)) return '🗜️';
  if(/^(mp3|wav|flac|m4a|ogg|aac|wma|opus)$/.test(ext)) return '🎵';
  if(/^(mp4|mov|mkv|webm|avi|m4v|flv|wmv)$/.test(ext)) return '🎬';
  return '📄';
}
/* 把引擎原始错误映射为可本地化的中文提示，原文保留在 title 上便于排查 */
function mapError(msg){
  const s=String(msg||'未知错误');
  if(/File format is not recognized|Can't find end of central directory|is this a zip file|ERR_BAD_FORMAT/i.test(s)) return '不是有效的 ZIP 文件或文件已损坏';
  if(/Invalid password|ERR_INVALID_PASSWORD/i.test(s)) return '密码错误或文件损坏';
  if(/ERR_UNSAFE_FILENAME|unsafe filename/i.test(s)) return '包含不安全的文件路径，已跳过';
  if(/ERR_CRC|Corrupted zip|checksum/i.test(s)) return '数据校验失败，文件可能已损坏';
  if(/ERR_UNSUPPORTED|not supported|Deflate64/i.test(s)) return '包含当前浏览器不支持的压缩方式';
  return s;
}

/* 只读取中央目录，不解压任何数据； ZIP 本体仍是 Blob，不驻留内存 */
async function listArchive(arch,pwd){
  const z=zjs(); configure();
  const reader=new z.ZipReader(new z.BlobReader(arch.file), {password:pwd||undefined});
  let es;
  try{ es=await reader.getEntries({password:pwd||undefined}); }
  finally{ try{ await reader.close(); }catch(e){} }
  const items=[]; let skipped=0, total=0;
  for(const e of es){
    const p=normPath(e.filename);
    if(!p){ skipped++; continue; }
    if(e.directory){ items.push({path:p+'/',dir:true,size:0,arch:arch.id,checked:true}); continue; }
    const size=+e.uncompressedSize||0;
    if(size>SINGLE_LIMIT){ skipped++; continue; }
    items.push({path:p,dir:false,size,arch:arch.id,checked:true});
    total+=size;
  }
  return {items,skipped,total};
}

/* 按来源包分组提取选中条目，支持进度与取消 */
async function extractItems(selected,pwd,findArch,onProgress,token){
  const z=zjs(); configure();
  const groups=new Map();
  for(const it of selected){
    if(!groups.has(it.arch)) groups.set(it.arch,[]);
    groups.get(it.arch).push(it);
  }
  const rows=[]; let done=0;
  for(const [aid,items] of groups){
    if(token.cancelled) throw new Error('__CANCEL__');
    const arch=findArch(aid);
    if(!arch) continue;
    const reader=new z.ZipReader(new z.BlobReader(arch.file), {password:pwd||undefined});
    try{
      const es=await reader.getEntries({password:pwd||undefined});
      const byName=new Map();
      for(const e of es){ const p=normPath(e.filename); if(p) byName.set(p,e); }
      for(const it of items){
        if(token.cancelled) throw new Error('__CANCEL__');
        const e=byName.get(it.path);
        if(!e||e.directory) continue;
        const buf=await e.getData(new z.Uint8ArrayWriter(), {password:pwd||undefined, checkSignature:true});
        rows.push({path:it.path,blob:new Blob([buf])});
        done++;
        onProgress(done/selected.length*100,it.path);
      }
    }finally{ try{ await reader.close(); }catch(e){} }
  }
  return rows;
}

L.register('file-extract',root=>{
  let archives=[], items=[], busy=false, seq=0, cancelToken=null;

  root.innerHTML=`
    <div class="panel">
      <h2><span class="n">1</span>选择压缩包</h2>
      ${L.dropHTML('拖入 ZIP 文件，或点击选择','支持一次加入多个压缩包，可分多次添加；密码对所有压缩包生效','.zip,application/zip')}
      <div class="row" style="margin-top:14px">
        <div class="field-wrap" style="margin-bottom:0">
          <label class="field" for="arcPwd">解压密码（可选）</label>
          <input type="password" id="arcPwd" autocomplete="new-password" spellcheck="false" placeholder="留空表示普通 ZIP">
        </div>
      </div>
      <div class="hint">支持标准 ZIP、ZipCrypto 与 AES 加密包；文件名即便加密也仍可见。密码仅在本机内存中用于解密，不会上传或保存。</div>
      <div class="btn-row" style="margin-top:14px;align-items:center">
        <button class="btn primary" id="read" type="button">读取文件列表</button>
        <span class="hint" id="sum" style="margin:0 0 0 auto" hidden></span>
        <button class="btn sm" id="clearAll" type="button" style="display:none">清空列表</button>
      </div>
      <div class="filelist" id="arcList" style="max-height:200px;overflow:auto;margin-top:12px"></div>
    </div>
    <div class="panel" id="itemPanel" style="display:none">
      <h2><span class="n">2</span>压缩包内容</h2>
      <div class="row" style="align-items:center">
        <div class="field-wrap" style="margin-bottom:0">
          <label class="vf-check"><input type="checkbox" id="selAll" checked><span>全选 / 取消全选</span></label>
        </div>
        <div class="field-wrap" style="margin-bottom:0">
          <input type="text" id="filter" placeholder="按文件名筛选" spellcheck="false" autocomplete="off">
        </div>
      </div>
      <div class="hint" id="itemSum"></div>
      <div class="hint" id="bigWarn" style="display:none;color:var(--warn)">声明的总体积较大，解压会占用较多内存、耗时较长，建议只勾选需要的文件；若页面无响应请减少勾选后重试。</div>
      <div class="filelist" id="list" style="max-height:360px;overflow:auto;margin-top:12px"></div>
      <div class="btn-row" style="margin-top:14px">
        <button class="btn primary" id="run" type="button">打包下载所选</button>
        <button class="btn" id="runAll" type="button">全部提取</button>
        <button class="btn" id="cancel" type="button" style="display:none">取消</button>
      </div>
      <div class="au-prog" id="prog" style="display:none">
        <div class="vf-bar"><i id="bar" style="width:0%"></i></div>
        <div class="au-prog-row"><span id="progTxt"></span><b id="progPct" data-no-i18n>0%</b></div>
      </div>
    </div>
    <div class="panel" id="outPanel" style="display:none">
      <h2><span class="n">3</span>提取结果</h2>
      <div id="out"></div>
    </div>`;

  const zone=$('#drop',root), fileInput=$('#file',root);
  const arcList=$('#arcList',root), sum=$('#sum',root), clearBtn=$('#clearAll',root);
  const pwdInput=$('#arcPwd',root), readBtn=$('#read',root);
  const itemPanel=$('#itemPanel',root), list=$('#list',root), itemSum=$('#itemSum',root), bigWarn=$('#bigWarn',root);
  const selAll=$('#selAll',root), filterInput=$('#filter',root);
  const runBtn=$('#run',root), runAllBtn=$('#runAll',root), cancelBtn=$('#cancel',root);
  const prog=$('#prog',root), bar=$('#bar',root), progTxt=$('#progTxt',root), progPct=$('#progPct',root);
  const outPanel=$('#outPanel',root), out=$('#out',root);

  function lockControls(lock){
    [readBtn,clearBtn,runBtn,runAllBtn,pwdInput,filterInput,selAll].forEach(el=>{ if(el) el.disabled=lock; });
  }
  function setProgress(p,text){
    const v=Math.max(0,Math.min(100,Math.round(+p||0)));
    bar.style.width=v+'%'; progPct.textContent=v+'%';
    if(text!==undefined) progTxt.innerHTML=`<span>正在提取：</span><b data-no-i18n title="${esc(text)}">${esc(text)}</b>`;
  }
  function renderArchives(){
    const n=archives.length;
    sum.hidden=!n; vis(clearBtn,n>0);
    if(!n){ sum.innerHTML=''; arcList.innerHTML=''; vis(itemPanel,false); vis(outPanel,false); out.innerHTML=''; vis(prog,false); return; }
    sum.innerHTML=`<b data-no-i18n>${n}</b><span> 个压缩包 · 合计 </span><b data-no-i18n>${fmtSize(archives.reduce((s,a)=>s+a.size,0))}</b>`;
    arcList.innerHTML=archives.map((a,i)=>{
      const st=a.status==='ok'?`✅ <b data-no-i18n>${a.items}</b><span> 个条目</span>`:
               a.status==='err'?`❌ <span title="${esc(a.rawError||'')}" data-no-i18n>${esc(a.error||'')}</span>`:'⏳ <span>待读取</span>';
      return `<div class="fileitem"><span>🗜️</span><span class="fn" data-no-i18n title="${esc(a.name)}">${esc(a.name)}</span><span class="sz" data-no-i18n>${fmtSize(a.size)}</span><span class="sz">${st}</span><button class="x" data-x="${i}" type="button" aria-label="移除">✕</button></div>`;
    }).join('');
    $$('[data-x]',arcList).forEach(b=>b.onclick=()=>{
      if(busy){ toast('正在处理，请稍候'); return; }
      archives.splice(+b.dataset.x,1);
      items=[]; renderArchives(); renderItems();
    });
  }
  /* 只更新摘要，不重建清单 DOM：勾选时保持节点引用与焦点 */
  function updateSummary(){
    const sel=items.filter(it=>it.checked&&!it.dir);
    const total=sel.reduce((s,it)=>s+it.size,0);
    itemSum.innerHTML=`<span>共</span> <b data-no-i18n>${items.filter(i=>!i.dir).length}</b><span> 个文件 · 已选 </span><b data-no-i18n>${sel.length}</b><span> 个 · </span><b data-no-i18n>${fmtSize(total)}</b>`;
    vis(bigWarn,total>=WARN_BYTES);
    selAll.checked=sel.length===items.filter(i=>!i.dir).length;
  }
  function renderItems(){
    const q=(filterInput.value||'').trim().toLowerCase();
    const shown=items.filter(it=>!q||it.path.toLowerCase().includes(q));
    vis(itemPanel,items.length>0);
    if(!items.length){ list.innerHTML=''; itemSum.innerHTML=''; return; }
    updateSummary();
    const rows=shown.slice(0,LIST_MAX).map(it=>{
      const idx=items.indexOf(it);
      return `<div class="fileitem"><label class="vf-check" style="flex:none"><input type="checkbox" data-c="${idx}" ${it.dir?'disabled':it.checked?'checked':''}></label>
        <span>${it.dir?'📁':fileIcon(it.path)}</span><span class="fn" data-no-i18n title="${esc(it.path)}">${esc(it.path)}</span>
        <span class="sz" data-no-i18n>${it.dir?'':fmtSize(it.size)}</span>
        ${it.dir?'':`<button class="btn sm" data-one="${idx}" type="button">下载</button>`}</div>`;
    }).join('');
    const more=shown.length>LIST_MAX?`<div class="hint" style="text-align:center">仅显示前 300 个，其余 <b data-no-i18n>${shown.length-LIST_MAX}</b> 个仍可参与提取</div>`:'';
    list.innerHTML=rows+more;
    $$('[data-c]',list).forEach(c=>c.onchange=()=>{ items[+c.dataset.c].checked=c.checked; updateSummary(); });
    $$('[data-one]',list).forEach(b=>b.onclick=()=>doExtract([items[+b.dataset.one]],true));
  }
  function addFiles(files){
    if(!files||!files.length){ toast('没有找到可添加的压缩包'); return; }
    let added=0;
    for(const f of files){
      if(!f||typeof f.size!=='number') continue;
      if(!/\.zip$/i.test(f.name)){ toast('只支持 ZIP 格式：'+f.name); continue; }
      if(archives.some(a=>a.name===f.name&&a.size===f.size)) continue;
      archives.push({id:++seq,name:f.name,file:f,size:f.size,status:'new',items:0});
      added++;
    }
    if(added) renderArchives();
  }

  /* ---------- 选择 / 拖放（可多次累加） ---------- */
  zone.addEventListener('click',()=>{ if(!busy) fileInput.click(); });
  fileInput.addEventListener('change',()=>{ if(fileInput.files.length) addFiles([...fileInput.files]); fileInput.value=''; });
  ['dragenter','dragover'].forEach(ev=>zone.addEventListener(ev,e=>{ e.preventDefault(); zone.classList.add('over'); }));
  ['dragleave','drop'].forEach(ev=>zone.addEventListener(ev,e=>{ e.preventDefault(); zone.classList.remove('over'); }));
  zone.addEventListener('drop',e=>{
    if(busy){ toast('正在处理，请稍候'); return; }
    const dt=e.dataTransfer;
    if(dt&&dt.files&&dt.files.length) addFiles([...dt.files]);
  });
  clearBtn.onclick=()=>{
    if(busy){ toast('正在处理，请稍候'); return; }
    archives=[]; items=[]; renderArchives(); renderItems();
  };

  /* ---------- 读取清单 ---------- */
  readBtn.onclick=async()=>{
    if(busy) return;
    if(!archives.length){ toast('请先选择 ZIP 压缩包'); return; }
    if(!zjs()||!zjs().ZipReader){ toast('解包组件未加载'); return; }
    const pwd=pwdInput.value||'';
    busy=true; lockControls(true);
    vis(outPanel,true); out.innerHTML='';
    vis(prog,true); setProgress(0); progTxt.innerHTML='<span>正在读取压缩包…</span>';
    const token={cancelled:false}; cancelToken=token; vis(cancelBtn,true);
    const next=[]; let ok=0, err=0, skipped=0, total=0;
    try{
      for(let i=0;i<archives.length;i++){
        if(token.cancelled) break;
        const a=archives[i];
        setProgress(i/archives.length*100);
        try{
          const r=await listArchive(a,pwd);
          a.status='ok'; a.items=r.items.filter(x=>!x.dir).length;
          next.push(...r.items); skipped+=r.skipped; total+=r.total; ok++;
        }catch(e){
          a.status='err'; a.error=mapError(e&&e.message); a.rawError=(e&&e.message)||String(e); err++;
        }
        renderArchives();
      }
      items=next; renderItems();
      vis(prog,false);
      if(token.cancelled){ out.innerHTML='<div class="note"><span>已取消读取</span></div>'; }
      else{
        const parts=[`<span>✅ 已读取 </span><b data-no-i18n>${ok}</b><span> 个压缩包，共 </span><b data-no-i18n>${items.filter(i=>!i.dir).length}</b><span> 个文件 · 声明体积 </span><b data-no-i18n>${fmtSize(total)}</b>`];
        if(err) parts.push(`<span> · </span><b data-no-i18n>${err}</b><span> 个读取失败</span>`);
        if(skipped) parts.push(`<span> · </span><b data-no-i18n>${skipped}</b><span> 个条目因路径或体积被跳过</span>`);
        out.innerHTML=`<div class="note privacy">${parts.join('')}</div>`;
        if(total>LIMIT_BYTES){ out.innerHTML+=`<div class="note" style="color:var(--danger);background:color-mix(in srgb,var(--danger) 9%,transparent)"><span>声明的总体积超过 2 GB 上限，请减少勾选或分批处理</span></div>`; }
      }
    }catch(e){
      vis(prog,false);
      out.innerHTML=`<div class="note" style="color:var(--danger);background:color-mix(in srgb,var(--danger) 9%,transparent)"><span>❌ 读取失败，原因：</span><span data-no-i18n title="${esc((e&&e.message)||'')}">${esc(mapError(e&&e.message))}</span></div>`;
    }finally{
      busy=false; cancelToken=null; vis(cancelBtn,false); lockControls(false);
    }
  };
  cancelBtn.onclick=()=>{ if(cancelToken) cancelToken.cancelled=true; };

  selAll.onchange=()=>{ items.forEach(it=>{ if(!it.dir) it.checked=selAll.checked; }); renderItems(); };
  filterInput.addEventListener('input',renderItems);

  /* ---------- 提取 ---------- */
  async function doExtract(selection,single){
    if(busy) return;
    const sel=selection.filter(it=>!it.dir&&it.checked!==false);
    if(!sel.length){ toast('请先勾选要提取的文件'); return; }
    const total=sel.reduce((s,it)=>s+it.size,0);
    if(total>LIMIT_BYTES){ toast('声明的总体积超过 2 GB 上限，请减少勾选'); return; }
    const pwd=pwdInput.value||'';
    busy=true; lockControls(true);
    vis(outPanel,true); out.innerHTML='';
    vis(prog,true); setProgress(0); progTxt.innerHTML='<span>正在提取…</span>';
    const token={cancelled:false}; cancelToken=token; vis(cancelBtn,true);
    const started=(window.performance&&performance.now)?performance.now():Date.now();
    try{
      const rows=await extractItems(sel,pwd,id=>archives.find(a=>a.id===id),(p,t)=>setProgress(p,t),token);
      if(token.cancelled){ out.innerHTML='<div class="note"><span>已取消提取</span></div>'; return; }
      const secs=(((window.performance&&performance.now)?performance.now():Date.now())-started)/1000;
      if(single&&rows.length===1){
        const r=rows[0], name=r.path.split('/').pop()||'file';
        download(r.blob,name);
        vis(prog,false);
        out.innerHTML=`<div class="note privacy"><span>✅ 已下载：</span><b data-no-i18n>${esc(name)}</b><span> · </span><b data-no-i18n>${fmtSize(r.blob.size)}</b></div>`;
        return;
      }
      setProgress(100);
      const zip=new JSZip(), used=new Set();
      for(const r of rows) zip.file(makeUnique(r.path,used),r.blob);
      const blob=await zip.generateAsync({type:'blob',compression:'DEFLATE',compressionOptions:{level:5}},m=>{
        if(m&&typeof m.percent==='number') setProgress(m.percent*0.999);
      });
      const outName=(single?'extracted':'extracted')+'.zip';
      vis(prog,false);
      const packed=rows.reduce((s,r)=>s+r.blob.size,0);
      out.innerHTML=`<div class="note privacy" style="flex-wrap:wrap">
          <span>✅ 提取完成：</span><b data-no-i18n>${rows.length}</b><span> 个文件 · 解压后 </span><b data-no-i18n>${fmtSize(packed)}</b><span> → 打包 </span><b data-no-i18n>${fmtSize(blob.size)}</b><span> · 用时 </span><b data-no-i18n>${secs.toFixed(1)} s</b>
        </div>
        <div class="filelist"><div class="fileitem"><span>📦</span><span class="fn" data-no-i18n>${outName}</span><span class="sz" data-no-i18n>${fmtSize(blob.size)}</span><button class="btn sm primary" id="dl" type="button">下载提取结果</button></div></div>`;
      $('#dl',out).onclick=()=>download(blob,outName);
      toast('提取完成');
    }catch(e){
      if(token.cancelled||/CANCEL/.test((e&&e.message)||'')){ vis(prog,false); out.innerHTML='<div class="note"><span>已取消提取</span></div>'; return; }
      vis(prog,false);
      const msg=mapError(e&&e.message);
      out.innerHTML=`<div class="note" style="color:var(--danger);background:color-mix(in srgb,var(--danger) 9%,transparent)"><span>❌ 提取失败，原因：</span><span title="${esc((e&&e.message)||'')}">${esc(msg)}</span></div>`;
    }finally{
      busy=false; cancelToken=null; vis(cancelBtn,false); lockControls(false);
    }
  }
  runBtn.onclick=()=>doExtract(items.filter(i=>i.checked),false);
  runAllBtn.onclick=()=>{ items.forEach(i=>{ if(!i.dir) i.checked=true; }); renderItems(); doExtract(items,false); };
});
})();

/* 全部工具注册完成后启动（本文件为最后加载的脚本） */
window.LT.boot();
