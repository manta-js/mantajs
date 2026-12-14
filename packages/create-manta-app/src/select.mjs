import {emitKeypressEvents,cursorTo,moveCursor,clearScreenDown} from 'node:readline';

const cancelled=()=>Object.assign(new Error('Setup cancelled.'),{code:'PROMPT_CANCELLED'});
/** One value, navigated with the keyboard. No command execution or dependencies. */
export function select(label,choices,initial,{input=process.stdin,output=process.stdout}={}) {
  if(!input.isTTY||typeof input.setRawMode!=='function')return Promise.reject(new Error('Interactive choices require a terminal. Use --yes for unattended creation.'));
  if(!choices.length||new Set(choices.map(choice=>choice.value)).size!==choices.length)return Promise.reject(new Error('Choices must have distinct values.'));
  return new Promise((resolve,reject)=>{
    const wasRaw=Boolean(input.isRaw),wasPaused=input.readableFlowing!==true;
    let index=Math.max(0,choices.findIndex(choice=>choice.value===initial)),drawn=false,settled=false;
    const height=choices.length+2;
    const erase=()=>{if(drawn){moveCursor(output,0,-height);cursorTo(output,0);clearScreenDown(output);}};
    const render=()=>{erase();output.write(`? ${label}\n`+choices.map((choice,i)=>`  ${i===index?'●':'○'} ${choice.label}\n`).join('')+'  ↑/↓ to move · Enter to confirm\n');drawn=true;};
    const cleanup=()=>{
      input.off('keypress',keypress);input.off('end',ended);input.off('error',failed);
      input.setRawMode(wasRaw);if(wasPaused)input.pause();output.write('\x1b[?25h');
    };
    const finish=(error)=>{
      if(settled)return;settled=true;let failure=error;
      try{erase();output.write(error?`? ${label} — cancelled\n`:`? ${label} › ${choices[index].label}\n`);}catch(cause){failure??=cause;}
      try{cleanup();}catch(cause){failure??=cause;}
      if(failure)reject(failure);else resolve(choices[index].value);
    };
    const ended=()=>finish(cancelled()),failed=error=>finish(error);
    const keypress=(_character,key={})=>{
      if((key.ctrl&&['c','d'].includes(key.name))||key.name==='escape')return finish(cancelled());
      if(['return','enter'].includes(key.name))return finish();
      if(key.name==='up')index=Math.max(0,index-1);
      else if(key.name==='down')index=Math.min(choices.length-1,index+1);
      else if(key.name==='home')index=0;
      else if(key.name==='end')index=choices.length-1;
      else return;
      try{render();}catch(error){finish(error);}
    };
    try{
      emitKeypressEvents(input);input.on('keypress',keypress);input.once('end',ended);input.once('error',failed);
      input.setRawMode(true);input.resume();output.write('\x1b[?25l');render();
    }catch(error){settled=true;try{cleanup();}catch{}reject(error);}
  });
}
