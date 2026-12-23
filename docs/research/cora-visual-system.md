# Cora visual design system — research brief

## Research basis
- Chen, Chen & Hsieh (2020), Analysis of Facial Feature Design for 3D Animation Characters, Visual Communication Quarterly. Face aspect ratio, nose length and mouth-corner-to-face-edge distance materially affect perceived character design.
- Giuliana (2022), What is So Special About Contemporary CG Faces?, Topoi. Believability depends on coherent facial form, recognizable features, fine detail and expressive capacity; a face must look, mean and act like a face.
- Maier et al. (SIGGRAPH Asia 2022), Animatomy. Expression should be driven by anatomically coherent muscle regions rather than disconnected decorative strokes.
- Codrops / Phantom Studios (2025), Invisible Forces. High-end particle faces use a photograph plus depth map, GPU-friendly point geometry and shader-based motion rather than hand-drawn facial marks.
- TU Dortmund, Virtual Faces. Humans are highly sensitive to geometry, texture and animation artifacts in digital faces.

## Applied decisions
1. The source is the approved Iridiumplan portrait asset, cropped to head/neck and segmented to transparent background.
2. The face is sampled from the actual source pixels. Particles retain source color and luminance; they are not arbitrary dots arranged on a generic oval.
3. Depth is derived from facial regions: forehead, eye sockets, cheek planes, nose bridge/tip, philtrum, lips and jaw. The depth map is smooth and symmetric at key landmarks while retaining source asymmetry.
4. Eye line, nose base and mouth line are anchored to the source image coordinates. Mouth deformation is local and bilateral around the philtrum/midline; no unrelated face strokes.
5. Expression is driven by eye, brow, cheek and lip regions. Emotion color is a restrained tint over the source palette, not a full-screen neon color swap.
6. Visual hierarchy: one central face, quiet charcoal/ink environment, warm skin and restrained platinum/cyan/violet accents. Avoid generic dashboard cards, arbitrary rings, saturated multi-neon and ornamental HUD.
7. Performance: cache source image once, build point buffers once, avoid per-frame allocations, cap device pixel ratio and particle count on mobile, pause rendering when hidden.
8. Validation: 40 deterministic parameter candidates are rendered and scored for face coverage, feature spacing, silhouette continuity and performance; chosen design is then checked in browser screenshots and functional tests.

## Skills reviewed
- Anthropics frontend-design (Apache-2.0): distinctive art direction, intentional palette, typography and non-template visual hierarchy.
- Anthropics webapp-testing (Apache-2.0): browser screenshots, interaction checks and console-error validation.
- Vercel web-design-guidelines (public directory listing; reviewed as guidance, not vendored because its repository skill does not declare a redistribution license).