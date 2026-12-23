/* LocalTools · 音频工具箱（纯浏览器本地运行，零上传）
 * 引擎：Web Audio 解码 + 自写 WAV 编码 + lamejs（按需加载 vendor/lame.min.js）MP3 编码
 * 工具：音频格式转换、音频裁剪拼接、音频压缩、音量调整、音频元数据清除
 */
(function(){
'use strict';
const L=window.LT;
const {$,$$,esc,fmtSize,toast,download,bindDrop,dropHTML,clearPreviewURLs,makeThumbURL}=L;

const AUDIO_RE=/\.(mp3|wav|flac|ogg|oga|opus|m4a|aac)$/i;
const AUDIO_ACCEPT='audio/*,.mp3,.wav,.flac,.ogg,.oga,.opus,.m4a,.aac';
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
function extOf(name){ return (String(name).match(/\.([a-z0-9]+)$/i)||[,''])[1].toUpperCase(); }
function errMsg(e){
  if(!e)return '处理失败';
  if(e.code==='decode')return '音频解码失败，可能格式不受支持或文件损坏';
  return e.message||String(e);
}

/* =========================================================
 * 音频引擎（暴露到 window.LT_AUDIO，供 tools12 / tools13 复用）
 * ========================================================= */
let mp3Ready=null;
function loadMp3(){
  if(typeof window.lamejs!=='undefined')return Promise.resolve();
  if(!mp3Ready)mp3Ready=L.loadVendor('vendor/lame.min.js',()=>typeof window.lamejs!=='undefined');
  return mp3Ready;
}
function newAC(){ const AC=window.AudioContext||window.webkitAudioContext; if(!AC)throw new Error('当前浏览器不支持音频处理'); return new AC(); }
/* 尽量按文件原始采样率解码：decodeAudioData 会重采样到上下文采样率，若直接使用硬件默认上下文（多为 48 kHz）会把 44.1 kHz 等素材改写 */
function detectSampleRate(ab){
  try{
    const u=new Uint8Array(ab,0,Math.min(ab.byteLength,1<<20));
    const tag=(o,s)=>{ if(o+s.length>u.length)return false; for(let i=0;i<s.length;i++)if(u[o+i]!==s.charCodeAt(i))return false; return true; };
    const u32le=o=>(u[o]|(u[o+1]<<8)|(u[o+2]<<16)|(u[o+3]<<24))>>>0;
    const u32be=o=>((u[o]<<24)|(u[o+1]<<16)|(u[o+2]<<8)|u[o+3])>>>0;
    const u16be=o=>(u[o]<<8)|u[o+1];
    const ok=sr=>sr>=8000&&sr<=192000?sr:0;
    /* WAV */
    if(tag(0,'RIFF')&&tag(8,'WAVE')){
      let o=12;
      while(o+8<=u.length){
        const id=String.fromCharCode(u[o],u[o+1],u[o+2],u[o+3]), sz=u32le(o+4);
        if(id==='fmt '&&o+12<=u.length)return ok(u32le(o+12));
        if(!sz)break;
        o+=8+sz+(sz&1);
      }
      return 0;
    }
    /* FLAC：STREAMINFO 内 20-bit 采样率 */
    if(tag(0,'fLaC')&&u.length>21){ const sr=(u[18]<<12)|(u[19]<<4)|(u[20]>>4); return ok(sr); }
    /* OGG：Vorbis 标识头；Opus 固定 48 kHz */
    if(tag(0,'OggS')){
      for(let i=0;i<u.length-30;i++){
        if(u[i]===1&&tag(i+1,'vorbis'))return ok(u32le(i+12));
        if(tag(i,'OpusHead'))return 48000;
      }
      return 0;
    }
    /* MP4 / M4A：mp4a 采样描述（16.16 定点） */
    if(tag(4,'ftyp')){
      for(let i=0;i<u.length-36;i++){
        if(u[i]===0x6D&&u[i+1]===0x70&&u[i+2]===0x34&&u[i+3]===0x61){ const sr=u32be(i+28)>>>16; if(ok(sr))return sr; }
      }
      return 0;
    }
    /* ADTS AAC */
    if(u.length>7&&u[0]===0xFF&&(u[1]&0xF6)===0xF0){
      const tbl=[96000,88200,64000,48000,44100,32000,24000,22050,16000,12000,11025,8000,7350];
      return ok(tbl[(u[2]>>2)&0x0F]||0);
    }
    /* MP3：跳过 ID3v2 后读取首个帧头 */
    let o=0;
    if(tag(0,'ID3')&&u.length>10)o=10+((u[6]&0x7F)<<21)+((u[7]&0x7F)<<14)+((u[8]&0x7F)<<7)+(u[9]&0x7F);
    for(let i=o;i<Math.min(u.length-4,o+65536);i++){
      if(u[i]===0xFF&&(u[i+1]&0xE0)===0xE0){
        const ver=(u[i+1]>>3)&3, si=(u[i+2]>>2)&3;
        const tbl=ver===3?[44100,48000,32000]:ver===2?[22050,24000,16000]:ver===0?[11025,12000,8000]:null;
        if(tbl&&si!==3)return ok(tbl[si]);
      }
    }
  }catch(e){}
  return 0;
}
async function decodeArrayBuffer(ab){
  const OAC=window.OfflineAudioContext||window.webkitOfflineAudioContext;
  const sr=detectSampleRate(ab);
  let ctx=null;
  if(sr&&OAC){ try{ ctx=new OAC(1,1,sr); }catch(e){ ctx=null; } }
  if(!ctx)ctx=newAC();
  try{
    return await ctx.decodeAudioData(ab);
  }catch(e){
    const err=new Error('音频解码失败，可能格式不受支持或文件损坏'); err.code='decode'; throw err;
  }finally{ try{ctx.close&&ctx.close();}catch(e){} }
}
async function decodeFile(file){ return decodeArrayBuffer(await file.arrayBuffer()); }

function makeBuffer(chs,sr){
  const len=Math.max(1,chs[0].length);
  const put=(b)=>{ chs.forEach((d,i)=>{ const src=d.length===len?d:d.subarray(0,len); try{b.copyToChannel(src,i);}catch(e){ try{b.getChannelData(i).set(src);}catch(_){} } }); return b; };
  try{ return put(new AudioBuffer({length:len,numberOfChannels:chs.length,sampleRate:sr})); }catch(e){}
  const OAC=window.OfflineAudioContext||window.webkitOfflineAudioContext;
  const ctx=new OAC(chs.length,len,sr);
  return put(ctx.createBuffer(chs.length,len,sr));
}
function toChannels(buffer,mono){
  const n=buffer.length, list=[];
  for(let c=0;c<buffer.numberOfChannels;c++)list.push(buffer.getChannelData(c));
  if(mono&&list.length>1){
    const m=new Float32Array(n),inv=1/list.length;
    for(const d of list)for(let i=0;i<n;i++)m[i]+=d[i]*inv;
    return [m];
  }
  return list;
}
async function resampleBuffer(buffer,rate,mono){
  const ch=mono?1:Math.min(2,buffer.numberOfChannels);
  const len=Math.max(1,Math.round(buffer.duration*rate));
  const OAC=window.OfflineAudioContext||window.webkitOfflineAudioContext;
  const ctx=new OAC(ch,len,rate);
  const src=ctx.createBufferSource(); src.buffer=buffer; src.connect(ctx.destination); src.start(0);
  return await ctx.startRendering();
}
const WAV_RATES=[8000,11025,12000,16000,22050,24000,32000,44100,48000];

function encodeWav(buffer,opts){
  const mono=!!(opts&&opts.mono);
  const chs=toChannels(buffer,mono), nc=chs.length, sr=buffer.sampleRate, n=chs[0].length;
  const dataSize=n*nc*2, ab=new ArrayBuffer(44+dataSize), dv=new DataView(ab);
  const wr=(off,s)=>{ for(let i=0;i<s.length;i++)dv.setUint8(off+i,s.charCodeAt(i)); };
  wr(0,'RIFF'); dv.setUint32(4,36+dataSize,true); wr(8,'WAVE'); wr(12,'fmt ');
  dv.setUint32(16,16,true); dv.setUint16(20,1,true); dv.setUint16(22,nc,true); dv.setUint32(24,sr,true);
  dv.setUint32(28,sr*nc*2,true); dv.setUint16(32,nc*2,true); dv.setUint16(34,16,true);
  wr(36,'data'); dv.setUint32(40,dataSize,true);
  const out=new Int16Array(ab,44,n*nc);
  for(let c=0;c<nc;c++){
    const d=chs[c];
    for(let i=0;i<n;i++){ let s=d[i]; s=s<-1?-1:s>1?1:s; out[i*nc+c]=s<0?Math.round(s*32768):Math.round(s*32767); }
  }
  return new Blob([ab],{type:'audio/wav'});
}
async function encodeMp3(buffer,opts){
  await loadMp3();
  const bitrate=Math.round(clamp(+(opts&&opts.bitrate)||128,8,320));
  const mono=!!(opts&&opts.mono);
  let b=buffer;
  const want=(opts&&opts.sampleRate&&WAV_RATES.includes(opts.sampleRate))?opts.sampleRate:(WAV_RATES.includes(b.sampleRate)?b.sampleRate:(b.sampleRate>44100?48000:44100));
  if(want!==b.sampleRate||(mono&&b.numberOfChannels>1)) b=await resampleBuffer(b,want,mono);
  const chs=toChannels(b,false), nch=Math.min(2,chs.length), l=chs[0], r=nch>1?chs[1]:null;
  const enc=new window.lamejs.Mp3Encoder(nch,b.sampleRate,bitrate);
  const n=b.length, block=1152, chunks=[];
  const l16=new Int16Array(block), r16=nch>1?new Int16Array(block):null;
  for(let i=0;i<n;i+=block){
    const m=Math.min(block,n-i);
    for(let j=0;j<m;j++){ let s=l[i+j]; s=s<-1?-1:s>1?1:s; l16[j]=s<0?Math.round(s*32768):Math.round(s*32767); }
    let out;
    if(nch>1){
      for(let j=0;j<m;j++){ let s=r[i+j]; s=s<-1?-1:s>1?1:s; r16[j]=s<0?Math.round(s*32768):Math.round(s*32767); }
      out=enc.encodeBuffer(l16.subarray(0,m),r16.subarray(0,m));
    }else out=enc.encodeBuffer(l16.subarray(0,m));
    if(out.length)chunks.push(out);
  }
  const tail=enc.flush(); if(tail.length)chunks.push(tail);
  return new Blob(chunks,{type:'audio/mpeg'});
}
async function encodeAudio(buffer,opts){
  opts=opts||{};
  const fmt=opts.format==='wav'?'wav':'mp3';
  const sr=opts.sampleRate&&WAV_RATES.includes(+opts.sampleRate)?+opts.sampleRate:0;
  const mono=!!opts.mono;
  let b=buffer;
  if((sr&&sr!==b.sampleRate)||(mono&&b.numberOfChannels>1)) b=await resampleBuffer(b,sr||b.sampleRate,mono);
  if(fmt==='wav')return encodeWav(b,{mono});
  return encodeMp3(b,{bitrate:opts.bitrate,mono});
}

function sliceBuffer(buffer,startSec,endSec){
  const sr=buffer.sampleRate,n=buffer.length;
  let s=Math.max(0,Math.floor(startSec*sr)), e=Math.min(n,Math.ceil(endSec*sr));
  if(e<=s)throw new Error('裁剪范围为空');
  const len=e-s, chs=[];
  for(let c=0;c<buffer.numberOfChannels;c++)chs.push(buffer.getChannelData(c).slice(s,e));
  return makeBuffer(chs,sr);
}
async function concatBuffers(list){
  if(!list.length)throw new Error('没有可合并的音频');
  const sr=list[0].sampleRate;
  const bufs=[];
  for(const b of list)bufs.push(b.sampleRate===sr?b:await resampleBuffer(b,sr,false));
  const nc=Math.max(...bufs.map(b=>b.numberOfChannels)), n=bufs.reduce((a,b)=>a+b.length,0);
  const chs=[];for(let c=0;c<nc;c++)chs.push(new Float32Array(n));
  let off=0;
  for(const b of bufs){
    for(let c=0;c<nc;c++){
      const d=b.getChannelData(Math.min(c,b.numberOfChannels-1));
      chs[c].set(d,off);
    }
    off+=b.length;
  }
  return makeBuffer(chs,sr);
}
function applyGainFade(buffer,opts){
  opts=opts||{};
  const g=Math.pow(10,(opts.gainDb||0)/20);
  const n=buffer.length, sr=buffer.sampleRate;
  const fi=Math.min(n,Math.max(0,Math.round((opts.fadeIn||0)*sr)));
  const fo=Math.min(n,Math.max(0,Math.round((opts.fadeOut||0)*sr)));
  const chs=[];
  for(let c=0;c<buffer.numberOfChannels;c++){
    const src=buffer.getChannelData(c), dst=new Float32Array(n);
    for(let i=0;i<n;i++){
      let f=g;
      if(fi>0&&i<fi)f*=i/fi;
      if(fo>0&&i>=n-fo)f*=(n-1-i)/fo;
      dst[i]=src[i]*f;
    }
    chs.push(dst);
  }
  return makeBuffer(chs,sr);
}
function peakOf(buffer){
  let peak=0;
  for(let c=0;c<buffer.numberOfChannels;c++){ const d=buffer.getChannelData(c); for(let i=0;i<d.length;i++){ const a=Math.abs(d[i]); if(a>peak)peak=a; } }
  return peak;
}
function normalizePeak(buffer,targetDb){
  const peak=peakOf(buffer), target=Math.pow(10,(targetDb===undefined?-1:targetDb)/20);
  const gain=peak>1e-6?target/peak:1;
  return {buffer:applyGainFade(buffer,{gainDb:20*Math.log10(gain)}),peakDb:peak>1e-6?20*Math.log10(peak):-Infinity,gainDb:peak>1e-6?20*Math.log10(gain):0};
}
function reverseBuffer(buffer){
  const n=buffer.length, chs=[];
  for(let c=0;c<buffer.numberOfChannels;c++){ const src=buffer.getChannelData(c), dst=new Float32Array(n); for(let i=0;i<n;i++)dst[i]=src[n-1-i]; chs.push(dst); }
  return makeBuffer(chs,buffer.sampleRate);
}
function changeSpeed(buffer,factor){
  const f=clamp(+factor||1,0.25,4);
  if(Math.abs(f-1)<1e-6)return buffer;
  const n=Math.round(buffer.length/f), chs=[];
  for(let c=0;c<buffer.numberOfChannels;c++){
    const src=buffer.getChannelData(c), dst=new Float32Array(n), sn=src.length;
    for(let i=0;i<n;i++){
      const p=i*f, i0=Math.floor(p), fr=p-i0;
      const a=src[i0<sn?i0:sn-1], b=src[i0+1<sn?i0+1:sn-1];
      dst[i]=a+(b-a)*fr;
    }
    chs.push(dst);
  }
  return makeBuffer(chs,buffer.sampleRate);
}
function peakData(buffer,buckets){
  const n=buffer.length, out=new Float32Array(buckets), chs=[];
  for(let c=0;c<buffer.numberOfChannels;c++)chs.push(buffer.getChannelData(c));
  const step=n/buckets;
  for(let i=0;i<buckets;i++){
    const s=Math.floor(i*step), e=Math.min(n,Math.max(s+1,Math.floor((i+1)*step)));
    let m=0;
    for(const d of chs)for(let j=s;j<e;j++){ const a=Math.abs(d[j]); if(a>m)m=a; }
    out[i]=m;
  }
  return out;
}

/* ---------- 音频元数据无损清除（MP3 / WAV / FLAC） ---------- */
function u32le(b,o){ return (b[o]|(b[o+1]<<8)|(b[o+2]<<16)|(b[o+3]<<24))>>>0; }
function stripAudioTags(bytes,ext){
  const asc=(s,e)=>String.fromCharCode.apply(null,bytes.subarray(s,e));
  const low=String(ext||'').toLowerCase().replace(/^\./,'');
  if(low==='mp3'||(!low&&(asc(0,3)==='ID3'||(bytes[0]===0xFF&&(bytes[1]&0xE0)===0xE0)))){
    let s=0;
    while(asc(s,s+3)==='ID3'&&s+10<=bytes.length){
      const flags=bytes[s+5];
      const size=((bytes[s+6]&0x7f)<<21)|((bytes[s+7]&0x7f)<<14)|((bytes[s+8]&0x7f)<<7)|(bytes[s+9]&0x7f);
      const total=10+size+((flags&0x10)?10:0);
      if(size<=0||s+total>bytes.length)break;
      s+=total;
    }
    let e=bytes.length, changed=true;
    while(changed){
      changed=false;
      if(e>=128&&asc(e-128,e-125)==='TAG'){ e-=128; changed=true; continue; }
      if(e>=227&&asc(e-227,e-223)==='TAG+'){ e-=227; changed=true; continue; }
      if(e>=32&&asc(e-32,e-24)==='APETAGEX'){
        const size=u32le(bytes,e-20), flags=u32le(bytes,e-12);
        const total=size+((flags&0x80000000)?32:0);
        if(size>0&&e-total>=s){ e-=total; changed=true; continue; }
      }
      if(e>=15&&asc(e-9,e)==='LYRICS200'){
        const sz=parseInt(asc(e-15,e-9),10);
        if(sz>0&&e-15-sz-11>=s){ e-=15+sz+11; changed=true; continue; }
      }
    }
    if(s===0&&e===bytes.length)return {bytes,changed:false,format:'MP3'};
    if(e<=s+1||!(bytes[s]===0xFF||bytes[s+1]===0xFF))return {bytes,changed:false,format:'MP3'};
    return {bytes:bytes.slice(s,e),changed:true,format:'MP3'};
  }
  if(asc(0,4)==='RIFF'&&asc(8,12)==='WAVE'){
    const keep=new Set(['fmt ','data','fact']);
    const parts=[]; let o=12, changed=false, dataLen=0;
    while(o+8<=bytes.length){
      const id=asc(o,o+4), sz=u32le(bytes,o+4), d=o+8, end=Math.min(bytes.length,d+sz);
      if(keep.has(id)&&end-d===sz){ parts.push([id,bytes.subarray(d,end)]); if(id==='data')dataLen=end-d; }
      else changed=true;
      o=d+sz+(sz&1);
    }
    if(!parts.some(p=>p[0]==='fmt ')||!dataLen)throw new Error('WAV 结构异常，无法安全清除');
    if(!changed)return {bytes,changed:false,format:'WAV'};
    let body=4;
    for(const [id,d] of parts)body+=8+d.length+(d.length&1);
    const out=new Uint8Array(8+body), dv=new DataView(out.buffer);
    const wr=(off,str)=>{ for(let i=0;i<str.length;i++)out[off+i]=str.charCodeAt(i); };
    wr(0,'RIFF'); dv.setUint32(4,body,true); wr(8,'WAVE');
    let p=12; const pad=[0,0,0,0];
    for(const [id,d] of parts){
      wr(p,id); dv.setUint32(p+4,d.length,true); out.set(d,p+8); p+=8+d.length;
      const padLen=(d.length&1); if(padLen){ out.set(pad.subarray(0,padLen),p); p+=padLen; }
    }
    return {bytes:out,changed:true,format:'WAV'};
  }
  if(asc(0,4)==='fLaC'){
    const keep=new Set([0,3,5,6]);
    const blocks=[]; let o=4, audioStart=bytes.length, changed=false;
    while(o+4<=bytes.length){
      const hdr=bytes[o], type=hdr&0x7f, last=(hdr&0x80)!==0;
      const len=(bytes[o+1]<<16)|(bytes[o+2]<<8)|bytes[o+3], d=o+4, end=d+len;
      if(end>bytes.length)break;
      if(keep.has(type)&&(type!==0||blocks.length===0))blocks.push({type,data:bytes.subarray(d,end)});
      else changed=true;
      o=end;
      if(last){ audioStart=o; break; }
    }
    if(!blocks.length||blocks[0].type!==0)throw new Error('FLAC 结构异常，无法安全清除');
    if(!changed)return {bytes,changed:false,format:'FLAC'};
    let size=4, audioLen=bytes.length-audioStart;
    for(const b of blocks)size+=4+b.data.length;
    const out=new Uint8Array(size+audioLen); out[0]=0x66;out[1]=0x4C;out[2]=0x61;out[3]=0x43;
    let p=4;
    blocks.forEach((b,i)=>{
      const hdr=b.type|(i===blocks.length-1?0x80:0);
      out[p]=hdr; out[p+1]=(b.data.length>>16)&255; out[p+2]=(b.data.length>>8)&255; out[p+3]=b.data.length&255;
      out.set(b.data,p+4); p+=4+b.data.length;
    });
    out.set(bytes.subarray(audioStart),p);
    return {bytes:out,changed:true,format:'FLAC'};
  }
  return null;
}

window.LT_AUDIO={loadMp3,decodeArrayBuffer,decodeFile,makeBuffer,toChannels,resampleBuffer,encodeWav,encodeMp3,encodeAudio,
  sliceBuffer,concatBuffers,applyGainFade,peakOf,normalizePeak,reverseBuffer,changeSpeed,peakData,stripAudioTags};

/* =========================================================
 * 通用：单文件音频载入面板 + 结果渲染
 * ========================================================= */
function infoChips(st){
  return chips([
    ['格式',extOf(st.file.name)],
    ['时长',fmtClock(st.duration,2)],
    ['采样率',fmtHz(st.sampleRate)],
    ['声道',chText(st.channels),false],
    ['文件大小',fmtSize(st.size)]
  ]);
}
function bindSingleAudio(root,onFile){
  const input=$('#file',root),dropEl=$('#drop',root);
  bindDrop(dropEl,input,fs=>{
    const f=fs.find(x=>AUDIO_RE.test(x.name)||/^(audio|video)\//.test(x.type||''));
    if(!f){toast('请选择 MP3 / WAV / FLAC / OGG / M4A 音频');return;}
    onFile(f);
  });
}
function renderAudioResult(out,blob,name,chipDefs,opts){
  opts=opts||{};
  const url=makeThumbURL(blob);
  out.innerHTML=`<div class="result">
    <div class="vf-info au-chips">${chips(chipDefs)}</div>
    ${opts.extraHTML||''}
    <div class="au-player"><audio controls preload="metadata" src="${url}"></audio></div>
    <div class="btn-row" style="margin-top:12px">
      <button class="btn primary" id="dl">下载</button>
    </div>
  </div>`;
  $('#dl',out).onclick=()=>download(blob,name);
}
function loadingHTML(text){ return `<div class="empty"><span>${text}</span></div>`; }

/* =========================================================
 * 工具 1：音频格式转换
 * ========================================================= */
L.register('audio-convert',root=>{
  root.innerHTML=`
    <div class="panel">
      <h2><span class="n">1</span>选择音频</h2>
      ${dropHTML('拖入音频，或点击选择','支持 MP3 / WAV / FLAC / OGG / M4A / AAC，全程在本地转换',AUDIO_ACCEPT)}
      <div id="info" class="vf-info" hidden></div>
    </div>
    <div class="panel" id="optPanel" hidden>
      <h2><span class="n">2</span>输出设置</h2>
      <div class="row">
        <div class="field-wrap">
          <label class="field">输出格式</label>
          <select id="fmt"><option value="mp3" selected>MP3</option><option value="wav">WAV（无损 PCM）</option></select>
        </div>
        <div class="field-wrap" id="brWrap">
          <label class="field">MP3 码率</label>
          <select id="bitrate"><option value="320">320 kbps</option><option value="256">256 kbps</option><option value="192">192 kbps</option><option value="160">160 kbps</option><option value="128" selected>128 kbps</option><option value="96">96 kbps</option><option value="64">64 kbps</option><option value="48">48 kbps</option><option value="32">32 kbps</option></select>
        </div>
        <div class="field-wrap">
          <label class="field">采样率</label>
          <select id="sr"><option value="0" selected>保持原样</option><option value="48000">48000 Hz</option><option value="44100">44100 Hz</option><option value="32000">32000 Hz</option><option value="22050">22050 Hz</option><option value="16000">16000 Hz</option><option value="8000">8000 Hz</option></select>
        </div>
        <div class="field-wrap">
          <label class="field">声道</label>
          <select id="ch"><option value="keep" selected>保持原样</option><option value="mono">单声道</option></select>
        </div>
      </div>
      <div class="hint">WAV 输出为 16-bit PCM 无损格式，体积较大；MP3 体积小但会丢失部分细节。输出格式取决于选中的编码格式，不会上传文件。</div>
      <div class="btn-row" style="margin-top:14px">
        <button class="btn primary" id="run">开始转换</button>
        <button class="btn" id="reset">清空</button>
      </div>
    </div>
    <div class="panel" id="outPanel" hidden>
      <h2><span class="n">3</span>转换结果</h2>
      <div id="out"></div>
    </div>`;
  const input=$('#file',root),info=$('#info',root),optPanel=$('#optPanel',root),outPanel=$('#outPanel',root),out=$('#out',root);
  const fmtSel=$('#fmt',root),brWrap=$('#brWrap',root),brSel=$('#bitrate',root),srSel=$('#sr',root),chSel=$('#ch',root);
  const runBtn=$('#run',root),resetBtn=$('#reset',root);
  let st=null,busy=false;

  function syncFmt(){ brWrap.hidden=fmtSel.value!=='mp3'; }
  async function load(f){
    if(busy){toast('正在处理，请稍候');return;}
    clearPreviewURLs(); st=null; info.hidden=true; info.innerHTML=''; optPanel.hidden=true; outPanel.hidden=false; out.innerHTML=loadingHTML('正在解码音频…');
    try{
      const buffer=await LT_AUDIO.decodeFile(f);
      st={file:f,buffer,duration:buffer.duration,sampleRate:buffer.sampleRate,channels:buffer.numberOfChannels,size:f.size};
      info.innerHTML=infoChips(st); info.hidden=false; outPanel.hidden=true; out.innerHTML=''; optPanel.hidden=false;
      syncFmt();
    }catch(e){ outPanel.hidden=false; out.innerHTML=errNote(errMsg(e)); toast('音频解码失败'); }
  }
  function reset(){
    if(busy)return;
    clearPreviewURLs(); st=null; info.hidden=true; info.innerHTML=''; optPanel.hidden=true; outPanel.hidden=true; out.innerHTML='';
  }
  bindSingleAudio(root,load);
  fmtSel.onchange=syncFmt;
  resetBtn.onclick=reset;
  runBtn.onclick=async()=>{
    if(!st||busy)return;
    const fmt=fmtSel.value, bitrate=+brSel.value, sr=+srSel.value, mono=chSel.value==='mono';
    busy=true; runBtn.disabled=true; outPanel.hidden=false; out.innerHTML=loadingHTML('正在转换…');
    try{
      const blob=await LT_AUDIO.encodeAudio(st.buffer,{format:fmt,bitrate,sampleRate:sr,mono});
      const sampleRate=sr||st.sampleRate, channels=mono?1:Math.min(2,st.channels);
      const ext=fmt==='wav'?'wav':'mp3';
      const name=baseName(st.file.name)+'.'+ext;
      const extra=`<div class="hint">${fmt==='mp3'?'MP3 · '+bitrate+' kbps':'WAV · 16-bit PCM'} · ${fmtSize(st.size)} → <b data-no-i18n>${fmtSize(blob.size)}</b></div>`;
      renderAudioResult(out,blob,name,[
        ['输出格式',ext.toUpperCase()],
        ['时长',fmtClock(st.duration,2)],
        ['采样率',fmtHz(sampleRate)],
        ['声道',chText(channels),false],
        ['输出大小',fmtSize(blob.size)]
      ],{extraHTML:extra});
      toast('转换完成');
    }catch(e){ out.innerHTML=errNote(errMsg(e)); }
    finally{ busy=false; runBtn.disabled=false; }
  };
});

/* =========================================================
 * 工具 2：音频裁剪与拼接
 * ========================================================= */
L.register('audio-trim',root=>{
  root.innerHTML=`
    <div class="panel">
      <h2><span class="n">1</span>选择音频（可多选拼接）</h2>
      ${dropHTML('拖入音频，或点击选择','支持一次选择多个文件，按添加顺序拼接；每个文件可单独裁剪选区',AUDIO_ACCEPT)}
      <div id="queue" class="au-queue" hidden></div>
    </div>
    <div class="panel" id="editPanel" hidden>
      <h2><span class="n">2</span>裁剪选区</h2>
      <div id="waveMeta" class="au-wave-head"></div>
      <div class="au-wave-box"><canvas id="wave" aria-label="waveform"></canvas></div>
      <audio id="previewAudio" preload="auto" hidden></audio>
      <div class="au-wave-meta"><span id="wStart">0:00.0</span><span id="wSel"></span><span id="wEnd">0:00.0</span></div>
      <div class="row au-range-row" style="margin-top:12px">
        <div class="field-wrap"><label class="field">起始时间（秒）</label><input type="number" id="sNum" min="0" step="0.1" value="0"></div>
        <div class="field-wrap"><label class="field">结束时间（秒）</label><input type="number" id="eNum" min="0" step="0.1" value="0"></div>
        <div class="btn-row" style="margin-bottom:16px">
          <button class="btn sm" id="playSel">试听选区</button>
          <button class="btn sm" id="stopPlay">停止</button>
          <button class="btn sm" id="resetSel">重置选区</button>
        </div>
      </div>
      <div class="hint">在波形上按住拖动可快速框选片段；点击左侧文件列表切换要编辑的文件。</div>
    </div>
    <div class="panel" id="expPanel" hidden>
      <h2><span class="n">3</span>导出设置</h2>
      <div class="row">
        <div class="field-wrap">
          <label class="field">输出格式</label>
          <select id="fmt"><option value="mp3" selected>MP3</option><option value="wav">WAV（无损）</option></select>
        </div>
        <div class="field-wrap" id="brWrap">
          <label class="field">MP3 码率</label>
          <select id="bitrate"><option value="320">320 kbps</option><option value="256">256 kbps</option><option value="192">192 kbps</option><option value="160">160 kbps</option><option value="128" selected>128 kbps</option><option value="96">96 kbps</option><option value="64">64 kbps</option></select>
        </div>
      </div>
      <div class="vf-checks">
        <label class="vf-check"><input type="checkbox" id="fadeOn" checked><span>自动添加 20ms 淡入淡出（避免剪辑爆音）</span></label>
      </div>
      <div class="hint">多个文件会按列表顺序，各自保留选区后首尾拼接为一条音频。</div>
      <div class="btn-row" style="margin-top:14px">
        <button class="btn primary" id="run">导出音频</button>
        <button class="btn" id="reset">清空</button>
      </div>
    </div>
    <div class="panel" id="outPanel" hidden>
      <h2><span class="n">4</span>导出结果</h2>
      <div id="out"></div>
    </div>`;
  const input=$('#file',root),queueEl=$('#queue',root),editPanel=$('#editPanel',root),expPanel=$('#expPanel',root),outPanel=$('#outPanel',root),out=$('#out',root);
  const waveBox=$('.au-wave-box',root),canvas=$('#wave',root),waveMeta=$('#waveMeta',root),wStart=$('#wStart',root),wEnd=$('#wEnd',root),wSel=$('#wSel',root);
  const sNum=$('#sNum',root),eNum=$('#eNum',root);
  const fmtSel=$('#fmt',root),brWrap=$('#brWrap',root),brSel=$('#bitrate',root),fadeOn=$('#fadeOn',root);
  const runBtn=$('#run',root),resetBtn=$('#reset',root);
  const previewAudio=$('#previewAudio',root);
  const queue=[]; let activeIndex=-1,busy=false;

  function stopPlay(){
    try{ previewAudio.pause(); }catch(e){}
    previewAudio.ontimeupdate=null; previewAudio.onloadedmetadata=null; previewAudio.onended=null;
  }
  function syncFmt(){ brWrap.hidden=fmtSel.value!=='mp3'; }

  function renderQueue(){
    queueEl.hidden=!queue.length;
    queueEl.innerHTML=queue.map((it,i)=>`<div class="au-qitem${i===activeIndex?' active':''}" data-i="${i}">
      <span class="au-qidx">${i+1}</span>
      <span class="fn" data-no-i18n title="${esc(it.file.name)}">${esc(it.file.name)}</span>
      <span class="sz" data-no-i18n>${fmtClock(it.end-it.start,2)}</span>
      <button class="x" data-x="${i}" title="移除" aria-label="移除">✕</button>
    </div>`).join('');
    $$('.au-qitem',queueEl).forEach(el=>el.onclick=ev=>{
      if(ev.target.closest('[data-x]'))return;
      const i=+el.dataset.i; if(i===activeIndex)return;
      activeIndex=i; stopPlay(); renderQueue(); syncInputs(); drawWave();
    });
    $$('[data-x]',queueEl).forEach(b=>b.onclick=ev=>{
      ev.stopPropagation(); const i=+b.dataset.x; const it=queue[i];
      queue.splice(i,1);
      if(it&&it.buffer){} // 源 URL 由 previewURLs 统一回收
      if(!queue.length){ activeIndex=-1; editPanel.hidden=true; expPanel.hidden=true; outPanel.hidden=true; out.innerHTML=''; renderQueue(); return; }
      if(activeIndex>=queue.length)activeIndex=queue.length-1;
      stopPlay(); renderQueue(); syncInputs(); drawWave();
    });
  }
  function active(){ return queue[activeIndex]||null; }

  async function drawWave(){
    const it=active();
    if(!it)return;
    const dpr=window.devicePixelRatio||1;
    const cssW=Math.max(200,Math.floor(waveBox.clientWidth||600)), cssH=96;
    if(canvas.width!==Math.round(cssW*dpr)||canvas.height!==Math.round(cssH*dpr)){ canvas.width=Math.round(cssW*dpr); canvas.height=Math.round(cssH*dpr); }
    const ctx=canvas.getContext('2d'), W=canvas.width, H=canvas.height;
    const cs=getComputedStyle(waveBox);
    const accent=(cs.getPropertyValue('--accent')||'#2268eb').trim();
    const muted=(cs.getPropertyValue('--border-2')||'#d3dae6').trim();
    const dur=it.buffer.duration;
    const peaks=LT_AUDIO.peakData(it.buffer,1400);
    const selS=it.start/dur*W, selE=it.end/dur*W;
    ctx.clearRect(0,0,W,H);
    const mid=H/2;
    for(let i=0;i<peaks.length;i++){
      const x0=i/peaks.length*W, x1=(i+1)/peaks.length*W;
      const inside=x0>=selS-0.5&&x1<=selE+0.5;
      const h=Math.max(1,peaks[i]*H*0.45);
      ctx.fillStyle=inside?accent:muted;
      ctx.fillRect(x0,mid-h,Math.max(1,x1-x0-0.6),h*2);
    }
    ctx.fillStyle=accent;
    ctx.fillRect(Math.max(0,selS),0,2,H);
    ctx.fillRect(Math.max(0,selE-2),0,2,H);
  }
  function syncInputs(){
    const it=active();
    if(!it){ waveMeta.innerHTML=''; return; }
    sNum.max=String(it.buffer.duration); eNum.max=String(it.buffer.duration);
    sNum.value=it.start.toFixed(2); eNum.value=it.end.toFixed(2);
    waveMeta.innerHTML=`<span class="au-wtit" data-no-i18n>${esc(it.file.name)}</span>
      <span class="vf-chip"><b>时长</b><span data-no-i18n>${fmtClock(it.buffer.duration,2)}</span></span>
      <span class="vf-chip"><b>采样率</b><span data-no-i18n>${fmtHz(it.buffer.sampleRate)}</span></span>
      <span class="vf-chip"><b>声道</b><span>${chText(it.buffer.numberOfChannels)}</span></span>`;
    wStart.textContent=fmtClock(0,1); wEnd.textContent=fmtClock(it.buffer.duration,1);
    wSel.textContent=fmtClock(it.start,1)+' – '+fmtClock(it.end,1);
  }
  function setSelection(a,b){
    const it=active(); if(!it)return;
    let s=clamp(Math.min(a,b),0,it.buffer.duration), e=clamp(Math.max(a,b),0,it.buffer.duration);
    if(e-s<0.05)return;
    it.start=s; it.end=e;
    sNum.value=s.toFixed(2); eNum.value=e.toFixed(2);
    wSel.textContent=fmtClock(s,1)+' – '+fmtClock(e,1);
    drawWave(); renderQueue();
  }
  sNum.oninput=()=>{ const it=active(); if(!it)return; let v=clamp(+sNum.value||0,0,it.buffer.duration); if(v>it.end-0.05)v=Math.max(0,it.end-0.05); it.start=v; wSel.textContent=fmtClock(it.start,1)+' – '+fmtClock(it.end,1); drawWave(); renderQueue(); };
  eNum.oninput=()=>{ const it=active(); if(!it)return; let v=clamp(+eNum.value||0,0,it.buffer.duration); if(v<it.start+0.05)v=Math.min(it.buffer.duration,it.start+0.05); it.end=v; wSel.textContent=fmtClock(it.start,1)+' – '+fmtClock(it.end,1); drawWave(); renderQueue(); };
  sNum.onchange=()=>syncInputs();
  eNum.onchange=()=>syncInputs();

  let anchor=null,prevSel=null;
  function tFromEvent(ev){
    const it=active(); if(!it)return 0;
    const r=canvas.getBoundingClientRect();
    return clamp((ev.clientX-r.left)/Math.max(1,r.width),0,1)*it.buffer.duration;
  }
  canvas.addEventListener('pointerdown',ev=>{
    const it=active(); if(!it)return;
    try{canvas.setPointerCapture(ev.pointerId);}catch(e){}
    anchor=tFromEvent(ev); prevSel={s:it.start,e:it.end};
  });
  canvas.addEventListener('pointermove',ev=>{
    if(anchor===null||!active())return;
    const t=tFromEvent(ev); setSelection(anchor,t);
  });
  const endDrag=ev=>{
    if(anchor===null)return;
    const moved=Math.abs(tFromEvent(ev)-anchor);
    anchor=null;
    if(moved<0.02&&prevSel){ const it=active(); if(it){ it.start=prevSel.s; it.end=prevSel.e; syncInputs(); drawWave(); renderQueue(); } }
    prevSel=null;
    try{canvas.releasePointerCapture(ev.pointerId);}catch(e){}
  };
  canvas.addEventListener('pointerup',endDrag);
  canvas.addEventListener('pointercancel',endDrag);

  $('#playSel',root).onclick=()=>{
    const it=active(); if(!it)return; stopPlay();
    previewAudio.src=it.url;
    const stopAt=it.end;
    previewAudio.ontimeupdate=()=>{ if(previewAudio.currentTime>=stopAt){ stopPlay(); } };
    previewAudio.onended=()=>{ stopPlay(); };
    const seek=()=>{ try{previewAudio.currentTime=it.start;}catch(e){} const p=previewAudio.play(); if(p&&p.catch)p.catch(()=>{}); };
    if(previewAudio.readyState>=1)seek(); else previewAudio.onloadedmetadata=seek;
  };
  $('#stopPlay',root).onclick=stopPlay;
  $('#resetSel',root).onclick=()=>{ const it=active(); if(it){ it.start=0; it.end=it.buffer.duration; syncInputs(); drawWave(); renderQueue(); } };

  async function addFiles(list){
    if(busy){toast('正在处理，请稍候');return;}
    const ok=list.filter(f=>AUDIO_RE.test(f.name)||/^audio\//.test(f.type||''));
    if(!ok.length){toast('请选择 MP3 / WAV / FLAC / OGG / M4A 音频');return;}
    busy=true; outPanel.hidden=false;
    for(let i=0;i<ok.length;i++){
      const f=ok[i];
      out.innerHTML=loadingHTML('正在解码音频…')+`<div class="hint" style="text-align:center" data-no-i18n>${i+1}/${ok.length} ${esc(f.name)}</div>`;
      try{
        const buffer=await LT_AUDIO.decodeFile(f);
        const url=makeThumbURL(f);
        queue.push({file:f,url,buffer,start:0,end:buffer.duration});
        if(activeIndex<0)activeIndex=queue.length-1;
      }catch(e){ toast(errMsg(e)); }
    }
    busy=false;
    editPanel.hidden=!queue.length; expPanel.hidden=!queue.length;
    renderQueue();
    if(queue.length){ const it=active(); if(it){ syncInputs(); requestAnimationFrame(drawWave); } out.innerHTML=''; outPanel.hidden=true; }
    else { out.innerHTML=errNote('音频解码失败，可能格式不受支持或文件损坏'); }
  }
  bindDrop($('#drop',root),input,addFiles);
  fmtSel.onchange=syncFmt;
  resetBtn.onclick=()=>{
    if(busy)return; stopPlay(); clearPreviewURLs();
    queue.length=0; activeIndex=-1; editPanel.hidden=true; expPanel.hidden=true; outPanel.hidden=true; out.innerHTML='';
    previewAudio.removeAttribute('src'); try{previewAudio.load();}catch(e){}
    renderQueue();
  };
  let ro=null;
  if(window.ResizeObserver){ ro=new ResizeObserver(()=>drawWave()); ro.observe(waveBox); }

  runBtn.onclick=async()=>{
    if(!queue.length||busy)return;
    busy=true; runBtn.disabled=true; outPanel.hidden=false; out.innerHTML=loadingHTML('正在导出…');
    try{
      const fmt=fmtSel.value, bitrate=+brSel.value;
      const parts=[]; let totalDur=0;
      for(const it of queue){
        let b=LT_AUDIO.sliceBuffer(it.buffer,it.start,it.end);
        if(fadeOn.checked){ const d=Math.min(0.02,b.duration/4); b=LT_AUDIO.applyGainFade(b,{fadeIn:d,fadeOut:d}); }
        parts.push(b); totalDur+=b.duration;
      }
      let mixed=parts.length===1?parts[0]:await LT_AUDIO.concatBuffers(parts);
      const blob=await LT_AUDIO.encodeAudio(mixed,{format:fmt,bitrate});
      const ext=fmt==='wav'?'wav':'mp3';
      const name=(queue.length===1?baseName(queue[0].file.name)+'-edit':'audio-merged')+'.'+ext;
      renderAudioResult(out,blob,name,[
        ['输出格式',ext.toUpperCase()],
        ['时长',fmtClock(totalDur,2)],
        ['段数',String(queue.length)],
        ['输出大小',fmtSize(blob.size)]
      ]);
      outPanel.hidden=false;
      toast('导出完成');
    }catch(e){ out.innerHTML=errNote(errMsg(e)); }
    finally{ busy=false; runBtn.disabled=false; }
  };

  /* 离开工具时停止试听播放器与波形监听，避免切到其他页面后继续出声 */
  L.onLeave(()=>{ stopPlay(); if(ro){ try{ro.disconnect();}catch(e){} } });
});

/* =========================================================
 * 工具 3：音频压缩
 * ========================================================= */
L.register('audio-compress',root=>{
  root.innerHTML=`
    <div class="panel">
      <h2><span class="n">1</span>选择音频</h2>
      ${dropHTML('拖入音频，或点击选择','支持 MP3 / WAV / FLAC / OGG / M4A / AAC，按码率或目标大小压缩为 MP3',AUDIO_ACCEPT)}
      <div id="info" class="vf-info" hidden></div>
    </div>
    <div class="panel" id="optPanel" hidden>
      <h2><span class="n">2</span>压缩设置</h2>
      <div class="row">
        <div class="field-wrap">
          <label class="field">压缩方式</label>
          <select id="mode"><option value="bitrate" selected>指定码率</option><option value="target">指定目标大小</option></select>
        </div>
        <div class="field-wrap" id="brWrap">
          <label class="field">目标码率</label>
          <select id="bitrate"><option value="320">320 kbps</option><option value="256">256 kbps</option><option value="192">192 kbps</option><option value="160">160 kbps</option><option value="128" selected>128 kbps</option><option value="96">96 kbps</option><option value="64">64 kbps</option><option value="48">48 kbps</option><option value="32">32 kbps</option></select>
        </div>
        <div class="field-wrap" id="targetWrap" hidden>
          <label class="field">目标大小</label>
          <div class="au-inline"><input type="number" id="targetNum" min="1" step="1" value="200"><select id="targetUnit"><option value="kb" selected>KB</option><option value="mb">MB</option></select></div>
        </div>
        <div class="field-wrap">
          <label class="field">采样率</label>
          <select id="sr"><option value="0" selected>保持原样</option><option value="44100">44100 Hz</option><option value="32000">32000 Hz</option><option value="22050">22050 Hz</option><option value="16000">16000 Hz</option><option value="8000">8000 Hz</option></select>
        </div>
        <div class="field-wrap">
          <label class="field">声道</label>
          <select id="ch"><option value="keep" selected>保持原样</option><option value="mono">单声道</option></select>
        </div>
      </div>
      <div class="vf-est" id="est"></div>
      <div class="hint">输出为 MP3。选定目标大小时会按音频时长自动换算码率（24–320 kbps 之间），降低采样率或转为单声道可进一步减小体积。</div>
      <div class="btn-row" style="margin-top:14px">
        <button class="btn primary" id="run">开始压缩</button>
        <button class="btn" id="reset">清空</button>
      </div>
    </div>
    <div class="panel" id="outPanel" hidden>
      <h2><span class="n">3</span>压缩结果</h2>
      <div id="out"></div>
    </div>`;
  const info=$('#info',root),optPanel=$('#optPanel',root),outPanel=$('#outPanel',root),out=$('#out',root);
  const modeSel=$('#mode',root),brWrap=$('#brWrap',root),brSel=$('#bitrate',root),targetWrap=$('#targetWrap',root),targetNum=$('#targetNum',root),targetUnit=$('#targetUnit',root);
  const srSel=$('#sr',root),chSel=$('#ch',root),estEl=$('#est',root),runBtn=$('#run',root),resetBtn=$('#reset',root);
  let st=null,busy=false;

  function plan(){
    const dur=st.buffer.duration; let kbps=+brSel.value, warn='';
    const sr=+srSel.value||st.sampleRate, mono=chSel.value==='mono';
    if(modeSel.value==='target'){
      const val=Math.max(1,+targetNum.value||1), unit=targetUnit.value==='mb'?1048576:1024;
      const targetBytes=val*unit, want=targetBytes*8/1000/dur;
      kbps=Math.round(want);
      if(kbps>320){ kbps=320; warn='目标大小低于可达到的最小体积，已使用最高 320 kbps'; }
      else if(kbps<24){ kbps=24; warn='目标大小过小，已使用最低 24 kbps，实际体积可能仍大于目标'; }
      else if(targetBytes>=st.size*0.97){ warn='目标大小不小于原文件，输出体积可能不会更小'; }
    }
    return {kbps,sr,mono,warn,estimate:kbps*1000/8*dur,dur};
  }
  function updateEst(){
    if(!st)return;
    const p=plan();
    estEl.innerHTML=chip('预计码率',p.kbps+' kbps')+chip('预计大小',fmtSize(p.estimate))+(p.warn?`<span class="vf-warn">${esc(p.warn)}</span>`:'');
  }
  function syncMode(){ brWrap.hidden=modeSel.value!=='bitrate'; targetWrap.hidden=modeSel.value!=='target'; updateEst(); }
  async function load(f){
    if(busy){toast('正在处理，请稍候');return;}
    clearPreviewURLs(); st=null; info.hidden=true; info.innerHTML=''; optPanel.hidden=true; outPanel.hidden=false; out.innerHTML=loadingHTML('正在解码音频…');
    try{
      const buffer=await LT_AUDIO.decodeFile(f);
      st={file:f,buffer,duration:buffer.duration,sampleRate:buffer.sampleRate,channels:buffer.numberOfChannels,size:f.size};
      info.innerHTML=infoChips(st); info.hidden=false; outPanel.hidden=true; out.innerHTML=''; optPanel.hidden=false;
      modeSel.value='bitrate'; syncMode();
    }catch(e){ outPanel.hidden=false; out.innerHTML=errNote(errMsg(e)); toast('音频解码失败'); }
  }
  function reset(){ if(busy)return; clearPreviewURLs(); st=null; info.hidden=true; info.innerHTML=''; optPanel.hidden=true; outPanel.hidden=true; out.innerHTML=''; }
  bindSingleAudio(root,load);
  modeSel.onchange=syncMode; brSel.onchange=updateEst; srSel.onchange=updateEst; chSel.onchange=updateEst; targetNum.oninput=updateEst; targetUnit.onchange=updateEst;
  resetBtn.onclick=reset;
  runBtn.onclick=async()=>{
    if(!st||busy)return;
    busy=true; runBtn.disabled=true; outPanel.hidden=false; out.innerHTML=loadingHTML('正在压缩…');
    try{
      const p=plan();
      const blob=await LT_AUDIO.encodeAudio(st.buffer,{format:'mp3',bitrate:p.kbps,sampleRate:p.sr,mono:p.mono});
      const ratio=Math.round(blob.size/st.size*100);
      const name=baseName(st.file.name)+'-compressed.mp3';
      renderAudioResult(out,blob,name,[
        ['输出大小',fmtSize(blob.size)],
        ['压缩比',ratio+'%（原文件 '+fmtSize(st.size)+'）'],
        ['码率',p.kbps+' kbps'],
        ['采样率',fmtHz(p.sr)],
        ['声道',chText(p.mono?1:Math.min(2,st.channels)),false],
        ['时长',fmtClock(st.duration,2)]
      ],{extraHTML:p.warn?`<div class="hint" style="color:var(--warn)">${esc(p.warn)}</div>`:''});
      toast('压缩完成');
    }catch(e){ out.innerHTML=errNote(errMsg(e)); }
    finally{ busy=false; runBtn.disabled=false; }
  };
});

/* =========================================================
 * 工具 4：音量调整（增益 / 标准化 / 淡入淡出 / 倒放 / 变速）
 * ========================================================= */
L.register('audio-volume',root=>{
  root.innerHTML=`
    <div class="panel">
      <h2><span class="n">1</span>选择音频</h2>
      ${dropHTML('拖入音频，或点击选择','支持 MP3 / WAV / FLAC / OGG / M4A / AAC，本地调整音量、淡入淡出、倒放与变速',AUDIO_ACCEPT)}
      <div id="info" class="vf-info" hidden></div>
    </div>
    <div class="panel" id="optPanel" hidden>
      <h2><span class="n">2</span>调整设置</h2>
      <div class="row">
        <div class="field-wrap">
          <label class="field">音量处理</label>
          <select id="volMode"><option value="gain" selected>手动增益</option><option value="normalize">峰值标准化</option></select>
        </div>
        <div class="field-wrap" id="gainWrap">
          <label class="field">增益（dB）</label>
          <div class="au-inline"><input type="range" id="gainRange" min="-12" max="12" step="0.5" value="0"><input type="number" id="gainNum" min="-12" max="12" step="0.5" value="0"></div>
        </div>
        <div class="field-wrap" id="normWrap" hidden>
          <label class="field">目标峰值</label>
          <select id="normPeak"><option value="-1" selected>-1 dBFS（推荐）</option><option value="-3">-3 dBFS</option><option value="-6">-6 dBFS</option></select>
        </div>
        <div class="field-wrap">
          <label class="field">淡入（秒）</label>
          <input type="number" id="fadeInNum" min="0" max="30" step="0.1" value="0">
        </div>
        <div class="field-wrap">
          <label class="field">淡出（秒）</label>
          <input type="number" id="fadeOutNum" min="0" max="30" step="0.1" value="0">
        </div>
        <div class="field-wrap">
          <label class="field">变速（倍速）</label>
          <select id="speed"><option value="1" selected>1.0× 原速</option><option value="0.5">0.5×</option><option value="0.75">0.75×</option><option value="1.25">1.25×</option><option value="1.5">1.5×</option><option value="2">2.0×</option></select>
        </div>
      </div>
      <div class="vf-checks">
        <label class="vf-check"><input type="checkbox" id="reverseOn"><span>倒放</span></label>
      </div>
      <div class="row" style="margin-top:12px">
        <div class="field-wrap">
          <label class="field">输出格式</label>
          <select id="fmt"><option value="mp3" selected>MP3</option><option value="wav">WAV（无损）</option></select>
        </div>
        <div class="field-wrap" id="brWrap">
          <label class="field">MP3 码率</label>
          <select id="bitrate"><option value="320">320 kbps</option><option value="256">256 kbps</option><option value="192">192 kbps</option><option value="160">160 kbps</option><option value="128" selected>128 kbps</option><option value="96">96 kbps</option><option value="64">64 kbps</option></select>
        </div>
      </div>
      <div class="hint">变速会改变音调（非保持音高的时间伸缩）；峰值标准化会把最大音量调整到所选目标，不改变动态比例。</div>
      <div class="btn-row" style="margin-top:14px">
        <button class="btn primary" id="run">开始处理</button>
        <button class="btn" id="reset">清空</button>
      </div>
    </div>
    <div class="panel" id="outPanel" hidden>
      <h2><span class="n">3</span>处理结果</h2>
      <div id="out"></div>
    </div>`;
  const info=$('#info',root),optPanel=$('#optPanel',root),outPanel=$('#outPanel',root),out=$('#out',root);
  const volMode=$('#volMode',root),gainWrap=$('#gainWrap',root),gainRange=$('#gainRange',root),gainNum=$('#gainNum',root),normWrap=$('#normWrap',root),normPeak=$('#normPeak',root);
  const fadeInNum=$('#fadeInNum',root),fadeOutNum=$('#fadeOutNum',root),speedSel=$('#speed',root),reverseOn=$('#reverseOn',root);
  const fmtSel=$('#fmt',root),brWrap=$('#brWrap',root),brSel=$('#bitrate',root),runBtn=$('#run',root),resetBtn=$('#reset',root);
  let st=null,busy=false;

  function syncVol(){ const n=volMode.value==='normalize'; gainWrap.hidden=n; normWrap.hidden=!n; }
  function syncFmt(){ brWrap.hidden=fmtSel.value!=='mp3'; }
  gainRange.oninput=()=>{ gainNum.value=(+gainRange.value).toFixed(1); };
  gainNum.oninput=()=>{ gainRange.value=String(clamp(+gainNum.value||0,-12,12)); };
  volMode.onchange=syncVol; fmtSel.onchange=syncFmt;

  async function load(f){
    if(busy){toast('正在处理，请稍候');return;}
    clearPreviewURLs(); st=null; info.hidden=true; info.innerHTML=''; optPanel.hidden=true; outPanel.hidden=false; out.innerHTML=loadingHTML('正在解码音频…');
    try{
      const buffer=await LT_AUDIO.decodeFile(f);
      st={file:f,buffer,duration:buffer.duration,sampleRate:buffer.sampleRate,channels:buffer.numberOfChannels,size:f.size,peakDb:20*Math.log10(Math.max(1e-6,LT_AUDIO.peakOf(buffer)))};
      info.innerHTML=infoChips(st)+chip('峰值',st.peakDb.toFixed(1)+' dBFS'); info.hidden=false; outPanel.hidden=true; out.innerHTML=''; optPanel.hidden=false;
      syncVol(); syncFmt();
    }catch(e){ outPanel.hidden=false; out.innerHTML=errNote(errMsg(e)); toast('音频解码失败'); }
  }
  function reset(){ if(busy)return; clearPreviewURLs(); st=null; info.hidden=true; info.innerHTML=''; optPanel.hidden=true; outPanel.hidden=true; out.innerHTML=''; }
  bindSingleAudio(root,load);
  resetBtn.onclick=reset;

  runBtn.onclick=async()=>{
    if(!st||busy)return;
    const factor=+speedSel.value||1, reverse=reverseOn.checked, fi=Math.max(0,+fadeInNum.value||0), fo=Math.max(0,+fadeOutNum.value||0);
    const fmt=fmtSel.value, bitrate=+brSel.value;
    busy=true; runBtn.disabled=true; outPanel.hidden=false; out.innerHTML=loadingHTML('正在处理…');
    try{
      let b=st.buffer;
      if(factor!==1)b=LT_AUDIO.changeSpeed(b,factor);
      let gainDb=0;
      if(volMode.value==='normalize'){
        const nr=LT_AUDIO.normalizePeak(b,+normPeak.value); b=nr.buffer; gainDb=nr.gainDb;
      }else{ gainDb=clamp(+gainNum.value||0,-12,12); }
      if(reverse)b=LT_AUDIO.reverseBuffer(b);
      if(fi>0||fo>0){
        const limit=Math.max(0,b.duration/2);
        b=LT_AUDIO.applyGainFade(b,{fadeIn:Math.min(fi,limit),fadeOut:Math.min(fo,limit)});
      }
      if(gainDb&&volMode.value!=='normalize')b=LT_AUDIO.applyGainFade(b,{gainDb});
      const blob=await LT_AUDIO.encodeAudio(b,{format:fmt,bitrate});
      const ext=fmt==='wav'?'wav':'mp3';
      const name=baseName(st.file.name)+'-adjusted.'+ext;
      const peakAfter=20*Math.log10(Math.max(1e-6,LT_AUDIO.peakOf(b)));
      const extra=`<div class="vf-info au-chips">${chips([
        ['原时长',fmtClock(st.duration,2)],
        ['输出时长',fmtClock(b.duration,2)],
        ['原峰值',st.peakDb.toFixed(1)+' dBFS'],
        ['输出峰值',peakAfter.toFixed(1)+' dBFS']
      ])}</div>`;
      renderAudioResult(out,blob,name,[
        ['输出格式',ext.toUpperCase()],
        ['输出大小',fmtSize(blob.size)],
        ['采样率',fmtHz(b.sampleRate)],
        ['声道',chText(b.numberOfChannels),false]
      ],{extraHTML:extra});
      toast('处理完成');
    }catch(e){ out.innerHTML=errNote(errMsg(e)); }
    finally{ busy=false; runBtn.disabled=false; }
  };
});

/* =========================================================
 * 工具 5：音频元数据清除（MP3 / WAV / FLAC，无损剥离并显示移除内容）
 * ========================================================= */
L.register('audio-metadata-clean',root=>{
  root.innerHTML=`
    <div class="panel">
      <h2><span class="n">1</span>选择音频</h2>
      ${dropHTML('拖入音频，或点击选择','支持 MP3 / WAV / FLAC：查看 ID3、RIFF INFO、Vorbis Comment 等标签并无损移除',AUDIO_ACCEPT)}
      <div id="info" class="vf-info" hidden></div>
    </div>
    <div class="panel" id="scanPanel" hidden>
      <h2><span class="n">2</span>检测到的元数据</h2>
      <div id="scan"></div>
    </div>
    <div class="panel" id="outPanel" hidden>
      <h2><span class="n">3</span>清除结果</h2>
      <div id="out"></div>
    </div>
    <div class="meta-disclaimer">⚠️ 无损清除直接重写音频容器中的标签块，不重新编码音频，不会改变音质。MP3 的编码器信息、FLAC 的 STREAMINFO / 封面图 / 时间索引等技术字段会保留；OGG 与 M4A 暂不支持无损清除。</div>`;
  const info=$('#info',root),scanPanel=$('#scanPanel',root),scanEl=$('#scan',root),outPanel=$('#outPanel',root),out=$('#out',root);
  const SUPPORT_RE=/\.(mp3|wav|flac)$/i;
  let st=null,busy=false;

  function removableItems(parsed){
    return (parsed&&parsed.items?parsed.items:[]).filter(it=>it.block!=='MPEG frame');
  }
  function itemRows(items){
    return items.map(it=>`<div class="meta-row"><span class="meta-k" data-no-i18n>${esc(it.key)}</span><span class="meta-v" data-no-i18n title="${esc(it.full!==undefined?it.full:it.value)}">${esc(String(it.full!==undefined?it.full:it.value).slice(0,200))}</span><span class="meta-b" data-no-i18n>${esc(it.block)}</span></div>`).join('');
  }

  async function load(f){
    if(busy){toast('正在处理，请稍候');return;}
    clearPreviewURLs(); st=null; info.hidden=true; info.innerHTML=''; scanPanel.hidden=true; outPanel.hidden=true; out.innerHTML='';
    if(!SUPPORT_RE.test(f.name)){ toast('请选择 MP3 / WAV / FLAC 音频'); return; }
    busy=true; scanPanel.hidden=false; scanEl.innerHTML=loadingHTML('正在解析元数据…');
    try{
      const buf=await f.arrayBuffer(), bytes=new Uint8Array(buf);
      const parsed=window.LT_MEDIA&&window.LT_MEDIA.parseMedia(bytes,f.name);
      if(!parsed)throw new Error('音频格式不受支持');
      const items=removableItems(parsed);
      const sha=await window.LT_META.sha256(bytes);
      st={file:f,bytes,parsed,items,sha,size:f.size};
      info.innerHTML=chips([
        ['格式',parsed.probe.format],
        ['时长',fmtClock(parsed.probe.duration||0,2)],
        ['采样率',fmtHz(parsed.probe.sampleRate)],
        ['声道',parsed.probe.channels?chText(parsed.probe.channels):'—',false],
        ['文件大小',fmtSize(f.size)]
      ]); info.hidden=false;
      const encItems=(parsed.items||[]).filter(it=>it.block==='MPEG frame');
      scanEl.innerHTML=`
        <div class="meta-summary"><span>检测到</span> <b data-no-i18n>${items.length}</b> <span>项可移除的元数据</span></div>
        ${items.length?`<div class="au-metarows">${itemRows(items)}</div>`:`<div class="hint">未检测到可移除的元数据。</div>`}
        ${encItems.length?`<details class="meta-details"><summary><span>保留的技术字段</span> <span data-no-i18n>(${encItems.length})</span></summary><div class="au-metarows" style="margin-top:8px">${itemRows(encItems)}</div></details>`:''}
        <div class="btn-row" style="margin-top:14px">
          <button class="btn primary" id="cleanBtn" ${items.length?'':'disabled'}>移除元数据并导出</button>
        </div>`;
      const btn=$('#cleanBtn',scanEl);
      if(btn)btn.onclick=clean;
    }catch(e){
      scanEl.innerHTML=errNote(errMsg(e));
    }finally{ busy=false; }
  }
  async function clean(){
    if(!st||busy)return;
    busy=true; const btn=$('#cleanBtn',scanEl); if(btn)btn.disabled=true;
    outPanel.hidden=false; out.innerHTML=loadingHTML('正在移除元数据…');
    try{
      const ext=(st.file.name.match(/\.([a-z0-9]+)$/i)||[,'mp3'])[1];
      const res=LT_AUDIO.stripAudioTags(st.bytes,ext);
      if(!res)throw new Error('当前格式暂不支持无损清除');
      const afterBytes=res.bytes;
      const afterBuf=afterBytes.buffer.slice(afterBytes.byteOffset,afterBytes.byteOffset+afterBytes.byteLength);
      const afterParsed=window.LT_MEDIA.parseMedia(afterBytes,st.file.name);
      const residual=removableItems(afterParsed);
      const shaAfter=await window.LT_META.sha256(afterBytes);
      const blob=new Blob([afterBuf],{type:'audio/'+(res.format==='MP3'?'mpeg':res.format==='WAV'?'wav':'flac')});
      const fixedMB=Math.round((1-afterBytes.length/Math.max(1,st.size))*100);
      const name=baseName(st.file.name)+'-clean.'+ext.toLowerCase();
      const url=makeThumbURL(blob);
      out.innerHTML=`<div class="result">
        <div class="vf-info au-chips">
          ${chips([
            ['移除项目',String(st.items.length)],
            ['残留项目',String(residual.length)],
            ['清除前',fmtSize(st.size)],
            ['清除后',fmtSize(blob.size)],
            ['体积变化',fixedMB+'%']
          ])}
        </div>
        <div class="meta-summary" style="margin-top:12px">
          <span>已移除</span> <b data-no-i18n>${st.items.length}</b> <span>项元数据</span>
          <span class="ov-sep">·</span>
          <span>复检残留</span> <b data-no-i18n>${residual.length}</b> <span>项</span>
        </div>
        <div class="ai-sec-h">已移除的内容</div>
        ${st.items.length?`<div class="au-metarows">${itemRows(st.items)}</div>`:`<div class="hint">没有需要移除的内容。</div>`}
        ${residual.length?`<div class="meta-summary" style="margin-top:10px;color:var(--danger)"><span>仍有</span> <b data-no-i18n>${residual.length}</b> <span>项残留</span></div><div class="au-metarows">${itemRows(residual)}</div>`:''}
        <div class="ai-sec-h" style="margin-top:14px">保留的技术信息</div>
        <div class="vf-info">${chips([
          ['格式',(afterParsed&&afterParsed.probe.format)||res.format],
          ['技术信息',(afterParsed&&afterParsed.probe.tech)||'—'],
          ['时长',fmtClock((afterParsed&&afterParsed.probe.duration)||0,2)],
          ['清除后',fmtSize(blob.size)]
        ])}</div>
        <div class="meta-hash">SHA-256 (清除前): <span data-no-i18n>${esc(st.sha)}</span><br>SHA-256 (清除后): <span data-no-i18n>${esc(shaAfter)}</span></div>
        <div class="au-player"><audio controls preload="metadata" src="${url}"></audio></div>
        <div class="btn-row" style="margin-top:12px">
          <button class="btn primary" id="dl">下载清除后的音频</button>
        </div>
      </div>`;
      $('#dl',out).onclick=()=>download(blob,name);
      toast('元数据已移除');
    }catch(e){
      out.innerHTML=errNote(errMsg(e));
      const b=$('#cleanBtn',scanEl); if(b)b.disabled=false;
    }finally{ busy=false; }
  }
  bindDrop($('#drop',root),$('#file',root),fs=>{
    const f=fs.find(x=>SUPPORT_RE.test(x.name)||/^audio\//.test(x.type||''));
    if(!f){toast('请选择 MP3 / WAV / FLAC 音频');return;}
    load(f);
  });
});
})();
