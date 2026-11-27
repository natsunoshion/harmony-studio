// Scalar translation of fragmentKeylightBasic, LLVM IR lines 7672–7737 / 7791–7857.
// y is the original shader UV (bottom=0), not the PNG row coordinate.
export const saturate = (v: number) => Math.max(0, Math.min(1, v));
export const smooth01 = (v: number) => {
  const t = saturate(v);
  return t * t * (3 - 2 * t);
};
export function keylightProfile(
  x: number,
  y: number,
  black: boolean,
  distance = 1,
  lighting = 0.5,
) {
  const side = Math.min(1 - smooth01(x), 1 - smooth01(1 - x));
  const fall = black
    ? Math.max(
        0.2,
        Math.min(1, Math.pow(Math.abs(0.18 - y) * 1.2, 1 / distance)),
      )
    : Math.max(0.3, Math.min(1, Math.pow(Math.abs(y) * 1.1, 0.75 / distance)));
  const shaped = black
    ? (side * 0.35 + 0.65) * (1 - (1 - smooth01(side * 5)) * 0.45)
    : (side * 0.25 + 0.75) * (1 - (1 - smooth01(side / 0.15)) * 0.4);
  return { fall, shade: 1 + (shaped - 1) * lighting * fall };
}
export const bloomWeights = [
  0.227027, 0.1945946, 0.1216216, 0.054054, 0.016216,
];
export const keylightFragment = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D maskLabels;
uniform sampler2D maskCoverage;
uniform vec2 ranges[128];
uniform vec3 colors[128];
uniform float rates[128];
uniform float envelopes[128];
uniform vec4 settings; // brightness, distance, glow, lightingIntensity
uniform float activation;
layout(location=0) out vec4 base;
layout(location=1) out vec4 emissive;
void layer(int n,bool black,float coverage,inout vec4 b,inout vec4 e){
 if(n<=0||n>=128||envelopes[n]<=0.0)return;
 vec2 r=ranges[n]; float width=max(r.y-r.x,1e-8);
 float s=min(1.0-smoothstep(0.0,1.0,(uv.x-r.x)/width),1.0-smoothstep(0.0,1.0,(r.y-uv.x)/width));
 float fall=black?clamp(pow(abs(.18-uv.y)*1.2,1.0/settings.y),.2,1.0):clamp(pow(abs(uv.y)*1.1,.75/settings.y),.3,1.0);
 float shape=black?(s*.35+.65)*(1.0-(1.0-smoothstep(0.0,1.0,s*5.0))*.45):(s*.25+.75)*(1.0-(1.0-smoothstep(0.0,1.0,s/.15))*.4);
 float shade=mix(1.0,shape,settings.w*fall);
 float gate=smoothstep(0.0,1.0,(rates[n]+.075+activation)/.15);
 vec3 tint=mix(vec3(.45),colors[n],gate)*shade;
 float coverageGain=fall*coverage*(black?1.1:.9);
 float gain=coverageGain*settings.x;
 // envelope is the host adapter replacing Visiano's unavailable runtime status timing.
 b+=vec4(tint*gain,gain)*envelopes[n];
 float emission=coverageGain*settings.z*gate;
 e+=vec4(tint*emission,emission)*envelopes[n];
}
void main(){
 vec2 p=vec2(uv.x,1.0-uv.y);
 vec4 labels=texture(maskLabels,p);float coverage=texture(maskCoverage,p).b;
 base=vec4(0);emissive=vec4(0);
 layer(int(floor(labels.g*128.0)),true,coverage,base,emissive);
 layer(int(floor(labels.r*128.0)),false,1.0-coverage,base,emissive);
}`;
export const fullscreenVertex = `#version 300 es
out vec2 uv;
void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);uv=p;gl_Position=vec4(p*2.0-1.0,0,1);}`;
export const blurFragment = `#version 300 es
precision highp float;
in vec2 uv;uniform sampler2D inputTex;uniform vec2 stepSize;uniform bool thresholdPass;uniform float threshold;out vec4 result;
const float weights[5]=float[5](.227027,.1945946,.1216216,.054054,.016216);
vec3 sampleColor(vec2 p){vec3 c=texture(inputTex,p).rgb;return thresholdPass?c*smoothstep(0.0,threshold,dot(c,vec3(.2126,.7152,.0722))):c;}
void main(){vec3 c=sampleColor(uv)*weights[0];for(int i=1;i<5;i++)c+=(sampleColor(uv+float(i)*stepSize)+sampleColor(uv-float(i)*stepSize))*weights[i];result=vec4(c,1);}`;
// Host composition is deliberately explicit: original pipeline exposure/RT blending
// is not present in the extracted preset. Use source-over key color + additive bloom.
export const compositeFragment = `#version 300 es
precision highp float;
in vec2 uv;uniform sampler2D baseTex;uniform sampler2D bloomTex;uniform sampler2D emissionTex;out vec4 result;
void main(){vec4 b=texture(baseTex,uv);vec3 glow=texture(emissionTex,uv).rgb+texture(bloomTex,uv).rgb*.8;
 float a=clamp(b.a,0.0,1.0);vec3 tint=b.a>1e-6?b.rgb/b.a:vec3(0);
 vec3 rgb=tint*a+glow;float cover=max(a,max(rgb.r,max(rgb.g,rgb.b)));result=vec4(clamp(rgb,0.0,1.0),clamp(cover,0.0,1.0));}`;
// Original hueSource=0 still remaps perceptual hue through a cyclic Catmull-Rom table.
export function perceptualHue(h: number) {
  const table = [0, 0.08, 0.18, 0.35, 0.51, 0.68, 0.86];
  const q = (h - Math.floor(h)) * 7,
    i = Math.floor(q),
    t = q - i;
  const at = (n: number) => table[((n % 7) + 7) % 7] + Math.floor(n / 7);
  const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
  const value =
    0.5 *
    (2 * b +
      (c - a) * t +
      (2 * a - 5 * b + 4 * c - d) * t * t +
      (-a + 3 * b - 3 * c + d) * t * t * t);
  return value - Math.floor(value);
}
export function hsvRGB(h: number, s: number, v: number) {
  return [0, 4, 2].map(
    (offset) =>
      v *
      (1 -
        s +
        s * saturate(Math.abs(((((h * 6 + offset) % 6) + 6) % 6) - 3) - 1)),
  );
}
