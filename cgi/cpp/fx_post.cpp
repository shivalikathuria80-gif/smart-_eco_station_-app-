// fx_post: the "lens and film" of the Smart Eco Station CGI film.
//
// Takes Blender's linear HDR frames and does, in C++ with OpenMP:
//   * physically motivated bloom (6-level Gaussian pyramid of the over-exposed energy)
//   * volumetric god rays: radial light scattering from the on-screen light source
//   * anamorphic horizontal streaks (the blue "cinema lens" flare)
//   * lens ghosts + halo along the optical axis
//   * radial chromatic aberration and lens vignetting
//   * ACES filmic tone mapping, teal/orange grade, animated film grain
//   * fade in / fade out
// Usage: fx_post <timeline.txt> <hdr_dir> <meta_dir> <out_dir> <first> <last> [step]
#define STB_IMAGE_IMPLEMENTATION
#define STB_IMAGE_WRITE_IMPLEMENTATION
#include "third_party/stb_image.h"
#include "third_party/stb_image_write.h"
#include "common.hpp"

#include <algorithm>
#include <cstdint>
#include <string>
#include <vector>

struct Img {
    int w = 0, h = 0;
    std::vector<float> p;  // RGB
    Img() = default;
    Img(int W, int H) : w(W), h(H), p(size_t(W) * H * 3, 0.f) {}
    float* at(int x, int y) { return &p[(size_t(y) * w + x) * 3]; }
    const float* at(int x, int y) const { return &p[(size_t(y) * w + x) * 3]; }
    void sample(float u, float v, float out[3]) const {  // bilinear, clamped, u/v in pixels
        u = std::clamp(u, 0.f, float(w - 1)); v = std::clamp(v, 0.f, float(h - 1));
        int x0 = int(u), y0 = int(v), x1 = std::min(x0 + 1, w - 1), y1 = std::min(y0 + 1, h - 1);
        float fx = u - x0, fy = v - y0;
        for (int c = 0; c < 3; ++c)
            out[c] = (at(x0, y0)[c] * (1 - fx) + at(x1, y0)[c] * fx) * (1 - fy) + (at(x0, y1)[c] * (1 - fx) + at(x1, y1)[c] * fx) * fy;
    }
};

static float luma(const float* c) { return 0.2126f * c[0] + 0.7152f * c[1] + 0.0722f * c[2]; }

static Img downsample(const Img& s) {
    Img d(std::max(1, s.w / 2), std::max(1, s.h / 2));
#pragma omp parallel for
    for (int y = 0; y < d.h; ++y)
        for (int x = 0; x < d.w; ++x) {
            float acc[3] = {0, 0, 0};
            for (int j = 0; j < 2; ++j)
                for (int i = 0; i < 2; ++i) {
                    const float* c = s.at(std::min(2 * x + i, s.w - 1), std::min(2 * y + j, s.h - 1));
                    for (int k = 0; k < 3; ++k) acc[k] += c[k] * 0.25f;
                }
            std::copy(acc, acc + 3, d.at(x, y));
        }
    return d;
}

// separable Gaussian; horizontal-only when vertical == false (used for anamorphic streaks)
static void blur(Img& im, float sigma, bool horizontal = true, bool vertical = true) {
    int r = int(std::ceil(sigma * 3));
    std::vector<float> k(2 * r + 1);
    float sum = 0;
    for (int i = -r; i <= r; ++i) sum += k[i + r] = std::exp(-0.5f * i * i / (sigma * sigma));
    for (auto& v : k) v /= sum;
    Img tmp(im.w, im.h);
    if (horizontal) {
#pragma omp parallel for
        for (int y = 0; y < im.h; ++y)
            for (int x = 0; x < im.w; ++x) {
                float a[3] = {0, 0, 0};
                for (int i = -r; i <= r; ++i) {
                    const float* c = im.at(std::clamp(x + i, 0, im.w - 1), y);
                    for (int q = 0; q < 3; ++q) a[q] += c[q] * k[i + r];
                }
                std::copy(a, a + 3, tmp.at(x, y));
            }
        im.p.swap(tmp.p);
    }
    if (vertical) {
#pragma omp parallel for
        for (int y = 0; y < im.h; ++y)
            for (int x = 0; x < im.w; ++x) {
                float a[3] = {0, 0, 0};
                for (int i = -r; i <= r; ++i) {
                    const float* c = im.at(x, std::clamp(y + i, 0, im.h - 1));
                    for (int q = 0; q < 3; ++q) a[q] += c[q] * k[i + r];
                }
                std::copy(a, a + 3, tmp.at(x, y));
            }
        im.p.swap(tmp.p);
    }
}

static void add_scaled(Img& dst, const Img& src, float s) {  // src may be smaller: upsample bilinear
    const float sx = float(src.w) / dst.w, sy = float(src.h) / dst.h;
#pragma omp parallel for
    for (int y = 0; y < dst.h; ++y)
        for (int x = 0; x < dst.w; ++x) {
            float c[3];
            src.sample((x + 0.5f) * sx - 0.5f, (y + 0.5f) * sy - 0.5f, c);
            float* d = dst.at(x, y);
            for (int q = 0; q < 3; ++q) d[q] += c[q] * s;
        }
}

static Img bright_pass(const Img& s, float thr, float knee) {
    Img b(s.w, s.h);
#pragma omp parallel for
    for (int y = 0; y < s.h; ++y)
        for (int x = 0; x < s.w; ++x) {
            const float* c = s.at(x, y);
            float l = luma(c);
            float soft = std::clamp(l - thr + knee, 0.f, 2 * knee);
            soft = soft * soft / (4 * knee + 1e-5f);
            float w = std::max(soft, l - thr) / std::max(l, 1e-5f);
            for (int q = 0; q < 3; ++q) b.at(x, y)[q] = c[q] * w;
        }
    return b;
}

static float aces(float x) {  // Narkowicz ACES filmic fit
    const float a = 2.51f, b = 0.03f, c = 2.43f, d = 0.59f, e = 0.14f;
    return std::clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.f, 1.f);
}
static float to_srgb(float x) { return x <= 0.0031308f ? 12.92f * x : 1.055f * std::pow(x, 1 / 2.4f) - 0.055f; }
static float hashf(uint32_t n) {
    n = (n << 13) ^ n;
    n = n * (n * n * 15731u + 789221u) + 1376312589u;
    return float(n & 0x7fffffffu) / float(0x7fffffff);
}

struct Meta { float x = 0.5f, y = 0.5f, s = 0; std::string kind = "none", cam; };

static Meta read_meta(const std::string& path) {
    Meta m;
    std::ifstream f(path);
    if (f) f >> m.x >> m.y >> m.s >> m.kind >> m.cam;
    m.y = 1.f - m.y;  // Blender's camera view has y up; images have y down
    return m;
}

// Per-shot exposure in stops (scene-referred -> display), picked by eye.
static float exposure_for(const std::string& cam) {
    if (cam == "cam_reveal") return -0.5f;
    if (cam == "cam_card") return -0.3f;
    if (cam == "cam_drop") return 0.0f;
    if (cam == "cam_compact") return 0.0f;
    if (cam == "cam_solar") return 0.0f;
    if (cam == "cam_weather") return -0.4f;
    if (cam == "cam_hero") return 0.0f;
    return 0.0f;
}

static void process(const Timeline& T, const std::string& hdr, const std::string& meta, const std::string& out, int frame) {
    int w, h, n;
    float* raw = stbi_loadf(hdr.c_str(), &w, &h, &n, 3);
    if (!raw) { std::fprintf(stderr, "skip %s\n", hdr.c_str()); return; }
    Img src(w, h);
    std::copy(raw, raw + size_t(w) * h * 3, src.p.begin());
    stbi_image_free(raw);
    Meta M = read_meta(meta);
    const float ev = std::pow(2.f, exposure_for(M.cam));
    for (auto& v : src.p) v = std::max(0.f, v * ev);

    Img fx(w, h);  // everything the lens adds

    // ---- bloom pyramid
    {
        Img level = downsample(bright_pass(src, 1.0f, 0.5f));
        const float weights[6] = {0.5f, 0.6f, 0.7f, 0.8f, 0.9f, 1.0f};
        for (int i = 0; i < 6 && level.w > 8; ++i) {
            Img b = level;
            blur(b, 2.5f);
            add_scaled(fx, b, 0.03f * weights[i]);
            level = downsample(level);
        }
    }
    // ---- anamorphic streaks from the hottest highlights
    {
        Img s = downsample(downsample(bright_pass(src, 3.0f, 1.0f)));
        blur(s, w / 60.f, true, false);
        blur(s, 1.2f, false, true);
        for (size_t i = 0; i < s.p.size(); i += 3) { s.p[i] *= 0.35f; s.p[i + 1] *= 0.6f; s.p[i + 2] *= 1.25f; }
        add_scaled(fx, s, 0.10f);
    }
    // ---- god rays + ghosts from the light source
    if (M.s > 0.01f) {
        Img occ = downsample(bright_pass(src, 0.6f, 0.4f));
        Img rays(occ.w, occ.h);
        const float lx = M.x * occ.w, ly = M.y * occ.h;
        const int N = 72;
        const float decay = 0.965f, density = 0.85f;
#pragma omp parallel for
        for (int y = 0; y < occ.h; ++y)
            for (int x = 0; x < occ.w; ++x) {
                float u = x, v = y, du = (lx - x) * density / N, dv = (ly - y) * density / N;
                float acc[3] = {0, 0, 0}, wgt = 1.f, c[3];
                for (int i = 0; i < N; ++i) {
                    u += du; v += dv;
                    occ.sample(u, v, c);
                    for (int q = 0; q < 3; ++q) acc[q] += c[q] * wgt;
                    wgt *= decay;
                }
                for (int q = 0; q < 3; ++q) rays.at(x, y)[q] = acc[q] / N;
            }
        const float tint[3] = {1.0f, 0.85f, 0.65f};
        for (size_t i = 0; i < rays.p.size(); ++i) rays.p[i] *= tint[i % 3];
        add_scaled(fx, rays, 0.9f * std::min(M.s, 1.5f));

        if (M.x > -0.2f && M.x < 1.2f && M.y > -0.2f && M.y < 1.2f) {
            const float cx = 0.5f, cy = 0.5f;
            struct G { float k, r, cr, cg, cb; };
            const G ghosts[] = {{0.45f, 0.035f, 0.3f, 0.6f, 1.0f}, {0.85f, 0.06f, 1.0f, 0.55f, 0.25f},
                                {1.35f, 0.02f, 0.4f, 1.0f, 0.5f}, {1.8f, 0.09f, 0.35f, 0.45f, 1.0f},
                                {-0.35f, 0.025f, 1.0f, 0.8f, 0.6f}};
            const float aspect = float(w) / h;
#pragma omp parallel for
            for (int y = 0; y < h; ++y)
                for (int x = 0; x < w; ++x) {
                    const float u = (x + 0.5f) / w, v = (y + 0.5f) / h;
                    float* d = fx.at(x, y);
                    for (const G& g : ghosts) {
                        const float gx = cx + (cx - M.x) * g.k, gy = cy + (cy - M.y) * g.k;
                        const float dx = (u - gx) * aspect, dy = v - gy;
                        const float dd = std::sqrt(dx * dx + dy * dy) / g.r;
                        if (dd < 1.2f) {
                            const float a = std::clamp((1.2f - dd) * 4.f, 0.f, 1.f) * (0.6f + 0.4f * dd) * 0.05f * M.s;
                            d[0] += a * g.cr; d[1] += a * g.cg; d[2] += a * g.cb;
                        }
                    }
                    // halo ring around the image centre, facing the light
                    const float hx = (u - cx) * aspect, hy = v - cy;
                    const float hr = std::sqrt(hx * hx + hy * hy);
                    const float ring = std::exp(-std::pow((hr - 0.42f) / 0.012f, 2.f));
                    const float facing = std::max(0.f, (hx * (M.x - cx) * aspect + hy * (M.y - cy))) * 4.f;
                    const float a = ring * std::min(facing, 1.f) * 0.025f * M.s;
                    d[0] += a * 0.8f; d[1] += a * 0.9f; d[2] += a * 1.0f;
                }
        }
    }

    // ---- composite: chromatic aberration, vignette, tone map, grade, grain
    const int f0 = (int)T["frame_start"], f1 = (int)T["frame_end"];
    const float fade = float(smoothstep(f0, f0 + 30, frame) * (1.0 - smoothstep(f1 - 36, f1, frame)));
    std::vector<uint8_t> png(size_t(w) * h * 3);
    const float aspect = float(w) / h;
#pragma omp parallel for
    for (int y = 0; y < h; ++y)
        for (int x = 0; x < w; ++x) {
            const float u = (x + 0.5f) / w - 0.5f, v = (y + 0.5f) / h - 0.5f;
            const float r2 = u * u * aspect * aspect * 0.25f + v * v;
            const float ca = 0.0035f * r2 * w;  // pixels of red/blue split at the edges
            float cr[3], cb[3];
            const float len = std::sqrt(u * u + v * v) + 1e-6f;
            src.sample(x + u / len * ca, y + v / len * ca, cr);
            src.sample(x - u / len * ca, y - v / len * ca, cb);
            const float* cg = src.at(x, y);
            const float* e = fx.at(x, y);
            float c[3] = {cr[0] + e[0], cg[1] + e[1], cb[2] + e[2]};
            const float vig = 1.f - 0.42f * std::pow(r2 * 2.2f, 1.3f);
            for (int q = 0; q < 3; ++q) c[q] = aces(c[q] * std::max(vig, 0.f) * fade);
            // split-tone grade: teal shadows, warm highlights, gentle saturation lift
            const float l = 0.2126f * c[0] + 0.7152f * c[1] + 0.0722f * c[2];
            const float sh = std::clamp(1.f - l * 2.f, 0.f, 1.f), hi = std::clamp(l * 2.f - 1.f, 0.f, 1.f);
            c[0] += -0.025f * sh + 0.03f * hi; c[1] += 0.008f * sh + 0.012f * hi; c[2] += 0.03f * sh - 0.025f * hi;
            for (int q = 0; q < 3; ++q) c[q] = l + (c[q] - l) * 1.0f;
            // film grain: stronger in the mid-tones, new pattern every frame
            const uint32_t seed = uint32_t(x) * 1973u + uint32_t(y) * 9277u + uint32_t(frame) * 26699u;
            const float g = (hashf(seed) + hashf(seed ^ 0x9e3779b9u) - 1.f) * 0.035f * (0.35f + 2.6f * l * (1.f - l));
            for (int q = 0; q < 3; ++q) {
                const float s = std::clamp(to_srgb(std::clamp(c[q], 0.f, 1.f)) + g, 0.f, 1.f);
                png[(size_t(y) * w + x) * 3 + q] = uint8_t(s * 255.f + 0.5f);
            }
        }
    stbi_write_png(out.c_str(), w, h, 3, png.data(), w * 3);
}

int main(int argc, char** argv) {
    if (argc < 7) {
        std::fprintf(stderr, "usage: fx_post timeline.txt hdr_dir meta_dir out_dir first last [step]\n");
        return 1;
    }
    Timeline T(argv[1]);
    const std::string hdr = argv[2], meta = argv[3], out = argv[4];
    const int a = std::atoi(argv[5]), b = std::atoi(argv[6]), step = argc > 7 ? std::atoi(argv[7]) : 1;
    char name[64];
    for (int f = a; f <= b; f += step) {
        std::snprintf(name, sizeof name, "/f_%04d", f);
        process(T, hdr + name + ".hdr", meta + name + ".txt", out + name + ".png", f);
        std::printf("post %d\n", f);
        std::fflush(stdout);
    }
    return 0;
}
