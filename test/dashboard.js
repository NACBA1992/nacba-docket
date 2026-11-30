// 2.2 — the dashboard, now the landing screen.
//
// Four panels, in the order the plan gives them. Every assertion cuts out
// its panel by id first: a program's title appears in three of the four,
// so "is the title on the page" proves nothing about which.
const H=require('./lib/harness');
const {ok,html,block,fire,fireId,clearWiring}=H;
H.loadApp();
todayUTC=()=>new Date(Date.UTC(2026,10,30));

const ME='casey@example.org', OTHER='morgan@example.org';
const sp=(id,sid,name,on)=>({id,topic:'',confirmation:'confirmed',sort_order:0,speakers:{id:sid,full_name:name},
  deliverables:['agreement','bio','headshot','outline','powerpoint'].map(it=>({id:id+'-'+it,item:it,received:on.includes(it)}))});
const task=(id,off,who,done)=>({id,offset_days:off,seq:0,task:'Task '+id,owner_role:'Coordinator',source_ref:'',is_gate:false,gate_key:'',
  done:!!done,done_by:'',assignee_email:who});
const P=[
  {id:'p1',slug:'a',event_date:'2026-12-20',kind:'paid',title:'Means Test Update',description:'d',note:'',archived:false,
   program_speakers:[sp('a','s1','Avery Brooks',['agreement','bio','headshot','outline']),sp('b','s2','Blair Chen',['agreement'])],
   tasks:[task('t-over',-30,ME),task('t-urg',-17,ME),task('t-later',30,ME),task('t-other',-17,OTHER),task('t-done',-17,ME,true)]},
  {id:'p2',slug:'b',event_date:'2027-03-15',kind:'paid',title:'Spring Exemptions',description:'d',note:'',archived:false,
   program_speakers:[],tasks:[]},
  {id:'p0',slug:'c',event_date:'2026-11-10',kind:'paid',title:'Ran In November',description:'d',note:'',archived:false,program_speakers:[],tasks:[]},
  {id:'p00',slug:'d',event_date:'2026-10-10',kind:'paid',title:'Ran In October',description:'d',note:'',archived:false,program_speakers:[],tasks:[]}];
const world=()=>{ programs=P; roster=[]; links={}; uploads={}; categories=[]; progCats={}; spkCats={}; runSheet={}; history=[]; bios={};
  team=[{email:ME,full_name:'Casey Coordinator',role:'coordinator'},{email:OTHER,full_name:'Morgan Marketing',role:'marketing'}];
  progPeople={p1:{coordinator:ME}};
  metrics={p0:{program_id:'p0',registrations_total:200,live_attendees:120},p00:{program_id:'p00',registrations_total:100,live_attendees:40}};
  session={user:{email:ME}}; myEmail=ME; };
const dash=o=>{ world(); clearWiring(); view=Object.assign({name:'season',tab:'dashboard',id:null},o||{}); render(); return html(); };

console.log('the landing screen:');
ok('the app starts on the dashboard', /tab:"dashboard"/.test(H.src('index.html').match(/let view = \{[^}]*/)[0]));
let h=dash();
ok('it is first in the header, and marked as here', /id="dash-btn" aria-current="page">Dashboard/.test(h));
ok('Programs is still there as a tab', /id="programs-btn">Programs/.test(h));
const order=['dash-today','dash-progs','dash-stats','dash-next'].map(id=>h.indexOf('id="'+id+'"'));
ok('four panels, in the order asked for', order.every((v,i)=>v>0 && (i===0||v>order[i-1])));

console.log('\n1. my list:');
const today=block(h,'id="dash-today"');
ok('my overdue task first, then my urgent one',
   today.indexOf('Task t-over') < today.indexOf('Task t-urg') && /tier t-overdue">Overdue/.test(today));
ok('as coordinator I am given the speakers to chase', /Slide deck — chase Blair Chen/.test(today) || /Biography — chase Blair Chen/.test(today));
ok('someone else\'s task is not on my list', !today.includes('Task t-other'));
ok('nor anything done', !today.includes('Task t-done'));
ok('what is later is held back, with a count', !today.includes('Task t-later') && /1 later/.test(today));
ok('each item opens its program', /data-open="p1">Means Test Update/.test(today));
ok('each can go to Outlook', /data-icstask="t-over"/.test(today) && /data-ics="p1\|bio"/.test(today));
fire('data-dashall','1');
ok('"show later" shows it', block(html(),'id="dash-today"').includes('Task t-later'));
dash(); fire('data-dashwho','1','change',{value:OTHER});
const theirs=block(html(),'id="dash-today"');
ok('the person filter shows a teammate\'s list', /Morgan Marketing’s list/.test(theirs) && theirs.includes('Task t-other') && !theirs.includes('Task t-over'));

console.log('\n2. deliverables by program:');
h=dash(); let progs=block(h,'id="dash-progs"');
ok('one row per upcoming program, none for those already run', /data-dashopen="p1"/.test(progs) && /data-dashopen="p2"/.test(progs) && !/data-dashopen="p0"/.test(progs));
ok('"N of M complete"', /data-dashopen="p1"[\s\S]*?5 of 8 complete/.test(progs));
ok('with a tier badge', /data-dashopen="p1"[\s\S]*?tier t-overdue">Overdue/.test(progs));
ok('a program without speakers says so', /data-dashopen="p2"[\s\S]*?no speakers yet/.test(progs));
ok('shut by default', !/id="dp-p1"/.test(progs) && /aria-expanded="false"/.test(progs));
fire('data-dashopen','p1');
const open=block(html(),'id="dp-p1"');
ok('opens inline to what is missing', /Biography<\/b> 1 of 2/.test(open) && /owed by Blair Chen/.test(open));
ok('and who owns it', /chased by Casey Coordinator/.test(open));
ok('a complete item says so', /tier t-complete">Complete<\/span>[\s\S]*?Webinar outline/.test(open));

console.log('\n3. recent programs:');
const stats=block(dash(),'id="dash-stats"');
ok('compares the recent ones, newest first', stats.indexOf('Ran In November') < stats.indexOf('Ran In October'));
ok('registrations and attendance', /200 registered · 120 live · 60%/.test(stats) && /100 registered · 40 live · 40%/.test(stats));
ok('links to the full statistics', /data-goanalytics="1"/.test(stats) && fire('data-goanalytics','1') && view.tab==='analytics');

console.log('\n4. the next 30 days:');
const next=block(dash(),'id="dash-next"');
ok('the program itself', /Program<\/span><b>Means Test Update/.test(next));
ok('and its open deadlines inside the window', /Due<\/span>Slide deck — Means Test Update/.test(next));
ok('nothing past the window', !next.includes('Spring Exemptions'));
ok('nothing already complete', !/Webinar outline — Means Test Update/.test(next));
ok('in date order', next.indexOf('Slide deck') < next.indexOf('Program</span><b>Means Test Update'));
H.done();
