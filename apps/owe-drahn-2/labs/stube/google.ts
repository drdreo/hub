/** Google Fonts for the takes that did not make it into the game, with a deadline: a slow network must not hold the table. */
const sheets = new Map<string, Promise<void>>();
export async function fonts(css: string, faces: string[]) {
    // Coming back to a place must not ask for its font again.
    let loaded = sheets.get(css);
    if (!loaded) {
        const link = Object.assign(document.createElement("link"), {
            rel: "stylesheet",
            href: `https://fonts.googleapis.com/css2?${css}&display=swap`
        });
        loaded = new Promise<void>(r => (link.onload = link.onerror = () => r()));
        sheets.set(css, loaded);
        document.head.append(link);
    }
    await Promise.race([
        loaded
            .then(() => Promise.all(faces.map(f => document.fonts.load(f, "0123456789Aß"))))
            .catch(() => {}),
        new Promise(r => setTimeout(r, 2500))
    ]);
}
