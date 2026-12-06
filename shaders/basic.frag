#version 300 es
// basic.frag — STUDENT FILE. Decides the color of each pixel.
precision highp float;

in vec2 vTexCoord;
in vec3 vWorldNormal;   // interpolated normals are no longer unit length: normalize() before use
in vec3 vWorldPosition;

uniform sampler2D uTexture;
uniform bool uHasTexture;     // false if the model has no texture coordinates
uniform vec3 uFallbackColor;  // used when uHasTexture is false
uniform float uTime;          // seconds, wraps around every 1000 s (see main.js)
uniform vec3 uCameraPosition;
uniform vec3 uDirLightDirection;
uniform vec3 uDirLightColor;
uniform vec3 uPointLightPosition;
uniform vec3 uPointLightColor;
uniform vec3 uAmbientColor;
uniform vec3 uBlendColor;
uniform vec3 uUserColor;
uniform float uShininess;
uniform float uSpecularStrength;
uniform float uTextureBlend;
uniform int uArtMode;
uniform float uParty;
uniform vec3 uSpotLightPosition;
uniform vec3 uSpotLightDirection;
uniform vec3 uSpotLightColor;

out vec4 fragColor;

vec3 blinnSpecular(vec3 normal, vec3 viewDirection, vec3 lightDirection,
                   vec3 lightColor, float strength) {
  vec3 halfway = normalize(lightDirection + viewDirection);
  float specular = pow(max(dot(normal, halfway), 0.0), uShininess);
  return lightColor * specular * strength * uSpecularStrength;
}

vec3 hsv2rgb(vec3 c) {
  vec3 p = abs(fract(c.xxx + vec3(0.0, 2.0 / 3.0, 1.0 / 3.0) * 6.0) * 6.0 - 3.0);
  vec3 rgb = clamp(p - 1.0, 0.0, 1.0);
  rgb = rgb * rgb * (3.0 - 2.0 * rgb);
  return c.z * mix(vec3(1.0), rgb, c.y);
}

void main() {
  // Base color from the texture, or magenta fallback if UVs are unavailable.
  vec3 baseColor = uHasTexture ? texture(uTexture, vTexCoord).rgb : uFallbackColor;
  baseColor = mix(baseColor, uBlendColor, uTextureBlend);

  vec3 normal = normalize(vWorldNormal);
  vec3 viewDirection = normalize(uCameraPosition - vWorldPosition);

  // Directional light.
  vec3 lightDirection = normalize(uDirLightDirection);
  float directionalDiffuse = max(dot(normal, lightDirection), 0.0);
  vec3 lighting = uAmbientColor * baseColor;
  lighting += uDirLightColor * baseColor * directionalDiffuse;
  lighting += blinnSpecular(normal, viewDirection, lightDirection,
                            uDirLightColor, 0.7);

  // Point light with inverse-square attenuation.
  vec3 toPoint = uPointLightPosition - vWorldPosition;
  float pointDistance = length(toPoint);
  vec3 pointDirection = toPoint / max(pointDistance, 0.0001);
  float pointDiffuse = max(dot(normal, pointDirection), 0.0);
  float pointAttenuation = 1.0 / (1.0 + 0.18 * pointDistance +
                                  0.12 * pointDistance * pointDistance);
  lighting += uPointLightColor * baseColor * pointDiffuse * pointAttenuation;
  lighting += blinnSpecular(normal, viewDirection, pointDirection,
                            uPointLightColor, 0.9) * pointAttenuation;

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
  lighting += uSpotLightColor * baseColor * spotDiffuse * spotAttenuation;
  lighting += blinnSpecular(normal, viewDirection, spotDirection,
                            uSpotLightColor, 1.0) * spotAttenuation;

  vec3 finalColor = lighting;

  if (uArtMode == 1) {
    float rim = pow(1.0 - max(dot(normal, viewDirection), 0.0), 3.0);
    finalColor = mix(finalColor, uUserColor * (1.2 + rim * 2.0), rim);
  } else if (uArtMode == 2) {
    float band = sin(vWorldPosition.y * 8.0 + vWorldPosition.x * 3.0 +
                     uTime * 1.8);
    vec3 bandColor = hsv2rgb(vec3(fract(band * 0.12 + uTime * 0.025), 0.85, 1.0));
    finalColor = mix(finalColor, bandColor, 0.58);
  } else if (uArtMode == 3) {
    float luminance = dot(finalColor, vec3(0.299, 0.587, 0.114));
    finalColor = luminance < 0.25 ? uUserColor : finalColor;
  }

  if (uParty > 0.5) {
    float pulse = 0.68 + 0.32 * sin(uTime * 5.0);
    vec3 partyColor = hsv2rgb(vec3(fract(uTime * 0.09), 0.75, 1.0));
    finalColor *= pulse;
    finalColor = mix(finalColor, finalColor + partyColor * 0.25, 0.45);
  }

  finalColor = pow(max(finalColor, vec3(0.0)), vec3(1.0 / 2.2));
  fragColor = vec4(finalColor, 1.0);
}
