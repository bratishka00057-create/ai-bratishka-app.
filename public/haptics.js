(function(){
  "use strict";
  // A real tap gets exactly one light impact. Synthetic clicks and disabled controls never vibrate.
  function haptic(){
    var tg=window.Telegram&&window.Telegram.WebApp;
    try{
      if(tg&&tg.initData&&tg.HapticFeedback&&(!tg.isVersionAtLeast||tg.isVersionAtLeast("6.1"))){
        tg.HapticFeedback.impactOccurred("light");return;
      }
    }catch(e){}
    try{if(typeof navigator.vibrate==="function")navigator.vibrate(12);}catch(e){}
  }
  document.addEventListener("click",function(e){
    if(!e.isTrusted||!e.target||typeof e.target.closest!=="function")return;
    var b=e.target.closest('button,[role="button"]');
    if(!b||b.disabled||b.getAttribute("aria-disabled")==="true"||(typeof b.matches==="function"&&b.matches(":disabled")))return;
    haptic();
  },true);
})();
