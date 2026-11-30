// 4.1 — a running notes log on every program and every deliverable, with
// the latest note in the dashboard's expanded row.
//
// The author is never sent by the browser (the database stamps it); the
// insert payload is read back to prove it. Delete is offered on your own
// notes only, because RLS refuses the rest — the same authorisation claim
// comments.js tests.
const H=require('./lib/harness');
const {ok,html,block,fire,clearWiring,calls,setVal}=H;
H.loadApp();
todayUTC=()=>new Date(Date.UTC(2026,10,30));
const ME='casey@example.org';

const sp=(id,name)=>({id,topic:'',confirmation:'confirmed',sort_order:0,speakers:{id:'s'+id,full_name:name},
  deliverables:['agreement','bio','headshot','outline','powerpoint'].map(it=>({id:id+'-'+it,item:it,received:false}))});
const P=[{id:'p1',slug:'a',event_date:'2026-12-20',kind:'paid',title:'Means Test Update',description:'d',note:'',archived:false,
  program_speakers:[sp('a','Avery Brooks')],tasks:[]}];
const NOTES=[{id:'n1',program_id:'p1',item:'powerpoint',body:'Avery says slides by Friday.',author:'morgan@example.org',created_at:'2026-11-28T10:00:00Z'},
             {id:'n2',program_id:'p1',item:'powerpoint',body:'Chased again <b>today</b>.',author:ME,created_at:'2026-11-29T10:00:00Z'},
             {id:'n3',program_id:'p1',item:null,body:'Moderator confirmed.',author:ME,created_at:'2026-11-27T10:00:00Z'}];
const world=()=>{ programs=P; roster=[]; links={}; uploads={}; categories=[]; progCats={}; spkCats={}; metrics={}; runSheet={}; history=[]; bios={};
  team=[{email:ME,full_name:'Casey Coordinator'},{email:'morgan@example.org',full_name:'Morgan Marketing'}];
  progPeople={p1:{coordinator:ME}}; notes={};
  NOTES.forEach(n=>{ const k=n.program_id+'|'+(n.item||''); (notes[k]=notes[k]||[]).push(n); });
  session={user:{email:ME}}; myEmail=ME; busy=false; };
const open=o=>{ world(); clearWiring(); view=Object.assign({name:'detail',id:'p1',tab:'upcoming',edit:false,editSpeaker:null,noteOpen:null},o||{}); render(); return html(); };

(async()=>{
  console.log('on the program:');
  let h=open(); const panel=block(h,'id="notes-panel"');
  ok('a Notes panel with the program\'s own thread', /Moderator confirmed\./.test(panel) && !/slides by Friday/.test(panel));
  ok('each note says who and when', /Casey Coordinator<span class="sc-when">/.test(panel));
  ok('with a box to add one', /data-ntadd="p1\|"/.test(panel));

  console.log('\non a deliverable:');
  const dl=block(h,'id="deadlines-panel"');
  ok('each deliverable has a Notes button with its count', /data-ntopen="powerpoint" aria-expanded="false">Notes \(2\)/.test(dl) && /data-ntopen="bio" aria-expanded="false">Notes</.test(dl));
  fire('data-ntopen','powerpoint'); h=html();
  const thread=block(h,'class="nt-row"');
  ok('opening it shows that deliverable\'s thread, oldest first', thread.indexOf('slides by Friday')>-1 && thread.indexOf('slides by Friday') < thread.indexOf('Chased again'));
  ok('a note is text, never markup', thread.includes('Chased again &lt;b&gt;today&lt;/b&gt;.'));
  ok('Delete is on my note only', /data-ntdel="n2"/.test(thread) && !/data-ntdel="n1"/.test(thread));

  setVal('nt-body-p1-powerpoint','  Slides arrived — reviewed.  ');
  calls.length=0; fire('data-ntadd','p1|powerpoint'); await H.tick(); await H.tick();
  const ins=calls.find(c=>c.table==='notes'&&c.kind==='insert');
  ok('adding sends the program, the deliverable and the text', ins && ins.payload.program_id==='p1' && ins.payload.item==='powerpoint' && ins.payload.body==='Slides arrived — reviewed.');
  ok('and never an author — the database stamps that', ins && !('author' in ins.payload));
  open(); setVal('nt-body-p1-',''); calls.length=0; fire('data-ntadd','p1|'); await H.tick();
  ok('an empty note sends nothing', !calls.some(c=>c.kind==='insert'));
  open(); setVal('nt-body-p1-','A program note.'); calls.length=0; fire('data-ntadd','p1|'); await H.tick(); await H.tick();
  ok('a program note goes in with no deliverable', calls.find(c=>c.kind==='insert').payload.item===null);

  console.log('\non the dashboard:');
  world(); clearWiring(); view={name:'season',tab:'dashboard',id:null,dashOpen:'p1'}; render();
  const row=block(html(),'id="dp-p1"');
  ok('the expanded row shows the latest note on a deliverable', /Note<\/span> “Chased again &lt;b&gt;today&lt;\/b&gt;.” — Casey Coordinator/.test(row));
  ok('and the latest note on the program', /Latest program note<\/span> “Moderator confirmed.”/.test(row));
  ok('only the latest, not the whole thread', !/slides by Friday/.test(row));
  H.done();
})();
