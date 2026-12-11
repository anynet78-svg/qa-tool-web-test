'use strict';
// A non-extractable browser private key is stored in IndexedDB, not a bearer token.
window.qaPairing=(()=>{
    function db(){return new Promise((resolve,reject)=>{const r=indexedDB.open('qa-tool-web-pair-v1',1);r.onupgradeneeded=()=>r.result.createObjectStore('keys');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(Error('브라우저 인증 저장소 접근 실패'));});}
    async function operation(mode,fn){const d=await db();try{return await new Promise((resolve,reject)=>{const t=d.transaction('keys',mode),r=fn(t.objectStore('keys'));t.oncomplete=()=>resolve(r.result);t.onerror=t.onabort=()=>reject(Error('브라우저 인증 저장 실패'));});}finally{d.close();}}
    const get=()=>operation('readonly',s=>s.get('current'));
    const put=v=>operation('readwrite',s=>s.put(v,'current'));
    const clear=()=>operation('readwrite',s=>s.delete('current'));
    async function enroll(request,code){const key=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},false,['sign','verify']);const jwk=await crypto.subtle.exportKey('jwk',key.publicKey);const data=await request('/api/pair','POST',{code,jwk});const entry={id:data.key_id,key:key.privateKey};await put(entry);return entry;}
    async function login(request,entry){const c=await request('/api/auth/challenge','POST',{key_id:entry.id});const sig=await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},entry.key,new TextEncoder().encode('QA Tool Web v1:'+c.nonce));const signature=Array.from(new Uint8Array(sig),b=>b.toString(16).padStart(2,'0')).join('');return (await request('/api/auth/verify','POST',{key_id:entry.id,nonce:c.nonce,signature})).token;}
    async function enrollApproved(request,show){const key=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},false,['sign','verify']);const jwk=await crypto.subtle.exportKey('jwk',key.publicKey);const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(jwk.x+':'+jwk.y));const fingerprint=Array.from(new Uint8Array(digest).slice(0,4),b=>b.toString(16).padStart(2,'0')).join('').toUpperCase();show(fingerprint);const data=await request('/api/pair/approve','POST',{jwk},110000);const entry={id:data.key_id,key:key.privateKey};await put(entry);return entry;}
    return {get,clear,enroll,login,enrollApproved};
})();
