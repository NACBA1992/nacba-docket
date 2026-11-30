// Runs every test file in this folder, one after another, and says which
// failed. `node test/all.js` from anywhere.
const fs=require('fs'),path=require('path'),{spawnSync}=require('child_process');
const skip=new Set(['all.js']);
const files=fs.readdirSync(__dirname).filter(f=>f.endsWith('.js')&&!skip.has(f)).sort();
const failed=[];
for(const f of files){
  const r=spawnSync(process.execPath,[path.join(__dirname,f)],{encoding:'utf8'});
  const ok=r.status===0;
  if(!ok) failed.push(f);
  console.log((ok?'  pass  ':'  FAIL  ')+f);
  if(!ok) console.log((r.stdout+r.stderr).split('\n').filter(l=>/FAIL|THROW|Error/.test(l)).slice(0,12).map(l=>'          '+l).join('\n'));
}
console.log(failed.length?'\n'+failed.length+' of '+files.length+' files failed':'\nall '+files.length+' files passed');
process.exit(failed.length?1:0);
