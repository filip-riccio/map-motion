local outputPath = assert(arg[1], "Output path is required")
local runId = tostring(arg[2] or os.time())
local prefix = "MM_PRODUCTION_SMOKE_" .. runId:gsub("[^%w_]", "_")
local fusion = assert(Fusion(), "Could not connect to Fusion")
local comp = assert(fusion:GetCurrentComp(), "No current Fusion composition")
local checks, created = {}, {}
local locked, undoStarted = false, false
local function escape(value) return tostring(value or ""):gsub("\\", "\\\\"):gsub('"', '\\"'):gsub("\n", "\\n"):gsub("\r", "\\r") end
local function check(name, operation)
    local ok, detail = pcall(operation)
    table.insert(checks, { name = name, ok = ok, detail = tostring(detail or "") })
    if not ok then error(detail, 0) end
end
local function find(name)
    for _, tool in pairs(comp:GetToolList(false) or {}) do if tostring((tool:GetAttrs() or {}).TOOLS_Name or "") == name then return tool end end
end
local failure
local ok, errorValue = xpcall(function()
    comp:StartUndo("Map Motion production graph smoke test") undoStarted = true
    comp:Lock() locked = true
    local scriptDir = debug.getinfo(1, "S").source:sub(2):match("(.*/)")
    local source = assert(io.open(scriptDir .. "MapPlane.setting", "r"))
    local text = source:read("*a") source:close()
    local temporary = os.tmpname() .. ".setting"
    local replaced = text:gsub("MM_MapPlane", prefix)
    local output = assert(io.open(temporary, "w")) output:write(replaced) output:close()
    local settings = assert(bmd.readfile(temporary), "Could not parse packaged macro")
    assert(comp:Paste(settings), "Could not paste packaged macro")
    os.remove(temporary)
    local macro = assert(find(prefix), "Pasted MacroOperator not found")
    table.insert(created, macro)
    check("packaged MapPlane MacroOperator", function()
        assert((macro:GetAttrs() or {}).TOOLS_RegID == "MacroOperator", "unexpected node type")
        macro:SetData("MapMotion.Kind", "shape_plane_macro")
        macro:SetData("MapMotion.SceneId", runId)
        macro:SetInput("Width", 1920) macro:SetInput("Height", 1080)
        assert(tonumber(macro:GetInput("Width")) == 1920, "width readback mismatch")
        return "macro, managed metadata, and dimensions"
    end)
    check("production shape-plane keyframes", function()
        for index, input in ipairs({ "XOffset", "YOffset", "XSize", "YSize", "Rotation" }) do
            local spline = assert(comp:AddTool("BezierSpline", -32768, -32768), "modifier creation failed")
            table.insert(created, spline)
            spline:SetAttrs({ TOOLS_Name = prefix .. "_" .. input })
            local values = (input == "XSize" or input == "YSize") and { 1, 1.25, 0.8 } or { 0, 0.1, -0.05 }
            spline:SetKeyFrames({ [0] = { [1] = values[1] }, [12] = { [1] = values[2] }, [24] = { [1] = values[3] } }, true)
            assert(macro:SetInput(input, spline) ~= false, "modifier connection failed")
            local count = 0 for _ in pairs(spline:GetKeyFrames() or {}) do count = count + 1 end
            assert(count == 3, "modifier key count mismatch")
        end
        return "five managed controls with three keys each"
    end)
    check("unmanaged node preservation", function()
        local unmanaged = assert(comp:AddTool("Background", -32768, -32768), "unmanaged test node failed")
        table.insert(created, unmanaged)
        unmanaged:SetAttrs({ TOOLS_Name = prefix .. "_UNMANAGED" })
        for _, tool in pairs(comp:GetToolList(false) or {}) do
            if tool:GetData("MapMotion.Kind") == "shape_plane_macro" then tool:SetData("MapMotion.RenderId", runId) end
        end
        assert(find(prefix .. "_UNMANAGED") == unmanaged, "unmanaged node was changed")
        return "unmanaged node remains untouched"
    end)
end, debug.traceback)
if not ok then failure = tostring(errorValue) end
for index = #created, 1, -1 do pcall(function() created[index]:Delete() end) end
if locked then pcall(function() comp:Unlock() end) end
if undoStarted then pcall(function() comp:EndUndo(true) end) end
local remaining = 0
for _, tool in pairs(comp:GetToolList(false) or {}) do if tostring((tool:GetAttrs() or {}).TOOLS_Name or ""):sub(1, #prefix) == prefix then remaining = remaining + 1 end end
table.insert(checks, { name = "cleanup", ok = remaining == 0, detail = tostring(remaining) .. " production-smoke tools remain" })
if remaining > 0 and not failure then failure = "Production smoke cleanup failed" end
local rows = {}
for _, item in ipairs(checks) do table.insert(rows, string.format('{"name":"%s","passed":%s,"detail":"%s"}', escape(item.name), item.ok and "true" or "false", escape(item.detail))) end
local report = assert(io.open(outputPath, "w"))
report:write(string.format('{"passed":%s,"runId":"%s","remaining":%d,"checks":[%s],"error":%s}\n', failure and "false" or "true", escape(runId), remaining, table.concat(rows, ","), failure and ('"' .. escape(failure) .. '"') or "null"))
report:close()
if failure then error(failure, 0) end
