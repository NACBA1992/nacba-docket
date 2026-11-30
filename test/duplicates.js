// 1.5 — not creating duplicate speakers, and merging the ones that exist.
//
// (a) Adding a speaker looks on the roster first: email, then the name with
//     middle names, titles and suffixes taken out. The test asserts that a
//     near-match writes NOTHING until a person chooses — the bug being
//     prevented is a second profile created silently.
// (b) The merge screen: both profiles side by side, a choice per field, and
//     the merge only on a confirmed click, sent to merge_speakers() with the
//     choices exactly as made. The database half is in migrations.js.
const H=require('./lib/harness');
const {ok,html,block,fire,fireId,clearWiring,calls,rpcCalls,setVal}=H;
H.loadApp();
todayUTC=()=>new Date(Date.UTC(2026,10,30));

console.log('recognising one person written two ways:');
ok('middle initial and Esq.', nameKey('Dana L. Whitfield, Esq.')===nameKey('Dana Whitfield'));
ok('J.D. and Jr. come off too', nameKey('Pat Ellery, J.D.')==='pat ellery' && nameKey('Pat Ellery Jr.')==='pat ellery');
ok('a title in front comes off', nameKey('Hon. Pat Ellery')==='pat ellery' && nameKey('Judge Pat Ellery')==='pat ellery');
ok('accents and case do not matter', nameKey('JOSÉ ÁLVAREZ')===nameKey('Jose Alvarez'));
ok('a different surname is a different person', nameKey('Dana Smith')!==nameKey('Dana Whitfield'));
ok('a different first name is too', nameKey('Jan Whitfield')!==nameKey('Dana Whitfield'));

const S=[{id:'s1',full_name:'Dana L. Whitfield, Esq.',email:'dw@example.org',firm:'WL',phone:'555',address:'',pronunciation:'',speaker_type:'debtor_attorney'},
         {id:'s2',full_name:'Dana Whitfield',email:'',firm:'',phone:'',address:'',pronunciation:'WHIT-field',speaker_type:''},
         {id:'s3',full_name:'Avery Brooks',email:'ab@example.org',firm:'Brooks',phone:'',address:'',pronunciation:'',speaker_type:''}];
ok('email is matched first', (roster=S, speakerMatches('Someone Else','DW@example.org')[0].s.id==='s1'));
ok('then the name', speakerMatches('Dana Whitfield','')[0].why==='name');
ok('both at once list each person once', speakerMatches('Dana Whitfield','dw@example.org').length===2 &&
   speakerMatches('Dana Whitfield','dw@example.org')[0].why==='email');

const bk=(id,sid)=>({id,topic:'',confirmation:'invited',sort_order:0,deliverables:[],
  speakers:{id:sid,full_name:S.find(x=>x.id===sid).full_name}});
const world=(extra)=>{ roster=S.map(x=>({...x}));
  programs=[{id:'p1',slug:'a',event_date:'2027-01-12',kind:'paid',title:'Exemptions',description:'d',note:'',archived:false,
             program_speakers:[bk('k1','s3')],tasks:[]},
            {id:'p2',slug:'b',event_date:'2026-09-01',kind:'paid',title:'Past One',description:'d',note:'',archived:false,
             program_speakers:[bk('k2','s1')].concat(extra||[]),tasks:[]}];
  links={}; uploads={}; team=[]; categories=[]; progCats={}; spkCats={}; metrics={}; runSheet={}; progPeople={}; history=[];
  bios={s1:{id:'s1',headshot_at:'2026-10-01T00:00:00Z',headshot_mime:'image/jpeg',bio:'Long bio here.',bio_short:'Short.',linkedin:''},
        s2:{id:'s2',headshot_at:null,bio:'',bio_short:'',linkedin:'https://linkedin.com/in/jd'}};
  session={user:{email:'coord@example.org'}}; busy=false; };
const openProgram=()=>{ clearWiring(); view={name:'detail',id:'p1',tab:'upcoming',edit:false,editSpeaker:null,addMatch:null}; render(); };

(async()=>{
  console.log('\nadding a speaker to a program:');
  world(); openProgram();
  ok('the add row asks for an email as well', /id="add-sp-email"/.test(html()));
  setVal('add-sp','Dana Whitfield'); setVal('add-sp-email','');
  // an exact name is used as before, without asking
  calls.length=0; setVal('add-sp','Avery Brooks'); await addSpeaker('p1');
  ok('someone already on the program is refused', !calls.some(c=>c.kind==='insert'));

  calls.length=0; setVal('add-sp','Dana Whitfield'); setVal('add-sp-email','');
  // "Dana Whitfield" is exactly s2, so it is used directly
  await addSpeaker('p1');
  let ins=calls.filter(c=>c.kind==='insert');
  ok('an exact name is used directly, no new profile', ins.length===1 && ins[0].table==='program_speakers' && ins[0].payload.speaker_id==='s2');

  world(); openProgram(); calls.length=0;
  setVal('add-sp','Dana Lee Whitfield'); setVal('add-sp-email','');
  await addSpeaker('p1');
  ok('a near-match writes nothing yet', !calls.some(c=>c.kind==='insert'));
  const box=block(html(),'class="match-box"');
  ok('and asks whether it is someone already on the roster', /Is this someone already on the roster/.test(box));
  ok('offering both Danas', /data-usematch="s1"/.test(box) && /data-usematch="s2"/.test(box));
  ok('saying why, and how many programs each has', /same name/.test(box) && /1 program/.test(box));
  ok('with a way to say this is someone new', /data-addnew="p1"/.test(box));

  calls.length=0; fire('data-usematch','s1'); await H.tick(); await H.tick();
  ins=calls.filter(c=>c.kind==='insert');
  ok('choosing a match books that person, and creates no profile',
     ins.length===1 && ins[0].table==='program_speakers' && ins[0].payload.speaker_id==='s1', JSON.stringify(ins.map(c=>[c.table,c.payload])));

  world(); openProgram(); setVal('add-sp','Dana Lee Whitfield'); setVal('add-sp-email','dana.lee@example.org');
  await addSpeaker('p1'); calls.length=0;
  fire('data-addnew','p1'); await H.tick(); await H.tick();
  ins=calls.filter(c=>c.kind==='insert');
  ok('"someone new" creates the profile, with the email given',
     ins[0] && ins[0].table==='speakers' && ins[0].payload.full_name==='Dana Lee Whitfield' && ins[0].payload.email==='dana.lee@example.org');
  ok('and then books them', ins[1] && ins[1].table==='program_speakers' && ins[1].payload.speaker_id==='new-id');

  world(); openProgram(); calls.length=0; setVal('add-sp','D. Whitfield'); setVal('add-sp-email','DW@example.org');
  await addSpeaker('p1');
  ok('an email on the roster is caught even when the name is written differently',
     /data-usematch="s1"/.test(block(html(),'class="match-box"')) && /same email/.test(html()));

  console.log('\nthe merge screen:');
  world(); clearWiring(); view={name:'season',tab:'roster',speakerId:null,q:''}; render();
  ok('Speakers offers it', fire('data-mergewith',''));
  let h=html();
  ok('possible duplicates are listed', /Dana L. Whitfield, Esq.<\/b> and <b>Dana Whitfield/.test(h) && /same name/.test(h));
  fire('data-mergepair','s1|s2'); h=html();
  const cmp=block(h,'id="merge-compare"');
  ok('both profiles side by side', cmp.includes('Keep: Dana L. Whitfield, Esq.') && cmp.includes('Merge in: Dana Whitfield'));
  ok('the one with more programs is kept by default', view.mergeA==='s1' && view.mergeB==='s2');
  ok('headshot, bio and contact details can each be chosen',
     ['headshot','bio','email','phone','address','linkedin'].every(f=>cmp.includes('data-mtake="'+f+'|keep"') && cmp.includes('data-mtake="'+f+'|drop"')));
  ok('an empty field defaults to the other profile\'s value',
     /data-mtake="linkedin\|drop" checked/.test(cmp) && /data-mtake="pronunciation\|drop" checked/.test(cmp));
  ok('a filled field defaults to the kept profile', /data-mtake="headshot\|keep" checked/.test(cmp));
  ok('both program histories are shown', cmp.includes('Past One'));
  ok('nothing has been written by looking', !rpcCalls.some(r=>r.name==='merge_speakers'));

  fire('data-mtake','full_name|drop','change');
  let asked=''; global.confirm=m=>{asked=m; return false;};
  fireId('merge-go'); await H.tick();
  ok('the merge asks first, naming what is taken', /Merge Dana Whitfield into Dana L. Whitfield, Esq./.test(asked) && /name/.test(asked));
  ok('and a No writes nothing', !rpcCalls.some(r=>r.name==='merge_speakers'));
  global.confirm=()=>true;
  H.setReply(c=>c.rpc==='merge_speakers' ? {data:{ok:true,programs_moved:0},error:null} : null);
  fireId('merge-go'); await H.tick(); await H.tick(); await H.tick();
  const r=rpcCalls.find(x=>x.name==='merge_speakers');
  ok('a Yes sends exactly the choices made', r && r.args.p_keep==='s1' && r.args.p_drop==='s2' &&
     r.args.p_take.full_name==='drop' && r.args.p_take.headshot==='keep' && r.args.p_take.linkedin==='drop', JSON.stringify(r&&r.args));
  ok('and lands on the kept profile', view.tab==='roster' && view.speakerId==='s1');
  H.setReply(null);

  world([bk('k3','s2')]); clearWiring(); view={name:'season',tab:'merge',mergeA:'s1',mergeB:'s2',mergeTake:null}; render();
  h=html();
  ok('both booked on one program: no Merge button, and it says which program',
     !/id="merge-go"/.test(h) && /Both are booked on Past One/.test(h));

  console.log('\nthe change history:');
  world(); history=[{id:1,table_name:'speakers',program_id:null,label:'Dana L. Whitfield, Esq.',field:'merged',
    old_value:'Dana Whitfield merged into Dana L. Whitfield, Esq.',new_value:'Dana L. Whitfield, Esq. — 2 programs moved across',
    changed_by:'coord@example.org',changed_at:'2026-11-30T10:00:00Z'}];
  view={name:'season',tab:'history'}; render();
  ok('a merge reads as one line', /<span class="f">Merged<\/span> Dana Whitfield merged into/.test(html()));
  H.done();
})();
