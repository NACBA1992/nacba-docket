// 1.1 — how long a program runs.
//
// The build plan's own test: "Done when a 240 minute program says 4 hours in
// its invitation." So the invitation is generated for real (emailParts, both
// the plain text and the HTML that gets pasted into Outlook) and read back.
//
// Every page used to type "12:00–1:30" as a literal. The traps are therefore
// (a) a page that still has the literal, which a 90-minute fixture cannot
// catch because the literal is right for 90 minutes — so the fixtures here
// are 240 and 45 minutes — and (b) a form field that renders but whose value
// never reaches the insert, which is why the insert payload is asserted.
const H=require('./lib/harness');
const {ok,html,fireId,block,calls,st,setVal}=H;
H.loadApp();

todayUTC=()=>new Date(Date.UTC(2026,10,30));
const ps={id:'ps1',topic:'',confirmation:'confirmed',sort_order:0,deliverables:[],
  speakers:{id:'s1',full_name:'Pat Example, Esq.',email:'pat@example.org',firm:'',preferred_title:''}};
const prog=o=>Object.assign({id:'p1',slug:'x',event_date:'2027-03-10',kind:'paid',title:'Workshop',
  description:'d',note:'',archived:false,program_speakers:[ps],tasks:[]},o);
const world=list=>{ programs=list; roster=[ps.speakers]; links={}; uploads={}; team=[];
  categories=[]; progCats={}; spkCats={}; metrics={}; runSheet={}; progPeople={}; history=[];
  session={user:{email:'coord@example.org'}}; myEmail='coord@example.org'; };

console.log('the words:');
ok('240 minutes is "4 hours"', lengthLabel(240)==='4 hours');
ok('90 minutes is "1 hour 30 minutes"', lengthLabel(90)==='1 hour 30 minutes');
ok('60 is "1 hour", 45 is "45 minutes"', lengthLabel(60)==='1 hour' && lengthLabel(45)==='45 minutes');
ok('no length on the row reads as 90', minutesOf({})===90 && minutesOf({duration_minutes:null})===90);

console.log('\nthe invitation, the test the plan sets:');
const long=prog({duration_minutes:240});
world([long]);
const inv=emailParts(long, ps);
ok('the plain text says 4 hours', /runs 4 hours/.test(inv.text), inv.text.split('\n').slice(4,9).join(' | '));
ok('and ends at 4:00, not 1:30',
   inv.text.includes('12:00 – 4:00 p.m. Pacific (3:00 – 7:00 p.m. Eastern)') && !inv.text.includes('1:30'));
ok('the pasted HTML says 4 hours too', inv.html.includes('4 hours') && inv.html.includes('12:00 – 4:00 p.m.'));
ok('and has no 1:30 left in it', !inv.html.includes('1:30'));

const dflt=prog({id:'p2'});
const inv90=emailParts(dflt, ps);
ok('a program with no length still reads exactly as before',
   inv90.text.includes('12:00 – 1:30 p.m. Pacific (3:00 – 4:30 p.m. Eastern)'));

const morning=prog({start_time:'10:00:00',duration_minutes:240});
ok('crossing noon says which side of it each end is on',
   emailParts(morning, ps).text.includes('10:00 a.m. – 2:00 p.m. Pacific (1:00 – 5:00 p.m. Eastern)'));

console.log('\non screen:');
world([long]);
view={name:'detail',id:'p1',tab:'upcoming',edit:false,editSpeaker:null,editStats:false};
render();
const head=block(html(),'class="d-date"');
ok('the program page header shows the real end time and the length',
   head.includes('12:00–4:00 PT') && head.includes('4 hours'), head);
view={name:'season',tab:'programs',id:null,edit:false,cat:null}; layout='cards';
render();
const card=block(html(),'class="card');
ok('the card does too', card.includes('12:00–4:00 PT'), card);

console.log('\nthe forms:');
view={name:'detail',id:'p1',tab:'upcoming',edit:true,editSpeaker:null,editStats:false};
render();
ok('editing shows the length', /id="ep-dur"[^>]*value="240"/.test(html()));
view={name:'season',tab:'programs',id:null,creating:true,edit:false};
render();
ok('a new program starts at 90 minutes', /id="np-dur"[^>]*value="90"/.test(html()));

ok('blank means the default', (st['x1']={value:''}, readMinutes('x1')===90));
ok('a word is refused, not turned into 90', (st['x1']={value:'four hours'}, readMinutes('x1')===null));
ok('zero, negative and fractions are refused',
   ['0','-30','90.5'].every(v=>(st['x1']={value:v}, readMinutes('x1')===null)));

(async()=>{
  world([long]);
  view={name:'season',tab:'programs',id:null,creating:true,edit:false};
  render();
  setVal('np-date','2027-04-01'); setVal('np-title','Long one'); setVal('np-dur','240');
  calls.length=0;
  await createProgram();
  const ins=calls.find(c=>c.table==='programs'&&c.kind==='insert');
  ok('the length typed in is what gets inserted', ins && ins.payload.duration_minutes===240,
     JSON.stringify(ins&&ins.payload));

  world([long]);
  view={name:'detail',id:'p1',tab:'upcoming',edit:true,editSpeaker:null,editStats:false};
  render();
  setVal('ep-date','2027-03-10'); setVal('ep-title','Workshop'); setVal('ep-dur','45');
  calls.length=0;
  await saveProgram('p1');
  const up=calls.find(c=>c.table==='programs'&&c.kind==='update');
  ok('and an edit saves it', up && up.payload.duration_minutes===45, JSON.stringify(up&&up.payload));

  setVal('ep-dur','abc'); calls.length=0; view.edit=true;
  await saveProgram('p1');
  ok('a nonsense length saves nothing', !calls.some(c=>c.kind==='update'));

  lengthCol=false; world([long]);
  view={name:'season',tab:'programs',id:null,creating:true,edit:false}; render();
  setVal('np-date','2027-04-01'); setVal('np-title','Long one'); setVal('np-dur','240');
  calls.length=0; await createProgram();
  const old=calls.find(c=>c.table==='programs'&&c.kind==='insert');
  ok('against a database without the column yet, a new program is still created, without a length',
     old && !('duration_minutes' in old.payload) && old.payload.title==='Long one');
  lengthCol=true;

  const src=H.src('index.html');
  ok('loadData asks for the new columns in their own query, so an older database still opens',
     /sb\.from\("programs"\)\.select\("id, start_time, duration_minutes"\)/.test(src));
  ok('no screen still types the old time in', !/12:00\s*[–-]\s*1:30/.test(src));
  ['speaker.html','agreement.html'].forEach(f=>
    ok(f+' has no 12:00–1:30 left either', !/12:00\s*[–-]\s*1:30/.test(H.src(f))));
  H.done();
})();
