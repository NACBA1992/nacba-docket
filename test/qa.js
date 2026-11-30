// The quality pass: the things the build plan asked to try to break, each
// pinned once it was fixed or found to hold. The database-side ones (huge
// files, revoked links) are in migrations.js under "QA".
const H=require('./lib/harness');
const {ok,html,block,fire,fireId,clearWiring,calls,setVal}=H;
H.loadApp();
todayUTC=()=>new Date(Date.UTC(2026,10,30));

const sp=(id,sid,name)=>({id,topic:'',confirmation:'confirmed',sort_order:0,speakers:{id:sid,full_name:name,email:''},
  deliverables:['agreement','bio','headshot','outline','powerpoint'].map(it=>({id:id+'-'+it,item:it,received:false}))});
const prog=(id,date,title,speakers,o)=>Object.assign({id,slug:id,event_date:date,kind:'paid',title,description:'d',note:'',archived:false,
  program_speakers:speakers||[],tasks:[],updated_at:'2026-11-01T00:00:00Z'},o||{});
const world=list=>{ programs=list; roster=[{id:'s1',full_name:'Avery Brooks',email:'',firm:''},{id:'s2',full_name:'Dana L. Whitfield, Esq.',email:'',firm:''}];
  links={}; uploads={}; team=[]; categories=[]; progCats={}; spkCats={}; metrics={}; runSheet={}; progPeople={}; history=[]; bios={};
  notes={}; sigs={}; session={user:{email:'coord@example.org'}}; myEmail='coord@example.org'; busy=false; };
const renders=(v)=>{ try { clearWiring(); view=v; render(); return !/undefined|NaN|\[object Object\]/.test(html().replace(/data-[a-z]+="[^"]*"/g,'')); } catch(e){ console.log('      threw: '+e.message); return false; } };

(async()=>{
  console.log('far future and long past:');
  const far=prog('p2099','2099-12-31','Far Future',[sp('f','s1','Avery Brooks')]);
  const old=prog('p1999','1999-01-15','Long Past',[sp('o','s1','Avery Brooks')]);
  world([far,old]);
  ok('a program in 2099 has every deadline Later', programDeliverables(far).every(d=>d.tier==='later'));
  ok('and stays off the next 30 days', (renders({name:'season',tab:'dashboard'}), !/Far Future/.test(block(html(),'id="dash-next"'))));
  ok('a program from 1999 is grey, not 27 years overdue', programDeliverables(old).every(d=>d.tier==='held') && !alertsFor(old).length);
  ok('its calendar file is still a valid date', /DTSTART;VALUE=DATE:20991210/.test(icsFile([deadlineEvent(far, programDeliverables(far).find(d=>d.item==='bio'))])));
  ['dashboard','upcoming','past','all'].forEach(t=>ok('the '+t+' screen renders cleanly', renders({name:'season',tab:t,id:null,cat:null})));
  ok('both program pages render cleanly', renders({name:'detail',id:'p2099',tab:'all'}) && renders({name:'detail',id:'p1999',tab:'all'}));
  layout='calendar'; calAnchor=new Date(Date.UTC(2099,11,1));
  ok('the calendar can be taken to December 2099', renders({name:'season',tab:'upcoming',cat:null}) && /Far Future/.test(html()));
  layout='cards'; calAnchor=null;

  console.log('\na program with no speakers:');
  const none=prog('pn','2027-01-20','Nobody Yet',[]);
  world([none]);
  ok('its page renders, and says so', renders({name:'detail',id:'pn',tab:'all'}) && /No speakers named/.test(html()));
  ok('its deadlines say "no speakers yet"', /no speakers yet/.test(block(html(),'id="deadlines-panel"')));
  ok('its calendar entry says so too', deadlineEvent(none, programDeliverables(none)[0]).lines.some(l=>/No speakers named yet/.test(l)));
  ok('the dashboard row does', (renders({name:'season',tab:'dashboard'}), /no speakers yet/.test(block(html(),'id="dash-progs"'))));

  console.log('\na speaker on five programs:');
  const five=[1,2,3,4,5].map(i=>prog('p'+i,'2026-0'+(i+4)+'-1'+i,'Program '+i,[sp('b'+i,'s1','Avery Brooks')]));
  world(five);
  ok('the roster counts five', (renders({name:'season',tab:'roster',speakerId:null,q:''}), /5 programs/.test(html())));
  ok('the profile lists all five, newest first', renders({name:'season',tab:'roster',speakerId:'s1'}) &&
     html().indexOf('Program 5') < html().indexOf('Program 1') && /<dt>Programs<\/dt><dd>5 programs/.test(html()));
  ok('the merge screen shows all five as moving across',
     (roster.push({id:'s9',full_name:'Avery Brookes',email:'',firm:''}), renders({name:'season',tab:'merge',mergeA:'s9',mergeB:'s1'})) &&
     /all 5 programs will belong/.test(html()));

  console.log('\ntwo people editing the same program:');
  world([prog('pe','2027-02-02','Edited Twice',[])]);
  clearWiring(); view={name:'detail',id:'pe',tab:'all',edit:true,editSpeaker:null}; render();
  setVal('ep-date','2027-02-02'); setVal('ep-title','My title'); setVal('ep-dur','90');
  H.setReply(c=>c.table==='programs'&&c.kind==='update' ? {data:[],error:null} : null);
  calls.length=0; await saveProgram('pe');
  const up=calls.find(c=>c.table==='programs'&&c.kind==='update');
  ok('the save only lands on the version that was opened', up && up.ops.some(o=>o[0]==='eq'&&o[1][0]==='updated_at'&&o[1][1]==='2026-11-01T00:00:00Z'));
  ok('when someone else got there first, it says so and keeps the form open', view.edit===true);
  ok('and the people on the program are not overwritten either', !calls.some(c=>c.table==='program_people'));
  H.setReply(null);

  console.log('\nduplicate names, from the Speakers tab:');
  world([]); clearWiring(); view={name:'season',tab:'roster',speakerId:null,q:''}; render();
  setVal('rs-new','Dana Whitfield'); let asked=''; global.confirm=m=>{asked=m; return false;};
  calls.length=0; await addRosterSpeaker();
  ok('a near-match is offered before a second profile is made', /Dana L. Whitfield, Esq./.test(asked) && !calls.some(c=>c.kind==='insert'));
  global.confirm=()=>true;

  console.log('\na signed-out user with a link to a program:');
  location.hash='#p=p1'; for(const k in global.__store) delete global.__store[k];
  renderGate();
  const form=H.listeners.filter(l=>l.id==='signin'&&l.ev==='submit').pop();
  setVal('email','coord@example.org');
  global.__sb.auth.signInWithOtp=async()=>({error:null});
  form && await form.fn({preventDefault(){},target:{querySelector:()=>({disabled:false,textContent:''})}});
  ok('the program they wanted is remembered through the sign-in email', /^p1\|\d+$/.test(global.__store['docket.wantProgram']||''));
  location.hash='';
  global.__sb.auth.getSession=async()=>({data:{session:{user:{email:'coord@example.org'}}}});
  H.setReply(c=>c.table==='programs'&&c.kind==='select' ? {data:[prog('p1','2027-03-03','Wanted Program',[])],error:null} : null);
  clearWiring(); view={name:'season',tab:'dashboard',id:null}; await boot(); await H.tick();
  ok('and opened once they are signed in', view.name==='detail' && view.id==='p1');
  ok('only once', global.__store['docket.wantProgram']==='');
  H.setReply(null);
  H.done();
})();
