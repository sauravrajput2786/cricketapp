import { useEffect, useRef } from 'react';
import AuthForm from './AuthForm.jsx';

export default function AuthDialog({ onSignedIn, onClose }) {
  const dialog = useRef(null);
  // showModal gives us the focus trap and the Escape key.
  useEffect(() => dialog.current.showModal(), []);
  return (
    <dialog
      ref={dialog}
      aria-labelledby="auth-title"
      onClose={onClose}
      className="m-auto w-[min(26rem,calc(100vw-2rem))] rounded-xl p-5 backdrop:bg-black/60"
    >
      <AuthForm onSignedIn={onSignedIn} onCancel={() => dialog.current.close()} />
    </dialog>
  );
}
