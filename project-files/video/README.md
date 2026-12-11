# Explainer video

A 73.5 second 2D explainer of the Smart Eco Station, drawn with HTML Canvas.

| File | What it is |
|---|---|
| `smart-eco-station-explainer.mp4` | The video: 1920x1080, 30 fps, H.264, silent |
| `smart-eco-station-explainer.html` | The same animation playing live in a browser, with a slider |
| `scene.js` | The animation. `draw(ctx, t)` paints the frame at time `t` seconds |
| `render.js` | Renders `scene.js` to MP4 (Node, `@napi-rs/canvas`, ffmpeg) |

Scenes: title, the mixed-bin problem, the station's parts, card tap, sense and sort (wet peel, dry bottle),
metal tray with IR check, bin levels with compactor and weather box, points and certificate tiers,
Authority Portal, closing.

To change text, timing or colours, edit `scene.js` (scene list and lengths are in `SCENES` near the end),
check it in the HTML page, then run `node render.js`.

Sample names and card UIDs (Aarav, Meera) are placeholders. Weather values match the 3D model preview.
