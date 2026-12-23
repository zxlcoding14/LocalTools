/* LocalTools · 视频取帧 / 九宫格拼图 与 视频转 GIF（纯浏览器本地运行，零上传）
 * 取帧：video + Canvas；GIF：gif.js（按需加载 vendor/gif.js 与 gif.worker.js）
 */
(function(){
'use strict';
const L=window.LT;
const {$,$$,esc,fmtSize,toast,download,zipDownload,bindDrop,dropHTML,clearPreviewURLs,makeThumbURL,canvasToBlob}=L;

const VIDEO_RE=/\.(mp4|m4v|mov|webm|mkv)$/i;
const VIDEO_ACCEPT='video/*,.mp4,.m4v,.mov,.webm,.mkv';
const MAX_GIF_FRAMES=150;
const MAX_GIF_PIXELS=40e6; /* 帧数 × 宽 × 高，控制内存占用（约 160MB RGBA） */

const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const pad2=n=>String(n).padStart(2,'0');
const baseName=n=>String(n).replace(/\.[^.]+$/,'')||'video';
function fmtClock(sec,dec=1){
  if(!isFinite(sec)||sec<0)return '—';
  const m=Math.floor(sec/60),r=sec-m*60;
  return pad2(m)+':'+r.toFixed(dec).padStart(dec+3,'0');
}
function fmtStamp(sec){
  const m=Math.floor(sec/60),r=sec-m*60;
  return pad2(m)+':'+r.toFixed(2).padStart(5,'0');
}
function errNote(msg){
  return `<div class="note vf-err">⚠️ ${esc(msg)}</div>`;
}

/* ---------- 视频加载与定位（两个工具共用） ---------- */
function waitReady(v,ms=8000){
  if(v.readyState>=2)return Promise.resolve();
  return new Promise(res=>{
    let done=false;
    const finish=()=>{if(done)return;done=true;clearTimeout(t);v.removeEventListener('loadeddata',finish);v.removeEventListener('canplay',finish);v.removeEventListener('error',finish);res();};
    const t=setTimeout(finish,ms);
    v.addEventListener('loadeddata',finish);v.addEventListener('canplay',finish);v.addEventListener('error',finish);
  });
}
async function resolveDuration(v){
  if(isFinite(v.duration)&&v.duration>0)return;
  await new Promise(res=>{
    let done=false;
    const finish=()=>{if(done)return;done=true;clearTimeout(t);v.removeEventListener('durationchange',check);v.removeEventListener('timeupdate',check);res();};
    const check=()=>{if(isFinite(v.duration)&&v.duration>0)finish();};
    const t=setTimeout(finish,1600);
    v.addEventListener('durationchange',check);v.addEventListener('timeupdate',check);
    try{v.currentTime=1e101;}catch(e){}
  });
  try{v.pause();}catch(e){}
  await new Promise(res=>{
    try{v.currentTime=0;}catch(e){return res();}
    let done=false;
    const finish=()=>{if(done)return;done=true;clearTimeout(t);v.removeEventListener('seeked',finish);res();};
    const t=setTimeout(finish,1200);
    v.addEventListener('seeked',finish);
  });
}
function initVideo(file){
  const url=URL.createObjectURL(file);
  const v=document.createElement('video');
  v.preload='auto';v.muted=true;v.playsInline=true;v.setAttribute('playsinline','');
  return new Promise((resolve,reject)=>{
    let done=false;
    const timer=setTimeout(()=>{if(done)return;done=true;cleanup();try{URL.revokeObjectURL(url);}catch(e){}reject(new Error('视频加载超时'));},30000);
    function cleanup(){clearTimeout(timer);v.onloadedmetadata=null;v.onerror=null;}
    v.onerror=()=>{
      if(done)return;done=true;cleanup();
      try{URL.revokeObjectURL(url);}catch(e){}
      reject(new Error('视频解码失败，可能格式不受支持或文件损坏'));
    };
    v.onloadedmetadata=async()=>{
      if(done)return;
      try{
        await resolveDuration(v);
        if(!(v.videoWidth>0&&v.videoHeight>0))throw new Error('未读取到视频画面尺寸');
        if(!isFinite(v.duration)||v.duration<=0)throw new Error('无法读取视频时长');
        await waitReady(v);
        if(done)return;done=true;cleanup();
        try{v.pause();}catch(e){}
        resolve({video:v,url,width:v.videoWidth,height:v.videoHeight,duration:v.duration,file});
      }catch(err){
        if(done)return;done=true;cleanup();
        try{URL.revokeObjectURL(url);}catch(e){}
        reject(err);
      }
    };
    v.src=url;
  });
}
function seekVideo(v,t){
  return new Promise((res,rej)=>{
    try{v.pause();}catch(e){}
    const maxT=isFinite(v.duration)&&v.duration>0?Math.max(0,v.duration-0.001):t;
    const target=clamp(t,0,maxT);
    if(Math.abs(v.currentTime-target)<0.001&&v.readyState>=2){
      requestAnimationFrame(()=>res());
      return;
    }
    let done=false;
    const cleanup=()=>{v.removeEventListener('seeked',onSeek);v.removeEventListener('error',onErr);clearTimeout(timer);};
    const onSeek=()=>{if(done)return;done=true;cleanup();requestAnimationFrame(()=>requestAnimationFrame(()=>res()));};
    const onErr=()=>{if(done)return;done=true;cleanup();rej(new Error('视频定位失败'));};
    const timer=setTimeout(()=>{if(done)return;done=true;cleanup();rej(new Error('视频定位超时，可能不支持随机定位'));},15000);
    v.addEventListener('seeked',onSeek);v.addEventListener('error',onErr);
    try{v.currentTime=target;}catch(e){done=true;cleanup();rej(e);}
  });
}
function stopVideo(st){
  if(!st)return;
  try{st.video.pause();}catch(e){}
  try{st.video.removeAttribute('src');st.video.load();}catch(e){}
  if(st.url){try{URL.revokeObjectURL(st.url);}catch(e){}st.url='';}
}
function infoChips(st){
  const ext=(st.file.name.match(/\.([a-z0-9]+)$/i)||[,'video'])[1].toUpperCase();
  return `<span class="vf-chip"><b>分辨率</b><span data-no-i18n>${st.width}×${st.height}</span></span>
    <span class="vf-chip"><b>时长</b><span data-no-i18n>${fmtClock(st.duration)}</span></span>
    <span class="vf-chip"><b>文件大小</b><span data-no-i18n>${fmtSize(st.file.size)}</span></span>
    <span class="vf-chip"><b>格式</b><span data-no-i18n>${esc(ext)}</span></span>`;
}

/* =========================================================
 * 工具 1：视频取帧 / 九宫格拼图
 * ========================================================= */
L.register('video-frames',root=>{
  root.innerHTML=`
    <div class="panel">
      <h2><span class="n">1</span>选择视频</h2>
      ${dropHTML('拖入视频，或点击选择','支持 MP4 / MOV / WebM / MKV，在本地按时间点或均匀抽帧',VIDEO_ACCEPT)}
      <div id="vinfo" class="vf-info" hidden></div>
      <div id="vwrap" class="vf-video" hidden></div>
    </div>
    <div class="panel" id="optPanel" hidden>
      <h2><span class="n">2</span>取帧设置</h2>
      <div class="row">
        <div class="field-wrap">
          <label class="field">取帧方式</label>
          <select id="mode"><option value="uniform">均匀取帧</option><option value="single">指定时间点</option></select>
        </div>
        <div class="field-wrap" id="countWrap">
          <label class="field">取帧数量</label>
          <select id="count"><option value="1">1 帧</option><option value="2">2 帧</option><option value="3">3 帧</option><option value="4">4 帧</option><option value="6">6 帧</option><option value="8">8 帧</option><option value="9" selected>9 帧</option><option value="12">12 帧</option><option value="16">16 帧</option></select>
        </div>
        <div class="field-wrap" id="timeWrap" hidden>
          <label class="field">时间点（秒）</label>
          <div class="vf-time"><input type="range" id="tRange" min="0" max="1" step="0.05" value="0"><input type="number" id="tNum" min="0" step="0.1" value="0"></div>
        </div>
        <div class="field-wrap">
          <label class="field">输出宽度</label>
          <select id="width"><option value="0">原尺寸</option><option value="1920">1920 px</option><option value="1280">1280 px</option><option value="640">640 px</option></select>
        </div>
        <div class="field-wrap">
          <label class="field">输出格式</label>
          <select id="fmt"><option value="image/png">PNG</option><option value="image/jpeg">JPG</option></select>
        </div>
      </div>
      <div class="vf-checks" id="gridCtl">
        <label class="vf-check"><input type="checkbox" id="gridOn" checked><span>拼成网格图</span></label>
        <label class="vf-check"><span>列数</span><select id="cols"><option value="2">2</option><option value="3" selected>3</option><option value="4">4</option></select></label>
        <label class="vf-check"><input type="checkbox" id="labels" checked><span>标注时间</span></label>
      </div>
      <div class="hint">均匀取帧会按视频时长等分取帧；开启网格后按列数拼成一张图，拼图总宽超过 4096px 时会自动等比缩小。</div>
      <div class="btn-row" style="margin-top:14px">
        <button class="btn primary" id="run">开始取帧</button>
        <button class="btn" id="reset">清空</button>
      </div>
    </div>
    <div class="panel" id="outPanel" hidden>
      <h2><span class="n">3</span>取帧结果</h2>
      <div id="out"></div>
    </div>`;

  const input=$('#file',root),dropEl=$('#drop',root),vinfo=$('#vinfo',root),vwrap=$('#vwrap',root);
  const optPanel=$('#optPanel',root),outPanel=$('#outPanel',root),out=$('#out',root);
  const modeSel=$('#mode',root),countSel=$('#count',root),countWrap=$('#countWrap',root);
  const timeWrap=$('#timeWrap',root),tRange=$('#tRange',root),tNum=$('#tNum',root);
  const widthSel=$('#width',root),fmtSel=$('#fmt',root);
  const gridCtl=$('#gridCtl',root),gridOn=$('#gridOn',root),colsSel=$('#cols',root),labelsChk=$('#labels',root);
  const runBtn=$('#run',root),resetBtn=$('#reset',root);
  let state=null,running=false;

  function syncMode(){
    const single=modeSel.value==='single';
    timeWrap.hidden=!single;
    countWrap.hidden=single;
    const n=single?1:+countSel.value;
    gridCtl.hidden=single||n<2;
    if(!gridCtl.hidden){
      const g=+colsSel.value;
      labelsChk.closest('.vf-check').style.display='';
    }
  }
  function syncTimeFromRange(){tNum.value=(+tRange.value).toFixed(2);}
  function syncRangeFromNum(){tRange.value=clamp(+tNum.value||0,0,state?state.duration:0);}

  async function loadFile(f){
    if(running){toast('正在处理，请稍候');return;}
    if(state)stopVideo(state);
    state=null;clearPreviewURLs();
    vwrap.innerHTML='';vwrap.hidden=true;vinfo.hidden=true;vinfo.innerHTML='';
    optPanel.hidden=true;outPanel.hidden=false;out.innerHTML='<div class="empty">正在读取视频…</div>';
    try{
      const st=await initVideo(f);
      st.video.controls=true;
      state=st;
      vwrap.appendChild(st.video);vwrap.hidden=false;
      vinfo.innerHTML=infoChips(st);vinfo.hidden=false;
      tRange.max=String(st.duration);
      tNum.max=String(st.duration);
      tRange.value='0';tNum.value='0';
      optPanel.hidden=false;outPanel.hidden=true;out.innerHTML='';
      syncMode();
    }catch(e){
      state=null;outPanel.hidden=false;out.innerHTML=errNote(e.message||'视频加载失败');
      toast('视频加载失败');
    }
  }
  function resetAll(){
    if(running)return;
    if(state)stopVideo(state);
    state=null;clearPreviewURLs();
    vwrap.innerHTML='';vwrap.hidden=true;vinfo.hidden=true;vinfo.innerHTML='';
    optPanel.hidden=true;outPanel.hidden=true;out.innerHTML='';
  }

  bindDrop(dropEl,input,fs=>{
    const f=fs.find(x=>VIDEO_RE.test(x.name)||/^video\//.test(x.type||''));
    if(!f){toast('请选择 MP4 / MOV / WebM / MKV 视频');return;}
    loadFile(f);
  });
  modeSel.onchange=syncMode;
  countSel.onchange=syncMode;
  tRange.oninput=syncTimeFromRange;
  tNum.oninput=syncRangeFromNum;
  resetBtn.onclick=resetAll;

  runBtn.onclick=async()=>{
    if(!state||running)return;
    const single=modeSel.value==='single';
    const n=single?1:+countSel.value;
    if(!single&&(!isFinite(n)||n<1))return;
    const fmt=fmtSel.value,ext=fmt==='image/jpeg'?'jpg':'png';
    const targetW=+widthSel.value||0;
    const frameW=Math.max(1,Math.round(targetW>0?Math.min(targetW,state.width):state.width));
    const frameH=Math.max(1,Math.round(state.height*frameW/state.width));
    const times=[];
    if(single){
      times.push(clamp(+tNum.value||0,0,Math.max(0,state.duration-0.02)));
    }else{
      for(let i=0;i<n;i++)times.push((i+0.5)*state.duration/n);
    }
    const useGrid=!single&&n>1&&gridOn.checked;
    const cols=useGrid?+colsSel.value:1;
    const rows=useGrid?Math.ceil(times.length/cols):1;
    const gap=useGrid?Math.max(4,Math.round(frameW*0.012)):0;
    let gridScale=1;
    if(useGrid){
      const gw=cols*frameW+(cols+1)*gap,gh=rows*frameH+(rows+1)*gap;
      if(gw>4096)gridScale=Math.min(gridScale,4096/gw);
      if(gh>4096)gridScale=Math.min(gridScale,4096/gh);
      if(frameW*frameH*times.length>20e6)gridScale=Math.min(gridScale,Math.sqrt(20e6/(frameW*frameH*times.length)));
    }
    const cellW=Math.max(1,Math.round(frameW*gridScale)),cellH=Math.max(1,Math.round(frameH*gridScale));
    const gGap=useGrid?Math.max(2,Math.round(gap*gridScale)):0;

    running=true;runBtn.disabled=true;runBtn.textContent='正在取帧…';
    clearPreviewURLs();
    outPanel.hidden=false;
    out.innerHTML=`<div class="empty"><span>正在取帧…</span> <span id="vfStep" data-no-i18n>(0/${times.length})</span></div>`;
    try{
      const frames=[];
      for(let i=0;i<times.length;i++){
        const step=$('#vfStep',out);if(step)step.textContent=`(${i+1}/${times.length})`;
        await seekVideo(state.video,times[i]);
        if(!state)throw new Error('已取消');
        const c=document.createElement('canvas');c.width=frameW;c.height=frameH;
        const x=c.getContext('2d');x.imageSmoothingEnabled=true;x.imageSmoothingQuality='high';
        x.drawImage(state.video,0,0,frameW,frameH);
        const blob=await canvasToBlob(c,fmt,0.92);
        frames.push({t:times[i],blob,canvas:c});
      }
      let gridBlob=null,gridW=0,gridH=0;
      if(useGrid){
        gridW=cols*cellW+(cols+1)*gGap;gridH=rows*cellH+(rows+1)*gGap;
        const gc=document.createElement('canvas');gc.width=gridW;gc.height=gridH;
        const g=gc.getContext('2d');
        g.fillStyle='#ffffff';g.fillRect(0,0,gridW,gridH);
        const showLabels=labelsChk.checked;
        const fs=Math.max(10,Math.round(cellH*0.04));
        frames.forEach((f,i)=>{
          const cx=gGap+(i%cols)*(cellW+gGap),cy=gGap+Math.floor(i/cols)*(cellH+gGap);
          g.drawImage(f.canvas,cx,cy,cellW,cellH);
          if(showLabels){
            const txt=fmtStamp(f.t);
            g.font=`600 ${fs}px ui-monospace,Consolas,monospace`;
            const tw=g.measureText(txt).width;
            const px=Math.round(fs*0.42),bh=fs+Math.round(fs*0.55),bx=cx+Math.round(fs*0.35),by=cy+cellH-bh-Math.round(fs*0.35);
            g.fillStyle='rgba(0,0,0,.62)';g.fillRect(bx,by,tw+px*2,bh);
            g.fillStyle='#ffffff';g.textBaseline='middle';
            g.fillText(txt,bx+px,by+bh/2+0.5);
          }
        });
        gridBlob=await canvasToBlob(gc,fmt,fmt==='image/jpeg'?0.92:undefined);
      }
      renderFrames(frames,gridBlob,{ext,frameW,frameH,useGrid,cols,rows,gridW,gridH,scaled:gridScale<1,targetW,base:baseName(state.file.name)});
    }catch(e){
      out.innerHTML=errNote(e.message||'取帧失败');
      toast('取帧失败');
    }finally{
      running=false;runBtn.disabled=false;runBtn.textContent='开始取帧';
    }
  };

  function renderFrames(frames,gridBlob,meta){
    const urls=frames.map(f=>makeThumbURL(f.blob));
    const gridUrl=gridBlob?makeThumbURL(gridBlob):'';
    const fname=i=>{
      const f=frames[i];
      if(frames.length===1)return `${meta.base}_frame_${f.t.toFixed(1)}s.${meta.ext}`;
      return `${meta.base}_${String(i+1).padStart(2,'0')}_${f.t.toFixed(1)}s.${meta.ext}`;
    };
    let html='<div class="result">';
    if(gridBlob){
      const gw=meta.gridW,gh=meta.gridH;
      html+=`<div class="meta-card vf-block">
        <div class="meta-card-h"><b>网格拼图</b><span data-no-i18n>${meta.cols}×${meta.rows} · ${gw}×${gh} · ${fmtSize(gridBlob.size)}</span></div>
        <div class="vf-grid-preview"><img src="${gridUrl}" alt="grid"></div>
        ${meta.scaled?'<div class="hint">拼图尺寸过大，已自动等比缩小（单帧下载保持所选宽度）。</div>':''}
        <div class="btn-row" style="margin-top:12px"><button class="btn primary" data-g="1">下载网格图</button></div>
      </div>`;
    }
    html+=`<div class="meta-card vf-block">
      <div class="meta-card-h"><b>单帧图片 (${frames.length})</b><span data-no-i18n>${meta.frameW}×${meta.frameH}</span>${frames.length>1?'<button class="btn sm" data-zip="1">打包下载 (ZIP)</button>':''}</div>
      <div class="vf-shots">${frames.map((f,i)=>`<div class="vf-shot">
        <img src="${urls[i]}" alt="">
        <div class="vf-shot-meta"><b data-no-i18n>${fmtStamp(f.t)}</b><span data-no-i18n>${fmtSize(f.blob.size)}</span></div>
        <button class="btn sm" data-d="${i}">下载</button>
      </div>`).join('')}</div>
    </div></div>`;
    out.innerHTML=html;
    $$('[data-d]',out).forEach(b=>b.onclick=()=>{const i=+b.dataset.d;download(frames[i].blob,fname(i));});
    const gb=$('[data-g]',out);if(gb)gb.onclick=()=>download(gridBlob,`${meta.base}_grid.${meta.ext}`);
    const zb=$('[data-zip]',out);if(zb)zb.onclick=()=>{
      zipDownload(frames.map((f,i)=>({name:fname(i),blob:f.blob})),`${meta.base}_frames.zip`);
    };
  }
});

/* =========================================================
 * 工具 2：视频转 GIF
 * ========================================================= */
L.register('video-to-gif',root=>{
  root.innerHTML=`
    <div class="panel">
      <h2><span class="n">1</span>选择视频</h2>
      ${dropHTML('拖入视频，或点击选择','支持 MP4 / MOV / WebM，可先拖动预览并设置起止时间',VIDEO_ACCEPT)}
      <div id="ginfo" class="vf-info" hidden></div>
      <div id="gwrap" class="vf-video" hidden></div>
    </div>
    <div class="panel" id="gopt" hidden>
      <h2><span class="n">2</span>GIF 设置</h2>
      <div class="row">
        <div class="field-wrap">
          <label class="field">开始时间（秒）</label>
          <div class="vf-time"><input type="number" id="start" min="0" step="0.1" value="0"><button class="btn sm" id="setStart" type="button">设为当前</button></div>
        </div>
        <div class="field-wrap">
          <label class="field">结束时间（秒）</label>
          <div class="vf-time"><input type="number" id="end" min="0" step="0.1" value="3"><button class="btn sm" id="setEnd" type="button">设为当前</button></div>
        </div>
      </div>
      <div class="row">
        <div class="field-wrap">
          <label class="field">帧率</label>
          <select id="fps"><option value="5">5 fps</option><option value="8">8 fps</option><option value="10" selected>10 fps</option><option value="12">12 fps</option><option value="15">15 fps</option><option value="20">20 fps</option><option value="24">24 fps</option></select>
        </div>
        <div class="field-wrap">
          <label class="field">宽度</label>
          <select id="gw"><option value="320">320 px</option><option value="480" selected>480 px</option><option value="640">640 px</option><option value="800">800 px</option><option value="0">原尺寸</option></select>
        </div>
        <div class="field-wrap">
          <label class="field">画质</label>
          <select id="quality"><option value="5">高画质</option><option value="10" selected>标准</option><option value="20">小体积</option></select>
        </div>
        <div class="field-wrap">
          <label class="field">循环</label>
          <select id="repeat"><option value="0" selected>无限循环</option><option value="-1">播放一次</option></select>
        </div>
      </div>
      <div class="vf-est" id="gest"></div>
      <div class="hint">GIF 最多 256 色，帧率越高、宽度越大文件越大；单次建议不超过 150 帧，长视频请先缩短起止时间。</div>
      <div class="btn-row" style="margin-top:14px">
        <button class="btn primary" id="gen">生成 GIF</button>
        <button class="btn" id="cancel" hidden>取消</button>
        <button class="btn" id="greset">清空</button>
      </div>
    </div>
    <div class="panel" id="goutPanel" hidden>
      <h2><span class="n">3</span>GIF 结果</h2>
      <div id="gout"></div>
    </div>`;

  const input=$('#file',root),dropEl=$('#drop',root),ginfo=$('#ginfo',root),gwrap=$('#gwrap',root);
  const gopt=$('#gopt',root),goutPanel=$('#goutPanel',root),gout=$('#gout',root);
  const startIn=$('#start',root),endIn=$('#end',root),setStartBtn=$('#setStart',root),setEndBtn=$('#setEnd',root);
  const fpsSel=$('#fps',root),gwSel=$('#gw',root),qualitySel=$('#quality',root),repeatSel=$('#repeat',root);
  const gest=$('#gest',root),genBtn=$('#gen',root),cancelBtn=$('#cancel',root),gresetBtn=$('#greset',root);
  let state=null,running=false,cancelled=false,currentGif=null;

  function calc(){
    if(!state)return null;
    const dur=state.duration;
    const start=clamp(parseFloat(startIn.value)||0,0,dur);
    let end=clamp(parseFloat(endIn.value)||0,0,dur);
    const fps=+fpsSel.value,wOpt=+gwSel.value||0;
    const w=Math.max(1,Math.round(wOpt>0?Math.min(wOpt,state.width):state.width));
    const h=Math.max(1,Math.round(state.height*w/state.width));
    const badRange=!(end-start>=0.05);
    const n=badRange?0:Math.max(1,Math.floor((end-start)*fps+1e-6));
    return {start,end,fps,w,h,n,badRange,tooMany:n>MAX_GIF_FRAMES,tooBig:n*w*h>MAX_GIF_PIXELS};
  }
  function updateEst(){
    const c=calc();
    if(!c){gest.innerHTML='';return;}
    const warn=c.badRange?'结束时间需大于开始时间':c.tooMany?'帧数过多，请缩短时长或降低帧率':c.tooBig?'分辨率与时长组合过大，请降低宽度或缩短时长':'';
    gest.innerHTML=`<span><span>预计帧数</span> <b data-no-i18n>${c.n}</b></span>
      <span><span>输出尺寸</span> <b data-no-i18n>${c.w}×${c.h}</b></span>
      <span><span>时长</span> <b data-no-i18n>${c.badRange?'—':(c.end-c.start).toFixed(1)+'s'}</b></span>
      ${warn?`<span class="vf-warn">${esc(warn)}</span>`:''}`;
    genBtn.disabled=!!warn||running;
  }
  function useCurrent(which){
    if(!state)return;
    const t=state.video.currentTime;
    try{state.video.pause();}catch(e){}
    if(which==='start'){
      startIn.value=clamp(t,0,Math.max(0,state.duration-0.05)).toFixed(1);
      if((parseFloat(endIn.value)||0)<=parseFloat(startIn.value)||endIn.value==='')endIn.value=Math.min(state.duration,parseFloat(startIn.value)+3).toFixed(1);
    }else{
      endIn.value=clamp(t,0,state.duration).toFixed(1);
    }
    updateEst();
  }
  async function loadFile(f){
    if(running){toast('正在处理，请稍候');return;}
    if(state)stopVideo(state);
    state=null;clearPreviewURLs();
    gwrap.innerHTML='';gwrap.hidden=true;ginfo.hidden=true;ginfo.innerHTML='';gopt.hidden=true;
    goutPanel.hidden=false;gout.innerHTML='<div class="empty">正在读取视频…</div>';
    try{
      const st=await initVideo(f);
      st.video.controls=true;
      state=st;
      gwrap.appendChild(st.video);gwrap.hidden=false;
      ginfo.innerHTML=infoChips(st);ginfo.hidden=false;
      startIn.min='0';startIn.max=String(st.duration);startIn.value='0';
      endIn.min='0';endIn.max=String(st.duration);endIn.value=Math.min(st.duration,3).toFixed(2);
      gopt.hidden=false;goutPanel.hidden=true;gout.innerHTML='';
      updateEst();
    }catch(e){
      state=null;goutPanel.hidden=false;gout.innerHTML=errNote(e.message||'视频加载失败');
      toast('视频加载失败');
    }
  }
  function resetAll(){
    if(running)return;
    if(state)stopVideo(state);
    state=null;clearPreviewURLs();
    gwrap.innerHTML='';gwrap.hidden=true;ginfo.hidden=true;ginfo.innerHTML='';
    gopt.hidden=true;goutPanel.hidden=true;gout.innerHTML='';
  }
  function progressHTML(){
    return `<div class="meta-card vf-prog">
      <div class="meta-card-h"><b id="gprogLabel">正在生成 GIF…</b><span data-no-i18n id="gprogPct">0%</span></div>
      <div class="vf-bar"><i id="gprogBar"></i></div>
      <div class="hint" id="gprogStep" data-no-i18n></div>
    </div>`;
  }
  function setProgress(pct,label,step){
    const bar=$('#gprogBar',gout),p=$('#gprogPct',gout),s=$('#gprogStep',gout),lb=$('#gprogLabel',gout);
    if(bar)bar.style.width=clamp(pct,0,100).toFixed(1)+'%';
    if(p)p.textContent=Math.round(clamp(pct,0,100))+'%';
    if(lb)lb.textContent=label;
    if(s)s.textContent=step||'';
  }

  bindDrop(dropEl,input,fs=>{
    const f=fs.find(x=>VIDEO_RE.test(x.name)||/^video\//.test(x.type||''));
    if(!f){toast('请选择 MP4 / MOV / WebM / MKV 视频');return;}
    loadFile(f);
  });
  setStartBtn.onclick=()=>useCurrent('start');
  setEndBtn.onclick=()=>useCurrent('end');
  [startIn,endIn].forEach(el=>el.addEventListener('input',updateEst));
  [fpsSel,gwSel].forEach(el=>el.addEventListener('change',updateEst));
  gresetBtn.onclick=resetAll;
  cancelBtn.onclick=()=>{
    if(!running)return;
    cancelled=true;cancelBtn.disabled=true;
    if(currentGif){try{currentGif.abort();}catch(e){}}
  };

  genBtn.onclick=async()=>{
    if(!state||running)return;
    const c=calc();
    if(!c)return;
    if(c.badRange){toast('结束时间需大于开始时间');return;}
    if(c.tooMany){toast('帧数过多，请缩短时长或降低帧率');return;}
    if(c.tooBig){toast('分辨率与时长组合过大，请降低宽度或缩短时长');return;}
    running=true;cancelled=false;genBtn.disabled=true;genBtn.textContent='正在生成…';
    cancelBtn.hidden=false;cancelBtn.disabled=false;
    clearPreviewURLs();goutPanel.hidden=false;gout.innerHTML=progressHTML();
    setProgress(0,'正在取帧…',`0/${c.n}`);
    let gif=null;
    try{
      await L.loadVendor('vendor/gif.js',()=>!!window.GIF);
      if(cancelled)throw new Error('已取消');
      const workerUrl=new URL('vendor/gif.worker.js',location.href.split('#')[0]).href;
      gif=new window.GIF({
        workers:Math.min(2,Math.max(1,((navigator.hardwareConcurrency||2)-1))),
        quality:+qualitySel.value,
        width:c.w,height:c.h,
        repeat:+repeatSel.value,
        workerScript:workerUrl
      });
      currentGif=gif;
      gif.on('abort',()=>{});
      const canvas=document.createElement('canvas');canvas.width=c.w;canvas.height=c.h;
      const ctx=canvas.getContext('2d');
      const delay=Math.max(20,Math.round(1000/c.fps));
      for(let i=0;i<c.n;i++){
        if(cancelled)throw new Error('已取消');
        await seekVideo(state.video,c.start+i/c.fps);
        if(cancelled)throw new Error('已取消');
        ctx.drawImage(state.video,0,0,c.w,c.h);
        gif.addFrame(canvas,{copy:true,delay});
        setProgress(35*(i+1)/c.n,'正在取帧…',`${i+1}/${c.n}`);
      }
      if(cancelled)throw new Error('已取消');
      gif.on('progress',p=>{
        if(cancelled)return;
        const pct=35+65*clamp(p,0,1);
        setProgress(pct,'正在编码 GIF…',Math.round(clamp(p,0,1)*100)+'%');
      });
      const blob=await new Promise((resolve,reject)=>{
        let settled=false;
        gif.on('finished',b=>{if(settled)return;settled=true;resolve(b);});
        gif.on('abort',()=>{if(settled)return;settled=true;reject(new Error('已取消'));});
        try{gif.render();}catch(err){if(!settled){settled=true;reject(err);}}
      });
      if(cancelled)throw new Error('已取消');
      if(!blob||!blob.size)throw new Error('GIF 编码结果为空');
      renderGif(blob,{w:c.w,h:c.h,n:c.n,fps:c.fps,dur:c.end-c.start,base:baseName(state.file.name)});
    }catch(e){
      if(cancelled||/已取消/.test(e.message||'')){
        gout.innerHTML='<div class="result"><div class="note">已取消生成</div></div>';
      }else{
        gout.innerHTML=`<div class="result">${errNote(e.message||'生成 GIF 失败')}</div>`;
        toast('生成 GIF 失败');
      }
    }finally{
      running=false;currentGif=null;cancelled=false;
      cancelBtn.hidden=true;cancelBtn.disabled=false;
      genBtn.textContent='生成 GIF';
      updateEst();
    }
  };

  function renderGif(blob,meta){
    const url=makeThumbURL(blob);
    const name=`${meta.base}.gif`;
    gout.innerHTML=`<div class="result">
      <div class="meta-card vf-gif-card">
        <div class="meta-card-h"><b data-no-i18n>${esc(name)}</b><span data-no-i18n>${fmtSize(blob.size)}</span></div>
        <div class="vf-gif-preview"><img src="${url}" alt="GIF"></div>
        <div class="vf-info">
          <span class="vf-chip"><b>尺寸</b><span data-no-i18n>${meta.w}×${meta.h}</span></span>
          <span class="vf-chip"><b>帧数</b><span data-no-i18n>${meta.n}</span></span>
          <span class="vf-chip"><b>帧率</b><span data-no-i18n>${meta.fps} fps</span></span>
          <span class="vf-chip"><b>时长</b><span data-no-i18n>${meta.dur.toFixed(1)}s</span></span>
          <span class="vf-chip"><b>文件大小</b><span data-no-i18n>${fmtSize(blob.size)}</span></span>
        </div>
        <div class="btn-row" style="margin-top:12px"><button class="btn primary" id="gdl">下载 GIF</button></div>
      </div>
    </div>`;
    $('#gdl',gout).onclick=()=>download(blob,name);
  }
});

})();
