/* LocalTools · 合并工作台 + PDF 电子签名 + 证件照处理器 */
(function(){
'use strict';
const L=window.LT;
const {$,$$,esc,fmtSize,toast,download,bindDrop,dropHTML,outName,loadImageFile,canvasToBlob,readFileAsArrayBuffer}=L;
const T=s=>window.LT_I18N?window.LT_I18N.t(s):s;

/* =========================================================
 * 一、合并工作台：原工具内核以 registerPart 挂载，逻辑零改写
 * ========================================================= */
function tabWorkbench(root,tabs,defaultTab){
  root.innerHTML=`<div class="lt-tabs" role="tablist">${tabs.map(x=>`<button type="button" class="lt-tab" role="tab" data-k="${esc(x.id)}">${esc(T(x.label))}</button>`).join('')}</div><div id="ltTabBody"></div>`;
  const body=$('#ltTabBody',root);
  function show(k){
    $$('.lt-tab',root).forEach(b=>b.classList.toggle('active',b.dataset.k===k));
    body.innerHTML='';
    L.mountPart(k,body);
    window.LT_I18N?.refresh();
  }
  $$('.lt-tab',root).forEach(b=>b.onclick=()=>show(b.dataset.k));
  show(tabs.some(x=>x.id===defaultTab)?defaultTab:tabs[0].id);
}

function dispatchWorkbench(root,cfg,preset){
  root.innerHTML=`${dropHTML(T(cfg.title),T(cfg.sub),cfg.accept)}<div id="ltSlots"></div>`;
  const input=$('#file',root),drop=$('#drop',root),slots=$('#ltSlots',root);
  const mounted=new Map();
  function slotFor(kind){
    let body=mounted.get(kind);
    if(body)return body;
    const box=document.createElement('div');box.className='lt-slot';
    box.innerHTML=`<h3>${esc(T(cfg.labels[kind]))}</h3><div class="lt-slot-body"></div>`;
    slots.appendChild(box);
    body=$('.lt-slot-body',box);
    L.mountPart(cfg.parts[kind],body);
    const d=$('.drop',body);if(d)d.style.display='none';
    const f=$('#file',body);if(f)f.style.display='none';
    mounted.set(kind,body);
    window.LT_I18N?.refresh();
    return body;
  }
  bindDrop(drop,input,fs=>{
    const groups={};
    for(const f of fs){const k=cfg.classify(f);if(k)(groups[k]=groups[k]||[]).push(f);}
    if(!Object.keys(groups).length){toast(T(cfg.wrong));return;}
    for(const kind of Object.keys(groups)){
      const body=slotFor(kind);
      if(body.__addFiles)body.__addFiles(groups[kind]);
    }
    window.LT_I18N?.refresh();
  });
  if(preset&&cfg.parts[preset])slotFor(preset);
}

/* 1. PDF 页面整理 ← 拆分 / 删除 / 旋转 */
L.register('pdf-pages',(root,preset)=>{
  const map={split:'pdf-split',delete:'pdf-delete',rotate:'pdf-rotate'};
  tabWorkbench(root,[
    {id:'pdf-pages',label:'页面整理'},
    {id:'pdf-split',label:'按范围拆分'},
    {id:'pdf-delete',label:'按页码删除'},
    {id:'pdf-rotate',label:'批量旋转'}
  ],map[preset]||'pdf-pages');
});

/* 2. 文本批量替换与行处理 ← 文本去重排序 */
L.register('text-batch-replace',(root,preset)=>{
  tabWorkbench(root,[
    {id:'text-batch-replace',label:'批量替换与行处理'},
    {id:'text-dedupe',label:'文本去重排序'}
  ],preset==='dedupe'?'text-dedupe':'text-batch-replace');
});

/* 3. 音频格式转换 ← 音频压缩 */
L.register('audio-convert',(root,preset)=>{
  tabWorkbench(root,[
    {id:'audio-convert',label:'格式转换'},
    {id:'audio-compress',label:'音频压缩'}
  ],preset==='compress'?'audio-compress':'audio-convert');
});

/* 4. 文件元数据清理 ← 去除 EXIF / AI 元数据 / PDF / Office 元数据 */
L.register('meta-clean',(root,preset)=>dispatchWorkbench(root,{
  title:'拖入图片、PDF 或 Office 文件，或点击选择',
  sub:'检测并无损清除 EXIF / GPS / C2PA / XMP / 作者信息，自动按格式分流',
  accept:'.jpg,.jpeg,.png,.webp,.gif,.pdf,.docx,.xlsx,.pptx',
  wrong:'请选择 JPG / PNG / WebP / GIF / PDF / DOCX / XLSX / PPTX 文件',
  labels:{image:'AI 元数据清除',pdf:'PDF 元数据清理',office:'Office 元数据清除'},
  parts:{image:'img-ai-metadata',pdf:'pdf-metadata',office:'office-metadata'},
  classify:f=>{
    if(/\.(jpe?g|png|webp|gif)$/i.test(f.name)||/^image\/(jpeg|png|webp|gif)/i.test(f.type))return 'image';
    if(/\.pdf$/i.test(f.name)||f.type==='application/pdf')return 'pdf';
    if(/\.(docx|xlsx|pptx)$/i.test(f.name))return 'office';
    return null;
  }
},preset));

/* 5. AI 内容识别 ← 图片 / 音频 / 视频识别 */
L.register('ai-detect',(root,preset)=>dispatchWorkbench(root,{
  title:'拖入图片、音频或视频，或点击选择',
  sub:'解析元数据与容器结构，识别 AI 生成痕迹并导出 JSON 报告，自动按格式分流',
  accept:'image/*,audio/*,video/*,.jpg,.jpeg,.png,.webp,.gif,.mp3,.wav,.flac,.m4a,.ogg,.opus,.aac,.mp4,.mov,.m4v,.webm,.mkv',
  wrong:'请选择 JPG / PNG / WebP / GIF 图片，或 MP3 / WAV / MP4 / MOV / WebM 音视频',
  labels:{image:'AI 图片识别',audio:'AI 音频识别',video:'AI 视频识别'},
  parts:{image:'img-ai-detect',audio:'audio-ai-detect',video:'video-ai-detect'},
  classify:f=>{
    if(/\.(jpe?g|png|webp|gif)$/i.test(f.name))return 'image';
    if(/\.(mp3|wav|flac|m4a|ogg|opus|aac)$/i.test(f.name))return 'audio';
    if(/\.(mp4|mov|m4v|webm|mkv)$/i.test(f.name))return 'video';
    return null;
  }
},preset));

/* =========================================================
 * 二、PDF 电子签名
 * ========================================================= */
L.register('pdf-sign',root=>{
  let file=null,pdf=null,pages=0,sigCanvas=null,sigBlob=null,sigW=0,sigH=0;
  let pos={rx:0.55,ry:0.76},scale=28,opacity=1;
  root.innerHTML=`
    ${dropHTML(T('拖入一个 PDF，或点击选择'),T('手写、打字或上传签名，拖放定位后导出 PDF'),'application/pdf,.pdf')}
    <div class="panel" id="ctrl" style="display:none;margin-top:18px">
      <h2><span class="n">1</span>${T('制作签名')}</h2>
      <div class="lt-tabs" id="sigTabs">
        <button type="button" class="lt-tab active" data-mode="draw">${T('手写签名')}</button>
        <button type="button" class="lt-tab" data-mode="type">${T('打字签名')}</button>
        <button type="button" class="lt-tab" data-mode="upload">${T('上传签名图片')}</button>
      </div>
      <div id="sigPane" style="margin-top:14px"></div>
      <div class="btn-row"><button class="btn sm" id="sigClear" type="button">${T('清空签名')}</button><span class="hint" id="sigHint" style="margin:0"></span></div>
    </div>
    <div class="panel" id="posPanel" style="display:none;margin-top:18px">
      <h2><span class="n">2</span>${T('位置与页面')}</h2>
      <div class="row">
        <div class="field-wrap"><label class="field">${T('签署页码')}</label><select id="pageSel"></select></div>
        <div class="field-wrap"><label class="field">${T('签名宽度（页宽占比）')}</label><input type="range" id="scale" min="10" max="65" value="28"><span class="hint" id="scaleV">28%</span></div>
        <div class="field-wrap"><label class="field">${T('不透明度')}</label><select id="alpha"><option value="1" selected>100%</option><option value="0.85">85%</option><option value="0.7">70%</option></select></div>
      </div>
      <div class="hint">${T('在下方页面预览中拖动签名可调整位置')}</div>
      <div class="ps-stage" id="stage"><div class="ps-page" id="pageBox"><div class="ps-sig" id="sigBox"></div></div></div>
      <div class="btn-row" style="margin-top:16px">
        <button class="btn primary" id="run">${T('生成签名 PDF')}</button>
        <button class="btn" id="reset">${T('重新选择')}</button>
      </div>
      <div id="result"></div>
    </div>`;
  const input=$('#file',root),drop=$('#drop',root),ctrl=$('#ctrl',root),posPanel=$('#posPanel',root);
  const sigPane=$('#sigPane',root),pageSel=$('#pageSel',root),stage=$('#stage',root),pageBox=$('#pageBox',root),sigBox=$('#sigBox',root);
  const res=$('#result',root);

  function ensureCanvas(){
    if(sigCanvas)return sigCanvas;
    sigCanvas=document.createElement('canvas');sigCanvas.width=600;sigCanvas.height=200;
    sigW=600;sigH=200;
    return sigCanvas;
  }
  function trimCanvas(src){
    const d=src.getContext('2d').getImageData(0,0,src.width,src.height).data;
    let x0=src.width,y0=src.height,x1=-1,y1=-1;
    for(let y=0;y<src.height;y++)for(let x=0;x<src.width;x++){
      if(d[(y*src.width+x)*4+3]>8){
        if(x<x0)x0=x;if(x>x1)x1=x;if(y<y0)y0=y;if(y>y1)y1=y;
      }
    }
    if(x1<x0)return null;
    const pad=8;
    x0=Math.max(0,x0-pad);y0=Math.max(0,y0-pad);x1=Math.min(src.width-1,x1+pad);y1=Math.min(src.height-1,y1+pad);
    const c=document.createElement('canvas');c.width=x1-x0+1;c.height=y1-y0+1;
    c.getContext('2d').drawImage(src,x0,y0,c.width,c.height,0,0,c.width,c.height);
    return c;
  }
  function setSig(){
    if(!sigCanvas)return;
    const t=trimCanvas(sigCanvas);
    if(!t){
      sigBlob=null;sigBox.innerHTML='';posPanel.style.display='none';$('#sigHint',root).textContent='';return;
    }
    sigW=t.width;sigH=t.height;
    canvasToBlob(t,'image/png').then(b=>{
      sigBlob=b;
      sigBox.innerHTML=`<img alt="signature" data-no-i18n src="${t.toDataURL('image/png')}">`;
      posPanel.style.display='';
      renderPos();
      $('#sigHint',root).textContent=T('签名已就绪');
    });
  }
  const clearSig=()=>{
    const c=ensureCanvas();c.getContext('2d').clearRect(0,0,c.width,c.height);
    sigBlob=null;sigBox.innerHTML='';posPanel.style.display='none';$('#sigHint',root).textContent='';
    const ta=$('#typeText',sigPane);if(ta)ta.value='';
    const fi=$('#sigFile',sigPane);if(fi)fi.value='';
  };
  function drawMode(){
    sigPane.innerHTML=`<canvas class="ps-draw" id="drawPad" width="600" height="200"></canvas>`;
    const pad=$('#drawPad',sigPane),ctx=pad.getContext('2d');
    const c=ensureCanvas();c.getContext('2d').clearRect(0,0,c.width,c.height);
    let drawing=false,last=null;
    const pt=e=>{const r=pad.getBoundingClientRect();return {x:(e.clientX-r.left)*pad.width/r.width,y:(e.clientY-r.top)*pad.height/r.height};};
    pad.addEventListener('pointerdown',e=>{drawing=true;last=pt(e);pad.setPointerCapture(e.pointerId);});
    pad.addEventListener('pointermove',e=>{
      if(!drawing)return;const p=pt(e);
      ctx.strokeStyle='#111';ctx.lineWidth=3.2;ctx.lineCap='round';ctx.lineJoin='round';
      ctx.beginPath();ctx.moveTo(last.x,last.y);ctx.lineTo(p.x,p.y);ctx.stroke();
      const cctx=c.getContext('2d');cctx.strokeStyle='#111';cctx.lineWidth=3.2;cctx.lineCap='round';cctx.lineJoin='round';
      cctx.beginPath();cctx.moveTo(last.x,last.y);cctx.lineTo(p.x,p.y);cctx.stroke();
      last=p;
    });
    const end=()=>{if(drawing){drawing=false;setSig();}};
    pad.addEventListener('pointerup',end);pad.addEventListener('pointercancel',end);
  }
  function typeMode(){
    sigPane.innerHTML=`
      <div class="row"><div class="field-wrap"><label class="field">${T('签名文字')}</label><input type="text" id="typeText" placeholder="${T('输入你的姓名')}"></div>
      <div class="field-wrap"><label class="field">${T('字体风格')}</label><select id="fontSel"><option value='italic 700 68px "KaiTi","STKaiti",serif'>${T('行楷')}</option><option value='700 68px "SimSun","Songti SC",serif'>${T('宋体')}</option><option value='italic 600 72px "Brush Script MT","Segoe Script",cursive'>${T('手写体')}</option></select></div>
      <div class="field-wrap"><label class="field">${T('字号')}</label><input type="range" id="fontSize" min="32" max="100" value="68"></div></div>
      <canvas class="ps-draw" id="typePad" width="600" height="200"></canvas>`;
    const c=ensureCanvas(),ctx=c.getContext('2d'),t=$('#typePad',sigPane).getContext('2d');
    ctx.clearRect(0,0,c.width,c.height);sigBlob=null;posPanel.style.display='none';
    const render=()=>{
      ctx.clearRect(0,0,c.width,c.height);t.clearRect(0,0,600,200);
      const v=$('#typeText',sigPane).value.trim();
      const sz=$('#fontSize',sigPane).value;
      ctx.font=$('#fontSel',sigPane).value.replace(/\d+px/,sz+'px');
      ctx.fillStyle='#111';ctx.textAlign='center';ctx.textBaseline='middle';
      if(v)ctx.fillText(v,c.width/2,c.height/2);
      t.drawImage(c,0,0);
      setSig();
    };
    ['typeText','fontSel','fontSize'].forEach(id=>{
      const el=$('#'+id,sigPane);el.addEventListener('input',render);el.addEventListener('change',render);
    });
  }
  function uploadMode(){
    sigPane.innerHTML=`<div class="row"><div class="field-wrap"><label class="field">${T('选择签名图片（PNG 透明底最佳）')}</label><input type="file" id="sigFile" accept="image/*"></div></div>`;
    const c=ensureCanvas(),ctx=c.getContext('2d');
    $('#sigFile',sigPane).onchange=async e=>{
      const f=e.target.files[0];if(!f)return;
      try{
        const img=await loadImageFile(f);
        ctx.clearRect(0,0,c.width,c.height);
        const s=Math.min(c.width/img.naturalWidth,c.height/img.naturalHeight);
        const w=img.naturalWidth*s,h=img.naturalHeight*s;
        ctx.drawImage(img,(c.width-w)/2,(c.height-h)/2,w,h);
        setSig();
      }catch(err){toast(T('图片读取失败'));}
    };
  }
  $$('#sigTabs .lt-tab',root).forEach(b=>b.onclick=()=>{
    $$('#sigTabs .lt-tab',root).forEach(x=>x.classList.toggle('active',x===b));
    const m=b.dataset.mode;
    if(m==='draw')drawMode();else if(m==='type')typeMode();else uploadMode();
    window.LT_I18N?.refresh();
  });
  $('#sigClear',root).onclick=clearSig;

  function renderPos(){
    const ratio=pageBox.dataset.ratio?+pageBox.dataset.ratio:0.707;
    sigBox.style.width=scale+'%';
    sigBox.style.left=(pos.rx*100)+'%';
    sigBox.style.top=(pos.ry*100)+'%';
    sigBox.style.opacity=opacity;
    const img=sigBox.querySelector('img');
    if(img)img.style.aspectRatio=(sigW/sigH)+'';
  }
  let drag=null;
  sigBox.addEventListener('pointerdown',e=>{
    if(!sigBlob)return;
    const r=pageBox.getBoundingClientRect();
    drag={dx:e.clientX-r.left-sigBox.offsetLeft,dy:e.clientY-r.top-sigBox.offsetTop};
    sigBox.setPointerCapture(e.pointerId);
  });
  sigBox.addEventListener('pointermove',e=>{
    if(!drag)return;
    const r=pageBox.getBoundingClientRect();
    const w=sigBox.offsetWidth,h=sigBox.offsetHeight;
    pos.rx=Math.max(0,Math.min(1,(e.clientX-r.left-drag.dx)/r.width));
    pos.ry=Math.max(0,Math.min(1,(e.clientY-r.top-drag.dy)/r.height));
    pos.rx=Math.min(pos.rx,1-w/r.width);pos.ry=Math.min(pos.ry,1-h/r.height);
    renderPos();
  });
  const endDrag=()=>{drag=null;};
  sigBox.addEventListener('pointerup',endDrag);sigBox.addEventListener('pointercancel',endDrag);

  $('#scale',root).oninput=e=>{scale=+e.target.value;$('#scaleV',root).textContent=scale+'%';renderPos();};
  $('#alpha',root).onchange=e=>{opacity=+e.target.value;renderPos();};

  bindDrop(drop,input,async fs=>{
    const f=fs.find(x=>x.type==='application/pdf'||/\.pdf$/i.test(x.name));
    if(!f){toast(T('请选择 PDF 文件'));return;}
    file=f;
    try{
      pdf=await PDFLib.PDFDocument.load(await readFileAsArrayBuffer(f));
      pages=pdf.getPageCount();
      pageSel.innerHTML=`<option value="last">${T('最后一页')} (${pages})</option><option value="all">${T('全部页面')} (${pages})</option>`+
        Array.from({length:pages},(_,i)=>`<option value="${i}">${T('第')} ${i+1} ${T('页')}</option>`).join('');
      const p=pdf.getPage(pages-1);
      pageBox.dataset.ratio=(p.getWidth()/p.getHeight())+'';
      pageBox.style.aspectRatio=(p.getWidth()/p.getHeight())+'';
      ctrl.style.display='';res.innerHTML='';
      clearSig();drawMode();
    }catch(e){toast(T('无法读取 PDF：')+(e.message||''));}
  },'application/pdf,.pdf');

  $('#run',root).onclick=async()=>{
    if(!pdf||!sigBlob)return toast(T('请先制作签名'));
    let idxs=[];
    if(pageSel.value==='last')idxs=[pages-1];
    else if(pageSel.value==='all')idxs=Array.from({length:pages},(_,i)=>i);
    else idxs=[+pageSel.value];
    res.innerHTML=`<div class="empty">${T('正在生成 PDF…')}</div>`;
    try{
      const doc=await PDFLib.PDFDocument.load(await readFileAsArrayBuffer(file));
      const img=await doc.embedPng(await sigBlob.arrayBuffer());
      for(const i of idxs){
        const p=doc.getPage(i);const {width,height}=p.getSize();
        const w=width*(scale/100),h=w*(sigH/sigW);
        const x=Math.max(0,Math.min(width-w,pos.rx*(width-w)));
        const y=Math.max(0,Math.min(height-h,(1-pos.ry)*height-h));
        p.drawImage(img,{x,y,width:w,height:h,opacity});
      }
      const blob=new Blob([await doc.save()],{type:'application/pdf'});
      res.innerHTML=`<div class="result"><div class="note privacy" style="margin-bottom:12px">✅ ${T('已签署')} ${idxs.length} ${T('页')} · ${fmtSize(blob.size)}</div><button class="btn primary" id="dl">⬇️ ${T('下载 PDF')}</button></div>`;
      $('#dl',res).onclick=()=>download(blob,outName(file.name,'pdf-sign'));
    }catch(e){res.innerHTML=`<div class="note" style="color:var(--danger)">⚠️ ${esc(e.message||T('生成失败'))}</div>`;}
  };
  $('#reset',root).onclick=()=>{file=null;pdf=null;ctrl.style.display='';posPanel.style.display='none';res.innerHTML='';clearSig();};
});

/* =========================================================
 * 三、证件照处理器
 * ========================================================= */
L.register('id-photo',root=>{
  const SPECS=[
    ['一寸','295×413',295,413],
    ['二寸','413×579',413,579],
    ['小二寸','413×531',413,531],
    ['身份证','358×441',358,441],
    ['护照','354×472',354,472],
    ['公考 / 教资','295×413',295,413]
  ];
  let file=null,img=null,outCanvas=null,outBlob=null;
  root.innerHTML=`
    ${dropHTML(T('拖入一张照片，或点击选择'),T('按证件规格裁剪、换底色并压缩到指定 KB，全程本地处理'),'image/*')}
    <div class="panel" id="ctrl" style="display:none;margin-top:18px">
      <h2><span class="n">1</span>${T('规格与底色')}</h2>
      <div class="row">
        <div class="field-wrap"><label class="field">${T('照片规格')}</label><select id="spec"></select></div>
        <div class="field-wrap"><label class="field">${T('背景颜色')}</label><select id="bg">
          <option value="keep">${T('保留原背景')}</option>
          <option value="#ffffff" selected>${T('白底')}</option>
          <option value="#438edb">${T('蓝底（标准）')}</option>
          <option value="#ff0000">${T('红底')}</option>
          <option value="#00b050">${T('绿底')}</option>
          <option value="transparent">${T('透明背景')}</option>
        </select></div>
        <div class="field-wrap"><label class="field">${T('换底色容差')}</label><input type="range" id="tol" min="10" max="90" value="42"></div>
      </div>
      <div class="row">
        <div class="field-wrap"><label class="field">${T('宽度 (px)')}</label><input type="number" id="w" min="50" max="3000" value="295"></div>
        <div class="field-wrap"><label class="field">${T('高度 (px)')}</label><input type="number" id="h" min="50" max="3000" value="413"></div>
        <div class="field-wrap"><label class="field">${T('输出压缩')}</label><select id="cmp">
          <option value="none">${T('不限制大小')}</option>
          <option value="target" selected>${T('压缩至指定 KB')}</option>
        </select></div>
        <div class="field-wrap" id="kbWrap"><label class="field">${T('目标大小')}</label><input type="text" id="kb" value="20K" placeholder="${T('如 20K / 50K / 100K')}"></div>
      </div>
      <div class="hint">${T('按目标宽高比居中裁剪，可微调取景；换底色仅替换与四角背景相近的连通区域')}</div>
      <div class="row">
        <div class="field-wrap"><label class="field">${T('水平位置')}</label><input type="range" id="panX" min="0" max="100" value="50"></div>
        <div class="field-wrap"><label class="field">${T('垂直位置')}</label><input type="range" id="panY" min="0" max="100" value="50"></div>
        <div class="field-wrap"><label class="field">${T('缩放')}</label><input type="range" id="zoom" min="100" max="300" value="100"></div>
      </div>
      <div class="ip-preview"><canvas id="prev"></canvas></div>
      <div class="btn-row" style="margin-top:16px">
        <button class="btn primary" id="run">${T('生成证件照')}</button>
        <button class="btn" id="layout">${T('生成 A4 排版图')}</button>
      </div>
      <div id="result"></div>
    </div>`;
  const input=$('#file',root),drop=$('#drop',root),ctrl=$('#ctrl',root),sel=$('#spec',root);
  const prev=$('#prev',root),res=$('#result',root);
  sel.innerHTML=SPECS.map((s,i)=>`<option value="${i}"${i===0?' selected':''}>${esc(T(s[0]))} (${s[1]})</option>`).join('')+`<option value="custom">${T('自定义尺寸')}</option>`;
  const W=()=>Math.max(50,Math.min(3000,+$('#w',root).value||295));
  const H=()=>Math.max(50,Math.min(3000,+$('#h',root).value||413));

  function hexRGB(hex){return [parseInt(hex.slice(1,3),16),parseInt(hex.slice(3,5),16),parseInt(hex.slice(5,7),16)];}
  function replaceBg(c,bg,tol){
    if(bg==='keep')return;
    const ctx=c.getContext('2d',{willReadFrequently:true}),w=c.width,h=c.height;
    const d=ctx.getImageData(0,0,w,h),a=d.data;
    const corner=[[0,0],[w-1,0],[0,h-1],[w-1,h-1]];
    let br=0,bg_=0,bb=0,n=0;
    for(const [cx,cy] of corner){
      for(let y=Math.max(0,cy-4);y<Math.min(h,cy+5);y++)for(let x=Math.max(0,cx-4);x<Math.min(w,cx+5);x++){
        const i=(y*w+x)*4;if(a[i+3]<10)continue;
        br+=a[i];bg_+=a[i+1];bb+=a[i+2];n++;
      }
    }
    if(!n)return;
    br/=n;bg_/=n;bb/=n;
    const limit=tol*2.6,soft=limit*1.35;
    const dist=(i)=>Math.sqrt((a[i]-br)**2+(a[i+1]-bg_)**2+(a[i+2]-bb)**2);
    const mask=new Uint8Array(w*h),stack=[];
    const tryPush=(x,y)=>{
      const p=y*w+x;if(mask[p])return;
      const dd=dist(p*4);if(dd>soft)return;
      mask[p]=1;stack.push(p);
    };
    for(let x=0;x<w;x++){tryPush(x,0);tryPush(x,h-1);}
    for(let y=0;y<h;y++){tryPush(0,y);tryPush(w-1,y);}
    while(stack.length){
      const p=stack.pop(),x=p%w,y=(p-x)/w;
      if(x>0)tryPush(x-1,y);if(x<w-1)tryPush(x+1,y);
      if(y>0)tryPush(x,y-1);if(y<h-1)tryPush(x,y+1);
    }
    const target=bg==='transparent'?null:hexRGB(bg);
    for(let p=0;p<w*h;p++){
      if(!mask[p])continue;
      const i=p*4,dd=dist(i);
      const alpha=dd<=limit?1:Math.max(0,1-(dd-limit)/(soft-limit));
      if(target){
        a[i]=Math.round(a[i]*(1-alpha)+target[0]*alpha);
        a[i+1]=Math.round(a[i+1]*(1-alpha)+target[1]*alpha);
        a[i+2]=Math.round(a[i+2]*(1-alpha)+target[2]*alpha);
        a[i+3]=255;
      }else{
        a[i+3]=Math.round(a[i+3]*(1-alpha));
      }
    }
    ctx.putImageData(d,0,0);
  }
  function render(){
    if(!img)return;
    const w=W(),h=H(),c=document.createElement('canvas');c.width=w;c.height=h;
    const ctx=c.getContext('2d'),ar=w/h,iw=img.naturalWidth,ih=img.naturalHeight;
    let cw=iw,ch=iw/ar;
    if(ch>ih){ch=ih;cw=ih*ar;}
    const z=+ $('#zoom',root).value/100;
    cw/=z;ch/=z;
    const sx=Math.max(0,Math.min(iw-cw,(iw-cw)*(+$('#panX',root).value/100)));
    const sy=Math.max(0,Math.min(ih-ch,(ih-ch)*(+$('#panY',root).value/100)));
    ctx.drawImage(img,sx,sy,cw,ch,0,0,w,h);
    replaceBg(c,$('#bg',root).value,+$('#tol',root).value);
    outCanvas=c;
    prev.width=Math.min(w,180);prev.height=Math.min(h,252);
    prev.getContext('2d').drawImage(c,0,0,prev.width,prev.height);
    outBlob=null;
  }
  function parseKB(str){
    const m=/^([\d.]+)\s*(k|kb|m|mb)?$/i.exec(String(str||'').trim());
    if(!m)return 200*1024;
    const v=parseFloat(m[1]),unit=(m[2]||'k').toLowerCase();
    return Math.round(v*(unit.startsWith('m')?1048576:1024));
  }
  async function compress(c,target){
    const mime=$('#bg',root).value==='transparent'?'image/png':'image/jpeg';
    if(mime==='image/png'||$('#cmp',root).value!=='target')return canvasToBlob(c,mime,0.92);
    let best=await canvasToBlob(c,'image/jpeg',0.92);
    if(best.size<=target)return best;
    let lo=0.1,hi=0.92;
    for(let i=0;i<9;i++){
      const q=(lo+hi)/2,cur=await canvasToBlob(c,'image/jpeg',q);
      if(cur.size<=target){best=cur;lo=q;}else hi=q;
    }
    return best;
  }
  ['spec','bg','tol','w','h','panX','panY','zoom','cmp','kb'].forEach(id=>{
    const el=$('#'+id,root);
    el.addEventListener('input',render);el.addEventListener('change',render);
  });
  sel.onchange=()=>{
    if(sel.value==='custom')return;
    const s=SPECS[+sel.value];$('#w',root).value=s[2];$('#h',root).value=s[3];render();
  };
  $('#cmp',root).onchange=()=>{$('#kbWrap',root).style.display=$('#cmp',root).value==='target'?'':'none';};

  bindDrop(drop,input,async fs=>{
    const f=fs.find(x=>/^image\//i.test(x.type)||/\.(jpe?g|png|webp|gif|bmp|heic)$/i.test(x.name));
    if(!f){toast(T('请选择图片文件'));return;}
    try{
      img=await loadImageFile(f);file=f;
      ctrl.style.display='';res.innerHTML='';render();
    }catch(e){toast(T('图片读取失败'));}
  },'image/*');

  $('#run',root).onclick=async()=>{
    if(!outCanvas)return;
    res.innerHTML=`<div class="empty">${T('正在生成证件照…')}</div>`;
    try{
      const blob=await compress(outCanvas,parseKB($('#kb',root).value));
      outBlob=blob;
      const url=URL.createObjectURL(blob);
      res.innerHTML=`<div class="result"><div class="note privacy" style="margin-bottom:12px">✅ ${W()} × ${H()} px · ${fmtSize(blob.size)}</div>
        <div class="ip-preview"><img alt="id photo" data-no-i18n src="${url}"></div>
        <div class="btn-row" style="margin-top:12px"><button class="btn primary" id="dl">⬇️ ${T('下载证件照')}</button></div></div>`;
      $('#dl',res).onclick=()=>download(blob,outName(file.name,'id-photo'));
    }catch(e){res.innerHTML=`<div class="note" style="color:var(--danger)">⚠️ ${esc(e.message||T('生成失败'))}</div>`;}
  };
  $('#layout',root).onclick=async()=>{
    if(!outCanvas)return;
    const w=W(),h=H(),gap=18,margin=60,A4w=2480,A4h=3508;
    const cols=Math.max(1,Math.floor((A4w-margin*2+gap)/(w+gap)));
    const rows=Math.max(1,Math.floor((A4h-margin*2+gap)/(h+gap)));
    const count=Math.min(cols*rows,8);
    const totalW=cols*w+(cols-1)*gap,totalH=rows*h+(rows-1)*gap;
    const c=document.createElement('canvas');c.width=A4w;c.height=A4h;
    const ctx=c.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,A4w,A4h);
    const x0=Math.round((A4w-totalW)/2),y0=Math.round((A4h-totalH)/2);
    for(let i=0;i<count;i++){
      const x=x0+(i%cols)*(w+gap),y=y0+Math.floor(i/cols)*(h+gap);
      ctx.drawImage(outCanvas,x,y);
      ctx.strokeStyle='#ccc';ctx.lineWidth=2;ctx.strokeRect(x-1,y-1,w+2,h+2);
    }
    const blob=await canvasToBlob(c,'image/png');
    res.innerHTML=`<div class="result"><div class="note privacy" style="margin-bottom:12px">✅ ${T('A4 排版')} · ${cols} × ${rows} · ${fmtSize(blob.size)}</div>
      <div class="btn-row"><button class="btn primary" id="dlLay">⬇️ ${T('下载排版图')}</button></div></div>`;
    $('#dlLay',res).onclick=()=>download(blob,outName(file.name,'id-photo-layout'));
  };
});

window.LT.boot();
})();
