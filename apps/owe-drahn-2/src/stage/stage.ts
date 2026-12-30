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
    PCFSoftShadowMap,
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
    private extra: Effect[] = [];
    private pass?: EffectPass;
    constructor(readonly el: HTMLElement, quality?: Quality) {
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
        r.shadowMap.type = PCFSoftShadowMap;
        r.domElement.style.cssText =
            "position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none";
        el.append(r.domElement);
        this.composer = new EffectComposer(r, { frameBufferType: HalfFloatType });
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
        if (this.pass) this.composer.removePass(this.pass);
        this.pass = new EffectPass(
            this.camera,
            ...this.extra,
            this.bloom,
            this.vignette,
            this.tone,
            ...(this.quality === "high" ? [new SMAAEffect()] : [])
        );
        this.composer.addPass(this.pass);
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
