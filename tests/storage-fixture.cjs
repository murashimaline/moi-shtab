// Test-only adapter: old domain regression fixtures explicitly prepare bytes and source proof.
// Production callers must use prepareImport/verifyExternalCopy/commitImport themselves.
const core=require('../storage.js');
function create(storage,key,fallback){
 const api=core.create(storage,key,fallback),commit=api.commit;
 api.commit=(candidate,options={})=>{
  if(!options.importing||options.importInput)return commit(candidate,options);
  try{const input=api.prepareImport(Buffer.from(JSON.stringify(candidate))),raw=api.assertImportSource();
   const proof=raw===null?null:api.verifyExternalCopy(Buffer.from(raw),Buffer.from(raw));
   return commit(undefined,{...options,importInput:input,externalProof:proof});
  }catch(error){return {ok:false,error:error.message,value:api.readSnapshot()};}
 };
 return api;
}
module.exports={...core,create,createDataStore:create};
