// Draws the pictures of the Barotrauma jobs' scenes (src/HappyMix.Web/src/looks/pictures/crew-*.webp) with shaders in a
// browser: node tools/crew-pictures.mjs [name...]. Needs "npm ci" in src/HappyMix.Web. Nothing comes from the game.
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

const web = join(import.meta.dirname, '../src/HappyMix.Web');
const { chromium } = createRequire(join(web, 'package.json'))('@playwright/test');

const common = `precision highp float;
uniform vec2 size; uniform float count;
float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float v=0.,a=.5;for(int i=0;i<6;i++){v+=a*noise(p);p=mat2(1.6,1.2,-1.2,1.6)*p+7.3;a*=.5;}return v;}
float seg(vec2 p,vec2 a,vec2 b){vec2 q=p-a,d=b-a;return length(q-d*clamp(dot(q,d)/dot(d,d),0.,1.));}
mat2 rot(float a){float c=cos(a),s=sin(a);return mat2(c,-s,s,c);}
// Painted steel: worn, streaked with rust, with seams and rivets.
vec3 steel(vec2 p,vec3 paint){
 float n=fbm(p*3.),fine=fbm(p*vec2(22.,26.)),rust=smoothstep(.5,.78,fbm(p*vec2(2.6,1.3)+4.)+.22*fbm(p*vec2(16.,3.)));
 vec3 c=paint*(.55+.7*n)*(.82+.36*fine);c=mix(c,vec3(.24,.105,.045)*(.5+fine),rust*.85);
 vec2 g=vec2(abs(fract(p.x*.9+.08)-.5),abs(fract(p.y*1.1+.3)-.5));float seam=min(.5-g.x,.5-g.y);
 c*=.35+.65*smoothstep(.0,.012,seam);c+=.05*smoothstep(.02,.012,seam)*smoothstep(.006,.012,seam);
 vec2 r=vec2(fract(p.x*9.)-.5,fract(p.y*11.)-.5);float d=length(r*vec2(1.,.82));float near=smoothstep(.07,.05,abs(seam-.035)+.02);
 c*=1.-.6*near*smoothstep(.34,.26,d);c+=near*.16*smoothstep(.26,.1,length(r-vec2(-.07,.08)))*paint*2.;
 return c;}
vec3 finish(vec3 c,vec2 uv){vec2 q=uv-.5;c*=1.-.9*dot(q,q);c=1.-exp(-c*1.5);c=pow(c,vec3(.9));return c+(hash(uv*917.)-.5)*.018;}
`;

// Each gives vec4 (straight alpha) for uv (0..1, up) and p, where a unit is the height.
const pictures = {
  'crew-captain': [960, 480, 1, `
   vec3 c=steel(p*1.1,vec3(.10,.17,.19));vec2 l=p-vec2(1.36,.64);c*=.16+1.15*exp(-dot(l,l)*2.2);
   c+=vec3(.02,.20,.17)*exp(-length(l)*2.6)*.8;
   // Lamps and dials around, out of focus.
   for(int i=0;i<16;i++){float f=float(i);vec2 o=vec2(hash(vec2(f,1.))*2.,.08+.9*hash(vec2(f,2.)));float r=.012+.026*hash(vec2(f,3.));
    float d=length(p-o);vec3 k=mix(vec3(1.,.45,.12),vec3(.15,1.,.65),step(.45,hash(vec2(f,4.))));c+=k*(smoothstep(r*1.5,r*.2,d)*.09+.04*exp(-d*22.));}
   return vec4(finish(c,uv),1.);`],
  'crew-sonar': [448, 448, 1, `
   vec2 q=(uv-.5)*2.;float r=length(q),a=atan(q.y,q.x);
   if(r>.985)return vec4(0.,0.,0.,smoothstep(1.,.985,r));
   vec3 c;float R=.84;
   if(r<R){float d=r/R;c=mix(vec3(.004,.10,.075),vec3(.0,.028,.026),d);
    float ring=0.;for(int i=1;i<5;i++)ring+=exp(-abs(d-float(i)*.24)*170.)*.55;
    ring+=exp(-min(abs(q.x),abs(q.y))*230.)*.32;ring+=exp(-abs(d-.985)*90.)*(.3+.7*step(.72,fract(a*36./6.2832)));
    c+=vec3(.05,.62,.42)*ring*.55;
    // What the sound comes back from: the walls of a trench, grainy as on a real screen.
    float wall=.60+.34*fbm(q/max(r,.01)*2.1+4.)+.09*sin(a*3.+1.);float g=fbm(q*30.);
    float echo=smoothstep(wall-.02,wall+.03,d)*exp(-(d-wall)*7.)*(.25+1.25*g*g*2.);
    c+=vec3(.16,1.,.66)*echo*.75;c+=vec3(.08,.9,.6)*smoothstep(.70,.82,noise(q*46.+3.))*.10*(1.-d);
    c+=vec3(.2,1.,.7)*exp(-d*22.)*.7;
    // The glass.
    float shine=smoothstep(.30,.0,length(q-vec2(-.34,.46)))*.10+smoothstep(.02,.0,abs(length(q-vec2(.05,-.08))-.80))*smoothstep(.2,.9,-q.x+q.y)*.10;
    c+=vec3(.6,.9,.9)*shine;c*=1.-.55*smoothstep(.80,1.,d);
   }else{float k=(r-R)/(.985-R);float light=.45+.55*dot(normalize(q),normalize(vec2(-.5,.85)));
    float bevel=mix(light,1.-light,smoothstep(.35,.65,k));c=vec3(.19,.22,.23)*(.16+.95*bevel)*(.75+.5*fbm(q*17.));
    float s=length(vec2(fract(a*8./6.2832+.5)-.5,(k-.5)*.42)*vec2(1.,1.));c*=1.-.7*smoothstep(.12,.09,s);c+=.18*smoothstep(.08,.03,length(vec2(fract(a*8./6.2832+.5)-.51,(k-.55)*.42)));
    c*=.5+.5*smoothstep(0.,.12,k);}
   c=1.-exp(-c*1.7);return vec4(c,smoothstep(.985,.97,r));`],
  'crew-sweep': [448, 448, 1, `
   vec2 q=(uv-.5)*2.;float d=length(q)/.84,a=fract(atan(q.y,q.x)/6.2832);
   // The light goes round clockwise and fades behind.
   float tail=pow(1.-a,1.)*0.+exp(-a*9.)*.55+exp(-a*70.)*.55;float grain=.72+.5*fbm(q*24.);
   float s=tail*grain*smoothstep(1.,.97,d)*smoothstep(.0,.05,d);return vec4(vec3(.30,1.,.70),clamp(s,0.,1.));`],
  'crew-ping': [192, 192, 1, `
   float d=length(uv-.5)*2.;float s=exp(-abs(d-.82)*26.)*.9+exp(-abs(d-.55)*40.)*.35;return vec4(vec3(.45,1.,.78),s*smoothstep(1.,.95,d));`],
  'crew-engineer': [960, 480, 1, `
   // Fuel rods in a pool that glows blue around them.
   vec2 o=vec2(1.2,.64);vec2 q=(p-o)*vec2(1.,1.15);float d=length(q);float wave=.75+.5*fbm(p*vec2(5.,2.4)+vec2(0.,3.));
   vec3 c=vec3(.004,.03,.075);c+=vec3(.03,.34,1.)*exp(-d*2.1)*1.35*wave;c+=vec3(.30,.80,1.)*exp(-d*5.)*.9*wave;
   vec2 u=normalize(p-vec2(1.2,-.35));c+=vec3(.05,.33,.75)*fbm(vec2(u.x*17.,1.))*smoothstep(.25,1.,p.y)*exp(-abs(q.x)*1.6)*.8;
   for(int layer=0;layer<3;layer++){float L=float(layer);float w=.088+.040*L;float x=(p.x-o.x)/w+.5*L;float i=floor(x+.5),f=x-i;
    float spread=.62-.05*L;float inside=smoothstep(spread,spread-.02,abs(i*w-.5*L*w));float top=.60-.13*L+.02*hash(vec2(i,L));
    float body=smoothstep(.36,.33,abs(f))*inside*smoothstep(top,top-.006,p.y);float n=sqrt(max(0.,1.-pow(f/.36,2.)));
    float rim=pow(1.-n,1.6);float near=exp(-abs(p.x-o.x)*1.9)*exp(-max(0.,o.y-p.y)*1.5);
    vec3 metal=vec3(.018,.055,.095)*(.5+.7*fbm(vec2(i*3.+f,p.y*24.)))*(.4+n);metal+=vec3(.12,.62,1.)*rim*near*1.7;
    metal+=vec3(.35,.85,1.)*exp(-abs(p.y-top+.006)*120.)*near*.8;float ring=smoothstep(.022,.016,abs(fract(p.y*3.4+.17*L)-.5)*.29);metal=mix(metal,metal*1.9+vec3(.01,.05,.09),ring);
    c=mix(c,metal+vec3(.02,.20,.5)*near*(.34-.13*L),body);}
   vec3 wall=steel(p,vec3(.06,.11,.15));float edge=smoothstep(.78,1.02,abs(p.x-o.x)+.10*fbm(p*3.));c=mix(c,wall*(.10+1.1*exp(-d*1.7)),edge*.9);
   for(int i=0;i<34;i++){float f=float(i);vec2 a=vec2(.55+1.2*hash(vec2(f,7.)),hash(vec2(f,8.)));float r=.002+.005*hash(vec2(f,9.));c+=vec3(.35,.8,1.)*smoothstep(r,.0,length(p-a))*.3;}
   return vec4(finish(c,uv),1.);`],
  'crew-core': [320, 320, 1, `
   vec2 q=(uv-.5)*2.;float d=length(q);float n=fbm(q*3.+5.);float s=exp(-d*3.4)*(1.1+.7*n)-.04;s*=smoothstep(1.,.55,d);
   return vec4(mix(vec3(.05,.45,1.),vec3(.8,1.,1.),exp(-d*5.)),clamp(s,0.,1.));`],
  'crew-arc': [1200, 120, 6, `
   // Six discharges, each on its own way between two contacts.
   float best=0.;for(int k=0;k<2;k++){float K=float(k),y=.5,amp=.33;float x=uv.x;float n=0.,f=5.,a=1.;
     for(int o=0;o<5;o++){n+=a*(noise(vec2(x*f,frame*7.3+K*19.+float(o)))-.5);f*=2.1;a*=.55;}
     y+=n*amp*sin(3.1416*x);float d=abs(uv.y-y);float live=step(.32,hash(vec2(frame,K+2.)));best+=live*(exp(-d*110.)*1.2+exp(-d*17.)*.32)*(k==0?1.:.55);}
   best*=smoothstep(0.,.03,uv.x)*smoothstep(1.,.97,uv.x);float s=clamp(best,0.,1.);return vec4(mix(vec3(.25,.6,1.),vec3(1.),smoothstep(.55,1.,best)),s);`],
  'crew-mechanic': [960, 480, 1, `
   p.y-=.14;vec3 base=steel(p*1.15+vec2(.2,.1),vec3(.17,.155,.13));vec2 w=p-vec2(1.32,.50);float d=length(w);
   vec3 c=base*(.10+1.5*exp(-d*2.6)*vec3(1.,.80,.62)+.55*exp(-d*7.)*vec3(.7,.9,1.));
   // The seam that is being closed: cold scales on the left, still red near the torch.
   float y=.5+.035*sin(p.x*3.)+.012*fbm(p*9.);float seam=abs(p.y-y);float done=smoothstep(1.34,1.31,p.x)*smoothstep(.35,.45,p.x);
   float scales=.5+.5*sin(p.x*190.-abs(p.y-y)*130.);vec3 bead=vec3(.32,.31,.30)*(.35+.8*scales)*(1.-.5*smoothstep(.0,.03,seam));
   bead*=(.12+1.6*exp(-d*2.4));float heat=exp(-(1.33-p.x)*5.5);bead+=vec3(1.,.27,.03)*heat*1.6*(.6+.4*scales)+vec3(1.,.75,.35)*pow(heat,5.);
   c=mix(c,bead,done*smoothstep(.030,.022,seam));
   // The rest of the crack, with water seeping out.
   float jag=y+.02*(noise(vec2(p.x*22.,1.))-.5);float open=smoothstep(1.33,1.36,p.x)*smoothstep(1.82,1.7,p.x);
   c=mix(c,vec3(.0,.01,.012),open*smoothstep(.014,.005,abs(p.y-jag)));
   float wet=open*step(p.y,jag)*smoothstep(.45,.75,fbm(vec2(p.x*24.,p.y*1.6)))*exp((p.y-jag)*2.);c=mix(c,c*.45+vec3(.05,.09,.1)*exp(-d*2.),wet*.8);
   c+=vec3(1.,.5,.18)*exp(-d*3.4)*.16;return vec4(finish(c,uv),1.);`],
  'crew-sparks': [1600, 160, 10, `
   // Metal that burns while it flies: ten moments that follow one another in a circle.
   vec2 q=(uv-vec2(.5,.56));vec3 c=vec3(0.);float a=0.;float T=frame/count;
   for(int i=0;i<46;i++){float f=float(i);float born=hash(vec2(f,1.)),life=.42+.5*hash(vec2(f,2.));float t=fract(T-born)/life;if(t>1.)continue;
     float an=-1.57+(hash(vec2(f,3.))-.5)*4.6;float v=.30+.55*hash(vec2(f,4.));vec2 dir=vec2(cos(an),sin(an))*v;
     vec2 at=dir*t+vec2(0.,-.42)*t*t;vec2 before=dir*max(0.,t-.075)+vec2(0.,-.42)*pow(max(0.,t-.075),2.);
     float d=seg(q,before,at);float s=(1.-t)*(exp(-d*420.)*1.2+exp(-d*85.)*.22);
     c+=mix(vec3(1.,.86,.55),vec3(1.,.32,.05),t)*s;a+=s;}
   // The torch itself never burns evenly.
   float on=.62+.38*hash(vec2(frame,9.));float d=length(q);float core=on*(exp(-d*46.)*2.6+exp(-d*13.)*.62+exp(-d*5.2)*.16);
   float star=on*(exp(-abs(q.y)*160.)*exp(-abs(q.x)*13.)+exp(-abs(q.x)*160.)*exp(-abs(q.y)*18.))*.6;
   c+=mix(vec3(.45,.78,1.),vec3(1.),exp(-d*26.))*(core+star);a+=core+star;
   vec2 e=abs(uv-.5)*2.;float cut=smoothstep(1.,.82,max(e.x,e.y));a=clamp(a*cut,0.,1.);return vec4(clamp(c/max(max(c.r,max(c.g,c.b)),.001),0.,1.),a);`],
  'crew-smoke': [320, 320, 1, `
   vec2 q=(uv-.5)*2.;float d=length(q+.25*(vec2(fbm(q*2.),fbm(q*2.+9.))-.5));float n=fbm(q*2.4+3.);
   float s=smoothstep(.95,.1,d)*smoothstep(.25,.8,n)*.75;return vec4(vec3(.62,.60,.58)*(.55+.6*n),s);`],
  'crew-securityOfficer': [960, 480, 1, `
   // The dark outside, with a ridge below and a lamp's light that dies a few meters away.
   vec3 c=mix(vec3(.0,.012,.02),vec3(.012,.085,.105),smoothstep(-.1,1.1,p.y+.25*fbm(p*1.6)));
   c+=vec3(.01,.10,.12)*fbm(p*vec2(2.,3.)+2.)*.5;
   for(int i=0;i<4;i++){float L=float(i);float h=.50-.09*L+.34*fbm(vec2(p.x*(1.1+.5*L)+L*7.,L))-.12;float g=fbm(p*vec2(9.+5.*L,14.+5.*L));
    vec3 rock=mix(vec3(.010,.055,.068),vec3(.004,.012,.016),L/3.)*(.6+.9*g);float edge=exp(-max(0.,h-p.y)*24.);rock+=vec3(.015,.10,.11)*edge*(1.-L*.22)*g;
    c=mix(c,rock,smoothstep(h+.004,h-.004,p.y));}
   for(int i=0;i<60;i++){float f=float(i);vec2 o=vec2(hash(vec2(f,3.))*2.,hash(vec2(f,4.)));float r=.0018+.007*pow(hash(vec2(f,5.)),4.);c+=vec3(.25,.5,.5)*smoothstep(r,r*.2,length(p-o))*(.08+.22*hash(vec2(f,6.)));}
   return vec4(finish(c,uv),1.);`],
  'crew-beam': [1024, 512, 1, `
   // From the lamp in the middle, around which it turns, to where the water swallows it at the left.
   float x=1.-uv.x*2.;if(x<-.12)return vec4(0.);float y=(uv.y-.5)*2.;float X=max(x,0.);float w=.045+.62*X;float n=.72+.55*fbm(vec2(X*7.,y*4.+3.));
   float s=x<0.?0.:exp(-pow(y/w,2.)*3.2)*exp(-X*2.1)*n*smoothstep(0.,.02,x);s+=exp(-length(vec2(x*2.,y))*14.)*1.2;
   for(int i=0;i<50;i++){float f=float(i);vec2 o=vec2(hash(vec2(f,1.)),hash(vec2(f,2.))-.5);float r=.003+.005*hash(vec2(f,3.));s+=smoothstep(r,0.,length(vec2((x-o.x)*2.,y-o.y*o.x)))*.4*exp(-o.x*1.8);}
   s*=smoothstep(1.,.75,x)*smoothstep(1.,.8,abs(y));return vec4(vec3(.78,1.,.95),clamp(s*.85,0.,1.));`],
  'crew-beast': [640, 220, 1, `
   // Something long with too many teeth, only a shape in the murk.
   vec2 q=vec2((uv.x-.5)*2.9,(uv.y-.5));float x=q.x;float mid=.055*sin(x*2.6+.6)*smoothstep(1.2,-1.,x);float body=.20*pow(max(0.,1.-pow(abs(x-.45)/1.75,1.35)),.85);
   float tail=smoothstep(-.3,-1.35,x);body=mix(body,.016+.02*smoothstep(-1.0,-1.35,x),tail*.9);float d=abs(q.y-mid)-body;
   float back=q.y-mid-body;float spikes=.085*pow(abs(sin(x*9.)),3.)*smoothstep(-1.1,-.2,x)*smoothstep(1.,.45,x);d=min(d,max(back-spikes,-back-.05));
   // Fins, and a jaw that hangs open.
   vec2 f=rot(.75)*(q-vec2(.28,-.17));d=min(d,length(f*vec2(1.,3.4))-.24);vec2 t=q-vec2(-1.33,mid);d=min(d,abs(t.y)-.20*smoothstep(.16,-.10,t.x)*step(-.12,t.x));
   float mouth=max(abs(q.y-mid+.035)-(x-.86)*.17,.86-x);d=max(d,-mouth);float teeth=.05*abs(fract(x*21.)-.5)*2.;d=min(d,max(max(abs(abs(q.y-mid+.035)-(x-.86)*.17)-teeth,.90-x),x-1.36));
   float s=smoothstep(.014,-.014,d);float n=fbm(q*vec2(9.,13.));vec3 c=vec3(.008,.035,.042)*(.35+1.3*n)+vec3(.04,.17,.18)*smoothstep(-.075,.0,d)*smoothstep(-.02,.13,q.y-mid)*n*1.3;
   float eye=length((q-vec2(.93,mid+.092))*vec2(1.,1.15));c+=vec3(.95,.62,.20)*exp(-eye*85.)*2.;float glow=exp(-eye*24.)*.34;
   return vec4(clamp(c+vec3(.9,.5,.15)*glow*.5,0.,1.),clamp(max(s*.93,glow),0.,1.));`],
  'crew-shot': [512, 64, 1, `
   float x=uv.x,y=abs(uv.y-.5)*2.;float s=exp(-y*mix(26.,7.,x))*pow(x,1.6)*smoothstep(1.,.965,x);s+=exp(-length(vec2((x-.955)*8.,y))*6.);
   return vec4(mix(vec3(1.,.45,.10),vec3(1.,.96,.80),pow(x,4.)*exp(-y*4.)),clamp(s,0.,1.));`],
  'crew-medicalDoctor': [960, 480, 1, `
   // Inside of a vessel.
   vec2 q=(p-vec2(1.2,.62))*vec2(.62,1.);float d=length(q);vec2 u=q/max(d,.001);float far=log(d+.06);float folds=fbm(u*1.5+far*vec2(2.1,1.1)+3.);
   vec3 c=mix(vec3(.05,.0,.008),vec3(.50,.045,.04),smoothstep(.02,.75,d)*(.35+.95*folds));c+=vec3(.85,.20,.14)*pow(folds,4.)*smoothstep(.1,.6,d)*.9;
   float vein=abs(fbm(u*2.1+far*vec2(1.2,2.4)+8.)-.5);c*=.78+.40*smoothstep(.0,.06,vein);c*=.40+.75*smoothstep(1.1,.2,d);
   for(int i=0;i<14;i++){float f=float(i);vec2 o=vec2(hash(vec2(f,3.))*2.,hash(vec2(f,4.)));float r=.02+.05*hash(vec2(f,5.));vec2 e=rot(f)*(p-o)*vec2(1.,1.4);float k=length(e);
    c+=vec3(.75,.07,.05)*smoothstep(r,r*.45,k)*(.45+.55*smoothstep(.0,.8*r,k))*.14;}
   return vec4(finish(c,uv),1.);`],
  'crew-cell': [224, 224, 1, `
   // A red blood cell: a disc that is thin in the middle, lit from the upper left.
   vec2 q=(uv-.5)*2.2;float r=length(q);if(r>1.04)return vec4(0.);float n=.045*(fbm(q*3.)-.5);r+=n;
   float h=sqrt(max(0.,1.-r*r))*(.32+1.7*r*r-.85*r*r*r*r);vec2 dir=r>.001?q/r:vec2(0.);float r2=r*r;
   float dh=(-r/sqrt(max(.03,1.-r2)))*(.32+1.7*r2-.85*r2*r2)+sqrt(max(0.,1.-r2))*(3.4*r-3.4*r2*r);
   vec3 N=normalize(vec3(-dh*dir*.75,1.));vec3 L=normalize(vec3(-.5,.65,.75));float df=max(0.,dot(N,L));float sp=pow(max(0.,dot(reflect(-L,N),vec3(0,0,1))),26.);
   vec3 c=vec3(.60,.035,.03)*(.22+1.05*df)+vec3(1.,.55,.45)*sp*.55+vec3(.75,.10,.06)*pow(1.-N.z,2.)*.55;c*=.86+.28*fbm(q*9.);
   return vec4(clamp(c,0.,1.),smoothstep(1.02,.965,r));`],
  'crew-pulse': [900, 110, 1, `
   // Three heartbeats that go on where they started.
   float best=0.;float px=1./900.;
   for(int i=-6;i<=6;i++){float X=uv.x+float(i)*px;float b=fract(X*3.+.02);
    float y=.10*exp(-pow((b-.26)*15.,2.))-.13*exp(-pow((b-.425)*50.,2.))+.80*exp(-pow((b-.46)*42.,2.))-.26*exp(-pow((b-.505)*46.,2.))+.17*exp(-pow((b-.70)*12.,2.));
    float k=length(vec2(float(i)*px*8.18,uv.y-(.25+y*.76)));best=max(best,exp(-k*55.)*1.3+exp(-k*12.)*.24);}
   float s=clamp(best,0.,1.);return vec4(mix(vec3(.20,1.,.60),vec3(.92,1.,.96),smoothstep(.5,1.,best)),s);`],
  'crew-assistant': [960, 480, 1, `
   // A corridor under water, with a door at the end that lets some light in.
   vec2 q=p-vec2(1.2,.64);vec2 b=abs(q)*vec2(.78,1.);float k=max(b.x,b.y);float z=.16/max(k,.02);
   vec2 wall=b.x>b.y?vec2(z*1.6,q.y/k*.6):vec2(z*1.6,q.x*.78/k*.6+3.);vec3 c=steel(wall*vec2(.9,1.),vec3(.12,.20,.19));
   float rib=smoothstep(.12,.0,abs(fract(z*1.05)-.5)-.38);c*=.65+.5*rib;c*=exp(-z*.55)*1.35*(.45+.75*smoothstep(-.6,.6,q.y));
   vec2 e=abs(q-vec2(0.,-.01))-vec2(.085,.12);float door=length(max(e,0.))-.03;c=mix(c,vec3(.10,.42,.40)*(.7+.5*fbm(p*8.)),smoothstep(.008,-.004,door));
   c+=vec3(.05,.38,.36)*exp(-max(door,0.)*6.5)*.62;float caustic=pow(1.-abs(fbm(p*vec2(5.,8.)+vec2(fbm(p*6.),0.))-.5)*2.,9.);c+=vec3(.25,.75,.68)*caustic*.22*exp(-length(q)*1.1);
   c=mix(c,vec3(.012,.085,.09),.30);
   for(int i=0;i<50;i++){float f=float(i);vec2 o=vec2(hash(vec2(f,3.))*2.,hash(vec2(f,4.)));float r=.0015+.006*pow(hash(vec2(f,5.)),4.);c+=vec3(.4,.8,.75)*smoothstep(r,r*.2,length(p-o))*.16;}
   return vec4(finish(c,uv),1.);`],
  'crew-lamp': [640, 640, 1, `
   // An emergency lamp on a cable, with its cone of light in the water. It hangs from the middle, around which it swings.
   if(uv.y>.5)return vec4(0.);vec2 q=vec2((uv.x-.5)*2.,(uv.y-.5)*2.+.14);float cone=0.;if(q.y<0.){float w=.04+(-q.y)*.60;cone=exp(-pow(q.x/w,2.)*2.4)*exp(q.y*2.7)*(.62+.6*fbm(uv*vec2(6.,5.)));}
   cone*=smoothstep(0.,.10,uv.y);float bulb=length(q*vec2(1.,.9));vec3 c=vec3(1.,.78,.42);float a=cone*.62+exp(-bulb*20.)*1.1;
   float wire=smoothstep(.007,.004,abs(q.x))*step(.02,q.y);float cap=smoothstep(.004,-.004,max(abs(q.x)-.042-.35*max(0.,.040-q.y),abs(q.y-.030)-.024));
   vec3 metal=vec3(.12,.12,.11)*(.6+1.6*smoothstep(.04,-.04,q.x));c=mix(mix(c,vec3(1.,.96,.82),exp(-bulb*28.)),metal,max(wire,cap));return vec4(c,clamp(max(a*smoothstep(.5,.47,uv.y),max(wire,cap)),0.,1.));`],
  'crew-wrench': [224, 88, 1, `
   vec2 q=vec2((uv.x-.5)*2.545,uv.y-.5);float shaft=max(abs(q.y)-.075,abs(q.x)-.78);float head=length(q-vec2(.86,0.))-.27;vec2 j=rot(.35)*(q-vec2(1.0,0.));head=max(head,-max(abs(j.y)-.105,-j.x-.13));
   float ring=abs(length(q-vec2(-.90,0.))-.165)-.065;float d=min(shaft,min(head,ring));float groove=max(abs(q.y)-.030,abs(q.x)-.60);
   float n=fbm(q*vec2(14.,20.));float rust=smoothstep(.46,.72,fbm(q*5.+3.));float edge=smoothstep(-.05,0.,d);
   vec3 c=vec3(.40,.44,.45)*(.40+.75*n)*(.62+2.2*(uv.y-.5));c=mix(c,vec3(.36,.16,.06)*(.5+n),rust*.75);c+=vec3(.5,.6,.6)*edge*smoothstep(-.1,.3,q.y+.05)*.45;c*=1.-.5*smoothstep(.0,-.012,groove);
   return vec4(clamp(c,0.,1.),smoothstep(.012,-.012,d));`],
};

const wanted = process.argv.slice(2);
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--ignore-gpu-blocklist'] });
const page = await browser.newPage();
for (const [name, [width, height, count, body]] of Object.entries(pictures)) {
  if (wanted.length > 0 && !wanted.includes(name)) continue;
  const source = `${common}
   vec4 draw(vec2 uv,vec2 p,float frame){${body}}
   void main(){vec4 sum=vec4(0.);
    for(int i=0;i<4;i++){vec2 at=gl_FragCoord.xy+vec2(mod(float(i),2.)-.5,floor(float(i)/2.)-.5)*.5;float w=size.x/count;float f=floor(gl_FragCoord.x/w);
     vec2 uv=vec2(clamp((at.x-f*w)/w,0.,1.),at.y/size.y);vec4 c=draw(uv,vec2(uv.x*w/size.y,uv.y),f);sum+=vec4(c.rgb*c.a,c.a);}
    sum/=4.;gl_FragColor=sum;}`;
  const data = await page.evaluate(
    async ({ width, height, count, source }) => {
      const canvas = Object.assign(document.createElement('canvas'), { width, height });
      const gl = canvas.getContext('webgl', { premultipliedAlpha: true, preserveDrawingBuffer: true });
      const program = gl.createProgram();
      for (const [kind, text] of [
        [gl.VERTEX_SHADER, 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}'],
        [gl.FRAGMENT_SHADER, source],
      ]) {
        const shader = gl.createShader(kind);
        gl.shaderSource(shader, text);
        gl.compileShader(shader);
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
        gl.attachShader(program, shader);
      }
      gl.linkProgram(program);
      gl.useProgram(program);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      gl.uniform2f(gl.getUniformLocation(program, 'size'), width, height);
      gl.uniform1f(gl.getUniformLocation(program, 'count'), count);
      gl.viewport(0, 0, width, height);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.finish();
      return canvas.toDataURL('image/webp', 0.82);
    },
    { width, height, count, source },
  );
  const file = Buffer.from(data.slice(data.indexOf(',') + 1), 'base64');
  writeFileSync(join(web, `src/looks/pictures/${name}.webp`), file);
  console.log(name, `${Math.round(file.length / 1024)} KB`);
}
await browser.close();
