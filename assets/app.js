/* LocalTools · 纯本地工具站 主逻辑
 * 所有文件处理均在浏览器内完成，零上传。
 */
(function(){
'use strict';

/* ---------- 工具注册 ---------- */
const TOOLS = [
  // 图片
  {id:'img-compress', group:'image',  icon:'🗜️', name:'图片压缩',     desc:'按质量或指定大小（如 200K/1M）压缩，实时预览体积'},
  {id:'img-convert',  group:'image',  icon:'🔄', name:'图片格式转换', desc:'JPG/PNG/WebP/BMP 格式互转'},
  {id:'img-resize',   group:'image',  icon:'📐', name:'图片缩放',     desc:'按比例或指定尺寸缩放图片'},
  {id:'img-exif',     group:'image',  icon:'🔒', name:'去除 EXIF',    desc:'一键清除图片元数据与隐私信息'},
  {id:'img-crop',     group:'image',  icon:'✂️', name:'图片裁剪',     desc:'自由框选与常用比例，支持证件照尺寸'},
  {id:'img-rotate',   group:'image',  icon:'🔃', name:'旋转与翻转',   desc:'批量 90°/180° 旋转、水平与垂直翻转'},
  {id:'img-watermark',group:'image',  icon:'💧', name:'图片加水印',   desc:'文字水印支持中文，可调透明度与平铺'},
  {id:'img-grid',     group:'image',  icon:'🔲', name:'九宫格切图',   desc:'按行列均匀切割，一键打包 ZIP'},
  // 程序员工具
  {id:'dev-json',     group:'dev',    icon:'🧩', name:'JSON 格式化',  desc:'格式化、压缩、校验 JSON'},
  {id:'dev-base64',   group:'dev',    icon:'🔤', name:'Base64 编解码',desc:'文本与 Base64 相互转换，支持 UTF-8'},
  {id:'dev-hash',     group:'dev',    icon:'#️⃣', name:'哈希计算',     desc:'SHA-1/256/384/512 文本哈希'},
  {id:'dev-qrcode',   group:'dev',    icon:'🔳', name:'二维码生成',   desc:'生成二维码，可导出 PNG/SVG'},
  {id:'dev-uuid',     group:'dev',    icon:'🎲', name:'UUID 生成',    desc:'批量生成 UUID v4'},
  {id:'dev-timestamp',group:'dev',    icon:'🕒', name:'时间戳转换',   desc:'Unix 秒/毫秒与日期时间互转，含 UTC/ISO'},
  {id:'dev-url',      group:'dev',    icon:'🔗', name:'URL 编解码',   desc:'URL 编码解码，自动解析查询参数'},
  {id:'dev-regex',    group:'dev',    icon:'🧪', name:'正则测试器',   desc:'实时高亮匹配、捕获组与常用表达式预设'},
  {id:'dev-diff',     group:'dev',    icon:'↔️', name:'文本 Diff',    desc:'逐行对比两段文本，高亮新增与删除'},
  {id:'dev-jwt',      group:'dev',    icon:'🔑', name:'JWT 解码',     desc:'本地解码 Header/Payload 与过期时间，不校验签名'},
  {id:'dev-color',    group:'dev',    icon:'🎨', name:'颜色转换',     desc:'HEX / RGB / HSL 互转与取色器预览'},
  {id:'dev-random',   group:'dev',    icon:'🔐', name:'安全随机生成', desc:'Web Crypto 生成密码与随机字符串，含熵评估'},
  {id:'dev-json-to-ts',group:'dev',   icon:'📜', name:'JSON 转 TS',   desc:'从 JSON 推断并生成 TypeScript 接口'},
  {id:'dev-html-escape',group:'dev',  icon:'🏷️', name:'HTML 转义',   desc:'HTML 实体转义与反转义'},
  {id:'dev-base',     group:'dev',    icon:'🔢', name:'进制转换',     desc:'二/八/十/十六进制与 Base36 互转'},
  // PDF（置于最下方）
  {id:'pdf-merge',      group:'pdf', icon:'📎', name:'PDF 合并',     desc:'多个 PDF 按顺序合并为一个'},
  {id:'pdf-split',      group:'pdf', icon:'✂️', name:'PDF 拆分',     desc:'按页码拆分或提取指定页'},
  {id:'img-to-pdf',     group:'pdf', icon:'🖼️', name:'图片转 PDF',   desc:'多张图片合成一个 PDF 文件'},
  {id:'pdf-to-image',   group:'pdf', icon:'📸', name:'PDF 转图片',   desc:'每页导出 PNG/JPG，可打包 ZIP'},
  {id:'pdf-compress',   group:'pdf', icon:'🗜️', name:'PDF 压缩',     desc:'有损重编码，显著减小体积'},
  {id:'pdf-rotate',     group:'pdf', icon:'🔃', name:'PDF 旋转',     desc:'90/180/270° 批量旋转页面'},
  {id:'pdf-delete',     group:'pdf', icon:'🗑️', name:'删除 PDF 页面', desc:'按页码或范围删除指定页'},
  {id:'pdf-watermark',  group:'pdf', icon:'💧', name:'PDF 添加水印', desc:'叠加文字水印，支持中文'},
  {id:'pdf-text',       group:'pdf', icon:'📝', name:'PDF 提取文字', desc:'提取可复制文本，导出 TXT'},
  {id:'pdf-to-word',    group:'pdf', icon:'📄', name:'PDF 转 Word',  desc:'提取文本与版式，生成可编辑 DOCX'},
  {id:'pdf-to-excel',   group:'pdf', icon:'📊', name:'PDF 转 Excel', desc:'按坐标识别表格，生成 XLSX 工作簿'},
  {id:'pdf-to-ppt',     group:'pdf', icon:'📽️', name:'PDF 转 PPT',   desc:'每页高清图片嵌入，生成 PPTX'},
  {id:'word-to-pdf',    group:'pdf', icon:'➡️', name:'Word 转 PDF',  desc:'DOCX 内容转 PDF，自动按 A4 分页'},
  {id:'excel-to-pdf',   group:'pdf', icon:'📑', name:'Excel 转 PDF', desc:'XLS/XLSX/CSV 表格转 PDF，自动适配页宽'},
];
const GROUPS = [
  {id:'image', name:'图片工具', desc:'全部在浏览器本地处理'},
  {id:'dev',   name:'程序员工具', desc:'零后端，数据不出浏览器'},
  {id:'pdf',   name:'PDF 工具', desc:'全部在浏览器本地处理'},
];
const byId = id => TOOLS.find(t=>t.id===id);
/* 保留入口但暂不放开的功能（当前全部开放） */
const COMING_SOON = new Set();

/* ---------- 主题 ---------- */
function initTheme(){
  const saved = localStorage.getItem('lt-theme');
  const dark = saved ? saved==='dark' : (window.matchMedia && matchMedia('(prefers-color-scheme:dark)').matches);
  document.documentElement.setAttribute('data-theme', dark?'dark':'light');
}
function toggleTheme(){
  const cur = document.documentElement.getAttribute('data-theme');
  const next = cur==='dark'?'light':'dark';
  document.documentElement.setAttribute('data-theme',next);
  localStorage.setItem('lt-theme',next);
}

/* ---------- 通用工具 ---------- */
const $ = (s,el=document)=>el.querySelector(s);
const $$ = (s,el=document)=>[...el.querySelectorAll(s)];
function esc(s){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
function fmtSize(b){if(b<1024)return b+' B';if(b<1048576)return (b/1024).toFixed(1)+' KB';return (b/1048576).toFixed(2)+' MB';}
let toastTimer;
function toast(msg){
  let t=$('#toast');
  if(!t){t=document.createElement('div');t.id='toast';t.className='toast';document.body.appendChild(t);}
  t.textContent=msg;t.classList.add('show');clearTimeout(toastTimer);
  toastTimer=setTimeout(()=>t.classList.remove('show'),2200);
}
function readFileAsArrayBuffer(f){return f.arrayBuffer();}
function readFileAsDataURL(f){return new Promise((res,rej)=>{const r=new FileReader();r.onload=()=>res(r.result);r.onerror=rej;r.readAsDataURL(f);});}
function loadImage(src,ms=20000){return new Promise((res,rej)=>{
  const img=new Image(); let done=false;
  const timer=setTimeout(()=>{if(!done){done=true;img.src='';rej(new Error('图片解码超时'));}},ms);
  img.onload=()=>{if(done)return;done=true;clearTimeout(timer);res(img);};
  img.onerror=()=>{if(done)return;done=true;clearTimeout(timer);rej(new Error('图片解码失败，可能格式不受支持或文件损坏'));};
  img.src=src;
});}
/* 用 ObjectURL 加载文件，避免 DataURL 把多张大图转成巨大字符串吃内存 */
function loadImageFile(f){
  const url=URL.createObjectURL(f);
  return loadImage(url).then(img=>{URL.revokeObjectURL(url);return img;},err=>{URL.revokeObjectURL(url);throw err;});
}
function download(blob,name){
  const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;
  document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
}
function zipDownload(rows,filename){
  toast('正在打包…');
  const zip=new JSZip(); rows.forEach(r=>zip.file(r.name,r.blob));
  return zip.generateAsync({type:'blob'}).then(b=>download(b,filename));
}
/* 缩略图 URL 统一管理，切换工具或重跑时释放，避免内存泄漏 */
let previewURLs=[];
function clearPreviewURLs(){previewURLs.forEach(u=>URL.revokeObjectURL(u));previewURLs=[];}
function makeThumbURL(blob){const u=URL.createObjectURL(blob);previewURLs.push(u);return u;}
/* 批量任务统一结果渲染：缩略图预览 + 逐个下载 + ZIP，失败项列出原因，不让界面卡在「处理中」 */
function batchResult(res,rows,failed,zipName,note){
  clearPreviewURLs(); closeCompare();
  const urls=rows.map(r=>makeThumbURL(r.blob));
  const failHTML=failed.length?`<div class="note" style="margin-bottom:12px;color:var(--danger)">⚠️ ${failed.length} 张处理失败：<br>${failed.map(esc).join('<br>')}</div>`:'';
  const okHTML=rows.length?`${note?`<div class="note privacy" style="margin-bottom:12px">${note}</div>`:''}
    <div class="filelist">${rows.map((r,i)=>`<div class="fileitem"><img class="thumb" src="${urls[i]}" data-p="${i}" alt="预览" title="点击预览结果"><span class="fn">${esc(r.name)}</span><span class="sz">${fmtSize(r.blob.size)}</span><button class="btn sm" data-p="${i}">预览</button><button class="btn sm" data-d="${i}">下载</button></div>`).join('')}</div>
    ${rows.length>1?`<div class="btn-row" style="margin-top:12px"><button class="btn primary" id="zipall">📦 打包下载 (ZIP)</button></div>`:''}`:'';
  res.innerHTML=`<div class="result">${failHTML}${okHTML}</div>`;
  $$('[data-d]',res).forEach(b=>b.onclick=()=>download(rows[+b.dataset.d].blob,rows[+b.dataset.d].name));
  $$('[data-p]',res).forEach(b=>b.onclick=()=>{
    const r=rows[+b.dataset.p];
    openCompare({before:r.orig,after:r.blob,title:r.name,
      beforeLabel:r.orig?fmtSize(r.orig.size):'',afterLabel:fmtSize(r.blob.size)});
  });
  const z=$('#zipall',res); if(z)z.onclick=()=>zipDownload(rows,zipName);
}
function canvasToBlob(canvas,type,quality,ms=15000){
  return new Promise((res,rej)=>{
    let done=false;
    const timer=setTimeout(()=>{if(!done){done=true;rej(new Error('图片编码超时，可能尺寸过大'));}},ms);
    const finish=b=>{
      if(done)return; done=true; clearTimeout(timer);
      if(b){res(b);return;}
      /* 目标格式不被支持或内存不足时回退 PNG，避免 Promise 永不结束 */
      if(type!=='image/png'){
        try{ canvas.toBlob(b2=>b2?res(b2):rej(new Error('图片编码失败')),'image/png'); }
        catch(e){ rej(new Error('图片编码失败')); }
      } else rej(new Error('图片编码失败'));
    };
    try{ canvas.toBlob(finish,type,quality); }
    catch(e){ finish(null); }
  });
}

/* 结果预览：原图 / 输出图滑动对比弹窗（blob URL 用完立即释放） */
let compareCleanup=null;
function closeCompare(){
  if(compareCleanup){compareCleanup();compareCleanup=null;}
  const old=$('#lt-compare'); if(old)old.remove();
}
function openCompare(opt){
  closeCompare();
  const hasBefore=!!opt.before;
  const beforeURL=hasBefore?URL.createObjectURL(opt.before):'';
  const afterURL=URL.createObjectURL(opt.after);
  const wrap=document.createElement('div');
  wrap.id='lt-compare'; wrap.className='cmp-modal';
  wrap.innerHTML=`
    <div class="cmp-box">
      <div class="cmp-head">
        <div class="cmp-title"><b>${esc(opt.title||'结果预览')}</b>${opt.info?`<span>${esc(opt.info)}</span>`:''}</div>
        <button class="icon-btn" id="cmp-close" title="关闭" aria-label="关闭">✕</button>
      </div>
      <div class="cmp-stage">
        ${hasBefore?`<img class="cmp-img" src="${beforeURL}" alt="原图">`:''}
        <div class="cmp-reveal" id="cmp-reveal"><img class="cmp-img" src="${afterURL}" alt="结果"></div>
        ${hasBefore?`<div class="cmp-line" id="cmp-line"></div>
        <span class="cmp-tag cmp-l">原图 ${esc(opt.beforeLabel||'')}</span>`:''}
        <span class="cmp-tag cmp-r">${esc(opt.afterLabel||'结果')}</span>
      </div>
      ${hasBefore?`<div class="cmp-bar"><span>◀ 原图</span><input type="range" id="cmp-range" min="0" max="100" value="50" aria-label="对比位置"><span>结果 ▶</span></div>`:''}
    </div>`;
  document.body.appendChild(wrap);
  const reveal=$('#cmp-reveal',wrap), line=$('#cmp-line',wrap), range=$('#cmp-range',wrap);
  if(hasBefore){
    function setPos(v){ const p=Math.max(0,Math.min(100,+v)); reveal.style.clipPath=`inset(0 0 0 ${p}%)`; line.style.left=p+'%'; }
    range.oninput=e=>setPos(e.target.value);
    setPos(50);
  }
  const cleanup=()=>{ if(beforeURL)URL.revokeObjectURL(beforeURL); URL.revokeObjectURL(afterURL); };
  compareCleanup=cleanup;
  $('#cmp-close',wrap).onclick=closeCompare;
  wrap.addEventListener('click',e=>{ if(e.target===wrap) closeCompare(); });
  const onKey=e=>{ if(e.key==='Escape') closeCompare(); };
  document.addEventListener('keydown',onKey);
  compareCleanup=()=>{ document.removeEventListener('keydown',onKey); cleanup(); };
}

/* 通用拖放+文件选择绑定 */
function bindDrop(zone,input,onFiles,accept){
  if(accept) input.accept=accept;
  zone.addEventListener('click',()=>input.click());
  input.addEventListener('change',()=>{if(input.files.length)onFiles([...input.files]);input.value='';});
  ['dragenter','dragover'].forEach(e=>zone.addEventListener(e,ev=>{ev.preventDefault();zone.classList.add('over');}));
  ['dragleave','drop'].forEach(e=>zone.addEventListener(e,ev=>{ev.preventDefault();zone.classList.remove('over');}));
  zone.addEventListener('drop',ev=>{
    const files=[...(ev.dataTransfer?.files||[])];
    if(files.length)onFiles(files);
  });
}
function dropHTML(title,sub,accept){
  return `<div class="drop" id="drop"><div class="big">📁</div><div class="t">${title}</div><div class="s">${sub}</div></div>
          <input type="file" id="file" multiple ${accept?`accept="${accept}"`:''}>`;
}

/* ---------- 布局 ---------- */
function shell(){
  return `<header class="topbar"><div class="wrap">
    <a class="brand" href="#/" onclick="return LT.go('/')"><span class="logo">🛠</span>LocalTools<small>纯本地工具站</small></a>
    <span class="spacer"></span>
    <span class="badge"><span class="dot"></span>零上传 · 离线可用</span>
    <button class="icon-btn" id="themeBtn" title="切换主题" aria-label="切换主题">🌙</button>
  </div></header>
  <main id="main"></main>
  <footer class="foot"><div class="wrap"><span>LocalTools · 文件永不离开你的设备</span></div></footer>
  <div class="toast" id="toast"></div>`;
}
function renderHome(){
  const groups = GROUPS.map(g=>{
    const cards = TOOLS.filter(t=>t.group===g.id).map(t=>{
      const soon = COMING_SOON.has(t.id);
      return `<button class="card${soon?' soon':''}" onclick="LT.go('/tool/${t.id}')">
        <span class="ic">${t.icon}</span>
        <span><h3>${t.name}${soon?' <span class="tag-soon">即将开放</span>':''}</h3><p>${t.desc}</p></span>
      </button>`;
    }).join('');
    return `<section class="group"><div class="group-head"><h2>${g.name}</h2><span class="desc">${g.desc}</span></div><div class="grid">${cards}</div></section>`;
  }).join('');
  $('#main').innerHTML = `<div class="wrap">
    <section class="hero">
      <h1>文件不出浏览器，<em>工具即刻用</em></h1>
      <p>图片压缩、PDF 合并拆分、开发工具——全部在本地浏览器完成。<span class="nowrap">不上传、不等待、无水印、免注册。</span></p>
      <div class="trust">
        <span>✅ 文件零上传</span><span>⚡ 即开即用</span><span>🌐 离线可用</span>
      </div>
    </section>
    ${groups}
  </div>`;
}
function renderTool(id){
  const t = byId(id);
  if(!t){renderHome();return;}
  if(COMING_SOON.has(id)){
    $('#main').innerHTML = `<div class="tool">
      <div class="crumb"><a href="#/" onclick="return LT.go('/')">首页</a> / ${t.name}</div>
      <div class="tool-head"><span class="ic">${t.icon}</span><h1>${t.name}</h1></div>
      <p class="sub">${t.desc}</p>
      <div class="soon-page">
        <div class="soon-ic">🚧</div>
        <h2>该工具即将开放</h2>
        <p>「${t.name}」功能正在准备中，目前暂未开放。<br>其他图片与程序员工具均可正常使用。</p>
        <button class="btn primary" onclick="return LT.go('/')">← 返回工具箱</button>
      </div>
    </div>`;
    return;
  }
  $('#main').innerHTML = `<div class="tool">
    <div class="crumb"><a href="#/" onclick="return LT.go('/')">首页</a> / ${t.name}</div>
    <div class="tool-head"><span class="ic">${t.icon}</span><h1>${t.name}</h1></div>
    <p class="sub">${t.desc}</p>
    <div id="toolBody"></div>
  </div>`;
  const fn = TOOL_RENDERERS[id];
  if(fn) fn($('#toolBody'));
}

/* ---------- 路由 ---------- */
function parseHash(){
  const h = location.hash.replace(/^#/,'') || '/';
  return h;
}
function route(){
  clearPreviewURLs(); closeCompare();
  const p = parseHash();
  if(p.startsWith('/tool/')) renderTool(p.slice(6));
  else renderHome();
  window.scrollTo(0,0);
}
function go(path){location.hash=path;return false;}

/* 按需加载本地大依赖：首屏只加载核心库，用到 Office 互转时才注入对应 vendor 脚本 */
const vendorPromises={};
function loadVendor(src,check){
  if(check()) return Promise.resolve();
  if(!vendorPromises[src]){
    vendorPromises[src]=new Promise((res,rej)=>{
      const s=document.createElement('script');
      s.src=src;
      s.onload=()=>check()?res():rej(new Error('依赖初始化失败：'+src));
      s.onerror=()=>{delete vendorPromises[src];rej(new Error('依赖加载失败：'+src));};
      document.head.appendChild(s);
    });
  }
  return vendorPromises[src];
}

/* ---------- 工具渲染器（在 tools.js 中填充） ---------- */
const TOOL_RENDERERS = {};

/* 暴露给 tools.js 注册 */
window.LT = {
  TOOLS, GROUPS, byId, $, $$, esc, fmtSize, toast,
  readFileAsArrayBuffer, readFileAsDataURL, loadImage, loadImageFile, download, zipDownload, batchResult, canvasToBlob,
  bindDrop, dropHTML, go, openCompare, closeCompare, clearPreviewURLs, makeThumbURL, loadVendor,
  register(id, fn){ TOOL_RENDERERS[id]=fn; },
  boot(){
    document.body.innerHTML = shell();
    initTheme();
    $('#themeBtn')?.addEventListener('click',toggleTheme);
    route();
    window.addEventListener('hashchange', route);
    /* 兜底：任何工具异步异常都不应让界面静默卡在「处理中」 */
    window.addEventListener('unhandledrejection', e=>{
      const msg=(e.reason && e.reason.message) || String(e.reason || '未知错误');
      toast('处理失败：'+msg);
      $$('.empty').forEach(el=>{ if(el.textContent.includes('处理中')) el.textContent='⚠️ 处理失败：'+msg; });
    });
    window.LT_READY = true;
  }
};

})();
