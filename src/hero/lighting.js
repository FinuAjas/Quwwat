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
  if (QUALITY.shadows) (QUALITY.softShadows ? installSoftShadows : installRoundShadows)();
  const center = new THREE.Vector3().fromArray(CONFIG.siteCenter);

  const s = CONFIG.sun;
  const sun = new THREE.DirectionalLight(colour(s.color), s.intensity);
  sun.name = 'Sun';
  sun.position.copy(center).add(new THREE.Vector3().fromArray(s.position));
  sun.target.position.copy(center);
  if (QUALITY.shadows) {
    sun.castShadow = true;
    const [wide, high = wide] = [QUALITY.shadowMapSize].flat().map((n) => Math.min(n, renderer.capabilities.maxTextureSize));
    sun.shadow.mapSize.set(wide, high);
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
   * Fits the sun's shadow map to what stands on the site, point by point and seen from the sun: every dot of the map goes to the
   * plot, none to empty forest. What throws a shadow onto the plot from outside lies on the same rays, so `margin` (metres) is only
   * there for cars, people and lamps beside the last wall. Call once after the model is added.
   */
  function fitShadows(objects, margin = 3) {
    if (!sun.castShadow) return;
    sun.updateMatrixWorld(); sun.target.updateMatrixWorld();
    const cam = sun.shadow.camera, b = new THREE.Box3(), p = new THREE.Vector3(), m = new THREE.Matrix4();
    const view = new THREE.Matrix4().lookAt(sun.position, sun.target.position, cam.up).setPosition(sun.position).invert();
    for (const o of objects) {
      o?.traverse((mesh) => {
        const at = mesh.isMesh && mesh.geometry.attributes.position; if (!at) return;
        mesh.updateWorldMatrix(true, false); m.multiplyMatrices(view, mesh.matrixWorld);
        for (let i = 0; i < at.count; i++) b.expandByPoint(p.fromBufferAttribute(at, i).applyMatrix4(m));
      });
    }
    if (b.isEmpty()) return;
    cam.left = b.min.x - margin; cam.right = b.max.x + margin; cam.bottom = b.min.y - margin; cam.top = b.max.y + margin;
    cam.near = Math.max(1, -b.max.z - 260); // keep tall trees between the sun and the site as casters
    cam.far = -b.min.z + 40;
    cam.updateProjectionMatrix();
    const width = cam.right - cam.left, height = cam.top - cam.bottom, texel = Math.max(width / sun.shadow.mapSize.x, height / sun.shadow.mapSize.y);
    sun.shadow.normalBias = THREE.MathUtils.clamp(texel * 4, 0.12, 0.5);
    setSoftness(sun);
    renderer.shadowMap.needsUpdate = true;
    return { width, height, depth: cam.far - cam.near, texel };
  }

  return { sun, sunDir, sky, ready, fitShadows };
}

/** A colour given as 0xrrggbb, or as linear [r, g, b] (which may go above 1). */
export const colour = (c) => (Array.isArray(c) ? new THREE.Color().setRGB(...c) : new THREE.Color(c));

const SKY_CODE = { dark: 0.08, high: 24, vivid: 2 }; // the same numbers as in skycode.py
/**
 * The sky. Two pictures, both the full circle of compass bearings wide (left edge = north): `sky-dome` covers horizon to
 * zenith at low resolution, `sky-horizon` is a sharp strip from 1 degree below the horizon to 24 above (or CONFIG.sky.strip). They hold the
 * logarithm of the brightness and colours twice as strong as they are: a picture file has few steps, and with a cube root the
 * squares of its compression showed as pink and violet tiles in the blue (written by tools/mockups/lib/skycode.py).
 * What cars, windows and water mirror is a third picture, `around`: the full panorama seen from the middle of the site,
 * with the buildings and trees in it; its brightness is a cube root (1 = 36).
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
      vec3 sky(vec4 c) { float grey = dot(c.rgb, vec3(0.299, 0.587, 0.114)); return max(${SKY_CODE.dark.toFixed(3)} * (exp2((grey + (c.rgb - grey) / ${SKY_CODE.vivid.toFixed(2)}) * ${Math.log2(SKY_CODE.high / SKY_CODE.dark + 1).toFixed(5)}) - 1.0), 0.0); }
      void main() {
        vec3 d = normalize(vDir); float el = degrees(asin(clamp(d.y, -1.0, 1.0))), s = max(dot(d, sunDir), 0.0);
        #if defined( ENVIRONMENT ) && defined( AROUND )
          gl_FragColor = vec4(decode(textureLod(tAround, vec2(atan(d.x, -d.z) / 6.2831853, clamp(0.5 - el / 180.0, 0.002, 0.998)), 0.0)) * unit, 1.0); return;
        #endif
        #ifdef PICTURE
          float u = atan(d.x, -d.z) / 6.2831853;
          vec3 c = sky(textureLod(tDome, vec2(u, clamp(1.0 - el / 90.0, 0.002, 0.998)), 0.0));
          #ifndef ENVIRONMENT
            vec3 low = sky(textureLod(tHorizon, vec2(u, clamp((${high} - el) / (${high} - (${low})), 0.004, 0.99)), 0.0));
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
 * [half the side of the wide grid that looks for blockers, of the fine one, radius of the filter in dots of the map before it skips some].
 * CONFIG.shadows.gap = how far in front of a surface something must be to shade it, as a share of the map's depth.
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
  const soft = ([around, close, reach], width = 2 * Math.ceil(2 * reach) + 2, gap = (CONFIG.shadows.gap ?? 0.0004).toFixed(6), high = 'softFar') => /* glsl */`
	${cells}
	float softFar( float cone ) { return smoothstep( 1.5, 4.0, cone ); } // does a thing belong to the far layer, if it blurs over this many dots?
	// How many of all dots this pixel looks at, when it begins with the one numbered own and takes every n-th. All loops below count up to this number one by one, and none
	// skips a turn: that way nobody, the translator in the graphics driver included, can take them for endless.
	int softTurns( int all, int own, int n ) { return clamp( ( all - own + n - 1 ) / n, 0, ( all + 2 ) / 3 ); }
	// Every pixel looks at the same dots of the shadow map, a grid that is fixed to the map, and gives each a weight that changes smoothly with its
	// distance. So neither the dots nor the grid show up on a plain wall, nothing is grainy, and nothing crawls when the camera moves.
	float softShadow( sampler2D map, vec2 mapSize, float packed, vec3 coord, bool asked ) {
		float maxR = floor( packed ) / 16384.0 * mapSize.x, spread = fract( packed ) * mapSize.x; // in dots of the map: the widest blur, and the blur per unit of depth between blocker and receiver
		vec3 cell = softCell(), dx = dFdx( coord ), dy = dFdy( coord ); int own = int( cell.x + 2.0 * cell.y ), n = cell.z > 0.5 ? 4 : 3; // the pixels of a block share the dots
		vec2 at = coord.xy * mapSize - 0.5, last = mapSize - 1.0, mean = softShare( at, cell ), way = at - mean; float z = softShare( coord.zz, cell ).x;
		if ( max( abs( way.x ), abs( way.y ) ) < 12.0 ) at = mean; else { z = coord.z; way = vec2( 0.0 ); } // and they look from one place, except across the outline of a thing
		// Depth slope of the surface being shaded, so a wide filter on a hillside does not shadow itself.
		float det = dx.x * dy.y - dx.y * dy.x;
		vec2 slope = abs( det ) > 1e-12 ? vec2( dy.y * dx.z - dx.y * dy.z, dx.x * dy.z - dy.x * dx.z ) / det : vec2( 0.0 );
		// but not steeper than shadows.steepest in the config (2 = the sun meets it at 27 degrees): facets of round things can lie along the rays, and with their endless slope they would see no shadow at all
		slope *= min( 1.0, ${(CONFIG.shadows.steepest ?? 2.5).toFixed(2)} / max( length( slope * mapSize.x / mapSize ), 1e-6 ) ) / mapSize;
		// room for the steps of the shadow map on surfaces the sun only grazes: they must not shade themselves
		float margin = ${gap} + abs( slope.x ) + abs( slope.y ), pixel = min( sqrt( max( dot( dx.xy * mapSize, dx.xy * mapSize ), dot( dy.xy * mapSize, dy.xy * mapSize ) ) ), 12.0 );
		// What stands between this place and the sun: a wide grid, and a fine one in the middle for thin things close by. It comes in two layers, which
		// share the light: near things (their blur would be narrower than some dots of the map) and far ones, like leaves. The map only knows the topmost thing at every dot, so
		// what the near layer does behind a leaf is taken from the dots around it.
		vec3 found = vec3( 0.0 ); vec4 near = vec4( 0.0 ), nearLean = vec4( 0.0 ), lean = vec4( 0.0 );
		if ( asked ) for ( int pass = 0; pass < 2; pass ++ ) {
			int side = pass > 0 ? ${2 * close} : ${2 * around}, turns = softTurns( side * side, own, n );
			float gap = pass > 0 ? 1.0 : max( 1.0, floor( maxR * ${(0.6 / (around - 1)).toFixed(4)} ) ), far = gap * ( pass > 0 ? ${(close - 1).toFixed(1)} : ${(around - 1).toFixed(1)} ); vec2 first = floor( at / gap );
			for ( int turn = 0; turn < turns; turn ++ ) {
				int i = own + turn * n; vec2 spot = ( first + vec2( float( i % side ), float( i / side ) ) - float( side / 2 - 1 ) ) * gap, o = spot - at;
				float away = length( o ), w = clamp( ( far - away ) / gap , 0.0, 1.0 ), k = pass > 0 ? max( 1.0 - away * away / ${(Math.min(2.68, close - 0.05) ** 2).toFixed(3)}, 0.0 ) : 0.0;
				if ( w + k > 0.0 ) {
					float above = z + clamp( dot( slope, o ), -0.02, 0.02 ) - margin - unpackRGBAToDepth( texelFetch( map, ivec2( clamp( spot, vec2( 0.0 ), last ) ), 0 ) ), cone = above * spread, high = ${high}( cone );
					vec2 low = ( 1.0 - high ) * vec2( step( -${gap}, above ), 1.0 ); if ( pass > 0 ) { near.xy += k * low; if ( k > 0.0 ) nearLean += vec4( o * low.x, o * low.y ); } else near.zw += w * low;
					found.xy += w * high * clamp( cone - away + 1.5, 0.0, 1.0 ) * vec2( 1.0, above ); found.z += w * low.y; // only what lies inside the sun's cone counts
				}
			}
		}
		found.xy = softShare( found.xy, cell ); found.z = softShare( found.zz, cell ).x; near = vec4( softShare( near.xy, cell ), softShare( near.zw, cell ) );
		vec2 lit = vec2( 0.0, 1.0 ); float radius = 2.2;
		if ( found.x > 1e-4 ) {
			radius = clamp( found.y / found.x * spread, 2.2, maxR ); // narrower than about two dots of the map on either side, the dots themselves would show as steps
			float open = max( min( found.z * float( n ), 1.0 ), smoothstep( 0.42, 0.6, radius / maxR ) ); // 0: everything around is blocked. Full shade, no need to look closer
			if ( open > 1e-3 ) {
				// for a wide blur every second, fourth, … dot; the dots that the next wider grid leaves out fade away before it takes over
				radius = max( radius * 1.22, pixel * 1.4 ); float level = max( 0.0, log2( radius / ${reach.toFixed(2)} ) ), gap = exp2( floor( level ) ), fade = 1.0 - fract( level ); vec2 first = floor( at / gap ); int turns = softTurns( ${width * width}, own, n ); lit = vec2( 0.0 );
				for ( int turn = 0; turn < turns; turn ++ ) {
					int i = own + turn * n; vec2 k = first + vec2( float( i % ${width} ), float( i / ${width} ) ) - ${(width / 2 - 1).toFixed(1)}, spot = k * gap, o = spot - at; float w = 1.0 - dot( o, o ) / ( radius * radius );
					if ( w > 0.0 ) {
						vec2 odd = mod( k, 2.0 ); float part = odd.x + odd.y > 0.5 ? fade : 1.0;
						float above = z + clamp( dot( slope, o ), -0.02, 0.02 ) - margin + ${gap} - unpackRGBAToDepth( texelFetch( map, ivec2( clamp( spot, vec2( 0.0 ), last ) ), 0 ) );
						vec2 light = part * vec2( 1.0 - ${high}( above * spread ), 1.0 ); lit += w * light; lean += vec4( o * light.x, o * light.y );
					}
				}
				lit.x *= open; lean.xy *= open;
			}
			float seen = min( found.x * float( n ), 1.0 ); lit.x = mix( lit.y, lit.x, seen ); lean.xy = mix( lean.zw, lean.xy, seen ); // the first leaf that comes into sight starts to shade gradually
		} else lit.x = 1.0;
		lit = softShare( lit, cell );
		// The block has looked from one place. How the shade changes from there (the weights' slope, 2 o / radius²) gives every pixel its own; without it the blocks show as a fine grid.
		lean *= 2.0 / ( radius * radius ); lean = vec4( softShare( lean.xy + 99.0, cell ), softShare( lean.zw + 99.0, cell ) ) - 99.0; nearLean = vec4( softShare( nearLean.xy + 99.0, cell ), softShare( nearLean.zw + 99.0, cell ) ) - 99.0; // softShare only takes what is above zero
		float off = max( length( way ), 1e-4 ); vec2 a = way * min( 1.0, 0.7 * radius / off ), b = way * min( 1.0, ${(Math.min(2.68, close - 0.05) / 2).toFixed(3)} / off ) * ${(2 / Math.min(2.68, close - 0.05) ** 2).toFixed(4)};
		lit += vec2( dot( lean.xy, a ), dot( lean.zw, a ) ); near.xy = max( near.xy + vec2( dot( nearLean.xy, b ), dot( nearLean.zw, b ) ), 0.0 );
		return clamp( lit.x / max( lit.y, 1e-4 ), 0.0, 1.0 ) * ( 1.0 - min( ( near.x + 0.2 * near.z / max( near.w, 1e-4 ) ) / ( near.y + 0.2 ), 1.0 ) );
	}

`;
  THREE.ShaderChunk.shadowmap_pars_fragment = chunk
    .replace(fnHook, soft(QUALITY.softShadows) + fnHook)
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
  const cam = sun.shadow.camera, size = sun.shadow.mapSize;
  const width = ((cam.right - cam.left) / size.x + (cam.top - cam.bottom) / size.y) / 2 * size.x; // metres per dot of the map, times its dots from left to right
  const spread = Math.min(0.999, ((cam.far - cam.near) * sh.softness) / width);
  sun.shadow.radius = Math.max(1, Math.round((sh.maxBlur / width) * 16384)) + spread;
}

/**
 * Phones: a plain filter of sixteen dots of the map, but with smooth weights (a cubic curve both ways). three.js' own takes as many and
 * weighs them nearly alike, so every dot of the map showed as a step along the shadow of an eave.
 */
function installRoundShadows() {
  const C = THREE.ShaderChunk, name = 'shadowmap_pars_fragment', from = C[name].indexOf('#elif defined( SHADOWMAP_TYPE_PCF_SOFT )'), to = C[name].indexOf('#elif defined( SHADOWMAP_TYPE_VSM )', from);
  if (from < 0 || to < 0) { console.warn('Shadows keep the filter of three.js: this version has a different shadow shader.'); return; }
  C[name] = `${C[name].slice(0, from)}#elif defined( SHADOWMAP_TYPE_PCF_SOFT )

			vec2 at = shadowCoord.xy * shadowMapSize - 0.5, first = floor( at ), t = at - first, s = 1.0 - t;
			vec4 wx = vec4( s.x * s.x * s.x, 4.0 + t.x * t.x * ( 3.0 * t.x - 6.0 ), 4.0 + s.x * s.x * ( 3.0 * s.x - 6.0 ), t.x * t.x * t.x ) / 6.0;
			vec4 wy = vec4( s.y * s.y * s.y, 4.0 + t.y * t.y * ( 3.0 * t.y - 6.0 ), 4.0 + s.y * s.y * ( 3.0 * s.y - 6.0 ), t.y * t.y * t.y ) / 6.0;
			shadow = 0.0;
			for ( int j = 0; j < 4; j ++ ) {
				vec4 row; for ( int i = 0; i < 4; i ++ ) row[ i ] = texture2DCompare( shadowMap, ( first + vec2( float( i ), float( j ) ) - 0.5 ) / shadowMapSize, shadowCoord.z );
				shadow += dot( row, wx ) * wy[ j ];
			}

		${C[name].slice(to)}`;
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
