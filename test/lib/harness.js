// Shared harness for the tests written for the Phase 1–3 build.
//
// The older tests each carry their own copy of this; it is pulled out here
// because the new ones all need the same three things, and need them to be
// honest:
//
//  1. The real module from index.html (or speaker.html / agreement.html),
//     run with stubs only for Supabase and the DOM.
//  2. A Supabase stub that RECORDS every call — table, method, payload,
//     filters — so a test can assert on what would have been written, not
//     just on what was drawn.
//  3. Click wiring that reads the rendered markup. querySelectorAll("[data-x]")
//     returns one element per data-x attribute that is actually in the HTML,
//     carrying that tag's real attributes. A handler with no markup behind it
//     — the bug this project has shipped twice — has nothing to fire on.
//
// Everything runs in this process's global scope, as the older tests do, so
// load one page per test file.
const fs=require('fs'),path=require('path'),vm=require('vm');
const ROOT=path.join(__dirname,'..','..');

function moduleOf(file){
  return fs.readFileSync(path.isAbsolute(file)?file:path.join(ROOT,file),'utf8')
    .split('<script type="module">')[1].split('</script>')[0];
}

/* ---------- Supabase, recorded ---------- */
const calls=[];
let replyFn=null;
function query(table){
  const call={table,ops:[],kind:'select',payload:null};
  calls.push(call);
  const o={};
  ['select','order','eq','neq','limit','in','is','gte','lte','gt','lt','match','not','or','filter']
    .forEach(m=>o[m]=(...a)=>{call.ops.push([m,a]); return o;});
  ['single','maybeSingle'].forEach(m=>o[m]=()=>{call.single=true; return o;});
  ['insert','update','upsert','delete'].forEach(m=>o[m]=(...a)=>{
    call.ops.push([m,a]); call.kind=m; call.payload=a[0]; call.opts=a[1]; return o;});
  o.then=(res,rej)=>Promise.resolve(reply(call)).then(res,rej);
  return o;
}
function reply(call){
  const r=replyFn&&replyFn(call);
  if(r) return r;
  if(call.kind==='select') return {data:call.single?null:[],error:null};
  return {data:call.single?{id:'new-id'}:[{id:'new-id'}],error:null};
}
const rpcCalls=[];
const sb={
  auth:{onAuthStateChange(){},getSession:async()=>({data:{}}),signOut:async()=>({})},
  from:t=>query(t),
  rpc:async(name,args)=>{ rpcCalls.push({name,args});
    const r=replyFn&&replyFn({rpc:name,args}); return r||{data:{ok:true},error:null}; }
};

/* ---------- the DOM, as far as these pages touch it ---------- */
const listeners=[];          // { id, ev, fn } for getElementById(...).addEventListener
const byAttr=[];             // { attrs, ev, fn } for elements found by querySelectorAll
const st={};
function attrsOf(tag){
  const a={}; const re=/([a-zA-Z_:][-a-zA-Z0-9_:.]*)(?:="([^"]*)")?/g; let m;
  tag=tag.replace(/^<\w+/,'').replace(/\/?>$/,'');
  while((m=re.exec(tag))) a[m[1]]=m[2]===undefined?'':m[2]
    .replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&amp;/g,'&');
  return a;
}
function mkEl(id,attrs){
  attrs=attrs||{};
  const cls=(attrs.class||'').split(/\s+/);
  return { id, innerHTML:'', textContent:'', className:attrs.class||'',
    value: attrs.value!==undefined ? attrs.value : '', checked:'checked' in attrs,
    hidden:true, disabled:false, files:null, style:{}, dataset:{},
    selectionStart:0, selectionEnd:0,
    classList:{contains:c=>cls.includes(c),add(){},remove(){},toggle(){}},
    getAttribute:k=>k in attrs?attrs[k]:null, setAttribute(){},
    addEventListener:(ev,fn)=> id ? listeners.push({id,ev,fn}) : byAttr.push({attrs,ev,fn,el:null}),
    querySelectorAll:()=>[], querySelector:()=>null, appendChild(){}, click(){},
    scrollIntoView(){}, focus(){ global.__focused=id; }, setSelectionRange(){}, remove(){},
    getContext:()=>null, toBlob:(f)=>f(null) };
}
function app(){
  const a=mkEl('app');
  a.querySelectorAll=sel=>{
    const m=/^\[data-([a-z0-9-]+)\]$/.exec(sel.trim());
    if(!m) return [];
    const name='data-'+m[1], out=[];
    const re=new RegExp('<[a-zA-Z][^>]*\\s'+name+'(="[^"]*")?[^>]*>','g'); let t;
    while((t=re.exec(a.innerHTML))){
      const attrs=attrsOf(t[0]); const el=mkEl(null,attrs);
      el.addEventListener=(ev,fn)=>byAttr.push({attrs,ev,fn,el});
      out.push(el);
    }
    return out;
  };
  return a;
}

function installDom(href){
  global.__a=app();
  // getElementById hands back the element the page rendered with that id,
  // carrying its real attributes (data-*, value, checked), and keeps any
  // value a test has typed into it.
  const byId=i=>{
    const el=(st[i]=st[i]||mkEl(i));
    const t=new RegExp('<[a-zA-Z][^>]*\\sid="'+i.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'"[^>]*>').exec(global.__a.innerHTML);
    if(t){ const a=attrsOf(t[0]); el.getAttribute=k=>k in a?a[k]:null;
      if(!el.__typed){ if(a.value!==undefined) el.value=a.value; el.checked='checked' in a; } }
    return el;
  };
  global.document={getElementById:byId,querySelectorAll:()=>[],
    querySelector:()=>null,createElement:t=>mkEl(null,{}),body:{appendChild(){}},
    activeElement:null};
  global.window={scrollTo(){},scrollY:0,open:()=>null,addEventListener(){},print(){},
    ClipboardItem:null,prompt:()=>null};
  global.location={href:href||'https://docket.nacba.org/',hash:'',search:''};
  global.window.location=global.location;
  const store={};
  global.localStorage={getItem:k=>(k in store?store[k]:null),setItem:(k,v)=>{store[k]=String(v)},
    removeItem:k=>{delete store[k]}};
  global.__store=store;
  global.setTimeout=(f)=>0; global.clearTimeout=()=>{};
  // Node 22 has a read-only global navigator; plain assignment is ignored.
  Object.defineProperty(global,'navigator',{configurable:true,writable:true,
    value:{clipboard:{writeText:async t=>{global.__clip=t;}}}});
  global.confirm=()=>true; global.prompt=()=>null;
  global.URL=Object.assign(URL,{createObjectURL:()=>'blob:x',revokeObjectURL(){}});
  global.Blob=global.Blob||function(parts,o){this.parts=parts;this.type=o&&o.type;};
}

/* ---------- loading a page ---------- */
function prep(src){
  return src.replace(/^import .*$/m,'')
    .replace(/^const sb =.*$/m,'var sb=global.__sb;')
    .replace(/^const app = .*$/m,'var app=global.__a;')
    .replace(/^const /gm,'var ').replace(/^let /gm,'var ').replace(/^async function /gm,'async function ');
}

function loadApp(){
  installDom();
  global.__sb=sb;
  let s=prep(moduleOf('index.html'));
  s=s.replace(/\nboot\(\);\s*$/,'\n');           // no real sign-in
  vm.runInThisContext(s);
}

function loadPage(file, tokVar){
  installDom('https://docket.nacba.org/'+path.basename(file)+'?k='+'t'.repeat(24));
  global.location.search='?k='+'t'.repeat(24);
  global.__sb=sb;
  let s=prep(moduleOf(file));
  // drop the bootstrap IIFE (the LAST one; earlier functions use the same shape)
  const i=s.lastIndexOf('(async function () {'); if(i>=0) s=s.slice(0,i);
  vm.runInThisContext(s);
  global.tok='t'.repeat(24);
}

/* ---------- driving it ---------- */
const html=()=>global.__a.innerHTML;
function fire(attr,value,ev,extra){
  ev=ev||'click';
  const hits=byAttr.filter(h=>h.ev===ev && attr in h.attrs && (value===undefined||h.attrs[attr]===String(value)));
  if(!hits.length) return false;
  const h=hits[hits.length-1];
  if(extra && h.el) Object.assign(h.el,extra);
  h.fn({stopPropagation(){},preventDefault(){},target:h.el||{}});
  return true;
}
function fireId(id,ev,extra){
  const hits=listeners.filter(l=>l.id===id && l.ev===(ev||'click'));
  if(!hits.length) return false;
  hits[hits.length-1].fn(Object.assign({preventDefault(){},stopPropagation(){},target:st[id]||{},key:''},extra||{}));
  return true;
}
const clearWiring=()=>{ listeners.length=0; byAttr.length=0; };
const tick=()=>new Promise(r=>setImmediate(r));
// Cut one element out of the page, so an assertion cannot be satisfied by
// something elsewhere on it.
function slice(h,open,close){
  const i=h.indexOf(open); if(i<0) return '';
  const j=h.indexOf(close,i); return j<0 ? h.slice(i) : h.slice(i,j+close.length);
}
// Everything inside the element whose opening tag contains `marker`,
// matched by nesting depth, so nested <div>s do not cut it short.
function block(h,marker){
  const i=h.indexOf(marker); if(i<0) return '';
  const start=h.lastIndexOf('<',i); const tag=/^<(\w+)/.exec(h.slice(start))[1];
  const re=new RegExp('<'+tag+'\\b|</'+tag+'>','g'); re.lastIndex=start; let d=0,m;
  while((m=re.exec(h))){ if(m[0][1]==='/'){ d--; if(d===0) return h.slice(start,m.index+m[0].length);} else d++; }
  return h.slice(start);
}

let fails=0;
const ok=(n,c,extra)=>{console.log((c?'    ok   ':'    FAIL ')+n+(!c&&extra?'\n           '+String(extra).slice(0,300):'')); if(!c)fails++;};
const done=()=>{console.log(fails?'\n'+fails+' FAILED':'\nall passed'); process.exit(fails?1:0);};

// Put a value in a form field, the way a person typing would.
const setVal=(id,v,extra)=>{ const el=(st[id]=st[id]||mkEl(id)); el.value=v; el.__typed=true; if(extra) Object.assign(el,extra); return el; };

module.exports={setVal,mkEl,loadApp,loadPage,html,fire,fireId,clearWiring,tick,slice,block,ok,done,
  calls,rpcCalls,st,listeners,byAttr,setReply:f=>{replyFn=f;},ROOT,moduleOf,
  src:f=>fs.readFileSync(path.join(ROOT,f),'utf8')};
