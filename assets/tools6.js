/* LocalTools · 扩展程序员工具（全部浏览器本地运行，零上传） */
(function(){
'use strict';
const L=window.LT;
const {$,$$,esc,toast,download}=L;
const copy=async(text,msg)=>{try{await navigator.clipboard.writeText(text);toast(msg||'已复制');}catch(e){toast('复制失败，请手动选择文本');}};
function show(out,text){const el=$(out);if(!el)return;el.textContent=text;el.classList.remove('empty');}
function clearOut(out,ph){const el=$(out);if(!el)return;el.textContent=ph||'结果将显示在这里';el.classList.add('empty');}
function errBox(res,msg){$(res).innerHTML=`<div class="note" style="color:var(--danger);background:color-mix(in srgb,var(--danger) 9%,transparent)">⚠️ ${esc(msg)}</div>`;}
const pad=n=>String(n).padStart(2,'0');
function fmtDate(d){
  return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}
function b64urlDecode(s){
  let b=s.replace(/-/g,'+').replace(/_/g,'/');while(b.length%4)b+='=';
  return new TextDecoder().decode(Uint8Array.from(atob(b),c=>c.charCodeAt(0)));
}

/* ============ 时间戳转换 ============ */
L.register('dev-timestamp',root=>{
  root.innerHTML=`
    <div class="panel"><h2><span class="n">1</span>输入时间戳或日期</h2>
      <input type="text" id="in" placeholder="输入秒级或毫秒级时间戳，如 1766480000 或 2026-12-23 12:00:00">
      <div class="btn-row" style="margin-top:12px">
        <button class="btn primary" id="run">转换</button>
        <button class="btn" id="now">填入当前时间</button>
      </div>
    </div>
    <div class="panel"><h2><span class="n">2</span>转换结果</h2><div id="res"><div class="empty">结果将显示在这里</div></div></div>`;
  function render(val){
    const raw=String(val).trim(),res=$('#res',root);
    if(!raw){res.innerHTML='<div class="empty">结果将显示在这里</div>';return;}
    let d=null,ms=null;
    if(/^\d{10,13}$/.test(raw)){
      ms=raw.length<=10?+raw*1000:+raw;
      d=new Date(ms);
    }else{
      const s=raw.replace(/-/g,'/');
      d=new Date(s);
      if(!isNaN(d.getTime()))ms=d.getTime();
    }
    if(!d||isNaN(d.getTime())){errBox('#res','无法解析，请检查输入格式');return;}
    const utc=`${d.getUTCFullYear()}-${pad(d.getUTCMonth()+1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())} UTC`;
    const rows=[
      ['本地时间',fmtDate(d)],['UTC 时间',utc],['ISO 8601',d.toISOString()],
      ['秒级时间戳',String(Math.floor(ms/1000))],['毫秒级时间戳',String(ms)],
      ['相对现在',relTime(ms)]
    ];
    res.innerHTML=`<div class="filelist">${rows.map(([k,v])=>`<div class="fileitem" style="align-items:flex-start"><span class="fn" style="flex:0 0 110px;font-weight:600">${k}</span><code style="flex:1;word-break:break-all;font-family:var(--mono);font-size:12px;color:var(--text-2)">${esc(v)}</code><button class="btn sm" data-c="${esc(v)}">复制</button></div>`).join('')}</div>`;
    $$('[data-c]',res).forEach(b=>b.onclick=()=>copy(b.dataset.c));
  }
  function relTime(ms){
    const diff=Date.now()-ms,abs=Math.abs(diff),future=diff<0;
    const units=[['天',86400000],['小时',3600000],['分钟',60000],['秒',1000]];
    if(abs<1000)return '刚刚';
    for(const [u,n] of units)if(abs>=n)return `${future?'':'约 '}${Math.floor(abs/n)} ${u}${future?'后':'前'}`;
    return '';
  }
  $('#run',root).onclick=()=>render($('#in',root).value);
  $('#now',root).onclick=()=>{const now=Date.now();$('#in',root).value=String(now);render(now);};
  $('#in',root).oninput=e=>render(e.target.value);
  render(String(Math.floor(Date.now()/1000)));
  $('#in',root).value=String(Math.floor(Date.now()/1000));
});

/* ============ URL 编解码与参数解析 ============ */
L.register('dev-url',root=>{
  root.innerHTML=`
    <div class="panel"><h2><span class="n">1</span>输入 URL 或文本</h2>
      <textarea id="in" placeholder="粘贴 URL 或需要编码/解码的文本" style="min-height:80px"></textarea>
      <div class="btn-row" style="margin-top:12px">
        <button class="btn primary" id="enc">encodeURIComponent</button>
        <button class="btn" id="dec">decodeURIComponent</button>
        <button class="btn" id="encfull">encodeURI</button>
        <button class="btn" id="decfull">decodeURI</button>
      </div>
    </div>
    <div class="panel"><h2><span class="n">2</span>结果</h2>
      <div class="result-box"><pre id="out" class="empty">结果将显示在这里</pre></div>
      <div class="btn-row" style="margin-top:12px"><button class="btn" id="copy">📋 复制结果</button></div>
    </div>
    <div class="panel" id="paramPanel" style="display:none"><h2><span class="n">3</span>查询参数</h2><div id="params"></div></div>`;
  const inp=$('#in',root);
  function apply(fn){
    try{show('#out',fn(inp.value));}catch(e){toast('处理失败：'+e.message);}
  }
  function parseParams(val){
    const panel=$('#paramPanel',root),box=$('#params',root);
    try{
      const u=new URL(val.trim()),entries=[...u.searchParams.entries()];
      if(!entries.length){panel.style.display='none';return;}
      panel.style.display='block';
      box.innerHTML=`<div class="filelist">${entries.map(([k,v])=>`<div class="fileitem"><span class="fn" style="flex:0 0 140px;font-weight:600">${esc(k)}</span><code style="flex:1;word-break:break-all;font-family:var(--mono);font-size:12px;color:var(--text-2)">${esc(v)}</code><button class="btn sm" data-c="${esc(v)}">复制</button></div>`).join('')}</div>`;
      $$('[data-c]',box).forEach(b=>b.onclick=()=>copy(b.dataset.c));
    }catch(e){panel.style.display='none';}
  }
  inp.oninput=e=>parseParams(e.target.value);
  $('#enc',root).onclick=()=>apply(encodeURIComponent);
  $('#dec',root).onclick=()=>apply(decodeURIComponent);
  $('#encfull',root).onclick=()=>apply(encodeURI);
  $('#decfull',root).onclick=()=>apply(decodeURI);
  $('#copy',root).onclick=()=>{const o=$('#out',root);if(!o.classList.contains('empty'))copy(o.textContent);};
});

/* ============ 正则测试器 ============ */
L.register('dev-regex',root=>{
  const presets=[
    ['自定义',''],['邮箱','^[\\w.+-]+@[\\w-]+(\\.[\\w-]+)+$'],
    ['中国大陆手机号','^1[3-9]\\d{9}$'],['IPv4','^(?:(?:25[0-5]|2[0-4]\\d|1?\\d?\\d)\\.){3}(?:25[0-5]|2[0-4]\\d|1?\\d?\\d)$'],
    ['网址 URL','https?:\\/\\/[^\\s]+'],['日期 YYYY-MM-DD','\\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\\d|3[01])'],
    ['HEX 颜色','#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})\\b'],['18 位身份证','^[1-9]\\d{5}(?:19|20)\\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\\d|3[01])\\d{3}[\\dXx]$']
  ];
  root.innerHTML=`
    <div class="panel"><h2><span class="n">1</span>正则表达式</h2>
      <div class="row">
        <div class="field-wrap" style="flex:1 1 260px"><label class="field">预设</label>
          <select id="preset">${presets.map(([n,v])=>`<option value="${esc(v)}">${n}</option>`).join('')}</select>
        </div>
        <div class="field-wrap" style="flex:0 0 150px"><label class="field">标志 flags</label>
          <input type="text" id="flags" value="g" placeholder="g i m s u y">
        </div>
      </div>
      <label class="field">表达式（不含两侧 /）</label>
      <input type="text" id="pat" value="\\d+" placeholder="输入正则表达式">
      <label class="field" style="margin-top:14px">测试文本</label>
      <textarea id="text" placeholder="输入待匹配文本">订单 1001 共 3 件，金额 200 元；订单 1002 共 5 件。</textarea>
      <div id="err" class="hint" style="color:var(--danger)"></div>
    </div>
    <div class="panel"><h2><span class="n">2</span>匹配结果</h2>
      <div id="summary" class="hint" style="margin-bottom:10px"></div>
      <div class="result-box" id="hl" style="white-space:pre-wrap;word-break:break-word;font-size:13px;line-height:1.7"></div>
      <div id="groups" style="margin-top:14px"></div>
    </div>`;
  function run(){
    const pat=$('#pat',root).value, flags=$('#flags',root).value.replace(/[^gimsuy]/g,''), text=$('#text',root).value;
    const err=$('#err',root),hl=$('#hl',root),sum=$('#summary',root),groups=$('#groups',root);
    if(!pat){err.textContent='';hl.textContent=text;sum.textContent='';groups.innerHTML='';return;}
    let re;
    try{re=new RegExp(pat,flags);err.textContent='';}
    catch(e){err.textContent='正则语法错误：'+e.message;hl.textContent=text;sum.textContent='';groups.innerHTML='';return;}
    const g=new RegExp(pat,flags.includes('g')?flags:flags+'g');
    let m,count=0,last=0,html='',rows=[];
    while((m=g.exec(text))!==null){
      if(m[0].length===0){g.lastIndex++;continue;}
      html+=esc(text.slice(last,m.index))+'<mark>'+esc(m[0])+'</mark>';
      last=m.index+m[0].length;count++;
      if(rows.length<100)rows.push(m);
      if(count>2000){html+=esc(text.slice(last));break;}
    }
    html+=esc(text.slice(last));
    hl.innerHTML=html;
    sum.textContent=`匹配 ${count} 处${count>2000?'（已高亮前 2000 处）':''}`;
    const cap=rows.filter(m=>m.length>1);
    groups.innerHTML=cap.length?`<div class="hint" style="margin-bottom:6px">捕获组（前 ${cap.length} 条）</div><div class="filelist">${cap.slice(0,50).map((m,i)=>`<div class="fileitem"><span class="fn" style="flex:0 0 40px">#${i+1}</span><code style="flex:1;word-break:break-all;font-family:var(--mono);font-size:12px;color:var(--text-2)">${m.slice(1).map((x,k)=>`$${k+1}: ${x===undefined?'(未匹配)':x}`).join('  |  ')}</code></div>`).join('')}</div>`:'';
  }
  $('#preset',root).onchange=e=>{$('#pat',root).value=e.target.value;run();};
  ['#pat','#flags','#text'].forEach(s=>$(s,root).oninput=run);
  run();
});

/* ============ 文本 Diff 对比 ============ */
L.register('dev-diff',root=>{
  root.innerHTML=`
    <div class="panel"><h2><span class="n">1</span>输入两段文本</h2>
      <div class="row">
        <div class="field-wrap"><label class="field">原始文本</label><textarea id="a" placeholder="粘贴原始内容" style="min-height:140px"></textarea></div>
        <div class="field-wrap"><label class="field">修改后</label><textarea id="b" placeholder="粘贴修改后的内容" style="min-height:140px"></textarea></div>
      </div>
      <div class="switch"><input type="checkbox" id="ic"> 忽略大小写</div>
      <div class="switch" style="margin-left:18px"><input type="checkbox" id="iw"> 忽略行首尾空白</div>
      <div class="btn-row" style="margin-top:12px"><button class="btn primary" id="run">开始对比</button></div>
    </div>
    <div class="panel"><h2><span class="n">2</span>差异结果</h2><div id="stat" class="hint" style="margin-bottom:10px"></div><div id="res"><div class="empty">对比结果将显示在这里</div></div></div>`;
  function lcs(a,b){
    const n=a.length,m=b.length;
    const dp=Array.from({length:n+1},()=>new Uint16Array(m+1));
    for(let i=n-1;i>=0;i--)for(let j=m-1;j>=0;j--)
      dp[i][j]=a[i]===b[j]?dp[i+1][j+1]+1:Math.max(dp[i+1][j],dp[i][j+1]);
    const out=[];let i=0,j=0;
    while(i<n&&j<m){
      if(a[i]===b[j]){out.push({t:'=',v:a[i]});i++;j++;}
      else if(dp[i+1][j]>=dp[i][j+1]){out.push({t:'-',v:a[i]});i++;}
      else{out.push({t:'+',v:b[j]});j++;}
    }
    while(i<n)out.push({t:'-',v:a[i++]});
    while(j<m)out.push({t:'+',v:b[j++]});
    return out;
  }
  $('#run',root).onclick=()=>{
    const ic=$('#ic',root).checked, iw=$('#iw',root).checked;
    const norm=s=>s.replace(/\r\n?/g,'\n').split('\n').map(l=>iw?l.trim():l);
    let A=norm($('#a',root).value),B=norm($('#b',root).value);
    if(ic){A=A.map(s=>s.toLowerCase());B=B.map(s=>s.toLowerCase());}
    if(A.length>1200||B.length>1200){toast('文本较长，已截取前 1200 行');A=A.slice(0,1200);B=B.slice(0,1200);}
    const diff=lcs(A,B);
    const add=diff.filter(x=>x.t==='+').length,del=diff.filter(x=>x.t==='-').length;
    $('#stat',root).textContent=`新增 ${add} 行 · 删除 ${del} 行 · 相同 ${diff.length-add-del} 行`;
    $('#res',root).innerHTML=`<div class="diff-out">${diff.map(x=>`<div class="diff-l ${x.t==='+'?'add':x.t==='-'?'del':'eq'}">${x.t==='+'?'+':x.t==='-'?'-':' '} ${esc(x.v||' ')}</div>`).join('')}</div>`;
  };
});

/* ============ JWT 解码 ============ */
L.register('dev-jwt',root=>{
  root.innerHTML=`
    <div class="panel"><h2><span class="n">1</span>粘贴 JWT</h2>
      <textarea id="in" placeholder="eyJhbGciOiJIUzI1NiIs..." style="min-height:80px;font-size:12px"></textarea>
      <div class="btn-row" style="margin-top:12px"><button class="btn primary" id="run">解码</button></div>
      <div class="hint" style="margin-top:8px">仅在本地解码 Base64URL，不校验签名，请勿在此处理真实生产令牌。</div>
    </div>
    <div class="panel"><h2><span class="n">2</span>解码结果</h2><div id="res"><div class="empty">结果将显示在这里</div></div></div>`;
  $('#run',root).onclick=()=>{
    const raw=$('#in',root).value.trim(),res=$('#res',root),parts=raw.split('.');
    if(parts.length<2){errBox('#res','不是有效的 JWT（至少需要 Header 与 Payload 两段）');return;}
    try{
      const head=JSON.parse(b64urlDecode(parts[0])),body=JSON.parse(b64urlDecode(parts[1]));
      const info=[];
      if(body.iat)info.push(`签发：${fmtDate(new Date(body.iat*1000))}`);
      if(body.exp){
        const exp=new Date(body.exp*1000),left=exp.getTime()-Date.now();
        info.push(`过期：${fmtDate(exp)}（${left>0?'剩余 '+Math.floor(left/60000)+' 分钟':'已过期'}）`);
      }
      res.innerHTML=`
        ${info.length?`<div class="note privacy" style="margin-bottom:12px">${info.map(esc).join('<br>')}</div>`:''}
        <div class="hint" style="margin-bottom:6px">Header</div>
        <div class="result-box"><pre>${esc(JSON.stringify(head,null,2))}</pre></div>
        <div class="hint" style="margin:14px 0 6px">Payload</div>
        <div class="result-box"><pre>${esc(JSON.stringify(body,null,2))}</pre></div>
        ${parts[2]?`<div class="hint" style="margin:14px 0 6px">Signature（未校验）</div><div class="result-box"><pre>${esc(parts[2])}</pre></div>`:''}
        <div class="btn-row" style="margin-top:12px"><button class="btn" id="cp">📋 复制 Payload JSON</button></div>`;
      $('#cp',root).onclick=()=>copy(JSON.stringify(body,null,2));
    }catch(e){errBox('#res','解码失败：'+e.message);}
  };
});

/* ============ 颜色转换 ============ */
L.register('dev-color',root=>{
  root.innerHTML=`
    <div class="panel"><h2><span class="n">1</span>输入颜色</h2>
      <div class="row">
        <div class="field-wrap" style="flex:1 1 240px"><label class="field">HEX / RGB / HSL</label>
          <input type="text" id="in" value="#2268eb" placeholder="#2268eb / rgb(34,104,235) / hsl(220,83%,53%)"></div>
        <div class="field-wrap" style="flex:0 0 80px"><label class="field">取色器</label>
          <input type="color" id="picker" value="#2268eb" style="width:100%;height:42px;padding:2px;cursor:pointer"></div>
      </div>
    </div>
    <div class="panel"><h2><span class="n">2</span>转换结果</h2>
      <div class="swatch" id="sw"></div>
      <div id="res" style="margin-top:14px"></div>
    </div>`;
  function parse(str){
    const s=str.trim().toLowerCase();
    let r,g,b;
    const hex=s.match(/^#?([0-9a-f]{3}|[0-9a-f]{6})$/);
    if(hex){
      let h=hex[1];if(h.length===3)h=[...h].map(c=>c+c).join('');
      r=parseInt(h.slice(0,2),16);g=parseInt(h.slice(2,4),16);b=parseInt(h.slice(4,6),16);
    }else{
      const rgb=s.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/);
      if(rgb){r=+rgb[1];g=+rgb[2];b=+rgb[3];}
      else{
        const hsl=s.match(/^hsla?\(\s*([\d.]+)\s*,\s*([\d.]+)%\s*,\s*([\d.]+)%/);
        if(hsl){const c=hslToRgb(+hsl[1],+hsl[2]/100,+hsl[3]/100);[r,g,b]=c;}
      }
    }
    if(r===undefined||[r,g,b].some(v=>v<0||v>255||isNaN(v)))return null;
    return [Math.round(r),Math.round(g),Math.round(b)];
  }
  function hslToRgb(h,s,l){
    const c=(1-Math.abs(2*l-1))*s,x=c*(1-Math.abs((h/60)%2-1)),m=l-c/2;
    let rgb;
    if(h<60)rgb=[c,x,0];else if(h<120)rgb=[x,c,0];else if(h<180)rgb=[0,c,x];
    else if(h<240)rgb=[0,x,c];else if(h<300)rgb=[x,0,c];else rgb=[c,0,x];
    return rgb.map(v=>(v+m)*255);
  }
  function rgbToHsl(r,g,b){
    r/=255;g/=255;b/=255;
    const max=Math.max(r,g,b),min=Math.min(r,g,b),d=max-min,l=(max+min)/2;
    let h=0,s=0;
    if(d){
      s=d/(1-Math.abs(2*l-1));
      if(max===r)h=((g-b)/d)%6*60;else if(max===g)h=((b-r)/d+2)*60;else h=((r-g)/d+4)*60;
      if(h<0)h+=360;
    }
    return [Math.round(h),Math.round(s*100),Math.round(l*100)];
  }
  function render(val){
    const rgb=parse(val);
    if(!rgb){$('#res',root).innerHTML='<div class="hint" style="color:var(--danger)">无法识别颜色格式</div>';return;}
    const [r,g,b]=rgb,hex='#'+[r,g,b].map(v=>v.toString(16).padStart(2,'0')).join('').toUpperCase();
    const [h,s,l]=rgbToHsl(r,g,b);
    $('#sw',root).style.background=hex;
    $('#picker',root).value=hex.toLowerCase();
    const rows=[
      ['HEX',hex],['RGB',`rgb(${r}, ${g}, ${b})`],['HSL',`hsl(${h}, ${s}%, ${l}%)`],
      ['RGBA',`rgba(${r}, ${g}, ${b}, 1)`],['CSS 变量',`--color: ${hex};`]
    ];
    $('#res',root).innerHTML=`<div class="filelist">${rows.map(([k,v])=>`<div class="fileitem"><span class="fn" style="flex:0 0 90px;font-weight:600">${k}</span><code style="flex:1;font-family:var(--mono);font-size:13px;color:var(--text-2)">${esc(v)}</code><button class="btn sm" data-c="${esc(v)}">复制</button></div>`).join('')}</div>`;
    $$('[data-c]',$('#res',root)).forEach(b=>b.onclick=()=>copy(b.dataset.c));
  }
  $('#in',root).oninput=e=>render(e.target.value);
  $('#picker',root).oninput=e=>{const v=e.target.value.toUpperCase();$('#in',root).value=v;render(v);};
  render('#2268eb');
});

/* ============ 安全随机 / 密码生成 ============ */
L.register('dev-random',root=>{
  root.innerHTML=`
    <div class="panel"><h2><span class="n">1</span>生成设置</h2>
      <div class="row">
        <div class="field-wrap"><label class="field">长度</label><input type="number" id="len" value="16" min="1" max="256"></div>
        <div class="field-wrap"><label class="field">数量</label><input type="number" id="num" value="5" min="1" max="100"></div>
      </div>
      <div class="switch"><input type="checkbox" id="low" checked> 小写 a-z</div>
      <div class="switch"><input type="checkbox" id="up" checked> 大写 A-Z</div>
      <div class="switch"><input type="checkbox" id="dig" checked> 数字 0-9</div>
      <div class="switch"><input type="checkbox" id="sym" checked> 符号 !@#$%^&*</div>
      <div class="switch" style="margin-top:8px"><input type="checkbox" id="ambig"> 包含易混淆字符 0O1lI</div>
      <div class="btn-row" style="margin-top:12px"><button class="btn primary" id="run">生成</button><button class="btn" id="copy">📋 复制全部</button></div>
    </div>
    <div class="panel"><h2><span class="n">2</span>结果</h2>
      <div class="hint" id="entropy" style="margin-bottom:10px"></div>
      <div class="result-box"><pre id="out" class="empty">结果将显示在这里</pre></div>
    </div>`;
  function securePick(pool,len){
    const max=256-(256%pool.length),out=[],buf=new Uint8Array(len*2);
    let i=0;
    while(out.length<len){
      crypto.getRandomValues(buf);
      for(const b of buf){if(b<max){out.push(pool[b%pool.length]);if(out.length===len)break;}}
    }
    return out.join('');
  }
  $('#run',root).onclick=()=>{
    let pool='';
    if($('#low',root).checked)pool+='abcdefghijklmnopqrstuvwxyz';
    if($('#up',root).checked)pool+='ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    if($('#dig',root).checked)pool+='0123456789';
    if($('#sym',root).checked)pool+='!@#$%^&*()-_=+[]{}';
    if(!$('#ambig',root).checked)pool=pool.replace(/[0O1lI]/g,'');
    if(!pool){toast('请至少选择一种字符集');return;}
    const len=Math.min(256,Math.max(1,+$('#len',root).value||16)),num=Math.min(100,Math.max(1,+$('#num',root).value||5));
    show('#out',Array.from({length:num},()=>securePick(pool,len)).join('\n'));
    $('#entropy',root).textContent=`字符池 ${pool.length} 个 · 单条熵约 ${(len*Math.log2(pool.length)).toFixed(1)} bit（Web Crypto 安全随机）`;
  };
  $('#copy',root).onclick=()=>{const o=$('#out',root);if(!o.classList.contains('empty'))copy(o.textContent);};
  $('#run',root).click();
});

/* ============ JSON 转 TypeScript 类型 ============ */
L.register('dev-json-to-ts',root=>{
  root.innerHTML=`
    <div class="panel"><h2><span class="n">1</span>输入 JSON</h2>
      <textarea id="in" placeholder='{"id": 1, "name": "张三", "tags": ["a"]}' style="min-height:140px"></textarea>
      <div class="row narrow" style="margin-top:12px"><div class="field-wrap"><label class="field">类型名称</label><input type="text" id="name" value="Root"></div></div>
      <div class="btn-row"><button class="btn primary" id="run">生成 TypeScript</button><button class="btn" id="copy">📋 复制</button></div>
    </div>
    <div class="panel"><h2><span class="n">2</span>结果</h2><div class="result-box"><pre id="out" class="empty">结果将显示在这里</pre></div></div>`;
  function typeOf(v,depth){
    if(v===null)return 'null';
    if(Array.isArray(v)){
      if(!v.length)return 'any[]';
      const types=[...new Set(v.map(x=>typeOf(x,depth+1)))];
      return types.length===1?`${types[0]}[]`:`(${types.join(' | ')})[]`;
    }
    if(typeof v==='object'){
      if(depth>6)return 'Record<string, any>';
      const lines=Object.entries(v).map(([k,x])=>`  ${/^[A-Za-z_$][\w$]*$/.test(k)?k:JSON.stringify(k)}: ${typeOf(x,depth+1)};`);
      return lines.length?`{\n${lines.join('\n')}\n}`:'Record<string, unknown>';
    }
    return typeof v;
  }
  $('#run',root).onclick=()=>{
    const name=($('#name',root).value.trim()||'Root').replace(/[^A-Za-z_$][\w$]*/g,'')||'Root';
    try{
      const data=JSON.parse($('#in',root).value);
      let out;
      if(Array.isArray(data)&&data.length&&data.every(x=>x&&typeof x==='object'&&!Array.isArray(x))){
        const merged={};for(const item of data)Object.assign(merged,item);
        out=`export interface ${name} ${typeOf(merged,0)}\n\nexport type ${name}List = ${name}[];`;
      }else if(data&&typeof data==='object'&&!Array.isArray(data)){
        out=`export interface ${name} ${typeOf(data,0)}`;
      }else{
        out=`export type ${name} = ${typeOf(data,0)};`;
      }
      show('#out',out);
    }catch(e){toast('JSON 解析失败：'+e.message);}
  };
  $('#copy',root).onclick=()=>{const o=$('#out',root);if(!o.classList.contains('empty'))copy(o.textContent);};
});

/* ============ HTML 实体转义 ============ */
L.register('dev-html-escape',root=>{
  root.innerHTML=`
    <div class="panel"><h2><span class="n">1</span>输入文本</h2>
      <textarea id="in" placeholder="输入 HTML 片段或普通文本"></textarea>
      <div class="btn-row" style="margin-top:12px">
        <button class="btn primary" id="enc">转义为 HTML 实体</button>
        <button class="btn" id="dec">反转义</button>
        <button class="btn" id="copy">📋 复制结果</button>
      </div>
    </div>
    <div class="panel"><h2><span class="n">2</span>结果</h2><div class="result-box"><pre id="out" class="empty">结果将显示在这里</pre></div></div>`;
  $('#enc',root).onclick=()=>show('#out',$('#in',root).value.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])));
  $('#dec',root).onclick=()=>{
    const t=document.createElement('textarea');t.innerHTML=$('#in',root).value;
    show('#out',t.value);
  };
  $('#copy',root).onclick=()=>{const o=$('#out',root);if(!o.classList.contains('empty'))copy(o.textContent);};
});

/* ============ 进制转换 ============ */
L.register('dev-base',root=>{
  root.innerHTML=`
    <div class="panel"><h2><span class="n">1</span>输入数字</h2>
      <div class="row">
        <div class="field-wrap"><label class="field">数字</label><input type="text" id="in" value="255" placeholder="如 255 / FF / 11111111"></div>
        <div class="field-wrap" style="flex:0 0 180px"><label class="field">源进制</label>
          <select id="base"><option value="10" selected>十进制 (10)</option><option value="2">二进制 (2)</option><option value="8">八进制 (8)</option><option value="16">十六进制 (16)</option><option value="36">Base36</option></select>
        </div>
      </div>
    </div>
    <div class="panel"><h2><span class="n">2</span>转换结果</h2><div id="res"><div class="empty">结果将显示在这里</div></div></div>`;
  function render(){
    const raw=$('#in',root).value.trim(),base=+$('#base',root).value,res=$('#res',root);
    if(!raw){res.innerHTML='<div class="empty">结果将显示在这里</div>';return;}
    const n=parseInt(raw,base);
    if(!Number.isSafeInteger(n)){errBox('#res','请输入安全整数范围内的有效数字');return;}
    const rows=[
      ['二进制',n.toString(2)],['八进制',n.toString(8)],['十进制',n.toString(10)],
      ['十六进制',n.toString(16).toUpperCase()],['Base36',n.toString(36).toUpperCase()],
      ['Unicode 字符',n>=0&&n<=0x10FFFF?String.fromCodePoint(n):'(不在码点范围)']
    ];
    res.innerHTML=`<div class="filelist">${rows.map(([k,v])=>`<div class="fileitem" style="align-items:flex-start"><span class="fn" style="flex:0 0 110px;font-weight:600">${k}</span><code style="flex:1;word-break:break-all;font-family:var(--mono);font-size:12px;color:var(--text-2)">${esc(v)}</code><button class="btn sm" data-c="${esc(v)}">复制</button></div>`).join('')}</div>`;
    $$('[data-c]',res).forEach(b=>b.onclick=()=>copy(b.dataset.c));
  }
  $('#in',root).oninput=render;
  $('#base',root).onchange=render;
  render();
});
})();
