/* LocalTools · 无损元数据检测与清除（图片容器字节级解析 + PDF Info/XMP）
 * 图片像素数据原样拷贝，不重新编码。
 */
(function(){
'use strict';
const L=window.LT;
const {$,$$,esc,fmtSize,toast,download,zipDownload,bindDrop,dropHTML,readFileAsArrayBuffer,makeThumbURL}=L;
const TD=new TextDecoder('utf-8',{fatal:false});

const u16be=(b,o)=>(b[o]<<8)|b[o+1];
const u32be=(b,o)=>((b[o]<<24)>>>0)+(b[o+1]<<16)+(b[o+2]<<8)+b[o+3];
const u16le=(b,o)=>b[o]+(b[o+1]<<8);
const u32le=(b,o)=>b[o]+(b[o+1]<<8)+(b[o+2]<<16)+(b[o+3]*16777216);
const ascii=(b,s,e)=>{let r='';for(let i=s;i<e&&i<b.length;i++)r+=String.fromCharCode(b[i]);return r;};
const shortVal=(s,max=200)=>{const t=String(s).replace(/[\r\n\t]+/g,' ').replace(/\s+/g,' ').trim();return t.length>max?t.slice(0,max)+'…':t;};
const rawPreview=(b,max=120)=>shortVal(ascii(b,0,Math.min(b.length,max)).replace(/[^\x20-\x7e]/g,' '));

/* 分类：ai = AI 溯源与生成参数；privacy = 相机/GPS/作者等隐私；other = 其他；keep = 有意保留 */
const AI_STRONG=/c2pa|jumb|content.?credentials|ai.?label|synthetic|digitalSourceType|trainedAlgorithmicMedia|prompt|workflow|negative.?prompt|\bseed\b|sampler|cfg.?scale|comfyui|stable.?diffusion|midjourney|dall.?e|firefly|chatgpt|gemini|imagen|invokeai|novelai|dreamstudio|a1111|sd-metadata|invokeai_metadata|generated.?with|generated.?by|ai.?generated|make.?ai/i;
const PRIVACY_RE=/^exif:|^gps|^iptc:|gps|latitude|longitude|location|make$|model$|camera|lens|serial|artist|author|creator|copyright|date|time|software|owner|comment|description|title|keyword|caption|by-line|city|country|makerNote|userComment|exif:|photoshop/i;
function guessCat(key,val,source){
  if(source==='c2pa')return 'ai';
  if(AI_STRONG.test(key)||(source!=='exif'&&AI_STRONG.test(val)))return 'ai';
  if(source==='exif'&&/^(EXIF:Make|EXIF:Model|EXIF:LensModel|EXIF:Software|EXIF:DateTime|EXIF:ImageDescription)$/.test(key))return 'privacy';
  if(PRIVACY_RE.test(key))return 'privacy';
  if(AI_STRONG.test(val))return 'ai';
  return 'other';
}
function item(cat,key,value,block,bytes,full){
  const raw=value==null?'':String(value);
  const o={cat,key:String(key),value:shortVal(raw),block:String(block),bytes:bytes||0};
  if(full!==undefined)o.full=String(full);
  else if(raw.length>200)o.full=raw;
  return o;
}
/* 从二进制段中提取可读 ASCII 串（用于读取 C2PA / JUMBF 清单中的标记与工具名） */
function asciiRuns(bytes,min=5,maxRun=120,limit=100){
  const out=[];let cur='';
  for(let i=0;i<bytes.length&&out.length<limit;i++){
    const c=bytes[i];
    if(c>=0x20&&c<=0x7e){if(cur.length<maxRun)cur+=String.fromCharCode(c);}
    else{if(cur.length>=min)out.push(cur);cur='';}
  }
  if(cur.length>=min&&out.length<limit)out.push(cur);
  return out;
}
function keepItem(key,value,block){return {cat:'keep',key,value,block,bytes:0};}
function decodeZlib(bytes){
  if(typeof DecompressionStream==='undefined')return Promise.resolve(null);
  try{
    const ds=new DecompressionStream('deflate');
    const stream=new Blob([bytes]).stream().pipeThrough(ds);
    return new Response(stream).arrayBuffer().then(ab=>TD.decode(ab)).catch(()=>null);
  }catch(e){return Promise.resolve(null);}
}

/* ---------- EXIF (TIFF) 解析 ---------- */
const EXIF_IFD0={0x010E:'ImageDescription',0x010F:'Make',0x0110:'Model',0x0112:'Orientation',0x0131:'Software',0x0132:'DateTime',0x013B:'Artist',0x8298:'Copyright',0x8769:'ExifIFD',0x8825:'GPSIFD',0x927C:'MakerNote',0x9286:'UserComment',0x9C9B:'XPTitle',0x9C9C:'XPComment',0x9C9D:'XPAuthor',0x9C9E:'XPKeywords',0x9C9F:'XPSubject'};
const EXIF_SUB={0x829A:'ExposureTime',0x829D:'FNumber',0x8827:'ISOSpeedRatings',0x9003:'DateTimeOriginal',0x9004:'DateTimeDigitized',0x920A:'FocalLength',0x927C:'MakerNote',0x9286:'UserComment',0xA430:'CameraOwnerName',0xA431:'BodySerialNumber',0xA432:'LensSpecification',0xA433:'LensMake',0xA434:'LensModel',0xA435:'LensSerialNumber',0xEA1C:'Padding'};
const GPS_TAGS={0x0000:'GPSVersionID',0x0001:'GPSLatitudeRef',0x0002:'GPSLatitude',0x0003:'GPSLongitudeRef',0x0004:'GPSLongitude',0x0005:'GPSAltitude',0x0007:'GPSTimeStamp',0x001D:'GPSDateStamp'};
const TYPE_SIZE={1:1,2:1,3:2,4:4,5:8,6:1,7:1,9:4,10:8};
function fmtRat(v,le){
  const n=le?u32le(v,0):u32be(v,0),d=le?u32le(v,4):u32be(v,4);
  return d?n/d:0;
}
function fmtRationals(data,le,cnt){
  const vals=[];for(let i=0;i<Math.min(cnt,4);i++)if(i*8+8<=data.length)vals.push(fmtRat(data.subarray(i*8),le));
  if(cnt===3&&vals.length===3)return vals[0].toFixed(4)+'° '+vals[1].toFixed(2)+"' "+vals[2].toFixed(2)+'"';
  return vals.map(v=>Number.isInteger(v)?v:v.toFixed(3)).join(', ');
}
function parseEXIF(t,block='EXIF'){
  const out=[];
  if(t.length<8)return out;
  const le=t[0]===0x49&&t[1]===0x49;
  if((le?u16le(t,2):u16be(t,2))!==42)return out;
  const ifd0=le?u32le(t,4):u32be(t,4);
  function readIFD(off,map,depth){
    if(depth>3||off+2>t.length)return;
    const n=le?u16le(t,off):u16be(t,off);
    if(n>500)return;
    for(let i=0;i<n;i++){
      const e=off+2+i*12;if(e+12>t.length)break;
      const tag=le?u16le(t,e):u16be(t,e),type=le?u16le(t,e+2):u16be(t,e+2),cnt=le?u32le(t,e+4):u32be(t,e+4);
      const sz=(TYPE_SIZE[type]||1)*cnt;
      if(sz>100000000)continue;
      const vo=le?u32le(t,e+8):u32be(t,e+8);
      if(sz>4&&vo+sz>t.length)continue;
      const data=sz<=4?t.subarray(e+8,e+8+sz):t.subarray(vo,vo+sz);
      const key=map[tag]||('0x'+tag.toString(16));
      let val='';
      if(key==='ExifIFD'){readIFD(vo,EXIF_SUB,depth+1);continue;}
      if(key==='GPSIFD'){readIFD(vo,GPS_TAGS,depth+1);continue;}
      if(key.startsWith('XP')&&type===1){
        try{val=new TextDecoder('utf-16le').decode(data).replace(/\0+$/,'').trim();}catch(e){val='<'+sz+' bytes>';}
      }else if(type===2){
        val=TD.decode(data).replace(/\0+$/,'').trim();
      }else if(key==='UserComment'&&type===7&&data.length>8){
        const enc=ascii(data,0,8).replace(/\0/g,'').trim();
        val=enc==='UNICODE'?new TextDecoder('utf-16le').decode(data.subarray(8)).replace(/\0+$/,''):TD.decode(data.subarray(8)).replace(/\0+$/,'');
      }else if(type===3||type===4||type===9){
        val=String(type===3?(le?u16le(data,0):u16be(data,0)):(le?u32le(data,0):u32be(data,0)));
        if(cnt>1)val+=' … ('+cnt+')';
      }else if(type===5||type===10){val=fmtRationals(data,le,cnt);}
      else val='<'+sz+' bytes>';
      out.push(item(key==='MakerNote'||key==='Padding'?'privacy':guessCat(key,val,'exif'),'EXIF:'+key,val,block,sz));
    }
  }
  readIFD(ifd0,EXIF_IFD0,0);
  return out;
}

/* ---------- XMP / IPTC 解析 ---------- */
const XMP_SKIP=/^(xmlns|rdf:rdf|rdf:description|rdf:seq|rdf:li|rdf:bag|rdf:parseType|rdf:about|rdf:nodeid|x:xapmeta|x:xap):?/i;
function parseXMP(text,block){
  const out=[];const s=String(text||'').replace(/\0+$/,'');
  const found=new Map();
  const tagRe=/<([A-Za-z_][\w.-]*:[A-Za-z_][\w.-]*)([^>]*)>([^<]{0,2000})?/g;
  let m;
  while((m=tagRe.exec(s))&&found.size<70){
    const name=m[1],attrs=m[2]||'',inner=(m[3]||'').trim();
    if(!XMP_SKIP.test(name)&&inner&&!found.has(name))found.set(name,inner);
    const attrRe=/([A-Za-z_][\w.-]*:[A-Za-z_][\w.-]*)\s*=\s*["']([^"']{1,1500})["']/g;
    let a;while((a=attrRe.exec(attrs))){if(!XMP_SKIP.test(a[1])&&!found.has(a[1]))found.set(a[1],a[2]);}
  }
  for(const [k,v] of found){
    const cat=guessCat(k,v,'xmp');
    out.push(item(cat,'XMP:'+k,v,block,0));
  }
  if(!out.length&&s.trim()){
    out.push(item(guessCat('XMP',s,'xmp'),'XMP:raw',s,block,s.length));
  }
  return out;
}
const IPTC_MAP={5:'ObjectName',25:'Keywords',55:'DateCreated',80:'By-line',90:'City',95:'Province/State',100:'City',101:'Sub-location',110:'Credit',115:'Author',116:'Copyright',120:'Caption',122:'Writer/Editor'};
function parseIPTC(data,block){
  const out=[];
  let o=0,count=0;
  while(o+5<=data.length&&count++<200){
    if(data[o]!==0x1C||data[o+1]!==0x02){o++;continue;}
    const ds=data[o+2],len=u16be(data,o+3);
    if(o+5+len>data.length){o++;continue;}
    const val=TD.decode(data.subarray(o+5,o+5+len)).replace(/\0+$/,'').trim();
    const key='IPTC:2:'+ds+(IPTC_MAP[ds]?' '+IPTC_MAP[ds]:'');
    out.push(item(guessCat(key,val,'iptc'),key,val,block,len));
    o+=5+len;
  }
  return out;
}
function parsePhotoshopIRB(seg,block){
  const out=[];
  if(ascii(seg,0,14)!=='Photoshop 3.0\0')return out;
  let o=14;
  while(o+12<=seg.length){
    if(ascii(seg,o,o+4)!=='8BIM')break;
    const id=u16be(seg,o+4);
    const nameLen=seg[o+6];
    let p=o+7+nameLen;if((nameLen+1)&1)p++;
    if(p+4>seg.length)break;
    const sz=u32be(seg,p);p+=4;
    if(p+sz>seg.length)break;
    const data=seg.subarray(p,p+sz);
    if(id===1028||id===0x0404){
      const found=parseIPTC(data,block);
      if(found.length)out.push(...found);
      else out.push(item('other','Photoshop:IRB #'+id,'<'+sz+' bytes>',block,sz));
    }else if(id===0x0422||id===0x0424){
      out.push(...parseXMP(TD.decode(data),block));
    }else{
      out.push(item('other','Photoshop:IRB #'+id,'<'+sz+' bytes>',block,sz));
    }
    p+=sz;if(sz&1)p++;
    o=p;
  }
  return out;
}

/* ---------- JPEG 无损剥离 ---------- */
const JPEG_KEEP_APP2_ICC='ICC_PROFILE\0';
function parseJPEG(b){
  if(b[0]!==0xFF||b[1]!==0xD8)throw new Error('不是有效的 JPEG 文件');
  const parts=[b.subarray(0,2)],items=[],kept=[];
  let o=2;
  while(o<b.length){
    if(b[o]!==0xFF){let n=o;while(n<b.length&&b[n]!==0xFF)n++;parts.push(b.subarray(o,n));o=n;continue;}
    const ms=o;while(o<b.length&&b[o]===0xFF)o++;
    if(o>=b.length){parts.push(b.subarray(ms));break;}
    const m=b[o++],head=b.subarray(ms,o);
    if(m===0xD9){parts.push(head);break;}
    if(m===0xDA){parts.push(head);parts.push(b.subarray(o));o=b.length;break;}
    if(m===0x01||(m>=0xD0&&m<=0xD7)){parts.push(head);continue;}
    if(o+2>b.length){parts.push(head);parts.push(b.subarray(o));break;}
    const len=u16be(b,o);
    if(len<2||o+len>b.length)throw new Error('JPEG 段长度异常，文件可能损坏');
    const seg=b.subarray(o+2,o+len);
    let keep=false;
    if(m===0xE0||m===0xEE){keep=true;kept.push(keepItem('JPEG APP'+(m-0xE0),'JFIF / Adobe header','APP'+(m-0xE0)));}
    else if(m===0xE1){
      if(ascii(seg,0,6)==='Exif\0\0')items.push(...parseEXIF(seg.subarray(6),'JPEG APP1'));
      else if(/^http:\/\/ns\.adobe\.com\/xap\/1\.0\//.test(ascii(seg,0,32)))items.push(...parseXMP(TD.decode(seg.subarray(29)),'JPEG APP1'));
      else items.push(item(guessCat('XMP',rawPreview(seg),'xmp'),'JPEG APP1',shortVal(rawPreview(seg)),'APP1',seg.length));
    }else if(m===0xE2){
      if(ascii(seg,0,12)===JPEG_KEEP_APP2_ICC){keep=true;kept.push(keepItem('ICC Profile','Color profile (kept)','APP2'));}
      else items.push(item('other','JPEG APP2',shortVal(rawPreview(seg)),'APP2',seg.length));
    }else if(m===0xEB){
      const isC2PA=ascii(seg,0,2)==='JP'&&/jumb|c2pa/i.test(ascii(seg,0,Math.min(seg.length,80)));
      const it=item(isC2PA?'ai':'other',isC2PA?'C2PA / JUMBF':'JPEG APP11',isC2PA?'Content Credentials manifest':'<'+seg.length+' bytes>','APP11',seg.length);
      if(isC2PA)it.snips=asciiRuns(seg,5);
      items.push(it);
    }else if(m===0xED){
      const found=parsePhotoshopIRB(seg,'JPEG APP13');
      if(found.length)items.push(...found);
      else items.push(item('other','JPEG APP13',shortVal(rawPreview(seg)),'APP13',seg.length));
    }else if(m===0xFE){
      const txt=TD.decode(seg);
      items.push(item(guessCat('JPEG COM',txt,'other'),'JPEG COM',txt,'COM',seg.length));
    }else if(m>=0xE3&&m<=0xEF){
      items.push(item('other','JPEG APP'+(m-0xE0),'<'+seg.length+' bytes>','APP'+(m-0xE0),seg.length));
    }else keep=true;
    if(keep){parts.push(head);parts.push(b.subarray(o,o+len));}
    o+=len;
  }
  return {parts,items,kept};
}

/* ---------- PNG 无损剥离 ---------- */
const PNG_KEEP=new Set(['IHDR','PLTE','tRNS','IDAT','IEND','gAMA','cHRM','sRGB','iCCP','pHYs','sBIT','bKGD','sPLT','acTL','fcTL','fdAT','cICP','mDCv','cLLi','sTER']);
async function parsePNG(b){
  const sig='\x89PNG\r\n\x1a\n';
  if(ascii(b,0,8)!==sig)throw new Error('不是有效的 PNG 文件');
  const parts=[b.subarray(0,8)],items=[],kept=[];
  let o=8;
  while(o+12<=b.length){
    const len=u32be(b,o),type=ascii(b,o+4,o+8),end=o+12+len;
    if(end>b.length)throw new Error('PNG 数据块长度异常，文件可能损坏');
    const data=b.subarray(o+8,o+8+len),chunk=b.subarray(o,end);
    const isCritical=type[0]===type[0].toUpperCase();
    const keep=PNG_KEEP.has(type)||isCritical;
    if(keep){
      parts.push(chunk);
      if(type==='iCCP')kept.push(keepItem('ICC Profile','Color profile (kept)','iCCP'));
    }else{
      if(type==='tEXt'){
        const z=data.indexOf(0);const k=z>=0?TD.decode(data.subarray(0,z)):'tEXt';const v=z>=0?TD.decode(data.subarray(z+1)):'';
        items.push(item(guessCat(k,v,'png'),'PNG tEXt:'+k,v,'tEXt',len));
      }else if(type==='iTXt'){
        const z=data.indexOf(0);
        if(z>=0){
          const k=TD.decode(data.subarray(0,z)),comp=data[z+1];
          let textPos=z+3;
          while(textPos<data.length&&data[textPos]!==0)textPos++;
          textPos++;
          while(textPos<data.length&&data[textPos]!==0)textPos++;
          textPos++;
          let txt=comp===1?await decodeZlib(data.subarray(textPos)):TD.decode(data.subarray(textPos));
          if(txt===null)items.push(item('other','PNG iTXt:'+k,'<'+len+' bytes, compressed>','iTXt',len));
          else if(k==='XML:com.adobe.xmp')items.push(...parseXMP(txt,'PNG iTXt'));
          else items.push(item(guessCat(k,txt,'png'),'PNG iTXt:'+k,txt,'iTXt',len));
        }else items.push(item('other','PNG iTXt','<'+len+' bytes>','iTXt',len));
      }else if(type==='zTXt'){
        const z=data.indexOf(0);
        if(z>=0){
          const k=TD.decode(data.subarray(0,z));
          const txt=await decodeZlib(data.subarray(z+2));
          if(txt===null)items.push(item('other','PNG zTXt:'+k,'<'+len+' bytes, compressed>','zTXt',len));
          else items.push(item(guessCat(k,txt,'png'),'PNG zTXt:'+k,txt,'zTXt',len));
        }else items.push(item('other','PNG zTXt','<'+len+' bytes>','zTXt',len));
      }else if(type==='eXIf'){
        const found=parseEXIF(data,'PNG eXIf');
        items.push(...(found.length?found:[item('privacy','PNG eXIf','<'+len+' bytes>','eXIf',len)]));
      }else if(type==='caBX'){
        const it=item('ai','C2PA / JUMBF (caBX)','Content Credentials manifest','caBX',len);
        it.snips=asciiRuns(data,5);
        items.push(it);
      }else if(type==='tIME'){
        items.push(item('privacy','PNG tIME',shortVal(rawPreview(data)),'tIME',len));
      }else{
        items.push(item('other','PNG '+type,'<'+len+' bytes>',type,len));
      }
    }
    o=end;
  }
  return {parts,items,kept};
}

/* ---------- WebP 无损剥离 ---------- */
const WEBP_KEEP=new Set(['VP8 ','VP8L','VP8X','ANIM','ANMF','ALPH','ICCP']);
function parseWebP(b){
  if(ascii(b,0,4)!=='RIFF'||ascii(b,8,12)!=='WEBP')throw new Error('不是有效的 WebP 文件');
  const parts=[b.subarray(0,12)],items=[],kept=[];
  let o=12,hadExif=false,hadXMP=false,vp8xIdx=-1;
  while(o+8<=b.length){
    const cc=ascii(b,o,o+4),len=u32le(b,o+4),total=8+len+(len&1);
    if(o+total>b.length)throw new Error('WebP 块长度异常，文件可能损坏');
    const data=b.subarray(o+8,o+8+len),chunk=b.subarray(o,o+total);
    if(WEBP_KEEP.has(cc)){
      if(cc==='VP8X')vp8xIdx=parts.length;
      if(cc==='ICCP')kept.push(keepItem('ICC Profile','Color profile (kept)','ICCP'));
      parts.push(chunk);
    }else{
      if(cc==='EXIF'){hadExif=true;const found=parseEXIF(data,'WebP EXIF');items.push(...(found.length?found:[item('privacy','WebP EXIF','<'+len+' bytes>','EXIF',len)]));}
      else if(cc==='XMP '){hadXMP=true;items.push(...parseXMP(TD.decode(data),'WebP XMP'));}
      else if(cc==='C2PA'||cc==='JUMB'){const it=item('ai','C2PA / JUMBF ('+cc+')','Content Credentials manifest',cc,len);it.snips=asciiRuns(data,5);items.push(it);}
      else items.push(item('other','WebP '+cc,'<'+len+' bytes>',cc,len));
    }
    o+=total;
  }
  if(vp8xIdx>=0&&(hadExif||hadXMP)){
    const vp8x=new Uint8Array(parts[vp8xIdx]);
    vp8x[8]&=~((hadExif?0x08:0)|(hadXMP?0x04:0));
    parts[vp8xIdx]=vp8x;
  }
  let total=0;for(let i=1;i<parts.length;i++)total+=parts[i].length;
  const header=new Uint8Array(12);header.set(asciiBytes('RIFF'),0);
  header[4]=total&255;header[5]=(total>>8)&255;header[6]=(total>>16)&255;header[7]=(total>>>24)&255;
  header.set(asciiBytes('WEBP'),8);parts[0]=header;
  return {parts,items,kept};
}
function asciiBytes(s){const a=new Uint8Array(s.length);for(let i=0;i<s.length;i++)a[i]=s.charCodeAt(i);return a;}

/* ---------- GIF 注释与 XMP 剥离 ---------- */
function parseGIF(b){
  const sig=ascii(b,0,6);
  if(sig!=='GIF87a'&&sig!=='GIF89a')throw new Error('不是有效的 GIF 文件');
  const gct=(b[10]&0x80)?3*(1<<((b[10]&7)+1)):0;
  const parts=[b.subarray(0,13+gct)],items=[];
  let o=13+gct;
  while(o<b.length){
    const c=b[o];
    if(c===0x3B){parts.push(b.subarray(o));break;}
    if(c===0x21){
      const label=b[o+1];
      let p=o+2;const blocks=[];
      while(p<b.length&&b[p]!==0){const sz=b[p];blocks.push(b.subarray(p,p+1+sz));p+=1+sz;}
      if(p<b.length)p++;
      const ext=b.subarray(o,p);
      if(label===0xFE){
        const txt=blocks.map(x=>TD.decode(x.subarray(1))).join('');
        items.push(item(guessCat('GIF Comment',txt,'other'),'GIF Comment',txt,'0xFE',ext.length));
      }else if(label===0xFF){
        const app=TD.decode(blocks[0]?.subarray(1)||new Uint8Array()).trim();
        const payload=blocks.slice(1).map(x=>TD.decode(x.subarray(1))).join('');
        const keep=/^(NETSCAPE2\.0|ANIMEXTS1\.0|ICCRGBG)/i.test(app);
        if(keep)parts.push(ext);
        else{
          if(/XMP|DataXMP/i.test(app))items.push(...parseXMP(payload,'GIF '+app));
          else items.push(item(guessCat(app,payload,'other'),'GIF App:'+app,payload||'<'+ext.length+' bytes>','0xFF',ext.length));
        }
      }else if(label===0x01){
        items.push(item('other','GIF Plain Text','<'+ext.length+' bytes>','0x01',ext.length));
      }else parts.push(ext);
      o=p;
    }else if(c===0x2C){
      let p=o+10;const packed=b[o+9];
      if(packed&0x80)p+=3*(1<<((packed&7)+1));
      p++;
      while(p<b.length&&b[p]!==0){const sz=b[p];p+=1+sz;}
      if(p<b.length)p++;
      parts.push(b.subarray(o,p));o=p;
    }else{parts.push(b.subarray(o));break;}
  }
  return {parts,items,kept:[]};
}

/* ---------- 图片统一入口 ---------- */
async function inspectImage(bytes){
  const b=new Uint8Array(bytes);
  let res;
  if(b[0]===0xFF&&b[1]===0xD8)res=parseJPEG(b);
  else if(ascii(b,0,8)==='\x89PNG\r\n\x1a\n')res=await parsePNG(b);
  else if(ascii(b,0,4)==='RIFF'&&ascii(b,8,12)==='WEBP')res=parseWebP(b);
  else if(ascii(b,0,3)==='GIF')res=parseGIF(b);
  else throw new Error('暂不支持此格式的无损清理，请使用 JPG / PNG / WebP / GIF');
  const clean=await concatParts(res.parts);
  return {items:res.items,kept:res.kept,clean,lossless:true};
}
async function concatParts(parts){
  let total=0;for(const p of parts)total+=p.length;
  const out=new Uint8Array(total);let o=0;
  for(const p of parts){out.set(p,o);o+=p.length;}
  return new Blob([out]);
}

/* ---------- PDF 元数据清理（复用 pdf-lib） ---------- */
const PDF_FIELDS=[['Title','setTitle','getTitle'],['Author','setAuthor','getAuthor'],['Subject','setSubject','getSubject'],['Keywords','setKeywords','getKeywords'],['Creator','setCreator','getCreator'],['Producer','setProducer','getProducer'],['CreationDate','setCreationDate','getCreationDate'],['ModificationDate','setModificationDate','getModificationDate']];
async function inspectPDF(bytes){
  const PDFLib=window.PDFLib;
  if(!PDFLib)throw new Error('PDF 引擎未加载');
  const pdf=await PDFLib.PDFDocument.load(bytes,{updateMetadata:false});
  const items=[],kept=[];
  for(const [label,setter,getter] of PDF_FIELDS){
    const v=pdf[getter]();
    if(v!==undefined&&v!==null&&String(v).trim()!=='')items.push(item('privacy','PDF Info:'+label,String(v),'Info',0));
  }
  if(pdf.getPageCount)kept.push(keepItem('Pages','Pages: '+pdf.getPageCount()+' (content unchanged)','Document'));
  const mdKey=PDFLib.PDFName.of('Metadata');
  function takeXMP(dict,label){
    const ref=dict.get(mdKey);
    if(!ref)return;
    try{
      const md=pdf.context.lookup(ref);
      if(md&&md.getContents){
        const raw=md.getContents(),txt=TD.decode(raw);
        items.push(...parseXMP(txt,label));
        if(/c2pa|jumb|Content Credentials/i.test(txt))items.push(item('ai','PDF:C2PA','Content Credentials manifest','XMP',raw.length));
      }
    }catch(e){}
    dict.delete(mdKey);
    try{pdf.context.delete(ref);}catch(e){}
  }
  takeXMP(pdf.catalog,'PDF XMP');
  for(let i=0;i<pdf.getPageCount();i++){
    try{takeXMP(pdf.getPage(i).node,'PDF Page '+(i+1)+' XMP');}catch(e){}
  }
  const info=pdf.getInfoDict();
  if(info)for(const k of info.keys())info.delete(k);
  const saved=await pdf.save({useObjectStreams:false});
  return {items,kept,clean:new Blob([saved],{type:'application/pdf'}),lossless:false};
}

/* ---------- SHA-256 ---------- */
async function sha256(bytes){
  try{
    if(window.crypto&&window.crypto.subtle){
      const h=await window.crypto.subtle.digest('SHA-256',bytes);
      return [...new Uint8Array(h)].map(x=>x.toString(16).padStart(2,'0')).join('');
    }
  }catch(e){}
  return null;
}

/* ---------- UI 渲染 ---------- */
const CATS=[['ai','AI 溯源与生成参数'],['privacy','相机 / GPS / 作者信息'],['other','其他元数据'],['keep','有意保留的技术字段']];
function renderItems(items,kept){
  const all=[...(items||[]),...(kept||[])];
  if(!all.length)return '<div class="hint" style="margin-top:8px">未检测到可移除的元数据</div>';
  return CATS.map(([cat,label])=>{
    const rows=all.filter(x=>x.cat===cat);
    if(!rows.length)return '';
    return `<div class="meta-cat meta-${cat}"><div class="meta-cat-h">${esc(label)} <span>${rows.length}</span></div>
      ${rows.map(r=>`<div class="meta-row"><span class="meta-k" data-no-i18n>${esc(r.key)}</span><span class="meta-v" data-no-i18n title="${esc(r.value)}">${esc(r.value)}</span><span class="meta-b" data-no-i18n>${esc(r.block)}${r.bytes?' · '+fmtSize(r.bytes):''}</span></div>`).join('')}
    </div>`;
  }).join('');
}
function makeMetadataTool(cfg){
  L.registerPart(cfg.id,root=>{
    let files=[],inspected=[],results=[],failed=[];
    root.innerHTML=`
      ${dropHTML(cfg.dropTitle,cfg.dropSub,cfg.accept)}
      <div class="filelist" id="list"></div>
      <div class="btn-row" id="acts" style="display:none;margin-top:16px">
        <button class="btn primary" id="run">${esc(cfg.runLabel)}</button>
        <button class="btn" id="clear">清空</button>
      </div>
      <div id="inspect"></div>
      <div id="result"></div>`;
    const input=$('#file',root),drop=$('#drop',root),list=$('#list',root),acts=$('#acts',root),insp=$('#inspect',root),res=$('#result',root);
    function renderList(){
      list.innerHTML=files.map((f,i)=>`<div class="fileitem"><span>${cfg.icon}</span><span class="fn">${esc(f.name)}</span><span class="sz">${fmtSize(f.size)}</span><button class="x" data-i="${i}">✕</button></div>`).join('');
      $$('.x',list).forEach(b=>b.onclick=()=>{files.splice(+b.dataset.i,1);renderList();runInspect();});
      acts.style.display=files.length?'flex':'none';
    }
    async function runInspect(){
      res.innerHTML='';results=[];failed=[];
      if(!files.length){insp.innerHTML='';return;}
      insp.innerHTML='<div class="empty">正在解析元数据… (0/'+files.length+')</div>';
      inspected=[];
      for(let i=0;i<files.length;i++){
        const f=files[i];
        insp.innerHTML=`<div class="empty">正在解析元数据… (${i+1}/${files.length}) ${esc(f.name)}</div>`;
        try{
          const buf=await f.arrayBuffer();
          const r=await cfg.processor(buf);
          inspected.push({file:f,buf,info:r});
        }catch(e){
          failed.push(`${f.name}: ${e.message||'解析失败'}`);
        }
      }
      if(!inspected.length){insp.innerHTML='<div class="note" style="color:var(--danger)">⚠️ '+failed.map(esc).join('<br>')+'</div>';return;}
      const total=inspected.reduce((a,x)=>a+x.info.items.length,0);
      insp.innerHTML=`<div class="meta-summary">${esc(cfg.inspectTitle)} · ${inspected.length} 个文件 · 发现 <b>${total}</b> 项可移除元数据${failed.length?` · ${failed.length} 个失败`:''}</div>
        ${inspected.map((x,i)=>`<div class="meta-card"><div class="meta-card-h"><b data-no-i18n>${esc(x.file.name)}</b><span>${fmtSize(x.file.size)} · ${x.info.items.length} 项可移除</span></div>${renderItems(x.info.items,x.info.kept)}</div>`).join('')}
        ${failed.length?`<div class="note" style="color:var(--danger);margin-top:10px">⚠️ ${failed.map(esc).join('<br>')}</div>`:''}`;
    }
    const onFiles=fs=>{
      const ok=fs.filter(cfg.match);
      if(!ok.length){toast(cfg.errMsg);return;}
      files=files.concat(ok);renderList();runInspect();
    };
    bindDrop(drop,input,onFiles);
    root.__addFiles=onFiles;
    $('#run',root).onclick=async()=>{
      if(!inspected.length)return;
      res.innerHTML='<div class="empty">清除中… (0/'+inspected.length+')</div>';
      results=[];const fail2=[];
      for(let i=0;i<inspected.length;i++){
        const x=inspected[i];
        res.innerHTML=`<div class="empty">清除中… (${i+1}/${inspected.length}) ${esc(x.file.name)}</div>`;
        try{
          const out=await cfg.processor(x.buf);
          const removed=out.items;
          const beforeHash=await sha256(x.buf),afterHash=await sha256(await out.clean.arrayBuffer());
          const name=cfg.outName(x.file.name);
          const thumb=cfg.image?makeThumbURL(out.clean):'';
          results.push({name,blob:out.clean,inSize:x.file.size,outSize:out.clean.size,removed,kept:out.kept,beforeHash,afterHash,thumb});
        }catch(e){fail2.push(`${x.file.name}: ${e.message||'清除失败'}`);}
      }
      const totalRemoved=results.reduce((a,r)=>a+r.removed.length,0);
      const failHTML=fail2.length?`<div class="note" style="margin-bottom:12px;color:var(--danger)">⚠️ ${fail2.length} 个处理失败：<br>${fail2.map(esc).join('<br>')}</div>`:'';
      res.innerHTML=`<div class="result">${failHTML}
        ${results.length?`<div class="note privacy" style="margin-bottom:12px">✅ 已移除 <b>${totalRemoved}</b> 项元数据 · ${cfg.lossless?'像素数据未重新编码，画质零损失':'页面内容保持不变'}</div>
        <div class="meta-disclaimer">⚠️ SynthID 等嵌入在像素中的隐形水印不属于元数据，无法通过本工具移除；移除元数据也不保证社交平台一定不显示 AI 标签。</div>
        ${results.map((r,i)=>`<div class="meta-card"><div class="meta-card-h"><b data-no-i18n>${r.thumb?`<img class="thumb" src="${r.thumb}" alt="预览">`:''}${esc(r.name)}</b><span>${fmtSize(r.inSize)} → ${fmtSize(r.outSize)} · 复检 ${r.removed.length} 项残留</span>
            <button class="btn sm" data-d="${i}">下载</button></div>
          <details class="meta-details" open><summary>已移除的内容 (${r.removed.length} 项) 与哈希校验</summary>
            ${renderItems(r.removed,r.kept)}
            <div class="meta-hash" data-no-i18n>SHA-256 原文件：${r.beforeHash||'不可用'}<br>SHA-256 清理后：${r.afterHash||'不可用'}</div>
          </details></div>`).join('')}
        ${results.length>1?`<div class="btn-row" style="margin-top:12px"><button class="btn primary" id="zipall">📦 打包下载 (ZIP)</button></div>`:''}`:''}
      </div>`;
      $$('[data-d]',res).forEach(b=>b.onclick=()=>download(results[+b.dataset.d].blob,results[+b.dataset.d].name));
      const z=$('#zipall',res);if(z)z.onclick=()=>zipDownload(results,cfg.zipName);
    };
    $('#clear',root).onclick=()=>{files=[];inspected=[];results=[];failed=[];renderList();insp.innerHTML='';res.innerHTML='';};
  });
}

makeMetadataTool({
  id:'img-ai-metadata',icon:'🧹',image:true,lossless:true,
  accept:'image/jpeg,image/png,image/webp,image/gif,.jpg,.jpeg,.png,.webp,.gif',
  match:f=>/^image\/(jpeg|png|webp|gif)$/i.test(f.type)||/\.(jpe?g|png|webp|gif)$/i.test(f.name),
  dropTitle:'拖入图片，或点击选择',
  dropSub:'检测 C2PA / AI 标签 / 提示词 / EXIF / GPS，无损剥离且不重新编码',
  runLabel:'无损清除全部元数据',
  inspectTitle:'检测结果（仅列出内容，不改动原图）',
  errMsg:'请选择 JPG / PNG / WebP / GIF 图片',
  outName:n=>n.replace(/\.[^.]+$/,'')+'-clean.'+(/\.png$/i.test(n)?'png':/\.webp$/i.test(n)?'webp':/\.gif$/i.test(n)?'gif':'jpg'),
  zipName:'localtools-metadata-clean.zip',
  processor:inspectImage
});
makeMetadataTool({
  id:'pdf-metadata',icon:'🧹',image:false,lossless:false,
  accept:'application/pdf,.pdf',
  match:f=>/^application\/pdf$/i.test(f.type)||/\.pdf$/i.test(f.name),
  dropTitle:'拖入 PDF，或点击选择',
  dropSub:'查看并清除作者、标题、日期、XMP 与 C2PA 凭证，页面内容不变',
  runLabel:'清除全部 PDF 元数据',
  inspectTitle:'检测结果（仅列出内容，不改动原文件）',
  errMsg:'请选择 PDF 文件',
  outName:n=>n.replace(/\.pdf$/i,'')+'-clean.pdf',
  zipName:'localtools-pdf-metadata-clean.zip',
  processor:inspectPDF
});

/* 向 AI 图片识别工具暴露只读扫描能力（不暴露清除逻辑） */
window.LT_META={inspectImage,sha256,renderItems,asciiRuns};
})();
