local outputPath = assert(arg[1], "Output path is required")
local data = assert(dofile(assert(arg[2], "Generated operation data is required")))
local fusion = assert(Fusion(), "Could not connect to Fusion")
local comp = assert(fusion:GetCurrentComp(), "No current Fusion composition")
assert(comp:GetData("MapMotion.RenderId"), "Open a Map Motion composition first")
local source = assert(comp.ActiveTool, "Select an artwork node in Fusion first")
assert(not source:GetData("MapMotion.Kind"), "Select your artwork node, not a managed Map Motion node")
local function escape(value) return tostring(value or ""):gsub("\\", "\\\\"):gsub('"', '\\"') end
local function name(tool, value) tool:SetAttrs({ TOOLS_Name = value }) end
local function mercator(lon, lat)
    local radians = math.max(-85.051129, math.min(85.051129, lat)) * math.pi / 180
    return (lon + 180) / 360, (1 - math.log(math.tan(radians) + 1 / math.cos(radians)) / math.pi) / 2
end
local function inverseMercator(x, y)
    local lon = x * 360 - 180
    local lat = math.atan(math.sinh(math.pi * (1 - 2 * y))) * 180 / math.pi
    return lon, math.max(-85.051129, math.min(85.051129, lat))
end
local function scalar(tool, rows, index, suffix)
    local spline = assert(comp:AddTool("BezierSpline", -32768, -32768), "Could not create " .. suffix)
    name(spline, tostring((tool:GetAttrs() or {}).TOOLS_Name) .. "_" .. suffix)
    local keys = {} for _, row in ipairs(rows) do keys[math.floor(row[1])] = { [1] = row[index] } end
    spline:SetKeyFrames(keys, true)
    return spline
end
local function centerAnimation(tool, rows, includePlane)
    local path = assert(comp:AddTool("XYPath", -32768, -32768), "Could not create Center path")
    name(path, tostring((tool:GetAttrs() or {}).TOOLS_Name) .. "_CenterPath")
    local x, y = scalar(tool, rows, 2, "CenterX"), scalar(tool, rows, 3, "CenterY")
    assert(path:SetInput("X", x) ~= false and path:SetInput("Y", y) ~= false and tool:SetInput("Center", path) ~= false, "Could not connect Center animation")
    tool:SetData("MapMotion.CenterPath", (path:GetAttrs() or {}).TOOLS_Name)
    tool:SetData("MapMotion.CenterX", (x:GetAttrs() or {}).TOOLS_Name)
    tool:SetData("MapMotion.CenterY", (y:GetAttrs() or {}).TOOLS_Name)
    if includePlane then
        local size, angle = scalar(tool, rows, 4, "Size"), scalar(tool, rows, 5, "Angle")
        assert(tool:SetInput("Size", size) ~= false and tool:SetInput("Angle", angle) ~= false, "Could not connect plane animation")
        tool:SetData("MapMotion.SizeSpline", (size:GetAttrs() or {}).TOOLS_Name)
        tool:SetData("MapMotion.AngleSpline", (angle:GetAttrs() or {}).TOOLS_Name)
    end
    tool:SetData("MapMotion.KeyCount", #rows)
end
local function referenceRows(ref, start, shape)
    local refX, refY = mercator(ref.lon, ref.lat)
    local rows = {}
    for _, camera in ipairs(data.cameras) do
        local centerX, centerY = mercator(camera.lon, camera.lat)
        local dx = ((refX - centerX + 0.5) % 1) - 0.5
        local dy = refY - centerY
        local rotation, angle = tonumber(camera.rot or 0), tonumber(camera.rot or 0) * math.pi / 180
        local world = 512 * (2 ^ camera.zoom)
        local x = data.width / 2 + world * (math.cos(angle) * dx + math.sin(angle) * dy)
        local y = data.height / 2 + world * (-math.sin(angle) * dx + math.cos(angle) * dy)
        local cx, cy = x / data.width, 1 - y / data.height
        if shape then cx, cy = cx - 0.5, (cy - 0.5) * data.height / data.width end
        table.insert(rows, { start + camera.frame, cx, cy, 2 ^ (camera.zoom - ref.zoom), rotation - tonumber(ref.rot or 0) })
    end
    return rows
end
local function tagPlane(tool, ref, start, kind)
    tool:SetData("MapMotion.Kind", kind)
    tool:SetData("MapMotion.ReferenceLon", ref.lon) tool:SetData("MapMotion.ReferenceLat", ref.lat)
    tool:SetData("MapMotion.ReferenceZoom", ref.zoom) tool:SetData("MapMotion.ReferenceRot", ref.rot or 0)
    tool:SetData("MapMotion.CompStart", start)
end
local function shapePlane(ref, start)
    local scriptDir = debug.getinfo(1, "S").source:sub(2):match("(.*/)")
    local input = assert(io.open(scriptDir .. "MapPlane.setting", "r")) local text = input:read("*a") input:close()
    local seed = "MMBound" .. tostring(os.time())
    local replaced = text:gsub("MM_MapPlane", seed)
    local temporary = os.tmpname() .. ".setting"
    local output = assert(io.open(temporary, "w")) output:write(replaced) output:close()
    local settings = assert(bmd.readfile(temporary), "Could not read packaged MapPlane macro") os.remove(temporary)
    assert(comp:Paste(settings), "Could not paste MapPlane macro")
    local macro = comp:FindTool(seed)
    assert(macro, "Pasted MapPlane macro not found")
    name(macro, "MM_MapPlane_Bound") tagPlane(macro, ref, start, "shape_plane_macro")
    macro:SetInput("Width", data.width) macro:SetInput("Height", data.height)
    assert(macro:ConnectInput("Shape", source.Output) ~= false, "Could not connect selected Shape")
    local rows = referenceRows(ref, start, true)
    local controls = { {"XOffset",2}, {"YOffset",3}, {"XSize",4}, {"YSize",4}, {"Rotation",5} }
    for _, control in ipairs(controls) do
        local spline = scalar(macro, rows, control[2], control[1])
        assert(macro:SetInput(control[1], spline) ~= false, "Could not connect " .. control[1])
        macro:SetData("MapMotion." .. control[1] .. "Spline", (spline:GetAttrs() or {}).TOOLS_Name)
    end
    macro:SetData("MapMotion.KeyCount", #rows)
    return macro
end
local attrs = comp:GetAttrs() or {}
local start, time = tonumber(attrs.COMPN_GlobalStart or 0), tonumber(attrs.COMPN_CurrentTime or attrs.COMPN_GlobalStart or 0)
local frame = math.max(0, time - start)
local camera = data.cameras[1]
for _, candidate in ipairs(data.cameras) do if math.abs(candidate.frame - frame) < math.abs(camera.frame - frame) then camera = candidate end end
local created, detail
comp:StartUndo(data.mode == "anchor" and "Bind Map Motion anchor" or "Bind Map Motion plane")
comp:Lock()
local ok, failure = xpcall(function()
    if data.mode == "anchor" then
        local value = source:GetInput("Center", time) or { 0.5, 0.5 }
        local x, fusionY = tonumber(value[1] or value.X or 0.5), tonumber(value[2] or value.Y or 0.5)
        local centerX, centerY = mercator(camera.lon, camera.lat)
        local world = 512 * (2 ^ camera.zoom)
        local pointX = centerX + (x * data.width - data.width / 2) / world
        local pixelY = (1 - fusionY) * data.height
        local pointY = centerY + (pixelY - data.height / 2) / world
        local lon, lat = inverseMercator(pointX, pointY)
        created = assert(comp:AddTool("Transform", -32768, -32768), "Could not create anchor Transform")
        name(created, "MM_Anchor") created:SetData("MapMotion.Kind", "anchor") created:SetData("MapMotion.Lon", lon) created:SetData("MapMotion.Lat", lat) created:SetData("MapMotion.CompStart", start)
        created:SetInput("Pivot", { x, fusionY }) assert(created:ConnectInput("Input", source.Output) ~= false, "Could not connect selected artwork")
        local pointMX, pointMY = mercator(lon, lat) local rows = {}
        for _, c in ipairs(data.cameras) do
            local cX, cY = mercator(c.lon, c.lat) local dx = ((pointMX - cX + 0.5) % 1) - 0.5 local dy = pointMY - cY
            local angle = tonumber(c.rot or 0) * math.pi / 180 local scale = 512 * (2 ^ c.zoom)
            local px = data.width / 2 + scale * (math.cos(angle) * dx + math.sin(angle) * dy)
            local py = data.height / 2 + scale * (-math.sin(angle) * dx + math.cos(angle) * dy)
            table.insert(rows, { start + c.frame, px / data.width, 1 - py / data.height })
        end
        centerAnimation(created, rows, false) detail = string.format("anchor %.6f, %.6f", lon, lat)
    else
        local regId = tostring((source:GetAttrs() or {}).TOOLS_RegID or "")
        if regId:sub(1, 1) == "s" and regId ~= "sRender" then created = shapePlane(camera, start) detail = "vector Shape plane"
        else
            created = assert(comp:AddTool("Transform", -32768, -32768), "Could not create plane Transform")
            name(created, "MM_MapPlane_Bound") tagPlane(created, camera, start, "plane")
            assert(created:ConnectInput("Input", source.Output) ~= false, "Could not connect selected artwork")
            centerAnimation(created, referenceRows(camera, start, false), true) detail = "raster/image plane"
        end
    end
    comp:SetActiveTool(created)
end, debug.traceback)
comp:Unlock() comp:EndUndo(ok)
local file = assert(io.open(outputPath, "w"))
file:write(string.format('{"passed":%s,"mode":"%s","message":"%s","tool":"%s","keyCount":%d,"error":%s}\n', ok and "true" or "false", escape(data.mode), escape(detail or "Binding failed"), escape(created and (created:GetAttrs() or {}).TOOLS_Name or ""), tonumber(created and created:GetData("MapMotion.KeyCount") or 0), ok and "null" or ('"' .. escape(failure) .. '"')))
file:close()
if not ok then error(failure, 0) end
