// Kokoro 82M, Apache-2.0; speech generation stays in this browser worker.
// The pinned package and public model assets are downloaded only after opt-in.
const MODEL="onnx-community/Kokoro-82M-v1.0-ONNX";
const VOICES=new Set(["bf_emma","bf_isabella"]);
let modelPromise=null, newest=null, running=false;
let upcoming=[];
const cache=new Map();
async function model(){
  if(!modelPromise)modelPromise=(async()=>{
    const {KokoroTTS}=await import("https://cdn.jsdelivr.net/npm/kokoro-js@1.2.1/+esm");
    return await KokoroTTS.from_pretrained(MODEL,{dtype:"q8",device:"wasm",progress_callback:p=>{
      if(p?.status==="progress"&&Number.isFinite(p.progress))self.postMessage({type:"progress",progress:Math.round(p.progress)});
    }});
  })().catch(error=>{modelPromise=null;throw error;});
  return modelPromise;
}
async function drain(){
  if(running)return;running=true;
  try{
    while(newest||upcoming.length){
      const job=newest||upcoming.shift();newest=null;
      try{
        const tts=await model();
        if(newest)continue;
        const key=JSON.stringify([job.voice,job.text]);
        let blob=cache.get(key);
        if(!blob){
          const audio=await tts.generate(job.text,{voice:job.voice});
          blob=audio.toBlob();
          if(cache.size>=80)cache.delete(cache.keys().next().value);
          cache.set(key,blob);
        }
        if(!job.prefetch&&!newest)self.postMessage({type:"audio",id:job.id,blob});
      }catch(error){if(!job.prefetch&&!newest)self.postMessage({type:"error",id:job.id,message:"Natural voice could not load or generate audio."});}
    }
  }finally{running=false;}
}
self.onmessage=({data:d})=>{
  if(d?.type==="cancel"){newest=null;upcoming=[];return;}
  if(d?.type==="prefetch"&&VOICES.has(d.voice)&&Array.isArray(d.texts)){upcoming=d.texts.filter(t=>typeof t==="string"&&t.trim()&&t.length<=800).slice(0,3).map(text=>({voice:d.voice,text:text.trim(),prefetch:true}));void drain();return;}
  if(d?.type!=="speak"||!Number.isSafeInteger(d.id)||!VOICES.has(d.voice)||typeof d.text!=="string"||!d.text.trim()||d.text.length>800)return;
  newest={id:d.id,voice:d.voice,text:d.text.trim()};void drain();
};
