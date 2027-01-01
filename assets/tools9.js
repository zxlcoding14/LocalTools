/* LocalTools · AI 音频 / 视频识别（元数据与容器取证，只读）
 * 复用 tools7 渲染与 tools8 判定规则。
 */
(function(){
'use strict';
const L=window.LT,META=window.LT_META;
const {$,$$,esc,fmtSize,toast,download,bindDrop,dropHTML,clearPreviewURLs}=L;
const TD=new TextDecoder('utf-8',{fatal:false});
const TDL=new TextDecoder('latin1');
const u16be=(b,o)=>(b[o]<<8)|b[o+1];
const u32be=(b,o)=>((b[o]<<24)>>>0)+(b[o+1]<<16)+(b[o+2]<<8)+b[o+3];
const u16le=(b,o)=>b[o]+(b[o+1]<<8);
const u32le=(b,o)=>(b[o]+(b[o+1]<<8)+(b[o+2]<<16)+(b[o+3]*16777216))>>>0;
const u64be=(b,o)=>u32be(b,o)*4294967296+u32be(b,o+4);
const ascii=(b,s,e)=>{let r='';for(let i=s;i<e&&i<b.length;i++)r+=String.fromCharCode(b[i]);return r;};
const fourcc=(b,o)=>ascii(b,o,o+4);
function clip(s,max=260){const t=String(s==null?'':s);return t.length>max?t.slice(0,max)+'…':t;}
const AIISH=/digitalSourceType|CreatorTool|Generator|C2PA|JUMBF|trainedAlgorithmic|\bsuno\b|\budio\b|eleven\s*labs|runway|\bsora\b|\bveo\b|\bkling\b|\bpika\b|hailuo|vidu|seedance|pixverse|stable\s*audio|musicgen|mureka|\brvc\b|so[\s_-]?vits|fish\s*audio/i;
function mk(key,value,block,extra){
  const full=String(value==null?'':value);
  return Object.assign({cat:AIISH.test(key+' '+full)?'ai':'other',key:String(key),value:clip(full,260),full,block:String(block||''),bytes:0},extra||{});
}
function decXml(s){return String(s).replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&apos;/g,"'").replace(/&#(\d+);/g,(_,n)=>String.fromCharCode(+n)).replace(/&amp;/g,'&');}
function asciiSnips(u8,max=70){
  const lines=[];let cur='';
  for(let i=0;i<u8.length;i++){const c=u8[i];if(c>=32&&c<127){cur+=String.fromCharCode(c);}else{if(cur.length>=4)lines.push(cur);cur='';}}
  if(cur.length>=4)lines.push(cur);
  const seen=new Set(),out=[];
  for(const x of lines){const s=x.trim();if(s.length>=4&&!seen.has(s)){seen.add(s);out.push(clip(s,180));if(out.length>=max)break;}}
  return out;
}

/* ---------- 通用标签解析 ---------- */
function parseXmpXml(xml,block,items){
  if(!xml||!/xmpmeta|rdf:RDF/i.test(xml.slice(0,4000)))return;
  const seen=new Set();
  const push=(name,val)=>{
    if(!name||!val)return;
    if(/^(xmlns|xml)/i.test(name)||/^rdf:(about|parseType|resource)$/i.test(name))return;
    const k='XMP:'+name;
    if(seen.has(k))return;seen.add(k);
    items.push(mk(k,decXml(clip(String(val).trim(),1200)),block));
  };
  let m;const aRe=/([A-Za-z][\w.-]*:[A-Za-z][\w.-]*)\s*=\s*"([^"]{1,900})"/g;
  while((m=aRe.exec(xml)))push(m[1],m[2]);
  const eRe=/<([A-Za-z][\w.-]*:[A-Za-z][\w.-]*)(?:\s[^>]*)?>([^<]{1,2000})<\/\1>/g;
  while((m=eRe.exec(xml)))push(m[1],m[2]);
  if(!seen.size)items.push(mk('XMP:raw',clip(xml.replace(/\s+/g,' ').trim(),400),block));
}

function decodeId3Text(bytes,enc,off,len){
  if(len<=0)return '';
  const sub=bytes.subarray(off,off+len);
  let s='';
  try{
    if(enc===0)s=TDL.decode(sub);
    else if(enc===1){
      if(sub.length>=2&&sub[0]===0xFF&&sub[1]===0xFE)s=new TextDecoder('utf-16le').decode(sub.subarray(2));
      else if(sub.length>=2&&sub[0]===0xFE&&sub[1]===0xFF)s=new TextDecoder('utf-16be').decode(sub.subarray(2));
      else s=new TextDecoder('utf-16le').decode(sub);
    }else if(enc===2)s=new TextDecoder('utf-16be').decode(sub);
    else s=TD.decode(sub);
  }catch(e){}
  return s.replace(/\u0000+$/,'').replace(/\u0000/g,' ').trim();
}
function id3Split(bytes,off,end,enc){
  /* 返回 [描述, 正文] 起始偏移：按编码找终止符 */
  const step=enc===1||enc===2?2:1;
  for(let i=off;i+step<=end;i+=step){
    if(enc===1||enc===2){
      if(bytes[i]===0&&bytes[i+1]===0)return i+2;
    }else if(bytes[i]===0)return i+1;
  }
  return end;
}
function parseID3(b){
  const items=[];
  if(ascii(b,0,3)!=='ID3'||b.length<10)return items;
  const ver=b[3],flags=b[5];
  const size=((b[6]&0x7f)<<21)|((b[7]&0x7f)<<14)|((b[8]&0x7f)<<7)|(b[9]&0x7f);
  let o=10;
  if(flags&0x40){
    if(ver===4){const es=((b[o]&0x7f)<<21)|((b[o+1]&0x7f)<<14)|((b[o+2]&0x7f)<<7)|(b[o+3]&0x7f);o+=es;}
    else o+=u32be(b,o)+4;
  }
  const end=Math.min(b.length,10+size);
  const NAME={TIT2:'Title',TT2:'Title',TPE1:'Artist',TP1:'Artist',TALB:'Album',TAL:'Album',TDRC:'Year',TYER:'Year',TCON:'Genre',TCO:'Genre',TSSE:'Encoder settings',TSS:'Encoder settings',TENC:'Encoded by',TEN:'Encoded by',TCOP:'Copyright',TPUB:'Publisher',TBPM:'BPM',TRCK:'Track',TCOM:'Composer',TPE2:'Album artist',TPOS:'Disc',TIT3:'Subtitle'};
  let cnt=0;
  while(o+6<=end&&cnt<80){
    if(b[o]===0)break;
    let id,fsz,hdr;
    if(ver===2){id=ascii(b,o,o+3);fsz=(b[o+3]<<16)|(b[o+4]<<8)|b[o+5];hdr=6;}
    else{
      id=ascii(b,o,o+4);
      fsz=ver===4?(((b[o+4]&0x7f)<<21)|((b[o+5]&0x7f)<<14)|((b[o+6]&0x7f)<<7)|(b[o+7]&0x7f)):u32be(b,o+4);
      hdr=10;
    }
    if(!/^[A-Z0-9]{3,4}$/.test(id)||fsz<=0)break;
    const ds=o+hdr,de=ds+fsz;
    if(de>end)break;
    const enc=b[ds];
    if(NAME[id])items.push(mk('ID3:'+NAME[id]+' ('+id+')',decodeId3Text(b,enc,ds+1,fsz-1),'ID3v2'));
    else if(id==='TXXX'||id==='TXX'){
      const p=id3Split(b,ds+1,de,enc);
      const desc=decodeId3Text(b,enc,ds+1,p-(ds+1)-(enc===1||enc===2?2:1));
      const val=decodeId3Text(b,enc,p,de-p);
      items.push(mk('ID3:'+id+(desc?':'+desc:'')+(desc?'':'')+'',val,'ID3v2'));
    }else if(id==='COMM'||id==='COM'||id==='USLT'||id==='ULT'){
      const p=id3Split(b,ds+4,de,enc);
      const desc=decodeId3Text(b,enc,ds+4,p-(ds+4)-(enc===1||enc===2?2:1));
      const val=decodeId3Text(b,enc,p,de-p);
      items.push(mk('ID3:'+id+(desc?':'+desc:'')+'',val,'ID3v2'));
    }else if(id==='APIC'||id==='PIC'){
      items.push(mk('ID3:'+id,'<image '+fsz+' bytes>','ID3v2'));
    }else if(id==='PRIV'){
      const owner=ascii(b,ds+1,Math.min(de,ds+80)).replace(/\0.*$/,'');
      const payload=b.subarray(Math.min(ds+1+owner.length+1,de),de);
      items.push(mk('ID3:PRIV:'+owner,payload.length?asciiSnips(payload,3).join(' | ')||('<'+payload.length+' bytes>'):'', 'ID3v2'));
    }else if(id==='WXXX'||id==='WXX'||/^W/.test(id)){
      const p=id==='WXXX'||id==='WXX'?id3Split(b,ds+1,de,enc):ds;
      items.push(mk('ID3:'+id,decodeId3Text(b,0,p,de-p),'ID3v2'));
    }else if(/^T/.test(id)){
      items.push(mk('ID3:'+id,decodeId3Text(b,enc,ds+1,fsz-1),'ID3v2'));
    }
    o=de;cnt++;
  }
  /* ID3v1 尾部 */
  if(b.length>=128&&ascii(b,b.length-128,b.length-125)==='TAG'){
    const t=b.length-128;
    const fld=(s,l)=>TDL.decode(b.subarray(t+s,t+s+l)).replace(/\0.*$/,'').trim();
    const v1=[['Title',fld(3,30)],['Artist',fld(33,30)],['Album',fld(63,30)],['Year',fld(93,4)]];
    const cmt=b.subarray(t+97,t+127);const c=TDL.decode(cmt.subarray(0,cmt[28]===0?28:30)).replace(/\0.*$/,'').trim();
    if(c)v1.push(['Comment',c]);
    for(const [k,val] of v1)if(val)items.push(mk('ID3v1:'+k,val,'ID3v1'));
  }
  return items;
}
const MP3_BR={1:[0,32,40,48,56,64,80,96,112,128,160,192,224,256,320],2:[0,8,16,24,32,40,48,56,64,80,96,112,128,144,160]};
function probeMP3(b,start){
  let o=start;const lim=Math.min(b.length-4,start+65536);
  while(o<lim){
    if(b[o]===0xFF&&(b[o+1]&0xE0)===0xE0){
      const verBits=(b[o+1]>>3)&3,layer=(b[o+1]>>1)&3;
      if(verBits!==1&&layer!==0){
        const vname=verBits===3?'MPEG-1':verBits===2?'MPEG-2':'MPEG-2.5';
        const lname=layer===3?'Layer I':layer===2?'Layer II':'Layer III';
        const brIdx=(b[o+2]>>4)&15,avail=MP3_BR[verBits===3?1:2]||MP3_BR[1];
        const br=avail[brIdx]||0;
        const srTab=verBits===3?[44100,48000,32000]:verBits===2?[22050,24000,16000]:[11025,12000,8000];
        const si=(b[o+2]>>2)&3,sr=srTab[si]||0;
        const ch=(b[o+3]>>6)&3;
        const tech=[vname,lname,br?br+' kbps':'',sr?sr+' Hz':'',ch===3?'Mono':'Stereo'].filter(Boolean).join(' · ');
        const dur=br?Math.round((b.length-start)*8/(br*1000)):0;
        return {format:'MP3',tech,duration:dur,width:0,height:0,sampleRate:sr,channels:ch===3?1:2};
      }
    }
    o++;
  }
  return {format:'MP3',tech:'MPEG Audio',duration:0,width:0,height:0};
}
function parseWAV(b){
  const items=[];let fmtInfo={};
  let o=12;
  while(o+8<=b.length){
    const id=ascii(b,o,o+4),sz=u32le(b,o+4),d=o+8;
    const de=Math.min(b.length,d+sz);
    if(id==='fmt '&&d+16<=b.length){
      const af=u16le(b,d),ch=u16le(b,d+2),sr=u32le(b,d+4),byterate=u32le(b,d+8),bits=u16le(b,d+14);
      fmtInfo={af,ch,sr,byterate,bits};
    }else if(id==='data'){
      if(fmtInfo.byterate&&fmtInfo.byterate>0)fmtInfo.dataSec=(de-d)/fmtInfo.byterate;
    }else if(id==='LIST'&&ascii(b,d,d+4)==='INFO'){
      let p=d+4;
      const INFO={INAM:'Title',IART:'Artist',IPRD:'Album',ICMT:'Comment',ICRD:'Date',ISFT:'Software',ICOP:'Copyright',IENG:'Engineer',IGNR:'Genre',ITCH:'Technician',ISRC:'Source'};
      while(p+8<=de){
        const sid=ascii(b,p,p+4),ssz=u32le(b,p+4),sd=p+8;
        if(sd+ssz>de)break;
        const txt=TDL.decode(b.subarray(sd,sd+ssz)).replace(/\0+$/,'').trim();
        if(txt)items.push(mk('WAV INFO:'+(INFO[sid]||sid)+' ('+sid+')',txt,'LIST/INFO'));
        p=sd+ssz+(ssz&1);
      }
    }else if(id==='id3 '||id==='ID3 '){
      items.push(...parseID3(b.subarray(d,de)));
    }else if(id==='bext'){
      const desc=TDL.decode(b.subarray(d,Math.min(de,d+256))).replace(/\0+$/,'').trim();
      const orig=TDL.decode(b.subarray(d+256,Math.min(de,d+288))).replace(/\0+$/,'').trim();
      if(desc)items.push(mk('WAV bext:Description',desc,'bext'));
      if(orig)items.push(mk('WAV bext:Originator',orig,'bext'));
    }
    o=d+sz+(sz&1);
  }
  const af=fmtInfo.af;
  const tech=[af===1?'PCM':af===3?'IEEE Float':af?('Format '+af):'',fmtInfo.bits?fmtInfo.bits+'-bit':'',fmtInfo.sr?fmtInfo.sr+' Hz':'',fmtInfo.ch?fmtInfo.ch+(fmtInfo.ch>1?' channels':' channel'):''].filter(Boolean).join(' · ');
  const probe={format:'WAV',tech,duration:fmtInfo.dataSec?Math.round(fmtInfo.dataSec):0,width:0,height:0,sampleRate:fmtInfo.sr||0,channels:fmtInfo.ch||0};
  return {items,probe};
}
function parseFlac(b){
  const items=[];let sr=0,ch=0,bits=0,dur=0;let o=4;
  if(ascii(b,0,4)!=='fLaC')return {items,probe:{format:'FLAC',tech:'',duration:0,width:0,height:0}};
  while(o+4<=b.length){
    const hdr=b[o],type=hdr&0x7f,last=(hdr&0x80)!==0;
    const len=(b[o+1]<<16)|(b[o+2]<<8)|b[o+3];o+=4;
    const d=o,de=Math.min(b.length,o+len);
    if(type===0&&de-d>=34){
      sr=(b[d+10]<<12)|(b[d+11]<<4)|((b[d+12]>>4)&15);
      ch=((b[d+12]>>1)&7)+1;bits=(((b[d+12]&1)<<4)|((b[d+13]>>4)&15))+1;
      const total=((b[d+13]&15)*4294967296)+u32be(b,d+14);
      if(sr)dur=Math.round(total/sr);
    }else if(type===4){
      let p=d;const vlen=u32le(b,p);p+=4;const vendor=TD.decode(b.subarray(p,Math.min(de,p+vlen))).replace(/\0+$/,'');p+=vlen;
      if(vendor)items.push(mk('FLAC Vorbis:VENDOR',vendor,'VORBIS_COMMENT'));
      if(p+4<=de){const n=u32le(b,p);p+=4;
        for(let i=0;i<n&&p+4<=de&&i<80;i++){
          const cl=u32le(b,p);p+=4;if(p+cl>de)break;
          const s=TD.decode(b.subarray(p,p+cl)).replace(/\0+$/,'');p+=cl;
          const eq=s.indexOf('=');if(eq>0)items.push(mk('Vorbis:'+s.slice(0,eq),s.slice(eq+1),'VORBIS_COMMENT'));
        }
      }
    }
    o=d+len;
    if(last)break;
  }
  return {items,probe:{format:'FLAC',tech:[bits?bits+'-bit':'',sr?sr+' Hz':'',ch?ch+' ch':''].filter(Boolean).join(' · '),duration:dur,width:0,height:0,sampleRate:sr,channels:ch}};
}
function parseOgg(b){
  const items=[];let sr=0,ch=0,kind='OGG',dur=0;
  const lim=Math.min(b.length,2*1024*1024);
  const scan=(pat)=>{outer:for(let i=0;i+pat.length<=lim;i++){for(let j=0;j<pat.length;j++)if(b[i+j]!==pat[j])continue outer;return i;}return -1;};
  const vp=scan([1,118,111,114,98,105,115]);
  if(vp>=0){kind='OGG Vorbis';if(vp+16<b.length){ch=b[vp+11];sr=u32le(b,vp+12);}}
  const op=scan([0x4f,0x70,0x75,0x73,0x48,0x65,0x61,0x64]);
  if(op>=0){kind='OGG Opus';ch=b[op+9];const inSr=u32le(b,op+12);sr=inSr||48000;}
  const parseComment=(p,label)=>{
    if(p<0||p+8>b.length)return;
    let q=p;
    const vl=u32le(b,q);q+=4;if(q+vl+4>b.length)return;
    const vendor=TD.decode(b.subarray(q,q+vl)).replace(/\0+$/,'');q+=vl;
    items.push(mk(label+':VENDOR',vendor,label));
    const n=u32le(b,q);q+=4;
    for(let i=0;i<n&&q+4<=b.length&&i<80;i++){
      const cl=u32le(b,q);q+=4;if(q+cl>b.length)break;
      const s=TD.decode(b.subarray(q,q+cl)).replace(/\0+$/,'');q+=cl;
      const eq=s.indexOf('=');if(eq>0)items.push(mk('Vorbis:'+s.slice(0,eq),s.slice(eq+1),label));
    }
  };
  if(vp>=0){
    /* 第二个 page 的 comment packet */
    const c=scan([3,118,111,114,98,105,115]);
    if(c>=0)parseComment(c+7,'VORBIS_COMMENT');
  }else if(op>=0){
    const t=scan([0x4f,0x70,0x75,0x73,0x54,0x61,0x67,0x73]);
    if(t>=0)parseComment(t+8,'OPUS_TAGS');
  }
  return {items,probe:{format:kind,tech:[kind,sr?sr+' Hz':'',ch?ch+' ch':''].filter(Boolean).join(' · '),duration:dur,width:0,height:0,sampleRate:sr,channels:ch}};
}
/* ---------- ISO BMFF（MP4 / MOV / M4A） ---------- */
const MP4_KEY={'\u00a9too':'Encoder','\u00a9cmt':'Comment','\u00a9nam':'Title','\u00a9ART':'Artist','aART':'Album Artist','\u00a9alb':'Album','\u00a9day':'Date','\u00a9gen':'Genre','\u00a9wrt':'Composer','\u00a9swr':'Software','\u00a9enc':'Encoded by','\u00a9st3':'Subtitle','\u00a9des':'Description','cprt':'Copyright','\u00a9mak':'Make','\u00a9mod':'Model','\u00a9xyz':'Location','\u00a9lyr':'Lyrics'};
function parseMp4(b,ext){
  const items=[];let brand='',duration=0,vw=0,vh=0,tracks=[];let mvhd={};let keysMap=[];
  const rootEnd=b.length;
  function walk(start,end,depth,ctx){
    let o=start;let guard=0;
    while(o+8<=end&&guard++<20000&&depth<9){
      let size=u32be(b,o);const type=ascii(b,o+4,o+8);let hs=8;
      if(size===1){if(o+16>end)break;size=u64be(b,o+8);hs=16;}
      else if(size===0)size=end-o;
      if(size<hs||o+size>end+8)break;
      const cs=o+hs,ce=Math.min(end,o+size);
      if(/[^\x20-\x7e\u00a9]/.test(type))break;
      if(type==='ftyp'&&!brand)brand=ascii(b,cs,Math.min(ce,cs+4));
      else if(type==='mvhd'){
        const v=b[cs];const ts=v===1?u32be(b,cs+20):u32be(b,cs+12);const du=v===1?u64be(b,cs+24):u32be(b,cs+16);
        if(ts)mvhd={ts,du};
      }else if(type==='tkhd'){
        const v=b[cs];const off=cs+(v===1?88:76);
        if(off+8<=ce){const w=u32be(b,off)/65536,h=u32be(b,off+4)/65536;if(w>vw)vw=w;if(h>vh)vh=h;}
      }else if(type==='hdlr'&&ctx.track){ctx.track.handler=ascii(b,cs+8,cs+12);}
      else if(type==='trak'){
        const tr={handler:'',width:0,height:0};tracks.push(tr);
        walk(cs,ce,depth+1,{track:tr,keys:ctx.keys});
        const off=null;
      }else if(type==='moov'||type==='udta'||type==='edts'||type==='dinf'||type==='minf'||type==='stbl'||type==='mdia'){
        walk(cs,ce,depth+1,ctx);
      }else if(type==='meta'){
        walk(cs+4,ce,depth+1,ctx);
      }else if(type==='keys'){
        const n=u32be(b,cs+4);let p=cs+8;
        for(let i=0;i<n&&p+8<=ce;i++){const sz=u32be(b,p);const ns=ascii(b,p+4,p+8);const val=ascii(b,p+8,Math.min(ce,p+sz));keysMap[i+1]=(ns==='mdta'?val.replace(/\0+$/,''):val);p+=sz;}
      }else if(type==='uuid'){
        const id=[...b.subarray(cs,cs+16)].map(x=>x.toString(16).padStart(2,'0'));
        const u=`${id.slice(0,4).join('')}-${id.slice(4,6).join('')}-${id.slice(6,8).join('')}-${id.slice(8,10).join('')}-${id.slice(10,16).join('')}`;
        const p=cs+16;
        if(u==='d8fec3d6-1b0e-483c-9297-5828877ec481'){
          const snips=asciiSnips(b.subarray(p,ce));
          items.push(mk('C2PA / JUMBF','Content Credentials manifest', 'uuid',{snips,bytes:ce-p}));
        }else if(u==='be7acfcb-97a9-42e8-9c71-999491e3afd6'){
          parseXmpXml(TD.decode(b.subarray(p,Math.min(ce,p+262144))),'uuid',items);
        }else{
          const snips=asciiSnips(b.subarray(p,Math.min(ce,p+4096)),8);
          items.push(mk('MP4 uuid:'+u, snips.join(' | ')||('<'+Math.max(0,ce-p)+' bytes>'),'uuid'));
        }
      }else if(type==='ilst'){
        let p=cs;
        while(p+8<=ce){
          const isz=u32be(b,p);const it=ascii(b,p+4,p+8);
          if(isz<8||p+isz>ce)break;
          const is= p+8, ie=p+isz;
          if(ie-is>=8&&ascii(b,is,is+4)==='----'){
            let name='',val='',mean='';let q=is+4;
            while(q+8<=ie){const sz=u32be(b,q),t=ascii(b,q+4,q+8);const ds=q+8,de=Math.min(ie,q+sz);
              if(t==='mean')mean=TD.decode(b.subarray(ds+4,de)).replace(/\0+$/,'');
              else if(t==='name')name=TD.decode(b.subarray(ds+4,de)).replace(/\0+$/,'');
              else if(t==='data')val=TD.decode(b.subarray(ds+8,de)).replace(/\0+$/,'');
              q+=sz;}
            items.push(mk('MP4:'+(mean?mean+':':'')+(name||'freeform'),val||'<empty>','ilst'));
          }else{
            const keyRaw=it;
            const label=MP4_KEY[keyRaw]?MP4_KEY[keyRaw]+' ('+keyRaw+')':(/^\d+$/.test(keyRaw)&&keysMap[+keyRaw]?keysMap[+keyRaw]:keyRaw);
            let q=is;let val='';
            while(q+8<=ie){
              const sz=u32be(b,q),t=ascii(b,q+4,q+8);const ds=q+8,de=Math.min(ie,q+sz);
              if(t==='data'&&de-ds>=8){
                const typeFlag=u32be(b,ds);
                if(keyRaw==='covr'||typeFlag===13||typeFlag===14)val='<image '+(de-ds-8)+' bytes>';
                else val=TD.decode(b.subarray(ds+8,de)).replace(/\0+$/,'');
              }else if(t==='name'&&de-ds>=4){if(!val)val=TD.decode(b.subarray(ds+4,de)).replace(/\0+$/,'');}
              q+=sz;
            }
            if(val)items.push(mk('MP4:'+label,val,'ilst'));
          }
          p+=isz;
        }
      }else if(type==='stsd'||type==='mvhd'){/* handled */}
      o+=size;
    }
  }
  try{walk(0,rootEnd,0,{track:null,keys:keysMap});}catch(e){}
  /* 长文件扁平扫描补充：顶层 uuid 若嵌套在 meta 之外未命中时再尝试 */
  if(mvhd.ts)duration=Math.round(mvhd.du/mvhd.ts);
  const vTracks=tracks.filter(t=>t.handler==='vide').length;
  const aTracks=tracks.filter(t=>t.handler==='soun').length;
  const isMov=brand==='qt  '||/\.mov$/i.test(ext||'');
  const format=isMov?'MOV':(brand==='M4A '||/\.m4a$/i.test(ext||''))?'M4A':(brand==='M4V '?'M4V':'MP4');
  const tech=[format,brand?('brand '+brand.trim()):'',vw&&vh?vw+'×'+vh:'',vTracks?vTracks+' video track':'',aTracks?aTracks+' audio track':''].filter(Boolean).join(' · ');
  return {items,probe:{format,tech,duration,width:Math.round(vw),height:Math.round(vh),brand:brand.trim(),tracks:{video:vTracks,audio:aTracks}}};
}
/* ---------- EBML（WebM / MKV） ---------- */
function ebmlId(b,o){const f=b[o];if(!f)return null;let len=1,m=0x80;while(len<=4&&!(f&m)){m>>=1;len++;}if(len>4||o+len>b.length)return null;let v=0;for(let i=0;i<len;i++)v=v*256+b[o+i];return {id:v,len};}
function ebmlSize(b,o){const f=b[o];if(!f)return null;let len=1,m=0x80;while(len<=8&&!(f&m)){m>>=1;len++;}if(len>8||o+len>b.length)return null;let v=f&(m-1);let all=true;for(let i=1;i<len;i++){const x=b[o+i];v=v*256+x;if(x!==0xFF)all=false;}if(f&(m-1))all=false;return {val:v,len,unknown:all};}
function parseWebm(b,ext){
  const items=[];let format='WebM',duration=0,w=0,h=0,timeScale=1e6;let tagName='';let hasVideo=false,hasAudio=false;
  function fnum(u8){if(u8.length===4)return new DataView(u8.buffer,u8.byteOffset,4).getFloat32(0);if(u8.length===8)return new DataView(u8.buffer,u8.byteOffset,8).getFloat64(0);return 0;}
  function uint(u8){let v=0;for(const x of u8)v=v*256+x;return v;}
  function walk(start,end,depth){
    let o=start,guard=0;
    while(o<end&&o<b.length&&guard++<30000&&depth<10){
      const idr=ebmlId(b,o);if(!idr)break;
      const sr=ebmlSize(b,o+idr.len);if(!sr)break;
      const ds=o+idr.len+sr.len;let de=sr.unknown?end:Math.min(end,ds+sr.val);if(de<ds)break;
      const id=idr.id;
      if(id===0x1A45DFA3||id===0x18538067||id===0x1254C367||id===0x7373||id===0x67C8||id===0x1549A966||id===0x1654AE6B||id===0xAE||id===0xE0||id===0xE1){
        walk(ds,de,depth+1);
      }else if(id===0x4282){format=TD.decode(b.subarray(ds,de)).replace(/\0/g,'').trim()||format;}
      else if(id===0x4D80||id===0x5741||id===0x4287||id===0x4487){
        const val=TD.decode(b.subarray(ds,de)).replace(/\0+$/,'').trim();
        if(id===0x4487){if(val)items.push(mk('WebM:'+(tagName||'Tag'),val,'Tags'));tagName='';}
        else if(id===0x4D80)items.push(mk('WebM:MuxingApp',val,'EBML'));
        else if(id===0x5741)items.push(mk('WebM:WritingApp',val,'EBML'));
        else if(id===0x4287)items.push(mk('WebM:Title',val,'Segment'));
      }else if(id===0x45A3){tagName=TD.decode(b.subarray(ds,de)).replace(/\0+$/,'').trim();}
      else if(id===0x2AD7B1){const v=uint(b.subarray(ds,de));if(v)timeScale=v;}
      else if(id===0x4489){const v=fnum(b.subarray(ds,de));if(v)duration=Math.round(v*timeScale/1e9);}
      else if(id===0x83){const t=uint(b.subarray(ds,de));if(t===1)hasVideo=true;if(t===2)hasAudio=true;}
      else if(id===0xB0){w=uint(b.subarray(ds,de));}
      else if(id===0xBA){h=uint(b.subarray(ds,de));}
      o=de;
      if(sr.unknown)break;
    }
  }
  try{walk(0,b.length,0);}catch(e){}
  const isMkv=/matroska/i.test(format)||/\.mkv$/i.test(ext||'');
  const fmtName=isMkv?'MKV':'WebM';
  const tech=[fmtName,w&&h?w+'×'+h:'',hasVideo?'video track':'',hasAudio?'audio track':''].filter(Boolean).join(' · ');
  return {items,probe:{format:fmtName,tech,duration,width:w,height:h}};
}
function parseMedia(b,ext){
  const head=ascii(b,0,4);
  if(head==='RIFF'&&ascii(b,8,12)==='WAVE'){const r=parseWAV(b);r.probe.format='WAV';return r;}
  if(head==='fLaC')return parseFlac(b);
  if(head==='OggS')return parseOgg(b);
  if(ascii(b,0,3)==='ID3'||(b[0]===0xFF&&(b[1]&0xE0)===0xE0)){
    const items=parseID3(b);
    let p=0;if(ascii(b,0,3)==='ID3'){p=10+((b[6]&0x7f)<<21|(b[7]&0x7f)<<14|(b[8]&0x7f)<<7|(b[9]&0x7f));}
    const probe=probeMP3(b,p);
    /* 编码器字符串 */
    const win=b.subarray(p,Math.min(b.length,p+16384));
    const encs=asciiSnips(win,12).filter(s=>/LAME|Lavf|Lavc|Xing|Info|Fraunhofer|FhG|iTunes|Adobe|Sony|Steinberg|Audacity/i.test(s)).slice(0,4);
    for(const s of encs)items.push(mk('MP3:Encoder',clip(s,120),'MPEG frame',{bytes:0}));
    return {items,probe};
  }
  if(b[0]===0x1A&&b[1]===0x45&&b[2]===0xDF&&b[3]===0xA3)return parseWebm(b,ext);
  if(ascii(b,4,8)==='ftyp')return parseMp4(b,ext);
  return null;
}

/* ---------- 单文件分析 ---------- */
async function analyzeMediaFile(file){
  if(!META||!window.LT_AI)throw new Error('元数据引擎未加载');
  const buf=await file.arrayBuffer(),bytes=new Uint8Array(buf);
  const parsed=parseMedia(bytes,file.name);
  if(!parsed)throw new Error('格式不受支持');
  const items=parsed.items||[];
  const a=window.LT_AI.analyzeItems(items,{});
  let sha='';try{sha=await META.sha256(bytes);}catch(e){}
  return {name:file.name,size:file.size,format:parsed.probe.format,probe:parsed.probe,items,evidence:a.evidence,params:a.params,verdict:a.verdict,sha256:sha};
}

/* ---------- 界面 ---------- */
const LEVEL_LABEL={hard:'硬证据',strong:'强线索',weak:'参考特征'};
const VERDICT={
  confirmed:['确认含 AI 生成/编辑信息','在元数据中发现直接的 AI 生成或编辑记录，详见下方分析依据。'],
  likely:['高度疑似 AI 生成/编辑','发现 AI 工具链线索，但没有直接的生成声明，判定为高度疑似。'],
  unclear:['未发现 AI 线索 · 无法判定','未发现 AI 相关元数据。平台转码、上传转存或二次导出会清除元数据，此结果不代表内容一定不是 AI 生成。']
};
function renderEvidence(ev){
  if(!ev.length)return `<div class="ai-empty">未命中任何 AI 相关元数据参数</div>`;
  return ['hard','strong','weak'].map(lv=>ev.filter(x=>x.level===lv).map(r=>`<div class="ev-item ev-${lv}">
    <div class="ev-top"><span class="ev-lv">${LEVEL_LABEL[lv]}</span><span class="ev-title">${esc(r.title)}</span><span class="ev-block" data-no-i18n>${esc(r.block)}</span></div>
    <div class="ev-param"><span class="ev-k" data-no-i18n>${esc(r.param)}</span><span class="ev-eq">=</span><span class="ev-v" data-no-i18n title="${esc(r.value)}">${esc(clip(r.value,180))}</span></div>
    <div class="ev-why">${esc(r.why)}</div>
  </div>`).join('')).join('');
}
function fmtDur(sec){if(!sec||sec<0)return '—';const s=Math.round(sec),m=Math.floor(s/60),r=s%60;return m+':'+String(r).padStart(2,'0');}
function techHTML(r){
  const p=r.probe||{};
  const rows=[['格式',p.format||'—',true],['技术信息',p.tech||'—',true],['时长',fmtDur(p.duration),true],['文件大小',fmtSize(r.size),true],['SHA-256',r.sha256||'—',true]];
  return `<div class="ai-tech"><div class="ai-sec-h">媒体技术信息</div>
    <div class="ai-tech-grid">${rows.map(([k,v,raw])=>`<div class="ai-tech-item"><span class="ai-tk">${k}</span><span class="ai-tv"${raw?' data-no-i18n':''}>${esc(v)}</span></div>`).join('')}</div>
  </div>`;
}
function cardHTML(r,icon){
  const v=VERDICT[r.verdict]||VERDICT.unclear;
  const mainCount=r.evidence.filter(e=>e.level!=='weak').length;
  const metaHTML=META?META.renderItems(r.items,[]):'';
  return `<div class="meta-card ai-card">
    <div class="meta-card-h ai-head">
      <b><span class="media-ic">${icon}</span><span data-no-i18n>${esc(r.name)}</span></b>
      <span class="verdict-pill verdict-${r.verdict}">${v[0]}</span>
    </div>
    <div class="ai-reason verdict-${r.verdict}">${v[1]}</div>
    <div class="ai-stats">
      <span class="ai-stat"><b data-no-i18n>${mainCount}</b><span>项分析依据</span></span>
      <span class="ai-stat">${esc(r.format||'')}</span>
      <span class="ai-stat" data-no-i18n>${fmtDur(r.probe&&r.probe.duration)}</span>
      <span class="ai-stat" data-no-i18n>${fmtSize(r.size)}</span>
    </div>
    <div class="ai-section">
      <div class="ai-sec-h">分析依据</div>
      ${renderEvidence(r.evidence)}
    </div>
    ${techHTML(r)}
    <details class="meta-details"><summary><span>全部元数据清单</span> <span data-no-i18n>(${r.items.length})</span></summary>${metaHTML}</details>
  </div>`;
}
function buildReport(rows){
  return {
    tool:'LocalTools AI Audio/Video Inspector',version:1,generatedAt:new Date().toISOString(),
    note:'Read-only analysis based on metadata and container structure; pixel-level / acoustic detection is not included.',
    files:rows.map(r=>({
      file:r.name,size:r.size,sha256:r.sha256,format:r.format,duration:r.probe&&r.probe.duration||null,
      technical:r.probe&&r.probe.tech||null,verdict:r.verdict,
      evidence:r.evidence.map(e=>({level:e.level,title:e.title,parameter:e.param,value:e.value,block:e.block,reason:e.why})),
      metadata:r.items.map(it=>({category:it.cat,key:it.key,value:it.full!==undefined?it.full:it.value,block:it.block}))
    }))
  };
}
function makeTool(cfg){
  L.registerPart(cfg.id,root=>{
    let files=[],failSet=new Set();
    const cache=new Map();
    root.innerHTML=`
      ${dropHTML(cfg.dropTitle,cfg.dropSub,cfg.accept)}
      <div class="filelist" id="list"></div>
      <div class="btn-row" id="acts" style="display:none;margin-top:16px">
        <button class="btn primary" id="exportBtn">导出 JSON 报告</button>
        <button class="btn" id="clear">清空</button>
      </div>
      <div id="out"></div>
      <div class="meta-disclaimer" style="margin-top:14px">⚠️ 本工具基于元数据与容器结构取证，不分析内容本身。平台转码、社交平台上传或二次剪辑会清除元数据；频谱/像素级 AI 检测不在本工具能力范围内。</div>`;
    const input=$('#file',root),drop=$('#drop',root),list=$('#list',root),acts=$('#acts',root),out=$('#out',root);
    function okFile(f){return cfg.re.test(f.name);}
    function renderList(){
      list.innerHTML=files.map((f,i)=>`<div class="fileitem"><span>${cfg.icon}</span><span class="fn" data-no-i18n>${esc(f.name)}</span><span class="sz" data-no-i18n>${fmtSize(f.size)}</span><button class="x" data-i="${i}">✕</button></div>`).join('');
      $$('.x',list).forEach(b=>b.onclick=()=>{
        const f=files[+b.dataset.i];files.splice(+b.dataset.i,1);cache.delete(f);failSet.delete(f);renderList();renderOut();
      });
    }
    function renderOut(){
      const rows=files.filter(f=>cache.has(f)).map(f=>cache.get(f));
      const failed=files.filter(f=>failSet.has(f)).map(f=>f.name);
      if(!files.length){out.innerHTML='';acts.style.display='none';return;}
      acts.style.display=rows.length?'flex':'none';
      if(!rows.length&&!failed.length){out.innerHTML='';return;}
      const failHTML=failed.length?`<div class="note" style="color:var(--danger);margin-bottom:12px">⚠️ <span>分析失败</span>：<span>文件损坏或格式不受支持</span>${failed.map(x=>`<br>· <span data-no-i18n>${esc(x)}</span>`).join('')}</div>`:'';
      if(!rows.length){out.innerHTML=`<div class="result">${failHTML}</div>`;return;}
      const cnt={confirmed:0,likely:0,unclear:0};rows.forEach(r=>cnt[r.verdict]++);
      out.innerHTML=`<div class="result">
        <div class="meta-summary ai-overview">
          <span>已分析</span><b data-no-i18n>${rows.length}</b><span>个文件</span>
          <span class="ov-sep">·</span>
          <span class="ov-i verdict-confirmed"><span>确认含 AI 生成/编辑信息</span><b data-no-i18n>${cnt.confirmed}</b></span>
          <span class="ov-i verdict-likely"><span>高度疑似 AI 生成/编辑</span><b data-no-i18n>${cnt.likely}</b></span>
          <span class="ov-i verdict-unclear"><span>未发现 AI 线索 · 无法判定</span><b data-no-i18n>${cnt.unclear}</b></span>
        </div>
        ${failHTML}
        ${rows.map(r=>cardHTML(r,cfg.icon)).join('')}
      </div>`;
      $('#exportBtn',root).onclick=()=>{
        download(new Blob([JSON.stringify(buildReport(rows),null,2)],{type:'application/json'}),cfg.reportName);
      };
    }
    async function analyzeNew(added){
      acts.style.display='none';
      for(let i=0;i<added.length;i++){
        const f=added[i];
        failSet.delete(f);
        out.innerHTML=`<div class="empty"><span>正在分析…</span> <span data-no-i18n>(${i+1}/${added.length}) ${esc(f.name)}</span></div>`;
        try{const r=await analyzeMediaFile(f);cache.set(f,r);}catch(e){failSet.add(f);}
      }
      renderOut();
    }
    const onFiles=fs=>{
      const ok=fs.filter(okFile);
      if(!ok.length){toast(cfg.wrongType);return;}
      files=files.concat(ok);renderList();analyzeNew(ok);
    };
    bindDrop(drop,input,onFiles);
    root.__addFiles=onFiles;
    $('#clear',root).onclick=()=>{
      files=[];failSet.clear();cache.clear();clearPreviewURLs();
      renderList();out.innerHTML='';acts.style.display='none';
    };
  });
}
makeTool({id:'audio-ai-detect',icon:'🎧',re:/\.(mp3|wav|flac|m4a|ogg|opus|aac)$/i,reportName:'localtools-ai-audio-report.json',
  dropTitle:'拖入音频，或点击选择',dropSub:'分析 ID3 / Vorbis / C2PA / XMP，识别 Suno、Udio、ElevenLabs 等 AI 生成痕迹',
  wrongType:'请选择 MP3 / WAV / FLAC / M4A / OGG 音频',accept:'audio/*,.mp3,.wav,.flac,.m4a,.ogg,.opus'});
makeTool({id:'video-ai-detect',icon:'🎬',re:/\.(mp4|mov|m4v|webm|mkv)$/i,reportName:'localtools-ai-video-report.json',
  dropTitle:'拖入视频，或点击选择',dropSub:'分析 MP4 / MOV / WebM 元数据、XMP 与 C2PA，识别 Runway、Sora、Veo、可灵等 AI 生成痕迹',
  wrongType:'请选择 MP4 / MOV / WebM / MKV 视频',accept:'video/*,.mp4,.mov,.m4v,.webm,.mkv'});

window.LT_MEDIA={parseMedia,analyzeMediaFile,parseMp4,parseWebm,parseID3,parseWavCompat:parseWAV,parseFlac,parseOgg};
})();
