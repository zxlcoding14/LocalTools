/* LocalTools · SVG 转 PNG/ICO / 命名风格转换 / SQL 格式化 / Cron 表达式解析
 * 纯前端实现，无 WASM；本文件最后加载并启动应用
 */
(function(){
'use strict';
const L=window.LT;
const {$,$$,esc,fmtSize,toast,dropHTML}=L;
const T=s=>(window.LT_I18N?window.LT_I18N.t(s):s);
const renderFileRows=L.renderFileRows;

/* ---------- 8. SVG 转 PNG / ICO ---------- */
function icoWrap(pngList){
  const count=pngList.length;
  const header=new Uint8Array(6+count*16);
  const dv=new DataView(header.buffer);
  dv.setUint16(0,0,true); dv.setUint16(2,1,true); dv.setUint16(4,count,true);
  let offset=header.length;
  pngList.forEach((item,i)=>{
    const o=6+i*16;
    header[o]=item.size>=256?0:item.size;
    header[o+1]=item.size>=256?0:item.size;
    header[o+2]=0; header[o+3]=0;
    dv.setUint16(o+4,1,true); dv.setUint16(o+6,32,true);
    dv.setUint32(o+8,item.bytes.length,true); dv.setUint32(o+12,offset,true);
    offset+=item.bytes.length;
  });
  const all=new Uint8Array(offset);
  all.set(header,0);
  let p=header.length;
  for(const it of pngList){ all.set(it.bytes,p); p+=it.bytes.length; }
  return new Blob([all],{type:'image/x-icon'});
}
async function renderSVG(svgText,size){
  const url=URL.createObjectURL(new Blob([svgText],{type:'image/svg+xml;charset=utf-8'}));
  try{
    const img=await L.loadImage(url);
    const c=document.createElement('canvas'); c.width=c.height=size;
    const ctx=c.getContext('2d'); ctx.clearRect(0,0,size,size);
    ctx.drawImage(img,0,0,size,size);
    const blob=await L.canvasToBlob(c,'image/png');
    c.width=c.height=0;
    return blob;
  }finally{ URL.revokeObjectURL(url); }
}
L.register('img-svg-ico',root=>{
  let files=[];
  root.innerHTML=`
    ${dropHTML(T('拖入 SVG 文件，或点击选择'),T('导出 PNG 或 Windows ICO 图标，支持批量'),'.svg,image/svg+xml')}
    <div class="filelist" id="list"></div>
    <div class="panel" id="ctrl" style="display:none;margin-top:18px">
      <h2><span class="n">1</span>${T('输出设置')}</h2>
      <div class="row">
        <div class="field-wrap"><label class="field">${T('输出格式')}</label><select id="fmt"><option value="png">PNG</option><option value="ico">${T('ICO（多尺寸）')}</option></select></div>
        <div class="field-wrap"><label class="field">${T('PNG 尺寸（px）')}</label><input type="number" id="size" value="512" min="16" max="4096"></div>
      </div>
      <div class="hint">${T('ICO 内置 16/32/48/64/128/256 像素 PNG 图标；SVG 引用的外部图片或字体受安全策略限制不会加载')}</div>
      <div class="btn-row"><button class="btn primary" id="run">${T('开始转换')}</button><button class="btn" id="clear">${T('清空')}</button></div>
      <div id="result"></div>
    </div>`;
  const input=$('#file',root),drop=$('#drop',root),list=$('#list',root),ctrl=$('#ctrl',root),res=$('#result',root);
  function renderList(){
    list.innerHTML=files.map((f,i)=>`<div class="fileitem"><span>🎨</span><span class="fn">${esc(f.name)}</span><span class="sz">${fmtSize(f.size)}</span><button class="x" data-i="${i}">✕</button></div>`).join('');
    $$('.x',list).forEach(b=>b.onclick=()=>{files.splice(+b.dataset.i,1);renderList();});
    ctrl.style.display=files.length?'block':'none';
  }
  L.bindDrop(drop,input,fs=>{
    const ok=fs.filter(f=>/\.svg$/i.test(f.name)||f.type==='image/svg+xml');
    if(ok.length) files=files.concat(ok);
    if(ok.length!==fs.length) toast(T('已跳过非 SVG 文件'));
    renderList();
  });
  $('#run',root).onclick=async()=>{
    if(!files.length) return;
    const fmt=$('#fmt',root).value, size=Math.min(4096,Math.max(16,parseInt($('#size',root).value,10)||512));
    const rows=[],failed=[];
    res.innerHTML=`<div class="empty">${T('处理中…')}</div>`;
    for(const f of files){
      try{
        const svg=await f.text();
        const base=f.name.replace(/\.[^.]+$/,'');
        if(fmt==='png'){
          rows.push({name:base+'.png',blob:await renderSVG(svg,size)});
        }else{
          const pngs=[];
          for(const s of [16,32,48,64,128,256]){
            pngs.push({size:s,bytes:new Uint8Array(await (await renderSVG(svg,s)).arrayBuffer())});
          }
          rows.push({name:base+'.ico',blob:icoWrap(pngs)});
        }
      }catch(e){ failed.push(`${f.name}: ${e.message||T('转换失败')}`); }
    }
    renderFileRows(res,rows,failed,T('图标转换结果')+'.zip',T('已完成 SVG 转换'));
  };
  $('#clear',root).onclick=()=>{files=[];renderList();res.innerHTML='';};
});

/* ---------- 9. 命名风格转换 ---------- */
const CASE_STYLES=[
  ['camel','camelCase'],['pascal','PascalCase'],['snake','snake_case'],
  ['upper','SCREAMING_SNAKE_CASE'],['kebab','kebab-case'],['title','Title Case'],['dot','dot.case']
];
function splitWords(line){
  return line.replace(/([a-z0-9])([A-Z])/g,'$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g,'$1 $2')
    .split(/[^\p{L}\p{N}]+/u).filter(Boolean).map(w=>w.toLowerCase());
}
function convertCase(words,style){
  if(!words.length) return '';
  switch(style){
    case 'camel': return words[0]+words.slice(1).map(w=>w[0].toUpperCase()+w.slice(1)).join('');
    case 'pascal': return words.map(w=>w[0].toUpperCase()+w.slice(1)).join('');
    case 'snake': return words.join('_');
    case 'upper': return words.map(w=>w.toUpperCase()).join('_');
    case 'kebab': return words.join('-');
    case 'title': return words.map(w=>w[0].toUpperCase()+w.slice(1)).join(' ');
    case 'dot': return words.join('.');
    default: return words.join('');
  }
}
L.register('dev-case',root=>{
  root.innerHTML=`
    <div class="panel">
      <h2><span class="n">1</span>${T('输入标识符（每行一个）')}</h2>
      <textarea id="src" rows="6" data-no-i18n placeholder="userName&#10;HTTPServer&#10;user_name" style="width:100%"></textarea>
      <div class="row" style="margin-top:12px"><div class="field-wrap"><label class="field">${T('目标风格')}</label><select id="style">${CASE_STYLES.map(([k,n])=>`<option value="${k}">${n}</option>`).join('')}</select></div></div>
      <div class="btn-row"><button class="btn primary" id="run">${T('转换')}</button><button class="btn" id="copy">${T('复制结果')}</button><button class="btn" id="dl">${T('下载')}</button></div>
      <div id="res"></div>
    </div>`;
  const src=$('#src',root),res=$('#res',root);
  let last='';
  function run(){
    const lines=src.value.split(/\r?\n/);
    last=lines.map(l=>convertCase(splitWords(l),$('#style',root).value)).join('\n');
    res.innerHTML=`<div class="result"><textarea rows="8" readonly data-no-i18n style="width:100%">${esc(last)}</textarea></div>`;
  }
  $('#run',root).onclick=run;
  $('#style',root).onchange=run;
  src.addEventListener('input',run);
  $('#copy',root).onclick=async()=>{
    if(!last){ toast(T('请先转换')); return; }
    try{ await navigator.clipboard.writeText(last); toast(T('已复制')); }
    catch(e){ toast(T('复制失败，请手动记录')); }
  };
  $('#dl',root).onclick=()=>{ if(last) L.download(new Blob([last],{type:'text/plain;charset=utf-8'}),'names.txt'); };
});

/* ---------- 10. SQL 格式化 ---------- */
const SQL_KW=new Set('SELECT FROM WHERE AND OR NOT IN IS NULL LIKE BETWEEN EXISTS AS DISTINCT ALL UNION INTERSECT EXCEPT JOIN INNER LEFT RIGHT FULL CROSS OUTER ON USING GROUP BY HAVING ORDER ASC DESC LIMIT OFFSET INSERT INTO VALUES UPDATE SET DELETE CREATE TABLE VIEW INDEX DROP ALTER ADD COLUMN PRIMARY KEY FOREIGN REFERENCES UNIQUE DEFAULT CHECK CONSTRAINT CASE WHEN THEN ELSE END WITH RECURSIVE RETURNING TRUE FALSE'.toLowerCase().split(' '));
const SQL_CLAUSE=new Set(['select','from','where','group','having','order','limit','offset','values','set','insert','update','delete','union','join','left','right','inner','full','cross','create','alter']);
function sqlTokenize(sql){
  const out=[];let i=0;
  while(i<sql.length){
    const c=sql[i];
    if(/\s/.test(c)){ i++; continue; }
    if(sql.startsWith('--',i)){
      let j=sql.indexOf('\n',i); if(j<0)j=sql.length;
      out.push({t:'comment',v:sql.slice(i,j)}); i=j; continue;
    }
    if(sql.startsWith('/*',i)){
      let j=sql.indexOf('*/',i+2); j=j<0?sql.length:j+2;
      out.push({t:'comment',v:sql.slice(i,j)}); i=j; continue;
    }
    if(c==="'"||c==='"'||c==='`'){
      const q=c;let j=i+1;
      while(j<sql.length){
        if(sql[j]==='\\'){j+=2;continue;}
        if(sql[j]===q){ if(sql[j+1]===q){j+=2;continue;} j++; break; }
        j++;
      }
      out.push({t:'str',v:sql.slice(i,j)}); i=j; continue;
    }
    if(/[A-Za-z_]/.test(c)){
      let j=i+1; while(j<sql.length&&/[\w$]/.test(sql[j]))j++;
      out.push({t:'word',v:sql.slice(i,j)}); i=j; continue;
    }
    if(/[0-9]/.test(c)){
      let j=i+1; while(j<sql.length&&/[\d.]/.test(sql[j]))j++;
      out.push({t:'num',v:sql.slice(i,j)}); i=j; continue;
    }
    out.push({t:'sym',v:c}); i++;
  }
  return out;
}
function formatSQL(sql,caseMode,indent){
  const toks=sqlTokenize(sql),pad=s=>' '.repeat(s);
  let lines=[],cur='',depth=0;
  const flush=()=>{ if(cur.trim()) lines.push(pad(depth*indent)+cur.trim()); cur=''; };
  for(let i=0;i<toks.length;i++){
    const tk=toks[i];
    if(tk.t==='comment'&&tk.v.startsWith('--')){ flush(); lines.push(pad(depth*indent)+tk.v); continue; }
    if(tk.t==='word'&&SQL_KW.has(tk.v.toLowerCase())){
      const lo=tk.v.toLowerCase(),up=tk.v.toUpperCase();
      const val=caseMode==='upper'?up:caseMode==='lower'?lo:tk.v;
      /* 子句关键字独立换行，缩进与括号层级挂钩 */
      if(SQL_CLAUSE.has(lo)&&cur.trim()){
        flush(); cur=val;
        /* 连续关键字子句（GROUP BY / ORDER BY / LEFT JOIN 等）合并到同一行 */
        let k=i+1;
        while(k<toks.length&&toks[k].t==='word'&&['by','join','into','from','table'].includes(toks[k].v.toLowerCase())&&SQL_KW.has(toks[k].v.toLowerCase())){
          const w=toks[k].v;
          cur+=' '+(caseMode==='upper'?w.toUpperCase():caseMode==='lower'?w.toLowerCase():w);
          i=k; k++;
        }
        flush(); continue;
      }
      cur+=(cur?' ':'')+val; continue;
    }
    if(tk.t==='sym'&&tk.v==='('){ depth++; cur+='('; continue; }
    if(tk.t==='sym'&&tk.v===')'){ depth=Math.max(0,depth-1); cur=cur.replace(/\s+$/,'')+')'; continue; }
    if(tk.t==='sym'&&tk.v===','){ cur=cur.replace(/\s+$/,'')+','; flush(); continue; }
    if(tk.t==='sym'&&tk.v===';'){ cur=cur.replace(/\s+$/,'')+';'; flush(); continue; }
    cur+=(cur&&!/[(\s]$/.test(cur)?' ':'')+tk.v;
  }
  flush();
  return lines.join('\n');
}
L.register('dev-sql',root=>{
  root.innerHTML=`
    <div class="panel">
      <h2><span class="n">1</span>${T('输入 SQL')}</h2>
      <textarea id="src" rows="10" data-no-i18n placeholder="select id, name from users where status = 1 order by id" style="width:100%"></textarea>
      <div class="row" style="margin-top:12px">
        <div class="field-wrap"><label class="field">${T('关键字大小写')}</label><select id="kw"><option value="upper">${T('全部大写')}</option><option value="lower">${T('全部小写')}</option><option value="keep">${T('保持不变')}</option></select></div>
        <div class="field-wrap"><label class="field">${T('缩进空格')}</label><select id="indent"><option value="2">2</option><option value="4">4</option></select></div>
      </div>
      <div class="btn-row"><button class="btn primary" id="run">${T('格式化')}</button><button class="btn" id="copy">${T('复制结果')}</button><button class="btn" id="dl">${T('下载')}</button></div>
      <div id="res"></div>
    </div>`;
  let last='';
  const src=$('#src',root),res=$('#res',root);
  $('#run',root).onclick=()=>{
    last=formatSQL(src.value,$('#kw',root).value,parseInt($('#indent',root).value,10)||2);
    res.innerHTML=`<div class="result"><textarea rows="12" readonly data-no-i18n style="width:100%">${esc(last)}</textarea></div>`;
  };
  $('#copy',root).onclick=async()=>{
    if(!last){ toast(T('请先格式化')); return; }
    try{ await navigator.clipboard.writeText(last); toast(T('已复制')); }
    catch(e){ toast(T('复制失败，请手动记录')); }
  };
  $('#dl',root).onclick=()=>{ if(last) L.download(new Blob([last],{type:'text/plain;charset=utf-8'}),'formatted.sql'); };
});

/* ---------- 11. Cron 表达式解析 ---------- */
const CRON_ALIAS={'@yearly':'0 0 1 1 *','@annually':'0 0 1 1 *','@monthly':'0 0 1 * *','@weekly':'0 0 * * 0','@daily':'0 0 * * *','@midnight':'0 0 * * *','@hourly':'0 * * * *'};
const CRON_MONTH={'JAN':1,'FEB':2,'MAR':3,'APR':4,'MAY':5,'JUN':6,'JUL':7,'AUG':8,'SEP':9,'OCT':10,'NOV':11,'DEC':12};
const CRON_DOW={'SUN':0,'MON':1,'TUE':2,'WED':3,'THU':4,'FRI':5,'SAT':6};
const CRON_RANGES=[[0,59],[0,59],[0,23],[1,31],[1,12],[0,7]]; // 秒、分、时、日、月、周
function parseCronField(expr,min,max,names){
  const vals=new Set();
  for(const part of String(expr).split(',')){
    if(!part) throw new Error(T('字段包含空项'));
    let step=1,body=part;
    if(part.includes('/')){
      const sp=part.split('/');
      if(sp.length!==2||!/^\d+$/.test(sp[1])||+sp[1]<1) throw new Error(T('步长无效'));
      step=+sp[1]; body=sp[0];
    }
    let lo,hi;
    if(body==='*'||body==='?'){ lo=min; hi=max; }
    else if(body.includes('-')){
      const rp=body.split('-');
      if(rp.length!==2) throw new Error(T('范围无效'));
      const a=parseCronValue(rp[0],names),b=parseCronValue(rp[1],names);
      if(a>b) throw new Error(T('范围起点大于终点'));
      lo=a;hi=b;
    }else{
      const v=parseCronValue(body,names);
      lo=body==='*'?min:v;
      hi=step>1?max:v;
    }
    if(lo<min||hi>max) throw new Error(T('数值超出允许范围'));
    for(let v=lo;v<=hi;v+=step) vals.add(v);
  }
  if(!vals.size) throw new Error(T('字段无有效值'));
  return vals;
}
function parseCronValue(s,names){
  const up=s.toUpperCase();
  if(names&&Object.prototype.hasOwnProperty.call(names,up)) return names[up];
  if(!/^\d+$/.test(s)) throw new Error(T('无法解析数值')+': '+s);
  return +s;
}
function cronHuman(f,hasSec){
  const [sec,min,hour,dom,mon,dow]=f;
  const all=a=>a.size===(a===dom?31:a===mon?12:a===dow?8:60);
  const list=a=>[...a].filter(v=>!(a===dow&&v===7)).sort((x,y)=>x-y).join(', ');
  let time='';
  if(hasSec&&!all(sec)) time+=T('第')+' '+list(sec)+' '+T('秒')+' ';
  if(!all(min)) time+=T('第')+' '+list(min)+' '+T('分')+' ';
  else if(!all(hour)) time+=T('整点');
  if(!all(hour)) time+=' '+list(hour)+':00';
  else if(all(min)) time=T('每小时');
  else time=T('每小时')+' '+time;
  let day='';
  if(!all(mon)) day+=T('月份')+' '+list(mon)+' ';
  if(!all(dom)&&all(dow)) day+=T('每月')+' '+list(dom)+' '+T('日')+' ';
  else if(all(dom)&&!all(dow)) day+=T('每周')+' '+list(dow).replace(/0/g,'7')+' '+T('星期')+' ';
  else if(!all(dom)&&!all(dow)) day+=T('每月')+' '+list(dom)+' '+T('日')+' '+T('或')+' '+T('每周')+' '+list(dow).replace(/0/g,'7')+' '+T('星期')+' ';
  else if(!day) day=T('每天')+' ';
  return (day+time).trim();
}
function nextRuns(f,hasSec,count){
  const [sec,min,hour,dom,mon,dow]=f;
  const domAny=dom.size===31, dowAny=dow.size===8;
  const d=new Date(); d.setMilliseconds(0); d.setSeconds(0);
  if(hasSec) d.setMinutes(d.getMinutes()+1); else d.setMinutes(d.getMinutes()+1);
  const out=[];
  for(let i=0;i<366*1440&&out.length<count;i++){
    const m=d.getMonth()+1,day=d.getDate(),w=d.getDay(),hh=d.getHours(),mm=d.getMinutes(),ss=d.getSeconds();
    const domMatch=dom.has(day),dowMatch=dow.has(w)||dow.has(w===0?7:w);
    const dayMatch=domAny&&dowAny?true:domAny?dowMatch:dowAny?domMatch:(domMatch||dowMatch);
    if(mon.has(m)&&dayMatch&&hour.has(hh)&&min.has(mm)&&(!hasSec||sec.has(ss))) out.push(new Date(d));
    d.setMinutes(d.getMinutes()+1);
  }
  return out;
}
function fmtDate(d){const p=n=>String(n).padStart(2,'0');return `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;}
L.register('dev-cron',root=>{
  root.innerHTML=`
    <div class="panel">
      <h2><span class="n">1</span>${T('Cron 表达式')}</h2>
      <div class="row">
        <div class="field-wrap"><label class="field">${T('表达式（5 或 6 字段）')}</label><input type="text" id="expr" value="30 9 * * 1-5" data-no-i18n placeholder="30 9 * * 1-5"></div>
        <div class="field-wrap"><label class="field">${T('预测次数')}</label><input type="number" id="count" value="5" min="1" max="20"></div>
      </div>
      <div class="hint">${T('支持 * , - / ? 与月份/星期缩写；支持 @daily 等别名；日与周同时指定时按 OR 匹配；按本地时区计算')}</div>
      <div class="btn-row"><button class="btn primary" id="run">${T('解析并预测')}</button><button class="btn" id="copy">${T('复制结果')}</button></div>
      <div id="res" data-no-i18n></div>
    </div>`;
  let last='';
  const expr=$('#expr',root),res=$('#res',root);
  $('#run',root).onclick=()=>{
    try{
      let raw=expr.value.trim().toLowerCase();
      if(CRON_ALIAS[raw]) raw=CRON_ALIAS[raw];
      const parts=raw.split(/\s+/);
      if(parts.length!==5&&parts.length!==6) throw new Error(T('需要 5 或 6 个字段'));
      const hasSec=parts.length===6;
      const vals=(hasSec?parts:['0',...parts]).map((p,i)=>{
        const idx=hasSec?i:i+1;
        const [min,max]=CRON_RANGES[idx-1];
        return parseCronField(p,min,max,idx===5?CRON_MONTH:idx===6?CRON_DOW:null);
      });
      const desc=cronHuman(vals,hasSec);
      const runs=nextRuns(vals,hasSec,Math.min(20,Math.max(1,parseInt($('#count',root).value,10)||5)));
      const fields=[T('秒'),T('分'),T('时'),T('日'),T('月'),T('周')].map((n,i)=>{
        const set=vals[i];
        const list=[...set].filter(v=>!(i===5&&v===7)).sort((a,b)=>a-b).join(',');
        const expr=hasSec?raw.split(/\s+/)[i]:(i===0?'0':raw.split(/\s+/)[i-1]);
        return `<tr><td>${n}</td><td>${esc(expr)}</td><td>${esc(list)}</td></tr>`;
      }).join('');
      last=desc+'\n'+runs.map(fmtDate).join('\n');
      res.innerHTML=`<div class="result">
        <div class="note privacy">${T('含义')}：${esc(desc)}</div>
        <table><thead><tr><th>${T('字段')}</th><th>${T('表达式')}</th><th>${T('匹配值')}</th></tr></thead><tbody>${fields}</tbody></table>
        <h3 style="margin:14px 0 8px">${T('未来执行时间')}（${T('本地时区')}）</h3>
        <div class="filelist">${runs.map((d,i)=>`<div class="fileitem"><span>🕒</span><span class="fn">${i+1}. ${fmtDate(d)}</span></div>`).join('')}</div>
      </div>`;
    }catch(e){
      last='';res.innerHTML=`<div class="note" style="color:var(--danger)">⚠️ ${esc(e.message||T('表达式无效'))}</div>`;
    }
  };
  $('#copy',root).onclick=async()=>{
    if(!last){ toast(T('请先解析')); return; }
    try{ await navigator.clipboard.writeText(last); toast(T('已复制')); }
    catch(e){ toast(T('复制失败，请手动记录')); }
  };
});
})();

/* 全部工具注册完成后启动（本文件为最后加载的脚本） */
window.LT.boot();
