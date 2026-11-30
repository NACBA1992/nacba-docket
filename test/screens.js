// Every screen in a real browser, at phone width and at desktop width.
//
// Serves the repository on a local port, swaps the Supabase import for
// test/lib/fake-supabase.js (fixture data, nothing leaves the machine), and
// visits the dashboard, programs, calendar, a program page and its notes,
// the roster, merge, import, vendors, defaults, the speaker packet and the
// agreement. On each it checks two things: nothing is wider than the screen
// (wide tables are allowed to scroll inside their own box), and the page
// threw no errors. Set SCREENS_OUT=/some/dir to keep a full-page screenshot
// of each. Needs Playwright; without it, this skips.
let chromium; try { ({chromium}=require('playwright')); } catch(e){ console.log('Playwright not installed — skipping the screen check'); process.exit(0); }
const http=require('http'),fs=require('fs'),path=require('path');
const ROOT=path.join(__dirname,'..'), OUT=process.env.SCREENS_OUT||'';
if(OUT) fs.mkdirSync(OUT,{recursive:true});
const FAKE=fs.readFileSync(path.join(__dirname,'lib','fake-supabase.js'),'utf8');
const srv=http.createServer((req,res)=>{ let p=decodeURIComponent(req.url.split('?')[0]); if(p==='/')p='/index.html';
  const f=path.join(ROOT,p); if(!f.startsWith(ROOT)||!fs.existsSync(f)){res.writeHead(404);return res.end();}
  res.writeHead(200,{'content-type':f.endsWith('.html')?'text/html':f.endsWith('.png')?'image/png':'application/octet-stream'}); fs.createReadStream(f).pipe(res); });
const today='2026-11-30';
const sp=(id,sid,name,on,o)=>Object.assign({id,topic:'Means test changes',confirmation:'confirmed',sort_order:0,
  speakers:{id:sid,full_name:name,preferred_title:'',firm:'Example Law LLP',address:'',email:sid+'@example.org',phone:'555-0100',pronunciation:'',headshot_location:'',bio_location:'',speaker_type:'debtor_attorney',name_audio_at:null},
  deliverables:['agreement','bio','headshot','outline','powerpoint'].map(it=>({id:id+'-'+it,item:it,received:on.includes(it)}))},o||{});
const task=(id,off,who)=>({id,offset_days:off,seq:0,task:'Registration opens — automated emails and calendar invite tested and proofread',owner_role:'Coordinator',source_ref:'§1.2',is_gate:false,gate_key:'',done:false,done_by:'',assignee_email:who,assignee_set:false});
const programs=[
  {id:'p1',slug:'a',event_date:'2026-12-20',title:'Chapter 13 Plan Confirmation in a Post-Purdue World: What Every Debtor’s Attorney Should Know',description:'d',note:'Sponsor logo due',kind:'paid',archived:false,venue:'',location:'',store_url:'',recording_url:'',updated_at:'2026-11-01',
   program_speakers:[sp('a','s1','Hon. Patricia Ellery-Montgomery',['agreement','bio']),sp('b','s2','Dana L. Whitfield, Esq.',['agreement','bio','headshot','outline'])],
   tasks:[task('t1',-28,'casey@example.org'),task('t2',-7,'casey@example.org'),task('t3',-1,'morgan@example.org')]},
  {id:'p2',slug:'b',event_date:'2027-02-10',title:'Exemptions Deep Dive',description:'',note:'',kind:'vendor',archived:false,program_speakers:[],tasks:[],updated_at:'2026-11-01'},
  {id:'p3',slug:'c',event_date:'2026-11-10',title:'Student Loans After the Rule',description:'d',note:'',kind:'paid',archived:false,program_speakers:[sp('c','s3','Avery Brooks',['agreement'])],tasks:[],updated_at:'2026-11-01'}];
const FIX={ __session:{user:{email:'casey@example.org'}},
  programs, speakers:[{id:'s1',full_name:'Hon. Patricia Ellery-Montgomery',firm:'U.S. Bankruptcy Court',email:'s1@example.org',is_vendor:false,headshot_at:'2026-11-01',bio:'A long bio.',bio_short:'Short.'},
    {id:'s2',full_name:'Dana L. Whitfield, Esq.',firm:'Whitfield Law',email:'s2@example.org',is_vendor:true,vendor_note:'Bonanza Week booth 12'},
    {id:'s3',full_name:'Avery Brooks',firm:'Brooks LLP',email:'s3@example.org'},{id:'s4',full_name:'Dana Whitfield',firm:'',email:'s2@example.org'}],
  allowed_emails:[{email:'casey@example.org',full_name:'Casey Coordinator',role:'admin'},{email:'morgan@example.org',full_name:'Morgan Marketing',role:'marketing'}],
  program_people:[{program_id:'p1',role:'coordinator',email:'casey@example.org'}],
  program_metrics:[{program_id:'p3',registrations_total:180,live_attendees:122}],
  notes:[{id:'n1',program_id:'p1',item:'powerpoint',body:'Dana says the deck is coming Friday after the judge reviews slide 12.',author:'casey@example.org',created_at:'2026-11-29T10:00:00Z'}],
  role_defaults:[{id:'r1',role:'coordinator',email:'casey@example.org',effective_from:'2000-01-01'}],
  deliverable_types:[], agreement_signatures:[{id:'g1',program_speaker_id:'b',legal_name:'Dana Lynn Whitfield',signed_at:'2026-11-20T15:00:00Z'}],
  __rpc:{ import_profiles_preview:{ok:true,items:[{key:'u:1',kind:'headshot',source:'upload',speaker:'Avery Brooks',program:'Student Loans After the Rule',event_date:'2026-11-10',upload_id:'1',filename:'Avery_Brooks_headshot_final_FINAL_v3.jpg',size_bytes:2400000,format:'image/jpeg',ok:true,reason:''},
     {key:'u:2',kind:'bio',source:'upload',speaker:'Avery Brooks',program:'Student Loans After the Rule',event_date:'2026-11-10',upload_id:'2',filename:'Bio.docx',size_bytes:24000,ok:false,reason:'A DOCX file cannot be read here — download it and paste the text into the profile'}]},
   speaker_packet:{program:{title:'Chapter 13 Plan Confirmation in a Post-Purdue World: What Every Debtor’s Attorney Should Know',event_date:'2026-12-20',kind:'paid',start_time:'12:00',duration_minutes:240,description:'d'},
     speaker:{full_name:'Hon. Patricia Ellery-Montgomery',preferred_title:'Judge',firm:'U.S. Bankruptcy Court',address:'',email:'s1@example.org',phone:'',pronunciation:'',has_name_audio:false},
     topic:'Confirmation',confirmation:'confirmed',co_speakers:[{full_name:'Dana L. Whitfield, Esq.',firm:'Whitfield Law',email:'s2@example.org',confirmed:true,topic:''}],
     deliverables:[{item:'agreement',received:false},{item:'bio',received:true},{item:'outline',received:false,scope:'program',program_received:true},{item:'powerpoint',received:false,scope:'program',program_received:false,not_needed:true}],
     uploads:[], signature:null},
   speaker_bio:{ok:true,bio:'Long bio',bio_short:'Short',linkedin:'',bio_mode:'program',program_bio:'For this program.',program_bio_short:'Short for this.'} } };
srv.listen(0, async()=>{ const PORT=srv.address().port; try {
  const b=await chromium.launch(); const results=[]; let fails=0;
  for (const [vw,vh,tag] of [[390,844,'phone'],[1280,900,'desk']]) {
    const ctx=await b.newContext({viewport:{width:vw,height:vh},deviceScaleFactor:1});
    await ctx.addInitScript(`window.__FIX=${JSON.stringify(FIX)}; Date.now=()=>new Date('${today}T17:00:00Z').getTime();`);
    await ctx.route('https://esm.sh/**', r=>r.fulfill({contentType:'application/javascript',body:FAKE}));
    const page=await ctx.newPage(); const errs=[]; page.on('pageerror',e=>errs.push(e.message));
    const check=async(name)=>{ await page.waitForTimeout(250);
      const o=await page.evaluate(()=>({sw:document.documentElement.scrollWidth, w:window.innerWidth,
        wide:[...document.querySelectorAll('body *')].filter(e=>{const r=e.getBoundingClientRect(); return r.right>window.innerWidth+1 && getComputedStyle(e).position!=='fixed' && !e.closest('.dk-scroll,.pk-scroll');}).slice(0,4).map(e=>e.tagName+'.'+e.className+':'+Math.round(e.getBoundingClientRect().right))}));
      const bad=o.sw>o.w+1; if(bad) fails++;
      results.push(`    ${bad?'FAIL':'ok  '} ${tag} ${name}: ${o.sw}px wide in a ${o.w}px window ${bad?o.wide.join(' '):''}`);
      if(OUT) await page.screenshot({path:`${OUT}/${tag}-${name}.png`,fullPage:true}); };
    const click=async sel=>{ await page.click(sel); };
    await page.goto('http://localhost:'+PORT+'/index.html'); await check('dashboard');
    await click('[data-dashopen="p1"]'); await check('dashboard-open');
    await click('#programs-btn'); await check('programs');
    await page.click('[data-layout="calendar"]'); await check('calendar'); await page.click('[data-layout="cards"]');
    await page.goto('about:blank'); await page.goto('http://localhost:'+PORT+'/index.html#p=p1'); await check('program');
    await page.click('[data-ntopen="powerpoint"]'); await check('program-notes');
    await click('#roster-btn'); await check('roster');
    await page.click('[data-mergewith=""]'); await page.click('[data-mergepair]'); await check('merge');
    await click('#roster-btn'); await page.click('#imp-open'); await check('import');
    await click('#vendors-btn'); await check('vendors');
    await click('#assign-btn'); await page.click('[data-defaults]'); await check('defaults');
    await page.goto('http://localhost:'+PORT+'/speaker.html?k=tttttttttttttttttttttttt'); await check('packet');
    await page.goto('http://localhost:'+PORT+'/agreement.html?k=tttttttttttttttttttttttt'); await check('agreement');
    if(errs.length) fails++;
    results.push(`    ${errs.length?'FAIL':'ok  '} ${tag}: ${errs.length?'page errors: '+errs.join(' | '):'no page errors'}`);
    await ctx.close();
  }
  console.log(results.join('\n')); await b.close(); srv.close();
  console.log(fails?'\n'+fails+' FAILED':'\nall passed'); process.exit(fails?1:0);
 } catch(e){ console.log('FAILED',e.message); srv.close(); process.exit(1); } });
