export function normalizeQrPayload(v){
 if(typeof v!=='string')return null;
 let s=v.trim().replace(/[\u200B-\u200D\uFEFF]/g,'');
 try{if(/^https?:\/\//i.test(s)){const url=new URL(s);s=url.searchParams.get('qr')||url.searchParams.get('token')||s;}}catch{}
 s=s.replace(/\s+/g,'');
 const match=/^RS1:?([a-f0-9]{48})$/i.exec(s);
 return match?'RS1:'+match[1].toLowerCase():null;
}
