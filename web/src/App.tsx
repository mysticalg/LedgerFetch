import "@fontsource/ibm-plex-mono/500.css";
import "@fontsource/space-grotesk/500.css";
import "@fontsource/space-grotesk/700.css";

import { useState } from "react";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Route, Routes } from "react-router-dom";

import { AuthCallback } from "./components/AuthCallback";
import { AuthScreen } from "./components/AuthScreen";
import { Dashboard } from "./components/Dashboard";
import { DemoPortalPage } from "./components/DemoPortalPage";
import { LegalPage } from "./components/LegalPage";
import { NotFoundPage } from "./components/NotFoundPage";
import { SupportPage } from "./components/SupportPage";
import { loadSession, type SessionState } from "./lib/api";

const queryClient = new QueryClient();

const AppRoutes = () => {
  const [session, setSession] = useState<SessionState | null>(() => loadSession());

  return (
    <Routes>
      <Route path="/privacy" element={<LegalPage kind="privacy" />} />
      <Route path="/demo/portal" element={<DemoPortalPage />} />
      <Route path="/support" element={<SupportPage />} />
      <Route path="/terms" element={<LegalPage kind="terms" />} />
      <Route
        path="/auth/callback"
        element={<AuthCallback onAuthenticated={setSession} />}
      />
      <Route
        path="/"
        element={
          session ? (
            <Dashboard onSessionChange={setSession} session={session} />
          ) : (
            <AuthScreen onAuthenticated={setSession} />
          )
        }
      />
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
};

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <AppRoutes />
      </BrowserRouter>
    </QueryClientProvider>
  );
}
