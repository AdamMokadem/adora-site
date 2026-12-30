# Décor du site Adora (site/decor/comptoir*.webp) : le « A » du logo en métal sur un comptoir, le soir. Rendu avec Blender (Cycles).
# Usage : pip install bpy, puis python scripts/comptoir.py sortie.png LARGEUR HAUTEUR échantillons [tel] ; enregistrer ensuite en WebP.
import bpy, bmesh, sys, math, re, random, os
from mathutils import Vector
out, W, H, N = sys.argv[1], *map(int, sys.argv[2:5])
TEL = 'tel' in sys.argv
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
PETROLE, TURQUOISE, MENTHE, CHAUD = (.006, .044, .061), (0, .38, .38), (.23, .69, .63), (1, .62, .32)

def matiere(nom, col, metal=0., rug=.4, vernis=0., lueur=0.):
    m = bpy.data.materials.new(nom); m.use_nodes = True; b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*col, 1); b.inputs["Metallic"].default_value = metal; b.inputs["Roughness"].default_value = rug
    b.inputs["Coat Weight"].default_value = vernis; b.inputs["Coat Roughness"].default_value = .05
    if lueur: b.inputs["Emission Color"].default_value = (*col, 1); b.inputs["Emission Strength"].default_value = lueur
    return m
def boite(pos, taille, mat):
    bpy.ops.mesh.primitive_cube_add(size=1, location=pos); o = bpy.context.object; o.scale = taille; o.data.materials.append(mat); return o

# Le « A », tracé exact de site/logo.svg
svg = open(os.environ.get('LOGO', 'site/logo.svg')).read()
d = re.search(r'id="a"[^>]* d="([^"]+)"', svg).group(1)
traces, cur = [], None
for cmd, args in re.findall(r'([A-Za-z])([^A-Za-z]*)', d):
    v = [float(x) for x in re.findall(r'-?[\d.]+', args)]
    if cmd == 'M': cur = [(v[0], v[1])]; traces.append(cur); v = v[2:]; cmd = 'L'
    if cmd == 'L': cur += list(zip(v[::2], v[1::2]))
    elif cmd == 'C':
        for i in range(0, len(v), 6):
            p0, p1, p2, p3 = cur[-1], v[i:i+2], v[i+2:i+4], v[i+4:i+6]
            for k in range(1, 5):
                t = k / 4; cur.append(tuple((1-t)**3*p0[j] + 3*(1-t)**2*t*p1[j] + 3*(1-t)*t*t*p2[j] + t**3*p3[j] for j in (0, 1)))
    elif cmd not in 'Zz': raise SystemExit('commande SVG non gérée : ' + cmd)
traces = [t for t in traces if max(x for x, _ in t) - min(x for x, _ in t) > 20]
xs = [x for t in traces for x, _ in t]; ys = [y for t in traces for _, y in t]
print('tracés', len(traces), [(round(min(x for x, _ in t)), round(max(x for x, _ in t)), round(min(y for _, y in t)), round(max(y for _, y in t))) for t in traces])
ech = 2.6 / (max(ys) - min(ys)); mx = (max(xs) + min(xs)) / 2
racine = bpy.data.objects.new("logo", None); sc.collection.objects.link(racine)
def piece(pts, mat, y):
    c = bpy.data.curves.new("p", "CURVE"); c.dimensions = "2D"; c.fill_mode = "BOTH"; c.extrude = .24; c.bevel_depth = .035; c.bevel_resolution = 5; c.offset = -.03
    propre = [p for i, p in enumerate(pts) if math.dist(p, pts[i-1]) > 3]
    s = c.splines.new("POLY"); s.points.add(len(propre) - 1); s.use_cyclic_u = True
    for p, (a, b) in zip(s.points, propre): p.co = ((a - mx) * ech, (max(ys) - b) * ech, 0, 1)
    o = bpy.data.objects.new("p", c); sc.collection.objects.link(o); c.materials.append(mat); o.parent = racine
    o.rotation_euler = (math.pi / 2, 0, 0); o.location.y = y
clair, vif = matiere("argent", (.62, .93, .89), 1, .14, 1), matiere("turquoise", (0, .47, .47), 1, .15, 1)
traces.sort(key=lambda t: -(max(y for _, y in t) - min(y for _, y in t)))
for i, t in enumerate(traces): piece(t, vif if i == 0 else clair, -.0 if i == 0 else -.1)
racine.scale = (.82,) * 3 if TEL else (.74,) * 3
racine.location = (0, 0, .03) if TEL else (2.45, 0, .03); racine.rotation_euler.z = math.radians(-20 if TEL else -24)

# Comptoir de pierre sombre, vernie
pierre = matiere("pierre", (.008, .05, .062), 0, .16, .6)
n, l = pierre.node_tree.nodes, pierre.node_tree.links
b, z, r = n["Principled BSDF"], n.new("ShaderNodeTexNoise"), n.new("ShaderNodeMapRange")
z.inputs["Scale"].default_value = 5; z.inputs["Detail"].default_value = 8
r.inputs["To Min"].default_value = .1; r.inputs["To Max"].default_value = .3
l.new(z.outputs["Fac"], r.inputs[0]); l.new(r.outputs[0], b.inputs["Roughness"])
boite((0, 0, -.5), (60, 5, 1), pierre)

# La boutique au fond, floue : mur, étagères garnies, suspensions
random.seed(4)
mur = matiere("mur", (.004, .035, .045), 0, .8)
boite((0, 13, 3), (60, .3, 20), mur)
bois = matiere("bois", (.02, .07, .08), 0, .5)
pots = [matiere("pot%d" % i, c, 0, .35) for i, c in enumerate([(.02, .2, .21), MENTHE, (.75, .85, .83), (.01, .1, .13), (.0, .3, .3)])]
for h in (1.1, 2.9, 4.7):
    boite((0, 12, h), (34, 1.2, .12), bois)
    boite((0, 12.6, h - .12), (34, .06, .05), matiere("led", MENTHE, 0, .5, 0, 1.1))
    x = -16
    while x < 16:
        l1, h1 = random.uniform(.3, .75), random.uniform(.45, 1.25)
        if random.random() < .8: boite((x, 12, h + .06 + h1 / 2), (l1, .6, h1), random.choice(pots))
        x += l1 + random.uniform(.12, .5)
for x, y, h in [(-8.4, 9, 4.6), (-4.6, 8, 4.95), (-.9, 8.6, 4.5), (3, 8, 5), (6.7, 9, 4.6), (10.4, 8, 4.9)]:
    bpy.ops.mesh.primitive_uv_sphere_add(radius=.26, location=(x, y, h)); bpy.context.object.data.materials.append(matiere("ampoule", (1, .78, .52), 0, .5, 0, 26))

def lampe(pos, vise, taille, force, col=(1, 1, 1)):
    d = bpy.data.lights.new("l", "AREA"); d.shape = "RECTANGLE"; d.size, d.size_y = taille; d.energy = force; d.color = col
    o = bpy.data.objects.new("l", d); sc.collection.objects.link(o); o.location = pos; o.rotation_euler = (Vector(vise) - Vector(pos)).to_track_quat("-Z", "Y").to_euler(); o.visible_camera = False
c = racine.location
lampe((c.x - 5, -5, 5), (c.x, 0, 1.2), (1.2, 5), 520, (.85, 1, .98))
lampe((c.x + 4.5, -2.5, 3.5), (c.x, 0, 1.2), (1, 5), 420, (.4, .95, .92))
lampe((c.x + 1, 4, 5.5), (c.x, 0, 1), (6, 1.2), 520, (.6, 1, .97))
lampe((c.x - 2, -8, 1), (c.x, 0, 1.3), (8, 1), 110, (.6, 1, .97))
lampe((c.x - 7, -7, 2.2), (c.x - .8, 0, .5), (4, 3), 130, (.8, 1, .97))
lampe((0, 8, 8), (0, 13, 3), (24, 2), 130, (.15, .8, .8))
w = bpy.data.worlds.new("w"); sc.world = w; w.use_nodes = True; w.node_tree.nodes["Background"].inputs[0].default_value = (.004, .03, .038, 1)

cam = bpy.data.cameras.new("c"); co = bpy.data.objects.new("c", cam); sc.collection.objects.link(co); sc.camera = co
if TEL: cam.lens = 62; co.location = (0, -10.5, 2.3); vise = Vector((0, 0, 1.75)); cam.sensor_fit = "VERTICAL"
else: cam.lens = 46; co.location = (0, -10, 2.4); vise = Vector((0, 0, 1.75))
co.rotation_euler = (vise - co.location).to_track_quat("-Z", "Y").to_euler()
cam.dof.use_dof = True; cam.dof.focus_distance = (Vector(racine.location) - co.location).length; cam.dof.aperture_fstop = .085
sc.render.engine = "CYCLES"; sc.cycles.samples = N; sc.cycles.use_denoising = True; sc.cycles.sample_clamp_indirect = 5
sc.view_settings.view_transform = "Khronos PBR Neutral"
sc.render.resolution_x, sc.render.resolution_y = W, H
sc.render.image_settings.file_format = "PNG"; sc.render.filepath = os.path.abspath(out)
bpy.ops.render.render(write_still=True)
