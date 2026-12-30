const el=id=>document.getElementById(id);
const token=el("token"),files=el("files"),consent=el("consent"),start=el("start"),out=el("out"),link=el("download");
let busy=false,used=false;
function refresh(){start.disabled=busy||used||!consent.checked||files.files.length!==4||!token.value;}
for(const x of [token,files,consent])x.addEventListener("input",refresh);
async function run(method){
  if(busy)return;
  busy=true;refresh();out.textContent="Запрос выполняется…";link.hidden=true;
  const opts={method,headers:{"X-Test-Access":token.value}};
  if(method==="POST"){const body=new FormData();for(const f of files.files)body.append(f.name,f);opts.body=body;}
  try{
    const r=await fetch("/api/glasna-trial",opts),d=await r.json();out.textContent=JSON.stringify(d,null,2);
    if(["queued","processing","completed","failed","cancelled","expired","uncertain","already_used","submitting"].includes(d.status))used=true;
    if(d.status==="completed"&&d.url){link.href=d.url;link.hidden=false;}
  }catch{out.textContent="Связь прервалась. Проверь статус, не запускай повторно.";if(method==="POST")used=true;}
  finally{busy=false;refresh();}
}
start.addEventListener("click",()=>run("POST"));el("status").addEventListener("click",()=>run("GET"));
