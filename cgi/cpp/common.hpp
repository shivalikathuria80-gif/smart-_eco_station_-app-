// Shared helpers for the Smart Eco Station CGI tools.
#pragma once
#include <cmath>
#include <cstdio>
#include <fstream>
#include <map>
#include <sstream>
#include <stdexcept>
#include <string>

// Reads key=value lines from timeline.txt (lines starting with # are comments).
struct Timeline {
    std::map<std::string, double> v;
    explicit Timeline(const std::string& path) {
        std::ifstream f(path);
        if (!f) throw std::runtime_error("cannot open " + path);
        std::string line;
        while (std::getline(f, line)) {
            if (line.empty() || line[0] == '#') continue;
            auto eq = line.find('=');
            if (eq == std::string::npos) continue;
            v[line.substr(0, eq)] = std::stod(line.substr(eq + 1));
        }
    }
    double operator[](const std::string& k) const {
        auto it = v.find(k);
        if (it == v.end()) throw std::runtime_error("timeline key missing: " + k);
        return it->second;
    }
};

inline double smoothstep(double a, double b, double x) {
    if (b == a) return x >= b ? 1.0 : 0.0;
    double t = (x - a) / (b - a);
    t = t < 0 ? 0 : (t > 1 ? 1 : t);
    return t * t * (3 - 2 * t);
}

// Flap angle (radians) at a given frame. Positive = DRY side (+x) goes down.
// Mirrored exactly in blender/build_scene.py so the physics and the animation agree.
inline double flap_angle(const Timeline& T, double frame) {
    const double a = T["flap_angle_deg"] * M_PI / 180.0;
    return a * (smoothstep(T["flap_tilt_start"], T["flap_tilt_end"], frame) -
                smoothstep(T["flap_return_start"], T["flap_return_end"], frame));
}
