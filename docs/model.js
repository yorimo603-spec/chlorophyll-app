(function(){
var D=document,mode='real',day=0,ov=null,idx=null,cache={};
var st=D.createElement('style');
st.textContent='#mpanel{bottom:88px;left:50%;transform:translateX(-50%);width:calc(100vw - 16px);max-width:560px;box-sizing:border-box;display:none;direction:rtl;text-align:center}#mpanel button{border:0;border-radius:8px;padding:7px 10px;margin:2px;font-size:13px;background:#e5e7eb;color:#111}#mpanel button.on{background:#0b63d6;color:#fff}#mnote{font-size:11px;color:#555;margin-top:3px}#mbar{height:8px;border-radius:4px;margin:5px auto 0;width:160px;background:linear-gradient(to right,rgb(30,40,140),rgb(0,120,220),rgb(0,190,170),rgb(120,210,60),rgb(240,200,30),rgb(220,40,30))}';
D.head.appendChild(st);
var p=D.createElement('div');p.id='mpanel';p.className='box';
p.innerHTML='<div><button id="mReal">📡 قياسات حقيقية</button><button id="mMod">🔮 تقدير النموذج</button></div><div id="mdays"></div><div id="mleg"><div id="mbar"></div><div style="display:flex;justify-content:space-between;direction:ltr;font-size:11px;width:160px;margin:2px auto 0"><span>0.05</span><span>0.25</span><span>1.2+</span></div></div><div id="mnote"></div>';
D.body.appendChild(p);
var stops=[[0,[30,40,140]],[.2,[0,120,220]],[.4,[0,190,170]],[.6,[120,210,60]],[.8,[240,200,30]],[1,[220,40,30]]];
function col(t){t=Math.max(0,Math.min(1,t));for(var i=1;i<stops.length;i++){if(t<=stops[i][0]){var a=stops[i-1],b=stops[i],f=(t-a[0])/(b[0]-a[0]);return [0,1,2].map(function(k){return Math.round(a[1][k]+(b[1][k]-a[1][k])*f)})}}return stops[5][1]}
function chlOn(){return !!(window.chlLayer&&typeof map!=='undefined'&&map.hasLayer(chlLayer))}
function isBtn(id){var b=D.getElementById(id);return !!(b&&b.className==='on')}
function other(){return !!((window.TEMP&&TEMP.isOn())||isBtn('fbCur')||isBtn('fbWav'))}
function rmOv(){if(ov){map.removeLayer(ov);ov=null}}
function my(la){return Math.log(Math.tan(Math.PI/4+la*Math.PI/360))}
function draw(d){
var lats=d.lats,lons=d.lons,nl=lats.length,nn=lons.length;
var dy=(lats[nl-1]-lats[0])/(nl-1),dx=(lons[nn-1]-lons[0])/(nn-1);
var la0=Math.min(lats[0],lats[nl-1])-Math.abs(dy)/2,la1=Math.max(lats[0],lats[nl-1])+Math.abs(dy)/2;
var lo0=lons[0]-dx/2,lo1=lons[nn-1]+dx/2;
var y0=my(la0),y1=my(la1),W=nn*2,H=Math.round(W*(y1-y0)/((lo1-lo0)*Math.PI/180));
var c=D.createElement('canvas');c.width=W;c.height=H;
var ctx=c.getContext('2d'),img=ctx.createImageData(W,H);
var L0=Math.log(0.05),L1=Math.log(1.2);
for(var y=0;y<H;y++){
var yy=y1-(y+.5)/H*(y1-y0),la=(2*Math.atan(Math.exp(yy))-Math.PI/2)*180/Math.PI;
var ri=Math.max(0,Math.min(nl-1,Math.round((la-lats[0])/dy)));
var row=d.values[ri];
for(var x=0;x<W;x++){
var ci=Math.max(0,Math.min(nn-1,Math.floor((x+.5)/W*(lo1-lo0)/dx)));
var v=row[ci];if(v===null||v===undefined)continue;
if(v<=0)v=0.001;
var k=col((Math.log(v)-L0)/(L1-L0)),o=(y*W+x)*4;
img.data[o]=k[0];img.data[o+1]=k[1];img.data[o+2]=k[2];img.data[o+3]=215;
}}
ctx.putImageData(img,0,0);
rmOv();
ov=L.imageOverlay(c.toDataURL(),[[la0,lo0],[la1,lo1]],{opacity:.9,interactive:false}).addTo(map);
}
function load(k){
if(cache[k]){draw(cache[k]);return}
fetch('model_'+k+'.json?t='+encodeURIComponent(idx.updated)).then(function(r){return r.json()}).then(function(d){
cache[k]=d;if(mode==='model'&&day===k)draw(d);
}).catch(function(){D.getElementById('mnote').textContent='تعذر تحميل بيانات النموذج'});
}
function ui(){
D.getElementById('mReal').className=mode==='real'?'on':'';
D.getElementById('mMod').className=mode==='model'?'on':'';
D.getElementById('mdays').style.display=mode==='model'?'block':'none';
D.getElementById('mleg').style.display=mode==='model'?'block':'none';
D.getElementById('mnote').textContent=mode==='model'?'تقدير من نموذج Copernicus (دقة ~4 كم) — ليس قياساً حقيقياً':'';
var bs=D.getElementById('mdays').children;
for(var i=0;i<bs.length;i++)bs[i].className=(i===day)?'on':'';
}
function buildDays(){
var box=D.getElementById('mdays');box.innerHTML='';
idx.dates.forEach(function(d,i){
var b=D.createElement('button');
b.textContent=i===0?'اليوم':d.slice(8)+'/'+d.slice(5,7);
b.onclick=function(){day=i;ui();load(i)};
box.appendChild(b);
});
}
function setModel(){
if(!idx)return;
mode='model';
if(chlOn())map.removeLayer(chlLayer);
ui();load(day);
}
function setReal(){
mode='real';rmOv();
if(window.chlLayer&&!chlOn())chlLayer.addTo(map);
ui();
}
D.getElementById('mReal').onclick=setReal;
D.getElementById('mMod').onclick=setModel;
fetch('model_index.json?t='+Date.now()).then(function(r){return r.json()}).then(function(j){idx=j;buildDays();ui()}).catch(function(){D.getElementById('mnote').textContent='ملفات النموذج غير متوفرة'});
setInterval(function(){
if(typeof map==='undefined')return;
var o=other();
if(mode==='model'&&(o||chlOn())){rmOv();mode='real';ui()}
p.style.display=((chlOn()||mode==='model')&&!o)?'block':'none';
if(mode==='model'){var m=D.getElementById('mChl');if(m)m.className='on'}
},400);
})();
