// Writes the model as one compressed .glb file.
import { Document, NodeIO, Logger } from '@gltf-transform/core';
import { EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions';
import { meshopt, quantize } from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer';

// nodes: [{ name, matrix (16, column-major) | null, prims: { finish: {pos,nor,uv,tan,idx} } }]
export async function writeGlb(file, nodes, compress = true) {
  const doc = new Document(); doc.setLogger(new Logger(Logger.Verbosity.SILENT)); const buf = doc.createBuffer(); const scene = doc.createScene('DP-41');
  const mats = new Map();
  const mat = (n) => { if (!mats.has(n)) mats.set(n, doc.createMaterial(n).setMetallicFactor(1).setRoughnessFactor(0.3)); return mats.get(n); };
  let tris = 0;
  for (const nd of nodes) {
    const mesh = doc.createMesh(nd.name);
    for (const [fin, P] of Object.entries(nd.prims)) {
      if (!P.idx.length) continue;
      const nV = P.pos.length / 3; tris += P.idx.length / 3;
      const prim = doc.createPrimitive().setMaterial(mat(fin))
        .setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(new Float32Array(P.pos)).setBuffer(buf))
        .setAttribute('NORMAL', doc.createAccessor().setType('VEC3').setArray(new Float32Array(P.nor)).setBuffer(buf))
        .setIndices(doc.createAccessor().setType('SCALAR').setArray(nV > 65535 ? new Uint32Array(P.idx) : new Uint16Array(P.idx)).setBuffer(buf));
      if (P.uv) prim.setAttribute('TEXCOORD_0', doc.createAccessor().setType('VEC2').setArray(new Float32Array(P.uv)).setBuffer(buf));
      if (P.tan) prim.setAttribute('TANGENT', doc.createAccessor().setType('VEC4').setArray(new Float32Array(P.tan)).setBuffer(buf));
      mesh.addPrimitive(prim);
    }
    const node = doc.createNode(nd.name).setMesh(mesh); if (nd.matrix) node.setMatrix(nd.matrix);
    scene.addChild(node);
  }
  const io = new NodeIO().registerExtensions([EXTMeshoptCompression, KHRMeshQuantization]);
  if (compress) {
    await MeshoptEncoder.ready; io.registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
    await doc.transform(quantize({ quantizePosition: 16, quantizeNormal: 12, quantizeTexcoord: 14 }), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
  }
  await io.write(file, doc);
  return { tris, nodes: nodes.length };
}
