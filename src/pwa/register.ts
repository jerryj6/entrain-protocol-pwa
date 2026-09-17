export interface UpdateController {
  applyWhenSafe(active: boolean): Promise<void>;
}
export async function registerPwa(onUpdate: () => void): Promise<UpdateController> {
  if(!('serviceWorker' in navigator)) return {async applyWhenSafe(){}};
  const registration=await navigator.serviceWorker.register('/sw.js',{scope:'/',updateViaCache:'none'});
  let reload=false;
  navigator.serviceWorker.addEventListener('controllerchange',()=>{if(reload)location.reload();});
  registration.addEventListener('updatefound',()=>{
    const worker=registration.installing;
    worker?.addEventListener('statechange',()=>{if(worker.state==='installed')onUpdate();});
  });
  const check=(): void=>{void registration.update().then(()=>{if(registration.waiting)onUpdate();}).catch(()=>{});};
  window.addEventListener('online',check);
  window.addEventListener('pageshow',check);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)check();});
  return {async applyWhenSafe(active){
    if(active||!registration.waiting)return;
    reload=Boolean(navigator.serviceWorker.controller);
    registration.waiting.postMessage({type:'SKIP_WAITING'});
  }};
}
