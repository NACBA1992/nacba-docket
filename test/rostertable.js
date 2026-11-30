// 1.4 — the roster as a sortable, searchable table, with cards kept as an
// option remembered per browser, and search that actually works.
//
// The search bug was not in the filter at all: typing re-rendered the page
// and threw away the box being typed into, so focus was lost after the first
// letter. So the test types, lets the re-render happen, and asserts the new
// box has the focus back — and separately that "dana whitfield" now finds
// "Dana L. Whitfield, Esq.", which a plain substring match never did.
const H=require('./lib/harness');
const {ok,html,block,fire,fireId,clearWiring,calls,setVal}=H;
H.loadApp();
todayUTC=()=>new Date(Date.UTC(2026,10,30));

const S=[
  {id:'s1',full_name:'Dana L. Whitfield, Esq.',firm:'Whitfield Law',email:'dw@example.org',speaker_type:'debtor_attorney',is_vendor:false,
   address:'1 Main St',headshot_location:'Drive/heads',bio_location:'Drive/bios',preferred_title:'',phone:'',pronunciation:'',notes:''},
  {id:'s2',full_name:'Avery Brooks',firm:'Brooks LLP',email:'ab@example.org',speaker_type:'trustee',is_vendor:false},
  {id:'s3',full_name:'Casey Vendor',firm:'Case Software',email:'cv@example.org',speaker_type:'other',is_vendor:true}];
const booking=(id,sid)=>({id,topic:'',confirmation:'confirmed',sort_order:0,deliverables:[],
  speakers:{id:sid,full_name:S.find(x=>x.id===sid).full_name}});
const P=[{id:'p1',slug:'a',event_date:'2026-10-01',kind:'paid',title:'One',description:'d',note:'',archived:false,
          program_speakers:[booking('a1','s1'),booking('a2','s2')],tasks:[]},
         {id:'p2',slug:'b',event_date:'2026-12-01',kind:'paid',title:'Two',description:'d',note:'',archived:false,
          program_speakers:[booking('b1','s1')],tasks:[]}];
const world=()=>{ programs=P; roster=S.map(x=>({...x})); links={}; uploads={}; team=[]; categories=[];
  progCats={}; spkCats={}; metrics={}; runSheet={}; progPeople={}; history=[];
  bios={s1:{id:'s1',headshot_at:'2026-11-01T00:00:00Z',bio:'Full bio.',bio_short:''},
        s2:{id:'s2',headshot_at:null,bio:'',bio_short:''}};
  session={user:{email:'coord@example.org'}}; };
const show=o=>{ world(); clearWiring(); view={name:'season',tab:'roster',id:null,speakerId:null,q:'',cat:null,stype:null,...o}; render(); return html(); };
const rowsOf=h=>[...h.matchAll(/<button class="rt-open" data-speaker="(s\d)"/g)].map(m=>m[1]);

console.log('the table:');
let h=show({});
const head=block(h,'<thead>');
ok('is the default view', h.includes('<table class="dk rt">'));
ok('has the six columns asked for', ['Name','Email','Programs','Headshot','Bio','Vendor']
   .every(c=>head.includes('data-rsort="'+c.toLowerCase()+'">'+c)));
const row=id=>{ const i=h.indexOf('data-speaker="'+id+'"'); return block(h.slice(h.lastIndexOf('<tr>',i)),'<tr'); };
ok('program count per person', row('s1').includes('2 programs') && row('s3').includes('0 programs'));
ok('headshot and bio on file show as ticks', /aria-label="headshot on file"/.test(row('s1')) && /aria-label="bio on file"/.test(row('s1')));
ok('and missing ones as a dash', /aria-label="no headshot"/.test(row('s2')) && /aria-label="no bio"/.test(row('s2')));
ok('the vendor flag shows', row('s3').includes('>Vendor<') && !row('s1').includes('>Vendor<'));
ok('sorted by name to start with', rowsOf(h).join()==='s2,s3,s1');

console.log('\nsorting:');
fire('data-rsort','programs'); h=html();
ok('by program count, fewest first', rowsOf(h).join()==='s3,s2,s1');
fire('data-rsort','programs'); h=html();
ok('a second click reverses it', rowsOf(h).join()==='s1,s2,s3');
ok('and the header says which way', /aria-sort="descending"><button class="rt-sort" data-rsort="programs">Programs ▼/.test(h));
fire('data-rsort','vendor'); h=html();
ok('by the vendor flag', rowsOf(h)[2]==='s3');

console.log('\nsearch:');
ok('every word has to match, in any order', rowsMatch('whitfield dana')==='s1');
ok('punctuation and middle initials do not get in the way', rowsMatch('dana whitfield')==='s1');
ok('firm and email are searched too', rowsMatch('case software')==='s3' && rowsMatch('ab@example')==='s2');
ok('a miss says so', show({q:'nobody here'}).includes('Nobody matches those filters.'));
function rowsMatch(q){ return rowsOf(show({q})).join(); }

show({});
global.__focused=null;
const pending=[]; global.setTimeout=f=>{pending.push(f); return 1;};
fireId('r-q','input',{target:{value:'dan',selectionStart:3}});
pending.forEach(f=>f());
ok('after the list redraws, the search box has the focus back', global.__focused==='r-q');
ok('and the list is filtered', rowsOf(html()).join()==='s1');
global.setTimeout=()=>0;

console.log('\ncards, as an option:');
show({});
fire('data-rlayout','cards');
ok('switching shows cards', /<button class="card" data-speaker="s1"/.test(html()) && !html().includes('<table class="dk rt">'));
ok('and the choice is remembered for this browser', global.__store['docket.rosterLayout']==='cards');
fire('data-rlayout','table');
ok('and back', html().includes('<table class="dk rt">') && global.__store['docket.rosterLayout']==='table');

console.log('\nediting from the roster no longer blanks what it never loaded:');
const src=H.src('index.html');
const sel=/sb\.from\("speakers"\)\.select\("id, full_name[^"]*"\)/.exec(src)[0];
ok('the roster query carries address, headshot and bio locations',
   ['address','headshot_location','bio_location'].every(c=>sel.includes(c)));
(async()=>{
  world(); clearWiring(); view={name:'season',tab:'roster',speakerId:'s1',editRoster:true,q:''}; render();
  calls.length=0; setVal('rs-name','Dana L. Whitfield, Esq.');
  await saveRosterSpeaker('s1');
  const up=calls.find(c=>c.table==='speakers'&&c.kind==='update');
  ok('saving sends back the address that was on file, not a blank',
     up && up.payload.address==='1 Main St' && up.payload.headshot_location==='Drive/heads', JSON.stringify(up&&up.payload));
  ok('the vendor flag is read in its own query',
     /sb\.from\("speakers"\)\.select\("id, is_vendor, vendor_note"\)/.test(src));
  H.done();
})();
