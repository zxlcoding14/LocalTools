/* LocalTools · 多语言运行时（默认英语，支持 9 种语言）
 * 源文案保持中文；界面渲染后按词典转换为目标语言，切换时恢复原文。
 */
(function(){
'use strict';
const LANGS = [
  {id:'en', label:'English',   native:'English'},
  {id:'zh', label:'中文',      native:'中文'},
  {id:'ru', label:'Русский',  native:'Русский'},
  {id:'ja', label:'日本語',    native:'日本語'},
  {id:'ko', label:'한국어',    native:'한국어'},
  {id:'es', label:'Español',  native:'Español'},
  {id:'fr', label:'Français', native:'Français'},
  {id:'de', label:'Deutsch',  native:'Deutsch'},
  {id:'pt', label:'Português',native:'Português'}
];
const DICT = window.LT_I18N_DICT || {};
const ATTRS = ['placeholder','title','aria-label','alt'];
const SKIP_TAGS = /^(SCRIPT|STYLE)$/;
const CJK = /[\u4e00-\u9fff]/;
const HANDOFF_HOSTS = ['waoutools.com','www.waoutools.com'];
let lang = 'en';
try{
  const q = new URLSearchParams(location.search).get('lang');
  if(q && LANGS.some(l=>l.id===q)){
    lang = q;
    try{ localStorage.setItem('lt-lang', lang); }catch(e){}
    try{
      const u = new URL(location.href);
      u.searchParams.delete('lang');
      history.replaceState(history.state, '', u.pathname + u.search + u.hash);
    }catch(e){}
  }else{
    const saved=localStorage.getItem('lt-lang'); if(saved && LANGS.some(l=>l.id===saved)) lang=saved;
  }
}catch(e){}
let applying = false;
let onChange = null;
const textOrig = new WeakMap();
const attrOrig = new WeakMap();

const PARTIAL_KEYS = Object.keys(DICT)
  .filter(k => k.length >= 2 && CJK.test(k) && DICT[k] && LANGS.some(l => DICT[k][l.id]))
  .sort((a,b) => b.length - a.length);

function t(s){
  if(lang==='zh' || !s || typeof s!=='string') return s;
  const exact = DICT[s] && DICT[s][lang];
  if(exact) return exact;
  if(!CJK.test(s)) return s;
  let out=s;
  for(const key of PARTIAL_KEYS){
    if(out.includes(key)) out=out.split(key).join(DICT[key][lang]);
  }
  return out;
}
/* 跳往门户站时把当前语言带在 URL 上，让不同域名的站点也能保持语言一致 */
function syncLangLinks(root){
  root = root || document;
  const links = [];
  if(root.nodeType === 1 && root.matches && root.matches('a[href]')) links.push(root);
  if(root.querySelectorAll) links.push(...root.querySelectorAll('a[href]'));
  for(const a of links){
    let u;
    try{ u = new URL(a.getAttribute('href'), location.href); }catch(e){ continue; }
    if(!/^https?:$/.test(u.protocol) || !HANDOFF_HOSTS.includes(u.hostname)) continue;
    if(lang === 'en'){
      if(u.searchParams.has('lang')){ u.searchParams.delete('lang'); a.setAttribute('href',u.href); }
      continue;
    }
    if(u.searchParams.get('lang') === lang) continue;
    u.searchParams.set('lang', lang);
    a.setAttribute('href', u.href);
  }
}
function skipEl(el){
  return !!(el && (SKIP_TAGS.test(el.tagName) || el.hasAttribute?.('data-no-i18n') || el.closest?.('[data-no-i18n]')));
}
function translateTextNode(node){
  const parent=node.parentElement;
  if(skipEl(parent)) return;
  if(!textOrig.has(node)) textOrig.set(node,node.nodeValue);
  const next=t(textOrig.get(node));
  if(next!==node.nodeValue) node.nodeValue=next;
}
function translateAttrs(el){
  if(skipEl(el)) return;
  let map=attrOrig.get(el);
  if(!map){map=new Map();attrOrig.set(el,map);}
  for(const a of ATTRS){
    const cur=el.getAttribute(a);
    if(cur===null) continue;
    if(!map.has(a)) map.set(a,cur);
    const next=t(map.get(a));
    if(next!==cur) el.setAttribute(a,next);
  }
}
function walkTree(root,fn){
  if(!root) return;
  if(root.nodeType===3){fn(root);return;}
  if(root.nodeType!==1) return;
  if(skipEl(root)) return;
  fn(root);
  if(root.querySelectorAll){
    const w=document.createTreeWalker(root,NodeFilter.SHOW_TEXT,null);
    let n;while(n=w.nextNode()) translateTextNode(n);
    const els=root.querySelectorAll('*');
    for(const el of els) translateAttrs(el);
  }
}
function refresh(root){
  if(applying) return;
  applying=true;
  try{
    walkTree(root||document.body,node=>{
      if(node.nodeType===3) translateTextNode(node);
      else translateAttrs(node);
    });
    document.documentElement.lang=lang;
    document.title=t('挖藕 本地工具站');
    const meta=document.querySelector('meta[name="description"]');
    if(meta) meta.content=t('图片压缩、PDF 与 Office 互转、程序员常用工具，即开即用、无水印、免注册。');
    syncLangLinks(document);
    const sel=document.getElementById('langSelect');
    if(sel) sel.value=lang;
    try{ window.dispatchEvent(new CustomEvent('lt-langchange',{detail:lang})); }catch(e){}
    if(onChange) onChange();
  }finally{ applying=false; }
}
function setLang(next){
  if(!LANGS.some(l=>l.id===next)) return;
  lang=next;
  try{ localStorage.setItem('lt-lang',lang); }catch(e){}
  refresh();
}
function init(){
  document.documentElement.lang=lang;
  const mo=new MutationObserver(mutations=>{
    if(applying) return;
    const touched=new Set();
    for(const m of mutations){
      if(m.type==='childList'){
        for(const n of m.addedNodes) if(n.nodeType===1||n.nodeType===3) touched.add(n);
      }else if(m.type==='characterData'){
        touched.add(m.target);
      }else if(m.type==='attributes' && m.target.nodeType===1){
        translateAttrs(m.target);
      }
    }
    if(!touched.size) return;
    applying=true;
    try{ for(const n of touched){ if(n.nodeType===3) translateTextNode(n); else { walkTree(n,()=>{}); syncLangLinks(n); } } }
    finally{ applying=false; }
  });
  mo.observe(document.body,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:ATTRS});
  refresh();
}
window.LT_I18N = {LANGS, t, setLang, getLang:()=>lang, refresh, init, setOnChange:fn=>{onChange=fn;}, syncLangLinks};
init();
})();
