// spec/security/fixPools.md, "A new programme charges the 15% security fee on top while earlier 75/25 programmes keep their immutable terms"
export const fixPoolTables = [
  "security_fix_programmes",
  "security_fix_programme_months",
  "security_fix_vulnerabilities",
  "security_fix_pool_events",
  "security_fix_pool_access_log",
] as const;
