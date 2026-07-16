local outputPath = assert(arg[1], "Output path is required")
local operation = assert(arg[2], "Operation is required")
local markerId = tostring(assert(arg[3], "Marker ID is required")):gsub("[^%w_]", "_")
local name = "MM_E2E_UNMANAGED_" .. markerId
local fusion = assert(Fusion(), "Could not connect to Fusion")
local comp = assert(fusion:GetCurrentComp(), "No current Fusion composition")
local function find()
    for _, tool in pairs(comp:GetToolList(false) or {}) do if tostring((tool:GetAttrs() or {}).TOOLS_Name or "") == name then return tool end end
end
local tool = find()
if operation == "create" then
    assert(not tool, "Marker already exists")
    local regId = tostring(arg[4] or "Background")
    assert(regId == "Background" or regId == "sRectangle", "Unsupported E2E marker type")
    tool = assert(comp:AddTool(regId, -32768, -32768), "Could not create unmanaged marker")
    tool:SetAttrs({ TOOLS_Name = name })
    tool:SetData("E2E.Unmanaged", true)
    comp:SetActiveTool(tool)
elseif operation == "check" then
    assert(tool, "Unmanaged marker did not survive update")
    assert(not tool:GetData("MapMotion.Kind"), "Unmanaged marker was incorrectly tagged as managed")
    comp:SetActiveTool(tool)
elseif operation == "cleanup" then
    if tool then tool:Delete() end
else error("Unknown marker operation") end
local file = assert(io.open(outputPath, "w"))
file:write(string.format('{"passed":true,"operation":"%s","name":"%s","exists":%s}\n', operation, name, operation == "cleanup" and "false" or "true"))
file:close()
