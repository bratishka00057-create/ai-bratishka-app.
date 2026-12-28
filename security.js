export const CONSENT_VERSION = "2026-12-08";
export const CSP = "default-src 'self'; script-src 'self' https://telegram.org; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: blob:; media-src 'self' blob: data:; connect-src 'self' blob:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'self' https://web.telegram.org https://*.telegram.org https://t.me";
export function secureResponse(request,response){
  const headers=new Headers(response.headers), path=new URL(request.url).pathname;
  headers.set("X-Content-Type-Options","nosniff");
  headers.set("Referrer-Policy","no-referrer");
  headers.set("Permissions-Policy","geolocation=(), microphone=()");
  headers.set("Content-Security-Policy",CSP);
  if(new URL(request.url).protocol==="https:")headers.set("Strict-Transport-Security","max-age=31536000");
  if(path.startsWith("/api/")||path==="/setup"||path==="/webhook"){
    headers.set("Cache-Control","private, no-store");
    headers.delete("Access-Control-Allow-Origin");
  }
  return new Response(response.body,{status:response.status,statusText:response.statusText,headers});
}
export class SecurityError extends Error{
  constructor(status,message){super(message);this.status=status;}
}
export async function boundedBytes(request,max){
  const length=request.headers.get("Content-Length");
  if(length!==null&&(!/^\d+$/.test(length)||Number(length)>max))throw new SecurityError(413,"Запрос слишком большой.");
  if(!request.body)throw new SecurityError(400,"Пустой запрос.");
  const reader=request.body.getReader(), chunks=[];let total=0;
  try{
    while(true){
      const {done,value}=await reader.read();if(done)break;
      total+=value.byteLength;
      if(total>max){await reader.cancel();throw new SecurityError(413,"Запрос слишком большой.");}
      chunks.push(value);
    }
  }finally{reader.releaseLock();}
  const bytes=new Uint8Array(total);let offset=0;
  for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
  return bytes;
}
export async function boundedJson(request,max=8192){
  if(!/^application\/json(?:\s*;|$)/i.test(request.headers.get("Content-Type")||""))throw new SecurityError(415,"Требуется JSON.");
  const bytes=await boundedBytes(request,max);
  try{const b=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes));if(!b||typeof b!=="object"||Array.isArray(b))throw Error();return b;}
  catch{throw new SecurityError(400,"Некорректный запрос.");}
}
export async function boundedForm(request,max=8*1024*1024){
  const type=request.headers.get("Content-Type")||"";
  if(!/^multipart\/form-data\s*;/i.test(type))throw new SecurityError(415,"Требуется форма с файлами.");
  const bytes=await boundedBytes(request,max);
  try{return await new Response(bytes,{headers:{"Content-Type":type}}).formData();}
  catch{throw new SecurityError(400,"Некорректная форма.");}
}
export async function checkedImage(file,max){
  if(!file||typeof file.arrayBuffer!=="function"||!file.size)throw new SecurityError(400,"Фото не получено.");
  if(file.size>max)throw new SecurityError(413,"Фото слишком большое.");
  const b=new Uint8Array(await file.arrayBuffer()),eq=(offset,seq)=>seq.every((v,i)=>b[offset+i]===v);
  const valid=file.type==="image/jpeg"?eq(0,[255,216,255]):file.type==="image/png"?eq(0,[137,80,78,71,13,10,26,10]):file.type==="image/webp"?eq(0,[82,73,70,70])&&eq(8,[87,69,66,80]):false;
  if(!valid)throw new SecurityError(415,"Поддерживаются только файлы JPG, PNG и WEBP с корректной сигнатурой.");
  return new Blob([b],{type:file.type});
}
export async function validConsent(env,uid){
  if(!env.LIMITS)return false;
  try{const c=JSON.parse(await env.LIMITS.get("cons:"+uid));return c?.v===CONSENT_VERSION&&Number.isFinite(Date.parse(c.ts));}catch{return false;}
}
export function secretMatches(actual,expected){
  if(!actual||!expected||actual.length!==expected.length)return false;
  let diff=0;for(let i=0;i<actual.length;i++)diff|=actual.charCodeAt(i)^expected.charCodeAt(i);return diff===0;
}
export const API_LIMITS=Object.freeze({adminAccounts:[20,20],promoRedeem:[5,60],promoAdmin:[20,20],upload:[12,240],sendfile:[5,30],artifact:[8,80]});
export async function rateCommand(tx,a,now){
  if(!Object.hasOwn(API_LIMITS,a.action)||!/^\d{1,20}$/.test(String(a.uid)))throw Error("rate args");
  const [userMax,globalMax]=API_LIMITS[a.action],minute=Math.floor(now/60000);
  const uk="rate:v1:"+a.action+":"+a.uid,gk="rate:v1:"+a.action+":global";
  const u=await tx.get(uk),g=await tx.get(gk),uc=u?.minute===minute?u.count:0,gc=g?.minute===minute?g.count:0;
  if(uc>=userMax||gc>=globalMax)return {ok:false,retryAfter:Math.ceil((60000-now%60000)/1000)};
  await tx.put(uk,{minute,count:uc+1});await tx.put(gk,{minute,count:gc+1});return {ok:true};
}

