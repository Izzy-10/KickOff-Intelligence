document.querySelectorAll(".menu").forEach(function(m){
  m.querySelectorAll("a").forEach(function(a){a.addEventListener("click",function(){m.removeAttribute("open")})});
  document.addEventListener("keydown",function(e){if(e.key==="Escape")m.removeAttribute("open")});
});
