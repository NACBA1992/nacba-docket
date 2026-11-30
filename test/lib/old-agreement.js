// Renders agreement.html as it was before the Phase 1–3 build and prints
// the HTML, so test/agreement.js can compare the agreement's words. Run as
// a child process (one page per process, as the harness requires):
//   node test/lib/old-agreement.js <path to old agreement.html> <vendor 0|1>
const H=require('./harness');
H.loadPage(process.argv[2]);
render({program:{title:'Four Hour Workshop',event_date:'2027-03-10',kind:process.argv[3]==='1'?'vendor':'paid'},
  speaker:{full_name:'Pat Example',preferred_title:'',firm:'',address:'',email:'pat@example.org',phone:'',pronunciation:''},
  topic:'',deliverables:[],uploads:[]});
process.stdout.write(H.html());
