(function(){var k=(location.hash||"#offer").slice(1);if(!document.getElementById(k))k="offer";
function s(k){document.querySelectorAll("article").forEach(function(a){a.classList.toggle("on",a.id===k)});document.querySelectorAll("nav a").forEach(function(a){a.classList.toggle("on",a.dataset.k===k)});window.scrollTo(0,0)}
s(k);window.addEventListener("hashchange",function(){var h=(location.hash||"#offer").slice(1);s(document.getElementById(h)?h:"offer")});})();
