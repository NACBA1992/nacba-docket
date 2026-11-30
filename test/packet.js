// The speaker packet page (speaker.html), for the Phase 1–3 build.
// bio.js already covers the bio builder and the headshot; this file covers
// what the build adds to the packet. Each block says which item it is for.
const H=require('./lib/harness');
const {ok,html,block}=H;
H.loadPage('speaker.html');
todayUTC=()=>new Date(Date.UTC(2026,10,30));

const packet=o=>Object.assign({
  program:{title:'Four Hour Workshop',event_date:'2027-03-10',kind:'paid',
           start_time:'12:00',duration_minutes:240},
  speaker:{full_name:'Pat Example',preferred_title:'',firm:'',address:'',
           email:'pat@example.org',phone:'',pronunciation:'',has_name_audio:false},
  co_speakers:[],deliverables:[],uploads:[],topic:''},o||{});

console.log('1.1 the length, as the speaker sees it:');
render(packet());
const when=H.slice(html(),'<p class="when">','</p>');
ok('the packet says 4 hours', when.includes('4 hours'), when);
ok('and ends at 4:00 p.m.', when.includes('12:00 – 4:00 p.m. Pacific'), when);
render(packet({program:{title:'Default',event_date:'2027-03-10',kind:'paid'}}));
ok('a packet from a database without the new columns still reads 12:00 to 1:30',
   H.slice(html(),'<p class="when">','</p>').includes('12:00 – 1:30 p.m. Pacific'));

module.exports={packet};
if(require.main===module) H.done();
