/* LocalTools · 文本与哈希工具（全程浏览器本地处理，零上传）
 * - file-hash     文件哈希校验：批量文件 MD5 / SHA-1 / SHA-256 / SHA-384 / SHA-512，期望值自动比对
 * - text-wordcount 字数统计：字符 / 汉字 / 单词 / 行 / 段落 / 句子 / 字节 / 阅读时长，实时更新
 * - text-dedupe    文本去重排序：按行去重、去空行、忽略大小写，多种排序
 * - text-encrypt   文本加密：AES-256-GCM + PBKDF2-SHA256（250,000 次），密文以 LTENC1. 开头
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
 * 文件哈希校验
 * ============================================================ */
const MD5_S=[7,12,17,22,7,12,17,22,7,12,17,22,7,12,17,22,
             5,9,14,20,5,9,14,20,5,9,14,20,5,9,14,20,
             4,11,16,23,4,11,16,23,4,11,16,23,4,11,16,23,
             6,10,15,21,6,10,15,21,6,10,15,21,6,10,15,21];
const MD5_K=(()=>{ const k=new Uint32Array(64); for(let i=0;i<64;i++) k[i]=Math.floor(Math.abs(Math.sin(i+1))*4294967296)>>>0; return k; })();
/* Web Crypto 不提供 MD5，这里用纯 JS 实现：按 64 字节分块处理，不额外拷贝整份数据 */
function md5Hex(bytes){
  let a0=0x67452301,b0=0xefcdab89,c0=0x98badcfe,d0=0x10325476;
  const M=new Uint32Array(16);
  function block(buf,off){
    for(let i=0;i<16;i++) M[i]=(buf[off+i*4]|(buf[off+i*4+1]<<8)|(buf[off+i*4+2]<<16)|(buf[off+i*4+3]<<24))>>>0;
    let A=a0,B=b0,C=c0,D=d0;
    for(let i=0;i<64;i++){
      let F,g;
      if(i<16){ F=(B&C)|(~B&D); g=i; }
      else if(i<32){ F=(D&B)|(~D&C); g=(5*i+1)&15; }
      else if(i<48){ F=B^C^D; g=(3*i+5)&15; }
      else { F=C^(B|~D); g=(7*i)&15; }
      const x=(A+F+MD5_K[i]+M[g])|0;
      const tmp=D; D=C; C=B;
      B=(B+((x<<MD5_S[i])|(x>>>(32-MD5_S[i]))))|0;
      A=tmp;
    }
    a0=(a0+A)|0; b0=(b0+B)|0; c0=(c0+C)|0; d0=(d0+D)|0;
  }
  const len=bytes.length, full=len>>>6, rem=len&63;
  for(let i=0;i<full;i++) block(bytes,i*64);
  const tail=new Uint8Array(rem+9<=64?64:128);
  tail.set(bytes.subarray(full*64,full*64+rem));
  tail[rem]=0x80;
  const bits=len*8, lo=bits>>>0, hi=Math.floor(bits/4294967296)>>>0, end=tail.length;
  tail[end-8]=lo&255; tail[end-7]=(lo>>>8)&255; tail[end-6]=(lo>>>16)&255; tail[end-5]=(lo>>>24)&255;
  tail[end-4]=hi&255; tail[end-3]=(hi>>>8)&255; tail[end-2]=(hi>>>16)&255; tail[end-1]=(hi>>>24)&255;
  block(tail,0);
  if(tail.length===128) block(tail,64);
  const out=new Uint8Array(16);
  [a0,b0,c0,d0].forEach((w,i)=>{ out[i*4]=w&255; out[i*4+1]=(w>>>8)&255; out[i*4+2]=(w>>>16)&255; out[i*4+3]=(w>>>24)&255; });
  let hex='';
  for(let i=0;i<16;i++) hex+=out[i].toString(16).padStart(2,'0');
  return hex;
}
function bufToHex(buf){
  const u=new Uint8Array(buf); let s='';
  for(let i=0;i<u.length;i++) s+=u[i].toString(16).padStart(2,'0');
  return s;
}

const HASH_WARN=128*1024*1024;   // 单文件超过 128 MB 提示
const HASH_LIMIT=512*1024*1024;  // 单文件超过 512 MB 跳过（Web Crypto 需要整块读入内存）

L.register('file-hash', root=>{
  let entries=[], runToken=0;
  root.innerHTML=`
    <div class="panel">
      <h2><span class="n">1</span>选择文件</h2>
      ${L.dropHTML('拖入文件，或点击选择','支持批量选择多个文件，添加后自动逐个计算，全部在本机完成','')}
      <div class="btn-row" style="margin-top:14px;align-items:center">
        <span class="hint" id="sum" style="margin:0" hidden></span>
        <button class="btn sm" id="clearAll" type="button" style="display:none;margin-left:auto">清空列表</button>
      </div>
      <div class="filelist" id="list" style="max-height:220px;overflow:auto;margin-top:10px"></div>
      <div class="hint" id="bigWarn" style="display:none;color:var(--warn)"></div>
    </div>
    <div class="panel" id="optPanel" style="display:none">
      <h2><span class="n">2</span>计算设置</h2>
      <div class="field-wrap">
        <label class="field">哈希算法（可多选）</label>
        <div class="vf-checks">
          <label class="vf-check"><input type="checkbox" data-alg="MD5" checked>MD5</label>
          <label class="vf-check"><input type="checkbox" data-alg="SHA-1">SHA-1</label>
          <label class="vf-check"><input type="checkbox" data-alg="SHA-256" checked>SHA-256</label>
          <label class="vf-check"><input type="checkbox" data-alg="SHA-384">SHA-384</label>
          <label class="vf-check"><input type="checkbox" data-alg="SHA-512">SHA-512</label>
        </div>
      </div>
      <div class="field-wrap" style="margin-bottom:8px">
        <label class="field" for="expect">期望值（可选，自动比对）</label>
        <input type="text" id="expect" spellcheck="false" autocomplete="off" placeholder="粘贴官方公布的 MD5 / SHA-256 值，与计算结果自动比对">
      </div>
      <div class="hint">MD5 由本机 JS 计算，SHA 系列使用浏览器 Web Crypto；切换算法会自动重新计算。所有文件只在本机读取，不上传。</div>
    </div>
    <div class="panel" id="outPanel" style="display:none">
      <h2><span class="n">3</span>计算结果</h2>
      <div id="out"></div>
    </div>`;

  const drop=$('#drop',root), input=$('#file',root), list=$('#list',root), sum=$('#sum',root);
  const clearBtn=$('#clearAll',root), optPanel=$('#optPanel',root), outPanel=$('#outPanel',root), out=$('#out',root);
  const expectInput=$('#expect',root), bigWarn=$('#bigWarn',root);

  const selectedAlgs=()=>$$('[data-alg]',root).filter(c=>c.checked).map(c=>c.dataset.alg);

  function renderList(){
    const n=entries.length;
    sum.hidden=!n; vis(clearBtn,n>0); vis(optPanel,n>0); vis(outPanel,n>0);
    bigWarn.style.display=entries.some(e=>e.size>HASH_WARN)?'':'none';
    bigWarn.textContent='存在超过 128 MB 的文件，计算会占用较多内存与时间；单文件超过 512 MB 会被跳过。';
    if(!n){ sum.innerHTML=''; list.innerHTML=''; out.innerHTML=''; return; }
    sum.innerHTML=`<b data-no-i18n>${n}</b> 个文件 · 合计 <b data-no-i18n>${fmtSize(entries.reduce((s,e)=>s+e.size,0))}</b>`;
    list.innerHTML=entries.map((e,i)=>{
      let st='等待计算';
      if(e.running) st='计算中…';
      else if(e.skipped) st='已跳过';
      else if(e.error) st='计算失败';
      else if(e.done) st='已完成';
      const cls=e.error?' style="color:var(--danger)"':(e.skipped?' style="color:var(--warn)"':'');
      return `<div class="fileitem"><span>📄</span><span class="fn" data-no-i18n title="${esc(e.name)}">${esc(e.name)}</span><span class="sz" data-no-i18n>${fmtSize(e.size)}</span><span class="sz"${cls}>${st}</span><button class="x" data-x="${i}" type="button" aria-label="移除">✕</button></div>`;
    }).join('');
    $$('[data-x]',list).forEach(b=>b.onclick=()=>{
      entries.splice(+b.dataset.x,1);
      renderList(); renderOut();
    });
  }

  function normExpected(v){
    let s=String(v||'').trim().toLowerCase().replace(/\s+/g,'');
    s=s.replace(/^(sha-?(?:1|256|384|512)|md5)\s*[:：]\s*/,'');
    return /^[0-9a-f]{32,128}$/.test(s)?s:'';
  }

  function renderOut(){
    const exp=normExpected(expectInput.value);
    const done=entries.filter(e=>e.done);
    if(!done.length){ out.innerHTML=''; vis(outPanel,false); return; }
    vis(outPanel,true);
    out.innerHTML=done.map(e=>{
      const head=`<div class="meta-card-h"><b><span class="media-ic">📄</span><span data-no-i18n>${esc(e.name)}</span></b><span data-no-i18n>${fmtSize(e.size)}</span></div>`;
      if(e.skipped) return `<div class="meta-card">${head}<div class="note" style="margin:10px 0 0;color:var(--warn);background:color-mix(in srgb,var(--warn) 9%,transparent)">⚠️ 文件超过 512 MB，已跳过</div></div>`;
      if(e.error) return `<div class="meta-card">${head}<div class="note" style="margin:10px 0 0;color:var(--danger);background:color-mix(in srgb,var(--danger) 9%,transparent)"><span>❌ 计算失败：</span><span>${esc(e.error)}</span></div></div>`;
      const rows=(e.order||[]).filter(a=>e.hashes[a]).map(a=>`<div class="meta-row"><span class="meta-k">${a}</span><span class="meta-v" data-no-i18n>${e.hashes[a]}</span><span class="meta-b"><button class="btn sm" type="button" data-cp="${a}" data-i="${entries.indexOf(e)}">复制</button></span></div>`).join('');
      let verdict='';
      if(exp){
        const hit=(e.order||[]).find(a=>e.hashes[a]===exp);
        verdict=hit
          ? `<div class="note privacy" style="margin:10px 0 0;padding:8px 11px">✅ 校验通过：与期望值一致 <b data-no-i18n>(${hit})</b></div>`
          : `<div class="note" style="margin:10px 0 0;padding:8px 11px;color:var(--danger);background:color-mix(in srgb,var(--danger) 9%,transparent)">❌ 校验失败：与期望值不一致</div>`;
      }
      return `<div class="meta-card">${head}<div style="margin-top:8px">${rows||'<div class="ai-empty">未选择哈希算法</div>'}</div>${verdict}</div>`;
    }).join('');
    $$('[data-cp]',out).forEach(b=>b.onclick=()=>{
      const e=entries[+b.dataset.i]; if(!e) return;
      copyText(e.hashes[b.dataset.cp],b.dataset.cp+' 已复制');
    });
  }

  async function runAll(){
    const token=++runToken;
    const algs=selectedAlgs();
    entries.forEach(e=>{ e.done=false; e.running=false; e.hashes={}; e.error=''; e.skipped=false; e.order=algs.slice(); });
    renderList(); renderOut();
    if(!entries.length) return;
    if(!algs.length){ toast('请至少选择一种哈希算法'); return; }
    if(!window.crypto||!crypto.subtle){
      entries.forEach(e=>{ e.error='当前环境不支持 Web Crypto，请通过 HTTPS 或 localhost 访问'; e.done=true; });
      renderList(); renderOut(); return;
    }
    for(const e of entries){
      if(token!==runToken) return;
      if(e.size>HASH_LIMIT){ e.skipped=true; e.done=true; renderList(); renderOut(); continue; }
      e.running=true; renderList();
      try{
        const buf=await e.file.arrayBuffer();
        if(token!==runToken) return;
        for(const a of algs){
          if(token!==runToken) return;
          e.hashes[a]=a==='MD5'?md5Hex(new Uint8Array(buf)):bufToHex(await crypto.subtle.digest(a,buf));
        }
      }catch(err){
        e.error=(err&&err.message)?err.message:String(err);
      }
      e.running=false; e.done=true;
      if(token!==runToken) return;
      renderList(); renderOut();
    }
  }

  function addFiles(files){
    const list=files.filter(f=>f&&typeof f.size==='number');
    if(!list.length) return;
    list.forEach(f=>entries.push({file:f,name:f.name,size:f.size,hashes:{},done:false,running:false,error:'',skipped:false,order:[]}));
    runAll();
  }
  L.bindDrop(drop,input,addFiles);
  $$('[data-alg]',root).forEach(c=>c.addEventListener('change',()=>{
    if(selectedAlgs().length===0){ toast('请至少选择一种哈希算法'); c.checked=true; return; }
    runAll();
  }));
  expectInput.addEventListener('input',renderOut);
  clearBtn.onclick=()=>{ runToken++; entries=[]; expectInput.value=''; renderList(); renderOut(); };
});

/* ============================================================
 * 字数统计
 * ============================================================ */
const WC_STATS=[
  {id:'chars',label:'字符数（含空格）'},
  {id:'charsNoSpace',label:'字符数（不含空格）'},
  {id:'cjk',label:'汉字数'},
  {id:'words',label:'英文 / 数字单词'},
  {id:'lines',label:'行数'},
  {id:'nonEmptyLines',label:'非空行'},
  {id:'paragraphs',label:'段落数'},
  {id:'sentences',label:'句子数'},
  {id:'unique',label:'去重字符数'},
  {id:'bytes',label:'UTF-8 字节数'},
];
function wcCount(text){
  const cps=[...text];
  const chars=cps.length;
  let noSpace=0;
  for(const c of cps) if(!/\s/.test(c)) noSpace++;
  const cjk=(text.match(/[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/g)||[]).length;
  const words=(text.match(/[A-Za-z0-9]+(?:[.'’\-][A-Za-z0-9]+)*/g)||[]).length;
  const rows=text===''?[]:text.split(/\r\n|\r|\n/);
  const lines=rows.length;
  const nonEmptyLines=rows.filter(l=>l.trim()!=='').length;
  const trimmed=text.trim();
  const paragraphs=trimmed===''?0:trimmed.split(/\n\s*\n/).filter(p=>p.trim()!=='').length;
  const sentences=text.split(/[.!?。！？…]+/).filter(s=>s.trim()!=='').length;
  const uniq=new Set(cps.filter(c=>!/\s/.test(c))).size;
  const bytes=new TextEncoder().encode(text).length;
  return {chars,charsNoSpace:noSpace,cjk,words,lines,nonEmptyLines,paragraphs,sentences,unique:uniq,bytes};
}
L.register('text-wordcount', root=>{
  root.innerHTML=`
    <div class="panel">
      <h2><span class="n">1</span>输入文本</h2>
      <textarea id="in" placeholder="粘贴或输入要统计的文本，结果实时更新" style="min-height:200px"></textarea>
      <div class="btn-row">
        <button class="btn" id="clr" type="button">清空</button>
        <button class="btn" id="copy" type="button">📋 复制统计</button>
      </div>
    </div>
    <div class="panel">
      <h2><span class="n">2</span>统计结果</h2>
      <div class="stat-grid" id="stats"></div>
      <div class="hint" id="rt"><span>预计阅读时长：</span><b id="rtVal">0 秒</b></div>
    </div>`;
  const inp=$('#in',root), statsEl=$('#stats',root), rtVal=$('#rtVal',root);
  statsEl.innerHTML=WC_STATS.map(s=>`<div class="stat-card"><b id="st-${s.id}" data-no-i18n>0</b><span>${s.label}</span></div>`).join('');
  const cells={};
  WC_STATS.forEach(s=>{ cells[s.id]=$('#st-'+s.id,root); });
  let last=null;
  function fmtTime(secs){
    if(secs<60) return secs+' 秒';
    return Math.floor(secs/60)+' 分 '+(secs%60)+' 秒';
  }
  function update(){
    const text=inp.value;
    const c=wcCount(text); last=c;
    WC_STATS.forEach(s=>{ cells[s.id].textContent=String(c[s.id]); });
    const secs=Math.round(c.cjk/300*60+c.words/200*60);
    rtVal.textContent=fmtTime(text.trim()===''?0:Math.max(secs,1));
  }
  inp.addEventListener('input',update);
  update();
  $('#clr',root).onclick=()=>{ inp.value=''; update(); inp.focus(); };
  $('#copy',root).onclick=()=>{
    if(!last||inp.value===''){ toast('请先输入文本'); return; }
    const rows=[T('字数统计'),...WC_STATS.map(s=>T(s.label)+'：'+last[s.id]),T('预计阅读时长')+'：'+rtVal.textContent];
    copyText(rows.join('\n'));
  };
});

/* ============================================================
 * 文本去重排序
 * ============================================================ */
L.register('text-dedupe', root=>{
  root.innerHTML=`
    <div class="panel">
      <h2><span class="n">1</span>输入文本</h2>
      <textarea id="in" placeholder="每行一条内容，例如待去重的关键词、邮箱或链接" style="min-height:170px"></textarea>
    </div>
    <div class="panel">
      <h2><span class="n">2</span>处理选项</h2>
      <div class="vf-checks">
        <label class="vf-check"><input type="checkbox" id="optDedupe" checked>去重</label>
        <label class="vf-check"><input type="checkbox" id="optEmpty" checked>去除空行</label>
        <label class="vf-check"><input type="checkbox" id="optTrim" checked>去除首尾空白</label>
        <label class="vf-check"><input type="checkbox" id="optCase">忽略大小写</label>
      </div>
      <div class="row narrow" style="margin-top:14px">
        <div class="field-wrap" style="margin-bottom:0">
          <label class="field" for="sortMode">排序方式</label>
          <select id="sortMode">
            <option value="keep">保持原始顺序</option>
            <option value="asc">升序（A → Z）</option>
            <option value="desc">降序（Z → A）</option>
            <option value="lenAsc">按长度升序</option>
            <option value="lenDesc">按长度降序</option>
          </select>
        </div>
      </div>
      <div class="btn-row" style="margin-top:16px">
        <button class="btn primary" id="run" type="button">处理</button>
        <button class="btn" id="clr" type="button">清空</button>
      </div>
    </div>
    <div class="panel">
      <h2><span class="n">3</span>处理结果</h2>
      <textarea id="out" readonly placeholder="结果将显示在这里" style="min-height:190px"></textarea>
      <div class="hint" id="stat"></div>
      <div class="btn-row">
        <button class="btn" id="copy" type="button">📋 复制结果</button>
        <button class="btn" id="dl" type="button">⬇️ 下载 .txt</button>
      </div>
    </div>`;
  const inp=$('#in',root), out=$('#out',root), stat=$('#stat',root);
  const optDedupe=$('#optDedupe',root), optEmpty=$('#optEmpty',root), optTrim=$('#optTrim',root), optCase=$('#optCase',root), sortMode=$('#sortMode',root);
  let hasResult=false;
  const cmp=(a,b,caseInsensitive,numeric)=>{
    try{ return a.localeCompare(b,undefined,{numeric:!!numeric,sensitivity:caseInsensitive?'base':'variant'}); }
    catch(e){ return a<b?-1:(a>b?1:0); }
  };
  function run(){
    const raw=inp.value;
    let lines=raw===''?[]:raw.split(/\r\n|\r|\n/);
    const before=lines.length;
    const trim=optTrim.checked;
    if(trim) lines=lines.map(l=>l.trim());
    let removedEmpty=0;
    if(optEmpty.checked){
      const kept=[];
      for(const l of lines){ if(l==='') removedEmpty++; else kept.push(l); }
      lines=kept;
    }
    let removedDup=0;
    const ignoreCase=optCase.checked;
    if(optDedupe.checked){
      const seen=new Set(), kept=[];
      for(const l of lines){
        const k=ignoreCase?l.toLowerCase():l;
        if(seen.has(k)){ removedDup++; continue; }
        seen.add(k); kept.push(l);
      }
      lines=kept;
    }
    const mode=sortMode.value;
    const byLen=(a,b)=>[...a].length-[...b].length;
    if(mode==='asc') lines.sort((a,b)=>cmp(a,b,ignoreCase,true));
    else if(mode==='desc') lines.sort((a,b)=>cmp(b,a,ignoreCase,true));
    else if(mode==='lenAsc') lines.sort((a,b)=>byLen(a,b)||cmp(a,b,ignoreCase,true));
    else if(mode==='lenDesc') lines.sort((a,b)=>byLen(b,a)||cmp(a,b,ignoreCase,true));
    out.value=lines.join('\n');
    hasResult=true;
    stat.innerHTML=`<span>原始 </span><b data-no-i18n>${before}</b><span> 行 → 输出 </span><b data-no-i18n>${lines.length}</b><span> 行 · 移除重复 </span><b data-no-i18n>${removedDup}</b><span> 行 · 移除空行 </span><b data-no-i18n>${removedEmpty}</b><span> 行</span>`;
    if(!raw) toast('请先输入文本');
  }
  $('#run',root).onclick=run;
  $('#clr',root).onclick=()=>{ inp.value=''; out.value=''; stat.innerHTML=''; hasResult=false; inp.focus(); };
  $('#copy',root).onclick=()=>{
    if(!hasResult||out.value===''){ toast('没有可复制的结果'); return; }
    copyText(out.value);
  };
  $('#dl',root).onclick=()=>{
    if(!hasResult||out.value===''){ toast('没有可下载的结果'); return; }
    download(new Blob([out.value],{type:'text/plain;charset=utf-8'}),'dedupe.txt');
  };
});

/* ============================================================
 * 文本加密（AES-256-GCM + PBKDF2-SHA256）
 * ============================================================ */
const ENC_PREFIX='LTENC1.';
const ENC_ITER=250000;
function b64enc(u8){
  let s=''; const CH=0x8000;
  for(let i=0;i<u8.length;i+=CH) s+=String.fromCharCode.apply(null,u8.subarray(i,i+CH));
  return btoa(s);
}
function b64dec(str){
  const bin=atob(String(str).replace(/\s+/g,''));
  const u8=new Uint8Array(bin.length);
  for(let i=0;i<bin.length;i++) u8[i]=bin.charCodeAt(i);
  return u8;
}
function needCrypto(){
  if(!window.crypto||!crypto.subtle||!crypto.getRandomValues) throw new Error('当前环境不支持 Web Crypto，请通过 HTTPS 或 localhost 访问');
}
async function deriveAesKey(pwd,salt,usage){
  const base=await crypto.subtle.importKey('raw',new TextEncoder().encode(pwd),'PBKDF2',false,['deriveKey']);
  return crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:ENC_ITER,hash:'SHA-256'},base,{name:'AES-GCM',length:256},false,[usage]);
}
async function encryptText(plain,pwd){
  needCrypto();
  const salt=crypto.getRandomValues(new Uint8Array(16));
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const key=await deriveAesKey(pwd,salt,'encrypt');
  const ct=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv},key,new TextEncoder().encode(plain)));
  const all=new Uint8Array(16+12+ct.length);
  all.set(salt,0); all.set(iv,16); all.set(ct,28);
  return ENC_PREFIX+b64enc(all);
}
async function decryptText(cipher,pwd){
  needCrypto();
  const s=String(cipher||'').trim();
  if(!s.startsWith(ENC_PREFIX)) throw new Error('密文格式不正确：应为 LTENC1. 开头的文本');
  let raw;
  try{ raw=b64dec(s.slice(ENC_PREFIX.length)); }catch(e){ throw new Error('密文已损坏：Base64 解码失败'); }
  if(raw.length<29) throw new Error('密文已损坏：长度不足');
  const salt=raw.slice(0,16), iv=raw.slice(16,28), ct=raw.slice(28);
  const key=await deriveAesKey(pwd,salt,'decrypt');
  let pt;
  try{ pt=await crypto.subtle.decrypt({name:'AES-GCM',iv},key,ct); }
  catch(e){ throw new Error('密码错误或密文已损坏'); }
  return new TextDecoder().decode(pt);
}
L.register('text-encrypt', root=>{
  let mode='enc', busy=false, hasResult=false;
  root.innerHTML=`
    <div class="panel">
      <h2><span class="n">1</span>输入内容</h2>
      <div class="rec-modes" style="margin-bottom:12px">
        <button class="rec-mode active" id="mEnc" type="button">🔒 加密</button>
        <button class="rec-mode" id="mDec" type="button">🔓 解密</button>
      </div>
      <textarea id="in" placeholder="输入要加密的文本，或粘贴 LTENC1. 开头的密文"></textarea>
      <div class="field-wrap" style="margin-top:14px">
        <label class="field" for="pwd">密码</label>
        <input type="password" id="pwd" autocomplete="new-password" spellcheck="false" placeholder="输入密码，不会保存或上传">
      </div>
      <div class="btn-row">
        <button class="btn primary" id="run" type="button">加密</button>
        <button class="btn" id="clr" type="button">清空</button>
      </div>
    </div>
    <div class="panel">
      <h2><span class="n">2</span>结果</h2>
      <div id="err"></div>
      <textarea id="out" readonly placeholder="结果将显示在这里" style="min-height:120px"></textarea>
      <div class="hint" id="stat"></div>
      <div class="btn-row">
        <button class="btn" id="copy" type="button">📋 复制结果</button>
        <button class="btn" id="dl" type="button">⬇️ 下载 .txt</button>
      </div>
      <div class="hint">加密算法为 AES-256-GCM，密钥由密码经 PBKDF2-HMAC-SHA256（250,000 次迭代）与本机随机盐派生，每次加密都会生成新的随机盐与 IV。密文以 LTENC1. 开头，只有密码才能还原；密码不会被保存或上传，忘记密码将无法解密。</div>
    </div>`;
  const inp=$('#in',root), pwd=$('#pwd',root), out=$('#out',root), stat=$('#stat',root), errBox=$('#err',root);
  const runBtn=$('#run',root), mEnc=$('#mEnc',root), mDec=$('#mDec',root);
  function setMode(next){
    if(busy) return;
    mode=next;
    mEnc.classList.toggle('active',mode==='enc');
    mDec.classList.toggle('active',mode==='dec');
    runBtn.textContent=mode==='enc'?'加密':'解密';
    out.value=''; stat.innerHTML=''; errBox.innerHTML=''; hasResult=false;
  }
  mEnc.onclick=()=>setMode('enc');
  mDec.onclick=()=>setMode('dec');
  function showError(msg){
    errBox.innerHTML=`<div class="note" style="color:var(--danger);background:color-mix(in srgb,var(--danger) 9%,transparent)"><span>❌ 操作失败：</span><span>${esc(msg)}</span></div>`;
  }
  runBtn.onclick=async()=>{
    if(busy) return;
    const text=inp.value, pass=pwd.value;
    errBox.innerHTML=''; stat.innerHTML='';
    if(!text.trim()){ toast(mode==='enc'?'请输入要加密的文本':'请输入要解密的密文'); return; }
    if(!pass){ toast('请输入密码'); return; }
    busy=true; runBtn.disabled=true;
    const label=runBtn.textContent; runBtn.textContent='处理中…';
    try{
      if(mode==='enc'){
        const cipher=await encryptText(text,pass);
        out.value=cipher; hasResult=true;
        stat.innerHTML=`<span>✅ 加密完成 · 明文 </span><b data-no-i18n>${[...text].length}</b><span> 字符 → 密文 </span><b data-no-i18n>${cipher.length}</b><span> 字符</span>`;
      }else{
        const plain=await decryptText(text,pass);
        out.value=plain; hasResult=true;
        stat.innerHTML=`<span>✅ 解密完成 · 已还原 </span><b data-no-i18n>${[...plain].length}</b><span> 字符</span>`;
      }
    }catch(err){
      out.value=''; hasResult=false;
      showError((err&&err.message)?err.message:String(err));
    }finally{
      busy=false; runBtn.disabled=false; runBtn.textContent=label;
    }
  };
  $('#clr',root).onclick=()=>{ if(busy) return; inp.value=''; pwd.value=''; out.value=''; stat.innerHTML=''; errBox.innerHTML=''; hasResult=false; };
  $('#copy',root).onclick=()=>{ if(!hasResult){ toast('没有可复制的结果'); return; } copyText(out.value); };
  $('#dl',root).onclick=()=>{
    if(!hasResult){ toast('没有可下载的结果'); return; }
    download(new Blob([out.value],{type:'text/plain;charset=utf-8'}),mode==='enc'?'encrypted.txt':'decrypted.txt');
  };
});
})();
