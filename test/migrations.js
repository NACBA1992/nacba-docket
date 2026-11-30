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

  /* checks for later items are added below this line, one block per item */
} finally {
  if(!process.env.PGTEST_KEEP) cleanup();
}
console.log(fails?'\n'+fails+' FAILED':'\nall passed');
process.exit(fails?1:0);
