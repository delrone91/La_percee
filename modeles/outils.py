"""Outils communs aux modèles : formes de base, matières, cuisson et export.

Repère : mètres, Z vers le haut, le soldat regarde vers -Y. L'export passe en Y vers le haut, regard vers +Z."""
import base64, json, math, os, sys      # json et math servent aussi aux scripts qui font « from outils import * »
import bpy, bmesh
import numpy as np
from mathutils import Matrix, Vector, noise

ICI = os.path.dirname(os.path.abspath(__file__))


def args():
    return sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []


def lisse(a, b, x):
    t = min(1, max(0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def bruit(p, f=1, graine=0):
    return noise.noise(Vector((p[0] * f + graine * 7.3, p[1] * f - graine * 3.1, p[2] * f + graine * 1.7)))


def vider():
    bpy.ops.wm.read_factory_settings(use_empty=True)


class Piece:
    """Accumule des sommets, faces, matières et poids d'os."""

    def __init__(self):
        self.v, self.f, self.m, self.w = [], [], [], []
        self.uvs = {}

    def ajouter(self, verts, faces, mat, poids):
        n = len(self.v)
        self.v += [tuple(x) for x in verts]
        self.f += [tuple(i + n for i in f) for f in faces]
        self.m += [mat] * len(faces)
        self.w += poids if isinstance(poids, list) else [poids] * len(verts)
        return n

    # --- formes -----------------------------------------------------------------
    def anneaux(self, rings, mat, poids, bouts=(True, True)):
        """rings : liste d'anneaux de même taille ; poids : un dict {os: poids} par anneau, ou par sommet."""
        k = len(rings[0]); v = [p for r in rings for p in r]; f = []
        for i in range(len(rings) - 1):
            for j in range(k):
                a, b = i * k + j, i * k + (j + 1) % k
                f.append((a, b, b + k, a + k))
        w = []
        for i, r in enumerate(rings):
            wi = poids[i] if isinstance(poids, list) else poids
            w += wi if isinstance(wi, list) else [wi] * k
        for bout, i in ((bouts[0], 0), (bouts[1], len(rings) - 1)):
            if bout:
                c = sum((Vector(p) for p in rings[i]), Vector()) / k
                v.append(tuple(c)); w.append(w[i * k]); ci = len(v) - 1
                for j in range(k):
                    a, b = i * k + j, i * k + (j + 1) % k
                    f.append((b, a, ci) if i == 0 else (a, b, ci))
        return self.ajouter(v, f, mat, w)

    def tube(self, pts, rayons, mat, poids, k=16, ref=(0, 1, 0), disp=None, bouts=(True, True), carre=2.0):
        """Tube le long d'un chemin. rayons : r ou (ra, rb) par point. carre > 2 : section plus carrée."""
        P = [Vector(p) for p in pts]; n = len(P); rings = []
        for i in range(n):
            t = (P[min(i + 1, n - 1)] - P[max(i - 1, 0)]).normalized()
            a = Vector(ref); a = a - t * a.dot(t)
            if a.length < .05: a = Vector((0, 0, 1)) - t * t.z
            a.normalize(); b = t.cross(a)
            r = rayons[i] if isinstance(rayons, list) else rayons
            ra, rb = r if isinstance(r, tuple) else (r, r)
            ring = []
            for j in range(k):
                th = 2 * math.pi * j / k; c, s = math.cos(th), math.sin(th)
                q = (abs(c) ** carre + abs(s) ** carre) ** (-1 / carre)
                d = 1 + (disp(i / (n - 1), th) if disp else 0)
                ring.append(P[i] + (a * c * ra + b * s * rb) * q * d)
            rings.append(ring)
        return self.anneaux(rings, mat, poids, bouts)

    def ellipsoide(self, c, r, mat, poids, k=16, l=10, disp=None, haut=1.0, bas=-1.0):
        """Ellipsoïde, éventuellement tronqué entre bas et haut (de -1 à 1)."""
        c = Vector(c); rings = []
        for i in range(l + 1):
            z = math.sin(math.radians(-90 + 180 * i / l)); z = min(haut, max(bas, z)); q = math.sqrt(max(0, 1 - z * z))
            ring = []
            for j in range(k):
                th = 2 * math.pi * j / k; d = Vector((math.cos(th) * q, math.sin(th) * q, z))
                p = Vector((d.x * r[0], d.y * r[1], d.z * r[2]))
                if disp: p = disp(d, p)
                ring.append(c + p)
            rings.append(ring)
        return self.anneaux(rings, mat, poids, (False, False))

    def boite(self, c, t, mat, poids, rot=None, biseau=.008, seg=2, disp=None):
        bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1)
        for v in bm.verts: v.co = Vector((v.co.x * t[0], v.co.y * t[1], v.co.z * t[2]))
        if biseau: bmesh.ops.bevel(bm, geom=list(bm.edges), offset=biseau, segments=seg, profile=.6, affect='EDGES')
        M = Matrix.Translation(Vector(c)) @ (rot.to_4x4() if rot else Matrix())
        if disp:
            for v in bm.verts: v.co = disp(v.co.copy())
        bm.verts.index_update()
        r = self.ajouter([M @ v.co for v in bm.verts], [[v.index for v in f.verts] for f in bm.faces], mat, poids)
        bm.free(); return r

    # --- vers Blender -------------------------------------------------------------
    def objet(self, nom, mats, os_noms=None, angle=38):
        me = bpy.data.meshes.new(nom); me.from_pydata(self.v, [], self.f)
        ob = bpy.data.objects.new(nom, me); bpy.context.collection.objects.link(ob)
        noms = list(mats)
        for m in noms: me.materials.append(mats[m])
        me.polygons.foreach_set('material_index', [noms.index(m) for m in self.m])
        me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
        me.update()
        bm = bmesh.new(); bm.from_mesh(me)
        bmesh.ops.dissolve_degenerate(bm, dist=1e-5, edges=bm.edges)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(me); bm.free()
        me.set_sharp_from_angle(angle=math.radians(angle))
        return ob


def poser_poids(ob, piece, noms):
    """À appeler avant toute suppression de sommets (voir objet_pesant)."""
    g = [ob.vertex_groups.new(name=n) for n in noms]
    for i, w in enumerate(piece.w):
        for b, p in w.items():
            if p > 1e-3: g[b].add([i], p, 'REPLACE')


# --- matières ------------------------------------------------------------------------
TEX = os.environ.get('LP_TEX', '')


def image(nom, donnees=False):
    im = bpy.data.images.load(os.path.join(TEX, nom + '.jpg'), check_existing=True)
    if donnees: im.colorspace_settings.name = 'Non-Color'
    return im


class Matiere:
    """Petit assistant pour écrire une matière à nœuds."""

    def __init__(self, nom):
        self.mat = bpy.data.materials.new(nom); self.mat.use_nodes = True
        self.n = self.mat.node_tree.nodes; self.l = self.mat.node_tree.links
        self.bsdf = next(x for x in self.n if x.type == 'BSDF_PRINCIPLED')
        self.co = self.n.new('ShaderNodeTexCoord').outputs['Object']

    def noeud(self, t, entrees=None, **props):
        x = self.n.new(t)
        for k, v in props.items(): setattr(x, k, v)
        for k, v in (entrees or {}).items(): self.brancher(v, x.inputs[k])
        return x

    def brancher(self, v, entree):
        if isinstance(v, bpy.types.NodeSocket): self.l.new(v, entree)
        else: entree.default_value = v

    def tex(self, nom, echelle, donnees=False, rot=(0, 0, 0)):
        m = self.noeud('ShaderNodeMapping', {'Vector': self.co, 'Scale': (echelle,) * 3, 'Rotation': rot})
        t = self.noeud('ShaderNodeTexImage', {'Vector': m.outputs[0]}, image=image(nom, donnees), projection='BOX', projection_blend=.25)
        return t.outputs['Color']

    def gris(self, c): return self.noeud('ShaderNodeRGBToBW', {'Color': c}).outputs[0]

    def bruit(self, f, detail=4, rug=.55):
        return self.noeud('ShaderNodeTexNoise', {'Vector': self.co, 'Scale': f, 'Detail': detail, 'Roughness': rug}).outputs[0]

    def plage(self, v, a, b, c=0, d=1):
        return self.noeud('ShaderNodeMapRange', {'Value': v, 'From Min': a, 'From Max': b, 'To Min': c, 'To Max': d}, clamp=True, interpolation_type='SMOOTHSTEP').outputs[0]

    def math(self, op, a, b=0.0):
        x = self.noeud('ShaderNodeMath', operation=op); self.brancher(a, x.inputs[0]); self.brancher(b, x.inputs[1]); return x.outputs[0]

    def mel(self, f, a, b, mode='MIX'):
        x = self.noeud('ShaderNodeMix', data_type='RGBA', blend_type=mode)
        self.brancher(f, x.inputs[0]); self.brancher(a, x.inputs[6]); self.brancher(b, x.inputs[7]); return x.outputs[2]

    def hauteur(self): return self.noeud('ShaderNodeSeparateXYZ', {'Vector': self.co}).outputs[2]

    def aretes(self): return self.noeud('ShaderNodeNewGeometry').outputs['Pointiness']

    def finir(self, couleur, rugosite, relief=None, force=.4, dist=.004, metal=0.0):
        self.brancher(couleur, self.bsdf.inputs['Base Color']); self.brancher(rugosite, self.bsdf.inputs['Roughness'])
        self.brancher(metal, self.bsdf.inputs['Metallic'])
        if relief is not None:
            b = self.noeud('ShaderNodeBump', {'Height': relief, 'Strength': force, 'Distance': dist})
            self.l.new(b.outputs[0], self.bsdf.inputs['Normal'])
        return self.mat


def srgb(h):
    h = h.lstrip('#'); c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(x / 12.92 if x <= .04045 else ((x + .055) / 1.055) ** 2.4 for x in c) + (1,)


# --- rendu, cuisson, export ------------------------------------------------------------
def cycles(ech=32):
    s = bpy.context.scene; s.render.engine = 'CYCLES'
    p = bpy.context.preferences.addons['cycles'].preferences
    for t in ('OPTIX', 'CUDA'):
        try:
            p.compute_device_type = t; p.get_devices()
            for d in p.devices: d.use = d.type == t
            s.cycles.device = 'GPU'; break
        except TypeError: pass
    s.cycles.samples = ech; s.cycles.use_denoising = True
    return s


def deplier(ob, marge=.004, angle=62):
    bpy.ops.object.select_all(action='DESELECT'); ob.select_set(True); bpy.context.view_layer.objects.active = ob
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(angle), island_margin=marge, area_weight=.3)
    bpy.ops.object.mode_set(mode='OBJECT')


def cuire(ob, taille, sorties, ech_ao=48):
    """Cuit couleur, occlusion, relief et rugosité dans des images de taille x taille."""
    s = cycles(8); bpy.ops.object.select_all(action='DESELECT'); ob.select_set(True); bpy.context.view_layer.objects.active = ob
    res = {}
    for nom, typ, ech, donnees in (('ao', 'AO', ech_ao, True), ('normale', 'NORMAL', 4, True), ('rugosite', 'ROUGHNESS', 4, True)):
        im = bpy.data.images.new(nom, taille, taille, alpha=False, float_buffer=False)
        if donnees: im.colorspace_settings.name = 'Non-Color'
        for m in ob.data.materials:
            n = m.node_tree.nodes; t = n.get('CUISSON') or n.new('ShaderNodeTexImage'); t.name = 'CUISSON'; t.image = im; n.active = t; t.select = True
        s.cycles.samples = ech
        bpy.ops.object.bake(type=typ, margin=8, use_clear=True)
        a = np.empty(taille * taille * 4, np.float32); im.pixels.foreach_get(a); res[nom] = a.reshape(taille, taille, 4)
    res['couleur'] = cuire_entree(ob, taille, 'Base Color', False)
    return res


def cuire_entree(ob, taille, entree, donnees=True):
    """Cuit une entrée de la matière en la faisant passer par l'émission. La cuisson « diffuse » rend les métaux noirs."""
    im = bpy.data.images.new(entree, taille, taille, alpha=False); defaire = []
    if donnees: im.colorspace_settings.name = 'Non-Color'
    for m in ob.data.materials:
        t = m.node_tree; n = t.nodes; b = next(x for x in n if x.type == 'BSDF_PRINCIPLED'); so = next(x for x in n if x.type == 'OUTPUT_MATERIAL'); e = n.new('ShaderNodeEmission'); src = b.inputs[entree]
        if src.links: t.links.new(src.links[0].from_socket, e.inputs[0])
        else: v = src.default_value; e.inputs[0].default_value = tuple(v) if hasattr(v, '__len__') else (v,) * 3 + (1,)
        t.links.new(e.outputs[0], so.inputs[0]); n['CUISSON'].image = im; n.active = n['CUISSON']; defaire.append((t, b, so, e))
    bpy.context.scene.cycles.samples = 2; bpy.ops.object.bake(type='EMIT', margin=8, use_clear=True)
    for t, b, so, e in defaire: t.links.new(b.outputs[0], so.inputs[0]); t.nodes.remove(e)
    a = np.empty(taille * taille * 4, np.float32); im.pixels.foreach_get(a); return a.reshape(taille, taille, 4)


def enregistrer(a, chemin, q=88):
    """a : tableau (h, l, 3 ou 4) entre 0 et 1, première ligne en bas."""
    h, l = a.shape[:2]; im = bpy.data.images.new('sortie', l, h, alpha=False)
    b = np.ones((h, l, 4), np.float32); b[..., :a.shape[2]] = a; b[..., 3] = 1
    im.pixels.foreach_set(b.ravel()); im.filepath_raw = chemin; im.file_format = 'PNG'; im.save(); bpy.data.images.remove(im)


def reduire(ob, ratio, nom):
    d = ob.copy(); d.data = ob.data.copy(); d.name = nom; bpy.context.collection.objects.link(d)
    m = d.modifiers.new('r', 'DECIMATE'); m.ratio = ratio; m.use_collapse_triangulate = True
    return d


def exporter(ob, noms_os=None, couleurs=False):
    """Renvoie un dict JSON : positions int16, normales int8, uv uint16, os et poids uint8."""
    dg = bpy.context.evaluated_depsgraph_get(); ev = ob.evaluated_get(dg); me = ev.to_mesh(); me.calc_loop_triangles()
    nl = len(me.loops); vi = np.empty(nl, np.int32); me.loops.foreach_get('vertex_index', vi)
    co = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
    no = np.empty(nl * 3, np.float32); me.corner_normals.foreach_get('vector', no); no = no.reshape(-1, 3)
    uv = np.zeros((nl, 2), np.float32)
    if me.uv_layers: a = np.empty(nl * 2, np.float32); me.uv_layers.active.data.foreach_get('uv', a); uv = a.reshape(-1, 2)
    tri = np.empty(len(me.loop_triangles) * 3, np.int32); me.loop_triangles.foreach_get('loops', tri)
    mi = np.empty(len(me.loop_triangles), np.int32); me.loop_triangles.foreach_get('material_index', mi)
    p = co[vi]; P = np.stack([p[:, 0], p[:, 2], -p[:, 1]], 1); N = np.stack([no[:, 0], no[:, 2], -no[:, 1]], 1)
    cles = [np.round(P * 5000).astype(np.int32), np.round(N * 60).astype(np.int32), np.round(uv * 8192).astype(np.int32)]
    if couleurs:
        a = np.empty(nl * 4, np.float32); me.color_attributes.active_color.data.foreach_get('color', a); C = a.reshape(-1, 4)[:, :3]
        cles.append(np.round(C * 64).astype(np.int32))
    _, prem, inv = np.unique(np.concatenate(cles, 1), axis=0, return_index=True, return_inverse=True); inv = inv.ravel()
    ordre = np.argsort(mi, kind='stable'); T = tri.reshape(-1, 3)[ordre]; mi = mi[ordre]
    idx = inv[T].astype(np.uint32)
    ech = float(np.abs(P).max()) or 1; umin, umax = float(uv.min()), float(uv.max()); du = (umax - umin) or 1
    b64 = lambda a: base64.b64encode(a.tobytes()).decode()
    d = {'n': len(prem), 't': len(idx), 'ech': ech, 'uv0': umin, 'uv1': du,
         'pos': b64(np.round(P[prem] / ech * 32767).astype(np.int16)), 'nor': b64(np.round(np.clip(N[prem], -1, 1) * 127).astype(np.int8)),
         'uv': b64(np.round((uv[prem] - umin) / du * 65535).astype(np.uint16)),
         'idx': b64(idx.astype(np.uint16) if len(prem) < 65536 else idx), 'idx32': len(prem) >= 65536}
    if couleurs: d['cou'] = b64(np.round(np.clip(C[prem], 0, 1) * 255).astype(np.uint8))
    noms = [m.name for m in me.materials]
    d['groupes'] = [{'mat': noms[k], 'debut': int(np.argmax(mi == k)) * 3, 'nb': int((mi == k).sum()) * 3} for k in range(len(noms)) if (mi == k).any()]
    if noms_os:
        J = np.zeros((len(me.vertices), 2), np.uint8); W = np.zeros((len(me.vertices), 2), np.float32); num = {g.index: noms_os.index(g.name) for g in ob.vertex_groups}
        for v in me.vertices:
            g = sorted(((x.weight, num[x.group]) for x in v.groups), reverse=True)[:2]; s = sum(x[0] for x in g) or 1
            for k, (w, b) in enumerate(g): J[v.index, k] = b; W[v.index, k] = w / s
        d['os'] = b64(J[vi][prem]); d['poids'] = b64(np.round(W[vi][prem] * 255).astype(np.uint8))
    ev.to_mesh_clear(); return d


def apercu(chemin, cible=(0, 0, .9), dist=3.2, angles=((25, 12), (155, 14), (40, 50)), taille=560, focale=60, ech=40, soleil=3.2):
    """Rend une planche de vues pour juger le modèle."""
    s = cycles(ech); s.render.resolution_x = s.render.resolution_y = taille; s.view_settings.view_transform = 'AgX'
    w = bpy.data.worlds.new('m'); s.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (.55, .62, .72, 1); w.node_tree.nodes['Background'].inputs[1].default_value = .7
    L = bpy.data.lights.new('soleil', 'SUN'); L.energy = soleil; L.angle = .03; L.color = (1, .9, .76); lo = bpy.data.objects.new('soleil', L); lo.rotation_euler = (math.radians(48), 0, math.radians(-38)); bpy.context.collection.objects.link(lo)
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); cam.data.lens = focale; bpy.context.collection.objects.link(cam); s.camera = cam
    vues = []
    for i, (az, el) in enumerate(angles):
        a, e = math.radians(az), math.radians(el); c = Vector(cible)
        cam.location = c + Vector((math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e))) * dist
        cam.rotation_euler = (c - cam.location).to_track_quat('-Z', 'Y').to_euler()
        f = f'{chemin}.{i}.png'; s.render.filepath = f; bpy.ops.render.render(write_still=True)
        im = bpy.data.images.load(f); a = np.empty(taille * taille * 4, np.float32); im.pixels.foreach_get(a); vues.append(a.reshape(taille, taille, 4)); os.remove(f)
    enregistrer(np.concatenate(vues, 1)[..., :3], chemin)
