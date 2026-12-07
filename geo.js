/* ---------- geo core: model, parsers, writers ---------- */
const empty=()=>({points:[],lines:[],faces:[]});
const num=v=>{const n=parseFloat(v);return Number.isFinite(n)?n:NaN};
const xmlEsc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function addPt(m,x,y,z,code,id){x=num(x);y=num(y);if(isNaN(x)||isNaN(y))return;m.points.push({id:String(id??m.points.length+1),x,y,z:num(z)||0,code:code||''})}
const CRS={
 '26907':['NAD83 / UTM 7N',-141],'26908':['NAD83 / UTM 8N',-135],'26909':['NAD83 / UTM 9N',-129],'26910':['NAD83 / UTM 10N (Lower Mainland)',-123],'26911':['NAD83 / UTM 11N',-117],
 '3005':['NAD83 / BC Albers'],'4326':['WGS 84 lat/long'],'custom':['Custom PROJ string'],'local':['Local / assumed grid']};
function projDef(code,custom){if(code==='4326')return '+proj=longlat +datum=WGS84';if(code==='custom')return custom;if(code==='local')return null;
 if(code==='3005')return '+proj=aea +lat_0=45 +lon_0=-126 +lat_1=50 +lat_2=58.5 +x_0=1000000 +y_0=0 +ellps=GRS80 +towgs84=0,0,0 +units=m';
 return `+proj=utm +zone=${+code-26900} +ellps=GRS80 +towgs84=0,0,0 +units=m`}
function transform(m,from,to){if(!from||!to)throw Error('Set a real coordinate system first. A local grid has no position on the earth.');
 const f=proj4(from,to),T=(x,y)=>{const r=f.forward([x,y]);if(!isFinite(r[0])||!isFinite(r[1]))throw Error('Coordinates do not fit the selected coordinate system.');return r};
 const v=p=>{const r=T(p[0],p[1]);return [r[0],r[1],p[2]]};
 return {points:m.points.map(p=>{const r=T(p.x,p.y);return {...p,x:r[0],y:r[1]}}),lines:m.lines.map(l=>({...l,pts:l.pts.map(v)})),faces:m.faces.map(t=>t.map(v))}}

/* ----- text parsers ----- */
function parseCSV(text,order){const m=empty();const rows=text.split(/\r?\n/).filter(r=>r.trim()&&!/^\s*[#;]/.test(r));if(!rows.length)return m;
 const split=r=>(r.includes(',')?r.split(','):r.includes('\t')?r.split('\t'):r.trim().split(/\s+/)).map(s=>s.trim().replace(/^"|"$/g,''));
 let first=split(rows[0]),map=null,start=0;
 if(first.filter(c=>c!==''&&!isNaN(+c)).length<2){const h=first.map(s=>s.toLowerCase());const f=re=>h.findIndex(c=>re.test(c));
  map={id:f(/^(p|pt|point|id|name|number)/),x:f(/^(x|e$|east|lon)/),y:f(/^(y|n$|north|lat)/),z:f(/^(z|el|height|alt)/),c:f(/^(code|desc|d$|feature)/)};start=1;if(map.x<0||map.y<0)map=null}
 for(let i=start;i<rows.length;i++){const c=split(rows[i]);
  if(map){addPt(m,c[map.x],c[map.y],c[map.z],c[map.c],map.id>=0?c[map.id]:undefined);continue}
  let o=order;if(c.length<3)o='XY';
  if(o==='PNEZD')addPt(m,c[2],c[1],c[3],c.slice(4).join(' '),c[0]);
  else if(o==='PENZD')addPt(m,c[1],c[2],c[3],c.slice(4).join(' '),c[0]);
  else if(o==='NEZ')addPt(m,c[1],c[0],c[2],c[3]);
  else addPt(m,c[0],c[1],c[2],c[3])}
 return m}
function parseGeoJSON(text){const m=empty();const walk=(g,p)=>{if(!g)return;const code=p?.code||p?.name||p?.layer||'';const c=g.coordinates;const v=a=>[+a[0],+a[1],+a[2]||0];
  const line=(a,cl)=>m.lines.push({pts:a.map(v),closed:cl,code});const poly=r=>r.forEach(x=>line(x.slice(0,-1),true));
  if(g.type==='Point')addPt(m,c[0],c[1],c[2],code,p?.id);else if(g.type==='MultiPoint')c.forEach(a=>addPt(m,a[0],a[1],a[2],code));
  else if(g.type==='LineString')line(c,false);else if(g.type==='MultiLineString')c.forEach(a=>line(a,false));
  else if(g.type==='Polygon')poly(c);else if(g.type==='MultiPolygon')c.forEach(poly);else if(g.type==='GeometryCollection')g.geometries.forEach(x=>walk(x,p))};
 const j=JSON.parse(text);(j.features||[j]).forEach(f=>f.type==='Feature'?walk(f.geometry,{id:f.id,...f.properties}):walk(f));return m}
const xml=t=>{const d=new DOMParser().parseFromString(t,'application/xml');if(d.getElementsByTagName('parsererror').length)throw Error('That XML file is damaged or incomplete.');return d};
const tags=(n,t)=>[...n.getElementsByTagNameNS('*',t)];
const txt=(n,t)=>tags(n,t)[0]?.textContent.trim()||'';
function parseKML(t){const m=empty();for(const pm of tags(xml(t),'Placemark')){const name=txt(pm,'name');
  for(const c of tags(pm,'coordinates')){const a=c.textContent.trim().split(/\s+/).map(s=>s.split(',').map(Number));const k=c.parentNode.localName;
   if(k==='Point')addPt(m,a[0][0],a[0][1],a[0][2],name);else{const closed=k==='LinearRing';if(closed)a.pop();m.lines.push({pts:a.map(p=>[p[0],p[1],p[2]||0]),closed,code:name})}}}return m}
function parseGPX(t){const m=empty(),d=xml(t),v=n=>[+n.getAttribute('lon'),+n.getAttribute('lat'),+txt(n,'ele')||0];
 tags(d,'wpt').forEach(w=>{const p=v(w);addPt(m,...p,txt(w,'name'))});
 [...tags(d,'trkseg'),...tags(d,'rte')].forEach(s=>{const pts=[...tags(s,'trkpt'),...tags(s,'rtept')].map(v);if(pts.length>1)m.lines.push({pts,closed:false,code:'track'})});return m}
function parseLandXML(t){const m=empty(),d=xml(t),nez=s=>{const a=s.trim().split(/\s+/).map(Number);return [a[1],a[0],a[2]||0]};
 tags(d,'CgPoint').forEach(c=>{if(c.textContent.trim()){const p=nez(c.textContent);addPt(m,...p,c.getAttribute('code')||c.getAttribute('desc'),c.getAttribute('name')||undefined)}});
 tags(d,'Surface').forEach(s=>{const P={};tags(s,'P').forEach(p=>P[p.getAttribute('id')]=nez(p.textContent));
  tags(s,'F').forEach(f=>{if(f.getAttribute('i')==='1')return;const t=f.textContent.trim().split(/\s+/).map(i=>P[i]);if(t.length===3&&t.every(Boolean))m.faces.push(t)});
  tags(s,'Breakline').forEach(b=>{const a=txt(b,'PntList3D').split(/\s+/).map(Number),pts=[];for(let i=0;i+2<a.length;i+=3)pts.push([a[i+1],a[i],a[i+2]]);if(pts.length>1)m.lines.push({pts,closed:false,code:'breakline'})})});return m}
function parseDXF(t){const L=t.split(/\r?\n/),m=empty(),ents=[];let cur=null,inEnt=false;
 for(let i=0;i+1<L.length;i+=2){const c=+L[i],v=L[i+1].trim();
  if(c===0){if(v==='SECTION'){inEnt=L[i+3]?.trim()==='ENTITIES';continue}if(v==='ENDSEC'){inEnt=false;cur=null;continue}if(inEnt){cur={type:v,g:[]};ents.push(cur)}}else if(cur)cur.g.push([c,v])}
 const g=(e,c,d=0)=>{const f=e.g.find(a=>a[0]===c);return f?+f[1]:d},s=(e,c)=>e.g.find(a=>a[0]===c)?.[1]||'',P=(e,k)=>[g(e,10+k),g(e,20+k),g(e,30+k)];
 let poly=null,skipped=0;
 for(const e of ents){const lay=s(e,8);
  if(e.type==='POINT')addPt(m,...P(e,0),lay);
  else if(e.type==='LINE')m.lines.push({pts:[P(e,0),P(e,1)],closed:false,code:lay});
  else if(e.type==='LWPOLYLINE'){const z=g(e,38),pts=[];let x;for(const[c,v]of e.g){if(c===10)x=+v;if(c===20)pts.push([x,+v,z])}m.lines.push({pts,closed:!!(g(e,70)&1),code:lay})}
  else if(e.type==='POLYLINE'){if(g(e,70)&80){skipped++;poly=null}else poly={pts:[],closed:!!(g(e,70)&1),code:lay}}
  else if(e.type==='VERTEX'){poly?.pts.push(P(e,0))}
  else if(e.type==='SEQEND'){if(poly)m.lines.push(poly);poly=null}
  else if(e.type==='3DFACE'){const a=P(e,0),b=P(e,1),c=P(e,2),d=P(e,3);m.faces.push([a,b,c]);if(d.join()!==c.join())m.faces.push([a,c,d])}
  else skipped++}
 m.skipped=skipped;return m}
function parseOBJ(t){const V=[],m=empty(),used=new Set();for(const r of t.split(/\r?\n/)){const a=r.trim().split(/\s+/);
  if(a[0]==='v')V.push([+a[1],+a[2],+a[3]||0]);else if(a[0]==='f'||a[0]==='l'){const i=a.slice(1).map(s=>{let n=parseInt(s);n=n<0?V.length+n:n-1;used.add(n);return n}).filter(n=>V[n]);
   if(a[0]==='l')m.lines.push({pts:i.map(n=>V[n]),closed:false,code:''});else for(let k=1;k+1<i.length;k++)m.faces.push([V[i[0]],V[i[k]],V[i[k+1]]])}}
 V.forEach((v,i)=>{if(!used.has(i))addPt(m,...v)});return m}
function parseSTL(buf){const m=empty(),dv=new DataView(buf);
 if(buf.byteLength>84&&84+dv.getUint32(80,true)*50===buf.byteLength){const n=dv.getUint32(80,true);for(let i=0;i<n;i++){const o=84+i*50+12;m.faces.push([0,1,2].map(k=>[0,1,2].map(j=>dv.getFloat32(o+k*12+j*4,true))))}return m}
 const v=[...new TextDecoder().decode(buf).matchAll(/vertex\s+(\S+)\s+(\S+)\s+(\S+)/g)].map(a=>[+a[1],+a[2],+a[3]]);for(let i=0;i+2<v.length;i+=3)m.faces.push([v[i],v[i+1],v[i+2]]);return m}
function parsePLY(t){const m=empty(),L=t.split(/\r?\n/);if(!/format ascii/.test(t.slice(0,300)))throw Error('This PLY is binary. Save it as ASCII PLY and open it again.');
 let nv=0,nf=0,i=0;for(;i<L.length&&L[i]!=='end_header';i++){const a=L[i].split(' ');if(a[0]==='element'){if(a[1]==='vertex')nv=+a[2];if(a[1]==='face')nf=+a[2]}}i++;
 const V=L.slice(i,i+nv).map(r=>r.trim().split(/\s+/).slice(0,3).map(Number));
 if(!nf)V.forEach(v=>addPt(m,...v));else L.slice(i+nv,i+nv+nf).forEach(r=>{const a=r.trim().split(/\s+/).map(Number);for(let k=2;k<a[0];k++)m.faces.push([V[a[1]],V[a[k]],V[a[k+1]]])});return m}
const CAP=100000;
function parseLAS(buf){const d=new DataView(buf),m=empty();if(new TextDecoder().decode(buf.slice(0,4))!=='LASF')throw Error('Not a LAS file.');
 if(d.getUint8(104)&128)throw Error('This is compressed LAZ. Decompress it to LAS first.');
 const off=d.getUint32(96,true),len=d.getUint16(105,true);let n=d.getUint32(107,true);if(!n&&d.getUint8(25)>=4)n=Number(d.getBigUint64(247,true));
 const s=[0,1,2].map(i=>d.getFloat64(131+i*8,true)),o=[0,1,2].map(i=>d.getFloat64(155+i*8,true)),step=Math.max(1,Math.ceil(n/CAP)),fmt=d.getUint8(104);
 for(let i=0;i<n;i+=step){const p=off+i*len;if(p+len>buf.byteLength)break;const c=[0,1,2].map(k=>d.getInt32(p+k*4,true)*s[k]+o[k]);addPt(m,...c,'class '+(fmt>=6?d.getUint8(p+16):d.getUint8(p+15)&31))}
 if(step>1)m.note=`Thinned from ${n.toLocaleString()} points (every ${step}th kept).`;return m}
function gridPoints(w,h,get,xy,nodata){const m=empty(),step=Math.max(1,Math.ceil(Math.sqrt(w*h/20000)));
 for(let r=0;r<h;r+=step)for(let c=0;c<w;c+=step){const z=get(c,r);if(z===nodata||!isFinite(z))continue;const[x,y]=xy(c,r);addPt(m,x,y,z,'dem')}
 if(step>1)m.note=`Grid thinned to every ${step}th cell.`;return m}
function parseASC(t){const a=t.trim().split(/\s+/),h={};let i=0;while(isNaN(+a[i])){h[a[i].toLowerCase()]=+a[i+1];i+=2}
 const{ncols:w,nrows:ht,cellsize:cs}=h;if(!w||!ht||!cs)throw Error('ASCII grid header needs ncols, nrows and cellsize.');
 const x0=h.xllcenter??h.xllcorner+cs/2,y0=h.yllcenter??h.yllcorner+cs/2;
 return gridPoints(w,ht,(c,r)=>+a[i+r*w+c],(c,r)=>[x0+c*cs,y0+(ht-1-r)*cs],h.nodata_value)}
async function parseTIFF(buf){const im=await(await GeoTIFF.fromArrayBuffer(buf)).getImage(),w=im.getWidth(),h=im.getHeight();
 if(w*h>25e6)throw Error('That GeoTIFF is too large for the browser. Clip it to the site first.');
 const r=(await im.readRasters({samples:[0]}))[0],o=im.getOrigin(),s=im.getResolution(),nd=im.getGDALNoData();
 return gridPoints(w,h,(c,y)=>r[y*w+c],(c,y)=>[o[0]+(c+.5)*s[0],o[1]+(y+.5)*s[1]],nd??undefined)}
function parseSHP(buf,dbf){const m=empty(),d=new DataView(buf),names=dbf?readDBF(dbf):[];let o=100,rec=0;
 while(o+8<=buf.byteLength){const len=d.getInt32(o+4)*2,s=o+8,t=d.getInt32(s,true),code=names[rec++]||'',f=x=>d.getFloat64(x,true);o=s+len;
  const kind=t%10,hasZ=t>10&&t<20;
  if(kind===1)addPt(m,f(s+4),f(s+12),hasZ?f(s+20):0,code);
  else if(kind===3||kind===5){const np=d.getInt32(s+36,true),n=d.getInt32(s+40,true),parts=[];for(let i=0;i<np;i++)parts.push(d.getInt32(s+44+i*4,true));
   const xy=s+44+np*4,z=xy+n*16+16;parts.forEach((a,i)=>{const b=parts[i+1]??n,pts=[];for(let k=a;k<b;k++)pts.push([f(xy+k*16),f(xy+k*16+8),hasZ?f(z+k*8):0]);if(kind===5)pts.pop();m.lines.push({pts,closed:kind===5,code})})}
  else if(kind===8){const n=d.getInt32(s+36,true),z=s+40+n*16+16;for(let k=0;k<n;k++)addPt(m,f(s+40+k*16),f(s+48+k*16),hasZ?f(z+k*8):0,code)}}
 return m}
function readDBF(b){const d=new DataView(b),n=d.getUint32(4,true),hl=d.getUint16(8,true),rl=d.getUint16(10,true),u=new Uint8Array(b),td=new TextDecoder();
 let off=1,field=null;for(let p=32;p+32<hl&&u[p]!==13;p+=32){const name=td.decode(u.slice(p,p+11)).replace(/\0/g,'').toLowerCase(),len=u[p+16];if(!field||/code|name|layer|desc/.test(name))field={off,len};off+=len}
 const out=[];if(field)for(let i=0;i<n;i++){const s=hl+i*rl+field.off;out.push(td.decode(u.slice(s,s+field.len)).trim())}return out}
const merge=(a,b)=>{for(const k of['points','lines','faces'])for(const v of b[k])a[k].push(v);return a};
async function readGeo(file,order){const ext=file.name.toLowerCase().split('.').pop();const t=()=>file.text(),b=()=>file.arrayBuffer();
 if(['csv','txt','xyz','pts','pnt','asc'].includes(ext)){const s=await t();return /^\s*ncols/i.test(s)?parseASC(s):parseCSV(s,ext==='xyz'||ext==='pts'?'XYZ':order)}
 if(ext==='geojson'||ext==='json')return parseGeoJSON(await t());
 if(ext==='kml')return parseKML(await t());if(ext==='gpx')return parseGPX(await t());
 if(ext==='xml'||ext==='landxml')return parseLandXML(await t());
 if(ext==='dxf')return parseDXF(await t());if(ext==='obj')return parseOBJ(await t());
 if(ext==='stl')return parseSTL(await b());if(ext==='ply')return parsePLY(await t());if(ext==='las')return parseLAS(await b());
 if(ext==='tif'||ext==='tiff')return parseTIFF(await b());
 if(ext==='shp')return parseSHP(await b());
 if(ext==='kmz'||ext==='zip'){const z=await JSZip.loadAsync(await b()),all=Object.values(z.files).filter(f=>!f.dir),by=e=>all.filter(f=>f.name.toLowerCase().endsWith(e));
  const m=empty();for(const f of by('.kml'))merge(m,parseKML(await f.async('string')));
  for(const f of by('.shp')){const base=f.name.slice(0,-4).toLowerCase(),dbf=all.find(x=>x.name.toLowerCase()===base+'.dbf');merge(m,parseSHP(await f.async('arraybuffer'),dbf&&await dbf.async('arraybuffer')))}
  return m}
 if(ext==='dwg')throw Error('DWG is a closed Autodesk format. In your CAD program, Save As DXF, then open that.');
 if(ext==='laz')throw Error('LAZ is compressed. Decompress it to LAS first.');
 throw Error(`.${ext} files are not supported. See the format list below.`)}

/* ----- surface ----- */
function buildTIN(points,maxEdge){if(points.length<3)return[];const d=Delaunator.from(points,p=>p.x,p=>p.y),T=[],t=d.triangles;
 for(let i=0;i<t.length;i+=3){const tri=[0,1,2].map(k=>{const p=points[t[i+k]];return[p.x,p.y,p.z]});
  if(maxEdge>0&&tri.some((a,k)=>{const b=tri[(k+1)%3];return Math.hypot(a[0]-b[0],a[1]-b[1])>maxEdge}))continue;T.push(tri)}return T}
function contours(tris,step){const out=[];if(!(step>0))return out;for(const t of tris){const zs=t.map(p=>p[2]),lo=Math.min(...zs),hi=Math.max(...zs);
  for(let n=Math.ceil(lo/step);n*step<=hi&&out.length<60000;n++){const z=n*step,s=[];
   for(let k=0;k<3;k++){const a=t[k],b=t[(k+1)%3];if((a[2]<z)!==(b[2]<z)){const f=(z-a[2])/(b[2]-a[2]);s.push([a[0]+(b[0]-a[0])*f,a[1]+(b[1]-a[1])*f,z])}}
   if(s.length===2)out.push({pts:s,closed:false,code:'contour_'+(+z.toFixed(3)),major:n%5===0})}}return out}
/* exact prism volumes above and below a flat elevation */
function volumes(tris,ref){let cut=0,fill=0,area=0;
 const area2=(a,b,c)=>Math.abs((b[0]-a[0])*(c[1]-a[1])-(c[0]-a[0])*(b[1]-a[1]))/2;
 for(const t of tris){const A=area2(...t);area+=A;const v=t.map(p=>[p[0],p[1],p[2]-ref]),net=A*(v[0][2]+v[1][2]+v[2][2])/3;
  const above=v.filter(p=>p[2]>0).length;let pos;
  if(above===0)pos=0;else if(above===3)pos=net;else{const lone=v.findIndex(p=>(p[2]>0)===(above===1)),a=v[lone],b=v[(lone+1)%3],c=v[(lone+2)%3];
   const cross=q=>{const f=a[2]/(a[2]-q[2]);return[a[0]+(q[0]-a[0])*f,a[1]+(q[1]-a[1])*f,0]};const tip=area2(a,cross(b),cross(c))*a[2]/3;pos=above===1?tip:net-tip}
  cut+=pos;fill+=pos-net}return{cut,fill,area}}

/* ----- writers ----- */
const f3=n=>(+n).toFixed(Math.abs(n)<=180?8:3);
const q=s=>{s=String(s);if(/^[=+\-@]/.test(s)&&isNaN(+s))s="'"+s;return /[",\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s};
const wCSV=m=>'Point,Northing,Easting,Elevation,Description\n'+m.points.map(p=>[q(p.id),f3(p.y),f3(p.x),p.z.toFixed(3),q(p.code)].join(',')).join('\n')+'\n';
const wXYZ=m=>m.points.map(p=>`${f3(p.x)} ${f3(p.y)} ${p.z.toFixed(3)}`).join('\n')+'\n';
function wGeoJSON(m){const F=(g,p)=>({type:'Feature',properties:p,geometry:g});return JSON.stringify({type:'FeatureCollection',features:[
 ...m.points.map(p=>F({type:'Point',coordinates:[p.x,p.y,p.z]},{id:p.id,code:p.code})),
 ...m.lines.map(l=>F(l.closed?{type:'Polygon',coordinates:[[...l.pts,l.pts[0]]]}:{type:'LineString',coordinates:l.pts},{code:l.code})),
 ...m.faces.map(t=>F({type:'Polygon',coordinates:[[...t,t[0]]]},{code:'face'}))]})}
function wKML(m){const c=a=>a.map(p=>p.join(',')).join(' '),pm=(n,g)=>`<Placemark><name>${xmlEsc(n)}</name>${g}</Placemark>`,am='<altitudeMode>clampToGround</altitudeMode>';
 return `<?xml version="1.0" encoding="UTF-8"?><kml xmlns="http://www.opengis.net/kml/2.2"><Document>`+m.points.map(p=>pm(`${p.id} ${p.code}`,`<Point>${am}<coordinates>${p.x},${p.y},${p.z}</coordinates></Point>`)).join('')+
 m.lines.map(l=>pm(l.code,`<LineString>${am}<coordinates>${c(l.closed?[...l.pts,l.pts[0]]:l.pts)}</coordinates></LineString>`)).join('')+
 m.faces.map(t=>pm('face',`<Polygon>${am}<outerBoundaryIs><LinearRing><coordinates>${c([...t,t[0]])}</coordinates></LinearRing></outerBoundaryIs></Polygon>`)).join('')+`</Document></kml>`}
const wGPX=m=>`<?xml version="1.0" encoding="UTF-8"?><gpx version="1.1" creator="SitePack" xmlns="http://www.topografix.com/GPX/1/1">`+
 m.points.map(p=>`<wpt lat="${p.y}" lon="${p.x}"><ele>${p.z}</ele><name>${xmlEsc(p.id+' '+p.code)}</name></wpt>`).join('')+
 m.lines.map(l=>`<trk><name>${xmlEsc(l.code)}</name><trkseg>${(l.closed?[...l.pts,l.pts[0]]:l.pts).map(p=>`<trkpt lat="${p[1]}" lon="${p[0]}"><ele>${p[2]}</ele></trkpt>`).join('')}</trkseg></trk>`).join('')+`</gpx>`;
function wDXF(m){const o=[],g=(...a)=>{for(let i=0;i<a.length;i+=2)o.push(a[i],a[i+1])},lay=s=>String(s||'0').replace(/[^A-Za-z0-9_\-]/g,'_').slice(0,31),P=(p,k=0)=>g(10+k,p[0],20+k,p[1],30+k,p[2]);
 g(0,'SECTION',2,'ENTITIES');
 m.points.forEach(p=>{g(0,'POINT',8,lay(p.code||'POINTS'));P([p.x,p.y,p.z]);g(0,'TEXT',8,'LABELS');P([p.x+.3,p.y+.3,p.z]);g(40,.5,1,`${p.id} ${p.z.toFixed(2)} ${p.code}`.replace(/[\r\n]/g,' '))});
 m.lines.forEach(l=>{const n=lay(l.code);g(0,'POLYLINE',8,n,66,1,10,0,20,0,30,0,70,l.closed?9:8);l.pts.forEach(p=>{g(0,'VERTEX',8,n);P(p);g(70,32)});g(0,'SEQEND',8,n)});
 m.faces.forEach(t=>{g(0,'3DFACE',8,'SURFACE');[t[0],t[1],t[2],t[2]].forEach(P)});
 g(0,'ENDSEC',0,'EOF');return o.join('\n')+'\n'}
function indexed(tris){const V=[],map=new Map(),F=tris.map(t=>t.map(p=>{const k=p.join();let i=map.get(k);if(i===undefined){i=V.push(p)-1;map.set(k,i)}return i}));return{V,F}}
function wLandXML(m,tris){const{V,F}=indexed(tris),nez=p=>`${p[1]} ${p[0]} ${p[2]}`;
 return `<?xml version="1.0" encoding="UTF-8"?><LandXML xmlns="http://www.landxml.org/schema/LandXML-1.2" version="1.2"><Units><Metric areaUnit="squareMeter" linearUnit="meter" volumeUnit="cubicMeter" temperatureUnit="celsius" pressureUnit="HPA"/></Units><CgPoints>`+
 m.points.map(p=>`<CgPoint name="${xmlEsc(p.id)}" code="${xmlEsc(p.code)}">${nez([p.x,p.y,p.z])}</CgPoint>`).join('')+`</CgPoints>`+
 (F.length?`<Surfaces><Surface name="Surface"><SourceData><Breaklines>${m.lines.map(l=>`<Breakline brkType="standard"><PntList3D>${(l.closed?[...l.pts,l.pts[0]]:l.pts).map(nez).join(' ')}</PntList3D></Breakline>`).join('')}</Breaklines></SourceData><Definition surfType="TIN"><Pnts>${V.map((p,i)=>`<P id="${i+1}">${nez(p)}</P>`).join('')}</Pnts><Faces>${F.map(f=>`<F>${f.map(i=>i+1).join(' ')}</F>`).join('')}</Faces></Definition></Surface></Surfaces>`:'')+`</LandXML>`}
/* mesh formats are shifted to a local origin: STL floats cannot hold UTM values */
function origin(m){let x=Infinity,y=Infinity;const s=(a,b)=>{x=Math.min(x,a);y=Math.min(y,b)};m.points.forEach(p=>s(p.x,p.y));m.lines.forEach(l=>l.pts.forEach(p=>s(...p)));m.faces.forEach(t=>t.forEach(p=>s(...p)));return isFinite(x)?[Math.floor(x),Math.floor(y)]:[0,0]}
function wOBJ(m,tris){const o=origin(m),{V,F}=indexed(tris),r=p=>`v ${(p[0]-o[0]).toFixed(4)} ${(p[1]-o[1]).toFixed(4)} ${p[2].toFixed(4)}`;let n=V.length;
 const out=[`# Z up. Add ${o[0]} to X and ${o[1]} to Y for grid coordinates`,...V.map(r),...F.map(f=>'f '+f.map(i=>i+1).join(' '))];
 m.lines.forEach(l=>{const pts=l.closed?[...l.pts,l.pts[0]]:l.pts;pts.forEach(p=>out.push(r(p)));out.push('l '+pts.map(()=>++n).join(' '))});return out.join('\n')+'\n'}
function wPLY(m,tris){const o=origin(m),{V,F}=indexed(tris),vs=tris.length?V:m.points.map(p=>[p.x,p.y,p.z]);
 return ['ply','format ascii 1.0',`comment origin ${o[0]} ${o[1]}`,'element vertex '+vs.length,'property float x','property float y','property float z','element face '+F.length,'property list uchar int vertex_indices','end_header',
 ...vs.map(p=>`${(p[0]-o[0]).toFixed(4)} ${(p[1]-o[1]).toFixed(4)} ${p[2].toFixed(4)}`),...F.map(f=>'3 '+f.join(' '))].join('\n')+'\n'}
function wSTL(m,tris){const o=origin(m),b=new ArrayBuffer(84+tris.length*50),d=new DataView(b);d.setUint32(80,tris.length,true);
 tris.forEach((t,i)=>{const u=[0,1,2].map(k=>t[1][k]-t[0][k]),v=[0,1,2].map(k=>t[2][k]-t[0][k]),n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]],l=Math.hypot(...n)||1;
  [n.map(c=>c/l),...t.map(p=>[p[0]-o[0],p[1]-o[1],p[2]])].forEach((p,k)=>p.forEach((c,j)=>d.setFloat32(84+i*50+k*12+j*4,c,true)))});return b}
function wLAS(m){const P=m.points,b=new ArrayBuffer(227+P.length*20),d=new DataView(b),u=new Uint8Array(b),o=origin(m),str=(p,s)=>[...s].forEach((c,i)=>u[p+i]=c.charCodeAt(0));
 str(0,'LASF');d.setUint8(24,1);d.setUint8(25,2);str(58,'SitePack');d.setUint16(94,227,true);d.setUint32(96,227,true);d.setUint16(105,20,true);d.setUint32(107,P.length,true);d.setUint32(111,P.length,true);
 [.001,.001,.001,o[0],o[1],0].forEach((v,i)=>d.setFloat64(131+i*8,v,true));
 const mm=[1,2,3].flatMap(()=>[-Infinity,Infinity]);P.forEach((p,i)=>{[p.x,p.y,p.z].forEach((v,k)=>{mm[k*2]=Math.max(mm[k*2],v);mm[k*2+1]=Math.min(mm[k*2+1],v);d.setInt32(227+i*20+k*4,Math.round((v-[o[0],o[1],0][k])*1000),true)});d.setUint8(227+i*20+14,9)});
 mm.forEach((v,i)=>d.setFloat64(179+i*8,v,true));return b}
function wASC(tris){if(!tris.length)throw Error('A grid needs a surface (3 or more points).');let a=Infinity,b=Infinity,c=-Infinity,e=-Infinity;tris.forEach(t=>t.forEach(p=>{a=Math.min(a,p[0]);b=Math.min(b,p[1]);c=Math.max(c,p[0]);e=Math.max(e,p[1])}));
 const cs=+(Math.max(c-a,e-b)/400).toPrecision(2),w=Math.ceil((c-a)/cs),h=Math.ceil((e-b)/cs),G=new Float64Array(w*h).fill(-9999);
 for(const[p,r,s]of tris){const den=(r[1]-s[1])*(p[0]-s[0])+(s[0]-r[0])*(p[1]-s[1]);if(!den)continue;
  const xs=[p[0],r[0],s[0]],ys=[p[1],r[1],s[1]];for(let j=Math.max(0,Math.floor((Math.min(...ys)-b)/cs));j<h&&j<=(Math.max(...ys)-b)/cs;j++)for(let i=Math.max(0,Math.floor((Math.min(...xs)-a)/cs));i<w&&i<=(Math.max(...xs)-a)/cs;i++){
   const x=a+(i+.5)*cs,y=b+(j+.5)*cs,l1=((r[1]-s[1])*(x-s[0])+(s[0]-r[0])*(y-s[1]))/den,l2=((s[1]-p[1])*(x-s[0])+(p[0]-s[0])*(y-s[1]))/den,l3=1-l1-l2;
   if(l1>=-1e-9&&l2>=-1e-9&&l3>=-1e-9)G[(h-1-j)*w+i]=l1*p[2]+l2*r[2]+l3*s[2]}}
 const rows=[];for(let j=0;j<h;j++)rows.push(Array.from(G.subarray(j*w,(j+1)*w),v=>v===-9999?-9999:v.toFixed(3)).join(' '));
 return `ncols ${w}\nnrows ${h}\nxllcorner ${a}\nyllcorner ${b}\ncellsize ${cs}\nNODATA_value -9999\n${rows.join('\n')}\n`}
function wShapes(recs,type){const bodies=recs.map(r=>{if(type===11){const b=new DataView(new ArrayBuffer(36));b.setInt32(0,11,true);r.pts[0].forEach((v,i)=>b.setFloat64(4+i*8,v,true));return b}
  const n=r.pts.length,b=new DataView(new ArrayBuffer(48+n*16+16+n*8+16+n*8));b.setInt32(0,13,true);const xs=r.pts.map(p=>p[0]),ys=r.pts.map(p=>p[1]),zs=r.pts.map(p=>p[2]),mn=a=>a.reduce((x,y)=>Math.min(x,y)),mx=a=>a.reduce((x,y)=>Math.max(x,y));
  [mn(xs),mn(ys),mx(xs),mx(ys)].forEach((v,i)=>b.setFloat64(4+i*8,v,true));b.setInt32(36,1,true);b.setInt32(40,n,true);
  let o=48;r.pts.forEach(p=>{b.setFloat64(o,p[0],true);b.setFloat64(o+8,p[1],true);o+=16});b.setFloat64(o,mn(zs),true);b.setFloat64(o+8,mx(zs),true);o+=16;zs.forEach(z=>{b.setFloat64(o,z,true);o+=8});return b});
 const bb=[Infinity,Infinity,-Infinity,-Infinity,Infinity,-Infinity];recs.forEach(r=>r.pts.forEach(p=>{bb[0]=Math.min(bb[0],p[0]);bb[1]=Math.min(bb[1],p[1]);bb[2]=Math.max(bb[2],p[0]);bb[3]=Math.max(bb[3],p[1]);bb[4]=Math.min(bb[4],p[2]);bb[5]=Math.max(bb[5],p[2])}));
 const total=100+bodies.reduce((s,b)=>s+8+b.byteLength,0),shp=new Uint8Array(total),shx=new Uint8Array(100+recs.length*8),head=(u,len)=>{const d=new DataView(u.buffer);d.setInt32(0,9994);d.setInt32(24,len/2);d.setInt32(28,1000,true);d.setInt32(32,type,true);bb.forEach((v,i)=>d.setFloat64(36+i*8,v,true))};
 head(shp,total);head(shx,shx.length);let o=100;bodies.forEach((b,i)=>{const d=new DataView(shp.buffer),x=new DataView(shx.buffer);d.setInt32(o,i+1);d.setInt32(o+4,b.byteLength/2);shp.set(new Uint8Array(b.buffer),o+8);x.setInt32(100+i*8,o/2);x.setInt32(104+i*8,b.byteLength/2);o+=8+b.byteLength});
 return{shp,shx,dbf:wDBF(recs)}}
function wDBF(recs){const F=[['ID',20],['CODE',64]],rl=1+84,hl=32+F.length*32+1,u=new Uint8Array(hl+recs.length*rl+1),d=new DataView(u.buffer),enc=new TextEncoder();
 u[0]=3;u[1]=126;u[2]=1;u[3]=1;d.setUint32(4,recs.length,true);d.setUint16(8,hl,true);d.setUint16(10,rl,true);F.forEach(([n,l],i)=>{u.set(enc.encode(n),32+i*32);u[43+i*32]=67;u[48+i*32]=l});u[hl-1]=13;u.fill(32,hl);
 recs.forEach((r,i)=>{const s=hl+i*rl+1;u.set(enc.encode(String(r.id)).slice(0,20),s);u.set(enc.encode(r.code).slice(0,64),s+20)});u[u.length-1]=26;return u}
function wkt(code){const gcs='GEOGCS["GCS_North_American_1983",DATUM["D_North_American_1983",SPHEROID["GRS_1980",6378137,298.257222101]],PRIMEM["Greenwich",0],UNIT["Degree",0.0174532925199433]]';
 if(code==='4326')return 'GEOGCS["GCS_WGS_1984",DATUM["D_WGS_1984",SPHEROID["WGS_1984",6378137,298.257223563]],PRIMEM["Greenwich",0],UNIT["Degree",0.0174532925199433]]';
 const P=(n,v)=>`PARAMETER["${n}",${v}]`;
 if(code==='3005')return `PROJCS["NAD_1983_BC_Environment_Albers",${gcs},PROJECTION["Albers"],${P('False_Easting',1000000)},${P('False_Northing',0)},${P('Central_Meridian',-126)},${P('Standard_Parallel_1',50)},${P('Standard_Parallel_2',58.5)},${P('Latitude_Of_Origin',45)},UNIT["Meter",1]]`;
 if(/^269/.test(code))return `PROJCS["NAD_1983_UTM_Zone_${+code-26900}N",${gcs},PROJECTION["Transverse_Mercator"],${P('False_Easting',500000)},${P('False_Northing',0)},${P('Central_Meridian',CRS[code][1])},${P('Scale_Factor',.9996)},${P('Latitude_Of_Origin',0)},UNIT["Meter",1]]`;
 return ''}

