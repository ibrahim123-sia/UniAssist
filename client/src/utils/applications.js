// Application tracker statuses (same values as the server).
export const APPLICATION_STEPS = [
  { value: "preparing", label: "Preparing" },
  { value: "applied", label: "Applied" },
  { value: "interview", label: "Interview" },
  { value: "offer", label: "Offer" },
  { value: "rejected", label: "Not selected" },
  { value: "withdrawn", label: "Withdrawn" },
];

export const applicationLabel = (status) => APPLICATION_STEPS.find((s) => s.value === status)?.label || status;
