import {createStore} from 'zustand/vanilla';
import {emptyStore,MasterRecordConflict,StaleDojoSnapshot,runtimeRepository,type DojoStore,type MasterRecordWrite} from './store';

export type MasterWriteResult='saved'|'retry'|'conflict';
interface State {
 file:DojoStore;
 ready:boolean;
 error?:string;
 recovered:boolean;
 initialize:()=>Promise<void>;
 save:(file:DojoStore)=>Promise<boolean>;
 writeMaster:(change:MasterRecordWrite)=>Promise<MasterWriteResult>;
}
let loading:Promise<void>|undefined,queue=Promise.resolve();
function serial<T>(work:()=>Promise<T>):Promise<T>{
 const job=queue.then(work);
 queue=job.then(()=>undefined,()=>undefined);
 return job;
}
export const dojoStore=createStore<State>((set,get)=>({
 file:emptyStore(),ready:false,recovered:false,
 async initialize(){
  if(get().ready)return;
  if(!loading)loading=runtimeRepository().load().then(({file,recovered})=>{
   set({file,ready:true,recovered,error:undefined});
  }).catch(()=>{set({error:'練習記録を開けません。元の記録を保持しています。'});}).finally(()=>{loading=undefined;});
  await loading;
 },
 save(file){
  return serial(async()=>{
   // Dojo tasks/settings do not edit Master. The queued snapshot may predate a Master receipt.
   const merged={...file,master251:get().file.master251};
   try {
    const saved=await runtimeRepository().save(merged);
    set({file:saved,error:undefined});return true;
   } catch (error) {
    if(error instanceof StaleDojoSnapshot){
     set({error:error.restartRequired
      ?'練習記録が別の場所で置き換えられました。アプリを再起動してから、もう一度お試しください。'
      :'練習記録が別の画面で更新されました。この画面を開き直してください。'});
    }else{
     set({file:merged,error:'練習記録を保存できません。変更はこの画面に保持しています。'});
    }
    return false;
   }
  });
 },
 writeMaster(change){
  return serial(async()=>{
   try {
    const {file:saved,reloaded}=await runtimeRepository().writeMaster(change);
    // Keep unrelated in-memory changes only when we still own the same canonical history.
    set({file:reloaded?saved:{...get().file,revision:saved.revision,master251:saved.master251}});
    return 'saved';
   } catch (error) {
    if(error instanceof MasterRecordConflict){
     if(error.authoritative)set({file:error.authoritative});
     return 'conflict';
    }
    return 'retry';
   }
  });
 },
}));
