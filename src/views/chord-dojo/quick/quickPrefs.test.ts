import {describe,expect,it} from 'vitest';
import {parseQuickSaved} from './quickPrefs';
import {DEFAULT_PREFS,RANDOM_KEY} from './quickModel';

describe('parseQuickSaved',()=>{
 it('gives the defaults for nothing, broken text and wrong shapes',()=>{
  for(const text of [null,'','{','[]','5','{"prefs":5,"best":"x"}'])expect(parseQuickSaved(text)).toEqual({prefs:DEFAULT_PREFS,best:{}});
 });
 it('only enables question playback on an explicit boolean opt-in',()=>{
  expect(DEFAULT_PREFS.chord.playPrompt).toBe(false);
  for(const value of [true,false,'true',1,null]){
   expect(parseQuickSaved(JSON.stringify({prefs:{chord:{playPrompt:value}}})).prefs.chord.playPrompt).toBe(value===true);
  }
 });
 it('keeps valid fields and falls back field by field',()=>{
  const saved=parseQuickSaved(JSON.stringify({prefs:{chord:{secs:30,level:9},read:{secs:45,level:0,staff:2,key:RANDOM_KEY}},best:{'chord/30/0':7,'bad':-1,'frac':1.5,'str':'3'}}));
  expect(saved.prefs).toEqual({chord:{secs:30,level:DEFAULT_PREFS.chord.level,playPrompt:false},read:{secs:DEFAULT_PREFS.read.secs,level:0,staff:2,key:RANDOM_KEY}});
  expect(saved.best).toEqual({'chord/30/0':7});
 });
});
