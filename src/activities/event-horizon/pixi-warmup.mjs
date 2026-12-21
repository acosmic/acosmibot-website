// Throwaway instances of every GPU program that is not always in the scene
// graph when the lobby warms up: lit rocks, hull light and ribbon trail (built
// lazily when the first object appears), and the v13 entity effects (gravity
// wells, portals, hot lanes, solar flares, jets). Gates, power-ups, mines and
// comets draw with sprites and lit meshes, so these cover them too. Darkn1de's art shader
// is warmed here as well: it used to link on his arrival frame.
// The pipeline renders this set once into a small target and destroys it;
// Pixi keeps the linked programs, so the first real use does not stall.
import { Container } from 'pixi.js';
import { createUnitQuad, createLitMesh } from './pixi-lighting.mjs';
import { createHullLight, createRibbon } from './pixi-trail.mjs';
import { createFlareConeMesh, createGravityWellMesh, createHotLaneMesh, createJetMesh, createPortalMesh } from './pixi-entities.mjs';
import { createBossArtWarmup } from './pixi-darkn1de.mjs';

export function createWarmupSet(camera = { cx: 32, cy: 32, r: 24 }) {
  const root = new Container();
  const quad = createUnitQuad();
  const parts = [
    createLitMesh(quad), createHullLight(quad), createRibbon(8),
    createGravityWellMesh(), createPortalMesh(0), createHotLaneMesh(camera), createFlareConeMesh(camera), createJetMesh(camera),
    createBossArtWarmup(),
  ];
  for (const part of parts) { part.mesh.visible = true; part.mesh.scale.set(16); root.addChild(part.mesh); }
  return {
    root,
    destroy() {
      root.removeChildren();
      for (const part of parts) part.destroy ? part.destroy() : part.mesh.destroy();
      root.destroy();
      quad.destroy(true);
    },
  };
}
