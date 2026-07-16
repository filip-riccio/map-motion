local outputPath = assert(arg[1], "Output path is required")
local dataPath = assert(arg[2], "Generated operation data is required")
local data = assert(dofile(dataPath), "Could not load generated operation data")
local fusion = assert(Fusion(), "Could not connect to Fusion")
local comp = assert(fusion:GetCurrentComp(), "No current Fusion composition")

local function escape(value)
    return tostring(value or ""):gsub("\\", "\\\\"):gsub('"', '\\"'):gsub("\n", "\\n"):gsub("\r", "\\r")
end
local function writeReport(passed, message, detail)
    local file = assert(io.open(outputPath, "w"))
    file:write(string.format('{"passed":%s,"operation":"%s","message":"%s","sceneId":"%s","renderId":"%s","detail":"%s"}\n', passed and "true" or "false", escape(data.operation), escape(message), escape(data.scene_id), escape(data.render_id), escape(detail)))
    file:close()
end
local function tools()
    local result = {}
    for _, tool in pairs(comp:GetToolList(false) or {}) do table.insert(result, tool) end
    return result
end
local function findByName(name)
    local ok, found = pcall(function() return comp:FindTool(name) end)
    if ok and found then return found end
    for _, tool in ipairs(tools()) do if tostring((tool:GetAttrs() or {}).TOOLS_Name or "") == name then return tool end end
end
local function findByRegId(regId)
    for _, tool in ipairs(tools()) do if tostring((tool:GetAttrs() or {}).TOOLS_RegID or "") == regId then return tool end end
end
local function name(tool, value) tool:SetAttrs({ TOOLS_Name = value }) end
local function managedModifier(owner, dataKey, regId, suffix)
    local existing = owner:GetData(dataKey)
    local modifier = existing and findByName(tostring(existing)) or nil
    if not modifier then
        modifier = assert(comp:AddTool(regId, -32768, -32768), "Could not create " .. regId)
        local ownerName = tostring((owner:GetAttrs() or {}).TOOLS_Name or "MM_Managed")
        name(modifier, ownerName .. "_" .. suffix)
        local parent = (owner:GetAttrs() or {}).TOOLH_GroupParent
        if parent then modifier:SetAttrs({ TOOLH_GroupParent = parent }) end
        owner:SetData(dataKey, (modifier:GetAttrs() or {}).TOOLS_Name)
    end
    return modifier
end
local function scalarKeys(modifier, rows, index)
    local keys = {}
    for _, row in ipairs(rows) do keys[math.floor(row[1])] = { [1] = tonumber(row[index]) } end
    modifier:SetKeyFrames(keys, true)
    local count = 0
    for _ in pairs(modifier:GetKeyFrames() or {}) do count = count + 1 end
    assert(count == #rows, "Fusion created " .. count .. " of " .. #rows .. " keys")
end
local function reference(tool)
    return { lon = tonumber(tool:GetData("MapMotion.ReferenceLon")), lat = tonumber(tool:GetData("MapMotion.ReferenceLat")), zoom = tonumber(tool:GetData("MapMotion.ReferenceZoom")), rot = tonumber(tool:GetData("MapMotion.ReferenceRot") or 0) }
end
local function tagPlane(tool, ref, start)
    tool:SetData("MapMotion.Kind", "shape_plane_macro")
    tool:SetData("MapMotion.ReferenceLon", ref.lon)
    tool:SetData("MapMotion.ReferenceLat", ref.lat)
    tool:SetData("MapMotion.ReferenceZoom", ref.zoom)
    tool:SetData("MapMotion.ReferenceRot", ref.rot or 0)
    tool:SetData("MapMotion.CompStart", start)
end
local function mercator(lon, lat)
    local radians = math.max(-85.051129, math.min(85.051129, lat)) * math.pi / 180
    return (lon + 180) / 360, (1 - math.log(math.tan(radians) + 1 / math.cos(radians)) / math.pi) / 2
end
local function planeRows(tool)
    local start = tonumber(tool:GetData("MapMotion.CompStart") or data.comp_start or 0)
    local ref = reference(tool)
    local refX, refY = mercator(ref.lon, ref.lat)
    local rows = {}
    for _, camera in ipairs(data.cameras) do
        local centerX, centerY = mercator(camera.lon, camera.lat)
        local dx = ((refX - centerX + 0.5) % 1) - 0.5
        local dy = refY - centerY
        local rotation = tonumber(camera.rot or 0)
        local angle = rotation * math.pi / 180
        local world = 512 * (2 ^ camera.zoom)
        local x = data.width / 2 + world * (math.cos(angle) * dx + math.sin(angle) * dy)
        local y = data.height / 2 + world * (-math.sin(angle) * dx + math.cos(angle) * dy)
        local centerOne = x / data.width
        local centerTwo = 1 - y / data.height
        table.insert(rows, { start + camera.frame, centerOne - 0.5, (centerTwo - 0.5) * data.height / data.width, 2 ^ (camera.zoom - ref.zoom), rotation - ref.rot })
    end
    return rows
end
local function writePlane(tool)
    local rows = planeRows(tool)
    local controls = {
        { "MapMotion.XOffsetSpline", "XOffset", "XOffset", 2 },
        { "MapMotion.YOffsetSpline", "YOffset", "YOffset", 3 },
        { "MapMotion.XSizeSpline", "XSize", "XSize", 4 },
        { "MapMotion.YSizeSpline", "YSize", "YSize", 4 },
        { "MapMotion.RotationSpline", "Rotation", "Rotation", 5 },
    }
    for _, control in ipairs(controls) do
        local modifier = managedModifier(tool, control[1], "BezierSpline", control[3])
        assert(tool:SetInput(control[2], modifier) ~= false, "Fusion rejected " .. control[2])
        scalarKeys(modifier, rows, control[4])
    end
    tool:SetData("MapMotion.KeyCount", #rows)
end
local function imagePlaneRows(tool)
    local start = tonumber(tool:GetData("MapMotion.CompStart") or 0)
    local ref = reference(tool)
    local refX, refY = mercator(ref.lon, ref.lat)
    local rows = {}
    for _, camera in ipairs(data.cameras) do
        local centerX, centerY = mercator(camera.lon, camera.lat)
        local dx = ((refX - centerX + 0.5) % 1) - 0.5
        local dy = refY - centerY
        local rotation = tonumber(camera.rot or 0)
        local angle = rotation * math.pi / 180
        local world = 512 * (2 ^ camera.zoom)
        local x = data.width / 2 + world * (math.cos(angle) * dx + math.sin(angle) * dy)
        local y = data.height / 2 + world * (-math.sin(angle) * dx + math.cos(angle) * dy)
        table.insert(rows, { start + camera.frame, x / data.width, 1 - y / data.height, 2 ^ (camera.zoom - ref.zoom), rotation - ref.rot })
    end
    return rows
end
local function anchorRows(tool)
    local start = tonumber(tool:GetData("MapMotion.CompStart") or 0)
    local pointX, pointY = mercator(tonumber(tool:GetData("MapMotion.Lon")), tonumber(tool:GetData("MapMotion.Lat")))
    local rows = {}
    for _, camera in ipairs(data.cameras) do
        local centerX, centerY = mercator(camera.lon, camera.lat)
        local dx = ((pointX - centerX + 0.5) % 1) - 0.5
        local dy = pointY - centerY
        local rotation = tonumber(camera.rot or 0)
        local angle = rotation * math.pi / 180
        local world = 512 * (2 ^ camera.zoom)
        local x = data.width / 2 + world * (math.cos(angle) * dx + math.sin(angle) * dy)
        local y = data.height / 2 + world * (-math.sin(angle) * dx + math.cos(angle) * dy)
        table.insert(rows, { start + camera.frame, x / data.width, 1 - y / data.height })
    end
    return rows
end
local function writeTransformAnimation(tool, rows, includePlane)
    local path = managedModifier(tool, "MapMotion.CenterPath", "XYPath", "CenterPath")
    local splineX = managedModifier(tool, "MapMotion.CenterX", "BezierSpline", "CenterX")
    local splineY = managedModifier(tool, "MapMotion.CenterY", "BezierSpline", "CenterY")
    assert(path:SetInput("X", splineX) ~= false and path:SetInput("Y", splineY) ~= false and tool:SetInput("Center", path) ~= false, "Fusion rejected Center modifiers")
    scalarKeys(splineX, rows, 2)
    scalarKeys(splineY, rows, 3)
    if includePlane then
        local size = managedModifier(tool, "MapMotion.SizeSpline", "BezierSpline", "Size")
        local angle = managedModifier(tool, "MapMotion.AngleSpline", "BezierSpline", "Angle")
        assert(tool:SetInput("Size", size) ~= false and tool:SetInput("Angle", angle) ~= false, "Fusion rejected plane modifiers")
        scalarKeys(size, rows, 4)
        scalarKeys(angle, rows, 5)
    end
    tool:SetData("MapMotion.KeyCount", #rows)
end
local function tagComp()
    comp:SetData("MapMotion.SchemaVersion", 2)
    comp:SetData("MapMotion.RenderId", data.render_id)
    comp:SetData("MapMotion.SceneId", data.scene_id or "")
    comp:SetData("MapMotion.SceneName", data.scene_name or "")
    comp:SetData("MapMotion.ManifestPath", data.manifest_path)
    if data.scene_snapshot_json and data.scene_snapshot_json ~= "" then comp:SetData("MapMotion.SceneSnapshot", data.scene_snapshot_json) end
end
local function insertGraph()
    assert(not comp:GetData("MapMotion.RenderId"), "Current composition is already managed by Map Motion")
    local mediaIn = assert(findByRegId("MediaIn"), "The new clip has no MediaIn node")
    local mediaOut = assert(findByRegId("MediaOut"), "The new clip has no MediaOut node")
    name(mediaIn, "MM_Plate")
    local scriptDir = debug.getinfo(1, "S").source:sub(2):match("(.*/)")
    local settings = assert(bmd.readfile(scriptDir .. "MapPlane.setting"), "Could not read packaged MapPlane macro")
    assert(comp:Paste(settings), "Fusion rejected the packaged MapPlane macro")
    local macro = assert(findByName("MM_MapPlane"), "Pasted MapPlane macro was not found")
    local start = tonumber((comp:GetAttrs() or {}).COMPN_GlobalStart or 0)
    local first = data.cameras[1]
    local ref = { lon = first.lon, lat = first.lat, zoom = first.zoom, rot = first.rot or 0 }
    tagPlane(macro, ref, start)
    macro:SetInput("Width", data.width)
    macro:SetInput("Height", data.height)
    writePlane(macro)
    local merge = assert(comp:AddTool("Merge", 2, 0), "Could not create managed Merge")
    name(merge, "MM_Merge")
    merge:SetData("MapMotion.Kind", "merge")
    assert(merge:ConnectInput("Background", mediaIn.Output) ~= false, "Could not connect map plate")
    assert(merge:ConnectInput("Foreground", macro.Output) ~= false, "Could not connect MapPlane")
    assert(mediaOut:ConnectInput("Input", merge.Output) ~= false, "Could not connect MediaOut")
    tagComp()
    comp:SetActiveTool(macro)
end
local function updateGraph()
    local resolve = (Resolve and Resolve()) or (bmd and bmd.scriptapp("Resolve"))
    local project = resolve and resolve:GetProjectManager():GetCurrentProject() or nil
    local timeline = project and project:GetCurrentTimeline() or nil
    local item = timeline and timeline:GetCurrentVideoItem() or nil
    local media = item and item:GetMediaPoolItem() or nil
    assert(media and media:ReplaceClip(data.plate_path), "Resolve could not replace the current map plate")
    local existingScene = tostring(comp:GetData("MapMotion.SceneId") or "")
    assert(comp:GetData("MapMotion.RenderId"), "Open a Map Motion clip on the Fusion page")
    assert(existingScene == "" or data.scene_id == "" or existingScene == data.scene_id, "Current composition belongs to another scene")
    local managed = 0
    for _, tool in ipairs(tools()) do
        local kind = tostring(tool:GetData("MapMotion.Kind") or "")
        if kind == "shape_plane_macro" and tostring((tool:GetAttrs() or {}).TOOLS_RegID or "") == "MacroOperator" then
            tool:SetInput("Width", data.width)
            tool:SetInput("Height", data.height)
            writePlane(tool)
            managed = managed + 1
        elseif kind == "plane" then
            writeTransformAnimation(tool, imagePlaneRows(tool), true)
            managed = managed + 1
        elseif kind == "anchor" then
            writeTransformAnimation(tool, anchorRows(tool), false)
            managed = managed + 1
        end
    end
    assert(managed > 0, "No managed MapPlane nodes were found")
    tagComp()
end

local ok, failure = xpcall(function()
    comp:StartUndo(data.operation == "insert" and "Insert Map Motion render" or "Update Map Motion render")
    comp:Lock()
    if data.operation == "insert" then insertGraph() else updateGraph() end
    comp:Unlock()
    comp:EndUndo(true)
end, debug.traceback)
if not ok then
    pcall(function() comp:Unlock() end)
    pcall(function() comp:EndUndo(false) end)
    writeReport(false, "Fusion operation failed", failure)
    error(failure, 0)
end
writeReport(true, data.operation == "insert" and "Map Motion render inserted" or "Map Motion render updated", "managed graph and keyframes ready")
