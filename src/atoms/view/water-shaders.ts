/**
 * All the water is one surface. First every piece adds itself to a small image, the field, as
 * `exp(SHARPNESS * height)`: the logarithm of the sum is a height where pieces that touch melt
 * into each other. It is above 0 where there is water, and its slope is the way the surface looks.
 * `ONE` is how a sum of 1, the outline, is written in the field.
 */
export const SHARPNESS = 14;

/** A piece is a line with a radius at each end. `joins` is 0 at an end that is round. */
export const FIELD_VERTEX = /* glsl */ `
  attribute vec4 ends;
  attribute vec4 sizes;
  uniform vec2 halfRoom;
  varying vec2 vAt;
  varying vec4 vSizes;
  varying float vLength;
  void main() {
    vec2 a = ends.xy;
    vec2 along = ends.zw - a;
    vLength = length(along);
    along = vLength > 1e-5 ? along / vLength : vec2(1.0, 0.0);
    vec2 across = vec2(-along.y, along.x);
    float radius = max(sizes.x, sizes.y);
    // Beyond this what it adds is less than CUT.
    float margin = sqrt(radius * radius + 2.0 * radius * 5.0 / SHARPNESS);
    vAt = vec2(position.x > 0.0 ? vLength + margin : -margin, position.y * 2.0 * margin);
    vSizes = sizes;
    gl_Position = vec4((a + along * vAt.x + across * vAt.y) / halfRoom, 0.0, 1.0);
  }
`;

export const FIELD_FRAGMENT = /* glsl */ `
  varying vec2 vAt;
  varying vec4 vSizes;
  varying float vLength;
  const float CUT = 0.0067;
  void main() {
    float along = vAt.x;
    float share = clamp(along / max(vLength, 1e-5), 0.0, 1.0);
    float radius = mix(vSizes.x, vSizes.y, share);
    float weight = 1.0;
    float past = 0.0;
    // Where two pieces join, one fades in as the other fades out: added up they are always one.
    if (vSizes.z > 0.0) weight = smoothstep(-vSizes.z, vSizes.z, along);
    else past = max(0.0, -along);
    if (vSizes.w > 0.0) weight -= smoothstep(-vSizes.w, vSizes.w, along - vLength);
    else past = max(past, along - vLength);
    float height = (radius * radius - vAt.y * vAt.y - past * past) / (2.0 * radius);
    gl_FragColor = vec4(ONE * max(0.0, exp(SHARPNESS * height) - CUT) * max(0.0, weight), 0.0, 0.0, 1.0);
  }
`;

export const WATER_VERTEX = /* glsl */ `
  uniform vec4 bounds;
  varying vec2 vAt;
  void main() {
    vAt = mix(bounds.xy, bounds.zw, position.xy + 0.5);
    gl_Position = projectionMatrix * viewMatrix * vec4(vAt, 0.0, 1.0);
  }
`;

export const WATER_FRAGMENT = /* glsl */ `
  uniform sampler2D field;
  uniform vec2 fieldSize;
  uniform vec2 halfRoom;
  uniform float pixel;
  uniform vec4 flame;
  varying vec2 vAt;

  const vec2 LIGHT = vec2(-0.5, 0.75);

  /** Without the steps that the few pixels of the field would leave on the outline. */
  float smoothField(vec2 at) {
    vec2 p = at * fieldSize - 0.5;
    vec2 f = fract(p);
    p -= f;
    vec2 f2 = f * f;
    vec2 f3 = f2 * f;
    vec2 w0 = (1.0 - f) * (1.0 - f) * (1.0 - f) / 6.0;
    vec2 w1 = (4.0 - 6.0 * f2 + 3.0 * f3) / 6.0;
    vec2 w3 = f3 / 6.0;
    vec2 w2 = 1.0 - w0 - w1 - w3;
    vec2 g0 = w0 + w1;
    vec2 g1 = w2 + w3;
    vec2 a = (p - 0.5 + w1 / g0) / fieldSize;
    vec2 b = (p + 1.5 + w3 / g1) / fieldSize;
    return g0.y * (g0.x * texture2D(field, a).r + g1.x * texture2D(field, vec2(b.x, a.y)).r)
      + g1.y * (g0.x * texture2D(field, vec2(a.x, b.y)).r + g1.x * texture2D(field, b).r);
  }

  float heightOf(float sum) { return log(max(sum / ONE, 1e-4)) / SHARPNESS; }

  /** A bright window up on the left, a bright ceiling, a dark floor, and a tall lamp that also shows in a thread that falls. */
  vec3 surroundings(vec3 way) {
    vec3 color = mix(vec3(0.16, 0.36, 0.50), vec3(0.80, 0.93, 1.0), smoothstep(-0.5, 0.95, way.y));
    vec2 window = abs(way.xy - vec2(-0.52, 0.62)) - vec2(0.2, 0.17);
    float lamp = (1.0 - smoothstep(0.03, 0.16, abs(way.x + 0.6))) * smoothstep(-0.75, -0.2, way.y) * (1.0 - smoothstep(0.3, 0.6, way.y))
      * smoothstep(0.0, 0.3, way.z);
    return color + 1.6 * (1.0 - smoothstep(-0.05, 0.07, max(window.x, window.y))) + 2.6 * lamp;
  }

  void main() {
    vec2 at = 0.5 + 0.5 * vAt / halfRoom;
    float height = heightOf(smoothField(at));
    float cover = smoothstep(-0.75 * pixel, 0.75 * pixel, height);
    if (cover <= 0.0) discard;

    vec2 texel = 1.0 / fieldSize;
    vec2 slope = vec2(
      heightOf(texture2D(field, at + vec2(texel.x, 0.0)).r) - heightOf(texture2D(field, at - vec2(texel.x, 0.0)).r),
      heightOf(texture2D(field, at + vec2(0.0, texel.y)).r) - heightOf(texture2D(field, at - vec2(0.0, texel.y)).r)
    ) * fieldSize / (4.0 * halfRoom);
    float steep = length(slope);
    slope *= min(1.0, 0.97 / max(steep, 1e-4));
    steep = min(steep, 0.97);
    vec3 normal = vec3(-slope, sqrt(1.0 - steep * steep));
    float depth = sqrt(max(height, 0.0));

    // The rim of water is dark on the side of the light and bright on the other, where it gathers.
    float side = dot(normal.xy, normalize(LIGHT));
    float gathers = pow(max(0.0, -side), 2.0) * smoothstep(0.35, 0.9, steep);
    float shadow = smoothstep(0.5, 1.0, steep) * (0.34 + 0.2 * side);

    // What is behind shows through the middle. Towards the rim there is more water in the way.
    vec3 color = mix(vec3(0.46, 0.74, 0.90), vec3(0.24, 0.52, 0.72), smoothstep(0.2, 0.95, steep));
    float opacity = mix(0.26 + 0.35 * min(1.0, depth), 0.86, smoothstep(0.15, 0.95, steep));
    color *= 1.0 - shadow;
    color += vec3(0.62, 0.86, 1.0) * gathers * 0.75;

    vec3 mirrored = surroundings(vec3(2.0 * normal.z * normal.xy, 2.0 * normal.z * normal.z - 1.0));
    float shine = 0.09 + 0.7 * pow(1.0 - normal.z, 3.0);
    color = mix(color, mirrored, shine);

    float glint = pow(max(0.0, dot(normal, normalize(vec3(LIGHT, 1.05)))), 70.0);
    color += glint * 1.1;
    opacity = max(opacity, min(1.0, glint * 1.5));

    // The flame shows in the water that passes by.
    vec2 toFlame = flame.xy - vAt;
    float near = flame.z / (1.0 + dot(toFlame, toFlame) * 0.7);
    color += vec3(1.0, 0.56, 0.2) * near * (0.12 + max(0.0, dot(normal.xy, normalize(toFlame + 1e-4))));

    opacity *= cover;
    gl_FragColor = vec4(min(color, vec3(1.0)) * opacity, opacity);
  }
`;
