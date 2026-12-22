import {emitKeypressEvents,cursorTo,moveCursor,clearScreenDown} from 'node:readline';

const cancelled=()=>Object.assign(new Error('Setup cancelled.'),{code:'PROMPT_CANCELLED'});
export function multiselect(label,choices,initial=[],terminal={}) {
  return choose(label,choices,initial,true,terminal);
}
export function select(label,choices,initial,terminal={}) {
  return choose(label,choices,initial,false,terminal);
}
function choose(label,choices,initial,multiple,{input=process.stdin,output=process.stdout}={}) {
  if(!input.isTTY||typeof input.setRawMode!=='function')return Promise.reject(new Error('Interactive choices require a terminal. Use --yes for unattended creation.'));
  if(!choices.length||new Set(choices.map(choice=>choice.value)).size!==choices.length)return Promise.reject(new Error('Choices must have distinct values.'));
  return new Promise((resolve,reject)=>{
    const wasRaw=Boolean(input.isRaw),wasPaused=input.readableFlowing!==true;
    let index=Math.max(0,choices.findIndex(choice=>choice.value===initial)),drawn=false,settled=false;
    const checked=new Set(multiple?initial:[]);
    const selected=()=>choices.filter(choice=>checked.has(choice.value));
    const instructions=multiple?'Space to toggle · Enter to confirm':'↑/↓ to move · Enter to confirm';
    const rows=choices.flatMap(choice=>choice.description?[choice.label,choice.description]:[choice.label]);
    const height=rows.length+2;
    const erase=()=>{if(drawn){moveCursor(output,0,-height);cursorTo(output,0);clearScreenDown(output);}};
    const render=()=>{
      erase();
      const lines=choices.flatMap((choice,i)=>{
        const mark=multiple
          ? `${i===index?'›':' '} [${checked.has(choice.value)?'x':' '}]`
          : i===index?'●':'○';
        const line=`  ${mark} ${choice.label}`;
        return choice.description?[line,`        ${choice.description}`]:[line];
      });
      output.write([`? ${label}`,...lines,`  ${instructions}`,''].join('\n'));
      drawn=true;
    };
    const cleanup=()=>{
      input.off('keypress',keypress);input.off('end',ended);input.off('error',failed);
      input.setRawMode(wasRaw);if(wasPaused)input.pause();output.write('\x1b[?25h');
    };
    const finish=(error)=>{
      if(settled)return;settled=true;let failure=error;
      const summary=multiple?(selected().map(choice=>choice.label).join(", ")||"None"):choices[index].label;
      try{erase();output.write(error?`? ${label} — cancelled\n`:`? ${label} › ${summary}\n`);}catch(cause){failure??=cause;}
      try{cleanup();}catch(cause){failure??=cause;}
      if(failure)reject(failure);else resolve(multiple?selected().map(choice=>choice.value):choices[index].value);
    };
    const ended=()=>finish(cancelled()),failed=error=>finish(error);
    const keypress=(_character,key={})=>{
      if((key.ctrl&&['c','d'].includes(key.name))||key.name==='escape')return finish(cancelled());
      if(['return','enter'].includes(key.name))return finish();
      if(multiple&&key.name==='space'){
        const value=choices[index].value;
        if(checked.has(value))checked.delete(value);else checked.add(value);
      }
      else if(key.name==='up')index=Math.max(0,index-1);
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
