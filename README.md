# CS 5160 Project 3 | BLINK: Light + Texture Study

<div style="display: flex; justify-content: center; align-items: center; gap: 16px; flex-wrap: wrap;">
    <img src="assets/neon_cow.png" alt="Spot the cow with the Neon rim effect." height="220">
    <img src="assets/barycentric_cow.png" alt="Spot the cow colored by barycentric regions with triangle outlines." height="220">
    <img src="assets/paper_kettle.png" alt="The Utah teapot blended with the paper texture." height="220">
    <img src="assets/prismatic_bands_kettle.png" alt="The Utah teapot with the Prismatic bands effect." height="220">
</div>

BLINK is an interactive WebGL light and texture show for two 3D models: Spot the cow and the Utah teapot. Explore Blinn-Phong lighting, materials, and texture blending, or transform the models with unusual fragment-shader effects. A timed show and a mouse-reactive mode combine these features into a changing visual experience.

The project is implemented with HTML, CSS, JavaScript, and WebGL 2. It does not use Three.js or another graphics framework.

## Table of Contents

- [Try It!](#try-it)
  - [Controls](#controls)
  - [Live Demo](#live-demo)
- [Design](#design)
  - [Design Concept](#design-concept)
  - [Design Sketch and Screenshots](#design-sketch-and-screenshots)
- [Implementation](#implementation)
  - [WebGL Setup and Shader Programs](#webgl-setup-and-shader-programs)
  - [Surface Meshes and Barycentric Coordinates](#surface-meshes-and-barycentric-coordinates)
  - [Lighting and Phong Shading](#lighting-and-phong-shading)
  - [GPU Textures and Materials](#gpu-textures-and-materials)
  - [Artistic Effects and Level 4 Shows](#artistic-effects-and-level-4-shows)
  - [Camera and Render Loop](#camera-and-render-loop)
- [Connections to Computer Graphics Concepts](#connections-to-computer-graphics-concepts)
- [Level-by-Level Coverage](#level-by-level-coverage)
- [Performance and Compatibility](#performance-and-compatibility)
- [AI Usage](#ai-usage)
- [Future Work](#future-work)
- [Credits](#credits)

## Try It!

The project is hosted publicly on GitHub Pages:

<p>
    <a href="https://danielbrill20.github.io/cs5160-blink/">Open the hosted BLINK application</a>
</p>

The source code is available here:

<p>
    <a href="https://github.com/DanielBrill20/cs5160-blink">View the project source on GitHub</a>
</p>

### Controls

- **Scene model:** Choose Spot the cow or the Utah teapot. Changing the model resets the camera to frame it.
- **Orbit camera:** Left-drag on the canvas to rotate around the model. Right-drag or Shift-drag to pan, and use the mouse wheel to zoom. Select **Reset view** or press **R** to return to the starting camera.
- **Lighting & Effects:** Expand the shelf section to enable or disable directional, ambient, point, and spot lights. Adjust light colors and intensities, and change the point-light and spotlight positions.
- **Artistic effect:** Select Classic Phong, Neon rim, Prismatic bands, Dark-fragment recolor, or Barycentric regions. Effect-specific controls appear when needed.
- **Material & Texture:** Adjust shininess and specular strength, choose Model or Paper for textures A and B, and blend between them.
- **Timed light + texture show:** Start a four-act animation through the Level 3 effects. Change the tempo while it runs; the show continues from its current act and progress.
- **Mouse-reactive light + texture:** Move horizontally across the visible canvas to select an effect and color. Move vertically to steer the lights and blend toward the paper texture.
- **Controls shelf:** Use the small tab on the shelf's right edge to collapse or reopen the controls. Only one Level 4 show runs at a time; turning it off restores the manual settings.
- **Reset settings:** Restore the visual controls without changing the model or camera.

## Live Demo

<a href="https://youtu.be/6vQCzUu-Flg">
    <img src="assets/demo_thumbnail.png" alt="Click to view the BLINK project video demo." width="800">
</a>

The demo video walks through all features of the project.

## Design

### Design Concept

BLINK takes its name and spirit from Cincinnati's large-scale light-art festival: familiar 3D forms become a canvas for changing color, light, and surface appearance. The two models offer contrasting surfaces and silhouettes. Spot is a playful character, while the Utah teapot makes its curved body, lid, handle, and spout easy to read under changing illumination.

The experience is designed for exploration. Visitors can first adjust ordinary lighting, material, and texture settings, then move into the more stylized effects. The timed show shifts between effects while lights and textures animate; the mouse-reactive mode gives the visitor direct control over effect selection, light movement, and texture blend.

The original design sketch is available in [initial_sketch.pdf](initial_sketch.pdf). It proposes a collapsible control panel, adjustable lights and material properties, texture changes, dark-region recoloring, and vertex/barycentric colors. The finished interface follows the sketch's collapsible-shelf idea and develops the proposed effects into interactive shader modes.

### Design Sketch and Screenshots

The screenshots at the top document selected results: a neon rim on Spot, triangle-level barycentric regions on Spot, a paper-textured teapot, and prismatic bands on the teapot. The original image files are [neon_cow.png](assets/neon_cow.png), [barycentric_cow.png](assets/barycentric_cow.png), [paper_kettle.png](assets/paper_kettle.png), and [prismatic_bands_kettle.png](assets/prismatic_bands_kettle.png).

## Implementation

### WebGL Setup and Shader Programs

The application creates a WebGL 2 context from the canvas and loads the vertex shader, fragment shader, and paper image. The JavaScript compiles and links five shader programs during startup. Each program uses the same vertex shader and a fragment-shader variant selected by an `ART_MODE` definition. When the user changes effects, the render loop selects the corresponding linked program with `gl.useProgram`.

The vertex shader transforms model positions through world, view, and projection space. It transforms surface normals with the normal matrix and passes world position, normal, texture coordinates, and barycentric coordinates to the fragment shader. The GPU interpolates these values across each triangle before the fragment shader calculates the final pixel color.

### Surface Meshes and Barycentric Coordinates

The cow and teapot are Wavefront OBJ surface meshes. The OBJ loader reads vertex positions, texture coordinates, normals, and faces. Polygon faces are fan-triangulated for WebGL, which renders the models as triangles. Where the model does not provide normals, the loader calculates smooth, area-weighted vertex normals. Both models are centered and scaled to fit the same camera setup.

For the Barycentric regions effect, the application expands each indexed triangle into three corners and assigns the corners the coordinates `(1,0,0)`, `(0,1,0)`, and `(0,0,1)`. Interpolation gives each fragment a position relative to the triangle's three vertices. The shader colors a fragment using the nearest corner's selected color when its largest barycentric component passes the threshold. An optional derivative-based edge calculation outlines triangle boundaries, making the mesh tessellation visible.

### Lighting and Phong Shading

The fragment shader performs per-fragment Blinn-Phong lighting. It normalizes the interpolated surface normal and computes diffuse and specular contributions for a directional light, a point light, and a spotlight. The specular term uses the halfway vector between the view and light directions, the shininess exponent, and a user-controlled specular strength. An ambient term adds a base contribution so surfaces are not illuminated only when directly facing a light.

The point light's contribution falls with distance. The spotlight uses inner and outer cone cutoffs with a smooth transition at the edge, as well as distance attenuation. The interface lets users independently toggle each light and control its color and intensity; point and spot positions can also be adjusted. During either Level 4 show, light positions, colors, and intensities are animated or driven by pointer position.

### GPU Textures and Materials

The OBJ texture coordinates are passed through the vertex shader and interpolated across the surface. The JavaScript uploads the selected model image and the paper image as WebGL textures, binds them to two texture units, and supplies their sampler uniforms to the fragment shader. The shader samples both images and uses a blend value to interpolate between their colors per fragment.

Texture A and Texture B can each be set to the model's texture or the paper texture. A blend of 0% displays A, while 100% displays B. When an OBJ has no texture coordinates, the shader uses a fallback color instead. Shininess controls the concentration of specular highlights, while specular strength controls their contribution.

### Artistic Effects and Level 4 Shows

The on-demand effects demonstrate distinct ways to use fragment-shader data:

- **Classic Phong** displays the texture and material under the selected lights.
- **Neon rim** emphasizes contours facing away from the view direction, using a user-selected color.
- **Prismatic bands** adds animated, position-based bands of shifting hue.
- **Dark-fragment recolor** replaces fragments below a luminance threshold with a selected color.
- **Barycentric regions** colors regions near each triangle corner and can show triangle outlines.

The timed Level 4 show cycles through the four stylized effects in eight-second acts. It animates the lights and colors, changes effect parameters, and smoothly blends between the model and paper textures. The tempo control preserves the current act and progress when adjusted.

In mouse-reactive mode, horizontal pointer position selects one of the four stylized effects and changes its color. Vertical position steers the lights and controls the texture blend; it also varies parameters such as the dark-fragment threshold and barycentric region threshold. The two Level 4 modes are mutually exclusive.

### Camera and Render Loop

The orbit camera supplies the view matrix. A perspective projection maps the 3D scene into the canvas, and depth testing ensures nearer triangles hide farther ones. The `requestAnimationFrame` loop resizes the canvas when needed, clears the color and depth buffers, updates matrices and uniforms, binds the active textures and model, and draws the mesh.

## Connections to Computer Graphics Concepts

- **Surface meshes:** OBJ files describe surfaces with vertices, texture coordinates, normals, and polygon faces; the loader converts faces to triangles for rasterization.
- **Vertex and fragment processing:** The vertex shader transforms geometry and supplies per-vertex data; interpolation provides values to the fragment shader for per-pixel shading.
- **Phong-family shading:** Ambient, diffuse, and specular terms combine to model the interaction between light, material, surface orientation, and view direction. This project uses the Blinn-Phong halfway-vector form for specular highlights.
- **Lighting types:** Directional light models a consistent direction, point light radiates from a position with distance attenuation, and spotlight adds a directional cone with a soft edge.
- **Normals and coordinate spaces:** Surface normals are transformed with the inverse-transpose normal matrix so lighting calculations remain correct in world space.
- **Texture mapping on the GPU:** Interpolated UV coordinates address images sampled by fragment-shader sampler uniforms. Sampling two textures and mixing their colors creates a continuous texture crossfade.
- **Materials:** Shininess changes the shape of the specular response, while specular strength changes its intensity.
- **Barycentric coordinates:** Per-triangle corner attributes interpolate across each triangle and let the shader identify regions associated with each vertex. Derivatives (`fwidth`) help draw anti-aliased triangle outlines.
- **Shader variants:** Precompiled fragment-shader programs provide separate effects that can be switched at runtime with `gl.useProgram`.
- **Animation and interaction:** Time and pointer coordinates become shader uniforms and control changing light, color, effect, and texture values.
- **Perspective and depth buffering:** The perspective projection communicates depth, and the depth test resolves visibility between overlapping surface triangles.

## Level-by-Level Coverage

### Level 0: Project Preliminaries

The browser application includes the project title, author name, controls, and help instructions. It is hosted on GitHub Pages, and the source code is linked above. The page can also be served locally; a local web server is recommended because browsers restrict asset loading from `file://` URLs.

### Level 1: Light, Texture, and Material

The fragment shader implements Blinn-Phong shading with ambient, directional, point, and spot lighting. The interface exposes light toggles, colors, intensities, and positions. Users can select either the model texture or paper texture and adjust shininess and specular strength.

### Level 2: Lighting, Material, and Texture Controls

The controls provide direct, on-demand adjustments to each light and material property. Texture A and B can be selected independently and blended continuously. The interface also provides reset controls for the view and visual settings.

### Level 3: Artistic Shader Effects

Four shader effects extend the classic lighting mode: Neon rim, Prismatic bands, Dark-fragment recolor, and Barycentric regions. User controls adjust effect colors, the darkness threshold, barycentric colors and threshold, region strength, and triangle outlines. Separate linked shader variants are created at startup and selected with `gl.useProgram`.

### Level 4: Light and Texture Shows

The timed show cycles through the four artistic modes while changing lighting, color, shader parameters, and texture blend. The mouse-reactive show maps horizontal and vertical pointer movement to effect selection, color, light movement, and texture blending. The shows are mutually exclusive and can be stopped to return to manual controls.

## Performance and Compatibility

The application requires a browser with WebGL 2 support. It uses plain JavaScript and GLSL shaders without a 3D graphics framework. The barycentric effect expands indexed triangles into per-corner vertices so each triangle can carry independent barycentric coordinates; this increases the uploaded vertex data for that effect.

For local development, serve the repository through a local web server rather than opening `index.html` directly. The hosted GitHub Pages application is available from the link above.

## AI Usage

AI tools were used as development assistants during this project. AI helped inspect the existing code, explain WebGL concepts, refine shader behavior, identify bugs, make focused code edits, and draft parts of this documentation.

AI did not replace the project design or final decision-making. I chose the visual direction, control panel layout, artistic effects, animated effects, paper texture, and which suggested changes to keep or undo. I tested the application, reviewed generated changes, and revised the implementation when a result did not fit the intended appearance.

## Future Work

Possible future improvements include:

- Add an optional soundtrack or beat-synchronized show.
- Add more user-selectable fragment effects and additional models or textures.
- Provide keyboard controls for changing effects and show acts.
- Add an option to save or share a lighting, material, and texture configuration.
- Explore instanced or more compact mesh data paths for the per-triangle barycentric effect.
- Expand the mouse-reactive mode with more interaction mappings while preserving clear, discoverable controls.

## Credits

- **Spot** (`spot.obj`, `spot_texture.png`): by Keenan Crane, released into the public domain.
  From [Keenan's 3D Model Repository](https://www.cs.cmu.edu/~kmcrane/Projects/ModelRepository/).
- **Utah teapot** (`teapot.obj`) and **brick texture** (`bricks.png`): from the University of Utah
  [CS 4600](https://graphics.cs.utah.edu/courses/cs4600/fall2026/?prj=4) Project 4 materials
  (Cem Yuksel). The teapot is Martin Newell's 1975 Utah teapot.
- **gl-matrix**: Brandon Jones and Colin MacKenzie IV, MIT license (see the header of `lib/gl-matrix-min.js`).
