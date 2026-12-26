(()=>{let v=0,db={},ai=false,subs=[],first;
const post=async(u,b)=>{const r=await fetch(u,{signal:AbortSignal.timeout(45000),method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(b)});const j=await r.json();if(!r.ok)throw Object.assign(new Error('api'),j);return j};
const pull=async()=>{const j=await (await fetch('/api/data?v='+v)).json();if(j.db){v=j.v;db=j.db;ai=j.ai;subs.forEach(f=>f())}};
first=pull();setInterval(()=>pull().catch(()=>{}),5000);
const write=async(col,id,op,data)=>{await post('/api/write',{col,id,op,data});await pull()};
const sub=f=>{subs.push(f);first.then(f)};
const ref=(col,id)=>({set:d=>write(col,id,'set',d),update:d=>write(col,id,'update',d),delete:()=>write(col,id,'delete'),
 onSnapshot:cb=>sub(()=>{const d=(db[col]||{})[id];cb({exists:!!d,data:()=>d})})});
const store={collection:c=>({doc:id=>ref(c,id),onSnapshot:cb=>sub(()=>cb({docs:Object.keys(db[c]||{}).sort().map(id=>({id,data:()=>db[c][id]}))}))}),doc:p=>ref(...p.split('/'))};
const b64=blob=>new Promise(ok=>{const r=new FileReader();r.onload=()=>ok(r.result.split(',')[1]);r.readAsDataURL(blob)});
const sample={limits:async()=>({images:{maxCount:5}}),json:async(prompt,o)=>post('/api/ai',{prompt,images:await Promise.all(o.images.map(b64))})};
const downloads={save:async({filename,data})=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([data]));a.download=filename;a.click()}};
window.claude={use:async n=>{await first;return n==='db'?store:n==='sample'?(ai?sample:null):n==='downloads'?downloads:null}};
addEventListener('DOMContentLoaded',()=>{const l=document.createElement('label');l.className='btn';l.textContent='استرجاع نسخة احتياطية';const i=document.createElement('input');i.type='file';i.accept='.json';i.hidden=true;l.append(i);
 i.onchange=async()=>{try{await post('/api/import',JSON.parse(await i.files[0].text()));await pull();l.firstChild.textContent='تم الاسترجاع ✓'}catch(e){l.firstChild.textContent='الملف ما اتقراش'}};
 document.getElementById('set').append(l)});
})();
