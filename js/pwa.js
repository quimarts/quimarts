//@@ QuimArts · Instalación como app y registro del service worker
// Instalación como app: el navegador avisa cuando se puede instalar y acá se guarda el aviso para el botón de Opciones
let _installPrompt=null
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();_installPrompt=e})
window.addEventListener('appinstalled',()=>{_installPrompt=null;try{toast('success','App instalada ✅')}catch(_){}})
if('serviceWorker' in navigator){
  const _teniaControl=!!navigator.serviceWorker.controller
  navigator.serviceWorker.addEventListener('controllerchange',()=>{if(_teniaControl)try{toast('info','Hay una versión nueva de la app. Cerrala y volvé a abrirla para usarla.')}catch(_){}})
  window.addEventListener('load',()=>{
    navigator.serviceWorker.register('./sw.js').then(reg=>{
      setInterval(()=>reg.update().catch(()=>{}),30*60*1000)
      document.addEventListener('visibilitychange',()=>{if(!document.hidden)reg.update().catch(()=>{})})
    }).catch(()=>{})
  })
}
