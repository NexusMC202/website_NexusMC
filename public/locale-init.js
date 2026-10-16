/* One-time migration of the old local-only preference before the body is parsed. */
(function(){
 try{
 if(/(?:^|;\s*)nexus_locale=(?:ru|en)(?:;|$)/.test(document.cookie))return;
 var saved;try{saved=localStorage.getItem('nexus-language')}catch{return}
 if(saved!=='en')return;
 document.cookie='nexus_locale=en; Path=/; Max-Age=31536000; SameSite=Lax'+(location.protocol==='https:'?'; Secure':'');
 if(/(?:^|;\s*)nexus_locale=en(?:;|$)/.test(document.cookie))location.reload();
 }catch{/* Cookie-denied environments keep the server's default without a reload loop. */}
})();
