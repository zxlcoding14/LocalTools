/* LocalTools · 视频工具箱（纯浏览器本地运行，零上传）
 * 视频提取音频：WebAudio 解码 → WAV/MP3
 * 视频裁剪 / 视频压缩 / 静音与替换音轨：Canvas + MediaRecorder 实时重编码为 WebM
 * 图片合成视频：WebCodecs H.264 + mp4-muxer 生成 MP4；不支持时回退 MediaRecorder WebM
 */
(function(){
'use strict';
const L=window.LT,A=window.LT_AUDIO;
const {$,$$,esc,fmtSize,toast,download,zipDownload,bindDrop,dropHTML,clearPreviewURLs,makeThumbURL}=L;

const VIDEO_RE=/\.(mp4|m4v|mov|webm|mkv)$/i;
const VIDEO_ACCEPT='video/*,.mp4,.m4v,.mov,.webm,.mkv';
const AUDIO_RE=/\.(mp3|wav|flac|ogg|oga|opus|m4a|aac)$/i;
const AUDIO_ACCEPT='audio/*,.mp3,.wav,.flac,.ogg,.oga,.opus,.m4a,.aac';
const IMG_RE=/\.(jpg|jpeg|png|webp|bmp|gif|avif)$/i;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const pad2=n=>String(n).padStart(2,'0');
const baseName=n=>String(n).replace(/\.[^.]+$/,'')||'file';
const even=n=>Math.max(2,Math.round(n/2)*2);
function fmtClock(sec,dec=1){
  if(!isFinite(sec)||sec<0)return '—';
  const m=Math.floor(sec/60),r=sec-m*60;
  return pad2(m)+':'+r.toFixed(dec).padStart(dec+3,'0');
}
function fmtHz(n){ if(!n)return '—'; return n%1000===0?(n/1000)+' kHz':(n/1000).toFixed(1)+' kHz'; }
function chText(n){ return n===1?'单声道':n===2?'立体声':n+' 声道'; }
function errNote(msg){ return `<div class="note vf-err">⚠️ ${esc(msg)}</div>`; }
function chip(label,value,raw){
  return `<span class="vf-chip"><b>${label}</b>${raw===false?`<span>${esc(value)}</span>`:`<span data-no-i18n>${esc(value)}</span>`}</span>`;
}
function chips(list){ return list.map(c=>chip(c[0],c[1],c[2])).join(''); }

/* =========================================================
 * 视频加载 / 定位 / 缩放 / 录制管线
 * ========================================================= */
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
function loadVideo(file,muted){
  const url=URL.createObjectURL(file);
  const v=document.createElement('video');
  v.preload='auto';v.muted=muted!==false;v.playsInline=true;v.setAttribute('playsinline','');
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
        resolve({video:v,url,width:v.videoWidth,height:v.videoHeight,duration:v.duration,file,muted:v.muted});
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
    if(Math.abs(v.currentTime-target)<0.001&&v.readyState>=2){ requestAnimationFrame(()=>res()); return; }
    let done=false;
    const cleanup=()=>{v.removeEventListener('seeked',onSeek);v.removeEventListener('error',onErr);clearTimeout(timer);};
    const onSeek=()=>{if(done)return;done=true;cleanup();requestAnimationFrame(()=>requestAnimationFrame(()=>res()));};
    const onErr=()=>{if(done)return;done=true;cleanup();rej(new Error('视频定位失败'));};
    const timer=setTimeout(()=>{if(done)return;done=true;cleanup();rej(new Error('视频定位超时，可能不支持随机定位'));},15000);
    v.addEventListener('seeked',onSeek);v.addEventListener('error',onErr);
    try{v.currentTime=target;}catch(e){done=true;cleanup();rej(e);}
  });
}
function stopState(st){
  if(!st)return;
  try{st.video.pause();}catch(e){}
  try{st.video.removeAttribute('src');st.video.load();}catch(e){}
  if(st.url){ try{URL.revokeObjectURL(st.url);}catch(e){} st.url=''; }
  if(st.audioCtx){ try{st.audioCtx.close();}catch(e){} st.audioCtx=null;st.mediaSource=null; }
}
function ensureMediaSource(st){
  if(st.mediaSource)return st.mediaSource;
  const AC=window.AudioContext||window.webkitAudioContext;
  if(!AC)throw new Error('当前浏览器不支持音频处理');
  st.audioCtx=new AC();
  st.mediaSource=st.audioCtx.createMediaElementSource(st.video);
  return st.mediaSource;
}
function videoChips(st){
  return chips([
    ['分辨率',st.width+'×'+st.height],
    ['时长',fmtClock(st.duration,2)],
    ['文件大小',fmtSize(st.file.size)],
    ['格式',(st.file.name.match(/\.([a-z0-9]+)$/i)||[,'VIDEO'])[1].toUpperCase()]
  ]);
}
function outDims(st,cap){
  let w=st.width,h=st.height;
  if(cap&&h>cap){ const s=cap/h; w=w*s; h=cap; }
  return {w:even(w),h:even(h)};
}
function autoBitrate(W,H,fps,quality){
  const bpp=quality==='high'?0.2:quality==='low'?0.07:0.12;
  return Math.round(clamp(W*H*fps*bpp/1000,600,14000));
}
function pickVideoMime(){
  const list=['video/webm;codecs=vp9,opus','video/webm;codecs=vp8,opus','video/webm','video/mp4'];
  if(!window.MediaRecorder)return '';
  for(const t of list){ try{ if(MediaRecorder.isTypeSupported(t))return t; }catch(e){} }
  return '';
}
function fitRect(sw,sh,W,H){
  const s=Math.min(W/sw,H/sh), w=Math.round(sw*s), h=Math.round(sh*s);
  return {x:Math.round((W-w)/2),y:Math.round((H-h)/2),w,h};
}
function drawFrame(ctx,video,W,H){
  ctx.fillStyle='#000'; ctx.fillRect(0,0,W,H);
  const sw=video.videoWidth||W, sh=video.videoHeight||H;
  const r=fitRect(sw,sh,W,H);
  try{ ctx.drawImage(video,r.x,r.y,r.w,r.h); }catch(e){}
}

/* 实时重编码：播放视频片段 → 画布取帧 + 音频轨 → MediaRecorder → WebM */
async function recordClip(st,opts){
  const video=st.video;
  if(!window.MediaRecorder)throw new Error('当前浏览器不支持媒体录制');
  if(!HTMLCanvasElement.prototype.captureStream)throw new Error('当前浏览器不支持画布录制');
  const W=even(opts.width), H=even(opts.height);
  const start=clamp(opts.start,0,st.duration), end=clamp(opts.end,start+0.05,st.duration);
  const fps=clamp(Math.round(opts.fps||30),5,60);
  const mime=pickVideoMime();
  if(!mime)throw new Error('当前浏览器不支持 WebM 录制');
  const token=opts.token||{};
  const canvas=document.createElement('canvas'); canvas.width=W; canvas.height=H;
  const ctx=canvas.getContext('2d',{alpha:false});
  drawFrame(ctx,video,W,H);
  const cstream=canvas.captureStream(fps);
  const tracks=[...cstream.getVideoTracks()];
  let extraCtx=null, dest=null, extraSrc=null, srcNode=null;
  let finishAll=async()=>{};
  try{
    if(opts.audio==='keep'){
      srcNode=ensureMediaSource(st);
      if(st.audioCtx.state==='suspended'){ try{await st.audioCtx.resume();}catch(e){} }
      dest=st.audioCtx.createMediaStreamDestination();
      try{srcNode.disconnect();}catch(e){}
      srcNode.connect(dest);
      video.muted=false; video.volume=1;
      tracks.push(...dest.stream.getAudioTracks());
    }else if(opts.audio&&opts.audio.buffer){
      const AC=window.AudioContext||window.webkitAudioContext;
      extraCtx=new AC(); if(extraCtx.state==='suspended'){ try{await extraCtx.resume();}catch(e){} }
      dest=extraCtx.createMediaStreamDestination();
      extraSrc=extraCtx.createBufferSource(); extraSrc.buffer=opts.audio.buffer; extraSrc.loop=!!opts.audio.loop;
      extraSrc.connect(dest);
      tracks.push(...dest.stream.getAudioTracks());
      video.muted=true;
    }else{
      video.muted=true;
    }
    await seekVideo(video,start);
    const ms=new MediaStream(tracks);
    const rec=new MediaRecorder(ms,{mimeType:mime,videoBitsPerSecond:Math.max(300000,Math.round(opts.videoKbps||2500))*1000,audioBitsPerSecond:128000});
    const chunks=[]; let recErr=null;
    rec.ondataavailable=ev=>{ if(ev.data&&ev.data.size)chunks.push(ev.data); };
    rec.onerror=ev=>{ recErr=(ev&&ev.error)||new Error('录制出错'); };
    const stopped=new Promise(res=>{ rec.onstop=()=>res(); });
    finishAll=async()=>{
      try{ if(rec.state!=='inactive')rec.stop(); }catch(e){}
    };
    rec.start(200);
    if(extraSrc){ try{ extraSrc.start(0); }catch(e){} }
    let playErr=null;
    try{ await video.play(); }catch(e){ playErr=e; }
    if(playErr){
      try{ video.muted=true; await video.play(); }catch(e2){ try{rec.stop();}catch(e3){} await stopped; throw new Error('无法播放所选视频片段，请确认视频可正常播放'); }
    }
    await new Promise(resolve=>{
      const loop=()=>{
        if(token.cancelled||recErr||video.ended||video.currentTime>=end-0.008){ resolve(); return; }
        drawFrame(ctx,video,W,H);
        if(opts.onProgress)opts.onProgress(clamp((video.currentTime-start)/Math.max(0.05,end-start),0,1));
        requestAnimationFrame(loop);
      };
      requestAnimationFrame(loop);
    });
    try{ video.pause(); }catch(e){}
    try{ if(rec.state!=='inactive')rec.stop(); }catch(e){}
    await stopped;
    if(token.cancelled)throw new Error('已取消');
    if(recErr)throw recErr;
    if(!chunks.length)throw new Error('录制结果为空');
    const type=mime.split(';')[0]||'video/webm';
    return {blob:new Blob(chunks,{type}),mime,width:W,height:H,duration:end-start};
  }finally{
    try{ await finishAll(); }catch(e){}
    try{ video.pause(); }catch(e){}
    video.muted=true;
    if(srcNode){ try{ srcNode.disconnect(); if(st.mediaSource&&st.audioCtx)srcNode.connect(st.audioCtx.destination); }catch(e){} }
    if(dest){ try{dest.stream.getTracks().forEach(t=>t.stop());}catch(e){} }
    if(extraSrc){ try{extraSrc.stop();}catch(e){} }
    try{ cstream.getTracks().forEach(t=>t.stop()); }catch(e){}
    if(extraCtx){ try{extraCtx.close();}catch(e){} }
    canvas.width=0; canvas.height=0;
  }
}

function progressBox(){ return `<div class="au-prog" id="prog" hidden><div class="vf-bar"><i id="bar"></i></div><div class="au-prog-row"><span id="progTxt"></span> <b id="progPct" data-no-i18n></b><button class="btn sm" id="cancelBtn" type="button">取消</button></div></div>`; }
function bindProgress(root){
  const box=$('#prog',root),bar=$('#bar',root),txt=$('#progTxt',root),pct=$('#progPct',root),cancel=$('#cancelBtn',root);
  return {
    show(t){ box.hidden=false; bar.style.width='0%'; txt.textContent=t||''; pct.textContent=''; cancel.hidden=false; },
    set(p){ const v=Math.round(clamp(p,0,1)*100); bar.style.width=v+'%'; pct.textContent=v+'%'; },
    text(t){ txt.textContent=t; pct.textContent=''; },
    hide(){ box.hidden=true; },
    onCancel(fn){ cancel.onclick=fn; }
  };
}
function renderVideoResult(out,blob,name,chipDefs,note){
  const url=makeThumbURL(blob);
  out.innerHTML=`<div class="result">
    <div class="vf-info au-chips">${chips(chipDefs)}</div>
    ${note?`<div class="hint">${note}</div>`:''}
    <div class="vf-video"><video controls preload="metadata" playsinline src="${url}"></video></div>
    <div class="btn-row" style="margin-top:12px">
      <button class="btn primary" id="dl">下载</button>
    </div>
  </div>`;
  $('#dl',out).onclick=()=>download(blob,name);
}

/* =========================================================
 * 工具 9：视频提取音频
 * ========================================================= */
L.register('video-extract-audio',root=>{
  root.innerHTML=`
    <div class="panel">
      <h2><span class="n">1</span>选择视频</h2>
      ${dropHTML('拖入视频，或点击选择','从 MP4 / MOV / M4V / WebM / MKV 中提取音轨，本地导出为 WAV 或 MP3',VIDEO_ACCEPT)}
      <div id="info" class="vf-info" hidden></div>
    </div>
    <div class="panel" id="optPanel" hidden>
      <h2><span class="n">2</span>导出设置</h2>
      <div class="row">
        <div class="field-wrap">
          <label class="field">输出格式</label>
          <select id="fmt"><option value="mp3" selected>MP3</option><option value="wav">WAV（无损 PCM）</option></select>
        </div>
        <div class="field-wrap" id="brWrap">
          <label class="field">MP3 码率</label>
          <select id="bitrate"><option value="320">320 kbps</option><option value="256">256 kbps</option><option value="192">192 kbps</option><option value="160">160 kbps</option><option value="128" selected>128 kbps</option><option value="96">96 kbps</option><option value="64">64 kbps</option></select>
        </div>
        <div class="field-wrap">
          <label class="field">采样率</label>
          <select id="sr"><option value="0" selected>保持原样</option><option value="48000">48000 Hz</option><option value="44100">44100 Hz</option><option value="32000">32000 Hz</option><option value="22050">22050 Hz</option><option value="16000">16000 Hz</option></select>
        </div>
        <div class="field-wrap">
          <label class="field">声道</label>
          <select id="ch"><option value="keep" selected>保持原样</option><option value="mono">单声道</option></select>
        </div>
        <div class="field-wrap">
          <label class="field">起始时间（秒）</label>
          <input type="number" id="sNum" min="0" step="0.1" value="0">
        </div>
        <div class="field-wrap">
          <label class="field">结束时间（秒）</label>
          <input type="number" id="eNum" min="0" step="0.1" value="0">
        </div>
      </div>
      <div class="hint">音轨由浏览器解码，仅在本地处理；从视频中提取的音频为重新编码输出，不支持加密或浏览器无法解码的音轨格式。</div>
      <div class="btn-row" style="margin-top:14px">
        <button class="btn primary" id="run">提取音频</button>
        <button class="btn" id="reset">清空</button>
      </div>
    </div>
    <div class="panel" id="outPanel" hidden>
      <h2><span class="n">3</span>导出结果</h2>
      <div id="out"></div>
    </div>`;
  const input=$('#file',root),info=$('#info',root),optPanel=$('#optPanel',root),outPanel=$('#outPanel',root),out=$('#out',root);
  const fmtSel=$('#fmt',root),brWrap=$('#brWrap',root),brSel=$('#bitrate',root),srSel=$('#sr',root),chSel=$('#ch',root),sNum=$('#sNum',root),eNum=$('#eNum',root);
  const runBtn=$('#run',root),resetBtn=$('#reset',root);
  let st=null,busy=false;

  const syncFmt=()=>{ brWrap.hidden=fmtSel.value!=='mp3'; };
  fmtSel.onchange=syncFmt;
  bindDrop($('#drop',root),input,fs=>{
    const f=fs.find(x=>VIDEO_RE.test(x.name)||/^video\//.test(x.type||''));
    if(!f){toast('请选择 MP4 / MOV / WebM / MKV 视频');return;}
    load(f);
  });
  async function load(f){
    if(busy){toast('正在处理，请稍候');return;}
    clearPreviewURLs(); st=null; info.hidden=true; info.innerHTML=''; optPanel.hidden=true; outPanel.hidden=false; out.innerHTML='<div class="empty"><span>正在读取视频音轨…</span></div>';
    try{
      const ab=await f.arrayBuffer();
      let buffer;
      try{ buffer=await A.decodeArrayBuffer(ab); }
      catch(e){ throw new Error('未能读取音轨：该视频可能没有音轨、编码不受支持或文件已损坏'); }
      st={file:f,buffer,duration:buffer.duration,sampleRate:buffer.sampleRate,channels:buffer.numberOfChannels,size:f.size};
      info.innerHTML=chips([
        ['格式',(f.name.match(/\.([a-z0-9]+)$/i)||[,''])[1].toUpperCase()],
        ['音轨时长',fmtClock(buffer.duration,2)],
        ['采样率',fmtHz(buffer.sampleRate)],
        ['声道',chText(buffer.numberOfChannels),false],
        ['文件大小',fmtSize(f.size)]
      ]);
      info.hidden=false; outPanel.hidden=true; out.innerHTML=''; optPanel.hidden=false;
      sNum.max=String(buffer.duration); eNum.max=String(buffer.duration);
      sNum.value='0'; eNum.value=buffer.duration.toFixed(2);
      syncFmt();
    }catch(e){ outPanel.hidden=false; out.innerHTML=errNote((e&&e.message)||'读取音轨失败'); toast('未能读取音轨'); }
  }
  function reset(){ if(busy)return; clearPreviewURLs(); st=null; info.hidden=true; info.innerHTML=''; optPanel.hidden=true; outPanel.hidden=true; out.innerHTML=''; }
  resetBtn.onclick=reset;
  runBtn.onclick=async()=>{
    if(!st||busy)return;
    const fmt=fmtSel.value, bitrate=+brSel.value, sr=+srSel.value, mono=chSel.value==='mono';
    let s=clamp(+sNum.value||0,0,st.duration), e=clamp(+eNum.value||st.duration,0,st.duration);
    if(e-s<0.1){ toast('结束时间需大于起始时间'); return; }
    busy=true; runBtn.disabled=true; outPanel.hidden=false; out.innerHTML='<div class="empty"><span>正在导出音频…</span></div>';
    try{
      const baseBuf=(s<=0.001&&e>=st.duration-0.02)?st.buffer:A.sliceBuffer(st.buffer,s,e);
      const blob=await A.encodeAudio(baseBuf,{format:fmt,bitrate,sampleRate:sr,mono});
      const ext=fmt==='wav'?'wav':'mp3';
      const name=baseName(st.file.name)+'.'+ext;
      const url=makeThumbURL(blob);
      const outSr=sr||st.sampleRate, outCh=mono?1:Math.min(2,st.channels);
      out.innerHTML=`<div class="result">
        <div class="vf-info au-chips">${chips([
          ['输出格式',ext.toUpperCase()],
          ['输出时长',fmtClock(baseBuf.duration,2)],
          ['采样率',fmtHz(outSr)],
          ['声道',chText(outCh),false],
          ['输出大小',fmtSize(blob.size)]
        ])}</div>
        <div class="au-player"><audio controls preload="metadata" src="${url}"></audio></div>
        <div class="btn-row" style="margin-top:12px"><button class="btn primary" id="dl">下载</button></div>
      </div>`;
      $('#dl',out).onclick=()=>download(blob,name);
      toast('提取完成');
    }catch(e){ out.innerHTML=errNote((e&&e.message)||'导出失败'); }
    finally{ busy=false; runBtn.disabled=false; }
  };
});

/* =========================================================
 * 公共：视频预览 + 起止时间选择（裁剪 / 压缩 / 音轨替换共用载入结构）
 * ========================================================= */
function videoDropPanel(sub){
  return `<div class="panel" id="loadPanel">
      <h2><span class="n">1</span>选择视频</h2>
      ${dropHTML('拖入视频，或点击选择',sub,VIDEO_ACCEPT)}
      <div id="vinfo" class="vf-info" hidden></div>
      <div id="vwrap" class="vf-video" hidden></div>
    </div>`;
}

/* =========================================================
 * 工具 10：视频裁剪
 * ========================================================= */
L.register('video-trim',root=>{
  root.innerHTML=`
    ${videoDropPanel('支持 MP4 / MOV / M4V / WebM / MKV，先预览并设置起止时间')}
    <div class="panel" id="optPanel" hidden>
      <h2><span class="n">2</span>裁剪设置</h2>
      <div class="field-wrap">
        <label class="field">定位预览</label>
        <div class="vf-time"><input type="range" id="scrub" min="0" max="1" step="0.05" value="0"><span class="au-time" id="scrubTime" data-no-i18n>00:00.0</span><button class="btn sm" id="setStart" type="button">设为起点</button><button class="btn sm" id="setEnd" type="button">设为终点</button></div>
      </div>
      <div class="row">
        <div class="field-wrap"><label class="field">起始时间（秒）</label><input type="number" id="sNum" min="0" step="0.1" value="0"></div>
        <div class="field-wrap"><label class="field">结束时间（秒）</label><input type="number" id="eNum" min="0" step="0.1" value="0"></div>
        <div class="field-wrap">
          <label class="field">输出分辨率</label>
          <select id="res"><option value="0" selected>原尺寸</option><option value="1080">1080p</option><option value="720">720p</option><option value="480">480p</option></select>
        </div>
        <div class="field-wrap">
          <label class="field">帧率</label>
          <select id="fps"><option value="30" selected>30 fps</option><option value="24">24 fps</option><option value="15">15 fps</option></select>
        </div>
        <div class="field-wrap">
          <label class="field">画质</label>
          <select id="quality"><option value="recommended" selected>推荐</option><option value="high">高画质</option><option value="low">小体积</option></select>
        </div>
      </div>
      <div class="vf-checks">
        <label class="vf-check"><input type="checkbox" id="audioOn" checked><span>保留音频</span></label>
      </div>
      <div class="vf-est" id="est"></div>
      <div class="hint">输出为 WebM（VP9/VP8 + Opus）。受浏览器能力限制，裁剪通过实时重新编码完成，处理耗时约等于所选片段时长，期间请保持页面在前台；需要 MP4 或更高压缩率时可改用电脑端剪辑软件。</div>
      ${progressBox()}
      <div class="btn-row" style="margin-top:14px">
        <button class="btn primary" id="run">开始裁剪</button>
        <button class="btn" id="reset">清空</button>
      </div>
    </div>
    <div class="panel" id="outPanel" hidden>
      <h2><span class="n">3</span>裁剪结果</h2>
      <div id="out"></div>
    </div>`;
  const input=$('#file',root),vinfo=$('#vinfo',root),vwrap=$('#vwrap',root),optPanel=$('#optPanel',root),outPanel=$('#outPanel',root),out=$('#out',root);
  const scrub=$('#scrub',root),scrubTime=$('#scrubTime',root),sNum=$('#sNum',root),eNum=$('#eNum',root),resSel=$('#res',root),fpsSel=$('#fps',root),qSel=$('#quality',root),audioChk=$('#audioOn',root),estEl=$('#est',root);
  const runBtn=$('#run',root),resetBtn=$('#reset',root);
  const prog=bindProgress(root);
  let st=null,busy=false,token=null;

  function plan(){
    const dur=Math.max(0.05,(+eNum.value||0)-(+sNum.value||0));
    const d=outDims(st,+resSel.value), fps=+fpsSel.value, audio=audioChk.checked;
    const vKbps=autoBitrate(d.w,d.h,fps,qSel.value);
    const est=(vKbps+(audio?128:0))*1000/8*dur;
    return {dur,d,fps,audio,vKbps,est,bad:(+eNum.value||0)-(+sNum.value||0)<0.05};
  }
  function updateEst(){
    if(!st)return;
    const p=plan();
    estEl.innerHTML=chip('片段时长',fmtClock(p.dur,2))+chip('输出尺寸',p.d.w+'×'+p.d.h)+chip('预计大小',fmtSize(p.est))+chip('预计码率',p.vKbps+' kbps')+(p.bad?'<span class="vf-warn">结束时间需大于起始时间</span>':'');
    runBtn.disabled=busy||p.bad;
  }
  function syncScrub(){ scrub.max=String(st?st.duration:1); scrubTime.textContent=fmtClock(+scrub.value,1); }
  async function onScrub(){
    if(!st)return;
    scrubbed=true; syncScrub();
    try{ await seekVideo(st.video,+scrub.value); }catch(e){}
    scrubbed=false;
  }
  let scrubTimer=null,scrubbed=false;
  scrub.oninput=()=>{
    if(scrubTimer)cancelAnimationFrame(scrubTimer);
    scrubTimer=requestAnimationFrame(()=>{ onScrub(); });
  };
  $('#setStart',root).onclick=()=>{ if(!st)return; sNum.value=(+scrub.value).toFixed(2); if(+eNum.value<=+sNum.value)eNum.value=Math.min(st.duration,+sNum.value+1).toFixed(2); updateEst(); };
  $('#setEnd',root).onclick=()=>{ if(!st)return; eNum.value=(+scrub.value).toFixed(2); if(+sNum.value>=+eNum.value)sNum.value=Math.max(0,+eNum.value-1).toFixed(2); updateEst(); };
  sNum.oninput=()=>{ syncScrubFromSelection(); updateEst(); };
  eNum.oninput=()=>{ syncScrubFromSelection(); updateEst(); };
  function syncScrubFromSelection(){ if(!st)return; const t=clamp(+sNum.value||0,0,st.duration); scrub.value=String(t); scrubTime.textContent=fmtClock(t,1); }
  resSel.onchange=updateEst; fpsSel.onchange=updateEst; qSel.onchange=updateEst; audioChk.onchange=updateEst;

  async function load(f){
    if(busy){toast('正在处理，请稍候');return;}
    clearPreviewURLs(); if(st){ stopState(st); st=null; }
    vinfo.hidden=true; vinfo.innerHTML=''; vwrap.innerHTML=''; vwrap.hidden=true; optPanel.hidden=true; outPanel.hidden=false; out.innerHTML='<div class="empty"><span>正在读取视频…</span></div>';
    try{
      const s=await loadVideo(f); s.video.controls=true;
      st=s; vwrap.appendChild(s.video); vwrap.hidden=false;
      vinfo.innerHTML=videoChips(s); vinfo.hidden=false;
      scrub.max=String(s.duration); scrub.value='0'; scrubTime.textContent=fmtClock(0,1);
      sNum.max=String(s.duration); eNum.max=String(s.duration);
      sNum.value='0'; eNum.value=s.duration.toFixed(2);
      outPanel.hidden=true; out.innerHTML=''; optPanel.hidden=false;
      updateEst();
    }catch(e){ st=null; outPanel.hidden=false; out.innerHTML=errNote((e&&e.message)||'视频加载失败'); toast('视频加载失败'); }
  }
  function reset(){
    if(busy)return;
    clearPreviewURLs(); if(st){ stopState(st); st=null; }
    vinfo.hidden=true; vinfo.innerHTML=''; vwrap.innerHTML=''; vwrap.hidden=true; optPanel.hidden=true; outPanel.hidden=true; out.innerHTML=''; prog.hide();
  }
  bindDrop($('#drop',root),input,fs=>{
    const f=fs.find(x=>VIDEO_RE.test(x.name)||/^video\//.test(x.type||''));
    if(!f){toast('请选择 MP4 / MOV / WebM / MKV 视频');return;}
    load(f);
  });
  resetBtn.onclick=reset;
  runBtn.onclick=async()=>{
    if(!st||busy)return;
    const s=clamp(+sNum.value||0,0,st.duration), e=clamp(+eNum.value||0,0,st.duration);
    if(e-s<0.05){ toast('结束时间需大于起始时间'); return; }
    const p=plan();
    busy=true; token={cancelled:false}; runBtn.disabled=true; resetBtn.disabled=true;
    outPanel.hidden=false; out.innerHTML='';
    prog.show('正在实时裁剪，请保持页面在前台…'); prog.set(0); prog.onCancel(()=>{ token.cancelled=true; });
    try{
      const r=await recordClip(st,{start:s,end:e,width:p.d.w,height:p.d.h,fps:p.fps,videoKbps:p.vKbps,audio:p.audio?'keep':'none',token,onProgress:x=>prog.set(x)});
      const ext=r.mime.indexOf('mp4')>=0?'mp4':'webm';
      const name=baseName(st.file.name)+'-trim.'+ext;
      renderVideoResult(out,r.blob,name,[
        ['输出分辨率',r.width+'×'+r.height],
        ['时长',fmtClock(r.duration,2)],
        ['文件大小',fmtSize(r.blob.size)],
        ['格式',ext.toUpperCase()]
      ]);
      prog.hide(); toast('裁剪完成');
    }catch(err){
      prog.hide();
      out.innerHTML=errNote((err&&err.message)||'裁剪失败');
      if(err&&err.message==='已取消')toast('已取消');
    }finally{
      busy=false; token=null; runBtn.disabled=false; resetBtn.disabled=false; updateEst();
    }
  };
  /* 离开工具时取消正在进行的实时录制，并暂停输入预览，避免后台继续播放/录制 */
  L.onLeave(()=>{ if(token) token.cancelled=true; if(st){ try{ st.video.pause(); }catch(e){} } });
});

/* =========================================================
 * 工具 11：视频压缩与转码
 * ========================================================= */
L.register('video-compress',root=>{
  root.innerHTML=`
    ${videoDropPanel('支持 MP4 / MOV / M4V / WebM / MKV，按目标大小或码率压缩，也可转为 WebM')}
    <div class="panel" id="optPanel" hidden>
      <h2><span class="n">2</span>压缩设置</h2>
      <div class="row">
        <div class="field-wrap">
          <label class="field">输出分辨率</label>
          <select id="res"><option value="0" selected>原尺寸</option><option value="1080">1080p</option><option value="720">720p</option><option value="480">480p</option><option value="360">360p</option></select>
        </div>
        <div class="field-wrap">
          <label class="field">帧率</label>
          <select id="fps"><option value="30" selected>30 fps</option><option value="24">24 fps</option><option value="15">15 fps</option><option value="10">10 fps</option></select>
        </div>
        <div class="field-wrap">
          <label class="field">压缩方式</label>
          <select id="mode"><option value="target" selected>指定目标大小</option><option value="bitrate">指定码率</option></select>
        </div>
        <div class="field-wrap" id="targetWrap">
          <label class="field">目标大小</label>
          <div class="au-inline"><input type="number" id="targetNum" min="0.1" step="0.1" value="2"><select id="targetUnit"><option value="mb" selected>MB</option><option value="kb">KB</option></select></div>
        </div>
        <div class="field-wrap" id="brWrap" hidden>
          <label class="field">视频码率</label>
          <select id="bitrate"><option value="8000">8 Mbps</option><option value="4000">4 Mbps</option><option value="2000" selected>2 Mbps</option><option value="1500">1.5 Mbps</option><option value="1000">1 Mbps</option><option value="500">0.5 Mbps</option></select>
        </div>
      </div>
      <div class="vf-checks">
        <label class="vf-check"><input type="checkbox" id="audioOn" checked><span>保留音频</span></label>
      </div>
      <div class="vf-est" id="est"></div>
      <div class="hint">输出为 WebM（VP9/VP8 + Opus）。目标大小按码率换算，实际体积会因视频内容有所浮动；压缩通过实时重新编码完成，耗时约等于视频时长，期间请保持页面在前台。</div>
      ${progressBox()}
      <div class="btn-row" style="margin-top:14px">
        <button class="btn primary" id="run">开始压缩</button>
        <button class="btn" id="reset">清空</button>
      </div>
    </div>
    <div class="panel" id="outPanel" hidden>
      <h2><span class="n">3</span>压缩结果</h2>
      <div id="out"></div>
    </div>`;
  const input=$('#file',root),vinfo=$('#vinfo',root),vwrap=$('#vwrap',root),optPanel=$('#optPanel',root),outPanel=$('#outPanel',root),out=$('#out',root);
  const resSel=$('#res',root),fpsSel=$('#fps',root),modeSel=$('#mode',root),targetWrap=$('#targetWrap',root),targetNum=$('#targetNum',root),targetUnit=$('#targetUnit',root),brWrap=$('#brWrap',root),brSel=$('#bitrate',root),audioChk=$('#audioOn',root),estEl=$('#est',root);
  const runBtn=$('#run',root),resetBtn=$('#reset',root);
  const prog=bindProgress(root);
  let st=null,busy=false,token=null;

  function plan(){
    const dur=st.duration, d=outDims(st,+resSel.value), fps=+fpsSel.value, audio=audioChk.checked;
    let vKbps, warn='';
    if(modeSel.value==='bitrate'){
      vKbps=+brSel.value;
    }else{
      let val=Math.max(0.1,+targetNum.value||0.1);
      const bytes=val*(targetUnit.value==='mb'?1048576:1024);
      const totalKbps=bytes*8/1000/dur;
      vKbps=Math.round(totalKbps-(audio?128:0));
      if(vKbps<200){ vKbps=200; warn='目标大小过小，预计无法达到（已使用最低可用码率）'; }
      else if(vKbps>14000){ vKbps=14000; warn='目标大小较大，已使用最高可用码率'; }
      else if(bytes>=st.file.size*0.97){ warn='目标大小接近或大于原文件，压缩后体积可能不会更小'; }
    }
    const totalKbps=vKbps+(audio?128:0);
    return {d,fps,audio,vKbps,totalKbps,warn,est:totalKbps*1000/8*dur};
  }
  function updateEst(){
    if(!st)return;
    const p=plan();
    const ratio=Math.round(Math.min(999,p.est/st.file.size*100));
    estEl.innerHTML=chip('输出尺寸',p.d.w+'×'+p.d.h)+chip('预计码率',p.totalKbps+' kbps')+chip('预计大小',fmtSize(p.est))+chip('预计体积',ratio+'%（原文件 '+fmtSize(st.file.size)+'）')+(p.warn?`<span class="vf-warn">${esc(p.warn)}</span>`:'');
  }
  function syncMode(){ targetWrap.hidden=modeSel.value!=='target'; brWrap.hidden=modeSel.value!=='bitrate'; updateEst(); }
  modeSel.onchange=syncMode; resSel.onchange=updateEst; fpsSel.onchange=updateEst; audioChk.onchange=updateEst; targetNum.oninput=updateEst; targetUnit.onchange=updateEst; brSel.onchange=updateEst;

  async function load(f){
    if(busy){toast('正在处理，请稍候');return;}
    clearPreviewURLs(); if(st){ stopState(st); st=null; }
    vinfo.hidden=true; vinfo.innerHTML=''; vwrap.innerHTML=''; vwrap.hidden=true; optPanel.hidden=true; outPanel.hidden=false; out.innerHTML='<div class="empty"><span>正在读取视频…</span></div>';
    try{
      const s=await loadVideo(f); s.video.controls=true;
      st=s; vwrap.appendChild(s.video); vwrap.hidden=false;
      vinfo.innerHTML=videoChips(s); vinfo.hidden=false;
      outPanel.hidden=true; out.innerHTML=''; optPanel.hidden=false;
      syncMode();
    }catch(e){ st=null; outPanel.hidden=false; out.innerHTML=errNote((e&&e.message)||'视频加载失败'); toast('视频加载失败'); }
  }
  function reset(){
    if(busy)return;
    clearPreviewURLs(); if(st){ stopState(st); st=null; }
    vinfo.hidden=true; vinfo.innerHTML=''; vwrap.innerHTML=''; vwrap.hidden=true; optPanel.hidden=true; outPanel.hidden=true; out.innerHTML=''; prog.hide();
  }
  bindDrop($('#drop',root),input,fs=>{
    const f=fs.find(x=>VIDEO_RE.test(x.name)||/^video\//.test(x.type||''));
    if(!f){toast('请选择 MP4 / MOV / WebM / MKV 视频');return;}
    load(f);
  });
  resetBtn.onclick=reset;
  runBtn.onclick=async()=>{
    if(!st||busy)return;
    const p=plan();
    busy=true; token={cancelled:false}; runBtn.disabled=true; resetBtn.disabled=true;
    outPanel.hidden=false; out.innerHTML='';
    prog.show('正在实时压缩，请保持页面在前台…'); prog.set(0); prog.onCancel(()=>{ token.cancelled=true; });
    try{
      const r=await recordClip(st,{start:0,end:st.duration,width:p.d.w,height:p.d.h,fps:p.fps,videoKbps:p.vKbps,audio:p.audio?'keep':'none',token,onProgress:x=>prog.set(x)});
      const ext=r.mime.indexOf('mp4')>=0?'mp4':'webm';
      const name=baseName(st.file.name)+'-compressed.'+ext;
      const ratio=Math.round(r.blob.size/st.file.size*100);
      renderVideoResult(out,r.blob,name,[
        ['原文件',fmtSize(st.file.size)],
        ['压缩后',fmtSize(r.blob.size)],
        ['体积变化',ratio+'%'],
        ['输出尺寸',r.width+'×'+r.height],
        ['时长',fmtClock(st.duration,2)],
        ['格式',ext.toUpperCase()]
      ],p.warn?`<span style="color:var(--warn)">${esc(p.warn)}</span>`:'');
      prog.hide(); toast('压缩完成');
    }catch(err){
      prog.hide();
      out.innerHTML=errNote((err&&err.message)||'压缩失败');
      if(err&&err.message==='已取消')toast('已取消');
    }finally{
      busy=false; token=null; runBtn.disabled=false; resetBtn.disabled=false; updateEst();
    }
  };
  /* 离开工具时取消正在进行的实时录制，并暂停输入预览，避免后台继续播放/录制 */
  L.onLeave(()=>{ if(token) token.cancelled=true; if(st){ try{ st.video.pause(); }catch(e){} } });
});

/* =========================================================
 * 工具 12：视频静音与替换音轨
 * ========================================================= */
L.register('video-audio',root=>{
  root.innerHTML=`
    ${videoDropPanel('支持 MP4 / MOV / M4V / WebM / MKV，移除原音轨或替换为新的音频')}
    <div class="panel" id="optPanel" hidden>
      <h2><span class="n">2</span>音轨设置</h2>
      <div class="row">
        <div class="field-wrap">
          <label class="field">处理方式</label>
          <select id="mode"><option value="mute" selected>静音（移除音轨）</option><option value="replace">替换为音频</option></select>
        </div>
        <div class="field-wrap">
          <label class="field">输出分辨率</label>
          <select id="res"><option value="0" selected>原尺寸</option><option value="1080">1080p</option><option value="720">720p</option><option value="480">480p</option></select>
        </div>
        <div class="field-wrap">
          <label class="field">帧率</label>
          <select id="fps"><option value="30" selected>30 fps</option><option value="24">24 fps</option><option value="15">15 fps</option></select>
        </div>
        <div class="field-wrap">
          <label class="field">画质</label>
          <select id="quality"><option value="recommended" selected>推荐</option><option value="high">高画质</option><option value="low">小体积</option></select>
        </div>
      </div>
      <div id="replaceBox" hidden>
        <div class="drop" id="adrop"><div class="big">🎵</div><div class="t">拖入新音频，或点击选择</div><div class="s">支持 MP3 / WAV / FLAC / OGG / M4A / AAC，用来替换视频原音轨</div></div>
        <input type="file" id="afile" accept="${AUDIO_ACCEPT}" hidden>
        <div id="ainfo" class="vf-info" hidden></div>
        <div class="vf-checks">
          <label class="vf-check"><input type="checkbox" id="loopOn" checked><span>音频短于视频时循环播放</span></label>
        </div>
      </div>
      <div class="vf-est" id="est"></div>
      <div class="hint">静音模式会移除全部音轨；替换模式用所选音频替换原音轨（不保留原声）。两者都会实时重新编码画面并输出 WebM（VP9/VP8 + Opus），处理耗时约等于视频时长，期间请保持页面在前台。</div>
      ${progressBox()}
      <div class="btn-row" style="margin-top:14px">
        <button class="btn primary" id="run">开始处理</button>
        <button class="btn" id="reset">清空</button>
      </div>
    </div>
    <div class="panel" id="outPanel" hidden>
      <h2><span class="n">3</span>处理结果</h2>
      <div id="out"></div>
    </div>`;
  const input=$('#file',root),vinfo=$('#vinfo',root),vwrap=$('#vwrap',root),optPanel=$('#optPanel',root),outPanel=$('#outPanel',root),out=$('#out',root);
  const modeSel=$('#mode',root),resSel=$('#res',root),fpsSel=$('#fps',root),qSel=$('#quality',root),replaceBox=$('#replaceBox',root),adrop=$('#adrop',root),afile=$('#afile',root),ainfo=$('#ainfo',root),loopOn=$('#loopOn',root),estEl=$('#est',root);
  const runBtn=$('#run',root),resetBtn=$('#reset',root);
  const prog=bindProgress(root);
  let st=null,audioSt=null,busy=false,token=null;

  function plan(){
    const d=outDims(st,+resSel.value), fps=+fpsSel.value;
    const vKbps=autoBitrate(d.w,d.h,fps,qSel.value);
    const replace=modeSel.value==='replace';
    const est=(vKbps+(replace?128:0))*1000/8*st.duration;
    return {d,fps,vKbps,replace,est};
  }
  function updateEst(){
    if(!st)return;
    const p=plan();
    estEl.innerHTML=chip('输出尺寸',p.d.w+'×'+p.d.h)+chip('预计码率',p.vKbps+' kbps')+chip('预计大小',fmtSize(p.est))+(p.replace&&!audioSt?'<span class="vf-warn">请先选择用于替换的音频</span>':'');
    runBtn.disabled=busy||(p.replace&&!audioSt);
  }
  function syncMode(){ replaceBox.hidden=modeSel.value!=='replace'; updateEst(); }
  modeSel.onchange=syncMode; resSel.onchange=updateEst; fpsSel.onchange=updateEst; qSel.onchange=updateEst; loopOn.onchange=updateEst;

  bindDrop(adrop,afile,fs=>{
    const f=fs.find(x=>AUDIO_RE.test(x.name)||/^audio\//.test(x.type||''));
    if(!f){toast('请选择 MP3 / WAV / FLAC / OGG / M4A 音频');return;}
    loadAudio(f);
  });
  async function loadAudio(f){
    try{
      ainfo.hidden=false; ainfo.innerHTML='<span class="vf-chip"><span>正在解码音频…</span></span>';
      const buffer=await A.decodeFile(f);
      audioSt={file:f,buffer,duration:buffer.duration,sampleRate:buffer.sampleRate,channels:buffer.numberOfChannels};
      ainfo.innerHTML=chips([['已选音频',f.name],['音频时长',fmtClock(buffer.duration,2)],['采样率',fmtHz(buffer.sampleRate)],['声道',chText(buffer.numberOfChannels),false]]);
      updateEst();
    }catch(e){
      audioSt=null; ainfo.innerHTML=errNote((e&&e.message)||'音频解码失败'); updateEst();
    }
  }
  async function load(f){
    if(busy){toast('正在处理，请稍候');return;}
    clearPreviewURLs(); if(st){ stopState(st); st=null; }
    vinfo.hidden=true; vinfo.innerHTML=''; vwrap.innerHTML=''; vwrap.hidden=true; optPanel.hidden=true; outPanel.hidden=false; out.innerHTML='<div class="empty"><span>正在读取视频…</span></div>';
    try{
      const s=await loadVideo(f); s.video.controls=true;
      st=s; vwrap.appendChild(s.video); vwrap.hidden=false;
      vinfo.innerHTML=videoChips(s); vinfo.hidden=false;
      outPanel.hidden=true; out.innerHTML=''; optPanel.hidden=false;
      syncMode();
    }catch(e){ st=null; outPanel.hidden=false; out.innerHTML=errNote((e&&e.message)||'视频加载失败'); toast('视频加载失败'); }
  }
  function reset(){
    if(busy)return;
    clearPreviewURLs(); if(st){ stopState(st); st=null; }
    audioSt=null; vinfo.hidden=true; vinfo.innerHTML=''; vwrap.innerHTML=''; vwrap.hidden=true; ainfo.hidden=true; ainfo.innerHTML=''; afile.value=''; optPanel.hidden=true; outPanel.hidden=true; out.innerHTML=''; prog.hide();
  }
  bindDrop($('#drop',root),input,fs=>{
    const f=fs.find(x=>VIDEO_RE.test(x.name)||/^video\//.test(x.type||''));
    if(!f){toast('请选择 MP4 / MOV / WebM / MKV 视频');return;}
    load(f);
  });
  resetBtn.onclick=reset;
  runBtn.onclick=async()=>{
    if(!st||busy)return;
    const p=plan();
    if(p.replace&&!audioSt){ toast('请先选择用于替换的音频'); return; }
    busy=true; token={cancelled:false}; runBtn.disabled=true; resetBtn.disabled=true;
    outPanel.hidden=false; out.innerHTML='';
    prog.show(p.replace?'正在替换音轨，请保持页面在前台…':'正在移除音轨，请保持页面在前台…'); prog.set(0); prog.onCancel(()=>{ token.cancelled=true; });
    try{
      const r=await recordClip(st,{start:0,end:st.duration,width:p.d.w,height:p.d.h,fps:p.fps,videoKbps:p.vKbps,audio:p.replace?{buffer:audioSt.buffer,loop:loopOn.checked}:'none',token,onProgress:x=>prog.set(x)});
      const ext=r.mime.indexOf('mp4')>=0?'mp4':'webm';
      const name=baseName(st.file.name)+(p.replace?'-newaudio':'-muted')+'.'+ext;
      renderVideoResult(out,r.blob,name,[
        ['处理方式',p.replace?'替换为音频':'静音（移除音轨）',false],
        ['输出尺寸',r.width+'×'+r.height],
        ['时长',fmtClock(r.duration,2)],
        ['文件大小',fmtSize(r.blob.size)],
        ['格式',ext.toUpperCase()]
      ]);
      prog.hide(); toast('处理完成');
    }catch(err){
      prog.hide();
      out.innerHTML=errNote((err&&err.message)||'处理失败');
      if(err&&err.message==='已取消')toast('已取消');
    }finally{
      busy=false; token=null; runBtn.disabled=false; resetBtn.disabled=false; updateEst();
    }
  };
  /* 离开工具时取消正在进行的实时录制，并暂停输入预览，避免后台继续播放/录制 */
  L.onLeave(()=>{ if(token) token.cancelled=true; if(st){ try{ st.video.pause(); }catch(e){} } });
});

/* =========================================================
 * 工具 13：图片合成视频（WebCodecs H.264 MP4）
 * ========================================================= */
async function pickAvcConfig(W,H,fps,bitrate){
  const candidates=(W*H<=1280*720)?['avc1.42001f','avc1.420028','avc1.4d0028']:['avc1.420028','avc1.4d0028','avc1.640028'];
  for(const codec of candidates){
    try{
      const s=await VideoEncoder.isConfigSupported({codec,width:W,height:H,bitrate,framerate:fps});
      if(s&&s.supported)return codec;
    }catch(e){}
  }
  return '';
}
function drawImagesAt(ctx,images,layout,W,H,t,opts){
  ctx.fillStyle=opts.bg; ctx.fillRect(0,0,W,H);
  const n=images.length, dur=opts.perImg, tr=opts.trans, slot=Math.max(0.05,dur-tr);
  let i=Math.floor((t+1e-6)/slot); if(i>=n)i=n-1; if(i<0)i=0;
  const local=t-i*slot;
  const drawI=k=>{ const r=layout[k]; try{ ctx.drawImage(images[k],r.x,r.y,r.w,r.h); }catch(e){} };
  if(tr>0&&i>0&&local<tr){
    drawI(i-1);
    ctx.globalAlpha=clamp(local/tr,0,1); drawI(i); ctx.globalAlpha=1;
  }else drawI(i);
}
async function encodeImagesMP4(images,opts,onProgress){
  if(typeof VideoEncoder==='undefined')throw new Error('noup');
  const W=opts.W,H=opts.H,fps=opts.fps,nFrames=opts.frames,total=opts.total;
  const bitrate=Math.round(clamp(W*H*fps*0.12,1500000,16000000));
  const codec=await pickAvcConfig(W,H,fps,bitrate);
  if(!codec)throw new Error('noup');
  await L.loadVendor('vendor/mp4-muxer.js',()=>!!window.Mp4Muxer);
  const Muxer=window.Mp4Muxer;
  const muxer=new Muxer.Muxer({target:new Muxer.ArrayBufferTarget(),video:{codec:'avc',width:W,height:H},fastStart:'in-memory'});
  let encErr=null;
  const encoder=new VideoEncoder({
    output:(chunk,meta)=>{ try{muxer.addVideoChunk(chunk,meta);}catch(e){encErr=e;} },
    error:e=>{ encErr=e; }
  });
  encoder.configure({codec,width:W,height:H,bitrate,framerate:fps,avc:{format:'avc'}});
  const canvas=opts.canvas, ctx=opts.ctx, layout=opts.layout, imgs=opts.images;
  const gap=Math.round(1e6/fps);
  try{
    for(let i=0;i<nFrames;i++){
      if(opts.token&&opts.token.cancelled)throw new Error('已取消');
      drawImagesAt(ctx,imgs,layout,W,H,i/fps,opts);
      const frame=new VideoFrame(canvas,{timestamp:Math.round(i*gap),duration:gap});
      encoder.encode(frame,{keyFrame:i%(fps*2)===0});
      frame.close();
      if(encoder.encodeQueueSize>6)await new Promise(r=>setTimeout(r,4));
      if(onProgress&&(i%4===0||i===nFrames-1))onProgress((i+1)/nFrames);
      if(i%16===0)await new Promise(r=>setTimeout(r,0));
      if(encErr)throw encErr;
    }
    await encoder.flush();
    if(encErr)throw encErr;
    encoder.close();
    muxer.finalize();
    return {blob:new Blob([muxer.target.buffer],{type:'video/mp4'}),format:'mp4'};
  }catch(e){
    try{ if(encoder.state!=='closed')encoder.close(); }catch(e2){}
    throw e;
  }
}
async function encodeImagesFallback(images,opts,onProgress){
  if(!window.MediaRecorder||!HTMLCanvasElement.prototype.captureStream)throw new Error('当前浏览器不支持视频编码');
  const canvas=document.createElement('canvas'); canvas.width=opts.W; canvas.height=opts.H;
  const ctx=canvas.getContext('2d',{alpha:false});
  drawImagesAt(ctx,images,opts.layout,opts.W,opts.H,0,opts);
  const fps=opts.fps;
  const stream=canvas.captureStream(fps);
  const mime=pickVideoMime()||'video/webm';
  const rec=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:Math.round(clamp(opts.W*opts.H*fps*0.12,1500000,16000000))});
  const chunks=[]; let recErr=null;
  rec.ondataavailable=e=>{ if(e.data&&e.data.size)chunks.push(e.data); };
  rec.onerror=e=>{ recErr=(e&&e.error)||new Error('录制出错'); };
  const stopped=new Promise(res=>{ rec.onstop=()=>res(); });
  const token=opts.token||{};
  rec.start(200);
  const t0=performance.now();
  await new Promise(resolve=>{
    const loop=()=>{
      if(token.cancelled||recErr){ resolve(); return; }
      const t=(performance.now()-t0)/1000;
      if(t>=opts.total){ resolve(); return; }
      drawImagesAt(ctx,images,opts.layout,opts.W,opts.H,t,opts);
      if(onProgress)onProgress(t/opts.total);
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  });
  try{ if(rec.state!=='inactive')rec.stop(); }catch(e){}
  await stopped;
  try{ stream.getTracks().forEach(t=>t.stop()); }catch(e){}
  if(token.cancelled)throw new Error('已取消');
  if(recErr)throw recErr;
  if(!chunks.length)throw new Error('视频编码结果为空');
  return {blob:new Blob(chunks,{type:mime.split(';')[0]||'video/webm'}),format:'webm'};
}

L.register('images-to-video',root=>{
  root.innerHTML=`
    <div class="panel">
      <h2><span class="n">1</span>选择图片</h2>
      ${dropHTML('拖入图片，或点击选择','支持 JPG / PNG / WebP / BMP / GIF，可一次选择多张，按列表顺序合成视频','image/*,.jpg,.jpeg,.png,.webp,.bmp,.gif,.avif')}
      <div id="list" class="im-list" hidden></div>
    </div>
    <div class="panel" id="optPanel" hidden>
      <h2><span class="n">2</span>视频设置</h2>
      <div class="row">
        <div class="field-wrap"><label class="field">每张时长（秒）</label><input type="number" id="perNum" min="0.5" max="10" step="0.5" value="3"></div>
        <div class="field-wrap">
          <label class="field">转场效果</label>
          <select id="trans"><option value="none" selected>无（直接切换）</option><option value="fade">淡入淡出</option></select>
        </div>
        <div class="field-wrap" id="transWrap" hidden><label class="field">转场时长（秒）</label><input type="number" id="transNum" min="0.1" max="2" step="0.1" value="0.4"></div>
        <div class="field-wrap">
          <label class="field">输出尺寸</label>
          <select id="size"><option value="1920x1080" selected>1920×1080（16:9）</option><option value="1280x720">1280×720（16:9）</option><option value="1080x1920">1080×1920（9:16 竖屏）</option><option value="1080x1080">1080×1080（1:1）</option><option value="first">按图片原始尺寸</option></select>
        </div>
        <div class="field-wrap"><label class="field">帧率</label><select id="fps"><option value="30" selected>30 fps</option><option value="24">24 fps</option><option value="60">60 fps</option></select></div>
        <div class="field-wrap"><label class="field">背景色</label><input type="color" id="bg" value="#000000"></div>
      </div>
      <div class="vf-est" id="est"></div>
      <div class="hint">图片按比例缩放并居中放入画面，空白区域填充背景色。优先使用 WebCodecs 编码为 MP4（H.264），浏览器不支持时自动回退为 WebM；本工具不添加音轨，需要背景音乐可导出后再用「视频静音与替换音轨」添加。</div>
      ${progressBox()}
      <div class="btn-row" style="margin-top:14px">
        <button class="btn primary" id="run">开始生成</button>
        <button class="btn" id="reset">清空</button>
      </div>
    </div>
    <div class="panel" id="outPanel" hidden>
      <h2><span class="n">3</span>生成结果</h2>
      <div id="out"></div>
    </div>`;
  const input=$('#file',root),listEl=$('#list',root),optPanel=$('#optPanel',root),outPanel=$('#outPanel',root),out=$('#out',root);
  const perNum=$('#perNum',root),transSel=$('#trans',root),transWrap=$('#transWrap',root),transNum=$('#transNum',root),sizeSel=$('#size',root),fpsSel=$('#fps',root),bgIn=$('#bg',root),estEl=$('#est',root);
  const runBtn=$('#run',root),resetBtn=$('#reset',root);
  const prog=bindProgress(root);
  const items=[]; let busy=false,token=null;

  function plan(){
    const per=clamp(+perNum.value||3,0.5,10), fps=+fpsSel.value;
    const n=items.length;
    const fade=transSel.value==='fade';
    let tr=fade?clamp(+transNum.value||0.4,0.1,2):0;
    if(tr>per*0.9)tr=per*0.9;
    const total=n?Math.max(0.1,n*per-(n-1)*tr):0;
    const frames=Math.max(1,Math.round(total*fps));
    let W,H;
    if(sizeSel.value==='first'&&n){
      const im=items[0].img; let w=im.naturalWidth,h=im.naturalHeight;
      const maxSide=Math.max(w,h);
      if(maxSide>1920){ const s=1920/maxSide; w=Math.round(w*s); h=Math.round(h*s); }
      W=even(w); H=even(h);
    }else{
      const [w,h]=(sizeSel.value==='first'?'1920x1080':sizeSel.value).split('x').map(Number); W=even(w); H=even(h);
    }
    return {per,fps,n,fade,tr,total,frames,W,H,bg:bgIn.value||'#000000'};
  }
  function updateEst(){
    if(!items.length)return;
    const p=plan();
    const bitrate=Math.round(clamp(p.W*p.H*p.fps*0.12,1500000,16000000));
    estEl.innerHTML=chip('图片数量',String(p.n))+chip('视频时长',fmtClock(p.total,2))+chip('总帧数',String(p.frames))+chip('输出尺寸',p.W+'×'+p.H)+chip('预计大小',fmtSize(bitrate/8*p.total));
  }
  function renderList(){
    listEl.hidden=!items.length;
    listEl.innerHTML=items.map((it,i)=>`<div class="im-item">
      <img src="${makeThumbURL(it.file)}" alt="">
      <div class="im-info"><b class="fn" data-no-i18n>${esc(it.file.name)}</b><span data-no-i18n>${it.img.naturalWidth}×${it.img.naturalHeight} · ${fmtSize(it.file.size)}</span></div>
      <div class="im-ops">
        <button class="btn sm" data-up="${i}" ${i===0?'disabled':''} title="上移" aria-label="上移">↑</button>
        <button class="btn sm" data-down="${i}" ${i===items.length-1?'disabled':''} title="下移" aria-label="下移">↓</button>
        <button class="btn sm" data-del="${i}" title="移除" aria-label="移除">✕</button>
      </div>
    </div>`).join('');
    $$('[data-up]',listEl).forEach(b=>b.onclick=()=>{ const i=+b.dataset.up; if(i>0){ [items[i-1],items[i]]=[items[i],items[i-1]]; renderList(); updateEst(); } });
    $$('[data-down]',listEl).forEach(b=>b.onclick=()=>{ const i=+b.dataset.down; if(i<items.length-1){ [items[i+1],items[i]]=[items[i],items[i+1]]; renderList(); updateEst(); } });
    $$('[data-del]',listEl).forEach(b=>b.onclick=()=>{ items.splice(+b.dataset.del,1); renderList(); updateEst(); if(!items.length){ optPanel.hidden=true; outPanel.hidden=true; out.innerHTML=''; prog.hide(); } });
  }
  async function addFiles(fs){
    if(busy)return;
    const ok=fs.filter(f=>IMG_RE.test(f.name)||/^image\//.test(f.type||''));
    if(!ok.length){toast('请选择 JPG / PNG / WebP / BMP 图片');return;}
    let fail=0;
    for(const f of ok){
      try{ const img=await L.loadImageFile(f); items.push({file:f,img}); }
      catch(e){ fail++; }
    }
    if(fail)toast('部分图片无法解码，已跳过');
    renderList(); optPanel.hidden=!items.length;
    if(items.length)updateEst();
  }
  bindDrop($('#drop',root),input,addFiles);
  ['input','change'].forEach(ev=>{ perNum.addEventListener(ev,updateEst); transNum.addEventListener(ev,updateEst); });
  fpsSel.onchange=updateEst; sizeSel.onchange=updateEst; bgIn.oninput=updateEst;
  transSel.onchange=()=>{ transWrap.hidden=transSel.value!=='fade'; updateEst(); };
  resetBtn.onclick=()=>{
    if(busy)return; clearPreviewURLs(); items.length=0; renderList(); optPanel.hidden=true; outPanel.hidden=true; out.innerHTML=''; prog.hide();
  };
  runBtn.onclick=async()=>{
    if(!items.length||busy)return;
    const p=plan();
    if(p.n===1&&items[0].img.naturalWidth<2){ toast('图片无效'); return; }
    busy=true; token={cancelled:false}; runBtn.disabled=true; resetBtn.disabled=true;
    outPanel.hidden=false; out.innerHTML=''; prog.show('正在生成视频…'); prog.set(0); prog.onCancel(()=>{ token.cancelled=true; });
    try{
      const canvas=document.createElement('canvas'); canvas.width=p.W; canvas.height=p.H;
      const ctx=canvas.getContext('2d',{alpha:false});
      const images=items.map(it=>it.img);
      const layout=images.map(im=>fitRect(im.naturalWidth,im.naturalHeight,p.W,p.H));
      const opts={canvas,ctx,images,layout,W:p.W,H:p.H,fps:p.fps,perImg:p.per,trans:p.tr,total:p.total,frames:p.frames,bg:p.bg,token};
      let res=null, usedFallback=false;
      try{
        res=await encodeImagesMP4(images,opts,x=>prog.set(x));
      }catch(e){
        if(e&&e.message==='已取消')throw e;
        if(e&&e.message==='noup'){
          usedFallback=true;
          canvas.width=0;canvas.height=0;
          prog.text('当前浏览器不支持 MP4 编码，正在使用 WebM 实时录制…');
          const canvas2=document.createElement('canvas'); canvas2.width=p.W; canvas2.height=p.H;
          const opts2={...opts,canvas:canvas2,ctx:canvas2.getContext('2d',{alpha:false})};
          res=await encodeImagesFallback(images,opts2,x=>prog.set(x));
        }else throw e;
      }
      const name='images-'+p.n+'-'+Math.round(p.total*10)/10+'s.'+res.format;
      const url=makeThumbURL(res.blob);
      out.innerHTML=`<div class="result">
        <div class="vf-info au-chips">${chips([
          ['输出格式',res.format.toUpperCase()],
          ['输出尺寸',p.W+'×'+p.H],
          ['视频时长',fmtClock(p.total,2)],
          ['总帧数',String(p.frames)],
          ['文件大小',fmtSize(res.blob.size)]
        ])}</div>
        ${usedFallback?'<div class="hint" style="color:var(--warn)">当前浏览器不支持 H.264（WebCodecs）编码，已自动改用 WebM 实时录制，耗时约等于视频时长。</div>':''}
        <div class="vf-video"><video controls preload="metadata" playsinline src="${url}"></video></div>
        <div class="btn-row" style="margin-top:12px"><button class="btn primary" id="dl">下载视频</button></div>
      </div>`;
      $('#dl',out).onclick=()=>download(res.blob,name);
      prog.hide(); toast('视频生成完成');
    }catch(err){
      prog.hide();
      out.innerHTML=errNote((err&&err.message)||'生成失败');
      if(err&&err.message==='已取消')toast('已取消');
    }finally{
      busy=false; token=null; runBtn.disabled=false; resetBtn.disabled=false; updateEst();
    }
  };
  /* 离开工具时取消正在进行的编码任务 */
  L.onLeave(()=>{ if(token) token.cancelled=true; });
});
})();

/* 全部工具注册完成后启动 */
window.LT.boot();
