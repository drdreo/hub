export const Arrow = ({ left }: { left?: boolean }) => (
    <svg
        viewBox="0 0 24 24"
        aria-hidden="true"
        style={{ transform: left ? "scaleX(-1)" : undefined }}>
        <path
            d="M8 4l9 8-9 8z"
            fill="currentColor"
        />
    </svg>
);
