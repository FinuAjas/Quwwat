import * as THREE from 'three';

const std = (name, color, o = {}) => {
  const m = new THREE.MeshStandardMaterial({ color, roughness: 0.9, metalness: 0, ...o });
  m.name = name;
  return m;
};

// Shared, named materials. Names are stable so the hero runtime can swap them (e.g. "Water").
export const M = {
  terrain: std('Terrain', 0xffffff, { vertexColors: true, roughness: 1 }),
  asphalt: std('Paving_Road', 0x5d5d5c, { roughness: 0.95 }),
  kerb: std('Paving_Kerb', 0x7e6152, { roughness: 0.9 }),
  marking: std('Road_Marking', 0xd9d8cf, { roughness: 0.7 }),
  path: std('Paving_Path', 0x9c6a52, { roughness: 0.95 }),
  stoneway: std('Paving_Stone', 0xb9ae9a, { roughness: 0.9 }),              // light stone walks in the gardens
  plaza: std('Paving_Plaza', 0xb6ae9f, { roughness: 0.9 }),
  wall: std('Wall_Plaster', 0xd6c9b2, { roughness: 0.85 }),
  plinth: std('Wall_Stone', 0x8d8578, { roughness: 0.95 }),
  roof: std('Roof_Tile', 0xa3563a, { roughness: 0.75 }),
  glass: std('Glass', 0x1d2a31, { roughness: 0.08, metalness: 0.65 }),
  timber: std('Timber_Pergola', 0x6f2c20, { roughness: 0.7 }),
  // architecture detail (R7)
  trim: std('Wall_Trim', 0xe0d6c3, { roughness: 0.8 }),                     // columns, sills, cornices, soffits
  joinery: std('Timber_Frame', 0x4a2d1e, { roughness: 0.65 }),              // window / door frames, beams, fascia
  coping: std('Pool_Coping', 0x7f8782, { roughness: 0.28 }),                // wet stone edge round the pool
  playYellow: std('Play_Yellow', 0xd9a31f, { roughness: 0.55 }),
  gateIron: std('Gate_Iron', 0x1e2224, { roughness: 0.45, metalness: 0.7 }),
  furniture: std('Site_Furniture', 0xffffff, { vertexColors: true, roughness: 0.6, metalness: 0.25 }),
  deck: std('Pool_Deck', 0xcbc3b4, { roughness: 0.8 }),
  water: std('Water', 0x2aa6d6, { roughness: 0.05, metalness: 0.1 }),
  spray: std('Fountain_Spray', 0xffffff, { roughness: 0.2, transparent: true, opacity: 0.75 }),
  tier: std('Amphi_Seat', 0xd4d0c6, { roughness: 0.85 }),
  stage: std('Amphi_Stage', 0xa59e91, { roughness: 0.9 }),
  playSurface: std('Play_Surface', 0xd29f25, { roughness: 0.9 }),
  playRed: std('Play_Red', 0xb23a2d, { roughness: 0.6 }),
  playBlue: std('Play_Blue', 0x2c5f9e, { roughness: 0.6 }),
  playGreen: std('Play_Green', 0x3d8451, { roughness: 0.6 }),
  metal: std('Metal', 0x8c9195, { roughness: 0.4, metalness: 0.6 }),
  fence: std('Boundary_Wall', 0xcac3b5, { roughness: 0.95, side: THREE.DoubleSide }),
  canvas: std('Shade_Canvas', 0xa3352a, { roughness: 0.8, side: THREE.DoubleSide }),
  foliage: std('Foliage', 0xffffff, { vertexColors: true, roughness: 0.95 }),
  rock: std('Rock', 0xffffff, { vertexColors: true, roughness: 1 }),
  // worn-earth strip beside roads and paths; vertex alpha fades it into the grass
  shoulder: std('Ground_Shoulder', 0xffffff, { vertexColors: true, roughness: 1, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }),
  car: (name, color) => std(`Car_${name}`, color, { vertexColors: true, roughness: 0.3, metalness: 0.55 }),
};
