'use strict';
const $=id=>document.getElementById(id);let busy=false,chosen=null,url='',ready=false,failed=false,saved=false;
const player=$('player');
function controls(){$('reload').disabled=busy;$('save').disabled=busy||!chosen||(!ready&&!failed)||saved;for(const b of $('rows').querySelectorAll('button'))b.disabled=busy;}
function clear(){player.pause();player.removeAttribute('src');player.load();player.hidden=true;if(url)URL.revokeObjectURL(url);url='';ready=false;failed=false;saved=false;}
async function call(op,id){if(!window.opener||window.opener.closed||typeof window.opener.qaVideoRequest!=='function')throw Error('QA Tool 메인 창을 다시 연결하세요.');return window.opener.qaVideoRequest(window,op,id);}
async function work(fn){if(busy)return;busy=true;controls();try{await fn();}catch(e){$('notice').textContent=e.message;}finally{busy=false;controls();}}
function load(){return work(async()=>{clear();chosen=null;$('rows').replaceChildren();$('details').textContent='';$('notice').textContent='목록 확인 중...';const r=await call('list');for(const v of r.videos){const b=document.createElement('button');b.className='video secondary';b.textContent=v.name+' · '+(v.size/1048576).toFixed(1)+' MB · '+v.date;b.onclick=()=>preview(v);$('rows').append(b);}$('notice').textContent=r.videos.length+'개 영상 검색 완료';});}
function preview(v){return work(async()=>{clear();chosen=v;$('details').textContent=v.name;$('notice').textContent='원본 전송 및 호환 영상 변환 중...';if(v.size>250*1024*1024){failed=true;$('notice').textContent='250MB 초과: 미리보기 제한. 원본 저장은 확인 후 가능합니다.';return;}try{const r=await call('preview',v.id);url=URL.createObjectURL(r.blob);player.src=url;player.hidden=false;$('notice').textContent='영상 재생 준비 중...';}catch(e){failed=true;$('notice').textContent=e.message+' · 원본 저장은 별도 확인 후 가능합니다.';}});}
player.onloadedmetadata=()=>{if(!url)return;$('details').textContent=chosen.name+' · '+Math.round(player.duration)+'초';};
player.oncanplay=()=>{if(!url)return;ready=true;failed=false;$('notice').textContent='미리보기 준비 완료. 확인 후 저장해 주세요.';controls();};
player.onerror=()=>{if(!url)return;ready=false;failed=true;$('notice').textContent='미리보기 재생 실패 (MediaError '+(player.error?.code??'?')+'). 원본 저장은 확인 후 가능합니다.';controls();};
$('save').onclick=()=>{if(failed&&!confirm('미리보기를 확인하지 못했습니다. 원본 영상을 저장할까요?'))return;work(async()=>{$('notice').textContent='원본 저장 중...';const r=await call('save',chosen.id);saved=true;$('notice').textContent='저장 완료: '+r.filename;});};
$('reload').onclick=load;$('close').onclick=()=>window.close();window.addEventListener('pagehide',clear);load();
