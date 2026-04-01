import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";

import {
  backgroundRequest,
  type ConnectorSetting,
  type DisplayDensity,
  type QueueFocus,
  type QueueGrouping,
  type SessionState,
  type SurfaceView,
  type UserPreferences,
} from "../lib/runtime";
import { ExtensionDisclosure } from "./shared";
import {
  densityOptions,
  loadInitialPreferences,
  preferenceSummary,
  queueFocusOptions,
  queueGroupingOptions,
  surfaceViewOptions,
} from "./shared-config";
import "./styles.css";

export const SegmentField = <T extends string,>({
  description,
  label,
  onChange,
  options,
  value,
}: {
  description: string;
  label: string;
  onChange: (nextValue: T) => void;
  options: Array<{ value: T; label: string }>;
  value: T;
}) => (
  <fieldset className="settings-field stack">
    <div className="stack tight">
      <legend>{label}</legend>
      <p className="muted">{description}</p>
    </div>
    <div className="segment-control">
      {options.map((option) => (
        <button
          className={value === option.value ? "segment-button active" : "segment-button"}
          key={option.value}
          onClick={() => onChange(option.value)}
          type="button"
        >
          {option.label}
        </button>
      ))}
    </div>
  </fieldset>
);

export const ToggleField = ({
  checked,
  description,
  label,
  onChange,
}: {
  checked: boolean;
  description: string;
  label: string;
  onChange: (nextValue: boolean) => void;
}) => (
  <label className="toggle-row">
    <div className="stack tight">
      <strong>{label}</strong>
      <p className="muted">{description}</p>
    </div>
    <input
      checked={checked}
      onChange={(event) => onChange(event.target.checked)}
      type="checkbox"
    />
  </label>
);

export const Options = () => {
  const [session, setSession] = useState<SessionState | null>(null);
  const [connectors, setConnectors] = useState<ConnectorSetting[]>([]);
  const [preferences, setPreferences] = useState<UserPreferences | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const updatePreferences = async (patch: Partial<UserPreferences>) => {
    const nextPreferences = await backgroundRequest<UserPreferences>({
      type: "preferences/set",
      payload: patch,
    });
    setPreferences(nextPreferences);
    setMessage("Preferences saved.");
  };

  useEffect(() => {
    let cancelled = false;

    void (async () => {
      try {
        const nextPreferences = await loadInitialPreferences();
        if (cancelled) {
          return;
        }

        setPreferences(nextPreferences);

        const storedSession = await backgroundRequest<SessionState | null>({
          type: "auth/get-session",
        });
        if (cancelled) {
          return;
        }

        setSession(storedSession);

        if (storedSession) {
          const nextConnectors = await backgroundRequest<ConnectorSetting[]>({
            type: "connectors/list",
          });
          if (!cancelled) {
            setConnectors(nextConnectors);
          }
        }
      } catch (error) {
        if (!cancelled) {
          setMessage(error instanceof Error ? error.message : "Unable to load options.");
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  if (isLoading || !preferences) {
    return (
      <main className="surface options-surface">
        <section className="panel stack">
          <p className="eyebrow">Options</p>
          <h1>Loading extension settings…</h1>
          <p className="lede">Preparing display preferences, queue controls, and connector coverage.</p>
        </section>
      </main>
    );
  }

  return (
    <main className="surface options-surface" data-density={preferences.density}>
      <section className="panel hero-panel stack">
        <div className="hero-header">
          <div className="stack tight">
            <p className="eyebrow">Options</p>
            <h1>{session ? session.activeWorkspace.name : "Extension settings"}</h1>
            <p className="lede">
              Configure how the popup and side panel open, how the queue groups items, and how much information stays visible by default.
            </p>
          </div>
          <div className="meta-row">
            <span className="meta-pill">
              {session ? session.user.email : "Signed out"}
            </span>
          </div>
        </div>
        {message ? <p className="muted">{message}</p> : null}
      </section>

      <div className="settings-layout">
        <section className="panel stack">
          <div className="section-heading">
            <div>
              <p className="eyebrow">Display</p>
              <h2>Surface density and visibility</h2>
            </div>
            <p className="muted">
              Keep the extension airy by default, or tighten it up for smaller screens.
            </p>
          </div>
          <SegmentField<DisplayDensity>
            description="Controls spacing, row padding, and visual density across extension surfaces."
            label="Density"
            onChange={(nextValue) => {
              void updatePreferences({ density: nextValue });
            }}
            options={densityOptions}
            value={preferences.density}
          />
          <ToggleField
            checked={preferences.showAmounts}
            description="Show monetary totals in queue rows and document inspectors."
            label="Show amounts"
            onChange={(nextValue) => {
              void updatePreferences({ showAmounts: nextValue });
            }}
          />
          <ToggleField
            checked={preferences.showDisclosure}
            description="Keep the permissions and data-use disclosure visible in the popup and side panel."
            label="Show disclosure card"
            onChange={(nextValue) => {
              void updatePreferences({ showDisclosure: nextValue });
            }}
          />
        </section>

        <section className="panel stack">
          <div className="section-heading">
            <div>
              <p className="eyebrow">Navigation</p>
              <h2>Default landing views</h2>
            </div>
            <p className="muted">
              Choose whether each surface lands on the summary, the queue explorer, or the control menu.
            </p>
          </div>
          <SegmentField<SurfaceView>
            description="Sets the first menu section shown when you open the popup."
            label="Popup landing view"
            onChange={(nextValue) => {
              void updatePreferences({ popupDefaultView: nextValue });
            }}
            options={surfaceViewOptions}
            value={preferences.popupDefaultView}
          />
          <SegmentField<SurfaceView>
            description="Sets the first menu section shown when you open the side panel."
            label="Side panel landing view"
            onChange={(nextValue) => {
              void updatePreferences({ sidepanelDefaultView: nextValue });
            }}
            options={surfaceViewOptions}
            value={preferences.sidepanelDefaultView}
          />
        </section>

        <section className="panel stack">
          <div className="section-heading">
            <div>
              <p className="eyebrow">Queue behavior</p>
              <h2>Drill-down defaults</h2>
            </div>
            <p className="muted">
              Control how the explorer groups records and which filter is active first.
            </p>
          </div>
          <SegmentField<QueueGrouping>
            description="Group the queue by status, portal, or leave it as a flat list."
            label="Queue grouping"
            onChange={(nextValue) => {
              void updatePreferences({ queueGrouping: nextValue });
            }}
            options={queueGroupingOptions}
            value={preferences.queueGrouping}
          />
          <SegmentField<QueueFocus>
            description="Choose which queue slice is selected the first time the explorer opens."
            label="Default queue focus"
            onChange={(nextValue) => {
              void updatePreferences({ defaultQueueFocus: nextValue });
            }}
            options={queueFocusOptions}
            value={preferences.defaultQueueFocus}
          />
        </section>

        <section className="panel stack">
          <div className="section-heading">
            <div>
              <p className="eyebrow">Current setup</p>
              <h2>Preference summary</h2>
            </div>
            <p className="muted">
              A quick readout of the menu, queue, and visibility defaults currently in effect.
            </p>
          </div>
          <div className="summary-grid">
            {preferenceSummary(preferences).map((item) => (
              <div className="summary-card" key={item.label}>
                <span className="meta">{item.label}</span>
                <strong>{item.value}</strong>
              </div>
            ))}
          </div>
        </section>
      </div>

      <ExtensionDisclosure compact={false} />

      <section className="panel stack">
        <div className="section-heading">
          <div>
            <p className="eyebrow">Connector controls</p>
            <h2>Portal coverage</h2>
          </div>
          <p className="muted">
            Toggle billing portals for the signed-in workspace. Preference settings above still work even when the extension is signed out.
          </p>
        </div>

        {session ? (
          <div className="connector-list">
            {connectors.map((connector) => (
              <label className="connector-row" key={connector.code}>
                <div>
                  <strong>{connector.name}</strong>
                  <p>{connector.description}</p>
                </div>
                <input
                  checked={connector.enabled}
                  onChange={(event) => {
                    const enabled = event.target.checked;
                    setConnectors((current) =>
                      current.map((item) =>
                        item.code === connector.code ? { ...item, enabled } : item,
                      ),
                    );
                    void backgroundRequest({
                      type: "connectors/set-enabled",
                      payload: { code: connector.code, enabled },
                    }).then(() => {
                      setMessage("Connector settings saved.");
                    });
                  }}
                  type="checkbox"
                />
              </label>
            ))}
          </div>
        ) : (
          <p className="muted">
            Sign in from the popup to change portal coverage for a workspace.
          </p>
        )}
      </section>
    </main>
  );
};

createRoot(document.getElementById("root")!).render(<Options />);
