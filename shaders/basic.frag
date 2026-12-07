#version 300 es
// basic.frag — STUDENT FILE. Decides the color of each pixel.
#ifndef ART_MODE
#define ART_MODE 0
#endif
precision highp float;

in vec2 vTexCoord;
in vec3 vWorldNormal;   // interpolated normals are no longer unit length: normalize() before use
in vec3 vWorldPosition;
in vec3 vBarycentric;

uniform sampler2D uTextureA;
uniform sampler2D uTextureB;
uniform bool uHasTexture;     // false if the model has no texture coordinates
uniform vec3 uFallbackColor;  // used when uHasTexture is false
uniform float uTime;          // seconds, wraps around every 1000 s (see main.js)
uniform vec3 uCameraPosition;
uniform vec3 uDirLightDirection;
uniform vec3 uDirLightColor;
uniform float uDirLightIntensity;
uniform vec3 uPointLightPosition;
uniform vec3 uPointLightColor;
uniform float uPointLightIntensity;
uniform vec3 uAmbientColor;
uniform float uAmbientIntensity;
uniform vec3 uUserColor;
uniform float uShininess;
uniform float uSpecularStrength;
uniform float uTextureBlend;
uniform float uParty;
uniform vec3 uSpotLightPosition;
uniform vec3 uSpotLightDirection;
uniform vec3 uSpotLightColor;
uniform float uSpotLightIntensity;
uniform float uDarkThreshold;
uniform vec3 uBaryColorA;
uniform vec3 uBaryColorB;
uniform vec3 uBaryColorC;
uniform float uBaryThreshold;
uniform float uBaryStrength;
uniform float uBaryEdges;

out vec4 fragColor;

vec3 blinnSpecular(vec3 normal, vec3 viewDirection, vec3 lightDirection,
                   vec3 lightColor, float strength) {
  vec3 halfway = normalize(lightDirection + viewDirection);
  float exponent = max(uShininess, 1.0);
  float specular = pow(max(dot(normal, halfway), 0.0), exponent);
  float normalization = (exponent + 8.0) / (8.0 * 3.14159265);
  return lightColor * specular * normalization * strength * uSpecularStrength;
}

vec3 hsv2rgb(vec3 c) {
  vec3 p = abs(fract(c.xxx + vec3(0.0, 2.0 / 3.0, 1.0 / 3.0) * 6.0) * 6.0 - 3.0);
  vec3 rgb = clamp(p - 1.0, 0.0, 1.0);
  rgb = rgb * rgb * (3.0 - 2.0 * rgb);
  return c.z * mix(vec3(1.0), rgb, c.y);
}

void main() {
  vec3 colorA = uHasTexture ? texture(uTextureA, vTexCoord).rgb : uFallbackColor;
  vec3 colorB = uHasTexture ? texture(uTextureB, vTexCoord).rgb : uFallbackColor;
  vec3 baseColor = mix(colorA, colorB, uTextureBlend);

  vec3 normal = normalize(vWorldNormal);
  vec3 viewDirection = normalize(uCameraPosition - vWorldPosition);

  // Directional light.
  vec3 lightDirection = normalize(uDirLightDirection);
  float directionalDiffuse = max(dot(normal, lightDirection), 0.0);
  vec3 lighting = uAmbientColor * baseColor * uAmbientIntensity;
  lighting += uDirLightColor * baseColor * directionalDiffuse *
              uDirLightIntensity;
  lighting += blinnSpecular(normal, viewDirection, lightDirection,
                            uDirLightColor, 0.7) * uDirLightIntensity;

  // Point light with inverse-square attenuation.
  vec3 toPoint = uPointLightPosition - vWorldPosition;
  float pointDistance = length(toPoint);
  vec3 pointDirection = toPoint / max(pointDistance, 0.0001);
  float pointDiffuse = max(dot(normal, pointDirection), 0.0);
  float pointAttenuation = 1.0 / (1.0 + 0.18 * pointDistance +
                                  0.12 * pointDistance * pointDistance);
  lighting += uPointLightColor * baseColor * pointDiffuse * pointAttenuation *
              uPointLightIntensity;
  lighting += blinnSpecular(normal, viewDirection, pointDirection,
                            uPointLightColor, 0.9) * pointAttenuation *
              uPointLightIntensity;

  // Spotlight: strongest in the center, soft at the edge.
  vec3 toSpot = uSpotLightPosition - vWorldPosition;
  float spotDistance = length(toSpot);
  vec3 spotDirection = toSpot / max(spotDistance, 0.0001);
  float cone = dot(normalize(-spotDirection), normalize(uSpotLightDirection));
  float innerCutoff = cos(radians(18.0));
  float outerCutoff = cos(radians(32.0));
  float spotFade = smoothstep(outerCutoff, innerCutoff, cone);
  float spotDiffuse = max(dot(normal, spotDirection), 0.0);
  float spotAttenuation = spotFade / (1.0 + 0.08 * spotDistance *
                                     spotDistance);
  lighting += uSpotLightColor * baseColor * spotDiffuse * spotAttenuation *
              uSpotLightIntensity;
  lighting += blinnSpecular(normal, viewDirection, spotDirection,
                            uSpotLightColor, 1.0) * spotAttenuation *
              uSpotLightIntensity;

  vec3 finalColor = lighting;

#if ART_MODE == 1
  float rim = pow(1.0 - max(dot(normal, viewDirection), 0.0), 3.0);
  finalColor = mix(finalColor, uUserColor * (1.2 + rim * 2.0), rim);
#elif ART_MODE == 2
  float band = sin(vWorldPosition.y * 8.0 + vWorldPosition.x * 3.0 +
                   uTime * 1.8);
  vec3 bandColor = hsv2rgb(vec3(fract(band * 0.12 + uTime * 0.025), 0.85, 1.0));
  finalColor = mix(finalColor, bandColor, 0.58);
#elif ART_MODE == 3
  float luminance = dot(finalColor, vec3(0.299, 0.587, 0.114));
  finalColor = luminance < uDarkThreshold ? uUserColor : finalColor;
#elif ART_MODE == 4
  float maxBarycentric = max(vBarycentric.x,
                             max(vBarycentric.y, vBarycentric.z));
  vec3 regionColor = vBarycentric.x >= vBarycentric.y &&
                     vBarycentric.x >= vBarycentric.z ? uBaryColorA
                   : vBarycentric.y >= vBarycentric.z ? uBaryColorB
                   : uBaryColorC;
  if (maxBarycentric >= uBaryThreshold) {
    finalColor = mix(finalColor, regionColor, clamp(uBaryStrength, 0.0, 1.0));
  }
  if (uBaryEdges > 0.5) {
    vec3 edgeWidth = max(fwidth(vBarycentric), vec3(0.0001)) * 1.35;
    vec3 edgeInterior = smoothstep(vec3(0.0), edgeWidth, vBarycentric);
    float interior = min(edgeInterior.x, min(edgeInterior.y, edgeInterior.z));
    finalColor = mix(vec3(0.012, 0.015, 0.02), finalColor, interior);
  }
#endif

  if (uParty > 0.5) {
    float pulse = 0.68 + 0.32 * sin(uTime * 5.0);
    vec3 partyColor = hsv2rgb(vec3(fract(uTime * 0.09), 0.75, 1.0));
    finalColor *= pulse;
    finalColor = mix(finalColor, finalColor + partyColor * 0.25, 0.45);
  }

  vec3 mappedColor = max(finalColor, vec3(0.0));
  mappedColor /= mappedColor + vec3(1.0);
  fragColor = vec4(pow(mappedColor, vec3(1.0 / 2.2)), 1.0);
}
