'use strict';
{const u=new URL(location.href);if(u.searchParams.has('utm_source')){u.searchParams.delete('utm_source');history.replaceState(history.state,'',u.pathname+u.search+u.hash);}}
const $=id=>document.getElementById(id);let code='',busy=false,connected=false,selected='',devices=[],video='',state='idle',recordId=null,blobUrl='',polling=false,epoch=0;
let captureManualSupported=false,captureBlob=null,captureSaved=false;
const capturePreference='qa-tool.capture.auto-save.v1';
try{$('captureAutoSave').checked=localStorage.getItem(capturePreference)!=='off';}catch{}
let crashStates={},crashPolling=false,switchCleanup=false;const crashPending=new Map();
const api='http://127.0.0.1:8001';
let developerSupported=false,developerPending=false,developerResult='';
async function request(path,method='GET',body=null,timeout=30000){const c=new AbortController(),timer=setTimeout(()=>c.abort(),timeout);try{const headers={'X-QA-Probe-Token':code};if(body)headers['Content-Type']=body instanceof Blob?'image/png':'application/json';const r=await fetch(api+path,{method,headers,body:body?(body instanceof Blob?body:JSON.stringify(body)):undefined,targetAddressSpace:'loopback',cache:'no-store',credentials:'omit',redirect:'error',signal:c.signal});if(!r.ok){let msg='HTTP '+r.status;try{const d=await r.json();if(typeof d.detail==='string')msg+=' — '+d.detail;}catch{}const e=Error(msg);e.status=r.status;throw e;}return (path==='/api/capture'||path==='/api/capture/preview'||path==='/api/videos/preview')?{blob:await r.blob(),filename:decodeURIComponent(r.headers.get('X-QA-Filename')||'')}:await r.json();}finally{clearTimeout(timer);}}
function page(id){if(id!=='record')$('videoPlayer').pause();for(const e of document.querySelectorAll('.page'))e.hidden=e.id!==id;for(const b of document.querySelectorAll('[data-page]'))b.classList.toggle('active',b.dataset.page===id);}
for(const b of document.querySelectorAll('[data-page],[data-jump]'))b.onclick=()=>{const id=b.dataset.page||b.dataset.jump;if(id==='crashDialog')showAnalysis();else page(id);};
function device(){return devices.find(d=>d.id===selected);}
function unsavedCapture(){return !!captureBlob&&!captureSaved;}
function unsavedEvidence(){return unsavedCapture()||captureEditor.dirty();}
function clearPreview(force=false){if(!force&&unsavedEvidence())return;captureEditor.clear();captureBlob=null;captureSaved=false;if(blobUrl)URL.revokeObjectURL(blobUrl);blobUrl='';$('preview').removeAttribute('src');$('preview').hidden=true;$('emptyPreview').hidden=false;}
function captureControls(){const auto=$('captureAutoSave').checked;$('captureAutoLabel').textContent=auto?'ON':'OFF';$('captureAutoSave').disabled=busy||!connected;$('captureSave').disabled=busy||!connected||!captureManualSupported||!unsavedCapture();$('captureSupport').hidden=!connected||captureManualSupported;$('captureSupport').textContent=captureManualSupported?'':auto?'현재 Agent는 자동 저장 ON만 지원합니다. OFF 및 수동 저장은 새 Agent에서 사용할 수 있습니다.':'현재 Agent는 자동 저장 OFF를 지원하지 않습니다. 캡처하려면 ON으로 변경하거나 새 Agent를 실행하세요.';if(!auto&&!captureManualSupported)$('captureBtn').disabled=true;captureEditor.setBlocked(busy);captureEditor.setExportState(connected&&captureManualSupported,busy);}
$('captureAutoSave').onchange=()=>{try{localStorage.setItem(capturePreference,$('captureAutoSave').checked?'on':'off');}catch{}controls();};
window.addEventListener('beforeunload',e=>{if(unsavedEvidence()){e.preventDefault();e.returnValue='';}});
let chosenVideo=null,videoUrl='',videoReady=false,videoFailed=false,videoSaved=false;
const player=$('videoPlayer');
function clearVideoPlayer(){player.pause();player.removeAttribute('src');player.load();player.hidden=true;$('videoEmpty').hidden=false;if(videoUrl)URL.revokeObjectURL(videoUrl);videoUrl='';videoReady=false;videoFailed=false;videoSaved=false;}
function clearVideos(){video='';clearVideoPlayer();chosenVideo=null;$('videos').replaceChildren();$('videoDetails').textContent='';$('inlineVideos').hidden=true;}
function videoControls(){const blocked=busy||!connected||device()?.platform!=='iOS'||state!=='idle';$('videoClose').disabled=busy;$('videoSave').disabled=blocked||!chosenVideo||(!videoReady&&!videoFailed)||videoSaved;for(const b of $('videos').querySelectorAll('button'))b.disabled=blocked;}
let noticeTimer=null,noticeKind='idle';
function notice(text,kind='idle'){
    clearTimeout(noticeTimer);noticeKind=kind;
    $('noticeMessage').textContent=text;$('noticeBar').dataset.kind=kind;
    $('noticeOpen').hidden=kind!=='success';paintCrashNotice();
    if(kind==='success')noticeTimer=setTimeout(()=>notice(state==='recording'?'화면 녹화 중입니다.':logActive?'로그 수집 중입니다.':'연결된 단말을 선택한 후 기능을 실행해 주세요.',state==='recording'||logActive?'progress':'idle'),5000);
}
function history(text){notice('저장 완료: '+text,'success');}
$('noticeOpen').onclick=()=>$('openFolder').click();

function controls(){const d=device(),active=state!=='idle';$('token').disabled=busy||active;$('autoConnect').disabled=busy||connected;$('approveConnect').disabled=busy||connected;$('pickFolder').disabled=busy||!connected||active;$('openFolder').disabled=busy||!connected;$('noticeOpen').disabled=busy||!connected;$('revoke').disabled=busy||!connected||active;$('connect').disabled=busy||active;$('refresh').disabled=busy||!connected||active;$('captureBtn').disabled=busy||!connected||!d||(active&&recordId!==selected);$('start').disabled=busy||!connected||!d||d.platform!=='Android'||active;$('stop').disabled=busy||!connected||!active;$('release').disabled=busy||!connected||state!=='pending';$('list').disabled=busy||!connected||!d||d.platform!=='iOS'||active;$('import').disabled=$('list').disabled||!video;for(const b of $('cards').querySelectorAll('button'))b.disabled=busy||!connected||crashPending.size>0;for(const r of $('videos').querySelectorAll('input'))r.disabled=busy||active;$('androidPanel').hidden=!(active||d?.platform==='Android');$('iosPanel').hidden=!(d?.platform==='iOS'&&!active);captureControls();videoControls();logControls();paintCrash();developerControls();$('mediaHint').textContent=active?'진행 중인 녹화는 중지 후 저장할 수 있습니다.':d?.platform==='iOS'?'사진첩의 MOV/MP4 영상을 PC로 가져옵니다.':d?'Android 화면을 녹화합니다.':'단말을 선택해 주세요.';}
function reset(){developerSupported=false;developerResult="";resetUpdate();clearCrashAnalysis();crashStates={};crashPending.clear();resetLogUI();epoch++;connected=false;captureManualSupported=false;code='';selected='';devices=[];state='idle';recordId=null;clearVideos();clearPreview();$('cards').replaceChildren();$('devices').textContent='연결 대기 중';$('deviceHelp').hidden=true;$('iosConnectionHelp').hidden=true;$('deviceHelp').textContent='';$('badge').textContent='Agent 연결 대기';$('badge').classList.remove('ok');$('savePath').textContent='Agent 연결 후 확인';$('auth').hidden=false;controls();}
function failure(e){if(!e.status||e.status===403){reset();$('connection').textContent='Agent 연결이 끊겼습니다. 실행 상태를 확인한 후 다시 연결해 주세요.';notice($('connection').textContent,'error');}else $('mediaStatus').textContent=e.message;}
function renderCards(){const box=$('cards');box.replaceChildren();for(const d of devices){const b=document.createElement('button');b.className='device'+(d.id===selected?' selected':'');b.setAttribute('aria-pressed',String(d.id===selected));const p=document.createElement('span');p.className='platform';const ns='http://www.w3.org/2000/svg';const svg=document.createElementNS(ns,'svg');svg.setAttribute('viewBox','0 0 32 32');const path=document.createElementNS(ns,'path');path.setAttribute('fill','currentColor');path.setAttribute('d',d.platform==='Android'?'M3 25a13 13 0 0 1 26 0Z M8 12l-4-6 2-1 4 6 M24 12l4-6-2-1-4 6':'M17 7c0-4 4-7 8-7 0 4-3 7-8 7M29 19c-5-2-5-8-1-10-4-4-9-2-12 0-5-3-10-2-12 3-4 8 3 19 8 19 2 0 3-2 6-2s4 2 6 2c3 0 6-5 7-9z');svg.append(path);if(d.platform==='Android')for(const x of [11,21]){const eye=document.createElementNS(ns,'circle');eye.setAttribute('cx',x);eye.setAttribute('cy',19);eye.setAttribute('r',1.2);eye.setAttribute('fill','white');svg.append(eye);}p.append(svg,document.createTextNode(d.platform));const name=document.createElement('strong');name.textContent=d.name;const ver=document.createElement('small');ver.textContent=d.platform+' '+d.version+' · 연결됨';b.append(p,name,ver);b.onclick=()=>choose(d.id);const wrap=document.createElement('div');wrap.className='crash-card';wrap.append(b);const info=document.createElement('small');info.className='crash-info';const cb=document.createElement('button');cb.className='secondary crash-btn';cb.dataset.crash=d.id;cb.onclick=async()=>{if(crashPending.has(d.id))return;const stopping=!!crashStates[d.id]?.active;crashPending.set(d.id,stopping?'중지 요청 중':'감지 시작 중');controls();try{await request('/api/crash/'+(stopping?'stop':'start'),'POST',{device_id:d.id});await crashPoll();}catch(e){notice(e.message,'error');}finally{crashPending.delete(d.id);controls();}};wrap.append(info,cb);box.append(wrap);}controls();paintCrash();}
async function choose(id){if(id===selected||busy||crashPending.size)return;await action('mediaStatus',async()=>{notice('진행 중인 작업을 정리하고 단말을 전환합니다.','progress');if(!switchCleanup){const watches=await request('/api/crash/status');for(const [key,st] of Object.entries(watches))if(st.active||st.stopping)await request('/api/crash/stop','POST',{device_id:key},30000);}const result=await request('/api/select','POST',{device_id:id},240000);selected=id;resetLogApps();clearVideos();clearPreview();if(!unsavedEvidence())$('captureStatus').textContent='캡처 대기 중';$('logSearch').value='';await status();await updateLogs();crashStates=await request('/api/crash/status');renderCards();if(result.record_message&&noticeKind!=='error')history(result.record_message.replace('녹화 저장 완료: ',''));else if(noticeKind!=='success'&&noticeKind!=='error')notice('단말 전환 완료 · 이전 작업 중지');});}
function showDeviceSummary(data){const a=devices.filter(d=>d.platform==='Android').length,i=devices.filter(d=>d.platform==='iOS').length;const raw=String(data.status||'');const aOk=/^Android \d+대(?:\s*\/|$)/.test(raw),iOk=/(?:^|\/\s*)iOS(?: 기기)? \d+대(?: 검색 완료)?\s*$/.test(raw);$('devices').textContent=(aOk?'Android '+a+'대':'Android 검색 실패')+' / '+(iOk?'iOS '+i+'대':'iOS 검색 실패');const hints=[];if(!aOk)hints.push('Android: ADB 및 USB 드라이버를 확인해 주세요.');if(!iOk)hints.push('iOS: iPhone 연결 환경을 확인해 주세요.');const help=$('deviceHelp');help.textContent=hints.join(' ');help.hidden=!hints.length;help.dataset.warning=String(!aOk||!iOk);$('iosConnectionHelp').hidden=iOk;}
async function scan(){ $('devices').textContent='단말 검색 중…';$('deviceHelp').hidden=true;$('iosConnectionHelp').hidden=true;let data;try{data=await request('/api/devices','GET',null,120000);}catch(e){if(e.status===403||!e.status)throw e;if(e.status===409){$('devices').textContent='단말 검색 대기';$('deviceHelp').textContent='진행 중인 작업을 확인한 후 다시 검색해 주세요.';$('deviceHelp').hidden=false;return;}devices=[];selected='';resetLogApps();clearVideos();clearPreview();renderCards();$('devices').textContent='단말 검색 실패';$('deviceHelp').textContent='Agent 연결은 유지됩니다. USB 연결 상태 확인 후 다시 검색해 주세요.';$('deviceHelp').dataset.warning='true';$('deviceHelp').hidden=false;$('iosConnectionHelp').hidden=false;return;}devices=data.devices;selected=devices[0]?.id||'';resetLogApps();clearVideos();clearPreview();showDeviceSummary(data);renderCards();await updateLogs();}
async function status(){const before=epoch,d=await request('/api/record/status');if(before!==epoch)return;state=d.state;recordId=d.device_id;$('recordState').textContent={idle:'대기',recording:'녹화 중',pending:'저장 대기',attention:'중지 확인 필요'}[state]||state;if(state==='recording'&&noticeKind==='idle')notice('화면 녹화 중입니다.','progress');const t=d.elapsed||0;$('timer').textContent=String(Math.floor(t/60)).padStart(2,'0')+':'+String(t%60).padStart(2,'0');if(d.message&&$('mediaStatus').textContent!==d.message&&!busy){$('mediaStatus').textContent=d.message;if(d.message.startsWith('녹화 저장 완료'))notice(d.message,'success');else if(state==='pending'||state==='attention')notice(d.message,'error');}controls();}
async function action(where,fn){if(busy)return;busy=true;controls();try{await fn();}catch(e){$(where).textContent=e.message;failure(e);notice(e.message,'error');}finally{busy=false;controls();}}
let autoAllowed=true;
function showSettings(d){$('savePath').textContent=d.save_dir;$('folderStatus').textContent=d.warning||'캡처, 녹화 및 로그 파일은 이 폴더에 저장됩니다.';}
async function finishConnect(){const d=await request('/api/health');if(d.version!=='0.7.0-test')throw Error('Web / Agent 버전 불일치: v0.7.0 Agent를 실행하세요. (현재: '+d.version+')');switchCleanup=!!d.switch_cleanup;captureManualSupported=d.capture_manual_save===true;connected=true;developerSupported=d.ios_developer_mode_reveal===true;developerResult="";setUpdateHealth(d);$('badge').textContent='Agent '+versionLabel(d.agent_version)+' 연결됨';$('badge').classList.add('ok');$('connection').textContent='Local Agent 연결 성공 · 설치 버전 '+versionLabel(d.agent_version);$('auth').hidden=true;$('token').value='';notice('연결된 단말을 선택한 후 기능을 실행해 주세요.');showSettings(await request('/api/settings'));await status();if(state==='idle')await scan();else{$('devices').textContent='이전 녹화 세션 복구: 먼저 녹화 중지 또는 저장 후 새로고침하세요.';page('record');}}
async function connectAuto(){if(busy||connected||!autoAllowed)return;busy=true;controls();try{const entry=await qaPairing.get();if(!entry){autoAllowed=false;$('connection').textContent='최초 1회 연결 승인 버튼을 눌러 주세요.';return;}$('connection').textContent='Agent 자동 연결 중...';code=await qaPairing.login(request,entry);await finishConnect();}catch(e){reset();if(e.status===403){autoAllowed=false;$('connection').textContent='브라우저 재인증이 필요합니다. 연결 승인 버튼을 눌러 주세요.';}else $('connection').textContent='Agent에 연결할 수 없습니다. 설치 및 실행 상태를 확인해 주세요.';}finally{busy=false;controls();}}
$('approveConnect').onclick=()=>action('connection',async()=>{reset();if(!isSecureContext||location.protocol!=='https:')throw Error('HTTPS 접속 필요');const entry=await qaPairing.enrollApproved(request,fp=>{$('connection').textContent='PC 승인 창과 확인 번호를 비교하세요: '+fp; $('badge').textContent='승인 대기 · '+fp;});code=await qaPairing.login(request,entry);autoAllowed=true;await finishConnect();});
$('autoConnect').onclick=()=>{autoAllowed=true;connectAuto();};
$('connect').onclick=()=>action('connection',async()=>{reset();if(!isSecureContext||location.protocol!=='https:')throw Error('HTTPS 접속 필요');const first=$('token').value.trim();if(!/^[a-f0-9]{32}$/.test(first))throw Error('32자리 최초 인증 코드 입력');const entry=await qaPairing.enroll(request,first);code=await qaPairing.login(request,entry);autoAllowed=true;await finishConnect();});
$('pickFolder').onclick=()=>action('folderStatus',async()=>{$('folderStatus').textContent='Windows 폴더 선택 창을 여는 중입니다. 보이지 않으면 작업표시줄의 QA Tool 창을 확인해 주세요.';notice($('folderStatus').textContent,'progress');const result=await request('/api/settings/pick','POST',{},130000);showSettings(result);const msg=result.folder_selected===false?'폴더 선택 취소 · 기존 경로 유지':result.folder_selected===true?'저장 경로 설정 완료':'저장 경로 설정 확인 완료';$('folderStatus').textContent=result.warning||msg;notice($('folderStatus').textContent,result.warning?'error':'idle');});
$('openFolder').onclick=()=>action('folderStatus',async()=>{const r=await request('/api/settings/open','POST',{});$('folderStatus').textContent=r.foreground?'저장 폴더 열기 완료':'저장 폴더 열기 요청 완료 · 작업 표시줄에서 확인';notice($('folderStatus').textContent,'idle');});
$('revoke').onclick=async()=>{if(!await qaAsk('이 PC에 등록된 모든 브라우저 인증을 초기화할까요?'))return;action('connection',async()=>{await request('/api/auth/revoke','POST',{});autoAllowed=false;await qaPairing.clear();reset();$('connection').textContent='인증 초기화 완료. 최초 인증 코드를 입력하세요.';});};
$('refresh').onclick=()=>action('devices',scan);
$('captureBtn').onclick=async()=>{
    if(busy||!connected||!device())return;
    const target=selected, before=epoch;
    if(unsavedEvidence()&&!await qaAsk('저장하지 않은 원본 또는 편집 내용이 있습니다. 새로 캡처할까요?'))return;
    if(busy||!connected||target!==selected||before!==epoch)return;
    const auto=$('captureAutoSave').checked;
    if(!auto&&!captureManualSupported)return;
    await action('captureStatus',async()=>{
        $('captureStatus').textContent='캡처 중...';notice('화면을 캡처하고 있습니다.','progress');
        const d=await request(auto?'/api/capture':'/api/capture/preview','POST',{device_id:target},230000);
        if(before!==epoch||target!==selected)throw Error('단말 연결이 변경되었습니다.');
        if(d.blob.type!=='image/png'||(auto&&!d.filename)||(!auto&&d.filename))throw Error('이미지 응답 확인 실패');
        // Decode before replacing any unsaved previous capture.
        const url=URL.createObjectURL(d.blob), image=new Image();image.src=url;
        try{await image.decode();}catch{URL.revokeObjectURL(url);throw Error('이미지 미리보기 실패');}
        if(before!==epoch||target!==selected){URL.revokeObjectURL(url);throw Error('단말 연결이 변경되었습니다.');}
        clearPreview(true);blobUrl=url;captureBlob=d.blob;captureSaved=auto;
        $('preview').src=blobUrl;$('preview').hidden=false;$('emptyPreview').hidden=true;captureEditor.load(image.naturalWidth,image.naturalHeight);
        if(auto){$('captureStatus').textContent='캡처 및 저장 완료: '+d.filename;history(d.filename);}
        else{$('captureStatus').textContent='캡처 완료 · 미저장 이미지';notice('캡처 완료 · 자동 저장 OFF (이미지 저장 버튼으로 저장)');}
    });
};
$('captureSave').onclick=async()=>{
    if(busy||!connected||!captureManualSupported||!unsavedCapture())return;
    const image=captureBlob;
    await action('captureStatus',async()=>{
        $('captureStatus').textContent='이미지 저장 중...';notice('캡처 이미지를 저장하고 있습니다.','progress');
        const r=await request('/api/capture/save','POST',image,60000);
        if(!r.filename||captureBlob!==image)throw Error('저장 응답 확인 실패');
        captureSaved=true;$('captureStatus').textContent='저장 완료: '+r.filename;history(r.filename);
    });
};
$('captureSaveEdited').onclick=async()=>{
    if(busy||!connected||!captureManualSupported||$('captureSaveEdited').disabled)return;
    if(!captureEditor.finishText())return;
    const original=captureBlob, before=epoch;
    busy=true;controls();
    try{
        $('captureStatus').textContent='편집 이미지 저장 중...';
        const edited=await captureEditor.makeBlob();
        if(before!==epoch||captureBlob!==original||!connected)throw Error('캡처 상태가 변경되었습니다.');
        const r=await request('/api/capture/save','POST',edited,60000);
        if(!r.filename||captureBlob!==original||before!==epoch)throw Error('저장 응답 확인 실패');
        captureEditor.markSaved();$('captureStatus').textContent='편집 이미지 저장 완료: '+r.filename;history(r.filename);
    }catch(e){if(e.status===403)failure(e);$('captureStatus').textContent='편집 이미지 저장 실패: '+e.message;notice($('captureStatus').textContent,'error');}finally{busy=false;controls();}
};
$('captureCopyEdited').onclick=async()=>{
    if(busy||$('captureCopyEdited').disabled)return;
    if(!navigator.clipboard?.write||typeof ClipboardItem==='undefined'){notice('이미지 복사를 지원하지 않는 브라우저입니다. 편집 이미지 저장을 이용하세요.','error');return;}
    if(!captureEditor.finishText())return;
    busy=true;controls();
    // Start the clipboard write during the user gesture; PNG encoding completes asynchronously.
    try{const image=captureEditor.makeBlob();image.catch(()=>{});await navigator.clipboard.write([new ClipboardItem({'image/png':image})]);notice('편집 이미지 복사 완료 · 붙여넣기 하세요.');}catch(e){notice('이미지 복사 실패: 브라우저 권한을 확인하거나 편집 이미지를 저장하세요.','error');}finally{busy=false;controls();}
};
$('start').onclick=()=>action('mediaStatus',async()=>{$('mediaStatus').textContent='녹화 준비 중...';notice('녹화를 준비하고 있습니다.','progress');await request('/api/record/start','POST',{device_id:selected},180000);await status();$('mediaStatus').textContent='녹화 중';notice('화면 녹화 중입니다.','progress');});
$('stop').onclick=()=>action('mediaStatus',async()=>{$('mediaStatus').textContent='녹화 종료 및 저장 중...';notice('녹화 영상을 저장하고 있습니다.','progress');const d=await request('/api/record/stop','POST',{},240000);$('mediaStatus').textContent='녹화 저장 완료: '+d.filename;history(d.filename);await status();});
$('release').onclick=async()=>{const deviceAtPrompt=selected;if(await qaAsk('저장 대기만 해제합니다. 단말의 원본 영상은 남습니다. 진행할까요?')&&connected&&selected===deviceAtPrompt)action('mediaStatus',async()=>{await request('/api/record/release','POST',{});await status();$('mediaStatus').textContent='저장 대기 해제: 단말 원본 보존';notice('저장 대기 해제: 단말 원본 보존','idle');});};
async function videoWork(fn){if(busy||!connected||device()?.platform!=='iOS'||state!=='idle')return;const target=selected,before=epoch;busy=true;controls();const call=async(op,id)=>{const body={device_id:target};if(id)body.video_id=id;const paths={list:'/api/videos',preview:'/api/videos/preview',save:'/api/videos/import'};const result=await request(paths[op],'POST',body,630000);if(before!==epoch||target!==selected)throw Error('단말 연결이 변경되었습니다.');return result;};try{await fn(call);}catch(e){if(e.status===403)failure(e);$('videoNotice').textContent=e.message;notice(e.message,'error');}finally{busy=false;controls();}}
$('list').onclick=()=>videoWork(async call=>{clearVideos();$('inlineVideos').hidden=false;$('videoNotice').textContent='영상 목록 확인 중...';const r=await call('list');for(const v of r.videos){const b=document.createElement('button');b.className='video secondary';b.textContent=v.name+' · '+(v.size/1048576).toFixed(1)+' MB · '+v.date;b.setAttribute('aria-pressed','false');b.onclick=()=>videoWork(async call=>{clearVideoPlayer();chosenVideo=v;for(const other of $('videos').querySelectorAll('button'))other.setAttribute('aria-pressed',String(other===b));$('videoDetails').textContent=v.name;$('videoNotice').textContent='원본 전송 및 호환 영상 변환 중...';if(v.size>250*1024*1024){videoFailed=true;$('videoNotice').textContent='250MB 초과: 미리보기 제한. 원본 저장은 확인 후 가능합니다.';return;}try{const r=await call('preview',v.id);videoUrl=URL.createObjectURL(r.blob);player.src=videoUrl;player.hidden=false;$('videoEmpty').hidden=true;$('videoNotice').textContent='영상 재생 준비 중...';}catch(e){if(e.status===403)throw e;videoFailed=true;$('videoNotice').textContent=e.message+' · 원본 저장은 별도 확인 후 가능합니다.';}});$('videos').append(b);}$('videoNotice').textContent=r.videos.length+'개 영상 검색 완료';});
player.onloadedmetadata=()=>{if(!videoUrl||!chosenVideo)return;$('videoDetails').textContent=chosenVideo.name+' · '+Math.round(player.duration)+'초';};
player.oncanplay=()=>{if(!videoUrl)return;videoReady=true;videoFailed=false;if(!videoSaved)$('videoNotice').textContent='미리보기 준비 완료. 확인 후 저장해 주세요.';videoControls();};
player.onerror=()=>{if(!videoUrl)return;videoReady=false;videoFailed=true;$('videoNotice').textContent='미리보기 재생 실패 (MediaError '+(player.error?.code??'?')+'). 원본 저장은 확인 후 가능합니다.';videoControls();};
$('videoSave').onclick=async()=>{if(!chosenVideo||videoSaved)return;const videoAtPrompt=chosenVideo,deviceAtPrompt=selected;if(videoFailed&&!await qaAsk('미리보기를 확인하지 못했습니다. 원본 영상을 저장할까요?'))return;if(!connected||chosenVideo!==videoAtPrompt||selected!==deviceAtPrompt||videoSaved)return;videoWork(async call=>{$('videoNotice').textContent='원본 저장 중...';notice('녹화 영상을 저장하고 있습니다.','progress');const r=await call('save',chosenVideo.id);videoSaved=true;$('videoNotice').textContent='저장 완료: '+r.filename;$('mediaStatus').textContent='영상 저장 완료: '+r.filename;history(r.filename);});};
$('videoClose').onclick=()=>{if(!busy){clearVideos();controls();}};
window.addEventListener('pagehide',()=>{if(videoUrl)URL.revokeObjectURL(videoUrl);});
setInterval(async()=>{if(!connected||polling)return;polling=true;const before=epoch;try{await status();}catch(e){if(before===epoch&&!busy)failure(e);}finally{polling=false;}},3000);

const logClient=Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('');
let searchSerial=0,searchBusy=false,searchRows=[],searchResult=false,logSessionDevice="";
function clearFullSearch(){searchSerial++;searchRows=[];searchResult=false;$("logSearchStatus").textContent="";$("logSymptom").value="전체";$("logContext").value="0";}
let logStopping=false,logDumpActive=false,logActive=false,logId=null,logRows=[],logCursor=0,logApps=[],logPolling=false,logDoneNotice='',logRevision=0,logRawConfirmed=false,logSeq=0,logApplied=0,logTotal=0,logStopBusy=false,logOwned=false,logPreviewLimited=false;
function maskLabel(){const on=$('logMask').checked;$('maskLabel').textContent=on?'ON':'OFF';$('logPrivacy').hidden=on;}
function resetLogApps(){clearFullSearch();logRevision++;logRows=[];logCursor=Math.max(logCursor,logTotal);if(logId)renderLogRows();logApps=[];$('logAppSearch').value='';$('logScope').value='all';$('logApp').replaceChildren(new Option('앱을 선택해 주세요.',''));closeAppPicker();updateChosenApp();$('logMask').checked=true;logRawConfirmed=false;maskLabel();}
function resetLogUI(){logRevision++;logActive=false;logStopping=false;logDumpActive=false;logOwned=false;logPreviewLimited=false;logId=null;logRows=[];logCursor=0;logTotal=0;logDoneNotice='';resetLogApps();$('logStatus').textContent='수집 대기 중';$('logCount').textContent='0줄';$('logView').textContent='';}
function logControls(){const d=device(),locked=busy||!connected||!d||logActive,appScope=$('logScope').value==='app';$('logAppFields').hidden=!appScope; $('appPickerToggle').disabled=locked||!appScope;if(locked||!appScope)closeAppPicker();$('logAppCount').textContent=appScope?(logApps.length?`${$('logApp').options.length-1} / ${logApps.length}개 앱`:'앱 목록을 조회해 주세요.'):'특정 앱 로그를 선택하면 검색할 수 있습니다.';$('logFullSearch').disabled=searchBusy||!connected||!logOwned||!logId||logSessionDevice!==selected||$('logSymptom').value==='전체';$('logContext').disabled=$('logSymptom').value==='전체';$('logMask').disabled=locked;$('logScope').disabled=locked;$('logApps').disabled=locked||!appScope;$('logAppSearch').disabled=locked||!appScope;$('logApp').disabled=locked||!appScope;$('appLabelActions').hidden=d?.platform!=='Android';$('appRename').disabled=$('appLookup').disabled=locked||!appScope||!$('logApp').value||d?.platform!=='Android';$('logStart').disabled=logActive?(logStopBusy||logStopping||!connected):locked||logStopBusy||(appScope&&!$('logApp').value);$('logStart').textContent=logStopBusy||logStopping?'저장 중...':logActive?(logDumpActive?'추출 취소':'수집 중지 / 저장'):'수집 시작';$('logStart').classList.toggle('primary',!logActive&&!logStopBusy);$('logStart').classList.toggle('danger',logActive||logStopBusy);$('logDump').hidden=d?.platform!=='Android';$('logDump').disabled=locked||d?.platform!=='Android'||(appScope&&!$('logApp').value);if(logActive){$('pickFolder').disabled=true;$('revoke').disabled=true;}maskLabel();}
function updateChosenApp(){const a=logApps.find(x=>x.id===$('logApp').value);$('appChosen').textContent=a?(a.name===a.id?a.id:a.name+' · '+a.id):'앱을 선택해 주세요.';}
function closeAppPicker(){$('appPickerResults').hidden=true;$('appPickerToggle').setAttribute('aria-expanded','false');}
function openAppPicker(){if($('appPickerToggle').disabled)return;$('logAppSearch').value='';renderLogApps();$('appPickerResults').hidden=false;$('appPickerToggle').setAttribute('aria-expanded','true');$('logAppSearch').focus();}
function renderLogApps(){const prev=$('logApp').value,q=$('logAppSearch').value.trim().toLowerCase();$('logApp').replaceChildren(new Option('앱을 선택해 주세요.',''));for(const a of logApps){if((a.name+' '+a.id).toLowerCase().includes(q))$('logApp').add(new Option(a.name===a.id?a.id:a.name+' · '+a.id,a.id));}if([...$('logApp').options].some(x=>x.value===prev))$('logApp').value=prev;updateChosenApp();$('appNoResults').hidden=$('logApp').options.length>1;logControls();}
function renderLogRows(){const view=$('logView'),old=view.scrollTop,q=$('logSearch').value.toLowerCase();if($('logSymptom').value!=='전체'&&!searchResult)return;view.textContent=($('logSymptom').value==='전체'?logRows:searchRows).filter(r=>!q||r.toLowerCase().includes(q)).join('\n');view.scrollTop=$('logSymptom').value==='전체'&&$('logScroll').checked?view.scrollHeight:old;}
async function updateLogs(){const rev=logRevision,before=epoch,after=logCursor,seq=++logSeq;const d=await request('/api/log/status','POST',{after,client_id:logClient,allow_raw:logRawConfirmed&&!$('logMask').checked});if(before!==epoch||rev!==logRevision||seq<logApplied)return;logApplied=seq;
 if(d.id!==logId){clearFullSearch();logId=d.id;logPreviewLimited=false;logRows=[];logCursor=0;logTotal=0;logDoneNotice='';renderLogRows();if(after>0){return updateLogs();}}
 logActive=!!d.active;logStopping=logActive&&d.state==='stopping';logDumpActive=logActive&&!!d.dump;logOwned=!!d.owner;logSessionDevice=d.device_id||"";logTotal=d.count||0;
 if(!d.id){$('logStatus').textContent='수집 대기 중';$('logCount').textContent='0줄';controls();return;}
 if(d.owner&&d.device_id===selected&&(d.masked||logRawConfirmed&&!$('logMask').checked)&&d.rows?.length){if(d.rows[0].n>logCursor+1)logPreviewLimited=true;for(const r of d.rows){if(r.n>logCursor){logRows.push(r.text);logCursor=r.n;}}if(logRows.length>2000)logRows=logRows.slice(-2000);renderLogRows();}
 if(!logActive&&d.device_id!==selected){const saved=d.state==='saved';if(logDoneNotice!==d.id){logDoneNotice=d.id;notice((saved?'로그 저장 완료: ':'로그 부분 저장 / 종료 확인: ')+d.filename+(d.error?' · '+d.error:''),saved?'success':'error');}$('logStatus').textContent='수집 대기 중';$('logCount').textContent='0줄';controls();return;}
 const desc=d.dump?'누적 로그 추출':'실시간 로그 수집';$('logCount').textContent=d.count+'줄'+(logPreviewLimited?' · 화면 일부 생략':'');
 if(logActive){$('logStatus').textContent=desc+(d.state==='stopping'?' 종료 대기 중':' 중')+(d.masked?' · 마스킹 ON':' · 마스킹 OFF')+(!d.owner?' · 다른 브라우저 세션 (미리보기 제한)':'');if(d.owner)$('logMask').checked=d.masked;if(noticeKind==='idle')notice(desc+' 중입니다.','progress');}
 else {const msg=(d.state==='saved'?'로그 저장 완료: ':'부분 저장 / 종료 확인: ')+d.filename+(d.error?' · '+d.error:'')+(d.reason&&d.reason!=='사용자 중지'?' · '+d.reason:'');$('logStatus').textContent=msg;if(logDoneNotice!==d.id){logDoneNotice=d.id;notice(msg,d.state==='saved'?'success':'error');}}
 controls();}
$('logMask').onchange=()=>{if(!$('logMask').checked){logRawConfirmed=true;}else{clearFullSearch();logRawConfirmed=false;logRevision++;if(!logActive){logRows=[];logCursor=Math.max(logCursor,logTotal);renderLogRows();}}maskLabel();};
$('logScope').onchange=()=>{logControls();if($('logScope').value==='app'&&!logApps.length)$('logApps').click();};$('logApp').onchange=()=>{updateChosenApp();logControls();};$('logApp').onclick=()=>{if($('logApp').value){closeAppPicker();$('appPickerToggle').focus();}};$('logAppSearch').oninput=renderLogApps;$('logSearch').oninput=renderLogRows;$('logScroll').onchange=renderLogRows;
$('logApps').onclick=()=>action('logStatus',async()=>{const target=selected;$('logStatus').textContent='설치 앱 조회 중...';const d=await request('/api/log/apps','POST',{device_id:target},65000);if(selected!==target)return;logApps=d.apps;renderLogApps();$('logStatus').textContent=logApps.length+'개 앱 조회 완료';});
function startLogs(dump){return action('logStatus',async()=>{clearFullSearch();logRevision++;logId=null;logOwned=false;logPreviewLimited=false;logCursor=0;logTotal=0;logRows=[];logDoneNotice='';renderLogRows();const masked=$('logMask').checked;const app_id=$('logScope').value==='app'?$('logApp').value:null;if($('logScope').value==='app'&&!app_id)throw Error('앱을 선택해 주세요.');if(!masked&&!logRawConfirmed)throw Error('마스킹 OFF 확인이 필요합니다.');await request('/api/log/start','POST',{device_id:selected,client_id:logClient,app_id,masked,raw_confirmed:!masked&&logRawConfirmed,dump});await updateLogs();});}
async function fullLogSearch(){
 const symptom=$('logSymptom').value, serial=++searchSerial;
 searchResult=false;searchRows=[];
 if(symptom==='전체'){$('logSearchStatus').textContent='';renderLogRows();logControls();return;}
 $('logView').textContent='';
 if(!connected||!logOwned||!logId||logSessionDevice!==selected){$('logSearchStatus').textContent='검색할 현재 수집 로그 파일이 없습니다.';logControls();return;}
 if(searchBusy){$('logSearchStatus').textContent='이전 검색 완료 후 전체 로그 재검색을 눌러 주세요.';return;}
 searchBusy=true;logControls();$('logSearchStatus').textContent='전체 저장 로그 검색 중...';
 try{const result=await request('/api/log/search','POST',{client_id:logClient,session_id:logId,device_id:selected,symptom,radius:Number($('logContext').value),allow_raw:logRawConfirmed&&!$('logMask').checked},120000);
 if(serial!==searchSerial)return;
 searchRows=result.rows;searchResult=true;renderLogRows();$('logView').scrollTop=0;
 $('logSearchStatus').textContent=`전체 ${result.total.toLocaleString()}줄 검사 · 일치 ${result.count.toLocaleString()}줄${result.limited?' · 표시 일부 제한':''}`;
 if(!result.count)$('logView').textContent='해당 증상과 일치하는 로그가 없습니다.';
 }catch(e){if(serial===searchSerial)$('logSearchStatus').textContent='전체 검색 실패: '+e.message;}finally{searchBusy=false;logControls();}
}
$('logSymptom').onchange=fullLogSearch;$('logContext').onchange=fullLogSearch;$('logFullSearch').onclick=fullLogSearch;
$('appPickerToggle').onclick=()=>{$('appPickerResults').hidden?openAppPicker():closeAppPicker();};
document.addEventListener('pointerdown',e=>{if(!$('appPicker').contains(e.target))closeAppPicker();});
$('appPicker').addEventListener('keydown',e=>{if(e.key==='Escape'){closeAppPicker();$('appPickerToggle').focus();}});
$('logApp').addEventListener('keydown',e=>{if(e.key==='Enter'&&$('logApp').value){e.preventDefault();updateChosenApp();closeAppPicker();logControls();$('appPickerToggle').focus();}});
$('logSearchClear').onclick=()=>{clearFullSearch();$('logSearch').value='';renderLogRows();logControls();};
$('logStart').onclick=()=>logActive?stopLogs():startLogs(false);$('logDump').onclick=()=>startLogs(true);
async function stopLogs(){if(logStopBusy||logStopping||!connected||!logActive)return;logStopBusy=true;logRevision++;logControls();$('logStatus').textContent='로그 종료 및 저장 확인 중...';try{await request('/api/log/stop','POST',{session_id:logId},30000);await updateLogs();}catch(e){$('logStatus').textContent=e.message;notice(e.message,'error');if(e.status===403)failure(e);}finally{logStopBusy=false;controls();}}
window.addEventListener('pagehide',()=>{if(logActive&&logOwned&&logId&&code){fetch(api+'/api/log/stop',{method:'POST',headers:{'X-QA-Probe-Token':code,'Content-Type':'application/json'},body:JSON.stringify({client_id:logClient,session_id:logId,owner_only:true}),targetAddressSpace:'loopback',credentials:'omit',redirect:'error',keepalive:true}).catch(()=>{});}});
setInterval(async()=>{if(!connected||logPolling)return;logPolling=true;const before=epoch;try{await updateLogs();}catch(e){if(before===epoch&&!busy){$('logStatus').textContent=e.message;if(e.status===403)failure(e);}}finally{logPolling=false;}},1500);

controls();



async function changeAppLabel(name){return action('logStatus',async()=>{const target=selected,id=$('logApp').value;if(!id)return;const body={device_id:target,app_id:id};if(name!==null)body.name=name;const r=await request('/api/log/app-label','POST',body,65000);if(selected!==target)return;const a=logApps.find(x=>x.id===id);if(a)a.name=r.name;$('logAppSearch').value='';renderLogApps();$('logApp').value=id;updateChosenApp();logControls();$('logStatus').textContent=r.message;});}
$('appRename').onclick=async()=>{const a=logApps.find(x=>x.id===$('logApp').value);if(!a)return;const name=await qaAsk('표시할 앱 이름 (빈 값은 기본 이름으로 복원)',a.name===a.id?'':a.name);if(name!==null&&connected&&$('logApp').value===a.id)changeAppLabel(name);};
$('appLookup').onclick=()=>changeAppLabel(null);

// v0.5.4 presentation-only app actions menu
$('appLabelActions').addEventListener('toggle',()=>{if($('appLabelActions').open&&$('appRename').disabled)$('appLabelActions').open=false;});
for(const id of ['appRename','appLookup'])$(id).addEventListener('click',()=>{$('appLabelActions').open=false;});
document.addEventListener('pointerdown',e=>{if(!$('appLabelActions').contains(e.target))$('appLabelActions').open=false;});
document.addEventListener('keydown',e=>{if(e.key==='Escape')$('appLabelActions').open=false;});

function paintCrash(){for(const b of document.querySelectorAll('[data-crash]')){const id=b.dataset.crash,st=crashStates[id]||{},pending=crashPending.get(id),wrap=b.parentElement,info=wrap.querySelector('.crash-info');const mode=pending||st.stopping?'pending':st.error?'error':st.active?'active':'idle';wrap.dataset.watch=mode;b.textContent=pending||(st.stopping?'중지 중':st.active?'감지 중지':'감지 시작');b.disabled=busy||!connected||!!st.stopping||!!pending;b.setAttribute('aria-pressed',String(!!st.active));info.setAttribute('role','status');info.textContent=(pending||(st.stopping?'감지 중지 중':st.active?'● Crash 감지 중':st.error?'감지 종료 · 확인 필요':'Crash 감지 대기'))+' · '+(st.count||0)+'건'+(st.error?'\n'+st.error:'');}if(Object.values(crashStates).some(s=>s.active)||crashPending.size)$('pickFolder').disabled=true;}
async function crashPoll(){if(!connected||crashPolling)return;crashPolling=true;const e=epoch;try{const next=await request('/api/crash/status');if(e!==epoch)return;for(const [id,st] of Object.entries(next)){if(st.count>(crashStates[id]?.count||0))notice('Crash 감지 및 저장: '+st.filename,'success');else if(st.error&&st.error!==crashStates[id]?.error)notice(st.error,'error');}crashStates=next;paintCrash();await analysisPoll(e);}catch(e){if(connected)notice('Crash 상태 확인 실패: '+e.message,'error');}finally{crashPolling=false;}}
setInterval(crashPoll,2000);
let analysisRows=[], manualRows=null, selectedCrash='', knownCrash=new Set(), analysisRevision=-1, analysisEpoch=0;
const unreadCrash=new Set();
function paintCrashNotice(pulse=false){const n=unreadCrash.size,b=$('crashNotice'), badge=$('crashUnread');b.hidden=!n;badge.hidden=!n;badge.textContent=n?String(n):'';b.textContent=n?`Crash 분석 완료 · 신규 ${n}개 유형 — 결과 확인`: '';$('noticeMessage').hidden=!!n;$('noticeOpen').hidden=!!n||noticeKind!=='success';$('noticeBar').classList.toggle('crash-alert',!!n);if(pulse&&n){b.classList.remove('crash-pulse');void b.offsetWidth;b.classList.add('crash-pulse');}}

function clearCrashAnalysis(){analysisRows=[];manualRows=null;selectedCrash='';knownCrash.clear();analysisRevision=-1;analysisEpoch++;unreadCrash.clear();paintCrashNotice();renderAnalysis();}
function rowKey(r,i){return r.id||r.signature||String(i);}
function currentRows(){return manualRows===null?analysisRows:manualRows;}
function currentCrash(){return currentRows().find((r,i)=>rowKey(r,i)===selectedCrash);}

function detailNode(tag,text,cls){const n=document.createElement(tag);if(text!==undefined)n.textContent=String(text);if(cls)n.className=cls;return n;}
function renderCrashDetail(r){const root=$('crashStructured');root.replaceChildren();$('crashReport').textContent=r?r.report:'';$('crashRaw').hidden=!r;if(!r){root.append(detailNode('p','분석 결과가 없습니다.'),detailNode('small','Crash 감지를 시작하거나 저장된 로그 파일을 불러와 주세요.'));return;}const ios=r.platform?.toLowerCase()==='ios',d=ios?(r.details||{}):r;const val=(x)=>x===undefined||x===null||x===''?'로그에서 확인되지 않음':String(x);const section=(name)=>{const x=detailNode('section',undefined,'crash-section');x.append(detailNode('h3',name));root.append(x);return x;};const fields=(parent,items)=>{const dl=detailNode('dl',undefined,'crash-fields');for(const [k,v] of items){dl.append(detailNode('dt',k),detailNode('dd',val(v)));}parent.append(dl);};const summary=section('01. QA 담당자용 요약');summary.append(detailNode('div',val(r.exception||r.kind),'crash-exception'));fields(summary,[['단말 OS',r.platform],['발생 앱 / 프로세스',r.process],['발생 시각',ios?d.date:r.timestamp],['동일 유형 발생',`${r.count||1}건`],['로그 파일',r.filename]]);summary.append(detailNode('p',val(ios?d.message:r.explanation),'crash-explanation'));const tech=section('02. 개발자 확인 정보');fields(tech,ios?[['분류',r.kind],['Bundle ID',d.bundle],['예외 유형',d.exception],['종료 사유',d.termination],['문제 스레드',d.thread],['리포트 유형',d.bug_type]]:[['분류',r.kind],['예외 / 시그널',r.exception],['오류 메시지',r.message],['발생 의심 위치',r.location],['원인 체인',r.cause]]);const check=section('03. 추가 확인 사항');if(ios){check.append(detailNode('p',val(d.notes)));}else{const part=(r.report||'').split('4. 개발자 확인 요청')[1]?.split('5. QA 추가 기입 항목')[0]?.trim();check.append(detailNode('p',part||'원본 로그 및 해당 빌드의 코드 확인이 필요합니다.','crash-checks'));}check.append(detailNode('p','QA 추가 기록: 앱 버전, 테스트 환경, 재현 절차, 기대 결과 및 실제 결과.','crash-muted'));check.append(detailNode('p','자동 분석은 로그 기반 추정입니다. 근본 원인 및 재현 절차는 확정하지 않습니다.','crash-muted'));const evidence=section('04. 로그 근거');evidence.append(detailNode('pre',val(ios?(d.frames||[]).join('\n'):r.evidence),'crash-evidence'));}
function renderAnalysis(){const rows=currentRows(), list=$('crashResults');list.replaceChildren();if(!currentCrash())selectedCrash=rows.length?rowKey(rows[0],0):'';rows.forEach((r,i)=>{const b=document.createElement('button');b.type='button';b.className='secondary crash-result'+(rowKey(r,i)===selectedCrash?' chosen':'');b.textContent=(r.platform||'')+' · '+(r.exception||r.kind||'분석 결과')+' · '+(r.process||'미확인')+' · '+r.count+'건';b.onclick=()=>{selectedCrash=rowKey(r,i);renderAnalysis();};list.append(b);});const r=currentCrash();$('crashResults').hidden=!rows.length;$('crashStructured').classList.toggle('crash-empty',!r);$('crashLive').classList.toggle('active-source',manualRows===null);renderCrashDetail(r);$('crashAnalysisStatus').textContent=(manualRows===null?'자동 감지':'파일 분석')+' · '+rows.length+'개 유형';for(const id of ['crashCopy','crashTxt','crashJson'])$(id).disabled=!r;}
function showAnalysis(){analysisEpoch++;manualRows=null;const fresh=unreadCrash.values().next().value;if(fresh)selectedCrash=fresh;page('crashDialog');unreadCrash.clear();paintCrashNotice();renderAnalysis();}
async function analysisPoll(e){const a=await request('/api/crash/analysis');if(e!==epoch||a.revision===analysisRevision)return;if(a.revision<analysisRevision){knownCrash.clear();unreadCrash.clear();}analysisRevision=a.revision;analysisRows=a.results||[];const fresh=analysisRows.filter(r=>!knownCrash.has(r.id));for(const r of analysisRows)knownCrash.add(r.id);for(const r of fresh)unreadCrash.add(r.id);paintCrashNotice(fresh.length>0);if(manualRows===null)renderAnalysis();}
$('crashNotice').onclick=showAnalysis;
$('crashOpen').onclick=()=>{document.querySelector('.settings-pop').open=false;showAnalysis();};$('crashLive').onclick=showAnalysis;
$('crashPick').onclick=()=>$('crashFile').click();
$('crashFile').onchange=async()=>{const f=$('crashFile').files[0], e=epoch, a=++analysisEpoch;$('crashFile').value='';if(!f)return;if(!connected){$('crashAnalysisStatus').textContent='Agent 연결 후 실행해 주세요.';return;}if(f.size>12*1024*1024){$('crashAnalysisStatus').textContent='최대 12MB 파일을 선택해 주세요.';return;}try{$('crashAnalysisStatus').textContent='분석 중';const d=await request('/api/crash/manual','POST',{name:f.name,text:await f.text()},60000);if(e!==epoch||a!==analysisEpoch)return;manualRows=d.results;selectedCrash='';renderAnalysis();}catch(err){$('crashAnalysisStatus').textContent=err.message;}};
$('crashCopy').onclick=async()=>{try{await navigator.clipboard.writeText(currentCrash().report);$('crashAnalysisStatus').textContent='리포트 복사 완료';}catch{$('crashAnalysisStatus').textContent='복사 실패: TXT 저장을 이용해 주세요.';}};
function saveAnalysis(data,name,type){const u=URL.createObjectURL(new Blob([data],{type})),a=document.createElement('a');a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),1000);}
$('crashTxt').onclick=()=>saveAnalysis(currentCrash().report,'crash_bug_report.txt','text/plain;charset=utf-8');$('crashJson').onclick=()=>saveAnalysis(JSON.stringify(currentRows(),null,2),'crash_analysis.json','application/json');

let updateSupported=false,updateFeedback=false,updateInfo=null,updateChecking=false,updatePending=false,updateGeneration=0,installedVersion=null;
function versionLabel(v){return typeof v==='string'&&/^\d{1,5}\.\d{1,5}\.\d{1,5}$/.test(v)?'v'+v:'미확인';}
function versionLine(r){return '현재 설치 '+versionLabel(r?.current??installedVersion)+' · 배포 '+versionLabel(r?.latest);}
function updateVersionDetails(r){const v=$('updateVersions'),n=$('updateNotes');if(v)v.textContent=versionLine(r);if(n){const notes=Array.isArray(r?.notes)?r.notes.slice(0,5).filter(x=>typeof x==='string'&&x.length<=120):[];n.hidden=!r?.available;n.textContent=notes.length?'주요 변경 사항: '+notes.join(' / '):'주요 변경 사항: 정보 없음';}}
function updateMessage(t,kind='progress'){ $('updateStatus').textContent=t;notice(t,kind); }
function resetUpdate(){updateGeneration++;installedVersion=null;updateVersionDetails(null);updateSupported=false;updateFeedback=false;updateInfo=null;updateChecking=false;updatePending=false;$('updateNotice').hidden=true;$('updateNotice').disabled=false;$('updateCheck').disabled=true;$('updateStatus').textContent='Agent 연결 후 업데이트 확인';}
function setUpdateHealth(d){installedVersion=d.agent_version;updateVersionDetails(null);updateSupported=!!d.updater;updateFeedback=d.update_feedback===true;$('updateCheck').disabled=!updateSupported;$('updateStatus').textContent=updateSupported?'Agent '+versionLabel(installedVersion):'현재 Agent는 자동 업데이트 미지원 · 설치 파일 다운로드 후 수동 업데이트';if(updateSupported)checkAgentUpdate(false);}
async function checkAgentUpdate(manual){
 if(!connected||!updateSupported||updateChecking||updatePending)return;
 const gen=updateGeneration;updateChecking=true;$('updateCheck').disabled=true;
 if(manual)updateMessage('업데이트 확인 중입니다. · 현재 '+versionLabel(installedVersion));
 try{const r=await request('/api/update/check','GET',null,35000);if(gen!==updateGeneration)return;updateInfo=r;installedVersion=r.current;updateVersionDetails(r);
 const t=r.available?versionLine(r)+' · 업데이트 가능':'업데이트 필요 없음 · '+versionLine(r);
 $('updateStatus').textContent=t;$('updateNotice').textContent=versionLabel(r.current)+' → '+versionLabel(r.latest)+' 업데이트';$('updateNotice').hidden=!r.available;
 if(manual)notice(t,'idle');
 }catch(e){if(gen===updateGeneration){updateInfo=null;updateVersionDetails(null);$('updateNotice').hidden=true;const t='업데이트 확인 실패 · 현재 '+versionLabel(installedVersion)+' · '+e.message;$('updateStatus').textContent=t;if(manual)notice(t,'error');}}
 finally{if(gen===updateGeneration){updateChecking=false;$('updateCheck').disabled=!updateSupported||updatePending;}}
}
$('updateCheck').onclick=()=>checkAgentUpdate(true);
async function followUpdate(gen){
 const terminal=new Set(['current','cancelled','blocked','failed','handoff']);
 const deadline=Date.now()+35*60*1000;
 while(gen===updateGeneration&&Date.now()<deadline){
  await new Promise(resolve=>setTimeout(resolve,1500));if(gen!==updateGeneration)return;
  try{const r=await request('/api/update/status','GET',null,10000);if(gen!==updateGeneration)return;
   const t=versionLine({current:r.current??updateInfo?.current,latest:r.latest??updateInfo?.latest})+' · '+r.message+(r.phase==='download'?' '+r.percent+'%':'');updateMessage(t,['failed','blocked'].includes(r.phase)?'error':terminal.has(r.phase)?'idle':'progress');
   if(terminal.has(r.phase))return;
  }catch(e){if(gen===updateGeneration)updateMessage(e.status===409?'Agent 업데이트 종료 준비 중 · PC 설치 창을 확인해 주세요.':'업데이트 상태 확인 중단 · PC의 승인/설치 창을 확인해 주세요.',e.status===409?'progress':'error');return;}
 }
 if(gen===updateGeneration)updateMessage('업데이트 상태 확인 시간이 초과되었습니다. PC의 Agent 상태를 확인해 주세요.','error');
}
$('updateNotice').onclick=async()=>{
 if(updatePending)return;
 if(!connected||!updateSupported||!updateInfo?.available||busy||state!=='idle'||logActive||Object.values(crashStates).some(x=>x.active)){updateMessage('작업을 중지하고 저장한 뒤 업데이트해 주세요.','error');return;}
 const gen=updateGeneration;updatePending=true;$('updateNotice').disabled=true;$('updateCheck').disabled=true;updateMessage(versionLine(updateInfo)+' · 업데이트 요청 중입니다.');
 try{await request('/api/update/request','POST',{});if(gen!==updateGeneration)return;updateMessage(versionLine(updateInfo)+' · PC의 업데이트 승인 창을 확인해 주세요.');if(updateFeedback)await followUpdate(gen);else updateMessage(versionLine(updateInfo)+' · PC의 업데이트 승인 창을 확인해 주세요. 반응이 없으면 트레이 또는 수동 설치를 확인해 주세요.');}
 catch(e){if(gen===updateGeneration)updateMessage(versionLine(updateInfo)+' · 업데이트 요청 실패 · '+e.message,'error');}
 finally{if(gen===updateGeneration){updatePending=false;$('updateNotice').disabled=false;$('updateCheck').disabled=!updateSupported;}}
};

// v0.8.5: scoped Web confirmation dialog; no API or Agent changes.
function qaAsk(message, initial=null){
 const dialog=$('qaDialog'), field=$('qaDialogField'), input=$('qaDialogInput');
 if(dialog.open)return Promise.resolve(null);
 $('qaDialogTitle').textContent=initial===null?'확인':'앱 이름 수정';
 $('qaDialogMessage').textContent=message;field.hidden=initial===null;input.value=initial??'';dialog.returnValue='cancel';
 return new Promise(resolve=>{dialog.addEventListener('close',()=>resolve(dialog.returnValue==='ok'?(initial===null?true:input.value):null),{once:true});dialog.showModal();if(initial!==null)input.focus();});
}

$('iosConnectionHelp').onclick=()=>{const d=$('iosHelpDialog');if(!d.open&&!$('qaDialog').open)d.showModal();};
$('iosHelpClose').onclick=()=>$('iosHelpDialog').close();
// Rev5 menu behavior: close on outside pointer, actionable selection, Escape; keep overlay.
const settingsMenu=document.querySelector('.settings-pop');
function closeSettings(restoreFocus=false){if(!settingsMenu.open)return;settingsMenu.open=false;if(restoreFocus)settingsMenu.querySelector('summary').focus();}
document.addEventListener('pointerdown',e=>{if(settingsMenu.open&&!settingsMenu.contains(e.target))closeSettings();});
settingsMenu.addEventListener('click',e=>{const item=e.target.closest('button,a[href]');if(item&&!item.disabled)closeSettings(true);});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&settingsMenu.open){e.preventDefault();closeSettings(true);}});
function developerTarget(){const d=device(),ios=devices.filter(x=>x.platform==='iOS');return d?.platform==='iOS'?d:ios.length===1?ios[0]:null;}
function developerBlock(){const d=developerTarget();if(!connected)return 'Agent 연결 후 사용 가능합니다.';if(!developerSupported)return '현재 Agent는 메뉴 노출 요청을 지원하지 않습니다.';if(!d)return devices.some(x=>x.platform==='iOS')?'요청할 iOS 단말을 선택하세요.':'iOS 단말 연결 후 다시 검색하세요.';if(!/^\d+(?:\.|$)/.test(String(d.version)))return 'iOS 버전 확인 후 다시 검색하세요.';if(parseInt(d.version,10)<16)return 'iOS 15 이하에서는 개발자 모드 메뉴 요청이 필요하지 않습니다.';if(busy||state!=='idle'||logActive||crashPending.size||Object.values(crashStates).some(x=>x.active||x.stopping))return '진행 중인 단말 작업을 종료한 후 요청하세요.';return '';}
function developerControls(){const b=developerBlock(),d=developerTarget();$('developerReveal').disabled=developerPending||!!b;$('developerStatus').textContent=developerPending?'메뉴 노출 요청 중입니다.':b||developerResult||'요청 대상: '+(d.name||'iOS 단말')+' · iOS '+d.version;}
function developerTab(os){$('developerAndroidTab').setAttribute('aria-pressed',String(os==='android'));$('developerIosTab').setAttribute('aria-pressed',String(os==='ios'));$('developerAndroid').hidden=os!=='android';$('developerIos').hidden=os!=='ios';}
$('developerGuideOpen').onclick=()=>{closeSettings();developerResult='';developerTab(device()?.platform==='Android'?'android':'ios');developerControls();if(!$('developerGuide').open&&!$('qaDialog').open&&!$('iosHelpDialog').open)$('developerGuide').showModal();};
$('developerGuideClose').onclick=()=>$('developerGuide').close();
$('developerAndroidTab').onclick=()=>developerTab('android');$('developerIosTab').onclick=()=>developerTab('ios');
$('developerReveal').onclick=async()=>{if(developerPending||developerBlock())return;const target=developerTarget().id,gen=epoch;developerPending=true;developerResult='';busy=true;controls();try{const r=await request('/api/ios/developer-mode/reveal','POST',{device_id:target},50000);if(gen===epoch){developerResult=r.message;notice(r.message,'idle');}}catch(e){if(gen===epoch){developerResult=e.message;notice(e.message,'error');if(e.status===403)failure(e);}}finally{developerPending=false;busy=false;controls();}};

connectAuto();setInterval(()=>{if(!connected&&autoAllowed&&!busy)connectAuto();},8000);
setInterval(()=>{if(connected&&updateSupported&&!busy)checkAgentUpdate(false);},600000);
