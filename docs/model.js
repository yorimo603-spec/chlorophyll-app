(function(){
var D=document;
var st=D.createElement('style');
st.textContent='#mpanel{bottom:88px;left:50%;transform:translateX(-50%);width:calc(100vw - 16px);max-width:560px;box-sizing:border-box;display:none;direction:rtl;text-align:center}#mpanel button{border:0;border-radius:8px;padding:7px 10px;margin:2px;font-size:13px;background:#e5e7eb;color:#111}#mpanel button.on{background:#0b63d6;color:#fff}#mReal,#mMod,#mdays,#mleg,#mnote{display:none!important}';
D.head.appendChild(st);
var p=D.createElement('div');p.id='mpanel';p.className='box';
p.innerHTML='<div><button id="mReal" class="on">📡 قياسات حقيقية</button><button id="mMod">🔮 تقدير النموذج</button></div><div id="mdays"></div><div id="mleg"><div id="mbar"></div><div id="mnums"></div></div><div id="mnote"></div>';
D.body.appendChild(p);

function chlOn(){return !!(window.chlLayer&&map.hasLayer(chlLayer));}
function isBtn(id){var b=D.getElementById(id);return !!(b&&b.className==='on');}
function other(){return !!((window.TEMP&&TEMP.isOn())||isBtn('fbCur')||isBtn('fbWav'));}

setInterval(function(){
if(typeof map==='undefined')return;
p.style.display=(chlOn()&&!other())?'block':'none';
},400);
})();
