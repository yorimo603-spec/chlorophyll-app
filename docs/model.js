(function(){
var D=document,mode='real',day=0,idx=null,dcache={},mlayer=null,rng=null,curPrep=null;
var NOTE='تقدير من نموذج Copernicus (دقة ~4 كم) — ليس قياساً حقيقياً';
var st=D.createElement('style');
st.textContent='#mpanel{bottom:88px;left:50%;transform:translateX(-50%);width:calc(100vw - 16px);max-width:560px;box-sizing:border-box;display:none;direction:rtl;text-align:center}#mpanel button{border:0;border-radius:8px;padding:7px 10px;margin:2px;font-size:13px;background:#e5e7eb;color:#111}#mpanel button.on{background:#0b63d6;color:#fff}#mdays{display:flex;direction:ltr;gap:3px;justify-content:center;margin-top:4px}#mdays button{flex:1;min-width:0;margin:0;padding:7px 2px;font-size:12px}#mbar{height:10px;border-radius:4px;margin:6px auto 0;width:180px}#mnums{display:flex;justify-content:space-between;direction:ltr;font-size:11px;width:180px;margin:2px auto 0}#mnote{font-size:11px;color:#555;margin-top:4px}';
D.head.appendChild(st);
var p=D.createElement('div');p.id='mpanel';p.className='box';
p.innerHTML='<div><button id="mReal">📡 قياسات حقيقية</button><button id="mMod">🔮 تقدير النموذج</button><button id="mFit">🎯 تكبير الفروق</button></div><div id="mdays"></div><div id="mleg"><div id="mbar"></div><div id="mnums"></div></div><div id="mnote"></div>';
D.body.appendChild(p);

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
var a=v[Math.floor(v.length*0.05)],z=v[Math.floor(v.length*0.95)];
if(z-a<0.3){var mid=(a+z)/2;a=mid-0.15;z=mid+0.15;}
return [a,z];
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
if(window.LAND&&LAND.ready())LAND.clip(x,m,W,H);
c.style.visibility='visible';
}
});
return new ML();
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
curPrep=pr;
if(!rng)rng=calcRange(pr);
var cv=rend(pr);
if(!mlayer)mlayer=makeLayer();
mlayer.set(cv,pr.bnd);
if(!map.hasLayer(mlayer))mlayer.addTo(map);
leg();
note.textContent=NOTE;
},30);
}).catch(function(){note.textContent='تعذر تحميل بيانات النموذج';});
}

function ui(){
D.getElementById('mReal').className=mode==='real'?'on':'';
D.getElementById('mMod').className=mode==='model'?'on':'';
D.getElementById('mFit').style.display=mode==='model'?'inline-block':'none';
D.getElementById('mdays').style.display=mode==='model'?'flex':'none';
D.getElementById('mleg').style.display=mode==='model'?'block':'none';
D.getElementById('mnote').textContent=mode==='model'?NOTE:'';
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
D.getElementById('mFit').onclick=function(){
if(!curPrep)return;
rng=calcRange(curPrep);
show(day);
};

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
