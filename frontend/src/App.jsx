import { Suspense, lazy, useCallback, useEffect, useState } from "react";
import { AuthProvider, useAuth } from "./context/AuthContext";
import api from "./api/axios";
import { Loading } from "./components/Loading";
import { arrive, arriveAtView } from "./lib/boot";
import { useRoute } from "./lib/route";
import { HeroView } from "./views/HeroView";

const LoginView = lazy(() => import("./views/LoginView"));
const MFAView = lazy(() => import("./views/MFAView").then((m) => ({ default: m.MFAView })));
const DashboardView = lazy(() => import("./views/DashboardView").then((m) => ({ default: m.DashboardView })));
const ProfileView = lazy(() => import("./views/ProfileView"));
const DocumentationView = lazy(() => import("./views/DocumentationView").then((m) => ({ default: m.DocumentationView })));

export default function App() {
  return (
    <AuthProvider>
      <SessionKnown />
      <Suspense fallback={<Loading />}>
        <Views />
      </Suspense>
    </AuthProvider>
  );
}

/** AuthProvider holds its children back until the session check answers. */
function SessionKnown() {
  useEffect(() => arrive("session"), []);
  return null;
}

/** Which screen the visitor may see, given where they asked to go. */
function resolveView(requested, user, challenge) {
  if (requested === "docs") return "docs";
  if (user) return requested === "profile" ? "profile" : "console";
  if (challenge) return "mfa";
  return requested === "login" || requested === "mfa" ? "login" : "";
}

function Views() {
  const { user, challenge, logout } = useAuth();
  const [[requested = "", section], go] = useRoute();
  const [keys, setKeys] = useState([]);
  const [logs, setLogs] = useState([]);
  const [loadError, setLoadError] = useState("");

  const view = resolveView(requested, user, challenge);

  // Effects wait for lazy views, so this runs once the first screen is really there.
  // eslint-disable-next-line react-hooks/exhaustive-deps -- only the first view matters
  useEffect(() => { arriveAtView(view === ""); }, []);

  useEffect(() => {
    if (view !== requested) go(view, { replace: true });
  }, [view, requested, go]);

  const refresh = useCallback(async () => {
    const [keysRes, logsRes] = await Promise.allSettled([api.get("/keys"), api.get("/audit-logs")]);
    if (keysRes.status === "fulfilled") setKeys(keysRes.value.data);
    if (logsRes.status === "fulfilled" && Array.isArray(logsRes.value.data)) setLogs(logsRes.value.data);
    const failed = [keysRes, logsRes].some((r) => r.status === "rejected");
    setLoadError(failed ? "Some data could not be loaded. What you see may be out of date." : "");
  }, []);

  const userId = user?._id || user?.email;
  useEffect(() => {
    if (!userId) return;
     
    refresh();
    return () => { setKeys([]); setLogs([]); }; // Nothing sensitive outlives the session.
  }, [userId, refresh]);

  const handleLogout = () => { logout(); go(""); };

  const handleGenerateKey = async (name, scopes, simulationEligible) => {
    const res = await api.post("/keys/generate", { name, scopes, simulationEligible });
    await refresh();
    return res.data.apiKey;
  };

  switch (view) {
    case "login":
      return <LoginView onHome={() => go("")} />;
    case "mfa":
      return <MFAView />;
    case "console":
      return (
        <DashboardView
          user={user}
          tab={section}
          onTab={(next) => go(`console/${next}`)}
          keys={keys}
          logs={logs}
          loadError={loadError}
          onGenerateKey={handleGenerateKey}
          onRefresh={refresh}
          onLogout={handleLogout}
          onProfile={() => go("profile")}
          onDocs={() => go("docs")}
        />
      );
    case "profile":
      return <ProfileView onBack={() => go("console")} onLogout={handleLogout} />;
    case "docs":
      return <DocumentationView section={section} onSection={(id) => go(`docs/${id}`)} onBack={() => go(user ? "console" : "")} signedIn={!!user} />;
    default:
      return <HeroView onStart={() => go("login")} onDocs={() => go("docs")} />;
  }
}
