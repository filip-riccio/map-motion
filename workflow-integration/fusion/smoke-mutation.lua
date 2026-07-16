local outputPath = assert(arg[1], "Output path is required")
local runId = tostring(arg[2] or os.time())
local prefix = "MM_FUSCRIPT_SMOKE_" .. runId
local fusion = assert(Fusion(), "Could not connect to Fusion")
local comp = assert(fusion:GetCurrentComp(), "No current Fusion composition")
local created = {}
local locked = false
local undoStarted = false
local checks = {}

local function escape(value)
    value = tostring(value or "")
    return value:gsub("\\", "\\\\"):gsub('"', '\\"'):gsub("\n", "\\n"):gsub("\r", "\\r")
end

local function count(value)
    local result = 0
    if value then for _ in pairs(value) do result = result + 1 end end
    return result
end

local function check(name, operation)
    local ok, detail = pcall(operation)
    table.insert(checks, { name = name, ok = ok, detail = tostring(detail or "") })
    if not ok then error(detail, 0) end
end

local function addTool(regId, suffix)
    local tool = assert(comp:AddTool(regId, -32768, -32768), "Could not add " .. regId)
    table.insert(created, tool)
    tool:SetAttrs({ TOOLS_Name = prefix .. "_" .. suffix })
    return tool
end

local failure
local ok, errorValue = xpcall(function()
    comp:StartUndo("Map Motion external FusionScript smoke test")
    undoStarted = true
    comp:Lock()
    locked = true

    local transform
    check("tool creation and metadata", function()
        transform = addTool("Transform", "Transform")
        transform:SetData("MapMotion.Diagnostic", runId)
        assert(tostring(transform:GetData("MapMotion.Diagnostic")) == runId, "metadata readback mismatch")
        assert(transform:GetAttrs().TOOLS_RegID == "Transform", "unexpected Transform RegID")
        return "Transform metadata round-trip"
    end)

    check("scalar and point values", function()
        transform:SetInput("Size", 1.125)
        transform:SetInput("Center", { 0.4375, 0.5625 })
        local size = tonumber(transform:GetInput("Size"))
        local center = transform:GetInput("Center")
        assert(math.abs(size - 1.125) < 0.0001, "scalar readback mismatch")
        assert(math.abs(tonumber(center[1]) - 0.4375) < 0.0001, "point X readback mismatch")
        assert(math.abs(tonumber(center[2]) - 0.5625) < 0.0001, "point Y readback mismatch")
        return "scalar and point round-trip"
    end)

    check("modifier and keyframes", function()
        local spline = addTool("BezierSpline", "SizeSpline")
        spline:SetKeyFrames({ [0] = { [1] = 1 }, [12] = { [1] = 1.25 }, [24] = { [1] = 0.75 } }, true)
        assert(transform:SetInput("Size", spline) ~= false, "modifier connection rejected")
        assert(count(spline:GetKeyFrames()) == 3, "keyframe readback count mismatch")
        return "3 scalar keyframes"
    end)

    check("vector Shape connection", function()
        local shape = addTool("sRectangle", "Shape")
        local render = addTool("sRender", "ShapeRender")
        assert(render:ConnectInput("Input", shape:FindMainOutput(1)) ~= false, "Shape connection rejected")
        assert(tostring(shape:GetAttrs().TOOLS_RegID):sub(1, 1) == "s", "unexpected Shape RegID")
        return "sRectangle connected to sRender"
    end)
end, debug.traceback)
if not ok then failure = tostring(errorValue) end

for index = #created, 1, -1 do
    local removed, removeError = pcall(function() created[index]:Delete() end)
    if not removed and not failure then failure = "Cleanup failed: " .. tostring(removeError) end
end
if locked then
    local unlocked, unlockError = pcall(function() comp:Unlock() end)
    if not unlocked and not failure then failure = "Unlock failed: " .. tostring(unlockError) end
end
if undoStarted then
    local ended, endError = pcall(function() comp:EndUndo(true) end)
    if not ended and not failure then failure = "EndUndo failed: " .. tostring(endError) end
end

local remaining = 0
for _, tool in pairs(comp:GetToolList(false) or {}) do
    local name = tostring((tool:GetAttrs() or {}).TOOLS_Name or "")
    if name:sub(1, #prefix) == prefix then remaining = remaining + 1 end
end
if remaining ~= 0 and not failure then failure = tostring(remaining) .. " diagnostic tools remain" end
table.insert(checks, { name = "cleanup", ok = remaining == 0, detail = tostring(remaining) .. " diagnostic tools remain" })

local file = assert(io.open(outputPath, "w"))
file:write('{"passed":', failure and "false" or "true", ',"runId":"', escape(runId), '","remaining":', remaining, ',"checks":[')
for index, item in ipairs(checks) do
    if index > 1 then file:write(",") end
    file:write('{"name":"', escape(item.name), '","passed":', item.ok and "true" or "false", ',"detail":"', escape(item.detail), '"}')
end
file:write('],"error":', failure and ('"' .. escape(failure) .. '"') or "null", '}\n')
file:close()

if failure then error(failure, 0) end
