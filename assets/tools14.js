/* LocalTools · ZIP 打包压缩（纯 JS，复用 vendor/jszip.min.js，全程在浏览器本地完成）
 * - 批量：多选文件、选择/拖入整个文件夹（含子文件夹）、多次添加自动累加，保留目录结构
 * - 可调压缩级别（0 仅打包 / 1–9 DEFLATE），重名自动去重，进度显示与结果摘要
 * - 文件只在本机内存中处理，不上传
 */
(function(){
'use strict';
const L=window.LT;
const {$,$$,esc,fmtSize,toast,download}=L;

const LIST_MAX=200;                       // 文件列表最多渲染的行数
const WARN_BYTES=512*1024*1024;           // 超过后提示内存/耗时风险
const LIMIT_BYTES=3.5*1024*1024*1024;     // JSZip 不支持 ZIP64，且全部数据驻留内存

function vis(el,on){ if(el) el.style.display=on?'':'none'; }

/* 归档内路径：统一 /、去掉 . 与 ..、去掉控制字符，防止目录穿越 */
function normPath(p){
  return String(p||'').replace(/\\/g,'/').replace(/[\u0000-\u001f]/g,'')
    .split('/').filter(s=>s && s!=='.' && s!=='..').join('/').slice(0,600);
}
function splitExt(path){
  const slash=path.lastIndexOf('/'), dot=path.lastIndexOf('.');
  if(dot>slash+1) return [path.slice(0,dot),path.slice(dot)];
  return [path,''];
}
/* 重名自动追加 (1)、(2)…，按小写比较以兼容 Windows 解压 */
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

/* 递归读取拖入的条目（文件夹展开为相对路径），返回 {path,file} 列表 */
function readEntry(entry,prefix){
  return new Promise(resolve=>{
    if(!entry) return resolve([]);
    if(entry.isFile){
      entry.file(f=>resolve([{path:prefix+entry.name,file:f}]),()=>resolve([]));
      return;
    }
    if(entry.isDirectory){
      const reader=entry.createReader(), kids=[];
      const next=()=>reader.readEntries(async list=>{
        if(!list.length){
          const out=[];
          for(const k of kids) out.push(...await readEntry(k,prefix+entry.name+'/'));
          resolve(out);
          return;
        }
        kids.push(...list);
        next();
      },()=>resolve([]));
      next();
      return;
    }
    resolve([]);
  });
}

/* JSZip 打包：返回 Blob，带整体进度回调 */
function zipWithJsZip(list, level, onProgress){
  return new Promise((resolve,reject)=>{
    let zip;
    try{
      if(typeof JSZip!=='function') throw new Error('ZIP library is not loaded');
      zip=new JSZip();
    }catch(err){ reject(new Error('ZIP 打包组件未加载')); return; }
    for(const e of list) zip.file(e.path, e.file);
    const opts={
      type:'blob', mimeType:'application/zip', streamFiles:false,
      compression: level===0?'STORE':'DEFLATE',
      compressionOptions:{ level: Math.min(9, Math.max(1, level)) },
    };
    zip.generateAsync(opts, meta=>{
      if(meta && typeof meta.percent==='number') onProgress(meta.percent);
    }).then(resolve, err=>reject(new Error((err&&err.message)||String(err))));
  });
}

/* 加密打包：zip.js 写 AES-256（AE-2）加密 ZIP，纯 JS、无 WASM / Worker */
function zipEncrypted(list, pwd, onProgress){
  return new Promise(async (resolve,reject)=>{
    try{
      const z=window.zip;
      if(!z||!z.ZipWriter) throw new Error('加密打包组件未加载');
      try{ z.configure({useWebWorkers:false}); }catch(e){}
      const writer=new z.ZipWriter(new z.BlobWriter('application/zip'), {password:pwd, encryptionStrength:3});
      let done=0;
      for(const e of list){
        await writer.add(e.path, new z.BlobReader(e.file), {password:pwd, encryptionStrength:3});
        done++; onProgress(done/list.length*100);
      }
      const blob=await writer.close();
      resolve(blob);
    }catch(err){ reject(new Error((err&&err.message)||String(err))); }
  });
}

L.register('file-compress',root=>{
  let entries=[], usedSet=new Set(), busy=false, totalBytes=0;

  root.innerHTML=`
    <div class="panel">
      <h2><span class="n">1</span>选择文件</h2>
      ${L.dropHTML('拖入文件或文件夹，或点击选择文件','支持图片、音视频、文档等任意文件，可批量多选并分多次添加','')}
      <div class="btn-row" style="margin-top:14px;align-items:center">
        <button class="btn sm" id="pickMedia" type="button">🖼️ 选择图片/视频</button>
        <button class="btn sm" id="pickAudio" type="button">🎵 选择音频</button>
        <button class="btn sm" id="pickDir" type="button">📁 选择文件夹</button>
        <span class="hint" id="sum" style="margin:0 0 0 auto" hidden></span>
        <button class="btn sm" id="clearAll" type="button" style="display:none">清空列表</button>
      </div>
      <input type="file" id="mediaInput" multiple accept="image/*,video/*" hidden>
      <input type="file" id="audioInput" multiple accept="audio/*,.mp3,.wav,.m4a,.aac,.flac,.ogg,.oga,.opus,.aiff" hidden>
      <input type="file" id="dirInput" webkitdirectory multiple hidden>
      <div class="hint" id="iosHint" style="display:none;margin-top:10px">iOS 上请点「选择图片/视频」后从「照片图库」挑选图片与视频；文档、压缩包等请点上方拖放区，通过「浏览」或「文件」App 选取。iOS 不支持选择整个文件夹，请逐个添加文件。</div>
      <div class="filelist" id="list" style="max-height:300px;overflow:auto;margin-top:12px"></div>
    </div>
    <div class="panel" id="optPanel" style="display:none">
      <h2><span class="n">2</span>打包设置</h2>
      <div class="row">
        <div class="field-wrap">
          <label class="field" for="arcLevel">压缩级别</label>
          <select id="arcLevel">
            <option value="0">仅打包（不压缩，最快）</option>
            <option value="1">最快</option>
            <option value="3">较快</option>
            <option value="5" selected>标准（推荐）</option>
            <option value="7">较高</option>
            <option value="9">极限（最慢，体积最小）</option>
          </select>
        </div>
        <div class="field-wrap">
          <label class="field" for="arcName">压缩包名称</label>
          <div class="au-inline">
            <input type="text" id="arcName" value="archive" spellcheck="false" autocomplete="off" style="flex:1;min-width:0">
            <b data-no-i18n style="font-family:var(--mono);color:var(--text-3)">.zip</b>
          </div>
        </div>
      </div>
      <div class="row" style="margin-top:4px">
        <div class="field-wrap" style="margin-bottom:0">
          <label class="field" for="arcPwd">压缩密码（可选，AES-256 加密）</label>
          <input type="password" id="arcPwd" autocomplete="new-password" spellcheck="false" placeholder="留空表示不加密">
        </div>
      </div>
      <div class="hint">输出标准 ZIP 文件，Windows / macOS 双击即可打开，文件夹结构原样保留。压缩级别越高越慢、体积越小；JPG、MP4 等已压缩格式通常无法再明显变小。填写密码后使用 AES-256 加密文件内容，文件名仍可见；请牢记密码，丢失后无法找回。加密打包时压缩级别固定为标准。</div>
      <div class="hint" id="bigWarn" style="display:none;color:var(--warn)">文件总量较大，浏览器内打包会占用较多内存、耗时较长，建议单次不超过 1 GB；若页面无响应请减少文件后重试。</div>
      <div class="btn-row" style="margin-top:14px">
        <button class="btn primary" id="run" type="button">开始打包</button>
      </div>
      <div class="au-prog" id="prog" style="display:none">
        <div class="vf-bar"><i id="bar" style="width:0%"></i></div>
        <div class="au-prog-row"><span id="progTxt"></span><b id="progPct" data-no-i18n>0%</b></div>
      </div>
    </div>
    <div class="panel" id="outPanel" style="display:none">
      <h2><span class="n">3</span>打包结果</h2>
      <div id="out"></div>
    </div>`;

  const zone=$('#drop',root), fileInput=$('#file',root), dirInput=$('#dirInput',root);
  const mediaInput=$('#mediaInput',root), audioInput=$('#audioInput',root);
  const list=$('#list',root), sum=$('#sum',root), clearBtn=$('#clearAll',root), pickDirBtn=$('#pickDir',root);
  const pickMediaBtn=$('#pickMedia',root), pickAudioBtn=$('#pickAudio',root), iosHint=$('#iosHint',root);
  const optPanel=$('#optPanel',root), outPanel=$('#outPanel',root), out=$('#out',root);
  const lvlSel=$('#arcLevel',root), nameInput=$('#arcName',root), pwdInput=$('#arcPwd',root), bigWarn=$('#bigWarn',root);
  const runBtn=$('#run',root), prog=$('#prog',root), bar=$('#bar',root), progTxt=$('#progTxt',root), progPct=$('#progPct',root);

  function rebuildUsed(){ usedSet=new Set(entries.map(e=>e.path.toLowerCase())); }
  function renderList(){
    const n=entries.length;
    totalBytes=entries.reduce((s,e)=>s+e.size,0);
    sum.hidden=!n; vis(clearBtn,n>0); vis(optPanel,n>0); vis(bigWarn,totalBytes>=WARN_BYTES);
    if(!n){
      sum.innerHTML=''; list.innerHTML=''; vis(outPanel,false); out.innerHTML=''; vis(prog,false);
      return;
    }
    sum.innerHTML=`<b data-no-i18n>${n}</b> 个文件 · 合计 <b data-no-i18n>${fmtSize(totalBytes)}</b>`;
    const rows=entries.slice(0,LIST_MAX).map((e,i)=>`<div class="fileitem"><span>${fileIcon(e.path)}</span><span class="fn" data-no-i18n title="${esc(e.path)}">${esc(e.path)}</span><span class="sz" data-no-i18n>${fmtSize(e.size)}</span><button class="x" data-x="${i}" type="button" aria-label="移除">✕</button></div>`).join('');
    const more=n>LIST_MAX?`<div class="hint" style="text-align:center">仅显示前 200 个，其余 <b data-no-i18n>${n-LIST_MAX}</b> 个已包含在压缩包中</div>`:'';
    list.innerHTML=rows+more;
    $$('[data-x]',list).forEach(b=>b.onclick=()=>{
      if(busy){ toast('正在打包，请稍候'); return; }
      entries.splice(+b.dataset.x,1);
      rebuildUsed(); renderList();
    });
  }
  function addFiles(items){
    if(!items||!items.length){ toast('没有找到可添加的文件'); return; }
    let added=0;
    for(const it of items){
      const f=it&&it.file;
      if(!f||typeof f.size!=='number') continue;
      const path=makeUnique(it.path||f.name,usedSet);
      entries.push({path,file:f,size:f.size});
      added++;
    }
    if(added) renderList();
  }

  /* ---------- 批量选择：多选文件、选择文件夹、拖入多个文件/文件夹（可累加） ---------- */
  /* iOS / iPadOS 的 WebKit 由 accept 决定弹出哪种系统选择器：
     无 accept 只给「浏览」（文件 App），含 image/video 才会给「照片图库」。
     因此提供带 accept 的专用入口；同时 iOS 不支持 webkitdirectory，隐藏该按钮。 */
  const IS_IOS=/iPad|iPhone|iPod/.test(navigator.userAgent)||
    (navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
  if(IS_IOS){ vis(pickDirBtn,false); vis(iosHint,true); }

  zone.addEventListener('click',()=>{ if(!busy) fileInput.click(); });
  const bindPicker=(btn,input,withPath)=>{
    btn.onclick=()=>{ if(!busy) input.click(); };
    input.addEventListener('change',()=>{
      if(input.files.length) addFiles([...input.files].map(f=>({path:withPath?(f.webkitRelativePath||f.name):f.name,file:f})));
      input.value='';
    });
  };
  bindPicker(pickDirBtn,dirInput,true);
  bindPicker(pickMediaBtn,mediaInput,false);
  bindPicker(pickAudioBtn,audioInput,false);
  fileInput.addEventListener('change',()=>{
    if(fileInput.files.length) addFiles([...fileInput.files].map(f=>({path:f.name,file:f})));
    fileInput.value='';
  });
  ['dragenter','dragover'].forEach(ev=>zone.addEventListener(ev,e=>{ e.preventDefault(); zone.classList.add('over'); }));
  ['dragleave','drop'].forEach(ev=>zone.addEventListener(ev,e=>{ e.preventDefault(); zone.classList.remove('over'); }));
  zone.addEventListener('drop',e=>{
    if(busy){ toast('正在打包，请稍候'); return; }
    const dt=e.dataTransfer; if(!dt) return;
    /* webkitGetAsEntry 必须在 drop 事件同步阶段取完 */
    const roots=[];
    if(dt.items && dt.items.length){
      for(const it of [...dt.items]){
        if(it.kind!=='file') continue;
        if(typeof it.webkitGetAsEntry==='function'){
          const en=it.webkitGetAsEntry();
          if(en) roots.push(en);
        }
      }
    }
    if(roots.length){
      Promise.all(roots.map(en=>readEntry(en,''))).then(groups=>{
        const flat=[];
        for(const g of groups) flat.push(...g);
        addFiles(flat);
      });
    }else if(dt.files && dt.files.length){
      addFiles([...dt.files].map(f=>({path:f.name,file:f})));
    }
  });
  clearBtn.onclick=()=>{
    if(busy){ toast('正在打包，请稍候'); return; }
    entries=[]; usedSet.clear(); renderList();
  };

  /* ---------- 进度与结果 ---------- */
  function setProgress(p){
    const v=Math.max(0,Math.min(100,Math.round(+p||0)));
    bar.style.width=v+'%';
    progPct.textContent=v+'%';
  }
  function lockControls(lock){
    [runBtn,clearBtn,pickDirBtn,pickMediaBtn,pickAudioBtn,lvlSel,nameInput,pwdInput].forEach(el=>{ if(el) el.disabled=lock; });
  }
  function renderResult(r){
    let ratio='';
    if(r.total>0){
      const saved=Math.round((1-r.blob.size/r.total)*100);
      if(saved>0) ratio=`<span> · 体积减小 </span><b data-no-i18n>${saved}%</b>`;
      else if(saved<0) ratio=`<span> · 体积增大 </span><b data-no-i18n>${-saved}%</b>`;
      else ratio='<span> · 体积不变</span>';
    }
    out.innerHTML=`<div class="note privacy" style="margin-bottom:12px;flex-wrap:wrap">
        <span>✅ 打包完成：</span><b data-no-i18n>${r.n}</b><span> 个文件 · 原始 </span><b data-no-i18n>${fmtSize(r.total)}</b><span> → 压缩包 </span><b data-no-i18n>${fmtSize(r.blob.size)}</b>${ratio}<span> · 用时 </span><b data-no-i18n>${r.secs} s</b>${r.enc?'<span> · 已加密 (AES-256)</span>':''}
      </div>
      <div class="filelist"><div class="fileitem"><span>📦</span><span class="fn" data-no-i18n title="${esc(r.outName)}">${esc(r.outName)}</span><span class="sz" data-no-i18n>${fmtSize(r.blob.size)}</span><button class="btn sm primary" id="dl" type="button">下载压缩包</button></div></div>`;
    $('#dl',out).onclick=()=>download(r.blob,r.outName);
  }

  /* ---------- 开始打包 ---------- */
  runBtn.onclick=async()=>{
    if(busy) return;
    if(!entries.length){ toast('请先选择要打包的文件'); return; }
    const level=[0,1,3,5,7,9].includes(+lvlSel.value)?+lvlSel.value:5;
    const base=(nameInput.value||'').trim().replace(/[\\/:*?"<>|\u0000-\u001f]/g,'_').replace(/^\.+/,'')||'archive';
    const outName=base+'.zip';
    const pwd=pwdInput.value||'';
    const n=entries.length, total=totalBytes;

    if(total>LIMIT_BYTES){ toast('ZIP 打包总量超过 4 GB 上限，请分批打包'); return; }

    busy=true; lockControls(true);
    vis(outPanel,true); out.innerHTML='';
    vis(prog,true); setProgress(0); progTxt.innerHTML='正在打包…';
    const started=(window.performance&&performance.now)?performance.now():Date.now();
    try{
      const blob=pwd?await zipEncrypted(entries,pwd,p=>setProgress(p)):await zipWithJsZip(entries,level,p=>setProgress(p));
      const secs=(((window.performance&&performance.now)?performance.now():Date.now())-started)/1000;
      vis(prog,false);
      renderResult({blob,outName,n,total,secs:secs.toFixed(1),enc:!!pwd});
      toast('打包完成');
    }catch(err){
      vis(prog,false);
      const msg=(err&&err.message)?err.message:String(err);
      out.innerHTML=`<div class="note" style="color:var(--danger);background:color-mix(in srgb,var(--danger) 9%,transparent)"><span>❌ 打包失败，原因：</span><span>${esc(msg)}</span></div>`;
    }finally{
      busy=false; lockControls(false);
    }
  };
});
})();

