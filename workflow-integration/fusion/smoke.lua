local outputPath = arg[1]
if not outputPath or outputPath == "" then
    error("Usage: fuscript smoke.lua <output.json>")
end

local function escape(value)
    value = tostring(value or "")
    return value:gsub("\\", "\\\\"):gsub('"', '\\"'):gsub("\n", "\\n"):gsub("\r", "\\r")
end

local fusion = Fusion()
assert(fusion, "Could not connect to Fusion")
local comp = fusion:GetCurrentComp()
assert(comp, "No current Fusion composition")
local attrs = comp:GetAttrs() or {}
local tools = comp:GetToolList(false) or {}
local toolCount = 0
for _ in pairs(tools) do toolCount = toolCount + 1 end

local file = assert(io.open(outputPath, "w"))
file:write(string.format(
    '{"connected":true,"composition":"%s","toolCount":%d}\n',
    escape(attrs.COMPS_Name or attrs.COMPN_Name or "current"),
    toolCount
))
file:close()
