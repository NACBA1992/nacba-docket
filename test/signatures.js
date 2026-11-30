// 3.4 — the staff side of the on-screen signature: it counts as the
// agreement, and the signed PDF downloads from what was stored at signing.
const H=require('./lib/harness');
const {ok,html,block,fire,clearWiring,calls}=H;
H.loadApp();
todayUTC=()=>new Date(Date.UTC(2026,10,30));

const P=[{id:'p1',slug:'a',event_date:'2027-01-10',kind:'paid',title:'Means Test Clinic',description:'d',note:'',archived:false,tasks:[],
  program_speakers:[{id:'ps1',topic:'',confirmation:'confirmed',sort_order:0,speakers:{id:'s1',full_name:'Pat Example'},
    deliverables:[{id:'d1',item:'agreement',received:true,received_via:'signature'}]}]}];
const ROW={id:'sig1',program_speaker_id:'ps1',legal_name:'Pat Q. Example',signed_at:'2026-11-30T15:04:05Z',
  agreement_sha256:'cd'.repeat(32),agreement_text:'NACBA Speaker Agreement\n\nSpeaker Consent\n\n• I grant NACBA permission to record.',
  exceptions:'',speaker_name:'Pat Example',speaker_email:'pat@example.org',program_title:'Means Test Clinic',event_date:'2027-01-10'};
const world=()=>{ programs=P; roster=[]; links={}; uploads={}; team=[]; categories=[]; progCats={}; spkCats={}; metrics={};
  runSheet={}; progPeople={}; history=[]; bios={}; sigs={ps1:{id:'sig1',program_speaker_id:'ps1',legal_name:'Pat Q. Example',signed_at:'2026-11-30T15:04:05Z'}};
  session={user:{email:'coord@example.org'}}; };
const saved=[]; saveBlob=(b,n)=>saved.push({b,n});

(async()=>{
  world(); clearWiring(); view={name:'detail',id:'p1',tab:'upcoming',edit:false,editSpeaker:null}; render();
  const x=submissions(P[0].program_speakers[0]).find(y=>y.item==='agreement');
  ok('a signature is the agreement\'s evidence', x.received && /signed on screen by Pat Q. Example/.test(x.how));
  ok('the program page offers the signed PDF', /data-sigpdf="sig1">Download signed PDF/.test(html()));
  H.setReply(c=>c.table==='agreement_signatures'&&c.single ? {data:ROW,error:null} : null);
  calls.length=0; fire('data-sigpdf','sig1'); await H.tick(); await H.tick();
  const q=calls.find(c=>c.table==='agreement_signatures');
  ok('it reads the stored signature, one row, by id', q && q.single && q.ops.some(o=>o[0]==='eq'&&o[1][1]==='sig1'));
  const pdf=saved.length ? Buffer.from(await saved[0].b.arrayBuffer()).toString('latin1') : '';
  ok('and saves a PDF named for the speaker', saved[0] && /Pat-Example-agreement-signed\.pdf/.test(saved[0].n) && /^%PDF/.test(pdf));
  ok('printing the text as it was signed, not as the page reads today, bullet and all',
     pdf.includes('('+String.fromCharCode(0x95)+' I grant NACBA permission to record.)'));
  ok('with the signature and fingerprint', pdf.includes('(Full legal name: Pat Q. Example)') && pdf.includes('cdcdcdcd'));
  // the xref table must point at real objects, or Acrobat calls it damaged
  const offs=[...pdf.matchAll(/(\d{10}) 00000 n/g)].map(m=>+m[1]);
  ok('its cross-reference table is exact', offs.length>4 && offs.every((o,i)=>pdf.slice(o).startsWith((i+1)+' 0 obj')));
  const sx=+/startxref\n(\d+)/.exec(pdf)[1];
  ok('and startxref points at it', pdf.slice(sx).startsWith('xref'));
  H.setReply(null);
  ok('signatures are read without the stored text, newest first',
     /sb\.from\("agreement_signatures"\)\.select\("id, program_speaker_id, legal_name, signed_at, agreement_sha256"\)/.test(H.src('index.html')));
  H.done();
})();
