const http=require('http'),fs=require('fs'),path=require('path'),crypto=require('crypto');
const {APP_PASSWORD:PASS,ANTHROPIC_API_KEY:KEY,PORT=3000}=process.env;
const GKEY=process.env.GEMINI_API_KEY,GMODEL=process.env.GEMINI_MODEL||'gemini-3.8-flash';
const MODEL=process.env.ANTHROPIC_MODEL||'claude-sonnet-5-6';
if(!PASS){console.error('Set APP_PASSWORD');process.exit(1)}
const DIR=process.env.DATA_DIR||process.env.RAILWAY_VOLUME_MOUNT_PATH||path.join(__dirname,'data');
fs.mkdirSync(DIR,{recursive:true});const FILE=path.join(DIR,'db.json');
const COLS=['medical','sun','debts','deliv','config'];
let db=fs.existsSync(FILE)?JSON.parse(fs.readFileSync(FILE,'utf8')):{};COLS.forEach(c=>db[c]=db[c]||{});
let version=Date.now();
const save=()=>{fs.writeFileSync(FILE+'.tmp',JSON.stringify(db));fs.renameSync(FILE+'.tmp',FILE);version++};
const token=crypto.createHmac('sha256',PASS).update('eyad').digest('hex');
let fails=0,since=0;
const send=(res,code,body,type='application/json',h={})=>{res.writeHead(code,{'Content-Type':type,'Cache-Control':'no-store',...h});res.end(type==='application/json'?JSON.stringify(body):body)};
const read=req=>new Promise((ok,no)=>{let n=0;const a=[];req.on('data',d=>{n+=d.length;if(n>30e6){no(new Error('big'));req.destroy()}else a.push(d)});req.on('end',()=>ok(Buffer.concat(a).toString()));req.on('error',no)});
const login=m=>`<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><body dir="rtl" style="font-family:sans-serif;text-align:center;padding:60px 20px;background:#eef6ff"><h1 style="color:#ff3d8b">Eyad Optics</h1><form method="post" action="/login"><input type="password" name="p" placeholder="كلمة السر" style="font-size:18px;padding:12px"> <button style="font-size:18px;padding:12px;background:#1257d6;color:#fff;border:0;border-radius:10px">دخول</button></form><p>${m||''}</p>`;
http.createServer(async(req,res)=>{try{
 const url=new URL(req.url,'http://x');
 if(url.pathname==='/login'&&req.method==='POST'){
  if(Date.now()-since>600000){fails=0;since=Date.now()}
  if(fails>=10)return send(res,429,login('محاولات كتير، استنى 10 دقايق'),'text/html; charset=utf-8');
  if(new URLSearchParams(await read(req)).get('p')!==PASS){fails++;return send(res,401,login('كلمة السر غلط'),'text/html; charset=utf-8')}
  return send(res,303,'','text/plain',{Location:'/','Set-Cookie':`t=${token}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=31536000`});
 }
 if(!(req.headers.cookie||'').includes('t='+token))return send(res,200,login(),'text/html; charset=utf-8');
 if(url.pathname==='/api/data'){
  if(url.searchParams.get('v')==version)return send(res,200,{v:version});
  return send(res,200,{v:version,db,ai:!!(KEY||GKEY)});
 }
 if(req.method==='POST'&&url.pathname.startsWith('/api/')){
  if(!(req.headers['content-type']||'').startsWith('application/json'))return send(res,415,{});
  const b=JSON.parse(await read(req));
  if(url.pathname==='/api/write'){
   const {col,id,op,data}=b;
   if(!COLS.includes(col)||!/^[\w-]+$/.test(id)||id==='__proto__')return send(res,400,{});
   if(op==='delete')delete db[col][id];else db[col][id]=op==='update'?{...db[col][id],...data}:data;
   save();return send(res,200,{});
  }
  if(url.pathname==='/api/import'){
   for(const c of COLS)for(const x of (Array.isArray(b[c])?b[c]:[])){const {id,...d}=x;if(/^[\w-]+$/.test(id)&&id!=='__proto__')db[c][id]=d}
   save();return send(res,200,{});
  }
  if(url.pathname==='/api/ai'){
   if(GKEY){
    let g,o;
    for(const m of [...new Set([process.env.GEMINI_MODEL||'gemini-3.5-flash-lite','gemini-3.1-flash-lite',GMODEL])]){
     try{
      g=await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent`,{signal:AbortSignal.timeout(12000),method:'POST',headers:{'x-goog-api-key':GKEY,'content-type':'application/json'},body:JSON.stringify({contents:[{parts:[...b.images.map(d=>({inline_data:{mime_type:'image/jpeg',data:d}})),{text:b.prompt+(b.prompt.includes('serial')?' The text is small print on a lens or temple arm, often over a busy background. Any printed model or size number counts. Give your best reading even if you are not fully sure; return an empty string only if no characters can be read at all.':'')}]}],generationConfig:{responseMimeType:'application/json'}})});
      o=await g.json();
     }catch(x){console.error(m,x.name);g={ok:false,status:503};continue}
     console.log(m,g.status);if(g.ok)break;console.error(m,o);
     if(![404,429,500,503].includes(g.status))break;
    }
    if(!g.ok)return send(res,502,{code:g.status===429?'rate_limited':g.status===503?'busy_try_again':'api_error'})
    const f=(o.candidates?.[0]?.content?.parts||[]).map(p=>p.thought?'':p.text||'').join('').match(/\{[\s\S]*\}/);
    console.log('reply',f?f[0]:JSON.stringify(o).slice(0,500),'image KB',Math.round(b.images[0].length*.75/1024));
    return send(res,200,f?JSON.parse(f[0]):{});
   }
   if(!KEY)return send(res,503,{code:'no_api_key'});
   const r=await fetch('https://api.anthropic.com/v1/messages',{method:'POST',headers:{'x-api-key':KEY,'anthropic-version':'2023-06-01','content-type':'application/json'},body:JSON.stringify({model:MODEL,max_tokens:2000,messages:[{role:'user',content:[...b.images.map(d=>({type:'image',source:{type:'base64',media_type:'image/jpeg',data:d}})),{type:'text',text:b.prompt}]}]})});
   const j=await r.json();if(!r.ok){console.error(j);return send(res,502,{code:r.status===429?'rate_limited':'api_error'})}
   const m=j.content.map(c=>c.text||'').join('').match(/\{[\s\S]*\}/);
   return send(res,200,m?JSON.parse(m[0]):{});
  }
 }
 const files={'/':['index.html','text/html; charset=utf-8'],'/shim.js':['shim.js','text/javascript']}[url.pathname];
 if(!files)return send(res,404,{});
 send(res,200,fs.readFileSync(path.join(__dirname,'public',files[0])),files[1]);
}catch(e){console.error(e);send(res,500,{code:'server_error'})}}).listen(PORT,()=>console.log('on '+PORT));
