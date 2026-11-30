// 1.8 — deliverable deadlines on the calendar, coloured by urgency tier.
//
// Clock pinned to Mon 30 Nov 2026. Each program is placed so one of its
// deadlines lands in each tier, and the assertions cut out ONE day cell
// (by its date number inside one month section) before looking, because a
// program title is on the page many times over.
const H=require('./lib/harness');
const {ok,html,block,fire,clearWiring}=H;
H.loadApp();
todayUTC=()=>new Date(Date.UTC(2026,10,30));

const sp=(id,sid,name,dl)=>({id,topic:'',confirmation:'confirmed',sort_order:0,
  speakers:{id:sid,full_name:name},deliverables:dl});
const items=(id,on)=>['agreement','bio','headshot','outline','powerpoint'].map(it=>({id:id+'-'+it,item:it,received:on.includes(it)}));
const prog=o=>Object.assign({slug:'x',kind:'paid',description:'d',note:'',archived:false,tasks:[]},o);
const P=[
  // Dec 20: agreement Nov 15 and bio Nov 29 overdue; outline Dec 6 urgent
  prog({id:'pDec',event_date:'2026-12-20',title:'Means Test Update',
        program_speakers:[sp('a','s1','Avery Brooks',items('a',['agreement','outline'])),
                          sp('b','s2','Blair Chen',items('b',[]))]}),
  // Jan 5: agreement Dec 1 urgent (1 day), bio Dec 15 coming up
  prog({id:'pJan',event_date:'2027-01-05',title:'Exemptions Deep Dive',
        program_speakers:[sp('c','s3','Casey Diaz',items('c',[]))]}),
  // Mar 10: everything more than 30 days out
  prog({id:'pMar',event_date:'2027-03-10',title:'Spring Workshop',program_speakers:[]}),
  // held Nov 20, bio missing: grey, never red
  prog({id:'pHeld',event_date:'2026-11-20',title:'Already Held',
        program_speakers:[sp('d','s4','Drew Ellis',items('d',['agreement']))]})
];
const world=()=>{ programs=P; roster=[]; links={}; uploads={}; team=[]; categories=[]; progCats={}; spkCats={};
  metrics={}; runSheet={}; progPeople={}; history=[]; bios={}; session={user:{email:'coord@example.org'}}; };
const cal=(o)=>{ world(); clearWiring(); calDeadlines=o.dl!==false; layout='calendar'; calSpan=o.span||'month';
  calAnchor=o.anchor||null; view={name:'season',tab:'upcoming',id:null,cat:null}; render(); return html(); };
const monthSec=(h,i)=>{ const out=[]; let at=0; for(;;){ const j=h.indexOf('<section class="cal-m">',at); if(j<0)break;
  out.push(H.block(h.slice(j),'class="cal-m"')); at=j+10; } return out[i||0]||''; };
const day=(sec,n)=>{ const re=new RegExp('<div class="cal-d(?: is-today)?"><span class="cal-dn">'+n+'</span>'); const m=re.exec(sec);
  return m ? H.block(sec.slice(m.index),'class="cal-d') : ''; };

console.log('what each deliverable is due, rolled up per program:');
world();
const dec=programDeliverables(P[0]), by=k=>dec.find(d=>d.item===k);
ok('the agreement is per speaker: 1 of 2 in', by('agreement').done===1 && by('agreement').total===2);
ok('it was due on 15 Nov, so it is overdue', isoOf(by('agreement').due)==='2026-11-15' && by('agreement').tier==='overdue');
ok('who still owes it is named', by('agreement').missing.join()==='Blair Chen');
ok('the outline is per program: one speaker sending it completes it', by('outline').done===1 && by('outline').total===1 && by('outline').tier==='complete');
ok('the slide deck, due in 6 days, is urgent', by('powerpoint').tier==='urgent');
const jan=programDeliverables(P[1]);
ok('due tomorrow: urgent', jan.find(d=>d.item==='agreement').tier==='urgent');
ok('due in 15 days, program 36 days out: coming up', jan.find(d=>d.item==='bio').tier==='soon');
const mar=programDeliverables(P[2]);
ok('more than 30 days out: later', mar.every(d=>d.tier==='later'));
ok('a program with no speakers says so', mar[0].noSpeakers===true);
const held=programDeliverables(P[3]);
ok('a program already held is grey, never red', held.filter(d=>d.item!=='agreement').every(d=>d.tier==='held'));

console.log('\non the calendar (November 2026):');
let h=cal({});
let nov=monthSec(h,0);
const d29=day(nov,29), d15=day(nov,15);
ok('the overdue bio sits on 29 Nov, in red', /class="cal-dl t-overdue" data-open="pDec"[^>]*>Bio · Means Test Update/.test(d29), d29);
ok('the overdue agreement on 15 Nov', /cal-dl t-overdue" data-open="pDec"/.test(d15));
ok('the held program\'s missing bio (due 30 Oct) is not in November', !/data-open="pHeld"[^>]*>Bio/.test(nov));
ok('each deadline opens its program', /cal-dl t-overdue" data-open="pDec"/.test(d29));
ok('it carries its tier in words for anyone not reading colour', /title="Biography due — Means Test Update \(0 of 2\) · Overdue"/.test(d29));
ok('the list under the grid includes deadlines, in date order',
   /class="cal-li cal-li-dl" data-open="pDec"><span class="cal-li-d t-overdue">Nov 15/.test(nov));
ok('the legend names the tiers', /Deadlines:<\/span>.*Overdue.*Urgent.*Coming up.*Later.*Complete/.test(h));

console.log('\nthe quarter (Q4), where the held program\'s deadlines fall in October:');
h=cal({span:'quarter'});
const oct=monthSec(h,0);
ok('they are grey: held, not overdue', /cal-dl t-held" data-open="pHeld"/.test(oct) && !/t-overdue" data-open="pHeld"/.test(oct));
const decm=monthSec(h,2);
ok('December shows the urgent agreement for January', /cal-dl t-urgent" data-open="pJan"/.test(day(decm,1)));
ok('and the coming-up bio, in amber not red', /cal-dl t-soon" data-open="pJan"/.test(day(decm,15)));
ok('the completed outline shows as complete', /cal-dl t-complete" data-open="pDec"/.test(day(decm,6)));

console.log('\nthe toggle:');
cal({}); fire('data-caldl','1');
ok('turns deadlines off', !/class="cal-dl/.test(html()));
ok('remembered per browser', global.__store['docket.calDeadlines']==='0');
fire('data-caldl','1');
ok('and on again', /class="cal-dl/.test(html()) && global.__store['docket.calDeadlines']==='1');
H.done();
