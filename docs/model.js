(function(){
var D=document,mode='real',day=0,idx=null,dcache={},mlayer=null,rng=null,curLines=null,curPr=null,timer=null;
var NL=16;
var NOTE0='تقدير من نموذج Copernicus (دقة ~4 كم) — ليس قياساً حقيقياً';
function noteText(){
if(!rng)return NOTE0;
var pc=Math.max(1,Math.round((Math.pow(10,(rng[1]-rng[0])/NL)-1)*100));
return NOTE0+' — كل خط رفيع ≈ تغيّر '+pc+'٪ في التركيز';
}
var st=D.createElement('style');
st.textContent='#mpanel{bottom:88px;left:50%;transform:translateX(-50%);width:calc(100vw - 16px);max-width:560px;box-sizing:border-box;display:none;direction:rtl;text-align:center}#mpanel button{border:0;border-radius:8px;padding:7px 10px;margin:2px;font-size:13px;background:#e5e7eb;color:#111}#mpanel button.on{background:#0b63d6;color:#fff}#mdays{display:flex;direction:ltr;gap:3px;justify-content:center;margin-top:4px}#mdays button{flex:1;min-width:0;margin:0;padding:7px 2px;font-size:12px}#mbar{height:10px;border-radius:4px;margin:6px auto 0;width:180px}#mnums{display:flex;justify-content:space-between;direction:ltr;font-size:11px;width:180px;margin:2px auto 0}#mnote{font-size:11px;color:#555;margin-top:4px}';
D.head.appendChild(st);
var p=D.createElement('div');p.id='mpanel';p.className='box';
p.innerHTML='<div><button id="mReal">📡 قياسات حقيقية</button><button id="mMod">🔮 تقدير النموذج</button></div><div id="mdays"></div><div id="mleg"><div id="mbar"></div><div id="mnums"></div></div><div id="mnote"></div>';
D.body.appendChild(p);

function mx(lon){return (lon+180)/360;}
function my(lat){var s=Math.sin(lat*Math.PI/180);s=Math.max(-0.9999,Math.min(0.9999,s));return 0.5-Math.log((1+s)/(1-s))/(4*Math.PI);}
function chlOn(){return !!(window.chlLayer&&map.hasLayer(chlLayer));}
function isBtn(id){var b=D.getElementById(id);return !!(b&&b.className==='on');}
function other(){return !!((window.TEMP&&TEMP.isOn())||isBtn('fbCur')||isBtn('fbWav'));}

function calcRange(pr){
var b=pr.bnd,bd=map.getBounds(),v=[];
var la0=Math.max(b.minLat,bd.getSouth()),la1=Math.min(b.maxLat,bd.getNorth());
var lo0=Math.max(b.minLon,bd.getWest()),lo1=Math.min(b.maxLon,bd.getEast());
if(la1>la0&&lo1>lo0){
for(var r=0;r<pr.ny;r++){
var la=b.maxLat-r/(pr.ny-1)*(b.maxLat-b.minLat);
if(la<la0||la>la1)continue;
for(var c=0;c<pr.nx;c++){
var ln=b.minLon+c/(pr.nx-1)*(b.maxLon-b.minLon);
if(ln<lo0||ln>lo1)continue;
var g=pr.grid[r*pr.nx+c];
if(g===g)v.push(g);
}}}
if(v.length<30)return [LMIN,LMAX];
v.sort(function(x,y){return x-y;});
var a=v[Math.floor(v.length*0.03)],z=v[Math.floor(v.length*0.97)];
if(z-a<0.25){var mid=(a+z)/2;a=mid-0.125;z=mid+0.125;}
return [a,z];
}

var ex=0,ey=0;
function edge(e,c,r,a,b2,c2,d,L0){
if(e===0){ex=c+(L0-a)/(b2-a);ey=r;}
else if(e===1){ex=c+1;ey=r+(L0-b2)/(c2-b2);}
else if(e===2){ex=c+(L0-d)/(c2-d);ey=r+1;}
else{ex=c;ey=r+(L0-a)/(d-a);}
}

function buildLines(pr,rg){
var g=pr.grid,nx=pr.nx,ny=pr.ny,b=pr.bnd,dLon=b.maxLon-b.minLon,dLat=b.maxLat-b.minLat;
var rowY=new Float64Array(ny);
for(var r0=0;r0<ny;r0++)rowY[r0]=my(b.maxLat-r0/(ny-1)*dLat);
var TB=[null,[3,2],[2,1],[3,1],[0,1],[3,0,2,1],[0,2],[3,0],[3,0],[0,2],[0,1,3,2],[0,1],[3,1],[2,1],[3,2]];
function wx(x){return (b.minLon+x/(nx-1)*dLon+180)/360;}
function wy(y){var yf=Math.floor(y);if(yf>ny-2)yf=ny-2;if(yf<0)yf=0;return rowY[yf]+(y-yf)*(rowY[yf+1]-rowY[yf]);}
var res=[];
for(var li=-3;li<=NL+3;li++){
var L0=rg[0]+li/NL*(rg[1]-rg[0]),arr=[];
for(var r=0;r<ny-1;r++){
for(var c=0;c<nx-1;c++){
var a=g[r*nx+c],bb=g[r*nx+c+1],cc=g[(r+1)*nx+c+1],d=g[(r+1)*nx+c];
if(a!==a||bb!==bb||cc!==cc||d!==d)continue;
var k=(a>L0?8:0)|(bb>L0?4:0)|(cc>L0?2:0)|(d>L0?1:0);
if(k===0||k===15)continue;
var t=TB[k];
for(var q=0;q<t.length;q+=2){
edge(t[q],c,r,a,bb,cc,d,L0);var x1=ex,y1=ey;
edge(t[q+1],c,r,a,bb,cc,d,L0);var x2=ex,y2=ey;
arr.push(wx(x1),wy(y1),wx(x2),wy(y2));
}}}
var major=(((li%4)+4)%4===0);
res.push({w:major?0.9:0.45,al:major?0.6:0.3,s:new Float64Array(arr)});
}
return res;
}

function fmt(l){var v=Math.pow(10,l);return v<1?v.toFixed(2):v.toFixed(1);}
function leg(){
var b0=D.getElementById('bar');
if(b0)D.getElementById('mbar').style.background=b0.style.background;
if(rng)D.getElementById('mnums').innerHTML='<span>'+fmt(rng[0])+'</span><span>'+fmt((rng[0]+rng[1])/2)+'</span><span>'+fmt(rng[1])+'+</span>';
}

function rend(pr){
var a=LMIN,b=LMAX;
LMIN=rng[0];LMAX=rng[1];
var cv=render(pr,Math.max(2,Math.min(4,Math.floor(2000/pr.nx))));
LMIN=a;LMAX=b;
return cv;
}

function makeLayer(){
var ML=ChlLayer.extend({
set:function(cv,b){this._cv=cv;this._b=b;if(this._map)this._draw();},
_draw:function(){
var m=this._map;if(!m||!this._cv)return;
var sz=m.getSize(),W=sz.x,H=sz.y,dpr=Math.min(window.devicePixelRatio||1,2),c=this._c,x=this._x;
var cw=Math.round(W*dpr),ch=Math.round(H*dpr);
if(c.width!==cw||c.height!==ch){c.width=cw;c.height=ch;}
c.style.width=W+'px';c.style.height=H+'px';
L.DomUtil.setPosition(c,m.containerPointToLayerPoint([0,0]));
x.setTransform(dpr,0,0,dpr,0,0);
x.clearRect(0,0,W,H);
this._img(x,m,W,H,this._cv,this._b);
if(curLines){
var zs=256*Math.pow(2,m.getZoom()),tl=m.containerPointToLatLng([0,0]);
var ox=mx(tl.lng)*zs,oy=my(tl.lat)*zs;
x.lineJoin='round';x.lineCap='round';
for(var li=0;li<curLines.length;li++){
var Ln=curLines[li],s=Ln.s;
x.beginPath();
for(var i=0;i<s.length;i+=4){
var x1=s[i]*zs-ox,y1=s[i+1]*zs-oy,x2=s[i+2]*zs-ox,y2=s[i+3]*zs-oy;
if((x1<-10&&x2<-10)||(x1>W+10&&x2>W+10)||(y1<-10&&y2<-10)||(y1>H+10&&y2>H+10))continue;
x.moveTo(x1,y1);x.lineTo(x2,y2);
}
x.strokeStyle='rgba(255,255,255,'+Ln.al+')';x.lineWidth=Ln.w;x.stroke();
}
}
if(window.LAND&&LAND.ready())LAND.clip(x,m,W,H);
c.style.visibility='visible';
}
});
return new ML();
}

function draw(pr){
var cv=rend(pr);
curLines=buildLines(pr,rng);
if(!mlayer)mlayer=makeLayer();
mlayer.set(cv,pr.bnd);
if(!map.hasLayer(mlayer))mlayer.addTo(map);
leg();
D.getElementById('mnote').textContent=noteText();
}

function getData(k){
if(dcache[k])return Promise.resolve(dcache[k]);
return fetch('model_'+k+'.json?t='+encodeURIComponent(idx.updated)).then(function(r){return r.json();}).then(function(d){dcache[k]=d;return d;});
}

function show(k){
var note=D.getElementById('mnote');
note.textContent='جاري التحميل...';
getData(k).then(function(d){
if(mode!=='model'||day!==k)return;
setTimeout(function(){
if(mode!=='model'||day!==k)return;
var pr=prep(d,2);
curPr=pr;
rng=calcRange(pr);
draw(pr);
},30);
}).catch(function(){note.textContent='تعذر تحميل بيانات النموذج';});
}

function ui(){
D.getElementById('mReal').className=mode==='real'?'on':'';
D.getElementById('mMod').className=mode==='model'?'on':'';
D.getElementById('mdays').style.display=mode==='model'?'flex':'none';
D.getElementById('mleg').style.display=mode==='model'?'block':'none';
D.getElementById('mnote').textContent=mode==='model'?noteText():'';
var bs=D.getElementById('mdays').children;
for(var i=0;i<bs.length;i++)bs[i].className=(i===day)?'on':'';
if(mode==='model')leg();
}

function buildDays(){
var box=D.getElementById('mdays');box.innerHTML='';
idx.dates.forEach(function(d,i){
var b=D.createElement('button');
b.textContent=i===0?'اليوم':d.slice(8)+'/'+d.slice(5,7);
b.onclick=function(){day=i;ui();show(i);};
box.appendChild(b);
});
}

function setModel(){
if(!idx)return;
mode='model';
rng=null;curPr=null;
if(chlOn())map.removeLayer(chlLayer);
ui();show(day);
}
function setReal(){
mode='real';
if(mlayer&&map.hasLayer(mlayer))map.removeLayer(mlayer);
if(window.chlLayer&&!chlOn())chlLayer.addTo(map);
ui();
}
D.getElementById('mReal').onclick=setReal;
D.getElementById('mMod').onclick=setModel;

if(typeof map!=='undefined'){
map.on('moveend',function(){
if(mode!=='model'||!curPr)return;
clearTimeout(timer);
timer=setTimeout(function(){
if(mode!=='model'||!curPr||!rng)return;
var nr=calcRange(curPr);
if(Math.abs(nr[0]-rng[0])>0.04||Math.abs(nr[1]-rng[1])>0.04){rng=nr;draw(curPr);}
},500);
});
}

if(window.LAND){LAND.load(function(){if(mlayer&&map.hasLayer(mlayer))mlayer._draw();});}

fetch('model_index.json?t='+Date.now()).then(function(r){return r.json();}).then(function(j){idx=j;buildDays();ui();}).catch(function(){D.getElementById('mnote').textContent='ملفات النموذج غير متوفرة';});

setInterval(function(){
if(typeof map==='undefined')return;
var o=other();
if(mode==='model'&&(o||chlOn())){
if(mlayer&&map.hasLayer(mlayer))map.removeLayer(mlayer);
mode='real';ui();
}
p.style.display=((chlOn()||mode==='model')&&!o)?'block':'none';
if(mode==='model'){var m=D.getElementById('mChl');if(m)m.className='on';}
},400);
})();
