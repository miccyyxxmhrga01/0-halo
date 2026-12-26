/**
 * Two-pass WebGL1 recreation of the O-halo frosted glass orbital sphere
 * matching the 16.667s seamless loop reference (https://pin.it/BsBela7xe).
 *
 * Pass 1: Raymarched frosted-silver glass sphere with periodic liquid-glass
 *         fins/spears, diagonal ridged creases, obsidian internal cavities,
 *         Cycles-like micro-grain, and 3 analytic 3D gyroscopic filament rings
 *         with true front/back depth occlusion.
 * Pass 2: Crisp 5-tap spectral RGB chromatic dispersion weighted by local edge
 *         sharpness and outer radius, plus gentle optical ring softness and
 *         transparent premultiplied alpha compositing for Dark & Light modes.
 */

export const ORB_LOOP_SECONDS = 16.667;

const VERT_SRC = `
attribute vec2 aPos;
varying vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

const PASS1_FRAG_SRC = `
precision highp float;

varying vec2 vUv;
uniform float uTime;
uniform float uLightMode;
uniform vec2 uResolution;

const float TAU = 6.28318530718;
const float LOOP_SEC = 16.667;

float hash13(vec3 p3) {
  p3 = fract(p3 * 0.1031);
  p3 += dot(p3, p3.zyx + 31.32);
  return fract((p3.x + p3.y) * p3.z);
}

float noise3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);

  float n000 = hash13(i + vec3(0.0, 0.0, 0.0));
  float n100 = hash13(i + vec3(1.0, 0.0, 0.0));
  float n010 = hash13(i + vec3(0.0, 1.0, 0.0));
  float n110 = hash13(i + vec3(1.0, 1.0, 0.0));
  float n001 = hash13(i + vec3(0.0, 0.0, 1.0));
  float n101 = hash13(i + vec3(1.0, 0.0, 1.0));
  float n011 = hash13(i + vec3(0.0, 1.0, 1.0));
  float n111 = hash13(i + vec3(1.0, 1.0, 1.0));

  float nx00 = mix(n000, n100, f.x);
  float nx10 = mix(n010, n110, f.x);
  float nx01 = mix(n001, n101, f.x);
  float nx11 = mix(n011, n111, f.x);

  float nxy0 = mix(nx00, nx10, f.y);
  float nxy1 = mix(nx01, nx11, f.y);

  return mix(nxy0, nxy1, f.z);
}

float smin(float a, float b, float k) {
  float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
  return mix(b, a, h) - k * h * (1.0 - h);
}

void ringBasis(float rx, float ry, float rz, out vec3 u, out vec3 v, out vec3 n) {
  float cx = cos(rx), sx = sin(rx);
  float cy = cos(ry), sy = sin(ry);
  float cz = cos(rz), sz = sin(rz);

  mat3 mx = mat3(1.0, 0.0, 0.0, 0.0, cx, -sx, 0.0, sx, cx);
  mat3 my = mat3(cy, 0.0, sy, 0.0, 1.0, 0.0, -sy, 0.0, cy);
  mat3 mz = mat3(cz, -sz, 0.0, sz, cz, 0.0, 0.0, 0.0, 1.0);
  mat3 m = mz * my * mx;

  u = normalize(m * vec3(1.0, 0.0, 0.0));
  v = normalize(m * vec3(0.0, 1.0, 0.0));
  n = normalize(m * vec3(0.0, 0.0, 1.0));
}

// Well-conditioned tapered blade / needle spear SDF (no degenerate zero planes)
float finSDF(vec3 p, vec3 dir, vec3 up, float zStart, float lengthAmt, float baseW, float thick, float bend) {
  vec3 f = normalize(dir);
  vec3 sideRaw = cross(f, up);
  if (dot(sideRaw, sideRaw) < 0.0001) {
    sideRaw = cross(f, vec3(0.0, 1.0, 0.0));
  }
  vec3 side = normalize(sideRaw);
  vec3 nrm = normalize(cross(side, f));

  float z = dot(p, f);
  float x = dot(p, side);
  float y = dot(p, nrm);

  float safeLen = max(lengthAmt, 0.05);
  float t = clamp((z - zStart) / safeLen, 0.0, 1.0);

  // Subtle curved sweep matching orbital tangent
  x -= bend * t * t;

  // Taper cleanly to a razor point with safe positive minimum radius
  float w = max(mix(baseW, 0.004, pow(t, 0.68)), 0.004);
  float th = max(mix(thick, 0.0035, pow(t, 0.72)), 0.0035);

  // Exact exterior + interior distance to the elliptical cross-section
  float ex = x / w;
  float ey = y / th;
  float rEll = sqrt(ex * ex + ey * ey);
  float dXY = (rEll - 1.0) * min(w, th) * 0.92;

  // Positive axial distance outside [zStart, zStart + safeLen]
  float dZ = max(zStart - z, z - (zStart + safeLen));

  // Conservative exterior distance so raymarch never hits phantom planes
  vec2 q = vec2(dXY, dZ);
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);
}

void getRings(float tau,
  out vec3 u1, out vec3 v1, out vec3 n1, out float r1,
  out vec3 u2, out vec3 v2, out vec3 n2, out float r2,
  out vec3 u3, out vec3 v3, out vec3 n3, out float r3
) {
  // Ring 1: steep diagonal sweeping top-left to bottom-right
  ringBasis(
    1.15 + 0.14 * sin(tau),
    -0.44 + 0.16 * cos(tau),
    0.72 + 0.18 * sin(tau + 0.9),
    u1, v1, n1
  );
  r1 = 0.88 + 0.015 * sin(tau);

  // Ring 2: wide diagonal sweeping bottom-left to top-right
  ringBasis(
    1.08 + 0.15 * cos(tau + 0.6),
    0.36 + 0.16 * sin(tau + 1.9),
    -0.74 + 0.16 * cos(tau + 0.8),
    u2, v2, n2
  );
  r2 = 0.90 + 0.012 * cos(2.0 * tau);

  // Ring 3: shallow oblique gyroscopic ring
  ringBasis(
    1.30 + 0.11 * sin(2.0 * tau + 0.4),
    0.16 + 0.18 * cos(tau + 1.5),
    0.20 + 0.20 * sin(tau + 2.3),
    u3, v3, n3
  );
  r3 = 0.84 + 0.015 * sin(tau + 1.8);
}

float mapOrb(vec3 p, float tau,
  vec3 u1, vec3 v1, vec3 n1,
  vec3 u2, vec3 v2, vec3 n2,
  vec3 u3, vec3 v3, vec3 n3
) {
  // Periodic noise orbit in 3D space so t=0 and t=16.667 match seamlessly
  vec3 tOff = vec3(cos(tau), sin(tau), cos(tau + 1.5707963)) * 0.72;
  vec3 tOff2 = vec3(cos(2.0 * tau + 0.7), sin(2.0 * tau + 0.7), sin(tau - 0.8)) * 0.48;

  // Compact frosted glass core sphere (~40% of frame width)
  float rBase = 0.365 + 0.015 * sin(2.0 * tau + 0.4);
  float d = length(p) - rBase;

  // Subtle organic fluid displacement across the frosted surface
  float waveA = noise3(p * 3.1 + tOff) - 0.5;
  float waveB = noise3(p * 5.6 - tOff2) - 0.5;
  d += waveA * 0.036 + waveB * 0.016;

  // Crisp diagonal ridge creases carved across the sphere face
  vec3 warp = p * 2.4 + vec3(waveA, waveB, -waveA) * 0.5 + tOff * 0.45;
  float cr1 = abs(noise3(warp * 1.65) - 0.5) * 2.0;
  float crease1 = pow(1.0 - clamp(cr1, 0.0, 1.0), 4.2);
  float cr2 = abs(noise3(p * 4.2 - warp * 0.45 + tOff2 * 0.5) - 0.5) * 2.0;
  float crease2 = pow(1.0 - clamp(cr2, 0.0, 1.0), 4.5);
  d -= crease1 * 0.038;
  d += crease2 * 0.024;

  // 4 sharp liquid-glass fins / needle spears aligned to the 3 orbital rings
  // Fin 1: long razor spear shooting down-left / up-right along ring 2
  float a1 = 3.55 + tau;
  float e1 = 0.34 + 0.66 * pow(0.5 + 0.5 * sin(2.0 * tau + 0.2), 1.25);
  vec3 f1Dir = normalize(u2 * cos(a1) + v2 * sin(a1));
  float f1 = finSDF(p, f1Dir, n2, 0.19, 0.26 + 0.42 * e1, 0.125, 0.028, 0.06 * sin(tau));
  d = smin(d, f1, 0.062);

  // Fin 2: broad triangular liquid-glass blade along ring 1 (bottom-right)
  float a2 = -0.82 - tau;
  float e2 = 0.30 + 0.70 * pow(0.5 + 0.5 * sin(2.0 * tau + 2.05), 1.2);
  vec3 f2Dir = normalize(u1 * cos(a2) + v1 * sin(a2));
  float f2 = finSDF(p, f2Dir, n1, 0.18, 0.24 + 0.44 * e2, 0.145, 0.032, -0.07 * cos(tau));
  d = smin(d, f2, 0.068);

  // Fin 3: sharp tilted horn lifting top-left along ring 1
  float a3 = 2.38 + tau;
  float e3 = 0.22 + 0.78 * pow(0.5 + 0.5 * sin(2.0 * tau + 3.8), 1.4);
  vec3 f3Dir = normalize(u1 * cos(a3) + v1 * sin(a3));
  float f3 = finSDF(p, f3Dir, n1, 0.19, 0.18 + 0.34 * e3, 0.115, 0.025, 0.06 * sin(tau + 1.2));
  d = smin(d, f3, 0.058);

  // Fin 4: secondary sleek shard swept along ring 3
  float a4 = 0.58 + tau;
  float e4 = 0.20 + 0.80 * pow(0.5 + 0.5 * sin(3.0 * tau + 1.1), 1.55);
  vec3 f4Dir = normalize(u3 * cos(a4) + v3 * sin(a4));
  float f4 = finSDF(p, f4Dir, n3, 0.19, 0.15 + 0.30 * e4, 0.095, 0.022, -0.05 * sin(tau));
  d = smin(d, f4, 0.052);

  return d;
}

vec3 calcNormal(vec3 p, float tau,
  vec3 u1, vec3 v1, vec3 n1,
  vec3 u2, vec3 v2, vec3 n2,
  vec3 u3, vec3 v3, vec3 n3,
  out float curv
) {
  float e = 0.004;
  float d0 = mapOrb(p, tau, u1, v1, n1, u2, v2, n2, u3, v3, n3);
  float dxp = mapOrb(p + vec3(e, 0.0, 0.0), tau, u1, v1, n1, u2, v2, n2, u3, v3, n3);
  float dxm = mapOrb(p - vec3(e, 0.0, 0.0), tau, u1, v1, n1, u2, v2, n2, u3, v3, n3);
  float dyp = mapOrb(p + vec3(0.0, e, 0.0), tau, u1, v1, n1, u2, v2, n2, u3, v3, n3);
  float dym = mapOrb(p - vec3(0.0, e, 0.0), tau, u1, v1, n1, u2, v2, n2, u3, v3, n3);
  float dzp = mapOrb(p + vec3(0.0, 0.0, e), tau, u1, v1, n1, u2, v2, n2, u3, v3, n3);
  float dzm = mapOrb(p - vec3(0.0, 0.0, e), tau, u1, v1, n1, u2, v2, n2, u3, v3, n3);

  float lap = (dxp + dxm + dyp + dym + dzp + dzm - 6.0 * d0) / (e * e);
  curv = clamp(abs(lap) * 0.015, 0.0, 1.0);
  return normalize(vec3(dxp - dxm, dyp - dym, dzp - dzm));
}

void evalRing(vec3 ro, vec3 rd, vec3 u, vec3 v, vec3 n, float R,
  out float dist3D, out float tRay, out vec3 pRing, out vec3 radialDir
) {
  float denom = dot(rd, n);
  float tPlane = abs(denom) > 0.04 ? (-dot(ro, n) / denom) : (-dot(ro, rd));
  tPlane = max(tPlane, 0.1);

  float t = tPlane;
  vec3 cPt = vec3(R, 0.0, 0.0);
  for (int i = 0; i < 3; i++) {
    vec3 p = ro + rd * t;
    vec3 inPlane = p - n * dot(p, n);
    float lenIP = max(length(inPlane), 0.0001);
    cPt = (inPlane / lenIP) * R;
    t = max(dot(cPt - ro, rd), 0.1);
  }

  vec3 pBest = ro + rd * t;
  dist3D = length(pBest - cPt);
  tRay = t;
  pRing = cPt;
  radialDir = normalize(cPt);
}

void accumulateRing(
  vec3 ro, vec3 rd, vec3 u, vec3 v, vec3 n, float R, float tau,
  float tOrb, float hitOrb, float cavityMask, float orbAlpha,
  vec3 u1, vec3 v1, vec3 n1,
  vec3 u2, vec3 v2, vec3 n2,
  vec3 u3, vec3 v3, vec3 n3,
  inout vec3 accFront, inout float frontAlpha,
  inout vec3 accBack, inout float backAlpha
) {
  float dist3D, tRing;
  vec3 pRing, radialDir;
  evalRing(ro, rd, u, v, n, R, dist3D, tRing, pRing, radialDir);

  // Delicate neutral smoky-silver hairline filament with optical depth softness
  float depthNorm = clamp((-pRing.z) * 0.55 + 0.5, 0.0, 1.0);
  float coreW = mix(0.011, 0.0185, depthNorm);
  float haloW = mix(0.024, 0.044, depthNorm);

  // Grazing flare where the ring passes close to a displaced fin / rim
  float dToOrb = abs(mapOrb(pRing, tau, u1, v1, n1, u2, v2, n2, u3, v3, n3));
  float graze = smoothstep(0.16, 0.005, dToOrb);

  // Ultra-tight RGB chromatic fringe ONLY strong at grazing points (neutral silver elsewhere)
  vec3 pBest = ro + rd * tRing;
  float fringeSpan = mix(0.0018, 0.0052, graze);
  vec3 offVec = radialDir * fringeSpan;
  float dR = length((pBest + offVec) - pRing);
  float dG = dist3D;
  float dB = length((pBest - offVec) - pRing);

  float lineR = smoothstep(coreW, 0.0, dR);
  float lineG = smoothstep(coreW, 0.0, dG);
  float lineB = smoothstep(coreW, 0.0, dB);
  float lineCore = lineG;
  float lineHalo = smoothstep(haloW, 0.0, dist3D) * 0.20;

  if (max(max(lineR, lineG), lineB) + lineHalo < 0.003) return;

  // Travelling smooth specular highlight arc
  float ang = atan(dot(pRing, v), dot(pRing, u));
  float spec = 0.28 + 0.44 * pow(0.5 + 0.5 * cos(ang + tau * 2.0), 4.0);
  float frontFactor = smoothstep(-0.55, 0.65, pRing.z);

  // Strictly neutral smoky silver-gray filament, with crisp RGB split only on grazing flares
  float baseTone = mix(0.36, 0.78, frontFactor) * (0.68 + 0.50 * spec);
  vec3 neutralLine = vec3(lineCore * 0.96, lineCore * 0.98, lineCore * 1.0) * baseTone;
  vec3 grazedRGB = vec3(lineR, lineG * 0.92, lineB) * (0.55 + 0.75 * graze);
  vec3 col = mix(neutralLine, grazedRGB, clamp(graze * 0.85, 0.0, 0.85));
  col += vec3(0.96, 0.98, 1.0) * graze * lineCore * 0.72;
  col += vec3(0.68, 0.71, 0.76) * lineHalo * mix(0.30, 0.68, frontFactor);

  float intensity = max(lineCore, max(lineR, lineB) * graze * 0.8) * mix(0.44, 0.88, frontFactor)
    + lineHalo * 0.36 + graze * lineCore * 0.40;
  intensity = clamp(intensity, 0.0, 1.0);

  if (hitOrb < 0.5 || tRing < tOrb - 0.005) {
    float a = intensity * mix(0.58, 0.96, max(frontFactor, graze));
    accFront += col * a;
    frontAlpha = clamp(frontAlpha + a * (1.0 - frontAlpha * 0.45), 0.0, 1.0);
  } else {
    float thru = mix(0.05, 0.48, cavityMask) * (1.0 - orbAlpha * 0.35);
    float a = intensity * thru;
    accBack += col * a;
    backAlpha = clamp(backAlpha + a, 0.0, 1.0);
  }
}

void main() {
  vec2 uv = vUv * 2.0 - 1.0;
  float tau = mod(uTime, LOOP_SEC) / LOOP_SEC * TAU;

  // Perspective camera so the 3 rings span ~90% and central sphere ~38-42%
  vec3 ro = vec3(0.0, 0.0, 2.75);
  vec3 rd = normalize(vec3(uv * 1.06, -2.55));

  vec3 u1, v1, n1, u2, v2, n2, u3, v3, n3;
  float r1, r2, r3;
  getRings(tau, u1, v1, n1, r1, u2, v2, n2, r2, u3, v3, n3, r3);

  float b = dot(ro, rd);
  float c = dot(ro, ro) - 1.02 * 1.02;
  float h = b * b - c;

  float tOrb = 100.0;
  float hitOrb = 0.0;
  vec3 pHit = vec3(0.0);

  if (h >= 0.0) {
    float tStart = max(0.0, -b - sqrt(h));
    float tEnd = -b + sqrt(h);
    float t = tStart;
    for (int i = 0; i < 64; i++) {
      vec3 p = ro + rd * t;
      float d = mapOrb(p, tau, u1, v1, n1, u2, v2, n2, u3, v3, n3);
      if (d < 0.002) {
        tOrb = t;
        hitOrb = 1.0;
        pHit = p;
        break;
      }
      t += max(d * 0.58, 0.006);
      if (t > tEnd) break;
    }
  }

  vec3 orbColor = vec3(0.0);
  float orbAlpha = 0.0;
  float cavityMask = 0.0;

  if (hitOrb > 0.5) {
    float curv = 0.0;
    vec3 N = calcNormal(pHit, tau, u1, v1, n1, u2, v2, n2, u3, v3, n3, curv);
    vec3 V = -rd;
    float NoV = clamp(dot(N, V), 0.0, 1.0);
    float fresnel = pow(1.0 - NoV, 2.5);

    // 3D surface-anchored Cycles frosted micro-grain (no static TV flicker)
    float grainA = hash13(floor(pHit * 105.0 + vec3(0.5)));
    float grainB = hash13(floor(pHit * 210.0 + vec3(0.5)));
    float frostGrain = (grainA * 0.58 + grainB * 0.42) - 0.5;
    vec3 microN = normalize(N + vec3(
      hash13(floor(pHit * 125.0) + 1.7) - 0.5,
      hash13(floor(pHit * 125.0) + 4.3) - 0.5,
      hash13(floor(pHit * 125.0) + 8.1) - 0.5
    ) * 0.28);

    // Irregular sharp obsidian-black internal glass cavities/pockets
    vec3 tOff = vec3(cos(tau), sin(tau), cos(tau + 1.5707963)) * 0.52;
    float pocketN = noise3(pHit * 4.4 + N * 0.42 + tOff);
    float pocketN2 = noise3(pHit * 7.2 - N * 0.30 - tOff * 0.5);
    float pocketField = pocketN * 0.62 + pocketN2 * 0.38;
    cavityMask = smoothstep(0.58, 0.68, pocketField) * (1.0 - fresnel * 0.48);
    float cavityRim = smoothstep(0.51, 0.59, pocketField) * (1.0 - smoothstep(0.59, 0.66, pocketField));

    // Three-point studio lighting tuned for crisp frosted silver-white glass
    vec3 Lkey = normalize(vec3(-0.68, 0.62, 0.55));
    vec3 Lfill = normalize(vec3(0.70, -0.35, 0.45));
    vec3 Lrim = normalize(vec3(0.20, -0.68, -0.70));

    float diffKey = max(dot(microN, Lkey), 0.0);
    float diffFill = max(dot(microN, Lfill), 0.0);
    float specKey = pow(max(dot(reflect(-Lkey, microN), V), 0.0), 14.0);
    float specSharp = pow(max(dot(reflect(-Lfill, N), V), 0.0), 36.0);
    float rimBack = pow(max(dot(N, Lrim), 0.0), 2.4) * fresnel;

    // Neutral cool frosted silver-white (matches Pinterest reference tone)
    float frostLum = 0.24 + 0.48 * diffKey + 0.20 * diffFill + 0.30 * specKey + 0.36 * fresnel;
    frostLum += frostGrain * (0.30 + 0.16 * (1.0 - cavityMask));
    frostLum += cavityRim * 0.48;
    frostLum = clamp(frostLum, 0.03, 1.05);

    vec3 frostedSilver = vec3(0.95, 0.96, 0.98) * frostLum;
    // Sharp obsidian-black cavities cutting cleanly through the glass
    frostedSilver = mix(frostedSilver, vec3(0.02, 0.022, 0.03), cavityMask * 0.95);

    // Balanced multi-wavelength RGB chromatic dispersion (red-orange, emerald, cyan)
    vec3 refrR = refract(rd, N, 1.0 / 1.15);
    vec3 refrG = refract(rd, N, 1.0 / 1.24);
    vec3 refrB = refract(rd, N, 1.0 / 1.34);
    float dispR = noise3(refrR * 5.2 + pHit * 3.8 + tOff);
    float dispG = noise3(refrG * 5.2 + pHit * 3.8 + tOff);
    float dispB = noise3(refrB * 5.2 + pHit * 3.8 + tOff);

    // Sharp localized RGB bursts strictly on creases, fin tips & cavity rims
    float tipMask = smoothstep(0.36, 0.60, length(pHit));
    float flareMask = clamp(curv * 1.15 + cavityRim * 1.30 + tipMask * 0.95 + fresnel * 0.38, 0.0, 1.0);
    vec3 rawPrism = vec3(
      pow(smoothstep(0.49, 0.78, dispR), 1.3) * 1.55,
      pow(smoothstep(0.52, 0.80, dispG), 1.3) * 1.20,
      pow(smoothstep(0.50, 0.80, dispB), 1.3) * 1.30
    );
    float pAvg = (rawPrism.r + rawPrism.g + rawPrism.b) / 3.0;
    vec3 vividPrism = max(rawPrism - vec3(pAvg * 0.58), vec3(0.0)) * 1.95;

    // Fine per-facet RGB micro-sparkle inside the frosted sandblasted grain
    float sparkle = pow(max(grainB, 0.0), 5.0) * 0.36 * (1.0 - cavityMask);
    vec3 grainPrism = vec3(
      hash13(floor(pHit * 145.0) + 0.1),
      hash13(floor(pHit * 145.0) + 2.7),
      hash13(floor(pHit * 145.0) + 5.9)
    ) * sparkle;

    orbColor = frostedSilver
      + vividPrism * flareMask * 0.82
      + grainPrism * 0.38
      + vec3(0.96, 0.97, 0.99) * (rimBack * 0.45 + specSharp * 0.52);

    // Translucent glass shell: crisp solid frosted areas, slightly thinner dark pockets
    orbAlpha = clamp(mix(0.86, 0.99, clamp(frostLum * 0.7 + fresnel * 0.45 + cavityMask * 0.35, 0.0, 1.0)), 0.0, 1.0);
  }

  vec3 ringFront = vec3(0.0);
  float frontA = 0.0;
  vec3 ringBack = vec3(0.0);
  float backA = 0.0;

  accumulateRing(ro, rd, u1, v1, n1, r1, tau, tOrb, hitOrb, cavityMask, orbAlpha, u1, v1, n1, u2, v2, n2, u3, v3, n3, ringFront, frontA, ringBack, backA);
  accumulateRing(ro, rd, u2, v2, n2, r2, tau, tOrb, hitOrb, cavityMask, orbAlpha, u1, v1, n1, u2, v2, n2, u3, v3, n3, ringFront, frontA, ringBack, backA);
  accumulateRing(ro, rd, u3, v3, n3, r3, tau, tOrb, hitOrb, cavityMask, orbAlpha, u1, v1, n1, u2, v2, n2, u3, v3, n3, ringFront, frontA, ringBack, backA);

  // Back rings behind orb -> orb in middle -> front rings on top
  vec3 color = ringBack * (1.0 - orbAlpha * 0.65) + orbColor * orbAlpha;
  color = color * (1.0 - frontA * 0.45) + ringFront;
  float alpha = clamp(max(orbAlpha, max(frontA, backA * (1.0 - orbAlpha * 0.45))), 0.0, 1.0);

  gl_FragColor = vec4(clamp(color, 0.0, 1.35), alpha);
}
`;

const PASS2_FRAG_SRC = `
precision highp float;

varying vec2 vUv;
uniform sampler2D uTex;
uniform vec2 uResolution;
uniform float uLightMode;

void main() {
  vec2 texel = 1.0 / max(uResolution, vec2(1.0));
  vec2 centered = vUv - 0.5;
  float rad = length(centered) * 2.0;
  vec2 dir = rad > 0.001 ? normalize(centered) : vec2(1.0, 0.0);

  vec4 cC = texture2D(uTex, vUv);
  vec4 cL = texture2D(uTex, vUv - vec2(texel.x * 1.25, 0.0));
  vec4 cR = texture2D(uTex, vUv + vec2(texel.x * 1.25, 0.0));
  vec4 cU = texture2D(uTex, vUv + vec2(0.0, texel.y * 1.25));
  vec4 cD = texture2D(uTex, vUv - vec2(0.0, texel.y * 1.25));

  float lumC = dot(cC.rgb, vec3(0.299, 0.587, 0.114));
  float grad = abs(cR.a - cL.a) + abs(cU.a - cD.a)
    + length(vec2(dot(cR.rgb - cL.rgb, vec3(0.333)), dot(cU.rgb - cD.rgb, vec3(0.333))));
  float edgeWeight = clamp(grad * 1.45, 0.0, 1.0);

  // Crisp localized 5-tap spectral dispersion at high-contrast fin tips & ring edges
  float spread = (0.9 + 3.4 * edgeWeight + 0.8 * rad) * texel.x;
  vec4 s0 = texture2D(uTex, vUv + dir * spread * 1.12);
  vec4 s1 = texture2D(uTex, vUv + dir * spread * 0.50);
  vec4 s2 = cC;
  vec4 s3 = texture2D(uTex, vUv - dir * spread * 0.50);
  vec4 s4 = texture2D(uTex, vUv - dir * spread * 1.12);

  // Balanced 5-tap spectral dispersion (brighter R/B center prevents sage tint on thin lines)
  vec3 specRGB = vec3(
    s0.r * 0.28 + s1.r * 0.26 + s2.r * 0.46,
    s1.g * 0.20 + s2.g * 0.60 + s3.g * 0.20,
    s2.b * 0.46 + s3.b * 0.26 + s4.b * 0.28
  );

  // Subtle optical softness on bright flares & thin arcs
  vec4 blurRing = (cL + cR + cU + cD) * 0.25;
  vec3 bloom = max(blurRing.rgb - 0.50, vec3(0.0)) * 0.32;

  vec3 finalRgb = mix(cC.rgb, specRGB, clamp(0.28 + 0.72 * edgeWeight, 0.0, 1.0)) + bloom;
  float finalAlpha = clamp(
    max(max(cC.a, blurRing.a * 0.42), max(s0.a, s4.a) * 0.52),
    0.0,
    1.0
  );

  // Smooth circular safety fade at very edge so no square border can ever appear
  finalAlpha *= 1.0 - smoothstep(0.94, 0.995, rad);

  if (uLightMode > 0.5) {
    // Crisp smoky charcoal-graphite silver + subtle prism sparks on pale canvas
    float l = dot(finalRgb, vec3(0.299, 0.587, 0.114));
    vec3 chroma = finalRgb - vec3(l);
    vec3 graphite = mix(
      vec3(0.08, 0.095, 0.125),
      vec3(0.78, 0.81, 0.85),
      pow(clamp(l, 0.0, 1.0), 1.2)
    );
    finalRgb = clamp(graphite + chroma * 1.02, 0.0, 1.0);
    finalAlpha = clamp(finalAlpha * (1.14 + 0.22 * (1.0 - lumC)), 0.0, 1.0);
  } else {
    // Authentic rich silver + obsidian glass curve matching the Pinterest pin
    finalRgb = clamp(pow(max(finalRgb, vec3(0.0)), vec3(0.96)), 0.0, 1.0);
  }

  // Output premultiplied RGBA for clean transparency over Dark & Light backgrounds
  gl_FragColor = vec4(finalRgb * finalAlpha, finalAlpha);
}
`;

function compileShader(gl: WebGLRenderingContext, type: number, source: string): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    console.warn('[HaloOrb] Shader compile error:', gl.getShaderInfoLog(shader));
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

function linkProgram(gl: WebGLRenderingContext, vertSrc: string, fragSrc: string): WebGLProgram | null {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vertSrc);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fragSrc);
  if (!vs || !fs) {
    if (vs) gl.deleteShader(vs);
    if (fs) gl.deleteShader(fs);
    return null;
  }
  const prog = gl.createProgram();
  if (!prog) {
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    return null;
  }
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    console.warn('[HaloOrb] Program link error:', gl.getProgramInfoLog(prog));
    gl.deleteProgram(prog);
    return null;
  }
  return prog;
}

export class HaloOrbWebGLRenderer {
  private gl: WebGLRenderingContext;
  private pass1: WebGLProgram;
  private pass2: WebGLProgram;
  private quadBuf: WebGLBuffer;
  private fbo: WebGLFramebuffer;
  private fboTex: WebGLTexture;
  private width = 0;
  private height = 0;

  private p1PosLoc: number;
  private p1TimeLoc: WebGLUniformLocation | null;
  private p1LightLoc: WebGLUniformLocation | null;
  private p1ResLoc: WebGLUniformLocation | null;

  private p2PosLoc: number;
  private p2TexLoc: WebGLUniformLocation | null;
  private p2ResLoc: WebGLUniformLocation | null;
  private p2LightLoc: WebGLUniformLocation | null;

  private constructor(
    gl: WebGLRenderingContext,
    pass1: WebGLProgram,
    pass2: WebGLProgram,
    quadBuf: WebGLBuffer,
    fbo: WebGLFramebuffer,
    fboTex: WebGLTexture
  ) {
    this.gl = gl;
    this.pass1 = pass1;
    this.pass2 = pass2;
    this.quadBuf = quadBuf;
    this.fbo = fbo;
    this.fboTex = fboTex;

    this.p1PosLoc = gl.getAttribLocation(pass1, 'aPos');
    this.p1TimeLoc = gl.getUniformLocation(pass1, 'uTime');
    this.p1LightLoc = gl.getUniformLocation(pass1, 'uLightMode');
    this.p1ResLoc = gl.getUniformLocation(pass1, 'uResolution');

    this.p2PosLoc = gl.getAttribLocation(pass2, 'aPos');
    this.p2TexLoc = gl.getUniformLocation(pass2, 'uTex');
    this.p2ResLoc = gl.getUniformLocation(pass2, 'uResolution');
    this.p2LightLoc = gl.getUniformLocation(pass2, 'uLightMode');
  }

  static create(canvas: HTMLCanvasElement, cssSize: number): HaloOrbWebGLRenderer | null {
    let gl: WebGLRenderingContext | null = null;
    try {
      gl = canvas.getContext('webgl', {
        alpha: true,
        antialias: false,
        premultipliedAlpha: true,
        preserveDrawingBuffer: false,
      });
    } catch {
      return null;
    }
    if (!gl) return null;

    const pass1 = linkProgram(gl, VERT_SRC, PASS1_FRAG_SRC);
    const pass2 = linkProgram(gl, VERT_SRC, PASS2_FRAG_SRC);
    if (!pass1 || !pass2) {
      if (pass1) gl.deleteProgram(pass1);
      if (pass2) gl.deleteProgram(pass2);
      return null;
    }

    const quadBuf = gl.createBuffer();
    const fbo = gl.createFramebuffer();
    const fboTex = gl.createTexture();
    if (!quadBuf || !fbo || !fboTex) {
      if (quadBuf) gl.deleteBuffer(quadBuf);
      if (fbo) gl.deleteFramebuffer(fbo);
      if (fboTex) gl.deleteTexture(fboTex);
      gl.deleteProgram(pass1);
      gl.deleteProgram(pass2);
      return null;
    }

    gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
      gl.STATIC_DRAW
    );

    gl.bindTexture(gl.TEXTURE_2D, fboTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

    const renderer = new HaloOrbWebGLRenderer(gl, pass1, pass2, quadBuf, fbo, fboTex);
    renderer.resize(cssSize);
    return renderer;
  }

  resize(cssSize: number): void {
    const dpr = Math.min(typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1, 2);
    const px = Math.max(64, Math.min(Math.round(cssSize * dpr), 384));
    if (px === this.width && px === this.height) return;

    this.width = px;
    this.height = px;

    const { gl } = this;
    gl.canvas.width = px;
    gl.canvas.height = px;

    gl.bindTexture(gl.TEXTURE_2D, this.fboTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, px, px, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.framebufferTexture2D(
      gl.FRAMEBUFFER,
      gl.COLOR_ATTACHMENT0,
      gl.TEXTURE_2D,
      this.fboTex,
      0
    );
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  render(elapsedSec: number, lightMode: boolean): void {
    const { gl } = this;
    const t = ((elapsedSec % ORB_LOOP_SECONDS) + ORB_LOOP_SECONDS) % ORB_LOOP_SECONDS;
    const light = lightMode ? 1.0 : 0.0;

    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.viewport(0, 0, this.width, this.height);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadBuf);

    // Pass 1: raymarched frosted sphere + analytic 3D rings -> offscreen FBO
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(this.pass1);
    gl.enableVertexAttribArray(this.p1PosLoc);
    gl.vertexAttribPointer(this.p1PosLoc, 2, gl.FLOAT, false, 0, 0);
    gl.uniform1f(this.p1TimeLoc, t);
    gl.uniform1f(this.p1LightLoc, light);
    gl.uniform2f(this.p1ResLoc, this.width, this.height);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    // Pass 2: 5-tap spectral chromatic dispersion + premultiplied alpha -> screen
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(this.pass2);
    gl.enableVertexAttribArray(this.p2PosLoc);
    gl.vertexAttribPointer(this.p2PosLoc, 2, gl.FLOAT, false, 0, 0);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.fboTex);
    gl.uniform1i(this.p2TexLoc, 0);
    gl.uniform2f(this.p2ResLoc, this.width, this.height);
    gl.uniform1f(this.p2LightLoc, light);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  dispose(): void {
    const { gl } = this;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteTexture(this.fboTex);
    gl.deleteFramebuffer(this.fbo);
    gl.deleteBuffer(this.quadBuf);
    gl.deleteProgram(this.pass1);
    gl.deleteProgram(this.pass2);
  }
}
