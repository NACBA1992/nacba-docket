// 2.1 — one urgency function, and everything that colours by urgency uses it.
//
// The boundaries are the decision table's, tested a day either side with the
// clock pinned (Mon 30 Nov 2026), as calendar.js pins its clock. Then each
// consumer is checked against a fixture whose only difference is the tier, so
// a screen that kept its own idea of "soon" would show up here.
const H=require('./lib/harness');
const {ok,html,block,clearWiring}=H;
H.loadApp();
const T0=new Date(Date.UTC(2026,10,30));
todayUTC=()=>T0;
const at=n=>addDays(T0,n);
const far=at(200);

console.log('the boundaries:');
ok('due yesterday: Overdue', tierOf({due:at(-1),event:far})==='overdue');
ok('due today: Urgent, not overdue', tierOf({due:at(0),event:far})==='urgent');
ok('due in 7 days: Urgent', tierOf({due:at(7),event:far})==='urgent');
ok('due in 8 days: Coming up', tierOf({due:at(8),event:far})==='soon');
ok('due in 30 days: Coming up', tierOf({due:at(30),event:far})==='soon');
ok('due in 31 days: Later', tierOf({due:at(31),event:far})==='later');
ok('the program 14 days out makes anything open Urgent', tierOf({due:at(20),event:at(14)})==='urgent');
ok('15 days out does not', tierOf({due:at(20),event:at(15)})==='soon');
ok('complete beats overdue', tierOf({done:true,due:at(-9),event:far})==='complete');
ok('not needed beats everything', tierOf({notNeeded:true,done:false,due:at(-9),event:far})==='na');
ok('a program held yesterday: grey, never red', tierOf({due:at(-30),event:at(-1)})==='held');
ok('a program on today is not held yet', tierOf({due:at(-3),event:at(0)})==='overdue');
ok('only Overdue and Urgent are red', Object.keys(TIERS).filter(k=>TIERS[k].red).sort().join()==='overdue,urgent');
ok('the worst of several wins', worstTier(['later','soon','urgent','complete'])==='urgent' && worstTier([])==='na');

console.log('\nevery screen takes its colour from it:');
const task=(id,off,done)=>({id,offset_days:off,seq:0,task:'Task '+id,owner_role:'Coordinator',source_ref:'',is_gate:false,gate_key:'',done:!!done,done_by:'',assignee_email:''});
const prog=o=>Object.assign({slug:'x',kind:'paid',description:'d',note:'',archived:false,
  program_speakers:[{id:'ps-'+o.id,topic:'',confirmation:'confirmed',sort_order:0,speakers:{id:'s',full_name:'Pat Example'},deliverables:[]}]},o);
const P=[prog({id:'pU',event_date:'2027-03-01',title:'Has An Urgent Task',tasks:[task('u1',-86)]}),     // due Dec 5
         prog({id:'pS',event_date:'2027-03-01',title:'Has A Coming Up Task',tasks:[task('s1',-71)]}),    // due Dec 20
         prog({id:'pL',event_date:'2027-03-01',title:'Only Later',tasks:[task('l1',-30)]}),             // due Jan 30
         prog({id:'pH',event_date:'2026-11-20',title:'Held With Loose Ends',tasks:[task('h1',-30)],
               program_speakers:[]})];
const world=()=>{ programs=P; roster=[]; links={}; uploads={}; team=[]; categories=[]; progCats={}; spkCats={};
  metrics={pH:{program_id:'pH'}}; runSheet={}; progPeople={}; history=[]; bios={}; session={user:{email:'coord@example.org'}}; };
world();
ok('a task takes its tier from tierOf', taskTier(P[0],P[0].tasks[0])==='urgent' && taskTier(P[1],P[1].tasks[0])==='soon');
ok('a held program\'s open task is not "late" any more', taskStatus(P[3],P[3].tasks[0])==='open' && lateCount(P[3])===0);
ok('so its gates are not red either', gateState(P[3],'speakers')!=='late');
ok('urgent work reaches Needs attention', alertsFor(P[0]).some(a=>/1 item urgent/.test(a)));
ok('coming-up work does not', alertsFor(P[1]).length===0);
ok('the roll-up counts it in words', alertRollup([P[0]]).includes('1 item urgent'));

clearWiring(); view={name:'season',tab:'all',id:null,cat:null}; layout='cards'; render();
let h=html();
const cardOf=t=>{ const i=h.indexOf('<h3>'+t); return H.block(h.slice(h.lastIndexOf('<button class="card',i)),'class="card'); };
ok('the urgent program\'s card is red, with an Urgent chip', /class="card is-urgent"/.test(cardOf('Has An Urgent Task')) && /tier t-urgent">Urgent/.test(cardOf('Has An Urgent Task')));
ok('the coming-up one is amber, not red', !/is-urgent/.test(cardOf('Has A Coming Up Task')) && /tier t-soon">Coming up/.test(cardOf('Has A Coming Up Task')));
ok('a later one carries no chip', !/class="tier/.test(cardOf('Only Later')));
ok('the held one is never red and says nothing is overdue', !/is-urgent|late-n|t-overdue|t-urgent/.test(cardOf('Held With Loose Ends')));

clearWiring(); view={name:'detail',id:'pH',tab:'all',edit:false,editSpeaker:null}; render();
ok('its docket rows are grey (held), not red (late)', /<tr class="open t-held">/.test(html()) && !/<tr class="late/.test(html()));
clearWiring(); view={name:'detail',id:'pU',tab:'all',edit:false,editSpeaker:null}; render();
ok('an urgent docket row is marked urgent', /<tr class="soon t-urgent">/.test(html()));

layout='calendar'; calSpan='month'; calAnchor=null; calDeadlines=false; clearWiring();
programs=[prog({id:'pC',event_date:'2026-12-08',title:'Calendar Urgent',tasks:[task('c1',-5)]})];
view={name:'season',tab:'upcoming',id:null,cat:null}; calAnchor=new Date(Date.UTC(2026,11,1)); render();
ok('the calendar paints a program with urgent work red', /cal-ev is-urgent" data-open="pC"/.test(html()));

const src=H.src('index.html');
ok('nothing else decides "within 7 days" for itself',
   (src.match(/<=\s*7\b/g)||[]).length===1 && /if \(dd <= 7 \|\| de <= 14\) return "urgent"/.test(src));
H.done();
