// 3.6 — the featured speaker card for social posts.
//
// Two halves. In Node: what goes on the card and in the caption, and that one
// click fetches the headshot, draws, saves a PNG and copies the caption. In a
// real browser (Playwright, where installed): the drawing itself, because a
// stub canvas would say yes to anything — the same reason convert.js exists.
const fs=require('fs'),path=require('path'),os=require('os'),{execFileSync}=require('child_process');
const H=require('./lib/harness');
const {ok,html,fire,clearWiring,rpcCalls}=H;
H.loadApp();
todayUTC=()=>new Date(Date.UTC(2026,10,30));

const ps={id:'ps1',topic:'',confirmation:'confirmed',sort_order:0,deliverables:[],
  speakers:{id:'s1',full_name:'Hon. Pat Ellery',preferred_title:'Bankruptcy Judge',firm:'U.S. Bankruptcy Court'}};
const P=[{id:'p1',slug:'a',event_date:'2027-01-14',kind:'paid',title:'What Judges Wish Debtors’ Lawyers Knew',description:'d',note:'',
  archived:false,store_url:'https://example.org/store/judges',program_speakers:[ps],tasks:[]}];
const world=()=>{ programs=P; roster=[{...ps.speakers}]; links={}; uploads={}; team=[]; categories=[]; progCats={}; spkCats={};
  metrics={}; runSheet={}; progPeople={}; history=[]; bios={s1:{id:'s1',headshot_at:'2026-11-01T00:00:00Z'}};
  session={user:{email:'coord@example.org'}}; };

(async()=>{
  world();
  console.log('what goes on the card:');
  const info=featuredInfo(P[0],ps);
  ok('photo, name, title, firm and program', info.name==='Hon. Pat Ellery' && info.title==='Bankruptcy Judge' &&
     info.firm==='U.S. Bankruptcy Court' && info.program==='What Judges Wish Debtors’ Lawyers Knew');
  ok('and when', info.when==='Thu, January 14, 2027 · 12:00–1:30 PT');
  ok('the caption says it in words, with the store link', /^Featured speaker: Hon. Pat Ellery, Bankruptcy Judge, U.S. Bankruptcy Court\./.test(info.caption) &&
     /12:00 – 1:30 p.m. Pacific/.test(info.caption) && info.caption.includes('https://example.org/store/judges'));

  console.log('\none click:');
  clearWiring(); view={name:'detail',id:'p1',tab:'upcoming',edit:false,editSpeaker:null}; render();
  ok('each speaker on a program has the button', /data-feature="ps1"[^>]*>Featured card/.test(html()));
  const png=fs.readFileSync(path.join(__dirname,'fixtures','real.png')).toString('base64');
  H.setReply(c=>c.rpc==='speaker_headshot' ? {data:{ok:true,mime:'image/png',b64:png},error:null} : null);
  let drew=null; drawFeaturedCard=async(i,shot,logo)=>{ drew={i,shot}; return {type:'image/png'}; };
  loadImg=async src=>({src,width:48,height:48});
  const saved=[]; saveBlob=(b,n)=>saved.push(n); global.__clip='';
  fire('data-feature','ps1'); for(let k=0;k<6;k++) await H.tick();
  ok('fetches the headshot', rpcCalls.some(r=>r.name==='speaker_headshot' && r.args.sid==='s1'));
  ok('draws the card with it', drew && drew.shot && /^blob:/.test(drew.shot.src));
  ok('saves a PNG named for the speaker', saved[0]==='Hon-Pat-Ellery-featured-speaker.png');
  ok('and copies the caption', /^Featured speaker: Hon. Pat Ellery/.test(global.__clip));
  bios={s1:{id:'s1'}}; drew=null; saved.length=0;
  fire('data-feature','ps1'); for(let k=0;k<6;k++) await H.tick();
  ok('with no headshot on file it still makes the card, with initials', drew && drew.shot===null && saved.length===1);
  H.setReply(null);

  console.log('\nthe drawing, in a real browser:');
  let pw=null; try { pw=require('playwright'); } catch(e){}
  if(!pw){ console.log('    --   Playwright not installed — skipping the browser half'); return H.done(); }
  const src=H.src('index.html').split('<script type="module">')[1];
  const grab=name=>{ const i=src.indexOf(name); let d=0,j=src.indexOf('{',i); for(;;j++){ if(src[j]==='{')d++; else if(src[j]==='}'){ if(--d===0){j++;break;} } } return src.slice(i,j); };
  const lib=[grab('function canvasLines('), grab('async function drawFeaturedCard(')].join('\n');
  const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'nacba-card-')), page=path.join(tmp,'card.html');
  fs.writeFileSync(page,`<!doctype html><meta charset="utf-8"><pre id="out">running</pre><script>
${lib}
(async()=>{ const img=new Image(); img.src="data:image/png;base64,${png}"; await img.decode();
  const info=${JSON.stringify(info)};
  const blob=await drawFeaturedCard(info,img,null), noShot=await drawFeaturedCard(info,null,null);
  const bmp=await createImageBitmap(blob); const c=document.createElement('canvas'); c.width=bmp.width; c.height=bmp.height;
  const g=c.getContext('2d'); g.drawImage(bmp,0,0); const px=(x,y)=>Array.from(g.getImageData(x,y,1,1).data).slice(0,3).join(',');
  document.getElementById('out').textContent=JSON.stringify({type:blob.type,w:bmp.width,h:bmp.height,corner:px(5,5),centre:px(540,330),
    size:blob.size, noShotSize:noShot&&noShot.size, url:URL.createObjectURL(blob)});
})().catch(e=>document.getElementById('out').textContent='FAIL '+e.message);
</script>`);
  const b=await pw.chromium.launch(); const pg=await b.newPage();
  await pg.goto('file://'+page);
  await pg.waitForFunction(()=>document.getElementById('out').textContent!=='running',null,{timeout:20000}).catch(()=>{});
  const out=await pg.textContent('#out'); let r={}; try{ r=JSON.parse(out); }catch(e){}
  ok('it is a 1080 × 1080 PNG', r.type==='image/png' && r.w===1080 && r.h===1080, out.slice(0,200));
  ok('on NACBA navy', r.corner==='11,36,58');
  ok('with the headshot in the circle, not navy', r.centre && r.centre!=='11,36,58');
  ok('and without a headshot it still draws', r.noShotSize>1000);
  if(process.env.CARD_SHOT){ const shot=await pg.evaluate(async u=>{ const a=await fetch(u); const buf=new Uint8Array(await a.arrayBuffer()); let s=''; buf.forEach(x=>s+=String.fromCharCode(x)); return btoa(s); }, r.url);
    fs.writeFileSync(process.env.CARD_SHOT, Buffer.from(shot,'base64')); }
  await b.close(); fs.rmSync(tmp,{recursive:true,force:true});
  H.done();
})();
