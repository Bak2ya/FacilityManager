/* Workbench integration. All new public mutations go through a validated draft. */
(function(){
'use strict';
const X=Facilities,P=FacilityPpkg,V=FacilityPpkgViewer,F=FacilityFaciCore,A=FacilityFaci,esc=FacilityPpkgRender.esc;
const by=id=>document.getElementById(id),val=id=>by(id).value.trim(),num=id=>val(id)===''?null:Number(val(id));
const button=(id,label,primary=false)=>`<button type="button" class="btn ${primary?'primary':''}" id="${esc(id)}">${esc(label)}</button>`;
const select=(id,label,list,current)=>`<label class="opField">${esc(label)}<select id="${esc(id)}">${list.map(v=>{const [key,name]=Array.isArray(v)?v:[v,v];return `<option value="${esc(key)}" ${key===current?'selected':''}>${esc(name)}</option>`}).join('')}</select></label>`;
const check=(id,label,checked)=>`<label class="opCheck"><input type="checkbox" id="${esc(id)}" ${checked?'checked':''}>${esc(label)}</label>`;
const grid=s=>`<div class="opGrid">${s}</div>`,note=s=>`<p class="smallText muted">${esc(s)}</p>`;
const base=X.initial(),db=()=>state.pub?.operations||base,draw=()=>V.active&&V.model?.drawings.get(state.floorId);
const admin=()=>A.active&&state.role==='admin',can=()=>admin()&&draw()?.operational;
function guard(){X.assert(admin()&&!state.roomEditDraft&&!A.busy,'먼저 관리자 수정 모드에서 현재 편집과 저장을 마쳐 주세요.')}
function commit(title,fn){
 guard();const next=F.clone(db()),result=fn(next);X.validate(next,V.model);
 state.pub.operations=next;state.undo=[];state.redo=[];logChange('시설 운영',title);setDirty();return result;
}
function fail(e){const el=by('opError');if(el)el.textContent=e.message;else toast(e.message)}
function bind(id,fn){const el=by(id);if(!el)return;el.onclick=async e=>{try{el.disabled=true;await fn(e)}catch(err){fail(err)}finally{el.disabled=false}}}
function dialog(title,body,foot=''){
 const origin=document.activeElement;
 openModal(title,body+'<div id="opError" role="alert"></div>',foot+button('opClose','닫기'));
 const box=$('#modalHost .modal');box.classList.add('opDialog');box.setAttribute('role','dialog');box.setAttribute('aria-modal','true');box.setAttribute('aria-label',title);
 const leave=()=>{closeModal();origin?.focus()};bind('opClose',leave);box.querySelector('.modalClose').onclick=leave;
 box.addEventListener('keydown',e=>{
  if(e.key==='Escape'){e.stopPropagation();leave()}
  if(e.key==='Tab'){
   const list=[...box.querySelectorAll('input,button,textarea,select,summary,a')].filter(b=>!b.disabled&&b.getClientRects().length);
   if(e.shiftKey&&document.activeElement===list[0]){e.preventDefault();list.at(-1)?.focus()}
   if(!e.shiftKey&&document.activeElement===list.at(-1)){e.preventDefault();list[0]?.focus()}
  }
 });
 box.querySelector('.modalClose').focus();
}
const svg=by('floorSvg'),modes=[['flat','2D'],['one','입체'],['stack','적층'],['explode','분리'],['overlay','겹침']];
const home=()=>({yaw:-24,pitch:43,zoom:1,x:0,y:0,perspective:false,walls:'real',gap:6000});
let onPlane=null,camera=home(),mode='flat',focusId='',pick=null,drag=null,pair='',documentRef=null;
const hidden=new Map(),layer=a=>db().layers.find(l=>l.id===a.layer);
const visible=a=>hidden.get(a.layer)??layer(a)?.visible;
function marker(a,[x,y],chosen=false,print=false){
 const l=layer(a);return `<g class="opMarker" transform="translate(${x} ${y}) rotate(${-a.position.angle})" ${print||!l.selectable?'pointer-events="none"':`data-asset="${esc(a.id)}" role="button" tabindex="0" aria-label="${esc(a.name)}"`}><title>${esc(a.name)} · ${esc(a.status)}</title><circle r="${chosen?11:9}" fill="${l.color}" stroke="${chosen?'var(--accent)':'white'}" stroke-width="${chosen?3:1}"/><path d="M-3 -8 L0 -13 L3 -8" fill="${l.color}"/><text text-anchor="middle" y="3.6" font-size="10" font-weight="700" fill="white">${X.catalog[a.type]}</text></g>`;
}
const sceneBar=document.createElement('div');sceneBar.id='sceneBar';$('.mapArea').append(sceneBar);
const others=()=>currentBuilding().drawings.filter(d=>d.id!==state.floorId&&(d.operational||!A.active&&d.version?.current));
function printable(f){
 const d=V.model?.drawings.get(f.id);
 if(!d?.operational)return '';
 return db().assets.filter(a=>X.active(a)&&X.belongs(a,d)&&visible(a)).map(a=>{const q=P.transform(f.matrix,a.position);return marker(a,[q.x,q.y],false,true)}).join('');
}
function controls(){
 window.FacilityAdmin?.status();const d=draw();by('opModes').hidden=!d;by('opLinks').hidden=!A.active;by('opSettings').hidden=!A.active;by('opStore').disabled=by('opAdmin').disabled=!admin();by('opAlign').disabled=by('opAdd').disabled=!can();
 for(const el of document.querySelectorAll('[data-viewmode]'))el.setAttribute('aria-pressed',el.dataset.viewmode===mode);
 sceneBar.hidden=!d||mode==='flat'&&!pick;if(sceneBar.hidden)return;
 if(pick){if(pick.bar===sceneBar.firstChild&&pick.bar)return;sceneBar.innerHTML=`<span>${esc(pick.hint)}</span>${button('opStop','취소')}`;pick.bar=sceneBar.firstChild;bind('opStop',()=>cancelPick());return}
 const drawings=[d,...(mode==='one'?[]:others())],l=X.layout(db(),d);
 const key=JSON.stringify([mode,d.id,pair,drawings.map(x=>x.id),l,camera.perspective]);
 if(sceneBar.dataset.key===key&&by('opFit'))return;
 sceneBar.dataset.key=key;
 const origin=drawings.some(x=>X.layout(db(),x).z==null)&&mode!=='one'&&mode!=='overlay'?'표시용 적층 순서 · 기준고 미지정':`기준고 ${l.z??'—'} mm · ${l.zSource}`;
 sceneBar.innerHTML=`<div class="opRow">${button('opFlat','2D') }${button('opFit','맞춤')}${button('opProjection',camera.perspective?'원근':'직교')}${select('opWalls','벽체',[['real','높이 적용'],['low','낮게'],['transparent','투명']],camera.walls)}${mode==='explode'?'<label>간격 <input aria-label="층간 추가 간격" id="opGap" type="range" min="0" max="25000" step="500" value="'+camera.gap+'"></label>':''}${mode==='overlay'?select('opPair','비교',others().map(o=>[o.id,X.layout(db(),o).label||o.source.name]),pair):''}</div><div class="opHint">${esc([l.label,origin].filter(Boolean).join(" · "))} · 층고 ${l.height} mm (${l.heightSource}) · 끌어 회전 / Shift 이동 · 높이 누락 시 기본값</div>${mode==='overlay'?'<output id="opCompare" aria-live="polite">두 도면에서 같은 위치를 비교하려면 지점을 선택하세요.</output>':''}`;
 bind('opFlat',()=>setMode('flat'));bind('opFit',()=>{camera=home();sceneBar.dataset.key='';renderMap()});bind('opProjection',()=>{camera.perspective=!camera.perspective;renderMap()});
 by('opWalls').onchange=e=>{camera.walls=e.target.value;renderMap()};
 if(by('opGap'))by('opGap').oninput=e=>{camera.gap=+e.target.value;renderMap()};
 if(by('opPair'))by('opPair').onchange=e=>{pair=e.target.value;renderMap()};
}
function setMode(next){pick=null;mode=next;sceneBar.dataset.key='';renderMap()}
function cancelPick(){pick=null;renderMap()}
function choose(hint,fn,overlay=''){
 guard();X.assert(can(),'운영 도면에서 선택하세요.');closeModal();mode='flat';pick={hint,fn,overlay,doc:A.documentId,drawing:state.floorId};renderMap();
}
function reset(){pick=drag=null;focusId=pair='';hidden.clear();camera=home();mode='flat';sceneBar.hidden=true;sceneBar.dataset.key=''}
function paint(){
 if(documentRef!==state.pub){reset();documentRef=state.pub}
 const d=draw();if(!d){controls();return}
 if(pick&&(pick.doc!==A.documentId||!can()||state.floorId!==pick.drawing))pick=null;
 controls();svg.setAttribute('tabindex','0');
 if(mode==='flat'){
  const f=currentFloor();
  const placed=db().assets.filter(a=>d.operational&&visible(a)&&X.active(a)&&X.belongs(a,d));
  const marks=placed.map(a=>{const q=P.transform(f.matrix,a.position);return marker(a,[q.x,q.y],focusId===a.id)}).join('');
  svg.querySelector('#viewport')?.insertAdjacentHTML('beforeend',marks+(pick?.overlay||''));return;
 }
 let drawings=[d];
 if(mode==='overlay')drawings.push(others().find(o=>o.id===pair)||others()[0]);
 else if(mode!=='one')drawings.push(...others());
 drawings=drawings.filter(Boolean).sort((a,b)=>currentBuilding().drawings.indexOf(a)-currentBuilding().drawings.indexOf(b));
 onPlane=null;svg.innerHTML=FacilityScene({onPlane:fn=>onPlane=fn,db:db(),model:V.model,drawing:d,drawings,camera,mode,visible,selected:state.selectedRoomIds,selectedAsset:focusId});
}
function interact(el,e){
 const id=el.closest('[data-asset]')?.dataset.asset;
 if(id){focusId=id;renderMap();assetDetail(id);return}
 const room=el.closest('[data-scene-room]');
 if(room){const floor=room.closest('[data-scene-floor]').dataset.sceneFloor;if(floor!==state.floorId)changeFloor(floor);selectRoom(room.dataset.sceneRoom,e)}
}
svg.addEventListener('pointerdown',e=>{
 if(mode==='flat'&&!pick&&!e.target.closest('[data-asset]'))return;
 e.stopImmediatePropagation();e.preventDefault();svg.focus();svg.setPointerCapture(e.pointerId);
 drag={x:e.clientX,y:e.clientY,el:e.target,c:{...camera},move:e.shiftKey||e.button!==0,id:e.pointerId};
},true);
svg.addEventListener('pointermove',e=>{
 if(!drag||drag.id!==e.pointerId)return;e.stopImmediatePropagation();
 const x=e.clientX-drag.x,y=e.clientY-drag.y;
 if(mode==='flat'||Math.hypot(x,y)<4)return;
 if(drag.move){const k=1/svg.getScreenCTM().a;camera.x=drag.c.x+x*k;camera.y=drag.c.y+y*k}
 else{camera.yaw=drag.c.yaw+x*.35;camera.pitch=Math.min(90,Math.max(5,drag.c.pitch+y*.3))}
 renderMap();
},true);
svg.addEventListener('pointerup',e=>{
 if(!drag||drag.id!==e.pointerId)return;e.stopImmediatePropagation();const start=drag;drag=null;
 if(Math.hypot(e.clientX-start.x,e.clientY-start.y)>5)return;
 try{
  if(pick){
   guard();const pt=new DOMPoint(e.clientX,e.clientY).matrixTransform(by('viewport').getScreenCTM().inverse()),pos=X.inv(currentFloor().matrix,pt);
   pick.fn(pos,pt);return;
  }
  if(mode==='overlay'&&onPlane&&!start.el.closest('[data-asset]')){
   const point=onPlane(new DOMPoint(e.clientX,e.clientY).matrixTransform(svg.getScreenCTM().inverse()));
   const pairDraw=others().find(o=>o.id===pair)||others()[0];
   const values=[draw(),pairDraw].filter(Boolean).map(d=>{
    const p=X.inv(X.frame(V.model,d,db()),point);
    const rooms=d.source.objects.filter(o=>o.type==='space'&&!d.hiddenObjectIds.has(o.id)&&X.inside(p,o.polygon));
    const names=rooms.map(o=>state.pub?.spaces?.find(r=>o.spaceUuid&&r.spaceUuid===o.spaceUuid)?.name||o.name||'이름 없는 공간');
    return (X.layout(db(),d).label||d.source.name)+' · '+(names.join(', ')||'공간 없음');
   });
   by('opCompare').textContent=values.join(' / ')+' · '+Math.round(point.x)+', '+Math.round(point.y)+' mm';
   if(start.el.closest('[data-scene-floor]')?.dataset.sceneFloor!==state.floorId)return;
  }
  interact(start.el,e);
 }catch(err){toast(err.message)}
},true);
svg.addEventListener('pointercancel',()=>drag=null,true);
svg.addEventListener('wheel',e=>{if(mode==='flat')return;e.preventDefault();e.stopImmediatePropagation();camera.zoom=Math.max(.15,Math.min(15,camera.zoom*(e.deltaY>0?.88:1.13)));renderMap()},{capture:true,passive:false});
svg.addEventListener('keydown',e=>{
 if(pick&&e.key==='Escape')cancelPick();
 if(e.target!==svg&&['Enter',' '].includes(e.key)){e.preventDefault();interact(e.target,e);return}
 if(mode==='flat')return;
 const delta={ArrowRight:[1,0],ArrowLeft:[-1,0],ArrowUp:[0,1],ArrowDown:[0,-1]}[e.key];
 if(delta){e.preventDefault();camera.yaw+=delta[0]*10;camera.pitch=Math.min(90,Math.max(5,camera.pitch+delta[1]*5));renderMap()}
});
function align(proposal){
 const d=draw(),l=X.layout(db(),d),a=proposal||db().layouts[X.planeKey(d)]||{};
 dialog('층 배치 · 기준점',note('같은 기준점을 각 도면에서 지정하면 건물 원점에 맞춰집니다. 도면 원본은 그대로 유지됩니다. 입력 단위는 mm입니다.')+
 grid(field('X 이동','opX',a.x??0,'number')+field('Y 이동','opY',a.y??0,'number')+field('회전 (°)','opRot',a.rotation??0,'number')+field('층 이름 (관리용)','opLevel',a.label||'')+field('기준고 · '+l.zSource,'opZ',a.z??'','number')+field('층고 · '+l.heightSource,'opHeight',a.height??'','number'))+note('비워 두면 PPKG 값 또는 표시 기본값을 사용합니다. 미지정 층의 배열 순서는 실제 순서로 저장되지 않습니다.'),button('opAnchor','도면에서 지정')+button('opApply','적용',true));
 const read=()=>({x:num('opX'),y:num('opY'),rotation:num('opRot'),z:num('opZ'),height:num('opHeight'),label:val('opLevel')});
 bind('opAnchor',()=>{const a=read();choose('건물 원점으로 사용할 지점을 선택하세요.',p=>{
  const r=a.rotation*Math.PI/180;pick=null;renderMap();align({...a,x:-p.x*Math.cos(r)+p.y*Math.sin(r),y:-p.x*Math.sin(r)-p.y*Math.cos(r)});
 })});
 bind('opApply',()=>{X.assert(can()&&d===draw(),'운영 도면을 선택하세요.');commit('층 기준 변경',n=>n.layouts[X.planeKey(d)]=read());closeModal();populateFloors();renderMap()});
}
function layers(id=db().layers[0].id){
 const l=db().layers.find(l=>l.id===id);
 const list=db().layers.map(o=>`<div class="opItem">${check('show-'+o.id,o.name,visible({layer:o.id}))}<button class="btn" data-layer="${esc(o.id)}" style="border-left:5px solid ${o.color}">${o.editable?'설정':'잠김'}</button></div>`).join('');
 dialog('시설 레이어',list+(admin()?grid(field('이름','opLayerName',l?.name||'')+field('심벌 색상','opColor',l?.color||'#4779aa','color')+check('opSelect','선택 허용',l?.selectable??true)+check('opEdit','편집 허용',l?.editable??true)+check('opShow','기본 표시',l?.visible??true)):note('표시는 현재 화면에만 적용됩니다.')),admin()?button('opNew','추가')+button('opLayerSave',l?'설정 저장':'새 레이어 저장',true):'');
 for(const o of db().layers)by('show-'+o.id).onchange=e=>{hidden.set(o.id,e.target.checked);renderMap()};
 for(const el of $$('#modalHost [data-layer]')){el.disabled=!admin();el.onclick=()=>layers(el.dataset.layer)}
 bind('opNew',()=>layers(null));bind('opLayerSave',()=>{
  const item={id:l?.id||crypto.randomUUID(),name:val('opLayerName'),color:val('opColor'),selectable:by('opSelect').checked,editable:by('opEdit').checked,visible:by('opShow').checked};
  commit('시설 레이어 설정',n=>l?Object.assign(n.layers.find(x=>x.id===l.id),item):n.layers.push(item));hidden.delete(item.id);renderMap();layers(item.id)
 });
}
const roomName=id=>state.pub.spaces.find(r=>r.spaceUuid===id)?.name||V.model.spaces.get(id)?.object.name||'미연결';
const dates=()=>grid(field('발생일','opOccurred',X.day(),'date')+field('적용일','opEffective',X.day(),'date'))+field('일반 업무 기록 · 보안정보 제외','opNote');
const meta=()=>({occurred:val('opOccurred'),effective:val('opEffective'),note:val('opNote')});
function assetForm(old,action='설치'){
 guard();
 const fresh=['설치','교체'].includes(action),placing=fresh||action==='이동';
 if(placing)X.assert(can(),'먼저 배치할 운영 도면을 선택하세요.');
 const a=old||{},t=fresh?'사용':a.status;
 dialog('시설 자산 · '+action,grid(field('자산명','opName',a.name||'')+select('opType','유형',Object.keys(X.catalog),a.type)+select('opLayer','레이어',db().layers.filter(l=>l.editable).map(l=>[l.id,l.name]),a.layer)+select('opStatus','상태',['사용','점검 필요','수리 중','보관'],t)+field('관리번호','opNumber',fresh?'':a.number)+field('기존 QR ID','opQr',fresh?'':a.qr)+field('관리 부서','opDept',a.department)+field('담당자','opOwner',a.owner)+field('회전 (°)','opAngle',a.position?.angle??0,'number')+field('설치 높이 mm · 선택','opAltitude',a.position?.height??'','number'))+field('사진 · 문서 위치 (경로 또는 URL)','opFile',fresh?'':a.file)+dates()+note(placing?'다음 단계에서 운영 도면의 공간 내부를 선택하세요. 이동은 ID를 유지하고 설치와 교체는 새 ID를 사용합니다.':'위치와 자산 ID를 유지합니다.'),button('opSubmit',placing?'도면에서 위치 선택':action+' 적용',true));
 by('opAngle').disabled=by('opAltitude').disabled=!placing;
 bind('opSubmit',()=>{
  const m=meta(),input={name:val('opName'),type:val('opType'),layer:val('opLayer'),status:val('opStatus'),number:val('opNumber'),qr:val('opQr'),department:val('opDept'),owner:val('opOwner'),file:val('opFile')};
  const angle=num('opAngle'),height=num('opAltitude');
  X.assert(input.name&&input.layer&&angle!=null&&(height==null||height>=0),'자산명, 레이어와 배치 값을 확인하세요.');
  X.assert(X.day()>=m.effective&&X.day()>=m.occurred&&m.effective&&m.occurred,'오늘까지의 발생일과 적용일을 입력하세요.');
  X.assert(!db().assets.some(b=>(fresh||b.id!==a.id)&&(input.qr&&b.qr===input.qr||input.number&&b.number===input.number)),'관리번호 또는 QR이 중복됩니다.');
  if(['폐기','교체'].includes(action)&&!confirm(a.name+'의 기존 사용을 종료하고 이력을 보존할까요?'))return;
  const apply=()=>{
   const id=commit(action,n=>X.asset(n,V.model,action==='설치'?null:a.id,action,input,m));
   pick=null;focusId=id;closeModal();renderAll();assetDetail(id);
  };
  if(!placing)return apply();
  choose(input.name+' · 공간 내부를 선택하세요.',p=>{
   const d=draw(),local=X.inv(P.alignment(V.model,d),p);
   const rooms=d.source.objects.filter(o=>o.type==='space'&&!o.invalid&&o.spaceUuid&&X.inside(local,o.polygon));
   X.assert(rooms.length===1,'공간 한 곳의 내부를 지정하세요.');
   input.position={...p,height,angle,reference:d.id,buildingId:d.buildingId,plane:X.planeKey(d),spaceUuid:rooms[0].spaceUuid};apply();
  });
 });
}
function assetDetail(id){
 const a=db().assets.find(a=>a.id===id);if(!a)return;
 const d=[...V.model.drawings.values()].find(v=>v.operational&&X.belongs(a,v));
 const events=db().events.filter(e=>e.target===id);
 const values=[a.type,a.number,a.qr,roomName(a.position.spaceUuid),a.department,a.owner,a.status,a.file].filter(Boolean);
 dialog(a.name,note(values.join(' · '))+note('자산 ID '+a.id)+note(d?X.collision(d,a.position,V.model)||'운영 위치 연결':'이전 위치 보존 · 재배치 검토')+
 (a.qr?note('QR 공개 항목 미리보기 · '+Object.values(X.qrView(a)).join(' · ')):'')+
 (d&&X.active(a)?button('opLocate','위치 보기'):'')+
 (a.successor||a.predecessor?button('opRelated','교체 관계 보기'):'')+
 '<h3>자산 이력</h3>'+events.slice().reverse().map(e=>`<details><summary>${esc(e.effective+' · '+e.action+' '+e.note)}</summary>${note('발생 '+e.occurred+' · 기록 '+fmtDateTime(e.recordedAt))}${note([e.patch.status,e.patch.department,e.patch.position&&roomName(e.patch.position.spaceUuid),e.patch.file].filter(Boolean).join(' · '))}</details>`).join(''),
 admin()&&X.active(a)&&layer(a).editable?['정보 수정','이동','복제','점검','수리','교체','폐기'].map((s,i)=>button('opAct'+i,s)).join(''):'');
 bind('opLocate',()=>{closeModal();state.buildingId=d.buildingId;changeFloor(d.id);populateSelectors();hidden.set(a.layer,true);focusId=id;renderMap()});
 bind('opRelated',()=>assetDetail(a.successor||a.predecessor));
 ['정보 수정','이동','설치','점검','수리','교체','폐기'].forEach((s,i)=>bind('opAct'+i,()=>assetForm(a,s)));
}
function listAssets(){
 dialog('시설 자산 · '+db().assets.length,field('자산명 · 관리번호 · QR · 유형 · 상태 · 공간 · 부서','opSearch')+'<div id="opResults"></div>',admin()?button('opChecks','QR 점검 가져오기')+button('opInstall','자산 등록',true):'');
 const search=()=>{
  const rows=db().assets.filter(a=>[a.name,a.type,a.number,a.qr,a.status,a.department,a.owner,roomName(a.position.spaceUuid)].join(' ').toLowerCase().includes(val('opSearch').toLowerCase()));
  by('opResults').innerHTML=rows.map(a=>`<button class="btn opItem" data-opid="${esc(a.id)}">${esc(a.name)}<small>${esc([roomName(a.position.spaceUuid),a.type,a.status].join(' · '))}</small></button>`).join('')||note('조건에 맞는 등록 자산이 없습니다.');
  for(const b of $$('#opResults button'))b.onclick=()=>assetDetail(b.dataset.opid);
 };
 search();by('opSearch').oninput=search;bind('opInstall',()=>assetForm());
 bind('opChecks',()=>{
  dialog('QR 점검 · 로컬 가져오기',note('연결된 소화기만 반영합니다. JSON 배열에 eventId, qr, date, status를 입력하세요. 상태는 사용, 점검 필요, 수리 중을 지원합니다.')+textareaField('점검 기록','opJson'),button('opImport','검증 후 반영',true));
  bind('opImport',()=>{const rows=JSON.parse(val('opJson'));commit('QR 점검',n=>X.importChecks(n,V.model,rows));renderMap();listAssets()});
 });
}
function allocations(){
 const r=selectedRoom(),rooms=state.pub.spaces.filter(o=>V.model.spaces.get(o.spaceUuid)?.drawing.operational);
 dialog('공간 활용 · 시점 조회',field('기준일 · 비우면 현재 업무정보','opWhen','','date')+'<div id="opSummary"></div>'+
 (r?'<h3>'+esc(r.name||r._ppkg.object.name)+'</h3>'+db().events.filter(e=>e.target===r.spaceUuid).reverse().map(e=>note([e.effective,e.action,e.patch.department,e.patch.teachingDepartment,e.note].filter(Boolean).join(' · '))).join(''):'')+
 (r&&can()?grid(field('관리부서','opDept',r.department)+field('사용부서','opTeaching',r.teachingDepartment)+select('opUse','사용 상태',['사용','사용 종료'],r.inUse===false?'사용 종료':'사용'))+dates():note('배정 변경은 운영 도면에서 공간을 선택하고 수정 모드로 전환하세요.')),r&&can()?button('opAssign','배정 기록',true):'');
 function refresh(){
  const date=val('opWhen'),history=date?X.at(db(),date):null,groups=new Map();
  const rows=history?[...history.allocation.values()]:rooms;
  for(const room of rows){
   const k=room.teachingDepartment||room.department||'부서 미입력',g=groups.get(k)||{count:0,used:0,area:0,missing:0};
   g.count++;g.used+=Number(room.inUse===true);if(room.areaM2==null)g.missing++;else g.area+=room.areaM2;groups.set(k,g);
  }
  const floors=date?FacilityFaciDrawings.buildingAt(state.container,V.model,state.buildingId,date):[];
  by('opSummary').innerHTML=note('전체 기관 · 사용부서 우선 집계 · 등록 면적')+[...groups].map(([k,g])=>note(`${k} · ${g.count}실 / 사용 ${g.used}실 · ${g.area.toFixed(2)} ㎡ (미입력 ${g.missing}실)`)).join('')+
   (date?note('이력이 있는 항목만 표시합니다. 미기록 시점은 알 수 없습니다.')+note('선택 건물 운영 도면 · '+(floors.map(f=>f.drawing?.source.name||'미기록').join(', ')||'승인 이력 없음'))+
   rows.map(o=>note([o.no,o.name,o.department,o.teachingDepartment,o.inUse==null?'미확인':o.inUse?'사용':'종료'].join(' · '))).join('')+
   history.assets.map(a=>note([a.name,a.status,V.model.drawings.get(a.position.reference)?.source.name,a.position.spaceUuid,Math.round(a.position.x)+', '+Math.round(a.position.y)+' mm'].join(' · '))).join(''):'');
 }
 by('opWhen').onchange=refresh;refresh();
 bind('opAssign',()=>{
  X.assert(can()&&selectedRoom()===r,'공간을 다시 선택하세요.');
  const patch=commit('공간 배정',n=>X.allocate(n,r,{department:val('opDept'),teachingDepartment:val('opTeaching'),inUse:val('opUse')==='사용'},meta()));
  Object.assign(r,patch);closeModal();renderAll();
 });
}
function routeSvg(g,f){
 const pts=g.points.map(p=>P.transform(f.matrix,p));
 if(!pts.length)return '';
 const arrows=pts.slice(1).map((b,i)=>{const a=pts[i],t=Math.atan2(b.y-a.y,b.x-a.x)*180/Math.PI;return `<path d="M-11 -5 L0 0 -11 5" transform="translate(${b.x} ${b.y}) rotate(${t})"/>`}).join('');
 return `<g pointer-events="none" stroke="#059669" stroke-width="3.5" fill="none"><polyline points="${pts.map(p=>p.x+','+p.y).join(' ')}"/>${arrows}<circle cx="${pts[0].x}" cy="${pts[0].y}" r="7" fill="#dc2626" stroke="white"/><text x="${pts[0].x}" y="${pts[0].y-12}" text-anchor="middle" font-size="12" fill="#dc2626" stroke="white" stroke-width="3" paint-order="stroke">현재 위치</text></g>`;
}
function guidePreview(g){
 const f=V.getView(g.reference),d=V.model.drawings.get(g.reference);
 const assets=db().assets.filter(a=>g.assets.includes(a.id)&&X.active(a)&&X.belongs(a,d));
 const dirty=!d.operational||g.assets.length!==assets.length||assets.some(a=>!g.positions||!FacilityPpkgVersions.same(g.positions[a.id],a.position));
 const body=`<section class="opPrint"><h2>${esc(g.name)} · 피난안내도</h2><p>${esc([d.source.name,g.zone].filter(Boolean).join(' · '))}</p><svg viewBox="0 0 1000 700" xmlns="http://www.w3.org/2000/svg">${FacilityPpkgRender.markup(P.view(V.model,d))}${assets.map(a=>{const q=P.transform(f.matrix,a.position);return marker(a,[q.x,q.y],false,true)}).join('')}${routeSvg(g,f)}</svg><p>${esc(g.text)}</p><p>${esc([...new Set(assets.map(a=>X.catalog[a.type]+' '+a.type))].join('　'))}</p></section>`;
 dialog('게시 전 미리보기',body+note(dirty?'도면 또는 자산이 변경됐습니다. 운영 위치에서 다시 작성하세요.':'경로와 심벌을 현장과 대조한 후 게시하세요.'),(!dirty?button('opPrint','인쇄 · PDF',true):'')+(can()&&d===draw()?button('opEditGuide','수정'):''));
 bind('opPrint',()=>{by('dynamicPrintStyle').textContent='@page{size:A4 landscape;margin:0}';by('printRoot').innerHTML=body;window.print()});bind('opEditGuide',()=>guideForm(g));
}
function guides(){
 const rows=db().guides;
 dialog('피난안내도',rows.map((g,i)=>button('guide'+i,g.name+(V.model.drawings.get(g.reference).operational?'':' · 재검토'))).join('')||note('운영 도면을 선택한 후 설치 위치별로 안내도를 작성하세요.'),can()?button('opGuideNew','새 안내도',true):'');
 rows.forEach((g,i)=>bind('guide'+i,()=>guidePreview(g)));bind('opGuideNew',()=>guideForm());
}
function guideForm(g){
 const d=draw(),f=currentFloor(),assets=db().assets.filter(a=>X.belongs(a,d)&&X.active(a));
 dialog('안내도 · '+d.source.name,field('설치 장소','opPlace',g?.name)+field('대상 구역','opZone',g?.zone)+textareaField('안내문','opText',g?.text||'')+
 db().layers.map(l=>{const items=assets.filter(a=>a.layer===l.id);return !items.length?'':`<details open><summary>${esc(l.name)}</summary>${items.map(a=>check('guide-'+a.id,a.name,g?g.assets.includes(a.id):l.id==='fm-0')).join('')}</details>`}).join('')+note('첫 점은 현재 위치입니다. 이후 점은 진행 방향 순서대로 지정하세요.'),button('opPlot','경로 그리기',true));
 bind('opPlot',()=>{
  const items=assets.filter(a=>by('guide-'+a.id).checked);
  const draft={id:g?.id||crypto.randomUUID(),name:val('opPlace'),zone:val('opZone'),text:val('opText'),reference:d.id,revision:d.packageRevision,points:g?F.clone(g.points):[],assets:items.map(a=>a.id),positions:Object.fromEntries(items.map(a=>[a.id,a.position]))};
  X.assert(draft.name,'설치 장소를 입력하세요.');
  const redraw=()=>{
   choose('경로 '+draft.points.length+'점',p=>{draft.points.push(p);redraw()},routeSvg(draft,f));
   sceneBar.insertAdjacentHTML('beforeend',button('opBack','한 점 취소')+button('opFinish','저장',true));
   bind('opBack',()=>{draft.points.pop();redraw()});bind('opFinish',()=>{
    commit('피난안내도',n=>{n.guides=n.guides.filter(o=>o.id!==draft.id);n.guides.push(draft)});cancelPick();guidePreview(draft);
   });
  };redraw();
 });
}
window.FacilityOps={printable,paint,marker,controls,guard,commit,db,reset,dialog,bind,grid,button,note,select,check,admin,val,fail,allocations};
by('opModes').innerHTML=modes.map(([v,title])=>`<button class="btn" data-viewmode="${v}">${title}</button>`).join('');
for(const el of $$('[data-viewmode]'))el.onclick=()=>setMode(el.dataset.viewmode);
bind('opAlign',()=>align());bind('opLayers',()=>layers());bind('opAssets',listAssets);bind('opSpaces',allocations);bind('opGuides',guides);
bind('opAdd',()=>assetForm());bind('opTrips',guides);
const render=renderMap;
renderMap=function(){render();paint()};
const oldCommit=commitRoomEdit;
commitRoomEdit=function(){
 const r=selectedRoom(),draft=state.roomEditDraft;
 if(!can()||!draft||!r||draft.room.id!==r.id)return;
 const next=F.clone(db());X.allocate(next,r,draft.room,{});X.validate(next,V.model);oldCommit();
 if(!state.roomEditDraft){state.pub.operations=next;state.undo=[];state.redo=[]}
};
controls();
})();
