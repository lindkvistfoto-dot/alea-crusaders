import { St as extensions } from "./colorToUniform-BmnfHcu-.js";
import { _ as ResizePlugin, a as BitmapTextPipe, c as GpuParticleContainerPipe, d as GraphicsPipe, g as TickerPlugin, h as GraphicsContextSystem, i as HTMLTextPipe, l as GlParticleContainerPipe, m as FilterPipe, n as CanvasTextPipe, o as TilingSpritePipe, p as FilterSystem, r as HTMLTextSystem, s as NineSliceSpritePipe, t as CanvasTextSystem, u as MeshPipe } from "./CanvasTextSystem-Asr-H5Rn.js";
//#region node_modules/pixi.js/lib/app/init.mjs
extensions.add(ResizePlugin);
extensions.add(TickerPlugin);
//#endregion
//#region node_modules/pixi.js/lib/scene/graphics/init.mjs
extensions.add(GraphicsPipe);
extensions.add(GraphicsContextSystem);
//#endregion
//#region node_modules/pixi.js/lib/scene/mesh/init.mjs
extensions.add(MeshPipe);
//#endregion
//#region node_modules/pixi.js/lib/scene/particle-container/init.mjs
extensions.add(GlParticleContainerPipe);
extensions.add(GpuParticleContainerPipe);
//#endregion
//#region node_modules/pixi.js/lib/scene/text/init.mjs
extensions.add(CanvasTextSystem);
extensions.add(CanvasTextPipe);
//#endregion
//#region node_modules/pixi.js/lib/scene/text-bitmap/init.mjs
extensions.add(BitmapTextPipe);
//#endregion
//#region node_modules/pixi.js/lib/scene/text-html/init.mjs
extensions.add(HTMLTextSystem);
extensions.add(HTMLTextPipe);
//#endregion
//#region node_modules/pixi.js/lib/scene/sprite-tiling/init.mjs
extensions.add(TilingSpritePipe);
//#endregion
//#region node_modules/pixi.js/lib/scene/sprite-nine-slice/init.mjs
extensions.add(NineSliceSpritePipe);
//#endregion
//#region node_modules/pixi.js/lib/filters/init.mjs
extensions.add(FilterSystem);
extensions.add(FilterPipe);
//#endregion
