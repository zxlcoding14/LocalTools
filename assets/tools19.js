/* LocalTools · HEIC 转换
 * - img-heic  HEIC / HEIF 转 JPG / PNG / WebP，按需加载纯 JS 版 libheif（asm.js，无 WASM、不改 CSP）
 */
(function(){
'use strict';
const L=window.LT;
const {$,$$,esc,fmtSize,toast,dropHTML}=L;
const T=s=>(window.LT_I18N?window.LT_I18N.t(s):s);
const SUP=window.__LT_ENCODE_SUPPORT__;
const HEIC_RE=/\.(heic|heif|heix|hevc|hif)$/i;
const EXT_MAP={'image/png':'png','image/jpeg':'jpg','image/webp':'webp'};
const FMT_LABEL={'image/png':'PNG','image/jpeg':'JPG','image/webp':'WebP'};
const HEIC_MAX_SIDE=8000, HEIC_MAX_PIXELS=25e6;
const VENDOR='vendor/libheif-asm.js';
let libheifPromise=null;

function isHeic(f){
  return HEIC_RE.test(f.name||'') || /^image\/hei[f|c]/.test(f.type||'');
}
function ensureLibheif(){
  if(!libheifPromise){
    libheifPromise=L.loadVendor(VENDOR,()=>typeof window.libheif==='function')
      .then(()=>Promise.resolve(window.libheif()))
      .catch(e=>{libheifPromise=null;throw e;});
  }
  return libheifPromise;
}
function fmtOptions(){
  return ['image/jpeg','image/png','image/webp'].filter(m=>SUP[m])
    .map(m=>`<option value="${m}">${FMT_LABEL[m]}</option>`).join('');
}
function safeRelease(obj){
  try{ obj&&typeof obj.delete==='function'&&obj.delete(); }catch(e){}
}
function decodeHeic(lh,bytes){
  const decoder=new lh.HeifDecoder();
  try{
    const imgs=decoder.decode(bytes);
    if(!imgs||!imgs.length) throw new Error(T('无法解析 HEIC 文件'));
    /* HEIC 常附带缩略图，取面积最大的一张作为主图 */
    let best=imgs[0],area=0;
    for(const im of imgs){
      const a=im.get_width()*im.get_height();
      if(a>area){area=a;best=im;}
    }
    const w=best.get_width(),h=best.get_height();
    if(!w||!h) throw new Error(T('无法读取图片尺寸'));
    if(w>HEIC_MAX_SIDE||h>HEIC_MAX_SIDE||w*h>HEIC_MAX_PIXELS) throw new Error(T('图片尺寸超过上限'));
    const c=document.createElement('canvas'); c.width=w; c.height=h;
    const ctx=c.getContext('2d'),imageData=ctx.createImageData(w,h);
    return new Promise((res,rej)=>{
      let done=false;
      const finish=()=>{ if(done)return; done=true; safeRelease(best); };
      try{
        best.display(imageData,out=>{
          if(!out){ finish(); rej(new Error(T('HEIC 像素解码失败'))); return; }
          ctx.putImageData(out,0,0);
          finish();
          res(c);
        });
      }catch(e){ finish(); rej(e); }
    }).catch(e=>{ c.width=c.height=0; throw e; });
  } finally{ safeRelease(decoder); }
}

L.register('img-heic',root=>{
  let files=[];
  root.innerHTML=`
    ${dropHTML(T('拖入 HEIC / HEIF 图片，或点击选择'),T('支持批量转换，单文件不超过 100 MB'),'.heic,.heif,.heix,.hevc,.hif,image/heic,image/heif')}
    <div class="filelist" id="list"></div>
    <div class="panel" id="ctrl" style="display:none;margin-top:18px">
      <h2><span class="n">1</span>${T('转换设置')}</h2>
      <div class="row">
        <div class="field-wrap"><label class="field">${T('输出格式')}</label><select id="fmt"></select></div>
        <div class="field-wrap" id="qWrap"><label class="field">${T('输出质量')} <span id="qVal">92</span>%</label><input type="range" id="q" min="10" max="100" value="92"></div>
      </div>
      <div class="hint" id="hint">${T('首次转换需加载 HEIC 解码库（约 3 MB）')}</div>
      <div class="btn-row"><button class="btn primary" id="run">${T('转换全部')}</button><button class="btn" id="clear">${T('清空')}</button></div>
      <div id="result"></div>
    </div>`;
  const input=$('#file',root),drop=$('#drop',root),list=$('#list',root),ctrl=$('#ctrl',root);
  const fmtSel=$('#fmt',root),qWrap=$('#qWrap',root),q=$('#q',root),qVal=$('#qVal',root),res=$('#result',root);

  function refreshFmt(){
    const prev=fmtSel.value;
    fmtSel.innerHTML=fmtOptions();
    if(prev&&SUP[prev]) fmtSel.value=prev;
    qWrap.style.display=fmtSel.value==='image/png'?'none':'';
  }
  window.__LT_PROBE__.then(()=>{ refreshFmt(); window.LT_I18N?.refresh(); });
  fmtSel.onchange=refreshFmt;
  q.oninput=()=>{ qVal.textContent=q.value; };

  function renderList(){
    list.innerHTML=files.map((f,i)=>`<div class="fileitem"><span>📱</span><span class="fn">${esc(f.name)}</span><span class="sz">${fmtSize(f.size)}</span><button class="x" data-i="${i}">✕</button></div>`).join('');
    $$('.x',list).forEach(b=>b.onclick=()=>{files.splice(+b.dataset.i,1);renderList();});
    ctrl.style.display=files.length?'block':'none';
  }
  function addFiles(fs){
    const ok=fs.filter(f=>isHeic(f)&&f.size<=100*1024*1024);
    const bad=fs.length-ok.length;
    if(ok.length) files=files.concat(ok);
    if(bad) toast(T('已跳过非 HEIC 或超过 100 MB 的文件'));
    renderList();
  }
  L.bindDrop(drop,input,addFiles);

  $('#run',root).onclick=async()=>{
    if(!files.length) return;
    const fmt=fmtSel.value;
    if(!fmt||!SUP[fmt]){ toast(T('请等待格式检测完成')); return; }
    const quality=+q.value/100, ext=EXT_MAP[fmt], rows=[],failed=[];
    let lh=null;
    try{
      lh=await ensureLibheif();
    }catch(e){
      res.innerHTML=`<div class="note" style="color:var(--danger)">${esc(T('HEIC 解码库加载失败'))}：${esc(e.message||'')}</div>`;
      return;
    }
    for(let i=0;i<files.length;i++){
      const f=files[i];
      res.innerHTML=`<div class="empty">${T('转换中…')} (${i+1}/${files.length}) ${esc(f.name)}</div>`;
      let c=null;
      try{
        const bytes=new Uint8Array(await f.arrayBuffer());
        c=await decodeHeic(lh,bytes);
        let target=c;
        if(fmt==='image/jpeg'){
          const flat=document.createElement('canvas'); flat.width=c.width; flat.height=c.height;
          const fctx=flat.getContext('2d'); fctx.fillStyle='#fff'; fctx.fillRect(0,0,flat.width,flat.height);
          fctx.drawImage(c,0,0);
          target=flat;
        }
        const blob=await L.canvasToBlob(target,fmt,quality);
        rows.push({name:f.name.replace(/\.[^.]+$/,'')+'.'+ext,blob});
      }catch(e){ failed.push(`${f.name}: ${e.message||T('转换失败')}`); }
      finally{
        if(c)c.width=c.height=0;
      }
    }
    L.batchResult(res,rows,failed,'localtools-heic.zip');
  };
  $('#clear',root).onclick=()=>{files=[];renderList();res.innerHTML='';};
});
})();

/* 全部工具注册完成后启动（本文件为最后加载的脚本） */
window.LT.boot();
