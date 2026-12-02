export interface Category {
  id: string;
  name: string;
  risk?: "high";
}

export const CATEGORIES: Category[] = [
  { id: "network", name: "Network Discovery & Scanning" },
  { id: "recon", name: "Recon & Attack Surface" },
  { id: "osint", name: "OSINT" },
  { id: "web", name: "Web Application Security" },
  { id: "api", name: "API Security" },
  { id: "mobile", name: "Mobile Security" },
  { id: "wireless", name: "Wireless & Radio" },
  { id: "password", name: "Password & Credential Audit" },
  { id: "internal", name: "Internal Network & Directory Services" },
  { id: "cloud", name: "Cloud & Kubernetes" },
  { id: "devsecops", name: "Container, IaC & DevSecOps" },
  { id: "code-audit", name: "Code Audit & Developer Tools" },
  { id: "forensics", name: "Digital Forensics" },
  { id: "incident-response", name: "Incident Response & SOC Analyst" },
  { id: "threat-intel", name: "Threat Intelligence" },
  { id: "vuln-management", name: "Vulnerability Management" },
  { id: "blue-team", name: "Blue Team Hardening & Compliance" },
  { id: "bug-bounty", name: "Bug Bounty Workflow" },
  { id: "reporting", name: "Reporting & Evidence" },
  { id: "automation", name: "Automation & Orchestration" },
  { id: "lab", name: "Lab & Utility" },
  {
    id: "exploitation",
    name: "Exploitation, Validation & Post-Exploitation",
    risk: "high",
  },
];
