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

const {execFileSync}=require('child_process'),fs=require('fs'),os=require('os'),path=require('path');
const sections=h=>{ const out={}; const re=/<section><h2>([^<]+)<\/h2>([\s\S]*?)<\/section>/g; let m;
  while((m=re.exec(h))) out[m[1]]=m[2]; return out; };
const words=h=>String(h).replace(/<textarea[\s\S]*?<\/textarea>/g,'').replace(/<div class="exceptions">[\s\S]*?<\/div>/g,'')
  .replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim();

console.log('\n3.4 the agreement\'s words are unchanged:');
let old=null;
try { old=execFileSync('git',['show','9ed98c3:agreement.html'],{cwd:H.ROOT,encoding:'utf8',stdio:['ignore','pipe','ignore']}); } catch(e){}
if(!old){ console.log('    --   the pre-build agreement is not in this checkout\'s history; skipping the word-for-word check'); }
else {
  const f=path.join(fs.mkdtempSync(path.join(os.tmpdir(),'nacba-agr-')),'agreement.html'); fs.writeFileSync(f,old);
  [['paid','0'],['vendor','1']].forEach(([kind,v])=>{
    const before=sections(execFileSync(process.execPath,[path.join(__dirname,'lib','old-agreement.js'),f,v],{encoding:'utf8'}));
    render(data({program:{title:'Four Hour Workshop',event_date:'2027-03-10',kind,start_time:'12:00',duration_minutes:90}}));
    const after=sections(html());
    const heads=Object.keys(before);
    ok('a '+kind+' agreement has the same '+heads.length+' sections, in the same order', JSON.stringify(heads)===JSON.stringify(Object.keys(after).filter(k=>heads.includes(k))));
    const diff=heads.filter(k=>words(before[k])!==words(after[k]));
    ok('and every word of every one of them is the same', !diff.length, diff.map(k=>k+':\n  was '+words(before[k]).slice(0,160)+'\n  now '+words(after[k]).slice(0,160)).join('\n'));
  });
}

console.log('\n3.4 signing on screen:');
render(data());
let h=html();
ok('no "print to sign" and no "upload it" any more', !/id="print"/.test(h) && !/upload it from your packet/.test(h) && !/class="sig-line"/.test(h));
const sign=H.block(h,'id="sign"');
ok('a box for the full legal name, an "I agree" tick, and a Sign button',
   /id="sg-name"/.test(sign) && /id="sg-agree"/.test(sign) && /<b>I agree<\/b>/.test(sign) && /id="sg-go">Sign</.test(sign));
ok('the exceptions section has somewhere to write', /<textarea id="sg-exc"/.test(h));
ok('what is signed is the agreement as shown', /Speaker Consent/.test(lastText) && /Respectful Participation/.test(lastText) &&
   /Guidelines for Materials/.test(lastText) && /Speaker: Pat Example/.test(lastText) && !/<[a-z]/.test(lastText));

(async()=>{
  H.rpcCalls.length=0;
  H.setVal('sg-name','  Pat   Q.  Example '); H.setVal('sg-agree','',{checked:false});
  H.fireId('sg-go'); await H.tick();
  ok('without "I agree" nothing is sent', !H.rpcCalls.length && /I agree/.test(H.st['sg-msg'].textContent));
  H.setVal('sg-name','P'); H.setVal('sg-agree','',{checked:true}); H.fireId('sg-go'); await H.tick();
  ok('nor without a name', !H.rpcCalls.length);
  H.setVal('sg-name','  Pat   Q.  Example '); H.setVal('sg-exc','Slides 4-6 are from a colleague, with permission.');
  H.setReply(c=>c.rpc==='speaker_sign_agreement' ? {data:{ok:true,legal_name:'Pat Q. Example',signed_at:'2026-11-30T15:04:05Z',sha256:'ab'.repeat(32)},error:null} : null);
  H.fireId('sg-go'); await H.tick(); await H.tick();
  const r=H.rpcCalls.find(x=>x.name==='speaker_sign_agreement');
  ok('signing sends the name (tidied), the tick, the exceptions and the text shown',
     r && r.args.p_legal_name==='Pat Q. Example' && r.args.p_agree===true && /colleague/.test(r.args.p_exceptions) &&
     r.args.p_text===lastText && r.args.tok.length>=16, JSON.stringify(r&&{...r.args,p_text:'…'}));
  h=html();
  ok('the page then says who signed and when', /<b>Signed<\/b> by Pat Q. Example on November 30, 2026/.test(h));
  ok('and offers the signed copy, with the form put away', /id="sg-pdf"/.test(h) && /<div id="sg-form" hidden>/.test(h));
  let blob=null; URL.createObjectURL=b=>{blob=b; return 'blob:x';};
  H.fireId('sg-pdf');
  ok('which is a PDF', blob && blob.type==='application/pdf');
  const pdf=Buffer.from(await blob.arrayBuffer()).toString('latin1');
  ok('a real one, with the name, the time, the fingerprint and the agreement in it',
     /^%PDF-1\.4/.test(pdf) && /%%EOF\n$/.test(pdf) && pdf.includes('(Full legal name: Pat Q. Example)') &&
     pdf.includes('2026-11-30 15:04:05 UTC') && pdf.includes('abababab') && pdf.includes('(Speaker Consent)'));
  ok('the exceptions are in it too', pdf.includes('colleague, with permission'));
  H.setReply(null);
  H.done();
})();
