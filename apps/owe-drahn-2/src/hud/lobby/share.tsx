import { useMemo } from "react";
import { qr } from "../../../labs/drumherum/qr.ts";
import { Fitted } from "./fitted.tsx";
import { invitedBy, shareText } from "./lines.ts";
import { Sheet } from "./sheet.tsx";

/** What gets sent around. The code to scan stays short, the link in a chat also says who sent it. */
export interface Invitation {
    word: string;
    link: string;
    name: string;
    look: number;
}
const personal = ({ link, look, name }: Invitation) =>
    `${link}&by=${encodeURIComponent(invitedBy(look, name))}`;

export async function copyLink(i: Invitation): Promise<string> {
    try {
        await navigator.clipboard.writeText(personal(i));
        return "Link copied. Now send it to somebody.";
    } catch {
        return "Can't copy here. Shout it instead.";
    }
}
/** The phone's own share sheet where there is one. Returns what to say about it. */
export async function shareLink(i: Invitation): Promise<string> {
    if (!navigator.share) return copyLink(i);
    try {
        await navigator.share({
            title: `Owe Drahn: ${i.word}`,
            text: shareText(i.name),
            url: personal(i)
        });
    } catch {
        /* closed the sheet */
    }
    return "";
}

export function Qr({ text }: { text: string }) {
    const m = useMemo(() => qr(text), [text]);
    return (
        <svg
            viewBox={`-3 -3 ${m.length + 6} ${m.length + 6}`}
            className="zu-code"
            role="img"
            aria-label="QR code that opens this table"
            shapeRendering="crispEdges">
            <path d={m.flatMap((r, y) => r.map((c, i) => (c ? `M${i} ${y}h1v1h-1z` : ""))).join("")} />
        </svg>
    );
}

interface ShareProps {
    invitation: Invitation;
    say(s: string): void;
    onClose(): void;
}
export function ShareSheet({ invitation, say, onClose }: ShareProps) {
    const then = async (what: Promise<string>) => {
        const said = await what;
        onClose();
        if (said) say(said);
    };
    return (
        <Sheet
            label="Bring somebody"
            kind="share"
            onClose={onClose}>
            <Qr text={invitation.link} />
            <Fitted as="h2">{invitation.word}</Fitted>
            <div className="row">
                <button onClick={() => void then(copyLink(invitation))}>Copy link</button>
                <button
                    className="strong"
                    onClick={() => void then(shareLink(invitation))}>
                    Share
                </button>
            </div>
        </Sheet>
    );
}
