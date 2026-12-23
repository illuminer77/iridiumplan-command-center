# Cora visual design system — research brief

## Research basis
- Chen, Chen & Hsieh (2020), Analysis of Facial Feature Design for 3D Animation Characters, Visual Communication Quarterly. The study of 332 animated 3D characters identifies face aspect ratio, nose length and mouth-corner-to-face-edge distance as key design variables (https://doi.org/10.1080/15551393.2020.1732218).
- Giuliana (2022), What is So Special About Contemporary CG Faces?, Topoi. Believability depends on coherent facial form, recognizable features, fine detail and expressive capacity; a face must look, mean and act like a face.
- Choi et al. (SIGGRAPH Asia 2022), Animatomy. Expression should be driven by anatomically coherent muscle regions, jaw/eye controls and plausible deformations rather than disconnected decorative strokes (https://www.dgp.toronto.edu/projects/animatomy/).
- Codrops / Phantom Studios (2025), Invisible Forces. High-end particle faces use a photographic source, depth-driven point geometry and shader-based motion rather than hand-drawn facial marks (https://tympanus.net/codrops/2025/10/22/invisible-forces-creating-a-3d-particle-face-with-webgl/).
- TU Dortmund, Virtual Faces. Humans are highly sensitive to geometry, texture and animation artifacts in digital faces.

## Applied decisions
1. The source is the approved Iridiumplan portrait asset, cropped to head/neck and segmented to transparent background.
2. The face is sampled from the actual source pixels. Particles retain source color and luminance; they are not arbitrary dots arranged on a generic oval.
3. Depth is derived from facial regions: forehead, eye sockets, cheek planes, nose bridge/tip, philtrum, lips and jaw. The depth map is smooth and symmetric at key landmarks while retaining source asymmetry.
4. Eye line, nose base and mouth line are anchored to the source image coordinates. Sparse point clusters reinforce almond eyelids, irises, pupils, brows, nose ridge, nostrils and upper/lower lips. Mouth deformation is local and bilateral around the philtrum/midline; no vector strokes.
5. Expression is driven by eye, brow, cheek, jaw and lip regions. Emotion color is a restrained tint over the source palette, not a full-screen neon color swap. WebGL point shaders drive blinking, gaze, jaw drop and audio-amplitude mouth articulation.
6. Visual hierarchy: one central face, quiet charcoal/ink environment, warm skin and restrained platinum/cyan/violet accents. Avoid generic dashboard cards, arbitrary rings, saturated multi-neon and ornamental HUD.
7. Performance: cache source image once, build point buffers once, avoid per-frame allocations, cap device pixel ratio and particle count on mobile, pause rendering when hidden.
8. Validation: 40 deterministic parameter candidates are rendered and captured as browser screenshots; the visual contact sheet is inspected, then the selected preset is checked in browser screenshots and functional tests.

## Skills reviewed
- Anthropics frontend-design (Apache-2.0): distinctive art direction, intentional palette, typography and non-template visual hierarchy.
- Anthropics webapp-testing (Apache-2.0): browser screenshots, interaction checks and console-error validation.
- Vercel web-design-guidelines (reviewed as guidance, not vendored because its repository skill does not declare a redistribution license).\n- Taste Skill 2.6 (MIT) was reviewed for art direction: one dominant subject, no generic neon/HUD decoration, original visual material, restrained palette and mobile composition. The complete 39 MB tool bundle was not added to the app; the relevant design principles were applied.