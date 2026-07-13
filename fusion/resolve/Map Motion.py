#!/usr/bin/env python3
"""Map Motion importer for the DaVinci Resolve Fusion page.

Installed under Fusion/Scripts/Utility and launched from Workspace > Scripts.
Uses only Python's standard library and Resolve/Fusion's bundled scripting API.
"""

import hashlib
import json
import math
import os
import pathlib
import platform
import urllib.parse
import urllib.request

APP_ID = "network.filip.mapmotion.resolve"
SCRIPT_VERSION = 10
DEFAULT_SERVER = "__MAP_MOTION_SERVER__"
CONFIG_DIR = pathlib.Path.home() / ".map-motion"
CONFIG_FILE = CONFIG_DIR / "resolve.json"
CACHE_DIR = pathlib.Path.home() / "Movies" / "Map Motion"
MACRO_FILE = CONFIG_DIR / "Map Motion Plane.setting"

MAP_PLANE_MACRO = r'''{
    Tools = ordered() {
        __NAME__ = MacroOperator {
            Inputs = ordered() {
                Shape = InstanceInput { SourceOp = "MM_InternalTransform", Source = "Input", Name = "Shape", },
                XOffset = InstanceInput { SourceOp = "MM_InternalTransform", Source = "XOffset", Page = "Managed", IC_Visible = false, Default = 0, },
                YOffset = InstanceInput { SourceOp = "MM_InternalTransform", Source = "YOffset", Page = "Managed", IC_Visible = false, Default = 0, },
                XSize = InstanceInput { SourceOp = "MM_InternalTransform", Source = "XSize", Page = "Managed", IC_Visible = false, Default = 1, },
                YSize = InstanceInput { SourceOp = "MM_InternalTransform", Source = "YSize", Page = "Managed", IC_Visible = false, Default = 1, },
                Rotation = InstanceInput { SourceOp = "MM_InternalTransform", Source = "Rotation", Page = "Managed", IC_Visible = false, Default = 0, },
                Width = InstanceInput { SourceOp = "MM_InternalRender", Source = "Width", Page = "Managed", IC_Visible = false, Default = 1920, },
                Height = InstanceInput { SourceOp = "MM_InternalRender", Source = "Height", Page = "Managed", IC_Visible = false, Default = 1080, },
            },
            Outputs = {
                Output = InstanceOutput { SourceOp = "MM_InternalRender", Source = "Output", },
            },
            Tools = ordered() {
                MM_InternalTransform = sTransform {
                    CtrlWShown = false,
                    ViewInfo = OperatorInfo { Pos = { 0, 0 } },
                },
                MM_InternalRender = sRender {
                    CtrlWShown = false,
                    Inputs = {
                        Input = Input { SourceOp = "MM_InternalTransform", Source = "Output", },
                    },
                    ViewInfo = OperatorInfo { Pos = { 1, 0 } },
                },
            },
            Colors = { TileColor = { R = 0.31, G = 0.48, B = 0.62 }, },
            ViewInfo = GroupInfo { Pos = { 0, 0 } },
        },
    },
}'''


def resolve_objects():
    try:
        r = resolve  # noqa: F821 - injected by Resolve
    except NameError:
        try:
            r = bmd.scriptapp("Resolve")  # noqa: F821 - injected by Resolve
        except Exception:
            r = None
    if not r:
        raise RuntimeError("DaVinci Resolve scripting API is unavailable")
    return r, r.Fusion()


resolve_app, fusion_app = resolve_objects()


def load_config():
    try:
        with CONFIG_FILE.open("r", encoding="utf-8") as handle:
            return json.load(handle)
    except (OSError, ValueError):
        return {"server": DEFAULT_SERVER}


def save_config(server):
    CONFIG_DIR.mkdir(parents=True, exist_ok=True)
    with CONFIG_FILE.open("w", encoding="utf-8") as handle:
        json.dump({"server": server}, handle, indent=2)


def api_json(url):
    request = urllib.request.Request(url, headers={"User-Agent": "MapMotion-Resolve/1"})
    with urllib.request.urlopen(request, timeout=20) as response:
        return json.loads(response.read().decode("utf-8"))


def report_link(server, manifest, timeline_item):
    if not manifest.get("scene_id"):
        return
    manager, project, timeline = current_project_timeline()
    payload = {
        "scene_id": manifest["scene_id"],
        "render_id": manifest["render_id"],
        "project_id": str(project.GetUniqueId() or project.GetName()),
        "project_name": str(project.GetName()),
        "timeline_id": str(timeline.GetUniqueId() or timeline.GetName()),
        "timeline_name": str(timeline.GetName()),
        "clip_name": str(timeline_item.GetName() if timeline_item else manifest.get("scene_name", "")),
        "resolve_version": str(resolve_app.GetVersionString()),
        "machine": platform.node(),
    }
    request = urllib.request.Request(
        server.rstrip("/") + "/api/fusion/links",
        data=json.dumps(payload).encode("utf-8"),
        headers={"User-Agent": "MapMotion-Resolve/1", "Content-Type": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(request, timeout=20) as response:
        response.read()


def render_index(server):
    root = server.rstrip("/")
    payload = api_json(root + "/api/fusion/renders")
    if payload.get("version") != 1:
        raise RuntimeError("Unsupported render-index version")
    return payload.get("renders", [])


def sha256(path):
    digest = hashlib.sha256()
    with open(path, "rb") as handle:
        while True:
            chunk = handle.read(1024 * 1024)
            if not chunk:
                break
            digest.update(chunk)
    return digest.hexdigest()


def asset_info(manifest, role):
    for item in manifest.get("assets", []):
        if item.get("role") == role:
            return item
    raise RuntimeError("Render has no {} asset".format(role))


def cache_manifest(manifest):
    destination = CACHE_DIR / manifest["render_id"]
    destination.mkdir(parents=True, exist_ok=True)
    path = destination / "fusion_manifest.json"
    with path.open("w", encoding="utf-8") as handle:
        json.dump(manifest, handle, indent=2)
    return path


def download_asset(manifest, role, progress=None):
    item = asset_info(manifest, role)
    destination_dir = CACHE_DIR / manifest["render_id"]
    destination_dir.mkdir(parents=True, exist_ok=True)
    destination = destination_dir / item["file"]
    expected_hash = item["sha256"]
    expected_size = int(item["bytes"])
    if destination.exists() and destination.stat().st_size == expected_size and sha256(destination) == expected_hash:
        return destination
    local_root = manifest.get("asset_local_path")
    if local_root:
        local_source = pathlib.Path(local_root) / item["file"]
        if local_source.exists() and local_source.stat().st_size == expected_size and sha256(local_source) == expected_hash:
            try:
                if destination.exists():
                    destination.unlink()
                os.link(str(local_source), str(destination))
                if progress:
                    progress(1.0)
                return destination
            except OSError:
                # Different volumes cannot hard-link. Resolve may safely read the local source directly.
                if progress:
                    progress(1.0)
                return local_source
    source = urllib.parse.urljoin(manifest["asset_base_url"], urllib.parse.quote(item["file"]))
    temporary = pathlib.Path(str(destination) + ".download")
    request = urllib.request.Request(source, headers={"User-Agent": "MapMotion-Resolve/1"})
    with urllib.request.urlopen(request, timeout=60) as response, temporary.open("wb") as output:
        copied = 0
        while True:
            chunk = response.read(1024 * 1024)
            if not chunk:
                break
            output.write(chunk)
            copied += len(chunk)
            if progress and expected_size:
                progress(copied / expected_size)
    if temporary.stat().st_size != expected_size or sha256(temporary) != expected_hash:
        try:
            temporary.unlink()
        except OSError:
            pass
        raise RuntimeError("Downloaded {} failed size/hash verification".format(item["file"]))
    temporary.replace(destination)
    return destination


def mercator(lon, lat):
    radians = max(-85.051129, min(85.051129, float(lat))) * math.pi / 180.0
    return ((float(lon) + 180.0) / 360.0, (1.0 - math.asinh(math.tan(radians)) / math.pi) / 2.0)


def inverse_mercator(x, y):
    lon = x * 360.0 - 180.0
    lat = math.degrees(math.atan(math.sinh(math.pi * (1.0 - 2.0 * y))))
    return lon, max(-85.051129, min(85.051129, lat))


def wrapped_delta(value):
    return ((value + 0.5) % 1.0) - 0.5


def plane_keys(cameras, width, height, reference):
    ref_x, ref_y = mercator(reference["lon"], reference["lat"])
    ref_zoom = float(reference["zoom"])
    ref_rot = float(reference.get("rot", 0.0))
    keys = []
    for camera in cameras:
        center_x, center_y = mercator(camera["lon"], camera["lat"])
        dx = wrapped_delta(ref_x - center_x)
        dy = ref_y - center_y
        rotation = float(camera.get("rot", 0.0))
        angle = rotation * math.pi / 180.0
        world = 512.0 * (2.0 ** float(camera["zoom"]))
        x = width / 2.0 + world * (math.cos(angle) * dx + math.sin(angle) * dy)
        y = height / 2.0 + world * (-math.sin(angle) * dx + math.cos(angle) * dy)
        keys.append({
            "frame": int(camera["frame"]),
            "center": (x / width, 1.0 - y / height),
            "size": 2.0 ** (float(camera["zoom"]) - ref_zoom),
            "angle": rotation - ref_rot,
        })
    return keys


def anchor_keys(cameras, width, height, lon, lat):
    point_x, point_y = mercator(lon, lat)
    keys = []
    for camera in cameras:
        center_x, center_y = mercator(camera["lon"], camera["lat"])
        dx = wrapped_delta(point_x - center_x)
        dy = point_y - center_y
        rotation = float(camera.get("rot", 0.0))
        angle = rotation * math.pi / 180.0
        world = 512.0 * (2.0 ** float(camera["zoom"]))
        x = width / 2.0 + world * (math.cos(angle) * dx + math.sin(angle) * dy)
        y = height / 2.0 + world * (-math.sin(angle) * dx + math.cos(angle) * dy)
        keys.append({"frame": int(camera["frame"]), "center": (x / width, 1.0 - y / height)})
    return keys


def as_point(value, fallback=(0.5, 0.5)):
    if value is None:
        return fallback
    if isinstance(value, (list, tuple)) and len(value) >= 2:
        return float(value[0]), float(value[1])
    if isinstance(value, dict):
        for x_key, y_key in ((1, 2), ("1", "2"), ("X", "Y"), ("x", "y")):
            if x_key in value and y_key in value:
                return float(value[x_key]), float(value[y_key])
    return fallback


def point_value(x, y):
    return {1: float(x), 2: float(y)}


def tools(comp):
    result = comp.GetToolList(False)
    return list(result.values()) if result else []


def tool_by_name(comp, name):
    try:
        return comp.FindTool(name)
    except Exception:
        for tool in tools(comp):
            if tool.GetAttrs().get("TOOLS_Name") == name:
                return tool
    return None


def tool_by_regid(comp, regid):
    for tool in tools(comp):
        if tool.GetAttrs().get("TOOLS_RegID") == regid:
            return tool
    return None


def set_name(tool, name):
    tool.SetAttrs({"TOOLS_Name": name})


def managed_modifier(comp, owner, data_key, regid, suffix):
    existing_name = owner.GetData(data_key)
    modifier = tool_by_name(comp, str(existing_name)) if existing_name else None
    if modifier is None:
        modifier = comp.AddTool(regid, -32768, -32768)
        if modifier is None:
            raise RuntimeError("Could not create {} modifier".format(regid))
        base = owner.GetAttrs().get("TOOLS_Name", "MM_Transform")
        set_name(modifier, "{}_{}".format(base, suffix))
        parent = owner.GetAttrs().get("TOOLH_GroupParent")
        if parent is not None:
            modifier.SetAttrs({"TOOLH_GroupParent": parent})
        owner.SetData(data_key, modifier.GetAttrs().get("TOOLS_Name"))
    return modifier


def set_scalar_keys(modifier, rows, value_index):
    keyframes = {int(row[0]): {1: float(row[value_index])} for row in rows}
    modifier.SetKeyFrames(keyframes, True)
    readback = modifier.GetKeyFrames()
    if not readback or len(readback) != len(keyframes):
        raise RuntimeError("Fusion created {} of {} scalar keys".format(len(readback or {}), len(keyframes)))


def run_animation_script(comp, tool, rows, include_plane):
    """Create explicit Fusion modifiers; inline timed assignment is ignored by Resolve 20."""
    path = managed_modifier(comp, tool, "MapMotion.CenterPath", "XYPath", "CenterPath")
    spline_x = managed_modifier(comp, tool, "MapMotion.CenterX", "BezierSpline", "CenterX")
    spline_y = managed_modifier(comp, tool, "MapMotion.CenterY", "BezierSpline", "CenterY")
    if path.SetInput("X", spline_x) is False or path.SetInput("Y", spline_y) is False or tool.SetInput("Center", path) is False:
        raise RuntimeError("Fusion rejected the Center modifier connections")
    set_scalar_keys(spline_x, rows, 1)
    set_scalar_keys(spline_y, rows, 2)
    if include_plane:
        size = managed_modifier(comp, tool, "MapMotion.SizeSpline", "BezierSpline", "Size")
        angle = managed_modifier(comp, tool, "MapMotion.AngleSpline", "BezierSpline", "Angle")
        if tool.SetInput("Size", size) is False or tool.SetInput("Angle", angle) is False:
            raise RuntimeError("Fusion rejected the Size/Angle modifier connections")
        set_scalar_keys(size, rows, 3)
        set_scalar_keys(angle, rows, 4)
    tool.SetData("MapMotion.KeyCount", len(rows))


def write_plane_animation(comp, tool, manifest, reference):
    fmt = manifest["format"]
    keys = plane_keys(manifest["camera_samples"], float(fmt["width"]), float(fmt["height"]), reference)
    start = int(tool.GetData("MapMotion.CompStart") or 0)
    rows = [(start + key["frame"], key["center"][0], key["center"][1], key["size"], key["angle"]) for key in keys]
    run_animation_script(comp, tool, rows, True)


def write_anchor_animation(comp, tool, manifest, lon, lat):
    fmt = manifest["format"]
    keys = anchor_keys(manifest["camera_samples"], float(fmt["width"]), float(fmt["height"]), lon, lat)
    start = int(tool.GetData("MapMotion.CompStart") or 0)
    rows = [(start + key["frame"], key["center"][0], key["center"][1]) for key in keys]
    run_animation_script(comp, tool, rows, False)


def write_shape_plane_animation(comp, tool, manifest, reference):
    fmt = manifest["format"]
    width = float(fmt["width"])
    height = float(fmt["height"])
    keys = plane_keys(manifest["camera_samples"], width, height, reference)
    start = int(tool.GetData("MapMotion.CompStart") or 0)
    # Shape offsets use frame-width units on both axes, unlike image Center.
    rows = [
        (start + key["frame"], key["center"][0] - 0.5, (key["center"][1] - 0.5) * height / width, key["size"], key["angle"])
        for key in keys
    ]
    controls = (
        ("MapMotion.XOffsetSpline", "XOffset", "XOffset", 1),
        ("MapMotion.YOffsetSpline", "YOffset", "YOffset", 2),
        ("MapMotion.XSizeSpline", "XSize", "XSize", 3),
        ("MapMotion.YSizeSpline", "YSize", "YSize", 3),
        ("MapMotion.RotationSpline", "Rotation", "Rotation", 4),
    )
    for data_key, input_id, suffix, value_index in controls:
        modifier = managed_modifier(comp, tool, data_key, "BezierSpline", suffix)
        if tool.SetInput(input_id, modifier) is False:
            raise RuntimeError("Fusion rejected the {} shape modifier".format(input_id))
        set_scalar_keys(modifier, rows, value_index)
    tool.SetData("MapMotion.KeyCount", len(rows))


def reference_from_tool(tool):
    return {
        "lon": float(tool.GetData("MapMotion.ReferenceLon")),
        "lat": float(tool.GetData("MapMotion.ReferenceLat")),
        "zoom": float(tool.GetData("MapMotion.ReferenceZoom")),
        "rot": float(tool.GetData("MapMotion.ReferenceRot") or 0.0),
    }


def tag_plane(tool, reference, start):
    tool.SetData("MapMotion.Kind", "plane")
    tool.SetData("MapMotion.ReferenceLon", float(reference["lon"]))
    tool.SetData("MapMotion.ReferenceLat", float(reference["lat"]))
    tool.SetData("MapMotion.ReferenceZoom", float(reference["zoom"]))
    tool.SetData("MapMotion.ReferenceRot", float(reference.get("rot", 0.0)))
    tool.SetData("MapMotion.CompStart", int(start))


def tag_comp(comp, manifest_path, manifest):
    comp.SetData("MapMotion.SchemaVersion", 2)
    comp.SetData("MapMotion.RenderId", manifest["render_id"])
    comp.SetData("MapMotion.SceneId", manifest.get("scene_id") or "")
    comp.SetData("MapMotion.SceneName", manifest.get("scene_name") or "")
    comp.SetData("MapMotion.ManifestPath", str(manifest_path))


def create_shape_plane_macro(comp, manifest, reference, start, name, source=None):
    """Paste a real MacroOperator with only a Shape input and image output visible."""
    seed = "MMPlane{}".format(os.urandom(6).hex())
    CONFIG_DIR.mkdir(parents=True, exist_ok=True)
    MACRO_FILE.write_text(MAP_PLANE_MACRO.replace("__NAME__", seed), encoding="utf-8")
    try:
        settings = bmd.readfile(str(MACRO_FILE))  # noqa: F821 - injected by Resolve
        if not settings or not comp.Paste(settings):
            raise RuntimeError("Fusion rejected the MapPlane macro settings")
    except Exception as error:
        raise RuntimeError("Fusion could not load the MapPlane macro: {}".format(error))
    macro = tool_by_name(comp, seed)
    if macro is None:
        raise RuntimeError("Fusion pasted the MapPlane macro without returning its node")
    set_name(macro, name)
    tag_plane(macro, reference, start)
    macro.SetData("MapMotion.Kind", "shape_plane_macro")
    macro.SetInput("Width", int(manifest["format"]["width"]))
    macro.SetInput("Height", int(manifest["format"]["height"]))
    if source is not None:
        macro.ConnectInput("Shape", source.Output)
    write_shape_plane_animation(comp, macro, manifest, reference)
    return macro


def build_graph(comp, manifest, manifest_path):
    attrs = comp.GetAttrs()
    start = int(attrs.get("COMPN_GlobalStart", 0))
    media_in = tool_by_regid(comp, "MediaIn")
    media_out = tool_by_regid(comp, "MediaOut")
    if not media_in or not media_out:
        raise RuntimeError("The new Resolve clip did not expose MediaIn/MediaOut")
    comp.StartUndo("Import Map Motion render")
    comp.Lock()
    try:
        set_name(media_in, "MM_Plate")
        reference = manifest["camera_samples"][0]
        macro = create_shape_plane_macro(comp, manifest, reference, start, "MM_MapPlane")
        merge = comp.AddTool("Merge", 2, 0)
        set_name(merge, "MM_Merge")
        merge.SetData("MapMotion.Kind", "merge")
        merge.ConnectInput("Background", media_in.Output)
        merge.ConnectInput("Foreground", macro.Output)
        media_out.ConnectInput("Input", merge.Output)
        tag_comp(comp, manifest_path, manifest)
        comp.SetActiveTool(macro)
    finally:
        comp.Unlock()
        comp.EndUndo(True)
    return macro


def current_project_timeline():
    manager = resolve_app.GetProjectManager()
    project = manager.GetCurrentProject()
    if not project:
        raise RuntimeError("Open a Resolve project first")
    timeline = project.GetCurrentTimeline()
    if not timeline:
        timeline = project.GetMediaPool().CreateEmptyTimeline("Map Motion")
        if not timeline:
            raise RuntimeError("Create or open a timeline first")
    return manager, project, timeline


def import_render(manifest, progress=None):
    manifest_path = cache_manifest(manifest)
    plate_path = download_asset(manifest, "plate", progress)
    manager, project, timeline = current_project_timeline()
    expected_fps = float(manifest["format"]["fps"]["numerator"]) / float(manifest["format"]["fps"]["denominator"])
    timeline_fps = float(timeline.GetSetting("timelineFrameRate"))
    if abs(expected_fps - timeline_fps) > 0.001:
        raise RuntimeError("Render is {}fps but the current timeline is {}fps".format(expected_fps, timeline_fps))
    media_pool = project.GetMediaPool()
    imported = media_pool.ImportMedia([str(plate_path)])
    if not imported:
        raise RuntimeError("Resolve could not import the ProRes plate")
    media = imported[0]
    try:
        media.SetClipProperty("Clip Name", "MM {} [{}]".format(manifest.get("scene_name", "Map"), manifest["render_id"][-6:]))
        media.SetMetadata("Comments", "Map Motion render {}".format(manifest["render_id"]))
    except Exception:
        pass
    appended = media_pool.AppendToTimeline([{
        "mediaPoolItem": media,
        "startFrame": 0,
        "endFrame": int(manifest["format"]["frame_count"]) - 1,
        "mediaType": 1,
    }])
    if not appended:
        raise RuntimeError("Resolve could not append the plate to the current timeline")
    timeline_item = appended[0]
    comp = timeline_item.AddFusionComp()
    if not comp:
        comp = timeline_item.GetFusionCompByIndex(1)
    if not comp:
        raise RuntimeError("Resolve could not create a Fusion composition")
    build_graph(comp, manifest, manifest_path)
    try:
        timeline_item.SetClipColor("Teal")
    except Exception:
        pass
    manager.SaveProject()
    resolve_app.OpenPage("fusion")
    return comp, timeline_item


def current_map_comp():
    comp = fusion_app.GetCurrentComp()
    if not comp or not comp.GetData("MapMotion.RenderId"):
        raise RuntimeError("Open an imported Map Motion clip on the Fusion page first")
    return comp


def update_render(manifest):
    comp = current_map_comp()
    old_scene = str(comp.GetData("MapMotion.SceneId") or "")
    new_scene = str(manifest.get("scene_id") or "")
    if old_scene and new_scene and old_scene != new_scene:
        raise RuntimeError("This composition belongs to another scene; import it as a new clip")
    manifest_path = cache_manifest(manifest)
    plate_path = download_asset(manifest, "plate")
    manager, project, timeline = current_project_timeline()
    item = timeline.GetCurrentVideoItem()
    if not item:
        raise RuntimeError("Put the playhead over the Map Motion timeline clip")
    media = item.GetMediaPoolItem()
    if not media or not media.ReplaceClip(str(plate_path)):
        raise RuntimeError("Resolve could not replace the current plate")
    comp.StartUndo("Update Map Motion render")
    comp.Lock()
    try:
        for tool in tools(comp):
            kind = tool.GetData("MapMotion.Kind")
            if kind == "plane":
                write_plane_animation(comp, tool, manifest, reference_from_tool(tool))
            elif kind == "shape_plane":
                write_shape_plane_animation(comp, tool, manifest, reference_from_tool(tool))
            elif kind == "shape_plane_macro" and tool.GetAttrs().get("TOOLS_RegID") == "MacroOperator":
                write_shape_plane_animation(comp, tool, manifest, reference_from_tool(tool))
            elif kind == "anchor":
                write_anchor_animation(comp, tool, manifest, float(tool.GetData("MapMotion.Lon")), float(tool.GetData("MapMotion.Lat")))
        tag_comp(comp, manifest_path, manifest)
    finally:
        comp.Unlock()
        comp.EndUndo(True)
    manager.SaveProject()
    return comp, item


def current_manifest(comp):
    path = comp.GetData("MapMotion.ManifestPath")
    if not path:
        raise RuntimeError("Composition has no cached manifest")
    with open(str(path), "r", encoding="utf-8") as handle:
        return json.load(handle)


def active_source(comp):
    source = comp.ActiveTool
    if not source:
        raise RuntimeError("Select the graphic node to bind first")
    if source.GetData("MapMotion.Kind"):
        raise RuntimeError("Select your artwork node, not a managed Map Motion node")
    return source


def selected_center(source, time):
    try:
        value = source.GetInput("Center", time)
    except Exception:
        value = None
    return as_point(value)


def bind_anchor():
    comp = current_map_comp()
    manifest = current_manifest(comp)
    source = active_source(comp)
    attrs = comp.GetAttrs()
    time = int(attrs.get("COMPN_CurrentTime", 0))
    start = int(attrs.get("COMPN_GlobalStart", 0))
    frame = max(0, min(len(manifest["camera_samples"]) - 1, time - start))
    camera = manifest["camera_samples"][frame]
    x, fusion_y = selected_center(source, time)
    fmt = manifest["format"]
    center_x, center_y = mercator(camera["lon"], camera["lat"])
    world = 512.0 * (2.0 ** float(camera["zoom"]))
    point_x = center_x + ((x * float(fmt["width"])) - float(fmt["width"]) / 2.0) / world
    pixel_y = (1.0 - fusion_y) * float(fmt["height"])
    point_y = center_y + (pixel_y - float(fmt["height"]) / 2.0) / world
    lon, lat = inverse_mercator(point_x, point_y)
    comp.StartUndo("Bind Map Motion anchor")
    comp.Lock()
    try:
        anchor = comp.AddTool("Transform", -32768, -32768)
        set_name(anchor, "MM_Anchor")
        anchor.SetData("MapMotion.Kind", "anchor")
        anchor.SetData("MapMotion.Lon", lon)
        anchor.SetData("MapMotion.Lat", lat)
        anchor.SetData("MapMotion.CompStart", start)
        anchor.Pivot = point_value(x, fusion_y)
        anchor.ConnectInput("Input", source.Output)
        write_anchor_animation(comp, anchor, manifest, lon, lat)
        comp.SetActiveTool(anchor)
    finally:
        comp.Unlock()
        comp.EndUndo(True)
    return lon, lat, int(anchor.GetData("MapMotion.KeyCount") or 0)


def is_shape_tool(tool):
    regid = str(tool.GetAttrs().get("TOOLS_RegID") or "")
    return len(regid) > 1 and regid[0] == "s" and regid != "sRender"


def bind_plane():
    comp = current_map_comp()
    manifest = current_manifest(comp)
    source = active_source(comp)
    attrs = comp.GetAttrs()
    time = int(attrs.get("COMPN_CurrentTime", 0))
    start = int(attrs.get("COMPN_GlobalStart", 0))
    frame = max(0, min(len(manifest["camera_samples"]) - 1, time - start))
    reference = manifest["camera_samples"][frame]
    vector_shape = is_shape_tool(source)
    comp.StartUndo("Bind Map Motion vector plane" if vector_shape else "Bind Map Motion plane")
    comp.Lock()
    try:
        if vector_shape:
            macro = create_shape_plane_macro(comp, manifest, reference, start, "MM_MapPlane_Bound", source)
            plane = macro
            comp.SetActiveTool(macro)
            output_name = macro.GetAttrs().get("TOOLS_Name", "MM_MapPlane_Bound")
        else:
            plane = comp.AddTool("Transform", -32768, -32768)
            set_name(plane, "MM_MapPlane_Bound")
            tag_plane(plane, reference, start)
            plane.ConnectInput("Input", source.Output)
            write_plane_animation(comp, plane, manifest, reference)
            comp.SetActiveTool(plane)
            output_name = plane.GetAttrs().get("TOOLS_Name", "MM_MapPlane_Bound")
    finally:
        comp.Unlock()
        comp.EndUndo(True)
    return frame, int(plane.GetData("MapMotion.KeyCount") or 0), vector_shape, output_name


# UI
ui = fusion_app.UIManager
dispatcher = bmd.UIDispatcher(ui)  # noqa: F821 - injected by Resolve
existing = ui.FindWindow(APP_ID)
if existing:
    existing.Show()
    existing.Raise()
    raise SystemExit

window = dispatcher.AddWindow(
    {"ID": APP_ID, "WindowTitle": "Map Motion", "Geometry": [140, 120, 700, 500], "MinimumSize": [520, 430]},
    ui.VGroup({"Spacing": 7, "Margin": 14, "MinimumSize": [0, 0]}, [
        ui.Label({"Text": "Map Motion → Fusion", "Font": ui.Font({"PixelSize": 20, "Bold": True})}),
        ui.Label({"Text": "Import a rendered map, update its camera, or bind selected artwork.", "WordWrap": True}),
        ui.HGroup({"Weight": 0}, [
            ui.LineEdit({"ID": "Server", "Text": load_config().get("server", DEFAULT_SERVER), "PlaceholderText": "http://map-motion:5174"}),
            ui.Button({"ID": "Refresh", "Text": "Refresh", "MinimumSize": [70, 28], "Weight": 0}),
        ]),
        ui.ComboBox({"ID": "Renders", "MinimumSize": [0, 30]}),
        ui.HGroup({"Weight": 0}, [
            ui.Button({"ID": "Import", "Text": "Import as new timeline clip", "MinimumSize": [0, 34], "Weight": 1}),
            ui.Button({"ID": "Update", "Text": "Update current clip", "MinimumSize": [0, 34], "Weight": 1}),
        ]),
        ui.Label({"Text": "Fusion bindings", "Font": ui.Font({"Bold": True}), "Weight": 0}),
        ui.HGroup({"Weight": 0}, [
            ui.Button({"ID": "Anchor", "Text": "Bind selected as anchor", "MinimumSize": [0, 32], "Weight": 1}),
            ui.Button({"ID": "Plane", "Text": "Bind selected as plane", "MinimumSize": [0, 32], "Weight": 1}),
        ]),
        ui.Label({"Text": "Anchors keep screen size. Planes move and scale with the map. Select a Shape before sRender for sharp vector binding.", "WordWrap": True}),
        ui.Label({"ID": "Status", "Text": "Enter the server address and refresh.", "WordWrap": True, "MinimumSize": [0, 44], "MaximumSize": [16777215, 72]}),
        ui.HGroup({"Weight": 0}, [
            ui.Label({"Text": "Integration v{}".format(SCRIPT_VERSION), "Weight": 1}),
            ui.Button({"ID": "UpdateScript", "Text": "Update integration", "MinimumSize": [130, 28], "Weight": 0}),
        ]),
    ]),
)
items = window.GetItems()
renders = []


def status(message):
    items["Status"].Text = str(message)
    try:
        fusion_app.UpdateViews()
    except Exception:
        pass


def selected_render():
    if not renders:
        raise RuntimeError("Refresh and select a completed Fusion-ready render")
    index = int(items["Renders"].CurrentIndex)
    if index < 0 or index >= len(renders):
        raise RuntimeError("Select a render")
    manifest = renders[index]
    if manifest.get("schema") != "network.filip.map-motion.fusion" or manifest.get("version") != 2:
        raise RuntimeError("Unsupported Fusion manifest")
    return manifest


def on_refresh(_event):
    global renders
    try:
        server = items["Server"].Text.strip().rstrip("/")
        save_config(server)
        status("Loading completed renders…")
        renders = render_index(server)
        items["Renders"].Clear()
        current_scene = ""
        try:
            current_scene = str(current_map_comp().GetData("MapMotion.SceneId") or "")
        except Exception:
            pass
        selected = 0
        selected_scene = False
        for index, manifest in enumerate(renders):
            label = "{} · {}f · {} · {}".format(
                manifest.get("scene_name", "Untitled"),
                manifest["format"]["frame_count"],
                manifest["created_at"][:16].replace("T", " "),
                manifest["render_id"][-6:],
            )
            items["Renders"].AddItem(label)
            if current_scene and not selected_scene and str(manifest.get("scene_id") or "") == current_scene:
                selected = index
                selected_scene = True
        if renders:
            items["Renders"].CurrentIndex = selected
            status("{} Fusion-ready render(s). Newest is first.".format(len(renders)))
        else:
            status("No Fusion-ready renders. Queue a new final render in Map Motion.")
    except Exception as error:
        status("Refresh failed: {}".format(error))


def on_import(_event):
    try:
        manifest = selected_render()
        status("Downloading and verifying the production plate…")
        _comp, timeline_item = import_render(manifest, lambda value: status("Downloading plate… {}%".format(int(value * 100))))
        try:
            report_link(items["Server"].Text.strip(), manifest, timeline_item)
            link_note = " Resolve project link recorded."
        except Exception as link_error:
            link_note = " Link reporting failed: {}".format(link_error)
        status("Imported {}. At any frame, connect Shape artwork to the MM_MapPlane macro and view it or MM_Merge while drawing.{}".format(manifest.get("scene_name", "render"), link_note))
    except Exception as error:
        status("Import failed: {}".format(error))


def on_update(_event):
    try:
        manifest = selected_render()
        status("Downloading and verifying update…")
        _comp, timeline_item = update_render(manifest)
        try:
            report_link(items["Server"].Text.strip(), manifest, timeline_item)
            link_note = " Resolve project link refreshed."
        except Exception as link_error:
            link_note = " Link reporting failed: {}".format(link_error)
        status("Updated to {}. User artwork was preserved; managed plane/anchor keys were replaced.{}".format(manifest["render_id"], link_note))
    except Exception as error:
        status("Update failed: {}".format(error))


def on_anchor(_event):
    try:
        lon, lat, key_count = bind_anchor()
        status("Anchor bound at {:.6f}, {:.6f} with {} keys. Connect MM_Anchor into your Merge chain.".format(lon, lat, key_count))
    except Exception as error:
        status("Anchor binding failed: {}".format(error))


def on_plane(_event):
    try:
        frame, key_count, vector_shape, output_name = bind_plane()
        if vector_shape:
            status("Vector plane bound against frame {} with {} keys. Connect {} into your Merge chain; it stays sharp through zooms.".format(frame, key_count, output_name))
        else:
            status("Raster plane bound against frame {} with {} keys, including all earlier frames. Connect {} into your Merge chain.".format(frame, key_count, output_name))
    except Exception as error:
        status("Plane binding failed: {}".format(error))


def installed_script_path():
    candidates = []
    current = globals().get("__file__")
    if current:
        candidates.append(pathlib.Path(current).expanduser())
    candidates.append(pathlib.Path.home() / "Library" / "Application Support" / "Blackmagic Design" / "DaVinci Resolve" / "Fusion" / "Scripts" / "Utility" / "Map Motion" / "Map Motion.py")
    try:
        candidates.append(pathlib.Path(fusion_app.MapPath("Scripts:/Utility/Map Motion/Map Motion.py")))
    except Exception:
        pass
    for candidate in candidates:
        if candidate.exists():
            return candidate.resolve()
    raise RuntimeError("Installed script path could not be located")


def on_update_script(_event):
    try:
        server = items["Server"].Text.strip().rstrip("/")
        request = urllib.request.Request(server + "/fusion/script", headers={"User-Agent": "MapMotion-Resolve/{}".format(SCRIPT_VERSION)})
        with urllib.request.urlopen(request, timeout=20) as response:
            source = response.read()
        if b"APP_ID = \"network.filip.mapmotion.resolve\"" not in source:
            raise RuntimeError("Server returned an invalid integration script")
        destination = installed_script_path()
        temporary = pathlib.Path(str(destination) + ".update")
        with temporary.open("wb") as handle:
            handle.write(source)
        os.chmod(str(temporary), destination.stat().st_mode)
        temporary.replace(destination)
        status("Integration updated. Close this window and restart Resolve before testing the new version.")
    except Exception as error:
        status("Integration update failed: {}".format(error))


def on_close(_event):
    dispatcher.ExitLoop()


window.On.Refresh.Clicked = on_refresh
window.On.Import.Clicked = on_import
window.On.Update.Clicked = on_update
window.On.Anchor.Clicked = on_anchor
window.On.Plane.Clicked = on_plane
window.On.UpdateScript.Clicked = on_update_script
window.On[APP_ID].Close = on_close
window.Show()
on_refresh(None)
dispatcher.RunLoop()
window.Hide()
