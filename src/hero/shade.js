import * as THREE from 'three';
import { CONFIG, QUALITY } from './config.js';

/**
 * Shadows of the sun, without grain and without steps, however close one looks.
 *
 * The shadow map is drawn once (nothing in it moves). It keeps its depth picture, `tSun`, which the graphics card can compare
 * with by itself: every look at it gives a smooth mean of four dots. Nine looks make an exact, soft window of 5 x 5 dots.
 *
 * On computers a shadow gets softer the further away the thing is that throws it, as in nature: crisp at the foot of a wall,
 * blurred under a treetop. Such wide windows are not looked up dot by dot (that is where grain comes from) but in coarser
 * copies of the map, `tSunWide`, each half as fine as the one before. Mixing two of them gives every width in between.
 *  - A dot of a coarser copy stands for four dots with four depths. Taking their mean would invent things that are not there; so
 *    each dot takes one of them, and its neighbours the next: of any 2 x 2 dots one holds the nearest, one the second, third and
 *    furthest. The window of 5 x 5 dots gives all four the same weight, wherever it lies: what comes out is their true share.
 *  - Trees have copies of their own, in the upper half of the same picture: their soft dapples and the crisp shadow of a window sill can fall on the same spot of a wall.
 *  - `tSunFar` says for squares of about a metre how near to the sun the first solid thing in them is, and how near the trees are on
 *    average. From that and the depth of the surface follows how wide the window has to be; where nothing is far away one look is enough to know.
 * Far from the camera, where one pixel covers many dots, the coarser copies keep thin shadows from flickering.
 * On phones there is only the first map, with everything in it, and the window of 5 x 5 dots.
 *
 * Every material that the sun falls on carries this code, and Windows takes its time to prepare shaders. So each kind of look is written only once and
 * used in a loop; `LOOP` keeps that loop a loop. (Written out for every question it took four times as long, and with a loop but without `LOOP` thirty times.)
 */
export const TREES = 29; // layer of what goes into the map of the trees
const NEAR = 2.2, COPIES = 5; // blur of the window of 5 x 5 dots itself, in dots; number of coarser copies
const FAR = [1.25, 0.625]; // where the copy of the squares lies in the picture, in widths of the first copy
const SOFT = Boolean(QUALITY.softShadows), SIZE = QUALITY.shadowMapSize, HALF = SIZE / 2, SQUARES = SIZE === 4096 ? 64 : 96;
const f = (v) => { const s = String(Number(Number(v).toPrecision(9))); return /[.e]/.test(s) ? s : `${s}.0`; }, v2 = (v) => `vec2( ${v.map(f).join(', ')} )`;

/** Nine looks that make the window of 5 x 5 dots, in the picture `map`; PLACES first works out where they are. */
const look = (map, x, y) => `textureLod( ${map}, vec3( x.${x}, y.${y}, zx.${x} + zy.${y} ), 0.0 )`;
const nine = (map) => `( ${[['w0.y', 'x'], ['7.0', 'y'], ['w2.y', 'z']].map(([w, y]) => `${w} * ( w0.x * ${look(map, 'x', y)} + 7.0 * ${look(map, 'y', y)} + w2.x * ${look(map, 'z', y)} )`).join(' + ')} ) / 144.0`;
const PLACES = `at = clamp( at, 3.0, dots - 3.0 ); vec2 mid = floor( at + 0.5 ), k = at + 0.5 - mid, w0 = 4.0 - 3.0 * k, w2 = 1.0 + 3.0 * k;
		vec3 x = vec3( ( 3.0 - 2.0 * k.x ) / w0.x - 2.0, ( 3.0 + k.x ) / 7.0, k.x / w2.x + 2.0 ), y = vec3( ( 3.0 - 2.0 * k.y ) / w0.y - 2.0, ( 3.0 + k.y ) / 7.0, k.y / w2.y + 2.0 );
		vec3 zx = z + slope.x * ( x - k.x ), zy = slope.y * ( y - k.y ); x = ( x + from.x + mid.x - 0.5 ) * one.x; y = ( y + from.y + mid.y - 0.5 ) * one.y;`;
/** Always 1. But browsers on Windows tell their compiler to leave a loop alone when it holds a derivative; otherwise it tries for seconds to write out every round of it. */
const LOOP = '( dFdx( c.x ) > 0.0 ? 1.0 : 1.0 )';

/** Looks into the shadow map for every kind of shader; `c` = place in the map and depth. In a material with `lights: true` this comes with three.js' own shadow code. */
export const SUN_GLSL = /* glsl */`
#ifndef SUN_GLSL
#define SUN_GLSL
	uniform highp sampler2DShadow tSun;
	// Share of the sun that comes through a window of 5 x 5 dots. \`at\` and \`slope\` count in dots of this copy, \`from\` = its corner, \`one\` = 1 / size of the picture it lies in, \`dots\` = its width.
	float sunWindow( const in highp sampler2DShadow map, vec2 at, float z, vec2 slope, vec2 from, float dots, vec2 one ) {
		${PLACES}
		return ${nine('map')};
	}
	// The same with 3 x 3 dots and four looks, for leaves and people.
	float sunSmall( const in highp sampler2DShadow map, vec2 at, float z, float dots ) {
		vec2 mid = floor( at + 0.5 ), k = at + 0.5 - mid, w0 = 3.0 - 2.0 * k, w1 = 1.0 + 2.0 * k, a = ( mid + ( 2.0 - k ) / w0 - 1.5 ) / dots, b = ( mid + k / w1 + 0.5 ) / dots;
		return ( w0.y * ( w0.x * textureLod( map, vec3( a, z ), 0.0 ) + w1.x * textureLod( map, vec3( b.x, a.y, z ), 0.0 ) ) + w1.y * ( w0.x * textureLod( map, vec3( a.x, b.y, z ), 0.0 ) + w1.x * textureLod( map, vec3( b, z ), 0.0 ) ) ) / 16.0;
	}
${SOFT ? /* glsl */`	uniform highp sampler2DShadow tSunWide; // the coarser copies: of solid things in the lower half, of trees in the upper one
	const vec2 SUN_ONE = ${v2([1 / (1.5 * HALF), 1 / (2 * HALF)])};
	vec2 sunPlace( float dots ) { return vec2( dots < ${f(HALF)} ? ${f(HALF)} : 0.0, max( 0.0, ${f(HALF)} - 2.0 * dots ) ); } // where the copy that is this many dots wide lies in its half
	float sunTrees( vec3 c ) { return textureLod( tSunWide, vec3( clamp( c.xy, 0.002, 0.998 ) * vec2( ${f(2 / 3)}, 0.5 ) + vec2( 0.0, 0.5 ), c.z ), 0.0 ); }
	float sunLook( vec3 c ) { return textureLod( tSun, c, 0.0 ) * sunTrees( c ); }
	float sunLook4( vec3 c ) { return sunSmall( tSun, c.xy * ${f(SIZE)}, c.z, ${f(SIZE)} ) * sunTrees( c ); }
	float sunLookWide( vec3 c, int i ) { float dots = ${f(SIZE)} / float( 1 << i ); vec2 from = sunPlace( dots ); return sunWindow( tSunWide, c.xy * dots, c.z, vec2( 0.0 ), from, dots, SUN_ONE ) * sunWindow( tSunWide, c.xy * dots, c.z, vec2( 0.0 ), from + vec2( 0.0, ${f(HALF)} ), dots, SUN_ONE ); } // from copy i` : /* glsl */`	float sunLook( vec3 c ) { return textureLod( tSun, c, 0.0 ); }
	float sunLook4( vec3 c ) { return sunSmall( tSun, c.xy * ${f(SIZE)}, c.z, ${f(SIZE)} ); }`}
#endif`;

/** three.js copies the settings of every material: of these pictures there is only one each. */
const single = (t) => { t.clone = () => t; return t; };
/** A depth picture the graphics card compares with by itself, with a smooth mean of the four nearest dots. */
function comparable(width, height, type) { const t = new THREE.DepthTexture(width, height, type); t.compareFunction = THREE.LessEqualCompare; t.minFilter = t.magFilter = THREE.LinearFilter; return single(t); }

/** Call before any material is compiled. Returns the pictures and `refresh`, which draws the shadows. */
export function createSunShade({ renderer, sun }) {
  const nearest = { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter };
  const map = new THREE.WebGLRenderTarget(SIZE, SIZE, nearest); map.texture.name = 'Sun.shadowMap'; map.depthTexture = comparable(SIZE, SIZE, THREE.UnsignedIntType); sun.shadow.map = map; renderer.initRenderTarget(map);
  const uniforms = { tSun: { value: map.depthTexture } }; let copies, squares;
  if (SOFT) {
    copies = new THREE.WebGLRenderTarget(HALF * 1.5, HALF * 2, { format: THREE.RedFormat, ...nearest }); copies.depthTexture = comparable(HALF * 1.5, HALF * 2, THREE.UnsignedShortType); copies.scissorTest = true; renderer.initRenderTarget(copies); uniforms.tSunWide = { value: copies.depthTexture };
    squares = new THREE.WebGLRenderTarget(SQUARES * 2, SQUARES, { depthBuffer: false, ...nearest }); squares.scissorTest = true; squares.texture.isRenderTargetTexture = false; renderer.initRenderTarget(squares); uniforms.tSunFar = { value: single(squares.texture) };
    sun.layers.enable(TREES);
  }
  install(); const { ShaderLib: L, UniformsLib } = THREE;
  for (const u of [UniformsLib.lights, ...['standard', 'physical', 'lambert', 'phong', 'toon', 'shadow'].map((k) => L[k].uniforms)]) Object.assign(u, uniforms);
  if (!SOFT) return { uniforms, refresh: (draw) => draw(null), forget() {} };

  // ---- the coarser copies ----
  const scene = new THREE.Scene(), camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); quad.frustumCulled = false; scene.add(quad);
  const step = (name, body, more = {}) => new THREE.ShaderMaterial({
    name, uniforms: { src: { value: null }, corner: { value: new THREE.Vector2() }, n: { value: 2 } }, depthTest: false, depthWrite: false, toneMapped: false, ...more, vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `#include <packing>\nuniform highp sampler2D src; uniform vec2 corner; uniform int n; float at(ivec2 p) { return unpackRGBAToDepth(texelFetch(src, p, 0)); }\nvoid main() { ivec2 p = ivec2(gl_FragCoord.xy) - ivec2(corner); ${body} }`,
  });
  const halve = step('SunHalve', /* glsl */`
    ivec2 q = p * 2; vec4 z = vec4(at(q), at(q + ivec2(1, 0)), at(q + ivec2(0, 1)), at(q + ivec2(1, 1)));
    vec2 a = vec2(min(z.x, z.y), max(z.x, z.y)), b = vec2(min(z.z, z.w), max(z.z, z.w)), m = vec2(max(a.x, b.x), min(a.y, b.y)); int k = ((p.x & 1) * 2) ^ ((p.y & 1) * 3); // the four in order, and whose turn it is
    gl_FragColor = packDepthToRGBA(k == 0 ? min(a.x, b.x) : k == 1 ? min(m.x, m.y) : k == 2 ? max(m.x, m.y) : max(a.y, b.y));`);
  const first = step('SunFirst', 'float z = 1.0; for (int j = 0; j < n; j++) for (int i = 0; i < n; i++) z = min(z, at(p * n + ivec2(i, j))); gl_FragColor = packDepthToRGBA(z);');
  const mean = step('SunMean', 'float z = 0.0, k = 0.0; for (int j = 0; j < n; j++) for (int i = 0; i < n; i++) { float d = at(p * n + ivec2(i, j)); if (d < 0.9999) { z += d; k += 1.0; } } gl_FragColor = packDepthToRGBA(k > 0.0 ? z / k : 1.0);');
  const place = step('SunPlace', 'gl_FragDepth = at(p); gl_FragColor = vec4(0.0);', { depthTest: true, depthWrite: true, depthFunc: THREE.AlwaysDepth, colorWrite: false });

  let spare = [], sunWas = '';
  const target = (w) => { const t = new THREE.WebGLRenderTarget(w, w, { depthBuffer: false, ...nearest }); spare.push(t); return t; };
  function paint(material, from, to, { n = 2, corner = [0, 0], width = to.width } = {}) {
    const { src, corner: at, n: count } = material.uniforms; count.value = n; src.value = from.texture; at.value.fromArray(corner); quad.material = material;
    to.viewport.set(...corner, width, width); to.scissor.set(...corner, width, width); renderer.setRenderTarget(to); renderer.render(scene, camera); src.value = null;
  }
  /** What the shadow map shows now: coarser copies of it into the lower (solid things) or upper half (trees) of `tSunWide`, the squares into the left or right half of `tSunFar`. */
  function copy(trees) {
    const { autoUpdate, needsUpdate } = renderer.shadowMap, up = trees ? HALF : 0; renderer.shadowMap.autoUpdate = renderer.shadowMap.needsUpdate = false;
    let from = map; for (let i = 0; i < COPIES; i++) { const w = HALF >> i, to = target(w); paint(halve, from, to); paint(place, to, copies, { corner: [w < HALF ? HALF : 0, up + Math.max(0, HALF - 2 * w)], width: w }); from = to; }
    const quarter = target(SIZE / 4), whole = target(SQUARES), n = SIZE / 4 / SQUARES; paint(first, map, quarter, { n: 4 }); paint(first, quarter, whole, { n }); paint(place, whole, copies, { corner: [FAR[0] * HALF, up + FAR[1] * HALF], width: SQUARES });
    if (trees) paint(mean, map, quarter, { n: 4 }); paint(trees ? mean : first, quarter, squares, { n, corner: [trees ? SQUARES : 0, 0], width: SQUARES });
    for (const t of spare) t.dispose(); spare = []; Object.assign(renderer.shadowMap, { autoUpdate, needsUpdate });
  }
  /** `draw(layer)` draws the shadow map with what is on this layer, or with everything (null). `trees` = the parts of the forest; they are only drawn again when the sun has moved. */
  function refresh(draw, trees = []) {
    const before = renderer.getRenderTarget(), now = [...sun.shadow.camera.projectionMatrix.elements, ...sun.position.toArray(), ...sun.target.position.toArray()].join();
    if (now !== sunWas) { sunWas = now; for (const t of trees) { t.layers.enable(TREES); t.castShadow = true; } draw(TREES); copy(true); }
    for (const t of trees) t.castShadow = false; draw(null); copy(false); renderer.setRenderTarget(before);
  }
  return { uniforms, refresh, forget() { sunWas = ''; } }; // forget: the trees have to be drawn again too
}

/** Puts the look-up into three.js' own shaders, in place of its fixed-width filter. */
function install() {
  const C = THREE.ShaderChunk, change = (chunk, from, to) => { if (C[chunk].includes(from)) C[chunk] = C[chunk].replace(from, to); else console.warn(`Shadows may look coarse: three.js has a different ${chunk}.`); };
  const N = f(SQUARES);
  const soft = /* glsl */`
	uniform highp sampler2D tSunFar;
	// How much softer than the finest window has the shadow to be, in halvings of the map? \`side\`: 0 solid things, 1 trees; \`reach\` = blur per depth and \`most\` = widest blur, compared with the finest window; \`own\` = depth the surface itself covers in a square
	float sunLevel( vec3 c, vec2 slope, int side, float reach, float most, float own ) {
		vec2 at = clamp( c.xy * ${N}, 0.5, ${N} - 0.5 ) - 0.5, p = floor( at ), k = at - p; ivec4 a = min( ivec2( p ).xyxy + ivec4( 0, 0, 1, 1 ), ivec4( ${SQUARES - 1} ) ) + ivec4( side * ${SQUARES}, 0, side * ${SQUARES}, 0 );
		vec4 first = vec4( ${['xy', 'zy', 'xw', 'zw'].map((q) => `unpackRGBAToDepth( texelFetch( tSunFar, a.${q}, 0 ) )`).join(', ')} );
		vec4 level = log2( clamp( ( c.z - own - first + slope.x * ( ( p.x + vec4( 0.5, 1.5, 0.5, 1.5 ) ) / ${N} - c.x ) + slope.y * ( ( p.y + vec4( 0.5, 0.5, 1.5, 1.5 ) ) / ${N} - c.y ) ) * reach, 1.0, most ) );
		vec2 row = mix( level.xz, level.yw, k.x ); return mix( row.x, row.y, k.y );
	}
	float sunAt( float level, vec3 c, vec2 fall, float up ) { // looked up in the copy of this level, or in the two around it; \`up\`: where they begin in the picture, 0 solid things
		int first = int( level + 0.02 ); float part = level - float( first ), sunny = 0.0; int n = part < 0.02 ? 1 : 2;
		for ( int i = 0; i < n; i ++ ) {
			bool fine = first + i == 0; float dots = ${f(SIZE)} / float( 1 << ( first + i ) ), z = c.z, look; vec2 at = c.xy * dots, slope = fall / dots, from = fine ? vec2( 0.0 ) : sunPlace( dots ) + vec2( 0.0, up ), one = fine ? vec2( ${f(1 / SIZE)} ) : SUN_ONE;
		${PLACES}
			if ( fine ) look = ${nine('tSun')};
			else look = ${nine('tSunWide')};
			sunny += look * ( n == 1 ? 1.0 : i == 0 ? 1.0 - part : part ) * ${LOOP};
		}
		return sunny;
	}`;
  change('shadowmap_pars_fragment', '		varying vec4 vDirectionalShadowCoord', `${SUN_GLSL}\n		varying vec4 vDirectionalShadowCoord`);
  change('shadowmap_pars_fragment', '	float getShadow(', /* glsl */`	bool sunAsked = true;
#if NUM_DIR_LIGHT_SHADOWS > 0${SOFT ? soft : ''}
	// \`c\` = place in the shadow map and depth; packed: whole part = widest blur in parts of the map x 16384, fraction = blur per depth between a thing and its shadow (setSoftness).
	float sunComing( vec3 c, float packed, bool asked ) {
		vec3 dx = dFdx( c ), dy = dFdy( c ); float area = dx.x * dy.y - dx.y * dy.x, spread = fract( packed );
		vec2 slope = abs( area ) > 1e-13 ? vec2( dy.y * dx.z - dx.y * dy.z, dx.x * dy.z - dy.x * dx.z ) / area : vec2( 0.0 ); // how fast the surface itself falls away from the sun, or neighbouring dots would shade it
		slope *= min( 1.0, ${f(4 * CONFIG.shadows.softness)} / ( spread * max( length( slope ), 1e-6 ) ) );
		if ( ! asked ) return 1.0;
${SOFT ? /* glsl */`		float base = clamp( 0.5 * log2( max( abs( area ) * ${f(SIZE * SIZE / 6)}, 1.0 ) ), 0.0, ${f(COPIES)} ), steep = abs( slope.x ) + abs( slope.y ), own = steep * ${f(0.6 / SQUARES)}, keep = steep * ${f(1.3 / SIZE)}, level = base, reach = spread * ${f(SIZE / NEAR)}, most = floor( packed ) * ${f(SIZE / NEAR / 16384)};
		vec2 square = ( ${v2(FAR.map((v) => v * HALF))} + clamp( c.xy * ${N}, 0.5, ${N} - 0.5 ) ) * SUN_ONE; float leaves = 0.0; // the level for the trees
		if ( textureLod( tSunWide, vec3( square + vec2( 0.0, 0.5 ), c.z ), 0.0 ) < 1.0 ) leaves = 1.0 + clamp( max( base - 1.0, sunLevel( c, vec2( 0.0 ), 1, reach * 0.5, most * 0.5, 0.0 ) ), 0.0, ${f(COPIES - 1)} );
		if ( textureLod( tSunWide, vec3( square, c.z - 1.0 / reach - own ), 0.0 ) < 1.0 ) level = min( max( base, sunLevel( c, slope, 0, reach, most, own ) ), ${f(COPIES)} ); // something is far enough away for a softer shadow
		// Five questions. 0: how much do the trees let through? 1: the soft shadow \`far\`, of things further away than \`gap\`: a quarter of the way to the furthest thing, and never so near that the coarser
		// copies could take the surface itself for one. Things nearer than that take away their crisp share of it: 2: what the finest window sees with them, compared with 3: what it sees without them.
		// 4: where the two shadows meet no light gets in between them.
		bool soft = level >= base + 0.02; float least = keep * exp2( level + 1.0 ), gap = max( least, 0.25 * exp2( level ) / reach ), open = 1.0, far = 1.0, sunny = 0.0, beyond = 1.0, share = 1.0;
		for ( int n = leaves > 0.0 ? 0 : soft ? 1 : 2; n < 5; n ++ ) {
			float look = sunAt( n == 0 ? leaves : n == 1 || n == 4 ? level : base, vec3( c.xy, c.z - ( n == 0 ? 0.0 : n == 1 ? gap : n == 2 ? keep * ( exp2( base ) - 1.0 ) : n == 3 ? 1.15 * gap : least ) ), n == 0 ? vec2( 0.0 ) : slope, n == 0 ? ${f(HALF)} : 0.0 );
			if ( n == 0 ) { open = look; if ( open <= 0.0 ) break; if ( ! soft ) n = 1; }
			else if ( n == 1 ) { far = look; if ( far <= 0.0 ) break; }
			else if ( n == 2 ) { sunny = look; if ( ! soft || far >= 0.999 ) break; }
			else if ( n == 3 ) { beyond = look; sunny = far * min( 1.0, ( sunny + 0.002 * ( 1.0 - beyond ) ) / ( beyond + 0.002 ) ); if ( sunny <= 0.0 || gap <= least * 1.1 ) break; } // 0 of 0 counts as all
			else share = min( 1.0, look / far );
		}
		if ( sunny > 0.0 && far < 0.999 ) {
			sunny = min( sunny, far * share );
			// Inside the edge of a large shadow, the thing that throws it hides nearer ones from the map: if there are any around this spot, they shade it too.
			float blind = ( 1.0 - smoothstep( 0.0, 0.3, beyond ) ) * ( 1.0 - smoothstep( 0.45, 0.7, far ) ); vec2 seen = vec2( 0.02 ); int looks = blind > 0.0 ? 8 : 0;
			for ( int i = 0; i < looks; i ++ ) {
				float turn = float( i ) * 0.7854 + 0.2; vec2 d = vec2( cos( turn ), sin( turn ) ) * exp2( level ) * ( ( i & 1 ) == 0 ? ${f(1.1 / SIZE)} : ${f(2.25 / SIZE)} ); vec3 p = vec3( c.xy + d, c.z + dot( slope, d ) );
				seen += vec2( textureLod( tSun, p - vec3( 0.0, 0.0, 2.5 * keep ), 0.0 ), textureLod( tSun, p - vec3( 0.0, 0.0, 1.15 * gap ), 0.0 ) ) * ${LOOP};
			}
			sunny *= mix( 1.0, smoothstep( 0.6, 0.95, min( share, seen.x / seen.y ) ), blind );
		}
		return sunny * open;` : `		return sunWindow( tSun, c.xy * ${f(SIZE)}, c.z, slope * ${f(1 / SIZE)}, vec2( 0.0 ), ${f(SIZE)}, vec2( ${f(1 / SIZE)} ) );`}
	}
#else
	float sunComing( vec3 c, float packed, bool asked ) { return 1.0; }
#endif

	float getShadow(`);
  change('shadowmap_pars_fragment', 'bool frustumTest = inFrustum && shadowCoord.z <= 1.0;', `return mix( 1.0, sunComing( shadowCoord.xyz, shadowRadius, sunAsked && inFrustum && shadowCoord.z <= 1.0 ), shadowIntensity );
		bool frustumTest = false;`);
  // The shadow is only looked up where the sun can reach: the far side of a thing is dark without it, and so is what a recipe has put in the
  // shade already. Materials that light shines through (leaves, curtains) say so with `#define LIGHT_THROUGH`: for them the sun counts from behind too.
  change('lights_fragment_begin', 'directionalLightShadow = directionalLightShadows[ i ];', `directionalLightShadow = directionalLightShadows[ i ];
		#if defined( LIGHT_THROUGH )
			sunAsked = directLight.color.g > 0.0;
		#elif defined( USE_CLEARCOAT )
			sunAsked = directLight.color.g > 0.0 && max( dot( geometryNormal, directLight.direction ), dot( geometryClearcoatNormal, directLight.direction ) ) > 0.0;
		#else
			sunAsked = directLight.color.g > 0.0 && dot( geometryNormal, directLight.direction ) > 0.0;
		#endif
		if ( ! sunAsked ) directLight.color = vec3( 0.0 );`);
}
