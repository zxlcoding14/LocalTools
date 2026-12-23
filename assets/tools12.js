/* LocalTools · 字幕转换 / 录音与录屏 / 音频降噪（纯浏览器本地运行，零上传）
 * 字幕：纯文本解析；录制：MediaRecorder；降噪：自写 STFT 频谱门限（无额外依赖）
 */
(function(){
'use strict';
const L=window.LT,A=window.LT_AUDIO;
const {$,$$,esc,fmtSize,toast,download,bindDrop,dropHTML,clearPreviewURLs,makeThumbURL}=L;

const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const pad2=n=>String(n).padStart(2,'0');
const baseName=n=>String(n).replace(/\.[^.]+$/,'')||'audio';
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
 * 引擎：STFT 频谱门限降噪（挂到 LT_AUDIO.denoise）
 * ========================================================= */
function fft(re,im,inv){
  const n=re.length;
  for(let i=1,j=0;i<n;i++){
    let bit=n>>1;
    for(;j&bit;bit>>=1)j^=bit;
    j^=bit;
    if(i<j){ let t=re[i];re[i]=re[j];re[j]=t; t=im[i];im[i]=im[j];im[j]=t; }
  }
  for(let len=2;len<=n;len<<=1){
    const ang=(inv?2:-2)*Math.PI/len, wr=Math.cos(ang), wi=Math.sin(ang), half=len>>1;
    for(let i=0;i<n;i+=len){
      let cr=1,ci=0;
      for(let k=0;k<half;k++){
        const ur=re[i+k], ui=im[i+k], xr=re[i+k+half], xi=im[i+k+half];
        const vr=xr*cr-xi*ci, vi=xr*ci+xi*cr;
        re[i+k]=ur+vr; im[i+k]=ui+vi;
        re[i+k+half]=ur-vr; im[i+k+half]=ui-vi;
        const ncr=cr*wr-ci*wi; ci=cr*wi+ci*wr; cr=ncr;
      }
    }
  }
  if(inv){ for(let i=0;i<n;i++){ re[i]/=n; im[i]/=n; } }
}
async function denoise(buffer,strength,onProgress){
  const s=clamp(+(strength===undefined?60:strength)/100,0,1);
  const sr=buffer.sampleRate;
  const N=sr>32000?2048:1024, hop=N>>2, half=N>>1;
  const win=new Float32Array(N);
  for(let i=0;i<N;i++)win[i]=0.5*(1-Math.cos(2*Math.PI*i/(N-1)));
  const alpha=0.7+2.3*s;
  const floor=0.35-0.32*s;
  const nCh=buffer.numberOfChannels, outChs=[];
  const yieldTick=()=>new Promise(r=>setTimeout(r,0));
  for(let c=0;c<nCh;c++){
    const src=buffer.getChannelData(c), len=src.length;
    const nFrames=Math.max(1,Math.ceil(len/hop));
    /* 1) 按帧能量挑选最低的 20% 帧作为噪声参考 */
    const energies=new Float32Array(nFrames);
    for(let f=0;f<nFrames;f++){
      const st=f*hop, end=Math.min(len,st+N); let e=0;
      for(let i=st;i<end;i++)e+=src[i]*src[i];
      energies[f]=e;
    }
    const order=Array.from({length:nFrames},(_,i)=>i).sort((a,b)=>energies[a]-energies[b]);
    const nRef=Math.max(2,Math.min(nFrames,Math.floor(nFrames*0.2)));
    const re=new Float32Array(N), im=new Float32Array(N), noise=new Float32Array(half+1);
    for(let r=0;r<nRef;r++){
      const st=order[r]*hop;
      re.fill(0); im.fill(0);
      for(let i=0;i<N;i++){ const j=st+i; re[i]=j<len?src[j]*win[i]:0; }
      fft(re,im,false);
      for(let k=0;k<=half;k++)noise[k]+=re[k]*re[k]+im[k]*im[k];
    }
    let np=0;
    for(let k=0;k<=half;k++){ noise[k]/=nRef; np+=noise[k]; }
    const eps=Math.max(1e-12,(np/(half+1))*1e-4);
    for(let k=0;k<=half;k++)noise[k]+=eps;
    /* 2) 逐帧计算增益并逆变换重叠相加 */
    const out=new Float32Array(len), norm=new Float32Array(len);
    const prevPow=new Float32Array(half+1), raw=new Float32Array(half+1), gains=new Float32Array(half+1);
    for(let f=0;f<nFrames;f++){
      const st=f*hop;
      re.fill(0); im.fill(0);
      for(let i=0;i<N;i++){ const j=st+i; re[i]=j<len?src[j]*win[i]:0; }
      fft(re,im,false);
      for(let k=0;k<=half;k++){
        const p=re[k]*re[k]+im[k]*im[k];
        const sp=f===0?p:prevPow[k]*0.55+p*0.45;
        prevPow[k]=sp;
        let g=1-(alpha*noise[k])/Math.max(sp,1e-12);
        g=g<floor?floor:g>1?1:g;
        raw[k]=g;
      }
      for(let k=0;k<=half;k++){
        const a=raw[k>0?k-1:k], b=raw[k], cc=raw[k<half?k+1:k];
        gains[k]=(a+2*b+cc)*0.25;
      }
      for(let k=0;k<=half;k++){
        const g=gains[k]; re[k]*=g; im[k]*=g;
        if(k>0&&k<half){ re[N-k]*=g; im[N-k]*=g; }
      }
      fft(re,im,true);
      const end=Math.min(N,len-st);
      for(let i=0;i<end;i++){ out[st+i]+=re[i]*win[i]; norm[st+i]+=win[i]*win[i]; }
      if(f>0&&f%32===0){ if(onProgress)onProgress((c+f/nFrames)/nCh); await yieldTick(); }
    }
    for(let i=0;i<len;i++){ if(norm[i]>1e-3)out[i]/=norm[i]; }
    outChs.push(out);
    if(onProgress)onProgress((c+1)/nCh);
  }
  return A.makeBuffer(outChs,sr);
}
A.denoise=denoise;

/* =========================================================
 * 工具 6：字幕转换（SRT ↔ VTT、时间偏移与缩放）
 * ========================================================= */
function parseCues(text){
  const lines=String(text).replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n').split('\n');
  const cues=[]; let i=0;
  const timeRe=/^\s*(?:(\d{1,3}):)?(\d{1,2}):(\d{2})[.,](\d{1,3})\s*-->\s*(?:(\d{1,3}):)?(\d{1,2}):(\d{2})[.,](\d{1,3})(.*)$/;
  const toMs=(h,mi,se,ms)=>(((+h||0)*60+ +mi)*60+ +se)*1000+ +String(ms).padEnd(3,'0').slice(0,3);
  while(i<lines.length){
    const line=lines[i];
    if(/^\s*$/.test(line)){ i++; continue; }
    if(/^WEBVTT/i.test(line)||/^NOTE(\s|$)/.test(line)||/^STYLE(\s|$)/.test(line)||/^REGION(\s|$)/.test(line)){
      i++; while(i<lines.length&&!/^\s*$/.test(lines[i]))i++;
      continue;
    }
    let m=timeRe.exec(line), consumed=0;
    if(!m&&/^\d+$/.test(line.trim())&&i+1<lines.length){ m=timeRe.exec(lines[i+1]); consumed=1; }
    if(!m){ i++; continue; }
    let start=toMs(m[1],m[2],m[3],m[4]), end=toMs(m[5],m[6],m[7],m[8]);
    i+=1+consumed;
    const textLines=[];
    while(i<lines.length&&!/^\s*$/.test(lines[i])){ textLines.push(lines[i]); i++; }
    if(end<start)end=start;
    cues.push({start,end,text:textLines.join('\n')});
  }
  return cues;
}
function fmtCueTime(ms,sep){
  ms=Math.max(0,Math.round(ms));
  const h=Math.floor(ms/3600000), m=Math.floor(ms/60000)%60, s=Math.floor(ms/1000)%60, r=ms%1000;
  return pad2(h)+':'+pad2(m)+':'+pad2(s)+sep+String(r).padStart(3,'0');
}
function buildSub(cues,format,offsetSec,scale){
  const list=cues.map(c=>{
    let s=c.start*scale+offsetSec*1000, e=c.end*scale+offsetSec*1000;
    s=Math.max(0,Math.round(s)); e=Math.max(0,Math.round(e));
    if(e<s)e=s;
    return {start:s,end:e,text:c.text};
  });
  if(format==='vtt')return 'WEBVTT\n\n'+list.map(c=>`${fmtCueTime(c.start,'.')} --> ${fmtCueTime(c.end,'.')}\n${c.text}`).join('\n\n')+'\n';
  return list.map((c,i)=>`${i+1}\n${fmtCueTime(c.start,',')} --> ${fmtCueTime(c.end,',')}\n${c.text}`).join('\n\n')+'\n';
}
L.register('subtitle-convert',root=>{
  root.innerHTML=`
    <div class="panel">
      <h2><span class="n">1</span>输入字幕</h2>
      ${dropHTML('拖入字幕文件，或点击选择','支持 .srt / .vtt / .txt，也可以直接粘贴到下方文本框', '.srt,.vtt,.txt')}
      <textarea id="src" class="sub-text" spellcheck="false" placeholder="在此粘贴 SRT 或 VTT 字幕内容…"></textarea>
      <div class="vf-info" id="srcInfo" hidden></div>
    </div>
    <div class="panel">
      <h2><span class="n">2</span>转换设置</h2>
      <div class="row">
        <div class="field-wrap">
          <label class="field">输出格式</label>
          <select id="fmt"><option value="srt" selected>SRT（SubRip）</option><option value="vtt">VTT（WebVTT）</option></select>
        </div>
        <div class="field-wrap">
          <label class="field">时间偏移（秒）</label>
          <input type="number" id="offset" step="0.1" value="0" placeholder="正数延后，负数提前">
        </div>
        <div class="field-wrap">
          <label class="field">时间缩放（倍率）</label>
          <input type="number" id="scale" min="0.1" step="0.05" value="1">
        </div>
      </div>
      <div class="hint">时间偏移用于整体校准字幕同步（正数延后、负数提前）；时间缩放会把所有时间点按倍率伸缩（如 1.04 相当于字幕放慢 4%）。</div>
      <div class="btn-row" style="margin-top:14px">
        <button class="btn primary" id="run">转换字幕</button>
        <button class="btn" id="reset">清空</button>
      </div>
    </div>
    <div class="panel" id="outPanel" hidden>
      <h2><span class="n">3</span>转换结果</h2>
      <div id="outInfo" class="vf-info" style="margin-top:0;margin-bottom:10px"></div>
      <textarea id="out" class="sub-text" spellcheck="false" readonly aria-label="result"></textarea>
      <div class="btn-row" style="margin-top:12px">
        <button class="btn primary" id="dl">下载字幕</button>
        <button class="btn" id="copy">复制</button>
      </div>
    </div>`;
  const input=$('#file',root),src=$('#src',root),srcInfo=$('#srcInfo',root),fmtSel=$('#fmt',root),offsetIn=$('#offset',root),scaleIn=$('#scale',root);
  const outPanel=$('#outPanel',root),outInfo=$('#outInfo',root),out=$('#out',root),runBtn=$('#run',root),resetBtn=$('#reset',root),dlBtn=$('#dl',root),copyBtn=$('#copy',root);
  let outText='',outExt='srt',base='subtitle';

  function detect(text){
    if(/^\s*WEBVTT/i.test(text))return 'vtt';
    if(/-->/.test(text))return 'srt';
    return '';
  }
  function updateSrcInfo(){
    const text=src.value, t=detect(text);
    if(!text.trim()){ srcInfo.hidden=true; srcInfo.innerHTML=''; return; }
    const cues=parseCues(text);
    srcInfo.hidden=false;
    srcInfo.innerHTML=(t?chip('识别格式',t.toUpperCase()):'')+chip('字幕条数',String(cues.length));
    if(outPanel.hidden&&t)fmtSel.value=t==='srt'?'vtt':'srt';
  }
  src.addEventListener('input',updateSrcInfo);
  bindDrop($('#drop',root),input,fs=>{
    const f=fs[0]; if(!f)return;
    clearPreviewURLs();
    const r=new FileReader();
    r.onload=()=>{
      src.value=String(r.result||'');
      base=baseName(f.name); outPanel.hidden=true; outText='';
      updateSrcInfo();
      if(detect(src.value)){ fmtSel.value=detect(src.value)==='srt'?'vtt':'srt'; toast('字幕已读取'); }
      else toast('未识别到有效的字幕时间轴');
    };
    r.onerror=()=>toast('文件读取失败');
    r.readAsText(f,'utf-8');
  });
  resetBtn.onclick=()=>{ src.value=''; out.value=''; outText=''; outPanel.hidden=true; srcInfo.hidden=true; srcInfo.innerHTML=''; base='subtitle'; };
  runBtn.onclick=()=>{
    const text=src.value;
    if(!text.trim()){ toast('请先输入或选择字幕文件'); return; }
    const cues=parseCues(text);
    if(!cues.length){ toast('未识别到有效的字幕时间轴'); return; }
    const scale=+scaleIn.value;
    if(!(scale>0)){ toast('时间缩放必须大于 0'); return; }
    const offset=+offsetIn.value||0;
    const fmt=fmtSel.value;
    outText=buildSub(cues,fmt,offset,scale); outExt=fmt;
    out.value=outText;
    const last=cues[cues.length-1];
    outInfo.innerHTML=chip('字幕条数',String(cues.length))+chip('输出格式',fmt.toUpperCase())+chip('末条结束',fmtCueTime(Math.max(0,last.end*scale+offset*1000),'.'));
    outPanel.hidden=false;
    toast('转换完成');
  };
  dlBtn.onclick=()=>{ if(!outText){toast('请先转换字幕');return;} download(new Blob([outText],{type:'text/plain;charset=utf-8'}),base+'.'+outExt); };
  copyBtn.onclick=async()=>{
    if(!outText){toast('请先转换字幕');return;}
    try{ await navigator.clipboard.writeText(outText); toast('已复制'); }
    catch(e){ out.select(); try{document.execCommand('copy');toast('已复制');}catch(e2){ toast('复制失败，请手动选择文本'); } }
  };
});

/* =========================================================
 * 工具 7：录音与录屏
 * ========================================================= */
L.register('media-recorder',root=>{
  root.innerHTML=`
    <div class="panel">
      <h2><span class="n">1</span>录制模式</h2>
      <div class="rec-modes" id="modes">
        <button type="button" class="rec-mode active" data-mode="mic">🎙️ <span>麦克风录音</span></button>
        <button type="button" class="rec-mode" data-mode="camera">📷 <span>摄像头录制</span></button>
        <button type="button" class="rec-mode" data-mode="screen">🖥️ <span>屏幕录制</span></button>
      </div>
      <div class="hint" id="modeHint"></div>
    </div>
    <div class="panel">
      <h2><span class="n">2</span>录制控制</h2>
      <div id="stage" class="rec-stage" hidden></div>
      <div class="rec-status">
        <span class="rec-dot" id="recDot" hidden></span>
        <span id="recState">未开始录制</span>
        <b id="recTime" data-no-i18n>00:00</b>
      </div>
      <div class="btn-row" style="margin-top:14px">
        <button class="btn primary" id="startBtn">开始录制</button>
        <button class="btn" id="pauseBtn" hidden>暂停</button>
        <button class="btn" id="stopBtn" hidden>停止</button>
        <button class="btn" id="resetBtn" hidden>清空</button>
      </div>
    </div>
    <div class="panel" id="outPanel" hidden>
      <h2><span class="n">3</span>录制结果</h2>
      <div id="out"></div>
    </div>`;
  const modesEl=$('#modes',root),modeHint=$('#modeHint',root),stage=$('#stage',root),dot=$('#recDot',root),stateEl=$('#recState',root),timeEl=$('#recTime',root);
  const startBtn=$('#startBtn',root),pauseBtn=$('#pauseBtn',root),stopBtn=$('#stopBtn',root),resetBtn=$('#resetBtn',root),outPanel=$('#outPanel',root),out=$('#out',root);
  const MODE_HINT={
    mic:'使用麦克风录制音频，导出 WebM（Opus）文件；首次使用需要授权麦克风权限。',
    camera:'使用摄像头和麦克风录制视频，导出 WebM（VP9/VP8 + Opus）；首次使用需要授权摄像头和麦克风权限。',
    screen:'录制屏幕画面，可同时录制系统声音（取决于浏览器与共享选项）；首次使用需要在弹窗中选择要共享的屏幕或窗口。'
  };
  let mode='mic',stream=null,recorder=null,chunks=[],recording=false,paused=false;
  let elapsed=0,segStart=0,timer=null,mime='',videoEl=null,lastDuration=0;
  const supported=!!window.MediaRecorder;

  function setState(txt){ stateEl.textContent=txt; }
  function setMode(next){
    if(recording)return;
    mode=next;
    $$('.rec-mode',modesEl).forEach(b=>b.classList.toggle('active',b.dataset.mode===next));
    modeHint.textContent=MODE_HINT[next];
  }
  modesEl.onclick=ev=>{ const b=ev.target.closest('.rec-mode'); if(b)setMode(b.dataset.mode); };
  function pickMime(m){
    if(!window.MediaRecorder)return '';
    const list=m==='mic'?['audio/webm;codecs=opus','audio/webm','audio/mp4','audio/ogg']:['video/webm;codecs=vp9,opus','video/webm;codecs=vp8,opus','video/webm','video/mp4'];
    for(const t of list){ try{ if(MediaRecorder.isTypeSupported(t))return t; }catch(e){} }
    return '';
  }
  function fmtTime(sec){
    const s=Math.floor(sec), h=Math.floor(s/3600), m=Math.floor(s/60)%60, r=s%60;
    return (h?pad2(h)+':':'')+pad2(m)+':'+pad2(r);
  }
  function tick(){
    const cur=elapsed+(recording&&!paused?Date.now()-segStart:0);
    timeEl.textContent=fmtTime(cur/1000);
  }
  function startTimer(){ clearInterval(timer); timer=setInterval(tick,200); tick(); }
  function stopTimer(){ clearInterval(timer); timer=null; }

  function friendlyErr(e){
    const n=e&&e.name;
    if(n==='NotAllowedError'||n==='PermissionDeniedError')return '未授予录制权限，请在浏览器地址栏允许麦克风 / 摄像头 / 屏幕共享';
    if(n==='NotFoundError'||n==='DevicesNotFoundError')return '未检测到可用的录制设备';
    if(n==='NotReadableError'||n==='TrackStartError')return '录制设备被占用或无法读取';
    if(n==='NotSupportedError')return '当前浏览器不支持该录制方式';
    if(n==='SecurityError')return '当前页面环境不允许录制';
    return (e&&e.message)||'无法开始录制';
  }
  function buildStream(){
    const md=navigator.mediaDevices;
    if(!md)return Promise.reject(new Error('当前浏览器不支持媒体录制（需要 HTTPS 或 localhost）'));
    if(mode==='mic')return md.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true},video:false});
    if(mode==='camera')return md.getUserMedia({audio:true,video:{width:{ideal:1280},height:{ideal:720},facingMode:'user'}});
    if(!md.getDisplayMedia)return Promise.reject(new Error('当前浏览器不支持屏幕录制'));
    return md.getDisplayMedia({video:true,audio:true});
  }
  function cleanupStream(){
    if(stream){ try{stream.getTracks().forEach(t=>t.stop());}catch(e){} stream=null; }
    if(videoEl){ try{ videoEl.pause(); videoEl.srcObject=null; }catch(e){} videoEl=null; }
    stage.innerHTML=''; stage.hidden=true;
  }
  function setLevelUI(){
    startBtn.disabled=recording;
    startBtn.hidden=recording;
    pauseBtn.hidden=!recording;
    stopBtn.hidden=!recording;
    resetBtn.hidden=recording;
    dot.hidden=!recording||paused;
  }
  function resetAll(keepResult){
    if(recording)return;
    stopTimer(); cleanupStream();
    recording=false; paused=false; elapsed=0; chunks=[]; recorder=null;
    timeEl.textContent='00:00'; dot.hidden=true; setState('未开始录制');
    pauseBtn.textContent='暂停'; pauseBtn.hidden=true; stopBtn.hidden=true; startBtn.hidden=false; startBtn.disabled=false; resetBtn.hidden=false;
    if(!keepResult){ clearPreviewURLs(); outPanel.hidden=true; out.innerHTML=''; }
  }
  function renderResult(blob,dur){
    let type=(blob.type||mime||'').split(';')[0]||'audio/webm';
    const ext=/mp4/.test(type)?'mp4':/ogg/.test(type)?'ogg':'webm';
    const isVideo=mode!=='mic';
    const url=makeThumbURL(blob);
    const d=new Date();
    const stamp=d.getFullYear()+pad2(d.getMonth()+1)+pad2(d.getDate())+'-'+pad2(d.getHours())+pad2(d.getMinutes())+pad2(d.getSeconds());
    const name=(isVideo?'screen-recording-':'recording-')+stamp+'.'+ext;
    out.innerHTML=`<div class="result">
      <div class="vf-info au-chips">${chips([
        ['录制类型',isVideo?'视频':'音频',false],
        ['格式',ext.toUpperCase()],
        ['时长',fmtTime((dur||lastDuration)/1000)],
        ['文件大小',fmtSize(blob.size)]
      ])}</div>
      <div class="${isVideo?'vf-video':'au-player'}" style="margin-top:12px">${isVideo
        ?`<video controls preload="metadata" src="${url}"></video>`
        :`<audio controls preload="metadata" src="${url}"></audio>`}</div>
      <div class="btn-row" style="margin-top:12px">
        <button class="btn primary" id="dl">下载录制文件</button>
      </div>
      <div class="hint">文件由浏览器本地编码生成，不会上传到服务器；如录制较长，建议下载后尽快保存。</div>
    </div>`;
    $('#dl',out).onclick=()=>download(blob,name);
    outPanel.hidden=false;
  }

  startBtn.onclick=async()=>{
    if(recording)return;
    if(!supported){ toast('当前浏览器不支持媒体录制'); return; }
    clearPreviewURLs(); outPanel.hidden=true; out.innerHTML='';
    setState('正在请求权限…'); startBtn.disabled=true;
    try{
      stream=await buildStream();
      mime=pickMime(mode);
      if(!mime)throw new Error('当前浏览器不支持所选录制格式');
      chunks=[]; elapsed=0; paused=false;
      recorder=new MediaRecorder(stream,{mimeType:mime,...(mode!=='mic'?{videoBitsPerSecond:4000000}:{}),audioBitsPerSecond:128000});
      recorder.ondataavailable=ev=>{ if(ev.data&&ev.data.size)chunks.push(ev.data); };
      recorder.onerror=ev=>{ toast('录制出错：'+((ev.error&&ev.error.message)||'未知错误')); };
      recorder.onstop=()=>{
        const dur=elapsed+(paused?0:Date.now()-segStart);
        lastDuration=dur;
        stopTimer(); cleanupStream(); recording=false; paused=false; setLevelUI();
        setState('录制完成');
        const blob=new Blob(chunks,{type:(mime.split(';')[0]||'audio/webm')});
        chunks=[];
        if(!blob.size){ toast('录制结果为空'); return; }
        renderResult(blob,dur);
      };
      /* 预览 */
      stage.hidden=false; stage.innerHTML='';
      if(mode==='mic'){
        stage.innerHTML=`<div class="rec-audio-stage">🎙️ <span>麦克风已连接，正在录制音频</span></div>`;
      }else{
        videoEl=document.createElement('video');
        videoEl.autoplay=true; videoEl.muted=true; videoEl.playsInline=true; videoEl.setAttribute('playsinline','');
        videoEl.srcObject=stream; stage.appendChild(videoEl);
      }
      stream.getTracks().forEach(t=>{ t.onended=()=>{ if(recording&&!paused){ try{recorder.stop();}catch(e){} } }; });
      segStart=Date.now(); recording=true; paused=false;
      recorder.start(250); startTimer(); setLevelUI(); setState('正在录制');
    }catch(e){
      cleanupStream(); stopTimer(); recording=false; setLevelUI(); setState('未开始录制');
      outPanel.hidden=false; out.innerHTML=errNote(friendlyErr(e));
      toast(friendlyErr(e));
    }
  };
  pauseBtn.onclick=()=>{
    if(!recorder||!recording)return;
    if(!paused){ elapsed+=Date.now()-segStart; paused=true; try{recorder.pause();}catch(e){} pauseBtn.textContent='继续'; setState('已暂停'); dot.hidden=true; }
    else{ segStart=Date.now(); paused=false; try{recorder.resume();}catch(e){} pauseBtn.textContent='暂停'; setState('正在录制'); dot.hidden=false; }
    tick();
  };
  stopBtn.onclick=()=>{ if(!recorder||!recording)return; try{recorder.stop();}catch(e){} };
  resetBtn.onclick=()=>resetAll(false);

  const onHash=()=>{
    if(!root.isConnected){
      window.removeEventListener('hashchange',onHash);
      try{ if(recorder&&recording)recorder.stop(); }catch(e){}
      stopTimer(); cleanupStream();
    }
  };
  window.addEventListener('hashchange',onHash);

  setMode('mic'); setLevelUI(); resetBtn.hidden=true;
  if(!supported){ modeHint.innerHTML='当前浏览器不支持媒体录制，无法使用该工具。'; startBtn.disabled=true; }
});

/* =========================================================
 * 工具 8：音频降噪（STFT 频谱门限，实验性）
 * ========================================================= */
L.register('audio-denoise',root=>{
  root.innerHTML=`
    <div class="panel">
      <h2><span class="n">1</span>选择音频</h2>
      ${dropHTML('拖入音频，或点击选择','支持 MP3 / WAV / FLAC / OGG / M4A / AAC，本地抑制背景噪声（建议用于语音或环境录音）','audio/*,.mp3,.wav,.flac,.ogg,.oga,.opus,.m4a,.aac')}
      <div id="info" class="vf-info" hidden></div>
    </div>
    <div class="panel" id="optPanel" hidden>
      <h2><span class="n">2</span>降噪设置</h2>
      <div class="row">
        <div class="field-wrap">
          <label class="field">降噪强度</label>
          <div class="au-inline"><input type="range" id="strengthRange" min="0" max="100" step="5" value="60"><input type="number" id="strengthNum" min="0" max="100" step="5" value="60"></div>
        </div>
        <div class="field-wrap">
          <label class="field">输出格式</label>
          <select id="fmt"><option value="wav" selected>WAV（16-bit PCM）</option><option value="mp3">MP3</option></select>
        </div>
        <div class="field-wrap" id="brWrap" hidden>
          <label class="field">MP3 码率</label>
          <select id="bitrate"><option value="320">320 kbps</option><option value="256">256 kbps</option><option value="192">192 kbps</option><option value="160">160 kbps</option><option value="128" selected>128 kbps</option><option value="96">96 kbps</option><option value="64">64 kbps</option></select>
        </div>
      </div>
      <div class="hint">采用频谱门限降噪：自动估计背景噪声谱并压制噪声频段。强度越高降噪越明显，但过高可能让语音发闷或产生轻微「水声」；不会上传音频，全部在本地计算。</div>
      <div class="vf-bar" id="bar" hidden><i id="barFill"></i></div>
      <div class="hint" id="progText" hidden></div>
      <div class="btn-row" style="margin-top:14px">
        <button class="btn primary" id="run">开始降噪</button>
        <button class="btn" id="reset">清空</button>
      </div>
    </div>
    <div class="panel" id="outPanel" hidden>
      <h2><span class="n">3</span>降噪结果</h2>
      <div id="out"></div>
    </div>`;
  const info=$('#info',root),optPanel=$('#optPanel',root),outPanel=$('#outPanel',root),out=$('#out',root);
  const strengthRange=$('#strengthRange',root),strengthNum=$('#strengthNum',root),fmtSel=$('#fmt',root),brWrap=$('#brWrap',root),brSel=$('#bitrate',root);
  const bar=$('#bar',root),barFill=$('#barFill',root),progText=$('#progText',root),runBtn=$('#run',root),resetBtn=$('#reset',root);
  const RE=/\.(mp3|wav|flac|ogg|oga|opus|m4a|aac)$/i;
  let st=null,busy=false;

  strengthRange.oninput=()=>{ strengthNum.value=strengthRange.value; };
  strengthNum.oninput=()=>{ strengthRange.value=String(clamp(+strengthNum.value||0,0,100)); };
  fmtSel.onchange=()=>{ brWrap.hidden=fmtSel.value!=='mp3'; };

  async function load(f){
    if(busy){toast('正在处理，请稍候');return;}
    clearPreviewURLs(); st=null; info.hidden=true; info.innerHTML=''; optPanel.hidden=true; outPanel.hidden=false; out.innerHTML='<div class="empty"><span>正在解码音频…</span></div>';
    try{
      const buffer=await A.decodeFile(f);
      const url=makeThumbURL(f);
      st={file:f,url,buffer,duration:buffer.duration,sampleRate:buffer.sampleRate,channels:buffer.numberOfChannels,size:f.size};
      info.innerHTML=chips([['格式',(f.name.match(/\.([a-z0-9]+)$/i)||[,''])[1].toUpperCase()],['时长',fmtClock(buffer.duration,2)],['采样率',fmtHz(buffer.sampleRate)],['声道',chText(buffer.numberOfChannels),false],['文件大小',fmtSize(f.size)]]);
      info.hidden=false; outPanel.hidden=true; out.innerHTML=''; optPanel.hidden=false;
    }catch(e){ outPanel.hidden=false; out.innerHTML=errNote(e&&e.code==='decode'?'音频解码失败，可能格式不受支持或文件损坏':(e.message||'音频解码失败')); toast('音频解码失败'); }
  }
  bindDrop($('#drop',root),$('#file',root),fs=>{
    const f=fs.find(x=>RE.test(x.name)||/^audio\//.test(x.type||''));
    if(!f){toast('请选择 MP3 / WAV / FLAC / OGG / M4A 音频');return;}
    load(f);
  });
  resetBtn.onclick=()=>{ if(busy)return; clearPreviewURLs(); st=null; info.hidden=true; info.innerHTML=''; optPanel.hidden=true; outPanel.hidden=true; out.innerHTML=''; bar.hidden=true; progText.hidden=true; };
  runBtn.onclick=async()=>{
    if(!st||busy)return;
    const strength=clamp(+strengthNum.value||0,0,100), fmt=fmtSel.value, bitrate=+brSel.value;
    busy=true; runBtn.disabled=true; resetBtn.disabled=true;
    bar.hidden=false; progText.hidden=false; barFill.style.width='0%'; progText.innerHTML='<span>正在降噪…</span>';
    outPanel.hidden=false; out.innerHTML='';
    try{
      const processed=await A.denoise(st.buffer,strength,(p)=>{ barFill.style.width=Math.round(clamp(p,0,1)*100)+'%'; });
      progText.innerHTML='<span>正在编码输出…</span>';
      const blob=await A.encodeAudio(processed,{format:fmt,bitrate});
      const ext=fmt==='wav'?'wav':'mp3';
      const name=baseName(st.file.name)+'-denoised.'+ext;
      const outUrl2=makeThumbURL(blob);
      out.innerHTML=`<div class="result">
        <div class="vf-info au-chips">${chips([
          ['降噪强度',strength+'%'],
          ['输出格式',ext.toUpperCase()],
          ['输出大小',fmtSize(blob.size)],
          ['时长',fmtClock(processed.duration,2)],
          ['采样率',fmtHz(processed.sampleRate)],
          ['声道',chText(processed.numberOfChannels),false]
        ])}</div>
        <div class="au-compare">
          <div class="au-cmp"><div class="au-cmp-h"><span>原始音频</span><b data-no-i18n>${fmtSize(st.size)}</b></div><audio controls preload="metadata" src="${st.url}"></audio></div>
          <div class="au-cmp"><div class="au-cmp-h"><span>降噪后</span><b data-no-i18n>${fmtSize(blob.size)}</b></div><audio controls preload="metadata" src="${outUrl2}"></audio></div>
        </div>
        <div class="btn-row" style="margin-top:12px">
          <button class="btn primary" id="dl">下载降噪后的音频</button>
        </div>
      </div>`;
      $('#dl',out).onclick=()=>download(blob,name);
      progText.hidden=true; bar.hidden=true;
      toast('降噪完成');
    }catch(e){
      out.innerHTML=errNote((e&&e.message)||'降噪失败');
      progText.hidden=true; bar.hidden=true;
    }finally{ busy=false; runBtn.disabled=false; resetBtn.disabled=false; }
  };
});
})();
