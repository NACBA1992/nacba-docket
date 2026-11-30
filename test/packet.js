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

console.log('\n1.3 an upload is a receipt, on the speaker side too:');
render(packet({deliverables:[{item:'outline',received:false}],
  uploads:[{id:'u1',kind:'outline',filename:'outline.pdf',size_bytes:1000,uploaded_at:'2026-11-29T10:00:00Z'}]}));
const outlineRow=H.block(html(),'Written materials — due');
ok('a file just sent reads as received, not "you sent this"',
   /received/.test(H.slice(html(),'Written materials — due','</span></span>')) && !/you sent this/.test(html()));

console.log('\n2.3 one per program, as the speaker sees it:');
render(packet({deliverables:[{item:'outline',received:false,scope:'program',program_received:true},
                             {item:'bio',received:false,scope:'speaker',program_received:true},
                             {item:'headshot',received:false,scope:'speaker',program_received:false}]}));
ok('a co-panelist\'s outline covers this speaker too',
   /received from a co-panelist/.test(H.slice(html(),'Written materials — due','</span></span>')));
ok('but a co-panelist\'s bio does not', !/received/.test(H.slice(html(),'Biography and headshot','</span></span>')));

console.log('\n2.4 not needed, as the speaker sees it:');
render(packet({deliverables:[{item:'powerpoint',received:false,scope:'program',program_received:false,not_needed:true,not_needed_reason:'No slides'}]}));
ok('an item marked not needed says so, and is not "awaiting"',
   /not needed/.test(H.slice(html(),'PowerPoint — due','</span></span>')) && !/awaiting/.test(H.slice(html(),'PowerPoint — due','</span></span>')));

module.exports={packet};
if(require.main===module) H.done();
