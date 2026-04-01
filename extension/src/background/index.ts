import {
  apiRequest,
  storage,
  type BackgroundEnvelope,
  type BackgroundMessage,
  type ConnectorSetting,
  type QueueDocument,
  type QueueDocumentDetail,
  type SessionState,
  type WorkspaceBootstrap,
} from "../lib/runtime";

const respond = <T>(
  sendResponse: (response: BackgroundEnvelope<T>) => void,
  promise: Promise<T>,
) => {
  promise
    .then((data) => {
      sendResponse({ ok: true, data });
    })
    .catch((error) => {
      sendResponse({
        ok: false,
        error: error instanceof Error ? error.message : "Unexpected error",
      });
    });
};

chrome.runtime.onInstalled.addListener(() => {
  void chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
});

chrome.runtime.onMessage.addListener((message: BackgroundMessage, _sender, sendResponse) => {
  if (message.type === "auth/get-session") {
    respond(sendResponse, storage.getSession());
    return true;
  }

  if (message.type === "auth/request-magic-link") {
    respond(
      sendResponse,
      apiRequest("/v1/auth/magic-link", {
        method: "POST",
        body: JSON.stringify(message.payload),
      }),
    );
    return true;
  }

  if (message.type === "auth/exchange") {
    respond(
      sendResponse,
      (async () => {
        const session = await apiRequest<SessionState>("/v1/auth/exchange", {
          method: "POST",
          body: JSON.stringify(message.payload),
        });
        await storage.setSession(session);
        return session;
      })(),
    );
    return true;
  }

  if (message.type === "auth/logout") {
    respond(
      sendResponse,
      (async () => {
        const session = await storage.getSession();
        if (session) {
          await apiRequest("/v1/auth/logout", { method: "POST" }, session);
        }
        await storage.clearSession();
        return { ok: true };
      })(),
    );
    return true;
  }

  if (message.type === "workspace/bootstrap") {
    respond(
      sendResponse,
      (async () => {
        const session = await storage.getSession();
        if (!session) {
          throw new Error("No session stored in extension");
        }
        return apiRequest<WorkspaceBootstrap>("/v1/bootstrap", {}, session);
      })(),
    );
    return true;
  }

  if (message.type === "documents/list") {
    respond(
      sendResponse,
      (async () => {
        const session = await storage.getSession();
        if (!session) {
          throw new Error("No session stored in extension");
        }
        return apiRequest<QueueDocument[]>("/v1/documents", {}, session);
      })(),
    );
    return true;
  }

  if (message.type === "documents/detail") {
    respond(
      sendResponse,
      (async () => {
        const session = await storage.getSession();
        if (!session) {
          throw new Error("No session stored in extension");
        }
        return apiRequest<QueueDocumentDetail>(
          `/v1/documents/${message.payload.id}`,
          {},
          session,
        );
      })(),
    );
    return true;
  }

  if (message.type === "connectors/list") {
    respond(
      sendResponse,
      (async () => {
        const session = await storage.getSession();
        if (!session) {
          throw new Error("No session stored in extension");
        }
        return apiRequest<ConnectorSetting[]>("/v1/connectors", {}, session);
      })(),
    );
    return true;
  }

  if (message.type === "connectors/set-enabled") {
    respond(
      sendResponse,
      (async () => {
        const session = await storage.getSession();
        if (!session) {
          throw new Error("No session stored in extension");
        }
        return apiRequest(
          `/v1/connectors/${message.payload.code}`,
          {
            method: "PATCH",
            body: JSON.stringify({ enabled: message.payload.enabled }),
          },
          session,
        );
      })(),
    );
    return true;
  }

  if (message.type === "preferences/get") {
    respond(sendResponse, storage.getPreferences());
    return true;
  }

  if (message.type === "preferences/set") {
    respond(sendResponse, storage.setPreferences(message.payload));
    return true;
  }

  if (message.type === "capture/upload") {
    respond(
      sendResponse,
      (async () => {
        const session = await storage.getSession();
        if (!session) {
          throw new Error("Sign in before capturing documents");
        }

        const formData = new FormData();
        const blob = new Blob([new Uint8Array(message.payload.bytes)], {
          type: message.payload.mimeType,
        });
        formData.append("file", blob, message.payload.fileName);
        formData.append("metadata", JSON.stringify(message.payload.metadata));

        return apiRequest("/v1/documents/upload", {
          method: "POST",
          body: formData,
        }, session);
      })(),
    );
    return true;
  }

  return false;
});
