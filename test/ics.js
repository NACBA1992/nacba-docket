// 1.9 — "Add to calendar": an .ics file built in the browser.
//
// The file is generated for real and then read back as a calendar program
// would read it: CRLF line endings, lines folded at 75 octets without
// splitting a character, an all-day DTSTART on the due date, text escaped
// (a comma in a program title would otherwise end the field), a checklist
// of who owes what, and a link that really opens the program — the last
// checked by booting the app with that link's #p=<id> in the address bar.
const H=require('./lib/harness');
const {ok,html,block,fire,clearWiring}=H;
H.loadApp();
todayUTC=()=>new Date(Date.UTC(2026,10,30));
location.href='https://docket.nacba.org/index.html';

const sp=(id,sid,name,on)=>({id,topic:'',confirmation:'confirmed',sort_order:0,speakers:{id:sid,full_name:name},
  deliverables:['agreement','bio','headshot','outline','powerpoint'].map(it=>({id:id+'-'+it,item:it,received:on.includes(it)}))});
const P=[{id:'p1',slug:'x',event_date:'2026-12-20',kind:'paid',archived:false,description:'d',note:'',
  title:'Chapter 13, Plans; and the Means Test — a very long title that will need folding when written out',
  program_speakers:[sp('a','s1','Avery Brooks',['bio']),sp('b','s2','Blair Chen',[])],
  tasks:[{id:'t1',offset_days:-7,seq:0,task:'Reminder email one to registrants',owner_role:'Coordinator',done:false,assignee_email:'coord@example.org'}]}];
const world=()=>{ programs=P; roster=[]; links={}; uploads={}; team=[{email:'coord@example.org',full_name:'Casey Coordinator'}];
  categories=[]; progCats={}; spkCats={}; metrics={}; runSheet={}; progPeople={}; history=[]; bios={};
  session={user:{email:'coord@example.org'}}; };
const saved=[]; saveBlob=(blob,name)=>saved.push({blob,name});
const text=async b=>Buffer.from(await b.arrayBuffer()).toString('utf8');
const unfold=t=>t.replace(/\r\n /g,'');

(async()=>{
  world(); clearWiring(); view={name:'detail',id:'p1',tab:'upcoming',edit:false,editSpeaker:null}; render();
  const panel=block(html(),'id="deadlines-panel"');
  console.log('the program page:');
  ok('has a Deadlines panel with an Add to calendar button per deadline',
     ['agreement','bio','headshot','outline','powerpoint'].every(i=>panel.includes('data-ics="p1|'+i+'"')));
  ok('and one for all of them', panel.includes('data-icsall="p1"'));
  ok('each row says its tier and who still owes it', /tier t-overdue">Overdue/.test(panel) && /Blair Chen/.test(panel));

  fire('data-ics','p1|bio');
  ok('the button saves a file', saved.length===1 && /\.ics$/.test(saved[0].name), saved[0]&&saved[0].name);
  ok('as text/calendar', /text\/calendar/.test(saved[0].blob.type));
  const raw=await text(saved[0].blob), ics=unfold(raw);

  console.log('\nthe file, read the way a calendar reads it:');
  ok('it is one calendar with one event', /^BEGIN:VCALENDAR\r\n/.test(raw) && /END:VCALENDAR\r\n$/.test(raw) &&
     (ics.match(/BEGIN:VEVENT/g)||[]).length===1);
  ok('every line ends CRLF', !/[^\r]\n/.test(raw));
  ok('no line is longer than 75 octets', raw.split('\r\n').every(l=>Buffer.byteLength(l)<=75));
  ok('folding never splits a character', !raw.includes('�') && /— a very long title/.test(ics));
  ok('an all-day event on the due date (29 Nov)', /DTSTART;VALUE=DATE:20261129\r\n/.test(ics) && /DTEND;VALUE=DATE:20261130/.test(ics));
  ok('commas and semicolons in the title are escaped', ics.includes('SUMMARY:Biography due \u2014 Chapter 13'+String.fromCharCode(92)+', Plans'+String.fromCharCode(92)+'; and'), ics.match(/SUMMARY:.*/)[0]);
  const desc=(ics.match(/DESCRIPTION:(.*)\r\n/)||[])[1]||'';
  ok('the description is a checklist of who owes it', desc.includes('\\n☑ Avery Brooks') && desc.includes('\\n☐ Blair Chen'), desc);
  ok('with a link back to the program', desc.includes('https://docket.nacba.org/index.html#p=p1') && /URL:https:\/\/docket.nacba.org\/index.html#p=p1/.test(ics));
  ok('a reminder the day before', /BEGIN:VALARM\r\nACTION:DISPLAY/.test(ics) && /TRIGGER:-PT15H/.test(ics));
  ok('a stable UID, so adding it twice updates rather than duplicates', /UID:p1-bio@docket.nacba.org/.test(ics));

  saved.length=0; fire('data-icsall','p1');
  const all=unfold(await text(saved[0].blob));
  ok('"all" holds every deadline that is still open', (all.match(/BEGIN:VEVENT/g)||[]).length===5);

  const outline=programDeliverables(P[0]).find(d=>d.item==='outline');
  ok('a per-program deliverable reads as one item, from any speaker',
     deadlineEvent(P[0],outline).lines.some(l=>/one for the program, from any speaker/.test(l)));
  ok('a task makes an event too, for the today list', /Reminder email one/.test(icsFile([taskEvent(P[0],P[0].tasks[0])])));

  console.log('\nthe link opens the program:');
  location.hash='#p=p1';
  global.__sb.auth.getSession=async()=>({data:{session:{user:{email:'coord@example.org'}}}});
  H.setReply(c=>c.table==='programs'&&c.kind==='select' ? {data:P,error:null} : null);
  clearWiring(); view={name:'season',tab:'upcoming',id:null}; await boot(); await H.tick();
  ok('booting with #p=p1 lands on that program', view.name==='detail' && view.id==='p1' && block(html(),'id="deadlines-panel"').length>0);
  H.done();
})();
