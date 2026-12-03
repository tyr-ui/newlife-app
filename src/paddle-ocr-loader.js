import {createPaddleSession} from './paddle-ocr-adapter.js';

// Enabled only in a build whose separately prepared assets passed validation.
export const paddleEnabled=import.meta.env.VITE_PADDLE_OCR_ENABLED==='true';
export function openPaddleSession(){
 if(!paddleEnabled)throw Error('高精度OCRはこの環境では利用できません。');
 return createPaddleSession(async()=>{
  const entry=new URL('/paddle-ocr/v5/engine.js',window.location.origin);
  const module=await import(/* @vite-ignore */ entry.href);
  if(typeof module.createEngine!=='function')throw Error('高精度OCR資材を読み込めません。通常読み取りをお試しください。');
  return module.createEngine();
 });
}
