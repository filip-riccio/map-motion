local outputPath = assert(arg[1], "Output path is required")
local expectedPlate = tostring(assert(arg[2], "Expected plate path is required"))
local resolve = (Resolve and Resolve()) or (bmd and bmd.scriptapp("Resolve"))
assert(resolve, "Could not connect to Resolve")
local manager = assert(resolve:GetProjectManager(), "Project Manager unavailable")
local project = assert(manager:GetCurrentProject(), "No current project")
local timeline = assert(project:GetCurrentTimeline(), "No current timeline")
local function timecodeFrames(value, fps)
    local h, m, s, f = tostring(value or "00:00:00:00"):gsub(";", ":"):match("^(%d+):(%d+):(%d+):(%d+)$")
    return (((tonumber(h) or 0) * 60 + (tonumber(m) or 0)) * 60 + (tonumber(s) or 0)) * fps + (tonumber(f) or 0)
end
local function framesTimecode(value, fps)
    local frame = math.max(0, math.floor(value + 0.5))
    local hours = math.floor(frame / (fps * 3600)) frame = frame - hours * fps * 3600
    local minutes = math.floor(frame / (fps * 60)) frame = frame - minutes * fps * 60
    local seconds = math.floor(frame / fps) frame = frame - seconds * fps
    return string.format("%02d:%02d:%02d:%02d", hours, minutes, seconds, frame)
end
local item
for track = 1, tonumber(timeline:GetTrackCount("video") or 0) do
    for _, candidate in pairs(timeline:GetItemListInTrack("video", track) or {}) do
        if type(candidate) == "userdata" or type(candidate) == "table" then
            local media = candidate:GetMediaPoolItem()
            local filePath = media and tostring(media:GetClipProperty("File Path") or "") or ""
            if filePath == expectedPlate then item = candidate break end
        end
    end
    if item then break end
end
assert(item, "The newly imported Map Motion plate was not found on the timeline")
local fps = math.floor(tonumber(timeline:GetSetting("timelineFrameRate")) + 0.5)
local startFrame = tonumber(timeline:GetStartFrame() or 0)
local startTimecode = tostring(timeline:GetStartTimecode() or "00:00:00:00")
local itemTimecode = framesTimecode(timecodeFrames(startTimecode, fps) + tonumber(item:GetStart()) - startFrame, fps)
assert(timeline:SetCurrentTimecode(itemTimecode), "Could not move the playhead to the inserted clip")
local comp = item:GetFusionCompCount() > 0 and item:GetFusionCompByIndex(1) or item:AddFusionComp()
assert(comp, "Could not create a Fusion composition for the inserted clip")
assert(resolve:OpenPage("fusion"), "Could not open the Fusion page")
local name = tostring(item:GetName() or "")
local function escape(value) return tostring(value or ""):gsub("\\", "\\\\"):gsub('"', '\\"') end
local file = assert(io.open(outputPath, "w"))
file:write(string.format('{"passed":true,"clipName":"%s","timecode":"%s","fusionCompositions":%d}\n', escape(name), escape(itemTimecode), tonumber(item:GetFusionCompCount()) or 0))
file:close()
