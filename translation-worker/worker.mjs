// Public, rate-limited translation endpoint. Only Azure F0 credentials belong in secrets.
const ORIGIN='https://dannymckay71-arch.github.io';
const AZURE='https://api.cognitive.microsofttranslator.com';
const MAX_TERM=500, MAX_CONTEXT=240;
const languageCode=/^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8}){0,2}$/;
function json(value,status=200){
  return new Response(JSON.stringify(value),{status,headers:{'Access-Control-Allow-Origin':ORIGIN,'Vary':'Origin','Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
}
const tidy=v=>typeof v==='string'?v.normalize('NFC').trim():'';
export function validMeaning(value,term,to){
  const v=tidy(value);
  if(!v||v.length>1500||/^\s*(?:MYMEMORY WARNING|QUERY LENGTH LIMIT|TRANSLATION UNAVAILABLE)/i.test(v))return false;
  if(to.toLowerCase().split('-')[0]==='en'&&/[\p{L}\p{N}]{2,}/u.test(term)&&/^[A-Za-z]$/.test(v)&&!/[aAiI]/.test(v))return false;
  return true;
}
// Azure returns inclusive source/target spans. Require a clean and contiguous
// mapping entirely inside the selected source span, otherwise use the direct translation.
export function contextualMeaning(item,context){
  const t=item?.translations?.[0], proj=t?.alignment?.proj;
  if(typeof proj!=='string'||typeof t.text!=='string')return '';
  const spans=[];
  const outside=[];
  for(const token of proj.split(/\s+/)){
    const m=/^(\d+):(\d+)-(\d+):(\d+)$/.exec(token);if(!m)continue;
    const [a,b,c,d]=m.slice(1).map(Number);
    if(a>b||c>d||b>=context.text.length||d>=t.text.length)continue;
    if(a<context.end&&b>=context.start){if(a<context.start||b>=context.end)return '';spans.push([c,d]);}
    else outside.push([c,d]);
  }
  if(!spans.length)return '';
  spans.sort((a,b)=>a[0]-b[0]);let start=spans[0][0],end=spans[0][1];
  for(const [a,b] of spans.slice(1)){if(a>end+1&&t.text.slice(end+1,a).trim())return '';end=Math.max(end,b);}
  if(outside.some(([a,b])=>a<=end&&b>=start))return '';
  return t.text.slice(start,end+1).trim();
}
function parseContext(value){
  if(!value||typeof value.text!=='string'||value.text.length>MAX_CONTEXT||!Number.isInteger(value.start)||!Number.isInteger(value.end)||value.start<0||value.end>value.text.length||value.end<=value.start)return null;
  return {text:value.text,start:value.start,end:value.end};
}
async function azure(env,path,params,body){
  const url=AZURE+path+'?'+new URLSearchParams({'api-version':'3.0',...params});
  const headers={'Ocp-Apim-Subscription-Key':env.AZURE_TRANSLATOR_KEY,'Content-Type':'application/json'};
  if(env.AZURE_TRANSLATOR_REGION)headers['Ocp-Apim-Subscription-Region']=env.AZURE_TRANSLATOR_REGION;
  const res=await fetch(url,{method:'POST',headers,body:JSON.stringify(body),signal:AbortSignal.timeout(8000)});
  if(!res.ok)throw Error('translation provider unavailable');
  return await res.json();
}
export default {async fetch(request,env){
  const origin=request.headers.get('Origin');
  if(origin!==ORIGIN)return new Response('Forbidden',{status:403});
  if(request.method==='OPTIONS')return new Response(null,{status:204,headers:{'Access-Control-Allow-Origin':ORIGIN,'Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'Content-Type','Access-Control-Max-Age':'600','Vary':'Origin'}});
  if(new URL(request.url).pathname!=='/translate'||request.method!=='POST')return json({error:'Not found'},404);
  if(!env.AZURE_TRANSLATOR_KEY||!env.TRANSLATION_LIMIT)return json({error:'Service not configured'},503);
  if(!request.headers.get('Content-Type')?.startsWith('application/json'))return json({error:'Invalid request'},415);
  // Cloudflare sets this header; the origin check alone is not authentication.
  const ip=request.headers.get('CF-Connecting-IP')||'unknown';
  try{
    if(!(await env.TRANSLATION_LIMIT.limit({key:'ip:'+ip})).success)return json({error:'Please try again shortly'},429);
    if(!(await env.TRANSLATION_LIMIT.limit({key:'global'})).success)return json({error:'Please try again shortly'},429);
    const payload=await request.text();
    if(payload.length>4096)return json({error:'Invalid request'},400);
    const {term:rawTerm,from,to,context:rawContext}=JSON.parse(payload);
    const term=tidy(rawTerm),context=parseContext(rawContext);
    if(!term||term.length>MAX_TERM||typeof from!=='string'||typeof to!=='string'||!languageCode.test(from)||!languageCode.test(to)||from===to)return json({error:'Invalid request'},400);
    const input=[{Text:term}];
    if(context&&context.text!==term)input.push({Text:context.text});
    const tasks=[azure(env,'/translate',{from,to,includeAlignment:'true'},input),term.length<=100?azure(env,'/dictionary/lookup',{from,to},[{Text:term}]).catch(()=>[]):Promise.resolve([])];
    const [translations,dict]=await Promise.all(tasks);
    const direct=tidy(translations?.[0]?.translations?.[0]?.text);
    const contextual=input.length===2?contextualMeaning(translations?.[1],context):'';
    const dictionary=(dict?.[0]?.translations||[]).map(x=>tidy(x.displayTarget)).filter(x=>validMeaning(x,term,to));
    const candidates=[contextual,direct,...dictionary].filter(x=>validMeaning(x,term,to));
    const unique=[...new Map(candidates.map(x=>[x.toLocaleLowerCase(),x])).values()];
    if(!unique.length)return json({error:'No reliable translation'},502);
    return json({meaning:unique[0],alternatives:unique.slice(1,5)});
  }catch{return json({error:'Translation unavailable'},502);}
}};
