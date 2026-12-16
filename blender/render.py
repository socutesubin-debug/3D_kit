# 미리보기·웹 사진용 촬영: 모든 항목을 같은 석고색·조명·카메라로 찍어 투명 PNG로 저장
# job: { glb, out, cut, style: { ivory, texMix, bright, contrast, roughness, subsurface }, render: { width, height, samples, lens, fill, device } }
import bpy, sys, os, math
from mathutils import Vector
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit_common import load_job, import_glb, bake_transforms, cut_plinth, normalize, base_color_image

job = load_job(); S = job['style']; R = job['render']
meshes = import_glb(job['glb'])   # 빈 장면을 새로 만든 뒤 불러옴 → 장면은 그다음에 잡아야 함
sc = bpy.context.scene
if job.get('cut'):
    bake_transforms(meshes); cut_plinth(meshes)
normalize(meshes)

# 재질: 원래 무늬의 밝기만 남기고 색은 모두 같은 석고색 (결과 = IVORY × (1 − mix + mix × 밝기보정(흑백(원래 색))))
ivory = (*S['ivory'], 1)
for o in meshes:
    for slot in o.material_slots:
        bsdf, img = base_color_image(slot.material)
        if not bsdf: continue
        nt = slot.material.node_tree
        mix = nt.nodes.new('ShaderNodeMix'); mix.data_type = 'RGBA'; mix.blend_type = 'MULTIPLY'
        mix.inputs['Factor'].default_value = S['texMix']; mix.inputs['A'].default_value = ivory
        if img:
            bw = nt.nodes.new('ShaderNodeRGBToBW'); br = nt.nodes.new('ShaderNodeBrightContrast')
            br.inputs['Bright'].default_value = S['bright']; br.inputs['Contrast'].default_value = S['contrast']
            nt.links.new(img.outputs['Color'], bw.inputs['Color']); nt.links.new(bw.outputs['Val'], br.inputs['Color'])
            nt.links.new(br.outputs['Color'], mix.inputs['B'])
        else:
            mix.inputs['B'].default_value = (1, 1, 1, 1)
        nt.links.new(mix.outputs['Result'], bsdf.inputs['Base Color'])
        for k in ('Roughness', 'Metallic'):
            for l in list(bsdf.inputs[k].links): nt.links.remove(l)
        bsdf.inputs['Roughness'].default_value = S['roughness']; bsdf.inputs['Metallic'].default_value = 0.0
        if 'Specular IOR Level' in bsdf.inputs: bsdf.inputs['Specular IOR Level'].default_value = 0.35
        if 'Subsurface Weight' in bsdf.inputs:
            bsdf.inputs['Subsurface Weight'].default_value = S['subsurface']
            bsdf.inputs['Subsurface Radius'].default_value = (0.06, 0.05, 0.04)

# 조명: 왼쪽 위 주광(따뜻) + 오른쪽 보조광(차가움) + 뒤 테두리광 + 은은한 주변광
def area(name, loc, energy, size, color):
    d = bpy.data.lights.new(name, 'AREA'); d.energy = energy; d.size = size; d.color = color
    o = bpy.data.objects.new(name, d); sc.collection.objects.link(o); o.location = loc
    o.rotation_euler = (Vector((0, 0, 1.1)) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
area('key', (-2.6, -3.2, 3.4), 420, 2.2, (1, 0.93, 0.84))
area('fill', (3.0, -2.6, 1.6), 140, 3.0, (0.95, 0.96, 1.0))
area('rim', (0.8, 3.0, 3.0), 260, 1.6, (1, 0.97, 0.92))
w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True
w.node_tree.nodes['Background'].inputs['Color'].default_value = (0.9, 0.87, 0.82, 1)
w.node_tree.nodes['Background'].inputs['Strength'].default_value = 0.35

# 카메라: 정면, 살짝 아래에서. 높이 2.0이 화면 높이의 fill 비율이 되게
dist = 9.2
cd = bpy.data.cameras.new('cam'); cd.sensor_fit = 'VERTICAL'; cd.sensor_height = 24
cd.lens = 24 * dist / (2.0 / R['fill'])
cam = bpy.data.objects.new('cam', cd); sc.collection.objects.link(cam); sc.camera = cam
cam.location = (0, -dist, 1.15); cam.rotation_euler = (math.radians(89), 0, 0)

sc.render.engine = 'CYCLES'
sc.cycles.samples = R['samples']; sc.cycles.use_denoising = True
if R.get('device', 'auto') != 'cpu':
    try:
        prefs = bpy.context.preferences.addons['cycles'].preferences
        for t in ('OPTIX', 'CUDA', 'HIP', 'METAL', 'ONEAPI'):
            try:
                prefs.compute_device_type = t; prefs.get_devices()
                if any(d.type == t for d in prefs.devices):
                    for d in prefs.devices: d.use = True
                    sc.cycles.device = 'GPU'; break
            except Exception: pass
    except Exception: pass
sc.render.film_transparent = True
sc.render.resolution_x, sc.render.resolution_y = R['width'], R['height']
sc.render.image_settings.file_format = 'PNG'; sc.render.image_settings.color_mode = 'RGBA'
sc.view_settings.view_transform = 'Standard'; sc.view_settings.look = 'Medium Contrast'
sc.render.filepath = job['out']
bpy.ops.render.render(write_still=True)
print('KIT_OK render', job['out'])
