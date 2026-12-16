# render.py / export.py가 같이 쓰는 부분: 설정 읽기, GLB 불러오기, 네모 받침 자르기, 크기 맞추기
import bpy, sys, json
import numpy as np
from mathutils import Vector


def load_job():
    return json.load(open(sys.argv[sys.argv.index('--') + 1], encoding='utf-8'))


def import_glb(path):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=path)
    return [o for o in bpy.context.scene.objects if o.type == 'MESH']


def bake_transforms(meshes):
    """부모를 풀고 위치·크기를 메시에 적용 → 메시 좌표 = 화면 좌표"""
    for o in meshes:
        mw = o.matrix_world.copy(); o.parent = None; o.matrix_world = mw
        o.data.transform(o.matrix_world); o.matrix_world.identity()
    bpy.context.view_layer.update()


def cut_plinth(meshes):
    """받침대 아래 네모 받침 잘라내기: 아래쪽 20% 안에서 폭이 바닥 폭의 80% 아래로 갑자기 줄어드는 높이를 찾아 그 아래를 지움"""
    import bmesh
    vs = np.array([v.co[:] for o in meshes for v in o.data.vertices])
    z0 = vs[:, 2].min(); H = vs[:, 2].max() - z0; step = H * 0.005

    def width(z):
        xs = vs[(vs[:, 2] >= z) & (vs[:, 2] < z + step), 0]
        return xs.max() - xs.min() if len(xs) > 3 else 0

    W0 = max(width(z0 + i * step) for i in range(3)); zc = None
    for i in range(1, 40):
        if width(z0 + i * step) < 0.8 * W0:
            zc = z0 + i * step; break
    if zc is None:
        print('KIT_NOTE cut: 네모 받침을 찾지 못해 자르지 않았어요'); return
    for o in meshes:
        bm = bmesh.new(); bm.from_mesh(o.data)
        bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, 0, zc), plane_no=(0, 0, 1), clear_inner=True)
        bm.to_mesh(o.data); bm.free(); o.data.update()
    print('KIT_NOTE cut: 아래 %.1f%% 잘라냄' % ((zc - z0) / H * 100))


def normalize(meshes, height=2.0):
    """높이 2.0, 바닥 z=0, 가로 가운데"""
    pts = [o.matrix_world @ Vector(c) for o in meshes for c in o.bound_box]
    mn = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
    mx = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
    s = height / (mx.z - mn.z)
    for o in [o for o in bpy.context.scene.objects if o.parent is None]:
        o.scale *= s
        o.location = (o.location - Vector(((mn.x + mx.x) / 2, (mn.y + mx.y) / 2, mn.z))) * s
    bpy.context.view_layer.update()


def base_color_image(mat):
    """재질의 Principled BSDF와, Base Color에 연결된 그림 노드(없으면 None)"""
    if not mat or not mat.use_nodes: return None, None
    bsdf = next((n for n in mat.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'), None)
    if not bsdf: return None, None
    lk = bsdf.inputs['Base Color'].links
    src = lk[0].from_node if lk and lk[0].from_node.type == 'TEX_IMAGE' else None
    return bsdf, src
