import * as THREE from 'three';
import { HOTSPOTS, PADS, ROADS_BEFORE_GARDENS, FEATURES_BEFORE_GARDENS } from './layout.js';
import { buildTerrain, bakeGroundShade, makeGround, heightField, roadData, roadQuery } from './terrain.js';
import { makeWorld, legacyWorld } from './legacy.js';
import { buildRoads } from './roads.js';
import { buildGardens, gardenClearance, gardenPlants } from './garden-build.js';
import { buildStructures, obstacles } from './structures.js';
import { buildVegetation } from './vegetation.js';
import { buildRocks } from './rocks.js';
import { buildFurniture } from './furniture.js';
import { buildPeople } from './people.js';

/**
 * Builds the complete Mountain Courtyard site as a THREE.Group named "MountainCourtyard".
 * Node contract used by the hero runtime:
 *  - Groups with userData.hotspotId are clickable (MainBuilding, SwimmingPool, Amphitheater, ...).
 *  - Empty nodes "Hotspot_<id>" mark where CSS2D pop-ups are pinned.
 *  - userData.castShadow / receiveShadow flags tell the runtime how to configure shadows.
 *  - Mesh "Terrain" (userData.ground) is the ground used for camera collision.
 *  - Group "People" (Plan 4): children at the play area and a wedding in the amphitheatre (src/model/people.js).
 */
export function buildSite() {
  const t0 = performance.now();
  const root = new THREE.Group(); root.name = 'MountainCourtyard';

  const { mesh: terrain, heightAt, gardens } = buildTerrain();
  // Everything scattered (parked cars, furniture, plants, rocks) is placed on two older "worlds": the site before the gardens
  // (gardens.js) and, outside the Plan 3 work area, the site before Plan 3 (legacy.js). So nothing moves outside the gardens;
  // what is in their way is taken out afterwards, and they have a planting of their own.
  const before = makeGround(ROADS_BEFORE_GARDENS, PADS), garden = gardenClearance(before, { roadQuery });
  const structures = buildStructures(heightAt, before);
  const world = makeWorld(before, heightField(before.elevationAt).heightAt, obstacles, FEATURES_BEFORE_GARDENS);
  const legacy = legacyWorld(obstacles);
  const { roads, parking, carCount } = buildRoads(heightAt, before, legacy, garden);
  const furniture = buildFurniture(heightAt, world, legacy, garden, roadData); // before the planting, so hedges and trees keep clear of it
  const veg = buildVegetation(heightAt, world, legacy, garden, (lists) => gardenPlants({ roadData, roadQuery, heightAt, gardens, garden, lists }));
  const rocks = buildRocks(heightAt, world, legacy, garden);
  const people = buildPeople({ benches: furniture.benches }); // parents sit on the benches that were really built
  bakeGroundShade(terrain, veg.occluders, obstacles);
  root.add(terrain, roads, parking, structures, buildGardens(gardens, roadQuery), furniture.group, veg.group, rocks.group, people.group);

  const anchors = new THREE.Group(); anchors.name = 'Hotspots';
  for (const h of HOTSPOTS) {
    const target = root.getObjectByName(h.group);
    if (target) target.userData = { ...target.userData, hotspotId: h.id, title: h.title };
    const a = new THREE.Object3D();
    a.name = `Hotspot_${h.id}`;
    a.position.set(h.at[0], heightAt(h.at[0], h.at[1]) + h.lift, h.at[1]);
    a.userData = { hotspotId: h.id, title: h.title };
    anchors.add(a);
  }
  root.add(anchors);
  root.userData = { generator: 'mountain-courtyard procedural model v1', units: 'metres', up: 'Y', north: '-Z (approx.)' };

  const stats = { ms: Math.round(performance.now() - t0), trees: veg.total, treeTris: Math.round(veg.tris), cars: carCount, rocks: rocks.total, ...furniture.counts, ...people.counts };
  return { root, heightAt, stats };
}
