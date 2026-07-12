#include <mbgl/gfx/headless_frontend.hpp>
#include <mbgl/map/map.hpp>
#include <mbgl/map/map_options.hpp>
#include <mbgl/style/style.hpp>
#include <mbgl/util/image.hpp>
#include <mbgl/util/run_loop.hpp>

#include <rapidjson/document.h>
#include <rapidjson/stringbuffer.h>
#include <rapidjson/writer.h>

#include <algorithm>
#include <cmath>
#include <cstdint>
#include <deque>
#include <filesystem>
#include <fstream>
#include <future>
#include <iostream>
#include <memory>
#include <sstream>
#include <stdexcept>
#include <string>
#include <string_view>
#include <thread>
#include <vector>

namespace fs = std::filesystem;

struct Camera {
    double lon;
    double lat;
    double zoom;
    double bearing;
};

std::string readFile(const fs::path& path) {
    std::ifstream input(path, std::ios::binary);
    if (!input) throw std::runtime_error("could not read " + path.string());
    return {std::istreambuf_iterator<char>(input), std::istreambuf_iterator<char>()};
}

std::string readStdin() {
    std::ostringstream input;
    input << std::cin.rdbuf();
    return input.str();
}

std::vector<Camera> parseCameras(const std::string& json) {
    rapidjson::Document document;
    document.Parse(json.c_str());
    if (document.HasParseError() || !document.IsArray() || document.Empty()) {
        throw std::runtime_error("camera input must be a non-empty JSON array");
    }

    std::vector<Camera> cameras;
    cameras.reserve(document.Size());
    for (const auto& item : document.GetArray()) {
        if (!item.IsObject() || !item.HasMember("lon") || !item["lon"].IsNumber() ||
            !item.HasMember("lat") || !item["lat"].IsNumber() ||
            !item.HasMember("zoom") || !item["zoom"].IsNumber()) {
            throw std::runtime_error("each camera requires numeric lon, lat, and zoom");
        }
        const double bearing = item.HasMember("rot") && item["rot"].IsNumber()
            ? item["rot"].GetDouble()
            : 0.0;
        const Camera camera{
            item["lon"].GetDouble(), item["lat"].GetDouble(), item["zoom"].GetDouble(), bearing};
        if (!std::isfinite(camera.lon) || !std::isfinite(camera.lat) ||
            !std::isfinite(camera.zoom) || !std::isfinite(camera.bearing)) {
            throw std::runtime_error("camera values must be finite");
        }
        cameras.push_back(camera);
    }
    return cameras;
}

std::string cappedStyle(const std::string& json, int cap) {
    rapidjson::Document document;
    document.Parse(json.c_str());
    if (document.HasParseError() || !document.IsObject()) {
        throw std::runtime_error("style is not valid JSON");
    }
    if (document.HasMember("sources") && document["sources"].IsObject()) {
        for (auto& source : document["sources"].GetObject()) {
            auto& value = source.value;
            if (!value.IsObject() || !value.HasMember("type") || !value["type"].IsString() ||
                std::string_view(value["type"].GetString()) != "vector") continue;
            if (value.HasMember("maxzoom") && value["maxzoom"].IsNumber()) {
                value["maxzoom"].SetInt(std::min(cap, static_cast<int>(value["maxzoom"].GetDouble())));
            } else {
                value.AddMember("maxzoom", cap, document.GetAllocator());
            }
        }
    }
    rapidjson::StringBuffer buffer;
    rapidjson::Writer<rapidjson::StringBuffer> writer(buffer);
    document.Accept(writer);
    return {buffer.GetString(), buffer.GetSize()};
}

class NativeMap {
public:
    NativeMap(mbgl::Size size, const std::string& cachePath, const std::string& style)
        : frontend(size, 1.0f),
          map(frontend,
              mbgl::MapObserver::nullObserver(),
              mbgl::MapOptions().withMapMode(mbgl::MapMode::Static).withSize(size).withPixelRatio(1.0f),
              mbgl::ResourceOptions()
                  .withCachePath(cachePath)
                  .withAssetPath(".")
                  .withTileServerOptions(mbgl::TileServerOptions::MapTilerConfiguration())) {
        map.getStyle().loadJSON(style);
    }

    void setStyle(const std::string& style) { map.getStyle().loadJSON(style); }

    mbgl::PremultipliedImage render(const Camera& camera) {
        map.jumpTo(mbgl::CameraOptions()
                       .withCenter(mbgl::LatLng{camera.lat, camera.lon})
                       .withZoom(camera.zoom)
                       .withBearing(camera.bearing)
                       .withPitch(0.0));
        return frontend.render(map).image;
    }

private:
    mbgl::HeadlessFrontend frontend;
    mbgl::Map map;
};

mbgl::PremultipliedImage blend(
    mbgl::PremultipliedImage base, mbgl::PremultipliedImage low, double opacity) {
    if (opacity <= 0.0) return base;
    if (opacity >= 1.0) return low;
    const double baseWeight = 1.0 - opacity;
    for (std::size_t index = 0; index < base.bytes(); ++index) {
        base.data[index] = static_cast<std::uint8_t>(std::lround(
            base.data[index] * baseWeight + low.data[index] * opacity));
    }
    return base;
}

void writePNG(const fs::path& destination, mbgl::PremultipliedImage image) {
    const fs::path temporary = destination.string() + ".part";
    const std::string png = mbgl::encodePNG(image);
    {
        std::ofstream output(temporary, std::ios::binary);
        if (!output) throw std::runtime_error("could not write " + temporary.string());
        output.write(png.data(), static_cast<std::streamsize>(png.size()));
        if (!output) throw std::runtime_error("could not finish " + temporary.string());
    }
    fs::rename(temporary, destination);
}

int main(int argc, char** argv) {
    try {
        if (argc != 7) {
            throw std::runtime_error(
                "usage: map-motion-render STYLE WIDTH HEIGHT OUTPUT_DIR CACHE CROSSFADE < cameras.json");
        }
        const fs::path stylePath = fs::absolute(argv[1]);
        const int width = std::stoi(argv[2]);
        const int height = std::stoi(argv[3]);
        const fs::path outputDirectory = fs::absolute(argv[4]);
        const fs::path cachePath = fs::absolute(argv[5]);
        const std::string crossfadeText = argv[6];
        if (width < 1 || height < 1 || (crossfadeText != "0" && crossfadeText != "1")) {
            throw std::runtime_error("invalid dimensions or crossfade value");
        }
        const bool crossfade = crossfadeText == "1";
        const std::string style = readFile(stylePath);
        const std::vector<Camera> cameras = parseCameras(readStdin());
        fs::create_directories(outputDirectory);
        fs::create_directories(cachePath.parent_path());

        mbgl::util::RunLoop loop;
        const mbgl::Size size{static_cast<std::uint32_t>(width), static_cast<std::uint32_t>(height)};
        NativeMap base(size, cachePath.string(), style);
        std::unique_ptr<NativeMap> low;
        int lowCap = -1;
        if (crossfade) {
            lowCap = std::max(0, static_cast<int>(std::floor(cameras.front().zoom)) - 1);
            low = std::make_unique<NativeMap>(size, cachePath.string(), cappedStyle(style, lowCap));
        }

        const unsigned encoderCount = std::clamp(std::thread::hardware_concurrency() / 2, 1u, 4u);
        std::deque<std::future<void>> encoders;
        for (std::size_t frame = 0; frame < cameras.size(); ++frame) {
            const fs::path destination = outputDirectory /
                ("frame_" + [&] {
                    std::ostringstream number;
                    number.width(5);
                    number.fill('0');
                    number << frame;
                    return number.str();
                }() + ".png");

            if (!fs::exists(destination)) {
                auto image = base.render(cameras[frame]);
                if (low) {
                    const int cap = std::max(0, static_cast<int>(std::floor(cameras[frame].zoom)) - 1);
                    if (cap != lowCap) {
                        lowCap = cap;
                        low->setStyle(cappedStyle(style, lowCap));
                    }
                    auto lowImage = low->render(cameras[frame]);
                    const double opacity = cameras[frame].zoom <= 0.0
                        ? 0.0
                        : 1.0 - (cameras[frame].zoom - std::floor(cameras[frame].zoom));
                    image = blend(std::move(image), std::move(lowImage), opacity);
                }
                encoders.push_back(std::async(
                    std::launch::async, writePNG, destination, std::move(image)));
                if (encoders.size() >= encoderCount) {
                    encoders.front().get();
                    encoders.pop_front();
                }
            }
            std::cout << "rendered " << (frame + 1) << '/' << cameras.size() << '\n' << std::flush;
        }
        while (!encoders.empty()) {
            encoders.front().get();
            encoders.pop_front();
        }
        return 0;
    } catch (const std::exception& error) {
        std::cerr << "native render failed: " << error.what() << '\n';
        return 1;
    }
}
