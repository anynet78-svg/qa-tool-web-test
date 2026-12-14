'use strict';
// Local-only annotation layer. The original PNG is never modified.
window.captureEditor = (() => {
  const $ = id => document.getElementById(id), canvas = $('captureCanvas'), ctx = canvas.getContext('2d');
  const panel = $('captureEditor'), stage = $('captureStage');
  const tools = [...panel.querySelectorAll('[data-draw]')];
  let ready=false, blocked=false, original=false, tool='pen', ops=[], redo=[], draft=null, pointer=null;
  const limit=100, pointLimit=12000;
  function update(){
    panel.disabled=!ready||blocked;
    tools.forEach(b=>{b.setAttribute('aria-pressed',String(b.dataset.draw===tool)); b.disabled=original;});
    $('editorUndo').disabled=original||!ops.length||!!draft;
    $('editorRedo').disabled=original||!redo.length||!!draft;
    $('editorReset').disabled=original||!ops.length||!!draft;
    $('editorOriginal').setAttribute('aria-pressed',String(original));
    const originalLabel=original?'편집 보기':'원본 보기';
    $('editorOriginal').title=originalLabel;
    $('editorOriginal').setAttribute('aria-label',originalLabel);
    const settings=panel.querySelector('.editor-settings');
    if(panel.disabled) settings.open=false;
    settings.querySelector('summary').tabIndex=panel.disabled?-1:0;
    $('editorTextRow').hidden=tool!=='text';
    canvas.hidden=!ready||original;
    canvas.dataset.tool=tool;
    $('editorStatus').textContent=!ready?'캡처 후 편집할 수 있습니다.':original?'원본 표시 중':ops.length?'편집 중 · 편집본 저장은 다음 단계에서 지원합니다.':'그리기 도구를 선택해 주세요.';
  }
  function draw(o){
    if(o.type==='reset'){ctx.clearRect(0,0,canvas.width,canvas.height);return;}
    const a=o.points[0], b=o.points[o.points.length-1];
    ctx.save();ctx.strokeStyle=ctx.fillStyle=o.color;ctx.lineWidth=o.width;ctx.lineCap='round';ctx.lineJoin='round';
    if(o.type==='text'){ctx.font=`${o.font}px system-ui, sans-serif`;ctx.textBaseline='top';o.text.split('\n').forEach((line,i)=>ctx.fillText(line,a.x,a.y+i*o.font*1.25));ctx.restore();return;}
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
    if(tool==='text'){o.text=$('editorText').value.trim();if(!o.text){$('editorText').focus();return;}commit(o);return;}
    if(tool==='select')return;
    pointer=e.pointerId;draft=o;canvas.setPointerCapture(pointer);render();update();
  });
  canvas.addEventListener('pointermove',e=>{if(e.pointerId!==pointer||!draft)return;const p=point(e);if(['pen','highlight','eraser'].includes(draft.type)){if(draft.points.length<pointLimit)draft.points.push(p);}else draft.points[1]=p;render();});
  canvas.addEventListener('pointerup',e=>{if(e.pointerId!==pointer||!draft)return;const o=draft,p=point(e);if(['pen','highlight','eraser'].includes(o.type)){if(o.points.length<pointLimit)o.points.push(p);}else o.points[1]=p;stop();commit(o);});
  canvas.addEventListener('pointercancel',e=>{if(e.pointerId===pointer)stop();});canvas.addEventListener('lostpointercapture',e=>{if(e.pointerId===pointer)stop();});
  tools.forEach(b=>b.onclick=()=>{if(blocked||!ready||original)return;stop();tool=b.dataset.draw;update();if(tool==='text')$('editorText').focus();});
  $('editorUndo').onclick=()=>{if(ops.length&&!draft){redo.push(ops.pop());render();update();}};
  $('editorRedo').onclick=()=>{if(redo.length&&!draft){ops.push(redo.pop());render();update();}};
  $('editorReset').onclick=async()=>{if(!ready||blocked||original)return;const previous=ops;if(!await qaAsk('편집 내용만 초기화할까요? 원본은 유지됩니다.'))return;if(!ready||blocked||ops!==previous)return;stop();ops=[];redo=[];render();update();};
  $('editorOriginal').onclick=()=>{if(!ready||blocked)return;stop();original=!original;update();};
  $('editorSize').onchange=()=>{stop();stage.dataset.size=$('editorSize').value;};
  function clear(){stop();ready=false;original=false;ops=[];redo=[];canvas.width=canvas.height=1;stage.hidden=true;update();}
  function load(w,h){clear();canvas.width=w;canvas.height=h;ready=true;stage.hidden=false;update();}
  function setBlocked(v){if(v&&!blocked&&draft)stop();blocked=v;update();}
  const settings=panel.querySelector('.editor-settings');
  document.addEventListener('pointerdown',e=>{if(settings.open&&!settings.contains(e.target))settings.open=false;});
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&settings.open){settings.open=false;settings.querySelector('summary').focus();}});
  settings.querySelector('summary').addEventListener('click',e=>{if(panel.disabled)e.preventDefault();});
  clear();return {load,clear,setBlocked,dirty:()=>ops.length>0||!!draft};
})();
