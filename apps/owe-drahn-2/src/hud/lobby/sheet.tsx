import { useEffect, useRef, type ReactNode } from "react";

interface SheetProps {
    label: string;
    /** An extra class. */ kind?: string;
    onClose(): void;
    children: ReactNode;
}
/** Comes up from the edge of the table. Leaves by Escape, by a tap beside it, or when the owner takes it away. */
export function Sheet({ label, kind = "", onClose, children }: SheetProps) {
    const ref = useRef<HTMLDialogElement>(null);
    useEffect(() => {
        const el = ref.current;
        el?.showModal();
        return () => el?.close();
    }, []);
    return (
        <dialog
            ref={ref}
            className={`zu-sheet ${kind}`}
            aria-label={label}
            onClose={onClose}
            onClick={e => e.target === e.currentTarget && onClose()}>
            <div>{children}</div>
        </dialog>
    );
}
