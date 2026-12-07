const $=id=>document.getElementById(id);
const say=t=>$('msg').textContent=t;
const guard=fn=>async(...a)=>{try{say('');await fn(...a)}catch(e){console.error(e);say(e.message||'Something went wrong.')}};
let downloads=null;window.claude?.use('downloads').then(d=>downloads=d);
async function saveFile(name,data){
 if(!window.claude){const u=URL.createObjectURL(data instanceof Blob?data:new Blob([data])),l=document.createElement('a');l.href=u;l.download=name;document.body.append(l);l.click();l.remove();setTimeout(()=>URL.revokeObjectURL(u),60000);say('Saved '+name);return}
 if(!downloads)throw Error('Saving is not available in this view. Open the page in claude.ai or the Claude app.');
 try{await downloads.save({filename:name,data});say('Saved '+name)}catch(e){if(e.code!=='declined')throw e}}
function tab(t){for(const b of $('tabs').children)b.setAttribute('aria-pressed',b.dataset.t===t);for(const s of['home','pdf','photo','survey','convert','email'])$(s).hidden=s!==t;scrollTo(0,0);if(t==='pdf'&&doc&&refit){refit=false;fitPage()}if(t==='survey')draw();if(t==='convert')describe()}
$('tabs').onclick=e=>{const b=e.target.closest('button');if(b)tab(b.dataset.t)};
$('tiles').onclick=e=>{const b=e.target.closest('button');if(b)tab(b.dataset.go)};$('prChip').onclick=()=>tab('home');
let refit=true;
const onFiles=(id,fn)=>$(id).onchange=guard(async e=>{const f=[...e.target.files];e.target.value='';if(f.length)await fn(f)});

/* ----- email basket ----- */
const basket=[];const kb=n=>n>1e6?(n/1048576).toFixed(1)+' MB':Math.ceil(n/1024)+' KB';
function addFile(name,blob){const i=basket.findIndex(f=>f.name===name);if(i>=0)basket.splice(i,1);basket.push({name,blob});renderBasket()}
function renderBasket(){$('count').textContent=basket.length?`(${basket.length})`:'';const box=$('basket');box.textContent=basket.length?'':'Nothing yet. Marked-up PDFs and converted files collect here.';
 basket.forEach((f,i)=>{const d=document.createElement('div');d.className='bar';const s=document.createElement('span');s.textContent=`${f.name} · ${kb(f.blob.size)}`;s.style.cssText='flex:1;min-width:0;overflow-wrap:anywhere';
  const x=document.createElement('button');x.textContent='Remove';x.onclick=()=>{basket.splice(i,1);renderBasket()};d.append(s,x);
  if(/\.(pdf|zip|jpe?g|png)$/i.test(f.name)){const v=document.createElement('button');v.textContent='Save';v.onclick=guard(()=>saveFile(f.name,f.blob));d.append(v)}box.append(d)});
 const t=basket.reduce((s,f)=>s+f.blob.size,0);$('size').textContent=t?`${kb(t)} before zipping. ${t>18e6?'May exceed common 20 to 25 MB attachment limits. Use "Shrink for email" or send fewer files.':'Within common 20 to 25 MB attachment limits.'}`:''}
$('saveZip').onclick=guard(async()=>{if(!basket.length)throw Error('Add a file first.');const z=new JSZip();for(const f of basket)z.file(f.name,await f.blob.arrayBuffer());
 const b=await z.generateAsync({type:'blob',compression:'DEFLATE'});await saveFile(($('subject').value.replace(/[^\w \-]/g,'').trim()||'files')+'.zip',b)});
onFiles('anyIn',fs=>fs.forEach(f=>addFile(f.name,f)));
$('write').onclick=()=>{$('body').value=`Hi,\n\nAttached:\n${basket.map(f=>'- '+f.name).join('\n')}\n\nThanks`};
const copy=el=>guard(async()=>{try{await navigator.clipboard.writeText(el.value);say('Copied')}catch{el.select();say('Press copy to copy the selected text.')}});
$('copySub').onclick=copy($('subject'));$('copyBody').onclick=copy($('body'));

/* ----- PDF markup ----- */
const TOOLS={pen:'Pen',hi:'Highlight',line:'Line',arrow:'Arrow',rect:'Box',cloud:'Rev cloud',text:'Text',stamp:'Stamp',cal:'Set scale',dist:'Measure',area:'Area',erase:'Erase'};
let tool='pen',doc=null,bytes=null,pageNum=1,zoom=1,marks={},scales={},draft=null,pdfName='markup',vp=null,rendering=0,history_=[];
for(const[k,v]of Object.entries(TOOLS)){const b=document.createElement('button');b.textContent=v;b.dataset.k=k;b.setAttribute('aria-pressed',k===tool);b.onclick=()=>{tool=k;draft=null;$('entry').hidden=true;for(const x of $('tools').children)x.setAttribute('aria-pressed',x===b);paint();
 say({area:'Tap each corner, then tap the first corner to close.',cal:'Drag along a known dimension.',dist:scales[pageNum]?'':'Set the scale on this page first for real distances.'}[k]||'')};$('tools').append(b)}
const pageWidth=async d=>(await d.getPage(1)).getViewport({scale:1}).width,wrapWidth=()=>$('pdfWrap').clientWidth||Math.min(1100,innerWidth-32);
const fitZoom=async d=>Math.min(1.5,Math.max(.4,(wrapWidth()-24)/await pageWidth(d)));
const fitPage=guard(async()=>{zoom=await fitZoom(doc);await render()});
async function load(b,keep){const d=await pdfjsLib.getDocument({data:b.slice(),isEvalSupported:false}).promise;doc=d;bytes=b;if(!keep){marks={};scales={};history_=[];pageNum=1;zoom=await fitZoom(d);refit=$('pdf').hidden}await render()}
async function render(){const n=++rendering,p=await doc.getPage(pageNum);const v=p.getViewport({scale:zoom}),r=Math.min(2,devicePixelRatio||1),c=document.createElement('canvas');c.width=v.width*r;c.height=v.height*r;
 await p.render({canvasContext:c.getContext('2d'),viewport:v,transform:[r,0,0,r,0,0]}).promise;if(n!==rendering)return;vp=v;
 for(const el of[$('page'),$('ink')]){el.width=c.width;el.height=c.height;el.style.width=v.width+'px';el.style.height=v.height+'px'}$('page').getContext('2d').drawImage(c,0,0);$('pageNo').textContent=`Page ${pageNum} of ${doc.numPages}`;paint()}
function drawMark(g,m){const p=m.pts,a=p[0],b=p[p.length-1];g.save();g.strokeStyle=g.fillStyle=m.color;g.lineWidth=m.w;g.lineCap=g.lineJoin='round';
 const path=(pts,close)=>{g.beginPath();pts.forEach((q,i)=>i?g.lineTo(...q):g.moveTo(...q));if(close)g.closePath()};
 const label=(t,x,y,size=12)=>{g.font=`600 ${size}px Barlow,sans-serif`;const w=g.measureText(t).width;g.fillStyle='#ffffffdd';g.fillRect(x-3,y-size,w+6,size+5);g.fillStyle=m.color;g.fillText(t,x,y)};
 if(m.t==='pen'){path(p);g.stroke()}else if(m.t==='hi'){g.globalAlpha=.35;g.lineWidth=m.w*6;path(p);g.stroke()}
 else if(['line','arrow','dist','cal'].includes(m.t)){path([a,b]);g.stroke();const an=Math.atan2(b[1]-a[1],b[0]-a[0]),head=(q,d)=>{path([[q[0]-d*10*Math.cos(an-.45),q[1]-d*10*Math.sin(an-.45)],q,[q[0]-d*10*Math.cos(an+.45),q[1]-d*10*Math.sin(an+.45)]]);g.stroke()};
  if(m.t!=='line')head(b,1);if(m.t==='dist'){head(a,-1);label(m.text,(a[0]+b[0])/2+4,(a[1]+b[1])/2-4)}}
 else if(m.t==='rect')g.strokeRect(a[0],a[1],b[0]-a[0],b[1]-a[1]);
 else if(m.t==='cloud'){const x0=Math.min(a[0],b[0]),x1=Math.max(a[0],b[0]),y0=Math.min(a[1],b[1]),y1=Math.max(a[1],b[1]),c=[[x0,y0],[x1,y0],[x1,y1],[x0,y1]];
  c.forEach((s,i)=>{const e=c[(i+1)%4],len=Math.hypot(e[0]-s[0],e[1]-s[1]),n=Math.max(1,Math.round(len/18)),an=Math.atan2(e[1]-s[1],e[0]-s[0]);for(let k=0;k<n;k++){const f=(k+.5)/n;g.beginPath();g.arc(s[0]+(e[0]-s[0])*f,s[1]+(e[1]-s[1])*f,len/n/2,an+Math.PI,an+2*Math.PI);g.stroke()}})}
 else if(m.t==='text')label(m.text,a[0],a[1],8+m.w*3);
 else if(m.t==='stamp'){g.font='700 22px "Barlow Condensed",sans-serif';const w=g.measureText(m.text).width;g.lineWidth=2.5;g.strokeRect(a[0]-8,a[1]-24,w+16,34);g.fillText(m.text,a[0],a[1])}
 else if(m.t==='area'){path(p,m.done);if(m.done){g.globalAlpha=.15;g.fill();g.globalAlpha=1}g.stroke();if(m.done)label(m.text,p.reduce((s,q)=>s+q[0],0)/p.length-20,p.reduce((s,q)=>s+q[1],0)/p.length)}
 g.restore()}
function paint(){const c=$('ink'),g=c.getContext('2d');if(!vp)return;const k=c.width/vp.width*zoom;g.setTransform(1,0,0,1,0,0);g.clearRect(0,0,c.width,c.height);g.setTransform(k,0,0,k,0,0);(marks[pageNum]||[]).forEach(m=>drawMark(g,m));if(draft)drawMark(g,draft)}
const pos=e=>{const r=$('ink').getBoundingClientRect();return[(e.clientX-r.left)/zoom,(e.clientY-r.top)/zoom]};
function commit(m){(marks[pageNum]??=[]).push(m);history_.push(['add',pageNum,m]);draft=null;paint()}
function ask(label,value,ok){$('entry').hidden=false;$('entryLabel').textContent=label;$('entryVal').value=value;$('entryVal').focus();$('entryOk').onclick=()=>{const v=$('entryVal').value.trim();if(!v)return;$('entry').hidden=true;ok(v)}}
$('entryNo').onclick=()=>{$('entry').hidden=true;draft=null;paint()};$('entryVal').onkeydown=e=>{if(e.key==='Enter')$('entryOk').click()};
let down=false;
$('ink').onpointerdown=e=>{if(!doc)return;const p=pos(e),color=$('color').value,w=+$('width').value||2,base={t:tool,color,w,pts:[p]};
 if(tool==='erase'){const list=marks[pageNum]||[];for(let i=list.length-1;i>=0;i--){const m=list[i],xs=m.pts.map(q=>q[0]),ys=m.pts.map(q=>q[1]),pad=14,ext=m.t==='text'||m.t==='stamp'?120:0;
   if(p[0]>=Math.min(...xs)-pad&&p[0]<=Math.max(...xs)+pad+ext&&p[1]>=Math.min(...ys)-pad-(ext?18:0)&&p[1]<=Math.max(...ys)+pad){history_.push(['del',pageNum,m]);list.splice(i,1);paint();break}}return}
 if(tool==='text'||tool==='stamp'){const n=pageNum;ask(tool==='text'?'Note':'Stamp',tool==='text'?'':'REVIEWED '+new Date().toLocaleDateString('en-CA'),v=>{pageNum=n;commit({...base,text:v});render()});return}
 if(tool==='area'){if(draft&&draft.pts.length>2&&Math.hypot(p[0]-draft.pts[0][0],p[1]-draft.pts[0][1])<14/zoom){const P=draft.pts;let a=0;P.forEach((q,i)=>{const r=P[(i+1)%P.length];a+=q[0]*r[1]-r[0]*q[1]});a=Math.abs(a/2);const s=scales[pageNum];
    commit({...draft,done:true,text:s?(a*s*s).toFixed(1)+' m²':'scale not set'})}else{if(draft)draft.pts.push(p);else draft=base;paint()}return}
 down=true;draft=base;$('ink').setPointerCapture(e.pointerId)};
$('ink').onpointermove=e=>{if(!down||!draft)return;const p=pos(e);if(tool==='pen'||tool==='hi')draft.pts.push(p);else draft.pts[1]=p;if(tool==='dist'){const s=scales[pageNum],l=Math.hypot(p[0]-draft.pts[0][0],p[1]-draft.pts[0][1]);draft.text=s?(l*s).toFixed(2)+' m':'scale not set'}paint()};
$('ink').onpointerup=$('ink').onpointercancel=()=>{if(!down)return;down=false;if(!draft)return;if(draft.pts.length<2){draft=null;return}
 if(tool==='cal'){const[a,b]=draft.pts,l=Math.hypot(b[0]-a[0],b[1]-a[1]),n=pageNum;ask('Real length in metres','10',v=>{if(+v>0){scales[n]=+v/l;say('Scale set for page '+n)}draft=null;paint()});return}
 commit(draft)};
$('undoMark').onclick=()=>{const h=history_.pop();if(!h)return;const[op,n,m]=h,l=marks[n]??=[];if(op==='add')l.splice(l.indexOf(m),1);else l.push(m);paint()};
const turn=d=>guard(async()=>{if(!doc)return;pageNum=Math.min(doc.numPages,Math.max(1,pageNum+d));draft=null;$('entry').hidden=true;await render()});
$('prev').onclick=turn(-1);$('next').onclick=turn(1);
const scaleTo=f=>guard(async()=>{if(!doc)return;zoom=Math.min(5,Math.max(.25,zoom*f));await render()});$('zi').onclick=scaleTo(1.25);$('zo').onclick=scaleTo(.8);
async function toPDF(f){if(/pdf$/i.test(f.name))return new Uint8Array(await f.arrayBuffer());const d=await PDFLib.PDFDocument.create(),b=await f.arrayBuffer(),img=/png$/i.test(f.name)?await d.embedPng(b):await d.embedJpg(b),k=Math.min(1,1000/Math.max(img.width,img.height)),w=img.width*k,h=img.height*k;d.addPage([w,h]).drawImage(img,{x:0,y:0,width:w,height:h});return d.save()}
onFiles('pdfIn',async([f])=>{await load(await toPDF(f));pdfName=f.name.replace(/\.\w+$/,'')});
onFiles('pdfAdd',async([f])=>{if(!bytes)return;const a=await PDFLib.PDFDocument.load(bytes),b=await PDFLib.PDFDocument.load(await toPDF(f));(await a.copyPages(b,b.getPageIndices())).forEach(p=>a.addPage(p));await load(await a.save(),true)});
const canvasBytes=(c,type,q)=>new Promise((ok,no)=>c.toBlob(b=>b?b.arrayBuffer().then(ok):no(Error('This page is too large to export.')),type,q));
async function exportPDF(){const{PDFDocument,degrees}=PDFLib,small=$('small').checked,out=small?await PDFDocument.create():await PDFDocument.load(bytes);
 for(let n=1;n<=doc.numPages;n++){const list=marks[n]||[];if(!small&&!list.length)continue;say(`Writing page ${n}…`);
  const p=await doc.getPage(n),v=p.getViewport({scale:1}),k=Math.min(small?1.4:2.5,3500/Math.max(v.width,v.height)),c=document.createElement('canvas');c.width=v.width*k;c.height=v.height*k;const g=c.getContext('2d');
  if(small)await p.render({canvasContext:g,viewport:p.getViewport({scale:k})}).promise;g.setTransform(k,0,0,k,0,0);list.forEach(m=>drawMark(g,m));
  if(small){out.addPage([v.width,v.height]).drawImage(await out.embedJpg(await canvasBytes(c,'image/jpeg',.72)),{x:0,y:0,width:v.width,height:v.height})}
  else{const img=await out.embedPng(await canvasBytes(c,'image/png')),page=out.getPage(n-1),rot=((p.rotate%360)+360)%360,[x0,y0,x1,y1]=p.view;
   const at={0:[x0,y0],90:[x1,y0],180:[x1,y1],270:[x0,y1]}[rot];page.drawImage(img,{x:at[0],y:at[1],width:v.width,height:v.height,rotate:degrees(rot)})}}
 return out.save()}
$('savePdf').onclick=guard(async()=>{if(!doc)throw Error('Open a PDF first.');const name=pdfName+'-marked.pdf',blob=new Blob([await exportPDF()],{type:'application/pdf'});addFile(name,blob);await saveFile(name,blob).catch(e=>say(e.message));say(`${name} (${kb(blob.size)}) is in the Email tab.`)});
async function sample(){const{PDFDocument,StandardFonts,rgb}=PDFLib,d=await PDFDocument.create(),p=d.addPage([792,612]),f=await d.embedFont(StandardFonts.Helvetica),ink=rgb(.15,.2,.25);
 const L=(a,b,c,e,t=1)=>p.drawLine({start:{x:a,y:b},end:{x:c,y:e},thickness:t,color:ink}),T=(s,x,y,z=11)=>p.drawText(s,{x,y,size:z,font:f,color:ink});
 p.drawRectangle({x:30,y:30,width:732,height:552,borderColor:ink,borderWidth:2});T('EXAMPLE SITE PLAN (sample drawing, not a real project)',50,555,16);
 L(60,200,730,200,2);L(60,260,730,260,2);for(let x=70;x<720;x+=40)L(x,230,x+20,230);T('EXAMPLE ROAD',340,212);L(60,320,730,320);T('proposed storm main 300 dia',90,326,9);
 for(const x of[140,380,620]){p.drawCircle({x,y:320,size:8,borderColor:ink,borderWidth:1.5});T('MH',x-8,334,9)}
 p.drawRectangle({x:200,y:370,width:240,height:130,borderColor:ink,borderWidth:1});T('Building pad',275,432);L(200,155,440,155);L(200,148,200,162);L(440,148,440,162);T('20.0 m',300,140);
 await load(await d.save());pdfName='example-site-plan'}

/* ----- photo ----- */
let phOrig=null,phBase=null,phStack=[],phSel=null,phStart=null,phName='photo';
const mk=(w,h)=>{const c=document.createElement('canvas');c.width=Math.max(1,Math.round(w));c.height=Math.max(1,Math.round(h));return c};
function adjust(c){const b=+$('phB').value,k=+$('phC').value,s=1+$('phS').value/100,f=259*(k+255)/(255*(259-k));if(!b&&!k&&s===1)return c;
 const g=c.getContext('2d'),im=g.getImageData(0,0,c.width,c.height),d=im.data;
 for(let i=0;i<d.length;i+=4){const l=.299*d[i]+.587*d[i+1]+.114*d[i+2];for(let j=0;j<3;j++)d[i+j]=f*(l+(d[i+j]-l)*s-128)+128+b}g.putImageData(im,0,0);return c}
function scaled(max){const k=max?Math.min(1,max/Math.max(phBase.width,phBase.height)):1,c=mk(phBase.width*k,phBase.height*k),g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);g.drawImage(phBase,0,0,c.width,c.height);return c}
let phPreview=null;
function phShow(redo=true){if(!phBase)return;if(redo)phPreview=adjust(scaled(1200));const v=$('phView');v.width=phPreview.width;v.height=phPreview.height;const g=v.getContext('2d');g.drawImage(phPreview,0,0);
 if(phSel){g.strokeStyle='#ff6a00';g.lineWidth=Math.max(2,v.width/300);g.setLineDash([10,6]);g.strokeRect(...phSel)}$('phCrop').disabled=!phSel;$('phInfo').textContent=`${phBase.width} × ${phBase.height} px. Drag on the photo to select a crop.`}
function phChange(next){phStack.push(phBase);if(phStack.length>8)phStack.shift();phBase=next;phSel=null;phShow()}
onFiles('phIn',async([f])=>{let img;try{img=await createImageBitmap(f,{imageOrientation:'from-image'})}catch{throw Error('This browser can\'t open that image. If it is HEIC, save it as JPEG first.')}
 const k=Math.min(1,4096/Math.max(img.width,img.height)),c=mk(img.width*k,img.height*k);c.getContext('2d').drawImage(img,0,0,c.width,c.height);
 phOrig=phBase=c;phStack=[];phSel=null;phName=f.name.replace(/\.\w+$/,'');for(const i of['phB','phC','phS'])$(i).value=0;phShow()});
const turnPhoto=a=>()=>{if(!phBase)return;const c=mk(phBase.height,phBase.width),g=c.getContext('2d');g.translate(c.width/2,c.height/2);g.rotate(a);g.drawImage(phBase,-phBase.width/2,-phBase.height/2);phChange(c)};
$('phLeft').onclick=turnPhoto(-Math.PI/2);$('phRight').onclick=turnPhoto(Math.PI/2);
$('phFlip').onclick=()=>{if(!phBase)return;const c=mk(phBase.width,phBase.height),g=c.getContext('2d');g.translate(c.width,0);g.scale(-1,1);g.drawImage(phBase,0,0);phChange(c)};
const phPos=e=>{const v=$('phView'),r=v.getBoundingClientRect(),cl=(n,m)=>Math.min(m,Math.max(0,n));return[cl((e.clientX-r.left)*v.width/r.width,v.width),cl((e.clientY-r.top)*v.height/r.height,v.height)]};
$('phView').onpointerdown=e=>{if(!phBase)return;$('phView').setPointerCapture(e.pointerId);phStart=phPos(e);phSel=null;phShow(false)};
$('phView').onpointermove=e=>{if(!phStart)return;const[x,y]=phPos(e),[a,b]=phStart;phSel=Math.abs(x-a)>8&&Math.abs(y-b)>8?[Math.min(a,x),Math.min(b,y),Math.abs(x-a),Math.abs(y-b)]:null;phShow(false)};
$('phView').onpointerup=$('phView').onpointercancel=()=>phStart=null;
$('phCrop').onclick=()=>{if(!phSel)return;const k=phBase.width/$('phView').width,[x,y,w,h]=phSel.map(n=>n*k),c=mk(w,h);c.getContext('2d').drawImage(phBase,x,y,w,h,0,0,c.width,c.height);phChange(c)};
$('phUndo').onclick=()=>{if(phStack.length){phBase=phStack.pop();phSel=null;phShow()}};
$('phReset').onclick=()=>{if(!phOrig)return;for(const i of['phB','phC','phS'])$(i).value=0;phChange(phOrig)};
for(const i of['phB','phC','phS'])$(i).oninput=()=>phShow();
const phBytes=async()=>{if(!phBase)throw Error('Open a photo first.');return canvasBytes(adjust(scaled(+$('phSize').value)),'image/jpeg',.85)};
$('phSave').onclick=guard(async()=>{const name=phName+'-edited.jpg',blob=new Blob([await phBytes()],{type:'image/jpeg'});addFile(name,blob);await saveFile(name,blob).catch(e=>say(e.message));say(`${name} (${kb(blob.size)}) is in the Email tab.`)});
$('phMark').onclick=guard(async()=>{const bytes_=await phBytes();await load(await toPDF(new File([bytes_],'p.jpg')));pdfName=phName;tab('pdf');await render()});

/* ----- survey ----- */
let model=empty(),isExample=true,crs='26910',mode='pan',sel=-1,lineDraft=null,undo=[],cam={az:-.6,el:.8,zoom:1},view={x:0,y:0,k:1},cache=null;
for(const id of['crs','outCrs'])for(const[k,v]of Object.entries(CRS)){if(id==='outCrs'&&k==='local')continue;$(id).add(new Option(v[0],k))}
$('crs').value=$('outCrs').value=crs;
$('crs').onchange=()=>{crs=$('crs').value;$('custom').hidden=crs!=='custom'&&$('outCrs').value!=='custom'};$('outCrs').onchange=()=>$('custom').hidden=crs!=='custom'&&$('outCrs').value!=='custom';
const snapshot=()=>{undo.push(JSON.stringify(model));if(undo.length>15)undo.shift()};
function changed(){cache=null;table();draw()}
function surface(){if(!cache){const tris=model.faces.length?model.faces:buildTIN(model.points,+$('maxEdge').value);cache={tris,cont:contours(tris,+$('interval').value)}}return cache}
function all(){const a=model.points.map(p=>[p.x,p.y,p.z]);model.lines.forEach(l=>l.pts.forEach(p=>a.push(p)));model.faces.forEach(t=>t.forEach(p=>a.push(p)));return a}
function bounds(){const b=[Infinity,Infinity,Infinity,-Infinity,-Infinity,-Infinity];for(const p of all())for(let i=0;i<3;i++){b[i]=Math.min(b[i],p[i]);b[i+3]=Math.max(b[i+3],p[i])}return isFinite(b[0])?b:[0,0,0,100,100,0]}
function size(){const c=$('view'),r=devicePixelRatio||1,w=c.clientWidth,h=c.clientHeight;if(c.width!==Math.round(w*r)){c.width=Math.round(w*r);c.height=Math.round(h*r)}const g=c.getContext('2d');g.setTransform(r,0,0,r,0,0);return[g,w,h]}
function fit(){const c=$('view'),b=bounds(),w=c.clientWidth||600,h=c.clientHeight||460;view={x:(b[0]+b[3])/2,y:(b[1]+b[4])/2,k:.85*Math.min(w/(b[3]-b[0]||10),h/(b[4]-b[1]||10))};cam.zoom=1;draw()}
function draw(){if($('survey').hidden)return;const[g,W,H]=size();if(!W)return;const css=n=>getComputedStyle(document.documentElement).getPropertyValue(n).trim(),{tris,cont}=surface();g.clearRect(0,0,W,H);
 const b=bounds();let P;
 if(mode==='3d'){const cx=(b[0]+b[3])/2,cy=(b[1]+b[4])/2,cz=(b[2]+b[5])/2,k=.7*cam.zoom*Math.min(W,H)/(Math.max(b[3]-b[0],b[4]-b[1])||10),ex=+$('exag').value||1,ca=Math.cos(cam.az),sa=Math.sin(cam.az),ce=Math.cos(cam.el),se=Math.sin(cam.el);
  P=p=>{const x=p[0]-cx,y=p[1]-cy,z=(p[2]-cz)*ex,u=x*ca-y*sa,v=x*sa+y*ca;return[W/2+u*k,H/2-(v*se+z*ce)*k,v*ce-z*se]}}
 else P=p=>[W/2+(p[0]-view.x)*view.k,H/2-(p[1]-view.y)*view.k,0];
 const path=(pts,close)=>{g.beginPath();pts.forEach((p,i)=>{const s=P(p);i?g.lineTo(s[0],s[1]):g.moveTo(s[0],s[1])});if(close)g.closePath()};
 const step=Math.max(1,Math.ceil(tris.length/15000)),T=tris.filter((_,i)=>i%step===0);
 if(mode==='3d'){T.map(t=>({t,d:P(t[0])[2]+P(t[1])[2]+P(t[2])[2]})).sort((a,b)=>b.d-a.d).forEach(({t})=>{const z=(t[0][2]+t[1][2]+t[2][2])/3,f=(z-b[2])/(b[5]-b[2]||1);path(t,true);g.fillStyle=`hsl(${130-f*100} 35% ${30+f*35}%)`;g.fill();g.strokeStyle='#0003';g.lineWidth=.5;g.stroke()})}
 else{g.strokeStyle=css('--line');g.lineWidth=.6;T.forEach(t=>{path(t,true);g.stroke()});for(const c of cont){g.strokeStyle=css(c.major?'--major':'--minor');g.lineWidth=c.major?1.8:.9;path(c.pts);g.stroke()}}
 g.strokeStyle=css('--fg');g.lineWidth=1.6;model.lines.forEach(l=>{path(l.pts,l.closed);g.stroke()});
 if(lineDraft){g.strokeStyle=css('--accent');path(lineDraft.pts);g.stroke()}
 const ps=Math.max(1,Math.ceil(model.points.length/8000));g.font='11px ui-monospace,monospace';
 model.points.forEach((p,i)=>{if(i%ps&&i!==sel)return;const[x,y]=P([p.x,p.y,p.z]);g.fillStyle=css(i===sel?'--accent':'--fg');g.beginPath();g.arc(x,y,i===sel?6:2.5,0,7);g.fill();if(model.points.length<150&&mode!=='3d')g.fillText(p.z.toFixed(2),x+5,y-4)});
 if(mode!=='3d'){const m=10**Math.floor(Math.log10(100/view.k)),L=m*view.k;g.fillStyle=g.strokeStyle=css('--fg');g.lineWidth=2;g.beginPath();g.moveTo(12,H-14);g.lineTo(12+L,H-14);g.stroke();g.fillText(`${+m.toPrecision(1)} m   N ↑`,12,H-20)}
 $('stats').textContent=`${isExample?'Example data. Import your own survey to replace it. ':''}${model.points.length.toLocaleString()} points, ${model.lines.length} lines, ${tris.length.toLocaleString()} triangles. Elevation ${b[2].toFixed(2)} to ${b[5].toFixed(2)} m. Breaklines are drawn but do not constrain the surface.`;
 vol()}
function vol(){const r=parseFloat($('ref').value),t=surface().tris;if(isNaN(r)||!t.length){$('vol').textContent='';return}const v=volumes(t,r);$('vol').textContent=`Cut ${v.cut.toFixed(1)} m³ · Fill ${v.fill.toFixed(1)} m³ · over ${v.area.toFixed(0)} m²`}
$('ref').oninput=vol;
function table(){const body=$('rows');body.textContent='';const from=Math.max(0,sel>=300?sel-150:0);
 model.points.slice(from,from+300).forEach((p,j)=>{const i=from+j,tr=document.createElement('tr');if(i===sel)tr.className='sel';
  for(const k of['id','x','y','z','code']){const td=document.createElement('td'),inp=document.createElement('input');inp.id=`p${i}${k}`;inp.setAttribute('aria-label',k);inp.value=k==='x'||k==='y'?f3(p[k]):k==='z'?+p[k].toFixed(3):p[k];
   inp.onfocus=()=>{sel=i;for(const r of body.children)r.className='';tr.className='sel';draw()};
   inp.onchange=()=>{const numeric=k==='x'||k==='y'||k==='z';if(numeric&&isNaN(num(inp.value))){inp.value=p[k];return}snapshot();p[k]=numeric?num(inp.value):inp.value;isExample=false;cache=null;draw()};td.append(inp);tr.append(td)}body.append(tr)});
 $('more').textContent=model.points.length>300?`Showing 300 of ${model.points.length.toLocaleString()}. Select a point in the plan to jump to it.`:''}
$('modes').onclick=e=>{const b=e.target.closest('button[data-m]');if(!b)return;mode=b.dataset.m;for(const x of $('modes').querySelectorAll('[data-m]'))x.setAttribute('aria-pressed',x===b);finishLine();draw()};
function finishLine(){if(lineDraft&&lineDraft.pts.length>1){snapshot();model.lines.push(lineDraft);isExample=false}lineDraft=null}
$('endLine').onclick=()=>{finishLine();draw()};$('fit').onclick=fit;
const V=$('view'),world=(x,y)=>{const r=V.getBoundingClientRect();return[view.x+(x-r.left-r.width/2)/view.k,view.y-(y-r.top-r.height/2)/view.k]};
const nearest=w=>{let best=-1,d=12/view.k;model.points.forEach((p,i)=>{const e=Math.hypot(p.x-w[0],p.y-w[1]);if(e<d){d=e;best=i}});return best};
let drag=null;
V.onpointerdown=e=>{V.setPointerCapture(e.pointerId);const w=world(e.clientX,e.clientY);drag={x:e.clientX,y:e.clientY,moved:false,point:-1};
 if(mode==='move'){drag.point=nearest(w);if(drag.point>=0){snapshot();sel=drag.point}}};
V.onpointermove=e=>{if(!drag)return;const dx=e.clientX-drag.x,dy=e.clientY-drag.y;if(!drag.moved&&Math.hypot(dx,dy)<4)return;drag.moved=true;drag.x=e.clientX;drag.y=e.clientY;
 if(mode==='3d'){cam.az+=dx*.01;cam.el=Math.min(1.57,Math.max(.1,cam.el+dy*.01))}
 else if(drag.point>=0){const p=model.points[drag.point],w=world(e.clientX,e.clientY);p.x=w[0];p.y=w[1];isExample=false;cache=null}
 else{view.x-=dx/view.k;view.y+=dy/view.k}draw()};
V.onpointerup=e=>{if(!drag)return;const d=drag;drag=null;if(mode==='3d')return;if(d.point>=0){table();draw();return}if(d.moved)return;
 const w=world(e.clientX,e.clientY),i=nearest(w);
 if(mode==='pan'){sel=i;table();$(`p${i}z`)?.scrollIntoView({block:'nearest'})}
 else if(mode==='add'){snapshot();const near=model.points.reduce((a,p)=>!a||Math.hypot(p.x-w[0],p.y-w[1])<Math.hypot(a.x-w[0],a.y-w[1])?p:a,null);addPt(model,w[0],w[1],near?.z||0,'added');sel=model.points.length-1;isExample=false;changed();say('Point added with the nearest elevation. Edit it in the table.')}
 else if(mode==='line'){const p=i>=0?model.points[i]:null;(lineDraft??={pts:[],closed:false,code:'line'}).pts.push(p?[p.x,p.y,p.z]:[w[0],w[1],0])}
 draw()};
V.onpointercancel=()=>drag=null;
V.addEventListener('wheel',e=>{e.preventDefault();const f=e.deltaY<0?1.15:1/1.15;if(mode==='3d')cam.zoom*=f;else{const w=world(e.clientX,e.clientY);view.x=w[0]+(view.x-w[0])/f;view.y=w[1]+(view.y-w[1])/f;view.k*=f}draw()},{passive:false});
for(const[f,id]of[[1.3,'+'],[1/1.3,'−']]){const b=document.createElement('button');b.textContent=id;b.setAttribute('aria-label',f>1?'Zoom in':'Zoom out');b.onclick=()=>{view.k*=f;cam.zoom*=f;draw()};$('modes').insertBefore(b,$('fit'))}
$('interval').onchange=$('maxEdge').onchange=()=>{cache=null;draw()};$('exag').onchange=draw;
$('del').onclick=()=>{if(sel<0)return say('Select a point first.');snapshot();model.points.splice(sel,1);sel=-1;isExample=false;changed()};
$('shift').onclick=()=>{const d=['dx','dy','dz'].map(i=>+$(i).value||0);snapshot();const v=p=>[p[0]+d[0],p[1]+d[1],p[2]+d[2]];model={points:model.points.map(p=>({...p,x:p.x+d[0],y:p.y+d[1],z:p.z+d[2]})),lines:model.lines.map(l=>({...l,pts:l.pts.map(v)})),faces:model.faces.map(t=>t.map(v))};for(const i of['dx','dy','dz'])$(i).value=0;isExample=false;changed();fit()};
$('clear').onclick=()=>{snapshot();model=empty();isExample=false;sel=-1;lineDraft=null;changed()};
$('undoGeo').onclick=()=>{if(lineDraft){lineDraft.pts.pop();if(!lineDraft.pts.length)lineDraft=null}else if(undo.length){model=JSON.parse(undo.pop());sel=-1;cache=null;table()}draw()};
onFiles('geoIn',async files=>{say('Reading…');const add=empty(),notes=[];let name='';
 for(const f of files){const m=await readGeo(f,$('order').value);merge(add,m);if(m.note)notes.push(m.note);if(m.skipped)notes.push(`${m.skipped} unsupported DXF entities skipped (blocks, arcs, text and the like).`);name=f.name.replace(/\.\w+$/,'')}
 if(!add.points.length&&!add.lines.length&&!add.faces.length)throw Error('No points, lines or surfaces found. Check the column order.');
 snapshot();if(isExample){model=empty();isExample=false}
 const ll=[...add.points.map(p=>[p.x,p.y]),...add.lines.flatMap(l=>l.pts.slice(0,1))].every(p=>Math.abs(p[0])<=180&&Math.abs(p[1])<=90),lonlat=files.every(f=>/\.(kml|kmz|gpx)$/i.test(f.name))||(files.every(f=>/json$/i.test(f.name))&&ll);
 let data=add;if(lonlat&&crs!=='4326'){if(crs==='local'||model.points.length+model.lines.length+model.faces.length===0){crs='4326';$('crs').value=crs;const lon=(add.points[0]?.x??add.lines[0]?.pts[0][0]),z=Math.floor((lon+180)/6)+1;
     if(z>=7&&z<=11){data=transform(add,projDef('4326'),projDef(String(26900+z)));crs=String(26900+z);$('crs').value=crs;notes.push(`Lat/long converted to UTM ${z}N.`)}}
   else data=transform(add,projDef('4326'),projDef(crs,$('custom').value))}
 merge(model,data);$('base').value=name||'survey';sel=-1;changed();fit();say([`Imported.`,...notes].join(' '))});

/* ----- convert ----- */
const FORMATS={csv:'CSV points (PNEZD)',xyz:'XYZ point cloud',dxf:'DXF 3D (CAD)',xml:'LandXML (machine control)',geojson:'GeoJSON',kml:'KML (Google Earth)',kmz:'KMZ',gpx:'GPX (GPS)',shp:'Shapefile',las:'LAS 1.2',asc:'ASCII elevation grid',obj:'OBJ mesh',stl:'STL mesh',ply:'PLY mesh',cont:'Contours (DXF)',pdf:'Plan view (PDF)'};
for(const[k,v]of Object.entries(FORMATS)){const l=document.createElement('label'),c=document.createElement('input');c.type='checkbox';c.value=k;c.id='f_'+k;c.checked=k==='dxf'||k==='csv';l.append(c,v);$('formats').append(l)}
function describe(){$('what').textContent=`${isExample?'Example data: ':''}${model.points.length.toLocaleString()} points, ${model.lines.length} lines, ${surface().tris.length.toLocaleString()} triangles, in ${CRS[crs][0]}. CAD, GIS and mesh files are packed into a ZIP.`}
async function planPDF(){const{PDFDocument,StandardFonts,rgb}=PDFLib,d=await PDFDocument.create(),p=d.addPage([792,612]),f=await d.embedFont(StandardFonts.Helvetica),b=bounds(),k=Math.min(712/(b[3]-b[0]||1),500/(b[4]-b[1]||1));
 const P=q=>({x:40+(q[0]-b[0])*k,y:60+(q[1]-b[1])*k}),line=(pts,t,c,close)=>(close?[...pts,pts[0]]:pts).forEach((q,i,a)=>i&&p.drawLine({start:P(a[i-1]),end:P(q),thickness:t,color:c}));
 surface().cont.slice(0,20000).forEach(c=>line(c.pts,c.major?.9:.35,rgb(.35,.5,.4)));model.lines.forEach(l=>line(l.pts,1,rgb(0,0,0),l.closed));
 model.points.slice(0,3000).forEach(q=>{const s=P([q.x,q.y]);p.drawCircle({...s,size:1.5,color:rgb(0,0,0)});if(model.points.length<200)p.drawText(q.z.toFixed(2),{x:s.x+3,y:s.y+2,size:6,font:f})});
 const bar=10**Math.floor(Math.log10(150/k));p.drawLine({start:{x:40,y:35},end:{x:40+bar*k,y:35},thickness:2});
 p.drawText(`${+bar.toPrecision(1)} m   North up   Contours ${$('interval').value} m${isExample?'   EXAMPLE DATA':''}`,{x:46+bar*k,y:32,size:9,font:f});
 p.drawText(CRS[crs][0].replace(/[^\x20-\x7e]/g,''),{x:40,y:580,size:11,font:f});return d.save()}
$('doConvert').onclick=guard(async()=>{const want=[...$('formats').querySelectorAll(':checked')].map(c=>c.value);if(!want.length)throw Error('Tick at least one format.');
 if(!all().length)throw Error('Import or add some survey data first.');
 const custom=$('custom').value,out=$('outCrs').value,{tris,cont}=surface(),base=$('base').value.replace(/[^\w \-]/g,'').trim()||'survey';
 const to=code=>{if(code===crs&&code!=='custom')return{m:model,t:tris,c:cont};const r=transform({points:model.points,lines:[...model.lines,...cont],faces:tris},projDef(crs,custom),projDef(code,custom)),n=model.lines.length;return{m:{points:r.points,lines:r.lines.slice(0,n),faces:model.faces.length?r.faces:[]},t:r.faces,c:r.lines.slice(n)}};
 const native=crs==='local'?{m:model,t:tris,c:cont}:to(out),z=new JSZip(),pdfOnly=want.length===1&&want[0]==='pdf';
 const needSurf=want.filter(w=>['stl','obj','asc'].includes(w));if(needSurf.length&&!tris.length)throw Error('Mesh and grid formats need a surface: at least 3 points.');
 for(const w of want){const{m,t}=native,name=base+'.'+w;
  if(['obj','stl','ply','las','asc'].includes(w)&&out==='4326'&&crs!=='local')throw Error('Mesh, LAS and grid files need metres. Choose a projected output system.');
  if(w==='csv')z.file(name,wCSV(m));else if(w==='xyz')z.file(name,wXYZ(m));else if(w==='dxf')z.file(name,wDXF({...m,faces:t}));else if(w==='xml')z.file(base+'-landxml.xml',wLandXML(m,t));
  else if(w==='geojson')z.file(name,wGeoJSON(m));else if(w==='obj')z.file(name,wOBJ(m,t));else if(w==='stl')z.file(name,wSTL(m,t));else if(w==='ply')z.file(name,wPLY(m,t));else if(w==='las')z.file(name,wLAS(m));else if(w==='asc')z.file(name,wASC(t));
  else if(w==='kml'||w==='gpx'||w==='kmz'){const g=to('4326').m;if(w==='kmz'){const k=new JSZip();k.file('doc.kml',wKML(g));z.file(name,await k.generateAsync({type:'uint8array',compression:'DEFLATE'}))}else z.file(name,(w==='kml'?wKML:wGPX)(g))}
  else if(w==='shp'){const sets=[['points',m.points.map(p=>({id:p.id,code:p.code,pts:[[p.x,p.y,p.z]]})),11],['lines',m.lines.map((l,i)=>({id:i+1,code:l.code,pts:l.closed?[...l.pts,l.pts[0]]:l.pts})),13]];
    for(const[n,r,type]of sets){if(!r.length)continue;const s=wShapes(r,type),prj=wkt(crs==='local'?'local':out);for(const e of['shp','shx','dbf'])z.file(`shapefile/${base}-${n}.${e}`,s[e]);if(prj)z.file(`shapefile/${base}-${n}.prj`,prj)}}
  else if(w==='cont')z.file(base+'-contours.dxf',wDXF({points:[],lines:native.c,faces:[]}));
  else if(w==='pdf'){const b=await planPDF();if(pdfOnly){addFile(base+'-plan.pdf',new Blob([b],{type:'application/pdf'}));tab('email');return}z.file(base+'-plan.pdf',b)}}
 const blob=await z.generateAsync({type:'blob',compression:'DEFLATE'});addFile(base+'-files.zip',blob);tab('email');say(`${base}-files.zip is ready (${kb(blob.size)}). Save it below.`)});

/* ----- start ----- */
(function example(){let n=1;for(let i=0;i<7;i++)for(let j=0;j<6;j++){const x=500000+i*8+Math.sin(i*3+j)*1.5,y=5450000+j*8+Math.cos(i+j*2)*1.5,z=12+i*.35+1.4*Math.sin(j*.8)*Math.cos(i*.5);addPt(model,x.toFixed(3),y.toFixed(3),z.toFixed(3),'ground',n++)}
 model.lines.push({pts:model.points.filter((_,i)=>i%6===2).map(p=>[p.x,p.y,p.z]),closed:false,code:'ditch'})})();
table();renderBasket();requestAnimationFrame(()=>{const b=bounds();view={x:(b[0]+b[3])/2,y:(b[1]+b[4])/2,k:6}});
$('tiles').addEventListener('click',e=>{if(e.target.closest('button')?.dataset.go==='survey'&&!$('survey').dataset.fit){$('survey').dataset.fit=1;fit()}});
$('tabs').addEventListener('click',e=>{if(e.target.closest('button')?.dataset.t==='survey'&&!$('survey').dataset.fit){$('survey').dataset.fit=1;fit()}});
addEventListener('resize',draw);
/* ----- backup and autosave ----- */
const FIELDS=['interval','maxEdge','exag','ref','base','subject','body','custom','crs','outCrs','order','color','width','phB','phC','phS','phSize'];
const pngCache=new WeakMap();
async function png(c){if(!c)return null;if(!pngCache.has(c))pngCache.set(c,new Blob([await canvasBytes(c,'image/png')],{type:'image/png'}));return pngCache.get(c)}
async function unpng(b){if(!b)return null;const i=await createImageBitmap(b),c=mk(i.width,i.height);c.getContext('2d').drawImage(i,0,0);return c}
async function collect(){return{app:'SitePack',v:1,when:Date.now(),fields:Object.fromEntries(FIELDS.map(i=>[i,$(i).value])),small:$('small').checked,
 pdf:bytes?new Blob([bytes]):null,marks:structuredClone(marks),scales:{...scales},pageNum,zoom,pdfName,model:structuredClone(model),isExample,
 photo:await png(phBase),photoOrig:await png(phOrig),phName,basket:basket.map(f=>({name:f.name,blob:f.blob}))}}
async function apply(s){if(s?.app!=='SitePack'||!s.model?.points)throw Error('That is not a SitePack backup.');
 const base=await unpng(s.photo),orig=await unpng(s.photoOrig),data=s.pdf?new Uint8Array(await s.pdf.arrayBuffer()):null;
 for(const[k,v]of Object.entries(s.fields))if(FIELDS.includes(k))$(k).value=v;$('small').checked=!!s.small;
 crs=$('crs').value;$('custom').hidden=crs!=='custom'&&$('outCrs').value!=='custom';
 model=s.model;isExample=s.isExample;undo=[];sel=-1;lineDraft=null;draft=null;
 phBase=base;phOrig=orig;phName=s.phName;phStack=[];phSel=null;if(base)phShow();else{$('phView').width=$('phView').height=0}
 basket.length=0;basket.push(...s.basket);renderBasket();
 if(!data){rendering++;doc=bytes=vp=draft=null;marks={};scales={};history_=[];pageNum=1;pdfName='markup';for(const i of['page','ink']){$(i).width=$(i).height=0;$(i).style.width=$(i).style.height='0'}$('pageNo').textContent='No PDF open'}
 if(data){await load(data,true);marks=s.marks;scales=s.scales;pageNum=Math.min(s.pageNum,doc.numPages);zoom=s.zoom;refit=true;pdfName=s.pdfName;history_=[];await render()}
 $('entry').hidden=true;delete $('survey').dataset.fit;changed();fit()}
const BLOBS=['pdf','photo','photoOrig'];
async function pack(s){const z=new JSZip(),j={...s,basket:s.basket.map((f,i)=>({name:f.name,path:'files/'+i}))};
 for(const k of BLOBS){if(s[k])z.file(k,await s[k].arrayBuffer());j[k]=!!s[k]}
 for(let i=0;i<s.basket.length;i++)z.file('files/'+i,await s.basket[i].blob.arrayBuffer());
 z.file('project.json',JSON.stringify(j));return z.generateAsync({type:'blob',compression:'DEFLATE'})}
async function unpack(file){let z,j;try{z=await JSZip.loadAsync(await file.arrayBuffer());j=JSON.parse(await z.file('project.json').async('string'))}catch{throw Error('That is not a SitePack backup.')}
 for(const k of BLOBS)j[k]=j[k]?await z.file(k).async('blob'):null;
 j.basket=await Promise.all(j.basket.map(async f=>({name:f.name,blob:await z.file(f.path).async('blob')})));return j}
const idb=(mode,fn)=>new Promise((ok,no)=>{const o=indexedDB.open('sitepack',1);o.onupgradeneeded=()=>o.result.createObjectStore('s');o.onerror=()=>no(o.error);
 o.onsuccess=()=>{const d=o.result,t=d.transaction('s',mode),r=fn(t.objectStore('s'));t.oncomplete=()=>{d.close();ok(r.result)};t.onerror=t.onabort=()=>{d.close();no(t.error)}}});
let dirty=false,ready=false,saving=null,current=null,list=[],blank=null;
const clock=t=>new Date(t).toLocaleString('en-CA',{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'});
const newId=()=>'p:'+Date.now().toString(36)+Math.random().toString(36).slice(2,6);
const nameOf=id=>list.find(x=>x.id===id)?.name||'Project';
const put=(k,v)=>idb('readwrite',o=>o.put(v,k)),get=k=>idb('readonly',o=>o.get(k)),drop=k=>idb('readwrite',o=>o.delete(k));
function showList(){const s=$('prSel');s.textContent='';for(const x of list)s.add(new Option(x.name,x.id));s.value=current;$('prChip').textContent=nameOf(current)}
/* resolves false if the open project could not be saved */
async function autosave(){while(saving)await saving;if(!ready||!dirty)return true;dirty=false;const id=current;
 saving=(async()=>{try{const s=await collect();s.name=nameOf(id);await put(id,s);$('bkState').textContent='Auto-saved on this device '+clock(s.when);return true}
  catch(e){console.warn(e);dirty=true;$('bkState').textContent='Auto-save is not working. Save a backup file.';return false}})();
 const ok=await saving;saving=null;return ok}
for(const ev of['pointerup','change','input','keyup','click'])document.addEventListener(ev,e=>{if(!e.target.closest?.('#projects'))dirty=true},true);
setInterval(autosave,3000);document.addEventListener('visibilitychange',autosave);
const lock=on=>{for(const el of document.querySelectorAll('section,#tabs,#prChip'))el.inert=on};
/* show a stored project; a project that fails to load is never saved over */
async function open_(id){ready=false;current=id;showList();await put('current',id);const s=await get(id);await apply(s);dirty=false;ready=true;$('bkState').textContent=`Opened ${nameOf(id)}`}
async function leaveSafely(){if(!await autosave())throw Error('Could not save the open project, so nothing was changed. Save a backup file first.')}
const projectAction=fn=>guard(async(...a)=>{lock(true);try{await fn(...a)}finally{lock(false);showList()}});
async function create(name,state){const id=newId();state.name=name;state.when=Date.now();await put(id,state);list.push({id,name});await open_(id)}
const emptyState=()=>({...structuredClone(blank),model:empty(),basket:[]});
function askName(value,done){$('prConfirm').hidden=true;$('prNameRow').hidden=false;$('prName').value=value;$('prName').select();
 $('prOk').onclick=()=>{const v=$('prName').value.trim();if(!v)return;$('prNameRow').hidden=true;done(v)}}
$('prName').onkeydown=e=>{if(e.key==='Enter')$('prOk').click()};$('prCancel').onclick=()=>$('prNameRow').hidden=true;
$('prSel').onchange=projectAction(async()=>{const id=$('prSel').value;$('prNameRow').hidden=$('prConfirm').hidden=true;await leaveSafely();await open_(id)});
$('prNew').onclick=()=>askName('Project '+(list.length+1),projectAction(async name=>{await leaveSafely();await create(name,emptyState())}));
$('prRen').onclick=()=>askName(nameOf(current),projectAction(async name=>{list.find(x=>x.id===current).name=name;
 if(ready){dirty=true;await leaveSafely()}else{const s=await get(current);s.name=name;await put(current,s)}}));
$('prDel').onclick=()=>{$('prNameRow').hidden=true;$('prConfirm').hidden=false;$('prConfirm').dataset.id=current;$('prAsk').textContent=`Delete "${nameOf(current)}" and its saved work? This cannot be undone.`};
$('prNo').onclick=()=>$('prConfirm').hidden=true;
$('prYes').onclick=projectAction(async()=>{const id=$('prConfirm').dataset.id;$('prConfirm').hidden=true;ready=false;while(saving)await saving;
 await drop(id);list=list.filter(x=>x.id!==id);if(list.length)await open_(list[0].id);else await create('Project 1',emptyState());say('Project deleted.')});
$('bkSave').onclick=guard(async()=>{finishLine();const s=await collect();s.name=current?nameOf(current):'sitepack';const b=await pack(s);
 await saveFile(`${s.name.replace(/[^\w \-]/g,'').trim()||'sitepack'}-backup-${new Date().toLocaleDateString('en-CA')}.zip`,b)});
onFiles('bkOpen',async([f])=>{const s=await unpack(f);if(s.app!=='SitePack'||!s.model?.points)throw Error('That is not a SitePack backup.');
 if(!current){await apply(s);return say('Backup opened.')}
 lock(true);try{await leaveSafely();await create(s.name||f.name.replace(/\.zip$/i,''),s);say('Backup opened as a new project.')}finally{lock(false)}});
(async function boot(){if(!window.pdfjsLib||!window.PDFLib)return say('A library did not load. Check your connection and reload.');
 lock(true);try{
 blank={...await collect(),pdf:null,marks:{},scales:{},pageNum:1,zoom:1,pdfName:'markup',isExample:false,photo:null,photoOrig:null,phName:'photo'};
 await guard(sample)();
 try{const keys=await idb('readonly',o=>o.getAllKeys());
  for(const k of keys.filter(k=>String(k).startsWith('p:')))list.push({id:k,name:(await get(k)).name||'Project'});
  const old=keys.includes('auto')?await get('auto'):null;
  if(old){const id=newId();old.name='My project';await put(id,old);await drop('auto');list.push({id,name:old.name})}
  if(!list.length){const id=newId(),s=await collect();s.name='Example project';await put(id,s);list.push({id,name:s.name})}
  const last=await get('current');await open_(list.some(x=>x.id===last)?last:list[0].id)}
 catch(e){console.error(e);if(current){showList();$('bkState').textContent='Could not open that project. It has been left untouched. Choose or create another.'}
  else{$('projects').hidden=true;$('bkState').textContent='Projects are not available in this browser mode. Save backup files.'}}
 }finally{lock(false)}})();
