# Cora photogrammetry avatar source

## Selected model
- Model: Renderpeople Free 3D People — Sophia (rp_sophia_animated_003_idling)
- Source asset repository: https://github.com/s0ck3t/VideoIntoBlenderModel
- Source file: https://github.com/s0ck3t/VideoIntoBlenderModel/blob/c1f1fa8f01524d60197c4d65306349e266d339cb/assets/rigs/renderpeople_sophia.fbx
- Runtime URL: https://cdn.jsdelivr.net/gh/s0ck3t/VideoIntoBlenderModel@c1f1fa8f01524d60197c4d65306349e266d339cb/assets/rigs/renderpeople_sophia.fbx

## Verified source metadata
The source repository's asset register identifies Sophia as a photogrammetry-scanned female character with:
- 61-bone humanoid rig
- 52 ARKit facial blendshapes
- 8,320 vertices and 16,475 polygons
- Embedded texture plus companion 1024×1024 diffuse texture
- Renderpeople official free commercial-use licence (Renderpeople-Free)

The source register is at:
https://github.com/s0ck3t/VideoIntoBlenderModel/blob/main/assets/LICENCES.md

## Integration
cora-avatar-fbx.js loads this FBX through Three.js FBXLoader, frames the head bone for a portrait close-up, maps ARKit jaw/blink/emotion shapes, and retains the existing CoraFace API used by app.js. The original cora-face.js renderer remains loaded as a fallback if the external model cannot be fetched or parsed.

The verified FBX binary is now stored in this repository at `assets/cora-renderpeople-sophia.fbx`. The app loads this local asset first; a pinned raw-source URL remains as a network fallback. The model was fetched from the pinned source revision and validated before it was committed.
