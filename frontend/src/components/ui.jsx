export function Card({ title, id, action, children }) {
  return (
    <section aria-labelledby={id} className="rounded-xl border border-stone-200 bg-white p-4">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 id={id} className="text-lg font-bold">
          {title}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export function Button({ quiet, className = '', ...props }) {
  const look = quiet
    ? 'border border-stone-300 bg-white text-stone-900 hover:bg-stone-100'
    : 'bg-emerald-800 text-white hover:bg-emerald-900';
  return (
    <button
      type="button"
      className={`min-h-11 rounded-lg px-4 font-semibold disabled:opacity-60 ${look} ${className}`}
      {...props}
    />
  );
}

export const ErrorText = ({ children }) =>
  children ? (
    <p role="alert" className="text-sm font-medium text-red-700">
      {children}
    </p>
  ) : null;

export const Note = ({ children }) => <p className="py-2 text-stone-600">{children}</p>;

export function SignInPrompt({ children, onSignIn }) {
  return (
    <div className="grid justify-items-start gap-3">
      <p className="text-stone-600">{children}</p>
      <Button onClick={onSignIn}>Sign in</Button>
    </div>
  );
}

/** Shows loading and error states, or the data once it is there. */
export function Loaded({ data, error, onRetry, children }) {
  if (data) return children(data);
  if (error) {
    return (
      <div className="grid justify-items-start gap-3">
        <ErrorText>{error}</ErrorText>
        <Button quiet onClick={onRetry}>
          Try again
        </Button>
      </div>
    );
  }
  return (
    <div role="status" className="grid gap-2">
      <span className="sr-only">Loading</span>
      {[1, 2, 3].map((n) => (
        <div key={n} className="h-10 animate-pulse rounded-lg bg-stone-200 motion-reduce:animate-none" />
      ))}
    </div>
  );
}
