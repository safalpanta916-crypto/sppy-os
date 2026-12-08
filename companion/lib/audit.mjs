const auditLog = [];
let lastSuccess = null;

export function recordAudit(category, title, detail, status) {
  const entry = {
    id: `mac_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toISOString(),
    category,
    title,
    detail,
    status,
  };
  auditLog.unshift(entry);
  if (auditLog.length > 100) {
    auditLog.length = 100;
  }
  if (status === 'completed') {
    lastSuccess = {
      title,
      detail,
      timestamp: entry.timestamp,
      category,
    };
  }
  return entry;
}

export function getAuditEvents() {
  return [...auditLog];
}

export function getLastSuccess() {
  return lastSuccess;
}
