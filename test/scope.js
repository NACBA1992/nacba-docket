// 2.3 — per speaker or per program, editable per deliverable type.
//
// The decision: agreement, biography and headshot are owed by every speaker;
// the outline and slide deck once per program, complete when any one speaker
// sends it. The test flips a type both ways and checks the counts move with
// it — the same rows, read differently — and that the setting is what is
// written when the select changes.
const H=require('./lib/harness');
const {ok,html,block,fire,clearWiring,calls}=H;
H.loadApp();
todayUTC=()=>new Date(Date.UTC(2026,10,30));

const sp=(id,name,on)=>({id,topic:'',confirmation:'confirmed',sort_order:0,speakers:{id:'s'+id,full_name:name},
  deliverables:['agreement','bio','headshot','outline','powerpoint'].map(it=>({id:id+'-'+it,item:it,received:on.includes(it)}))});
const P=[{id:'p1',slug:'a',event_date:'2027-01-20',kind:'paid',title:'Panel Of Three',description:'d',note:'',archived:false,
  program_speakers:[sp('a','Avery Brooks',['outline','bio']),sp('b','Blair Chen',['bio']),sp('c','Casey Diaz',[])],tasks:[]}];
const world=()=>{ programs=P; roster=[]; links={}; uploads={}; team=[]; categories=[]; progCats={}; spkCats={};
  metrics={}; runSheet={}; progPeople={}; history=[]; bios={}; roleDefaults=[]; session={user:{email:'coord@example.org'}}; };
const get=k=>programDeliverables(P[0]).find(d=>d.item===k);

world(); delivTypes=DELIV_TYPES_DEFAULT.map(t=>({...t}));
console.log('the defaults:');
ok('agreement, bio and headshot are per speaker', ['agreement','bio','headshot'].every(k=>get(k).type.scope==='speaker'));
ok('outline and slides are per program', ['outline','powerpoint'].every(k=>get(k).type.scope==='program'));
ok('one speaker\'s outline completes it for the program', get('outline').done===1 && get('outline').total===1 && get('outline').tier==='complete');
ok('bios are counted speaker by speaker', get('bio').done===2 && get('bio').total===3 && get('bio').missing.join()==='Casey Diaz');

console.log('\nswitched the other way, the same rows count differently:');
delivTypes=DELIV_TYPES_DEFAULT.map(t=>({...t,scope:t.item==='outline'?'speaker':t.item==='bio'?'program':t.scope}));
ok('outline per speaker: 1 of 3', get('outline').done===1 && get('outline').total===3);
ok('bio per program: complete', get('bio').tier==='complete');
delivTypes=DELIV_TYPES_DEFAULT.map(t=>({...t}));

console.log('\nthe setting:');
world(); clearWiring(); view={name:'season',tab:'defaults'}; render();
const panel=block(html(),'id="scope-panel"');
ok('every type is listed with its due offset', ['Speaker agreement','Biography','Headshot','Webinar outline','Slide deck'].every(l=>panel.includes(l)) && panel.includes('T−35'));
ok('each has a per speaker / per program choice, set to the current value',
   /data-scope="outline"[^>]*>[\s\S]*?value="program" selected/.test(panel) && /data-scope="bio"[^>]*>[\s\S]*?value="speaker" selected/.test(panel));
(async()=>{
  calls.length=0; fire('data-scope','outline','change',{value:'speaker'}); await H.tick(); await H.tick();
  const up=calls.find(c=>c.table==='deliverable_types');
  ok('changing it updates that type\'s scope — an update, since RLS allows no insert here',
     up && up.kind==='update' && up.payload.scope==='speaker' && up.ops.some(o=>o[0]==='eq'&&o[1][0]==='item'&&o[1][1]==='outline'));
  calls.length=0; fire('data-scope','bio','change',{value:'nonsense'}); await H.tick(); await H.tick();
  ok('anything but "program" is written as per speaker', calls.find(c=>c.table==='deliverable_types').payload.scope==='speaker');

  world(); clearWiring(); view={name:'detail',id:'p1',tab:'upcoming',edit:false,editSpeaker:null}; render();
  ok('the program page\'s package grid marks the per-program columns',
     /<th>Outline<span class="pk-scope">one per program<\/span><\/th>/.test(html()) && !/<th>Bio<span class="pk-scope">/.test(html()));
  ok('and the Deadlines panel says so', /Webinar outline <span class="sp-meta">one per program/.test(block(html(),'id="deadlines-panel"')));
  ok('the setting is read in its own query', /sb\.from\("deliverable_types"\)\.select\("item, scope/.test(H.src('index.html')));
  H.done();
})();
