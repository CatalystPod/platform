// Bakes parametric models to flat buffers for Blender. node export.mjs outdir
import fs from 'fs'; import * as THREE from '../../js/vendor/three.module.min.js';
import letters from '../../js/letters.js'; import { makeMaterials, setLetters, BUILD, buildRov } from '../../js/models.js';
setLetters(letters); const mats = makeMaterials(THREE), out = process.argv[2]; fs.mkdirSync(out, { recursive: true });
const V = {
  earth20: ['earth', { size: 20, cooling: 'immersion' }], earth20open: ['earth', { size: 20, doorOpen: true, comms: ['fiber', 'satellite', 'cellular'] }],
  earth40: ['earth', { size: 40, comms: ['fiber', 'satellite', 'cellular'] }], earthCampus: ['earth', { size: 40, count: 4, battery: true, renewables: true }],
  ocean: ['ocean', { count: 1 }], ocean3: ['ocean', { count: 3 }], space: ['space', { count: 2 }], space5: ['space', { count: 5, wings: 4 }], space1: ['space', { count: 1 }],
};
const dump = (name, g) => {
  g.updateMatrixWorld(true); const idx = [], bufs = []; let off = 0;
  g.traverse(m => { if (!m.isMesh) return; const a = m.geometry.attributes.position.clone().applyMatrix4(m.matrixWorld), u = m.parent.userData; const b = Buffer.from(a.array.buffer);
    idx.push({ part: m.parent.name, system: u.system, explode: u.explode, mat: m.name, off, n: a.count }); bufs.push(b); off += b.length; });
  fs.writeFileSync(`${out}/${name}.json`, JSON.stringify(idx)); fs.writeFileSync(`${out}/${name}.bin`, Buffer.concat(bufs)); console.log(name, idx.length, 'meshes', (off / 36 | 0), 'tris');
};
for (const [k, [e, o]] of Object.entries(V)) dump(k, BUILD[e](THREE, mats, o)); dump('rov', buildRov(THREE, mats));
