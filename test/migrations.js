// The migrations, run for real against a throwaway Postgres.
//
// Every other test here checks the browser side. This one applies every
// file in supabase/migrations to an empty database, in order, then applies
// this build's migration a second time (every migration must be safe to
// re-run), and then asserts on what the database actually does -- the
// triggers, the token-checked functions, and row level security as the
// anonymous and signed-in roles see it.
//
// It needs a Postgres server. Point it at one with PGTEST_HOST and
// PGTEST_PORT (and PGTEST_USER if not "postgres"); otherwise it tries
// `psql` on the default socket. With neither it skips, the way convert.js
// skips without Chrome. test/supabase-shim.sql stands in for the parts of
// Supabase a plain Postgres does not have.
//
// The verify_* migrations check the 2026 seed, which is not in this
// repository, so on an empty database they are expected to complain. They
// are run and their complaint is ignored; every other file must apply.
const fs=require('fs'),path=require('path'),{spawnSync}=require('child_process');

const ROOT=path.join(__dirname,'..'), MIG=path.join(ROOT,'supabase','migrations');
const BUILD='20261130000100_phase_1_3.sql';
const args=process.env.PGTEST_HOST
  ? ['-h',process.env.PGTEST_HOST,'-p',process.env.PGTEST_PORT||'5432','-U',process.env.PGTEST_USER||'postgres']
  : ['-U',process.env.PGTEST_USER||'postgres'];
const DB='nacba_test_'+process.pid;

const psql=(db,extra,input)=>spawnSync('psql',[...args,'-X','-q','-v','ON_ERROR_STOP=1','-d',db,...extra],
  {encoding:'utf8',input});
const probe=spawnSync('psql',[...args,'-X','-At','-d','postgres','-c','select 1'],{encoding:'utf8'});
if(probe.error||probe.status!==0){
  console.log('no Postgres reachable — skipping the migration test (set PGTEST_HOST / PGTEST_PORT)');
  process.exit(0);
}

let fails=0;
const ok=(n,c,extra)=>{console.log((c?'    ok   ':'    FAIL ')+n+(c||!extra?'':'\n           '+extra)); if(!c)fails++;};

psql('postgres',['-c','drop database if exists '+DB,'-c','create database '+DB]);
const cleanup=()=>psql('postgres',['-c','drop database if exists '+DB]);

try {
  console.log('applying every migration to an empty database:');
  const shim=psql(DB,['-f',path.join(__dirname,'supabase-shim.sql')]);
  ok('the Supabase shim loads',shim.status===0,shim.stderr);
  const files=fs.readdirSync(MIG).filter(f=>f.endsWith('.sql')).sort();
  let broken=[];
  for(const f of files){
    const r=psql(DB,['-f',path.join(MIG,f)]);
    if(r.status!==0 && !/verify_/.test(f)) broken.push(f+': '+(r.stderr.match(/ERROR:.*/)||[''])[0]);
  }
  ok('all '+files.length+' apply in order (seed checks aside)',!broken.length,broken.join('\n           '));
  const again=psql(DB,['-f',path.join(MIG,BUILD)]);
  ok('this build\'s migration is safe to run a second time',again.status===0,again.stderr);

  // Run SQL as a given role and signed-in email; returns the trimmed output.
  // `as` is 'anon', 'staff' (on the allow-list) or 'owner' (no RLS at all).
  global.q=(sql,as)=>{
    const who = { anon:null, staff:'coord@example.org', marketing:'market@example.org',
                  stranger:'stranger@example.org' };
    const pre = !as ? '' : (as==='anon' ? 'set role anon;\n' : 'set role authenticated;\n') +
      "set request.jwt.claims to '" + (who[as] ? JSON.stringify({email:who[as]}) : '{}') + "';\n";
    const r=psql(DB,['-At','-f','-'],pre+sql);
    if(r.status!==0) return 'ERROR: '+(r.stderr.match(/ERROR:\s*(.*)/)||['',r.stderr])[1];
    return r.stdout.split('\n').filter(l=>l!=='' && l!=='SET').join('\n').trim();
  };

  // A small world to test in. Invented people only — this repo is public.
  q(`insert into allowed_emails (email, role, full_name) values
       ('coord@example.org','admin','Casey Coordinator'),
       ('market@example.org','marketing','Morgan Marketing'),
       ('chair1@example.org','emc_chair','Jordan Chair'),
       ('chair2@example.org','emc_chair','Riley Chair')
     on conflict do nothing;`);

  const one=(sql,as)=>q(sql,as);

  /* ---------------- 1.1 program length ---------------- */
  console.log('\n1.1 program length:');
  q(`insert into programs (id, slug, event_date, title, duration_minutes) values
       ('00000000-0000-0000-0000-0000000000a1','t-long','2027-03-10','Four Hour Workshop',240),
       ('00000000-0000-0000-0000-0000000000a2','t-default','2027-03-17','Default Length',default);
     insert into speakers (id, full_name, email) values
       ('00000000-0000-0000-0000-0000000000b1','Pat Example','pat@example.org');
     insert into program_speakers (id, program_id, speaker_id) values
       ('00000000-0000-0000-0000-0000000000c1','00000000-0000-0000-0000-0000000000a1','00000000-0000-0000-0000-0000000000b1');
     insert into speaker_links (program_speaker_id, token) values
       ('00000000-0000-0000-0000-0000000000c1','tok_aaaaaaaaaaaaaaaaaaaaaaaa');`);
  ok('a program with no length given is 90 minutes',
     one("select duration_minutes from programs where slug='t-default'")==='90');
  ok('a zero length is refused',
     /ERROR/.test(one("update programs set duration_minutes=0 where slug='t-default'")));
  const pk=one("select speaker_packet('tok_aaaaaaaaaaaaaaaaaaaaaaaa')->'program'",'anon');
  ok('the packet carries the length to the speaker', /"duration_minutes": 240/.test(pk), pk);
  ok('and the start time', /"start_time": "12:00"/.test(pk), pk);
  ok('an anonymous visitor still cannot read programs directly',
     one("select count(*) from programs",'anon')==='0');

  /* ---------------- 1.3 an upload marks the deliverable received ---------------- */
  console.log('\n1.3 an upload is a receipt:');
  const D=(item)=>one(`select received||'|'||received_via from deliverables
      where program_speaker_id='00000000-0000-0000-0000-0000000000c1' and item='${item}'`);
  ok('a new booking starts with nothing received', D('outline')==='false|');
  const up=one(`select speaker_upload('tok_aaaaaaaaaaaaaaaaaaaaaaaa','outline','outline.pdf','application/pdf',
      encode('%PDF-1.4 test'::bytea,'base64'))->>'ok'`,'anon');
  ok('the speaker can still upload through the token', up==='true', up);
  ok('the outline is now received, and says it came by upload', D('outline')==='true|upload', D('outline'));
  one(`select speaker_upload('tok_aaaaaaaaaaaaaaaaaaaaaaaa','other','thing.pdf','application/pdf',
      encode('%PDF-1.4 x'::bytea,'base64'))`,'anon');
  ok('an "other" file proves nothing and ticks nothing', D('agreement')==='false|');
  ok('received_on is stamped', one(`select received_on=current_date from deliverables
      where program_speaker_id='00000000-0000-0000-0000-0000000000c1' and item='outline'`)==='t');

  one(`select speaker_save_headshot('tok_aaaaaaaaaaaaaaaaaaaaaaaa','image/png',
      encode(decode('${require('fs').readFileSync(require('path').join(__dirname,'fixtures','real.png')).toString('hex')}','hex'),'base64'))`,'anon');
  ok('a headshot sent once satisfies the booking, via the profile', D('headshot')==='true|profile', D('headshot'));
  one(`select speaker_save_bio('tok_aaaaaaaaaaaaaaaaaaaaaaaa','A full bio.','Short.','')`,'anon');
  ok('so does a bio', D('bio')==='true|profile', D('bio'));

  q(`insert into programs (id, slug, event_date, title) values
       ('00000000-0000-0000-0000-0000000000a9','t-held','2025-01-10','Held Long Ago');
     insert into program_speakers (id, program_id, speaker_id) values
       ('00000000-0000-0000-0000-0000000000c9','00000000-0000-0000-0000-0000000000a9','00000000-0000-0000-0000-0000000000b1');`);
  one(`select speaker_save_bio('tok_aaaaaaaaaaaaaaaaaaaaaaaa','A newer full bio.','Short.','')`,'anon');
  ok('a program already held is left as it was', one(`select received from deliverables
      where program_speaker_id='00000000-0000-0000-0000-0000000000c9' and item='bio'`)==='f');

  one(`update deliverables set reviewed=true where program_speaker_id='00000000-0000-0000-0000-0000000000c1' and item='outline'`,'staff');
  ok('the reviewed tick records who, from the signed-in email',
     one(`select reviewed_by from deliverables where program_speaker_id='00000000-0000-0000-0000-0000000000c1' and item='outline'`)==='coord@example.org');
  one(`update deliverables set received=true where program_speaker_id='00000000-0000-0000-0000-0000000000c1' and item='powerpoint'`,'staff');
  ok('a box ticked by hand says so', D('powerpoint')==='true|staff');
  one(`update deliverables set received=false where program_speaker_id='00000000-0000-0000-0000-0000000000c1' and item='powerpoint'`,'staff');
  ok('and unticking clears how', D('powerpoint')==='false|');
  ok('someone not on the allow-list cannot touch deliverables',
     one(`update deliverables set reviewed=false returning 1`,'stranger')==='');

  /* ---------------- 1.5 merging duplicate speakers ---------------- */
  console.log('\n1.5 merging two profiles:');
  q(`insert into categories (id, name) values ('00000000-0000-0000-0000-0000000000f1','Merge Test Topic') on conflict do nothing;
     insert into speakers (id, full_name, email, firm, phone, notes) values
       ('00000000-0000-0000-0000-0000000000d1','Robin Q. Sample, Esq.','robin@example.org','Old Firm','111','note one'),
       ('00000000-0000-0000-0000-0000000000d2','Robin Sample','robin@example.org','New Firm','','note two');
     insert into speaker_categories values ('00000000-0000-0000-0000-0000000000d2','00000000-0000-0000-0000-0000000000f1');
     insert into programs (id, slug, event_date, title) values
       ('00000000-0000-0000-0000-0000000000e1','m1','2027-01-05','Merge One'),
       ('00000000-0000-0000-0000-0000000000e2','m2','2027-02-05','Merge Two');
     insert into program_speakers (id, program_id, speaker_id) values
       ('00000000-0000-0000-0000-0000000000e3','00000000-0000-0000-0000-0000000000e1','00000000-0000-0000-0000-0000000000d1'),
       ('00000000-0000-0000-0000-0000000000e4','00000000-0000-0000-0000-0000000000e2','00000000-0000-0000-0000-0000000000d2');
     insert into speaker_uploads (program_speaker_id, kind, filename, data) values
       ('00000000-0000-0000-0000-0000000000e4','outline','kept.pdf','x'::bytea);`);
  const K="'00000000-0000-0000-0000-0000000000d1'", Dr="'00000000-0000-0000-0000-0000000000d2'";
  ok('a stranger cannot merge', /Not permitted/.test(one(`select merge_speakers(${K},${Dr},'{}')`,'stranger')));
  ok('anonymous visitors cannot even call it', /permission denied/.test(one(`select merge_speakers(${K},${Dr},'{}')`,'anon')));
  ok('the same person twice is refused', /two different/.test(one(`select merge_speakers(${K},${K},'{}')`,'staff')));
  q(`insert into program_speakers (id, program_id, speaker_id) values
       ('00000000-0000-0000-0000-0000000000e5','00000000-0000-0000-0000-0000000000e1','00000000-0000-0000-0000-0000000000d2');`);
  const clash=one(`select merge_speakers(${K},${Dr},'{}')->>'error'`,'staff');
  ok('both booked on one program: refused, and it says which', /Merge One/.test(clash), clash);
  ok('and nothing moved', one(`select count(*) from program_speakers where speaker_id=${Dr}`)==='2');
  q(`delete from program_speakers where id='00000000-0000-0000-0000-0000000000e5'`);
  const res=one(`select merge_speakers(${K},${Dr},'{"full_name":"drop","firm":"drop"}')`,'staff');
  ok('the merge runs', /"ok": true/.test(res) && /"programs_moved": 1/.test(res), res);
  ok('the folded-in profile is gone', one(`select count(*) from speakers where id=${Dr}`)==='0');
  ok('both program histories now belong to the survivor',
     one(`select count(*) from program_speakers where speaker_id=${K}`)==='2');
  ok('the moved booking kept its upload',
     one(`select count(*) from speaker_uploads where program_speaker_id='00000000-0000-0000-0000-0000000000e4'`)==='1');
  ok('the chosen fields won, the rest stayed',
     one(`select full_name||'|'||firm||'|'||phone from speakers where id=${K}`)==='Robin Sample|New Firm|111');
  ok('notes from both are kept', one(`select notes from speakers where id=${K}`)==='note one\nnote two');
  ok('topic tags are combined', one(`select count(*) from speaker_categories where speaker_id=${K}`)==='1');
  ok('the change log says what was merged into what',
     /^Robin Sample <robin@example.org> merged into Robin Q. Sample, Esq.\|Robin Sample — 1 program moved across\|coord@example.org$/.test(
       one(`select old_value||'|'||new_value||'|'||changed_by from change_log where field='merged'`)));

  /* ---------------- 1.6 headshots: the database half of the HEIC fix ---------------- */
  console.log('\n1.6 headshots, checked by the database with the real fixtures:');
  const fx=f=>require('fs').readFileSync(require('path').join(__dirname,'fixtures',f));
  const save=(bytes,mime)=>one(`select speaker_save_headshot('tok_aaaaaaaaaaaaaaaaaaaaaaaa','${mime}',
      encode(decode('${bytes.toString('hex')}','hex'),'base64'))`,'anon');
  const heic=save(fx('photo.heic'),'image/jpeg');
  ok('the iPhone photo, labelled image/jpeg as Safari does, is refused', /"ok": false/.test(heic), heic);
  ok('and the speaker is told it is an iPhone photo', /HEIC|iPhone/i.test(heic), heic);
  const jpg=save(fx('real.jpg'),'image/jpeg');
  ok('a real JPEG is accepted', /"ok": true/.test(jpg), jpg);
  ok('stored exactly as sent, not resized or re-encoded',
     one(`select octet_length(headshot) from speakers where id='00000000-0000-0000-0000-0000000000b1'`)===String(fx('real.jpg').length));
  const cut=fx('real.jpg').subarray(0, fx('real.jpg').length-200);
  ok('a JPEG cut off mid-upload is refused', /"ok": false/.test(save(cut,'image/jpeg')));
  ok('a PNG labelled JPEG is stored as the PNG it is',
     (save(fx('real.png'),'image/jpeg'), one(`select headshot_mime from speakers where id='00000000-0000-0000-0000-0000000000b1'`)==='image/png'));

  /* ---------------- 1.7 default assignments ---------------- */
  console.log('\n1.7 default assignments:');
  q(`insert into role_defaults (role, email, effective_from) values
       (' Coordinator ','COORD@example.org','2000-01-01'),
       ('marketing','market@example.org','2000-01-01'),
       ('emc_chair','chair1@example.org','2000-01-01'),
       ('emc_chair','chair2@example.org','2027-01-01');`, 'staff');
  ok('role and email are folded to lower case, as program_people does',
     one(`select count(*) from role_defaults where role='coordinator' and email='coord@example.org'`)==='1');
  ok('the person who set a default is stamped', one(`select created_by from role_defaults where role='marketing'`)==='coord@example.org');
  ok('Jenny-style: chair1 on 31 December 2026', one(`select role_default('emc_chair','2026-12-31')`)==='chair1@example.org');
  ok('Tara-style: chair2 from 1 January 2027', one(`select role_default('emc_chair','2027-01-01')`)==='chair2@example.org');
  ok('a role with no default is nobody', one(`select role_default('moderator','2027-01-01')`)==='');
  q(`insert into programs (id, slug, event_date, title) values
       ('00000000-0000-0000-0000-00000000aa01','d1','2026-12-15','December Program'),
       ('00000000-0000-0000-0000-00000000aa02','d2','2027-02-15','February Program');
     insert into programs (id, slug, event_date, title, archived) values
       ('00000000-0000-0000-0000-00000000aa03','d3','2027-02-16','Catalogue Only',true);`,'staff');
  const PP=pid=>one(`select string_agg(role||'='||email||'('||set_by||')', ',' order by role) from program_people where program_id='${pid}'`);
  ok('a new December program gets the December defaults',
     PP('00000000-0000-0000-0000-00000000aa01')==='coordinator=coord@example.org(default),emc_chair=chair1@example.org(default),marketing=market@example.org(default)',
     PP('00000000-0000-0000-0000-00000000aa01'));
  ok('a new February program gets the new chair', /emc_chair=chair2@example.org/.test(PP('00000000-0000-0000-0000-00000000aa02')));
  ok('a catalogue entry gets nobody', PP('00000000-0000-0000-0000-00000000aa03')==='');
  ok('and the docket tasks follow: the coordinator\'s tasks are assigned',
     one(`select count(*) from tasks where program_id='00000000-0000-0000-0000-00000000aa01' and owner_role='Coordinator' and assignee_email='coord@example.org'`)!=='0');
  ok('the marketing tasks too', one(`select bool_and(assignee_email='market@example.org') from tasks
      where program_id='00000000-0000-0000-0000-00000000aa01' and owner_role='Marketing'`)==='t');
  one(`update program_people set email='market@example.org' where program_id='00000000-0000-0000-0000-00000000aa01' and role='coordinator'`,'staff');
  ok('a program can override its default, and only it changes',
     one(`select email from program_people where program_id='00000000-0000-0000-0000-00000000aa02' and role='coordinator'`)==='coord@example.org');
  one(`update role_defaults set email='chair1@example.org' where role='marketing'`,'staff');
  ok('changing a default later does not reach back into programs already made',
     /marketing=market@example.org/.test(PP('00000000-0000-0000-0000-00000000aa02')));
  ok('someone not on the allow-list cannot see the defaults', one(`select count(*) from role_defaults`,'stranger')==='0');

  // The pair that must agree: role_default (SQL) and defaultFor (index.html),
  // over the same rows and the dates either side of every boundary.
  {
    const H=require('./lib/harness'); H.loadApp();
    roleDefaults=one(`select json_agg(json_build_object('id',id,'role',role,'email',email,'effective_from',effective_from)) from role_defaults`);
    roleDefaults=JSON.parse(roleDefaults);
    const dates=['1999-12-31','2000-01-01','2026-12-30','2026-12-31','2027-01-01','2027-01-02','2030-06-01'];
    const roles=['coordinator','Coordinator ','marketing','emc_chair','EMC_CHAIR','moderator'];
    const bad=[];
    roles.forEach(r=>dates.forEach(d=>{
      const sql=one(`select role_default('${r}','${d}')`), js=defaultFor(r,d);
      if(sql!==js) bad.push(r+' '+d+': sql='+sql+' js='+js);
    }));
    ok('role_default (SQL) and defaultFor (JS) agree on all '+roles.length*dates.length+' cases', !bad.length, bad.join('; '));
    // and the inheritance pair still agrees on a program made from defaults
    progPeople={}; JSON.parse(one(`select json_agg(json_build_object('program_id',program_id,'role',role,'email',email)) from program_people`))
      .forEach(r=>{ (progPeople[r.program_id]=progPeople[r.program_id]||{})[r.role]=r.email; });
    const tasks=JSON.parse(one(`select json_agg(json_build_object('program_id',program_id,'owner_role',owner_role,'assignee_email',assignee_email))
      from tasks where program_id='00000000-0000-0000-0000-00000000aa02' and not assignee_set`));
    const drift=tasks.filter(t=>inheritedAssignee({id:t.program_id},t)!==t.assignee_email);
    ok('inherit_assignee (SQL) and inheritedAssignee (JS) still agree on every task', !drift.length, JSON.stringify(drift[0]));
  }

  /* ---------------- 2.3 per speaker or per program ---------------- */
  console.log('\n2.3 per speaker or per program:');
  ok('the defaults are seeded: outline and slides once per program',
     one(`select string_agg(item||'='||scope, ',' order by item) from deliverable_types`)===
       'agreement=speaker,bio=speaker,headshot=speaker,outline=program,powerpoint=program');
  q(`insert into speakers (id, full_name) values ('00000000-0000-0000-0000-0000000000b2','Co Panelist');
     insert into program_speakers (id, program_id, speaker_id) values
       ('00000000-0000-0000-0000-0000000000c2','00000000-0000-0000-0000-0000000000a1','00000000-0000-0000-0000-0000000000b2');
     insert into speaker_links (program_speaker_id, token) values
       ('00000000-0000-0000-0000-0000000000c2','tok_bbbbbbbbbbbbbbbbbbbbbbbb');`);
  const co=JSON.parse(one(`select speaker_packet('tok_bbbbbbbbbbbbbbbbbbbbbbbb')->'deliverables'`,'anon'));
  const coOut=co.find(d=>d.item==='outline'), coBio=co.find(d=>d.item==='bio');
  ok('a co-panelist\'s packet knows the outline is one per program', coOut.scope==='program');
  ok('and that the program already has it, though they sent nothing', coOut.received===false && coOut.program_received===true);
  ok('a per-speaker item is still theirs alone', coBio.scope==='speaker' && coBio.program_received===true && coBio.received===false);
  one(`update deliverable_types set scope='speaker' where item='outline'`,'staff');
  ok('staff can switch a type, and who did it is stamped',
     one(`select scope||'|'||updated_by from deliverable_types where item='outline'`)==='speaker|coord@example.org');
  ok('a stranger cannot', one(`update deliverable_types set scope='program' where item='bio' returning 1`,'stranger')==='');
  ok('the app sends an update, because an upsert is refused by RLS here',
     /violates row-level security/.test(one(`insert into deliverable_types (item,scope) values ('bio','program')
        on conflict (item) do update set scope=excluded.scope`,'staff')));
  ok('nor can anyone invent a type', /ERROR/.test(one(`insert into deliverable_types (item) values ('cake')`)));
  one(`update deliverable_types set scope='program' where item='outline'`,'staff');

  /* ---------------- 2.4 not needed ---------------- */
  console.log('\n2.4 not needed:');
  const NN=`where program_speaker_id='00000000-0000-0000-0000-0000000000c2' and item='headshot'`;
  ok('not needed without a reason is refused', /violates check constraint/.test(one(`update deliverables set not_needed=true ${NN}`,'staff')));
  one(`update deliverables set not_needed=true, not_needed_reason='  Judge: no photos  ' ${NN}`,'staff');
  ok('with one, it is kept (trimmed) and who is stamped',
     one(`select not_needed_reason||'|'||not_needed_by from deliverables ${NN}`)==='Judge: no photos|coord@example.org');
  const pkn=JSON.parse(one(`select speaker_packet('tok_bbbbbbbbbbbbbbbbbbbbbbbb')->'deliverables'`,'anon')).find(d=>d.item==='headshot');
  ok('the speaker\'s packet is told', pkn.not_needed===true && pkn.not_needed_reason==='Judge: no photos');
  one(`update deliverables set not_needed=false ${NN}`,'staff');
  ok('undoing clears the reason and the stamp', one(`select not_needed_reason||'|'||not_needed_by from deliverables ${NN}`)==='|');

  /* ---------------- 3.1 the profile pulled into every booking ---------------- */
  console.log('\n3.1 the profile, pulled into a new booking:');
  // b1 (Pat Example) has a headshot and a bio from the 1.3 / 1.6 checks above.
  q(`insert into programs (id, slug, event_date, title) values ('00000000-0000-0000-0000-00000000bb01','pf1','2027-05-05','Returning Speaker');
     insert into program_speakers (id, program_id, speaker_id) values
       ('00000000-0000-0000-0000-00000000bb02','00000000-0000-0000-0000-00000000bb01','00000000-0000-0000-0000-0000000000b1'),
       ('00000000-0000-0000-0000-00000000bb03','00000000-0000-0000-0000-00000000bb01','00000000-0000-0000-0000-0000000000b2');`,'staff');
  const PF=(ps,it)=>one(`select received||'|'||received_via from deliverables where program_speaker_id='${ps}' and item='${it}'`);
  ok('a returning speaker\'s headshot is in on the way in', PF('00000000-0000-0000-0000-00000000bb02','headshot')==='true|profile');
  ok('and their bio', PF('00000000-0000-0000-0000-00000000bb02','bio')==='true|profile');
  ok('the agreement is never carried over', PF('00000000-0000-0000-0000-00000000bb02','agreement')==='false|');
  ok('someone with nothing on file starts with nothing', PF('00000000-0000-0000-0000-00000000bb03','headshot')==='false|' &&
     PF('00000000-0000-0000-0000-00000000bb03','bio')==='false|');

  /* ---------------- 3.2 per-program bios ---------------- */
  console.log('\n3.2 a bio for one program:');
  // token aaa.. is booking c1 (Pat Example, b1) on the 240-minute workshop
  const defBefore=one(`select bio||'|'||bio_short from speakers where id='00000000-0000-0000-0000-0000000000b1'`);
  let r=one(`select speaker_save_program_bio('tok_aaaaaaaaaaaaaaaaaaaaaaaa','program','For this workshop only.','Short, for here.',false)->>'ok'`,'anon');
  ok('a speaker can save a bio for this program through the token', r==='true', r);
  ok('it is kept on the booking', one(`select bio_mode||'|'||program_bio from program_speakers where id='00000000-0000-0000-0000-0000000000c1'`)==='program|For this workshop only.');
  ok('and the default is untouched', one(`select bio||'|'||bio_short from speakers where id='00000000-0000-0000-0000-0000000000b1'`)===defBefore);
  const sb2=JSON.parse(one(`select speaker_bio('tok_aaaaaaaaaaaaaaaaaaaaaaaa')`,'anon'));
  ok('the packet reads both back', sb2.bio_mode==='program' && sb2.program_bio_short==='Short, for here.' && sb2.bio===defBefore.split('|')[0]);
  one(`select speaker_save_program_bio('tok_aaaaaaaaaaaaaaaaaaaaaaaa','program','Make this my default too.','Default now.',true)`,'anon');
  ok('only "also make this my default" reaches the profile',
     one(`select bio||'|'||bio_updated_by from speakers where id='00000000-0000-0000-0000-0000000000b1'`)==='Make this my default too.|speaker');
  one(`select speaker_save_program_bio('tok_aaaaaaaaaaaaaaaaaaaaaaaa','default','','',false)`,'anon');
  ok('switching back to the default keeps the program text for later',
     one(`select bio_mode||'|'||program_bio from program_speakers where id='00000000-0000-0000-0000-0000000000c1'`)==='default|Make this my default too.');
  ok('an empty program bio is refused', /Write the biography/.test(one(`select speaker_save_program_bio('tok_aaaaaaaaaaaaaaaaaaaaaaaa','program','  ','',false)->>'error'`,'anon')));
  ok('a nonsense mode is refused', /Choose/.test(one(`select speaker_save_program_bio('tok_aaaaaaaaaaaaaaaaaaaaaaaa','cake','x','',false)->>'error'`,'anon')));
  q(`update speaker_links set revoked=true where token='tok_bbbbbbbbbbbbbbbbbbbbbbbb'`);
  ok('a revoked link cannot', /no longer active/.test(one(`select speaker_save_program_bio('tok_bbbbbbbbbbbbbbbbbbbbbbbb','program','x','',false)->>'error'`,'anon')));
  q(`update speaker_links set revoked=false where token='tok_bbbbbbbbbbbbbbbbbbbbbbbb'`);
  ok('anonymous visitors still cannot read program_speakers', one(`select count(*) from program_speakers`,'anon')==='0');
  one(`update program_speakers set bio_mode='program', program_bio='Staff wrote this one.' where id='00000000-0000-0000-0000-0000000000c2'`,'staff');
  ok('staff writing a program bio leave the default alone',
     one(`select bio from speakers where id='00000000-0000-0000-0000-0000000000b2'`)==='');

  /* ---------------- 3.3 the import tool ---------------- */
  console.log('\n3.3 importing from past programs (preview, then a confirmed copy):');
  const hex=f=>require('fs').readFileSync(require('path').join(__dirname,'fixtures',f)).toString('hex');
  q(`insert into speakers (id, full_name) values ('00000000-0000-0000-0000-00000000cc01','Old Timer'),
                                                ('00000000-0000-0000-0000-00000000cc02','Has Everything');
     update speakers set headshot='\\x00'::bytea, bio='Already here.' where id='00000000-0000-0000-0000-00000000cc02';
     insert into programs (id, slug, event_date, title) values ('00000000-0000-0000-0000-00000000cc10','old','2024-04-04','Spring 2024');
     insert into program_speakers (id, program_id, speaker_id) values
       ('00000000-0000-0000-0000-00000000cc11','00000000-0000-0000-0000-00000000cc10','00000000-0000-0000-0000-00000000cc01'),
       ('00000000-0000-0000-0000-00000000cc12','00000000-0000-0000-0000-00000000cc10','00000000-0000-0000-0000-00000000cc02');
     insert into speaker_uploads (id, program_speaker_id, kind, filename, mime, size_bytes, data, uploaded_at) values
       ('00000000-0000-0000-0000-00000000cd01','00000000-0000-0000-0000-00000000cc11','headshot','me.jpg','image/jpeg',1,decode('${hex('real.jpg')}','hex'),'2024-03-01'),
       ('00000000-0000-0000-0000-00000000cd02','00000000-0000-0000-0000-00000000cc11','headshot','IMG.HEIC','image/jpeg',1,decode('${hex('photo.heic')}','hex'),'2024-03-02'),
       ('00000000-0000-0000-0000-00000000cd03','00000000-0000-0000-0000-00000000cc11','bio','bio.txt','text/plain',1,convert_to('Old Timer has spoken since 1999.','UTF8'),'2024-03-01'),
       ('00000000-0000-0000-0000-00000000cd04','00000000-0000-0000-0000-00000000cc11','bio','Bio.docx','application/vnd.openxmlformats',1,'PK\\003\\004junk'::bytea,'2024-03-01'),
       ('00000000-0000-0000-0000-00000000cd05','00000000-0000-0000-0000-00000000cc12','headshot','x.jpg','image/jpeg',1,decode('${hex('real.jpg')}','hex'),'2024-03-01');`);
  const before=one(`select md5(string_agg(coalesce(encode(headshot,'hex'),'')||bio, ',' order by id)) from speakers`);
  const pv=JSON.parse(one(`select import_profiles_preview()`,'staff'));
  const mine=pv.items.filter(i=>i.speaker==='Old Timer');
  ok('the preview finds the old headshot, the newest usable one', mine.some(i=>i.kind==='headshot' && i.filename==='me.jpg' && i.ok && i.format==='image/jpeg'), JSON.stringify(mine));
  ok('the plain-text bio, with an excerpt', mine.some(i=>i.kind==='bio' && i.filename==='bio.txt' && i.ok && /spoken since 1999/.test(i.excerpt)));
  ok('and lists the Word bio as one to paste by hand', mine.some(i=>i.filename==='Bio.docx' && !i.ok && /DOCX file cannot be read here/.test(i.reason)));
  ok('a profile that already has both is not offered anything', !pv.items.some(i=>i.speaker==='Has Everything'));
  ok('looking changes nothing', one(`select md5(string_agg(coalesce(encode(headshot,'hex'),'')||bio, ',' order by id)) from speakers`)===before);
  ok('strangers cannot preview', /Not permitted/.test(one(`select import_profiles_preview()`,'stranger')));
  ok('anonymous visitors cannot call it at all', /permission denied/.test(one(`select import_profiles_preview()`,'anon')));
  const keys=JSON.stringify(mine.map(i=>i.key));
  const applied=JSON.parse(one(`select import_profiles_apply('${keys}'::jsonb)`,'staff'));
  ok('applying copies the two usable items and skips the Word file', applied.copied===2 && applied.skipped.length===1 && /plain text/.test(applied.skipped[0].why), JSON.stringify(applied));
  ok('the profile now has the JPEG, as JPEG, dated when it was sent',
     one(`select headshot_mime||'|'||(headshot_at::date)||'|'||octet_length(headshot) from speakers where id='00000000-0000-0000-0000-00000000cc01'`)===
       'image/jpeg|2024-03-01|'+require('fs').statSync(require('path').join(__dirname,'fixtures','real.jpg')).size);
  ok('and the bio, marked as staff-entered', one(`select bio||'|'||bio_updated_by from speakers where id='00000000-0000-0000-0000-00000000cc01'`)==='Old Timer has spoken since 1999.|staff');
  const twice=JSON.parse(one(`select import_profiles_apply('${keys}'::jsonb)`,'staff'));
  ok('running it twice copies nothing and says why', twice.copied===0 && twice.skipped.every(x=>/already on file|plain text/.test(x.why)));
  ok('an item for a profile that filled up meanwhile is skipped, not overwritten',
     JSON.parse(one(`select import_profiles_apply('["u:00000000-0000-0000-0000-00000000cd05"]'::jsonb)`,'staff')).copied===0 &&
     one(`select encode(headshot,'hex') from speakers where id='00000000-0000-0000-0000-00000000cc02'`)==='00');
  ok('the copy is in the change history', one(`select count(*) from change_log where record_id='00000000-0000-0000-0000-00000000cc01' and field in ('headshot_at','bio')`)==='2');

  /* ---------------- 3.4 signing the agreement ---------------- */
  console.log('\n3.4 signing the agreement on screen:');
  const TEXT='NACBA Speaker Agreement. '+'I grant NACBA permission to record and resell the session. '.repeat(10);
  const sign=(tok,name,agree)=>one(`select speaker_sign_agreement('${tok}','${name}',${agree},'none','${TEXT}','test')`,'anon');
  ok('refused without "I agree"', /I agree/.test(sign('tok_aaaaaaaaaaaaaaaaaaaaaaaa','Pat Q. Example','false')));
  ok('refused without a name', /legal name/.test(sign('tok_aaaaaaaaaaaaaaaaaaaaaaaa',' ','true')));
  ok('refused with half an agreement', /did not load completely/.test(
     one(`select speaker_sign_agreement('tok_aaaaaaaaaaaaaaaaaaaaaaaa','Pat Q. Example',true,'','too short','')`,'anon')));
  q(`update speaker_links set revoked=true where token='tok_bbbbbbbbbbbbbbbbbbbbbbbb'`);
  ok('refused on a revoked link', /no longer active/.test(sign('tok_bbbbbbbbbbbbbbbbbbbbbbbb','Co Panelist','true')));
  q(`update speaker_links set revoked=false where token='tok_bbbbbbbbbbbbbbbbbbbbbbbb'`);
  ok('the agreement is not ticked by any of those', one(`select received from deliverables where program_speaker_id='00000000-0000-0000-0000-0000000000c1' and item='agreement'`)==='f');
  const sg=JSON.parse(sign('tok_aaaaaaaaaaaaaaaaaaaaaaaa','  Pat   Q. Example ','true'));
  ok('a proper signature is accepted, with the name tidied', sg.ok===true && sg.legal_name==='Pat Q. Example', JSON.stringify(sg));
  ok('stamped with the time by the database', one(`select signed_at > now() - interval '1 minute' from agreement_signatures where legal_name='Pat Q. Example'`)==='t');
  ok('and the SHA-256 of exactly the text signed',
     sg.sha256===require('crypto').createHash('sha256').update(TEXT,'utf8').digest('hex'));
  ok('the text is stored with it, for the PDF', one(`select agreement_text from agreement_signatures where legal_name='Pat Q. Example'`)===TEXT.trim());
  ok('it marks that program\'s agreement received, by signature',
     one(`select received||'|'||received_via from deliverables where program_speaker_id='00000000-0000-0000-0000-0000000000c1' and item='agreement'`)==='true|signature');
  ok('and only that program\'s: the same speaker elsewhere is untouched',
     one(`select received from deliverables where program_speaker_id='00000000-0000-0000-0000-00000000bb02' and item='agreement'`)==='f');
  ok('the packet shows the signature back', JSON.parse(one(`select speaker_packet('tok_aaaaaaaaaaaaaaaaaaaaaaaa')->'signature'`,'anon')).legal_name==='Pat Q. Example');
  ok('anonymous visitors cannot read signatures', one(`select count(*) from agreement_signatures`,'anon')==='0');
  ok('nor insert one directly', /violates row-level security|permission denied/.test(
     one(`insert into agreement_signatures (program_speaker_id, legal_name, agreed, agreement_text, agreement_sha256) values ('00000000-0000-0000-0000-0000000000c1','Forged',true,'x','x')`,'anon')));
  ok('staff can read them', one(`select count(*) from agreement_signatures`,'staff')==='1');
  ok('but nobody can edit one', one(`update agreement_signatures set legal_name='Changed' returning 1`,'staff')==='');
  ok('or delete one', one(`delete from agreement_signatures returning 1`,'staff')==='' &&
     one(`select count(*) from agreement_signatures`)==='1');
  sign('tok_aaaaaaaaaaaaaaaaaaaaaaaa','Pat Q. Example','true');
  ok('signing again adds a row and keeps the first', one(`select count(*) from agreement_signatures`)==='2');

  /* ---------------- 4.1 notes ---------------- */
  console.log('\n4.1 the notes log:');
  const PID="'00000000-0000-0000-0000-0000000000a1'";
  one(`insert into notes (program_id, item, body, author) values (${PID},'powerpoint','  Called Blair: slides by Friday.  ','someone.else@example.org')`,'staff');
  ok('the author is stamped from the signed-in email, whatever is sent', one(`select author from notes where item='powerpoint'`)==='coord@example.org');
  ok('and the text is trimmed', one(`select body from notes where item='powerpoint'`)==='Called Blair: slides by Friday.');
  one(`insert into notes (program_id, body) values (${PID},'Program-wide: venue confirmed.')`,'staff');
  ok('a note can be on the program itself', one(`select count(*) from notes where item is null`)==='1');
  ok('an empty note is refused', /violates check constraint/.test(one(`insert into notes (program_id, body) values (${PID},'   ')`,'staff')));
  ok('so is one about something that is not a deliverable', /violates check constraint/.test(one(`insert into notes (program_id, item, body) values (${PID},'cake','x')`,'staff')));
  ok('nobody can reword a note', one(`update notes set body='changed' returning 1`,'staff')==='');
  q(`insert into notes (program_id, body, author) values (${PID},'Written by someone else.','x')`);
  q(`update notes set author='market@example.org' where body='Written by someone else.'`);
  ok('you cannot delete someone else\'s', one(`delete from notes where author='market@example.org' returning 1`,'staff')==='');
  ok('you can delete your own', one(`delete from notes where item is null returning 1`,'staff')==='1');
  ok('strangers see none', one(`select count(*) from notes`,'stranger')==='0');
  ok('anonymous visitors see none', one(`select count(*) from notes`,'anon')==='0');
  ok('notes are not copied into the change log', one(`select count(*) from change_log where table_name='notes'`)==='0');

  /* ---------------- QA: trying to break it ---------------- */
  console.log('\nQA, from the database side:');
  const T="'tok_aaaaaaaaaaaaaaaaaaaaaaaa'";
  const big="encode(convert_to(repeat('x', 11*1024*1024),'UTF8'),'base64')";
  ok('an 11 MB file is refused, with a way forward', /larger than 10 MB.*email it/.test(one(`select speaker_upload(${T},'outline','big.pdf','application/pdf',${big})->>'error'`,'anon')));
  ok('an 11 MB headshot is refused', /"ok": false/.test(one(`select speaker_save_headshot(${T},'image/jpeg',${big})`,'anon')));
  ok('an empty file is refused', /empty/.test(one(`select speaker_upload(${T},'outline','e.pdf','application/pdf','')->>'error'`,'anon')));
  ok('garbage that is not base64 is refused, not stored', /could not be read/.test(one(`select speaker_upload(${T},'outline','x.pdf','application/pdf','%%%not base64%%%')->>'error'`,'anon')));
  ok('a 300-character "legal name" is refused', /legal name/.test(one(`select speaker_sign_agreement(${T},repeat('a',300),true,'',repeat('Agreement text. ',40),'')->>'error'`,'anon')));
  ok('a novel in the exceptions box is refused', /too long/.test(one(`select speaker_sign_agreement(${T},'Pat Example',true,repeat('x',6000),repeat('Agreement text. ',40),'')->>'error'`,'anon')));
  ok('a 5,000-character note is refused', /violates check constraint/.test(one(`insert into notes (program_id, body) values ('00000000-0000-0000-0000-0000000000a1', repeat('x',5000))`,'staff')));
  q(`update speaker_links set revoked=true where token=${T}`);
  ok('a revoked link: the packet is gone', one(`select speaker_packet(${T}) is null`,'anon')==='t');
  ['speaker_bio('+T+')', 'speaker_save_bio('+T+",'x','x','')", 'speaker_save_program_bio('+T+",'program','x','x',false)",
   'speaker_sign_agreement('+T+",'Pat Example',true,'',repeat('Agreement text. ',40),'')",
   'speaker_upload('+T+",'outline','a.pdf','application/pdf',encode('x'::bytea,'base64'))",
   'speaker_save_headshot('+T+",'image/png',encode('x'::bytea,'base64'))",
   'speaker_update_details('+T+",'f','a','p','s')"].forEach(call=>{
    ok('a revoked link: '+call.split('(')[0]+' refuses', /no longer active|not recognized/i.test(one(`select ${call}->>'error'`,'anon')));
  });
  q(`update speaker_links set revoked=false where token=${T}`);
  ok('every function this build added is either token-checked or closed to anonymous visitors',
     one(`select string_agg(p.proname, ',' order by p.proname) from pg_proc p join pg_namespace n on n.oid=p.pronamespace
          where n.nspname='public' and has_function_privilege('anon', p.oid, 'execute')
            and p.proname in ('merge_speakers','import_profiles_preview','import_profiles_apply','booking_from_token',
                              'role_default','deliverable_scope','speaker_sign_agreement','speaker_save_program_bio')`)===
       'speaker_save_program_bio,speaker_sign_agreement');
  ok('so an anonymous visitor cannot read a staff address out of the defaults',
     /permission denied/.test(one(`select role_default('coordinator', current_date)`,'anon')));
  ok('and the packet, which uses deliverable_scope as the owner, still works for them',
     one(`select speaker_packet('tok_aaaaaaaaaaaaaaaaaaaaaaaa')->'deliverables'->0->>'scope'`,'anon')!=='');

  /* checks for later items are added below this line, one block per item */
} finally {
  if(!process.env.PGTEST_KEEP) cleanup();
}
console.log(fails?'\n'+fails+' FAILED':'\nall passed');
process.exit(fails?1:0);
