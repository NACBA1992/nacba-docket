// 3.5 — vendors, the narrow version: a flag on the person and a list.
//
// Built on the existing `vendor` program kind: someone who presented a
// Sponsored Webinar / Vendor Program and is not flagged is offered for the
// list. Adding a vendor who is already on the roster flags them rather than
// creating a second profile.
const H=require('./lib/harness');
const {ok,html,block,fire,fireId,clearWiring,calls,setVal}=H;
H.loadApp();
todayUTC=()=>new Date(Date.UTC(2026,10,30));

const S=[{id:'v1',full_name:'Val Vendor',firm:'Case Software',email:'val@example.org',phone:'555-0100',is_vendor:true,vendor_note:'Bonanza Week 2026, booth 4'},
         {id:'v2',full_name:'Sam Sponsor',firm:'Credit Counsel Co',email:'sam@example.org',is_vendor:false,vendor_note:''},
         {id:'s3',full_name:'Avery Brooks',firm:'Brooks LLP',email:'avery@example.org',is_vendor:false,vendor_note:''}];
const bk=(id,sid)=>({id,topic:'',confirmation:'confirmed',sort_order:0,deliverables:[],speakers:{id:sid,full_name:S.find(x=>x.id===sid).full_name}});
const P=[{id:'p1',slug:'a',event_date:'2026-09-01',kind:'vendor',title:'Sponsored: Software Tour',description:'d',note:'',archived:false,
          program_speakers:[bk('a','v1'),bk('b','v2')],tasks:[]},
         {id:'p2',slug:'b',event_date:'2026-10-01',kind:'paid',title:'Regular Webinar',description:'d',note:'',archived:false,
          program_speakers:[bk('c','s3')],tasks:[]}];
const world=()=>{ programs=P; roster=S.map(x=>({...x})); links={}; uploads={}; team=[]; categories=[]; progCats={}; spkCats={};
  metrics={}; runSheet={}; progPeople={}; history=[]; bios={}; vendorCols=true; session={user:{email:'coord@example.org'}}; busy=false; };
const show=()=>{ world(); clearWiring(); view={name:'season',tab:'vendors'}; render(); return html(); };

(async()=>{
  console.log('the list:');
  world(); clearWiring(); view={name:'season',tab:'dashboard'}; render();
  ok('it has its own place in the header', /id="vendors-btn">Vendors/.test(html()) && fireId('vendors-btn') && view.tab==='vendors');
  let h=show(); const list=block(h,'id="vendor-list"');
  ok('flagged people are on it, by company', /<b>Case Software<\/b>/.test(list) && /Bonanza Week 2026, booth 4/.test(list));
  ok('with how to reach them', /mailto:val@example.org/.test(list) && /555-0100/.test(list));
  ok('and their sponsored programs, from the existing vendor program type', /1 sponsored program/.test(list));
  ok('others are not', !/Avery Brooks/.test(list) && !/Sam Sponsor/.test(list));
  const sug=block(h,'id="vendor-suggest"');
  ok('a sponsored-program presenter who is not flagged is offered', /Sam Sponsor/.test(sug) && /data-vendon="v2"/.test(sug));
  ok('a regular speaker is not', !/Avery Brooks/.test(sug));

  calls.length=0; fire('data-vendon','v2'); await H.tick(); await H.tick();
  let up=calls.find(c=>c.table==='speakers'&&c.kind==='update');
  ok('"Add to vendors" sets the flag on the person', up && up.payload.is_vendor===true && up.ops.some(o=>o[1][1]==='v2'));
  show(); calls.length=0; fire('data-vendoff','v1'); await H.tick(); await H.tick();
  up=calls.find(c=>c.table==='speakers'&&c.kind==='update');
  ok('and "Remove" clears it, leaving them on the roster', up && up.payload.is_vendor===false && !calls.some(c=>c.kind==='delete'));

  console.log('\nadding a vendor:');
  show(); setVal('vend-name','New Vendor Person'); setVal('vend-firm','Widgets'); setVal('vend-email','nv@example.org');
  calls.length=0; await addVendor();
  const ins=calls.find(c=>c.table==='speakers'&&c.kind==='insert');
  ok('someone new is created already flagged', ins && ins.payload.is_vendor===true && ins.payload.firm==='Widgets');
  show(); setVal('vend-name','Avery Brooks'); setVal('vend-firm',''); setVal('vend-email','');
  calls.length=0; await addVendor();
  ok('someone already on the roster is flagged, not duplicated', !calls.some(c=>c.kind==='insert') &&
     calls.some(c=>c.kind==='update'&&c.payload.is_vendor===true));

  console.log('\ngetting the list out:');
  show(); global.__clip=''; fireId('vend-copy'); await H.tick();
  ok('emails copy in one go', global.__clip==='val@example.org');
  const csv=vendorCsv();
  ok('and a .csv has company, contact, email, phone and note', /^Company,Contact,Email,Phone,Note/.test(csv) &&
     csv.includes('"Case Software","Val Vendor","val@example.org","555-0100","Bonanza Week 2026, booth 4"'));

  console.log('\nthe flag on the person:');
  world(); clearWiring(); view={name:'season',tab:'roster',speakerId:'s3',editRoster:true,q:''}; render();
  ok('the roster edit form has the vendor flag and note', /id="rs-vendor"/.test(html()) && /id="rs-vnote"/.test(html()));
  setVal('rs-name','Avery Brooks'); setVal('rs-vendor','',{checked:true}); setVal('rs-vnote','Sponsors coffee');
  calls.length=0; await saveRosterSpeaker('s3');
  up=calls.find(c=>c.table==='speakers'&&c.kind==='update');
  ok('and saves them', up && up.payload.is_vendor===true && up.payload.vendor_note==='Sponsors coffee');
  vendorCols=false; clearWiring(); render();
  ok('against an older database the flag is not offered', !/id="rs-vendor"/.test(html()));
  H.done();
})();
