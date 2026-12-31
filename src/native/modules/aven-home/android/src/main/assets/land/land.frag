#version 300 es
precision highp float;
uniform int uZero;
uniform float uNLFade;
uniform sampler2D uA0, uA1, uAD, uA2;
uniform sampler2D uAM, uAX, uAG;
uniform sampler2D uO;
uniform sampler2D uPrev;
uniform sampler2D uMirT;
uniform sampler2D uScene;
uniform float uDith8;
uniform sampler2D uSkyP, uSkyO;
uniform float uSkyOn, uOvcOn, uSkyAsp, uOvcAsp, uSkyU;
uniform float uMelt;
uniform vec2 uCam;
uniform float uMixT, uMixS, uFly, uTime, uHz, uNight, uPulseT, uImgAspect, uOAspect, uOHz, uLowCol;
uniform vec2 uRes, uDrift, uCloudOff;
uniform float uDusk;
uniform float uCloud, uRain, uSnow, uFog, uStorm, uWind, uFlash, uClear;
uniform float uSunEl, uSunX, uWarm, uLight, uCold, uAutumn;
uniform float uBody, uMirror, uWave, uSwell, uCaustic, uLights, uSand, uHeat, uRefl;
uniform float uGrain, uFalls, uSteam;
uniform vec2 uSpot;
uniform float uTrain, uSpill, uForest, uStreak;
uniform sampler2D uNP;
uniform float uNPOn;
uniform sampler2D uNT;
uniform float uEl;
uniform float uTwi, uNL, uNS, uDeep;
uniform sampler2D uMWT, uAUT;
uniform float uMW; uniform vec4 uAur;
uniform sampler2D uStarG;
uniform vec4 uSkyA, uSkyB;
uniform vec4 uBS[30], uBSC[8];
uniform float uM, uMoonVis, uMoonAmb;
uniform vec3 uMoon, uMoonPh;
uniform float uStars, uStarMir, uCityGlow, uLampOn, uBeacon, uTurb, uWinOn, uHour, uLightSet;
uniform vec3 uPZ;
uniform float uNGain;
uniform float uMoonGain;
uniform vec3 uNZen, uNHor;
uniform vec2 uAirG;
uniform float uNDet;
uniform float uNFlat;
uniform float uIce;
uniform vec2 uMote;
uniform vec4 uEv;
uniform float uWisp;
uniform float uAnvil;
uniform float uLift;
uniform vec3 uGrade;
uniform float uPiv;
uniform vec4 uInkG;
uniform vec3 uDkZ, uDkM, uDkH, uDkB, uDkCL, uDkCH, uDkT, uDkW;
uniform vec3 uDkS;
uniform float uDkOn, uDkP;
uniform float uDkThin;
uniform vec2 uBeam;
vec2 gPx = vec2(1000.0);
float gStarK = 1.0;
float gZoom = 1.0, gPush = 0.0;
vec3 gLitK = vec3(1.0);
vec3 gDayK = vec3(1.0);
vec3 gTrainLit = vec3(0.5);
float gMWB = 0.0;
#ifdef POST
out vec4 o;
#else
layout(location = 0) out vec4 o;
layout(location = 1) out vec2 oP;
#endif
flat in vec3 vN2, vN3, vN5, vN6, vN10;
uniform float uSk, uSkL;
float gOcc = 0.0;
vec3 gM = vec3(0.0);
float h12(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float vn(vec2 x) { vec2 i = floor(x), f = x - i; f = f * f * (3.0 - 2.0 * f); vec4 c = texelFetch(uAX, (ivec2(i) & 255) + ivec2(0, 1), 0); vec2 m = mix(c.xz, c.yw, f.x); return mix(m.x, m.y, f.y); }
uniform vec4 uFlP;
uniform vec4 uVe;
uniform vec4 uSn;
float lostIn(vec2 s, vec2 p, float d) {
float n = 0.62 * vn(vec2(s.x * 2.3 + 3.0, s.y * 4.2 - uSn.z)) + 0.38 * vn(vec2(s.x * 5.7, s.y * 9.0 - uSn.z * 1.7));
return smoothstep(0.0, 1.0, uVe.x * 2.1 - 0.40 * d - 0.34 * smoothstep(0.0, 0.26, uFlP.x - s.y) - 0.36 * n) * smoothstep(0.02, -0.01, p.y - uHz);
}
float gClr = 0.0;
float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < NL(5); i++) { s += a * vn(p); p = p * 2.03 + 7.1; a *= 0.5; } return s; }
float fbm3(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < NL(3); i++) { s += a * vn(p); p = p * 2.03 + 7.1; a *= 0.5; } return s; }
float lum(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
float nearF(vec2 q) { return 1.0 - smoothstep(0.28, 0.80, lum(textureLod(uA1, q, 1.0).rgb)); }
vec2 coverUV(vec2 fc, float ia, float hz, float zoom) {
vec2 uv = fc / uRes; uv.y = 1.0 - uv.y;
float sa = uRes.x / uRes.y;
vec2 s = sa < ia ? vec2(sa / ia, 1.0) : vec2(1.0, ia / sa);
uv = (uv - 0.5) * s + 0.5;
vec2 c = vec2(0.5, hz);
return (uv - c) / zoom + c;
}
float cover() { return clamp(uCloud - uClear * 0.7, 0.0, 1.0); }
vec3 sunCol() { return mix(vec3(1.0, 0.94, 0.84), uDkOn > 0.5 ? uDkS : vec3(1.0, 0.56, 0.30), uWarm); }
vec2 sunPt() { return vec2(uSunX, uHz - uSunEl); }
float openAt(vec2 q) { return smoothstep(0.10, 0.90, textureLod(uAM, clamp(q - vec2(0.0, 0.012), vec2(0.0), vec2(1.0)), 6.0).r); }
vec3 nightSky(vec2 p) {
float h = max(uHz - p.y, 0.0);
float t = pow(smoothstep(0.0, uHz * 0.9, h), mix(1.05, 0.80, uM));
vec3 zen = mix(uNZen, vec3(0.080, 0.140, 0.450), 0.42 * uM);
vec3 hor = mix(uNHor, vec3(0.265, 0.375, 0.670), 0.55 * uM);
vec3 c = mix(hor, zen, t);
c += (vec3(0.008, 0.030, 0.014) * uAirG.x * exp(-h / 0.022) + vec3(0.012, 0.005, 0.003) * uAirG.y * exp(-pow((h - 0.045) / 0.018, 2.0)))
* (1.0 - uM) * (1.0 - min(uCityGlow * 2.0, 1.0));
float dm = clamp(uCityGlow, 0.0, 1.0);
c = mix(c, vec3(0.74, 0.40, 0.34) * mix(0.60, 1.0, dm), clamp(1.15 * dm * exp(-h / mix(0.06, 0.15, dm)), 0.0, 0.85));
return c;
}
vec3 gNS02, gNS03, gNS05, gNS06, gNS10;
vec3 moonCol() { return mix(vec3(0.93, 0.95, 1.0), vec3(1.0, 0.76, 0.50), uMoonAmb); }
float face(vec2 q) {
if (textureSize(uStarG, 0).y < 592) return 0.8;
vec2 t = clamp((q * vec2(0.98, -0.98) * 0.5 + 0.5) * 80.0 - 0.5, 0.0, 78.99); ivec2 i = ivec2(t) + ivec2(0, 512); vec2 f = fract(t);
return mix(mix(texelFetch(uStarG, i, 0).r, texelFetch(uStarG, i + ivec2(1, 0), 0).r, f.x), mix(texelFetch(uStarG, i + ivec2(0, 1), 0).r, texelFetch(uStarG, i + ivec2(1, 1), 0).r, f.x), f.y);
}
vec4 skyDir(vec2 p) {
float f = uSkyB.z, tp = (uHz - 0.5) / f, cp = inversesqrt(1.0 + tp * tp), spi = tp * cp;
float y = 0.5 - p.y, rt = (p.x - 0.5) * uImgAspect;
float up = y * cp + f * spi, fw = f * cp - y * spi;
vec3 e = normalize(vec3(fw * uSkyB.x + rt * uSkyB.y, fw * uSkyB.y - rt * uSkyB.x, up));
float a = e.z * uSkyA.y - e.y * uSkyA.x, b = -e.x;
return vec4(a * uSkyA.w + b * uSkyA.z, a * uSkyA.z - b * uSkyA.w, e.y * uSkyA.y + e.z * uSkyA.x, e.z);
}
int ringK(int r) { int d = min(r, 511 - r); return d >= 85 ? 0 : d >= 41 ? 1 : d >= 20 ? 2 : d >= 10 ? 3 : d >= 5 ? 4 : d >= 3 ? 5 : d >= 1 ? 6 : 8; }
vec3 starCol(float bv) {
vec3 c = mix(vec3(0.68, 0.78, 1.0), vec3(0.86, 0.91, 1.0), smoothstep(-0.3, 0.0, bv));
c = mix(c, vec3(1.0, 0.98, 0.95), smoothstep(0.0, 0.45, bv));
c = mix(c, vec3(1.0, 0.91, 0.78), smoothstep(0.45, 1.0, bv));
return mix(c, vec3(1.0, 0.80, 0.60), smoothstep(1.0, 1.7, bv));
}
vec3 realStars(vec2 p, vec4 sd, float mlim, float fP) {
vec3 tx = skyDir(p + vec2(1.0 / gPx.x, 0.0)).xyz - sd.xyz, ty = skyDir(p + vec2(0.0, 1.0 / gPx.y)).xyz - sd.xyz;
float xx = dot(tx, tx), xy = dot(tx, ty), yy = dot(ty, ty), det = max(xx * yy - xy * xy, 1e-30);
float css = uRes.y / 832.0;
float extM = 0.20 * (1.0 / max(sd.w, 0.04) - 1.0);
float twK = 0.25 * (1.0 - smoothstep(0.0, 0.14, abs(uHz - p.y)));
float u = fract(0.5 - atan(sd.y, sd.x) / 6.2831853), v = (0.5 - asin(clamp(sd.z, -1.0, 1.0)) / 3.1415927) * 512.0;
int r0 = int(floor(v));
vec3 acc = vec3(0.0);
for (int dr = -1; dr <= NL(1); dr++) {
int r = r0 + dr; if (r < 0 || r > 511) continue;
int n = 1024 >> ringK(r);
int i0 = int(floor(u * float(n)));
for (int di = -1; di <= NL(1); di++) {
int i = (i0 + di + n) % n;
for (int sl = 0; sl < NL(2); sl++) {
vec4 t = texelFetch(uStarG, ivec2(2 * i + sl, r), 0);
float m, bv; vec2 off;
if (t.g > 0.0) {
int pos = int(t.r * 255.0 + 0.5);
off = (vec2(float(pos >> 4), float(pos & 15)) + 0.5) / 16.0;
m = 7.5 - (t.g * 255.0 - 1.0) * 9.0 / 254.0; bv = t.b * 2.4 - 0.4;
} else {
if (sl == 1) break;
vec2 cid = vec2(float(i), float(r));
if (h12(cid * 0.731 + 3.7) > fP) break;
off = vec2(h12(cid + 1.9), h12(cid + 5.3)) * 0.9 + 0.05;
m = 7.6 + 1.4 * h12(cid + 8.1); bv = 1.6 * h12(cid + 2.2) - 0.1;
}
float su = (float(i) + off.x) / float(n), sv = (float(r) + off.y) / 512.0;
float sra = (0.5 - su) * 6.2831853, sde = (0.5 - sv) * 3.1415927;
vec3 d = vec3(cos(sde) * cos(sra), cos(sde) * sin(sra), sin(sde)) - sd.xyz;
float dx = dot(d, tx), dy = dot(d, ty);
float rr = length(vec2(dx * yy - dy * xy, dy * xx - dx * xy) / det);
if (rr > 4.0) continue;
float me = m + extM;
float ar = 0.80 * exp2(0.6 * (5.5 - me)) * (m > 7.55 ? 0.7 : 1.0);
float vis = m > 7.55 ? 1.0 : smoothstep(mlim + 0.4, mlim - 0.6, me);
float pk = min(ar, 1.4), sg = min(0.80 * (1.0 + 0.45 * log2(max(ar / 1.4, 1.0))), 1.7);
pk *= 1.0 + twK * sin(uTime * (2.0 + 4.0 * fract(m * 7.13)) + 40.0 * fract(su * 917.3));
float sg2 = max(sg * uSk, min(sg, 0.62)); pk *= sg * uSk * sg * uSk / (sg2 * sg2);
acc += starCol(bv) * pk * vis * exp(-rr * rr / (sg2 * sg2));
}
}
}
for (int k = 0; k < NL(30); k++) {
vec3 d = uBS[k].xyz - sd.xyz;
if (dot(d, d) > 4e-4) continue;
float dx = dot(d, tx), dy = dot(d, ty);
float rr = length(vec2(dx * yy - dy * xy, dy * xx - dx * xy) / det) / css;
float me = uBS[k].w + extM;
acc += starCol(uBSC[k / 4][k % 4]) * 0.12 * exp2(0.66 * (1.0 - me)) * smoothstep(mlim + 0.4, mlim - 0.6, me) * exp(-rr / 1.5);
}
return acc;
}
vec3 nightLights(vec3 c, vec2 p) {
float skyK = smoothstep(0.92, 1.0, textureLod(uAM, p, 1.5).r);
vec2 mrb = texture(uAM, p).rb;
#ifdef F_GAPS
mrb.x = mix(mrb.x, mrb.y, smoothstep(-1.5, -5.0, uEl));
#endif
float glowK = smoothstep(0.05, 0.5, mrb.x);
float calmT = mix(0.28, 1.0, smoothstep(0.26, 0.40, p.y));
vec3 mwC = vec3(0.0); gMWB = 0.0;
vec4 sd = skyDir(p);
float kMC = max(smoothstep(0.9925, 0.9995, dot(sd.xyz, vec3(0.0548, 0.3415, -0.9383))),
smoothstep(0.9976, 0.9998, dot(sd.xyz, vec3(0.2874, 0.0674, -0.9554))));
float ext = exp2(-0.266 * (1.0 / max(sd.w, 0.04) - 1.0)), airK = smoothstep(-0.005, 0.06, sd.w);
if (uMW > 0.001) {
vec3 mw = textureLod(uMWT, vec2(fract(0.5 - atan(sd.y, sd.x) / 6.2831853), 0.5 - asin(clamp(sd.z, -1.0, 1.0)) / 3.1415927), 0.0).rgb;
vec3 ml = max(mw - 0.19, 0.0) / 0.81;
gMWB = clamp(lum(ml) * 2.2, 0.0, 1.0) * uMW * glowK * ext;
vec3 sh = 1.0 - exp(-3.0 * ml * ml / (ml + 0.12));
float sl = lum(sh);
sh = mix(vec3(sl), sh, smoothstep(0.15, 0.50, sl) * (1.0 - kMC));
sh *= 1.0 - 0.45 * kMC;
float mwT = calmT * mix(0.8, 1.0, smoothstep(0.30, 0.36, p.y));
mwC = sh * mix(vec3(0.80, 0.84, 1.16), vec3(1.16, 0.96, 0.92), smoothstep(0.10, 0.55, sl)) * 0.86 * uMW * mwT * glowK * ext * airK;
c *= 1.0 - vec3(0.05, 0.05, 0.30) * clamp(sl * 1.8, 0.0, 1.0) * uMW * mwT * glowK * ext * airK * (1.0 - kMC) * gStarK;
}
c += mwC * gStarK;
vec2 mv = (p - uMoon.xy) * vec2(uImgAspect, 1.0);
float md = length(mv);
if (uStars > 0.001) {
float mlim = mix(-1.0, 6.2, pow(uStars, 0.4)) + 1.3 * uDeep * (1.0 - uM) * smoothstep(0.5, 1.0, uStars);
float fP = (0.015 + 0.35 * gMWB + 0.55 * kMC * uMW) * smoothstep(6.6, 7.2, mlim);
vec3 st = realStars(p, sd, mlim, fP) * gStarK * skyK * airK;
st *= mix(0.5, 1.0, smoothstep(0.30, 0.36, p.y));
st *= mix(1.0, smoothstep(0.05, 0.115, md), uMoonVis * uM) * (1.0 - 0.80 * gClr);
float cap = mix(1.3, 0.34, 1.0 - smoothstep(0.30, 0.36, p.y)), mx = max(st.r, max(st.g, st.b));
if (mx > cap) st *= cap / mx;
c += st * uNS;
}
#ifdef F_AUR
if (uAur.x > 0.001) {
float h = uHz - p.y - uAur.w;
if (h > -0.002 && h < uAur.y * 0.45) {
float xs = p.x * uImgAspect;
vec3 au = vec3(0.0);
for (int i = 0; i < NL(2); i++) {
float fi = float(i);
float cx = xs - (0.22 + 0.10 * fi) - 0.02 * sin(uTime * 0.003 + fi);
float fold = fbm3(vec2(xs * (2.1 + 0.7 * fi) + fi * 5.3 + uTime * 0.004, fi * 3.1 + uTime * 0.0015)) - 0.5;
float fold2 = fbm3(vec2(xs * (6.5 + 2.0 * fi) - fi * 2.9 - uTime * 0.007, 7.7 + fi)) - 0.5;
float b = uAur.y * (0.030 + 0.040 * fi) + uAur.y * (0.028 - 0.22 * cx * cx)
+ uAur.y * (0.11 * fold + 0.035 * fold2 + 0.004 * sin(xs * 19.0 - fi * 1.7 - uTime * 0.02));
float v = (h - b) / (uAur.y * (0.17 + 0.08 * fi));
if (v < -0.05 || v > 1.0) continue;
float u = xs * (0.75 - 0.20 * fi) + uTime * (0.004 + 0.002 * fi) + fi * 0.41;
vec3 sa = textureLod(uAUT, vec2(u, mix(0.955, 0.02, pow(clamp(v, 0.0, 1.0), 0.8))), 0.0).rgb * smoothstep(-0.05, 0.0, v);
sa = max(sa - 0.035, 0.0); sa = sa * 1.55 / (0.55 + sa);
sa *= 1.0 - smoothstep(0.70, 1.0, v);
sa *= mix(1.30, 0.80, smoothstep(0.0, 0.40, v));
sa *= 0.30 + 0.70 * smoothstep(0.30, 0.70, fbm3(vec2(xs * 3.4 + fi * 7.0 - uTime * 0.006, 2.0 + fi)));
float pinkK = smoothstep(0.58, 0.78, fbm3(vec2(xs * 1.6 + uTime * 0.003, 9.0 + fi)));
sa += vec3(0.30, 0.03, 0.14) * pinkK * smoothstep(0.07, 0.0, v) * smoothstep(-0.05, 0.0, v);
sa = vec3(sa.r * 0.75 + sa.g * 0.10, sa.g, sa.b * 0.55) * (1.0 - 0.35 * smoothstep(0.5, 1.0, v));
au += sa * (1.0 - 0.40 * fi) * (fi > 0.5 ? uAur.z : 1.0);
}
au *= smoothstep(-0.002, 0.012, h) * (1.0 - 0.4 * uM);
c += au * uAur.x * 0.42 * glowK * calmT;
}
}
#endif
if (uMoonVis > 0.001) {
vec3 mc = moonCol();
float R = uMoon.z, haze = 0.4 + 0.6 * max(uFog, cover());
float fr = 0.5 + 0.5 * cos(uMoonPh.z);
c += mc * uMoonVis * (0.10 * exp(-max(md - R, 0.0) / (0.022 * haze + 0.008)) + 0.05 * exp(-md / (0.11 * haze + 0.03))) * (0.25 + 0.75 * fr) * mix(0.3, 1.0, uNS) * mix(1.0, 0.45, uForest);
if (md < R * 1.1) {
vec2 q = vec2(mv.x, -mv.y) / R;
float z = sqrt(max(1.0 - dot(q, q), 0.0));
vec3 L = vec3(uMoonPh.xy * sin(uMoonPh.z), cos(uMoonPh.z));
float lit = smoothstep(-0.04, 0.10, dot(vec3(q, z), L));
float fc = face(q), alb = mix(mix(0.66, 0.56, uMoonAmb), 1.04, fc);
vec3 disc = mc * 0.95 * alb * lit;
float px = 1.2 / gPx.y;
float edge = 1.0 - smoothstep(R - px, R + px, md);
float a = edge * uMoonVis * mix(0.35, 1.0, uNS);
a *= mix(0.40, 1.0, smoothstep(0.30, 0.37, uMoon.y));
vec3 dm = c + max(vec3(0.97, 0.98, 1.0) - c, 0.0) * lit * mix(0.20, 0.62, fc) * edge * uMoonVis * mix(0.40, 1.0, smoothstep(0.30, 0.37, uMoon.y));
c = mix(dm, mix(c, disc + c * (1.0 - lit) + mc * 0.03 * (1.0 - lit), a), smoothstep(0.05, 0.6, uNS));
}
}
return c;
}
vec3 duskSky(vec2 p) {
float hh = clamp((uHz - p.y) / max(uHz, 0.05), 0.0, 1.0);
vec3 c = mix(uDkH, uDkM, smoothstep(0.0, uDkW.x, hh));
c = mix(c, uDkZ, smoothstep(uDkW.x * 0.6, 1.0, hh));
float away = 1.0 - exp(-pow((p.x - uSunX) / 0.55, 2.0));
float down = smoothstep(0.03, -0.015, uSunEl) * smoothstep(-0.11, -0.05, uSunEl);
c = mix(c, mix(vec3(lum(uDkZ)), uDkZ, 0.6) * 1.25, away * down * (1.0 - smoothstep(0.02, 0.10, hh)) * 0.75);
c = mix(c, uDkB, away * down * exp(-pow((hh - 0.17) / 0.08, 2.0)) * 0.65);
return c;
}
vec3 skyBase(vec2 p) {
vec3 lo = mix(texture(uAG, vec2(1.0 / 6.0, p.y)).rgb, texture(uAG, vec2(5.0 / 6.0, p.y)).rgb, uDusk), dy = texture(uAG, vec2(0.5, p.y)).rgb;
if (uDkOn > 0.5) lo = duskSky(p);
vec3 c = mix(lo, dy, uMixS);
float h = max(uHz - p.y, 0.0);
{
float hh = clamp(h / max(uHz, 0.05), 0.0, 1.0);
vec3 deep = mix(vec3(0.60, 0.78, 0.92), vec3(0.36, 0.56, 0.86), smoothstep(0.0, 0.40, hh));
deep = mix(deep, vec3(0.58, 0.72, 0.90), smoothstep(0.36, 0.12, p.y));
c = mix(c, deep, 0.75 * uLight * (1.0 - uNS) * (1.0 - 0.75 * uWarm));
}
vec2 dv = (p - sunPt()) * vec2(uImgAspect, 1.0);
float near = exp(-length(dv) * 2.2);
c += sunCol() * near * 0.16 * (0.4 + uWarm) * (1.0 - smoothstep(0.0, 0.35, h) * 0.5) * (1.0 - uNS);
{
float gh = uWarm * smoothstep(0.015, 0.07, uSunEl) * (1.0 - uNS) * (1.0 - 0.5 * smoothstep(0.45, 1.0, cover()));
float low = 1.0 - smoothstep(0.0, 0.30, h / max(uHz, 0.05));
c = mix(c, vec3(lum(c)) * vec3(1.07, 1.0, 0.89), 0.55 * gh * low * low);
}
{
float gW = uWarm * smoothstep(-0.01, 0.03, uSunEl) * (1.0 - uNS);
float L = lum(c), hot = smoothstep(0.78, 0.98, L) * gW;
if (hot > 0.0) {
vec3 hue = mix(vec3(1.0, 0.84, 0.70), vec3(1.0, 0.93, 0.83), near);
float Lt = 0.78 + 0.13 * (1.0 - exp(-(L - 0.78) / 0.13));
vec3 cT = hue / lum(hue) * Lt;
cT *= min(1.0, 0.97 / max(max(cT.r, cT.g), cT.b));
c = mix(c, cT, hot);
}
}
float cov = cover();
float grey = uSkyOn > 0.5 ? smoothstep(0.45, 1.0, cov) : cov;
c = mix(c, vec3(lum(c)) * vec3(0.93, 0.95, 0.99) * mix(1.0, 0.72, uRain * 0.6 + uStorm * 0.4), grey * 0.85 * (1.0 - uNS));
if (uNS > 0.0) {
vec3 n = nightSky(p) * (1.0 + 1.2 * (1.0 - smoothstep(0.30, 0.85, uNS)));
n = mix(n, mix(vec3(lum(n)), n, 0.55) * mix(1.0, 0.86, uRain * 0.6 + uStorm * 0.4), grey * 0.6);
float side = 0.40 + 0.60 * exp(-pow((p.x - uSunX) / 0.75, 2.0));
vec3 bandC = vec3(0.52, 0.25, 0.10) * exp(-h / 0.05) * side * (1.0 - smoothstep(0.30, 1.0, uNS)) * (1.0 - cov * 0.7);
c = mix(c, n, clamp(uNS * (1.0 + 1.1 * smoothstep(0.0, uHz * 0.8, h)), 0.0, 1.0)) + bandC * smoothstep(0.0, 0.25, uNS);
}
return c;
}
float fbm6(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < NL(6); i++) { s += a * vn(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 3.7; a *= 0.5; } return s; }
vec4 clouds(vec2 p) {
float h = uHz - p.y;
if (h <= 0.0) return vec4(0.0);
float cov = cover();
float z = 1.0 / (h + 0.22);
vec2 cp = vec2((p.x - 0.5) * (0.9 + 0.5 * z) * 2.2, 3.1 * z);
float T = uTime;
vec2 wind = uCloudOff;
vec2 q = cp * 1.1 + wind;
q += (vec2(fbm3(q * 0.5 + 1.7), fbm3(q * 0.5 + 9.2)) - 0.5) * 0.45;
float n = fbm6(q) + 0.10 * (fbm3(q * 3.7 - wind * 2.0) - 0.5);
float th = mix(0.74, 0.30, cov);
th += 0.20 * gClr; float dens = smoothstep(th - 0.10 * gClr, th + 0.20 + 0.20 * gClr, n) * (1.0 - smoothstep(0.10, 0.85, gClr));
vec2 sp = sunPt() - p;
vec2 toSun = normalize(vec2(sp.x * 3.0, sp.y * 6.0) + vec2(0.0, 1e-4));
float n2 = fbm6(q + toSun * 0.10);
float lit = clamp(0.5 + (n - n2) * 4.5, 0.0, 1.0);
vec2 cq = vec2(cp.x * 0.22, cp.y * 1.3) + wind * 0.5;
float ci = smoothstep(0.56, 0.82, fbm(cq + vec2(fbm3(cq * 2.5) * 0.35, 0.0))) * (0.25 + 0.45 * (1.0 - cov));
float calm = mix(0.45, 1.0, smoothstep(0.10, 0.40, p.y));
float far = smoothstep(0.0, 0.045, h);
dens *= far * calm; ci *= far * calm * smoothstep(0.02, 0.10, h) * (1.0 - gClr);
vec3 sky = skyBase(p), sc = sunCol();
float storm = max(uRain * 0.7, uStorm);
vec3 shade = mix(sky * 0.84, vec3(0.60, 0.64, 0.72), 0.45 * uLight) * mix(1.0, 0.62, storm);
vec3 litC = mix(shade * 1.22, sc * mix(0.45, 1.0, uLight), 0.70 * (1.0 - cov * 0.6));
vec3 c = mix(shade, litC, lit);
float vis = (1.0 - cov) * smoothstep(-0.04, 0.0, uSunEl);
vec2 dv = (p - sunPt()) * vec2(uImgAspect, 1.0);
c += sc * dens * (1.0 - dens) * 3.0 * exp(-length(dv) * 5.0) * 0.6 * vis;
c = min(c, vec3(0.99));
vec3 cc = mix(sky, litC, 0.55);
float a = clamp(dens * 0.92 + ci * 0.40 * (1.0 - dens), 0.0, 1.0);
vec3 col = (c * dens * 0.92 + cc * ci * 0.40 * (1.0 - dens)) / max(a, 1e-3);
return vec4(col, a);
}
vec4 photoClouds(vec2 p) {
float h = uHz - p.y;
if (h <= 0.0) return vec4(0.0);
float cov = cover();
float v = clamp(p.y / uHz, 0.002, 0.998);
float sx = (p.x - 0.5) * uImgAspect / uHz;
vec2 uvP = vec2(sx / uSkyAsp + 0.5 + uSkyU, v);
float gS = smoothstep(0.0, 0.55, gClr); vec3 s = texture(uSkyP, uvP, 5.0 * gS).rgb;
float wob = (fbm3(uvP * vec2(9.0, 6.0) + vec2(uTime * 0.010, uTime * 0.004)) - 0.5) * 0.14;
float th = mix(0.60, -0.06, smoothstep(0.05, 0.85, cov)) + wob + 0.80 * uNS * (1.0 - smoothstep(0.15, 0.45, cov));
th += uDkThin * smoothstep(0.17, 0.03, uSunEl) * (1.0 - smoothstep(0.35, 0.75, cov));
float gO = gClr > 0.01 && gClr < 0.99 ? clamp(gClr + (fbm3(uvP * vec2(34.0, 22.0) + 3.7) - 0.5) * 6.0 * gClr * (1.0 - gClr), 0.0, 1.0) : gClr;
th += 0.60 * gO;
{ vec2 sf = textureLod(uSkyP, uvP, 2.8).gb; s.gb = mix(s.gb, sf, vec2(0.65, 0.50) * (1.0 - uNS) * (1.0 - smoothstep(0.35, 0.75, cov))); }
float aP = s.g * smoothstep(th - 0.10 * uNS - 0.10 * gS - 0.08, th + 0.22 + 0.16 * uNS + 0.10 * gS + 0.14, s.b + s.g * 0.35) * (1.0 - smoothstep(0.10, 0.80, gO));
float kP = s.r * 1.2;
float wC = uWarm * smoothstep(0.17, 0.05, uSunEl);
vec3 sky = skyBase(p), sc = mix(vec3(1.0, 0.94, 0.84), uDkOn > 0.5 ? uDkS : vec3(1.0, 0.56, 0.30), max(wC, 0.45 * uWarm));
float storm = max(uRain * 0.7, uStorm);
vec2 dv = (p - sunPt()) * vec2(uImgAspect, 1.0);
float sd = length(dv);
float vis = (1.0 - cov) * smoothstep(-0.04, 0.0, uSunEl);
vec3 sun = mix(sc, vec3(1.0, 0.99, 0.97), 0.65 * (1.0 - wC));
vec3 shade = mix(sky * 0.80, vec3(0.60, 0.65, 0.76), 0.5 * uLight) * mix(1.0, 0.64, storm);
vec3 litC = mix(shade * 1.25, sun * mix(0.42, 1.02, uLight), 0.82 * (1.0 - smoothstep(0.45, 1.0, cov) * 0.55));
litC += sc * exp(-sd * 2.6) * 0.22 * vis * (0.4 + uWarm);
float kB = textureLod(uSkyP, uvP, 3.0).r * 1.2, kL = mix(kP, kB, 0.9 * wC);
float twl = smoothstep(0.04, -0.02, uSunEl) * (1.0 - smoothstep(0.35, 0.80, uNS));
float lt = smoothstep(0.30, 1.0, mix(kP, kB, 0.7 * twl)), ltSet = 0.0, ltG = 0.5;
float ltD = lt;
if (wC > 0.0) {
vec2 ts = (sunPt() - p) * vec2(uImgAspect, 1.0);
ts = normalize(ts + vec2(0.0, 1e-4)) * 0.05;
vec2 so = vec2(ts.x / (uHz * uSkyAsp), ts.y / uHz), sv = vec2(0.0, 0.04 / uHz);
float gB = textureLod(uSkyP, uvP, 4.0).g, gS = textureLod(uSkyP, uvP + so, 4.0).g;
float gU = textureLod(uSkyP, uvP - sv, 4.0).g, gD = textureLod(uSkyP, uvP + sv, 4.0).g;
float side = clamp(0.5 + (gB - gS) * 2.2, 0.0, 1.0);
float base = clamp(0.5 + (gU - gD) * 1.6, 0.0, 1.0);
float wb = 0.30 + 0.20 * smoothstep(0.03, -0.04, uSunEl);
ltG = smoothstep(0.10, 0.90, 0.25 + 0.75 * mix(side, max(side, base), 0.5));
float ltW = smoothstep(0.15, 0.85, mix(side, max(side, base), wb)) * mix(1.0, smoothstep(0.25, 0.90, kL), 0.3) + 0.2 * smoothstep(0.9, 1.2, kL);
float gT = mix(s.g, textureLod(uSkyP, uvP, 2.6).g, 0.75);
ltW = max(ltW, 0.75 * (1.0 - smoothstep(0.10, 0.65, gT)));
vec2 so1 = so * 0.28, so2 = so * 0.62, sv1 = sv * 0.35;
float gB2 = textureLod(uSkyP, uvP, 3.6).g;
float sideN = clamp(0.5 + (gB2 - 0.5 * (textureLod(uSkyP, uvP + so1, 3.6).g + textureLod(uSkyP, uvP + so2, 3.9).g)) * 2.6, 0.0, 1.0);
float baseN = clamp(0.5 + (textureLod(uSkyP, uvP - sv1, 3.6).g - textureLod(uSkyP, uvP + sv1, 3.6).g) * 2.2, 0.0, 1.0);
ltSet = max(smoothstep(0.38, 1.0, mix(sideN, max(sideN, baseN), wb)), 0.8 * (1.0 - smoothstep(0.10, 0.65, gT)) * smoothstep(0.50, 0.85, sideN));
ltSet *= mix(1.0, exp(-sd * 2.2), uDkW.z);
ltW = mix(ltW, 0.30 + 0.62 * smoothstep(0.35, 0.95, s.g), uWisp);
lt = mix(lt, clamp(ltW, 0.0, 1.0), wC);
float up = clamp(1.0 - p.y / uHz, 0.0, 1.0);
vec3 tint = mix(uDkCL, uDkCH, smoothstep(0.12, 0.62, up));
litC = mix(litC, litC * tint, wC);
litC = mix(litC, vec3(lum(litC)) * vec3(1.0, 0.90, 1.04), 0.32 * wC * smoothstep(0.55, 1.0, up));
litC = mix(litC, vec3(lum(litC)) * vec3(1.0, 0.97, 0.98), uDkP * wC);
}
vec3 shW = mix(shade, vec3(lum(shade)) * vec3(1.02, 0.93, 1.0), 0.35 * wC);
vec3 cP = mix(shW * mix(vec3(1.0), vec3(0.84, 0.78, 0.98), wC), litC, lt) * (0.64 + 0.36 * min(kP, 1.0));
float gh = smoothstep(0.012, 0.05, uSunEl) * smoothstep(0.0, 0.08, wC) * (1.0 - uWisp);
if (gh > 0.0) {
float wN = clamp(wC * 1.6, 0.0, 1.0);
vec3 litD = mix(shade * 1.25, vec3(1.0, 0.99, 0.97) * mix(0.42, 1.02, uLight), 0.82 * (1.0 - smoothstep(0.45, 1.0, cov) * 0.55));
vec3 shG = mix(shade, vec3(lum(shade)) * vec3(0.98, 0.99, 1.02), 0.25) * mix(1.0, 0.93, wN);
vec3 cG = mix(shG, litD, ltD) * (0.64 + 0.36 * min(kP, 1.0));
float sw = smoothstep(0.55, 0.95, ltG);
cG *= mix(1.0, 0.91, wN * (1.0 - sw));
vec3 apr = mix(vec3(1.0, 0.93, 0.82), uDkCL / max(max(uDkCL.r, uDkCL.g), uDkCL.b), 0.3);
apr = mix(apr, vec3(1.0, 0.82, 0.62), smoothstep(0.07, 0.025, uSunEl));
cG *= mix(vec3(1.0), apr, (0.12 + 0.78 * sw * smoothstep(0.20, 0.90, ltD)) * wN);
vec2 tsN = normalize((sunPt() - p) * vec2(uImgAspect, 1.0) + vec2(0.0, 1e-4));
vec2 stU = vec2(tsN.x / (uHz * uSkyAsp), tsN.y / uHz);
float tau = 0.0;
tau += textureLod(uSkyP, uvP + stU * 0.014, 3.0).g;
tau += textureLod(uSkyP, uvP + stU * 0.032, 3.0).g;
tau += textureLod(uSkyP, uvP + stU * 0.058, 3.2).g;
tau += textureLod(uSkyP, uvP + stU * 0.092, 3.4).g;
tau += textureLod(uSkyP, uvP + stU * 0.135, 3.6).g;
float lit4 = smoothstep(0.08, 0.80, exp(-0.32 * tau));
float thin4 = 1.0 - smoothstep(0.10, 0.65, mix(s.g, textureLod(uSkyP, uvP, 2.6).g, 0.75));
float Lsk = lum(sky), near = exp(-sd * 2.2);
vec3 hW = mix(vec3(1.0, 0.93, 0.84), vec3(1.0, 0.84, 0.66), smoothstep(0.07, 0.025, uSunEl));
hW = mix(hW, vec3(1.0, 0.86, 0.70), 0.6 * near);
float Llit = min(0.93, mix(Lsk * 0.97, max(Lsk * 1.22, Lsk + 0.12), 1.0 - smoothstep(0.76, 0.92, Lsk)));
vec3 cLit = hW / lum(hW) * Llit;
cLit *= min(1.0, 0.96 / max(max(cLit.r, cLit.g), cLit.b));
vec3 cSh = mix(vec3(Lsk), sky, 0.40) * 0.88;
vec3 c4 = mix(cSh, cLit, lit4) * (0.92 + 0.08 * min(kP, 1.0));
c4 = mix(c4, mix(sky * 1.04, c4, 0.45), 0.8 * thin4 * (1.0 - near));
vec3 cGlow = vec3(1.0, 0.86, 0.70) / lum(vec3(1.0, 0.86, 0.70)) * min(0.90, Lsk * 1.02);
c4 = mix(c4, cGlow, 0.7 * thin4 * near);
float w4 = wN * smoothstep(0.125, 0.06, uSunEl);
cG = mix(cG, c4, w4);
cG += sc * exp(-sd * 2.6) * 0.10 * vis * wN;
cP = mix(cP, cG, gh);
lt = mix(lt, mix(ltG, lit4, w4), gh);
}
float sset = smoothstep(0.12, 0.03, uSunEl) * wC * (1.0 - uWisp) * (1.0 - gh);
vec3 bodyS = mix(vec3(lum(sky)), sky, 0.35) * vec3(1.0, 0.95, 0.99) * 0.88;
float dip = smoothstep(0.018, -0.09, uSunEl), Ls = lum(sky);
vec3 salm = mix(vec3(1.0, 0.69, 0.58), vec3(1.0, 0.66, 0.76), dip);
vec3 hueL = mix(salm, uDkCH / max(max(uDkCH.r, uDkCH.g), uDkCH.b), 0.30);
hueL = mix(hueL, vec3(1.0, 0.88, 0.84), 0.15);
hueL /= max(lum(hueL), 1e-3);
vec3 litS = hueL * Ls * mix(1.26, 1.02, dip) * (0.92 + 0.08 * min(kP, 1.0));
litS *= min(1.0, 0.97 / max(max(litS.r, litS.g), litS.b));
float gDs = textureLod(uSkyP, uvP, 3.0).g;
float thinS = 1.0 - smoothstep(0.15, 0.70, mix(s.g, gDs, 0.6));
vec3 bodyV = mix(mix(vec3(Ls), sky, 0.80) * vec3(1.01, 0.96, 1.01) * 0.93, sky, 0.65 * thinS);
float baseS = clamp(0.5 + (textureLod(uSkyP, uvP - vec2(0.0, 0.02 / uHz), 3.2).g - textureLod(uSkyP, uvP + vec2(0.0, 0.02 / uHz), 3.2).g) * 2.0, 0.0, 1.0);
float ltU = ltSet * smoothstep(0.35, 0.85, gDs) * mix(0.55, 1.0, baseS);
cP = mix(cP, mix(bodyV, litS, ltU), min(1.0, sset * 1.7));
float sof = max(sset, twl);
if (sof > 0.0) {
vec3 sB = textureLod(uSkyP, uvP, 2.4).rgb;
float aB = sB.g * smoothstep(th - 0.10 * uNS, th + 0.22 + 0.16 * uNS, sB.b + sB.g * 0.35) * (1.0 - smoothstep(0.10, 0.80, gO));
aP = mix(aP, aB, 0.75 * sof);
}
cP = mix(cP, mix(cP, sky, 0.55), uWisp * wC * (1.0 - smoothstep(0.45, 0.95, s.g)));
aP *= mix(1.0, 0.42 * smoothstep(0.15, 0.70, s.g), uWisp * wC);
if (uWisp * wC > 0.0) {
float fib = textureLod(uSkyP, uvP, 0.5).g - textureLod(uSkyP, uvP, 2.5).g;
cP *= 1.0 + clamp(fib, -0.25, 0.25) * 1.5 * uWisp * wC;
aP *= 1.0 + clamp(fib, -0.30, 0.30) * 1.4 * uWisp * wC;
cP = mix(cP, cP * 1.16 + sc * 0.05, uWisp * wC * smoothstep(0.5, 0.95, s.g));
cP = mix(cP, vec3(1.0, 0.80, 0.84) * lum(cP) * 1.2, 0.55 * uWisp * wC);
}
cP += mix(sc, vec3(1.0, 0.96, 0.90), 0.6 * gh) * (4.0 * aP * (1.0 - aP)) * exp(-sd * 5.0) * 0.55 * mix(1.0, 0.6, gh) * vis;
cP += sc * (4.0 * aP * (1.0 - aP)) * smoothstep(0.55, 0.95, lt) * 0.16 * wC * vis * (1.0 - gh);
cP = min(cP, vec3(0.99));
if (uNS > 0.0) {
vec2 mv = (p - uMoon.xy) * vec2(uImgAspect, 1.0);
float md = length(mv);
float k = clamp(kP, 0.0, 1.0);
float fwd = exp(-md * 2.0) * uMoonVis + 0.25 * (1.0 - uMoonVis);
vec3 nb = sky * mix(mix(0.97, 0.90, k), mix(0.56, 0.92, k * k), uM);
nb += vec3(0.030, 0.034, 0.044) * smoothstep(0.30, 1.0, k) * (1.0 - uM) * min(uCityGlow * 3.0, 1.0);
nb += vec3(0.62, 0.66, 0.74) * uM * (0.08 + 0.40 * fwd) * pow(k, 1.4);
nb += moonCol() * uMoonVis * uM * exp(-md / 0.045) * (1.0 - 0.55 * k) * 0.42;
nb += moonCol() * 4.0 * aP * (1.0 - aP) * exp(-md * 6.0) * 0.40 * uMoonVis * uM;
nb += vec3(0.45, 0.26, 0.12) * uCityGlow * (1.0 - k) * 0.55;
float kS = clamp(mix(kP, kB, 0.7), 0.0, 1.0);
vec3 tw = mix(sky * vec3(0.80, 0.75, 0.93) * mix(0.92, 1.06, kS), sunCol() * vec3(0.90, 0.62, 0.66) * 0.72, smoothstep(0.35, 0.95, kS) * (1.0 - smoothstep(0.0, 0.25, uNS)) * 0.8);
float gH = textureLod(uSkyP, uvP, 2.2).g, aB = textureLod(uSkyP, uvP + vec2(0.0, 0.016), 2.2).g;
float under = smoothstep(0.0, 0.40, gH - aB) * smoothstep(0.10, 0.55, gH) * (1.0 - smoothstep(0.08, 0.35, uNS));
tw = mix(tw * vec3(0.78, 0.76, 1.0), tw, 0.5 + 0.5 * k);
tw += vec3(0.42, 0.16, 0.20) * under * (1.0 - cov * 0.6);
nb = mix(tw, nb, smoothstep(0.20, 0.65, uNS));
vec3 hue = sky / max(lum(sky), 1e-3);
nb = mix(vec3(lum(nb)), mix(nb, lum(nb) * hue, 0.45), 0.72);
cP = mix(cP, nb, smoothstep(0.0, 0.30, uNS));
}
float relK = clamp(wC + 0.8 * smoothstep(0.0, 0.15, uNS) * (1.0 - smoothstep(0.5, 0.95, uNS)), 0.0, 1.0);
vec3 sBl = textureLod(uSkyP, uvP, 2.5).rgb;
cP *= 1.0 + clamp(s.b - sBl.b, -0.2, 0.2) * 1.8 * relK * smoothstep(0.45, 0.85, s.g) * smoothstep(0.55, 0.90, sBl.g);
aP *= 1.0 - 0.88 * uAnvil * smoothstep(0.0, 0.25, uNS) * (1.0 - smoothstep(0.6, 0.95, uNS));
float calm = smoothstep(0.10, 0.40, p.y);
float far = smoothstep(0.0, 0.045, h);
cP = mix(mix(cP, sky, 0.30), cP, calm);
aP *= mix(0.68, 1.0, calm) * far;
float ov = smoothstep(0.55, 0.95, cov) * uOvcOn;
if (ov <= 0.0) return vec4(cP, aP);
vec3 so = texture(uSkyO, vec2(sx / uOvcAsp + 0.5 + uSkyU * 0.85 + 0.31, v)).rgb;
float kO = so.r * 1.2;
vec3 ovL = mix(vec3(0.90, 0.92, 0.95), sc * 0.96, 0.30 * uWarm) * mix(0.42, 1.0, uLight);
vec3 cO = mix(ovL * vec3(0.58, 0.60, 0.66), ovL, smoothstep(0.15, 1.05, kO)) * mix(1.0, 0.66, storm);
cO = mix(vec3(lum(cO)), cO, 0.9);
cO = mix(vec3(dot(ovL, vec3(0.333)) * 0.80), cO, mix(0.55, 1.0, smoothstep(0.10, 0.40, p.y)));
if (uNS > 0.0) {
vec2 mv = (p - uMoon.xy) * vec2(uImgAspect, 1.0);
vec3 on = sky * mix(0.84, 1.04, clamp(kO, 0.0, 1.0));
on += vec3(0.55, 0.62, 0.80) * uM * uMoonVis * exp(-dot(mv, mv) / 0.0045) * 0.55;
on += vec3(0.42, 0.24, 0.11) * uCityGlow * 0.38;
cO = mix(cO, on, uNS);
}
float aO = far;
float a = aP * (1.0 - ov) + aO * ov;
vec3 c = (cP * aP * (1.0 - ov) + cO * aO * ov) / max(a, 1e-3);
return vec4(c, a);
}
uniform sampler2D uNumL;
uniform vec4 uNumR;
uniform float uNumLo;
uniform float uInkS;
uniform vec2 uNumBox;
uniform float uNumS;
uniform vec4 uNumA, uNumB;
uniform vec3 uNumInk;
uniform vec4 uNumF;
uniform vec4 uNumK;
uniform vec2 uNumE;
uniform vec3 uNumW;
uniform float uCalm;
uniform vec4 uPsq;
uniform vec2 uPol;
#define POLK (1.0 - smoothstep(0.35, 0.85, max(cover(), uFog)))
float numL(vec2 s, float lod) {
vec2 q = (s - uNumR.xy) / uNumR.zw, c = clamp(q, 0.0, 1.0);
if (q != c && lod < 1.0) return 0.0;
float a = textureLod(uNumL, c, max(lod + uNumLo, 0.0)).r;
if (q != c) { float dst = length((q - c) * uNumR.zw); a *= exp(-dst * dst / (exp2(2.0 * lod) * 0.7)); }
return a;
}
float numAt(float lod) { return numL(vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y), lod); }
uniform vec4 uHk, uHq;
uniform vec4 uSnA, uSnB, uSnW;
uniform float uWho;
uniform vec3 uMir;
uniform vec4 uFree;
uniform vec2 uInkE;
vec2 numSkyH() {
float w = uHk.z + 0.17 * uRes.x, bh = uHk.w * 1.16, y0 = uHk.y - 0.08 * uHk.w, yT = uRes.y - gl_FragCoord.y, w1 = w + 0.45 * uPol.y * uRes.x; vec2 s = vec2(gl_FragCoord.x - uHk.x, yT - y0 - 0.50 * bh), h = vec2(0.5 * w, 0.40 * bh), h1 = vec2(0.5 * w1, h.y + 0.01 * uRes.x);
float r = 0.5 * min(h.x, h.y); vec2 q = abs(s - vec2(0.5 * w, 0.0)) - h + r, q1 = abs(s - vec2(0.5 * w1, -0.01 * uRes.x)) - h1 + r; q1 -= vec2(0.16, s.y > 0.0 ? 0.12 : 0.0) * uRes.x;
float d = min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - r, d1 = min(max(q1.x, q1.y), 0.0) + length(max(q1, 0.0)) - r;
return vec2(smoothstep(0.13 * uRes.x, -0.04 * uRes.x, d1), smoothstep(0.42 * uRes.x, -0.20 * uRes.x, d) * smoothstep(y0 - 0.02 * uRes.y, y0 + 0.12 * uRes.y, yT));
}
vec2 numSky(vec4 N, float w) {
if (N.y < 0.002) return vec2(0.0);
w += 0.17 * uRes.x;
float yT = uRes.y - gl_FragCoord.y, w1 = w + 0.45 * uPol.y * uRes.x; vec2 s = vec2(gl_FragCoord.x - N.z, yT - N.w - 0.50 * uSnW.z), h = vec2(0.5 * w, 0.40 * uSnW.z), h1 = vec2(0.5 * w1, h.y + 0.01 * uRes.x);
float r = 0.5 * h.x; vec2 q = abs(s - vec2(h.x, 0.0)) - h + r, q1 = abs(s - vec2(h1.x, -0.01 * uRes.x)) - h1 + r; q1 -= vec2(s.x > h1.x ? 0.34 : 0.16, s.y > 0.0 ? 0.12 : 0.0) * uRes.x;
float d = min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - r, d1 = min(max(q1.x, q1.y), 0.0) + length(max(q1, 0.0)) - r;
return vec2(smoothstep(0.13 * uRes.x, -0.04 * uRes.x, d1), smoothstep(0.42 * uRes.x, -0.20 * uRes.x, d) * smoothstep(N.w - 0.02 * uRes.y, N.w + 0.12 * uRes.y, yT)) * N.y;
}
float numUp(vec4 N, float w) {
vec2 h = 0.5 * vec2(w + 0.20 * uRes.x, 0.84 * uNumBox.y), q = abs(vec2(gl_FragCoord.x - N.z - h.x, uRes.y - gl_FragCoord.y - N.w - 0.5 * uNumBox.y)) - h; return N.y * smoothstep(0.11 * uRes.x, 0.0, length(max(q, 0.0)));
}
float wordSky() {
vec2 s = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) / uRes.x, q = abs(s - vec2(0.30, 0.20)) - vec2(0.24, 0.02); float d = length(max(q, 0.0));
return 0.80 * smoothstep(0.24, 0.0, d);
}
vec3 skyColor(vec2 p) {
vec3 c = skyBase(p);
vec2 nS; if (uWho > 0.5) { nS = numSkyH(); vec2 qW = max(abs(vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) - uHq.xy - 0.5 * uHq.zw) - 0.5 * uHq.zw, 0.0); gClr = max(nS.x * uNumK.x, 0.80 * smoothstep(0.12 * uRes.x, 0.0, length(qW))); }
else { nS = max(numSky(uSnA, uSnW.x), numSky(uSnB, uSnW.y)); if (uMir.z > 0.0) nS.x = max(nS.x, uMir.z * max(numUp(vec4(0.0, uSnA.y, uNumA.zw), uNumW.x), numUp(vec4(0.0, uSnB.y, uNumB.zw), uNumW.y))); gClr = max(nS.x * uNumK.x, wordSky()); }
vec2 dv = (p - sunPt()) * vec2(uImgAspect, 1.0);
float vis = (1.0 - cover()) * (1.0 - uFog) * smoothstep(-0.03, 0.01, uSunEl);
float discVis = smoothstep(0.27, 0.36, sunPt().y);
float sd = length(dv);
c += sunCol() * ((exp(-sd * sd / 0.000045) * 1.1 + exp(-sd / 0.010) * 0.40) * discVis + exp(-sd / 0.045) * 0.22 * mix(0.35, 1.0, discVis)) * vis;
#ifdef F_NL
if (uNS > 0.0 || uMoonVis > 0.0) c = mix(c, nightLights(c, p), uNLFade * (1.0 - 0.85 * smoothstep(0.20, 0.70, uFog)));
#endif
#ifdef F_CODECLOUDS
c *= mix(vec3(1.0), vec3(0.80, 0.885, 0.965), uPol.x * POLK);
vec4 cl = clouds(p);
#else
c *= mix(vec3(1.0), vec3(0.80, 0.885, 0.965), uPol.x * POLK);
vec4 cl = photoClouds(p);
#endif
#ifdef F_SAND
cl.a *= smoothstep(0.05, 0.35, cover());
#endif
if (uMoonVis > 0.001) {
float md = length((p - uMoon.xy) * vec2(uImgAspect, 1.0));
float disc = 1.0 - smoothstep(uMoon.z * 0.9, uMoon.z * 1.6, md);
float thin = 1.0 - smoothstep(0.55, 0.95, cl.a);
cl.a *= 1.0 - disc * mix(0.25, 0.75, thin) * uMoonVis;
}
c *= mix(vec3(1.0), vec3(0.66, 0.815, 0.945), nS.y * uPol.x * POLK) * mix(vec3(1.0), vec3(0.785, 0.735, 0.83), nS.y * uPol.y * POLK);
c = mix(c, cl.rgb, cl.a);
float fk = max(smoothstep(0.25, 0.75, uFog), 0.9 * smoothstep(0.55, 0.95, cover()) * (1.0 - uOvcOn)) * (1.0 - uNS) * (1.0 - uForest);
if (fk > 0.0) {
vec3 f = mix(vec3(0.43, 0.50, 0.59), vec3(0.80, 0.835, 0.87), pow(clamp(p.y / uHz, 0.0, 1.0), 2.0)) * mix(0.42, 1.0, uLight) * (0.96 + 0.08 * fbm3(vec2(p.x * 2.4 - uTime * 0.008, p.y * 7.0)));
f *= mix(vec3(1.0), vec3(1.07, 0.96, 0.90), uWarm * 0.7);
c = mix(c, f + sunCol() * exp(-sd / 0.10) * 0.10 * smoothstep(-0.03, 0.02, uSunEl), 0.97 * fk);
}
if (uNumK.w > 0.0) c += uNumInk * numAt(log2(max(uRes.x, 1.0) / 15.0)) * uNumK.w;
float nA = uInkS > 0.5 ? numAt(0.0) * uNumE.y : 0.0;
if (nA > 0.0) {
vec3 ink = mix(uNumInk, c, uNumK.y * (1.0 - uNumF.x) * smoothstep(0.085, 0.0, uHz - p.y));
ink = mix(ink, max(c, ink), clamp(exp(-sd / 0.055) * vis * uNumK.z, 0.0, 0.8));
c = mix(c, ink, nA);
}
return c;
}
float goldM(vec2 p) { float y0 = mix(-0.10, 0.80, smoothstep(0.055, 0.19, uSunEl)); return uForest * uMixT * uWarm * smoothstep(y0 - 0.15, y0 + 0.15, p.y); }
vec3 plate0(vec2 p) {
vec3 c = mix(mix(texture(uA0, p).rgb, texture(uA2, p).rgb, uDusk), texture(uA1, p).rgb, uMixT);
if (uDkOn > 0.5) {
float k = 1.0 - uMixT;
c *= mix(vec3(1.0), uDkT, k);
float a = uDkW.y * k * smoothstep(0.10, 0.03, uSunEl) * smoothstep(-0.09, -0.02, uSunEl) * smoothstep(0.42, 0.78, lum(c)) * (1.0 - smoothstep(0.15, 0.45, texture(uAD, p).r));
c = mix(c, c * vec3(1.22, 0.86, 0.84) + vec3(0.05, 0.0, 0.02), a);
}
if (uForest > 0.0) {
float L = lum(c), g = goldM(p) * smoothstep(0.22, 0.75, L);
c = mix(c, L * vec3(1.20, 0.985, 0.70) + vec3(0.035, 0.012, 0.0), 0.72 * g);
}
return c;
}
vec3 cityNight(vec2 p) {
vec3 np = texture(uNP, p).rgb, nb = textureLod(uNP, p, 4.0).rgb;
float lit = smoothstep(0.05, 0.18, lum(np) - lum(nb)) * smoothstep(0.22, 0.42, lum(np)) * smoothstep(-0.03, 0.06, np.r - np.b);
vec2 cell = floor(p * vec2(260.0, 560.0));
float h = h12(cell + 17.0), h2 = h12(cell + 41.0), h3 = h12(cell + 73.0);
h += 0.07 * step(0.90, h3) * sin(uTime * (0.05 + 0.07 * h2) + 6.2832 * h2);
float on = 1.0 - smoothstep(uWinOn - 0.04, uWinOn + 0.04, h);
np = mix(np, min(np, nb * 0.92), lit * (1.0 - on));
np *= 0.92;
np *= 1.0 + lit * on * step(0.5, h2) * 0.09 * sin(uTime * (1.6 + 2.4 * h3) + 6.2832 * h2);
const vec2 TOP[6] = vec2[6](vec2(0.4611, 0.4903), vec2(0.6937, 0.5009), vec2(0.7639, 0.5140), vec2(0.3493, 0.5156),
vec2(0.2083, 0.5166), vec2(0.5326, 0.5201));
float blink = 0.15 + 0.85 * smoothstep(0.55, 0.75, fract(uTime / 2.0)) * (1.0 - smoothstep(0.90, 1.0, fract(uTime / 2.0)));
for (int i = 0; i < NL(6); i++) {
vec2 q = (p - TOP[i]) * gPx / uSk;
float r2 = dot(q, q);
np += vec3(1.0, 0.07, 0.04) * (exp(-r2 / 1.3) * 0.95 + exp(-r2 / 30.0) * 0.07) * blink;
}
return np;
}
vec3 nightLand(vec2 p, float d, vec3 c) {
vec3 day = texture(uA1, p).rgb, nm = texture(uNT, p).rgb;
float L0 = lum(day);
float nf = uNFlat * (1.0 - uM), k = mix(0.38, 0.2, uM) + nf;
vec3 f = day * clamp(pow(max(nm.r, 0.03) / 0.45, -k), mix(0.6, 0.45, nf), mix(1.8, 4.5, nf));
f *= pow(exp2((nm.b - 0.5) * 4.0), 0.8 * uM);
f *= pow((1.0 + exp2((nm.g - 0.5) * 4.0) + exp2((nm.b - 0.5) * 4.0)) / 3.0, 0.85 * (1.0 - uM));
vec3 tw = mix(vec3(lum(f)), f, 0.62) * vec3(0.80, 0.84, 0.98) * 0.80;
vec3 straw = lum(f) * mix(vec3(0.60, 0.74, 1.12), vec3(1.20, 0.98, 0.67), smoothstep(0.30, 0.74, L0)) * mix(0.70, 1.0, smoothstep(0.30, 0.80, L0));
tw = mix(tw, straw * 0.80, 0.6 * uGrain);
float leaf = uForest * smoothstep(0.02, 0.16, day.r - day.b);
vec3 russet = lum(f) * vec3(1.50, 0.91, 0.68);
tw = mix(tw, russet * 0.86, 0.6 * leaf);
float peaks = smoothstep(0.60, 0.90, L0) * (1.0 - smoothstep(0.12, 0.45, d)) * (1.0 - smoothstep(-1.0, -4.0, uEl));
tw = mix(tw, tw * vec3(1.25, 0.95, 1.0) + vec3(0.10, 0.03, 0.04), peaks);
vec3 n = mix(vec3(lum(f)), f, mix(0.50, 0.60, uM) + 0.25 * (1.0 - uDeep)) * mix(vec3(0.80, 0.86, 1.0), vec3(0.92, 0.95, 1.0), uM);
n *= mix(vec3(1.0), vec3(1.16, 1.03, 0.84), min(uCityGlow * 2.5, 1.0) * (1.0 - uM) * (1.0 - 0.7 * uForest));
n = mix(n, straw, 0.85 * uGrain); n = mix(n, russet, 0.70 * leaf); n = mix(n, lum(f) * vec3(1.34, 0.97, 0.68), 0.78 * uSand);
float sat = (max(day.r, max(day.g, day.b)) - min(day.r, min(day.g, day.b))) / max(max(day.r, max(day.g, day.b)), 1e-3);
float white = smoothstep(0.55, 0.90, L0) * (1.0 - smoothstep(0.10, 0.28, sat));
white *= (1.0 - 0.75 * texture(uAM, p).g) * (1.0 - uForest);
float rim = smoothstep(0.02, 0.25, textureLod(uAM, p, 2.0).r); if (rim > 0.0) rim *= 1.0 - smoothstep(0.55, 0.80, lum(textureLod(uA1, p + vec2(0.0, 14.0 * uSk / gPx.y), 1.0).rgb));
white *= 1.0 - rim;
n *= mix(0.47, 0.54, uM) * mix(uNGain, 1.0, uM * (uNGain < 1.0 ? 0.45 : 1.0)) * (1.0 + white * (0.55 + 0.35 * uM)) * mix(1.0, uMoonGain, uM);
n *= mix(1.0, 0.80, uGrain);
n *= pow(clamp(lum(n) / 0.12, 0.05, 4.0), mix(0.32, 0.18, uM));
#ifdef F_SAND
if (uSand > 0.0) {
float Lb = lum(textureLod(uA1, p, 3.0).rgb);
n *= pow(clamp(L0 / max(Lb, 0.02), 0.6, 1.6), 1.4 * uSand);
float face = smoothstep(0.25, 0.60, nm.r) * uSand;
n *= mix(vec3(1.0, 0.97, 0.98) * 0.80, vec3(0.97, 1.0, 1.05) * 1.32, face);
}
#endif
n = mix(n, lum(n) * gNS06 / max(lum(gNS06), 0.02), 0.45 * uForest * smoothstep(0.30, 0.70, L0));
n *= 1.0 - 0.15 * uForest * smoothstep(0.35, 0.80, L0) * (1.0 - 0.4 * uM);
n = mix(n, gNS02, (1.0 - smoothstep(0.10, 0.55, d)) * (0.32 - 0.18 * uSand));
n = mix(n, f * 0.60, uFlash * 0.45);
vec3 toe = mix(vec3(0.046, 0.060, 0.125), vec3(0.056, 0.056, 0.092), leaf);
n += toe * exp(-n / toe);
tw += toe * 0.8 * exp(-tw / (toe * 0.8));
#ifdef F_CITY
if (uNPOn > 0.5) n = cityNight(p);
#endif
return mix(mix(c, tw, uTwi), n, uNL);
}
vec3 plateBase(vec2 p) { return mix(plate0(p), texture(uA1, p).rgb, uNL); }
vec3 plate(vec2 p) { return plateBase(p) * gLitK; }
vec3 cityLights(vec2 p) {
float lamp = (1.0 - smoothstep(0.22, 0.80, uLight)) + cover() * 0.25 * (1.0 - uLight * 0.5);
if (lamp < 0.01 || p.y > uHz + 0.002) return vec3(0.0);
float w = texture(uAM, p).b;
float h = h12(floor(p * vec2(420.0, 900.0)) + 17.0);
float on = 1.0 - smoothstep(lamp * uWinOn * 0.95 - 0.06, lamp * uWinOn * 0.95, h);
vec3 c = vec3(1.0, 0.78, 0.46) * w * on * 1.1;
float row = exp(-pow((p.y - (uHz - 0.0035)) / 0.0012, 2.0));
float dots = pow(0.5 + 0.5 * cos(p.x * 6.2832 * 90.0), 12.0);
c += vec3(1.0, 0.80, 0.50) * row * dots * 0.7;
return c * min(lamp, 1.0);
}
float winOn(float h, float stay) {
float onEl = -3.0 - 3.0 * h;
float on = smoothstep(onEl + 0.4, onEl - 0.4, uEl);
float late = max(step(22.0 + 1.7 * fract(h * 7.31), uHour), step(uHour, 5.6));
return on * mix(1.0 - late, 1.0, stay);
}
vec3 village(vec2 p, vec3 c) {
const vec3 W[7] = vec3[7](vec3(0.6450, 0.4920, 0.0), vec3(0.7056, 0.4898, 0.0), vec3(0.7493, 0.4853, 0.0), vec3(0.7549, 0.4895, 0.0),
vec3(0.8653, 0.4924, 1.0), vec3(0.8722, 0.4873, 0.0), vec3(0.9194, 0.4956, 0.0));
if (p.x < 0.63 || p.x > 0.93 || p.y < 0.478 || p.y > 0.502) return c;
for (int i = 0; i < NL(7); i++) {
float h = h12(vec2(float(i) * 3.7, 11.0));
float on = winOn(h, W[i].z) * (0.75 + 0.25 * h);
if (on <= 0.001) continue;
vec2 q = (p - W[i].xy) * gPx;
vec2 hs = vec2(0.0022, 0.0011) * gPx;
float box = (1.0 - smoothstep(hs.x - 0.7, hs.x + 0.7, abs(q.x))) * (1.0 - smoothstep(hs.y - 0.7, hs.y + 0.7, abs(q.y)));
vec3 lc = mix(vec3(1.0, 0.60, 0.28), vec3(1.0, 0.74, 0.46), fract(h * 5.3)) * (0.70 + 0.30 * fract(h * 9.1));
c = mix(c, lc, box * on);
c += lc * exp(-dot(q, q) / (hs.x * hs.x * 7.0)) * 0.08 * on;
}
return c;
}
vec3 farShore(vec2 p, vec3 c) {
if (p.y < 0.626 || p.y > 0.640) return c;
for (int i = 0; i < NL(16); i++) {
float h = h12(vec2(float(i) * 5.1, 3.0)), h2 = h12(vec2(float(i) * 2.3, 9.0));
vec2 at = i < 5 ? vec2(i == 0 ? 0.208 : i == 1 ? 0.326 : i == 2 ? 0.347 : i == 3 ? 0.382 : 0.417, 0.6318)
: vec2(0.03 + 0.085 * float(i - 5) + (h - 0.5) * 0.05, 0.6352 + (h2 - 0.5) * 0.0010);
float on = winOn(h, step(0.82, h2)) * (i < 5 ? 1.0 : step(0.30, h));
if (on <= 0.001) continue;
vec2 q = (p - at) * gPx / uSk;
vec3 lc = mix(vec3(1.0, 0.70, 0.40), vec3(0.85, 0.90, 1.0), step(0.70, h2) * float(i >= 5));
c += lc * on * (exp(-dot(q, q) / 1.1) * mix(0.55, 0.95, h) + exp(-dot(q, q) / 30.0) * 0.06);
}
return c;
}
vec2 screenOf(vec2 r, float d);
vec3 solid(vec2 p, float d) {
vec3 c0 = plate0(p), c = c0;
if (uLift > 0.0) {
float q = max(1.0 - lum(c) / 0.35, 0.0);
c *= 1.0 + uLift * q * q * smoothstep(-0.03, 0.08, uSunEl);
}
float cov = cover();
float L = lum(c);
c = mix(c, mix(vec3(L), c, 0.6) * (0.86 + 0.14 * (1.0 - cov)), cov * 0.6);
float zs = mix(2.2, 0.8, textureLod(uAD, p, 5.0).r);
float dyl = p.y - uHz, gk = smoothstep(0.0, 0.03, dyl);
vec2 sdrift = vec2(uTime * (0.015 + 0.060 * uWind), 0.0);
float shP = smoothstep(0.45, 0.7, fbm3(vec2(p.x * 3.0 * zs, p.y * 14.0) + sdrift));
if (gk > 0.0) {
float shG = smoothstep(0.45, 0.7, fbm3(vec2(p.x - 0.5, 1.0) / max(dyl, 0.004) * vec2(1.2, 0.6) + sdrift * 1.6)) * smoothstep(0.015, 0.10, dyl);
shP = mix(shP, shG, gk);
}
float sh = shP * clamp(cov * 2.0, 0.0, 1.0) * (1.0 - cov) * 1.6 * (1.0 - uForest);
sh *= 1.0 - 0.7 * uSpill * min(textureLod(uAM, p, 2.0).b * 2.0, 1.0);
c *= 1.0 - 0.28 * clamp(sh, 0.0, 1.0) * smoothstep(-0.02, 0.05, uSunEl);
vec3 hzc = skyBase(vec2(p.x, uHz - 0.02));
c = mix(c, hzc, (1.0 - smoothstep(0.12, 0.5, d)) * (0.12 + 0.5 * uFog));
gDayK = c / max(c0, vec3(0.02));
if (uTwi > 0.0) {
c = nightLand(p, d, c);
#ifdef F_NDET
if (uNDet > 0.0) {
float bF = min(textureLod(uAM, p, 4.0).b * 2.0, 1.0);
float L0 = lum(texture(uA1, p).rgb), Lb2 = lum(textureLod(uA1, p, 4.0).rgb) / max(bF, 0.35);
float cs = smoothstep(0.45, 0.75, L0) * uNDet * uNL * smoothstep(0.02, 0.30, texture(uAM, p).b);
c *= mix(1.0, pow(clamp(L0 / max(Lb2, 0.02), 0.6, 1.7), 1.6), cs * smoothstep(0.35, 0.8, bF));
vec3 skT = skyBase(vec2(p.x, uHz - 0.15));
c = mix(c, lum(c) * mix(vec3(1.0), skT / max(lum(skT), 0.02), 0.5), 0.6 * cs);
c += skT * 0.22 * smoothstep(0.03, 0.30, textureLod(uAM, p, 2.0).r) * smoothstep(uHz + 0.03, uHz - 0.01, p.y) * (1.0 - cs) * uNDet * uNL;
}
#endif
float skE = textureLod(uAM, p, 2.0).r;
if (skE > 0.01) {
vec2 ex = vec2(3.0 * uSk / gPx.x, 0.0), ey = vec2(0.0, 3.0 * uSk / gPx.y);
vec2 gr = vec2(textureLod(uAM, p + ex, 1.0).r - textureLod(uAM, p - ex, 1.0).r,
textureLod(uAM, p + ey, 1.0).r - textureLod(uAM, p - ey, 1.0).r);
vec2 dir = length(gr) > 1e-4 ? normalize(gr) : vec2(0.0, -1.0);
vec3 dIn = textureLod(uA1, p - dir * 7.0 * uSk / gPx, 0.0).rgb;
float w = smoothstep(0.04, 0.14, lum(texture(uA1, p).rgb) - 1.3 * lum(dIn)) * smoothstep(0.01, 0.20, skE);
vec3 skB = skyBase(p);
if (w > 0.001) {
vec2 q = p + dir * 5.0 * uSk / gPx;
vec3 skR = mix(skB, textureLod(uMirT, screenOf(q, texture(uAD, q).r), 0.0).rgb, smoothstep(0.6, 0.95, textureLod(uAM, q, 0.0).r));
c = mix(c, skR, w * uTwi);
}
vec3 dP = texture(uA1, p).rgb;
float snw = smoothstep(0.55, 0.80, lum(dP)) * (1.0 - smoothstep(0.10, 0.25, (max(dP.r, max(dP.g, dP.b)) - min(dP.r, min(dP.g, dP.b))) / max(max(dP.r, max(dP.g, dP.b)), 1e-3)))
* smoothstep(0.28, 0.42, lum(textureLod(uA1, p - dir * 18.0 * uSk / gPx, 1.0).rgb));
float lIn = min(lum(textureLod(uA1, p - dir * 9.0 * uSk / gPx, 1.0).rgb), lum(textureLod(uA1, p + vec2(0.0, 10.0 * uSk / gPx.y), 1.0).rgb)), rock = smoothstep(0.24, 0.40, min(lIn, lum(textureLod(uA1, p - dir * 18.0 * uSk / gPx, 1.0).rgb)));
float l6 = lum(textureLod(uA1, p - dir * 6.0 * uSk / gPx, 0.0).rgb), strip = smoothstep(0.74, 0.88, l6); rock = max(rock, strip); lIn = mix(lIn, max(lIn, l6), strip);
float nearK = smoothstep(0.01, 0.15, textureLod(uAM, p, 3.0).r), dv = lum(dP) / max(lIn, 0.05);
#ifdef F_CITY
rock *= 1.0 - step(0.001, uLights);
#endif
float cap = 1.05 * lum(skB);
c *= mix(1.0, max(pow(min(1.12 / max(dv, 0.01), 1.0), 1.5), min(cap / max(lum(c), 0.001), 1.0)), nearK * rock * (1.0 - smoothstep(0.0, 0.3, w)) * uNL);
rock *= uNL; snw = max(snw, rock);
float Lc = lum(c);
if (Lc > cap) c *= mix(1.0, cap / Lc, nearK * (1.0 - snw * (1.0 - w * (1.0 - rock))) * uTwi);
}
}
#ifdef F_CITY
if (uLights > 0.0) c += cityLights(p) * uLights * (1.0 - uNPOn * uNL);
#endif
#ifdef F_SHORE
c = farShore(p, c);
#endif
#ifdef F_VILLAGE
c = village(p, c);
#endif
return c;
}
float band(float y, float a, float b, float e) { return smoothstep(a - e, a + e, y) * smoothstep(b + e, b - e, y); }
vec4 train(vec2 p, vec3 behind, out vec3 glow) {
glow = vec3(0.0);
float rail = uSpot.y + (p.x - 0.5) * 0.0019;
if (abs(p.y - rail) > 0.03) return vec4(0.0);
const float th = 0.0125, carL = 0.165, len = 0.495;
float per = 34.0, cyc = floor(uTime / per);
float dir = mod(cyc, 2.0) < 0.5 ? 1.0 : -1.0;
float head = -0.06 + (uTime - cyc * per) * 0.105;
float u = head - (dir > 0.0 ? p.x : 1.0 - p.x);
float y = (rail - p.y) / th;
float dusk = 1.0 - smoothstep(0.25, 0.70, uLight);
vec2 asp = vec2(uImgAspect, 1.0);
vec2 hp = vec2(dir > 0.0 ? head - 0.003 : 1.0 - head + 0.003, rail - 0.31 * th);
vec2 tp = vec2(dir > 0.0 ? head - len + 0.003 : 1.0 - head + len - 0.003, rail - 0.31 * th);
float gh = length((p - hp) * asp), gt = length((p - tp) * asp);
glow = vec3(1.0, 0.92, 0.75) * (exp(-gh * gh / 0.000016) * 0.9 + exp(-gh / 0.006) * 0.25) * (0.12 + 0.9 * dusk)
+ vec3(1.0, 0.15, 0.10) * exp(-gt * gt / 0.000008) * 0.6 * (0.1 + 0.9 * dusk);
if (y < -0.1 || y > 1.1 || u < -0.012 || u > len + 0.012) return vec4(0.0);
float ax = 1.1 / uRes.x, ay = 1.1 / uRes.y / th;
float nose = 0.002 + 0.010 * pow(smoothstep(0.45, 1.0, y), 1.6);
float body = smoothstep(-ax, ax, u - nose) * smoothstep(-ax, ax, len - u - nose) * band(y, 0.10, 1.0, ay);
float k = floor(u / carL + 0.5), dj = abs(u - k * carL);
float joint = (k > 0.5 && k < 2.5) ? 1.0 - smoothstep(0.0011 - ax, 0.0011 + ax, dj) : 0.0;
float gang = band(y, 0.18, 0.90, ay);
float cu = u - floor(u / carL) * carL;
float bog = max(band(cu, 0.011, 0.036, ax), band(cu, carL - 0.036, carL - 0.011, ax)) * band(y, 0.0, 0.15, ay);
float under = max(bog, band(y, 0.05, 0.12, ay) * band(u, 0.008, len - 0.008, ax));
float a = max(mix(body, gang, joint), under);
if (a < 0.002) return vec4(0.0);
vec3 lit = gTrainLit;
float cov = cover();
vec3 white = min(lit * 1.22 + 0.03, vec3(0.97));
vec3 c = white * mix(0.94, 1.03, smoothstep(0.75, 0.98, y));
c = mix(c, white * 0.45, band(y, 0.0, 0.205, ay));
c = mix(c, white * vec3(0.80, 0.17, 0.14), band(y, 0.24, 0.29, ay));
vec3 glass = mix(skyBase(vec2(p.x, uHz - 0.25)) * 0.55, vec3(0.05, 0.07, 0.09), 0.55);
float wp = 0.0118, q = (u - floor(u / wp) * wp);
float pane = 1.0 - smoothstep(0.0008 - ax, 0.0008 + ax, min(q, wp - q));
float cab = 1.0 - smoothstep(0.016, 0.017, min(u, len - u));
float win = band(y, 0.47, 0.74, ay) * (1.0 - pane) * (1.0 - cab);
float wid = floor(u / wp);
vec3 warm = vec3(1.0, 0.82, 0.55) * (0.70 + 0.45 * h12(vec2(wid, 3.0)));
vec3 gw = mix(glass, warm, dusk * 0.92 * step(0.12, h12(vec2(wid, 7.0))));
float door = max(band(cu, carL * 0.27, carL * 0.27 + 0.009, ax), band(cu, carL * 0.73, carL * 0.73 + 0.009, ax)) * band(y, 0.20, 0.90, ay);
c = mix(c, c * 0.86, door);
c = mix(c, gw, win);
c = mix(c, glass * 0.8, cab * band(y, 0.47, 0.80, ay) * smoothstep(-ax, ax, min(u, len - u) - nose - 0.0012));
float lampF = band(u, nose, nose + 0.0035, ax) * band(y, 0.26, 0.36, ay), lampR = band(len - u, nose, nose + 0.0035, ax) * band(y, 0.26, 0.36, ay);
c = mix(c, vec3(1.0, 0.97, 0.88), lampF * (0.5 + 0.5 * dusk));
c = mix(c, vec3(0.85, 0.10, 0.08), lampR * (0.35 + 0.65 * dusk));
c = mix(c, white * 0.22, joint * gang);
c = mix(c, vec3(lum(lit)) * 0.18, under * (1.0 - body));
if (y < 0.40) {
float rl = clamp((lum(plate0(vec2(p.x, rail - 0.0062))) - lum(plate0(p))) * 9.0, 0.0, 1.0) * step(-0.05, y);
c = mix(c, behind, rl);
}
return vec4(c, a);
}
vec4 trainWater(vec2 r, vec2 p, out vec3 glow) {
glow = vec3(0.0);
float rail = uSpot.y + (r.x - 0.5) * 0.0019;
if (abs(r.y - rail) > 0.06) return vec4(0.0);
const float th = 0.0125, len = 0.495;
float per = 34.0, cyc = floor(uTime / per);
float dir = mod(cyc, 2.0) < 0.5 ? 1.0 : -1.0;
float head = -0.06 + (uTime - cyc * per) * 0.105;
float u = head - (dir > 0.0 ? r.x : 1.0 - r.x);
float y = (rail - r.y) / th;
float dusk = 1.0 - smoothstep(0.25, 0.70, uLight);
float rb = vn(vec2(r.x * 12.0 + uTime * 0.08, (p.y - uHz) * 450.0 + uTime * 0.9));
float brk = mix(0.55, 1.0, smoothstep(0.2, 0.8, rb));
vec2 asp = vec2(uImgAspect, 1.0);
vec2 hp = vec2(dir > 0.0 ? head - 0.003 : 1.0 - head + 0.003, rail - 0.31 * th);
vec2 tp = vec2(dir > 0.0 ? head - len + 0.003 : 1.0 - head + len - 0.003, rail - 0.31 * th);
vec2 dh = (r - hp) * asp, dt = (r - tp) * asp;
glow = (vec3(1.0, 0.90, 0.70) * exp(-dh.x * dh.x / 0.0000045 - dh.y * dh.y / 0.00045) * 0.55
+ vec3(1.0, 0.18, 0.12) * exp(-dt.x * dt.x / 0.0000030 - dt.y * dt.y / 0.00030) * 0.35) * dusk * mix(0.4, 1.0, rb);
float a = smoothstep(-0.006, 0.006, u) * smoothstep(-0.006, 0.006, len - u) * smoothstep(-0.5, 0.25, y) * smoothstep(1.5, 0.85, y);
if (a < 0.002) return vec4(0.0);
vec3 white = min(gTrainLit * 1.22 + 0.03, vec3(0.97));
vec3 c = white * vec3(0.80, 0.74, 0.72);
c = mix(c, vec3(1.0, 0.80, 0.55) * 0.75, dusk * 0.35);
return vec4(c, a * mix(0.30, 0.55, dusk) * brk);
}
vec2 lookP(vec2 uv, float push) {
vec2 v = uDrift + (uv - vec2(0.5, uHz)) * push;
vec2 q0 = uv + 0.35 * uDrift;
float span = length(v * vec2(textureSize(uAD, 0)));
int n = int(clamp(ceil(span * 0.5), 2.0, 40.0));
float zp = 1.0, fp = textureLod(uAD, q0 - v, 1.0).r - 1.0;
if (fp >= 0.0) return q0 - v;
for (int k = 1; k <= 40; k++) {
if (k > n) break;
float z = 1.0 - float(k) / float(n);
float f = textureLod(uAD, q0 - v * z, 1.0).r - z;
if (f >= 0.0) return q0 - v * mix(zp, z, fp / (fp - f));
zp = z; fp = f;
}
return q0;
}
vec2 screenOf(vec2 r, float d) {
vec2 c = vec2(0.5, uHz);
vec2 uv = (r + uDrift * (d - 0.35) - c * d * gPush) / (1.0 - d * gPush);
uv = (uv + uPZ.yz - c) * (gZoom * uPZ.x) + c;
float sa = uRes.x / uRes.y; vec2 s = sa < uImgAspect ? vec2(sa / uImgAspect, 1.0) : vec2(1.0, uImgAspect / sa);
vec2 su = (uv - 0.5) / s + 0.5;
return vec2(su.x, 1.0 - su.y);
}
vec3 above(vec2 r, float d, float k, float bl) {
vec2 t = screenOf(r, d);
t.y = min(t.y, 1.0 - 0.5 / uRes.y);
vec3 c0 = textureLod(uMirT, t, 0.0).rgb;
{ float lo = smoothstep(0.80, 0.86, 1.0 - gl_FragCoord.y / uRes.y); if (lo > 0.0) c0 = mix(c0, textureLod(uMirT, t, 6.0 + uSkL).rgb, lo); }
if (bl > 0.01) {
vec3 cb = 0.5 * (textureLod(uMirT, t + vec2(0.0, 2.5 * uSk / uRes.y), 1.2 + uSkL).rgb + textureLod(uMirT, t - vec2(0.0, 2.5 * uSk / uRes.y), 1.2 + uSkL).rgb);
c0 = mix(c0, cb, bl);
}
float mR = textureLod(uAM, r, 1.0).r;
#ifdef F_SKY
vec3 qN = vec3(0.0); float wN = 0.0;
{
vec2 s = vec2(t.x, 1.0 - t.y) * uRes, a = s - uNumR.xy, b = uNumR.xy + uNumR.zw - s;
if (mR > 0.4 && uInkS < 0.5 && min(min(a.x, a.y), min(b.x, b.y)) > 0.0) {
float up = uHz - r.y, far = smoothstep(0.045, 0.30, up), gone = smoothstep(0.02, 0.05, up);
if (uNumW.z >= 1.0) {
float shut = 1.0 - smoothstep(0.50, 0.66, uNumW.z / uRes.y), g0 = min((1.0 - uHz) * uRes.y + 0.08 * uRes.y, uNumW.z - 0.02 * uRes.y);
gone = max(max(shut, smoothstep(0.0, 0.6, uPsq.w)) * smoothstep(0.0, 0.02, up), smoothstep(g0, max(uNumW.z, g0 + 1.0), uRes.y - gl_FragCoord.y));
}
float kN = 1.0 - max(0.35 * far, gone);
if (kN > 0.002) {
vec2 o1 = vec2(0.004 * uRes.x, 0.020 * uRes.y) * far + vec2(0.0, 1.2 * uSk); float L = 0.3 + 2.7 * far + 1.2 * bl + uSkL;
wN = (0.46 * numL(s, L) + 0.27 * (numL(s + o1, L) + numL(s + vec2(o1.x, -o1.y), L))) * kN * smoothstep(0.4, 0.9, mR);
qN = mix(uNumInk, c0, uNumK.y * smoothstep(0.085, 0.0, up));
}
}
}
#endif
float sk = k * mR * clamp(2.5 * max(uStars, uMW), 0.0, 1.0);
if (sk >= 0.01) c0 = mix(c0, 0.5 * (textureLod(uMirT, t + vec2(0.0, 3.0 * uSk / uRes.y), 3.0 + uSkL).rgb + textureLod(uMirT, t - vec2(0.0, 3.0 * uSk / uRes.y), 3.0 + uSkL).rgb), sk);
#ifdef F_SKY
c0 = mix(c0, qN, wN);
#endif
return c0;
}
float waveH(vec2 w, float dy) {
float T = uTime, amp = (0.35 + 1.4 * uWind + 0.8 * uRain) * uWave;
float s = 0.0, a = 1.0, f = 1.0;
for (int i = 0; i < NL(4); i++) {
float fade = smoothstep(0.0, 1.0, dy * 9.0 / f);
vec2 dir = vec2(cos(float(i) * 1.7 + 0.3), sin(float(i) * 1.7 + 0.3));
s += a * fade * vn(w * f * vec2(1.0, 2.6) + dir * T * (0.35 + 0.2 * float(i)));
a *= 0.55; f *= 2.1;
}
return s * amp;
}
float rainRings(vec2 wp) {
float acc = 0.0;
for (int k = 0; k < NL(2); k++) {
vec2 q = wp * vec2(3.0, 1.2) * (1.0 + float(k) * 0.73) + float(k) * 3.7;
vec2 id = floor(q), f = fract(q);
float h = h12(id + 11.0 * float(k));
float ph = fract(uTime * 0.9 + h);
vec2 c = vec2(h12(id + 2.3), h12(id + 5.1)) * 0.6 + 0.2;
float r = length((f - c) * vec2(1.0, 2.2));
acc += sin((r - ph * 0.5) * 50.0) * (1.0 - smoothstep(0.0, 0.06, abs(r - ph * 0.5))) * (1.0 - ph);
}
return acc;
}
uniform vec4 uRip[6];
vec2 gRip = vec2(0.0), gWn = vec2(0.0);
vec2 ripples(vec2 p, float lam, float tail) {
vec2 acc = vec2(0.0); float dy = max(p.y - uHz, 0.002), foot = uSk / (dy * dy * gPx.y);
vec2 P = vec2((p.x - 0.5) * uImgAspect, 0.4) / dy;
for (int i = 0; i < NL(6); i++) {
if (uRip[i].w >= 0.004) {
vec2 c = coverUV(uRip[i].xy, uImgAspect, uHz, gZoom * uPZ.x) - uPZ.yz;
float d0 = max(c.y - uHz, 0.035), k = d0 / 0.4;
vec2 D = (P - vec2((c.x - 0.5) * uImgAspect, 0.4) / d0) * k;
float t = uRip[i].z, r = length(D), R = 0.36 * (1.0 - exp(-2.1 * t)) + 0.13 * t, x = r - R, l = lam * (0.75 + 0.35 * t);
float e = smoothstep(0.5 * l, -0.2 * l, x) * exp(min(x, 0.0) / (tail * (0.7 + 0.5 * t)));
e *= 1.0 - smoothstep(0.18, 0.42, foot * d0 / l);
acc += D / max(r, 0.004) * sin(6.2832 * x / l) * e * uRip[i].w * smoothstep(0.0, 0.03, r); }
}
return acc;
}
vec3 reflAt(vec2 p, vec2 n, float dy, float axis, float calm, float bl, out vec2 r, out vec2 r0) {
r = vec2(p.x + n.x * 0.010 * dy, 2.0 * axis - p.y - abs(n.y) * 0.045 * dy - n.y * 0.02 * dy);
r += vec2(gRip.x * 0.026, gRip.y * 0.034) * smoothstep(0.0, 0.05, dy);
r0 = r;
if (uStreak > 0.0) {
float rb = vn(vec2(p.x * 7.0 + uTime * 0.05, (p.y - uHz) * 380.0 / (0.4 + dy * 10.0) + uTime * 0.6));
r.y -= (rb - 0.3) * 0.018 * uStreak * smoothstep(0.0, 0.02, dy);
}
r.y = min(r.y, axis - 0.0008);
return above(r, texture(uAD, r).r, 1.0 - calm, bl);
}
float bergW(vec2 p, float axB, float h) {
float top = axB - 0.004, bot = axB + h * 0.25 + 0.002;
if (p.y < top - 0.004 || p.y > bot + 0.008) return 0.0;
float w = smoothstep(top - 0.004, top + 0.002, p.y) * (1.0 - smoothstep(bot - 0.008, bot + 0.008, p.y));
vec2 mb = vec2(p.x, 2.0 * axB - p.y);
float dd = texture(uAD, vec2(p.x, axB - 0.006)).r - 0.045 - textureLod(uAD, mb, 2.0).r;
vec3 mm = textureLod(uAM, vec2(p.x, min(mb.y, axB - 0.006)), 0.8).rgb;
#ifndef F_ICE
mm = vec3(textureLod(uAM, mb, 1.0).r, 0.0, 0.0);
#endif
w *= 1.0 - smoothstep(0.35, 0.75, mm.g);
return w * (1.0 - smoothstep(-0.02, 0.025, dd)) * (1.0 - smoothstep(0.30, 0.70, mm.r));
}
float axDec(vec4 q) { return (q.r * 255.0 * 256.0 + q.g * 255.0) / 65535.0; }
vec3 water(vec2 p) {
float dy = max(p.y - uHz, 0.0015);
vec2 wp = vec2((p.x - 0.5) * 2.2 / dy, 1.0 / dy) * vec2(1.0, 0.5);
float e = 0.06;
float h0 = waveH(wp, dy);
vec2 n = vec2(waveH(wp + vec2(e, 0.0), dy) - h0, waveH(wp + vec2(0.0, e), dy) - h0) / e;
n += uRain * rainRings(wp) * vec2(0.0, 0.35);
gRip = ripples(p, 0.092, 0.17); gWn = n + gRip * 1.6;
float swPh = wp.y * 2.6 + (fbm3(wp * vec2(0.08, 0.3)) - 0.5) * 5.0 + uTime * (0.9 + 0.5 * uWind);
float swA = uSwell * (0.6 + 0.9 * uWind + 0.6 * uStorm) * smoothstep(0.0, 0.06, dy);
swA *= 1.0 - smoothstep(0.10, 0.35, 1.3 * uSk / (dy * dy * gPx.y));
n.y += cos(swPh) * swA * 0.9;
vec4 ax = texture(uAX, vec2(p.x, 0.5 / 257.0));
float axB = (ax.r * 255.0 * 256.0 + ax.g * 255.0) / 65535.0;
float calm = uStarMir * (1.0 - smoothstep(0.20, 0.45, uWind));
float bl = smoothstep(0.03, 0.32, dy) * (1.0 - 0.6 * uMirror);
vec2 r = vec2(0.0), r0 = vec2(0.0);
vec3 refl = vec3(0.0);
#ifdef F_ICE
float tx = 1.0 / float(textureSize(uAX, 0).x);
float sA = 0.0, aA = 0.0, hA = 0.0, sO = 0.0, aO = 0.0, hO = 0.0;
for (int k = -2; k <= 2; k++) {
float wk = k == 0 ? 1.0 : (abs(k) == 1 ? 0.8 : 0.45);
vec4 q = k == 0 ? ax : texture(uAX, vec2(p.x + float(2 * k) * tx, 0.5 / 257.0));
float a = axDec(q);
if (abs(a - axB) < 0.004) { sA += wk; aA += wk * a; hA += wk * q.b; }
else { sO += wk; aO += wk * a; hO += wk * q.b; }
}
float axA = aA / sA, axO = sO > 0.0 ? aO / sO : axA;
float cA = sA / (sA + sO) * bergW(p, axA, hA / sA);
float cO = sO > 0.0 ? sO / (sA + sO) * bergW(p, axO, hO / sO) : 0.0;
float wB = cA + cO;
if (wB < 0.999) refl = reflAt(p, n, dy, uHz, calm, bl, r, r0);
if (wB > 0.001) {
vec2 rA, r0A, rO, r0O;
vec3 fA = cA > 0.001 ? reflAt(p, n, dy, axA, calm, bl, rA, r0A) : vec3(0.0);
vec3 fO = cO > 0.001 ? reflAt(p, n, dy, axO, calm, bl, rO, r0O) : vec3(0.0);
vec3 reflB = (cA * fA + cO * fO) / wB;
refl = wB < 0.999 ? mix(refl, reflB, wB) : reflB;
if (wB > 0.5) { r = cA >= cO ? rA : rO; r0 = cA >= cO ? r0A : r0O; }
}
#else
float wB = bergW(p, axB, ax.b);
if (wB < 0.999) refl = reflAt(p, n, dy, uHz, calm, bl, r, r0);
if (wB > 0.001) {
vec2 rB, r0B;
vec3 reflB = reflAt(p, n, dy, axB, calm, bl, rB, r0B);
refl = wB < 0.999 ? mix(refl, reflB, wB) : reflB;
if (wB > 0.5) { r = rB; r0 = r0B; }
}
#endif
vec3 body = mix(vec3(0.05, 0.12, 0.14), vec3(0.16, 0.27, 0.29), uLight) * mix(1.0, 0.75, smoothstep(0.0, 0.4, dy));
body = mix(body, mix(textureLod(uA1, p, 6.0).rgb * 0.5, gNS05 * 0.45, uNL), 0.35);
body = mix(body, body * vec3(0.55, 0.70, 1.05), uNL * 0.6);
float shade = 1.0;
#ifdef F_BODY
if (uBody > 0.0) {
vec2 nb = n * 0.45 / (1.0 + 0.35 * length(n));
vec2 rp = p + vec2(nb.x * 0.0030, nb.y * 0.0016 + sin(swPh) * 0.0035 * swA) * min(dy * 4.0, 1.0);
vec3 ph = plate(rp);
float cov = cover();
ph = mix(ph, mix(vec3(lum(ph)), ph, 0.6) * (0.86 + 0.14 * (1.0 - cov)), cov * 0.6);
body = mix(body, ph, uBody);
float open = uNL * smoothstep(0.5, 0.85, uBody) * step(uTrain, 0.0);
if (open > 0.0) { vec3 up = skyBase(vec2(r.x, uHz - 0.05)); body = mix(body, lum(body) * mix(0.80, 1.0, smoothstep(0.0, 0.30, dy)) * up / max(lum(up), 0.02), 0.68 * open); }
shade = mix(1.0, smoothstep(0.05, 0.22, lum(ph)), uFalls);
}
#endif
#ifdef F_TRAIN
if (uTrain > 0.0) {
float tRail = uSpot.y + (r.x - 0.5) * 0.0019 - 0.006;
float onT = 1.0 - smoothstep(0.016, 0.032, abs(r.y - tRail));
if (onT > 0.0) refl = mix(refl, textureLod(uMirT, screenOf(r, texture(uAD, r).r), 3.5 + uSkL).rgb, onT);
vec3 low = skyBase(vec2(r.x, 0.606)) * clamp(lum(texture(uA1, p).rgb) / 0.74, 0.12, 1.2);
body = mix(body, lum(body) * low / max(lum(low), 0.02), 0.65 * uNL);
refl = mix(low, refl, smoothstep(0.0, 1.0, textureLod(uAM, r, 5.5).r) * smoothstep(0.614, 0.570, r.y));
if (uTrain > 0.9) { vec3 tg; vec4 tr = trainWater(r0, p, tg); refl = mix(refl, tr.rgb, tr.a) + tg; }
}
#endif
float th = dy * 55.0 * 0.01745;
float fres = mix(0.08 + 0.92 * pow(1.0 - sin(th), 3.0), 1.0, uMirror * (1.0 - 0.5 * smoothstep(0.3, 1.2, length(n))));
vec3 c = mix(body, refl, fres * uRefl * shade);
c *= 1.0 + 0.10 * sin(swPh) * swA;
{ float cr = clamp(gRip.y * 0.8 - gRip.x * 0.25 * sign(uSunX - 0.5), -1.0, 1.0);
c = c * (1.0 + 0.26 * cr) + (0.10 * c + vec3(0.020, 0.026, 0.040)) * max(cr, 0.0); }
#ifdef F_CAUSTIC
if (uCaustic > 0.0) {
vec2 q = wp * vec2(1.0, 1.6) * 0.9;
float ca = vn(q * 4.0 + vec2(uTime * 0.22, uTime * 0.13)), cb = vn(q * 6.8 - vec2(uTime * 0.17, -uTime * 0.11) + 3.3);
float web = pow(max(0.0, 1.0 - abs(ca - cb) * 3.0), 5.0);
float cvis = (1.0 - cover()) * smoothstep(-0.01, 0.06, uSunEl) * smoothstep(0.03, 0.25, dy) * (1.0 - fres);
c += mix(sunCol(), body, 0.4) * web * 0.13 * cvis * uCaustic * mix(0.5, 1.0, uLight);
}
#endif
vec2 sd = (r - sunPt()) * vec2(uImgAspect, 1.0);
float vis = (1.0 - cover()) * (1.0 - uFog) * smoothstep(-0.03, 0.02, uSunEl);
vis *= openAt(sunPt());
float sx = 0.0008 + dy * 0.006, sy = 0.004 + dy * 0.03;
float path = exp(-sd.x * sd.x / sx - sd.y * sd.y / sy);
vec2 gq = wp * vec2(9.0, 22.0);
float gl = vn(gq + vec2(uTime * 1.7, 0.0)) * vn(gq * 1.7 + vec2(-uTime * 1.3, uTime * 0.6) + 5.2);
gl = mix(0.3, smoothstep(0.30, 0.72, gl), smoothstep(0.02, 0.08, dy));
float glit = path * (0.16 + 1.9 * gl * (1.0 - 0.7 * uMirror));
c += sunCol() * glit * 1.4 * vis * shade * (0.5 + uWarm) * (1.0 - smoothstep(0.66, 0.78, p.y));
if (uMoonVis > 0.001) {
vec2 md = (r - uMoon.xy) * vec2(uImgAspect, 1.0);
float mx = (0.0006 + dy * 0.008 * (0.5 + 1.6 * uWind)) * mix(1.0, 0.25, uMirror), my = (0.004 + dy * 0.03) * mix(1.0, 0.4, uMirror);
float mp = exp(-md.x * md.x / mx - md.y * md.y / my);
float mvis = uM * uMoonVis * (1.0 - cover()) * (1.0 - uFog) * openAt(uMoon.xy);
c += moonCol() * mp * (0.10 + 1.3 * gl * (1.0 - 0.92 * uMirror)) * 0.8 * mvis * shade * (1.0 - smoothstep(0.66, 0.78, p.y));
}
return c;
}
float rainLayer(vec2 su, float scale, float speed, float dens, float seed) {
su.x -= su.y * (0.08 + 0.25 * uWind);
vec2 p = vec2(su.x * scale, su.y * scale * 0.06 + uTime * speed);
vec2 id = floor(p), f = fract(p);
float h = h12(id + seed);
float x = abs(f.x - (0.2 + 0.6 * h));
float s = (1.0 - smoothstep(0.0, 0.08, x)) * smoothstep(0.0, 0.25, f.y) * (1.0 - smoothstep(0.55, 1.0, f.y));
return s * step(h, dens);
}
float snowLayer(vec2 su, float scale, float speed, float seed) {
vec2 p = su * scale;
p.y += uTime * speed;
p.x += uTime * speed * (0.25 + 0.8 * uWind) + sin(uTime * 0.7 + p.y * 0.5) * 0.25;
vec2 id = floor(p), f = fract(p) - 0.5;
float h = h12(id + seed);
vec2 off = vec2(h12(id + seed + 1.7), h12(id + seed + 3.1)) - 0.5;
float r = (0.06 + 0.10 * h) * mix(0.62, 1.0, uNL);
vec2 q = f - off * 0.6;
q.x -= q.y * (0.25 + 0.8 * uWind) * uNL; q.y /= 1.35 + 1.25 * uNL;
return smoothstep(r, r * 0.25, length(q)) * step(0.35, h);
}
float gustField(vec2 p) {
float gy = max(p.y - uHz, 0.004);
vec2 q = vec2((p.x - 0.5) / gy, 1.0 / gy);
float ph = q.y * 0.35 + uTime * (0.6 + 2.4 * uWind) * 0.35;
float bend = (fbm3(vec2(q.x * 0.05, q.y * 0.06)) - 0.5) * 2.4;
float side = uTime * (0.6 + 2.4 * uWind) * 0.035;
return fbm3(vec2(q.x * 0.06 + bend + side, ph + bend * 0.6));
}
vec4 leaves(vec2 p, vec3 bg) {
vec4 acc = vec4(0.0);
float cw = 1.0 / 12.0, ci = floor(p.x / cw);
for (int k = -1; k <= NL(1); k++) {
float c = ci + float(k);
float h = h12(vec2(c, 3.7)), h2 = h12(vec2(c, 9.1));
float t = uTime * (0.030 + 0.022 * h) + h2 * 7.0;
float cyc = floor(t), y = fract(t) * 1.3 - 0.15;
float on = step(0.15, h12(vec2(c, cyc)));
float nr = step(0.78, h12(vec2(c, cyc + 5.5)));
y = mix(y, fract(t * 1.5) * 1.3 - 0.15, nr);
float x = (c + 0.5) * cw + mix(0.025, 0.05, nr) * sin(uTime * (0.6 + 0.5 * h) + h * 6.3) + (y - 0.3) * (0.05 + 0.25 * uWind);
vec2 q = (p - vec2(x, y)) * vec2(uImgAspect, 1.0);
float an = uTime * (0.9 + 1.4 * h) + h * 6.0;
q = mat2(cos(an), -sin(an), sin(an), cos(an)) * q;
float flip = 0.22 + 0.78 * abs(sin(uTime * (1.3 + h) + h * 3.0));
float r = (0.0027 + 0.0012 * h) * mix(1.0, 2.3, nr);
float lx = q.x / (r * 1.6);
float wy = r * flip * (1.0 - 0.45 * max(lx, 0.0)) * (1.0 + 0.12 * min(lx, 0.0));
float e = length(vec2(lx, q.y / max(wy, 1e-5)));
float m = (1.0 - smoothstep(mix(0.55, 0.30, nr), 1.0, e)) * mix(0.95, 0.85, nr) * on * smoothstep(0.27, 0.34, y) * (1.0 - smoothstep(0.74, 0.81, y));
float vy = q.y / max(wy, 1e-5);
vec3 lc = mix(vec3(0.62, 0.26, 0.09), vec3(0.84, 0.54, 0.19), h2) * mix(0.35, 1.0, uLight) * (0.70 + 0.36 * flip) * mix(1.0, 0.72, nr);
lc *= (0.86 + 0.18 * vy) * (1.0 - 0.22 * exp(-vy * vy * 30.0) * flip);
lc = mix(lc, bg, mix(0.45, 0.12, nr));
acc = mix(acc, vec4(lc, 1.0), m);
}
return acc;
}
vec3 turbines(vec2 p, vec3 col, float d, float skyM) {
if (p.x < 0.66 || p.y < 0.30 || p.y > uHz + 0.01) return col;
if (skyM < 0.5 && d > 0.22) return col;
float px = 1.0 / gPx.y;
vec3 skyc = skyBase(p);
vec3 white = mix(vec3(0.62, 0.66, 0.74), vec3(0.93, 0.94, 0.95), uLight) * mix(1.0, 0.85, cover());
float ang0 = uTime * 6.2832 * (0.05 + 0.20 * uWind);
vec3 c = col;
for (int i = 0; i < NL(3); i++) {
vec3 T = i == 0 ? vec3(0.748, 0.408, 0.86) : i == 1 ? vec3(0.866, 0.400, 1.0) : vec3(0.968, 0.412, 0.90);
float sc = T.z;
vec2 hub = T.xy;
vec2 q = (p - hub) * vec2(uImgAspect, 1.0);
float a = 0.0;
float base = uHz - 0.006 + 0.004 * float(i);
if (p.y > hub.y && p.y < base) {
float t = (p.y - hub.y) / (base - hub.y);
float hw = mix(0.00045, 0.00095, t) * sc;
a = max(a, 1.0 - smoothstep(hw - px * 0.5, hw + px * 0.5, abs(q.x)));
}
vec2 nq = q - vec2(-0.0022 * sc, 0.0);
a = max(a, (1.0 - smoothstep(0.0024 * sc - px, 0.0024 * sc + px, abs(nq.x))) * (1.0 - smoothstep(0.0008 * sc - px, 0.0008 * sc + px, abs(nq.y))));
vec2 rq = vec2(q.x / 0.77, -q.y);
for (int k = 0; k < NL(3); k++) {
float an = ang0 + float(k) * 2.0944 + float(i) * 1.3;
vec2 u = vec2(cos(an), sin(an));
float sAl = dot(rq, u), e = abs(rq.x * u.y - rq.y * u.x);
float Lb = 0.050 * sc;
float w = mix(0.0011, 0.00025, clamp(sAl / Lb, 0.0, 1.0)) * sc;
float bl = step(-0.0004, sAl) * (1.0 - smoothstep(Lb - px, Lb + px, sAl)) * (1.0 - smoothstep(w - px * 0.6, w + px * 0.6, e));
a = max(a, bl);
}
a = max(a, 1.0 - smoothstep(0.0008 * sc - px, 0.0008 * sc + px, length(q)));
a *= 0.92;
vec3 tc = mix(white, skyc, 0.30 + 0.10 * float(i == 2));
tc = mix(tc, c * mix(0.58, 0.74, uM) + vec3(0.0, 0.004, 0.012), uNL);
c = mix(c, tc, a);
float on = smoothstep(-2.0, -4.0, uEl) * (0.15 + 0.85 * pow(0.5 + 0.5 * sin(uTime * 2.0944), 3.0));
vec2 lq = q - vec2(-0.0018 * sc, -0.0010 * sc);
float lr = length(lq);
c += vec3(1.0, 0.10, 0.06) * on * (exp(-lr * lr / (px * px * 1.6)) * 1.0 + exp(-lr / 0.005) * 0.18);
}
return c;
}
vec3 lighthouse(vec2 p, vec3 col) {
float on = uLampOn;
if (on <= 0.001) return col;
vec2 dv = (p - uBeam) * vec2(uImgAspect, 1.0);
float ang = uTime * 6.2832 / 10.0;
float toYou = pow(max(sin(ang), 0.0), 30.0);
float r = length(dv);
float fogK = clamp(uFog * 1.15 + uRain * 0.35 + uSnow * 0.3, 0.0, 1.0);
float dark = 1.0 - smoothstep(0.05, 0.55, uLight);
vec3 lc = vec3(1.0, 0.93, 0.78);
float px = 1.0 / gPx.y;
col += lc * on * (exp(-r * r / (px * px * 2.5)) * (0.7 + 0.5 * dark) + exp(-r / 0.0035) * (0.14 + 0.45 * toYou) * dark
+ exp(-r / 0.03) * (0.05 + 0.20 * toYou) * (1.0 + 3.0 * fogK) * dark);
float cs = cos(ang), sx = cs >= 0.0 ? 1.0 : -1.0;
float len = abs(cs) * mix(0.30, 1.0, fogK);
float along = dv.x * sx;
if (along > 0.0) {
float hw = 0.0025 + along * mix(0.05, 0.17, fogK);
float across = dv.y - along * 0.015;
float beam = exp(-across * across / (hw * hw)) * (1.0 - smoothstep(len * 0.35, len, along));
col += lc * beam * on * mix(0.12, 0.85, fogK) * 0.55 * dark * (1.0 - 0.5 * toYou);
}
return col;
}
uniform float uNumFy;
uniform highp sampler2DArray uPstT;
uniform vec4 uPst[5];
uniform vec4 uPsk[5];
uniform vec4 uPsb;
uniform float uPsi;
float pstT(vec4 A, float x, float yu, float lod) {
vec2 q = vec2((x / A.w + 0.22) / uPsb.x, (1.10 - yu / A.w) / uPsb.y);
if (lod < 3.0 && (min(q.x, q.y) < 0.0 || max(q.x, q.y) > 1.0)) return 0.0;
return textureLod(uPstT, vec3(clamp(q, 0.0, 1.0), A.x), lod).r;
}
uniform vec4 uTrk[2];
uniform vec4 uTk2[2]; uniform vec2 uNear; uniform float uAirN;
uniform float uPuff;
uniform vec3 uLeaf;
float gapAt(vec2 p) {
float t = p.y - 0.5; vec4 k = vec4(1.0, t, t * t, t * t * t); vec2 e = vec2(dot(uTrk[0], k), dot(uTrk[1], k));
return max(smoothstep(e.x - 0.0007, e.x + 0.0007, p.x) * smoothstep(e.y + 0.0007, e.y - 0.0007, p.x), uLeaf.z);
}
float numFa(float n, vec2 s, vec2 p, vec3 m) {
float up = uNumF.y - s.y;
float leaf = 1.0;
if (uForest * uLeaf.x > 0.0 && up < 0.05 * uRes.x) {
float d = uRes.x * uLeaf.x * (0.018 + 0.020 * vn(vec2(s.x / uRes.x * 15.0, 3.0))), g = lum(textureLod(uA1, p, 0.6).rgb) / max(lum(textureLod(uA1, p, 5.0).rgb), 0.02);
leaf = mix(1.0, smoothstep(-0.14, 0.14, up / d - 0.08 - 0.95 * smoothstep(0.55, 1.45, g)) * (1.0 - 0.16 * uLeaf.x * exp(-up / (0.022 * uRes.x))), uForest);
}
if (uPuff > 0.0) { float x = s.x / uRes.x - uTime * 0.0012; up -= uPuff * (0.58 * vn(vec2(x * 17.0, 1.0)) + 0.28 * vn(vec2(x * 43.0, 4.0)) + 0.14 * vn(vec2(x * 97.0, 8.0))) * mix(0.25, 1.0, smoothstep(0.02, 0.3, m.b)); }
float a = n * leaf * smoothstep(0.0, max(uNumF.z, 1.0), up) * uNumF.x;
if (uForest > 0.0) a *= mix(1.0, gapAt(p), uForest);
return a * mix(1.0, 1.0 - clamp(1.0 - m.r - m.g, 0.0, 1.0), step(uNumFy, s.y)) * (1.0 - smoothstep(0.975, 1.0, m.r));
}
vec3 numFront(vec3 c, vec2 p, vec3 m) {
vec2 s = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);
if (uForest > 0.0 && s.y > uNumF.y - 0.10 * uNumBox.y) {
float k = (s.y - uNumF.y) / uNumBox.y, soft = numL(vec2(s.x, uNumF.y - 0.10 * uNumBox.y), 6.6 + log2(uNumBox.y / 540.0) + uSkL) * smoothstep(-0.10, 0.04, k) * (1.0 - smoothstep(0.02, 0.24, k)) * uNumF.x * uLeaf.y * uForest * gapAt(p);
c *= mix(vec3(1.0), vec3(0.72, 0.66, 0.62), soft * (1.0 - uNL)); c += c * uNumInk * 0.9 * soft * uNL; }
if (uForest > 0.0 && uWho < 0.5) { float u = (uSnW.w - s.y) / uRes.y; c *= mix(vec3(1.0), mix(vec3(0.70, 0.775, 0.85), vec3(0.76, 0.69, 0.61), goldM(p)), smoothstep(-0.03, 0.10, u) * (1.0 - 0.65 * smoothstep(0.25, 0.42, u)) * smoothstep(0.30, 0.70, lum(c)) * uLight * uForest * (1.0 - uNL));
if (uMir.z > 0.0) {
vec2 q = vec2(s.x - 0.56 * uRes.x, s.y - uNumA.w - 0.40 * uNumBox.y) / uRes.x / vec2(0.46, 0.30); float b = exp(-dot(q, q));
c *= mix(vec3(1.0), mix(vec3(0.60, 0.69, 0.79), vec3(0.76, 0.62, 0.48), goldM(p)), uMir.z * b * smoothstep(0.35, 0.75, lum(c)) * (1.0 - uNL)); } }
if (uForest > 0.0 && uWho > 0.5) { float u = (uNumF.y - s.y) / uRes.y, ut = (uNumF.y - uNumA.w) / uRes.y - 0.03, hi = smoothstep(0.27, 0.46, ut);
c *= mix(vec3(1.0), mix(vec3(0.70, 0.775, 0.85), vec3(0.76, 0.69, 0.61), goldM(p)), smoothstep(-0.03, 0.10, u) * (1.0 - 0.65 * smoothstep(ut, ut + 0.17, u)) * smoothstep(0.30, 0.70, lum(c)) * uLight * uForest * (1.0 - uNL));
if (hi > 0.0) c *= mix(vec3(1.0), mix(vec3(0.46, 0.58, 0.72), vec3(0.70, 0.52, 0.36), goldM(p)), hi * min(0.9 * numAt(5.0 + uSkL) + 0.9 * numAt(6.4 + uSkL), 1.0) * smoothstep(0.35, 0.75, lum(c)) * (1.0 - uNL)); }
if (s.y < uNumA.w && s.y < uNumB.w) return c;
if (s.y < uNumF.y) {
if (uForest > 0.0) c *= 1.0 - 0.34 * gapAt(p) * numAt(4.2 + uSkL) * smoothstep(0.0, uNumF.z, uNumF.y - s.y) * smoothstep(0.35, 0.75, lum(c));
if (uInkS < 0.5) return c;
return mix(c, uNumInk, numFa(numAt(0.0) * uNumE.y, s, p, m));
}
if (uNumF.w > 0.0 && m.g > 0.0) {
float dn = s.y - uMir.x, k = dn / uNumBox.y; if (dn < 0.0) return c; vec2 g = gWn / (1.0 + length(gWn));
vec2 q = vec2(s.x + g.x * uNumBox.y * (0.004 + 0.10 * k), uMir.x - dn - g.y * uNumBox.y * 0.10 * k);
if (q.y > uMir.x) return c;
float a = numL(q, 0.6 + 4.5 * k + uSkL);
return mix(c, uNumInk * 0.94, a * uNumF.w * uNumF.x * m.g * (1.0 - smoothstep(0.05, 1.0, k)));
}
return c;
}
vec3 past(vec3 c, vec2 p, vec3 m) {
vec2 s = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);
if (s.y < uPst[4].z - 1.4 * uPst[4].w) return c;
vec2 g = gWn / (1.0 + length(gWn));
for (int j = 0; j < NL(5); j++) { int i = 4 - j;
vec4 A = uPst[i], B = uPsk[i]; float h = A.w, x = s.x - A.y, up = A.z - s.y;
float hy = min((1.0 - uHz) * uRes.y, A.z - 1.6 * h), lx = s.x + (mix(uMoon.x, uSunX, smoothstep(-0.06, 0.0, uSunEl)) - p.x) * gPx.x, sx = up < 0.0 ? lx + (s.x - lx) * (A.z - hy) / (s.y - hy) - A.y : x;
if (B.y < 0.003 || B.x < 0.002 || min(x, sx) > B.z + 0.30 * h || max(x, sx) < -0.30 * h || up > 1.30 * h || up < -1.25 * h) continue;
float sink = (1.0 - B.x) * 1.06 * h, l0 = log2(max(uPsb.z / h, 0.25)), dry = 1.0 - m.g;
vec3 ink = mix(uNumInk, textureLod(uMirT, vec2(gl_FragCoord.x / uRes.x, 1.0 - uHz + 0.035), 5.0 + uSkL).rgb, B.w);
ink = mix(ink, vec3(0.30, 0.50, 0.86), uPsi);
if (up > 0.0) {
float sf = min(1.0 + 0.3 * float(i), 1.0 / max(B.y, 0.5)) * pstT(A, x, up + sink, l0 + log2(h * 0.16)) * smoothstep(0.0, 0.10, up / h) * smoothstep(1.30, 1.06, up / h) * smoothstep(-0.30, -0.08, x / h) * smoothstep(0.30, 0.08, (x - B.z) / h);
c *= 1.0 - sf * B.y * mix(mix(vec3(0.46, 0.36, 0.24), vec3(0.80, 0.71, 0.58), smoothstep(0.42, 0.78, lum(c)) * mix(1.0, m.g, step(0.01, uPsi))), vec3(0.20, 0.16, 0.10), uPsq.x);
c += uNumInk * sf * uPsq.x * 0.10 * B.y;
} else {
float dn = -up, k = dn / h;
if (uPsq.y > 0.0 && m.g > 0.0) {
vec2 o1 = g * h * vec2(0.012 + 0.17 * k, 0.16 * k);
float a = pstT(A, x + o1.x, max(dn + o1.y, 0.0) + sink, l0 + 0.5 + 2.6 * k);
c = mix(c, ink * 0.92, a * uPsq.y * B.y * m.g * (1.0 - smoothstep(0.0, 1.05, k)));
float f0 = pstT(A, x, sink + 0.03 * h, l0 + 2.5);
c += (0.10 + 0.25 * lum(c)) * f0 * B.y * m.g * exp(-dn * dn / (0.0009 * h * h + 1.0));
}
if (dry > 0.01 && uPsb.w > 0.0) {
float f0 = pstT(A, x, sink + 0.05 * h, l0 + 3.2) * exp(-k / 0.05) * 0.45, sh = pstT(A, sx, dn / 0.80 + sink, l0 + 1.2 + 2.8 * k) * (1.0 - smoothstep(0.15, 0.95, k));
c *= mix(vec3(1.0), mix(vec3(0.30, 0.33, 0.44), vec3(0.45), uPsq.x), clamp(max(f0, sh) * uPsb.w, 0.0, 1.0) * B.y * dry);
}
}
}
return c;
}
vec3 scene(vec2 fc, float zoom, float push, out float dOut, out vec2 pOut) {
vec2 uv = coverUV(fc, uImgAspect, uHz, zoom * uPZ.x) - uPZ.yz;
{ float sa = uRes.x / uRes.y; vec2 s = sa < uImgAspect ? vec2(sa / uImgAspect, 1.0) : vec2(1.0, uImgAspect / sa); gPx = uRes * zoom * uPZ.x / s; }
#ifdef F_HEAT
if (uHeat > 0.0) {
float hb = exp(-pow((uv.y - uHz + 0.006) / 0.016, 2.0)) * uHeat * uMixT * (1.0 - cover()) * (1.0 - uRain);
uv += (vec2(vn(vec2(uv.x * 90.0, uv.y * 260.0 - uTime * 2.6)), vn(vec2(uv.x * 70.0 + 5.0, uv.y * 300.0 - uTime * 3.1))) - 0.5) * vec2(0.0016, 0.0024) * hb;
}
#endif
float d = 0.0;
vec2 p = lookP(uv, push);
float gust = 0.0, field = 0.0;
#ifdef F_GRAIN
if (uGrain > 0.0) {
field = smoothstep(uHz + 0.012, uHz + 0.05, p.y);
gust = gustField(p);
{ vec2 g2 = ripples(p, 0.42, 0.10); float gy2 = max(p.y - uHz, 0.004);
p.x -= g2.x * 0.085 * gy2 * field * uGrain; gust = clamp(gust + 0.22 * (g2.y + abs(g2.x) * 0.5) * field, 0.0, 1.0); }
float near = smoothstep(uHz, 1.0, p.y);
p.x += (gust - 0.5) * 0.0045 * field * near * (0.4 + 0.9 * uWind) * (1.0 - 0.6 * uRain) * uGrain;
float gyS = max(p.y - uHz, 0.004);
vec2 qS = vec2((p.x - 0.5) / gyS, 1.0 / gyS);
float ph1 = 4.5 * vn(vec2(qS.x * 2.6, qS.y * 1.5)), ph2 = 4.5 * vn(vec2(qS.x * 3.4 + 17.0, qS.y * 1.8 + 5.0));
float sw = 0.62 * sin(uTime * 2.325 + ph1) + 0.38 * sin(uTime * 3.330 + ph2);
float ampS = 0.027 * gyS * field * (0.85 + 0.25 * uWind) * (1.0 - 0.5 * uRain) * uGrain;
ampS *= 1.0 - 0.75 * smoothstep(0.26, 0.14, gl_FragCoord.y / uRes.y);
p.x += (sw - 0.15) * ampS;
}
#endif
#ifdef F_ICE
{
vec4 aq = texture(uAX, vec2(p.x, 0.5 / 257.0));
float aB = axDec(aq), hB = max(aq.b * 0.25, 0.004);
float bm = textureLod(uAM, p, 1.0).b;
if (bm > 0.01 && p.y < aB && p.y > aB - hB - 0.01) {
float ph = 6.2832 * vn(vec2(p.x * 4.0, 3.3)) + 2.1 * vn(vec2(p.x * 11.0, 8.7));
float rise = 0.62 * sin(uTime * 0.85 + ph) + 0.38 * sin(uTime * 1.31 + 1.7 * ph);
p.y += rise * 0.00048 * clamp((aB - p.y) / hB, 0.0, 1.0) * bm * (1.0 + 0.6 * uWind);
}
}
#endif
d = texture(uAD, p).r;
vec3 m = texture(uAM, p).rgb;
#ifdef F_GAPS
m.r = m.b; m.b = 0.0;
#endif
#ifdef F_TRAIN
float rail = smoothstep(0.6060, 0.6072, p.y) * (1.0 - smoothstep(0.6112, 0.6122, p.y - 0.0019 * (p.x - 0.5))) * smoothstep(0.50, 0.70, lum(texture(uA1, p).rgb)) * (1.0 - m.r);
m.r += rail;
if (p.y > 0.618 && p.y < 0.650) {
vec2 in_ = mix(mix(vec2(9.5, 7.5), vec2(7.0, 6.5), smoothstep(0.632, 0.642, p.y)), vec2(4.0, 4.5), smoothstep(0.6450, 0.6462, p.y)) / 1440.0;
float pier = 1.0 - max(texture(uAM, vec2(p.x - in_.x, 0.6485)).g, texture(uAM, vec2(p.x + in_.y, 0.6485)).g), L = lum(textureLod(uA1, p, 0.0).rgb), Lb = lum(textureLod(uA1, p, 1.0).rgb);
float over = min(lum(textureLod(uA1, vec2(p.x, max(p.y - 0.0022, 0.6236)), 1.0).rgb), lum(textureLod(uA1, vec2(p.x, max(p.y - 0.0045, 0.6236)), 1.0).rgb));
float sky = smoothstep(0.6216, 0.6226, p.y - 0.0019 * (p.x - 0.5)) * (1.0 - smoothstep(0.6320, 0.6365, p.y)) * smoothstep(0.52, 0.72, L) * smoothstep(0.50, 0.66, over) * (1.0 - smoothstep(0.875, 0.905, Lb) * smoothstep(0.6275, 0.6285, p.y)) * (1.0 - pier);
m.r = max(m.r, sky * (1.0 - m.g));
m.g = max(m.g, smoothstep(0.6380, 0.6390, p.y) * (1.0 - pier) * (1.0 - m.r)); }
#endif
vec3 col = vec3(0.0);
float wSolid = clamp(1.0 - m.r - m.g, 0.0, 1.0);
vec3 pl0 = plate0(p);
vec3 sol = (wSolid > 0.001 || (m.g > 0.001 && uBody > 0.0) || (uSpill > 0.0 && m.b > 0.01)) ? solid(p, d) : pl0;
vec3 pbase = mix(pl0, texture(uA1, p).rgb, uNL);
vec3 litAll = sol / max(pbase, vec3(0.02));
litAll = min(litAll, mix(vec3(8.0), vec3(0.72, 0.82, 1.08), uNL));
gLitK = sol / max(pbase * gDayK, vec3(0.02));
col += sol * wSolid;
#ifdef F_SKY
if (wSolid > 0.01 && p.y < uHz + 0.004) {
float lz = log2(max(uRes.x, 1.0) / 26.0), nl = numAt(lz);
if (nl > 0.01) { float edge = smoothstep(0.02, 0.5, textureLod(uAM, p, 4.0).r); col += uNumInk * (0.35 * lum(uNumInk) * 0.10 + sol * 1.5) * nl * edge * uNumE.x * wSolid; }
}
if (m.r > 0.001) { vec3 sk = skyColor(p);
#ifdef F_TRAIN
if (rail > 0.0) sk = mix(sk, mix(uNumInk, sk, uNumK.y * smoothstep(0.085, 0.0, uHz - p.y)), numAt(0.0) * uNumE.y * rail);
#endif
col += sk * m.r; }
#endif
#ifdef F_WATER
if (m.g > 0.001) col += water(p) * m.g;
#endif
#ifdef F_SAND
if (uSand > 0.0) {
col *= 1.0 - 0.22 * uRain * clamp(1.0 - m.r - m.g, 0.0, 1.0) * uSand;
float gust = (0.15 + 0.85 * uWind) * (1.0 - uRain) * (1.0 - uSnow * 0.7) * uSand;
if (m.b > 0.01) {
float st = fbm(vec2(p.x * 30.0 - uTime * (0.3 + 1.6 * uWind), p.y * 170.0 + p.x * 25.0 + uTime * 0.5));
vec3 sandC = mix(sol * 1.15 + 0.06, vec3(0.98, 0.84, 0.66) * mix(0.5, 1.0, uLight), 0.45);
float so = smoothstep(0.42, 0.78, st) * m.b * gust * 0.85; col = mix(col, sandC, so); gOcc = max(gOcc, so);
}
float ground = clamp(1.0 - m.r - m.g, 0.0, 1.0) * smoothstep(uHz + 0.03, uHz + 0.10, p.y);
if (ground > 0.01) {
float gy = max(p.y - uHz, 0.01);
vec2 q = vec2((p.x - 0.5) / gy, 1.0 / gy);
vec2 sq = vec2(q.x * 0.7 - uTime * (0.5 + 2.2 * uWind), q.y * 2.6);
sq.y += (fbm3(sq * vec2(0.6, 0.3) + 4.0) - 0.5) * 1.6;
float sn = fbm3(sq);
col = mix(col, col * 1.08 + 0.03, smoothstep(0.52, 0.80, sn) * ground * smoothstep(0.2, 0.7, uWind) * gust * 0.7);
}
}
#endif
#ifdef F_GRAIN
if (uGrain > 0.0 && field > 0.0) {
float lift = smoothstep(0.45, 0.78, gust) * field * (0.6 + 0.8 * uWarm) * (1.0 - 0.5 * uRain) * (1.0 - 0.6 * smoothstep(0.80, 0.95, p.y));
col = mix(col, col * 1.16 + vec3(0.035, 0.028, 0.006) * uLight, lift * 0.85 * uGrain);
col *= 1.0 - 0.10 * smoothstep(0.42, 0.18, gust) * field * uGrain;
col *= 1.0 - 0.12 * uRain * field * uGrain;
float straw = smoothstep(1.0, -4.0, uEl) * (1.0 - smoothstep(0.45, 0.85, uNS)) * smoothstep(uHz + 0.05, 1.0, p.y);
col *= mix(vec3(1.0), vec3(1.11, 1.02, 0.86), straw * field * uGrain);
}
#endif
#ifdef F_FALLS
if (uFalls > 0.0) {
if (m.b > 0.01) {
float sp = 0.75 + 0.6 * uRain;
float sx = p.x * 120.0 - 0.5, i0 = floor(sx), w1 = smoothstep(0.15, 0.85, sx - i0);
float stA = 0.0, stB = 0.0;
for (int k = 0; k < 2; k++) {
float hs = h12(vec2(i0 + float(k), 4.1)), v = sp * (0.70 + 0.70 * hs), ph = 23.0 * hs;
float st = fbm(vec2(p.x * 300.0, p.y * 26.0 - uTime * v * 1.4 + ph));
float fine = vn(vec2(p.x * 700.0 + 3.0, p.y * 90.0 - uTime * v * 3.2 + ph * 1.7));
if (k == 0) stA = st * 0.75 + fine * 0.25; else stB = st * 0.75 + fine * 0.25;
}
float wa = 1.0 - w1, sv = 0.5 + (wa * (stA - 0.5) + w1 * (stB - 0.5)) / sqrt(wa * wa + w1 * w1);
vec3 wv = mix(col * 0.78, col * 1.12 + 0.05 * mix(0.4, 1.0, uLight), smoothstep(0.32, 0.72, sv));
col = mix(col, wv, m.b * 0.9 * uFalls);
}
vec2 q = (p - uSpot) * vec2(uImgAspect, 1.0);
float up = max(-q.y, 0.0);
q.x += (0.15 + 1.1 * uWind) * up * 0.8;
float r = length(q * vec2(0.8, 1.5));
if (r < 0.09) {
float puff = fbm(q * 55.0 + vec2(-uTime * (0.2 + 0.6 * uWind), uTime * 0.35));
float mist = exp(-r * r / 0.0009) * smoothstep(0.30, 0.75, puff);
vec3 mc = mix(vec3(0.70, 0.74, 0.78), vec3(0.93, 0.95, 0.97), uLight) + sunCol() * 0.18 * uWarm;
mc = mix(mc, gNS03 * 1.25 + vec3(0.62, 0.72, 1.0) * uM * 0.12, uNL);
col = mix(col, mc, clamp(mist * 0.55 * (1.0 + 0.6 * uFog + 0.4 * uRain), 0.0, 0.8) * uFalls);
}
{
vec2 f = (p - uSpot) * vec2(uImgAspect, 1.0); float L0 = lum(col), boil = fbm(vec2(f.x * 160.0, f.y * 300.0 - uTime * 0.9));
float on = max(m.b, smoothstep(1.0, 0.35, length(f / vec2(0.050, 0.019))));
col = mix(col, L0 * vec3(0.80, 0.89, 1.06), 0.85 * on * uNL * uFalls); col *= mix(1.0, 0.84, smoothstep(0.55, 0.95, L0) * on * uNL * uFalls);
float g = exp(-pow(f.x / 0.021, 2.0) - pow((f.y + 0.006) / 0.0105, 2.0)) * smoothstep(0.05, 0.75, boil + 0.25);
vec3 fo = mix(mix(vec3(0.62, 0.68, 0.76), vec3(0.93, 0.94, 0.95), uLight) + sunCol() * 0.06 * uWarm, vec3(0.62, 0.71, 0.88), uNL);
col = mix(col, fo * (0.80 + 0.35 * boil), clamp(g * 1.15, 0.0, 0.92) * uFalls);
}
}
#endif
#ifdef F_STEAM
if (uSteam > 0.0) {
float h = uSpot.y - p.y;
if (h > -0.006) {
float hh = max(h, 0.0);
float lean = -(0.05 + 0.9 * uWind) * pow(hh, 1.15) * 1.6;
float dx = (p.x - uSpot.x - lean) * uImgAspect;
float hw = 0.020 + hh * 0.30;
float top = (0.22 - 0.07 * uWind) * mix(1.0, 1.25, uCold);
if (abs(dx) < hw * 2.2 && hh < top) {
float core = exp(-dx * dx / (hw * hw) * 1.2);
float vR = 0.35 + 0.45 * uWind, cw = exp(-dx * dx / (hw * hw) * 2.2);
vec2 tq = vec2(dx / hw * 1.3, log(hh + 0.02) * 3.0 - uTime * vR * 1.3);
vec2 wq = tq + (vec2(fbm3(tq * 0.8 + 3.1), fbm3(tq * 0.8 + 7.7)) - 0.5) * 1.2;
vec2 tqE = vec2(dx / hw * 1.3 + 4.3, log(hh + 0.02) * 3.0 - uTime * vR * 0.75 + 2.9);
vec2 wqE = tqE + (vec2(fbm3(tqE * 0.8 + 3.1), fbm3(tqE * 0.8 + 7.7)) - 0.5) * 1.2;
float tC = fbm(wq), tE = fbm(wqE);
float nC = 1.0 / sqrt(cw * cw + (1.0 - cw) * (1.0 - cw));
float turb = 0.5 + (cw * (tC - 0.5) + (1.0 - cw) * (tE - 0.5)) * nC;
float dens = core * (0.42 + 0.58 * smoothstep(0.30, 0.70, turb));
dens *= (1.0 - smoothstep(top * 0.30, top, hh)) * smoothstep(-0.006, 0.006, h);
dens *= mix(1.0, 0.55, smoothstep(0.0, 0.08, hh));
dens *= 1.0 - uFog * smoothstep(0.02, 0.08, hh);
vec3 sc = mix(vec3(0.80, 0.82, 0.85), vec3(0.97, 0.97, 0.96), uLight);
sc = mix(sc, gNS06 * 1.20 + vec3(0.62, 0.72, 1.0) * uM * 0.16, uNL);
sc = mix(sc, col * 1.12 + 0.05, 0.40) + sunCol() * 0.06 * uWarm;
float sx = sign(sunPt().x - uSpot.x);
vec2 so = vec2(-0.35 * sx, -0.35);
float lit = clamp(0.5 + (cw * (tC - fbm(wq + so)) + (1.0 - cw) * (tE - fbm(wqE + so))) * nC * 3.0, 0.0, 1.0);
sc *= mix(0.84, 1.05, lit);
float sd = clamp(dens * 0.70, 0.0, 0.6) * uSteam; col = mix(col, sc, sd); gOcc = max(gOcc, sd);
}
}
}
#endif
#ifdef F_SPILL
if (uSpill > 0.0 && m.b > 0.01) {
float fall = clamp(m.b * 2.0 - 1.0, 0.0, 1.0);
float drop = clamp((p.y - uSpot.y) / 0.065, 0.0, 1.0);
float free = smoothstep(0.5, 0.95, min(textureLod(uAM, p, 4.0).b * 2.0, 1.0));
float off = vn(p * vec2(24.0, 50.0)) * 0.6;
float w = 0.8 + 0.5 * uWind;
vec3 sea = col, fl = col;
if (fall < 0.999) {
vec2 fv = mix(vec2((uSpot.x - p.x) * 0.008, 0.0010), vec2(0.0025 + 0.004 * uWind, 0.0015 + 0.010 * max(p.y - 0.575, 0.0)),
smoothstep(0.50, 0.58, p.y)) * w * free;
float t1 = fract(uTime / 9.0 + off), t2 = fract(uTime / 9.0 + off + 0.5);
sea = mix(plateBase(p - fv * (t1 - 0.5) * 9.0) * litAll, plateBase(p - fv * (t2 - 0.5) * 9.0) * litAll, abs(t1 - 0.5) * 2.0);
}
if (fall > 0.001) {
vec2 fv = vec2(0.0, 0.004 + 0.018 * drop) * w * mix(0.35, 1.0, free);
float t1 = fract(uTime / 2.0 + off), t2 = fract(uTime / 2.0 + off + 0.5);
fl = mix(plateBase(p - fv * (t1 - 0.5) * 2.0) * litAll, plateBase(p - fv * (t2 - 0.5) * 2.0) * litAll, abs(t1 - 0.5) * 2.0);
float st = fbm(vec2(p.x * 220.0, log(0.25 + drop) * 2.4 - uTime * 0.9));
fl *= 0.90 + 0.20 * st * 0.7 + 0.03;
}
float blF = fbm(vec2(p.x * 5.0 - uTime * 0.018, p.y * 16.0 - uTime * 0.040)) - 0.5;
float blN = fbm(vec2(p.x * 3.0 + 7.3 - uTime * 0.036, p.y * 8.5 - uTime * 0.095)) - 0.5;
float wN = smoothstep(0.56, 0.80, p.y);
float bl = (blF * (1.0 - wN) + blN * wN) / sqrt((1.0 - wN) * (1.0 - wN) + wN * wN);
sea *= 1.0 + 0.12 * bl * (1.0 - fall) * smoothstep(uSpot.y + 0.02, uSpot.y + 0.10, p.y) * free;
col = mix(col, mix(sea, fl, fall), smoothstep(0.02, 0.3, m.b));
}
#endif
#ifdef F_SPILL
if (uSpill > 0.0) {
float fy = p.y - (uSpot.y + 0.066);
float foot = exp(-fy * fy / 0.00012) * smoothstep(0.415, 0.45, p.x) * (1.0 - smoothstep(0.64, 0.68, p.x));
if (foot > 0.01) {
float wv = fbm(vec2(p.x * 70.0 + uTime * 0.03, p.y * 110.0 + uTime * 0.45));
col = mix(col, max(col, vec3(lum(col))) * 1.06 + 0.02, smoothstep(0.45, 0.75, wv) * foot * 0.55);
}
}
#endif
#ifdef F_FOREST
if (uForest > 0.0) {
vec3 air = skyBase(p) * mix(1.0, 0.62, uNL);
float far = 1.0 - smoothstep(0.18, 0.55, mix(d, nearF(p), uForest));
float mz = fbm(vec2(p.x * 2.4 - uTime * (0.022 + 0.03 * uWind), p.y * 6.0 + 0.4 * sin(uTime * 0.09)));
col = mix(col, air, smoothstep(0.40, 0.80, mz) * (0.12 + 0.26 * far) * (1.0 + 0.8 * uFog));
float gz = fbm(vec2(p.x * 1.7 - uTime * (0.032 + 0.04 * uWind), p.y * 11.0 - uTime * 0.012));
col = mix(col, air, smoothstep(0.50, 0.85, gz) * 0.30 * (0.3 + 0.7 * smoothstep(0.0, 0.5, far)) * smoothstep(0.40, 0.52, p.y) * (1.0 - smoothstep(0.66, 0.78, p.y)) * (1.0 + 0.6 * uFog));
float yS = 1.0 - gl_FragCoord.y / uRes.y;
col = mix(col, air, 0.42 * smoothstep(0.012, 0.035, uSunEl) * (1.0 - smoothstep(0.16, 0.34, yS)) * smoothstep(0.92, 0.55, lum(col) / max(lum(air), 0.05)));
float side = clamp((uSunX - 0.5) * 1.4, -1.0, 1.0);
vec2 v = (p - vec2(0.5 + side * 1.1, -0.6)) * vec2(uImgAspect, 1.0);
float ang = atan(v.x, v.y);
float b = vn(vec2(ang * 42.0 + uTime * 0.015, 1.3)) * 0.6 + vn(vec2(ang * 110.0 - uTime * 0.03, 7.1)) * 0.4;
float beam = smoothstep(0.52, 0.86, b) * (0.50 + 0.50 * vn(vec2(ang * 9.0, uTime * 0.30)));
float g = (1.0 - cover()) * smoothstep(-0.02, 0.08, uSunEl) * (1.0 - 0.8 * uRain) * (1.0 - 0.5 * uSnow)
* (0.06 + 0.94 * far * far) * smoothstep(0.02, 0.12, yS) * mix(0.40, 1.0, smoothstep(0.14, 0.40, yS))
* (1.0 - smoothstep(0.62, 0.85, p.y));
col *= 1.0 - 0.11 * g * (1.0 - beam);
col += (1.0 - col) * mix(vec3(1.0), sunCol(), 0.6) * beam * g * mix(0.30, 0.58, uWarm) * mix(0.5, 1.0, uLight);
if (uNL > 0.0) {
vec3 mistN = mix(vec3(lum(gNS10)), gNS10, 0.75) * mix(1.05, 1.25, uM);
col = mix(col, mistN, far * 0.32 * uNL);
float e1 = 1.5 * uSk / gPx.x, Lc = lum(texture(uA1, p).rgb);
float Ln = max(lum(texture(uA1, p - vec2(e1, 0.0)).rgb), lum(texture(uA1, p + vec2(e1, 0.0)).rgb));
float rim = smoothstep(0.06, 0.22, Ln - Lc) * smoothstep(0.45, 0.25, Lc) * smoothstep(0.35, 0.60, d);
col += mistN * rim * mix(0.20, 0.35, uM) * uNL;
float ms = clamp((uMoon.x - 0.5) * 1.4, -1.0, 1.0);
vec2 mvv = (p - vec2(0.5 + ms * 1.1, -0.6)) * vec2(uImgAspect, 1.0);
float ma = atan(mvv.x, mvv.y);
float mb = smoothstep(0.55, 0.88, vn(vec2(ma * 42.0 + uTime * 0.010, 4.3)) * 0.6 + vn(vec2(ma * 110.0 - uTime * 0.02, 9.1)) * 0.4);
col += mistN * mb * uM * uMoonVis * (1.0 - cover()) * (0.10 + 0.50 * far * far) * smoothstep(0.30, 0.45, p.y) * 0.45 * uNL;
}
vec4 lf = leaves(p, col);
col = mix(col, lf.rgb, lf.a * (1.0 - uSnow));
}
#endif
#ifdef F_TRAIN
if (uTrain > 0.9) { vec3 tg; vec4 tr = train(p, col, tg); col = mix(col, tr.rgb, tr.a) + tg; gOcc = max(gOcc, tr.a); }
#endif
#ifdef F_TURB
if (uTurb > 0.0) col = turbines(p, col, d, m.r);
#endif
#ifdef F_BEACON
if (uBeacon > 0.0) col = lighthouse(p, col);
#endif
#ifdef F_SKY
if (uVe.x > 0.003) {
float V = lostIn(vec2(fc.x, uRes.y - fc.y) / uRes, p, d);
if (V > 0.003 && (m.r < 0.997 || gOcc > 0.003)) { col = mix(col, skyColor(p), V); gOcc *= 1.0 - V; }
}
#endif
if (uNumF.x > 0.002) col = numFront(col, p, m);
if (uPsq.w > 0.002) col = past(col, p, m);
dOut = d; pOut = p;
return col;
}
float gNum = 0.0;
vec3 noSun(vec3 col) {
float gk = max(max(uFog, uSnow), max(max(uRain, uStorm), smoothstep(0.55, 0.95, uCloud))) * (1.0 - uNL) * (1.0 - gM.r) * (1.0 - gNum);
if (gk < 0.002) return col;
float l0 = max(lum(col), 0.004), l1 = 0.05 + 0.70 * l0;
return mix(col, mix(vec3(l1), col * (l1 / l0), 0.62) * vec3(0.95, 0.99, 1.05), 0.90 * gk);
}
vec3 weather(vec3 col, vec2 fc, vec2 iuv, float d) {
vec2 su = fc / uRes;
#ifdef POST
vec3 m = gM;
#else
vec3 m = texture(uAM, iuv).rgb;
#endif
float L = lum(col);
col = mix(col, mix(vec3(L), col, 0.78) * vec3(0.94, 0.99, 1.07), uCold * 0.55);
col = mix(col, col * vec3(1.06, 0.98, 0.88), uAutumn * 0.5);
col *= mix(1.0, 1.0 - 0.18 * uRain - 0.2 * uStorm, (1.0 - m.r * 0.5) * (1.0 - 0.8 * gNum));
if (uFog > 0.002) {
float bank = fbm(vec2(iuv.x * 2.5 - uTime * 0.01, iuv.y * 6.0));
if (uForest > 0.0) d = mix(d, nearF(iuv), uForest);
float fogAmt = uFog * max(1.0 - smoothstep(0.18, 1.0, d), max(0.34, 0.92 * exp(-abs(iuv.y - uHz) / 0.045) * (1.0 - smoothstep(0.30, 0.62, d) * (1.0 - m.g))) * (1.0 - uForest)) * (0.65 + 0.5 * bank) * mix(1.0, 0.20, smoothstep(0.0, 0.22, uHz - iuv.y)) * (1.0 - 0.45 * gNum);
vec3 fogC = mix(vec3(0.30, 0.33, 0.38), vec3(0.80, 0.835, 0.87), uLight) * mix(vec3(1.0), vec3(1.05, 0.95, 0.88), uWarm * 0.6);
vec3 nsF = gNS03;
vec3 fogN = mix(vec3(lum(nsF)), nsF, 0.18) * (0.88 + 0.26 * bank) * mix(1.10, 0.66, smoothstep(0.40, 0.85, su.y));
fogC = mix(fogC, fogN + vec3(0.40, 0.24, 0.12) * uCityGlow * 0.26, uNL);
col = mix(col, fogC, clamp(fogAmt * mix(1.0, 0.86, uNL), 0.0, 0.92));
}
float calm = (1.0 - smoothstep(0.62, 0.73, su.y)) * smoothstep(0.17, 0.27, su.y);
float pa = mix(0.35, 1.0, calm);
vec2 s2 = vec2(su.x * uRes.x / uRes.y, su.y);
if (uRain > 0.01) {
float r = rainLayer(s2, 70.0, 1.9, 0.55 * uRain, 1.0) * 0.45
+ rainLayer(s2, 45.0, 2.6, 0.45 * uRain, 7.0) * 0.6
+ rainLayer(s2, 26.0, 3.4, 0.35 * uRain, 13.0) * 0.8;
vec3 rc = mix(mix(vec3(0.75, 0.78, 0.82), vec3(0.95), uLight), gNS10 * 1.7, uNL);
col = mix(col, rc, clamp(r * 0.30 * pa * mix(1.0, 0.35, uNL), 0.0, 1.0));
col += col * r * uNL * 1.1 * smoothstep(0.40, 0.70, lum(col)) * (1.0 - gNum);
}
if (uSnow > 0.01) {
float f = snowLayer(s2, 52.0, 0.40, 13.0) * 0.5 * (1.0 - uNL) + snowLayer(s2, 34.0, 0.45, 1.0) * mix(0.75, 0.55, uNL) + snowLayer(s2, 20.0, 0.75, 5.0) * mix(0.8, 0.55, uNL) + snowLayer(s2, 11.0, 1.15, 9.0) * mix(0.35, 0.22, uNL);
vec3 nsC = gNS10;
vec3 fc2 = mix(vec3(0.97, 0.98, 1.0) * mix(0.55, 1.0, uLight), mix(vec3(lum(nsC)), nsC, 0.45) * 1.7 + vec3(0.05) + vec3(0.10) * uM, uNL);
col = mix(col, fc2, clamp(f * uSnow * pa * mix(1.0, 0.65, uNL), 0.0, 0.9));
}
if (uFlash > 0.0) { float fl = 0.35 + 0.65 * smoothstep(0.30, 0.70, fbm(su * vec2(2.2, 3.0) + floor(uTime * 0.37) * 7.13));
col += vec3(0.80, 0.85, 1.0) * uFlash * (0.15 + 0.6 * m.r) * fl * mix(1.0, 0.22, smoothstep(0.40, 0.78, su.y)) * mix(1.0, 0.55, uNL); }
return col;
}
float sdSeg(vec2 p, vec2 a, vec2 b) { vec2 pa = p - a, ba = b - a; return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0)); }
float moteLayer(vec2 s, float cell, float r, vec2 vel, float dens, float seed, float soft, float tw) {
vec2 q = (s - vel * uTime) / cell, id = floor(q), f = fract(q);
if (h12(id + seed) > dens) return 0.0;
float h2 = h12(id + seed + 17.3), h3 = h12(id + seed + 31.7);
vec2 c = 0.25 + 0.5 * vec2(h2, h3) + 0.11 * vec2(sin(uTime * (0.5 + 0.5 * h2) + 6.28 * h3), sin(uTime * (0.4 + 0.4 * h3) + 6.28 * h2));
float dd = length((f - c) * cell) / r;
float a = soft > 0.5 ? (1.0 - smoothstep(0.55, 1.0, dd)) * 0.45 : exp(-dd * dd * 1.6);
return a * mix(1.0, 3.2 * pow(0.5 + 0.5 * sin(uTime * (1.7 + 2.6 * h2) + 40.0 * h3), 18.0), tw);
}
vec3 motes(vec3 col, vec2 fc, vec2 iA, float dA, float more) {
vec2 su = fc / uRes;
float band = smoothstep(0.20, 0.28, su.y) * (1.0 - smoothstep(0.62, 0.71, su.y));
float lit = uLight * (1.0 - uNS) * (1.0 - 0.75 * cover()) * (1.0 - uRain) * (1.0 - uSnow) * (1.0 - 0.7 * uFog);
if (band * lit * uMote.y < 0.002) return col;
float k = uRes.y / 832.0;
vec2 s = fc / k; float W = uRes.x / k;
float kind = uMote.x, wind = 0.6 + 0.8 * uWind;
vec2 dv = (iA - sunPt()) * vec2(uImgAspect, 1.0);
vec3 lc = sunCol() * (0.10 + 1.10 * exp(-length(dv) * 2.2));
float a = 0.0;
for (int i = 0; i < 3; i++) {
float fi = float(i);
float dl = fi < 0.5 ? 0.30 : fi < 1.5 ? 0.55 : 0.85;
float sc = fi < 0.5 ? 1.0 : fi < 1.5 ? 1.9 : 4.4;
vec2 sh = vec2(uDrift.x * W, -uDrift.y * 832.0) * (dl - 0.35);
vec2 v = kind > 2.5 ? vec2(2.0, -1.0) : kind > 1.5 ? vec2(1.2, 0.5) : vec2(8.0, 1.2) * wind;
float cell = (kind > 2.5 ? 30.0 : kind > 1.5 ? 42.0 : 46.0) * sc, dens = kind > 2.5 ? 0.30 : kind > 1.5 ? 0.30 : 0.36;
float m = moteLayer(s - sh, cell, (kind > 2.5 ? 0.45 : 1.0) * sc, v * sc, fi > 1.5 ? dens * 0.6 : dens, 3.7 * fi + 1.3, fi > 1.5 ? 1.0 : 0.0, kind > 2.5 ? 1.0 : 0.0);
float vis = 1.0 - smoothstep(dl - 0.04, dl + 0.04, dA);
a += m * vis * (fi > 1.5 ? 0.7 : 1.0);
}
return col + lc * a * uMote.y * band * lit * more;
}
float wingD(vec2 q, vec2 a, vec2 b, float ra, float rb) {
vec2 pa = q - a, ba = b - a;
float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
return length(pa - ba * h) - mix(ra, rb, h);
}
vec3 birds(vec3 col, vec2 iA, float t, vec2 sd) {
float dir = sd.x < 0.5 ? 1.0 : -1.0, u = -0.12 + 1.24 * t / 16.0;
vec2 C = vec2(dir > 0.0 ? u : 1.0 - u, 0.405 + 0.05 * sd.y + 0.007 * sin(t * 0.6)), px = vec2(uImgAspect, 1.0) * 832.0;
float a = 0.0;
for (int i = 0; i < 5; i++) {
float fi = float(i), h1 = h12(vec2(fi, 3.1 + sd.x)), h2 = h12(vec2(fi, 7.9 + sd.y)), h3 = h12(vec2(fi, 1.7 + sd.x));
float S = 2.1 * mix(0.8, 1.2, h3);
vec2 slot = i == 0 ? vec2(0.0) : i == 1 ? vec2(-4.8, 1.7) : i == 2 ? vec2(4.4, 2.6) : i == 3 ? vec2(-9.4, 3.6) : vec2(9.0, 0.9);
vec2 o = slot * 2.1 + (vec2(h1, h2) - 0.5) * 1.2 + vec2(sin(t * 0.8 + fi * 2.3), cos(t * 0.65 + fi * 1.7)) * vec2(0.8, 0.6);
vec2 q = (iA - C) * px - o; q.x *= dir;
float ph = t * 6.2832 * (3.0 + 0.8 * h1) + 6.2832 * h2;
float glide = smoothstep(-0.2, 0.4, sin(t * 0.9 + 6.2832 * h3));
float fl = sin(ph) * glide, wy = -S * (0.30 + 0.45 * fl), ty = -S * (0.05 + 0.75 * fl);
float dB = (length((q - vec2(0.05 * S, 0.02 * S)) / vec2(0.24 * S, 0.14 * S)) - 1.0) * 0.14 * S;
float dW = min(min(wingD(q, vec2(-0.06 * S, 0.0), vec2(-0.48 * S, wy), 0.15 * S, 0.085 * S), wingD(q, vec2(-0.48 * S, wy), vec2(-S, ty), 0.085 * S, 0.012 * S)),
min(wingD(q, vec2(0.06 * S, 0.0), vec2(0.46 * S, wy), 0.15 * S, 0.085 * S), wingD(q, vec2(0.46 * S, wy), vec2(0.95 * S, ty), 0.085 * S, 0.012 * S)));
a = max(a, 1.0 - smoothstep(-0.18, 0.22, min(dB, dW)));
}
vec3 dark = mix(vec3(0.16, 0.17, 0.19), vec3(0.07, 0.06, 0.07), uWarm);
return mix(col, mix(dark, col, 0.40), a * 0.92);
}
vec3 iceDrop(vec3 col, vec2 fc, vec2 iA, float t, vec2 sd) {
vec2 P = sd.x < 0.5 ? vec2(0.36, 0.6075) : vec2(0.60, 0.6255);
vec2 q = (iA - P) * vec2(uImgAspect, 1.0) * 832.0;
vec3 m = texture(uAM, iA).rgb;
float wat = smoothstep(0.4, 0.7, m.g) * (1.0 - smoothstep(0.2, 0.5, m.b));
float rr = length(vec2(q.x, q.y / 0.24)), w = 0.0;
for (int j = 0; j < 3; j++) {
float tj = t - 0.45 * float(j);
if (tj > 0.0) { float x = (rr - 3.0 - 15.0 * tj) / (1.5 + 0.4 * tj); w += sin(x * 2.2) * exp(-x * x * 0.30) * exp(-tj * 0.42) * (1.0 - 0.25 * float(j)) * smoothstep(0.0, 0.3, tj); }
}
w *= wat * (1.0 - smoothstep(6.0, 8.0, t));
vec3 c2 = texture(uScene, (fc + vec2(0.0, w * 11.0 * uRes.y / 832.0)) / uRes).rgb;
col = mix(col, c2, min(abs(w) * 2.5, 1.0)) * (1.0 + 0.12 * w);
float hgt = 7.0 * sin(clamp(t / 1.1, 0.0, 1.0) * 3.1416);
vec2 sq = q + vec2(0.0, hgt * 0.5);
float plume = exp(-pow(sq.x / (1.4 + 1.5 * t), 2.0) - pow(sq.y / max(hgt * 0.55, 0.5), 2.0)) * (0.6 + 0.4 * vn(q * 0.9 + t * 3.0));
return mix(col, vec3(0.95, 0.97, 1.0) * (0.55 + 0.45 * uLight), clamp(plume * smoothstep(0.0, 0.08, t) * (1.0 - smoothstep(0.35, 1.1, t)) * 0.85, 0.0, 1.0));
}
vec3 ferry(vec3 col, vec2 iA, float t, vec2 sd) {
float dir = sd.x < 0.5 ? 1.0 : -1.0, u = -0.08 + 1.16 * t / 50.0;
vec2 q = (iA - vec2(dir > 0.0 ? u : 1.0 - u, 0.700 + 0.010 * sd.y)) * vec2(uImgAspect, 1.0) * (832.0 / 1.35); q.x *= dir;
if (abs(q.x) > 14.0 || q.y < -9.0 || q.y > 70.0) return col;
float on = smoothstep(0.0, 1.0, t) * (1.0 - smoothstep(49.0, 50.0, t));
float hull = (1.0 - smoothstep(9.5, 10.5, abs(q.x + 0.5 * max(q.y - 0.4, 0.0)))) * smoothstep(-0.6, 0.0, q.y) * (1.0 - smoothstep(1.6, 2.2, q.y));
col = mix(col, col * 0.45, hull * on);
float wx = fract(q.x / 1.6) - 0.5, win = exp(-wx * wx * 9.0) * (1.0 - smoothstep(7.5, 8.5, abs(q.x)));
vec3 L = vec3(1.0, 0.76, 0.46) * win * exp(-pow((q.y + 0.2) / 0.45, 2.0)) * 0.9
+ vec3(1.0, 0.80, 0.52) * win * (1.0 - smoothstep(4.0, 5.0, abs(q.x - 1.0))) * exp(-pow((q.y + 1.7) / 0.40, 2.0)) * 0.75
+ vec3(1.0, 0.96, 0.90) * exp(-dot(q - vec2(5.5, -6.0), q - vec2(5.5, -6.0)) / 0.25) * 1.2
+ vec3(0.35, 1.0, 0.55) * exp(-dot(q - vec2(9.0, -0.8), q - vec2(9.0, -0.8)) / 0.20) * 0.8;
float rf = (1.0 - smoothstep(7.0, 9.5, abs(q.x))) * (0.55 + 0.45 * exp(-wx * wx * 3.0)) * smoothstep(1.8, 3.4, q.y) * exp(-max(q.y - 2.5, 0.0) / 14.0);
float brk = smoothstep(0.38, 0.78, vn(vec2(q.x * 0.95 + 3.0, q.y * 0.22 - uTime * 0.8)) * 0.7 + vn(vec2(q.x * 2.1, q.y * 0.6 - uTime * 1.5)) * 0.3);
return col + (L + vec3(1.0, 0.72, 0.42) * rf * brk * 0.45) * on;
}
float meteorAt(vec2 q, float t, vec2 sd) {
float s = sd.x < 0.5 ? 1.0 : -1.0, an = radians(25.0 + 20.0 * fract(sd.y * 7.3));
vec2 dir = vec2(s * cos(an), sin(an));
float len = 40.0 + 30.0 * fract(sd.x * 3.7), pr = clamp(t / 0.85, 0.0, 1.0);
float tail = min(len * pr, 16.0 + 10.0 * pr), x = len * pr - dot(q, dir), ac = dot(q, vec2(-dir.y, dir.x));
float st = step(0.0, x) * (1.0 - smoothstep(tail * 0.6, tail + 0.01, x)) * (1.0 - 0.7 * x / max(tail, 1.0)) * exp(-ac * ac / 0.18);
vec2 H = q - dir * len * pr;
return (st + 0.8 * exp(-dot(H, H) / 0.35)) * sin(3.1416 * pr) * (1.0 - smoothstep(0.85, 1.0, t));
}
vec3 meteor(vec3 col, vec2 iA, float t, vec2 sd) {
vec2 A = vec2(0.18 + 0.64 * sd.x, 0.318 + 0.045 * sd.y), px = vec2(uImgAspect, 1.0) * 832.0;
vec3 m = texture(uAM, iA).rgb;
float sky = meteorAt((iA - A) * px, t, sd) * smoothstep(0.3, 0.7, m.r);
float lake = meteorAt((vec2(iA.x, 2.0 * uHz - iA.y) - A) * px, t, sd) * smoothstep(0.3, 0.7, m.g) * 0.3 * (0.5 + vn(iA * vec2(60.0, 400.0)));
return col + vec3(0.85, 1.0, 0.92) * (sky * 0.9 + lake);
}
vec3 orbit(vec2 fc, float zoom, float roll, float rise) {
vec2 uv = coverUV(fc, uOAspect, uOHz, zoom);
uv.y -= rise * 0.42;
vec2 c = vec2(0.5, uOHz + 0.25);
vec2 q = uv - c; q.x *= uOAspect;
q = mat2(cos(roll), -sin(roll), sin(roll), cos(roll)) * q; q.x /= uOAspect; uv = q + c;
uv.y = abs(uv.y);
vec3 col = texture(uO, uv).rgb;
float earth = smoothstep(uOHz - 0.03, uOHz + 0.02, uv.y);
vec3 stars = texture(uO, vec2(uv.x, abs(2.0 * (uOHz - 0.12) - uv.y))).rgb;
col = mix(col, stars, earth * smoothstep(0.0, 0.6, rise));
float l = dot(col, vec3(0.3, 0.5, 0.2));
vec3 bl = (texture(uO, uv + vec2(0.0025, 0)).rgb + texture(uO, uv - vec2(0.0025, 0)).rgb + texture(uO, uv + vec2(0, 0.0012)).rgb + texture(uO, uv - vec2(0, 0.0012)).rgb) * 0.25;
float pt = max(l - dot(bl, vec3(0.3, 0.5, 0.2)), 0.0);
float above = 1.0 - smoothstep(uOHz - 0.06, uOHz - 0.02, uv.y);
float id = h12(floor(uv * vec2(700.0, 1500.0)));
col += col * pt * 5.0 * sin(uTime * (0.8 + 2.5 * id) + 40.0 * id) * above;
float g = max(col.g - max(col.r, col.b), 0.0);
col += vec3(0.15, 0.9, 0.45) * g * (fbm(vec2(uv.x * 5.0 + uTime * 0.02, uTime * 0.03)) - 0.42) * 1.4;
float warm = max(col.r - col.b, 0.0) * (1.0 - above);
col += col * warm * (0.5 + 0.5 * sin(uTime * 1.7 + 60.0 * h12(floor(uv * 400.0))) - 0.5) * 0.6;
if (uStorm > 0.01) {
float cell = floor(uTime * 0.9);
vec2 at = vec2(0.25 + 0.5 * h12(vec2(cell, 1.0)), uOHz + 0.12 + 0.25 * h12(vec2(cell, 2.0)));
float on = step(0.55, h12(vec2(cell, 3.0))) * pow(max(sin(fract(uTime * 0.9) * 40.0), 0.0), 3.0);
col += vec3(0.75, 0.82, 1.0) * exp(-length((uv - at) * vec2(uOAspect, 1.0)) * 28.0) * on * 1.6 * uStorm * (1.0 - above);
}
return col;
}
float spK(float x) { return x > 0.05 ? x : (x < -0.05 ? 0.0 : (x + 0.05) * (x + 0.05) * 5.0); }
#ifdef POST
uniform vec4 uGl[4];
uniform vec4 uGr;
uniform vec4 uGa;
uniform vec4 uGw;
uniform vec4 uGx;
uniform vec3 uTch;
uniform float uFrostA;
float sdR(vec2 p, vec4 g, float r) { vec2 q = abs(p - g.xy) - g.zw + r; return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - r; }
float sminG(float a, float b, float k) { float h = max(k - abs(a - b), 0.0) / k; return min(a, b) - h * h * k * 0.25; }
uniform vec4 uHb[20];
uniform vec4 uHm[20];
uniform vec4 uHt[20];
uniform float uHa; uniform vec4 uHn;
uniform vec4 uHe;
uniform vec4 uHz2;
uniform float uTop; uniform float uDim;
uniform float uHz3;
const float uWood = 0.0;
uniform vec3 uGlassSky;
int gI = -1; float gP = 0.0, gOn = 0.0, gPd = 1e4;
float under(float y) { return 1.0 - smoothstep(uHe.x, uHe.x + 26.0 * uGx.y, y); }
uniform vec4 uPl, uPm;
float gBk = 0.0;
float boxes(vec2 s) {
float d = 1e4, b = 1e4, b0 = 1e4, had = 0.0; gI = -1; int bi = -1; gBk = 0.0; bool bl = uPm.y > 0.5; float k = max(26.0 * (1.0 - uPm.z) * uGx.y, 0.01);
for (int i = 0; i < NL(20); i++) { if (float(i) >= uHn.x) break; if (float(i) == uHn.y || uHm[i].y < 0.002) continue;
float e = sdR(s, uHb[i], uHm[i].x) + (1.0 - uHm[i].y) * 7.0 * uGx.y;
if (bl && uHt[i].w >= 0.5) { if (e < b0) { b0 = e; bi = i; } b = sminG(b, e, k); } else if (e < -0.5) { if (uHm[i].y > had + 0.004) { d = e; gI = i; had = uHm[i].y; if (had > 0.99) break; } } else if (had == 0.0 && e < d) { d = e; gI = i; } }
if (bl) { float h = 1.0 - uPm.z, q = max(sdR(s, uPl, uPm.x), b - 120.0 * h * h * h * uGx.y); if (q < d) { d = q; gI = bi; gBk = 1.0; } }
return d;
}
float barD(vec2 s) { float px = uGx.y; return sminG(sdR(s, uGl[0], uGr.x) + (1.0 - uGa.x) * 9.0 * px, sdR(s, uGl[1], uGr.y) + (1.0 - uGa.y) * 9.0 * px, 13.0 * px); }
vec4 passing(vec2 s) {
vec4 a = vec4(0.0); for (int i = 0; i < NL(20); i++) { if (float(i) >= uHn.x) break; if (uHt[i].w < 0.5) continue; float c = smoothstep(15.0 * uGx.y, -15.0 * uGx.y, sdR(s, uHb[i], uHm[i].x)) * uHm[i].y * uHm[i].w; a += vec4(uHt[i].rgb * c, c); }
return a * (1.0 - 0.8 * smoothstep(uHe.x + 6.0 * uGx.y, uHe.x + 62.0 * uGx.y, s.y));
}
vec2 outR(vec2 p, vec4 g, float r) { vec2 v = p - g.xy, q = abs(v) - g.zw + r, e = vec2(v.x < 0.0 ? -1.0 : 1.0, v.y < 0.0 ? -1.0 : 1.0); return min(q.x, q.y) > 0.0 ? normalize(q) * e : q.x > q.y ? vec2(e.x, 0.0) : vec2(0.0, e.y); }
#ifdef FROST
vec4 blend(sampler2D s, vec2 uv, float l) { ivec2 z = textureSize(s, 0) - 1; vec2 p = uv * vec2(z + 1) - 0.5, f = fract(p); ivec2 i = ivec2(floor(p)), a = clamp(i, ivec2(0), z), b = clamp(i + 1, ivec2(0), z); return mix(mix(texelFetch(s, a, 0), texelFetch(s, ivec2(b.x, a.y), 0), f.x), mix(texelFetch(s, ivec2(a.x, b.y), 0), texelFetch(s, b, 0), f.x), f.y); }
#else
#define blend textureLod
#endif
vec3 blurS(vec2 fc, float R) {
float l = max(log2(R * 0.62) + uSkL, 0.0); vec3 s = blend(uScene, fc / uRes, l).rgb * 1.4; float w = 1.4;
for (int i = 0; i < NL(12); i++) { float fi = float(i) + 0.5, r = R * sqrt(fi / 10.0), t = fi * 2.39996; float k = exp(-1.2 * fi / 10.0);
s += blend(uScene, clamp((fc + r * vec2(cos(t), sin(t))) / uRes, vec2(0.002), vec2(0.998)), l).rgb * k; w += k; }
return uMelt > 0.001 ? mix(s / w, blend(uPrev, fc / uRes, l + 1.0).rgb, uMelt) : uMelt < -0.001 ? mix(s / w, blend(uPrev, fc / uRes, l).rgb, -uMelt) : s / w;
}
float gD = 1e3; vec2 gN = vec2(0.0); float gIn = 0.0;
uniform sampler2D uPos;
uniform float uPosOn, uSkyful, uGaps, uDet;
uniform vec2 uPs;
vec4 dot_(ivec2 p) { vec4 c = texelFetch(uScene, p, 0); return uMelt < -0.001 ? mix(c, texelFetch(uPrev, p, 0), -uMelt) : c; }
vec4 crisp(vec2 uv, float sh) {
if (uSk > 0.97) return dot_(ivec2(gl_FragCoord.xy));
vec2 sp = uv * uPs, c = floor(sp - 0.5) + 0.5, f = sp - c, f2 = f * f, f3 = f2 * f;
vec2 w0 = -0.5 * f3 + f2 - 0.5 * f, w1 = 1.5 * f3 - 2.5 * f2 + 1.0, w3 = 0.5 * f3 - 0.5 * f2, w2 = 1.0 - w0 - w1 - w3, w12 = w1 + w2;
vec2 g = w2 / w12; ivec2 z = textureSize(uScene, 0) - 1, i = ivec2(floor(c)), p0 = clamp(i - 1, ivec2(0), z), p1 = clamp(i, ivec2(0), z), p2 = clamp(i + 1, ivec2(0), z), p3 = clamp(i + 2, ivec2(0), z);
#define DOT(X, Y) dot_(ivec2(X.x, Y.y))
vec4 m = mix(mix(DOT(p1, p1), DOT(p2, p1), g.x), mix(DOT(p1, p2), DOT(p2, p2), g.x), g.y), a = mix(DOT(p1, p0), DOT(p2, p0), g.x), b = mix(DOT(p0, p1), DOT(p0, p2), g.y), d = mix(DOT(p3, p1), DOT(p3, p2), g.y), e = mix(DOT(p1, p3), DOT(p2, p3), g.x);
float ka = w12.x * w0.y, kb = w0.x * w12.y, kd = w3.x * w12.y, ke = w12.x * w3.y, km = w12.x * w12.y;
vec4 r = (m * km + a * ka + b * kb + d * kd + e * ke) / (km + ka + kb + kd + ke), lo = min(m, min(min(a, b), min(d, e))), hi = max(m, max(max(a, b), max(d, e)));
vec3 q = r.rgb + (r.rgb - 0.25 * (a + b + d + e).rgb) * sh;
return vec4(clamp(q, lo.rgb - 0.012, hi.rgb + 0.012), clamp(r.a, lo.a, hi.a));
}
vec3 landPic(vec2 q, float l, float wd) {
vec3 a = wd > 0.02 ? textureLod(uA1, q, l).rgb * wd : vec3(0.0);
if (wd < 0.98) a += (uDusk > 0.5 ? textureLod(uA2, q, l).rgb : textureLod(uA0, q, l).rgb) * (1.0 - wd);
if (uNPOn * uNL > 0.02) a = mix(a, textureLod(uNP, q, l).rgb, uNL);
return a;
}
uniform mediump sampler2DArray uBk;
uniform vec4 uRa[22], uRb[22];
uniform int uFlN;
uniform vec4 uTw;
uniform vec3 uCl, uCs, uCh, uCg;
vec3 lit(vec3 c, vec3 g, float k) { return c + g * max(1.0 - k * c, 0.0); }
vec3 deck(vec3 col, vec2 s, float blur) {
vec3 acc = vec3(0.0); float T = 1.0, asp = uRes.x / uRes.y, x = s.x - 0.5 * asp, gl = uSn.y * exp(-abs(s.x - uSn.x * asp) * 3.4);
vec3 hz = lit(uCh, uCg * gl * 0.6, 0.8);
for (int i = 0; i < min(uFlN, 22); i++) {
vec4 A = uRa[i]; float v = 1.0 + (s.y - A.x) / A.y;
if (v <= 0.0) continue;
if (v >= 2.0) break;
vec4 B = uRb[i]; vec2 t = textureLod(uBk, vec3(fract(x * B.x + A.w), clamp(v, 0.004, 0.996), A.z), max(B.y + blur, 0.0)).rg;
float a = t.g * smoothstep(0.0, 0.03, v) * (1.0 - smoothstep(1.25, 2.0, v)) * B.z, lt = t.r * (0.86 + 0.14 * smoothstep(1.0, 0.2, v));
acc += T * a * mix(lit(mix(uCs, uCl, lt), uCg * gl * lt * 0.6, 0.93), hz, B.w); T *= 1.0 - a;
if (T < 0.01) break;
}
if (T > 0.01 && uTw.x > 0.003) {
float v = 1.0 + (s.y - uTw.y) / 0.26;
if (v > 0.0 && v < 2.0) {
vec2 t = textureLod(uBk, vec3(0.7959 - (x * uTw.z + 0.5 * asp) / 1.38667, clamp(v, 0.004, 0.996), 3.0), max(uTw.w + blur, 0.0)).rg;
float a = t.g * smoothstep(0.0, 0.03, v) * (1.0 - smoothstep(1.4, 2.0, v)) * uTw.x;
acc += T * a * mix(lit(mix(uCs, uCl, t.r), uCg * gl * t.r * 0.8, 0.93), hz, 0.38 + 0.50 * smoothstep(0.35, 0.95, v)); T *= 1.0 - a;
}
}
return col * T + acc;
}
vec3 numOn(vec3 c, vec2 s, vec2 p, vec3 m, float n, float thru, vec2 su) {
float a = n * mix(m.r, smoothstep(0.40, 1.0, m.r), uNL) * thru * uSkyful;
if (a > 0.001) {
vec3 sk = m.r < 0.98 ? textureLod(uScene, su + vec2(0.0, 6.0 / uRes.y), 0.0).rgb : c;
float sd = length((p - sunPt()) * vec2(uImgAspect, 1.0)), vis = (1.0 - cover()) * (1.0 - uFog) * smoothstep(-0.03, 0.01, uSunEl);
vec3 ink = mix(uNumInk, sk, uNumK.y * (1.0 - uNumF.x) * smoothstep(0.085, 0.0, uHz - p.y));
ink = mix(ink, max(sk, ink), clamp(exp(-sd / 0.055) * vis * uNumK.z, 0.0, 0.8));
c = max(c + (ink - sk) * a, 0.0);
}
if (uNumF.x > 0.002 && s.y < uNumF.y) c = mix(c, uNumInk, numFa(n, s, p, m));
if (uFree.w > 0.0) { float i = smoothstep(uInkE.x + uInkE.y, uInkE.x - uInkE.y, s.y); c = mix(c, mix(uNumInk, uFree.rgb, i), n * max(i, uFree.w)); }
return c;
}
vec3 pastOn(vec3 c, vec2 s) {
if (s.y < uPst[4].z - 1.4 * uPst[4].w) return c;
for (int j = 0; j < NL(5); j++) { int i = 4 - j;
vec4 A = uPst[i], B = uPsk[i]; float h = A.w, x = s.x - A.y, up = A.z - s.y;
if (B.y < 0.003 || B.x < 0.002 || up <= 0.0 || up > 1.30 * h || x > B.z + 0.30 * h || x < -0.30 * h) continue;
float sink = (1.0 - B.x) * 1.06 * h, l0 = log2(max(uPsb.z / h, 0.25));
vec3 ink = mix(uNumInk, textureLod(uScene, vec2(s.x / uRes.x, 1.0 - uHz + 0.035), 5.0 + uSkL).rgb, B.w);
ink = mix(ink, vec3(0.30, 0.50, 0.86), uPsi);
float a = pstT(A, x, up + sink, l0);
if (a > 0.002) {
float e = uPsq.z * (0.6 + 0.8 * vn(vec2(s.x / h * 26.0, 3.0 + float(i))) );
a *= mix(1.0, smoothstep(0.0, 1.0, up / h / max(e, 1e-3)), step(1e-3, uPsq.z));
c = mix(c, ink * mix(0.88, 1.0, smoothstep(0.0, 0.45, up / h)), a * B.y);
}
}
return c;
}
#endif
#ifdef POST
uniform vec4 uVo[24];
#ifdef VOICE
uniform vec4 uVk;
#else
const vec4 uVk = vec4(0.0);
#endif
const vec4 uGf = vec4(1.0);
uniform vec4 uVr;
vec2 gVd = vec2(0.0); float gVs = 0.0, gVl = 0.0, gVa = 0.0;
vec2 saidAt(float age) { float f = max(age * 20.0 - uVk.y, 0.0); if (f > 45.9) return vec2(0.0); int i = int(f), j = i + 1; vec4 a = uVo[i >> 1], b = uVo[j >> 1]; return mix((i & 1) == 0 ? a.xy : a.zw, (j & 1) == 0 ? b.xy : b.zw, smoothstep(0.0, 1.0, fract(f))); }
void voices(vec2 su, vec2 p, vec3 m, float dA) {
float ky = coverUV(vec2(0.0), uImgAspect, uHz, gZoom * uPZ.x).y - coverUV(vec2(0.0, uRes.y), uImgAspect, uHz, gZoom * uPZ.x).y, w = (p.y - uHz) / ky, x = su.x - 0.5;
float wet = m.g * smoothstep(-0.0005, 0.0015, w), dry = (1.0 - wet) * (1.0 - m.r), T = uTime;
float zw = 1.0 / (max(w, 0.0) + 0.10), zl = uGrain + uForest + uSpill > 0.0 ? zw : mix(9.0, 1.4, smoothstep(0.05, 0.95, dA)), z = mix(zl, zw, wet), gx = x * z * 0.9;
vec2 g1 = vec2(gx, z - 1.25), g2 = vec2(gx - uVk.z * 7.4, z - 8.2), g3 = vec2(gx - uVr.x * 0.9 * uVr.y, z - uVr.y);
float q = (vn(p * vec2(9.0, 16.0)) - 0.5) * (uSand > 0.0 ? 0.16 : uSpill > 0.0 ? 0.5 : 1.4) * (1.0 - wet), D1 = length(g1) + q, D2 = length(g2) + q, D3 = length(g3);
float A = saidAt(D1 / 8.0).x * exp(-max(D1, 0.0) * 0.10), B = saidAt(D2 / 8.0).y * exp(-max(D2, 0.0) * 0.05), x3 = (D3 - uVr.z * 6.5) / (0.35 + uVr.z * 0.5), E = uVr.w * exp(-x3 * x3);
if (wet > 0.002) {
float ph = 28.56, see = smoothstep(0.0016, 0.0075, 0.22 / (zw * zw)), s1 = cos(D1 * ph - T * 19.0) * A, s2 = cos(D2 * ph - T * 19.0) * B, s3 = cos(D3 * ph * 0.8 - T * 15.0) * E;
vec2 dir = normalize(g1) * s1 - normalize(g2) * vec2(-1.0, 1.0) * s2 + s3 * vec2(0.4, 1.0); float s = (s1 + s2 + s3) * see;
gVs = s * wet * (1.0 + 0.9 * uSwell); gVd += vec2(dir.x * 0.007 * see, s * 0.014) * wet;
}
float a = A + B + E; gVa = a;
if (dry > 0.002) {
float soft = smoothstep(0.15, 0.85, vn(vec2(gx * 1.7 + z * 0.9 + T * 0.25, z * 1.9 - gx * 0.8 - T * 0.5)) * 0.65 + vn(vec2(gx * 4.1 - z * 2.3, z * 4.7 + gx * 1.9 + T * 0.4)) * 0.35), lt = a * (0.08 + 0.36 * soft);
if (uGrain > 0.0) {
lt = a * (0.12 + 0.58 * soft) * smoothstep(0.0, 0.05, w); gVd += a * vec2(0.0036 * (soft - 0.25), -0.0022 * soft) * smoothstep(0.02, 0.5, w);
}
if (uForest > 0.0) lt = a * mix(0.16, 0.08 + 0.62 * soft * soft, smoothstep(-0.02, 0.06, w));
if (uSand > 0.0) {
float rp = cos(D1 * 21.0 - T * 11.0) * A + cos(D2 * 21.0 - T * 11.0) * B + cos(D3 * 16.0 - T * 11.0) * E; lt = a * 0.05 * soft + rp * 0.11 * (0.45 + 0.55 * soft); gVd.y += rp * 0.0012;
}
if (uSpill > 0.0) {
float rp = sin(D1 * 5.2 - T * 5.0) * A + sin(D2 * 5.2 - T * 5.0) * B + sin(D3 * 5.0 - T * 5.0) * E, fl = smoothstep(0.0, 0.10, w); gVd.y += rp * 0.0060 * fl; lt = (rp - a * 0.8) * 0.22 * fl;
}
gVl += lt * dry;
}
}
#endif
vec3 filmGrade(vec3 c, vec2 p) {
if (uGrade.x + uGrade.y + uGrade.z < 0.001) return c;
#ifdef POST
vec3 m = gM;
#else
vec3 m = texture(uAM, p).rgb;
#endif
#ifdef POST
float skyM = max(smoothstep(0.5, 0.9, m.r), gNum);
#else
float skyM = smoothstep(0.5, 0.9, m.r);
#endif
vec3 x = clamp(c, 0.0, 1.0);
float dimW = max(max(uRain, uStorm), max(uFog, smoothstep(0.5, 0.95, uCloud)));
float pv = mix(0.45, uPiv, uMixT * (1.0 - dimW));
float L = lum(x), Lc = L + (L < pv ? min(uGrade.x, 0.9) : uGrade.x) * L * (1.0 - L) * (L - pv) * 2.0 * smoothstep(0.0, 0.25, L);
float sat0 = (max(x.r, max(x.g, x.b)) - min(x.r, min(x.g, x.b))) / max(max(x.r, max(x.g, x.b)), 1e-3);
float wW = smoothstep(0.60, 0.80, L) * (1.0 - smoothstep(0.08, 0.22, sat0));
Lc = mix(Lc, L + 0.30 * uGrade.x * L * (1.0 - L), wW);
Lc = mix(Lc, L, skyM);
x *= Lc / max(L, 1e-3);
float mx = max(x.r, max(x.g, x.b)), mn = min(x.r, min(x.g, x.b));
float sat = (mx - mn) / max(mx, 1e-3);
float warm = smoothstep(0.02, 0.14, x.r - x.b) * (1.0 - skyM);
float v = uGrade.y * (1.0 - sat) * (1.0 - 0.6 * warm) + uGrade.z * (skyM + 0.6 * m.g) * (1.0 - sat);
v *= 1.0 - 0.5 * wW;
float Lx = lum(x), mxx = max(x.r, max(x.g, x.b));
float e = 1.0 + v;
if (mxx > Lx + 1e-3) e = min(e, max(1.0, (0.97 - Lx) / (mxx - Lx)));
x = max(mix(vec3(Lx), x, e), 0.0);
mxx = max(x.r, max(x.g, x.b));
if (mxx > 0.97 && Lx < 0.97) x = vec3(Lx) + (x - vec3(Lx)) * (0.97 - Lx) / (mxx - Lx);
float ice = m.b * uIce * (1.0 - skyM) * smoothstep(0.35, 0.75, lum(x));
return mix(x, x * vec3(0.84, 1.0, 1.07), ice * 0.55 * (1.0 - smoothstep(0.85, 0.98, lum(x))));
}
#ifdef FROST
uniform vec2 uAt;
#endif
#ifdef FROST
#define GRIT (0.5 / 255.0)
#else
#define GRIT (3.0 / 255.0)
#endif
void main() {
vec2 fc = gl_FragCoord.xy;
#ifdef FROST
fc -= uAt;
#endif
float T = uTime;
float breathe = 1.0 + 0.025 * (0.5 + 0.5 * sin(T * 0.035));
gZoom = breathe * uCam.x; gPush = uCam.y;
#ifndef POST
gNS02 = vN2; gNS03 = vN3; gNS05 = vN5; gNS06 = vN6; gNS10 = vN10;
#ifdef F_TRAIN
if (uTrain > 0.0) { vec2 pier = vec2(0.467, 0.637); gTrainLit = texture(uMirT, screenOf(pier, texture(uAD, pier).r)).rgb; }
#endif
float dA; vec2 iA;
vec3 col = scene(fc, gZoom, gPush, dA, iA);
col += (h12(fc + fract(T) * 53.0) - 0.5) * (1.0 / 255.0) * uDith8;
o = vec4(col, 1.0 - gOcc); oP = iA - (coverUV(fc, uImgAspect, uHz, gZoom * uPZ.x) - uPZ.yz);
#else
gNS03 = vN3; gNS10 = vN10;
vec2 suS = fc / uRes, sN = vec2(fc.x, uRes.y - fc.y);
#ifndef F_ROOM
vec2 iA = coverUV(fc, uImgAspect, uHz, gZoom * uPZ.x) - uPZ.yz;
if (uPosOn > 0.5) iA += textureLod(uPos, suS, 0.0).rg; else iA = lookP(iA, gPush);
float lF = max(log2(float(textureSize(uA1, 0).x) * uSk / max(uPs.x * gZoom * uPZ.x / min(uRes.x / uRes.y / uImgAspect, 1.0), 1.0)), -1.0);
gM = textureLod(uAM, iA, max(lF, 0.0)).rgb; vec3 mN = gM;
if (uGaps > 0.5) { mN.r = mN.b; mN.b = 0.0; gM = mN; }
if (uVe.x > 0.003 && uSkyful > 0.5) { float l = lostIn(vec2(suS.x, 1.0 - suS.y), iA, textureLod(uAD, iA, 0.5).r); gM = mix(gM, vec3(1.0, 0.0, 0.0), l); mN = mix(mN, vec3(1.0, 0.0, 0.0), l); }
if (uSkyful < 0.5) mN.r *= 1.0 - uFlP.z;
float dA = uFog > 0.002 || uMote.x > 0.5 || uPulseT > 0.0 || uVk.x > 0.002 ? textureLod(uAD, iA, 0.5).r : 0.5;
#endif
vec2 sG = vec2(fc.x, uRes.y - fc.y); float gAl = 0.0, gCv = 0.0;
bool nearG = sG.y > uHn.z - 34.0 * uGx.y || sG.y < uHn.w + 34.0 * uGx.y, bar = false;
#ifdef FROST
nearG = false; gD = -1e4; gP = gAl = gCv = 1.0;
#endif
if (nearG) {
float dB = sG.y > uGl[0].y - uGl[0].w - 34.0 * uGx.y ? barD(sG) : 1e4, dW = boxes(sG); int k = gI; bar = dB < max(dW, 0.5); gD = bar ? dB : dW; gP = bar ? 0.0 : 1.0;
gAl = bar ? max(uGa.x, uGa.y) : k < 0 ? 0.0 : uHm[max(k, 0)].y * mix(1.0, under(sG.y), max(uHt[max(k, 0)].w, 0.0)); gAl = smoothstep(0.0, 1.0, gAl); gCv = clamp(0.5 - gD, 0.0, 1.0) * gAl;
if (bar && dB > -1.0 && k >= 0) gCv = max(gCv, clamp(0.5 - dW, 0.0, 1.0) * uHm[max(k, 0)].y * mix(1.0, under(sG.y), max(uHt[max(k, 0)].w, 0.0)));
if (uHn.y > -0.5) { int o = clamp(int(uHn.y), 0, 19); float e = sdR(sG, uHb[o], uHm[o].x); if (e < 0.5) { gOn = gP = 1.0; bar = false; gI = o; gD = e; gAl = gCv > 0.5 ? max(gAl, uHa) : uHa; gCv = max(gCv, clamp(0.5 - e, 0.0, 1.0) * uHa); } }
}
bool covered = gD < -1.5 && gAl > 0.9999;
#ifdef F_ROOM
vec3 col = covered ? vec3(0.0) : texelFetch(uScene, ivec2(fc), 0).rgb;
if (uVk.x > 0.002 && !covered) {
vec2 q = vec2((sN.x / uRes.x - 0.5) * uGf.x, sN.y / uRes.x * uGf.x - uGf.y) / uGf.z; float on = smoothstep(uGf.w - 4.0, uGf.w + 26.0, sN.y / uRes.x * uGf.x), z = 1047.2 / max(q.y, 90.0), x = q.x * z / 616.0;
float n = vn(vec2(x * 1.3 + uTime * 0.22, z * 0.9 - uTime * 0.3)) * 0.6 + vn(vec2(x * 3.1 - z, z * 2.2 + uTime * 0.35)) * 0.4, A = saidAt(max(z - 1.7 + (n - 0.5) * 0.9, 0.0) / 7.0).x, B = saidAt(max(8.8 - z + (n - 0.5) * 0.9, 0.0) / 7.0).y, a = (A + B) * uVk.x, lum = dot(col, vec3(0.3, 0.6, 0.1));
col *= 1.0 + on * a * (0.05 + 0.42 * smoothstep(0.25, 0.85, n)) * smoothstep(0.02, 0.45, lum) * vec3(1.0, 0.94, 0.80);
float du = 0.0; for (int i = 0; i < 2; i++) { float k = 1.0 + float(i) * 0.6; vec2 g = q * k / 46.0 + vec2(uTime * (0.10 + 0.05 * float(i)), uTime * 0.16) + float(i) * 7.3, c = floor(g); float h = h12(c + 3.1); vec2 o_ = vec2(h, fract(h * 37.7)) * 0.7 + 0.15 + 0.10 * sin(uTime * (0.8 + h) + h * 40.0); du += smoothstep(0.045, 0.012, length(fract(g) - o_)) * step(0.55, fract(h * 91.3)) * (0.5 + 0.5 * sin(uTime * 1.7 + h * 60.0)); }
col += vec3(1.0, 0.96, 0.86) * du * min(a, 1.0) * 0.55 * smoothstep(-90.0, 40.0, q.y) * (0.25 + 0.75 * lum);
}
#else
float landK = covered ? 0.0 : clamp(1.0 - mN.r - mN.g, 0.0, 1.0) * uDet * (1.0 - max(uMelt, 0.0)) * step(uSk, 0.97) * (1.0 - smoothstep(0.02, 0.30, mN.b) * step(0.001, uSpill + uFalls + uSand)) * (1.0 - smoothstep(0.0, 0.2, uFrostA));
if (uVk.x > 0.002) {
voices(suS, iA, mN, uSand > 0.0 ? textureLod(uAD, iA, 4.5).r : dA);
if (uSteam > 0.0) { vec2 v = (iA - uSpot) * vec2(uImgAspect, 1.0); float up = clamp(-v.y / 0.30, 0.0, 1.0), col_ = exp(-pow(v.x / (0.035 + 0.10 * up), 2.0)) * smoothstep(-0.02, 0.03, -v.y) * (1.0 - smoothstep(0.7, 1.0, up)); vec2 br = saidAt(up * 0.7) * vec2(0.8, 1.0); float a = (br.x + br.y) * col_; gVd.x -= v.x * a * 0.60; gVd.y += a * 0.012; gVl += a * 0.85 * (1.0 - smoothstep(0.25, 0.62, up)) * (1.0 - uNL * 0.4); }
gVd *= uVk.x; gVs *= uVk.x; gVl *= uVk.x; gVa *= uVk.x;
}
vec4 sc = vec4(0.0); if (!covered) sc = crisp(suS + gVd, 0.55 * (1.0 - landK));
if (uMelt > 0.001) sc = mix(sc, textureLod(uPrev, (suS - vec2(0.5, 1.0 - uFlP.w)) / uFlP.y + vec2(0.5, 1.0 - uFlP.w), 0.0), smoothstep(0.0, 1.0, uMelt * 1.5 - 0.5 * vn(vec2(suS.x * 2.6 + 9.0, suS.y * 5.0 + uSn.z))));
vec3 col = sc.rgb;
if (landK > 0.02) {
float wd = 1.0 - (1.0 - uMixT) * (1.0 - max(uTwi, uNL)), lS = max(lF - uSkL, 0.0), lH = max(lF, 0.0);
if (lS - lH > 0.02) col *= mix(vec3(1.0), clamp((landPic(iA, lH, wd) + 0.03) / (landPic(iA, lS, wd) + 0.03), 0.55, 1.8), landK);
}
if (gVs != 0.0 || gVl != 0.0) {
vec3 air = textureLod(uScene, vec2(suS.x, 1.0 - uHz + 0.035), 5.0 + uSkL).rgb; float p0 = max(0.0, gVs), hot = smoothstep(0.30, 0.62, lum(col)) * uNL * uNPOn * (1.0 - mN.r);
col *= 1.0 + gVs * 0.13 + gVl * (1.0 + 0.8 * uNL) * (gVl > 0.0 ? vec3(1.0 - 0.6 * lum(col)) : vec3(1.25, 1.0, 0.55)) + gVa * 1.1 * hot; col += air * (p0 * gVs * 0.26 + max(gVl, 0.0) * 0.10);
}
if (uVe.y > 0.003) {
float n = vn(vec2(suS.x * 2.3 + 3.0, suS.y * 6.0 + uSn.z)), up = uFlP.x - 1.0 + suS.y;
col = mix(col, lit(uCh, uCg * uSn.y * exp(-abs(suS.x - uSn.x) * 1.7) * 0.55, 0.8) * (0.94 + 0.12 * n), uVe.y * smoothstep(0.085, -0.05, up + (n - 0.5) * 0.06));
}
#endif
float sA = uHe.z * smoothstep(0.0, 1.0, clamp((sN.y - uHe.x) / uHe.y, 0.0, 1.0));
if (sA > 0.004 && !covered) col = mix(col, blurS(fc, sA * 22.0 * uGx.y), smoothstep(0.0, 0.25, sA));
#ifndef F_ROOM
if (uAirN > 0.002) {
float u = uHk.z / 262.0, t = clamp(1.0 - length(max(abs(sN - vec2(uHk.x + 0.504 * uHk.z, uHk.y + 0.51 * uHk.w)) - vec2(110.0 * u, 0.47 * uHk.w), 0.0)) / (120.0 * u), 0.0, 1.0);
col *= 1.0 - uAirN * t * t * (3.0 - 2.0 * t) * vec3(1.18, 1.0, 0.72);
}
#ifdef FROST
float nA = 0.0;
#else
float nA = numL(sN, 0.0) * uNumE.y;
#endif
{ float n = nA * (1.0 - smoothstep(0.0, 0.10, uFrostA)); if (n > 0.002) col = numOn(col, sN, iA, mN, n, sc.a, suS); nA *= mix(1.0, gapAt(iA), uForest); gNum = nA * (1.0 - smoothstep(0.0, 0.10, uFrostA)) * max(numFa(1.0, sN, iA, mN), smoothstep(0.3, 0.7, mN.r)); }
if (uNear.x > 0.0) {
float t = iA.y - 0.5; vec4 k = vec4(1.0, t, t * t, t * t * t), e = vec4(dot(uTk2[0], k), dot(uTrk[0], k), dot(uTrk[1], k), dot(uTk2[1], k)); float a = 0.0008, v = sN.y / uRes.y;
float b = max(smoothstep(e.x - a, e.x + a, iA.x) * smoothstep(e.y + a, e.y - a, iA.x), smoothstep(e.z - a, e.z + a, iA.x) * smoothstep(e.w + a, e.w - a, iA.x)) * (1.0 - nA * max(gapAt(iA), uFree.w));
float u = iA.x < 0.6 ? (iA.x - e.x) / (e.y - e.x) : (iA.x - e.z) / (e.w - e.z); b *= mix(0.22, 1.0, smoothstep(uNear.y - 0.10, uNear.y + 0.14, v)) * (1.0 - smoothstep(0.60, 0.92, v));
col *= 1.0 - b * uNear.x * (0.90 + 0.22 * exp(-pow((u - 0.60) / 0.30, 2.0)) - 0.26 * exp(-pow(u / 0.11, 2.0)) - 0.16 * exp(-pow((1.0 - u) / 0.08, 2.0)));
}
if (uPsq.w > 0.002) col = pastOn(col, sN);
if (uFrostA > 0.003) col = mix(col, blurS(fc, uFrostA * 26.0 * uGx.y), smoothstep(0.0, 0.25, uFrostA));
#endif
gIn = gCv; vec2 gOf = vec2(0.0); float gBl = 0.0;
if (gD < 1.0) {
if (gD > -30.0 * uGx.y) { if (bar) { float e = 1.0; gN = vec2(barD(sG + vec2(e, 0.0)) - barD(sG - vec2(e, 0.0)), barD(sG + vec2(0.0, e)) - barD(sG - vec2(0.0, e))); gN /= max(length(gN), 1e-3); } else { if (gBk > 0.5) { int kI = gI; vec2 e = vec2(1.0, 0.0); gN = vec2(boxes(sG + e.xy) - boxes(sG - e.xy), boxes(sG + e.yx) - boxes(sG - e.yx)); gN /= max(length(gN), 1e-3); gI = kI; gBk = 1.0; } else gN = outR(sG, uHb[max(gI, 0)], uHm[max(gI, 0)].x); } }
float t = clamp(1.0 + gD / (15.0 * uGx.y), 0.0, 1.0);
vec2 off = gN * t * t * t * 30.0 * uGx.y;
vec3 g = blurS(fc + vec2(off.x, -off.y), mix((gOn > 0.5 ? uHz2.w : uHz2.x) * mix(1.0, 0.7, uGx.x), 4.0, t * t) * uGx.y); gOf = off * gIn; gBl = gIn * mix(4.0, 2.6, t * t);
col = mix(col, g, gIn);
}
#ifndef F_ROOM
col = noSun(col);
vec3 colG = col;
const float USM = 0.0;
if (USM > 0.0) {
ivec2 q = ivec2(fc), mq = ivec2(uRes) - 1;
vec3 nb = texelFetch(uScene, min(q + ivec2(1, 0), mq), 0).rgb + texelFetch(uScene, max(q - ivec2(1, 0), ivec2(0)), 0).rgb
+ texelFetch(uScene, min(q + ivec2(0, 1), mq), 0).rgb + texelFetch(uScene, max(q - ivec2(0, 1), ivec2(0)), 0).rgb;
col += clamp((col - 0.25 * nb) * USM * smoothstep(500.0, 1000.0, uRes.x) * (1.0 - 0.6 * uNS), vec3(-0.04), vec3(0.04));
}
float breathe2 = breathe;
if (uEv.x > 1.5 && uEv.x < 2.5) col = iceDrop(col, fc, iA, uEv.y, uEv.zw);
col = weather(col, fc, iA, dA);
if (uMote.x > 0.5) col = motes(col, fc, iA, dA, 1.0 + 3.5 * min(gVa, 1.0));
if (uEv.x > 0.5 && (uEv.x < 1.5 || uEv.x > 2.5)) col = uEv.x < 1.5 ? birds(col, iA, uEv.y, uEv.zw) : uEv.x < 3.5 ? ferry(col, iA, uEv.y, uEv.zw) : meteor(col, iA, uEv.y, uEv.zw);
col = mix(col, colG, 0.75 * gIn);
vec2 uv = fc / uRes;
float band = exp(-pow((1.0 - uv.y - uHz - 0.03) / 0.05, 2.0)), mist = band > 0.02 ? fbm(vec2(uv.x * 3.0 - T * 0.012, uv.y * 9.0 + T * 0.004)) : 0.0;
col = mix(col, col * 0.75 + mix(vec3(0.25) * (0.6 + 0.4 * uLight), gNS03 * 0.30, uNL), smoothstep(0.5, 0.8, mist) * band * 0.3);
if (uPulseT > 0.0 && uPulseT < 6.0) {
float r = 1.0 - uPulseT / 3.0;
float b = exp(-pow((dA - r) / 0.08, 2.0)) * smoothstep(0.0, 0.4, uPulseT) * exp(-uPulseT * 0.5);
col += col * b * 0.6;
}
{ float b = max(max(gIn * 14.0, uFrostA * 40.0), sA * 22.0) * uGx.y; if (b > 0.5) { vec3 g = textureLod(uAM, iA, max(lF, 0.0) + log2(1.0 + b)).rgb; if (uGaps > 0.5) g = vec3(g.b, g.g, 0.0); gM = mix(g, gM, uVe.x > 0.003 ? 0.5 : 0.0); } }
col = filmGrade(col, iA);
{ vec3 fl = mix(vec3(0.059, 0.090, 0.251), vec3(0.046, 0.066, 0.160), uDeep * (1.0 - uM)) * uNL, kk = fl * 0.6, hh = max(kk - abs(col - fl), 0.0) / max(kk, vec3(1e-4)); vec3 c0 = col; col = max(col, fl) + hh * hh * kk * 0.25; if (gIn > 0.0) col = mix(col, sqrt(c0 * c0 + fl * fl * 0.6), gIn); }
if (uFlN > 0 || uTw.x > 0.003) col = deck(col, (sG + gOf) / uRes.y, max(gBl, 5.0 * uFrostA));
if (uInkG.x + uInkG.y + uInkG.z > 0.0) {
float w = 1.0 - smoothstep(uInkG.w - 0.01, uInkG.w + 0.24, 1.0 - uv.y);
if (w > 0.0) w *= 1.0 - nA * max(smoothstep(0.3, 0.7, gM.r), uNumF.x);
if (w > 0.0) {
col = clamp(col, 0.0, 1.0);
float L = dot(col, vec3(0.2126, 0.7152, 0.0722)), L1 = L + uInkG.x * w * spK(0.62 - L);
col += (L1 - L) * mix(vec3(1.0), col / max(L, 0.02), 0.3);
float L2 = (L1 - uInkG.y * w * spK(L1 - 0.40)) * (1.0 - uInkG.z * w * smoothstep(0.12, 0.40, L1));
float held = clamp(1.0 - L2 / max(L1, 1e-4), 0.0, 1.0); col *= L2 / max(L1, 1e-4);
col = clamp(mix(vec3(dot(col, vec3(0.2126, 0.7152, 0.0722))), col, 1.0 + 0.9 * held), 0.0, 1.0);
}
}
#endif
if (nearG) {
float px = uGx.y, day = uGx.x;
if (uGw.w != 0.0) { float bd = 44.0 * px, e = uGw.w > 0.0 ? mix(uRes.x + bd, -bd, day) : mix(-bd, uRes.x + bd, day); day = smoothstep(-bd, bd, (sG.x - e) * uGw.w); }
col *= 1.0 - mix(0.36, 0.15, day) * sA * 0.75 * (1.0 - gIn);
float sh = 0.0, s2 = 0.0;
if (gIn < 1.0 && gD < 32.0 * px) { vec2 q = sG - vec2(0.0, 7.0 * px); int k = gI; float a = boxes(q), b = barD(q); sh = max(smoothstep(22.0 * px, -22.0 * px, a) * (gI < 0 ? 0.0 : uHm[max(gI, 0)].y * mix(1.0, under(sG.y), max(uHt[max(gI, 0)].w, 0.0))), smoothstep(22.0 * px, -22.0 * px, b) * uGa.x) * (1.0 - gIn); gI = k; }
if (uHn.y > -0.5 && gOn < 0.5) { int o = clamp(int(uHn.y), 0, 19); s2 = smoothstep((22.0 + 14.0 * uHe.w) * px, -(22.0 + 14.0 * uHe.w) * px, sdR(sG - vec2(0.0, (7.0 + 7.0 * uHe.w) * px), uHb[o], uHm[o].x)) * uHa; }
col *= 1.0 - max(sh * 0.13, s2 * (0.13 + 0.24 * uHe.w));
if (gIn > 0.0) {
float L = dot(col, vec3(0.2126, 0.7152, 0.0722));
vec3 sat = clamp(mix(vec3(L), col, mix(1.3, 0.55, uWood)), 0.0, 1.0);
vec3 gd = sat * uHz2.y + uGlassSky; { float l = lum(gd); gd *= min(1.0, (0.25 + (l - 0.25) * 0.35) / max(l, 0.001)); }
float l2 = 0.75 + (L - uHz2.z) * uHz3; l2 = l2 < 0.75 ? 0.75 - (0.75 - l2) * 0.35 : l2 > 0.98 ? 0.98 + (l2 - 0.98) * 0.3 : l2; l2 = l2 > 0.86 ? 0.86 + (l2 - 0.86) * uTop : l2;
if (!bar && gOn < 0.5 && uHt[max(gI, 0)].w < 0.5) l2 = min(l2, 0.70 + 0.23 * L);
vec3 tc = vec3(0.0); float tk = 0.0; if (!bar && uHm[max(gI, 0)].w > 0.0) { vec4 b = uHb[max(gI, 0)]; vec2 q = (sG - b.xy) / b.zw * 0.5 + 0.5; tk = uHm[max(gI, 0)].w * (1.0 - (mix(0.62, 0.80, uGx.x) + mix(0.42, 0.58, uGx.x) * min(uHt[max(gI, 0)].w, 0.0)) * smoothstep(0.0, 1.0, 0.45 * q.x + 0.62 * q.y)); tc = uHt[max(gI, 0)].rgb; }
if (bar) { vec4 a = passing(sG); if (a.a > 0.002) { tc = a.rgb / a.a; tk = min(a.a, 1.0) * mix(0.80, 0.62, day); } }
vec3 dc = ((col - L) * mix(0.62, 0.32, uWood) + (uGlassSky / max(lum(uGlassSky), 1e-4) - 1.0) * 0.36 * max(l2 - L, 0.0)) * (1.0 - tk) + (tc - lum(tc)) * tk * 0.56;
l2 = mix(l2, 0.80 + (l2 - 0.75) * 0.32, smoothstep(0.0, 0.5, tk)); float mc = max(max(dc.r, dc.g), max(dc.b, 1e-4));
vec3 gl = clamp(l2 + dc * min(1.0, max(1.0 - l2, 0.0) / mc), 0.0, 1.0);
gd = mix(gd, vec3(lum(gd)) * vec3(0.80, 0.88, 1.45), 0.5 * tk) + tc * tk * 0.26;
vec3 g = mix(gd, gl, day);
float w = 0.0;
w = bar ? (sdR(sG, uGl[1], uGr.y) < sdR(sG, uGl[0], uGr.x) ? uGw.y : uGw.x) : uHm[max(gI, 0)].z;
vec2 ts = (sG - uTch.xy) / (62.0 * px);
g += (w * 0.05 + uTch.z * 0.20 * exp(-dot(ts, ts))) ;
float dL = sdR(sG, uGl[3], uGr.w), lIn = clamp(0.5 - dL, 0.0, 1.0) * uGa.w;
if (bar && dL < 2.0 * px) {
g = mix(g, mix(g + 0.10, mix(g, vec3(1.0), 0.42), day), lIn);
float rl = smoothstep(1.4 * px, 0.0, abs(dL + 0.7 * px)) * uGa.w;
g += rl * mix(0.05, 0.0, day) * (0.4 + 0.6 * smoothstep(uGl[3].y + uGl[3].w, uGl[3].y - uGl[3].w, sG.y));
}
vec2 lt = normalize(uGx.zw + vec2(1e-4));
float fc1 = dot(gN, lt), rim = smoothstep(1.5 * px, 0.0, abs(gD + 0.75 * px)), soft = exp(gD / (5.0 * px));
float hi = pow(max(fc1, 0.0), 2.0) + 0.45 * pow(max(-fc1, 0.0), 3.0);
g += (rim * (0.10 + 0.62 * hi) + soft * 0.10 * hi) * (bar ? 0.12 : 0.34 * (1.0 - smoothstep(0.80, 1.0, -uHt[max(gI, 0)].w))) *
mix(0.52, 0.85, day);
col = mix(col, g, gIn) * (1.0 - s2 * gIn * uHe.w * mix(0.60, 0.36, day));
}
}
if (uDim > 0.001) { float k = 1.0; if (uHn.y > -0.5) { int o = clamp(int(uHn.y), 0, 19); k = clamp(0.5 + sdR(sG, uHb[o], uHm[o].x), 0.0, 1.0); } col *= 1.0 - uDim * k; }
col += (h12(fc + fract(T) * 97.0) - 0.5) * GRIT;
o = vec4(col, 1.0);
#endif
}
