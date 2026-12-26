# Cora realistic avatar candidate

Selected source: Avatar Studio by Rohit Biradar
Repository: https://github.com/memoriesrohit/avatar-studio
Model file: https://raw.githubusercontent.com/memoriesrohit/avatar-studio/main/models/aisha_formal.glb
Model preview/export app: https://memoriesrohit.github.io/avatar-studio/

## Why this candidate
- Realistic female Rocketbox avatar with detailed face, skin, hair and clothing textures.
- Fully rigged humanoid skeleton.
- 52 Apple ARKit facial blendshapes.
- Includes 13 motion-captured animation clips.
- GLB is suitable for Three.js, Blender, Unreal and Godot.
- Code is MIT; character and motion-capture assets are from Microsoft's Rocketbox Avatar Library under MIT (see the source repository's THIRD_PARTY_NOTICES.md).

## Integration note
This is the selected animation-capable candidate, not a claim that it has already replaced Cora's current face. Cora's current renderer expects a custom two-mesh face asset and must be adapted to the Rocketbox head rig before switching the live model. The GLB is approximately 12.9 MB.