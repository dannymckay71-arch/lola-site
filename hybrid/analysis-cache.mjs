/**
 * Provider-neutral Stage 2 prototype cache. No actual network or storage
 * backend is connected. All hash keys include account, source, language,
 * exact sentence/context and version tuple; no raw learner text in key/logs.
 * Source scope deliberately trades cross-source sharing for reliable deletion.
 */
const toHex=bytes=>[...new Uint8Array(bytes)].map(x=>x.toString(16).padStart(2,"0")).join("");
async function digest(value){
  if(!globalThis.crypto?.subtle)throw Error("Secure hash unavailable");
  return toHex(await globalThis.crypto.subtle.digest("SHA-256",new TextEncoder().encode(JSON.stringify(value))));
}
function requireString(value,label){
  if(typeof value!=="string"||!value.trim())throw new Error("Missing "+label);
  return value;
}
function normalized(input){
  const {accountId,sourceId,language,text,context="",versions}=input??{};
  if(typeof context!=="string"||!versions||typeof versions!=="object"||Array.isArray(versions))throw Error("Invalid analysis context/version");
  const versionKey=["schema","nlp","rules","prompt","model","lexicon"].map(k=>[k,requireString(versions[k],"version "+k)]);
  return {accountId:requireString(accountId,"account"),sourceId:requireString(sourceId,"source"),language:requireString(language,"language"),text:requireString(text,"source text"),context,versionKey};
}
export function memoryAnalysisStore(){
  const map=new Map();
  return {
    async get(key){return map.get(key);},
    async set(key,value){map.set(key,structuredClone(value));},
    async deletePrefix(prefix){for(const key of map.keys())if(key.startsWith(prefix))map.delete(key);},
    async count(){return map.size;}
  };
}
export function createAnalysisCache({store=memoryAnalysisStore(),validateResult,timeoutMs=12000,now=()=>Date.now()}={}){
  if(typeof validateResult!=="function"||!Number.isFinite(timeoutMs)||timeoutMs<=0)throw Error("Missing analysis result schema or timeout");
  const inFlight=new Map(),epochs=new Map(),pendingInvalidations=new Map();
  const epoch=prefix=>epochs.get(prefix)||0;
  const bump=prefix=>epochs.set(prefix,epoch(prefix)+1);
  const accountEpoch=account=>JSON.stringify(["account",account]);
  const sourceEpoch=(account,source)=>JSON.stringify(["source",account,source]);
  const valid=(value,input)=>{try{return !!validateResult(value,input);}catch{return false;}};
  const accountPrefix=async accountId=>await digest(["account-v1",requireString(accountId,"account")])+"/";
  const sourcePrefix=async(accountId,sourceId)=>(await accountPrefix(accountId))+(await digest(["source-v1",requireString(sourceId,"source")]))+"/";
  // Serialize store write/delete operations to avoid a race with asynchronous
  // persistent-store adapters. The provider itself runs outside this lock.
  let writeBarrier=Promise.resolve();
  function serialized(fn){
    const p=writeBarrier.then(fn,fn);
    writeBarrier=p.catch(()=>{});
    return p;
  }
  async function run(input,analyze,fallback=()=>null){
    if(typeof analyze!=="function")throw Error("Missing analysis provider");
    const i=normalized(input);
    // Snapshot only what the adapter needs; do not hand account credentials or
    // storage identifiers to a remote analysis provider.
    const providerInput={language:i.language,text:i.text,context:i.context,versions:Object.fromEntries(i.versionKey)};
    const logicalAccount=accountEpoch(i.accountId),logicalSource=sourceEpoch(i.accountId,i.sourceId);
    const stamp=[epoch(logicalAccount),epoch(logicalSource)];
    const validEpoch=()=>stamp[0]===epoch(logicalAccount)&&stamp[1]===epoch(logicalSource);
    // Deletion registers its logical epoch synchronously, before asynchronous
    // hashing/storage. New work waits for an already requested deletion.
    await Promise.all([pendingInvalidations.get(logicalAccount),pendingInvalidations.get(logicalSource)]);
    if(!validEpoch())return {status:"invalidated",result:null};
    const keyPrefix=await sourcePrefix(i.accountId,i.sourceId);
    const key=keyPrefix+await digest([i.language,i.text,i.context,i.versionKey]);
    if(!validEpoch())return {status:"invalidated",result:null};
    let stored;
    try{stored=await serialized(()=>store.get(key));}catch{
      if(!validEpoch())return {status:"invalidated",result:null};
      let result=null;try{result=await fallback(providerInput);}catch{}
      return validEpoch()?{status:"fallback",result,reason:"cache-unavailable"}:{status:"invalidated",result:null};
    }
    if(!validEpoch())return {status:"invalidated",result:null};
    if(stored&&valid(stored.result,providerInput))return {status:"cached",result:structuredClone(stored.result)};
    const prior=inFlight.get(key);
    if(prior&&prior.stamp[0]===stamp[0]&&prior.stamp[1]===stamp[1])return prior.promise;
    const controller=new AbortController();
    let timer;
    const promise=(async()=>{
      try{
        const timeout=new Promise((_,reject)=>{timer=setTimeout(()=>{controller.abort();reject(new Error("analysis-timeout"));},timeoutMs);});
        const result=await Promise.race([Promise.resolve().then(()=>analyze(providerInput,{signal:controller.signal})),timeout]);
        if(!valid(result,providerInput))throw new Error("invalid-analysis-result");
        let saved=false;
        await serialized(async()=>{if(validEpoch()){await store.set(key,{result:structuredClone(result),createdAt:now()});saved=true;}});
        if(!saved)return {status:"invalidated",result:null};
        return {status:"analysed",result:structuredClone(result)};
      }catch{
        if(!validEpoch())return {status:"invalidated",result:null};
        // Never write provider errors, fallback output or raw error messages to
        // the confirmed cache. Reading/review may continue in fallback mode.
        let result=null;try{result=await fallback(providerInput);}catch{}
        return validEpoch()?{status:"fallback",result,reason:"analysis-unavailable"}:{status:"invalidated",result:null};
      }finally{
        clearTimeout(timer);
      }
    })();
    const entry={stamp,promise,controller};
    inFlight.set(key,entry);
    try{return await promise;}finally{if(inFlight.get(key)===entry)inFlight.delete(key);}
  }
  async function invalidatePrefix(prefix){
    for(const [key,entry] of inFlight)if(key.startsWith(prefix)){entry.controller.abort();inFlight.delete(key);}
    await serialized(()=>store.deletePrefix(prefix));
  }
  function invalidate(logical,prefixPromise){
    bump(logical);
    const prior=pendingInvalidations.get(logical);
    const pending=Promise.resolve(prior).catch(()=>{}).then(async()=>invalidatePrefix(await prefixPromise));
    pendingInvalidations.set(logical,pending);
    return pending.finally(()=>{if(pendingInvalidations.get(logical)===pending)pendingInvalidations.delete(logical);});
  }
  return {run,invalidateSource(account,source){
      requireString(account,"account");requireString(source,"source");
      return invalidate(sourceEpoch(account,source),sourcePrefix(account,source));
    },invalidateAccount(account){
      requireString(account,"account");
      return invalidate(accountEpoch(account),accountPrefix(account));
    }};
}
