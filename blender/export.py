# 웹용 3D 만들기 1단계: (plaster) render.py와 같은 석고색을 GLB 색 그림(baseColor)에 직접 입혀서 저장
# (웹 3D 화면은 색 그림을 그대로 쓰기 때문에, 색을 그림에 입혀야 사진과 3D 색이 같아짐)
# (original) 색은 그대로, 받침 자르기(cut)가 있을 때만 이 단계를 거침
# job: { glb, out, cut, style: { color, ivory, texMix, bright, contrast, exportRoughness } }
import bpy, sys, os
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit_common import load_job, import_glb, bake_transforms, cut_plinth, base_color_image

job = load_job(); S = job['style']
meshes = import_glb(job['glb'])
if job.get('cut'):
    bake_transforms(meshes); cut_plinth(meshes)

IVORY = np.array(S['ivory'])
def to_lin(c): return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
def to_srgb(c): return np.where(c <= 0.0031308, c * 12.92, 1.055 * np.power(np.clip(c, 0, None), 1 / 2.4) - 0.055)
a = 1 + S['contrast']; b = S['bright'] - S['contrast'] * 0.5   # Blender Bright/Contrast 노드와 같은 식

done = set()
for o in (meshes if S.get('color') == 'plaster' else []):   # original이면 색·재질은 그대로 두고 (받침 자르기만 하고) 내보냄
    for slot in o.material_slots:
        bsdf, node = base_color_image(slot.material)
        if not bsdf: continue
        if node and node.image and node.image.name not in done:
            img = node.image; w, h = img.size
            px = np.empty(w * h * 4, dtype=np.float32); img.pixels.foreach_get(px); px = px.reshape(-1, 4)
            bw = to_lin(px[:, :3]) @ np.array([0.2126, 0.7152, 0.0722])
            k = (1 - S['texMix']) + S['texMix'] * np.maximum(a * bw + b, 0)
            px[:, :3] = to_srgb(np.clip(IVORY[None, :] * k[:, None], 0, 1))
            img.pixels.foreach_set(px.ravel()); img.update(); img.file_format = 'PNG'; img.pack()
            done.add(img.name)
        elif not node:
            bsdf.inputs['Base Color'].default_value = (*S['ivory'], 1)
        nt = slot.material.node_tree
        for key in ('Roughness', 'Metallic'):
            for l in list(bsdf.inputs[key].links): nt.links.remove(l)
        bsdf.inputs['Roughness'].default_value = S['exportRoughness']; bsdf.inputs['Metallic'].default_value = 0.0

bpy.ops.export_scene.gltf(filepath=job['out'], export_format='GLB', export_image_format='AUTO', export_apply=True)
print('KIT_OK export', job['out'])
