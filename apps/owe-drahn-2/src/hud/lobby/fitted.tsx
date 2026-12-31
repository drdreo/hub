import { useLayoutEffect, useRef } from "react";

/** One line, as large as the css says and as small as it takes. The words of a table are between 7 and 24 letters. */
export function Fitted({ as: Tag, children }: { as: "h1" | "h2"; children: string }) {
    const ref = useRef<HTMLHeadingElement>(null);
    useLayoutEffect(() => {
        const el = ref.current!;
        const fit = () => {
            el.style.fontSize = "";
            const room = el.clientWidth / el.scrollWidth;
            if (room < 1)
                el.style.fontSize = `${Math.floor(parseFloat(getComputedStyle(el).fontSize) * room * 10) / 10}px`;
        };
        const watch = new ResizeObserver(fit);
        watch.observe(el.parentElement!);
        fit();
        // The letters get wider once the real font is here.
        document.fonts.addEventListener("loadingdone", fit);
        return () => {
            watch.disconnect();
            document.fonts.removeEventListener("loadingdone", fit);
        };
    }, [children]);
    return (
        <Tag
            ref={ref}
            className="zu-fitted">
            {children}
        </Tag>
    );
}
