// 1.3 — an upload marks the deliverable received; reviewing is separate;
// the "new submissions" count clears once a program's page is opened.
//
// The fixture has one item of each kind the panel must tell apart:
//   outline     uploaded, and the database ticked it (the new normal)
//   powerpoint  uploaded before this build, box never ticked (legacy)
//   agreement   ticked by hand, nothing in the portal
//   bio         nothing at all
const H=require('./lib/harness');
const {ok,html,block,fire,fireId,clearWiring,calls}=H;
H.loadApp();
todayUTC=()=>new Date(Date.UTC(2026,10,30));

const ps={id:'ps1',topic:'',confirmation:'confirmed',sort_order:0,
  speakers:{id:'s1',full_name:'Pat Example',email:'pat@example.org'},
  deliverables:[
    {id:'d-out',item:'outline',received:true,received_via:'upload',reviewed:false},
    {id:'d-ppt',item:'powerpoint',received:false,received_via:''},
    {id:'d-agr',item:'agreement',received:true,received_via:'staff'},
    {id:'d-bio',item:'bio',received:false},
    {id:'d-hs',item:'headshot',received:false}]};
const P=[{id:'p1',slug:'x',event_date:'2026-12-10',kind:'paid',title:'Means Test Update',
  description:'d',note:'',archived:false,program_speakers:[ps],tasks:[]}];
const world=()=>{ programs=P; roster=[ps.speakers]; links={}; team=[{email:'coord@example.org',full_name:'Casey Coordinator',role:'admin'}];
  uploads={ps1:[{id:'u1',program_speaker_id:'ps1',kind:'outline',filename:'outline.pdf',size_bytes:2000,uploaded_at:'2026-11-28T10:00:00Z'},
                {id:'u2',program_speaker_id:'ps1',kind:'powerpoint',filename:'deck.pptx',size_bytes:9000,uploaded_at:'2026-11-01T10:00:00Z'}]};
  categories=[]; progCats={}; spkCats={}; metrics={}; runSheet={}; progPeople={}; history=[]; bios={};
  session={user:{email:'coord@example.org'}}; myEmail='coord@example.org'; };
const card=(h,label)=>{ const i=h.indexOf('<div class="sub-it-label">'+label);
  return i<0 ? '' : H.block(h.slice(h.lastIndexOf('<div class="sub-item',i)),'class="sub-item'); };

world();
console.log('what the database is told, and what it says back:');
const subs=submissions(ps), by=k=>subs.find(x=>x.item===k);
ok('an upload the database ticked is received', by('outline').received && !by('outline').legacy);
ok('an upload from before the build counts as received too', by('powerpoint').received && by('powerpoint').legacy);
ok('a box ticked by hand with nothing behind it is received', by('agreement').received && !by('agreement').legacy);
ok('nothing is nothing', !by('bio').received);
ok('a received item is not outstanding, so it leaves Needs attention',
   (todayUTC=()=>new Date(Date.UTC(2026,11,1)), packageGap(P[0])===2));   // bio and headshot only
todayUTC=()=>new Date(Date.UTC(2026,10,30));

console.log('\nthe program page:');
clearWiring(); view={name:'detail',id:'p1',tab:'upcoming',edit:false,editSpeaker:null}; render();
let h=html();
ok('the uploaded outline says received', card(h,'Outline').includes('✓ received'), card(h,'Outline'));
ok('with a separate Reviewed tick, unticked', /data-review="d-out"(?![^>]*checked)/.test(card(h,'Outline')));
ok('nothing that has not arrived offers a review', !card(h,'Bio').includes('data-review'));
ok('the old upload says when it came', card(h,'PowerPoint').includes('sent before receipts were automatic'));
ok('no item is called "unticked" any more', !/untick/.test(h));
const bar=block(h,'id="sub-recv"');
ok('one click records the old uploads', /data-ids="d-ppt"/.test(bar));

(async()=>{
  calls.length=0; fireId('sub-recv'); await H.tick(); await H.tick();
  const up=calls.find(c=>c.table==='deliverables'&&c.kind==='update');
  ok('…and it writes exactly those rows as received',
     up && up.payload.received===true && up.ops.some(o=>o[0]==='in'&&o[1][1].join()==='d-ppt'), JSON.stringify(up));

  world(); clearWiring(); render(); calls.length=0;
  fire('data-review','d-out','change',{checked:true}); await H.tick(); await H.tick();
  const rv=calls.find(c=>c.table==='deliverables'&&c.kind==='update');
  ok('ticking Reviewed writes reviewed, and nothing about received',
     rv && rv.payload.reviewed===true && !('received' in rv.payload), JSON.stringify(rv&&rv.payload));

  console.log('\n"new submissions" clears once the program is opened:');
  world(); for(const k in global.__store) delete global.__store[k]; seenAtOpen={};
  clearWiring(); view={name:'season',tab:'upcoming',id:null,cat:null}; layout='cards'; render();
  ok('before: the season counts both arrivals', newSubmissions(programs).length===2 &&
     /2 new submissions/.test(html()));
  fire('data-open','p1');
  ok('after opening the program, the season count is clear', newSubmissions(programs).length===0);
  ok('but this visit still shows what was new', /chip-new/.test(html()));
  view={name:'season',tab:'upcoming',id:null,cat:null}; render();
  ok('and back on the season, nothing is announced', !/new submissions? since/.test(html()));

  const src=H.src('index.html');
  ok('the new deliverable columns are read in their own query',
     /sb\.from\("deliverables"\)\.select\("id, received_via, reviewed/.test(src));
  ok('the README no longer says uploads never mark received',
     !/Uploading does \*\*not\*\* mark a deliverable received/.test(H.src('README.md')));
  H.done();
})();
