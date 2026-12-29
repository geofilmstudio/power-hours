/* The live sky, drawn on the graphics card. It knows five looks and takes plain numbers from live.js. */
(function () {
const VERT = `#version 300 es
in vec2 a; void main(){ gl_Position=vec4(a,0.,1.); }`;
const FRAG = `#version 300 es
precision highp float;
uniform vec2 R,sunP,moonP,wind; uniform float T,asp,cloud,rain,snow,fog,flash,night,ph,sunUp; uniform vec3 Z,H,G,K,P,I; uniform int look; uniform sampler2D tex,tex2; out vec4 o;
float h1(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+1.),f.x),f.y);}
float fbm(vec2 p){float a=.5,s=0.;mat2 m=mat2(1.6,1.2,-1.2,1.6);for(int i=0;i<5;i++){s+=a*ns(p);p=m*p+7.;a*=.5;}return s;}
vec2 sq(vec2 v){return v*vec2(asp,1.);}
float disc(vec2 u,vec2 c,float r,float s){return smoothstep(r+s,r-s,length(sq(u-c)));}
float moon(vec2 u,float r){vec2 d=sq(u-moonP)/r;float l=length(d);if(l>1.)return 0.;float z=sqrt(1.-l*l),a=ph*6.28318;return smoothstep(-.08,.12,dot(vec3(d,z),vec3(sin(a),0.,-cos(a))))*smoothstep(1.,.93,l);}
float occ=0.,shut=0.;
vec3 glare(vec2 u){float d=length(sq(u-sunP));return mix(vec3(1.,.62,.32),vec3(1.,.96,.88),smoothstep(.36,.6,sunP.y))*sunUp*(smoothstep(.021,.017,d)*(look==1?.36:.5)*(1.-occ)+exp(-d*17.)*.34*(1.-occ)+exp(-d*4.5)*.12)*(1.-shut)*(1.-smoothstep(.45,.95,cloud));}
vec3 sky(vec2 u,float hor){
  float h=clamp((u.y-hor)/(1.-hor),0.,1.);
  float low=smoothstep(.3,.8,G.r);vec3 c=mix(H,Z,pow(h,mix(.6,1.7,low)));
  float d=length(sq(u-sunP));
  c+=G*(exp(-d*2.2)*.8+exp(-d*8.)*.6)*(1.-cloud*.7);
  if(night>.02){
    vec2 g=sq(u)*70.,id=floor(g);float s=h1(id);vec2 q=fract(g)-.5-(vec2(h1(id+3.),h1(id+9.))-.5)*.7;
    c+=step(.93,s)*smoothstep(.09*s,.0,length(q))*(.55+.45*sin(T*.7+s*90.))*night*(1.-cloud)*smoothstep(0.,.25,h);
    c+=vec3(.95,.93,.86)*moon(u,.03)*night*(1.-cloud*.85)+vec3(.35,.4,.55)*exp(-length(sq(u-moonP))*7.)*.35*night*(1.-cloud*.6)*step(0.,moonP.y)*(1.-abs(ph*2.-1.));
  }
  if(cloud>.03){
    float w=1./(h+.24);vec2 q=vec2((u.x-.5)*asp*w,w*1.15)*1.7+wind*T*.0035;
    float n=fbm(q),n2=fbm(q+sq(sunP-u)*.22),lit=clamp((n-n2)*3.2+.52,0.,1.);
    float den=smoothstep(.72-.5*cloud,.98-.45*cloud,n);
    den=mix(den,.8+.2*n,smoothstep(.7,1.,cloud))*smoothstep(-.02,.12,h);
    vec3 dark=mix(Z,H,.55)*(.62-.2*rain),light=mix(mix(K,vec3(dot(K,vec3(.333))),.6*(1.-low)),H,.2);
    dark+=G*exp(-d*2.4)*.35*(1.-cloud);light+=G*exp(-d*2.)*.5*(1.-cloud*.6);c=mix(c,mix(dark,light,lit*(1.-.5*smoothstep(.7,1.,cloud))),den*.92);
  }
  return c+flash*vec3(.5,.55,.7)*(.5+.5*h);
}
float streak(vec2 u,float n,float sp){u.x+=u.y*(.03+wind.x*.004);u.x*=n*asp;float c=floor(u.x);u.y=u.y*2.2+T*sp+h1(vec2(c,n))*20.;vec2 id=vec2(c,floor(u.y)),f=fract(vec2(u.x,u.y));return step(1.-.55*rain,h1(id+n))*smoothstep(.09,.0,abs(f.x-.5))*smoothstep(0.,.5,f.y)*smoothstep(1.,.8,f.y);}
float rainfall(vec2 u){return streak(u,46.,3.4)*.5+streak(u+.3,80.,2.7)*.35+streak(u+.7,130.,2.1)*.22;}
float snowfall(vec2 u){float s=0.;for(int i=0;i<4;i++){float k=float(i),z=15.+k*11.;vec2 p=sq(u)*z;p.y+=T*(1.+.16*k);p.x+=sin(T*.35+p.y*.6+k*2.)*.35+wind.x*T*.012;vec2 id=floor(p),q=fract(p)-.5-(vec2(h1(id+k),h1(id+k+5.))-.5)*.6;s+=step(1.-.75*snow,h1(id+k*3.))*smoothstep(.13,.02,length(q))*(.9-.17*k);}return s;}
vec2 cover(float ia,float ay){vec2 u=gl_FragCoord.xy/R;if(asp>ia)u.y=(u.y-ay)*(ia/asp)+ay;else u.x=(u.x-.5)*asp/ia+.5;return u;}
vec3 valley(vec2 u){
  vec2 i=cover(1.7778,.1);vec4 t=texture(tex,i);occ=t.a;vec3 c=sky(u,.34);
  float l=dot(t.rgb,vec3(.3,.6,.1)),far=smoothstep(.2,.5,l)*smoothstep(.2,.5,i.y);
  float ml=night*(.35+.65*(1.-abs(ph*2.-1.)))*(1.-.6*cloud);vec3 land=t.rgb*(1.-.36*rain-.12*cloud)*(K*1.42+.02+night*vec3(.12,.16,.25)+ml*vec3(.16,.2,.3));
  float water=(1.-smoothstep(.215,.235,i.y))*smoothstep(.17,.3,l);
  vec3 refl=mix(H,Z,.35)+G*exp(-abs(u.x-sunP.x)*asp*5.)*.5*(1.-cloud*.7);
  land=mix(land,refl*(.62+.16*ns(vec2(i.x*30.+wind.x*T*.02,i.y*320.-T*.35))),water*.62);
  land=mix(land,mix(H,Z,.25)*(1.-.32*rain),far*(.2+.55*fog+.2*rain+.2*snow));
  float m=fbm(vec2(i.x*3.+wind.x*T*.003,i.y*9.))*smoothstep(.52,.24,i.y)*smoothstep(.12,.26,i.y);
  land=mix(land,mix(H,K,.3),m*(.12+.7*fog+.25*rain));
  c=mix(c,land,t.a);c=mix(c,mix(H,K,.2),fog*.45*smoothstep(1.,.2,u.y));
  c+=rainfall(u)*mix(.09,.17,1.-night)*rain+snowfall(u)*mix(.45,.75,1.-night);
  return c;
}
vec3 outside(vec2 u){
  vec3 c=sky(u,.36);float r=.4+.07*fbm(vec2(u.x*asp*2.2,3.));
  c+=night*vec3(.2,.12,.07)*exp(-max(u.y-.36,0.)*4.)*(.45+.55*cloud);c=mix(c,mix(H,Z,.45)*.8+night*vec3(.045,.04,.05),smoothstep(r+.004,r-.004,u.y)*(.7-.5*fog));
  float ch=asp>1.?.4:.32;vec2 ci=vec2((u.x-.5)*asp/max(ch*4.49,asp)+.5,(u.y-.285)/ch);vec4 b=ci.y>0.&&ci.y<1.?texture(tex2,ci):vec4(0.);
  float bl=dot(b.rgb,vec3(.3,.6,.1)),lamp=smoothstep(-.06,.12,b.r-b.b)*smoothstep(.16,.44,bl);
  vec3 wall=vec3(bl)*mix(mix(K,Z,.3),vec3(.8,.9,1.),.15)*(1.05-.3*rain)*(1.-night*.8)+night*vec3(.02,.026,.045);wall=mix(wall,mix(H,Z,.3),.16+.6*fog+.16*rain*(1.-night));
  wall+=lamp*mix(vec3(1.,.66,.34),b.rgb,.35)*(night*(1.05-.4*fog)+.03);
  c=mix(c,wall,b.a*(1.-.35*fog));occ=max(occ,b.a);
  return c+rainfall(u)*.07*rain+snowfall(u)*.6;
}
vec3 room(vec2 u){
  vec2 off=vec2(0.);float wet=0.,rim=0.;
  if(rain>.01)for(int k=0;k<3;k++){float z=9.+float(k)*9.;vec2 p=sq(u)*z;float col=floor(p.x);p.y+=T*(k==0?.10:.0)*(.4+h1(vec2(col,7.)));vec2 id=floor(p);float r0=h1(id+float(k)*11.);vec2 q=fract(p)-.5-(vec2(h1(id+1.),h1(id+8.))-.5)*.55;q.y*=.82;float life=sin(3.1416*fract(T*.035+r0*7.)),r=(.06+.15*h1(id+5.))*life,m=smoothstep(r,r*.55,length(q))*step(1.-.8*rain,r0);off-=q*m*.42;wet=max(wet,m);rim+=smoothstep(.25,.9,m)*smoothstep(1.,.75,m)*step(.02,-q.y)*.5+m*smoothstep(.02,.3,q.y)*.25;}
  vec3 c=outside(u+off)*(1.+wet*.12)+rim*(mix(H,K,.5)*.22+.03);occ=max(occ,wet);
  float mist=rain*.22*(1.-wet)*(.7+.3*ns(sq(u)*5.));c=mix(c,mix(H,Z,.5),mist);
  vec2 i=cover(1.7778,.3);vec4 t=texture(tex,i);shut=t.a;vec3 amb=mix(H,Z,.35);
  vec3 wall=t.rgb*(amb*1.05+mix(vec3(.05),vec3(.42,.29,.19),night));
  float fl=smoothstep(.2,.1,i.y);wall+=amb*fl*.12*smoothstep(.9,.1,abs(i.x-.5))*(.8+.2*ns(vec2(i.x*90.,i.y*6.)));
  return mix(c,wall,t.a);
}
vec3 inkwash(vec2 u){
  vec4 t=texture(tex,cover(1.7778,.0));vec3 c=P;
  float n=fbm(sq(u)*vec2(1.6,3.2)+wind*T*.002);
  c=mix(c,I,cloud*.2*smoothstep(.42,.8,n)*smoothstep(.3,.75,u.y)+rain*.08);
  float e=ns(sq(u)*60.)*.004,d=length(sq(u-sunP));
  c=mix(c,vec3(.86,.33,.22),.84*sunUp*smoothstep(.062+e,.058+e,d)*(1.-.75*cloud));
  c=mix(c,mix(P,vec3(1.,.97,.9),.42),night*moon(u,.052)*(1.-.7*cloud));
  float mist=fbm(sq(u)*2.4+wind*T*.006);
  c=mix(c,I,t.a*(.45-.27*fog-.12*rain)*mix(1.,smoothstep(.2,.62,mist),.35+.4*fog));
  c=mix(c,I,rainfall(u)*.34*rain);c=mix(c,mix(P,vec3(1.),night>.5?.75:1.),clamp(snowfall(u),0.,1.)*.6);
  return c+(ns(gl_FragCoord.xy*.35)-.5)*.018;
}
vec3 contour(vec2 u){
  vec2 p=sq(u);float d=length(sq(u-(sunUp>.5?sunP:moonP)));
  float f=fbm(p*1.35+wind*T*.0012+fbm(p*1.1-T*.004)*.7)+.62*exp(-d*d*7.);
  if(rain>.01)for(int k=0;k<2;k++){vec2 g=p*(3.+2.*float(k)),id=floor(g+float(k)*3.3);vec2 q=fract(g+float(k)*3.3)-.5;float tt=fract(T*.3+h1(id)*9.),l=length(q);f+=rain*.03*sin(l*46.-tt*20.)*smoothstep(tt*.5+.05,tt*.5-.05,l)*(1.-tt);}
  float v=f*(24.+cloud*10.),w=fwidth(v),a=abs(fract(v-.5)-.5)/w,mj=abs(fract(v*.2-.5)-.5)/(w*.2);
  float ln=(1.-smoothstep(.3,1.3,a))*.34+(1.-smoothstep(.6,1.7,mj))*.4;
  vec3 c=mix(P,G,exp(-d*2.4)*.4*(1.-.7*cloud)*(sunUp>.5?1.:.35));c=mix(c,I,ln*(.5-.3*fog));
  return mix(c,I,rainfall(u)*.12*rain+clamp(snowfall(u),0.,1.)*.35);
}
vec3 light(vec2 u){
  vec2 c0=vec2(mix(.5,sunP.x,.35),mix(.5,clamp(sunP.y,.1,.9),.25)),p=sq(u-c0);float b=.5+.5*sin(T*.16);
  vec2 q=abs(p)-vec2(.2*asp,.17);float sd=length(max(q,0.))+min(max(q.x,q.y),0.);
  vec3 c=mix(mix(H,vec3(1.),.12*(1.-night)),H,smoothstep(-.16,.12,sd));c=mix(c,mix(H,Z,.62),smoothstep(-.02,.5+.05*b,sd));c=mix(c,Z,smoothstep(.3,1.15,sd));
  c+=G*exp(-max(sd,0.)*3.2)*.07*(1.-cloud*.7);
  c+=(fbm(sq(u)*1.4+wind*T*.004)-.5)*.13*cloud;c=mix(c,mix(H,K,.3),fog*.4);
  c+=rain*(ns(vec2(u.x*asp*130.,u.y*1.6+T*.9))-.5)*.055+snowfall(u)*.13+flash*.18;
  return c;
}
void main(){
  vec2 u=gl_FragCoord.xy/R;vec3 c=look==0?valley(u):look==1?room(u):look==2?inkwash(u):look==3?contour(u):light(u);
  if(look<2){float l=dot(c,vec3(.25,.6,.15));c=mix(vec3(l),c,1.18)/(1.+max(l-.42,0.)*1.15);c*=.97-.24*dot(u-.5,u-.5);c+=glare(u);}
  c+=(h1(gl_FragCoord.xy+fract(T))-.5)*(look==4?.022:.008);o=vec4(c,1.);
}`;
const NAMES = ["T", "asp", "cloud", "rain", "snow", "fog", "flash", "night", "ph", "sunUp"], VEC2 = ["R", "sunP", "moonP", "wind"], VEC3 = ["Z", "H", "G", "K", "P", "I"];
window.Scene = function (canvas) {
  const gl = canvas.getContext("webgl2", { antialias: false, alpha: false, powerPreference: "low-power" }); if (!gl) return null;
  let prog, loc = {}, texs = {}, ready = {}, state = null, raf = 0, last = 0, lost = false, t0 = performance.now(), flash = 0, nextFlash = 0;
  const calm = matchMedia("(prefers-reduced-motion:reduce)");
  function build() {
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) || "shader"); return s; };
    prog = gl.createProgram(); gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG)); gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog) || "link");
    gl.useProgram(prog); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const a = gl.getAttribLocation(prog, "a"); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
    [...NAMES, ...VEC2, ...VEC3, "look", "tex", "tex2"].forEach(n => loc[n] = gl.getUniformLocation(prog, n)); texs = {};
  }
  function texture(url) {
    if (!url) return null; if (texs[url]) return texs[url];
    const t = texs[url] = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    const im = new Image(); im.onload = () => { if (lost) return; gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, im); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); ready[url].go(); frame(); };
    let go; ready[url] = new Promise(r => go = r); ready[url].go = go; im.onerror = go; im.src = url; return t;
  }
  function frame() {
    if (!state || lost || !canvas.clientWidth) return;
    const w = canvas.clientWidth, h = canvas.clientHeight, k = Math.min(devicePixelRatio || 1, Math.sqrt(1.1e6 / (w * h))), W = Math.max(2, Math.round(w * k)), Hh = Math.max(2, Math.round(h * k));
    if (canvas.width !== W || canvas.height !== Hh) { canvas.width = W; canvas.height = Hh; } gl.viewport(0, 0, W, Hh);
    const now = performance.now(); if (state.storm && !calm.matches && now > nextFlash) { if (nextFlash) flash = 1; nextFlash = now + 9000 + Math.random() * 14000; } flash *= .9; // one soft glow, never a strobe
    const v = { ...state, R: [W, Hh], asp: W / Hh, T: calm.matches ? 40 : (now - t0) / 1000 + 40, flash: flash < .01 ? 0 : flash * .5 };
    NAMES.forEach(n => gl.uniform1f(loc[n], v[n] || 0)); VEC2.forEach(n => gl.uniform2fv(loc[n], v[n])); VEC3.forEach(n => gl.uniform3fv(loc[n], v[n])); gl.uniform1i(loc.look, v.look);
    const t = texture(v.tex), t2 = texture(v.tex2); gl.activeTexture(gl.TEXTURE0); if (t) gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(loc.tex, 0); if (t2) { gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, t2); gl.activeTexture(gl.TEXTURE0); } gl.uniform1i(loc.tex2, t2 ? 1 : 0); gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  function loop(n) { raf = requestAnimationFrame(loop); if (n - last < 40) return; last = n; frame(); }
  function run() { cancelAnimationFrame(raf); raf = 0; if (document.hidden || lost) return; if (calm.matches) frame(); else raf = requestAnimationFrame(loop); }
  build(); document.addEventListener("visibilitychange", run); calm.addEventListener("change", run); addEventListener("resize", frame);
  canvas.addEventListener("webglcontextlost", e => { e.preventDefault(); lost = true; cancelAnimationFrame(raf); }); canvas.addEventListener("webglcontextrestored", () => { lost = false; build(); run(); });
  run(); return {
    set(s) { state = s; frame(); },
    async thumb(s, w, h) { // one small still picture of another look
      for (const x of [s.tex, s.tex2]) if (x) { texture(x); await ready[x]; }
      const keep = state, c = document.createElement("canvas"), f = Math.max(w / canvas.width, h / canvas.height); c.width = w; c.height = h; state = s; frame();
      c.getContext("2d").drawImage(canvas, (w - canvas.width * f) / 2, (h - canvas.height * f) * .6, canvas.width * f, canvas.height * f); state = keep; frame(); return c.toDataURL("image/jpeg", .8);
    }
  };
};
})();
