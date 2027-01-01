export const RULE_LABELS = {
  ALL_365: "Every day (365)",
  EXCEPT_HOLIDAYS: "All days except holidays",
  MON_SAT_EXCEPT_HOLIDAYS: "Mon to Sat except holidays",
};

export const ROLE_LABELS = {
  member: "Member",
  pod_lead: "Pod lead",
  manager: "Manager",
};

export const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export function prettyDate(iso) {
  return new Date(iso + "T00:00:00").toLocaleDateString("en-IN", {
    weekday: "short",
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}
