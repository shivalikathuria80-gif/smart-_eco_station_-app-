// fx_sim: physics + particle simulation for the Smart Eco Station CGI film.
//
//  1. Paper-ball rigid body: falls through the roof opening in slow motion,
//     lands on the sorting flap, rides the flap as it tips to the DRY side,
//     rolls off the edge and bounces onto the waste pile in the DRY bin.
//     Output: ball.csv  (frame, x, y, z, rot_x, rot_y, rot_z)
//  2. Dust motes: thousands of particles drifting in a divergence-free
//     curl-noise air field (the "light beam dust" seen in every shot).
//     Output: dust.bin  (int32 count, int32 frames, then float32 xyz per particle per frame)
//
// Units: metres and seconds, Blender world space (Z up). Build: see CMakeLists.txt.
#include "common.hpp"

#include <array>
#include <cstdint>
#include <random>
#include <vector>

struct V3 { double x, y, z; };
static V3 operator+(V3 a, V3 b) { return {a.x + b.x, a.y + b.y, a.z + b.z}; }
static V3 operator*(V3 a, double s) { return {a.x * s, a.y * s, a.z * s}; }

// ---------------------------------------------------------------- value noise
static double hash3(int x, int y, int z, int seed) {
    uint32_t h = (uint32_t)x * 374761393u + (uint32_t)y * 668265263u + (uint32_t)z * 2147483647u + (uint32_t)seed * 144665u;
    h = (h ^ (h >> 13)) * 1274126177u;
    h ^= h >> 16;
    return (h & 0xffffff) / double(0xffffff) * 2.0 - 1.0;
}
static double vnoise(double x, double y, double z, int seed) {
    int xi = (int)std::floor(x), yi = (int)std::floor(y), zi = (int)std::floor(z);
    double fx = x - xi, fy = y - yi, fz = z - zi;
    auto s = [](double t) { return t * t * t * (t * (t * 6 - 15) + 10); };  // quintic fade
    double u = s(fx), v = s(fy), w = s(fz);
    double r = 0;
    for (int c = 0; c < 8; ++c) {
        int dx = c & 1, dy = (c >> 1) & 1, dz = (c >> 2) & 1;
        double wt = (dx ? u : 1 - u) * (dy ? v : 1 - v) * (dz ? w : 1 - w);
        r += wt * hash3(xi + dx, yi + dy, zi + dz, seed);
    }
    return r;
}
static double fbm(V3 p, int seed) {
    double a = 0.5, r = 0;
    for (int o = 0; o < 3; ++o) { r += a * vnoise(p.x, p.y, p.z, seed + o * 31); p = p * 2.03; a *= 0.5; }
    return r;
}
// Curl of a vector potential made of three noise fields -> incompressible flow.
static V3 curl(V3 p, double t) {
    const double e = 1e-3;
    auto P = [&](V3 q, int k) { return fbm({q.x, q.y, q.z + t * 0.05}, 17 + k * 101); };
    auto d = [&](int comp, V3 dir) {
        V3 a = p + dir * e, b = p + dir * -e;
        return (P(a, comp) - P(b, comp)) / (2 * e);
    };
    V3 X{1, 0, 0}, Y{0, 1, 0}, Z{0, 0, 1};
    return {d(2, Y) - d(1, Z), d(0, Z) - d(2, X), d(1, X) - d(0, Y)};
}

// ---------------------------------------------------------------- paper ball
struct BallFrame { int frame; double x, y, z, rx, ry, rz; };

static std::vector<BallFrame> simulate_ball(const Timeline& T) {
    const double fps = T["fps"], slow = T["slowmo"];
    const int f0 = (int)T["drop_start"], f1 = (int)T["frame_end"];
    const double g = 9.81, r = 0.011;
    const double pivot_x = 0.0, pivot_z = 0.1952, flap_top = 0.0034, flap_half = 0.060;
    const double pile_z = 0.094, bin_lo = 0.012, bin_hi = 0.134;
    const double y = -0.035;

    double x = 0.026, z = 0.43, vx = 0.0, vz = -0.05;
    double rx = 0.3, ry = 0.0, rz = 0.7, spin = 2.0;  // gentle tumble while airborne
    bool resting = false;
    std::vector<BallFrame> out;
    const int sub = 400;

    for (int f = f0; f <= f1; ++f) {
        out.push_back({f, x, y, z, rx, ry, rz});
        const double dt = slow / fps / sub;
        for (int s = 0; s < sub && !resting; ++s) {
            const double frame = f + double(s) / sub;
            const double th = flap_angle(T, frame);
            const double c = std::cos(th), sn = std::sin(th);
            vz -= g * dt;
            x += vx * dt;
            z += vz * dt;
            bool contact = false;
            // --- flap contact (flap rotates about the Y axis through the pivot)
            double dx = x - pivot_x, dz = z - pivot_z;
            double xl = dx * c - dz * sn, zl = dx * sn + dz * c;
            if (std::fabs(xl) <= flap_half && zl < flap_top + r && zl > -0.01) {
                zl = flap_top + r;
                x = pivot_x + xl * c + zl * sn;
                z = pivot_z - xl * sn + zl * c;
                const double tx = c, tz = -sn, nx = sn, nz = c;
                double vn = vx * nx + vz * nz, vt = vx * tx + vz * tz;
                if (vn < -0.15) vn = -vn * 0.22; else vn = 0.0;          // paper barely bounces
                vt += (-g * tz) * (5.0 / 7.0) * dt - vt * 1.5 * dt;      // rolling + paper drag
                vx = vt * tx + vn * nx;
                vz = vt * tz + vn * nz;
                contact = true;
            }
            // --- DRY bin: side walls and the top of the waste pile
            if (x > 0.02 && z < 0.185) {
                if (x < bin_lo + r) { x = bin_lo + r; vx = std::fabs(vx) * 0.3; }
                if (x > bin_hi - r) { x = bin_hi - r; vx = -std::fabs(vx) * 0.3; }
                const double surf = pile_z + 0.004 * std::sin(x * 180.0);
                if (z < surf + r) {
                    z = surf + r;
                    if (vz < -0.2) vz = -vz * 0.28; else vz = 0;
                    vx *= std::exp(-6.0 * dt);
                    contact = true;
                    if (std::fabs(vx) < 0.002 && std::fabs(vz) < 0.01) resting = true;
                }
            }
            if (contact) {
                ry += vx / r * dt;  // roll without slipping
            } else {
                rx += spin * dt; rz += spin * 0.6 * dt;
            }
        }
    }
    return out;
}

// ---------------------------------------------------------------- dust motes
static void simulate_dust(const Timeline& T, const std::string& path, int count) {
    const int frames = (int)(T["frame_end"] - T["frame_start"] + 1);
    const double fps = T["fps"];
    const V3 lo{-0.85, -0.75, 0.0}, hi{0.95, 0.55, 0.62};
    std::mt19937 rng(20261230);
    std::uniform_real_distribution<double> U(0, 1);
    std::vector<V3> p(count);
    for (auto& q : p) q = {lo.x + U(rng) * (hi.x - lo.x), lo.y + U(rng) * (hi.y - lo.y), lo.z + U(rng) * (hi.z - lo.z)};

    std::ofstream f(path, std::ios::binary);
    int32_t hdr[2] = {count, frames};
    f.write((char*)hdr, sizeof hdr);
    std::vector<float> buf(count * 3);
    const int sub = 2;
    for (int fr = 0; fr < frames; ++fr) {
        for (int i = 0; i < count; ++i) { buf[i * 3] = (float)p[i].x; buf[i * 3 + 1] = (float)p[i].y; buf[i * 3 + 2] = (float)p[i].z; }
        f.write((char*)buf.data(), buf.size() * sizeof(float));
        const double t = fr / fps, dt = 1.0 / fps / sub;
        for (int s = 0; s < sub; ++s)
            for (auto& q : p) {
                V3 v = curl(q * 3.5, t) * 0.0045;  // ~4 mm/s lazy swirls
                v.z -= 0.0006;                      // very slow settling
                q = q + v * dt;
                if (q.z < lo.z) q.z = hi.z;           // recycle
                if (q.x < lo.x) q.x = hi.x;
                if (q.x > hi.x) q.x = lo.x;
                if (q.y < lo.y) q.y = hi.y;
                if (q.y > hi.y) q.y = lo.y;
            }
    }
}

int main(int argc, char** argv) {
    const std::string tl = argc > 1 ? argv[1] : "timeline.txt";
    const std::string outdir = argc > 2 ? argv[2] : ".";
    Timeline T(tl);

    auto ball = simulate_ball(T);
    std::ofstream c(outdir + "/ball.csv");
    c << "frame,x,y,z,rx,ry,rz\n";
    for (auto& b : ball) c << b.frame << ',' << b.x << ',' << b.y << ',' << b.z << ',' << b.rx << ',' << b.ry << ',' << b.rz << '\n';
    std::printf("ball: %zu frames, rests at x=%.3f z=%.3f\n", ball.size(), ball.back().x, ball.back().z);

    const int dust = 1600;
    simulate_dust(T, outdir + "/dust.bin", dust);
    std::printf("dust: %d motes written\n", dust);
    return 0;
}
