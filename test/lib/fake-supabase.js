// A stand-in for @supabase/supabase-js in the browser, answering from fixtures.
const D = window.__FIX || {};
function q(table){ const st={table,kind:'select',single:false};
  const o={}; ['select','order','eq','neq','limit','in','is','gte','lte','match','not','or'].forEach(m=>o[m]=()=>o);
  ['insert','update','upsert','delete'].forEach(m=>o[m]=()=>{st.kind=m; return o;});
  o.single=()=>{st.single=true; return o;}; o.maybeSingle=o.single;
  o.then=(r,j)=>Promise.resolve(st.kind==='select' ? {data: st.single ? (D[table]||[])[0]||null : (D[table]||[]), error:null}
                                                  : {data:[{id:'x'}],error:null}).then(r,j);
  return o; }
export function createClient(){ return {
  auth:{ getSession: async()=>({data:{session: D.__session||null}}), onAuthStateChange(){}, signOut: async()=>({}),
         signInWithOtp: async()=>({error:null}) },
  from: t=>q(t),
  rpc: async(name,args)=>({ data: (D.__rpc||{})[name] ?? {ok:true}, error:null }) }; }
