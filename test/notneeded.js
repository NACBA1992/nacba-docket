// 2.4 — marking a single deliverable "not needed", with a short reason.
//
// It must leave the counts (N of M, the package gap, the tier) and show as
// such. The reason is required: blank and Cancel both write nothing.
const H=require('./lib/harness');
const {ok,html,block,fire,clearWiring,calls}=H;
H.loadApp();
todayUTC=()=>new Date(Date.UTC(2026,10,30));

const dl=(id,it,o)=>Object.assign({id:id+'-'+it,item:it,received:false},o||{});
const P=[{id:'p1',slug:'a',event_date:'2026-12-20',kind:'paid',title:'Judicial Panel',description:'d',note:'',archived:false,tasks:[],
  program_speakers:[
    {id:'a',topic:'',confirmation:'confirmed',sort_order:0,speakers:{id:'s1',full_name:'Avery Brooks'},
     deliverables:[dl('a','agreement',{received:true}),dl('a','bio'),dl('a','headshot',{received:true}),dl('a','outline'),dl('a','powerpoint')]},
    {id:'b',topic:'',confirmation:'confirmed',sort_order:1,speakers:{id:'s2',full_name:'Hon. Blair Chen'},
     deliverables:[dl('b','agreement',{received:true}),dl('b','bio'),
                   dl('b','headshot',{not_needed:true,not_needed_reason:'Judge: no photos',not_needed_by:'coord@example.org'}),
                   dl('b','outline'),dl('b','powerpoint')]}]}];
const world=()=>{ programs=JSON.parse(JSON.stringify(P)); roster=[]; links={}; uploads={}; categories=[]; progCats={}; spkCats={};
  metrics={}; runSheet={}; progPeople={}; history=[]; bios={}; delivTypes=DELIV_TYPES_DEFAULT.map(t=>({...t}));
  team=[{email:'coord@example.org',full_name:'Casey Coordinator'}]; session={user:{email:'coord@example.org'}}; myEmail='coord@example.org'; };
const card=(h,label,name)=>{ const r=h.indexOf('<div class="sub-row"><div class="sub-head"><div><div class="sp-name">'+name); const seg=H.block(h.slice(r),'class="sub-row');
  const i=seg.indexOf('<div class="sub-it-label">'+label); return i<0?'':H.block(seg.slice(seg.lastIndexOf('<div class="sub-item',i)),'class="sub-item'); };

world();
console.log('the counts:');
const hs=programDeliverables(programs[0]).find(d=>d.item==='headshot');
ok('a headshot not needed leaves the count: 1 of 1, not 1 of 2', hs.done===1 && hs.total===1 && hs.tier==='complete');
ok('and nobody is chasing the judge for it', !hs.missing.includes('Hon. Blair Chen'));
ok('it is not "outstanding" either', (todayUTC=()=>new Date(Date.UTC(2026,11,10)), packageGap(programs[0]))===4);  // 2 bios + outline + slides
todayUTC=()=>new Date(Date.UTC(2026,10,30));
programs[0].program_speakers.forEach(ps=>ps.deliverables.find(d=>d.item==='powerpoint').not_needed=true);
const ppt=programDeliverables(programs[0]).find(d=>d.item==='powerpoint');
ok('every row of a type not needed: the type reads Not needed', ppt.tier==='na' && ppt.total===0);

(async()=>{
  console.log('\nthe program page:');
  world(); clearWiring(); view={name:'detail',id:'p1',tab:'upcoming',edit:false,editSpeaker:null}; render();
  let h=html();
  const judge=card(h,'Headshot','Hon. Blair Chen');
  ok('shows as not needed, with its reason and who said so', /chip">not needed/.test(judge) && /Judge: no photos · Casey Coordinator/.test(judge));
  ok('with a way back', /data-nnundo="b-headshot"/.test(judge));
  ok('and the speaker\'s count leaves it out', /Hon. Blair Chen<\/div><div class="sp-meta">1 of 4 in hand · 1 not needed/.test(h));
  ok('an open item offers "Not needed…"', /data-nn="a-bio"/.test(card(h,'Bio','Avery Brooks')));
  ok('a received one does not', !/data-nn=/.test(card(h,'Agreement','Avery Brooks')));
  ok('the package grid says n/a, with the reason on hover', /<span class="pk-nn" title="Not needed: Judge: no photos">n\/a</.test(h));

  global.window.prompt=()=>'  Already covered by the program outline  ';
  calls.length=0; fire('data-nn','a-bio'); await H.tick(); await H.tick();
  let up=calls.find(c=>c.table==='deliverables'&&c.kind==='update');
  ok('marking it writes not needed and the reason, trimmed, to that one row',
     up && up.payload.not_needed===true && up.payload.not_needed_reason==='Already covered by the program outline' &&
     up.ops.some(o=>o[0]==='in'&&o[1][1].join()==='a-bio'), JSON.stringify(up));
  world(); clearWiring(); render();
  global.window.prompt=()=>'   '; calls.length=0; fire('data-nn','a-bio'); await H.tick();
  ok('a blank reason writes nothing', !calls.some(c=>c.kind==='update'));
  global.window.prompt=()=>null; calls.length=0; fire('data-nn','a-bio'); await H.tick();
  ok('nor does Cancel', !calls.some(c=>c.kind==='update'));

  world(); clearWiring(); render(); calls.length=0; fire('data-nnundo','b-headshot'); await H.tick(); await H.tick();
  up=calls.find(c=>c.table==='deliverables'&&c.kind==='update');
  ok('"needed after all" clears it', up && up.payload.not_needed===false);

  world(); clearWiring(); render();
  const panel=block(html(),'id="deadlines-panel"');
  ok('a per-program type can be marked not needed for the whole program', /data-nnprog="p1\|powerpoint"/.test(panel));
  global.window.prompt=()=>'Judges do not use slides'; calls.length=0; fire('data-nnprog','p1|powerpoint'); await H.tick(); await H.tick();
  up=calls.find(c=>c.table==='deliverables'&&c.kind==='update');
  ok('which marks every open row of it', up && up.ops.some(o=>o[0]==='in'&&o[1][1].sort().join()==='a-powerpoint,b-powerpoint'));

  console.log('\nelsewhere:');
  world(); clearWiring(); view={name:'season',tab:'dashboard',id:null}; render();
  ok('the dashboard\'s N of M leaves it out', /data-dashopen="p1"[\s\S]*?3 of 7 complete/.test(block(html(),'id="dash-progs"')));
  H.done();
})();
