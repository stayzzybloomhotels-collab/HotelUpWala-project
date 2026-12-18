
export const reason = (label = 'Provide a reason') => {
  const value = window.prompt(`${label} (at least 5 characters)`);
  if (!value || value.trim().length < 5) return null;
  return value.trim();
};

export const statusFilter = (options) => [{ key: 'status', label: 'Status', options: options.map((value) => ({ value, label: value.replace(/_/g, ' ') })) }];
