/* LocalTools · PDF 工具 + 程序员工具（浏览器本地运行） */
(function(){
'use strict';
const L = window.LT;
const {$, $$, esc, fmtSize, toast, loadImage, loadImageFile, download, canvasToBlob, bindDrop, dropHTML, readFileAsArrayBuffer, readFileAsDataURL} = L;

/* ============ PDF 合并 ============ */
L.register('pdf-merge', root=>{
  let files=[];
  root.innerHTML=`
    ${dropHTML('拖入多个 PDF，或点击选择','按顺序合并，可拖拽调整顺序','application/pdf,.pdf')}
    <div class="filelist" id="list"></div>
    <div class="btn-row" id="acts" style="display:none;margin-top:16px"><button class="btn primary" id="run">合并 PDF</button><button class="btn" id="clear">清空</button></div>
    <div id="result"></div>`;
  const input=$('#file',root),drop=$('#drop',root),list=$('#list',root),acts=$('#acts',root);
  function renderList(){
    list.innerHTML=files.map((f,i)=>`<div class="fileitem"><span>📄</span><span class="fn">${esc(f.name)}</span>
      <span class="sz">${fmtSize(f.size)}</span>
      <button class="btn sm" data-up="${i}" ${i===0?'disabled':''}>↑</button>
      <button class="btn sm" data-dn="${i}" ${i===files.length-1?'disabled':''}>↓</button>
      <button class="x" data-x="${i}">✕</button></div>`).join('');
    $$('[data-up]',list).forEach(b=>b.onclick=()=>{const i=+b.dataset.up;[files[i-1],files[i]]=[files[i],files[i-1]];renderList();});
    $$('[data-dn]',list).forEach(b=>b.onclick=()=>{const i=+b.dataset.dn;[files[i+1],files[i]]=[files[i],files[i+1]];renderList();});
    $$('[data-x]',list).forEach(b=>b.onclick=()=>{files.splice(+b.dataset.x,1);renderList();});
    acts.style.display=files.length>1?'flex':'none';
  }
  bindDrop(drop,input,fs=>{files=files.concat(fs.filter(f=>f.type==='application/pdf'||/\.pdf$/i.test(f.name)));renderList();});
  $('#run',root).onclick=async()=>{
    if(files.length<2){toast('至少选择两个 PDF');return;}
    toast('合并中…');
    try{
      const merged=await PDFLib.PDFDocument.create();
      for(let i=0;i<files.length;i++){
        const f=files[i];
        $('#result',root).innerHTML=`<div class="empty">合并中… (${i+1}/${files.length}) ${esc(f.name)}</div>`;
        const bytes=await readFileAsArrayBuffer(f);
        const src=await PDFLib.PDFDocument.load(bytes);
        const pages=await merged.copyPages(src,src.getPageIndices());
        pages.forEach(p=>merged.addPage(p));
      }
      const out=await merged.save();
      const blob=new Blob([out],{type:'application/pdf'});
      $('#result',root).innerHTML=`<div class="result"><div class="note privacy" style="margin-bottom:12px">✅ 合并完成：${files.length} 个文件 → ${merged.getPageCount()} 页，${fmtSize(blob.size)}</div><button class="btn primary" id="dl">⬇️ 下载 merged.pdf</button></div>`;
      $('#dl',root).onclick=()=>download(blob,'merged.pdf');
    }catch(e){$('#result',root).innerHTML=`<div class="note" style="color:var(--danger);background:color-mix(in srgb,var(--danger) 9%,transparent)">合并失败：${esc(e.message)}</div>`;}
  };
  $('#clear',root).onclick=()=>{files=[];renderList();$('#result',root).innerHTML='';};
});

/* ============ PDF 拆分 ============ */
L.register('pdf-split', root=>{
  let file=null,pdf=null,pages=0;
  root.innerHTML=`
    ${dropHTML('拖入一个 PDF，或点击选择','按页码范围拆分','application/pdf,.pdf')}
    <div class="panel" id="ctrl" style="display:none;margin-top:18px">
      <h2><span class="n">1</span>拆分设置</h2>
      <div class="hint" id="info"></div>
      <div class="row narrow" style="margin-top:12px">
        <div class="field-wrap"><label class="field">起始页</label><input type="number" id="from" min="1" value="1"></div>
        <div class="field-wrap"><label class="field">结束页</label><input type="number" id="to" min="1" value="1"></div>
      </div>
      <div class="btn-row">
        <button class="btn primary" id="extract">提取所选页</button>
        <button class="btn" id="each">每页拆成单独 PDF</button>
      </div>
      <div id="result"></div>
    </div>`;
  const input=$('#file',root),drop=$('#drop',root),ctrl=$('#ctrl',root);
  bindDrop(drop,input,async fs=>{
    file=fs[0];
    try{
      const bytes=await readFileAsArrayBuffer(file);
      pdf=await PDFLib.PDFDocument.load(bytes);pages=pdf.getPageCount();
      ctrl.style.display='block';
      $('#info',root).textContent=`文件共 ${pages} 页`;
      $('#from',root).value=1;$('#to',root).value=pages;$('#to',root).max=pages;
    }catch(e){toast('无法读取 PDF：'+e.message);}
  });
  $('#extract',root).onclick=async()=>{
    const from=Math.max(1,+$('#from',root).value||1),to=Math.min(pages,+$('#to',root).value||pages);
    if(from>to){toast('起始页不能大于结束页');return;}
    const res=$('#result',root); res.innerHTML='<div class="empty">提取中…</div>';
    try{
      const out=await PDFLib.PDFDocument.create();
      const idx=[];for(let i=from-1;i<to;i++)idx.push(i);
      const cp=await out.copyPages(pdf,idx);cp.forEach(p=>out.addPage(p));
      const blob=new Blob([await out.save()],{type:'application/pdf'});
      res.innerHTML=`<div class="result"><div class="note privacy" style="margin-bottom:12px">✅ 已提取第 ${from}–${to} 页（${blob.size} 字节）</div><button class="btn primary" id="dl">⬇️ 下载</button></div>`;
      $('#dl',root).onclick=()=>download(blob,`pages-${from}-${to}.pdf`);
    }catch(e){res.innerHTML=`<div class="note" style="color:var(--danger)">提取失败：${esc(e.message)}</div>`;}
  };
  $('#each',root).onclick=async()=>{
    const res=$('#result',root); res.innerHTML='<div class="empty">拆分中… (0/'+pages+')</div>';
    try{
      const zip=new JSZip();
      for(let i=0;i<pages;i++){
        res.innerHTML=`<div class="empty">拆分中… (${i+1}/${pages})</div>`;
        const one=await PDFLib.PDFDocument.create();
        const cp=await one.copyPages(pdf,[i]);one.addPage(cp[0]);
        zip.file(`page-${i+1}.pdf`,await one.save());
      }
      const blob=await zip.generateAsync({type:'blob'});
      res.innerHTML=`<div class="result"><div class="note privacy" style="margin-bottom:12px">✅ 已拆成 ${pages} 个 PDF 并打包</div><button class="btn primary" id="dl">⬇️ 下载 ZIP</button></div>`;
      $('#dl',root).onclick=()=>download(blob,'split-pages.zip');
    }catch(e){res.innerHTML=`<div class="note" style="color:var(--danger)">拆分失败：${esc(e.message)}</div>`;}
  };
});

/* ============ 图片转 PDF ============ */
L.register('img-to-pdf', root=>{
  let files=[];
  root.innerHTML=`
    ${dropHTML('拖入图片，或点击选择','按顺序合成 PDF','image/*')}
    <div class="filelist" id="list"></div>
    <div class="btn-row" id="acts" style="display:none;margin-top:16px"><button class="btn primary" id="run">生成 PDF</button><button class="btn" id="clear">清空</button></div>
    <div id="result"></div>`;
  const input=$('#file',root),drop=$('#drop',root),list=$('#list',root),acts=$('#acts',root);
  function renderList(){
    list.innerHTML=files.map((f,i)=>`<div class="fileitem"><span>🖼️</span><span class="fn">${esc(f.name)}</span>
      <span class="sz">${fmtSize(f.size)}</span>
      <button class="btn sm" data-up="${i}" ${i===0?'disabled':''}>↑</button>
      <button class="btn sm" data-dn="${i}" ${i===files.length-1?'disabled':''}>↓</button>
      <button class="x" data-x="${i}">✕</button></div>`).join('');
    $$('[data-up]',list).forEach(b=>b.onclick=()=>{const i=+b.dataset.up;[files[i-1],files[i]]=[files[i],files[i-1]];renderList();});
    $$('[data-dn]',list).forEach(b=>b.onclick=()=>{const i=+b.dataset.dn;[files[i+1],files[i]]=[files[i],files[i+1]];renderList();});
    $$('[data-x]',list).forEach(b=>b.onclick=()=>{files.splice(+b.dataset.x,1);renderList();});
    acts.style.display=files.length?'flex':'none';
  }
  bindDrop(drop,input,fs=>{files=files.concat(fs.filter(f=>f.type.startsWith('image/')));renderList();});
  $('#run',root).onclick=async()=>{
    if(!files.length)return;toast('生成中…');
    try{
      const pdf=await PDFLib.PDFDocument.create();
      for(let i=0;i<files.length;i++){
        const f=files[i];
        $('#result',root).innerHTML=`<div class="empty">生成中… (${i+1}/${files.length}) ${esc(f.name)}</div>`;
        const bytes=await readFileAsArrayBuffer(f);
        let img=null;
        if(/jpeg/.test(f.type)) img=await pdf.embedJpg(bytes);
        else if(/png/.test(f.type)){ try{ img=await pdf.embedPng(bytes); }catch(e){ img=null; } }
        if(!img){
          /* WebP 等格式或特殊 PNG：先经 canvas 统一转成 JPG 再嵌入 */
          const im=await loadImageFile(f);
          const c=document.createElement('canvas'); c.width=im.naturalWidth; c.height=im.naturalHeight;
          const ctx=c.getContext('2d'); ctx.fillStyle='#fff'; ctx.fillRect(0,0,c.width,c.height); ctx.drawImage(im,0,0);
          const jpg=await canvasToBlob(c,'image/jpeg',0.95);
          c.width=c.height=0;
          img=await pdf.embedJpg(await jpg.arrayBuffer());
        }
        const page=pdf.addPage([img.width,img.height]);
        page.drawImage(img,{x:0,y:0,width:img.width,height:img.height});
      }
      const blob=new Blob([await pdf.save()],{type:'application/pdf'});
      $('#result',root).innerHTML=`<div class="result"><div class="note privacy" style="margin-bottom:12px">✅ 已生成 ${files.length} 页 PDF，${fmtSize(blob.size)}</div><button class="btn primary" id="dl">⬇️ 下载 images.pdf</button></div>`;
      $('#dl',root).onclick=()=>download(blob,'images.pdf');
    }catch(e){$('#result',root).innerHTML=`<div class="note" style="color:var(--danger)">生成失败：${esc(e.message)}（提示：部分 PNG 格式可能不受支持，可先转为 JPG）</div>`;}
  };
  $('#clear',root).onclick=()=>{files=[];renderList();$('#result',root).innerHTML='';};
});

/* ============ JSON 格式化 ============ */
L.register('dev-json', root=>{
  root.innerHTML=`
    <div class="panel"><h2><span class="n">1</span>输入 JSON</h2>
      <textarea id="in" placeholder='粘贴 JSON，例如 {"name":"LocalTools","n":1}'></textarea>
      <div class="btn-row">
        <button class="btn primary" id="fmt">格式化</button>
        <button class="btn" id="min">压缩</button>
        <button class="btn" id="val">校验</button>
        <button class="btn" id="clr">清空</button>
      </div>
    </div>
    <div class="panel"><h2><span class="n">2</span>结果</h2><div class="result-box"><pre id="out" class="empty">结果将显示在这里</pre></div>
      <div class="btn-row" style="margin-top:12px"><button class="btn" id="copy">📋 复制结果</button><button class="btn" id="dl">⬇️ 下载 .json</button></div>
    </div>`;
  const inp=$('#in',root),out=$('#out',root);
  function show(s){out.textContent=s;out.classList.remove('empty');}
  function parse(){try{return JSON.parse(inp.value);}catch(e){toast('JSON 无效：'+e.message);return undefined;}}
  $('#fmt',root).onclick=()=>{const v=parse();if(v!==undefined)show(JSON.stringify(v,null,2));};
  $('#min',root).onclick=()=>{const v=parse();if(v!==undefined)show(JSON.stringify(v));};
  $('#val',root).onclick=()=>{const v=parse();if(v!==undefined){show('✅ JSON 有效\n\n类型：'+Array.isArray(v)?'数组':typeof v);}};
  $('#clr',root).onclick=()=>{inp.value='';out.textContent='结果将显示在这里';out.classList.add('empty');};
  $('#copy',root).onclick=async()=>{if(out.classList.contains('empty'))return;await navigator.clipboard.writeText(out.textContent);toast('已复制');};
  $('#dl',root).onclick=()=>{if(out.classList.contains('empty'))return;download(new Blob([out.textContent],{type:'application/json'}),'data.json');};
});

/* ============ Base64 ============ */
L.register('dev-base64', root=>{
  root.innerHTML=`
    <div class="panel"><h2><span class="n">1</span>输入</h2>
      <textarea id="in" placeholder="输入文本或 Base64 字符串"></textarea>
      <div class="switch" style="margin-top:10px"><input type="checkbox" id="urlsafe"> URLsafe 模式</div>
      <div class="btn-row"><button class="btn primary" id="enc">编码 → Base64</button><button class="btn" id="dec">解码 ← Base64</button><button class="btn" id="clr">清空</button></div>
    </div>
    <div class="panel"><h2><span class="n">2</span>结果</h2><div class="result-box"><pre id="out" class="empty">结果将显示在这里</pre></div>
      <div class="btn-row" style="margin-top:12px"><button class="btn" id="copy">📋 复制结果</button></div>
    </div>`;
  const inp=$('#in',root),out=$('#out',root);
  function show(s){out.textContent=s;out.classList.remove('empty');}
  const toB64=s=>btoa(String.fromCharCode(...new TextEncoder().encode(s)));
  const fromB64=b=>new TextDecoder().decode(Uint8Array.from(atob(b),c=>c.charCodeAt(0)));
  $('#enc',root).onclick=()=>{try{let r=toB64(inp.value);if($('#urlsafe',root).checked)r=r.replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');show(r);}catch(e){toast('编码失败');}};
  $('#dec',root).onclick=()=>{try{let s=inp.value.trim().replace(/-/g,'+').replace(/_/g,'/');while(s.length%4)s+='=';show(fromB64(s));}catch(e){toast('解码失败：不是有效的 Base64');}};
  $('#clr',root).onclick=()=>{inp.value='';out.textContent='结果将显示在这里';out.classList.add('empty');};
  $('#copy',root).onclick=async()=>{if(out.classList.contains('empty'))return;await navigator.clipboard.writeText(out.textContent);toast('已复制');};
});

/* ============ 哈希 ============ */
L.register('dev-hash', root=>{
  root.innerHTML=`
    <div class="panel"><h2><span class="n">1</span>输入文本</h2>
      <textarea id="in" placeholder="输入要计算哈希的文本"></textarea>
      <div class="btn-row"><button class="btn primary" id="run" style="margin-top:12px">计算全部哈希</button></div>
    </div>
    <div class="panel"><h2><span class="n">2</span>结果</h2><div id="res"><div class="empty">结果将显示在这里</div></div></div>`;
  $('#run',root).onclick=async()=>{
    const text=$('#in',root).value; const res=$('#res',root);
    const algs=['SHA-1','SHA-256','SHA-384','SHA-512'];
    const results=[];
    for(const a of algs){
      const buf=await crypto.subtle.digest(a,new TextEncoder().encode(text));
      const hex=[...new Uint8Array(buf)].map(b=>b.toString(16).padStart(2,'0')).join('');
      results.push({a,hex});
    }
    res.innerHTML=`<div class="filelist">${results.map(r=>`<div class="fileitem" style="align-items:flex-start"><span class="fn" style="flex:0 0 90px;font-weight:600">${r.a}</span><code style="flex:1;word-break:break-all;font-family:var(--mono);font-size:12px;color:var(--text-2)">${r.hex}</code><button class="btn sm" data-c="${r.a}">复制</button></div>`).join('')}</div>`;
    $$('[data-c]',res).forEach(b=>b.onclick=()=>{const r=results.find(x=>x.a===b.dataset.c);navigator.clipboard.writeText(r.hex);toast(r.a+' 已复制');});
  };
});

/* ============ 二维码 ============ */
L.register('dev-qrcode', root=>{
  root.innerHTML=`
    <div class="panel"><h2><span class="n">1</span>输入内容</h2>
      <textarea id="in" placeholder="输入文本或网址，支持中文" style="min-height:80px"></textarea>
      <div class="row narrow" style="margin-top:12px">
        <div class="field-wrap"><label class="field">纠错级别</label><select id="ec"><option value="L">L (低)</option><option value="M" selected>M (中)</option><option value="Q">Q (较高)</option><option value="H">H (高)</option></select></div>
        <div class="field-wrap"><label class="field">模块大小</label><select id="cell"><option value="4">4 px</option><option value="6" selected>6 px</option><option value="8">8 px</option><option value="10">10 px</option></select></div>
      </div>
      <div class="btn-row"><button class="btn primary" id="run">生成二维码</button></div>
    </div>
    <div class="panel"><h2><span class="n">2</span>结果</h2>
      <div id="res"><div class="empty">生成后显示在这里</div></div>
      <div class="btn-row" style="margin-top:14px" id="acts" style="display:none">
        <button class="btn primary" id="png">⬇️ 下载 PNG</button>
        <button class="btn" id="svg">⬇️ 下载 SVG</button>
      </div>
    </div>`;
  let svgStr='',canvas=null;
  $('#run',root).onclick=()=>{
    const text=$('#in',root).value; if(!text){toast('请输入内容');return;}
    try{
      const qr=qrcode(0,$('#ec',root).value);qr.addData(text);qr.make();
      const cell=+$('#cell',root).value;
      svgStr=qr.createSvgTag({cellSize:cell,margin:4});
      const count=qr.getModuleCount(); const size=(count+8)*cell;
      canvas=document.createElement('canvas');canvas.width=size;canvas.height=size;
      const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,size,size);
      ctx.fillStyle='#000';
      for(let r=0;r<count;r++)for(let c=0;c<count;c++)if(qr.isDark(r,c))ctx.fillRect((c+4)*cell,(r+4)*cell,cell,cell);
      $('#res',root).innerHTML=`<div style="text-align:center;padding:10px"><img src="${canvas.toDataURL()}" style="max-width:260px;border:1px solid var(--border);border-radius:8px"><div class="hint">${count} × ${count} 模块</div></div>`;
      $('#acts',root).style.display='flex';
    }catch(e){toast('生成失败：'+e.message);}
  };
  $('#png',root).onclick=()=>{if(!canvas)return;canvas.toBlob(b=>download(b,'qrcode.png'));};
  $('#svg',root).onclick=()=>{if(!svgStr)return;download(new Blob([svgStr],{type:'image/svg+xml'}),'qrcode.svg');};
});

/* ============ UUID ============ */
L.register('dev-uuid', root=>{
  root.innerHTML=`
    <div class="panel"><h2><span class="n">1</span>生成设置</h2>
      <div class="row narrow">
        <div class="field-wrap"><label class="field">数量</label><input type="number" id="num" value="10" min="1" max="1000"></div>
        <div class="field-wrap"><label class="field">格式</label><select id="fmt"><option value="dash">标准 (带横线)</option><option value="plain">无横线</option><option value="upper">大写</option></select></div>
      </div>
      <div class="btn-row"><button class="btn primary" id="run">生成</button><button class="btn" id="copy">📋 复制全部</button></div>
    </div>
    <div class="panel"><h2><span class="n">2</span>结果</h2><div class="result-box"><pre id="out" class="empty">结果将显示在这里</pre></div></div>`;
  const uuid=()=>'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g,c=>{const r=Math.random()*16|0,v=c==='x'?r:(r&0x3|0x8);return v.toString(16);});
  $('#run',root).onclick=()=>{
    const n=Math.min(1000,Math.max(1,+$('#num',root).value||10)),f=$('#fmt',root).value;
    const arr=Array.from({length:n},uuid).map(u=>f==='plain'?u.replace(/-/g,''):f==='upper'?u.toUpperCase():u);
    const out=$('#out',root);out.textContent=arr.join('\n');out.classList.remove('empty');
  };
  $('#copy',root).onclick=async()=>{const out=$('#out',root);if(out.classList.contains('empty'))return;await navigator.clipboard.writeText(out.textContent);toast('已复制');};
});

})();
