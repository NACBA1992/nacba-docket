// 3.3 — the import tool, built and not run.
//
// What matters is the order of events: opening the screen only READS
// (import_profiles_preview); nothing is written until Copy is pressed AND
// the confirm is answered yes; and exactly the ticked items are sent. The
// database half — only empty fields filled, re-checked at copy time, Word
// files left for a person — is in migrations.js.
const H=require('./lib/harness');
const {ok,html,block,fire,fireId,clearWiring,rpcCalls,calls}=H;
H.loadApp();
todayUTC=()=>new Date(Date.UTC(2026,10,30));

const ITEMS=[
  {key:'u:1',kind:'headshot',source:'upload',speaker:'Old Timer',program:'Spring 2024',event_date:'2024-04-04',upload_id:'1',filename:'me.jpg',size_bytes:5000,format:'image/jpeg',ok:true,reason:''},
  {key:'u:2',kind:'bio',source:'upload',speaker:'Old Timer',program:'Spring 2024',event_date:'2024-04-04',upload_id:'2',filename:'bio.txt',size_bytes:40,excerpt:'Old Timer has spoken since 1999.',ok:true,reason:''},
  {key:'u:3',kind:'bio',source:'upload',speaker:'Other Person',program:'Spring 2024',event_date:'2024-04-04',upload_id:'3',filename:'Bio.docx',size_bytes:9000,ok:false,reason:'A DOCX file cannot be read here — download it and paste the text into the profile'},
  {key:'p:4',kind:'bio',source:'program_bio',speaker:'Third Person',program:'Fall 2025',event_date:'2025-10-10',excerpt:'Written for the fall.',ok:true,reason:''}];
const world=()=>{ programs=[]; roster=[]; links={}; uploads={}; team=[]; categories=[]; progCats={}; spkCats={}; metrics={};
  runSheet={}; progPeople={}; history=[]; bios={}; session={user:{email:'coord@example.org'}}; busy=false; };

(async()=>{
  world(); clearWiring(); view={name:'season',tab:'roster',speakerId:null,q:''}; render();
  ok('Speakers offers it', /id="imp-open">Import from past programs/.test(html()));
  H.setReply(c=>c.rpc==='import_profiles_preview' ? {data:{ok:true,items:ITEMS},error:null} : null);
  rpcCalls.length=0; calls.length=0;
  fireId('imp-open'); await H.tick(); await H.tick();
  let h=html();
  console.log('the preview:');
  ok('opening it only reads', rpcCalls.map(r=>r.name).join()==='import_profiles_preview' && !calls.some(c=>c.kind!=='select'));
  ok('every proposed copy is listed', ['me.jpg','bio.txt','Bio.docx','bio written for that program'].every(t=>h.includes(t)));
  ok('the usable ones are ticked to start with', /data-imp="u:1" checked/.test(h) && /data-imp="u:2" checked/.test(h) && /data-imp="p:4" checked/.test(h));
  ok('the Word file has no box, and says what to do instead', !/data-imp="u:3"/.test(h) && /download it and paste/.test(h) && /data-dl="3"/.test(h));
  ok('a bio shows an excerpt to judge it by', /Old Timer has spoken since 1999/.test(h));
  ok('the button counts what will be copied', /id="imp-go">Copy 3 items into profiles/.test(h));
  fire('data-imp','u:2','change',{checked:false});
  ok('unticking one changes the count', /id="imp-go">Copy 2 items into profiles/.test(html()));

  console.log('\nthe copy:');
  let asked=''; global.confirm=m=>{asked=m; return false;};
  rpcCalls.length=0; fireId('imp-go'); await H.tick();
  ok('asks first', /Copy 2 items into speaker profiles/.test(asked));
  ok('and a No sends nothing', !rpcCalls.some(r=>r.name==='import_profiles_apply'));
  global.confirm=()=>true;
  H.setReply(c=>c.rpc==='import_profiles_apply' ? {data:{ok:true,copied:2,skipped:[]},error:null}
    : c.rpc==='import_profiles_preview' ? {data:{ok:true,items:[]},error:null} : null);
  rpcCalls.length=0; fireId('imp-go'); for(let i=0;i<6;i++) await H.tick();
  const r=rpcCalls.find(x=>x.name==='import_profiles_apply');
  ok('a Yes sends exactly the ticked items', r && r.args.p_keys.join()==='u:1,p:4', JSON.stringify(r&&r.args));
  ok('and says what was copied', /Copied 2 items/.test(html()));
  ok('then shows there is nothing left to import', /Nothing to import/.test(html()));
  H.setReply(null);
  H.done();
})();
