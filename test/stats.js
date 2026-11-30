// 1.2 — "Record statistics" as a panel of its own, and a prompt once due.
//
// The old control was a mini link in a panel header, easy to miss. These
// checks cut out the panel by its id and the prompt by its class, so the
// words "Record statistics" appearing anywhere else on the page (the prompt
// and the panel both carry them) cannot satisfy the wrong assertion.
const H=require('./lib/harness');
const {ok,html,block,fire,fireId,clearWiring}=H;
H.loadApp();
todayUTC=()=>new Date(Date.UTC(2026,10,30));

const prog=o=>Object.assign({slug:'x',kind:'paid',description:'d',note:'',archived:false,
  program_speakers:[],tasks:[]},o);
const P=[prog({id:'past',event_date:'2026-11-20',title:'Ran Last Week'}),
         prog({id:'done',event_date:'2026-11-10',title:'Ran And Recorded'}),
         prog({id:'next',event_date:'2027-01-14',title:'Not Yet Run'}),
         prog({id:'shelf',event_date:'2024-05-01',title:'Old Catalogue Entry',archived:true})];
const world=()=>{ programs=P; roster=[]; links={}; uploads={}; team=[]; categories=[];
  progCats={}; spkCats={}; metrics={done:{program_id:'done',registrations_total:100,live_attendees:60}};
  runSheet={}; progPeople={}; history=[]; session={user:{email:'coord@example.org'}}; };
const open=id=>{ world(); clearWiring(); view={name:'detail',id,tab:'upcoming',edit:false,editSpeaker:null,editStats:false}; render(); return html(); };

console.log('a program that has run and has nothing recorded:');
let h=open('past');
const prompt=block(h,'class="stats-prompt"');
ok('says so at the top of the page', prompt.includes('No statistics yet') && h.indexOf('stats-prompt') < h.indexOf('Speakers</span>'));
ok('with a real button, not a mini link', /<button class="btn primary" data-statsgo=/.test(prompt));
const panel=block(h,'id="stats-panel"');
ok('the panel is labelled Statistics', panel.includes('<h3 class="stats-title">Statistics</h3>'));
ok('and its button says what it does', /id="st-edit">Record statistics</.test(panel));
ok('the panel moves up, above the speakers, while it is due',
   h.indexOf('id="stats-panel"') < h.indexOf('Speakers</span>'));
ok('the button opens the form', fire('data-statsgo') && /id="st-reg"/.test(html()));

console.log('\na program that has run and has its numbers:');
h=open('done');
ok('no prompt', !h.includes('stats-prompt'));
ok('the figures show in the panel', block(h,'id="stats-panel"').includes('60%'));
ok('the button says Edit', /id="st-edit">Edit statistics</.test(h));

console.log('\na program still to come:');
h=open('next');
ok('no prompt', !h.includes('stats-prompt'));
ok('the panel is there, explaining when it is used',
   /recorded once the program has run/i.test(block(h,'id="stats-panel"')));
ok('below the speakers, where it was', h.indexOf('id="stats-panel"') > h.indexOf('Speakers</span>'));

console.log('\nthe season cards:');
world(); view={name:'season',tab:'all',id:null,cat:null}; layout='cards'; render(); h=html();
const cardOf=t=>{ const i=h.indexOf(t); return H.block(h.slice(h.lastIndexOf('<button class="card',i)), 'class="card'); };
ok('the card for the unrecorded past program says so', cardOf('Ran Last Week').includes('No statistics yet'));
ok('the recorded one does not', !cardOf('Ran And Recorded').includes('No statistics yet'));
ok('an upcoming one does not', !cardOf('Not Yet Run').includes('No statistics yet'));
world(); view={name:'season',tab:'catalog',id:null,cat:null}; render(); h=html();
ok('a catalogue entry is never chased', !cardOf('Old Catalogue Entry').includes('No statistics yet'));
H.done();
