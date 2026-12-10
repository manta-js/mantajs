import {spawn} from 'node:child_process';
// Bound only the operating-system launcher. Never close the user's browser.
export async function openExternalUrl(url,{signal,timeout=3000,env=process.env}={}){
 if(signal?.aborted)return;
 await new Promise(resolve=>{
  const child=spawn(process.platform==='darwin'?'open':'xdg-open',[url],{stdio:'ignore',shell:false,env});
  let forceTimer,finished=false;
  const done=()=>{if(finished)return;finished=true;clearTimeout(timer);clearTimeout(forceTimer);signal?.removeEventListener('abort',stop);resolve();};
  const stop=()=>{if(finished||forceTimer)return;child.kill('SIGTERM');forceTimer=setTimeout(()=>{child.kill('SIGKILL');done();},250);};
  const timer=setTimeout(stop,timeout);
  signal?.addEventListener('abort',stop,{once:true});
  child.once('error',done);child.once('exit',done);
  if(signal?.aborted)stop();
 });
}
