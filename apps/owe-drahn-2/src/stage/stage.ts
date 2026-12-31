import {
    BloomEffect,
    EffectComposer,
    EffectPass,
    RenderPass,
    SMAAEffect,
    ToneMappingEffect,
    ToneMappingMode,
    VignetteEffect,
    type Effect
} from "postprocessing";
import {
    HalfFloatType,
    NoToneMapping,
    PCFShadowMap,
    PerspectiveCamera,
    Scene,
    WebGLRenderer
} from "three";

/** Table facts every act can rely on. The surface is the plane y = 0. */
export const TABLE = { radius: 5, dieArea: 3.2, dieSize: 0.8, seatRadius: 6.3 };
export type Quality = "low" | "high";

export class Stage {
    readonly renderer: WebGLRenderer;
    readonly scene = new Scene();
    readonly camera = new PerspectiveCamera(42, 1, 0.1, 200);
    readonly composer: EffectComposer;
    readonly quality: Quality;
    readonly bloom = new BloomEffect({
        intensity: 0.8,
        luminanceThreshold: 0.85,
        luminanceSmoothing: 0.2,
        mipmapBlur: true
    });
    readonly vignette = new VignetteEffect({ darkness: 0.55, offset: 0.28 });
    readonly tone = new ToneMappingEffect({ mode: ToneMappingMode.AGX });
    /** Something hides the whole picture, so nobody needs to paint it. */ covered = false;
    private extra: Effect[] = [];
    private passes: EffectPass[] = [];
    constructor(
        readonly el: HTMLElement,
        quality?: Quality
    ) {
        this.quality =
            quality ??
            (matchMedia("(pointer: coarse)").matches || (navigator.hardwareConcurrency ?? 8) <= 4
                ? "low"
                : "high");
        const r = (this.renderer = new WebGLRenderer({
            antialias: false,
            powerPreference: "high-performance",
            stencil: false
        }));
        r.toneMapping = NoToneMapping;
        r.shadowMap.enabled = true;
        r.shadowMap.type = PCFShadowMap;
        r.domElement.style.cssText =
            "position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none";
        el.append(r.domElement);
        // Phones draw fewer pixels than they have, so stairs would show on every edge. Their chips smooth them almost for
        // free while they draw; the extra pass that computers get would cost them more.
        this.composer = new EffectComposer(r, {
            frameBufferType: HalfFloatType,
            multisampling: this.quality === "low" ? 4 : 0
        });
        this.composer.addPass(new RenderPass(this.scene, this.camera));
        this.rebuild();
        new ResizeObserver(() => this.resize()).observe(el);
        this.resize();
    }
    /** Full-screen effects from acts are merged into one pass, before tone mapping. */
    addEffect(e: Effect) {
        this.extra.push(e);
        this.rebuild();
        return () => {
            this.extra = this.extra.filter(x => x !== e);
            this.rebuild();
        };
    }
    private rebuild() {
        for (const p of this.passes) this.composer.removePass(p);
        this.passes = [
            new EffectPass(this.camera, ...this.extra, this.bloom, this.vignette, this.tone)
        ];
        // SMAA reads its input at edges, so it needs the finished picture and a pass of its own.
        if (this.quality === "high") this.passes.push(new EffectPass(this.camera, new SMAAEffect()));
        for (const p of this.passes) this.composer.addPass(p);
    }
    private resize() {
        const w = Math.max(1, this.el.clientWidth),
            h = Math.max(1, this.el.clientHeight);
        this.renderer.setPixelRatio(Math.min(devicePixelRatio, this.quality === "high" ? 2 : 1.5));
        this.composer.setSize(w, h);
        this.camera.aspect = w / h;
        this.camera.updateProjectionMatrix();
    }
}
