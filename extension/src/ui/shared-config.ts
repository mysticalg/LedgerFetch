import {
  backgroundRequest,
  getDefaultUserPreferences,
  type QueueFocus,
  type QueueGrouping,
  type SurfaceView,
  type UserPreferences,
} from "../lib/runtime";

export const surfaceViewOptions: Array<{ value: SurfaceView; label: string }> = [
  { value: "overview", label: "Overview" },
  { value: "queue", label: "Queue" },
  { value: "controls", label: "Controls" },
];

export const queueFocusOptions: Array<{ value: QueueFocus; label: string }> = [
  { value: "attention", label: "Attention" },
  { value: "all", label: "All" },
  { value: "ready", label: "Ready" },
  { value: "failed", label: "Failed" },
];

export const queueGroupingOptions: Array<{ value: QueueGrouping; label: string }> = [
  { value: "status", label: "Group by status" },
  { value: "connector", label: "Group by portal" },
  { value: "none", label: "Flat list" },
];

export const densityOptions: Array<{
  value: UserPreferences["density"];
  label: string;
}> = [
  { value: "comfortable", label: "Comfortable" },
  { value: "compact", label: "Compact" },
];

const humanize = (value: string) =>
  value
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replaceAll("_", " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());

export const preferenceSummary = (preferences: UserPreferences) => [
  {
    label: "Density",
    value: humanize(preferences.density),
  },
  {
    label: "Popup landing",
    value: humanize(preferences.popupDefaultView),
  },
  {
    label: "Side panel landing",
    value: humanize(preferences.sidepanelDefaultView),
  },
  {
    label: "Queue grouping",
    value:
      queueGroupingOptions.find((option) => option.value === preferences.queueGrouping)?.label ??
      humanize(preferences.queueGrouping),
  },
  {
    label: "Default focus",
    value:
      queueFocusOptions.find((option) => option.value === preferences.defaultQueueFocus)?.label ??
      humanize(preferences.defaultQueueFocus),
  },
  {
    label: "Disclosure",
    value: preferences.showDisclosure ? "Shown" : "Hidden",
  },
  {
    label: "Amounts",
    value: preferences.showAmounts ? "Visible" : "Hidden",
  },
];

export const loadInitialPreferences = async () => {
  try {
    return await backgroundRequest<UserPreferences>({ type: "preferences/get" });
  } catch {
    return getDefaultUserPreferences();
  }
};
