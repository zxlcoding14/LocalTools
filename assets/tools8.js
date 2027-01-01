/* LocalTools · AI 图片识别（元数据与容器取证）
 * 只读分析，不修改原图。
 * 复用 tools7.js 的字节级容器解析（通过 window.LT_META 暴露）。
 */
(function(){
'use strict';
const L=window.LT;
const META=window.LT_META;
const {$,$$,esc,fmtSize,toast,download,bindDrop,dropHTML,makeThumbURL,clearPreviewURLs}=L;
const TD=new TextDecoder('utf-8',{fatal:false});

const u16be=(b,o)=>(b[o]<<8)|b[o+1];
const u32be=(b,o)=>((b[o]<<24)>>>0)+(b[o+1]<<16)+(b[o+2]<<8)+b[o+3];
const u16le=(b,o)=>b[o]+(b[o+1]<<8);
const u24le=(b,o)=>b[o]+(b[o+1]<<8)+(b[o+2]<<16);
const u32le=(b,o)=>b[o]+(b[o+1]<<8)+(b[o+2]<<16)+(b[o+3]*16777216);
const ascii=(b,s,e)=>{let r='';for(let i=s;i<e&&i<b.length;i++)r+=String.fromCharCode(b[i]);return r;};
function clip(s,max=260){const t=String(s==null?'':s);return t.length>max?t.slice(0,max)+'…':t;}

/* ---------- 图像头探测（格式 / 尺寸 / 位深） ---------- */
function probeImage(b){
  try{
    if(b[0]===0xFF&&b[1]===0xD8){
      let o=2;
      while(o+4<b.length){
        if(b[o]!==0xFF){o++;continue;}
        while(o<b.length&&b[o]===0xFF)o++;
        const m=b[o++];
        if(m===0xD9||m===0xDA)break;
        if(m===0x01||(m>=0xD0&&m<=0xD7))continue;
        if(o+2>b.length)break;
        const len=u16be(b,o);
        if(len<2||o+len>b.length)break;
        if(m>=0xC0&&m<=0xCF&&m!==0xC4&&m!==0xC8&&m!==0xCC){
          const depth=b[o+2],h=u16be(b,o+3),w=u16be(b,o+5),ch=b[o+7];
          return {format:'JPEG',width:w,height:h,tech:depth+'-bit · '+(ch===1?'Grayscale':ch===4?'CMYK':'RGB')};
        }
        o+=len;
      }
      return {format:'JPEG',width:0,height:0,tech:''};
    }
    if(ascii(b,0,8)==='\x89PNG\r\n\x1a\n'){
      const w=u32be(b,16),h=u32be(b,20),depth=b[24],ct=b[25];
      const ctName={0:'Grayscale',2:'RGB',3:'Indexed',4:'Grayscale + Alpha',6:'RGBA'}[ct]||('Type '+ct);
      return {format:'PNG',width:w,height:h,tech:depth+'-bit · '+ctName};
    }
    if(ascii(b,0,4)==='RIFF'&&ascii(b,8,12)==='WEBP'){
      let o=12,w=0,h=0;
      while(o+8<=b.length){
        const cc=ascii(b,o,o+4),len=u32le(b,o+4),d=o+8;
        if(cc==='VP8X'&&d+10<=b.length){w=1+u24le(b,d+4);h=1+u24le(b,d+7);}
        else if(cc==='VP8 '&&d+10<=b.length){if(!w){w=u16le(b,d+6)&0x3fff;h=u16le(b,d+8)&0x3fff;}}
        else if(cc==='VP8L'&&d+5<=b.length){if(!w){const v=u32le(b,d+1);w=(v&0x3fff)+1;h=((v>>14)&0x3fff)+1;}}
        o+=8+len+(len&1);
      }
      return {format:'WebP',width:w,height:h,tech:'8-bit'};
    }
    if(ascii(b,0,3)==='GIF'){
      return {format:'GIF',width:u16le(b,6),height:u16le(b,8),tech:'Indexed'};
    }
  }catch(e){}
  return {format:'Unknown',width:0,height:0,tech:''};
}

/* ---------- 规则库 ---------- */
const GEN_LIST=[
  {name:'Midjourney',re:/midjourney/i,strict:true},
  {name:'Stable Diffusion',re:/stable[\s_-]?diffusion|sd[\s_-]?webui|automatic1111|\ba1111\b/i,strict:true},
  {name:'ComfyUI',re:/comfyui/i,strict:true},
  {name:'DALL·E',re:/dall[\s._·-]?e\b/i,strict:true},
  {name:'OpenAI',re:/openai|chatgpt|gpt-image/i,strict:true},
  {name:'Adobe Firefly',re:/adobe\s*firefly|\bfirefly\b/i,strict:false},
  {name:'NovelAI',re:/novelai/i,strict:true},
  {name:'InvokeAI',re:/invokeai/i,strict:true},
  {name:'FLUX',re:/\bflux(?:\.1|\.dev|\.schnell|\.pro)?\b|black\s*forest\s*labs/i,strict:false},
  {name:'Leonardo AI',re:/leonardo\.ai|leonardo\s*ai/i,strict:true},
  {name:'Ideogram',re:/ideogram/i,strict:true},
  {name:'Google Imagen',re:/\bimagen\s*[234]?\b/i,strict:false},
  {name:'Gemini',re:/google\s*gemini|\bgemini\s*(?:image|2|pro|flash|nano)|nano\s*banana/i,strict:false},
  {name:'DreamStudio',re:/dreamstudio|dream\s*studio/i,strict:true},
  {name:'Krea',re:/krea\.ai|\bkrea\b/i,strict:false},
  {name:'Grok',re:/\bgrok\b/i,strict:false},
  {name:'Seedream',re:/seedream|doubao|即梦|jimeng/i,strict:true},
  {name:'Qwen Image',re:/qwen[\s_-]?image|通义万相/i,strict:true},
  {name:'Kling',re:/\bkling\b|可灵|kolors/i,strict:true},
  {name:'Stability AI',re:/stability\s*ai|stabilityai/i,strict:true},
  {name:'Suno',re:/\bsuno(?:\s*ai)?\b/i,strict:true},
  {name:'Udio',re:/\budio\b/i,strict:true},
  {name:'ElevenLabs',re:/eleven\s*labs|elevenlabs/i,strict:true},
  {name:'Murf AI',re:/\bmurf(?:\s*ai)?\b/i,strict:true},
  {name:'PlayHT',re:/play\.ht|\bplayht\b/i,strict:true},
  {name:'Resemble AI',re:/resemble\s*ai|resemble\.ai/i,strict:true},
  {name:'RVC',re:/\brvc\b|retrieval[- ]based voice/i,strict:true},
  {name:'So-VITS-SVC',re:/so[\s_-]?vits[\s_-]?svc|so[- ]vits/i,strict:true},
  {name:'GPT-SoVITS',re:/gpt[\s_-]?so[\s_-]?vits/i,strict:true},
  {name:'Fish Audio',re:/fish\s*audio|fish[- ]speech/i,strict:true},
  {name:'Stable Audio',re:/stable\s*audio/i,strict:true},
  {name:'MusicGen',re:/musicgen|audiocraft/i,strict:true},
  {name:'Mureka',re:/mureka/i,strict:true},
  {name:'Runway',re:/\brunway(?:\s*ml)?\b|gen-[234]\b/i,strict:false},
  {name:'OpenAI Sora',re:/\bsora\b/i,strict:true},
  {name:'Google Veo',re:/\bveo\s*[123]?\b/i,strict:false},
  {name:'Pika',re:/\bpika(?:\s*labs)?\b/i,strict:false},
  {name:'Luma Dream Machine',re:/luma\s*(?:ai|labs|dream)|dream\s*machine/i,strict:true},
  {name:'Hailuo AI',re:/hailuo|海螺\s*ai|minimax.*video/i,strict:true},
  {name:'Vidu',re:/\bvidu\b/i,strict:true},
  {name:'Seedance',re:/seedance|即梦.*视频/i,strict:true},
  {name:'PixVerse',re:/pixverse/i,strict:true}
];
function findGenerators(text,strictOnly){
  const names=[];
  for(const g of GEN_LIST){
    if(strictOnly&&!g.strict)continue;
    if(g.re.test(text)&&!names.includes(g.name))names.push(g.name);
  }
  return names;
}

const C2PA_AI_RE=/(trainedAlgorithmicMedia|compositeWithTrainedAlgorithmicMedia|algorithmicMedia|adobe\s*firefly|\bfirefly\b|openai|dall[\s._·-]?e\b|midjourney|stable[\s_-]?diffusion|comfyui|novelai|invokeai|generative\s*(?:fill|expand|remove|layer)|\bsynthid\b|\bimagen\b|\bgemini\b|\bgrok\b|\bkrea\b|leonardo|dreamstudio|\bsora\b|\bveo\b|\bsuno\b|\budio\b|eleven\s*labs|runway|\bkling\b|\bpika\b|hailuo|vidu|seedance|pixverse)/gi;
function c2paMarkers(text){
  const out=[],seen=new Set();
  let m;
  while((m=C2PA_AI_RE.exec(text))){
    const k=m[1].toLowerCase();
    if(!seen.has(k)){seen.add(k);out.push(m[1]);}
    if(out.length>=6)break;
  }
  return out;
}

const SPECIAL_FIELDS=/(?:^|[:_\s])(Software|CreatorTool|Generator|GeneratorTool|ProcessingSoftware|softwareAgent|WritingApp|Encoder(?:\s*settings)?)(?:\s*\([^)]*\))?$/i;
const PARAM_FIELDS=/^(prompt|negative_prompt|negativeprompt|uc|seed|steps|sampler|sampler_name|cfg|cfg_scale|scale|workflow|parameters)$/i;

function fieldOf(it){
  let k=String(it.key||'');
  k=k.replace(/^PNG (?:tEXt|iTXt|zTXt):/,'').replace(/^XMP:/,'').replace(/^EXIF:/,'');
  return k.split(':').pop()||'';
}

/* ---------- 生成参数解析 ---------- */
function looksA1111(t){
  return /Steps:\s*\d+[\s\S]{0,300}?(?:Sampler|CFG scale|Seed)\s*:/i.test(t)
    || (/Negative prompt:\s/i.test(t)&&/Steps:\s*\d+/i.test(t));
}
function splitA1111(t){
  const s=String(t||'');
  let negative='';
  const nm=/(?:^|\r?\n)Negative prompt:\s*([\s\S]*?)(?=\r?\nSteps:\s*\d+|$)/i.exec(s);
  if(nm)negative=nm[1].trim();
  const stepsIdx=s.search(/(?:^|\r?\n)Steps:\s*\d+/i);
  let prompt=stepsIdx>=0?s.slice(0,stepsIdx):s;
  prompt=prompt.replace(/(?:^|\r?\n)Negative prompt:[\s\S]*$/i,'').trim();
  const tail=stepsIdx>=0?s.slice(stepsIdx).trim():'';
  const kv={};
  if(tail){
    const re=/(?:^|,\s*)(Steps|Sampler|Schedule type|CFG scale|Seed|Size|Model hash|Model|Denoising strength|Clip skip|Version|VAE|Hires upscale|Hires steps|Hires upscaler|Lora hashes|TI hashes):\s*([^,\n]*)/gi;
    let m;while((m=re.exec(tail))){if(!(m[1] in kv))kv[m[1]]=m[2].trim();}
  }
  return {prompt,negative,kv};
}
function parseComfy(text){
  let o;try{o=JSON.parse(text);}catch(e){return null;}
  if(!o||typeof o!=='object')return null;
  const out={};
  if(!Array.isArray(o)){
    const nodes=Object.values(o).filter(n=>n&&typeof n==='object'&&typeof n.class_type==='string');
    if(nodes.length){
      const texts=[];
      for(const n of nodes){
        const ins=n.inputs||{},ct=String(n.class_type||'');
        if(/CLIPTextEncode|TextEncode/i.test(ct)&&typeof ins.text==='string'&&ins.text.trim())texts.push(ins.text.trim());
        if(/KSampler/i.test(ct)){
          if(ins.sampler_name&&out.sampler==null)out.sampler=ins.sampler_name;
          if(ins.steps!=null&&out.steps==null)out.steps=ins.steps;
          if(ins.seed!=null&&out.seed==null)out.seed=ins.seed;
          if(ins.cfg!=null&&out.cfg==null)out.cfg=ins.cfg;
        }
        if(/CheckpointLoader/i.test(ct)&&ins.ckpt_name&&out.model==null)out.model=ins.ckpt_name;
        if(/EmptyLatentImage|EmptySD3LatentImage/i.test(ct)){
          if(ins.width&&out.width==null)out.width=ins.width;
          if(ins.height&&out.height==null)out.height=ins.height;
        }
      }
      if(texts.length){
        const negIdx=texts.findIndex(t=>/^(worst quality|low quality|lowres|bad anatomy|bad hands|blurry|negative|nsfw|text,|watermark)/i.test(t));
        if(negIdx>=0){out.negativePrompt=texts[negIdx];out.prompt=texts.find((_,i)=>i!==negIdx);}
        else{out.prompt=texts[0];if(texts.length>1)out.negativePrompt=texts[1];}
      }
      out.workflowNodes=nodes.length;
      if(out.width&&out.height)out.size=out.width+'×'+out.height;
      return out;
    }
    if(Array.isArray(o.nodes)){
      const nodes=o.nodes;
      out.workflowNodes=nodes.length;
      const models=[];
      for(const n of nodes){
        if(!n||typeof n!=='object')continue;
        const vals=n.widgets_values,type=String(n.type||'');
        if(/KSampler/i.test(type)&&Array.isArray(vals)){
          if(out.seed==null&&typeof vals[0]==='number')out.seed=vals[0];
          if(out.steps==null&&typeof vals[2]==='number')out.steps=vals[2];
          if(out.cfg==null&&typeof vals[3]==='number')out.cfg=vals[3];
          if(out.sampler==null&&typeof vals[4]==='string')out.sampler=vals[4];
        }
        if(/CheckpointLoader/i.test(type)&&Array.isArray(vals)&&typeof vals[0]==='string')models.push(vals[0]);
        if(/CLIPTextEncode/i.test(type)&&Array.isArray(vals)&&typeof vals[0]==='string'&&out.prompt==null)out.prompt=vals[0];
      }
      if(models.length)out.model=models[0];
      return out;
    }
  }
  return null;
}
function parseNovel(text){
  let o;try{o=JSON.parse(text);}catch(e){return null;}
  if(!o||typeof o!=='object'||Array.isArray(o))return null;
  if(o.steps==null&&o.prompt==null&&o.sampler==null)return null;
  const out={};
  if(typeof o.prompt==='string')out.prompt=o.prompt;
  if(typeof o.uc==='string')out.negativePrompt=o.uc;
  else if(typeof o.negative_prompt==='string')out.negativePrompt=o.negative_prompt;
  for(const [src,dst] of [['steps','steps'],['sampler','sampler'],['seed','seed'],['scale','cfg'],['cfg','cfg'],['model','model'],['width','width'],['height','height']]){
    if(o[src]!=null&&out[dst]==null)out[dst]=o[src];
  }
  if(out.width&&out.height)out.size=out.width+'×'+out.height;
  return out;
}
function mergeParams(dst,src){
  if(!src)return;
  for(const k of Object.keys(src)){
    const v=src[k];
    if(v===undefined||v===null||v==='')continue;
    if(dst[k]===undefined||dst[k]===null||dst[k]==='')dst[k]=v;
  }
  if(src.width&&src.height&&!dst.size)dst.size=src.width+'×'+src.height;
}

/* ---------- 判定引擎 ---------- */
const GEN_RATIOS=[[1,1],[4,3],[3,4],[3,2],[2,3],[16,9],[9,16],[7,4],[4,7],[5,4],[4,5]];
function isTypicalGenSize(w,h){
  if(!(w>=512&&h>=512)||w%64||h%64)return false;
  const r=w/h;
  return GEN_RATIOS.some(([a,b])=>Math.abs(r-a/b)<=0.012);
}
function analyze(items,probe){
  const evidence=[],params={},seen=new Set();
  function add(level,title,param,value,block,why){
    const k=level+'|'+title+'|'+param;
    if(seen.has(k))return;
    seen.add(k);
    evidence.push({level,title,param:String(param||''),value:clip(String(value==null?'':value),500),block:String(block||''),why});
  }
  items.forEach(it=>{
    const raw=it.full!==undefined?it.full:it.value;
    const val=String(raw==null?'':raw);
    const key=String(it.key||'');
    const fld=fieldOf(it);
    const lowerFld=fld.toLowerCase();
    const snips=Array.isArray(it.snips)?it.snips.join(' | '):'';
    let touched=false;
    const touch=()=>{touched=true;};

    /* 1. IPTC digitalSourceType：直接来源声明 */
    if(/digitalSourceType/i.test(key)||/(trainedAlgorithmicMedia|compositeWithTrainedAlgorithmicMedia)/i.test(val)){
      const m=val.match(/trainedAlgorithmicMedia|compositeWithTrainedAlgorithmicMedia|algorithmicMedia|virtualRecording/i);
      if(m){
        add('hard','IPTC 数字来源类型',key,val,it.block,'digitalSourceType 字段属于 IPTC / C2PA 标准中明确的 AI 生成或合成来源声明。');
        touch();
      }
    }

    /* 2. C2PA / JUMBF 内容凭证 */
    const isC2=/c2pa|jumbf|content credentials/i.test(key+' '+it.value)||Array.isArray(it.snips);
    if(isC2){
      const markers=c2paMarkers(snips+' '+val);
      if(markers.length){
        add('hard','C2PA 清单含 AI 生成标记',key,markers.join(', '),it.block,'C2PA / JUMBF 清单中读取到 AI 生成来源声明或生成工具名称，属于直接生成记录。');
      }else{
        add('strong','C2PA / JUMBF 内容凭证',key,it.value,it.block,'文件包含 Content Credentials 溯源清单，但未读取到明确的 AI 标记；可能来自相机、编辑器或其他签名工具。');
      }
      touch();
    }

    if(/^<[^>]*bytes[^>]*>$/.test(it.value)&&!it.snips)return;

    /* 3. Automatic1111 / Forge parameters（PNG 文本块或任意文本字段） */
    if(!touched&&looksA1111(val)){
      const p=splitA1111(val);
      if(p.prompt)params.prompt=params.prompt||p.prompt;
      if(p.negative)params.negativePrompt=params.negativePrompt||p.negative;
      if(p.kv.Steps!=null&&params.steps==null)params.steps=p.kv.Steps;
      if(p.kv.Sampler&&params.sampler==null)params.sampler=p.kv.Sampler;
      if(p.kv['CFG scale']&&params.cfg==null)params.cfg=p.kv['CFG scale'];
      if(p.kv.Seed&&params.seed==null)params.seed=p.kv.Seed;
      if(p.kv.Size&&params.size==null)params.size=p.kv.Size;
      if(p.kv.Model&&params.model==null)params.model=p.kv.Model;
      if(p.kv['Model hash']&&params.modelHash==null)params.modelHash=p.kv['Model hash'];
      if(p.kv.Version&&params.version==null)params.version=p.kv.Version;
      if(lowerFld==='parameters'){
        add('hard','Stable Diffusion 生成参数',key,val,it.block,'PNG 文本块 parameters 保存了 Automatic1111 / Forge 写入的提示词、采样器、步数与种子。');
      }else{
        add('hard','生成参数文本残留',key,val,it.block,'元数据文本出现 Automatic1111 风格的提示词、采样器、步数或种子结构。');
      }
      touch();
    }

    /* 4. ComfyUI 节点图 / 工作流 */
    if(!touched&&/"class_type"|"nodes"\s*:|KSampler|CLIPTextEncode/i.test(val)){
      const p=parseComfy(val);
      if(p&&p.workflowNodes){
        mergeParams(params,p);
        add('hard','ComfyUI 工作流',key,val,it.block,'PNG 文本块 workflow 保存了 ComfyUI 的完整节点工作流，仅 AI 生成流程会产生该字段。');
        touch();
      }
    }

    /* 5. NovelAI / SD JSON 生成参数 */
    if(!touched&&/"steps"\s*:|"sampler"\s*:|"seed"\s*:/i.test(val)){
      const p=parseNovel(val);
      if(p&&(p.prompt!=null||p.steps!=null)&&(p.negativePrompt!=null||p.sampler!=null||p.cfg!=null)){
        mergeParams(params,p);
        add('hard','NovelAI / SD 生成参数',key,val,it.block,'Comment 字段内的 JSON 含 prompt、steps、sampler、seed 等生成参数。');
        touch();
      }
    }

    /* 6. Photoshop 生成式填充 / 扩展等 AI 编辑记录（仅在明确生成式操作或历史记录中的 Firefly 命中） */
    if(!touched&&(/generative\s*(fill|expand|remove|layer)|生成式(填充|扩展|移除)/i.test(val)||(/history/i.test(key)&&/firefly/i.test(val)))){
      add('hard','Photoshop 生成式编辑记录',key,val,it.block,'元数据历史或注释中包含 Generative Fill / Firefly 等生成式 AI 编辑操作。');
      touch();
    }

    /* 7. AI 生成软件签名字段 */
    const gensAll=findGenerators(val,false);
    const isSoftwareField=SPECIAL_FIELDS.test(fld)||SPECIAL_FIELDS.test(key);
    if(!touched&&gensAll.length&&isSoftwareField){
      add('hard','AI 生成软件签名',key,gensAll.join(', '),it.block,'Software、CreatorTool 或 Generator 等字段直接写着 AI 生成工具名称。');
      touch();
    }

    /* 8. 生成参数类字段名 */
    if(!touched&&PARAM_FIELDS.test(fld)&&val&&!/^<[^>]*bytes[^>]*>$/.test(it.value)){
      add('strong','生成参数字段',key,val,it.block,'字段名包含提示词、负面提示词、种子、采样器、步数或工作流等生成参数关键词。');
      touch();
    }

    /* 9. 通用 AI 工具名称（仅无歧义名称，避免普通描述误报） */
    if(!touched){
      const gensStrict=findGenerators(val,true);
      if(gensStrict.length){
        add('strong','AI 工具名称命中',key,gensStrict.join(', '),it.block,'元数据文本中出现 AI 生成工具名称，但缺少结构化生成记录，属于强线索。');
        touch();
      }
    }
  });

  /* 10. 弱参考特征：典型生成模型输出尺寸 */
  if(probe&&probe.width&&probe.height&&isTypicalGenSize(probe.width,probe.height)){
    add('weak','典型 AI 生成尺寸','Resolution',probe.width+'×'+probe.height,'Image header','该分辨率与扩散模型常见输出尺寸一致，仅作参考特征，不能单独作为判定依据。');
  }
  if(params.width&&params.height&&!params.size)params.size=params.width+'×'+params.height;
  delete params.width;delete params.height;

  const hard=evidence.filter(e=>e.level==='hard').length;
  const strong=evidence.filter(e=>e.level==='strong').length;
  const weak=evidence.filter(e=>e.level==='weak').length;
  const order={hard:0,strong:1,weak:2};
  evidence.sort((a,b)=>order[a.level]-order[b.level]);
  const verdict=hard?'confirmed':strong?'likely':'unclear';
  return {verdict,evidence,params,counts:{hard,strong,weak}};
}

/* ---------- 单文件分析 ---------- */
async function analyzeFile(file){
  if(!META)throw new Error('元数据引擎未加载');
  const buf=await file.arrayBuffer();
  const bytes=new Uint8Array(buf);
  const probe=probeImage(bytes);
  const scan=await META.inspectImage(buf);
  const items=scan.items||[],kept=scan.kept||[];
  const a=analyze(items,probe);
  const sha256=await META.sha256(bytes);
  return {name:file.name,size:file.size,probe,items,kept,sha256,...a};
}

/* ---------- 渲染 ---------- */
const LEVEL_LABEL={hard:'硬证据',strong:'强线索',weak:'参考特征'};
const VERDICT={
  confirmed:['确认含 AI 生成/编辑信息','在元数据中发现直接的 AI 生成或编辑记录，详见下方分析依据。'],
  likely:['高度疑似 AI 生成/编辑','发现 AI 工具链线索，但没有直接的生成声明，判定为高度疑似。'],
  unclear:['未发现 AI 线索 · 无法判定','未发现 AI 相关元数据。截图、社交平台转存或二次导出会清除元数据，此结果不代表图片一定不是 AI 生成。']
};
const PARAM_ROWS=[['sampler','采样器'],['steps','步数'],['seed','种子'],['cfg','CFG Scale'],['model','模型'],['modelHash','模型哈希'],['size','图片尺寸'],['version','版本'],['workflowNodes','工作流节点']];

function renderEvidence(ev){
  if(!ev.length)return `<div class="ai-empty">未命中任何 AI 相关元数据参数</div>`;
  return ['hard','strong','weak'].map(lv=>ev.filter(x=>x.level===lv).map(r=>`<div class="ev-item ev-${lv}">
    <div class="ev-top"><span class="ev-lv">${LEVEL_LABEL[lv]}</span><span class="ev-title">${esc(r.title)}</span><span class="ev-block" data-no-i18n>${esc(r.block)}</span></div>
    <div class="ev-param"><span class="ev-k" data-no-i18n>${esc(r.param)}</span><span class="ev-eq">=</span><span class="ev-v" data-no-i18n title="${esc(r.value)}">${esc(clip(r.value,180))}</span></div>
    <div class="ev-why">${esc(r.why)}</div>
  </div>`).join('')).join('');
}
function renderPromptBlock(kind,text){
  const full=String(text==null?'':text);
  if(!full.trim())return '';
  const pos=kind==='pos';
  return `<div class="ai-prompt ai-prompt-${kind}">
    <div class="ai-prompt-h"><span class="ai-prompt-tag">${pos?'正向提示词':'反向提示词'}</span><button class="ai-copy" type="button" data-copy>复制</button></div>
    <div class="ai-prompt-text" data-no-i18n data-full="${esc(full)}">${esc(clip(full,1200))}</div>
  </div>`;
}
function renderParams(p){
  p=p||{};
  const prompts=renderPromptBlock('pos',p.prompt)+renderPromptBlock('neg',p.negativePrompt);
  const rows=PARAM_ROWS.filter(([k])=>p[k]!==undefined&&p[k]!==null&&String(p[k]).trim()!=='');
  if(!prompts&&!rows.length)return '';
  return `<div class="ai-params"><div class="ai-sec-h">解析出的生成参数</div>
    ${prompts?`<div class="ai-prompts">${prompts}</div>`:''}
    ${rows.map(([k,label])=>`<div class="ai-param"><span class="ai-pk">${label}</span><div class="ai-pv" data-no-i18n>${esc(clip(String(p[k]),1200))}</div></div>`).join('')}
  </div>`;
}
function techRows(r){
  const items=r.items||[];
  const get=k=>{const it=items.find(x=>x.key===k);return it?it.value:'';};
  const cam=[get('EXIF:Make'),get('EXIF:Model')].filter(v=>v&&!/^<.*bytes.*>$/.test(v)).join(' ').trim();
  const sws=[];
  items.forEach(it=>{
    const f=fieldOf(it);
    if(!/^(Software|CreatorTool|Generator|ProcessingSoftware|softwareAgent)$/i.test(f))return;
    const v=it.value;
    if(!v||/^<.*bytes.*>$/.test(v)||sws.includes(v))return;
    sws.push(v);
  });
  const icc=(r.kept||[]).some(k=>/ICC/i.test(k.key||''));
  const p=r.probe||{};
  return [
    {k:'格式',v:p.format||'—',raw:true},
    {k:'分辨率',v:p.width&&p.height?p.width+' × '+p.height:'—',raw:true},
    {k:'位深 / 颜色',v:p.tech||'—',raw:true},
    {k:'文件大小',v:fmtSize(r.size),raw:true},
    {k:'相机 / 设备',v:cam||'未检测到',raw:!!cam},
    {k:'编辑软件',v:sws.join(' · ').slice(0,160)||'未检测到',raw:!!sws.length},
    {k:'ICC 色彩配置',v:icc?'存在':'未检测到',raw:false},
    {k:'SHA-256',v:r.sha256||'—',raw:true}
  ];
}
function renderTech(r){
  const rows=techRows(r);
  return `<div class="ai-tech"><div class="ai-sec-h">图片技术信息</div>
    <div class="ai-tech-grid">${rows.map(x=>`<div class="ai-tech-item"><span class="ai-tk">${x.k}</span><span class="ai-tv"${x.raw?' data-no-i18n':''}>${esc(x.v)}</span></div>`).join('')}</div>
  </div>`;
}
function cardHTML(r,thumb){
  const v=VERDICT[r.verdict]||VERDICT.unclear;
  const mainCount=r.evidence.filter(e=>e.level!=='weak').length;
  const metaHTML=META?META.renderItems(r.items,r.kept):'';
  return `<div class="meta-card ai-card">
    <div class="meta-card-h ai-head">
      <b>${thumb?`<img class="thumb" src="${thumb}" alt="预览">`:''}<span data-no-i18n>${esc(r.name)}</span></b>
      <span class="verdict-pill verdict-${r.verdict}">${v[0]}</span>
    </div>
    <div class="ai-reason verdict-${r.verdict}">${v[1]}</div>
    <div class="ai-stats">
      <span class="ai-stat"><b data-no-i18n>${mainCount}</b><span>项分析依据</span></span>
      <span class="ai-stat" data-no-i18n>${r.probe&&r.probe.width?r.probe.width+' × '+r.probe.height:''}</span>
      <span class="ai-stat" data-no-i18n>${fmtSize(r.size)}</span>
    </div>
    <div class="ai-section">
      <div class="ai-sec-h">分析依据</div>
      ${renderEvidence(r.evidence)}
    </div>
    ${renderParams(r.params)}
    ${renderTech(r)}
    <details class="meta-details"><summary><span>全部元数据清单</span> <span data-no-i18n>(${r.items.length+(r.kept||[]).length})</span></summary>${metaHTML}</details>
  </div>`;
}

/* ---------- 工具注册 ---------- */
L.registerPart('img-ai-detect',root=>{
  let files=[];
  const cache=new Map(),failSet=new Set();
  root.innerHTML=`
    ${dropHTML('拖入图片，或点击选择','分析 C2PA、AI 标签、提示词、工作流与 EXIF，识别是否 AI 生成并给出依据','image/jpeg,image/png,image/webp,image/gif,.jpg,.jpeg,.png,.webp,.gif')}
    <div class="filelist" id="list"></div>
    <div class="btn-row" id="acts" style="display:none;margin-top:16px">
      <button class="btn primary" id="exportBtn">导出 JSON 报告</button>
      <button class="btn" id="clear">清空</button>
    </div>
    <div id="out"></div>
    <div class="meta-disclaimer" style="margin-top:14px">⚠️ 本工具基于元数据与容器结构取证，不分析像素内容。截图、转存或二次导出会清除元数据；像素级隐形水印（如 SynthID）与纯像素 AI 检测不在本工具能力范围内。</div>`;
  const input=$('#file',root),drop=$('#drop',root),list=$('#list',root),acts=$('#acts',root),out=$('#out',root);
  out.addEventListener('click',async e=>{
    const b=e.target.closest&&e.target.closest('.ai-copy');
    if(!b)return;
    const box=b.closest('.ai-prompt'),t=box&&box.querySelector('.ai-prompt-text');
    if(!t)return;
    try{ await navigator.clipboard.writeText(t.dataset.full||t.textContent); toast('已复制'); }
    catch(err){ toast('复制失败，请手动选择文本'); }
  });

  function okFile(f){return /^image\/(jpeg|png|webp|gif)$/i.test(f.type)||/\.(jpe?g|png|webp|gif)$/i.test(f.name);}
  function renderList(){
    list.innerHTML=files.map((f,i)=>`<div class="fileitem"><span>🖼️</span><span class="fn" data-no-i18n>${esc(f.name)}</span><span class="sz" data-no-i18n>${fmtSize(f.size)}</span><button class="x" data-i="${i}" title="移除">✕</button></div>`).join('');
    $$('.x',list).forEach(b=>b.onclick=()=>{
      const f=files[+b.dataset.i];files.splice(+b.dataset.i,1);cache.delete(f);failSet.delete(f);renderList();renderOut();
    });
  }
  function buildReport(rows){
    return {
      tool:'LocalTools AI Image Inspector',version:1,generatedAt:new Date().toISOString(),
      note:'Read-only analysis based on metadata and container structure; pixel-level detection is not included.',
      files:rows.map(r=>({
        file:r.name,size:r.size,sha256:r.sha256,
        format:r.probe.format,width:r.probe.width||null,height:r.probe.height||null,color:r.probe.tech||null,
        verdict:r.verdict,
        evidence:r.evidence.map(e=>({level:e.level,title:e.title,parameter:e.param,value:e.value,block:e.block,reason:e.why})),
        parameters:r.params,
        metadata:{
          items:r.items.map(it=>({category:it.cat,key:it.key,value:it.full!==undefined?it.full:it.value,block:it.block,bytes:it.bytes})),
          kept:r.kept
        }
      }))
    };
  }
  function renderOut(){
    const rows=files.filter(f=>cache.has(f)).map(f=>({r:cache.get(f),f}));
    const failed=files.filter(f=>failSet.has(f)).map(f=>f.name);
    if(!files.length){
      out.innerHTML='';acts.style.display='none';return;
    }
    acts.style.display=rows.length?'flex':'none';
    if(!rows.length&&!failed.length){out.innerHTML='';return;}
    const failHTML=failed.length?`<div class="note" style="color:var(--danger);margin-bottom:12px">⚠️ <span>分析失败</span>: <span>文件损坏或格式不受支持</span>${failed.map(x=>`<br>· <span data-no-i18n>${esc(x)}</span>`).join('')}</div>`:'';
    if(!rows.length){out.innerHTML=`<div class="result">${failHTML}</div>`;return;}
    const cnt={confirmed:0,likely:0,unclear:0};
    rows.forEach(x=>cnt[x.r.verdict]++);
    out.innerHTML=`<div class="result">
      <div class="meta-summary ai-overview">
        <span>已分析</span><b data-no-i18n>${rows.length}</b><span>个文件</span>
        <span class="ov-sep">·</span>
        <span class="ov-i verdict-confirmed"><span>确认含 AI 生成/编辑信息</span><b data-no-i18n>${cnt.confirmed}</b></span>
        <span class="ov-i verdict-likely"><span>高度疑似 AI 生成/编辑</span><b data-no-i18n>${cnt.likely}</b></span>
        <span class="ov-i verdict-unclear"><span>未发现 AI 线索 · 无法判定</span><b data-no-i18n>${cnt.unclear}</b></span>
      </div>
      ${failHTML}
      ${rows.map(x=>cardHTML(x.r,x.r.thumb)).join('')}
    </div>`;
    $('#exportBtn',root).onclick=()=>{
      const report=buildReport(rows.map(x=>x.r));
      download(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}),'localtools-ai-report.json');
    };
  }
  async function analyzeNew(added){
    acts.style.display='none';
    for(let i=0;i<added.length;i++){
      const f=added[i];
      failSet.delete(f);
      out.innerHTML=`<div class="empty"><span>正在分析…</span> <span data-no-i18n>(${i+1}/${added.length}) ${esc(f.name)}</span></div>`;
      try{
        const r=await analyzeFile(f);
        r.thumb=makeThumbURL(f);
        cache.set(f,r);
      }catch(e){
        failSet.add(f);
      }
    }
    renderOut();
  }
  const onFiles=fs=>{
    const ok=fs.filter(okFile);
    if(!ok.length){toast('请选择 JPG / PNG / WebP / GIF 图片');return;}
    files=files.concat(ok);renderList();analyzeNew(ok);
  };
  bindDrop(drop,input,onFiles);
  root.__addFiles=onFiles;
  $('#clear',root).onclick=()=>{
    files=[];failSet.clear();cache.clear();clearPreviewURLs();
    renderList();out.innerHTML='';acts.style.display='none';
  };
});

/* 供测试或二次开发只读调用 */
window.LT_AI={analyze,analyzeFile,probeImage,analyzeItems:analyze};

})();
