# Thanos Snap

Turn an image into dust and save it as an animated GIF, in the style of a Thanos snap. It runs locally in your browser.

## How to use

```bash
git clone https://github.com/Grang404/thanos-snap.git
xdg-open thanos-snap/index.html

# or open the folder and manually open with browser
```

Or download the ZIP (**Code > Download ZIP**), extract it, and open `index.html` in any browser.

1. Drop, paste (Ctrl+V) or click to choose an image. It works best with transparent PNGs, such as emoji.
2. Adjust the settings. The preview updates live.
3. Click **Snap it** to download the GIF.

## Settings

| Setting | What it does |
|---|---|
| Direction | Which side dissolves first |
| Size | Longest side of the image in pixels. Higher sizes allow more particles. |
| Particles | Number of particles, up to one per pixel |
| Drift distance | How far the dust travels |
| Drag | How long the dust floats before stopping |
| Jitter | How much the dust wanders |
| Darken | How far the dust fades toward brown |
| Playback FPS | Animation speed |
| Hold | How long the image stays intact before the snap (ms) |
| Seed | Changes the random pattern. The same seed always gives the same GIF. |

To fit a Discord emote (256 kB), keep Size at 128 or lower.
