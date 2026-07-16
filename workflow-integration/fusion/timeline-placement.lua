local outputPath = assert(arg[1], "Output path is required")
local recordFrame = assert(tonumber(arg[2]), "Record frame is required")
local duration = assert(tonumber(arg[3]), "Duration is required")
local resolve = (Resolve and Resolve()) or (bmd and bmd.scriptapp("Resolve"))
local project = assert(resolve and resolve:GetProjectManager():GetCurrentProject(), "No current Resolve project")
local timeline = assert(project:GetCurrentTimeline(), "No current timeline")
local finish = recordFrame + duration
local function trackAvailable(track)
    for _, item in pairs(timeline:GetItemListInTrack("video", track) or {}) do
        if type(item) == "userdata" or type(item) == "table" then
            local itemStart, itemEnd = tonumber(item:GetStart()), tonumber(item:GetEnd())
            if itemStart < finish and itemEnd > recordFrame then return false end
        end
    end
    return true
end
local tracks = tonumber(timeline:GetTrackCount("video") or 0)
local selected
for track = 1, tracks do if trackAvailable(track) then selected = track break end end
if not selected then
    assert(timeline:AddTrack("video"), "Could not add a video track for the inserted map")
    selected = tracks + 1
end
local file = assert(io.open(outputPath, "w"))
file:write(string.format('{"passed":true,"recordFrame":%d,"trackIndex":%d,"duration":%d}\n', recordFrame, selected, duration))
file:close()
