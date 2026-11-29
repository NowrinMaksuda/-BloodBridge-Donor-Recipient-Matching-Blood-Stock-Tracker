import { useState } from "react";
import {
  GoogleAuthProvider,
  signInWithPopup,
  signInWithEmailAndPassword,
  sendPasswordResetEmail,
  sendEmailVerification,
  signOut,
} from "firebase/auth";
import { api } from "../api.js";
import { Link } from "../router.jsx";
import { Drop } from "../ui.jsx";
import { firebaseAuth, firebaseReady } from "../firebase.js";

const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: "select_account" });

export default function Login({ onLogin }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  // Complete Firebase sign-in, then exchange the Firebase ID token for the
  // existing PostgreSQL-backed BloodBridge session and role.
  const finishLogin = async (firebaseUser) => {
    if (!firebaseUser.email) throw new Error("The Firebase account does not have an email address.");
    if (!firebaseUser.emailVerified) {
      await sendEmailVerification(firebaseUser);
      await signOut(firebaseAuth);
      throw new Error("Please verify your email address. We sent a verification link to your inbox.");
    }
    const token = await firebaseUser.getIdToken(true);
    const appUser = await api.post("/firebase/session", {}, token);
    onLogin(appUser);
  };

  const submit = async (e) => {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      if (!firebaseReady) throw new Error("Firebase is not configured yet. Complete the Firebase setup in the project README.");
      const credential = await signInWithEmailAndPassword(firebaseAuth, email.trim(), password);
      await finishLogin(credential.user);
    } catch (err) {
      setError(err.code === "auth/invalid-credential"
        ? "Incorrect email or password."
        : (err.message || "Login failed."));
    } finally {
      setBusy(false);
    }
  };

  const googleLogin = async () => {
    setError("");
    setBusy(true);
    try {
      if (!firebaseReady) throw new Error("Firebase is not configured yet. Complete the Firebase setup in the project README.");
      const result = await signInWithPopup(firebaseAuth, googleProvider);
      await finishLogin(result.user);
    } catch (err) {
      const messages = {
        "auth/popup-closed-by-user": "Google sign-in window was closed before completing login.",
        "auth/popup-blocked": "Your browser blocked the Google sign-in popup. Allow popups and try again.",
        "auth/cancelled-popup-request": "A Google sign-in request is already open.",
        "auth/account-exists-with-different-credential": "An account already exists with this email using another sign-in method. Log in with that method first.",
      };
      setError(messages[err.code] || err.message || "Google login failed.");
    } finally {
      setBusy(false);
    }
  };

  const resetPassword = async () => {
    setError("");
    if (!email.trim()) {
      setError("Enter your email first, then click Forgot password.");
      return;
    }
    try {
      if (!firebaseReady) throw new Error("Firebase is not configured yet.");
      await sendPasswordResetEmail(firebaseAuth, email.trim());
      setError("Password reset link sent. Check your email inbox and spam folder.");
    } catch (err) {
      setError(err.code === "auth/user-not-found"
        ? "No Firebase account exists for this email."
        : (err.message || "Could not send reset email."));
    }
  };

  return (
    <div className="auth-wrap">
      <div className="auth-side"><Drop /><h1>BloodBridge</h1><p>Donor matching and blood stock tracking.</p></div>
      <div className="auth-form"><div className="box">
        <h2>Log in</h2><p className="sub">Use your email and password.</p>
        {error && <div className="flash error" role="alert">{error}</div>}
        <form onSubmit={submit}>
          <label>Email <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus /></label>
          <label>Password <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required /></label>
          <button className="wide" disabled={busy}>{busy ? "Please wait…" : "Log in"}</button>
        </form>
        <p className="alt"><button type="button" className="text-button" onClick={resetPassword} disabled={busy}>Forgot password?</button></p>
        <div className="login-divider"><span>OR</span></div>
        <button type="button" className="wide google-login" onClick={googleLogin} disabled={busy}>
          <svg aria-hidden="true" viewBox="0 0 48 48" width="19" height="19">
            <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" transform="translate(0 5)"/>
            <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6C44.4 37.96 46.98 31.92 46.98 24.55z" transform="translate(0 -1)"/>
            <path fill="#FBBC05" d="M10.54 28.59A14.4 14.4 0 0 1 9.77 24c0-1.59.27-3.13.76-4.59l-7.98-6.19A23.9 23.9 0 0 0 0 24c0 3.88.93 7.55 2.56 10.78l7.98-6.19z" transform="translate(0 0)"/>
            <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.9-5.8l-7.73-6c-2.14 1.44-4.88 2.3-8.17 2.3-6.26 0-11.57-4.22-13.46-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/>
          </svg>
          {busy ? "Please wait…" : "Continue with Google"}
        </button>
        <p className="alt">New donor? <Link to="/register">Create an account</Link></p>
      </div></div>
    </div>
  );
}
