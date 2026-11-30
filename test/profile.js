// 3.1 — one profile per person, used for every program.
//
// The panel is cut out by id and checked for each thing the plan lists:
// default headshot, default bio, LinkedIn, email, pronunciation, program
// count. The headshot preview is fetched through speaker_headshot() with real
// PNG bytes, and staff typing a bio goes through staff_save_bio() — the
// database half (a new booking ticking headshot and bio from the profile) is
// in migrations.js.
const fs=require('fs'),path=require('path');
const H=require('./lib/harness');
const {ok,html,block,fire,fireId,clearWiring,rpcCalls,setVal}=H;
H.loadApp();
todayUTC=()=>new Date(Date.UTC(2026,10,30));

const S=[{id:'s1',full_name:'Avery Brooks',email:'avery@example.org',firm:'Brooks LLP',pronunciation:'AY-vuh-ree',name_audio_at:'2026-11-01T00:00:00Z'},
         {id:'s2',full_name:'Blair Chen',email:'',firm:'',pronunciation:''}];
const bk=(pid,id,sid)=>({id,topic:'',confirmation:'confirmed',sort_order:0,deliverables:[],speakers:{...S.find(x=>x.id===sid)}});
const P=[{id:'p1',slug:'a',event_date:'2026-10-01',kind:'paid',title:'Old One',description:'d',note:'',archived:false,program_speakers:[bk('p1','a1','s1')],tasks:[]},
         {id:'p2',slug:'b',event_date:'2027-01-10',kind:'paid',title:'New One',description:'d',note:'',archived:false,program_speakers:[bk('p2','a2','s1'),bk('p2','b2','s2')],tasks:[]}];
const world=()=>{ programs=P; roster=S.map(x=>({...x})); links={}; uploads={}; team=[]; categories=[]; progCats={}; spkCats={};
  metrics={}; runSheet={}; progPeople={}; history=[]; shotPreview={};
  bios={s1:{id:'s1',headshot_at:'2026-10-20T00:00:00Z',headshot_mime:'image/png',bio:'Avery has practised for twenty years.',
            bio_short:'Avery Brooks practises in Ohio.',linkedin:'https://linkedin.com/in/avery-example',bio_updated_by:'speaker'},
        s2:{id:'s2'}};
  session={user:{email:'coord@example.org'}}; busy=false; };
const page=(sid,o)=>{ world(); clearWiring(); view=Object.assign({name:'season',tab:'roster',speakerId:sid,editRoster:false,editBio:false},o||{}); render(); return block(html(),'id="profile-panel"'); };

(async()=>{
  console.log('the profile panel:');
  let pf=page('s1');
  ok('is there, and says it is one per person', /<span>Profile<\/span>/.test(pf) && /used for every program/.test(pf));
  ok('default headshot: on file, with Show and Download', /data-showshot="s1"/.test(pf) && /data-dlshot="s1"/.test(pf));
  ok('default bio, both lengths', /<b>Short:<\/b> Avery Brooks practises in Ohio./.test(pf) && /<b>Full:<\/b> Avery has practised/.test(pf));
  ok('LinkedIn', /linkedin.com\/in\/avery-example/.test(pf));
  ok('email', /<dt>Email<\/dt><dd>avery@example.org/.test(pf));
  ok('pronunciation, with the recording', /<dt>Say<\/dt><dd>AY-vuh-ree <button class="mini" data-hear="s1"/.test(pf));
  ok('program count', /<dt>Programs<\/dt><dd>2 programs/.test(pf));
  pf=page('s2');
  ok('someone with nothing says so, and offers to type a bio in', /no headshot/.test(pf) && /none yet/.test(pf) && /id="pb-edit">Type one in/.test(pf));

  console.log('\nthe headshot, shown:');
  page('s1');
  const png=fs.readFileSync(path.join(__dirname,'fixtures','real.png')).toString('base64');
  H.setReply(c=>c.rpc==='speaker_headshot' ? {data:{ok:true,mime:'image/png',b64:png},error:null} : null);
  fire('data-showshot','s1'); await H.tick(); await H.tick();
  ok('is fetched one person at a time through speaker_headshot', rpcCalls.some(r=>r.name==='speaker_headshot'&&r.args.sid==='s1'));
  ok('and appears on the page', /<img src="blob:x" alt="Headshot of Avery Brooks" class="pf-img">/.test(block(html(),'id="profile-panel"')));
  H.setReply(null);

  console.log('\nstaff typing a default bio:');
  page('s2'); fireId('pb-edit');
  ok('opens a form', /id="pb-short"/.test(html()) && /id="pb-full"/.test(html()));
  setVal('pb-short','Blair Chen is a trustee.'); setVal('pb-full','  Blair Chen has been a chapter 13 trustee since 2015.  '); setVal('pb-li','');
  rpcCalls.length=0; fireId('pb-save'); await H.tick(); await H.tick();
  const r=rpcCalls.find(x=>x.name==='staff_save_bio');
  ok('it saves through staff_save_bio, trimmed', r && r.args.sid==='s2' && r.args.p_bio_short==='Blair Chen is a trustee.' &&
     r.args.p_bio==='Blair Chen has been a chapter 13 trustee since 2015.', JSON.stringify(r&&r.args));

  console.log('\non a program page:');
  world(); clearWiring(); view={name:'detail',id:'p2',tab:'upcoming',edit:false,editSpeaker:null}; render();
  const h=html();
  ok('a returning speaker shows what came from their profile', /Avery Brooks[\s\S]*?headshot and bio from their profile/.test(h));
  ok('someone with nothing on file does not', !/Blair Chen <button class="mini" data-speaker="s2">Profile<\/button><\/div><div class="sp-meta pf-from"/.test(h));
  ok('each speaker links to their profile', /data-speaker="s1">Profile/.test(h) && fire('data-speaker','s1') && view.speakerId==='s1');
  ok('and the bio and headshot count as in for the new booking', submissions(P[1].program_speakers[0]).filter(x=>['bio','headshot'].includes(x.item)).every(x=>x.received));
  H.done();
})();
