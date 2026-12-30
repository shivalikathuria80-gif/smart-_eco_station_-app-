// fx_audio: synthesises the whole soundtrack of the Smart Eco Station film from scratch, in C++.
// No samples are used: every sound is built from oscillators, filtered noise and envelopes,
// placed on the same timeline.txt the renderer uses, then run through a stereo
// Schroeder reverb. Output: 48 kHz 16-bit stereo WAV.
// Usage: fx_audio <timeline.txt> <out.wav>
#include "common.hpp"

#include <cstdint>
#include <random>
#include <vector>

static const int SR = 48000;
static std::vector<float> L, R;
static std::mt19937 rng(7);
static float noise() { static std::uniform_real_distribution<float> u(-1.f, 1.f); return u(rng); }

static void put(double t, float l, float r) {
    long i = long(t * SR);
    if (i >= 0 && i < (long)L.size()) { L[i] += l; R[i] += r; }
}
static double env(double t, double a, double d) {  // attack / exponential decay
    if (t < 0) return 0;
    return t < a ? t / a : std::exp(-(t - a) / d);
}

// state-variable filter (Chamberlin) for noise sweeps
struct SVF {
    double lp = 0, bp = 0;
    double step(double x, double fc, double q) {
        double f = 2 * std::sin(M_PI * std::min(fc, SR / 6.0) / SR);
        double hp = x - lp - q * bp;
        bp += f * hp; lp += f * bp;
        return bp;
    }
};

static void whoosh(double t0, double dur, double f0, double f1, float gain, float pan) {
    SVF s;
    for (double t = 0; t < dur; t += 1.0 / SR) {
        double k = t / dur, e = std::sin(M_PI * k);
        double y = s.step(noise(), f0 * std::pow(f1 / f0, k), 0.6) * e * e * gain;
        put(t0 + t, float(y * (1 - pan)), float(y * (1 + pan)));
    }
}
static void boom(double t0, float gain) {
    for (double t = 0; t < 3.0; t += 1.0 / SR) {
        double f = 38 + 50 * std::exp(-t * 6);
        double y = std::sin(2 * M_PI * f * t + 3 * std::exp(-t * 20)) * env(t, 0.005, 0.9) * gain;
        put(t0 + t, float(y), float(y));
    }
}
static void beep(double t0, double f, double dur, float gain) {
    for (double t = 0; t < dur; t += 1.0 / SR) {
        double e = std::min(1.0, t / 0.003) * std::min(1.0, (dur - t) / 0.01);
        double y = (std::sin(2 * M_PI * f * t) * 0.8 + std::sin(2 * M_PI * f * 2 * t) * 0.2) * e * gain;
        put(t0 + t, float(y), float(y));
    }
}
static void bell(double t0, double f, float gain, float pan) {  // 2-operator FM bell
    for (double t = 0; t < 4.0; t += 1.0 / SR) {
        double m = std::sin(2 * M_PI * f * 1.4 * t) * 3.0 * std::exp(-t * 2.5);
        double y = std::sin(2 * M_PI * f * t + m) * env(t, 0.002, 1.3) * gain;
        put(t0 + t, float(y * (1 - pan)), float(y * (1 + pan)));
    }
}
static void thud(double t0, float gain) {  // paper ball landing: soft low knock + crinkle
    for (double t = 0; t < 0.4; t += 1.0 / SR) {
        double y = std::sin(2 * M_PI * (90 + 120 * std::exp(-t * 40)) * t) * env(t, 0.002, 0.05) * gain;
        y += noise() * env(t, 0.001, 0.03) * gain * 0.35;
        put(t0 + t, float(y), float(y));
    }
    for (int i = 0; i < 25; ++i) {  // crinkles
        double tc = t0 + 0.01 + std::abs(noise()) * 0.35;
        SVF s;
        for (double t = 0; t < 0.012; t += 1.0 / SR) {
            double y = s.step(noise(), 3500 + 2500 * noise(), 0.3) * env(t, 0.0005, 0.003) * gain * 0.25;
            put(tc + t, float(y), float(y * 0.8));
        }
    }
}
static void servo(double t0, double dur, float gain, double pitch) {  // geared hobby-servo whine
    double ph = 0;
    for (double t = 0; t < dur; t += 1.0 / SR) {
        double k = t / dur, e = std::min(1.0, t / 0.03) * std::min(1.0, (dur - t) / 0.05);
        double f = pitch * (1.0 + 0.25 * std::sin(M_PI * k));
        ph += f / SR;
        double saw = 2 * (ph - std::floor(ph)) - 1;
        double gear = std::sin(2 * M_PI * f * 7.0 * t) * 0.3 + noise() * 0.15;
        double y = (saw * 0.5 + gear) * e * gain;
        put(t0 + t, float(y * 0.9), float(y));
    }
}
static void crunch(double t0, double dur, float gain) {
    for (int i = 0; i < 160; ++i) {
        double tc = t0 + dur * std::abs(noise());
        SVF s;
        double fc = 800 + 2500 * std::abs(noise());
        for (double t = 0; t < 0.02; t += 1.0 / SR) {
            double y = s.step(noise(), fc, 0.25) * env(t, 0.0005, 0.005) * gain;
            put(tc + t, float(y * (0.8 + 0.2 * noise())), float(y));
        }
    }
}
static void pad(double t0, double t1, std::vector<double> freqs, float gain) {
    // detuned saw stack through a slowly breathing low-pass
    std::vector<double> ph(freqs.size() * 3, 0);
    double lp1 = 0, lp2 = 0, lr1 = 0, lr2 = 0;
    for (double t = t0; t < t1; t += 1.0 / SR) {
        double k = (t - t0) / (t1 - t0);
        double e = std::min(1.0, (t - t0) / 1.2) * std::min(1.0, (t1 - t) / 1.0);
        double l = 0, r = 0;
        for (size_t i = 0; i < freqs.size(); ++i)
            for (int d = 0; d < 3; ++d) {
                double f = freqs[i] * (1 + (d - 1) * 0.004);
                double& p = ph[i * 3 + d];
                p += f / SR;
                double s = 2 * (p - std::floor(p)) - 1;
                (d == 0 ? l : d == 2 ? r : l) += s; if (d == 1) r += s;
            }
        double fc = 500 + 900 * (0.5 + 0.5 * std::sin(2 * M_PI * 0.07 * t)) + 600 * k;
        double a = 1 - std::exp(-2 * M_PI * fc / SR);
        lp1 += a * (l - lp1); lp2 += a * (lp1 - lp2);
        lr1 += a * (r - lr1); lr2 += a * (lr1 - lr2);
        put(t, float(lp2 * e * gain), float(lr2 * e * gain));
    }
}

// Schroeder reverb: 4 parallel combs + 2 series allpasses per channel
struct Reverb {
    std::vector<std::vector<float>> comb; std::vector<int> ci; std::vector<float> cf;
    std::vector<std::vector<float>> ap; std::vector<int> ai;
    Reverb(int off) {
        for (int d : {1557, 1617, 1491, 1422}) { comb.emplace_back(d + off, 0.f); ci.push_back(0); cf.push_back(0); }
        for (int d : {225, 556}) { ap.emplace_back(d + off / 3, 0.f); ai.push_back(0); }
    }
    float step(float x) {
        float y = 0;
        for (size_t i = 0; i < comb.size(); ++i) {
            float o = comb[i][ci[i]];
            cf[i] = o * 0.7f + cf[i] * 0.3f;  // damping
            comb[i][ci[i]] = x + cf[i] * 0.86f;
            ci[i] = (ci[i] + 1) % comb[i].size();
            y += o;
        }
        for (size_t i = 0; i < ap.size(); ++i) {
            float b = ap[i][ai[i]];
            float o = -y + b;
            ap[i][ai[i]] = y + b * 0.5f;
            ai[i] = (ai[i] + 1) % ap[i].size();
            y = o;
        }
        return y * 0.25f;
    }
};

int main(int argc, char** argv) {
    if (argc < 3) { std::fprintf(stderr, "usage: fx_audio timeline.txt out.wav\n"); return 1; }
    Timeline T(argv[1]);
    const double fps = T["fps"];
    auto sec = [&](const char* k) { return (T[k] - 1) / fps; };
    const double total = T["frame_end"] / fps + 1.5;
    L.assign(size_t(total * SR), 0.f); R = L;

    // music bed: A minor 9 -> F major 7 -> C add9 -> A minor 9 (hero)
    pad(0.0, sec("shot_drop") + 0.5, {110, 164.8, 220, 261.6, 329.6, 493.9}, 0.022f);
    pad(sec("shot_drop") - 0.5, sec("shot_solar") + 0.5, {87.3, 130.8, 174.6, 220, 329.6}, 0.02f);
    pad(sec("shot_solar") - 0.5, sec("shot_hero") + 0.5, {130.8, 196, 261.6, 293.7, 392}, 0.02f);
    pad(sec("shot_hero") - 0.5, total - 0.2, {55, 110, 164.8, 220, 261.6, 329.6, 493.9}, 0.026f);

    boom(sec("shot_reveal") + 0.6, 0.5f);
    for (const char* cut : {"shot_card", "shot_drop", "shot_compact", "shot_solar", "shot_weather", "shot_hero"})
        whoosh(sec(cut) - 0.45, 0.8, 300, 4500, 0.35f, 0.3f * float(std::sin(T[cut])));
    // card tap: click + RFID double beep
    thud(sec("card_tap"), 0.12f);
    beep(sec("card_tap") + 0.08, 2400, 0.07, 0.12f);
    beep(sec("card_tap") + 0.2, 3200, 0.09, 0.12f);
    // X-ray: rising shimmer
    whoosh(sec("xray_start"), sec("xray_end") - sec("xray_start") + 0.6, 1200, 9000, 0.25f, -0.2f);
    for (int i = 0; i < 6; ++i) bell(sec("xray_start") + i * 0.18, 880 * std::pow(2, i / 5.0), 0.05f, (i % 2) ? 0.4f : -0.4f);
    // paper ball: fall whoosh, landing on the flap, landing in the bin
    whoosh(sec("drop_start"), 1.0, 2000, 400, 0.2f, 0.0f);
    thud((T["drop_start"] + 24 - 1) / fps, 0.5f);
    // moisture scan sweep
    for (double t = 0; t < sec("scan_end") - sec("scan_start"); t += 1.0 / SR) {
        double k = t / (sec("scan_end") - sec("scan_start"));
        double y = std::sin(2 * M_PI * (700 + 900 * k) * t) * (0.5 + 0.5 * std::sin(2 * M_PI * 22 * t)) * std::sin(M_PI * k) * 0.06;
        put(sec("scan_start") + t, float(y), float(y));
    }
    beep(sec("scan_end") + 0.05, 1800, 0.12, 0.1f);
    // flap servo, ball rolling off into the DRY bin
    servo(sec("flap_tilt_start"), sec("flap_tilt_end") - sec("flap_tilt_start") + 0.1, 0.08f, 210);
    thud((T["flap_tilt_end"] + 8 - 1) / fps, 0.35f);
    servo(sec("flap_return_start"), sec("flap_return_end") - sec("flap_return_start") + 0.1, 0.06f, 230);
    // points chime
    bell((T["flap_tilt_end"] + 21 - 1) / fps, 1318.5, 0.08f, 0.2f);
    bell((T["flap_tilt_end"] + 25 - 1) / fps, 1760, 0.07f, -0.2f);
    // compactor: ultrasonic pings, big servo, crunch
    for (int i = 0; i < 3; ++i) beep(sec("shot_compact") + 0.15 + i * 0.3, 4000, 0.03, 0.05f);
    servo(sec("compact_start"), sec("compact_hit") - sec("compact_start"), 0.12f, 120);
    crunch(sec("compact_hit") - 0.15, 0.5, 0.25f);
    boom(sec("compact_hit"), 0.25f);
    servo(sec("compact_hit") + 0.4, sec("compact_end") - sec("compact_hit") - 0.4, 0.1f, 140);
    // sunrise + weather chimes
    const double arp[] = {523.3, 659.3, 784, 987.8, 1174.7};
    for (int i = 0; i < 5; ++i) bell(sec("shot_solar") + 0.8 + i * 0.55, arp[i], 0.06f, (i - 2) * 0.2f);
    bell(sec("shot_weather") + 0.6, 880, 0.05f, -0.3f);
    bell(sec("shot_weather") + 1.4, 1046.5, 0.05f, 0.3f);
    // hero: title impact
    boom(sec("title_rise") + 1.6, 0.6f);
    for (int i = 0; i < 4; ++i) bell(sec("title_rise") + 1.6 + i * 0.12, 440 * (i + 1), 0.05f, (i % 2) ? 0.3f : -0.3f);

    // reverb send + master fade + soft clip
    Reverb rl(0), rr(23);
    std::vector<int16_t> pcm(L.size() * 2);
    for (size_t i = 0; i < L.size(); ++i) {
        double t = double(i) / SR;
        float wl = rl.step(L[i] * 0.5f), wr = rr.step(R[i] * 0.5f);
        double fade = std::min(1.0, t / 0.8) * std::min(1.0, std::max(0.0, (total - 0.3 - t) / 2.0));
        double l = std::tanh((L[i] + wl * 0.6) * 1.4) * fade * 0.9, r = std::tanh((R[i] + wr * 0.6) * 1.4) * fade * 0.9;
        pcm[2 * i] = int16_t(l * 32767); pcm[2 * i + 1] = int16_t(r * 32767);
    }
    FILE* f = std::fopen(argv[2], "wb");
    auto w32 = [&](uint32_t v) { std::fwrite(&v, 4, 1, f); };
    auto w16 = [&](uint16_t v) { std::fwrite(&v, 2, 1, f); };
    uint32_t bytes = uint32_t(pcm.size() * 2);
    std::fwrite("RIFF", 1, 4, f); w32(36 + bytes); std::fwrite("WAVEfmt ", 1, 8, f);
    w32(16); w16(1); w16(2); w32(SR); w32(SR * 4); w16(4); w16(16);
    std::fwrite("data", 1, 4, f); w32(bytes);
    std::fwrite(pcm.data(), 2, pcm.size(), f);
    std::fclose(f);
    std::printf("wrote %s (%.1f s)\n", argv[2], total);
    return 0;
}
