// 3.2 — a biography for one program, on the staff side.
//
// The rule that matters: a program bio never overwrites the default. So
// besides checking what is shown and copied, the save is read back to prove
// that nothing is written to speakers.bio — only to the booking.
const H=require('./lib/harness');
const {ok,html,block,fire,fireId,clearWiring,calls,rpcCalls,setVal}=H;
H.loadApp();
todayUTC=()=>new Date(Date.UTC(2026,10,30));

const mk=o=>Object.assign({id:'ps1',topic:'Means test',confirmation:'confirmed',sort_order:0,deliverables:[{id:'d1',item:'bio',received:true}],
  speakers:{id:'s1',full_name:'Avery Brooks',preferred_title:'',firm:'',email:'',phone:'',address:'',pronunciation:'',headshot_location:'',bio_location:'',speaker_type:''},
  bio_mode:'program',program_bio:'Avery, for this audience, has run 400 means tests.',program_bio_short:'Avery runs means tests.',program_bio_at:'2026-11-29T10:00:00Z'},o||{});
const world=ps=>{ programs=[{id:'p1',slug:'a',event_date:'2027-01-10',kind:'paid',title:'Means Test Clinic',description:'d',note:'',archived:false,
    program_speakers:[ps],tasks:[]}];
  roster=[ps.speakers]; links={}; uploads={}; team=[]; categories=[]; progCats={}; spkCats={}; metrics={}; runSheet={}; progPeople={}; history=[];
  bios={s1:{id:'s1',bio:'Avery Brooks is a debtor attorney.',bio_short:'Default short.',bio_updated_at:'2026-01-01T00:00:00Z',bio_updated_by:'speaker'}};
  session={user:{email:'coord@example.org'}}; busy=false; };

(async()=>{
  console.log('a booking with its own bio:');
  world(mk());
  const sub=submissions(programs[0].program_speakers[0]).find(x=>x.item==='bio');
  ok('the program\'s bio is what counts for this program', /written for this program/.test(sub.how));
  ok('copying the short bio from this program copies the program\'s one', bioText('s1','short','ps1')==='Avery runs means tests.');
  ok('the profile copy is still the default', bioText('s1','short')==='Default short.');
  clearWiring(); view={name:'detail',id:'p1',tab:'upcoming',edit:false,editSpeaker:null}; render();
  ok('the program page says so', /own bio for this program/.test(html()));
  ok('and its copy buttons carry the booking', /data-bio="s1" data-which="short" data-ps="ps1"/.test(html()));
  global.__clip=''; fire('data-bio','s1'); await H.tick();
  ok('so a click copies the program\'s bio, not the default', /means tests/.test(global.__clip) && !/debtor attorney|Default short/.test(global.__clip), global.__clip);

  console.log('\nediting it from the speaker\'s row:');
  world(mk({bio_mode:'default',program_bio:'',program_bio_short:''}));
  clearWiring(); view={name:'detail',id:'p1',tab:'upcoming',edit:false,editSpeaker:'ps1'}; render();
  ok('the form offers default or a program bio', /id="es-biomode"/.test(html()) && /id="es-pbio-short"/.test(html()));
  ok('and says the default is never changed from here', /never changed from here/.test(html()));
  setVal('es-name','Avery Brooks'); setVal('es-topic','Means test'); setVal('es-biomode','program');
  setVal('es-pbio-short','For the clinic.'); setVal('es-pbio-full','For the clinic, at length.');
  calls.length=0; rpcCalls.length=0;
  await saveSpeaker('s1','ps1');
  const bk=calls.find(c=>c.table==='program_speakers'&&c.kind==='update');
  ok('it is saved on the booking', bk && bk.payload.bio_mode==='program' && bk.payload.program_bio_short==='For the clinic.' && !!bk.payload.program_bio_at, JSON.stringify(bk&&bk.payload));
  const sp=calls.find(c=>c.table==='speakers'&&c.kind==='update');
  ok('and nothing about the bio is written to the speaker\'s profile',
     sp && !('bio' in sp.payload) && !('bio_short' in sp.payload) && !rpcCalls.some(r=>/save_bio/.test(r.name)));

  world(mk({bio_mode:'default',program_bio:'',program_bio_short:''}));
  clearWiring(); view={name:'detail',id:'p1',tab:'upcoming',edit:false,editSpeaker:'ps1'}; render();
  setVal('es-name','Avery Brooks'); setVal('es-biomode','program'); setVal('es-pbio-short',''); setVal('es-pbio-full','  ');
  calls.length=0; await saveSpeaker('s1','ps1');
  ok('"a program bio" with nothing in it saves nothing', !calls.some(c=>c.kind==='update'));

  world(mk({bio_mode:undefined,program_bio:undefined,program_bio_short:undefined}));
  delete programs[0].program_speakers[0].bio_mode;
  clearWiring(); view={name:'detail',id:'p1',tab:'upcoming',edit:false,editSpeaker:'ps1'}; render();
  ok('against an older database the fields are not offered', !/id="es-biomode"/.test(html()));
  setVal('es-name','Avery Brooks'); calls.length=0; await saveSpeaker('s1','ps1');
  ok('and are not sent', !('bio_mode' in (calls.find(c=>c.table==='program_speakers')||{payload:{}}).payload));
  H.done();
})();
