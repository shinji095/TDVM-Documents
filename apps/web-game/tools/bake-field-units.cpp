// c++ -std=c++17 -O2 tools/bake-field-units.cpp -o /tmp/bake-field
// /tmp/bake-field pike > /tmp/pike.pam  (or cavalry)
// magick /tmp/pike.pam -quality 92
// public/assets/battle/roman/pike-bearings.webp Orthographic software bake, six
// gait phases and three strike poses per bearing.
#include <algorithm>
#include <cmath>
#include <cstdio>
#include <string>
#include <vector>
using std::max;
using std::min;
constexpr double pi = 3.141592653589793;
struct V {
  double x, y, z;
  V operator+(V b) const { return {x + b.x, y + b.y, z + b.z}; }
  V operator-(V b) const { return {x - b.x, y - b.y, z - b.z}; }
  V operator*(double k) const { return {x * k, y * k, z * k}; }
};
double dot(V a, V b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
V cross(V a, V b) {
  return {a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x};
}
V norm(V a) { return a * (1 / std::sqrt(max(1e-12, dot(a, a)))); }
using Color = unsigned;
constexpr Color iron = 0xb4b8b5, bronze = 0xbf934b, red = 0x9d3030,
                skin = 0xc99d7b, boot = 0x513829, wood = 0x966840,
                hide = 0x926344, mane = 0x44382e, linen = 0xd3b78a;
constexpr int W = 144, H = 124, SS = 2;
struct Vertex {
  V p;
  double light;
};
struct Bake {
  double angle, scale;
  std::vector<double> depth;
  std::vector<unsigned> pixels;
  Bake(double a, double s)
      : angle(a), scale(s), depth(W * H * SS * SS, -1e10),
        pixels(depth.size()) {}
  V orient(V v) {
    return {v.x * cos(angle) - v.y * sin(angle),
            v.x * sin(angle) + v.y * cos(angle), v.z};
  }
  Vertex vertex(V p, V n, bool metal) {
    p = orient(p);
    n = orient(n);
    const V light = {-.48, -.38, .79}, eye = {0, .855, .519};
    double shine =
        metal ? .55 * pow(max(0., dot(n, norm(light + eye))), 18) : 0;
    return {{(W * .5 + p.x * scale) * SS,
             (H - 17 + (p.y * .519 - p.z * .855) * scale) * SS, dot(p, eye)},
            .50 + .54 * max(0., dot(n, light)) + .09 * n.z + shine};
  }
  void triangle(Vertex a, Vertex b, Vertex c, Color color) {
    auto p = a.p, q = b.p, r = c.p;
    double det = (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
    if (std::abs(det) < 1e-7)
      return;
    for (int y = max(0, (int)floor(std::min({p.y, q.y, r.y})));
         y <= min(H * SS - 1, (int)ceil(std::max({p.y, q.y, r.y}))); ++y)
      for (int x = max(0, (int)floor(std::min({p.x, q.x, r.x})));
           x <= min(W * SS - 1, (int)ceil(std::max({p.x, q.x, r.x}))); ++x) {
        double dx = x + .5 - p.x, dy = y + .5 - p.y;
        double u = (dx * (r.y - p.y) - dy * (r.x - p.x)) / det,
               v = ((q.x - p.x) * dy - (q.y - p.y) * dx) / det, w = 1 - u - v;
        if (min(u, min(v, w)) < 0)
          continue;
        int idx = y * W * SS + x;
        double z = w * p.z + u * q.z + v * r.z;
        if (z <= depth[idx])
          continue;
        depth[idx] = z;
        double tone = w * a.light + u * b.light + v * c.light;
        auto channel = [&](int shift) {
          return min(255, (int)(((color >> shift) & 255) * tone));
        };
        pixels[idx] =
            0xff000000 | (channel(16) << 16) | (channel(8) << 8) | channel(0);
      }
  }
  // A tapered loft between two joints; rounded ends preserve the silhouette in
  // all views.
  void limb(V a, V b, double wide, double deep, Color color,
            bool round = true) {
    V dir = norm(b - a),
      side = norm(cross(dir, std::abs(dir.y) < .9 ? V{0, 1, 0} : V{1, 0, 0})),
      front = cross(dir, side);
    double length = std::sqrt(dot(b - a, b - a));
    Vertex ring[2][15];
    int bands = round ? 8 : 3;
    for (int j = 0; j <= bands; j++) {
      double t = double(j) / bands, theta = pi * t;
      double radius = round ? sin(theta) : (j == 0 || j == bands ? .05 : 1);
      double along = round ? (1 - cos(theta)) * .5
                           : (j == 0   ? 0
                              : j == 1 ? .035
                              : j == 2 ? .965
                                       : 1);
      for (int i = 0; i <= 14; i++) {
        double longitude = 2 * pi * i / 14;
        V radial =
            side * (cos(longitude) * wide) + front * (sin(longitude) * deep);
        V n = norm(side * (cos(longitude) * radius / wide) +
                   front * (sin(longitude) * radius / deep) -
                   dir * (2 * cos(theta) / length));
        ring[j % 2][i] = vertex(a + (b - a) * along + radial * radius, n,
                                color == iron || color == bronze);
        if (j && i) {
          auto &last = ring[(j - 1) % 2], &cur = ring[j % 2];
          triangle(last[i - 1], last[i], cur[i], color);
          triangle(last[i - 1], cur[i], cur[i - 1], color);
        }
      }
    }
  }
  void ball(V center, V radii, Color color) {
    limb(center - V{0, 0, radii.z}, center + V{0, 0, radii.z}, radii.x, radii.y,
         color);
  }
  void rider(bool mounted, int pose, Color cloth) {
    bool walk = pose >= 1 && pose <= 6;
    double phase = (pose - 1) * 2 * pi / 6,
           bob = walk ? .035 * (1 - cos(phase * 2)) : 0;
    double effort = pose == 7 ? -.16 : pose == 8 ? .47 : pose == 9 ? .14 : 0;
    double seat = mounted ? 1.09 : 0, body = bob + seat;
    if (mounted) {
      for (int side : {-1, 1})
        for (int fore : {-1, 1}) {
          double swing = walk ? side * fore * sin(phase) : 0,
                 lift = walk ? max(0., side * fore * cos(phase)) * .22 : 0;
          V hip = {fore * .55, side * .21, 1.23 + bob},
            knee = {fore * .57 - swing * .17 - (fore < 0 ? -.1 : 0), side * .24,
                    .62 + lift * .3};
          V ankle = {fore * .58 + swing * .4, side * .24, .18 + lift},
            hoof = ankle + V{.03, 0, -.11};
          limb(hip, knee, .115, .135, hide);
          limb(knee, ankle, .07, .065, hide);
          ball(hoof, {.092, .071, .072}, mane);
        }
      limb({-.92, 0, 1.25 + bob}, {.85, 0, 1.34 + bob}, .39, .31, hide);
      limb({.37, 0, 1.31 + bob}, {.95, 0, 1.98 + bob}, .24, .22, hide);
      limb({.85, 0, 1.9 + bob}, {1.31, 0, 1.68 + bob}, .125, .155, hide);
      limb({.69, 0, 1.65 + bob}, {.88, 0, 2.04 + bob}, .10, .12, mane);
      limb({-.78, 0, 1.48 + bob},
           {-1.05, 0, .76 + bob + (walk ? .06 * sin(phase) : 0)}, .10, .12,
           mane);
      for (int side : {-1, 1}) {
        limb({.90, side * .07, 1.92 + bob}, {.90, side * .115, 2.14 + bob}, .04,
             .05, hide);
        ball({1.04, side * .12, 1.87 + bob}, {.031, .020, .026}, 0x292321);
        limb({1.23, side * .11, 1.73 + bob}, {.34, side * .21, 1.68 + bob},
             .019, .019, boot, false);
        ball({-.04, side * .244, 1.34 + bob}, {.40, .085, .27}, cloth);
        limb({-.35, side * .30, 1.24 + bob}, {.21, side * .30, 1.19 + bob},
             .024, .022, bronze, false);
      }
    }
    for (int s : {-1, 1}) {
      double stride = walk ? s * sin(phase) : 0,
             lift = walk ? max(0., s * cos(phase)) * .19 : 0;
      V hip = {-.02, s * .125, .87 + body},
        knee = mounted ? V{.23, s * .31, 1.38 + bob}
                       : V{.06 + stride * .17, s * .13, .53 + lift * .4};
      V foot = mounted ? V{.08, s * .37, .99 + bob}
                       : V{.04 + stride * .31, s * .15, .11 + lift};
      limb(hip, knee, .104, .105, cloth);
      limb(knee, foot, .076, .077, iron);
      ball(foot, {.126, .079, .083}, boot);
    }
    double lean = effort * .28;
    ball({lean, 0, 1.15 + body}, {.193, .255, .32}, iron);
    for (int j = 0; j < 4; j++)
      ball({lean, 0, 1.03 + body + j * .068}, {.195, .249, .058},
           j == 0 ? boot : iron);
    ball({lean, 0, .91 + body}, {.189, .217, .12}, cloth);
    for (int side : {-1, 1}) {
      V shoulder = {lean, side * .235, 1.38 + body},
        elbow = {.035 + lean, side * .29, 1.13 + body};
      V hand = {.30 + (side < 0 ? effort : 0) + lean, side * .26, 1.20 + body};
      limb(shoulder, elbow, .095, .085, cloth);
      limb(elbow, hand, .063, .063, skin);
      ball(shoulder, {.12, .09, .095}, iron);
      ball(hand, {.057, .049, .052}, skin);
      if (side < 0) {
        double tilt = .50 + (pose >= 7 ? .67 + effort * .72 : 0),
               l = mounted ? 1.27 : 1.16;
        V shaft = {sin(tilt), 0, cos(tilt)};
        limb(hand - shaft * .78, hand + shaft * l, .022, .022, wood, false);
        limb(hand + shaft * (l - .06), hand + shaft * (l + .19), .048, .022,
             iron);
      } else {
        V shield = hand + V{.015, .075, .025};
        ball(shield, {.207, .053, .276}, bronze);
        ball(shield + V{0, .025, 0}, {.186, .052, .249}, cloth);
        ball(shield + V{0, .077, 0}, {.062, .035, .066}, bronze);
      }
    }
    V head = {lean + .025, 0, 1.61 + body};
    ball(head, {.125, .116, .164}, skin);
    ball(head + V{.105, 0, .003}, {.045, .04, .046}, skin);
    ball(head + V{-.012, 0, .081}, {.145, .136, .125}, iron);
    ball(head + V{.022, 0, .065}, {.164, .145, .027}, bronze);
    for (int s : {-1, 1})
      ball(head + V{-.006, s * .101, -.004}, {.077, .028, .090}, iron);
    ball(head + V{-.022, 0, .207}, {.15, .041, .095}, cloth);
  }
};
int main(int argc, char **argv) {
  if (argc < 2 || argc > 3)
    return 1;
  bool horse = std::string(argv[1]) == "cavalry";
  std::vector<unsigned char> atlas(W * 10 * H * 8 * 4);
  for (int d = 0; d < 8; d++)
    for (int f = 0; f < 10; f++) {
      Bake bake(d * pi / 4, horse ? 29 : 30);
      bake.rider(horse, f, argc == 3 && std::string(argv[2]) == "ally" ? 0x397f91 : red);
      for (int y = 0; y < H; y++)
        for (int x = 0; x < W; x++) {
          int rgb[3] = {}, n = 0;
          for (int j = 0; j < SS; j++)
            for (int i = 0; i < SS; i++) {
              auto p = bake.pixels[(y * SS + j) * W * SS + x * SS + i];
              if (!p)
                continue;
              for (int c = 0; c < 3; c++)
                rgb[c] += (p >> (16 - 8 * c)) & 255;
              n++;
            }
          auto off = ((d * H + y) * W * 10 + f * W + x) * 4;
          for (int c = 0; c < 3; c++)
            atlas[off + c] = n ? rgb[c] / n : 0;
          atlas[off + 3] = n * 255 / (SS * SS);
        }
    }
  std::printf("P7\nWIDTH %d\nHEIGHT %d\nDEPTH 4\nMAXVAL 255\nTUPLTYPE "
              "RGB_ALPHA\nENDHDR\n",
              W * 10, H * 8);
  std::fwrite(atlas.data(), 1, atlas.size(), stdout);
}
