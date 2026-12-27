import { readFileSync } from 'node:fs';
// Краткая сводка по GLB: node scripts/glb-info.mjs файл.glb ...
for (const f of process.argv.slice(2)) {
  const b = readFileSync(f), j = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString());
  let tris = 0;
  for (const m of j.meshes) for (const p of m.primitives) tris += j.accessors[p.indices].count / 3;
  console.log(f.split(/[\\/]/).pop(), `${tris} тр.`, 'атрибуты:', Object.keys(j.meshes[0].primitives[0].attributes).join(','), '| материалы:', j.materials.map((m) => m.name).join(','), '| клипы:', (j.animations ?? []).map((a) => a.name).join(','));
}
