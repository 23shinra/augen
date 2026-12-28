/** Знак: буква A из двух век с дидоновским контрастом, вместо перекладины — зрачок. */
export function Mark({ className = "" }: { className?: string }) {
  return (
    <svg className={`mark ${className}`} viewBox="5 4 54 56" aria-hidden>
      <path fill="currentColor" d="M33 4C50 17 58 36 59 60H46.5C46 41 42 25 31 11.5 18 24 10.5 40 9.5 60H5C6 36 16 16 33 4z" />
      <circle className="mark-pupil" cx="29" cy="45" r="8" />
    </svg>
  );
}

/** Название целиком: знак стоит первой буквой. */
export function Logo() {
  return (
    <span className="logo" role="img" aria-label="Augen">
      <Mark />
      <span aria-hidden>ugen</span>
    </span>
  );
}
