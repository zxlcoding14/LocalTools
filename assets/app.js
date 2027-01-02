/* LocalTools · 主逻辑 */
(function(){
'use strict';

/* ---------- 工具注册 ---------- */
const TOOLS = [
  // 图片
  {id:'img-compress', group:'image',  icon:'🗜️', name:'图片压缩',     desc:'按质量或指定大小（如 200K/1M）压缩，实时预览体积'},
  {id:'img-convert',  group:'image',  icon:'🔄', name:'图片格式转换', desc:'JPG/PNG/WebP/BMP 格式互转'},
  {id:'img-resize',   group:'image',  icon:'📐', name:'图片缩放',     desc:'按比例或指定尺寸缩放图片'},
  {id:'id-photo',     group:'image',  icon:'🪪', name:'证件照处理器', desc:'一寸二寸等规格裁剪、换底色、压缩至指定 KB 与排版打印'},
  {id:'img-crop',     group:'image',  icon:'✂️', name:'图片裁剪',     desc:'自由框选与常用比例，支持证件照尺寸'},
  {id:'img-rotate',   group:'image',  icon:'🔃', name:'旋转与翻转',   desc:'批量 90°/180° 旋转、水平与垂直翻转'},
  {id:'img-watermark',group:'image',  icon:'💧', name:'图片加水印',   desc:'文字水印支持中文，可调透明度与平铺'},
  {id:'img-inpaint',  group:'image',  icon:'🧽', name:'图片去水印',   desc:'框选或涂抹水印、日期戳与瑕疵区域，本地修复背景'},
  {id:'img-hand-remove',group:'image',icon:'✍️', name:'照片去手写',   desc:'一键自动检测并擦除手写笔迹，保留纸面背景'},
  {id:'img-png-svg',  group:'image',  icon:'✒️', name:'PNG 转 SVG',   desc:'一键批量将 PNG/JPG 转为 SVG 矢量路径，可缩放不模糊'},
  {id:'img-grid',     group:'image',  icon:'🔲', name:'九宫格切图',   desc:'按行列均匀切割，一键打包 ZIP'},
  {id:'img-stitch',   group:'image',  icon:'🧵', name:'图片拼接',     desc:'多张图片纵向、横向或网格拼接为一张长图'},
  {id:'img-mosaic',   group:'image',  icon:'🪟', name:'图片打码',     desc:'框选区域加马赛克或模糊，保护隐私信息'},
  {id:'img-base64',   group:'image',  icon:'🖇️', name:'图片 Base64',  desc:'图片转 Data URL / Base64，或把 Base64 还原为图片'},
  {id:'img-heic',     group:'image',  icon:'📱', name:'HEIC 转换',    desc:'HEIC / HEIF 转 JPG / PNG / WebP'},
  {id:'img-svg-ico',  group:'image',  icon:'🎨', name:'SVG 转 PNG/ICO', desc:'SVG 转 PNG 或 Windows 多尺寸 ICO 图标'},
  {id:'img-palette',  group:'image',  icon:'🎨', name:'图片取色调色板', desc:'点击取色、提取主色，导出 HEX/RGB/HSL 与 CSS/JSON/PNG 色卡'},
  // 程序员工具
  {id:'dev-json',     group:'dev',    icon:'🧩', name:'JSON 格式化',  desc:'格式化、压缩、校验 JSON'},
  {id:'dev-base64',   group:'dev',    icon:'🔤', name:'Base64 编解码',desc:'文本与 Base64 相互转换，支持 UTF-8'},
  {id:'dev-hash',     group:'dev',    icon:'#️⃣', name:'哈希计算',     desc:'SHA-1/256/384/512 文本哈希'},
  {id:'dev-qrcode',   group:'dev',    icon:'🔳', name:'二维码生成',   desc:'生成二维码，可导出 PNG/SVG'},
  {id:'dev-uuid',     group:'dev',    icon:'🎲', name:'UUID 生成',    desc:'批量生成 UUID v4'},
  {id:'dev-timestamp',group:'dev',    icon:'🕒', name:'时间戳转换',   desc:'Unix 秒/毫秒与日期时间互转，含 UTC/ISO'},
  {id:'dev-url',      group:'dev',    icon:'🔗', name:'URL 编解码',   desc:'URL 编码解码，自动解析查询参数'},
  {id:'dev-regex',    group:'dev',    icon:'🧪', name:'正则测试器',   desc:'实时高亮匹配、捕获组与常用表达式预设'},
  {id:'dev-diff',     group:'dev',    icon:'↔️', name:'文本 Diff',    desc:'逐行对比两段文本，高亮新增与删除'},
  {id:'dev-jwt',      group:'dev',    icon:'🔑', name:'JWT 解码',     desc:'解码 Header/Payload 与过期时间，不校验签名'},
  {id:'dev-color',    group:'dev',    icon:'🎨', name:'颜色转换',     desc:'HEX / RGB / HSL 互转与取色器预览'},
  {id:'dev-random',   group:'dev',    icon:'🔐', name:'安全随机生成', desc:'Web Crypto 生成密码与随机字符串，含熵评估'},
  {id:'dev-json-to-ts',group:'dev',   icon:'📜', name:'JSON 转 TS',   desc:'从 JSON 推断并生成 TypeScript 接口'},
  {id:'dev-html-escape',group:'dev',  icon:'🏷️', name:'HTML 转义',   desc:'HTML 实体转义与反转义'},
  {id:'dev-base',     group:'dev',    icon:'🔢', name:'进制转换',     desc:'二/八/十/十六进制与 Base36 互转'},
  {id:'json-convert', group:'dev',    icon:'🧮', name:'JSON·CSV·YAML 转换', desc:'三种数据格式互转，自动识别输入格式'},
  {id:'qr-scan',      group:'dev',    icon:'📷', name:'二维码识别',   desc:'批量识别图片中的二维码内容'},
  {id:'dev-case',     group:'dev',    icon:'🔤', name:'命名风格转换', desc:'驼峰、下划线、短横线等标识符风格互转'},
  {id:'dev-sql',      group:'dev',    icon:'🗃️', name:'SQL 格式化',   desc:'关键字规范化、子句换行与括号缩进'},
  {id:'dev-cron',     group:'dev',    icon:'⏰', name:'Cron 表达式解析', desc:'解析字段含义并预测未来执行时间'},
  // PDF（置于最下方）
  {id:'pdf-merge',      group:'pdf', icon:'📎', name:'PDF 合并',     desc:'多个 PDF 按顺序合并为一个'},
  {id:'img-to-pdf',     group:'pdf', icon:'🖼️', name:'图片转 PDF',   desc:'多张图片合成一个 PDF 文件'},
  {id:'pdf-to-image',   group:'pdf', icon:'📸', name:'PDF 转图片',   desc:'每页导出 PNG/JPG，可打包 ZIP'},
  {id:'pdf-compress',   group:'pdf', icon:'🗜️', name:'PDF 压缩',     desc:'有损重编码，显著减小体积'},
  {id:'pdf-watermark',  group:'pdf', icon:'💧', name:'PDF 添加水印', desc:'叠加文字或图片印章水印，支持中文'},
  {id:'pdf-text',       group:'pdf', icon:'📝', name:'PDF 提取文字', desc:'提取可复制文本，导出 TXT'},
  {id:'pdf-office',     group:'pdf', icon:'🔁', name:'PDF 与 Office 互转', desc:'PDF 转 Word / Excel / PPT，Word、Excel 转 PDF'},
  {id:'pdf-sign',       group:'pdf', icon:'✍️', name:'PDF 电子签名', desc:'手写或打字签名，拖放定位到指定页并导出 PDF'},
  {id:'pdf-number',     group:'pdf', icon:'🔢', name:'PDF 添加页码', desc:'批量添加页码、页眉或页脚，支持奇偶页范围'},
  {id:'csv-xlsx',       group:'pdf', icon:'📊', name:'CSV ↔ Excel 互转', desc:'CSV 与 XLSX 双向批量转换，支持多工作表'},
  {id:'pdf-pages',      group:'pdf', icon:'📑', name:'PDF 页面整理', desc:'重排、拆分、提取、删除、旋转与插入空白页'},
  {id:'excel-merge-split',group:'pdf',icon:'🗂️',name:'Excel 合并 / 拆分', desc:'多工作簿合并，或按工作表、行数拆分为多个文件'},
  {id:'docx-to-md',     group:'pdf', icon:'📝', name:'Word 转 Markdown', desc:'批量提取 DOCX 标题、表格与图片，导出 Markdown 与 HTML'},
  {id:'html-to-pdf',    group:'pdf', icon:'📄', name:'HTML / Markdown 转 PDF 与长图', desc:'安全渲染 Markdown 或 HTML，导出分页 PDF 与整页长图'},
  // 音频与视频
  {id:'ai-detect', group:'media', icon:'🔎', name:'AI 内容识别', desc:'图片、音频与视频元数据取证，判断是否 AI 生成并导出报告'},
  {id:'video-frames', group:'media', icon:'🎞️', name:'视频取帧', desc:'按时间点或均匀抽帧，支持九宫格拼图与单帧下载'},
  {id:'video-to-gif', group:'media', icon:'🌀', name:'视频转 GIF', desc:'截取视频片段生成循环 GIF，可调帧率、宽度与画质'},
  {id:'audio-convert', group:'media', icon:'🔄', name:'音频格式转换', desc:'MP3 / WAV / FLAC / OGG / M4A 互转，支持采样率与声道调整'},
  {id:'audio-trim', group:'media', icon:'✂️', name:'音频裁剪拼接', desc:'波形选区试听、多文件按序拼接，支持淡入淡出'},
  {id:'audio-volume', group:'media', icon:'🎚️', name:'音量调整', desc:'增益、峰值标准化、淡入淡出、倒放与变速'},
  {id:'audio-denoise', group:'media', icon:'🔇', name:'音频降噪', desc:'频谱门限抑制背景噪声，适合语音与环境录音'},
  {id:'audio-metadata-clean', group:'media', icon:'🧹', name:'音频元数据清除', desc:'查看并无损移除 ID3 / RIFF INFO / Vorbis 等音频标签'},
  {id:'video-extract-audio', group:'media', icon:'🎵', name:'视频提取音频', desc:'从 MP4 / MOV / WebM 提取音轨，导出 WAV 或 MP3'},
  {id:'video-trim', group:'media', icon:'⏱️', name:'视频裁剪', desc:'按起止时间裁剪视频片段，实时导出 WebM'},
  {id:'video-compress', group:'media', icon:'📉', name:'视频压缩与转码', desc:'调整分辨率、帧率与码率压缩视频，MP4 可转 WebM'},
  {id:'video-audio', group:'media', icon:'🔀', name:'视频静音与替换音轨', desc:'移除视频音轨，或用新音频替换原音轨'},
  {id:'images-to-video', group:'media', icon:'🎥', name:'图片合成视频', desc:'多张图片按顺序合成 MP4，支持转场与背景色'},
  {id:'media-recorder', group:'media', icon:'🎙️', name:'录音与录屏', desc:'浏览器录制麦克风、摄像头或屏幕，导出 WebM'},
  {id:'subtitle-convert', group:'media', icon:'📝', name:'字幕转换', desc:'SRT / VTT 互转，支持时间轴偏移与缩放'},
  // 文本工具
  {id:'text-wordcount', group:'text', icon:'📊', name:'字数统计',      desc:'统计字符、汉字、单词、行数、段落与阅读时长'},
  {id:'text-encrypt',   group:'text', icon:'🛡️', name:'文本加密',      desc:'AES-256-GCM 加密解密文本'},
  {id:'text-encoding',  group:'text', icon:'🈶', name:'文本编码转换',  desc:'GBK / Big5 / Shift_JIS 等旧编码修复为 UTF-8'},
  {id:'text-markdown',  group:'text', icon:'📝', name:'Markdown 转 HTML', desc:'安全渲染 Markdown 并导出 HTML 文档'},
  {id:'text-batch-replace',group:'text',icon:'🔁',name:'文本批量替换与行处理', desc:'正则替换、去空行去重、排序、加行号与人民币大写'},
  // 文件与压缩
  {id:'file-compress',   group:'file',  icon:'🗜️', name:'ZIP 打包',      desc:'把多个文件或文件夹打包成 ZIP，保留目录结构，可调压缩级别与 AES-256 加密'},
  {id:'file-extract',    group:'file',  icon:'📂', name:'ZIP 解包',      desc:'批量导入多个压缩包，勾选提取文件，支持 ZipCrypto 与 AES 密码'},
  {id:'file-hash',       group:'file',  icon:'🔏', name:'文件哈希校验',  desc:'批量计算文件 MD5 / SHA-1 / SHA-256 等哈希，可粘贴期望值比对'},
  {id:'file-rename',     group:'file',  icon:'🏷️', name:'文件批量重命名', desc:'按前缀、后缀、查找替换与序号规则批量改名'},
  {id:'file-split',      group:'file',  icon:'✂️', name:'文件分割与合并', desc:'按大小切片打包，或按顺序拼接还原'},
  {id:'meta-clean',      group:'file',  icon:'🧹', name:'文件元数据清理', desc:'图片 / PDF / Office 元数据检测与无损清除，含 C2PA、EXIF 与 AI 标签'},
];
const GROUPS = [
  {id:'image', icon:'🖼️', name:'图片工具', desc:'压缩、转换、裁剪、证件照与图标生成'},
  {id:'media', icon:'🎬', name:'音频与视频', desc:'AI 元数据取证与音视频处理'},
  {id:'pdf',   icon:'📄', name:'PDF 与 Office', desc:'PDF 处理、签名与 Office 文档互转'},
  {id:'dev',   icon:'⌨️', name:'程序员工具', desc:'编码、转换、校验与生成'},
  {id:'text',  icon:'✏️', name:'文本工具', desc:'编码修复、统计、加密与 Markdown'},
  {id:'file',  icon:'📦', name:'文件打包', desc:'重命名、分割合并、ZIP 与元数据清理'},
];
const TOOL_META = {
  'img-compress':['批量','指定大小','预览'], 'img-convert':['批量','多格式'], 'img-resize':['批量','尺寸'],
  'id-photo':['证件照','一寸','二寸','换底色','报名','KB'], 'img-crop':['比例','证件照'], 'img-rotate':['批量','旋转'],
  'img-watermark':['中文','批量'], 'img-inpaint':['去除水印','消除水印','去日期戳','瑕疵修复','局部修复','消除文字','inpaint'], 'img-hand-remove':['一键去手写','去除手写','擦除手写','去笔迹','手写消除','笔记去字'], 'img-png-svg':['位图转矢量','矢量图','线稿','JPG 转 SVG','矢量化','图片转 SVG','批量转 SVG'], 'img-grid':['切图','ZIP'], 'img-heic':['HEIC','批量'],
  'dev-json':['JSON','校验'], 'dev-base64':['编码','UTF-8'], 'dev-hash':['SHA','加密'],
  'dev-qrcode':['PNG','SVG'], 'dev-uuid':['批量','随机'], 'dev-timestamp':['UTC','ISO'],
  'dev-url':['编码','参数'], 'dev-regex':['实时','高亮'], 'dev-diff':['对比','高亮'],
  'dev-jwt':['解码','JWT'], 'dev-color':['HEX','取色器'], 'dev-random':['安全','密码'],
  'dev-json-to-ts':['TypeScript','类型'], 'dev-html-escape':['HTML','实体'], 'dev-base':['二进制','十六进制'],
  'pdf-merge':['批量','合并'], 'img-to-pdf':['图片','合成'],
  'pdf-to-image':['PNG','ZIP'], 'pdf-compress':['压缩','体积'],
  'pdf-watermark':['中文','水印'], 'pdf-text':['文本','TXT'],
  'pdf-office':['PDF','Word','Excel','PPT','DOCX','XLSX','PPTX','CSV','A4','互转','可编辑','高保真','PDF 转 Word','PDF 转 Excel','PDF 转 PPT','Word 转 PDF','Excel 转 PDF'],
  'pdf-sign':['手写签名','电子签名','盖章','合同','签名'],
  'pdf-number':['页码','页眉','页脚'],
  'ai-detect':['AI 图片识别','AI 音频识别','AI 视频识别','AI 检测','取证','C2PA','特殊参数'],
  'video-frames':['封面','九宫格','批量'], 'video-to-gif':['GIF','循环','压缩'],
  'audio-convert':['格式','采样率','WAV','音频压缩','目标大小','MP3'], 'audio-trim':['波形','拼接','淡入淡出'],
  'audio-volume':['增益','标准化','倒放'], 'audio-denoise':['降噪','语音'], 'audio-metadata-clean':['隐私','ID3','无损'],
  'video-extract-audio':['音轨','WAV'], 'video-trim':['片段','WebM'], 'video-compress':['压缩','目标大小'],
  'video-audio':['静音','替换音轨'], 'images-to-video':['MP4','转场'], 'media-recorder':['录音','录屏'], 'subtitle-convert':['SRT','VTT','时间轴'],
  'file-compress':['ZIP','批量','文件夹'], 'file-extract':['解包','密码','批量'],
  'img-stitch':['长图','网格','批量'], 'img-mosaic':['隐私','框选','马赛克'], 'img-base64':['Data URL','编码'],
  'img-svg-ico':['SVG','PNG','ICO'],
  'json-convert':['YAML','CSV','JSON'], 'qr-scan':['解码','图片','批量'],
  'dev-case':['驼峰','下划线','命名'], 'dev-sql':['SQL','格式化','关键字'], 'dev-cron':['Cron','定时','预测'],
  'csv-xlsx':['CSV','XLSX','互转'],
  'text-wordcount':['字数','阅读时长'], 'text-encrypt':['AES','GCM','隐私'],
  'text-encoding':['GBK','UTF-8','乱码'], 'text-markdown':['Markdown','HTML','预览'],
  'file-hash':['MD5','SHA-256','校验'], 'file-rename':['批量','规则','序号'], 'file-split':['切片','合并','大文件'],
  'pdf-pages':['PDF 拆分','PDF 旋转','删除 PDF 页面','重排','提取','空白页','按范围拆分','每页拆成单独 PDF'],
  'excel-merge-split':['合并','按表拆分'], 'docx-to-md':['DOCX','表格','图片'],
  'html-to-pdf':['Markdown','HTML','PDF','长图','MD 转 PDF','网页转 PDF','打印'],
  'img-palette':['取色','主色','色卡'], 'text-batch-replace':['文本去重排序','去重','排序','正则','行号','按长度排序'],
  'meta-clean':['去除 EXIF','AI 元数据清除','PDF 元数据清理','Office 元数据清除','C2PA','无损','隐私','XMP']
};
TOOLS.forEach(t=>{t.tags=TOOL_META[t.id]||[];});
const FEATURED_IDS = ['img-compress','img-convert','pdf-merge','pdf-pages','dev-json','dev-base64'];
const byId = id => TOOLS.find(t=>t.id===id);
/* 保留入口但暂不放开的功能（当前全部开放） */
const COMING_SOON = new Set();
/* 已合并工具的旧入口：旧 id -> [新工具 id, 预设模式] */
const TOOL_ALIASES = {
  'pdf-to-word':['pdf-office','docx'],
  'pdf-to-excel':['pdf-office','xlsx'],
  'pdf-to-ppt':['pdf-office','pptx'],
  'word-to-pdf':['pdf-office','pdf'],
  'excel-to-pdf':['pdf-office','pdf'],
  'pdf-split':['pdf-pages','split'],
  'pdf-delete':['pdf-pages','delete'],
  'pdf-rotate':['pdf-pages','rotate'],
  'text-dedupe':['text-batch-replace','dedupe'],
  'audio-compress':['audio-convert','compress'],
  'img-exif':['meta-clean','image'],
  'img-ai-metadata':['meta-clean','image'],
  'pdf-metadata':['meta-clean','pdf'],
  'office-metadata':['meta-clean','office'],
  'img-ai-detect':['ai-detect','image'],
  'audio-ai-detect':['ai-detect','audio'],
  'video-ai-detect':['ai-detect','video']
};
const homeState = {q:'',group:'all'};

/* ---------- 主题 ---------- */
function initTheme(){
  const saved = localStorage.getItem('lt-theme');
  const dark = saved ? saved==='dark' : (window.matchMedia && matchMedia('(prefers-color-scheme:dark)').matches);
  document.documentElement.setAttribute('data-theme', dark?'dark':'light');
}
function toggleTheme(){
  const cur = document.documentElement.getAttribute('data-theme');
  const next = cur==='dark'?'light':'dark';
  document.documentElement.setAttribute('data-theme',next);
  localStorage.setItem('lt-theme',next);
}

/* ---------- 语言选择器（自定义下拉，原生 select 仅作值同步与测试兼容） ---------- */
const LANG_CODES = {en:'EN', zh:'ZH', ru:'RU', ja:'JA', ko:'KO', es:'ES', fr:'FR', de:'DE', pt:'PT'};
function initLangPicker(){
  const picker=$('#langPicker'), btn=$('#langBtn'), menu=$('#langMenu'), cur=$('#langCurrent'), sel=$('#langSelect');
  if(!picker||!btn||!menu||!sel) return;
  const list = (window.LT_I18N&&window.LT_I18N.LANGS) || [{id:'en',label:'English'},{id:'zh',label:'中文'},{id:'ru',label:'Русский'}];
  sel.innerHTML = list.map(l=>`<option value="${esc(l.id)}">${esc(l.label||l.native||l.id)}</option>`).join('');
  menu.innerHTML = list.map(l=>`<button type="button" class="lang-opt" id="langOpt-${esc(l.id)}" role="option" data-lang="${esc(l.id)}" aria-selected="false">
      <span class="lang-code">${esc(LANG_CODES[l.id]||String(l.id).toUpperCase())}</span>
      <span class="lang-name">${esc(l.label||l.native||l.id)}</span>
      <svg class="lang-check" viewBox="0 0 16 16" aria-hidden="true"><path d="M3.2 8.4l3 3 6.6-6.8" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>
    </button>`).join('');
  const opts=$$('.lang-opt',menu);
  let activeIdx=0, open=false;
  const current=()=> (window.LT_I18N&&window.LT_I18N.getLang()) || sel.value || 'en';
  function markActive(){
    opts.forEach((o,i)=>o.classList.toggle('active',i===activeIdx));
    if(open && opts[activeIdx]) btn.setAttribute('aria-activedescendant',opts[activeIdx].id);
  }
  function sync(){
    const l=current();
    const item=list.find(x=>x.id===l)||list[0];
    if(cur) cur.textContent=item.label||item.native||item.id;
    if(sel.value!==l) sel.value=l;
    opts.forEach(o=>{ const on=o.dataset.lang===l; o.classList.toggle('selected',on); o.setAttribute('aria-selected',on?'true':'false'); });
    picker.dataset.lang=l;
  }
  function setOpen(v){
    open=!!v;
    picker.classList.toggle('open',open);
    btn.setAttribute('aria-expanded',open?'true':'false');
    menu.setAttribute('aria-hidden',open?'false':'true');
    if(open){
      activeIdx=Math.max(0,opts.findIndex(o=>o.dataset.lang===current()));
      markActive();
    }else{
      btn.removeAttribute('aria-activedescendant');
    }
  }
  function choose(id){
    if(!id) return;
    setOpen(false);
    if(id!==current()){
      sel.value=id;
      sel.dispatchEvent(new Event('change',{bubbles:true}));
    }else sync();
  }
  btn.addEventListener('click',e=>{ e.stopPropagation(); setOpen(!open); });
  menu.addEventListener('click',e=>{ const o=e.target.closest('.lang-opt'); if(o) choose(o.dataset.lang); });
  document.addEventListener('click',e=>{ if(open && !picker.contains(e.target)) setOpen(false); });
  picker.addEventListener('keydown',e=>{
    if(e.key==='Escape'){ if(open){ e.preventDefault(); setOpen(false); btn.focus(); } return; }
    if(e.key==='ArrowDown'||e.key==='ArrowUp'){
      e.preventDefault();
      if(!open){ setOpen(true); return; }
      activeIdx=(activeIdx+(e.key==='ArrowDown'?1:-1)+opts.length)%opts.length;
      markActive();
      return;
    }
    if(e.key==='Home'||e.key==='End'){ if(!open) return; e.preventDefault(); activeIdx=e.key==='Home'?0:opts.length-1; markActive(); return; }
    if(e.key==='Enter'||e.key===' '){ if(open){ e.preventDefault(); choose(opts[activeIdx]?.dataset.lang); } else if(document.activeElement===btn){ e.preventDefault(); setOpen(true); } return; }
    if(e.key==='Tab'){ setOpen(false); }
  });
  opts.forEach((o,i)=>o.addEventListener('mouseenter',()=>{ activeIdx=i; markActive(); }));
  sel.addEventListener('change',()=>{ window.LT_I18N?.setLang(sel.value); sync(); });
  window.addEventListener('lt-langchange',sync);
  sync();
}

/* ---------- 通用工具 ---------- */
const $ = (s,el=document)=>el.querySelector(s);
const $$ = (s,el=document)=>[...el.querySelectorAll(s)];
function esc(s){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
function fmtSize(b){if(b<1024)return b+' B';if(b<1048576)return (b/1024).toFixed(1)+' KB';return (b/1048576).toFixed(2)+' MB';}
let toastTimer;
function toast(msg){
  let t=$('#toast');
  if(!t){t=document.createElement('div');t.id='toast';t.className='toast';document.body.appendChild(t);}
  t.textContent=msg;t.classList.add('show');clearTimeout(toastTimer);
  toastTimer=setTimeout(()=>t.classList.remove('show'),2200);
}
function readFileAsArrayBuffer(f){return f.arrayBuffer();}
function readFileAsDataURL(f){return new Promise((res,rej)=>{const r=new FileReader();r.onload=()=>res(r.result);r.onerror=rej;r.readAsDataURL(f);});}
function loadImage(src,ms=20000){return new Promise((res,rej)=>{
  const img=new Image(); let done=false;
  const timer=setTimeout(()=>{if(!done){done=true;img.src='';rej(new Error('图片解码超时'));}},ms);
  img.onload=()=>{if(done)return;done=true;clearTimeout(timer);res(img);};
  img.onerror=()=>{if(done)return;done=true;clearTimeout(timer);rej(new Error('图片解码失败，可能格式不受支持或文件损坏'));};
  img.src=src;
});}
/* 用 ObjectURL 加载文件，避免 DataURL 把多张大图转成巨大字符串吃内存 */
function loadImageFile(f){
  const url=URL.createObjectURL(f);
  return loadImage(url).then(img=>{URL.revokeObjectURL(url);return img;},err=>{URL.revokeObjectURL(url);throw err;});
}
/* 结果文件统一命名：<工具ID>-<YYYYMMDD-HHMMSS>-<原主名>.<扩展名>
 * 同任务按前缀聚合、同任务内按时间排序，并保留来源文件名；已带时间戳的名称保持不变（幂等） */
const STAMP_RE=/-\d{8}-\d{6}(?:[-.]|$)|-\d{10,13}$/;
function fileStamp(){
  const d=new Date(),p=n=>String(n).padStart(2,'0');
  return `${d.getFullYear()}${p(d.getMonth()+1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}
function currentToolId(){
  const m=/^#\/tool\/([a-z0-9-]+)/.exec(location.hash||'');
  return m?m[1]:'localtools';
}
function outName(name,task){
  const s=String(name||'output');
  const dot=s.lastIndexOf('.');
  const base=dot>0?s.slice(0,dot):s, ext=dot>0?s.slice(dot):'';
  if(STAMP_RE.test(base)) return s;
  const t=task||currentToolId();
  const clean=base.replace(/[\\/:*?"<>|]+/g,'-').slice(0,80);
  const lead=(clean===t||clean.startsWith(t+'-'))?clean:`${t}-${fileStamp()}-${clean}`;
  return lead+ext;
}
function download(blob,name){
  const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=outName(name);
  document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
}
function normRows(rows){
  const seen=new Map();
  return rows.map(r=>{
    let n=outName(r.name);
    const c=seen.get(n)||0; seen.set(n,c+1);
    if(c){ const d=n.lastIndexOf('.'); n=(d>0?n.slice(0,d):n)+'-'+(c+1)+(d>0?n.slice(d):''); }
    return {...r,name:n};
  });
}
function zipDownload(rows,filename){
  toast('正在打包…');
  const zip=new JSZip();
  normRows(rows).forEach(r=>zip.file(r.name,r.blob));
  return zip.generateAsync({type:'blob'}).then(b=>download(b,filename));
}
/* 缩略图 URL 统一管理，切换工具或重跑时释放，避免内存泄漏 */
let previewURLs=[];
function clearPreviewURLs(){previewURLs.forEach(u=>URL.revokeObjectURL(u));previewURLs=[];}
function makeThumbURL(blob){const u=URL.createObjectURL(blob);previewURLs.push(u);return u;}
/* 离开当前工具时的清理回调：用于停止离开 DOM 的播放器（如 new Audio / 自定义 AudioContext） */
const leaveHandlers=[];
function onLeave(fn){ if(typeof fn==='function') leaveHandlers.push(fn); }
/* 切换工具/返回首页前停掉所有正在播放的音视频，避免后台继续出声 */
function stopActiveMedia(){
  while(leaveHandlers.length){ const fn=leaveHandlers.pop(); try{ fn(); }catch(e){} }
  document.querySelectorAll('audio,video').forEach(m=>{ try{ m.pause(); }catch(e){} });
}
/* 浏览器切换到其他标签页时暂停正在播放的结果音频/视频（录制中的 srcObject 预览不处理） */
function pausePlayback(){
  document.querySelectorAll('audio,video').forEach(m=>{ try{ if(!m.paused && !m.srcObject) m.pause(); }catch(e){} });
}
/* 批量任务统一结果渲染：缩略图预览 + 逐个下载 + ZIP，失败项列出原因，不让界面卡在「处理中」 */
function batchResult(res,rows,failed,zipName,note){
  clearPreviewURLs(); closeCompare();
  rows=normRows(rows);
  const urls=rows.map(r=>makeThumbURL(r.blob));
  const failHTML=failed.length?`<div class="note" style="margin-bottom:12px;color:var(--danger)">⚠️ ${failed.length} 张处理失败：<br>${failed.map(esc).join('<br>')}</div>`:'';
  const okHTML=rows.length?`${note?`<div class="note privacy" style="margin-bottom:12px">${note}</div>`:''}
    <div class="filelist">${rows.map((r,i)=>`<div class="fileitem"><img class="thumb" src="${urls[i]}" data-p="${i}" alt="预览" title="点击预览结果"><span class="fn">${esc(r.name)}</span><span class="sz">${fmtSize(r.blob.size)}</span><button class="btn sm" data-p="${i}">预览</button><button class="btn sm" data-d="${i}">下载</button></div>`).join('')}</div>
    ${rows.length>1?`<div class="btn-row" style="margin-top:12px"><button class="btn primary" id="zipall">📦 打包下载 (ZIP)</button></div>`:''}`:'';
  res.innerHTML=`<div class="result">${failHTML}${okHTML}</div>`;
  $$('[data-d]',res).forEach(b=>b.onclick=()=>download(rows[+b.dataset.d].blob,rows[+b.dataset.d].name));
  $$('[data-p]',res).forEach(b=>b.onclick=()=>{
    const r=rows[+b.dataset.p];
    openCompare({before:r.orig,after:r.blob,title:r.name,
      beforeLabel:r.orig?fmtSize(r.orig.size):'',afterLabel:fmtSize(r.blob.size)});
  });
  const z=$('#zipall',res); if(z)z.onclick=()=>zipDownload(rows,zipName);
}
function canvasToBlob(canvas,type,quality,ms=15000){
  return new Promise((res,rej)=>{
    let done=false;
    const timer=setTimeout(()=>{if(!done){done=true;rej(new Error('图片编码超时，可能尺寸过大'));}},ms);
    const finish=b=>{
      if(done)return; done=true; clearTimeout(timer);
      if(b){res(b);return;}
      /* 目标格式不被支持或内存不足时回退 PNG，避免 Promise 永不结束 */
      if(type!=='image/png'){
        try{ canvas.toBlob(b2=>b2?res(b2):rej(new Error('图片编码失败')),'image/png'); }
        catch(e){ rej(new Error('图片编码失败')); }
      } else rej(new Error('图片编码失败'));
    };
    try{ canvas.toBlob(finish,type,quality); }
    catch(e){ finish(null); }
  });
}

/* 结果预览：原图 / 输出图滑动对比弹窗（blob URL 用完立即释放） */
let compareCleanup=null;
function closeCompare(){
  if(compareCleanup){compareCleanup();compareCleanup=null;}
  const old=$('#lt-compare'); if(old)old.remove();
}
function openCompare(opt){
  closeCompare();
  const hasBefore=!!opt.before;
  const beforeURL=hasBefore?URL.createObjectURL(opt.before):'';
  const afterURL=URL.createObjectURL(opt.after);
  const wrap=document.createElement('div');
  wrap.id='lt-compare'; wrap.className='cmp-modal';
  wrap.innerHTML=`
    <div class="cmp-box">
      <div class="cmp-head">
        <div class="cmp-title"><b>${esc(opt.title||'结果预览')}</b>${opt.info?`<span>${esc(opt.info)}</span>`:''}</div>
        <button class="icon-btn" id="cmp-close" title="关闭" aria-label="关闭">✕</button>
      </div>
      <div class="cmp-stage">
        ${hasBefore?`<img class="cmp-img" src="${beforeURL}" alt="原图">`:''}
        <div class="cmp-reveal" id="cmp-reveal"><img class="cmp-img" src="${afterURL}" alt="结果"></div>
        ${hasBefore?`<div class="cmp-line" id="cmp-line"></div>
        <span class="cmp-tag cmp-l">原图 ${esc(opt.beforeLabel||'')}</span>`:''}
        <span class="cmp-tag cmp-r">${esc(opt.afterLabel||'结果')}</span>
      </div>
      ${hasBefore?`<div class="cmp-bar"><span>◀ 原图</span><input type="range" id="cmp-range" min="0" max="100" value="50" aria-label="对比位置"><span>结果 ▶</span></div>`:''}
    </div>`;
  document.body.appendChild(wrap);
  const reveal=$('#cmp-reveal',wrap), line=$('#cmp-line',wrap), range=$('#cmp-range',wrap);
  if(hasBefore){
    function setPos(v){ const p=Math.max(0,Math.min(100,+v)); reveal.style.clipPath=`inset(0 0 0 ${p}%)`; line.style.left=p+'%'; }
    range.oninput=e=>setPos(e.target.value);
    setPos(50);
  }
  const cleanup=()=>{ if(beforeURL)URL.revokeObjectURL(beforeURL); URL.revokeObjectURL(afterURL); };
  compareCleanup=cleanup;
  $('#cmp-close',wrap).onclick=closeCompare;
  wrap.addEventListener('click',e=>{ if(e.target===wrap) closeCompare(); });
  const onKey=e=>{ if(e.key==='Escape') closeCompare(); };
  document.addEventListener('keydown',onKey);
  compareCleanup=()=>{ document.removeEventListener('keydown',onKey); cleanup(); };
}

/* 通用拖放+文件选择绑定 */
function bindDrop(zone,input,onFiles,accept){
  if(accept) input.accept=accept;
  zone.addEventListener('click',()=>input.click());
  input.addEventListener('change',()=>{if(input.files.length)onFiles([...input.files]);input.value='';});
  ['dragenter','dragover'].forEach(e=>zone.addEventListener(e,ev=>{ev.preventDefault();zone.classList.add('over');}));
  ['dragleave','drop'].forEach(e=>zone.addEventListener(e,ev=>{ev.preventDefault();zone.classList.remove('over');}));
  zone.addEventListener('drop',ev=>{
    const files=[...(ev.dataTransfer?.files||[])];
    if(files.length)onFiles(files);
  });
}
function dropHTML(title,sub,accept){
  return `<div class="drop" id="drop"><div class="big">📁</div><div class="t">${title}</div><div class="s">${sub}</div></div>
          <input type="file" id="file" multiple ${accept?`accept="${accept}"`:''}>`;
}

/* ---------- 布局 ---------- */
function shell(){
  return `<header class="topbar"><div class="wrap">
    <a class="brand" href="#/" onclick="return LT.go('/')"><span class="logo">🛠</span>挖藕<small>本地工具站</small></a>
    <a class="official-link" id="topOfficialLink" href="https://waoutools.com/" target="_blank" rel="noopener noreferrer" title="访问官网 waoutools.com" aria-label="访问官网 waoutools.com"><span class="official-ic" aria-hidden="true">🌐</span><span class="official-txt">官网</span><span class="official-arrow" aria-hidden="true">↗</span></a>
    <span class="spacer"></span>
    <span class="badge"><span class="dot"></span>零上传 · 离线可用</span>
    <div class="lang-picker" id="langPicker" data-no-i18n>
      <select class="lang-native" id="langSelect" tabindex="-1" aria-hidden="true">
        <option value="en">English</option><option value="zh">中文</option><option value="ru">Русский</option>
      </select>
      <button type="button" class="lang-btn" id="langBtn" aria-haspopup="listbox" aria-expanded="false" aria-controls="langMenu" aria-label="Language">
        <svg class="lang-globe" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6.2" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M1.8 8h12.4" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/><ellipse cx="8" cy="8" rx="2.7" ry="6.2" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>
        <span class="lang-current" id="langCurrent">English</span>
        <svg class="lang-chev" viewBox="0 0 12 12" aria-hidden="true"><path d="M2 4l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>
      </button>
      <div class="lang-menu" id="langMenu" role="listbox" aria-label="Language" aria-hidden="true"></div>
    </div>
    <button class="icon-btn" id="feedbackBtn" title="反馈" aria-label="反馈">💬</button>
    <button class="icon-btn" id="themeBtn" title="切换主题" aria-label="切换主题">🌙</button>
  </div></header>
  <main id="main"></main>
  <footer class="foot"><div class="wrap">
    <span>挖藕 本地工具站</span>
    <button type="button" class="foot-link" id="footFeedback">反馈与客服</button>
    <span class="foot-qq">客服 QQ：3493396469</span>
    <span class="foot-qq foot-mail">客服邮箱：waoutools@163.com</span>
  </div></footer>
  <div class="toast" id="toast"></div>`;
}

/* ---------- 反馈与客服弹窗（客服 QQ：3493396469 / 邮箱：waoutools@163.com） ---------- */
function closeFeedback(){ const old=$('#lt-feedback'); if(old) old.remove(); }
function copyPlain(text){
  const fallback=()=>{
    try{
      const ta=document.createElement('textarea');
      ta.value=text; ta.setAttribute('readonly',''); ta.style.cssText='position:fixed;left:-9999px;top:0;opacity:0';
      document.body.appendChild(ta); ta.select(); const ok=document.execCommand('copy'); ta.remove(); return ok;
    }catch(e){ return false; }
  };
  try{
    if(navigator.clipboard && navigator.clipboard.writeText){
      return navigator.clipboard.writeText(text).then(()=>true,()=>fallback());
    }
  }catch(e){}
  return Promise.resolve(fallback());
}
function openFeedback(){
  closeFeedback();
  const prev=document.activeElement;
  const wrap=document.createElement('div');
  wrap.id='lt-feedback'; wrap.className='fb-modal';
  wrap.innerHTML=`
    <div class="fb-box" role="dialog" aria-modal="true" aria-labelledby="fbTitle" tabindex="-1">
      <button type="button" class="icon-btn fb-close" id="fbClose" title="关闭" aria-label="关闭">✕</button>
      <div class="fb-ic" aria-hidden="true">💬</div>
      <h3 id="fbTitle">反馈与客服</h3>
      <p class="fb-desc">遇到问题或有功能建议？欢迎通过客服 QQ 或邮箱反馈。</p>
      <div class="fb-qq">
        <span class="fb-qq-label">客服 QQ</span>
        <b class="fb-qq-num" id="fbQQ">3493396469</b>
      </div>
      <div class="fb-qq fb-mail">
        <span class="fb-qq-label">客服邮箱</span>
        <b class="fb-qq-num fb-mail-addr" id="fbMail">waoutools@163.com</b>
      </div>
      <div class="fb-actions">
        <button type="button" class="btn primary" id="fbCopy">📋 复制 QQ 号</button>
        <button type="button" class="btn" id="fbCopyMail">📋 复制邮箱</button>
      </div>
      <p class="fb-tip">复制后在 QQ 中搜索该号码添加好友，或使用邮箱发送邮件。</p>
    </div>`;
  document.body.appendChild(wrap);
  const box=$('.fb-box',wrap);
  const onKey=e=>{ if(e.key==='Escape') close(); };
  function close(){
    document.removeEventListener('keydown',onKey);
    wrap.remove();
    if(prev && prev.focus){ try{ prev.focus(); }catch(e){} }
  }
  document.addEventListener('keydown',onKey);
  wrap.addEventListener('click',e=>{ if(e.target===wrap) close(); });
  $('#fbClose',wrap).onclick=close;
  $('#fbCopy',wrap).onclick=async()=>{
    const ok=await copyPlain($('#fbQQ',wrap).textContent.trim());
    toast(ok?'已复制 QQ 号':'复制失败，请手动记录');
  };
  $('#fbCopyMail',wrap).onclick=async()=>{
    const ok=await copyPlain($('#fbMail',wrap).textContent.trim());
    toast(ok?'已复制邮箱':'复制失败，请手动记录');
  };
  try{ box.focus(); }catch(e){}
}
function initFeedback(){
  $('#feedbackBtn')?.addEventListener('click',openFeedback);
  $('#footFeedback')?.addEventListener('click',openFeedback);
}
function groupName(id){return (GROUPS.find(g=>g.id===id)||{}).name||id;}
function toolCard(t){
  const soon = COMING_SOON.has(t.id);
  const search = `${t.name} ${t.desc} ${t.tags.join(' ')} ${groupName(t.group)}`.toLowerCase();
  return `<button type="button" class="card tool-card${soon?' soon':''}" data-group="${t.group}" data-search="${esc(search)}" onclick="LT.go('/tool/${t.id}')">
    <span class="card-top"><span class="ic">${t.icon}</span><span class="card-arrow" aria-hidden="true">↗</span></span>
    <span class="card-copy"><h3>${t.name}${soon?' <span class="tag-soon">即将开放</span>':''}</h3><p>${t.desc}</p></span>
    <span class="card-tags">${t.tags.slice(0,3).map(tag=>`<span>${esc(tag)}</span>`).join('')}</span>
  </button>`;
}
function featuredHTML(){
  const cards = FEATURED_IDS.map(byId).filter(Boolean).map(t=>`
    <button type="button" class="quick-card" onclick="LT.go('/tool/${t.id}')">
      <span class="quick-ic">${t.icon}</span><span><b>${t.name}</b><small>${t.tags[0]||groupName(t.group)}</small></span>
    </button>`).join('');
  return `<section class="featured" id="featured" aria-labelledby="featuredTitle">
    <div class="section-head"><div><h2 id="featuredTitle">常用工具</h2><p>高频需求，一键直达</p></div><span class="section-mark">QUICK ACCESS</span></div>
    <div class="quick-grid">${cards}</div>
  </section>`;
}
function renderHome(){
  const groupTabs = [{id:'all',icon:'✨',name:'全部',count:TOOLS.length},...GROUPS.map(g=>({...g,count:TOOLS.filter(t=>t.group===g.id).length}))];
  const groups = GROUPS.map(g=>{
    const list = TOOLS.filter(t=>t.group===g.id);
    return `<section class="group" data-group-section="${g.id}">
      <div class="group-head">
        <div class="group-title"><span class="group-icon">${g.icon}</span><div><h2>${g.name}<span class="count">${list.length}</span></h2><p>${g.desc}</p></div></div>
      </div>
      <div class="grid">${list.map(toolCard).join('')}</div>
    </section>`;
  }).join('');
  $('#main').innerHTML = `<div class="wrap home">
    <section class="hero">
      <h1>文件不出浏览器，图片 / PDF / 开发工具即开即用、无水印、免注册</h1>
      <div class="hero-actions"><a class="btn primary hero-cta" id="heroOfficialLink" href="https://waoutools.com/" target="_blank" rel="noopener noreferrer" title="访问官网 waoutools.com"><span class="cta-ic" aria-hidden="true">🌐</span><span>访问官网 waoutools.com</span><span class="cta-arrow" aria-hidden="true">↗</span></a></div>
      <div class="search-box">
        <span class="search-ic" aria-hidden="true">⌕</span>
        <input id="toolSearch" type="search" placeholder="搜索工具，如压缩、PDF、JSON…" aria-label="搜索工具" autocomplete="off">
        <button class="search-clear" id="searchClear" type="button" aria-label="清空搜索" hidden>✕</button>
        <kbd>/</kbd>
      </div>
      <div class="filter-tabs" role="tablist" aria-label="工具分组">
        ${groupTabs.map(g=>`<button type="button" role="tab" class="filter-tab${homeState.group===g.id?' active':''}" data-filter="${g.id}" aria-selected="${homeState.group===g.id}"><span>${g.icon}</span>${g.name}<b>${g.count}</b></button>`).join('')}
      </div>
    </section>
    ${featuredHTML()}
    <section class="catalog" aria-labelledby="catalogTitle">
      <div class="section-head"><div><h2 id="catalogTitle">全部工具</h2><p id="searchSummary">共 ${TOOLS.length} 个工具</p></div><span class="section-mark">ALL TOOLS</span></div>
      <div class="empty-state" id="noResults" hidden><div class="empty-ic">🔎</div><h3>没有找到匹配的工具</h3><p>换个关键词，或查看全部工具。</p><button class="btn" id="resetSearch" type="button">清空搜索与筛选</button></div>
      <div id="toolGroups">${groups}</div>
    </section>
  </div>`;
  const search=$('#toolSearch'), clear=$('#searchClear'), summary=$('#searchSummary'), title=$('#catalogTitle');
  const featured=$('#featured'), noResults=$('#noResults');
  search.value=homeState.q;
  const tr = s => window.LT_I18N ? window.LT_I18N.t(s) : s;
  function applyFilter(){
    const q=homeState.q.trim().toLowerCase();
    let visible=0;
    $$('.tool-card').forEach(card=>{
      const hay=`${card.dataset.search} ${card.textContent} ${tr(groupName(card.dataset.group))}`.toLowerCase();
      const ok=(!q||hay.includes(q))&&(homeState.group==='all'||card.dataset.group===homeState.group);
      card.hidden=!ok; if(ok)visible++;
    });
    $$('[data-group-section]').forEach(section=>{
      const has=[...section.querySelectorAll('.tool-card')].some(card=>!card.hidden);
      section.hidden=!has;
    });
    $$('.filter-tab').forEach(tab=>{
      const active=tab.dataset.filter===homeState.group;
      tab.classList.toggle('active',active); tab.setAttribute('aria-selected',String(active));
    });
    featured.hidden=!!q||homeState.group!=='all';
    noResults.hidden=visible>0;
    clear.hidden=!homeState.q;
    title.textContent=tr(q?'搜索结果':homeState.group==='all'?'全部工具':groupName(homeState.group));
    summary.textContent=q?`${tr('找到 ')}${visible}${tr(' 个匹配工具')}`:`${tr('显示 ')}${visible} / ${TOOLS.length}${tr(' 个工具')}`;
  }
  window.LT_I18N?.setOnChange(applyFilter);
  search.oninput=e=>{homeState.q=e.target.value;applyFilter();};
  search.onkeydown=e=>{if(e.key==='Escape'){homeState.q='';search.value='';applyFilter();search.blur();}};
  clear.onclick=()=>{homeState.q='';search.value='';applyFilter();search.focus();};
  $('#resetSearch').onclick=()=>{homeState.q='';homeState.group='all';search.value='';location.hash='/';applyFilter();};
  $$('.filter-tab').forEach(tab=>tab.onclick=()=>{
    const id=tab.dataset.filter; if(id===homeState.group)return;
    homeState.group=id; go(id==='all'?'/':'/group/'+id);
  });
  applyFilter();
}
function relatedHTML(t){
  const list=TOOLS.filter(x=>x.group===t.group&&x.id!==t.id).slice(0,6);
  if(!list.length)return '';
  return `<section class="related" aria-labelledby="relatedTitle">
    <div class="section-head"><div><h2 id="relatedTitle">同组工具</h2><p>继续处理相关文档，无需返回首页</p></div><button class="btn sm" type="button" onclick="return LT.go('/')">查看全部</button></div>
    <div class="related-grid">${list.map(x=>`<button type="button" class="related-card" onclick="LT.go('/tool/${x.id}')"><span>${x.icon}</span><b>${x.name}</b><small>${x.desc}</small></button>`).join('')}</div>
  </section>`;
}
function renderTool(id,presetTo){
  const t = byId(id);
  window.LT_I18N?.setOnChange(null);
  if(!t){renderHome();return;}
  if(COMING_SOON.has(id)){
    $('#main').innerHTML = `<div class="tool">
      <div class="crumb"><a href="#/" onclick="return LT.go('/')">首页</a> / ${t.name}</div>
      <div class="tool-head"><span class="ic">${t.icon}</span><h1>${t.name}</h1></div>
      <p class="sub">${t.desc}</p>
      <div class="soon-page">
        <div class="soon-ic">🚧</div>
        <h2>该工具即将开放</h2>
        <p>「${t.name}」功能正在准备中，目前暂未开放。<br>其他图片与程序员工具均可正常使用。</p>
        <button class="btn primary" onclick="return LT.go('/')">← 返回工具箱</button>
      </div>
    </div>`;
    return;
  }
  $('#main').innerHTML = `<div class="tool">
    <div class="crumb"><a href="#/" onclick="return LT.go('/')">首页</a> / ${t.name}</div>
    <div class="tool-head"><span class="ic">${t.icon}</span><h1>${t.name}</h1></div>
    <p class="sub">${t.desc}</p>
    <div id="toolBody"></div>
    ${relatedHTML(t)}
  </div>`;
  const fn = TOOL_RENDERERS[id];
  if(fn) fn($('#toolBody'),presetTo||null);
}

/* ---------- 路由 ---------- */
function parseHash(){
  const h = location.hash.replace(/^#/,'') || '/';
  return h;
}
/* 解析 /tool/<id>[?to=docx]；已合并的旧工具 id 映射到新工具并带上预设目标 */
function resolveToolPath(raw){
  const qi=raw.indexOf('?');
  let id=qi>=0?raw.slice(0,qi):raw;
  let to=null;
  const al=TOOL_ALIASES[id];
  if(al){ id=al[0]; to=al[1]; }
  else if(qi>=0){ try{ to=new URLSearchParams(raw.slice(qi+1)).get('to'); }catch(e){} }
  return {id,to:to||null};
}
function route(){
  stopActiveMedia(); clearPreviewURLs(); closeCompare(); closeFeedback();
  const p = parseHash();
  if(p.startsWith('/tool/')){
    const raw=p.slice(6), r=resolveToolPath(raw);
    if(r.id!==raw) history.replaceState(null,'','#/tool/'+r.id+(r.to?'?to='+r.to:''));
    renderTool(r.id,r.to);
  }else if(p.startsWith('/group/')){
    const id=p.slice(7);
    homeState.q='';
    homeState.group=GROUPS.some(g=>g.id===id)?id:'all';
    renderHome();
  }else{
    homeState.q=''; homeState.group='all';
    renderHome();
  }
  window.scrollTo(0,0);
}
function go(path){location.hash=path;return false;}

/* 按需加载本地大依赖：首屏只加载核心库，用到 Office 互转时才注入对应 vendor 脚本 */
const vendorPromises={};
function loadVendor(src,check){
  if(check()) return Promise.resolve();
  if(!vendorPromises[src]){
    vendorPromises[src]=new Promise((res,rej)=>{
      const s=document.createElement('script');
      s.src=src;
      s.onload=()=>check()?res():rej(new Error('依赖初始化失败：'+src));
      s.onerror=()=>{delete vendorPromises[src];rej(new Error('依赖加载失败：'+src));};
      document.head.appendChild(s);
    });
  }
  return vendorPromises[src];
}

/* ---------- 工具渲染器（在 tools.js 中填充） ---------- */
const TOOL_RENDERERS = {};
/* 合并工具的旧内核：只供工作台按模式挂载，不作为独立卡片 */
const TOOL_PARTS = {};

/* 暴露给 tools.js 注册 */
window.LT = {
  TOOLS, GROUPS, byId, $, $$, esc, fmtSize, toast,
  readFileAsArrayBuffer, readFileAsDataURL, loadImage, loadImageFile, download, zipDownload, batchResult, canvasToBlob, outName, fileStamp,
  bindDrop, dropHTML, go, openCompare, closeCompare, clearPreviewURLs, makeThumbURL, loadVendor, onLeave, openFeedback,
  register(id, fn){ TOOL_RENDERERS[id]=fn; },
  registerPart(id, fn){ TOOL_PARTS[id]=fn; },
  mountPart(id, root, preset){ const fn=TOOL_PARTS[id]; if(fn) fn(root,preset||null); },
  boot(){
    document.body.innerHTML = shell();
    initTheme();
    $('#themeBtn')?.addEventListener('click',toggleTheme);
    initLangPicker();
    initFeedback();
    document.addEventListener('visibilitychange',()=>{ if(document.hidden) pausePlayback(); });
    route();
    window.LT_I18N?.refresh();
    setTimeout(()=>window.LT_I18N?.refresh(),80);
    window.addEventListener('hashchange', route);
    document.addEventListener('keydown',e=>{
      const typing=/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName||'')||document.activeElement?.isContentEditable;
      if(e.key==='/'&&!typing&&$('#toolSearch')){e.preventDefault();$('#toolSearch').focus();}
    });
    /* 兜底：任何工具异步异常都不应让界面静默卡在「处理中」 */
    window.addEventListener('unhandledrejection', e=>{
      const msg=(e.reason && e.reason.message) || String(e.reason || '未知错误');
      toast('处理失败：'+msg);
      $$('.empty').forEach(el=>{ if(el.textContent.includes('处理中')) el.textContent='⚠️ 处理失败：'+msg; });
    });
    window.LT_READY = true;
  }
};

})();
