// The speaker agreement page (agreement.html), for the Phase 1–3 build.
const H=require('./lib/harness');
const {ok,html}=H;
H.loadPage('agreement.html');

const data=o=>Object.assign({
  program:{title:'Four Hour Workshop',event_date:'2027-03-10',kind:'paid',
           start_time:'12:00',duration_minutes:240},
  speaker:{full_name:'Pat Example',preferred_title:'',firm:'',address:'',
           email:'pat@example.org',phone:'',pronunciation:''},
  topic:'',deliverables:[],uploads:[]},o||{});

console.log('1.1 the length, in the agreement:');
render(data());
const party=H.slice(html(),'<dt>Event</dt>','</dl>');
ok('the agreement gives the real end time', party.includes('12:00 – 4:00 p.m. Pacific'), party);
ok('and the length', party.includes('<dt>Length</dt><dd>4 hours</dd>'), party);

if(require.main===module) H.done();
