const __vite__mapDeps=(i,m=__vite__mapDeps,d=(m.f||(m.f=["./browserAll-BMEBiC9T.js","./colorToUniform-BmnfHcu-.js","./FederatedEventTarget-_f9v4OP9.js","./CanvasTextSystem-Asr-H5Rn.js","./CanvasPool-Bslw_h-q.js","./init-C2ofBe9K.js","./webworkerAll-DDAAPUMe.js","./WebGPURenderer-Q5MawJQn.js","./WebGPURenderer-CLFcslid.js","./SharedSystems-DlK8cV3X.js","./WebGLRenderer-CSOeZbAh.js","./WebGLRenderer-4078nId6.js"])))=>i.map(i=>d[i]);
import { B as Sprite, E as Filter, H as Container, M as GpuProgram, P as GlProgram, St as extensions, W as TexturePool, k as RendererType, mt as v8_0_0, ot as Texture, pt as deprecation, xt as ExtensionType, z as DOMAdapter } from "./colorToUniform-BmnfHcu-.js";
import { a as directionalReach, c as resolveOrigin, d as visibilityPolygon, f as isFree, i as blockers, l as roomVisibility, n as bakeWall, o as isBlocked, p as prepareFreeSight, r as wallStrip, s as parallelBeamQuads, t as __vitePreload, u as unobstructedDistance } from "./index-qsSQMNW1.js";
import { f as Graphics } from "./CanvasTextSystem-Asr-H5Rn.js";
import { g as AbstractRenderer, h as ApplicationInitHook, r as RenderTexture } from "./SharedSystems-DlK8cV3X.js";
//#region node_modules/pixi.js/lib/environment-browser/browserExt.mjs
var browserExt = {
	extension: {
		type: ExtensionType.Environment,
		name: "browser",
		priority: -1
	},
	test: () => true,
	load: async () => {
		await __vitePreload(() => import("./browserAll-BMEBiC9T.js"), __vite__mapDeps([0,1,2,3,4,5]), import.meta.url);
	}
};
//#endregion
//#region node_modules/pixi.js/lib/environment-webworker/webworkerExt.mjs
var webworkerExt = {
	extension: {
		type: ExtensionType.Environment,
		name: "webworker",
		priority: 0
	},
	test: () => typeof self !== "undefined" && self.WorkerGlobalScope !== void 0,
	load: async () => {
		await __vitePreload(() => import("./webworkerAll-DDAAPUMe.js"), __vite__mapDeps([6,1,3,4,5]), import.meta.url);
	}
};
//#endregion
//#region node_modules/pixi.js/lib/utils/browser/isWebGLSupported.mjs
var _isWebGLSupported;
function isWebGLSupported(failIfMajorPerformanceCaveat) {
	if (_isWebGLSupported !== void 0) return _isWebGLSupported;
	_isWebGLSupported = (() => {
		const contextOptions = {
			stencil: true,
			failIfMajorPerformanceCaveat: failIfMajorPerformanceCaveat ?? AbstractRenderer.defaultOptions.failIfMajorPerformanceCaveat
		};
		try {
			if (!DOMAdapter.get().getWebGLRenderingContext()) return false;
			let gl = DOMAdapter.get().createCanvas().getContext("webgl", contextOptions);
			const success = !!gl?.getContextAttributes()?.stencil;
			if (gl) {
				const loseContext = gl.getExtension("WEBGL_lose_context");
				if (loseContext) loseContext.loseContext();
			}
			gl = null;
			return success;
		} catch (_e) {
			return false;
		}
	})();
	return _isWebGLSupported;
}
//#endregion
//#region node_modules/pixi.js/lib/utils/browser/isWebGPUSupported.mjs
var _isWebGPUSupported;
async function isWebGPUSupported(options = {}) {
	if (_isWebGPUSupported !== void 0) return _isWebGPUSupported;
	_isWebGPUSupported = await (async () => {
		const gpu = DOMAdapter.get().getNavigator().gpu;
		if (!gpu) return false;
		try {
			await (await gpu.requestAdapter(options)).requestDevice();
			return true;
		} catch (_e) {
			return false;
		}
	})();
	return _isWebGPUSupported;
}
//#endregion
//#region node_modules/pixi.js/lib/rendering/renderers/autoDetectRenderer.mjs
var renderPriority = [
	"webgl",
	"webgpu",
	"canvas"
];
async function autoDetectRenderer(options) {
	let preferredOrder = [];
	if (options.preference) {
		preferredOrder.push(options.preference);
		renderPriority.forEach((item) => {
			if (item !== options.preference) preferredOrder.push(item);
		});
	} else preferredOrder = renderPriority.slice();
	let RendererClass;
	let finalOptions = {};
	for (let i = 0; i < preferredOrder.length; i++) {
		const rendererType = preferredOrder[i];
		if (rendererType === "webgpu" && await isWebGPUSupported()) {
			const { WebGPURenderer } = await __vitePreload(async () => {
				const { WebGPURenderer } = await import("./WebGPURenderer-Q5MawJQn.js");
				return { WebGPURenderer };
			}, __vite__mapDeps([7,1,8,9,4]), import.meta.url);
			RendererClass = WebGPURenderer;
			finalOptions = {
				...options,
				...options.webgpu
			};
			break;
		} else if (rendererType === "webgl" && isWebGLSupported(options.failIfMajorPerformanceCaveat ?? AbstractRenderer.defaultOptions.failIfMajorPerformanceCaveat)) {
			const { WebGLRenderer } = await __vitePreload(async () => {
				const { WebGLRenderer } = await import("./WebGLRenderer-CSOeZbAh.js");
				return { WebGLRenderer };
			}, __vite__mapDeps([10,1,11,9]), import.meta.url);
			RendererClass = WebGLRenderer;
			finalOptions = {
				...options,
				...options.webgl
			};
			break;
		} else if (rendererType === "canvas") {
			finalOptions = { ...options };
			throw new Error("CanvasRenderer is not yet implemented");
		}
	}
	delete finalOptions.webgpu;
	delete finalOptions.webgl;
	if (!RendererClass) throw new Error("No available renderer for the current environment");
	const renderer = new RendererClass();
	await renderer.init(finalOptions);
	return renderer;
}
//#endregion
//#region node_modules/pixi.js/lib/app/Application.mjs
var _Application = class _Application {
	constructor(...args) {
		/**
		* The root display container for your application.
		* All visual elements should be added to this container or its children.
		* @example
		* ```js
		* // Create a sprite and add it to the stage
		* const sprite = Sprite.from('image.png');
		* app.stage.addChild(sprite);
		*
		* // Create a container for grouping objects
		* const container = new Container();
		* app.stage.addChild(container);
		* ```
		*/
		this.stage = new Container();
		if (args[0] !== void 0) deprecation(v8_0_0, "Application constructor options are deprecated, please use Application.init() instead.");
	}
	/**
	* Initializes the PixiJS application with the specified options.
	*
	* This method must be called after creating a new Application instance.
	* @param options - Configuration options for the application and renderer
	* @returns A promise that resolves when initialization is complete
	* @example
	* ```js
	* const app = new Application();
	*
	* // Initialize with custom options
	* await app.init({
	*     width: 800,
	*     height: 600,
	*     backgroundColor: 0x1099bb,
	*     preference: 'webgl', // or 'webgpu'
	* });
	* ```
	*/
	async init(options) {
		options = { ...options };
		this.stage || (this.stage = new Container());
		this.renderer = await autoDetectRenderer(options);
		_Application._plugins.forEach((plugin) => {
			plugin.init.call(this, options);
		});
	}
	/**
	* Renders the current stage to the screen.
	*
	* When using the default setup with {@link TickerPlugin} (enabled by default), you typically don't need to call
	* this method directly as rendering is handled automatically.
	*
	* Only use this method if you've disabled the {@link TickerPlugin} or need custom
	* render timing control.
	* @example
	* ```js
	* // Example 1: Default setup (TickerPlugin handles rendering)
	* const app = new Application();
	* await app.init();
	* // No need to call render() - TickerPlugin handles it
	*
	* // Example 2: Custom rendering loop (if TickerPlugin is disabled)
	* const app = new Application();
	* await app.init({ autoStart: false }); // Disable automatic rendering
	*
	* function animate() {
	*     app.render();
	*     requestAnimationFrame(animate);
	* }
	* animate();
	* ```
	*/
	render() {
		this.renderer.render({ container: this.stage });
	}
	/**
	* Reference to the renderer's canvas element. This is the HTML element
	* that displays your application's graphics.
	* @readonly
	* @type {HTMLCanvasElement}
	* @example
	* ```js
	* // Create a new application
	* const app = new Application();
	* // Initialize the application
	* await app.init({...});
	* // Add canvas to the page
	* document.body.appendChild(app.canvas);
	*
	* // Access the canvas directly
	* console.log(app.canvas); // HTMLCanvasElement
	* ```
	*/
	get canvas() {
		return this.renderer.canvas;
	}
	/**
	* Reference to the renderer's canvas element.
	* @type {HTMLCanvasElement}
	* @deprecated since 8.0.0
	* @see {@link Application#canvas}
	*/
	get view() {
		deprecation(v8_0_0, "Application.view is deprecated, please use Application.canvas instead.");
		return this.renderer.canvas;
	}
	/**
	* Reference to the renderer's screen rectangle. This represents the visible area of your application.
	*
	* It's commonly used for:
	* - Setting filter areas for full-screen effects
	* - Defining hit areas for screen-wide interaction
	* - Determining the visible bounds of your application
	* @readonly
	* @example
	* ```js
	* // Use as filter area for a full-screen effect
	* const blurFilter = new BlurFilter();
	* sprite.filterArea = app.screen;
	*
	* // Use as hit area for screen-wide interaction
	* const screenSprite = new Sprite();
	* screenSprite.hitArea = app.screen;
	*
	* // Get screen dimensions
	* console.log(app.screen.width, app.screen.height);
	* ```
	* @see {@link Rectangle} For all available properties and methods
	*/
	get screen() {
		return this.renderer.screen;
	}
	/**
	* Destroys the application and all of its resources.
	*
	* This method should be called when you want to completely
	* clean up the application and free all associated memory.
	* @param rendererDestroyOptions - Options for destroying the renderer:
	*  - `false` or `undefined`: Preserves the canvas element (default)
	*  - `true`: Removes the canvas element
	*  - `{ removeView: boolean }`: Object with removeView property to control canvas removal
	* @param options - Options for destroying the application:
	*  - `false` or `undefined`: Basic cleanup (default)
	*  - `true`: Complete cleanup including children
	*  - Detailed options object:
	*    - `children`: Remove children
	*    - `texture`: Destroy textures
	*    - `textureSource`: Destroy texture sources
	*    - `context`: Destroy WebGL context
	* @example
	* ```js
	* // Basic cleanup
	* app.destroy();
	*
	* // Remove canvas and do complete cleanup
	* app.destroy(true, true);
	*
	* // Remove canvas with explicit options
	* app.destroy({ removeView: true }, true);
	*
	* // Detailed cleanup with specific options
	* app.destroy(
	*     { removeView: true },
	*     {
	*         children: true,
	*         texture: true,
	*         textureSource: true,
	*         context: true
	*     }
	* );
	* ```
	* > [!WARNING] After calling destroy, the application instance should no longer be used.
	* > All properties will be null and further operations will throw errors.
	*/
	destroy(rendererDestroyOptions = false, options = false) {
		const plugins = _Application._plugins.slice(0);
		plugins.reverse();
		plugins.forEach((plugin) => {
			plugin.destroy.call(this);
		});
		this.stage.destroy(options);
		this.stage = null;
		this.renderer.destroy(rendererDestroyOptions);
		this.renderer = null;
	}
};
/**
* Collection of installed plugins.
* @internal
*/
_Application._plugins = [];
var Application = _Application;
extensions.handleByList(ExtensionType.Application, Application._plugins);
extensions.add(ApplicationInitHook);
//#endregion
//#region node_modules/pixi.js/lib/filters/defaults/blur/const.mjs
var GAUSSIAN_VALUES = {
	5: [
		.153388,
		.221461,
		.250301
	],
	7: [
		.071303,
		.131514,
		.189879,
		.214607
	],
	9: [
		.028532,
		.067234,
		.124009,
		.179044,
		.20236
	],
	11: [
		.0093,
		.028002,
		.065984,
		.121703,
		.175713,
		.198596
	],
	13: [
		.002406,
		.009255,
		.027867,
		.065666,
		.121117,
		.174868,
		.197641
	],
	15: [
		489e-6,
		.002403,
		.009246,
		.02784,
		.065602,
		.120999,
		.174697,
		.197448
	]
};
//#endregion
//#region node_modules/pixi.js/lib/filters/defaults/blur/gl/generateBlurFragSource.mjs
var fragTemplate = [
	"in vec2 vBlurTexCoords[%size%];",
	"uniform sampler2D uTexture;",
	"out vec4 finalColor;",
	"void main(void)",
	"{",
	"    finalColor = vec4(0.0);",
	"    %blur%",
	"}"
].join("\n");
function generateBlurFragSource(kernelSize) {
	const kernel = GAUSSIAN_VALUES[kernelSize];
	const halfLength = kernel.length;
	let fragSource = fragTemplate;
	let blurLoop = "";
	const template = "finalColor += texture(uTexture, vBlurTexCoords[%index%]) * %value%;";
	let value;
	for (let i = 0; i < kernelSize; i++) {
		let blur = template.replace("%index%", i.toString());
		value = i;
		if (i >= halfLength) value = kernelSize - i - 1;
		blur = blur.replace("%value%", kernel[value].toString());
		blurLoop += blur;
		blurLoop += "\n";
	}
	fragSource = fragSource.replace("%blur%", blurLoop);
	fragSource = fragSource.replace("%size%", kernelSize.toString());
	return fragSource;
}
//#endregion
//#region node_modules/pixi.js/lib/filters/defaults/blur/gl/generateBlurVertSource.mjs
var vertTemplate = `
    in vec2 aPosition;

    uniform float uStrength;

    out vec2 vBlurTexCoords[%size%];

    uniform vec4 uInputSize;
    uniform vec4 uOutputFrame;
    uniform vec4 uOutputTexture;

    vec4 filterVertexPosition( void )
{
    vec2 position = aPosition * uOutputFrame.zw + uOutputFrame.xy;

    position.x = position.x * (2.0 / uOutputTexture.x) - 1.0;
    position.y = position.y * (2.0*uOutputTexture.z / uOutputTexture.y) - uOutputTexture.z;

    return vec4(position, 0.0, 1.0);
}

    vec2 filterTextureCoord( void )
    {
        return aPosition * (uOutputFrame.zw * uInputSize.zw);
    }

    void main(void)
    {
        gl_Position = filterVertexPosition();

        float pixelStrength = uInputSize.%dimension% * uStrength;

        vec2 textureCoord = filterTextureCoord();
        %blur%
    }`;
function generateBlurVertSource(kernelSize, x) {
	const halfLength = Math.ceil(kernelSize / 2);
	let vertSource = vertTemplate;
	let blurLoop = "";
	let template;
	if (x) template = "vBlurTexCoords[%index%] =  textureCoord + vec2(%sampleIndex% * pixelStrength, 0.0);";
	else template = "vBlurTexCoords[%index%] =  textureCoord + vec2(0.0, %sampleIndex% * pixelStrength);";
	for (let i = 0; i < kernelSize; i++) {
		let blur = template.replace("%index%", i.toString());
		blur = blur.replace("%sampleIndex%", `${i - (halfLength - 1)}.0`);
		blurLoop += blur;
		blurLoop += "\n";
	}
	vertSource = vertSource.replace("%blur%", blurLoop);
	vertSource = vertSource.replace("%size%", kernelSize.toString());
	vertSource = vertSource.replace("%dimension%", x ? "z" : "w");
	return vertSource;
}
//#endregion
//#region node_modules/pixi.js/lib/filters/defaults/blur/gl/generateBlurGlProgram.mjs
function generateBlurGlProgram(horizontal, kernelSize) {
	const vertex = generateBlurVertSource(kernelSize, horizontal);
	const fragment = generateBlurFragSource(kernelSize);
	return GlProgram.from({
		vertex,
		fragment,
		name: `blur-${horizontal ? "horizontal" : "vertical"}-pass-filter`
	});
}
//#endregion
//#region node_modules/pixi.js/lib/filters/defaults/blur/gpu/blur-template.wgsl.mjs
var source = "\n\nstruct GlobalFilterUniforms {\n  uInputSize:vec4<f32>,\n  uInputPixel:vec4<f32>,\n  uInputClamp:vec4<f32>,\n  uOutputFrame:vec4<f32>,\n  uGlobalFrame:vec4<f32>,\n  uOutputTexture:vec4<f32>,\n};\n\nstruct BlurUniforms {\n  uStrength:f32,\n};\n\n@group(0) @binding(0) var<uniform> gfu: GlobalFilterUniforms;\n@group(0) @binding(1) var uTexture: texture_2d<f32>;\n@group(0) @binding(2) var uSampler : sampler;\n\n@group(1) @binding(0) var<uniform> blurUniforms : BlurUniforms;\n\n\nstruct VSOutput {\n    @builtin(position) position: vec4<f32>,\n    %blur-struct%\n  };\n\nfn filterVertexPosition(aPosition:vec2<f32>) -> vec4<f32>\n{\n    var position = aPosition * gfu.uOutputFrame.zw + gfu.uOutputFrame.xy;\n\n    position.x = position.x * (2.0 / gfu.uOutputTexture.x) - 1.0;\n    position.y = position.y * (2.0*gfu.uOutputTexture.z / gfu.uOutputTexture.y) - gfu.uOutputTexture.z;\n\n    return vec4(position, 0.0, 1.0);\n}\n\nfn filterTextureCoord( aPosition:vec2<f32> ) -> vec2<f32>\n{\n    return aPosition * (gfu.uOutputFrame.zw * gfu.uInputSize.zw);\n}\n\nfn globalTextureCoord( aPosition:vec2<f32> ) -> vec2<f32>\n{\n  return  (aPosition.xy / gfu.uGlobalFrame.zw) + (gfu.uGlobalFrame.xy / gfu.uGlobalFrame.zw);  \n}\n\nfn getSize() -> vec2<f32>\n{\n  return gfu.uGlobalFrame.zw;\n}\n\n\n@vertex\nfn mainVertex(\n  @location(0) aPosition : vec2<f32>, \n) -> VSOutput {\n\n  let filteredCord = filterTextureCoord(aPosition);\n\n  let pixelStrength = gfu.uInputSize.%dimension% * blurUniforms.uStrength;\n\n  return VSOutput(\n   filterVertexPosition(aPosition),\n    %blur-vertex-out%\n  );\n}\n\n@fragment\nfn mainFragment(\n  @builtin(position) position: vec4<f32>,\n  %blur-fragment-in%\n) -> @location(0) vec4<f32> {\n\n    var   finalColor = vec4(0.0);\n\n    %blur-sampling%\n\n    return finalColor;\n}";
//#endregion
//#region node_modules/pixi.js/lib/filters/defaults/blur/gpu/generateBlurProgram.mjs
function generateBlurProgram(horizontal, kernelSize) {
	const kernel = GAUSSIAN_VALUES[kernelSize];
	const halfLength = kernel.length;
	const blurStructSource = [];
	const blurOutSource = [];
	const blurSamplingSource = [];
	for (let i = 0; i < kernelSize; i++) {
		blurStructSource[i] = `@location(${i}) offset${i}: vec2<f32>,`;
		if (horizontal) blurOutSource[i] = `filteredCord + vec2(${i - halfLength + 1} * pixelStrength, 0.0),`;
		else blurOutSource[i] = `filteredCord + vec2(0.0, ${i - halfLength + 1} * pixelStrength),`;
		const kernelValue = kernel[i < halfLength ? i : kernelSize - i - 1].toString();
		blurSamplingSource[i] = `finalColor += textureSample(uTexture, uSampler, offset${i}) * ${kernelValue};`;
	}
	const blurStruct = blurStructSource.join("\n");
	const blurOut = blurOutSource.join("\n");
	const blurSampling = blurSamplingSource.join("\n");
	const finalSource = source.replace("%blur-struct%", blurStruct).replace("%blur-vertex-out%", blurOut).replace("%blur-fragment-in%", blurStruct).replace("%blur-sampling%", blurSampling).replace("%dimension%", horizontal ? "z" : "w");
	return GpuProgram.from({
		vertex: {
			source: finalSource,
			entryPoint: "mainVertex"
		},
		fragment: {
			source: finalSource,
			entryPoint: "mainFragment"
		}
	});
}
//#endregion
//#region node_modules/pixi.js/lib/filters/defaults/blur/BlurFilterPass.mjs
var _BlurFilterPass = class _BlurFilterPass extends Filter {
	/**
	* @param options
	* @param options.horizontal - Do pass along the x-axis (`true`) or y-axis (`false`).
	* @param options.strength - The strength of the blur filter.
	* @param options.quality - The quality of the blur filter.
	* @param options.kernelSize - The kernelSize of the blur filter.Options: 5, 7, 9, 11, 13, 15.
	*/
	constructor(options) {
		options = {
			..._BlurFilterPass.defaultOptions,
			...options
		};
		const glProgram = generateBlurGlProgram(options.horizontal, options.kernelSize);
		const gpuProgram = generateBlurProgram(options.horizontal, options.kernelSize);
		super({
			glProgram,
			gpuProgram,
			resources: { blurUniforms: { uStrength: {
				value: 0,
				type: "f32"
			} } },
			...options
		});
		this.horizontal = options.horizontal;
		this._quality = 0;
		this.quality = options.quality;
		this.blur = options.strength;
		this._uniforms = this.resources.blurUniforms.uniforms;
	}
	/**
	* Applies the filter.
	* @param filterManager - The manager.
	* @param input - The input target.
	* @param output - The output target.
	* @param clearMode - How to clear
	*/
	apply(filterManager, input, output, clearMode) {
		this._uniforms.uStrength = this.strength / this.passes;
		if (this.passes === 1) filterManager.applyFilter(this, input, output, clearMode);
		else {
			const tempTexture = TexturePool.getSameSizeTexture(input);
			let flip = input;
			let flop = tempTexture;
			this._state.blend = false;
			const shouldClear = filterManager.renderer.type === RendererType.WEBGPU;
			for (let i = 0; i < this.passes - 1; i++) {
				filterManager.applyFilter(this, flip, flop, i === 0 ? true : shouldClear);
				const temp = flop;
				flop = flip;
				flip = temp;
			}
			this._state.blend = true;
			filterManager.applyFilter(this, flip, output, clearMode);
			TexturePool.returnTexture(tempTexture);
		}
	}
	/**
	* Sets the strength of both the blur.
	* @default 16
	*/
	get blur() {
		return this.strength;
	}
	set blur(value) {
		this.padding = 1 + Math.abs(value) * 2;
		this.strength = value;
	}
	/**
	* Sets the quality of the blur by modifying the number of passes. More passes means higher
	* quality blurring but the lower the performance.
	* @default 4
	*/
	get quality() {
		return this._quality;
	}
	set quality(value) {
		this._quality = value;
		this.passes = value;
	}
};
/** Default blur filter pass options */
_BlurFilterPass.defaultOptions = {
	strength: 8,
	quality: 4,
	kernelSize: 5
};
var BlurFilterPass = _BlurFilterPass;
//#endregion
//#region node_modules/pixi.js/lib/filters/defaults/blur/BlurFilter.mjs
var BlurFilter = class extends Filter {
	constructor(...args) {
		let options = args[0] ?? {};
		if (typeof options === "number") {
			deprecation(v8_0_0, "BlurFilter constructor params are now options object. See params: { strength, quality, resolution, kernelSize }");
			options = { strength: options };
			if (args[1] !== void 0) options.quality = args[1];
			if (args[2] !== void 0) options.resolution = args[2] || "inherit";
			if (args[3] !== void 0) options.kernelSize = args[3];
		}
		options = {
			...BlurFilterPass.defaultOptions,
			...options
		};
		const { strength, strengthX, strengthY, quality, ...rest } = options;
		super({
			...rest,
			compatibleRenderers: RendererType.BOTH,
			resources: {}
		});
		this._repeatEdgePixels = false;
		this.blurXFilter = new BlurFilterPass({
			horizontal: true,
			...options
		});
		this.blurYFilter = new BlurFilterPass({
			horizontal: false,
			...options
		});
		this.quality = quality;
		this.strengthX = strengthX ?? strength;
		this.strengthY = strengthY ?? strength;
		this.repeatEdgePixels = false;
	}
	/**
	* Applies the filter.
	* @param filterManager - The manager.
	* @param input - The input target.
	* @param output - The output target.
	* @param clearMode - How to clear
	* @advanced
	*/
	apply(filterManager, input, output, clearMode) {
		const xStrength = Math.abs(this.blurXFilter.strength);
		const yStrength = Math.abs(this.blurYFilter.strength);
		if (xStrength && yStrength) {
			const tempTexture = TexturePool.getSameSizeTexture(input);
			this.blurXFilter.blendMode = "normal";
			this.blurXFilter.apply(filterManager, input, tempTexture, true);
			this.blurYFilter.blendMode = this.blendMode;
			this.blurYFilter.apply(filterManager, tempTexture, output, clearMode);
			TexturePool.returnTexture(tempTexture);
		} else if (yStrength) {
			this.blurYFilter.blendMode = this.blendMode;
			this.blurYFilter.apply(filterManager, input, output, clearMode);
		} else {
			this.blurXFilter.blendMode = this.blendMode;
			this.blurXFilter.apply(filterManager, input, output, clearMode);
		}
	}
	updatePadding() {
		if (this._repeatEdgePixels) this.padding = 0;
		else this.padding = Math.max(Math.abs(this.blurXFilter.blur), Math.abs(this.blurYFilter.blur)) * 2;
	}
	/**
	* Sets the strength of both the blurX and blurY properties simultaneously.
	* Controls the overall intensity of the Gaussian blur effect.
	* @example
	* ```ts
	* // Set equal blur strength for both axes
	* filter.strength = 8;
	*
	* // Will throw error if X and Y are different
	* filter.strengthX = 4;
	* filter.strengthY = 8;
	* filter.strength; // Error: BlurFilter's strengthX and strengthY are different
	* ```
	* @default 8
	* @throws {Error} If strengthX and strengthY are different values
	*/
	get strength() {
		if (this.strengthX !== this.strengthY) throw new Error("BlurFilter's strengthX and strengthY are different");
		return this.strengthX;
	}
	set strength(value) {
		this.blurXFilter.blur = this.blurYFilter.blur = value;
		this.updatePadding();
	}
	/**
	* Sets the number of passes for blur. More passes means higher quality blurring.
	* Controls the precision and smoothness of the blur effect at the cost of performance.
	* @example
	* ```ts
	* // High quality blur (slower)
	* filter.quality = 8;
	*
	* // Low quality blur (faster)
	* filter.quality = 2;
	* ```
	* @default 4
	* @remarks Higher values produce better quality but impact performance
	*/
	get quality() {
		return this.blurXFilter.quality;
	}
	set quality(value) {
		this.blurXFilter.quality = this.blurYFilter.quality = value;
	}
	/**
	* Sets the strength of horizontal blur.
	* Controls the blur intensity along the x-axis independently.
	* @example
	* ```ts
	* // Apply horizontal-only blur
	* filter.strengthX = 8;
	* filter.strengthY = 0;
	*
	* // Create motion blur effect
	* filter.strengthX = 16;
	* filter.strengthY = 2;
	* ```
	* @default 8
	*/
	get strengthX() {
		return this.blurXFilter.blur;
	}
	set strengthX(value) {
		this.blurXFilter.blur = value;
		this.updatePadding();
	}
	/**
	* Sets the strength of the vertical blur.
	* Controls the blur intensity along the y-axis independently.
	* @example
	* ```ts
	* // Apply vertical-only blur
	* filter.strengthX = 0;
	* filter.strengthY = 8;
	*
	* // Create radial blur effect
	* filter.strengthX = 8;
	* filter.strengthY = 8;
	* ```
	* @default 8
	*/
	get strengthY() {
		return this.blurYFilter.blur;
	}
	set strengthY(value) {
		this.blurYFilter.blur = value;
		this.updatePadding();
	}
	/**
	* Sets the strength of both the blurX and blurY properties simultaneously
	* @default 2
	* @deprecated since 8.3.0
	* @see BlurFilter.strength
	*/
	get blur() {
		deprecation("8.3.0", "BlurFilter.blur is deprecated, please use BlurFilter.strength instead.");
		return this.strength;
	}
	set blur(value) {
		deprecation("8.3.0", "BlurFilter.blur is deprecated, please use BlurFilter.strength instead.");
		this.strength = value;
	}
	/**
	* Sets the strength of the blurX property
	* @default 2
	* @deprecated since 8.3.0
	* @see BlurFilter.strengthX
	*/
	get blurX() {
		deprecation("8.3.0", "BlurFilter.blurX is deprecated, please use BlurFilter.strengthX instead.");
		return this.strengthX;
	}
	set blurX(value) {
		deprecation("8.3.0", "BlurFilter.blurX is deprecated, please use BlurFilter.strengthX instead.");
		this.strengthX = value;
	}
	/**
	* Sets the strength of the blurY property
	* @default 2
	* @deprecated since 8.3.0
	* @see BlurFilter.strengthY
	*/
	get blurY() {
		deprecation("8.3.0", "BlurFilter.blurY is deprecated, please use BlurFilter.strengthY instead.");
		return this.strengthY;
	}
	set blurY(value) {
		deprecation("8.3.0", "BlurFilter.blurY is deprecated, please use BlurFilter.strengthY instead.");
		this.strengthY = value;
	}
	/**
	* If set to true the edge of the target will be clamped
	* @default false
	*/
	get repeatEdgePixels() {
		return this._repeatEdgePixels;
	}
	set repeatEdgePixels(value) {
		this._repeatEdgePixels = value;
		this.updatePadding();
	}
};
/**
* Default blur filter options
* @example
* ```ts
* // Set default options for all BlurFilters
* BlurFilter.defaultOptions = {
*     strength: 10,       // Default blur strength
*     quality: 2,        // Default blur quality
*     kernelSize: 7      // Default kernel size
* };
* // Create a filter with these defaults
* const filter = new BlurFilter(); // Uses default options
* ```
* @remarks
* - These options are used when creating a new BlurFilter without specific parameters
* - Can be overridden by passing options to the constructor
* - Useful for setting global defaults for all blur filters in your application
* @see {@link BlurFilterOptions} For detailed options
* @see {@link BlurFilter} The filter that uses these options
*/
BlurFilter.defaultOptions = {
	strength: 8,
	quality: 4,
	kernelSize: 5
};
//#endregion
//#region node_modules/pixi.js/lib/index.mjs
extensions.add(browserExt, webworkerExt);
//#endregion
//#region features/map/kartakademin-flame.js
var quarters = [
	[
		0,
		1,
		4,
		3
	],
	[
		1,
		2,
		5,
		4
	],
	[
		3,
		4,
		7,
		6
	],
	[
		4,
		5,
		8,
		7
	]
];
var flames = {
	fackla: {
		swing: .05,
		motion: .18
	},
	lykta: {
		swing: .018,
		motion: .06
	},
	eldstad: {
		swing: .08,
		motion: .22
	}
};
function flameWeights(phase, motion, preset) {
	const amount = Math.min(1, Math.max(0, motion / preset.motion));
	const x = .78 * Math.sin(phase * .31) + .22 * Math.sin(phase);
	const y = .78 * Math.cos(phase * .31) + .22 * Math.cos(phase);
	const right = (1 + amount * x) / 2;
	const bottom = (1 + amount * y) / 2;
	return [
		(1 - right) * (1 - bottom),
		right * (1 - bottom),
		(1 - right) * bottom,
		right * bottom
	];
}
function flameOrigins(origin, pixelsPerMeter, preset, edges, mask) {
	const halfWidth = 2 * preset.swing * pixelsPerMeter;
	return [
		-1,
		0,
		1
	].flatMap((y) => [
		-1,
		0,
		1
	].map((x) => {
		const length = Math.hypot(x, y);
		if (!length) return origin;
		const dx = x / length, dy = y / length;
		const radius = halfWidth * length;
		const safe = unobstructedDistance(origin, dx, dy, radius, edges, mask);
		const distance = safe < radius ? Math.max(0, safe - 1e-5) : safe;
		return [origin[0] + distance * dx, origin[1] + distance * dy];
	}));
}
function signedDistances(alpha, width, height) {
	const distance = new Int16Array(width * height);
	function visit(i, j, step) {
		return alpha[i] >= 128 === alpha[j] >= 128 ? distance[j] + step : step / 2;
	}
	for (let y = 0, i = 0; y < height; y++) for (let x = 0; x < width; x++, i++) {
		const a = alpha[i];
		let d = a === 0 || a === 255 ? 32e3 : Math.abs(a / 255 - .5) * 3;
		if (x) d = Math.min(d, visit(i, i - 1, 3));
		if (y) {
			d = Math.min(d, visit(i, i - width, 3));
			if (x) d = Math.min(d, visit(i, i - width - 1, 4));
			if (x + 1 < width) d = Math.min(d, visit(i, i - width + 1, 4));
		}
		distance[i] = Math.round(d);
	}
	for (let y = height - 1, i = distance.length - 1; y >= 0; y--) for (let x = width - 1; x >= 0; x--, i--) {
		let d = distance[i];
		if (x + 1 < width) d = Math.min(d, visit(i, i + 1, 3));
		if (y + 1 < height) {
			d = Math.min(d, visit(i, i + width, 3));
			if (x) d = Math.min(d, visit(i, i + width - 1, 4));
			if (x + 1 < width) d = Math.min(d, visit(i, i + width + 1, 4));
		}
		distance[i] = Math.round(d);
	}
	for (let i = 0; i < distance.length; i++) if (alpha[i] < 128) distance[i] *= -1;
	return distance;
}
function visibleArea(a, b, c) {
	const lit = Number(a > 0) + Number(b > 0) + Number(c > 0);
	if (lit === 0) return 0;
	if (lit === 3) return 1;
	if (a > 0 === b > 0) [a, c] = [c, a];
	else if (a > 0 === c > 0) [a, b] = [b, a];
	if (a === 0) return 1;
	const cap = a / (a - b) * (a / (a - c));
	return lit === 1 ? cap : 1 - cap;
}
function bakeFlameParts(origin, range, light, edges, mask, map, scale, falloff, ppm) {
	const preset = flames[light.type];
	const samples = flameOrigins(origin, ppm, preset, edges, mask);
	let left = origin[0], right = left, top = origin[1], bottom = top;
	const paths = samples.map((sample) => {
		const polygon = visibilityPolygon(sample, range + Math.hypot(sample[0] - origin[0], sample[1] - origin[1]), edges, light.direction, light.aperture, mask, true);
		const path = new Path2D();
		path.moveTo(...polygon[0]);
		for (const [x, y] of polygon) {
			path.lineTo(x, y);
			left = Math.min(left, x);
			right = Math.max(right, x);
			top = Math.min(top, y);
			bottom = Math.max(bottom, y);
		}
		path.closePath();
		return path;
	});
	left = Math.max(0, Math.floor(left * scale) - 1);
	top = Math.max(0, Math.floor(top * scale) - 1);
	const width = Math.max(1, Math.min(Math.ceil(map.width * scale), Math.ceil(right * scale) + 1) - left);
	const height = Math.max(1, Math.min(Math.ceil(map.height * scale), Math.ceil(bottom * scale) + 1) - top);
	const canvas = document.createElement("canvas");
	canvas.width = width;
	canvas.height = height;
	const ctx = canvas.getContext("2d", { willReadFrequently: true });
	ctx.setTransform(scale, 0, 0, scale, -left, -top);
	const distances = paths.map((path) => {
		ctx.clearRect(left / scale, top / scale, width / scale, height / scale);
		ctx.fill(path);
		const rgba = ctx.getImageData(0, 0, width, height).data;
		const alpha = new Uint8Array(width * height);
		for (let y = 0, i = 0; y < height; y++) {
			const row = Math.floor((top + y + .5) / (scale * mask.dy)) * mask.width;
			for (let x = 0; x < width; x++, i++) {
				const col = Math.floor((left + x + .5) / (scale * mask.dx));
				if (mask.cells[row + col]) alpha[i] = rgba[4 * i + 3];
			}
		}
		return signedDistances(alpha, width, height);
	});
	const contact = Math.max(1, 3 * scale * Math.min(.015 * range, .65 * preset.swing * ppm));
	return quarters.map((indices) => {
		const [nw, ne, se, sw] = indices.map((i) => distances[i]);
		const result = document.createElement("canvas");
		result.width = width;
		result.height = height;
		const out = result.getContext("2d");
		const image = out.createImageData(width, height);
		for (let i = 0; i < nw.length; i++) {
			const a = nw[i], b = ne[i], c = se[i], d = sw[i];
			const farthest = Math.max(a, b, c, d);
			if (farthest <= 0) continue;
			const t = Math.min(1, farthest / contact);
			const area = Math.min(a, b, c, d) > 0 ? 1 : (visibleArea(a, b, c) + visibleArea(a, c, d) + visibleArea(a, b, d) + visibleArea(b, c, d)) / 4;
			image.data[i * 4 + 3] = 255 * area * t * t * (3 - 2 * t);
		}
		out.putImageData(image, 0, 0);
		out.setTransform(scale, 0, 0, scale, -left, -top);
		out.globalCompositeOperation = "source-in";
		out.drawImage(falloff, origin[0] - range, origin[1] - range, 2 * range, 2 * range);
		return {
			canvas: result,
			x: left / scale,
			y: top / scale
		};
	});
}
//#endregion
//#region features/map/kartakademin-renderer.js
async function mountLighting(host, map, readCamera) {
	const app = new Application();
	let lightTexture, target, frame, imageTexture;
	let destroyed = false;
	let resizeObserver, cameraFrame, bitmap;
	const projections = /* @__PURE__ */ new Map();
	const wallProjections = /* @__PURE__ */ new Map();
	function releaseProjection(entry) {
		for (const part of entry.parts) part.texture.destroy(true);
	}
	const beamTextures = /* @__PURE__ */ new Map();
	function beamTexture(shape, softness) {
		const key = shape + ":" + softness;
		if (!beamTextures.has(key)) {
			const canvas = document.createElement("canvas");
			canvas.width = canvas.height = 128;
			const ctx = canvas.getContext("2d");
			const pixels = ctx.createImageData(128, 128);
			for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) {
				const nx = (x + .5) / 64 - 1, ny = (y + .5) / 64 - 1;
				const edge = shape === "parallel" ? Math.max(Math.abs(ny), nx) : Math.hypot(nx, ny);
				const alpha = Math.max(0, Math.min(1, (1 - edge) / Math.max(.015, softness)));
				const offset = (y * 128 + x) * 4;
				pixels.data.fill(255, offset, offset + 3);
				pixels.data[offset + 3] = 255 * alpha;
			}
			ctx.putImageData(pixels, 0, 0);
			if (beamTextures.size >= 24) {
				const oldest = beamTextures.keys().next().value;
				retiredTextures.push(beamTextures.get(oldest));
				beamTextures.delete(oldest);
			}
			beamTextures.set(key, Texture.from(canvas));
		}
		return beamTextures.get(key);
	}
	const retiredTextures = [];
	const output = document.createElement("canvas");
	output.width = output.height = 128;
	const context = output.getContext("2d");
	const gradient = context.createRadialGradient(64, 64, 0, 64, 64, 64);
	gradient.addColorStop(0, "#fff");
	gradient.addColorStop(1, "#ffffff00");
	context.fillStyle = gradient;
	context.fillRect(0, 0, 128, 128);
	try {
		const scale = Math.min(1, 2048 / Math.max(map.width, map.height));
		const width = Math.max(1, Math.round(map.width * scale));
		const height = Math.max(1, Math.round(map.height * scale));
		await app.init({
			width: readCamera ? 1 : width,
			height: readCamera ? 1 : height,
			preference: "webgl",
			background: 0,
			backgroundAlpha: readCamera ? 0 : 1,
			autoStart: false,
			sharedTicker: false
		});
		bitmap = await createImageBitmap(await (await fetch(map.image_url)).blob());
		const gl = app.renderer.gl;
		const limit = gl ? gl.getParameter(gl.MAX_TEXTURE_SIZE) : app.renderer.gpu?.device?.limits.maxTextureDimension2D;
		const longestSide = Math.max(bitmap.width, bitmap.height);
		if (limit > 0 && longestSide > limit) {
			const resized = await createImageBitmap(bitmap, {
				resizeWidth: Math.max(1, Math.round(bitmap.width * limit / longestSide)),
				resizeHeight: Math.max(1, Math.round(bitmap.height * limit / longestSide)),
				resizeQuality: "high"
			});
			bitmap.close();
			bitmap = resized;
		}
		imageTexture = Texture.from(bitmap);
		lightTexture = Texture.from(output);
		target = RenderTexture.create({
			width,
			height
		});
		const world = new Container();
		const scene = new Container();
		app.stage.addChild(scene);
		const background = new Sprite(imageTexture);
		background.width = map.width;
		background.height = map.height;
		world.addChild(background);
		const shade = new Sprite(target);
		shade.width = map.width;
		shade.height = map.height;
		shade.blendMode = "multiply";
		world.addChild(shade);
		const discovery = new Graphics();
		world.addChild(discovery);
		world.mask = discovery;
		const blurLayer = new Container();
		const blurred = new Sprite(imageTexture);
		blurred.width = map.width;
		blurred.height = map.height;
		const roomBlur = new BlurFilter({
			strength: 7,
			quality: 2
		});
		blurred.filters = [roomBlur];
		const unexplored = new Graphics();
		blurred.tint = 14540253;
		blurLayer.addChild(blurred, unexplored);
		blurLayer.mask = unexplored;
		const unknown = new Graphics();
		if (readCamera) scene.addChild(new Graphics().rect(0, 0, map.width, map.height).fill(0));
		scene.addChild(world, blurLayer, unknown);
		scene.scale.set(width / map.width, height / map.height);
		const lightmap = new Container();
		lightmap.scale.copyFrom(scene.scale);
		const ambient = new Graphics();
		lightmap.addChild(ambient);
		let lights = [];
		app.canvas.className = "kartakademin-canvas";
		app.canvas.setAttribute("aria-hidden", "true");
		function drawCamera() {
			cameraFrame = void 0;
			const { width: w, height: h, x, y, scale: zoom } = readCamera();
			if (!w || !h) return;
			const density = window.devicePixelRatio || 1;
			if (app.screen.width !== w || app.screen.height !== h || app.renderer.resolution !== density) app.renderer.resize(w, h, density);
			scene.position.set(x, y);
			scene.scale.set(zoom);
			roomBlur.strength = 7 * zoom / scale;
			app.render();
		}
		function syncCamera() {
			if (readCamera && cameraFrame === void 0) cameraFrame = requestAnimationFrame(drawCamera);
		}
		function paint(time) {
			for (const { sprites, light, flame } of lights) {
				const phase = time / (light.type === "magiskt" ? 1250 : light.type === "eldstad" ? 93 : 140);
				const wave = (1 + Math.sin(phase)) / 2;
				const motion = light.motion || 0;
				const power = light.intensity * (1 - motion * wave);
				const weights = flame && flameWeights(phase, motion, flame);
				for (const { sprite, index, sample } of sprites) sprite.alpha = Math.min(1, Math.max(0, power - index)) * (weights && sample !== void 0 ? weights[sample] : 1);
			}
			app.renderer.render({
				container: lightmap,
				target,
				clear: true
			});
			app.render();
		}
		function update(config, areas, positions, previewAll = false, moving = null) {
			cancelAnimationFrame(frame);
			while (lightmap.children.length > 1) lightmap.removeChildAt(lightmap.children.length - 1).destroy({ children: true });
			for (const texture of retiredTextures.splice(0)) texture.destroy(true);
			lights = [];
			discovery.clear();
			unexplored.clear();
			unknown.clear();
			blurLayer.visible = false;
			if (previewAll) discovery.rect(0, 0, map.width, map.height).fill(16777215);
			else for (const area of areas) {
				const presentation = roomVisibility(area.status);
				if (presentation === "blur") blurLayer.visible = true;
				const layer = presentation === "sharp" ? discovery : presentation === "blur" ? unexplored : unknown;
				const d = area.shape_data;
				const color = layer === unknown ? 0 : 16777215;
				if (area.shape_type === "rect") layer.rect(d.x, d.y, d.width, d.height).fill(color);
				else if (d?.points?.length >= 3) layer.poly(d.points.flat()).fill(color);
			}
			const level = Math.round(255 * (1 - config.darkness));
			ambient.clear().rect(0, 0, map.width, map.height).fill(level * 65793);
			const freeSight = prepareFreeSight(map.width, map.height, config.freeSight);
			const edges = blockers(config.geometry, "light");
			const wallKey = JSON.stringify(edges);
			const activeProjections = /* @__PURE__ */ new Set();
			const activeWalls = /* @__PURE__ */ new Set();
			const faces = config.visibleFaces ?? config.geometry.filter((shape) => shape.light && shape.face);
			const faceKey = JSON.stringify(faces);
			const walls = faces.map(wallStrip).filter(Boolean);
			for (const [slot, light] of config.lights.entries()) {
				const origin = resolveOrigin(light, positions);
				if (!light.on || !origin || !freeSight || !isFree(freeSight, origin) || isBlocked(config.geometry, origin, "light")) continue;
				const directional = ["solljus", "manljus"].includes(light.type);
				const beam = directional ? light.beam : "";
				const direction = directional && Number.isFinite(config.north) ? light.direction + config.north - 90 : light.direction;
				const range = (beam ? light.range : directionalReach(light)) * config.pixelsPerMeter;
				if (!(range >= .01) || !(light.intensity > 0)) continue;
				const width = (light.beamWidth ?? light.range) * config.pixelsPerMeter;
				const softness = (light.edgeSoftness ?? (light.type === "manljus" ? 45 : 25)) / 100;
				const layer = new Container();
				const beingMoved = moving && (moving.id && light.id === moving.id || moving.characterId && light.characterId === moving.characterId);
				const flame = !beingMoved && flames[light.type];
				const sprites = [];
				const tint = config.lightingModel === "painted" && flames[light.type] && [
					"#ffb060",
					"#ffd59b",
					"#ff9349"
				].includes(light.color?.toLowerCase()) ? 16777215 : light.color;
				if (walls.length) {
					const key = JSON.stringify([
						origin,
						range,
						direction,
						light.aperture,
						beam,
						width,
						softness,
						wallKey,
						faceKey
					]);
					let entry = wallProjections.get(slot);
					if (!entry || entry.key !== key || entry.mask !== freeSight) {
						if (entry) releaseProjection(entry);
						const radians = direction * Math.PI / 180;
						const source = {
							origin,
							range,
							direction: [Math.cos(radians), Math.sin(radians)],
							aperture: light.aperture,
							beam,
							width,
							softness
						};
						const parts = [];
						for (const wall of walls) {
							const canvas = bakeWall(wall, source, edges, freeSight, scale);
							if (canvas) parts.push({
								wall,
								texture: Texture.from(canvas)
							});
						}
						entry = {
							key,
							mask: freeSight,
							parts
						};
						wallProjections.set(slot, entry);
					}
					activeWalls.add(slot);
					for (const { wall, texture } of entry.parts) for (let index = 0; index < Math.ceil(Math.min(3, light.intensity)); index++) {
						const sprite = new Sprite(texture);
						sprite.position.set(...wall.a);
						sprite.rotation = Math.atan2(wall.ty, wall.tx);
						sprite.scale.set(wall.length / texture.width, wall.depth / texture.height);
						sprite.tint = tint;
						sprite.blendMode = "add";
						lightmap.addChild(sprite);
						sprites.push({
							sprite,
							index
						});
					}
				}
				if (flame) {
					const key = JSON.stringify([
						light.type,
						origin,
						range,
						light.direction,
						light.aperture,
						config.pixelsPerMeter
					]);
					let entry = projections.get(slot);
					if (!entry || entry.key !== key || entry.mask !== freeSight || entry.wallKey !== wallKey) {
						if (entry) releaseProjection(entry);
						entry = {
							key,
							mask: freeSight,
							wallKey,
							parts: bakeFlameParts(origin, range, light, edges, freeSight, map, scale, output, config.pixelsPerMeter).map(({ canvas, x, y }) => ({
								texture: Texture.from(canvas),
								x,
								y
							}))
						};
						projections.set(slot, entry);
					}
					activeProjections.add(slot);
					for (const [sample, part] of entry.parts.entries()) for (let index = 0; index < Math.ceil(Math.min(3, light.intensity)); index++) {
						const sprite = new Sprite(part.texture);
						sprite.position.set(part.x, part.y);
						sprite.scale.set(1 / scale);
						sprite.tint = tint;
						sprite.blendMode = "add";
						layer.addChild(sprite);
						sprites.push({
							sprite,
							index,
							sample
						});
					}
					lightmap.addChild(layer);
					lights.push({
						sprites,
						light,
						flame
					});
					continue;
				}
				const mask = new Graphics();
				if (beam === "parallel") {
					const quads = parallelBeamQuads(origin, range, width, direction, edges, freeSight);
					if (!quads.length) {
						mask.destroy();
						layer.destroy();
						lights.push({
							sprites,
							light
						});
						continue;
					}
					for (const quad of quads) mask.poly(quad).fill(16777215);
				} else {
					const overhead = beam === "overhead";
					const radius = overhead ? Math.max(range, width) : range;
					mask.poly(visibilityPolygon(origin, radius, edges, direction, overhead ? 360 : light.aperture, freeSight, Boolean(beingMoved)).flat()).fill(16777215);
				}
				const magic = light.type === "magiskt";
				for (let index = 0; index < Math.ceil(Math.min(3, light.intensity)); index++) {
					const sprite = new Sprite(beam ? beamTexture(beam, softness) : lightTexture);
					sprite.anchor.set(beam === "parallel" ? 0 : .5, .5);
					sprite.position.set(...origin);
					sprite.width = beam === "parallel" ? range : range * 2;
					sprite.height = beam === "parallel" || beam === "overhead" ? width : range * 2;
					if (beam === "parallel" || beam === "overhead") sprite.angle = direction;
					sprite.tint = tint;
					sprite.blendMode = "add";
					layer.addChild(sprite);
					sprites.push({
						sprite,
						index
					});
				}
				if (magic && light.motion > 0) {
					const aura = new Sprite(lightTexture);
					aura.anchor.set(.5);
					aura.position.set(...origin);
					aura.width = aura.height = range * 1.08;
					aura.tint = "#f0dcff";
					aura.alpha = Math.min(.4, light.intensity * light.motion * 2);
					aura.blendMode = "add";
					layer.addChild(aura);
				}
				layer.addChild(mask);
				layer.mask = mask;
				lightmap.addChild(layer);
				lights.push({
					sprites,
					light
				});
			}
			for (const [id, entry] of projections) if (!activeProjections.has(id)) {
				releaseProjection(entry);
				projections.delete(id);
			}
			for (const [slot, entry] of wallProjections) if (!activeWalls.has(slot)) {
				releaseProjection(entry);
				wallProjections.delete(slot);
			}
			paint(performance.now());
			if (lights.some(({ light }) => light.motion > 0)) {
				const tick = (time) => {
					if (destroyed || !app.canvas.isConnected) return;
					if (!document.hidden) paint(time);
					frame = requestAnimationFrame(tick);
				};
				frame = requestAnimationFrame(tick);
			}
		}
		function destroy() {
			destroyed = true;
			resizeObserver?.disconnect();
			cancelAnimationFrame(cameraFrame);
			cancelAnimationFrame(frame);
			lightmap.destroy({ children: true });
			app.destroy({ removeView: true }, { children: true });
			for (const entry of projections.values()) releaseProjection(entry);
			projections.clear();
			for (const entry of wallProjections.values()) releaseProjection(entry);
			wallProjections.clear();
			target.destroy(true);
			lightTexture.destroy(true);
			for (const texture of [...beamTextures.values(), ...retiredTextures]) texture.destroy(true);
			imageTexture.destroy(true);
			bitmap.close();
		}
		host.prepend(app.canvas);
		if (readCamera) {
			drawCamera();
			resizeObserver = new ResizeObserver(syncCamera);
			resizeObserver.observe(host);
		}
		return {
			update,
			syncCamera,
			destroy
		};
	} catch (error) {
		resizeObserver?.disconnect();
		cancelAnimationFrame(cameraFrame);
		if (app.renderer) app.destroy({ removeView: true }, { children: true });
		target?.destroy(true);
		lightTexture?.destroy(true);
		imageTexture?.destroy(true);
		bitmap?.close();
		throw error;
	}
}
//#endregion
export { mountLighting };
