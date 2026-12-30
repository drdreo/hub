import type { ReactNode } from "react";
import { LOOKS } from "../../src/acts/base/index.ts";

const INK = "#1a1210",
    PAPER = "#fffaf0";
type Draw = (eyes: (l: number, r: number, y: number, size?: number) => ReactNode) => ReactNode;

/** One face per look, so the face you pick and the colour of your seat are the same choice. */
const FACES: { name: string; draw: Draw }[] = [
    {
        name: "Krampus",
        draw: eyes => (
            <>
                <path
                    d="M30 38C10 34 8 16 16 6c2 12 12 16 24 20zM70 38C90 34 92 16 84 6c-2 12-12 16-24 20z"
                    fill={PAPER}
                />
                <path
                    d="M22 46 10 40l6 18zM78 46l12-6-6 18z"
                    fill="#5b3524"
                />
                <path
                    d="M50 20c22 0 31 16 30 34-1 20-14 34-30 34S21 74 20 54c-1-18 8-34 30-34z"
                    fill="#5b3524"
                />
                {eyes(38, 62, 46, 7)}
                <path
                    d="M30 38l14 5M70 38l-14 5"
                    strokeWidth="5"
                />
                <path
                    d="M34 62h32c0 10-7 14-16 14s-16-4-16-14z"
                    fill={INK}
                />
                <path
                    d="M43 68h14v18c0 9-14 9-14 0z"
                    fill="#ff9db4"
                />
                <path
                    d="M36 62l4 8 4-8zM56 62l4 8 4-8z"
                    fill={PAPER}
                    strokeWidth="2"
                />
            </>
        )
    },
    {
        name: "Kuh",
        draw: eyes => (
            <>
                <path
                    d="M30 26C16 24 14 14 18 8c4 6 10 8 18 10zM70 26c14-2 16-12 12-18-4 6-10 8-18 10z"
                    fill="#e8c98f"
                />
                <path
                    d="M26 36C12 30 6 36 6 42c8 6 16 6 22 2zM74 36c14-6 20 0 20 6-8 6-16 6-22 2z"
                    fill={PAPER}
                />
                <path
                    d="M50 18c18 0 26 8 26 24 0 18-6 40-26 40S24 60 24 42c0-16 8-24 26-24z"
                    fill={PAPER}
                />
                <path
                    d="M55 19c14 1 21 9 21 23 0 7-1 12-3 16-12 2-19-5-19-16z"
                    fill={INK}
                />
                {eyes(38, 64, 44, 6)}
                <ellipse
                    cx="50"
                    cy="72"
                    rx="25"
                    ry="16"
                    fill="#ffb3c4"
                />
                <path
                    d="M41 68v5M59 68v5M40 80q10 5 20 0"
                    strokeWidth="4"
                />
                <path
                    d="M66 80l20 6"
                    strokeWidth="3"
                />
                <circle
                    cx="88"
                    cy="87"
                    r="6"
                    fill="#ffd84a"
                />
            </>
        )
    },
    {
        name: "Hendl",
        draw: eyes => (
            <>
                <path
                    d="M34 26c-8-10 2-18 8-10 0-12 14-12 14 0 6-8 16 0 8 12z"
                    fill="#e5331f"
                />
                <path
                    d="M50 22c20 0 30 20 30 40S68 92 50 92 20 82 20 62s10-40 30-40z"
                    fill={PAPER}
                />
                {eyes(36, 64, 46, 7)}
                <path
                    d="M43 66c-4 12 2 18 7 14 5 4 11-2 7-14z"
                    fill="#e5331f"
                />
                <path
                    d="M50 50 64 62 50 72 36 62z"
                    fill="#ff8a1f"
                />
                <path
                    d="M36 62h28"
                    strokeWidth="3"
                />
            </>
        )
    },
    {
        name: "Gams",
        draw: eyes => (
            <>
                <path
                    d="M38 32C34 18 32 6 20 8c-6 1-8 7-4 10M62 32c4-14 6-26 18-24 6 1 8 7 4 10"
                    fill="none"
                    strokeWidth="8"
                />
                <path
                    d="M30 36 12 32c2 12 10 18 20 16zM70 36l18-4c-2 12-10 18-20 16z"
                    fill="#c98b52"
                />
                <path
                    d="M50 26c16 0 24 8 23 22-1 16-8 42-23 42S28 64 27 48c-1-14 7-22 23-22z"
                    fill="#e9b478"
                />
                <path
                    d="M33 34c-6 14 0 28 9 40M67 34c6 14 0 28-9 40"
                    fill="none"
                    strokeWidth="9"
                />
                {eyes(37, 63, 48, 6)}
                <ellipse
                    cx="50"
                    cy="79"
                    rx="12"
                    ry="10"
                    fill={PAPER}
                />
                <path
                    d="M44 76h12l-6 6z"
                    fill={INK}
                />
            </>
        )
    },
    {
        name: "Zwerg",
        draw: eyes => (
            <>
                <path
                    d="M50 34c22 0 32 12 32 28 0 18-14 32-32 32S18 80 18 62c0-16 10-28 32-28z"
                    fill={PAPER}
                />
                <path
                    d="M50 36c14 0 22 6 22 16S62 66 50 66 28 62 28 52s8-16 22-16z"
                    fill="#ffc79a"
                />
                <path
                    d="M20 44C24 24 40 6 58 4c-2 6 0 8 4 12 8 8 14 18 18 28-18-8-42-8-60 0z"
                    fill="#e5331f"
                />
                {eyes(40, 60, 50, 5)}
                <circle
                    cx="50"
                    cy="59"
                    r="7"
                    fill="#ff8d78"
                />
                <path
                    d="M30 68c8-6 16-4 20 0 4-4 12-6 20 0-6 8-15 8-20 3-5 5-14 5-20-3z"
                    fill={PAPER}
                    strokeWidth="3"
                />
            </>
        )
    },
    {
        name: "Sau",
        draw: eyes => (
            <>
                <path
                    d="M24 34C14 22 18 12 24 12c10 2 16 8 18 16zM76 34c10-12 6-22 0-22-10 2-16 8-18 16z"
                    fill="#ff9cc6"
                />
                <ellipse
                    cx="50"
                    cy="55"
                    rx="35"
                    ry="33"
                    fill="#ffc4dd"
                />
                {eyes(34, 66, 46, 6)}
                <ellipse
                    cx="50"
                    cy="62"
                    rx="17"
                    ry="12"
                    fill="#ff9cc6"
                />
                <path
                    d="M44 59v6M56 59v6"
                    strokeWidth="5"
                />
                <path
                    d="M42 79q12 5 20-2l12 6"
                    fill="none"
                    strokeWidth="3"
                />
                <path
                    d="M76 84c-8-8 2-14 5-6 6-6 13 3 5 7 6 7-5 12-7 4-5 3-9 0-3-5z"
                    fill="#1f9d4d"
                    strokeWidth="2.5"
                />
            </>
        )
    },
    {
        name: "Dackel",
        draw: eyes => (
            <>
                <path
                    d="M50 16c18 0 26 12 26 28 0 8-4 14-8 20-2 18-6 26-18 26s-16-8-18-26c-4-6-8-12-8-20 0-16 8-28 26-28z"
                    fill="#b4622c"
                />
                <path
                    d="M30 20C12 20 6 40 8 62c1 12 16 12 18 0 1-12 2-22 8-30zM70 20c18 0 24 20 22 42-1 12-16 12-18 0-1-12-2-22-8-30z"
                    fill="#6d3517"
                />
                {eyes(39, 61, 42, 6)}
                <path
                    d="M37 58c6-6 20-6 26 0 2 16-3 28-13 28S35 74 37 58z"
                    fill="#e2a066"
                    strokeWidth="3"
                />
                <ellipse
                    cx="50"
                    cy="62"
                    rx="9"
                    ry="7"
                    fill={INK}
                />
                <path
                    d="M50 69v6q-5 5-9 1M50 75q5 5 9 1"
                    fill="none"
                    strokeWidth="3"
                />
            </>
        )
    },
    {
        name: "Semmel",
        draw: eyes => (
            <>
                <circle
                    cx="50"
                    cy="52"
                    r="38"
                    fill="#f5bd62"
                />
                <path
                    d="M50 38C48 26 54 18 62 16M50 38c12-6 24-2 30 6M50 38C38 34 26 34 16 42"
                    fill="none"
                    stroke="#a85f1c"
                    strokeWidth="5"
                />
                <path
                    d="M22 74c6 8 14 13 24 15M78 74c-5 7-10 11-17 14"
                    fill="none"
                    stroke="#a85f1c"
                    strokeWidth="4"
                />
                {eyes(37, 63, 56, 7)}
                <path
                    d="M40 72q10 8 20 0"
                    fill="none"
                    strokeWidth="4"
                />
            </>
        )
    }
];
export const FACE_NAMES = FACES.map(f => f.name);
/** Eight faces, eight colours. The ninth player gets the first face again, on another colour, and so on up to 64. */
export const lookColour = (look: number) =>
    LOOKS[(look + Math.floor(look / LOOKS.length) * 3) % LOOKS.length]!;

/** A printed head on its colour. `bare` leaves the disc out. */
export function Face({ look, dead, bare }: { look: number; dead?: boolean; bare?: boolean }) {
    const eyes = (l: number, r: number, y: number, size = 6) =>
        dead ? (
            <path
                d={[l, r]
                    .map(
                        x =>
                            `M${x - size} ${y - size}l${size * 2} ${size * 2}m0 ${-size * 2}l${
                                -size * 2
                            } ${size * 2}`
                    )
                    .join("")}
                stroke={PAPER}
                strokeWidth="5"
                style={{ paintOrder: "stroke" }}
            />
        ) : (
            [l, r].map(x => (
                <g key={x}>
                    <circle
                        cx={x}
                        cy={y}
                        r={size}
                        fill={PAPER}
                        strokeWidth="3"
                    />
                    <circle
                        cx={x + 1}
                        cy={y + 1}
                        r={size * 0.5}
                        fill={INK}
                        stroke="none"
                    />
                </g>
            ))
        );
    return (
        <svg
            viewBox="0 0 100 100"
            aria-hidden="true"
            className="face"
            style={{ filter: dead ? "grayscale(1)" : undefined }}>
            {!bare && (
                <circle
                    cx="50"
                    cy="50"
                    r="50"
                    fill={lookColour(look)}
                />
            )}
            <g
                transform="translate(9 8) scale(.82)"
                stroke={INK}
                strokeWidth="4"
                strokeLinejoin="round"
                strokeLinecap="round">
                {FACES[look % FACES.length]!.draw(eyes)}
            </g>
        </svg>
    );
}
