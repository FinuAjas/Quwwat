import * as THREE from 'three';
import { CONFIG, QUALITY } from './config.js';
import { texture } from './assets.js';
import { LIVE } from './prefetch.js';
import { SQUEEZE } from './post.js';

const SKY = CONFIG.sky.path ?? `${LIVE}sky/`;

/**
 * Outdoor lighting:
 *  - the sun: a directional light with soft shadows (fitted to the site once the model is loaded)
 *  - the sky: ray-marched clouds, computed offline (tools/live3d), used as the visible background and, pre-filtered, as
 *    the light and reflections on everything, so glass, water and car paint mirror the same clouds the visitor sees
 *  - haze that thins with height and glows towards the sun
 * `ready` resolves once the sky pictures have arrived and the light from them has been worked out.
 */
export function setupLighting(scene, renderer) {
  installAtmosphere(); // must run before any material is compiled
  if (QUALITY.shadows) installSunCheck();
  if (QUALITY.shadows && QUALITY.softShadows) installSoftShadows();
  const center = new THREE.Vector3().fromArray(CONFIG.siteCenter);

  const s = CONFIG.sun;
  const sun = new THREE.DirectionalLight(colour(s.color), s.intensity);
  sun.name = 'Sun';
  sun.position.copy(center).add(new THREE.Vector3().fromArray(s.position));
  sun.target.position.copy(center);
  if (QUALITY.shadows) {
    sun.castShadow = true;
    const mapSize = Math.min(QUALITY.shadowMapSize, renderer.capabilities.maxTextureSize);
    sun.shadow.mapSize.set(mapSize, mapSize);
    const e = s.shadowExtent;
    Object.assign(sun.shadow.camera, { left: -e, right: e, top: e, bottom: -e, near: 20, far: s.shadowFar });
    sun.shadow.bias = -0.0003;
    sun.shadow.normalBias = 0.35;
    setSoftness(sun);
  }
  scene.add(sun, sun.target);
  const sunDir = new THREE.Vector3().fromArray(s.position).normalize();

  const sky = createSky(sunDir);
  scene.add(sky.dome);
  scene.fog = new THREE.Fog(0xffffff, 0, 0); // switches the haze on; its distances are not used, its colour darkens the outside (see installAtmosphere)

  /** Light and reflections from the sky, pre-filtered for every roughness. */
  function bakeEnvironment() {
    const envScene = new THREE.Scene();
    envScene.add(sky.environment);
    const pmrem = new THREE.PMREMGenerator(renderer);
    const old = scene.environment;
    scene.environment = pmrem.fromScene(envScene, 0, 0.1, 10).texture;
    old?.dispose();
    pmrem.dispose();
  }
  bakeEnvironment();
  const ready = sky.load().then((loaded) => { if (loaded) bakeEnvironment(); });

  /**
   * Tighten the shadow camera around the given objects (in light space) so the whole shadow map
   * is spent on the site instead of on empty forest. Call once after the model is added.
   */
  function fitShadows(objects, margin = 22) {
    if (!sun.castShadow) return;
    const box = new THREE.Box3();
    objects.filter(Boolean).forEach((o) => box.expandByObject(o));
    if (box.isEmpty()) return;
    box.expandByScalar(margin);
    sun.updateMatrixWorld(); sun.target.updateMatrixWorld();
    const cam = sun.shadow.camera;
    const view = new THREE.Matrix4().lookAt(sun.position, sun.target.position, cam.up).setPosition(sun.position).invert();
    const p = new THREE.Vector3(), b = new THREE.Box3();
    for (let i = 0; i < 8; i++) {
      p.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).applyMatrix4(view);
      b.expandByPoint(p);
    }
    cam.left = b.min.x; cam.right = b.max.x; cam.bottom = b.min.y; cam.top = b.max.y;
    cam.near = Math.max(1, -b.max.z - 260); // keep tall trees between the sun and the site as casters
    cam.far = -b.min.z + 40;
    cam.updateProjectionMatrix();
    const texel = Math.max(b.max.x - b.min.x, b.max.y - b.min.y) / sun.shadow.mapSize.x;
    sun.shadow.normalBias = THREE.MathUtils.clamp(texel * 4, 0.12, 0.5);
    setSoftness(sun);
    renderer.shadowMap.needsUpdate = true;
    return { width: b.max.x - b.min.x, height: b.max.y - b.min.y, texel };
  }

  return { sun, sunDir, sky, ready, fitShadows };
}

/** A colour given as 0xrrggbb, or as linear [r, g, b] (which may go above 1). */
export const colour = (c) => (Array.isArray(c) ? new THREE.Color().setRGB(...c) : new THREE.Color(c));

/**
 * The sky. Two pictures, both the full circle of compass bearings wide (left edge = north): `sky-dome` covers horizon to
 * zenith at low resolution, `sky-horizon` is a sharp strip from 1 degree below the horizon to 24 above (or CONFIG.sky.strip). Brightness is
 * stored as a cube root (1 = 36), so the dark blue and the bright cloud edges both keep fine steps.
 * What cars, windows and water mirror is a third picture, `around`: the full panorama seen from the middle of the site,
 * with the buildings and trees in it.
 * Until they arrive it is a plain gradient with a glow around the sun.
 */
function createSky(sunDir) {
  const [low, high] = (CONFIG.sky.strip ?? [-1, 24]).map((v) => v.toFixed(1)); // elevations between which `sky-horizon` lies
  const k = CONFIG.sky, sun = colour(CONFIG.sun.color).multiplyScalar(CONFIG.sun.intensity);
  const uniforms = {
    top: { value: colour(k.top) }, horizon: { value: colour(k.horizon) }, ground: { value: colour(k.ground) },
    gain: { value: k.gain }, sunDir: { value: sunDir.clone() }, sun: { value: sun },
    tDome: { value: null }, tHorizon: { value: null }, tAround: { value: null }, unit: { value: CONFIG.unit },
  };
  const material = (environment) => new THREE.ShaderMaterial({
    name: environment ? 'SkyLight' : 'Sky', side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false, uniforms,
    defines: environment ? { ENVIRONMENT: '' } : {},
    vertexShader: /* glsl */`
      varying vec3 vDir;
      void main() { vDir = position; gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0); gl_Position.z = gl_Position.w * 0.999999; }`,
    fragmentShader: /* glsl */`
      uniform vec3 top, horizon, ground, sunDir, sun; uniform float gain, unit; uniform sampler2D tDome, tHorizon, tAround; varying vec3 vDir;
      vec3 decode(vec4 c) { return c.rgb * c.rgb * c.rgb * 36.0; }
      void main() {
        vec3 d = normalize(vDir); float el = degrees(asin(clamp(d.y, -1.0, 1.0))), s = max(dot(d, sunDir), 0.0);
        #if defined( ENVIRONMENT ) && defined( AROUND )
          gl_FragColor = vec4(decode(textureLod(tAround, vec2(atan(d.x, -d.z) / 6.2831853, clamp(0.5 - el / 180.0, 0.002, 0.998)), 0.0)) * unit, 1.0); return;
        #endif
        #ifdef PICTURE
          float u = atan(d.x, -d.z) / 6.2831853;
          vec3 c = decode(textureLod(tDome, vec2(u, clamp(1.0 - el / 90.0, 0.002, 0.998)), 0.0));
          #ifndef ENVIRONMENT
            vec3 low = decode(textureLod(tHorizon, vec2(u, clamp((${high} - el) / (${high} - (${low})), 0.004, 0.99)), 0.0));
            c = mix(low, c, smoothstep(${high} - 6.0, ${high} - 1.0, el));
          #endif
        #else
          vec3 c = mix(horizon, top, pow(smoothstep(0.0, 0.6, d.y), 0.8)) + sun * (pow(s, 48.0) * 0.2 + pow(s, 6.0) * 0.05);
        #endif
        c *= gain;
        #ifdef ENVIRONMENT
          c = mix(ground, c, smoothstep(-0.06, 0.02, d.y)); // light from below: the sunlit land
        #else
          c += sun * 14.0 * smoothstep(0.99992, 0.99998, s); // the sun itself
          ${CONFIG.sky.halo ? 'c += sun * (0.9 * pow(max(s, 0.0), 2600.0) + 0.16 * pow(max(s, 0.0), 260.0)); // its glow, where there is no bloom' : ''}
        #endif
        gl_FragColor = vec4(c, 1.0);
        #ifndef ENVIRONMENT
          ${SQUEEZE}
        #endif
      }`,
  });
  const sphere = new THREE.SphereGeometry(1, 48, 24);
  const dome = new THREE.Mesh(sphere, material(false)), environment = new THREE.Mesh(sphere, material(true));
  dome.name = 'Sky';
  dome.renderOrder = 1000; // last of the solid things: only the pixels nothing else covers are computed
  dome.frustumCulled = environment.frustumCulled = false;

  async function load() {
    try {
      const [a, b, around] = await Promise.all(['sky-dome.webp', CONFIG.sky.band ?? 'sky-horizon.webp', 'around.webp'].map((f) => texture(SKY + f, { generateMipmaps: false, minFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping }).ready));
      uniforms.tDome.value = a; uniforms.tHorizon.value = b; uniforms.tAround.value = around;
      environment.material.defines.AROUND = '';
      for (const m of [dome.material, environment.material]) { m.defines.PICTURE = ''; m.needsUpdate = true; }
      return true;
    } catch (err) { console.warn('The sky pictures could not be loaded; using a plain gradient', err); return false; }
  }
  return { dome, environment, uniforms, load };
}

/**
 * The sun's shadow is only looked up where the sun can reach: the far side of a thing is dark without it, and so is what a recipe
 * has put in the shade already. That saves a good part of the work, above all in rooms. The four pixels of a 2 x 2 block decide
 * together (`sunAsked`), because the soft filters below compare neighbours. Materials that light shines through (leaves, curtains)
 * say so with `#define LIGHT_THROUGH`: for them the sun counts from behind too.
 */
function installSunCheck() {
  const C = THREE.ShaderChunk, change = (chunk, from, to) => { if (C[chunk].includes(from)) C[chunk] = C[chunk].replace(from, to); else console.warn(`Shadows are looked up everywhere: three.js has a different ${chunk}.`); };
  change('shadowmap_pars_fragment', '	float texture2DCompare(', /* glsl */`	bool sunAsked = true;
	bool towardsSun( vec3 color, float facing ) {
		float yes = facing > 0.0 && color.g > 0.0 ? 1.0 : 0.0; vec2 s = mod( floor( gl_FragCoord.xy ), 2.0 ) * 2.0 - 1.0;
		return dFdy( dFdx( yes * s.x ) * s.y ) + dFdx( dFdy( yes * s.y ) * s.x ) > 0.0; // the sum over the block, whichever way a graphics card compares pixels
	}

	float texture2DCompare(`);
  change('shadowmap_pars_fragment', 'unpackRGBAToDepth( texture2D( depths, uv ) )', 'unpackRGBAToDepth( textureLod( depths, uv, 0.0 ) )'); // says that it needs no comparison with neighbours, so it can be skipped
  if (!QUALITY.softShadows) change('shadowmap_pars_fragment', 'bool frustumTest = inFrustum', 'bool frustumTest = sunAsked && inFrustum');
  change('lights_fragment_begin', 'directionalLightShadow = directionalLightShadows[ i ];', `directionalLightShadow = directionalLightShadows[ i ];
		#if defined( LIGHT_THROUGH )
			sunAsked = towardsSun( directLight.color, 1.0 );
		#elif defined( USE_CLEARCOAT )
			sunAsked = towardsSun( directLight.color, max( dot( geometryNormal, directLight.direction ), dot( geometryClearcoatNormal, directLight.direction ) ) );
		#else
			sunAsked = towardsSun( directLight.color, dot( geometryNormal, directLight.direction ) );
		#endif
		if ( ! sunAsked ) directLight.color = vec3( 0.0 );`);
}

/**
 * Distance-based soft shadows (PCSS): for each lit point, find the average depth of whatever blocks the sun
 * nearby, then blur the shadow edge in proportion to the gap between blocker and receiver — crisp under a
 * car or at the foot of a wall, soft where a treetop's shadow lands far below.
 * Replaces the fixed-width filter inside three.js' getShadow() for directional and spot lights. Places in full sun or full shade
 * stop after the search for blockers; only the half shade in between is worked out further. All comparisons with neighbouring
 * pixels stand outside of the branches: inside them, graphics drivers would work out both sides.
 * The widest blur and the softness arrive packed in the light's `shadow.radius` (see setSoftness). QUALITY.softShadows = how much is looked at:
 * `shared` (the usual way): [half the side of the wide grid that looks for blockers, of the fine one, radius of the filter in dots of the map before it skips some];
 * `steady` (CONFIG.shadows.steady): [points that look for blockers, points of the filter].
 */
function installSoftShadows() {
  const chunk = THREE.ShaderChunk.shadowmap_pars_fragment;
  const fnHook = '	float getShadow(', bodyHook = 'bool frustumTest = inFrustum && shadowCoord.z <= 1.0;';
  if (!chunk.includes(fnHook) || !chunk.includes(bodyHook)) {
    console.warn('Distance-based soft shadows are off: this three.js version has a different shadow shader.');
    return;
  }
  const cells = /* glsl */`// The pixels of a 2 x 2 block share what they find: three or four times the samples, far less grain. A graphics card works out
	// differences between pixels either for each pixel or once per block, from three of the four. cell.z = 1: for each pixel;
	// cell.xy = place in the block, counted from the corner the card measures from.
	vec3 softCell() {
		vec2 c = mod( floor( gl_FragCoord.xy ), 2.0 );
		float corner = c.x * c.y, dx = dFdx( corner ), dy = dFdy( corner );
		return abs( dFdy( dx ) ) > 0.5 ? vec3( c, 1.0 ) : vec3( abs( c - abs( vec2( dy, dx ) ) ), 0.0 );
	}
	vec2 softShare( vec2 v, vec3 cell ) {
		vec2 three = ( abs( dFdx( v * ( 1.0 - cell.x ) ) ) + abs( dFdx( v * cell.x ) ) + abs( dFdy( v * cell.y ) ) ) / 3.0;
		vec2 four = v + dFdx( v ) * dFdx( cell.x ) * ( 0.5 - cell.x );
		four += dFdy( four ) * dFdy( cell.y ) * ( 0.5 - cell.y );
		return mix( three, four, cell.z );
	}`;
  const shared = ([around, close, reach], width = 2 * Math.ceil(2 * reach) + 2) => /* glsl */`
	${cells}
	// Every pixel looks at the same dots of the shadow map, a grid that is fixed to the map, and gives each a weight that changes smoothly with its
	// distance. So neither the dots nor the grid show up on a plain wall, nothing is grainy, and nothing crawls when the camera moves.
	float softShadow( sampler2D map, vec2 mapSize, float packed, vec3 coord, bool asked ) {
		float maxR = floor( packed ) / 16384.0 * mapSize.x, spread = fract( packed ) * mapSize.x; // in dots of the map: the widest blur, and the blur per unit of depth between blocker and receiver
		vec3 cell = softCell(), dx = dFdx( coord ), dy = dFdy( coord ); int own = int( cell.x + 2.0 * cell.y ), n = cell.z > 0.5 ? 4 : 3; // the pixels of a block share the dots
		vec2 at = coord.xy * mapSize - 0.5, last = mapSize - 1.0, mean = softShare( at, cell ), off = abs( mean - at ); float z = softShare( coord.zz, cell ).x;
		if ( max( off.x, off.y ) < 12.0 ) at = mean; else z = coord.z; // and they look from one place, except across the outline of a thing
		// Depth slope of the surface being shaded, so a wide filter on a hillside does not shadow itself.
		float det = dx.x * dy.y - dx.y * dy.x;
		vec2 slope = abs( det ) > 1e-12 ? vec2( dy.y * dx.z - dx.y * dy.z, dx.x * dy.z - dy.x * dx.z ) / det : vec2( 0.0 );
		// at most as steep as a surface that the sun meets at 14 degrees: facets of round things can lie along the rays, and with their endless slope they would see no shadow at all
		slope *= min( 1.0, 2.5 / max( length( slope ), 1e-6 ) ) / mapSize;
		// room for the steps of the shadow map on surfaces the sun only grazes: they must not shade themselves
		float margin = 0.0004 + abs( slope.x ) + abs( slope.y ), pixel = min( sqrt( max( dot( dx.xy, dx.xy ), dot( dy.xy, dy.xy ) ) ) * mapSize.x, 12.0 );
		// what stands between this place and the sun: a wide grid, and a fine one in the middle for thin things close by. Only what lies inside the sun's cone counts
		vec3 found = vec3( 0.0 );
		if ( asked ) for ( int pass = 0; pass < 2; pass ++ ) {
			float gap = pass > 0 ? 1.0 : max( 1.0, floor( maxR * ${(0.6 / (around - 1)).toFixed(4)} ) ), far = gap * ( pass > 0 ? ${(close - 1).toFixed(1)} : ${(around - 1).toFixed(1)} ); vec2 first = floor( at / gap );
			for ( int i = own, side = pass > 0 ? ${2 * close} : ${2 * around}; i < side * side; i += n ) {
				vec2 spot = ( first + vec2( float( i % side ), float( i / side ) ) - float( side / 2 - 1 ) ) * gap, o = spot - at; float w = clamp( ( far - length( o ) ) / gap , 0.0, 1.0 );
				if ( w <= 0.0 ) continue;
				float above = z + clamp( dot( slope, o ), -0.02, 0.02 ) - margin - unpackRGBAToDepth( texelFetch( map, ivec2( clamp( spot, vec2( 0.0 ), last ) ), 0 ) );
				if ( above > 0.0 ) { w *= clamp( above * spread - length( o ) + 1.5, 0.0, 1.0 ); found.xy += w * vec2( 1.0, above ); } else found.z += w;
			}
		}
		found.xy = softShare( found.xy, cell ); found.z = softShare( found.zz, cell ).x;
		vec2 lit = vec2( 0.0, 1.0 );
		if ( found.x > 1e-4 ) {
			float radius = clamp( found.y / found.x * spread, 2.2, maxR ); // narrower than about two dots of the map on either side, the dots themselves would show as steps
			if ( found.z > 1e-4 || radius > maxR * 0.6 ) { // otherwise everything near is blocked: full shade, no need to look closer
				// for a wide blur every second, fourth, … dot; the dots that the next wider grid leaves out fade away before it takes over
				radius = max( radius * 1.22, pixel * 1.4 ); float level = max( 0.0, log2( radius / ${reach.toFixed(2)} ) ), gap = exp2( floor( level ) ), fade = 1.0 - fract( level ); vec2 first = floor( at / gap ); lit = vec2( 0.0 );
				for ( int i = own; i < ${width * width}; i += n ) {
					vec2 k = first + vec2( float( i % ${width} ), float( i / ${width} ) ) - ${(width / 2 - 1).toFixed(1)}, spot = k * gap, o = spot - at; float w = 1.0 - dot( o, o ) / ( radius * radius );
					if ( w <= 0.0 ) continue;
					vec2 odd = mod( k, 2.0 ); if ( odd.x + odd.y > 0.5 ) w *= fade;
					lit += w * vec2( step( z + clamp( dot( slope, o ), -0.02, 0.02 ) - margin + 0.0004, unpackRGBAToDepth( texelFetch( map, ivec2( clamp( spot, vec2( 0.0 ), last ) ), 0 ) ) ), 1.0 );
				}
			}
		} else lit.x = 1.0;
		lit = softShare( lit, cell );
		return clamp( lit.x / max( lit.y, 1e-4 ), 0.0, 1.0 );
	}

`;
  // Optional (CONFIG.shadows.steady), tuned for crisp shadows seen from close by (Good Hope): the four pixels of a block each take every
  // fourth point of one large pattern and all get the same mean, on graphics chips with coarse as well as with fine derivatives.
  const steady = ([blockers, taps]) => /* glsl */`
	vec2 softTeam( vec2 v ) { // mean of a value over the 2 x 2 pixels
		vec2 s = mod( floor( gl_FragCoord.xy ), 2.0 ) * 2.0 - 1.0;
		return ( dFdy( dFdx( v * s.x ) * s.y ) + dFdx( dFdy( v * s.y ) * s.x ) ) * 0.125;
	}
	${cells}
	float softNoise( vec2 p ) { return fract( 52.9829189 * fract( dot( p, vec2( 0.06711056, 0.00583715 ) ) ) ); }
	vec2 softDisk( int i, float count, float turn ) {
		float a = float( i ) * 2.39996323 + turn;
		return vec2( cos( a ), sin( a ) ) * sqrt( ( float( i ) + 0.5 ) / count );
	}
	float softShadow( sampler2D map, vec2 mapSize, float packed, vec3 coord, bool asked ) {
		float maxR = floor( packed ) / 16384.0; // widest blur, in shadow-map UV
		float spread = fract( packed );           // UV of blur per unit of depth between blocker and receiver
		float texel = 1.0 / mapSize.x;
		vec2 team = mod( floor( gl_FragCoord.xy ), 2.0 ); int own = int( team.x + 2.0 * team.y ); float turn = softNoise( floor( gl_FragCoord.xy * 0.5 ) ) * 0.12; // from block to block it turns only a little: neighbours then make the same small error, which shows as a smooth change instead of grain
		// Depth slope of the surface being shaded, so a wide filter on a hillside does not shadow itself.
		vec3 dx = dFdx( coord ), dy = dFdy( coord );
		float det = dx.x * dy.y - dx.y * dy.x;
		vec2 slope = abs( det ) > 1e-12 ? vec2( dy.y * dx.z - dx.y * dy.z, dx.x * dy.z - dy.x * dx.z ) / det : vec2( 0.0 );
		float sum = 0.0, hits = 0.0;
		if ( asked ) for ( int i = 0; i < ${blockers}; i ++ ) {
			vec2 o = softDisk( i * 4 + own, ${blockers * 4}.0, turn ) * maxR * 0.6;
			float d = unpackRGBAToDepth( textureLod( map, coord.xy + o, 0.0 ) ); // explicit LOD: no screen-space gradients inside a loop
			float ref = coord.z + clamp( dot( slope, o ), -0.004, 0.004 );
			if ( d < ref - ${(CONFIG.shadows.gap ?? 0.0004).toFixed(6)} ) { sum += d; hits += 1.0; }
		}
		vec2 lit = vec2( 1.0 ); float radius = texel, slit = 0.0; vec2 team2 = softTeam( vec2( sum, hits ) ); sum = team2.x; hits = team2.y; // lit = the sun that comes through, out of how much
		vec3 cell = softCell(), mid = coord + dx * ( 0.5 - team.x ) + dy * ( 0.5 - team.y ); // the middle of the four pixels
		bool blocked = hits > 0.01, crisp = false, all = false;
		bool wide = softTeam( vec2( max( dot( dx.xy, dx.xy ), dot( dy.xy, dy.xy ) ) ) ).x > texel * texel * 6.0; // far away one pixel covers many dots of the map: the points are spread over all of it, or thin stripes of shade turn into a flickering pattern
		if ( blocked ) { lit.x = 0.0; radius = clamp( ( mid.z - sum / hits ) * spread, texel * 2.2, maxR ); crisp = radius < texel * 2.3 && ! wide; all = ! crisp && hits > ${blockers}.0 - 0.01 && radius <= maxR * 0.6; }
		// everything near seems to be blocked: full shade, no need to look closer. Unless a first look with the fine pattern finds a slit that the sun shines through
		if ( all ) for ( int i = 0; i < ${taps}; i += ${Math.ceil(taps / 5)} ) {
			vec2 o = softDisk( i * 4 + own, ${taps * 4}.0, turn + 1.7 ) * radius;
			slit += step( coord.z + clamp( dot( slope, o ), -0.004, 0.004 ), unpackRGBAToDepth( textureLod( map, coord.xy + o, 0.0 ) ) );
		}
		slit = softTeam( vec2( slit ) ).x;
		if ( blocked && ( ! all || slit > 0.01 ) ) {
			if ( crisp ) { // 6 x 6 dots of the map, which count less the further away they are, shared out among the pixels. That is exact: no grain, and the dots themselves do not show
				vec2 at = mid.xy * mapSize - 0.5, first = floor( at ) - 2.0; lit = vec2( 0.0 );
				for ( int i = int( cell.x + 2.0 * cell.y ), n = cell.z > 0.5 ? 4 : 3; i < 36; i += n ) {
					vec2 spot = first + vec2( float( i % 6 ), float( i / 6 ) ), o = spot - at, k = max( 1.0 - o * o / 9.0, 0.0 ); float w = k.x * k.x * k.y * k.y;
					lit += w * vec2( step( mid.z + clamp( dot( slope, o * texel ), -0.004, 0.004 ), unpackRGBAToDepth( textureLod( map, ( spot + 0.5 ) * texel, 0.0 ) ) ), 1.0 );
				}
			} else {
				for ( int i = 0; i < ${taps}; i ++ ) {
					vec2 q = fract( float( i * 4 + own ) * vec2( 0.7548777, 0.5698403 ) ) - 0.5, o = softDisk( i * 4 + own, ${taps * 4}.0, turn + 1.7 ) * radius + dx.xy * q.x + dy.xy * q.y;
					lit.x += step( coord.z + clamp( dot( slope, o ), -0.004, 0.004 ), unpackRGBAToDepth( textureLod( map, coord.xy + o, 0.0 ) ) );
				}
				lit.y = ${taps}.0;
			}
		}
		// share the result with the three pixels next to this one: four times the samples, a quarter of the grain
		vec2 exact = softShare( lit, cell ), loose = softTeam( lit ); lit = crisp ? exact : loose;
		return clamp( lit.x / max( lit.y, 1e-4 ), 0.0, 1.0 );
	}

`;
  THREE.ShaderChunk.shadowmap_pars_fragment = chunk
    .replace(fnHook, (CONFIG.shadows.steady ? steady : shared)(QUALITY.softShadows) + fnHook)
    .replace(bodyHook, `return mix( 1.0, softShadow( shadowMap, shadowMapSize, shadowRadius, shadowCoord.xyz, sunAsked && inFrustum && shadowCoord.z <= 1.0 ), shadowIntensity );
		bool frustumTest = false;`);
}

/**
 * Hand the soft-shadow shader its two numbers through the one spare per-light value, `shadow.radius`:
 * whole part = widest blur (UV × 16384), fraction = blur in UV per unit of shadow depth. Both depend on the
 * shadow camera's size, so call again whenever that changes. `sh` = { softness, maxBlur }.
 */
export function setSoftness(sun, sh = CONFIG.shadows) {
  if (!QUALITY.softShadows) return;
  const cam = sun.shadow.camera;
  const width = ((cam.right - cam.left) + (cam.top - cam.bottom)) / 2;
  const spread = Math.min(0.999, ((cam.far - cam.near) * sh.softness) / width);
  sun.shadow.radius = Math.max(1, Math.round((sh.maxBlur / width) * 16384)) + spread;
}

let atmosphereInstalled = false;
/**
 * Replaces three.js' flat distance fog with an atmosphere model, for every material at once
 * (standard, instanced foliage, water, sprites) by patching the shared fog shader chunks: haze that thins with height,
 * takes a little more blue than red out of what lies behind it, and adds the light it scatters towards the viewer
 * (strongest when looking towards the sun).
 * Its numbers come from CONFIG.haze; `scene.fog` only switches it on.
 */
function installAtmosphere() {
  if (atmosphereInstalled) return;
  atmosphereInstalled = true;
  const hz = CONFIG.haze;
  const f = (n) => Number(n).toFixed(6);
  const v3 = (c) => { const k = colour(c); return `vec3(${f(k.r)}, ${f(k.g)}, ${f(k.b)})`; };
  const sun = new THREE.Vector3().fromArray(CONFIG.sun.position).normalize();

  THREE.ShaderChunk.fog_pars_vertex = /* glsl */`
    #ifdef USE_FOG
      varying float vFogDepth;
      varying vec3 vFogWorld;
    #endif`;
  THREE.ShaderChunk.fog_vertex = /* glsl */`
    #ifdef USE_FOG
      vFogDepth = -mvPosition.z;
      vFogWorld = (mvPosition.xyz - viewMatrix[3].xyz) * mat3(viewMatrix); // view → world without a matrix inverse
    #endif`;
  THREE.ShaderChunk.fog_pars_fragment = /* glsl */`
    #ifdef USE_FOG
      uniform vec3 fogColor;
      varying float vFogDepth;
      varying vec3 vFogWorld;
      vec3 haze(vec3 c, vec3 world) {
        vec3 ray = world - cameraPosition; float dist = length(ray); ray /= max(dist, 1e-3);
        float t = ray.y * dist / ${f(hz.height)}; // rise along the ray, in heights over which the haze thins
        float k = abs(t) > 1e-3 ? (1.0 - exp(-clamp(t, -20.0, 20.0))) / t : 1.0;
        vec3 keep = exp(-min(${f(hz.density)} * exp(-cameraPosition.y / ${f(hz.height)}) * k * dist, 6.0) * ${v3(hz.tint)});
        float g = 1.5184 - 1.44 * dot(ray, ${`vec3(${f(sun.x)}, ${f(sun.y)}, ${f(sun.z)})`}); // forward scattering
        return c * keep + (${v3(hz.sun)} * (0.02683 / (g * sqrt(g)) + 0.02387) + ${v3(hz.sky)}) * (1.0 - keep);
      }
    #endif`;
  THREE.ShaderChunk.fog_fragment = /* glsl */`
    #ifdef USE_FOG
      gl_FragColor.rgb = haze(gl_FragColor.rgb, vFogWorld) * fogColor; // white, unless the outside is to look darker (Good Hope, seen from a room)
    #endif
    ${SQUEEZE}`;
}
