// 1.7 — default assignments by role, with the date each takes effect.
//
// The plan's EMC Chair rule is the boundary worth pinning: one person through
// 31 December 2026, another from 1 January 2027, decided by the PROGRAM's
// date rather than today's. The SQL twin, role_default(), is run over the
// same rows in migrations.js and the two are compared case by case.
//
// No real address is written into this repository: the plan's defaults are
// matched to the Team list by first name when someone presses the button.
// So the fixture's team uses invented addresses, and the test asserts the
// insert carries THEM.
const H=require('./lib/harness');
const {ok,html,block,fire,fireId,clearWiring,calls,setVal}=H;
H.loadApp();
todayUTC=()=>new Date(Date.UTC(2026,10,30));

const TEAM=[{email:'deidre@example.org',full_name:'Deidre Example',role:'coordinator'},
            {email:'krista@example.org',full_name:'Krista Example',role:'marketing'},
            {email:'jenny@example.org',full_name:'Jenny Example',role:'emc_chair'},
            {email:'tara@example.org',full_name:'Tara Example',role:'admin'}];
const D=[{id:'r1',role:'coordinator',email:'deidre@example.org',effective_from:'2000-01-01'},
         {id:'r2',role:'marketing',email:'krista@example.org',effective_from:'2000-01-01'},
         {id:'r3',role:'emc_chair',email:'jenny@example.org',effective_from:'2000-01-01'},
         {id:'r4',role:'emc_chair',email:'tara@example.org',effective_from:'2027-01-01'}];
const P=[{id:'p1',slug:'a',event_date:'2026-12-10',kind:'paid',title:'December',description:'d',note:'',archived:false,program_speakers:[],tasks:[]},
         {id:'p2',slug:'b',event_date:'2027-02-10',kind:'paid',title:'February',description:'d',note:'',archived:false,program_speakers:[],tasks:[]}];
const world=o=>{ o=o||{}; team=o.team||TEAM; roleDefaults=o.defaults||D; programs=P;
  progPeople=o.pp||{p1:{coordinator:'deidre@example.org',marketing:'krista@example.org',emc_chair:'jenny@example.org'},p2:{coordinator:'deidre@example.org'}};
  roster=[]; links={}; uploads={}; categories=[]; progCats={}; spkCats={}; metrics={}; runSheet={}; history=[]; bios={};
  session={user:{email:'tara@example.org'}}; busy=false; };
const show=o=>{ world(o); clearWiring(); view={name:'season',tab:'defaults'}; render(); return html(); };

console.log('who a program gets, by its date:');
world();
ok('31 December 2026: the first chair', defaultFor('emc_chair','2026-12-31')==='jenny@example.org');
ok('1 January 2027: the second', defaultFor('emc_chair','2027-01-01')==='tara@example.org');
ok('the coordinator holds across the boundary', defaultFor('coordinator','2027-06-01')==='deidre@example.org');
ok('moderator stays per program: never a default here', !DEFAULT_ROLES.some(r=>r.id==='moderator') && defaultFor('moderator','2027-01-01')==='');

(async()=>{
  console.log('\nthe screen:');
  clearWiring(); world(); view={name:'season',tab:'assign'}; render();
  ok('Assignments links to it', fire('data-defaults','1') && view.tab==='defaults');
  let h=show();
  ok('one block per role, saying who holds it today',
     /EMC Chair<\/div><div class="sp-meta">Today: Jenny Example/.test(h) && /Marketing<\/div><div class="sp-meta">Today: Krista Example/.test(h));
  ok('the change of chair is listed with its date', /From Jan 1, 2027<\/span> <select class="conf" data-dfset="r4"/.test(h));
  ok('no moderator block', !/>Moderator<\/div>/.test(h));

  console.log('\nsetting the plan\'s defaults:');
  h=show({defaults:[]});
  ok('offered while nothing is set', /id="df-plan"/.test(h));
  calls.length=0; fireId('df-plan'); await H.tick(); await H.tick();
  const ins=calls.find(c=>c.table==='role_defaults'&&c.kind==='insert');
  ok('writes four rows, with the Team list\'s addresses', ins && ins.payload.length===4 &&
     ins.payload.map(r=>r.role+'='+r.email+'@'+r.effective_from).join()===
     'coordinator=deidre@example.org@2000-01-01,marketing=krista@example.org@2000-01-01,emc_chair=jenny@example.org@2000-01-01,emc_chair=tara@example.org@2027-01-01',
     JSON.stringify(ins&&ins.payload));
  h=show({defaults:[],team:TEAM.filter(t=>!/krista/.test(t.email))});
  ok('if someone is not on the Team list, it says who, and offers no button',
     !/id="df-plan"/.test(h) && /Krista is not on the Team list/.test(h));
  ok('the plan box is gone once defaults exist', !/id="df-plan"/.test(show()));

  console.log('\nediting:');
  show(); setVal('df-role','marketing'); setVal('df-email','jenny@example.org'); setVal('df-from','2027-07-01');
  calls.length=0; await addDefault();
  const add=calls.find(c=>c.table==='role_defaults'&&c.kind==='insert');
  ok('adding a dated default', add && add.payload.role==='marketing' && add.payload.effective_from==='2027-07-01');
  show(); setVal('df-role','emc_chair'); setVal('df-email','jenny@example.org'); setVal('df-from','2027-01-01');
  calls.length=0; await addDefault();
  ok('a second default for the same role and date is refused', !calls.some(c=>c.kind==='insert'));
  show({defaults:D.filter(d=>d.role!=='coordinator')});
  setVal('df-role','coordinator'); setVal('df-email','tara@example.org'); setVal('df-from','');
  calls.length=0; await addDefault();
  const blank=calls.find(c=>c.table==='role_defaults'&&c.kind==='insert');
  ok('a blank date means from the start', blank && blank.payload.effective_from==='2000-01-01');

  console.log('\nfilling the gaps on upcoming programs:');
  h=show();
  ok('counts only roles that are empty and have a default', /Upcoming programs with a gap<\/span><span>2</.test(h));
  calls.length=0; fireId('df-fill'); await H.tick(); await H.tick();
  const up=calls.find(c=>c.table==='program_people'&&c.kind==='upsert');
  ok('fills exactly those, with the default for each program\'s own date',
     up && up.payload.map(r=>r.program_id+':'+r.role+'='+r.email).sort().join()===
       'p2:emc_chair=tara@example.org,p2:marketing=krista@example.org', JSON.stringify(up&&up.payload));
  ok('and leaves the coordinator already set on p2 alone', !up.payload.some(r=>r.role==='coordinator'));
  H.done();
})();
