export default function Crest({ size = 56, className = '' }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      className={className}
      aria-hidden="true"
      role="img"
    >
      <path
        d="M32 3.5 56.5 11v19.6c0 14.2-10.1 24.7-24.5 29.4C17.6 55.3 7.5 44.8 7.5 30.6V11L32 3.5Z"
        fill="#142420"
        stroke="#C8A24A"
        strokeWidth="1.6"
      />
      <path
        d="M32 8.2 51.8 14v16.6c0 11.7-8.2 20.4-19.8 24.9C20.4 51 12.2 42.3 12.2 30.6V14L32 8.2Z"
        stroke="#C8A24A"
        strokeOpacity=".55"
        strokeWidth=".8"
      />
      <path
        d="m32 11.4 1.9 4.4 4.8.5-3.6 3.2 1 4.7-4.1-2.4-4.1 2.4 1-4.7-3.6-3.2 4.8-.5 1.9-4.4Z"
        fill="#C8A24A"
      />
      <text
        x="32"
        y="43"
        textAnchor="middle"
        fontFamily="Georgia, 'Times New Roman', serif"
        fontSize="19"
        fontWeight="700"
        fill="#F6F2E9"
      >
        JP
      </text>
    </svg>
  );
}
