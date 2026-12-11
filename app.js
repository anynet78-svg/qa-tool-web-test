'use strict';
const $=id=>document.getElementById(id);let code='',busy=false,connected=false,selected='',devices=[],video='',state='idle',recordId=null,blobUrl='',polling=false,epoch=0;
const api='http://127.0.0.1:8001';
async function request(path,method='GET',body=null,timeout=30000){const c=new AbortController(),timer=setTimeout(()=>c.abort(),timeout);try{const headers={'X-QA-Probe-Token':code};if(body)headers['Content-Type']='application/json';const r=await fetch(api+path,{method,headers,body:body?JSON.stringify(body):undefined,targetAddressSpace:'loopback',cache:'no-store',credentials:'omit',redirect:'error',signal:c.signal});if(!r.ok){let msg='HTTP '+r.status;try{const d=await r.json();if(typeof d.detail==='string')msg+=' — '+d.detail;}catch{}const e=Error(msg);e.status=r.status;throw e;}return (path==='/api/capture'||path==='/api/videos/preview')?{blob:await r.blob(),filename:decodeURIComponent(r.headers.get('X-QA-Filename')||'')}:await r.json();}finally{clearTimeout(timer);}}
function page(id){for(const e of document.querySelectorAll('.page'))e.hidden=e.id!==id;for(const b of document.querySelectorAll('[data-page]'))b.classList.toggle('active',b.dataset.page===id);}
for(const b of document.querySelectorAll('[data-page],[data-jump]'))b.onclick=()=>page(b.dataset.page||b.dataset.jump);
function device(){return devices.find(d=>d.id===selected);}
function clearPreview(){if(blobUrl)URL.revokeObjectURL(blobUrl);blobUrl='';$('preview').removeAttribute('src');$('preview').hidden=true;$('emptyPreview').hidden=false;}
let videoWindow=null;
function clearVideos(){video='';$('videos').replaceChildren();if(videoWindow&&!videoWindow.closed)videoWindow.close();videoWindow=null;}
let noticeTimer=null,noticeKind='idle';
function notice(text,kind='idle'){
    clearTimeout(noticeTimer);noticeKind=kind;
    $('noticeMessage').textContent=text;$('noticeBar').dataset.kind=kind;
    $('noticeOpen').hidden=kind!=='success';
    if(kind==='success')noticeTimer=setTimeout(()=>notice(state==='recording'?'화면 녹화 중입니다.':'연결된 단말을 선택한 후 기능을 실행해 주세요.',state==='recording'?'progress':'idle'),5000);
}
function history(text){notice('저장 완료: '+text,'success');}
$('noticeOpen').onclick=()=>$('openFolder').click();

function controls(){const d=device(),active=state!=='idle';$('token').disabled=busy||active;$('autoConnect').disabled=busy||connected;$('pickFolder').disabled=busy||!connected||active;$('openFolder').disabled=busy||!connected;$('noticeOpen').disabled=busy||!connected;$('revoke').disabled=busy||!connected||active;$('connect').disabled=busy||active;$('refresh').disabled=busy||!connected||active;$('captureBtn').disabled=busy||!connected||!d||(active&&recordId!==selected);$('start').disabled=busy||!connected||!d||d.platform!=='Android'||active;$('stop').disabled=busy||!connected||!active;$('release').disabled=busy||!connected||state!=='pending';$('list').disabled=busy||!connected||!d||d.platform!=='iOS'||active;$('import').disabled=$('list').disabled||!video;for(const b of $('cards').querySelectorAll('button'))b.disabled=busy||!connected;for(const r of $('videos').querySelectorAll('input'))r.disabled=busy||active;$('androidPanel').hidden=!(active||d?.platform==='Android');$('iosPanel').hidden=!(d?.platform==='iOS'&&!active);$('mediaHint').textContent=active?'진행 중인 녹화는 중지 후 저장할 수 있습니다.':d?.platform==='iOS'?'사진첩의 MOV/MP4 영상을 PC로 가져옵니다.':d?'Android 화면을 녹화합니다.':'단말을 선택해 주세요.';}
function reset(){epoch++;connected=false;code='';selected='';devices=[];state='idle';recordId=null;clearVideos();clearPreview();$('cards').replaceChildren();$('devices').textContent='연결 대기 중';$('badge').textContent='Agent 연결 대기';$('badge').classList.remove('ok');$('savePath').textContent='Agent 연결 후 확인';$('auth').hidden=false;controls();}
function failure(e){if(!e.status||e.status===403){reset();$('connection').textContent='연결 실패 — '+e.message+' (녹화 상태는 재연결 후 확인)';notice($('connection').textContent,'error');}else $('mediaStatus').textContent=e.message;}
function renderCards(){const box=$('cards');box.replaceChildren();for(const d of devices){const b=document.createElement('button');b.className='device'+(d.id===selected?' selected':'');b.setAttribute('aria-pressed',String(d.id===selected));const p=document.createElement('span');p.className='platform';const ns='http://www.w3.org/2000/svg';const svg=document.createElementNS(ns,'svg');svg.setAttribute('viewBox','0 0 32 32');const path=document.createElementNS(ns,'path');path.setAttribute('fill','currentColor');path.setAttribute('d',d.platform==='Android'?'M3 25a13 13 0 0 1 26 0Z M8 12l-4-6 2-1 4 6 M24 12l4-6-2-1-4 6':'M17 7c0-4 4-7 8-7 0 4-3 7-8 7M29 19c-5-2-5-8-1-10-4-4-9-2-12 0-5-3-10-2-12 3-4 8 3 19 8 19 2 0 3-2 6-2s4 2 6 2c3 0 6-5 7-9z');svg.append(path);if(d.platform==='Android')for(const x of [11,21]){const eye=document.createElementNS(ns,'circle');eye.setAttribute('cx',x);eye.setAttribute('cy',19);eye.setAttribute('r',1.2);eye.setAttribute('fill','white');svg.append(eye);}p.append(svg,document.createTextNode(d.platform));const name=document.createElement('strong');name.textContent=d.name;const ver=document.createElement('small');ver.textContent=d.platform+' '+d.version+' · 연결됨';b.append(p,name,ver);b.onclick=()=>choose(d.id);box.append(b);}controls();}
async function choose(id){if(id===selected||busy)return;await action('mediaStatus',async()=>{await request('/api/select','POST',{device_id:id},240000);selected=id;clearVideos();clearPreview();$('captureStatus').textContent='캡처 대기 중';await status();renderCards();if(state==='idle'&&noticeKind!=='success')notice('연결된 단말을 선택한 후 기능을 실행해 주세요.');});}
async function scan(){const data=await request('/api/devices','GET',null,120000);devices=data.devices;selected=devices[0]?.id||'';clearVideos();clearPreview();$('devices').textContent=data.status;renderCards();}
async function status(){const before=epoch,d=await request('/api/record/status');if(before!==epoch)return;state=d.state;recordId=d.device_id;$('recordState').textContent={idle:'대기',recording:'녹화 중',pending:'저장 대기',attention:'중지 확인 필요'}[state]||state;if(state==='recording'&&noticeKind==='idle')notice('화면 녹화 중입니다.','progress');const t=d.elapsed||0;$('timer').textContent=String(Math.floor(t/60)).padStart(2,'0')+':'+String(t%60).padStart(2,'0');if(d.message&&$('mediaStatus').textContent!==d.message&&!busy){$('mediaStatus').textContent=d.message;if(d.message.startsWith('녹화 저장 완료'))notice(d.message,'success');else if(state==='pending'||state==='attention')notice(d.message,'error');}controls();}
async function action(where,fn){if(busy)return;busy=true;controls();try{await fn();}catch(e){$(where).textContent=e.message;failure(e);notice(e.message,'error');}finally{busy=false;controls();}}
let autoAllowed=true;
function showSettings(d){$('savePath').textContent=d.save_dir;$('folderStatus').textContent=d.warning||'캡처 및 녹화 파일은 이 폴더에 저장됩니다.';}
async function finishConnect(){const d=await request('/api/health');if(d.version!=='0.4.3-test')throw Error('v0.4.3 Agent를 실행하세요.');connected=true;$('badge').textContent='Agent 연결됨';$('badge').classList.add('ok');$('connection').textContent='Local Agent 연결 성공';$('auth').hidden=true;$('token').value='';notice('연결된 단말을 선택한 후 기능을 실행해 주세요.');showSettings(await request('/api/settings'));await status();if(state==='idle')await scan();else{$('devices').textContent='이전 녹화 세션 복구: 먼저 녹화 중지 또는 저장 후 새로고침하세요.';page('record');}}
async function connectAuto(){if(busy||connected||!autoAllowed)return;busy=true;controls();try{const entry=await qaPairing.get();if(!entry){autoAllowed=false;$('connection').textContent='최초 1회 인증 코드를 입력해 주세요.';return;}$('connection').textContent='Agent 자동 연결 중...';code=await qaPairing.login(request,entry);await finishConnect();}catch(e){reset();if(e.status===403){autoAllowed=false;$('connection').textContent='브라우저 재인증이 필요합니다. 최초 인증 코드를 입력해 주세요.';}else $('connection').textContent='Agent 연결 대기 — '+e.message;}finally{busy=false;controls();}}
$('autoConnect').onclick=()=>{autoAllowed=true;connectAuto();};
$('connect').onclick=()=>action('connection',async()=>{reset();if(!isSecureContext||location.protocol!=='https:')throw Error('HTTPS 접속 필요');const first=$('token').value.trim();if(!/^[a-f0-9]{32}$/.test(first))throw Error('32자리 최초 인증 코드 입력');const entry=await qaPairing.enroll(request,first);code=await qaPairing.login(request,entry);autoAllowed=true;await finishConnect();});
$('pickFolder').onclick=()=>action('folderStatus',async()=>{$('folderStatus').textContent='PC에 열린 폴더 선택 창에서 저장 경로를 지정하세요.';showSettings(await request('/api/settings/pick','POST',{},130000));});
$('openFolder').onclick=()=>action('folderStatus',async()=>{await request('/api/settings/open','POST',{});$('folderStatus').textContent='저장 폴더 열기 완료';});
$('revoke').onclick=()=>{if(!confirm('이 PC에 등록된 모든 브라우저 인증을 초기화할까요?'))return;action('connection',async()=>{await request('/api/auth/revoke','POST',{});autoAllowed=false;await qaPairing.clear();reset();$('connection').textContent='인증 초기화 완료. 최초 인증 코드를 입력하세요.';});};
$('refresh').onclick=()=>action('devices',scan);
$('captureBtn').onclick=()=>action('captureStatus',async()=>{clearPreview();$('captureStatus').textContent='캡처 중...';notice('화면을 캡처하고 있습니다.','progress');const d=await request('/api/capture','POST',{device_id:selected},160000);if(d.blob.type!=='image/png'||!d.filename)throw Error('이미지 응답 확인 실패');blobUrl=URL.createObjectURL(d.blob);$('preview').src=blobUrl;$('preview').hidden=false;try{await $('preview').decode();}catch{clearPreview();throw Error('이미지 미리보기 실패');}$('emptyPreview').hidden=true;$('captureStatus').textContent='캡처 및 저장 완료: '+d.filename;history(d.filename);});
$('start').onclick=()=>action('mediaStatus',async()=>{$('mediaStatus').textContent='녹화 준비 중...';notice('녹화를 준비하고 있습니다.','progress');await request('/api/record/start','POST',{device_id:selected},180000);await status();$('mediaStatus').textContent='녹화 중';notice('화면 녹화 중입니다.','progress');});
$('stop').onclick=()=>action('mediaStatus',async()=>{$('mediaStatus').textContent='녹화 종료 및 저장 중...';notice('녹화 영상을 저장하고 있습니다.','progress');const d=await request('/api/record/stop','POST',{},240000);$('mediaStatus').textContent='녹화 저장 완료: '+d.filename;history(d.filename);await status();});
$('release').onclick=()=>{if(confirm('저장 대기만 해제합니다. 단말의 원본 영상은 남습니다. 진행할까요?'))action('mediaStatus',async()=>{await request('/api/record/release','POST',{});await status();$('mediaStatus').textContent='저장 대기 해제: 단말 원본 보존';notice('저장 대기 해제: 단말 원본 보존','idle');});};
$('list').onclick=()=>{
    if(busy||!connected||device()?.platform!=='iOS'||state!=='idle')return;
    if(videoWindow&&!videoWindow.closed){videoWindow.focus();return;}
    const w=window.open('ios_video.html?v=043','qa_ios_video','popup,width=1050,height=760');
    if(!w){$('mediaStatus').textContent='팝업이 차단되었습니다. 이 사이트의 팝업을 허용해 주세요.';notice($('mediaStatus').textContent,'error');return;}
    videoWindow=w;
};
// Same-origin popup uses the existing in-memory session; no token in URL/storage.
window.qaVideoRequest=async function(caller,op,id){
    if(caller!==videoWindow||caller.closed||!connected||device()?.platform!=='iOS'||state!=='idle'||busy)throw Error('연결 상태 또는 진행 중인 작업을 확인하세요.');
    const target=selected, before=epoch;busy=true;controls();
    try{
        const body={device_id:target};if(id)body.video_id=id;
        const paths={list:'/api/videos',preview:'/api/videos/preview',save:'/api/videos/import'};
        if(!Object.hasOwn(paths,op))throw Error('잘못된 작업');
        const result=await request(paths[op],'POST',body,630000);
        if(before!==epoch||target!==selected)throw Error('단말 연결이 변경되었습니다.');
        if(op==='save'){$('mediaStatus').textContent='영상 저장 완료: '+result.filename;history(result.filename);}
        return result;
    }catch(e){if(e.status===403)failure(e);notice(e.message,'error');throw e;}finally{busy=false;controls();}
};
setInterval(async()=>{if(!connected||polling)return;polling=true;const before=epoch;try{await status();}catch(e){if(before===epoch&&!busy)failure(e);}finally{polling=false;}},3000);
controls();

connectAuto();setInterval(()=>{if(!connected&&autoAllowed&&!busy)connectAuto();},8000);
