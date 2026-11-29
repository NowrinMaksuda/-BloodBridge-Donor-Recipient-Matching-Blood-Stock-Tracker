import { useState } from "react";
import { createUserWithEmailAndPassword, sendEmailVerification } from "firebase/auth";
import { api } from "../api.js";
import { Link, navigate } from "../router.jsx";
import { Drop, useQuery } from "../ui.jsx";
import { firebaseAuth, firebaseReady } from "../firebase.js";

export default function Register() {
  const groups = useQuery("/groups");
  const [v, setV] = useState({ full_name: "", email: "", password: "", group_name: "", gender: "male", date_of_birth: "", phone: "", city: "" });
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setV((x) => ({ ...x, [k]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault(); setError(""); setBusy(true);
    let credential;
    try {
      if (!firebaseReady) throw new Error("Firebase is not configured yet. Complete the Firebase setup in the project README.");
      if (!groups.data?.length) throw new Error("Blood group list is not available. Check the backend/database connection.");
      credential = await createUserWithEmailAndPassword(firebaseAuth, v.email.trim(), v.password);
      await sendEmailVerification(credential.user);
      const token = await credential.user.getIdToken(true);
      await api.post("/firebase/register", { ...v, group_name: v.group_name || groups.data[0].group_name }, token);
      setDone(true);
    } catch (err) {
      if (credential?.user) {
        // Keep Firebase and PostgreSQL consistent: remove the just-created Firebase account if DB registration failed.
        try { await credential.user.delete(); } catch { /* user can be cleaned up in Firebase Console if deletion is blocked */ }
      }
      setError(err.code === "auth/email-already-in-use" ? "This email already has a Firebase account. Please log in or use password reset." : (err.message || "Registration failed."));
    } finally { setBusy(false); }
  };

  return (
    <div className="auth-wrap">
      <div className="auth-side"><Drop /><h1>Become a donor</h1><p>One account for your login and your donor profile.</p></div>
      <div className="auth-form"><div className="box">
        <h2>Register</h2><p className="sub">It takes a minute.</p>
        {error && <div className="flash error">{error}</div>}
        {done ? (
          <><div className="flash ok">Registration complete. A verification email has been sent. Verify your email, then log in.</div><button className="wide" onClick={() => navigate("/login")}>Go to login</button></>
        ) : (
          <form onSubmit={submit}>
            <label>Full name <input value={v.full_name} onChange={set("full_name")} required autoFocus /></label>
            <label>Email <input type="email" value={v.email} onChange={set("email")} required /></label>
            <label>Password (min 6 characters) <input type="password" minLength={6} value={v.password} onChange={set("password")} required /></label>
            <div className="two">
              <label>Blood group<select value={v.group_name} onChange={set("group_name")} required><option value="">Select</option>{(groups.data || []).map((g) => <option key={g.blood_group_id} value={g.group_name}>{g.group_name}</option>)}</select></label>
              <label>Gender<select value={v.gender} onChange={set("gender")}><option value="male">Male</option><option value="female">Female</option><option value="other">Other</option></select></label>
              <label>Date of birth <input type="date" value={v.date_of_birth} onChange={set("date_of_birth")} required /></label>
              <label>Phone <input value={v.phone} onChange={set("phone")} /></label>
            </div>
            <label>City <input value={v.city} onChange={set("city")} required /></label>
            <button className="wide" disabled={busy}>{busy ? "Creating account…" : "Register"}</button>
          </form>
        )}
        <p className="alt">Already have an account? <Link to="/login">Log in</Link></p>
      </div></div>
    </div>
  );
}
