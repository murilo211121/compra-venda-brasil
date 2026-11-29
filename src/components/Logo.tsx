export default function Logo() {
  return (
    <a href="#/" className="logo" aria-label="Compra & Venda Brasil — início">
      <svg viewBox="0 0 64 64" className="logo__marca" aria-hidden="true">
        <rect width="64" height="64" rx="16" fill="#0b2a37" />
        <path d="M32 12c-8.3 0-15 6.5-15 14.6C17 37.5 32 52 32 52s15-14.5 15-25.4C47 18.5 40.3 12 32 12z" fill="#12b886" />
        <path
          d="M25 27h14m0 0-4-4m4 4-4 4M39 33H25m0 0 4-4m-4 4 4 4"
          stroke="#fff"
          strokeWidth="3"
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <span className="logo__texto">
        Compra <span className="logo__e">&amp;</span> Venda <strong>Brasil</strong>
      </span>
    </a>
  )
}
