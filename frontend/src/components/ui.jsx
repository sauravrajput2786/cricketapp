const TONES = {
  white: 'border border-slate-200 bg-white shadow-sm',
  navy: 'bg-linear-to-br from-navy-950 to-navy-800 text-white',
  purple: 'bg-linear-to-r from-indigo-950 to-violet-700 text-white',
};

export function Card({ title, id, icon, action, tone = 'white', children }) {
  return (
    <section aria-labelledby={id} className={`rounded-2xl p-4 ${TONES[tone]}`}>
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 id={id} className="flex items-center gap-2.5 text-lg font-bold">
          {icon}
          {title}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}

const BUTTONS = {
  main: 'bg-brand-600 text-white hover:bg-brand-700',
  quiet: 'border border-slate-300 bg-white text-navy-950 hover:bg-slate-100',
  purple: 'bg-violet-700 text-white hover:bg-violet-800',
  danger: 'bg-red-700 text-white hover:bg-red-800',
};

export function Button({ look = 'main', className = '', ...props }) {
  return (
    <button
      type="button"
      className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 font-semibold disabled:cursor-not-allowed disabled:opacity-60 ${BUTTONS[look]} ${className}`}
      {...props}
    />
  );
}

export const inputLook =
  'min-h-11 min-w-0 flex-1 rounded-xl border border-slate-300 bg-white px-3 text-navy-950 placeholder:text-slate-500';

/** `dark` is for cards with a dark background. */
export const ErrorText = ({ children, dark }) =>
  children ? (
    <p role="alert" className={`text-sm font-semibold ${dark ? 'text-red-200' : 'text-red-700'}`}>
      {children}
    </p>
  ) : null;

export const Note = ({ children }) => <p className="py-2 text-slate-600">{children}</p>;

export function SignInPrompt({ children, onSignIn, dark }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p className={dark ? 'text-slate-200' : 'text-slate-600'}>{children}</p>
      <Button onClick={onSignIn}>Sign in</Button>
    </div>
  );
}

/** Shows loading and error states, or the data once it is there. */
export function Loaded({ data, error, onRetry, children }) {
  if (data) return children(data);
  if (error) {
    return (
      <div className="grid justify-items-start gap-3 rounded-xl bg-white p-3">
        <ErrorText>{error}</ErrorText>
        <Button look="quiet" onClick={onRetry}>
          Try again
        </Button>
      </div>
    );
  }
  return (
    <div role="status" className="grid gap-2">
      <span className="sr-only">Loading</span>
      {[1, 2, 3].map((n) => (
        <div key={n} className="h-10 animate-pulse rounded-lg bg-slate-300/60 motion-reduce:animate-none" />
      ))}
    </div>
  );
}
