/* LocalTools · 照片去手写（一键自动检测与修复，纯 JS / 零 WASM） */
(function(){
'use strict';
const L=window.LT,C=window.LT_INPAINT_CORE;
const {$,esc,fmtSize,toast,download,dropHTML,bindDrop,outName,canvasToBlob,onLeave,openCompare}=L;
const T=s=>window.LT_I18N?window.LT_I18N.t(s):s;
const clamp=(v,a,b)=>v<a?a:v>b?b:v;
const MAX_SIDE=1600,DETECT_SIDE=1400;

L.register('img-hand-remove',root=>{
  let file=null,resultBlob=null,seq=0,timer=null,note=null;

  root.innerHTML=`
    ${dropHTML(T('拖入一张照片，或点击选择'),T('自动检测手写笔迹并修复纸面背景，一键去手写'),'image/*')}
    <div class="panel" id="ctrl" style="display:none;margin-top:18px">
      <h2><span class="n">1</span>${T('一键去手写')}</h2>
      <div id="res" data-no-i18n></div>
      <details class="meta-details" id="adv" style="margin-top:12px">
        <summary>${T('高级设置（调整后自动重新处理）')}</summary>
        <div class="row" style="margin-top:10px">
          <div class="field-wrap"><label class="field">${T('检测灵敏度')} <span id="sensV" style="color:var(--accent)">35</span></label><input type="range" id="sens" min="10" max="90" value="35" data-no-i18n></div>
          <div class="field-wrap"><label class="field">${T('修复方式')}</label><select id="mode">
            <option value="diffuse">${T('快速扩散（适合纯色 / 渐变背景）')}</option>
            <option value="patch">${T('纹理匹配（适合重复纹理背景）')}</option>
          </select></div>
          <div class="field-wrap"><label class="field">${T('边缘羽化')} <span id="ftV" style="color:var(--accent)">1</span> px</label><input type="range" id="feather" min="0" max="8" value="1" data-no-i18n></div>
        </div>
        <div class="btn-row" style="margin-top:8px">
          <label class="chk"><input type="checkbox" id="exRed" checked data-no-i18n> ${T('排除红色印章')}</label>
          <button class="btn primary" id="run">${T('重新处理')}</button>
          <button class="btn" id="reopen">${T('重新选图')}</button>
        </div>
        <div class="hint" style="margin-top:8px">${T('自动检测适合白纸与空白表单上的深色手写；压在印刷文字或表格线上时，建议手动涂抹选区。')}</div>
      </details>
      <div class="meta-disclaimer" style="margin-top:14px">${T('仅用于自有或已授权的照片与表单，不用于涂改签名、票据或凭证；超大图片会自动缩放到 1600 px 处理以保持流畅。')}</div>
    </div>`;

  const ctrl=$('#ctrl',root),res=$('#res',root);
  const sens=$('#sens',root),modeSel=$('#mode',root),feather=$('#feather',root),exRed=$('#exRed',root);

  function renderResult(){
    if(!note){res.innerHTML='';return;}
    if(note.kind==='busy'){
      res.innerHTML=`<div class="note">${T('正在检测手写笔迹…')}</div>`;
    }else if(note.kind==='msg'){
      res.innerHTML=`<div class="note privacy">${esc(T(note.key))}</div>`;
    }else{
      const dlName=outName(file.name.replace(/\.[^.]+$/,''),'img-hand-remove')+'.png';
      const scaleNote=note.scale<1?' · '+T('已缩放到 {w} × {h} px').replace('{w}',String(note.w)).replace('{h}',String(note.h)):'';
      res.innerHTML=`<div class="result">
        <div class="note privacy">✅ ${T('已去除 {n} px 手写笔迹，纸面背景已修复').replace('{n}',String(note.count))} · ${fmtSize(note.size)}${scaleNote}</div>
        <div class="btn-row"><button class="btn primary" id="dl">⬇️ ${T('下载去手写图片')}</button><button class="btn" id="cmp">${T('对比原图')}</button></div>
        <div class="hint" style="margin-top:8px" data-no-i18n>${esc(dlName)}</div>
      </div>`;
      $('#dl',res).onclick=()=>download(resultBlob,dlName);
      $('#cmp',res).onclick=()=>openCompare({before:file,after:resultBlob,title:dlName,beforeLabel:fmtSize(file.size),afterLabel:fmtSize(resultBlob.size)});
    }
  }
  const onLangChange=()=>renderResult();
  window.addEventListener('lt-langchange',onLangChange);

  function schedule(){
    ++seq; /* 参数一变立刻作废在途处理 */
    if(timer)clearTimeout(timer);
    timer=setTimeout(()=>{timer=null;if(file)clean();},220);
  }
  [sens,modeSel,feather,exRed].forEach(el=>{
    el.addEventListener('input',()=>{$('#sensV',root).textContent=sens.value;$('#ftV',root).textContent=feather.value;schedule();});
    el.addEventListener('change',()=>{$('#sensV',root).textContent=sens.value;$('#ftV',root).textContent=feather.value;schedule();});
  });
  $('#reopen',root).onclick=()=>$('#file',root).click();
  $('#run',root).onclick=()=>clean();

  function detectScaled(ctx,w,h){
    const ds=Math.min(1,DETECT_SIDE/Math.max(w,h));
    if(ds>=1)return C.detectHandwriting(ctx.getImageData(0,0,w,h).data,w,h,Number(sens.value),exRed.checked);
    const dw=Math.max(1,Math.round(w*ds)),dh=Math.max(1,Math.round(h*ds));
    const dc=document.createElement('canvas');dc.width=dw;dc.height=dh;
    const dctx=dc.getContext('2d',{willReadFrequently:true});
    dctx.drawImage(ctx.canvas,0,0,dw,dh);
    const small=C.detectHandwriting(dctx.getImageData(0,0,dw,dh).data,dw,dh,Number(sens.value),exRed.checked);
    dc.width=dc.height=0;
    const mask=new Uint8Array(w*h);
    for(let y=0;y<dh;y++)for(let x=0;x<dw;x++){
      if(!small[y*dw+x])continue;
      const x0=Math.max(0,Math.floor(x/ds)),y0=Math.max(0,Math.floor(y/ds));
      const x1=Math.min(w-1,Math.ceil((x+1)/ds)),y1=Math.min(h-1,Math.ceil((y+1)/ds));
      for(let yy=y0;yy<=y1;yy++)for(let xx=x0;xx<=x1;xx++)mask[yy*w+xx]=1;
    }
    return mask;
  }

  async function clean(){
    if(!file){toast(T('请先选择一张图片'));return;}
    const my=++seq;
    resultBlob=null;note={kind:'busy'};renderResult();
    await new Promise(r=>setTimeout(r,30));
    try{
      const im=await L.loadImageFile(file);
      if(my!==seq)return;
      const scale=Math.min(1,MAX_SIDE/Math.max(im.naturalWidth,im.naturalHeight));
      const w=Math.max(1,Math.round(im.naturalWidth*scale)),h=Math.max(1,Math.round(im.naturalHeight*scale));
      const c=document.createElement('canvas');c.width=w;c.height=h;
      const ctx=c.getContext('2d',{willReadFrequently:true});
      ctx.clearRect(0,0,w,h);ctx.drawImage(im,0,0,w,h);
      const mask=detectScaled(ctx,w,h);
      let count=0,xMin=w,yMin=h,xMax=-1,yMax=-1;
      for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(mask[y*w+x]){
        count++;
        if(x<xMin)xMin=x;if(x>xMax)xMax=x;if(y<yMin)yMin=y;if(y>yMax)yMax=y;
      }
      if(!count){c.width=c.height=0;note={kind:'msg',key:'未检测到手写笔迹，可在高级设置中调高灵敏度或改用「图片去水印」手动涂抹。'};renderResult();return;}
      if(count>w*h*0.35){c.width=c.height=0;note={kind:'msg',key:'检测到的深色区域过大，可能不是手写笔迹；请降低灵敏度或改用「图片去水印」手动涂抹。'};renderResult();return;}
      const alpha=C.blurMask(mask,w,h,Number(feather.value));
      const pad=clamp(Math.round(Math.max(w,h)*0.02),12,64);
      const bx0=Math.max(0,xMin-pad),by0=Math.max(0,yMin-pad);
      const bx1=Math.min(w,xMax+1+pad),by1=Math.min(h,yMax+1+pad);
      const ww=bx1-bx0,hh=by1-by0,src=ctx.getImageData(bx0,by0,ww,hh);
      const bin=new Uint8Array(ww*hh),aw=new Uint8Array(ww*hh);
      for(let y=0;y<hh;y++)for(let x=0;x<ww;x++){
        const gi=(by0+y)*w+(bx0+x),li=y*ww+x;
        bin[li]=mask[gi];aw[li]=alpha[gi];
      }
      const repaired=modeSel.value==='patch'
        ?C.inpaintPatch(src.data,ww,hh,bin)
        :C.inpaintDiffuse(src.data,ww,hh,bin);
      const d=src.data;
      for(let i=0;i<ww*hh;i++){
        const a=aw[i]/255;if(!a)continue;
        const j=i*4;
        d[j]=d[j]*(1-a)+repaired[j]*a;
        d[j+1]=d[j+1]*(1-a)+repaired[j+1]*a;
        d[j+2]=d[j+2]*(1-a)+repaired[j+2]*a;
      }
      ctx.putImageData(src,bx0,by0);
      const blob=await canvasToBlob(c,'image/png');
      c.width=c.height=0;
      if(my!==seq)return;
      resultBlob=blob;
      note={kind:'done',count,size:blob.size,scale,w,h};
      renderResult();
    }catch(e){
      if(my===seq){resultBlob=null;res.innerHTML=`<div class="note" style="color:var(--danger)">${esc(T('修复失败：')+(e.message||''))}</div>`;}
    }
  }

  bindDrop($('#drop',root),$('#file',root),async fs=>{
    const f=fs.find(x=>x.type.startsWith('image/'))||fs[0];if(!f)return;
    file=f;resultBlob=null;ctrl.style.display='block';
    clean();
  });

  onLeave(()=>{
    window.removeEventListener('lt-langchange',onLangChange);
    if(timer)clearTimeout(timer);
    file=null;resultBlob=null;note=null;
  });
});

window.LT.boot();
})();
