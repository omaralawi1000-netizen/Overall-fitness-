#version 300 es
uniform float uHz, uM, uCityGlow; uniform vec3 uNZen, uNHor; uniform vec2 uAirG;
flat out vec3 vN2, vN3, vN5, vN6, vN10;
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
void main(){ vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
vN2 = nightSky(vec2(0.5, uHz - 0.02)); vN3 = nightSky(vec2(0.5, uHz - 0.03)); vN5 = nightSky(vec2(0.5, uHz - 0.05)); vN6 = nightSky(vec2(0.5, uHz - 0.06)); vN10 = nightSky(vec2(0.5, uHz - 0.10)); }
