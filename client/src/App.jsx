import { useCallback, useEffect, useState } from "react";
import { api } from "./api.js";
import { signOut } from "firebase/auth";
import { firebaseAuth } from "./firebase.js";
import { currentPath, Link, matchRoute, navigate, useHash } from "./router.jsx";
import { AppCtx, Drop } from "./ui.jsx";
import Login from "./pages/Login.jsx";
import Register from "./pages/Register.jsx";
import { AdminDashboard, StaffDashboard, DonorDashboard } from "./pages/Dashboards.jsx";
import { Users, Hospitals, BloodGroups, Alerts } from "./pages/AdminPages.jsx";
import { Donors, Donations, Stock, Requests } from "./pages/ListPages.jsx";
import RequestDetail from "./pages/RequestDetail.jsx";
import * as F from "./pages/Forms.jsx";

// [path, page, roles allowed]
const ROUTES = [
  ["/admin", AdminDashboard, ["admin"]],
  ["/staff", StaffDashboard, ["staff"]],
  ["/donor", DonorDashboard, ["donor"]],
  ["/users", Users, ["admin"]],
  ["/users/new", F.UserNew, ["admin"]],
  ["/users/:id/edit", F.UserEdit, ["admin"]],
  ["/hospitals", Hospitals, ["admin"]],
  ["/hospitals/new", F.HospitalNew, ["admin"]],
  ["/hospitals/:id/edit", F.HospitalEdit, ["admin"]],
  ["/groups", BloodGroups, ["admin"]],
  ["/donors", Donors, ["admin", "staff"]],
  ["/donors/:id/edit", F.DonorEdit, ["admin", "donor"]],
  ["/donations", Donations, ["admin", "staff"]],
  ["/donations/new", F.DonationNew, ["admin", "staff"]],
  ["/stock", Stock, ["admin", "staff"]],
  ["/units/:id/edit", F.UnitEdit, ["admin"]],
  ["/requests", Requests, ["admin", "staff"]],
  ["/requests/new", F.RequestNew, ["staff"]],
  ["/requests/:id/edit", F.RequestEdit, ["admin", "staff"]],
  ["/requests/:id", RequestDetail, ["admin", "staff"]],
  ["/alerts", Alerts, ["admin", "staff"]],
].map(([path, page, roles]) => [path, { page, roles }]);

const HOME = { admin: "/admin", staff: "/staff", donor: "/donor" };

function menu(user) {
  if (user.role === "admin")
    return [["/admin", "Dashboard"], ["/requests", "Requests"], ["/stock", "Stock"], ["/donors", "Donors"],
      ["/donations", "Donations"], ["/alerts", "Alerts"], ["/hospitals", "Hospitals"], ["/groups", "Blood groups"], ["/users", "Users"]];
  if (user.role === "staff")
    return [["/staff", "Dashboard"], ["/requests", "My requests"], ["/requests/new", "New request"], ["/stock", "Stock"],
      ["/donors", "Donors"], ["/donations", "Donations"], ["/alerts", "Alerts"]];
  return [["/donor", "My page"], [`/donors/${user.donor_id}/edit`, "My profile"]];
}

export default function App() {
  const [user, setUser] = useState(undefined); // undefined = still checking
  const [flash, setFlash] = useState(null);
  const hash = useHash();
  const path = currentPath();

  useEffect(() => {
    api.get("/me").then(setUser).catch(() => setUser(null));
    const out = () => setUser(null);
    window.addEventListener("bb-logout", out);
    return () => window.removeEventListener("bb-logout", out);
  }, []);

  // messages disappear when you move to another page (unless just created) or after 6 seconds
  useEffect(() => { setFlash((f) => (f && Date.now() - f.at < 800 ? f : null)); }, [hash]);
  useEffect(() => {
    if (!flash) return undefined;
    const t = setTimeout(() => setFlash(null), 6000);
    return () => clearTimeout(t);
  }, [flash]);

  const notify = useCallback((msg, type = "ok") => setFlash({ msg, type, at: Date.now() }), []);

  // act(() => api.post(...)): shows the server message or the database error
  const act = useCallback(async (fn) => {
    try {
      const r = await fn();
      if (r && r.message) notify(r.message, "ok");
      return true;
    } catch (e) {
      notify(e.message, "error");
      return false;
    }
  }, [notify]);

  const logout = async () => { await api.post("/logout"); if (firebaseAuth) await signOut(firebaseAuth); setUser(null); navigate("/"); };

  // send people to the right start page
  useEffect(() => {
    if (user && ["/", "/login", "/register"].includes(path)) navigate(HOME[user.role]);
  }, [user, path]);

  if (user === undefined) return null;

  if (!user) {
    return path === "/register"
      ? <Register />
      : <Login onLogin={(u) => { setUser(u); navigate(HOME[u.role]); }} />;
  }

  const hit = matchRoute(ROUTES, path);
  let page;
  if (!hit) page = <Message code="404" msg="Page not found." />;
  else if (!hit.value.roles.includes(user.role)) page = <Message code="403" msg="You do not have access to this page." />;
  else { const Page = hit.value.page; page = <Page key={hash} params={hit.params} />; }

  return (
    <AppCtx.Provider value={{ user, act, notify }}>
      <nav>
        <Link to={HOME[user.role]} className="brand"><Drop />BloodBridge</Link>
        <div className="links">
          {menu(user).map(([to, label]) => (
            <Link key={to} to={to} className={path === to ? "on" : ""}>{label}</Link>
          ))}
        </div>
        <span className="sp" />
        <span className="who">{user.name}</span>
        <button onClick={logout}>Log out</button>
      </nav>
      <main>
        {flash && <div className={"flash " + flash.type}>{flash.msg}</div>}
        {page}
      </main>
    </AppCtx.Provider>
  );
}

function Message({ code, msg }) {
  return <div className="card center"><h1>{code}</h1><p>{msg}</p><Link to="/" className="btn">Go home</Link></div>;
}
