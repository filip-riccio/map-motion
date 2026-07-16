local outputPath = assert(arg[1], "Output path is required")
local function escape(value) return tostring(value or ""):gsub("\\", "\\\\"):gsub('"', '\\"'):gsub("\n", "\\n"):gsub("\r", "\\r") end
local fusion = Fusion()
local comp = fusion and fusion:GetCurrentComp() or nil
local sceneId, renderId, sceneSnapshot, count = "", "", "", 0
if comp then
    sceneId = tostring(comp:GetData("MapMotion.SceneId") or "")
    renderId = tostring(comp:GetData("MapMotion.RenderId") or "")
    sceneSnapshot = tostring(comp:GetData("MapMotion.SceneSnapshot") or "")
    for _ in pairs(comp:GetToolList(false) or {}) do count = count + 1 end
end
local file = assert(io.open(outputPath, "w"))
file:write(string.format('{"passed":true,"sceneId":"%s","renderId":"%s","sceneSnapshot":"%s","toolCount":%d}\n', escape(sceneId), escape(renderId), escape(sceneSnapshot), count))
file:close()
