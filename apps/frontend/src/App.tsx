import { useEffect } from "react";
import { useAuthStore } from "./store/authStore";
import { LoginPage } from "./components/LoginPage";
import { Dashboard } from "./components/Dashboard";

export default function App() {
  const { isAuthenticated, verifySession } = useAuthStore();

  // Verify session on app mount
  useEffect(() => {
    verifySession();
  }, [verifySession]);

  return (
    <div className="app">
      {isAuthenticated ? <Dashboard /> : <LoginPage />}
    </div>
  );
}
