'use strict';
// Local-only annotation layer. The original PNG is never modified.
window.captureEditor = (() => {
  const $ = id => document.getElementById(id), canvas = $('captureCanvas'), ctx = canvas.getContext('2d');
  const panel = $('captureEditor'), stage = $('captureStage');
  const tools = [...panel.querySelectorAll('[data-draw]')];
  // Suppress native selection/image dragging on the preview surface only.
  // Text input and formatting controls must remain interactive.
  const surface=stage.closest('.editor-workspace');
  const isControl=e=>e.target instanceof Element&&!!e.target.closest('textarea,input,select,button,summary,[contenteditable=true]');
  surface.addEventListener('dragstart',e=>{if(!isControl(e))e.preventDefault();});
  surface.addEventListener('selectstart',e=>{if(!isControl(e))e.preventDefault();});
  surface.addEventListener('mousedown',e=>{if(e.button===0&&!stage.contains(e.target)&&!e.target.closest('.editor-tools')&&!isControl(e))e.preventDefault();});

  let ready=false, blocked=false, original=false, tool='pen', ops=[], redo=[], draft=null, pointer=null;
  const limit=100, pointLimit=12000;
  const textRow=$('editorTextRow'), textInput=$('editorText'), format=textRow.querySelector('.text-format');
  let textDraft=null, savedOps=null, exportBusy=false, canSave=false;
  const textFlags={bold:false,italic:false,underline:false};
  const textFont=o=>`${o.italic?'italic ':''}${o.bold?'bold ':''}${o.font}px system-ui, sans-serif`;
  function textLayout(o){ctx.save();ctx.font=textFont(o);const lines=[];const max=Math.max(1,canvas.width-o.points[0].x-(o.padding||0));for(const line of o.text.split('\n')){let part='';for(const ch of line){if(part&&ctx.measureText(part+ch).width>max){lines.push(part);part=ch;}else part+=ch;}lines.push(part);}ctx.restore();return lines;}
  function textStyle(){if(!textDraft)return;const r=canvas.getBoundingClientRect();if(!r.width)return;const scale=canvas.width/r.width;const o=textDraft;o.font=Number($('textFont').value)*scale;o.padding=2*scale;o.color=$('textColor').value;Object.assign(o,textFlags);o.text=textInput.value;const x=o.points[0].x/scale,y=o.points[0].y/scale;
    textRow.style.left='0px';textRow.style.top='0px';textInput.style.left=x+'px';textInput.style.top=y+'px';textInput.style.width=Math.max(1,r.width-x-2)+'px';textInput.style.fontSize=Number($('textFont').value)+'px';textInput.style.fontWeight=o.bold?'bold':'normal';textInput.style.fontStyle=o.italic?'italic':'normal';textInput.style.textDecoration=o.underline?'underline':'none';textInput.style.color=o.color;
    const lines=textLayout(o);const height=Math.max(Number($('textFont').value)*1.25,Math.min(r.height-y-2,lines.length*Number($('textFont').value)*1.25+4));textInput.style.height=height+'px';textInput.style.whiteSpace='pre-wrap';textInput.style.overflowWrap='anywhere';textInput.style.overflowY='auto';
    format.style.left=Math.max(0,Math.min(x,r.width-format.offsetWidth))+'px';format.style.top=(y>=format.offsetHeight+6?y-format.offsetHeight-6:y+height+6)+'px';
  }
  function cancelText(){textDraft=null;textInput.value='';textRow.hidden=true;}
  function finishText(){if(!textDraft)return true;const o=textDraft;o.text=textInput.value.trimEnd();if(o.text.trim()&&ops.length>=limit)return false;if(o.text.trim()&&o.points[0].y+textLayout(o).length*o.font*1.25>canvas.height){$('editorStatus').textContent='글자가 이미지 밖으로 나갑니다. 글자 크기나 줄 수를 줄여 주세요.';textInput.focus();return false;}cancelText();if(o.text.trim())commit(o);else update();return true;}
  function beginText(p){if(!finishText())return;const r=canvas.getBoundingClientRect(), scale=canvas.width/r.width;const px=Math.min(p.x,Math.max(0,canvas.width-Math.min(90,r.width)*scale));const py=Math.min(p.y,Math.max(0,canvas.height-Number($('editorFont').value)*1.5*scale));textDraft={type:'text',points:[{x:px,y:py}],text:'',font:16*scale,color:$('editorColor').value,width:1};$('textFont').value=$('editorFont').value;$('textColor').value=$('editorColor').value;textInput.value='';textRow.hidden=false;textStyle();textInput.focus();update();}
  textInput.addEventListener('input',()=>{textStyle();exportControls();});
  for(const id of ['textFont','textColor'])$(id).addEventListener('input',textStyle);
  for(const flag of ['bold','italic','underline']){const b=$('text'+flag[0].toUpperCase()+flag.slice(1));b.onclick=()=>{textFlags[flag]=!textFlags[flag];b.setAttribute('aria-pressed',String(textFlags[flag]));textStyle();textInput.focus();};}
  $('textApply').onclick=()=>finishText();$('textCancel').onclick=()=>{cancelText();update();};
  textRow.addEventListener('keydown',e=>{if(e.isComposing||e.keyCode===229)return;if(e.key==='Escape'){e.preventDefault();e.stopPropagation();cancelText();update();}else if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)){e.preventDefault();finishText();}});
  if(typeof ResizeObserver!=='undefined')new ResizeObserver(()=>{if(textDraft&&canvas.getBoundingClientRect().width)textStyle();}).observe(stage);
  function dirty(){return !!draft||!!(textDraft&&textInput.value.trim())||(ops.length>0&&(!savedOps||ops.length!==savedOps.length||ops.some((o,i)=>o!==savedOps[i])));}
  function exportControls(){const ok=ready&&!blocked&&!original&&!draft&&!exportBusy&&(ops.length>0||!!(textDraft&&textInput.value.trim()));$('captureSaveEdited').disabled=!ok||!canSave||(!dirty()&&!textDraft);$('captureCopyEdited').disabled=!ok;}
  function makeBlob(){if(!ready||original||draft||!finishText()||!ops.length)throw Error('편집 내용을 먼저 입력해 주세요.');const img=$('preview');if(!img.complete||!img.naturalWidth||img.naturalWidth!==canvas.width||img.naturalHeight!==canvas.height)throw Error('원본 이미지 확인 실패');const output=document.createElement('canvas');output.width=canvas.width;output.height=canvas.height;const c=output.getContext('2d');if(!c)throw Error('이미지 합성 실패');render();c.drawImage(img,0,0);c.drawImage(canvas,0,0);return new Promise((resolve,reject)=>output.toBlob(b=>{output.width=output.height=1;if(b&&b.type==='image/png')resolve(b);else reject(Error('PNG 생성 실패'));},'image/png'));}

  function update(){
    panel.disabled=!ready||blocked;
    tools.forEach(b=>{b.setAttribute('aria-pressed',String(b.dataset.draw===tool)); b.disabled=original;});
    $('editorUndo').disabled=original||(!ops.length&&!textDraft)||!!draft;
    $('editorRedo').disabled=original||!redo.length||!!draft;
    $('editorReset').disabled=original||(!ops.length&&!textDraft)||!!draft;
    $('editorOriginal').setAttribute('aria-pressed',String(original));
    const originalLabel=original?'편집 보기':'원본 보기';
    $('editorOriginal').title=originalLabel;
    $('editorOriginal').setAttribute('aria-label',originalLabel);
    const settings=panel.querySelector('.editor-settings');
    if(panel.disabled) settings.open=false;
    settings.querySelector('summary').tabIndex=panel.disabled?-1:0;
    textRow.hidden=!textDraft||original;
    canvas.hidden=!ready||original;
    canvas.dataset.tool=tool;
    $('editorStatus').textContent=!ready?'캡처 후 편집할 수 있습니다.':original?'원본 표시 중':textDraft?'이미지 위에 입력 후 ✓ 또는 Ctrl+Enter로 완료하세요.':ops.length?(dirty()?'편집 중 · 미저장 편집본':'편집 이미지 저장 완료'):(tool==='text'?'이미지에서 입력할 위치를 클릭하세요.':'그리기 도구를 선택해 주세요.');exportControls();
  }
  function draw(o){
    if(o.type==='reset'){ctx.clearRect(0,0,canvas.width,canvas.height);return;}
    const a=o.points[0], b=o.points[o.points.length-1];
    ctx.save();ctx.strokeStyle=ctx.fillStyle=o.color;ctx.lineWidth=o.width;ctx.lineCap='round';ctx.lineJoin='round';
    if(o.type==='text'){ctx.font=textFont(o);ctx.textBaseline='top';textLayout(o).forEach((line,i)=>{const y=a.y+i*o.font*1.25;ctx.fillText(line,a.x,y);if(o.underline){ctx.fillRect(a.x,y+o.font,ctx.measureText(line).width,Math.max(1,o.font*.07));}});ctx.restore();return;}
    if(o.type==='eraser'){ctx.globalCompositeOperation='destination-out';ctx.lineWidth=o.width*4;}
    if(o.type==='highlight'){ctx.globalAlpha=.32;ctx.lineWidth=o.width*4;}
    ctx.beginPath();
    if(['pen','eraser','highlight'].includes(o.type)){
      ctx.moveTo(a.x,a.y);if(o.points.length===1)ctx.lineTo(a.x+.01,a.y);else for(const p of o.points.slice(1))ctx.lineTo(p.x,p.y);
    }else if(o.type==='rect'){ctx.rect(a.x,a.y,b.x-a.x,b.y-a.y);}
    else if(o.type==='ellipse'){ctx.ellipse((a.x+b.x)/2,(a.y+b.y)/2,Math.abs(b.x-a.x)/2,Math.abs(b.y-a.y)/2,0,0,Math.PI*2);}
    else {ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);if(o.type==='arrow'){const angle=Math.atan2(b.y-a.y,b.x-a.x), len=Math.max(12,o.width*4);for(const off of [-.55,.55]){ctx.moveTo(b.x,b.y);ctx.lineTo(b.x-len*Math.cos(angle+off),b.y-len*Math.sin(angle+off));}}}
    ctx.stroke();ctx.restore();
  }
  function render(){ctx.clearRect(0,0,canvas.width,canvas.height);for(const o of ops)draw(o);if(draft)draw(draft);}
  function commit(o){if(ops.length>=limit){$('editorStatus').textContent='편집 작업 100개 제한 · 실행 취소 또는 초기화해 주세요.';return;}ops.push(o);redo=[];render();update();}
  function point(e){const r=canvas.getBoundingClientRect();return {x:Math.max(0,Math.min(canvas.width,(e.clientX-r.left)*canvas.width/r.width)),y:Math.max(0,Math.min(canvas.height,(e.clientY-r.top)*canvas.height/r.height))};}
  function stop(){const id=pointer;draft=null;pointer=null;if(id!==null&&canvas.hasPointerCapture(id))canvas.releasePointerCapture(id);render();update();}
  canvas.addEventListener('pointerdown',e=>{
    if(!ready||blocked||original||pointer!==null||e.button!==0)return;
    if(ops.length>=limit){$('editorStatus').textContent='편집 작업 100개 제한 · 실행 취소 또는 초기화해 주세요.';return;}
    e.preventDefault();const p=point(e), scale=canvas.width/canvas.getBoundingClientRect().width;
    const o={type:tool,points:[p],color:$('editorColor').value,width:Number($('editorWidth').value)*scale,font:Number($('editorFont').value)*scale};
    if(tool==='text'){beginText(p);return;}
    if(tool==='select')return;
    pointer=e.pointerId;draft=o;canvas.setPointerCapture(pointer);render();update();
  });
  canvas.addEventListener('pointermove',e=>{if(e.pointerId!==pointer||!draft)return;const p=point(e);if(['pen','highlight','eraser'].includes(draft.type)){if(draft.points.length<pointLimit)draft.points.push(p);}else draft.points[1]=p;render();});
  canvas.addEventListener('pointerup',e=>{if(e.pointerId!==pointer||!draft)return;const o=draft,p=point(e);if(['pen','highlight','eraser'].includes(o.type)){if(o.points.length<pointLimit)o.points.push(p);}else o.points[1]=p;stop();commit(o);});
  canvas.addEventListener('pointercancel',e=>{if(e.pointerId===pointer)stop();});canvas.addEventListener('lostpointercapture',e=>{if(e.pointerId===pointer)stop();});
  tools.forEach(b=>b.onclick=()=>{if(blocked||!ready||original)return;if(!finishText())return;stop();tool=b.dataset.draw;update();});
  $('editorUndo').onclick=()=>{if(finishText()&&ops.length&&!draft){redo.push(ops.pop());render();update();}};
  $('editorRedo').onclick=()=>{if(finishText()&&redo.length&&!draft){ops.push(redo.pop());render();update();}};
  $('editorReset').onclick=async()=>{if(!ready||blocked||original)return;if(!finishText())return;const previous=ops;if(!await qaAsk('편집 내용만 초기화할까요? 원본은 유지됩니다.'))return;if(!ready||blocked||ops!==previous)return;stop();ops=[];redo=[];render();update();};
  $('editorOriginal').onclick=()=>{if(!ready||blocked)return;if(!finishText())return;stop();original=!original;update();};
  $('editorSize').onchange=()=>{if(!finishText())return;stop();stage.dataset.size=$('editorSize').value;};
  function clear(){cancelText();stop();ready=false;original=false;ops=[];redo=[];savedOps=null;canvas.width=canvas.height=1;stage.hidden=true;update();}
  function load(w,h){clear();canvas.width=w;canvas.height=h;ready=true;stage.hidden=false;update();}
  function setBlocked(v){if(v&&!blocked&&draft)stop();blocked=v;update();}
  const settings=panel.querySelector('.editor-settings');
  document.addEventListener('pointerdown',e=>{if(settings.open&&!settings.contains(e.target))settings.open=false;});
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&settings.open){settings.open=false;settings.querySelector('summary').focus();}});
  settings.querySelector('summary').addEventListener('click',e=>{if(panel.disabled)e.preventDefault();});
  clear();return {load,clear,setBlocked,dirty,finishText,makeBlob,markSaved:()=>{savedOps=ops.slice();update();},setExportState:(allowed,busy)=>{canSave=allowed;exportBusy=busy;exportControls();}};
})();
